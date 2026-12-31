import { useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  Check,
  Download,
  Sliders,
  Trash2,
} from 'lucide-react'
import type { EmotionMood, MediaItem } from '../../types/aurora'
import { downloadBlob, formatRelativeDate } from '../../utils/format'

interface AutoShootReviewScreenProps {
  items: MediaItem[]
  onBack: () => void
  onEditItem: (item: MediaItem) => void
  onDeleteItems: (ids: string[]) => Promise<void>
}

const MOOD_FILTERS: Array<'All' | EmotionMood> = [
  'All',
  'Genuine Laugh',
  'Candid Smile',
  'Calm',
]

export function AutoShootReviewScreen({
  items,
  onBack,
  onEditItem,
  onDeleteItems,
}: AutoShootReviewScreenProps) {
  const [moodFilter, setMoodFilter] = useState<'All' | EmotionMood>('All')
  const [sortBy, setSortBy] = useState<'newest' | 'score'>('score')
  const [selectedIds, setSelectedIds] = useState<string[]>([])

  const filtered = useMemo(() => {
    const base =
      moodFilter === 'All'
        ? items
        : items.filter((item) => item.emotionMood === moodFilter)
    return [...base].sort((a, b) => {
      if (sortBy === 'score') {
        return (b.emotionScore ?? 0) - (a.emotionScore ?? 0)
      }
      return b.createdAt - a.createdAt
    })
  }, [items, moodFilter, sortBy])

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    )
  }

  const handleDownloadSelected = () => {
    const targets =
      selectedIds.length > 0
        ? items.filter((i) => selectedIds.includes(i.id))
        : filtered
    targets.forEach((item, idx) => {
      window.setTimeout(() => {
        downloadBlob(item.blob, `aurora-${item.id}.jpg`)
      }, idx * 180)
    })
  }

  const handleDeleteSelected = async () => {
    if (selectedIds.length === 0) return
    await onDeleteItems(selectedIds)
    setSelectedIds([])
  }

  return (
    <div className="flex h-[100dvh] w-full flex-col bg-[#070D1A] text-white">
      {/* Header */}
      <header className="flex items-center justify-between border-b border-white/8 bg-[#0E172A]/90 px-4 pt-safe pb-3 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to camera"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[#142038] text-white transition hover:text-[#38BDF8]"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
          </button>
          <div>
            <h1 className="font-display text-base font-semibold">Auto Shoot Review</h1>
            <p className="text-[11px] text-slate-400">
              {items.length} captured moment{items.length === 1 ? '' : 's'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setSortBy((s) => (s === 'score' ? 'newest' : 'score'))}
          className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#142038] px-3 py-1.5 text-[11px] font-medium text-slate-200 transition hover:border-[#38BDF8]/50"
        >
          <Sliders className="h-3 w-3 text-[#38BDF8]" strokeWidth={1.75} />
          {sortBy === 'score' ? 'Best smile' : 'Newest'}
        </button>
      </header>

      {/* Filter Pills */}
      <div className="no-scrollbar flex items-center gap-2 overflow-x-auto px-4 py-3">
        {MOOD_FILTERS.map((mood) => {
          const active = moodFilter === mood
          return (
            <button
              key={mood}
              type="button"
              onClick={() => setMoodFilter(mood)}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                active
                  ? 'bg-[#38BDF8] text-[#070D1A]'
                  : 'border border-white/10 bg-[#0E172A] text-slate-300 hover:border-[#38BDF8]/40'
              }`}
            >
              {mood}
            </button>
          )
        })}
      </div>

      {/* Grid */}
      <main className="flex-1 overflow-y-auto px-4 pb-28">
        {filtered.length === 0 ? (
          <div className="flex h-64 flex-col items-center justify-center rounded-3xl border border-white/8 bg-[#0E172A]/60 px-6 text-center">
            <p className="text-sm font-medium text-slate-200">No moments match this filter</p>
            <p className="mt-1 text-xs text-slate-500">
              Capture more frames in Auto mode to see ranked expressions here.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {filtered.map((item) => (
              <ReviewTile
                key={item.id}
                item={item}
                selected={selectedIds.includes(item.id)}
                onOpen={() => onEditItem(item)}
                onToggleSelect={() => toggleSelect(item.id)}
              />
            ))}
          </div>
        )}
      </main>

      {/* Bottom Action Bar */}
      <footer className="fixed inset-x-0 bottom-0 border-t border-white/10 bg-[#0E172A]/95 px-4 pt-3 pb-safe backdrop-blur-md">
        <div className="mx-auto flex max-w-lg items-center gap-3">
          <button
            type="button"
            disabled={selectedIds.length === 0}
            onClick={() => void handleDeleteSelected()}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-full border border-rose-500/30 bg-rose-500/10 py-3 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-35"
          >
            <Trash2 className="h-4 w-4" strokeWidth={1.75} />
            Delete {selectedIds.length > 0 ? `(${selectedIds.length})` : ''}
          </button>
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={handleDownloadSelected}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-[#38BDF8] py-3 text-xs font-semibold text-[#070D1A] transition hover:bg-[#7DD3FC] disabled:opacity-35"
          >
            <Download className="h-4 w-4" strokeWidth={1.75} />
            Save {selectedIds.length > 0 ? `(${selectedIds.length})` : 'All'}
          </button>
        </div>
      </footer>
    </div>
  )
}

function ReviewTile({
  item,
  selected,
  onOpen,
  onToggleSelect,
}: {
  item: MediaItem
  selected: boolean
  onOpen: () => void
  onToggleSelect: () => void
}) {
  const src = useMemo(
    () => item.thumbnailDataUrl || URL.createObjectURL(item.blob),
    [item.thumbnailDataUrl, item.blob],
  )

  useEffect(() => {
    if (!item.thumbnailDataUrl) {
      return () => URL.revokeObjectURL(src)
    }
    return undefined
  }, [item.thumbnailDataUrl, src])

  return (
    <div
      className={`group relative overflow-hidden rounded-2xl border bg-[#0E172A] transition ${
        selected
          ? 'border-[#38BDF8] ring-2 ring-[#38BDF8]/30'
          : 'border-white/8 hover:border-white/20'
      }`}
    >
      <button
        type="button"
        onClick={onOpen}
        className="block aspect-[3/4] w-full overflow-hidden"
      >
        <img
          src={src}
          alt={item.emotionMood || 'Captured moment'}
          className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.02]"
        />
      </button>

      {/* Checkmark toggle */}
      <button
        type="button"
        onClick={onToggleSelect}
        aria-label={selected ? 'Deselect photo' : 'Select photo'}
        className={`absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full border transition ${
          selected
            ? 'border-[#38BDF8] bg-[#38BDF8] text-[#070D1A]'
            : 'border-white/40 bg-[#070D1A]/60 text-transparent backdrop-blur-sm'
        }`}
      >
        <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
      </button>

      {/* Emotion badge */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#070D1A]/90 via-[#070D1A]/45 to-transparent p-2.5">
        <div className="flex items-center justify-between gap-1">
          <span className="inline-flex items-center rounded-full bg-[#142038]/90 px-2 py-0.5 text-[10px] font-semibold text-[#34D399]">
            {item.emotionMood || 'Moment'}
            {item.emotionScore !== undefined
              ? ` · ${Math.round(item.emotionScore * 100)}%`
              : ''}
          </span>
        </div>
        <p className="mt-1 text-[10px] text-slate-300">
          {formatRelativeDate(item.createdAt)}
        </p>
      </div>
    </div>
  )
}
