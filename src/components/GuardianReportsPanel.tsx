import { useCallback, useEffect, useState } from 'react'
import {
  getGuardianReports,
  saveGuardianReportPreferences,
  sendGuardianReportToTelegram,
  type DailySnapshotReport,
  type GuardianReportPreferences,
  type WeeklyGuardianReport,
} from '../lib/guardianReports'
import { REMINDER_CATEGORIES, REMINDER_CATEGORY_LABELS } from '../lib/reminders'

type ReportView = 'today' | 'weekly' | 'missed' | 'settings'

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export default function GuardianReportsPanel({ seniorId }: { seniorId: string }) {
  const [view, setView] = useState<ReportView>('today')
  const [daily, setDaily] = useState<DailySnapshotReport | null>(null)
  const [weekly, setWeekly] = useState<WeeklyGuardianReport | null>(null)
  const [prefs, setPrefs] = useState<GuardianReportPreferences>({
    dailyEnabled: true,
    dailyTime: '20:00',
    weeklyEnabled: true,
    weeklyDayOfWeek: 0,
    weeklyTime: '09:00',
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
  })
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  const loadReports = useCallback(async () => {
    if (!seniorId) return
    setLoading(true)
    setError('')
    try {
      const data = await getGuardianReports(seniorId)
      setDaily(data.daily)
      setWeekly(data.weekly)
      setPrefs(data.preferences)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load reports.')
    } finally {
      setLoading(false)
    }
  }, [seniorId])

  useEffect(() => {
    void loadReports()
  }, [loadReports])

  async function handleSavePrefs(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await saveGuardianReportPreferences(seniorId, prefs)
      setNotice('Report schedule preferences saved.')
      await loadReports()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save preferences.')
    } finally {
      setBusy(false)
    }
  }

  async function handleSendTelegram(kind: 'daily' | 'weekly') {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await sendGuardianReportToTelegram(seniorId, kind, prefs.timezone)
      setNotice(`${kind === 'daily' ? 'Daily Snapshot' : 'Weekly Report'} sent to Telegram.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send report to Telegram.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="pp-guardian-card" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '10px', marginTop: '12px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
        <div>
          <strong>Guardian Reports</strong>
          <small style={{ display: 'block', opacity: 0.8 }}>
            On-demand Firestore snapshots and scheduled Telegram delivery.
          </small>
        </div>
        <div className="pp-action-row" style={{ gap: '6px', flexWrap: 'wrap' }}>
          <button type="button" className="pp-action-btn pp-action-secondary" disabled={loading || busy} onClick={() => void loadReports()}>
            {loading ? 'Loading…' : 'Refresh Reports'}
          </button>
          <button type="button" className="pp-action-btn pp-action-secondary" disabled={busy} onClick={() => void handleSendTelegram('daily')}>
            Send Daily to Telegram
          </button>
          <button type="button" className="pp-action-btn pp-action-secondary" disabled={busy} onClick={() => void handleSendTelegram('weekly')}>
            Send Weekly to Telegram
          </button>
        </div>
      </div>

      <div className="pp-action-row" style={{ gap: '6px', flexWrap: 'wrap' }}>
        <button type="button" className={`pp-reminder-status pp-toggle-pill ${view === 'today' ? 'active' : 'paused'}`} onClick={() => setView('today')}>
          View Today&apos;s Report
        </button>
        <button type="button" className={`pp-reminder-status pp-toggle-pill ${view === 'weekly' ? 'active' : 'paused'}`} onClick={() => setView('weekly')}>
          View Weekly Report
        </button>
        <button type="button" className={`pp-reminder-status pp-toggle-pill ${view === 'missed' ? 'active' : 'paused'}`} onClick={() => setView('missed')}>
          View Missed Reminders
        </button>
        <button type="button" className={`pp-reminder-status pp-toggle-pill ${view === 'settings' ? 'active' : 'paused'}`} onClick={() => setView('settings')}>
          Schedule Settings
        </button>
      </div>

      {view === 'today' && daily && (
        <div className="pp-access-card" style={{ padding: '12px' }}>
          <strong>Daily Snapshot — {daily.seniorName} ({daily.reportDate})</strong>
          <ul style={{ margin: '8px 0 0', paddingLeft: '18px' }}>
            <li>Scheduled: {daily.totalScheduled}</li>
            <li>Completed: {daily.completed}</li>
            <li>Not Completed: {daily.notCompleted}</li>
            <li>Unanswered: {daily.unanswered}</li>
            <li>Pending: {daily.pending}</li>
            <li>Acknowledged Alerts: {daily.acknowledgedAlerts}</li>
            <li>Check-in: {daily.checkinStatus}</li>
            <li>Reported Well-being: {daily.reportedWellbeing}</li>
          </ul>
        </div>
      )}

      {view === 'weekly' && weekly && (
        <div className="pp-access-card" style={{ padding: '12px' }}>
          <strong>Weekly Report — {weekly.seniorName} ({weekly.startDate} to {weekly.endDate})</strong>
          <p style={{ margin: '6px 0' }}>
            Completed: {weekly.totalCompleted}/{weekly.totalScheduled} ({weekly.completionPercentage}%) · Attention Alerts: {weekly.guardianAttentionAlerts} · Acknowledged: {weekly.alertAcknowledgments}
          </p>
          <strong style={{ display: 'block', marginTop: '8px' }}>By Category</strong>
          <ul style={{ margin: '4px 0 8px', paddingLeft: '18px' }}>
            {REMINDER_CATEGORIES.map((cat) => {
              const c = weekly.categoryBreakdown[cat]
              return (
                <li key={cat}>
                  {REMINDER_CATEGORY_LABELS[cat]}: {c.completed}/{c.scheduled} completed (Not Completed: {c.notCompleted}, Unanswered: {c.unanswered})
                </li>
              )
            })}
          </ul>
          <strong style={{ display: 'block', marginTop: '8px' }}>Daily Check-in History</strong>
          <ul style={{ margin: '4px 0 0', paddingLeft: '18px' }}>
            {weekly.dailyCheckinHistory.map((d) => (
              <li key={d.date}>{d.date}: {d.checkinStatus} ({d.wellbeing})</li>
            ))}
          </ul>
        </div>
      )}

      {view === 'missed' && weekly && (
        <div className="pp-reminder-list">
          {weekly.missedAndUnanswered.length === 0 ? (
            <p className="pp-detail-desc" style={{ margin: 0 }}>No missed or unanswered reminders in the last 7 days.</p>
          ) : (
            weekly.missedAndUnanswered.map((m) => (
              <div className="pp-reminder-item" key={m.occurrenceId}>
                <div className="pp-reminder-body">
                  <strong>{m.title}</strong>
                  <small>
                    {REMINDER_CATEGORY_LABELS[m.category] ?? m.category} · {new Date(m.scheduledForMillis).toLocaleString()} · {m.userResponse.replace('_', ' ')}
                  </small>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {view === 'settings' && (
        <form className="pp-edit-form" onSubmit={(e) => void handleSavePrefs(e)}>
          <strong>Automatic Telegram Report Schedule</strong>
          <div className="pp-field-row">
            <label className="pp-field" style={{ flexDirection: 'row', alignItems: 'center', gap: '8px' }}>
              <input type="checkbox" checked={prefs.dailyEnabled} onChange={(e) => setPrefs((p) => ({ ...p, dailyEnabled: e.target.checked }))} />
              <span>Daily report enabled</span>
            </label>
            <label className="pp-field">
              <span>Daily time (HH:MM)</span>
              <input type="time" value={prefs.dailyTime} onChange={(e) => setPrefs((p) => ({ ...p, dailyTime: e.target.value }))} />
            </label>
          </div>
          <div className="pp-field-row">
            <label className="pp-field" style={{ flexDirection: 'row', alignItems: 'center', gap: '8px' }}>
              <input type="checkbox" checked={prefs.weeklyEnabled} onChange={(e) => setPrefs((p) => ({ ...p, weeklyEnabled: e.target.checked }))} />
              <span>Weekly report enabled</span>
            </label>
            <label className="pp-field">
              <span>Weekly day</span>
              <select value={prefs.weeklyDayOfWeek} onChange={(e) => setPrefs((p) => ({ ...p, weeklyDayOfWeek: Number(e.target.value) }))}>
                {WEEKDAYS.map((day, idx) => (
                  <option key={day} value={idx}>{day}</option>
                ))}
              </select>
            </label>
            <label className="pp-field">
              <span>Weekly time</span>
              <input type="time" value={prefs.weeklyTime} onChange={(e) => setPrefs((p) => ({ ...p, weeklyTime: e.target.value }))} />
            </label>
          </div>
          <label className="pp-field">
            <span>Timezone (IANA)</span>
            <input value={prefs.timezone} onChange={(e) => setPrefs((p) => ({ ...p, timezone: e.target.value }))} placeholder="Asia/Kolkata" />
          </label>
          <button type="submit" className="pp-action-btn pp-action-primary" disabled={busy}>
            {busy ? 'Saving…' : 'Save Report Schedule'}
          </button>
        </form>
      )}

      {notice && <div className="pp-status-banner" role="status">{notice}</div>}
      {error && <div className="pp-status-banner" role="alert" style={{ color: '#b91c1c' }}>{error}</div>}
    </div>
  )
}
