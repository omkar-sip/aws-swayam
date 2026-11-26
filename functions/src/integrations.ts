import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { getConstraintsForMode, type DocumentAnalysisMode } from './AI Constraints/index.js'

export type SupportedLocale = 'en-IN' | 'hi-IN' | 'mr-IN' | 'kn-IN'
export type WorkflowIntent = 'check_in' | 'create_reminder' | 'help_guardian' | 'document_explanation' | 'open_profile' | 'general_chat' | 'unknown'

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
  drugSetuApiKey: string
  drugSetuBaseUrl: string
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
    drugSetuApiKey: process.env.DRUGSETU_API_KEY ?? '',
    drugSetuBaseUrl: (process.env.DRUGSETU_BASE_URL ?? 'https://api.drugsetu.in/v1').replace(/\/+$/, ''),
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
    document_explanation: 'Opening the camera for you now.',
    open_profile: 'Opening your profile and reminders now.',
    general_chat: 'I am Swayam, your care companion. I can help you log how you feel, set medicine reminders, or scan a prescription.',
    unknown: 'Would you like me to save that as a check-in or set a reminder?',
  }
  return {
    provider: 'mock-deterministic',
    locale,
    transcript,
    candidate,
    requiresConfirmation: candidate.intent === 'check_in' || candidate.intent === 'create_reminder' || candidate.intent === 'help_guardian',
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


export async function transcribeWithSarvam(audioBase64: string, mimeType: string, locale: SupportedLocale): Promise<{ transcript: string; provider: string }> {
  const config = providerConfig()
  if (!configured(config.sarvamApiKey)) {
    throw new Error('Sarvam API key is not configured on the server.')
  }
  const sttModel = (process.env.SARVAM_STT_MODEL ?? 'saaras:v4').trim()
  const baseUrl = config.sarvamBaseUrl.replace(/\/+$/, '')
  const buffer = Buffer.from(audioBase64, 'base64')
  const cleanMime = (mimeType || 'audio/wav').split(';')[0].trim()
  const ext = cleanMime.includes('wav') ? 'wav' : cleanMime.includes('mp4') || cleanMime.includes('m4a') ? 'mp4' : cleanMime.includes('mp3') || cleanMime.includes('mpeg') ? 'mp3' : 'webm'
  const form = new FormData()
  form.append('file', new Blob([buffer], { type: cleanMime }), `voice.${ext}`)
  form.append('model', sttModel)
  form.append('language_code', locale)
  if (sttModel.startsWith('saaras')) {
    form.append('mode', 'transcribe')
  }

  const response = await fetch(`${baseUrl}/speech-to-text`, {
    method: 'POST',
    headers: { 'api-subscription-key': config.sarvamApiKey },
    body: form,
    signal: AbortSignal.timeout(10000),
  })
  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    throw new Error(`Sarvam STT failed (${response.status}): ${detail.slice(0, 180)}`)
  }
  const data = await response.json() as { transcript?: string }
  return { transcript: (data.transcript ?? '').trim(), provider: `sarvam:${sttModel}` }
}

export async function synthesizeWithSarvam(text: string, locale: SupportedLocale): Promise<string | null> {
  const config = providerConfig()
  if (!configured(config.sarvamApiKey) || !text.trim()) return null
  const ttsModel = (process.env.SARVAM_TTS_MODEL ?? 'bulbul:v4-flash').trim()
  const baseUrl = config.sarvamBaseUrl.replace(/\/+$/, '')

  const callTts = async (model: string, speaker?: string) => {
    const payload: Record<string, unknown> = {
      text: text.trim().slice(0, 480),
      target_language_code: locale,
      model,
    }
    if (speaker) payload.speaker = speaker
    const response = await fetch(`${baseUrl}/text-to-speech`, {
      method: 'POST',
      headers: {
        'api-subscription-key': config.sarvamApiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    })
    if (!response.ok) return null
    const data = await response.json() as { audios?: string[] }
    return data.audios?.[0] ?? null
  }

  try {
    // Bulbul v4 uses persona IDs (or default when speaker is omitted); v3 uses classic names like 'priya'/'shubh'.
    const primarySpeaker = ttsModel.startsWith('bulbul:v4') ? undefined : ttsModel.startsWith('bulbul:v2') ? 'anushka' : 'priya'
    const audio = await callTts(ttsModel, primarySpeaker)
    if (audio) return audio
    if (ttsModel !== 'bulbul:v3') {
      return await callTts('bulbul:v3', 'priya')
    }
    return null
  } catch {
    return null
  }
}

export type ChatHistoryTurn = {
  role: 'user' | 'assistant'
  text: string
}

export function detectRequestedLocale(transcript: string): SupportedLocale | null {
  const t = transcript.trim().toLowerCase()
  if (!t) return null

  const switchVerb = /(speak|talk|reply|answer|switch|change|use|bolo|bolna|bola|bol|baat|samjho|maataadu|maatadu|matadu|ಹೇಳು|ಮಾತಾಡು|ಮಾತನಾಡಿ|ಬದಲಿಸಿ|बोलो|बोला|बोल|बताओ|बात|बदल|मराठीत|हिंदीत|ಕನ್ನಡದಲ್ಲಿ|ಹಿಂದಿಯಲ್ಲಿ|ಮರಾಠಿಯಲ್ಲಿ|ಇಂಗ್ಲಿಷ್)/.test(t)

  // Hindi
  if (
    (switchVerb && /(hindi|हिंदी|हिन्दी|ಹಿಂದಿ)/.test(t)) ||
    /\b(hindi mein|hindi me|in hindi|only hindi|sirf hindi|to hindi)\b/.test(t) ||
    /^(hindi|हिंदी|हिन्दी|ಹಿಂದಿ)[.!?।]*$/.test(t) ||
    /(हिंदी में|हिन्दी में|ಹಿಂದಿಯಲ್ಲಿ)/.test(t)
  ) {
    return 'hi-IN'
  }

  // Marathi
  if (
    (switchVerb && /(marathi|मराठी|ಮರಾಠಿ)/.test(t)) ||
    /\b(marathi madhe|in marathi|only marathi|to marathi)\b/.test(t) ||
    /^(marathi|मराठी|ಮರಾಠಿ)[.!?।]*$/.test(t) ||
    /(मराठीत|मराठी मध्ये|ಮರಾಠಿಯಲ್ಲಿ)/.test(t)
  ) {
    return 'mr-IN'
  }

  // Kannada
  if (
    (switchVerb && /(kannada|ಕನ್ನಡ|कन्नड़|कन्नडा)/.test(t)) ||
    /\b(in kannada|only kannada|kannada alli|kannadadalli|to kannada)\b/.test(t) ||
    /^(kannada|ಕನ್ನಡ|कन्नड़|कन्नडा)[.!?।]*$/.test(t) ||
    /(ಕನ್ನಡದಲ್ಲಿ|कन्नड़ में|कन्नडा में)/.test(t)
  ) {
    return 'kn-IN'
  }

  // English
  if (
    (switchVerb && /(english|अंग्रेजी|अंग्रेज़ी|इंग्लिश|इंग्रजी|ಇಂಗ್ಲಿಷ್|ಆಂಗ್ಲ)/.test(t)) ||
    /\b(in english|only english|to english)\b/.test(t) ||
    /^(english|अंग्रेजी|अंग्रेज़ी|इंग्लिश|इंग्रजी|ಇಂಗ್ಲಿಷ್)[.!?।]*$/.test(t) ||
    /(ಇಂಗ್ಲಿಷ್‌ನಲ್ಲಿ|ಇಂಗ್ಲಿಷ್ ನಲ್ಲಿ|अंग्रेजी में|इंग्लिश में|इंग्रजी मध्ये)/.test(t)
  ) {
    return 'en-IN'
  }

  return null
}

const SWITCH_GREETING: Record<SupportedLocale, string> = {
  'en-IN': "Sure, I'll speak in English now. How can I help you?",
  'hi-IN': 'ठीक है, अब हम हिंदी में बात करेंगे। बताइए, मैं आपकी क्या मदद कर सकता हूँ?',
  'mr-IN': 'ठीक आहे, आता आपण मराठीत बोलूया. सांगा, मी तुमची काय मदत करू शकतो?',
  'kn-IN': 'ಸರಿ, ಈಗ ನಾವು ಕನ್ನಡದಲ್ಲಿ ಮಾತನಾಡೋಣ. ಹೇಳಿ, ನಾನು ನಿಮಗೆ ಹೇಗೆ ಸಹಾಯ ಮಾಡಲಿ?',
}

const exhaustedModels = new Map<string, number>()
const MODEL_COOLDOWN_MS = 5 * 60 * 1000

function buildSwitchFallback(transcript: string, forcedLocale: SupportedLocale) {
  return {
    provider: 'deterministic-locale-switch',
    locale: forcedLocale,
    transcript,
    candidate: { intent: 'general_chat' as WorkflowIntent, confidence: 0.95, entities: {} },
    requiresConfirmation: false,
    suggestions: [],
    responseText: SWITCH_GREETING[forcedLocale],
  }
}

export async function orchestrateWithGemini(
  transcript: string,
  locale: SupportedLocale,
  history: ChatHistoryTurn[] = [],
  forcedLocale: SupportedLocale | null = null,
) {
  const config = providerConfig()
  if (!configured(config.geminiApiKey) || !transcript.trim()) {
    if (forcedLocale) return buildSwitchFallback(transcript, forcedLocale)
    return mockVoiceResponse(transcript, locale)
  }

  // Fast-path pure short language-switch commands (< 8 words) so switching never blocks on LLM latency.
  if (forcedLocale && transcript.trim().split(/\s+/).length <= 7) {
    return buildSwitchFallback(transcript, forcedLocale)
  }

  const languageInstruction =
    locale === 'hi-IN'
      ? 'Hindi (MUST write responseText in simple everyday Hindi using Devanagari script, e.g. नमस्ते, मैं आपकी मदद कर सकता हूँ — never reply in English unless the user asks for English)'
      : locale === 'mr-IN'
        ? 'Marathi (MUST write responseText in simple everyday Marathi using Devanagari script — never reply in English unless the user asks for English)'
        : locale === 'kn-IN'
          ? 'Kannada (MUST write responseText in simple everyday Kannada using Kannada script — never reply in English unless the user asks for English)'
          : 'English'

  const switchDirective = forcedLocale
    ? `CRITICAL OVERRIDE: The user just commanded to switch language to ${languageInstruction}. Ignore the language used in earlier conversation history and reply ONLY in ${languageInstruction}, confirming the switch naturally and asking how you can help.`
    : ''

  const systemPrompt = [
    'You are Swayam, a warm, respectful voice companion for older adults in India.',
    'Safety rules (never violate): never diagnose a medical condition, never change prescriptions, never suggest medicine substitutions, never make autonomous purchases.',
    switchDirective,
    `Reply naturally and concisely in ${languageInstruction} (max 2 short sentences suitable for spoken audio).`,
    'Classify the user message into one intent:',
    '- "check_in": sharing how they feel, symptoms, mood, sleep, or daily wellness -> extract entities.summary',
    '- "create_reminder": asking (in any language, e.g. remind me / रिमाइंडर लगाओ / याद दिलाओ) to set a medicine or routine reminder -> extract entities.title and entities.localTime',
    '- "help_guardian": asking to message or alert their family/guardian -> extract entities.summary',
    '- "document_explanation": asking (in any language, e.g. open camera / पर्ची पढ़ो / फूड लेबल चेक करो / लैब रिपोर्ट) to open the camera or scan a prescription, food label, or lab report -> ALWAYS extract entities.mode as "prescription", "food", or "lab"',
    '- "open_profile": asking to open profile, reminders list, history, or guardian sharing -> optionally extract entities.section ("reminders"|"history"|"guardians")',
    '- "general_chat": general question, greeting, or conversation -> answer helpfully and warmly',
    'Set requiresConfirmation=true ONLY for check_in, create_reminder (ONLY when BOTH entities.title and entities.localTime are known), or help_guardian. If create_reminder is missing title or localTime, set requiresConfirmation=false and ask for the missing detail so the mic stays awake.',
    'For general_chat, document_explanation, open_profile, or incomplete create_reminder, set requiresConfirmation=false and give the direct helpful response in responseText.',
    'Always include "suggestions": string[] with 2-3 ultra-short contextual quick-reply/action chips in the active language (e.g. ["सुबह 8 बजे", "रात 8 बजे", "शाम 6 बजे"] when asking for reminder time, or relevant actions like scanning prescription / viewing reminders).',
    'Never ask the user to repeat themselves or say "I want to make sure I understood, please say that again". Always answer directly or ask a simple Yes/No confirmation.',
    'If the user asks to speak in Hindi, Marathi, Kannada, or English, immediately reply in that requested language and set targetLocale to "hi-IN", "mr-IN", "kn-IN", or "en-IN". Otherwise omit targetLocale or set it to the current language.',
    'Return valid JSON matching: {"intent": string, "confidence": number, "entities": {"summary"?: string, "title"?: string, "localTime"?: string, "mode"?: string, "section"?: string}, "requiresConfirmation": boolean, "suggestions": string[], "targetLocale"?: "hi-IN"|"mr-IN"|"kn-IN"|"en-IN", "responseText": string}',
  ].join('\n')

  const priorTurns = history
    .filter((turn) => turn && typeof turn.text === 'string' && turn.text.trim())
    .slice(-10)
    .map((turn) => ({
      role: turn.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: turn.text.trim().slice(0, 600) }],
    }))

  const contents = [...priorTurns, { role: 'user', parts: [{ text: transcript }] }]
  const models = ['gemini-2.5-flash', 'gemini-3-flash-preview', 'gemini-3.1-flash-lite-preview', 'gemini-flash-latest']

  try {
    let rawJson: string | undefined
    let usedModel = models[0]
    const now = Date.now()
    for (const model of models) {
      const blockedUntil = exhaustedModels.get(model) ?? 0
      if (blockedUntil > now) continue
      try {
        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemPrompt }] },
              contents,
              generationConfig: {
                responseMimeType: 'application/json',
                temperature: 0.3,
              },
            }),
            signal: AbortSignal.timeout(8000),
          },
        )
        if (!response.ok) {
          if (response.status === 429) {
            exhaustedModels.set(model, Date.now() + MODEL_COOLDOWN_MS)
          }
          console.warn(`Gemini ${model} failed:`, response.status, await response.text().catch(() => ''))
          continue
        }
        const payload = await response.json() as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
        }
        rawJson = payload.candidates?.[0]?.content?.parts?.[0]?.text
        if (rawJson) {
          usedModel = model
          break
        }
      } catch (modelError) {
        console.warn(`Gemini ${model} timed out or errored:`, modelError)
      }
    }
    if (!rawJson) {
      if (forcedLocale) return buildSwitchFallback(transcript, forcedLocale)
      return mockVoiceResponse(transcript, locale)
    }
    const parsed = JSON.parse(rawJson) as {
      intent?: WorkflowIntent
      confidence?: number
      entities?: Record<string, string>
      requiresConfirmation?: boolean
      suggestions?: unknown[]
      targetLocale?: SupportedLocale
      responseText?: string
    }
    const validIntents: WorkflowIntent[] = ['check_in', 'create_reminder', 'help_guardian', 'document_explanation', 'open_profile', 'general_chat', 'unknown']
    const intent: WorkflowIntent = parsed.intent && validIntents.includes(parsed.intent) ? parsed.intent : 'general_chat'
    const entities = parsed.entities ?? {}
    const hasReminderDetails = Boolean(entities.title?.trim() && entities.localTime?.trim())
    const requiresConfirmation =
      intent === 'create_reminder'
        ? hasReminderDetails && parsed.requiresConfirmation !== false
        : typeof parsed.requiresConfirmation === 'boolean'
          ? parsed.requiresConfirmation
          : intent === 'check_in' || intent === 'help_guardian'
    const suggestions = Array.isArray(parsed.suggestions)
      ? parsed.suggestions.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, 3)
      : []
    const resolvedLocale: SupportedLocale =
      forcedLocale
        ? forcedLocale
        : parsed.targetLocale && (['en-IN', 'hi-IN', 'mr-IN', 'kn-IN'] as const).includes(parsed.targetLocale)
          ? parsed.targetLocale
          : locale

    return {
      provider: usedModel,
      locale: resolvedLocale,
      transcript,
      candidate: {
        intent,
        confidence: typeof parsed.confidence === 'number' ? parsed.confidence : 0.9,
        entities,
      },
      requiresConfirmation,
      suggestions,
      responseText: (parsed.responseText ?? '').trim() || mockVoiceResponse(transcript, resolvedLocale).responseText,
    }
  } catch (error) {
    console.warn('Gemini orchestration error:', error)
    return mockVoiceResponse(transcript, locale)
  }
}


export type DocumentImageInput = {
  base64: string
  mimeType: string
}

export type MedicineAlternative = {
  name: string
  manufacturer?: string
  price?: string
  salt?: string
}

export type MedicineAlternativeGroup = {
  medicineName: string
  alternatives: MedicineAlternative[]
  note?: string
}

export type DocumentAnalysisResult = {
  provider: string
  mode: DocumentAnalysisMode
  isValid: boolean
  tag: string
  verdict: 'safe' | 'caution' | 'avoid' | 'not_applicable'
  headline: string
  items: string[]
  medicines?: string[]
  alternatives?: MedicineAlternativeGroup[]
  spokenSummary?: string
  audioBase64?: string | null
  uncertainNotes: string
  safetyNote: string
}

function normalizeAlternativeEntry(raw: Record<string, unknown>): MedicineAlternative | null {
  const name = typeof raw.name === 'string'
    ? raw.name
    : typeof raw.brandName === 'string'
      ? raw.brandName
      : typeof raw.medicineName === 'string'
        ? raw.medicineName
        : ''
  if (!name.trim()) return null
  const rawPrice = raw.price ?? raw.mrp
  const price = typeof rawPrice === 'number'
    ? `₹${rawPrice.toFixed(2)}`
    : typeof rawPrice === 'string' && rawPrice.trim()
      ? rawPrice.trim()
      : undefined
  const manufacturer = typeof raw.manufacturer === 'string' && raw.manufacturer.trim() ? raw.manufacturer.trim() : undefined
  const salt = typeof raw.salt === 'string'
    ? raw.salt.trim()
    : typeof raw.composition === 'string'
      ? raw.composition.trim()
      : typeof raw.genericName === 'string'
        ? raw.genericName.trim()
        : undefined
  return { name: name.trim(), manufacturer, price, salt: salt || undefined }
}

async function fetchDrugSetuAlternatives(medicines: string[], config: ProviderConfig): Promise<MedicineAlternativeGroup[]> {
  const cleaned = medicines.map((m) => m.trim()).filter(Boolean).slice(0, 4)
  if (cleaned.length === 0) return []
  if (!configured(config.drugSetuApiKey)) {
    return cleaned.map((medicineName) => ({
      medicineName,
      alternatives: [],
      note: 'Add DRUGSETU_API_KEY in functions/.env to enable cheaper alternatives.',
    }))
  }

  return Promise.all(
    cleaned.map(async (medicineName): Promise<MedicineAlternativeGroup> => {
      try {
        const url = `${config.drugSetuBaseUrl}/medicines/search?query=${encodeURIComponent(medicineName)}`
        const res = await fetch(url, {
          method: 'GET',
          headers: { 'X-API-Key': config.drugSetuApiKey, Accept: 'application/json' },
          signal: AbortSignal.timeout(5000),
        })
        if (!res.ok) {
          console.warn('DrugSetu search failed:', medicineName, res.status)
          return { medicineName, alternatives: [], note: 'No cheaper alternatives returned right now.' }
        }
        const json = await res.json() as Record<string, unknown>
        const list = Array.isArray(json)
          ? json
          : Array.isArray(json.data)
            ? json.data
            : Array.isArray(json.results)
              ? json.results
              : Array.isArray(json.medicines)
                ? json.medicines
                : []
        const first = list[0] as Record<string, unknown> | undefined
        const rawAlts = first && Array.isArray(first.alternatives) ? first.alternatives : list
        const alternatives = (rawAlts as unknown[])
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
          .map(normalizeAlternativeEntry)
          .filter((item): item is MedicineAlternative => Boolean(item))
          .filter((item) => item.name.toLowerCase() !== medicineName.toLowerCase())
          .slice(0, 3)

        return {
          medicineName,
          alternatives,
          note: alternatives.length === 0 ? 'No cheaper alternatives found.' : undefined,
        }
      } catch (err) {
        console.warn('DrugSetu lookup error:', medicineName, err)
        return { medicineName, alternatives: [], note: 'Alternatives lookup timed out.' }
      }
    }),
  )
}

export async function analyzeDocumentWithGemini(input: {
  mode: DocumentAnalysisMode
  images: DocumentImageInput[]
  productName?: string
  allergies?: string
  conditions?: string
  notes?: string
  locale?: SupportedLocale
}): Promise<DocumentAnalysisResult> {
  const config = providerConfig()
  const safetyNote = 'AI-generated summary. Not medical advice.'
  if (!configured(config.geminiApiKey) || input.images.length === 0) {
    return {
      provider: 'mock-safe-fixture',
      mode: input.mode,
      isValid: false,
      tag: input.mode === 'food' ? 'Not food label' : input.mode === 'lab' ? 'Not a lab report' : 'Not a prescription',
      verdict: 'not_applicable',
      headline: 'Unable to analyze',
      items: [],
      uncertainNotes: 'No image or Gemini key configured.',
      safetyNote,
    }
  }

  const systemPrompt = getConstraintsForMode(input.mode)
  const contextLines: string[] = [`Mode: ${input.mode}`]
  if (input.productName?.trim()) contextLines.push(`Product name: ${input.productName.trim()}`)
  if (input.allergies?.trim()) contextLines.push(`User allergies: ${input.allergies.trim()}`)
  if (input.conditions?.trim()) contextLines.push(`User medical conditions: ${input.conditions.trim()}`)
  if (input.notes?.trim()) contextLines.push(`User notes: ${input.notes.trim()}`)
  if (input.locale) contextLines.push(`Output language: ${input.locale}`)

  const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [
    { text: contextLines.join('\n') },
    ...input.images.slice(0, 3).map((img) => ({
      inlineData: {
        mimeType: img.mimeType || 'image/jpeg',
        data: img.base64,
      },
    })),
  ]

  const models = ['gemini-3-flash-preview', 'gemini-flash-latest', 'gemini-3.1-flash-lite-preview']
  for (const model of models) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: 'user', parts }],
            generationConfig: {
              responseMimeType: 'application/json',
              temperature: 0.2,
            },
          }),
        },
      )
      if (!response.ok) {
        console.warn(`Gemini vision ${model} failed:`, response.status)
        continue
      }
      const payload = await response.json() as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
      }
      const rawJson = payload.candidates?.[0]?.content?.parts?.[0]?.text
      if (!rawJson) continue
      const parsed = JSON.parse(rawJson) as Partial<DocumentAnalysisResult>
      const validVerdicts = ['safe', 'caution', 'avoid', 'not_applicable'] as const
      const verdict = parsed.verdict && validVerdicts.includes(parsed.verdict) ? parsed.verdict : 'caution'
      const isValid = parsed.isValid !== false
      const medicines = Array.isArray(parsed.medicines)
        ? parsed.medicines.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 4)
        : []
      const items = Array.isArray(parsed.items)
        ? parsed.items.filter((x): x is string => typeof x === 'string').slice(0, 4)
        : []
      const headline = (parsed.headline ?? '').trim() || 'Analysis ready'
      const spokenSummary = (parsed.spokenSummary ?? '').trim() || [headline, ...items.slice(0, 2)].join('. ')
      const alternatives =
        input.mode === 'prescription' && isValid && medicines.length > 0
          ? await fetchDrugSetuAlternatives(medicines, config)
          : undefined
      const audioBase64 = await synthesizeWithSarvam(spokenSummary, input.locale ?? 'en-IN')
      return {
        provider: model,
        mode: input.mode,
        isValid,
        tag: (parsed.tag ?? '').trim() || input.mode,
        verdict,
        headline,
        items,
        medicines,
        alternatives,
        spokenSummary,
        audioBase64,
        uncertainNotes: (parsed.uncertainNotes ?? '').trim(),
        safetyNote,
      }
    } catch (err) {
      console.warn(`Gemini vision ${model} error:`, err)
    }
  }

  return {
    provider: 'fallback-error',
    mode: input.mode,
    isValid: false,
    tag: 'Analysis unavailable',
    verdict: 'not_applicable',
    headline: 'Could not analyze image',
    items: [],
    uncertainNotes: 'Please try again with a clearer, well-lit photo.',
    safetyNote,
  }
}
