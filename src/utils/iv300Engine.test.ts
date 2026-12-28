import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeConversionMetrics,
  computeDimensionsWithRounding,
  createSessionBundle,
  DEFAULT_EXTENDED_CONFIG,
  escapeCsvCell,
  exportBatchCsv,
  exportBatchJson,
  exportBatchMarkdown,
  generateSensitivityMatrix,
  migrateConfigToV3,
  parseBatchInput,
  parseCsvLine,
  parseSessionBundle,
  roundToStep,
} from './iv300Engine';
import {
  IPC_CHANNELS,
  isSafeExternalUrl,
  sanitizeSuggestedFilename,
  validateBatchFilePath,
  validateExportRequest,
  validateLogEntry,
  validateTrayState,
  validateWindowAction,
} from '../../electron/ipc';

test('Dimension rounding obeys mod-2, mod-8, and mod-16 alignment', () => {
  const mod2 = computeDimensionsWithRounding(3840, 1600, 'Max 1080p', 'mod2');
  assert.equal(mod2.width, 1920);
  assert.equal(mod2.height, 800);
  assert.equal(mod2.width % 2, 0);
  assert.equal(mod2.height % 2, 0);

  const mod16 = computeDimensionsWithRounding(1920, 1080, 'Always 1080p', 'mod16');
  assert.equal(mod16.width, 1920);
  assert.equal(mod16.height, 1072);
  assert.equal(mod16.width % 16, 0);
  assert.equal(mod16.height % 16, 0);

  const mod8 = computeDimensionsWithRounding(1281, 721, 'Max 1080p', 'mod8');
  assert.equal(mod8.width % 8, 0);
  assert.equal(mod8.height % 8, 0);
});

test('Step rounding handles audio gain precision', () => {
  assert.equal(roundToStep(3.74, 0.5), 3.5);
  assert.equal(roundToStep(3.76, 0.5), 4.0);
  assert.equal(roundToStep(3.76, 1), 4);
  assert.equal(roundToStep(3.76, 0.1), 3.8000000000000003);
});

test('Schema migration v2 -> v3 preserves valid fields and clamps invalid values', () => {
  const migrated = migrateConfigToV3({
    encoder: 'CPU x264',
    quality: 99,
    upmixStereo: true,
    audioDelayMs: -9999,
    srcWidth: -50,
    formulaModel: 'cinema',
    precision: 3,
  });
  assert.equal(migrated.schemaVersion, 3);
  assert.equal(migrated.encoder, 'CPU x264');
  assert.equal(migrated.quality, 30);
  assert.equal(migrated.upmixMode, 'Cinema 5.1');
  assert.equal(migrated.audioDelayMs, -500);
  assert.equal(migrated.srcWidth, 16);
  assert.equal(migrated.formulaModel, 'cinema');
  assert.equal(migrated.precision, 3);
});

test('Conversion metrics flag H.264 Level 4.1 violation and negative delay trim', () => {
  const bad = computeConversionMetrics({
    ...DEFAULT_EXTENDED_CONFIG,
    srcWidth: 1920,
    srcHeight: 1080,
    srcFps: 60,
    targetLevelOverride: '4.1',
    audioDelayMs: -120,
  });
  assert.ok(bad.warnings.some((w) => w.id === 'level-exceeded' && w.severity === 'error'));
  assert.ok(bad.warnings.some((w) => w.id === 'negative-delay' && w.severity === 'warning'));
  assert.ok(bad.formulaSteps.length >= 4);
});

test('Sensitivity matrix produces monotonic CQ-to-size curve with tolerance bands', () => {
  const rows = generateSensitivityMatrix(DEFAULT_EXTENDED_CONFIG, 14, 30, 4);
  assert.equal(rows.length, 5);
  assert.ok(rows[0].estimatedSizeMb > rows[4].estimatedSizeMb);
  for (const r of rows) {
    assert.ok(r.sizeLowMb < r.estimatedSizeMb && r.estimatedSizeMb < r.sizeHighMb);
  }
});

test('Batch parser handles CSV quotes, JSON arrays, TXT lines, and error detection', () => {
  assert.deepEqual(parseCsvLine('"Movie, The.2020.mkv",1920,1080'), [
    'Movie, The.2020.mkv',
    '1920',
    '1080',
  ]);

  const csvRes = parseBatchInput(
    'filename,width,height,fps\nInception.2010.2160p.mkv,3840,1600,23.976\nCON.bad.mkv,1920,1080,24\n../escape.mkv,1920,1080,24',
    'list.csv',
    DEFAULT_EXTENDED_CONFIG
  );
  assert.equal(csvRes.format, 'csv');
  assert.equal(csvRes.rows.length, 3);
  assert.equal(csvRes.rows[0].status, 'valid');
  assert.equal(csvRes.rows[1].status, 'error');
  assert.equal(csvRes.rows[2].status, 'warning');

  const jsonRes = parseBatchInput(
    JSON.stringify([{ filename: 'Blade.Runner.2049.2017.2160p.mkv', width: 3840, height: 1608 }]),
    'list.json',
    DEFAULT_EXTENDED_CONFIG
  );
  assert.equal(jsonRes.format, 'json');
  assert.equal(jsonRes.rows[0].parsed?.title, 'Blade Runner 2049');

  const txtRes = parseBatchInput('# comment\nMovie.A.2022.1080p.mkv\n\nShow.S01E02.mkv', 'list.txt', DEFAULT_EXTENDED_CONFIG);
  assert.equal(txtRes.format, 'txt');
  assert.equal(txtRes.rows.length, 2);

  // Formula-injection neutralization in CSV export
  assert.equal(escapeCsvCell('=CMD("calc")'), `"'=CMD(""calc"")"`);
  assert.ok(exportBatchCsv(csvRes.rows).includes('TargetPath'));
  assert.ok(exportBatchJson(csvRes.rows).includes('iv300-batch-export'));
  assert.ok(exportBatchMarkdown(csvRes.rows).includes('| # | Source |'));
});

test('Session bundle round-trips cleanly', () => {
  const metrics = computeConversionMetrics(DEFAULT_EXTENDED_CONFIG);
  const bundle = createSessionBundle('Inception.2010.mkv', DEFAULT_EXTENDED_CONFIG, [], metrics);
  const restored = parseSessionBundle(JSON.stringify(bundle));
  assert.equal(restored.ok, true);
  if (restored.ok) {
    assert.equal(restored.sampleName, 'Inception.2010.mkv');
    assert.equal(restored.config.schemaVersion, 3);
  }
});

test('Electron IPC validators enforce strict allowlists and block unsafe inputs', () => {
  assert.equal(IPC_CHANNELS.APP_GET_INFO, 'iv300:app:get-info');

  assert.equal(isSafeExternalUrl('https://github.com/ItachiCanCode/IV300-converter-'), true);
  assert.equal(isSafeExternalUrl('http://github.com'), false);
  assert.equal(isSafeExternalUrl('javascript:alert(1)'), false);
  assert.equal(isSafeExternalUrl('https://127.0.0.1/secret'), false);
  assert.equal(isSafeExternalUrl('https://user:pass@example.com'), false);

  assert.equal(sanitizeSuggestedFilename('../../evil<>:name.csv'), 'evil___name.csv');

  assert.equal(validateBatchFilePath('/tmp/data.csv').ok, true);
  assert.equal(validateBatchFilePath('/tmp/malware.exe').ok, false);
  assert.equal(validateBatchFilePath('/tmp/bad\0.csv').ok, false);

  assert.equal(
    validateExportRequest({ suggestedName: 'out.json', content: '{}', extension: '.json' }).ok,
    true
  );
  assert.equal(
    validateExportRequest({ suggestedName: 'out.exe', content: 'x', extension: '.exe' }).ok,
    false
  );

  assert.ok(validateLogEntry({ level: 'info', scope: 'test', message: 'ok' }));
  assert.equal(validateLogEntry({ level: 'invalid', scope: 'test', message: 'bad' }), null);

  assert.equal(validateTrayState('verified'), 'verified');
  assert.equal(validateTrayState('hacked'), null);

  assert.equal(validateWindowAction('minimize'), 'minimize');
  assert.equal(validateWindowAction('exec'), null);
});
