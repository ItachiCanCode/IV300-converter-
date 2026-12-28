import { useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ExternalLink, RefreshCw, Sparkles, X } from 'lucide-react';
import { AERO_EASE, AERO_SHEET_SPRING } from './KineticMotion';
import { playPs5Sound } from '../utils/ps5Audio';

const RELEASE_HIGHLIGHTS = [
  {
    tag: 'Android v2.6.0',
    title: 'Full-GPL FFmpeg 16KB & v2.6.0 Preview Parity',
    detail:
      'Universal 4-ABI FFmpegKit (16KB page-aligned) with Noto Sans CJK fonts, FAT32 4 GB warnings, batch Plex helpers, and SRT/VTT validation with non-destructive ±5s shift & auto-fix.',
  },
  {
    tag: 'Audio & VFD',
    title: 'Real-Audio VFD, 6-Ch Sweep & Live DSP A/B',
    detail:
      'Live Mic/File equalizer with Sub/Mid/High sliders, Decay/Latch/Off peak hold, stereo-panned sweep tones, and A·Raw vs B·DSP audition through Web Audio EQ & Night DRC.',
  },
  {
    tag: 'Queue & Subtitles',
    title: 'Search, Backup/Restore, USB Check & Auto-Fix SRT',
    detail:
      'Queue search, filters, sorting, undo delete, .queue.json backup/restore, FAT32 vs exFAT/NTFS summary, Batch .sh export, and non-destructive SRT/VTT ±5s shift & Auto-Fix copy.',
  },
  {
    tag: 'Profiles & Automation',
    title: 'Import/Export JSON Profiles & Multi-Line Plex Parser',
    detail:
      'Round-trip iv300-ffmpeg-profile/v1 JSON presets across Web, Electron, and Python/Qt 6 Desktop, plus 60-line Plex parsing with CSV and .sh rename scripts.',
  },
] as const;

export function WhatsNewModal({
  open,
  onClose,
  releasesUrl,
}: {
  open: boolean;
  onClose: () => void;
  releasesUrl: string;
}) {
  const [updateMsg, setUpdateMsg] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  if (typeof document === 'undefined') return null;

  const isElectron = Boolean(window.iv300Desktop?.isElectron);

  const handleCheckUpdates = () => {
    const bridge = window.iv300Desktop;
    if (!bridge?.isElectron) return;
    setChecking(true);
    setUpdateMsg('Checking release feed...');
    void bridge
      .checkForUpdates()
      .then((res) => setUpdateMsg(res.message))
      .catch(() => setUpdateMsg('Could not check updates right now.'))
      .finally(() => setChecking(false));
  };

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="What's New in IV300 Converter v2.6.0"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18, ease: AERO_EASE }}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={AERO_SHEET_SPRING}
            onClick={(e) => e.stopPropagation()}
            className="sony-panel w-full max-w-xl max-h-[86vh] overflow-y-auto p-5 sm:p-6 space-y-5"
          >
            <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3.5">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-[10px] border border-white/15 bg-white/[0.06] inline-flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4 theme-accent-text" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="font-display text-[17px] font-semibold theme-text-primary leading-tight">
                    What&apos;s New in v2.6.0
                  </h2>
                  <p className="text-[11.5px] theme-text-muted">
                    Electron Desktop · Python/Qt 6 Desktop · Android Full FFmpeg 16KB
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close What's New dialog"
                onClick={() => {
                  void playPs5Sound('back');
                  onClose();
                }}
                className="sony-btn-secondary w-8 h-8 inline-flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-3">
              {RELEASE_HIGHLIGHTS.map((item) => (
                <div
                  key={item.title}
                  className="apple-glass-subtle rounded-[14px] p-3.5 sm:p-4 space-y-1.5 border border-white/10"
                >
                  <span className="inline-block font-mono text-[9.5px] uppercase tracking-[0.08em] px-1.5 py-0.5 rounded-[4px] border border-white/15 bg-white/[0.05] text-[#D4DCE6]">
                    {item.tag}
                  </span>
                  <div className="text-[13.5px] font-semibold theme-text-primary">
                    {item.title}
                  </div>
                  <p className="text-[12px] leading-relaxed theme-text-secondary">
                    {item.detail}
                  </p>
                </div>
              ))}
            </div>

            {updateMsg && (
              <p className="text-[11.5px] font-mono theme-text-secondary border border-white/10 bg-white/[0.04] rounded-[10px] px-3 py-2">
                {updateMsg}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={`${releasesUrl}/tag/v2.6.0`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => void playPs5Sound('select')}
                  className="sony-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-[11.5px]"
                >
                  View v2.6.0 Release
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
                {isElectron && (
                  <button
                    type="button"
                    disabled={checking}
                    onClick={() => {
                      void playPs5Sound('select');
                      handleCheckUpdates();
                    }}
                    className="sony-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-[11.5px] cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw
                      className={`w-3 h-3 ${checking ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    {checking ? 'Checking...' : 'Check Updates'}
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  void playPs5Sound('select');
                  onClose();
                }}
                className="sony-btn-primary px-4 py-1.5 text-[11.5px] cursor-pointer"
              >
                Done
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
