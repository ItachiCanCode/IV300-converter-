import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  DEFAULT_DESKTOP_PERF,
  DEFAULT_MOBILE_PERF,
  detectBrowserHardware,
  PERF_PRESET_SPECS,
  scoreHardwarePreset,
  stepDownPreset,
  type DesktopPerfSettings,
  type DetectedHardwareProfile,
  type MobilePerfSettings,
  type PerformancePreset,
  type PresetRuntimeConfig,
} from '../utils/hardwarePerf';

export type AppThemeId = 'sony' | 'apple' | 'dark' | 'light';

export type SonyAccentGlow = 'sony-blue' | 'ps-pulse' | 'walkman-amber';
export type DarkAccentHighlight = 'silver' | 'emerald' | 'crimson' | 'indigo';
export type LightAccentColor = 'sky' | 'coral' | 'sage' | 'graphite';

export interface SonyThemeConfig {
  waveIntensity: number; // 10..100
  accentGlow: SonyAccentGlow;
  cardElevation: 'flat' | 'elevated';
}

export interface AppleThemeConfig {
  glassOpacity: number; // 10..95 (default 45)
  specularIntensity: number; // 0..100 (default 75)
  tintMode: 'clear' | 'frosted';
}

export interface DarkThemeConfig {
  oledPureBlack: boolean;
  surfaceContrast: number; // 0..100 (default 55)
  accentHighlight: DarkAccentHighlight;
}

export interface LightThemeConfig {
  daylightWarmth: number; // 0..100 (default 30)
  borderContrast: 'subtle' | 'high';
  accentColor: LightAccentColor;
}

export interface AllThemeConfigs {
  sony: SonyThemeConfig;
  apple: AppleThemeConfig;
  dark: DarkThemeConfig;
  light: LightThemeConfig;
}

export const DEFAULT_THEME_CONFIGS: AllThemeConfigs = {
  sony: {
    waveIntensity: 68,
    accentGlow: 'sony-blue',
    cardElevation: 'elevated',
  },
  apple: {
    glassOpacity: 42,
    specularIntensity: 82,
    tintMode: 'clear',
  },
  dark: {
    oledPureBlack: false,
    surfaceContrast: 55,
    accentHighlight: 'silver',
  },
  light: {
    daylightWarmth: 30,
    borderContrast: 'subtle',
    accentColor: 'sky',
  },
};

const STORAGE_KEY = 'iv300_theme_perf_v2';

const SONY_ACCENT_MAP: Record<SonyAccentGlow, { color: string; rgb: string }> = {
  'sony-blue': { color: '#60A5FA', rgb: '96, 165, 250' },
  'ps-pulse': { color: '#818CF8', rgb: '129, 140, 248' },
  'walkman-amber': { color: '#F59E0B', rgb: '245, 158, 11' },
};

const DARK_ACCENT_MAP: Record<DarkAccentHighlight, { color: string; rgb: string }> = {
  silver: { color: '#CBD5E1', rgb: '203, 213, 225' },
  emerald: { color: '#34D399', rgb: '52, 211, 153' },
  crimson: { color: '#FB7185', rgb: '251, 113, 133' },
  indigo: { color: '#818CF8', rgb: '129, 140, 248' },
};

const LIGHT_ACCENT_MAP: Record<LightAccentColor, { color: string; rgb: string }> = {
  sky: { color: '#0284C7', rgb: '2, 132, 199' },
  coral: { color: '#EA580C', rgb: '234, 88, 12' },
  sage: { color: '#059669', rgb: '5, 150, 105' },
  graphite: { color: '#334155', rgb: '51, 65, 85' },
};

interface PersistedPayload {
  theme: AppThemeId;
  configs: AllThemeConfigs;
  manualPreset: PerformancePreset | null;
  desktopPerf: DesktopPerfSettings;
  mobilePerf: MobilePerfSettings;
}

function clampInt(raw: unknown, min: number, max: number, fallback: number): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function pickValid<T extends string>(raw: unknown, allowed: readonly T[], fallback: T): T {
  return typeof raw === 'string' && (allowed as readonly string[]).includes(raw)
    ? (raw as T)
    : fallback;
}

function loadPersisted(): PersistedPayload {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        theme: 'apple',
        configs: DEFAULT_THEME_CONFIGS,
        manualPreset: null,
        desktopPerf: DEFAULT_DESKTOP_PERF,
        mobilePerf: DEFAULT_MOBILE_PERF,
      };
    }
    const parsed = JSON.parse(raw) as Partial<PersistedPayload>;
    const theme: AppThemeId = 'apple';
    const rawSony = parsed?.configs?.sony;
    const rawApple = parsed?.configs?.apple;
    const rawDark = parsed?.configs?.dark;
    const rawLight = parsed?.configs?.light;

    const configs: AllThemeConfigs = {
      sony: {
        waveIntensity: clampInt(rawSony?.waveIntensity, 10, 100, DEFAULT_THEME_CONFIGS.sony.waveIntensity),
        accentGlow: pickValid(
          rawSony?.accentGlow,
          ['sony-blue', 'ps-pulse', 'walkman-amber'] as const,
          DEFAULT_THEME_CONFIGS.sony.accentGlow
        ),
        cardElevation: pickValid(
          rawSony?.cardElevation,
          ['flat', 'elevated'] as const,
          DEFAULT_THEME_CONFIGS.sony.cardElevation
        ),
      },
      apple: {
        glassOpacity: clampInt(rawApple?.glassOpacity, 10, 95, DEFAULT_THEME_CONFIGS.apple.glassOpacity),
        specularIntensity: clampInt(rawApple?.specularIntensity, 0, 100, DEFAULT_THEME_CONFIGS.apple.specularIntensity),
        tintMode: pickValid(rawApple?.tintMode, ['clear', 'frosted'] as const, DEFAULT_THEME_CONFIGS.apple.tintMode),
      },
      dark: {
        oledPureBlack: typeof rawDark?.oledPureBlack === 'boolean'
          ? rawDark.oledPureBlack
          : DEFAULT_THEME_CONFIGS.dark.oledPureBlack,
        surfaceContrast: clampInt(rawDark?.surfaceContrast, 0, 100, DEFAULT_THEME_CONFIGS.dark.surfaceContrast),
        accentHighlight: pickValid(
          rawDark?.accentHighlight,
          ['silver', 'emerald', 'crimson', 'indigo'] as const,
          DEFAULT_THEME_CONFIGS.dark.accentHighlight
        ),
      },
      light: {
        daylightWarmth: clampInt(rawLight?.daylightWarmth, 0, 100, DEFAULT_THEME_CONFIGS.light.daylightWarmth),
        borderContrast: pickValid(
          rawLight?.borderContrast,
          ['subtle', 'high'] as const,
          DEFAULT_THEME_CONFIGS.light.borderContrast
        ),
        accentColor: pickValid(
          rawLight?.accentColor,
          ['sky', 'coral', 'sage', 'graphite'] as const,
          DEFAULT_THEME_CONFIGS.light.accentColor
        ),
      },
    };
    const manualPreset: PerformancePreset | null =
      parsed?.manualPreset === 'low' ||
      parsed?.manualPreset === 'medium' ||
      parsed?.manualPreset === 'high' ||
      parsed?.manualPreset === 'extreme'
        ? parsed.manualPreset
        : null;
    const desktopPerf: DesktopPerfSettings = {
      ...DEFAULT_DESKTOP_PERF,
      ...(parsed?.desktopPerf ?? {}),
    };
    const mobilePerf: MobilePerfSettings = {
      ...DEFAULT_MOBILE_PERF,
      ...(parsed?.mobilePerf ?? {}),
    };
    return { theme, configs, manualPreset, desktopPerf, mobilePerf };
  } catch {
    return {
      theme: 'apple',
      configs: DEFAULT_THEME_CONFIGS,
      manualPreset: null,
      desktopPerf: DEFAULT_DESKTOP_PERF,
      mobilePerf: DEFAULT_MOBILE_PERF,
    };
  }
}

/**
 * Imperatively pushes all theme & performance custom properties to :root in O(1)
 * so dragging sliders updates the UI at 60–120fps without waiting on React reconciliation.
 */
export function applyThemeVarsToRoot(
  _theme: AppThemeId,
  configs: AllThemeConfigs,
  preset: PerformancePreset
) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const spec = PERF_PRESET_SPECS[preset];
  const theme: AppThemeId = 'apple';

  root.setAttribute('data-theme', theme);
  root.setAttribute('data-perf', preset);
  root.classList.add('dark');

  // Sony custom properties
  const sonyAccent = SONY_ACCENT_MAP[configs.sony.accentGlow] ?? SONY_ACCENT_MAP['sony-blue'];
  root.style.setProperty('--xmb-wave-intensity', (configs.sony.waveIntensity / 100).toFixed(2));
  root.style.setProperty('--sony-card-shadow', configs.sony.cardElevation === 'elevated' && spec.heavyShadows
    ? '0 14px 36px rgba(0, 0, 0, 0.72), inset 0 1px 0 rgba(255, 255, 255, 0.22)'
    : configs.sony.cardElevation === 'elevated'
    ? '0 8px 20px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.2)'
    : 'inset 0 1px 0 rgba(255, 255, 255, 0.14)');

  // Apple Liquid Glass exclusive custom properties
  const glassOp = Math.min(0.95, Math.max(0.1, configs.apple.glassOpacity / 100));
  const specInt = Math.min(1, Math.max(0, configs.apple.specularIntensity / 100));
  const isFrosted = configs.apple.tintMode === 'frosted';
  const effectiveBlur = spec.disableBackdropFilter ? 0 : spec.appleBlurPx;
  const effectiveSat = spec.disableBackdropFilter
    ? 100
    : Math.round(spec.appleSaturatePct + specInt * 25);

  root.style.setProperty('--glass-opacity', glassOp.toFixed(2));
  root.style.setProperty(
    '--glass-surface-rgb',
    isFrosted ? '32, 42, 62' : '18, 22, 34'
  );
  root.style.setProperty('--glass-blur', `${effectiveBlur}px`);
  root.style.setProperty('--glass-saturate', `${effectiveSat}%`);
  root.style.setProperty('--specular-intensity', specInt.toFixed(2));
  root.style.setProperty('--specular-rim-top', (0.14 + specInt * 0.34).toFixed(2));
  root.style.setProperty('--specular-rim-bottom', (0.04 + specInt * 0.12).toFixed(2));
  root.style.setProperty(
    '--glass-backdrop-filter',
    spec.disableBackdropFilter ? 'none' : `blur(${effectiveBlur}px) saturate(${effectiveSat}%)`
  );

  // Dark custom properties
  const darkAccent = DARK_ACCENT_MAP[configs.dark.accentHighlight] ?? DARK_ACCENT_MAP.silver;
  const darkBase = configs.dark.oledPureBlack ? '#000000' : '#0B0D12';
  const contrastNorm = configs.dark.surfaceContrast / 100;
  const darkCardLum = Math.round(13 + contrastNorm * 17); // 13..30
  const darkBorderAlpha = (0.10 + contrastNorm * 0.16).toFixed(2);
  root.style.setProperty('--dark-canvas-bg', darkBase);
  root.style.setProperty('--dark-surface-bg', `rgb(${darkCardLum}, ${darkCardLum + 2}, ${darkCardLum + 6})`);
  root.style.setProperty('--dark-border-alpha', darkBorderAlpha);
  root.style.setProperty('--dark-oled-mode', configs.dark.oledPureBlack ? '1' : '0');

  // Light custom properties
  const lightAccent = LIGHT_ACCENT_MAP[configs.light.accentColor] ?? LIGHT_ACCENT_MAP.sky;
  const warmth = configs.light.daylightWarmth / 100;
  // Interpolate Cool Crisp White (#F8FAFC) -> Warm Paper (#FBF6EE)
  const bgR = Math.round(248 + warmth * 3);
  const bgG = Math.round(250 - warmth * 4);
  const bgB = Math.round(252 - warmth * 14);
  const cardR = Math.round(255);
  const cardG = Math.round(255 - warmth * 3);
  const cardB = Math.round(255 - warmth * 9);
  root.style.setProperty('--light-canvas-bg', `rgb(${bgR}, ${bgG}, ${bgB})`);
  root.style.setProperty('--light-surface-bg', `rgb(${cardR}, ${cardG}, ${cardB})`);
  root.style.setProperty(
    '--light-border-color',
    configs.light.borderContrast === 'high' ? 'rgba(15, 23, 42, 0.24)' : 'rgba(15, 23, 42, 0.11)'
  );
  root.style.setProperty('--daylight-warmth', warmth.toFixed(2));

  // Active semantic theme accent (permanently Apple Liquid Glass)
  const activeAccent = { color: '#2997FF', rgb: '41, 151, 255' };

  root.style.setProperty('--accent-color', activeAccent.color);
  root.style.setProperty('--accent-rgb', activeAccent.rgb);
  root.style.setProperty('--perf-anim-duration-scale', preset === 'extreme' ? '0.85' : preset === 'medium' ? '1.35' : '1');
}

interface ThemePerfContextValue {
  theme: AppThemeId;
  configs: AllThemeConfigs;
  preset: PerformancePreset;
  manualPreset: PerformancePreset | null;
  presetSpec: PresetRuntimeConfig;
  recommendedPreset: PerformancePreset;
  hardwareProfile: DetectedHardwareProfile | null;
  watchdogToast: string | null;
  dismissWatchdogToast: () => void;
  setTheme: (next: AppThemeId) => void;
  updateSonyConfig: (patch: Partial<SonyThemeConfig>) => void;
  updateAppleConfig: (patch: Partial<AppleThemeConfig>) => void;
  updateDarkConfig: (patch: Partial<DarkThemeConfig>) => void;
  updateLightConfig: (patch: Partial<LightThemeConfig>) => void;
  resetThemeDefaults: (target: AppThemeId) => void;
  setPreset: (next: PerformancePreset) => void;
  desktopPerf: DesktopPerfSettings;
  mobilePerf: MobilePerfSettings;
  updateDesktopPerf: (patch: Partial<DesktopPerfSettings>) => void;
  updateMobilePerf: (patch: Partial<MobilePerfSettings>) => void;
  resetDesktopPerf: () => void;
  resetMobilePerf: () => void;
  previewSliderLive: (
    themeId: AppThemeId,
    patch: Partial<SonyThemeConfig & AppleThemeConfig & DarkThemeConfig & LightThemeConfig>
  ) => void;
}

const ThemePerfContext = createContext<ThemePerfContextValue | null>(null);

export function ThemePerfProvider({ children }: { children: ReactNode }) {
  const initial = useMemo(() => loadPersisted(), []);
  const theme: AppThemeId = 'apple';
  const [configs, setConfigs] = useState<AllThemeConfigs>(initial.configs);
  const [recommendedPreset, setRecommendedPreset] = useState<PerformancePreset>('medium');
  const [preset, setPresetState] = useState<PerformancePreset>(initial.manualPreset ?? 'medium');
  const [manualOverride, setManualOverride] = useState<PerformancePreset | null>(initial.manualPreset);
  const [hardwareProfile, setHardwareProfile] = useState<DetectedHardwareProfile | null>(null);
  const [desktopPerf, setDesktopPerf] = useState<DesktopPerfSettings>(initial.desktopPerf);
  const [mobilePerf, setMobilePerf] = useState<MobilePerfSettings>(initial.mobilePerf);
  const [watchdogToast, setWatchdogToast] = useState<string | null>(null);

  const persistTimerRef = useRef<number | null>(null);
  const configsRef = useRef(configs);
  configsRef.current = configs;
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const presetRef = useRef(preset);
  presetRef.current = preset;
  const manualOverrideRef = useRef(manualOverride);
  manualOverrideRef.current = manualOverride;
  const desktopPerfRef = useRef(desktopPerf);
  desktopPerfRef.current = desktopPerf;
  const mobilePerfRef = useRef(mobilePerf);
  mobilePerfRef.current = mobilePerf;

  const schedulePersist = useCallback(
    (
      nextTheme: AppThemeId,
      nextConfigs: AllThemeConfigs,
      nextManual: PerformancePreset | null,
      nextDesktop: DesktopPerfSettings = desktopPerfRef.current,
      nextMobile: MobilePerfSettings = mobilePerfRef.current
    ) => {
      if (persistTimerRef.current !== null) {
        window.clearTimeout(persistTimerRef.current);
      }
      persistTimerRef.current = window.setTimeout(() => {
        try {
          window.localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify({
              theme: nextTheme,
              configs: nextConfigs,
              manualPreset: nextManual,
              desktopPerf: nextDesktop,
              mobilePerf: nextMobile,
            })
          );
        } catch {
          // Ignore quota errors
        }
      }, 120);
    },
    []
  );

  // Sync CSS custom properties synchronously before paint whenever theme, configs, or preset change
  useLayoutEffect(() => {
    applyThemeVarsToRoot(theme, configs, preset);
  }, [theme, configs, preset]);

  // Initial hardware detection runs ONCE on mount -> recommends & applies preset if user hasn't manually overridden
  useEffect(() => {
    let active = true;
    void detectBrowserHardware().then((hw) => {
      if (!active) return;
      setHardwareProfile(hw);
      const rec = scoreHardwarePreset(hw);
      setRecommendedPreset(rec);
      if (manualOverrideRef.current === null) {
        setPresetState(rec);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Visibility pause + reduced-motion live sync
  useEffect(() => {
    const syncVisibility = () => {
      document.documentElement.classList.toggle('doc-hidden', document.visibilityState === 'hidden');
    };
    syncVisibility();
    document.addEventListener('visibilitychange', syncVisibility, { passive: true });
    return () => {
      document.removeEventListener('visibilitychange', syncVisibility);
    };
  }, []);

  // Automatic Frame-Drop Watchdog (Thermal / Lag Protection for High & Extreme presets)
  useEffect(() => {
    if (preset !== 'high' && preset !== 'extreme') return;
    if (typeof requestAnimationFrame !== 'function') return;

    let rafId = 0;
    let lastTs = performance.now();
    let sustainedSlowMs = 0;
    let cancelled = false;

    const tick = (now: number) => {
      if (cancelled) return;
      if (document.visibilityState === 'visible') {
        const dt = now - lastTs;
        // >50ms frame delta == <20 FPS (ignore huge tab-resume spikes >1000ms)
        if (dt > 50 && dt < 1000) {
          sustainedSlowMs += dt;
          if (sustainedSlowMs >= 3000) {
            const next = stepDownPreset(presetRef.current);
            if (next) {
              setPresetState(next);
              setManualOverride(next);
              schedulePersist(themeRef.current, configsRef.current, next);
              setWatchdogToast(
                `Frame drop detected (<20 FPS) — gracefully stepped down to ${PERF_PRESET_SPECS[next].label} preset.`
              );
            }
            return;
          }
        } else {
          sustainedSlowMs = Math.max(0, sustainedSlowMs - dt * 0.5);
        }
      } else {
        sustainedSlowMs = 0;
      }
      lastTs = now;
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
    };
  }, [preset, schedulePersist]);

  // Cleanup debounce timer on unmount
  useEffect(() => {
    return () => {
      if (persistTimerRef.current !== null) {
        window.clearTimeout(persistTimerRef.current);
      }
    };
  }, []);

  const setTheme = useCallback(
    (_next: AppThemeId) => {
      themeRef.current = 'apple';
      applyThemeVarsToRoot('apple', configsRef.current, presetRef.current);
      schedulePersist('apple', configsRef.current, manualOverrideRef.current);
    },
    [schedulePersist]
  );

  const setPreset = useCallback(
    (next: PerformancePreset) => {
      presetRef.current = next;
      manualOverrideRef.current = next;
      setPresetState(next);
      setManualOverride(next);
      setWatchdogToast(null);
      applyThemeVarsToRoot(themeRef.current, configsRef.current, next);
      schedulePersist(themeRef.current, configsRef.current, next);
    },
    [schedulePersist]
  );

  const previewSliderLive = useCallback(
    (
      themeId: AppThemeId,
      patch: Partial<SonyThemeConfig & AppleThemeConfig & DarkThemeConfig & LightThemeConfig>
    ) => {
      const merged: AllThemeConfigs = {
        ...configsRef.current,
        [themeId]: { ...configsRef.current[themeId], ...patch },
      } as AllThemeConfigs;
      applyThemeVarsToRoot(themeRef.current, merged, presetRef.current);
    },
    []
  );

  const updateSonyConfig = useCallback(
    (patch: Partial<SonyThemeConfig>) => {
      setConfigs((prev) => {
        const next: AllThemeConfigs = { ...prev, sony: { ...prev.sony, ...patch } };
        configsRef.current = next;
        applyThemeVarsToRoot(themeRef.current, next, presetRef.current);
        schedulePersist(themeRef.current, next, manualOverrideRef.current);
        return next;
      });
    },
    [schedulePersist]
  );

  const updateAppleConfig = useCallback(
    (patch: Partial<AppleThemeConfig>) => {
      setConfigs((prev) => {
        const next: AllThemeConfigs = { ...prev, apple: { ...prev.apple, ...patch } };
        configsRef.current = next;
        applyThemeVarsToRoot(themeRef.current, next, presetRef.current);
        schedulePersist(themeRef.current, next, manualOverrideRef.current);
        return next;
      });
    },
    [schedulePersist]
  );

  const updateDarkConfig = useCallback(
    (patch: Partial<DarkThemeConfig>) => {
      setConfigs((prev) => {
        const next: AllThemeConfigs = { ...prev, dark: { ...prev.dark, ...patch } };
        configsRef.current = next;
        applyThemeVarsToRoot(themeRef.current, next, presetRef.current);
        schedulePersist(themeRef.current, next, manualOverrideRef.current);
        return next;
      });
    },
    [schedulePersist]
  );

  const updateLightConfig = useCallback(
    (patch: Partial<LightThemeConfig>) => {
      setConfigs((prev) => {
        const next: AllThemeConfigs = { ...prev, light: { ...prev.light, ...patch } };
        configsRef.current = next;
        applyThemeVarsToRoot(themeRef.current, next, presetRef.current);
        schedulePersist(themeRef.current, next, manualOverrideRef.current);
        return next;
      });
    },
    [schedulePersist]
  );

  const resetThemeDefaults = useCallback(
    (target: AppThemeId) => {
      setConfigs((prev) => {
        const next: AllThemeConfigs = {
          ...prev,
          [target]: { ...DEFAULT_THEME_CONFIGS[target] },
        };
        configsRef.current = next;
        applyThemeVarsToRoot(themeRef.current, next, presetRef.current);
        schedulePersist(themeRef.current, next, manualOverrideRef.current);
        return next;
      });
    },
    [schedulePersist]
  );

  const updateDesktopPerf = useCallback(
    (patch: Partial<DesktopPerfSettings>) => {
      setDesktopPerf((prev) => {
        const next = { ...prev, ...patch };
        desktopPerfRef.current = next;
        schedulePersist(themeRef.current, configsRef.current, manualOverrideRef.current, next, mobilePerfRef.current);
        return next;
      });
    },
    [schedulePersist]
  );

  const updateMobilePerf = useCallback(
    (patch: Partial<MobilePerfSettings>) => {
      setMobilePerf((prev) => {
        const next = { ...prev, ...patch };
        mobilePerfRef.current = next;
        schedulePersist(themeRef.current, configsRef.current, manualOverrideRef.current, desktopPerfRef.current, next);
        return next;
      });
    },
    [schedulePersist]
  );

  const resetDesktopPerf = useCallback(() => {
    setDesktopPerf(DEFAULT_DESKTOP_PERF);
    desktopPerfRef.current = DEFAULT_DESKTOP_PERF;
    schedulePersist(themeRef.current, configsRef.current, manualOverrideRef.current, DEFAULT_DESKTOP_PERF, mobilePerfRef.current);
  }, [schedulePersist]);

  const resetMobilePerf = useCallback(() => {
    setMobilePerf(DEFAULT_MOBILE_PERF);
    mobilePerfRef.current = DEFAULT_MOBILE_PERF;
    schedulePersist(themeRef.current, configsRef.current, manualOverrideRef.current, desktopPerfRef.current, DEFAULT_MOBILE_PERF);
  }, [schedulePersist]);

  const dismissWatchdogToast = useCallback(() => setWatchdogToast(null), []);

  const value = useMemo<ThemePerfContextValue>(
    () => ({
      theme,
      configs,
      preset,
      manualPreset: manualOverride,
      presetSpec: PERF_PRESET_SPECS[preset],
      recommendedPreset,
      hardwareProfile,
      watchdogToast,
      dismissWatchdogToast,
      setTheme,
      updateSonyConfig,
      updateAppleConfig,
      updateDarkConfig,
      updateLightConfig,
      resetThemeDefaults,
      setPreset,
      desktopPerf,
      mobilePerf,
      updateDesktopPerf,
      updateMobilePerf,
      resetDesktopPerf,
      resetMobilePerf,
      previewSliderLive,
    }),
    [
      theme,
      configs,
      preset,
      manualOverride,
      recommendedPreset,
      hardwareProfile,
      watchdogToast,
      dismissWatchdogToast,
      setTheme,
      updateSonyConfig,
      updateAppleConfig,
      updateDarkConfig,
      updateLightConfig,
      resetThemeDefaults,
      setPreset,
      desktopPerf,
      mobilePerf,
      updateDesktopPerf,
      updateMobilePerf,
      resetDesktopPerf,
      resetMobilePerf,
      previewSliderLive,
    ]
  );

  return <ThemePerfContext.Provider value={value}>{children}</ThemePerfContext.Provider>;
}

export function useThemePerf(): ThemePerfContextValue {
  const ctx = useContext(ThemePerfContext);
  if (!ctx) throw new Error('useThemePerf must be used inside ThemePerfProvider');
  return ctx;
}
