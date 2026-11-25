import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

export type SupportedLocale = 'en-IN' | 'hi-IN' | 'mr-IN' | 'kn-IN'
export type WorkflowIntent = 'check_in' | 'create_reminder' | 'help_guardian' | 'document_explanation' | 'unknown'

export type ProviderConfig = {
  sarvamApiKey: string
  sarvamBaseUrl: string
  metaAccessToken: string
  metaAppSecret: string
  metaVerifyToken: string
  metaPhoneNumberId: string
  metaGraphApiVersion: string
  metaGraphBaseUrl: string
  geminiApiKey: string
  elevenLabsApiKey: string
  ondCPartnerBaseUrl: string
}

export function providerConfig(): ProviderConfig {
  return {
    sarvamApiKey: process.env.SARVAM_API_KEY ?? '',
    sarvamBaseUrl: process.env.SARVAM_BASE_URL ?? 'https://api.sarvam.ai',
    metaAccessToken: process.env.META_ACCESS_TOKEN ?? '',
    metaAppSecret: process.env.META_APP_SECRET ?? '',
    metaVerifyToken: process.env.META_VERIFY_TOKEN ?? '',
    metaPhoneNumberId: process.env.META_PHONE_NUMBER_ID ?? '',
    metaGraphApiVersion: process.env.META_GRAPH_API_VERSION ?? '',
    metaGraphBaseUrl: process.env.META_GRAPH_BASE_URL ?? 'https://graph.facebook.com',
    geminiApiKey: process.env.GEMINI_API_KEY ?? '',
    elevenLabsApiKey: process.env.ELEVENLABS_API_KEY ?? '',
    ondCPartnerBaseUrl: process.env.ONDC_PARTNER_BASE_URL ?? '',
  }
}

function configured(value: string) {
  return value.trim().length > 0 && !value.toLowerCase().startsWith('replace-me')
}

export function providerStatus() {
  const config = providerConfig()
  return {
    sarvam: configured(config.sarvamApiKey) ? 'configured' : 'placeholder',
    meta: configured(config.metaAccessToken) && configured(config.metaPhoneNumberId) ? 'configured' : 'placeholder',
    reasoning: configured(config.geminiApiKey) ? 'configured' : 'mock',
    fallbackTts: configured(config.elevenLabsApiKey) ? 'configured' : 'browser-or-mock',
    commerce: configured(config.ondCPartnerBaseUrl) ? 'configured' : 'disabled-until-partner-review',
  } as const
}

export function classifyIntent(transcript: string): { intent: WorkflowIntent; confidence: number; entities: Record<string, string> } {
  const text = transcript.trim().toLowerCase()
  if (!text) return { intent: 'unknown', confidence: 0, entities: {} }
  if (/(remind|reminder|remember|schedule|tomorrow|today at)/.test(text)) {
    return { intent: 'create_reminder', confidence: 0.78, entities: {} }
  }
  if (/(guardian|daughter|son|family|help me contact)/.test(text)) {
    return { intent: 'help_guardian', confidence: 0.76, entities: {} }
  }
  if (/(read|prescription|medicine|tablet|label|report|document)/.test(text)) {
    return { intent: 'document_explanation', confidence: 0.74, entities: {} }
  }
  if (/(feel|feeling|tired|pain|okay|well|mood|how are)/.test(text)) {
    return { intent: 'check_in', confidence: 0.82, entities: {} }
  }
  return { intent: 'unknown', confidence: 0.35, entities: {} }
}

export function mockVoiceResponse(transcript: string, locale: SupportedLocale) {
  const candidate = classifyIntent(transcript)
  const responseByIntent: Record<WorkflowIntent, string> = {
    check_in: locale === 'en-IN' ? 'I heard that you are sharing how you feel. Is that right?' : 'I heard your check-in. Is that right?',
    create_reminder: 'I can prepare a reminder, but I need you to confirm the exact time and words before saving it.',
    help_guardian: 'I can prepare a request to contact your trusted guardian. Nothing is sent until you confirm.',
    document_explanation: 'I can explain the document in simple words. Please review the text before listening.',
    unknown: 'I want to make sure I understood. Please say that again or type it below.',
  }
  return {
    provider: 'mock-deterministic',
    locale,
    transcript,
    candidate,
    requiresConfirmation: candidate.intent !== 'unknown',
    responseText: responseByIntent[candidate.intent],
  }
}

export function hashProviderEventId(provider: string, eventId: string) {
  return createHash('sha256').update(`${provider}:${eventId}`).digest('hex')
}

export function verifyMetaSignature(rawBody: Buffer, signatureHeader: string | undefined, appSecret: string) {
  if (!configured(appSecret) || !signatureHeader?.startsWith('sha256=')) return false
  const received = Buffer.from(signatureHeader.slice('sha256='.length), 'hex')
  const expected = createHmac('sha256', appSecret).update(rawBody).digest()
  return received.length === expected.length && timingSafeEqual(received, expected)
}

export type NormalizedMetaEvent =
  | { kind: 'message'; providerEventId: string; senderWaId: string; messageType: string; text: string; timestamp: string }
  | { kind: 'status'; providerEventId: string; recipientWaId: string; status: string; providerMessageId: string; timestamp: string }

export function normalizeMetaEvents(payload: unknown): NormalizedMetaEvent[] {
  if (!payload || typeof payload !== 'object') return []
  const root = payload as { entry?: unknown[] }
  const events: NormalizedMetaEvent[] = []
  for (const entry of root.entry ?? []) {
    const changes = (entry as { changes?: unknown[] }).changes ?? []
    for (const change of changes) {
      const value = (change as { value?: { messages?: unknown[]; statuses?: unknown[] } }).value
      for (const message of value?.messages ?? []) {
        const item = message as { id?: string; from?: string; type?: string; text?: { body?: string }; timestamp?: string }
        if (!item.id || !item.from) continue
        events.push({ kind: 'message', providerEventId: item.id, senderWaId: item.from, messageType: item.type ?? 'unknown', text: item.text?.body ?? '', timestamp: item.timestamp ?? new Date().toISOString() })
      }
      for (const status of value?.statuses ?? []) {
        const item = status as { id?: string; recipient_id?: string; status?: string; timestamp?: string }
        if (!item.id || !item.recipient_id) continue
        events.push({ kind: 'status', providerEventId: item.id, recipientWaId: item.recipient_id, status: item.status ?? 'unknown', providerMessageId: item.id, timestamp: item.timestamp ?? new Date().toISOString() })
      }
    }
  }
  return events
}

export async function sendWhatsAppText(recipientWaId: string, text: string) {
  const config = providerConfig()
  if (!configured(config.metaAccessToken) || !configured(config.metaPhoneNumberId) || !configured(config.metaGraphApiVersion)) {
    return { status: 'blocked_provider_not_configured' as const, providerMessageId: null }
  }
  const url = `${config.metaGraphBaseUrl}/${config.metaGraphApiVersion}/${config.metaPhoneNumberId}/messages`
  const response = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.metaAccessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to: recipientWaId, type: 'text', text: { preview_url: false, body: text } }),
  })
  if (!response.ok) return { status: `failed_${response.status}` as const, providerMessageId: null }
  const body = await response.json() as { messages?: Array<{ id?: string }> }
  return { status: 'sent_to_provider' as const, providerMessageId: body.messages?.[0]?.id ?? null }
}

export function syntheticDocumentResult(mode: 'prescription' | 'food' | 'lab') {
  const title = mode === 'prescription' ? 'Prescription explanation' : mode === 'food' ? 'Food label explanation' : 'Lab report explanation'
  return {
    provider: 'mock-safe-fixture',
    title,
    mode,
    fields: [{ label: 'Example field', value: 'Synthetic fixture only', confidence: 'high', provenance: 'fixture' }, { label: 'Uncertain field', value: null, confidence: 'uncertain', provenance: 'not extracted' }],
    safetyNote: 'This is not medical advice. Confirm printed values with a qualified professional.',
  }
}

export function idempotencyToken() {
  return randomBytes(18).toString('base64url')
}
