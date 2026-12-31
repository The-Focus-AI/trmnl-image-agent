// One-time registry upgrade for an existing Habitat. Stop the worker before --apply.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { lstat, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { createDefaultFollowedFeeds, isChronicleWebFeed } from '../../src/calendar/default-sources.ts';

const [dir, flag, ...extra] = process.argv.slice(2);
assert(dir && isAbsolute(dir) && (!flag || flag === '--apply') && !extra.length,
  'Use node --import tsx scripts/habitat/add-chronicle-exclusives.mjs /absolute/path/to/dispatch [--apply]');
const path = join(dir, 'calendar-state.json');
assert((await lstat(path)).isFile(), 'Expected a regular calendar file');
const raw = await readFile(path, 'utf8');
const state = JSON.parse(raw);
assert(Array.isArray(state?.events) && Array.isArray(state?.sources), 'Expected an initialized feed registry');
const feed = createDefaultFollowedFeeds().find(isChronicleWebFeed);
assert(feed);
const existing = state.sources.filter(f => f.id === feed.id || isChronicleWebFeed(f));
if (existing.length) {
  assert(existing.length === 1 && isChronicleWebFeed(existing[0]), 'Conflicting Chronicle sources, check the registry');
  console.log('Web Exclusives already registered. Preserved editorial settings.');
} else if (flag === '--apply') {
  state.sources.push(feed);
  const temp = path + '.' + randomUUID();
  await writeFile(temp, JSON.stringify(state), { flag: 'wx', mode: 0o600, flush: true });
  try {
    assert(await readFile(path, 'utf8') === raw, 'Calendar changed during migration');
    await rename(temp, path);
  } finally {
    await unlink(temp).catch(error => { if (error.code !== 'ENOENT') throw error; });
  }
  console.log('Added Web Exclusives. Registry now has %d sources.', state.sources.length);
} else {
  console.log('Would add Web Exclusives to %d existing sources.', state.sources.length);
}
