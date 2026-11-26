import { useEffect, useRef, useState } from 'react'
import { signOutOfSwayam } from '../lib/auth'
import { firebaseServices } from '../lib/firebaseClient'
import type { Locale } from '../lib/i18n'
import {
  listConversations,
  listScanHistory,
  speakText,
  type SavedConversation,
  type ScanHistoryEntry,
} from '../lib/workflows'
import { useAppStore } from '../store/appStore'
import { useAuthStore } from '../store/authStore'
import {
  REMINDER_CATEGORIES,
  REMINDER_CATEGORY_LABELS,
  respondToReminderOnBackend,
  saveReminderToBackend,
  type ReminderCategory,
} from '../lib/reminders'
import TelegramGuardianCard from './TelegramGuardianCard'
import GuardianReminderDashboard from './GuardianReminderDashboard'
import {
  useProfileStore,
  type InteractionMode,
  type ProfileSection,
  type Reminder,
  type ReminderTone,
  type ResponseStyle,
  type RoutineEntry,
  type SpeechSpeed,
  type TextSize,
} from '../store/profileStore'
import './profilePage.css'

const languageNameToLocale: Record<string, Locale> = {
  English: 'en',
  Hindi: 'hi',
  Marathi: 'mr',
  Kannada: 'kn',
}

const localeToLanguageName: Record<Locale, string> = {
  en: 'English',
  hi: 'Hindi',
  mr: 'Marathi',
  kn: 'Kannada',
}

const availableLanguages = ['Kannada', 'English', 'Hindi', 'Marathi']

/* ── Shared tiny icon helper ── */
function PIcon({ children, size = 22 }: { children: React.ReactNode; size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  )
}

function ChevronRight({ size = 20 }: { size?: number }) {
  return <PIcon size={size}><path d="m9 6 6 6-6 6" /></PIcon>
}
function BackArrow() {
  return <PIcon size={22}><path d="m15 18-6-6 6-6" /></PIcon>
}

/* ── Icons as small components ── */
const Icons = {
  person: <PIcon><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></PIcon>,
  routine: <PIcon><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></PIcon>,
  reminder: <PIcon><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></PIcon>,
  heart: <PIcon><path d="M20.8 8.8c0 5-8.8 10.2-8.8 10.2S3.2 13.8 3.2 8.8A4.7 4.7 0 0 1 12 6a4.7 4.7 0 0 1 8.8 2.8Z" /></PIcon>,
  health: <PIcon><path d="M20.8 8.8c0 5-8.8 10.2-8.8 10.2S3.2 13.8 3.2 8.8A4.7 4.7 0 0 1 12 6a4.7 4.7 0 0 1 8.8 2.8Z" /></PIcon>,
  guardian: <PIcon><path d="M12 3 20 6v5c0 5-3.3 8.4-8 10-4.7-1.6-8-5-8-10V6l8-3Z" /></PIcon>,
  ai: <PIcon><path d="m12 3 1.4 5.6L19 10l-5.6 1.4L12 17l-1.4-5.6L5 10l5.6-1.4L12 3Z" /><path d="m19 16 .6 2.4L22 19l-2.4.6L19 22l-.6-2.4L16 19l2.4-.6L19 16Z" /></PIcon>,
  privacy: <PIcon><path d="M12 3 20 6v5c0 5-3.3 8.4-8 10-4.7-1.6-8-5-8-10V6l8-3Z" /></PIcon>,
  accessibility: <PIcon><circle cx="12" cy="12" r="9" /><path d="M12 7v5" /><path d="M9 10h6" /></PIcon>,
  settings: <PIcon><circle cx="12" cy="12" r="3" /><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" /></PIcon>,
  activity: <PIcon><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 0 1-3.46 0" /></PIcon>,
  pill: <PIcon><path d="m10.5 1.5 3 3L4.5 13.5l-3-3z" /><path d="M13.5 1.5 18 6l-3 3" /></PIcon>,
  water: <PIcon><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" /></PIcon>,
  walk: <PIcon><circle cx="12" cy="5" r="2" /><path d="m10 22 2-7 3 3v6" /><path d="m14 13-2-2-4 4" /></PIcon>,
  mood: <PIcon><circle cx="12" cy="12" r="10" /><path d="M8 14s1.5 2 4 2 4-2 4-2" /><line x1="9" y1="9" x2="9.01" y2="9" /><line x1="15" y1="9" x2="15.01" y2="9" /></PIcon>,
}

/* ── Main ProfilePage ── */
export default function ProfilePage({ t, setLocale }: { t: Record<string, string>; setLocale: (l: Locale) => void }) {
  const section = useProfileStore((s) => s.section)
  const setSection = useProfileStore((s) => s.setSection)

  if (section !== 'main') {
    return (
      <section className="view profile-page" aria-labelledby="profile-section-title">
        <button type="button" className="pp-back" onClick={() => setSection('main')}>
          <BackArrow /> <span>Back</span>
        </button>
        {section === 'personal' && <PersonalSection setLocale={setLocale} />}
        {section === 'routine' && <RoutineSection />}
        {section === 'reminders' && <RemindersSection />}
        {section === 'wellbeing' && <WellbeingPrefsSection />}
        {section === 'health' && <HealthSection />}
        {section === 'guardians' && <GuardiansSection />}
        {section === 'aiPrefs' && <AIPrefsSection />}
        {section === 'privacy' && <PrivacySection />}
        {section === 'accessibility' && <AccessibilitySection setLocale={setLocale} />}
        {section === 'activities' && <ActivitiesSection />}
        {section === 'history' && <HistorySection />}
        {section === 'settings' && <SettingsSection t={t} setLocale={setLocale} />}
      </section>
    )
  }

  return <MainProfile t={t} setSection={setSection} />
}

/* ═══════════════════════════════════════════════════════════
   MAIN PROFILE VIEW (Core daily-use features only)
   ═══════════════════════════════════════════════════════════ */
function MainProfile({ t, setSection }: { t: Record<string, string>; setSection: (s: ProfileSection) => void }) {
  const { wellbeing } = useProfileStore()

  return (
    <section className="view profile-page" aria-labelledby="profile-title">
      <h1 id="profile-title" className="sr-only">{t.profileTitle}</h1>

      {/* Overview cards */}
      <div className="pp-section-label">Your overview</div>
      <div className="pp-overview-grid">
        <button type="button" className="pp-overview-card pp-overview-wellbeing" onClick={() => setSection('wellbeing')}>
          <span className="pp-overview-icon">{Icons.mood}</span>
          <strong>Well-being</strong>
          <small>{wellbeing.weekMood}</small>
        </button>
        <button type="button" className="pp-overview-card pp-overview-reminders" onClick={() => setSection('reminders')}>
          <span className="pp-overview-icon">{Icons.reminder}</span>
          <strong>My reminders</strong>
          <small>Manage daily routine</small>
        </button>
      </div>

      {/* Core daily use features */}
      <div className="pp-section-label">Daily care</div>
      <div className="pp-menu">
        <MenuRow icon={Icons.routine} label="My daily routine" detail="Schedule, wake/sleep times" onClick={() => setSection('routine')} />
        <MenuRow icon={Icons.ai} label="Voice & scan history" detail="Listen to past summaries & chats" onClick={() => setSection('history')} />
        <MenuRow icon={Icons.activity} label="Activities & exercises" detail="Gentle movement routines" onClick={() => setSection('activities')} />
        <MenuRow icon={Icons.guardian} label="My family & guardian" detail="Trusted connections" onClick={() => setSection('guardians')} />
        <MenuRow icon={Icons.settings} label="Settings" detail="Details, privacy, accessibility & more" onClick={() => setSection('settings')} />
      </div>
    </section>
  )
}

function MenuRow({ icon, label, detail, badge, onClick }: { icon: React.ReactNode; label: string; detail: string; badge?: string; onClick: () => void }) {
  return (
    <button type="button" className="pp-menu-row" onClick={onClick}>
      <span className="pp-menu-icon">{icon}</span>
      <span className="pp-menu-copy">
        <strong>{label}</strong>
        <small>{detail}</small>
      </span>
      {badge && <span className="future-badge">{badge}</span>}
      <ChevronRight />
    </button>
  )
}

/* ═══════════════════════════════════════════════════════════
   A. PERSONAL DETAILS
   ═══════════════════════════════════════════════════════════ */
function PersonalSection({ embedded = false, setLocale }: { embedded?: boolean; setLocale: (l: Locale) => void }) {
  const p = useProfileStore()
  const [editing, setEditing] = useState(false)
  const [savedNote, setSavedNote] = useState('')
  const [fullName, setFullName] = useState(p.fullName)
  const [preferredName, setPreferredName] = useState(p.preferredName)
  const [age, setAge] = useState(p.age)
  const [gender, setGender] = useState(p.gender)
  const [preferredLanguage, setPreferredLanguage] = useState(p.preferredLanguage)
  const [secondaryLanguages, setSecondaryLanguages] = useState<string[]>(p.secondaryLanguages)

  function openEdit() {
    setFullName(p.fullName)
    setPreferredName(p.preferredName)
    setAge(p.age)
    setGender(p.gender)
    setPreferredLanguage(p.preferredLanguage)
    setSecondaryLanguages(p.secondaryLanguages)
    setSavedNote('')
    setEditing(true)
  }

  function toggleSecondary(lang: string) {
    setSecondaryLanguages((prev) =>
      prev.includes(lang) ? prev.filter((item) => item !== lang) : [...prev, lang],
    )
  }

  function handleSave(event: React.FormEvent) {
    event.preventDefault()
    p.updatePersonal({
      fullName: fullName.trim() || p.fullName,
      preferredName: preferredName.trim() || fullName.trim() || p.preferredName,
      age: age.trim(),
      gender,
      preferredLanguage,
      secondaryLanguages: secondaryLanguages.filter((l) => l !== preferredLanguage),
    })
    const mappedLocale = languageNameToLocale[preferredLanguage]
    if (mappedLocale) setLocale(mappedLocale)
    setEditing(false)
    setSavedNote('Personal details saved.')
  }

  return (
    <div className="pp-detail-section">
      <h2 id={embedded ? undefined : 'profile-section-title'} className="pp-detail-title">Personal details</h2>
      <p className="pp-detail-desc">These details help your companion personalize conversations.</p>
      {savedNote && <div className="pp-status-banner" role="status">{savedNote}</div>}

      {editing ? (
        <form className="pp-edit-form" onSubmit={handleSave}>
          <label className="pp-field">
            <span>Full name</span>
            <input value={fullName} onChange={(e) => setFullName(e.target.value)} required />
          </label>
          <label className="pp-field">
            <span>Preferred name (what Swayam calls you)</span>
            <input value={preferredName} onChange={(e) => setPreferredName(e.target.value)} />
          </label>
          <div className="pp-field-row">
            <label className="pp-field">
              <span>Age</span>
              <input value={age} onChange={(e) => setAge(e.target.value)} inputMode="numeric" placeholder="Optional" />
            </label>
            <label className="pp-field">
              <span>Gender</span>
              <select value={gender} onChange={(e) => setGender(e.target.value)}>
                <option value="">Prefer not to say</option>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
            </label>
          </div>
          <label className="pp-field">
            <span>Preferred language</span>
            <select value={preferredLanguage} onChange={(e) => setPreferredLanguage(e.target.value)}>
              {availableLanguages.map((lang) => (
                <option value={lang} key={lang}>{lang}</option>
              ))}
            </select>
          </label>
          <div className="pp-field">
            <span>Secondary languages</span>
            <div className="pp-chip-group">
              {availableLanguages
                .filter((lang) => lang !== preferredLanguage)
                .map((lang) => {
                  const selected = secondaryLanguages.includes(lang)
                  return (
                    <button
                      type="button"
                      key={lang}
                      className={`pp-chip ${selected ? 'selected' : ''}`}
                      aria-pressed={selected}
                      onClick={() => toggleSecondary(lang)}
                    >
                      {lang}
                    </button>
                  )
                })}
            </div>
          </div>
          <div className="pp-action-row">
            <button type="submit" className="pp-action-btn">Save changes</button>
            <button type="button" className="pp-action-btn pp-action-secondary" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </form>
      ) : (
        <>
          <div className="pp-info-grid">
            <InfoRow label="Full name" value={p.fullName} />
            <InfoRow label="Preferred name" value={p.preferredName} hint="What the AI calls you" />
            <InfoRow label="Age" value={p.age || 'Not set'} />
            <InfoRow label="Gender" value={p.gender || 'Not set'} />
            <InfoRow label="Preferred language" value={p.preferredLanguage} />
            <InfoRow label="Secondary languages" value={p.secondaryLanguages.join(', ') || 'None'} />
            <InfoRow label="Profile created" value={p.profileCreatedOn} />
          </div>
          <button type="button" className="pp-action-btn" onClick={openEdit}>Edit personal details</button>
        </>
      )}
    </div>
  )
}

function InfoRow({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="pp-info-row">
      <span className="pp-info-label">{label}</span>
      <span className="pp-info-value">{value}</span>
      {hint && <span className="pp-info-hint">{hint}</span>}
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════
   B. DAILY ROUTINE
   ═══════════════════════════════════════════════════════════ */
function RoutineSection() {
  const { routine, remindersPaused, updateRoutine, resetRoutine, toggleAllRemindersPaused } = useProfileStore()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<RoutineEntry[]>(routine)
  const [newLabel, setNewLabel] = useState('')
  const [newTime, setNewTime] = useState('')
  const [savedNote, setSavedNote] = useState('')

  function openEdit() {
    setDraft(routine.map((r) => ({ ...r })))
    setSavedNote('')
    setEditing(true)
  }

  function updateDraftItem(index: number, field: 'label' | 'time', value: string) {
    setDraft((prev) => prev.map((item, i) => (i === index ? { ...item, [field]: value } : item)))
  }

  function addRoutineSlot() {
    if (!newLabel.trim() || !newTime.trim()) return
    setDraft((prev) => [...prev, { label: newLabel.trim(), time: newTime.trim() }])
    setNewLabel('')
    setNewTime('')
  }

  function removeDraftSlot(index: number) {
    setDraft((prev) => prev.filter((_, i) => i !== index))
  }

  function handleSave(event: React.FormEvent) {
    event.preventDefault()
    updateRoutine(draft.filter((item) => item.label.trim() && item.time.trim()))
    setEditing(false)
    setSavedNote('Daily routine updated.')
  }

  return (
    <div className="pp-detail-section">
      <h2 id="profile-section-title" className="pp-detail-title">My Daily Routine</h2>
      <p className="pp-detail-desc">Swayam uses this to schedule reminders and understand your lifestyle.</p>
      {savedNote && <div className="pp-status-banner" role="status">{savedNote}</div>}

      {remindersPaused && (
        <div className="pp-privacy-notice" role="status">
          <span className="pp-privacy-icon">{Icons.reminder}</span>
          All routine reminders are currently paused.
        </div>
      )}

      {editing ? (
        <form className="pp-edit-form" onSubmit={handleSave}>
          {draft.map((item, index) => (
            <div className="pp-field-row pp-routine-edit-row" key={`${item.label}-${index}`}>
              <label className="pp-field">
                <span>Activity</span>
                <input value={item.label} onChange={(e) => updateDraftItem(index, 'label', e.target.value)} required />
              </label>
              <label className="pp-field">
                <span>Time</span>
                <input value={item.time} onChange={(e) => updateDraftItem(index, 'time', e.target.value)} required />
              </label>
              {draft.length > 1 && (
                <button type="button" className="pp-icon-remove" aria-label={`Remove ${item.label}`} onClick={() => removeDraftSlot(index)}>
                  ×
                </button>
              )}
            </div>
          ))}

          <div className="pp-subform">
            <strong>Add routine time</strong>
            <div className="pp-field-row">
              <input value={newLabel} onChange={(e) => setNewLabel(e.target.value)} placeholder="e.g. Lunch" aria-label="New routine activity" />
              <input value={newTime} onChange={(e) => setNewTime(e.target.value)} placeholder="e.g. 1:00 PM" aria-label="New routine time" />
              <button type="button" className="pp-action-btn pp-action-secondary" onClick={addRoutineSlot}>Add</button>
            </div>
          </div>

          <div className="pp-action-row">
            <button type="submit" className="pp-action-btn">Save routine</button>
            <button type="button" className="pp-action-btn pp-action-secondary" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </form>
      ) : (
        <>
          <div className="pp-routine-grid">
            {routine.map((r) => (
              <div className="pp-routine-card" key={r.label}>
                <span className="pp-routine-label">{r.label}</span>
                <strong className="pp-routine-time">{r.time}</strong>
              </div>
            ))}
          </div>
          <div className="pp-action-row">
            <button type="button" className="pp-action-btn" onClick={openEdit}>Edit routine</button>
            <button type="button" className="pp-action-btn pp-action-secondary" onClick={() => {
              toggleAllRemindersPaused()
              setSavedNote(remindersPaused ? 'Reminders resumed.' : 'Reminders paused.')
            }}>
              {remindersPaused ? 'Resume reminders' : 'Pause reminders'}
            </button>
            <button type="button" className="pp-action-btn pp-action-secondary" onClick={() => {
              resetRoutine()
              setSavedNote('Routine reset to default schedule.')
            }}>
              Reset schedule
            </button>
          </div>
        </>
      )}
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════
   C. REMINDERS & MEDICATIONS
   ═══════════════════════════════════════════════════════════ */
function RemindersSection() {
  const { reminders, addReminder, updateReminder, toggleReminder, removeReminder, respondToReminder } = useProfileStore()
  const session = useAuthStore((state) => state.session)
  const [adding, setAdding] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [time, setTime] = useState('')
  const [frequency, setFrequency] = useState('Daily')
  const [category, setCategory] = useState<Reminder['category']>('medication')
  const [dosageConfirmed, setDosageConfirmed] = useState(true)
  const [savedNote, setSavedNote] = useState('')

  const categoryIcon: Record<string, React.ReactNode> = {
    medication: Icons.pill,
    hydration: Icons.water,
    meals: Icons.reminder,
    activity: Icons.walk,
    appointments: Icons.reminder,
    sleep: Icons.reminder,
    other: Icons.reminder,
  }

  function startAdd() {
    setEditingId(null)
    setName('')
    setTime('9:00 AM')
    setFrequency('Daily')
    setCategory('medication')
    setDosageConfirmed(false)
    setAdding(true)
    setSavedNote('')
  }

  function startEdit(reminder: Reminder) {
    setAdding(false)
    setEditingId(reminder.id)
    setName(reminder.name)
    setTime(reminder.time)
    setFrequency(reminder.frequency)
    setCategory(reminder.category)
    setDosageConfirmed(reminder.dosageConfirmed ?? true)
    setSavedNote('')
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!name.trim()) return
    if (category === 'medication' && !dosageConfirmed) {
      setSavedNote('Please confirm the medication schedule and dosage before saving.')
      return
    }
    const cleanName = name.trim()
    const cleanTime = time.trim()
    const cleanFreq = frequency.trim() || 'Daily'
    const backendCategory: ReminderCategory = category === 'other' ? 'activity' : category

    if (editingId) {
      updateReminder(editingId, {
        name: cleanName,
        time: cleanTime,
        frequency: cleanFreq,
        category,
        dosageConfirmed: category === 'medication' ? dosageConfirmed : undefined,
      })
      if (session?.role === 'senior') {
        void saveReminderToBackend({
          id: editingId,
          category: backendCategory,
          title: cleanName,
          scheduledTime: cleanTime || '09:00',
          recurrence: cleanFreq.toLowerCase().includes('hour') ? { type: 'interval_hours', intervalHours: 2 } : { type: 'daily' },
          active: true,
          dosageConfirmed: category === 'medication' ? dosageConfirmed : false,
        }).catch(() => {})
      }
      setEditingId(null)
      setSavedNote('Reminder updated.')
    } else {
      addReminder({
        name: cleanName,
        time: cleanTime,
        frequency: cleanFreq,
        category,
        active: true,
        dosageConfirmed: category === 'medication' ? dosageConfirmed : undefined,
      })
      if (session?.role === 'senior') {
        void saveReminderToBackend({
          category: backendCategory,
          title: cleanName,
          scheduledTime: cleanTime || '09:00',
          recurrence: cleanFreq.toLowerCase().includes('hour') ? { type: 'interval_hours', intervalHours: 2 } : { type: 'daily' },
          active: true,
          dosageConfirmed: category === 'medication' ? dosageConfirmed : false,
        }).catch(() => {})
      }
      setAdding(false)
      setSavedNote('Reminder added.')
    }
  }

  function handleElderlyResponse(reminder: Reminder, response: 'completed' | 'not_completed' | 'snoozed') {
    const snoozeMinutes = response === 'snoozed' ? 15 : undefined
    respondToReminder(reminder.id, response, snoozeMinutes)
    const label =
      response === 'completed'
        ? `${reminder.name} marked completed.`
        : response === 'not_completed'
          ? `${reminder.name} marked not completed.`
          : `${reminder.name} snoozed for 15 minutes.`
    setSavedNote(label)
    if (session?.role === 'senior') {
      void respondToReminderOnBackend({
        reminderId: reminder.id,
        occurrenceId: reminder.lastOccurrenceId ?? undefined,
        title: reminder.name,
        response,
        snoozeMinutes,
      }).catch(() => {})
    }
  }

  return (
    <div className="pp-detail-section">
      <h2 id="profile-section-title" className="pp-detail-title">My Reminders</h2>
      <p className="pp-detail-desc">Tap a reminder status to pause or activate it, or record your response anytime.</p>
      {savedNote && <div className="pp-status-banner" role="status">{savedNote}</div>}

      <div className="pp-reminder-list">
        {reminders.map((r) => (
          <div className="pp-reminder-item" key={r.id} style={{ flexWrap: 'wrap', gap: '10px' }}>
            <span className="pp-reminder-icon">{categoryIcon[r.category] ?? Icons.reminder}</span>
            <div className="pp-reminder-body">
              <strong>{r.name}</strong>
              <small>
                {REMINDER_CATEGORY_LABELS[r.category] ?? 'Other'}
                {r.time ? ` · ${r.time}` : ''} · {r.frequency}
                {r.lastResponse && r.lastResponse !== 'pending' ? ` · ${r.lastResponse.replace('_', ' ')}` : ''}
              </small>
            </div>
            <div className="pp-reminder-controls">
              <button
                type="button"
                className={`pp-reminder-status pp-toggle-pill ${r.active ? 'active' : 'paused'}`}
                aria-pressed={r.active}
                onClick={() => toggleReminder(r.id)}
              >
                {r.active ? 'Active' : 'Paused'}
              </button>
              <button
                type="button"
                className="pp-icon-action"
                onClick={() => startEdit(r)}
                aria-label={`Edit ${r.name}`}
                title="Edit reminder"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 20h9" />
                  <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                </svg>
              </button>
              <button type="button" className="pp-text-action pp-text-danger" onClick={() => {
                removeReminder(r.id)
                setSavedNote(`${r.name} removed.`)
              }}>
                Remove
              </button>
            </div>
            {r.active && (
              <div className="pp-action-row" style={{ width: '100%', flexWrap: 'wrap', gap: '6px' }}>
                <button type="button" className="pp-action-btn pp-action-primary" onClick={() => handleElderlyResponse(r, 'completed')}>
                  ✅ Completed
                </button>
                <button type="button" className="pp-action-btn pp-action-secondary" onClick={() => handleElderlyResponse(r, 'not_completed')}>
                  ❌ Not Completed
                </button>
                <button type="button" className="pp-action-btn pp-action-secondary" onClick={() => handleElderlyResponse(r, 'snoozed')}>
                  ⏰ Remind Later
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      <button type="button" className="pp-action-btn" onClick={startAdd}>Add reminder</button>

      {(adding || editingId) && (
        <div
          className="pp-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pp-reminder-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setAdding(false)
              setEditingId(null)
            }
          }}
        >
          <form className="pp-modal-card pp-edit-form" onSubmit={handleSubmit}>
            <div className="pp-modal-header">
              <strong id="pp-reminder-modal-title">{editingId ? 'Edit reminder' : 'New reminder'}</strong>
              <button
                type="button"
                className="pp-modal-close"
                aria-label="Close"
                onClick={() => { setAdding(false); setEditingId(null) }}
              >
                ×
              </button>
            </div>
            <label className="pp-field">
              <span>Reminder name</span>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Evening medicine" required />
            </label>
            <div className="pp-field-row">
              <label className="pp-field">
                <span>Time</span>
                <input value={time} onChange={(e) => setTime(e.target.value)} placeholder="e.g. 8:00 PM" />
              </label>
              <label className="pp-field">
                <span>Frequency</span>
                <input value={frequency} onChange={(e) => setFrequency(e.target.value)} placeholder="e.g. Daily" required />
              </label>
            </div>
            <label className="pp-field">
              <span>Category</span>
              <select value={category} onChange={(e) => setCategory(e.target.value as Reminder['category'])}>
                {REMINDER_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>{REMINDER_CATEGORY_LABELS[cat]}</option>
                ))}
              </select>
            </label>
            {category === 'medication' && (
              <label className="pp-field" style={{ flexDirection: 'row', alignItems: 'center', gap: '8px' }}>
                <input
                  type="checkbox"
                  checked={dosageConfirmed}
                  onChange={(e) => setDosageConfirmed(e.target.checked)}
                />
                <span>I confirm this medication schedule and dosage (Swayam never changes dosages).</span>
              </label>
            )}
            <div className="pp-action-row">
              <button type="submit" className="pp-action-btn">{editingId ? 'Save reminder' : 'Add reminder'}</button>
              <button type="button" className="pp-action-btn pp-action-secondary" onClick={() => { setAdding(false); setEditingId(null) }}>
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════
   D. WELL-BEING PREFERENCES
   ═══════════════════════════════════════════════════════════ */
function WellbeingPrefsSection() {
  const p = useProfileStore()
  const [editing, setEditing] = useState(false)
  const [showReport, setShowReport] = useState(false)
  const [savedNote, setSavedNote] = useState('')
  const [conversationStyle, setConversationStyle] = useState(p.conversationStyle)
  const [emotionalCheckinFreq, setEmotionalCheckinFreq] = useState(p.emotionalCheckinFreq)
  const [topicsText, setTopicsText] = useState(p.topicsEnjoyed.join(', '))
  const [activitiesText, setActivitiesText] = useState(p.activitiesEnjoyed.join(', '))
  const [socialPref, setSocialPref] = useState(p.socialPref)
  const [comfortPref, setComfortPref] = useState(p.comfortPref)
  const [aiPersonality, setAiPersonality] = useState(p.aiPersonality)
  const [personalNotes, setPersonalNotes] = useState(p.personalNotes)

  function openEdit() {
    setConversationStyle(p.conversationStyle)
    setEmotionalCheckinFreq(p.emotionalCheckinFreq)
    setTopicsText(p.topicsEnjoyed.join(', '))
    setActivitiesText(p.activitiesEnjoyed.join(', '))
    setSocialPref(p.socialPref)
    setComfortPref(p.comfortPref)
    setAiPersonality(p.aiPersonality)
    setPersonalNotes(p.personalNotes)
    setSavedNote('')
    setEditing(true)
  }

  function handleSave(event: React.FormEvent) {
    event.preventDefault()
    p.updateWellbeingPrefs({
      conversationStyle: conversationStyle.trim() || p.conversationStyle,
      emotionalCheckinFreq: emotionalCheckinFreq.trim() || p.emotionalCheckinFreq,
      topicsEnjoyed: topicsText.split(',').map((s) => s.trim()).filter(Boolean),
      activitiesEnjoyed: activitiesText.split(',').map((s) => s.trim()).filter(Boolean),
      socialPref: socialPref.trim(),
      comfortPref: comfortPref.trim(),
      aiPersonality: aiPersonality.trim() || p.aiPersonality,
      personalNotes: personalNotes.trim(),
    })
    setEditing(false)
    setSavedNote('Well-being preferences saved.')
  }

  return (
    <div className="pp-detail-section">
      <h2 id="profile-section-title" className="pp-detail-title">Well-being preferences</h2>
      <p className="pp-detail-desc">Help Swayam understand how you prefer to be supported.</p>
      {savedNote && <div className="pp-status-banner" role="status">{savedNote}</div>}

      {editing ? (
        <form className="pp-edit-form" onSubmit={handleSave}>
          <label className="pp-field">
            <span>Conversation style</span>
            <input value={conversationStyle} onChange={(e) => setConversationStyle(e.target.value)} />
          </label>
          <label className="pp-field">
            <span>Emotional check-in frequency</span>
            <select value={emotionalCheckinFreq} onChange={(e) => setEmotionalCheckinFreq(e.target.value)}>
              <option value="Once in the morning">Once in the morning</option>
              <option value="Once in the morning, once in evening">Once in the morning, once in evening</option>
              <option value="Only when I ask">Only when I ask</option>
            </select>
          </label>
          <label className="pp-field">
            <span>Topics you enjoy (comma separated)</span>
            <input value={topicsText} onChange={(e) => setTopicsText(e.target.value)} />
          </label>
          <label className="pp-field">
            <span>Activities you enjoy (comma separated)</span>
            <input value={activitiesText} onChange={(e) => setActivitiesText(e.target.value)} />
          </label>
          <label className="pp-field">
            <span>Social preferences</span>
            <input value={socialPref} onChange={(e) => setSocialPref(e.target.value)} />
          </label>
          <label className="pp-field">
            <span>Comfort preferences</span>
            <input value={comfortPref} onChange={(e) => setComfortPref(e.target.value)} />
          </label>
          <label className="pp-field">
            <span>AI personality</span>
            <input value={aiPersonality} onChange={(e) => setAiPersonality(e.target.value)} />
          </label>
          <label className="pp-field">
            <span>Personal notes</span>
            <textarea rows={3} value={personalNotes} onChange={(e) => setPersonalNotes(e.target.value)} />
          </label>
          <div className="pp-action-row">
            <button type="submit" className="pp-action-btn">Save preferences</button>
            <button type="button" className="pp-action-btn pp-action-secondary" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </form>
      ) : (
        <>
          <div className="pp-info-grid">
            <InfoRow label="Conversation style" value={p.conversationStyle} />
            <InfoRow label="Emotional check-in frequency" value={p.emotionalCheckinFreq} />
            <InfoRow label="Topics you enjoy" value={p.topicsEnjoyed.join(', ') || 'Not set'} />
            <InfoRow label="Activities you enjoy" value={p.activitiesEnjoyed.join(', ') || 'Not set'} />
            <InfoRow label="Social preferences" value={p.socialPref || 'Not set'} />
            <InfoRow label="Comfort preferences" value={p.comfortPref || 'Not set'} />
            <InfoRow label="AI personality" value={p.aiPersonality} />
            <InfoRow label="Personal notes" value={p.personalNotes || 'Not set'} />
          </div>

          <div className="pp-section-label" style={{ marginTop: 28 }}>My well-being this week</div>
          <div className="pp-wb-overview-card">
            <div className="pp-wb-mood-row">
              <span>This week</span>
              <strong className="pp-wb-mood-value">{p.wellbeing.weekMood}</strong>
            </div>
            <div className="pp-wb-stats-row">
              <div><strong>{p.wellbeing.moodTrendDays}</strong><small>Day mood trend</small></div>
              <div><strong>{p.wellbeing.dailyCheckins}</strong><small>Daily check-ins</small></div>
              <div><strong>{p.wellbeing.remindersAcknowledged}</strong><small>Reminders done</small></div>
            </div>
            <button
              type="button"
              className="pp-action-btn pp-action-secondary"
              style={{ marginTop: 14 }}
              aria-expanded={showReport}
              onClick={() => setShowReport((open) => !open)}
            >
              {showReport ? 'Hide weekly report' : 'View weekly report →'}
            </button>
            {showReport && (
              <div className="pp-report-box">
                <p><strong>Your activity this week:</strong> You checked in {p.wellbeing.dailyCheckins} times and acknowledged {p.wellbeing.remindersAcknowledged} reminders at your own pace.</p>
                <p><strong>Routine consistency:</strong> Morning and evening check-ins stayed calm and regular across {p.wellbeing.moodTrendDays} days.</p>
              </div>
            )}
          </div>
          <button type="button" className="pp-action-btn" onClick={openEdit}>Edit preferences</button>
        </>
      )}
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════
   E. HEALTH INFORMATION (OPTIONAL)
   ═══════════════════════════════════════════════════════════ */
function HealthSection({ embedded = false }: { embedded?: boolean }) {
  const p = useProfileStore()
  const [editing, setEditing] = useState(false)
  const [savedNote, setSavedNote] = useState('')
  const [form, setForm] = useState({
    allergies: p.allergies,
    healthConditions: p.healthConditions,
    mobility: p.mobility,
    dietaryPrefs: p.dietaryPrefs,
    doctorContact: p.doctorContact,
    emergencyContact: p.emergencyContact,
    accessibilityNeeds: p.accessibilityNeeds,
  })

  function openEdit() {
    setForm({
      allergies: p.allergies,
      healthConditions: p.healthConditions,
      mobility: p.mobility,
      dietaryPrefs: p.dietaryPrefs,
      doctorContact: p.doctorContact,
      emergencyContact: p.emergencyContact,
      accessibilityNeeds: p.accessibilityNeeds,
    })
    setSavedNote('')
    setEditing(true)
  }

  function handleSave(event: React.FormEvent) {
    event.preventDefault()
    p.updateHealth({
      allergies: form.allergies.trim(),
      healthConditions: form.healthConditions.trim(),
      mobility: form.mobility.trim(),
      dietaryPrefs: form.dietaryPrefs.trim(),
      doctorContact: form.doctorContact.trim(),
      emergencyContact: form.emergencyContact.trim(),
      accessibilityNeeds: form.accessibilityNeeds.trim(),
    })
    setEditing(false)
    setSavedNote('Health & care preferences saved.')
  }

  return (
    <div className="pp-detail-section">
      <h2 id={embedded ? undefined : 'profile-section-title'} className="pp-detail-title">Health & care preferences</h2>
      <p className="pp-detail-desc">Optional. Only information that helps with reminders or accessibility.</p>
      <div className="pp-privacy-notice">
        <span className="pp-privacy-icon">{Icons.privacy}</span>
        Sensitive health details are not automatically shared with guardians.
      </div>
      {savedNote && <div className="pp-status-banner" role="status">{savedNote}</div>}

      {editing ? (
        <form className="pp-edit-form" onSubmit={handleSave}>
          <label className="pp-field">
            <span>Allergies</span>
            <input value={form.allergies} onChange={(e) => setForm({ ...form, allergies: e.target.value })} placeholder="Optional" />
          </label>
          <label className="pp-field">
            <span>Health conditions</span>
            <input value={form.healthConditions} onChange={(e) => setForm({ ...form, healthConditions: e.target.value })} placeholder="Optional" />
          </label>
          <label className="pp-field">
            <span>Mobility considerations</span>
            <input value={form.mobility} onChange={(e) => setForm({ ...form, mobility: e.target.value })} placeholder="e.g. Prefers seated stretches" />
          </label>
          <label className="pp-field">
            <span>Dietary preferences</span>
            <input value={form.dietaryPrefs} onChange={(e) => setForm({ ...form, dietaryPrefs: e.target.value })} placeholder="e.g. Low salt, vegetarian" />
          </label>
          <label className="pp-field">
            <span>Doctor / clinic contact</span>
            <input value={form.doctorContact} onChange={(e) => setForm({ ...form, doctorContact: e.target.value })} placeholder="Optional" />
          </label>
          <label className="pp-field">
            <span>Emergency contact</span>
            <input value={form.emergencyContact} onChange={(e) => setForm({ ...form, emergencyContact: e.target.value })} placeholder="Optional" />
          </label>
          <label className="pp-field">
            <span>Accessibility needs</span>
            <input value={form.accessibilityNeeds} onChange={(e) => setForm({ ...form, accessibilityNeeds: e.target.value })} placeholder="e.g. Large text, slower speech" />
          </label>
          <div className="pp-action-row">
            <button type="submit" className="pp-action-btn">Save health info</button>
            <button type="button" className="pp-action-btn pp-action-secondary" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </form>
      ) : (
        <>
          <div className="pp-info-grid">
            <InfoRow label="Allergies" value={p.allergies || 'Not set'} />
            <InfoRow label="Health conditions" value={p.healthConditions || 'Not set'} />
            <InfoRow label="Mobility considerations" value={p.mobility || 'Not set'} />
            <InfoRow label="Dietary preferences" value={p.dietaryPrefs || 'Not set'} />
            <InfoRow label="Doctor / clinic contact" value={p.doctorContact || 'Not set'} />
            <InfoRow label="Emergency contact" value={p.emergencyContact || 'Not set'} />
            <InfoRow label="Accessibility needs" value={p.accessibilityNeeds || 'Not set'} />
          </div>
          <button type="button" className="pp-action-btn" onClick={openEdit}>Edit health info</button>
        </>
      )}
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════
   F. FAMILY & GUARDIANS
   ═══════════════════════════════════════════════════════════ */
function GuardiansSection() {
  const { guardians, addGuardian, toggleGuardianConnection, setPrimaryGuardian, removeGuardian } = useProfileStore()
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [relationship, setRelationship] = useState('')
  const [role, setRole] = useState<'primary' | 'family'>('family')
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null)
  const [savedNote, setSavedNote] = useState('')

  function handleAdd(event: React.FormEvent) {
    event.preventDefault()
    if (!name.trim() || !relationship.trim()) return
    addGuardian({
      name: name.trim(),
      relationship: relationship.trim(),
      role,
      connected: true,
    })
    setName('')
    setRelationship('')
    setRole('family')
    setAdding(false)
    setSavedNote('Trusted person added.')
  }

  return (
    <div className="pp-detail-section">
      <h2 id="profile-section-title" className="pp-detail-title">My Trusted People</h2>
      <p className="pp-detail-desc">People connected to your companion and what they can access.</p>
      {savedNote && <div className="pp-status-banner" role="status">{savedNote}</div>}

      <div className="pp-guardian-list">
        {guardians.map((g) => (
          <div className="pp-guardian-card" key={g.id}>
            <div className="pp-guardian-avatar">
              {g.photoUrl
                ? <img src={g.photoUrl} alt="" className="pp-guardian-avatar-img" />
                : <span className="pp-guardian-initials">{g.name.charAt(0)}</span>
              }
            </div>
            <div className="pp-guardian-info">
              <strong>{g.name} — {g.relationship}</strong>
              <small>{g.role === 'primary' ? 'Primary guardian' : 'Family contact'}</small>
              <div className="pp-guardian-actions">
                <button
                  type="button"
                  className={`pp-reminder-status pp-toggle-pill ${g.connected ? 'active' : 'paused'}`}
                  aria-pressed={g.connected}
                  onClick={() => toggleGuardianConnection(g.id)}
                >
                  {g.connected ? 'Connected' : 'Paused'}
                </button>
                {g.role !== 'primary' && (
                  <button type="button" className="pp-text-action" onClick={() => {
                    setPrimaryGuardian(g.id)
                    setSavedNote(`${g.name} set as primary guardian.`)
                  }}>
                    Make primary
                  </button>
                )}
                <button type="button" className="pp-text-action pp-text-danger" onClick={() => setConfirmRemoveId(g.id)}>
                  Remove
                </button>
              </div>
              {confirmRemoveId === g.id && (
                <div className="pp-confirm-box">
                  <span>Remove {g.name} from trusted people?</span>
                  <div className="pp-action-row">
                    <button type="button" className="pp-action-btn pp-action-danger" onClick={() => {
                      removeGuardian(g.id)
                      setConfirmRemoveId(null)
                      setSavedNote(`${g.name} removed.`)
                    }}>
                      Confirm remove
                    </button>
                    <button type="button" className="pp-action-btn pp-action-secondary" onClick={() => setConfirmRemoveId(null)}>
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* What guardian can / cannot see */}
      <div className="pp-access-cards">
        <div className="pp-access-card pp-access-allowed">
          <strong>Guardian can see</strong>
          <ul>
            <li>Weekly well-being summaries</li>
            <li>Mood trends</li>
            <li>Reminder completion</li>
            <li>Sleep check-ins</li>
          </ul>
        </div>
        <div className="pp-access-card pp-access-denied">
          <strong>Guardian cannot see</strong>
          <ul>
            <li>Private conversations</li>
            <li>Raw voice recordings</li>
            <li>Unshared emotional discussions</li>
            <li>Restricted personal information</li>
          </ul>
        </div>
      </div>

      {adding ? (
        <form className="pp-edit-form" onSubmit={handleAdd}>
          <strong>Add trusted person</strong>
          <label className="pp-field">
            <span>Name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Meera" required />
          </label>
          <div className="pp-field-row">
            <label className="pp-field">
              <span>Relationship</span>
              <input value={relationship} onChange={(e) => setRelationship(e.target.value)} placeholder="e.g. Niece" required />
            </label>
            <label className="pp-field">
              <span>Role</span>
              <select value={role} onChange={(e) => setRole(e.target.value as 'primary' | 'family')}>
                <option value="family">Family contact</option>
                <option value="primary">Primary guardian</option>
              </select>
            </label>
          </div>
          <div className="pp-action-row">
            <button type="submit" className="pp-action-btn">Save trusted person</button>
            <button type="button" className="pp-action-btn pp-action-secondary" onClick={() => setAdding(false)}>Cancel</button>
          </div>
        </form>
      ) : (
        <button type="button" className="pp-action-btn" onClick={() => { setSavedNote(''); setAdding(true) }}>Add guardian</button>
      )}

      <TelegramGuardianCard />
      <GuardianReminderDashboard />
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════
   G. AI COMPANION PREFERENCES
   ═══════════════════════════════════════════════════════════ */
function AIPrefsSection({ embedded = false }: { embedded?: boolean }) {
  const p = useProfileStore()
  const [editing, setEditing] = useState(false)
  const [savedNote, setSavedNote] = useState('')
  const [conversationStyle, setConversationStyle] = useState(p.conversationStyle)
  const [aiPersonality, setAiPersonality] = useState(p.aiPersonality)
  const [speechSpeed, setSpeechSpeed] = useState<SpeechSpeed>(p.speechSpeed)
  const [responseStyle, setResponseStyle] = useState<ResponseStyle>(p.responseStyle)
  const [reminderTone, setReminderTone] = useState<ReminderTone>(p.reminderTone)
  const [repeatInstructions, setRepeatInstructions] = useState(p.repeatInstructions)
  const [interactionMode, setInteractionMode] = useState<InteractionMode>(p.interactionMode)

  function openEdit() {
    setConversationStyle(p.conversationStyle)
    setAiPersonality(p.aiPersonality)
    setSpeechSpeed(p.speechSpeed)
    setResponseStyle(p.responseStyle)
    setReminderTone(p.reminderTone)
    setRepeatInstructions(p.repeatInstructions)
    setInteractionMode(p.interactionMode)
    setSavedNote('')
    setEditing(true)
  }

  function handleSave(event: React.FormEvent) {
    event.preventDefault()
    p.updateAIPrefs({
      conversationStyle: conversationStyle.trim() || p.conversationStyle,
      aiPersonality: aiPersonality.trim() || p.aiPersonality,
      speechSpeed,
      responseStyle,
      reminderTone,
      repeatInstructions,
      interactionMode,
    })
    setEditing(false)
    setSavedNote('AI companion preferences saved.')
  }

  return (
    <div className="pp-detail-section">
      <h2 id={embedded ? undefined : 'profile-section-title'} className="pp-detail-title">AI companion preferences</h2>
      <p className="pp-detail-desc">Help Swayam communicate the way you like.</p>
      {savedNote && <div className="pp-status-banner" role="status">{savedNote}</div>}

      {editing ? (
        <form className="pp-edit-form" onSubmit={handleSave}>
          <label className="pp-field">
            <span>Conversation style</span>
            <input value={conversationStyle} onChange={(e) => setConversationStyle(e.target.value)} />
          </label>
          <label className="pp-field">
            <span>AI personality</span>
            <input value={aiPersonality} onChange={(e) => setAiPersonality(e.target.value)} />
          </label>
          <div className="pp-field-row">
            <label className="pp-field">
              <span>Speech speed</span>
              <select value={speechSpeed} onChange={(e) => setSpeechSpeed(e.target.value as SpeechSpeed)}>
                <option value="slow">Slow</option>
                <option value="normal">Normal</option>
              </select>
            </label>
            <label className="pp-field">
              <span>Response style</span>
              <select value={responseStyle} onChange={(e) => setResponseStyle(e.target.value as ResponseStyle)}>
                <option value="short">Short answers</option>
                <option value="detailed">Detailed answers</option>
              </select>
            </label>
          </div>
          <div className="pp-field-row">
            <label className="pp-field">
              <span>Reminder tone</span>
              <select value={reminderTone} onChange={(e) => setReminderTone(e.target.value as ReminderTone)}>
                <option value="gentle">Gentle</option>
                <option value="cheerful">Cheerful</option>
                <option value="calm">Calm</option>
              </select>
            </label>
            <label className="pp-field">
              <span>Interaction mode</span>
              <select value={interactionMode} onChange={(e) => setInteractionMode(e.target.value as InteractionMode)}>
                <option value="voice">Voice only</option>
                <option value="voice-text">Voice + Text</option>
              </select>
            </label>
          </div>
          <label className="pp-check-row">
            <input type="checkbox" checked={repeatInstructions} onChange={(e) => setRepeatInstructions(e.target.checked)} />
            <span>Repeat important instructions</span>
          </label>
          <div className="pp-action-row">
            <button type="submit" className="pp-action-btn">Save preferences</button>
            <button type="button" className="pp-action-btn pp-action-secondary" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </form>
      ) : (
        <>
          <div className="pp-info-grid">
            <InfoRow label="Conversation style" value={p.conversationStyle} />
            <InfoRow label="AI personality" value={p.aiPersonality} />
            <InfoRow label="Speech speed" value={p.speechSpeed === 'slow' ? 'Slow' : 'Normal'} />
            <InfoRow label="Response style" value={p.responseStyle === 'short' ? 'Short answers' : 'Detailed answers'} />
            <InfoRow label="Reminder tone" value={p.reminderTone.charAt(0).toUpperCase() + p.reminderTone.slice(1)} />
            <InfoRow label="Repeat instructions" value={p.repeatInstructions ? 'Enabled' : 'Disabled'} />
            <InfoRow label="Interaction mode" value={p.interactionMode === 'voice' ? 'Voice only' : 'Voice + Text'} />
          </div>
          <button type="button" className="pp-action-btn" onClick={openEdit}>Edit preferences</button>
        </>
      )}
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════
   H. PRIVACY & SHARING
   ═══════════════════════════════════════════════════════════ */
function PrivacySection({ embedded = false }: { embedded?: boolean }) {
  const { guardians, sharingPermissions, toggleSharingPermission, revokeAllGuardianSharing } = useProfileStore()
  const primary = guardians.find((g) => g.role === 'primary')
  const [confirmRevoke, setConfirmRevoke] = useState(false)
  const [savedNote, setSavedNote] = useState('')

  return (
    <div className="pp-detail-section">
      <h2 id={embedded ? undefined : 'profile-section-title'} className="pp-detail-title">Privacy & sharing</h2>
      <p className="pp-detail-desc">Tap any category below to allow or stop sharing.</p>
      {savedNote && <div className="pp-status-banner" role="status">{savedNote}</div>}

      {primary && (
        <div className="pp-connected-guardian">
          <span className="pp-cg-label">Connected guardian</span>
          <strong>{primary.name} · {primary.relationship} ({primary.connected ? 'Connected' : 'Access revoked'})</strong>
        </div>
      )}

      <div className="pp-sharing-list">
        {sharingPermissions.map((sp) => (
          <button
            type="button"
            className="pp-sharing-row pp-sharing-toggle"
            key={sp.key}
            aria-pressed={sp.allowed}
            onClick={() => {
              toggleSharingPermission(sp.key)
              setSavedNote(`${sp.label} updated.`)
            }}
          >
            <span className="pp-sharing-name">{sp.label}</span>
            <span className={`pp-sharing-badge ${sp.allowed ? 'allowed' : 'denied'}`}>
              {sp.allowed ? 'Allowed' : 'Not shared'}
            </span>
          </button>
        ))}
      </div>

      {confirmRevoke ? (
        <div className="pp-confirm-box">
          <span>Stop all guardian sharing right now? You can turn categories back on anytime.</span>
          <div className="pp-action-row">
            <button
              type="button"
              className="pp-action-btn pp-action-danger"
              onClick={() => {
                revokeAllGuardianSharing()
                setConfirmRevoke(false)
                setSavedNote('All guardian sharing has been revoked.')
              }}
            >
              Confirm revoke
            </button>
            <button type="button" className="pp-action-btn pp-action-secondary" onClick={() => setConfirmRevoke(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="pp-action-row">
          <button type="button" className="pp-action-btn pp-action-danger" onClick={() => setConfirmRevoke(true)}>
            Revoke guardian access
          </button>
        </div>
      )}
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════
   I. ACCESSIBILITY
   ═══════════════════════════════════════════════════════════ */
function AccessibilitySection({ setLocale, embedded = false }: { setLocale: (l: Locale) => void; embedded?: boolean }) {
  const p = useProfileStore()
  const locale = useAppStore((s) => s.locale)
  const [editing, setEditing] = useState(false)
  const [savedNote, setSavedNote] = useState('')
  const [speechSpeed, setSpeechSpeed] = useState<SpeechSpeed>(p.speechSpeed)
  const [textSize, setTextSize] = useState<TextSize>(p.textSize)
  const [interactionMode, setInteractionMode] = useState<InteractionMode>(p.interactionMode)
  const [responseStyle, setResponseStyle] = useState<ResponseStyle>(p.responseStyle)
  const [reminderTone, setReminderTone] = useState<ReminderTone>(p.reminderTone)
  const [repeatInstructions, setRepeatInstructions] = useState(p.repeatInstructions)

  function openEdit() {
    setSpeechSpeed(p.speechSpeed)
    setTextSize(p.textSize)
    setInteractionMode(p.interactionMode)
    setResponseStyle(p.responseStyle)
    setReminderTone(p.reminderTone)
    setRepeatInstructions(p.repeatInstructions)
    setSavedNote('')
    setEditing(true)
  }

  function handleLanguageChange(nextLocale: Locale) {
    setLocale(nextLocale)
    p.updateAIPrefs({ preferredLanguage: localeToLanguageName[nextLocale] })
    setSavedNote(`Language changed to ${localeToLanguageName[nextLocale]}.`)
  }

  function handleSave(event: React.FormEvent) {
    event.preventDefault()
    p.updateAIPrefs({
      speechSpeed,
      textSize,
      interactionMode,
      responseStyle,
      reminderTone,
      repeatInstructions,
    })
    setEditing(false)
    setSavedNote('Accessibility settings saved.')
  }

  return (
    <div className="pp-detail-section">
      <h2 id={embedded ? undefined : 'profile-section-title'} className="pp-detail-title">Accessibility</h2>
      <p className="pp-detail-desc">Make Swayam comfortable for you.</p>
      {savedNote && <div className="pp-status-banner" role="status">{savedNote}</div>}

      <div className="pp-lang-switcher">
        <label htmlFor="pp-lang-select">Change language</label>
        <select id="pp-lang-select" value={locale} onChange={(e) => handleLanguageChange(e.target.value as Locale)}>
          <option value="en">English</option>
          <option value="hi">हिन्दी</option>
          <option value="mr">मराठी</option>
          <option value="kn">ಕನ್ನಡ</option>
        </select>
      </div>

      {editing ? (
        <form className="pp-edit-form" onSubmit={handleSave}>
          <div className="pp-field-row">
            <label className="pp-field">
              <span>Speech speed</span>
              <select value={speechSpeed} onChange={(e) => setSpeechSpeed(e.target.value as SpeechSpeed)}>
                <option value="slow">Slow</option>
                <option value="normal">Normal</option>
              </select>
            </label>
            <label className="pp-field">
              <span>Text size</span>
              <select value={textSize} onChange={(e) => setTextSize(e.target.value as TextSize)}>
                <option value="medium">Medium</option>
                <option value="large">Large</option>
                <option value="extra-large">Extra large</option>
              </select>
            </label>
          </div>
          <div className="pp-field-row">
            <label className="pp-field">
              <span>Interaction mode</span>
              <select value={interactionMode} onChange={(e) => setInteractionMode(e.target.value as InteractionMode)}>
                <option value="voice">Voice only</option>
                <option value="voice-text">Voice + Text</option>
              </select>
            </label>
            <label className="pp-field">
              <span>Response style</span>
              <select value={responseStyle} onChange={(e) => setResponseStyle(e.target.value as ResponseStyle)}>
                <option value="short">Short</option>
                <option value="detailed">Detailed</option>
              </select>
            </label>
          </div>
          <label className="pp-field">
            <span>Reminder tone</span>
            <select value={reminderTone} onChange={(e) => setReminderTone(e.target.value as ReminderTone)}>
              <option value="gentle">Gentle</option>
              <option value="cheerful">Cheerful</option>
              <option value="calm">Calm</option>
            </select>
          </label>
          <label className="pp-check-row">
            <input type="checkbox" checked={repeatInstructions} onChange={(e) => setRepeatInstructions(e.target.checked)} />
            <span>Repeat important instructions</span>
          </label>
          <div className="pp-action-row">
            <button type="submit" className="pp-action-btn">Save accessibility</button>
            <button type="button" className="pp-action-btn pp-action-secondary" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </form>
      ) : (
        <>
          <div className="pp-info-grid">
            <InfoRow label="Language" value={p.preferredLanguage} />
            <InfoRow label="Speech speed" value={p.speechSpeed === 'slow' ? 'Slow' : 'Normal'} />
            <InfoRow label="Text size" value={p.textSize.charAt(0).toUpperCase() + p.textSize.slice(1)} />
            <InfoRow label="Interaction mode" value={p.interactionMode === 'voice' ? 'Voice only' : 'Voice + Text'} />
            <InfoRow label="Response style" value={p.responseStyle === 'short' ? 'Short' : 'Detailed'} />
            <InfoRow label="Reminder tone" value={p.reminderTone.charAt(0).toUpperCase() + p.reminderTone.slice(1)} />
            <InfoRow label="Repeat instructions" value={p.repeatInstructions ? 'Enabled' : 'Disabled'} />
          </div>
          <button type="button" className="pp-action-btn" onClick={openEdit}>Edit accessibility settings</button>
        </>
      )}
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════
   J. ACTIVITIES & EXERCISES
   ═══════════════════════════════════════════════════════════ */
function ActivitiesSection() {
  const { activities, addActivity, moveActivity, removeActivity } = useProfileStore()
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState('')
  const [duration, setDuration] = useState('00:30')

  function handleAdd(event: React.FormEvent) {
    event.preventDefault()
    if (!name.trim()) return
    addActivity(name, duration)
    setName('')
    setDuration('00:30')
  }

  return (
    <div className="pp-detail-section">
      <div className="pp-activities-header">
        <h2 id="profile-section-title" className="pp-detail-title">Activities & exercises</h2>
        <button type="button" className="pp-edit-link" onClick={() => setEditing((v) => !v)}>
          {editing ? 'Done' : 'Edit →'}
        </button>
      </div>
      <p className="pp-detail-desc">Simple, reviewed movement ideas. Animated demos coming soon.</p>
      <div className="pp-activity-list">
        {activities.map((a, idx) => (
          <div className="pp-activity-card" key={a.id}>
            <div className="pp-activity-thumb">
              {/* Video placeholder — animated content to be added later */}
              <div className="pp-activity-placeholder">
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <polygon points="5 3 19 12 5 21 5 3" />
                </svg>
              </div>
            </div>
            <div className="pp-activity-info">
              <strong>{a.name}</strong>
              <small>{a.duration}</small>
            </div>
            {editing && (
              <div className="pp-activity-actions">
                <button type="button" className="pp-mini-btn" aria-label={`Move ${a.name} up`} disabled={idx === 0} onClick={() => moveActivity(a.id, 'up')}>↑</button>
                <button type="button" className="pp-mini-btn" aria-label={`Move ${a.name} down`} disabled={idx === activities.length - 1} onClick={() => moveActivity(a.id, 'down')}>↓</button>
                <button type="button" className="pp-mini-btn pp-text-danger" aria-label={`Remove ${a.name}`} onClick={() => removeActivity(a.id)}>×</button>
              </div>
            )}
          </div>
        ))}
      </div>

      {editing && (
        <form className="pp-edit-form" style={{ marginTop: 16 }} onSubmit={handleAdd}>
          <strong>Add activity</strong>
          <div className="pp-field-row">
            <label className="pp-field">
              <span>Activity name</span>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Wrist circles" required />
            </label>
            <label className="pp-field">
              <span>Duration</span>
              <input value={duration} onChange={(e) => setDuration(e.target.value)} placeholder="00:30" />
            </label>
          </div>
          <button type="submit" className="pp-action-btn">Add activity</button>
        </form>
      )}
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════
   K. SETTINGS (with collapsible sidebar for secondary items)
   ═══════════════════════════════════════════════════════════ */
type SettingsTab = 'personal' | 'health' | 'aiPrefs' | 'privacy' | 'accessibility' | 'app'
type AppPanelKey = 'phone' | 'notifications' | 'permissions' | 'help' | 'about' | 'terms' | null

const settingsSidebarItems: Array<{ key: SettingsTab; label: string; icon: React.ReactNode }> = [
  { key: 'personal', label: 'Personal details', icon: Icons.person },
  { key: 'health', label: 'Health & care', icon: Icons.health },
  { key: 'aiPrefs', label: 'AI preferences', icon: Icons.ai },
  { key: 'privacy', label: 'Privacy & sharing', icon: Icons.privacy },
  { key: 'accessibility', label: 'Accessibility', icon: Icons.accessibility },
  { key: 'app', label: 'App & account', icon: Icons.settings },
]

function SettingsSection({ t, setLocale }: { t: Record<string, string>; setLocale: (l: Locale) => void }) {
  const [activeTab, setActiveTab] = useState<SettingsTab>('personal')
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const currentItem = settingsSidebarItems.find((item) => item.key === activeTab)

  function selectTab(tab: SettingsTab) {
    setActiveTab(tab)
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setSidebarOpen(false)
    }
  }

  return (
    <div className="pp-detail-section pp-settings-shell">
      <div className="pp-settings-topbar">
        <h2 id="profile-section-title" className="pp-detail-title">Settings</h2>
        <button
          type="button"
          className="pp-sidebar-toggle"
          aria-expanded={sidebarOpen}
          aria-controls="pp-settings-sidebar"
          onClick={() => setSidebarOpen((open) => !open)}
        >
          <PIcon size={18}>
            <line x1="3" y1="6" x2="21" y2="6" />
            <line x1="3" y1="12" x2="21" y2="12" />
            <line x1="3" y1="18" x2="21" y2="18" />
          </PIcon>
          <span>{sidebarOpen ? 'Hide menu' : currentItem?.label ?? 'Menu'}</span>
        </button>
      </div>

      <div className={`pp-settings-layout ${sidebarOpen ? 'sidebar-open' : 'sidebar-collapsed'}`}>
        {sidebarOpen && (
          <aside id="pp-settings-sidebar" className="pp-settings-sidebar" aria-label="Settings sections">
            {settingsSidebarItems.map((item) => (
              <button
                type="button"
                key={item.key}
                className={`pp-sidebar-item ${activeTab === item.key ? 'active' : ''}`}
                aria-current={activeTab === item.key ? 'page' : undefined}
                onClick={() => selectTab(item.key)}
              >
                <span className="pp-sidebar-icon">{item.icon}</span>
                <span>{item.label}</span>
              </button>
            ))}
          </aside>
        )}

        <div className="pp-settings-content">
          {activeTab === 'personal' && <PersonalSection embedded setLocale={setLocale} />}
          {activeTab === 'health' && <HealthSection embedded />}
          {activeTab === 'aiPrefs' && <AIPrefsSection embedded />}
          {activeTab === 'privacy' && <PrivacySection embedded />}
          {activeTab === 'accessibility' && <AccessibilitySection setLocale={setLocale} embedded />}
          {activeTab === 'app' && <AppAccountPanel t={t} />}
        </div>
      </div>
    </div>
  )
}

function AppAccountPanel({ t }: { t: Record<string, string> }) {
  const p = useProfileStore()
  const [openPanel, setOpenPanel] = useState<AppPanelKey>(null)
  const [phoneDraft, setPhoneDraft] = useState(p.phoneNumber)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [statusMessage, setStatusMessage] = useState('')

  function togglePanel(panel: Exclude<AppPanelKey, null>) {
    if (panel === 'phone') setPhoneDraft(p.phoneNumber)
    setOpenPanel((prev) => (prev === panel ? null : panel))
    setStatusMessage('')
  }

  function savePhone(event: React.FormEvent) {
    event.preventDefault()
    if (!phoneDraft.trim()) return
    p.updatePersonal({ phoneNumber: phoneDraft.trim() })
    setOpenPanel(null)
    setStatusMessage('Phone number updated.')
  }

  async function handleSignOut() {
    if (firebaseServices) {
      await signOutOfSwayam()
    } else {
      setStatusMessage('Signed out of demo session.')
    }
  }

  return (
    <div className="pp-detail-section">
      <h2 className="pp-detail-title">App & account</h2>
      <p className="pp-detail-desc">Manage phone number, notifications, permissions, and account options.</p>
      {statusMessage && <div className="pp-status-banner" role="status">{statusMessage}</div>}

      <div className="pp-settings-list">
        <SettingsRow label="Change phone number" value={p.phoneNumber} expanded={openPanel === 'phone'} onClick={() => togglePanel('phone')} />
        {openPanel === 'phone' && (
          <form className="pp-accordion-panel" onSubmit={savePhone}>
            <label className="pp-field">
              <span>Phone number</span>
              <input value={phoneDraft} onChange={(e) => setPhoneDraft(e.target.value)} placeholder="+91 98765 00000" required />
            </label>
            <div className="pp-action-row">
              <button type="submit" className="pp-action-btn">Save phone</button>
              <button type="button" className="pp-action-btn pp-action-secondary" onClick={() => setOpenPanel(null)}>Cancel</button>
            </div>
          </form>
        )}

        <SettingsRow label="Notification settings" expanded={openPanel === 'notifications'} onClick={() => togglePanel('notifications')} />
        {openPanel === 'notifications' && (
          <div className="pp-accordion-panel">
            <label className="pp-check-row">
              <input type="checkbox" checked={p.notifications.medicationReminders} onChange={(e) => p.updateNotifications({ medicationReminders: e.target.checked })} />
              <span>Medication reminders</span>
            </label>
            <label className="pp-check-row">
              <input type="checkbox" checked={p.notifications.dailyCheckins} onChange={(e) => p.updateNotifications({ dailyCheckins: e.target.checked })} />
              <span>Daily check-in prompts</span>
            </label>
            <label className="pp-check-row">
              <input type="checkbox" checked={p.notifications.quietHours} onChange={(e) => p.updateNotifications({ quietHours: e.target.checked })} />
              <span>Respect quiet hours (9:30 PM – 7:00 AM)</span>
            </label>
            <label className="pp-check-row">
              <input type="checkbox" checked={p.notifications.soundAndVibration} onChange={(e) => p.updateNotifications({ soundAndVibration: e.target.checked })} />
              <span>Sound & vibration</span>
            </label>
          </div>
        )}

        <SettingsRow label="App permissions" expanded={openPanel === 'permissions'} onClick={() => togglePanel('permissions')} />
        {openPanel === 'permissions' && (
          <div className="pp-accordion-panel">
            <label className="pp-check-row">
              <input type="checkbox" checked={p.appPermissions.microphone} onChange={(e) => p.updateAppPermissions({ microphone: e.target.checked })} />
              <span>Microphone for push-to-talk</span>
            </label>
            <label className="pp-check-row">
              <input type="checkbox" checked={p.appPermissions.camera} onChange={(e) => p.updateAppPermissions({ camera: e.target.checked })} />
              <span>Camera for prescription & label reading</span>
            </label>
            <label className="pp-check-row">
              <input type="checkbox" checked={p.appPermissions.autoListening} onChange={(e) => p.updateAppPermissions({ autoListening: e.target.checked })} />
              <span>Auto-listening (off by default for privacy)</span>
            </label>
          </div>
        )}

        <SettingsRow label="Help & support" expanded={openPanel === 'help'} onClick={() => togglePanel('help')} />
        {openPanel === 'help' && (
          <div className="pp-accordion-panel">
            <p>Tap the voice orb on Home to speak with Swayam, or type anytime. Use Camera to read prescriptions, lab reports, or food labels.</p>
            <button type="button" className="pp-action-btn pp-action-secondary" onClick={() => {
              p.resetProfile()
              setStatusMessage('Demo profile restored to defaults.')
            }}>
              Restore default profile
            </button>
          </div>
        )}

        <SettingsRow label="About the companion" expanded={openPanel === 'about'} onClick={() => togglePanel('about')} />
        {openPanel === 'about' && (
          <div className="pp-accordion-panel">
            <p><strong>Swayam</strong> is an assistive daily companion for conversations, reminders, and document explanations. It does not diagnose conditions or change prescriptions.</p>
          </div>
        )}

        <SettingsRow label="Terms & privacy" expanded={openPanel === 'terms'} onClick={() => togglePanel('terms')} />
        {openPanel === 'terms' && (
          <div className="pp-accordion-panel">
            <p>Private conversations and raw voice recordings are never shared with guardians unless you explicitly turn sharing on in Privacy & sharing.</p>
          </div>
        )}
      </div>

      <div className="pp-settings-danger-zone">
        <button type="button" className="pp-action-btn pp-action-danger" onClick={() => void handleSignOut()}>
          {t.signOut ?? 'Sign out'}
        </button>
        {confirmDelete ? (
          <div className="pp-confirm-box">
            <span>Reset and clear your local profile changes?</span>
            <div className="pp-action-row">
              <button type="button" className="pp-action-btn pp-action-danger" onClick={() => {
                p.resetProfile()
                setConfirmDelete(false)
                setStatusMessage('Local profile data cleared.')
              }}>
                Confirm delete
              </button>
              <button type="button" className="pp-action-btn pp-action-secondary" onClick={() => setConfirmDelete(false)}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className="pp-action-btn pp-action-danger-outline" onClick={() => setConfirmDelete(true)}>
            Delete account
          </button>
        )}
      </div>
    </div>
  )
}

function SettingsRow({ label, value, expanded, onClick }: { label: string; value?: string; expanded?: boolean; onClick: () => void }) {
  return (
    <button type="button" className="pp-settings-row" aria-expanded={expanded} onClick={onClick}>
      <span>{label}</span>
      <span className="pp-settings-row-right">
        {value && <small className="pp-settings-row-val">{value}</small>}
        <ChevronRight />
      </span>
    </button>
  )
}

function HistorySection() {
  const [scans, setScans] = useState<ScanHistoryEntry[]>([])
  const [chats, setChats] = useState<SavedConversation[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [playingId, setPlayingId] = useState<string | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)

  function stopPlayback() {
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current.currentTime = 0
      audioRef.current = null
    }
    setPlayingId(null)
  }

  useEffect(() => {
    let active = true
    Promise.all([
      listScanHistory().then((r) => r.data.history).catch(() => [] as ScanHistoryEntry[]),
      listConversations().then((r) => r.data.conversations).catch(() => [] as SavedConversation[]),
    ])
      .then(([scanList, chatList]) => {
        if (!active) return
        setScans(scanList)
        setChats(chatList)
      })
      .catch(() => {
        if (active) setError('Could not load saved history.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
      stopPlayback()
    }
  }, [])

  async function handleSpeak(id: string, text: string, locale: string) {
    if (playingId === id) {
      stopPlayback()
      return
    }
    stopPlayback()
    if (!text.trim()) return
    setPlayingId(id)
    try {
      const { data } = await speakText({ text, locale })
      if (!data.audioBase64) {
        setPlayingId(null)
        return
      }
      const audio = new Audio(`data:audio/wav;base64,${data.audioBase64}`)
      audioRef.current = audio
      audio.onended = () => setPlayingId(null)
      audio.onerror = () => setPlayingId(null)
      await audio.play()
    } catch {
      setPlayingId(null)
    }
  }

  return (
    <div className="pp-detail">
      <div className="pp-detail-head">
        <div>
          <h2 id="profile-section-title">Voice & scan history</h2>
          <p className="pp-detail-desc">Tap Listen to hear any saved summary in your language.</p>
        </div>
      </div>

      {loading && <p className="pp-detail-desc">Loading your history…</p>}
      {error && <p className="pp-detail-desc" role="alert">{error}</p>}

      {!loading && scans.length === 0 && chats.length === 0 && (
        <div className="pp-card">
          <p className="pp-detail-desc">No saved summaries yet. Scan a prescription or food label, or talk with Swayam to save your first summary.</p>
        </div>
      )}

      {scans.length > 0 && (
        <>
          <div className="pp-section-label">Saved scan summaries</div>
          <div className="pp-history-list">
            {scans.map((entry) => {
              const summaryText = entry.spokenSummary || entry.headline
              const isPlaying = playingId === entry.id
              return (
                <div key={entry.id} className="pp-history-card">
                  <div className="pp-history-head">
                    <span className="pp-history-tag">{entry.tag || entry.mode}</span>
                    <button
                      type="button"
                      className={`pp-history-speak ${isPlaying ? 'is-playing' : ''}`}
                      onClick={() => void handleSpeak(entry.id, summaryText, entry.locale)}
                    >
                      {isPlaying ? '⏹ Stop' : '🔊 Listen'}
                    </button>
                  </div>
                  <strong>{entry.headline}</strong>
                  <p>{summaryText}</p>
                  <small>{new Date(entry.createdAt).toLocaleString()}</small>
                </div>
              )
            })}
          </div>
        </>
      )}

      {chats.length > 0 && (
        <>
          <div className="pp-section-label">Voice conversations</div>
          <div className="pp-history-list">
            {chats.map((chat) => {
              const lastReply = [...chat.messages].reverse().find((m) => m.role === 'assistant')?.text ?? ''
              const isPlaying = playingId === chat.sessionId
              return (
                <div key={chat.sessionId} className="pp-history-card">
                  <div className="pp-history-head">
                    <span className="pp-history-tag">Voice chat</span>
                    {lastReply && (
                      <button
                        type="button"
                        className={`pp-history-speak ${isPlaying ? 'is-playing' : ''}`}
                        onClick={() => void handleSpeak(chat.sessionId, lastReply, 'en-IN')}
                      >
                        {isPlaying ? '⏹ Stop' : '🔊 Listen'}
                      </button>
                    )}
                  </div>
                  <strong>{chat.title}</strong>
                  {lastReply && <p>{lastReply}</p>}
                  <small>{new Date(chat.updatedAt).toLocaleString()}</small>
                </div>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
