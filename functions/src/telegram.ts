import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { hasActiveConsentScope } from './authorization.js'

export type YesNoDecision = 'yes' | 'no'
export type TelegramActionStatus = 'pending' | 'responded' | 'expired'

export interface TelegramInlineButton {
  text: string
  callback_data: string
}

export interface TelegramInlineKeyboard {
  inline_keyboard: TelegramInlineButton[][]
}

export interface TelegramLinkTokenRecord {
  schemaVersion: 1
  guardianUid: string
  status: 'pending' | 'used' | 'revoked'
  expiresAtMillis: number
  telegramChatId?: string
}

export interface TelegramActionRecord {
  schemaVersion: 1
  actionId: string
  type: string
  guardianUid: string
  seniorId: string | null
  requiredScope: 'checkins' | 'reminders' | 'documents' | 'transcripts' | null
  reminderId?: string
  occurrenceId?: string
  eventId?: string
  operation?: 'create' | 'edit' | 'delete'
  question: string
  status: TelegramActionStatus
  decision?: YesNoDecision
  respondedByChatId?: string
  expiresAtMillis: number
  telegramChatId: string
  telegramMessageId?: number
}

export interface TelegramUpdate {
  update_id: number
  message?: {
    message_id: number
    chat: { id: number | string; type?: string }
    from?: { id: number | string; username?: string; first_name?: string }
    text?: string
  }
  callback_query?: {
    id: string
    from: { id: number | string; username?: string; first_name?: string }
    message?: { message_id: number; chat: { id: number | string } }
    data?: string
  }
}

export interface TelegramApiClient {
  sendMessage(chatId: string, text: string, replyMarkup?: TelegramInlineKeyboard): Promise<{ messageId: number }>
  editMessageText(chatId: string, messageId: number, text: string, replyMarkup?: TelegramInlineKeyboard): Promise<void>
  answerCallbackQuery(callbackQueryId: string, text: string): Promise<void>
  getBotUsername(): Promise<string>
}

export interface TelegramStore {
  recordWebhookUpdateOnce(updateId: number): Promise<boolean>
  consumeLinkToken(
    tokenHash: string,
    chatId: string,
    profile: { username?: string; firstName?: string },
    nowMillis: number,
  ): Promise<{ ok: true; guardianUid: string } | { ok: false; reason: 'not_found' | 'already_used' | 'expired' | 'not_guardian' }>
  resolveGuardianByChatId(chatId: string): Promise<string | null>
  processYesNoCallback(input: {
    actionId: string
    decision: YesNoDecision
    chatId: string
    guardianUid: string
    nowMillis: number
  }): Promise<
    | { ok: true; question: string; decision: YesNoDecision; seniorId: string | null }
    | { ok: false; reason: 'not_found' | 'unauthorized' | 'access_revoked' | 'expired' | 'duplicate'; existingDecision?: YesNoDecision }
  >
}

export function hashTelegramToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export function generateLinkToken(): { token: string; tokenHash: string } {
  const token = randomBytes(24).toString('base64url')
  return { token, tokenHash: hashTelegramToken(token) }
}

/** Timing-safe verification of X-Telegram-Bot-Api-Secret-Token header. */
export function verifyTelegramSecretHeader(headerValue: string | undefined, expectedSecret: string): boolean {
  const expected = expectedSecret.trim()
  const provided = (headerValue ?? '').trim()
  if (!expected || !provided) return false
  const a = Buffer.from(provided, 'utf8')
  const b = Buffer.from(expected, 'utf8')
  return a.length === b.length && timingSafeEqual(a, b)
}

/** Reusable YES/NO inline keyboard: always exactly two buttons. */
export function buildYesNoKeyboard(actionId: string): TelegramInlineKeyboard {
  if (!/^[A-Za-z0-9_-]{8,40}$/.test(actionId)) {
    throw new Error('Invalid Telegram actionId for inline keyboard.')
  }
  return {
    inline_keyboard: [[
      { text: '✅ YES', callback_data: `yn:${actionId}:yes` },
      { text: '❌ NO', callback_data: `yn:${actionId}:no` },
    ]],
  }
}

export function parseYesNoCallbackData(data: unknown): { actionId: string; decision: YesNoDecision } | null {
  if (typeof data !== 'string') return null
  const match = /^yn:([A-Za-z0-9_-]{8,40}):(yes|no)$/.exec(data.trim())
  if (!match) return null
  return { actionId: match[1], decision: match[2] as YesNoDecision }
}

export function isValidTelegramUpdate(body: unknown): body is TelegramUpdate {
  if (!body || typeof body !== 'object') return false
  const candidate = body as Record<string, unknown>
  return typeof candidate.update_id === 'number' && Number.isInteger(candidate.update_id) && candidate.update_id >= 0
}

export function parseStartToken(text: unknown): { isStart: boolean; token: string | null } {
  if (typeof text !== 'string') return { isStart: false, token: null }
  const trimmed = text.trim()
  if (!trimmed.startsWith('/start')) return { isStart: false, token: null }
  const parts = trimmed.split(/\s+/)
  if (parts[0] !== '/start' && !parts[0].startsWith('/start@')) return { isStart: false, token: null }
  const token = parts[1]?.trim() || null
  return { isStart: true, token }
}

/** Retries transient Telegram API failures (429 / 5xx / network) without leaking token. */
export function createTelegramApiClient(botToken: string, configuredUsername = ''): TelegramApiClient {
  const token = botToken.trim()
  let cachedUsername = configuredUsername.trim().replace(/^@/, '')

  async function callApi<T>(method: string, payload?: Record<string, unknown>): Promise<T> {
    if (!token) throw new Error('TELEGRAM_BOT_TOKEN is not configured.')
    const url = `https://api.telegram.org/bot${token}/${method}`
    let lastError: Error | null = null

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const response = await fetch(url, {
          method: payload ? 'POST' : 'GET',
          headers: payload ? { 'Content-Type': 'application/json' } : undefined,
          body: payload ? JSON.stringify(payload) : undefined,
          signal: AbortSignal.timeout(8000),
        })
        const data = (await response.json().catch(() => ({}))) as {
          ok?: boolean
          result?: T
          description?: string
          parameters?: { retry_after?: number }
        }
        if (response.ok && data.ok) {
          return data.result as T
        }
        const retryable = response.status === 429 || response.status >= 500
        lastError = new Error(`Telegram ${method} failed (${response.status}): ${data.description ?? 'unknown error'}`)
        if (!retryable || attempt === 2) throw lastError
        const waitMs = Math.min(3000, ((data.parameters?.retry_after ?? 0) * 1000) || (250 * (attempt + 1)))
        await new Promise((resolve) => setTimeout(resolve, waitMs))
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(`Telegram ${method} network error`)
        if (attempt === 2) break
        await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)))
      }
    }
    throw lastError ?? new Error(`Telegram ${method} failed`)
  }

  return {
    async sendMessage(chatId, text, replyMarkup) {
      const result = await callApi<{ message_id: number }>('sendMessage', {
        chat_id: chatId,
        text,
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      })
      return { messageId: result.message_id }
    },
    async editMessageText(chatId, messageId, text, replyMarkup) {
      await callApi('editMessageText', {
        chat_id: chatId,
        message_id: messageId,
        text,
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      })
    },
    async answerCallbackQuery(callbackQueryId, text) {
      await callApi('answerCallbackQuery', {
        callback_query_id: callbackQueryId,
        text: text.slice(0, 180),
      })
    },
    async getBotUsername() {
      if (cachedUsername) return cachedUsername
      const me = await callApi<{ username?: string }>('getMe')
      if (!me.username) throw new Error('Telegram bot username is unavailable.')
      cachedUsername = me.username
      return cachedUsername
    },
  }
}

export async function processTelegramUpdate(
  update: TelegramUpdate,
  store: TelegramStore,
  api: TelegramApiClient,
  nowMillis = Date.now(),
): Promise<{ status: 'duplicate' | 'linked' | 'link_rejected' | 'non_interactive_notice' | 'callback_recorded' | 'callback_duplicate' | 'callback_rejected' | 'ignored' }> {
  const isFresh = await store.recordWebhookUpdateOnce(update.update_id)
  if (!isFresh) return { status: 'duplicate' }

  if (update.message) {
    const chatId = String(update.message.chat.id)
    const { isStart, token } = parseStartToken(update.message.text)
    if (!isStart) {
      // Strictly YES/NO only: no conversational AI, no free-text commands.
      await api.sendMessage(
        chatId,
        'Swayam Guardian Bot uses ✅ YES / ❌ NO buttons only. Typed messages and commands are not supported.',
      )
      return { status: 'non_interactive_notice' }
    }

    if (!token) {
      await api.sendMessage(
        chatId,
        'To connect your guardian account, open Swayam → Profile → My family & guardian and tap Connect Telegram.',
      )
      return { status: 'link_rejected' }
    }

    const result = await store.consumeLinkToken(
      hashTelegramToken(token),
      chatId,
      {
        username: update.message.from?.username,
        firstName: update.message.from?.first_name,
      },
      nowMillis,
    )

    if (!result.ok) {
      const reasonText = result.reason === 'expired'
        ? 'This linking code has expired. Please tap Connect Telegram in Swayam to generate a new link.'
        : result.reason === 'already_used'
          ? 'This linking code was already used. Please tap Reconnect Telegram in Swayam if you need a fresh link.'
          : 'This linking code is invalid. Please tap Connect Telegram in Swayam.'
      await api.sendMessage(chatId, reasonText)
      return { status: 'link_rejected' }
    }

    await api.sendMessage(
      chatId,
      '✅ Your Telegram is now connected to Swayam.\n\nYou will only receive ✅ YES / ❌ NO alerts and confirmations for the senior you support.',
    )
    return { status: 'linked' }
  }

  if (update.callback_query) {
    const query = update.callback_query
    const chatId = String(query.message?.chat.id ?? query.from.id)
    const parsed = parseYesNoCallbackData(query.data)
    if (!parsed) {
      await api.answerCallbackQuery(query.id, 'Invalid action.')
      return { status: 'callback_rejected' }
    }

    const guardianUid = await store.resolveGuardianByChatId(chatId)
    if (!guardianUid) {
      await api.answerCallbackQuery(query.id, 'This Telegram chat is not linked to a Swayam guardian.')
      return { status: 'callback_rejected' }
    }

    const outcome = await store.processYesNoCallback({
      actionId: parsed.actionId,
      decision: parsed.decision,
      chatId,
      guardianUid,
      nowMillis,
    })

    if (!outcome.ok) {
      if (outcome.reason === 'duplicate') {
        const label = outcome.existingDecision === 'yes' ? '✅ YES' : '❌ NO'
        await api.answerCallbackQuery(query.id, `Already recorded: ${label}`)
        return { status: 'callback_duplicate' }
      }
      const message = outcome.reason === 'expired'
        ? 'This request has expired.'
        : outcome.reason === 'unauthorized' || outcome.reason === 'access_revoked'
          ? 'You are not authorized for this action.'
          : 'Action not found.'
      await api.answerCallbackQuery(query.id, message)
      return { status: 'callback_rejected' }
    }

    const label = outcome.decision === 'yes' ? '✅ YES' : '❌ NO'
    await api.answerCallbackQuery(query.id, `Recorded: ${label}`)
    if (query.message?.message_id) {
      await api.editMessageText(
        chatId,
        query.message.message_id,
        `${outcome.question}\n\nRecorded response: ${label}`,
        { inline_keyboard: [] },
      )
    }
    return { status: 'callback_recorded' }
  }

  return { status: 'ignored' }
}

/** Shared helper for verifying guardian grant access before executing a patient-scoped action. */
export function verifyPatientGrantAccess(
  grantData: unknown,
  requiredScope: TelegramActionRecord['requiredScope'],
): boolean {
  if (!grantData || typeof grantData !== 'object') return false
  const grant = grantData as { status?: unknown }
  if (grant.status !== 'approved') return false
  if (!requiredScope) return true
  return hasActiveConsentScope(grantData, requiredScope)
}
