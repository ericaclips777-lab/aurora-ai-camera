import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from 'react'
import {
  ArrowLeft,
  CameraOff,
  Grid3x3,
  Image as ImageIcon,
  Pause,
  Play,
  RefreshCw,
  Scan,
  Settings,
  SlidersHorizontal,
  SwitchCamera,
  Upload,
  Zap,
  ZapOff,
} from 'lucide-react'
import {
  EmotionAutoCaptureEngine,
} from '../../ai/emotionAutoCapture'
import {
  PoseAlignmentEngine,
  drawPoseWireframeOverlay,
} from '../../ai/poseOutline'
import { POSE_TEMPLATES } from '../../ai/poseTemplates'
import type {
  AppSettings,
  CameraAdjustments,
  CameraMode,
  EmotionAnalysisSnapshot,
  MediaItem,
  PoseAlignmentSnapshot,
  PoseTemplateId,
} from '../../types/aurora'
import {
  applyCameraAdjustments,
  applyTorchConstraint,
  buildPreviewCssFilter,
  captureVideoFrame,
  getPreferredRecorderMimeType,
  getVideoConstraints,
  inspectTrackCapabilities,
  type TrackCapabilitiesSummary,
} from '../../utils/camera'
import {
  playShutterSound,
  speakVoiceCue,
  triggerHaptic,
} from '../../utils/feedback'
import { createId, formatDuration } from '../../utils/format'
import { PoseThumbnail } from '../PoseThumbnail'

const MODES: CameraMode[] = ['PHOTO', 'VIDEO', 'AUTO', 'POSE ALIGN']
const ZOOM_STEPS = [1, 1.5, 2]

interface CameraScreenProps {
  settings: AppSettings
  adjustments: CameraAdjustments
  latestThumbnail: string | null
  autoSessionId: string
  autoSessionCount: number
  onUpdateSettings: (patch: Partial<AppSettings>) => void
  onCaptureSaved: (item: MediaItem, embedding: number[] | null) => Promise<void>
  onOpenGallery: () => void
  onOpenSettings: () => void
  onOpenAutoSettings: (aiSuggestions: {
    exposure: number
    whiteBalance: number
    focus: number
    supportsHardware: boolean
  }) => void
  onOpenAutoReview: () => void
  onBackToOnboarding: () => void
  onImportPhoto: (file: File) => Promise<void>
}

export function CameraScreen({
  settings,
  adjustments,
  latestThumbnail,
  autoSessionId,
  autoSessionCount,
  onUpdateSettings,
  onCaptureSaved,
  onOpenGallery,
  onOpenSettings,
  onOpenAutoSettings,
  onOpenAutoReview,
  onBackToOnboarding,
  onImportPhoto,
}: CameraScreenProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const extraAudioStreamRef = useRef<MediaStream | null>(null)
  const cameraRequestIdRef = useRef<number>(0)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const recordedChunksRef = useRef<BlobPart[]>([])
  const recordingStartRef = useRef<number>(0)
  const recordingSizeRef = useRef<{ width: number; height: number }>({ width: 1280, height: 720 })
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const poseEngineRef = useRef<PoseAlignmentEngine | null>(null)
  const emotionEngineRef = useRef<EmotionAutoCaptureEngine | null>(null)

  const [mode, setMode] = useState<CameraMode>('POSE ALIGN')
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user')
  const [torchOn, setTorchOn] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [selectedPoseId, setSelectedPoseId] = useState<PoseTemplateId>('table-lean')
  const [cameraState, setCameraState] = useState<'loading' | 'ready' | 'denied' | 'unsupported'>(
    'loading',
  )
  const [cameraErrorMsg, setCameraErrorMsg] = useState('')
  const [trackCaps, setTrackCaps] = useState<TrackCapabilitiesSummary>({
    supportsTorch: false,
    supportsZoom: false,
    zoomMin: 1,
    zoomMax: 3,
    supportsExposure: false,
    exposureMin: -2,
    exposureMax: 2,
    supportsFocus: false,
    supportsWhiteBalance: false,
  })

  const [autoRunning, setAutoRunning] = useState(true)
  const [isRecording, setIsRecording] = useState(false)
  const [recordElapsedMs, setRecordElapsedMs] = useState(0)
  const [flashBurstKey, setFlashBurstKey] = useState(0)
  const [isCapturing, setIsCapturing] = useState(false)
  const [modelsStatus, setModelsStatus] = useState<'idle' | 'loading' | 'ready' | 'fallback'>(
    'idle',
  )

  const [emotionSnap, setEmotionSnap] = useState<EmotionAnalysisSnapshot | null>(null)
  const [poseSnap, setPoseSnap] = useState<PoseAlignmentSnapshot>({
    detected: false,
    alignmentPercent: 0,
    isLocked: false,
    templateId: 'table-lean',
    timestamp: 0,
  })

  const latestPropsRef = useRef({
    mode,
    facingMode,
    zoom,
    selectedPoseId,
    settings,
    adjustments,
    autoRunning,
    autoSessionCount,
    isRecording,
    trackCaps,
  })
  useEffect(() => {
    latestPropsRef.current = {
      mode,
      facingMode,
      zoom,
      selectedPoseId,
      settings,
      adjustments,
      autoRunning,
      autoSessionCount,
      isRecording,
      trackCaps,
    }
  }, [
    mode,
    facingMode,
    zoom,
    selectedPoseId,
    settings,
    adjustments,
    autoRunning,
    autoSessionCount,
    isRecording,
    trackCaps,
  ])

  const previewCssFilter = useMemo(
    () => buildPreviewCssFilter(adjustments, trackCaps),
    [adjustments, trackCaps],
  )

  const mirrored = facingMode === 'user'

  const stopStream = useCallback(() => {
    cameraRequestIdRef.current += 1
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop()
    }
    if (extraAudioStreamRef.current) {
      for (const track of extraAudioStreamRef.current.getTracks()) {
        track.stop()
      }
      extraAudioStreamRef.current = null
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop()
      }
      streamRef.current = null
    }
  }, [])

  const startCamera = useCallback(
    async (targetFacing: 'user' | 'environment', withAudio = false) => {
      stopStream()
      const requestId = cameraRequestIdRef.current
      setCameraState('loading')
      setCameraErrorMsg('')
      setTorchOn(false)

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraState('unsupported')
        setCameraErrorMsg('Camera access requires HTTPS or a supported mobile browser.')
        return
      }

      try {
        const videoConstraints = getVideoConstraints(targetFacing, settings.videoQuality)
        let stream: MediaStream
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: videoConstraints,
            audio: withAudio,
          })
        } catch {
          // Retry video-only if mic permission is declined or unavailable
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: targetFacing } },
            audio: false,
          })
        }

        // Discard stale stream if user flipped camera or unmounted while awaiting permission
        if (cameraRequestIdRef.current !== requestId) {
          for (const track of stream.getTracks()) {
            track.stop()
          }
          return
        }

        streamRef.current = stream
        const video = videoRef.current
        if (video) {
          video.srcObject = stream
          await video.play().catch(() => undefined)
        }

        const videoTrack = stream.getVideoTracks()[0] ?? null
        const caps = inspectTrackCapabilities(videoTrack)
        setTrackCaps(caps)
        setCameraState('ready')
      } catch (err) {
        if (cameraRequestIdRef.current !== requestId) return
        const message =
          err instanceof Error ? err.message : 'Camera permission was not granted.'
        setCameraState('denied')
        setCameraErrorMsg(message)
      }
    },
    [settings.videoQuality, stopStream],
  )

  // Request camera permission only when entering the camera screen
  useEffect(() => {
    void startCamera(facingMode, false)
    return () => {
      stopStream()
    }
  }, [facingMode, startCamera, stopStream])

  // Apply manual/AI exposure, focus, WB, and zoom track constraints when supported
  useEffect(() => {
    const track = streamRef.current?.getVideoTracks()[0] ?? null
    if (!track || cameraState !== 'ready') return
    void applyCameraAdjustments(track, adjustments, zoom, trackCaps)
  }, [adjustments, zoom, trackCaps, cameraState])

  // Recording elapsed timer
  useEffect(() => {
    if (!isRecording) {
      setRecordElapsedMs(0)
      return
    }
    const id = window.setInterval(() => {
      setRecordElapsedMs(Date.now() - recordingStartRef.current)
    }, 250)
    return () => window.clearInterval(id)
  }, [isRecording])

  // Initialize MediaPipe Pose & Face engines sequentially (avoids concurrent WASM init race)
  useEffect(() => {
    let cancelled = false
    if (!poseEngineRef.current) poseEngineRef.current = new PoseAlignmentEngine()
    if (!emotionEngineRef.current) emotionEngineRef.current = new EmotionAutoCaptureEngine()

    const initSequentially = async () => {
      setModelsStatus('loading')
      const poseOk = (await poseEngineRef.current?.init()) ?? false
      if (cancelled) return
      const faceOk = (await emotionEngineRef.current?.init()) ?? false
      if (cancelled) return
      setModelsStatus(poseOk || faceOk ? 'ready' : 'fallback')
    }

    initSequentially().catch(() => {
      if (!cancelled) setModelsStatus('fallback')
    })

    return () => {
      cancelled = true
    }
  }, [])

  const triggerPhotoCapture = useCallback(
    async (meta?: {
      sessionId?: string
      emotionSnap?: EmotionAnalysisSnapshot
      alignmentPercent?: number
      isAuto?: boolean
    }) => {
      const video = videoRef.current
      if (!video || cameraState !== 'ready' || isCapturing) return
      setIsCapturing(true)

      const cur = latestPropsRef.current
      const cssFilter = buildPreviewCssFilter(cur.adjustments, cur.trackCaps)
      try {
        const captured = await captureVideoFrame(video, {
          mirrored: cur.facingMode === 'user',
          // Avoid double-zooming when hardware zoom constraint is already active on the track
          zoom: cur.trackCaps.supportsZoom ? 1 : cur.zoom,
          quality: cur.settings.photoQuality,
          cssFilter,
        })

        // Trigger visual flash, optional haptic, optional shutter click
        setFlashBurstKey((k) => k + 1)
        if (cur.settings.soundCuesEnabled) playShutterSound()
        if (cur.settings.hapticsEnabled) triggerHaptic(meta?.isAuto ? 18 : 26)

        const item: MediaItem = {
          id: createId('photo'),
          type: 'photo',
          blob: captured.blob,
          thumbnailDataUrl: captured.thumbnailDataUrl,
          createdAt: Date.now(),
          width: captured.width,
          height: captured.height,
          emotionMood: meta?.emotionSnap?.faceDetected ? meta.emotionSnap.mood : undefined,
          emotionScore: meta?.emotionSnap?.faceDetected
            ? Number(meta.emotionSnap.emotionScore.toFixed(2))
            : undefined,
          sceneScore: meta?.emotionSnap
            ? Number(meta.emotionSnap.sceneScore.toFixed(2))
            : undefined,
          alignmentScore:
            meta?.alignmentPercent && meta.alignmentPercent > 0
              ? meta.alignmentPercent
              : undefined,
          poseTemplateId: cur.settings.poseOutlineEnabled ? cur.selectedPoseId : undefined,
          sessionId: meta?.sessionId,
        }

        await onCaptureSaved(item, meta?.emotionSnap?.faceEmbedding ?? null)

        if (meta?.isAuto && cur.settings.voiceCuesEnabled && meta.emotionSnap?.mood) {
          speakVoiceCue(`Captured ${meta.emotionSnap.mood.toLowerCase()}`, 5000)
        }
      } catch {
        // Ignore transient capture failure
      } finally {
        setIsCapturing(false)
      }
    },
    [cameraState, isCapturing, onCaptureSaved],
  )

  const autoSessionIdRef = useRef<string>(autoSessionId)
  useEffect(() => {
    autoSessionIdRef.current = autoSessionId
  }, [autoSessionId])

  // Main render + real-time AI inference loop (Pose Outline + throttled Emotion/Scene Analysis)
  useEffect(() => {
    let rafId = 0
    let lastPoseUiUpdate = 0
    let lastEmotionUiUpdate = 0
    let pulsePhase = 0
    const autoTriggerInFlight = { current: false }

    const renderLoop = (nowMs: number) => {
      pulsePhase += 0.045
      const canvas = overlayCanvasRef.current
      const video = videoRef.current
      const cur = latestPropsRef.current

      if (canvas) {
        const rect = canvas.getBoundingClientRect()
        const dpr = Math.min(window.devicePixelRatio || 1, 2)
        const targetW = Math.max(1, Math.round(rect.width * dpr))
        const targetH = Math.max(1, Math.round(rect.height * dpr))
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW
          canvas.height = targetH
        }

        const ctx = canvas.getContext('2d')
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

          const shouldShowOutline =
            cur.settings.poseOutlineEnabled &&
            (cur.mode === 'POSE ALIGN' || cur.mode === 'PHOTO' || cur.mode === 'AUTO')

          let detectedLandmarks = null
          let alignPct = 0

          if (video && video.readyState >= 2 && poseEngineRef.current && shouldShowOutline) {
            const poseRes = poseEngineRef.current.analyze(
              video,
              cur.selectedPoseId,
              cur.facingMode === 'user',
              nowMs,
            )
            detectedLandmarks = poseRes.landmarks
            alignPct = poseRes.snapshot.alignmentPercent

            if (nowMs - lastPoseUiUpdate > 160) {
              lastPoseUiUpdate = nowMs
              setPoseSnap(poseRes.snapshot)
              if (
                cur.mode === 'POSE ALIGN' &&
                poseRes.snapshot.isLocked &&
                cur.settings.voiceCuesEnabled
              ) {
                speakVoiceCue('Pose aligned. Hold still.', 6000)
              }
            }
          }

          drawPoseWireframeOverlay({
            ctx,
            width: rect.width,
            height: rect.height,
            templateId: cur.selectedPoseId,
            showOutline: shouldShowOutline && !cur.isRecording,
            detectedLandmarks,
            alignmentPercent: alignPct,
            mirrored: cur.facingMode === 'user',
            pulsePhase,
          })
        }
      }

      // Throttled Emotion + Scene analyzer (~6 fps)
      if (video && video.readyState >= 2 && emotionEngineRef.current) {
        const autoActive =
          cur.mode === 'AUTO' &&
          cur.settings.autoCaptureOnEmotion &&
          cur.autoRunning &&
          cur.autoSessionCount < cur.settings.autoMaxShots

        const snap = emotionEngineRef.current.tick(
          video,
          nowMs,
          {
            sensitivity: cur.settings.emotionSensitivity,
            cooldownMs: cur.settings.autoCooldownMs,
            requiredTicks: 3,
          },
          autoActive,
        )

        if (snap) {
          if (nowMs - lastEmotionUiUpdate > 160) {
            lastEmotionUiUpdate = nowMs
            setEmotionSnap(snap)
          }

          if (snap.readyToTrigger && autoActive && !autoTriggerInFlight.current) {
            autoTriggerInFlight.current = true
            emotionEngineRef.current.markCaptured(nowMs)
            void triggerPhotoCapture({
              sessionId: autoSessionIdRef.current,
              emotionSnap: snap,
              isAuto: true,
            }).finally(() => {
              autoTriggerInFlight.current = false
            })
          }
        }
      }

      rafId = window.requestAnimationFrame(renderLoop)
    }

    rafId = window.requestAnimationFrame(renderLoop)
    return () => window.cancelAnimationFrame(rafId)
  }, [triggerPhotoCapture])

  // Start / Stop video recording via MediaRecorder
  const toggleVideoRecording = useCallback(async () => {
    if (isRecording) {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop()
      }
      setIsRecording(false)
      return
    }

    if (!streamRef.current || cameraState !== 'ready') return
    if (typeof MediaRecorder === 'undefined') return

    // Request audio track lazily if not yet attached
    let recordStream = streamRef.current
    if (recordStream.getAudioTracks().length === 0) {
      try {
        const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true })
        extraAudioStreamRef.current = audioStream
        const audioTrack = audioStream.getAudioTracks()[0]
        if (audioTrack) {
          recordStream = new MediaStream([...streamRef.current.getVideoTracks(), audioTrack])
        }
      } catch {
        // Record video silently if mic denied
      }
    }

    const videoEl = videoRef.current
    recordingSizeRef.current = {
      width: videoEl?.videoWidth || 1280,
      height: videoEl?.videoHeight || 720,
    }

    const mimeType = getPreferredRecorderMimeType()
    const recorder = mimeType
      ? new MediaRecorder(recordStream, { mimeType })
      : new MediaRecorder(recordStream)

    recordedChunksRef.current = []
    recordingStartRef.current = Date.now()
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        recordedChunksRef.current.push(ev.data)
      }
    }
    recorder.onstop = () => {
      // Always release lazily requested microphone track so OS mic indicator turns off
      if (extraAudioStreamRef.current) {
        for (const track of extraAudioStreamRef.current.getTracks()) {
          track.stop()
        }
        extraAudioStreamRef.current = null
      }

      const durationMs = Date.now() - recordingStartRef.current
      const actualMime = recorder.mimeType || mimeType || 'video/webm'
      const blob = new Blob(recordedChunksRef.current, { type: actualMime })
      const item: MediaItem = {
        id: createId('video'),
        type: 'video',
        blob,
        createdAt: Date.now(),
        width: recordingSizeRef.current.width,
        height: recordingSizeRef.current.height,
        durationMs,
      }
      void onCaptureSaved(item, null)
    }

    recorderRef.current = recorder
    recorder.start(250)
    setIsRecording(true)
    if (settings.hapticsEnabled) triggerHaptic(20)
  }, [isRecording, cameraState, onCaptureSaved, settings.hapticsEnabled])

  const handleShutterPress = () => {
    if (mode === 'VIDEO') {
      void toggleVideoRecording()
      return
    }
    if (mode === 'AUTO') {
      // Manual tap in AUTO also captures immediately into the current Auto session
      void triggerPhotoCapture({
        sessionId: autoSessionIdRef.current,
        emotionSnap: emotionSnap ?? undefined,
        alignmentPercent: poseSnap.alignmentPercent,
      })
      return
    }
    void triggerPhotoCapture({
      emotionSnap: emotionSnap ?? undefined,
      alignmentPercent: poseSnap.alignmentPercent,
    })
  }

  const handleTorchToggle = async () => {
    const next = !torchOn
    const track = streamRef.current?.getVideoTracks()[0] ?? null
    if (trackCaps.supportsTorch) {
      const ok = await applyTorchConstraint(track, next)
      if (ok) setTorchOn(next)
    } else {
      // Soft screen-flash indicator toggle on front/unsupported cameras
      setTorchOn(next)
    }
  }

  const handleFlipCamera = () => {
    setFacingMode((prev) => (prev === 'user' ? 'environment' : 'user'))
    poseEngineRef.current?.reset()
  }

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    await onImportPhoto(file)
  }

  // Build single concise status pill message (clean, uncluttered)
  const statusPill = useMemo(() => {
    if (isRecording) {
      return {
        text: `REC · ${formatDuration(recordElapsedMs)}`,
        accent: 'red' as const,
      }
    }
    if (mode === 'AUTO') {
      if (!settings.autoCaptureOnEmotion) {
        return {
          text: `Emotion auto-capture off · ${autoSessionCount}/${settings.autoMaxShots}`,
          accent: 'neutral' as const,
        }
      }
      if (!autoRunning) {
        return {
          text: `Auto-shoot paused · ${autoSessionCount}/${settings.autoMaxShots}`,
          accent: 'neutral' as const,
        }
      }
      if (autoSessionCount >= settings.autoMaxShots) {
        return {
          text: `Session complete · ${autoSessionCount}/${settings.autoMaxShots}`,
          accent: 'green' as const,
        }
      }
      if (emotionSnap?.cooldownRemainingMs && emotionSnap.cooldownRemainingMs > 0) {
        return {
          text: `Moment saved · ${autoSessionCount}/${settings.autoMaxShots}`,
          accent: 'green' as const,
        }
      }
      if (emotionSnap?.faceDetected && emotionSnap.mood === 'Genuine Laugh') {
        return {
          text: `Genuine laugh detected · ${autoSessionCount}/${settings.autoMaxShots}`,
          accent: 'green' as const,
        }
      }
      if (emotionSnap?.faceDetected && emotionSnap.mood === 'Candid Smile') {
        return {
          text: `Candid smile · ${Math.round(emotionSnap.combinedScore * 100)}% · ${autoSessionCount}/${settings.autoMaxShots}`,
          accent: 'cyan' as const,
        }
      }
      if (modelsStatus === 'loading') {
        return {
          text: `Preparing on-device AI · ${autoSessionCount}/${settings.autoMaxShots}`,
          accent: 'neutral' as const,
        }
      }
      return {
        text: `Watching for candid smile · ${autoSessionCount}/${settings.autoMaxShots}`,
        accent: 'cyan' as const,
      }
    }
    if (mode === 'POSE ALIGN') {
      if (!settings.poseOutlineEnabled) {
        return { text: 'Outline hidden · Tap scan to show', accent: 'neutral' as const }
      }
      if (poseSnap.detected && poseSnap.isLocked) {
        return {
          text: `Real-Time Alignment: ${poseSnap.alignmentPercent}% Match · Hold still`,
          accent: 'green' as const,
        }
      }
      if (poseSnap.detected) {
        return {
          text: `Real-Time Alignment: ${poseSnap.alignmentPercent}% Match`,
          accent: 'cyan' as const,
        }
      }
      return {
        text:
          modelsStatus === 'loading'
            ? 'Loading on-device pose guide…'
            : 'Align inside wireframe outline',
        accent: 'cyan' as const,
      }
    }
    if (mode === 'VIDEO') {
      return {
        text: `${settings.videoQuality} · Ready to record`,
        accent: 'neutral' as const,
      }
    }
    return {
      text: emotionSnap?.faceDetected
        ? `${emotionSnap.mood} · Scene ${Math.round(emotionSnap.sceneScore * 100)}%`
        : `On-device AI ready · ${settings.photoQuality.toUpperCase()}`,
      accent: 'cyan' as const,
    }
  }, [
    isRecording,
    recordElapsedMs,
    mode,
    settings.autoCaptureOnEmotion,
    settings.autoMaxShots,
    settings.poseOutlineEnabled,
    settings.videoQuality,
    settings.photoQuality,
    autoRunning,
    autoSessionCount,
    emotionSnap,
    poseSnap,
    modelsStatus,
  ])

  const progressRatio = Math.min(1, autoSessionCount / Math.max(1, settings.autoMaxShots))
  const ringRadius = 35
  const ringCirc = 2 * Math.PI * ringRadius
  const ringOffset = ringCirc * (1 - progressRatio)

  const pillDotClass =
    statusPill.accent === 'green'
      ? 'bg-[#34D399]'
      : statusPill.accent === 'red'
        ? 'bg-rose-400 animate-pulse'
        : statusPill.accent === 'cyan'
          ? 'bg-[#38BDF8]'
          : 'bg-slate-400'

  const showPoseStrip =
    settings.poseOutlineEnabled && !isRecording && mode !== 'VIDEO'

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden bg-[#070D1A] select-none">
      {/* Hidden photo import fallback for devices without camera */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => void handleFileChange(e)}
      />

      {/* =================================================== */}
      {/* LAYER 0: Full-bleed <video> camera feed              */}
      {/* =================================================== */}
      <div className="absolute inset-0 z-0 overflow-hidden bg-[#070D1A]">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          style={{
            transform: `scaleX(${mirrored ? -1 : 1}) scale(${trackCaps.supportsZoom ? 1 : zoom})`,
            filter: previewCssFilter,
          }}
          className={`h-full w-full object-cover transition-transform duration-200 ${
            cameraState === 'ready' ? 'opacity-100' : 'opacity-0'
          }`}
        />

        {/* Soft screen-fill flash helper when torch enabled on front camera */}
        {torchOn && !trackCaps.supportsTorch && cameraState === 'ready' && (
          <div className="pointer-events-none absolute inset-0 bg-white/10 ring-12 ring-inset ring-white/25" />
        )}

        {/* Subtle top/bottom vignette gradients for crisp legibility */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-[#070D1A]/85 via-[#070D1A]/35 to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-72 bg-gradient-to-t from-[#070D1A] via-[#070D1A]/75 to-transparent" />

        {/* Loading indicator */}
        {cameraState === 'loading' && (
          <div className="absolute inset-0 flex items-center justify-center pb-40">
            <div className="flex items-center gap-2.5 rounded-full border border-white/10 bg-[#0E172A]/80 px-4 py-2 text-xs text-slate-300 backdrop-blur-md">
              <span className="h-2 w-2 animate-pulse rounded-full bg-[#38BDF8]" />
              Starting camera…
            </div>
          </div>
        )}
      </div>

      {/* Graceful fallback card above Layer 2 wireframe when camera permission is denied / unsupported */}
      {(cameraState === 'denied' || cameraState === 'unsupported') && (
        <div className="pointer-events-none fixed inset-0 z-[25] flex items-center justify-center px-6 pb-44">
          <div className="pointer-events-auto flex w-full max-w-[290px] flex-col items-center rounded-3xl border border-white/10 bg-[#0E172A]/88 px-5 py-5 text-center shadow-2xl backdrop-blur-md">
            <div className="mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl border border-[#38BDF8]/25 bg-[#142038]">
              <CameraOff className="h-5 w-5 text-[#38BDF8]" strokeWidth={1.75} />
            </div>
            <h2 className="font-display mb-1 text-base font-semibold text-white">
              Camera preview unavailable
            </h2>
            <p className="mb-4 text-[11px] leading-relaxed text-slate-400">
              {cameraErrorMsg || 'Allow camera permission in your browser settings to activate live AI framing.'}
            </p>
            <div className="flex w-full items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => void startCamera(facingMode, false)}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#38BDF8] px-3 py-2 text-[11px] font-semibold text-[#070D1A] transition hover:bg-[#7DD3FC] active:scale-95"
              >
                <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
                Retry
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full border border-white/12 bg-[#142038] px-3 py-2 text-[11px] font-medium text-white transition hover:border-[#38BDF8]/50 active:scale-95"
              >
                <Upload className="h-3.5 w-3.5 text-[#38BDF8]" strokeWidth={1.75} />
                Import photo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =================================================== */}
      {/* LAYER 1: Minimal top bar + compact zoom pills        */}
      {/* =================================================== */}
      <header className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-col gap-2.5 px-4 pt-safe pl-safe pr-safe">
        <div className="pointer-events-auto flex items-center justify-between">
          <button
            type="button"
            onClick={onBackToOnboarding}
            aria-label="Back to welcome"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-[#0E172A]/70 text-white backdrop-blur-md transition hover:border-[#38BDF8]/40 active:scale-95"
          >
            <ArrowLeft className="h-[18px] w-[18px]" strokeWidth={1.75} />
          </button>

          <div className="flex items-center gap-2 rounded-full border border-white/10 bg-[#0E172A]/68 p-1 backdrop-blur-md">
            <button
              type="button"
              onClick={() => void handleTorchToggle()}
              aria-label={torchOn ? 'Turn flash off' : 'Turn flash on'}
              aria-pressed={torchOn}
              className={`flex h-8 w-8 items-center justify-center rounded-full transition active:scale-95 ${
                torchOn
                  ? 'bg-[#38BDF8] text-[#070D1A]'
                  : 'text-slate-200 hover:bg-white/10'
              }`}
            >
              {torchOn ? (
                <Zap className="h-4 w-4" strokeWidth={1.75} />
              ) : (
                <ZapOff className="h-4 w-4" strokeWidth={1.75} />
              )}
            </button>

            <button
              type="button"
              onClick={() => onUpdateSettings({ gridEnabled: !settings.gridEnabled })}
              aria-label={settings.gridEnabled ? 'Hide grid' : 'Show grid'}
              aria-pressed={settings.gridEnabled}
              className={`flex h-8 w-8 items-center justify-center rounded-full transition active:scale-95 ${
                settings.gridEnabled
                  ? 'bg-[#38BDF8]/20 text-[#38BDF8]'
                  : 'text-slate-200 hover:bg-white/10'
              }`}
            >
              <Grid3x3 className="h-4 w-4" strokeWidth={1.75} />
            </button>

            <button
              type="button"
              onClick={handleFlipCamera}
              aria-label="Flip camera"
              className="flex h-8 w-8 items-center justify-center rounded-full text-slate-200 transition hover:bg-white/10 active:scale-95"
            >
              <SwitchCamera className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open settings"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-[#0E172A]/70 text-white backdrop-blur-md transition hover:border-[#38BDF8]/40 active:scale-95"
          >
            <Settings className="h-[18px] w-[18px]" strokeWidth={1.75} />
          </button>
        </div>

        {/* Compact Zoom Pills */}
        <div className="pointer-events-auto flex items-center justify-center">
          <div className="flex items-center gap-1 rounded-full border border-white/10 bg-[#0E172A]/62 p-0.5 backdrop-blur-md">
            {ZOOM_STEPS.map((step) => {
              const active = Math.abs(zoom - step) < 0.05
              return (
                <button
                  key={step}
                  type="button"
                  onClick={() => setZoom(step)}
                  className={`min-w-[38px] rounded-full px-2.5 py-1 text-[11px] font-semibold tracking-tight transition ${
                    active
                      ? 'bg-[#142038] text-[#38BDF8] shadow-[inset_0_0_0_1px_rgba(56,189,248,0.45)]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {step}×
                </button>
              )
            })}
          </div>
        </div>
      </header>

      {/* =================================================== */}
      {/* LAYER 2: Center framing grid + Pose wireframe canvas */}
      {/* Strictly pointer-events-none, NO body callout labels */}
      {/* =================================================== */}
      <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
        {settings.gridEnabled && (
          <div className="absolute inset-0">
            <div className="absolute left-1/3 top-0 bottom-0 w-px bg-white/10" />
            <div className="absolute left-2/3 top-0 bottom-0 w-px bg-white/10" />
            <div className="absolute top-1/3 left-0 right-0 h-px bg-white/10" />
            <div className="absolute top-2/3 left-0 right-0 h-px bg-white/10" />
          </div>
        )}

        <canvas
          ref={overlayCanvasRef}
          className="h-full w-full"
          aria-hidden="true"
        />

        {/* Subtle shutter flash burst */}
        {flashBurstKey > 0 && (
          <div
            key={flashBurstKey}
            className="animate-shutter-flash absolute inset-0 bg-white/85"
          />
        )}
      </div>

      {/* =================================================== */}
      {/* LAYER 3: Compact Bottom Control Dock                 */}
      {/* =================================================== */}
      <footer className="absolute inset-x-0 bottom-0 z-30 flex flex-col items-center gap-2.5 px-4 pb-safe pl-safe pr-safe">
        {/* Row 1: Single concise status pill + optional Pause/Review/Tune */}
        <div className="flex w-full max-w-md items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (mode === 'AUTO' && autoSessionCount > 0) {
                onOpenAutoReview()
              } else {
                onOpenAutoSettings({
                  exposure: emotionSnap?.suggestedExposureEv ?? 0,
                  whiteBalance: emotionSnap?.suggestedKelvin ?? 5400,
                  focus: emotionSnap?.suggestedFocus ?? 0.5,
                  supportsHardware:
                    trackCaps.supportsExposure ||
                    trackCaps.supportsFocus ||
                    trackCaps.supportsWhiteBalance,
                })
              }
            }}
            className="inline-flex max-w-[78%] items-center gap-2 rounded-full border border-white/10 bg-[#0E172A]/82 px-3.5 py-1.5 text-[12px] font-medium text-white backdrop-blur-md transition hover:border-[#38BDF8]/40 active:scale-[0.98]"
          >
            <span className={`h-2 w-2 shrink-0 rounded-full ${pillDotClass}`} />
            <span className="truncate">{statusPill.text}</span>
          </button>

          {mode === 'AUTO' && (
            <button
              type="button"
              onClick={() => {
                setAutoRunning((prev) => !prev)
                emotionEngineRef.current?.resetGate()
              }}
              aria-label={autoRunning ? 'Pause auto-shoot' : 'Resume auto-shoot'}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/12 bg-[#142038]/88 text-[#38BDF8] backdrop-blur-md transition hover:border-[#38BDF8]/60 active:scale-95"
            >
              {autoRunning ? (
                <Pause className="h-3.5 w-3.5" strokeWidth={1.75} />
              ) : (
                <Play className="h-3.5 w-3.5 translate-x-[0.5px]" strokeWidth={1.75} />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() =>
              onOpenAutoSettings({
                exposure: emotionSnap?.suggestedExposureEv ?? 0,
                whiteBalance: emotionSnap?.suggestedKelvin ?? 5400,
                focus: emotionSnap?.suggestedFocus ?? 0.5,
                supportsHardware:
                  trackCaps.supportsExposure ||
                  trackCaps.supportsFocus ||
                  trackCaps.supportsWhiteBalance,
              })
            }
            aria-label="Open auto camera settings"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/12 bg-[#142038]/88 text-slate-200 backdrop-blur-md transition hover:border-[#38BDF8]/60 hover:text-[#38BDF8] active:scale-95"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
        </div>

        {/* Row 2: Horizontal strip of LABEL-FREE pose wireframe thumbnail cards */}
        {showPoseStrip && (
          <div
            className="no-scrollbar flex w-full max-w-md items-center justify-center gap-2 overflow-x-auto py-0.5"
            role="radiogroup"
            aria-label="Pose wireframe templates"
          >
            {POSE_TEMPLATES.map((tpl) => (
              <PoseThumbnail
                key={tpl.id}
                template={tpl}
                active={selectedPoseId === tpl.id}
                locked={selectedPoseId === tpl.id && poseSnap.isLocked}
                onSelect={() => {
                  setSelectedPoseId(tpl.id)
                  poseEngineRef.current?.reset()
                }}
              />
            ))}
          </div>
        )}

        {/* Row 3: Mode switcher */}
        <nav
          aria-label="Camera modes"
          className="no-scrollbar flex items-center gap-1 rounded-full border border-white/8 bg-[#0E172A]/78 px-1.5 py-1 backdrop-blur-md"
        >
          {MODES.map((m) => {
            const active = mode === m
            return (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setMode(m)
                  if (m === 'AUTO') {
                    emotionEngineRef.current?.resetGate()
                  }
                }}
                className={`whitespace-nowrap rounded-full px-3 py-1 text-[11px] font-semibold tracking-wider transition ${
                  active
                    ? 'bg-[#142038] text-[#38BDF8] shadow-[inset_0_0_0_1px_rgba(56,189,248,0.4)]'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {m}
              </button>
            )
          })}
        </nav>

        {/* Row 4: Shutter Row — Gallery shortcut | Shutter w/ progress ring | Outline On/Off */}
        <div className="flex w-full max-w-xs items-center justify-between pt-0.5 pb-1">
          {/* Gallery thumbnail shortcut */}
          <button
            type="button"
            onClick={mode === 'AUTO' && autoSessionCount > 0 ? onOpenAutoReview : onOpenGallery}
            aria-label={
              mode === 'AUTO' && autoSessionCount > 0
                ? 'Review auto-shoot session'
                : 'Open gallery'
            }
            className="relative flex h-12 w-12 items-center justify-center overflow-hidden rounded-2xl border border-white/15 bg-[#142038] transition hover:border-[#38BDF8]/60 active:scale-95"
          >
            {latestThumbnail ? (
              <img
                src={latestThumbnail}
                alt="Latest capture"
                className="h-full w-full object-cover"
              />
            ) : (
              <ImageIcon className="h-5 w-5 text-slate-300" strokeWidth={1.75} />
            )}
            {mode === 'AUTO' && autoSessionCount > 0 && (
              <span className="absolute right-1 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#38BDF8] px-1 text-[9px] font-bold text-[#070D1A]">
                {autoSessionCount}
              </span>
            )}
          </button>

          {/* Centered Shutter Button with Auto-shoot Progress Ring */}
          <button
            type="button"
            onClick={handleShutterPress}
            disabled={cameraState !== 'ready' && !isRecording}
            aria-label={
              mode === 'VIDEO'
                ? isRecording
                  ? 'Stop recording'
                  : 'Start recording'
                : 'Capture photo'
            }
            className="relative flex h-[78px] w-[78px] items-center justify-center rounded-full transition active:scale-95 disabled:opacity-45"
          >
            <svg
              className="absolute inset-0 h-full w-full -rotate-90"
              viewBox="0 0 80 80"
              aria-hidden="true"
            >
              <circle
                cx="40"
                cy="40"
                r={ringRadius}
                fill="none"
                stroke="rgba(255,255,255,0.22)"
                strokeWidth="3.5"
              />
              {mode === 'AUTO' && (
                <circle
                  cx="40"
                  cy="40"
                  r={ringRadius}
                  fill="none"
                  stroke={progressRatio >= 1 ? '#34D399' : '#38BDF8'}
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeDasharray={ringCirc}
                  strokeDashoffset={ringOffset}
                  className="transition-all duration-300"
                />
              )}
              {mode === 'POSE ALIGN' && poseSnap.isLocked && (
                <circle
                  cx="40"
                  cy="40"
                  r={ringRadius}
                  fill="none"
                  stroke="#34D399"
                  strokeWidth="3.5"
                />
              )}
            </svg>

            {mode === 'VIDEO' ? (
              <span
                className={`transition-all duration-200 ${
                  isRecording
                    ? 'h-6 w-6 rounded-md bg-rose-500'
                    : 'h-[58px] w-[58px] rounded-full bg-rose-500 ring-2 ring-[#070D1A]'
                }`}
              />
            ) : (
              <span
                className={`h-[58px] w-[58px] rounded-full transition-all duration-200 ${
                  mode === 'POSE ALIGN' && poseSnap.isLocked
                    ? 'bg-[#34D399] shadow-[0_0_24px_rgba(52,211,153,0.45)]'
                    : mode === 'AUTO'
                      ? 'bg-[#38BDF8] shadow-[0_0_22px_rgba(56,189,248,0.4)]'
                      : 'bg-white'
                }`}
              />
            )}
          </button>

          {/* Outline On/Off toggle */}
          <button
            type="button"
            onClick={() =>
              onUpdateSettings({ poseOutlineEnabled: !settings.poseOutlineEnabled })
            }
            aria-label={settings.poseOutlineEnabled ? 'Hide pose outline' : 'Show pose outline'}
            aria-pressed={settings.poseOutlineEnabled}
            className={`flex h-12 w-12 flex-col items-center justify-center rounded-2xl border transition active:scale-95 ${
              settings.poseOutlineEnabled
                ? 'border-[#38BDF8]/65 bg-[#142038] text-[#38BDF8] shadow-[0_0_16px_rgba(56,189,248,0.2)]'
                : 'border-white/15 bg-[#0E172A]/85 text-slate-400 hover:text-white'
            }`}
          >
            <Scan className="h-5 w-5" strokeWidth={1.75} />
          </button>
        </div>
      </footer>
    </div>
  )
}
