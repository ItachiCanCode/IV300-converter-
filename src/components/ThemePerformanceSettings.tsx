import { memo, useEffect, useRef, useState } from 'react';
import {
  BatteryCharging,
  Cpu,
  Gauge,
  Monitor,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Thermometer,
} from 'lucide-react';
import { useThemePerf } from '../context/ThemePerfContext';
import {
  PERF_PRESET_SPECS,
  type BatteryPolicy,
  type DesktopBackend,
  type DesktopSpeedPreset,
  type DesktopThreadCap,
  type DeviceClass,
  type MobileBitrateTier,
  type MobileCoreCap,
  type MobileEncoder,
  type PerformancePreset,
  type ThermalGuardMode,
} from '../utils/hardwarePerf';
import { playPs5Sound } from '../utils/ps5Audio';

const PRESET_ORDER: readonly PerformancePreset[] = ['low', 'medium', 'high', 'extreme'];

const DESKTOP_BACKENDS: readonly { id: DesktopBackend; label: string }[] = [
  { id: 'auto', label: 'Auto GPU' },
  { id: 'nvenc', label: 'NVENC' },
  { id: 'qsv', label: 'QuickSync' },
  { id: 'amf', label: 'AMF' },
  { id: 'videotoolbox', label: 'VideoToolbox' },
  { id: 'vaapi', label: 'VAAPI' },
  { id: 'cpu', label: 'CPU x264' },
];

const DESKTOP_THREADS: readonly { id: DesktopThreadCap; label: string }[] = [
  { id: 'all', label: 'All Cores' },
  { id: '75', label: '75%' },
  { id: '50', label: '50% Quiet' },
  { id: '4', label: '4 Threads' },
];

const DESKTOP_SPEEDS: readonly { id: DesktopSpeedPreset; label: string }[] = [
  { id: 'ultrafast', label: 'UltraFast' },
  { id: 'fast', label: 'Fast' },
  { id: 'balanced', label: 'Balanced' },
  { id: 'quality', label: 'Quality' },
  { id: 'archive', label: 'Archive' },
];

const MOBILE_ENCODERS: readonly { id: MobileEncoder; label: string }[] = [
  { id: 'mediacodec', label: 'SoC Hardware' },
  { id: 'hybrid', label: 'Hybrid' },
  { id: 'software', label: 'Software Safe' },
];

const MOBILE_THERMAL: readonly { id: ThermalGuardMode; label: string }[] = [
  { id: 'strict', label: 'Strict' },
  { id: 'balanced', label: 'Balanced' },
  { id: 'off', label: 'Off' },
];

const MOBILE_BATTERY: readonly { id: BatteryPolicy; label: string }[] = [
  { id: 'charging', label: 'Charging Only' },
  { id: 'pause30', label: 'Pause ≤ 30%' },
  { id: 'allow', label: 'Allow on Battery' },
];

const MOBILE_CORES: readonly { id: MobileCoreCap; label: string }[] = [
  { id: 'eco', label: 'Eco (2–4)' },
  { id: 'balanced', label: 'Balanced' },
  { id: 'full', label: 'Full' },
];

const MOBILE_BITRATES: readonly { id: MobileBitrateTier; label: string }[] = [
  { id: 'battery', label: '~4 Mbps' },
  { id: 'balanced', label: '~6 Mbps' },
  { id: 'quality', label: '~8.5 Mbps' },
];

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

function SegmentedRow<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { id: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="text-[11px] font-medium theme-text-secondary">{label}</div>
      <div className="flex flex-wrap gap-1.5">
        {options.map((opt) => {
          const active = value === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                void playPs5Sound('select');
                onChange(opt.id);
              }}
              className="px-2.5 py-1.5 rounded-[8px] border text-[10px] font-medium cursor-pointer transition-[background-color,border-color,color,transform] duration-[200ms] ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.96]"
              style={{
                borderColor: active ? 'var(--accent-color)' : 'var(--app-border)',
                backgroundColor: active ? 'var(--accent-color)' : 'var(--app-surface-raised)',
                color: active ? '#05070B' : 'var(--app-text-secondary)',
              }}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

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
    desktopPerf,
    mobilePerf,
    updateAppleConfig,
    updateDesktopPerf,
    updateMobilePerf,
    resetThemeDefaults,
    resetDesktopPerf,
    resetMobilePerf,
    setPreset,
    previewSliderLive,
  } = useThemePerf();

  const idPrefix = compact ? 'apk' : 'web';
  const [profileTab, setProfileTab] = useState<DeviceClass>(
    compact ? 'mobile' : hardwareProfile?.deviceClass ?? 'desktop'
  );

  useEffect(() => {
    if (!compact && hardwareProfile?.deviceClass) {
      setProfileTab(hardwareProfile.deviceClass);
    }
  }, [compact, hardwareProfile?.deviceClass]);

  return (
    <div className={compact ? 'space-y-3' : 'space-y-5'}>
      {/* SECTION A: LIQUID GLASS TUNING */}
      <div className={`apple-glass-subtle rounded-[12px] p-3.5 ${compact ? 'space-y-2.5' : 'space-y-3.5'}`}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-mono text-[10px] tracking-[0.11em] uppercase theme-text-primary">
            <Sparkles className="w-3.5 h-3.5 theme-accent-text" aria-hidden="true" />
            <span>Liquid Glass</span>
          </div>
          <span className="font-mono text-[9.5px] uppercase theme-text-muted">Always Active</span>
        </div>

        <LiveRangeSlider
          id={`${idPrefix}-glass-opacity`}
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
          id={`${idPrefix}-glass-specular`}
          label="Specular Edge & Refraction"
          min={0}
          max={100}
          value={configs.apple.specularIntensity}
          minLabel="Soft Rim"
          maxLabel="Crisp Specular"
          onLivePreview={(specularIntensity) => previewSliderLive('apple', { specularIntensity })}
          onCommit={(specularIntensity) => updateAppleConfig({ specularIntensity })}
        />

        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] theme-text-secondary font-medium">Tint Mode</span>
          <div className="inline-grid grid-cols-2 rounded-[8px] border theme-border overflow-hidden">
            {(
              [
                { id: 'clear', label: 'Adaptive Clear' },
                { id: 'frosted', label: 'Deep Frosted' },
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
            Reset Glass
          </button>
        </div>
      </div>

      {/* SECTION B: SEPARATE PC vs MOBILE PERFORMANCE PROFILES */}
      <div
        className={`rounded-[12px] border theme-border p-3.5 ${compact ? 'space-y-3' : 'space-y-4'}`}
        style={{ backgroundColor: 'var(--app-surface)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-mono text-[10px] tracking-[0.11em] uppercase theme-text-primary">
            <Gauge className="w-3.5 h-3.5 theme-accent-text" aria-hidden="true" />
            <span>Encoder Performance</span>
          </div>
          <div className="inline-grid grid-cols-2 rounded-[8px] border theme-border overflow-hidden">
            <button
              type="button"
              onClick={() => {
                void playPs5Sound('select');
                setProfileTab('desktop');
              }}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1 text-[10px] font-medium cursor-pointer"
              style={{
                backgroundColor: profileTab === 'desktop' ? 'var(--accent-color)' : 'transparent',
                color: profileTab === 'desktop' ? '#05070B' : 'var(--app-text-secondary)',
              }}
            >
              <Monitor className="w-3 h-3" aria-hidden="true" />
              PC / Desktop
            </button>
            <button
              type="button"
              onClick={() => {
                void playPs5Sound('select');
                setProfileTab('mobile');
              }}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1 text-[10px] font-medium cursor-pointer"
              style={{
                backgroundColor: profileTab === 'mobile' ? 'var(--accent-color)' : 'transparent',
                color: profileTab === 'mobile' ? '#05070B' : 'var(--app-text-secondary)',
              }}
            >
              <Smartphone className="w-3 h-3" aria-hidden="true" />
              Mobile / Android
            </button>
          </div>
        </div>

        {/* Detected hardware readout */}
        <div
          className="rounded-[8px] border theme-border px-2.5 py-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 font-mono text-[9.5px] theme-text-secondary"
          style={{ backgroundColor: 'var(--app-surface-raised)' }}
        >
          <span className="inline-flex items-center gap-1.5 theme-text-primary">
            <Cpu className="w-3 h-3 theme-accent-text shrink-0" aria-hidden="true" />
            {hardwareProfile
              ? `${hardwareProfile.deviceClass.toUpperCase()} · ${hardwareProfile.cpuCores ?? 'Auto'} cores · ${
                  hardwareProfile.deviceMemoryGb !== null ? `${hardwareProfile.deviceMemoryGb}GB` : 'RAM auto'
                } · ${hardwareProfile.estimatedHz}Hz`
              : 'Scanning CPU/GPU capabilities...'}
          </span>
          {hardwareProfile && (
            <span className="truncate max-w-[200px] theme-text-muted" title={hardwareProfile.gpuRenderer}>
              GPU: {hardwareProfile.gpuTier.toUpperCase()}
            </span>
          )}
        </div>

        {profileTab === 'desktop' ? (
          <div className="space-y-3" data-testid={`${idPrefix}-pc-perf-panel`}>
            <p className="text-[10.5px] theme-text-muted leading-relaxed">
              Desktop PCs use discrete or integrated GPUs, active cooling, and wall power — tune backend selection, multi-core threads, and background priority.
            </p>

            <SegmentedRow
              label="PC Hardware Backend"
              options={DESKTOP_BACKENDS}
              value={desktopPerf.backend}
              onChange={(backend) => updateDesktopPerf({ backend })}
            />

            <SegmentedRow
              label="CPU Thread Cap"
              options={DESKTOP_THREADS}
              value={desktopPerf.threadCap}
              onChange={(threadCap) => updateDesktopPerf({ threadCap })}
            />

            <SegmentedRow
              label="Encoding Speed Preset"
              options={DESKTOP_SPEEDS}
              value={desktopPerf.speedPreset}
              onChange={(speedPreset) => updateDesktopPerf({ speedPreset })}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              <label
                className="flex items-center justify-between gap-2 rounded-[8px] border theme-border px-2.5 py-2 cursor-pointer"
                style={{ backgroundColor: 'var(--app-surface-raised)' }}
              >
                <span className="text-[10.5px] theme-text-primary">GPU Hardware Decode</span>
                <input
                  type="checkbox"
                  checked={desktopPerf.hwDecode}
                  onChange={(e) => {
                    void playPs5Sound('select');
                    updateDesktopPerf({ hwDecode: e.target.checked });
                  }}
                />
              </label>
              <label
                className="flex items-center justify-between gap-2 rounded-[8px] border theme-border px-2.5 py-2 cursor-pointer"
                style={{ backgroundColor: 'var(--app-surface-raised)' }}
              >
                <span className="text-[10.5px] theme-text-primary">Background Priority</span>
                <input
                  type="checkbox"
                  checked={desktopPerf.lowPriority}
                  onChange={(e) => {
                    void playPs5Sound('select');
                    updateDesktopPerf({ lowPriority: e.target.checked });
                  }}
                />
              </label>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => {
                  void playPs5Sound('back');
                  resetDesktopPerf();
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] border theme-border text-[10px] font-mono uppercase theme-text-secondary hover:theme-text-primary cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                Reset PC Defaults
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3" data-testid={`${idPrefix}-mobile-perf-panel`}>
            <p className="text-[10.5px] theme-text-muted leading-relaxed">
              Phones and tablets run on fixed-function SoC video blocks, passive cooling, and battery — tune MediaCodec, thermal throttling, battery limits, and core caps.
            </p>

            <SegmentedRow
              label="Mobile Encoder Engine"
              options={MOBILE_ENCODERS}
              value={mobilePerf.encoder}
              onChange={(encoder) => updateMobilePerf({ encoder })}
            />

            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] font-medium theme-text-secondary">
                <Thermometer className="w-3 h-3 theme-accent-text" aria-hidden="true" />
                <span>Thermal Guard</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {MOBILE_THERMAL.map((opt) => {
                  const active = mobilePerf.thermalGuard === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        void playPs5Sound('select');
                        updateMobilePerf({ thermalGuard: opt.id });
                      }}
                      className="px-2.5 py-1.5 rounded-[8px] border text-[10px] font-medium cursor-pointer"
                      style={{
                        borderColor: active ? 'var(--accent-color)' : 'var(--app-border)',
                        backgroundColor: active ? 'var(--accent-color)' : 'var(--app-surface-raised)',
                        color: active ? '#05070B' : 'var(--app-text-secondary)',
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] font-medium theme-text-secondary">
                <BatteryCharging className="w-3 h-3 theme-accent-text" aria-hidden="true" />
                <span>Battery Policy</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {MOBILE_BATTERY.map((opt) => {
                  const active = mobilePerf.batteryPolicy === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        void playPs5Sound('select');
                        updateMobilePerf({ batteryPolicy: opt.id });
                      }}
                      className="px-2.5 py-1.5 rounded-[8px] border text-[10px] font-medium cursor-pointer"
                      style={{
                        borderColor: active ? 'var(--accent-color)' : 'var(--app-border)',
                        backgroundColor: active ? 'var(--accent-color)' : 'var(--app-surface-raised)',
                        color: active ? '#05070B' : 'var(--app-text-secondary)',
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <SegmentedRow
              label="BIG.LITTLE Core Cap"
              options={MOBILE_CORES}
              value={mobilePerf.coreCap}
              onChange={(coreCap) => updateMobilePerf({ coreCap })}
            />

            <SegmentedRow
              label="Target Bitrate Profile"
              options={MOBILE_BITRATES}
              value={mobilePerf.bitrateTier}
              onChange={(bitrateTier) => updateMobilePerf({ bitrateTier })}
            />

            <label
              className="flex items-center justify-between gap-2 rounded-[8px] border theme-border px-2.5 py-2 cursor-pointer"
              style={{ backgroundColor: 'var(--app-surface-raised)' }}
            >
              <span className="text-[10.5px] theme-text-primary">Pause When Screen Off</span>
              <input
                type="checkbox"
                checked={mobilePerf.pauseScreenOff}
                onChange={(e) => {
                  void playPs5Sound('select');
                  updateMobilePerf({ pauseScreenOff: e.target.checked });
                }}
              />
            </label>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => {
                  void playPs5Sound('back');
                  resetMobilePerf();
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] border theme-border text-[10px] font-mono uppercase theme-text-secondary hover:theme-text-primary cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                Reset Mobile Defaults
              </button>
            </div>
          </div>
        )}
      </div>

      {/* SECTION C: UI FRAME PACING PRESET */}
      <div
        className={`rounded-[10px] border theme-border p-3 ${compact ? 'space-y-2' : 'space-y-2.5'}`}
        style={{ backgroundColor: 'var(--app-surface)' }}
      >
        <div className="flex items-center justify-between gap-2 font-mono text-[10px] tracking-[0.09em] uppercase theme-text-primary">
          <span>Display Effects Tier</span>
          <span className="theme-accent-text">{presetSpec.label}</span>
        </div>

        <div role="radiogroup" aria-label="Display Effects Tier" className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {PRESET_ORDER.map((key) => {
            const spec = PERF_PRESET_SPECS[key];
            const active = preset === key;
            const isRecommended = recommendedPreset === key;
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
                className="text-left rounded-[8px] border px-2 py-1.5 cursor-pointer transition-[background-color,border-color,transform] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.97]"
                style={{
                  borderColor: active ? 'var(--accent-color)' : 'var(--app-border)',
                  backgroundColor: active ? 'rgba(var(--accent-rgb), 0.14)' : 'var(--app-surface-raised)',
                }}
              >
                <div className="text-[10.5px] font-semibold theme-text-primary">{spec.label}</div>
                {isRecommended && (
                  <div className="font-mono text-[8px] uppercase theme-accent-text mt-0.5">Auto</div>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-start gap-2 text-[9.5px] theme-text-muted pt-0.5 leading-snug">
          <ShieldCheck className="w-3.5 h-3.5 theme-accent-text shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Automatic &lt;20 FPS frame-drop watchdog, background tab pause, and OS Reduced Motion support.
          </span>
        </div>
      </div>
    </div>
  );
});
