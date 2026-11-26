import { useCallback, useEffect, useState } from 'react'
import { firebaseServices } from '../lib/firebaseClient'
import {
  createTelegramLinkToken,
  disconnectTelegram,
  getTelegramStatus,
  sendTelegramTestNotification,
  type TelegramStatus,
} from '../lib/telegram'
import { useAuthStore } from '../store/authStore'

export default function TelegramGuardianCard() {
  const session = useAuthStore((state) => state.session)
  const [status, setStatus] = useState<TelegramStatus | null>(null)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState<'connect' | 'disconnect' | 'test' | null>(null)
  const [deepLink, setDeepLink] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  const refreshStatus = useCallback(async () => {
    if (!firebaseServices || !session) {
      setStatus(null)
      return
    }
    setLoading(true)
    setError('')
    try {
      const next = await getTelegramStatus()
      setStatus(next)
      if (next.connected) setDeepLink(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not check Telegram status.')
    } finally {
      setLoading(false)
    }
  }, [session])

  useEffect(() => {
    void refreshStatus()
  }, [refreshStatus])

  async function handleConnect(isReconnect = false) {
    setBusy('connect')
    setError('')
    setNotice('')
    try {
      const result = await createTelegramLinkToken()
      setDeepLink(result.deepLink)
      window.open(result.deepLink, '_blank', 'noopener,noreferrer')
      setNotice(
        isReconnect
          ? 'Opened Telegram with a new single-use link. Press Start in Telegram, then tap Refresh status.'
          : 'Opened Telegram. Press Start in the bot to link your guardian account, then tap Refresh status.',
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create Telegram link.')
    } finally {
      setBusy(null)
    }
  }

  async function handleDisconnect() {
    setBusy('disconnect')
    setError('')
    setNotice('')
    try {
      await disconnectTelegram()
      setDeepLink(null)
      setNotice('Telegram disconnected from Swayam.')
      await refreshStatus()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to disconnect Telegram.')
    } finally {
      setBusy(null)
    }
  }

  async function handleTestNotification() {
    setBusy('test')
    setError('')
    setNotice('')
    try {
      await sendTelegramTestNotification()
      setNotice('Test YES/NO alert sent to your Telegram.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send test notification.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="pp-guardian-card" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '10px', marginTop: '16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
        <div>
          <strong>Telegram Guardian Alerts (YES/NO only)</strong>
          <small style={{ display: 'block', opacity: 0.8 }}>
            Receive actionable ✅ YES / ❌ NO alerts without open-ended chat.
          </small>
        </div>
        <span className={`pp-reminder-status pp-toggle-pill ${status?.connected ? 'active' : 'paused'}`}>
          {loading ? 'Checking…' : status?.connected ? 'Connected' : 'Not connected'}
        </span>
      </div>

      {!firebaseServices && (
        <p className="pp-detail-desc" style={{ margin: 0 }}>
          Configure Firebase in <code>.env.local</code> to enable Telegram linking.
        </p>
      )}

      {firebaseServices && !session && (
        <p className="pp-detail-desc" style={{ margin: 0 }}>
          Sign in with your guardian account to connect Telegram.
        </p>
      )}

      {firebaseServices && session && status?.requiresGuardianRole && (
        <p className="pp-detail-desc" style={{ margin: 0 }}>
          Telegram linking is available for approved <strong>guardian</strong> accounts (current role: {status.role}).
        </p>
      )}

      {firebaseServices && session && status && !status.requiresGuardianRole && (
        <>
          {status.connected && (
            <small style={{ opacity: 0.85 }}>
              Linked{status.username ? ` as @${status.username}` : ''}{status.linkedAt ? ` on ${new Date(status.linkedAt).toLocaleString()}` : ''}.
            </small>
          )}

          <div className="pp-action-row" style={{ flexWrap: 'wrap', gap: '8px' }}>
            {!status.connected ? (
              <button
                type="button"
                className="pp-action-btn pp-action-primary"
                disabled={busy !== null}
                onClick={() => void handleConnect(false)}
              >
                {busy === 'connect' ? 'Generating link…' : 'Connect Telegram'}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="pp-action-btn pp-action-primary"
                  disabled={busy !== null}
                  onClick={() => void handleTestNotification()}
                >
                  {busy === 'test' ? 'Sending…' : 'Test Notification'}
                </button>
                <button
                  type="button"
                  className="pp-action-btn pp-action-secondary"
                  disabled={busy !== null}
                  onClick={() => void handleConnect(true)}
                >
                  Reconnect Telegram
                </button>
                <button
                  type="button"
                  className="pp-action-btn pp-action-danger"
                  disabled={busy !== null}
                  onClick={() => void handleDisconnect()}
                >
                  {busy === 'disconnect' ? 'Disconnecting…' : 'Disconnect Telegram'}
                </button>
              </>
            )}
            <button
              type="button"
              className="pp-action-btn pp-action-secondary"
              disabled={loading || busy !== null}
              onClick={() => void refreshStatus()}
            >
              Refresh status
            </button>
          </div>

          {deepLink && (
            <p className="pp-detail-desc" style={{ margin: 0 }}>
              If Telegram did not open automatically, <a href={deepLink} target="_blank" rel="noopener noreferrer">tap here to open the bot and press Start</a>.
            </p>
          )}
        </>
      )}

      {notice && <div className="pp-status-banner" role="status">{notice}</div>}
      {error && <div className="pp-status-banner" role="alert" style={{ color: '#b91c1c' }}>{error}</div>}
    </div>
  )
}
