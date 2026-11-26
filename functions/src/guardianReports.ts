import { getZonedParts, isValidTimeZone, parseTimeOfDay, REMINDER_CATEGORIES, zonedWallTimeToUtcMillis, type ReminderCategory, type ReminderOccurrence } from './reminders.js'

export type WellbeingStatus = 'Good' | 'Okay' | 'Not Feeling Well' | 'Needs Assistance' | 'No Check-in'

export interface CheckinRecord {
  createdAtMillis: number
  mood?: string
  wellbeing?: string
  note?: string
}

export interface DailySnapshotReport {
  seniorId: string
  seniorName: string
  reportDate: string
  timezone: string
  totalScheduled: number
  completed: number
  notCompleted: number
  unanswered: number
  pending: number
  acknowledgedAlerts: number
  checkinStatus: 'Completed' | 'No Check-in'
  reportedWellbeing: WellbeingStatus
  missedItems: Array<{
    occurrenceId: string
    reminderId: string
    category: ReminderCategory
    title: string
    scheduledForMillis: number
    userResponse: string
  }>
  actionableUnanswered: {
    occurrenceId: string
    reminderId: string
    category: ReminderCategory
    title: string
  } | null
}

export interface CategoryBreakdownEntry {
  scheduled: number
  completed: number
  notCompleted: number
  unanswered: number
  pending: number
}

export interface WeeklyGuardianReport {
  seniorId: string
  seniorName: string
  startDate: string
  endDate: string
  timezone: string
  totalScheduled: number
  totalCompleted: number
  completionPercentage: number
  categoryBreakdown: Record<ReminderCategory, CategoryBreakdownEntry>
  missedAndUnanswered: Array<{
    occurrenceId: string
    reminderId: string
    category: ReminderCategory
    title: string
    scheduledForMillis: number
    userResponse: string
  }>
  dailyCheckinHistory: Array<{
    date: string
    checkinStatus: 'Completed' | 'No Check-in'
    wellbeing: WellbeingStatus
  }>
  guardianAttentionAlerts: number
  alertAcknowledgments: number
  wellbeingTrends: Record<WellbeingStatus, number>
}

export interface GuardianReportPreferences {
  schemaVersion: 1
  guardianUid: string
  seniorId: string
  dailyEnabled: boolean
  dailyTime: string // HH:mm
  weeklyEnabled: boolean
  weeklyDayOfWeek: number // 0 (Sun) .. 6 (Sat)
  weeklyTime: string // HH:mm
  timezone: string
  lastDailySentDate?: string
  lastWeeklySentWeekKey?: string
  lastDailyStatus?: string
  lastWeeklyStatus?: string
  updatedAtMillis: number
}

export function formatZonedDateIso(utcMillis: number, timezone: string): string {
  const tz = isValidTimeZone(timezone) ? timezone : 'Asia/Kolkata'
  const p = getZonedParts(utcMillis, tz)
  return `${String(p.year).padStart(4, '0')}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`
}

export function getZonedDayWindow(dateIso: string, timezone: string): { startMillis: number; endMillis: number } {
  const tz = isValidTimeZone(timezone) ? timezone : 'Asia/Kolkata'
  const [year, month, day] = dateIso.split('-').map(Number)
  const startMillis = zonedWallTimeToUtcMillis(year, month, day, 0, 0, tz)
  const nextDay = new Date(Date.UTC(year, month - 1, day + 1))
  const endMillis = zonedWallTimeToUtcMillis(
    nextDay.getUTCFullYear(),
    nextDay.getUTCMonth() + 1,
    nextDay.getUTCDate(),
    0,
    0,
    tz,
  )
  return { startMillis, endMillis }
}

/** Maps actual daily check-in responses to supported well-being statuses. Never infers health from reminders. */
export function normalizeWellbeingStatus(checkins: CheckinRecord[]): {
  checkinStatus: 'Completed' | 'No Check-in'
  reportedWellbeing: WellbeingStatus
} {
  if (checkins.length === 0) {
    return { checkinStatus: 'No Check-in', reportedWellbeing: 'No Check-in' }
  }
  const latest = [...checkins].sort((a, b) => b.createdAtMillis - a.createdAtMillis)[0]
  const raw = `${latest.wellbeing ?? ''} ${latest.mood ?? ''} ${latest.note ?? ''}`.toLowerCase()
  if (raw.includes('assist') || raw.includes('help') || raw.includes('urgent') || raw.includes('fall')) {
    return { checkinStatus: 'Completed', reportedWellbeing: 'Needs Assistance' }
  }
  if (raw.includes('not feeling well') || raw.includes('unwell') || raw.includes('sick') || raw.includes('pain') || raw.includes('bad') || raw.includes('tired')) {
    return { checkinStatus: 'Completed', reportedWellbeing: 'Not Feeling Well' }
  }
  if (raw.includes('okay') || raw.includes('ok') || raw.includes('fine') || raw.includes('average')) {
    return { checkinStatus: 'Completed', reportedWellbeing: 'Okay' }
  }
  if (raw.includes('good') || raw.includes('happy') || raw.includes('great') || raw.includes('well')) {
    return { checkinStatus: 'Completed', reportedWellbeing: 'Good' }
  }
  return { checkinStatus: 'Completed', reportedWellbeing: 'Okay' }
}

export function buildDailySnapshotReport(input: {
  seniorId: string
  seniorName: string
  reportDate: string
  timezone: string
  occurrences: ReminderOccurrence[]
  checkins: CheckinRecord[]
}): DailySnapshotReport {
  const tz = isValidTimeZone(input.timezone) ? input.timezone : 'Asia/Kolkata'
  const { startMillis, endMillis } = getZonedDayWindow(input.reportDate, tz)
  const dayOccurrences = input.occurrences.filter(
    (o) => o.scheduledForMillis >= startMillis && o.scheduledForMillis < endMillis,
  )
  const dayCheckins = input.checkins.filter(
    (c) => c.createdAtMillis >= startMillis && c.createdAtMillis < endMillis,
  )

  let completed = 0
  let notCompleted = 0
  let unanswered = 0
  let pending = 0
  let acknowledgedAlerts = 0
  const missedItems: DailySnapshotReport['missedItems'] = []
  let actionableUnanswered: DailySnapshotReport['actionableUnanswered'] = null

  for (const occ of dayOccurrences) {
    // Guardian acknowledging an alert NEVER counts as elderly-user completion.
    if (occ.userResponse === 'completed') {
      completed++
    } else if (occ.userResponse === 'not_completed') {
      notCompleted++
      missedItems.push({
        occurrenceId: occ.occurrenceId,
        reminderId: occ.reminderId,
        category: occ.category,
        title: occ.title,
        scheduledForMillis: occ.scheduledForMillis,
        userResponse: occ.userResponse,
      })
    } else if (occ.userResponse === 'unanswered') {
      unanswered++
      missedItems.push({
        occurrenceId: occ.occurrenceId,
        reminderId: occ.reminderId,
        category: occ.category,
        title: occ.title,
        scheduledForMillis: occ.scheduledForMillis,
        userResponse: occ.userResponse,
      })
      if (!actionableUnanswered && occ.guardianResponse === null) {
        actionableUnanswered = {
          occurrenceId: occ.occurrenceId,
          reminderId: occ.reminderId,
          category: occ.category,
          title: occ.title,
        }
      }
    } else {
      pending++
    }

    if (occ.guardianResponse === 'yes' || occ.guardianResponse === 'no') {
      acknowledgedAlerts++
    }
  }

  const wellbeing = normalizeWellbeingStatus(dayCheckins)

  return {
    seniorId: input.seniorId,
    seniorName: input.seniorName.trim() || 'Elderly User',
    reportDate: input.reportDate,
    timezone: tz,
    totalScheduled: dayOccurrences.length,
    completed,
    notCompleted,
    unanswered,
    pending,
    acknowledgedAlerts,
    checkinStatus: wellbeing.checkinStatus,
    reportedWellbeing: wellbeing.reportedWellbeing,
    missedItems,
    actionableUnanswered,
  }
}

export function buildWeeklyGuardianReport(input: {
  seniorId: string
  seniorName: string
  endDate: string
  timezone: string
  occurrences: ReminderOccurrence[]
  checkins: CheckinRecord[]
}): WeeklyGuardianReport {
  const tz = isValidTimeZone(input.timezone) ? input.timezone : 'Asia/Kolkata'
  const [endY, endM, endD] = input.endDate.split('-').map(Number)
  const dayDates: string[] = []
  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date(Date.UTC(endY, endM - 1, endD - offset))
    dayDates.push(
      `${String(d.getUTCFullYear()).padStart(4, '0')}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`,
    )
  }
  const startDate = dayDates[0]
  const startWindow = getZonedDayWindow(startDate, tz)
  const endWindow = getZonedDayWindow(input.endDate, tz)

  const weekOccurrences = input.occurrences.filter(
    (o) => o.scheduledForMillis >= startWindow.startMillis && o.scheduledForMillis < endWindow.endMillis,
  )

  const categoryBreakdown = Object.fromEntries(
    REMINDER_CATEGORIES.map((cat) => [cat, { scheduled: 0, completed: 0, notCompleted: 0, unanswered: 0, pending: 0 }]),
  ) as Record<ReminderCategory, CategoryBreakdownEntry>

  let totalCompleted = 0
  let guardianAttentionAlerts = 0
  let alertAcknowledgments = 0
  const missedAndUnanswered: WeeklyGuardianReport['missedAndUnanswered'] = []

  for (const occ of weekOccurrences) {
    const entry = categoryBreakdown[occ.category]
    if (entry) entry.scheduled++
    if (occ.userResponse === 'completed') {
      totalCompleted++
      if (entry) entry.completed++
    } else if (occ.userResponse === 'not_completed') {
      if (entry) entry.notCompleted++
      missedAndUnanswered.push({
        occurrenceId: occ.occurrenceId,
        reminderId: occ.reminderId,
        category: occ.category,
        title: occ.title,
        scheduledForMillis: occ.scheduledForMillis,
        userResponse: occ.userResponse,
      })
    } else if (occ.userResponse === 'unanswered') {
      if (entry) entry.unanswered++
      missedAndUnanswered.push({
        occurrenceId: occ.occurrenceId,
        reminderId: occ.reminderId,
        category: occ.category,
        title: occ.title,
        scheduledForMillis: occ.scheduledForMillis,
        userResponse: occ.userResponse,
      })
    } else {
      if (entry) entry.pending++
    }

    if (occ.escalationStatus !== 'none') guardianAttentionAlerts++
    if (occ.guardianResponse === 'yes' || occ.guardianResponse === 'no') alertAcknowledgments++
  }

  const wellbeingTrends: Record<WellbeingStatus, number> = {
    Good: 0,
    Okay: 0,
    'Not Feeling Well': 0,
    'Needs Assistance': 0,
    'No Check-in': 0,
  }

  const dailyCheckinHistory = dayDates.map((date) => {
    const w = getZonedDayWindow(date, tz)
    const dayCheckins = input.checkins.filter(
      (c) => c.createdAtMillis >= w.startMillis && c.createdAtMillis < w.endMillis,
    )
    const status = normalizeWellbeingStatus(dayCheckins)
    wellbeingTrends[status.reportedWellbeing]++
    return {
      date,
      checkinStatus: status.checkinStatus,
      wellbeing: status.reportedWellbeing,
    }
  })

  const totalScheduled = weekOccurrences.length
  const completionPercentage = totalScheduled > 0 ? Math.round((totalCompleted / totalScheduled) * 100) : 0

  return {
    seniorId: input.seniorId,
    seniorName: input.seniorName.trim() || 'Elderly User',
    startDate,
    endDate: input.endDate,
    timezone: tz,
    totalScheduled,
    totalCompleted,
    completionPercentage,
    categoryBreakdown,
    missedAndUnanswered,
    dailyCheckinHistory,
    guardianAttentionAlerts,
    alertAcknowledgments,
    wellbeingTrends,
  }
}

export function formatDailySnapshotTelegramText(report: DailySnapshotReport): string {
  return [
    'SWAYAM — DAILY SNAPSHOT',
    '',
    `${report.seniorName} (${report.reportDate})`,
    '',
    `Scheduled: ${report.totalScheduled}`,
    `Completed: ${report.completed}`,
    `Not Completed: ${report.notCompleted}`,
    `Unanswered: ${report.unanswered}`,
    `Pending: ${report.pending}`,
    `Acknowledged Alerts: ${report.acknowledgedAlerts}`,
    '',
    `Check-in: ${report.checkinStatus}`,
    `Reported Well-being: ${report.reportedWellbeing}`,
  ].join('\n')
}

export function formatDailyActionFollowupText(report: DailySnapshotReport): string | null {
  if (!report.actionableUnanswered) return null
  return [
    'SWAYAM DAILY SUMMARY',
    '',
    `${report.seniorName} has an unanswered ${report.actionableUnanswered.category} reminder (${report.actionableUnanswered.title}).`,
    '',
    'Would you like Swayam to send another reminder?',
  ].join('\n')
}

export function formatWeeklyReportTelegramText(report: WeeklyGuardianReport): string {
  const catLines = REMINDER_CATEGORIES.map((cat) => {
    const c = report.categoryBreakdown[cat]
    return `- ${cat}: ${c.completed}/${c.scheduled} completed`
  })
  return [
    'SWAYAM — WEEKLY GUARDIAN REPORT',
    '',
    `${report.seniorName} (${report.startDate} to ${report.endDate})`,
    `Completion: ${report.totalCompleted}/${report.totalScheduled} (${report.completionPercentage}%)`,
    `Attention Alerts: ${report.guardianAttentionAlerts} · Acknowledged: ${report.alertAcknowledgments}`,
    '',
    'By Category:',
    ...catLines,
    '',
    `Well-being Check-ins: Good=${report.wellbeingTrends.Good}, Okay=${report.wellbeingTrends.Okay}, Not Well=${report.wellbeingTrends['Not Feeling Well']}, Needs Help=${report.wellbeingTrends['Needs Assistance']}, None=${report.wellbeingTrends['No Check-in']}`,
  ].join('\n')
}

export function isDailyReportDue(pref: GuardianReportPreferences, nowMillis: number): { due: boolean; dateIso: string } {
  const tz = isValidTimeZone(pref.timezone) ? pref.timezone : 'Asia/Kolkata'
  const dateIso = formatZonedDateIso(nowMillis, tz)
  if (!pref.dailyEnabled || pref.lastDailySentDate === dateIso) return { due: false, dateIso }
  const parsed = parseTimeOfDay(pref.dailyTime) ?? { hour: 20, minute: 0 }
  const parts = getZonedParts(nowMillis, tz)
  const currentMinutes = parts.hour * 60 + parts.minute
  const targetMinutes = parsed.hour * 60 + parsed.minute
  return { due: currentMinutes >= targetMinutes, dateIso }
}

export function isWeeklyReportDue(pref: GuardianReportPreferences, nowMillis: number): { due: boolean; dateIso: string } {
  const tz = isValidTimeZone(pref.timezone) ? pref.timezone : 'Asia/Kolkata'
  const dateIso = formatZonedDateIso(nowMillis, tz)
  if (!pref.weeklyEnabled || pref.lastWeeklySentWeekKey === dateIso) return { due: false, dateIso }
  const parts = getZonedParts(nowMillis, tz)
  if (parts.weekday !== pref.weeklyDayOfWeek) return { due: false, dateIso }
  const parsed = parseTimeOfDay(pref.weeklyTime) ?? { hour: 9, minute: 0 }
  const currentMinutes = parts.hour * 60 + parts.minute
  const targetMinutes = parsed.hour * 60 + parsed.minute
  return { due: currentMinutes >= targetMinutes, dateIso }
}
