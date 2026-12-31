import type { AppSettings, CloudUser, MediaItem } from '../types/aurora'

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined,
  appId: import.meta.env.VITE_FIREBASE_APP_ID as string | undefined,
}

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.authDomain &&
    firebaseConfig.projectId &&
    firebaseConfig.appId,
)

let appPromise: Promise<import('firebase/app').FirebaseApp> | null = null

async function getFirebaseApp() {
  if (!isFirebaseConfigured) {
    throw new Error('Firebase is not configured. Set VITE_FIREBASE_* environment variables.')
  }
  if (!appPromise) {
    appPromise = import('firebase/app').then(({ getApps, initializeApp }) => {
      const existing = getApps()
      return existing.length > 0 ? existing[0] : initializeApp(firebaseConfig)
    })
  }
  return appPromise
}

export async function subscribeCloudAuth(
  onUser: (user: CloudUser | null) => void,
): Promise<() => void> {
  if (!isFirebaseConfigured) {
    onUser(null)
    return () => {}
  }
  const app = await getFirebaseApp()
  const { getAuth, onAuthStateChanged } = await import('firebase/auth')
  const auth = getAuth(app)
  return onAuthStateChanged(auth, (fbUser) => {
    if (!fbUser) {
      onUser(null)
      return
    }
    onUser({
      uid: fbUser.uid,
      displayName: fbUser.displayName,
      email: fbUser.email,
      photoURL: fbUser.photoURL,
    })
  })
}

export async function signInWithGoogle(): Promise<CloudUser> {
  const app = await getFirebaseApp()
  const { getAuth, GoogleAuthProvider, signInWithPopup } = await import('firebase/auth')
  const auth = getAuth(app)
  const provider = new GoogleAuthProvider()
  const result = await signInWithPopup(auth, provider)
  return {
    uid: result.user.uid,
    displayName: result.user.displayName,
    email: result.user.email,
    photoURL: result.user.photoURL,
  }
}

export async function signOutCloud(): Promise<void> {
  if (!isFirebaseConfigured) return
  const app = await getFirebaseApp()
  const { getAuth, signOut } = await import('firebase/auth')
  await signOut(getAuth(app))
}

/**
 * Sync capture metadata only (no raw images or videos uploaded).
 * Secured by firestore.rules: request.auth.uid == userId.
 */
export async function syncCaptureMetadata(userId: string, item: MediaItem): Promise<void> {
  if (!isFirebaseConfigured) return
  const app = await getFirebaseApp()
  const { getFirestore, doc, setDoc } = await import('firebase/firestore')
  const db = getFirestore(app)
  const ref = doc(db, 'users', userId, 'captures', item.id)
  await setDoc(
    ref,
    {
      id: item.id,
      type: item.type,
      createdAt: item.createdAt,
      emotionMood: item.emotionMood ?? null,
      emotionScore: item.emotionScore ?? null,
      sceneScore: item.sceneScore ?? null,
      alignmentScore: item.alignmentScore ?? null,
      sessionId: item.sessionId ?? null,
      favorite: Boolean(item.favorite),
      notes: item.notes ?? '',
      width: item.width,
      height: item.height,
    },
    { merge: true },
  )
}

export async function syncPreferences(userId: string, settings: AppSettings): Promise<void> {
  if (!isFirebaseConfigured) return
  const app = await getFirebaseApp()
  const { getFirestore, doc, setDoc } = await import('firebase/firestore')
  const db = getFirestore(app)
  const ref = doc(db, 'users', userId, 'preferences', 'camera')
  await setDoc(ref, settings, { merge: true })
}
