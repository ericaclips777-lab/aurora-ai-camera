import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ErrorBoundary } from './components/ErrorBoundary'
import { AutoSettingsSheet } from './components/screens/AutoSettingsSheet'
import { AutoShootReviewScreen } from './components/screens/AutoShootReviewScreen'
import { CameraScreen } from './components/screens/CameraScreen'
import { GalleryScreen } from './components/screens/GalleryScreen'
import { OnboardingScreen } from './components/screens/OnboardingScreen'
import { PhotoEditorScreen } from './components/screens/PhotoEditorScreen'
import { SettingsScreen } from './components/screens/SettingsScreen'
import {
  cosineSimilarity,
  deleteAllSavedFaces,
  deleteMediaItems,
  getAllMediaItems,
  getAllSavedFaces,
  loadSettings,
  saveFaceProfile,
  saveMediaItem,
  saveSettings,
  toggleMediaFavorite,
} from './storage/db'
import {
  subscribeCloudAuth,
  syncCaptureMetadata,
  syncPreferences,
} from './storage/firebase'
import {
  DEFAULT_ADJUSTMENTS,
  DEFAULT_SETTINGS,
  type AppScreen,
  type AppSettings,
  type CameraAdjustments,
  type CloudUser,
  type MediaItem,
  type SavedFace,
} from './types/aurora'
import { createId } from './utils/format'

export function App() {
  const [screen, setScreen] = useState<AppScreen>('onboarding')
  const [previousScreen, setPreviousScreen] = useState<AppScreen>('camera')
  const [settings, setSettings] = useState<AppSettings>({ ...DEFAULT_SETTINGS })
  const [adjustments, setAdjustments] = useState<CameraAdjustments>({
    ...DEFAULT_ADJUSTMENTS,
  })
  const [mediaItems, setMediaItems] = useState<MediaItem[]>([])
  const [savedFaces, setSavedFaces] = useState<SavedFace[]>([])
  const savedFacesRef = useRef<SavedFace[]>([])
  const [autoSessionId] = useState<string>(() => createId('session'))
  const [editingItem, setEditingItem] = useState<MediaItem | null>(null)
  const [cloudUser, setCloudUser] = useState<CloudUser | null>(null)
  const [hydrated, setHydrated] = useState(false)

  const [autoSheetOpen, setAutoSheetOpen] = useState(false)
  const [aiSuggestions, setAiSuggestions] = useState({
    exposure: 0,
    whiteBalance: 5400,
    focus: 0.5,
    supportsHardware: false,
  })

  // Hydrate local IndexedDB state on boot
  useEffect(() => {
    let active = true
    Promise.all([loadSettings(), getAllMediaItems(), getAllSavedFaces()])
      .then(([loadedSettings, loadedMedia, loadedFaces]) => {
        if (!active) return
        setSettings(loadedSettings)
        setMediaItems(loadedMedia)
        savedFacesRef.current = loadedFaces
        setSavedFaces(loadedFaces)
        if (loadedSettings.hasCompletedOnboarding) {
          setScreen('camera')
        }
        setHydrated(true)
      })
      .catch(() => {
        if (active) setHydrated(true)
      })
    return () => {
      active = false
    }
  }, [])

  // Subscribe to optional Firebase Google Auth (no-op if env vars unset)
  useEffect(() => {
    let unsubscribe: () => void = () => {}
    subscribeCloudAuth((user) => {
      setCloudUser(user)
    })
      .then((unsub) => {
        unsubscribe = unsub
      })
      .catch(() => {})
    return () => unsubscribe()
  }, [])

  const updateSettings = useCallback(
    (patch: Partial<AppSettings>) => {
      setSettings((prev) => {
        const next = { ...prev, ...patch }
        void saveSettings(next)
        if (cloudUser) {
          void syncPreferences(cloudUser.uid, next).catch(() => undefined)
        }
        return next
      })
    },
    [cloudUser],
  )

  const handleGetStarted = useCallback(() => {
    updateSettings({ hasCompletedOnboarding: true })
    setScreen('camera')
  }, [updateSettings])

  // Persist capture locally in IndexedDB and optionally cluster face embedding locally
  const handleCaptureSaved = useCallback(
    async (item: MediaItem, embedding: number[] | null) => {
      let itemToSave = item

      if (item.type === 'photo' && embedding && embedding.length > 0) {
        const currentFaces = savedFacesRef.current
        let matchedFace: SavedFace | undefined
        let bestSim = 0
        for (const face of currentFaces) {
          const sim = cosineSimilarity(face.embedding, embedding)
          if (sim > bestSim) {
            bestSim = sim
            matchedFace = face
          }
        }

        if (matchedFace && bestSim >= 0.96) {
          const updatedFace: SavedFace = {
            ...matchedFace,
            photoCount: matchedFace.photoCount + 1,
          }
          await saveFaceProfile(updatedFace)
          const nextFaces = currentFaces.map((f) =>
            f.id === updatedFace.id ? updatedFace : f,
          )
          savedFacesRef.current = nextFaces
          setSavedFaces(nextFaces)
          itemToSave = { ...item, faceId: updatedFace.id }
        } else {
          const nextNum = currentFaces.length + 1
          const newFace: SavedFace = {
            id: createId('face'),
            label: `Person ${nextNum}`,
            embedding,
            thumbnailDataUrl: item.thumbnailDataUrl,
            createdAt: Date.now(),
            photoCount: 1,
          }
          await saveFaceProfile(newFace)
          const nextFaces = [newFace, ...currentFaces]
          savedFacesRef.current = nextFaces
          setSavedFaces(nextFaces)
          itemToSave = { ...item, faceId: newFace.id }
        }
      }

      await saveMediaItem(itemToSave)
      setMediaItems((prev) => [itemToSave, ...prev])

      if (cloudUser) {
        void syncCaptureMetadata(cloudUser.uid, itemToSave).catch(() => undefined)
      }
    },
    [cloudUser],
  )

  const handleImportPhoto = useCallback(
    async (file: File) => {
      try {
        const bitmap = await createImageBitmap(file)
        const thumbCanvas = document.createElement('canvas')
        const thumbW = 240
        const thumbH = Math.max(2, Math.round((bitmap.height / bitmap.width) * thumbW))
        thumbCanvas.width = thumbW
        thumbCanvas.height = thumbH
        const tctx = thumbCanvas.getContext('2d')
        tctx?.drawImage(bitmap, 0, 0, thumbW, thumbH)
        const width = bitmap.width
        const height = bitmap.height
        bitmap.close()

        const item: MediaItem = {
          id: createId('photo'),
          type: 'photo',
          blob: file,
          thumbnailDataUrl: thumbCanvas.toDataURL('image/jpeg', 0.74),
          createdAt: Date.now(),
          width,
          height,
        }
        await saveMediaItem(item)
        setMediaItems((prev) => [item, ...prev])
        setPreviousScreen('camera')
        setEditingItem(item)
        setScreen('editor')
      } catch {
        // Ignore invalid image file
      }
    },
    [],
  )

  const handleDeleteItems = useCallback(async (ids: string[]) => {
    await deleteMediaItems(ids)
    setMediaItems((prev) => prev.filter((item) => !ids.includes(item.id)))
  }, [])

  const handleToggleFavorite = useCallback(async (id: string) => {
    const next = await toggleMediaFavorite(id)
    setMediaItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, favorite: next } : item)),
    )
  }, [])

  const handleDeleteSavedFaces = useCallback(async () => {
    await deleteAllSavedFaces()
    savedFacesRef.current = []
    setSavedFaces([])
    setMediaItems((prev) => prev.map((item) => ({ ...item, faceId: undefined })))
  }, [])

  const latestThumbnail = useMemo(() => {
    const firstPhoto = mediaItems.find((m) => m.type === 'photo' && m.thumbnailDataUrl)
    return firstPhoto?.thumbnailDataUrl ?? null
  }, [mediaItems])

  const autoSessionItems = useMemo(
    () => mediaItems.filter((m) => m.type === 'photo' && Boolean(m.sessionId)),
    [mediaItems],
  )

  const activeAutoSessionCount = useMemo(
    () =>
      mediaItems.filter((m) => m.type === 'photo' && m.sessionId === autoSessionId)
        .length,
    [mediaItems, autoSessionId],
  )

  const openEditor = (item: MediaItem, from: AppScreen) => {
    setPreviousScreen(from)
    setEditingItem(item)
    setScreen('editor')
  }

  if (!hydrated) {
    return (
      <div className="flex h-[100dvh] w-full items-center justify-center bg-[#070D1A]">
        <div className="flex items-center gap-2.5 text-xs font-medium text-slate-400">
          <span className="h-2 w-2 animate-pulse rounded-full bg-[#38BDF8]" />
          Loading Aurora AI Camera…
        </div>
      </div>
    )
  }

  return (
    <ErrorBoundary>
      {screen === 'onboarding' && (
        <OnboardingScreen onGetStarted={handleGetStarted} />
      )}

      {screen === 'camera' && (
        <>
          <CameraScreen
            settings={settings}
            adjustments={adjustments}
            latestThumbnail={latestThumbnail}
            autoSessionId={autoSessionId}
            autoSessionCount={activeAutoSessionCount}
            onUpdateSettings={updateSettings}
            onCaptureSaved={handleCaptureSaved}
            onOpenGallery={() => setScreen('gallery')}
            onOpenSettings={() => setScreen('settings')}
            onOpenAutoSettings={(suggestions) => {
              setAiSuggestions(suggestions)
              setAutoSheetOpen(true)
            }}
            onOpenAutoReview={() => setScreen('auto-review')}
            onBackToOnboarding={() => setScreen('onboarding')}
            onImportPhoto={handleImportPhoto}
          />
          {autoSheetOpen && (
            <AutoSettingsSheet
              adjustments={adjustments}
              aiSuggestions={aiSuggestions}
              onApply={(next) => setAdjustments(next)}
              onClose={() => setAutoSheetOpen(false)}
            />
          )}
        </>
      )}

      {screen === 'auto-review' && (
        <AutoShootReviewScreen
          items={autoSessionItems.length > 0 ? autoSessionItems : mediaItems.filter((m) => m.type === 'photo')}
          onBack={() => setScreen('camera')}
          onEditItem={(item) => openEditor(item, 'auto-review')}
          onDeleteItems={handleDeleteItems}
        />
      )}

      {screen === 'editor' && editingItem && (
        <PhotoEditorScreen
          item={editingItem}
          onBack={() => setScreen(previousScreen)}
          onSaveCopy={async (edited) => {
            await saveMediaItem(edited)
            setMediaItems((prev) => [edited, ...prev])
          }}
          onDelete={async (id) => {
            await handleDeleteItems([id])
            setScreen(previousScreen)
          }}
        />
      )}

      {screen === 'gallery' && (
        <GalleryScreen
          items={mediaItems}
          faces={savedFaces}
          onBackToCamera={() => setScreen('camera')}
          onEditItem={(item) => openEditor(item, 'gallery')}
          onDeleteItem={async (id) => {
            await handleDeleteItems([id])
          }}
          onToggleFavorite={handleToggleFavorite}
        />
      )}

      {screen === 'settings' && (
        <SettingsScreen
          settings={settings}
          cloudUser={cloudUser}
          savedFacesCount={savedFaces.length}
          onUpdateSettings={updateSettings}
          onDeleteSavedFaces={handleDeleteSavedFaces}
          onBack={() => setScreen('camera')}
        />
      )}
    </ErrorBoundary>
  )
}

export default App
