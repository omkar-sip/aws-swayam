import { httpsCallable } from 'firebase/functions'
import { firebaseServices } from './firebaseClient'
import type { ReminderCategory } from './reminders'

export type GuardianReminderRecurrence = {
  type: 'once' | 'daily' | 'weekly' | 'interval_hours'
  intervalHours?: number
  daysOfWeek?: number[]
  dateIso?: string
}

export type GuardianReminderRecord = {
  id: string
  seniorId: string
  category: ReminderCategory
  title: string
  description?: string
  scheduledTime: string
  timezone: string
  recurrence: GuardianReminderRecurrence
  active: boolean
  status: string
  dosageConfirmed?: boolean
  pendingChange?: { operation: string } | null
  nextOccurrenceAtMillis: number | null
  updatedAtMillis?: number
}

export type GuardianOccurrenceRecord = {
  occurrenceId: string
  reminderId: string
  category: ReminderCategory
  title: string
  scheduledForMillis: number
  userResponse: string
  completionTimestamp: number | null
  escalationStatus: string
  guardianResponse: 'yes' | 'no' | null
  attempts: number
}

export type AuthorizedSeniorBundle = {
  seniorId: string
  seniorName: string
  reminders: GuardianReminderRecord[]
  occurrences: GuardianOccurrenceRecord[]
}

function requireFunctions() {
  if (!firebaseServices) {
    throw new Error('Firebase is not configured for this environment.')
  }
  return firebaseServices.functions
}

export async function listGuardianSeniorsAndReminders(): Promise<{
  requiresGuardianRole: boolean
  seniors: AuthorizedSeniorBundle[]
}> {
  const callable = httpsCallable<
    Record<string, never>,
    { requiresGuardianRole: boolean; seniors: AuthorizedSeniorBundle[] }
  >(requireFunctions(), 'listGuardianSeniorsAndReminders')
  const response = await callable({})
  return response.data
}

export async function guardianCreateReminder(input: {
  seniorId: string
  category: ReminderCategory
  title: string
  description?: string
  scheduledTime: string
  timezone?: string
  recurrence: GuardianReminderRecurrence
  dosageConfirmed?: boolean
  requireTelegramConfirmation?: boolean
}) {
  const callable = httpsCallable<
    typeof input,
    { reminderId: string; status: string; telegramActionId: string | null; nextOccurrenceAtMillis: number | null }
  >(requireFunctions(), 'guardianCreateReminder')
  const response = await callable({
    ...input,
    timezone: input.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
  })
  return response.data
}

export async function guardianEditReminder(input: {
  seniorId: string
  reminderId: string
  category: ReminderCategory
  title: string
  description?: string
  scheduledTime: string
  timezone?: string
  recurrence: GuardianReminderRecurrence
  dosageConfirmed?: boolean
  requireTelegramConfirmation?: boolean
}) {
  const callable = httpsCallable<
    typeof input,
    { reminderId: string; status: string; telegramActionId?: string | null; nextOccurrenceAtMillis?: number | null }
  >(requireFunctions(), 'guardianEditReminder')
  const response = await callable({
    ...input,
    timezone: input.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
  })
  return response.data
}

export async function guardianDeleteReminder(input: {
  seniorId: string
  reminderId: string
  requireTelegramConfirmation?: boolean
}) {
  const callable = httpsCallable<
    typeof input,
    { reminderId: string; status: string; telegramActionId?: string | null }
  >(requireFunctions(), 'guardianDeleteReminder')
  const response = await callable(input)
  return response.data
}

export async function sendGuardianUpcomingSummaryToTelegram(seniorId: string) {
  const callable = httpsCallable<{ seniorId: string }, { sent: boolean; count: number }>(
    requireFunctions(),
    'sendGuardianUpcomingSummaryToTelegram',
  )
  const response = await callable({ seniorId })
  return response.data
}
