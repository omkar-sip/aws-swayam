import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { hasActiveConsentScope } from './authorization.js'
import {
  buildDailySnapshotReport,
  buildWeeklyGuardianReport,
  formatDailyActionFollowupText,
  formatDailySnapshotTelegramText,
  getZonedDayWindow,
  isDailyReportDue,
  isWeeklyReportDue,
  type GuardianReportPreferences,
} from './guardianReports.js'
import { applyGuardianEscalationDecision, REMINDER_CATEGORIES, type ReminderOccurrence } from './reminders.js'

function makeOcc(overrides: Partial<ReminderOccurrence>): ReminderOccurrence {
  return {
    occurrenceId: 'occ-1',
    reminderId: 'rem-1',
    elderlyUserId: 'senior-1',
    category: 'hydration',
    title: 'Drink water',
    description: '',
    scheduledForMillis: Date.UTC(2026, 10, 26, 4, 0, 0),
    timezone: 'Asia/Kolkata',
    attempts: 1,
    attemptTimestamps: [],
    nextAttemptAtMillis: null,
    userResponse: 'completed',
    completionTimestamp: null,
    snoozeUntilMillis: null,
    snoozeCount: 0,
    escalationStatus: 'none',
    guardianResponse: null,
    guardianAlertActionId: null,
    extraReminderScheduled: false,
    createdAtMillis: 0,
    updatedAtMillis: 0,
    ...overrides,
  }
}

test('daily snapshot calculates counts accurately, never counts guardian acks as elder completion, and never infers health from reminders', () => {
  const day = '2026-11-26'
  const { startMillis } = getZonedDayWindow(day, 'Asia/Kolkata')
  const occs: ReminderOccurrence[] = [
    makeOcc({ occurrenceId: 'o1', category: 'hydration', scheduledForMillis: startMillis + 60_000, userResponse: 'completed' }),
    makeOcc({ occurrenceId: 'o2', category: 'meals', scheduledForMillis: startMillis + 120_000, userResponse: 'not_completed' }),
    // Guardian acknowledged alert ('yes'), but elder did NOT complete -> must NOT count as completed!
    makeOcc({
      occurrenceId: 'o3',
      category: 'medication',
      scheduledForMillis: startMillis + 180_000,
      userResponse: 'unanswered',
      escalationStatus: 'guardian_yes',
      guardianResponse: 'yes',
    }),
    makeOcc({
      occurrenceId: 'o4',
      category: 'activity',
      scheduledForMillis: startMillis + 240_000,
      userResponse: 'unanswered',
      escalationStatus: 'alerted',
      guardianResponse: null,
    }),
  ]

  // Without check-in: even with completed reminders, well-being is 'No Check-in' (never inferred healthy)
  const noCheckin = buildDailySnapshotReport({
    seniorId: 'senior-1',
    seniorName: 'Lakshmi Amma',
    reportDate: day,
    timezone: 'Asia/Kolkata',
    occurrences: occs,
    checkins: [],
  })
  assert.equal(noCheckin.totalScheduled, 4)
  assert.equal(noCheckin.completed, 1)
  assert.equal(noCheckin.notCompleted, 1)
  assert.equal(noCheckin.unanswered, 2)
  assert.equal(noCheckin.acknowledgedAlerts, 1)
  assert.equal(noCheckin.checkinStatus, 'No Check-in')
  assert.equal(noCheckin.reportedWellbeing, 'No Check-in')
  assert.ok(noCheckin.actionableUnanswered !== null)
  assert.match(formatDailyActionFollowupText(noCheckin)!, /Would you like Swayam to send another reminder\?/)

  // With actual check-in: well-being reflects check-in response
  const withCheckin = buildDailySnapshotReport({
    seniorId: 'senior-1',
    seniorName: 'Lakshmi Amma',
    reportDate: day,
    timezone: 'Asia/Kolkata',
    occurrences: occs.slice(0, 1),
    checkins: [{ createdAtMillis: startMillis + 300_000, wellbeing: 'Good' }],
  })
  assert.equal(withCheckin.checkinStatus, 'Completed')
  assert.equal(withCheckin.reportedWellbeing, 'Good')
  // No unanswered items -> no meaningless YES/NO follow-up attached
  assert.equal(formatDailyActionFollowupText(withCheckin), null)
  assert.match(formatDailySnapshotTelegramText(withCheckin), /SWAYAM — DAILY SNAPSHOT/)
})

test('weekly report covers all 6 categories, empty records, and well-being trends', () => {
  const endDate = '2026-11-26'
  const { startMillis } = getZonedDayWindow(endDate, 'Asia/Kolkata')

  const empty = buildWeeklyGuardianReport({
    seniorId: 'senior-1',
    seniorName: 'Lakshmi Amma',
    endDate,
    timezone: 'Asia/Kolkata',
    occurrences: [],
    checkins: [],
  })
  assert.equal(empty.totalScheduled, 0)
  assert.equal(empty.completionPercentage, 0)
  assert.equal(empty.wellbeingTrends['No Check-in'], 7)
  for (const cat of REMINDER_CATEGORIES) {
    assert.equal(empty.categoryBreakdown[cat].scheduled, 0)
  }

  const occs = REMINDER_CATEGORIES.map((cat, idx) =>
    makeOcc({
      occurrenceId: `w-${idx}`,
      category: cat,
      scheduledForMillis: startMillis + idx * 60_000,
      userResponse: idx < 4 ? 'completed' : idx === 4 ? 'not_completed' : 'unanswered',
      escalationStatus: idx === 5 ? 'alerted' : 'none',
      guardianResponse: idx === 5 ? 'no' : null,
    }),
  )
  const weekly = buildWeeklyGuardianReport({
    seniorId: 'senior-1',
    seniorName: 'Lakshmi Amma',
    endDate,
    timezone: 'Asia/Kolkata',
    occurrences: occs,
    checkins: [
      { createdAtMillis: startMillis + 1000, wellbeing: 'Good' },
      { createdAtMillis: startMillis - 86_400_000 + 1000, wellbeing: 'Not Feeling Well' },
    ],
  })
  assert.equal(weekly.totalScheduled, 6)
  assert.equal(weekly.totalCompleted, 4)
  assert.equal(weekly.completionPercentage, 67)
  assert.equal(weekly.guardianAttentionAlerts, 1)
  assert.equal(weekly.alertAcknowledgments, 1)
  assert.equal(weekly.wellbeingTrends.Good, 1)
  assert.equal(weekly.wellbeingTrends['Not Feeling Well'], 1)
  assert.equal(weekly.wellbeingTrends['No Check-in'], 5)
})

test('automatic daily and weekly scheduling respects timezones and prevents duplicates', () => {
  const pref: GuardianReportPreferences = {
    schemaVersion: 1,
    guardianUid: 'guardian-1',
    seniorId: 'senior-1',
    dailyEnabled: true,
    dailyTime: '20:00',
    weeklyEnabled: true,
    weeklyDayOfWeek: 4, // Thursday (2026-11-26 is Thursday)
    weeklyTime: '09:00',
    timezone: 'Asia/Kolkata',
    updatedAtMillis: 0,
  }

  // 2026-11-26 15:00 UTC = 20:30 IST (past 20:00 IST) -> daily due
  const istEveningUtc = Date.UTC(2026, 10, 26, 15, 0, 0)
  const d1 = isDailyReportDue(pref, istEveningUtc)
  assert.equal(d1.due, true)
  assert.equal(d1.dateIso, '2026-11-26')

  // Duplicate prevention once lastDailySentDate matches
  assert.equal(isDailyReportDue({ ...pref, lastDailySentDate: '2026-11-26' }, istEveningUtc).due, false)

  // Same UTC instant in America/New_York is 10:00 AM EST (before 20:00) -> NOT due
  assert.equal(isDailyReportDue({ ...pref, timezone: 'America/New_York' }, istEveningUtc).due, false)

  // Weekly due on Thursday 09:30 IST (04:00 UTC)
  const istMorningUtc = Date.UTC(2026, 10, 26, 4, 0, 0)
  const w1 = isWeeklyReportDue(pref, istMorningUtc)
  assert.equal(w1.due, true)
  assert.equal(isWeeklyReportDue({ ...pref, lastWeeklySentWeekKey: '2026-11-26' }, istMorningUtc).due, false)
})

test('YES/NO follow-up and unauthorized access boundaries behave safely', () => {
  const occ = makeOcc({ userResponse: 'unanswered', escalationStatus: 'alerted', attempts: 3 })
  const yesOcc = applyGuardianEscalationDecision(occ, 'yes', 10_000)
  assert.equal(yesOcc.guardianResponse, 'yes')
  assert.equal(yesOcc.extraReminderScheduled, true)

  const noOcc = applyGuardianEscalationDecision(occ, 'no', 10_000)
  assert.equal(noOcc.guardianResponse, 'no')
  assert.equal(noOcc.extraReminderScheduled, false)
  assert.equal(noOcc.userResponse, 'unanswered')

  // Unauthorized / revoked guardian fails closed
  assert.equal(hasActiveConsentScope({ status: 'revoked', scopes: { checkins: true, reminders: true } }, 'checkins'), false)
})
