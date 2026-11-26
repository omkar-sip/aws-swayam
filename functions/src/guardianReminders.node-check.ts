import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import {
  applyGuardianReminderTelegramDecision,
  buildGuardianConfirmationText,
  buildUpcomingSummaryText,
  validateGuardianReminderInput,
  type GuardianManagedReminder,
} from './guardianReminders.js'
import {
  processTelegramUpdate,
  verifyPatientGrantAccess,
  type TelegramActionRecord,
  type TelegramApiClient,
  type TelegramStore,
} from './telegram.js'

function makeReminder(overrides: Partial<GuardianManagedReminder> = {}): GuardianManagedReminder {
  return {
    schemaVersion: 2,
    id: 'rem-1',
    elderlyUserId: 'senior-1',
    seniorId: 'senior-1',
    category: 'hydration',
    title: 'Morning hydration',
    description: 'One glass of water',
    scheduledTime: '11:00 AM',
    localTime: '11:00 AM',
    timezone: 'Asia/Kolkata',
    recurrence: { type: 'daily' },
    active: false,
    status: 'pending_telegram_approval',
    dosageConfirmed: false,
    aiGenerated: false,
    pendingChange: null,
    nextOccurrenceAtMillis: null,
    createdAtMillis: 1_000_000,
    updatedAtMillis: 1_000_000,
    ...overrides,
  }
}

test('validates all 6 categories, rejects unconfirmed medication, and builds Telegram confirmation text', () => {
  for (const cat of ['hydration', 'meals', 'medication', 'activity', 'appointments', 'sleep'] as const) {
    const res = validateGuardianReminderInput({
      category: cat,
      title: `${cat} reminder`,
      scheduledTime: '11:00 AM',
      timezone: 'Asia/Kolkata',
      recurrence: { type: 'daily' },
      dosageConfirmed: cat === 'medication',
    })
    assert.equal(res.ok, true)
  }

  const unconfirmedMed = validateGuardianReminderInput({
    category: 'medication',
    title: 'Metformin',
    scheduledTime: '08:00 AM',
    dosageConfirmed: false,
  })
  assert.equal(unconfirmedMed.ok, false)

  const confirmText = buildGuardianConfirmationText({
    operation: 'create',
    seniorName: 'Lakshmi Amma',
    category: 'hydration',
    title: 'Drink water',
    scheduledTime: '11:00 AM',
    recurrence: { type: 'daily' },
  })
  assert.match(confirmText, /SWAYAM REMINDER UPDATE/)
  assert.match(confirmText, /Lakshmi Amma/)
  assert.match(confirmText, /Approve this reminder\?/)
})

test('Telegram YES/NO handles create, edit, delete, expiration, duplicate, unauthorized guardian, and multiple elders', async () => {
  const reminders = new Map<string, GuardianManagedReminder>()
  const actions = new Map<string, TelegramActionRecord>()
  const grants = new Map<string, { status: string; scopes: Record<string, boolean> }>()
  const seenUpdates = new Set<number>()
  const edited: string[] = []
  const answers: string[] = []

  // Multiple elderly users with distinct grants
  grants.set('senior-1:guardian-1', { status: 'approved', scopes: { reminders: true } })
  grants.set('senior-2:guardian-1', { status: 'approved', scopes: { reminders: true } })
  // guardian-2 has revoked access to senior-1
  grants.set('senior-1:guardian-2', { status: 'revoked', scopes: { reminders: true } })

  reminders.set('senior-1:rem-create', makeReminder({ id: 'rem-create', seniorId: 'senior-1', elderlyUserId: 'senior-1' }))
  reminders.set('senior-2:rem-reject', makeReminder({ id: 'rem-reject', seniorId: 'senior-2', elderlyUserId: 'senior-2', title: 'Evening walk', category: 'activity' }))
  reminders.set('senior-1:rem-edit', makeReminder({
    id: 'rem-edit',
    active: true,
    status: 'active',
    title: 'Old title',
    pendingChange: {
      operation: 'edit',
      title: 'Updated title',
      scheduledTime: '05:00 PM',
      recurrence: { type: 'daily' },
      requestedBy: 'guardian-1',
      requestedAtMillis: 1_000,
    },
  }))
  reminders.set('senior-1:rem-del', makeReminder({
    id: 'rem-del',
    active: true,
    status: 'active',
    title: 'To delete',
    pendingChange: { operation: 'delete', requestedBy: 'guardian-1', requestedAtMillis: 1_000 },
  }))

  actions.set('act_create_1', {
    schemaVersion: 1,
    actionId: 'act_create_1',
    type: 'guardian_reminder_confirm',
    operation: 'create',
    guardianUid: 'guardian-1',
    seniorId: 'senior-1',
    requiredScope: 'reminders',
    reminderId: 'rem-create',
    question: 'Approve create?',
    status: 'pending',
    expiresAtMillis: 100_000,
    telegramChatId: '501',
  })
  actions.set('act_reject_2', {
    schemaVersion: 1,
    actionId: 'act_reject_2',
    type: 'guardian_reminder_confirm',
    operation: 'create',
    guardianUid: 'guardian-1',
    seniorId: 'senior-2',
    requiredScope: 'reminders',
    reminderId: 'rem-reject',
    question: 'Approve create for senior 2?',
    status: 'pending',
    expiresAtMillis: 100_000,
    telegramChatId: '501',
  })
  actions.set('act_edit_003', {
    schemaVersion: 1,
    actionId: 'act_edit_003',
    type: 'guardian_reminder_confirm',
    operation: 'edit',
    guardianUid: 'guardian-1',
    seniorId: 'senior-1',
    requiredScope: 'reminders',
    reminderId: 'rem-edit',
    question: 'Approve edit?',
    status: 'pending',
    expiresAtMillis: 100_000,
    telegramChatId: '501',
  })
  actions.set('act_del_0004', {
    schemaVersion: 1,
    actionId: 'act_del_0004',
    type: 'guardian_reminder_confirm',
    operation: 'delete',
    guardianUid: 'guardian-1',
    seniorId: 'senior-1',
    requiredScope: 'reminders',
    reminderId: 'rem-del',
    question: 'Confirm delete?',
    status: 'pending',
    expiresAtMillis: 100_000,
    telegramChatId: '501',
  })
  actions.set('act_expired5', {
    schemaVersion: 1,
    actionId: 'act_expired5',
    type: 'guardian_reminder_confirm',
    operation: 'create',
    guardianUid: 'guardian-1',
    seniorId: 'senior-1',
    requiredScope: 'reminders',
    reminderId: 'rem-create',
    question: 'Expired?',
    status: 'pending',
    expiresAtMillis: 500,
    telegramChatId: '501',
  })
  actions.set('act_unauth06', {
    schemaVersion: 1,
    actionId: 'act_unauth06',
    type: 'guardian_reminder_confirm',
    operation: 'delete',
    guardianUid: 'guardian-2',
    seniorId: 'senior-1',
    requiredScope: 'reminders',
    reminderId: 'rem-del',
    question: 'Revoked guardian?',
    status: 'pending',
    expiresAtMillis: 100_000,
    telegramChatId: '502',
  })

  const api: TelegramApiClient = {
    async sendMessage() { return { messageId: 1 } },
    async editMessageText(_c, _m, text) { edited.push(text) },
    async answerCallbackQuery(_id, text) { answers.push(text) },
    async getBotUsername() { return 'AurapositiveBot' },
  }

  const store: TelegramStore = {
    async recordWebhookUpdateOnce(id) {
      if (seenUpdates.has(id)) return false
      seenUpdates.add(id)
      return true
    },
    async consumeLinkToken() { return { ok: false, reason: 'not_found' } },
    async resolveGuardianByChatId(chatId) {
      if (chatId === '501') return 'guardian-1'
      if (chatId === '502') return 'guardian-2'
      return null
    },
    async processYesNoCallback({ actionId, decision, chatId, guardianUid, nowMillis }) {
      const action = actions.get(actionId)
      if (!action) return { ok: false, reason: 'not_found' }
      if (action.guardianUid !== guardianUid || action.telegramChatId !== chatId) return { ok: false, reason: 'unauthorized' }
      if (action.status === 'responded') return { ok: false, reason: 'duplicate', existingDecision: action.decision }
      if (action.expiresAtMillis < nowMillis) {
        action.status = 'expired'
        return { ok: false, reason: 'expired' }
      }
      const grant = grants.get(`${action.seniorId}:${guardianUid}`)
      if (!verifyPatientGrantAccess(grant, action.requiredScope)) return { ok: false, reason: 'access_revoked' }
      action.status = 'responded'
      action.decision = decision
      const key = `${action.seniorId}:${action.reminderId}`
      const rem = reminders.get(key)!
      reminders.set(key, applyGuardianReminderTelegramDecision(rem, action.operation!, decision, nowMillis))
      return { ok: true, question: action.question, decision, seniorId: action.seniorId }
    },
  }

  // 1. YES activates created reminder
  const createYes = await processTelegramUpdate(
    { update_id: 1, callback_query: { id: 'c1', from: { id: 501 }, message: { message_id: 1, chat: { id: 501 } }, data: 'yn:act_create_1:yes' } },
    store,
    api,
    2_000,
  )
  assert.equal(createYes.status, 'callback_recorded')
  assert.equal(reminders.get('senior-1:rem-create')!.active, true)
  assert.equal(reminders.get('senior-1:rem-create')!.status, 'active')
  assert.ok(reminders.get('senior-1:rem-create')!.nextOccurrenceAtMillis !== null)

  // 2. Duplicate callback rejected
  const dup = await processTelegramUpdate(
    { update_id: 2, callback_query: { id: 'c2', from: { id: 501 }, message: { message_id: 1, chat: { id: 501 } }, data: 'yn:act_create_1:no' } },
    store,
    api,
    2_100,
  )
  assert.equal(dup.status, 'callback_duplicate')
  assert.equal(reminders.get('senior-1:rem-create')!.status, 'active')

  // 3. NO rejects second elder's pending reminder without activating
  const rejectNo = await processTelegramUpdate(
    { update_id: 3, callback_query: { id: 'c3', from: { id: 501 }, message: { message_id: 2, chat: { id: 501 } }, data: 'yn:act_reject_2:no' } },
    store,
    api,
    2_200,
  )
  assert.equal(rejectNo.status, 'callback_recorded')
  assert.equal(reminders.get('senior-2:rem-reject')!.active, false)
  assert.equal(reminders.get('senior-2:rem-reject')!.status, 'rejected')

  // 4. YES applies edit
  await processTelegramUpdate(
    { update_id: 4, callback_query: { id: 'c4', from: { id: 501 }, message: { message_id: 3, chat: { id: 501 } }, data: 'yn:act_edit_003:yes' } },
    store,
    api,
    2_300,
  )
  assert.equal(reminders.get('senior-1:rem-edit')!.title, 'Updated title')
  assert.equal(reminders.get('senior-1:rem-edit')!.pendingChange, null)

  // 5. YES confirms delete
  await processTelegramUpdate(
    { update_id: 5, callback_query: { id: 'c5', from: { id: 501 }, message: { message_id: 4, chat: { id: 501 } }, data: 'yn:act_del_0004:yes' } },
    store,
    api,
    2_400,
  )
  assert.equal(reminders.get('senior-1:rem-del')!.active, false)
  assert.equal(reminders.get('senior-1:rem-del')!.status, 'deleted')

  // 6. Expired confirmation rejected
  const expRes = await processTelegramUpdate(
    { update_id: 6, callback_query: { id: 'c6', from: { id: 501 }, message: { message_id: 5, chat: { id: 501 } }, data: 'yn:act_expired5:yes' } },
    store,
    api,
    2_500,
  )
  assert.equal(expRes.status, 'callback_rejected')

  // 7. Unauthorized/revoked guardian rejected
  const unauthRes = await processTelegramUpdate(
    { update_id: 7, callback_query: { id: 'c7', from: { id: 502 }, message: { message_id: 6, chat: { id: 502 } }, data: 'yn:act_unauth06:yes' } },
    store,
    api,
    2_600,
  )
  assert.equal(unauthRes.status, 'callback_rejected')

  // 8. Read-only upcoming summary includes dashboard link
  const summary = buildUpcomingSummaryText('Lakshmi Amma', [reminders.get('senior-1:rem-create')!], 'https://swayam-sahayak.web.app')
  assert.match(summary, /SWAYAM UPCOMING REMINDERS — Lakshmi Amma/)
  assert.match(summary, /https:\/\/swayam-sahayak\.web\.app/)
  assert.equal(edited.length, 4)
})
