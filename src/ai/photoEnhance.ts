import type { PhotoEditParams, PhotoFilterId } from '../types/aurora'
import { clamp } from '../utils/format'

export interface FilterPreset {
  id: PhotoFilterId
  label: string
  cssFilter: string
  defaults: Partial<PhotoEditParams>
}

export const FILTER_PRESETS: FilterPreset[] = [
  {
    id: 'original',
    label: 'Original',
    cssFilter: 'none',
    defaults: {},
  },
  {
    id: 'aurora',
    label: 'Aurora',
    cssFilter: 'contrast(1.08) saturate(1.14) brightness(1.04) hue-rotate(-6deg)',
    defaults: { brightness: 6, contrast: 12, saturation: 16, warmth: -10 },
  },
  {
    id: 'cinema',
    label: 'Cinema',
    cssFilter: 'contrast(1.18) saturate(0.88) brightness(0.96)',
    defaults: { brightness: -4, contrast: 22, saturation: -14, warmth: -8 },
  },
  {
    id: 'vivid',
    label: 'Vivid',
    cssFilter: 'contrast(1.12) saturate(1.34) brightness(1.03)',
    defaults: { brightness: 4, contrast: 14, saturation: 32, warmth: 6 },
  },
  {
    id: 'golden',
    label: 'Golden',
    cssFilter: 'contrast(1.06) saturate(1.18) sepia(0.22) brightness(1.05)',
    defaults: { brightness: 8, contrast: 10, saturation: 18, warmth: 34 },
  },
  {
    id: 'mono',
    label: 'Mono',
    cssFilter: 'grayscale(1) contrast(1.16) brightness(1.02)',
    defaults: { brightness: 4, contrast: 20, saturation: -100, warmth: 0 },
  },
]

export function buildCssFilter(params: PhotoEditParams): string {
  const b = clamp(1 + params.brightness / 100 * 0.55, 0.35, 1.8)
  const c = clamp(1 + params.contrast / 100 * 0.55, 0.4, 1.9)
  const s = params.filter === 'mono' ? 0 : clamp(1 + params.saturation / 100, 0, 2.2)
  const sepia = params.warmth > 0 ? clamp((params.warmth / 100) * 0.42, 0, 0.42) : 0
  const hue = params.warmth < 0 ? (params.warmth / 100) * 18 : 0
  const parts = [
    `brightness(${b.toFixed(3)})`,
    `contrast(${c.toFixed(3)})`,
    `saturate(${s.toFixed(3)})`,
  ]
  if (sepia > 0.01) parts.push(`sepia(${sepia.toFixed(3)})`)
  if (Math.abs(hue) > 0.5) parts.push(`hue-rotate(${hue.toFixed(1)}deg)`)
  return parts.join(' ')
}

/**
 * Analyzes image luminance histogram & color cast on-device to propose
 * one-tap AI Enhance parameters.
 */
export async function computeAutoEnhanceParams(blob: Blob): Promise<PhotoEditParams> {
  const bitmap = await createImageBitmap(blob)
  const sampleW = 128
  const sampleH = Math.max(1, Math.round((bitmap.height / bitmap.width) * sampleW))
  const canvas = document.createElement('canvas')
  canvas.width = sampleW
  canvas.height = sampleH
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) {
    bitmap.close()
    return {
      brightness: 8,
      contrast: 16,
      saturation: 14,
      warmth: 0,
      sharpness: 25,
      filter: 'aurora',
    }
  }
  ctx.drawImage(bitmap, 0, 0, sampleW, sampleH)
  bitmap.close()

  const { data } = ctx.getImageData(0, 0, sampleW, sampleH)
  let sumL = 0
  let sumSq = 0
  let sumR = 0
  let sumB = 0
  const pixels = sampleW * sampleH

  for (let i = 0; i < pixels; i++) {
    const idx = i * 4
    const r = data[idx]
    const g = data[idx + 1]
    const b = data[idx + 2]
    const l = 0.299 * r + 0.587 * g + 0.114 * b
    sumL += l
    sumSq += l * l
    sumR += r
    sumB += b
  }

  const meanL = sumL / pixels
  const stdL = Math.sqrt(Math.max(0, sumSq / pixels - meanL * meanL))
  const brightness = Math.round(clamp((132 - meanL) * 0.48, -28, 36))
  const contrast = Math.round(clamp((62 - stdL) * 0.58 + 12, 4, 34))
  const rbDiff = (sumR - sumB) / pixels
  const warmth = Math.round(clamp(-rbDiff * 0.22, -18, 18))

  return {
    brightness,
    contrast,
    saturation: 18,
    warmth,
    sharpness: 28,
    filter: 'aurora',
  }
}

/**
 * Renders the edited photo onto an offscreen canvas with subtle sharpening
 * convolution when sharpness > 0, and outputs a high-quality JPEG Blob.
 */
export async function renderEditedPhotoBlob(
  sourceBlob: Blob,
  params: PhotoEditParams,
): Promise<{ blob: Blob; width: number; height: number }> {
  const bitmap = await createImageBitmap(sourceBlob)
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    bitmap.close()
    throw new Error('Could not acquire 2D canvas context')
  }

  ctx.filter = buildCssFilter(params)
  ctx.drawImage(bitmap, 0, 0)
  ctx.filter = 'none'
  bitmap.close()

  // Apply gentle unsharp-style convolution on smaller/medium images when requested
  if (params.sharpness > 5 && canvas.width * canvas.height <= 2500 * 2500) {
    const amount = (params.sharpness / 100) * 0.35
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height)
    const src = imgData.data
    const out = new Uint8ClampedArray(src)
    const w = canvas.width
    const h = canvas.height

    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = (y * w + x) * 4
        for (let c = 0; c < 3; c++) {
          const center = src[i + c]
          const neighbors =
            src[i - 4 + c] +
            src[i + 4 + c] +
            src[i - w * 4 + c] +
            src[i + w * 4 + c]
          const sharp = center + amount * (4 * center - neighbors)
          out[i + c] = sharp < 0 ? 0 : sharp > 255 ? 255 : sharp
        }
      }
    }
    imgData.data.set(out)
    ctx.putImageData(imgData, 0, 0)
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to export edited image'))),
      'image/jpeg',
      0.92,
    )
  })

  return { blob, width: canvas.width, height: canvas.height }
}
