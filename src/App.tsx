import { memo, type MouseEvent, useCallback, useDeferredValue, useEffect, useId, useMemo, useRef, useState } from 'react';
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
import { AndroidApkPreview } from './components/AndroidApkPreview';
import { SmoothQualitySlider } from './components/SmoothQualitySlider';
import { ThemePerformanceSettings } from './components/ThemePerformanceSettings';
import { VfdPanel } from './components/VfdPanel';
import { LegalModal, type LegalTab } from './components/LegalModal';
import { InstallationGuide } from './components/InstallationGuide';
import heroStageImg from './assets/images/iv300_hero_stage_1797662173343.jpg';
import cinemaFrameImg from './assets/images/iv300_cinema_frame_1797662174169.jpg';
import {
  AERO_EASE,
  AERO_SPRING,
  AeroClipReveal,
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

const RELEASE_V23_BASE =
  'https://github.com/ItachiCanCode/IV300-converter-/releases/download/v2.3.0';

const ANDROID_VERSION_GROUPS: readonly DownloadVersionGroup[] = [
  {
    heading: 'Compiled Release (v2.3.0)',
    items: [
      {
        name: 'IV300-Converter-v2.3-universal-debug.apk',
        label: 'v2.3 Direct APK (Install Now)',
        href: `${RELEASE_V23_BASE}/IV300-Converter-v2.3-universal-debug.apk`,
        meta: '8.1 MB · Android 7.0–17 · GitHub Release',
        badge: 'LATEST',
      },
      {
        name: 'IV300-Converter-v2.3-playstore-unsigned.aab',
        label: 'v2.3 Play Store Bundle (.aab)',
        href: `${RELEASE_V23_BASE}/IV300-Converter-v2.3-playstore-unsigned.aab`,
        meta: '3.9 MB · GitHub Release',
      },
      {
        name: 'IV300-Android-v2.3.zip',
        label: 'v2.3 Source ZIP (Android Studio)',
        href: './downloads/IV300-Android-v2.3.zip',
        meta: '330 KB · Build APK/AAB locally',
      },
    ],
  },
  {
    heading: 'Signed Prebuilt (v2.2)',
    items: [
      {
        name: 'IV300-Converter-v2.2-universal.apk',
        label: 'v2.2 Direct APK (Signed)',
        href: './downloads/IV300-Converter-v2.2-universal.apk',
        meta: '2.8 MB · Android 7.0–17 · Signed APK',
        badge: 'SIGNED',
      },
      {
        name: 'IV300-Converter-v2.2-playstore.aab',
        label: 'v2.2 Play Store Bundle (.aab)',
        href: './downloads/IV300-Converter-v2.2-playstore.aab',
        meta: '4.0 MB · Signed v2.2',
      },
    ],
  },
  {
    heading: 'Previous Versions',
    items: [
      {
        name: 'IV300-Converter-v2.1.apk',
        label: 'v2.1 APK',
        href: './downloads/IV300-Converter-v2.1.apk',
        meta: '6.6 MB · Android 8.0–17',
      },
      {
        name: 'IV300-Converter-v2.0.apk',
        label: 'v2.0 APK',
        href: './downloads/IV300-Converter-v2.0.apk',
        meta: '6.7 MB · Legacy',
      },
    ],
  },
];

const WINDOWS_VERSION_GROUPS: readonly DownloadVersionGroup[] = [
  {
    heading: 'Compiled Windows Binaries (v2.3.0)',
    items: [
      {
        name: 'IV300-Converter-v2.3-win-x64.exe',
        label: 'Windows x64 Standalone (.exe)',
        href: `${RELEASE_V23_BASE}/IV300-Converter-v2.3-win-x64.exe`,
        meta: '12.0 MB · IV300 Studio UI · No install needed',
        badge: 'LATEST',
      },
      {
        name: 'IV300-Converter-v2.3-win-x64.msi',
        label: 'Windows x64 Installer (.msi)',
        href: `${RELEASE_V23_BASE}/IV300-Converter-v2.3-win-x64.msi`,
        meta: '12.0 MB · IV300 Studio UI · Native WiX installer',
        badge: 'MSI',
      },
    ],
  },
  {
    heading: 'Windows Portable ZIPs (v2.3)',
    items: [
      {
        name: 'IV300-Converter-v2.3-win-x64.zip',
        label: 'Windows x64 (64-bit)',
        href: './downloads/IV300-Converter-v2.3-win-x64.zip',
        meta: '292 KB · Redesigned Studio UI · Intel / AMD',
      },
      {
        name: 'IV300-Converter-v2.3-win-arm64.zip',
        label: 'Windows ARM64',
        href: './downloads/IV300-Converter-v2.3-win-arm64.zip',
        meta: '292 KB · Redesigned Studio UI · Snapdragon X',
      },
      {
        name: 'IV300-Converter-v2.3-win-x86.zip',
        label: 'Windows x86 (32-bit)',
        href: './downloads/IV300-Converter-v2.3-win-x86.zip',
        meta: '292 KB · Redesigned Studio UI · 32-bit',
      },
      {
        name: 'IV300-Converter.zip',
        label: 'Universal Windows (All CPUs)',
        href: './downloads/IV300-Converter.zip',
        meta: '292 KB · Auto-detects CPU · Includes MSI builder',
      },
    ],
  },
  {
    heading: 'macOS & Linux (Universal)',
    items: [
      {
        name: 'IV300-Converter.zip',
        label: 'macOS & Linux Universal ZIP',
        href: './downloads/IV300-Converter.zip',
        meta: '292 KB · Apple VideoToolbox / NVENC / VAAPI / CPU',
        badge: 'MAC / LINUX',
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
                className="fixed z-[90] overflow-y-auto overscroll-contain rounded-[10px] border p-2.5"
                style={{
                  top: menuPos.top,
                  bottom: menuPos.bottom,
                  left: menuPos.left,
                  width: menuPos.width,
                  maxHeight: menuPos.maxHeight,
                  transformOrigin: menuPos.openUp ? 'bottom center' : 'top center',
                  backgroundColor: 'var(--app-rail-bg)',
                  backdropFilter: 'blur(22px) saturate(160%)',
                  WebkitBackdropFilter: 'blur(22px) saturate(160%)',
                  borderColor: 'rgba(var(--accent-rgb), 0.65)',
                  boxShadow:
                    '0 24px 64px rgba(0, 0, 0, 0.72), 0 0 0 1px rgba(var(--accent-rgb), 0.18)',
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
                        return (
                        <a
                          key={item.name}
                          role="menuitem"
                          href={item.href}
                          download={isExternal ? undefined : item.name}
                          target={isExternal ? '_blank' : undefined}
                          rel={isExternal ? 'noopener noreferrer' : undefined}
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
                          {isExternal ? (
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
  { id: 'Queue' as const, label: 'Queue', keyHint: '1', subtitle: 'Batch Queue & FFmpeg Pipeline', Icon: ListVideo },
  { id: 'Video' as const, label: 'Video', keyHint: '2', subtitle: 'H.264 High@L4.1 encoding tuned for Sony HT-IV300.', Icon: Film },
  { id: 'Audio' as const, label: 'Audio', keyHint: '3', subtitle: 'Dolby Digital, DD+, and DTS 5.1 surround output.', Icon: Music2 },
  { id: 'Subtitles' as const, label: 'Subtitles', keyHint: '4', subtitle: 'Soft-mux embedded & sidecar tracks or burn in.', Icon: Subtitles },
  { id: 'Output' as const, label: 'Output', keyHint: '5', subtitle: 'Destination folders and Plex library naming.', Icon: FolderOpen },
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
  const [activeTab, setActiveTab] = useState<WorkbenchTab>('Queue');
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

        {/* Safe-Area Top Header Rail (Compact on Phones, Balanced on Tablets, Spacious on PC) */}
        <header className="sticky top-0 z-40 sony-brushed-rail safe-top-rail pb-2 sm:pb-2.5">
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
                Preview
              </a>
              <a
                href="#plex"
                className="nav-aero-link py-1 hover:theme-text-primary transition-colors duration-150 whitespace-nowrap shrink-0"
              >
                Parser
              </a>
              <a
                href="#files"
                className="nav-aero-link py-1 hover:theme-text-primary transition-colors duration-150 whitespace-nowrap shrink-0"
              >
                Guide
              </a>
              <a
                href={githubUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="nav-aero-link inline-flex items-center gap-1.5 py-1 hover:theme-text-primary transition-colors duration-150 whitespace-nowrap shrink-0"
              >
                <GithubMark className="w-3.5 h-3.5" />
                GitHub
              </a>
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
          {/* FULL-BLEED CINEMA HERO */}
          <section
            className="hero-on-dark relative z-20 w-full min-h-[78svh] sm:min-h-[84svh] flex flex-col justify-between overflow-hidden"
            style={{ backgroundColor: '#000000' }}
          >
            {/* Studio Hardware Photography */}
            <img
              src={heroStageImg}
              alt="Matte-black Sony HT-IV300 style receiver and slim soundbar with electric blue accent light"
              referrerPolicy="no-referrer"
              className="pointer-events-none select-none absolute inset-0 h-full w-full object-cover object-[72%_center] sm:object-[68%_center]"
            />
            {/* Directional editorial scrim so left typography commands pure contrast */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'linear-gradient(90deg, rgba(0,0,0,0.92) 0%, rgba(0,0,0,0.68) 42%, rgba(0,0,0,0.12) 78%, rgba(0,0,0,0.28) 100%)',
              }}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-black via-black/45 to-transparent"
            />

            {/* Main Hero Content */}
            <div className="relative z-10 flex-1 max-w-6xl xl:max-w-7xl w-full mx-auto safe-x flex flex-col justify-center pt-12 pb-10 sm:pt-16 sm:pb-14">
              <div className="max-w-2xl space-y-6">
                <KineticLineReveal delay={0.28}>
                  <div className="font-mono text-[10px] sm:text-[11px] tracking-[0.26em] uppercase text-sky-400">
                    Sony HT-IV300 · Media Studio v2.3
                  </div>
                </KineticLineReveal>

                <KineticHeroTitle />

                <KineticLineReveal delay={0.64}>
                  <p className="text-sm sm:text-base font-light text-slate-300 max-w-md leading-relaxed">
                    Every movie, effortlessly ready for your home theater.
                  </p>
                </KineticLineReveal>

                <motion.div
                  initial={manualPreset !== 'low' ? { opacity: 0 } : false}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.24, ease: AERO_EASE }}
                  className="flex flex-wrap items-center gap-3 pt-1"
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
                    className="inline-flex items-center gap-1.5 px-2 py-2 text-[11px] font-medium uppercase tracking-[0.14em] text-slate-300 hover:text-white transition-colors"
                  >
                    Live Preview
                    <ArrowDown className="w-3.5 h-3.5" strokeWidth={1.8} aria-hidden="true" />
                  </a>
                </motion.div>
              </div>
            </div>

            {/* Bottom Hairline Spec Bar inside Hero Viewport */}
            <div className="relative z-10 border-t border-white/15 bg-black/35 backdrop-blur-sm">
              <div className="max-w-6xl xl:max-w-7xl mx-auto safe-x py-3.5 grid grid-cols-2 sm:grid-cols-4 gap-y-2 gap-x-6 font-mono text-[10px] sm:text-[11px] uppercase tracking-[0.14em] text-slate-300">
                <span>H.264 High@L4.1</span>
                <span>Dolby &amp; DTS 5.1</span>
                <span>HDR10 → SDR</span>
                <span>Android · Win · Mac · Linux</span>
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

          {/* SECTION 01 — OPEN-CANVAS LIVE APP STUDIO */}
          <div className="max-w-6xl xl:max-w-7xl w-full mx-auto safe-x py-16 sm:py-24">
          <section id="xmb" className="space-y-10 sm:space-y-12">
            <SectionHeaderEditorial
              num="01"
              title={previewMode === 'android' ? 'Live App' : 'Windows Studio'}
              subtitle={
                previewMode === 'android'
                  ? 'Tap around the exact 1:1 Android preview.'
                  : 'Preview the redesigned IV300 Studio v2.3 sidebar app and FFmpeg fallback chain.'
              }
              right={
                <div className="flex items-center gap-1 border-b theme-border">
                  {(
                    [
                      { id: 'android', label: 'Android APK' },
                      { id: 'desktop', label: 'Windows Studio' },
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
                        className={`relative px-3 sm:px-4 py-2.5 text-[11px] font-medium tracking-[0.1em] uppercase whitespace-nowrap cursor-pointer transition-colors ${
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
                            className="pointer-events-none absolute inset-x-0 -bottom-px h-[2px]"
                            style={{ backgroundColor: 'var(--accent-color)' }}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              }
            />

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
                    <AndroidApkPreview sfxEnabled={sfxEnabled} onSfxGlobalSync={setSfxEnabled} />
                  </TelemetryStage3D>
                </div>

                {/* Open Editorial Key Metrics & Action Stack (Zero Box Soup) */}
                <AeroClipReveal delay={0.08} className="lg:col-span-6 space-y-8">
                  <div className="space-y-2">
                    <div className="font-mono text-[10px] tracking-[0.2em] uppercase theme-accent-text">
                      Active Theme · {theme.toUpperCase()}
                    </div>
                    <h3 className="font-display text-3xl sm:text-4xl font-extrabold tracking-[-0.03em] leading-[1.02] theme-text-primary">
                      Built for every screen in your pocket.
                    </h3>
                  </div>

                  <div className="grid grid-cols-2 border-t theme-border">
                    {[
                      { big: '04', label: 'Live Themes', sub: 'Sony · Glass · Dark · Light' },
                      { big: '0%', label: 'VFD Flicker', sub: 'Damped monotonic progress' },
                      { big: '7–17', label: 'Android OS', sub: 'ARM64 · ARMv7 · x86' },
                      { big: 'v2.3', label: 'Latest Build', sub: 'Keeps all saved settings' },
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
                        href={`${RELEASE_V23_BASE}/IV300-Converter-v2.3-universal-debug.apk`}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => void playPs5Sound('select')}
                        className="sony-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-[11px] tracking-[0.11em] uppercase whitespace-nowrap"
                      >
                        <Download className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                        v2.3 APK (8.1 MB)
                      </a>
                    </span>
                    <a
                      href="./downloads/IV300-Converter-v2.2-universal.apk"
                      download="IV300-Converter-v2.2-universal.apk"
                      onClick={(e) =>
                        handleVerifiedDownload(
                          e,
                          './downloads/IV300-Converter-v2.2-universal.apk',
                          'IV300-Converter-v2.2-universal.apk'
                        )
                      }
                      className="sony-btn-secondary inline-flex items-center gap-1.5 px-4 py-2.5 text-[11px] tracking-[0.1em] uppercase whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5 theme-accent-text" aria-hidden="true" />
                      v2.2 APK (2.8 MB)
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
                      Switch Theme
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
                className="space-y-4"
              >
                {/* Redesigned IV300 Studio v2.3 Desktop Shell */}
                <div
                  className="rounded-xl border theme-border overflow-hidden shadow-2xl grid grid-cols-1 lg:grid-cols-[224px_minmax(0,1fr)]"
                  style={{ backgroundColor: 'var(--app-surface)' }}
                >
                  {/* Left Studio Sidebar */}
                  <aside
                    className="flex flex-row lg:flex-col items-center lg:items-stretch gap-2 lg:gap-0 border-b lg:border-b-0 lg:border-r theme-border p-3 lg:p-3.5 overflow-x-auto lg:overflow-visible"
                    style={{ backgroundColor: 'var(--app-surface-raised)' }}
                    aria-label="IV300 Studio navigation"
                  >
                    <div className="flex items-center gap-2.5 lg:pb-4 lg:mb-3 lg:border-b theme-border shrink-0 pr-3 lg:pr-0 border-r lg:border-r-0">
                      <span
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border theme-border"
                        style={{
                          backgroundColor: 'rgba(var(--accent-rgb), 0.14)',
                          color: 'var(--accent-color)',
                        }}
                      >
                        <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold tracking-tight theme-text-primary leading-tight">
                          IV300 Studio
                        </div>
                        <div className="font-mono text-[10px] theme-text-muted leading-tight mt-0.5">
                          HT-IV300 · v2.3
                        </div>
                      </div>
                    </div>

                    <div className="hidden lg:block px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] theme-text-muted">
                      Workspace
                    </div>

                    <nav role="tablist" aria-label="Windows Studio sections" className="flex flex-row lg:flex-col gap-1 shrink-0">
                      {XMB_CATEGORIES.map(({ id, label, keyHint, Icon }) => {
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
                            className={`relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[12.5px] whitespace-nowrap cursor-pointer transition-colors ${
                              active
                                ? 'theme-text-primary font-medium'
                                : 'theme-text-secondary hover:theme-text-primary'
                            }`}
                            style={
                              active
                                ? { backgroundColor: 'rgba(var(--accent-rgb), 0.12)' }
                                : undefined
                            }
                          >
                            {active && (
                              <span
                                aria-hidden="true"
                                className="hidden lg:block absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-full"
                                style={{ backgroundColor: 'var(--accent-color)' }}
                              />
                            )}
                            <Icon
                              className="w-4 h-4 shrink-0"
                              style={{ color: active ? 'var(--accent-color)' : undefined }}
                              strokeWidth={1.8}
                              aria-hidden="true"
                            />
                            <span>{label}</span>
                            <span className="hidden lg:inline ml-auto font-mono text-[10px] theme-text-muted">
                              {id === 'Queue' ? '1' : keyHint}
                            </span>
                          </button>
                        );
                      })}
                    </nav>

                    <div className="hidden lg:flex flex-col gap-1 mt-auto pt-3 border-t theme-border">
                      <div className="flex items-center gap-2 px-2 py-1.5 text-[11.5px] theme-text-secondary">
                        <span className="h-2 w-2 rounded-full bg-emerald-400 shrink-0" aria-hidden="true" />
                        <span>FFmpeg Ready</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          void playPs5Sound('select');
                          setWebSettingsOpen(true);
                        }}
                        className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-[11.5px] theme-text-secondary hover:theme-text-primary cursor-pointer transition-colors text-left"
                      >
                        <Settings className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>Appearance ({theme})</span>
                      </button>
                      <div className="px-2 pt-1 font-mono text-[10px] theme-text-muted truncate">
                        {cfg.encoder === 'NVIDIA NVENC' ? 'NVENC Hardware Ready' : 'CPU Software Mode'}
                      </div>
                    </div>
                  </aside>

                  {/* Right Main Studio Pane */}
                  <div className="flex flex-col min-w-0">
                    {/* Top Command Header */}
                    <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-b theme-border">
                      <div className="min-w-0">
                        <h3 className="text-[15px] font-semibold tracking-tight theme-text-primary leading-tight">
                          {activeMeta.label === 'Queue' ? 'Conversion Queue' : `${activeMeta.label} Settings`}
                        </h3>
                        <p className="text-[12px] theme-text-secondary mt-0.5 truncate">
                          {activeMeta.subtitle}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            void playPs5Sound('back');
                            setCfg(DEFAULT_CONFIG);
                          }}
                          className="sony-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium whitespace-nowrap cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                          Reset
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void playPs5Sound(simulating ? 'back' : 'start');
                            setSimulating((s) => !s);
                          }}
                          className="sony-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[11px] font-medium whitespace-nowrap cursor-pointer"
                        >
                          {simulating ? (
                            <>
                              <Square className="w-3 h-3 fill-current" aria-hidden="true" />
                              Stop Demo
                            </>
                          ) : (
                            <>
                              <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                              Simulate Run
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Recessed OLED Telemetry Monitor */}
                    <div className="p-3 sm:px-6 sm:py-4 border-b theme-border bg-black/25">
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
                    </div>

                    {/* Active Workspace Content (Open-Canvas Hairline Rows) */}
                    <div className="p-4 sm:p-6 min-h-[340px]">
                      <AnimatePresence mode="wait">
                        {activeTab === 'Queue' && (
                          <motion.div
                            key="tab-Queue"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.14, ease: AERO_EASE }}
                            className="space-y-5"
                          >
                            <div className="border-b theme-border pb-4 space-y-2.5">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="font-semibold uppercase tracking-[0.12em] theme-text-secondary">
                                  Sample Queue Item
                                </span>
                                <span className="font-mono theme-accent-text">
                                  {simulating ? 'CONVERTING' : 'READY'}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-2 py-2.5 px-3 rounded-lg border theme-border" style={{ backgroundColor: 'var(--app-surface-raised)' }}>
                                <div className="min-w-0">
                                  <div className="text-[13px] font-medium theme-text-primary truncate">
                                    {sampleName}
                                  </div>
                                  <div className="font-mono text-[11px] theme-text-muted mt-0.5">
                                    {cfg.srcWidth}×{cfg.srcHeight} · {cfg.srcHdr ? '10-bit HDR' : '8-bit SDR'} → {targetDims.width}×{targetDims.height} H.264 · {audioSummary}
                                  </div>
                                </div>
                                <span className="font-mono text-[10.5px] theme-text-secondary shrink-0">
                                  {parsedName.kind === 'tv' ? `TV · ${parsedName.relativePath}` : `PLEX · ${parsedName.relativePath}`}
                                </span>
                              </div>
                            </div>

                            <div className="space-y-2.5">
                              <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.12em] uppercase theme-text-primary">
                                  <Terminal className="w-3.5 h-3.5 theme-accent-text" strokeWidth={1.7} aria-hidden="true" />
                                  Ordered FFmpeg Fallback Chain
                                </div>
                                <span className="font-mono text-[10.5px] theme-text-muted tabular-nums">
                                  TARGET {targetDims.width}×{targetDims.height}
                                </span>
                              </div>

                              <div className="divide-y theme-border border theme-border rounded-lg overflow-hidden">
                                {pipelines.map((p, idx) => {
                                  const isPrimary = p.available && p.name === primaryActivePipeline;
                                  return (
                                    <div
                                      key={p.name}
                                      className="p-3 space-y-1.5"
                                      style={{
                                        backgroundColor: isPrimary
                                          ? 'rgba(var(--accent-rgb), 0.08)'
                                          : 'var(--app-surface-raised)',
                                      }}
                                    >
                                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                        <div className="flex items-center gap-2">
                                          <span className="font-mono text-[10.5px] theme-text-muted tabular-nums">
                                            0{idx + 1}
                                          </span>
                                          <span
                                            className={`font-mono text-[11.5px] tracking-[0.05em] uppercase ${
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
                                          className={`inline-flex items-center gap-1 text-[10px] tracking-[0.1em] uppercase ${
                                            isPrimary ? 'theme-accent-text font-semibold' : 'theme-text-secondary'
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
                                      <pre
                                        className="whitespace-pre-wrap break-all rounded border theme-border p-2 text-[10.5px] leading-relaxed theme-text-secondary font-mono"
                                        style={{ backgroundColor: 'var(--app-surface)' }}
                                      >
                                        {p.command}
                                      </pre>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          </motion.div>
                        )}

                        {activeTab === 'Video' && (
                          <motion.div
                            key="tab-Video"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.14, ease: AERO_EASE }}
                            className="space-y-5 max-w-2xl"
                          >
                            <Segmented
                              label="Encoder Engine"
                              options={['NVIDIA NVENC', 'CPU x264'] as const}
                              value={cfg.encoder}
                              onChange={(encoder) => setCfg((c) => ({ ...c, encoder }))}
                            />
                            <Segmented
                              label="Speed Preset (NVENC p2/p4/p6 · x264 veryfast/medium/slow)"
                              options={['Fast', 'Balanced', 'Best'] as const}
                              value={cfg.preset}
                              onChange={(preset) => setCfg((c) => ({ ...c, preset }))}
                            />
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between text-[11px] tracking-[0.06em]">
                                <span id="quality-slider-label" className="theme-text-secondary">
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
                            <div className="pt-4 border-t theme-border space-y-2.5">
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
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.14, ease: AERO_EASE }}
                            className="space-y-5 max-w-2xl"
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
                            />
                            <Segmented
                              label="Bitrate Tier"
                              options={['Standard', 'Maximum'] as const}
                              value={cfg.audioBitrate}
                              onChange={(audioBitrate) => setCfg((c) => ({ ...c, audioBitrate }))}
                            />
                            <label className="flex items-center gap-2.5 text-xs theme-text-primary cursor-pointer pt-4 border-t theme-border">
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
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.14, ease: AERO_EASE }}
                            className="space-y-5 max-w-2xl"
                          >
                            <Segmented
                              label="Processing Mode"
                              options={['Keep + Add external', 'Burn in'] as const}
                              value={cfg.subtitleMode}
                              onChange={(subtitleMode) => setCfg((c) => ({ ...c, subtitleMode }))}
                            />
                            <p className="text-xs theme-text-secondary leading-relaxed border-t theme-border pt-4">
                              In <span className="theme-text-primary font-medium">Keep + Add external</span> mode, embedded subtitles copy untouched (<code className="theme-text-primary">mov_text</code> converts to <code className="theme-text-primary">srt</code>) and matching <code className="theme-text-primary">.srt/.ass/.vtt</code> files auto-tag (<code className="theme-text-primary">.en → eng</code>, <code className="theme-text-primary">.hi → hin</code>) with UTF-16/CP1252 normalization.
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
                            className="space-y-5 max-w-2xl"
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
                              className="border theme-border p-3.5 text-xs space-y-2.5 rounded-lg"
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
                  </div>
                </div>
              </motion.div>
            )}
            </AnimatePresence>
          </section>
          </div>

          {/* FULL-BLEED CINEMA ARCHITECTURAL INTERLUDE */}
          <section className="hero-on-dark relative w-full h-[38svh] sm:h-[48svh] min-h-[280px] max-h-[540px] overflow-hidden bg-black">
            <img
              src={cinemaFrameImg}
              alt="Minimalist architectural home theater bathed in cool sapphire ambient light"
              referrerPolicy="no-referrer"
              loading="lazy"
              className="pointer-events-none select-none absolute inset-0 h-full w-full object-cover object-center opacity-85"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-black/35"
            />
            <div className="relative z-10 h-full max-w-6xl xl:max-w-7xl mx-auto safe-x flex flex-col justify-end pb-8 sm:pb-12">
              <div className="font-mono text-[10px] tracking-[0.24em] uppercase text-sky-400 mb-2">
                Home Theater Standard
              </div>
              <div className="font-display text-3xl sm:text-5xl lg:text-6xl font-extrabold uppercase tracking-[-0.04em] leading-[0.95] text-white max-w-3xl">
                1080p precision.{' '}
                <span className="hero-stroke-text">Zero compromise.</span>
              </div>
            </div>
          </section>

          <ScrollScrubBand />

          {/* SECTION 02 — OPEN-CANVAS PLEX FILENAME LAB */}
          <div className="max-w-6xl xl:max-w-7xl w-full mx-auto safe-x py-16 sm:py-24 space-y-20 sm:space-y-28">
          <AeroClipReveal>
          <section id="plex" className="space-y-8">
            <SectionHeaderEditorial
              num="02"
              title="Name It Right"
              subtitle="Type any release name to preview its clean folder path."
            />

            <div className="space-y-6">
              <div>
                <label
                  htmlFor="plex-input"
                  className="block font-mono text-[10px] tracking-[0.16em] uppercase theme-text-secondary mb-2"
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
                  className="w-full bg-transparent border-b-2 theme-border py-3 text-base sm:text-xl font-mono theme-text-primary focus:outline-none transition-colors focus:border-[var(--accent-color)]"
                />
                {!sampleName.trim() && (
                  <p role="status" className="text-[11px] font-mono text-[#D97706] dark:text-[#FFB000] mt-2">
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
                  className="sony-btn-secondary inline-flex items-center gap-1.5 px-4 py-2 font-mono text-[10px] uppercase tracking-[0.1em] shrink-0 cursor-pointer self-start sm:self-auto"
                >
                  {plexCopied ? <Check className="w-3.5 h-3.5 theme-accent-text" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
                  {plexCopied ? 'Copied' : 'Copy Path'}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] theme-text-muted">
                  Try:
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
          <AeroClipReveal>
            <InstallationGuide onDownload={handleVerifiedDownload} githubUrl={githubUrl} />
          </AeroClipReveal>
          </div>
        </main>

        {/* ARCHITECTURAL FOOTER */}
        <footer className="relative z-10 border-t theme-border sony-brushed-rail pb-[env(safe-area-inset-bottom,0px)]">
          <div className="max-w-6xl xl:max-w-7xl mx-auto safe-x py-12 sm:py-16 grid grid-cols-1 md:grid-cols-12 gap-10">
            <div className="md:col-span-6 space-y-3">
              <div className="font-display text-4xl sm:text-5xl font-extrabold uppercase tracking-[-0.04em] leading-none theme-text-primary">
                IV300<span className="theme-accent-text">.</span>
              </div>
              <p className="text-xs sm:text-sm theme-text-secondary max-w-sm">
                Clean, hardware-accelerated media conversion built for Sony HT-IV300.
              </p>
            </div>

            <div className="md:col-span-3 space-y-2.5 text-xs">
              <div className="font-mono text-[10px] uppercase tracking-[0.16em] theme-text-muted">
                Project
              </div>
              <ul className="space-y-2 theme-text-secondary">
                <li><a href="#xmb" className="hover:theme-text-primary transition-colors">Live Preview</a></li>
                <li><a href="#plex" className="hover:theme-text-primary transition-colors">Plex Parser</a></li>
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

            <div className="md:col-span-3 space-y-2.5 text-xs">
              <div className="font-mono text-[10px] uppercase tracking-[0.16em] theme-text-muted">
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
          <div className="border-t theme-border">
            <div className="max-w-6xl xl:max-w-7xl mx-auto safe-x py-4 flex flex-wrap items-center justify-between gap-3 font-mono text-[10px] tracking-[0.14em] uppercase theme-text-muted">
              <span>Sony HT-IV300 · H.264 High@L4.1 · 1080p</span>
              <span>v2.3 Universal</span>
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
              className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4"
            >
              <motion.div
                role="dialog"
                aria-modal="true"
                aria-label="Appearance and Performance Settings"
                data-testid="web-settings-modal"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16, ease: AERO_EASE }}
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
        <LegalModal
          open={legalModal.open}
          initialTab={legalModal.tab}
          onClose={() => setLegalModal((prev) => ({ ...prev, open: false }))}
        />
      </div>
    </MotionConfig>
  );
}
