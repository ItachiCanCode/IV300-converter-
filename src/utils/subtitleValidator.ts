export interface SubtitleCue {
  index: number;
  startSec: number;
  endSec: number;
  startRaw: string;
  endRaw: string;
  text: string;
}

export interface SubtitleIssue {
  level: 'warn' | 'error';
  message: string;
  cueIndex?: number;
}

export interface SubtitleValidationResult {
  format: 'srt' | 'vtt' | 'unknown';
  hasBom: boolean;
  cueCount: number;
  durationSec: number;
  maxLineChars: number;
  issues: SubtitleIssue[];
  cues: SubtitleCue[];
  normalizedSrt: string;
}

const TIMESTAMP_RE =
  /(\d{2}):(\d{2}):(\d{2})[,.](\d{3})\s*-->\s*(\d{2}):(\d{2}):(\d{2})[,.](\d{3})/;
const VTT_SHORT_TS_RE = /(\d{2}):(\d{2})\.(\d{3})\s*-->\s*(\d{2}):(\d{2})\.(\d{3})/;

function toSeconds(h: string, m: string, s: string, ms: string): number {
  return Number(h) * 3600 + Number(m) * 60 + Number(s) + Number(ms) / 1000;
}

export function formatSrtTimestamp(totalSec: number): string {
  const clamped = Math.max(0, totalSec);
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = Math.floor(clamped % 60);
  const ms = Math.round((clamped - Math.floor(clamped)) * 1000) % 1000;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(
    2,
    '0'
  )},${String(ms).padStart(3, '0')}`;
}

export function stripSubtitleTags(text: string): string {
  return text.replace(/<[^>]+>/g, '').replace(/\{[^}]+\}/g, '').trim();
}

export function validateSubtitleText(raw: string): SubtitleValidationResult {
  const hasBom = raw.startsWith('\uFEFF');
  const cleaned = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const trimmed = cleaned.trim();
  const issues: SubtitleIssue[] = [];

  if (!trimmed) {
    return {
      format: 'unknown',
      hasBom,
      cueCount: 0,
      durationSec: 0,
      maxLineChars: 0,
      issues: [{ level: 'error', message: 'Subtitle file is empty.' }],
      cues: [],
      normalizedSrt: '',
    };
  }

  const isVtt = /^WEBVTT(?:\s|$)/i.test(trimmed);
  const blocks = trimmed.split(/\n{2,}/);
  const cues: SubtitleCue[] = [];
  let maxLineChars = 0;

  if (hasBom) {
    issues.push({
      level: 'warn',
      message: 'UTF-8 BOM detected — stripping BOM prevents stray glyph boxes during burn-in.',
    });
  }

  if (/\uFFFD/.test(cleaned)) {
    issues.push({
      level: 'error',
      message: 'Encoding replacement glyphs () found — re-save source file as UTF-8.',
    });
  }

  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trimEnd());
    if (lines.length === 0) continue;
    if (/^WEBVTT/i.test(lines[0]) || /^NOTE(?:\s|$)/i.test(lines[0])) continue;

    let tsIdx = -1;
    let startSec = 0;
    let endSec = 0;
    let startRaw = '';
    let endRaw = '';

    for (let i = 0; i < Math.min(2, lines.length); i++) {
      const full = lines[i].match(TIMESTAMP_RE);
      if (full) {
        tsIdx = i;
        startSec = toSeconds(full[1], full[2], full[3], full[4]);
        endSec = toSeconds(full[5], full[6], full[7], full[8]);
        startRaw = `${full[1]}:${full[2]}:${full[3]},${full[4]}`;
        endRaw = `${full[5]}:${full[6]}:${full[7]},${full[8]}`;
        break;
      }
      const short = lines[i].match(VTT_SHORT_TS_RE);
      if (short) {
        tsIdx = i;
        startSec = toSeconds('00', short[1], short[2], short[3]);
        endSec = toSeconds('00', short[4], short[5], short[6]);
        startRaw = `00:${short[1]}:${short[2]},${short[3]}`;
        endRaw = `00:${short[4]}:${short[5]},${short[6]}`;
        break;
      }
    }

    if (tsIdx === -1) continue;

    const textLines = lines.slice(tsIdx + 1).filter((l) => l.trim().length > 0);
    const text = textLines.join('\n');
    const cueIndex = cues.length + 1;

    if (endSec <= startSec) {
      issues.push({
        level: 'error',
        cueIndex,
        message: `Cue #${cueIndex} ends before it starts (${startRaw} → ${endRaw}).`,
      });
    }

    if (cues.length > 0 && startSec < cues[cues.length - 1].endSec - 0.02) {
      issues.push({
        level: 'warn',
        cueIndex,
        message: `Cue #${cueIndex} overlaps previous cue timing.`,
      });
    }

    for (const line of textLines) {
      const plainLen = stripSubtitleTags(line).length;
      if (plainLen > maxLineChars) maxLineChars = plainLen;
    }

    if (textLines.length > 2) {
      issues.push({
        level: 'warn',
        cueIndex,
        message: `Cue #${cueIndex} has ${textLines.length} lines (2 lines max recommended on 1080p TV).`,
      });
    }

    if (textLines.some((l) => stripSubtitleTags(l).length > 46)) {
      issues.push({
        level: 'warn',
        cueIndex,
        message: `Cue #${cueIndex} exceeds 46 chars/line — may wrap awkwardly when burned in.`,
      });
    }

    cues.push({ index: cueIndex, startSec, endSec, startRaw, endRaw, text });
  }

  const format: SubtitleValidationResult['format'] = isVtt
    ? 'vtt'
    : cues.length > 0
    ? 'srt'
    : 'unknown';

  if (cues.length === 0) {
    issues.push({
      level: 'error',
      message: 'No valid SRT or WebVTT cues found.',
    });
  }

  const normalizedSrt = cues
    .map((cue) => `${cue.index}\n${cue.startRaw} --> ${cue.endRaw}\n${cue.text}`)
    .join('\n\n');

  const durationSec = cues.length > 0 ? Math.max(...cues.map((c) => c.endSec)) : 0;

  return {
    format,
    hasBom,
    cueCount: cues.length,
    durationSec,
    maxLineChars,
    issues,
    cues,
    normalizedSrt: normalizedSrt ? `${normalizedSrt}\n` : '',
  };
}

export interface AutoFixResult {
  cues: SubtitleCue[];
  normalizedSrt: string;
  changes: string[];
}

function wrapLineAtMax(line: string, maxChars: number): string[] {
  const words = line.trim().split(/\s+/);
  const out: string[] = [];
  let current = '';
  for (const w of words) {
    if (!current) {
      current = w;
    } else if (current.length + 1 + w.length <= maxChars) {
      current = `${current} ${w}`;
    } else {
      out.push(current);
      current = w;
    }
  }
  if (current) out.push(current);
  return out.length > 0 ? out : [line];
}

export function wrapCueText(text: string, maxChars = 46): { text: string; wrapped: boolean } {
  const rawLines = text.split('\n');
  let wrapped = false;
  const result: string[] = [];
  for (const raw of rawLines) {
    if (stripSubtitleTags(raw).length > maxChars) {
      const parts = wrapLineAtMax(raw, maxChars);
      if (parts.length > 1) wrapped = true;
      result.push(...parts);
    } else {
      result.push(raw);
    }
  }
  if (result.length > 2) {
    wrapped = true;
    const head = result[0];
    const tail = result.slice(1).join(' ');
    return { text: `${head}\n${tail}`, wrapped };
  }
  return { text: result.join('\n'), wrapped };
}

/**
 * Produces a non-destructive shifted & auto-fixed SRT copy without mutating the source buffer.
 */
export function buildAutoFixedSrt(
  result: SubtitleValidationResult,
  options?: { shiftMs?: number; fixOverlaps?: boolean; wrapLines?: boolean; maxChars?: number }
): AutoFixResult {
  const shiftSec = Math.max(-5000, Math.min(5000, options?.shiftMs ?? 0)) / 1000;
  const fixOverlaps = options?.fixOverlaps ?? true;
  const wrapLines = options?.wrapLines ?? true;
  const maxChars = options?.maxChars ?? 46;

  const changes: string[] = [];
  if (result.hasBom) changes.push('Stripped UTF-8 BOM');
  if (shiftSec !== 0) {
    changes.push(`Shifted timing by ${shiftSec > 0 ? '+' : ''}${shiftSec.toFixed(2)}s`);
  }

  let fixedOverlaps = 0;
  let fixedEnds = 0;
  let wrappedCount = 0;
  const fixedCues: SubtitleCue[] = [];

  for (let i = 0; i < result.cues.length; i++) {
    const src = result.cues[i];
    let startSec = Math.max(0, src.startSec + shiftSec);
    let endSec = Math.max(0, src.endSec + shiftSec);

    if (fixOverlaps && i > 0) {
      const prevEnd = fixedCues[i - 1].endSec;
      if (startSec < prevEnd + 0.02) {
        startSec = prevEnd + 0.02;
        fixedOverlaps += 1;
      }
    }

    if (endSec <= startSec + 0.1) {
      endSec = startSec + 0.8;
      fixedEnds += 1;
    }

    let text = src.text;
    if (wrapLines) {
      const w = wrapCueText(text, maxChars);
      if (w.wrapped) wrappedCount += 1;
      text = w.text;
    }

    fixedCues.push({
      index: i + 1,
      startSec,
      endSec,
      startRaw: formatSrtTimestamp(startSec),
      endRaw: formatSrtTimestamp(endSec),
      text,
    });
  }

  if (fixedOverlaps > 0) changes.push(`Resolved ${fixedOverlaps} overlap${fixedOverlaps === 1 ? '' : 's'}`);
  if (fixedEnds > 0) changes.push(`Repaired ${fixedEnds} inverted duration${fixedEnds === 1 ? '' : 's'}`);
  if (wrappedCount > 0) changes.push(`Wrapped ${wrappedCount} long cue${wrappedCount === 1 ? '' : 's'}`);

  const normalizedSrt = fixedCues
    .map((cue) => `${cue.index}\n${cue.startRaw} --> ${cue.endRaw}\n${cue.text}`)
    .join('\n\n');

  return {
    cues: fixedCues,
    normalizedSrt: normalizedSrt ? `${normalizedSrt}\n` : '',
    changes,
  };
}

export const SAMPLE_SRT = `1
00:00:01,200 --> 00:00:04,500
Your dream has to feel real while you're in it.

2
00:00:04,600 --> 00:00:08,100
<i>Check center-channel dialogue at +3 dB
for crystal-clear late-night listening.</i>

3
00:00:08,400 --> 00:00:11,900
HT-IV300 direct USB playback: 1080p High@L4.1
`;
