import { httpsCallable } from 'firebase/functions'
import { firebaseServices } from './firebaseClient'
import type { ConsentScopes } from './roleRequests'

export type VoiceTurnResponse = {
  provider: string
  locale: string
  transcript: string
  candidate: { intent: string; confidence: number; entities: Record<string, string> }
  requiresConfirmation: boolean
  confirmationToken: string | null
  responseText: string
}

function requireFunctions() {
  if (!firebaseServices) throw new Error('Firebase is not configured for this environment.')
  return firebaseServices.functions
}

export function runVoiceTurn(transcript: string, locale = 'en-IN') {
  const callable = httpsCallable<{ transcript: string; locale: string }, VoiceTurnResponse>(requireFunctions(), 'voiceTurn')
  return callable({ transcript, locale })
}

export function confirmCheckin(confirmationToken: string, summary?: string) {
  const callable = httpsCallable<{ confirmationToken: string; confirmed: true; summary?: string }, { status: string; checkinId: string }>(requireFunctions(), 'confirmCheckin')
  return callable({ confirmationToken, confirmed: true, summary })
}

export function analyzeDocument(mode: 'prescription' | 'food' | 'lab') {
  const callable = httpsCallable<{ mode: typeof mode }, { status: string; result: unknown }>(requireFunctions(), 'analyzeDocument')
  return callable({ mode })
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
