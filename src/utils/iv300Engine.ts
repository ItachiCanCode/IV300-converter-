import {
  buildPipelinePreview,
  DEFAULT_CONFIG,
  parsePlexMediaName,
  type ParsedMediaName,
  type PipelinePreview,
  type WorkbenchConfig,
} from './iv300Logic';

export type DimensionRoundingMode = 'mod2' | 'mod8' | 'mod16';
export type FormulaModel = 'standard' | 'cinema' | 'conservative';
export type AudioGainRounding = 0.1 | 0.5 | 1;
export type DecimalPrecision = 0 | 1 | 2 | 3;
export type TargetLevelOverride = 'auto' | '4.0' | '4.1' | '4.2';
export type PipelineState = 'idle' | 'validating' | 'computing' | 'verified' | 'error';

export interface ExtendedWorkbenchConfig extends WorkbenchConfig {
  schemaVersion: 3;
  srcDurationMin: number;
  srcBitrateMbps: number;
  srcChannels: 2 | 6 | 8;
  containerFormat: 'mkv' | 'mp4';
  dimensionRounding: DimensionRoundingMode;
  precision: DecimalPrecision;
  targetLevelOverride: TargetLevelOverride;
  formulaModel: FormulaModel;
  audioGainRounding: AudioGainRounding;
}

export const DEFAULT_EXTENDED_CONFIG: ExtendedWorkbenchConfig = {
  ...DEFAULT_CONFIG,
  schemaVersion: 3,
  srcDurationMin: 124,
  srcBitrateMbps: 22.4,
  srcChannels: 6,
  containerFormat: 'mkv',
  dimensionRounding: 'mod2',
  precision: 2,
  targetLevelOverride: 'auto',
  formulaModel: 'standard',
  audioGainRounding: 0.5,
};

export interface PresetProfile {
  id: string;
  name: string;
  description: string;
  tags: string[];
  pinned: boolean;
  builtIn?: boolean;
  createdAt: string;
  updatedAt: string;
  formulaNotes: string;
  config: ExtendedWorkbenchConfig;
}

export interface ConversionLogEntry {
  id: string;
  timestamp: string;
  sourceName: string;
  outputPath: string;
  status: PipelineState;
  pipeline: string;
  summary: string;
  note: string;
  tags: string[];
  estimatedSizeMb: number;
  estimatedBitrateMbps: number;
  configSnapshot: ExtendedWorkbenchConfig;
}

export interface FormulaStep {
  label: string;
  formula: string;
  result: string;
  provenance: string;
}

export interface AuditWarning {
  id: string;
  severity: 'info' | 'warning' | 'error';
  title: string;
  detail: string;
  field?: string;
}

export interface ConversionMetrics {
  width: number;
  height: number;
  needsResize: boolean;
  alignmentMultiple: number;
  aspectDeltaPct: number;
  videoBitrateMbps: number;
  audioBitrateKbps: number;
  totalBitrateMbps: number;
  estimatedSizeMb: number;
  sourceSizeMb: number;
  savingsPct: number;
  estimatedSpeedX: number;
  estimatedEncodeMin: number;
  effectiveLevel: '4.0' | '4.1' | '4.2';
  macroblocksPerFrame: number;
  macroblocksPerSec: number;
  levelMaxMbs: number;
  levelUtilizationPct: number;
  usbCeilingStatus: 'optimal' | 'caution' | 'exceeds';
  effectiveAudioGainDb: number;
  relativeQualityIndex: number; // 0..100 heuristic score labeled clearly as estimated
  primaryPipeline: PipelinePreview;
  pipelines: PipelinePreview[];
  formulaSteps: FormulaStep[];
  warnings: AuditWarning[];
}

export interface SensitivityRow {
  cq: number;
  videoBitrateMbps: number;
  totalBitrateMbps: number;
  estimatedSizeMb: number;
  sizeDeltaPct: number;
  sizeLowMb: number;
  sizeHighMb: number;
  estimatedEncodeMin: number;
  qualityBand: 'transparent' | 'balanced' | 'compact' | 'aggressive';
  usbCompliant: boolean;
}

export interface BatchRow {
  id: string;
  rowNumber: number;
  rawName: string;
  srcWidth: number;
  srcHeight: number;
  srcFps: number;
  srcDurationMin: number;
  srcBitrateMbps: number;
  srcHdr: boolean;
  status: 'valid' | 'warning' | 'error';
  messages: string[];
  parsed: ParsedMediaName | null;
  targetWidth: number;
  targetHeight: number;
  estimatedSizeMb: number;
  estimatedBitrateMbps: number;
}

export interface SessionBundle {
  bundleType: 'iv300-converter-session';
  schemaVersion: 3;
  exportedAt: string;
  sampleName: string;
  config: ExtendedWorkbenchConfig;
  presets: PresetProfile[];
  metricsSummary: {
    outputResolution: string;
    totalBitrateMbps: number;
    estimatedSizeMb: number;
    effectiveLevel: string;
    pipeline: string;
  };
}

const RESERVED_WIN_NAMES = /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i;

export function roundToStep(value: number, step: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(step) || step <= 0) return value;
  return Math.round(value / step) * step;
}

export function formatFixed(value: number, precision: DecimalPrecision): string {
  if (!Number.isFinite(value)) return '—';
  return value.toFixed(precision);
}

export function formatSizeMb(mb: number, precision: DecimalPrecision = 2): string {
  if (!Number.isFinite(mb) || mb < 0) return '—';
  if (mb >= 1024) {
    return `${(mb / 1024).toFixed(Math.max(1, Math.min(3, precision)))} GB`;
  }
  return `${mb.toFixed(Math.min(precision, 1))} MB`;
}

/** Hardened dimension scaler supporting mod-2, mod-8, and mod-16 H.264 macroblock alignment. */
export function computeDimensionsWithRounding(
  srcW: number,
  srcH: number,
  mode: 'Max 1080p' | 'Always 1080p',
  rounding: DimensionRoundingMode = 'mod2'
): { width: number; height: number; needsResize: boolean; multiple: number; aspectDeltaPct: number } {
  const multiple = rounding === 'mod16' ? 16 : rounding === 'mod8' ? 8 : 2;
  const safeW = Number.isFinite(srcW) && srcW > 0 ? Math.max(multiple, Math.floor(srcW)) : 1920;
  const safeH = Number.isFinite(srcH) && srcH > 0 ? Math.max(multiple, Math.floor(srcH)) : 1080;
  const snap = (v: number, cap: number) =>
    Math.min(cap, Math.max(multiple, Math.round(v / multiple) * multiple));

  const capW = rounding === 'mod16' ? 1920 : 1920;
  const capH = rounding === 'mod16' ? 1072 : 1080; // 1080 is not divisible by 16

  let width: number;
  let height: number;
  if (mode === 'Max 1080p' && safeW <= 1920 && safeH <= 1080) {
    width = snap(safeW, capW);
    height = snap(safeH, capH);
  } else {
    const scale = Math.min(1920 / safeW, 1080 / safeH);
    width = snap(safeW * scale, capW);
    height = snap(safeH * scale, capH);
  }

  const srcAspect = safeW / safeH;
  const outAspect = width / height;
  const aspectDeltaPct = Math.abs((outAspect - srcAspect) / srcAspect) * 100;

  return {
    width,
    height,
    needsResize: width !== safeW || height !== safeH,
    multiple,
    aspectDeltaPct,
  };
}

function resolveAudioBitrateKbps(cfg: ExtendedWorkbenchConfig): number {
  if (cfg.audioMode === 'Keep original') {
    return cfg.srcChannels >= 6 ? 640 : 256;
  }
  const primary =
    cfg.audioFormat === 'Dolby Digital'
      ? cfg.audioBitrate === 'Maximum'
        ? 640
        : 448
      : cfg.audioFormat === 'Dolby Digital Plus'
      ? cfg.audioBitrate === 'Maximum'
        ? 1024
        : 640
      : cfg.audioBitrate === 'Maximum'
      ? 1536
      : 768;
  return cfg.audioMode === 'Convert and keep the original' ? primary + 384 : primary;
}

function getFormulaFactor(model: FormulaModel): { k: number; label: string; slope: number } {
  if (model === 'cinema') {
    return { k: 1.18, label: 'Cinema (grain-preserving)', slope: 0.112 };
  }
  if (model === 'conservative') {
    return { k: 0.84, label: 'Conservative (clean digital)', slope: 0.128 };
  }
  return { k: 1.0, label: 'Standard HT-IV300', slope: 0.12 };
}

function levelMaxMacroblocksPerSec(level: '4.0' | '4.1' | '4.2'): number {
  if (level === '4.0') return 245_760;
  if (level === '4.1') return 245_760;
  return 522_240;
}

/**
 * Computes full conversion metrics, H.264 level compliance, exact formula provenance,
 * and out-of-range safety warnings for the active workbench configuration.
 */
export function computeConversionMetrics(cfg: ExtendedWorkbenchConfig): ConversionMetrics {
  const dims = computeDimensionsWithRounding(
    cfg.srcWidth,
    cfg.srcHeight,
    cfg.scaleMode,
    cfg.dimensionRounding
  );

  const safeFps = Number.isFinite(cfg.srcFps) && cfg.srcFps > 0 ? Math.min(240, cfg.srcFps) : 23.976;
  const safeDurationMin =
    Number.isFinite(cfg.srcDurationMin) && cfg.srcDurationMin > 0
      ? Math.min(1440, cfg.srcDurationMin)
      : 120;
  const safeSrcBitrate =
    Number.isFinite(cfg.srcBitrateMbps) && cfg.srcBitrateMbps > 0
      ? Math.min(200, cfg.srcBitrateMbps)
      : 20;
  const safeCq = Math.min(30, Math.max(14, Math.round(cfg.quality)));

  const effectiveLevel: '4.0' | '4.1' | '4.2' =
    cfg.targetLevelOverride !== 'auto'
      ? cfg.targetLevelOverride
      : safeFps > 30.05
      ? '4.2'
      : '4.1';

  const mbW = Math.ceil(dims.width / 16);
  const mbH = Math.ceil(dims.height / 16);
  const macroblocksPerFrame = mbW * mbH;
  const macroblocksPerSec = Math.round(macroblocksPerFrame * safeFps);
  const levelMaxMbs = levelMaxMacroblocksPerSec(effectiveLevel);
  const levelUtilizationPct = (macroblocksPerSec / levelMaxMbs) * 100;

  // Empirical H.264 VBR/CRF estimation anchored at 1080p24 CQ 20 ≈ 5.6 Mbps
  const model = getFormulaFactor(cfg.formulaModel);
  const pixelRatio = (dims.width * dims.height) / (1920 * 1080);
  const fpsRatio = Math.pow(safeFps / 23.976, 0.72);
  const presetEfficiency = cfg.preset === 'Best' ? 0.9 : cfg.preset === 'Fast' ? 1.14 : 1.0;
  const hdrFactor = cfg.srcHdr && cfg.tonemapHdr ? 0.96 : cfg.srcHdr ? 1.08 : 1.0;
  const sharpenFactor = cfg.sharpen ? 1.07 : 1.0;
  const cqFactor = Math.pow(2, (20 - safeCq) * model.slope * 1.45);
  const videoBitrateMbps = Math.max(
    0.4,
    Math.min(45, 5.6 * pixelRatio * fpsRatio * cqFactor * presetEfficiency * hdrFactor * sharpenFactor * model.k)
  );

  const audioBitrateKbps = resolveAudioBitrateKbps(cfg);
  const totalBitrateMbps = videoBitrateMbps + audioBitrateKbps / 1000;
  const durationSecs = safeDurationMin * 60;
  const estimatedSizeMb = (totalBitrateMbps * durationSecs) / 8;
  const sourceSizeMb = (safeSrcBitrate * durationSecs) / 8;
  const savingsPct = sourceSizeMb > 0 ? ((sourceSizeMb - estimatedSizeMb) / sourceSizeMb) * 100 : 0;

  const pipelines = buildPipelinePreview({ ...cfg, quality: safeCq });
  const primaryPipeline = pipelines.find((p) => p.available) ?? pipelines[pipelines.length - 1];

  const baseSpeed =
    primaryPipeline.name === 'GPU FAST PATH'
      ? 5.2
      : primaryPipeline.name === 'GPU'
      ? 3.4
      : primaryPipeline.name === 'GPU - SW DECODE'
      ? 2.7
      : 1.25;
  const presetSpeedMult = cfg.preset === 'Fast' ? 1.45 : cfg.preset === 'Best' ? 0.6 : 1.0;
  const filterOverhead = (cfg.deinterlace ? 0.85 : 1) * (cfg.srcHdr && cfg.tonemapHdr ? 0.72 : 1) * (cfg.subtitleMode === 'Burn in' ? 0.88 : 1);
  const resSpeedMult = pixelRatio > 0 ? Math.min(2.4, Math.max(0.55, 1 / Math.pow(pixelRatio, 0.55))) : 1;
  const estimatedSpeedX = Math.max(0.2, baseSpeed * presetSpeedMult * filterOverhead * resSpeedMult);
  const estimatedEncodeMin = safeDurationMin / estimatedSpeedX;

  const usbCeilingStatus: 'optimal' | 'caution' | 'exceeds' =
    totalBitrateMbps > 25 ? 'exceeds' : totalBitrateMbps > 18 ? 'caution' : 'optimal';

  const rawGainDb =
    (cfg.dialogueBoost === '+6 dB' ? 6 : cfg.dialogueBoost === '+3 dB' ? 3 : 0) +
    (cfg.bassBoost ? 3.5 : 0);
  const effectiveAudioGainDb = roundToStep(rawGainDb, cfg.audioGainRounding);

  const relativeQualityIndex = Math.max(
    42,
    Math.min(
      99,
      Math.round(97 - (safeCq - 14) * 2.8 + (cfg.preset === 'Best' ? 2 : cfg.preset === 'Fast' ? -2 : 0))
    )
  );

  const warnings: AuditWarning[] = [];
  if (cfg.srcWidth <= 0 || cfg.srcHeight <= 0 || !Number.isFinite(cfg.srcWidth) || !Number.isFinite(cfg.srcHeight)) {
    warnings.push({
      id: 'invalid-dims',
      severity: 'error',
      title: 'Invalid source dimensions',
      detail: 'Source width/height must be positive finite numbers. Defaulted safely to 1920x1080.',
      field: 'srcWidth',
    });
  }
  if (macroblocksPerSec > levelMaxMbs) {
    warnings.push({
      id: 'level-exceeded',
      severity: 'error',
      title: `Exceeds H.264 Level ${effectiveLevel} ceiling`,
      detail: `${macroblocksPerSec.toLocaleString()} MB/s exceeds ${levelMaxMbs.toLocaleString()} MB/s. Switch target level to 4.2 or lower frame rate.`,
      field: 'targetLevelOverride',
    });
  }
  if (usbCeilingStatus === 'exceeds') {
    warnings.push({
      id: 'usb-exceeds',
      severity: 'error',
      title: 'Bitrate exceeds HT-IV300 USB ceiling',
      detail: `Estimated ${totalBitrateMbps.toFixed(2)} Mbps is above the 25 Mbps USB playback cap. Raise CQ/CRF to reduce stutter.`,
      field: 'quality',
    });
  } else if (usbCeilingStatus === 'caution') {
    warnings.push({
      id: 'usb-caution',
      severity: 'warning',
      title: 'Approaching USB bitrate ceiling',
      detail: `Estimated ${totalBitrateMbps.toFixed(2)} Mbps is above the 18 Mbps comfort margin for FAT32/exFAT flash drives.`,
      field: 'quality',
    });
  }
  if (cfg.audioFormat === 'DTS' && cfg.audioMode !== 'Keep original') {
    warnings.push({
      id: 'dts-experimental',
      severity: 'info',
      title: 'FFmpeg native DTS encoder requires -strict -2',
      detail: 'Dolby Digital (AC-3) offers wider HT-IV300 hardware compatibility at smaller audio bitrates.',
      field: 'audioFormat',
    });
  }
  if (cfg.audioDelayMs < 0) {
    warnings.push({
      id: 'negative-delay',
      severity: 'warning',
      title: 'Negative A/V delay trims start of audio',
      detail: `Delay of ${cfg.audioDelayMs} ms applies atrim=start=${(-cfg.audioDelayMs / 1000).toFixed(3)} with PTS reset.`,
      field: 'audioDelayMs',
    });
  }
  if (cfg.srcHdr && cfg.tonemapHdr && cfg.encoder === 'NVIDIA NVENC') {
    warnings.push({
      id: 'hdr-fastpath-bypass',
      severity: 'info',
      title: 'GPU FAST PATH bypassed for HDR tone-mapping',
      detail: 'Uses CUDA decode + CPU zscale/hable tone-map + NVENC encode to preserve natural SDR colors.',
      field: 'tonemapHdr',
    });
  }
  if (cfg.dimensionRounding === 'mod16' && dims.height === 1072) {
    warnings.push({
      id: 'mod16-crop-note',
      severity: 'info',
      title: 'mod-16 snapped height to 1072 px',
      detail: '1080 is not divisible by 16; mod-16 alignment adds a minor aspect delta for clean macroblock packing.',
      field: 'dimensionRounding',
    });
  }
  if (dims.aspectDeltaPct > 1.2) {
    warnings.push({
      id: 'aspect-delta',
      severity: 'warning',
      title: 'Noticeable aspect ratio drift',
      detail: `Rounding changed the aspect ratio by ${dims.aspectDeltaPct.toFixed(2)}%. Prefer mod-2 for exact geometry.`,
      field: 'dimensionRounding',
    });
  }

  const formulaSteps: FormulaStep[] = [
    {
      label: 'Target scaling',
      formula: `round_${dims.multiple}(${cfg.srcWidth}x${cfg.srcHeight} -> ${cfg.scaleMode})`,
      result: `${dims.width} x ${dims.height} px (Δ ${dims.aspectDeltaPct.toFixed(2)}%)`,
      provenance: 'Aspect-preserving Lanczos scaler with H.264 alignment snap',
    },
    {
      label: 'Macroblock load',
      formula: `ceil(${dims.width}/16) * ceil(${dims.height}/16) * ${safeFps.toFixed(3)} fps`,
      result: `${macroblocksPerSec.toLocaleString()} / ${levelMaxMbs.toLocaleString()} MB/s (${levelUtilizationPct.toFixed(1)}%)`,
      provenance: `ITU-T H.264 Annex A Level ${effectiveLevel} ceiling`,
    },
    {
      label: 'Video bitrate model',
      formula: `5.6 * ${pixelRatio.toFixed(3)}px * (${safeFps.toFixed(2)}/23.976)^0.72 * 2^((20-${safeCq})*${(model.slope * 1.45).toFixed(3)}) * ${presetEfficiency.toFixed(2)} * ${model.k.toFixed(2)}`,
      result: `${formatFixed(videoBitrateMbps, cfg.precision)} Mbps`,
      provenance: `${model.label} empirical estimator (reference only; scene complexity varies)`,
    },
    {
      label: 'Estimated file size',
      formula: `(${formatFixed(videoBitrateMbps, 2)} + ${(audioBitrateKbps / 1000).toFixed(2)} Mbps) * ${durationSecs.toFixed(0)} s / 8`,
      result: `${formatSizeMb(estimatedSizeMb, cfg.precision)} (${savingsPct >= 0 ? '-' : '+'}${Math.abs(savingsPct).toFixed(1)}% vs src)`,
      provenance: 'Deterministic CBR-equivalent container projection',
    },
    {
      label: 'Audio DSP gain ceiling',
      formula: `round_${cfg.audioGainRounding}(dialogue + bass) -> alimiter(0.95)`,
      result: `+${effectiveAudioGainDb.toFixed(1)} dB peak pre-limiter`,
      provenance: 'FFmpeg filtergraph peak gain budget before true-peak limiting',
    },
  ];

  return {
    width: dims.width,
    height: dims.height,
    needsResize: dims.needsResize,
    alignmentMultiple: dims.multiple,
    aspectDeltaPct: dims.aspectDeltaPct,
    videoBitrateMbps,
    audioBitrateKbps,
    totalBitrateMbps,
    estimatedSizeMb,
    sourceSizeMb,
    savingsPct,
    estimatedSpeedX,
    estimatedEncodeMin,
    effectiveLevel,
    macroblocksPerFrame,
    macroblocksPerSec,
    levelMaxMbs,
    levelUtilizationPct,
    usbCeilingStatus,
    effectiveAudioGainDb,
    relativeQualityIndex,
    primaryPipeline,
    pipelines,
    formulaSteps,
    warnings,
  };
}

/** Generate Sensitivity & Range Matrix across CQ/CRF min..max bounds with tolerance bands (±15%). */
export function generateSensitivityMatrix(
  cfg: ExtendedWorkbenchConfig,
  minCq = 14,
  maxCq = 30,
  step = 2
): SensitivityRow[] {
  const safeMin = Math.max(14, Math.min(28, Math.round(minCq)));
  const safeMax = Math.max(safeMin, Math.min(30, Math.round(maxCq)));
  const safeStep = Math.max(1, Math.min(4, Math.round(step)));
  const baseline = computeConversionMetrics(cfg);

  const rows: SensitivityRow[] = [];
  for (let cq = safeMin; cq <= safeMax; cq += safeStep) {
    const m = computeConversionMetrics({ ...cfg, quality: cq });
    const sizeDeltaPct =
      baseline.estimatedSizeMb > 0
        ? ((m.estimatedSizeMb - baseline.estimatedSizeMb) / baseline.estimatedSizeMb) * 100
        : 0;
    const qualityBand: SensitivityRow['qualityBand'] =
      cq <= 18 ? 'transparent' : cq <= 22 ? 'balanced' : cq <= 26 ? 'compact' : 'aggressive';
    rows.push({
      cq,
      videoBitrateMbps: m.videoBitrateMbps,
      totalBitrateMbps: m.totalBitrateMbps,
      estimatedSizeMb: m.estimatedSizeMb,
      sizeDeltaPct,
      sizeLowMb: m.estimatedSizeMb * 0.85,
      sizeHighMb: m.estimatedSizeMb * 1.15,
      estimatedEncodeMin: m.estimatedEncodeMin,
      qualityBand,
      usbCompliant: m.totalBitrateMbps <= 25,
    });
  }
  return rows;
}

export const BUILT_IN_PRESETS: readonly PresetProfile[] = [
  {
    id: 'preset-cinema-hdr',
    name: 'HT-IV300 Cinema HDR',
    description: '1080p Lanczos with Hable HDR-to-SDR tone mapping and AC-3 5.1 surround.',
    tags: ['cinema', 'hdr', 'usb-safe'],
    pinned: true,
    builtIn: true,
    createdAt: '2026-01-10T00:00:00.000Z',
    updatedAt: '2026-01-10T00:00:00.000Z',
    formulaNotes: 'Standard model, mod-2 exact aspect, High@L4.1 cap.',
    config: { ...DEFAULT_EXTENDED_CONFIG },
  },
  {
    id: 'preset-fast-batch',
    name: 'Fast SDR Batch',
    description: 'Unlocks GPU FAST PATH with NVENC p2 and CQ 22 for rapid library sweeps.',
    tags: ['fast', 'sdr', 'batch'],
    pinned: true,
    builtIn: true,
    createdAt: '2026-01-10T00:00:00.000Z',
    updatedAt: '2026-01-10T00:00:00.000Z',
    formulaNotes: 'Conservative clean-digital bitrate model, CQ 22.',
    config: {
      ...DEFAULT_EXTENDED_CONFIG,
      preset: 'Fast',
      quality: 22,
      srcHdr: false,
      tonemapHdr: false,
      formulaModel: 'conservative',
      audioFormat: 'Dolby Digital',
      audioBitrate: 'Standard',
    },
  },
  {
    id: 'preset-archival-dts',
    name: 'Reference Archival DTS',
    description: 'CPU x264 slow preset, CQ 17, maximum DTS 5.1 bitrate, keeps original audio.',
    tags: ['archival', 'dts', 'quality'],
    pinned: false,
    builtIn: true,
    createdAt: '2026-01-10T00:00:00.000Z',
    updatedAt: '2026-01-10T00:00:00.000Z',
    formulaNotes: 'Cinema grain-preserving model, mod-8 alignment.',
    config: {
      ...DEFAULT_EXTENDED_CONFIG,
      encoder: 'CPU x264',
      preset: 'Best',
      quality: 17,
      formulaModel: 'cinema',
      dimensionRounding: 'mod8',
      audioMode: 'Convert and keep the original',
      audioFormat: 'DTS',
      audioBitrate: 'Maximum',
    },
  },
  {
    id: 'preset-night-dialogue',
    name: 'Late-Night Dialogue',
    description: 'Stereo-to-5.1 Cinema upmix with +6 dB dialogue lift and dynamic range leveling.',
    tags: ['audio', 'night', 'upmix'],
    pinned: true,
    builtIn: true,
    createdAt: '2026-01-10T00:00:00.000Z',
    updatedAt: '2026-01-10T00:00:00.000Z',
    formulaNotes: 'Applies alimiter=0.95 after +6 dB vocal band EQ and dynaudnorm.',
    config: {
      ...DEFAULT_EXTENDED_CONFIG,
      upmixStereo: true,
      upmixMode: 'Cinema 5.1',
      dialogueBoost: '+6 dB',
      nightMode: true,
      bassBoost: false,
    },
  },
];

/** Safe schema migration from v2 WorkbenchConfig (localStorage) to v3 ExtendedWorkbenchConfig. */
export function migrateConfigToV3(raw: unknown): ExtendedWorkbenchConfig {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_EXTENDED_CONFIG };
  const p = raw as Partial<ExtendedWorkbenchConfig>;
  const pick = <T extends string>(v: unknown, list: readonly T[], fb: T): T =>
    typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : fb;
  const num = (v: unknown, min: number, max: number, fb: number): number =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fb;

  const upmixStereo = typeof p.upmixStereo === 'boolean' ? p.upmixStereo : DEFAULT_EXTENDED_CONFIG.upmixStereo;
  const upmixMode = pick(
    p.upmixMode,
    ['Off', 'Cinema 5.1', 'Ambient Wide'] as const,
    upmixStereo ? 'Cinema 5.1' : DEFAULT_EXTENDED_CONFIG.upmixMode
  );
  const precisionRaw = p.precision;
  const precision: DecimalPrecision =
    precisionRaw === 0 || precisionRaw === 1 || precisionRaw === 2 || precisionRaw === 3
      ? precisionRaw
      : DEFAULT_EXTENDED_CONFIG.precision;
  const gainRoundRaw = p.audioGainRounding;
  const audioGainRounding: AudioGainRounding =
    gainRoundRaw === 0.1 || gainRoundRaw === 0.5 || gainRoundRaw === 1
      ? gainRoundRaw
      : DEFAULT_EXTENDED_CONFIG.audioGainRounding;
  const chRaw = p.srcChannels;
  const srcChannels: 2 | 6 | 8 = chRaw === 2 || chRaw === 6 || chRaw === 8 ? chRaw : 6;

  return {
    schemaVersion: 3,
    encoder: pick(p.encoder, ['NVIDIA NVENC', 'CPU x264'] as const, DEFAULT_EXTENDED_CONFIG.encoder),
    preset: pick(p.preset, ['Fast', 'Balanced', 'Best'] as const, DEFAULT_EXTENDED_CONFIG.preset),
    quality: Math.round(num(p.quality, 14, 30, DEFAULT_EXTENDED_CONFIG.quality)),
    scaleMode: pick(p.scaleMode, ['Max 1080p', 'Always 1080p'] as const, DEFAULT_EXTENDED_CONFIG.scaleMode),
    tonemapHdr: typeof p.tonemapHdr === 'boolean' ? p.tonemapHdr : DEFAULT_EXTENDED_CONFIG.tonemapHdr,
    deinterlace: typeof p.deinterlace === 'boolean' ? p.deinterlace : DEFAULT_EXTENDED_CONFIG.deinterlace,
    sharpen: typeof p.sharpen === 'boolean' ? p.sharpen : DEFAULT_EXTENDED_CONFIG.sharpen,
    audioMode: pick(
      p.audioMode,
      ['Keep original', 'Convert', 'Convert and keep the original'] as const,
      DEFAULT_EXTENDED_CONFIG.audioMode
    ),
    audioFormat: pick(
      p.audioFormat,
      ['Dolby Digital', 'Dolby Digital Plus', 'DTS'] as const,
      DEFAULT_EXTENDED_CONFIG.audioFormat
    ),
    audioBitrate: pick(p.audioBitrate, ['Standard', 'Maximum'] as const, DEFAULT_EXTENDED_CONFIG.audioBitrate),
    upmixStereo,
    upmixMode,
    dialogueBoost: pick(p.dialogueBoost, ['Off', '+3 dB', '+6 dB'] as const, DEFAULT_EXTENDED_CONFIG.dialogueBoost),
    nightMode: typeof p.nightMode === 'boolean' ? p.nightMode : DEFAULT_EXTENDED_CONFIG.nightMode,
    bassBoost: typeof p.bassBoost === 'boolean' ? p.bassBoost : DEFAULT_EXTENDED_CONFIG.bassBoost,
    audioDelayMs: Math.round(num(p.audioDelayMs, -500, 500, DEFAULT_EXTENDED_CONFIG.audioDelayMs)),
    subtitleMode: pick(
      p.subtitleMode,
      ['Keep + Add external', 'Burn in'] as const,
      DEFAULT_EXTENDED_CONFIG.subtitleMode
    ),
    plexLayout: typeof p.plexLayout === 'boolean' ? p.plexLayout : DEFAULT_EXTENDED_CONFIG.plexLayout,
    srcWidth: Math.round(num(p.srcWidth, 16, 16384, DEFAULT_EXTENDED_CONFIG.srcWidth)),
    srcHeight: Math.round(num(p.srcHeight, 16, 8640, DEFAULT_EXTENDED_CONFIG.srcHeight)),
    srcFps: num(p.srcFps, 1, 240, DEFAULT_EXTENDED_CONFIG.srcFps),
    srcHdr: typeof p.srcHdr === 'boolean' ? p.srcHdr : DEFAULT_EXTENDED_CONFIG.srcHdr,
    srcDurationMin: num(p.srcDurationMin, 0.5, 1440, DEFAULT_EXTENDED_CONFIG.srcDurationMin),
    srcBitrateMbps: num(p.srcBitrateMbps, 0.2, 200, DEFAULT_EXTENDED_CONFIG.srcBitrateMbps),
    srcChannels,
    containerFormat: pick(p.containerFormat, ['mkv', 'mp4'] as const, DEFAULT_EXTENDED_CONFIG.containerFormat),
    dimensionRounding: pick(
      p.dimensionRounding,
      ['mod2', 'mod8', 'mod16'] as const,
      DEFAULT_EXTENDED_CONFIG.dimensionRounding
    ),
    precision,
    targetLevelOverride: pick(
      p.targetLevelOverride,
      ['auto', '4.0', '4.1', '4.2'] as const,
      DEFAULT_EXTENDED_CONFIG.targetLevelOverride
    ),
    formulaModel: pick(
      p.formulaModel,
      ['standard', 'cinema', 'conservative'] as const,
      DEFAULT_EXTENDED_CONFIG.formulaModel
    ),
    audioGainRounding,
  };
}

/** RFC 4180-safe CSV line parser supporting quoted commas and escaped double quotes. */
export function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  result.push(cur.trim());
  return result;
}

function validateAndBuildBatchRow(
  rowNumber: number,
  raw: {
    name?: unknown;
    width?: unknown;
    height?: unknown;
    fps?: unknown;
    durationMin?: unknown;
    bitrateMbps?: unknown;
    hdr?: unknown;
  },
  cfg: ExtendedWorkbenchConfig
): BatchRow {
  const rawName = typeof raw.name === 'string' ? raw.name.trim() : '';
  const messages: string[] = [];
  let status: BatchRow['status'] = 'valid';

  if (!rawName) {
    return {
      id: `row-${rowNumber}`,
      rowNumber,
      rawName: '(empty)',
      srcWidth: cfg.srcWidth,
      srcHeight: cfg.srcHeight,
      srcFps: cfg.srcFps,
      srcDurationMin: cfg.srcDurationMin,
      srcBitrateMbps: cfg.srcBitrateMbps,
      srcHdr: cfg.srcHdr,
      status: 'error',
      messages: ['Missing filename'],
      parsed: null,
      targetWidth: 0,
      targetHeight: 0,
      estimatedSizeMb: 0,
      estimatedBitrateMbps: 0,
    };
  }

  if (rawName.includes('..') || rawName.includes('/') || rawName.includes('\\')) {
    messages.push('Path traversal characters detected — basename sanitized');
    status = 'warning';
  }
  const cleanName = rawName.split(/[\\/]/).pop() ?? rawName;
  const stemCheck = cleanName.split('.')[0] ?? '';
  if (RESERVED_WIN_NAMES.test(stemCheck)) {
    messages.push(`Windows reserved name "${stemCheck}" detected`);
    status = 'error';
  }

  const parseNum = (v: unknown, fb: number): number => {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string' && v.trim() !== '') {
      const n = Number(v.trim());
      if (Number.isFinite(n)) return n;
    }
    return fb;
  };
  const parseBool = (v: unknown, fb: boolean): boolean => {
    if (typeof v === 'boolean') return v;
    if (typeof v === 'string') {
      const low = v.trim().toLowerCase();
      if (low === 'true' || low === '1' || low === 'yes' || low === 'hdr') return true;
      if (low === 'false' || low === '0' || low === 'no' || low === 'sdr') return false;
    }
    return fb;
  };

  const srcWidth = parseNum(raw.width, cfg.srcWidth);
  const srcHeight = parseNum(raw.height, cfg.srcHeight);
  const srcFps = parseNum(raw.fps, cfg.srcFps);
  const srcDurationMin = parseNum(raw.durationMin, cfg.srcDurationMin);
  const srcBitrateMbps = parseNum(raw.bitrateMbps, cfg.srcBitrateMbps);
  const srcHdr = parseBool(raw.hdr, /hdr|2160p|4k|uhd|10bit/i.test(cleanName));

  if (srcWidth <= 0 || srcHeight <= 0 || srcWidth > 16384 || srcHeight > 8640) {
    messages.push('Resolution out of valid range (16–16384 x 16–8640)');
    status = 'error';
  }
  if (srcFps <= 0 || srcFps > 240) {
    messages.push('FPS out of valid range (1–240)');
    status = 'error';
  }
  if (srcDurationMin <= 0) {
    messages.push('Duration must be > 0 min');
    status = 'error';
  }

  const parsed = parsePlexMediaName(cleanName);
  const metrics = computeConversionMetrics({
    ...cfg,
    srcWidth: Math.max(16, Math.min(16384, srcWidth)),
    srcHeight: Math.max(16, Math.min(8640, srcHeight)),
    srcFps: Math.max(1, Math.min(240, srcFps)),
    srcDurationMin: Math.max(0.5, srcDurationMin),
    srcBitrateMbps: Math.max(0.2, srcBitrateMbps),
    srcHdr,
  });

  if (metrics.usbCeilingStatus === 'exceeds' && status !== 'error') {
    messages.push(`Estimated ${metrics.totalBitrateMbps.toFixed(1)} Mbps exceeds HT-IV300 USB ceiling`);
    status = 'warning';
  }
  if (status === 'valid' && messages.length === 0) {
    messages.push(srcHdr && cfg.tonemapHdr ? 'OK · HDR -> SDR' : 'OK');
  }

  return {
    id: `row-${rowNumber}-${cleanName.slice(0, 12)}`,
    rowNumber,
    rawName: cleanName,
    srcWidth,
    srcHeight,
    srcFps,
    srcDurationMin,
    srcBitrateMbps,
    srcHdr,
    status,
    messages,
    parsed,
    targetWidth: metrics.width,
    targetHeight: metrics.height,
    estimatedSizeMb: metrics.estimatedSizeMb,
    estimatedBitrateMbps: metrics.totalBitrateMbps,
  };
}

/** Parse CSV, JSON, or TXT batch payload into validated IV300 conversion rows. */
export function parseBatchInput(
  rawText: string,
  filename: string,
  cfg: ExtendedWorkbenchConfig
): { format: 'csv' | 'json' | 'txt'; rows: BatchRow[]; parseError?: string } {
  const trimmed = rawText.trim();
  const ext = filename.toLowerCase();
  if (!trimmed) {
    return { format: ext.endsWith('.json') ? 'json' : ext.endsWith('.csv') ? 'csv' : 'txt', rows: [] };
  }

  const looksJson = ext.endsWith('.json') || trimmed.startsWith('[') || trimmed.startsWith('{');
  if (looksJson) {
    try {
      const parsedJson: unknown = JSON.parse(trimmed);
      const list = Array.isArray(parsedJson)
        ? parsedJson
        : parsedJson && typeof parsedJson === 'object' && Array.isArray((parsedJson as { items?: unknown }).items)
        ? (parsedJson as { items: unknown[] }).items
        : [parsedJson];
      const rows = list.slice(0, 500).map((item, idx) => {
        if (typeof item === 'string') {
          return validateAndBuildBatchRow(idx + 1, { name: item }, cfg);
        }
        if (item && typeof item === 'object') {
          const rec = item as Record<string, unknown>;
          return validateAndBuildBatchRow(
            idx + 1,
            {
              name: rec.filename ?? rec.name ?? rec.file,
              width: rec.width ?? rec.srcWidth,
              height: rec.height ?? rec.srcHeight,
              fps: rec.fps ?? rec.srcFps,
              durationMin: rec.durationMin ?? rec.duration ?? rec.minutes,
              bitrateMbps: rec.bitrateMbps ?? rec.bitrate,
              hdr: rec.hdr ?? rec.srcHdr,
            },
            cfg
          );
        }
        return validateAndBuildBatchRow(idx + 1, {}, cfg);
      });
      return { format: 'json', rows };
    } catch (err) {
      return {
        format: 'json',
        rows: [],
        parseError: err instanceof Error ? `Invalid JSON: ${err.message}` : 'Invalid JSON payload',
      };
    }
  }

  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0 && !l.trim().startsWith('#'));
  const looksCsv =
    ext.endsWith('.csv') ||
    (lines.length > 0 && lines[0].includes(',') && /name|file|width|fps|duration/i.test(lines[0]));

  if (looksCsv) {
    const firstCols = parseCsvLine(lines[0]).map((c) => c.toLowerCase());
    const hasHeader = firstCols.some((c) => ['filename', 'name', 'file', 'width', 'height', 'fps'].includes(c));
    const dataLines = hasHeader ? lines.slice(1) : lines;
    const colIdx = (keys: string[], fallback: number) => {
      if (!hasHeader) return fallback;
      return firstCols.findIndex((c) => keys.includes(c));
    };
    const nameI = Math.max(0, colIdx(['filename', 'name', 'file', 'title'], 0));
    const wI = colIdx(['width', 'w', 'srcwidth'], -1);
    const hI = colIdx(['height', 'h', 'srcheight'], -1);
    const fpsI = colIdx(['fps', 'srcfps', 'framerate'], -1);
    const durI = colIdx(['durationmin', 'duration', 'minutes', 'min'], -1);
    const brI = colIdx(['bitratembps', 'bitrate', 'mbps'], -1);
    const hdrI = colIdx(['hdr', 'srchdr'], -1);

    const rows = dataLines.slice(0, 500).map((line, idx) => {
      const cols = parseCsvLine(line);
      return validateAndBuildBatchRow(
        idx + 1,
        {
          name: cols[nameI],
          width: wI >= 0 ? cols[wI] : undefined,
          height: hI >= 0 ? cols[hI] : undefined,
          fps: fpsI >= 0 ? cols[fpsI] : undefined,
          durationMin: durI >= 0 ? cols[durI] : undefined,
          bitrateMbps: brI >= 0 ? cols[brI] : undefined,
          hdr: hdrI >= 0 ? cols[hdrI] : undefined,
        },
        cfg
      );
    });
    return { format: 'csv', rows };
  }

  return {
    format: 'txt',
    rows: lines.slice(0, 500).map((line, idx) => validateAndBuildBatchRow(idx + 1, { name: line }, cfg)),
  };
}

/** Escape CSV cell and neutralize spreadsheet formula prefixes (=, +, -, @). */
export function escapeCsvCell(value: string | number): string {
  const s = String(value);
  const neutralized = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  if (/[",\n\r]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

export function exportBatchCsv(rows: readonly BatchRow[]): string {
  const header = ['Row', 'Source', 'TargetPath', 'Status', 'OutputRes', 'EstBitrateMbps', 'EstSizeMB', 'Notes'];
  const body = rows.map((r) => [
    r.rowNumber,
    r.rawName,
    r.parsed?.relativePath ?? '',
    r.status,
    r.targetWidth > 0 ? `${r.targetWidth}x${r.targetHeight}` : '',
    r.estimatedBitrateMbps.toFixed(2),
    r.estimatedSizeMb.toFixed(1),
    r.messages.join(' | '),
  ]);
  return [header, ...body].map((row) => row.map(escapeCsvCell).join(',')).join('\n');
}

export function exportBatchJson(rows: readonly BatchRow[]): string {
  return JSON.stringify(
    {
      format: 'iv300-batch-export',
      schemaVersion: 3,
      exportedAt: new Date().toISOString(),
      count: rows.length,
      items: rows,
    },
    null,
    2
  );
}

export function exportBatchMarkdown(rows: readonly BatchRow[]): string {
  const header = '| # | Source | Library Path | Output | Size | Status |\n|---|---|---|---|---|---|';
  const body = rows
    .map(
      (r) =>
        `| ${r.rowNumber} | ${r.rawName.replace(/\|/g, '\\|')} | ${(r.parsed?.relativePath ?? '—').replace(/\|/g, '\\|')} | ${r.targetWidth > 0 ? `${r.targetWidth}x${r.targetHeight}` : '—'} | ${formatSizeMb(r.estimatedSizeMb, 1)} | ${r.status.toUpperCase()} |`
    )
    .join('\n');
  return `# IV300 Batch Validation Report\n\n${header}\n${body}\n`;
}

export function formatSnapshotMarkdown(
  cfg: ExtendedWorkbenchConfig,
  metrics: ConversionMetrics,
  sampleName: string,
  parsed: ParsedMediaName
): string {
  const warningsText =
    metrics.warnings.length > 0
      ? metrics.warnings.map((w) => `- [${w.severity.toUpperCase()}] ${w.title}: ${w.detail}`).join('\n')
      : '- None (within HT-IV300 safe envelope)';

  return [
    `## IV300 Converter Snapshot`,
    `- **Source**: \`${sampleName}\``,
    `- **Library path**: \`${parsed.relativePath}\``,
    `- **Pipeline**: ${metrics.primaryPipeline.name}`,
    `- **Output**: ${metrics.width}x${metrics.height} (${cfg.dimensionRounding}) · H.264 High@L${metrics.effectiveLevel} · CQ ${cfg.quality} (${cfg.preset})`,
    `- **Bitrate / Size**: ${formatFixed(metrics.totalBitrateMbps, cfg.precision)} Mbps · ${formatSizeMb(metrics.estimatedSizeMb, cfg.precision)} (${metrics.savingsPct >= 0 ? '-' : '+'}${Math.abs(metrics.savingsPct).toFixed(1)}%)`,
    `- **Audio**: ${cfg.audioMode} · ${cfg.audioFormat} (${cfg.audioBitrate}) · Upmix: ${cfg.upmixMode}`,
    `- **Formula model**: ${cfg.formulaModel} (precision: ${cfg.precision} dec)`,
    ``,
    `### Checks`,
    warningsText,
    ``,
    `### Primary Command`,
    '```bash',
    metrics.primaryPipeline.command,
    '```',
  ].join('\n');
}

export function createSessionBundle(
  sampleName: string,
  cfg: ExtendedWorkbenchConfig,
  presets: PresetProfile[],
  metrics: ConversionMetrics
): SessionBundle {
  return {
    bundleType: 'iv300-converter-session',
    schemaVersion: 3,
    exportedAt: new Date().toISOString(),
    sampleName,
    config: cfg,
    presets: presets.filter((p) => !p.builtIn),
    metricsSummary: {
      outputResolution: `${metrics.width}x${metrics.height}`,
      totalBitrateMbps: Number(metrics.totalBitrateMbps.toFixed(3)),
      estimatedSizeMb: Number(metrics.estimatedSizeMb.toFixed(2)),
      effectiveLevel: metrics.effectiveLevel,
      pipeline: metrics.primaryPipeline.name,
    },
  };
}

export function parseSessionBundle(rawJson: string): {
  ok: true;
  config: ExtendedWorkbenchConfig;
  sampleName?: string;
  customPresets: PresetProfile[];
} | { ok: false; error: string } {
  try {
    const parsed: unknown = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'Bundle must be a JSON object.' };
    }
    const obj = parsed as Record<string, unknown>;
    const config = migrateConfigToV3(obj.config ?? obj);
    const sampleName = typeof obj.sampleName === 'string' ? obj.sampleName.slice(0, 240) : undefined;
    const rawPresets = Array.isArray(obj.presets) ? obj.presets : [];
    const customPresets: PresetProfile[] = [];
    for (const p of rawPresets.slice(0, 50)) {
      if (p && typeof p === 'object') {
        const pr = p as Partial<PresetProfile>;
        if (typeof pr.name === 'string' && pr.name.trim()) {
          customPresets.push({
            id: typeof pr.id === 'string' ? pr.id : `imported-${Date.now()}-${customPresets.length}`,
            name: pr.name.trim().slice(0, 64),
            description: typeof pr.description === 'string' ? pr.description.slice(0, 200) : '',
            tags: Array.isArray(pr.tags) ? pr.tags.filter((t): t is string => typeof t === 'string').slice(0, 6) : [],
            pinned: Boolean(pr.pinned),
            builtIn: false,
            createdAt: typeof pr.createdAt === 'string' ? pr.createdAt : new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            formulaNotes: typeof pr.formulaNotes === 'string' ? pr.formulaNotes.slice(0, 240) : '',
            config: migrateConfigToV3(pr.config),
          });
        }
      }
    }
    return { ok: true, config, sampleName, customPresets };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Could not parse session bundle.' };
  }
}
