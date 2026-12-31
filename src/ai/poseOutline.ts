import type { NormalizedLandmark, PoseLandmarker } from '@mediapipe/tasks-vision'
import {
  POSE_IDX,
  getPoseTemplate,
  type KeyJointName,
  type PoseTemplate,
} from './poseTemplates'
import type { PoseAlignmentSnapshot, PoseTemplateId } from '../types/aurora'
import { clamp, lerp } from '../utils/format'

const MEDIAPIPE_WASM_CDN =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm'
const POSE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'

const JOINT_TO_INDEX: Record<KeyJointName, number> = {
  nose: POSE_IDX.NOSE,
  leftShoulder: POSE_IDX.LEFT_SHOULDER,
  rightShoulder: POSE_IDX.RIGHT_SHOULDER,
  leftElbow: POSE_IDX.LEFT_ELBOW,
  rightElbow: POSE_IDX.RIGHT_ELBOW,
  leftWrist: POSE_IDX.LEFT_WRIST,
  rightWrist: POSE_IDX.RIGHT_WRIST,
  leftHip: POSE_IDX.LEFT_HIP,
  rightHip: POSE_IDX.RIGHT_HIP,
  leftKnee: POSE_IDX.LEFT_KNEE,
  rightKnee: POSE_IDX.RIGHT_KNEE,
}

let poseLandmarkerPromise: Promise<PoseLandmarker | null> | null = null

export async function loadPoseLandmarker(): Promise<PoseLandmarker | null> {
  if (!poseLandmarkerPromise) {
    poseLandmarkerPromise = (async () => {
      try {
        const vision = await import('@mediapipe/tasks-vision')
        const fileset = await vision.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_CDN)
        try {
          return await vision.PoseLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: POSE_MODEL_URL, delegate: 'GPU' },
            runningMode: 'VIDEO',
            numPoses: 1,
            minPoseDetectionConfidence: 0.45,
            minPosePresenceConfidence: 0.45,
            minTrackingConfidence: 0.45,
          })
        } catch {
          return await vision.PoseLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: POSE_MODEL_URL, delegate: 'CPU' },
            runningMode: 'VIDEO',
            numPoses: 1,
            minPoseDetectionConfidence: 0.45,
            minPosePresenceConfidence: 0.45,
            minTrackingConfidence: 0.45,
          })
        }
      } catch {
        poseLandmarkerPromise = null
        return null
      }
    })()
  }
  return poseLandmarkerPromise
}

function jointAngleDeg(
  a: { x: number; y: number },
  b: { x: number; y: number },
  c: { x: number; y: number },
): number {
  const v1x = a.x - b.x
  const v1y = a.y - b.y
  const v2x = c.x - b.x
  const v2y = c.y - b.y
  const mag1 = Math.hypot(v1x, v1y)
  const mag2 = Math.hypot(v2x, v2y)
  if (mag1 < 1e-4 || mag2 < 1e-4) return 0
  const cos = clamp((v1x * v2x + v1y * v2y) / (mag1 * mag2), -1, 1)
  return (Math.acos(cos) * 180) / Math.PI
}

function blendAccentColor(alignmentPercent: number): {
  stroke: string
  glow: string
  dot: string
} {
  // Smoothly interpolate from Aurora Cyan (#38BDF8) to Soft Green (#34D399) as alignment approaches 90%+
  const t = clamp((alignmentPercent - 55) / 35, 0, 1)
  const r = Math.round(lerp(56, 52, t))
  const g = Math.round(lerp(189, 211, t))
  const b = Math.round(lerp(248, 153, t))
  return {
    stroke: `rgba(${r}, ${g}, ${b}, ${0.72 + t * 0.24})`,
    glow: `rgba(${r}, ${g}, ${b}, ${0.32 + t * 0.28})`,
    dot: `rgb(${r}, ${g}, ${b})`,
  }
}

/**
 * Compute real-time pose alignment percentage (0–100%) comparing detected MediaPipe
 * landmarks to the selected wireframe template. Combines joint angle similarity
 * with gentle frame-centering feedback.
 */
export function computePoseAlignment(
  landmarks: NormalizedLandmark[] | null,
  template: PoseTemplate,
  mirrored: boolean,
): number {
  if (!landmarks || landmarks.length < 25) return 0

  const getPt = (name: KeyJointName) => {
    const lm = landmarks[JOINT_TO_INDEX[name]]
    if (!lm || (lm.visibility !== undefined && lm.visibility < 0.35)) return null
    return { x: mirrored ? 1 - lm.x : lm.x, y: lm.y }
  }

  let angleWeightedSum = 0
  let totalWeight = 0

  for (const rule of template.keyAngles) {
    const pa = getPt(rule.a)
    const pb = getPt(rule.b)
    const pc = getPt(rule.c)
    if (!pa || !pb || !pc) continue
    const measured = jointAngleDeg(pa, pb, pc)
    const diff = Math.abs(measured - rule.targetDeg)
    const score = clamp(1 - diff / 85, 0, 1)
    angleWeightedSum += score * rule.weight
    totalWeight += rule.weight
  }

  const angleScore = totalWeight > 0 ? angleWeightedSum / totalWeight : 0.45

  // Position similarity for nose + shoulders inside the guide frame
  let posSum = 0
  let posCount = 0
  const checkPairs: KeyJointName[] = ['nose', 'leftShoulder', 'rightShoulder']
  for (const name of checkPairs) {
    const pt = getPt(name)
    const target = template.joints[name]
    if (!pt || !target) continue
    const dist = Math.hypot(pt.x - target.x, pt.y - target.y)
    posSum += clamp(1 - dist / 0.36, 0, 1)
    posCount += 1
  }
  const posScore = posCount > 0 ? posSum / posCount : 0.4

  const combined = angleScore * 0.62 + posScore * 0.38
  return Math.round(clamp(combined * 100, 0, 100))
}

function parseSvgCurveCommands(
  d: string,
  sx: number,
  sy: number,
  ox: number,
  oy: number,
  ctx: CanvasRenderingContext2D,
) {
  const tokens = d.trim().split(/\s+/)
  let i = 0
  ctx.beginPath()
  while (i < tokens.length) {
    const cmd = tokens[i]
    if (cmd === 'M') {
      const x = ox + parseFloat(tokens[i + 1]) * sx
      const y = oy + parseFloat(tokens[i + 2]) * sy
      ctx.moveTo(x, y)
      i += 3
    } else if (cmd === 'L') {
      const x = ox + parseFloat(tokens[i + 1]) * sx
      const y = oy + parseFloat(tokens[i + 2]) * sy
      ctx.lineTo(x, y)
      i += 3
    } else if (cmd === 'Q') {
      const cx = ox + parseFloat(tokens[i + 1]) * sx
      const cy = oy + parseFloat(tokens[i + 2]) * sy
      const x = ox + parseFloat(tokens[i + 3]) * sx
      const y = oy + parseFloat(tokens[i + 4]) * sy
      ctx.quadraticCurveTo(cx, cy, x, y)
      i += 5
    } else {
      i += 1
    }
  }
  ctx.stroke()
}

export interface DrawPoseOverlayOptions {
  ctx: CanvasRenderingContext2D
  width: number
  height: number
  templateId: PoseTemplateId
  showOutline: boolean
  detectedLandmarks: NormalizedLandmark[] | null
  alignmentPercent: number
  mirrored: boolean
  pulsePhase: number
}

/**
 * Renders the clean, glowing cyan→green body-outline wireframe directly over the
 * live camera feed. Strictly NO floating callout boxes or body text labels.
 */
export function drawPoseWireframeOverlay({
  ctx,
  width,
  height,
  templateId,
  showOutline,
  detectedLandmarks,
  alignmentPercent,
  mirrored,
  pulsePhase,
}: DrawPoseOverlayOptions): void {
  ctx.clearRect(0, 0, width, height)
  if (!showOutline) return

  const template = getPoseTemplate(templateId)
  const accent = blendAccentColor(alignmentPercent)
  const isLocked = alignmentPercent >= 82

  // Fit template cleanly inside the central safe framing box (between top bar & bottom dock)
  const boxTop = height * 0.12
  const boxHeight = height * 0.56
  const boxWidth = Math.min(width * 0.88, boxHeight * 0.78)
  const ox = (width - boxWidth) / 2
  const oy = boxTop

  ctx.save()

  // Subtle corner framing brackets in Layer 2
  const bracketLen = Math.min(26, boxWidth * 0.09)
  ctx.strokeStyle = isLocked ? 'rgba(52, 211, 153, 0.58)' : 'rgba(56, 189, 248, 0.36)'
  ctx.lineWidth = 1.6
  ctx.lineCap = 'round'
  const corners = [
    [ox, oy, 1, 1],
    [ox + boxWidth, oy, -1, 1],
    [ox, oy + boxHeight, 1, -1],
    [ox + boxWidth, oy + boxHeight, -1, -1],
  ]
  for (const [cx, cy, dx, dy] of corners) {
    ctx.beginPath()
    ctx.moveTo(cx + dx * bracketLen, cy)
    ctx.lineTo(cx, cy)
    ctx.lineTo(cx, cy + dy * bracketLen)
    ctx.stroke()
  }

  // Dotted skeletal construction axes
  ctx.save()
  ctx.setLineDash([4, 6])
  ctx.strokeStyle = isLocked ? 'rgba(52, 211, 153, 0.38)' : 'rgba(56, 189, 248, 0.28)'
  ctx.lineWidth = 1.1
  for (const [p1, p2] of template.dottedAxes) {
    ctx.beginPath()
    ctx.moveTo(ox + p1.x * boxWidth, oy + p1.y * boxHeight)
    ctx.lineTo(ox + p2.x * boxWidth, oy + p2.y * boxHeight)
    ctx.stroke()
  }
  ctx.restore()

  // Glowing wireframe template silhouette
  const breath = 0.88 + Math.sin(pulsePhase) * 0.12
  ctx.save()
  ctx.shadowColor = accent.glow
  ctx.shadowBlur = isLocked ? 18 : 12
  ctx.strokeStyle = accent.stroke
  ctx.globalAlpha = isLocked ? 0.96 : 0.78 * breath
  ctx.lineWidth = isLocked ? 2.4 : 1.9
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  // Optional table edge line for table-lean template
  if (template.guideLine) {
    ctx.save()
    ctx.setLineDash([7, 5])
    ctx.lineWidth = 1.4
    ctx.globalAlpha = 0.55
    ctx.beginPath()
    ctx.moveTo(ox + template.guideLine.x1 * boxWidth, oy + template.guideLine.y1 * boxHeight)
    ctx.lineTo(ox + template.guideLine.x2 * boxWidth, oy + template.guideLine.y2 * boxHeight)
    ctx.stroke()
    ctx.restore()
  }

  // Head oval
  ctx.save()
  ctx.translate(ox + template.head.cx * boxWidth, oy + template.head.cy * boxHeight)
  ctx.rotate((template.head.tiltDeg * Math.PI) / 180)
  ctx.beginPath()
  ctx.ellipse(0, 0, template.head.rx * boxWidth, template.head.ry * boxHeight, 0, 0, Math.PI * 2)
  ctx.stroke()
  ctx.restore()

  // Outer silhouette body contour curves
  for (const pathD of template.silhouettePaths) {
    parseSvgCurveCommands(pathD, boxWidth, boxHeight, ox, oy, ctx)
  }

  // Internal skeletal dashed wireframe
  ctx.save()
  ctx.setLineDash([3, 5])
  ctx.lineWidth = 1.25
  ctx.globalAlpha = isLocked ? 0.7 : 0.45
  for (const [a, b] of template.bones) {
    const ja = template.joints[a]
    const jb = template.joints[b]
    if (!ja || !jb) continue
    ctx.beginPath()
    ctx.moveTo(ox + ja.x * boxWidth, oy + ja.y * boxHeight)
    ctx.lineTo(ox + jb.x * boxWidth, oy + jb.y * boxHeight)
    ctx.stroke()
  }
  ctx.restore()

  // Joint guide dots on template
  for (const pt of Object.values(template.joints)) {
    if (!pt) continue
    ctx.beginPath()
    ctx.arc(ox + pt.x * boxWidth, oy + pt.y * boxHeight, isLocked ? 3.5 : 2.8, 0, Math.PI * 2)
    ctx.fillStyle = accent.dot
    ctx.fill()
  }
  ctx.restore()

  // Live detected user skeleton overlay (subtle, glowing cyan→green tracking dots & thin connectors)
  if (detectedLandmarks && detectedLandmarks.length >= 25) {
    ctx.save()
    ctx.strokeStyle = isLocked ? 'rgba(52, 211, 153, 0.92)' : 'rgba(125, 211, 252, 0.78)'
    ctx.shadowColor = isLocked ? 'rgba(52, 211, 153, 0.55)' : 'rgba(56, 189, 248, 0.4)'
    ctx.shadowBlur = 10
    ctx.lineWidth = 1.8
    ctx.lineCap = 'round'

    const toScreen = (lm: NormalizedLandmark) => ({
      x: (mirrored ? 1 - lm.x : lm.x) * width,
      y: lm.y * height,
    })

    for (const [a, b] of template.bones) {
      const lmA = detectedLandmarks[JOINT_TO_INDEX[a]]
      const lmB = detectedLandmarks[JOINT_TO_INDEX[b]]
      if (!lmA || !lmB) continue
      if ((lmA.visibility ?? 1) < 0.35 || (lmB.visibility ?? 1) < 0.35) continue
      const pA = toScreen(lmA)
      const pB = toScreen(lmB)
      ctx.beginPath()
      ctx.moveTo(pA.x, pA.y)
      ctx.lineTo(pB.x, pB.y)
      ctx.stroke()
    }

    for (const name of Object.keys(template.joints) as KeyJointName[]) {
      const lm = detectedLandmarks[JOINT_TO_INDEX[name]]
      if (!lm || (lm.visibility ?? 1) < 0.38) continue
      const p = toScreen(lm)
      ctx.beginPath()
      ctx.arc(p.x, p.y, 4.2, 0, Math.PI * 2)
      ctx.fillStyle = isLocked ? '#34D399' : '#38BDF8'
      ctx.fill()
      ctx.beginPath()
      ctx.arc(p.x, p.y, 7.2, 0, Math.PI * 2)
      ctx.strokeStyle = isLocked ? 'rgba(52,211,153,0.42)' : 'rgba(56,189,248,0.34)'
      ctx.lineWidth = 1.2
      ctx.stroke()
    }
    ctx.restore()
  }

  ctx.restore()
}

export class PoseAlignmentEngine {
  private landmarker: PoseLandmarker | null = null
  private lastVideoTime = -1
  private smoothedAlignment = 0
  private lastLandmarks: NormalizedLandmark[] | null = null
  private loading = false
  public isReady = false
  public loadFailed = false

  async init(): Promise<boolean> {
    if (this.isReady) return true
    if (this.loading) return false
    this.loading = true
    const lm = await loadPoseLandmarker()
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

  analyze(
    video: HTMLVideoElement,
    templateId: PoseTemplateId,
    mirrored: boolean,
    nowMs: number,
  ): { landmarks: NormalizedLandmark[] | null; snapshot: PoseAlignmentSnapshot } {
    if (
      this.landmarker &&
      video.readyState >= 2 &&
      video.videoWidth > 0 &&
      video.currentTime !== this.lastVideoTime
    ) {
      this.lastVideoTime = video.currentTime
      try {
        const result = this.landmarker.detectForVideo(video, nowMs)
        const lm = result.landmarks?.[0] ?? null
        this.lastLandmarks = lm
        const raw = computePoseAlignment(lm, getPoseTemplate(templateId), mirrored)
        this.smoothedAlignment = Math.round(lerp(this.smoothedAlignment, raw, lm ? 0.28 : 0.14))
      } catch {
        // Keep last valid snapshot if MediaPipe skips a frame
      }
    }

    return {
      landmarks: this.lastLandmarks,
      snapshot: {
        detected: Boolean(this.lastLandmarks && this.lastLandmarks.length >= 25),
        alignmentPercent: this.smoothedAlignment,
        isLocked: this.smoothedAlignment >= 82,
        templateId,
        timestamp: nowMs,
      },
    }
  }

  reset(): void {
    this.smoothedAlignment = 0
    this.lastLandmarks = null
    this.lastVideoTime = -1
  }
}
