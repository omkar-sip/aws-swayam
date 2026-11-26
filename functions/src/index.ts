import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { FieldValue, getFirestore, Timestamp } from 'firebase-admin/firestore'
import { HttpsError, onCall, onRequest, type CallableRequest } from 'firebase-functions/v2/https'
import { onSchedule } from 'firebase-functions/v2/scheduler'
import { cutoffMillis, retentionPolicy } from './retention.js'
import { analyzeDocumentWithGemini, classifyIntent, detectRequestedLocale, hashProviderEventId, idempotencyToken, mockVoiceResponse, normalizeMetaEvents, orchestrateWithGemini, providerStatus, sendWhatsAppText, synthesizeWithSarvam, syntheticDocumentResult, transcribeWithSarvam, verifyMetaSignature, type ChatHistoryTurn, type DocumentImageInput, type SupportedLocale } from './integrations.js'
import { hasActiveConsentScope } from './authorization.js'
import { buildYesNoKeyboard, createTelegramApiClient, generateLinkToken, isValidTelegramUpdate, processTelegramUpdate, verifyPatientGrantAccess, verifyTelegramSecretHeader, type TelegramActionRecord, type TelegramStore } from './telegram.js'
import {
  applyGuardianEscalationDecision,
  applyUserResponseToOccurrence,
  buildGuardianReminderAlertText,
  CATEGORY_POLICIES,
  computeNextOccurrenceMillis,
  evaluateOccurrenceTick,
  isValidReminderCategory,
  isValidTimeZone,
  validateMedicationSafety,
  type ReminderCategory,
  type ReminderDefinition,
  type ReminderOccurrence,
  type ReminderRecurrence,
} from './reminders.js'
import {
  applyGuardianReminderTelegramDecision,
  buildGuardianConfirmationText,
  buildUpcomingSummaryText,
  validateGuardianReminderInput,
  type GuardianManagedReminder,
  type GuardianReminderOperation,
} from './guardianReminders.js'
import {
  applySosGuardianDecision,
  buildSosTelegramMessage,
  formatEmergencyTime,
  LOCAL_EMERGENCY_GUIDANCE,
  type EmergencyDeliveryRecord,
  type EmergencyEventRecord,
} from './emergencySos.js'
import {
  buildDailySnapshotReport,
  buildWeeklyGuardianReport,
  formatDailyActionFollowupText,
  formatDailySnapshotTelegramText,
  formatWeeklyReportTelegramText,
  formatZonedDateIso,
  isDailyReportDue,
  isWeeklyReportDue,
  type CheckinRecord,
  type GuardianReportPreferences,
} from './guardianReports.js'

initializeApp()

const db = getFirestore()
const auth = getAuth()
const callableOptions = { region: 'asia-south1', timeoutSeconds: 120, enforceAppCheck: process.env.SWAYAM_ENFORCE_APPCHECK === 'true' } as const
const telegramCallableOptions = callableOptions
const allowedScopes = ['checkins', 'reminders', 'documents', 'transcripts'] as const
type ConsentScope = (typeof allowedScopes)[number]
type AuditAction = 'role_approved' | 'guardian_invite_created' | 'guardian_invite_redeemed' | 'guardian_invite_revoked' | 'checkin_confirmed' | 'reminder_proposed' | 'reminder_approved' | 'reminder_rejected' | 'whatsapp_event_received' | 'notification_sent' | 'summary_created' | 'telegram_linked' | 'telegram_disconnected' | 'telegram_action_recorded' | 'telegram_test_sent' | 'emergency_sos_triggered' | 'emergency_sos_responded' | 'emergency_sos_resolved'

function requireUser(request: CallableRequest) {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in before continuing.')
  return request.auth
}

function hasRole(request: CallableRequest, role: string) {
  return requireUser(request).token.role === role
}

function scopesFromData(value: unknown): Record<ConsentScope, boolean> {
  if (!value || typeof value !== 'object') throw new HttpsError('invalid-argument', 'Consent scopes are required.')
  const input = value as Record<string, unknown>
  return {
    checkins: input.checkins === true,
    reminders: input.reminders === true,
    documents: input.documents === true,
    transcripts: input.transcripts === true,
  }
}

function requestIdFromData(value: unknown): string | null {
  if (value === undefined) return null
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(value)) {
    throw new HttpsError('invalid-argument', 'The request id is invalid.')
  }
  return value
}

function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

function tokenMatches(provided: string, storedHash: string) {
  const providedHash = Buffer.from(hashToken(provided), 'utf8')
  const expectedHash = Buffer.from(storedHash, 'utf8')
  return providedHash.length === expectedHash.length && timingSafeEqual(providedHash, expectedHash)
}

function auditEvent(seniorId: string, actorId: string, action: AuditAction, resourceType: string, resourceId: string, purpose: string) {
  return {
    schemaVersion: 1,
    actorId,
    action,
    resourceType,
    resourceId,
    purpose,
    timestamp: FieldValue.serverTimestamp(),
  }
}

export const requestRole = onCall(callableOptions, async (request) => {
  const user = requireUser(request)
  const requestedRole = request.data?.requestedRole
  if (requestedRole !== 'senior' && requestedRole !== 'guardian') throw new HttpsError('invalid-argument', 'Choose a supported account type.')
  const currentUser = await auth.getUser(user.uid)
  const existingRole = currentUser.customClaims?.role
  if (existingRole && existingRole !== 'unassigned') throw new HttpsError('already-exists', 'This account already has an approved role.')

  const roleRequest = db.doc(`roleRequests/${user.uid}`)
  if (requestedRole === 'senior') {
    await auth.setCustomUserClaims(user.uid, { ...(currentUser.customClaims ?? {}), role: 'senior' })
    await db.runTransaction(async (transaction) => {
      transaction.set(roleRequest, { schemaVersion: 1, userId: user.uid, requestedRole, guardianInviteId: null, status: 'approved', approvedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() }, { merge: true })
      transaction.set(db.collection(`seniors/${user.uid}/auditEvents`).doc(), auditEvent(user.uid, user.uid, 'role_approved', 'roleRequest', user.uid, 'onboarding'))
    })
    return { status: 'approved', role: 'senior' }
  }

  const inviteCode = typeof request.data?.guardianInviteId === 'string' ? request.data.guardianInviteId.trim() : ''
  const [inviteId, token] = inviteCode.split('.')
  if (!inviteId || !token) throw new HttpsError('invalid-argument', 'Enter a valid guardian invitation reference.')
  const inviteRef = db.doc(`guardianInvites/${inviteId}`)
  const inviteSnapshot = await inviteRef.get()
  if (!inviteSnapshot.exists) throw new HttpsError('not-found', 'That guardian invitation was not found.')
  const invite = inviteSnapshot.data()!
  if (invite.status !== 'pending' || !(invite.expiresAt instanceof Timestamp) || invite.expiresAt.toMillis() < Date.now() || typeof invite.tokenHash !== 'string' || !tokenMatches(token, invite.tokenHash)) throw new HttpsError('permission-denied', 'That guardian invitation is invalid or expired.')

  const seniorId = invite.seniorId as string
  const senior = await auth.getUser(seniorId)
  if (senior.customClaims?.role !== 'senior') throw new HttpsError('failed-precondition', 'The invitation owner is not an approved senior account.')
  const scopes = scopesFromData(invite.scopes)
  await db.runTransaction(async (transaction) => {
    transaction.set(db.doc(`seniors/${seniorId}/guardianGrants/${user.uid}`), { schemaVersion: 1, seniorId, guardianId: user.uid, status: 'approved', scopes, grantedBy: seniorId, approvedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() })
    transaction.update(inviteRef, { status: 'redeemed', redeemedBy: user.uid, redeemedAt: FieldValue.serverTimestamp() })
    transaction.set(roleRequest, { schemaVersion: 1, userId: user.uid, requestedRole, guardianInviteId: inviteId, status: 'approved', approvedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() }, { merge: true })
    transaction.set(db.collection(`seniors/${seniorId}/auditEvents`).doc(), auditEvent(seniorId, user.uid, 'guardian_invite_redeemed', 'guardianInvite', inviteId, 'guardian_linking'))
  })
  await auth.setCustomUserClaims(user.uid, { ...(currentUser.customClaims ?? {}), role: 'guardian' })
  return { status: 'approved', role: 'guardian', seniorId }
})

export const createGuardianInvite = onCall(callableOptions, async (request) => {
  const user = requireUser(request)
  if (!hasRole(request, 'senior')) throw new HttpsError('permission-denied', 'Only an approved senior can create a guardian invitation.')
  const scopes = scopesFromData(request.data?.scopes)
  const requestId = requestIdFromData(request.data?.requestId)
  const idempotencyRef = requestId ? db.doc(`users/${user.uid}/idempotency/createGuardianInvite_${requestId}`) : null
  const inviteId = randomBytes(8).toString('hex')
  const token = randomBytes(24).toString('base64url')
  const result = await db.runTransaction(async (transaction) => {
    if (idempotencyRef) {
      const prior = await transaction.get(idempotencyRef)
      if (prior.exists) return prior.data()?.result as { inviteCode: string; expiresInDays: number; scopes: Record<ConsentScope, boolean> }
    }
    transaction.set(db.doc(`guardianInvites/${inviteId}`), { schemaVersion: 1, seniorId: user.uid, tokenHash: hashToken(token), scopes, status: 'pending', expiresAt: Timestamp.fromMillis(Date.now() + 7 * 24 * 60 * 60 * 1000), createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() })
    transaction.set(db.collection(`seniors/${user.uid}/auditEvents`).doc(), auditEvent(user.uid, user.uid, 'guardian_invite_created', 'guardianInvite', inviteId, 'guardian_linking'))
    const response = { inviteCode: `${inviteId}.${token}`, expiresInDays: 7, scopes }
    if (idempotencyRef) transaction.set(idempotencyRef, { schemaVersion: 1, operation: 'createGuardianInvite', result: response, createdAt: FieldValue.serverTimestamp() })
    return response
  })
  return result
})

export const revokeGuardianInvite = onCall(callableOptions, async (request) => {
  const user = requireUser(request)
  if (!hasRole(request, 'senior')) throw new HttpsError('permission-denied', 'Only an approved senior can revoke an invitation.')
  const inviteId = typeof request.data?.inviteId === 'string' ? request.data.inviteId.trim() : ''
  if (!inviteId || !/^[a-f0-9]{16}$/.test(inviteId)) throw new HttpsError('invalid-argument', 'Enter a valid invitation reference.')

  const inviteRef = db.doc(`guardianInvites/${inviteId}`)
  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(inviteRef)
    if (!snapshot.exists || snapshot.data()?.seniorId !== user.uid) throw new HttpsError('not-found', 'That invitation was not found.')
    if (snapshot.data()?.status !== 'pending') throw new HttpsError('failed-precondition', 'Only a pending invitation can be revoked.')
    transaction.update(inviteRef, { status: 'revoked', revokedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() })
    transaction.set(db.collection(`seniors/${user.uid}/auditEvents`).doc(), auditEvent(user.uid, user.uid, 'guardian_invite_revoked', 'guardianInvite', inviteId, 'guardian_linking'))
  })
  return { status: 'revoked', inviteId }
})

const supportedLocales: SupportedLocale[] = ['en-IN', 'hi-IN', 'mr-IN', 'kn-IN']

/** Voice turn: Sarvam STT (if audio provided) -> Gemini orchestration -> optional Sarvam TTS. */
export const voiceTurn = onCall(callableOptions, async (request) => {
  const user = requireUser(request)
  const locale = supportedLocales.includes(request.data?.locale as SupportedLocale) ? request.data.locale as SupportedLocale : 'hi-IN'
  let transcript = typeof request.data?.transcript === 'string' ? request.data.transcript.trim().slice(0, 2000) : ''
  const audioBase64 = typeof request.data?.audioBase64 === 'string' ? request.data.audioBase64 : ''
  const mimeType = typeof request.data?.mimeType === 'string' ? request.data.mimeType : 'audio/webm'
  const includeTts = request.data?.includeTts !== false
  const history = Array.isArray(request.data?.history) ? (request.data.history as ChatHistoryTurn[]) : []

  let sttProvider: string | null = null
  if (!transcript && audioBase64) {
    const stt = await transcribeWithSarvam(audioBase64, mimeType, locale)
    transcript = stt.transcript.slice(0, 2000)
    sttProvider = stt.provider
  }

  const requestedLocale = detectRequestedLocale(transcript)
  const effectiveLocale = requestedLocale ?? locale
  const response = await orchestrateWithGemini(transcript, effectiveLocale, history, requestedLocale)
  const finalLocale = (supportedLocales.includes(response.locale as SupportedLocale) ? response.locale : effectiveLocale) as SupportedLocale
  const confirmationToken = response.requiresConfirmation ? idempotencyToken() : null
  if (confirmationToken) {
    await db.doc(`users/${user.uid}/pendingActions/${confirmationToken}`).set({
      schemaVersion: 1,
      userId: user.uid,
      action: response.candidate.intent,
      entities: response.candidate.entities,
      locale: finalLocale,
      responseText: response.responseText,
      status: 'pending',
      createdAt: FieldValue.serverTimestamp(),
      expiresAt: Timestamp.fromMillis(Date.now() + 10 * 60 * 1000),
    })
  }
  const audioBase64Out = includeTts ? await synthesizeWithSarvam(response.responseText, finalLocale) : null
  return { ...response, locale: finalLocale, sttProvider, audioBase64: audioBase64Out, confirmationToken, providerStatus: providerStatus() }
})

/** Executes a confirmed voice action (check-in, reminder, or guardian help request). */
export const confirmVoiceAction = onCall(callableOptions, async (request) => {
  const user = requireUser(request)
  const confirmationToken = typeof request.data?.confirmationToken === 'string' ? request.data.confirmationToken.trim() : ''
  if (!confirmationToken || request.data?.confirmed !== true) {
    throw new HttpsError('invalid-argument', 'A confirmed action is required.')
  }
  const pendingRef = db.doc(`users/${user.uid}/pendingActions/${confirmationToken}`)
  const pendingSnap = await pendingRef.get()
  const pendingData = pendingSnap.data()
  if (!pendingSnap.exists || !pendingData || pendingData.status !== 'pending') {
    throw new HttpsError('failed-precondition', 'That confirmation has expired or was already used.')
  }
  if (!(pendingData.expiresAt instanceof Timestamp) || pendingData.expiresAt.toMillis() < Date.now()) {
    throw new HttpsError('deadline-exceeded', 'That confirmation has expired.')
  }

  const action = pendingData.action as string
  const entities = (pendingData.entities ?? {}) as Record<string, string>

  if (action === 'create_reminder') {
    const title = (entities.title || pendingData.responseText || 'Reminder').slice(0, 160)
    const localTime = (entities.localTime || 'Today').slice(0, 80)
    const reminderRef = db.doc(`seniors/${user.uid}/reminders/${confirmationToken}`)
    await db.runTransaction(async (tx) => {
      tx.set(reminderRef, {
        schemaVersion: 1,
        seniorId: user.uid,
        creatorUid: user.uid,
        title,
        localTime,
        timezone: 'Asia/Kolkata',
        status: 'approved',
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      })
      tx.update(pendingRef, { status: 'confirmed', confirmedAt: FieldValue.serverTimestamp() })
      tx.set(db.collection(`seniors/${user.uid}/auditEvents`).doc(), auditEvent(user.uid, user.uid, 'reminder_approved', 'reminder', confirmationToken, 'voice_reminder'))
    })
    return { status: 'confirmed', action, recordId: confirmationToken }
  }

  if (action === 'help_guardian') {
    const helpRef = db.doc(`seniors/${user.uid}/helpRequests/${confirmationToken}`)
    await db.runTransaction(async (tx) => {
      tx.set(helpRef, {
        schemaVersion: 1,
        seniorId: user.uid,
        summary: (entities.summary || pendingData.responseText || 'Guardian help requested').slice(0, 500),
        status: 'queued',
        createdAt: FieldValue.serverTimestamp(),
      })
      tx.update(pendingRef, { status: 'confirmed', confirmedAt: FieldValue.serverTimestamp() })
      tx.set(db.collection(`seniors/${user.uid}/auditEvents`).doc(), auditEvent(user.uid, user.uid, 'notification_sent', 'help_request', confirmationToken, 'guardian_help'))
    })
    return { status: 'confirmed', action, recordId: confirmationToken }
  }

  const checkinRef = db.doc(`seniors/${user.uid}/checkins/${confirmationToken}`)
  await db.runTransaction(async (tx) => {
    tx.set(checkinRef, {
      schemaVersion: 1,
      type: 'self_reported',
      summary: (entities.summary || pendingData.responseText || '').slice(0, 500),
      source: 'voice_or_text',
      createdAt: FieldValue.serverTimestamp(),
    })
    tx.update(pendingRef, { status: 'confirmed', confirmedAt: FieldValue.serverTimestamp() })
    tx.set(db.collection(`seniors/${user.uid}/auditEvents`).doc(), auditEvent(user.uid, user.uid, 'checkin_confirmed', 'checkin', confirmationToken, 'daily_checkin'))
  })
  return { status: 'confirmed', action: 'check_in', recordId: confirmationToken }
})

/** Saves a completed voice conversation session to the user's server-side history. */
export const saveConversation = onCall(callableOptions, async (request) => {
  const user = requireUser(request)
  const sessionId = typeof request.data?.sessionId === 'string' ? request.data.sessionId.trim().slice(0, 80) : ''
  const title = typeof request.data?.title === 'string' ? request.data.title.trim().slice(0, 120) : 'Swayam conversation'
  const rawMessages = Array.isArray(request.data?.messages) ? request.data.messages : []
  const messages = rawMessages
    .filter((item: unknown): item is { role: 'user' | 'assistant'; text: string; timestamp?: string } => {
      if (!item || typeof item !== 'object') return false
      const m = item as Record<string, unknown>
      return (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string' && m.text.trim().length > 0
    })
    .slice(0, 40)
    .map((m: { role: 'user' | 'assistant'; text: string; timestamp?: string }) => ({
      role: m.role,
      text: m.text.trim().slice(0, 1000),
      timestamp: typeof m.timestamp === 'string' ? m.timestamp : new Date().toISOString(),
    }))

  if (!sessionId || messages.length === 0) {
    throw new HttpsError('invalid-argument', 'A valid sessionId and non-empty messages are required.')
  }

  await db.doc(`users/${user.uid}/conversations/${sessionId}`).set(
    {
      schemaVersion: 1,
      userId: user.uid,
      title,
      messages,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  )
  return { status: 'saved', sessionId, messageCount: messages.length }
})

/** Lists the signed-in user's recent saved conversations. */
export const listConversations = onCall(callableOptions, async (request) => {
  const user = requireUser(request)
  const snap = await db
    .collection(`users/${user.uid}/conversations`)
    .orderBy('updatedAt', 'desc')
    .limit(20)
    .get()
  const conversations = snap.docs.map((doc) => {
    const data = doc.data()
    return {
      sessionId: doc.id,
      title: typeof data.title === 'string' ? data.title : 'Conversation',
      messages: Array.isArray(data.messages) ? data.messages : [],
      updatedAt: data.updatedAt instanceof Timestamp ? data.updatedAt.toDate().toISOString() : new Date().toISOString(),
    }
  })
  return { conversations }
})

/** Server-confirmed check-in write. A transcript is not persisted by default. */
export const confirmCheckin = onCall(callableOptions, async (request) => {
  const user = requireUser(request)
  const confirmationToken = typeof request.data?.confirmationToken === 'string' ? request.data.confirmationToken.trim() : ''
  if (!confirmationToken || request.data?.confirmed !== true) throw new HttpsError('invalid-argument', 'A confirmed action is required.')
  const pendingRef = db.doc(`users/${user.uid}/pendingActions/${confirmationToken}`)
  const checkinRef = db.doc(`seniors/${user.uid}/checkins/${confirmationToken}`)
  await db.runTransaction(async (transaction) => {
    const pending = await transaction.get(pendingRef)
    const pendingData = pending.data()
    if (!pending.exists || !pendingData || pendingData.status !== 'pending' || pendingData.action !== 'check_in') throw new HttpsError('failed-precondition', 'That confirmation has expired or is not a check-in.')
    if (!(pendingData.expiresAt instanceof Timestamp) || pendingData.expiresAt.toMillis() < Date.now()) throw new HttpsError('deadline-exceeded', 'That confirmation has expired.')
    transaction.set(checkinRef, { schemaVersion: 1, type: 'self_reported', summary: typeof request.data?.summary === 'string' ? request.data.summary.slice(0, 500) : pendingData.responseText, source: 'voice_or_text', createdAt: FieldValue.serverTimestamp() })
    transaction.update(pendingRef, { status: 'confirmed', confirmedAt: FieldValue.serverTimestamp() })
    transaction.set(db.collection(`seniors/${user.uid}/auditEvents`).doc(), auditEvent(user.uid, user.uid, 'checkin_confirmed', 'checkin', confirmationToken, 'daily_checkin'))
  })
  return { status: 'confirmed', checkinId: confirmationToken }
})

/** In-memory Gemini Vision document/label analysis with strict AI Constraints. */
export const analyzeDocument = onCall(callableOptions, async (request) => {
  const user = requireUser(request)
  const mode = request.data?.mode
  if (mode !== 'prescription' && mode !== 'food' && mode !== 'lab') {
    throw new HttpsError('invalid-argument', 'Choose a supported document mode.')
  }
  const rawImages = Array.isArray(request.data?.images) ? request.data.images : []
  const images: DocumentImageInput[] = rawImages
    .filter((img: unknown): img is { base64: string; mimeType?: string } => {
      if (!img || typeof img !== 'object') return false
      const candidate = img as Record<string, unknown>
      return typeof candidate.base64 === 'string' && candidate.base64.length > 0 && candidate.base64.length < 4_000_000
    })
    .slice(0, 3)
    .map((img: { base64: string; mimeType?: string }) => ({
      base64: img.base64,
      mimeType: typeof img.mimeType === 'string' ? img.mimeType : 'image/jpeg',
    }))

  if (images.length === 0) {
    return { status: 'ready', ownerId: user.uid, result: syntheticDocumentResult(mode), providerStatus: providerStatus() }
  }

  const locale = supportedLocales.includes(request.data?.locale as SupportedLocale)
    ? (request.data.locale as SupportedLocale)
    : 'en-IN'
  const result = await analyzeDocumentWithGemini({
    mode,
    images,
    productName: typeof request.data?.productName === 'string' ? request.data.productName.slice(0, 120) : undefined,
    allergies: typeof request.data?.allergies === 'string' ? request.data.allergies.slice(0, 240) : undefined,
    conditions: typeof request.data?.conditions === 'string' ? request.data.conditions.slice(0, 240) : undefined,
    notes: typeof request.data?.notes === 'string' ? request.data.notes.slice(0, 240) : undefined,
    locale,
  })
  if (result.isValid) {
    await db.collection(`users/${user.uid}/scanHistory`).add({
      schemaVersion: 1,
      userId: user.uid,
      mode,
      tag: result.tag,
      verdict: result.verdict,
      headline: result.headline,
      items: result.items,
      spokenSummary: result.spokenSummary ?? result.headline,
      locale,
      createdAt: FieldValue.serverTimestamp(),
    })
  }
  return { status: 'ready', ownerId: user.uid, result, providerStatus: providerStatus() }
})

/** Lists the signed-in user's saved scan & voice summary history. */
export const listScanHistory = onCall(callableOptions, async (request) => {
  const user = requireUser(request)
  const snap = await db
    .collection(`users/${user.uid}/scanHistory`)
    .orderBy('createdAt', 'desc')
    .limit(25)
    .get()
  const history = snap.docs.map((doc) => {
    const data = doc.data()
    return {
      id: doc.id,
      mode: typeof data.mode === 'string' ? data.mode : 'prescription',
      tag: typeof data.tag === 'string' ? data.tag : '',
      verdict: typeof data.verdict === 'string' ? data.verdict : 'caution',
      headline: typeof data.headline === 'string' ? data.headline : 'Summary',
      items: Array.isArray(data.items) ? data.items : [],
      spokenSummary: typeof data.spokenSummary === 'string' ? data.spokenSummary : '',
      locale: typeof data.locale === 'string' ? data.locale : 'en-IN',
      createdAt: data.createdAt instanceof Timestamp ? data.createdAt.toDate().toISOString() : new Date().toISOString(),
    }
  })
  return { history }
})

/** Synthesizes short text into native-language speech via Sarvam AI. */
export const speakText = onCall(callableOptions, async (request) => {
  requireUser(request)
  const text = typeof request.data?.text === 'string' ? request.data.text.trim().slice(0, 480) : ''
  const locale = supportedLocales.includes(request.data?.locale as SupportedLocale)
    ? (request.data.locale as SupportedLocale)
    : 'en-IN'
  if (!text) throw new HttpsError('invalid-argument', 'Text is required.')
  const audioBase64 = await synthesizeWithSarvam(text, locale)
  return { audioBase64 }
})

/** Creates a reminder proposal. Guardian proposals are always pending senior review. */
export const createReminderProposal = onCall(callableOptions, async (request) => {
  const user = requireUser(request)
  const title = typeof request.data?.title === 'string' ? request.data.title.trim().slice(0, 160) : ''
  const localTime = typeof request.data?.localTime === 'string' ? request.data.localTime.trim().slice(0, 80) : ''
  const timezone = typeof request.data?.timezone === 'string' ? request.data.timezone.trim().slice(0, 80) : 'Asia/Kolkata'
  if (!title || !localTime) throw new HttpsError('invalid-argument', 'Reminder title and local time are required.')
  let seniorId = user.uid
  const role = user.token.role
  if (role === 'guardian') {
    seniorId = typeof request.data?.seniorId === 'string' ? request.data.seniorId.trim() : ''
    if (!seniorId) throw new HttpsError('invalid-argument', 'The linked senior is required.')
    const grant = await db.doc(`seniors/${seniorId}/guardianGrants/${user.uid}`).get()
    if (!grant.exists || !hasActiveConsentScope(grant.data(), 'reminders')) throw new HttpsError('permission-denied', 'Reminder coordination is not included in the active consent scope.')
  } else if (role !== 'senior') {
    throw new HttpsError('permission-denied', 'An approved senior or guardian is required.')
  }
  const requestId = requestIdFromData(request.data?.requestId) ?? idempotencyToken()
  const reminderRef = db.doc(`seniors/${seniorId}/reminders/${requestId}`)
  await reminderRef.create({ schemaVersion: 1, seniorId, creatorUid: user.uid, title, localTime, timezone, status: role === 'senior' ? 'pending_senior_confirmation' : 'proposed_by_guardian', createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() })
  await db.collection(`seniors/${seniorId}/auditEvents`).add(auditEvent(seniorId, user.uid, 'reminder_proposed', 'reminder', requestId, 'reminder_coordination'))
  return { status: 'proposed', reminderId: requestId, requiresSeniorReview: role === 'guardian' }
})

export const reviewReminder = onCall(callableOptions, async (request) => {
  const user = requireUser(request)
  if (!hasRole(request, 'senior')) throw new HttpsError('permission-denied', 'Only the senior can approve a reminder.')
  const reminderId = typeof request.data?.reminderId === 'string' ? request.data.reminderId.trim() : ''
  const decision = request.data?.decision
  if (!reminderId || (decision !== 'approve' && decision !== 'reject')) throw new HttpsError('invalid-argument', 'Reminder id and decision are required.')
  const reminderRef = db.doc(`seniors/${user.uid}/reminders/${reminderId}`)
  const reminder = await reminderRef.get()
  if (!reminder.exists) throw new HttpsError('not-found', 'Reminder proposal not found.')
  await reminderRef.update({ status: decision === 'approve' ? 'approved' : 'rejected', reviewedBy: user.uid, reviewedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() })
  await db.collection(`seniors/${user.uid}/auditEvents`).add(auditEvent(user.uid, user.uid, decision === 'approve' ? 'reminder_approved' : 'reminder_rejected', 'reminder', reminderId, 'reminder_coordination'))
  return { status: decision === 'approve' ? 'approved' : 'rejected', reminderId }
})

/** Queues a minimal, consent-rechecked weekly guardian summary. */
export const createGuardianSummary = onCall(callableOptions, async (request) => {
  const user = requireUser(request)
  if (!hasRole(request, 'senior')) throw new HttpsError('permission-denied', 'Only the senior can create a guardian summary.')
  const guardianId = typeof request.data?.guardianId === 'string' ? request.data.guardianId.trim() : ''
  if (!guardianId) throw new HttpsError('invalid-argument', 'Guardian id is required.')
  const grant = await db.doc(`seniors/${user.uid}/guardianGrants/${guardianId}`).get()
  if (!grant.exists || !hasActiveConsentScope(grant.data(), 'checkins')) throw new HttpsError('permission-denied', 'Check-in summary sharing is not active for this guardian.')
  const cutoff = Timestamp.fromMillis(Date.now() - 7 * 24 * 60 * 60 * 1000)
  const checkins = await db.collection(`seniors/${user.uid}/checkins`).where('createdAt', '>=', cutoff).limit(50).get()
  const summaryText = `Weekly check-in summary: ${checkins.size} confirmed self-reported check-in${checkins.size === 1 ? '' : 's'} in the last seven days.`
  const summaryId = idempotencyToken()
  const guardianUser = await db.doc(`users/${guardianId}`).get()
  const recipientWaId = guardianUser.data()?.whatsappWaId ?? null
  await db.doc(`seniors/${user.uid}/guardianSummaries/${summaryId}`).set({ schemaVersion: 1, seniorId: user.uid, guardianId, scope: 'checkins', summaryText, createdAt: FieldValue.serverTimestamp() })
  await db.doc(`notificationJobs/${summaryId}`).set({ schemaVersion: 1, channel: 'whatsapp', seniorId: user.uid, guardianId, recipientWaId, text: summaryText, status: recipientWaId ? 'queued' : 'blocked_recipient_not_linked', consentCheckedAt: FieldValue.serverTimestamp(), nextAttempt: FieldValue.serverTimestamp(), createdAt: FieldValue.serverTimestamp() })
  await db.collection(`seniors/${user.uid}/auditEvents`).add(auditEvent(user.uid, user.uid, 'summary_created', 'guardianSummary', summaryId, 'weekly_checkin_summary'))
  return { status: recipientWaId ? 'queued' : 'blocked_recipient_not_linked', summaryId, checkinCount: checkins.size }
})

/** Meta WhatsApp Cloud API webhook: challenge, signature, dedupe, normalization and async job handoff. */
export const metaWebhook = onRequest({ region: 'asia-south1' }, async (request, response) => {
  const config = providerStatus()
  if (request.method === 'GET') {
    const mode = request.query['hub.mode']
    const verifyToken = request.query['hub.verify_token']
    const challenge = request.query['hub.challenge']
    if (mode === 'subscribe' && verifyToken === (process.env.META_VERIFY_TOKEN ?? '') && typeof challenge === 'string' && process.env.META_VERIFY_TOKEN) {
      response.status(200).send(challenge)
      return
    }
    response.status(403).send('Webhook verification failed')
    return
  }
  if (request.method !== 'POST') { response.status(405).send('Method not allowed'); return }
  const rawBodyValue = (request as unknown as { rawBody?: unknown }).rawBody
  const rawBody = Buffer.isBuffer(rawBodyValue) ? rawBodyValue : Buffer.from(JSON.stringify(request.body ?? {}))
  const verified = verifyMetaSignature(rawBody, request.header('x-hub-signature-256'), process.env.META_APP_SECRET ?? '')
  if (!verified && process.env.SWAYAM_WEBHOOK_MODE !== 'mock') { response.status(401).send('Invalid webhook signature'); return }
  const events = normalizeMetaEvents(request.body)
  for (const event of events) {
    const eventKey = hashProviderEventId('meta-whatsapp', event.providerEventId)
    const eventRef = db.doc(`webhookEvents/${eventKey}`)
    const accepted = await db.runTransaction(async (transaction) => {
      const existing = await transaction.get(eventRef)
      if (existing.exists) return false
      transaction.create(eventRef, { schemaVersion: 1, provider: 'meta-whatsapp', providerEventId: event.providerEventId, kind: event.kind, status: 'received', receivedAt: FieldValue.serverTimestamp() })
      if (event.kind === 'message') {
        const intent = classifyIntent(event.text)
        transaction.set(db.doc(`inboundIntentEvents/${eventKey}`), { schemaVersion: 1, eventKey, senderWaId: event.senderWaId, messageType: event.messageType, text: event.text.slice(0, 2000), intent: intent.intent, confidence: intent.confidence, status: 'queued', createdAt: FieldValue.serverTimestamp() })
      } else {
        transaction.set(db.doc(`notificationEvents/${eventKey}`), { schemaVersion: 1, provider: 'meta-whatsapp', providerMessageId: event.providerMessageId, recipientWaId: event.recipientWaId, status: event.status, createdAt: FieldValue.serverTimestamp() })
      }
      return true
    })
    if (accepted && event.kind === 'message') console.info('Accepted normalized WhatsApp event', { eventKey, provider: config.meta })
  }
  response.status(200).json({ received: true, accepted: events.length })
})

/** Dispatches queued messages while preserving provider delivery states and dedupe. */
export const dispatchNotificationJobs = onSchedule({ schedule: 'every 5 minutes', timeZone: 'Asia/Kolkata', region: 'asia-south1' }, async () => {
  const jobs = await db.collection('notificationJobs').where('status', '==', 'queued').limit(20).get()
  for (const job of jobs.docs) {
    const data = job.data()
    if (typeof data.recipientWaId !== 'string' || typeof data.text !== 'string') { await job.ref.update({ status: 'failed_invalid_recipient', updatedAt: FieldValue.serverTimestamp() }); continue }
    const result = await sendWhatsAppText(data.recipientWaId, data.text)
    await job.ref.update({ status: result.status, providerMessageId: result.providerMessageId, updatedAt: FieldValue.serverTimestamp() })
    if (data.seniorId && result.status === 'sent_to_provider') await db.collection(`seniors/${data.seniorId}/auditEvents`).add(auditEvent(data.seniorId, 'system', 'notification_sent', 'notificationJob', job.id, 'whatsapp_delivery'))
  }
})

/** Deployment and emulator smoke boundary. */
export const health = onRequest({ region: 'asia-south1' }, (_request, response) => {
  response.status(200).json({ service: 'swayam-functions', status: 'ok', integrations: providerStatus() })
})

/**
 * Deletes only expired invitations, stale pending role requests, and old audit metadata.
 * Health records and media are intentionally not touched until their retention policy is approved.
 */
export const retentionSweep = onSchedule({ schedule: 'every 24 hours', timeZone: 'Asia/Kolkata', region: 'asia-south1' }, async () => {
  const now = Date.now()
  const inviteCutoff = Timestamp.fromMillis(cutoffMillis(now, retentionPolicy.expiredInviteGraceDays))
  const roleRequestCutoff = Timestamp.fromMillis(cutoffMillis(now, retentionPolicy.pendingRoleRequestDays))
  const auditCutoff = Timestamp.fromMillis(cutoffMillis(now, retentionPolicy.auditEventDays))

  const [inviteSnapshot, roleRequestSnapshot, auditSnapshot] = await Promise.all([
    db.collection('guardianInvites').where('expiresAt', '<', inviteCutoff).limit(retentionPolicy.batchLimit).get(),
    db.collection('roleRequests').where('updatedAt', '<', roleRequestCutoff).limit(retentionPolicy.batchLimit).get(),
    db.collectionGroup('auditEvents').where('timestamp', '<', auditCutoff).limit(retentionPolicy.batchLimit).get(),
  ])

  const batch = db.batch()
  let deletedInvites = 0
  let deletedRoleRequests = 0
  let deletedAuditEvents = 0

  inviteSnapshot.docs.forEach((snapshot) => {
    batch.delete(snapshot.ref)
    deletedInvites += 1
  })
  roleRequestSnapshot.docs.forEach((snapshot) => {
    if (snapshot.data().status === 'pending') {
      batch.delete(snapshot.ref)
      deletedRoleRequests += 1
    }
  })
  auditSnapshot.docs.forEach((snapshot) => {
    batch.delete(snapshot.ref)
    deletedAuditEvents += 1
  })

  if (deletedInvites + deletedRoleRequests + deletedAuditEvents > 0) await batch.commit()
})

function createFirestoreTelegramStore(): TelegramStore {
  return {
    async recordWebhookUpdateOnce(updateId: number) {
      const ref = db.doc(`telegramWebhookUpdates/${updateId}`)
      return db.runTransaction(async (transaction) => {
        const snap = await transaction.get(ref)
        if (snap.exists) return false
        transaction.create(ref, { schemaVersion: 1, updateId, receivedAt: FieldValue.serverTimestamp() })
        return true
      })
    },
    async consumeLinkToken(tokenHash, chatId, profile, nowMillis) {
      const tokenRef = db.doc(`telegramLinkTokens/${tokenHash}`)
      const preSnap = await tokenRef.get()
      if (!preSnap.exists) return { ok: false, reason: 'not_found' }
      const preData = preSnap.data()!
      const guardianUid = typeof preData.guardianUid === 'string' ? preData.guardianUid : ''
      if (!guardianUid) return { ok: false, reason: 'not_found' }
      const guardianUser = await auth.getUser(guardianUid).catch(() => null)
      if (!guardianUser || guardianUser.customClaims?.role !== 'guardian') {
        return { ok: false, reason: 'not_guardian' }
      }

      return db.runTransaction(async (transaction) => {
        const snap = await transaction.get(tokenRef)
        if (!snap.exists) return { ok: false, reason: 'not_found' }
        const data = snap.data()!
        if (data.status !== 'pending') return { ok: false, reason: 'already_used' }
        const expiresAt = data.expiresAt instanceof Timestamp ? data.expiresAt.toMillis() : 0
        if (expiresAt < nowMillis) return { ok: false, reason: 'expired' }

        const userRef = db.doc(`users/${guardianUid}`)
        const userSnap = await transaction.get(userRef)
        const previousChatId = userSnap.data()?.telegram?.chatId
        if (typeof previousChatId === 'string' && previousChatId && previousChatId !== chatId) {
          transaction.delete(db.doc(`telegramChatIndex/${previousChatId}`))
        }

        transaction.update(tokenRef, {
          status: 'used',
          telegramChatId: chatId,
          usedAt: FieldValue.serverTimestamp(),
        })
        transaction.set(
          userRef,
          {
            schemaVersion: 1,
            telegram: {
              connected: true,
              chatId,
              username: profile.username ?? null,
              firstName: profile.firstName ?? null,
              linkedAt: FieldValue.serverTimestamp(),
              updatedAt: FieldValue.serverTimestamp(),
            },
          },
          { merge: true },
        )
        transaction.set(db.doc(`telegramChatIndex/${chatId}`), {
          schemaVersion: 1,
          guardianUid,
          updatedAt: FieldValue.serverTimestamp(),
        })
        return { ok: true, guardianUid }
      })
    },
    async resolveGuardianByChatId(chatId) {
      const indexSnap = await db.doc(`telegramChatIndex/${chatId}`).get()
      const guardianUid = indexSnap.data()?.guardianUid
      if (typeof guardianUid !== 'string' || !guardianUid) return null
      const userSnap = await db.doc(`users/${guardianUid}`).get()
      const telegram = userSnap.data()?.telegram
      if (!telegram?.connected || telegram.chatId !== chatId) return null
      return guardianUid
    },
    async processYesNoCallback({ actionId, decision, chatId, guardianUid, nowMillis }) {
      const actionRef = db.doc(`telegramActions/${actionId}`)
      return db.runTransaction(async (transaction) => {
        const snap = await transaction.get(actionRef)
        if (!snap.exists) return { ok: false, reason: 'not_found' }
        const action = snap.data() as TelegramActionRecord & { expiresAt?: Timestamp }
        if (action.guardianUid !== guardianUid || action.telegramChatId !== chatId) {
          return { ok: false, reason: 'unauthorized' }
        }
        if (action.status === 'responded') {
          return { ok: false, reason: 'duplicate', existingDecision: action.decision }
        }
        const expiresAtMillis = action.expiresAt instanceof Timestamp ? action.expiresAt.toMillis() : action.expiresAtMillis ?? 0
        if (action.status === 'expired' || expiresAtMillis < nowMillis) {
          transaction.update(actionRef, { status: 'expired', updatedAt: FieldValue.serverTimestamp() })
          return { ok: false, reason: 'expired' }
        }
        if (action.seniorId) {
          const grantSnap = await transaction.get(db.doc(`seniors/${action.seniorId}/guardianGrants/${guardianUid}`))
          if (!grantSnap.exists || !verifyPatientGrantAccess(grantSnap.data(), action.requiredScope ?? null)) {
            return { ok: false, reason: 'access_revoked' }
          }
        }
        transaction.update(actionRef, {
          status: 'responded',
          decision,
          respondedByChatId: chatId,
          respondedAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        })
        if (action.type === 'reminder_escalation' && action.seniorId && action.occurrenceId) {
          const occRef = db.doc(`seniors/${action.seniorId}/reminderOccurrences/${action.occurrenceId}`)
          const occSnap = await transaction.get(occRef)
          if (occSnap.exists) {
            const updatedOcc = applyGuardianEscalationDecision(occSnap.data() as ReminderOccurrence, decision, nowMillis)
            transaction.update(occRef, {
              escalationStatus: updatedOcc.escalationStatus,
              guardianResponse: updatedOcc.guardianResponse,
              extraReminderScheduled: updatedOcc.extraReminderScheduled,
              userResponse: updatedOcc.userResponse,
              snoozeUntilMillis: updatedOcc.snoozeUntilMillis,
              nextAttemptAtMillis: updatedOcc.nextAttemptAtMillis,
              updatedAtMillis: updatedOcc.updatedAtMillis,
              updatedAt: FieldValue.serverTimestamp(),
            })
          }
        }
        if (action.type === 'guardian_reminder_confirm' && action.seniorId && action.reminderId && action.operation) {
          const remRef = db.doc(`seniors/${action.seniorId}/reminders/${action.reminderId}`)
          const remSnap = await transaction.get(remRef)
          if (remSnap.exists) {
            const updatedRem = applyGuardianReminderTelegramDecision(
              remSnap.data() as GuardianManagedReminder,
              action.operation as GuardianReminderOperation,
              decision,
              nowMillis,
            )
            transaction.update(remRef, {
              category: updatedRem.category,
              title: updatedRem.title,
              description: updatedRem.description,
              scheduledTime: updatedRem.scheduledTime,
              localTime: updatedRem.localTime,
              timezone: updatedRem.timezone,
              recurrence: updatedRem.recurrence,
              active: updatedRem.active,
              status: updatedRem.status,
              dosageConfirmed: updatedRem.dosageConfirmed,
              pendingChange: updatedRem.pendingChange ?? null,
              nextOccurrenceAtMillis: updatedRem.nextOccurrenceAtMillis,
              nextOccurrenceAt: updatedRem.nextOccurrenceAtMillis !== null ? Timestamp.fromMillis(updatedRem.nextOccurrenceAtMillis) : null,
              updatedAtMillis: updatedRem.updatedAtMillis,
              updatedAt: FieldValue.serverTimestamp(),
            })
          }
        }
        if (action.type === 'emergency_sos' && action.seniorId && action.eventId) {
          const eventRef = db.doc(`seniors/${action.seniorId}/emergencyEvents/${action.eventId}`)
          const eventSnap = await transaction.get(eventRef)
          if (eventSnap.exists) {
            const currentEvent = eventSnap.data() as EmergencyEventRecord
            const { event: updatedEvent, shouldEscalateBackup } = applySosGuardianDecision(
              currentEvent,
              guardianUid,
              decision,
              nowMillis,
            )
            transaction.update(eventRef, {
              status: updatedEvent.status,
              backupEscalated: updatedEvent.backupEscalated,
              responses: updatedEvent.responses,
              updatedAtMillis: updatedEvent.updatedAtMillis,
              updatedAt: FieldValue.serverTimestamp(),
            })
            if (shouldEscalateBackup && updatedEvent.backupGuardians.length > 0) {
              // Schedule backup escalation notification asynchronously after transaction via notificationJobs.
              for (const backupUid of updatedEvent.backupGuardians) {
                transaction.set(db.collection('notificationJobs').doc(), {
                  schemaVersion: 1,
                  channel: 'telegram_sos_backup',
                  seniorId: action.seniorId,
                  guardianId: backupUid,
                  eventId: action.eventId,
                  status: 'queued',
                  createdAt: FieldValue.serverTimestamp(),
                })
              }
            }
          }
        }
        if (action.seniorId) {
          const auditType: AuditAction =
            action.type === 'guardian_reminder_confirm'
              ? decision === 'yes'
                ? 'reminder_approved'
                : 'reminder_rejected'
              : action.type === 'emergency_sos'
                ? 'emergency_sos_responded'
                : 'telegram_action_recorded'
          transaction.set(
            db.collection(`seniors/${action.seniorId}/auditEvents`).doc(),
            auditEvent(action.seniorId, guardianUid, auditType, 'telegramAction', actionId, `${action.type}:${decision}`),
          )
        }
        return { ok: true, question: action.question, decision, seniorId: action.seniorId ?? null }
      })
    },
  }
}

/** Telegram Bot API webhook: secret-token verification, dedupe, /start linking, and YES/NO callbacks only. */
export const telegramWebhook = onRequest(
  { region: 'asia-south1' },
  async (request, response) => {
    if (request.method !== 'POST') {
      response.status(405).send('Method not allowed')
      return
    }
    const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET || ''
    if (!verifyTelegramSecretHeader(request.header('x-telegram-bot-api-secret-token'), expectedSecret)) {
      response.status(401).send('Unauthorized')
      return
    }
    if (!isValidTelegramUpdate(request.body)) {
      response.status(400).json({ ok: false, error: 'Invalid Telegram update payload' })
      return
    }

    const botToken = process.env.TELEGRAM_BOT_TOKEN || ''
    if (!botToken) {
      console.error('telegramWebhook missing TELEGRAM_BOT_TOKEN')
      response.status(503).json({ ok: false, error: 'Telegram bot is not configured' })
      return
    }

    try {
      const api = createTelegramApiClient(botToken, process.env.TELEGRAM_BOT_USERNAME ?? '')
      const store = createFirestoreTelegramStore()
      const outcome = await processTelegramUpdate(request.body, store, api)
      response.status(200).json({ ok: true, status: outcome.status })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown Telegram webhook error'
      console.error('telegramWebhook processing error', { updateId: request.body.update_id, message: message.slice(0, 160) })
      response.status(500).json({ ok: false })
    }
  },
)

/** Returns the signed-in guardian's Telegram connection status. */
export const getTelegramStatus = onCall(callableOptions, async (request) => {
  const user = requireUser(request)
  if (!hasRole(request, 'guardian')) {
    return {
      connected: false,
      requiresGuardianRole: true,
      role: typeof user.token.role === 'string' ? user.token.role : 'unassigned',
      username: null,
      linkedAt: null,
    }
  }
  const snap = await db.doc(`users/${user.uid}`).get()
  const telegram = snap.data()?.telegram
  const linkedAt = telegram?.linkedAt instanceof Timestamp ? telegram.linkedAt.toDate().toISOString() : null
  return {
    connected: telegram?.connected === true && typeof telegram?.chatId === 'string' && telegram.chatId.length > 0,
    requiresGuardianRole: false,
    role: 'guardian',
    username: typeof telegram?.username === 'string' ? telegram.username : null,
    linkedAt,
  }
})

/** Generates a single-use, 10-minute linking token and Telegram deep link for the guardian. */
export const createTelegramLinkToken = onCall(telegramCallableOptions, async (request) => {
  const user = requireUser(request)
  if (!hasRole(request, 'guardian')) {
    throw new HttpsError('permission-denied', 'Only an approved guardian account can connect Telegram.')
  }
  const botToken = process.env.TELEGRAM_BOT_TOKEN || ''
  const rawBotUsername = (process.env.TELEGRAM_BOT_USERNAME ?? '').trim().replace(/^@/, '')
  let botUsername = rawBotUsername && rawBotUsername !== 'replace-me' ? rawBotUsername : ''
  const api = createTelegramApiClient(botToken, botUsername)
  if (!botUsername) {
    try {
      botUsername = await api.getBotUsername()
    } catch {
      throw new HttpsError('failed-precondition', 'Telegram bot is not configured on the server yet.')
    }
  }

  const { token, tokenHash } = generateLinkToken()
  const expiresInSeconds = 10 * 60
  const expiresAt = Timestamp.fromMillis(Date.now() + expiresInSeconds * 1000)

  const existingPending = await db
    .collection('telegramLinkTokens')
    .where('guardianUid', '==', user.uid)
    .where('status', '==', 'pending')
    .limit(10)
    .get()
  const batch = db.batch()
  existingPending.docs.forEach((doc) => batch.update(doc.ref, { status: 'revoked', updatedAt: FieldValue.serverTimestamp() }))
  batch.set(db.doc(`telegramLinkTokens/${tokenHash}`), {
    schemaVersion: 1,
    guardianUid: user.uid,
    status: 'pending',
    expiresAt,
    createdAt: FieldValue.serverTimestamp(),
  })
  await batch.commit()

  return {
    deepLink: `https://t.me/${botUsername}?start=${token}`,
    botUsername,
    expiresInSeconds,
  }
})

/** Disconnects the guardian's Telegram chat from Swayam. */
export const disconnectTelegram = onCall(telegramCallableOptions, async (request) => {
  const user = requireUser(request)
  if (!hasRole(request, 'guardian')) {
    throw new HttpsError('permission-denied', 'Only an approved guardian account can disconnect Telegram.')
  }
  const userRef = db.doc(`users/${user.uid}`)
  const chatId = await db.runTransaction(async (transaction) => {
    const snap = await transaction.get(userRef)
    const existingChatId = snap.data()?.telegram?.chatId
    transaction.set(
      userRef,
      {
        schemaVersion: 1,
        telegram: {
          connected: false,
          chatId: null,
          username: null,
          firstName: null,
          updatedAt: FieldValue.serverTimestamp(),
        },
      },
      { merge: true },
    )
    if (typeof existingChatId === 'string' && existingChatId) {
      transaction.delete(db.doc(`telegramChatIndex/${existingChatId}`))
      return existingChatId
    }
    return null
  })

  const botToken = process.env.TELEGRAM_BOT_TOKEN || ''
  if (chatId && botToken) {
    const api = createTelegramApiClient(botToken, process.env.TELEGRAM_BOT_USERNAME ?? '')
    await api.sendMessage(chatId, 'Your Telegram has been disconnected from Swayam.').catch(() => undefined)
  }
  return { connected: false }
})

/** Sends a YES/NO test notification to the guardian's linked Telegram chat. */
export const sendTelegramTestNotification = onCall(telegramCallableOptions, async (request) => {
  const user = requireUser(request)
  if (!hasRole(request, 'guardian')) {
    throw new HttpsError('permission-denied', 'Only an approved guardian account can send a test notification.')
  }
  const userSnap = await db.doc(`users/${user.uid}`).get()
  const telegram = userSnap.data()?.telegram
  if (!telegram?.connected || typeof telegram.chatId !== 'string' || !telegram.chatId) {
    throw new HttpsError('failed-precondition', 'Connect your Telegram account first.')
  }
  const botToken = process.env.TELEGRAM_BOT_TOKEN || ''
  if (!botToken) {
    throw new HttpsError('failed-precondition', 'Telegram bot token is not configured on the server.')
  }

  const actionId = idempotencyToken().slice(0, 24)
  const question = 'Swayam test alert: Did you receive this notification?'
  const expiresAt = Timestamp.fromMillis(Date.now() + 24 * 60 * 60 * 1000)
  const api = createTelegramApiClient(botToken, process.env.TELEGRAM_BOT_USERNAME ?? '')
  const sent = await api.sendMessage(telegram.chatId, question, buildYesNoKeyboard(actionId))

  await db.doc(`telegramActions/${actionId}`).set({
    schemaVersion: 1,
    actionId,
    type: 'test_connection',
    guardianUid: user.uid,
    seniorId: null,
    requiredScope: null,
    question,
    status: 'pending',
    expiresAt,
    telegramChatId: telegram.chatId,
    telegramMessageId: sent.messageId,
    createdAt: FieldValue.serverTimestamp(),
  })

  return { sent: true, actionId }
})

async function notifyLinkedGuardiansYesNo(input: {
  seniorId: string
  reminderId: string
  occurrenceId: string
  question: string
  botToken: string
}): Promise<string[]> {
  if (!input.botToken) return []
  const grantsSnap = await db
    .collection(`seniors/${input.seniorId}/guardianGrants`)
    .where('status', '==', 'approved')
    .limit(10)
    .get()
  const api = createTelegramApiClient(input.botToken, process.env.TELEGRAM_BOT_USERNAME ?? '')
  const actionIds: string[] = []

  for (const grantDoc of grantsSnap.docs) {
    if (!hasActiveConsentScope(grantDoc.data(), 'reminders')) continue
    const guardianUid = grantDoc.id
    const userSnap = await db.doc(`users/${guardianUid}`).get()
    const telegram = userSnap.data()?.telegram
    if (!telegram?.connected || typeof telegram.chatId !== 'string' || !telegram.chatId) continue

    const actionId = idempotencyToken().slice(0, 24)
    const sent = await api.sendMessage(telegram.chatId, input.question, buildYesNoKeyboard(actionId)).catch(() => null)
    if (!sent) continue

    await db.doc(`telegramActions/${actionId}`).set({
      schemaVersion: 1,
      actionId,
      type: 'reminder_escalation',
      guardianUid,
      seniorId: input.seniorId,
      requiredScope: 'reminders',
      reminderId: input.reminderId,
      occurrenceId: input.occurrenceId,
      question: input.question,
      status: 'pending',
      expiresAt: Timestamp.fromMillis(Date.now() + 24 * 60 * 60 * 1000),
      telegramChatId: telegram.chatId,
      telegramMessageId: sent.messageId,
      createdAt: FieldValue.serverTimestamp(),
    })
    actionIds.push(actionId)
  }
  return actionIds
}

/** Creates or updates a persistent, timezone-aware reminder for the signed-in senior. */
export const saveReminder = onCall(callableOptions, async (request) => {
  const user = requireUser(request)
  if (!hasRole(request, 'senior')) {
    throw new HttpsError('permission-denied', 'Only an approved senior can save active reminders.')
  }
  const category = request.data?.category
  if (!isValidReminderCategory(category)) {
    throw new HttpsError('invalid-argument', 'Choose a supported reminder category.')
  }
  const title = typeof request.data?.title === 'string' ? request.data.title.trim().slice(0, 160) : ''
  const description = typeof request.data?.description === 'string' ? request.data.description.trim().slice(0, 400) : ''
  const scheduledTime = typeof request.data?.scheduledTime === 'string' ? request.data.scheduledTime.trim().slice(0, 40) : '09:00'
  const rawTimezone = typeof request.data?.timezone === 'string' ? request.data.timezone.trim() : 'Asia/Kolkata'
  const timezone = isValidTimeZone(rawTimezone) ? rawTimezone : 'Asia/Kolkata'
  const active = request.data?.active !== false
  const dosageConfirmed = request.data?.dosageConfirmed === true
  const aiGenerated = request.data?.aiGenerated === true

  if (!title) throw new HttpsError('invalid-argument', 'Reminder title is required.')
  const medCheck = validateMedicationSafety({ category, aiGenerated, dosageConfirmed })
  if (!medCheck.allowed) {
    throw new HttpsError('failed-precondition', medCheck.reason ?? 'Medication confirmation required.')
  }

  const rawRecurrence = (request.data?.recurrence ?? { type: 'daily' }) as Partial<ReminderRecurrence>
  const recurrenceType =
    rawRecurrence.type === 'once' || rawRecurrence.type === 'daily' || rawRecurrence.type === 'weekly' || rawRecurrence.type === 'interval_hours'
      ? rawRecurrence.type
      : 'daily'
  const recurrence: ReminderRecurrence = {
    type: recurrenceType,
    ...(typeof rawRecurrence.intervalHours === 'number' ? { intervalHours: Math.max(1, Math.min(24, rawRecurrence.intervalHours)) } : {}),
    ...(Array.isArray(rawRecurrence.daysOfWeek) ? { daysOfWeek: rawRecurrence.daysOfWeek.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) } : {}),
    ...(typeof rawRecurrence.dateIso === 'string' ? { dateIso: rawRecurrence.dateIso.slice(0, 10) } : {}),
  }

  const nowMillis = Date.now()
  const reminderId = typeof request.data?.id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(request.data.id)
    ? request.data.id
    : idempotencyToken().slice(0, 20)
  const nextMillis = active ? computeNextOccurrenceMillis({ scheduledTime, timezone, recurrence }, nowMillis) : null

  const docData = {
    schemaVersion: 2,
    id: reminderId,
    elderlyUserId: user.uid,
    seniorId: user.uid,
    category,
    title,
    description,
    scheduledTime,
    localTime: scheduledTime,
    timezone,
    recurrence,
    active,
    status: active ? 'active' : 'paused',
    dosageConfirmed: category === 'medication' ? dosageConfirmed : false,
    aiGenerated: false,
    nextOccurrenceAtMillis: nextMillis,
    nextOccurrenceAt: nextMillis !== null ? Timestamp.fromMillis(nextMillis) : null,
    updatedAtMillis: nowMillis,
    updatedAt: FieldValue.serverTimestamp(),
  }

  const ref = db.doc(`seniors/${user.uid}/reminders/${reminderId}`)
  const existing = await ref.get()
  await ref.set(
    existing.exists ? docData : { ...docData, createdAtMillis: nowMillis, createdAt: FieldValue.serverTimestamp() },
    { merge: true },
  )

  return { reminderId, nextOccurrenceAtMillis: nextMillis, category, active }
})

/** Records Completed, Not Completed, or Remind Later (snoozed) for a reminder occurrence. */
export const respondToReminderOccurrence = onCall(telegramCallableOptions, async (request) => {
  const user = requireUser(request)
  if (!hasRole(request, 'senior')) {
    throw new HttpsError('permission-denied', 'Only the senior can respond to their reminders.')
  }
  const reminderId = typeof request.data?.reminderId === 'string' ? request.data.reminderId.trim() : ''
  const occurrenceId = typeof request.data?.occurrenceId === 'string' ? request.data.occurrenceId.trim() : ''
  const responseChoice = request.data?.response
  const snoozeMinutes = typeof request.data?.snoozeMinutes === 'number' ? request.data.snoozeMinutes : undefined
  if (!reminderId || (responseChoice !== 'completed' && responseChoice !== 'not_completed' && responseChoice !== 'snoozed')) {
    throw new HttpsError('invalid-argument', 'Reminder id and a valid response (completed, not_completed, snoozed) are required.')
  }

  const nowMillis = Date.now()
  const targetOccId = occurrenceId || `${reminderId}_${nowMillis}`
  const occRef = db.doc(`seniors/${user.uid}/reminderOccurrences/${targetOccId}`)
  const remSnap = await db.doc(`seniors/${user.uid}/reminders/${reminderId}`).get()

  const result = await db.runTransaction(async (transaction) => {
    const occSnap = await transaction.get(occRef)
    let current: ReminderOccurrence
    if (occSnap.exists) {
      current = occSnap.data() as ReminderOccurrence
    } else {
      const rem = remSnap.data() as Partial<ReminderDefinition> | undefined
      const category: ReminderCategory = isValidReminderCategory(rem?.category) ? rem.category : 'medication'
      current = {
        occurrenceId: targetOccId,
        reminderId,
        elderlyUserId: user.uid,
        category,
        title: rem?.title ?? (typeof request.data?.title === 'string' ? request.data.title.slice(0, 160) : 'Reminder'),
        description: rem?.description ?? '',
        scheduledForMillis: nowMillis,
        timezone: rem?.timezone ?? 'Asia/Kolkata',
        attempts: 1,
        attemptTimestamps: [nowMillis],
        nextAttemptAtMillis: null,
        userResponse: 'pending',
        completionTimestamp: null,
        snoozeUntilMillis: null,
        snoozeCount: 0,
        escalationStatus: 'none',
        guardianResponse: null,
        guardianAlertActionId: null,
        extraReminderScheduled: false,
        createdAtMillis: nowMillis,
        updatedAtMillis: nowMillis,
      }
    }
    const applied = applyUserResponseToOccurrence(current, responseChoice, nowMillis, snoozeMinutes)
    transaction.set(occRef, { ...applied.occurrence, updatedAt: FieldValue.serverTimestamp() }, { merge: true })
    return applied
  })

  if (result.shouldNotifyGuardianConcern) {
    const botToken = process.env.TELEGRAM_BOT_TOKEN || ''
    const seniorUser = await auth.getUser(user.uid).catch(() => null)
    const seniorName = seniorUser?.displayName?.trim() || 'Your loved one'
    const question = buildGuardianReminderAlertText(seniorName, result.occurrence.category, `${result.occurrence.title} — marked not completed`)
    await notifyLinkedGuardiansYesNo({
      seniorId: user.uid,
      reminderId,
      occurrenceId: targetOccId,
      question,
      botToken,
    })
  }

  return {
    occurrenceId: targetOccId,
    userResponse: result.occurrence.userResponse,
    snoozeUntilMillis: result.occurrence.snoozeUntilMillis,
    completionTimestamp: result.occurrence.completionTimestamp,
  }
})

/** Lists active reminders and open/recent occurrences for the signed-in senior. */
export const listSeniorRemindersAndOccurrences = onCall(callableOptions, async (request) => {
  const user = requireUser(request)
  if (!hasRole(request, 'senior')) {
    return { reminders: [], occurrences: [] }
  }
  const [remSnap, occSnap] = await Promise.all([
    db.collection(`seniors/${user.uid}/reminders`).orderBy('updatedAtMillis', 'desc').limit(50).get(),
    db.collection(`seniors/${user.uid}/reminderOccurrences`).orderBy('updatedAtMillis', 'desc').limit(30).get(),
  ])
  return {
    reminders: remSnap.docs.map((d) => d.data()),
    occurrences: occSnap.docs.map((d) => d.data()),
  }
})

/** Persistent backend scheduler: generates due occurrences, enforces 3-attempt intervals, and escalates to Telegram. */
export const processReminderSchedules = onSchedule(
  { schedule: 'every 1 minutes', timeZone: 'Asia/Kolkata', region: 'asia-south1' },
  async () => {
    const nowMillis = Date.now()
    const nowTs = Timestamp.fromMillis(nowMillis)
    const botToken = process.env.TELEGRAM_BOT_TOKEN || ''

    // 1. Spawn due occurrences for active reminders & advance recurring schedules.
    const dueReminders = await db
      .collectionGroup('reminders')
      .where('active', '==', true)
      .where('nextOccurrenceAt', '<=', nowTs)
      .limit(40)
      .get()

    for (const remDoc of dueReminders.docs) {
      const rem = remDoc.data() as ReminderDefinition
      const seniorId = rem.elderlyUserId || remDoc.ref.parent.parent?.id
      if (!seniorId || !isValidReminderCategory(rem.category)) continue
      const safety = validateMedicationSafety({
        category: rem.category,
        aiGenerated: rem.aiGenerated,
        dosageConfirmed: rem.dosageConfirmed ?? true,
      })
      if (!safety.allowed) continue

      const scheduledForMillis = rem.nextOccurrenceAtMillis ?? nowMillis
      const occurrenceId = `${remDoc.id}_${scheduledForMillis}`
      const occRef = db.doc(`seniors/${seniorId}/reminderOccurrences/${occurrenceId}`)
      const nextMillis = rem.recurrence?.type === 'once'
        ? null
        : computeNextOccurrenceMillis(rem, Math.max(nowMillis + 1000, scheduledForMillis + 1000))

      await db.runTransaction(async (transaction) => {
        const existingOcc = await transaction.get(occRef)
        if (!existingOcc.exists) {
          const newOcc: ReminderOccurrence = {
            occurrenceId,
            reminderId: remDoc.id,
            elderlyUserId: seniorId,
            category: rem.category,
            title: rem.title,
            description: rem.description ?? '',
            scheduledForMillis,
            timezone: rem.timezone ?? 'Asia/Kolkata',
            attempts: 0,
            attemptTimestamps: [],
            nextAttemptAtMillis: scheduledForMillis,
            userResponse: 'pending',
            completionTimestamp: null,
            snoozeUntilMillis: null,
            snoozeCount: 0,
            escalationStatus: 'none',
            guardianResponse: null,
            guardianAlertActionId: null,
            extraReminderScheduled: false,
            createdAtMillis: nowMillis,
            updatedAtMillis: nowMillis,
          }
          transaction.set(occRef, { ...newOcc, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() })
        }
        transaction.update(remDoc.ref, {
          active: rem.recurrence?.type === 'once' ? false : rem.active,
          nextOccurrenceAtMillis: nextMillis,
          nextOccurrenceAt: nextMillis !== null ? Timestamp.fromMillis(nextMillis) : null,
          updatedAtMillis: nowMillis,
          updatedAt: FieldValue.serverTimestamp(),
        })
      })
    }

    // 2. Evaluate open occurrences (attempts 1..3 + snooze + 3-attempt Telegram escalation).
    const openOccurrences = await db
      .collectionGroup('reminderOccurrences')
      .where('userResponse', 'in', ['pending', 'snoozed'])
      .limit(60)
      .get()

    for (const occDoc of openOccurrences.docs) {
      const occ = occDoc.data() as ReminderOccurrence
      const seniorId = occ.elderlyUserId || occDoc.ref.parent.parent?.id
      if (!seniorId) continue
      const seniorUser = await auth.getUser(seniorId).catch(() => null)
      const seniorName = seniorUser?.displayName?.trim() || 'Your loved one'

      const outcome = evaluateOccurrenceTick(occ, nowMillis, seniorName, CATEGORY_POLICIES)
      if (outcome.action === 'none') continue

      if (outcome.action === 'dispatch_attempt') {
        await occDoc.ref.update({
          attempts: outcome.occurrence.attempts,
          attemptTimestamps: outcome.occurrence.attemptTimestamps,
          nextAttemptAtMillis: outcome.occurrence.nextAttemptAtMillis,
          userResponse: outcome.occurrence.userResponse,
          snoozeUntilMillis: outcome.occurrence.snoozeUntilMillis,
          extraReminderScheduled: outcome.occurrence.extraReminderScheduled,
          updatedAtMillis: nowMillis,
          updatedAt: FieldValue.serverTimestamp(),
        })
      } else if (outcome.action === 'escalate_to_guardian') {
        const actionIds = await notifyLinkedGuardiansYesNo({
          seniorId,
          reminderId: occ.reminderId,
          occurrenceId: occ.occurrenceId,
          question: outcome.alertText,
          botToken,
        })
        await occDoc.ref.update({
          userResponse: outcome.occurrence.userResponse,
          escalationStatus: outcome.occurrence.escalationStatus,
          nextAttemptAtMillis: null,
          guardianAlertActionId: actionIds[0] ?? null,
          updatedAtMillis: nowMillis,
          updatedAt: FieldValue.serverTimestamp(),
        })
      }
    }
  },
)

async function requireAuthorizedGuardianForSenior(guardianUid: string, seniorId: string) {
  if (!seniorId) throw new HttpsError('invalid-argument', 'Select an elderly user first.')
  const grantSnap = await db.doc(`seniors/${seniorId}/guardianGrants/${guardianUid}`).get()
  if (!grantSnap.exists || !hasActiveConsentScope(grantSnap.data(), 'reminders')) {
    throw new HttpsError('permission-denied', 'You do not have active reminder permission for this elderly user.')
  }
}

async function cancelFutureUnattemptedOccurrences(seniorId: string, reminderId: string, nowMillis: number) {
  const snap = await db
    .collection(`seniors/${seniorId}/reminderOccurrences`)
    .where('reminderId', '==', reminderId)
    .where('userResponse', '==', 'pending')
    .limit(30)
    .get()
  const batch = db.batch()
  let count = 0
  for (const doc of snap.docs) {
    const data = doc.data() as Partial<ReminderOccurrence>
    if ((data.attempts ?? 0) === 0 && (data.scheduledForMillis ?? 0) >= nowMillis) {
      batch.delete(doc.ref)
      count++
    }
  }
  if (count > 0) await batch.commit()
}

async function sendGuardianConfirmationPrompt(input: {
  guardianUid: string
  seniorId: string
  seniorName: string
  reminderId: string
  operation: GuardianReminderOperation
  category: ReminderCategory
  title: string
  scheduledTime: string
  recurrence: ReminderRecurrence
  botToken: string
}): Promise<{ sent: boolean; actionId: string | null }> {
  const userSnap = await db.doc(`users/${input.guardianUid}`).get()
  const telegram = userSnap.data()?.telegram
  if (!telegram?.connected || typeof telegram.chatId !== 'string' || !telegram.chatId || !input.botToken) {
    return { sent: false, actionId: null }
  }
  const question = buildGuardianConfirmationText({
    operation: input.operation,
    seniorName: input.seniorName,
    category: input.category,
    title: input.title,
    scheduledTime: input.scheduledTime,
    recurrence: input.recurrence,
  })
  const actionId = idempotencyToken().slice(0, 24)
  const api = createTelegramApiClient(input.botToken, process.env.TELEGRAM_BOT_USERNAME ?? '')
  const sent = await api.sendMessage(telegram.chatId, question, buildYesNoKeyboard(actionId)).catch(() => null)
  if (!sent) return { sent: false, actionId: null }

  await db.doc(`telegramActions/${actionId}`).set({
    schemaVersion: 1,
    actionId,
    type: 'guardian_reminder_confirm',
    operation: input.operation,
    guardianUid: input.guardianUid,
    seniorId: input.seniorId,
    requiredScope: 'reminders',
    reminderId: input.reminderId,
    question,
    status: 'pending',
    expiresAt: Timestamp.fromMillis(Date.now() + 24 * 60 * 60 * 1000),
    telegramChatId: telegram.chatId,
    telegramMessageId: sent.messageId,
    createdAt: FieldValue.serverTimestamp(),
  })
  return { sent: true, actionId }
}

/** Lists all authorized elderly users, their reminders, and occurrence history for the signed-in guardian. */
export const listGuardianSeniorsAndReminders = onCall(callableOptions, async (request) => {
  const user = requireUser(request)
  if (!hasRole(request, 'guardian')) {
    return { requiresGuardianRole: true, seniors: [] }
  }
  const grantsSnap = await db
    .collectionGroup('guardianGrants')
    .where('guardianId', '==', user.uid)
    .where('status', '==', 'approved')
    .limit(20)
    .get()

  const seniors: Array<{
    seniorId: string
    seniorName: string
    reminders: Array<Record<string, unknown>>
    occurrences: Array<Record<string, unknown>>
  }> = []

  for (const grantDoc of grantsSnap.docs) {
    if (!hasActiveConsentScope(grantDoc.data(), 'reminders')) continue
    const seniorId = (grantDoc.data().seniorId as string) || grantDoc.ref.parent.parent?.id || ''
    if (!seniorId) continue
    const seniorUser = await auth.getUser(seniorId).catch(() => null)
    const seniorName = seniorUser?.displayName?.trim() || seniorUser?.email?.split('@')[0] || 'Elderly User'
    const [remSnap, occSnap] = await Promise.all([
      db.collection(`seniors/${seniorId}/reminders`).orderBy('updatedAtMillis', 'desc').limit(50).get(),
      db.collection(`seniors/${seniorId}/reminderOccurrences`).orderBy('updatedAtMillis', 'desc').limit(50).get(),
    ])
    seniors.push({
      seniorId,
      seniorName,
      reminders: remSnap.docs.map((d) => d.data()).filter((r) => r.status !== 'deleted'),
      occurrences: occSnap.docs.map((d) => d.data()),
    })
  }
  return { requiresGuardianRole: false, seniors }
})

/** Creates a reminder for an authorized elderly user (optionally awaiting Telegram YES/NO approval). */
export const guardianCreateReminder = onCall(telegramCallableOptions, async (request) => {
  const user = requireUser(request)
  if (!hasRole(request, 'guardian')) throw new HttpsError('permission-denied', 'Guardian account required.')
  const seniorId = typeof request.data?.seniorId === 'string' ? request.data.seniorId.trim() : ''
  await requireAuthorizedGuardianForSenior(user.uid, seniorId)

  const validated = validateGuardianReminderInput((request.data ?? {}) as Record<string, unknown>)
  if (!validated.ok) throw new HttpsError('invalid-argument', validated.error)

  const requireTelegramConfirmation = request.data?.requireTelegramConfirmation === true || validated.category === 'medication'
  const botToken = process.env.TELEGRAM_BOT_TOKEN || ''
  const nowMillis = Date.now()
  const reminderId = idempotencyToken().slice(0, 20)
  const seniorUser = await auth.getUser(seniorId).catch(() => null)
  const seniorName = seniorUser?.displayName?.trim() || 'your loved one'

  let awaitingTelegram = false
  let actionId: string | null = null
  if (requireTelegramConfirmation) {
    const prompt = await sendGuardianConfirmationPrompt({
      guardianUid: user.uid,
      seniorId,
      seniorName,
      reminderId,
      operation: 'create',
      category: validated.category,
      title: validated.title,
      scheduledTime: validated.scheduledTime,
      recurrence: validated.recurrence,
      botToken,
    })
    awaitingTelegram = prompt.sent
    actionId = prompt.actionId
  }

  const active = !awaitingTelegram
  const nextMillis = active
    ? computeNextOccurrenceMillis(
        { scheduledTime: validated.scheduledTime, timezone: validated.timezone, recurrence: validated.recurrence },
        nowMillis,
      )
    : null

  await db.doc(`seniors/${seniorId}/reminders/${reminderId}`).set({
    schemaVersion: 2,
    id: reminderId,
    elderlyUserId: seniorId,
    seniorId,
    creatorUid: user.uid,
    category: validated.category,
    title: validated.title,
    description: validated.description,
    scheduledTime: validated.scheduledTime,
    localTime: validated.scheduledTime,
    timezone: validated.timezone,
    recurrence: validated.recurrence,
    active,
    status: awaitingTelegram ? 'pending_telegram_approval' : 'active',
    dosageConfirmed: validated.category === 'medication' ? validated.dosageConfirmed : false,
    aiGenerated: false,
    pendingChange: null,
    nextOccurrenceAtMillis: nextMillis,
    nextOccurrenceAt: nextMillis !== null ? Timestamp.fromMillis(nextMillis) : null,
    createdAtMillis: nowMillis,
    updatedAtMillis: nowMillis,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  })
  await db.collection(`seniors/${seniorId}/auditEvents`).add(
    auditEvent(seniorId, user.uid, 'reminder_proposed', 'reminder', reminderId, 'guardian_reminder_create'),
  )

  return {
    reminderId,
    status: awaitingTelegram ? 'pending_telegram_approval' : 'active',
    telegramActionId: actionId,
    nextOccurrenceAtMillis: nextMillis,
  }
})

/** Edits a reminder while preserving completed occurrence history. */
export const guardianEditReminder = onCall(telegramCallableOptions, async (request) => {
  const user = requireUser(request)
  if (!hasRole(request, 'guardian')) throw new HttpsError('permission-denied', 'Guardian account required.')
  const seniorId = typeof request.data?.seniorId === 'string' ? request.data.seniorId.trim() : ''
  const reminderId = typeof request.data?.reminderId === 'string' ? request.data.reminderId.trim() : ''
  if (!reminderId) throw new HttpsError('invalid-argument', 'Reminder id is required.')
  await requireAuthorizedGuardianForSenior(user.uid, seniorId)

  const remRef = db.doc(`seniors/${seniorId}/reminders/${reminderId}`)
  const remSnap = await remRef.get()
  if (!remSnap.exists) throw new HttpsError('not-found', 'Reminder not found.')
  const existing = remSnap.data() as GuardianManagedReminder

  const validated = validateGuardianReminderInput((request.data ?? {}) as Record<string, unknown>)
  if (!validated.ok) throw new HttpsError('invalid-argument', validated.error)

  const significantMedChange =
    validated.category === 'medication' &&
    (validated.title !== existing.title ||
      validated.scheduledTime !== existing.scheduledTime ||
      validated.description !== existing.description)
  const requireTelegramConfirmation = request.data?.requireTelegramConfirmation === true || significantMedChange
  const botToken = process.env.TELEGRAM_BOT_TOKEN || ''
  const nowMillis = Date.now()
  const seniorUser = await auth.getUser(seniorId).catch(() => null)
  const seniorName = seniorUser?.displayName?.trim() || 'your loved one'

  if (requireTelegramConfirmation) {
    const prompt = await sendGuardianConfirmationPrompt({
      guardianUid: user.uid,
      seniorId,
      seniorName,
      reminderId,
      operation: 'edit',
      category: validated.category,
      title: validated.title,
      scheduledTime: validated.scheduledTime,
      recurrence: validated.recurrence,
      botToken,
    })
    if (prompt.sent) {
      await remRef.update({
        pendingChange: {
          operation: 'edit',
          category: validated.category,
          title: validated.title,
          description: validated.description,
          scheduledTime: validated.scheduledTime,
          timezone: validated.timezone,
          recurrence: validated.recurrence,
          dosageConfirmed: validated.dosageConfirmed,
          requestedBy: user.uid,
          requestedAtMillis: nowMillis,
        },
        updatedAtMillis: nowMillis,
        updatedAt: FieldValue.serverTimestamp(),
      })
      return { reminderId, status: 'pending_telegram_approval', telegramActionId: prompt.actionId }
    }
  }

  const nextMillis = existing.active
    ? computeNextOccurrenceMillis(
        { scheduledTime: validated.scheduledTime, timezone: validated.timezone, recurrence: validated.recurrence },
        nowMillis,
      )
    : null
  await remRef.update({
    category: validated.category,
    title: validated.title,
    description: validated.description,
    scheduledTime: validated.scheduledTime,
    localTime: validated.scheduledTime,
    timezone: validated.timezone,
    recurrence: validated.recurrence,
    dosageConfirmed: validated.category === 'medication' ? validated.dosageConfirmed : false,
    pendingChange: null,
    nextOccurrenceAtMillis: nextMillis,
    nextOccurrenceAt: nextMillis !== null ? Timestamp.fromMillis(nextMillis) : null,
    updatedAtMillis: nowMillis,
    updatedAt: FieldValue.serverTimestamp(),
  })
  await cancelFutureUnattemptedOccurrences(seniorId, reminderId, nowMillis)
  return { reminderId, status: existing.status, nextOccurrenceAtMillis: nextMillis }
})

/** Deactivates/deletes a reminder, cancels future unattempted occurrences, and preserves historical records. */
export const guardianDeleteReminder = onCall(telegramCallableOptions, async (request) => {
  const user = requireUser(request)
  if (!hasRole(request, 'guardian')) throw new HttpsError('permission-denied', 'Guardian account required.')
  const seniorId = typeof request.data?.seniorId === 'string' ? request.data.seniorId.trim() : ''
  const reminderId = typeof request.data?.reminderId === 'string' ? request.data.reminderId.trim() : ''
  if (!reminderId) throw new HttpsError('invalid-argument', 'Reminder id is required.')
  await requireAuthorizedGuardianForSenior(user.uid, seniorId)

  const remRef = db.doc(`seniors/${seniorId}/reminders/${reminderId}`)
  const remSnap = await remRef.get()
  if (!remSnap.exists) throw new HttpsError('not-found', 'Reminder not found.')
  const existing = remSnap.data() as GuardianManagedReminder
  const nowMillis = Date.now()
  const botToken = process.env.TELEGRAM_BOT_TOKEN || ''

  if (request.data?.requireTelegramConfirmation === true) {
    const seniorUser = await auth.getUser(seniorId).catch(() => null)
    const seniorName = seniorUser?.displayName?.trim() || 'your loved one'
    const prompt = await sendGuardianConfirmationPrompt({
      guardianUid: user.uid,
      seniorId,
      seniorName,
      reminderId,
      operation: 'delete',
      category: existing.category,
      title: existing.title,
      scheduledTime: existing.scheduledTime,
      recurrence: existing.recurrence,
      botToken,
    })
    if (prompt.sent) {
      await remRef.update({
        pendingChange: { operation: 'delete', requestedBy: user.uid, requestedAtMillis: nowMillis },
        updatedAtMillis: nowMillis,
        updatedAt: FieldValue.serverTimestamp(),
      })
      return { reminderId, status: 'pending_telegram_approval', telegramActionId: prompt.actionId }
    }
  }

  await remRef.update({
    active: false,
    status: 'deleted',
    pendingChange: null,
    nextOccurrenceAtMillis: null,
    nextOccurrenceAt: null,
    updatedAtMillis: nowMillis,
    updatedAt: FieldValue.serverTimestamp(),
  })
  await cancelFutureUnattemptedOccurrences(seniorId, reminderId, nowMillis)
  return { reminderId, status: 'deleted' }
})

/** Sends a read-only upcoming reminders summary with a dashboard link to the guardian's Telegram chat. */
export const sendGuardianUpcomingSummaryToTelegram = onCall(telegramCallableOptions, async (request) => {
  const user = requireUser(request)
  if (!hasRole(request, 'guardian')) throw new HttpsError('permission-denied', 'Guardian account required.')
  const seniorId = typeof request.data?.seniorId === 'string' ? request.data.seniorId.trim() : ''
  await requireAuthorizedGuardianForSenior(user.uid, seniorId)

  const userSnap = await db.doc(`users/${user.uid}`).get()
  const telegram = userSnap.data()?.telegram
  if (!telegram?.connected || typeof telegram.chatId !== 'string' || !telegram.chatId) {
    throw new HttpsError('failed-precondition', 'Connect your Telegram account first.')
  }
  const botToken = process.env.TELEGRAM_BOT_TOKEN || ''
  if (!botToken) throw new HttpsError('failed-precondition', 'Telegram bot token is not configured.')

  const seniorUser = await auth.getUser(seniorId).catch(() => null)
  const seniorName = seniorUser?.displayName?.trim() || 'Elderly User'
  const remSnap = await db.collection(`seniors/${seniorId}/reminders`).where('active', '==', true).limit(20).get()
  const reminders = remSnap.docs.map((d) => d.data() as GuardianManagedReminder)
  const dashboardUrl = 'https://swayam-sahayak.web.app'
  const summaryText = buildUpcomingSummaryText(seniorName, reminders, dashboardUrl)

  const api = createTelegramApiClient(botToken, process.env.TELEGRAM_BOT_USERNAME ?? '')
  await api.sendMessage(telegram.chatId, summaryText)
  return { sent: true, count: reminders.length }
})

async function loadSeniorReportInputs(seniorId: string, guardianUid: string, timezone: string) {
  const grantSnap = await db.doc(`seniors/${seniorId}/guardianGrants/${guardianUid}`).get()
  if (!grantSnap.exists) throw new HttpsError('permission-denied', 'Guardian access not found.')
  const allowReminders = hasActiveConsentScope(grantSnap.data(), 'reminders')
  const allowCheckins = hasActiveConsentScope(grantSnap.data(), 'checkins')
  if (!allowReminders && !allowCheckins) {
    throw new HttpsError('permission-denied', 'Active reminder or check-in sharing scope is required.')
  }

  const seniorUser = await auth.getUser(seniorId).catch(() => null)
  const seniorName = seniorUser?.displayName?.trim() || seniorUser?.email?.split('@')[0] || 'Elderly User'
  const cutoffMillis = Date.now() - 8 * 24 * 60 * 60 * 1000

  const [occSnap, checkinSnap] = await Promise.all([
    allowReminders
      ? db.collection(`seniors/${seniorId}/reminderOccurrences`).where('scheduledForMillis', '>=', cutoffMillis).limit(200).get()
      : Promise.resolve(null),
    allowCheckins
      ? db.collection(`seniors/${seniorId}/checkins`).where('createdAt', '>=', Timestamp.fromMillis(cutoffMillis)).limit(50).get()
      : Promise.resolve(null),
  ])

  const occurrences = (occSnap?.docs.map((d) => d.data() as ReminderOccurrence) ?? [])
  const checkins: CheckinRecord[] = (checkinSnap?.docs.map((d) => {
    const data = d.data()
    const createdAtMillis = data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : Number(data.createdAtMillis ?? 0)
    return {
      createdAtMillis,
      mood: typeof data.mood === 'string' ? data.mood : undefined,
      wellbeing: typeof data.wellbeing === 'string' ? data.wellbeing : undefined,
      note: typeof data.note === 'string' ? data.note : undefined,
    }
  }) ?? [])

  const reportDate = formatZonedDateIso(Date.now(), timezone)
  const daily = buildDailySnapshotReport({ seniorId, seniorName, reportDate, timezone, occurrences, checkins })
  const weekly = buildWeeklyGuardianReport({ seniorId, seniorName, endDate: reportDate, timezone, occurrences, checkins })
  return { daily, weekly, allowReminders, allowCheckins }
}

/** On-demand Daily Snapshot, Weekly Report, and Report Preferences for the Guardian Dashboard. */
export const getGuardianReports = onCall(callableOptions, async (request) => {
  const user = requireUser(request)
  if (!hasRole(request, 'guardian')) throw new HttpsError('permission-denied', 'Guardian account required.')
  const seniorId = typeof request.data?.seniorId === 'string' ? request.data.seniorId.trim() : ''
  if (!seniorId) throw new HttpsError('invalid-argument', 'Senior id is required.')

  const prefRef = db.doc(`users/${user.uid}/reportPreferences/${seniorId}`)
  const prefSnap = await prefRef.get()
  const rawPref = prefSnap.data() as Partial<GuardianReportPreferences> | undefined
  const requestedTz = typeof request.data?.timezone === 'string' && isValidTimeZone(request.data.timezone)
    ? request.data.timezone
    : rawPref?.timezone && isValidTimeZone(rawPref.timezone)
      ? rawPref.timezone
      : 'Asia/Kolkata'

  const { daily, weekly } = await loadSeniorReportInputs(seniorId, user.uid, requestedTz)
  const preferences: GuardianReportPreferences = {
    schemaVersion: 1,
    guardianUid: user.uid,
    seniorId,
    dailyEnabled: rawPref?.dailyEnabled ?? true,
    dailyTime: rawPref?.dailyTime ?? '20:00',
    weeklyEnabled: rawPref?.weeklyEnabled ?? true,
    weeklyDayOfWeek: typeof rawPref?.weeklyDayOfWeek === 'number' ? rawPref.weeklyDayOfWeek : 0,
    weeklyTime: rawPref?.weeklyTime ?? '09:00',
    timezone: requestedTz,
    lastDailySentDate: rawPref?.lastDailySentDate,
    lastWeeklySentWeekKey: rawPref?.lastWeeklySentWeekKey,
    lastDailyStatus: rawPref?.lastDailyStatus,
    lastWeeklyStatus: rawPref?.lastWeeklyStatus,
    updatedAtMillis: rawPref?.updatedAtMillis ?? Date.now(),
  }

  return { daily, weekly, preferences }
})

/** Saves persistent daily and weekly Telegram report schedule preferences. */
export const saveGuardianReportPreferences = onCall(callableOptions, async (request) => {
  const user = requireUser(request)
  if (!hasRole(request, 'guardian')) throw new HttpsError('permission-denied', 'Guardian account required.')
  const seniorId = typeof request.data?.seniorId === 'string' ? request.data.seniorId.trim() : ''
  await requireAuthorizedGuardianForSenior(user.uid, seniorId)

  const dailyEnabled = request.data?.dailyEnabled !== false
  const dailyTime = typeof request.data?.dailyTime === 'string' ? request.data.dailyTime.trim().slice(0, 10) : '20:00'
  const weeklyEnabled = request.data?.weeklyEnabled !== false
  const weeklyDayOfWeek = Number.isInteger(request.data?.weeklyDayOfWeek) && request.data.weeklyDayOfWeek >= 0 && request.data.weeklyDayOfWeek <= 6
    ? request.data.weeklyDayOfWeek
    : 0
  const weeklyTime = typeof request.data?.weeklyTime === 'string' ? request.data.weeklyTime.trim().slice(0, 10) : '09:00'
  const rawTz = typeof request.data?.timezone === 'string' ? request.data.timezone.trim() : 'Asia/Kolkata'
  const timezone = isValidTimeZone(rawTz) ? rawTz : 'Asia/Kolkata'
  const nowMillis = Date.now()

  await db.doc(`users/${user.uid}/reportPreferences/${seniorId}`).set(
    {
      schemaVersion: 1,
      guardianUid: user.uid,
      seniorId,
      dailyEnabled,
      dailyTime,
      weeklyEnabled,
      weeklyDayOfWeek,
      weeklyTime,
      timezone,
      updatedAtMillis: nowMillis,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  )
  return { saved: true, timezone }
})

async function deliverGuardianReportToTelegram(input: {
  guardianUid: string
  seniorId: string
  kind: 'daily' | 'weekly'
  timezone: string
  botToken: string
}): Promise<{ status: 'sent' | 'skipped_not_connected' | 'failed' }> {
  const userSnap = await db.doc(`users/${input.guardianUid}`).get()
  const telegram = userSnap.data()?.telegram
  if (!telegram?.connected || typeof telegram.chatId !== 'string' || !telegram.chatId || !input.botToken) {
    return { status: 'skipped_not_connected' }
  }
  const { daily, weekly } = await loadSeniorReportInputs(input.seniorId, input.guardianUid, input.timezone)
  const api = createTelegramApiClient(input.botToken, process.env.TELEGRAM_BOT_USERNAME ?? '')
  try {
    if (input.kind === 'daily') {
      await api.sendMessage(telegram.chatId, formatDailySnapshotTelegramText(daily))
      // Only attach YES/NO buttons when an unanswered reminder requires a decision.
      const followup = formatDailyActionFollowupText(daily)
      if (followup && daily.actionableUnanswered) {
        const actionId = idempotencyToken().slice(0, 24)
        const sent = await api.sendMessage(telegram.chatId, followup, buildYesNoKeyboard(actionId))
        await db.doc(`telegramActions/${actionId}`).set({
          schemaVersion: 1,
          actionId,
          type: 'reminder_escalation',
          guardianUid: input.guardianUid,
          seniorId: input.seniorId,
          requiredScope: 'reminders',
          reminderId: daily.actionableUnanswered.reminderId,
          occurrenceId: daily.actionableUnanswered.occurrenceId,
          question: followup,
          status: 'pending',
          expiresAt: Timestamp.fromMillis(Date.now() + 24 * 60 * 60 * 1000),
          telegramChatId: telegram.chatId,
          telegramMessageId: sent.messageId,
          createdAt: FieldValue.serverTimestamp(),
        })
      }
    } else {
      await api.sendMessage(telegram.chatId, formatWeeklyReportTelegramText(weekly))
    }
    return { status: 'sent' }
  } catch {
    return { status: 'failed' }
  }
}

/** Sends a Daily or Weekly report on demand to the guardian's linked Telegram chat. */
export const sendGuardianReportToTelegram = onCall(telegramCallableOptions, async (request) => {
  const user = requireUser(request)
  if (!hasRole(request, 'guardian')) throw new HttpsError('permission-denied', 'Guardian account required.')
  const seniorId = typeof request.data?.seniorId === 'string' ? request.data.seniorId.trim() : ''
  const kind = request.data?.kind === 'weekly' ? 'weekly' : 'daily'
  await requireAuthorizedGuardianForSenior(user.uid, seniorId)
  const rawTz = typeof request.data?.timezone === 'string' && isValidTimeZone(request.data.timezone) ? request.data.timezone : 'Asia/Kolkata'
  const botToken = process.env.TELEGRAM_BOT_TOKEN || ''
  const outcome = await deliverGuardianReportToTelegram({ guardianUid: user.uid, seniorId, kind, timezone: rawTz, botToken })
  if (outcome.status === 'skipped_not_connected') {
    throw new HttpsError('failed-precondition', 'Connect your Telegram account first.')
  }
  return outcome
})

/** Scheduled automatic delivery of Daily and Weekly guardian reports with duplicate prevention. */
export const dispatchGuardianReports = onSchedule(
  { schedule: 'every 5 minutes', timeZone: 'Asia/Kolkata', region: 'asia-south1' },
  async () => {
    const nowMillis = Date.now()
    const botToken = process.env.TELEGRAM_BOT_TOKEN || ''
    const prefsSnap = await db.collectionGroup('reportPreferences').limit(100).get()

    for (const prefDoc of prefsSnap.docs) {
      const pref = prefDoc.data() as GuardianReportPreferences
      if (!pref.guardianUid || !pref.seniorId) continue
      const grantSnap = await db.doc(`seniors/${pref.seniorId}/guardianGrants/${pref.guardianUid}`).get()
      if (!grantSnap.exists) continue
      if (!hasActiveConsentScope(grantSnap.data(), 'reminders') && !hasActiveConsentScope(grantSnap.data(), 'checkins')) {
        continue
      }

      const dailyCheck = isDailyReportDue(pref, nowMillis)
      if (dailyCheck.due) {
        const lockKey = `daily_${pref.guardianUid}_${pref.seniorId}_${dailyCheck.dateIso}`
        const lockRef = db.doc(`guardianReportDeliveries/${lockKey}`)
        const acquired = await db.runTransaction(async (tx) => {
          const existing = await tx.get(lockRef)
          if (existing.exists) return false
          tx.create(lockRef, { schemaVersion: 1, kind: 'daily', guardianUid: pref.guardianUid, seniorId: pref.seniorId, dateIso: dailyCheck.dateIso, createdAt: FieldValue.serverTimestamp() })
          return true
        })
        if (acquired) {
          const res = await deliverGuardianReportToTelegram({
            guardianUid: pref.guardianUid,
            seniorId: pref.seniorId,
            kind: 'daily',
            timezone: pref.timezone,
            botToken,
          })
          await prefDoc.ref.update({ lastDailySentDate: dailyCheck.dateIso, lastDailyStatus: res.status, updatedAtMillis: nowMillis })
        }
      }

      const weeklyCheck = isWeeklyReportDue(pref, nowMillis)
      if (weeklyCheck.due) {
        const lockKey = `weekly_${pref.guardianUid}_${pref.seniorId}_${weeklyCheck.dateIso}`
        const lockRef = db.doc(`guardianReportDeliveries/${lockKey}`)
        const acquired = await db.runTransaction(async (tx) => {
          const existing = await tx.get(lockRef)
          if (existing.exists) return false
          tx.create(lockRef, { schemaVersion: 1, kind: 'weekly', guardianUid: pref.guardianUid, seniorId: pref.seniorId, dateIso: weeklyCheck.dateIso, createdAt: FieldValue.serverTimestamp() })
          return true
        })
        if (acquired) {
          const res = await deliverGuardianReportToTelegram({
            guardianUid: pref.guardianUid,
            seniorId: pref.seniorId,
            kind: 'weekly',
            timezone: pref.timezone,
            botToken,
          })
          await prefDoc.ref.update({ lastWeeklySentWeekKey: weeklyCheck.dateIso, lastWeeklyStatus: res.status, updatedAtMillis: nowMillis })
        }
      }
    }
  },
)

async function dispatchSosToGuardians(input: {
  seniorId: string
  seniorName: string
  eventId: string
  eventTimeLabel: string
  guardianUids: string[]
  isBackup: boolean
  botToken: string
}): Promise<{ deliveries: EmergencyDeliveryRecord[]; notified: string[] }> {
  const deliveries: EmergencyDeliveryRecord[] = []
  const notified: string[] = []
  const api = input.botToken ? createTelegramApiClient(input.botToken, process.env.TELEGRAM_BOT_USERNAME ?? '') : null
  const message = buildSosTelegramMessage(input.seniorName, input.eventTimeLabel)
  const nowMillis = Date.now()

  for (const guardianUid of input.guardianUids) {
    const userSnap = await db.doc(`users/${guardianUid}`).get()
    const userData = userSnap.data()
    const telegram = userData?.telegram
    if (api && telegram?.connected && typeof telegram.chatId === 'string' && telegram.chatId) {
      const actionId = idempotencyToken().slice(0, 24)
      const sent = await api.sendMessage(telegram.chatId, message, buildYesNoKeyboard(actionId)).catch(() => null)
      if (sent) {
        await db.doc(`telegramActions/${actionId}`).set({
          schemaVersion: 1,
          actionId,
          type: 'emergency_sos',
          guardianUid,
          seniorId: input.seniorId,
          requiredScope: null,
          eventId: input.eventId,
          question: message,
          status: 'pending',
          expiresAt: Timestamp.fromMillis(nowMillis + 24 * 60 * 60 * 1000),
          telegramChatId: telegram.chatId,
          telegramMessageId: sent.messageId,
          createdAt: FieldValue.serverTimestamp(),
        })
        const record: EmergencyDeliveryRecord = {
          guardianUid,
          channel: 'telegram',
          status: 'sent',
          attemptAtMillis: nowMillis,
          isBackup: input.isBackup,
        }
        deliveries.push(record)
        notified.push(guardianUid)
        await db.doc(`seniors/${input.seniorId}/emergencyEvents/${input.eventId}/deliveries/${guardianUid}`).set(record)
        continue
      }
    }

    // Fallback delivery record (never rely solely on Telegram).
    const fallbackRecord: EmergencyDeliveryRecord = {
      guardianUid,
      channel: 'fallback_queue',
      status: telegram?.connected ? 'failed' : 'not_linked',
      attemptAtMillis: nowMillis,
      isBackup: input.isBackup,
    }
    deliveries.push(fallbackRecord)
    await db.doc(`seniors/${input.seniorId}/emergencyEvents/${input.eventId}/deliveries/${guardianUid}`).set(fallbackRecord)
    await db.doc(`notificationJobs/${input.eventId}_${guardianUid}`).set({
      schemaVersion: 1,
      channel: 'whatsapp',
      seniorId: input.seniorId,
      guardianId: guardianUid,
      recipientWaId: userData?.whatsappWaId ?? null,
      text: message,
      status: userData?.whatsappWaId ? 'queued' : 'blocked_recipient_not_linked',
      createdAt: FieldValue.serverTimestamp(),
    })
  }
  return { deliveries, notified }
}

/** Triggers an urgent Emergency SOS assistance request from the authenticated senior. */
export const triggerEmergencySos = onCall(telegramCallableOptions, async (request) => {
  const user = requireUser(request)
  if (!hasRole(request, 'senior')) {
    throw new HttpsError('permission-denied', 'Only an authenticated senior can trigger an SOS request.')
  }
  const note = typeof request.data?.note === 'string' ? request.data.note.trim().slice(0, 300) : ''
  const timezone = typeof request.data?.timezone === 'string' && isValidTimeZone(request.data.timezone)
    ? request.data.timezone
    : 'Asia/Kolkata'

  const nowMillis = Date.now()
  const eventId = `sos_${idempotencyToken().slice(0, 16)}`
  const seniorUser = await auth.getUser(user.uid).catch(() => null)
  const seniorName = seniorUser?.displayName?.trim() || seniorUser?.email?.split('@')[0] || 'Swayam User'
  const eventTimeLabel = formatEmergencyTime(nowMillis, timezone)

  const grantsSnap = await db
    .collection(`seniors/${user.uid}/guardianGrants`)
    .where('status', '==', 'approved')
    .limit(20)
    .get()
  const allGuardianUids = grantsSnap.docs.map((d) => d.id)
  const primaryGuardians = allGuardianUids.slice(0, 1)
  const backupGuardians = allGuardianUids.slice(1)

  const eventRecord: EmergencyEventRecord = {
    schemaVersion: 1,
    eventId,
    seniorId: user.uid,
    seniorName,
    status: 'active',
    createdAtMillis: nowMillis,
    eventTimeLabel,
    note,
    localEmergencyGuidance: LOCAL_EMERGENCY_GUIDANCE,
    notifiedGuardians: [],
    backupGuardians,
    backupEscalated: false,
    responses: [],
    resolvedAtMillis: null,
    resolvedBy: null,
    updatedAtMillis: nowMillis,
  }

  await db.doc(`seniors/${user.uid}/emergencyEvents/${eventId}`).set({
    ...eventRecord,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  })

  const botToken = process.env.TELEGRAM_BOT_TOKEN || ''
  const { notified } = await dispatchSosToGuardians({
    seniorId: user.uid,
    seniorName,
    eventId,
    eventTimeLabel,
    guardianUids: primaryGuardians.length > 0 ? primaryGuardians : allGuardianUids,
    isBackup: false,
    botToken,
  })

  if (notified.length > 0) {
    await db.doc(`seniors/${user.uid}/emergencyEvents/${eventId}`).update({
      notifiedGuardians: notified,
      updatedAt: FieldValue.serverTimestamp(),
    })
  }
  await db.collection(`seniors/${user.uid}/auditEvents`).add(
    auditEvent(user.uid, user.uid, 'emergency_sos_triggered', 'emergencyEvent', eventId, 'urgent_assistance'),
  )

  return {
    eventId,
    status: 'active',
    eventTimeLabel,
    notifiedCount: notified.length,
    totalAuthorizedGuardians: allGuardianUids.length,
    localEmergencyGuidance: LOCAL_EMERGENCY_GUIDANCE,
  }
})

/** Lists active and recent Emergency SOS events for all seniors authorized for the signed-in guardian. */
export const listGuardianEmergencyEvents = onCall(callableOptions, async (request) => {
  const user = requireUser(request)
  if (!hasRole(request, 'guardian')) {
    return { events: [] }
  }
  const grantsSnap = await db
    .collectionGroup('guardianGrants')
    .where('guardianId', '==', user.uid)
    .where('status', '==', 'approved')
    .limit(20)
    .get()

  const events: EmergencyEventRecord[] = []
  for (const grantDoc of grantsSnap.docs) {
    const seniorId = (grantDoc.data().seniorId as string) || grantDoc.ref.parent.parent?.id || ''
    if (!seniorId) continue
    const snap = await db
      .collection(`seniors/${seniorId}/emergencyEvents`)
      .orderBy('createdAtMillis', 'desc')
      .limit(10)
      .get()
    snap.docs.forEach((doc) => events.push(doc.data() as EmergencyEventRecord))
  }
  events.sort((a, b) => b.createdAtMillis - a.createdAtMillis)
  return { events }
})

/** Resolves an Emergency SOS event only after explicit confirmation in Swayam (never solely from Telegram YES/NO). */
export const resolveEmergencySos = onCall(callableOptions, async (request) => {
  const user = requireUser(request)
  const seniorId = typeof request.data?.seniorId === 'string' && request.data.seniorId.trim()
    ? request.data.seniorId.trim()
    : user.uid
  const eventId = typeof request.data?.eventId === 'string' ? request.data.eventId.trim() : ''
  if (!eventId) throw new HttpsError('invalid-argument', 'Emergency event id is required.')

  if (user.uid === seniorId) {
    if (!hasRole(request, 'senior')) throw new HttpsError('permission-denied', 'Senior role required.')
  } else {
    if (!hasRole(request, 'guardian')) throw new HttpsError('permission-denied', 'Guardian role required.')
    const grantSnap = await db.doc(`seniors/${seniorId}/guardianGrants/${user.uid}`).get()
    if (!grantSnap.exists || grantSnap.data()?.status !== 'approved') {
      throw new HttpsError('permission-denied', 'You are not authorized for this elderly user.')
    }
  }

  const nowMillis = Date.now()
  const ref = db.doc(`seniors/${seniorId}/emergencyEvents/${eventId}`)
  const snap = await ref.get()
  if (!snap.exists) throw new HttpsError('not-found', 'Emergency event not found.')
  await ref.update({
    status: 'resolved',
    resolvedAtMillis: nowMillis,
    resolvedBy: user.uid,
    updatedAtMillis: nowMillis,
    updatedAt: FieldValue.serverTimestamp(),
  })
  await db.collection(`seniors/${seniorId}/auditEvents`).add(
    auditEvent(seniorId, user.uid, 'emergency_sos_resolved', 'emergencyEvent', eventId, 'urgent_assistance_resolved'),
  )
  return { eventId, status: 'resolved' }
})
