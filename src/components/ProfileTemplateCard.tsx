import { type ChangeEvent, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, FileJson, Upload } from 'lucide-react';
import type { WorkbenchConfig } from '../utils/iv300Logic';
import {
  buildProfileTemplate,
  downloadProfileTemplate,
  parseProfileTemplateJson,
  serializeProfileTemplate,
} from '../utils/profileTemplate';
import { playPs5Sound } from '../utils/ps5Audio';

function copyJsonText(text: string, onDone: () => void): void {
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
  const bridge = typeof window !== 'undefined' ? window.iv300Desktop : undefined;
  if (bridge?.isElectron) {
    void bridge.writeClipboard(text).then((res) => {
      if (res.ok) onDone();
      else fallback();
    }).catch(fallback);
    return;
  }
  if (navigator.clipboard?.writeText) {
    void navigator.clipboard.writeText(text).then(onDone).catch(fallback);
  } else {
    fallback();
  }
}

export function ProfileTemplateCard({
  config,
  onImportConfig,
}: {
  config: WorkbenchConfig;
  onImportConfig: (next: WorkbenchConfig, name: string) => void;
}) {
  const [profileName, setProfileName] = useState('');
  const [profileDesc, setProfileDesc] = useState('');
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const template = useMemo(
    () => buildProfileTemplate(config, { name: profileName, description: profileDesc }),
    [config, profileName, profileDesc]
  );

  const jsonPreview = useMemo(() => serializeProfileTemplate(template), [template]);

  const handleExport = () => {
    void playPs5Sound('complete');
    const bridge = typeof window !== 'undefined' ? window.iv300Desktop : undefined;
    if (bridge?.isElectron) {
      const suggestedName = `iv300-${template.target.videoCodec}-profile.iv300.json`;
      void bridge
        .exportFile({
          suggestedName,
          content: jsonPreview,
          extension: '.json',
        })
        .then((res) => {
          if (!res.canceled && res.savedPath) {
            setFeedback({ kind: 'ok', text: `Exported ${res.savedPath}` });
            window.setTimeout(() => setFeedback(null), 2600);
          }
        })
        .catch(() => {
          setFeedback({ kind: 'err', text: 'Failed to save profile template.' });
        });
      return;
    }
    const filename = downloadProfileTemplate(template);
    setFeedback({ kind: 'ok', text: `Exported ${filename}` });
    window.setTimeout(() => setFeedback(null), 2600);
  };

  const handleCopy = () => {
    copyJsonText(jsonPreview, () => {
      void playPs5Sound('select');
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    });
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 512_000) {
      void playPs5Sound('error');
      setFeedback({ kind: 'err', text: 'Profile file is too large (max 512 KB).' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = parseProfileTemplateJson(String(reader.result || ''));
      if (!result.ok) {
        void playPs5Sound('error');
        setFeedback({ kind: 'err', text: result.error });
        return;
      }
      void playPs5Sound('select');
      setProfileName(result.name);
      setProfileDesc(result.description);
      onImportConfig(result.config, result.name);
      setFeedback({ kind: 'ok', text: `Loaded profile "${result.name}"` });
      window.setTimeout(() => setFeedback(null), 2800);
    };
    reader.onerror = () => {
      void playPs5Sound('error');
      setFeedback({ kind: 'err', text: 'Unable to read profile file.' });
    };
    reader.readAsText(file);
  };

  return (
    <div className="apple-glass-subtle rounded-[16px] p-4 sm:p-5 space-y-4 border border-white/12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-[10px] border border-white/15 bg-white/[0.06] inline-flex items-center justify-center shrink-0">
            <FileJson className="w-4 h-4 theme-accent-text" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="text-[13px] font-semibold theme-text-primary">
              Reusable JSON Profile Template
            </div>
            <div className="text-[11px] theme-text-muted">
              Export all current FFmpeg video, audio DSP, subtitle, and library settings or import a saved profile.
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
            className="hidden"
            aria-label="Import JSON profile template"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="sony-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            Import
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="sony-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                Copy JSON
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="sony-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[11px] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Export .json
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <label
            htmlFor="profile-template-name"
            className="block text-[10.5px] font-mono uppercase tracking-[0.06em] theme-text-muted"
          >
            Profile Name (optional)
          </label>
          <input
            id="profile-template-name"
            type="text"
            value={profileName}
            onChange={(e) => setProfileName(e.target.value)}
            placeholder={template.name}
            className="w-full rounded-[10px] border border-white/12 bg-black/50 px-3 py-2 text-[12px] theme-text-primary focus:outline-none focus:border-white/40 transition-colors"
          />
        </div>
        <div className="space-y-1">
          <label
            htmlFor="profile-template-desc"
            className="block text-[10.5px] font-mono uppercase tracking-[0.06em] theme-text-muted"
          >
            Notes / Description (optional)
          </label>
          <input
            id="profile-template-desc"
            type="text"
            value={profileDesc}
            onChange={(e) => setProfileDesc(e.target.value)}
            placeholder={template.description}
            className="w-full rounded-[10px] border border-white/12 bg-black/50 px-3 py-2 text-[12px] theme-text-primary focus:outline-none focus:border-white/40 transition-colors"
          />
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-[10px] border px-3 py-2 text-[11.5px] font-mono ${
            feedback.kind === 'err'
              ? 'border-red-400/35 bg-red-500/10 text-red-200'
              : 'border-emerald-400/35 bg-emerald-500/10 text-emerald-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <pre className="max-h-56 overflow-auto rounded-[10px] bg-black/60 border border-white/10 p-3 font-mono text-[10.5px] leading-relaxed theme-text-secondary">
        {jsonPreview}
      </pre>
    </div>
  );
}
