import {
  memo,
  type PointerEvent,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, CheckCircle2, Cloud, Copy, Cpu, Laptop, Settings, Upload, X, Zap } from 'lucide-react';
import { parsePlexMediaName } from '../utils/iv300Logic';
import { playPs5Sound, setPs5SfxEnabled, isPs5SfxEnabled } from '../utils/ps5Audio';
import { useThemePerf } from '../context/ThemePerfContext';
import { ThemePerformanceSettings } from './ThemePerformanceSettings';
import {
  XmbAudioIcon,
  XmbOutputIcon,
  XmbSubtitlesIcon,
  XmbVideoIcon,
} from './XmbIcons';

type ApkTab = 'Video' | 'Audio' | 'Subtitles' | 'Output';

interface ApkQueueItem {
  id: string;
  name: string;
  specs: string;
  plexPath: string;
  status: 'PENDING' | 'CONVERTING' | 'DONE';
  progressPct: number;
}

const APK_TABS: readonly {
  id: ApkTab;
  title: string;
  subtitle: string;
  Icon: typeof XmbVideoIcon;
}[] = [
  { id: 'Video', title: 'Video', subtitle: 'Encoder & 1080p Settings', Icon: XmbVideoIcon },
  { id: 'Audio', title: 'Audio', subtitle: 'Surround & AAC Settings', Icon: XmbAudioIcon },
  { id: 'Subtitles', title: 'Subtitles', subtitle: 'Track & Embed Policy', Icon: XmbSubtitlesIcon },
  { id: 'Output', title: 'Output', subtitle: 'Library & USB Destination', Icon: XmbOutputIcon },
];

function formatFileSize(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

function probeBrowserVideoMeta(file: File): Promise<string> {
  const sizeLabel = formatFileSize(file.size);
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    const url = URL.createObjectURL(file);
    let settled = false;
    const finish = (specs: string) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(url);
      resolve(specs);
    };
    const timer = window.setTimeout(() => finish(`Container metadata · ${sizeLabel}`), 2500);
    video.onloadedmetadata = () => {
      window.clearTimeout(timer);
      const dims =
        video.videoWidth > 0 && video.videoHeight > 0
          ? `${video.videoWidth}×${video.videoHeight}`
          : 'Video stream';
      const dur =
        Number.isFinite(video.duration) && video.duration > 0
          ? ` · ${Math.floor(video.duration / 60)}m${String(Math.floor(video.duration % 60)).padStart(2, '0')}s`
          : '';
      finish(`${dims}${dur} · ${sizeLabel}`);
    };
    video.onerror = () => {
      window.clearTimeout(timer);
      finish(`Pending native probe · ${sizeLabel}`);
    };
    video.src = url;
  });
}

const IOS_SPRING = { type: 'spring' as const, stiffness: 390, damping: 36, mass: 0.82 };
const DOCK_SPRING = { type: 'spring' as const, stiffness: 430, damping: 34, mass: 0.72 };
const VU_SEGMENTS = Array.from({ length: 28 }, (_, i) => i);
const APK_PREVIEW_STORAGE_KEY = 'iv300_apk_preview_v2';

interface PersistedApkPreviewState {
  preset: 'FAST' | 'BALANCED' | 'BEST';
  cq: number;
  scaleMode: 'MAX 1080P' | 'ALWAYS 1080P';
  fpsMode: 'SOURCE' | '60 FPS' | '120 FPS';
  audioMode: 'AUTO' | 'CONVERT AAC' | 'KEEP ORIG';
  audioBr: 'STANDARD (384K)' | 'MAXIMUM (512K)';
  downmixStereo: boolean;
  audioChannelMode: 'AUTO' | 'UPMIX 5.1' | 'STEREO 2.0';
  dialogueBoost: 'OFF' | '+3 DB' | '+6 DB';
  nightModeDrc: boolean;
  bassBoost: boolean;
  subMode: 'KEEP + EXTERNAL' | 'VIDEO + AUDIO ONLY';
  lock120Hz: boolean;
  hdrTonemap: boolean;
  plexFolders: boolean;
  encoderMode: 'SNAPDRAGON QTI' | 'COMPAT AVC';
  saveFolder: string;
  googleSignedIn: boolean;
  googleSyncLabel: string;
}

const DEFAULT_APK_PREVIEW_STATE: PersistedApkPreviewState = {
  preset: 'BALANCED',
  cq: 20,
  scaleMode: 'MAX 1080P',
  fpsMode: 'SOURCE',
  audioMode: 'AUTO',
  audioBr: 'STANDARD (384K)',
  downmixStereo: false,
  audioChannelMode: 'AUTO',
  dialogueBoost: 'OFF',
  nightModeDrc: false,
  bassBoost: false,
  subMode: 'KEEP + EXTERNAL',
  lock120Hz: true,
  hdrTonemap: true,
  plexFolders: true,
  encoderMode: 'SNAPDRAGON QTI',
  saveFolder: 'Movies/IV300 Library',
  googleSignedIn: false,
  googleSyncLabel: 'Sign in to back up preferences & presets across sessions',
};

function loadApkPreviewState(): PersistedApkPreviewState {
  if (typeof window === 'undefined') return DEFAULT_APK_PREVIEW_STATE;
  try {
    const raw = window.localStorage.getItem(APK_PREVIEW_STORAGE_KEY);
    if (!raw) return DEFAULT_APK_PREVIEW_STATE;
    const p = JSON.parse(raw) as Partial<PersistedApkPreviewState>;
    const pick = <T extends string>(v: unknown, list: readonly T[], fb: T): T =>
      typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : fb;
    const cqNum = typeof p.cq === 'number' && Number.isFinite(p.cq) ? Math.min(30, Math.max(14, Math.round(p.cq))) : 20;
    return {
      preset: pick(p.preset, ['FAST', 'BALANCED', 'BEST'] as const, DEFAULT_APK_PREVIEW_STATE.preset),
      cq: cqNum,
      scaleMode: pick(p.scaleMode, ['MAX 1080P', 'ALWAYS 1080P'] as const, DEFAULT_APK_PREVIEW_STATE.scaleMode),
      fpsMode: pick(p.fpsMode, ['SOURCE', '60 FPS', '120 FPS'] as const, DEFAULT_APK_PREVIEW_STATE.fpsMode),
      audioMode: pick(p.audioMode, ['AUTO', 'CONVERT AAC', 'KEEP ORIG'] as const, DEFAULT_APK_PREVIEW_STATE.audioMode),
      audioBr: pick(p.audioBr, ['STANDARD (384K)', 'MAXIMUM (512K)'] as const, DEFAULT_APK_PREVIEW_STATE.audioBr),
      downmixStereo: typeof p.downmixStereo === 'boolean' ? p.downmixStereo : DEFAULT_APK_PREVIEW_STATE.downmixStereo,
      audioChannelMode: pick(
        p.audioChannelMode,
        ['AUTO', 'UPMIX 5.1', 'STEREO 2.0'] as const,
        p.downmixStereo ? 'STEREO 2.0' : DEFAULT_APK_PREVIEW_STATE.audioChannelMode
      ),
      dialogueBoost: pick(p.dialogueBoost, ['OFF', '+3 DB', '+6 DB'] as const, DEFAULT_APK_PREVIEW_STATE.dialogueBoost),
      nightModeDrc: typeof p.nightModeDrc === 'boolean' ? p.nightModeDrc : DEFAULT_APK_PREVIEW_STATE.nightModeDrc,
      bassBoost: typeof p.bassBoost === 'boolean' ? p.bassBoost : DEFAULT_APK_PREVIEW_STATE.bassBoost,
      subMode: pick(p.subMode, ['KEEP + EXTERNAL', 'VIDEO + AUDIO ONLY'] as const, DEFAULT_APK_PREVIEW_STATE.subMode),
      lock120Hz: typeof p.lock120Hz === 'boolean' ? p.lock120Hz : DEFAULT_APK_PREVIEW_STATE.lock120Hz,
      hdrTonemap: typeof p.hdrTonemap === 'boolean' ? p.hdrTonemap : DEFAULT_APK_PREVIEW_STATE.hdrTonemap,
      plexFolders: typeof p.plexFolders === 'boolean' ? p.plexFolders : DEFAULT_APK_PREVIEW_STATE.plexFolders,
      encoderMode: pick(p.encoderMode, ['SNAPDRAGON QTI', 'COMPAT AVC'] as const, DEFAULT_APK_PREVIEW_STATE.encoderMode),
      saveFolder: typeof p.saveFolder === 'string' && p.saveFolder.trim() ? p.saveFolder.slice(0, 80) : DEFAULT_APK_PREVIEW_STATE.saveFolder,
      googleSignedIn: typeof p.googleSignedIn === 'boolean' ? p.googleSignedIn : false,
      googleSyncLabel:
        typeof p.googleSyncLabel === 'string' && p.googleSyncLabel.trim() && !p.googleSyncLabel.includes('user@gmail.com')
          ? p.googleSyncLabel.slice(0, 120)
          : DEFAULT_APK_PREVIEW_STATE.googleSyncLabel,
    };
  } catch {
    return DEFAULT_APK_PREVIEW_STATE;
  }
}

/**
 * Isolated zero-jitter VFD Display component.
 * Fixes the "tweaks out while converting" flicker completely:
 *  - Isolated from parent tree so VU animation NEVER re-renders the phone UI
 *  - Monotonic continuous phase with integer harmonics + EMA damping (zero wrap snaps!)
 *  - Fixed-width tabular numbers & locked row heights (zero layout shift)
 *  - Respects Low/Medium/High/Extreme FPS cap and freezes cleanly when tab is hidden
 */
const ApkVfdDisplay = memo(function ApkVfdDisplay({
  audioSummary,
  encoderMode,
  lock120Hz,
  isRunning,
  vfdStatus,
  vfdSubLabel,
  vfdPct,
  downmixStereo,
  fpsCap,
}: {
  audioSummary: string;
  encoderMode: string;
  lock120Hz: boolean;
  isRunning: boolean;
  vfdStatus: 'STANDBY' | 'ACTIVE' | 'COMPLETE' | 'STOPPED';
  vfdSubLabel: string;
  vfdPct: number;
  downmixStereo: boolean;
  fpsCap: number;
}) {
  const [litSegs, setLitSegs] = useState(2);
  const [ledOpacity, setLedOpacity] = useState(0.55);

  const pctRef = useRef(vfdPct);
  pctRef.current = vfdPct;

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    // On Low preset (fpsCap === 0) or reduced motion, skip rAF loop cleanly
    if (fpsCap === 0 || prefersReduced) {
      setLedOpacity(isRunning ? 0.95 : 0.45);
      return;
    }

    let rafId = 0;
    let phase = 0;
    let smoothedFill = isRunning ? Math.max(4, (pctRef.current / 100) * 24) : 2;
    let lastTickMs = performance.now();
    let lastCommitMs = 0;
    const minFrameMs = 1000 / Math.min(30, Math.max(12, fpsCap));

    const step = (now: number) => {
      if (document.visibilityState === 'visible') {
        const dt = Math.min(0.05, Math.max(0, (now - lastTickMs) / 1000));
        lastTickMs = now;

        // Strictly integer-harmonic periodic wave -> ZERO wrap discontinuity ever!
        phase += dt * (isRunning ? 2.4 : 1.1);
        if (phase > Math.PI * 200) phase -= Math.PI * 200;

        const targetFill = isRunning
          ? Math.min(
              28,
              Math.max(
                3,
                (pctRef.current / 100) * 19 +
                  4 +
                  (0.5 + 0.35 * Math.sin(phase) + 0.15 * Math.cos(phase * 2)) * 5
              )
            )
          : vfdStatus === 'COMPLETE'
          ? 28
          : 1.8 + 1.1 * (0.5 + 0.5 * Math.sin(phase));

        // Exponential low-pass damping ensures smooth monotonic motion without jitter
        smoothedFill += (targetFill - smoothedFill) * Math.min(1, dt * 8);

        if (now - lastCommitMs >= minFrameMs) {
          lastCommitMs = now;
          const nextSegs = Math.round(smoothedFill);
          setLitSegs((prev) => (prev === nextSegs ? prev : nextSegs));
          const nextLed = Number(
            (isRunning
              ? 0.72 + 0.28 * (0.5 + 0.5 * Math.sin(phase))
              : 0.4 + 0.25 * (0.5 + 0.5 * Math.sin(phase))
            ).toFixed(2)
          );
          setLedOpacity((prev) => (Math.abs(prev - nextLed) < 0.04 ? prev : nextLed));
        }
      } else {
        lastTickMs = now;
      }
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isRunning, vfdStatus, fpsCap]);

  const effectiveLitSegs =
    fpsCap === 0
      ? isRunning
        ? Math.max(2, Math.min(28, Math.round((vfdPct / 100) * 28)))
        : vfdStatus === 'COMPLETE'
        ? 28
        : 2
      : litSegs;

  return (
    <div
      data-testid="apk-vfd-display"
      className="sony-vfd-window relative px-2.5 pt-2 pb-2.5 select-none"
    >
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-white/10 via-white/65 to-white/10" />

      {/* Row 1: Audio Summary + Fixed-Width Percentage Readout */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 font-mono text-[8.5px] text-[#D4DCE6]">
            <span
              className="inline-block w-1.5 h-1.5 rounded-full shrink-0"
              style={{
                backgroundColor: isRunning ? '#FFFFFF' : '#D4DCE6',
                opacity: ledOpacity,
              }}
            />
            <span className="truncate">{audioSummary}</span>
          </div>
          <div className="font-mono text-[8.5px] text-[#7E8A98] mt-0.5 truncate">
            {encoderMode} AVC · {lock120Hz ? '120HZ OLED' : '60HZ'}
          </div>
        </div>
        <div className="text-right shrink-0 min-w-[66px]">
          <div
            data-testid="apk-vfd-pct"
            className="font-mono text-[16px] leading-none text-[#FFFFFF] tabular-nums"
          >
            {vfdPct.toFixed(1)}%
          </div>
          <div className="font-mono text-[8.5px] text-[#9AA3AE] mt-0.5 tabular-nums">
            SPD {isRunning ? '4.8x' : vfdStatus === 'COMPLETE' ? 'DONE' : '--'}
          </div>
        </div>
      </div>

      {/* Row 2: Locked-Height Status & Sublabel (Zero Vertical Jumping) */}
      <div className="text-center my-1.5 min-h-[30px] flex flex-col justify-center">
        <div className="text-[15px] font-light tracking-[0.12em] text-[#FFFFFF] leading-tight">
          {vfdStatus}
        </div>
        <div className="font-mono text-[8.5px] text-[#9AA3AE] truncate px-2 h-[13px] leading-[13px]">
          {vfdSubLabel}
        </div>
      </div>

      {/* Row 3: 5.1ch Channel Lamps (Dedicated Row — Zero Overlap With Sublabel) */}
      <div className="flex items-center gap-1 mb-2">
        {(['L', 'C', 'R', 'LS', 'LFE', 'RS'] as const).map((ch, idx) => {
          const lit = !downmixStereo || idx < 2;
          return (
            <span
              key={ch}
              className={`font-mono text-[7.5px] px-1 py-[1px] border ${
                lit
                  ? isRunning
                    ? 'border-white/85 text-white'
                    : 'border-white/35 text-[#B9C3D0]'
                  : 'border-white/15 text-[#4A525C]'
              }`}
            >
              {ch}
            </span>
          );
        })}
      </div>

      {/* Row 4: 28-Segment Smooth Damped VFD VU Meter */}
      <div
        data-testid="apk-vfd-vu"
        data-lit-segs={effectiveLitSegs}
        className="grid grid-cols-[repeat(28,minmax(0,1fr))] gap-[2px]"
      >
        {VU_SEGMENTS.map((i) => {
          const lit = i < effectiveLitSegs;
          const bg = !lit
            ? 'rgba(74,82,92,0.24)'
            : isRunning && i >= 24
            ? '#FFB000'
            : isRunning || vfdStatus === 'COMPLETE'
            ? '#EEF4FC'
            : 'rgba(212,220,230,0.48)';
          return (
            <span
              key={i}
              className="h-[4.5px] block transition-[background-color,opacity] duration-[220ms] ease-[cubic-bezier(0.16,1,0.3,1)]"
              style={{ backgroundColor: bg }}
            />
          );
        })}
      </div>
    </div>
  );
});

/**
 * Theme-adaptive ambient background inside the 1:1 Android phone frame.
 * Mirrors CrystalBackdropView.kt across Cinema Slate, Liquid Glass, Dark/OLED, and Light themes.
 */
const ApkPhoneBackdrop = memo(function ApkPhoneBackdrop() {
  const { theme, configs, presetSpec } = useThemePerf();
  const isStatic = !presetSpec.animateBackground;

  if (theme === 'apple') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
        style={{
          background: 'radial-gradient(circle at 20% 18%, #1E3A8A 0%, #0A122C 52%, #050814 100%)',
        }}
      >
        <div
          className={isStatic ? 'absolute' : 'absolute ambient-orb-a'}
          style={{
            top: '-10%',
            left: '-14%',
            width: '280px',
            height: '280px',
            borderRadius: '9999px',
            background:
              'radial-gradient(circle, rgba(56, 189, 248, 0.56) 0%, rgba(99, 102, 241, 0.26) 50%, rgba(0,0,0,0) 74%)',
          }}
        />
        <div
          className={isStatic ? 'absolute' : 'absolute ambient-orb-b'}
          style={{
            top: '30%',
            right: '-18%',
            width: '260px',
            height: '260px',
            borderRadius: '9999px',
            background:
              'radial-gradient(circle, rgba(168, 85, 247, 0.48) 0%, rgba(236, 72, 153, 0.24) 50%, rgba(0,0,0,0) 74%)',
          }}
        />
        <div
          className={isStatic ? 'absolute' : 'absolute ambient-orb-c'}
          style={{
            bottom: '-8%',
            left: '14%',
            width: '250px',
            height: '250px',
            borderRadius: '9999px',
            background:
              'radial-gradient(circle, rgba(45, 212, 191, 0.42) 0%, rgba(59, 130, 246, 0.2) 52%, rgba(0,0,0,0) 74%)',
          }}
        />
      </div>
    );
  }

  if (theme === 'dark') {
    const oled = configs.dark.oledPureBlack;
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
        style={{ backgroundColor: 'var(--dark-canvas-bg)' }}
      >
        {!oled ? (
          <>
            <div
              className={isStatic ? 'absolute' : 'absolute ambient-orb-a'}
              style={{
                top: '-8%',
                right: '-12%',
                width: '260px',
                height: '260px',
                borderRadius: '9999px',
                background:
                  'radial-gradient(circle, rgba(var(--accent-rgb), 0.16) 0%, rgba(15, 23, 42, 0.14) 52%, rgba(0,0,0,0) 76%)',
              }}
            />
            <div
              className={isStatic ? 'absolute' : 'absolute ambient-orb-b'}
              style={{
                bottom: '4%',
                left: '-14%',
                width: '240px',
                height: '240px',
                borderRadius: '9999px',
                background:
                  'radial-gradient(circle, rgba(var(--accent-rgb), 0.11) 0%, rgba(0,0,0,0) 74%)',
              }}
            />
          </>
        ) : (
          <svg className="w-full h-full" viewBox="0 0 392 810">
            {[
              [54, 140, 2],
              [312, 190, 1.8],
              [180, 340, 2.1],
              [90, 560, 1.8],
              [310, 620, 2],
            ].map(([cx, cy, r], i) => (
              <circle
                key={i}
                cx={cx}
                cy={cy}
                r={r}
                fill="rgba(var(--accent-rgb), 0.58)"
                className={isStatic ? undefined : 'xmb-crystal-twinkle'}
                style={{ animationDelay: `${i * 0.7}s` }}
              />
            ))}
          </svg>
        )}
      </div>
    );
  }

  if (theme === 'light') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
        style={{ backgroundColor: 'var(--light-canvas-bg)' }}
      >
        <div
          className={isStatic ? 'absolute' : 'absolute ambient-orb-a'}
          style={{
            top: '-10%',
            left: '-12%',
            width: '260px',
            height: '260px',
            borderRadius: '9999px',
            background:
              'radial-gradient(circle, rgba(var(--accent-rgb), 0.18) 0%, rgba(186, 230, 253, 0.22) 50%, rgba(255,255,255,0) 74%)',
          }}
        />
        <div
          className={isStatic ? 'absolute' : 'absolute ambient-orb-b'}
          style={{
            bottom: '-8%',
            right: '-14%',
            width: '260px',
            height: '260px',
            borderRadius: '9999px',
            background:
              'radial-gradient(circle, rgba(254, 215, 170, calc(0.26 + var(--daylight-warmth) * 0.24)) 0%, rgba(255,255,255,0) 74%)',
          }}
        />
      </div>
    );
  }

  // Default: Cinema Slate flowing waves
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden bg-[#000000]"
    >
      <svg
        className="absolute inset-0 w-full h-full"
        viewBox="0 0 392 810"
        preserveAspectRatio="none"
        shapeRendering="geometricPrecision"
        style={{ opacity: 'calc(0.35 + var(--xmb-wave-intensity) * 0.65)' }}
      >
        <defs>
          <linearGradient id="apkSilk1" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="rgba(232,238,245,0)" />
            <stop offset="50%" stopColor="rgba(255,255,255,0.55)" />
            <stop offset="100%" stopColor="rgba(232,238,245,0)" />
          </linearGradient>
          <linearGradient id="apkSilkFill" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="rgba(var(--accent-rgb), 0)" />
            <stop offset="50%" stopColor="rgba(var(--accent-rgb), 0.20)" />
            <stop offset="100%" stopColor="rgba(var(--accent-rgb), 0)" />
          </linearGradient>
          <radialGradient id="apkAura" cx="50%" cy="22%" r="75%">
            <stop offset="0%" stopColor="rgba(var(--accent-rgb), 0.22)" />
            <stop offset="100%" stopColor="rgba(0,0,0,0)" />
          </radialGradient>
        </defs>
        <rect x="0" y="0" width="392" height="810" fill="url(#apkAura)" />
        <g className={isStatic ? undefined : 'xmb-ribbon-flow'}>
          <path
            d="M -60 282 Q 60 246, 196 286 T 452 278 L 452 308 Q 316 334, 196 304 T -60 304 Z"
            fill="url(#apkSilkFill)"
          />
          <path
            d="M -60 282 Q 60 246, 196 286 T 452 278"
            fill="none"
            stroke="url(#apkSilk1)"
            strokeWidth="1.5"
          />
        </g>
        <g className={isStatic ? undefined : 'xmb-ribbon-flow-alt'}>
          <path
            d="M -60 304 Q 80 328, 210 294 T 452 306"
            fill="none"
            stroke="rgba(var(--accent-rgb), 0.34)"
            strokeWidth="1.1"
          />
        </g>
      </svg>
    </div>
  );
});

const ApkFluidSegmentRow = memo(function ApkFluidSegmentRow<T extends string>({
  options,
  value,
  onChange,
  labelMap,
}: {
  options: readonly T[];
  value: T;
  onChange: (next: T) => void;
  labelMap?: Partial<Record<T, string>>;
}) {
  const id = useId();
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  return (
    <div
      className="relative grid border theme-border rounded-[6px] p-[2px]"
      style={{
        gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))`,
        backgroundColor: 'var(--app-surface-raised)',
      }}
      onPointerLeave={() => setHoverIdx(null)}
    >
      {options.map((opt, idx) => {
        const active = opt === value;
        const hovered = hoverIdx === idx;
        return (
          <motion.button
            key={opt}
            type="button"
            onPointerEnter={() => setHoverIdx(idx)}
            onClick={() => {
              if (opt !== value) {
                void playPs5Sound('select');
                onChange(opt);
              }
            }}
            animate={{
              scale: hovered ? 1.03 : 1,
              y: hovered ? -0.5 : 0,
            }}
            whileTap={{ scale: 0.96 }}
            transition={IOS_SPRING}
            className={`relative h-[36px] px-1 text-[9.5px] uppercase tracking-[0.05em] cursor-pointer whitespace-nowrap select-none rounded-[4px] ${
              active ? 'theme-text-primary font-semibold' : 'theme-text-secondary'
            }`}
          >
            {active && (
              <motion.span
                layoutId={`apk-seg-${id}`}
                transition={IOS_SPRING}
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-[4px]"
                style={{
                  backgroundColor: 'rgba(var(--accent-rgb), 0.18)',
                  boxShadow: 'inset 0 0 0 1px var(--accent-color)',
                }}
              />
            )}
            <span className="relative z-10">{labelMap?.[opt] ?? opt}</span>
          </motion.button>
        );
      })}
    </div>
  );
}) as <T extends string>(props: {
  options: readonly T[];
  value: T;
  onChange: (next: T) => void;
  labelMap?: Partial<Record<T, string>>;
}) => React.ReactElement;

/**
 * Exact 1:1 live interactive preview of the compiled Android 17 APK.
 */
export function AndroidApkPreview({
  sfxEnabled,
  onSfxGlobalSync,
  desktopMode = false,
  onOpenDesktopTools,
}: {
  sfxEnabled?: boolean;
  onSfxGlobalSync?: (enabled: boolean) => void;
  desktopMode?: boolean;
  onOpenDesktopTools?: () => void;
}) {
  const {
    theme: globalTheme,
    setTheme: setGlobalTheme,
    preset: globalPerfPreset,
    presetSpec,
    recommendedPreset,
    setPreset: setGlobalPerfPreset,
  } = useThemePerf();
  const initialSaved = useMemo(() => loadApkPreviewState(), []);
  const [tab, setTab] = useState<ApkTab>('Video');
  const [slideDir, setSlideDir] = useState(1);

  const xmbBarRef = useRef<HTMLDivElement | null>(null);
  const [pointerRatio, setPointerRatio] = useState<number | null>(null);
  const lastHoverTabRef = useRef<number>(-1);
  const isPointerDownRef = useRef(false);
  const nextIdRef = useRef(2);
  const noticeTimerRef = useRef<number | null>(null);

  const [preset, setPreset] = useState<'FAST' | 'BALANCED' | 'BEST'>(initialSaved.preset);
  const [cq, setCq] = useState(initialSaved.cq);
  const [scaleMode, setScaleMode] = useState<'MAX 1080P' | 'ALWAYS 1080P'>(initialSaved.scaleMode);
  const [fpsMode, setFpsMode] = useState<'SOURCE' | '60 FPS' | '120 FPS'>(initialSaved.fpsMode);
  const [audioMode, setAudioMode] = useState<'AUTO' | 'CONVERT AAC' | 'KEEP ORIG'>(initialSaved.audioMode);
  const [audioBr, setAudioBr] = useState<'STANDARD (384K)' | 'MAXIMUM (512K)'>(initialSaved.audioBr);
  const [downmixStereo, setDownmixStereo] = useState(initialSaved.downmixStereo);
  const [audioChannelMode, setAudioChannelMode] = useState<'AUTO' | 'UPMIX 5.1' | 'STEREO 2.0'>(initialSaved.audioChannelMode);
  const [dialogueBoost, setDialogueBoost] = useState<'OFF' | '+3 DB' | '+6 DB'>(initialSaved.dialogueBoost);
  const [nightModeDrc, setNightModeDrc] = useState(initialSaved.nightModeDrc);
  const [bassBoost, setBassBoost] = useState(initialSaved.bassBoost);
  const [subMode, setSubMode] = useState<'KEEP + EXTERNAL' | 'VIDEO + AUDIO ONLY'>(initialSaved.subMode);
  const [plexSample, setPlexSample] = useState('');
  const videoFileInputRef = useRef<HTMLInputElement | null>(null);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const [gearRotation, setGearRotation] = useState(0);
  const [logOpen, setLogOpen] = useState(false);
  const [logCopied, setLogCopied] = useState(false);
  const [sfxOn, setSfxOn] = useState<boolean>(() => sfxEnabled ?? isPs5SfxEnabled());
  const [lock120Hz, setLock120Hz] = useState(initialSaved.lock120Hz);
  const [hdrTonemap, setHdrTonemap] = useState(initialSaved.hdrTonemap);
  const [plexFolders, setPlexFolders] = useState(initialSaved.plexFolders);
  const [encoderMode, setEncoderMode] = useState<'SNAPDRAGON QTI' | 'COMPAT AVC'>(initialSaved.encoderMode);
  const [saveFolder, setSaveFolder] = useState(initialSaved.saveFolder);

  const [convThreads, setConvThreads] = useState(4);
  const [ioCacheMb, setIoCacheMb] = useState(64);
  const [animTierLabel, setAnimTierLabel] = useState(
    initialSaved.lock120Hz ? '120Hz Full Fluid' : '60Hz Balanced'
  );
  const [optimizeConfirmation, setOptimizeConfirmation] = useState<string | null>(null);
  const [queueNotice, setQueueNotice] = useState<string | null>(null);

  const [googleSignedIn, setGoogleSignedIn] = useState(initialSaved.googleSignedIn);
  const [googleSyncLabel, setGoogleSyncLabel] = useState(initialSaved.googleSyncLabel);

  const [queue, setQueue] = useState<ApkQueueItem[]>([]);
  const queueRef = useRef(queue);
  queueRef.current = queue;
  const saveFolderRef = useRef(saveFolder);
  saveFolderRef.current = saveFolder;

  const [isRunning, setIsRunning] = useState(false);
  const [activeFileIndex, setActiveFileIndex] = useState(0);
  const [vfdStatus, setVfdStatus] = useState<'STANDBY' | 'ACTIVE' | 'COMPLETE' | 'STOPPED'>('STANDBY');
  const [vfdPct, setVfdPct] = useState(0);
  const [logs, setLogs] = useState<string[]>([
    '[BOOT] IV300 Converter Android v2.7.0 Universal ready (Android 7–17 · M3 + WorkManager)',
    '[DEVICE] Universal Android (API 24–36) · Auto-Detected SoC · HW AVC',
  ]);

  const showQueueNotice = useCallback((msg: string) => {
    setQueueNotice(msg);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setQueueNotice(null);
      noticeTimerRef.current = null;
    }, 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  // Persist Android preview preferences in localStorage (mirrors Jetpack DataStore)
  useEffect(() => {
    try {
      const payload: PersistedApkPreviewState = {
        preset,
        cq,
        scaleMode,
        fpsMode,
        audioMode,
        audioBr,
        downmixStereo,
        audioChannelMode,
        dialogueBoost,
        nightModeDrc,
        bassBoost,
        subMode,
        lock120Hz,
        hdrTonemap,
        plexFolders,
        encoderMode,
        saveFolder,
        googleSignedIn,
        googleSyncLabel,
      };
      window.localStorage.setItem(APK_PREVIEW_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [
    preset,
    cq,
    scaleMode,
    fpsMode,
    audioMode,
    audioBr,
    downmixStereo,
    audioChannelMode,
    dialogueBoost,
    nightModeDrc,
    bassBoost,
    subMode,
    lock120Hz,
    hdrTonemap,
    plexFolders,
    encoderMode,
    saveFolder,
    googleSignedIn,
    googleSyncLabel,
  ]);

  // Escape closes topmost modal cleanly inside the phone preview
  useEffect(() => {
    if (!settingsOpen && !welcomeOpen && !logOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      void playPs5Sound('back');
      if (welcomeOpen) setWelcomeOpen(false);
      else if (logOpen) setLogOpen(false);
      else if (settingsOpen) setSettingsOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [settingsOpen, welcomeOpen, logOpen]);

  // Keep APK preview SFX switch synchronized when toggled from the outer web header/modal
  useEffect(() => {
    if (typeof sfxEnabled === 'boolean') {
      setSfxOn(sfxEnabled);
    }
  }, [sfxEnabled]);

  // Sequential multi-file batch conversion ticker (20Hz — zero stale closures, accurate per-file + batch progress)
  useEffect(() => {
    if (!isRunning) return;
    const initialQueue = queueRef.current;
    const firstPending = initialQueue.findIndex((it) => it.status !== 'DONE');
    if (firstPending < 0) {
      setIsRunning(false);
      setVfdStatus('COMPLETE');
      setVfdPct(100);
      return;
    }

    let currentIdx = firstPending;
    let progress = 0;
    let lastTs = performance.now();
    setActiveFileIndex(currentIdx);
    setQueue((prev) =>
      prev.map((it, idx) =>
        idx === currentIdx
          ? { ...it, status: 'CONVERTING', progressPct: 0 }
          : it.status === 'CONVERTING'
          ? { ...it, status: 'PENDING', progressPct: 0 }
          : it
      )
    );

    const intervalId = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.15, (now - lastTs) / 1000);
      lastTs = now;
      progress = Math.min(100, progress + dt * 26);
      const rounded = Number(progress.toFixed(1));
      setVfdPct(rounded);

      const snapshot = queueRef.current;
      const activeId = snapshot[currentIdx]?.id;

      if (progress >= 100) {
        const finishedName = snapshot[currentIdx]?.name ?? 'Video';
        const nextIdx = snapshot.findIndex((it, idx) => idx > currentIdx && it.status !== 'DONE');
        if (nextIdx >= 0) {
          currentIdx = nextIdx;
          progress = 0;
          setActiveFileIndex(nextIdx);
          setVfdPct(0);
          setQueue((prev) =>
            prev.map((it, idx) =>
              it.id === activeId
                ? { ...it, status: 'DONE', progressPct: 100 }
                : idx === nextIdx
                ? { ...it, status: 'CONVERTING', progressPct: 0 }
                : it
            )
          );
          setLogs((l) => [
            ...l.slice(-18),
            `[DONE] ${finishedName} -> ${saveFolderRef.current}`,
          ]);
        } else {
          window.clearInterval(intervalId);
          setIsRunning(false);
          setVfdPct(100);
          setVfdStatus('COMPLETE');
          setQueue((prev) =>
            prev.map((it) =>
              it.id === activeId || it.status === 'CONVERTING'
                ? { ...it, status: 'DONE', progressPct: 100 }
                : it
            )
          );
          setLogs((l) => [
            ...l.slice(-18),
            `[DONE] Encoded 1080p H.264 High@L4.1 -> ${saveFolderRef.current}`,
          ]);
          void playPs5Sound('complete');
        }
      } else if (activeId) {
        setQueue((prev) =>
          prev.map((it) => (it.id === activeId ? { ...it, progressPct: rounded } : it))
        );
      }
    }, 55);
    return () => window.clearInterval(intervalId);
  }, [isRunning]);

  const estMbps = useMemo(() => {
    const fps = fpsMode === '120 FPS' ? 120 : fpsMode === '60 FPS' ? 60 : 24;
    const base = 18 * Math.pow(0.885, cq - 14);
    const fpsScale = Math.pow(fps / 24, 0.55);
    const presetScale = preset === 'BEST' ? 1.15 : preset === 'FAST' ? 0.9 : 1.0;
    return Math.min(32, Math.max(1.5, base * fpsScale * presetScale)).toFixed(1);
  }, [cq, fpsMode, preset]);

  const parsedPlex = useMemo(() => {
    const trimmed = plexSample.trim();
    if (!trimmed) return 'Type a filename above to preview library output path';
    const res = parsePlexMediaName(trimmed);
    return res.relativePath.replace(/\.mkv$/i, '.mp4');
  }, [plexSample]);

  const selectTab = useCallback(
    (next: ApkTab) => {
      const prevIdx = APK_TABS.findIndex((t) => t.id === tab);
      const nextIdx = APK_TABS.findIndex((t) => t.id === next);
      if (nextIdx === prevIdx) return;
      setSlideDir(nextIdx > prevIdx ? 1 : -1);
      setTab(next);
      void playPs5Sound('nav');
    },
    [tab]
  );

  const updateDockPointer = useCallback((clientX: number) => {
    const el = xmbBarRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    setPointerRatio(ratio);
    const idx = Math.min(APK_TABS.length - 1, Math.floor(ratio * APK_TABS.length));
    if (idx !== lastHoverTabRef.current) {
      lastHoverTabRef.current = idx;
      void playPs5Sound('nav');
    }
  }, []);

  const handleDockPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    updateDockPointer(e.clientX);
  };

  const handleDockPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    isPointerDownRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateDockPointer(e.clientX);
  };

  const handleDockPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (isPointerDownRef.current && xmbBarRef.current) {
      const rect = xmbBarRef.current.getBoundingClientRect();
      const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
      const idx = Math.min(APK_TABS.length - 1, Math.floor(ratio * APK_TABS.length));
      selectTab(APK_TABS[idx].id);
    }
    isPointerDownRef.current = false;
    if (e.pointerType === 'touch') {
      setPointerRatio(null);
      lastHoverTabRef.current = -1;
    }
  };

  const handleDockPointerLeave = () => {
    if (!isPointerDownRef.current) {
      setPointerRatio(null);
      lastHoverTabRef.current = -1;
    }
  };

  const handleOpenFilePicker = () => {
    void playPs5Sound('select');
    videoFileInputRef.current?.click();
  };

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    const items = await Promise.all(
      files.map(async (file) => {
        const seq = nextIdRef.current++;
        const specs = await probeBrowserVideoMeta(file);
        const parsed = parsePlexMediaName(file.name);
        return {
          id: `file-${seq}-${Date.now()}`,
          name: file.name,
          specs,
          plexPath: parsed.relativePath.replace(/\.mkv$/i, '.mp4'),
          status: 'PENDING' as const,
          progressPct: 0,
        };
      })
    );
    setQueue((q) => [...q, ...items]);
    setLogs((l) => [
      ...l.slice(-18),
      `[QUEUE] Added ${items.length} real file${items.length === 1 ? '' : 's'} via picker`,
    ]);
    if (videoFileInputRef.current) {
      videoFileInputRef.current.value = '';
    }
  };

  const handleToggleStart = () => {
    if (isRunning) {
      void playPs5Sound('back');
      setIsRunning(false);
      setVfdStatus('STOPPED');
      setQueue((q) =>
        q.map((it) => (it.status === 'CONVERTING' ? { ...it, status: 'PENDING', progressPct: 0 } : it))
      );
      setLogs((l) => [...l.slice(-18), '[STOP] User cancelled conversion']);
      return;
    }
    if (queue.length === 0) {
      void playPs5Sound('error');
      showQueueNotice('Tap UPLOAD VIDEOS first to add videos to the queue.');
      return;
    }
    const hasPending = queue.some((it) => it.status !== 'DONE');
    if (!hasPending) {
      // Allow clean re-run if all existing items already completed
      setQueue((q) => q.map((it) => ({ ...it, status: 'PENDING', progressPct: 0 })));
    }
    void playPs5Sound('start');
    setQueueNotice(null);
    setVfdPct(0);
    setVfdStatus('ACTIVE');
    setLogs((l) => [
      ...l.slice(-18),
      `[START] ${encoderMode} · ${scaleMode} · ${fpsMode} · CQ ${cq}`,
    ]);
    setIsRunning(true);
  };

  const handleOptimizeHardware = () => {
    void playPs5Sound('complete');
    setConvThreads(6);
    setIoCacheMb(192);
    setEncoderMode('SNAPDRAGON QTI');
    setPreset('BALANCED');
    setLock120Hz(true);
    setAnimTierLabel('120Hz Full Fluid');
    setGlobalPerfPreset(recommendedPreset);
    const summary =
      'Tuned for Universal Android: auto thread count, adaptive cache, HW AVC, Smooth UI';
    setOptimizeConfirmation(summary);
    setLogs((l) => [...l.slice(-18), `[OPTIMIZE] FLAGSHIP · 120HZ: ${summary}`]);
  };

  const handleExportSyncBackup = () => {
    void playPs5Sound('complete');
    const payload = {
      app: 'IV300 Converter',
      exportedAt: new Date().toISOString(),
      theme: globalTheme,
      performancePreset: globalPerfPreset,
      config: {
        preset,
        cq,
        scaleMode,
        targetFps: fpsMode,
        audioMode,
        audioBitrate: audioBr,
        downmixStereo,
        audioChannelMode,
        dialogueBoost,
        nightModeDrc,
        bassBoost,
        subtitleMode: subMode,
        plexLayout: plexFolders,
        encoderMode,
        ps5Sfx: sfxOn,
        lock120Hz,
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'iv300-settings-backup.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setGoogleSignedIn(true);
    setGoogleSyncLabel(`Backup downloaded · ${time}`);
    setLogs((l) => [...l.slice(-18), `[BACKUP] Exported iv300-settings-backup.json at ${time}`]);
  };

  const handleImportSyncBackup = (file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result || '{}'));
        const c = data?.config ?? {};
        const pick = <T extends string>(val: unknown, allowed: readonly T[]): T | null =>
          typeof val === 'string' && (allowed as readonly string[]).includes(val) ? (val as T) : null;

        const nextPreset = pick(c.preset, ['FAST', 'BALANCED', 'BEST'] as const);
        if (nextPreset) setPreset(nextPreset);
        if (typeof c.cq === 'number') setCq(Math.min(30, Math.max(14, Math.round(c.cq))));
        const nextScale = pick(c.scaleMode, ['MAX 1080P', 'ALWAYS 1080P'] as const);
        if (nextScale) setScaleMode(nextScale);
        const nextFps = pick(c.targetFps ?? c.fpsMode, ['SOURCE', '60 FPS', '120 FPS'] as const);
        if (nextFps) setFpsMode(nextFps);
        const nextAudMode = pick(c.audioMode, ['AUTO', 'CONVERT AAC', 'KEEP ORIG'] as const);
        if (nextAudMode) setAudioMode(nextAudMode);
        const nextAudBr = pick(c.audioBitrate ?? c.audioBr, ['STANDARD (384K)', 'MAXIMUM (512K)'] as const);
        if (nextAudBr) setAudioBr(nextAudBr);
        if (typeof c.downmixStereo === 'boolean') setDownmixStereo(c.downmixStereo);
        const nextCh = pick(c.audioChannelMode, ['AUTO', 'UPMIX 5.1', 'STEREO 2.0'] as const);
        if (nextCh) {
          setAudioChannelMode(nextCh);
          setDownmixStereo(nextCh === 'STEREO 2.0');
        }
        const nextDlg = pick(c.dialogueBoost, ['OFF', '+3 DB', '+6 DB'] as const);
        if (nextDlg) setDialogueBoost(nextDlg);
        if (typeof c.nightModeDrc === 'boolean') setNightModeDrc(c.nightModeDrc);
        if (typeof c.bassBoost === 'boolean') setBassBoost(c.bassBoost);
        const nextSub = pick(c.subtitleMode ?? c.subMode, ['KEEP + EXTERNAL', 'VIDEO + AUDIO ONLY'] as const);
        if (nextSub) setSubMode(nextSub);
        if (typeof c.plexLayout === 'boolean') setPlexFolders(c.plexLayout);
        else if (typeof c.plexFolders === 'boolean') setPlexFolders(c.plexFolders);
        const nextEnc = pick(c.encoderMode, ['SNAPDRAGON QTI', 'COMPAT AVC'] as const);
        if (nextEnc) setEncoderMode(nextEnc);
        if (typeof c.ps5Sfx === 'boolean') {
          setSfxOn(c.ps5Sfx);
          onSfxGlobalSync?.(c.ps5Sfx);
        }
        if (typeof c.lock120Hz === 'boolean') setLock120Hz(c.lock120Hz);
        const nextTheme = pick(data.theme, ['sony', 'apple', 'dark', 'light'] as const);
        if (nextTheme) setGlobalTheme(nextTheme);
        const nextPerf = pick(data.performancePreset, ['low', 'medium', 'high', 'extreme'] as const);
        if (nextPerf) setGlobalPerfPreset(nextPerf);
        const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        setGoogleSignedIn(true);
        setGoogleSyncLabel(`Backup restored · ${time}`);
        setLogs((l) => [...l.slice(-18), `[BACKUP] Restored settings from ${file.name} at ${time}`]);
        void playPs5Sound('complete');
      } catch {
        setGoogleSyncLabel('Invalid backup file — choose an IV300 JSON backup.');
        void playPs5Sound('error');
      }
    };
    reader.readAsText(file);
  };

  const handleGoogleSyncToggle = () => {
    handleExportSyncBackup();
  };

  const handleCopyLogs = () => {
    const text = logs.join('\n');
    const markCopied = () => {
      void playPs5Sound('select');
      setLogCopied(true);
      window.setTimeout(() => setLogCopied(false), 1800);
    };
    const fallbackCopy = () => {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) markCopied();
      } catch {
        // Clipboard unavailable in restricted context
      }
    };
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text).then(markCopied).catch(fallbackCopy);
    } else {
      fallbackCopy();
    }
  };

  const activeTabMeta = APK_TABS.find((t) => t.id === tab) ?? APK_TABS[0];
  const activeTabIdx = APK_TABS.findIndex((t) => t.id === tab);

  const vfdAudioSummary = (() => {
    if (audioMode === 'KEEP ORIG') return 'AUDIO PASSTHROUGH';
    const dsp: string[] = [];
    if (audioChannelMode === 'UPMIX 5.1') dsp.push('UPMIX 5.1');
    if (dialogueBoost !== 'OFF') dsp.push(`DLG ${dialogueBoost}`);
    if (nightModeDrc) dsp.push('DRC');
    if (bassBoost) dsp.push('BASS');
    if (downmixStereo || audioChannelMode === 'STEREO 2.0') {
      return `AAC-LC (${audioBr.includes('512') ? '320K' : '192K'}) · 2.0${dsp.length ? ` · ${dsp.join(' ')}` : ''}`;
    }
    if (dsp.length) {
      return `AAC-LC (${audioBr.includes('512') ? '512K' : '384K'}) · ${dsp.join(' · ')}`;
    }
    return 'DIGITAL CINEMA AUTO · 5.1CH';
  })();

  const activeQueueItem = queue[activeFileIndex] ?? queue[0];
  const completedCount = queue.filter((it) => it.status === 'DONE').length;
  const batchPct =
    queue.length === 0
      ? 0
      : vfdStatus === 'COMPLETE'
      ? 100
      : isRunning
      ? Math.min(100, ((completedCount + vfdPct / 100) / queue.length) * 100)
      : (completedCount / queue.length) * 100;

  const vfdSubLabel = isRunning
    ? `FILE ${Math.min(activeFileIndex + 1, queue.length)}/${queue.length} · ${activeQueueItem?.name ?? ''}`
    : vfdStatus === 'COMPLETE'
    ? 'USB H.264 HIGH@L4.1 READY'
    : vfdStatus === 'STOPPED'
    ? 'USER CANCELLED · TEMP CLEANED'
    : queue.length === 0
    ? 'READY - QUEUE EMPTY'
    : `${queue.length} FILE${queue.length === 1 ? '' : 'S'} QUEUED`;

  return (
    <div
      data-testid="apk-phone-frame"
      data-desktop-ui={desktopMode ? 'true' : undefined}
      className={
        desktopMode
          ? 'desktop-apk-shell relative w-full h-full min-h-0 min-w-0 overflow-hidden flex flex-col select-none'
          : 'relative mx-auto w-full max-w-[392px] h-[680px] sm:h-[760px] lg:h-[810px] max-h-[86svh] min-h-[560px] border theme-border rounded-[24px] sm:rounded-[26px] overflow-hidden shadow-[0_24px_80px_rgba(0,0,0,0.65)] flex flex-col select-none'
      }
      style={{ backgroundColor: 'var(--app-canvas)' }}
    >
      {/* Theme-Adaptive Full-Viewport Animated Ambient Background */}
      <ApkPhoneBackdrop />

      {/* Realistic Safe-Area Top Inset + Unobstructed 48x48dp Settings Gear Header */}
      <div className="relative z-10 sony-brushed-rail pt-[34px] pb-2 px-3.5 shrink-0 lg:pt-5 lg:pb-3 lg:px-8">
        {/* Simulated Android Status Bar Safe Zone (visualizes clearance above Settings button) */}
        <div
          aria-hidden="true"
          className="absolute inset-x-4 top-2 flex items-center justify-between font-mono text-[9px] theme-text-muted pointer-events-none"
        >
          <span>9:41</span>
          <span className="w-12 h-2.5 rounded-full bg-black/40 border border-white/15" />
          <span>120Hz · 5G</span>
        </div>

        <div className="min-h-[52px] flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 text-[12px] font-medium tracking-[0.14em] uppercase theme-text-primary">
            <img
              src="./icon-rounded.png"
              alt="IV300 Converter"
              className="w-6 h-6 rounded-[6px] ring-1 ring-white/15 shrink-0"
            />
            <span>IV300 CONVERTER</span>
          </span>
          {desktopMode && onOpenDesktopTools && (
            <motion.button
              type="button"
              whileHover={{ scale: 1.035, y: -1 }}
              whileTap={{ scale: 0.96 }}
              transition={IOS_SPRING}
              onClick={() => {
                void playPs5Sound('select');
                onOpenDesktopTools();
              }}
              className="sony-btn-secondary h-10 px-3 inline-flex items-center gap-2 rounded-[10px] font-mono text-[9.5px] uppercase tracking-[0.08em] cursor-pointer"
              title="Open desktop tools"
            >
              <Laptop className="w-4 h-4" aria-hidden="true" />
              <span>Desktop Tools</span>
            </motion.button>
          )}
          {/* Unobstructed 48x48px/dp Touch Target clear of system top edge */}
          <motion.button
            type="button"
            data-testid="apk-settings-btn"
            aria-label="Open Android App Settings"
            onClick={() => {
              void playPs5Sound('select');
              setGearRotation((r) => r + 90);
              setSettingsOpen(true);
            }}
            whileHover={{ scale: 1.07, y: -1 }}
            whileTap={{ scale: 0.92 }}
            transition={IOS_SPRING}
            className="sony-btn-secondary min-w-[48px] min-h-[48px] w-[48px] h-[48px] inline-flex items-center justify-center rounded-[10px] cursor-pointer"
          >
            <motion.span animate={{ rotate: gearRotation }} transition={IOS_SPRING}>
              <Settings className="w-[20px] h-[20px] theme-text-primary" strokeWidth={1.7} />
            </motion.span>
          </motion.button>
        </div>
      </div>

      {/* Scrollable Android Workbench Body */}
      <div
        className={
          desktopMode
            ? 'desktop-apk-workspace relative z-10 grid flex-1 min-h-0 overflow-y-auto grid-cols-1 content-start gap-3 px-4 pt-4 pb-5 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)] lg:gap-5 lg:px-8 lg:pt-6 lg:pb-7'
            : 'relative z-10 flex-1 overflow-y-auto px-3 pt-2.5 pb-4 space-y-2.5'
        }
      >
        {/* Zero-Jitter Isolated HT-IV300 Front-Panel VFD Display */}
        <div className={desktopMode ? 'lg:col-span-2 lg:row-start-1' : undefined}>
          <ApkVfdDisplay
            audioSummary={vfdAudioSummary}
            encoderMode={encoderMode}
            lock120Hz={lock120Hz}
            isRunning={isRunning}
            vfdStatus={vfdStatus}
            vfdSubLabel={vfdSubLabel}
            vfdPct={vfdPct}
            downmixStereo={downmixStereo}
            fpsCap={presetSpec.bgFrameCapFps}
          />
        </div>

        {/* PROMINENT PRIMARY CALL-TO-ACTION: Material 3 Hero Upload Card */}
        <div className={`sony-panel p-2.5 lg:p-4 space-y-2 ${desktopMode ? 'lg:col-start-1 lg:row-start-2' : ''}`}>
          <input
            ref={videoFileInputRef}
            type="file"
            accept="video/*,.mkv,.avi,.mov,.webm,.m4v"
            multiple
            className="hidden"
            onChange={(e) => void handleFilesSelected(e.target.files)}
          />
          <motion.button
            type="button"
            whileHover={{ scale: 1.012, y: -1 }}
            whileTap={{ scale: 0.965 }}
            transition={IOS_SPRING}
            onClick={handleOpenFilePicker}
            className="sony-btn-primary w-full h-[48px] rounded-[10px] text-[12px] tracking-[0.09em] uppercase flex items-center justify-center gap-2 cursor-pointer"
          >
            <Upload className="w-4 h-4 stroke-[2.2]" />
            UPLOAD VIDEOS
          </motion.button>
          <div className="flex items-center justify-between gap-2 px-1">
            <span className="font-mono text-[9.5px] theme-text-secondary truncate">
              SAVE TO · <span className="theme-text-primary">{saveFolder}</span>
            </span>
            <motion.button
              type="button"
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.94 }}
              transition={IOS_SPRING}
              onClick={() => {
                void playPs5Sound('select');
                setSaveFolder((f) =>
                  f === 'Movies/IV300 Library' ? 'USB OTG / HT-IV300' : 'Movies/IV300 Library'
                );
              }}
              className="px-2 py-0.5 text-[9px] font-mono uppercase tracking-[0.08em] theme-accent-text font-semibold cursor-pointer shrink-0"
            >
              FOLDER
            </motion.button>
          </div>
        </div>

        {/* Finger-Glide & Hover Magnification Category Bar */}
        <div
          ref={xmbBarRef}
          role="tablist"
          aria-label="Android app categories"
          onPointerMove={handleDockPointerMove}
          onPointerDown={handleDockPointerDown}
          onPointerUp={handleDockPointerUp}
          onPointerLeave={handleDockPointerLeave}
          className={`relative h-[86px] touch-none cursor-pointer ${desktopMode ? 'lg:col-start-2 lg:row-start-2 lg:self-center' : ''}`}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-[34px] h-[1px]"
            style={{ backgroundColor: 'var(--app-border)' }}
          />
          <div className="relative z-10 grid grid-cols-4 h-full">
            {APK_TABS.map(({ id, title, Icon }, i) => {
              const isActive = tab === id;
              const centerRatio = (i + 0.5) / APK_TABS.length;
              const distCols =
                pointerRatio !== null ? (centerRatio - pointerRatio) * APK_TABS.length : null;
              const dockBoost =
                distCols !== null ? Math.exp(-(distCols * distCols) * 1.85) : 0;
              const neighborShift =
                distCols !== null && Math.abs(distCols) >= 0.08
                  ? (distCols > 0 ? 1 : -1) *
                    5.5 *
                    Math.exp(-Math.pow(Math.abs(distCols) - 0.85, 2) * 2.4)
                  : 0;
              const targetScale = (isActive ? 1.12 : 0.94) + 0.34 * dockBoost;
              const targetLiftY = (isActive ? -2 : 0) - 7.5 * dockBoost;
              const isLit = isActive || dockBoost > 0.45;

              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => selectTab(id)}
                  className="relative flex flex-col items-center justify-start pt-2 focus:outline-none cursor-pointer"
                >
                  <motion.div
                    animate={{
                      scale: targetScale,
                      y: targetLiftY,
                      x: neighborShift,
                    }}
                    transition={DOCK_SPRING}
                    className="w-[44px] h-[44px] rounded-full flex items-center justify-center transition-colors duration-150"
                    style={{
                      backgroundColor: isLit ? 'rgba(var(--accent-rgb), 0.16)' : 'transparent',
                      border: isLit ? '1px solid var(--accent-color)' : '1px solid transparent',
                      color: isLit ? 'var(--app-text-primary)' : 'var(--app-text-secondary)',
                    }}
                  >
                    <Icon className="w-[22px] h-[22px]" />
                  </motion.div>
                  <motion.span
                    animate={{ y: targetLiftY * 0.2, x: neighborShift }}
                    transition={DOCK_SPRING}
                    className={`mt-1.5 text-[9.5px] tracking-[0.12em] uppercase ${
                      isLit ? 'theme-text-primary font-semibold' : 'theme-text-secondary'
                    }`}
                  >
                    {title}
                  </motion.span>
                </button>
              );
            })}
          </div>
          <motion.div
            aria-hidden="true"
            animate={{ left: `${((activeTabIdx + 0.5) / APK_TABS.length) * 100}%` }}
            transition={IOS_SPRING}
            className="pointer-events-none absolute bottom-0 -translate-x-1/2 w-[44px] h-[2.5px]"
            style={{ backgroundColor: 'var(--accent-color)' }}
          />
        </div>

        {/* Material Design 3 Settings Card (Solid on Slate/Dark/Light, Liquid Glass on Glass) */}
        <div className={`sony-panel p-3 lg:p-5 space-y-2.5 overflow-hidden ${desktopMode ? 'lg:col-start-1 lg:row-start-3' : ''}`}>
          <div className="border-b theme-border pb-2">
            <div className="text-[10.5px] tracking-[0.12em] uppercase theme-text-primary font-semibold">
              {activeTabMeta.title} SETTINGS
            </div>
            <div className="text-[10px] theme-text-secondary mt-0.5">{activeTabMeta.subtitle}</div>
          </div>

          <AnimatePresence mode="wait" initial={false}>
            {tab === 'Video' && (
              <motion.div
                key="apk-video"
                initial={{ opacity: 0, x: 20 * slideDir, scale: 0.985 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: -16 * slideDir, scale: 0.985 }}
                transition={IOS_SPRING}
                className="space-y-3"
              >
                <div className="space-y-1.5">
                  <div className="text-[9.5px] tracking-[0.08em] uppercase theme-text-secondary">
                    ENCODING PRESET
                  </div>
                  <ApkFluidSegmentRow
                    options={['FAST', 'BALANCED', 'BEST'] as const}
                    value={preset}
                    onChange={setPreset}
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[9.5px]">
                    <span className="tracking-[0.08em] uppercase theme-text-secondary">
                      CONSTANT QUALITY (CQ 14-30)
                    </span>
                    <span className="font-mono text-[10px] theme-text-primary tabular-nums font-semibold">
                      {cq} (~{estMbps} Mbps)
                    </span>
                  </div>
                  <input
                    type="range"
                    min={14}
                    max={30}
                    value={cq}
                    aria-label="Android CQ Quality"
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      if (next !== cq) {
                        void playPs5Sound('nav');
                        setCq(next);
                      }
                    }}
                    className="sony-slider w-full cursor-pointer"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="text-[9.5px] tracking-[0.08em] uppercase theme-text-secondary">
                    1080P SCALING MODE (NO PADDING)
                  </div>
                  <ApkFluidSegmentRow
                    options={['MAX 1080P', 'ALWAYS 1080P'] as const}
                    value={scaleMode}
                    onChange={setScaleMode}
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="text-[9.5px] tracking-[0.08em] uppercase theme-text-secondary">
                    TARGET FRAME RATE
                  </div>
                  <ApkFluidSegmentRow
                    options={['SOURCE', '60 FPS', '120 FPS'] as const}
                    value={fpsMode}
                    onChange={setFpsMode}
                  />
                </div>
              </motion.div>
            )}

            {tab === 'Audio' && (
              <motion.div
                key="apk-audio"
                initial={{ opacity: 0, x: 20 * slideDir, scale: 0.985 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: -16 * slideDir, scale: 0.985 }}
                transition={IOS_SPRING}
                className="space-y-3"
              >
                <div className="space-y-1.5">
                  <div className="text-[9.5px] tracking-[0.08em] uppercase theme-text-secondary">
                    AUDIO TRACK MODE
                  </div>
                  <ApkFluidSegmentRow
                    options={['AUTO', 'CONVERT AAC', 'KEEP ORIG'] as const}
                    value={audioMode}
                    onChange={setAudioMode}
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="text-[9.5px] tracking-[0.08em] uppercase theme-text-secondary">
                    TARGET BITRATE
                  </div>
                  <ApkFluidSegmentRow
                    options={['STANDARD (384K)', 'MAXIMUM (512K)'] as const}
                    value={audioBr}
                    onChange={setAudioBr}
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="text-[9.5px] tracking-[0.08em] uppercase theme-text-secondary">
                    CHANNEL LAYOUT (UPMIX / DOWNMIX)
                  </div>
                  <ApkFluidSegmentRow
                    options={['AUTO', 'UPMIX 5.1', 'STEREO 2.0'] as const}
                    value={audioChannelMode}
                    onChange={(next) => {
                      setAudioChannelMode(next);
                      setDownmixStereo(next === 'STEREO 2.0');
                    }}
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="text-[9.5px] tracking-[0.08em] uppercase theme-text-secondary">
                    DIALOGUE BOOST (VOCAL FOCUS)
                  </div>
                  <ApkFluidSegmentRow
                    options={['OFF', '+3 DB', '+6 DB'] as const}
                    value={dialogueBoost}
                    onChange={setDialogueBoost}
                  />
                </div>
                <div className="space-y-1.5 pt-0.5">
                  <label className="flex items-center gap-2 text-[11px] theme-text-primary cursor-pointer">
                    <input
                      type="checkbox"
                      checked={nightModeDrc}
                      onChange={(e) => {
                        void playPs5Sound('select');
                        setNightModeDrc(e.target.checked);
                      }}
                      className="accent-[var(--accent-color)]"
                    />
                    Night Mode (level loud peaks &amp; lift quiet speech)
                  </label>
                  <label className="flex items-center gap-2 text-[11px] theme-text-primary cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bassBoost}
                      onChange={(e) => {
                        void playPs5Sound('select');
                        setBassBoost(e.target.checked);
                      }}
                      className="accent-[var(--accent-color)]"
                    />
                    Bass / LFE Boost (warmer 120 Hz sub punch)
                  </label>
                </div>
              </motion.div>
            )}

            {tab === 'Subtitles' && (
              <motion.div
                key="apk-subtitles"
                initial={{ opacity: 0, x: 20 * slideDir, scale: 0.985 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: -16 * slideDir, scale: 0.985 }}
                transition={IOS_SPRING}
                className="space-y-2.5"
              >
                <div className="space-y-1.5">
                  <div className="text-[9.5px] tracking-[0.08em] uppercase theme-text-secondary">
                    SUBTITLE MODE
                  </div>
                  <ApkFluidSegmentRow
                    options={['KEEP + EXTERNAL', 'VIDEO + AUDIO ONLY'] as const}
                    value={subMode}
                    onChange={setSubMode}
                  />
                </div>
                <p className="text-[10.5px] leading-relaxed theme-text-secondary">
                  External .srt/.ass sidecars remain matched to the library output name; Video + Audio Only produces pure single-stream MP4 for HT-IV300 USB.
                </p>
                <div
                  className="p-2 border theme-border rounded-[6px] font-mono text-[9.5px] text-emerald-300 flex items-center justify-between gap-2"
                  style={{ backgroundColor: 'var(--app-surface-raised)' }}
                >
                  <span>v2.7.0 · SRT/VTT Validator Ready</span>
                  <span className="theme-text-muted">BOM · Overlap · ±5s</span>
                </div>
              </motion.div>
            )}

            {tab === 'Output' && (
              <motion.div
                key="apk-output"
                initial={{ opacity: 0, x: 20 * slideDir, scale: 0.985 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: -16 * slideDir, scale: 0.985 }}
                transition={IOS_SPRING}
                className="space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[9.5px] tracking-[0.08em] uppercase theme-text-secondary">
                    LIBRARY FILENAME PARSER PREVIEW
                  </div>
                  <span className="font-mono text-[9px] px-1.5 py-0.5 rounded-[4px] border border-emerald-400/30 bg-emerald-500/10 text-emerald-300">
                    FAT32 4 GB Check
                  </span>
                </div>
                <input
                  type="text"
                  value={plexSample}
                  placeholder="Movie.2024.2160p.BluRay.x265.mkv"
                  onChange={(e) => setPlexSample(e.target.value)}
                  className="w-full h-[36px] px-2.5 border theme-border font-mono text-[10px] theme-text-primary rounded-[6px] focus:outline-none"
                  style={{ backgroundColor: 'var(--app-surface-raised)' }}
                />
                <div
                  className="p-2 border theme-border font-mono text-[10px] theme-text-primary break-all rounded-[6px]"
                  style={{ backgroundColor: 'var(--app-surface-raised)' }}
                >
                  {parsedPlex}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Zero-Lag Material 3 DiffUtil Conversion Queue Card */}
        <div className={`sony-panel p-3 lg:p-5 space-y-2 ${desktopMode ? 'lg:col-start-2 lg:row-start-3' : ''}`}>
          <div className="flex items-center justify-between gap-2 border-b theme-border pb-2">
            <span className="text-[10.5px] tracking-[0.12em] uppercase theme-text-primary font-semibold">
              CONVERSION QUEUE {queue.length > 0 ? `(${queue.length})` : ''}
            </span>
            <div className="flex items-center gap-1.5">
              <motion.button
                type="button"
                whileHover={{ scale: 1.05, y: -1 }}
                whileTap={{ scale: 0.94 }}
                transition={IOS_SPRING}
                onClick={handleOpenFilePicker}
                className="sony-btn-secondary px-2 py-1 text-[9px] font-mono uppercase cursor-pointer"
              >
                + ADD
              </motion.button>
              {completedCount > 0 && (
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.05, y: -1 }}
                  whileTap={{ scale: 0.94 }}
                  transition={IOS_SPRING}
                  onClick={() => {
                    if (!isRunning) {
                      void playPs5Sound('back');
                      setQueue((prev) => prev.filter((it) => it.status !== 'DONE'));
                      showQueueNotice(`Cleared ${completedCount} completed item(s).`);
                    }
                  }}
                  className="px-2 py-1 text-[9px] font-mono uppercase theme-text-secondary hover:theme-text-primary rounded-[6px] cursor-pointer"
                >
                  CLEAR DONE
                </motion.button>
              )}
              <motion.button
                type="button"
                whileHover={{ scale: 1.05, y: -1 }}
                whileTap={{ scale: 0.94 }}
                transition={IOS_SPRING}
                onClick={() => {
                  if (!isRunning) {
                    void playPs5Sound('back');
                    setQueue([]);
                    setVfdPct(0);
                    setVfdStatus('STANDBY');
                  }
                }}
                className="px-2 py-1 text-[9px] font-mono uppercase theme-text-secondary hover:theme-text-primary rounded-[6px] cursor-pointer"
              >
                CLEAR
              </motion.button>
            </div>
          </div>

          {queueNotice && (
            <div
              role="alert"
              className="rounded-[6px] border px-2.5 py-1.5 font-mono text-[9.5px]"
              style={{
                borderColor: 'var(--app-warning-text)',
                color: 'var(--app-warning-text)',
                backgroundColor: 'rgba(255, 176, 0, 0.10)',
              }}
            >
              {queueNotice}
            </div>
          )}

          {queue.length === 0 ? (
            <div className="py-3 text-center text-[10.5px] theme-text-secondary">
              Queue empty · Tap UPLOAD VIDEOS above to select movies
            </div>
          ) : (
            <div className="space-y-1.5">
              {queue.map((item) => (
                <div
                  key={item.id}
                  className="border theme-border px-2.5 py-2 rounded-[8px] space-y-1.5"
                  style={{ backgroundColor: 'var(--app-surface-raised)' }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[10.5px] font-medium theme-text-primary truncate">
                        {item.name}
                      </div>
                      <div className="font-mono text-[9px] theme-text-secondary truncate tabular-nums">
                        {item.specs} ·{' '}
                        {item.status === 'CONVERTING'
                          ? `CONVERTING ${Math.round(item.progressPct)}%`
                          : item.status}
                      </div>
                      <div className="font-mono text-[8.5px] theme-text-muted truncate">
                        {plexFolders ? item.plexPath : item.name.replace(/\.mkv$/i, '.mp4')}
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove ${item.name}`}
                      onClick={() => {
                        if (!isRunning) {
                          void playPs5Sound('back');
                          setQueue((q) => q.filter((x) => x.id !== item.id));
                        }
                      }}
                      className="w-7 h-7 inline-flex items-center justify-center theme-text-secondary hover:theme-text-primary cursor-pointer shrink-0"
                    >
                      ×
                    </button>
                  </div>
                  {(item.status === 'CONVERTING' || item.status === 'DONE') && (
                    <div
                      className="h-[3px] w-full rounded-full overflow-hidden"
                      style={{ backgroundColor: 'var(--app-border)' }}
                    >
                      <div
                        className="h-full origin-left will-change-transform"
                        style={{
                          backgroundColor: 'var(--accent-color)',
                          transform: `scaleX(${((item.status === 'DONE' ? 100 : item.progressPct) / 100).toFixed(4)})`,
                        }}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Smooth GPU-Transform Current File + Batch Progress Strip (Zero Jitter) */}
      <div className="relative z-10 sony-brushed-rail border-t theme-border px-3 py-1.5 space-y-1 shrink-0 lg:px-8 lg:py-3">
        <div className="flex items-center justify-between font-mono text-[8.5px]">
          <span className="theme-text-secondary truncate pr-2">
            {isRunning
              ? `CURRENT FILE // ${activeQueueItem?.name ?? ''}`
              : vfdStatus === 'COMPLETE'
              ? 'CURRENT FILE // COMPLETE · READY FOR USB'
              : 'CURRENT FILE // IDLE'}
          </span>
          <span className="theme-text-primary shrink-0 tabular-nums">
            BATCH {isRunning ? Math.min(activeFileIndex + 1, queue.length) : completedCount} / {queue.length}
          </span>
        </div>
        <div
          className="h-[3.5px] w-full overflow-hidden rounded-full"
          style={{ backgroundColor: 'var(--app-border)' }}
        >
          <div
            className="h-full origin-left will-change-transform"
            style={{
              backgroundColor: 'var(--accent-color)',
              transform: `scaleX(${(vfdPct / 100).toFixed(4)})`,
            }}
          />
        </div>
        <div
          className="h-[2.5px] w-full overflow-hidden rounded-full"
          style={{ backgroundColor: 'var(--app-border)' }}
        >
          <div
            className="h-full origin-left will-change-transform opacity-75"
            style={{
              backgroundColor: 'var(--accent-color)',
              transform: `scaleX(${(batchPct / 100).toFixed(4)})`,
            }}
          />
        </div>
      </div>

      {/* Bottom Hardware Transport Rail */}
      <div className="relative z-10 h-[56px] lg:h-[68px] sony-brushed-rail border-t theme-border px-3 lg:px-8 flex items-center gap-2 lg:gap-3 shrink-0">
        <motion.button
          type="button"
          whileHover={{ scale: 1.03, y: -1 }}
          whileTap={{ scale: 0.94 }}
          transition={IOS_SPRING}
          onClick={() => {
            void playPs5Sound('select');
            setLogOpen(true);
          }}
          className="sony-btn-secondary h-[40px] px-3 font-mono text-[9.5px] tracking-[0.08em] uppercase cursor-pointer shrink-0"
        >
          VIEW LOG
        </motion.button>
        <motion.button
          type="button"
          data-testid="apk-start-btn"
          whileHover={{ scale: 1.015, y: -1 }}
          whileTap={{ scale: 0.965 }}
          transition={IOS_SPRING}
          onClick={handleToggleStart}
          className="sony-btn-primary flex-1 h-[42px] text-[10.5px] tracking-[0.11em] uppercase cursor-pointer"
        >
          {isRunning ? '■ STOP CONVERSION' : '▶ START CONVERSION'}
        </motion.button>
      </div>

      {/* Exact 1:1 Material 3 Settings Sheet Modal (Triggered by Safe-Area 48x48dp Gear Icon) */}
      <AnimatePresence>
        {settingsOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => {
              void playPs5Sound('back');
              setSettingsOpen(false);
            }}
            className="absolute inset-0 z-30 bg-black/75 flex items-center justify-center p-3"
          >
            <motion.div
              data-testid="apk-settings-modal"
              initial={{ opacity: 0, scale: 0.93, y: 18 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              transition={IOS_SPRING}
              onClick={(e) => e.stopPropagation()}
              className="sony-panel w-full max-h-[92%] overflow-y-auto p-3.5 space-y-3"
            >
              <div className="flex items-center justify-between border-b theme-border pb-2">
                <span className="text-[11px] font-semibold tracking-[0.13em] uppercase theme-text-primary">
                  IV300 SYSTEM SETTINGS
                </span>
                <button
                  type="button"
                  aria-label="Close Settings"
                  onClick={() => {
                    void playPs5Sound('back');
                    setSettingsOpen(false);
                  }}
                  className="theme-text-secondary hover:theme-text-primary p-1.5 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* THEMES (CINEMA SLATE / LIQUID GLASS / DARK / LIGHT) + CPU/GPU PERFORMANCE PRESETS */}
              <ThemePerformanceSettings compact />

              {/* GOOGLE ACCOUNT SYNC & PORTABLE BACKUP */}
              <div
                className="border theme-border rounded-[10px] p-3 space-y-2"
                style={{ backgroundColor: 'var(--app-surface)' }}
              >
                <div className="flex items-center gap-1.5 font-mono text-[9px] tracking-[0.1em] uppercase theme-text-secondary">
                  <Cloud className="w-3.5 h-3.5 theme-accent-text" />
                  GOOGLE SYNC &amp; BACKUP
                </div>
                <div>
                  <div className="text-[11.5px] font-semibold theme-text-primary">
                    {googleSignedIn ? 'Settings Backup Ready' : 'Portable Backup / Google OAuth'}
                  </div>
                  <div className="font-mono text-[9.5px] theme-text-secondary mt-0.5 leading-relaxed">
                    {googleSyncLabel}. On Android, live Google Sign-In activates once you set <code className="theme-text-primary">IV300_GOOGLE_WEB_CLIENT_ID</code> in <code className="theme-text-primary">local.properties</code>.
                  </div>
                </div>
                <div className="flex items-center gap-2 pt-0.5">
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.95 }}
                    onClick={handleExportSyncBackup}
                    className="sony-btn-secondary flex-1 h-[34px] text-[10.5px] font-medium cursor-pointer"
                  >
                    Export Backup
                  </motion.button>
                  <label className="sony-btn-secondary flex-1 h-[34px] text-[10.5px] font-medium cursor-pointer inline-flex items-center justify-center">
                    Import Backup
                    <input
                      type="file"
                      accept="application/json,.json"
                      className="sr-only"
                      onChange={(e) => {
                        handleImportSyncBackup(e.target.files?.[0] ?? null);
                        e.currentTarget.value = '';
                      }}
                    />
                  </label>
                </div>
              </div>

              {/* DEVICE HARDWARE & AUTO-OPTIMIZATION */}
              <div
                className="border theme-border rounded-[10px] p-3 space-y-2.5"
                style={{ backgroundColor: 'var(--app-surface)' }}
              >
                <div className="flex items-center gap-1.5 font-mono text-[9px] tracking-[0.1em] uppercase theme-text-secondary">
                  <Cpu className="w-3.5 h-3.5 theme-accent-text" />
                  DEVICE HARDWARE &amp; OPTIMIZATION
                </div>
                <div className="font-mono text-[9.5px] theme-text-primary">
                  Universal Android · Auto-Detected SoC · {lock120Hz ? 'High-Refresh' : '60Hz'} · HW AVC
                </div>
                <div className="grid grid-cols-2 gap-1.5 font-mono">
                  {[
                    ['MEMORY (RAM)', '12.0 GB (6.2 GB)'],
                    ['CPU CORES', '8 Cores'],
                    ['FREE STORAGE', '64.5 GB'],
                    ['GPU / ARCH', 'Adreno · arm64-v8a'],
                  ].map(([k, v]) => (
                    <div
                      key={k}
                      className="p-2 border theme-border rounded-[6px]"
                      style={{ backgroundColor: 'var(--app-surface-raised)' }}
                    >
                      <div className="text-[8px] theme-text-muted">{k}</div>
                      <div className="text-[10.5px] font-bold theme-text-primary truncate">{v}</div>
                    </div>
                  ))}
                </div>
                <div className="font-mono text-[9px] theme-text-secondary">
                  ACTIVE TUNING: {convThreads} threads · {ioCacheMb} MB cache · {animTierLabel}
                </div>
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.01 }}
                  whileTap={{ scale: 0.96 }}
                  transition={IOS_SPRING}
                  onClick={handleOptimizeHardware}
                  className="sony-btn-primary w-full h-[40px] rounded-[8px] text-[10.5px] tracking-[0.09em] uppercase flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Zap className="w-3.5 h-3.5 stroke-[2.3]" />
                  OPTIMIZE APP
                </motion.button>
                {optimizeConfirmation && (
                  <div
                    className="p-2 border rounded-[6px] font-mono text-[9.5px] theme-text-primary flex items-start gap-1.5"
                    style={{
                      borderColor: 'var(--accent-color)',
                      backgroundColor: 'rgba(var(--accent-rgb), 0.14)',
                    }}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 theme-accent-text shrink-0 mt-0.5" />
                    <span>{optimizeConfirmation}</span>
                  </div>
                )}
              </div>

              {/* AUDIO, DISPLAY & ENCODER PREFERENCES */}
              <div className="space-y-2.5 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-[11px] theme-text-primary cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sfxOn}
                      onChange={(e) => {
                        const next = setPs5SfxEnabled(e.target.checked);
                        setSfxOn(next);
                        onSfxGlobalSync?.(next);
                      }}
                      className="accent-[var(--accent-color)]"
                    />
                    UI Sound Effects (SFX)
                  </label>
                  <button
                    type="button"
                    disabled={!sfxOn}
                    title={sfxOn ? 'Play startup chime' : 'Enable UI Sound Effects first'}
                    onClick={() => {
                      if (sfxOn) void playPs5Sound('startup');
                    }}
                    className={`sony-btn-secondary px-2 py-1 font-mono text-[9px] uppercase ${
                      sfxOn ? 'cursor-pointer' : 'opacity-45 cursor-not-allowed'
                    }`}
                  >
                    TEST
                  </button>
                </div>

                <label className="flex items-center gap-2 text-[11px] theme-text-primary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={lock120Hz}
                    onChange={(e) => {
                      void playPs5Sound('select');
                      setLock120Hz(e.target.checked);
                      setAnimTierLabel(e.target.checked ? '120Hz Full Fluid' : '60Hz Balanced');
                    }}
                    className="accent-[var(--accent-color)]"
                  />
                  High-Refresh Smooth UI (All 90/120Hz+ Displays)
                </label>

                <label className="flex items-center gap-2 text-[11px] theme-text-primary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hdrTonemap}
                    onChange={(e) => {
                      void playPs5Sound('select');
                      setHdrTonemap(e.target.checked);
                    }}
                    className="accent-[var(--accent-color)]"
                  />
                  Tone-map 10-bit HDR to 8-bit SDR H.264
                </label>

                <label className="flex items-center gap-2 text-[11px] theme-text-primary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={plexFolders}
                    onChange={(e) => {
                      void playPs5Sound('select');
                      setPlexFolders(e.target.checked);
                    }}
                    className="accent-[var(--accent-color)]"
                  />
                  Organize outputs into IV300 Library folders
                </label>

                <div className="space-y-1.5 pt-1">
                  <div className="text-[9.5px] tracking-[0.08em] uppercase theme-text-secondary">
                    HARDWARE ENCODER ENGINE
                  </div>
                  <ApkFluidSegmentRow
                    options={['SNAPDRAGON QTI', 'COMPAT AVC'] as const}
                    value={encoderMode}
                    onChange={setEncoderMode}
                    labelMap={{ 'SNAPDRAGON QTI': 'SoC Hardware', 'COMPAT AVC': 'Compat AVC' }}
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  void playPs5Sound('select');
                  setSettingsOpen(false);
                  setWelcomeOpen(true);
                }}
                className="w-full py-1.5 font-mono text-[9.5px] uppercase tracking-[0.08em] theme-text-secondary hover:theme-text-primary cursor-pointer"
              >
                REPLAY WELCOME SCREEN
              </button>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    void playPs5Sound('back');
                    setPreset('BALANCED');
                    setCq(20);
                    setScaleMode('MAX 1080P');
                    setFpsMode('SOURCE');
                    setAudioMode('AUTO');
                    setAudioBr('STANDARD (384K)');
                    setDownmixStereo(false);
                    setSubMode('KEEP + EXTERNAL');
                    setLock120Hz(true);
                    setHdrTonemap(true);
                    setPlexFolders(true);
                    setEncoderMode('SNAPDRAGON QTI');
                    setSaveFolder('Movies/IV300 Library');
                    setConvThreads(4);
                    setIoCacheMb(64);
                    setAnimTierLabel('120Hz Full Fluid');
                    setOptimizeConfirmation(null);
                  }}
                  className="sony-btn-secondary h-[38px] font-mono text-[9.5px] uppercase cursor-pointer"
                >
                  RESET
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void playPs5Sound('back');
                    setSettingsOpen(false);
                  }}
                  className="sony-btn-primary h-[38px] text-[10px] tracking-[0.1em] uppercase cursor-pointer"
                >
                  DONE
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* First-Launch Welcome / Onboarding Screen Preview */}
      <AnimatePresence>
        {welcomeOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 z-40 p-5 flex flex-col justify-between overflow-y-auto"
            style={{ backgroundColor: 'var(--app-canvas)' }}
          >
            <div className="space-y-3 pt-6">
              <img
                src="./icon-rounded.png"
                alt="IV300 Converter"
                className="w-14 h-14 mx-auto rounded-[14px] shadow-md ring-1 ring-white/15"
              />
              <div className="text-center font-mono text-[9.5px] tracking-[0.18em] theme-text-secondary">
                HT-IV300 · ANDROID 17
              </div>
              <div className="text-center text-[22px] font-light tracking-[0.04em] theme-text-primary leading-tight">
                Welcome to IV300 Converter
              </div>
              <p className="text-center text-[11px] leading-relaxed theme-text-secondary">
                Fast hardware-accelerated 1080p H.264 &amp; 5.1 surround media preparation engineered for all Android phones, tablets, foldables, and Chromebooks.
              </p>

              <div className="space-y-2 pt-2">
                <div className="sony-panel p-3">
                  <div className="font-mono text-[9.5px] tracking-[0.1em] theme-text-primary font-semibold">
                    01 · ZERO-LAG HARDWARE ENGINE
                  </div>
                  <p className="text-[10.5px] theme-text-secondary mt-1 leading-relaxed">
                    SoC hardware encoding (MediaCodec), WorkManager background queues, and pooled buffers convert 4K HDR videos rapidly.
                  </p>
                </div>
                <div className="sony-panel p-3">
                  <div className="font-mono text-[9.5px] tracking-[0.1em] theme-text-primary font-semibold">
                    02 · THEMES &amp; PERFORMANCE PRESETS
                  </div>
                  <p className="text-[10.5px] theme-text-secondary mt-1 leading-relaxed">
                    Choose Cinema Slate, Liquid Glass, Dark OLED, or Light daylight themes with separate PC and mobile performance profiles.
                  </p>
                </div>
                <div className="sony-panel p-3 space-y-2">
                  <div className="font-mono text-[9.5px] tracking-[0.1em] theme-text-primary font-semibold">
                    03 · SYNC &amp; BACKUP (OPTIONAL)
                  </div>
                  <p className="text-[10.5px] theme-text-secondary leading-relaxed">
                    {googleSignedIn
                      ? `Ready · ${googleSyncLabel}`
                      : 'Export a portable JSON backup of your presets and themes, or sign in with Google once OAuth is configured in the Android app.'}
                  </p>
                  <button
                    type="button"
                    onClick={handleGoogleSyncToggle}
                    className="sony-btn-secondary w-full h-[36px] text-[10.5px] font-medium cursor-pointer"
                  >
                    {googleSignedIn ? 'Export Backup Again' : 'Export Settings Backup'}
                  </button>
                </div>
              </div>
            </div>

            <div className="pt-4 space-y-2">
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => {
                  void playPs5Sound('start');
                  setWelcomeOpen(false);
                }}
                className="sony-btn-primary w-full h-[46px] rounded-[12px] text-[11.5px] tracking-[0.1em] uppercase cursor-pointer"
              >
                GET STARTED
              </motion.button>
              <div className="text-center font-mono text-[8.5px] theme-text-muted">
                Shown once on first launch · Replay anytime in Settings
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Conversion Log Modal */}
      <AnimatePresence>
        {logOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => {
              void playPs5Sound('back');
              setLogOpen(false);
            }}
            className="absolute inset-0 z-30 bg-black/75 flex items-center justify-center p-3"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.93, y: 18 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 14 }}
              transition={IOS_SPRING}
              onClick={(e) => e.stopPropagation()}
              className="sony-panel w-full max-h-[80%] p-3.5 flex flex-col gap-2.5"
            >
              <div className="flex items-center justify-between border-b theme-border pb-2 gap-2">
                <span className="text-[11px] tracking-[0.12em] uppercase theme-text-primary font-semibold">
                  IV300 CONVERSION LOG
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleCopyLogs}
                    className="sony-btn-secondary px-2 py-1 font-mono text-[9px] uppercase inline-flex items-center gap-1 cursor-pointer"
                  >
                    {logCopied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {logCopied ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    type="button"
                    aria-label="Close conversion log"
                    onClick={() => {
                      void playPs5Sound('back');
                      setLogOpen(false);
                    }}
                    className="theme-text-secondary hover:theme-text-primary p-1 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <pre
                className="flex-1 overflow-y-auto border theme-border p-2 font-mono text-[9.5px] leading-relaxed theme-text-secondary whitespace-pre-wrap rounded-[6px]"
                style={{ backgroundColor: 'var(--app-surface-raised)' }}
              >
                {logs.join('\n')}
              </pre>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
