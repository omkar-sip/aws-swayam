import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { FieldValue, getFirestore, Timestamp } from 'firebase-admin/firestore'
import { HttpsError, onCall, onRequest, type CallableRequest } from 'firebase-functions/v2/https'
import { onSchedule } from 'firebase-functions/v2/scheduler'
import { cutoffMillis, retentionPolicy } from './retention.js'
import { analyzeDocumentWithGemini, classifyIntent, detectRequestedLocale, hashProviderEventId, idempotencyToken, mockVoiceResponse, normalizeMetaEvents, orchestrateWithGemini, providerStatus, sendWhatsAppText, synthesizeWithSarvam, syntheticDocumentResult, transcribeWithSarvam, verifyMetaSignature, type ChatHistoryTurn, type DocumentImageInput, type SupportedLocale } from './integrations.js'
import { hasActiveConsentScope } from './authorization.js'

initializeApp()

const db = getFirestore()
const auth = getAuth()
const callableOptions = { region: 'asia-south1', enforceAppCheck: process.env.SWAYAM_ENFORCE_APPCHECK === 'true' } as const
const allowedScopes = ['checkins', 'reminders', 'documents', 'transcripts'] as const
type ConsentScope = (typeof allowedScopes)[number]
type AuditAction = 'role_approved' | 'guardian_invite_created' | 'guardian_invite_redeemed' | 'guardian_invite_revoked' | 'checkin_confirmed' | 'reminder_proposed' | 'reminder_approved' | 'reminder_rejected' | 'whatsapp_event_received' | 'notification_sent' | 'summary_created'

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
  const response = await orchestrateWithGemini(transcript, effectiveLocale, history)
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
