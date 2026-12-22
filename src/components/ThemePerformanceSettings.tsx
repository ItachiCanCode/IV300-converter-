import { memo, useEffect, useRef, useState } from 'react';
import {
  Cpu,
  Gauge,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useThemePerf } from '../context/ThemePerfContext';
import {
  PERF_PRESET_SPECS,
  type PerformancePreset,
} from '../utils/hardwarePerf';
import { playPs5Sound } from '../utils/ps5Audio';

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
    configs,
    preset,
    presetSpec,
    recommendedPreset,
    hardwareProfile,
    updateAppleConfig,
    resetThemeDefaults,
    setPreset,
    previewSliderLive,
  } = useThemePerf();

  const idPrefix = compact ? 'apk' : 'web';

  return (
    <div className={compact ? 'space-y-3' : 'space-y-5'}>
      {/* ================================================================
          SECTION A: PERMANENT APPLE LIQUID GLASS TUNING
          ================================================================ */}
      <div
        className={`apple-glass-subtle rounded-[12px] p-3.5 ${compact ? 'space-y-2.5' : 'space-y-3.5'}`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-mono text-[10px] tracking-[0.11em] uppercase theme-text-primary">
            <Sparkles className="w-3.5 h-3.5 theme-accent-text" aria-hidden="true" />
            <span>Apple Liquid Glass</span>
          </div>
          <span className="font-mono text-[9.5px] uppercase theme-text-muted">
            Always Active
          </span>
        </div>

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
          <div className="inline-grid grid-cols-2 rounded-[8px] border theme-border overflow-hidden">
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
                  className="px-2.5 py-1 text-[10px] font-medium cursor-pointer"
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

        <div className="pt-2 border-t theme-border flex justify-end">
          <button
            type="button"
            data-testid={`${idPrefix}-reset-theme`}
            onClick={() => {
              void playPs5Sound('back');
              resetThemeDefaults('apple');
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] border theme-border text-[10px] font-mono uppercase theme-text-secondary hover:theme-text-primary cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            Reset Glass Defaults
          </button>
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
