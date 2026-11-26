export const REMINDER_CATEGORIES = [
  'hydration',
  'meals',
  'medication',
  'activity',
  'appointments',
  'sleep',
] as const

export type ReminderCategory = (typeof REMINDER_CATEGORIES)[number]
export type RecurrenceType = 'once' | 'daily' | 'weekly' | 'interval_hours'
export type UserReminderResponse = 'pending' | 'completed' | 'not_completed' | 'snoozed' | 'unanswered'
export type EscalationStatus = 'none' | 'alerted' | 'guardian_yes' | 'guardian_no'

export interface ReminderRecurrence {
  type: RecurrenceType
  intervalHours?: number
  daysOfWeek?: number[] // 0 (Sun) .. 6 (Sat)
  dateIso?: string // YYYY-MM-DD for 'once'
}

export interface CategoryPolicy {
  retryIntervalMinutes: number
  finalWindowMinutes: number
  defaultSnoozeMinutes: number
  escalateOnNotCompleted: boolean
  label: string
}

export const CATEGORY_POLICIES: Record<ReminderCategory, CategoryPolicy> = {
  hydration: {
    retryIntervalMinutes: 15,
    finalWindowMinutes: 15,
    defaultSnoozeMinutes: 15,
    escalateOnNotCompleted: false,
    label: 'hydration',
  },
  meals: {
    retryIntervalMinutes: 20,
    finalWindowMinutes: 20,
    defaultSnoozeMinutes: 20,
    escalateOnNotCompleted: false,
    label: 'meal',
  },
  medication: {
    retryIntervalMinutes: 15,
    finalWindowMinutes: 15,
    defaultSnoozeMinutes: 10,
    escalateOnNotCompleted: true,
    label: 'medication',
  },
  activity: {
    retryIntervalMinutes: 30,
    finalWindowMinutes: 30,
    defaultSnoozeMinutes: 30,
    escalateOnNotCompleted: false,
    label: 'activity',
  },
  appointments: {
    retryIntervalMinutes: 15,
    finalWindowMinutes: 15,
    defaultSnoozeMinutes: 15,
    escalateOnNotCompleted: true,
    label: 'appointment',
  },
  sleep: {
    retryIntervalMinutes: 20,
    finalWindowMinutes: 20,
    defaultSnoozeMinutes: 15,
    escalateOnNotCompleted: false,
    label: 'sleep',
  },
}

export interface ReminderDefinition {
  id: string
  elderlyUserId: string
  category: ReminderCategory
  title: string
  description: string
  scheduledTime: string // e.g. '08:00' or '8:00 AM'
  timezone: string // IANA e.g. 'Asia/Kolkata'
  recurrence: ReminderRecurrence
  active: boolean
  dosageConfirmed?: boolean // Medication safety: must be explicitly confirmed by senior/prescriber
  aiGenerated?: boolean // Medication safety: AI cannot activate or alter medication dosages
  nextOccurrenceAtMillis: number | null
  createdAtMillis: number
  updatedAtMillis: number
}

export interface ReminderOccurrence {
  occurrenceId: string
  reminderId: string
  elderlyUserId: string
  category: ReminderCategory
  title: string
  description: string
  scheduledForMillis: number
  timezone: string
  attempts: number
  attemptTimestamps: number[]
  nextAttemptAtMillis: number | null
  userResponse: UserReminderResponse
  completionTimestamp: number | null
  snoozeUntilMillis: number | null
  snoozeCount: number
  escalationStatus: EscalationStatus
  guardianResponse: 'yes' | 'no' | null
  guardianAlertActionId: string | null
  extraReminderScheduled: boolean
  createdAtMillis: number
  updatedAtMillis: number
}

export function isValidReminderCategory(value: unknown): value is ReminderCategory {
  return typeof value === 'string' && (REMINDER_CATEGORIES as readonly string[]).includes(value)
}

export function isValidTimeZone(tz: string): boolean {
  try {
    Intl.DateTimeFormat('en-US', { timeZone: tz }).format(new Date())
    return true
  } catch {
    return false
  }
}

export function parseTimeOfDay(raw: string): { hour: number; minute: number } | null {
  const match = raw.trim().match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i)
  if (!match) return null
  let hour = Number(match[1])
  const minute = Number(match[2])
  const ampm = match[3]?.toUpperCase()
  if (ampm) {
    if (hour < 1 || hour > 12) return null
    if (ampm === 'PM' && hour < 12) hour += 12
    if (ampm === 'AM' && hour === 12) hour = 0
  } else if (hour < 0 || hour > 23) {
    return null
  }
  if (minute < 0 || minute > 59) return null
  return { hour, minute }
}

/** Returns local calendar parts in the target IANA timezone. */
export function getZonedParts(utcMillis: number, timeZone: string): {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  weekday: number
} {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    weekday: 'short',
  })
  const parts = formatter.formatToParts(new Date(utcMillis))
  const map: Record<string, string> = {}
  for (const part of parts) {
    if (part.type !== 'literal') map[part.type] = part.value
  }
  const weekdays: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(map.hour) % 24,
    minute: Number(map.minute),
    weekday: weekdays[map.weekday] ?? 0,
  }
}

/** Converts a local wall-clock date/time in an IANA timezone to UTC epoch millis. */
export function zonedWallTimeToUtcMillis(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): number {
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, 0, 0)
  const observed = getZonedParts(utcGuess, timeZone)
  const observedAsUtc = Date.UTC(observed.year, observed.month - 1, observed.day, observed.hour, observed.minute, 0, 0)
  const offsetMillis = observedAsUtc - utcGuess
  const adjusted = utcGuess - offsetMillis
  // Second pass handles DST transition boundaries accurately.
  const secondObserved = getZonedParts(adjusted, timeZone)
  const secondAsUtc = Date.UTC(
    secondObserved.year,
    secondObserved.month - 1,
    secondObserved.day,
    secondObserved.hour,
    secondObserved.minute,
    0,
    0,
  )
  return adjusted - (secondAsUtc - utcGuess)
}

/** Computes the next UTC occurrence timestamp >= afterMillis for a reminder in its timezone. */
export function computeNextOccurrenceMillis(
  reminder: Pick<ReminderDefinition, 'scheduledTime' | 'timezone' | 'recurrence'>,
  afterMillis: number,
): number | null {
  const tz = isValidTimeZone(reminder.timezone) ? reminder.timezone : 'Asia/Kolkata'

  if (reminder.recurrence.type === 'interval_hours') {
    const hours = Math.max(1, Math.min(24, Number(reminder.recurrence.intervalHours ?? 2)))
    return afterMillis + hours * 60 * 60 * 1000
  }

  const parsed = parseTimeOfDay(reminder.scheduledTime) ?? { hour: 9, minute: 0 }

  if (reminder.recurrence.type === 'once') {
    if (reminder.recurrence.dateIso && /^\d{4}-\d{2}-\d{2}$/.test(reminder.recurrence.dateIso)) {
      const [y, m, d] = reminder.recurrence.dateIso.split('-').map(Number)
      const candidate = zonedWallTimeToUtcMillis(y, m, d, parsed.hour, parsed.minute, tz)
      return candidate >= afterMillis ? candidate : null
    }
    const nowParts = getZonedParts(afterMillis, tz)
    let candidate = zonedWallTimeToUtcMillis(nowParts.year, nowParts.month, nowParts.day, parsed.hour, parsed.minute, tz)
    if (candidate < afterMillis) {
      const nextDay = new Date(Date.UTC(nowParts.year, nowParts.month - 1, nowParts.day + 1))
      candidate = zonedWallTimeToUtcMillis(
        nextDay.getUTCFullYear(),
        nextDay.getUTCMonth() + 1,
        nextDay.getUTCDate(),
        parsed.hour,
        parsed.minute,
        tz,
      )
    }
    return candidate
  }

  const allowedDays =
    reminder.recurrence.type === 'weekly' && reminder.recurrence.daysOfWeek?.length
      ? new Set(reminder.recurrence.daysOfWeek)
      : null

  const baseParts = getZonedParts(afterMillis, tz)
  for (let offsetDays = 0; offsetDays <= 14; offsetDays++) {
    const probe = new Date(Date.UTC(baseParts.year, baseParts.month - 1, baseParts.day + offsetDays))
    const candidate = zonedWallTimeToUtcMillis(
      probe.getUTCFullYear(),
      probe.getUTCMonth() + 1,
      probe.getUTCDate(),
      parsed.hour,
      parsed.minute,
      tz,
    )
    if (candidate < afterMillis) continue
    if (allowedDays) {
      const candidateParts = getZonedParts(candidate, tz)
      if (!allowedDays.has(candidateParts.weekday)) continue
    }
    return candidate
  }
  return null
}

/** Medication safety guard: AI cannot independently generate, alter, or activate medication dosages. */
export function validateMedicationSafety(input: {
  category: ReminderCategory
  aiGenerated?: boolean
  dosageConfirmed?: boolean
}): { allowed: boolean; reason?: string } {
  if (input.category !== 'medication') return { allowed: true }
  if (input.aiGenerated) {
    return { allowed: false, reason: 'AI cannot independently create or modify medication dosages.' }
  }
  if (!input.dosageConfirmed) {
    return { allowed: false, reason: 'Medication schedules require explicit confirmation before activation.' }
  }
  return { allowed: true }
}

export function buildGuardianReminderAlertText(seniorName: string, category: ReminderCategory, title: string): string {
  const safeName = seniorName.trim() || 'Your loved one'
  const policy = CATEGORY_POLICIES[category]
  const detail = title.trim() ? ` (${title.trim()})` : ''
  return [
    'SWAYAM REMINDER ALERT',
    '',
    `${safeName} has not responded to three ${policy.label} reminders${detail}.`,
    '',
    'Would you like Swayam to send another reminder?',
  ].join('\n')
}

export type OccurrenceTickOutcome =
  | { action: 'none' }
  | { action: 'dispatch_attempt'; attemptNumber: 1 | 2 | 3 | 4; occurrence: ReminderOccurrence }
  | { action: 'escalate_to_guardian'; occurrence: ReminderOccurrence; alertText: string }

/**
 * Pure state-machine evaluation for a single reminder occurrence (3-attempt rule + snooze).
 * Does not send all three attempts immediately: enforces configured category intervals.
 */
export function evaluateOccurrenceTick(
  occurrence: ReminderOccurrence,
  nowMillis: number,
  seniorName: string,
  policies: Record<ReminderCategory, CategoryPolicy> = CATEGORY_POLICIES,
): OccurrenceTickOutcome {
  if (occurrence.userResponse === 'completed' || occurrence.userResponse === 'not_completed' || occurrence.userResponse === 'unanswered') {
    return { action: 'none' }
  }

  const policy = policies[occurrence.category]
  const retryMs = policy.retryIntervalMinutes * 60 * 1000
  const finalWindowMs = policy.finalWindowMinutes * 60 * 1000

  if (occurrence.userResponse === 'snoozed') {
    if (occurrence.snoozeUntilMillis !== null && nowMillis < occurrence.snoozeUntilMillis) {
      return { action: 'none' }
    }
    // Snooze window elapsed: resume at next attempt (capped at 3) without duplicating.
    const nextAttempt = Math.min(3, Math.max(1, occurrence.attempts + 1)) as 1 | 2 | 3
    const updated: ReminderOccurrence = {
      ...occurrence,
      userResponse: 'pending',
      snoozeUntilMillis: null,
      attempts: nextAttempt,
      attemptTimestamps: [...occurrence.attemptTimestamps, nowMillis],
      nextAttemptAtMillis: nowMillis + (nextAttempt === 3 ? finalWindowMs : retryMs),
      updatedAtMillis: nowMillis,
    }
    return { action: 'dispatch_attempt', attemptNumber: nextAttempt, occurrence: updated }
  }

  // userResponse === 'pending'
  if (occurrence.attempts === 0) {
    if (nowMillis < occurrence.scheduledForMillis) return { action: 'none' }
    const updated: ReminderOccurrence = {
      ...occurrence,
      attempts: 1,
      attemptTimestamps: [...occurrence.attemptTimestamps, nowMillis],
      nextAttemptAtMillis: nowMillis + retryMs,
      updatedAtMillis: nowMillis,
    }
    return { action: 'dispatch_attempt', attemptNumber: 1, occurrence: updated }
  }

  if (occurrence.attempts === 1 || occurrence.attempts === 2) {
    if (occurrence.nextAttemptAtMillis === null || nowMillis < occurrence.nextAttemptAtMillis) {
      return { action: 'none' }
    }
    const nextAttempt = (occurrence.attempts + 1) as 2 | 3
    const updated: ReminderOccurrence = {
      ...occurrence,
      attempts: nextAttempt,
      attemptTimestamps: [...occurrence.attemptTimestamps, nowMillis],
      nextAttemptAtMillis: nowMillis + (nextAttempt === 3 ? finalWindowMs : retryMs),
      updatedAtMillis: nowMillis,
    }
    return { action: 'dispatch_attempt', attemptNumber: nextAttempt, occurrence: updated }
  }

  // Guardian YES scheduled one additional reminder after 3 unanswered attempts.
  if (
    occurrence.attempts === 3 &&
    occurrence.escalationStatus === 'guardian_yes' &&
    occurrence.extraReminderScheduled &&
    occurrence.nextAttemptAtMillis !== null &&
    nowMillis >= occurrence.nextAttemptAtMillis
  ) {
    const updated: ReminderOccurrence = {
      ...occurrence,
      attempts: 4,
      attemptTimestamps: [...occurrence.attemptTimestamps, nowMillis],
      nextAttemptAtMillis: null,
      extraReminderScheduled: false,
      updatedAtMillis: nowMillis,
    }
    return { action: 'dispatch_attempt', attemptNumber: 4, occurrence: updated }
  }

  // attempts >= 3: wait for the final response window before escalating to guardian.
  if (
    occurrence.attempts >= 3 &&
    occurrence.escalationStatus === 'none' &&
    occurrence.nextAttemptAtMillis !== null &&
    nowMillis >= occurrence.nextAttemptAtMillis
  ) {
    const updated: ReminderOccurrence = {
      ...occurrence,
      userResponse: 'unanswered',
      escalationStatus: 'alerted',
      nextAttemptAtMillis: null,
      updatedAtMillis: nowMillis,
    }
    return {
      action: 'escalate_to_guardian',
      occurrence: updated,
      alertText: buildGuardianReminderAlertText(seniorName, occurrence.category, occurrence.title),
    }
  }

  return { action: 'none' }
}

export function applyUserResponseToOccurrence(
  occurrence: ReminderOccurrence,
  response: 'completed' | 'not_completed' | 'snoozed',
  nowMillis: number,
  snoozeMinutes?: number,
): { occurrence: ReminderOccurrence; shouldNotifyGuardianConcern: boolean } {
  const policy = CATEGORY_POLICIES[occurrence.category]
  if (response === 'completed') {
    return {
      occurrence: {
        ...occurrence,
        userResponse: 'completed',
        completionTimestamp: nowMillis,
        snoozeUntilMillis: null,
        nextAttemptAtMillis: null,
        updatedAtMillis: nowMillis,
      },
      shouldNotifyGuardianConcern: false,
    }
  }

  if (response === 'not_completed') {
    return {
      occurrence: {
        ...occurrence,
        userResponse: 'not_completed',
        completionTimestamp: null,
        snoozeUntilMillis: null,
        nextAttemptAtMillis: null,
        updatedAtMillis: nowMillis,
      },
      shouldNotifyGuardianConcern: policy.escalateOnNotCompleted,
    }
  }

  // Snooze ('snoozed'): save snooze time, clear pending retry timer, prevent duplicates.
  const minutes = Math.max(1, Math.min(120, snoozeMinutes ?? policy.defaultSnoozeMinutes))
  return {
    occurrence: {
      ...occurrence,
      userResponse: 'snoozed',
      snoozeUntilMillis: nowMillis + minutes * 60 * 1000,
      snoozeCount: occurrence.snoozeCount + 1,
      nextAttemptAtMillis: null,
      updatedAtMillis: nowMillis,
    },
    shouldNotifyGuardianConcern: false,
  }
}

export function applyGuardianEscalationDecision(
  occurrence: ReminderOccurrence,
  decision: 'yes' | 'no',
  nowMillis: number,
): ReminderOccurrence {
  if (decision === 'yes') {
    // Schedule one additional reminder; NEVER falsely mark the original reminder completed.
    return {
      ...occurrence,
      escalationStatus: 'guardian_yes',
      guardianResponse: 'yes',
      extraReminderScheduled: true,
      userResponse: 'pending',
      snoozeUntilMillis: null,
      nextAttemptAtMillis: nowMillis,
      updatedAtMillis: nowMillis,
    }
  }
  // NO: keep unanswered status, do NOT schedule another reminder, never mark completed.
  return {
    ...occurrence,
    escalationStatus: 'guardian_no',
    guardianResponse: 'no',
    extraReminderScheduled: false,
    userResponse: 'unanswered',
    nextAttemptAtMillis: null,
    updatedAtMillis: nowMillis,
  }
}
