import { type MouseEvent, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Copy, Download, ExternalLink, Laptop, Monitor, Smartphone, Terminal } from 'lucide-react';
import { playPs5Sound } from '../utils/ps5Audio';
import { AERO_EASE, AERO_SPRING, TelemetryStage3D, useCanAnimateRich } from './KineticMotion';

export type GuidePlatformId = 'android' | 'windows' | 'macos' | 'linux';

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
  image: string;
  imageAlt: string;
  caption: string;
  download?: {
    label: string;
    href: string;
    filename: string;
    secondaryLabel?: string;
    secondaryHref?: string;
    secondaryFilename?: string;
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
    image: '/src/assets/images/guide_android_install_1797661272995.jpg',
    imageAlt: 'Android smartphone and slim tablet displaying the dark IV300 Converter wave interface',
    caption: 'Adaptive phone, tablet & multi-window foldable layout with 4 themes and safe-area controls.',
    download: {
      label: 'Download v2.2 APK (2.8 MB)',
      href: '/downloads/IV300-Converter-v2.2-universal.apk',
      filename: 'IV300-Converter-v2.2-universal.apk',
      secondaryLabel: 'v2.3 Source ZIP (329 KB)',
      secondaryHref: '/downloads/IV300-Android-v2.3.zip',
      secondaryFilename: 'IV300-Android-v2.3.zip',
    },
    steps: [
      {
        num: '01',
        title: 'Download the APK or v2.3 source',
        detail:
          'Grab the prebuilt v2.2 universal APK for instant sideloading, or download IV300-Android-v2.3.zip to compile v2.3 in Android Studio (JDK 17).',
      },
      {
        num: '02',
        title: 'Allow install from your browser or Files app',
        detail:
          'Open the downloaded APK and tap Settings → Allow from this source when Android prompts you. Verify the file checksum with SHA256SUMS.txt if desired.',
      },
      {
        num: '03',
        title: 'Choose your theme & start converting',
        detail:
          'Launch IV300 Converter, pick Sony, Apple Liquid Glass, Dark, or Light in Settings, queue any HEVC movie, and save directly to Movies/IV300 Library.',
      },
    ],
    note:
      'In-place upgrade: v2.3 keeps package ID com.iv300.converter and versionCode 4 → 5, so signing with the v2.2 keystore preserves all saved settings.',
  },
  {
    id: 'windows',
    label: 'Windows',
    shortLabel: 'Windows',
    subtitle: 'Desktops & laptops (Intel, AMD & Snapdragon X)',
    compatibility: 'Windows 10/11 · x64 · ARM64 · x86',
    image: '/src/assets/images/guide_windows_install_1797661274064.jpg',
    imageAlt: 'Modern aluminum Windows laptop displaying the dark IV300 Converter progress window beside a USB drive',
    caption: 'Standalone desktop window with NVENC / QuickSync / AMF / Media Foundation auto-detection.',
    download: {
      label: 'Download Windows x64 (296 KB)',
      href: '/downloads/IV300-Converter-v2.3-win-x64.zip',
      filename: 'IV300-Converter-v2.3-win-x64.zip',
      secondaryLabel: 'ARM64 ZIP (296 KB)',
      secondaryHref: '/downloads/IV300-Converter-v2.3-win-arm64.zip',
      secondaryFilename: 'IV300-Converter-v2.3-win-arm64.zip',
    },
    steps: [
      {
        num: '01',
        title: 'Extract your architecture ZIP',
        detail:
          'Download x64 (Intel/AMD), ARM64 (Snapdragon X), or x86 (32-bit) and extract all files to a folder (for example, Desktop\\IV300 Converter).',
      },
      {
        num: '02',
        title: 'Run without building (fastest)',
        detail:
          'Install Python 3.10+ from python.org with "tcl/tk and IDLE" checked, then double-click run_without_building.bat. First launch offers a one-click HTTPS FFmpeg download.',
        command: 'run_without_building.bat',
      },
      {
        num: '03',
        title: 'Optional: build standalone .exe & .msi installer',
        detail:
          'Run build_exe.bat to create dist\\IV300 Converter.exe, then run build_msi.bat (requires .NET 8 SDK + WiX v4) to build a native per-user MSI installer.',
        command: 'build_exe.bat && build_msi.bat',
      },
    ],
    note:
      'Automatic fallback safely drops from GPU Fast Path → GPU → SW Decode → CPU x264 with RAM protection for 8 GB laptops.',
  },
  {
    id: 'macos',
    label: 'macOS',
    shortLabel: 'macOS',
    subtitle: 'MacBook Air, MacBook Pro & Mac desktop',
    compatibility: 'macOS 12+ · Apple Silicon (M1–M4) & Intel',
    image: '/src/assets/images/guide_macos_install_1797661273323.jpg',
    imageAlt: 'Space-black aluminum MacBook laptop on a dark desk showing the media waveform preparation view',
    caption: 'Retina HiDPI scaling with Apple VideoToolbox (h264_videotoolbox) hardware acceleration.',
    download: {
      label: 'Download Universal ZIP (295 KB)',
      href: '/downloads/IV300-Converter.zip',
      filename: 'IV300-Converter.zip',
    },
    steps: [
      {
        num: '01',
        title: 'Install FFmpeg & Python Tk via Homebrew',
        detail:
          'Open Terminal and install FFmpeg alongside Python Tkinter support in one command.',
        command: 'brew install ffmpeg python-tk',
      },
      {
        num: '02',
        title: 'Extract IV300-Converter.zip',
        detail:
          'Unzip the universal package into Applications or your home folder so IV300Converter.pyw is ready to run.',
      },
      {
        num: '03',
        title: 'Launch with Apple VideoToolbox enabled',
        detail:
          'Run the desktop script from Terminal — it automatically detects Apple Silicon/Intel VideoToolbox acceleration and applies Retina display scaling.',
        command: 'python3 IV300Converter.pyw',
      },
    ],
    note:
      'Tip: Keep output on an exFAT or FAT32-compatible folder layout (Plex mode on) for direct USB playback on your Sony HT-IV300.',
  },
  {
    id: 'linux',
    label: 'Linux',
    shortLabel: 'Linux',
    subtitle: 'Ubuntu, Debian, Fedora, Arch & Steam Deck',
    compatibility: '64-bit Linux · NVENC · QSV · AMF · VAAPI · CPU',
    image: '/src/assets/images/guide_linux_install_1797661275523.jpg',
    imageAlt: 'Matte-black Linux ultrabook showing a clean dark terminal and glowing blue progress indicator',
    caption: 'Lightweight Python + FFmpeg pipeline with automatic GPU encoder probing and CPU fallback.',
    download: {
      label: 'Download Universal ZIP (295 KB)',
      href: '/downloads/IV300-Converter.zip',
      filename: 'IV300-Converter.zip',
    },
    steps: [
      {
        num: '01',
        title: 'Install FFmpeg & Python Tkinter',
        detail:
          'Use your distro package manager (Ubuntu/Debian shown below; use dnf install ffmpeg python3-tkinter on Fedora or pacman -S ffmpeg tk on Arch).',
        command: 'sudo apt update && sudo apt install -y ffmpeg python3-tk',
      },
      {
        num: '02',
        title: 'Extract IV300-Converter.zip',
        detail:
          'Unzip the universal package into any local directory (for example, ~/Apps/IV300-Converter).',
        command: 'unzip IV300-Converter.zip -d ~/Apps/IV300-Converter',
      },
      {
        num: '03',
        title: 'Run IV300 Converter',
        detail:
          'Launch directly with Python 3. It automatically probes POSIX RAM limits, HiDPI scaling, and available hardware encoders (NVENC / VAAPI / QSV / AMF).',
        command: 'cd ~/Apps/IV300-Converter && python3 IV300Converter.pyw',
      },
    ],
    note:
      'If a headless or Wayland setup skips custom DPI, the interface keeps a safe minimum 760×540 window size with full scrolling.',
  },
];

function PlatformIcon({ id, className = 'w-4 h-4' }: { id: GuidePlatformId; className?: string }) {
  if (id === 'android') return <Smartphone className={className} strokeWidth={1.75} aria-hidden="true" />;
  if (id === 'windows') return <Monitor className={className} strokeWidth={1.75} aria-hidden="true" />;
  if (id === 'macos') return <Laptop className={className} strokeWidth={1.75} aria-hidden="true" />;
  return <Terminal className={className} strokeWidth={1.75} aria-hidden="true" />;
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
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});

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

  return (
    <section id="files" className="sony-panel aero-panel-hover p-4 sm:p-6 lg:p-8 space-y-6">
      {/* Section Header + Platform Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b theme-border pb-4">
          <div className="space-y-1">
            <h2 className="font-display text-lg sm:text-2xl font-bold tracking-[-0.02em] theme-text-primary">
              Installation Guide
            </h2>
            <p className="text-xs sm:text-sm theme-text-secondary">
              Step-by-step setup and live previews for every supported phone, tablet, laptop, and PC.
              {githubUrl && (
                <>
                  {' '}
                  <a
                    href={githubUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 theme-accent-text hover:underline whitespace-nowrap"
                  >
                    View source on GitHub
                    <ExternalLink className="w-3 h-3" strokeWidth={1.85} aria-hidden="true" />
                  </a>
                </>
              )}
            </p>
          </div>

        <div
          role="tablist"
          aria-label="Select device platform"
          className="relative grid grid-cols-4 border theme-border rounded-[8px] p-1 shrink-0 w-full sm:w-auto"
          style={{ backgroundColor: 'var(--app-surface-raised)' }}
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
                className={`relative inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-4 py-2 text-[10px] sm:text-[11px] font-medium tracking-[0.06em] uppercase whitespace-nowrap shrink-0 cursor-pointer transition-colors rounded-[6px] min-h-[40px] ${
                  isActive ? 'theme-text-primary font-semibold' : 'theme-text-secondary hover:theme-text-primary'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="guide-platform-active"
                    transition={AERO_SPRING}
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 rounded-[6px]"
                    style={{
                      backgroundColor: 'rgba(var(--accent-rgb), 0.18)',
                      boxShadow: 'inset 0 0 0 1px var(--accent-color)',
                    }}
                  />
                )}
                <PlatformIcon id={p.id} className="relative z-10 w-3.5 h-3.5 hidden sm:inline" />
                <span className="relative z-10">{p.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Platform Preview + Numbered Install Steps */}
      <AnimatePresence mode="wait">
        <motion.div
          key={active.id}
          role="tabpanel"
          initial={canAnimate ? { opacity: 0, y: 18, scale: 0.99 } : false}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={canAnimate ? { opacity: 0, y: -12, scale: 0.99 } : undefined}
          transition={{ duration: 0.34, ease: AERO_EASE }}
          className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch"
        >
          {/* Left: High-Fidelity 16:9 Device Preview */}
          <div className="lg:col-span-6 flex flex-col justify-between gap-3">
            <TelemetryStage3D maxTilt={5} className="w-full">
              <div
                className="relative aspect-video w-full overflow-hidden rounded-[10px] border theme-border"
                style={{ backgroundColor: 'var(--app-surface-raised)' }}
              >
                {!imgErrors[active.id] ? (
                  <img
                    src={active.image}
                    alt={active.imageAlt}
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setImgErrors((prev) => ({ ...prev, [active.id]: true }))
                    }
                    className="h-full w-full object-cover"
                    loading="lazy"
                  />
                ) : (
                  <div className="h-full w-full flex flex-col items-center justify-center gap-3 p-6 text-center">
                    <PlatformIcon id={active.id} className="w-10 h-10 theme-accent-text" />
                    <div className="font-display text-lg font-bold theme-text-primary">
                      {active.label} Preview
                    </div>
                    <div className="text-xs theme-text-secondary max-w-xs">
                      {active.caption}
                    </div>
                  </div>
                )}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/80 via-black/35 to-transparent"
                />
                <div className="pointer-events-none absolute inset-x-3 sm:inset-x-4 bottom-2.5 sm:bottom-3 flex items-end justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] sm:text-xs font-medium text-white truncate">
                      {active.label} — {active.subtitle}
                    </div>
                    <div className="text-[10px] font-mono text-slate-300 truncate">
                      {active.compatibility}
                    </div>
                  </div>
                </div>
              </div>
            </TelemetryStage3D>

            <p className="text-xs theme-text-secondary leading-relaxed">
              {active.caption}
            </p>

            {active.download && (
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <span className="sony-btn-primary-wrap">
                  <a
                    href={active.download.href}
                    download={active.download.filename}
                    onClick={(e) =>
                      onDownload(e, active.download!.href, active.download!.filename)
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
                    download={active.download.secondaryFilename}
                    onClick={(e) =>
                      onDownload(
                        e,
                        active.download!.secondaryHref!,
                        active.download!.secondaryFilename!
                      )
                    }
                    className="sony-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-[10px] tracking-[0.09em] uppercase whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5 theme-accent-text" aria-hidden="true" />
                    {active.download.secondaryLabel}
                  </a>
                )}
              </div>
            )}
          </div>

          {/* Right: Clean Numbered Setup Steps with Copyable Commands */}
          <div className="lg:col-span-6 flex flex-col justify-between gap-4">
            <ol className="divide-y theme-border">
              {active.steps.map((step, idx) => {
                const isCopied = step.command && copiedCmd === step.command;
                return (
                  <motion.li
                    key={step.num}
                    initial={canAnimate ? { opacity: 0, x: 14 } : false}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{
                      duration: 0.34,
                      delay: idx * 0.06,
                      ease: AERO_EASE,
                    }}
                    className="py-3.5 first:pt-0 last:pb-0 space-y-2"
                  >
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
                  </motion.li>
                );
              })}
            </ol>

            <p className="text-[11px] theme-text-secondary border-t theme-border pt-3 leading-relaxed">
              {active.note}
            </p>
          </div>
        </motion.div>
      </AnimatePresence>

      {/* Quick All-Device Thumbnail Strip (Jump directly to any device) */}
      <div className="pt-4 border-t theme-border grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {PLATFORM_GUIDES.map((p) => {
          const isActive = p.id === selectedId;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                void playPs5Sound('select');
                setSelectedId(p.id);
              }}
              className="group text-left rounded-[8px] border overflow-hidden cursor-pointer transition-all duration-200 focus-visible:outline focus-visible:outline-2"
              style={{
                borderColor: isActive ? 'var(--accent-color)' : 'var(--app-border)',
                backgroundColor: isActive
                  ? 'rgba(var(--accent-rgb), 0.10)'
                  : 'var(--app-surface-raised)',
              }}
            >
              <div className="aspect-video w-full overflow-hidden">
                {!imgErrors[p.id] ? (
                  <img
                    src={p.image}
                    alt={`${p.label} quick preview`}
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setImgErrors((prev) => ({ ...prev, [p.id]: true }))
                    }
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    loading="lazy"
                  />
                ) : (
                  <div className="h-full w-full flex items-center justify-center">
                    <PlatformIcon id={p.id} className="w-6 h-6 theme-accent-text" />
                  </div>
                )}
              </div>
              <div className="px-2.5 py-2 flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium theme-text-primary truncate">
                  {p.label}
                </span>
                <span className="text-[9.5px] font-mono theme-text-secondary truncate">
                  {p.id === 'android'
                    ? 'APK'
                    : p.id === 'windows'
                    ? 'EXE/MSI'
                    : p.id === 'macos'
                    ? 'Brew'
                    : 'APT/DNF'}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
