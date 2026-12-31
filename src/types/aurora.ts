export type AppScreen =
  | 'onboarding'
  | 'camera'
  | 'auto-review'
  | 'editor'
  | 'gallery'
  | 'settings'

export type CameraMode = 'PHOTO' | 'VIDEO' | 'AUTO' | 'POSE ALIGN'

export type EmotionMood = 'Candid Smile' | 'Genuine Laugh' | 'Calm' | 'Natural'

export type PhotoQuality = 'high' | 'balanced' | 'compact'
export type VideoQuality = '1080p' | '720p' | '480p'

export type PoseTemplateId =
  | 'table-lean'
  | 'cross-arm'
  | 'natural-profile'
  | 'sitting-candid'
  | 'creative-lean'

export interface NormalizedPoint {
  x: number // 0..1 relative to canvas width
  y: number // 0..1 relative to canvas height
}

export interface MediaItem {
  id: string
  type: 'photo' | 'video'
  blob: Blob
  thumbnailDataUrl?: string
  createdAt: number
  width: number
  height: number
  durationMs?: number
  emotionMood?: EmotionMood
  emotionScore?: number // 0..1
  sceneScore?: number // 0..1
  alignmentScore?: number // 0..100
  poseTemplateId?: PoseTemplateId
  sessionId?: string
  favorite?: boolean
  faceId?: string
  notes?: string
  editedFromId?: string
  synced?: boolean
}

export interface SavedFace {
  id: string
  label: string
  embedding: number[]
  thumbnailDataUrl?: string
  createdAt: number
  photoCount: number
}

export interface CameraAdjustments {
  exposure: number // -2..+2 EV
  focus: number // 0..1 (0 = auto, >0 manual distance)
  whiteBalance: number // 2800..7500 Kelvin
  autoExposure: boolean
  autoFocus: boolean
  autoWhiteBalance: boolean
}

export interface AppSettings {
  photoQuality: PhotoQuality
  videoQuality: VideoQuality
  gridEnabled: boolean
  voiceCuesEnabled: boolean
  soundCuesEnabled: boolean
  hapticsEnabled: boolean
  autoCaptureOnEmotion: boolean
  emotionSensitivity: number // 0.3..0.9
  autoMaxShots: number
  autoCooldownMs: number
  poseOutlineEnabled: boolean
  hasCompletedOnboarding: boolean
}

export interface EmotionAnalysisSnapshot {
  faceDetected: boolean
  emotionScore: number // 0..1
  sceneScore: number // 0..1
  combinedScore: number // 0..1
  mood: EmotionMood
  smileScore: number
  laughScore: number
  calmScore: number
  exposureScore: number
  sharpnessScore: number
  stabilityScore: number
  suggestedExposureEv: number
  suggestedKelvin: number
  suggestedFocus: number
  consecutivePassTicks: number
  requiredTicks: number
  cooldownRemainingMs: number
  readyToTrigger: boolean
  faceEmbedding: number[] | null
  timestamp: number
}

export interface PoseAlignmentSnapshot {
  detected: boolean
  alignmentPercent: number // 0..100
  isLocked: boolean // >= 82%
  templateId: PoseTemplateId
  timestamp: number
}

export interface PhotoEditParams {
  brightness: number // -100..100
  contrast: number // -100..100
  saturation: number // -100..100
  warmth: number // -100..100
  sharpness: number // 0..100
  filter: PhotoFilterId
}

export type PhotoFilterId =
  | 'original'
  | 'aurora'
  | 'cinema'
  | 'vivid'
  | 'mono'
  | 'golden'

export interface CloudUser {
  uid: string
  displayName: string | null
  email: string | null
  photoURL: string | null
}

export const DEFAULT_SETTINGS: AppSettings = {
  photoQuality: 'high',
  videoQuality: '1080p',
  gridEnabled: true,
  voiceCuesEnabled: false,
  soundCuesEnabled: true,
  hapticsEnabled: true,
  autoCaptureOnEmotion: true,
  emotionSensitivity: 0.58,
  autoMaxShots: 30,
  autoCooldownMs: 3000,
  poseOutlineEnabled: true,
  hasCompletedOnboarding: false,
}

export const DEFAULT_ADJUSTMENTS: CameraAdjustments = {
  exposure: 0,
  focus: 0,
  whiteBalance: 5400,
  autoExposure: true,
  autoFocus: true,
  autoWhiteBalance: true,
}

export const DEFAULT_EDIT_PARAMS: PhotoEditParams = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  warmth: 0,
  sharpness: 0,
  filter: 'original',
}
