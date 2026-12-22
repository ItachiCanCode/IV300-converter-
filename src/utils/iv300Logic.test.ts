import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPipelinePreview,
  computeTargetDimensions,
  DEFAULT_CONFIG,
  parsePlexMediaName,
} from './iv300Logic';

test('Plex movie and TV naming matches Python engine', () => {
  assert.equal(
    parsePlexMediaName('2001.A.Space.Odyssey.1968.1080p.BluRay.x265-SPARKS.mkv').relativePath,
    'IV300 Library/2001 A Space Odyssey (1968)/2001 A Space Odyssey (1968).mkv'
  );
  assert.equal(
    parsePlexMediaName('Spider-Man.No.Way.Home.2021.2160p.WEB-DL.DDP5.1.x265.mkv').relativePath,
    'IV300 Library/Spider-Man No Way Home (2021)/Spider-Man No Way Home (2021).mkv'
  );
  assert.equal(
    parsePlexMediaName('Breaking.Bad.S02E10.1080p.BluRay.x265.mkv').relativePath,
    'IV300 Library/Breaking Bad/Season 02/Breaking Bad - S02E10.mkv'
  );
});

test('Target 1080p scaling obeys Max 1080p vs Always 1080p', () => {
  assert.deepEqual(computeTargetDimensions(3840, 1600, 'Max 1080p'), {
    width: 1920,
    height: 800,
    needsResize: true,
  });
  assert.deepEqual(computeTargetDimensions(1280, 720, 'Max 1080p'), {
    width: 1280,
    height: 720,
    needsResize: false,
  });
  assert.deepEqual(computeTargetDimensions(1280, 720, 'Always 1080p'), {
    width: 1920,
    height: 1080,
    needsResize: true,
  });
  assert.deepEqual(computeTargetDimensions(0, -100, 'Max 1080p'), {
    width: 1920,
    height: 1080,
    needsResize: false,
  });
  assert.deepEqual(computeTargetDimensions(Number.NaN, Number.POSITIVE_INFINITY, 'Always 1080p'), {
    width: 1920,
    height: 1080,
    needsResize: false,
  });
});

test('Pipeline preview gates GPU FAST PATH when HDR tone-map is enabled', () => {
  const hdrPipes = buildPipelinePreview(DEFAULT_CONFIG);
  assert.equal(hdrPipes[0].name, 'GPU FAST PATH');
  assert.equal(hdrPipes[0].available, false);
  assert.equal(hdrPipes[3].name, 'CPU');
  assert.match(hdrPipes[3].command, /-crf 22/);

  const sdrPipes = buildPipelinePreview({ ...DEFAULT_CONFIG, srcHdr: false });
  assert.equal(sdrPipes[0].available, true);
  assert.ok(!sdrPipes[0].command.includes('-pix_fmt'));
});

test('PS5 sound slices map every UI event to valid MP3 windows', async () => {
  const {
    PS5_AUDIO_URL,
    PS5_SOUND_SLICES,
    isPs5SfxEnabled,
    resolvePs5Slice,
    setPs5SfxEnabled,
  } = await import('./ps5Audio');

  assert.match(PS5_AUDIO_URL, /ALL_PS5_SOUNDS.*\.mp3$/);
  const events = ['nav', 'select', 'back', 'start', 'complete', 'error', 'startup'] as const;
  for (const ev of events) {
    const s = resolvePs5Slice(ev);
    assert.ok(s && PS5_SOUND_SLICES[ev], `Missing slice for ${ev}`);
    assert.ok(s.offset > 0 && s.offset < 18, `Invalid offset for ${ev}`);
    assert.ok(s.duration >= 0.3 && s.duration <= 1.25, `Invalid duration for ${ev}`);
    assert.ok(s.volume > 0 && s.volume <= 1.0, `Invalid volume for ${ev}`);
  }

  assert.equal(isPs5SfxEnabled(), true);
  assert.equal(setPs5SfxEnabled(false), false);
  assert.equal(isPs5SfxEnabled(), false);
  assert.equal(setPs5SfxEnabled(true), true);
  assert.equal(isPs5SfxEnabled(), true);
});

test('Hardware preset scoring & watchdog step-down are deterministic', async () => {
  const { classifyGpuRenderer, scoreHardwarePreset, stepDownPreset } = await import('./hardwarePerf');

  assert.equal(classifyGpuRenderer('ANGLE (Google, Vulkan 1.3 SwiftShader)'), 'software');
  assert.equal(classifyGpuRenderer('Adreno (TM) 740'), 'flagship');
  assert.equal(classifyGpuRenderer('Adreno (TM) 642L'), 'midrange');
  assert.equal(classifyGpuRenderer('Intel UHD Graphics 620'), 'integrated');

  // Low-power / reduced-motion always recommends low
  assert.equal(
    scoreHardwarePreset({
      deviceClass: 'mobile',
      cpuCores: 12,
      deviceMemoryGb: 16,
      dpr: 3,
      estimatedHz: 120,
      gpuRenderer: 'Adreno (TM) 750',
      gpuTier: 'flagship',
      lowPowerSignal: true,
      prefersReducedMotion: false,
      restricted: false,
    }),
    'low'
  );

  // Restricted browser safely defaults to medium
  assert.equal(
    scoreHardwarePreset({
      deviceClass: 'desktop',
      cpuCores: null,
      deviceMemoryGb: null,
      dpr: 2,
      estimatedHz: 60,
      gpuRenderer: 'Unknown',
      gpuTier: 'unknown',
      lowPowerSignal: false,
      prefersReducedMotion: false,
      restricted: true,
    }),
    'medium'
  );

  // Flagship 120Hz device recommends extreme
  assert.equal(
    scoreHardwarePreset({
      deviceClass: 'mobile',
      cpuCores: 10,
      deviceMemoryGb: 12,
      dpr: 3,
      estimatedHz: 120,
      gpuRenderer: 'Adreno (TM) 750',
      gpuTier: 'flagship',
      lowPowerSignal: false,
      prefersReducedMotion: false,
      restricted: false,
    }),
    'extreme'
  );

  // Midrange 8-core 8GB device recommends high
  assert.equal(
    scoreHardwarePreset({
      deviceClass: 'mobile',
      cpuCores: 8,
      deviceMemoryGb: 8,
      dpr: 2.5,
      estimatedHz: 60,
      gpuRenderer: 'Adreno (TM) 642L',
      gpuTier: 'midrange',
      lowPowerSignal: false,
      prefersReducedMotion: false,
      restricted: false,
    }),
    'high'
  );

  assert.equal(stepDownPreset('extreme'), 'high');
  assert.equal(stepDownPreset('high'), 'medium');
  assert.equal(stepDownPreset('medium'), 'low');
  assert.equal(stepDownPreset('low'), null);
});


