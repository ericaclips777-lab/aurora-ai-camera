import type { NormalizedPoint, PoseTemplateId } from '../types/aurora'

/**
 * MediaPipe Pose landmark index references used for wireframe drawing & alignment math.
 */
export const POSE_IDX = {
  NOSE: 0,
  LEFT_EAR: 7,
  RIGHT_EAR: 8,
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
  LEFT_KNEE: 25,
  RIGHT_KNEE: 26,
} as const

export type KeyJointName =
  | 'nose'
  | 'leftShoulder'
  | 'rightShoulder'
  | 'leftElbow'
  | 'rightElbow'
  | 'leftWrist'
  | 'rightWrist'
  | 'leftHip'
  | 'rightHip'
  | 'leftKnee'
  | 'rightKnee'

export interface PoseTemplate {
  id: PoseTemplateId
  accessibleName: string // Used only for aria-label, NEVER displayed as visible text under thumbnails
  head: { cx: number; cy: number; rx: number; ry: number; tiltDeg: number }
  joints: Partial<Record<KeyJointName, NormalizedPoint>>
  bones: Array<[KeyJointName, KeyJointName]>
  // Dotted framing/skeletal construction lines for the elegant AI wireframe look
  dottedAxes: Array<[NormalizedPoint, NormalizedPoint]>
  // Clean silhouette curves in normalized [0..1] portrait space
  silhouettePaths: string[]
  // Optional minimal prop hint (e.g., table edge line for table-lean)
  guideLine?: { x1: number; y1: number; x2: number; y2: number }
  // Alignment comparisons (pairs of joints normalized by shoulder width)
  keyAngles: Array<{
    a: KeyJointName
    b: KeyJointName
    c: KeyJointName
    targetDeg: number
    weight: number
  }>
}

/**
 * 5 parametric real-time wireframe pose templates.
 * Zero static photos — purely geometric SVG/Canvas line-art outlines.
 */
export const POSE_TEMPLATES: PoseTemplate[] = [
  {
    id: 'table-lean',
    accessibleName: 'Table lean pose',
    head: { cx: 0.48, cy: 0.27, rx: 0.088, ry: 0.112, tiltDeg: -7 },
    joints: {
      nose: { x: 0.47, y: 0.275 },
      leftShoulder: { x: 0.62, y: 0.43 },
      rightShoulder: { x: 0.35, y: 0.45 },
      leftElbow: { x: 0.7, y: 0.62 },
      rightElbow: { x: 0.29, y: 0.63 },
      leftWrist: { x: 0.56, y: 0.68 },
      rightWrist: { x: 0.44, y: 0.67 },
      leftHip: { x: 0.6, y: 0.76 },
      rightHip: { x: 0.39, y: 0.77 },
    },
    bones: [
      ['rightShoulder', 'leftShoulder'],
      ['rightShoulder', 'rightElbow'],
      ['rightElbow', 'rightWrist'],
      ['leftShoulder', 'leftElbow'],
      ['leftElbow', 'leftWrist'],
      ['rightShoulder', 'rightHip'],
      ['leftShoulder', 'leftHip'],
      ['rightHip', 'leftHip'],
    ],
    dottedAxes: [
      [{ x: 0.48, y: 0.13 }, { x: 0.495, y: 0.8 }],
      [{ x: 0.26, y: 0.44 }, { x: 0.72, y: 0.44 }],
    ],
    silhouettePaths: [
      // Soft neck + torso contour
      'M 0.43 0.37 Q 0.41 0.41 0.34 0.44 Q 0.26 0.48 0.27 0.62 Q 0.29 0.69 0.43 0.68',
      'M 0.53 0.36 Q 0.56 0.40 0.63 0.42 Q 0.73 0.46 0.72 0.61 Q 0.70 0.69 0.56 0.69',
      'M 0.37 0.68 L 0.39 0.79 M 0.61 0.68 L 0.59 0.79',
    ],
    guideLine: { x1: 0.18, y1: 0.7, x2: 0.82, y2: 0.7 },
    keyAngles: [
      { a: 'rightShoulder', b: 'rightElbow', c: 'rightWrist', targetDeg: 82, weight: 1.1 },
      { a: 'leftShoulder', b: 'leftElbow', c: 'leftWrist', targetDeg: 78, weight: 1.1 },
      { a: 'rightElbow', b: 'rightShoulder', c: 'leftShoulder', targetDeg: 105, weight: 0.9 },
      { a: 'leftElbow', b: 'leftShoulder', c: 'rightShoulder', targetDeg: 108, weight: 0.9 },
    ],
  },
  {
    id: 'cross-arm',
    accessibleName: 'Standing cross-arm pose',
    head: { cx: 0.5, cy: 0.23, rx: 0.082, ry: 0.105, tiltDeg: 3 },
    joints: {
      nose: { x: 0.5, y: 0.235 },
      leftShoulder: { x: 0.65, y: 0.38 },
      rightShoulder: { x: 0.35, y: 0.39 },
      leftElbow: { x: 0.68, y: 0.55 },
      rightElbow: { x: 0.32, y: 0.56 },
      leftWrist: { x: 0.38, y: 0.53 },
      rightWrist: { x: 0.61, y: 0.56 },
      leftHip: { x: 0.6, y: 0.68 },
      rightHip: { x: 0.4, y: 0.68 },
      leftKnee: { x: 0.61, y: 0.84 },
      rightKnee: { x: 0.41, y: 0.84 },
    },
    bones: [
      ['rightShoulder', 'leftShoulder'],
      ['rightShoulder', 'rightElbow'],
      ['rightElbow', 'rightWrist'],
      ['leftShoulder', 'leftElbow'],
      ['leftElbow', 'leftWrist'],
      ['rightShoulder', 'rightHip'],
      ['leftShoulder', 'leftHip'],
      ['rightHip', 'leftHip'],
      ['rightHip', 'rightKnee'],
      ['leftHip', 'leftKnee'],
    ],
    dottedAxes: [
      [{ x: 0.5, y: 0.1 }, { x: 0.5, y: 0.85 }],
      [{ x: 0.27, y: 0.385 }, { x: 0.73, y: 0.385 }],
    ],
    silhouettePaths: [
      'M 0.45 0.33 Q 0.43 0.36 0.34 0.38 Q 0.28 0.42 0.29 0.57 Q 0.31 0.61 0.42 0.60',
      'M 0.55 0.33 Q 0.57 0.36 0.66 0.38 Q 0.72 0.42 0.71 0.56 Q 0.69 0.60 0.58 0.59',
      'M 0.38 0.59 L 0.40 0.83 M 0.62 0.59 L 0.60 0.83',
    ],
    keyAngles: [
      { a: 'rightShoulder', b: 'rightElbow', c: 'rightWrist', targetDeg: 85, weight: 1.2 },
      { a: 'leftShoulder', b: 'leftElbow', c: 'leftWrist', targetDeg: 82, weight: 1.2 },
      { a: 'rightElbow', b: 'rightShoulder', c: 'leftShoulder', targetDeg: 98, weight: 0.8 },
      { a: 'leftElbow', b: 'leftShoulder', c: 'rightShoulder', targetDeg: 98, weight: 0.8 },
    ],
  },
  {
    id: 'natural-profile',
    accessibleName: 'Natural three-quarter profile pose',
    head: { cx: 0.52, cy: 0.24, rx: 0.08, ry: 0.104, tiltDeg: 10 },
    joints: {
      nose: { x: 0.46, y: 0.24 },
      leftShoulder: { x: 0.62, y: 0.41 },
      rightShoulder: { x: 0.4, y: 0.39 },
      leftElbow: { x: 0.66, y: 0.59 },
      rightElbow: { x: 0.36, y: 0.56 },
      leftWrist: { x: 0.59, y: 0.71 },
      rightWrist: { x: 0.44, y: 0.68 },
      leftHip: { x: 0.59, y: 0.69 },
      rightHip: { x: 0.43, y: 0.68 },
      leftKnee: { x: 0.58, y: 0.84 },
      rightKnee: { x: 0.44, y: 0.84 },
    },
    bones: [
      ['rightShoulder', 'leftShoulder'],
      ['rightShoulder', 'rightElbow'],
      ['rightElbow', 'rightWrist'],
      ['leftShoulder', 'leftElbow'],
      ['leftElbow', 'leftWrist'],
      ['rightShoulder', 'rightHip'],
      ['leftShoulder', 'leftHip'],
      ['rightHip', 'leftHip'],
      ['rightHip', 'rightKnee'],
      ['leftHip', 'leftKnee'],
    ],
    dottedAxes: [
      [{ x: 0.52, y: 0.11 }, { x: 0.51, y: 0.85 }],
      [{ x: 0.32, y: 0.4 }, { x: 0.7, y: 0.4 }],
    ],
    silhouettePaths: [
      'M 0.47 0.34 Q 0.44 0.37 0.39 0.39 Q 0.33 0.45 0.35 0.58 L 0.42 0.70',
      'M 0.57 0.34 Q 0.59 0.38 0.63 0.41 Q 0.70 0.47 0.68 0.60 L 0.60 0.72',
      'M 0.43 0.71 L 0.44 0.84 M 0.59 0.72 L 0.58 0.84',
    ],
    keyAngles: [
      { a: 'rightShoulder', b: 'rightElbow', c: 'rightWrist', targetDeg: 138, weight: 1.0 },
      { a: 'leftShoulder', b: 'leftElbow', c: 'leftWrist', targetDeg: 142, weight: 1.0 },
      { a: 'rightElbow', b: 'rightShoulder', c: 'leftShoulder', targetDeg: 102, weight: 0.8 },
    ],
  },
  {
    id: 'sitting-candid',
    accessibleName: 'Sitting candid pose',
    head: { cx: 0.49, cy: 0.27, rx: 0.086, ry: 0.108, tiltDeg: -4 },
    joints: {
      nose: { x: 0.49, y: 0.275 },
      leftShoulder: { x: 0.64, y: 0.42 },
      rightShoulder: { x: 0.36, y: 0.43 },
      leftElbow: { x: 0.68, y: 0.59 },
      rightElbow: { x: 0.31, y: 0.59 },
      leftWrist: { x: 0.54, y: 0.64 },
      rightWrist: { x: 0.45, y: 0.65 },
      leftHip: { x: 0.6, y: 0.68 },
      rightHip: { x: 0.4, y: 0.68 },
      leftKnee: { x: 0.72, y: 0.79 },
      rightKnee: { x: 0.32, y: 0.81 },
    },
    bones: [
      ['rightShoulder', 'leftShoulder'],
      ['rightShoulder', 'rightElbow'],
      ['rightElbow', 'rightWrist'],
      ['leftShoulder', 'leftElbow'],
      ['leftElbow', 'leftWrist'],
      ['rightShoulder', 'rightHip'],
      ['leftShoulder', 'leftHip'],
      ['rightHip', 'leftHip'],
      ['rightHip', 'rightKnee'],
      ['leftHip', 'leftKnee'],
    ],
    dottedAxes: [
      [{ x: 0.49, y: 0.13 }, { x: 0.5, y: 0.82 }],
      [{ x: 0.26, y: 0.425 }, { x: 0.73, y: 0.425 }],
    ],
    silhouettePaths: [
      'M 0.44 0.37 Q 0.41 0.40 0.35 0.42 Q 0.27 0.47 0.28 0.61 Q 0.31 0.66 0.44 0.66',
      'M 0.54 0.37 Q 0.57 0.40 0.64 0.42 Q 0.72 0.47 0.71 0.60 Q 0.68 0.66 0.55 0.66',
      'M 0.39 0.68 Q 0.33 0.74 0.31 0.82 M 0.60 0.68 Q 0.68 0.73 0.73 0.80',
    ],
    keyAngles: [
      { a: 'rightShoulder', b: 'rightElbow', c: 'rightWrist', targetDeg: 95, weight: 1.1 },
      { a: 'leftShoulder', b: 'leftElbow', c: 'leftWrist', targetDeg: 92, weight: 1.1 },
      { a: 'rightShoulder', b: 'rightHip', c: 'rightKnee', targetDeg: 112, weight: 0.9 },
      { a: 'leftShoulder', b: 'leftHip', c: 'leftKnee', targetDeg: 118, weight: 0.9 },
    ],
  },
  {
    id: 'creative-lean',
    accessibleName: 'Creative shoulder lean pose',
    head: { cx: 0.46, cy: 0.24, rx: 0.084, ry: 0.106, tiltDeg: -11 },
    joints: {
      nose: { x: 0.47, y: 0.245 },
      leftShoulder: { x: 0.61, y: 0.37 },
      rightShoulder: { x: 0.35, y: 0.42 },
      leftElbow: { x: 0.72, y: 0.51 },
      rightElbow: { x: 0.31, y: 0.6 },
      leftWrist: { x: 0.59, y: 0.61 },
      rightWrist: { x: 0.42, y: 0.69 },
      leftHip: { x: 0.56, y: 0.68 },
      rightHip: { x: 0.38, y: 0.69 },
      leftKnee: { x: 0.54, y: 0.84 },
      rightKnee: { x: 0.36, y: 0.84 },
    },
    bones: [
      ['rightShoulder', 'leftShoulder'],
      ['rightShoulder', 'rightElbow'],
      ['rightElbow', 'rightWrist'],
      ['leftShoulder', 'leftElbow'],
      ['leftElbow', 'leftWrist'],
      ['rightShoulder', 'rightHip'],
      ['leftShoulder', 'leftHip'],
      ['rightHip', 'leftHip'],
      ['rightHip', 'rightKnee'],
      ['leftHip', 'leftKnee'],
    ],
    dottedAxes: [
      [{ x: 0.44, y: 0.11 }, { x: 0.48, y: 0.85 }],
      [{ x: 0.26, y: 0.42 }, { x: 0.72, y: 0.37 }],
    ],
    silhouettePaths: [
      'M 0.41 0.34 Q 0.39 0.38 0.34 0.42 Q 0.27 0.48 0.29 0.62 L 0.41 0.70',
      'M 0.52 0.33 Q 0.56 0.35 0.62 0.37 Q 0.75 0.42 0.73 0.54 L 0.59 0.64',
      'M 0.38 0.70 L 0.36 0.84 M 0.56 0.69 L 0.54 0.84',
    ],
    keyAngles: [
      { a: 'leftShoulder', b: 'leftElbow', c: 'leftWrist', targetDeg: 78, weight: 1.2 },
      { a: 'rightShoulder', b: 'rightElbow', c: 'rightWrist', targetDeg: 132, weight: 1.0 },
      { a: 'leftElbow', b: 'leftShoulder', c: 'rightShoulder', targetDeg: 126, weight: 0.9 },
    ],
  },
]

export function getPoseTemplate(id: PoseTemplateId): PoseTemplate {
  return POSE_TEMPLATES.find((p) => p.id === id) ?? POSE_TEMPLATES[0]
}
