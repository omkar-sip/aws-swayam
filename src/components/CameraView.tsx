import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent, type ReactNode } from 'react'
import { useAppStore, type CameraMode } from '../store/appStore'
import DocumentAnalysisModal, { type CapturedPhoto } from './DocumentAnalysisModal'
import ErrorBoundary from './ErrorBoundary'
import './camera.css'

const modes: { id: CameraMode; label: string; title: string; hint: string }[] = [
  { id: 'lab', label: 'Lab Report', title: 'Lab Report Summarizer', hint: 'Keep the report and values clearly visible' },
  { id: 'prescription', label: 'Prescription', title: 'Prescription', hint: 'Fit the whole prescription in the frame' },
  { id: 'food', label: 'Food Label', title: 'Food Label', hint: 'Frame the ingredients label' },
]

function CameraIcon({ children }: { children: ReactNode }) {
  return <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{children}</svg>
}

function permissionMessage(error: unknown) {
  const name = error instanceof Error ? error.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Allow camera access in your browser, then try again. Gallery is still available.'
  if (name === 'NotFoundError') return 'No camera found. Choose a photo from Gallery.'
  if (name === 'NotReadableError') return 'Your camera is busy. Close other camera apps and try again.'
  return 'Could not open the camera. Try again or choose a photo from Gallery.'
}

export default function CameraView({ onClose }: { onClose: () => void }) {
  const cameraMode = useAppStore((state) => state.cameraMode)
  const locale = useAppStore((state) => state.locale)
  const setCameraMode = useAppStore((state) => state.setCameraMode)
  const mode = modes.find((item) => item.id === cameraMode) ?? modes[0]
  const [facing, setFacing] = useState<'environment' | 'user'>('environment')
  const [attempt, setAttempt] = useState(0)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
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
  }, [])

  useEffect(() => {
    if (preview || !visible) return
    let cancelled = false
    let acquiredStream: MediaStream | null = null
    const video = videoRef.current
    setReady(false)
    setBusy(false)
    setError('')

    async function openCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('Live camera needs HTTPS or localhost. You can use your device camera or Gallery below.')
        return
      }
      try {
        acquiredStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1440 } },
          audio: false,
        })
        // A permission prompt may finish after closing, flipping, or choosing a photo.
        if (cancelled) {
          acquiredStream.getTracks().forEach((track) => track.stop())
          return
        }
        streamRef.current = acquiredStream
        acquiredStream.getVideoTracks().forEach((track) => track.addEventListener('ended', () => {
          if (!cancelled) {
            setReady(false)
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
          setError(permissionMessage(cause))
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
      // Capture the full frame at camera resolution, including document edges.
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
      <span className="camera-private"><span /> On device</span>
    </header>

    <div className={`camera-stage ${preview ? 'is-reviewing' : ''}`}>
      <video ref={videoRef} autoPlay playsInline muted aria-label="Live camera preview" className={facing === 'user' ? 'camera-mirrored' : ''} hidden={!!preview} />
      {preview && !imageError && <img src={preview.url} alt={`${mode.title} photo preview`} onError={() => setImageError(true)} />}
      {!preview && ready && !error && <><div className="camera-guides" aria-hidden="true"><i /><i /><i /><i /></div><p className="camera-frame-hint">{mode.hint}</p></>}
      {!preview && (!ready || error || !visible) && <div className="camera-status" role={error ? 'alert' : 'status'}>
        <CameraIcon><path d="M3 7h4l2-3h6l2 3h4v13H3Z" /><circle cx="12" cy="13" r="4" /></CameraIcon>
        <p>{error || (visible ? 'Opening camera…' : 'Camera paused')}</p>
        {error && <div className="camera-recovery"><button onClick={() => setAttempt((value) => value + 1)}>Try again</button><button onClick={() => nativeCameraRef.current?.click()}>Use device camera</button></div>}
      </div>}
      {preview && <p className="camera-frame-hint" role="status">{imageError ? 'Cannot display this image. Choose a JPEG, PNG, or WebP photo.' : `${photos.length}/3 photo${photos.length > 1 ? 's' : ''} ready`}</p>}
      {!preview && photos.length > 0 && <div className="camera-held-pill">{photos.length}/3 held</div>}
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
          <button onClick={() => { removePhoto(preview.id); setImageError(false); setError('') }}>Retake</button>
          <button className="camera-analyze-btn" onClick={() => setAnalysisOpen(true)}>Analyze</button>
          {photos.length < 3 && <button onClick={() => { setReviewing(false); setImageError(false); setError('') }}>+ Add</button>}
          {photos.length < 3 && <button onClick={() => galleryRef.current?.click()}>Gallery</button>}
        </div>
      </> : <div className="camera-shutter-row">
        <button className="camera-side-action" disabled={busy || photos.length >= 3} onClick={() => galleryRef.current?.click()}><span className="camera-gallery-icon"><CameraIcon><rect x="3" y="3" width="18" height="18" rx="3" /><circle cx="8" cy="8" r="1.5" /><path d="m3 17 5-5 4 4 3-3 6 5" /></CameraIcon></span><span>Gallery</span></button>
        <div className="camera-shutter-wrap"><button className="camera-shutter" onClick={capture} disabled={!ready || busy || !visible || photos.length >= 3} aria-label="Capture photo"><span /></button><span>{busy ? 'Capturing…' : photos.length > 0 ? `Capture (${photos.length}/3)` : 'Capture'}</span></div>
        {photos.length > 0 ? (
          <button className="camera-side-action" disabled={busy} onClick={() => setAnalysisOpen(true)}><span className="camera-flip-icon" style={{ background: '#f97316', color: '#fff' }}><CameraIcon><path d="M20 6 9 17l-5-5" /></CameraIcon></span><span>Analyze ({photos.length})</span></button>
        ) : (
          <button className="camera-side-action" disabled={!ready || busy} onClick={() => { setReady(false); setFacing((value) => value === 'environment' ? 'user' : 'environment') }}><span className="camera-flip-icon"><CameraIcon><path d="M20 7v5h-5M4 17v-5h5" /><path d="M6 7a7 7 0 0 1 12-2l2 2M4 17l2 2a7 7 0 0 0 12-2" /></CameraIcon></span><span>Flip</span></button>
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
