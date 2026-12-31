import { useState } from 'react'
import {
  ArrowLeft,
  Cloud,
  LogOut,
  ShieldCheck,
  Trash2,
} from 'lucide-react'
import { isFirebaseConfigured, signInWithGoogle, signOutCloud } from '../../storage/firebase'
import type {
  AppSettings,
  CloudUser,
  PhotoQuality,
  VideoQuality,
} from '../../types/aurora'

interface SettingsScreenProps {
  settings: AppSettings
  cloudUser: CloudUser | null
  savedFacesCount: number
  onUpdateSettings: (patch: Partial<AppSettings>) => void
  onDeleteSavedFaces: () => Promise<void>
  onBack: () => void
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string
  description: string
  checked: boolean
  onChange: (next: boolean) => void
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div>
        <div className="text-sm font-medium text-white">{label}</div>
        <div className="mt-0.5 text-[11px] leading-snug text-slate-400">{description}</div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
          checked ? 'bg-[#38BDF8]' : 'bg-[#1e2d4a]'
        }`}
      >
        <span
          className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-transform ${
            checked ? 'left-6' : 'left-1'
          }`}
        />
      </button>
    </div>
  )
}

export function SettingsScreen({
  settings,
  cloudUser,
  savedFacesCount,
  onUpdateSettings,
  onDeleteSavedFaces,
  onBack,
}: SettingsScreenProps) {
  const [authBusy, setAuthBusy] = useState(false)
  const [authError, setAuthError] = useState('')
  const [deletedBanner, setDeletedBanner] = useState(false)

  const handleGoogleSignIn = async () => {
    setAuthError('')
    setAuthBusy(true)
    try {
      await signInWithGoogle()
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in could not be completed.')
    } finally {
      setAuthBusy(false)
    }
  }

  const handleDeleteFaces = async () => {
    await onDeleteSavedFaces()
    setDeletedBanner(true)
    window.setTimeout(() => setDeletedBanner(false), 2400)
  }

  return (
    <div className="flex h-[100dvh] w-full flex-col bg-[#070D1A] text-white">
      <header className="flex shrink-0 items-center gap-3 border-b border-white/8 bg-[#0E172A]/90 px-4 pt-safe pb-3 backdrop-blur-md">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to camera"
          className="flex h-9 w-9 items-center justify-center rounded-full bg-[#142038] text-white transition hover:text-[#38BDF8]"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
        </button>
        <div>
          <h1 className="font-display text-lg font-semibold">Settings</h1>
          <p className="text-[11px] text-slate-400">Capture smarter, stay private</p>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto px-4 py-5 pb-safe">
        <div className="mx-auto max-w-lg space-y-5">
          {/* Capture Quality */}
          <section className="rounded-3xl border border-white/8 bg-[#0E172A] p-4">
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
              Capture Quality
            </h2>
            <div className="space-y-4">
              <div>
                <div className="mb-2 text-xs font-medium text-slate-200">Photo quality</div>
                <div className="grid grid-cols-3 gap-2">
                  {(['high', 'balanced', 'compact'] as PhotoQuality[]).map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => onUpdateSettings({ photoQuality: q })}
                      className={`rounded-xl py-2 text-xs font-semibold capitalize transition ${
                        settings.photoQuality === q
                          ? 'bg-[#38BDF8] text-[#070D1A]'
                          : 'bg-[#142038] text-slate-300 hover:text-white'
                      }`}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-2 text-xs font-medium text-slate-200">Video quality</div>
                <div className="grid grid-cols-3 gap-2">
                  {(['1080p', '720p', '480p'] as VideoQuality[]).map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => onUpdateSettings({ videoQuality: q })}
                      className={`rounded-xl py-2 text-xs font-semibold transition ${
                        settings.videoQuality === q
                          ? 'bg-[#38BDF8] text-[#070D1A]'
                          : 'bg-[#142038] text-slate-300 hover:text-white'
                      }`}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* AI & Assistance */}
          <section className="divide-y divide-white/6 rounded-3xl border border-white/8 bg-[#0E172A] px-4 py-2">
            <ToggleRow
              label="Grid lines"
              description="Rule-of-thirds overlay in the viewfinder"
              checked={settings.gridEnabled}
              onChange={(gridEnabled) => onUpdateSettings({ gridEnabled })}
            />
            <ToggleRow
              label="Web Speech voice cues"
              description="Speak short pose lock and capture confirmations"
              checked={settings.voiceCuesEnabled}
              onChange={(voiceCuesEnabled) => onUpdateSettings({ voiceCuesEnabled })}
            />
            <ToggleRow
              label="Shutter sound & haptics"
              description="Subtle audio click and gentle tap feedback"
              checked={settings.soundCuesEnabled}
              onChange={(val) =>
                onUpdateSettings({ soundCuesEnabled: val, hapticsEnabled: val })
              }
            />
            <ToggleRow
              label="Auto-capture on emotion"
              description="Automatically snap sharp candid smiles and laughs in Auto mode"
              checked={settings.autoCaptureOnEmotion}
              onChange={(autoCaptureOnEmotion) =>
                onUpdateSettings({ autoCaptureOnEmotion })
              }
            />
            <div className="py-3.5">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-medium text-white">Emotion sensitivity</span>
                <span className="font-mono text-[#38BDF8]">
                  {settings.emotionSensitivity.toFixed(2)}
                </span>
              </div>
              <input
                type="range"
                min={0.3}
                max={0.9}
                step={0.05}
                value={settings.emotionSensitivity}
                onChange={(e) =>
                  onUpdateSettings({ emotionSensitivity: parseFloat(e.target.value) })
                }
                className="aurora-slider"
                aria-label="Emotion sensitivity"
              />
              <div className="mt-1.5 flex justify-between text-[10px] text-slate-500">
                <span>Selective (0.3)</span>
                <span>Sensitive (0.9)</span>
              </div>
            </div>
          </section>

          {/* Optional Cloud Sync (Single-card Google Sign-In) */}
          <section className="rounded-3xl border border-white/8 bg-[#0E172A] p-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#142038] text-[#38BDF8]">
                <Cloud className="h-5 w-5" strokeWidth={1.75} />
              </div>
              <div className="flex-1">
                <h2 className="text-sm font-semibold text-white">Optional Cloud Sync</h2>
                <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">
                  {isFirebaseConfigured
                    ? 'Sign in with Google to sync capture metadata and preferences privately via Firestore.'
                    : 'Running in 100% local IndexedDB mode. Add VITE_FIREBASE_* keys to enable optional Google sign-in sync.'}
                </p>

                {authError && (
                  <p className="mt-2 text-[11px] text-rose-400">{authError}</p>
                )}

                {isFirebaseConfigured && (
                  <div className="mt-3">
                    {cloudUser ? (
                      <div className="flex items-center justify-between rounded-2xl bg-[#142038] px-3 py-2">
                        <div className="truncate text-xs text-slate-200">
                          {cloudUser.displayName || cloudUser.email}
                        </div>
                        <button
                          type="button"
                          onClick={() => void signOutCloud()}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-300 hover:text-white"
                        >
                          <LogOut className="h-3.5 w-3.5" />
                          Sign out
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={authBusy}
                        onClick={() => void handleGoogleSignIn()}
                        className="rounded-full bg-[#142038] px-4 py-2 text-xs font-semibold text-[#38BDF8] ring-1 ring-[#38BDF8]/35 transition hover:bg-[#38BDF8]/15 disabled:opacity-50"
                      >
                        {authBusy ? 'Signing in…' : 'Sign in with Google'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Privacy Guarantee + Delete Saved Faces */}
          <section className="rounded-3xl border border-[#34D399]/20 bg-[#0E172A] p-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#34D399]/12 text-[#34D399]">
                <ShieldCheck className="h-5 w-5" strokeWidth={1.75} />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-white">100% On-Device AI Privacy</h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  All face landmarks, blendshape emotions, pose wireframes, and scene scoring execute locally in your browser via WebAssembly/WebGL. Zero images or videos are uploaded externally.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleDeleteFaces()}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-full border border-rose-500/30 bg-rose-500/10 py-2.5 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20"
            >
              <Trash2 className="h-4 w-4" strokeWidth={1.75} />
              {deletedBanner
                ? 'Saved faces cleared'
                : `Delete Saved Faces (${savedFacesCount})`}
            </button>
          </section>
        </div>
      </main>
    </div>
  )
}
