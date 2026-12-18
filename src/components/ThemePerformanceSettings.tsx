import { memo, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Cpu,
  Gauge,
  Moon,
  Palette,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Sun,
} from 'lucide-react';
import {
  type AppThemeId,
  type DarkAccentHighlight,
  type LightAccentColor,
  type SonyAccentGlow,
  useThemePerf,
} from '../context/ThemePerfContext';
import {
  PERF_PRESET_SPECS,
  type PerformancePreset,
} from '../utils/hardwarePerf';
import { playPs5Sound } from '../utils/ps5Audio';

const THEME_ITEMS: readonly {
  id: AppThemeId;
  name: string;
  tag: string;
  summary: string;
}[] = [
  {
    id: 'sony',
    name: 'Sony',
    tag: 'Default',
    summary: 'Solid signature surfaces + XMB wave',
  },
  {
    id: 'apple',
    name: 'Apple',
    tag: 'Liquid Glass',
    summary: 'Translucent blur, specular rim + Aurora',
  },
  {
    id: 'dark',
    name: 'Dark',
    tag: 'Solid / OLED',
    summary: 'Low-glare charcoal or pure #000000',
  },
  {
    id: 'light',
    name: 'Light',
    tag: 'Daylight',
    summary: 'Crisp sunlit paper + high legibility',
  },
];

const PRESET_ORDER: readonly PerformancePreset[] = ['low', 'medium', 'high', 'extreme'];

interface LiveRangeSliderProps {
  id: string;
  label: string;
  min: number;
  max: number;
  value: number;
  unit?: string;
  minLabel?: string;
  maxLabel?: string;
  onLivePreview: (val: number) => void;
  onCommit: (val: number) => void;
}

/**
 * Isolated zero-lag range slider: updates :root CSS variables directly at 60–120fps
 * on every drag frame while debouncing React context commits to avoid parent re-renders.
 */
const LiveRangeSlider = memo(function LiveRangeSlider({
  id,
  label,
  min,
  max,
  value,
  unit = '%',
  minLabel,
  maxLabel,
  onLivePreview,
  onCommit,
}: LiveRangeSliderProps) {
  const [localVal, setLocalVal] = useState(value);
  const commitTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (commitTimerRef.current !== null) {
      window.clearTimeout(commitTimerRef.current);
      commitTimerRef.current = null;
    }
    setLocalVal(value);
  }, [value]);

  useEffect(() => {
    return () => {
      if (commitTimerRef.current !== null) {
        window.clearTimeout(commitTimerRef.current);
      }
    };
  }, []);

  const handleInput = (next: number) => {
    setLocalVal(next);
    onLivePreview(next);
    if (commitTimerRef.current !== null) {
      window.clearTimeout(commitTimerRef.current);
    }
    commitTimerRef.current = window.setTimeout(() => {
      onCommit(next);
    }, 90);
  };

  const flushCommit = (next: number) => {
    if (commitTimerRef.current !== null) {
      window.clearTimeout(commitTimerRef.current);
      commitTimerRef.current = null;
    }
    onCommit(next);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <label htmlFor={id} className="theme-text-secondary font-medium">
          {label}
        </label>
        <span
          data-testid={`${id}-value`}
          className="font-mono text-[11px] font-semibold theme-text-primary tabular-nums"
        >
          {localVal}
          {unit}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        value={localVal}
        onChange={(e) => handleInput(Number(e.target.value))}
        onPointerUp={(e) => flushCommit(Number((e.target as HTMLInputElement).value))}
        onPointerCancel={(e) => flushCommit(Number((e.target as HTMLInputElement).value))}
        onBlur={(e) => flushCommit(Number((e.target as HTMLInputElement).value))}
        onKeyUp={(e) => flushCommit(Number((e.target as HTMLInputElement).value))}
        className="sony-slider w-full cursor-pointer"
        style={{
          background: `linear-gradient(to right, var(--accent-color) 0%, var(--accent-color) ${
            ((localVal - min) / Math.max(1, max - min)) * 100
          }%, var(--app-border) ${((localVal - min) / Math.max(1, max - min)) * 100}%, var(--app-border) 100%)`,
        }}
      />
      {(minLabel || maxLabel) && (
        <div className="flex items-center justify-between text-[9.5px] font-mono theme-text-muted">
          <span>{minLabel}</span>
          <span>{maxLabel}</span>
        </div>
      )}
    </div>
  );
});

export const ThemePerformanceSettings = memo(function ThemePerformanceSettings({
  compact = false,
}: {
  compact?: boolean;
}) {
  const {
    theme,
    configs,
    preset,
    presetSpec,
    recommendedPreset,
    hardwareProfile,
    setTheme,
    updateSonyConfig,
    updateAppleConfig,
    updateDarkConfig,
    updateLightConfig,
    resetThemeDefaults,
    setPreset,
    previewSliderLive,
  } = useThemePerf();

  const [customizeExpanded, setCustomizeExpanded] = useState(true);
  const idPrefix = compact ? 'apk' : 'web';

  const activeThemeMeta = THEME_ITEMS.find((t) => t.id === theme) ?? THEME_ITEMS[0];

  return (
    <div className={compact ? 'space-y-3' : 'space-y-5'}>
      {/* ================================================================
          SECTION A: THEME SELECTOR + EXPANDABLE PER-THEME CUSTOMIZATION
          ================================================================ */}
      <div
        className={`rounded-[10px] border theme-border p-3 ${compact ? 'space-y-2.5' : 'space-y-3.5'}`}
        style={{ backgroundColor: 'var(--app-surface)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-mono text-[10px] tracking-[0.11em] uppercase theme-text-primary">
            <Palette className="w-3.5 h-3.5 theme-accent-text" aria-hidden="true" />
            <span>Themes</span>
          </div>
          <span className="font-mono text-[9.5px] uppercase theme-text-muted">
            {activeThemeMeta.name} Active
          </span>
        </div>

        {/* 4 Theme Cards */}
        <div
          role="radiogroup"
          aria-label="Application Theme"
          className="grid grid-cols-2 gap-2"
        >
          {THEME_ITEMS.map((item) => {
            const active = theme === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={active}
                data-testid={`${idPrefix}-theme-${item.id}`}
                onClick={() => {
                  void playPs5Sound('select');
                  setTheme(item.id);
                  setCustomizeExpanded(true);
                }}
                className="text-left rounded-[8px] border px-2.5 py-2 transition-colors duration-150 cursor-pointer focus-visible:outline focus-visible:outline-2"
                style={{
                  borderColor: active ? 'var(--accent-color)' : 'var(--app-border)',
                  backgroundColor: active ? 'rgba(var(--accent-rgb), 0.14)' : 'var(--app-surface-raised)',
                }}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11.5px] font-semibold theme-text-primary flex items-center gap-1.5">
                    {item.id === 'apple' && <Sparkles className="w-3 h-3 theme-accent-text" aria-hidden="true" />}
                    {item.id === 'dark' && <Moon className="w-3 h-3 theme-accent-text" aria-hidden="true" />}
                    {item.id === 'light' && <Sun className="w-3 h-3 theme-accent-text" aria-hidden="true" />}
                    {item.name}
                  </span>
                  <span
                    className="font-mono text-[8.5px] uppercase tracking-[0.06em] px-1.5 py-0.5 rounded-[4px]"
                    style={{
                      backgroundColor: active ? 'var(--accent-color)' : 'var(--app-surface)',
                      color: active ? (theme === 'light' || item.id === 'light' ? '#FFFFFF' : '#05070B') : 'var(--app-text-secondary)',
                    }}
                  >
                    {item.tag}
                  </span>
                </div>
                <div className="text-[9.5px] theme-text-secondary mt-1 leading-snug">
                  {item.summary}
                </div>
              </button>
            );
          })}
        </div>

        {/* Expandable "Customize [Theme Name]" Card */}
        <div
          className="rounded-[8px] border theme-border overflow-hidden"
          style={{ backgroundColor: 'var(--app-surface-raised)' }}
        >
          <button
            type="button"
            aria-expanded={customizeExpanded}
            onClick={() => {
              void playPs5Sound('nav');
              setCustomizeExpanded((prev) => !prev);
            }}
            className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer"
          >
            <span className="text-[11px] font-semibold tracking-[0.04em] theme-text-primary">
              Customize {activeThemeMeta.name}
            </span>
            {customizeExpanded ? (
              <ChevronUp className="w-4 h-4 theme-text-secondary" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4 theme-text-secondary" aria-hidden="true" />
            )}
          </button>

          {customizeExpanded && (
            <div className="px-3 pb-3 pt-1 border-t theme-border space-y-3">
              {/* 1. SONY CUSTOMIZATION */}
              {theme === 'sony' && (
                <>
                  <LiveRangeSlider
                    id={`${idPrefix}-sony-wave`}
                    label="XMB Ambient Wave Intensity"
                    min={10}
                    max={100}
                    value={configs.sony.waveIntensity}
                    minLabel="Subtle"
                    maxLabel="Vivid Ribbon"
                    onLivePreview={(waveIntensity) => previewSliderLive('sony', { waveIntensity })}
                    onCommit={(waveIntensity) => updateSonyConfig({ waveIntensity })}
                  />

                  <div className="space-y-1.5">
                    <div className="text-[11px] theme-text-secondary font-medium">Accent Glow</div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'sony-blue', label: 'Classic Sony Blue', swatch: '#60A5FA' },
                          { id: 'ps-pulse', label: 'PlayStation Pulse', swatch: '#818CF8' },
                          { id: 'walkman-amber', label: 'Walkman Amber', swatch: '#F59E0B' },
                        ] as const
                      ).map((opt) => {
                        const selected = configs.sony.accentGlow === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            title={opt.label}
                            onClick={() => {
                              void playPs5Sound('select');
                              updateSonyConfig({ accentGlow: opt.id as SonyAccentGlow });
                            }}
                            className="px-2 py-1.5 rounded-[6px] border text-[9.5px] font-medium flex items-center gap-1.5 cursor-pointer"
                            style={{
                              borderColor: selected ? opt.swatch : 'var(--app-border)',
                              backgroundColor: selected ? 'rgba(var(--accent-rgb), 0.14)' : 'var(--app-surface)',
                              color: 'var(--app-text-primary)',
                            }}
                          >
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: opt.swatch }}
                            />
                            <span className="truncate">{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] theme-text-secondary font-medium">
                      Card Elevation &amp; Shadow Depth
                    </span>
                    <div className="inline-grid grid-cols-2 rounded-[6px] border theme-border overflow-hidden">
                      {(['flat', 'elevated'] as const).map((mode) => {
                        const active = configs.sony.cardElevation === mode;
                        return (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => {
                              void playPs5Sound('select');
                              updateSonyConfig({ cardElevation: mode });
                            }}
                            className="px-2.5 py-1 text-[10px] uppercase font-mono cursor-pointer"
                            style={{
                              backgroundColor: active ? 'var(--accent-color)' : 'transparent',
                              color: active ? '#05070B' : 'var(--app-text-secondary)',
                            }}
                          >
                            {mode === 'flat' ? 'Flat' : 'Elevated'}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}

              {/* 2. APPLE EXCLUSIVE LIQUID GLASS CUSTOMIZATION */}
              {theme === 'apple' && (
                <>
                  <LiveRangeSlider
                    id={`${idPrefix}-apple-opacity`}
                    label="Glass Opacity"
                    min={10}
                    max={95}
                    value={configs.apple.glassOpacity}
                    minLabel="10% Ultra-Clear"
                    maxLabel="95% Frosted Solid"
                    onLivePreview={(glassOpacity) => previewSliderLive('apple', { glassOpacity })}
                    onCommit={(glassOpacity) => updateAppleConfig({ glassOpacity })}
                  />

                  <LiveRangeSlider
                    id={`${idPrefix}-apple-specular`}
                    label="Specular Edge & Refraction Intensity"
                    min={0}
                    max={100}
                    value={configs.apple.specularIntensity}
                    minLabel="Soft Rim"
                    maxLabel="Crisp Specular"
                    onLivePreview={(specularIntensity) =>
                      previewSliderLive('apple', { specularIntensity })
                    }
                    onCommit={(specularIntensity) => updateAppleConfig({ specularIntensity })}
                  />

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] theme-text-secondary font-medium">Tint Mode</span>
                    <div className="inline-grid grid-cols-2 rounded-[6px] border theme-border overflow-hidden">
                      {(
                        [
                          { id: 'clear', label: 'Adaptive Clear' },
                          { id: 'frosted', label: 'Frosted Frost' },
                        ] as const
                      ).map((opt) => {
                        const active = configs.apple.tintMode === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              void playPs5Sound('select');
                              updateAppleConfig({ tintMode: opt.id });
                            }}
                            className="px-2 py-1 text-[10px] font-medium cursor-pointer"
                            style={{
                              backgroundColor: active ? 'var(--accent-color)' : 'transparent',
                              color: active ? '#05070B' : 'var(--app-text-secondary)',
                            }}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {preset === 'low' && (
                    <div className="text-[10px] font-mono theme-text-muted leading-snug pt-0.5">
                      Low preset active: frosted backdrop blur disabled for maximum battery/FPS; Glass Opacity tint remains active.
                    </div>
                  )}
                </>
              )}

              {/* 3. DARK THEME CUSTOMIZATION */}
              {theme === 'dark' && (
                <>
                  <label className="flex items-center justify-between gap-2 text-[11px] theme-text-primary cursor-pointer">
                    <span>Pure OLED Black Mode (#000000)</span>
                    <input
                      type="checkbox"
                      data-testid={`${idPrefix}-dark-oled`}
                      checked={configs.dark.oledPureBlack}
                      onChange={(e) => {
                        void playPs5Sound('select');
                        updateDarkConfig({ oledPureBlack: e.target.checked });
                      }}
                      className="w-4 h-4 accent-[var(--accent-color)] cursor-pointer"
                    />
                  </label>

                  <LiveRangeSlider
                    id={`${idPrefix}-dark-contrast`}
                    label="Surface Contrast"
                    min={0}
                    max={100}
                    value={configs.dark.surfaceContrast}
                    minLabel="Soft Charcoal"
                    maxLabel="High-Contrast Slate"
                    onLivePreview={(surfaceContrast) =>
                      previewSliderLive('dark', { surfaceContrast })
                    }
                    onCommit={(surfaceContrast) => updateDarkConfig({ surfaceContrast })}
                  />

                  <div className="space-y-1.5">
                    <div className="text-[11px] theme-text-secondary font-medium">
                      Accent Highlight
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      {(
                        [
                          { id: 'silver', label: 'Slate Silver', swatch: '#CBD5E1' },
                          { id: 'emerald', label: 'Emerald', swatch: '#34D399' },
                          { id: 'crimson', label: 'Crimson', swatch: '#FB7185' },
                          { id: 'indigo', label: 'Indigo', swatch: '#818CF8' },
                        ] as const
                      ).map((opt) => {
                        const selected = configs.dark.accentHighlight === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            title={opt.label}
                            onClick={() => {
                              void playPs5Sound('select');
                              updateDarkConfig({ accentHighlight: opt.id as DarkAccentHighlight });
                            }}
                            className="px-2 py-1.5 rounded-[6px] border text-[9.5px] font-medium flex items-center gap-1.5 cursor-pointer"
                            style={{
                              borderColor: selected ? opt.swatch : 'var(--app-border)',
                              backgroundColor: selected ? 'rgba(var(--accent-rgb), 0.14)' : 'var(--app-surface)',
                              color: 'var(--app-text-primary)',
                            }}
                          >
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: opt.swatch }}
                            />
                            <span className="truncate">{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}

              {/* 4. LIGHT THEME CUSTOMIZATION */}
              {theme === 'light' && (
                <>
                  <LiveRangeSlider
                    id={`${idPrefix}-light-warmth`}
                    label="Daylight Warmth"
                    min={0}
                    max={100}
                    value={configs.light.daylightWarmth}
                    minLabel="Cool Crisp White"
                    maxLabel="Warm Paper Tint"
                    onLivePreview={(daylightWarmth) =>
                      previewSliderLive('light', { daylightWarmth })
                    }
                    onCommit={(daylightWarmth) => updateLightConfig({ daylightWarmth })}
                  />

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] theme-text-secondary font-medium">
                      Border &amp; Divider Contrast
                    </span>
                    <div className="inline-grid grid-cols-2 rounded-[6px] border theme-border overflow-hidden">
                      {(
                        [
                          { id: 'subtle', label: 'Subtle' },
                          { id: 'high', label: 'High-Contrast' },
                        ] as const
                      ).map((opt) => {
                        const active = configs.light.borderContrast === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              void playPs5Sound('select');
                              updateLightConfig({ borderContrast: opt.id });
                            }}
                            className="px-2.5 py-1 text-[10px] font-medium cursor-pointer"
                            style={{
                              backgroundColor: active ? 'var(--accent-color)' : 'transparent',
                              color: active ? '#FFFFFF' : 'var(--app-text-secondary)',
                            }}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11px] theme-text-secondary font-medium">Accent Color</div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      {(
                        [
                          { id: 'sky', label: 'Sky Blue', swatch: '#0284C7' },
                          { id: 'coral', label: 'Coral', swatch: '#EA580C' },
                          { id: 'sage', label: 'Sage', swatch: '#059669' },
                          { id: 'graphite', label: 'Graphite', swatch: '#334155' },
                        ] as const
                      ).map((opt) => {
                        const selected = configs.light.accentColor === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            title={opt.label}
                            onClick={() => {
                              void playPs5Sound('select');
                              updateLightConfig({ accentColor: opt.id as LightAccentColor });
                            }}
                            className="px-2 py-1.5 rounded-[6px] border text-[9.5px] font-medium flex items-center gap-1.5 cursor-pointer"
                            style={{
                              borderColor: selected ? opt.swatch : 'var(--app-border)',
                              backgroundColor: selected ? 'rgba(var(--accent-rgb), 0.12)' : 'var(--app-surface)',
                              color: 'var(--app-text-primary)',
                            }}
                          >
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: opt.swatch }}
                            />
                            <span className="truncate">{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}

              {/* Reset Theme Defaults */}
              <div className="pt-2 border-t theme-border flex justify-end">
                <button
                  type="button"
                  data-testid={`${idPrefix}-reset-theme`}
                  onClick={() => {
                    void playPs5Sound('back');
                    resetThemeDefaults(theme);
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[6px] border theme-border text-[10px] font-mono uppercase theme-text-secondary hover:theme-text-primary cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  Reset Theme Defaults
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ================================================================
          SECTION B: HARDWARE-AWARE CPU/GPU PERFORMANCE PRESETS + STABILITY
          ================================================================ */}
      <div
        className={`rounded-[10px] border theme-border p-3 ${compact ? 'space-y-2.5' : 'space-y-3'}`}
        style={{ backgroundColor: 'var(--app-surface)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-mono text-[10px] tracking-[0.11em] uppercase theme-text-primary">
            <Gauge className="w-3.5 h-3.5 theme-accent-text" aria-hidden="true" />
            <span>CPU &amp; GPU Performance Preset</span>
          </div>
          <span className="font-mono text-[9.5px] uppercase theme-accent-text font-semibold">
            {presetSpec.label}
          </span>
        </div>

        {/* Detected Device Hardware Readout */}
        <div
          className="rounded-[8px] border theme-border px-2.5 py-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 font-mono text-[9.5px] theme-text-secondary"
          style={{ backgroundColor: 'var(--app-surface-raised)' }}
        >
          <span className="inline-flex items-center gap-1.5 theme-text-primary">
            <Cpu className="w-3 h-3 theme-accent-text shrink-0" aria-hidden="true" />
            {hardwareProfile
              ? `${hardwareProfile.cpuCores ?? 'Auto'} cores · ${
                  hardwareProfile.deviceMemoryGb !== null
                    ? `${hardwareProfile.deviceMemoryGb}GB RAM`
                    : 'RAM auto'
                } · ${hardwareProfile.estimatedHz}Hz`
              : 'Scanning CPU/GPU capabilities...'}
          </span>
          {hardwareProfile && (
            <span className="truncate max-w-[200px] theme-text-muted" title={hardwareProfile.gpuRenderer}>
              GPU: {hardwareProfile.gpuTier.toUpperCase()} ({hardwareProfile.gpuRenderer.slice(0, 26)})
            </span>
          )}
        </div>

        {/* 4 Performance Presets */}
        <div
          role="radiogroup"
          aria-label="CPU and GPU Performance Preset"
          className="grid grid-cols-2 gap-2"
        >
          {PRESET_ORDER.map((key) => {
            const spec = PERF_PRESET_SPECS[key];
            const active = preset === key;
            const isRecommended = recommendedPreset === key;
            const fpsTag =
              spec.bgFrameCapFps === 0
                ? 'Static · 0px'
                : spec.bgFrameCapFps >= 120
                ? 'Uncapped · 40px'
                : `${spec.bgFrameCapFps}fps · ${spec.appleBlurPx}px`;
            return (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={active}
                data-testid={`${idPrefix}-perf-${key}`}
                onClick={() => {
                  void playPs5Sound('select');
                  setPreset(key);
                }}
                className="text-left rounded-[8px] border px-2.5 py-2 transition-colors duration-150 cursor-pointer"
                style={{
                  borderColor: active ? 'var(--accent-color)' : 'var(--app-border)',
                  backgroundColor: active ? 'rgba(var(--accent-rgb), 0.14)' : 'var(--app-surface-raised)',
                }}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-semibold theme-text-primary">
                    {spec.label}
                  </span>
                  <span className="font-mono text-[9px] theme-text-muted">
                    {fpsTag}
                  </span>
                </div>
                {isRecommended && (
                  <div
                    data-testid={`${idPrefix}-recommended-badge`}
                    className="mt-1 inline-block font-mono text-[8.5px] uppercase tracking-[0.05em] px-1.5 py-0.5 rounded-[4px] font-semibold"
                    style={{
                      backgroundColor: 'rgba(var(--accent-rgb), 0.18)',
                      color: 'var(--accent-color)',
                    }}
                  >
                    Recommended for your device
                  </div>
                )}
                <p className="text-[9.5px] theme-text-secondary mt-1 leading-snug">
                  {spec.shortDesc}
                </p>
              </button>
            );
          })}
        </div>

        {/* Stability Safeguards Summary */}
        <div className="flex items-start gap-2 text-[9.5px] theme-text-muted pt-0.5 leading-snug">
          <ShieldCheck className="w-3.5 h-3.5 theme-accent-text shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Stability engine active: automatic &lt;20 FPS frame-drop watchdog, background tab animation pause, and OS Reduced Motion support.
          </span>
        </div>
      </div>
    </div>
  );
});
