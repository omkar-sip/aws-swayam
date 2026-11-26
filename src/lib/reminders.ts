import { httpsCallable } from 'firebase/functions'
import { firebaseServices } from './firebaseClient'

export const REMINDER_CATEGORIES = [
  'hydration',
  'meals',
  'medication',
  'activity',
  'appointments',
  'sleep',
] as const

export type ReminderCategory = (typeof REMINDER_CATEGORIES)[number]
export type ReminderResponseChoice = 'completed' | 'not_completed' | 'snoozed'

export const REMINDER_CATEGORY_LABELS: Record<ReminderCategory | 'other', string> = {
  hydration: 'Hydration',
  meals: 'Meals',
  medication: 'Medication',
  activity: 'Activity',
  appointments: 'Appointments & Events',
  sleep: 'Sleep',
  other: 'Other',
}

export async function saveReminderToBackend(input: {
  id?: string
  category: ReminderCategory
  title: string
  description?: string
  scheduledTime: string
  timezone?: string
  recurrence?: { type: 'once' | 'daily' | 'weekly' | 'interval_hours'; intervalHours?: number }
  active: boolean
  dosageConfirmed?: boolean
}): Promise<{ reminderId: string; nextOccurrenceAtMillis: number | null } | null> {
  if (!firebaseServices) return null
  const callable = httpsCallable<typeof input, { reminderId: string; nextOccurrenceAtMillis: number | null }>(
    firebaseServices.functions,
    'saveReminder',
  )
  const response = await callable({
    ...input,
    timezone: input.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
  })
  return response.data
}

export async function respondToReminderOnBackend(input: {
  reminderId: string
  occurrenceId?: string
  title?: string
  response: ReminderResponseChoice
  snoozeMinutes?: number
}): Promise<{ occurrenceId: string; userResponse: string; snoozeUntilMillis: number | null } | null> {
  if (!firebaseServices) return null
  const callable = httpsCallable<
    typeof input,
    { occurrenceId: string; userResponse: string; snoozeUntilMillis: number | null }
  >(firebaseServices.functions, 'respondToReminderOccurrence')
  const response = await callable(input)
  return response.data
}

export async function listSeniorRemindersAndOccurrences(): Promise<{
  reminders: Array<Record<string, unknown>>
  occurrences: Array<Record<string, unknown>>
} | null> {
  if (!firebaseServices) return null
  const callable = httpsCallable<
    Record<string, never>,
    { reminders: Array<Record<string, unknown>>; occurrences: Array<Record<string, unknown>> }
  >(firebaseServices.functions, 'listSeniorRemindersAndOccurrences')
  const response = await callable({})
  return response.data
}
