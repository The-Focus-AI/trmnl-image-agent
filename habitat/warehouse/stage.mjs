import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { delimiter, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { addProvenance, hash, isDigest, verifyOriginals } from './provenance.mjs';

const exec = promisify(execFile);

export function duckdb() {
  if (process.env.DUCKDB_BIN) return process.env.DUCKDB_BIN;
  if (process.env.PATH?.split(delimiter).some((dir) => existsSync(join(dir, 'duckdb')))) return 'duckdb';
  if (existsSync('/nix/store')) {
    const pkg = readdirSync('/nix/store').find((name) => name.endsWith('-duckdb-1.5.5'));
    if (pkg) return join('/nix/store', pkg, 'bin/duckdb');
  }
  throw new Error('Install DuckDB 1.5.5 or set DUCKDB_BIN.');
}

async function run(cwd, db, sql) {
  const { stdout } = await exec(duckdb(), [
    '-no-init', '-batch', '-bail', '-json', db, '-c',
    "SET autoinstall_known_extensions=false; SET TimeZone='UTC'; " + sql,
  ], { cwd, env: { PATH: process.env.PATH, HOME: cwd }, maxBuffer: 64 * 1024 * 1024 });
  return JSON.parse(stdout || '[]');
}

function required(value, key) {
  assert(typeof value === 'string' && value.trim(), 'Missing ' + key);
  return value;
}

// Only retain source evidence and collection outcomes. Never serialize a transport or trace.
function validate(input) {
  const ids = new Set();
  const counts = new Map();
  const observations = input.observations.map(item => {
    const { id, sourceId, url, title, text, fetchedAt, nativeId, publishedAt, subjectId } = item;
    for (const [key, value] of Object.entries({ id, sourceId, url, title, text, fetchedAt })) required(value, key);
    const parsed = URL.parse(url);
    assert(parsed?.protocol === 'https:' && !parsed.username && !parsed.password, 'Invalid observation URL');
    assert(!ids.has(id), 'Duplicate observation ID');
    ids.add(id);
    counts.set(sourceId, (counts.get(sourceId) ?? 0) + 1);
    const row = { id, sourceId, url, title, text, fetchedAt: new Date(fetchedAt).toISOString() };
    if (nativeId != null) row.nativeId = required(nativeId, 'nativeId');
    if (subjectId != null) row.subjectId = required(subjectId, 'subjectId');
    if (publishedAt != null) row.publishedAt = new Date(required(publishedAt, 'publishedAt')).toISOString();
    addProvenance(row, item);
    return row;
  });
  const sources = new Set();
  const checks = input.checks.map(({ sourceId, status, count, detail }) => {
    required(sourceId, 'sourceId');
    assert(!sources.has(sourceId), 'Duplicate source check');
    sources.add(sourceId);
    assert(count === (counts.get(sourceId) ?? 0), 'Source count mismatch');
    assert(count ? status === 'ok' : ['error', 'empty', 'skipped'].includes(status), 'Invalid check status');
    return { sourceId, status, count, detail: detail == null ? null : required(detail, 'detail') };
  });
  for (const id of counts.keys()) assert(sources.has(id), 'Missing source check');
  return {
    observations: observations.sort((a, b) => a.id.localeCompare(b.id)),
    checks: checks.sort((a, b) => a.sourceId.localeCompare(b.sourceId)),
  };
}

const tables = ['observations', 'checks', 'photo_occurrences'];
const checksums = new Map();

// Parquet checksums cover the typed evidence, not just its row count. Historical
// image bytes stay outside the index. A replay only opens the Parquet files.
async function checksum(file) {
  const stat = await lstat(file, { bigint: true });
  assert(stat.isFile(), 'Invalid Parquet file');
  const key = [stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(':');
  if (checksums.get(file)?.key !== key) {
    const digest = hash(await readFile(file));
    checksums.set(file, { key, digest });
  }
  return checksums.get(file).digest;
}

async function committed(lake, current) {
  const files = { observations: [], checks: [], photo_occurrences: [] };
  const batches = await readdir(lake, { withFileTypes: true });
  for (const { name } of batches.filter(d => d.isDirectory() && isDigest(d.name))) {
    const path = join(lake, name);
    const manifest = JSON.parse(await readFile(join(path, 'manifest.json'), 'utf8'));
    assert(manifest.batchId === name && [1, 2].includes(manifest.version), 'Invalid batch manifest');
    if (name === current.batchId) {
      for (const [key, value] of Object.entries(current)) assert.equal(manifest[key], value, 'Batch manifest mismatch');
    }
    for (const table of tables) {
      if (manifest.version === 1 && table === 'photo_occurrences') continue;
      const file = table + '.parquet';
      if (manifest.version === 2) {
        assert(await checksum(join(path, file)) === manifest.sha256?.[file], 'Parquet checksum mismatch');
      }
      // Only a validated hex digest and fixed table names enter the SQL.
      files[table].push("'lake/" + name + "/" + file + "'");
    }
  }
  return Object.fromEntries(tables.map(table => [table, '[' + files[table].join(',') + ']']));
}

// A dated field report can be replayed after a newer check of the same
// observation. Select its exact typed capture, not the current silver row.
export async function batchObservations(dataDir, batchId) {
  assert(isDigest(batchId), 'Invalid capture batch');
  return run(resolve(dataDir), 'warehouse.duckdb', `
    SELECT id, sourceId, subjectId, url, title, text, batchId, recordHash,
      strftime(fetchedAt, '%Y-%m-%dT%H:%M:%S.%gZ') AS fetchedAt
    FROM bronze.observations WHERE batchId = '${batchId}' ORDER BY id`);
}

// The directory rename commits observations, photos and checks together. A failed
// batch never enters lake/. A byte-identical retry reuses the same files.
export async function stage(input, dataDir) {
  const { observations, checks } = validate(input);
  const version = 2;
  const batchId = hash(JSON.stringify({ version, observations, checks }));
  const expected = { version, batchId, observations: observations.length, checks: checks.length,
    photos: observations.reduce((n, row) => n + (row.media?.length ?? 0), 0) };
  const root = resolve(dataDir);
  await verifyOriginals(observations, root);
  const batch = join(root, 'lake', batchId);
  await mkdir(join(root, 'lake'), { recursive: true, mode: 0o700 });
  if (!existsSync(batch)) {
    const tmp = await mkdtemp(join(root, '.staging-'));
    try {
      const save = (file, value) => writeFile(join(tmp, file), JSON.stringify(value), { mode: 0o600 });
      await save('observations.json', observations.map(row => ({ ...row, recordHash: hash(JSON.stringify(row)) })));
      await save('checks.json', checks);
      const sql = await readFile(join(import.meta.dirname, 'capture.sql'), 'utf8');
      const [audit] = await run(tmp, ':memory:', sql.replaceAll('$BATCH_ID', batchId));
      for (const key of ['observations', 'checks', 'photos']) assert.equal(audit[key], expected[key], 'Parquet count mismatch');
      const sha256 = {};
      for (const table of tables) {
        const file = table + '.parquet';
        sha256[file] = hash(await readFile(join(tmp, file)));
      }
      await save('manifest.json', { ...expected, stagedAt: new Date().toISOString(), sha256 });
      await rename(tmp, batch);
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  }
  const files = await committed(join(root, 'lake'), expected);
  const sql = (await readFile(join(import.meta.dirname, 'warehouse.sql'), 'utf8'))
    .replace('$OBSERVATIONS', files.observations).replace('$CHECKS', files.checks).replace('$PHOTOS', files.photo_occurrences);
  const rows = await run(root, 'warehouse.duckdb', sql);
  return { batchId, observations: rows.map(row => Object.fromEntries(Object.entries(row).filter(([,v]) => v !== null))) };
}
