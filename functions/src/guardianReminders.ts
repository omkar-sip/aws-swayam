import {
  computeNextOccurrenceMillis,
  isValidReminderCategory,
  isValidTimeZone,
  validateMedicationSafety,
  type ReminderCategory,
  type ReminderRecurrence,
} from './reminders.js'

export type GuardianReminderOperation = 'create' | 'edit' | 'delete'
export type GuardianReminderStatus = 'active' | 'paused' | 'pending_telegram_approval' | 'rejected' | 'deleted'

export interface PendingReminderChange {
  operation: GuardianReminderOperation
  title?: string
  description?: string
  category?: ReminderCategory
  scheduledTime?: string
  timezone?: string
  recurrence?: ReminderRecurrence
  dosageConfirmed?: boolean
  requestedBy: string
  requestedAtMillis: number
}

export interface GuardianManagedReminder {
  schemaVersion: number
  id: string
  elderlyUserId: string
  seniorId: string
  category: ReminderCategory
  title: string
  description: string
  scheduledTime: string
  localTime: string
  timezone: string
  recurrence: ReminderRecurrence
  active: boolean
  status: GuardianReminderStatus
  dosageConfirmed: boolean
  aiGenerated: boolean
  pendingChange?: PendingReminderChange | null
  nextOccurrenceAtMillis: number | null
  createdAtMillis: number
  updatedAtMillis: number
}

export function formatRecurrenceLabel(recurrence: ReminderRecurrence): string {
  if (recurrence.type === 'once') {
    return recurrence.dateIso ? `Once (${recurrence.dateIso})` : 'Once'
  }
  if (recurrence.type === 'interval_hours') {
    const hrs = recurrence.intervalHours ?? 2
    return `Every ${hrs} hour${hrs === 1 ? '' : 's'}`
  }
  if (recurrence.type === 'weekly') {
    const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
    const days = (recurrence.daysOfWeek ?? []).map((d) => names[d] ?? '').filter(Boolean)
    return days.length ? `Weekly (${days.join(', ')})` : 'Weekly'
  }
  return 'Daily'
}

export function buildGuardianConfirmationText(input: {
  operation: GuardianReminderOperation
  seniorName: string
  category: ReminderCategory
  title: string
  scheduledTime: string
  recurrence: ReminderRecurrence
}): string {
  const safeName = input.seniorName.trim() || 'your loved one'
  const freq = formatRecurrenceLabel(input.recurrence)
  if (input.operation === 'create') {
    return [
      'SWAYAM REMINDER UPDATE',
      '',
      `A new ${input.category} reminder has been prepared for ${safeName}.`,
      '',
      `Title: ${input.title}`,
      `Time: ${input.scheduledTime}`,
      `Frequency: ${freq}`,
      '',
      'Approve this reminder?',
    ].join('\n')
  }
  if (input.operation === 'edit') {
    return [
      'SWAYAM REMINDER UPDATE',
      '',
      `An edit to a ${input.category} reminder has been prepared for ${safeName}.`,
      '',
      `Title: ${input.title}`,
      `Time: ${input.scheduledTime}`,
      `Frequency: ${freq}`,
      '',
      'Approve these changes?',
    ].join('\n')
  }
  return [
    'SWAYAM REMINDER UPDATE',
    '',
    `A request was made to delete the ${input.category} reminder "${input.title}" for ${safeName}.`,
    '',
    'Confirm deletion? (Historical records will be preserved.)',
  ].join('\n')
}

export function validateGuardianReminderInput(raw: Record<string, unknown>): {
  ok: true
  category: ReminderCategory
  title: string
  description: string
  scheduledTime: string
  timezone: string
  recurrence: ReminderRecurrence
  dosageConfirmed: boolean
} | { ok: false; error: string } {
  if (!isValidReminderCategory(raw.category)) {
    return { ok: false, error: 'Choose one of the 6 supported reminder categories.' }
  }
  const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 160) : ''
  if (!title) return { ok: false, error: 'Reminder title is required.' }
  const description = typeof raw.description === 'string' ? raw.description.trim().slice(0, 400) : ''
  const scheduledTime = typeof raw.scheduledTime === 'string' && raw.scheduledTime.trim()
    ? raw.scheduledTime.trim().slice(0, 40)
    : '09:00'
  const rawTz = typeof raw.timezone === 'string' ? raw.timezone.trim() : 'Asia/Kolkata'
  const timezone = isValidTimeZone(rawTz) ? rawTz : 'Asia/Kolkata'
  const dosageConfirmed = raw.dosageConfirmed === true
  const aiGenerated = raw.aiGenerated === true

  const medSafety = validateMedicationSafety({ category: raw.category, aiGenerated, dosageConfirmed })
  if (!medSafety.allowed) {
    return { ok: false, error: medSafety.reason ?? 'Medication confirmation is required.' }
  }

  const rawRec = (raw.recurrence && typeof raw.recurrence === 'object' ? raw.recurrence : { type: 'daily' }) as Record<string, unknown>
  const type =
    rawRec.type === 'once' || rawRec.type === 'daily' || rawRec.type === 'weekly' || rawRec.type === 'interval_hours'
      ? rawRec.type
      : 'daily'
  const recurrence: ReminderRecurrence = {
    type,
    ...(typeof rawRec.intervalHours === 'number' ? { intervalHours: Math.max(1, Math.min(24, rawRec.intervalHours)) } : {}),
    ...(Array.isArray(rawRec.daysOfWeek)
      ? { daysOfWeek: rawRec.daysOfWeek.filter((d): d is number => typeof d === 'number' && Number.isInteger(d) && d >= 0 && d <= 6) }
      : {}),
    ...(typeof rawRec.dateIso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawRec.dateIso) ? { dateIso: rawRec.dateIso } : {}),
  }

  return { ok: true, category: raw.category, title, description, scheduledTime, timezone, recurrence, dosageConfirmed }
}

/**
 * Pure state transition for Telegram YES/NO confirmation of a guardian reminder action
 * (create, edit, or delete). Never activates before YES; NO leaves existing reminder intact.
 */
export function applyGuardianReminderTelegramDecision(
  reminder: GuardianManagedReminder,
  operation: GuardianReminderOperation,
  decision: 'yes' | 'no',
  nowMillis: number,
): GuardianManagedReminder {
  if (operation === 'create') {
    if (decision === 'yes') {
      const nextMillis = computeNextOccurrenceMillis(
        { scheduledTime: reminder.scheduledTime, timezone: reminder.timezone, recurrence: reminder.recurrence },
        nowMillis,
      )
      return {
        ...reminder,
        active: true,
        status: 'active',
        pendingChange: null,
        nextOccurrenceAtMillis: nextMillis,
        updatedAtMillis: nowMillis,
      }
    }
    return {
      ...reminder,
      active: false,
      status: 'rejected',
      pendingChange: null,
      nextOccurrenceAtMillis: null,
      updatedAtMillis: nowMillis,
    }
  }

  if (operation === 'edit') {
    const pending = reminder.pendingChange
    if (decision === 'yes' && pending) {
      const category = pending.category ?? reminder.category
      const scheduledTime = pending.scheduledTime ?? reminder.scheduledTime
      const timezone = pending.timezone ?? reminder.timezone
      const recurrence = pending.recurrence ?? reminder.recurrence
      const nextMillis = reminder.active
        ? computeNextOccurrenceMillis({ scheduledTime, timezone, recurrence }, nowMillis)
        : null
      return {
        ...reminder,
        category,
        title: pending.title ?? reminder.title,
        description: pending.description ?? reminder.description,
        scheduledTime,
        localTime: scheduledTime,
        timezone,
        recurrence,
        dosageConfirmed: pending.dosageConfirmed ?? reminder.dosageConfirmed,
        pendingChange: null,
        nextOccurrenceAtMillis: nextMillis,
        updatedAtMillis: nowMillis,
      }
    }
    // NO: discard pending edit, keep original reminder unchanged.
    return {
      ...reminder,
      pendingChange: null,
      updatedAtMillis: nowMillis,
    }
  }

  // operation === 'delete'
  if (decision === 'yes') {
    return {
      ...reminder,
      active: false,
      status: 'deleted',
      pendingChange: null,
      nextOccurrenceAtMillis: null,
      updatedAtMillis: nowMillis,
    }
  }
  // NO: keep reminder unchanged.
  return {
    ...reminder,
    pendingChange: null,
    updatedAtMillis: nowMillis,
  }
}

export function buildUpcomingSummaryText(
  seniorName: string,
  reminders: Array<Pick<GuardianManagedReminder, 'title' | 'category' | 'scheduledTime' | 'recurrence' | 'active'>>,
  dashboardUrl: string,
): string {
  const active = reminders.filter((r) => r.active)
  if (active.length === 0) {
    return `SWAYAM UPCOMING REMINDERS\n\nNo active reminders scheduled for ${seniorName}.\n\nManage reminders: ${dashboardUrl}`
  }
  const lines = active.slice(0, 8).map(
    (r, idx) => `${idx + 1}. [${r.category}] ${r.title} — ${r.scheduledTime} (${formatRecurrenceLabel(r.recurrence)})`,
  )
  return [
    `SWAYAM UPCOMING REMINDERS — ${seniorName}`,
    '',
    ...lines,
    '',
    `Manage reminders in Swayam: ${dashboardUrl}`,
  ].join('\n')
}
