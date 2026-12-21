import { type MouseEvent, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Copy, Download, ExternalLink, Laptop, Monitor, Smartphone, Terminal } from 'lucide-react';
import { playPs5Sound } from '../utils/ps5Audio';
import {
  AERO_EASE,
  AERO_SPRING,
  SectionHeaderEditorial,
  useCanAnimateRich,
} from './KineticMotion';

export type GuidePlatformId = 'android' | 'windows' | 'macos' | 'linux';

const RELEASE_BASE = 'https://github.com/ItachiCanCode/IV300-converter-/releases/download/v2.3.0';

interface InstallStep {
  num: string;
  title: string;
  detail: string;
  command?: string;
}

interface PlatformGuideSpec {
  id: GuidePlatformId;
  label: string;
  shortLabel: string;
  subtitle: string;
  compatibility: string;
  caption: string;
  badge: string;
  download: {
    label: string;
    href: string;
    filename: string;
    external?: boolean;
    secondaryLabel?: string;
    secondaryHref?: string;
    secondaryFilename?: string;
    secondaryExternal?: boolean;
  };
  steps: readonly InstallStep[];
  note: string;
}

const PLATFORM_GUIDES: readonly PlatformGuideSpec[] = [
  {
    id: 'android',
    label: 'Android',
    shortLabel: 'Android',
    subtitle: 'Phones, tablets, foldables & Chromebooks',
    compatibility: 'Android 7.0–17 · API 24–36 · ARM64 / ARMv7 / x86',
    caption: 'Adaptive phone, tablet & foldable layout with 4 calm themes.',
    badge: 'APK · v2.3',
    download: {
      label: 'Download v2.3 APK (8.1 MB)',
      href: `${RELEASE_BASE}/IV300-Converter-v2.3-universal-debug.apk`,
      filename: 'IV300-Converter-v2.3-universal-debug.apk',
      external: true,
      secondaryLabel: 'v2.2 Signed APK (2.8 MB)',
      secondaryHref: './downloads/IV300-Converter-v2.2-universal.apk',
      secondaryFilename: 'IV300-Converter-v2.2-universal.apk',
    },
    steps: [
      {
        num: '01',
        title: 'Download APK',
        detail: 'Grab the ready-to-install v2.3 APK from GitHub Releases, or the signed v2.2 APK.',
      },
      {
        num: '02',
        title: 'Allow unknown source',
        detail: 'Open the APK and enable "Allow from this source" when prompted.',
      },
      {
        num: '03',
        title: 'Pick a theme & convert',
        detail: 'Queue any movie and save straight to Movies/IV300 Library.',
      },
    ],
    note: 'Signing v2.3 with the v2.2 keystore updates in place and keeps all saved settings.',
  },
  {
    id: 'windows',
    label: 'Windows',
    shortLabel: 'Windows',
    subtitle: 'Desktops & laptops (Intel, AMD & Snapdragon X)',
    compatibility: 'Windows 10/11 · x64 · ARM64 · x86',
    caption: 'Redesigned IV300 Studio sidebar UI with NVENC, QSV, AMF & CPU fallback.',
    badge: 'EXE / MSI',
    download: {
      label: 'Download v2.3 EXE (12 MB)',
      href: `${RELEASE_BASE}/IV300-Converter-v2.3-win-x64.exe`,
      filename: 'IV300-Converter-v2.3-win-x64.exe',
      external: true,
      secondaryLabel: 'v2.3 MSI Installer (12 MB)',
      secondaryHref: `${RELEASE_BASE}/IV300-Converter-v2.3-win-x64.msi`,
      secondaryFilename: 'IV300-Converter-v2.3-win-x64.msi',
      secondaryExternal: true,
    },
    steps: [
      {
        num: '01',
        title: 'Download EXE or MSI',
        detail: 'Run the standalone .exe directly or install cleanly with the .msi package.',
      },
      {
        num: '02',
        title: 'Or run portable ZIP',
        detail: 'With Python 3.10+, extract the 292 KB ZIP and launch run_without_building.bat.',
        command: 'run_without_building.bat',
      },
      {
        num: '03',
        title: 'Keyboard shortcuts',
        detail: 'Press 1–5 to jump tabs, Ctrl+O to add files, and Esc to close dialogs.',
      },
    ],
    note: 'First run downloads FFmpeg automatically over HTTPS. Pass --legacy-tk for the classic UI.',
  },
  {
    id: 'macos',
    label: 'macOS',
    shortLabel: 'macOS',
    subtitle: 'MacBook Air, MacBook Pro & Mac desktop',
    compatibility: 'macOS 12+ · Apple Silicon (M1–M4) & Intel',
    caption: 'Retina-ready UI with Apple VideoToolbox hardware acceleration.',
    badge: 'Brew',
    download: {
      label: 'Download Universal ZIP (292 KB)',
      href: './downloads/IV300-Converter.zip',
      filename: 'IV300-Converter.zip',
    },
    steps: [
      {
        num: '01',
        title: 'Install FFmpeg & Tk',
        detail: 'One Homebrew command in Terminal.',
        command: 'brew install ffmpeg python-tk',
      },
      {
        num: '02',
        title: 'Extract the ZIP',
        detail: 'Unzip IV300-Converter.zip to any folder.',
      },
      {
        num: '03',
        title: 'Launch the app',
        detail: 'Uses Apple Silicon or Intel VideoToolbox automatically.',
        command: 'python3 IV300Converter.pyw',
      },
    ],
    note: 'Keep Plex mode on for clean USB folders on Sony HT-IV300.',
  },
  {
    id: 'linux',
    label: 'Linux',
    shortLabel: 'Linux',
    subtitle: 'Ubuntu, Debian, Fedora, Arch & Steam Deck',
    compatibility: '64-bit Linux · NVENC · QSV · AMF · VAAPI · CPU',
    caption: 'Auto GPU probing with reliable libx264 CPU fallback.',
    badge: 'APT / DNF',
    download: {
      label: 'Download Universal ZIP (292 KB)',
      href: './downloads/IV300-Converter.zip',
      filename: 'IV300-Converter.zip',
    },
    steps: [
      {
        num: '01',
        title: 'Install FFmpeg & Tk',
        detail: 'Ubuntu/Debian shown (or dnf / pacman equivalent).',
        command: 'sudo apt update && sudo apt install -y ffmpeg python3-tk',
      },
      {
        num: '02',
        title: 'Extract the ZIP',
        detail: 'Unzip into your apps folder.',
        command: 'unzip IV300-Converter.zip -d ~/Apps/IV300-Converter',
      },
      {
        num: '03',
        title: 'Run the app',
        detail: 'Auto-detects NVENC, VAAPI, QSV, AMF, or CPU.',
        command: 'cd ~/Apps/IV300-Converter && python3 IV300Converter.pyw',
      },
    ],
    note: 'Supports Wayland and X11 with safe minimum window sizing.',
  },
];

const ICON_EASE = [0.22, 1, 0.36, 1] as const;

function PlatformIcon({ id, className = 'w-4 h-4' }: { id: GuidePlatformId; className?: string }) {
  if (id === 'android') return <Smartphone className={className} strokeWidth={1.75} aria-hidden="true" />;
  if (id === 'windows') return <Monitor className={className} strokeWidth={1.75} aria-hidden="true" />;
  if (id === 'macos') return <Laptop className={className} strokeWidth={1.75} aria-hidden="true" />;
  return <Terminal className={className} strokeWidth={1.75} aria-hidden="true" />;
}

/**
 * Mouse-reactive vector device icons:
 * Completely static at rest (zero distracting ambient motion) and smoothly
 * animate only while hovered or pressed.
 */
function InteractiveDeviceIcon({
  id,
  active,
  size = 'lg',
}: {
  id: GuidePlatformId;
  active: boolean;
  size?: 'lg' | 'sm';
}) {
  const dims = size === 'lg' ? 'w-36 h-24 sm:w-44 sm:h-28' : 'w-14 h-10';
  const strokeMain = active ? 'var(--accent-color)' : 'var(--app-text-primary)';
  const strokeMuted = 'var(--app-border)';
  const accentFill = 'rgba(var(--accent-rgb), 0.16)';

  if (id === 'android') {
    return (
      <svg viewBox="0 0 180 120" className={dims} fill="none" aria-hidden="true">
        {/* Expanding tablet/foldable companion wing (slides out on hover) */}
        <motion.g
          animate={{
            x: active ? 16 : 0,
            opacity: active ? 1 : 0.45,
          }}
          transition={{ duration: 0.28, ease: ICON_EASE }}
        >
          <rect
            x="78"
            y="18"
            width="62"
            height="84"
            rx="10"
            fill="var(--app-surface)"
            stroke={active ? 'var(--accent-color)' : strokeMuted}
            strokeWidth="2"
          />
          <motion.line
            x1="92"
            y1="42"
            x2="126"
            y2="42"
            stroke="var(--app-text-secondary)"
            strokeWidth="3"
            strokeLinecap="round"
            animate={{ scaleX: active ? 1 : 0.6 }}
            style={{ originX: 0 }}
            transition={{ duration: 0.25, ease: ICON_EASE }}
          />
          <motion.line
            x1="92"
            y1="56"
            x2="118"
            y2="56"
            stroke={strokeMuted}
            strokeWidth="3"
            strokeLinecap="round"
            animate={{ scaleX: active ? 1 : 0.5 }}
            style={{ originX: 0 }}
            transition={{ duration: 0.28, delay: 0.04, ease: ICON_EASE }}
          />
          <motion.rect
            x="92"
            y="78"
            width="34"
            height="6"
            rx="3"
            fill={accentFill}
          />
          <motion.rect
            x="92"
            y="78"
            width="34"
            height="6"
            rx="3"
            fill="var(--accent-color)"
            animate={{ scaleX: active ? 1 : 0.28 }}
            style={{ originX: 0 }}
            transition={{ duration: 0.34, ease: ICON_EASE }}
          />
        </motion.g>

        {/* Primary phone body */}
        <motion.g
          animate={{ x: active ? -8 : 0, y: active ? -2 : 0 }}
          transition={{ duration: 0.28, ease: ICON_EASE }}
        >
          <rect
            x="44"
            y="12"
            width="52"
            height="96"
            rx="11"
            fill="var(--app-surface-raised)"
            stroke={strokeMain}
            strokeWidth="2.4"
          />
          <line x1="63" y1="21" x2="77" y2="21" stroke="var(--app-text-muted)" strokeWidth="2.4" strokeLinecap="round" />
          <motion.circle
            cx="70"
            cy="58"
            r="14"
            fill={accentFill}
            animate={{ scale: active ? 1.12 : 1 }}
            style={{ originX: '70px', originY: '58px' }}
            transition={{ duration: 0.24, ease: ICON_EASE }}
          />
          <motion.path
            d="M66 51.5L77 58L66 64.5V51.5Z"
            fill="var(--accent-color)"
            animate={{ scale: active ? 1.08 : 0.94 }}
            style={{ originX: '70px', originY: '58px' }}
            transition={{ duration: 0.24, ease: ICON_EASE }}
          />
          <motion.rect
            x="55"
            y="89"
            width="30"
            height="4"
            rx="2"
            fill="var(--accent-color)"
            animate={{ scaleX: active ? 1 : 0.45 }}
            style={{ originX: 0 }}
            transition={{ duration: 0.32, ease: ICON_EASE }}
          />
        </motion.g>
      </svg>
    );
  }

  if (id === 'windows') {
    return (
      <svg viewBox="0 0 180 120" className={dims} fill="none" aria-hidden="true">
        {/* Monitor stand */}
        <path d="M74 96H106L112 108H68L74 96Z" fill="var(--app-surface-raised)" stroke={strokeMuted} strokeWidth="2" />
        {/* Studio monitor frame */}
        <motion.g
          animate={{ y: active ? -4 : 0 }}
          transition={{ duration: 0.26, ease: ICON_EASE }}
        >
          <rect
            x="22"
            y="14"
            width="136"
            height="82"
            rx="10"
            fill="var(--app-surface-raised)"
            stroke={strokeMain}
            strokeWidth="2.4"
          />
          {/* Left Studio sidebar */}
          <rect x="24" y="16" width="34" height="78" rx="8" fill="var(--app-surface)" />
          <line x1="58" y1="16" x2="58" y2="94" stroke={strokeMuted} strokeWidth="1.5" />
          {/* Sliding active sidebar indicator */}
          <motion.rect
            x="30"
            y="29"
            width="22"
            height="6"
            rx="3"
            fill="var(--accent-color)"
            animate={{ y: active ? 14 : 0 }}
            transition={{ duration: 0.28, ease: ICON_EASE }}
          />
          <rect x="30" y="43" width="18" height="4" rx="2" fill="var(--app-text-muted)" opacity="0.45" />
          <rect x="30" y="55" width="20" height="4" rx="2" fill="var(--app-text-muted)" opacity="0.45" />
          <rect x="30" y="67" width="15" height="4" rx="2" fill="var(--app-text-muted)" opacity="0.45" />

          {/* Main pane: top bar & recessed progress strip */}
          <rect x="69" y="26" width="76" height="10" rx="3" fill={accentFill} />
          <motion.rect
            x="69"
            y="26"
            width="76"
            height="10"
            rx="3"
            fill="var(--accent-color)"
            animate={{ scaleX: active ? 0.88 : 0.34 }}
            style={{ originX: 0 }}
            transition={{ duration: 0.36, ease: ICON_EASE }}
          />
          {/* Queue / setting hairlines */}
          <rect x="69" y="48" width="76" height="12" rx="4" fill="var(--app-surface)" stroke={strokeMuted} strokeWidth="1.2" />
          <motion.rect
            x="76"
            y="52"
            width="38"
            height="4"
            rx="2"
            fill="var(--app-text-secondary)"
            animate={{ scaleX: active ? 1.15 : 0.85 }}
            style={{ originX: 0 }}
            transition={{ duration: 0.28, ease: ICON_EASE }}
          />
          <rect x="69" y="68" width="76" height="12" rx="4" fill="var(--app-surface)" stroke={strokeMuted} strokeWidth="1.2" />
          <rect x="76" y="72" width="48" height="4" rx="2" fill="var(--app-text-muted)" opacity="0.6" />
        </motion.g>
      </svg>
    );
  }

  if (id === 'macos') {
    return (
      <svg viewBox="0 0 180 120" className={dims} fill="none" aria-hidden="true">
        {/* Display lid */}
        <motion.g
          animate={{ y: active ? -4 : 0, scale: active ? 1.02 : 1 }}
          style={{ originX: '90px', originY: '88px' }}
          transition={{ duration: 0.26, ease: ICON_EASE }}
        >
          <rect
            x="30"
            y="18"
            width="120"
            height="72"
            rx="9"
            fill="var(--app-surface-raised)"
            stroke={strokeMain}
            strokeWidth="2.4"
          />
          {/* Subtle notch */}
          <rect x="80" y="19" width="20" height="4" rx="2" fill="var(--app-border)" />
          {/* Play badge */}
          <motion.circle
            cx="90"
            cy="53"
            r="15"
            fill={accentFill}
            animate={{ scale: active ? 1.14 : 1 }}
            style={{ originX: '90px', originY: '53px' }}
            transition={{ duration: 0.24, ease: ICON_EASE }}
          />
          <motion.path
            d="M85.5 46L97 53L85.5 60V46Z"
            fill="var(--accent-color)"
            animate={{ x: active ? 1 : 0 }}
            transition={{ duration: 0.22, ease: ICON_EASE }}
          />
          {/* Bottom progress filament */}
          <motion.rect
            x="50"
            y="77"
            width="80"
            height="3.5"
            rx="1.75"
            fill="var(--accent-color)"
            animate={{ scaleX: active ? 1 : 0.4 }}
            style={{ originX: 0 }}
            transition={{ duration: 0.34, ease: ICON_EASE }}
          />
        </motion.g>
        {/* Aluminum laptop base */}
        <path
          d="M14 92H166C166 96.5 161.5 100 156 100H24C18.5 100 14 96.5 14 92Z"
          fill="var(--app-surface-raised)"
          stroke={active ? 'var(--accent-color)' : strokeMuted}
          strokeWidth="2"
        />
        <line x1="76" y1="92" x2="104" y2="92" stroke="var(--app-text-muted)" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 180 120" className={dims} fill="none" aria-hidden="true">
      <motion.g
        animate={{ y: active ? -3 : 0 }}
        transition={{ duration: 0.26, ease: ICON_EASE }}
      >
        <rect
          x="22"
          y="16"
          width="136"
          height="88"
          rx="10"
          fill="var(--app-surface-raised)"
          stroke={strokeMain}
          strokeWidth="2.4"
        />
        {/* Window top bar */}
        <line x1="23" y1="34" x2="157" y2="34" stroke={strokeMuted} strokeWidth="1.5" />
        <circle cx="38" cy="25" r="3" fill={active ? 'var(--accent-color)' : 'var(--app-text-muted)'} opacity={active ? 1 : 0.6} />
        <circle cx="49" cy="25" r="3" fill="var(--app-text-muted)" opacity="0.45" />
        <circle cx="60" cy="25" r="3" fill="var(--app-text-muted)" opacity="0.45" />

        {/* Interactive prompt chevron */}
        <motion.path
          d="M38 50L49 58L38 66"
          stroke="var(--accent-color)"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          animate={{ x: active ? 4 : 0 }}
          transition={{ duration: 0.22, ease: ICON_EASE }}
        />
        <motion.line
          x1="58"
          y1="66"
          x2="78"
          y2="66"
          stroke="var(--accent-color)"
          strokeWidth="3"
          strokeLinecap="round"
          animate={{ scaleX: active ? 1.25 : 0.75 }}
          style={{ originX: 0 }}
          transition={{ duration: 0.26, ease: ICON_EASE }}
        />
        {/* Command output lines */}
        <motion.rect
          x="38"
          y="78"
          width="88"
          height="4.5"
          rx="2.25"
          fill="var(--app-text-secondary)"
          animate={{ scaleX: active ? 1 : 0.58 }}
          style={{ originX: 0 }}
          transition={{ duration: 0.3, ease: ICON_EASE }}
        />
        <motion.rect
          x="38"
          y="89"
          width="66"
          height="4.5"
          rx="2.25"
          fill="var(--accent-color)"
          animate={{ scaleX: active ? 1 : 0.28 }}
          style={{ originX: 0 }}
          transition={{ duration: 0.34, delay: 0.04, ease: ICON_EASE }}
        />
      </motion.g>
    </svg>
  );
}

export function InstallationGuide({
  onDownload,
  githubUrl,
}: {
  onDownload: (e: MouseEvent<HTMLAnchorElement>, href: string, filename: string) => void;
  githubUrl?: string | null;
}) {
  const canAnimate = useCanAnimateRich();
  const [selectedId, setSelectedId] = useState<GuidePlatformId>('android');
  const [hoveredStage, setHoveredStage] = useState(false);
  const [hoveredCard, setHoveredCard] = useState<GuidePlatformId | null>(null);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  const active = PLATFORM_GUIDES.find((g) => g.id === selectedId) ?? PLATFORM_GUIDES[0];

  const copyCommand = (cmd: string) => {
    const mark = () => {
      void playPs5Sound('select');
      setCopiedCmd(cmd);
      window.setTimeout(() => setCopiedCmd((prev) => (prev === cmd ? null : prev)), 1800);
    };
    const fallback = () => {
      try {
        const ta = document.createElement('textarea');
        ta.value = cmd;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        if (document.execCommand('copy')) mark();
        document.body.removeChild(ta);
      } catch {
        // Clipboard unavailable
      }
    };
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(cmd).then(mark).catch(fallback);
    } else {
      fallback();
    }
  };

  const handleLinkClick = (
    e: MouseEvent<HTMLAnchorElement>,
    href: string,
    filename: string,
    external?: boolean
  ) => {
    if (external) {
      void playPs5Sound('select');
      return;
    }
    onDownload(e, href, filename);
  };

  return (
    <section id="files" className="space-y-8 sm:space-y-10">
      <SectionHeaderEditorial
        num="03"
        title="Install Anywhere"
        subtitle="Pick your device for interactive previews, commands, and v2.3 downloads."
        right={
          <div className="flex flex-wrap items-center gap-4">
            <div
              role="tablist"
              aria-label="Select device platform"
              className="flex items-center gap-1 sm:gap-2 border-b theme-border"
            >
              {PLATFORM_GUIDES.map((p) => {
                const isActive = p.id === selectedId;
                return (
                  <button
                    key={p.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => {
                      if (p.id !== selectedId) {
                        void playPs5Sound('nav');
                        setSelectedId(p.id);
                      }
                    }}
                    className={`relative inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2.5 text-[11px] font-medium tracking-[0.08em] uppercase whitespace-nowrap shrink-0 cursor-pointer transition-colors min-h-[42px] ${
                      isActive
                        ? 'theme-text-primary font-semibold'
                        : 'theme-text-secondary hover:theme-text-primary'
                    }`}
                  >
                    <PlatformIcon id={p.id} className="w-3.5 h-3.5 hidden sm:inline" />
                    <span>{p.shortLabel}</span>
                    {isActive && (
                      <motion.span
                        layoutId="guide-platform-active"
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
            {githubUrl && (
              <a
                href={githubUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hidden sm:inline-flex items-center gap-1.5 text-[11px] uppercase tracking-[0.1em] theme-accent-text hover:underline whitespace-nowrap"
              >
                Releases
                <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.85} aria-hidden="true" />
              </a>
            )}
          </div>
        }
      />

      {/* Active Platform Interactive Emblem + Numbered Install Steps */}
      <AnimatePresence mode="wait">
        <motion.div
          key={active.id}
          role="tabpanel"
          initial={canAnimate ? { opacity: 0 } : false}
          animate={{ opacity: 1 }}
          exit={canAnimate ? { opacity: 0 } : undefined}
          transition={{ duration: 0.16, ease: AERO_EASE }}
          className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch"
        >
          {/* Left: Mouse-Interactive Animated Device Icon Stage */}
          <div className="lg:col-span-6 flex flex-col justify-between gap-3">
            <motion.div
              onHoverStart={() => {
                setHoveredStage(true);
                void playPs5Sound('nav');
              }}
              onHoverEnd={() => setHoveredStage(false)}
              whileTap={{ scale: 0.99 }}
              className="relative aspect-video w-full overflow-hidden rounded-[12px] border transition-colors flex flex-col items-center justify-center p-6 sm:p-8 select-none"
              style={{
                borderColor: hoveredStage ? 'var(--accent-color)' : 'var(--app-border)',
                background: hoveredStage
                  ? 'radial-gradient(ellipse 75% 65% at 50% 42%, rgba(var(--accent-rgb), 0.16), var(--app-surface-raised) 74%)'
                  : 'radial-gradient(ellipse 75% 65% at 50% 42%, rgba(var(--accent-rgb), 0.06), var(--app-surface-raised) 74%)',
              }}
            >
              <InteractiveDeviceIcon id={active.id} active={hoveredStage} size="lg" />

              <div className="mt-4 text-center space-y-1">
                <div className="font-display text-sm sm:text-base font-bold tracking-tight theme-text-primary">
                  {active.label} — {active.subtitle}
                </div>
                <div className="font-mono text-[10.5px] theme-text-secondary">
                  {active.compatibility}
                </div>
              </div>
              <div className="mt-2 font-mono text-[10px] tracking-[0.12em] uppercase theme-text-muted">
                {hoveredStage ? active.badge : 'Hover to preview'}
              </div>
            </motion.div>

            <p className="text-xs theme-text-secondary leading-relaxed">
              {active.caption}
            </p>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <span className="sony-btn-primary-wrap">
                <a
                  href={active.download.href}
                  download={active.download.external ? undefined : active.download.filename}
                  target={active.download.external ? '_blank' : undefined}
                  rel={active.download.external ? 'noopener noreferrer' : undefined}
                  onClick={(e) =>
                    handleLinkClick(
                      e,
                      active.download.href,
                      active.download.filename,
                      active.download.external
                    )
                  }
                  className="sony-btn-primary inline-flex items-center gap-2 px-4 py-2 text-[10px] sm:text-[11px] tracking-[0.09em] uppercase whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" strokeWidth={1.85} aria-hidden="true" />
                  {active.download.label}
                </a>
              </span>
              {active.download.secondaryHref && active.download.secondaryFilename && (
                <a
                  href={active.download.secondaryHref}
                  download={
                    active.download.secondaryExternal
                      ? undefined
                      : active.download.secondaryFilename
                  }
                  target={active.download.secondaryExternal ? '_blank' : undefined}
                  rel={active.download.secondaryExternal ? 'noopener noreferrer' : undefined}
                  onClick={(e) =>
                    handleLinkClick(
                      e,
                      active.download.secondaryHref!,
                      active.download.secondaryFilename!,
                      active.download.secondaryExternal
                    )
                  }
                  className="sony-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-[10px] tracking-[0.09em] uppercase whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 theme-accent-text" aria-hidden="true" />
                  {active.download.secondaryLabel}
                </a>
              )}
            </div>
          </div>

          {/* Right: Clean Numbered Setup Steps with Copyable Commands */}
          <div className="lg:col-span-6 flex flex-col justify-between gap-4">
            <ol className="divide-y theme-border">
              {active.steps.map((step) => {
                const isCopied = step.command && copiedCmd === step.command;
                return (
                  <li key={step.num} className="py-3.5 first:pt-0 last:pb-0 space-y-2">
                    <div className="flex items-start gap-3">
                      <span className="font-mono text-xs font-semibold tabular-nums theme-accent-text pt-0.5 shrink-0">
                        {step.num}.
                      </span>
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <h3 className="text-sm font-semibold theme-text-primary leading-snug">
                          {step.title}
                        </h3>
                        <p className="text-xs theme-text-secondary leading-relaxed">
                          {step.detail}
                        </p>
                        {step.command && (
                          <div
                            className="flex items-center justify-between gap-2 rounded-[6px] border theme-border px-3 py-2 font-mono text-[11px] theme-text-primary overflow-x-auto"
                            style={{ backgroundColor: 'var(--app-surface-raised)' }}
                          >
                            <code className="whitespace-nowrap">{step.command}</code>
                            <button
                              type="button"
                              aria-label={`Copy command: ${step.command}`}
                              onClick={() => copyCommand(step.command!)}
                              className="inline-flex items-center gap-1 text-[10px] uppercase tracking-[0.08em] theme-accent-text shrink-0 cursor-pointer hover:opacity-80"
                            >
                              {isCopied ? (
                                <>
                                  <Check className="w-3 h-3" aria-hidden="true" />
                                  Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" aria-hidden="true" />
                                  Copy
                                </>
                              )}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>

            <p className="text-[11px] theme-text-secondary border-t theme-border pt-3 leading-relaxed">
              {active.note}
            </p>
          </div>
        </motion.div>
      </AnimatePresence>

      {/* Interactive All-Device Selector Cards (Hover-Animated Icons, Zero Photos) */}
      <div className="pt-4 border-t theme-border grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {PLATFORM_GUIDES.map((p) => {
          const isSelected = p.id === selectedId;
          const isHot = hoveredCard === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onMouseEnter={() => setHoveredCard(p.id)}
              onMouseLeave={() => setHoveredCard((cur) => (cur === p.id ? null : cur))}
              onFocus={() => setHoveredCard(p.id)}
              onBlur={() => setHoveredCard((cur) => (cur === p.id ? null : cur))}
              onClick={() => {
                void playPs5Sound('select');
                setSelectedId(p.id);
              }}
              className="group text-left rounded-[10px] border p-3.5 cursor-pointer transition-colors duration-200 focus-visible:outline focus-visible:outline-2 flex items-center gap-3"
              style={{
                borderColor:
                  isSelected || isHot ? 'var(--accent-color)' : 'var(--app-border)',
                backgroundColor: isSelected
                  ? 'rgba(var(--accent-rgb), 0.10)'
                  : 'var(--app-surface-raised)',
              }}
            >
              <div className="shrink-0">
                <InteractiveDeviceIcon id={p.id} active={isHot || isSelected} size="sm" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold theme-text-primary truncate">
                  {p.label}
                </div>
                <div className="text-[10px] font-mono theme-text-secondary truncate mt-0.5">
                  {p.badge}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
