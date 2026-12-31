# Aurora AI Camera

**Capture Smarter. Live Better.**

A mobile-first browser camera app and installable PWA featuring real-time wireframe pose alignment and candid emotion auto-capture — built with 100% on-device AI processing.

## Tech Stack

- **UI & Build:** React 19, TypeScript, Vite 8, Tailwind CSS v4, `lucide-react`
- **On-Device AI:** `@mediapipe/tasks-vision` (Pose Landmarker + Face Landmarker with blendshapes)
- **Local Storage:** IndexedDB via `idb`
- **Optional Cloud Sync:** Firebase Auth (Google Sign-In) + Firestore metadata sync

## Features

- **Locked Mobile Camera Shell (`100dvh`)** — Layered live `<video>` feed, top controls (flash/torch, grid, flip, settings), zoom pills (`1×` / `1.5×` / `2×`), mode switcher (`PHOTO` | `VIDEO` | `AUTO` | `POSE ALIGN`), and shutter row with progress ring.
- **Real-Time Pose Outline & Alignment** — 5 selectable parametric SVG/Canvas wireframe templates (no static pose photos). Computes live alignment percentage and shifts accent glow from cyan (`#38BDF8`) to soft green (`#34D399`) on lock.
- **Scene Analysis & Emotion Auto-Capture** — Throttled offscreen canvas analyzer (~6 fps) for exposure, Laplacian sharpness, and stability, paired with blendshape detection (`Genuine Laugh`, `Candid Smile`, `Calm`) and an anti-spam shutter gate (3 consecutive ticks, cooldown, max shots, adjustable sensitivity).
- **Full Workflow** — Onboarding, Auto Settings slide-up sheet (Exposure/Focus/WB with hardware constraints & software fallback), Auto Shoot Review, Photo Editor (before/after split compare, one-tap AI Enhance, filters), Gallery (`Photos`, `Videos`, `People`), and Settings.

## Privacy & Local-First Storage

All face landmarks, blendshape emotion scores, pose wireframes, and scene scoring execute strictly inside your browser via WebAssembly/WebGL. Zero images or videos are uploaded externally. Captures, videos, settings, and optional geometric face vectors stay locally in **IndexedDB**, with a one-tap **Delete Saved Faces** action in Settings.

## Local Development

```bash
npm install
npm run dev
```

Verify types, lint, and production bundle:

```bash
npx tsc -b --noEmit
npm run lint
npm run build
```

## Optional Firebase Setup

Aurora runs in **100% local IndexedDB mode** when Firebase environment variables are unset. To enable optional Google Sign-In and private metadata-only sync:

1. Copy `.env.example` to `.env.local` and fill in your Firebase web app config:

```env
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_STORAGE_BUCKET=
VITE_FIREBASE_MESSAGING_SENDER_ID=
VITE_FIREBASE_APP_ID=
```

2. Deploy the included strict production Firestore security rules (`request.auth.uid == userId`, default deny):

```bash
firebase deploy --only firestore:rules
```

Never commit `.env` or `.env.local` — both are excluded in `.gitignore`.

## Deploy to Vercel

This project includes `vercel.json` with Vite SPA rewrites, `Permissions-Policy` headers for `camera=(self)` and `microphone=(self)`, and service worker cache rules.

1. Push the repository to GitHub and import it in **Vercel**.
2. Keep the default **Vite** preset:
   - Build Command: `npm run build`
   - Output Directory: `dist`
3. *(Optional)* Add your `VITE_FIREBASE_*` variables under **Project Settings → Environment Variables**.
4. Deploy — or run directly from the CLI:

```bash
npx vercel --prod
```
