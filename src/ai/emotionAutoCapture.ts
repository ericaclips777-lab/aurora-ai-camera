import type { Category, FaceLandmarker, NormalizedLandmark } from '@mediapipe/tasks-vision'
import type { EmotionAnalysisSnapshot, EmotionMood } from '../types/aurora'
import { clamp, lerp } from '../utils/format'

const MEDIAPIPE_WASM_CDN =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm'
const FACE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'

let faceLandmarkerPromise: Promise<FaceLandmarker | null> | null = null

export async function loadFaceLandmarker(): Promise<FaceLandmarker | null> {
  if (!faceLandmarkerPromise) {
    faceLandmarkerPromise = (async () => {
      try {
        const vision = await import('@mediapipe/tasks-vision')
        const fileset = await vision.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_CDN)
        try {
          return await vision.FaceLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: FACE_MODEL_URL, delegate: 'GPU' },
            runningMode: 'VIDEO',
            numFaces: 1,
            outputFaceBlendshapes: true,
            outputFacialTransformationMatrixes: false,
            minFaceDetectionConfidence: 0.45,
            minFacePresenceConfidence: 0.45,
            minTrackingConfidence: 0.45,
          })
        } catch {
          return await vision.FaceLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: FACE_MODEL_URL, delegate: 'CPU' },
            runningMode: 'VIDEO',
            numFaces: 1,
            outputFaceBlendshapes: true,
            outputFacialTransformationMatrixes: false,
            minFaceDetectionConfidence: 0.45,
            minFacePresenceConfidence: 0.45,
            minTrackingConfidence: 0.45,
          })
        }
      } catch {
        faceLandmarkerPromise = null
        return null
      }
    })()
  }
  return faceLandmarkerPromise
}

function getBlend(categories: Category[] | undefined, name: string): number {
  if (!categories) return 0
  const found = categories.find((c) => c.categoryName === name)
  return found ? found.score : 0
}

/**
 * Derive a compact 16-value normalized geometric face ratio vector for strictly
 * local-only IndexedDB "People" clustering (never leaves the device).
 */
function extractGeometricEmbedding(landmarks: NormalizedLandmark[] | undefined): number[] | null {
  if (!landmarks || landmarks.length < 400) return null
  const leftEye = landmarks[33]
  const rightEye = landmarks[263]
  const noseTip = landmarks[1]
  const chin = landmarks[152]
  const forehead = landmarks[10]
  const mouthL = landmarks[61]
  const mouthR = landmarks[291]
  const cheekL = landmarks[234]
  const cheekR = landmarks[454]

  const dist = (a: NormalizedLandmark, b: NormalizedLandmark) =>
    Math.hypot(a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0))

  const ipd = Math.max(1e-4, dist(leftEye, rightEye))
  const raw = [
    dist(forehead, chin) / ipd,
    dist(cheekL, cheekR) / ipd,
    dist(mouthL, mouthR) / ipd,
    dist(noseTip, chin) / ipd,
    dist(forehead, noseTip) / ipd,
    dist(leftEye, noseTip) / ipd,
    dist(rightEye, noseTip) / ipd,
    dist(leftEye, mouthL) / ipd,
    dist(rightEye, mouthR) / ipd,
    dist(cheekL, noseTip) / ipd,
    dist(cheekR, noseTip) / ipd,
    dist(mouthL, chin) / ipd,
    dist(mouthR, chin) / ipd,
    dist(cheekL, chin) / ipd,
    dist(cheekR, chin) / ipd,
    dist(forehead, cheekL) / ipd,
  ]
  const norm = Math.sqrt(raw.reduce((sum, v) => sum + v * v, 0)) || 1
  return raw.map((v) => v / norm)
}

interface SceneMetrics {
  sceneScore: number
  exposureScore: number
  sharpnessScore: number
  stabilityScore: number
  suggestedExposureEv: number
  suggestedKelvin: number
  suggestedFocus: number
}

export interface AutoCaptureGateConfig {
  sensitivity: number // 0.3..0.9
  cooldownMs: number // default 3000ms
  requiredTicks: number // default 3 consecutive passing ticks
}

/**
 * Real-time Scene Understanding & Emotion Auto-Capture engine.
 * Runs at a throttled cadence (~5-6 fps) using an offscreen canvas so mobile stays smooth.
 */
export class EmotionAutoCaptureEngine {
  private landmarker: FaceLandmarker | null = null
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D | null
  private prevLuma: Float32Array | null = null
  private lastTickMs = 0
  private lastVideoTime = -1
  private lastCaptureMs = 0
  private consecutivePassTicks = 0
  private smoothedEmotion = 0
  private smoothedScene = 0.72
  private smoothedSmile = 0
  private smoothedLaugh = 0
  private smoothedCalm = 0.5
  private loading = false
  public isReady = false
  public loadFailed = false

  private readonly sampleW = 128
  private readonly sampleH = 96

  constructor() {
    this.canvas = document.createElement('canvas')
    this.canvas.width = this.sampleW
    this.canvas.height = this.sampleH
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true })
  }

  async init(): Promise<boolean> {
    if (this.isReady) return true
    if (this.loading) return false
    this.loading = true
    const lm = await loadFaceLandmarker()
    this.loading = false
    if (lm) {
      this.landmarker = lm
      this.isReady = true
      this.loadFailed = false
      return true
    }
    this.loadFailed = true
    return false
  }

  /**
   * Computes exposure/luma balance, center-subject Laplacian sharpness,
   * frame-to-frame motion stability, and AI-suggested white balance Kelvin.
   */
  private analyzeScene(video: HTMLVideoElement): SceneMetrics {
    const ctx = this.ctx
    if (!ctx || video.videoWidth === 0 || video.videoHeight === 0) {
      return {
        sceneScore: 0.7,
        exposureScore: 0.7,
        sharpnessScore: 0.7,
        stabilityScore: 0.8,
        suggestedExposureEv: 0,
        suggestedKelvin: 5400,
        suggestedFocus: 0.45,
      }
    }

    const w = this.sampleW
    const h = this.sampleH
    ctx.drawImage(video, 0, 0, w, h)
    const { data } = ctx.getImageData(0, 0, w, h)

    const luma = new Float32Array(w * h)
    let sumLuma = 0
    let sumR = 0
    let sumB = 0

    for (let i = 0; i < w * h; i++) {
      const idx = i * 4
      const r = data[idx]
      const g = data[idx + 1]
      const b = data[idx + 2]
      const y = 0.299 * r + 0.587 * g + 0.114 * b
      luma[i] = y
      sumLuma += y
      sumR += r
      sumB += b
    }

    const avgLuma = sumLuma / (w * h)
    // Sweet spot around 110–160 / 255
    const exposureError = Math.abs(avgLuma - 134) / 118
    const exposureScore = clamp(1 - exposureError * 1.15, 0.1, 1)
    const suggestedExposureEv = clamp(
      Number((((132 - avgLuma) / 255) * 2.4).toFixed(1)),
      -1.5,
      1.5,
    )

    // Estimate color balance suggestion (warm scene -> lower Kelvin, cool -> higher Kelvin)
    const avgR = sumR / (w * h)
    const avgB = sumB / (w * h)
    const rbRatio = avgR / Math.max(1, avgB)
    const suggestedKelvin = Math.round(clamp(5400 - (rbRatio - 1) * 1400, 3200, 7200) / 100) * 100

    // Center-subject sharpness via Laplacian variance on inner 50% crop
    const x0 = Math.floor(w * 0.25)
    const x1 = Math.floor(w * 0.75)
    const y0 = Math.floor(h * 0.2)
    const y1 = Math.floor(h * 0.8)

    let lapSum = 0
    let lapSqSum = 0
    let count = 0
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = y * w + x
        const lap =
          4 * luma[i] -
          luma[i - 1] -
          luma[i + 1] -
          luma[i - w] -
          luma[i + w]
        lapSum += lap
        lapSqSum += lap * lap
        count++
      }
    }
    const lapMean = count > 0 ? lapSum / count : 0
    const lapVar = count > 0 ? lapSqSum / count - lapMean * lapMean : 0
    const sharpnessScore = clamp(lapVar / 360, 0.15, 1)

    // Motion jitter from previous frame luma diff in center crop
    let stabilityScore = 0.85
    if (this.prevLuma && this.prevLuma.length === luma.length) {
      let diffSum = 0
      let diffCount = 0
      for (let y = y0; y < y1; y += 2) {
        for (let x = x0; x < x1; x += 2) {
          const i = y * w + x
          diffSum += Math.abs(luma[i] - this.prevLuma[i])
          diffCount++
        }
      }
      const meanDiff = diffCount > 0 ? diffSum / diffCount : 0
      stabilityScore = clamp(1 - meanDiff / 26, 0.15, 1)
    }
    this.prevLuma = luma

    const sceneScore = clamp(
      exposureScore * 0.38 + sharpnessScore * 0.34 + stabilityScore * 0.28,
      0,
      1,
    )
    const suggestedFocus = clamp(Number((0.42 + sharpnessScore * 0.26).toFixed(2)), 0.25, 0.85)

    return {
      sceneScore,
      exposureScore,
      sharpnessScore,
      stabilityScore,
      suggestedExposureEv,
      suggestedKelvin,
      suggestedFocus,
    }
  }

  /**
   * Throttled tick (~6 fps = 165ms). Returns null if throttled out so caller can
   * keep displaying the previous snapshot smoothly without extra allocations.
   */
  tick(
    video: HTMLVideoElement,
    nowMs: number,
    config: AutoCaptureGateConfig,
    autoEnabled: boolean,
  ): EmotionAnalysisSnapshot | null {
    if (nowMs - this.lastTickMs < 165) return null
    if (video.readyState < 2 || video.videoWidth === 0) return null
    this.lastTickMs = nowMs

    const scene = this.analyzeScene(video)
    this.smoothedScene = lerp(this.smoothedScene, scene.sceneScore, 0.3)

    let faceDetected = false
    let rawSmile = 0
    let rawLaugh = 0
    let rawCalm = 0.25
    let faceEmbedding: number[] | null = null

    if (this.landmarker && video.currentTime !== this.lastVideoTime) {
      this.lastVideoTime = video.currentTime
      try {
        const result = this.landmarker.detectForVideo(video, nowMs)
        const blendshapes = result.faceBlendshapes?.[0]?.categories
        const landmarks = result.faceLandmarks?.[0]
        if (blendshapes && blendshapes.length > 0) {
          faceDetected = true
          const smileL = getBlend(blendshapes, 'mouthSmileLeft')
          const smileR = getBlend(blendshapes, 'mouthSmileRight')
          const squintL = getBlend(blendshapes, 'eyeSquintLeft')
          const squintR = getBlend(blendshapes, 'eyeSquintRight')
          const jawOpen = getBlend(blendshapes, 'jawOpen')
          const cheekSquint =
            (getBlend(blendshapes, 'cheekSquintLeft') +
              getBlend(blendshapes, 'cheekSquintRight')) *
            0.5
          const frown =
            (getBlend(blendshapes, 'browDownLeft') + getBlend(blendshapes, 'browDownRight')) *
            0.5
          const blink =
            (getBlend(blendshapes, 'eyeBlinkLeft') + getBlend(blendshapes, 'eyeBlinkRight')) *
            0.5

          const avgSmile = (smileL + smileR) * 0.5
          const avgSquint = (squintL + squintR) * 0.5
          const eyeOpenBonus = clamp(1 - blink * 0.85, 0.15, 1)

          // Genuine Duchenne smile boosts when eyes gently squint with smiling mouth
          rawSmile = clamp(
            (avgSmile * 0.72 + avgSquint * 0.18 + cheekSquint * 0.18) * eyeOpenBonus,
            0,
            1,
          )
          // Candid laugh requires both open mouth & strong smile
          rawLaugh = clamp(
            (avgSmile * 0.55 + jawOpen * 0.6 + avgSquint * 0.15) * (avgSmile > 0.25 ? 1 : 0.45),
            0,
            1,
          )
          // Calm/natural expression: balanced eyes open, low frown, relaxed mouth
          rawCalm = clamp((1 - frown * 0.9 - jawOpen * 0.6) * eyeOpenBonus * 0.72, 0, 0.75)

          faceEmbedding = extractGeometricEmbedding(landmarks)
        }
      } catch {
        // Ignore transient inference hiccup
      }
    }

    this.smoothedSmile = lerp(this.smoothedSmile, rawSmile, faceDetected ? 0.42 : 0.15)
    this.smoothedLaugh = lerp(this.smoothedLaugh, rawLaugh, faceDetected ? 0.42 : 0.15)
    this.smoothedCalm = lerp(this.smoothedCalm, rawCalm, faceDetected ? 0.25 : 0.15)

    // Determine dominant mood & primary emotion score
    let mood: EmotionMood = 'Natural'
    let instantEmotion = 0
    if (faceDetected) {
      if (this.smoothedLaugh >= 0.58 && this.smoothedLaugh >= this.smoothedSmile - 0.04) {
        mood = 'Genuine Laugh'
        instantEmotion = this.smoothedLaugh
      } else if (this.smoothedSmile >= 0.34) {
        mood = 'Candid Smile'
        instantEmotion = this.smoothedSmile
      } else {
        mood = 'Calm'
        instantEmotion = this.smoothedCalm * 0.65
      }
    }
    this.smoothedEmotion = lerp(this.smoothedEmotion, instantEmotion, 0.4)

    const combinedScore = clamp(this.smoothedEmotion * this.smoothedScene, 0, 1)
    // Higher sensitivity slider (0.9) lowers the trigger threshold; lower sensitivity (0.3) raises it
    const threshold = clamp(0.68 - (config.sensitivity - 0.3) * 0.72, 0.22, 0.68)
    const cooldownRemainingMs = Math.max(0, config.cooldownMs - (nowMs - this.lastCaptureMs))

    let readyToTrigger = false
    if (autoEnabled && faceDetected && combinedScore >= threshold && cooldownRemainingMs === 0) {
      this.consecutivePassTicks += 1
      if (this.consecutivePassTicks >= config.requiredTicks) {
        readyToTrigger = true
      }
    } else if (!autoEnabled || combinedScore < threshold * 0.88) {
      this.consecutivePassTicks = 0
    }

    return {
      faceDetected,
      emotionScore: this.smoothedEmotion,
      sceneScore: this.smoothedScene,
      combinedScore,
      mood,
      smileScore: this.smoothedSmile,
      laughScore: this.smoothedLaugh,
      calmScore: this.smoothedCalm,
      exposureScore: scene.exposureScore,
      sharpnessScore: scene.sharpnessScore,
      stabilityScore: scene.stabilityScore,
      suggestedExposureEv: scene.suggestedExposureEv,
      suggestedKelvin: scene.suggestedKelvin,
      suggestedFocus: scene.suggestedFocus,
      consecutivePassTicks: this.consecutivePassTicks,
      requiredTicks: config.requiredTicks,
      cooldownRemainingMs,
      readyToTrigger,
      faceEmbedding,
      timestamp: nowMs,
    }
  }

  markCaptured(nowMs: number): void {
    this.lastCaptureMs = nowMs
    this.consecutivePassTicks = 0
  }

  resetGate(): void {
    this.consecutivePassTicks = 0
  }
}
