import { useRef, useState } from 'react'
import type { ConfirmationResult } from 'firebase/auth'
import { firebaseServices } from '../lib/firebaseClient'
import {
  createEmailAccount,
  createPhoneVerifier,
  requestPhoneCode,
  resendVerificationEmail,
  sendPasswordReset,
  signInWithEmail,
  signInWithGoogle,
  signOutOfSwayam,
  verifyPhoneCode,
} from '../lib/auth'
import { getMyRoleRequest, submitRoleRequest } from '../lib/roleRequests'
import { getLocaleName, locales, type Locale } from '../lib/i18n'
import { useAppStore } from '../store/appStore'
import { useAuthStore } from '../store/authStore'
import type { RequestedRole } from '../lib/roleRequests'
import ConsentPanel from './ConsentPanel'
import { VoiceOrb } from './VoiceOrb'
import './authPanel.css'

type Messages = Record<string, string>
type AuthMode = 'signup' | 'signin'
type AuthMethod = 'email' | 'phone'

function GoogleGlyph() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24">
      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5c-.3 1.5-1.1 2.8-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.7Z" />
      <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.8-5H1.2v3.1C3.2 21.4 7.3 24 12 24Z" />
      <path fill="#FBBC05" d="M5.2 14.3c-.2-.7-.4-1.5-.4-2.3s.1-1.6.4-2.3V6.6H1.2C.4 8.2 0 10.1 0 12s.4 3.8 1.2 5.4l4-3.1Z" />
      <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4C18 1.2 15.2 0 12 0 7.3 0 3.2 2.6 1.2 6.6l4 3.1c1-2.9 3.7-4.9 6.8-4.9Z" />
    </svg>
  )
}

function FieldIcon({ kind }: { kind: 'user' | 'mail' | 'lock' | 'phone' | 'key' }) {
  const paths: Record<typeof kind, React.ReactNode> = {
    user: <><circle cx="12" cy="8" r="3.5" /><path d="M5 20a7 7 0 0 1 14 0" /></>,
    mail: <><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="m4 7 8 6 8-6" /></>,
    lock: <><rect x="5" y="11" width="14" height="10" rx="2.5" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></>,
    phone: <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.8a2 2 0 0 1-.4 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z" />,
    key: <><circle cx="7.5" cy="15.5" r="4.5" /><path d="m11 12 9-9M17 6l3 3" /></>,
  }
  return (
    <svg className="auth-field-icon" aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {paths[kind]}
    </svg>
  )
}

export default function AuthPanel({ t }: { t: Messages }) {
  const session = useAuthStore((state) => state.session)
  const authError = useAuthStore((state) => state.authError)
  const roleRequest = useAuthStore((state) => state.roleRequest)
  const roleRequestStatus = useAuthStore((state) => state.roleRequestStatus)
  const requestedRole = useAuthStore((state) => state.requestedRole)
  const guardianInviteId = useAuthStore((state) => state.guardianInviteId)
  const setAuthError = useAuthStore((state) => state.setAuthError)
  const clearAuthError = useAuthStore((state) => state.clearAuthError)
  const setRoleRequest = useAuthStore((state) => state.setRoleRequest)
  const setRoleRequestStatus = useAuthStore((state) => state.setRoleRequestStatus)
  const setRequestedRole = useAuthStore((state) => state.setRequestedRole)
  const setGuardianInviteId = useAuthStore((state) => state.setGuardianInviteId)
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [phone, setPhone] = useState('')
  const [code, setCode] = useState('')
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null)
  const [busy, setBusy] = useState(false)
  const recaptchaRef = useRef<HTMLDivElement>(null)
  const verifierRef = useRef<ReturnType<typeof createPhoneVerifier> | null>(null)

  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    clearAuthError()
    try {
      await action()
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : t.authError)
    } finally {
      setBusy(false)
    }
  }

  function sendCode() {
    if (!recaptchaRef.current) return
    void run(async () => {
      if (!verifierRef.current) verifierRef.current = createPhoneVerifier(recaptchaRef.current!)
      try {
        setConfirmation(await requestPhoneCode(phone, verifierRef.current))
      } catch (error) {
        try {
          verifierRef.current.clear()
        } catch {
          // Ignore cleanup errors on unrendered verifier.
        }
        verifierRef.current = null
        throw error
      }
    })
  }

  async function requestRole() {
    if (!requestedRole) return
    setRoleRequestStatus('submitting')
    await submitRoleRequest(requestedRole, guardianInviteId)
    const savedRequest = await getMyRoleRequest()
    setRoleRequest(savedRequest)
    setRoleRequestStatus('submitted')
  }

  if (!firebaseServices) return <div className="auth-panel auth-panel-muted"><strong>{t.account}</strong><p>{t.firebaseNotReady}</p></div>

  if (!session) {
    return (
      <SignInForm
        t={t}
        requestedRole={requestedRole}
        setRequestedRole={setRequestedRole}
        guardianInviteId={guardianInviteId}
        setGuardianInviteId={setGuardianInviteId}
        fullName={fullName}
        setFullName={setFullName}
        email={email}
        setEmail={setEmail}
        password={password}
        setPassword={setPassword}
        phone={phone}
        setPhone={setPhone}
        code={code}
        setCode={setCode}
        confirmation={confirmation}
        busy={busy}
        authError={authError}
        recaptchaRef={recaptchaRef}
        onRun={run}
        onSendCode={sendCode}
      />
    )
  }

  if (session.role === 'unassigned') return <div className="auth-panel auth-panel-pending"><div className="auth-panel-heading"><div><span className="muted-label">{t.signedInAs}</span><strong>{session.user.displayName ?? session.user.email ?? session.user.phoneNumber ?? session.user.uid}</strong></div><span className="role-badge role-unassigned">{t.roleUnassigned}</span></div><p className="auth-note">{t.rolePending}</p>{roleRequest ? <div className="request-submitted"><strong>{t.requestSubmitted}</strong><span>{t.requestReview}</span><span className="request-status">{t.requestStatus}: {roleRequest.requestedRole}</span></div> : <RoleRequestForm t={t} requestedRole={requestedRole} guardianInviteId={guardianInviteId} roleRequestStatus={roleRequestStatus} busy={busy} setRequestedRole={setRequestedRole} setGuardianInviteId={setGuardianInviteId} onRequest={() => void run(requestRole)} />}{authError && <p className="auth-error" role="alert">{authError}</p>}<button className="button button-secondary" onClick={() => void run(signOutOfSwayam)} disabled={busy}>{t.signOut}</button></div>

  return <><div className="auth-panel auth-panel-signed-in"><div><span className="muted-label">{t.signedInAs}</span><strong>{session.user.displayName ?? session.user.email ?? session.user.phoneNumber ?? session.user.uid}</strong><span className={`role-badge role-${session.role}`}>{session.role}</span></div><p>{t.authSafeNote}</p>{session.user.email && !session.emailVerified && <div className="verification-note"><p>{t.emailVerificationPending}</p><button className="button button-quiet" type="button" onClick={() => void run(resendVerificationEmail)} disabled={busy}>{t.resendVerification}</button></div>}<button className="button button-secondary" onClick={() => void run(signOutOfSwayam)} disabled={busy}>{t.signOut}</button></div>{session.role === 'senior' && <ConsentPanel t={t} />}</>
}

function SignInForm({
  t,
  requestedRole,
  setRequestedRole,
  guardianInviteId,
  setGuardianInviteId,
  fullName,
  setFullName,
  email,
  setEmail,
  password,
  setPassword,
  phone,
  setPhone,
  code,
  setCode,
  confirmation,
  busy,
  authError,
  recaptchaRef,
  onRun,
  onSendCode,
}: {
  t: Messages
  requestedRole: RequestedRole | null
  setRequestedRole: (role: RequestedRole | null) => void
  guardianInviteId: string
  setGuardianInviteId: (value: string) => void
  fullName: string
  setFullName: (value: string) => void
  email: string
  setEmail: (value: string) => void
  password: string
  setPassword: (value: string) => void
  phone: string
  setPhone: (value: string) => void
  code: string
  setCode: (value: string) => void
  confirmation: ConfirmationResult | null
  busy: boolean
  authError: string
  recaptchaRef: React.RefObject<HTMLDivElement | null>
  onRun: (action: () => Promise<unknown>) => void
  onSendCode: () => void
}) {
  const [step, setStep] = useState<'role' | 'auth'>('role')
  const [mode, setMode] = useState<AuthMode>('signup')
  const [method, setMethod] = useState<AuthMethod>('phone')
  const [showPassword, setShowPassword] = useState(false)
  const [resetSent, setResetSent] = useState(false)
  const locale = useAppStore((state) => state.locale)
  const setLocale = useAppStore((state) => state.setLocale)

  const isSignUp = mode === 'signup'

  function handleEmailSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (isSignUp) {
      void onRun(() => createEmailAccount(email, password, fullName))
    } else {
      void onRun(() => signInWithEmail(email, password))
    }
  }

  const languageSelect = (
    <label className="auth-inline-lang">
      <span className="sr-only">Choose language</span>
      <select value={locale} onChange={(event) => setLocale(event.target.value as Locale)}>
        {locales.map((item) => (
          <option value={item} key={item}>{getLocaleName(item)}</option>
        ))}
      </select>
    </label>
  )

  if (step === 'role') {
    return (
      <div className="auth-card-modern">
        <div className="auth-card-top">
          <img className="auth-swayam-logo" src="/swayam_logo_no_bg.webp" alt="Swayam" />
          <span className="auth-step-badge">1 / 2</span>
        </div>

        <div className="auth-orb-header">
          <VoiceOrb
            voiceState="idle"
            bubbleText=""
            showBubble={false}
            ariaLabel="Swayam"
            size="sm"
            onTap={() => {}}
          />
        </div>

        <h2 className="auth-card-title">{t.authWhoAreYou}</h2>

        <div className="auth-role-cards auth-role-cards--compact">
          <button
            type="button"
            className={`auth-role-card ${requestedRole === 'senior' ? 'is-selected' : ''}`}
            aria-pressed={requestedRole === 'senior'}
            onClick={() => setRequestedRole('senior')}
          >
            <span className="auth-role-emoji" aria-hidden="true">🧑🏽‍🦳</span>
            <strong>{t.authUser}</strong>
          </button>

          <button
            type="button"
            className={`auth-role-card ${requestedRole === 'guardian' ? 'is-selected' : ''}`}
            aria-pressed={requestedRole === 'guardian'}
            onClick={() => setRequestedRole('guardian')}
          >
            <span className="auth-role-emoji" aria-hidden="true">🛡️</span>
            <strong>{t.authGuardian}</strong>
          </button>
        </div>

        {requestedRole === 'guardian' && (
          <div className="auth-pill-input">
            <FieldIcon kind="key" />
            <input
              id="pre-guardian-invite"
              aria-label={t.guardianInviteLabel}
              value={guardianInviteId}
              onChange={(event) => setGuardianInviteId(event.target.value)}
              placeholder={t.authInvitePlaceholder}
            />
          </div>
        )}

        <button
          type="button"
          className="auth-submit-pill"
          disabled={!requestedRole}
          onClick={() => setStep('auth')}
        >
          {t.authContinue}
        </button>

        <div className="auth-card-footer">
          {languageSelect}
          <span className="auth-terms-note">{t.privacy}</span>
        </div>
      </div>
    )
  }

  return (
    <div className="auth-card-modern">
      <div className="auth-card-top">
        <div className="auth-top-left">
          <button
            type="button"
            className="auth-back-btn"
            onClick={() => setStep('role')}
            aria-label="Back to role selection"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="m15 18-6-6 6-6" />
            </svg>
          </button>
          <img className="auth-swayam-logo" src="/swayam_logo_no_bg.webp" alt="Swayam" />
        </div>
        <div className="auth-method-tabs" role="tablist" aria-label="Sign-in method">
          <button
            type="button"
            role="tab"
            aria-selected={method === 'phone'}
            className={`auth-method-tab ${method === 'phone' ? 'is-active' : ''}`}
            onClick={() => setMethod('phone')}
          >
            {t.authPhoneTab}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={method === 'email'}
            className={`auth-method-tab ${method === 'email' ? 'is-active' : ''}`}
            onClick={() => setMethod('email')}
          >
            {t.authEmailTab}
          </button>
        </div>
      </div>

      <div className="auth-orb-header">
        <VoiceOrb
          voiceState="idle"
          bubbleText=""
          showBubble={false}
          ariaLabel="Swayam"
          size="sm"
          onTap={() => {}}
        />
      </div>

      <h2 className="auth-card-title">
        {method === 'phone' ? t.authPhoneSignIn : isSignUp ? t.createAccount : t.authSignInShort}
      </h2>

      {authError && <p className="auth-error" role="alert">{authError}</p>}

      {method === 'email' ? (
        <form className="auth-modern-form" onSubmit={handleEmailSubmit}>
          {isSignUp && (
            <div className="auth-pill-input">
              <FieldIcon kind="user" />
              <input
                id="auth-fullname"
                type="text"
                autoComplete="name"
                aria-label={t.authFullName}
                placeholder={t.authFullName}
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                required
              />
            </div>
          )}

          <div className="auth-pill-input">
            <FieldIcon kind="mail" />
            <input
              id="auth-email"
              type="email"
              autoComplete="email"
              aria-label={t.email}
              placeholder={t.email}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </div>

          <div className="auth-pill-input">
            <FieldIcon kind="lock" />
            <input
              id="auth-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete={isSignUp ? 'new-password' : 'current-password'}
              aria-label={t.password}
              placeholder={t.password}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              minLength={6}
              required
            />
            <button
              type="button"
              className="auth-eye-btn"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? (
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              ) : (
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M17.9 17.9A10.1 10.1 0 0 1 12 19c-6.4 0-10-7-10-7a18.5 18.5 0 0 1 5.1-5.9M9.9 4.2A9.1 9.1 0 0 1 12 4c6.4 0 10 8 10 8a18.5 18.5 0 0 1-2.2 3.2" />
                  <path d="M14.1 14.1a3 3 0 1 1-4.2-4.2M2 2l20 20" />
                </svg>
              )}
            </button>
          </div>

          {!isSignUp && (
            <button
              type="button"
              className="auth-inline-link auth-forgot-link"
              disabled={busy || !email.trim()}
              onClick={() => {
                void onRun(async () => {
                  await sendPasswordReset(email)
                  setResetSent(true)
                })
              }}
            >
              {t.forgotPassword}
            </button>
          )}

          {resetSent && <p className="auth-reset-note">Reset link sent to {email}.</p>}

          <button className="auth-submit-pill" type="submit" disabled={busy}>
            {busy ? t.authPleaseWait : isSignUp ? t.authSubmit : t.authSignInShort}
          </button>
        </form>
      ) : (
        <div className="auth-modern-form">
          <div className="auth-pill-input">
            <FieldIcon kind="phone" />
            <input
              id="auth-phone"
              type="tel"
              autoComplete="tel"
              inputMode="tel"
              aria-label={t.phone}
              placeholder="+91 98765 43210"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
            />
          </div>

          <div ref={recaptchaRef} />

          {!confirmation ? (
            <button
              className="auth-submit-pill"
              type="button"
              onClick={onSendCode}
              disabled={busy || !phone.trim()}
            >
              {t.sendCode}
            </button>
          ) : (
            <>
              <div className="auth-pill-input">
                <FieldIcon kind="key" />
                <input
                  id="auth-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  aria-label={t.verificationCode}
                  placeholder={t.authOtpPlaceholder}
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                />
              </div>
              <button
                className="auth-submit-pill"
                type="button"
                onClick={() => void onRun(() => verifyPhoneCode(confirmation, code))}
                disabled={busy || !code.trim()}
              >
                {t.verifyCode}
              </button>
            </>
          )}
        </div>
      )}

      <div className="auth-or-divider"><span>{t.authOr}</span></div>

      <button
        type="button"
        className="auth-google-pill"
        onClick={() => void onRun(signInWithGoogle)}
        disabled={busy}
      >
        <GoogleGlyph />
        <span>Google</span>
      </button>

      <div className="auth-card-footer">
        {method === 'email' ? (
          <button
            type="button"
            className="auth-footer-link"
            onClick={() => {
              setMode(isSignUp ? 'signin' : 'signup')
              setResetSent(false)
            }}
          >
            {isSignUp ? t.authSignInShort : t.createAccount}
          </button>
        ) : (
          <span />
        )}
        {languageSelect}
      </div>
    </div>
  )
}

function RoleRequestForm({ t, requestedRole, guardianInviteId, roleRequestStatus, busy, setRequestedRole, setGuardianInviteId, onRequest }: { t: Messages; requestedRole: RequestedRole | null; guardianInviteId: string; roleRequestStatus: string; busy: boolean; setRequestedRole: (role: RequestedRole | null) => void; setGuardianInviteId: (value: string) => void; onRequest: () => void }) {
  return <div className="role-request"><h3>{t.chooseAccountRole}</h3><p className="auth-note">{t.chooseAccountRoleHelp}</p><div className="role-choice-grid"><button type="button" className={`role-choice ${requestedRole === 'senior' ? 'selected' : ''}`} aria-pressed={requestedRole === 'senior'} onClick={() => setRequestedRole('senior')}><strong>{t.seniorRoleOption}</strong><span>{t.seniorRoleDetail}</span></button><button type="button" className={`role-choice ${requestedRole === 'guardian' ? 'selected' : ''}`} aria-pressed={requestedRole === 'guardian'} onClick={() => setRequestedRole('guardian')}><strong>{t.guardianRoleOption}</strong><span>{t.guardianRoleDetail}</span></button></div>{requestedRole === 'guardian' && <label className="auth-form"><span>{t.guardianInviteLabel}</span><input value={guardianInviteId} onChange={(event) => setGuardianInviteId(event.target.value)} placeholder="e.g. INVITE-1234" /><small>{t.guardianInviteHelp}</small></label>}<button className="button button-primary" type="button" onClick={onRequest} disabled={busy || roleRequestStatus === 'loading' || roleRequestStatus === 'submitting' || !requestedRole || (requestedRole === 'guardian' && !guardianInviteId.trim())}>{t.requestRole}</button></div>
}
