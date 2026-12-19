import { memo, type MouseEvent, useCallback, useDeferredValue, useEffect, useId, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  Monitor,
  RotateCcw,
  Settings,
  Smartphone,
  Terminal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  buildPipelinePreview,
  computeTargetDimensions,
  DEFAULT_CONFIG,
  parsePlexMediaName,
  WorkbenchConfig,
} from './utils/iv300Logic';
import { downloadVerifiedArtifact, type DownloadResult } from './utils/downloadArtifact';
import {
  isPs5SfxEnabled,
  playPs5Sound,
  preloadPs5Audio,
  setPs5SfxEnabled,
} from './utils/ps5Audio';
import { useThemePerf } from './context/ThemePerfContext';
import { CrystalBackdrop } from './components/CrystalBackdrop';
import { AndroidApkPreview } from './components/AndroidApkPreview';
import { SmoothQualitySlider } from './components/SmoothQualitySlider';
import { ThemePerformanceSettings } from './components/ThemePerformanceSettings';
import { VfdPanel } from './components/VfdPanel';
import { LegalModal, type LegalTab } from './components/LegalModal';
import { InstallationGuide } from './components/InstallationGuide';
import {
  AERO_EASE,
  AERO_SPRING,
  AeroClipReveal,
  ContourTrackDivider,
  HeroContourLines,
  KineticHeroTitle,
  KineticLineReveal,
  LaunchCurtain,
  LiquidCursorField,
  MagneticWrap,
  ScrollScrubBand,
  ScrollTelemetryRail,
  TelemetryStage3D,
  VelocityTicker,
} from './components/KineticMotion';
import {
  XmbAudioIcon,
  XmbFolderIcon,
  XmbOptionSatelliteIcon,
  XmbOutputIcon,
  XmbSubtitlesIcon,
  XmbVideoIcon,
} from './components/XmbIcons';

const SAMPLE_FILENAMES = [
  'Inception.2010.2160p.UHD.BluRay.x265.10bit.HDR.DDP5.1.Atmos-FLUX.mkv',
  '2001.A.Space.Odyssey.1968.1080p.BluRay.x265-SPARKS.mkv',
  'Blade.Runner.2049.2017.2160p.WEB-DL.H.265-FGT.mkv',
  'Breaking.Bad.S02E10.1080p.BluRay.x265-GROUP.mkv',
  'Doctor.Who.2005.S02E10.1080p.BluRay.x265.mkv',
  'Spider-Man.No.Way.Home.2021.2160p.WEB-DL.DDP5.1.x265.mkv',
];

interface DownloadVersionOption {
  name: string;
  label: string;
  href: string;
  meta: string;
  badge?: string;
}

interface DownloadVersionGroup {
  heading: string;
  items: readonly DownloadVersionOption[];
}

const ANDROID_VERSION_GROUPS: readonly DownloadVersionGroup[] = [
  {
    heading: 'Latest Release (v2.3)',
    items: [
      {
        name: 'IV300-Android-v2.3.zip',
        label: 'v2.3 Hardened Source (Build APK/AAB)',
        href: '/downloads/IV300-Android-v2.3.zip',
        meta: '329 KB · Light Mode + Security + Legal',
        badge: 'LATEST',
      },
    ],
  },
  {
    heading: 'Prebuilt Binaries (v2.2)',
    items: [
      {
        name: 'IV300-Converter-v2.2-universal.apk',
        label: 'v2.2 Direct APK (Sideload)',
        href: '/downloads/IV300-Converter-v2.2-universal.apk',
        meta: '2.8 MB · Android 7.0–17 · Prebuilt v2.2',
        badge: 'DIRECT',
      },
      {
        name: 'IV300-Converter-v2.2-playstore.aab',
        label: 'v2.2 Play Store Bundle (.aab)',
        href: '/downloads/IV300-Converter-v2.2-playstore.aab',
        meta: '4.0 MB · Prebuilt v2.2',
      },
    ],
  },
  {
    heading: 'Previous Versions',
    items: [
      {
        name: 'IV300-Converter-v2.1.apk',
        label: 'v2.1 APK',
        href: '/downloads/IV300-Converter-v2.1.apk',
        meta: '6.6 MB · Android 8.0–17',
      },
      {
        name: 'IV300-Converter-v2.0.apk',
        label: 'v2.0 APK',
        href: '/downloads/IV300-Converter-v2.0.apk',
        meta: '6.7 MB · Legacy',
      },
    ],
  },
];

const WINDOWS_VERSION_GROUPS: readonly DownloadVersionGroup[] = [
  {
    heading: 'Windows v2.3 (Portable + MSI Builder)',
    items: [
      {
        name: 'IV300-Converter-v2.3-win-x64.zip',
        label: 'Windows x64 (64-bit)',
        href: '/downloads/IV300-Converter-v2.3-win-x64.zip',
        meta: '296 KB · Intel / AMD · Includes MSI builder',
        badge: 'LATEST',
      },
      {
        name: 'IV300-Converter-v2.3-win-arm64.zip',
        label: 'Windows ARM64',
        href: '/downloads/IV300-Converter-v2.3-win-arm64.zip',
        meta: '296 KB · Snapdragon X · Includes MSI builder',
      },
      {
        name: 'IV300-Converter-v2.3-win-x86.zip',
        label: 'Windows x86 (32-bit)',
        href: '/downloads/IV300-Converter-v2.3-win-x86.zip',
        meta: '296 KB · 32-bit · Includes MSI builder',
      },
      {
        name: 'IV300-Converter.zip',
        label: 'Universal Windows (All CPUs)',
        href: '/downloads/IV300-Converter.zip',
        meta: '295 KB · Auto-detects CPU · Includes MSI builder',
      },
    ],
  },
];

function VersionDownloadDropdown({
  label,
  variant = 'primary',
  align = 'left',
  compact = false,
  icon,
  groups,
  onSelect,
}: {
  label: string;
  variant?: 'primary' | 'secondary';
  align?: 'left' | 'right' | 'right-sm';
  compact?: boolean;
  icon: React.ReactNode;
  groups: readonly DownloadVersionGroup[];
  onSelect: (e: MouseEvent<HTMLAnchorElement>, href: string, filename: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (ev: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(ev.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        void playPs5Sound('back');
        setOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const btnClasses =
    variant === 'primary'
      ? `sony-btn-primary inline-flex items-center gap-1.5 sm:gap-2 ${
          compact ? 'px-3 sm:px-3.5 h-[40px] text-[10px] sm:text-[11px]' : 'px-4 sm:px-5 py-2.5 text-[11px]'
        } tracking-[0.1em] uppercase whitespace-nowrap shrink-0 cursor-pointer`
      : `sony-btn-secondary inline-flex items-center gap-1.5 sm:gap-2 ${
          compact ? 'px-3 h-[40px] text-[10px]' : 'px-4 py-2.5 text-[11px]'
        } tracking-[0.1em] uppercase whitespace-nowrap shrink-0 cursor-pointer`;

  const triggerButton = (
    <button
      type="button"
      aria-haspopup="menu"
      aria-expanded={open}
      onClick={() => {
        void playPs5Sound('select');
        setOpen((v) => !v);
      }}
      className={btnClasses}
    >
      {icon}
      <span>{label}</span>
      <ChevronDown
        className={`w-3.5 h-3.5 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
        strokeWidth={2}
        aria-hidden="true"
      />
    </button>
  );

  return (
    <div ref={rootRef} className="relative inline-block">
      {variant === 'primary' ? (
        <span className="sony-btn-primary-wrap">{triggerButton}</span>
      ) : (
        triggerButton
      )}

      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.14 }}
            className={`absolute top-full mt-2 z-50 w-[min(310px,calc(100vw-2rem))] sony-panel p-2 shadow-2xl ${
              align === 'right'
                ? 'right-0'
                : align === 'right-sm'
                ? 'right-0 sm:left-0 sm:right-auto'
                : 'left-0'
            }`}
            style={{
              backgroundColor: 'var(--app-surface)',
              borderColor: 'var(--accent-color)',
            }}
          >
            <div className="space-y-2.5">
              {groups.map((group, gi) => (
                <div
                  key={group.heading}
                  className={gi > 0 ? 'pt-2 border-t theme-border space-y-1' : 'space-y-1'}
                >
                  <div className="px-2.5 py-0.5 font-mono text-[9px] tracking-[0.12em] uppercase theme-text-secondary">
                    {group.heading}
                  </div>
                  {group.items.map((item) => (
                    <a
                      key={item.name}
                      role="menuitem"
                      href={item.href}
                      download={item.name}
                      onClick={(e) => {
                        setOpen(false);
                        onSelect(e, item.href, item.name);
                      }}
                      className="flex items-center justify-between gap-3 rounded-[6px] px-2.5 py-2 transition-colors hover:bg-black/10 dark:hover:bg-white/10"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-medium theme-text-primary truncate">
                            {item.label}
                          </span>
                          {item.badge && (
                            <span
                              className="font-mono text-[8.5px] tracking-[0.08em] uppercase px-1.5 py-0.5 rounded-[4px] shrink-0"
                              style={{
                                backgroundColor: 'rgba(var(--accent-rgb), 0.16)',
                                color: 'var(--accent-color)',
                              }}
                            >
                              {item.badge}
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-[10px] theme-text-secondary truncate mt-0.5">
                          {item.meta}
                        </div>
                      </div>
                      <Download className="w-3.5 h-3.5 theme-accent-text shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    </a>
                  ))}
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const DESKTOP_CFG_STORAGE_KEY = 'iv300_desktop_cfg_v2';

function loadDesktopConfig(): WorkbenchConfig {
  if (typeof window === 'undefined') return DEFAULT_CONFIG;
  try {
    const raw = window.localStorage.getItem(DESKTOP_CFG_STORAGE_KEY);
    if (!raw) return DEFAULT_CONFIG;
    const p = JSON.parse(raw) as Partial<WorkbenchConfig>;
    const pick = <T extends string>(v: unknown, list: readonly T[], fb: T): T =>
      typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : fb;
    const quality =
      typeof p.quality === 'number' && Number.isFinite(p.quality)
        ? Math.min(30, Math.max(14, Math.round(p.quality)))
        : DEFAULT_CONFIG.quality;
    return {
      encoder: pick(p.encoder, ['NVIDIA NVENC', 'CPU x264'] as const, DEFAULT_CONFIG.encoder),
      preset: pick(p.preset, ['Fast', 'Balanced', 'Best'] as const, DEFAULT_CONFIG.preset),
      quality,
      scaleMode: pick(p.scaleMode, ['Max 1080p', 'Always 1080p'] as const, DEFAULT_CONFIG.scaleMode),
      tonemapHdr: typeof p.tonemapHdr === 'boolean' ? p.tonemapHdr : DEFAULT_CONFIG.tonemapHdr,
      audioMode: pick(
        p.audioMode,
        ['Keep original', 'Convert', 'Convert and keep the original'] as const,
        DEFAULT_CONFIG.audioMode
      ),
      audioFormat: pick(
        p.audioFormat,
        ['Dolby Digital', 'Dolby Digital Plus', 'DTS'] as const,
        DEFAULT_CONFIG.audioFormat
      ),
      audioBitrate: pick(p.audioBitrate, ['Standard', 'Maximum'] as const, DEFAULT_CONFIG.audioBitrate),
      upmixStereo: typeof p.upmixStereo === 'boolean' ? p.upmixStereo : DEFAULT_CONFIG.upmixStereo,
      subtitleMode: pick(p.subtitleMode, ['Keep + Add external', 'Burn in'] as const, DEFAULT_CONFIG.subtitleMode),
      plexLayout: typeof p.plexLayout === 'boolean' ? p.plexLayout : DEFAULT_CONFIG.plexLayout,
      srcWidth:
        typeof p.srcWidth === 'number' && Number.isFinite(p.srcWidth) && p.srcWidth > 0
          ? p.srcWidth
          : DEFAULT_CONFIG.srcWidth,
      srcHeight:
        typeof p.srcHeight === 'number' && Number.isFinite(p.srcHeight) && p.srcHeight > 0
          ? p.srcHeight
          : DEFAULT_CONFIG.srcHeight,
      srcFps:
        typeof p.srcFps === 'number' && Number.isFinite(p.srcFps) && p.srcFps > 0
          ? p.srcFps
          : DEFAULT_CONFIG.srcFps,
      srcHdr: typeof p.srcHdr === 'boolean' ? p.srcHdr : DEFAULT_CONFIG.srcHdr,
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}

function resolveGithubRepoUrl(): string | null {
  const configured = (import.meta.env.VITE_GITHUB_URL as string | undefined)?.trim();
  if (configured && /^https:\/\/github\.com\/[^/\s]+\/[^/\s]+/i.test(configured)) {
    return configured.replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined') {
    const pagesMatch = /^([^.]+)\.github\.io$/i.exec(window.location.hostname);
    if (pagesMatch) {
      const repoSegment = window.location.pathname.split('/').filter(Boolean)[0];
      if (repoSegment) {
        return `https://github.com/${pagesMatch[1]}/${repoSegment}`;
      }
      return `https://github.com/${pagesMatch[1]}`;
    }
  }
  return null;
}

function GithubMark({ className = 'w-3.5 h-3.5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" />
    </svg>
  );
}

type WorkbenchTab = 'Video' | 'Audio' | 'Subtitles' | 'Output';

const XMB_CATEGORIES = [
  { id: 'Video' as const, label: 'Video', subtitle: 'Encoder & 1080p Settings', Icon: XmbVideoIcon },
  { id: 'Audio' as const, label: 'Audio', subtitle: 'Dolby & DTS Settings', Icon: XmbAudioIcon },
  { id: 'Subtitles' as const, label: 'Subtitles', subtitle: 'Track & Burn Settings', Icon: XmbSubtitlesIcon },
  { id: 'Output' as const, label: 'Output', subtitle: 'Plex & Container Settings', Icon: XmbOutputIcon },
];

const Segmented = memo(function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (next: T) => void;
}) {
  const layoutKey = useId();
  const colClass = options.some((o) => o.length > 18)
    ? 'grid-cols-1'
    : options.length >= 3
    ? 'grid-cols-1 sm:grid-cols-3'
    : 'grid-cols-2';

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 text-[11px] tracking-[0.06em] theme-text-secondary">
        <XmbOptionSatelliteIcon className="w-4 h-4 theme-accent-text shrink-0" />
        <span>{label}</span>
      </div>
      <div
        className={`relative grid border theme-border rounded-[6px] overflow-hidden ${colClass}`}
        style={{ backgroundColor: 'var(--app-surface-raised)' }}
      >
        {options.map((opt) => {
          const active = opt === value;
          const isDenseRow = options.length >= 3 && !options.some((o) => o.length > 18);
          return (
            <button
              key={opt}
              type="button"
              onClick={() => {
                if (opt !== value) {
                  void playPs5Sound('select');
                  onChange(opt);
                }
              }}
              className={`relative py-2 uppercase transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline focus-visible:outline-1 ${
                isDenseRow
                  ? 'px-1.5 text-[10px] tracking-[0.04em]'
                  : 'px-3 text-[11px] tracking-[0.08em]'
              } ${active ? 'theme-text-primary font-semibold' : 'theme-text-secondary'}`}
            >
              {active && (
                <motion.span
                  layoutId={`seg-active-${layoutKey}`}
                  transition={{ type: 'spring', stiffness: 360, damping: 32 }}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-[4px]"
                  style={{
                    backgroundColor: 'rgba(var(--accent-rgb), 0.16)',
                    boxShadow: 'inset 0 0 0 1px var(--accent-color)',
                  }}
                />
              )}
              <span className="relative z-10">{opt}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}) as <T extends string>(props: {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (next: T) => void;
}) => React.ReactElement;

export default function App() {
  const { manualPreset, watchdogToast, dismissWatchdogToast, theme } = useThemePerf();
  const [cfg, setCfg] = useState<WorkbenchConfig>(() => loadDesktopConfig());
  const [previewMode, setPreviewMode] = useState<'android' | 'desktop'>('android');
  const [activeTab, setActiveTab] = useState<WorkbenchTab>('Video');
  const [simulating, setSimulating] = useState(true);
  const [sampleName, setSampleName] = useState(SAMPLE_FILENAMES[0]);
  const [plexCopied, setPlexCopied] = useState(false);
  const deferredSampleName = useDeferredValue(sampleName);
  const [sfxEnabled, setSfxEnabled] = useState<boolean>(() => isPs5SfxEnabled());
  const [webSettingsOpen, setWebSettingsOpen] = useState(false);
  const [legalModal, setLegalModal] = useState<{ open: boolean; tab: LegalTab }>({
    open: false,
    tab: 'license',
  });
  const [githubNotice, setGithubNotice] = useState(false);
  const githubUrl = useMemo(() => resolveGithubRepoUrl(), []);
  const [downloadState, setDownloadState] = useState<{
    status: 'loading' | 'ready' | 'error';
    filename: string;
    href: string;
    text: string;
    progressPct: number | null;
    result?: DownloadResult;
    copiedUrl?: boolean;
  } | null>(null);

  const downloadSeqRef = useRef(0);

  const handleVerifiedDownload = useCallback(
    (e: MouseEvent<HTMLAnchorElement>, href: string, filename: string) => {
      e.preventDefault();
      const seq = ++downloadSeqRef.current;
      void playPs5Sound('start');
      setDownloadState({
        status: 'loading',
        filename,
        href,
        text: `Fetching & verifying ${filename}...`,
        progressPct: 0,
      });
      void downloadVerifiedArtifact(href, filename, (loaded, total) => {
        if (downloadSeqRef.current !== seq) return;
        const pct = total && total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : null;
        const loadedLabel =
          loaded >= 1024 * 1024
            ? `${(loaded / (1024 * 1024)).toFixed(2)} MB`
            : `${Math.max(1, Math.round(loaded / 1024))} KB`;
        setDownloadState((prev) =>
          prev && prev.filename === filename && prev.status === 'loading'
            ? {
                ...prev,
                progressPct: pct,
                text:
                  pct !== null
                    ? `Downloading ${filename} · ${pct}% (${loadedLabel})`
                    : `Downloading ${filename} (${loadedLabel})...`,
              }
            : prev
        );
      })
        .then((res) => {
          if (downloadSeqRef.current !== seq) return;
          void playPs5Sound('complete');
          setDownloadState({
            status: 'ready',
            filename,
            href,
            text: res.message,
            progressPct: 100,
            result: res,
          });
        })
        .catch((err: unknown) => {
          if (downloadSeqRef.current !== seq) return;
          const msg = err instanceof Error ? err.message : `Failed to download ${filename}`;
          void playPs5Sound('error');
          setDownloadState({
            status: 'error',
            filename,
            href,
            text: msg,
            progressPct: null,
          });
        });
    },
    []
  );

  const handleCopyDirectUrl = useCallback((href: string) => {
    const absUrl = new URL(href, window.location.origin).toString();
    const markCopied = () => {
      void playPs5Sound('select');
      setDownloadState((prev) => (prev ? { ...prev, copiedUrl: true } : prev));
    };
    const fallbackCopy = () => {
      try {
        const ta = document.createElement('textarea');
        ta.value = absUrl;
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
      void navigator.clipboard.writeText(absUrl).then(markCopied).catch(fallbackCopy);
    } else {
      fallbackCopy();
    }
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(DESKTOP_CFG_STORAGE_KEY, JSON.stringify(cfg));
    } catch {
      // Ignore storage quota errors
    }
  }, [cfg]);

  useEffect(() => {
    const unbindAudio = preloadPs5Audio();
    return () => {
      unbindAudio();
    };
  }, []);

  // Close settings modal on Escape and prevent background body scroll while open
  useEffect(() => {
    if (!webSettingsOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        void playPs5Sound('back');
        setWebSettingsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [webSettingsOpen]);

  const targetDims = useMemo(
    () => computeTargetDimensions(cfg.srcWidth, cfg.srcHeight, cfg.scaleMode),
    [cfg.srcWidth, cfg.srcHeight, cfg.scaleMode]
  );

  const pipelines = useMemo(() => buildPipelinePreview(cfg), [cfg]);
  const primaryActivePipeline = useMemo(
    () => pipelines.find((p) => p.available)?.name ?? 'CPU',
    [pipelines]
  );

  const parsedName = useMemo(() => parsePlexMediaName(deferredSampleName), [deferredSampleName]);

  const audioSummary = useMemo(() => {
    if (cfg.audioMode === 'Keep original') return 'AUDIO PASSTHROUGH';
    const upmix = cfg.upmixStereo ? ' · UPMIX 5.1' : '';
    return `${cfg.audioFormat.toUpperCase()} (${cfg.audioBitrate.toUpperCase()})${upmix}`;
  }, [cfg.audioMode, cfg.audioFormat, cfg.audioBitrate, cfg.upmixStereo]);

  const activeMeta = XMB_CATEGORIES.find((c) => c.id === activeTab) ?? XMB_CATEGORIES[0];

  return (
    <MotionConfig reducedMotion={manualPreset === 'low' ? 'always' : 'user'}>
      <div className="relative min-h-screen flex flex-col theme-text-primary overflow-x-clip">
        {/* Fast non-blocking split-wipe arrival curtain */}
        <LaunchCurtain />
        {/* Universal GPU-Accelerated Animated Ambient Background (Adapts to All 4 Themes & Perf Presets) */}
        <CrystalBackdrop />
        {/* Desktop liquid organic cursor spotlight (zero React re-renders) */}
        <LiquidCursorField />

        {/* Safe-Area Top Header Rail (Compact on Phones, Balanced on Tablets, Spacious on PC) */}
        <header className="sticky top-0 z-30 sony-brushed-rail safe-top-rail pb-2 sm:pb-2.5">
          <div className="max-w-6xl xl:max-w-7xl mx-auto safe-x min-h-[48px] sm:min-h-[52px] flex items-center justify-between gap-2 sm:gap-4 lg:gap-6">
            <a
              href="#top"
              className="font-display text-[13px] sm:text-sm font-bold tracking-[0.12em] sm:tracking-[0.14em] uppercase theme-text-primary whitespace-nowrap shrink-0"
            >
              IV300<span className="hidden sm:inline"> Converter</span>
            </a>

            <nav
              aria-label="Primary sections"
              className="hidden md:flex items-center gap-5 lg:gap-7 text-[11px] tracking-[0.11em] uppercase theme-text-secondary"
            >
              <a
                href="#xmb"
                className="nav-aero-link py-1 hover:theme-text-primary transition-colors duration-150 whitespace-nowrap shrink-0"
              >
                XMB
              </a>
              <a
                href="#plex"
                className="nav-aero-link py-1 hover:theme-text-primary transition-colors duration-150 whitespace-nowrap shrink-0"
              >
                Plex
              </a>
              <a
                href="#files"
                className="nav-aero-link py-1 hover:theme-text-primary transition-colors duration-150 whitespace-nowrap shrink-0"
              >
                Guide
              </a>
              {githubUrl ? (
                <a
                  href={githubUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="nav-aero-link inline-flex items-center gap-1.5 py-1 hover:theme-text-primary transition-colors duration-150 whitespace-nowrap shrink-0"
                >
                  <GithubMark className="w-3.5 h-3.5" />
                  GitHub
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    void playPs5Sound('select');
                    setGithubNotice(true);
                  }}
                  className="nav-aero-link inline-flex items-center gap-1.5 py-1 hover:theme-text-primary transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer uppercase tracking-[0.11em]"
                >
                  <GithubMark className="w-3.5 h-3.5" />
                  GitHub
                </button>
              )}
            </nav>

            <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setSfxEnabled(setPs5SfxEnabled(!sfxEnabled))}
                aria-pressed={sfxEnabled}
                aria-label={sfxEnabled ? 'Mute PS5 sound effects' : 'Enable PS5 sound effects'}
                className="sony-btn-secondary hidden sm:inline-flex items-center justify-center gap-1.5 px-2.5 xl:px-3 h-[40px] text-[10px] tracking-[0.1em] uppercase whitespace-nowrap shrink-0 cursor-pointer"
              >
                {sfxEnabled ? (
                  <Volume2 className="w-3.5 h-3.5 theme-accent-text" strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 theme-text-muted" strokeWidth={1.75} aria-hidden="true" />
                )}
                <span className="hidden xl:inline">{sfxEnabled ? 'PS5 SFX' : 'Muted'}</span>
              </button>

              <VersionDownloadDropdown
                label="Android v2.3"
                variant="primary"
                align="right"
                compact
                icon={<Smartphone className="w-3.5 h-3.5" strokeWidth={1.85} aria-hidden="true" />}
                groups={ANDROID_VERSION_GROUPS}
                onSelect={handleVerifiedDownload}
              />

              <div className="hidden xl:block">
                <VersionDownloadDropdown
                  label="Windows v2.3"
                  variant="secondary"
                  align="right"
                  compact
                  icon={<Monitor className="w-3.5 h-3.5 theme-accent-text" strokeWidth={1.75} aria-hidden="true" />}
                  groups={WINDOWS_VERSION_GROUPS}
                  onSelect={handleVerifiedDownload}
                />
              </div>

              {/* Unobstructed 44-48px Settings Trigger (Safe from OS Top Gesture Zone) */}
              <button
                type="button"
                data-testid="web-settings-btn"
                aria-label="Open Settings (Themes & Performance)"
                onClick={() => {
                  void playPs5Sound('select');
                  setWebSettingsOpen(true);
                }}
                className="sony-btn-secondary min-w-[44px] min-h-[44px] w-[44px] h-[44px] sm:min-w-[48px] sm:min-h-[48px] sm:w-[48px] sm:h-[48px] inline-flex items-center justify-center shrink-0 cursor-pointer"
              >
                <Settings className="w-5 h-5 theme-text-primary" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
          </div>
          <ScrollTelemetryRail />
        </header>

        <main
          id="top"
          className="relative z-10 flex-1 max-w-6xl xl:max-w-7xl w-full mx-auto safe-x pt-5 sm:pt-7 pb-12 sm:pb-16 space-y-8 sm:space-y-10 lg:space-y-12"
        >
          {/* Bold Kinetic Hero Intro with Flowing Telemetry Contours, Dual-Line Parallax Title & Magnetic CTAs */}
          <section className="relative flex flex-col md:flex-row md:items-end justify-between gap-6 pt-4 pb-4">
            <HeroContourLines />
            <div className="space-y-3">
              <KineticLineReveal delay={0.48}>
                <div className="text-[10px] font-mono tracking-[0.22em] uppercase theme-accent-text">
                  SONY HT-IV300 · UNIVERSAL ANDROID V2.3 &amp; WINDOWS CONVERTER
                </div>
              </KineticLineReveal>
              <KineticHeroTitle />
              <KineticLineReveal delay={0.78}>
                <p className="text-sm font-light theme-text-secondary max-w-2xl leading-relaxed">
                  Zero-lag media preparation for every Android 7.0–17 phone, tablet, foldable, and Chromebook (Snapdragon · Tensor · Exynos · MediaTek · Kirin · x86) and every laptop or PC (Windows x64/ARM64/x86 · macOS · Linux).
                </p>
              </KineticLineReveal>
            </div>

            <motion.div
              initial={manualPreset !== 'low' ? { opacity: 0, y: 24 } : false}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, delay: 0.72, ease: AERO_EASE }}
              className="flex flex-wrap items-center gap-3 shrink-0"
            >
              <MagneticWrap>
                <VersionDownloadDropdown
                  label="Download Android"
                  variant="primary"
                  align="left"
                  icon={<Smartphone className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />}
                  groups={ANDROID_VERSION_GROUPS}
                  onSelect={handleVerifiedDownload}
                />
              </MagneticWrap>
              <MagneticWrap strength={0.2}>
                <VersionDownloadDropdown
                  label="Download Windows"
                  variant="secondary"
                  align="right-sm"
                  icon={<Monitor className="w-4 h-4 theme-accent-text" strokeWidth={1.65} aria-hidden="true" />}
                  groups={WINDOWS_VERSION_GROUPS}
                  onSelect={handleVerifiedDownload}
                />
              </MagneticWrap>
            </motion.div>
          </section>

          {/* Scroll-Velocity-Reactive Spec Ticker */}
          <VelocityTicker />

          {downloadState && (
            <div
              role="status"
              className="sony-panel px-3.5 py-2.5 text-xs font-mono flex flex-wrap items-center justify-between gap-3"
              style={{
                borderColor: downloadState.status === 'error' ? '#FFB000' : 'var(--accent-color)',
              }}
            >
              <span
                className="theme-text-primary"
                style={downloadState.status === 'error' ? { color: 'var(--app-warning-text)' } : undefined}
              >
                {downloadState.text}
              </span>
              {downloadState.status === 'ready' && downloadState.result && (
                <a
                  href={downloadState.result.objectUrl}
                  download={downloadState.filename}
                  className="sony-btn-primary px-3 py-1 text-[10px] tracking-[0.1em] uppercase whitespace-nowrap shrink-0"
                >
                  Tap to Save ({downloadState.result.sizeLabel})
                </a>
              )}
            </div>
          )}

          {/* Preview Mode Switcher: Exact 1:1 Android APK Preview vs Desktop Workbench */}
          <section id="xmb" className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b theme-border pb-3">
              <div>
                <div className="text-[11px] tracking-[0.14em] uppercase theme-text-primary font-medium">
                  {previewMode === 'android'
                    ? 'Exact 1:1 Android APK Live Preview (All Android Phones & Tablets)'
                    : 'Universal Desktop XMB Workbench Preview'}
                </div>
                <p className="text-xs theme-text-secondary mt-0.5">
                  {previewMode === 'android'
                    ? 'Mirrors your installed APK screen-for-screen: safe-area 48×48dp Settings gear, live Sony / Apple Liquid Glass / Dark / Light themes, zero-jitter VFD, and macOS Dock XMB glide.'
                    : 'Interactive Sony HT-IV300 FFmpeg pipeline preview and NVENC/x264 fallback inspector.'}
                </p>
              </div>
              <div
                className="relative inline-grid grid-cols-2 border theme-border rounded-[6px] p-0.5 shrink-0"
                style={{ backgroundColor: 'var(--app-surface)' }}
              >
                <button
                  type="button"
                  onClick={() => {
                    void playPs5Sound('nav');
                    setPreviewMode('android');
                  }}
                  className="relative px-3 py-1.5 text-[10px] tracking-[0.1em] uppercase cursor-pointer rounded-[4px] transition-colors whitespace-nowrap"
                  style={{
                    color: previewMode === 'android' ? 'var(--app-text-primary)' : 'var(--app-text-secondary)',
                  }}
                >
                  {previewMode === 'android' && (
                    <motion.span
                      layoutId="preview-mode-active"
                      transition={AERO_SPRING}
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 rounded-[4px]"
                      style={{
                        backgroundColor: 'rgba(var(--accent-rgb), 0.18)',
                        boxShadow: 'inset 0 0 0 1px var(--accent-color)',
                      }}
                    />
                  )}
                  <span className="relative z-10">Android APK (1:1)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void playPs5Sound('nav');
                    setPreviewMode('desktop');
                  }}
                  className="relative px-3 py-1.5 text-[10px] tracking-[0.1em] uppercase cursor-pointer rounded-[4px] transition-colors whitespace-nowrap"
                  style={{
                    color: previewMode === 'desktop' ? 'var(--app-text-primary)' : 'var(--app-text-secondary)',
                  }}
                >
                  {previewMode === 'desktop' && (
                    <motion.span
                      layoutId="preview-mode-active"
                      transition={AERO_SPRING}
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 rounded-[4px]"
                      style={{
                        backgroundColor: 'rgba(var(--accent-rgb), 0.18)',
                        boxShadow: 'inset 0 0 0 1px var(--accent-color)',
                      }}
                    />
                  )}
                  <span className="relative z-10">Desktop XMB</span>
                </button>
              </div>
            </div>

            <AnimatePresence mode="wait">
            {previewMode === 'android' ? (
              <motion.div
                key="mode-android"
                initial={{ opacity: 0, y: 18, scale: 0.99 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -12, scale: 0.99 }}
                transition={{ duration: 0.36, ease: AERO_EASE }}
                className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start"
              >
                <div className="lg:col-span-6 flex justify-center">
                  <TelemetryStage3D maxTilt={4}>
                    <AndroidApkPreview sfxEnabled={sfxEnabled} onSfxGlobalSync={setSfxEnabled} />
                  </TelemetryStage3D>
                </div>
                <AeroClipReveal delay={0.08} className="lg:col-span-6 space-y-5">
                  <div className="sony-panel aero-panel-hover p-5 space-y-4">
                    <div className="border-b theme-border pb-3">
                      <div className="text-[10px] tracking-[0.16em] uppercase theme-text-secondary">
                        ANDROID 7.0–17 UNIVERSAL · V2.3 SOURCE · V2.2 PREBUILT APK · {theme.toUpperCase()} THEME
                      </div>
                      <h2 className="text-lg font-light theme-text-primary mt-1">
                        What You See Left Is Your Exact Installed APK
                      </h2>
                    </div>
                    <ul className="space-y-2.5 text-xs theme-text-secondary leading-relaxed">
                      <li>
                        <span className="theme-text-primary font-medium">Safe-Area 48×48dp Settings &amp; Smooth VFD:</span>{' '}
                        Full <span className="font-mono theme-text-primary">WindowInsets</span> top clearance prevents pulling down the notification shade when tapping Settings, and the VFD uses monotonic damped progress with zero phase-wrap flicker while converting.
                      </li>
                      <li>
                        <span className="theme-text-primary font-medium">4 Custom Themes (Sony Default + Exclusive Apple Liquid Glass):</span>{' '}
                        Switch between solid <span className="theme-text-primary">Sony</span> (XMB wave), translucent <span className="theme-text-primary">Apple Liquid Glass</span> (10%–95% Glass Opacity slider + specular rim + Aurora), solid <span className="theme-text-primary">Dark / Pure OLED Black</span>, and crisp <span className="theme-text-primary">Light</span> daylight mode.
                      </li>
                      <li>
                        <span className="theme-text-primary font-medium">Universal All-Device Hardware Engine:</span>{' '}
                        Auto-detects Qualcomm Snapdragon, Google Tensor, Samsung Exynos, MediaTek, Kirin &amp; x86 hardware encoders with safe API 24+ fallback, multi-window tablet/foldable resizing, and automatic &lt;20 FPS frame-drop watchdog.
                      </li>
                      <li>
                        <span className="theme-text-primary font-medium">Direct In-Place Update (v2.2 → v2.3):</span>{' '}
                        Keeps the same <span className="font-mono theme-text-primary">com.iv300.converter</span> package ID, identical saved-settings storage, and bumps <span className="font-mono theme-text-primary">versionCode 4 → 5</span>. When signed with the v2.2 keystore, one APK both updates existing v2.2 users in-place and fresh-installs for new users.
                      </li>
                    </ul>
                    <div className="pt-2 border-t theme-border flex flex-wrap items-center gap-3">
                      <span className="sony-btn-primary-wrap">
                        <a
                          href="/downloads/IV300-Android-v2.3.zip"
                          download="IV300-Android-v2.3.zip"
                          onClick={(e) =>
                            handleVerifiedDownload(
                              e,
                              '/downloads/IV300-Android-v2.3.zip',
                              'IV300-Android-v2.3.zip'
                            )
                          }
                          className="sony-btn-primary inline-flex items-center gap-2 px-4 py-2 text-[11px] tracking-[0.11em] uppercase whitespace-nowrap"
                        >
                          <Download className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                          Download v2.3 Source (329 KB)
                        </a>
                      </span>
                      <a
                        href="/downloads/IV300-Converter-v2.2-universal.apk"
                        download="IV300-Converter-v2.2-universal.apk"
                        onClick={(e) =>
                          handleVerifiedDownload(
                            e,
                            '/downloads/IV300-Converter-v2.2-universal.apk',
                            'IV300-Converter-v2.2-universal.apk'
                          )
                        }
                        className="sony-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-[10px] tracking-[0.1em] uppercase whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        Prebuilt v2.2 APK (2.8 MB)
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          void playPs5Sound('select');
                          setWebSettingsOpen(true);
                        }}
                        className="sony-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-[10px] tracking-[0.1em] uppercase whitespace-nowrap cursor-pointer"
                      >
                        <Settings className="w-3.5 h-3.5" aria-hidden="true" />
                        Themes &amp; Performance
                      </button>
                    </div>
                  </div>
                </AeroClipReveal>
              </motion.div>
            ) : (
              <motion.div
                key="mode-desktop"
                initial={{ opacity: 0, y: 18, scale: 0.99 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -12, scale: 0.99 }}
                transition={{ duration: 0.36, ease: AERO_EASE }}
                className="space-y-6"
              >
                {/* Open Horizontal XMB Category Bar */}
                <div className="relative py-2">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 h-[1px]"
                    style={{
                      background:
                        'linear-gradient(90deg, transparent, var(--app-border), transparent)',
                    }}
                  />
                  <div
                    role="tablist"
                    aria-label="PS3 XMB categories"
                    className="relative z-10 grid grid-cols-4 max-w-2xl mx-auto gap-2 sm:gap-6"
                  >
                    {XMB_CATEGORIES.map(({ id, label, Icon }) => {
                      const active = activeTab === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => {
                            if (activeTab !== id) {
                              void playPs5Sound('nav');
                              setActiveTab(id);
                            }
                          }}
                          className={`group relative flex flex-col items-center justify-center gap-2 py-2 transition-colors duration-200 cursor-pointer ${
                            active ? 'theme-text-primary' : 'theme-text-secondary'
                          }`}
                        >
                          <motion.span
                            animate={{ scale: active ? 1.12 : 0.96 }}
                            transition={{ type: 'spring', stiffness: 300, damping: 24 }}
                            className="relative inline-flex items-center justify-center w-14 h-14 sm:w-16 sm:h-16 rounded-full"
                          >
                            {active && (
                              <motion.span
                                layoutId="xmb-focus-aura"
                                transition={{ type: 'spring', stiffness: 310, damping: 28 }}
                                aria-hidden="true"
                                className="absolute inset-0 rounded-full border"
                                style={{
                                  backgroundColor: 'rgba(var(--accent-rgb), 0.14)',
                                  borderColor: 'var(--accent-color)',
                                }}
                              />
                            )}
                            <Icon className="relative z-10 w-8 h-8 sm:w-9 sm:h-9" />
                          </motion.span>
                          <span
                            className={`text-[11px] tracking-[0.14em] uppercase whitespace-nowrap shrink-0 ${
                              active ? 'theme-text-primary font-semibold' : 'font-light'
                            }`}
                          >
                            {label}
                          </span>
                          <div className="relative h-[2px] w-12">
                            {active && (
                              <motion.span
                                layoutId="xmb-active-filament"
                                transition={{ type: 'spring', stiffness: 320, damping: 28 }}
                                aria-hidden="true"
                                className="absolute inset-0"
                                style={{ backgroundColor: 'var(--accent-color)' }}
                              />
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Two-Column XMB Option Column + VFD / Pipeline Chain */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  <div className="lg:col-span-5 sony-panel p-5 space-y-5 overflow-hidden">
                    <div className="flex items-center justify-between gap-3 border-b theme-border pb-3">
                      <div>
                        <div className="text-xs tracking-[0.12em] uppercase theme-text-primary font-medium">
                          {activeMeta.label} Settings
                        </div>
                        <div className="text-[11px] theme-text-secondary mt-0.5">
                          {activeMeta.subtitle}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          void playPs5Sound('back');
                          setCfg(DEFAULT_CONFIG);
                        }}
                        className="sony-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[10px] tracking-[0.1em] uppercase whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" />
                        Reset
                      </button>
                    </div>

                    <AnimatePresence mode="wait">
                      {activeTab === 'Video' && (
                        <motion.div
                          key="tab-Video"
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6 }}
                          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                          className="space-y-4"
                        >
                          <Segmented
                            label="Encoder"
                            options={['NVIDIA NVENC', 'CPU x264'] as const}
                            value={cfg.encoder}
                            onChange={(encoder) => setCfg((c) => ({ ...c, encoder }))}
                          />
                          <Segmented
                            label="Preset (NVENC p2/p4/p6 · x264 veryfast/medium/slow)"
                            options={['Fast', 'Balanced', 'Best'] as const}
                            value={cfg.preset}
                            onChange={(preset) => setCfg((c) => ({ ...c, preset }))}
                          />
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-[11px] tracking-[0.06em]">
                              <span id="quality-slider-label" className="flex items-center gap-2 theme-text-secondary">
                                <XmbOptionSatelliteIcon className="w-4 h-4 theme-accent-text shrink-0" />
                                Constant Quality (CQ / CRF)
                              </span>
                              <span className="font-mono text-xs theme-text-primary tabular-nums">
                                {cfg.quality}
                              </span>
                            </div>
                            <SmoothQualitySlider
                              min={14}
                              max={30}
                              value={cfg.quality}
                              ariaLabel="Constant Quality (CQ / CRF)"
                              onChange={(quality) => {
                                if (quality !== cfg.quality) {
                                  void playPs5Sound('nav');
                                }
                                setCfg((c) => ({ ...c, quality }));
                              }}
                            />
                          </div>
                          <Segmented
                            label="1080p Scaling (Lanczos, no padding)"
                            options={['Max 1080p', 'Always 1080p'] as const}
                            value={cfg.scaleMode}
                            onChange={(scaleMode) => setCfg((c) => ({ ...c, scaleMode }))}
                          />
                          <div className="pt-3 border-t theme-border space-y-2.5">
                            <label className="flex items-center gap-2.5 text-xs theme-text-primary cursor-pointer">
                              <input
                                type="checkbox"
                                checked={cfg.srcHdr}
                                onChange={(e) => {
                                  void playPs5Sound('select');
                                  setCfg((c) => ({ ...c, srcHdr: e.target.checked }));
                                }}
                                className="accent-[var(--accent-color)]"
                              />
                              Sample source is 4K 10-bit HDR (3840×1600)
                            </label>
                            <label className="flex items-center gap-2.5 text-xs theme-text-primary cursor-pointer">
                              <input
                                type="checkbox"
                                checked={cfg.tonemapHdr}
                                onChange={(e) => {
                                  void playPs5Sound('select');
                                  setCfg((c) => ({ ...c, tonemapHdr: e.target.checked }));
                                }}
                                className="accent-[var(--accent-color)]"
                              />
                              Tone-map HDR to SDR (zscale + hable)
                            </label>
                          </div>
                        </motion.div>
                      )}

                      {activeTab === 'Audio' && (
                        <motion.div
                          key="tab-Audio"
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6 }}
                          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                          className="space-y-4"
                        >
                          <Segmented
                            label="Track Mode"
                            options={['Keep original', 'Convert', 'Convert and keep the original'] as const}
                            value={cfg.audioMode}
                            onChange={(audioMode) => setCfg((c) => ({ ...c, audioMode }))}
                          />
                          <Segmented
                            label="Target Codec"
                            options={['Dolby Digital', 'Dolby Digital Plus', 'DTS'] as const}
                            value={cfg.audioFormat}
                            onChange={(audioFormat) => setCfg((c) => ({ ...c, audioFormat }))}
                          />
                          <Segmented
                            label="Target Bitrate"
                            options={['Standard', 'Maximum'] as const}
                            value={cfg.audioBitrate}
                            onChange={(audioBitrate) => setCfg((c) => ({ ...c, audioBitrate }))}
                          />
                          <label className="flex items-center gap-2.5 text-xs theme-text-primary cursor-pointer pt-3 border-t theme-border">
                            <input
                              type="checkbox"
                              checked={cfg.upmixStereo}
                              onChange={(e) => {
                                void playPs5Sound('select');
                                setCfg((c) => ({ ...c, upmixStereo: e.target.checked }));
                              }}
                              className="accent-[var(--accent-color)]"
                            />
                            Upmix stereo tracks to 5.1 surround (aresample + surround)
                          </label>
                        </motion.div>
                      )}

                      {activeTab === 'Subtitles' && (
                        <motion.div
                          key="tab-Subtitles"
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6 }}
                          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                          className="space-y-4"
                        >
                          <Segmented
                            label="Subtitle Mode"
                            options={['Keep + Add external', 'Burn in'] as const}
                            value={cfg.subtitleMode}
                            onChange={(subtitleMode) => setCfg((c) => ({ ...c, subtitleMode }))}
                          />
                          <p className="text-xs theme-text-secondary leading-relaxed border-t theme-border pt-3">
                            In <span className="theme-text-primary font-medium">Keep + Add external</span> mode, embedded subtitles copy untouched (<code className="theme-text-primary">mov_text</code> converts to <code className="theme-text-primary">srt</code>) and matching <code className="theme-text-primary">.srt/.ass/.vtt</code> files auto-tag (<code className="theme-text-primary">.en → eng</code>, <code className="theme-text-primary">.hi → hin</code>) with UTF-16/CP1252 normalization.
                          </p>
                        </motion.div>
                      )}

                      {activeTab === 'Output' && (
                        <motion.div
                          key="tab-Output"
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6 }}
                          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                          className="space-y-4"
                        >
                          <label className="flex items-center gap-2.5 text-xs theme-text-primary cursor-pointer">
                            <input
                              type="checkbox"
                              checked={cfg.plexLayout}
                              onChange={(e) => {
                                void playPs5Sound('select');
                                setCfg((c) => ({ ...c, plexLayout: e.target.checked }));
                              }}
                              className="accent-[var(--accent-color)]"
                            />
                            Organize into Plex-style folders (IV300 Library)
                          </label>
                          <div
                            className="border theme-border p-3 text-xs space-y-2.5 rounded-[6px]"
                            style={{ backgroundColor: 'var(--app-surface-raised)' }}
                          >
                            <div className="text-[10px] tracking-[0.11em] uppercase theme-text-secondary">
                              Sample Source Geometry
                            </div>
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  void playPs5Sound('select');
                                  setCfg((c) => ({ ...c, srcWidth: 3840, srcHeight: 1600, srcFps: 23.976 }));
                                }}
                                className="sony-btn-secondary px-2.5 py-1.5 text-[10px] tracking-[0.09em] uppercase cursor-pointer"
                              >
                                4K 2.40:1 (24p)
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  void playPs5Sound('select');
                                  setCfg((c) => ({ ...c, srcWidth: 1280, srcHeight: 720, srcFps: 59.94 }));
                                }}
                                className="sony-btn-secondary px-2.5 py-1.5 text-[10px] tracking-[0.09em] uppercase cursor-pointer"
                              >
                                720p (60p · L4.2)
                              </button>
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>

                  {/* Right: Front-Panel VFD Display + Ordered Pipeline Fallback Chain */}
                  <div className="lg:col-span-7 space-y-5">
                    <VfdPanel
                      pipeline={primaryActivePipeline}
                      isSimulating={simulating}
                      onToggleSim={() => {
                        void playPs5Sound(simulating ? 'back' : 'start');
                        setSimulating((s) => !s);
                      }}
                      targetResolution={`${targetDims.width}×${targetDims.height} @ ${cfg.srcFps > 30 ? 'L4.2' : 'L4.1'}`}
                      audioSummary={audioSummary}
                    />

                    <div className="sony-panel p-4 sm:p-5 space-y-3">
                      <div className="flex items-center justify-between border-b theme-border pb-3">
                        <div className="flex items-center gap-2 text-[11px] tracking-[0.12em] uppercase theme-text-primary font-medium">
                          <Terminal className="w-4 h-4 theme-accent-text" strokeWidth={1.5} aria-hidden="true" />
                          Ordered Pipeline Fallback Chain
                        </div>
                        <span className="font-mono text-[11px] tracking-[0.08em] uppercase theme-text-secondary tabular-nums">
                          TARGET {targetDims.width}×{targetDims.height}
                        </span>
                      </div>

                      <div className="space-y-2.5">
                        {pipelines.map((p, idx) => {
                          const isPrimary = p.available && p.name === primaryActivePipeline;
                          return (
                            <div
                              key={p.name}
                              className="p-3 space-y-2 rounded-[6px] border transition-colors duration-200"
                              style={{
                                borderColor: isPrimary ? 'var(--accent-color)' : 'var(--app-border)',
                                backgroundColor: isPrimary
                                  ? 'rgba(var(--accent-rgb), 0.10)'
                                  : 'var(--app-surface-raised)',
                              }}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono text-[11px] theme-text-muted tabular-nums">
                                    0{idx + 1}
                                  </span>
                                  <span
                                    className={`font-mono text-xs tracking-[0.06em] uppercase ${
                                      isPrimary
                                        ? 'theme-text-primary font-semibold'
                                        : p.available
                                        ? 'theme-text-primary'
                                        : 'theme-text-muted line-through'
                                    }`}
                                  >
                                    {p.name}
                                  </span>
                                </div>
                                <span
                                  className={`inline-flex items-center gap-1.5 text-[10px] tracking-[0.11em] uppercase ${
                                    isPrimary ? 'theme-accent-text font-semibold' : 'theme-text-secondary'
                                  }`}
                                >
                                  {isPrimary && <Check className="w-3 h-3" strokeWidth={2.2} aria-hidden="true" />}
                                  {p.available
                                    ? isPrimary
                                      ? 'Primary Attempt'
                                      : 'Automatic Fallback'
                                    : p.reason}
                                </span>
                              </div>
                              <pre
                                className="whitespace-pre-wrap break-all rounded-[4px] border theme-border p-2.5 text-[11px] leading-relaxed theme-text-secondary font-mono"
                                style={{ backgroundColor: 'var(--app-surface)' }}
                              >
                                {p.command}
                              </pre>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
            </AnimatePresence>
          </section>

          <ScrollScrubBand />

          {/* Plex Filename Parser */}
          <AeroClipReveal>
          <section id="plex" className="sony-panel aero-panel-hover p-4 sm:p-6 space-y-4">
            <div className="border-b theme-border pb-3">
              <h2 className="text-xs tracking-[0.14em] uppercase theme-text-primary font-medium">
                Plex Filename Parser
              </h2>
              <p className="text-xs theme-text-secondary mt-1">
                Extracts the last release year before the first junk token (1080p, BluRay, x265, DDP5.1, group tags) while preserving title years such as 2001 or 2049.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-7">
                <label
                  htmlFor="plex-input"
                  className="block text-[10px] tracking-[0.11em] uppercase theme-text-secondary mb-1.5"
                >
                  Source Movie or Episode Filename
                </label>
                <input
                  id="plex-input"
                  type="text"
                  value={sampleName}
                  placeholder="e.g. Movie.2024.2160p.BluRay.x265.mkv"
                  onChange={(e) => {
                    setSampleName(e.target.value);
                    setPlexCopied(false);
                  }}
                  className="w-full rounded-[6px] border theme-border px-3 py-2 text-xs sm:text-sm font-mono theme-text-primary focus:outline-none"
                  style={{ backgroundColor: 'var(--app-surface-raised)' }}
                />
                {!sampleName.trim() && (
                  <p role="status" className="text-[11px] font-mono text-[#D97706] dark:text-[#FFB000] mt-1">
                    Enter a movie or episode filename above (falling back to Untitled.mkv).
                  </p>
                )}
              </div>
              <div className="lg:col-span-5">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-[10px] tracking-[0.11em] uppercase theme-text-secondary">
                    Resolved Output Path
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const text = parsedName.relativePath;
                      const markCopied = () => {
                        void playPs5Sound('select');
                        setPlexCopied(true);
                        window.setTimeout(() => setPlexCopied(false), 1800);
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
                    }}
                    className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.06em] theme-accent-text cursor-pointer"
                  >
                    {plexCopied ? <Check className="w-3 h-3" aria-hidden="true" /> : <Copy className="w-3 h-3" aria-hidden="true" />}
                    {plexCopied ? 'Copied' : 'Copy Path'}
                  </button>
                </div>
                <div
                  data-testid="plex-output"
                  className="flex items-center gap-2 rounded-[6px] border px-3 py-2 text-xs font-mono theme-text-primary"
                  style={{
                    borderColor: 'var(--accent-color)',
                    backgroundColor: 'var(--app-surface-raised)',
                  }}
                >
                  <XmbFolderIcon className="w-4 h-4 shrink-0 theme-accent-text" />
                  <span className="break-all">{parsedName.relativePath}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              {SAMPLE_FILENAMES.map((fn) => {
                const selected = sampleName === fn;
                return (
                  <button
                    key={fn}
                    type="button"
                    onClick={() => {
                      void playPs5Sound('select');
                      setSampleName(fn);
                    }}
                    className="px-2.5 py-1 text-[11px] font-mono rounded-[6px] border transition-colors duration-150 cursor-pointer"
                    style={{
                      borderColor: selected ? 'var(--accent-color)' : 'var(--app-border)',
                      backgroundColor: selected ? 'rgba(var(--accent-rgb), 0.14)' : 'var(--app-surface-raised)',
                      color: selected ? 'var(--app-text-primary)' : 'var(--app-text-secondary)',
                    }}
                  >
                    {fn.split('.').slice(0, 3).join('.')}
                  </button>
                );
              })}
            </div>
          </section>
          </AeroClipReveal>

          <ContourTrackDivider variant="b" />

          {/* Device Installation Guide with Live Previews */}
          <AeroClipReveal>
            <InstallationGuide onDownload={handleVerifiedDownload} githubUrl={githubUrl} />
          </AeroClipReveal>
        </main>

        {/* Footer */}
        <footer className="relative z-10 border-t theme-border sony-brushed-rail pb-[env(safe-area-inset-bottom,0px)]">
          <div className="max-w-6xl xl:max-w-7xl mx-auto safe-x py-4 flex flex-wrap items-center justify-between gap-4 text-[10px] tracking-[0.12em] uppercase theme-text-secondary">
            <span>SONY HT-IV300 · H.264 HIGH@L4.1 · 1080P</span>
            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => {
                  void playPs5Sound('select');
                  setLegalModal({ open: true, tab: 'license' });
                }}
                className="hover:theme-text-primary cursor-pointer uppercase tracking-[0.12em]"
              >
                License
              </button>
              <button
                type="button"
                onClick={() => {
                  void playPs5Sound('select');
                  setLegalModal({ open: true, tab: 'terms' });
                }}
                className="hover:theme-text-primary cursor-pointer uppercase tracking-[0.12em]"
              >
                Terms
              </button>
              <button
                type="button"
                onClick={() => {
                  void playPs5Sound('select');
                  setLegalModal({ open: true, tab: 'privacy' });
                }}
                className="hover:theme-text-primary cursor-pointer uppercase tracking-[0.12em]"
              >
                Privacy
              </button>
              <a
                href="/downloads/SHA256SUMS.txt"
                download="SHA256SUMS.txt"
                className="hover:theme-text-primary uppercase tracking-[0.12em]"
              >
                SHA-256
              </a>
              {githubUrl ? (
                <a
                  href={githubUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 hover:theme-text-primary uppercase tracking-[0.12em]"
                >
                  <GithubMark className="w-3.5 h-3.5" />
                  GitHub
                  <ExternalLink className="w-2.5 h-2.5 opacity-70" aria-hidden="true" />
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    void playPs5Sound('select');
                    setGithubNotice(true);
                  }}
                  className="inline-flex items-center gap-1.5 hover:theme-text-primary cursor-pointer uppercase tracking-[0.12em]"
                >
                  <GithubMark className="w-3.5 h-3.5" />
                  GitHub
                </button>
              )}
            </div>
          </div>
          {githubNotice && !githubUrl && (
            <div className="max-w-6xl xl:max-w-7xl mx-auto safe-x pb-4">
              <div
                className="rounded-[8px] border theme-border px-3.5 py-2.5 flex items-center justify-between gap-3 text-[11px] theme-text-secondary"
                style={{ backgroundColor: 'var(--app-surface-raised)' }}
              >
                <span>
                  GitHub link auto-activates on GitHub Pages (<code className="theme-text-primary">*.github.io/repo</code>), or set <code className="theme-text-primary">VITE_GITHUB_URL</code> to your repository URL.
                </span>
                <button
                  type="button"
                  aria-label="Dismiss GitHub link notice"
                  onClick={() => setGithubNotice(false)}
                  className="p-1 hover:theme-text-primary cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </footer>

        {/* Web Settings Modal (Themes + Per-Theme Customizer + Hardware CPU/GPU Performance Presets + PS5 SFX) */}
        <AnimatePresence>
          {webSettingsOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={() => {
                void playPs5Sound('back');
                setWebSettingsOpen(false);
              }}
              className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4"
            >
              <motion.div
                role="dialog"
                aria-modal="true"
                aria-label="Appearance and Performance Settings"
                data-testid="web-settings-modal"
                initial={{ opacity: 0, scale: 0.95, y: 16 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 10 }}
                transition={{ duration: 0.18 }}
                onClick={(e) => e.stopPropagation()}
                className="sony-panel w-full max-w-xl max-h-[88vh] overflow-y-auto p-5 space-y-4"
              >
                <div className="flex items-center justify-between gap-3 border-b theme-border pb-3">
                  <div>
                    <h2 className="text-sm font-semibold tracking-[0.1em] uppercase theme-text-primary">
                      Settings · Themes &amp; Performance
                    </h2>
                    <p className="text-[11px] theme-text-secondary mt-0.5">
                      Customize visual surface style, live shaders, and CPU/GPU stability presets
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Close settings modal"
                    onClick={() => {
                      void playPs5Sound('back');
                      setWebSettingsOpen(false);
                    }}
                    className="sony-btn-secondary w-10 h-10 inline-flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4 theme-text-primary" aria-hidden="true" />
                  </button>
                </div>

                <ThemePerformanceSettings />

                {/* Audio Feedback Quick Toggle */}
                <div
                  className="rounded-[10px] border theme-border p-3 flex items-center justify-between gap-3"
                  style={{ backgroundColor: 'var(--app-surface)' }}
                >
                  <label className="flex items-center gap-2.5 text-xs theme-text-primary cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sfxEnabled}
                      onChange={(e) => setSfxEnabled(setPs5SfxEnabled(e.target.checked))}
                      className="w-4 h-4 accent-[var(--accent-color)] cursor-pointer"
                    />
                    PS5 Console UI Sound Effects
                  </label>
                  <button
                    type="button"
                    disabled={!sfxEnabled}
                    title={sfxEnabled ? 'Play PS5 startup chime' : 'Enable PS5 sound effects first'}
                    onClick={() => {
                      if (sfxEnabled) void playPs5Sound('startup');
                    }}
                    className={`sony-btn-secondary px-2.5 py-1 text-[10px] font-mono uppercase ${
                      sfxEnabled ? 'cursor-pointer' : 'opacity-45 cursor-not-allowed'
                    }`}
                  >
                    Test SFX
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      void playPs5Sound('select');
                      setWebSettingsOpen(false);
                      setLegalModal({ open: true, tab: 'license' });
                    }}
                    className="sony-btn-secondary px-3 py-2 text-[10px] uppercase tracking-[0.1em] cursor-pointer"
                  >
                    License &amp; Terms
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void playPs5Sound('back');
                      setWebSettingsOpen(false);
                    }}
                    className="sony-btn-primary px-5 py-2 text-[11px] uppercase tracking-[0.1em] cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Non-Intrusive Frame-Drop Watchdog Toast */}
        <AnimatePresence>
          {watchdogToast && (
            <motion.div
              role="status"
              aria-live="polite"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              className={`fixed left-4 right-4 sm:right-auto z-50 max-w-md sony-panel p-3.5 flex items-start gap-3 ${
                downloadState ? 'bottom-44 sm:bottom-4' : 'bottom-4'
              }`}
              style={{ borderColor: '#FFB000' }}
            >
              <AlertTriangle
                className="w-4 h-4 shrink-0 mt-0.5"
                style={{ color: 'var(--app-warning-text)' }}
                aria-hidden="true"
              />
              <div className="text-xs theme-text-primary leading-snug flex-1">{watchdogToast}</div>
              <button
                type="button"
                aria-label="Dismiss performance notice"
                onClick={dismissWatchdogToast}
                className="theme-text-muted hover:theme-text-primary p-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Always-Visible Fixed Download Dock */}
        {downloadState && (
          <div
            aria-live="polite"
            className="fixed bottom-[max(0.75rem,env(safe-area-inset-bottom,0px))] inset-x-3 sm:inset-x-auto sm:right-5 sm:max-w-lg z-50 sony-panel p-3.5 space-y-2.5"
            style={{ borderColor: 'var(--accent-color)' }}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-0.5">
                <div className="text-[10px] tracking-[0.14em] uppercase theme-text-secondary">
                  {downloadState.status === 'loading'
                    ? 'Downloading & Verifying Archive'
                    : downloadState.status === 'ready'
                    ? 'Binary Verified · Ready to Save'
                    : 'Download Blocked by Preview Context'}
                </div>
                <div
                  className="text-xs font-mono break-words theme-text-primary"
                  style={downloadState.status === 'error' ? { color: 'var(--app-warning-text)' } : undefined}
                >
                  {downloadState.text}
                </div>
              </div>
              <button
                type="button"
                aria-label="Close download bar"
                onClick={() => {
                  void playPs5Sound('back');
                  setDownloadState(null);
                }}
                className="p-1 theme-text-secondary hover:theme-text-primary cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {downloadState.status === 'loading' && (
              <div
                className="h-1 w-full overflow-hidden rounded-full"
                style={{ backgroundColor: 'var(--app-border)' }}
              >
                <div
                  className="h-full transition-transform duration-150 origin-left"
                  style={{
                    backgroundColor: 'var(--accent-color)',
                    transform: `scaleX(${((downloadState.progressPct ?? 35) / 100).toFixed(3)})`,
                  }}
                />
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {downloadState.status === 'ready' && downloadState.result && (
                <span className="sony-btn-primary-wrap">
                  <a
                    href={downloadState.result.objectUrl}
                    download={downloadState.filename}
                    onClick={() => void playPs5Sound('select')}
                    className="sony-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] tracking-[0.1em] uppercase whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    Save {downloadState.filename} ({downloadState.result.sizeLabel})
                  </a>
                </span>
              )}
              <a
                href={downloadState.href}
                download={downloadState.filename}
                className="sony-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[10px] tracking-[0.09em] uppercase whitespace-nowrap"
              >
                Direct Link
              </a>
              <button
                type="button"
                onClick={() => handleCopyDirectUrl(downloadState.href)}
                className="sony-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[10px] tracking-[0.09em] uppercase whitespace-nowrap cursor-pointer"
              >
                <Copy className="w-3 h-3" aria-hidden="true" />
                {downloadState.copiedUrl ? 'URL Copied' : 'Copy File URL'}
              </button>
            </div>
            {downloadState.status === 'ready' && (
              <p className="text-[11px] theme-text-secondary leading-snug">
                If your phone did not auto-start saving, tap <span className="theme-text-primary font-medium">Save {downloadState.filename}</span> above.
              </p>
            )}
          </div>
        )}
        <LegalModal
          open={legalModal.open}
          initialTab={legalModal.tab}
          onClose={() => setLegalModal((prev) => ({ ...prev, open: false }))}
        />
      </div>
    </MotionConfig>
  );
}
