import { httpsCallable } from 'firebase/functions'
import { firebaseServices } from './firebaseClient'
import type { ConsentScopes } from './roleRequests'

export type VoiceTurnResponse = {
  provider: string
  sttProvider?: string | null
  locale: string
  transcript: string
  candidate: { intent: string; confidence: number; entities: Record<string, string> }
  requiresConfirmation: boolean
  confirmationToken: string | null
  suggestions?: string[]
  responseText: string
  audioBase64?: string | null
}

function requireFunctions() {
  if (!firebaseServices) throw new Error('Firebase is not configured for this environment.')
  return firebaseServices.functions
}

export type ChatTurn = {
  role: 'user' | 'assistant'
  text: string
  timestamp: string
}

export type SavedConversation = {
  sessionId: string
  title: string
  messages: ChatTurn[]
  updatedAt: string
}

export function runVoiceTurn(input: {
  transcript?: string
  audioBase64?: string
  mimeType?: string
  locale?: string
  includeTts?: boolean
  history?: Array<{ role: 'user' | 'assistant'; text: string }>
}) {
  const callable = httpsCallable<typeof input, VoiceTurnResponse>(requireFunctions(), 'voiceTurn')
  return callable({ locale: 'en-IN', includeTts: true, ...input })
}

export function saveConversation(input: { sessionId: string; title: string; messages: ChatTurn[] }) {
  const callable = httpsCallable<typeof input, { status: string; sessionId: string; messageCount: number }>(requireFunctions(), 'saveConversation')
  return callable(input)
}

export function listConversations() {
  const callable = httpsCallable<Record<string, never>, { conversations: SavedConversation[] }>(requireFunctions(), 'listConversations')
  return callable({})
}

export function confirmVoiceAction(confirmationToken: string) {
  const callable = httpsCallable<{ confirmationToken: string; confirmed: true }, { status: string; action: string; recordId: string }>(requireFunctions(), 'confirmVoiceAction')
  return callable({ confirmationToken, confirmed: true })
}

export function confirmCheckin(confirmationToken: string, summary?: string) {
  const callable = httpsCallable<{ confirmationToken: string; confirmed: true; summary?: string }, { status: string; checkinId: string }>(requireFunctions(), 'confirmCheckin')
  return callable({ confirmationToken, confirmed: true, summary })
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
  mode: 'prescription' | 'food' | 'lab'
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

export function analyzeDocument(input: {
  mode: 'prescription' | 'food' | 'lab'
  images: Array<{ base64: string; mimeType: string }>
  productName?: string
  allergies?: string
  conditions?: string
  notes?: string
  locale?: string
}) {
  const callable = httpsCallable<typeof input, { status: string; result: DocumentAnalysisResult }>(requireFunctions(), 'analyzeDocument')
  return callable(input)
}

export type ScanHistoryEntry = {
  id: string
  mode: 'prescription' | 'food' | 'lab'
  tag: string
  verdict: string
  headline: string
  items: string[]
  spokenSummary: string
  locale: string
  createdAt: string
}

export function listScanHistory() {
  const callable = httpsCallable<Record<string, never>, { history: ScanHistoryEntry[] }>(requireFunctions(), 'listScanHistory')
  return callable({})
}

export function speakText(input: { text: string; locale: string }) {
  const callable = httpsCallable<typeof input, { audioBase64: string | null }>(requireFunctions(), 'speakText')
  return callable(input)
}

export function createReminderProposal(input: { title: string; localTime: string; timezone?: string; seniorId?: string; requestId?: string }) {
  const callable = httpsCallable<typeof input, { status: string; reminderId: string; requiresSeniorReview: boolean }>(requireFunctions(), 'createReminderProposal')
  return callable(input)
}

export function reviewReminder(reminderId: string, decision: 'approve' | 'reject') {
  const callable = httpsCallable<{ reminderId: string; decision: typeof decision }, { status: string; reminderId: string }>(requireFunctions(), 'reviewReminder')
  return callable({ reminderId, decision })
}

export function createGuardianSummary(guardianId: string) {
  const callable = httpsCallable<{ guardianId: string }, { status: string; summaryId: string; checkinCount: number }>(requireFunctions(), 'createGuardianSummary')
  return callable({ guardianId })
}

export type { ConsentScopes }
