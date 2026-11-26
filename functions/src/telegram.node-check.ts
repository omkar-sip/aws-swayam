import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import {
  buildYesNoKeyboard,
  generateLinkToken,
  isValidTelegramUpdate,
  parseYesNoCallbackData,
  processTelegramUpdate,
  verifyPatientGrantAccess,
  verifyTelegramSecretHeader,
  type TelegramActionRecord,
  type TelegramApiClient,
  type TelegramLinkTokenRecord,
  type TelegramStore,
} from './telegram.js'

function createInMemoryHarness() {
  const updates = new Set<number>()
  const tokens = new Map<string, TelegramLinkTokenRecord>()
  const guardianRoles = new Set<string>(['guardian-1', 'guardian-2'])
  const linkedChats = new Map<string, string>() // chatId -> guardianUid
  const userLinks = new Map<string, string | null>() // guardianUid -> chatId | null
  const actions = new Map<string, TelegramActionRecord>()
  const grants = new Map<string, { status: string; scopes: Record<string, boolean> }>()

  const sentMessages: Array<{ chatId: string; text: string; replyMarkup?: unknown }> = []
  const editedMessages: Array<{ chatId: string; messageId: number; text: string; replyMarkup?: unknown }> = []
  const callbackAnswers: Array<{ id: string; text: string }> = []

  const api: TelegramApiClient = {
    async sendMessage(chatId, text, replyMarkup) {
      sentMessages.push({ chatId, text, replyMarkup })
      return { messageId: 100 + sentMessages.length }
    },
    async editMessageText(chatId, messageId, text, replyMarkup) {
      editedMessages.push({ chatId, messageId, text, replyMarkup })
    },
    async answerCallbackQuery(id, text) {
      callbackAnswers.push({ id, text })
    },
    async getBotUsername() {
      return 'SwayamTestBot'
    },
  }

  const store: TelegramStore = {
    async recordWebhookUpdateOnce(updateId) {
      if (updates.has(updateId)) return false
      updates.add(updateId)
      return true
    },
    async consumeLinkToken(tokenHash, chatId, _profile, nowMillis) {
      const record = tokens.get(tokenHash)
      if (!record) return { ok: false, reason: 'not_found' }
      if (record.status !== 'pending') return { ok: false, reason: 'already_used' }
      if (record.expiresAtMillis < nowMillis) return { ok: false, reason: 'expired' }
      if (!guardianRoles.has(record.guardianUid)) return { ok: false, reason: 'not_guardian' }

      const prevChat = userLinks.get(record.guardianUid)
      if (prevChat && prevChat !== chatId) linkedChats.delete(prevChat)

      record.status = 'used'
      record.telegramChatId = chatId
      userLinks.set(record.guardianUid, chatId)
      linkedChats.set(chatId, record.guardianUid)
      return { ok: true, guardianUid: record.guardianUid }
    },
    async resolveGuardianByChatId(chatId) {
      const uid = linkedChats.get(chatId)
      if (!uid) return null
      return userLinks.get(uid) === chatId ? uid : null
    },
    async processYesNoCallback({ actionId, decision, chatId, guardianUid, nowMillis }) {
      const action = actions.get(actionId)
      if (!action) return { ok: false, reason: 'not_found' }
      if (action.guardianUid !== guardianUid || action.telegramChatId !== chatId) {
        return { ok: false, reason: 'unauthorized' }
      }
      if (action.status === 'responded') {
        return { ok: false, reason: 'duplicate', existingDecision: action.decision }
      }
      if (action.status === 'expired' || action.expiresAtMillis < nowMillis) {
        action.status = 'expired'
        return { ok: false, reason: 'expired' }
      }
      if (action.seniorId) {
        const grant = grants.get(`${action.seniorId}:${guardianUid}`)
        if (!verifyPatientGrantAccess(grant, action.requiredScope)) {
          return { ok: false, reason: 'access_revoked' }
        }
      }
      action.status = 'responded'
      action.decision = decision
      action.respondedByChatId = chatId
      return { ok: true, question: action.question, decision, seniorId: action.seniorId }
    },
  }

  return {
    tokens,
    linkedChats,
    userLinks,
    actions,
    grants,
    sentMessages,
    editedMessages,
    callbackAnswers,
    api,
    store,
    disconnect(guardianUid: string) {
      const chatId = userLinks.get(guardianUid)
      if (chatId) linkedChats.delete(chatId)
      userLinks.set(guardianUid, null)
    },
  }
}

test('webhook secret verification rejects missing/invalid secrets and accepts matching secret', () => {
  assert.equal(verifyTelegramSecretHeader('secret-123', 'secret-123'), true)
  assert.equal(verifyTelegramSecretHeader('wrong', 'secret-123'), false)
  assert.equal(verifyTelegramSecretHeader(undefined, 'secret-123'), false)
  assert.equal(verifyTelegramSecretHeader('secret-123', ''), false)
  assert.equal(isValidTelegramUpdate({ update_id: 42 }), true)
  assert.equal(isValidTelegramUpdate({}), false)
})

test('YES/NO keyboard strictly enforces exactly two buttons and valid callback data', () => {
  const keyboard = buildYesNoKeyboard('action_12345678')
  assert.equal(keyboard.inline_keyboard.length, 1)
  assert.equal(keyboard.inline_keyboard[0].length, 2)
  assert.equal(keyboard.inline_keyboard[0][0].text, '✅ YES')
  assert.equal(keyboard.inline_keyboard[0][1].text, '❌ NO')
  assert.deepEqual(parseYesNoCallbackData('yn:action_12345678:yes'), { actionId: 'action_12345678', decision: 'yes' })
  assert.deepEqual(parseYesNoCallbackData('yn:action_12345678:no'), { actionId: 'action_12345678', decision: 'no' })
  assert.equal(parseYesNoCallbackData('free_text_action'), null)
})

test('account linking succeeds once, rejects invalid/expired tokens, and blocks token replay', async () => {
  const h = createInMemoryHarness()
  const { token, tokenHash } = generateLinkToken()
  h.tokens.set(tokenHash, {
    schemaVersion: 1,
    guardianUid: 'guardian-1',
    status: 'pending',
    expiresAtMillis: 10_000,
  })

  // Invalid token rejected
  const invalidRes = await processTelegramUpdate(
    { update_id: 1, message: { message_id: 1, chat: { id: 999 }, text: '/start invalid_tok' } },
    h.store,
    h.api,
    5_000,
  )
  assert.equal(invalidRes.status, 'link_rejected')

  // Valid token links guardian-1 to chat 999
  const linkRes = await processTelegramUpdate(
    { update_id: 2, message: { message_id: 2, chat: { id: 999 }, text: `/start ${token}` } },
    h.store,
    h.api,
    5_000,
  )
  assert.equal(linkRes.status, 'linked')
  assert.equal(h.linkedChats.get('999'), 'guardian-1')
  assert.match(h.sentMessages.at(-1)!.text, /connected to Swayam/i)

  // Replay with same token is rejected
  const replayRes = await processTelegramUpdate(
    { update_id: 3, message: { message_id: 3, chat: { id: 888 }, text: `/start ${token}` } },
    h.store,
    h.api,
    6_000,
  )
  assert.equal(replayRes.status, 'link_rejected')
  assert.equal(h.linkedChats.get('888'), undefined)

  // Expired token rejected
  const expired = generateLinkToken()
  h.tokens.set(expired.tokenHash, {
    schemaVersion: 1,
    guardianUid: 'guardian-2',
    status: 'pending',
    expiresAtMillis: 1_000,
  })
  const expiredRes = await processTelegramUpdate(
    { update_id: 4, message: { message_id: 4, chat: { id: 777 }, text: `/start ${expired.token}` } },
    h.store,
    h.api,
    5_000,
  )
  assert.equal(expiredRes.status, 'link_rejected')
})

test('YES/NO callbacks record response, update message, prevent duplicates, and reject unauthorized chats', async () => {
  const h = createInMemoryHarness()
  const { token, tokenHash } = generateLinkToken()
  h.tokens.set(tokenHash, {
    schemaVersion: 1,
    guardianUid: 'guardian-1',
    status: 'pending',
    expiresAtMillis: 20_000,
  })
  await processTelegramUpdate(
    { update_id: 10, message: { message_id: 1, chat: { id: 500 }, text: `/start ${token}` } },
    h.store,
    h.api,
    1_000,
  )

  h.grants.set('senior-1:guardian-1', { status: 'approved', scopes: { checkins: true } })
  h.actions.set('act_yes_1234', {
    schemaVersion: 1,
    actionId: 'act_yes_1234',
    type: 'checkin_ack',
    guardianUid: 'guardian-1',
    seniorId: 'senior-1',
    requiredScope: 'checkins',
    question: 'Confirm you saw the check-in?',
    status: 'pending',
    expiresAtMillis: 50_000,
    telegramChatId: '500',
    telegramMessageId: 55,
  })
  h.actions.set('act_no_12345', {
    schemaVersion: 1,
    actionId: 'act_no_12345',
    type: 'checkin_ack',
    guardianUid: 'guardian-1',
    seniorId: 'senior-1',
    requiredScope: 'checkins',
    question: 'Approve reminder change?',
    status: 'pending',
    expiresAtMillis: 50_000,
    telegramChatId: '500',
    telegramMessageId: 56,
  })

  // Unauthorized chat rejected
  const unauth = await processTelegramUpdate(
    {
      update_id: 11,
      callback_query: {
        id: 'cb-unauth',
        from: { id: 9999 },
        message: { message_id: 55, chat: { id: 9999 } },
        data: 'yn:act_yes_1234:yes',
      },
    },
    h.store,
    h.api,
    2_000,
  )
  assert.equal(unauth.status, 'callback_rejected')
  assert.equal(h.actions.get('act_yes_1234')!.status, 'pending')

  // YES callback succeeds and edits message
  const yesRes = await processTelegramUpdate(
    {
      update_id: 12,
      callback_query: {
        id: 'cb-yes',
        from: { id: 500 },
        message: { message_id: 55, chat: { id: 500 } },
        data: 'yn:act_yes_1234:yes',
      },
    },
    h.store,
    h.api,
    2_000,
  )
  assert.equal(yesRes.status, 'callback_recorded')
  assert.equal(h.actions.get('act_yes_1234')!.decision, 'yes')
  assert.match(h.editedMessages.at(-1)!.text, /Recorded response: ✅ YES/)

  // Duplicate webhook update_id is ignored
  const dupUpdate = await processTelegramUpdate(
    {
      update_id: 12,
      callback_query: {
        id: 'cb-yes',
        from: { id: 500 },
        message: { message_id: 55, chat: { id: 500 } },
        data: 'yn:act_yes_1234:yes',
      },
    },
    h.store,
    h.api,
    2_000,
  )
  assert.equal(dupUpdate.status, 'duplicate')

  // Duplicate callback on already-responded action with new update_id does not re-execute
  const dupCb = await processTelegramUpdate(
    {
      update_id: 13,
      callback_query: {
        id: 'cb-yes-2',
        from: { id: 500 },
        message: { message_id: 55, chat: { id: 500 } },
        data: 'yn:act_yes_1234:no',
      },
    },
    h.store,
    h.api,
    2_000,
  )
  assert.equal(dupCb.status, 'callback_duplicate')
  assert.equal(h.actions.get('act_yes_1234')!.decision, 'yes')

  // NO callback succeeds
  const noRes = await processTelegramUpdate(
    {
      update_id: 14,
      callback_query: {
        id: 'cb-no',
        from: { id: 500 },
        message: { message_id: 56, chat: { id: 500 } },
        data: 'yn:act_no_12345:no',
      },
    },
    h.store,
    h.api,
    2_000,
  )
  assert.equal(noRes.status, 'callback_recorded')
  assert.equal(h.actions.get('act_no_12345')!.decision, 'no')
  assert.match(h.editedMessages.at(-1)!.text, /Recorded response: ❌ NO/)
})

test('disconnect clears link, free-text receives strict YES/NO notice, and reconnect links new chat', async () => {
  const h = createInMemoryHarness()
  const first = generateLinkToken()
  h.tokens.set(first.tokenHash, { schemaVersion: 1, guardianUid: 'guardian-1', status: 'pending', expiresAtMillis: 20_000 })
  await processTelegramUpdate(
    { update_id: 20, message: { message_id: 1, chat: { id: 111 }, text: `/start ${first.token}` } },
    h.store,
    h.api,
    1_000,
  )
  assert.equal(h.linkedChats.get('111'), 'guardian-1')

  // Free-text message receives static YES/NO-only notice (no AI)
  const freeText = await processTelegramUpdate(
    { update_id: 21, message: { message_id: 2, chat: { id: 111 }, text: 'remind mom at 8pm' } },
    h.store,
    h.api,
    1_500,
  )
  assert.equal(freeText.status, 'non_interactive_notice')
  assert.match(h.sentMessages.at(-1)!.text, /YES \/ ❌ NO buttons only/i)

  // Disconnect & Reconnect with new chat
  h.disconnect('guardian-1')
  assert.equal(h.linkedChats.get('111'), undefined)
  const second = generateLinkToken()
  h.tokens.set(second.tokenHash, { schemaVersion: 1, guardianUid: 'guardian-1', status: 'pending', expiresAtMillis: 20_000 })
  const reconnectRes = await processTelegramUpdate(
    { update_id: 22, message: { message_id: 3, chat: { id: 222 }, text: `/start ${second.token}` } },
    h.store,
    h.api,
    2_000,
  )
  assert.equal(reconnectRes.status, 'linked')
  assert.equal(h.linkedChats.get('222'), 'guardian-1')
})
