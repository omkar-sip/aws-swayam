import { httpsCallable } from 'firebase/functions'
import { firebaseServices } from './firebaseClient'
import type { ReminderCategory } from './reminders'

export type WellbeingStatus = 'Good' | 'Okay' | 'Not Feeling Well' | 'Needs Assistance' | 'No Check-in'

export type DailySnapshotReport = {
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
}

export type WeeklyGuardianReport = {
  seniorId: string
  seniorName: string
  startDate: string
  endDate: string
  timezone: string
  totalScheduled: number
  totalCompleted: number
  completionPercentage: number
  categoryBreakdown: Record<ReminderCategory, { scheduled: number; completed: number; notCompleted: number; unanswered: number; pending: number }>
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

export type GuardianReportPreferences = {
  dailyEnabled: boolean
  dailyTime: string
  weeklyEnabled: boolean
  weeklyDayOfWeek: number
  weeklyTime: string
  timezone: string
  lastDailySentDate?: string
  lastWeeklySentWeekKey?: string
  lastDailyStatus?: string
  lastWeeklyStatus?: string
}

function requireFunctions() {
  if (!firebaseServices) throw new Error('Firebase is not configured for this environment.')
  return firebaseServices.functions
}

export async function getGuardianReports(seniorId: string, timezone?: string) {
  const callable = httpsCallable<
    { seniorId: string; timezone?: string },
    { daily: DailySnapshotReport; weekly: WeeklyGuardianReport; preferences: GuardianReportPreferences }
  >(requireFunctions(), 'getGuardianReports')
  const res = await callable({
    seniorId,
    timezone: timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
  })
  return res.data
}

export async function saveGuardianReportPreferences(seniorId: string, prefs: GuardianReportPreferences) {
  const callable = httpsCallable<
    { seniorId: string } & GuardianReportPreferences,
    { saved: boolean; timezone: string }
  >(requireFunctions(), 'saveGuardianReportPreferences')
  const res = await callable({ seniorId, ...prefs })
  return res.data
}

export async function sendGuardianReportToTelegram(seniorId: string, kind: 'daily' | 'weekly', timezone?: string) {
  const callable = httpsCallable<
    { seniorId: string; kind: 'daily' | 'weekly'; timezone?: string },
    { status: string }
  >(requireFunctions(), 'sendGuardianReportToTelegram')
  const res = await callable({
    seniorId,
    kind,
    timezone: timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
  })
  return res.data
}
