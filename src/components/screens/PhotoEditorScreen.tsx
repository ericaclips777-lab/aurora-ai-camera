import { useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  Check,
  Download,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react'
import {
  FILTER_PRESETS,
  buildCssFilter,
  computeAutoEnhanceParams,
  renderEditedPhotoBlob,
} from '../../ai/photoEnhance'
import {
  DEFAULT_EDIT_PARAMS,
  type MediaItem,
  type PhotoEditParams,
} from '../../types/aurora'
import { createId, downloadBlob } from '../../utils/format'

interface PhotoEditorScreenProps {
  item: MediaItem
  onBack: () => void
  onSaveCopy: (editedItem: MediaItem) => Promise<void>
  onDelete: (id: string) => Promise<void>
}

export function PhotoEditorScreen({
  item,
  onBack,
  onSaveCopy,
  onDelete,
}: PhotoEditorScreenProps) {
  const [params, setParams] = useState<PhotoEditParams>({ ...DEFAULT_EDIT_PARAMS })
  const [splitPercent, setSplitPercent] = useState(50)
  const [showSplit, setShowSplit] = useState(true)
  const [busy, setBusy] = useState(false)
  const [savedToast, setSavedToast] = useState(false)
  const [errorToast, setErrorToast] = useState('')
  const [activeSlider, setActiveSlider] = useState<
    'brightness' | 'contrast' | 'saturation' | 'warmth' | 'sharpness'
  >('brightness')

  const imageUrl = useMemo(() => URL.createObjectURL(item.blob), [item.blob])
  useEffect(() => {
    return () => URL.revokeObjectURL(imageUrl)
  }, [imageUrl])

  const cssFilter = useMemo(() => buildCssFilter(params), [params])

  const showError = (message: string) => {
    setErrorToast(message)
    window.setTimeout(() => setErrorToast(''), 2800)
  }

  const handleAutoEnhance = async () => {
    setBusy(true)
    try {
      const enhanced = await computeAutoEnhanceParams(item.blob)
      setParams(enhanced)
      setShowSplit(true)
    } catch {
      showError('Could not analyze this image for enhancement.')
    } finally {
      setBusy(false)
    }
  }

  const handleSave = async (downloadToo = false) => {
    setBusy(true)
    try {
      const rendered = await renderEditedPhotoBlob(item.blob, params)
      // Create compact thumbnail
      const bitmap = await createImageBitmap(rendered.blob)
      const thumbCanvas = document.createElement('canvas')
      const thumbW = 240
      const thumbH = Math.max(2, Math.round((bitmap.height / bitmap.width) * thumbW))
      thumbCanvas.width = thumbW
      thumbCanvas.height = thumbH
      const tctx = thumbCanvas.getContext('2d')
      tctx?.drawImage(bitmap, 0, 0, thumbW, thumbH)
      bitmap.close()

      const edited: MediaItem = {
        ...item,
        id: createId('photo'),
        blob: rendered.blob,
        width: rendered.width,
        height: rendered.height,
        thumbnailDataUrl: thumbCanvas.toDataURL('image/jpeg', 0.74),
        createdAt: Date.now(),
        editedFromId: item.id,
      }
      await onSaveCopy(edited)
      if (downloadToo) {
        downloadBlob(rendered.blob, `aurora-edited-${edited.id}.jpg`)
      }
      setSavedToast(true)
      window.setTimeout(() => setSavedToast(false), 2000)
    } catch {
      showError('Could not save edited image.')
    } finally {
      setBusy(false)
    }
  }

  const sliderMeta: Record<
    typeof activeSlider,
    { label: string; min: number; max: number; value: number }
  > = {
    brightness: { label: 'Brightness', min: -100, max: 100, value: params.brightness },
    contrast: { label: 'Contrast', min: -100, max: 100, value: params.contrast },
    saturation: { label: 'Color', min: -100, max: 100, value: params.saturation },
    warmth: { label: 'Warmth', min: -100, max: 100, value: params.warmth },
    sharpness: { label: 'Sharpness', min: 0, max: 100, value: params.sharpness },
  }

  const activeMeta = sliderMeta[activeSlider]

  return (
    <div className="flex h-[100dvh] w-full flex-col overflow-hidden bg-[#070D1A] text-white">
      {/* Header */}
      <header className="flex shrink-0 items-center justify-between border-b border-white/8 bg-[#0E172A]/90 px-4 pt-safe pb-3 backdrop-blur-md">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back"
          className="flex h-9 w-9 items-center justify-center rounded-full bg-[#142038] text-white transition hover:text-[#38BDF8]"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowSplit((s) => !s)}
            className={`rounded-full px-3 py-1.5 text-[11px] font-medium transition ${
              showSplit
                ? 'bg-[#142038] text-[#38BDF8] ring-1 ring-[#38BDF8]/40'
                : 'bg-[#142038]/60 text-slate-300'
            }`}
          >
            {showSplit ? 'Split Compare' : 'Full View'}
          </button>
          <button
            type="button"
            onClick={() => setParams({ ...DEFAULT_EDIT_PARAMS })}
            aria-label="Reset edits"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[#142038] text-slate-300 transition hover:text-white"
          >
            <RotateCcw className="h-4 w-4" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={() => void onDelete(item.id)}
            aria-label="Delete photo"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[#142038] text-rose-300 transition hover:bg-rose-500/20"
          >
            <Trash2 className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>
      </header>

      {/* Canvas Preview with Before / After Split */}
      <main className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-[#040812] p-4">
        <div className="relative max-h-full max-w-full overflow-hidden rounded-2xl border border-white/10 shadow-2xl">
          {/* After (edited) */}
          <img
            src={imageUrl}
            alt="Edited preview"
            style={{ filter: cssFilter }}
            className="block max-h-[52dvh] max-w-full w-auto h-auto select-none"
          />

          {/* Before (original clipped) */}
          {showSplit && (
            <>
              <div
                className="pointer-events-none absolute inset-0 overflow-hidden"
                style={{ clipPath: `inset(0 ${100 - splitPercent}% 0 0)` }}
              >
                <img
                  src={imageUrl}
                  alt="Original preview"
                  className="block h-full w-full object-fill select-none"
                />
              </div>

              {/* Split divider line */}
              <div
                className="pointer-events-none absolute inset-y-0 w-[2px] bg-[#38BDF8] shadow-[0_0_12px_rgba(56,189,248,0.8)]"
                style={{ left: `${splitPercent}%` }}
              >
                <span className="absolute left-1/2 top-1/2 flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-[#38BDF8] bg-[#070D1A]/90 text-[10px] font-bold text-[#38BDF8]">
                  ⇆
                </span>
              </div>

              {/* Interactive range overlay for dragging split */}
              <input
                type="range"
                min={5}
                max={95}
                value={splitPercent}
                onChange={(e) => setSplitPercent(parseInt(e.target.value, 10))}
                aria-label="Before and after split comparison"
                className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
              />
            </>
          )}

          {savedToast && (
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-[#34D399] px-3.5 py-1 text-xs font-semibold text-[#070D1A] shadow-lg">
              <span className="inline-flex items-center gap-1">
                <Check className="h-3.5 w-3.5" strokeWidth={2.5} /> Saved to Gallery
              </span>
            </div>
          )}

          {errorToast && (
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-rose-500/90 px-3.5 py-1 text-xs font-semibold text-white shadow-lg">
              {errorToast}
            </div>
          )}
        </div>
      </main>

      {/* Bottom Editor Controls */}
      <footer className="shrink-0 space-y-3 border-t border-white/10 bg-[#0E172A] px-4 pt-3 pb-safe">
        {/* One-tap AI Enhance + Active Slider */}
        <div className="mx-auto max-w-lg space-y-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleAutoEnhance()}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#38BDF8]/15 px-3.5 py-1.5 text-xs font-semibold text-[#38BDF8] ring-1 ring-[#38BDF8]/40 transition hover:bg-[#38BDF8]/25 active:scale-95 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
              AI Enhance
            </button>

            <div className="no-scrollbar flex flex-1 items-center gap-1 overflow-x-auto">
              {(Object.keys(sliderMeta) as Array<keyof typeof sliderMeta>).map((key) => {
                const active = activeSlider === key
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setActiveSlider(key)}
                    className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-medium transition ${
                      active
                        ? 'bg-[#142038] text-white ring-1 ring-white/15'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {sliderMeta[key].label}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <input
              type="range"
              min={activeMeta.min}
              max={activeMeta.max}
              value={activeMeta.value}
              onChange={(e) => {
                const v = parseInt(e.target.value, 10)
                setParams((p) => ({ ...p, [activeSlider]: v }))
              }}
              className="aurora-slider"
              aria-label={activeMeta.label}
            />
            <span className="w-10 text-right font-mono text-xs text-slate-300">
              {activeMeta.value > 0 ? `+${activeMeta.value}` : activeMeta.value}
            </span>
          </div>

          {/* Filter Strip */}
          <div className="no-scrollbar flex items-center gap-2 overflow-x-auto py-0.5">
            {FILTER_PRESETS.map((preset) => {
              const active = params.filter === preset.id
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() =>
                    setParams((p) => ({
                      ...p,
                      filter: preset.id,
                      brightness: preset.defaults.brightness ?? 0,
                      contrast: preset.defaults.contrast ?? 0,
                      saturation: preset.defaults.saturation ?? 0,
                      warmth: preset.defaults.warmth ?? 0,
                    }))
                  }
                  className={`flex shrink-0 flex-col items-center gap-1 rounded-xl p-1 transition ${
                    active ? 'ring-2 ring-[#38BDF8]' : 'opacity-80 hover:opacity-100'
                  }`}
                >
                  <img
                    src={item.thumbnailDataUrl || imageUrl}
                    alt={preset.label}
                    style={{ filter: preset.cssFilter }}
                    className="h-11 w-11 rounded-lg object-cover"
                  />
                  <span className="text-[10px] font-medium text-slate-300">
                    {preset.label}
                  </span>
                </button>
              )
            })}
          </div>

          {/* Save & Download Row */}
          <div className="flex items-center gap-2.5 pt-1 pb-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSave(true)}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full border border-white/12 bg-[#142038] py-2.5 text-xs font-semibold text-white transition hover:border-[#38BDF8]/50 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5 text-[#38BDF8]" strokeWidth={1.75} />
              Download
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSave(false)}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#38BDF8] py-2.5 text-xs font-semibold text-[#070D1A] transition hover:bg-[#7DD3FC] disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" strokeWidth={2} />
              {busy ? 'Saving…' : 'Save Copy'}
            </button>
          </div>
        </div>
      </footer>
    </div>
  )
}
