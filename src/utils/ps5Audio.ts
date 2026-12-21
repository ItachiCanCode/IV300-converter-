export type Ps5SoundEvent =
  | 'nav'
  | 'select'
  | 'back'
  | 'start'
  | 'complete'
  | 'error'
  | 'startup';

export interface Ps5SoundSlice {
  offset: number;
  duration: number;
  volume: number;
}

export const PS5_AUDIO_URL =
  './assets/aistudio/ALL_PS5_SOUNDS__STRAIGHT_PURE___DOWNLOAD_IN_DESC__128k_3ab9fbe7.mp3';

export const PS5_SOUND_SLICES: Record<Ps5SoundEvent, Ps5SoundSlice> = {
  nav: { offset: 1.06, duration: 0.382, volume: 0.72 },
  select: { offset: 6.551, duration: 0.678, volume: 0.78 },
  back: { offset: 9.298, duration: 0.862, volume: 0.44 },
  start: { offset: 2.921, duration: 0.994, volume: 0.3 },
  complete: { offset: 4.73, duration: 1.12, volume: 0.36 },
  error: { offset: 11.149, duration: 0.832, volume: 0.45 },
  startup: { offset: 16.99, duration: 0.752, volume: 0.85 },
};

const STORAGE_KEY = 'iv300.ps5SfxEnabled';

let sfxEnabled = true;
try {
  if (typeof window !== 'undefined' && window.localStorage) {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'false') {
      sfxEnabled = false;
    }
  }
} catch {
  // Ignore blocked storage environments
}

let audioCtx: AudioContext | null = null;
let rawAudioPromise: Promise<ArrayBuffer | null> | null = null;
let decodedBuffer: AudioBuffer | null = null;
let decodePromise: Promise<AudioBuffer | null> | null = null;
let lastNavTimestamp = 0;
let preloadBound = false;

export function resolvePs5Slice(event: Ps5SoundEvent): Ps5SoundSlice {
  return PS5_SOUND_SLICES[event];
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

function fetchRawAudio(): Promise<ArrayBuffer | null> {
  if (!rawAudioPromise) {
    rawAudioPromise = fetch(PS5_AUDIO_URL, { cache: 'force-cache' })
      .then((res) => {
        if (!res.ok) {
          rawAudioPromise = null;
          return null;
        }
        return res.arrayBuffer();
      })
      .catch(() => {
        rawAudioPromise = null;
        return null;
      });
  }
  return rawAudioPromise;
}

async function ensureBuffer(ctx: AudioContext): Promise<AudioBuffer | null> {
  if (decodedBuffer) return decodedBuffer;
  if (!decodePromise) {
    decodePromise = (async () => {
      try {
        const arr = await fetchRawAudio();
        if (!arr) {
          decodePromise = null;
          return null;
        }
        const buf = await ctx.decodeAudioData(arr.slice(0));
        decodedBuffer = buf;
        return buf;
      } catch {
        decodePromise = null;
        return null;
      }
    })();
  }
  return decodePromise;
}

/**
 * Eagerly prefetch PS5 MP3 bytes on load and warm AudioContext on first user gesture
 * so the very first click plays with sub-millisecond latency.
 */
export function preloadPs5Audio(): () => void {
  if (typeof window === 'undefined') return () => {};
  void fetchRawAudio();
  if (preloadBound) return () => {};
  preloadBound = true;

  const detach = () => {
    window.removeEventListener('pointerdown', warmOnGesture);
    window.removeEventListener('keydown', warmOnGesture);
    preloadBound = false;
  };

  const warmOnGesture = () => {
    detach();
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().then(() => ensureBuffer(ctx)).catch(() => {});
    } else {
      void ensureBuffer(ctx);
    }
  };

  window.addEventListener('pointerdown', warmOnGesture, { once: true, passive: true });
  window.addEventListener('keydown', warmOnGesture, { once: true, passive: true });

  return detach;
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
    const buf = await ensureBuffer(ctx);
    if (!buf || !sfxEnabled) return;

    const slice = resolvePs5Slice(event);
    const maxDur = Math.max(0.05, buf.duration - slice.offset);
    const playDur = Math.min(slice.duration, maxDur);
    if (playDur <= 0.05) return;

    const source = ctx.createBufferSource();
    source.buffer = buf;

    const gain = ctx.createGain();
    const t0 = ctx.currentTime;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(slice.volume, t0 + 0.004);
    gain.gain.setValueAtTime(slice.volume, t0 + Math.max(0.01, playDur - 0.03));
    gain.gain.linearRampToValueAtTime(0.0001, t0 + playDur);

    source.connect(gain);
    gain.connect(ctx.destination);
    source.onended = () => {
      try {
        source.disconnect();
        gain.disconnect();
      } catch {
        // Ignore already-disconnected nodes
      }
    };
    source.start(t0, slice.offset, playDur);
  } catch {
    // Ignore autoplay/headless decode constraints safely
  }
}
