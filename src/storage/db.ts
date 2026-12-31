import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type MediaItem,
  type SavedFace,
} from '../types/aurora'

const DB_NAME = 'aurora-ai-camera-db'
const DB_VERSION = 1

interface AuroraDBSchema extends DBSchema {
  media: {
    key: string
    value: MediaItem
    indexes: {
      'by-created': number
      'by-type': string
      'by-session': string
    }
  }
  faces: {
    key: string
    value: SavedFace
    indexes: {
      'by-created': number
    }
  }
  settings: {
    key: string
    value: AppSettings
  }
}

let dbPromise: Promise<IDBPDatabase<AuroraDBSchema>> | null = null

export function getAuroraDB(): Promise<IDBPDatabase<AuroraDBSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<AuroraDBSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('media')) {
          const mediaStore = db.createObjectStore('media', { keyPath: 'id' })
          mediaStore.createIndex('by-created', 'createdAt')
          mediaStore.createIndex('by-type', 'type')
          mediaStore.createIndex('by-session', 'sessionId')
        }
        if (!db.objectStoreNames.contains('faces')) {
          const facesStore = db.createObjectStore('faces', { keyPath: 'id' })
          facesStore.createIndex('by-created', 'createdAt')
        }
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings')
        }
      },
    })
  }
  return dbPromise
}

export async function saveMediaItem(item: MediaItem): Promise<void> {
  const db = await getAuroraDB()
  await db.put('media', item)
}

export async function getAllMediaItems(): Promise<MediaItem[]> {
  const db = await getAuroraDB()
  const items = await db.getAllFromIndex('media', 'by-created')
  return items.reverse()
}

export async function getMediaBySession(sessionId: string): Promise<MediaItem[]> {
  const db = await getAuroraDB()
  const items = await db.getAllFromIndex('media', 'by-session', sessionId)
  return items.sort((a, b) => b.createdAt - a.createdAt)
}

export async function getMediaItem(id: string): Promise<MediaItem | undefined> {
  const db = await getAuroraDB()
  return db.get('media', id)
}

export async function deleteMediaItems(ids: string[]): Promise<void> {
  if (ids.length === 0) return
  const db = await getAuroraDB()
  const tx = db.transaction('media', 'readwrite')
  for (const id of ids) {
    tx.store.delete(id)
  }
  await tx.done
}

export async function toggleMediaFavorite(id: string): Promise<boolean> {
  const db = await getAuroraDB()
  const item = await db.get('media', id)
  if (!item) return false
  const next = !item.favorite
  await db.put('media', { ...item, favorite: next })
  return next
}

export async function loadSettings(): Promise<AppSettings> {
  try {
    const db = await getAuroraDB()
    const saved = await db.get('settings', 'primary')
    if (!saved) return { ...DEFAULT_SETTINGS }
    return { ...DEFAULT_SETTINGS, ...saved }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  try {
    const db = await getAuroraDB()
    await db.put('settings', settings, 'primary')
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export async function getAllSavedFaces(): Promise<SavedFace[]> {
  const db = await getAuroraDB()
  const list = await db.getAllFromIndex('faces', 'by-created')
  return list.reverse()
}

export async function saveFaceProfile(face: SavedFace): Promise<void> {
  const db = await getAuroraDB()
  await db.put('faces', face)
}

export async function deleteAllSavedFaces(): Promise<void> {
  const db = await getAuroraDB()
  await db.clear('faces')
  // Also unlink faceId from media records
  const all = await db.getAll('media')
  const tx = db.transaction('media', 'readwrite')
  for (const item of all) {
    if (item.faceId) {
      const { faceId: _, ...rest } = item
      tx.store.put(rest as MediaItem)
    }
  }
  await tx.done
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || b.length === 0 || a.length !== b.length) return 0
  let dot = 0
  let magA = 0
  let magB = 0
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i]
    magA += a[i] * a[i]
    magB += b[i] * b[i]
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB)
  return denom > 0 ? dot / denom : 0
}
