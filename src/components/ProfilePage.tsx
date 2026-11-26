import { useEffect, useRef, useState } from 'react'
import { signOutOfSwayam } from '../lib/auth'
import { firebaseServices } from '../lib/firebaseClient'
import { getMessages, translateData, type Locale } from '../lib/i18n'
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
  formatDurationSeconds,
  parseDurationSeconds,
  useProfileStore,
  type Activity,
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

function useT() {
  const locale = useAppStore((s) => s.locale)
  return getMessages(locale)
}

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
          <BackArrow /> <span>{t.back}</span>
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
      <div className="pp-section-label">{t.yourOverview}</div>
      <div className="pp-overview-grid">
        <button type="button" className="pp-overview-card pp-overview-wellbeing" onClick={() => setSection('wellbeing')}>
          <span className="pp-overview-icon">{Icons.mood}</span>
          <strong>{t.wellBeing}</strong>
          <small>{translateData(t, wellbeing.weekMood)}</small>
        </button>
        <button type="button" className="pp-overview-card pp-overview-reminders" onClick={() => setSection('reminders')}>
          <span className="pp-overview-icon">{Icons.reminder}</span>
          <strong>{t.reminders}</strong>
          <small>{t.manageDailyRoutine}</small>
        </button>
      </div>

      {/* Core daily use features */}
      <div className="pp-section-label">{t.dailyCare}</div>
      <div className="pp-menu">
        <MenuRow icon={Icons.routine} label={t.myDailyRoutine} detail={t.scheduleWakeSleep} onClick={() => setSection('routine')} />
        <MenuRow icon={Icons.ai} label={t.voiceScanHistory} detail={t.listenPastSummaries} onClick={() => setSection('history')} />
        <MenuRow icon={Icons.activity} label={t.activitiesAndExercises} detail={t.gentleMovementRoutines} onClick={() => setSection('activities')} />
        <MenuRow icon={Icons.guardian} label={t.myFamilyGuardian} detail={t.trustedConnections} onClick={() => setSection('guardians')} />
        <MenuRow icon={Icons.settings} label={t.settingsLabel} detail={t.settingsDetail} onClick={() => setSection('settings')} />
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
  const t = useT()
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
    setSavedNote(t.personalDetailsSaved)
  }

  return (
    <div className="pp-detail-section">
      <h2 id={embedded ? undefined : 'profile-section-title'} className="pp-detail-title">{t.personalDetails}</h2>
      <p className="pp-detail-desc">{t.personalDetailsDesc}</p>
      {savedNote && <div className="pp-status-banner" role="status">{savedNote}</div>}

      {editing ? (
        <form className="pp-edit-form" onSubmit={handleSave}>
          <label className="pp-field">
            <span>{t.fullNameLabel}</span>
            <input value={fullName} onChange={(e) => setFullName(e.target.value)} required />
          </label>
          <label className="pp-field">
            <span>{t.preferredNameInputLabel}</span>
            <input value={preferredName} onChange={(e) => setPreferredName(e.target.value)} />
          </label>
          <div className="pp-field-row">
            <label className="pp-field">
              <span>{t.ageLabel}</span>
              <input value={age} onChange={(e) => setAge(e.target.value)} inputMode="numeric" placeholder={t.optional} />
            </label>
            <label className="pp-field">
              <span>{t.genderLabel}</span>
              <select value={gender} onChange={(e) => setGender(e.target.value)}>
                <option value="">{t.preferNotToSay}</option>
                <option value="Male">{t.male}</option>
                <option value="Female">{t.female}</option>
                <option value="Other">{t.otherGender}</option>
              </select>
            </label>
          </div>
          <label className="pp-field">
            <span>{t.preferredLanguageLabel}</span>
            <select value={preferredLanguage} onChange={(e) => setPreferredLanguage(e.target.value)}>
              {availableLanguages.map((lang) => (
                <option value={lang} key={lang}>{translateData(t, lang)}</option>
              ))}
            </select>
          </label>
          <div className="pp-field">
            <span>{t.secondaryLanguagesLabel}</span>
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
                      {translateData(t, lang)}
                    </button>
                  )
                })}
            </div>
          </div>
          <div className="pp-action-row">
            <button type="submit" className="pp-action-btn">{t.saveChanges}</button>
            <button type="button" className="pp-action-btn pp-action-secondary" onClick={() => setEditing(false)}>{t.cancel}</button>
          </div>
        </form>
      ) : (
        <>
          <div className="pp-info-grid">
            <InfoRow label={t.fullNameLabel} value={p.fullName} />
            <InfoRow label={t.preferredNameLabel} value={p.preferredName} hint={t.preferredNameHint} />
            <InfoRow label={t.ageLabel} value={p.age || t.notSet} />
            <InfoRow label={t.genderLabel} value={p.gender ? translateData(t, p.gender) : t.notSet} />
            <InfoRow label={t.preferredLanguageLabel} value={translateData(t, p.preferredLanguage)} />
            <InfoRow label={t.secondaryLanguagesLabel} value={p.secondaryLanguages.map((l) => translateData(t, l)).join(', ') || t.none} />
            <InfoRow label={t.profileCreatedLabel} value={p.profileCreatedOn} />
          </div>
          <button type="button" className="pp-action-btn" onClick={openEdit}>{t.editPersonalDetails}</button>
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
  const t = useT()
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
    setSavedNote(t.routineUpdated)
  }

  return (
    <div className="pp-detail-section">
      <h2 id="profile-section-title" className="pp-detail-title">{t.myDailyRoutineTitle}</h2>
      <p className="pp-detail-desc">{t.routineDesc}</p>
      {savedNote && <div className="pp-status-banner" role="status">{savedNote}</div>}

      {remindersPaused && (
        <div className="pp-privacy-notice" role="status">
          <span className="pp-privacy-icon">{Icons.reminder}</span>
          {t.routinePausedNotice}
        </div>
      )}

      {editing ? (
        <form className="pp-edit-form" onSubmit={handleSave}>
          {draft.map((item, index) => (
            <div className="pp-field-row pp-routine-edit-row" key={`${item.label}-${index}`}>
              <label className="pp-field">
                <span>{t.activityLabel}</span>
                <input value={item.label} onChange={(e) => updateDraftItem(index, 'label', e.target.value)} required />
              </label>
              <label className="pp-field">
                <span>{t.timeLabel}</span>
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
            <strong>{t.addRoutineTime}</strong>
            <div className="pp-field-row">
              <input value={newLabel} onChange={(e) => setNewLabel(e.target.value)} placeholder="e.g. Lunch" aria-label={t.activityLabel} />
              <input value={newTime} onChange={(e) => setNewTime(e.target.value)} placeholder="e.g. 1:00 PM" aria-label={t.timeLabel} />
              <button type="button" className="pp-action-btn pp-action-secondary" onClick={addRoutineSlot}>{t.addBtn}</button>
            </div>
          </div>

          <div className="pp-action-row">
            <button type="submit" className="pp-action-btn">{t.saveRoutine}</button>
            <button type="button" className="pp-action-btn pp-action-secondary" onClick={() => setEditing(false)}>{t.cancel}</button>
          </div>
        </form>
      ) : (
        <>
          <div className="pp-routine-grid">
            {routine.map((r) => (
              <div className="pp-routine-card" key={r.label}>
                <span className="pp-routine-label">{translateData(t, r.label)}</span>
                <strong className="pp-routine-time">{r.time}</strong>
              </div>
            ))}
          </div>
          <div className="pp-action-row">
            <button type="button" className="pp-action-btn" onClick={openEdit}>{t.editRoutine}</button>
            <button type="button" className="pp-action-btn pp-action-secondary" onClick={() => {
              toggleAllRemindersPaused()
              setSavedNote(remindersPaused ? t.remindersResumed : t.remindersPaused)
            }}>
              {remindersPaused ? t.resumeReminders : t.pauseReminders}
            </button>
            <button type="button" className="pp-action-btn pp-action-secondary" onClick={() => {
              resetRoutine()
              setSavedNote(t.routineResetMsg)
            }}>
              {t.resetSchedule}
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
  const t = useT()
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
      setSavedNote(t.reminderUpdated)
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
      setSavedNote(t.reminderAdded)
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
      <h2 id="profile-section-title" className="pp-detail-title">{t.myRemindersTitle}</h2>
      <p className="pp-detail-desc">{t.remindersDesc}</p>
      {savedNote && <div className="pp-status-banner" role="status">{savedNote}</div>}

      <div className="pp-reminder-list">
        {reminders.map((r) => (
          <div className="pp-reminder-item" key={r.id} style={{ flexWrap: 'wrap', gap: '10px' }}>
            <span className="pp-reminder-icon">{categoryIcon[r.category] ?? Icons.reminder}</span>
            <div className="pp-reminder-body">
              <strong>{translateData(t, r.name)}</strong>
              <small>
                {REMINDER_CATEGORY_LABELS[r.category] ?? t.catOther}
                {r.time ? ` · ${r.time}` : ''} · {translateData(t, r.frequency)}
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
                {r.active ? t.activeLabel : t.pausedLabel}
              </button>
              <button
                type="button"
                className="pp-icon-action"
                onClick={() => startEdit(r)}
                aria-label={`Edit ${r.name}`}
                title={t.editReminderTitle}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 20h9" />
                  <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                </svg>
              </button>
              <button type="button" className="pp-text-action pp-text-danger" onClick={() => {
                removeReminder(r.id)
                setSavedNote(`${r.name} ${t.removedSuffix}`)
              }}>
                {t.removeBtn}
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

      <button type="button" className="pp-action-btn" onClick={startAdd}>{t.addReminderBtn}</button>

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
              <strong id="pp-reminder-modal-title">{editingId ? t.editReminderTitle : t.newReminderTitle}</strong>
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
              <span>{t.reminderNameLabel}</span>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Evening medicine" required />
            </label>
            <div className="pp-field-row">
              <label className="pp-field">
                <span>{t.timeLabel}</span>
                <input value={time} onChange={(e) => setTime(e.target.value)} placeholder="e.g. 8:00 PM" />
              </label>
              <label className="pp-field">
                <span>{t.frequencyLabel}</span>
                <input value={frequency} onChange={(e) => setFrequency(e.target.value)} placeholder="e.g. Daily" required />
              </label>
            </div>
            <label className="pp-field">
              <span>{t.categoryLabel}</span>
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
              <button type="submit" className="pp-action-btn">{editingId ? t.saveReminderBtn : t.addReminderBtn}</button>
              <button type="button" className="pp-action-btn pp-action-secondary" onClick={() => { setAdding(false); setEditingId(null) }}>
                {t.cancel}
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
  const t = useT()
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
    setSavedNote(t.wellbeingSaved)
  }

  return (
    <div className="pp-detail-section">
      <h2 id="profile-section-title" className="pp-detail-title">{t.wellbeingTitle}</h2>
      <p className="pp-detail-desc">{t.wellbeingDesc}</p>
      {savedNote && <div className="pp-status-banner" role="status">{savedNote}</div>}

      {editing ? (
        <form className="pp-edit-form" onSubmit={handleSave}>
          <label className="pp-field">
            <span>{t.conversationStyle}</span>
            <input value={conversationStyle} onChange={(e) => setConversationStyle(e.target.value)} />
          </label>
          <label className="pp-field">
            <span>{t.emotionalCheckinFreq}</span>
            <select value={emotionalCheckinFreq} onChange={(e) => setEmotionalCheckinFreq(e.target.value)}>
              <option value="Once in the morning">{t.dataCheckinMorning}</option>
              <option value="Once in the morning, once in evening">{t.dataCheckinMorningEvening}</option>
              <option value="Only when I ask">{t.dataCheckinOnlyAsk}</option>
            </select>
          </label>
          <label className="pp-field">
            <span>{t.topicsEnjoyed}</span>
            <input value={topicsText} onChange={(e) => setTopicsText(e.target.value)} />
          </label>
          <label className="pp-field">
            <span>{t.activitiesEnjoyed}</span>
            <input value={activitiesText} onChange={(e) => setActivitiesText(e.target.value)} />
          </label>
          <label className="pp-field">
            <span>{t.socialPrefs}</span>
            <input value={socialPref} onChange={(e) => setSocialPref(e.target.value)} />
          </label>
          <label className="pp-field">
            <span>{t.comfortPrefs}</span>
            <input value={comfortPref} onChange={(e) => setComfortPref(e.target.value)} />
          </label>
          <label className="pp-field">
            <span>{t.aiPersonality}</span>
            <input value={aiPersonality} onChange={(e) => setAiPersonality(e.target.value)} />
          </label>
          <label className="pp-field">
            <span>{t.personalNotes}</span>
            <textarea rows={3} value={personalNotes} onChange={(e) => setPersonalNotes(e.target.value)} />
          </label>
          <div className="pp-action-row">
            <button type="submit" className="pp-action-btn">{t.savePrefs}</button>
            <button type="button" className="pp-action-btn pp-action-secondary" onClick={() => setEditing(false)}>{t.cancel}</button>
          </div>
        </form>
      ) : (
        <>
          <div className="pp-info-grid">
            <InfoRow label={t.conversationStyle} value={translateData(t, p.conversationStyle)} />
            <InfoRow label={t.emotionalCheckinFreq} value={translateData(t, p.emotionalCheckinFreq)} />
            <InfoRow label={t.topicsEnjoyed} value={p.topicsEnjoyed.join(', ') || t.notSet} />
            <InfoRow label={t.activitiesEnjoyed} value={p.activitiesEnjoyed.join(', ') || t.notSet} />
            <InfoRow label={t.socialPrefs} value={p.socialPref ? translateData(t, p.socialPref) : t.notSet} />
            <InfoRow label={t.comfortPrefs} value={p.comfortPref ? translateData(t, p.comfortPref) : t.notSet} />
            <InfoRow label={t.aiPersonality} value={translateData(t, p.aiPersonality)} />
            <InfoRow label={t.personalNotes} value={p.personalNotes ? translateData(t, p.personalNotes) : t.notSet} />
          </div>

          <div className="pp-section-label" style={{ marginTop: 28 }}>{t.wellbeingThisWeek}</div>
          <div className="pp-wb-overview-card">
            <div className="pp-wb-mood-row">
              <span>{t.thisWeek}</span>
              <strong className="pp-wb-mood-value">{translateData(t, p.wellbeing.weekMood)}</strong>
            </div>
            <div className="pp-wb-stats-row">
              <div><strong>{p.wellbeing.moodTrendDays}</strong><small>{t.dayMoodTrend}</small></div>
              <div><strong>{p.wellbeing.dailyCheckins}</strong><small>{t.dailyCheckins}</small></div>
              <div><strong>{p.wellbeing.remindersAcknowledged}</strong><small>{t.remindersDone}</small></div>
            </div>
            <button
              type="button"
              className="pp-action-btn pp-action-secondary"
              style={{ marginTop: 14 }}
              aria-expanded={showReport}
              onClick={() => setShowReport((open) => !open)}
            >
              {showReport ? t.hideWeeklyReport : t.viewWeeklyReport}
            </button>
            {showReport && (
              <div className="pp-report-box">
                <p><strong>{t.thisWeek}:</strong> {p.wellbeing.dailyCheckins} {t.dailyCheckins} · {p.wellbeing.remindersAcknowledged} {t.remindersDone}.</p>
                <p><strong>{t.dayMoodTrend}:</strong> {p.wellbeing.moodTrendDays}</p>
              </div>
            )}
          </div>
          <button type="button" className="pp-action-btn" onClick={openEdit}>{t.editPrefs}</button>
        </>
      )}
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════
   E. HEALTH INFORMATION (OPTIONAL)
   ═══════════════════════════════════════════════════════════ */
function HealthSection({ embedded = false }: { embedded?: boolean }) {
  const t = useT()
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
    setSavedNote(t.healthSaved)
  }

  return (
    <div className="pp-detail-section">
      <h2 id={embedded ? undefined : 'profile-section-title'} className="pp-detail-title">{t.healthTitle}</h2>
      <p className="pp-detail-desc">{t.healthDesc}</p>
      <div className="pp-privacy-notice">
        <span className="pp-privacy-icon">{Icons.privacy}</span>
        {t.healthPrivacyNotice}
      </div>
      {savedNote && <div className="pp-status-banner" role="status">{savedNote}</div>}

      {editing ? (
        <form className="pp-edit-form" onSubmit={handleSave}>
          <label className="pp-field">
            <span>{t.camAllergiesLabel}</span>
            <input value={form.allergies} onChange={(e) => setForm({ ...form, allergies: e.target.value })} placeholder={t.optional} />
          </label>
          <label className="pp-field">
            <span>{t.healthConditionsLabel}</span>
            <input value={form.healthConditions} onChange={(e) => setForm({ ...form, healthConditions: e.target.value })} placeholder={t.optional} />
          </label>
          <label className="pp-field">
            <span>{t.mobilityLabel}</span>
            <input value={form.mobility} onChange={(e) => setForm({ ...form, mobility: e.target.value })} placeholder={t.optional} />
          </label>
          <label className="pp-field">
            <span>{t.dietaryPrefsLabel}</span>
            <input value={form.dietaryPrefs} onChange={(e) => setForm({ ...form, dietaryPrefs: e.target.value })} placeholder={t.optional} />
          </label>
          <label className="pp-field">
            <span>{t.doctorContactLabel}</span>
            <input value={form.doctorContact} onChange={(e) => setForm({ ...form, doctorContact: e.target.value })} placeholder={t.optional} />
          </label>
          <label className="pp-field">
            <span>{t.emergencyContactLabel}</span>
            <input value={form.emergencyContact} onChange={(e) => setForm({ ...form, emergencyContact: e.target.value })} placeholder={t.optional} />
          </label>
          <label className="pp-field">
            <span>{t.accessibilityNeedsLabel}</span>
            <input value={form.accessibilityNeeds} onChange={(e) => setForm({ ...form, accessibilityNeeds: e.target.value })} placeholder={t.optional} />
          </label>
          <div className="pp-action-row">
            <button type="submit" className="pp-action-btn">{t.saveHealthInfo}</button>
            <button type="button" className="pp-action-btn pp-action-secondary" onClick={() => setEditing(false)}>{t.cancel}</button>
          </div>
        </form>
      ) : (
        <>
          <div className="pp-info-grid">
            <InfoRow label={t.camAllergiesLabel} value={p.allergies || t.notSet} />
            <InfoRow label={t.healthConditionsLabel} value={p.healthConditions || t.notSet} />
            <InfoRow label={t.mobilityLabel} value={p.mobility || t.notSet} />
            <InfoRow label={t.dietaryPrefsLabel} value={p.dietaryPrefs || t.notSet} />
            <InfoRow label={t.doctorContactLabel} value={p.doctorContact || t.notSet} />
            <InfoRow label={t.emergencyContactLabel} value={p.emergencyContact || t.notSet} />
            <InfoRow label={t.accessibilityNeedsLabel} value={p.accessibilityNeeds || t.notSet} />
          </div>
          <button type="button" className="pp-action-btn" onClick={openEdit}>{t.editHealthInfo}</button>
        </>
      )}
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════
   F. FAMILY & GUARDIANS
   ═══════════════════════════════════════════════════════════ */
function GuardiansSection() {
  const t = useT()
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
    setSavedNote(t.trustedPersonAdded)
  }

  return (
    <div className="pp-detail-section">
      <h2 id="profile-section-title" className="pp-detail-title">{t.trustedPeopleTitle}</h2>
      <p className="pp-detail-desc">{t.trustedPeopleDesc}</p>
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
              <strong>{g.name} — {translateData(t, g.relationship)}</strong>
              <small>{g.role === 'primary' ? t.primaryGuardian : t.familyContact}</small>
              <div className="pp-guardian-actions">
                <button
                  type="button"
                  className={`pp-reminder-status pp-toggle-pill ${g.connected ? 'active' : 'paused'}`}
                  aria-pressed={g.connected}
                  onClick={() => toggleGuardianConnection(g.id)}
                >
                  {g.connected ? t.connectedLabel : t.pausedLabel}
                </button>
                {g.role !== 'primary' && (
                  <button type="button" className="pp-text-action" onClick={() => {
                    setPrimaryGuardian(g.id)
                    setSavedNote(`${g.name} — ${t.primaryGuardian}`)
                  }}>
                    {t.makePrimary}
                  </button>
                )}
                <button type="button" className="pp-text-action pp-text-danger" onClick={() => setConfirmRemoveId(g.id)}>
                  {t.removeBtn}
                </button>
              </div>
              {confirmRemoveId === g.id && (
                <div className="pp-confirm-box">
                  <span>{g.name}?</span>
                  <div className="pp-action-row">
                    <button type="button" className="pp-action-btn pp-action-danger" onClick={() => {
                      removeGuardian(g.id)
                      setConfirmRemoveId(null)
                      setSavedNote(`${g.name} ${t.removedSuffix}`)
                    }}>
                      {t.confirmRemoveBtn}
                    </button>
                    <button type="button" className="pp-action-btn pp-action-secondary" onClick={() => setConfirmRemoveId(null)}>
                      {t.cancel}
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
          <strong>{t.guardianCanSee}</strong>
          <ul>
            <li>{t.canSee1}</li>
            <li>{t.canSee2}</li>
            <li>{t.canSee3}</li>
            <li>{t.canSee4}</li>
          </ul>
        </div>
        <div className="pp-access-card pp-access-denied">
          <strong>{t.guardianCannotSee}</strong>
          <ul>
            <li>{t.cannotSee1}</li>
            <li>{t.cannotSee2}</li>
            <li>{t.cannotSee3}</li>
            <li>{t.cannotSee4}</li>
          </ul>
        </div>
      </div>

      {adding ? (
        <form className="pp-edit-form" onSubmit={handleAdd}>
          <strong>{t.addTrustedPerson}</strong>
          <label className="pp-field">
            <span>{t.nameLabel}</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Meera" required />
          </label>
          <div className="pp-field-row">
            <label className="pp-field">
              <span>{t.relationshipLabel}</span>
              <input value={relationship} onChange={(e) => setRelationship(e.target.value)} placeholder="e.g. Niece" required />
            </label>
            <label className="pp-field">
              <span>{t.roleLabel}</span>
              <select value={role} onChange={(e) => setRole(e.target.value as 'primary' | 'family')}>
                <option value="family">{t.familyContact}</option>
                <option value="primary">{t.primaryGuardian}</option>
              </select>
            </label>
          </div>
          <div className="pp-action-row">
            <button type="submit" className="pp-action-btn">{t.saveTrustedPerson}</button>
            <button type="button" className="pp-action-btn pp-action-secondary" onClick={() => setAdding(false)}>{t.cancel}</button>
          </div>
        </form>
      ) : (
        <button type="button" className="pp-action-btn" onClick={() => { setSavedNote(''); setAdding(true) }}>{t.addGuardianBtn}</button>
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
  const t = useT()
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
    setSavedNote(t.aiPrefsSaved)
  }

  const toneLabel = p.reminderTone === 'gentle' ? t.gentle : p.reminderTone === 'cheerful' ? t.cheerful : t.calm

  return (
    <div className="pp-detail-section">
      <h2 id={embedded ? undefined : 'profile-section-title'} className="pp-detail-title">{t.aiPrefsTitle}</h2>
      <p className="pp-detail-desc">{t.aiPrefsDesc}</p>
      {savedNote && <div className="pp-status-banner" role="status">{savedNote}</div>}

      {editing ? (
        <form className="pp-edit-form" onSubmit={handleSave}>
          <label className="pp-field">
            <span>{t.conversationStyle}</span>
            <input value={conversationStyle} onChange={(e) => setConversationStyle(e.target.value)} />
          </label>
          <label className="pp-field">
            <span>{t.aiPersonality}</span>
            <input value={aiPersonality} onChange={(e) => setAiPersonality(e.target.value)} />
          </label>
          <div className="pp-field-row">
            <label className="pp-field">
              <span>{t.speechSpeed}</span>
              <select value={speechSpeed} onChange={(e) => setSpeechSpeed(e.target.value as SpeechSpeed)}>
                <option value="slow">{t.slow}</option>
                <option value="normal">{t.normal}</option>
              </select>
            </label>
            <label className="pp-field">
              <span>{t.responseStyle}</span>
              <select value={responseStyle} onChange={(e) => setResponseStyle(e.target.value as ResponseStyle)}>
                <option value="short">{t.shortAnswers}</option>
                <option value="detailed">{t.detailedAnswers}</option>
              </select>
            </label>
          </div>
          <div className="pp-field-row">
            <label className="pp-field">
              <span>{t.reminderTone}</span>
              <select value={reminderTone} onChange={(e) => setReminderTone(e.target.value as ReminderTone)}>
                <option value="gentle">{t.gentle}</option>
                <option value="cheerful">{t.cheerful}</option>
                <option value="calm">{t.calm}</option>
              </select>
            </label>
            <label className="pp-field">
              <span>{t.interactionMode}</span>
              <select value={interactionMode} onChange={(e) => setInteractionMode(e.target.value as InteractionMode)}>
                <option value="voice">{t.voiceOnly}</option>
                <option value="voice-text">{t.voiceAndText}</option>
              </select>
            </label>
          </div>
          <label className="pp-check-row">
            <input type="checkbox" checked={repeatInstructions} onChange={(e) => setRepeatInstructions(e.target.checked)} />
            <span>{t.repeatInstructions}</span>
          </label>
          <div className="pp-action-row">
            <button type="submit" className="pp-action-btn">{t.savePrefs}</button>
            <button type="button" className="pp-action-btn pp-action-secondary" onClick={() => setEditing(false)}>{t.cancel}</button>
          </div>
        </form>
      ) : (
        <>
          <div className="pp-info-grid">
            <InfoRow label={t.conversationStyle} value={translateData(t, p.conversationStyle)} />
            <InfoRow label={t.aiPersonality} value={translateData(t, p.aiPersonality)} />
            <InfoRow label={t.speechSpeed} value={p.speechSpeed === 'slow' ? t.slow : t.normal} />
            <InfoRow label={t.responseStyle} value={p.responseStyle === 'short' ? t.shortAnswers : t.detailedAnswers} />
            <InfoRow label={t.reminderTone} value={toneLabel} />
            <InfoRow label={t.repeatInstructions} value={p.repeatInstructions ? t.enabledLabel : t.disabledLabel} />
            <InfoRow label={t.interactionMode} value={p.interactionMode === 'voice' ? t.voiceOnly : t.voiceAndText} />
          </div>
          <button type="button" className="pp-action-btn" onClick={openEdit}>{t.editPrefs}</button>
        </>
      )}
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════
   H. PRIVACY & SHARING
   ═══════════════════════════════════════════════════════════ */
function PrivacySection({ embedded = false }: { embedded?: boolean }) {
  const t = useT()
  const { guardians, sharingPermissions, toggleSharingPermission, revokeAllGuardianSharing } = useProfileStore()
  const primary = guardians.find((g) => g.role === 'primary')
  const [confirmRevoke, setConfirmRevoke] = useState(false)
  const [savedNote, setSavedNote] = useState('')

  return (
    <div className="pp-detail-section">
      <h2 id={embedded ? undefined : 'profile-section-title'} className="pp-detail-title">{t.privacySharingTitle}</h2>
      <p className="pp-detail-desc">{t.privacySharingDesc}</p>
      {savedNote && <div className="pp-status-banner" role="status">{savedNote}</div>}

      {primary && (
        <div className="pp-connected-guardian">
          <span className="pp-cg-label">{t.connectedGuardianLabel}</span>
          <strong>{primary.name} · {translateData(t, primary.relationship)} ({primary.connected ? t.connectedLabel : t.accessRevoked})</strong>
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
              setSavedNote(`${translateData(t, sp.label)} ✓`)
            }}
          >
            <span className="pp-sharing-name">{translateData(t, sp.label)}</span>
            <span className={`pp-sharing-badge ${sp.allowed ? 'allowed' : 'denied'}`}>
              {sp.allowed ? t.allowedLabel : t.notSharedLabel}
            </span>
          </button>
        ))}
      </div>

      {confirmRevoke ? (
        <div className="pp-confirm-box">
          <span>{t.stopAllSharingConfirm}</span>
          <div className="pp-action-row">
            <button
              type="button"
              className="pp-action-btn pp-action-danger"
              onClick={() => {
                revokeAllGuardianSharing()
                setConfirmRevoke(false)
                setSavedNote(t.allSharingRevoked)
              }}
            >
              {t.confirmRevoke}
            </button>
            <button type="button" className="pp-action-btn pp-action-secondary" onClick={() => setConfirmRevoke(false)}>
              {t.cancel}
            </button>
          </div>
        </div>
      ) : (
        <div className="pp-action-row">
          <button type="button" className="pp-action-btn pp-action-danger" onClick={() => setConfirmRevoke(true)}>
            {t.revokeGuardianAccess}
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
  const t = useT()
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
    setSavedNote(getMessages(nextLocale).languageName)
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
    setSavedNote(t.accessibilitySaved)
  }

  const textSizeLabel = p.textSize === 'medium' ? t.medium : p.textSize === 'large' ? t.large : t.extraLarge
  const toneLabel = p.reminderTone === 'gentle' ? t.gentle : p.reminderTone === 'cheerful' ? t.cheerful : t.calm

  return (
    <div className="pp-detail-section">
      <h2 id={embedded ? undefined : 'profile-section-title'} className="pp-detail-title">{t.accessibilityTitle}</h2>
      <p className="pp-detail-desc">{t.accessibilityDesc}</p>
      {savedNote && <div className="pp-status-banner" role="status">{savedNote}</div>}

      <div className="pp-lang-switcher">
        <label htmlFor="pp-lang-select">{t.changeLanguageLabel}</label>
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
              <span>{t.speechSpeed}</span>
              <select value={speechSpeed} onChange={(e) => setSpeechSpeed(e.target.value as SpeechSpeed)}>
                <option value="slow">{t.slow}</option>
                <option value="normal">{t.normal}</option>
              </select>
            </label>
            <label className="pp-field">
              <span>{t.textSizeLabel}</span>
              <select value={textSize} onChange={(e) => setTextSize(e.target.value as TextSize)}>
                <option value="medium">{t.medium}</option>
                <option value="large">{t.large}</option>
                <option value="extra-large">{t.extraLarge}</option>
              </select>
            </label>
          </div>
          <div className="pp-field-row">
            <label className="pp-field">
              <span>{t.interactionMode}</span>
              <select value={interactionMode} onChange={(e) => setInteractionMode(e.target.value as InteractionMode)}>
                <option value="voice">{t.voiceOnly}</option>
                <option value="voice-text">{t.voiceAndText}</option>
              </select>
            </label>
            <label className="pp-field">
              <span>{t.responseStyle}</span>
              <select value={responseStyle} onChange={(e) => setResponseStyle(e.target.value as ResponseStyle)}>
                <option value="short">{t.shortLabel}</option>
                <option value="detailed">{t.detailedLabel}</option>
              </select>
            </label>
          </div>
          <label className="pp-field">
            <span>{t.reminderTone}</span>
            <select value={reminderTone} onChange={(e) => setReminderTone(e.target.value as ReminderTone)}>
              <option value="gentle">{t.gentle}</option>
              <option value="cheerful">{t.cheerful}</option>
              <option value="calm">{t.calm}</option>
            </select>
          </label>
          <label className="pp-check-row">
            <input type="checkbox" checked={repeatInstructions} onChange={(e) => setRepeatInstructions(e.target.checked)} />
            <span>{t.repeatInstructions}</span>
          </label>
          <div className="pp-action-row">
            <button type="submit" className="pp-action-btn">{t.saveAccessibility}</button>
            <button type="button" className="pp-action-btn pp-action-secondary" onClick={() => setEditing(false)}>{t.cancel}</button>
          </div>
        </form>
      ) : (
        <>
          <div className="pp-info-grid">
            <InfoRow label={t.languageLabel} value={t.languageName} />
            <InfoRow label={t.speechSpeed} value={p.speechSpeed === 'slow' ? t.slow : t.normal} />
            <InfoRow label={t.textSizeLabel} value={textSizeLabel} />
            <InfoRow label={t.interactionMode} value={p.interactionMode === 'voice' ? t.voiceOnly : t.voiceAndText} />
            <InfoRow label={t.responseStyle} value={p.responseStyle === 'short' ? t.shortLabel : t.detailedLabel} />
            <InfoRow label={t.reminderTone} value={toneLabel} />
            <InfoRow label={t.repeatInstructions} value={p.repeatInstructions ? t.enabledLabel : t.disabledLabel} />
          </div>
          <button type="button" className="pp-action-btn" onClick={openEdit}>{t.editAccessibility}</button>
        </>
      )}
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════
   J. ACTIVITIES & EXERCISES
   ═══════════════════════════════════════════════════════════ */
type ExerciseTimerPhase = 'ready' | 'countdown' | 'running' | 'paused' | 'done'

function ActivitiesSection() {
  const t = useT()
  const { activities, addActivity, moveActivity, removeActivity } = useProfileStore()
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState('')
  const [duration, setDuration] = useState('00:30')
  const [activeId, setActiveId] = useState<string | null>(null)
  const [totalSeconds, setTotalSeconds] = useState(30)
  const [remainingSeconds, setRemainingSeconds] = useState(30)
  const [prepCount, setPrepCount] = useState(3)
  const [timerPhase, setTimerPhase] = useState<ExerciseTimerPhase>('ready')

  const activeActivity = activeId ? activities.find((item) => item.id === activeId) ?? null : null

  useEffect(() => {
    if (!activeId) return
    if (timerPhase === 'ready') {
      const id = window.setTimeout(() => {
        setPrepCount(3)
        setTimerPhase('countdown')
      }, 1000)
      return () => window.clearTimeout(id)
    }
    if (timerPhase === 'countdown') {
      const id = window.setTimeout(() => {
        if (prepCount <= 1) {
          setTimerPhase('running')
        } else {
          setPrepCount(prepCount - 1)
        }
      }, 1000)
      return () => window.clearTimeout(id)
    }
    if (timerPhase === 'running') {
      const id = window.setTimeout(() => {
        if (remainingSeconds <= 1) {
          setRemainingSeconds(0)
          setTimerPhase('done')
        } else {
          setRemainingSeconds(remainingSeconds - 1)
        }
      }, 1000)
      return () => window.clearTimeout(id)
    }
  }, [activeId, timerPhase, prepCount, remainingSeconds])

  function startExercise(activity: Activity) {
    const secs = parseDurationSeconds(activity.duration)
    setActiveId(activity.id)
    setTotalSeconds(secs)
    setRemainingSeconds(secs)
    setPrepCount(3)
    setTimerPhase('ready')
  }

  function closeExercise() {
    setTimerPhase('paused')
    setActiveId(null)
  }

  function restartTimer() {
    setRemainingSeconds(totalSeconds)
    setPrepCount(3)
    setTimerPhase('ready')
  }

  function skipPrep() {
    setRemainingSeconds(totalSeconds)
    setTimerPhase('running')
  }

  function handleAdd(event: React.FormEvent) {
    event.preventDefault()
    if (!name.trim()) return
    addActivity(name, duration)
    setName('')
    setDuration('00:30')
  }

  const progressPct = totalSeconds > 0 ? Math.round(((totalSeconds - remainingSeconds) / totalSeconds) * 100) : 100

  return (
    <div className="pp-detail-section">
      <div className="pp-activities-header">
        <h2 id="profile-section-title" className="pp-detail-title">{t.activitiesTitle}</h2>
        <button type="button" className="pp-edit-link" onClick={() => setEditing((v) => !v)}>
          {editing ? t.done : t.editArrow}
        </button>
      </div>
      <p className="pp-detail-desc">Tap Start to follow along with the timer.</p>
      <div className="pp-activity-list">
        {activities.map((a, idx) => (
          <div className="pp-activity-card" key={a.id}>
            <div className="pp-activity-top">
              <button
                type="button"
                className="pp-activity-trigger"
                onClick={() => startExercise(a)}
                aria-label={`Start ${translateData(t, a.name)}`}
              >
                <div className="pp-activity-thumb">
                  {a.mediaUrl ? (
                    <img
                      className="pp-activity-media"
                      src={a.mediaUrl}
                      alt={`${translateData(t, a.name)} demonstration`}
                    />
                  ) : (
                    <div className="pp-activity-placeholder">
                      <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <polygon points="5 3 19 12 5 21 5 3" />
                      </svg>
                    </div>
                  )}
                </div>
                <div className="pp-activity-info">
                  <strong>{translateData(t, a.name)}</strong>
                  <small>{a.duration}</small>
                </div>
              </button>
              {editing ? (
                <div className="pp-activity-actions">
                  <button type="button" className="pp-mini-btn" aria-label={`Move ${a.name} up`} disabled={idx === 0} onClick={() => moveActivity(a.id, 'up')}>↑</button>
                  <button type="button" className="pp-mini-btn" aria-label={`Move ${a.name} down`} disabled={idx === activities.length - 1} onClick={() => moveActivity(a.id, 'down')}>↓</button>
                  <button type="button" className="pp-mini-btn pp-text-danger" aria-label={`Remove ${a.name}`} onClick={() => removeActivity(a.id)}>×</button>
                </div>
              ) : (
                <button
                  type="button"
                  className="pp-activity-start-btn"
                  onClick={() => startExercise(a)}
                >
                  Start
                </button>
              )}
            </div>
            {a.steps && a.steps.length > 0 && (
              <ol className="pp-activity-steps">
                {a.steps.map((step, stepIdx) => (
                  <li key={stepIdx}>{step}</li>
                ))}
              </ol>
            )}
          </div>
        ))}
      </div>

      {editing && (
        <form className="pp-edit-form" style={{ marginTop: 16 }} onSubmit={handleAdd}>
          <strong>{t.addActivity}</strong>
          <div className="pp-field-row">
            <label className="pp-field">
              <span>{t.activityNameLabel}</span>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Wrist circles" required />
            </label>
            <label className="pp-field">
              <span>{t.durationLabel}</span>
              <input value={duration} onChange={(e) => setDuration(e.target.value)} placeholder="00:30" />
            </label>
          </div>
          <button type="submit" className="pp-action-btn">{t.addActivity}</button>
        </form>
      )}

      {activeActivity && (
        <div
          className="pp-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pp-activity-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeExercise()
          }}
        >
          <div className="pp-modal-card pp-activity-modal">
            <div className="pp-modal-header">
              <strong id="pp-activity-modal-title">{translateData(t, activeActivity.name)}</strong>
              <button
                type="button"
                className="pp-modal-close"
                aria-label="Close exercise timer"
                onClick={closeExercise}
              >
                ×
              </button>
            </div>
            {activeActivity.mediaUrl && (
              <div className="pp-activity-modal-stage">
                <img
                  className="pp-activity-modal-media"
                  src={activeActivity.mediaUrl}
                  alt={`${activeActivity.name} demonstration`}
                />
              </div>
            )}

            <div className="pp-timer-box" aria-live="polite">
              <div className="pp-timer-row">
                <span className={`pp-timer-readout ${timerPhase === 'ready' ? 'is-prep' : timerPhase === 'countdown' ? 'is-countdown' : ''}`}>
                  {timerPhase === 'ready'
                    ? 'Are you ready?'
                    : timerPhase === 'countdown'
                      ? prepCount
                      : formatDurationSeconds(remainingSeconds)}
                </span>
                <span className="pp-timer-status">
                  {timerPhase === 'ready'
                    ? 'Get into position'
                    : timerPhase === 'countdown'
                      ? 'Starting in…'
                      : timerPhase === 'done'
                        ? 'Done! Well done.'
                        : timerPhase === 'running'
                          ? 'In progress'
                          : 'Paused'}
                </span>
              </div>
              <div className="pp-timer-track" aria-hidden="true">
                <div
                  className="pp-timer-fill"
                  style={{
                    width: `${timerPhase === 'ready' || timerPhase === 'countdown' ? 0 : progressPct}%`,
                  }}
                />
              </div>
              <div className="pp-action-row">
                {(timerPhase === 'ready' || timerPhase === 'countdown') && (
                  <button type="button" className="pp-action-btn" onClick={skipPrep}>
                    Start now
                  </button>
                )}
                {(timerPhase === 'running' || timerPhase === 'paused') && (
                  <>
                    <button
                      type="button"
                      className="pp-action-btn"
                      onClick={() => setTimerPhase((p) => (p === 'running' ? 'paused' : 'running'))}
                    >
                      {timerPhase === 'running' ? 'Pause' : 'Resume'}
                    </button>
                    <button type="button" className="pp-action-btn pp-action-secondary" onClick={restartTimer}>
                      Restart
                    </button>
                  </>
                )}
                {timerPhase === 'done' && (
                  <button type="button" className="pp-action-btn" onClick={restartTimer}>
                    Do again
                  </button>
                )}
                <button type="button" className="pp-action-btn pp-action-secondary" onClick={closeExercise}>
                  Close
                </button>
              </div>
            </div>

            {activeActivity.steps && activeActivity.steps.length > 0 && (
              <ol className="pp-activity-steps pp-activity-steps-modal">
                {activeActivity.steps.map((step, stepIdx) => (
                  <li key={stepIdx}>{step}</li>
                ))}
              </ol>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════
   K. SETTINGS (with collapsible sidebar for secondary items)
   ═══════════════════════════════════════════════════════════ */
type SettingsTab = 'personal' | 'health' | 'aiPrefs' | 'privacy' | 'accessibility' | 'app'
type AppPanelKey = 'phone' | 'notifications' | 'permissions' | 'help' | 'about' | 'terms' | null

function SettingsSection({ t, setLocale }: { t: Record<string, string>; setLocale: (l: Locale) => void }) {
  const [activeTab, setActiveTab] = useState<SettingsTab>('personal')
  const [sidebarOpen, setSidebarOpen] = useState(true)

  const settingsSidebarItems: Array<{ key: SettingsTab; label: string; icon: React.ReactNode }> = [
    { key: 'personal', label: t.personalDetails, icon: Icons.person },
    { key: 'health', label: t.healthAndCare, icon: Icons.health },
    { key: 'aiPrefs', label: t.aiPreferences, icon: Icons.ai },
    { key: 'privacy', label: t.privacyAndTerms, icon: Icons.privacy },
    { key: 'accessibility', label: t.accessibilityTitle, icon: Icons.accessibility },
    { key: 'app', label: t.appAndAccount, icon: Icons.settings },
  ]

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
        <h2 id="profile-section-title" className="pp-detail-title">{t.settingsTitle}</h2>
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
          <span>{sidebarOpen ? t.hideMenu : currentItem?.label ?? t.menu}</span>
        </button>
      </div>

      <div className={`pp-settings-layout ${sidebarOpen ? 'sidebar-open' : 'sidebar-collapsed'}`}>
        {sidebarOpen && (
          <aside id="pp-settings-sidebar" className="pp-settings-sidebar" aria-label={t.settingsTitle}>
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
    setStatusMessage(t.phoneUpdated)
  }

  async function handleSignOut() {
    if (firebaseServices) {
      await signOutOfSwayam()
    } else {
      setStatusMessage(t.signOut)
    }
  }

  return (
    <div className="pp-detail-section">
      <h2 className="pp-detail-title">{t.appAndAccount}</h2>
      <p className="pp-detail-desc">{t.appAccountDesc}</p>
      {statusMessage && <div className="pp-status-banner" role="status">{statusMessage}</div>}

      <div className="pp-settings-list">
        <SettingsRow label={t.changePhoneNumber} value={p.phoneNumber} expanded={openPanel === 'phone'} onClick={() => togglePanel('phone')} />
        {openPanel === 'phone' && (
          <form className="pp-accordion-panel" onSubmit={savePhone}>
            <label className="pp-field">
              <span>{t.phone}</span>
              <input value={phoneDraft} onChange={(e) => setPhoneDraft(e.target.value)} placeholder="+91 98765 00000" required />
            </label>
            <div className="pp-action-row">
              <button type="submit" className="pp-action-btn">{t.savePhone}</button>
              <button type="button" className="pp-action-btn pp-action-secondary" onClick={() => setOpenPanel(null)}>{t.cancel}</button>
            </div>
          </form>
        )}

        <SettingsRow label={t.notificationSettings} expanded={openPanel === 'notifications'} onClick={() => togglePanel('notifications')} />
        {openPanel === 'notifications' && (
          <div className="pp-accordion-panel">
            <label className="pp-check-row">
              <input type="checkbox" checked={p.notifications.medicationReminders} onChange={(e) => p.updateNotifications({ medicationReminders: e.target.checked })} />
              <span>{t.medReminders}</span>
            </label>
            <label className="pp-check-row">
              <input type="checkbox" checked={p.notifications.dailyCheckins} onChange={(e) => p.updateNotifications({ dailyCheckins: e.target.checked })} />
              <span>{t.dailyCheckinPrompts}</span>
            </label>
            <label className="pp-check-row">
              <input type="checkbox" checked={p.notifications.quietHours} onChange={(e) => p.updateNotifications({ quietHours: e.target.checked })} />
              <span>{t.respectQuietHours}</span>
            </label>
            <label className="pp-check-row">
              <input type="checkbox" checked={p.notifications.soundAndVibration} onChange={(e) => p.updateNotifications({ soundAndVibration: e.target.checked })} />
              <span>{t.soundAndVibration}</span>
            </label>
          </div>
        )}

        <SettingsRow label={t.appPermissions} expanded={openPanel === 'permissions'} onClick={() => togglePanel('permissions')} />
        {openPanel === 'permissions' && (
          <div className="pp-accordion-panel">
            <label className="pp-check-row">
              <input type="checkbox" checked={p.appPermissions.microphone} onChange={(e) => p.updateAppPermissions({ microphone: e.target.checked })} />
              <span>{t.micForPushToTalk}</span>
            </label>
            <label className="pp-check-row">
              <input type="checkbox" checked={p.appPermissions.camera} onChange={(e) => p.updateAppPermissions({ camera: e.target.checked })} />
              <span>{t.cameraForScanning}</span>
            </label>
            <label className="pp-check-row">
              <input type="checkbox" checked={p.appPermissions.autoListening} onChange={(e) => p.updateAppPermissions({ autoListening: e.target.checked })} />
              <span>{t.autoListening}</span>
            </label>
          </div>
        )}

        <SettingsRow label={t.helpAndSupport} expanded={openPanel === 'help'} onClick={() => togglePanel('help')} />
        {openPanel === 'help' && (
          <div className="pp-accordion-panel">
            <p>{t.helpText}</p>
            <button type="button" className="pp-action-btn pp-action-secondary" onClick={() => {
              p.resetProfile()
              setStatusMessage(t.demoProfileRestored)
            }}>
              {t.restoreDefaultProfile}
            </button>
          </div>
        )}

        <SettingsRow label={t.aboutCompanion} expanded={openPanel === 'about'} onClick={() => togglePanel('about')} />
        {openPanel === 'about' && (
          <div className="pp-accordion-panel">
            <p>{t.aboutText}</p>
          </div>
        )}

        <SettingsRow label={t.termsAndPrivacy} expanded={openPanel === 'terms'} onClick={() => togglePanel('terms')} />
        {openPanel === 'terms' && (
          <div className="pp-accordion-panel">
            <p>{t.termsText}</p>
          </div>
        )}
      </div>

      <div className="pp-settings-danger-zone">
        <button type="button" className="pp-action-btn pp-action-danger" onClick={() => void handleSignOut()}>
          {t.signOut ?? 'Sign out'}
        </button>
        {confirmDelete ? (
          <div className="pp-confirm-box">
            <span>{t.resetLocalConfirm}</span>
            <div className="pp-action-row">
              <button type="button" className="pp-action-btn pp-action-danger" onClick={() => {
                p.resetProfile()
                setConfirmDelete(false)
                setStatusMessage(t.localDataCleared)
              }}>
                {t.confirmDelete}
              </button>
              <button type="button" className="pp-action-btn pp-action-secondary" onClick={() => setConfirmDelete(false)}>
                {t.cancel}
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className="pp-action-btn pp-action-danger-outline" onClick={() => setConfirmDelete(true)}>
            {t.deleteAccount}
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
  const t = useT()
  const locale = useAppStore((s) => s.locale)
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
        if (active) setError(t.historyLoadError)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
      stopPlayback()
    }
  }, [t.historyLoadError])

  async function handleSpeak(id: string, text: string, targetLocale: string) {
    if (playingId === id) {
      stopPlayback()
      return
    }
    stopPlayback()
    if (!text.trim()) return
    setPlayingId(id)
    try {
      const { data } = await speakText({ text, locale: targetLocale })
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
          <h2 id="profile-section-title">{t.voiceScanHistory}</h2>
          <p className="pp-detail-desc">{t.historyDesc}</p>
        </div>
      </div>

      {loading && <p className="pp-detail-desc">{t.loadingHistory}</p>}
      {error && <p className="pp-detail-desc" role="alert">{error}</p>}

      {!loading && scans.length === 0 && chats.length === 0 && (
        <div className="pp-card">
          <p className="pp-detail-desc">{t.noHistoryYet}</p>
        </div>
      )}

      {scans.length > 0 && (
        <>
          <div className="pp-section-label">{t.savedScanSummaries}</div>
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
                      onClick={() => void handleSpeak(entry.id, summaryText, entry.locale || `${locale}-IN`)}
                    >
                      {isPlaying ? t.camStopBtn : t.camListenBtn}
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
          <div className="pp-section-label">{t.voiceConversations}</div>
          <div className="pp-history-list">
            {chats.map((chat) => {
              const lastReply = [...chat.messages].reverse().find((m) => m.role === 'assistant')?.text ?? ''
              const isPlaying = playingId === chat.sessionId
              return (
                <div key={chat.sessionId} className="pp-history-card">
                  <div className="pp-history-head">
                    <span className="pp-history-tag">{t.voiceChatTag}</span>
                    {lastReply && (
                      <button
                        type="button"
                        className={`pp-history-speak ${isPlaying ? 'is-playing' : ''}`}
                        onClick={() => void handleSpeak(chat.sessionId, lastReply, `${locale}-IN`)}
                      >
                        {isPlaying ? t.camStopBtn : t.camListenBtn}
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
