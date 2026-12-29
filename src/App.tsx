import { type ChangeEvent, type MouseEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  Check,
  ChevronDown,
  Command,
  Copy,
  Download,
  ExternalLink,
  Laptop,
  Maximize2,
  Monitor,
  Play,
  RotateCcw,
  Settings,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AndroidApkPreview } from './components/AndroidApkPreview';
import { BatchPlexParser } from './components/BatchPlexParser';
import {
  type BatchQueueItem,
  BatchQueueTable,
  getEncoderThroughputBytesPerSec,
  INITIAL_QUEUE,
} from './components/BatchQueueTable';
import { CommandPalette, type PaletteCommand } from './components/CommandPalette';
import { CrystalBackdrop } from './components/CrystalBackdrop';
import { HardwareCapabilityPanel } from './components/HardwareCapabilityPanel';
import { InstallationGuide } from './components/InstallationGuide';
import { WhatsNewModal } from './components/WhatsNewModal';
import {
  AERO_EASE,
  AERO_SHEET_SPRING,
  AERO_SNAPPY_SPRING,
  AeroClipReveal,
  ContourTrackDivider,
  KineticHeroTitle,
  KineticLineReveal,
  MagneticWrap,
  ScrollScrubBand,
  ScrollTelemetryRail,
  SectionHeaderEditorial,
  VelocityTicker,
} from './components/KineticMotion';
import { type LegalTab, LegalModal } from './components/LegalModal';
import { ProfileTemplateCard } from './components/ProfileTemplateCard';
import { SmoothQualitySlider } from './components/SmoothQualitySlider';
import { SubtitleValidatorPanel } from './components/SubtitleValidatorPanel';
import { SurroundMeterPanel } from './components/SurroundMeterPanel';
import { ThemePerformanceSettings } from './components/ThemePerformanceSettings';
import {
  buildProfileTemplate,
  downloadProfileTemplate,
  parseProfileTemplateJson,
} from './utils/profileTemplate';
import { VfdPanel } from './components/VfdPanel';
import {
  XmbAudioIcon,
  XmbFolderIcon,
  XmbOptionSatelliteIcon,
  XmbOutputIcon,
  XmbSubtitlesIcon,
  XmbVideoIcon,
} from './components/XmbIcons';
import { useThemePerf } from './context/ThemePerfContext';
import {
  downloadVerifiedArtifact,
  triggerBlobDownload,
} from './utils/downloadArtifact';
import {
  buildPipelinePreview,
  computeTargetDimensions,
  DEFAULT_CONFIG,
  type WorkbenchConfig,
} from './utils/iv300Logic';
import {
  loadBatchQueue,
  loadDesktopConfig,
  saveBatchQueue,
  saveDesktopConfig,
} from './utils/localPrefs';
import {
  isPs5SfxEnabled,
  playPs5Sound,
  preloadPs5Audio,
  setPs5SfxEnabled,
} from './utils/ps5Audio';

const GITHUB_REPO_URL = 'https://github.com/ItachiCanCode/IV300-converter-';
const GITHUB_RELEASES_URL = `${GITHUB_REPO_URL}/releases`;

type XmbTab = 'Video' | 'Audio' | 'Subtitles' | 'Output' | 'Queue' | 'Pipeline';
type PreviewMode = 'android' | 'desktop';

interface DownloadDropdownItem {
  label: string;
  meta: string;
  href: string;
  filename: string;
  external?: boolean;
}

const ANDROID_APK_URL = `${GITHUB_RELEASES_URL}/download/v2.7.0/IV300-Converter-v2.7.0-universal-debug.apk`;

const DESKTOP_DOWNLOAD_ITEMS: readonly DownloadDropdownItem[] = [
  {
    label: 'Windows Setup (.exe) — v2.7.0',
    meta: 'GitHub Release · x64 Installer',
    href: `${GITHUB_RELEASES_URL}/download/v2.7.0/IV300%20Converter-2.7.0-win-x64-Setup.exe`,
    filename: 'IV300 Converter-2.7.0-win-x64-Setup.exe',
    external: true,
  },
  {
    label: 'Windows MSI (.msi) — v2.7.0',
    meta: 'GitHub Release · x64 Enterprise',
    href: `${GITHUB_RELEASES_URL}/download/v2.7.0/IV300%20Converter-2.7.0-win-x64.msi`,
    filename: 'IV300 Converter-2.7.0-win-x64.msi',
    external: true,
  },
  {
    label: 'Linux AppImage — v2.7.0',
    meta: 'GitHub Release · x86_64',
    href: `${GITHUB_RELEASES_URL}/download/v2.7.0/IV300%20Converter-2.7.0-linux-x86_64.AppImage`,
    filename: 'IV300 Converter-2.7.0-linux-x86_64.AppImage',
    external: true,
  },
  {
    label: 'Linux Debian (.deb) — v2.7.0',
    meta: 'GitHub Release · amd64',
    href: `${GITHUB_RELEASES_URL}/download/v2.7.0/IV300%20Converter-2.7.0-linux-amd64.deb`,
    filename: 'IV300 Converter-2.7.0-linux-amd64.deb',
    external: true,
  },
  {
    label: 'Desktop Source ZIP (v2.7.0)',
    meta: 'Python / Qt 6 · macOS / Source',
    href: './downloads/IV300-Converter.zip',
    filename: 'IV300-Converter.zip',
  },
];

const XMB_TABS: readonly {
  id: XmbTab;
  label: string;
  Icon: typeof XmbVideoIcon;
}[] = [
  { id: 'Video', label: 'Video', Icon: XmbVideoIcon },
  { id: 'Audio', label: 'Audio', Icon: XmbAudioIcon },
  { id: 'Subtitles', label: 'Subtitles', Icon: XmbSubtitlesIcon },
  { id: 'Output', label: 'Output', Icon: XmbOutputIcon },
  { id: 'Queue', label: 'Queue', Icon: XmbOptionSatelliteIcon },
  { id: 'Pipeline', label: 'Pipeline', Icon: XmbFolderIcon },
];

const CINEMA_PRESETS: readonly {
  id: string;
  label: string;
  description: string;
  patch: Partial<WorkbenchConfig>;
}[] = [
  {
    id: 'fast-usb',
    label: 'Fast USB',
    description: 'NVENC Fast · CQ 22 · AC-3 448k',
    patch: {
      encoder: 'NVIDIA NVENC',
      preset: 'Fast',
      quality: 22,
      tonemapHdr: false,
      deinterlace: false,
      sharpen: false,
      audioMode: 'Convert',
      audioFormat: 'Dolby Digital',
      audioBitrate: 'Standard',
      nightMode: false,
      bassBoost: false,
      dialogueBoost: 'Off',
      subtitleMode: 'Keep + Add external',
    },
  },
  {
    id: 'hdr-archival',
    label: 'HDR Archival',
    description: 'NVENC Best · CQ 18 · HDR→SDR',
    patch: {
      encoder: 'NVIDIA NVENC',
      preset: 'Best',
      quality: 18,
      tonemapHdr: true,
      sharpen: true,
      audioMode: 'Convert and keep the original',
      audioFormat: 'Dolby Digital Plus',
      audioBitrate: 'Maximum',
      subtitleMode: 'Keep + Add external',
    },
  },
  {
    id: 'late-night',
    label: 'Late Night',
    description: 'Night DRC · Dialogue +6 dB',
    patch: {
      audioMode: 'Convert',
      audioFormat: 'Dolby Digital',
      dialogueBoost: '+6 dB',
      nightMode: true,
      bassBoost: false,
    },
  },
  {
    id: 'dts-cinema',
    label: 'DTS Cinema',
    description: 'DTS 1536k · Cinema 5.1 · Bass',
    patch: {
      audioMode: 'Convert',
      audioFormat: 'DTS',
      audioBitrate: 'Maximum',
      upmixMode: 'Cinema 5.1',
      bassBoost: true,
      nightMode: false,
      dialogueBoost: 'Off',
    },
  },
  {
    id: 'cpu-safe',
    label: 'CPU Safe',
    description: 'x264 Balanced · CRF 20',
    patch: {
      encoder: 'CPU x264',
      preset: 'Balanced',
      quality: 20,
      tonemapHdr: true,
      subtitleMode: 'Keep + Add external',
    },
  },
];

const SAMPLE_FILENAMES: readonly { label: string; value: string }[] = [
  {
    label: 'Inception',
    value: 'Inception.2010.2160p.UHD.BluRay.x265.HDR.DTS-HD.MA.5.1.mkv',
  },
  {
    label: '2001 A Space Odyssey',
    value: '2001.A.Space.Odyssey.1968.2160p.UHD.BluRay.HEVC.10bit.HDR.mkv',
  },
  {
    label: 'Blade Runner 2049',
    value: 'Blade.Runner.2049.2017.2160p.WEB-DL.DDP5.1.Atmos.DV.HDR.mkv',
  },
  {
    label: 'Breaking Bad',
    value: 'Breaking.Bad.S05E14.Ozymandias.1080p.BluRay.x265.AC3.5.1.mkv',
  },
  {
    label: 'Doctor Who',
    value: 'Doctor.Who.2005.S04E08.Silence.in.the.Library.720p.WEB-DL.mkv',
  },
  {
    label: 'Spider-Man',
    value: 'Spider-Man.No.Way.Home.2021.2160p.BluRay.x265.HDR10+.TrueHD.mkv',
  },
];

const VERIFIED_ARCHIVES = [
  {
    title: 'IV300-Converter.zip',
    badge: 'v2.7.0',
    desc: 'Python / Qt 6 Desktop source bundle with FFmpeg pipeline engine, tests, and build scripts.',
    href: './downloads/IV300-Converter.zip',
    filename: 'IV300-Converter.zip',
    sha256: '3022a49bcd051d2b…',
  },
  {
    title: 'SHA256SUMS.txt',
    badge: 'Checksums',
    desc: 'Signed checksum manifest matching every archive served directly from this site.',
    href: './downloads/SHA256SUMS.txt',
    filename: 'SHA256SUMS.txt',
    sha256: 'Verified manifest',
  },
] as const;

interface DownloadState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  filename: string;
  message: string;
  objectUrl?: string;
  sha256?: string;
  progressPct?: number;
}

function copyText(text: string, onSuccess: () => void): void {
  const fallback = () => {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      if (document.execCommand('copy')) onSuccess();
      document.body.removeChild(ta);
    } catch {
      // Clipboard unavailable
    }
  };
  if (navigator.clipboard?.writeText) {
    void navigator.clipboard.writeText(text).then(onSuccess).catch(fallback);
  } else {
    fallback();
  }
}

function SegmentedChoice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly T[];
  onChange: (next: T) => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="text-[11px] font-medium theme-text-secondary">{label}</div>
      <div className="flex flex-wrap gap-1.5">
        {options.map((opt) => {
          const active = value === opt;
          return (
            <button
              key={opt}
              type="button"
              onClick={() => {
                void playPs5Sound('select');
                onChange(opt);
              }}
              className={`px-3 py-1.5 rounded-[8px] text-[11px] font-medium border transition-[background-color,border-color,color,transform] duration-200 cursor-pointer active:scale-[0.97] ${
                active
                  ? 'bg-white text-[#040507] border-white font-semibold'
                  : 'bg-white/[0.04] theme-text-secondary border-white/12 hover:bg-white/[0.08] hover:theme-text-primary'
              }`}
            >
              {opt}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => {
        void playPs5Sound('select');
        onChange(!checked);
      }}
      className="w-full flex items-center justify-between gap-3 rounded-[12px] border border-white/12 bg-white/[0.03] px-3.5 py-2.5 text-left hover:bg-white/[0.06] transition-colors cursor-pointer"
    >
      <div className="min-w-0">
        <div className="text-[12px] font-medium theme-text-primary">{label}</div>
        <div className="text-[11px] theme-text-muted leading-snug">{description}</div>
      </div>
      <span
        aria-hidden="true"
        className={`relative shrink-0 w-9 h-5 rounded-full border transition-colors duration-200 ${
          checked ? 'bg-white border-white' : 'bg-white/10 border-white/20'
        }`}
      >
        <span
          className={`absolute top-0.5 w-3.5 h-3.5 rounded-full transition-transform duration-200 ${
            checked ? 'translate-x-[18px] bg-[#040507]' : 'translate-x-0.5 bg-white/80'
          }`}
        />
      </span>
    </button>
  );
}

function VersionDownloadDropdown({
  label,
  items,
  variant = 'secondary',
  align = 'right',
  onDownload,
  icon = 'smartphone',
}: {
  label: string;
  items: readonly DownloadDropdownItem[];
  variant?: 'primary' | 'secondary';
  align?: 'left' | 'right';
  onDownload: (e: MouseEvent<HTMLAnchorElement>, href: string, filename: string) => void;
  icon?: 'smartphone' | 'monitor';
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: globalThis.MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const btnClass =
    variant === 'primary'
      ? 'sony-btn-primary inline-flex items-center gap-2 px-4 py-2 text-[12px] whitespace-nowrap cursor-pointer'
      : 'sony-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 text-[12px] whitespace-nowrap cursor-pointer';

  return (
    <div ref={rootRef} className="relative inline-flex">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => {
          void playPs5Sound('nav');
          setOpen((v) => !v);
        }}
        className={btnClass}
      >
        {icon === 'smartphone' ? (
          <Smartphone className="w-3.5 h-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
        ) : (
          <Monitor className="w-3.5 h-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
        )}
        <span>{label}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 opacity-80 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            initial={{ opacity: 0, y: 6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.97 }}
            transition={{ duration: 0.16, ease: AERO_EASE }}
            className={`absolute top-full mt-2 z-50 w-72 sony-panel p-1.5 shadow-2xl ${
              align === 'left' ? 'left-0' : 'right-0'
            }`}
          >
            {items.map((item) => {
              const isExternal = Boolean(item.external);
              return (
                <a
                  key={item.label}
                  role="menuitem"
                  href={item.href}
                  download={isExternal ? undefined : item.filename}
                  target={isExternal ? '_blank' : undefined}
                  rel={isExternal ? 'noopener noreferrer' : undefined}
                  onClick={(e) => {
                    setOpen(false);
                    if (isExternal) {
                      void playPs5Sound('select');
                      return;
                    }
                    onDownload(e, item.href, item.filename);
                  }}
                  className="flex items-start justify-between gap-2.5 rounded-[12px] px-3 py-2.5 hover:bg-white/[0.08] transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-[12px] font-semibold theme-text-primary leading-snug">
                      {item.label}
                    </div>
                    <div className="text-[11px] theme-text-muted leading-snug mt-0.5">
                      {item.meta}
                    </div>
                  </div>
                  {isExternal ? (
                    <ExternalLink className="w-3.5 h-3.5 theme-text-muted shrink-0 mt-0.5" aria-hidden="true" />
                  ) : (
                    <Download className="w-3.5 h-3.5 theme-accent-text shrink-0 mt-0.5" aria-hidden="true" />
                  )}
                </a>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function App() {
  const { watchdogToast, dismissWatchdogToast } = useThemePerf();
  const [sfxEnabled, setSfxEnabled] = useState(() => isPs5SfxEnabled());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [legalModal, setLegalModal] = useState<{ open: boolean; tab: LegalTab }>({
    open: false,
    tab: 'license',
  });

  const isElectronApp = useMemo(
    () => typeof window !== 'undefined' && Boolean(window.iv300Desktop?.isElectron),
    []
  );
  const [electronShowOverview, setElectronShowOverview] = useState(false);

  // Live Preview modal (Android APK / Desktop Studio) — opens full-bleed on boot in Electron
  const [previewOpen, setPreviewOpen] = useState(
    () => typeof window !== 'undefined' && Boolean(window.iv300Desktop?.isElectron)
  );
  const [previewMode, setPreviewMode] = useState<PreviewMode>(() =>
    typeof window !== 'undefined' && window.iv300Desktop?.isElectron ? 'android' : 'desktop'
  );
  const [xmbTab, setXmbTab] = useState<XmbTab>('Video');
  const isFullBleedElectron = isElectronApp && !electronShowOverview && previewOpen;
  const [config, setConfig] = useState<WorkbenchConfig>(() => loadDesktopConfig(DEFAULT_CONFIG));
  const [queueItems, setQueueItems] = useState<BatchQueueItem[]>(() =>
    loadBatchQueue(INITIAL_QUEUE)
  );
  const [isSimulating, setIsSimulating] = useState(true);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const profileFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    saveDesktopConfig(config);
  }, [config]);

  useEffect(() => {
    saveBatchQueue(queueItems);
  }, [queueItems]);

  // Plex / Library naming parser
  const [sampleInput, setSampleInput] = useState(SAMPLE_FILENAMES[0].value);

  // Download feedback bar
  const [downloadState, setDownloadState] = useState<DownloadState>({
    status: 'idle',
    filename: '',
    message: '',
  });

  useEffect(() => {
    return preloadPs5Audio();
  }, []);

  // Keyboard shortcuts: Ctrl/Cmd+K opens Command Palette; Esc closes overlays; 1-6 switch XMB tabs
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F11' && isElectronApp) {
        e.preventDefault();
        void window.iv300Desktop?.controlWindow('toggle-fullscreen');
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        void playPs5Sound('select');
        setPaletteOpen((v) => !v);
        return;
      }

      if (e.key === 'Escape') {
        if (paletteOpen) {
          setPaletteOpen(false);
          return;
        }
        if (whatsNewOpen) {
          setWhatsNewOpen(false);
          return;
        }
        if (settingsOpen) {
          setSettingsOpen(false);
          return;
        }
        if (legalModal.open) {
          setLegalModal((p) => ({ ...p, open: false }));
          return;
        }
        if (previewOpen && !isFullBleedElectron) {
          setPreviewOpen(false);
          return;
        }
        return;
      }

      if (!previewOpen || previewMode !== 'desktop' || settingsOpen || legalModal.open || paletteOpen || whatsNewOpen) return;
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isTyping || e.metaKey || e.ctrlKey || e.altKey) return;

      const idx = Number.parseInt(e.key, 10) - 1;
      if (idx >= 0 && idx < XMB_TABS.length) {
        void playPs5Sound('nav');
        setXmbTab(XMB_TABS[idx].id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewOpen, previewMode, settingsOpen, legalModal.open, paletteOpen, whatsNewOpen, isFullBleedElectron]);

  // Lock body scroll when any modal is open
  useEffect(() => {
    const anyOpen = previewOpen || settingsOpen || legalModal.open;
    if (!anyOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [previewOpen, settingsOpen, legalModal.open]);

  const handleToggleSfx = useCallback(() => {
    const next = setPs5SfxEnabled(!sfxEnabled);
    setSfxEnabled(next);
  }, [sfxEnabled]);

  const handleVerifiedDownload = useCallback(
    (e: MouseEvent<HTMLAnchorElement>, href: string, filename: string) => {
      e.preventDefault();
      void playPs5Sound('start');
      setDownloadState({
        status: 'loading',
        filename,
        message: `Verifying ${filename}…`,
        progressPct: 12,
      });

      void downloadVerifiedArtifact(href, filename, (loaded, total) => {
        const pct = total && total > 0 ? Math.min(99, Math.round((loaded / total) * 100)) : 55;
        setDownloadState((prev) =>
          prev.status === 'loading' ? { ...prev, progressPct: pct } : prev
        );
      })
        .then((res) => {
          void playPs5Sound('complete');
          setDownloadState({
            status: 'ready',
            filename: res.filename,
            message: res.message,
            objectUrl: res.objectUrl,
            sha256: res.sha256,
            progressPct: 100,
          });
        })
        .catch((err: unknown) => {
          void playPs5Sound('error');
          setDownloadState({
            status: 'error',
            filename,
            message: err instanceof Error ? err.message : `Unable to download ${filename}`,
          });
        });
    },
    []
  );

  const openPreview = useCallback((mode: PreviewMode) => {
    void playPs5Sound('select');
    setElectronShowOverview(false);
    setPreviewMode(mode);
    setPreviewOpen(true);
  }, []);

  const pipelines = useMemo(() => buildPipelinePreview(config), [config]);
  const primaryPipeline = useMemo(
    () => pipelines.find((p) => p.available) ?? pipelines[pipelines.length - 1],
    [pipelines]
  );
  const targetDims = useMemo(
    () => computeTargetDimensions(config.srcWidth, config.srcHeight, config.scaleMode),
    [config.srcWidth, config.srcHeight, config.scaleMode]
  );

  const audioSummary = useMemo(() => {
    if (config.audioMode === 'Keep original') return 'Audio Copy';
    const shortFmt =
      config.audioFormat === 'Dolby Digital'
        ? 'AC-3'
        : config.audioFormat === 'Dolby Digital Plus'
        ? 'E-AC-3'
        : 'DTS';
    return `${shortFmt} 5.1 · ${config.audioBitrate}`;
  }, [config.audioMode, config.audioFormat, config.audioBitrate]);

  const patchConfig = useCallback(<K extends keyof WorkbenchConfig>(key: K, value: WorkbenchConfig[K]) => {
    setActivePresetId(null);
    setConfig((prev) => ({ ...prev, [key]: value }));
  }, []);

  const applyCinemaPreset = useCallback((presetId: string, patch: Partial<WorkbenchConfig>) => {
    void playPs5Sound('select');
    setActivePresetId(presetId);
    setConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleImportProfileFile = useCallback((e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const res = parseProfileTemplateJson(text);
      if (res.ok) {
        void playPs5Sound('complete');
        setActivePresetId(null);
        setConfig(res.config);
        setDownloadState({
          status: 'ready',
          filename: file.name,
          message: `Imported profile "${res.name}" from ${file.name}`,
        });
      } else {
        void playPs5Sound('error');
        setDownloadState({
          status: 'error',
          filename: file.name,
          message: res.error,
        });
      }
    };
    reader.readAsText(file, 'utf-8');
  }, []);

  const paletteCommands = useMemo<PaletteCommand[]>(() => {
    const jump = (id: string) => {
      if (isElectronApp) setElectronShowOverview(true);
      setPreviewOpen(false);
      window.setTimeout(() => {
        document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
      }, 40);
    };
    return [
      ...XMB_TABS.map(({ id, label }, i) => ({
        id: `tab-${id}`,
        group: 'Desktop Studio Tab',
        label: `Open ${label} tab`,
        hint: String(i + 1),
        run: () => {
          setElectronShowOverview(false);
          setPreviewMode('desktop');
          setPreviewOpen(true);
          setXmbTab(id);
        },
      })),
      ...CINEMA_PRESETS.map((p) => ({
        id: `preset-${p.id}`,
        group: 'Cinema Preset',
        label: `Apply ${p.label} preset`,
        hint: p.description,
        run: () => {
          setElectronShowOverview(false);
          setPreviewMode('desktop');
          setPreviewOpen(true);
          applyCinemaPreset(p.id, p.patch);
        },
      })),
      {
        id: 'action-export-json',
        group: 'Actions',
        label: 'Export FFmpeg JSON Profile',
        hint: '.iv300.json',
        run: () => {
          const tpl = buildProfileTemplate(config);
          const bridge = typeof window !== 'undefined' ? window.iv300Desktop : undefined;
          if (bridge?.isElectron) {
            const suggestedName = `iv300-${tpl.target.videoCodec}-profile.iv300.json`;
            void bridge
              .exportFile({
                suggestedName,
                content: JSON.stringify(tpl, null, 2),
                extension: '.json',
              })
              .then((res) => {
                if (!res.canceled && res.savedPath) {
                  setDownloadState({
                    status: 'ready',
                    filename: res.savedPath,
                    message: `Exported JSON profile template: ${res.savedPath}`,
                  });
                }
              });
            return;
          }
          const filename = downloadProfileTemplate(tpl);
          setDownloadState({
            status: 'ready',
            filename,
            message: `Exported JSON profile template: ${filename}`,
          });
        },
      },
      {
        id: 'action-import-json',
        group: 'Actions',
        label: 'Import FFmpeg JSON Profile',
        hint: 'Load .iv300.json',
        run: () => profileFileInputRef.current?.click(),
      },
      {
        id: 'action-toggle-sim',
        group: 'Actions',
        label: isSimulating ? 'Pause VFD & Queue Simulation' : 'Resume VFD & Queue Simulation',
        run: () => setIsSimulating((v) => !v),
      },
      {
        id: 'action-whats-new',
        group: 'Release',
        label: "Open What's New in v2.7.0",
        hint: 'Changelog',
        run: () => setWhatsNewOpen(true),
      },
      {
        id: 'action-android',
        group: 'Preview',
        label: 'Open Android Preview',
        run: () => {
          setElectronShowOverview(false);
          setPreviewMode('android');
          setPreviewOpen(true);
        },
      },
      {
        id: 'action-settings',
        group: 'Preferences',
        label: 'Open Appearance & Performance Settings',
        run: () => setSettingsOpen(true),
      },
      { id: 'nav-plex', group: 'Navigate', label: 'Jump to Batch Library Parser', run: () => jump('plex') },
      { id: 'nav-diag', group: 'Navigate', label: 'Jump to Compatibility Diagnostics', run: () => jump('diagnostics') },
      { id: 'nav-files', group: 'Navigate', label: 'Jump to Downloads & Install Guides', run: () => jump('files') },
    ];
  }, [applyCinemaPreset, config, isElectronApp, isSimulating]);

  const hasConvertingQueueItem = queueItems.some((it) => it.status === 'converting');
  const throughputBps = useMemo(
    () => getEncoderThroughputBytesPerSec(config, primaryPipeline.name),
    [config, primaryPipeline.name]
  );

  // Advance active batch queue item across all Desktop Studio tabs
  useEffect(() => {
    if (!previewOpen || previewMode !== 'desktop' || !isSimulating || !hasConvertingQueueItem) {
      return;
    }
    const timer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setQueueItems((prev) => {
        const idx = prev.findIndex((it) => it.status === 'converting');
        if (idx === -1) return prev;
        const active = prev[idx];
        const mb = 1024 * 1024;
        const deltaPct = Math.min(
          4.5,
          Math.max(0.45, ((throughputBps * 1.65) / Math.max(250 * mb, active.sizeBytes)) * 100)
        );
        const nextPct = active.progress + deltaPct;
        if (nextPct >= 100) {
          const updated = prev.map((it, i) =>
            i === idx ? { ...it, progress: 100, status: 'completed' as const } : it
          );
          const nextQueuedIdx = updated.findIndex((it) => it.status === 'queued');
          if (nextQueuedIdx !== -1) {
            updated[nextQueuedIdx] = { ...updated[nextQueuedIdx], status: 'converting' };
          } else {
            void playPs5Sound('complete');
          }
          return updated;
        }
        return prev.map((it, i) => (i === idx ? { ...it, progress: nextPct } : it));
      });
    }, 260);
    return () => window.clearInterval(timer);
  }, [previewOpen, previewMode, isSimulating, hasConvertingQueueItem, throughputBps]);

  // Electron native menu actions & tray status sync
  useEffect(() => {
    const bridge = typeof window !== 'undefined' ? window.iv300Desktop : undefined;
    if (!bridge?.isElectron) return;
    return bridge.onMenuAction((action) => {
      if (action === 'open-command-palette') {
        void playPs5Sound('select');
        setPaletteOpen(true);
      } else if (action === 'export-snapshot') {
        const tpl = buildProfileTemplate(config);
        void bridge
          .exportFile({
            suggestedName: `iv300-${tpl.target.videoCodec}-profile.iv300.json`,
            content: JSON.stringify(tpl, null, 2),
            extension: '.json',
          })
          .then((res) => {
            if (!res.canceled && res.savedPath) {
              setDownloadState({
                status: 'ready',
                filename: res.savedPath,
                message: `Saved profile template to ${res.savedPath}`,
              });
            }
          });
      } else if (action === 'open-downloads') {
        setElectronShowOverview(true);
        setPreviewOpen(false);
        window.setTimeout(() => {
          document.getElementById('files')?.scrollIntoView({ behavior: 'smooth' });
        }, 40);
      } else if (action === 'show-shortcuts') {
        setWhatsNewOpen(true);
      } else if (action === 'cycle-theme') {
        setSettingsOpen(true);
      } else if (action === 'new-batch') {
        setElectronShowOverview(false);
        setPreviewMode('desktop');
        setPreviewOpen(true);
        setXmbTab('Queue');
      } else if (action === 'focus-input') {
        setElectronShowOverview(true);
        setPreviewOpen(false);
        window.setTimeout(() => {
          document.getElementById('plex')?.scrollIntoView({ behavior: 'smooth' });
        }, 40);
      }
    });
  }, [config]);

  useEffect(() => {
    const bridge = typeof window !== 'undefined' ? window.iv300Desktop : undefined;
    if (!bridge?.isElectron) return;
    void bridge.setTrayState(hasConvertingQueueItem && isSimulating ? 'computing' : 'idle');
  }, [hasConvertingQueueItem, isSimulating]);

  const queueStatusLabel = useMemo(() => {
    if (queueItems.length === 0) return 'QUEUE EMPTY · READY';
    const activeIdx = queueItems.findIndex((it) => it.status === 'converting');
    if (activeIdx !== -1) {
      return `FILE ${activeIdx + 1} OF ${queueItems.length} · ${queueItems[activeIdx].progress.toFixed(0)}%`;
    }
    const doneCount = queueItems.filter((it) => it.status === 'completed').length;
    if (doneCount === queueItems.length) return `ALL ${queueItems.length} FILES COMPLETE`;
    return `${doneCount}/${queueItems.length} DONE · ${queueItems.length - doneCount} WAITING`;
  }, [queueItems]);

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen w-full relative overflow-x-clip">
        <CrystalBackdrop />

        {!isFullBleedElectron && (
          <>
        {/* Frosted Apple Top Navigation Bar */}
        <header className="sony-brushed-rail sticky top-0 z-40">
          <div className="max-w-6xl mx-auto safe-x h-14 sm:h-16 flex items-center justify-between gap-3">
            <a
              href="#top"
              className="inline-flex items-center gap-2.5 shrink-0 focus-visible:outline focus-visible:outline-1"
            >
              <img
                src="./icon-rounded.png"
                alt="IV300 Converter"
                className="w-7 h-7 sm:w-8 sm:h-8 rounded-[8px] object-cover border border-white/15"
              />
              <span className="font-display text-[15px] sm:text-[16px] font-semibold tracking-[-0.02em] theme-text-primary">
                IV300
              </span>
            </a>

            <nav aria-label="Primary" className="hidden md:flex items-center gap-6">
              <a href="#xmb" className="nav-aero-link">
                Preview
              </a>
              <a href="#plex" className="nav-aero-link">
                Parser
              </a>
              <a href="#diagnostics" className="nav-aero-link">
                Compatibility
              </a>
              <a href="#files" className="nav-aero-link">
                Downloads
              </a>
              <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="nav-aero-link inline-flex items-center gap-1"
              >
                GitHub
                <ExternalLink className="w-3 h-3 opacity-70" aria-hidden="true" />
              </a>
            </nav>

            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label={sfxEnabled ? 'Mute UI sounds' : 'Enable UI sounds'}
                onClick={handleToggleSfx}
                className="sony-btn-secondary w-8 h-8 inline-flex items-center justify-center cursor-pointer"
                title={sfxEnabled ? 'UI sounds on' : 'UI sounds muted'}
              >
                {sfxEnabled ? (
                  <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 opacity-60" aria-hidden="true" />
                )}
              </button>

              <a
                href={ANDROID_APK_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => void playPs5Sound('select')}
                className="inline-flex sony-btn-primary items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-1.5 sm:py-2 text-[11.5px] sm:text-[12px] whitespace-nowrap"
              >
                <Smartphone className="w-3.5 h-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                <span className="sm:hidden">APK v2.7</span>
                <span className="hidden sm:inline">Download APK</span>
              </a>

              <div className="hidden xl:inline-flex">
                <VersionDownloadDropdown
                  label="Desktop v2.7"
                  items={DESKTOP_DOWNLOAD_ITEMS}
                  variant="secondary"
                  onDownload={handleVerifiedDownload}
                  icon="monitor"
                />
              </div>

              {isElectronApp && (
                <button
                  type="button"
                  onClick={() => openPreview('desktop')}
                  className="sony-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-[11.5px] cursor-pointer whitespace-nowrap"
                >
                  <Laptop className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Studio</span>
                </button>
              )}

              <button
                type="button"
                aria-label="Open appearance and performance settings"
                onClick={() => {
                  void playPs5Sound('select');
                  setSettingsOpen(true);
                }}
                className="sony-btn-secondary w-8 h-8 inline-flex items-center justify-center cursor-pointer"
                title="Settings"
              >
                <Settings className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Mobile Quick-Jump Navigation Strip */}
          <nav
            aria-label="Mobile sections"
            className="md:hidden border-t border-white/[0.08] bg-black/50 overflow-x-auto no-scrollbar"
          >
            <div className="safe-x h-9 flex items-center justify-between gap-4 min-w-max text-[11.5px] font-medium text-[#BFC8D4]">
              <a href="#xmb" className="hover:text-white whitespace-nowrap py-1">
                Preview
              </a>
              <a href="#plex" className="hover:text-white whitespace-nowrap py-1">
                Parser
              </a>
              <a href="#diagnostics" className="hover:text-white whitespace-nowrap py-1">
                Compatibility
              </a>
              <a href="#files" className="hover:text-white whitespace-nowrap py-1">
                Downloads
              </a>
              <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-white whitespace-nowrap py-1 inline-flex items-center gap-1"
              >
                GitHub
                <ExternalLink className="w-2.5 h-2.5 opacity-70" aria-hidden="true" />
              </a>
            </div>
          </nav>

          <ScrollTelemetryRail />
        </header>

        <main id="top" className="relative z-10">
          {/* Centered Apple Keynote Hero */}
          <section className="relative w-full pt-12 pb-12 sm:pt-24 sm:pb-24 lg:pt-28 lg:pb-28 bg-transparent">
            <div className="max-w-4xl mx-auto safe-x flex flex-col items-center text-center gap-5 sm:gap-7">
              <KineticLineReveal delay={0.02}>
                <button
                  type="button"
                  onClick={() => {
                    void playPs5Sound('select');
                    setWhatsNewOpen(true);
                  }}
                  className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] hover:bg-white/[0.09] px-3 py-1 text-[12px] sm:text-[12.5px] font-medium tracking-[-0.01em] theme-text-secondary hover:theme-text-primary transition-colors cursor-pointer"
                >
                  <Sparkles className="w-3 h-3 theme-accent-text" aria-hidden="true" />
                  <span>IV300 Converter · v2.7.0 What&apos;s New</span>
                </button>
              </KineticLineReveal>

              <KineticHeroTitle />

              <KineticLineReveal delay={0.14}>
                <p className="text-[15px] sm:text-[19px] leading-[1.48] tracking-[-0.012em] theme-text-secondary max-w-2xl">
                  Convert 4K HDR HEVC movies into crystal-clear 1080p H.264 High@L4.1 with AC-3,
                  E-AC-3, or DTS 5.1 surround — tuned for HT-IV300 USB playback.
                </p>
              </KineticLineReveal>

              <KineticLineReveal delay={0.22}>
                <div className="w-full sm:w-auto flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-center gap-2.5 sm:gap-3 pt-1">
                  <MagneticWrap>
                    <a
                      href={ANDROID_APK_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => void playPs5Sound('select')}
                      className="sony-btn-primary w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-2 text-[12.5px] sm:text-[12px] whitespace-nowrap"
                    >
                      <Smartphone className="w-3.5 h-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                      <span>Download Android APK v2.7</span>
                    </a>
                  </MagneticWrap>
                  <MagneticWrap>
                    <VersionDownloadDropdown
                      label="Desktop v2.7 (Win / Linux)"
                      items={DESKTOP_DOWNLOAD_ITEMS}
                      variant="secondary"
                      align="left"
                      onDownload={handleVerifiedDownload}
                      icon="monitor"
                    />
                  </MagneticWrap>
                  <a
                    href="#xmb"
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-[13px] font-medium theme-accent-text hover:underline whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    Live Preview
                  </a>
                </div>
              </KineticLineReveal>
            </div>
          </section>

          <VelocityTicker />

          {/* Verified Download Status Banner */}
          <AnimatePresence>
            {downloadState.status !== 'idle' && (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.22, ease: AERO_EASE }}
                className="max-w-5xl mx-auto safe-x pt-6"
              >
                <div
                  role="status"
                  className={`sony-panel px-4 py-3 flex flex-wrap items-center justify-between gap-3 border ${
                    downloadState.status === 'error'
                      ? 'border-red-400/35'
                      : downloadState.status === 'ready'
                      ? 'border-white/25'
                      : 'border-white/15'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0 text-[12px]">
                    <ShieldCheck
                      className={`w-4 h-4 shrink-0 ${
                        downloadState.status === 'error' ? 'text-red-300' : 'theme-accent-text'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="theme-text-primary truncate">{downloadState.message}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {downloadState.status === 'ready' && downloadState.objectUrl && (
                      <button
                        type="button"
                        onClick={() => triggerBlobDownload(downloadState.objectUrl!, downloadState.filename)}
                        className="sony-btn-primary px-3 py-1 text-[11px] cursor-pointer"
                      >
                        Save Again
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label="Dismiss download status"
                      onClick={() =>
                        setDownloadState({ status: 'idle', filename: '', message: '' })
                      }
                      className="sony-btn-secondary w-7 h-7 inline-flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="max-w-5xl mx-auto safe-x py-12 sm:py-24 space-y-16 sm:space-y-28">
            {/* Section 1: Interactive Live Preview (Android APK + Desktop Studio) */}
            <AeroClipReveal>
              <section id="xmb" className="space-y-7 sm:space-y-10">
                <SectionHeaderEditorial
                  eyebrow="Interactive Preview"
                  title="Test both apps right here."
                  subtitle="Launch the Android v2.7 APK preview or the Electron v2.7 Desktop Studio with real-audio VFD feedback, 6-channel surround metering, batch queueing, and FFmpeg command output."
                />

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
                  <button
                    type="button"
                    onClick={() => openPreview('android')}
                    className="apple-glass-card group text-left p-5 sm:p-8 flex flex-col justify-between gap-5 sm:gap-6 cursor-pointer"
                  >
                    <div className="space-y-3">
                      <div className="w-11 h-11 rounded-[14px] border border-white/15 bg-white/[0.06] inline-flex items-center justify-center">
                        <Smartphone className="w-5 h-5 theme-text-primary" strokeWidth={1.75} aria-hidden="true" />
                      </div>
                      <h3 className="font-display text-[20px] sm:text-[22px] font-semibold tracking-[-0.025em] theme-text-primary">
                        Android Preview
                      </h3>
                      <p className="text-[13.5px] sm:text-[14px] leading-relaxed theme-text-secondary">
                        Explore the native Jetpack Compose phone and tablet interface with live
                        queue simulation, audio DSP settings, and library naming.
                      </p>
                    </div>
                    <span className="sony-btn-primary self-start inline-flex items-center gap-2 px-4 py-2 text-[12px]">
                      <Play className="w-3.5 h-3.5" aria-hidden="true" />
                      Open Android Preview
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openPreview('desktop')}
                    className="apple-glass-card group text-left p-5 sm:p-8 flex flex-col justify-between gap-5 sm:gap-6 cursor-pointer"
                  >
                    <div className="space-y-3">
                      <div className="w-11 h-11 rounded-[14px] border border-white/15 bg-white/[0.06] inline-flex items-center justify-center">
                        <Laptop className="w-5 h-5 theme-text-primary" strokeWidth={1.75} aria-hidden="true" />
                      </div>
                      <h3 className="font-display text-[20px] sm:text-[22px] font-semibold tracking-[-0.025em] theme-text-primary">
                        Desktop Studio
                      </h3>
                      <p className="text-[13.5px] sm:text-[14px] leading-relaxed theme-text-secondary">
                        Tune NVENC / x264 quality, test real audio on the VFD equalizer, meter
                        6-channel surround output, drop videos into the batch queue, and export
                        reusable JSON profiles.
                      </p>
                    </div>
                    <span className="sony-btn-secondary self-start inline-flex items-center gap-2 px-4 py-2 text-[12px]">
                      <Play className="w-3.5 h-3.5" aria-hidden="true" />
                      Open Desktop Studio
                    </span>
                  </button>
                </div>
              </section>
            </AeroClipReveal>

            <ContourTrackDivider variant="a" />

            {/* Section 2: Interactive Plex / Library Naming Parser */}
            <AeroClipReveal>
              <section id="plex" className="space-y-8 sm:space-y-10">
                <SectionHeaderEditorial
                  eyebrow="Library Parser"
                  title="Clean folders, automatically."
                  subtitle="Paste one or dozens of release filenames to preview exact Plex & HT-IV300 USB folder paths, check path safety, or export CSV and shell rename scripts."
                />

                <BatchPlexParser
                  samples={SAMPLE_FILENAMES}
                  sampleInput={sampleInput}
                  onSampleInputChange={setSampleInput}
                />
              </section>
            </AeroClipReveal>

            <ContourTrackDivider variant="b" />

            {/* Section 3: Hardware Capability Detection (NVENC + 16KB FFmpeg) */}
            <AeroClipReveal>
              <HardwareCapabilityPanel />
            </AeroClipReveal>

            <ContourTrackDivider variant="a" />

            {/* Section 4: Installation Guide (#files) */}
            <AeroClipReveal>
              <InstallationGuide
                onDownload={handleVerifiedDownload}
                githubUrl={GITHUB_RELEASES_URL}
              />
            </AeroClipReveal>

            <ContourTrackDivider variant="c" />

            {/* Section 4: Direct SHA-256 Verified Downloads */}
            <AeroClipReveal>
              <section id="files-verified" className="space-y-8">
                <SectionHeaderEditorial
                  eyebrow="Integrity"
                  title="Verified source & checksums."
                  subtitle="Every direct archive served here is verified in-browser against SHA256SUMS.txt before saving."
                />

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {VERIFIED_ARCHIVES.map((file) => (
                    <div
                      key={file.title}
                      className="apple-glass-subtle rounded-[20px] p-5 flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[12px] font-semibold theme-text-primary truncate">
                            {file.title}
                          </span>
                        </div>
                        <div className="font-mono text-[10.5px] theme-accent-text">
                          {file.badge}
                        </div>
                        <p className="text-[12.5px] leading-relaxed theme-text-secondary">
                          {file.desc}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                        <span className="font-mono text-[10px] theme-text-muted truncate">
                          {file.sha256}
                        </span>
                        <a
                          href={file.href}
                          download={file.filename}
                          onClick={(e) => handleVerifiedDownload(e, file.href, file.filename)}
                          className="sony-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] shrink-0"
                        >
                          <Download className="w-3 h-3" aria-hidden="true" />
                          Save
                        </a>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="apple-glass-subtle rounded-[18px] px-5 py-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-[12.5px] theme-text-secondary">
                    Latest GitHub release: v2.7.0 for Windows, Linux, and Android (Full FFmpeg 16KB).
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={`${GITHUB_RELEASES_URL}/tag/v2.7.0`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="sony-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[11.5px]"
                    >
                      v2.7.0 All Releases
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                    <a
                      href={`${GITHUB_RELEASES_URL}/download/v2.7.0/SHA256SUMS-electron.txt`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="sony-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[11.5px]"
                    >
                      Desktop SHA-256
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  </div>
                </div>
              </section>
            </AeroClipReveal>
          </div>

          <ScrollScrubBand />
        </main>

        {/* Quiet Apple Footer */}
        <footer className="relative z-10 max-w-5xl mx-auto safe-x py-10 flex flex-col sm:flex-row items-center justify-between gap-4 text-[12px] theme-text-muted">
          <div>IV300 Converter · Open-source MIT License · Local processing only</div>
          <div className="flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={() => {
                void playPs5Sound('select');
                setLegalModal({ open: true, tab: 'license' });
              }}
              className="hover:theme-text-primary transition-colors cursor-pointer"
            >
              MIT License
            </button>
            <button
              type="button"
              onClick={() => {
                void playPs5Sound('select');
                setLegalModal({ open: true, tab: 'terms' });
              }}
              className="hover:theme-text-primary transition-colors cursor-pointer"
            >
              Terms
            </button>
            <button
              type="button"
              onClick={() => {
                void playPs5Sound('select');
                setLegalModal({ open: true, tab: 'privacy' });
              }}
              className="hover:theme-text-primary transition-colors cursor-pointer"
            >
              Privacy
            </button>
            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:theme-text-primary transition-colors inline-flex items-center gap-1"
            >
              GitHub
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
          </div>
        </footer>
          </>
        )}

        {/* Live Preview Top-Layer Portal Modal (Full-bleed Desktop Studio when running inside Electron) */}
        {typeof document !== 'undefined' &&
          createPortal(
            <AnimatePresence>
              {previewOpen && (
                <motion.div
                  role={isFullBleedElectron ? 'region' : 'dialog'}
                  aria-modal={isFullBleedElectron ? undefined : true}
                  aria-label="IV300 Desktop Studio"
                  initial={{ opacity: isFullBleedElectron ? 1 : 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: isFullBleedElectron ? 0.12 : 0.2, ease: AERO_EASE }}
                  className={
                    isFullBleedElectron
                      ? 'fixed inset-0 z-30 flex flex-col bg-black/45 backdrop-blur-sm'
                      : 'fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-5 bg-black/85 backdrop-blur-md'
                  }
                  onClick={(e) => {
                    if (!isFullBleedElectron && e.target === e.currentTarget) {
                      void playPs5Sound('back');
                      setPreviewOpen(false);
                    }
                  }}
                >
                  <motion.div
                    initial={isFullBleedElectron ? { opacity: 1, scale: 1, y: 0 } : { opacity: 0, scale: 0.96, y: 16 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.97, y: 12 }}
                    transition={AERO_SHEET_SPRING}
                    className={
                      isFullBleedElectron
                        ? 'w-full h-full flex flex-col overflow-hidden bg-transparent'
                        : 'sony-panel w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden'
                    }
                  >
                    {/* Preview Modal Top Header */}
                    <div
                      className={`flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-white/12 ${
                        isFullBleedElectron && previewMode === 'android'
                          ? 'hidden'
                          : isFullBleedElectron
                            ? 'bg-[#07090e]/80 backdrop-blur-xl'
                            : 'bg-[#07090e]/95'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        {isFullBleedElectron && (
                          <div className="flex items-center gap-2 pr-2 mr-1 border-r border-white/12">
                            <img
                              src="./icon-rounded.png"
                              alt="IV300 Converter"
                              className="w-7 h-7 rounded-[8px] object-cover border border-white/15"
                            />
                            <span className="font-display text-[15px] font-semibold tracking-[-0.02em] theme-text-primary">
                              IV300
                            </span>
                            <span className="hidden sm:inline font-mono text-[10px] uppercase tracking-[0.08em] px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/12 theme-text-secondary">
                              Desktop Studio · v2.7.0
                            </span>
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            void playPs5Sound('select');
                            setPreviewMode('desktop');
                          }}
                          className={`relative px-3.5 py-1.5 rounded-[10px] text-[12px] font-medium cursor-pointer transition-colors ${
                            previewMode === 'desktop'
                              ? 'text-[#040507] font-semibold'
                              : 'theme-text-secondary hover:theme-text-primary'
                          }`}
                        >
                          {previewMode === 'desktop' && (
                            <motion.span
                              layoutId="preview-mode-pill"
                              transition={AERO_SNAPPY_SPRING}
                              className="absolute inset-0 rounded-[10px] bg-white"
                              aria-hidden="true"
                            />
                          )}
                          <span className="relative z-10 inline-flex items-center gap-1.5">
                            <Laptop className="w-3.5 h-3.5" aria-hidden="true" />
                            Desktop Studio
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            void playPs5Sound('select');
                            setPreviewMode('android');
                          }}
                          className={`relative px-3.5 py-1.5 rounded-[10px] text-[12px] font-medium cursor-pointer transition-colors ${
                            previewMode === 'android'
                              ? 'text-[#040507] font-semibold'
                              : 'theme-text-secondary hover:theme-text-primary'
                          }`}
                        >
                          {previewMode === 'android' && (
                            <motion.span
                              layoutId="preview-mode-pill"
                              transition={AERO_SNAPPY_SPRING}
                              className="absolute inset-0 rounded-[10px] bg-white"
                              aria-hidden="true"
                            />
                          )}
                          <span className="relative z-10 inline-flex items-center gap-1.5">
                            <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
                            Android APK
                          </span>
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        {previewMode === 'desktop' && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                void playPs5Sound('select');
                                setPaletteOpen(true);
                              }}
                              aria-label="Open command palette (Ctrl or Cmd + K)"
                              title="Command Palette (Ctrl/Cmd+K)"
                              className="sony-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] cursor-pointer"
                            >
                              <Command className="w-3 h-3" aria-hidden="true" />
                              <span className="hidden sm:inline">⌘K</span>
                            </button>
                            <input
                              ref={profileFileInputRef}
                              type="file"
                              accept=".json,application/json"
                              onChange={handleImportProfileFile}
                              className="sr-only"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                void playPs5Sound('select');
                                profileFileInputRef.current?.click();
                              }}
                              className="sony-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] cursor-pointer"
                            >
                              <Upload className="w-3 h-3" aria-hidden="true" />
                              <span className="hidden sm:inline">Import JSON</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                void playPs5Sound('complete');
                                const tpl = buildProfileTemplate(config);
                                const bridge = typeof window !== 'undefined' ? window.iv300Desktop : undefined;
                                if (bridge?.isElectron) {
                                  const suggestedName = `iv300-${tpl.target.videoCodec}-profile.iv300.json`;
                                  void bridge
                                    .exportFile({
                                      suggestedName,
                                      content: JSON.stringify(tpl, null, 2),
                                      extension: '.json',
                                    })
                                    .then((res) => {
                                      if (!res.canceled && res.savedPath) {
                                        setDownloadState({
                                          status: 'ready',
                                          filename: res.savedPath,
                                          message: `Exported JSON profile template: ${res.savedPath}`,
                                        });
                                      }
                                    })
                                    .catch(() => {
                                      setDownloadState({
                                        status: 'error',
                                        filename: suggestedName,
                                        message: 'Failed to export JSON profile template.',
                                      });
                                    });
                                  return;
                                }
                                const filename = downloadProfileTemplate(tpl);
                                setDownloadState({
                                  status: 'ready',
                                  filename,
                                  message: `Exported JSON profile template: ${filename}`,
                                });
                              }}
                              className="sony-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] cursor-pointer"
                            >
                              <Download className="w-3 h-3" aria-hidden="true" />
                              <span className="hidden sm:inline">Export JSON</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                void playPs5Sound('back');
                                setActivePresetId(null);
                                setConfig(DEFAULT_CONFIG);
                              }}
                              className="sony-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" aria-hidden="true" />
                              <span className="hidden sm:inline">Reset</span>
                            </button>
                          </>
                        )}
                        {isFullBleedElectron ? (
                          <>
                            <button
                              type="button"
                              aria-label="Toggle full screen (F11)"
                              onClick={() => {
                                void playPs5Sound('select');
                                void window.iv300Desktop?.controlWindow('toggle-fullscreen');
                              }}
                              className="sony-btn-secondary w-8 h-8 inline-flex items-center justify-center cursor-pointer"
                              title="Toggle Full Screen (F11)"
                            >
                              <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              aria-label="Open appearance and performance settings"
                              onClick={() => {
                                void playPs5Sound('select');
                                setSettingsOpen(true);
                              }}
                              className="sony-btn-secondary w-8 h-8 inline-flex items-center justify-center cursor-pointer"
                              title="Settings"
                            >
                              <Settings className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                void playPs5Sound('nav');
                                setElectronShowOverview(true);
                                setPreviewOpen(false);
                              }}
                              className="sony-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] cursor-pointer"
                              title="Show overview, parser, and downloads"
                            >
                              <span>Overview</span>
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            aria-label="Close live preview"
                            onClick={() => {
                              void playPs5Sound('back');
                              setPreviewOpen(false);
                            }}
                            className="sony-btn-secondary w-8 h-8 inline-flex items-center justify-center cursor-pointer"
                          >
                            <X className="w-4 h-4" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Preview Body */}
                    <div
                      className={
                        isFullBleedElectron && previewMode === 'android'
                          ? 'flex-1 min-h-0 overflow-hidden'
                          : 'flex-1 overflow-y-auto p-4 sm:p-6'
                      }
                    >
                      {downloadState.status !== 'idle' && (
                        <div
                          role="status"
                          className={`mb-4 rounded-[10px] border px-3.5 py-2 flex items-center justify-between gap-3 text-[11.5px] font-mono ${
                            downloadState.status === 'error'
                              ? 'border-rose-400/35 bg-rose-500/12 text-rose-200'
                              : 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200'
                          }`}
                        >
                          <span className="truncate">{downloadState.message}</span>
                          <button
                            type="button"
                            aria-label="Dismiss status message"
                            onClick={() =>
                              setDownloadState({ status: 'idle', filename: '', message: '' })
                            }
                            className="opacity-75 hover:opacity-100 cursor-pointer shrink-0"
                          >
                            <X className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                      {previewMode === 'android' ? (
                        <AndroidApkPreview
                          sfxEnabled={sfxEnabled}
                          onSfxGlobalSync={setSfxEnabled}
                          desktopMode={isFullBleedElectron}
                          onOpenDesktopTools={() => setPreviewMode('desktop')}
                        />
                      ) : (
                        <div className={isFullBleedElectron ? 'max-w-6xl mx-auto space-y-4' : 'space-y-4'}>
                          {/* One-Click Cinema Preset Bar */}
                          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                            <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] theme-text-muted mr-1">
                              Presets
                            </span>
                            {CINEMA_PRESETS.map((preset) => {
                              const active = activePresetId === preset.id;
                              return (
                                <button
                                  key={preset.id}
                                  type="button"
                                  aria-pressed={active}
                                  title={preset.description}
                                  onClick={() => applyCinemaPreset(preset.id, preset.patch)}
                                  className={`px-2.5 py-1 rounded-[8px] border text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                                    active
                                      ? 'bg-white text-[#040507] border-white font-semibold'
                                      : 'bg-white/[0.03] theme-text-secondary border-white/12 hover:bg-white/[0.08] hover:theme-text-primary'
                                  }`}
                                >
                                  {preset.label}
                                </button>
                              );
                            })}
                          </div>

                          <VfdPanel
                            pipeline={primaryPipeline.name}
                            isSimulating={isSimulating}
                            onToggleSim={() => {
                              void playPs5Sound('select');
                              setIsSimulating((v) => !v);
                            }}
                            targetResolution={`${targetDims.width}×${targetDims.height}`}
                            audioSummary={audioSummary}
                            queueStatusLabel={queueStatusLabel}
                          />

                          {/* XMB Category Tabs (scrollable on narrow phones) */}
                          <div
                            role="tablist"
                            aria-label="Desktop Studio categories"
                            className="flex items-center gap-1.5 sm:gap-2 border-b border-white/10 pb-3 overflow-x-auto no-scrollbar"
                          >
                            {XMB_TABS.map(({ id, label, Icon }) => {
                              const active = xmbTab === id;
                              return (
                                <button
                                  key={id}
                                  type="button"
                                  role="tab"
                                  aria-selected={active}
                                  onClick={() => {
                                    void playPs5Sound('nav');
                                    setXmbTab(id);
                                  }}
                                  className={`relative inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-3.5 py-2 rounded-[12px] text-[12px] font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                                    active
                                      ? 'text-[#040507] font-semibold'
                                      : 'theme-text-secondary hover:theme-text-primary'
                                  }`}
                                >
                                  {active && (
                                    <motion.span
                                      layoutId="xmb-active-tab"
                                      transition={AERO_SNAPPY_SPRING}
                                      className="absolute inset-0 rounded-[12px] bg-white"
                                      aria-hidden="true"
                                    />
                                  )}
                                  <Icon className="relative z-10 w-4 h-4" />
                                  <span className="relative z-10">{label}</span>
                                  {id === 'Queue' && queueItems.length > 0 && (
                                    <span
                                      className={`relative z-10 font-mono text-[10px] tabular-nums px-1.5 py-0.2 rounded-[4px] ${
                                        active
                                          ? 'bg-[#040507]/12 text-[#040507]'
                                          : 'bg-white/12 text-[#E8EEF5]'
                                      }`}
                                    >
                                      {queueItems.length}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>

                          <AnimatePresence mode="wait" initial={false}>
                            <motion.div
                              key={xmbTab}
                              initial={{ opacity: 0, y: 8 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: -6 }}
                              transition={{ duration: 0.18, ease: AERO_EASE }}
                              className="space-y-4"
                            >
                              {xmbTab === 'Video' && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                  <div className="apple-glass-subtle rounded-[18px] p-4 space-y-4">
                                    <SegmentedChoice
                                      label="Video Encoder"
                                      value={config.encoder}
                                      options={['NVIDIA NVENC', 'CPU x264'] as const}
                                      onChange={(v) => patchConfig('encoder', v)}
                                    />
                                    <SegmentedChoice
                                      label="Speed Preset"
                                      value={config.preset}
                                      options={['Fast', 'Balanced', 'Best'] as const}
                                      onChange={(v) => patchConfig('preset', v)}
                                    />
                                    <SegmentedChoice
                                      label="Resolution Mode"
                                      value={config.scaleMode}
                                      options={['Max 1080p', 'Always 1080p'] as const}
                                      onChange={(v) => patchConfig('scaleMode', v)}
                                    />
                                    <div className="space-y-2 pt-1">
                                      <div className="flex items-center justify-between text-[11px]">
                                        <span className="theme-text-secondary">
                                          Constant Quality (CQ / CRF)
                                        </span>
                                        <span className="font-mono font-semibold theme-text-primary tabular-nums">
                                          {config.quality}
                                        </span>
                                      </div>
                                      <SmoothQualitySlider
                                        min={14}
                                        max={30}
                                        value={config.quality}
                                        onChange={(v) => patchConfig('quality', v)}
                                      />
                                    </div>
                                  </div>

                                  <div className="apple-glass-subtle rounded-[18px] p-4 space-y-2.5">
                                    <ToggleRow
                                      label="HDR10 → SDR Tone Mapping"
                                      description="Uses zscale + Hable curve for accurate BT.709 color on HT-IV300."
                                      checked={config.tonemapHdr}
                                      onChange={(v) => patchConfig('tonemapHdr', v)}
                                    />
                                    <ToggleRow
                                      label="Deinterlace (Yadif)"
                                      description="Removes combing artifacts on broadcast and DVD captures."
                                      checked={config.deinterlace}
                                      onChange={(v) => patchConfig('deinterlace', v)}
                                    />
                                    <ToggleRow
                                      label="Subtle Sharpen (Unsharp)"
                                      description="Enhances edge crispness after 4K-to-1080p downscaling."
                                      checked={config.sharpen}
                                      onChange={(v) => patchConfig('sharpen', v)}
                                    />
                                  </div>
                                </div>
                              )}

                              {xmbTab === 'Audio' && (
                                <div className="space-y-4">
                                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="apple-glass-subtle rounded-[18px] p-4 space-y-4">
                                      <SegmentedChoice
                                        label="Audio Handling"
                                        value={config.audioMode}
                                        options={[
                                          'Keep original',
                                          'Convert',
                                          'Convert and keep the original',
                                        ] as const}
                                        onChange={(v) => patchConfig('audioMode', v)}
                                      />
                                      <SegmentedChoice
                                        label="Surround Format"
                                        value={config.audioFormat}
                                        options={[
                                          'Dolby Digital',
                                          'Dolby Digital Plus',
                                          'DTS',
                                        ] as const}
                                        onChange={(v) => patchConfig('audioFormat', v)}
                                      />
                                      <SegmentedChoice
                                        label="Bitrate Tier"
                                        value={config.audioBitrate}
                                        options={['Standard', 'Maximum'] as const}
                                        onChange={(v) => patchConfig('audioBitrate', v)}
                                      />
                                    </div>

                                    <div className="apple-glass-subtle rounded-[18px] p-4 space-y-3">
                                      <SegmentedChoice
                                        label="Stereo Upmix"
                                        value={config.upmixMode}
                                        options={['Off', 'Cinema 5.1', 'Ambient Wide'] as const}
                                        onChange={(v) => patchConfig('upmixMode', v)}
                                      />
                                      <SegmentedChoice
                                        label="Dialogue Boost"
                                        value={config.dialogueBoost}
                                        options={['Off', '+3 dB', '+6 dB'] as const}
                                        onChange={(v) => patchConfig('dialogueBoost', v)}
                                      />
                                      <ToggleRow
                                        label="Night Mode Compression"
                                        description="Dynamic range leveling for late-night viewing."
                                        checked={config.nightMode}
                                        onChange={(v) => patchConfig('nightMode', v)}
                                      />
                                      <ToggleRow
                                        label="Subwoofer Bass Boost"
                                        description="Adds +3.5 dB warmth at 90 Hz."
                                        checked={config.bassBoost}
                                        onChange={(v) => patchConfig('bassBoost', v)}
                                      />
                                    </div>
                                  </div>

                                  <SurroundMeterPanel
                                    config={config}
                                    isSimulating={isSimulating}
                                    onToggleSim={() => {
                                      void playPs5Sound('select');
                                      setIsSimulating((v) => !v);
                                    }}
                                  />
                                </div>
                              )}

                              {xmbTab === 'Subtitles' && (
                                <div className="space-y-4">
                                  <div className="apple-glass-subtle rounded-[18px] p-5 space-y-4">
                                    <SegmentedChoice
                                      label="Subtitle Strategy"
                                      value={config.subtitleMode}
                                      options={['Keep + Add external', 'Burn in'] as const}
                                      onChange={(v) => patchConfig('subtitleMode', v)}
                                    />
                                    <p className="text-[12.5px] theme-text-secondary leading-relaxed">
                                      Keeping subtitles as separate tracks preserves hardware CUDA
                                      fast-path encoding. Burn-in renders ASS/SRT graphics directly
                                      onto video frames for guaranteed compatibility.
                                    </p>
                                  </div>
                                  <SubtitleValidatorPanel />
                                </div>
                              )}

                              {xmbTab === 'Output' && (
                                <div className="apple-glass-subtle rounded-[18px] p-5 space-y-4">
                                  <ToggleRow
                                    label="Plex & HT-IV300 Library Folders"
                                    description="Automatically places outputs under Movie (Year)/Movie (Year).mkv."
                                    checked={config.plexLayout}
                                    onChange={(v) => patchConfig('plexLayout', v)}
                                  />
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12px]">
                                    <div className="rounded-[12px] border border-white/10 bg-black/40 p-3.5">
                                      <div className="theme-text-muted text-[10.5px] font-mono uppercase">
                                        Target Resolution
                                      </div>
                                      <div className="font-mono text-[15px] font-semibold theme-text-primary mt-1 tabular-nums">
                                        {targetDims.width} × {targetDims.height}
                                      </div>
                                    </div>
                                    <div className="rounded-[12px] border border-white/10 bg-black/40 p-3.5">
                                      <div className="theme-text-muted text-[10.5px] font-mono uppercase">
                                        Audio Profile
                                      </div>
                                      <div className="font-mono text-[15px] font-semibold theme-text-primary mt-1">
                                        {audioSummary}
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              )}

                              {xmbTab === 'Queue' && (
                                <BatchQueueTable
                                  items={queueItems}
                                  setItems={setQueueItems}
                                  config={config}
                                  pipelineName={primaryPipeline.name}
                                  targetResolution={`${targetDims.width}×${targetDims.height}`}
                                  audioSummary={audioSummary}
                                  isSimulating={isSimulating}
                                  onSyncSimulating={(active) => setIsSimulating(active)}
                                />
                              )}

                              {xmbTab === 'Pipeline' && (
                                <div className="space-y-4">
                                  <ProfileTemplateCard
                                    config={config}
                                    onImportConfig={(nextCfg) => setConfig(nextCfg)}
                                  />
                                  <div className="space-y-3">
                                    {pipelines.map((p) => (
                                      <div
                                        key={p.name}
                                        className={`apple-glass-subtle rounded-[16px] p-4 space-y-2 border ${
                                          p.available ? 'border-white/12' : 'border-white/5 opacity-60'
                                        }`}
                                      >
                                        <div className="flex items-center justify-between gap-2">
                                          <div className="flex items-center gap-2">
                                            <XmbOptionSatelliteIcon className="w-4 h-4 theme-accent-text" />
                                            <span className="font-mono text-[12px] font-semibold theme-text-primary">
                                              {p.name}
                                            </span>
                                            {!p.available && p.reason && (
                                              <span className="text-[11px] theme-text-muted">
                                                — {p.reason}
                                              </span>
                                            )}
                                          </div>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              copyText(p.command, () => {
                                                void playPs5Sound('select');
                                                setCopiedCmd(p.name);
                                                window.setTimeout(
                                                  () =>
                                                    setCopiedCmd((cur) =>
                                                      cur === p.name ? null : cur
                                                    ),
                                                  1600
                                                );
                                              })
                                            }
                                            className="sony-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-[10.5px] cursor-pointer"
                                          >
                                            {copiedCmd === p.name ? (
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
                                        <pre className="overflow-x-auto rounded-[10px] bg-black/60 border border-white/10 p-3 font-mono text-[11px] theme-text-secondary whitespace-pre-wrap break-all">
                                          {p.command}
                                        </pre>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </motion.div>
                          </AnimatePresence>
                        </div>
                      )}
                    </div>
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>,
            document.body
          )}

        {/* Settings Modal */}
        <AnimatePresence>
          {settingsOpen && (
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Appearance and Performance Settings"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: AERO_EASE }}
              className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  void playPs5Sound('back');
                  setSettingsOpen(false);
                }
              }}
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 14 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.97, y: 10 }}
                transition={AERO_SHEET_SPRING}
                className="sony-panel w-full max-w-xl max-h-[85vh] flex flex-col overflow-hidden"
              >
                <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/12">
                  <div className="flex items-center gap-2">
                    <Settings className="w-4 h-4 theme-accent-text" aria-hidden="true" />
                    <h2 className="font-display text-[15px] font-semibold theme-text-primary">
                      Display &amp; Performance Settings
                    </h2>
                  </div>
                  <button
                    type="button"
                    aria-label="Close settings"
                    onClick={() => {
                      void playPs5Sound('back');
                      setSettingsOpen(false);
                    }}
                    className="sony-btn-secondary w-8 h-8 inline-flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto p-5">
                  <ThemePerformanceSettings />
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Legal Modal */}
        <LegalModal
          open={legalModal.open}
          initialTab={legalModal.tab}
          onClose={() => setLegalModal((prev) => ({ ...prev, open: false }))}
        />

        {/* What's New in v2.7.0 Dialog */}
        <WhatsNewModal
          open={whatsNewOpen}
          onClose={() => setWhatsNewOpen(false)}
          releasesUrl={GITHUB_RELEASES_URL}
        />

        {/* Command Palette (Ctrl/Cmd + K) */}
        <CommandPalette
          open={paletteOpen}
          onClose={() => setPaletteOpen(false)}
          commands={paletteCommands}
        />

        {/* Thermal / Frame-Drop Watchdog Toast */}
        <AnimatePresence>
          {watchdogToast && (
            <motion.div
              role="status"
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 14 }}
              transition={{ duration: 0.22, ease: AERO_EASE }}
              className="fixed bottom-4 right-4 z-50 max-w-sm sony-panel px-4 py-3 flex items-start gap-3 border border-white/20"
            >
              <span className="text-[12px] theme-text-primary leading-snug">{watchdogToast}</span>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={dismissWatchdogToast}
                className="sony-btn-secondary w-6 h-6 inline-flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-3 h-3" aria-hidden="true" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
