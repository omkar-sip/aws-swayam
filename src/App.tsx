import { useEffect, useRef, useState } from 'react'
import { HugeiconsIcon } from '@hugeicons/react'
import { Home01Icon, User02Icon } from '@hugeicons/core-free-icons'
import { getLocaleName, getMessages, locales, type Locale } from './lib/i18n'
import { useAppStore, type Destination } from './store/appStore'
import { useAuthStore } from './store/authStore'
import { firebaseServices } from './lib/firebaseClient'
import { subscribeToAuthSession } from './lib/auth'
import { getMyRoleRequest, submitRoleRequest } from './lib/roleRequests'
import AuthPanel from './components/AuthPanel'
import CameraView from './components/CameraView'
import { VoiceChatOverlay, VoiceOrb } from './components/VoiceOrb'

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

function getTimeGreeting(): { text: string; icon: IconName } {
  const hour = new Date().getHours()
  if (hour >= 5 && hour < 12) return { text: 'Good morning', icon: 'sun' }
  if (hour >= 12 && hour < 17) return { text: 'Good afternoon', icon: 'sun' }
  if (hour >= 17 && hour < 21) return { text: 'Good evening', icon: 'moon' }
  return { text: 'Good night', icon: 'moon' }
}

function App() {
  const { destination, locale, setDestination, setLocale } = useAppStore()
  const session = useAuthStore((state) => state.session)
  const authStatus = useAuthStore((state) => state.authStatus)
  const setSession = useAuthStore((state) => state.setSession)
  const setAuthError = useAuthStore((state) => state.setAuthError)
  const setRoleRequest = useAuthStore((state) => state.setRoleRequest)
  const setRoleRequestStatus = useAuthStore((state) => state.setRoleRequestStatus)
  const t = getMessages(locale)
  const [liveMessage, setLiveMessage] = useState('')

  useEffect(() => {
    document.documentElement.lang = `${locale}-IN`
  }, [locale])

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
    return <CameraView onClose={() => navigate('home')} />
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <header className="topbar">
        <button className="brand" onClick={() => navigate('home')} aria-label="Swayam home">
          <span className="brand-mark"><Icon name="sparkle" size={22} /></span>
          <span>Swayam</span>
        </button>
        <div className="topbar-actions">
          <label className="language-picker">
            <span className="sr-only">Choose language</span>
            <select value={locale} onChange={(event) => setLocale(event.target.value as Locale)}>
              {locales.map((item) => <option value={item} key={item}>{getLocaleName(item)}</option>)}
            </select>
          </label>
        </div>
      </header>

      <main id="main-content" className="page-content" tabIndex={-1}>
        <div className="sr-only" role="status" aria-live="polite">{liveMessage}</div>
        {destination === 'home' && <HomeView t={t} setLiveMessage={setLiveMessage} navigate={navigate} />}
        {destination === 'profile' && <ProfileView t={t} setLocale={setLocale} />}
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

function HomeView({ t, setLiveMessage, navigate }: { t: Record<string, string>; setLiveMessage: (message: string) => void; navigate: (destination: Destination) => void }) {
  const { voiceState, setVoiceState, typedMessage, setTypedMessage } = useAppStore()
  const session = useAuthStore((state) => state.session)
  const [voiceOverlayOpen, setVoiceOverlayOpen] = useState(false)
  const timer = useRef<number | null>(null)
  const isListening = voiceState === 'listening'
  const userName = session?.user.displayName?.trim() || session?.user.email?.split('@')[0] || session?.user.phoneNumber || 'Guest'
  const timeGreeting = getTimeGreeting()

  const bubbleText =
    voiceState === 'idle'
      ? 'Say "Hello Swayam"!'
      : voiceState === 'listening'
        ? "I'm listening..."
        : voiceState === 'processing'
          ? 'Thinking...'
          : 'Speaking...'

  function startListening() {
    setVoiceState('listening')
    setLiveMessage(t.listening)
  }

  function stopListening() {
    setVoiceState('processing')
    setLiveMessage(t.processing)
    timer.current = window.setTimeout(() => {
      setVoiceState('ready')
      setLiveMessage(t.readback)
    }, 750)
  }

  function cancelListening() {
    if (timer.current) window.clearTimeout(timer.current)
    setVoiceState('idle')
    setLiveMessage(t.cancel)
  }

  function handleOrbTap() {
    if (!voiceOverlayOpen) {
      setVoiceOverlayOpen(true)
      if (voiceState === 'idle') {
        startListening()
      }
      return
    }
    if (isListening) {
      stopListening()
    } else {
      startListening()
    }
  }

  function submitTyped(event: React.FormEvent) {
    event.preventDefault()
    if (!typedMessage.trim()) return
    setVoiceState('ready')
    setLiveMessage(t.readback)
    setTypedMessage('')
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
          voiceState={voiceState}
          bubbleText={bubbleText}
          ariaLabel={isListening ? t.stop : t.talk}
          disabled={voiceState === 'processing'}
          onTap={handleOrbTap}
        />
      </div>

      {/* Confirmation card */}
      {voiceState === 'ready' && <div className="confirmation-card" role="region" aria-labelledby="confirmation-title">
        <div className="confirmation-icon"><Icon name="heart" size={20} /></div>
        <div>
          <h2 id="confirmation-title">{t.readback}</h2>
          <p>Nothing is saved yet. Please confirm what you want Swayam to remember.</p>
          <div className="button-row">
            <button className="button button-primary" onClick={() => setLiveMessage('Check-in confirmed')}>{t.yes}</button>
            <button className="button button-secondary" onClick={startListening}>{t.change}</button>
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
        voiceState={voiceState}
        bubbleText={bubbleText}
        typedMessage={typedMessage}
        readbackText={t.readback}
        t={t}
        onTypedChange={setTypedMessage}
        onSubmitTyped={submitTyped}
        onOrbTap={handleOrbTap}
        onConfirm={() => {
          setLiveMessage('Check-in confirmed')
          setVoiceState('idle')
          setVoiceOverlayOpen(false)
        }}
        onRetry={startListening}
        onCancel={() => {
          cancelListening()
          setVoiceOverlayOpen(false)
        }}
        onClose={() => {
          if (isListening) cancelListening()
          setVoiceOverlayOpen(false)
        }}
      />
    )}

    <div className="home-secondary">
      {/* Quick action cards — visual & large */}
      <div className="action-grid">
        <button className="action-card action-card--wellness" onClick={() => { setLiveMessage(`${t.checkIn} opened`); startListening() }}>
          <div className="action-card-visual">
            <span className="action-emoji">💚</span>
          </div>
          <span className="action-card-label">{t.checkIn}</span>
        </button>
        <button className="action-card action-card--scan" onClick={() => navigate('camera')}>
          <div className="action-card-visual">
            <span className="action-emoji">📋</span>
          </div>
          <span className="action-card-label">{t.prescription}</span>
        </button>
        <button className="action-card action-card--reminders" onClick={() => navigate('profile')}>
          <div className="action-card-visual">
            <span className="action-emoji">⏰</span>
          </div>
          <span className="action-card-label">{t.reminders}</span>
        </button>
        <button className="action-card action-card--guardian" onClick={() => navigate('profile')}>
          <div className="action-card-visual">
            <span className="action-emoji">🛡️</span>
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
    </div>
  </section>
}


function ProfileView({ t, setLocale }: { t: Record<string, string>; setLocale: (locale: Locale) => void }) {
  const rows: Array<{ key: string; icon: IconName; label: string; detail?: string }> = [
    { key: 'history', icon: 'clock', label: t.history, detail: 'Past conversations and documents' },
    { key: 'reminders', icon: 'clock', label: t.reminders, detail: 'Your routines and reminders' },
    { key: 'gentleMovement', icon: 'heart', label: t.gentleMovement, detail: 'Simple, reviewed movement ideas' },
    { key: 'healthProducts', icon: 'sparkle', label: t.healthProducts, detail: t.futureCommerce },
    { key: 'guardian', icon: 'shield', label: t.guardian, detail: 'Nothing is shared by default' },
    { key: 'language', icon: 'sparkle', label: t.language, detail: 'Text size, speech pace, language' },
    { key: 'privacy', icon: 'shield', label: t.privacy, detail: 'Consent and data choices' },
    { key: 'help', icon: 'heart', label: t.help, detail: 'Get help with Swayam' },
  ]
  return <section className="view profile-view" aria-labelledby="profile-title"><div className="profile-heading"><div className="profile-avatar"><Icon name="profile" size={28} /></div><div><div className="eyebrow"><span className="eyebrow-dot profile-dot" /> {t.profile}</div><h1 id="profile-title">{t.profileTitle}</h1></div></div><p className="lead">{t.profileSupport}</p><AuthPanel t={t} /><div className="profile-list">{rows.map((row) => <button className="profile-row" key={row.key} onClick={() => { if (row.key === 'language') document.getElementById('profile-language')?.focus() }}><span className="row-icon"><Icon name={row.icon} size={22} /></span><span className="row-copy"><strong>{row.label}</strong><small>{row.detail}</small></span>{row.key === 'healthProducts' && <span className="future-badge">{t.availableLater}</span>}<Icon name="chevron" size={20} /></button>)}</div><div className="language-panel"><label htmlFor="profile-language">{t.language}</label><select id="profile-language" onChange={(event) => setLocale(event.target.value as Locale)}><option value="en">English</option><option value="hi">हिन्दी</option><option value="mr">मराठी</option><option value="kn">ಕನ್ನಡ</option></select></div></section>
}

export default App
