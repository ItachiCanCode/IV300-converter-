import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAutoFixedSrt,
  formatSrtTimestamp,
  validateSubtitleText,
} from './subtitleValidator';

test('formatSrtTimestamp formats hours, minutes, seconds, and milliseconds', () => {
  assert.equal(formatSrtTimestamp(0), '00:00:00,000');
  assert.equal(formatSrtTimestamp(3661.25), '01:01:01,250');
  assert.equal(formatSrtTimestamp(-2), '00:00:00,000');
});

test('validateSubtitleText flags BOM, overlaps, inverted cues, and long lines', () => {
  const raw =
    '\uFEFF1\n00:00:02,000 --> 00:00:05,000\nThis is a very long subtitle line that intentionally exceeds forty six characters on screen.\n\n' +
    '2\n00:00:04,000 --> 00:00:03,500\nShort overlap\n';
  const res = validateSubtitleText(raw);
  assert.equal(res.format, 'srt');
  assert.equal(res.hasBom, true);
  assert.equal(res.cueCount, 2);
  assert.ok(res.issues.some((i) => /BOM/i.test(i.message)));
  assert.ok(res.issues.some((i) => /overlaps/i.test(i.message)));
  assert.ok(res.issues.some((i) => /ends before/i.test(i.message)));
  assert.ok(res.issues.some((i) => /46 chars/i.test(i.message)));
});

test('validateSubtitleText handles WebVTT short timestamps', () => {
  const vtt = 'WEBVTT\n\n00:01.500 --> 00:04.250\nHello VTT cue\n';
  const res = validateSubtitleText(vtt);
  assert.equal(res.format, 'vtt');
  assert.equal(res.cueCount, 1);
  assert.equal(res.cues[0].startRaw, '00:00:01,500');
  assert.equal(res.cues[0].endRaw, '00:00:04,250');
  assert.equal(res.issues.length, 0);
});

test('buildAutoFixedSrt shifts timing, resolves overlaps, wraps lines, and keeps source intact', () => {
  const raw =
    '\uFEFF1\n00:00:01,000 --> 00:00:04,000\nThis line is long enough that it should wrap cleanly across two separate subtitle lines.\n\n' +
    '2\n00:00:03,000 --> 00:00:03,000\nOverlapping cue\n';
  const parsed = validateSubtitleText(raw);
  const originalStart = parsed.cues[0].startRaw;

  const fixed = buildAutoFixedSrt(parsed, { shiftMs: 1500, fixOverlaps: true, wrapLines: true });
  assert.equal(parsed.cues[0].startRaw, originalStart); // non-destructive
  assert.equal(fixed.cues[0].startRaw, '00:00:02,500');
  assert.ok(fixed.cues[1].startSec >= fixed.cues[0].endSec);
  assert.ok(fixed.cues[1].endSec > fixed.cues[1].startSec);
  assert.ok(fixed.cues[0].text.includes('\n'));
  assert.ok(fixed.normalizedSrt.startsWith('1\n00:00:02,500'));
  assert.ok(fixed.changes.some((c) => /BOM/i.test(c)));
  assert.ok(fixed.changes.some((c) => /Shifted/i.test(c)));
  assert.ok(fixed.changes.some((c) => /overlap/i.test(c)));
});
