import { readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { collectField } from './collect.mjs';
import { buildField } from './build.mjs';

async function verify(dir, batch) {
  if (batch.notes && !batch.notes.length) throw new Error('No field records. Keeping the last verified snapshot.');
  return buildField(dir, batch);
}

export async function syncField(dispatchDir, now = new Date()) {
  const dir = join(dispatchDir, 'field');
  const file = join(dir, 'verified.json');
  const previous = await readFile(file, 'utf8').then(s => JSON.parse(s).summary.snapshot, error => {
    if (error.code !== 'ENOENT') throw error;
  });
  const result = await verify(dir, await collectField(dir, now));
  // Only the scheduled collector retires its superseded graph. Retain all
  // receipts, source bytes and warehouse rows for offline replay.
  if (/^field-[a-zA-Z0-9]{6}$/.test(previous) && previous !== result.summary.snapshot) {
    await rm(join(dir, 'snapshots', previous), { recursive: true, force: true })
      .catch(() => console.warn('Could not retire a previous field graph'));
  }
  return result;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const root = process.env.HABITAT_DATA_DIR;
  if (!root) await import('dotenv/config');
  const dir = root ? join(root, 'dispatch/field') : resolve(import.meta.dirname, '../../logs/habitat/field');
  const [, , option, runId] = process.argv;
  if (option && (option !== '--replay' || !runId)) throw new Error('Expected --replay RUN_ID');
  const batch = option ? { runId } : await collectField(dir);
  if (batch.checks) console.table(batch.checks);
  const result = await verify(dir, batch);
  console.log(result.summary);
  if (result.notes.some(note => note.source === 'ebird' && note.origin === 'archive')) {
    console.log('Birds are historical eBird records via GBIF. Current sightings require EBIRD_API_KEY.');
  }
  console.table(result.notes.map(({ source, day, kind, title }) => ({ source, day, kind, title })));
  if (result.checks.some(check => check.status === 'error' || check.detail)) process.exitCode = 1;
}
