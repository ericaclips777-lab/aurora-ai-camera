import { useState } from 'react'
import { ArrowRight, Scan, ShieldCheck, Smile } from 'lucide-react'
import { AuroraLogo } from '../AuroraLogo'

interface OnboardingScreenProps {
  onGetStarted: () => void
}

const HIGHLIGHTS = [
  {
    icon: Scan,
    title: 'Real-Time Pose Alignment',
    description:
      'Minimal glowing wireframe guides match your posture directly on the live feed — no clutter, no static sample photos.',
    accent: '#38BDF8',
  },
  {
    icon: Smile,
    title: 'Candid Emotion Auto-Capture',
    description:
      'On-device blendshape and sharpness analysis snaps natural smiles and laughs only when framing is crisp and steady.',
    accent: '#34D399',
  },
  {
    icon: ShieldCheck,
    title: '100% Private On-Device AI',
    description:
      'Every frame, pose vector, and expression score runs strictly in your browser. Captures stay local in IndexedDB.',
    accent: '#38BDF8',
  },
] as const

export function OnboardingScreen({ onGetStarted }: OnboardingScreenProps) {
  const [activeIndex, setActiveIndex] = useState(0)
  const current = HIGHLIGHTS[activeIndex]
  const Icon = current.icon

  const handleNext = () => {
    if (activeIndex < HIGHLIGHTS.length - 1) {
      setActiveIndex((i) => i + 1)
    } else {
      onGetStarted()
    }
  }

  return (
    <div className="relative flex h-[100dvh] w-full flex-col justify-between overflow-hidden bg-[#070D1A] px-6 pt-safe pb-safe text-white">
      {/* Subtle ambient radial glow tailored to deep navy */}
      <div
        className="pointer-events-none absolute -top-28 left-1/2 h-80 w-80 -translate-x-1/2 rounded-full opacity-25 blur-3xl"
        style={{ background: 'radial-gradient(circle, #38BDF8 0%, transparent 70%)' }}
      />
      <div
        className="pointer-events-none absolute -bottom-24 right-0 h-72 w-72 rounded-full opacity-18 blur-3xl"
        style={{ background: 'radial-gradient(circle, #34D399 0%, transparent 70%)' }}
      />

      {/* Top Skip */}
      <div className="relative z-10 flex items-center justify-end pt-2">
        <button
          type="button"
          onClick={onGetStarted}
          className="rounded-full px-3 py-1.5 text-xs font-medium text-slate-400 transition hover:text-white"
        >
          Skip
        </button>
      </div>

      {/* Center Brand + Active Highlight */}
      <main className="relative z-10 mx-auto flex w-full max-w-sm flex-1 flex-col items-center justify-center text-center">
        <AuroraLogo size={68} className="mb-5 drop-shadow-[0_0_24px_rgba(56,189,248,0.28)]" />

        <h1 className="font-display text-3xl font-bold tracking-tight text-white">
          Aurora AI Camera
        </h1>
        <p className="mt-1.5 text-sm font-medium tracking-wide text-[#38BDF8]">
          Capture Smarter. Live Better.
        </p>

        {/* Clean Highlight Card */}
        <div
          key={activeIndex}
          className="animate-fade-in mt-9 w-full rounded-3xl border border-white/8 bg-[#0E172A]/90 p-6 text-left shadow-xl"
        >
          <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#142038] ring-1 ring-white/8">
            <Icon className="h-5 w-5" style={{ color: current.accent }} strokeWidth={1.75} />
          </div>
          <h2 className="font-display text-lg font-semibold text-white">
            {current.title}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-400">
            {current.description}
          </p>
        </div>

        {/* All 3 concise dot indicators */}
        <div className="mt-6 flex items-center gap-2" role="tablist" aria-label="Feature highlights">
          {HIGHLIGHTS.map((item, idx) => {
            const active = idx === activeIndex
            return (
              <button
                key={item.title}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={item.title}
                onClick={() => setActiveIndex(idx)}
                className={`h-2 rounded-full transition-all duration-200 ${
                  active ? 'w-7 bg-[#38BDF8]' : 'w-2 bg-slate-600 hover:bg-slate-500'
                }`}
              />
            )
          })}
        </div>
      </main>

      {/* Bottom CTA */}
      <footer className="relative z-10 mx-auto w-full max-w-sm pb-3">
        <button
          type="button"
          onClick={activeIndex === HIGHLIGHTS.length - 1 ? onGetStarted : handleNext}
          className="flex w-full items-center justify-center gap-2 rounded-full bg-[#38BDF8] py-3.5 text-sm font-semibold text-[#070D1A] shadow-[0_10px_30px_rgba(56,189,248,0.28)] transition hover:bg-[#7DD3FC] active:scale-[0.98]"
        >
          <span>{activeIndex === HIGHLIGHTS.length - 1 ? 'Get Started' : 'Continue'}</span>
          <ArrowRight className="h-4 w-4" strokeWidth={2} />
        </button>
        {activeIndex < HIGHLIGHTS.length - 1 ? (
          <button
            type="button"
            onClick={onGetStarted}
            className="mt-3 w-full py-1.5 text-xs font-medium text-slate-400 transition hover:text-slate-200"
          >
            Get Started directly
          </button>
        ) : (
          <p className="mt-3 text-center text-[11px] text-slate-500">
            Camera & mic permissions are requested only when entering the viewfinder.
          </p>
        )}
      </footer>
    </div>
  )
}
