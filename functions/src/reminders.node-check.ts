import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import {
  applyGuardianEscalationDecision,
  applyUserResponseToOccurrence,
  CATEGORY_POLICIES,
  computeNextOccurrenceMillis,
  evaluateOccurrenceTick,
  REMINDER_CATEGORIES,
  validateMedicationSafety,
  type ReminderOccurrence,
} from './reminders.js'
import { buildYesNoKeyboard, processTelegramUpdate, type TelegramActionRecord, type TelegramApiClient, type TelegramStore } from './telegram.js'

function makeOccurrence(overrides: Partial<ReminderOccurrence> = {}): ReminderOccurrence {
  return {
    occurrenceId: 'occ-1',
    reminderId: 'rem-1',
    elderlyUserId: 'senior-1',
    category: 'hydration',
    title: 'Drink water',
    description: 'One glass of water',
    scheduledForMillis: 1_000_000,
    timezone: 'Asia/Kolkata',
    attempts: 0,
    attemptTimestamps: [],
    nextAttemptAtMillis: 1_000_000,
    userResponse: 'pending',
    completionTimestamp: null,
    snoozeUntilMillis: null,
    snoozeCount: 0,
    escalationStatus: 'none',
    guardianResponse: null,
    guardianAlertActionId: null,
    extraReminderScheduled: false,
    createdAtMillis: 1_000_000,
    updatedAtMillis: 1_000_000,
    ...overrides,
  }
}

test('all six reminder categories have configured policies and safety rules', () => {
  assert.deepEqual([...REMINDER_CATEGORIES], ['hydration', 'meals', 'medication', 'activity', 'appointments', 'sleep'])
  for (const category of REMINDER_CATEGORIES) {
    assert.ok(CATEGORY_POLICIES[category].retryIntervalMinutes >= 10)
    assert.ok(CATEGORY_POLICIES[category].defaultSnoozeMinutes >= 10)
  }
  assert.equal(validateMedicationSafety({ category: 'medication', aiGenerated: true, dosageConfirmed: true }).allowed, false)
  assert.equal(validateMedicationSafety({ category: 'medication', aiGenerated: false, dosageConfirmed: false }).allowed, false)
  assert.equal(validateMedicationSafety({ category: 'medication', aiGenerated: false, dosageConfirmed: true }).allowed, true)
})

test('Completed, Not Completed, and Remind Later update occurrence state accurately', () => {
  const base = makeOccurrence({ category: 'hydration', attempts: 1 })
  const completed = applyUserResponseToOccurrence(base, 'completed', 2_000_000)
  assert.equal(completed.occurrence.userResponse, 'completed')
  assert.equal(completed.occurrence.completionTimestamp, 2_000_000)
  assert.equal(completed.occurrence.nextAttemptAtMillis, null)
  assert.equal(evaluateOccurrenceTick(completed.occurrence, 9_000_000, 'Lakshmi Amma').action, 'none')

  const medBase = makeOccurrence({ category: 'medication', title: 'Morning BP tablet', attempts: 1 })
  const notCompleted = applyUserResponseToOccurrence(medBase, 'not_completed', 2_000_000)
  assert.equal(notCompleted.occurrence.userResponse, 'not_completed')
  assert.equal(notCompleted.shouldNotifyGuardianConcern, true)
  assert.equal(evaluateOccurrenceTick(notCompleted.occurrence, 9_000_000, 'Lakshmi Amma').action, 'none')

  const snoozed = applyUserResponseToOccurrence(base, 'snoozed', 2_000_000, 15)
  assert.equal(snoozed.occurrence.userResponse, 'snoozed')
  assert.equal(snoozed.occurrence.snoozeUntilMillis, 2_000_000 + 15 * 60_000)
  // No duplicate notifications before snooze expires
  assert.equal(evaluateOccurrenceTick(snoozed.occurrence, 2_000_000 + 5 * 60_000, 'Lakshmi Amma').action, 'none')
  // Fires safely once snooze expires
  const resumed = evaluateOccurrenceTick(snoozed.occurrence, 2_000_000 + 15 * 60_000, 'Lakshmi Amma')
  assert.equal(resumed.action, 'dispatch_attempt')
})

test('Three-attempt rule: waits configured intervals for 1, 2, 3 unanswered attempts then escalates to guardian', () => {
  const intervalMs = CATEGORY_POLICIES.hydration.retryIntervalMinutes * 60_000
  const finalMs = CATEGORY_POLICIES.hydration.finalWindowMinutes * 60_000
  let occ = makeOccurrence({ category: 'hydration', scheduledForMillis: 1_000_000 })

  // Attempt 1
  const t1 = evaluateOccurrenceTick(occ, 1_000_000, 'Lakshmi Amma')
  assert.equal(t1.action, 'dispatch_attempt')
  if (t1.action !== 'dispatch_attempt') throw new Error('Expected attempt 1')
  assert.equal(t1.attemptNumber, 1)
  occ = t1.occurrence

  // Immediately after attempt 1: does NOT send attempt 2
  assert.equal(evaluateOccurrenceTick(occ, 1_000_000 + 60_000, 'Lakshmi Amma').action, 'none')

  // Attempt 2 after interval
  const t2 = evaluateOccurrenceTick(occ, 1_000_000 + intervalMs, 'Lakshmi Amma')
  assert.equal(t2.action, 'dispatch_attempt')
  if (t2.action !== 'dispatch_attempt') throw new Error('Expected attempt 2')
  assert.equal(t2.attemptNumber, 2)
  occ = t2.occurrence

  // Attempt 3 after second interval
  const t3 = evaluateOccurrenceTick(occ, 1_000_000 + 2 * intervalMs, 'Lakshmi Amma')
  assert.equal(t3.action, 'dispatch_attempt')
  if (t3.action !== 'dispatch_attempt') throw new Error('Expected attempt 3')
  assert.equal(t3.attemptNumber, 3)
  occ = t3.occurrence

  // Before final window: still no escalation
  assert.equal(evaluateOccurrenceTick(occ, 1_000_000 + 2 * intervalMs + 60_000, 'Lakshmi Amma').action, 'none')

  // After final window: escalate to guardian
  const esc = evaluateOccurrenceTick(occ, 1_000_000 + 2 * intervalMs + finalMs, 'Lakshmi Amma')
  assert.equal(esc.action, 'escalate_to_guardian')
  if (esc.action !== 'escalate_to_guardian') throw new Error('Expected escalation')
  assert.equal(esc.occurrence.userResponse, 'unanswered')
  assert.equal(esc.occurrence.escalationStatus, 'alerted')
  assert.match(esc.alertText, /SWAYAM REMINDER ALERT/)
  assert.match(esc.alertText, /Lakshmi Amma has not responded to three hydration reminders/)
  assert.match(esc.alertText, /Would you like Swayam to send another reminder\?/)
})

test('Guardian YES schedules one extra reminder without marking completed; Guardian NO keeps unanswered; duplicate callbacks blocked', async () => {
  const actions = new Map<string, TelegramActionRecord>()
  const occurrences = new Map<string, ReminderOccurrence>()
  const seenUpdates = new Set<number>()
  const edited: string[] = []
  const answers: string[] = []

  const occYes = makeOccurrence({
    occurrenceId: 'occ-yes',
    attempts: 3,
    userResponse: 'unanswered',
    escalationStatus: 'alerted',
    nextAttemptAtMillis: null,
  })
  const occNo = makeOccurrence({
    occurrenceId: 'occ-no',
    attempts: 3,
    userResponse: 'unanswered',
    escalationStatus: 'alerted',
    nextAttemptAtMillis: null,
  })
  occurrences.set('occ-yes', occYes)
  occurrences.set('occ-no', occNo)

  actions.set('act_yes_01', {
    schemaVersion: 1,
    actionId: 'act_yes_01',
    type: 'reminder_escalation',
    guardianUid: 'guardian-1',
    seniorId: 'senior-1',
    requiredScope: 'reminders',
    reminderId: 'rem-1',
    occurrenceId: 'occ-yes',
    question: 'SWAYAM REMINDER ALERT',
    status: 'pending',
    expiresAtMillis: 9_999_999,
    telegramChatId: '500',
  })
  actions.set('act_no_002', {
    schemaVersion: 1,
    actionId: 'act_no_002',
    type: 'reminder_escalation',
    guardianUid: 'guardian-1',
    seniorId: 'senior-1',
    requiredScope: 'reminders',
    reminderId: 'rem-1',
    occurrenceId: 'occ-no',
    question: 'SWAYAM REMINDER ALERT',
    status: 'pending',
    expiresAtMillis: 9_999_999,
    telegramChatId: '500',
  })

  const keyboard = buildYesNoKeyboard('act_yes_01')
  assert.equal(keyboard.inline_keyboard[0].length, 2)

  const api: TelegramApiClient = {
    async sendMessage() { return { messageId: 1 } },
    async editMessageText(_c, _m, text) { edited.push(text) },
    async answerCallbackQuery(_id, text) { answers.push(text) },
    async getBotUsername() { return 'SwayamBot' },
  }

  const store: TelegramStore = {
    async recordWebhookUpdateOnce(id) {
      if (seenUpdates.has(id)) return false
      seenUpdates.add(id)
      return true
    },
    async consumeLinkToken() { return { ok: false, reason: 'not_found' } },
    async resolveGuardianByChatId(chatId) { return chatId === '500' ? 'guardian-1' : null },
    async processYesNoCallback({ actionId, decision, chatId, guardianUid, nowMillis }) {
      const action = actions.get(actionId)
      if (!action) return { ok: false, reason: 'not_found' }
      if (action.guardianUid !== guardianUid || action.telegramChatId !== chatId) return { ok: false, reason: 'unauthorized' }
      if (action.status === 'responded') return { ok: false, reason: 'duplicate', existingDecision: action.decision }
      action.status = 'responded'
      action.decision = decision
      const occ = occurrences.get(action.occurrenceId!)!
      occurrences.set(action.occurrenceId!, applyGuardianEscalationDecision(occ, decision, nowMillis))
      return { ok: true, question: action.question, decision, seniorId: action.seniorId }
    },
  }

  // Guardian taps YES
  const yesRes = await processTelegramUpdate(
    { update_id: 1, callback_query: { id: 'q1', from: { id: 500 }, message: { message_id: 10, chat: { id: 500 } }, data: 'yn:act_yes_01:yes' } },
    store,
    api,
    5_000_000,
  )
  assert.equal(yesRes.status, 'callback_recorded')
  const updatedYes = occurrences.get('occ-yes')!
  assert.equal(updatedYes.guardianResponse, 'yes')
  assert.equal(updatedYes.extraReminderScheduled, true)
  assert.notEqual(updatedYes.userResponse, 'completed')

  // Extra reminder dispatches attempt 4
  const extraTick = evaluateOccurrenceTick(updatedYes, 5_000_000, 'Lakshmi Amma')
  assert.equal(extraTick.action, 'dispatch_attempt')
  if (extraTick.action === 'dispatch_attempt') assert.equal(extraTick.attemptNumber, 4)

  // Duplicate callback is rejected without re-executing
  const dupRes = await processTelegramUpdate(
    { update_id: 2, callback_query: { id: 'q2', from: { id: 500 }, message: { message_id: 10, chat: { id: 500 } }, data: 'yn:act_yes_01:no' } },
    store,
    api,
    5_001_000,
  )
  assert.equal(dupRes.status, 'callback_duplicate')
  assert.equal(occurrences.get('occ-yes')!.guardianResponse, 'yes')

  // Guardian taps NO
  const noRes = await processTelegramUpdate(
    { update_id: 3, callback_query: { id: 'q3', from: { id: 500 }, message: { message_id: 11, chat: { id: 500 } }, data: 'yn:act_no_002:no' } },
    store,
    api,
    5_002_000,
  )
  assert.equal(noRes.status, 'callback_recorded')
  const updatedNo = occurrences.get('occ-no')!
  assert.equal(updatedNo.guardianResponse, 'no')
  assert.equal(updatedNo.extraReminderScheduled, false)
  assert.equal(updatedNo.userResponse, 'unanswered')
  assert.equal(evaluateOccurrenceTick(updatedNo, 6_000_000, 'Lakshmi Amma').action, 'none')
  assert.equal(edited.length, 2)
})

test('recurring schedules and timezone differences compute distinct UTC timestamps', () => {
  const baseUtc = Date.UTC(2026, 10, 26, 0, 0, 0) // 2026-11-26 00:00 UTC
  const kolkata = computeNextOccurrenceMillis(
    { scheduledTime: '08:00', timezone: 'Asia/Kolkata', recurrence: { type: 'daily' } },
    baseUtc,
  )!
  const newYork = computeNextOccurrenceMillis(
    { scheduledTime: '08:00', timezone: 'America/New_York', recurrence: { type: 'daily' } },
    baseUtc,
  )!
  // Asia/Kolkata is UTC+5:30 -> 08:00 IST is 02:30 UTC; America/New_York is UTC-5 -> 08:00 EST is 13:00 UTC (10.5 hours later)
  assert.equal(newYork - kolkata, 10.5 * 60 * 60 * 1000)

  const interval = computeNextOccurrenceMillis(
    { scheduledTime: '', timezone: 'Asia/Kolkata', recurrence: { type: 'interval_hours', intervalHours: 2 } },
    baseUtc,
  )
  assert.equal(interval, baseUtc + 2 * 60 * 60 * 1000)

  const once = computeNextOccurrenceMillis(
    { scheduledTime: '09:00', timezone: 'Asia/Kolkata', recurrence: { type: 'once', dateIso: '2026-12-01' } },
    baseUtc,
  )
  assert.ok(once !== null && once > baseUtc)
})
