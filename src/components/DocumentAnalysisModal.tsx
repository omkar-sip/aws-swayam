import { useEffect, useRef, useState } from 'react'
import type { CameraMode } from '../store/appStore'
import { getMessages, type Locale } from '../lib/i18n'
import { useProfileStore } from '../store/profileStore'
import { analyzeDocument, type DocumentAnalysisResult } from '../lib/workflows'
import { prepareImageForAnalysis } from '../lib/imagePrecheck'
import './documentAnalysis.css'

export type CapturedPhoto = {
  id: string
  url: string
  name: string
}

type Props = {
  mode: CameraMode
  photos: CapturedPhoto[]
  locale: string
  onRemovePhoto: (id: string) => void
  onAddMore: () => void
  onResetAll: () => void
  onClose: () => void
}

const locales = ['en', 'hi', 'mr', 'kn'] as const

export default function DocumentAnalysisModal({
  mode,
  photos,
  locale,
  onRemovePhoto,
  onAddMore,
  onResetAll,
  onClose,
}: Props) {
  const profileConditions = useProfileStore((s) => s.healthConditions)
  const profileAllergies = useProfileStore((s) => s.allergies)

  // Always derive selectedLocale from the app-level locale prop so the user's
  // language preference takes effect immediately — no manual override needed.
  const safeLocale: Locale = (locales as readonly string[]).includes(locale)
    ? (locale as Locale)
    : 'en'

  const [selectedLocale, setSelectedLocale] = useState<Locale>(safeLocale)

  // Keep in sync whenever the user switches language in the app sidebar
  useEffect(() => {
    setSelectedLocale(safeLocale)
  }, [safeLocale])

  const t = getMessages(selectedLocale)

  const modeConfig: Record<CameraMode, { eyebrow: string; title: string; cta: string; emptyHint: string }> = {
    food: {
      eyebrow: t.camEyebrowFood,
      title:   t.camTitleFood,
      cta:     t.camCtaFood,
      emptyHint: t.camEmptyFood,
    },
    prescription: {
      eyebrow: t.camEyebrowPrescription,
      title:   t.camTitlePrescriptionModal,
      cta:     t.camCtaPrescription,
      emptyHint: t.camEmptyPrescription,
    },
    lab: {
      eyebrow: t.camEyebrowLab,
      title:   t.camTitleLabModal,
      cta:     t.camCtaLab,
      emptyHint: t.camEmptyLab,
    },
  }

  const [productName, setProductName] = useState('')
  const [allergies, setAllergies] = useState(profileAllergies)
  const [conditions, setConditions] = useState(profileConditions)
  const [notes, setNotes] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const [busy, setBusy] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<DocumentAnalysisResult | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)

  const cfg = modeConfig[mode]
  const safeIndex = photos.length > 0 ? Math.min(activeIndex, photos.length - 1) : 0
  const activePhoto = photos[safeIndex] ?? null

  function stopAudio() {
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current.currentTime = 0
      audioRef.current = null
    }
    setSpeaking(false)
  }

  function playSarvamAudio(base64?: string | null) {
    stopAudio()
    if (!base64) return
    const audio = new Audio(`data:audio/wav;base64,${base64}`)
    audioRef.current = audio
    setSpeaking(true)
    audio.onended = () => setSpeaking(false)
    audio.onerror = () => setSpeaking(false)
    void audio.play().catch(() => setSpeaking(false))
  }

  useEffect(() => () => stopAudio(), [])

  async function handleAnalyze() {
    if (photos.length === 0 || busy) return
    stopAudio()
    setBusy(true)
    setError('')
    try {
      const prepared = await Promise.all(photos.slice(0, 3).map((p) => prepareImageForAnalysis(p.url)))
      const { data } = await analyzeDocument({
        mode,
        images: prepared,
        productName: mode === 'food' ? productName : undefined,
        allergies: mode === 'food' ? allergies : undefined,
        conditions: mode === 'food' ? conditions : undefined,
        notes: mode === 'prescription' ? notes : undefined,
        locale: `${selectedLocale}-IN`,
      })
      setResult(data.result)
      playSarvamAudio(data.result.audioBase64)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Analysis failed. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  function handleReset() {
    stopAudio()
    setResult(null)
    setError('')
    setProductName('')
    setNotes('')
    onResetAll()
  }

  const verdictClass =
    result?.verdict === 'safe'
      ? 'is-safe'
      : result?.verdict === 'avoid'
        ? 'is-avoid'
        : result?.verdict === 'not_applicable'
          ? 'is-invalid'
          : 'is-caution'

  return (
    <div className="doc-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="doc-modal-title">
      <div className="doc-modal-card">
        <header className="doc-modal-header">
          <div>
            <span className="doc-eyebrow">{cfg.eyebrow}</span>
            <h1 id="doc-modal-title">{cfg.title}</h1>
          </div>
          <button type="button" className="doc-close-btn" onClick={onClose} aria-label="Close analysis">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </header>

        <div className="doc-modal-grid">
          {/* Left panel */}
          <div className="doc-panel">
            {activePhoto && (
              <div className={`doc-preview-stage ${busy ? 'is-scanning' : ''}`} aria-label="Captured photo preview">
                <img src={activePhoto.url} alt={`Captured ${safeIndex + 1}`} />
                {busy && (
                  <div className="doc-scan-overlay" aria-hidden="true">
                    <div className="doc-scan-beam" />
                    <span className="doc-scan-status">{t.camScanning}</span>
                  </div>
                )}
                {!busy && !result && (
                  <button
                    type="button"
                    className="doc-thumb-remove"
                    onClick={() => onRemovePhoto(activePhoto.id)}
                    aria-label={`Remove photo ${safeIndex + 1}`}
                  >
                    ×
                  </button>
                )}
              </div>
            )}

            {(photos.length > 1 || (!result && photos.length < 3)) && (
              <div className="doc-photo-bar" aria-label="Captured photos">
                <div className="doc-mini-thumbs">
                  {photos.length > 1 && photos.map((photo, idx) => (
                    <button
                      key={photo.id}
                      type="button"
                      className={`doc-mini-thumb ${idx === safeIndex ? 'is-active' : ''}`}
                      onClick={() => setActiveIndex(idx)}
                      aria-label={`View photo ${idx + 1}`}
                    >
                      <img src={photo.url} alt="" />
                    </button>
                  ))}
                </div>
                {!result && photos.length < 3 && (
                  <button
                    type="button"
                    className="doc-add-mini"
                    onClick={onAddMore}
                    disabled={busy}
                    aria-label={`Add photo (${photos.length} of 3)`}
                    title="Add another photo"
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                      <path d="M12 5v14M5 12h14" />
                    </svg>
                    <span>{photos.length}/3</span>
                  </button>
                )}
              </div>
            )}

            {!result && mode === 'food' && (
              <>
                <label className="doc-field">
                  <span>{t.camProductLabel}</span>
                  <input
                    value={productName}
                    onChange={(e) => setProductName(e.target.value)}
                    placeholder={t.camProductPlaceholder}
                  />
                </label>
                <label className="doc-field">
                  <span>{t.camAllergiesLabel}</span>
                  <input
                    value={allergies}
                    onChange={(e) => setAllergies(e.target.value)}
                    placeholder={t.camAllergiesPlaceholder}
                  />
                </label>
                <label className="doc-field">
                  <span>{t.camConditionsLabel}</span>
                  <input
                    value={conditions}
                    onChange={(e) => setConditions(e.target.value)}
                    placeholder={t.camConditionsPlaceholder}
                  />
                </label>
              </>
            )}

            {!result && mode === 'prescription' && (
              <label className="doc-field">
                <span>{t.camNotesLabel}</span>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={t.camNotesPlaceholder}
                />
              </label>
            )}

            {error && <p className="doc-error" role="alert">{error}</p>}

            {!result ? (
              <div className="doc-actions">
                <button
                  type="button"
                  className="doc-primary-btn"
                  onClick={() => void handleAnalyze()}
                  disabled={busy || photos.length === 0}
                >
                  {busy ? t.camAnalyzing : cfg.cta}
                </button>
                <button type="button" className="doc-reset-btn" onClick={handleReset} disabled={busy}>
                  {t.camReset}
                </button>
              </div>
            ) : (
              <div className="doc-actions">
                <button type="button" className="doc-reset-btn" onClick={() => setResult(null)}>
                  {t.camBack}
                </button>
              </div>
            )}

            <p className="doc-disclaimer">{t.camAiDisclaimer}</p>
          </div>

          {/* Right panel: Result */}
          <div className="doc-panel doc-result-panel">
            {!result ? (
              <div className="doc-empty-result">
                <span className="doc-scan-badge">{t.camScanBadge}</span>
                <strong>{busy ? t.camReadingPhoto : t.camReadyToAnalyze}</strong>
                <p>{cfg.emptyHint}</p>
              </div>
            ) : (
              <div className="doc-result-content">
                <div className="doc-result-top">
                  <span className={`doc-verdict-pill ${verdictClass}`}>
                    {result.tag}
                  </span>
                  {result.audioBase64 && (
                    <button
                      type="button"
                      className={`doc-speak-btn ${speaking ? 'is-speaking' : ''}`}
                      onClick={() => (speaking ? stopAudio() : playSarvamAudio(result.audioBase64))}
                    >
                      {speaking ? t.camStopBtn : t.camListenBtn}
                    </button>
                  )}
                </div>
                <h2>{result.headline}</h2>
                {result.items.length > 0 && (
                  <ul className="doc-result-list">
                    {result.items.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                )}
                {mode === 'prescription' && result.isValid && result.alternatives && result.alternatives.length > 0 && (
                  <div className="doc-alternatives">
                    <h3>{t.camCheaperAlternatives}</h3>
                    {result.alternatives.map((group) => (
                      <div key={group.medicineName} className="doc-alt-group">
                        <strong>{group.medicineName}</strong>
                        {group.alternatives.length > 0 ? (
                          <ul className="doc-alt-list">
                            {group.alternatives.map((alt, idx) => (
                              <li key={`${group.medicineName}-${idx}`}>
                                <span>{alt.name}</span>
                                {(alt.price || alt.salt) && (
                                  <small>
                                    {[alt.price, alt.salt].filter(Boolean).join(' · ')}
                                  </small>
                                )}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          group.note && <p className="doc-alt-note">{group.note}</p>
                        )}
                      </div>
                    ))}
                    <p className="doc-alt-note">{t.camAlternativesDisclaimer}</p>
                  </div>
                )}
                {result.uncertainNotes && (
                  <p className="doc-uncertain">{result.uncertainNotes}</p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
