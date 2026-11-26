import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import {
  applySosGuardianDecision,
  buildSosTelegramMessage,
  formatEmergencyTime,
  LOCAL_EMERGENCY_GUIDANCE,
  type EmergencyEventRecord,
} from './emergencySos.js'
import { buildYesNoKeyboard, processTelegramUpdate, type TelegramActionRecord, type TelegramApiClient, type TelegramStore } from './telegram.js'

function makeSosEvent(overrides: Partial<EmergencyEventRecord> = {}): EmergencyEventRecord {
  return {
    schemaVersion: 1,
    eventId: 'sos_1234',
    seniorId: 'senior-1',
    seniorName: 'Lakshmi Amma',
    status: 'active',
    createdAtMillis: 1_000_000,
    eventTimeLabel: formatEmergencyTime(1_000_000, 'Asia/Kolkata'),
    note: '',
    localEmergencyGuidance: LOCAL_EMERGENCY_GUIDANCE,
    notifiedGuardians: ['guardian-1'],
    backupGuardians: ['guardian-2'],
    backupEscalated: false,
    responses: [],
    resolvedAtMillis: null,
    resolvedBy: null,
    updatedAtMillis: 1_000_000,
    ...overrides,
  }
}

test('SOS message format and local emergency guidance meet safety requirements', () => {
  const msg = buildSosTelegramMessage('Lakshmi Amma', '26 Nov 2026, 4:40 AM')
  assert.match(msg, /SWAYAM — URGENT ASSISTANCE REQUEST/)
  assert.match(msg, /Lakshmi Amma has requested immediate assistance\./)
  assert.match(msg, /Time: 26 Nov 2026, 4:40 AM/)
  assert.match(msg, /Can you respond to this request\?/)
  assert.match(LOCAL_EMERGENCY_GUIDANCE, /112/)
  const kb = buildYesNoKeyboard('sos_act_01')
  assert.equal(kb.inline_keyboard[0].length, 2)
})

test('SOS YES records responding guardian without closing emergency; SOS NO triggers backup escalation without dismissing', async () => {
  const events = new Map<string, EmergencyEventRecord>()
  const actions = new Map<string, TelegramActionRecord>()
  const seen = new Set<number>()
  let backupTriggered = false

  events.set('sos_yes', makeSosEvent({ eventId: 'sos_yes' }))
  events.set('sos_no', makeSosEvent({ eventId: 'sos_no' }))

  actions.set('act_sos_yes1', {
    schemaVersion: 1,
    actionId: 'act_sos_yes1',
    type: 'emergency_sos',
    guardianUid: 'guardian-1',
    seniorId: 'senior-1',
    requiredScope: null,
    eventId: 'sos_yes',
    question: buildSosTelegramMessage('Lakshmi Amma', '4:40 AM'),
    status: 'pending',
    expiresAtMillis: 9_999_999,
    telegramChatId: '501',
  })
  actions.set('act_sos_no_2', {
    schemaVersion: 1,
    actionId: 'act_sos_no_2',
    type: 'emergency_sos',
    guardianUid: 'guardian-1',
    seniorId: 'senior-1',
    requiredScope: null,
    eventId: 'sos_no',
    question: buildSosTelegramMessage('Lakshmi Amma', '4:40 AM'),
    status: 'pending',
    expiresAtMillis: 9_999_999,
    telegramChatId: '501',
  })

  const api: TelegramApiClient = {
    async sendMessage() { return { messageId: 1 } },
    async editMessageText() {},
    async answerCallbackQuery() {},
    async getBotUsername() { return 'AurapositiveBot' },
  }

  const store: TelegramStore = {
    async recordWebhookUpdateOnce(id) { if (seen.has(id)) return false; seen.add(id); return true },
    async consumeLinkToken() { return { ok: false, reason: 'not_found' } },
    async resolveGuardianByChatId(chatId) { return chatId === '501' ? 'guardian-1' : null },
    async processYesNoCallback({ actionId, decision, chatId, guardianUid, nowMillis }) {
      const action = actions.get(actionId)
      if (!action) return { ok: false, reason: 'not_found' }
      if (action.guardianUid !== guardianUid || action.telegramChatId !== chatId) return { ok: false, reason: 'unauthorized' }
      if (action.status === 'responded') return { ok: false, reason: 'duplicate', existingDecision: action.decision }
      action.status = 'responded'
      action.decision = decision
      const current = events.get(action.eventId!)!
      const next = applySosGuardianDecision(current, guardianUid, decision, nowMillis)
      events.set(action.eventId!, next.event)
      if (next.shouldEscalateBackup) backupTriggered = true
      return { ok: true, question: action.question, decision, seniorId: action.seniorId }
    },
  }

  // YES: acknowledged_responding, NOT resolved
  const yesRes = await processTelegramUpdate(
    { update_id: 1, callback_query: { id: 'q1', from: { id: 501 }, message: { message_id: 1, chat: { id: 501 } }, data: 'yn:act_sos_yes1:yes' } },
    store,
    api,
    2_000,
  )
  assert.equal(yesRes.status, 'callback_recorded')
  const evYes = events.get('sos_yes')!
  assert.equal(evYes.status, 'acknowledged_responding')
  assert.notEqual(evYes.status, 'resolved')
  assert.equal(evYes.responses[0].decision, 'yes')
  assert.equal(evYes.responses[0].acknowledgedAtMillis, 2_000)

  // Duplicate callback blocked
  const dup = await processTelegramUpdate(
    { update_id: 2, callback_query: { id: 'q2', from: { id: 501 }, message: { message_id: 1, chat: { id: 501 } }, data: 'yn:act_sos_yes1:no' } },
    store,
    api,
    2_500,
  )
  assert.equal(dup.status, 'callback_duplicate')

  // NO: keeps emergency active and triggers backup escalation
  const noRes = await processTelegramUpdate(
    { update_id: 3, callback_query: { id: 'q3', from: { id: 501 }, message: { message_id: 2, chat: { id: 501 } }, data: 'yn:act_sos_no_2:no' } },
    store,
    api,
    3_000,
  )
  assert.equal(noRes.status, 'callback_recorded')
  const evNo = events.get('sos_no')!
  assert.equal(evNo.status, 'active')
  assert.equal(evNo.backupEscalated, true)
  assert.equal(backupTriggered, true)
})
