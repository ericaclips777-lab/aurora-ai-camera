import { useEffect, useMemo, useState } from 'react'
import {
  Camera,
  Download,
  Film,
  Heart,
  Search,
  Trash2,
  UserRound,
  X,
} from 'lucide-react'
import type { EmotionMood, MediaItem, SavedFace } from '../../types/aurora'
import { downloadBlob, formatDuration, formatRelativeDate } from '../../utils/format'

type GalleryTab = 'photos' | 'videos' | 'people'

interface GalleryScreenProps {
  items: MediaItem[]
  faces: SavedFace[]
  onBackToCamera: () => void
  onEditItem: (item: MediaItem) => void
  onDeleteItem: (id: string) => Promise<void>
  onToggleFavorite: (id: string) => Promise<void>
}

const EMOTION_CHIPS: Array<'All' | EmotionMood> = [
  'All',
  'Genuine Laugh',
  'Candid Smile',
  'Calm',
]

export function GalleryScreen({
  items,
  faces,
  onBackToCamera,
  onEditItem,
  onDeleteItem,
  onToggleFavorite,
}: GalleryScreenProps) {
  const [tab, setTab] = useState<GalleryTab>('photos')
  const [search, setSearch] = useState('')
  const [moodFilter, setMoodFilter] = useState<'All' | EmotionMood>('All')
  const [selectedFaceId, setSelectedFaceId] = useState<string | null>(null)
  const [previewVideo, setPreviewVideo] = useState<MediaItem | null>(null)

  const photos = useMemo(() => items.filter((i) => i.type === 'photo'), [items])
  const videos = useMemo(() => items.filter((i) => i.type === 'video'), [items])

  const filteredPhotos = useMemo(() => {
    const q = search.trim().toLowerCase()
    return photos.filter((item) => {
      if (selectedFaceId && item.faceId !== selectedFaceId) return false
      if (moodFilter !== 'All' && item.emotionMood !== moodFilter) return false
      if (q) {
        const hay = `${item.emotionMood ?? ''} ${item.poseTemplateId ?? ''} ${item.notes ?? ''}`.toLowerCase()
        return hay.includes(q)
      }
      return true
    })
  }, [photos, search, moodFilter, selectedFaceId])

  const filteredVideos = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return videos
    return videos.filter((v) =>
      `${v.notes ?? ''} video ${formatRelativeDate(v.createdAt)}`.toLowerCase().includes(q),
    )
  }, [videos, search])

  return (
    <div className="relative flex h-[100dvh] w-full flex-col bg-[#070D1A] text-white">
      {/* Header */}
      <header className="shrink-0 border-b border-white/8 bg-[#0E172A]/90 px-4 pt-safe pb-3 backdrop-blur-md">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h1 className="font-display text-xl font-semibold tracking-tight">Gallery</h1>
            <p className="text-[11px] text-slate-400">
              {photos.length} photos · {videos.length} videos · Stored locally
            </p>
          </div>

          {/* Segmented Tabs */}
          <div className="flex items-center gap-1 rounded-full border border-white/10 bg-[#070D1A] p-0.5">
            {(['photos', 'videos', 'people'] as GalleryTab[]).map((t) => {
              const active = tab === t
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setTab(t)
                    if (t !== 'photos') setSelectedFaceId(null)
                  }}
                  className={`rounded-full px-3 py-1 text-[11px] font-semibold capitalize transition ${
                    active ? 'bg-[#142038] text-[#38BDF8]' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {t}
                </button>
              )
            })}
          </div>
        </div>

        {/* Search Bar */}
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            strokeWidth={1.75}
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              tab === 'videos' ? 'Search videos…' : 'Search by smile, laugh, calm, pose…'
            }
            className="w-full rounded-full border border-white/10 bg-[#142038] py-2 pl-10 pr-4 text-xs text-white placeholder-slate-500 outline-none transition focus:border-[#38BDF8]/55"
          />
        </div>

        {/* Emotion Filter Badges */}
        {tab === 'photos' && (
          <div className="no-scrollbar mt-3 flex items-center gap-2 overflow-x-auto pb-0.5">
            {selectedFaceId && (
              <button
                type="button"
                onClick={() => setSelectedFaceId(null)}
                className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#34D399]/20 px-3 py-1 text-[11px] font-medium text-[#34D399]"
              >
                Person filter <X className="h-3 w-3" />
              </button>
            )}
            {EMOTION_CHIPS.map((mood) => {
              const active = moodFilter === mood
              return (
                <button
                  key={mood}
                  type="button"
                  onClick={() => setMoodFilter(mood)}
                  className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-medium transition ${
                    active
                      ? 'bg-[#38BDF8] text-[#070D1A]'
                      : 'border border-white/10 bg-[#070D1A]/70 text-slate-300 hover:border-[#38BDF8]/40'
                  }`}
                >
                  {mood}
                </button>
              )
            })}
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto px-4 pt-4 pb-28">
        {tab === 'photos' && (
          <>
            {filteredPhotos.length === 0 ? (
              <div className="flex h-64 flex-col items-center justify-center rounded-3xl border border-white/8 bg-[#0E172A]/60 px-6 text-center">
                <p className="text-sm font-medium text-slate-200">No photos yet</p>
                <p className="mt-1 text-xs text-slate-500">
                  Capture a frame in Photo, Auto, or Pose Align mode to see it here.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                {filteredPhotos.map((item) => (
                  <PhotoTile
                    key={item.id}
                    item={item}
                    onOpen={() => onEditItem(item)}
                    onFavorite={() => void onToggleFavorite(item.id)}
                  />
                ))}
              </div>
            )}
          </>
        )}

        {tab === 'videos' && (
          <>
            {filteredVideos.length === 0 ? (
              <div className="flex h-64 flex-col items-center justify-center rounded-3xl border border-white/8 bg-[#0E172A]/60 px-6 text-center">
                <Film className="mb-2 h-6 w-6 text-slate-500" strokeWidth={1.75} />
                <p className="text-sm font-medium text-slate-200">No videos recorded yet</p>
                <p className="mt-1 text-xs text-slate-500">
                  Switch to Video mode in the camera to record clips locally.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {filteredVideos.map((vid) => (
                  <div
                    key={vid.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0E172A] p-3.5"
                  >
                    <button
                      type="button"
                      onClick={() => setPreviewVideo(vid)}
                      className="flex flex-1 items-center gap-3 text-left"
                    >
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#142038] text-[#38BDF8]">
                        <Film className="h-5 w-5" strokeWidth={1.75} />
                      </div>
                      <div>
                        <div className="text-xs font-semibold text-white">
                          Video Clip · {formatDuration(vid.durationMs ?? 0)}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-400">
                          {formatRelativeDate(vid.createdAt)} · {vid.width}×{vid.height}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const ext = vid.blob.type.includes('mp4') ? 'mp4' : 'webm'
                          downloadBlob(vid.blob, `aurora-${vid.id}.${ext}`)
                        }}
                        aria-label="Download video"
                        className="flex h-8 w-8 items-center justify-center rounded-full bg-[#142038] text-slate-300 hover:text-[#38BDF8]"
                      >
                        <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteItem(vid.id)}
                        aria-label="Delete video"
                        className="flex h-8 w-8 items-center justify-center rounded-full bg-[#142038] text-rose-300 hover:bg-rose-500/20"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {tab === 'people' && (
          <>
            {faces.length === 0 ? (
              <div className="flex h-64 flex-col items-center justify-center rounded-3xl border border-white/8 bg-[#0E172A]/60 px-6 text-center">
                <UserRound className="mb-2 h-6 w-6 text-slate-500" strokeWidth={1.75} />
                <p className="text-sm font-medium text-slate-200">No saved faces yet</p>
                <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-500">
                  Aurora groups detected faces privately on this device using compact geometric vectors in IndexedDB.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {faces.map((face) => (
                  <button
                    key={face.id}
                    type="button"
                    onClick={() => {
                      setSelectedFaceId(face.id)
                      setTab('photos')
                    }}
                    className="flex flex-col items-center rounded-2xl border border-white/10 bg-[#0E172A] p-4 transition hover:border-[#38BDF8]/50"
                  >
                    <div className="mb-2.5 flex h-16 w-16 items-center justify-center overflow-hidden rounded-full border border-[#38BDF8]/35 bg-[#142038]">
                      {face.thumbnailDataUrl ? (
                        <img
                          src={face.thumbnailDataUrl}
                          alt={face.label}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <UserRound className="h-7 w-7 text-[#38BDF8]" strokeWidth={1.75} />
                      )}
                    </div>
                    <div className="text-xs font-semibold text-white">{face.label}</div>
                    <div className="mt-0.5 text-[11px] text-slate-400">
                      {face.photoCount} photo{face.photoCount === 1 ? '' : 's'}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </main>

      {/* Floating Camera Button */}
      <button
        type="button"
        onClick={onBackToCamera}
        aria-label="Return to camera"
        className="fixed bottom-6 right-5 z-20 mb-safe flex h-14 w-14 items-center justify-center rounded-full bg-[#38BDF8] text-[#070D1A] shadow-[0_12px_32px_rgba(56,189,248,0.4)] transition hover:bg-[#7DD3FC] active:scale-95"
      >
        <Camera className="h-6 w-6" strokeWidth={1.75} />
      </button>

      {/* Video Player Modal */}
      {previewVideo && (
        <VideoModal
          item={previewVideo}
          onClose={() => setPreviewVideo(null)}
        />
      )}
    </div>
  )
}

function PhotoTile({
  item,
  onOpen,
  onFavorite,
}: {
  item: MediaItem
  onOpen: () => void
  onFavorite: () => void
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
    <div className="group relative overflow-hidden rounded-2xl border border-white/10 bg-[#0E172A]">
      <button
        type="button"
        onClick={onOpen}
        className="block aspect-[3/4] w-full overflow-hidden"
      >
        <img
          src={src}
          alt={item.emotionMood || 'Aurora capture'}
          className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
        />
      </button>

      <button
        type="button"
        onClick={onFavorite}
        aria-label={item.favorite ? 'Remove favorite' : 'Favorite photo'}
        className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-[#070D1A]/65 text-white backdrop-blur-sm transition active:scale-90"
      >
        <Heart
          className={`h-3.5 w-3.5 ${item.favorite ? 'fill-[#38BDF8] text-[#38BDF8]' : 'text-slate-200'}`}
          strokeWidth={1.75}
        />
      </button>

      {item.emotionMood && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#070D1A]/85 to-transparent p-2">
          <span className="inline-flex rounded-full bg-[#142038]/90 px-2 py-0.5 text-[10px] font-semibold text-[#34D399]">
            {item.emotionMood}
          </span>
        </div>
      )}
    </div>
  )
}

function VideoModal({ item, onClose }: { item: MediaItem; onClose: () => void }) {
  const url = useMemo(() => URL.createObjectURL(item.blob), [item.blob])
  useEffect(() => () => URL.revokeObjectURL(url), [url])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#070D1A]/90 p-4 backdrop-blur-md">
      <div className="relative w-full max-w-lg overflow-hidden rounded-3xl border border-white/10 bg-[#0E172A]">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close video preview"
          className="absolute right-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-[#070D1A]/70 text-white"
        >
          <X className="h-4 w-4" strokeWidth={1.75} />
        </button>
        <video src={url} controls autoPlay playsInline className="w-full max-h-[75dvh]" />
      </div>
    </div>
  )
}
