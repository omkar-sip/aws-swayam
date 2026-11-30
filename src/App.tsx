import { useEffect, useRef, useState } from 'react'
import { HugeiconsIcon } from '@hugeicons/react'
import { Home01Icon, User02Icon } from '@hugeicons/core-free-icons'
import { getLocaleName, getMessages, locales, translateData, type Locale } from './lib/i18n'
import { useAppStore, type Destination } from './store/appStore'
import { useAuthStore } from './store/authStore'
import { useProfileStore } from './store/profileStore'
import { firebaseServices } from './lib/firebaseClient'
import { signOutOfSwayam, subscribeToAuthSession } from './lib/auth'
import { getMyRoleRequest, submitRoleRequest } from './lib/roleRequests'
import { respondToReminderOnBackend } from './lib/reminders'
import { LOCAL_EMERGENCY_GUIDANCE, triggerEmergencySos } from './lib/emergencySos'
import { confirmVoiceAction, runVoiceTurn, saveConversation, type ChatTurn } from './lib/workflows'
import { matchesDonePhrase, matchesWakeWord, stripDonePhrase } from './lib/wakeWord'
import { pathForAppState, resolveRoute } from './lib/routes'
import { markTourSeen, shouldAutoStartTour, startSwayamTour } from './lib/tour'
import AuthPanel from './components/AuthPanel'
import CameraView from './components/CameraView'
import ErrorBoundary from './components/ErrorBoundary'
import ProfilePage from './components/ProfilePage'
import { VoiceChatOverlay, VoiceOrb, type OrbVoiceState } from './components/VoiceOrb'

type IconName = 'home' | 'camera' | 'profile' | 'mic' | 'heart' | 'clock' | 'shield' | 'chevron' | 'sparkle' | 'sun' | 'moon' | 'wave'

function Icon({ name, size = 24 }: { name: IconName; size?: number }) {
  if (name === 'home') return <HugeiconsIcon icon={Home01Icon} size={size} strokeWidth={2} aria-hidden="true" />
  if (name === 'profile') return <HugeiconsIcon icon={User02Icon} size={size} strokeWidth={2} aria-hidden="true" />
  const paths: Record<Exclude<IconName, 'home' | 'profile'>, React.ReactNode> = {
    camera: <>
      <path d="M4 8V6a2 2 0 0 1 2-2h2" />
      <path d="M16 4h2a2 2 0 0 1 2 2v2" />
      <path d="M20 16v2a2 2 0 0 1-2 2h-2" />
      <path d="M8 20H6a2 2 0 0 1-2-2v-2" />
      <path d="M8 12h8" />
    </>,
    mic: <><rect x="8" y="3" width="8" height="12" rx="4" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6" /></>,
    heart: <path d="M20.8 8.8c0 5-8.8 10.2-8.8 10.2S3.2 13.8 3.2 8.8A4.7 4.7 0 0 1 12 6a4.7 4.7 0 0 1 8.8 2.8Z" />,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    shield: <path d="M12 3 20 6v5c0 5-3.3 8.4-8 10-4.7-1.6-8-5-8-10V6l8-3Z" />,
    chevron: <path d="m9 6 6 6-6 6" />,
    sparkle: <><path d="m12 3 1.4 5.6L19 10l-5.6 1.4L12 17l-1.4-5.6L5 10l5.6-1.4L12 3Z" /><path d="m19 16 .6 2.4L22 19l-2.4.6L19 22l-.6-2.4L16 19l2.4-.6L19 16Z" /></>,
    sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" /></>,
    moon: <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z" />,
    wave: <path d="M2 12c1.5-3 4-5 6-5s3 2 4 2 2-2 4-2 4.5 2 6 5" />,
  }
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>
}

function getTimeGreeting(t: Record<string, string>): { text: string; icon: IconName } {
  const hour = new Date().getHours()
  if (hour >= 5 && hour < 12) return { text: t.goodMorning, icon: 'sun' }
  if (hour >= 12 && hour < 17) return { text: t.goodAfternoon, icon: 'sun' }
  if (hour >= 17 && hour < 21) return { text: t.goodEvening, icon: 'moon' }
  return { text: t.goodNight, icon: 'moon' }
}

function App() {
  const { destination, locale, setDestination, setLocale } = useAppStore()
  const session = useAuthStore((state) => state.session)
  const authStatus = useAuthStore((state) => state.authStatus)
  const setSession = useAuthStore((state) => state.setSession)
  const setAuthError = useAuthStore((state) => state.setAuthError)
  const setRoleRequest = useAuthStore((state) => state.setRoleRequest)
  const setRoleRequestStatus = useAuthStore((state) => state.setRoleRequestStatus)
  const reminders = useProfileStore((state) => state.reminders)
  const profileSection = useProfileStore((state) => state.section)
  const activeReminders = reminders.filter((r) => r.active)
  const t = getMessages(locale)
  const [liveMessage, setLiveMessage] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const [menuGroup, setMenuGroup] = useState<'care' | 'scanner' | 'resources' | null>(null)
  const [bellOpen, setBellOpen] = useState(false)
  const [dueReminder, setDueReminder] = useState<(typeof reminders)[number] | null>(null)
  const firedKeysRef = useRef<Set<string>>(new Set())
  const routeHydratedRef = useRef(false)
  const sawSignedOutRef = useRef(false)
  const autoTourTriggeredRef = useRef(false)

  useEffect(() => {
    const applyBrowserRoute = () => {
      const resolved = resolveRoute(window.location.pathname)
      setDestination(resolved.destination)
      useProfileStore.getState().setSection(resolved.profileSection)
    }
    applyBrowserRoute()
    routeHydratedRef.current = true
    window.addEventListener('popstate', applyBrowserRoute)
    return () => window.removeEventListener('popstate', applyBrowserRoute)
  }, [setDestination])

  useEffect(() => {
    if (!routeHydratedRef.current) return
    const nextPath = pathForAppState(destination, profileSection, window.location.pathname)
    const nextUrl = `${nextPath}${window.location.search}${window.location.hash}`
    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`
    if (nextUrl !== currentUrl) {
      window.history.replaceState(null, '', nextUrl)
    }
  }, [destination, profileSection])

  useEffect(() => {
    document.documentElement.lang = `${locale}-IN`
  }, [locale])

  useEffect(() => {
    if (authStatus === 'signed-out') {
      sawSignedOutRef.current = true
      autoTourTriggeredRef.current = false
      return
    }
    if (
      authStatus !== 'signed-in' ||
      !session ||
      destination !== 'home' ||
      dueReminder ||
      menuOpen ||
      autoTourTriggeredRef.current
    ) {
      return
    }
    if (!shouldAutoStartTour(session.user.uid, sawSignedOutRef.current)) {
      autoTourTriggeredRef.current = true
      return
    }

    const uid = session.user.uid
    const timer = window.setTimeout(() => {
      autoTourTriggeredRef.current = true
      sawSignedOutRef.current = false
      startSwayamTour(useAppStore.getState().locale, {
        onDone: () => markTourSeen(uid),
      })
    }, 350)

    return () => window.clearTimeout(timer)
  }, [authStatus, session, destination, dueReminder, menuOpen])

  useEffect(() => {
    const checkReminders = () => {
      const now = new Date()
      const dateKey = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}-${now.getHours()}:${now.getMinutes()}`
      for (const r of activeReminders) {
        const nowMs = now.getTime()
        if (r.snoozeUntilMillis && nowMs < r.snoozeUntilMillis) continue
        const key = `${r.id}:${dateKey}`
        if (firedKeysRef.current.has(key)) continue
        let isDue = Boolean(r.snoozeUntilMillis && nowMs >= r.snoozeUntilMillis)
        const timeMatch = r.time.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i)
        if (!isDue && timeMatch) {
          let hour = Number(timeMatch[1])
          const minute = Number(timeMatch[2])
          const ampm = timeMatch[3]?.toUpperCase()
          if (ampm === 'PM' && hour < 12) hour += 12
          if (ampm === 'AM' && hour === 12) hour = 0
          isDue = now.getHours() === hour && now.getMinutes() === minute
        } else if (!isDue) {
          const everyMatch = r.frequency.match(/every\s+(\d+)\s+hour/i)
          if (everyMatch) {
            const interval = Math.max(1, Number(everyMatch[1]))
            isDue = now.getMinutes() === 0 && now.getHours() % interval === 0
          }
        }
        if (isDue) {
          firedKeysRef.current.add(key)
          if (r.snoozeUntilMillis) {
            useProfileStore.getState().updateReminder(r.id, { snoozeUntilMillis: null })
          }
          setDueReminder(r)
          setLiveMessage(`Reminder: ${r.name}`)
          if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            try {
              new Notification('Swayam Reminder', { body: `${r.name}${r.time ? ` · ${r.time}` : ''}` })
            } catch { /* ignore */ }
          }
          break
        }
      }
    }
    checkReminders()
    const id = window.setInterval(checkReminders, 15000)
    return () => window.clearInterval(id)
  }, [activeReminders])

  useEffect(() => {
    return subscribeToAuthSession((nextSession) => {
      setSession(nextSession)
      if (nextSession?.role === 'unassigned') {
        setRoleRequestStatus('loading')
        void getMyRoleRequest().then(async (request) => {
          if (request) {
            setRoleRequest(request)
            setRoleRequestStatus('submitted')
            return
          }
          const { requestedRole, guardianInviteId } = useAuthStore.getState()
          if (requestedRole && (requestedRole === 'senior' || guardianInviteId.trim())) {
            setRoleRequestStatus('submitting')
            await submitRoleRequest(requestedRole, guardianInviteId)
            const saved = await getMyRoleRequest()
            setRoleRequest(saved)
            setRoleRequestStatus('submitted')
          } else {
            setRoleRequest(null)
            setRoleRequestStatus('idle')
          }
        }).catch((error: unknown) => {
          setRoleRequestStatus('error')
          setAuthError(error instanceof Error ? error.message : t.authError)
        })
      } else {
        setRoleRequest(null)
        setRoleRequestStatus('idle')
      }
    }, (error) => setAuthError(error.message))
  }, [setAuthError, setRoleRequest, setRoleRequestStatus, setSession, t.authError])

  function navigate(next: Destination) {
    setDestination(next)
    setLiveMessage(`${t[next]} opened`)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  if (firebaseServices && authStatus === 'loading') {
    return (
      <main className="auth-gate-shell" aria-busy="true">
        <div className="auth-loading-card">
          <img className="auth-swayam-logo" src="/swayam_logo_no_bg.webp" alt="Swayam" />
          <p>Checking your session…</p>
        </div>
      </main>
    )
  }

  if (firebaseServices && !session) {
    return (
      <main className="auth-gate-shell">
        <AuthPanel t={t} />
      </main>
    )
  }

  if (destination === 'camera') {
    return (
      <ErrorBoundary fallbackTitle="Camera unavailable" onReset={() => navigate('home')}>
        <CameraView onClose={() => navigate('home')} />
      </ErrorBoundary>
    )
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <header className="topbar">
        <button className="brand" onClick={() => navigate('home')} aria-label="Swayam home">
          <img className="brand-logo" src="/swayam_logo_no_bg.webp" alt="Swayam" />
        </button>
        <div className="topbar-actions">
          <button
            type="button"
            className="icon-button bell-btn"
            aria-label={`Reminders (${activeReminders.length} active)`}
            aria-expanded={bellOpen}
            onClick={() => {
              setBellOpen((prev) => !prev)
              setMenuOpen(false)
            }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
              <path d="M13.73 21a2 2 0 0 1-3.46 0" />
            </svg>
            {activeReminders.length > 0 && <span className="bell-badge">{activeReminders.length}</span>}
          </button>

          <button
            type="button"
            className="icon-button"
            aria-label="Menu & language settings"
            aria-expanded={menuOpen}
            onClick={() => {
              setMenuOpen((prev) => !prev)
              setBellOpen(false)
            }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </button>

          {bellOpen && (
            <div className="topbar-popover" role="region" aria-label={t.reminders}>
              <div className="popover-head">
                <strong>{t.reminders}</strong>
                {typeof Notification !== 'undefined' && Notification.permission === 'default' && (
                  <button
                    type="button"
                    className="popover-mini-btn"
                    onClick={() => void Notification.requestPermission()}
                  >
                    {t.enableAlerts}
                  </button>
                )}
              </div>
              {activeReminders.length === 0 ? (
                <p className="popover-empty">{t.noActiveReminders}</p>
              ) : (
                <ul className="bell-list">
                  {activeReminders.map((r) => (
                    <li key={r.id}>
                      <div>
                        <strong>{translateData(t, r.name)}</strong>
                        <small>{r.time ? `${r.time} · ` : ''}{translateData(t, r.frequency)}</small>
                      </div>
                      <button
                        type="button"
                        className="popover-mini-btn"
                        onClick={() => {
                          setBellOpen(false)
                          setDueReminder(r)
                        }}
                      >
                        {t.preview}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <button
                type="button"
                className="popover-footer-btn"
                onClick={() => {
                  setBellOpen(false)
                  useProfileStore.getState().setSection('reminders')
                  navigate('profile')
                }}
              >
                {t.manageRemindersLink}
              </button>
            </div>
          )}

          {menuOpen && (
            <div
              className="sidebar-backdrop"
              role="dialog"
              aria-modal="true"
              aria-label={t.menu}
              onClick={(e) => {
                if (e.target === e.currentTarget) setMenuOpen(false)
              }}
            >
              <aside className="sidebar-drawer">
                <div className="sidebar-head">
                  <strong>{t.menu}</strong>
                  <button
                    type="button"
                    className="sidebar-close"
                    aria-label="Close menu"
                    onClick={() => setMenuOpen(false)}
                  >
                    ×
                  </button>
                </div>

                <button
                  type="button"
                  className="sidebar-user-card"
                  onClick={() => {
                    setMenuOpen(false)
                    useProfileStore.getState().setSection('main')
                    navigate('profile')
                  }}
                >
                  <span className="sidebar-user-avatar" aria-hidden="true">
                    <HugeiconsIcon icon={User02Icon} size={20} strokeWidth={1.9} />
                  </span>
                  <span className="sidebar-user-copy">
                    <strong>{session?.user.displayName?.trim() || session?.user.phoneNumber || session?.user.email?.split('@')[0] || t.profile}</strong>
                    <small>{t.manageProfileSubtitle}</small>
                  </span>
                  <span className="sidebar-chevron" aria-hidden="true">›</span>
                </button>

                <nav className="sidebar-nav" aria-label="Sidebar navigation">
                  <button
                    type="button"
                    className="sidebar-row sidebar-row--home"
                    onClick={() => {
                      setMenuOpen(false)
                      navigate('home')
                    }}
                  >
                    <HugeiconsIcon icon={Home01Icon} size={18} strokeWidth={1.9} />
                    <span>{t.home}</span>
                  </button>

                  <div className="sidebar-group">
                    <button
                      type="button"
                      className="sidebar-row"
                      aria-expanded={menuGroup === 'care'}
                      onClick={() => setMenuGroup((prev) => (prev === 'care' ? null : 'care'))}
                    >
                      <span>{t.careAndReminders}</span>
                      <span className={`sidebar-caret ${menuGroup === 'care' ? 'is-open' : ''}`} aria-hidden="true">⌄</span>
                    </button>
                    {menuGroup === 'care' && (
                      <div className="sidebar-sublist">
                        <button type="button" onClick={() => { setMenuOpen(false); useProfileStore.getState().setSection('reminders'); navigate('profile') }}>{t.reminders}</button>
                        <button type="button" onClick={() => { setMenuOpen(false); useProfileStore.getState().setSection('routine'); navigate('profile') }}>{t.myDailyRoutine}</button>
                        <button type="button" onClick={() => { setMenuOpen(false); useProfileStore.getState().setSection('activities'); navigate('profile') }}>{t.activitiesAndExercises}</button>
                      </div>
                    )}
                  </div>

                  <div className="sidebar-group">
                    <button
                      type="button"
                      className="sidebar-row"
                      aria-expanded={menuGroup === 'scanner'}
                      onClick={() => setMenuGroup((prev) => (prev === 'scanner' ? null : 'scanner'))}
                    >
                      <span>{t.smartScanner}</span>
                      <span className={`sidebar-caret ${menuGroup === 'scanner' ? 'is-open' : ''}`} aria-hidden="true">⌄</span>
                    </button>
                    {menuGroup === 'scanner' && (
                      <div className="sidebar-sublist">
                        <button type="button" onClick={() => { setMenuOpen(false); useAppStore.getState().setCameraMode('prescription'); navigate('camera') }}>{t.prescription}</button>
                        <button type="button" onClick={() => { setMenuOpen(false); useAppStore.getState().setCameraMode('food'); navigate('camera') }}>{t.food}</button>
                        <button type="button" onClick={() => { setMenuOpen(false); useAppStore.getState().setCameraMode('lab'); navigate('camera') }}>{t.lab}</button>
                      </div>
                    )}
                  </div>

                  <div className="sidebar-group">
                    <button
                      type="button"
                      className="sidebar-row"
                      aria-expanded={menuGroup === 'resources'}
                      onClick={() => setMenuGroup((prev) => (prev === 'resources' ? null : 'resources'))}
                    >
                      <span>{t.historyAndGuardians}</span>
                      <span className={`sidebar-caret ${menuGroup === 'resources' ? 'is-open' : ''}`} aria-hidden="true">⌄</span>
                    </button>
                    {menuGroup === 'resources' && (
                      <div className="sidebar-sublist">
                        <button type="button" onClick={() => { setMenuOpen(false); useProfileStore.getState().setSection('history'); navigate('profile') }}>{t.voiceScanHistory}</button>
                        <button type="button" onClick={() => { setMenuOpen(false); useProfileStore.getState().setSection('guardians'); navigate('profile') }}>{t.myFamilyGuardian}</button>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    className="sidebar-row"
                    onClick={() => {
                      setMenuOpen(false)
                      navigate('home')
                      window.setTimeout(() => startSwayamTour(locale), 180)
                    }}
                  >
                    <span>{t.takeTour}</span>
                    <span className="sidebar-chevron" aria-hidden="true">›</span>
                  </button>
                </nav>

                <div className="sidebar-settings">
                  <span className="sidebar-settings-label">{t.settingsUpper}</span>

                  <div className="sidebar-setting-row">
                    <div className="sidebar-setting-left">
                      <span className="sidebar-setting-icon" aria-hidden="true">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <circle cx="12" cy="12" r="10" />
                          <path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10Z" />
                        </svg>
                      </span>
                      <span>{t.languageLabel}</span>
                    </div>
                    <div className="sidebar-lang-segmented" role="group" aria-label="Choose language">
                      {(
                        [
                          { code: 'en', short: 'EN' },
                          { code: 'hi', short: 'हिं' },
                          { code: 'mr', short: 'म' },
                          { code: 'kn', short: 'ಕ' },
                        ] as const
                      ).map((item) => (
                        <button
                          key={item.code}
                          type="button"
                          className={`sidebar-lang-btn ${locale === item.code ? 'is-active' : ''}`}
                          onClick={() => setLocale(item.code)}
                          aria-label={getLocaleName(item.code)}
                        >
                          {item.short}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    className="sidebar-setting-row sidebar-setting-btn"
                    onClick={() => {
                      setMenuOpen(false)
                      useProfileStore.getState().setSection('privacy')
                      navigate('profile')
                    }}
                  >
                    <div className="sidebar-setting-left">
                      <span className="sidebar-setting-icon" aria-hidden="true">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
                          <path d="M14 2v6h6M16 13H8M16 17H8M10 9H8" />
                        </svg>
                      </span>
                      <span>{t.privacyAndTerms}</span>
                    </div>
                    <span className="sidebar-chevron" aria-hidden="true">›</span>
                  </button>

                  {session && (
                    <button
                      type="button"
                      className="sidebar-signout-btn"
                      onClick={() => {
                        setMenuOpen(false)
                        void signOutOfSwayam()
                      }}
                    >
                      {t.signOut}
                    </button>
                  )}
                </div>
              </aside>
            </div>
          )}
        </div>
      </header>

      {dueReminder && (
        <div className="reminder-alert-backdrop" role="alertdialog" aria-modal="true" aria-labelledby="due-reminder-title">
          <div className="reminder-alert-card">
            <span className="reminder-alert-badge">{t.reminderBadge}</span>
            <h2 id="due-reminder-title">{translateData(t, dueReminder.name)}</h2>
            <p>{dueReminder.time ? `${dueReminder.time} · ` : ''}{translateData(t, dueReminder.frequency)}</p>
            <div className="reminder-alert-actions" style={{ flexWrap: 'wrap' }}>
              <button
                type="button"
                className="button button-primary"
                onClick={() => {
                  const target = dueReminder
                  useProfileStore.getState().respondToReminder(target.id, 'completed')
                  setDueReminder(null)
                  setLiveMessage(`${target.name} marked completed`)
                  if (session?.role === 'senior') {
                    void respondToReminderOnBackend({ reminderId: target.id, occurrenceId: target.lastOccurrenceId ?? undefined, title: target.name, response: 'completed' }).catch(() => {})
                  }
                }}
              >
                ✅ Completed
              </button>
              <button
                type="button"
                className="button button-secondary"
                onClick={() => {
                  const target = dueReminder
                  useProfileStore.getState().respondToReminder(target.id, 'not_completed')
                  setDueReminder(null)
                  setLiveMessage(`${target.name} marked not completed`)
                  if (session?.role === 'senior') {
                    void respondToReminderOnBackend({ reminderId: target.id, occurrenceId: target.lastOccurrenceId ?? undefined, title: target.name, response: 'not_completed' }).catch(() => {})
                  }
                }}
              >
                ❌ Not Completed
              </button>
              <button
                type="button"
                className="button button-quiet"
                onClick={() => {
                  const target = dueReminder
                  useProfileStore.getState().respondToReminder(target.id, 'snoozed', 15)
                  setDueReminder(null)
                  setLiveMessage(`${target.name} snoozed for 15 minutes`)
                  if (session?.role === 'senior') {
                    void respondToReminderOnBackend({ reminderId: target.id, occurrenceId: target.lastOccurrenceId ?? undefined, title: target.name, response: 'snoozed', snoozeMinutes: 15 }).catch(() => {})
                  }
                }}
              >
                ⏰ Remind Later
              </button>
            </div>
          </div>
        </div>
      )}

      <main id="main-content" className="page-content" tabIndex={-1}>
        <div className="sr-only" role="status" aria-live="polite">{liveMessage}</div>
        {destination === 'home' && <HomeView t={t} locale={locale} setLiveMessage={setLiveMessage} navigate={navigate} />}
        {destination === 'profile' && <ProfilePage t={t} setLocale={setLocale} />}
      </main>

      <nav className="bottom-nav" aria-label="Primary navigation">
        <NavButton active={destination === 'home'} icon="home" label={t.home} onClick={() => navigate('home')} />
        <NavButton active={false} icon="camera" label={t.camera} prominent onClick={() => navigate('camera')} />
        <NavButton active={destination === 'profile'} icon="profile" label={t.profile} onClick={() => navigate('profile')} />
      </nav>
    </div>
  )
}

function NavButton({ active, icon, label, prominent, onClick }: { active: boolean; icon: IconName; label: string; prominent?: boolean; onClick: () => void }) {
  return <button className={`nav-button ${active ? 'active' : ''} ${prominent ? 'prominent' : ''}`} onClick={onClick} aria-label={label} aria-current={active ? 'page' : undefined}><span className="nav-icon"><Icon name={icon} size={prominent ? 24 : 22} /></span><span className="nav-label">{label}</span></button>
}

function encodePcmWav(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2)
  const view = new DataView(buffer)
  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i))
  }
  writeString(0, 'RIFF')
  view.setUint32(4, 36 + samples.length * 2, true)
  writeString(8, 'WAVE')
  writeString(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  writeString(36, 'data')
  view.setUint32(40, samples.length * 2, true)
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]))
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true)
  }
  return new Blob([buffer], { type: 'audio/wav' })
}

async function convertBlobToWav(blob: Blob): Promise<{ wavBlob: Blob; mimeType: string }> {
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
  if (!AudioCtx) return { wavBlob: blob, mimeType: blob.type || 'audio/webm' }
  const ctx = new AudioCtx()
  try {
    const arrayBuffer = await blob.arrayBuffer()
    const decoded = await ctx.decodeAudioData(arrayBuffer)
    const targetRate = 16000
    const frameCount = Math.max(1, Math.ceil(decoded.duration * targetRate))
    const offline = new OfflineAudioContext(1, frameCount, targetRate)
    const source = offline.createBufferSource()
    source.buffer = decoded
    source.connect(offline.destination)
    source.start(0)
    const rendered = await offline.startRendering()
    const wavBlob = encodePcmWav(rendered.getChannelData(0), targetRate)
    return { wavBlob, mimeType: 'audio/wav' }
  } catch {
    return { wavBlob: blob, mimeType: blob.type || 'audio/webm' }
  } finally {
    void ctx.close().catch(() => { })
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : ''
      const comma = result.indexOf(',')
      resolve(comma >= 0 ? result.slice(comma + 1) : result)
    }
    reader.onerror = () => reject(new Error('Could not read recorded audio.'))
    reader.readAsDataURL(blob)
  })
}

function createChatSessionId() {
  return `chat_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

function HomeView({ t, locale, setLiveMessage, navigate }: { t: Record<string, string>; locale: Locale; setLiveMessage: (message: string) => void; navigate: (destination: Destination) => void }) {
  const { voiceState, setVoiceState, setCameraMode, setLocale, typedMessage, setTypedMessage } = useAppStore()
  const session = useAuthStore((state) => state.session)
  const [voiceOverlayOpen, setVoiceOverlayOpen] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [chatSessionId, setChatSessionId] = useState(createChatSessionId)
  const [messages, setMessages] = useState<ChatTurn[]>([])
  const [heardTranscript, setHeardTranscript] = useState('')
  const [responseText, setResponseText] = useState('')
  const [confirmationToken, setConfirmationToken] = useState<string | null>(null)
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [voiceError, setVoiceError] = useState('')
  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const speechRecRef = useRef<{ stop: () => void; abort: () => void } | null>(null)
  const silenceTimerRef = useRef<number | null>(null)
  const messagesRef = useRef<ChatTurn[]>(messages)
  const chatSessionIdRef = useRef<string>(chatSessionId)
  const liveTranscriptRef = useRef('')
  const voiceOverlayOpenRef = useRef(voiceOverlayOpen)
  const pendingActionRef = useRef<{ intent: string; entities: Record<string, string> } | null>(null)
  messagesRef.current = messages
  chatSessionIdRef.current = chatSessionId
  voiceOverlayOpenRef.current = voiceOverlayOpen
  const isListening = voiceState === 'listening'
  const userName = session?.user.displayName?.trim() || session?.user.email?.split('@')[0] || session?.user.phoneNumber || 'Guest'
  const timeGreeting = getTimeGreeting(t)
  const orbState: OrbVoiceState = speaking ? 'speaking' : voiceState

  const bubbleText =
    orbState === 'idle'
      ? t.orbIdle
      : orbState === 'listening'
        ? t.orbListening
        : orbState === 'processing'
          ? t.orbThinking
          : t.orbSpeaking

  function stopSpeechRec() {
    if (speechRecRef.current) {
      try {
        speechRecRef.current.stop()
      } catch {
        // Ignore stop errors if recognition already ended.
      }
      speechRecRef.current = null
    }
  }

  function clearSilenceTimer() {
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current)
      silenceTimerRef.current = null
    }
  }

  function stopStream() {
    clearSilenceTimer()
    stopSpeechRec()
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    recorderRef.current = null
  }

  function stopPlayback() {
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current.removeAttribute('src')
    }
    setSpeaking(false)
  }

  useEffect(() => () => {
    stopStream()
    stopPlayback()
  }, [])

  // Passive phonetic wake-word listener ("hello", "hello swayam", etc.) when idle & mic granted.
  useEffect(() => {
    if (voiceState !== 'idle' || speaking) return
    const SpeechRecCtor = (window as unknown as {
      SpeechRecognition?: new () => {
        lang: string
        interimResults: boolean
        continuous: boolean
        onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
        onerror: (() => void) | null
        start: () => void
        stop: () => void
      }
      webkitSpeechRecognition?: new () => {
        lang: string
        interimResults: boolean
        continuous: boolean
        onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
        onerror: (() => void) | null
        start: () => void
        stop: () => void
      }
    }).SpeechRecognition || (window as unknown as { webkitSpeechRecognition?: never }).webkitSpeechRecognition
    if (!SpeechRecCtor) return

    let cancelled = false
    let wakeRec: { stop: () => void } | null = null

    const beginWake = () => {
      if (cancelled) return
      try {
        const rec = new SpeechRecCtor()
        rec.lang = `${locale}-IN`
        rec.interimResults = true
        rec.continuous = true
        // Allow up to 3 recognition alternatives so that soft / quiet speech
        // that scores lower confidence still reaches our matcher.
        ;(rec as unknown as { maxAlternatives?: number }).maxAlternatives = 3
        rec.onresult = (ev) => {
          // Scan ALL results (not just last-3) so we never miss the wake word
          // when the browser batches results on session resume.
          let combined = ''
          for (let i = 0; i < ev.results.length; i++) {
            const result = ev.results[i]
            // Check all alternatives for this result segment
            const altCount = (result as unknown as { length: number }).length ?? 1
            for (let a = 0; a < altCount; a++) {
              combined += ' ' + ((result as unknown as ArrayLike<{ transcript: string }>)[a]?.transcript ?? '')
            }
          }
          if (matchesWakeWord(combined)) {
            try { rec.stop() } catch { /* ignore */ }
            wakeRec = null
            if (!audioRef.current) audioRef.current = new Audio()
            setVoiceOverlayOpen(true)
            void startListening()
          }
        }
        rec.onerror = () => { }
        ;(rec as unknown as { onend?: (() => void) | null }).onend = () => {
          if (!cancelled) {
            // Reduced from 600 ms → 100 ms to minimize the deaf window
            // between recognition sessions.
            window.setTimeout(beginWake, 100)
          }
        }
        rec.start()
        wakeRec = rec
      } catch {
        // Browsers may block passive recognition before first mic grant.
      }
    }

    if (navigator.permissions?.query) {
      void navigator.permissions.query({ name: 'microphone' as PermissionName }).then((status) => {
        if (status.state === 'granted') beginWake()
      }).catch(() => { })
    }

    return () => {
      cancelled = true
      if (wakeRec) {
        try { wakeRec.stop() } catch { /* ignore */ }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voiceState, speaking, locale])

  function playReplyAudio(audioBase64: string | null | undefined, _text: string, onDone: () => void) {
    stopPlayback()
    if (audioBase64) {
      setSpeaking(true)
      const audio = audioRef.current ?? new Audio()
      audioRef.current = audio
      audio.src = `data:audio/wav;base64,${audioBase64}`
      audio.onended = () => {
        setSpeaking(false)
        onDone()
      }
      audio.onerror = () => {
        setSpeaking(false)
        onDone()
      }
      void audio.play().catch(() => {
        setSpeaking(false)
        onDone()
      })
      return
    }
    onDone()
  }

  async function processTurn(input: { transcript?: string; audioBase64?: string; mimeType?: string }) {
    setVoiceError('')
    setVoiceState('processing')
    setLiveMessage(t.processing)
    try {
      const currentMessages = messagesRef.current
      const history = currentMessages.map((m) => ({ role: m.role, text: m.text }))
      const { data } = await runVoiceTurn({ ...input, locale: `${locale}-IN`, includeTts: true, history })
      const nextShortLocale = data.locale?.split('-')[0]
      const activeLocale: Locale =
        nextShortLocale === 'hi' || nextShortLocale === 'mr' || nextShortLocale === 'kn' || nextShortLocale === 'en'
          ? nextShortLocale
          : locale
      if (activeLocale !== locale) {
        setLocale(activeLocale)
        const localeNameMap: Record<Locale, string> = {
          en: 'English',
          hi: 'Hindi',
          mr: 'Marathi',
          kn: 'Kannada',
        }
        useProfileStore.getState().updatePersonal({ preferredLanguage: localeNameMap[activeLocale] })
      }
      const userText = (data.transcript || input.transcript || '').trim()
      const nowIso = new Date().toISOString()
      setHeardTranscript(userText)
      setResponseText(data.responseText)
      setConfirmationToken(data.confirmationToken)
      setSuggestions(Array.isArray(data.suggestions) ? data.suggestions.slice(0, 3) : [])
      pendingActionRef.current = data.confirmationToken
        ? { intent: data.candidate.intent, entities: data.candidate.entities ?? {} }
        : null
      setLiveMessage(data.responseText)

      const appended: ChatTurn[] = []
      if (userText) appended.push({ role: 'user', text: userText, timestamp: nowIso })
      if (data.responseText) appended.push({ role: 'assistant', text: data.responseText, timestamp: nowIso })
      if (appended.length > 0) {
        const nextMessages = [...currentMessages, ...appended]
        messagesRef.current = nextMessages
        setMessages(nextMessages)
        const firstUserMsg = nextMessages.find((m) => m.role === 'user')?.text ?? 'Swayam conversation'
        void saveConversation({
          sessionId: chatSessionIdRef.current,
          title: firstUserMsg.slice(0, 60),
          messages: nextMessages,
        }).catch(() => { })
      }

      if (data.candidate.intent === 'document_explanation') {
        const mode = data.candidate.entities.mode
        if (mode === 'prescription' || mode === 'lab' || mode === 'food') setCameraMode(mode)
      }

      playReplyAudio(data.audioBase64, data.responseText, () => {
        if (data.candidate.intent === 'document_explanation') {
          setVoiceState('idle')
          archiveAndResetChat(false)
          navigate('camera')
        } else if (data.candidate.intent === 'open_profile') {
          setVoiceState('idle')
          const section = data.candidate.entities?.section
          if (section === 'reminders' || section === 'history' || section === 'guardians') {
            useProfileStore.getState().setSection(section)
          }
          archiveAndResetChat(false)
          navigate('profile')
        } else if (data.requiresConfirmation) {
          setVoiceState('ready')
        } else if (voiceOverlayOpenRef.current) {
          // Resume listening automatically after reply so the user can converse naturally.
          window.setTimeout(() => {
            if (voiceOverlayOpenRef.current) void startListening(activeLocale)
          }, 250)
        } else {
          setVoiceState('idle')
        }
      })
      if (data.requiresConfirmation) {
        setVoiceState('ready')
      }
    } catch (error) {
      setVoiceState('idle')
      setSpeaking(false)
      setVoiceError(error instanceof Error ? error.message : 'Could not reach Swayam voice service. Type below or try again.')
    }
  }

  function archiveAndResetChat(keepOpen: boolean) {
    const currentMessages = messagesRef.current
    if (currentMessages.length > 0) {
      const firstUserMsg = currentMessages.find((m) => m.role === 'user')?.text ?? 'Swayam conversation'
      const title = firstUserMsg.slice(0, 60)
      void saveConversation({ sessionId: chatSessionIdRef.current, title, messages: currentMessages }).catch(() => { })
    }
    cancelListening()
    const nextId = createChatSessionId()
    chatSessionIdRef.current = nextId
    messagesRef.current = []
    setChatSessionId(nextId)
    setMessages([])
    setHeardTranscript('')
    setResponseText('')
    setSuggestions([])
    if (!keepOpen) setVoiceOverlayOpen(false)
  }

  async function startListening(overrideLocale?: Locale) {
    const activeLocale = overrideLocale ?? locale
    stopPlayback()
    setVoiceError('')
    setHeardTranscript('')
    setResponseText('')
    setConfirmationToken(null)
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setVoiceError('Microphone is unavailable in this browser. Type what you want to say below.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream
      chunksRef.current = []
      const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : ''
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream)
      recorderRef.current = recorder
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data)
      }
      recorder.start()

      // Parallel browser SpeechRecognition for real-time live captions while recording.
      const SpeechRecCtor = (window as unknown as {
        SpeechRecognition?: new () => {
          lang: string
          interimResults: boolean
          continuous: boolean
          onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
          onerror: (() => void) | null
          start: () => void
          stop: () => void
          abort: () => void
        }
        webkitSpeechRecognition?: new () => {
          lang: string
          interimResults: boolean
          continuous: boolean
          onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
          onerror: (() => void) | null
          start: () => void
          stop: () => void
          abort: () => void
        }
      }).SpeechRecognition || (window as unknown as { webkitSpeechRecognition?: never }).webkitSpeechRecognition
      if (SpeechRecCtor) {
        try {
          const rec = new SpeechRecCtor()
          rec.lang = `${activeLocale}-IN`
          rec.interimResults = true
          rec.continuous = true
          rec.onresult = (ev) => {
            const parts: string[] = []
            for (let i = 0; i < ev.results.length; i++) {
              parts.push(ev.results[i][0]?.transcript ?? '')
            }
            const liveText = parts.join(' ').trim()
            if (liveText) {
              liveTranscriptRef.current = liveText
              setHeardTranscript(stripDonePhrase(liveText) || liveText)
              clearSilenceTimer()
              if (matchesDonePhrase(liveText)) {
                stopListening()
              } else {
                silenceTimerRef.current = window.setTimeout(() => {
                  stopListening()
                }, 4000)
              }
            }
          }
          rec.onerror = () => { }
          rec.start()
          speechRecRef.current = rec
        } catch {
          // Ignore if SpeechRecognition cannot start alongside MediaRecorder.
        }
      }

      setVoiceState('listening')
      setLiveMessage(t.listening)
    } catch {
      stopStream()
      setVoiceState('idle')
      setVoiceError('Allow microphone access or type your message below.')
    }
  }

  function stopListening() {
    const recorder = recorderRef.current
    if (!recorder || recorder.state === 'inactive') {
      stopStream()
      setVoiceState('idle')
      return
    }
    setVoiceState('processing')
    setLiveMessage(t.processing)
    recorder.onstop = async () => {
      const rawMime = recorder.mimeType || 'audio/webm'
      const rawBlob = new Blob(chunksRef.current, { type: rawMime })
      stopStream()
      if (rawBlob.size < 400) {
        setVoiceState('idle')
        setVoiceError('I did not catch that. Please tap the orb and speak clearly.')
        return
      }
      const { wavBlob, mimeType } = await convertBlobToWav(rawBlob)
      const audioBase64 = await blobToBase64(wavBlob)
      const cleanedTranscript = stripDonePhrase(liveTranscriptRef.current)
      liveTranscriptRef.current = ''
      await processTurn(cleanedTranscript ? { audioBase64, mimeType, transcript: cleanedTranscript } : { audioBase64, mimeType })
    }
    recorder.stop()
  }

  function cancelListening() {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.onstop = null
      recorderRef.current.stop()
    }
    stopStream()
    stopPlayback()
    setConfirmationToken(null)
    setVoiceError('')
    setVoiceState('idle')
    setLiveMessage(t.cancel)
  }

  function handleOrbTap() {
    if (!audioRef.current) audioRef.current = new Audio()
    if (!voiceOverlayOpen) {
      setVoiceOverlayOpen(true)
      if (voiceState === 'idle') void startListening()
      return
    }
    if (isListening) {
      stopListening()
    } else {
      void startListening()
    }
  }

  function submitTyped(event: React.FormEvent) {
    event.preventDefault()
    if (!audioRef.current) audioRef.current = new Audio()
    const text = typedMessage.trim()
    if (!text) return
    setTypedMessage('')
    setVoiceOverlayOpen(true)
    void processTurn({ transcript: text })
  }

  async function handleConfirmAction() {
    if (!confirmationToken) {
      setVoiceState('idle')
      setVoiceOverlayOpen(false)
      return
    }
    try {
      await confirmVoiceAction(confirmationToken)
      if (pendingActionRef.current?.intent === 'create_reminder') {
        const entities = pendingActionRef.current.entities
        useProfileStore.getState().addReminder({
          name: entities.title || 'Reminder',
          time: entities.localTime || 'Today',
          frequency: 'Daily',
          category: 'medication',
          active: true,
        })
      }
      pendingActionRef.current = null
      setConfirmationToken(null)
      setResponseText(t.savedNoted)
      setLiveMessage(t.savedNoted)
      setVoiceState('idle')
      setVoiceOverlayOpen(false)
    } catch (error) {
      setVoiceError(error instanceof Error ? error.message : 'Could not save confirmation.')
    }
  }

  return <section className="view home-view" aria-labelledby="home-title">
    <div className="home-primary">
      <div className="welcome-pill-row">
        <div className="welcome-pill" id="home-title">
          <span className="welcome-pill-icon" aria-hidden="true">
            <Icon name={timeGreeting.icon} size={20} />
          </span>
          <span>{timeGreeting.text}, {userName}</span>
        </div>
      </div>

      {/* Voice companion — 3D iridescent orb */}
      <div className="orb-stage-card">
        <VoiceOrb
          voiceState={orbState}
          bubbleText={bubbleText}
          ariaLabel={isListening ? t.stop : t.talk}
          disabled={voiceState === 'processing'}
          onTap={handleOrbTap}
        />
      </div>

      {/* Confirmation card */}
      {voiceState === 'ready' && responseText && <div className="confirmation-card" role="region" aria-labelledby="confirmation-title">
        <div className="confirmation-icon"><Icon name="heart" size={20} /></div>
        <div>
          <h2 id="confirmation-title">{responseText}</h2>
          <p>{heardTranscript ? `${t.youSaidPrefix} “${heardTranscript}”` : t.confirmSavePrompt}</p>
          <div className="button-row">
            <button className="button button-primary" onClick={() => void handleConfirmAction()}>{t.yes}</button>
            <button className="button button-secondary" onClick={() => void startListening()}>{t.change}</button>
            <button className="button button-quiet" onClick={cancelListening}>{t.cancel}</button>
          </div>
        </div>
      </div>}

      {/* Typed fallback — compact inline */}
      <form className="typed-inline" onSubmit={submitTyped}>
        <input
          id="typed-fallback"
          value={typedMessage}
          onChange={(event) => setTypedMessage(event.target.value)}
          placeholder={t.typeInstead}
          aria-label={t.typeInstead}
        />
        <button className="typed-send" type="submit" aria-label={t.send}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M12 5l7 7-7 7" /></svg>
        </button>
      </form>
    </div>

    {voiceOverlayOpen && (
      <VoiceChatOverlay
        voiceState={orbState}
        bubbleText={bubbleText}
        typedMessage={typedMessage}
        readbackText={responseText || t.readback}
        heardTranscript={heardTranscript}
        voiceError={voiceError}
        messages={messages}
        suggestions={suggestions}
        t={t}
        onTypedChange={setTypedMessage}
        onSubmitTyped={submitTyped}
        onSuggestionTap={(text) => {
          if (!audioRef.current) audioRef.current = new Audio()
          stopPlayback()
          cancelListening()
          void processTurn({ transcript: text })
        }}
        onOrbTap={handleOrbTap}
        onConfirm={() => void handleConfirmAction()}
        onRetry={() => void startListening()}
        onCancel={() => {
          cancelListening()
        }}
        onNewChat={() => archiveAndResetChat(true)}
        onClose={() => archiveAndResetChat(false)}
      />
    )}

    <div className="home-secondary">
      {/* Quick action cards — visual & large */}
      <div className="action-grid">
        <button className="action-card action-card--wellness" onClick={() => { setLiveMessage(`${t.checkIn} opened`); handleOrbTap() }}>
          <div className="action-card-visual">
            <img className="action-icon-img" src="/icons/wellness.webp" alt="" aria-hidden="true" />
          </div>
          <span className="action-card-label">{t.checkIn}</span>
        </button>
        <button className="action-card action-card--scan" onClick={() => navigate('camera')}>
          <div className="action-card-visual">
            <img className="action-icon-img" src="/icons/prescription.webp" alt="" aria-hidden="true" />
          </div>
          <span className="action-card-label">{t.prescription}</span>
        </button>
        <button className="action-card action-card--reminders" onClick={() => navigate('profile')}>
          <div className="action-card-visual">
            <img className="action-icon-img" src="/icons/reminders.webp" alt="" aria-hidden="true" />
          </div>
          <span className="action-card-label">{t.reminders}</span>
        </button>
        <button className="action-card action-card--guardian" onClick={() => navigate('profile')}>
          <div className="action-card-visual">
            <img className="action-icon-img" src="/icons/guardian.webp" alt="" aria-hidden="true" />
          </div>
          <span className="action-card-label">{t.guardian}</span>
        </button>
      </div>

      {/* Reminder strip */}
      <div className="reminder-card">
        <div className="reminder-card-icon">
          <Icon name="clock" size={22} />
        </div>
        <div className="reminder-card-body">
          <span className="reminder-card-eyebrow">{t.nextReminder}</span>
          <strong>{t.reminderText}</strong>
        </div>
        <button aria-label="Open reminders" onClick={() => navigate('profile')}>
          <Icon name="chevron" size={20} />
        </button>
      </div>

      {/* Privacy footer */}
      <div className="privacy-pill">
        <Icon name="shield" size={16} />
        <span>{t.privacyNotice}</span>
      </div>

      {/* Urgent Assistance (SOS) */}
      <SosCard setLiveMessage={setLiveMessage} />
    </div>
  </section>
}

function SosCard({ setLiveMessage }: { setLiveMessage: (msg: string) => void }) {
  const session = useAuthStore((state) => state.session)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [sending, setSending] = useState(false)
  const [statusText, setStatusText] = useState('')

  async function handleTriggerSos() {
    setSending(true)
    setStatusText('')
    try {
      if (session?.role === 'senior') {
        const res = await triggerEmergencySos()
        setStatusText(
          `Urgent alert sent (${res.eventTimeLabel}). ${res.localEmergencyGuidance}`,
        )
      } else {
        setStatusText(
          `Sign in as an elderly user to notify linked guardians automatically. ${LOCAL_EMERGENCY_GUIDANCE}`,
        )
      }
      setLiveMessage('Urgent assistance request recorded')
    } catch {
      setStatusText(
        `Could not reach guardian alert service right now. ${LOCAL_EMERGENCY_GUIDANCE}`,
      )
    } finally {
      setSending(false)
      setConfirmOpen(false)
    }
  }

  return (
    <div style={{ marginTop: '12px' }}>
      <button
        type="button"
        className="button button-secondary"
        style={{ width: '100%', borderColor: '#dc2626', color: '#b91c1c', fontWeight: 700 }}
        onClick={() => setConfirmOpen(true)}
      >
        🆘 Urgent Help (SOS)
      </button>
      {statusText && (
        <div className="reminder-card" role="alert" style={{ marginTop: '8px', borderColor: '#dc2626' }}>
          <div className="reminder-card-body">
            <strong>Emergency Assistance</strong>
            <small>{statusText}</small>
          </div>
        </div>
      )}
      {confirmOpen && (
        <div className="reminder-alert-backdrop" role="alertdialog" aria-modal="true" aria-labelledby="sos-dialog-title">
          <div className="reminder-alert-card">
            <span className="reminder-alert-badge" style={{ background: '#fee2e2', color: '#b91c1c' }}>Urgent Assistance</span>
            <h2 id="sos-dialog-title">Need immediate help?</h2>
            <p>{LOCAL_EMERGENCY_GUIDANCE}</p>
            <div className="reminder-alert-actions" style={{ flexWrap: 'wrap' }}>
              <button
                type="button"
                className="button button-primary"
                style={{ background: '#dc2626', borderColor: '#dc2626' }}
                disabled={sending}
                onClick={() => void handleTriggerSos()}
              >
                {sending ? 'Sending alert…' : 'Notify My Guardians Now'}
              </button>
              <button
                type="button"
                className="button button-secondary"
                disabled={sending}
                onClick={() => setConfirmOpen(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}


/* ProfileView moved to src/components/ProfilePage.tsx */

export default App
