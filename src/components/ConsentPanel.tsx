import { useConsentStore } from '../store/consentStore'

type Messages = Record<string, string>

const scopeKeys = ['checkins', 'reminders', 'documents', 'transcripts'] as const

export default function ConsentPanel({ t }: { t: Messages }) {
  const scopes = useConsentStore((state) => state.scopes)
  const inviteCode = useConsentStore((state) => state.inviteCode)
  const expiresInDays = useConsentStore((state) => state.expiresInDays)
  const status = useConsentStore((state) => state.status)
  const error = useConsentStore((state) => state.error)
  const setScope = useConsentStore((state) => state.setScope)
  const createInvite = useConsentStore((state) => state.createInvite)
  const revokeInvite = useConsentStore((state) => state.revokeInvite)
  const clearInvite = useConsentStore((state) => state.clearInvite)

  async function copyInvite() {
    if (!inviteCode) return
    await navigator.clipboard?.writeText(inviteCode)
  }

  return <section className="consent-panel" aria-labelledby="guardian-sharing-title"><div><span className="muted-label">{t.guardianShare}</span><h2 id="guardian-sharing-title">{t.guardianShareTitle}</h2><p className="auth-note">{t.guardianShareHelp}</p></div><div className="scope-list">{scopeKeys.map((scope) => <label className="scope-row" key={scope}><input type="checkbox" checked={scopes[scope]} onChange={(event) => setScope(scope, event.target.checked)} /><span><strong>{t[`scope${scope[0].toUpperCase()}${scope.slice(1)}`]}</strong><small>{t[`scope${scope[0].toUpperCase()}${scope.slice(1)}Detail`]}</small></span></label>)}</div><button className="button button-primary" type="button" onClick={() => void createInvite()} disabled={status === 'creating' || status === 'revoking'}>{status === 'creating' ? t.creatingInvite : t.createInvite}</button>{inviteCode && <div className="invite-result"><strong>{t.inviteCreated}</strong><p>{t.inviteHelp} {expiresInDays} {t.days}</p><code>{inviteCode}</code><div className="button-row"><button className="button button-secondary" type="button" onClick={() => void copyInvite()}>{t.copyInvite}</button><button className="button button-quiet" type="button" onClick={clearInvite}>{t.clearInvite}</button><button className="button button-quiet" type="button" onClick={() => void revokeInvite()} disabled={status === 'revoking'}>{status === 'revoking' ? t.revokingInvite : t.revokeInvite}</button></div></div>}{error && <p className="auth-error" role="alert">{error}</p>}</section>
}
