import { type ChangeEvent, type DragEvent, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, FileText, Upload, Wand2 } from 'lucide-react';
import {
  buildAutoFixedSrt,
  SAMPLE_SRT,
  stripSubtitleTags,
  validateSubtitleText,
} from '../utils/subtitleValidator';
import { playPs5Sound } from '../utils/ps5Audio';

function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

export function SubtitleValidatorPanel() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('sample.en.srt');
  const [rawText, setRawText] = useState(SAMPLE_SRT);
  const [dragOver, setDragOver] = useState(false);
  const [selectedCue, setSelectedCue] = useState(0);
  const [shiftMs, setShiftMs] = useState(0);
  const [autoFixEnabled, setAutoFixEnabled] = useState(false);

  const result = useMemo(() => validateSubtitleText(rawText), [rawText]);
  const fixedResult = useMemo(
    () =>
      buildAutoFixedSrt(result, {
        shiftMs,
        fixOverlaps: autoFixEnabled,
        wrapLines: autoFixEnabled,
      }),
    [result, shiftMs, autoFixEnabled]
  );

  const displayCues = autoFixEnabled || shiftMs !== 0 ? fixedResult.cues : result.cues;
  const activeCue = displayCues[Math.min(selectedCue, Math.max(0, displayCues.length - 1))];
  const errorCount = result.issues.filter((i) => i.level === 'error').length;
  const warnCount = result.issues.filter((i) => i.level === 'warn').length;

  const loadFile = (file: File) => {
    if (file.size > 5 * 1024 * 1024) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        void playPs5Sound('select');
        setFileName(file.name);
        setRawText(reader.result);
        setSelectedCue(0);
        setShiftMs(0);
        setAutoFixEnabled(false);
      }
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) loadFile(file);
    e.target.value = '';
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) loadFile(file);
  };

  const handleDownloadCleanSrt = () => {
    const exportBody = autoFixEnabled || shiftMs !== 0 ? fixedResult.normalizedSrt : result.normalizedSrt;
    if (!exportBody) return;
    void playPs5Sound('complete');
    const outName = fileName.replace(/\.(srt|vtt|txt)$/i, '') + (autoFixEnabled || shiftMs !== 0 ? '.fixed.srt' : '.clean.srt');
    const bridge = typeof window !== 'undefined' ? window.iv300Desktop : undefined;
    if (bridge?.isElectron) {
      void bridge.exportFile({
        suggestedName: outName,
        content: exportBody,
        extension: '.txt',
      });
      return;
    }
    const blob = new Blob([exportBody], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = outName;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
      className={`apple-glass-subtle rounded-[18px] p-4 sm:p-5 space-y-4 border transition-colors ${
        dragOver ? 'border-white/70 bg-white/[0.06]' : 'border-white/12'
      }`}
    >
      <input
        ref={fileRef}
        type="file"
        accept=".srt,.vtt,.txt"
        onChange={handleFileChange}
        className="sr-only"
      />

      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <FileText className="w-4 h-4 theme-accent-text shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <h4 className="text-[12.5px] font-semibold theme-text-primary truncate">
              SRT / VTT Subtitle Validator &amp; Preview
            </h4>
            <p className="text-[10.5px] font-mono theme-text-muted truncate">
              {fileName} · {result.format.toUpperCase()} · {result.cueCount} cue
              {result.cueCount === 1 ? '' : 's'} · {formatDuration(result.durationSec)} · max{' '}
              {result.maxLineChars} chars/line
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              void playPs5Sound('select');
              fileRef.current?.click();
            }}
            className="sony-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1 text-[10.5px] cursor-pointer"
          >
            <Upload className="w-3 h-3" aria-hidden="true" />
            Drop / Open
          </button>
          <button
            type="button"
            onClick={() => {
              void playPs5Sound('select');
              setAutoFixEnabled((v) => !v);
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[10.5px] rounded-[8px] border cursor-pointer transition-colors ${
              autoFixEnabled
                ? 'border-white/70 bg-white/15 text-white'
                : 'border-white/15 bg-black/45 theme-text-secondary hover:text-white'
            }`}
          >
            <Wand2 className="w-3 h-3" aria-hidden="true" />
            {autoFixEnabled ? 'Auto-Fix ON' : 'Auto-Fix Preview'}
          </button>
          <button
            type="button"
            disabled={!result.normalizedSrt}
            onClick={handleDownloadCleanSrt}
            className="sony-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1 text-[10.5px] cursor-pointer disabled:opacity-45"
          >
            <Download className="w-3 h-3" aria-hidden="true" />
            {autoFixEnabled || shiftMs !== 0 ? 'Export Fixed SRT' : 'Clean SRT'}
          </button>
        </div>
      </div>

      {/* Non-destructive Time-Shift Control (-5.0s .. +5.0s) */}
      <div className="flex flex-wrap items-center gap-3 rounded-[10px] border border-white/10 bg-black/35 px-3 py-2">
        <label
          htmlFor="iv300-sub-shift"
          className="font-mono text-[10px] uppercase tracking-[0.08em] theme-text-muted shrink-0"
        >
          Time Shift
        </label>
        <input
          id="iv300-sub-shift"
          type="range"
          min={-5000}
          max={5000}
          step={100}
          value={shiftMs}
          onChange={(e) => setShiftMs(Number(e.target.value))}
          className="flex-1 min-w-[140px] accent-white cursor-pointer"
        />
        <span className="font-mono text-[10.5px] tabular-nums theme-text-primary w-14 text-right">
          {shiftMs > 0 ? '+' : ''}
          {(shiftMs / 1000).toFixed(1)}s
        </span>
        {shiftMs !== 0 && (
          <button
            type="button"
            onClick={() => setShiftMs(0)}
            className="font-mono text-[9.5px] px-1.5 py-0.5 rounded-[4px] border border-white/15 bg-white/[0.06] text-white/80 hover:text-white cursor-pointer"
          >
            Reset
          </button>
        )}
      </div>

      {/* Live 16:9 TV Burn-In Preview Frame */}
      <div className="relative aspect-[16/5] min-h-[96px] rounded-[12px] border border-white/15 bg-gradient-to-b from-[#0C1018] via-[#07090E] to-black flex flex-col justify-end items-center px-4 py-3 text-center overflow-hidden">
        <span className="absolute top-2 left-2.5 font-mono text-[9px] uppercase tracking-[0.08em] text-white/45">
          1080p Burn-In Preview
          {autoFixEnabled || shiftMs !== 0 ? ' · Non-Destructive Copy' : ''}
        </span>
        {activeCue && (
          <span className="absolute top-2 right-2.5 font-mono text-[9px] tabular-nums text-white/55">
            {activeCue.startRaw.slice(0, 8)} → {activeCue.endRaw.slice(0, 8)}
          </span>
        )}
        {activeCue ? (
          <div className="max-w-[92%] px-3 py-1 rounded-[4px] bg-black/75 border border-white/10">
            <p className="text-[12.5px] sm:text-[14px] leading-snug text-white whitespace-pre-line font-sans drop-shadow">
              {stripSubtitleTags(activeCue.text)}
            </p>
          </div>
        ) : (
          <p className="text-[11px] font-mono text-white/40">No valid cue selected</p>
        )}
      </div>

      {/* Cue selector pills */}
      {displayCues.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {displayCues.slice(0, 8).map((cue, idx) => (
            <button
              key={cue.index}
              type="button"
              onClick={() => {
                void playPs5Sound('nav');
                setSelectedCue(idx);
              }}
              className={`font-mono text-[10px] px-2 py-0.5 rounded-[5px] border cursor-pointer transition-colors ${
                selectedCue === idx
                  ? 'border-white/60 bg-white/14 text-white'
                  : 'border-white/10 bg-black/40 theme-text-muted hover:text-white'
              }`}
            >
              #{cue.index} {cue.startRaw.slice(3, 8)}
            </button>
          ))}
        </div>
      )}

      {/* Non-destructive Auto-Fix summary */}
      {(autoFixEnabled || shiftMs !== 0) && fixedResult.changes.length > 0 && (
        <div className="rounded-[8px] border border-emerald-400/25 bg-emerald-500/10 px-3 py-1.5 text-[11px] font-mono text-emerald-200">
          Export preview: {fixedResult.changes.join(' · ')} (source file unchanged)
        </div>
      )}

      {/* Validation summary */}
      <div className="space-y-1.5">
        {result.issues.length === 0 ? (
          <div className="flex items-center gap-2 text-[11.5px] text-emerald-300 font-mono">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>UTF-8 clean · No timing overlaps or line-length warnings.</span>
          </div>
        ) : (
          <div className="space-y-1">
            <div className="text-[10.5px] font-mono uppercase tracking-[0.06em] theme-text-muted">
              {errorCount} error{errorCount === 1 ? '' : 's'} · {warnCount} warning
              {warnCount === 1 ? '' : 's'}
            </div>
            {result.issues.slice(0, 4).map((iss, idx) => (
              <div
                key={`${idx}-${iss.message}`}
                className={`flex items-start gap-1.5 text-[11.5px] ${
                  iss.level === 'error' ? 'text-rose-300' : 'text-amber-300'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{iss.message}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
