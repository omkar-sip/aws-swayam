import { useEffect, useRef, useState, type FormEvent } from 'react'
import './voiceOrb.css'

export type OrbVoiceState = 'idle' | 'listening' | 'processing' | 'ready' | 'speaking'

function playTapChime(active: boolean) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const now = ctx.currentTime
    const freqs = active ? [523.25, 659.25] : [659.25, 523.25]

    freqs.forEach((freq, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, now + i * 0.07)
      gain.gain.setValueAtTime(0.001, now + i * 0.07)
      gain.gain.exponentialRampToValueAtTime(0.09, now + i * 0.07 + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.07 + 0.22)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + i * 0.07)
      osc.stop(now + i * 0.07 + 0.24)
    })

    window.setTimeout(() => {
      void ctx.close().catch(() => {})
    }, 450)
  } catch {
    // Ignore audio context blocks when autoplay/audio hardware is unavailable.
  }
}

type VoiceOrbProps = {
  voiceState: OrbVoiceState
  bubbleText: string
  ariaLabel: string
  disabled?: boolean
  size?: 'sm' | 'md' | 'lg'
  showBubble?: boolean
  onTap: () => void
}

export function VoiceOrb({
  voiceState,
  bubbleText,
  ariaLabel,
  disabled = false,
  size = 'md',
  showBubble = true,
  onTap,
}: VoiceOrbProps) {
  const orbRef = useRef<HTMLButtonElement>(null)
  const eyesRef = useRef<HTMLDivElement>(null)
  const [blinking, setBlinking] = useState(false)
  const [squishing, setSquishing] = useState(false)

  // Passive mouse tracking via direct DOM transforms (zero React re-renders).
  useEffect(() => {
    let frameId = 0
    const handleMouseMove = (event: MouseEvent) => {
      if (frameId) cancelAnimationFrame(frameId)
      frameId = requestAnimationFrame(() => {
        const orb = orbRef.current
        const eyes = eyesRef.current
        if (!orb || !eyes) return
        const rect = orb.getBoundingClientRect()
        const centerX = rect.left + rect.width / 2
        const centerY = rect.top + rect.height / 2
        const dx = event.clientX - centerX
        const dy = event.clientY - centerY
        const dist = Math.hypot(dx, dy) || 1
        const maxOffset = size === 'lg' ? 10 : size === 'sm' ? 4 : 8
        const factor = Math.min(1, dist / 260)
        const tx = (dx / dist) * maxOffset * factor
        const ty = (dy / dist) * maxOffset * factor
        eyes.style.transform = `translate3d(calc(-50% + ${tx.toFixed(2)}px), calc(-50% + ${ty.toFixed(2)}px), 0)`
      })
    }

    window.addEventListener('mousemove', handleMouseMove, { passive: true })
    return () => {
      window.removeEventListener('mousemove', handleMouseMove)
      if (frameId) cancelAnimationFrame(frameId)
    }
  }, [size])

  // Natural periodic blinking every 4-6 seconds.
  useEffect(() => {
    let blinkTimeout: number
    let openTimeout: number

    const scheduleBlink = () => {
      const delay = 4000 + Math.random() * 2000
      blinkTimeout = window.setTimeout(() => {
        setBlinking(true)
        openTimeout = window.setTimeout(() => {
          setBlinking(false)
          scheduleBlink()
        }, 160)
      }, delay)
    }

    scheduleBlink()
    return () => {
      window.clearTimeout(blinkTimeout)
      window.clearTimeout(openTimeout)
    }
  }, [])

  function handleClick() {
    if (disabled) return
    playTapChime(voiceState === 'idle')
    setSquishing(false)
    requestAnimationFrame(() => setSquishing(true))
    onTap()
  }

  return (
    <div className={`iridescent-orb-wrap iridescent-orb-wrap--${size} is-${voiceState}`}>
      {showBubble && (
        <div className="floating-speech-bubble" role="status" aria-live="polite">
          <span>{bubbleText}</span>
        </div>
      )}

      <button
        ref={orbRef}
        type="button"
        className={`iridescent-orb-btn ${squishing ? 'is-squishing' : ''}`}
        onClick={handleClick}
        onAnimationEnd={() => setSquishing(false)}
        disabled={disabled}
        aria-label={ariaLabel}
      >
        <div className="iridescent-orb-bob">
          <div className="iridescent-orb-sphere">
            <div className="iridescent-orb-specular" aria-hidden="true" />
            <div className="iridescent-orb-rim" aria-hidden="true" />
            <div
              ref={eyesRef}
              className={`iridescent-orb-eyes ${blinking ? 'is-blinking' : ''}`}
              aria-hidden="true"
            >
              <svg className="iridescent-eye" viewBox="0 0 24 24" fill="none">
                <path
                  d="M5 17.5C6.2 11.5 9.2 6.5 12 6.5C14.8 6.5 17.8 11.5 19 17.5C16.2 15.6 14 14.8 12 14.8C10 14.8 7.8 15.6 5 17.5Z"
                  fill="currentColor"
                />
              </svg>
              <svg className="iridescent-eye" viewBox="0 0 24 24" fill="none">
                <path
                  d="M5 17.5C6.2 11.5 9.2 6.5 12 6.5C14.8 6.5 17.8 11.5 19 17.5C16.2 15.6 14 14.8 12 14.8C10 14.8 7.8 15.6 5 17.5Z"
                  fill="currentColor"
                />
              </svg>
            </div>
          </div>
          <div className="iridescent-orb-shadow" aria-hidden="true" />
        </div>
      </button>
    </div>
  )
}

type VoiceChatOverlayProps = {
  voiceState: OrbVoiceState
  bubbleText: string
  typedMessage: string
  readbackText: string
  t: Record<string, string>
  onTypedChange: (value: string) => void
  onSubmitTyped: (event: FormEvent) => void
  onOrbTap: () => void
  onConfirm: () => void
  onRetry: () => void
  onCancel: () => void
  onClose: () => void
}

export function VoiceChatOverlay({
  voiceState,
  bubbleText,
  typedMessage,
  readbackText,
  t,
  onTypedChange,
  onSubmitTyped,
  onOrbTap,
  onConfirm,
  onRetry,
  onCancel,
  onClose,
}: VoiceChatOverlayProps) {
  const isListening = voiceState === 'listening'
  const isActiveWave = voiceState === 'listening' || voiceState === 'speaking' || voiceState === 'processing'

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return (
    <div className="glass-voice-screen" role="dialog" aria-modal="true" aria-label="Swayam voice companion">
      <div className="glass-ambient-bg" aria-hidden="true" />

      {/* Top status pill bar */}
      <header className="glass-topbar">
        <div className="glass-status-pill">
          <span className={`glass-status-dot is-${voiceState}`} />
          <span>
            {voiceState === 'listening'
              ? 'Listening'
              : voiceState === 'processing'
                ? 'Thinking'
                : voiceState === 'speaking'
                  ? 'Speaking'
                  : voiceState === 'ready'
                    ? 'Confirm'
                    : 'Swayam Ready'}
          </span>
        </div>
        <button type="button" className="glass-close-btn" onClick={onClose} aria-label="Close voice mode">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      </header>

      {/* Center stage: 3D Orb + Live Soundwave */}
      <div className="glass-stage">
        <VoiceOrb
          voiceState={voiceState}
          bubbleText={bubbleText}
          ariaLabel={isListening ? t.stop : t.talk}
          disabled={voiceState === 'processing'}
          size="lg"
          onTap={onOrbTap}
        />

        <div className={`soundwave-visualizer ${isActiveWave ? 'is-active' : ''}`} aria-hidden="true">
          {Array.from({ length: 13 }).map((_, idx) => (
            <span key={idx} className="soundwave-bar" style={{ animationDelay: `${(idx % 5) * 0.11}s` }} />
          ))}
        </div>

        {voiceState === 'ready' && (
          <div className="glass-confirm-card" role="region" aria-labelledby="glass-confirm-title">
            <h2 id="glass-confirm-title">{readbackText}</h2>
            <p>Nothing is saved yet. Please confirm what you want Swayam to remember.</p>
            <div className="glass-confirm-actions">
              <button type="button" className="button button-primary" onClick={onConfirm}>{t.yes}</button>
              <button type="button" className="button button-secondary" onClick={onRetry}>{t.change}</button>
              <button type="button" className="button button-quiet" onClick={onCancel}>{t.cancel}</button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom voice & text dock */}
      <footer className="glass-bottom-dock">
        <form className="glass-text-form" onSubmit={onSubmitTyped}>
          <input
            value={typedMessage}
            onChange={(e) => onTypedChange(e.target.value)}
            placeholder={t.typeInstead}
            aria-label={t.typeInstead}
          />
          <button type="submit" className="glass-send-btn" aria-label={t.send}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12h14M12 5l7 7-7 7" />
            </svg>
          </button>
        </form>

        <div className="glass-dock-controls">
          {isListening && (
            <button type="button" className="glass-dock-secondary" onClick={onCancel}>
              {t.cancel}
            </button>
          )}
          <button
            type="button"
            className={`glass-mic-btn ${isListening ? 'is-listening' : ''}`}
            onClick={onOrbTap}
            disabled={voiceState === 'processing'}
            aria-label={isListening ? t.stop : t.talk}
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="8" y="3" width="8" height="12" rx="4" />
              <path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6" />
            </svg>
            <span>{isListening ? t.stop : t.talk}</span>
          </button>
        </div>
      </footer>
    </div>
  )
}

