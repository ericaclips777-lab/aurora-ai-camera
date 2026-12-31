let audioCtx: AudioContext | null = null

export function playShutterSound(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    if (!audioCtx) audioCtx = new AudioCtx()
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume()
    }

    const now = audioCtx.currentTime
    // Crisp soft mechanical camera shutter click (two brief filtered bursts)
    const osc = audioCtx.createOscillator()
    const gain = audioCtx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(1100, now)
    osc.frequency.exponentialRampToValueAtTime(190, now + 0.045)
    gain.gain.setValueAtTime(0.11, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055)
    osc.connect(gain)
    gain.connect(audioCtx.destination)
    osc.start(now)
    osc.stop(now + 0.06)
  } catch {
    // Audio playback optional
  }
}

export function triggerHaptic(ms = 22): void {
  try {
    if ('vibrate' in navigator) {
      navigator.vibrate(ms)
    }
  } catch {
    // Vibration API unsupported on some browsers
  }
}

let lastSpokenAt = 0
export function speakVoiceCue(text: string, minIntervalMs = 4200): void {
  try {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
    const now = Date.now()
    if (now - lastSpokenAt < minIntervalMs) return
    lastSpokenAt = now
    window.speechSynthesis.cancel()
    const utter = new SpeechSynthesisUtterance(text)
    utter.rate = 1.04
    utter.pitch = 1.0
    utter.volume = 0.72
    window.speechSynthesis.speak(utter)
  } catch {
    // Speech synthesis optional
  }
}
