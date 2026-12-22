import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { enrichPhotos } from './ocr.mjs';
import { hash } from './provenance.mjs';
import { duckdb, stage } from './stage.mjs';

const sourceId = 'town';
const row = {
  id: 'one', sourceId, url: 'https://example.org/event/482', title: "Town's parade",
  text: "Starts at 6 PM.\nDon't miss it.", fetchedAt: '2026-12-20T10:00:00.000Z',
  publishedAt: '2026-12-19T07:00:00.000Z', nativeId: '482',
};
const checks = [{ sourceId, status: 'ok', count: 1 }, { sourceId: 'school', status: 'empty', count: 0 }];
const batch = { observations: [row], checks };

test('Parquet retains immutable source batches and DuckDB returns the latest fetch per ID', async t => {
  const dir = await mkdtemp(join(tmpdir(), "dispatch's lake-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const first = await stage(batch, dir);
  const file = join(dir, 'lake', first.batchId, 'observations.parquet');
  const stamp = (await stat(file)).mtimeMs;
  const [evidence] = JSON.parse(await readFile(join(dir, 'lake', first.batchId, 'observations.json')));
  const { recordHash, ...captured } = evidence;
  assert.equal(recordHash, hash(JSON.stringify(captured)));
  assert.deepEqual(first.observations, [{ ...row, batchId: first.batchId, recordHash }]);
  for (const part of ['observations', 'checks']) {
    const pq = await readFile(join(dir, 'lake', first.batchId, part + '.parquet'));
    assert.equal(pq.subarray(0, 4).toString(), 'PAR1');
  }
  assert((await stat(join(dir, 'warehouse.duckdb'))).size > 0);
  assert.deepEqual(await stage({ ...batch, checks: checks.toReversed() }, dir), first);
  assert.equal((await stat(file)).mtimeMs, stamp);
  const newer = { ...row, fetchedAt: '2026-12-20T11:00:00.000Z' };
  const second = await stage({ observations: [newer], checks }, dir);
  assert.notEqual(second.observations[0].recordHash, recordHash);
  assert.deepEqual(second.observations, [{ ...newer, batchId: second.batchId, recordHash: second.observations[0].recordHash }]);
  const failed = await stage({ observations: [], checks: [{ sourceId, count: 0, status: 'error' }] }, dir);
  assert.deepEqual(failed.observations, second.observations);
  assert.deepEqual((await stage(batch, dir)).observations, second.observations);
  assert.equal((await readdir(join(dir, 'lake'))).length, 3);
});

test('reject invalid acquisitions before writing any batch', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'dispatch-invalid-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  for (const bad of [
    { observations: [row, row], checks },
    { observations: [row], checks: [] },
    { observations: [row], checks: [checks[0], checks[0]] },
    { observations: [row], checks: [{ sourceId, status: 'empty', count: 0 }] },
    ...[{ title: '  ' }, { url: '' }, { url: 'file:///tmp' }, { fetchedAt: 'broken' }]
      .map(patch => ({ observations: [{ ...row, ...patch }], checks })),
  ]) await assert.rejects(stage(bad, dir));
  assert.deepEqual(await readdir(dir), []);
});

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aPlkAAAAASUVORK5CYII=', 'base64');
const photo = { artifactId: hash(png), position: 0, mimeType: 'image/png', byteLength: png.length };

async function post(dir, id) {
  const url = 'https://www.instagram.com/p/' + id + '/';
  const raw = JSON.stringify({ ownerUsername: 'town', shortCode: id, url, caption: row.text });
  const rawArtifactId = hash(raw);
  const originals = join(dir, 'lake', 'original');
  await mkdir(originals, { recursive: true });
  await writeFile(join(originals, rawArtifactId + '.json'), raw);
  await writeFile(join(originals, photo.artifactId), png);
  return { ...row, id, nativeId: id, url, rawArtifactId, media: [photo] };
}

function sql(dir, query) {
  return JSON.parse(execFileSync(duckdb(), ['-no-init', '-batch', '-bail', '-json', 'warehouse.duckdb', '-c', query],
    { cwd: dir, env: { PATH: process.env.PATH, HOME: dir }, encoding: 'utf8' }) || '[]');
}

test('photo history retains each post and position while silver deduplicates bytes and gold tracks the exact fetch', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'dispatch-gallery-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const a = await post(dir, 'A');
  const b = await post(dir, 'B');
  a.media.push({ ...photo, position: 2 });
  a.mediaErrors = 1;
  const input = { observations: [a, b], checks: [{ sourceId, count: 2, status: 'ok' }] };
  const first = await stage(input, dir);
  const manifest = JSON.parse(await readFile(join(dir, 'lake', first.batchId, 'manifest.json')));
  assert.equal(manifest.photos, 3);
  assert.equal(manifest.version, 2);
  assert.deepEqual(first.observations.map(({ recordHash, batchId, ...obs }) => {
    assert.match(recordHash, /^[0-9a-f]{64}$/);
    assert.equal(batchId, first.batchId);
    return obs;
  }), [a, b]);
  a.media.reverse();
  assert.deepEqual(await stage(input, dir), first);
  assert.deepEqual(sql(dir, 'SELECT nativeId FROM silver.instagram_posts ORDER BY 1'), [{ nativeId: 'A' }, { nativeId: 'B' }]);
  assert.deepEqual(sql(dir, 'SELECT * FROM silver.photos'), [
    { artifactId: photo.artifactId, mimeType: photo.mimeType, byteLength: png.length },
  ]);
  assert.deepEqual(sql(dir, 'SELECT observationId, position FROM gold.photo_lineage ORDER BY 1, 2'), [
    { observationId: 'A', position: 0 }, { observationId: 'A', position: 2 }, { observationId: 'B', position: 0 },
  ]);
  const newer = { ...a, media: [], mediaErrors: 2, fetchedAt: '2026-12-21T03:00:00.000Z' };
  const updated = await stage({ observations: [newer], checks }, dir);
  assert.deepEqual(updated.observations[0].media, []);
  assert.deepEqual(updated.observations[1], first.observations[1]);
  assert.deepEqual(sql(dir, 'SELECT count(*) AS n FROM bronze.photo_occurrences'), [{ n: 3 }]);
  assert.deepEqual(sql(dir, 'SELECT observationId, batchId, rawArtifactId, recordHash FROM gold.photo_lineage'), [
    { observationId: b.id, batchId: first.batchId, rawArtifactId: b.rawArtifactId, recordHash: first.observations[1].recordHash },
  ]);
});

test('missing, misidentified and tampered originals never commit a batch', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'dispatch-modified-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const ig = await post(dir, 'A');
  const other = await post(dir, 'B');
  for (const patch of [
    { rawArtifactId: 'bad' }, { rawArtifactId: other.rawArtifactId }, { rawArtifactId: 'a'.repeat(64) },
    { media: [photo, photo] }, { mediaErrors: -1 }, { url: 'https://example.org/p/A/' },
    ...[{ position: -1 }, { position: 0.5 }, { byteLength: 1 }, { mimeType: 'image/jpeg' },
      { artifactId: '../path' }, { artifactId: '0'.repeat(64) }].map(fields => ({ media: [{ ...photo, ...fields }] })),
  ]) await assert.rejects(stage({ observations: [{ ...ig, ...patch }], checks }, dir));
  await writeFile(join(dir, 'lake', 'original', photo.artifactId), Buffer.alloc(png.length));
  await assert.rejects(stage({ observations: [ig], checks }, dir), /checksum/);
  assert.deepEqual(await readdir(join(dir, 'lake')), ['original']);
});

test('retries reject modified commitments and preserve legacy batches', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'dispatch-legacy-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const first = await stage(batch, dir);
  const old = join(dir, 'lake', first.batchId);
  // Match the original two-file schema and manifest, without any media columns.
  const legacy = hash('legacy');
  const file = join(dir, 'lake', legacy);
  await mkdir(file);
  sql(dir, "COPY (SELECT * EXCLUDE(rawArtifactId, mediaErrors) REPLACE ('legacy' AS id, '" + legacy +
    "' AS batchId) FROM observations) TO 'lake/" + legacy + "/observations.parquet'; " +
    "COPY (SELECT * REPLACE ('" + legacy + "' AS batchId) FROM source_checks) TO 'lake/" + legacy + "/checks.parquet'");
  await writeFile(join(file, 'manifest.json'), JSON.stringify({ version: 1, batchId: legacy, checks: 2, observations: 1 }));
  const rows = (await stage(batch, dir)).observations;
  assert.equal(rows.length, 2);
  assert.equal(rows[0].batchId, legacy);
  assert(!('media' in rows[0]));
  await writeFile(join(old, 'photo_occurrences.parquet'), 'altered');
  await assert.rejects(stage(batch, dir), /checksum/);
});

function word(value, line = 1, confidence = 90) {
  return [5, 1, 1, 1, line, 1, 0, 0, 10, 10, confidence, value].join('\t');
}

test('OCR groups confident words, keeps provenance and reuses a shared image without changing captions', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'dispatch-ocr-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const a = await post(dir, 'A');
  a.media.push({ ...photo, position: 1 });
  const readings = [a, await post(dir, 'B'), row];
  const original = structuredClone(readings);
  let scans = 0;
  const run = async (_, args, options, bytes) => {
    if (args[0] === '--version') return { stdout: 'tesseract 5.5.4\n' };
    scans++;
    assert.equal(args[0], 'stdin');
    assert.deepEqual(bytes, png);
    return { stdout: [word('Town'), word('ignore', 1, 29), word('Hall'), word('Friday', 2, 30)].join('\n') };
  };
  const enriched = await enrichPhotos(dir, readings, run);
  assert.equal(scans, 1);
  assert.deepEqual(readings, original);
  assert.equal(enriched[0].ocrText, 'Town Hall\nFriday');
  assert.equal(enriched[1].ocrText, enriched[0].ocrText);
  assert.deepEqual(enriched[2], row);
  const cache = join(dir, 'lake', 'bronze', 'artifact_image_labels', photo.artifactId + '.json');
  const entry = JSON.parse(await readFile(cache));
  assert.equal(entry.artifactId, photo.artifactId);
  assert.equal(entry.engineVersion, '5.5.4');
  assert.equal(entry.textHash, hash(enriched[0].ocrText));
  const absent = async () => { throw new Error('No Tesseract'); };
  assert.deepEqual(await enrichPhotos(dir, readings, absent), enriched);
  await writeFile(cache, JSON.stringify({ ...entry, ocrText: 'corrupt' }));
  assert.deepEqual(await enrichPhotos(dir, readings, absent), original);
  assert.deepEqual(await enrichPhotos(dir, readings, run), enriched);
  assert.equal(scans, 2);
});

test('OCR is optional, retries timeouts and caches negatives without attributing noise', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'dispatch-low-confidence-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const readings = [await post(dir, 'A')];
  let scans = 0;
  const run = async (_, args) => {
    if (args[0] === '--version') return { stdout: 'tesseract 5.5.4' };
    scans++;
    if (scans === 1) throw new Error('timeout');
    return { stdout: [word('too'), word('short')].join('\n') };
  };
  for (let i = 0; i < 3; i++) assert.deepEqual(await enrichPhotos(dir, readings, run), readings);
  assert.equal(scans, 2);
});
