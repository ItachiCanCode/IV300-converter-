export type PerformancePreset = 'low' | 'medium' | 'high' | 'extreme';

export type GpuTier = 'unknown' | 'software' | 'integrated' | 'midrange' | 'flagship';

export type DeviceClass = 'desktop' | 'mobile';

export type DesktopBackend =
  | 'auto'
  | 'nvenc'
  | 'qsv'
  | 'amf'
  | 'videotoolbox'
  | 'vaapi'
  | 'cpu';

export type DesktopThreadCap = 'all' | '75' | '50' | '4';
export type DesktopSpeedPreset = 'ultrafast' | 'fast' | 'balanced' | 'quality' | 'archive';

export interface DesktopPerfSettings {
  backend: DesktopBackend;
  threadCap: DesktopThreadCap;
  speedPreset: DesktopSpeedPreset;
  hwDecode: boolean;
  lowPriority: boolean;
}

export type MobileEncoder = 'mediacodec' | 'hybrid' | 'software';
export type ThermalGuardMode = 'strict' | 'balanced' | 'off';
export type BatteryPolicy = 'charging' | 'pause30' | 'allow';
export type MobileCoreCap = 'eco' | 'balanced' | 'full';
export type MobileBitrateTier = 'battery' | 'balanced' | 'quality';

export interface MobilePerfSettings {
  encoder: MobileEncoder;
  thermalGuard: ThermalGuardMode;
  batteryPolicy: BatteryPolicy;
  coreCap: MobileCoreCap;
  bitrateTier: MobileBitrateTier;
  pauseScreenOff: boolean;
}

export const DEFAULT_DESKTOP_PERF: DesktopPerfSettings = {
  backend: 'auto',
  threadCap: 'all',
  speedPreset: 'balanced',
  hwDecode: true,
  lowPriority: false,
};

export const DEFAULT_MOBILE_PERF: MobilePerfSettings = {
  encoder: 'mediacodec',
  thermalGuard: 'balanced',
  batteryPolicy: 'pause30',
  coreCap: 'balanced',
  bitrateTier: 'balanced',
  pauseScreenOff: false,
};

export interface DetectedHardwareProfile {
  deviceClass: DeviceClass;
  cpuCores: number | null;
  deviceMemoryGb: number | null;
  dpr: number;
  estimatedHz: number;
  gpuRenderer: string;
  gpuTier: GpuTier;
  lowPowerSignal: boolean;
  prefersReducedMotion: boolean;
  restricted: boolean;
}

export function detectDeviceClass(): DeviceClass {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return 'desktop';
  }
  const ua = (navigator.userAgent || '').toLowerCase();
  const coarsePointer = Boolean(window.matchMedia?.('(pointer: coarse)').matches);
  const mobileUa = /android|iphone|ipad|ipod|mobile|tablet/.test(ua);
  if (mobileUa || (coarsePointer && window.innerWidth <= 1024)) {
    return 'mobile';
  }
  return 'desktop';
}

export interface PresetRuntimeConfig {
  id: PerformancePreset;
  label: string;
  shortDesc: string;
  appleBlurPx: number;
  appleSaturatePct: number;
  disableBackdropFilter: boolean;
  animateBackground: boolean;
  bgFrameCapFps: number; // 0 = frozen, 30 = throttled, 60 = smooth, 120 = uncapped
  bgOrbCount: number;
  pollingIntervalMs: number;
  enableMicroAnimations: boolean;
  heavyShadows: boolean;
}

export const PERF_PRESET_SPECS: Record<PerformancePreset, PresetRuntimeConfig> = {
  low: {
    id: 'low',
    label: 'Low',
    shortDesc: 'Battery & zero-lag mode: static backdrop, no glass blur, minimal shadows',
    appleBlurPx: 0,
    appleSaturatePct: 100,
    disableBackdropFilter: true,
    animateBackground: false,
    bgFrameCapFps: 0,
    bgOrbCount: 0,
    pollingIntervalMs: 1200,
    enableMicroAnimations: false,
    heavyShadows: false,
  },
  medium: {
    id: 'medium',
    label: 'Medium',
    shortDesc: 'Balanced: 12px Liquid Glass blur, 30fps reduced-orb motion, moderate polling',
    appleBlurPx: 12,
    appleSaturatePct: 145,
    disableBackdropFilter: false,
    animateBackground: true,
    bgFrameCapFps: 30,
    bgOrbCount: 3,
    pollingIntervalMs: 450,
    enableMicroAnimations: true,
    heavyShadows: false,
  },
  high: {
    id: 'high',
    label: 'High',
    shortDesc: 'Rich fidelity: 24px Liquid Glass + 180% saturation, 60fps fluid waves & springs',
    appleBlurPx: 24,
    appleSaturatePct: 180,
    disableBackdropFilter: false,
    animateBackground: true,
    bgFrameCapFps: 60,
    bgOrbCount: 5,
    pollingIntervalMs: 200,
    enableMicroAnimations: true,
    heavyShadows: true,
  },
  extreme: {
    id: 'extreme',
    label: 'Extreme',
    shortDesc: 'Flagship max: 40px refractive Liquid Glass + 200% sat, uncapped native refresh',
    appleBlurPx: 40,
    appleSaturatePct: 200,
    disableBackdropFilter: false,
    animateBackground: true,
    bgFrameCapFps: 120,
    bgOrbCount: 7,
    pollingIntervalMs: 80,
    enableMicroAnimations: true,
    heavyShadows: true,
  },
};

export function classifyGpuRenderer(rendererRaw: string): GpuTier {
  const r = rendererRaw.toLowerCase();
  if (!r || r === 'unknown') return 'unknown';
  if (
    r.includes('swiftshader') ||
    r.includes('llvmpipe') ||
    r.includes('software') ||
    r.includes('basic render')
  ) {
    return 'software';
  }
  if (
    r.includes('rtx') ||
    r.includes('rx 7') ||
    r.includes('rx 6') ||
    r.includes('apple m2') ||
    r.includes('apple m3') ||
    r.includes('apple m4') ||
    r.includes('apple gpu') ||
    r.includes('adreno (tm) 7') ||
    r.includes('adreno 7') ||
    r.includes('adreno (tm) 8') ||
    r.includes('immortalis') ||
    r.includes('radeon pro')
  ) {
    return 'flagship';
  }
  if (
    r.includes('adreno (tm) 6') ||
    r.includes('adreno 6') ||
    r.includes('gtx') ||
    r.includes('apple m1') ||
    r.includes('mali-g7') ||
    r.includes('iris xe') ||
    r.includes('radeon')
  ) {
    return 'midrange';
  }
  return 'integrated';
}

/**
 * Pure deterministic hardware scoring heuristic (unit-tested).
 * Falls back to 'medium' if browser restricts hardware telemetry.
 */
export function scoreHardwarePreset(profile: DetectedHardwareProfile): PerformancePreset {
  if (profile.prefersReducedMotion || profile.lowPowerSignal) {
    return 'low';
  }
  if (profile.restricted) {
    return 'medium';
  }

  const cores = profile.cpuCores ?? 4;
  const mem = profile.deviceMemoryGb ?? 4;

  if (profile.gpuTier === 'software' || cores <= 4 || mem <= 4) {
    return 'low';
  }

  let score = 0;
  if (cores >= 10) score += 3;
  else if (cores >= 8) score += 2;
  else if (cores >= 6) score += 1;

  if (mem >= 12) score += 3;
  else if (mem >= 8) score += 2;
  else if (mem >= 6) score += 1;

  if (profile.gpuTier === 'flagship') score += 3;
  else if (profile.gpuTier === 'midrange') score += 2;
  else if (profile.gpuTier === 'integrated') score += 1;

  if (profile.estimatedHz >= 110) score += 2;
  else if (profile.estimatedHz >= 85) score += 1;

  if (score >= 9) return 'extreme';
  if (score >= 5) return 'high';
  return 'medium';
}

function probeWebGlRenderer(): { renderer: string; tier: GpuTier } {
  if (typeof document === 'undefined') {
    return { renderer: 'Unknown GPU', tier: 'unknown' };
  }
  let canvas: HTMLCanvasElement | null = null;
  try {
    canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl', { powerPreference: 'high-performance' }) as WebGLRenderingContext | null) ||
      (canvas.getContext('experimental-webgl') as WebGLRenderingContext | null);
    if (!gl) return { renderer: 'Unavailable', tier: 'unknown' };
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = dbg
      ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || 'WebGL GPU')
      : String(gl.getParameter(gl.RENDERER) || 'WebGL GPU');
    const lose = gl.getExtension('WEBGL_lose_context');
    lose?.loseContext();
    return { renderer, tier: classifyGpuRenderer(renderer) };
  } catch {
    return { renderer: 'Restricted GPU', tier: 'unknown' };
  } finally {
    canvas = null;
  }
}

export async function detectBrowserHardware(): Promise<DetectedHardwareProfile> {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      deviceClass: 'desktop',
      cpuCores: null,
      deviceMemoryGb: null,
      dpr: 1,
      estimatedHz: 60,
      gpuRenderer: 'Unknown',
      gpuTier: 'unknown',
      lowPowerSignal: false,
      prefersReducedMotion: false,
      restricted: true,
    };
  }

  const nav = navigator as Navigator & {
    deviceMemory?: number;
    getBattery?: () => Promise<{ charging: boolean; level: number }>;
    connection?: { saveData?: boolean };
  };

  const cpuCores = typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : null;
  const deviceMemoryGb = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null;
  const dpr = Math.min(4, Math.max(1, window.devicePixelRatio || 1));
  const prefersReducedMotion = Boolean(
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );

  let lowPowerSignal = Boolean(nav.connection?.saveData);
  if (typeof nav.getBattery === 'function') {
    let batteryTimer: number | null = null;
    try {
      const bat = await Promise.race([
        nav.getBattery(),
        new Promise<null>((resolve) => {
          batteryTimer = window.setTimeout(() => resolve(null), 500);
        }),
      ]);
      if (bat && !bat.charging && bat.level <= 0.2) {
        lowPowerSignal = true;
      }
    } catch {
      // Battery API restricted; ignore cleanly
    } finally {
      if (batteryTimer !== null) {
        window.clearTimeout(batteryTimer);
      }
    }
  }

  const { renderer, tier } = probeWebGlRenderer();

  // Brief non-blocking 4-frame measurement to estimate refresh rate (~60 vs 90/120Hz)
  const estimatedHz = await new Promise<number>((resolve) => {
    if (typeof requestAnimationFrame !== 'function' || document.visibilityState === 'hidden') {
      resolve(60);
      return;
    }
    const stamps: number[] = [];
    let rafId = 0;
    const timeout = window.setTimeout(() => {
      cancelAnimationFrame(rafId);
      resolve(60);
    }, 240);
    const sample = (t: number) => {
      stamps.push(t);
      if (stamps.length >= 5) {
        window.clearTimeout(timeout);
        const diffs: number[] = [];
        for (let i = 1; i < stamps.length; i++) {
          const d = stamps[i] - stamps[i - 1];
          if (d > 2 && d < 100) diffs.push(d);
        }
        if (diffs.length === 0) {
          resolve(60);
        } else {
          diffs.sort((a, b) => a - b);
          const median = diffs[Math.floor(diffs.length / 2)];
          const hz = Math.round(1000 / median);
          resolve(hz >= 105 ? 120 : hz >= 80 ? 90 : 60);
        }
        return;
      }
      rafId = requestAnimationFrame(sample);
    };
    rafId = requestAnimationFrame(sample);
  });

  const restricted = cpuCores === null && deviceMemoryGb === null && tier === 'unknown';

  return {
    deviceClass: detectDeviceClass(),
    cpuCores,
    deviceMemoryGb,
    dpr,
    estimatedHz,
    gpuRenderer: renderer,
    gpuTier: tier,
    lowPowerSignal,
    prefersReducedMotion,
    restricted,
  };
}

export function stepDownPreset(current: PerformancePreset): PerformancePreset | null {
  if (current === 'extreme') return 'high';
  if (current === 'high') return 'medium';
  if (current === 'medium') return 'low';
  return null;
}
