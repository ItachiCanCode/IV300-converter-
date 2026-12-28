import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Cpu,
  Info,
  RefreshCw,
  ShieldCheck,
  Terminal,
  XCircle,
  Zap,
} from 'lucide-react';
import { useThemePerf } from '../context/ThemePerfContext';
import {
  CLI_COMMANDS,
  detectRuntimePlatform,
  FFMPEG_16KB_BUILD_SPEC,
  parseNvidiaRenderer,
  probeWebCodecsH264Hardware,
  verifyPastedOutput,
  type CheckStatus,
  type PlatformArchInfo,
  type WebCodecsProbeResult,
} from '../utils/capabilityProbe';
import { detectBrowserHardware, type DetectedHardwareProfile } from '../utils/hardwarePerf';
import { playPs5Sound } from '../utils/ps5Audio';
import { AERO_EASE, SectionHeaderEditorial } from './KineticMotion';

function copyTextSafe(text: string, onDone: () => void): void {
  const fallback = () => {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      if (document.execCommand('copy')) onDone();
      document.body.removeChild(ta);
    } catch {
      // Clipboard unavailable
    }
  };
  if (navigator.clipboard?.writeText) {
    void navigator.clipboard.writeText(text).then(onDone).catch(fallback);
  } else {
    fallback();
  }
}

function StatusChip({ status, label }: { status: CheckStatus; label: string }) {
  const cls =
    status === 'pass'
      ? 'border-emerald-400/35 bg-emerald-500/10 text-emerald-200'
      : status === 'warn'
      ? 'border-amber-400/35 bg-amber-500/10 text-amber-200'
      : status === 'fail'
      ? 'border-red-400/35 bg-red-500/10 text-red-200'
      : 'border-white/18 bg-white/[0.05] theme-text-secondary';

  const Icon =
    status === 'pass'
      ? CheckCircle2
      : status === 'warn'
      ? AlertTriangle
      : status === 'fail'
      ? XCircle
      : Info;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[8px] border px-2.5 py-1 font-mono text-[10.5px] font-medium whitespace-nowrap ${cls}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      {label}
    </span>
  );
}

function CommandRow({
  label,
  command,
  copiedKey,
  onCopy,
}: {
  label: string;
  command: string;
  copiedKey: string | null;
  onCopy: (key: string, value: string) => void;
}) {
  const isCopied = copiedKey === label;
  return (
    <div className="space-y-1">
      <div className="text-[10.5px] font-mono uppercase tracking-[0.06em] theme-text-muted">
        {label}
      </div>
      <div className="flex items-center justify-between gap-2 rounded-[10px] border border-white/12 bg-black/50 px-3 py-2 font-mono text-[11px] theme-text-primary overflow-x-auto">
        <code className="whitespace-nowrap">{command}</code>
        <button
          type="button"
          aria-label={`Copy ${label} command`}
          onClick={() => onCopy(label, command)}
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
    </div>
  );
}

export function HardwareCapabilityPanel() {
  const { hardwareProfile: contextProfile } = useThemePerf();
  const [hwProfile, setHwProfile] = useState<DetectedHardwareProfile | null>(contextProfile);
  const [webCodecs, setWebCodecs] = useState<WebCodecsProbeResult | null>(null);
  const [platform, setPlatform] = useState<PlatformArchInfo | null>(null);
  const [scanning, setScanning] = useState(true);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [verifierOpen, setVerifierOpen] = useState(false);
  const [pastedOutput, setPastedOutput] = useState('');

  const runProbe = useCallback(async () => {
    setScanning(true);
    try {
      const [hw, wc, plat] = await Promise.all([
        detectBrowserHardware(),
        probeWebCodecsH264Hardware(),
        detectRuntimePlatform(),
      ]);
      setHwProfile(hw);
      setWebCodecs(wc);
      setPlatform(plat);
    } finally {
      setScanning(false);
    }
  }, []);

  useEffect(() => {
    void runProbe();
  }, [runProbe]);

  const handleCopy = useCallback((key: string, value: string) => {
    copyTextSafe(value, () => {
      void playPs5Sound('select');
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1600);
    });
  }, []);

  const nvidiaAnalysis = useMemo(
    () => parseNvidiaRenderer(hwProfile?.gpuRenderer ?? ''),
    [hwProfile?.gpuRenderer]
  );

  const nvencStatus: { status: CheckStatus; label: string } = useMemo(() => {
    if (scanning && !hwProfile) return { status: 'info', label: 'Scanning…' };
    if (nvidiaAnalysis.isNvidia && nvidiaAnalysis.likelySupportsNvenc) {
      return { status: 'pass', label: 'NVIDIA GPU Detected' };
    }
    if (nvidiaAnalysis.isNvidia && !nvidiaAnalysis.likelySupportsNvenc) {
      return { status: 'warn', label: 'No NVENC Block' };
    }
    if (hwProfile?.restricted || !hwProfile?.gpuRenderer || hwProfile.gpuRenderer === 'Unknown GPU') {
      return { status: 'warn', label: 'Browser Masked' };
    }
    return { status: 'info', label: 'CPU / Alt GPU' };
  }, [scanning, hwProfile, nvidiaAnalysis]);

  const isWindows = platform?.osLabel === 'Windows';
  const nvencCmd = isWindows ? CLI_COMMANDS.nvencWin : CLI_COMMANDS.nvencUnix;

  const parsedItems = useMemo(() => verifyPastedOutput(pastedOutput), [pastedOutput]);

  return (
    <section id="diagnostics" className="space-y-8 sm:space-y-10">
      <SectionHeaderEditorial
        eyebrow="Compatibility Check"
        title="Verify GPU & 16KB readiness."
        subtitle="Live browser probing for NVIDIA NVENC hardware cues, H.264 High@L4.1 WebCodecs encoding, and FFmpeg 16KB page-size compatibility on Android 15/16+."
        right={
          <button
            type="button"
            disabled={scanning}
            onClick={() => {
              void playPs5Sound('nav');
              void runProbe();
            }}
            className="sony-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 text-[12px] cursor-pointer disabled:opacity-60"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {scanning ? 'Scanning…' : 'Re-run Scan'}
          </button>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
        {/* Card 1: NVIDIA NVENC Encoder Support */}
        <div className="sony-panel p-5 sm:p-6 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-[12px] border border-white/15 bg-white/[0.06] inline-flex items-center justify-center shrink-0">
                  <Zap className="w-4.5 h-4.5 theme-text-primary" strokeWidth={1.8} aria-hidden="true" />
                </div>
                <div>
                  <h3 className="font-display text-[17px] font-semibold tracking-[-0.02em] theme-text-primary">
                    NVIDIA NVENC Encoder
                  </h3>
                  <div className="font-mono text-[10.5px] theme-text-muted">
                    h264_nvenc · H.264 High@L4.1
                  </div>
                </div>
              </div>
              <StatusChip status={nvencStatus.status} label={nvencStatus.label} />
            </div>

            <div className="apple-glass-subtle rounded-[14px] p-3.5 space-y-2.5 text-[12px]">
              <div className="flex items-start justify-between gap-3">
                <span className="theme-text-muted shrink-0">Detected GPU</span>
                <span className="font-mono text-[11px] theme-text-primary text-right break-all">
                  {hwProfile?.gpuRenderer || 'Probing WebGL…'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-white/10 pt-2">
                <span className="theme-text-muted">Architecture Hint</span>
                <span className="font-mono text-[11px] theme-text-primary text-right">
                  {nvidiaAnalysis.gpuFamily}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-white/10 pt-2">
                <span className="theme-text-muted">WebCodecs 1080p</span>
                <span className="font-mono text-[11px] theme-text-primary text-right">
                  {!webCodecs
                    ? 'Probing…'
                    : webCodecs.hardwareAccelerated
                    ? 'HW Preferred'
                    : webCodecs.supported
                    ? 'SW Fallback'
                    : 'Not Exposed'}
                </span>
              </div>
            </div>

            <p className="text-[12.5px] leading-relaxed theme-text-secondary">
              {nvidiaAnalysis.nvencNote}
              {webCodecs ? ` ${webCodecs.detail}` : ''}
            </p>
          </div>

          <div className="space-y-3 pt-3 border-t border-white/10">
            <CommandRow
              label={isWindows ? 'Verify NVENC (Windows)' : 'Verify NVENC (Linux / macOS)'}
              command={nvencCmd}
              copiedKey={copiedKey}
              onCopy={handleCopy}
            />
            <div className="text-[11px] theme-text-muted">
              Browsers cannot directly execute <code className="font-mono">nvidia-smi</code> or{' '}
              <code className="font-mono">ffmpeg</code>. Paste output in the verifier below to confirm.
            </div>
          </div>
        </div>

        {/* Card 2: FFmpeg 16KB Page-Size Compatibility */}
        <div className="sony-panel p-5 sm:p-6 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-[12px] border border-white/15 bg-white/[0.06] inline-flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-4.5 h-4.5 theme-text-primary" strokeWidth={1.8} aria-hidden="true" />
                </div>
                <div>
                  <h3 className="font-display text-[17px] font-semibold tracking-[-0.02em] theme-text-primary">
                    FFmpeg 16KB Page-Size
                  </h3>
                  <div className="font-mono text-[10.5px] theme-text-muted">
                    Android 15/16+ · {FFMPEG_16KB_BUILD_SPEC.toolchain}
                  </div>
                </div>
              </div>
              <StatusChip status="pass" label="v2.6.0 16KB-Aligned" />
            </div>

            <div className="apple-glass-subtle rounded-[14px] p-3.5 space-y-2.5 text-[12px]">
              <div className="flex items-center justify-between gap-3">
                <span className="theme-text-muted">Host Platform</span>
                <span className="font-mono text-[11px] theme-text-primary text-right">
                  {platform ? `${platform.osLabel} · ${platform.archLabel}` : 'Detecting…'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-white/10 pt-2">
                <span className="theme-text-muted">Bundled Native Engine</span>
                <span className="font-mono text-[11px] theme-text-primary text-right break-all">
                  ffmpeg-kit-main-full-gpl-16kb:6.1.4
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-white/10 pt-2">
                <span className="theme-text-muted">ELF Packaging &amp; ABIs</span>
                <span className="font-mono text-[11px] theme-text-primary text-right">
                  Uncompressed mmap · {FFMPEG_16KB_BUILD_SPEC.abis.length} ABIs
                </span>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {FFMPEG_16KB_BUILD_SPEC.abis.map((abi) => (
                <span
                  key={abi}
                  className="rounded-[6px] border border-white/12 bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] theme-text-secondary"
                >
                  {abi}
                </span>
              ))}
              <span className="rounded-[6px] border border-white/12 bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] theme-text-muted">
                API {FFMPEG_16KB_BUILD_SPEC.minSdk}–{FFMPEG_16KB_BUILD_SPEC.targetSdk}
              </span>
            </div>

            <p className="text-[12.5px] leading-relaxed theme-text-secondary">
              {platform?.pageSizeRiskNote ??
                'IV300 Android v2.6.0 ships 16 KB ELF-aligned FFmpegKit libraries uncompressed for direct mmap loading on Android 15/16+.'}
            </p>
          </div>

          <div className="space-y-3 pt-3 border-t border-white/10">
            <CommandRow
              label="Check ELF Alignment (16KB = 0x4000)"
              command={CLI_COMMANDS.elfAlign}
              copiedKey={copiedKey}
              onCopy={handleCopy}
            />
            <CommandRow
              label="Check Android Device Page Size"
              command={CLI_COMMANDS.androidPageSize}
              copiedKey={copiedKey}
              onCopy={handleCopy}
            />
          </div>
        </div>
      </div>

      {/* Expandable Terminal Output Verifier */}
      <div className="sony-panel overflow-hidden">
        <button
          type="button"
          aria-expanded={verifierOpen}
          onClick={() => {
            void playPs5Sound('nav');
            setVerifierOpen((v) => !v);
          }}
          className="w-full px-5 sm:px-6 py-4 flex items-center justify-between gap-3 text-left hover:bg-white/[0.03] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <Terminal className="w-4 h-4 theme-accent-text shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-[13.5px] font-semibold theme-text-primary">
                Paste Terminal Output to Verify
              </div>
              <div className="text-[11.5px] theme-text-muted">
                Optional local parser for <code className="font-mono">ffmpeg -encoders</code>,{' '}
                <code className="font-mono">nvidia-smi</code>, <code className="font-mono">readelf -lW</code>, or{' '}
                <code className="font-mono">getconf PAGE_SIZE</code>. Nothing leaves your browser.
              </div>
            </div>
          </div>
          <ChevronDown
            className={`w-4 h-4 theme-text-muted shrink-0 transition-transform duration-200 ${
              verifierOpen ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
        </button>

        <AnimatePresence initial={false}>
          {verifierOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.22, ease: AERO_EASE }}
              className="overflow-hidden border-t border-white/10"
            >
              <div className="p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="capability-cli-paste"
                    className="text-[12px] font-medium theme-text-secondary inline-flex items-center gap-1.5"
                  >
                    <Cpu className="w-3.5 h-3.5 theme-accent-text" aria-hidden="true" />
                    Terminal output
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopy('nvidia-smi', CLI_COMMANDS.nvidiaSmi)}
                      className="sony-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-[10.5px] cursor-pointer"
                    >
                      {copiedKey === 'nvidia-smi' ? (
                        <>
                          <Check className="w-3 h-3" aria-hidden="true" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" aria-hidden="true" />
                          Copy nvidia-smi
                        </>
                      )}
                    </button>
                    {pastedOutput && (
                      <button
                        type="button"
                        onClick={() => {
                          void playPs5Sound('back');
                          setPastedOutput('');
                        }}
                        className="sony-btn-secondary px-2.5 py-1 text-[10.5px] cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                <textarea
                  id="capability-cli-paste"
                  rows={4}
                  value={pastedOutput}
                  onChange={(e) => setPastedOutput(e.target.value)}
                  placeholder={`Example:\n V..... h264_nvenc           NVIDIA NVENC H.264 encoder\n LOAD 0x00000000000000 0x00000000000000 0x00000000000000 R E 0x4000\n16384`}
                  className="w-full rounded-[12px] border border-white/14 bg-black/55 px-4 py-3 font-mono text-[11.5px] theme-text-primary focus:outline-none focus:border-white/40 transition-colors resize-y"
                />

                {parsedItems.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {parsedItems.map((item) => (
                      <div
                        key={item.id}
                        className="apple-glass-subtle rounded-[12px] p-3.5 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[11.5px] font-semibold theme-text-primary">
                            {item.label}
                          </span>
                          <StatusChip
                            status={item.status}
                            label={
                              item.status === 'pass'
                                ? 'Verified'
                                : item.status === 'fail'
                                ? 'Incompatible'
                                : item.status === 'warn'
                                ? 'Check'
                                : 'Info'
                            }
                          />
                        </div>
                        <p className="text-[11.5px] leading-relaxed theme-text-secondary">
                          {item.detail}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
}
