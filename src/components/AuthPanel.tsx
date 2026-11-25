import { useEffect, useRef, useState } from 'react'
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
  subscribeToAuthSession,
  verifyPhoneCode,
} from '../lib/auth'
import { getMyRoleRequest, submitRoleRequest } from '../lib/roleRequests'
import { useAuthStore } from '../store/authStore'
import type { RequestedRole } from '../lib/roleRequests'
import ConsentPanel from './ConsentPanel'

type Messages = Record<string, string>

export default function AuthPanel({ t }: { t: Messages }) {
  const session = useAuthStore((state) => state.session)
  const authError = useAuthStore((state) => state.authError)
  const roleRequest = useAuthStore((state) => state.roleRequest)
  const roleRequestStatus = useAuthStore((state) => state.roleRequestStatus)
  const requestedRole = useAuthStore((state) => state.requestedRole)
  const guardianInviteId = useAuthStore((state) => state.guardianInviteId)
  const setSession = useAuthStore((state) => state.setSession)
  const setAuthError = useAuthStore((state) => state.setAuthError)
  const clearAuthError = useAuthStore((state) => state.clearAuthError)
  const setRoleRequest = useAuthStore((state) => state.setRoleRequest)
  const setRoleRequestStatus = useAuthStore((state) => state.setRoleRequestStatus)
  const setRequestedRole = useAuthStore((state) => state.setRequestedRole)
  const setGuardianInviteId = useAuthStore((state) => state.setGuardianInviteId)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [phone, setPhone] = useState('')
  const [code, setCode] = useState('')
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null)
  const [busy, setBusy] = useState(false)
  const recaptchaRef = useRef<HTMLDivElement>(null)
  const verifierRef = useRef<ReturnType<typeof createPhoneVerifier> | null>(null)

  useEffect(() => {
    return subscribeToAuthSession((nextSession) => {
      setSession(nextSession)
      if (nextSession?.role === 'unassigned') {
        setRoleRequestStatus('loading')
        void getMyRoleRequest().then((request) => {
          setRoleRequest(request)
          setRoleRequestStatus(request ? 'submitted' : 'idle')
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
    if (!verifierRef.current) verifierRef.current = createPhoneVerifier(recaptchaRef.current)
    void run(async () => setConfirmation(await requestPhoneCode(phone, verifierRef.current!)))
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

  if (!session) return <SignInForm t={t} email={email} setEmail={setEmail} password={password} setPassword={setPassword} phone={phone} setPhone={setPhone} code={code} setCode={setCode} confirmation={confirmation} setConfirmation={setConfirmation} busy={busy} recaptchaRef={recaptchaRef} onRun={run} onSendCode={sendCode} />

  if (session.role === 'unassigned') return <div className="auth-panel auth-panel-pending"><div className="auth-panel-heading"><div><span className="muted-label">{t.signedInAs}</span><strong>{session.user.email ?? session.user.phoneNumber ?? session.user.uid}</strong></div><span className="role-badge role-unassigned">{t.roleUnassigned}</span></div><p className="auth-note">{t.rolePending}</p>{roleRequest ? <div className="request-submitted"><strong>{t.requestSubmitted}</strong><span>{t.requestReview}</span><span className="request-status">{t.requestStatus}: {roleRequest.requestedRole}</span></div> : <RoleRequestForm t={t} requestedRole={requestedRole} guardianInviteId={guardianInviteId} roleRequestStatus={roleRequestStatus} busy={busy} setRequestedRole={setRequestedRole} setGuardianInviteId={setGuardianInviteId} onRequest={() => void run(requestRole)} />}{authError && <p className="auth-error" role="alert">{authError}</p>}<button className="button button-secondary" onClick={() => void run(signOutOfSwayam)} disabled={busy}>{t.signOut}</button></div>

  return <><div className="auth-panel auth-panel-signed-in"><div><span className="muted-label">{t.signedInAs}</span><strong>{session.user.email ?? session.user.phoneNumber ?? session.user.uid}</strong><span className={`role-badge role-${session.role}`}>{session.role}</span></div><p>{t.authSafeNote}</p>{session.user.email && !session.emailVerified && <div className="verification-note"><p>{t.emailVerificationPending}</p><button className="button button-quiet" type="button" onClick={() => void run(resendVerificationEmail)} disabled={busy}>{t.resendVerification}</button></div>}<button className="button button-secondary" onClick={() => void run(signOutOfSwayam)} disabled={busy}>{t.signOut}</button></div>{session.role === 'senior' && <ConsentPanel t={t} />}</>
}

function SignInForm({ t, email, setEmail, password, setPassword, phone, setPhone, code, setCode, confirmation, setConfirmation, busy, recaptchaRef, onRun, onSendCode }: { t: Messages; email: string; setEmail: (value: string) => void; password: string; setPassword: (value: string) => void; phone: string; setPhone: (value: string) => void; code: string; setCode: (value: string) => void; confirmation: ConfirmationResult | null; setConfirmation: (value: ConfirmationResult | null) => void; busy: boolean; recaptchaRef: React.RefObject<HTMLDivElement | null>; onRun: (action: () => Promise<unknown>) => void; onSendCode: () => void }) {
  return <div className="auth-panel"><div className="auth-panel-heading"><div><span className="muted-label">{t.account}</span><h2>{t.signIn}</h2></div><span className="auth-lock">🔒</span></div><p className="auth-note">{t.authSafeNote}</p><button className="button button-secondary auth-google" onClick={() => void onRun(signInWithGoogle)} disabled={busy}>G {t.signInWithGoogle}</button><div className="auth-divider"><span>or</span></div><form className="auth-form" onSubmit={(event) => { event.preventDefault(); void onRun(() => signInWithEmail(email, password)) }}><label htmlFor="auth-email">{t.email}</label><input id="auth-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required /><label htmlFor="auth-password">{t.password}</label><input id="auth-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={6} required /><div className="button-row"><button className="button button-primary" type="submit" disabled={busy}>{t.signInEmail}</button><button className="button button-quiet" type="button" onClick={() => void onRun(() => createEmailAccount(email, password))} disabled={busy}>{t.createAccount}</button></div><button className="button button-quiet" type="button" onClick={() => void onRun(() => sendPasswordReset(email))} disabled={busy || !email.trim()}>{t.forgotPassword}</button></form><div className="auth-divider"><span>{t.phone}</span></div><div className="auth-form"><label htmlFor="auth-phone">{t.phone}</label><input id="auth-phone" type="tel" autoComplete="tel" inputMode="tel" placeholder="+91 98765 43210" value={phone} onChange={(event) => setPhone(event.target.value)} /><div ref={recaptchaRef} /><button className="button button-secondary" type="button" onClick={onSendCode} disabled={busy || !phone.trim()}>{t.sendCode}</button>{confirmation && <><label htmlFor="auth-code">{t.verificationCode}</label><input id="auth-code" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(event) => setCode(event.target.value)} /><button className="button button-primary" type="button" onClick={() => void onRun(() => verifyPhoneCode(confirmation, code))} disabled={busy || !code.trim()}>{t.verifyCode}</button></>}</div></div>
}

function RoleRequestForm({ t, requestedRole, guardianInviteId, roleRequestStatus, busy, setRequestedRole, setGuardianInviteId, onRequest }: { t: Messages; requestedRole: RequestedRole | null; guardianInviteId: string; roleRequestStatus: string; busy: boolean; setRequestedRole: (role: RequestedRole | null) => void; setGuardianInviteId: (value: string) => void; onRequest: () => void }) {
  return <div className="role-request"><h3>{t.chooseAccountRole}</h3><p className="auth-note">{t.chooseAccountRoleHelp}</p><div className="role-choice-grid"><button type="button" className={`role-choice ${requestedRole === 'senior' ? 'selected' : ''}`} aria-pressed={requestedRole === 'senior'} onClick={() => setRequestedRole('senior')}><strong>{t.seniorRoleOption}</strong><span>{t.seniorRoleDetail}</span></button><button type="button" className={`role-choice ${requestedRole === 'guardian' ? 'selected' : ''}`} aria-pressed={requestedRole === 'guardian'} onClick={() => setRequestedRole('guardian')}><strong>{t.guardianRoleOption}</strong><span>{t.guardianRoleDetail}</span></button></div>{requestedRole === 'guardian' && <label className="auth-form"><span>{t.guardianInviteLabel}</span><input value={guardianInviteId} onChange={(event) => setGuardianInviteId(event.target.value)} placeholder="e.g. INVITE-1234" /><small>{t.guardianInviteHelp}</small></label>}<button className="button button-primary" type="button" onClick={onRequest} disabled={busy || roleRequestStatus === 'loading' || roleRequestStatus === 'submitting' || !requestedRole || (requestedRole === 'guardian' && !guardianInviteId.trim())}>{t.requestRole}</button></div>
}
