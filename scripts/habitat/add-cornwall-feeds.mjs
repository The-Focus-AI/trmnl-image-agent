// Run with the managed worker stopped for --apply. Sync is explicitly opt-in.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { lstat, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { CORNWALL_INSTAGRAM, createDefaultFollowedFeeds, instagramHandle } from '../../src/calendar/default-sources.ts';

const args = process.argv.slice(2);
const queueSync = args.at(-1) === '--queue-sync';
if (queueSync) args.pop();
const apply = args.at(-1) === '--apply';
if (apply) args.pop();
const dir = args[0] ?? process.env.CORNWALL_LOCAL_DIR;
assert(args.length <= 1 && dir && isAbsolute(dir) && (!queueSync || apply),
  'Usage: node --import tsx scripts/habitat/add-cornwall-feeds.mjs /absolute/path/to/dispatch [--apply [--queue-sync]]');
const path = join(dir, 'calendar-state.json');
assert((await lstat(path)).isFile(), 'Expected an existing calendar file');
const raw = await readFile(path, 'utf8');
const state = JSON.parse(raw);
const feeds = state?.sources;
assert(Array.isArray(state?.events) && Array.isArray(feeds), 'Expected an initialized calendar with a source registry');
assert(new Set(feeds.map(f => f.id)).size === feeds.length, 'Duplicate source ID');

const now = new Date().toISOString();
const ids = new Set(CORNWALL_INSTAGRAM.map(f => f.id));
const selected = createDefaultFollowedFeeds(now).filter(f => ids.has(f.id));
assert.equal(selected.length, 21, 'Unexpected Cornwall feed selection');
const added = [], enabled = [], repaired = [];
for (const seed of selected) {
  const handle = instagramHandle(seed.handleOrUrl);
  const matches = feeds.filter(f => {
    if (f.type !== 'instagram') return false;
    const name = instagramHandle(f.handleOrUrl);
    const url = instagramHandle(f.url);
    if (name !== handle && url !== handle) return false;
    assert(!name || !url || name === url, 'Conflicting handle and URL for ' + seed.handleOrUrl);
    return true;
  });
  const active = matches.filter(f => f.enabled);
  assert(active.length <= 1, 'Duplicate enabled accounts for ' + seed.handleOrUrl);
  const existing = active[0] ?? matches[0];
  if (!existing) {
    assert(!feeds.some(f => f.id === seed.id), 'Conflicting ID for ' + seed.handleOrUrl);
    feeds.push(seed);
    added.push(seed.handleOrUrl);
    continue;
  }
  if (!existing.enabled) {
    existing.enabled = true;
    existing.updatedAt = now;
    enabled.push(seed.handleOrUrl);
  }
  // The collector reads the URL. Preserve the Pressroom ID and editorial fields.
  if (existing.url !== seed.url) {
    existing.url = seed.url;
    existing.updatedAt = now;
    repaired.push(seed.handleOrUrl);
  }
}
if (queueSync) assert.equal(added.length, selected.length, 'Queue only on the initial addition of all 21 feeds');
if (apply && (added.length || enabled.length || repaired.length)) {
  const tmp = path + '.' + randomUUID();
  await writeFile(tmp, JSON.stringify(state, null, 2), { flag: 'wx', mode: 0o600, flush: true });
  try {
    assert((await readFile(path, 'utf8')) === raw, 'Calendar changed during migration');
    await rename(tmp, path);
  } catch (error) {
    await unlink(tmp);
    throw error;
  }
}
if (queueSync) {
  const request = { requestedAt: Date.now(), urls: selected.map(f => f.url), maxTotalChargeUsd: 0.15 };
  await writeFile(join(dir, 'instagram-onboarding.json'), JSON.stringify(request), { flag: 'wx', mode: 0o600, flush: true });
}
console.log(JSON.stringify({
  dryRun: !apply, queueSync, added, enabled, repaired, sources: feeds.length,
  enabledInstagram: feeds.filter(f => f.type === 'instagram' && f.enabled).length,
}));
