import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ShieldCheck, X } from 'lucide-react';
import { playPs5Sound } from '../utils/ps5Audio';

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
Sony and HT-IV300 are trademarks of Sony Corporation; Plex is a trademark
of Plex, Inc. This project is independent and unaffiliated with either company.`;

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
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: 'rgba(2, 4, 8, 0.72)' }}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              void playPs5Sound('back');
              onClose();
            }
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            className="sony-panel w-full max-w-2xl max-h-[84vh] flex flex-col overflow-hidden"
          >
            <div className="flex items-center justify-between gap-3 p-4 border-b theme-border">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 theme-accent-text" aria-hidden="true" />
                <h2 className="text-xs tracking-[0.14em] uppercase theme-text-primary font-semibold">
                  License, Terms &amp; Privacy
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close legal modal"
                onClick={() => {
                  void playPs5Sound('back');
                  onClose();
                }}
                className="p-1 theme-text-secondary hover:theme-text-primary cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-2 px-4 pt-3 pb-2 border-b theme-border">
              {(
                [
                  { id: 'license', label: 'MIT License' },
                  { id: 'terms', label: 'Terms of Use' },
                  { id: 'privacy', label: 'Privacy Policy' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    void playPs5Sound('select');
                    setTab(t.id);
                  }}
                  className={
                    tab === t.id
                      ? 'sony-btn-primary px-3 py-1.5 text-[10px] tracking-[0.1em] uppercase cursor-pointer'
                      : 'sony-btn-secondary px-3 py-1.5 text-[10px] tracking-[0.1em] uppercase cursor-pointer'
                  }
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="p-4 overflow-y-auto flex-1 space-y-3 text-xs leading-relaxed">
              {tab === 'license' && (
                <pre className="whitespace-pre-wrap font-mono text-[11px] theme-text-primary p-3 rounded-[8px] border theme-border" style={{ backgroundColor: 'var(--app-surface-raised)' }}>
                  {MIT_LICENSE_TEXT}
                </pre>
              )}
              {tab === 'terms' && (
                <div className="space-y-3">
                  <p className="font-mono text-[10px] uppercase tracking-[0.1em] theme-text-secondary">
                    Last updated: December 18, 2026
                  </p>
                  {TERMS_POINTS.map((p, i) => (
                    <div key={p.title} className="p-3 rounded-[8px] border theme-border" style={{ backgroundColor: 'var(--app-surface-raised)' }}>
                      <div className="font-semibold theme-text-primary mb-1">
                        {i + 1}. {p.title}
                      </div>
                      <p className="theme-text-secondary">{p.body}</p>
                    </div>
                  ))}
                </div>
              )}
              {tab === 'privacy' && (
                <div className="space-y-3">
                  <p className="font-mono text-[10px] uppercase tracking-[0.1em] theme-text-secondary">
                    Last updated: December 18, 2026
                  </p>
                  {PRIVACY_POINTS.map((p, i) => (
                    <div key={p.title} className="p-3 rounded-[8px] border theme-border" style={{ backgroundColor: 'var(--app-surface-raised)' }}>
                      <div className="font-semibold theme-text-primary mb-1">
                        {i + 1}. {p.title}
                      </div>
                      <p className="theme-text-secondary">{p.body}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-t theme-border">
              <a
                href="./downloads/SHA256SUMS.txt"
                download="SHA256SUMS.txt"
                className="font-mono text-[10px] uppercase tracking-[0.08em] theme-accent-text hover:underline"
              >
                Download SHA256SUMS.txt
              </a>
              <button
                type="button"
                onClick={() => {
                  void playPs5Sound('back');
                  onClose();
                }}
                className="sony-btn-primary px-4 py-1.5 text-[10.5px] uppercase tracking-[0.1em] cursor-pointer"
              >
                Close
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
