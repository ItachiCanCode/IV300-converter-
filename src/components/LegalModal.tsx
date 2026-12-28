import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ShieldCheck, X } from 'lucide-react';
import { playPs5Sound } from '../utils/ps5Audio';
import { AERO_EASE, AERO_SHEET_SPRING, AERO_SNAPPY_SPRING } from './KineticMotion';

export type LegalTab = 'license' | 'terms' | 'privacy';

const MIT_LICENSE_TEXT = `MIT License

Copyright (c) 2026 IV300 Converter Contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

Third-Party Notice:
On Windows, IV300 Converter can optionally download and invoke FFmpeg
(https://ffmpeg.org/), licensed separately under LGPL/GPL by its authors.
IV300 Converter is an independent open-source project and is not affiliated with
or endorsed by any hardware manufacturer or media-server vendor.`;

const TERMS_POINTS = [
  {
    title: 'Acceptance',
    body: 'By downloading, installing, or using IV300 Converter (Web, Windows, or Android), you agree to these Terms and the MIT License.',
  },
  {
    title: 'Permitted Use & Media Rights',
    body: 'You are responsible for ensuring you own or have permission to convert, copy, or play any media files you process.',
  },
  {
    title: 'Local Processing & Third-Party Tools',
    body: 'All transcoding runs locally on your device. Optional Windows FFmpeg downloads come over HTTPS from Gyan.dev or BtbN under their own licenses.',
  },
  {
    title: 'No Warranty & Liability',
    body: 'Provided "AS IS" without warranties of any kind. Keep backups of original videos before converting or deleting them. Authors are not liable for data loss or damages.',
  },
];

const PRIVACY_POINTS = [
  {
    title: '100% Local Video Processing',
    body: 'Your video files, filenames, and libraries never leave your phone or PC.',
  },
  {
    title: 'Zero Ads or Tracking',
    body: 'No ad SDKs, analytics, crash telemetry, or third-party trackers are included in any version.',
  },
  {
    title: 'Minimal Android Permissions',
    body: 'No INTERNET permission and no broad storage permissions. Android accesses only files and folders you explicitly choose via SAF / MediaStore.',
  },
  {
    title: 'Optional Backups & OAuth',
    body: 'Preferences stay local (localStorage on web, DataStore on Android). Live Google Sign-In on Android only activates when you supply IV300_GOOGLE_WEB_CLIENT_ID.',
  },
  {
    title: 'Integrity Verification',
    body: 'All web downloads are checked against published SHA-256 checksums before saving.',
  },
];

export function LegalModal({
  open,
  initialTab = 'license',
  onClose,
}: {
  open: boolean;
  initialTab?: LegalTab;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<LegalTab>(initialTab);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="License, Terms and Privacy"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22, ease: AERO_EASE }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              void playPs5Sound('back');
              onClose();
            }
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 10 }}
            transition={AERO_SHEET_SPRING}
            className="sony-panel w-full max-w-2xl max-h-[84vh] flex flex-col overflow-hidden will-change-transform"
          >
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/12">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 theme-accent-text" aria-hidden="true" />
                <h2 className="font-display text-[15px] tracking-[-0.015em] theme-text-primary font-semibold">
                  License, Terms &amp; Privacy
                </h2>
              </div>
              <motion.button
                type="button"
                aria-label="Close legal modal"
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.94 }}
                transition={AERO_SNAPPY_SPRING}
                onClick={() => {
                  void playPs5Sound('back');
                  onClose();
                }}
                className="sony-btn-secondary w-8 h-8 inline-flex items-center justify-center theme-text-secondary hover:theme-text-primary cursor-pointer"
              >
                <X className="w-4 h-4" />
              </motion.button>
            </div>

            <div className="flex items-center gap-2 px-5 pt-3.5 pb-3 border-b border-white/12">
              {(
                [
                  { id: 'license', label: 'MIT License' },
                  { id: 'terms', label: 'Terms of Use' },
                  { id: 'privacy', label: 'Privacy Policy' },
                ] as const
              ).map((t) => {
                const active = tab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      if (tab === t.id) return;
                      void playPs5Sound('select');
                      setTab(t.id);
                    }}
                    className={`relative px-3.5 py-1.5 text-[12px] font-semibold whitespace-nowrap cursor-pointer rounded-[10px] transition-colors duration-200 ${
                      active ? 'text-[#040507]' : 'theme-text-secondary hover:theme-text-primary'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="legal-active-tab"
                        transition={AERO_SNAPPY_SPRING}
                        className="absolute inset-0 rounded-[10px] bg-white shadow-[0_4px_14px_rgba(255,255,255,0.16)]"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10">{t.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="p-5 overflow-y-auto flex-1 space-y-3 text-[13px] leading-relaxed">
              <AnimatePresence mode="wait" initial={false}>
                {tab === 'license' && (
                  <motion.pre
                    key="license"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2, ease: AERO_EASE }}
                    className="apple-glass-subtle whitespace-pre-wrap font-mono text-[11px] theme-text-primary p-4 rounded-[16px]"
                  >
                    {MIT_LICENSE_TEXT}
                  </motion.pre>
                )}
                {tab === 'terms' && (
                  <motion.div
                    key="terms"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2, ease: AERO_EASE }}
                    className="space-y-3"
                  >
                    <p className="text-[12px] theme-text-muted">
                      Last updated December 18, 2026
                    </p>
                    {TERMS_POINTS.map((p, i) => (
                      <div key={p.title} className="apple-glass-subtle p-4 rounded-[16px]">
                        <div className="font-semibold theme-text-primary mb-1">
                          {i + 1}. {p.title}
                        </div>
                        <p className="theme-text-secondary">{p.body}</p>
                      </div>
                    ))}
                  </motion.div>
                )}
                {tab === 'privacy' && (
                  <motion.div
                    key="privacy"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2, ease: AERO_EASE }}
                    className="space-y-3"
                  >
                    <p className="text-[12px] theme-text-muted">
                      Last updated December 18, 2026
                    </p>
                    {PRIVACY_POINTS.map((p, i) => (
                      <div key={p.title} className="apple-glass-subtle p-4 rounded-[16px]">
                        <div className="font-semibold theme-text-primary mb-1">
                          {i + 1}. {p.title}
                        </div>
                        <p className="theme-text-secondary">{p.body}</p>
                      </div>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-t border-white/12">
              <a
                href="./downloads/SHA256SUMS.txt"
                download="SHA256SUMS.txt"
                className="text-[12px] font-medium theme-accent-text hover:underline"
              >
                Download SHA256SUMS.txt
              </a>
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.96 }}
                transition={AERO_SNAPPY_SPRING}
                onClick={() => {
                  void playPs5Sound('back');
                  onClose();
                }}
                className="sony-btn-primary px-5 py-2 text-[12px] cursor-pointer"
              >
                Done
              </motion.button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
