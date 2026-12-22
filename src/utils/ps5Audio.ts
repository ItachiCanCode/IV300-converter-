export type Ps5SoundEvent =
  | 'nav'
  | 'select'
  | 'back'
  | 'start'
  | 'complete'
  | 'error'
  | 'startup';

export interface UiToneSpec {
  freqStart: number;
  freqEnd: number;
  duration: number;
  volume: number;
  harmonics?: readonly number[];
  stepDelay?: number;
}

/**
 * Original synthesized Web Audio API UI feedback chimes.
 * Zero external or copyrighted audio files.
 */
export const UI_CHIME_SPECS: Record<Ps5SoundEvent, UiToneSpec> = {
  nav: { freqStart: 820, freqEnd: 960, duration: 0.055, volume: 0.045 },
  select: { freqStart: 660, freqEnd: 990, duration: 0.12, volume: 0.065, harmonics: [1.5], stepDelay: 0.04 },
  back: { freqStart: 580, freqEnd: 390, duration: 0.11, volume: 0.055 },
  start: { freqStart: 440, freqEnd: 440, duration: 0.24, volume: 0.065, harmonics: [1.5, 2.0], stepDelay: 0.065 },
  complete: { freqStart: 523.25, freqEnd: 523.25, duration: 0.32, volume: 0.065, harmonics: [1.26, 1.5, 2.0], stepDelay: 0.075 },
  error: { freqStart: 300, freqEnd: 225, duration: 0.18, volume: 0.07, harmonics: [0.75], stepDelay: 0.1 },
  startup: { freqStart: 392, freqEnd: 392, duration: 0.36, volume: 0.055, harmonics: [1.5, 2.0], stepDelay: 0.085 },
};

const STORAGE_KEY = 'iv300.uiSfxEnabled';
const LEGACY_STORAGE_KEY = 'iv300.ps5SfxEnabled';

let sfxEnabled = true;
try {
  if (typeof window !== 'undefined' && window.localStorage) {
    const saved =
      window.localStorage.getItem(STORAGE_KEY) ??
      window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (saved === 'false') {
      sfxEnabled = false;
    }
  }
} catch {
  // Ignore blocked storage environments
}

let audioCtx: AudioContext | null = null;
let lastNavTimestamp = 0;
let preloadBound = false;

export function resolveUiChime(event: Ps5SoundEvent): UiToneSpec {
  return UI_CHIME_SPECS[event];
}

export function isPs5SfxEnabled(): boolean {
  return sfxEnabled;
}

export function setPs5SfxEnabled(next: boolean): boolean {
  sfxEnabled = next;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, next ? 'true' : 'false');
    }
  } catch {
    // Ignore blocked storage environments
  }
  if (next) {
    void playPs5Sound('startup');
  }
  return sfxEnabled;
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    audioCtx = new Ctor();
  }
  return audioCtx;
}

/**
 * Warm AudioContext on the first user gesture for zero-latency synthesized chimes.
 */
export function preloadPs5Audio(): () => void {
  if (typeof window === 'undefined' || preloadBound) return () => {};
  preloadBound = true;

  const detach = () => {
    window.removeEventListener('pointerdown', warmOnGesture);
    window.removeEventListener('keydown', warmOnGesture);
    preloadBound = false;
  };

  const warmOnGesture = () => {
    detach();
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
  };

  window.addEventListener('pointerdown', warmOnGesture, { once: true, passive: true });
  window.addEventListener('keydown', warmOnGesture, { once: true, passive: true });

  return detach;
}

function triggerTone(
  ctx: AudioContext,
  startAt: number,
  freqStart: number,
  freqEnd: number,
  duration: number,
  volume: number
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freqStart, startAt);
  if (freqEnd !== freqStart) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), startAt + duration);
  }

  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.linearRampToValueAtTime(volume, startAt + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.onended = () => {
    try {
      osc.disconnect();
      gain.disconnect();
    } catch {
      // Ignore already-disconnected nodes
    }
  };
  osc.start(startAt);
  osc.stop(startAt + duration + 0.01);
}

export async function playPs5Sound(event: Ps5SoundEvent): Promise<void> {
  if (!sfxEnabled) return;

  if (event === 'nav') {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - lastNavTimestamp < 42) {
      return;
    }
    lastNavTimestamp = nowMs;
  }

  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    if (!sfxEnabled) return;

    const spec = resolveUiChime(event);
    const t0 = ctx.currentTime;
    triggerTone(ctx, t0, spec.freqStart, spec.freqEnd, spec.duration, spec.volume);

    if (spec.harmonics && spec.stepDelay) {
      spec.harmonics.forEach((mult, idx) => {
        const at = t0 + spec.stepDelay! * (idx + 1);
        triggerTone(
          ctx,
          at,
          spec.freqStart * mult,
          spec.freqEnd * mult,
          spec.duration * 0.92,
          spec.volume * Math.max(0.45, 0.85 - idx * 0.14)
        );
      });
    }
  } catch {
    // Ignore autoplay/headless audio constraints safely
  }
}
