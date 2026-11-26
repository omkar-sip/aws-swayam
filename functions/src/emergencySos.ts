export type EmergencyEventStatus = 'active' | 'acknowledged_responding' | 'resolved'

export interface EmergencyGuardianResponse {
  guardianUid: string
  decision: 'yes' | 'no'
  acknowledgedAtMillis: number
}

export interface EmergencyDeliveryRecord {
  guardianUid: string
  channel: 'telegram' | 'fallback_queue'
  status: 'sent' | 'not_linked' | 'failed' | 'queued'
  attemptAtMillis: number
  isBackup: boolean
}

export interface EmergencyEventRecord {
  schemaVersion: 1
  eventId: string
  seniorId: string
  seniorName: string
  status: EmergencyEventStatus
  createdAtMillis: number
  eventTimeLabel: string
  note: string
  localEmergencyGuidance: string
  notifiedGuardians: string[]
  backupGuardians: string[]
  backupEscalated: boolean
  responses: EmergencyGuardianResponse[]
  resolvedAtMillis?: number | null
  resolvedBy?: string | null
  updatedAtMillis: number
}

export const LOCAL_EMERGENCY_GUIDANCE =
  'If this is a life-threatening emergency, call local emergency services immediately (112 or 108 for ambulance in India).'

export function formatEmergencyTime(utcMillis: number, timezone = 'Asia/Kolkata'): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: timezone,
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(utcMillis))
  } catch {
    return new Date(utcMillis).toISOString()
  }
}

export function buildSosTelegramMessage(seniorName: string, eventTimeLabel: string): string {
  const safeName = seniorName.trim() || 'Your loved one'
  return [
    'SWAYAM — URGENT ASSISTANCE REQUEST',
    '',
    `${safeName} has requested immediate assistance.`,
    '',
    `Time: ${eventTimeLabel}`,
    '',
    'Can you respond to this request?',
  ].join('\n')
}

/**
 * Pure state transition for guardian YES/NO responses to an Emergency SOS.
 * - YES: records that guardian can respond + timestamp; NEVER marks elder safe or closes emergency.
 * - NO: records guardian cannot respond, keeps emergency active, and triggers backup-guardian escalation.
 */
export function applySosGuardianDecision(
  event: EmergencyEventRecord,
  guardianUid: string,
  decision: 'yes' | 'no',
  nowMillis: number,
): { event: EmergencyEventRecord; shouldEscalateBackup: boolean } {
  const existingIdx = event.responses.findIndex((r) => r.guardianUid === guardianUid)
  const nextResponses = [...event.responses]
  const entry: EmergencyGuardianResponse = { guardianUid, decision, acknowledgedAtMillis: nowMillis }
  if (existingIdx >= 0) {
    nextResponses[existingIdx] = entry
  } else {
    nextResponses.push(entry)
  }

  if (decision === 'yes') {
    return {
      event: {
        ...event,
        status: event.status === 'resolved' ? 'resolved' : 'acknowledged_responding',
        responses: nextResponses,
        updatedAtMillis: nowMillis,
      },
      shouldEscalateBackup: false,
    }
  }

  // NO: never dismisses the emergency; keeps it active and triggers backup escalation.
  const shouldEscalateBackup = !event.backupEscalated && event.backupGuardians.length > 0
  return {
    event: {
      ...event,
      status: event.status === 'resolved' ? 'resolved' : event.status === 'acknowledged_responding' ? 'acknowledged_responding' : 'active',
      backupEscalated: event.backupEscalated || shouldEscalateBackup,
      responses: nextResponses,
      updatedAtMillis: nowMillis,
    },
    shouldEscalateBackup,
  }
}
