import { httpsCallable } from 'firebase/functions'
import { firebaseServices } from './firebaseClient'

export const LOCAL_EMERGENCY_GUIDANCE =
  'If this is a life-threatening emergency, call local emergency services immediately (112 or 108 for ambulance in India).'

export type EmergencyGuardianResponse = {
  guardianUid: string
  decision: 'yes' | 'no'
  acknowledgedAtMillis: number
}

export type EmergencyEventRecord = {
  eventId: string
  seniorId: string
  seniorName: string
  status: 'active' | 'acknowledged_responding' | 'resolved'
  createdAtMillis: number
  eventTimeLabel: string
  note: string
  localEmergencyGuidance: string
  backupEscalated: boolean
  responses: EmergencyGuardianResponse[]
}

function requireFunctions() {
  if (!firebaseServices) throw new Error('Firebase is not configured for this environment.')
  return firebaseServices.functions
}

export async function triggerEmergencySos(note = '') {
  const callable = httpsCallable<
    { note: string; timezone: string },
    {
      eventId: string
      status: string
      eventTimeLabel: string
      notifiedCount: number
      totalAuthorizedGuardians: number
      localEmergencyGuidance: string
    }
  >(requireFunctions(), 'triggerEmergencySos')
  const res = await callable({
    note,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
  })
  return res.data
}

export async function listGuardianEmergencyEvents() {
  const callable = httpsCallable<Record<string, never>, { events: EmergencyEventRecord[] }>(
    requireFunctions(),
    'listGuardianEmergencyEvents',
  )
  const res = await callable({})
  return res.data.events
}

export async function resolveEmergencySos(seniorId: string, eventId: string) {
  const callable = httpsCallable<{ seniorId: string; eventId: string }, { eventId: string; status: string }>(
    requireFunctions(),
    'resolveEmergencySos',
  )
  const res = await callable({ seniorId, eventId })
  return res.data
}
