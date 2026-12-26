import { lazy, memo, type MouseEvent, Suspense, useCallback, useDeferredValue, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowDown,
  Check,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  Film,
  FolderOpen,
  ListVideo,
  Monitor,
  Music2,
  Play,
  RotateCcw,
  Settings,
  Smartphone,
  Square,
  Subtitles,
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
import { SmoothQualitySlider } from './components/SmoothQualitySlider';
import { VfdPanel } from './components/VfdPanel';
import type { LegalTab } from './components/LegalModal';

const AndroidApkPreview = lazy(() =>
  import('./components/AndroidApkPreview').then((m) => ({ default: m.AndroidApkPreview }))
);
const ThemePerformanceSettings = lazy(() =>
  import('./components/ThemePerformanceSettings').then((m) => ({ default: m.ThemePerformanceSettings }))
);
const LegalModal = lazy(() =>
  import('./components/LegalModal').then((m) => ({ default: m.LegalModal }))
);
const InstallationGuide = lazy(() =>
  import('./components/InstallationGuide').then((m) => ({ default: m.InstallationGuide }))
);
import heroStageImg from './assets/images/iv300_hero_stage_1797662173343.jpg';
import cinemaFrameImg from './assets/images/iv300_cinema_frame_1797662174169.jpg';
import {
  AERO_EASE,
  AERO_SPRING,
  AeroClipReveal,
  AppleParallaxFrame,
  ContourTrackDivider,
  KineticHeroTitle,
  KineticLineReveal,
  LaunchCurtain,
  MagneticWrap,
  ScrollScrubBand,
  ScrollTelemetryRail,
  SectionHeaderEditorial,
  TelemetryStage3D,
  VelocityTicker,
} from './components/KineticMotion';
import {
  XmbFolderIcon,
  XmbOptionSatelliteIcon,
} from './components/XmbIcons';

const SAMPLE_FILENAMES = [
  'Inception.2010.2160p.UHD.BluRay.x265.10bit.HDR.DDP5.1-GROUP.mkv',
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

const ACTIONS_RELEASES_URL =
  'https://github.com/ItachiCanCode/IV300-converter-/actions';
const RELEASES_V25_DOWNLOAD_BASE =
  'https://github.com/ItachiCanCode/IV300-converter-/releases/download/v2.5.0';

const ANDROID_VERSION_GROUPS: readonly DownloadVersionGroup[] = [
  {
    heading: 'Instant Verified Download (Ready Now)',
    items: [
      {
        name: 'IV300-Android-v2.5.0.zip',
        label: 'Android v2.5.0 Source ZIP',
        href: './downloads/IV300-Android-v2.5.0.zip',
        meta: '547 KB · Direct SHA-256 verified download · Android Studio',
        badge: 'DIRECT',
      },
    ],
  },
  {
    heading: 'Android v2.5.0 Compiled Binaries',
    items: [
      {
        name: 'IV300-Converter-v2.5.0-universal.apk',
        label: 'Universal APK (.apk)',
        href: `${RELEASES_V25_DOWNLOAD_BASE}/IV300-Converter-v2.5.0-universal.apk`,
        meta: 'ARM64 / ARMv7 / x86 · Direct APK download once v2.5.0 is built',
        badge: 'APK',
      },
      {
        name: 'IV300-Converter-v2.5.0-playstore.aab',
        label: 'App Bundle (.aab)',
        href: `${RELEASES_V25_DOWNLOAD_BASE}/IV300-Converter-v2.5.0-playstore.aab`,
        meta: 'Play Store bundle · Direct download once v2.5.0 is built',
      },
      {
        name: 'GitHub Actions APK / AAB',
        label: 'Run v2.5.0 Cloud Build',
        href: ACTIONS_RELEASES_URL,
        meta: 'Open GitHub Actions to compile fresh APK/AAB binaries',
      },
    ],
  },
];

const WINDOWS_VERSION_GROUPS: readonly DownloadVersionGroup[] = [
  {
    heading: 'Instant Verified Download (Ready Now)',
    items: [
      {
        name: 'IV300-Converter.zip',
        label: 'Desktop v2.5.0 Source ZIP (Cargo)',
        href: './downloads/IV300-Converter.zip',
        meta: '208 KB · Direct SHA-256 verified download · Win / macOS / Linux',
        badge: 'DIRECT',
      },
    ],
  },
  {
    heading: 'Windows v2.5.0 Compiled Installers',
    items: [
      {
        name: 'IV300-Converter-v2.5.0-win-x64-Setup.exe',
        label: 'Setup Wizard Installer (.exe)',
        href: `${RELEASES_V25_DOWNLOAD_BASE}/IV300-Converter-v2.5.0-win-x64-Setup.exe`,
        meta: 'Direct .exe download once v2.5.0 is built · Terms & FFmpeg wizard',
        badge: 'INSTALLER',
      },
      {
        name: 'IV300-Converter-v2.5.0-win-x64.msi',
        label: 'Windows MSI Installer (.msi)',
        href: `${RELEASES_V25_DOWNLOAD_BASE}/IV300-Converter-v2.5.0-win-x64.msi`,
        meta: 'Direct .msi download once v2.5.0 is built · x64',
      },
      {
        name: 'IV300-Converter-v2.5.0-win-x64-Standalone.exe',
        label: 'Standalone App (.exe)',
        href: `${RELEASES_V25_DOWNLOAD_BASE}/IV300-Converter-v2.5.0-win-x64-Standalone.exe`,
        meta: 'Direct portable .exe download once v2.5.0 is built',
        badge: 'STANDALONE',
      },
      {
        name: 'GitHub Actions v2.5.0 Build',
        label: 'Run v2.5.0 Cloud Build',
        href: ACTIONS_RELEASES_URL,
        meta: 'Open GitHub Actions to compile Setup.exe, MSI & Standalone.exe',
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
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [menuPos, setMenuPos] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
    maxHeight: number;
    openUp: boolean;
  }>({ top: 0, left: 12, width: 340, maxHeight: 420, openUp: false });

  const updatePosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn || typeof window === 'undefined') return;
    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 12;
    const gap = 8;
    const desiredWidth = Math.min(368, vw - margin * 2);

    const alignRight = align === 'right' || (align === 'right-sm' && vw < 640);
    let left = alignRight ? rect.right - desiredWidth : rect.left;
    left = Math.max(margin, Math.min(left, vw - desiredWidth - margin));

    const spaceBelow = vh - rect.bottom - gap - margin;
    const spaceAbove = rect.top - gap - margin;
    const openUp = spaceBelow < 240 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(180, Math.min(480, openUp ? spaceAbove : spaceBelow));

    if (openUp) {
      setMenuPos({
        top: undefined,
        bottom: Math.max(margin, vh - rect.top + gap),
        left,
        width: desiredWidth,
        maxHeight,
        openUp: true,
      });
    } else {
      setMenuPos({
        top: Math.max(margin, rect.bottom + gap),
        bottom: undefined,
        left,
        width: desiredWidth,
        maxHeight,
        openUp: false,
      });
    }
  }, [align]);

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const onPointerDown = (ev: PointerEvent) => {
      const target = ev.target as Node;
      if (
        !rootRef.current?.contains(target) &&
        !menuRef.current?.contains(target)
      ) {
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
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, updatePosition]);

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
      ref={triggerRef}
      type="button"
      aria-haspopup="menu"
      aria-expanded={open}
      onClick={() => {
        void playPs5Sound('select');
        setOpen((v) => {
          const next = !v;
          if (next) updatePosition();
          return next;
        });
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

  const menuPortal =
    typeof document !== 'undefined'
      ? createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
                ref={menuRef}
                role="menu"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.14, ease: AERO_EASE }}
                className="fixed z-[90] overflow-y-auto overscroll-contain rounded-[18px] border p-2.5"
                style={{
                  top: menuPos.top,
                  bottom: menuPos.bottom,
                  left: menuPos.left,
                  width: menuPos.width,
                  maxHeight: menuPos.maxHeight,
                  transformOrigin: menuPos.openUp ? 'bottom center' : 'top center',
                  backgroundColor: 'rgba(14, 20, 38, 0.86)',
                  backdropFilter: 'blur(26px) saturate(180%)',
                  WebkitBackdropFilter: 'blur(26px) saturate(180%)',
                  borderColor: 'rgba(255, 255, 255, 0.24)',
                  boxShadow:
                    '0 24px 64px rgba(0, 0, 0, 0.56), inset 0 1px 0 rgba(255, 255, 255, 0.28)',
                }}
              >
                <div className="space-y-2.5">
                  {groups.map((group, gi) => (
                    <div
                      key={group.heading}
                      className={gi > 0 ? 'pt-2.5 border-t theme-border space-y-1' : 'space-y-1'}
                    >
                      <div className="px-2.5 py-0.5 font-mono text-[9.5px] tracking-[0.12em] uppercase theme-text-secondary">
                        {group.heading}
                      </div>
                      {group.items.map((item) => {
                        const isExternal = item.href.startsWith('https://');
                        const isDirectAsset = item.href.includes('/releases/download/');
                        const opensPage = isExternal && !isDirectAsset;
                        return (
                        <a
                          key={item.name}
                          role="menuitem"
                          href={item.href}
                          download={opensPage ? undefined : item.name}
                          target={opensPage ? '_blank' : undefined}
                          rel={opensPage ? 'noopener noreferrer' : undefined}
                          onClick={(e) => {
                            setOpen(false);
                            if (isExternal) {
                              void playPs5Sound('select');
                              return;
                            }
                            onSelect(e, item.href, item.name);
                          }}
                          className="flex items-center justify-between gap-3 rounded-[7px] px-2.5 py-2.5 transition-colors hover:bg-[rgba(var(--accent-rgb),0.12)] focus-visible:bg-[rgba(var(--accent-rgb),0.12)]"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[12.5px] font-semibold theme-text-primary leading-snug">
                                {item.label}
                              </span>
                              {item.badge && (
                                <span
                                  className="font-mono text-[8.5px] tracking-[0.08em] uppercase px-1.5 py-0.5 rounded-[4px] shrink-0"
                                  style={{
                                    backgroundColor: 'rgba(var(--accent-rgb), 0.18)',
                                    color: 'var(--accent-color)',
                                  }}
                                >
                                  {item.badge}
                                </span>
                              )}
                            </div>
                            <div className="font-mono text-[10px] theme-text-secondary leading-snug mt-0.5">
                              {item.meta}
                            </div>
                          </div>
                          {opensPage ? (
                            <ExternalLink
                              className="w-3.5 h-3.5 theme-accent-text shrink-0"
                              strokeWidth={1.85}
                              aria-hidden="true"
                            />
                          ) : (
                            <Download
                              className="w-4 h-4 theme-accent-text shrink-0"
                              strokeWidth={1.85}
                              aria-hidden="true"
                            />
                          )}
                        </a>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )
      : null;

  return (
    <div ref={rootRef} className="relative inline-block">
      {variant === 'primary' ? (
        <span className="sony-btn-primary-wrap">{triggerButton}</span>
      ) : (
        triggerButton
      )}
      {menuPortal}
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
      deinterlace: typeof p.deinterlace === 'boolean' ? p.deinterlace : DEFAULT_CONFIG.deinterlace,
      sharpen: typeof p.sharpen === 'boolean' ? p.sharpen : DEFAULT_CONFIG.sharpen,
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
      upmixMode: pick(p.upmixMode, ['Off', 'Cinema 5.1', 'Ambient Wide'] as const, p.upmixStereo ? 'Cinema 5.1' : DEFAULT_CONFIG.upmixMode),
      dialogueBoost: pick(p.dialogueBoost, ['Off', '+3 dB', '+6 dB'] as const, DEFAULT_CONFIG.dialogueBoost),
      nightMode: typeof p.nightMode === 'boolean' ? p.nightMode : DEFAULT_CONFIG.nightMode,
      bassBoost: typeof p.bassBoost === 'boolean' ? p.bassBoost : DEFAULT_CONFIG.bassBoost,
      audioDelayMs:
        typeof p.audioDelayMs === 'number' && Number.isFinite(p.audioDelayMs)
          ? Math.max(-500, Math.min(500, Math.round(p.audioDelayMs)))
          : DEFAULT_CONFIG.audioDelayMs,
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

const DEFAULT_GITHUB_REPO_URL = 'https://github.com/ItachiCanCode/IV300-converter-';

function resolveGithubRepoUrl(): string {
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
    }
  }
  return DEFAULT_GITHUB_REPO_URL;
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

type WorkbenchTab = 'Queue' | 'Video' | 'Audio' | 'Subtitles' | 'Output';

const XMB_CATEGORIES = [
  { id: 'Video' as const, label: 'Video', keyHint: '1', subtitle: 'Encoder & 1080p Settings', Icon: Film },
  { id: 'Audio' as const, label: 'Audio', keyHint: '2', subtitle: 'Surround 5.1, Upmix & DSP', Icon: Music2 },
  { id: 'Subtitles' as const, label: 'Subtitles', keyHint: '3', subtitle: 'Track & Embed Policy', Icon: Subtitles },
  { id: 'Output' as const, label: 'Output', keyHint: '4', subtitle: 'Folder & Media Library Naming', Icon: FolderOpen },
  { id: 'Queue' as const, label: 'Pipeline', keyHint: '5', subtitle: 'Ordered FFmpeg Pipeline, GPU Backend & Threads', Icon: ListVideo },
];

const Segmented = memo(function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  labelMap,
}: {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (next: T) => void;
  labelMap?: Partial<Record<T, string>>;
}) {
  const layoutKey = useId();
  const colClass = options.some((o) => (labelMap?.[o] ?? o).length > 18)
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
          const displayLabel = labelMap?.[opt] ?? opt;
          const isDenseRow = options.length >= 3 && !options.some((o) => (labelMap?.[o] ?? o).length > 18);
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
              <span className="relative z-10">{displayLabel}</span>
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
  labelMap?: Partial<Record<T, string>>;
}) => React.ReactElement;

export default function App() {
  const { manualPreset, watchdogToast, dismissWatchdogToast } = useThemePerf();
  const [cfg, setCfg] = useState<WorkbenchConfig>(() => loadDesktopConfig());
  const [previewMode, setPreviewMode] = useState<'android' | 'desktop'>('android');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<WorkbenchTab>('Video');
  const [simulating, setSimulating] = useState(true);
  const [desktopLogOpen, setDesktopLogOpen] = useState(false);
  const [sampleName, setSampleName] = useState(SAMPLE_FILENAMES[0]);
  const [plexCopied, setPlexCopied] = useState(false);
  const deferredSampleName = useDeferredValue(sampleName);
  const [sfxEnabled, setSfxEnabled] = useState<boolean>(() => isPs5SfxEnabled());
  const [webSettingsOpen, setWebSettingsOpen] = useState(false);
  const [legalModal, setLegalModal] = useState<{ open: boolean; tab: LegalTab }>({
    open: false,
    tab: 'license',
  });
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

  useEffect(() => {
    if (!previewOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        void playPs5Sound('back');
        setPreviewOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [previewOpen]);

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
    const tags: string[] = [];
    if (cfg.upmixMode !== 'Off') tags.push(`UPMIX ${cfg.upmixMode.toUpperCase()}`);
    else if (cfg.upmixStereo) tags.push('UPMIX 5.1');
    if (cfg.dialogueBoost !== 'Off') tags.push(`DLG ${cfg.dialogueBoost}`);
    if (cfg.nightMode) tags.push('DRC');
    if (cfg.bassBoost) tags.push('BASS');
    if (cfg.audioDelayMs !== 0) tags.push(`${cfg.audioDelayMs > 0 ? '+' : ''}${cfg.audioDelayMs}MS`);
    return `${cfg.audioFormat.toUpperCase()} (${cfg.audioBitrate.toUpperCase()})${tags.length ? ` · ${tags.join(' · ')}` : ''}`;
  }, [cfg.audioMode, cfg.audioFormat, cfg.audioBitrate, cfg.upmixStereo, cfg.upmixMode, cfg.dialogueBoost, cfg.nightMode, cfg.bassBoost, cfg.audioDelayMs]);

  const activeMeta = XMB_CATEGORIES.find((c) => c.id === activeTab) ?? XMB_CATEGORIES[0];

  return (
    <MotionConfig reducedMotion={manualPreset === 'low' ? 'always' : 'user'}>
      <div className="relative min-h-screen flex flex-col theme-text-primary overflow-x-clip">
        {/* Fast non-blocking split-wipe arrival curtain */}
        <LaunchCurtain />
        {/* Permanent Apple Liquid Glass Aurora Backdrop */}
        <CrystalBackdrop />

        {/* Frosted Apple Glass Top Navigation Bar */}
        <header className="sticky top-0 z-40 sony-brushed-rail safe-top-rail pb-2 sm:pb-2.5">
          <div className="max-w-6xl mx-auto safe-x min-h-[44px] sm:min-h-[48px] flex items-center justify-between gap-3 sm:gap-6">
            <a
              href="#top"
              className="inline-flex items-center gap-2.5 font-display text-[17px] sm:text-[18px] font-semibold tracking-[-0.025em] theme-text-primary whitespace-nowrap shrink-0"
            >
              <img
                src="./icon-rounded.png"
                alt="IV300 Converter"
                className="w-7 h-7 sm:w-8 sm:h-8 rounded-[8px] shadow-sm ring-1 ring-white/15 shrink-0"
              />
              <span>IV300</span>
            </a>

            <nav
              aria-label="Primary sections"
              className="hidden md:flex items-center gap-7 lg:gap-8 text-[13px] font-normal tracking-[-0.01em] theme-text-secondary"
            >
              <a
                href="#xmb"
                className="nav-aero-link py-1 hover:theme-text-primary transition-colors duration-200 whitespace-nowrap shrink-0"
              >
                Preview
              </a>
              <a
                href="#plex"
                className="nav-aero-link py-1 hover:theme-text-primary transition-colors duration-200 whitespace-nowrap shrink-0"
              >
                Parser
              </a>
              <a
                href="#files"
                className="nav-aero-link py-1 hover:theme-text-primary transition-colors duration-200 whitespace-nowrap shrink-0"
              >
                Downloads
              </a>
              <a
                href={githubUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="nav-aero-link inline-flex items-center gap-1.5 py-1 hover:theme-text-primary transition-colors duration-200 whitespace-nowrap shrink-0"
              >
                <GithubMark className="w-3.5 h-3.5" />
                GitHub
              </a>
            </nav>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setSfxEnabled(setPs5SfxEnabled(!sfxEnabled))}
                aria-pressed={sfxEnabled}
                aria-label={sfxEnabled ? 'Mute sound effects' : 'Enable sound effects'}
                className="sony-btn-secondary hidden sm:inline-flex items-center justify-center gap-1.5 px-3 h-[36px] text-[12px] whitespace-nowrap shrink-0 cursor-pointer"
              >
                {sfxEnabled ? (
                  <Volume2 className="w-3.5 h-3.5 theme-accent-text" strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 theme-text-muted" strokeWidth={1.75} aria-hidden="true" />
                )}
                <span className="hidden xl:inline">{sfxEnabled ? 'Sound' : 'Muted'}</span>
              </button>

              <VersionDownloadDropdown
                label="Download"
                variant="primary"
                align="right"
                compact
                icon={<Smartphone className="w-3.5 h-3.5" strokeWidth={1.85} aria-hidden="true" />}
                groups={ANDROID_VERSION_GROUPS}
                onSelect={handleVerifiedDownload}
              />

              <div className="hidden xl:block">
                <VersionDownloadDropdown
                  label="Win / Mac"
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

        <main id="top" className="relative z-10 flex-1 w-full">
          {/* CENTERED APPLE KEYNOTE HERO */}
          <section
            className="hero-on-dark relative z-20 w-full min-h-[78svh] sm:min-h-[86svh] flex flex-col justify-between overflow-hidden"
            style={{ backgroundColor: '#050814' }}
          >
            {/* Studio Hardware Photography softened behind midnight glass scrim */}
            <img
              src={heroStageImg}
              alt="Matte-black HT-IV300 style receiver and slim soundbar with cool sapphire light"
              referrerPolicy="no-referrer"
              fetchPriority="high"
              decoding="async"
              className="pointer-events-none select-none absolute inset-0 h-full w-full object-cover object-center opacity-60"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'radial-gradient(ellipse 75% 65% at 50% 42%, rgba(5,8,20,0.48) 0%, rgba(5,8,20,0.78) 65%, rgba(5,8,20,0.95) 100%)',
              }}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-[#060916] via-[#060916]/60 to-transparent"
            />

            {/* Main Centered Hero Content */}
            <div className="relative z-10 flex-1 max-w-5xl w-full mx-auto safe-x flex flex-col items-center justify-center text-center pt-16 pb-12 sm:pt-24 sm:pb-16">
              <div className="flex flex-col items-center gap-6">
                <KineticLineReveal delay={0.04}>
                  <div className="text-[13px] sm:text-[14px] font-medium tracking-[-0.01em] text-[#9AD0FF]">
                    IV300 Converter · v2.5 Rust + Android
                  </div>
                </KineticLineReveal>

                <KineticHeroTitle />

                <KineticLineReveal delay={0.18}>
                  <p
                    className="text-[17px] sm:text-[21px] font-normal tracking-[-0.015em] text-[#F5F5F7]/80 max-w-xl leading-[1.4]"
                    style={{ textWrap: 'balance' }}
                  >
                    Hardware-accelerated conversion for HT-IV300. Built for Android, Windows, macOS, and Linux.
                  </p>
                </KineticLineReveal>

                <KineticLineReveal delay={0.28}>
                  <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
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
                    <MagneticWrap>
                      <VersionDownloadDropdown
                        label="Windows / Mac"
                        variant="secondary"
                        align="right-sm"
                        icon={<Monitor className="w-4 h-4 theme-accent-text" strokeWidth={1.65} aria-hidden="true" />}
                        groups={WINDOWS_VERSION_GROUPS}
                        onSelect={handleVerifiedDownload}
                      />
                    </MagneticWrap>
                    <a
                      href="#xmb"
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-[14px] font-medium tracking-[-0.01em] text-[#9AD0FF] hover:text-white transition-colors"
                    >
                      Live Preview
                      <ArrowDown className="w-3.5 h-3.5" strokeWidth={1.8} aria-hidden="true" />
                    </a>
                  </div>
                </KineticLineReveal>
              </div>
            </div>
          </section>

          {/* FULL-BLEED KINETIC TICKER */}
          <VelocityTicker />

          {downloadState && (
            <div className="max-w-6xl xl:max-w-7xl w-full mx-auto safe-x pt-6">
              <div
                role="status"
                className="border-b px-1 py-3 text-xs font-mono flex flex-wrap items-center justify-between gap-3"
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
            </div>
          )}

          {/* SECTION 01 — CLICK-TO-OPEN APPLE GLASS PREVIEW */}
          <div className="max-w-5xl w-full mx-auto safe-x py-20 sm:py-28">
          <AeroClipReveal>
          <section id="xmb" className="space-y-10">
            <SectionHeaderEditorial
              eyebrow="Interactive Preview"
              title="See it before you install."
              subtitle="Open the Android or Rust Desktop Studio preview anytime in its own view so page scrolling stays effortless."
            />

            <div className="apple-glass-card p-7 sm:p-10 flex flex-col items-center text-center gap-7">
              <div className="space-y-2 max-w-lg">
                <h3 className="font-display text-2xl sm:text-3xl font-semibold tracking-[-0.028em] leading-[1.12] theme-text-primary">
                  Choose a preview to launch.
                </h3>
                <p className="text-[14px] sm:text-[15px] theme-text-secondary leading-[1.5]">
                  Press Escape or click Close anytime to return straight to the page.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <MagneticWrap>
                  <button
                    type="button"
                    data-testid="open-android-preview"
                    onClick={() => {
                      void playPs5Sound('select');
                      setPreviewMode('android');
                      setPreviewOpen(true);
                    }}
                    className="sony-btn-primary inline-flex items-center gap-2 px-6 py-3 text-[14px] whitespace-nowrap cursor-pointer"
                  >
                    <Smartphone className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    Open Android Preview
                  </button>
                </MagneticWrap>
                <MagneticWrap>
                  <button
                    type="button"
                    data-testid="open-windows-preview"
                    onClick={() => {
                      void playPs5Sound('select');
                      setPreviewMode('desktop');
                      setPreviewOpen(true);
                    }}
                    className="sony-btn-secondary inline-flex items-center gap-2 px-6 py-3 text-[14px] whitespace-nowrap cursor-pointer"
                  >
                    <Monitor className="w-4 h-4 theme-accent-text" strokeWidth={1.75} aria-hidden="true" />
                    Open Rust Studio
                  </button>
                </MagneticWrap>
              </div>
            </div>
          </section>
          </AeroClipReveal>
          </div>

          {typeof document !== 'undefined' &&
            createPortal(
              <AnimatePresence>
                {previewOpen && (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.16 }}
                    onClick={() => {
                      void playPs5Sound('back');
                      setPreviewOpen(false);
                    }}
                    className="fixed inset-0 z-[100] bg-[#050814]/80 backdrop-blur-md flex items-center justify-center p-3 pt-[max(0.75rem,env(safe-area-inset-top,0px))] pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] sm:p-6"
                  >
                    <motion.div
                      role="dialog"
                      aria-modal="true"
                      aria-label="Interactive Live Preview"
                      data-testid="live-preview-modal"
                      initial={{ opacity: 0, scale: 0.985 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.985 }}
                      transition={{ duration: 0.18, ease: AERO_EASE }}
                      onClick={(e) => e.stopPropagation()}
                      className="sony-panel w-full max-w-6xl max-h-[92svh] flex flex-col overflow-hidden"
                    >
                      <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3 border-b theme-border shrink-0">
                        <div className="flex items-center gap-1 border-b border-transparent">
                          {(
                            [
                              { id: 'android', label: 'Android APK' },
                              { id: 'desktop', label: 'Rust Studio' },
                            ] as const
                          ).map((mode) => {
                            const active = previewMode === mode.id;
                            return (
                              <button
                                key={mode.id}
                                type="button"
                                onClick={() => {
                                  void playPs5Sound('nav');
                                  setPreviewMode(mode.id);
                                }}
                                className={`relative px-3 sm:px-4 py-2 text-[11px] font-medium tracking-[0.1em] uppercase whitespace-nowrap cursor-pointer transition-colors ${
                                  active
                                    ? 'theme-text-primary font-semibold'
                                    : 'theme-text-secondary hover:theme-text-primary'
                                }`}
                              >
                                {mode.label}
                                {active && (
                                  <motion.span
                                    layoutId="preview-mode-active"
                                    transition={AERO_SPRING}
                                    aria-hidden="true"
                                    className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px]"
                                    style={{ backgroundColor: 'var(--accent-color)' }}
                                  />
                                )}
                              </button>
                            );
                          })}
                        </div>
                        <button
                          type="button"
                          data-testid="close-live-preview"
                          aria-label="Exit live preview"
                          onClick={() => {
                            void playPs5Sound('back');
                            setPreviewOpen(false);
                          }}
                          className="sony-btn-primary inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.09em] whitespace-nowrap cursor-pointer shrink-0"
                        >
                          <X className="w-4 h-4" strokeWidth={2.2} aria-hidden="true" />
                          Exit Preview
                        </button>
                      </div>

                  <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6">
            <AnimatePresence mode="wait">
            {previewMode === 'android' ? (
              <motion.div
                key="mode-android"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18, ease: AERO_EASE }}
                className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center"
              >
                <div className="lg:col-span-6 flex justify-center relative">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-10 rounded-full blur-3xl opacity-25 -z-10"
                    style={{
                      background: 'radial-gradient(circle, rgba(var(--accent-rgb), 0.7) 0%, transparent 70%)',
                    }}
                  />
                  <TelemetryStage3D maxTilt={4}>
                    <Suspense
                      fallback={
                        <div className="mx-auto w-full max-w-[380px] aspect-[9/19] rounded-[42px] apple-glass-card flex items-center justify-center text-xs theme-text-muted">
                          Loading interactive preview…
                        </div>
                      }
                    >
                      <AndroidApkPreview sfxEnabled={sfxEnabled} onSfxGlobalSync={setSfxEnabled} />
                    </Suspense>
                  </TelemetryStage3D>
                </div>

                {/* Open Editorial Key Metrics & Action Stack (Zero Box Soup) */}
                <AeroClipReveal delay={0.08} className="lg:col-span-6 space-y-8">
                  <div className="space-y-2">
                    <div className="font-mono text-[10px] tracking-[0.2em] uppercase theme-accent-text">
                      Liquid Glass
                    </div>
                    <h3 className="font-display text-3xl sm:text-4xl font-extrabold tracking-[-0.03em] leading-[1.02] theme-text-primary">
                      Built for every screen in your pocket.
                    </h3>
                  </div>

                  <div className="grid grid-cols-2 border-t theme-border">
                    {[
                      { big: 'Glass', label: 'Liquid Finish', sub: 'Frosted sapphire translucency' },
                      { big: '0%', label: 'VFD Flicker', sub: 'Damped monotonic progress' },
                      { big: '7–17', label: 'Android OS', sub: 'ARM64 · ARMv7 · x86' },
                      { big: 'v2.5.0', label: 'Native Rust', sub: 'Win · macOS · Linux · full parity' },
                    ].map((stat, idx) => (
                      <div
                        key={stat.label}
                        className={`py-5 border-b theme-border ${
                          idx % 2 === 1 ? 'pl-5 sm:pl-7 border-l' : 'pr-4'
                        }`}
                      >
                        <div className="font-display text-3xl sm:text-5xl font-extrabold tracking-[-0.04em] leading-none theme-text-primary tabular-nums">
                          {stat.big}
                        </div>
                        <div className="text-xs font-semibold uppercase tracking-[0.08em] theme-accent-text mt-2">
                          {stat.label}
                        </div>
                        <div className="text-[11px] theme-text-secondary mt-0.5">
                          {stat.sub}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <span className="sony-btn-primary-wrap">
                      <a
                        href="./downloads/IV300-Android-v2.5.0.zip"
                        download="IV300-Android-v2.5.0.zip"
                        onClick={(e) =>
                          handleVerifiedDownload(
                            e,
                            './downloads/IV300-Android-v2.5.0.zip',
                            'IV300-Android-v2.5.0.zip'
                          )
                        }
                        className="sony-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-[11px] tracking-[0.11em] uppercase whitespace-nowrap"
                      >
                        <Download className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                        Download Android v2.5.0 (547 KB)
                      </a>
                    </span>
                    <a
                      href={`${RELEASES_V25_DOWNLOAD_BASE}/IV300-Converter-v2.5.0-universal.apk`}
                      download="IV300-Converter-v2.5.0-universal.apk"
                      onClick={() => void playPs5Sound('select')}
                      className="sony-btn-secondary inline-flex items-center gap-1.5 px-4 py-2.5 text-[11px] tracking-[0.1em] uppercase whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5 theme-accent-text" aria-hidden="true" />
                      Direct APK (.apk)
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        void playPs5Sound('select');
                        setWebSettingsOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-2 py-2 text-[11px] font-medium uppercase tracking-[0.1em] theme-text-secondary hover:theme-text-primary cursor-pointer transition-colors"
                    >
                      <Settings className="w-3.5 h-3.5" aria-hidden="true" />
                      Glass Settings
                    </button>
                  </div>
                </AeroClipReveal>
              </motion.div>
            ) : (
              <motion.div
                key="mode-desktop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16, ease: AERO_EASE }}
              >
                <div
                  className="rounded-xl border border-white/15 overflow-hidden shadow-2xl flex flex-col"
                  style={{ backgroundColor: '#000000', color: '#f2f5f8' }}
                >
                  {/* 1px Chrome Specular Filament */}
                  <div
                    className="h-[1.5px] w-full shrink-0"
                    style={{
                      background:
                        'linear-gradient(90deg, rgba(232,238,245,0.28) 0%, rgba(232,238,245,0.72) 50%, rgba(232,238,245,0.28) 100%)',
                    }}
                    aria-hidden="true"
                  />

                  {/* Top Header Rail (matches Android activity_main.xml 1:1) */}
                  <header
                    className="border-b border-white/10 shrink-0"
                    style={{ backgroundColor: '#07090e' }}
                  >
                    <div className="max-w-[920px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-white/25 bg-[#0f141d]"
                          aria-hidden="true"
                        >
                          <Play className="w-3 h-3 fill-white text-white ml-0.5" />
                        </span>
                        <span className="font-display text-[15px] font-semibold tracking-[0.14em] uppercase text-[#f2f5f8] truncate">
                          IV300 CONVERTER
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          void playPs5Sound('select');
                          setWebSettingsOpen(true);
                        }}
                        aria-label="System Settings, Updates & Appearance"
                        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-[#0c1018] hover:bg-[#0f141d] hover:border-white/30 text-[#f2f5f8] cursor-pointer transition-colors"
                      >
                        <Settings className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    </div>
                  </header>

                  {/* Centered Obsidian Scrollable Workbench (max 920px) */}
                  <div className="relative flex-1 min-w-0">
                    <div
                      className="pointer-events-none absolute inset-x-0 top-0 h-56"
                      style={{
                        background:
                          'radial-gradient(60% 100% at 50% 0%, rgba(120,155,220,0.09) 0%, transparent 100%)',
                      }}
                      aria-hidden="true"
                    />
                    <div className="relative max-w-[920px] mx-auto px-4 sm:px-6 py-4 space-y-3">
                      {/* 1. HT-IV300 Front-Panel VFD Display Cavity */}
                      <VfdPanel
                        pipeline={primaryActivePipeline}
                        isSimulating={simulating}
                        onToggleSim={() => {
                          void playPs5Sound(simulating ? 'back' : 'start');
                          setSimulating((s) => !s);
                        }}
                        targetResolution={`${targetDims.width}×${targetDims.height}`}
                        audioSummary={audioSummary}
                      />

                      {/* 2. Prominent Hero Upload Card */}
                      <div
                        className="rounded-2xl border border-white/20 p-3 space-y-2"
                        style={{ backgroundColor: '#07090d' }}
                      >
                        <div className="flex items-stretch gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              void playPs5Sound('select');
                              setActiveTab('Queue');
                            }}
                            className="flex-1 h-[50px] rounded-xl bg-white hover:bg-[#e6ecf5] text-[#040507] text-[13.5px] font-bold tracking-[0.09em] uppercase cursor-pointer transition-colors"
                          >
                            UPLOAD VIDEOS
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              void playPs5Sound('nav');
                              setActiveTab('Output');
                            }}
                            className="w-[116px] shrink-0 h-[50px] rounded-xl border border-white/20 bg-[#0c1018] hover:bg-[#0f141d] text-[#f2f5f8] text-[11.5px] font-semibold tracking-[0.08em] uppercase cursor-pointer transition-colors"
                          >
                            + FOLDER
                          </button>
                        </div>
                        <div className="flex items-center justify-between gap-2 px-1">
                          <span className="font-mono text-[10.5px] text-[#9aa3ae] truncate">
                            SAVE TO · Auto · IV300 Library
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              void playPs5Sound('nav');
                              setActiveTab('Output');
                            }}
                            className="font-mono text-[10.5px] font-semibold tracking-[0.08em] uppercase text-[#f2f5f8] hover:underline shrink-0 cursor-pointer"
                          >
                            FOLDER
                          </button>
                        </div>
                      </div>

                      {/* 3. Open Horizontal XMB Category Icon Bar */}
                      <div
                        role="tablist"
                        aria-label="IV300 XMB settings categories"
                        className="relative grid grid-cols-5 pt-2 pb-1 select-none"
                      >
                        {/* Full-width horizontal axis hairline */}
                        <div
                          className="pointer-events-none absolute inset-x-0 top-[34px] h-px bg-white/10"
                          aria-hidden="true"
                        />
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
                              className="group relative flex flex-col items-center gap-2 pb-2 cursor-pointer focus:outline-none"
                            >
                              <span
                                className={`relative inline-flex h-12 w-12 items-center justify-center rounded-full transition-transform duration-150 ${
                                  active
                                    ? 'scale-105 bg-white/10 border border-white/60 text-white shadow-[0_0_20px_rgba(255,255,255,0.16)]'
                                    : 'text-[#9aa3ae] border border-transparent group-hover:scale-105 group-hover:bg-white/[0.06] group-hover:text-[#f2f5f8]'
                                }`}
                              >
                                <Icon className="w-[18px] h-[18px]" strokeWidth={active ? 2 : 1.75} aria-hidden="true" />
                              </span>
                              <span
                                className={`text-[11px] sm:text-[11.5px] tracking-[0.04em] transition-colors ${
                                  active
                                    ? 'text-[#f2f5f8] font-semibold'
                                    : 'text-[#9aa3ae] group-hover:text-[#d4dce6]'
                                }`}
                              >
                                {label}
                              </span>
                              {active && (
                                <span
                                  className="absolute bottom-0 h-[2px] w-14 rounded-full bg-white"
                                  aria-hidden="true"
                                />
                              )}
                            </button>
                          );
                        })}
                      </div>

                      {/* 4. Single Settings Card (matches cardXmbSettings) */}
                      <section
                        className="rounded-[14px] border border-white/10 p-4 space-y-4"
                        style={{ backgroundColor: '#07090d' }}
                      >
                        <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/10">
                          <div className="min-w-0">
                            <h3 className="text-[12px] font-bold tracking-[0.12em] uppercase text-[#f2f5f8]">
                              {activeTab === 'Video'
                                ? 'VIDEO SETTINGS'
                                : activeTab === 'Audio'
                                ? 'AUDIO SETTINGS'
                                : activeTab === 'Subtitles'
                                ? 'SUBTITLE SETTINGS'
                                : activeTab === 'Output'
                                ? 'OUTPUT & LIBRARY'
                                : 'PIPELINE & PC PERF'}
                            </h3>
                            <p className="text-[11px] text-[#9aa3ae] mt-0.5 truncate">
                              {activeMeta.subtitle}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              void playPs5Sound('back');
                              setCfg(DEFAULT_CONFIG);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#0c1018] hover:bg-[#0f141d] text-[#d4dce6] px-2.5 py-1 text-[10.5px] font-mono uppercase tracking-[0.06em] whitespace-nowrap cursor-pointer transition-colors"
                          >
                            <RotateCcw className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                            Reset
                          </button>
                        </div>

                        <AnimatePresence mode="wait">
                          {activeTab === 'Video' && (
                            <motion.div
                              key="tab-Video"
                              initial={{ opacity: 0 }}
                              animate={{ opacity: 1 }}
                              exit={{ opacity: 0 }}
                              transition={{ duration: 0.14, ease: AERO_EASE }}
                              className="space-y-4"
                            >
                              <Segmented
                                label="Encoder Engine"
                                options={['NVIDIA NVENC', 'CPU x264'] as const}
                                value={cfg.encoder}
                                onChange={(encoder) => setCfg((c) => ({ ...c, encoder }))}
                                labelMap={{
                                  'NVIDIA NVENC': 'GPU Hardware',
                                  'CPU x264': 'CPU x264',
                                }}
                              />
                              <Segmented
                                label="Speed Preset (NVENC p2/p4/p6 · x264 veryfast/medium/slow)"
                                options={['Fast', 'Balanced', 'Best'] as const}
                                value={cfg.preset}
                                onChange={(preset) => setCfg((c) => ({ ...c, preset }))}
                              />
                              <div className="space-y-1.5">
                                <div className="flex items-center justify-between text-[11px] tracking-[0.06em]">
                                  <span id="quality-slider-label" className="text-[#9aa3ae]">
                                    Constant Quality (CQ / CRF)
                                  </span>
                                  <span className="font-mono text-xs text-[#f2f5f8] tabular-nums">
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
                              <div className="pt-3 border-t border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                <label className="flex items-center gap-2.5 text-xs text-[#d4dce6] cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={cfg.srcHdr}
                                    onChange={(e) => {
                                      void playPs5Sound('select');
                                      setCfg((c) => ({ ...c, srcHdr: e.target.checked }));
                                    }}
                                    className="accent-white"
                                  />
                                  Source is 4K 10-bit HDR (3840×1600)
                                </label>
                                <label className="flex items-center gap-2.5 text-xs text-[#d4dce6] cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={cfg.tonemapHdr}
                                    onChange={(e) => {
                                      void playPs5Sound('select');
                                      setCfg((c) => ({ ...c, tonemapHdr: e.target.checked }));
                                    }}
                                    className="accent-white"
                                  />
                                  Tone-map HDR to SDR (zscale + hable)
                                </label>
                                <label className="flex items-center gap-2.5 text-xs text-[#d4dce6] cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={cfg.deinterlace}
                                    onChange={(e) => {
                                      void playPs5Sound('select');
                                      setCfg((c) => ({ ...c, deinterlace: e.target.checked }));
                                    }}
                                    className="accent-white"
                                  />
                                  Deinterlace TV / DVD (yadif)
                                </label>
                                <label className="flex items-center gap-2.5 text-xs text-[#d4dce6] cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={cfg.sharpen}
                                    onChange={(e) => {
                                      void playPs5Sound('select');
                                      setCfg((c) => ({ ...c, sharpen: e.target.checked }));
                                    }}
                                    className="accent-white"
                                  />
                                  Mild crispness / sharpen (unsharp)
                                </label>
                              </div>
                            </motion.div>
                          )}

                          {activeTab === 'Audio' && (
                            <motion.div
                              key="tab-Audio"
                              initial={{ opacity: 0 }}
                              animate={{ opacity: 1 }}
                              exit={{ opacity: 0 }}
                              transition={{ duration: 0.14, ease: AERO_EASE }}
                              className="space-y-4"
                            >
                              <Segmented
                                label="Track Mode"
                                options={['Keep original', 'Convert', 'Convert and keep the original'] as const}
                                value={cfg.audioMode}
                                onChange={(audioMode) => setCfg((c) => ({ ...c, audioMode }))}
                              />
                              <Segmented
                                label="Output Codec"
                                options={['Dolby Digital', 'Dolby Digital Plus', 'DTS'] as const}
                                value={cfg.audioFormat}
                                onChange={(audioFormat) => setCfg((c) => ({ ...c, audioFormat }))}
                                labelMap={{
                                  'Dolby Digital': 'AC-3 5.1',
                                  'Dolby Digital Plus': 'E-AC-3 (DD+)',
                                  DTS: 'DTS 5.1',
                                }}
                              />
                              <Segmented
                                label="Bitrate Tier"
                                options={['Standard', 'Maximum'] as const}
                                value={cfg.audioBitrate}
                                onChange={(audioBitrate) => setCfg((c) => ({ ...c, audioBitrate }))}
                              />
                              <Segmented
                                label="Surround Upmix (Stereo → 5.1)"
                                options={['Off', 'Cinema 5.1', 'Ambient Wide'] as const}
                                value={cfg.upmixMode}
                                onChange={(upmixMode) =>
                                  setCfg((c) => ({ ...c, upmixMode, upmixStereo: upmixMode !== 'Off' }))
                                }
                              />
                              <Segmented
                                label="Dialogue Boost (Vocal Focus)"
                                options={['Off', '+3 dB', '+6 dB'] as const}
                                value={cfg.dialogueBoost}
                                onChange={(dialogueBoost) => setCfg((c) => ({ ...c, dialogueBoost }))}
                              />
                              <div className="pt-3 border-t border-white/10 space-y-2.5">
                                <label className="flex items-center gap-2.5 text-xs text-[#d4dce6] cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={cfg.nightMode}
                                    onChange={(e) => {
                                      void playPs5Sound('select');
                                      setCfg((c) => ({ ...c, nightMode: e.target.checked }));
                                    }}
                                    className="accent-white"
                                  />
                                  Night Mode volume leveler (dynaudnorm DRC)
                                </label>
                                <label className="flex items-center gap-2.5 text-xs text-[#d4dce6] cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={cfg.bassBoost}
                                    onChange={(e) => {
                                      void playPs5Sound('select');
                                      setCfg((c) => ({ ...c, bassBoost: e.target.checked }));
                                    }}
                                    className="accent-white"
                                  />
                                  Sub / Bass Boost (+3.5 dB @ 90 Hz + limiter)
                                </label>
                                <div className="pt-1 space-y-1">
                                  <div className="flex items-center justify-between text-[11px] font-mono">
                                    <span className="text-[#9aa3ae] uppercase tracking-[0.06em]">
                                      Audio Sync Offset (Lip-Sync)
                                    </span>
                                    <span className="text-[#f2f5f8] flex items-center gap-2 tabular-nums">
                                      {cfg.audioDelayMs > 0 ? '+' : ''}
                                      {cfg.audioDelayMs} ms
                                      {cfg.audioDelayMs !== 0 && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            void playPs5Sound('select');
                                            setCfg((c) => ({ ...c, audioDelayMs: 0 }));
                                          }}
                                          className="underline cursor-pointer"
                                        >
                                          Reset
                                        </button>
                                      )}
                                    </span>
                                  </div>
                                  <input
                                    type="range"
                                    min={-500}
                                    max={500}
                                    step={25}
                                    value={cfg.audioDelayMs}
                                    onChange={(e) =>
                                      setCfg((c) => ({ ...c, audioDelayMs: Number(e.target.value) }))
                                    }
                                    className="w-full accent-white"
                                  />
                                </div>
                              </div>
                            </motion.div>
                          )}

                          {activeTab === 'Subtitles' && (
                            <motion.div
                              key="tab-Subtitles"
                              initial={{ opacity: 0 }}
                              animate={{ opacity: 1 }}
                              exit={{ opacity: 0 }}
                              transition={{ duration: 0.14, ease: AERO_EASE }}
                              className="space-y-4"
                            >
                              <Segmented
                                label="Processing Mode"
                                options={['Keep + Add external', 'Burn in'] as const}
                                value={cfg.subtitleMode}
                                onChange={(subtitleMode) => setCfg((c) => ({ ...c, subtitleMode }))}
                              />
                              <p className="text-xs text-[#9aa3ae] leading-relaxed border-t border-white/10 pt-3">
                                In <span className="text-[#f2f5f8] font-medium">Keep + Add external</span> mode, embedded subtitles copy untouched (<code className="text-[#f2f5f8]">mov_text</code> converts to <code className="text-[#f2f5f8]">srt</code>) and matching <code className="text-[#f2f5f8]">.srt/.ass/.vtt</code> files auto-tag (<code className="text-[#f2f5f8]">.en → eng</code>, <code className="text-[#f2f5f8]">.hi → hin</code>) with UTF-16/CP1252 normalization.
                              </p>
                            </motion.div>
                          )}

                          {activeTab === 'Output' && (
                            <motion.div
                              key="tab-Output"
                              initial={{ opacity: 0 }}
                              animate={{ opacity: 1 }}
                              exit={{ opacity: 0 }}
                              transition={{ duration: 0.14, ease: AERO_EASE }}
                              className="space-y-4"
                            >
                              <label className="flex items-center gap-2.5 text-xs text-[#d4dce6] cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={cfg.plexLayout}
                                  onChange={(e) => {
                                    void playPs5Sound('select');
                                    setCfg((c) => ({ ...c, plexLayout: e.target.checked }));
                                  }}
                                  className="accent-white"
                                />
                                Organize into structured library folders (IV300 Library)
                              </label>
                              <div
                                className="border border-white/10 p-3 text-xs space-y-2 rounded-lg"
                                style={{ backgroundColor: '#0c1018' }}
                              >
                                <div className="text-[10px] font-mono tracking-[0.11em] uppercase text-[#9aa3ae]">
                                  Live Output Preview
                                </div>
                                <div className="font-mono text-[11px] text-[#f2f5f8] break-all">
                                  {parsedName.relativePath}
                                </div>
                                <div className="flex flex-wrap gap-2 pt-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      void playPs5Sound('select');
                                      setCfg((c) => ({ ...c, srcWidth: 3840, srcHeight: 1600, srcFps: 23.976 }));
                                    }}
                                    className="rounded border border-white/15 bg-[#07090d] hover:bg-[#0f141d] px-2.5 py-1 text-[10px] font-mono tracking-[0.08em] uppercase text-[#d4dce6] cursor-pointer"
                                  >
                                    4K 2.40:1 (24p)
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      void playPs5Sound('select');
                                      setCfg((c) => ({ ...c, srcWidth: 1280, srcHeight: 720, srcFps: 59.94 }));
                                    }}
                                    className="rounded border border-white/15 bg-[#07090d] hover:bg-[#0f141d] px-2.5 py-1 text-[10px] font-mono tracking-[0.08em] uppercase text-[#d4dce6] cursor-pointer"
                                  >
                                    720p (60p · L4.2)
                                  </button>
                                </div>
                              </div>
                            </motion.div>
                          )}

                          {activeTab === 'Queue' && (
                            <motion.div
                              key="tab-Queue"
                              initial={{ opacity: 0 }}
                              animate={{ opacity: 1 }}
                              exit={{ opacity: 0 }}
                              transition={{ duration: 0.14, ease: AERO_EASE }}
                              className="space-y-2.5"
                            >
                              <div className="flex items-center justify-between text-[11px] font-mono text-[#9aa3ae]">
                                <span>{primaryActivePipeline}</span>
                                <span className="tabular-nums">TARGET {targetDims.width}×{targetDims.height}</span>
                              </div>
                              <div className="divide-y divide-white/10 border border-white/10 rounded-lg overflow-hidden">
                                {pipelines.map((p, idx) => {
                                  const isPrimary = p.available && p.name === primaryActivePipeline;
                                  return (
                                    <div
                                      key={p.name}
                                      className="p-3 space-y-1.5"
                                      style={{
                                        backgroundColor: isPrimary ? 'rgba(255,255,255,0.06)' : '#0c1018',
                                      }}
                                    >
                                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                        <div className="flex items-center gap-2">
                                          <span className="font-mono text-[10.5px] text-[#9aa3ae] tabular-nums">
                                            0{idx + 1}
                                          </span>
                                          <span
                                            className={`font-mono text-[11px] tracking-[0.05em] uppercase ${
                                              isPrimary
                                                ? 'text-white font-semibold'
                                                : p.available
                                                ? 'text-[#d4dce6]'
                                                : 'text-[#4a525c] line-through'
                                            }`}
                                          >
                                            {p.name}
                                          </span>
                                        </div>
                                        <span
                                          className={`inline-flex items-center gap-1 text-[10px] font-mono tracking-[0.1em] uppercase ${
                                            isPrimary ? 'text-white font-semibold' : 'text-[#9aa3ae]'
                                          }`}
                                        >
                                          {isPrimary && <Check className="w-3 h-3" strokeWidth={2.2} aria-hidden="true" />}
                                          {p.available
                                            ? isPrimary
                                              ? 'Primary'
                                              : 'Fallback'
                                            : p.reason}
                                        </span>
                                      </div>
                                      <pre className="whitespace-pre-wrap break-all rounded border border-white/10 bg-[#05070c] p-2 text-[10px] leading-relaxed text-[#9aa3ae] font-mono">
                                        {p.command}
                                      </pre>
                                    </div>
                                  );
                                })}
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </section>

                      {/* 5. Conversion Queue Card (always visible underneath, matching Android 1:1) */}
                      <section
                        className="rounded-[14px] border border-white/10 p-4 space-y-3"
                        style={{ backgroundColor: '#07090d' }}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-baseline gap-2">
                            <h3 className="text-[12px] font-bold tracking-[0.12em] uppercase text-[#f2f5f8]">
                              CONVERSION QUEUE
                            </h3>
                            <span className="font-mono text-[11px] text-[#9aa3ae] tabular-nums">
                              3 · ~6.8 GB
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                void playPs5Sound('nav');
                                setActiveTab('Queue');
                              }}
                              className="rounded border border-white/20 bg-[#0c1018] hover:bg-[#0f141d] px-2.5 py-1 text-[10.5px] font-mono font-semibold text-[#f2f5f8] cursor-pointer"
                            >
                              + ADD
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                void playPs5Sound('back');
                                setSimulating(false);
                              }}
                              className="rounded border border-white/10 bg-transparent hover:bg-white/[0.06] px-2.5 py-1 text-[10.5px] font-mono text-[#9aa3ae] cursor-pointer"
                            >
                              CLEAR
                            </button>
                          </div>
                        </div>

                        <div className="space-y-2">
                          {[
                            {
                              name: sampleName,
                              meta: `${cfg.srcWidth}×${cfg.srcHeight} · ${cfg.srcHdr ? 'HDR' : 'SDR'} → ${targetDims.height}p · ${audioSummary}`,
                              status: simulating ? '64%' : 'QUEUED',
                              pct: simulating ? 64 : 0,
                              active: simulating,
                              done: false,
                            },
                            {
                              name: 'Planet.Earth.II.S01E01.mkv',
                              meta: '2160p · HEVC · AC-3 5.1 · 2.4 GB',
                              status: 'DONE',
                              pct: 100,
                              active: false,
                              done: true,
                            },
                            {
                              name: 'Home.Movie.2024.1080p.mp4',
                              meta: '1080p · H.264 · Stereo · 680 MB',
                              status: 'QUEUED',
                              pct: 0,
                              active: false,
                              done: false,
                            },
                          ].map((row) => (
                            <div
                              key={row.name}
                              className={`rounded-lg border px-3 py-2.5 space-y-1.5 ${
                                row.active ? 'border-white/30 bg-[#0f141d]' : 'border-white/10 bg-[#0c1018]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="text-[12px] font-medium text-[#f2f5f8] truncate">
                                    {row.name}
                                  </div>
                                  <div className="font-mono text-[10px] text-[#9aa3ae] truncate tabular-nums">
                                    {row.meta}
                                  </div>
                                </div>
                                <span
                                  className={`font-mono text-[10px] font-semibold shrink-0 tabular-nums ${
                                    row.done
                                      ? 'text-emerald-400'
                                      : row.active
                                      ? 'text-white'
                                      : 'text-[#9aa3ae]'
                                  }`}
                                >
                                  {row.status}
                                </span>
                              </div>
                              {(row.active || row.done) && (
                                <div className="h-[3px] w-full rounded-full bg-white/10 overflow-hidden">
                                  <div
                                    className={`h-full rounded-full transition-all duration-300 ${
                                      row.done ? 'bg-emerald-400/80' : 'bg-white'
                                    }`}
                                    style={{ width: `${row.pct}%` }}
                                  />
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </section>

                      {/* Optional inline Conversion Engine Log drawer */}
                      {desktopLogOpen && (
                        <div className="rounded-lg border border-white/15 bg-[#05070c] p-3 font-mono text-[10.5px] text-[#9aa3ae] space-y-1">
                          <div className="flex items-center justify-between text-[#f2f5f8] pb-1 border-b border-white/10">
                            <span>CONVERSION ENGINE LOG</span>
                            <button
                              type="button"
                              onClick={() => setDesktopLogOpen(false)}
                              className="text-[#9aa3ae] hover:text-white cursor-pointer"
                            >
                              Close
                            </button>
                          </div>
                          <div>[engine] Active pipeline: {primaryActivePipeline}</div>
                          <div>[video] Target {targetDims.width}×{targetDims.height} · {cfg.preset} · CQ {cfg.quality}</div>
                          <div>[audio] {audioSummary}</div>
                          <div>[out] {parsedName.relativePath}</div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Pinned Bottom Dual-Bar Progress Strip */}
                  <div
                    className="border-t border-white/10 shrink-0"
                    style={{ backgroundColor: '#07090e' }}
                  >
                    <div className="max-w-[920px] mx-auto px-4 sm:px-6 py-2 space-y-1.5">
                      <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                        <span className="text-[#9aa3ae] truncate">
                          {simulating ? `CURRENT FILE // ${primaryActivePipeline}` : 'CURRENT FILE // IDLE'}
                        </span>
                        <span className="text-[#d4dce6] shrink-0 tabular-nums">BATCH 1 / 3</span>
                      </div>
                      <div className="h-[4px] w-full rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-white transition-all duration-300"
                          style={{ width: simulating ? '64%' : '0%' }}
                        />
                      </div>
                      <div className="h-[3px] w-full rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#d4dce6] transition-all duration-300"
                          style={{ width: simulating ? '54%' : '33%' }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Pinned Bottom Hardware Transport Rail (LOG + START/STOP CONVERSION) */}
                  <div
                    className="border-t border-white/10 shrink-0"
                    style={{ backgroundColor: '#07090e' }}
                  >
                    <div className="max-w-[920px] mx-auto px-4 sm:px-6 py-2 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          void playPs5Sound('nav');
                          setDesktopLogOpen((v) => !v);
                        }}
                        className="h-11 min-w-[72px] rounded-[10px] border border-white/20 bg-[#0c1018] hover:bg-[#0f141d] font-mono text-[11.5px] font-semibold tracking-[0.06em] text-[#f2f5f8] cursor-pointer transition-colors"
                      >
                        LOG
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void playPs5Sound(simulating ? 'back' : 'start');
                          setSimulating((s) => !s);
                        }}
                        className={`flex-1 h-11 rounded-xl text-[12.5px] font-bold tracking-[0.09em] uppercase inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                          simulating
                            ? 'bg-red-500 hover:bg-red-400 text-white'
                            : 'bg-white hover:bg-[#e6ecf5] text-[#040507]'
                        }`}
                      >
                        {simulating ? (
                          <>
                            <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                            STOP CONVERSION
                          </>
                        ) : (
                          <>
                            <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                            START CONVERSION
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
            </AnimatePresence>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
              document.body
            )}

          {/* FULL-BLEED APPLE SCROLL-PARALLAX CINEMA INTERLUDE */}
          <AppleParallaxFrame
            src={cinemaFrameImg}
            alt="Minimalist architectural home theater bathed in cool sapphire ambient light"
          >
            <div className="relative z-10 h-full max-w-5xl mx-auto safe-x flex flex-col items-center justify-center text-center">
              <AeroClipReveal className="space-y-3">
                <div className="text-[13px] font-semibold tracking-[-0.01em] text-[#9AD0FF]">
                  Home Theater Standard
                </div>
                <div
                  className="font-display text-[clamp(2.1rem,5.2vw,4rem)] font-semibold tracking-[-0.035em] leading-[1.06] text-white max-w-3xl"
                  style={{ textWrap: 'balance' }}
                >
                  1080p precision.{' '}
                  <span data-text="Zero compromise." className="hero-stroke-text">Zero compromise.</span>
                </div>
              </AeroClipReveal>
            </div>
          </AppleParallaxFrame>

          <ScrollScrubBand />

          {/* SECTION 02 — APPLE GLASS PLEX LIBRARY PARSER */}
          <div className="max-w-5xl w-full mx-auto safe-x py-20 sm:py-28 space-y-24 sm:space-y-32">
          <AeroClipReveal className="cv-auto">
          <section id="plex" className="space-y-10">
            <SectionHeaderEditorial
              eyebrow="Library Parser"
              title="Clean folders, automatically."
              subtitle="Type any movie or episode filename to see how IV300 organizes it for media library and USB playback."
            />

            <div className="apple-glass-card p-6 sm:p-8 space-y-6">
              <div>
                <label
                  htmlFor="plex-input"
                  className="block text-[12px] font-medium tracking-[-0.01em] theme-text-secondary mb-2"
                >
                  Source Filename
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
                  className="w-full rounded-[16px] border border-white/15 bg-white/[0.05] px-4 py-3.5 text-[14px] sm:text-[16px] font-mono theme-text-primary focus:outline-none transition-colors focus:border-[var(--accent-color)]"
                />
                {!sampleName.trim() && (
                  <p role="status" className="text-[12px] font-mono text-[#FFB000] mt-2">
                    Enter a movie or episode filename above (falling back to Untitled.mkv).
                  </p>
                )}
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-4 border-b theme-border">
                <div className="flex items-center gap-3 min-w-0">
                  <XmbFolderIcon className="w-5 h-5 shrink-0 theme-accent-text" />
                  <span
                    data-testid="plex-output"
                    className="font-mono text-sm sm:text-lg font-medium theme-accent-text break-all"
                  >
                    {parsedName.relativePath}
                  </span>
                </div>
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
                  className="sony-btn-secondary inline-flex items-center gap-1.5 px-4 py-2 text-[12px] shrink-0 cursor-pointer self-start sm:self-auto"
                >
                  {plexCopied ? <Check className="w-3.5 h-3.5 theme-accent-text" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
                  {plexCopied ? 'Copied' : 'Copy Path'}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                <span className="text-[12px] font-medium theme-text-muted">
                  Try sample:
                </span>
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
                      className={`text-xs font-mono pb-0.5 border-b transition-colors cursor-pointer ${
                        selected
                          ? 'theme-text-primary border-[var(--accent-color)]'
                          : 'theme-text-secondary border-transparent hover:theme-text-primary'
                      }`}
                    >
                      {fn.split('.').slice(0, 3).join('.')}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
          </AeroClipReveal>

          <ContourTrackDivider variant="b" />

          {/* SECTION 03 — OPEN-CANVAS DEVICE INSTALLATION GUIDE */}
          <AeroClipReveal className="cv-auto">
            <Suspense
              fallback={
                <div className="py-12 text-center text-xs theme-text-muted">
                  Loading installation guide…
                </div>
              }
            >
              <InstallationGuide onDownload={handleVerifiedDownload} githubUrl={githubUrl} />
            </Suspense>
          </AeroClipReveal>
          </div>
        </main>

        {/* CALM APPLE FOOTER */}
        <footer className="relative z-10 border-t border-white/12 sony-brushed-rail pb-[env(safe-area-inset-bottom,0px)]">
          <div className="max-w-5xl mx-auto safe-x py-12 sm:py-14 grid grid-cols-1 md:grid-cols-12 gap-10">
            <div className="md:col-span-6 space-y-2.5">
              <div className="inline-flex items-center gap-2.5 font-display text-2xl font-semibold tracking-[-0.03em] leading-none theme-text-primary">
                <img
                  src="./icon-rounded.png"
                  alt="IV300 Converter"
                  className="w-8 h-8 rounded-[9px] ring-1 ring-white/15 shrink-0"
                />
                <span>IV300</span>
              </div>
              <p className="text-[13px] theme-text-secondary max-w-sm leading-[1.5]">
                Local, hardware-accelerated video conversion built for HT-IV300 home theaters.
              </p>
            </div>

            <div className="md:col-span-3 space-y-2.5 text-[12px]">
              <div className="font-semibold theme-text-primary">
                Explore
              </div>
              <ul className="space-y-2 theme-text-secondary">
                <li><a href="#xmb" className="hover:theme-text-primary transition-colors">Live Preview</a></li>
                <li><a href="#plex" className="hover:theme-text-primary transition-colors">Library Parser</a></li>
                <li><a href="#files" className="hover:theme-text-primary transition-colors">Installation Guide</a></li>
                <li>
                  <a
                    href={githubUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 hover:theme-text-primary transition-colors"
                  >
                    <GithubMark className="w-3.5 h-3.5" />
                    GitHub Repository
                    <ExternalLink className="w-3 h-3 opacity-70" aria-hidden="true" />
                  </a>
                </li>
              </ul>
            </div>

            <div className="md:col-span-3 space-y-2.5 text-[12px]">
              <div className="font-semibold theme-text-primary">
                Legal &amp; Integrity
              </div>
              <ul className="space-y-2 theme-text-secondary">
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      void playPs5Sound('select');
                      setLegalModal({ open: true, tab: 'license' });
                    }}
                    className="hover:theme-text-primary cursor-pointer transition-colors"
                  >
                    License
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      void playPs5Sound('select');
                      setLegalModal({ open: true, tab: 'terms' });
                    }}
                    className="hover:theme-text-primary cursor-pointer transition-colors"
                  >
                    Terms
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      void playPs5Sound('select');
                      setLegalModal({ open: true, tab: 'privacy' });
                    }}
                    className="hover:theme-text-primary cursor-pointer transition-colors"
                  >
                    Privacy
                  </button>
                </li>
                <li>
                  <a
                    href="./downloads/SHA256SUMS.txt"
                    download="SHA256SUMS.txt"
                    className="hover:theme-text-primary transition-colors"
                  >
                    SHA-256 Checksums
                  </a>
                </li>
              </ul>
            </div>
          </div>
          <div className="border-t border-white/10">
            <div className="max-w-5xl mx-auto safe-x py-4 flex flex-wrap items-center justify-between gap-3 text-[12px] theme-text-muted">
              <span>HT-IV300 · H.264 High@L4.1 · 1080p</span>
              <span>v2.5.0 Rust · Android v2.5.0</span>
            </div>
          </div>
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
              className="fixed inset-0 z-50 bg-[#050814]/70 backdrop-blur-md flex items-center justify-center p-4"
            >
              <motion.div
                role="dialog"
                aria-modal="true"
                aria-label="Liquid Glass and Performance Settings"
                data-testid="web-settings-modal"
                initial={{ opacity: 0, scale: 0.985 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.985 }}
                transition={{ duration: 0.18, ease: AERO_EASE }}
                onClick={(e) => e.stopPropagation()}
                className="sony-panel w-full max-w-xl max-h-[88vh] overflow-y-auto overscroll-contain p-5 space-y-4"
              >
                <div className="flex items-center justify-between gap-3 border-b border-white/12 pb-3">
                  <div>
                    <h2 className="font-display text-[16px] font-semibold tracking-[-0.02em] theme-text-primary">
                      Liquid Glass &amp; Performance
                    </h2>
                    <p className="text-[12px] theme-text-secondary mt-0.5">
                      Customize themes, liquid glass depth, and separate PC or mobile performance profiles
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

                <Suspense
                  fallback={
                    <div className="py-8 text-center text-xs theme-text-muted">
                      Loading performance controls…
                    </div>
                  }
                >
                  <ThemePerformanceSettings />
                </Suspense>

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
                    UI Sound Effects
                  </label>
                  <button
                    type="button"
                    disabled={!sfxEnabled}
                    title={sfxEnabled ? 'Play startup chime' : 'Enable UI sound effects first'}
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
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16, ease: AERO_EASE }}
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
        {legalModal.open && (
          <Suspense fallback={null}>
            <LegalModal
              open={legalModal.open}
              initialTab={legalModal.tab}
              onClose={() => setLegalModal((prev) => ({ ...prev, open: false }))}
            />
          </Suspense>
        )}
      </div>
    </MotionConfig>
  );
}
