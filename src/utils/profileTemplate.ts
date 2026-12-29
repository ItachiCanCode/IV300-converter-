import {
  buildPipelinePreview,
  computeTargetDimensions,
  DEFAULT_CONFIG,
  type WorkbenchConfig,
} from './iv300Logic';

export const PROFILE_SCHEMA_ID = 'iv300-ffmpeg-profile/v1';

export interface Iv300ProfileTemplate {
  schema: typeof PROFILE_SCHEMA_ID;
  appVersion: '2.7.0';
  name: string;
  description: string;
  exportedAt: string;
  target: {
    resolution: string;
    width: number;
    height: number;
    container: 'matroska';
    videoCodec: 'h264_nvenc' | 'libx264';
    videoProfile: 'High@L4.1' | 'High@L4.2';
    audioSummary: string;
  };
  config: WorkbenchConfig;
  pipelines: {
    primary: string;
    commands: Record<string, string>;
  };
}

function formatAudioSummary(config: WorkbenchConfig): string {
  if (config.audioMode === 'Keep original') return 'Audio Copy';
  const shortFmt =
    config.audioFormat === 'Dolby Digital'
      ? 'AC-3'
      : config.audioFormat === 'Dolby Digital Plus'
      ? 'E-AC-3'
      : 'DTS';
  return `${shortFmt} 5.1 · ${config.audioBitrate}`;
}

export function slugifyProfileFilename(name: string): string {
  const clean = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `${clean || 'iv300-profile'}.iv300.json`;
}

export function buildProfileTemplate(
  config: WorkbenchConfig,
  meta?: { name?: string; description?: string }
): Iv300ProfileTemplate {
  const dims = computeTargetDimensions(config.srcWidth, config.srcHeight, config.scaleMode);
  const pipelines = buildPipelinePreview(config);
  const primary = pipelines.find((p) => p.available) ?? pipelines[pipelines.length - 1];
  const commands: Record<string, string> = {};
  for (const p of pipelines) {
    commands[p.name] = p.command;
  }

  const encoderShort = config.encoder === 'NVIDIA NVENC' ? 'NVENC' : 'x264';
  const defaultName = `HT-IV300 ${encoderShort} CQ${config.quality}`;
  const defaultDesc = `${dims.width}×${dims.height} H.264 ${config.srcFps > 30.05 ? 'High@L4.2' : 'High@L4.1'} · ${formatAudioSummary(config)}${config.tonemapHdr ? ' · HDR→SDR' : ''}`;

  return {
    schema: PROFILE_SCHEMA_ID,
    appVersion: '2.7.0',
    name: (meta?.name || '').trim() || defaultName,
    description: (meta?.description || '').trim() || defaultDesc,
    exportedAt: new Date().toISOString(),
    target: {
      resolution: `${dims.width}×${dims.height}`,
      width: dims.width,
      height: dims.height,
      container: 'matroska',
      videoCodec: config.encoder === 'NVIDIA NVENC' ? 'h264_nvenc' : 'libx264',
      videoProfile: config.srcFps > 30.05 ? 'High@L4.2' : 'High@L4.1',
      audioSummary: formatAudioSummary(config),
    },
    config: { ...config },
    pipelines: {
      primary: primary.name,
      commands,
    },
  };
}

export function serializeProfileTemplate(template: Iv300ProfileTemplate): string {
  return JSON.stringify(template, null, 2);
}

export function downloadProfileTemplate(template: Iv300ProfileTemplate): string {
  const filename = slugifyProfileFilename(template.name);
  const blob = new Blob([serializeProfileTemplate(template)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  return filename;
}

function pickEnum<T extends string>(raw: unknown, allowed: readonly T[], fallback: T): T {
  return typeof raw === 'string' && (allowed as readonly string[]).includes(raw)
    ? (raw as T)
    : fallback;
}

function clampNum(raw: unknown, min: number, max: number, fallback: number): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function pickBool(raw: unknown, fallback: boolean): boolean {
  return typeof raw === 'boolean' ? raw : fallback;
}

export function parseProfileTemplateJson(rawJson: string): {
  ok: true;
  name: string;
  description: string;
  config: WorkbenchConfig;
} | {
  ok: false;
  error: string;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'Invalid JSON syntax.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Profile must be a JSON object.' };
  }

  const obj = parsed as Record<string, unknown>;
  const rawCfg = (obj.config && typeof obj.config === 'object' && !Array.isArray(obj.config)
    ? obj.config
    : obj) as Record<string, unknown>;

  const hasKnownKey =
    'encoder' in rawCfg ||
    'quality' in rawCfg ||
    'audioFormat' in rawCfg ||
    'scaleMode' in rawCfg;

  if (!hasKnownKey) {
    return { ok: false, error: 'Missing IV300 FFmpeg conversion settings in JSON.' };
  }

  const config: WorkbenchConfig = {
    encoder: pickEnum(rawCfg.encoder, ['NVIDIA NVENC', 'CPU x264'] as const, DEFAULT_CONFIG.encoder),
    preset: pickEnum(rawCfg.preset, ['Fast', 'Balanced', 'Best'] as const, DEFAULT_CONFIG.preset),
    quality: Math.round(clampNum(rawCfg.quality, 14, 30, DEFAULT_CONFIG.quality)),
    scaleMode: pickEnum(rawCfg.scaleMode, ['Max 1080p', 'Always 1080p'] as const, DEFAULT_CONFIG.scaleMode),
    tonemapHdr: pickBool(rawCfg.tonemapHdr, DEFAULT_CONFIG.tonemapHdr),
    deinterlace: pickBool(rawCfg.deinterlace, DEFAULT_CONFIG.deinterlace),
    sharpen: pickBool(rawCfg.sharpen, DEFAULT_CONFIG.sharpen),
    audioMode: pickEnum(
      rawCfg.audioMode,
      ['Keep original', 'Convert', 'Convert and keep the original'] as const,
      DEFAULT_CONFIG.audioMode
    ),
    audioFormat: pickEnum(
      rawCfg.audioFormat,
      ['Dolby Digital', 'Dolby Digital Plus', 'DTS'] as const,
      DEFAULT_CONFIG.audioFormat
    ),
    audioBitrate: pickEnum(rawCfg.audioBitrate, ['Standard', 'Maximum'] as const, DEFAULT_CONFIG.audioBitrate),
    upmixStereo: pickBool(rawCfg.upmixStereo, DEFAULT_CONFIG.upmixStereo),
    upmixMode: pickEnum(rawCfg.upmixMode, ['Off', 'Cinema 5.1', 'Ambient Wide'] as const, DEFAULT_CONFIG.upmixMode),
    dialogueBoost: pickEnum(rawCfg.dialogueBoost, ['Off', '+3 dB', '+6 dB'] as const, DEFAULT_CONFIG.dialogueBoost),
    nightMode: pickBool(rawCfg.nightMode, DEFAULT_CONFIG.nightMode),
    bassBoost: pickBool(rawCfg.bassBoost, DEFAULT_CONFIG.bassBoost),
    audioDelayMs: Math.round(clampNum(rawCfg.audioDelayMs, -5000, 5000, DEFAULT_CONFIG.audioDelayMs)),
    subtitleMode: pickEnum(
      rawCfg.subtitleMode,
      ['Keep + Add external', 'Burn in'] as const,
      DEFAULT_CONFIG.subtitleMode
    ),
    plexLayout: pickBool(rawCfg.plexLayout, DEFAULT_CONFIG.plexLayout),
    srcWidth: Math.round(clampNum(rawCfg.srcWidth, 320, 7680, DEFAULT_CONFIG.srcWidth)),
    srcHeight: Math.round(clampNum(rawCfg.srcHeight, 240, 4320, DEFAULT_CONFIG.srcHeight)),
    srcFps: clampNum(rawCfg.srcFps, 15, 120, DEFAULT_CONFIG.srcFps),
    srcHdr: pickBool(rawCfg.srcHdr, DEFAULT_CONFIG.srcHdr),
  };

  return {
    ok: true,
    name: typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : 'Imported Profile',
    description: typeof obj.description === 'string' ? obj.description.trim() : '',
    config,
  };
}
