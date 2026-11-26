import { useCallback, useEffect, useState } from 'react'
import { firebaseServices } from '../lib/firebaseClient'
import {
  guardianCreateReminder,
  guardianDeleteReminder,
  guardianEditReminder,
  listGuardianSeniorsAndReminders,
  sendGuardianUpcomingSummaryToTelegram,
  type AuthorizedSeniorBundle,
  type GuardianReminderRecurrence,
  type GuardianReminderRecord,
} from '../lib/guardianReminders'
import { REMINDER_CATEGORIES, REMINDER_CATEGORY_LABELS, type ReminderCategory } from '../lib/reminders'
import { listGuardianEmergencyEvents, resolveEmergencySos, type EmergencyEventRecord } from '../lib/emergencySos'
import { useAuthStore } from '../store/authStore'
import GuardianReportsPanel from './GuardianReportsPanel'

type DashboardTab = 'reminders' | 'upcoming' | 'history'

export default function GuardianReminderDashboard() {
  const session = useAuthStore((state) => state.session)
  const [seniors, setSeniors] = useState<AuthorizedSeniorBundle[]>([])
  const [sosEvents, setSosEvents] = useState<EmergencyEventRecord[]>([])
  const [selectedSeniorId, setSelectedSeniorId] = useState('')
  const [requiresGuardianRole, setRequiresGuardianRole] = useState(false)
  const [loading, setLoading] = useState(false)
  const [tab, setTab] = useState<DashboardTab>('reminders')
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<GuardianReminderRecord | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)

  const [category, setCategory] = useState<ReminderCategory>('hydration')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [scheduledTime, setScheduledTime] = useState('09:00')
  const [recurrenceType, setRecurrenceType] = useState<GuardianReminderRecurrence['type']>('daily')
  const [dateIso, setDateIso] = useState('')
  const [intervalHours, setIntervalHours] = useState(2)
  const [dosageConfirmed, setDosageConfirmed] = useState(false)
  const [requireTelegramConfirmation, setRequireTelegramConfirmation] = useState(true)

  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const loadDashboard = useCallback(async () => {
    if (!firebaseServices || !session) return
    setLoading(true)
    setError('')
    try {
      const [result, events] = await Promise.all([
        listGuardianSeniorsAndReminders(),
        listGuardianEmergencyEvents().catch(() => [] as EmergencyEventRecord[]),
      ])
      setRequiresGuardianRole(result.requiresGuardianRole)
      setSeniors(result.seniors)
      setSosEvents(events)
      if (result.seniors.length > 0 && !result.seniors.some((s) => s.seniorId === selectedSeniorId)) {
        setSelectedSeniorId(result.seniors[0].seniorId)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load guardian reminders.')
    } finally {
      setLoading(false)
    }
  }, [selectedSeniorId, session])

  useEffect(() => {
    void loadDashboard()
  }, [loadDashboard])

  const activeSenior = seniors.find((s) => s.seniorId === selectedSeniorId) ?? seniors[0] ?? null

  function openCreate() {
    setEditing(null)
    setCategory('hydration')
    setTitle('')
    setDescription('')
    setScheduledTime('09:00')
    setRecurrenceType('daily')
    setDateIso('')
    setIntervalHours(2)
    setDosageConfirmed(false)
    setRequireTelegramConfirmation(true)
    setFormOpen(true)
    setError('')
    setNotice('')
  }

  function openEdit(rem: GuardianReminderRecord) {
    setEditing(rem)
    setCategory(rem.category)
    setTitle(rem.title)
    setDescription(rem.description ?? '')
    setScheduledTime(rem.scheduledTime || '09:00')
    setRecurrenceType(rem.recurrence?.type ?? 'daily')
    setDateIso(rem.recurrence?.dateIso ?? '')
    setIntervalHours(rem.recurrence?.intervalHours ?? 2)
    setDosageConfirmed(rem.dosageConfirmed === true)
    setRequireTelegramConfirmation(rem.category === 'medication')
    setFormOpen(true)
    setError('')
    setNotice('')
  }

  async function handleSave(event: React.FormEvent) {
    event.preventDefault()
    if (!activeSenior) return
    if (category === 'medication' && !dosageConfirmed) {
      setError('Please confirm the medication schedule and dosage before saving.')
      return
    }
    setBusy(true)
    setError('')
    setNotice('')
    const recurrence: GuardianReminderRecurrence = {
      type: recurrenceType,
      ...(recurrenceType === 'once' && dateIso ? { dateIso } : {}),
      ...(recurrenceType === 'interval_hours' ? { intervalHours } : {}),
    }
    try {
      if (editing) {
        const res = await guardianEditReminder({
          seniorId: activeSenior.seniorId,
          reminderId: editing.id,
          category,
          title: title.trim(),
          description: description.trim(),
          scheduledTime: scheduledTime.trim(),
          recurrence,
          dosageConfirmed,
          requireTelegramConfirmation,
        })
        setNotice(
          res.status === 'pending_telegram_approval'
            ? 'Edit prepared. Approve it via ✅ YES / ❌ NO in Telegram, then tap Refresh.'
            : 'Reminder updated.',
        )
      } else {
        const res = await guardianCreateReminder({
          seniorId: activeSenior.seniorId,
          category,
          title: title.trim(),
          description: description.trim(),
          scheduledTime: scheduledTime.trim(),
          recurrence,
          dosageConfirmed,
          requireTelegramConfirmation,
        })
        setNotice(
          res.status === 'pending_telegram_approval'
            ? 'Reminder prepared. Approve it via ✅ YES / ❌ NO in Telegram, then tap Refresh.'
            : 'Reminder created and scheduled.',
        )
      }
      setFormOpen(false)
      await loadDashboard()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save reminder.')
    } finally {
      setBusy(false)
    }
  }

  async function handleDelete(reminderId: string, viaTelegram: boolean) {
    if (!activeSenior) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const res = await guardianDeleteReminder({
        seniorId: activeSenior.seniorId,
        reminderId,
        requireTelegramConfirmation: viaTelegram,
      })
      setConfirmDeleteId(null)
      setNotice(
        res.status === 'pending_telegram_approval'
          ? 'Deletion confirmation sent to Telegram (✅ YES / ❌ NO).'
          : 'Reminder deleted. Historical records were preserved.',
      )
      await loadDashboard()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete reminder.')
    } finally {
      setBusy(false)
    }
  }

  async function handleSendUpcomingSummary() {
    if (!activeSenior) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const res = await sendGuardianUpcomingSummaryToTelegram(activeSenior.seniorId)
      setNotice(`Read-only summary (${res.count} active reminders) sent to Telegram.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send Telegram summary.')
    } finally {
      setBusy(false)
    }
  }

  if (!firebaseServices || !session || requiresGuardianRole) {
    return null
  }

  const upcomingReminders = (activeSenior?.reminders ?? [])
    .filter((r) => r.active && r.nextOccurrenceAtMillis)
    .sort((a, b) => (a.nextOccurrenceAtMillis ?? 0) - (b.nextOccurrenceAtMillis ?? 0))

  return (
    <div className="pp-guardian-card" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '12px', marginTop: '16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
        <div>
          <strong>Guardian Reminder Management</strong>
          <small style={{ display: 'block', opacity: 0.8 }}>
            Create, edit, delete, and review upcoming schedules &amp; history for authorized elders.
          </small>
        </div>
        <div className="pp-action-row" style={{ gap: '6px' }}>
          <button type="button" className="pp-action-btn pp-action-secondary" disabled={loading || busy} onClick={() => void loadDashboard()}>
            {loading ? 'Syncing…' : 'Refresh'}
          </button>
          {activeSenior && (
            <button type="button" className="pp-action-btn pp-action-primary" disabled={busy} onClick={openCreate}>
              Add Reminder
            </button>
          )}
        </div>
      </div>

      {seniors.length === 0 ? (
        <p className="pp-detail-desc" style={{ margin: 0 }}>
          No elderly users with active reminder sharing found for this guardian account yet.
        </p>
      ) : (
        <>
          <div className="pp-field-row" style={{ alignItems: 'end' }}>
            <label className="pp-field">
              <span>Elderly user</span>
              <select value={activeSenior?.seniorId ?? ''} onChange={(e) => setSelectedSeniorId(e.target.value)}>
                {seniors.map((s) => (
                  <option key={s.seniorId} value={s.seniorId}>{s.seniorName}</option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="pp-action-btn pp-action-secondary"
              disabled={busy || !activeSenior}
              onClick={() => void handleSendUpcomingSummary()}
            >
              Send Upcoming Summary to Telegram
            </button>
          </div>

          <div className="pp-action-row" style={{ gap: '6px', flexWrap: 'wrap' }}>
            <button type="button" className={`pp-reminder-status pp-toggle-pill ${tab === 'reminders' ? 'active' : 'paused'}`} onClick={() => setTab('reminders')}>
              Reminders ({activeSenior?.reminders.length ?? 0})
            </button>
            <button type="button" className={`pp-reminder-status pp-toggle-pill ${tab === 'upcoming' ? 'active' : 'paused'}`} onClick={() => setTab('upcoming')}>
              Upcoming ({upcomingReminders.length})
            </button>
            <button type="button" className={`pp-reminder-status pp-toggle-pill ${tab === 'history' ? 'active' : 'paused'}`} onClick={() => setTab('history')}>
              History ({activeSenior?.occurrences.length ?? 0})
            </button>
          </div>

          {tab === 'reminders' && (
            <div className="pp-reminder-list">
              {(activeSenior?.reminders ?? []).map((rem) => (
                <div className="pp-reminder-item" key={rem.id} style={{ flexWrap: 'wrap', gap: '8px' }}>
                  <div className="pp-reminder-body">
                    <strong>{rem.title}</strong>
                    <small>
                      {REMINDER_CATEGORY_LABELS[rem.category] ?? rem.category} · {rem.scheduledTime} · {rem.status.replace(/_/g, ' ')}
                      {rem.pendingChange ? ' (pending Telegram confirmation)' : ''}
                    </small>
                  </div>
                  <div className="pp-action-row" style={{ gap: '6px' }}>
                    <button type="button" className="pp-action-btn pp-action-secondary" onClick={() => openEdit(rem)}>
                      Edit
                    </button>
                    <button type="button" className="pp-text-action pp-text-danger" onClick={() => setConfirmDeleteId(rem.id)}>
                      Delete
                    </button>
                  </div>
                  {confirmDeleteId === rem.id && (
                    <div className="pp-confirm-box" style={{ width: '100%' }}>
                      <span>Delete "{rem.title}"? Historical records will be preserved.</span>
                      <div className="pp-action-row" style={{ gap: '6px', flexWrap: 'wrap' }}>
                        <button type="button" className="pp-action-btn pp-action-danger" disabled={busy} onClick={() => void handleDelete(rem.id, false)}>
                          Confirm Delete
                        </button>
                        <button type="button" className="pp-action-btn pp-action-secondary" disabled={busy} onClick={() => void handleDelete(rem.id, true)}>
                          Confirm via Telegram YES/NO
                        </button>
                        <button type="button" className="pp-action-btn pp-action-secondary" onClick={() => setConfirmDeleteId(null)}>
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {tab === 'upcoming' && (
            <div className="pp-reminder-list">
              {upcomingReminders.length === 0 ? (
                <p className="pp-detail-desc" style={{ margin: 0 }}>No upcoming schedules.</p>
              ) : (
                upcomingReminders.map((rem) => (
                  <div className="pp-reminder-item" key={rem.id}>
                    <div className="pp-reminder-body">
                      <strong>{rem.title}</strong>
                      <small>
                        {REMINDER_CATEGORY_LABELS[rem.category] ?? rem.category} · Next:{' '}
                        {rem.nextOccurrenceAtMillis ? new Date(rem.nextOccurrenceAtMillis).toLocaleString() : '—'} ({rem.timezone})
                      </small>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'history' && (
            <div className="pp-reminder-list">
              {(activeSenior?.occurrences ?? []).length === 0 ? (
                <p className="pp-detail-desc" style={{ margin: 0 }}>No reminder history recorded yet.</p>
              ) : (
                (activeSenior?.occurrences ?? []).map((occ) => (
                  <div className="pp-reminder-item" key={occ.occurrenceId}>
                    <div className="pp-reminder-body">
                      <strong>{occ.title}</strong>
                      <small>
                        {REMINDER_CATEGORY_LABELS[occ.category] ?? occ.category} · Response: {occ.userResponse.replace('_', ' ')}
                        {occ.guardianResponse ? ` · Guardian: ${occ.guardianResponse.toUpperCase()}` : ''} · Attempts: {occ.attempts}
                      </small>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </>
      )}

      {formOpen && (
        <form className="pp-edit-form" onSubmit={(e) => void handleSave(e)}>
          <strong>{editing ? 'Edit Reminder' : 'Create Reminder'}</strong>
          <label className="pp-field">
            <span>Category</span>
            <select value={category} onChange={(e) => setCategory(e.target.value as ReminderCategory)}>
              {REMINDER_CATEGORIES.map((c) => (
                <option key={c} value={c}>{REMINDER_CATEGORY_LABELS[c]}</option>
              ))}
            </select>
          </label>
          <label className="pp-field">
            <span>Title</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Drink a glass of water" required />
          </label>
          <label className="pp-field">
            <span>Details (optional)</span>
            <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Helpful note" />
          </label>
          <div className="pp-field-row">
            <label className="pp-field">
              <span>Time (e.g. 11:00 AM or 09:00)</span>
              <input value={scheduledTime} onChange={(e) => setScheduledTime(e.target.value)} required />
            </label>
            <label className="pp-field">
              <span>Recurrence</span>
              <select value={recurrenceType} onChange={(e) => setRecurrenceType(e.target.value as GuardianReminderRecurrence['type'])}>
                <option value="daily">Daily</option>
                <option value="once">Once</option>
                <option value="weekly">Weekly</option>
                <option value="interval_hours">Every N hours</option>
              </select>
            </label>
          </div>
          {recurrenceType === 'once' && (
            <label className="pp-field">
              <span>Date</span>
              <input type="date" value={dateIso} onChange={(e) => setDateIso(e.target.value)} />
            </label>
          )}
          {recurrenceType === 'interval_hours' && (
            <label className="pp-field">
              <span>Interval (hours)</span>
              <input type="number" min={1} max={24} value={intervalHours} onChange={(e) => setIntervalHours(Number(e.target.value))} />
            </label>
          )}
          {category === 'medication' && (
            <label className="pp-field" style={{ flexDirection: 'row', alignItems: 'center', gap: '8px' }}>
              <input type="checkbox" checked={dosageConfirmed} onChange={(e) => setDosageConfirmed(e.target.checked)} />
              <span>Confirmed against prescription / elder schedule (no AI dosage changes).</span>
            </label>
          )}
          <label className="pp-field" style={{ flexDirection: 'row', alignItems: 'center', gap: '8px' }}>
            <input type="checkbox" checked={requireTelegramConfirmation} onChange={(e) => setRequireTelegramConfirmation(e.target.checked)} />
            <span>Require Telegram ✅ YES / ❌ NO approval before activating</span>
          </label>
          <div className="pp-action-row">
            <button type="submit" className="pp-action-btn pp-action-primary" disabled={busy}>
              {busy ? 'Saving…' : editing ? 'Save Changes' : 'Create Reminder'}
            </button>
            <button type="button" className="pp-action-btn pp-action-secondary" onClick={() => setFormOpen(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {notice && <div className="pp-status-banner" role="status">{notice}</div>}
      {error && <div className="pp-status-banner" role="alert" style={{ color: '#b91c1c' }}>{error}</div>}
      {sosEvents.length > 0 && (
        <div className="pp-access-card" style={{ padding: '12px', borderColor: '#dc2626' }}>
          <strong style={{ color: '#b91c1c' }}>Emergency SOS Alerts</strong>
          <div className="pp-reminder-list" style={{ marginTop: '8px' }}>
            {sosEvents.map((ev) => (
              <div className="pp-reminder-item" key={ev.eventId} style={{ flexWrap: 'wrap', gap: '8px' }}>
                <div className="pp-reminder-body">
                  <strong>{ev.seniorName} — {ev.status.replace(/_/g, ' ')}</strong>
                  <small>
                    Time: {ev.eventTimeLabel} · Responses: {ev.responses.length}
                    {ev.backupEscalated ? ' · Backup guardians notified' : ''}
                  </small>
                </div>
                {ev.status !== 'resolved' && (
                  <button
                    type="button"
                    className="pp-action-btn pp-action-secondary"
                    disabled={busy}
                    onClick={() => {
                      setBusy(true)
                      void resolveEmergencySos(ev.seniorId, ev.eventId)
                        .then(() => loadDashboard())
                        .finally(() => setBusy(false))
                    }}
                  >
                    Mark Resolved
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
      {activeSenior && <GuardianReportsPanel seniorId={activeSenior.seniorId} />}
    </div>
  )
}
