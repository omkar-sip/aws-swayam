import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { useAppStore, type CameraMode } from '../store/appStore'
import { getMessages } from '../lib/i18n'
import DocumentAnalysisModal, { type CapturedPhoto } from './DocumentAnalysisModal'
import ErrorBoundary from './ErrorBoundary'
import './camera.css'

function CameraIcon({ children }: { children: ReactNode }) {
  return <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{children}</svg>
}

function permissionMessage(error: unknown, t: Record<string, string>) {
  const name = error instanceof Error ? error.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError') return t.camErrPermission
  if (name === 'NotFoundError') return t.camErrNotFound
  if (name === 'NotReadableError') return t.camErrBusy
  return t.camErrOpen
}

async function pickBestRearCameraId(currentDeviceId?: string): Promise<string | null> {
  if (!navigator.mediaDevices?.enumerateDevices) return null
  try {
    const devices = await navigator.mediaDevices.enumerateDevices()
    const videoInputs = devices.filter((d) => d.kind === 'videoinput' && d.deviceId)
    if (videoInputs.length <= 1) return null

    let bestId: string | null = null
    let bestScore = -Infinity

    for (const device of videoInputs) {
      const label = (device.label || '').toLowerCase()
      const caps = (device as InputDeviceInfo).getCapabilities?.() as
        | (MediaTrackCapabilities & { facingMode?: string[] })
        | undefined
      const facingList = caps?.facingMode ?? []
      if (facingList.includes('user') && !facingList.includes('environment')) continue
      if (/\b(front|selfie|user)\b/.test(label)) continue

      const maxPixels = (caps?.width?.max ?? 0) * (caps?.height?.max ?? 0)
      let score = maxPixels
      if (/\b(macro|depth|bokeh|mono|monochrome|ir|infrared|tof)\b/.test(label)) score -= 1_000_000_000
      else if (/\b(ultra|ultrawide|ultra-wide|wide-angle|0\.5x|0\.6x)\b/.test(label)) score -= 100_000_000
      if (/\b(main|primary|wide|1x)\b/.test(label) || /camera2\s*0\b/.test(label) || /\bback\b/.test(label)) {
        score += 10_000_000
      }

      if (score > bestScore) {
        bestScore = score
        bestId = device.deviceId
      }
    }

    if (bestId && bestId !== currentDeviceId) return bestId
    return null
  } catch {
    return null
  }
}

export default function CameraView({ onClose }: { onClose: () => void }) {
  const cameraMode = useAppStore((state) => state.cameraMode)
  const locale = useAppStore((state) => state.locale)
  const setCameraMode = useAppStore((state) => state.setCameraMode)

  const t = getMessages(locale)

  // Localised mode definitions — derived from i18n so they re-render on locale change
  const modes: { id: CameraMode; label: string; title: string; hint: string }[] = [
    { id: 'lab',          label: t.camModeLabReport,    title: t.camTitleLab,          hint: t.camHintLab },
    { id: 'prescription', label: t.camModePrescription, title: t.camTitlePrescription, hint: t.camHintPrescription },
    { id: 'food',         label: t.camModeFoodLabel,    title: t.camTitleFoodLabel,    hint: t.camHintFood },
  ]

  const mode = modes.find((item) => item.id === cameraMode) ?? modes[1]
  const [facing, setFacing] = useState<'environment' | 'user'>('environment')
  const [attempt, setAttempt] = useState(0)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [torchSupported, setTorchSupported] = useState(false)
  const [torchOn, setTorchOn] = useState(false)
  const [focusPoint, setFocusPoint] = useState<{ x: number; y: number; key: number } | null>(null)
  const [photos, setPhotos] = useState<CapturedPhoto[]>([])
  const [reviewing, setReviewing] = useState(false)
  const [analysisOpen, setAnalysisOpen] = useState(false)
  const [imageError, setImageError] = useState(false)
  const [visible, setVisible] = useState(document.visibilityState !== 'hidden')
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const galleryRef = useRef<HTMLInputElement>(null)
  const nativeCameraRef = useRef<HTMLInputElement>(null)
  const modesRef = useRef<HTMLDivElement>(null)
  const focusTimerRef = useRef<number | null>(null)
  const photosRef = useRef<CapturedPhoto[]>(photos)
  photosRef.current = photos
  const preview = reviewing && photos.length > 0 ? photos[photos.length - 1] : null

  useEffect(() => {
    const updateVisibility = () => setVisible(document.visibilityState !== 'hidden')
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    document.addEventListener('visibilitychange', updateVisibility)
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('visibilitychange', updateVisibility)
    }
  }, [])

  useEffect(() => () => {
    photosRef.current.forEach((p) => URL.revokeObjectURL(p.url))
    if (focusTimerRef.current !== null) window.clearTimeout(focusTimerRef.current)
  }, [])

  useEffect(() => {
    if (preview || !visible) return
    let cancelled = false
    let acquiredStream: MediaStream | null = null
    const video = videoRef.current
    setReady(false)
    setBusy(false)
    setError('')
    setTorchSupported(false)
    setTorchOn(false)

    async function openCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('Live camera needs HTTPS or localhost. You can use your device camera or Gallery below.')
        return
      }
      try {
        acquiredStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facing }, width: { ideal: 4096 }, height: { ideal: 3072 } },
          audio: false,
        })
        if (cancelled) {
          acquiredStream.getTracks().forEach((track) => track.stop())
          return
        }
        if (facing === 'environment') {
          const currentId = acquiredStream.getVideoTracks()[0]?.getSettings?.().deviceId
          const betterId = await pickBestRearCameraId(currentId)
          if (betterId && !cancelled) {
            try {
              const upgraded = await navigator.mediaDevices.getUserMedia({
                video: { deviceId: { exact: betterId }, width: { ideal: 4096 }, height: { ideal: 3072 } },
                audio: false,
              })
              if (cancelled) {
                upgraded.getTracks().forEach((track) => track.stop())
                acquiredStream.getTracks().forEach((track) => track.stop())
                return
              }
              acquiredStream.getTracks().forEach((track) => track.stop())
              acquiredStream = upgraded
            } catch {
              // Keep the initial stream if switching to the specific deviceId fails.
            }
          }
        }
        streamRef.current = acquiredStream
        const videoTrack = acquiredStream.getVideoTracks()[0]
        const caps = videoTrack?.getCapabilities?.() as (MediaTrackCapabilities & { torch?: boolean }) | undefined
        setTorchSupported(Boolean(caps?.torch))
        acquiredStream.getVideoTracks().forEach((track) => track.addEventListener('ended', () => {
          if (!cancelled) {
            setReady(false)
            setTorchOn(false)
            setTorchSupported(false)
            setError('Camera disconnected. Try again or choose a photo from Gallery.')
          }
        }))
        if (video) {
          video.srcObject = acquiredStream
          await video.play()
          if (!cancelled) setReady(true)
        }
      } catch (cause) {
        acquiredStream?.getTracks().forEach((track) => track.stop())
        if (!cancelled) {
          streamRef.current = null
          setReady(false)
          setError(permissionMessage(cause, t))
        }
      }
    }

    void openCamera()
    return () => {
      cancelled = true
      acquiredStream?.getTracks().forEach((track) => track.stop())
      if (streamRef.current === acquiredStream) streamRef.current = null
      if (video?.srcObject === acquiredStream) video.srcObject = null
    }
  }, [facing, attempt, preview, visible])

  function addPhoto(url: string, name: string) {
    setPhotos((prev) => {
      if (prev.length >= 3) {
        URL.revokeObjectURL(url)
        return prev
      }
      return [...prev, { id: `pic_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, url, name }]
    })
    setReviewing(true)
  }

  function removePhoto(id: string) {
    setPhotos((prev) => {
      const target = prev.find((p) => p.id === id)
      if (target) URL.revokeObjectURL(target.url)
      const next = prev.filter((p) => p.id !== id)
      if (next.length === 0) setReviewing(false)
      return next
    })
  }

  function resetPhotos() {
    setPhotos((prev) => {
      prev.forEach((p) => URL.revokeObjectURL(p.url))
      return []
    })
    setReviewing(false)
    setAnalysisOpen(false)
    setImageError(false)
    setError('')
  }

  function chooseImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setError('Choose an image file, such as JPEG, PNG, or WebP.')
      return
    }
    if (photos.length >= 3) {
      setError('Maximum 3 photos allowed.')
      return
    }
    setError('')
    setImageError(false)
    setReady(false)
    addPhoto(URL.createObjectURL(file), file.name)
  }

  function capture() {
    const video = videoRef.current
    const stream = streamRef.current
    if (!ready || busy || !video || !stream) return
    if (!video.videoWidth || !video.videoHeight) {
      setError('Camera is still focusing. Try again in a moment.')
      return
    }
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const context = canvas.getContext('2d')
    if (!context) { setError('Could not capture the photo. Try Gallery.'); return }
    setBusy(true)
    try {
      context.drawImage(video, 0, 0)
      canvas.toBlob((blob) => {
        if (streamRef.current !== stream) return
        setBusy(false)
        if (!blob) { setError('Could not capture the photo. Please try again.'); return }
        setError('')
        setImageError(false)
        setReady(false)
        addPhoto(URL.createObjectURL(blob), `swayam-${cameraMode}-${Date.now()}.jpg`)
      }, 'image/jpeg', .94)
    } catch {
      setBusy(false)
      setError('Could not capture the photo. Please try again.')
    }
  }

  async function toggleFlash() {
    const track = streamRef.current?.getVideoTracks()[0]
    if (!track || !torchSupported) return
    const next = !torchOn
    try {
      await track.applyConstraints({ advanced: [{ torch: next }] } as unknown as MediaTrackConstraints)
      setTorchOn(next)
    } catch {
      // Some devices report torch capability but reject runtime constraint updates.
    }
  }

  async function handleStageTap(event: MouseEvent<HTMLDivElement>) {
    if (preview || !ready || error) return
    const rect = event.currentTarget.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top
    const nx = Math.max(0, Math.min(1, facing === 'user' ? 1 - x / rect.width : x / rect.width))
    const ny = Math.max(0, Math.min(1, y / rect.height))

    setFocusPoint({ x, y, key: Date.now() })
    if (focusTimerRef.current !== null) window.clearTimeout(focusTimerRef.current)
    focusTimerRef.current = window.setTimeout(() => setFocusPoint(null), 1000)

    const track = streamRef.current?.getVideoTracks()[0]
    if (!track?.applyConstraints) return
    try {
      const caps = track.getCapabilities?.() as (MediaTrackCapabilities & { focusMode?: string[]; pointsOfInterest?: unknown }) | undefined
      const focusModes = caps?.focusMode ?? []
      const advancedConstraint: Record<string, unknown> = {}
      if (focusModes.includes('single-shot')) {
        advancedConstraint.focusMode = 'single-shot'
      } else if (focusModes.includes('continuous')) {
        advancedConstraint.focusMode = 'continuous'
      }
      if ('pointsOfInterest' in (caps ?? {})) {
        advancedConstraint.pointsOfInterest = [{ x: nx, y: ny }]
      }
      if (Object.keys(advancedConstraint).length > 0) {
        await track.applyConstraints({ advanced: [advancedConstraint] } as unknown as MediaTrackConstraints)
      }
    } catch {
      // Ignore unsupported tap-to-focus hardware constraints; visual ring still confirms tap.
    }
  }

  function selectWithKeyboard(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const offsets: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 }
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? modes.length - 1 : event.key in offsets ? (index + offsets[event.key] + modes.length) % modes.length : -1
    if (next < 0) return
    event.preventDefault()
    setCameraMode(modes[next].id)
    modesRef.current?.querySelectorAll('button')[next]?.focus()
  }

  return <main className="camera-screen" aria-labelledby="camera-heading" onKeyDown={(event) => { if (event.key === 'Escape') onClose() }}>
    <header className="camera-toolbar">
      <button className="camera-round-button" onClick={onClose} aria-label="Close camera" autoFocus><CameraIcon><path d="m6 6 12 12M18 6 6 18" /></CameraIcon></button>
      <h1 id="camera-heading">{mode.title}</h1>
      <button
        type="button"
        className={`camera-round-button ${torchOn ? 'is-flash-on' : ''}`}
        onClick={() => void toggleFlash()}
        disabled={!ready || !torchSupported}
        aria-pressed={torchOn}
        aria-label={!torchSupported ? t.camFlashUnavailable : torchOn ? t.camFlashOff : t.camFlashOn}
        title={!torchSupported ? t.camFlashUnavailable : torchOn ? t.camFlashOff : t.camFlashOn}
      >
        <CameraIcon><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" /></CameraIcon>
      </button>
      <span className="camera-private"><span /> {t.camPrivate}</span>
    </header>

    <div className={`camera-stage ${preview ? 'is-reviewing' : ''}`} onClick={(event) => void handleStageTap(event)}>
      <video ref={videoRef} autoPlay playsInline muted aria-label="Live camera preview" className={facing === 'user' ? 'camera-mirrored' : ''} hidden={!!preview} />
      {preview && !imageError && <img src={preview.url} alt={`${mode.title} photo preview`} onError={() => setImageError(true)} />}
      {!preview && ready && !error && <><div className="camera-guides" aria-hidden="true"><i /><i /><i /><i /></div><p className="camera-frame-hint">{mode.hint}</p></>}
      {!preview && focusPoint && <div key={focusPoint.key} className="camera-focus-ring" style={{ left: focusPoint.x, top: focusPoint.y }} aria-hidden="true" />}
      {!preview && (!ready || error || !visible) && <div className="camera-status" role={error ? 'alert' : 'status'}>
        <CameraIcon><path d="M3 7h4l2-3h6l2 3h4v13H3Z" /><circle cx="12" cy="13" r="4" /></CameraIcon>
        <p>{error || (visible ? t.camOpening : t.camPaused)}</p>
        {error && <div className="camera-recovery"><button onClick={() => setAttempt((value) => value + 1)}>{t.camTryAgain}</button><button onClick={() => nativeCameraRef.current?.click()}>{t.camUseDeviceCamera}</button></div>}
      </div>}
      {preview && <p className="camera-frame-hint" role="status">{imageError ? 'Cannot display this image. Choose a JPEG, PNG, or WebP photo.' : `${photos.length}/3 ${photos.length > 1 ? t.camPhotosReady : t.camPhotoReady}`}</p>}
      {!preview && photos.length > 0 && <div className="camera-held-pill">{photos.length}/3 {t.camHeld}</div>}
    </div>

    <footer className="camera-controls">
      {photos.length > 0 && (
        <div className="camera-held-strip" aria-label="Held photos">
          {photos.map((p, i) => (
            <div key={p.id} className="camera-held-thumb">
              <img src={p.url} alt={`Photo ${i + 1}`} />
              <button type="button" onClick={() => removePhoto(p.id)} aria-label={`Remove photo ${i + 1}`}>×</button>
            </div>
          ))}
        </div>
      )}
      <div className="camera-mode-strip" ref={modesRef} role="group" aria-label="Camera mode">
        {modes.map((item, index) => <button key={item.id} aria-pressed={item.id === cameraMode} aria-label={item.title} tabIndex={item.id === cameraMode ? 0 : -1} disabled={busy} onClick={() => setCameraMode(item.id)} onKeyDown={(event) => selectWithKeyboard(event, index)}>{item.label}</button>)}
      </div>
      <input ref={galleryRef} type="file" accept="image/*" onChange={chooseImage} hidden aria-label="Upload from gallery" />
      <input ref={nativeCameraRef} type="file" accept="image/*" capture="environment" onChange={chooseImage} hidden aria-label="Take a photo with your device camera" />
      {preview ? <>
        <div className="camera-review-actions">
          <button onClick={() => { removePhoto(preview.id); setImageError(false); setError('') }}>{t.camRetake}</button>
          <button className="camera-analyze-btn" onClick={() => setAnalysisOpen(true)}>{t.camAnalyze}</button>
          {photos.length < 3 && <button onClick={() => { setReviewing(false); setImageError(false); setError('') }}>{t.camAdd}</button>}
          {photos.length < 3 && <button onClick={() => galleryRef.current?.click()}>{t.camGallery}</button>}
        </div>
      </> : <div className="camera-shutter-row">
        <button className="camera-side-action" disabled={busy || photos.length >= 3} onClick={() => galleryRef.current?.click()}><span className="camera-gallery-icon"><CameraIcon><rect x="3" y="3" width="18" height="18" rx="3" /><circle cx="8" cy="8" r="1.5" /><path d="m3 17 5-5 4 4 3-3 6 5" /></CameraIcon></span><span>{t.camGallery}</span></button>
        <div className="camera-shutter-wrap"><button className="camera-shutter" onClick={capture} disabled={!ready || busy || !visible || photos.length >= 3} aria-label="Capture photo"><span /></button><span>{busy ? t.camCapturing : photos.length > 0 ? `${t.camCapture} (${photos.length}/3)` : t.camCapture}</span></div>
        {photos.length > 0 ? (
          <button className="camera-side-action" disabled={busy} onClick={() => setAnalysisOpen(true)}><span className="camera-flip-icon" style={{ background: '#f97316', color: '#fff' }}><CameraIcon><path d="M20 6 9 17l-5-5" /></CameraIcon></span><span>{t.camAnalyze} ({photos.length})</span></button>
        ) : (
          <button className="camera-side-action" disabled={!ready || busy} onClick={() => { setReady(false); setFacing((value) => value === 'environment' ? 'user' : 'environment') }}><span className="camera-flip-icon"><CameraIcon><path d="M20 7v5h-5M4 17v-5h5" /><path d="M6 7a7 7 0 0 1 12-2l2 2M4 17l2 2a7 7 0 0 0 12-2" /></CameraIcon></span><span>{t.camFlip}</span></button>
        )}
      </div>}
    </footer>
    {analysisOpen && (
      <ErrorBoundary fallbackTitle="Analysis error" onReset={() => setAnalysisOpen(false)}>
        <DocumentAnalysisModal
          mode={cameraMode}
          photos={photos}
          locale={locale}
          onRemovePhoto={removePhoto}
          onAddMore={() => { setAnalysisOpen(false); setReviewing(false) }}
          onResetAll={resetPhotos}
          onClose={() => setAnalysisOpen(false)}
        />
      </ErrorBoundary>
    )}
  </main>
}
