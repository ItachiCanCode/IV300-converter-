import { DEFAULT_CONFIG, type WorkbenchConfig } from './iv300Logic';

export const STORAGE_KEYS = {
  desktopConfig: 'iv300.desktopConfig.v1',
  vfdPrefs: 'iv300.vfdPrefs.v1',
  batchQueue: 'iv300.batchQueue.v1',
} as const;

export interface StoredVfdPrefs {
  vizMode: 'spectrum' | 'waveform';
  bandFocus: 'all' | 'sub' | 'mid' | 'high' | 'custom';
  bandGains: { sub: number; mid: number; high: number };
  gainPreset: 0.7 | 1.0 | 1.35;
  peakHoldMode: 'decay' | 'latch' | 'off';
}

export interface StoredQueueItem {
  id: string;
  filename: string;
  sizeBytes: number;
  container: string;
  sourceLabel: string;
  progress: number;
  status: 'converting' | 'queued' | 'completed' | 'paused' | 'failed';
  errorReason?: string;
  width?: number;
  height?: number;
  durationSec?: number;
  metadataNote?: string;
}

function safeReadJson(key: string): unknown {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function safeWriteJson(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Quota exceeded or private browsing — fail silently
  }
}

function clampNumber(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

function pickOne<T extends string>(val: unknown, allowed: readonly T[], fallback: T): T {
  return typeof val === 'string' && (allowed as readonly string[]).includes(val)
    ? (val as T)
    : fallback;
}

export function loadDesktopConfig(fallback: WorkbenchConfig = DEFAULT_CONFIG): WorkbenchConfig {
  const parsed = safeReadJson(STORAGE_KEYS.desktopConfig);
  if (!parsed || typeof parsed !== 'object') return fallback;
  const o = parsed as Record<string, unknown>;
  return {
    encoder: pickOne(o.encoder, ['NVIDIA NVENC', 'CPU x264'] as const, fallback.encoder),
    preset: pickOne(o.preset, ['Fast', 'Balanced', 'Best'] as const, fallback.preset),
    quality: Math.round(clampNumber(o.quality, 14, 30, fallback.quality)),
    scaleMode: pickOne(o.scaleMode, ['Max 1080p', 'Always 1080p'] as const, fallback.scaleMode),
    tonemapHdr: typeof o.tonemapHdr === 'boolean' ? o.tonemapHdr : fallback.tonemapHdr,
    deinterlace: typeof o.deinterlace === 'boolean' ? o.deinterlace : fallback.deinterlace,
    sharpen: typeof o.sharpen === 'boolean' ? o.sharpen : fallback.sharpen,
    audioMode: pickOne(
      o.audioMode,
      ['Keep original', 'Convert', 'Convert and keep the original'] as const,
      fallback.audioMode
    ),
    audioFormat: pickOne(
      o.audioFormat,
      ['Dolby Digital', 'Dolby Digital Plus', 'DTS'] as const,
      fallback.audioFormat
    ),
    audioBitrate: pickOne(o.audioBitrate, ['Standard', 'Maximum'] as const, fallback.audioBitrate),
    upmixStereo: typeof o.upmixStereo === 'boolean' ? o.upmixStereo : fallback.upmixStereo,
    upmixMode: pickOne(o.upmixMode, ['Off', 'Cinema 5.1', 'Ambient Wide'] as const, fallback.upmixMode),
    dialogueBoost: pickOne(o.dialogueBoost, ['Off', '+3 dB', '+6 dB'] as const, fallback.dialogueBoost),
    nightMode: typeof o.nightMode === 'boolean' ? o.nightMode : fallback.nightMode,
    bassBoost: typeof o.bassBoost === 'boolean' ? o.bassBoost : fallback.bassBoost,
    audioDelayMs: Math.round(clampNumber(o.audioDelayMs, -5000, 5000, fallback.audioDelayMs)),
    subtitleMode: pickOne(
      o.subtitleMode,
      ['Keep + Add external', 'Burn in'] as const,
      fallback.subtitleMode
    ),
    plexLayout: typeof o.plexLayout === 'boolean' ? o.plexLayout : fallback.plexLayout,
    srcWidth: Math.round(clampNumber(o.srcWidth, 320, 7680, fallback.srcWidth)),
    srcHeight: Math.round(clampNumber(o.srcHeight, 240, 4320, fallback.srcHeight)),
    srcFps: clampNumber(o.srcFps, 12, 120, fallback.srcFps),
    srcHdr: typeof o.srcHdr === 'boolean' ? o.srcHdr : fallback.srcHdr,
  };
}

export function saveDesktopConfig(config: WorkbenchConfig): void {
  safeWriteJson(STORAGE_KEYS.desktopConfig, config);
}

export function loadVfdPrefs(fallback: StoredVfdPrefs): StoredVfdPrefs {
  const parsed = safeReadJson(STORAGE_KEYS.vfdPrefs);
  if (!parsed || typeof parsed !== 'object') return fallback;
  const o = parsed as Record<string, unknown>;
  const gainsObj =
    o.bandGains && typeof o.bandGains === 'object'
      ? (o.bandGains as Record<string, unknown>)
      : {};
  const gainCandidate = o.gainPreset;
  const gainPreset: 0.7 | 1.0 | 1.35 =
    gainCandidate === 0.7 || gainCandidate === 1.0 || gainCandidate === 1.35
      ? gainCandidate
      : fallback.gainPreset;
  return {
    vizMode: pickOne(o.vizMode, ['spectrum', 'waveform'] as const, fallback.vizMode),
    bandFocus: pickOne(
      o.bandFocus,
      ['all', 'sub', 'mid', 'high', 'custom'] as const,
      fallback.bandFocus
    ),
    bandGains: {
      sub: clampNumber(gainsObj.sub, 0, 1.5, fallback.bandGains.sub),
      mid: clampNumber(gainsObj.mid, 0, 1.5, fallback.bandGains.mid),
      high: clampNumber(gainsObj.high, 0, 1.5, fallback.bandGains.high),
    },
    gainPreset,
    peakHoldMode: pickOne(
      o.peakHoldMode,
      ['decay', 'latch', 'off'] as const,
      fallback.peakHoldMode
    ),
  };
}

export function saveVfdPrefs(prefs: StoredVfdPrefs): void {
  safeWriteJson(STORAGE_KEYS.vfdPrefs, prefs);
}

export function loadBatchQueue(fallback: readonly StoredQueueItem[]): StoredQueueItem[] {
  const parsed = safeReadJson(STORAGE_KEYS.batchQueue);
  if (!Array.isArray(parsed)) return fallback.map((it) => ({ ...it }));
  const valid: StoredQueueItem[] = [];
  for (const raw of parsed) {
    if (!raw || typeof raw !== 'object') continue;
    const o = raw as Record<string, unknown>;
    if (typeof o.id !== 'string' || typeof o.filename !== 'string') continue;
    valid.push({
      id: o.id,
      filename: o.filename.slice(0, 260),
      sizeBytes: Math.max(0, Math.round(clampNumber(o.sizeBytes, 0, 5e12, 0))),
      container: typeof o.container === 'string' ? o.container.slice(0, 8) : 'VIDEO',
      sourceLabel: typeof o.sourceLabel === 'string' ? o.sourceLabel.slice(0, 40) : 'Media',
      progress: clampNumber(o.progress, 0, 100, 0),
      status: pickOne(
        o.status,
        ['converting', 'queued', 'completed', 'paused', 'failed'] as const,
        'queued'
      ),
      errorReason: typeof o.errorReason === 'string' ? o.errorReason.slice(0, 160) : undefined,
      width:
        typeof o.width === 'number' && Number.isFinite(o.width) && o.width > 0
          ? Math.round(o.width)
          : undefined,
      height:
        typeof o.height === 'number' && Number.isFinite(o.height) && o.height > 0
          ? Math.round(o.height)
          : undefined,
      durationSec:
        typeof o.durationSec === 'number' && Number.isFinite(o.durationSec) && o.durationSec > 0
          ? o.durationSec
          : undefined,
      metadataNote:
        typeof o.metadataNote === 'string' ? o.metadataNote.slice(0, 80) : undefined,
    });
  }
  return valid;
}

export function saveBatchQueue(items: readonly StoredQueueItem[]): void {
  safeWriteJson(STORAGE_KEYS.batchQueue, items);
}
