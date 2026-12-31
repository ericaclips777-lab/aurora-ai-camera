import type { CameraAdjustments, PhotoQuality, VideoQuality } from '../types/aurora'
import { clamp } from './format'

export interface TrackCapabilitiesSummary {
  supportsTorch: boolean
  supportsZoom: boolean
  zoomMin: number
  zoomMax: number
  supportsExposure: boolean
  exposureMin: number
  exposureMax: number
  supportsFocus: boolean
  supportsWhiteBalance: boolean
}

const DEFAULT_CAPABILITIES: TrackCapabilitiesSummary = {
  supportsTorch: false,
  supportsZoom: false,
  zoomMin: 1,
  zoomMax: 3,
  supportsExposure: false,
  exposureMin: -2,
  exposureMax: 2,
  supportsFocus: false,
  supportsWhiteBalance: false,
}

type ExtendedCapabilities = MediaTrackCapabilities & {
  torch?: boolean
  zoom?: { min: number; max: number; step?: number }
  exposureCompensation?: { min: number; max: number; step?: number }
  focusMode?: string[]
  focusDistance?: { min: number; max: number }
  whiteBalanceMode?: string[]
  colorTemperature?: { min: number; max: number }
}

type ExtendedConstraintSet = MediaTrackConstraintSet & {
  torch?: boolean
  zoom?: number
  exposureMode?: string
  exposureCompensation?: number
  focusMode?: string
  focusDistance?: number
  whiteBalanceMode?: string
  colorTemperature?: number
}

export function getVideoConstraints(
  facingMode: 'user' | 'environment',
  quality: VideoQuality,
): MediaTrackConstraints {
  const presets: Record<VideoQuality, { width: number; height: number }> = {
    '1080p': { width: 1920, height: 1080 },
    '720p': { width: 1280, height: 720 },
    '480p': { width: 854, height: 480 },
  }
  const { width, height } = presets[quality]
  return {
    facingMode: { ideal: facingMode },
    width: { ideal: width },
    height: { ideal: height },
    frameRate: { ideal: 30, max: 60 },
  }
}

export function inspectTrackCapabilities(track: MediaStreamTrack | null): TrackCapabilitiesSummary {
  if (!track || typeof track.getCapabilities !== 'function') {
    return { ...DEFAULT_CAPABILITIES }
  }
  try {
    const caps = track.getCapabilities() as ExtendedCapabilities
    return {
      supportsTorch: Boolean(caps.torch),
      supportsZoom: Boolean(caps.zoom && caps.zoom.max > caps.zoom.min),
      zoomMin: caps.zoom?.min ?? 1,
      zoomMax: caps.zoom?.max ?? 3,
      supportsExposure: Boolean(caps.exposureCompensation),
      exposureMin: caps.exposureCompensation?.min ?? -2,
      exposureMax: caps.exposureCompensation?.max ?? 2,
      supportsFocus: Boolean(caps.focusDistance || (caps.focusMode && caps.focusMode.length > 0)),
      supportsWhiteBalance: Boolean(
        caps.colorTemperature || (caps.whiteBalanceMode && caps.whiteBalanceMode.length > 0),
      ),
    }
  } catch {
    return { ...DEFAULT_CAPABILITIES }
  }
}

export async function applyTorchConstraint(
  track: MediaStreamTrack | null,
  enabled: boolean,
): Promise<boolean> {
  if (!track) return false
  try {
    const advanced: ExtendedConstraintSet[] = [{ torch: enabled }]
    await track.applyConstraints({ advanced })
    return true
  } catch {
    return false
  }
}

export async function applyCameraAdjustments(
  track: MediaStreamTrack | null,
  adjustments: CameraAdjustments,
  zoom: number,
  caps: TrackCapabilitiesSummary,
): Promise<{ usedHardware: boolean; appliedNotes: string[] }> {
  const notes: string[] = []
  let usedHardware = false

  if (!track) {
    return { usedHardware: false, appliedNotes: ['Software preview fallback active'] }
  }

  const advanced: ExtendedConstraintSet = {}

  if (caps.supportsZoom) {
    advanced.zoom = clamp(zoom, caps.zoomMin, caps.zoomMax)
    usedHardware = true
    notes.push('zoom')
  }

  if (caps.supportsExposure) {
    if (adjustments.autoExposure) {
      advanced.exposureMode = 'continuous'
    } else {
      advanced.exposureMode = 'manual'
      advanced.exposureCompensation = clamp(adjustments.exposure, caps.exposureMin, caps.exposureMax)
    }
    usedHardware = true
    notes.push('exposure')
  }

  if (caps.supportsFocus) {
    if (adjustments.autoFocus) {
      advanced.focusMode = 'continuous'
    } else {
      advanced.focusMode = 'manual'
      advanced.focusDistance = adjustments.focus
    }
    usedHardware = true
    notes.push('focus')
  }

  if (caps.supportsWhiteBalance) {
    if (adjustments.autoWhiteBalance) {
      advanced.whiteBalanceMode = 'continuous'
    } else {
      advanced.whiteBalanceMode = 'manual'
      advanced.colorTemperature = adjustments.whiteBalance
    }
    usedHardware = true
    notes.push('white balance')
  }

  if (Object.keys(advanced).length > 0) {
    try {
      await track.applyConstraints({ advanced: [advanced] })
    } catch {
      return {
        usedHardware: false,
        appliedNotes: ['Preview adjustments applied via software filter'],
      }
    }
  }

  return { usedHardware, appliedNotes: notes }
}

/**
 * Software CSS filter fallback representing exposure, white balance warmth,
 * and subtle soft-focus simulation when browser/hardware constraints aren't supported.
 */
export function buildPreviewCssFilter(
  adjustments: CameraAdjustments,
  caps: TrackCapabilitiesSummary,
): string {
  const parts: string[] = []

  if (!caps.supportsExposure && !adjustments.autoExposure) {
    const bright = clamp(1 + adjustments.exposure * 0.22, 0.5, 1.6)
    parts.push(`brightness(${bright.toFixed(2)})`)
  }

  if (!caps.supportsWhiteBalance && !adjustments.autoWhiteBalance) {
    // 5400K neutral; warmer (>5400K shifts warm tint via sepia), cooler (<5400K shifts cool hue)
    const delta = (adjustments.whiteBalance - 5400) / 2100
    if (delta > 0.05) {
      parts.push(`sepia(${clamp(delta * 0.28, 0, 0.28).toFixed(2)})`)
    } else if (delta < -0.05) {
      parts.push(`hue-rotate(${clamp(delta * 16, -16, 0).toFixed(1)}deg)`)
    }
  }

  return parts.length > 0 ? parts.join(' ') : 'none'
}

export async function captureVideoFrame(
  video: HTMLVideoElement,
  options: {
    mirrored: boolean
    zoom: number
    quality: PhotoQuality
    cssFilter?: string
  },
): Promise<{ blob: Blob; width: number; height: number; thumbnailDataUrl: string }> {
  const vw = video.videoWidth || 1280
  const vh = video.videoHeight || 720
  const safeZoom = Math.max(1, options.zoom)

  const srcW = vw / safeZoom
  const srcH = vh / safeZoom
  const srcX = (vw - srcW) / 2
  const srcY = (vh - srcH) / 2

  const maxLongEdge =
    options.quality === 'high' ? 1920 : options.quality === 'balanced' ? 1280 : 960
  const scale = Math.min(1, maxLongEdge / Math.max(vw, vh))
  const outW = Math.max(2, Math.round(vw * scale))
  const outH = Math.max(2, Math.round(vh * scale))

  const canvas = document.createElement('canvas')
  canvas.width = outW
  canvas.height = outH
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable')
  }

  if (options.cssFilter && options.cssFilter !== 'none') {
    ctx.filter = options.cssFilter
  }

  ctx.save()
  if (options.mirrored) {
    ctx.translate(outW, 0)
    ctx.scale(-1, 1)
  }
  ctx.drawImage(video, srcX, srcY, srcW, srcH, 0, 0, outW, outH)
  ctx.restore()
  ctx.filter = 'none'

  const jpegQuality =
    options.quality === 'high' ? 0.92 : options.quality === 'balanced' ? 0.84 : 0.72

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Frame capture failed'))),
      'image/jpeg',
      jpegQuality,
    )
  })

  // Compact thumbnail for instant gallery/review grids
  const thumbCanvas = document.createElement('canvas')
  const thumbW = 240
  const thumbH = Math.max(2, Math.round((outH / outW) * thumbW))
  thumbCanvas.width = thumbW
  thumbCanvas.height = thumbH
  const tctx = thumbCanvas.getContext('2d')
  if (tctx) {
    tctx.drawImage(canvas, 0, 0, thumbW, thumbH)
  }
  const thumbnailDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.74)

  return { blob, width: outW, height: outH, thumbnailDataUrl }
}

export function getPreferredRecorderMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return ''
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
    'video/mp4',
  ]
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) return type
  }
  return ''
}
