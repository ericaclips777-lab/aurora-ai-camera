import { useState } from 'react'
import { Sparkles, X } from 'lucide-react'
import type { CameraAdjustments } from '../../types/aurora'

interface AutoSettingsSheetProps {
  adjustments: CameraAdjustments
  aiSuggestions: {
    exposure: number
    whiteBalance: number
    focus: number
    supportsHardware: boolean
  }
  onApply: (next: CameraAdjustments) => void
  onClose: () => void
}

export function AutoSettingsSheet({
  adjustments,
  aiSuggestions,
  onApply,
  onClose,
}: AutoSettingsSheetProps) {
  const [draft, setDraft] = useState<CameraAdjustments>({ ...adjustments })

  const handleUseSuggested = () => {
    setDraft({
      exposure: aiSuggestions.exposure,
      whiteBalance: aiSuggestions.whiteBalance,
      focus: aiSuggestions.focus,
      autoExposure: false,
      autoWhiteBalance: false,
      autoFocus: false,
    })
  }

  const handleResetAuto = () => {
    setDraft({
      exposure: 0,
      whiteBalance: 5400,
      focus: 0,
      autoExposure: true,
      autoWhiteBalance: true,
      autoFocus: true,
    })
  }

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col justify-end bg-[#070D1A]/65 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Auto camera settings"
    >
      <div className="flex-1" onClick={onClose} aria-hidden="true" />
      <div className="animate-slide-up mx-auto w-full max-w-lg rounded-t-3xl border-t border-white/10 bg-[#0E172A] px-5 pt-3 pb-safe shadow-2xl">
        {/* Sheet Handle */}
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-slate-600/80" />

        <div className="mb-5 flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">Auto Settings</h2>
            <p className="text-xs text-slate-400">
              {aiSuggestions.supportsHardware
                ? 'Hardware MediaStreamTrack controls active'
                : 'Live software filter fallback active on this camera'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close auto settings"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[#142038] text-slate-300 transition hover:text-white"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        {/* AI Suggestion Banner */}
        <button
          type="button"
          onClick={handleUseSuggested}
          className="mb-5 flex w-full items-center justify-between rounded-2xl border border-[#38BDF8]/25 bg-[#142038] px-4 py-3 text-left transition hover:border-[#38BDF8]/55 active:scale-[0.99]"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#38BDF8]/15 text-[#38BDF8]">
              <Sparkles className="h-4 w-4" strokeWidth={1.75} />
            </div>
            <div>
              <div className="text-xs font-semibold text-white">Use AI-Suggested Values</div>
              <div className="text-[11px] text-slate-400">
                EV {aiSuggestions.exposure >= 0 ? '+' : ''}
                {aiSuggestions.exposure.toFixed(1)} · WB {aiSuggestions.whiteBalance}K · Focus{' '}
                {Math.round(aiSuggestions.focus * 100)}%
              </div>
            </div>
          </div>
          <span className="text-[11px] font-semibold text-[#38BDF8]">Fill</span>
        </button>

        {/* Sliders */}
        <div className="space-y-5 pb-6">
          {/* Exposure */}
          <div>
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-medium text-slate-200">Exposure</span>
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-[#34D399]">
                  AI {aiSuggestions.exposure >= 0 ? '+' : ''}
                  {aiSuggestions.exposure.toFixed(1)}
                </span>
                <span className="min-w-[46px] text-right font-mono text-white">
                  {draft.autoExposure
                    ? 'AUTO'
                    : `${draft.exposure >= 0 ? '+' : ''}${draft.exposure.toFixed(1)}`}
                </span>
              </div>
            </div>
            <input
              type="range"
              min={-2}
              max={2}
              step={0.1}
              value={draft.exposure}
              onChange={(e) =>
                setDraft((d) => ({
                  ...d,
                  exposure: parseFloat(e.target.value),
                  autoExposure: false,
                }))
              }
              className="aurora-slider"
              aria-label="Exposure EV"
            />
          </div>

          {/* Focus */}
          <div>
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-medium text-slate-200">Focus Distance</span>
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-[#34D399]">
                  AI {Math.round(aiSuggestions.focus * 100)}%
                </span>
                <span className="min-w-[46px] text-right font-mono text-white">
                  {draft.autoFocus ? 'AUTO' : `${Math.round(draft.focus * 100)}%`}
                </span>
              </div>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={draft.focus}
              onChange={(e) =>
                setDraft((d) => ({
                  ...d,
                  focus: parseFloat(e.target.value),
                  autoFocus: false,
                }))
              }
              className="aurora-slider"
              aria-label="Focus distance"
            />
          </div>

          {/* White Balance */}
          <div>
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-medium text-slate-200">White Balance</span>
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-[#34D399]">
                  AI {aiSuggestions.whiteBalance}K
                </span>
                <span className="min-w-[46px] text-right font-mono text-white">
                  {draft.autoWhiteBalance ? 'AUTO' : `${draft.whiteBalance}K`}
                </span>
              </div>
            </div>
            <input
              type="range"
              min={2800}
              max={7500}
              step={100}
              value={draft.whiteBalance}
              onChange={(e) =>
                setDraft((d) => ({
                  ...d,
                  whiteBalance: parseInt(e.target.value, 10),
                  autoWhiteBalance: false,
                }))
              }
              className="aurora-slider"
              aria-label="White balance Kelvin"
            />
          </div>
        </div>

        <div className="flex items-center gap-3 pb-2">
          <button
            type="button"
            onClick={handleResetAuto}
            className="flex-1 rounded-full border border-white/12 bg-[#142038] py-3 text-xs font-semibold text-slate-200 transition hover:text-white active:scale-[0.98]"
          >
            Reset Auto
          </button>
          <button
            type="button"
            onClick={() => {
              onApply(draft)
              onClose()
            }}
            className="flex-1 rounded-full bg-[#38BDF8] py-3 text-xs font-semibold text-[#070D1A] transition hover:bg-[#7DD3FC] active:scale-[0.98]"
          >
            Apply
          </button>
        </div>
      </div>
    </div>
  )
}
