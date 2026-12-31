import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, onTestFinished } from 'vitest';
import { CORNWALL_INSTAGRAM, createDefaultFollowedFeeds, instagramHandle, isChronicleWebFeed } from '../src/calendar/default-sources.ts';
import directory from '../src/calendar/social-directory.json' with { type: 'json' };
import { claimOnboarding } from './instagram-onboarding.mjs';
import { dirname } from 'node:path';

const selected = new Set(CORNWALL_INSTAGRAM.map(f => f.id));
const defaults = createDefaultFollowedFeeds('2026-12-20T00:00:00Z');
// The original migration added 21 Cornwall feeds before regional coverage.
const original = defaults.filter(f => !selected.has(f.id) && f.policy !== 'regional' && !isChronicleWebFeed(f));

it('adds all 21 local Instagram accounts as unique, review-only feeds', () => {
  const local = directory.filter(row => row.instagram && row.instagramCategory && !row.manual &&
    ['Cornwall', 'Cornwall Bridge', 'West Cornwall'].includes(row.town));
  expect(selected.size).toBe(21);
  expect(CORNWALL_INSTAGRAM.map(f => instagramHandle(f.url))).toEqual(local.map(row => row.instagram));
  for (const feed of CORNWALL_INSTAGRAM) {
    expect(feed).toMatchObject({ type: 'instagram', enabled: true, autoApprove: false });
    expect(feed.handleOrUrl).toBe('@' + instagramHandle(feed.url));
    expect(['arts', 'business', 'community', 'outdoors', 'town']).toContain(feed.category);
  }
  expect(new Set(defaults.map(f => f.id)).size).toBe(defaults.length);
  expect(new Set(defaults.map(f => f.url)).size).toBe(defaults.length);
  expect(original).toHaveLength(36);
});

async function fixture(extra) {
  const dir = await mkdtemp(join(tmpdir(), 'dispatch-feeds-'));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'calendar-state.json');
  const initial = { events: [{ id: 'event' }], meta: { totalEvents: 1 }, sources: [...original, ...extra] };
  await writeFile(path, JSON.stringify(initial));
  const run = (...flags) => JSON.parse(execFileSync(process.execPath,
    ['--import', 'tsx', 'scripts/habitat/add-cornwall-feeds.mjs', dir, ...flags],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
  return { initial, path, run, read: async () => JSON.parse(await readFile(path, 'utf8')) };
}

it('adds Web Exclusives once and preserves the calendar and editor changes during a retry', async () => {
  const { initial, path, read } = await fixture(defaults.filter(f => !original.includes(f) && !isChronicleWebFeed(f)));
  const run = (...flags) => execFileSync(process.execPath,
    ['--import', 'tsx', 'scripts/habitat/add-chronicle-exclusives.mjs', dirname(path), ...flags]);
  run();
  expect(await read()).toEqual(initial);
  run('--apply');
  const migrated = await read();
  expect(migrated).toEqual({ ...initial, sources: [...initial.sources, expect.objectContaining({
    id: 'feed-web-chronicle-exclusives', policy: 'local', enabled: true,
  })] });
  Object.assign(migrated.sources.at(-1), { id: 'custom', policy: 'monitor', enabled: false });
  await writeFile(path, JSON.stringify(migrated));
  run('--apply');
  expect(await read()).toEqual(migrated);
});

it('previews and applies once while preserving prior IDs, editorial fields, old feeds and calendar state', async () => {
  const saved = { ...CORNWALL_INSTAGRAM[0], id: 'saved', enabled: false, notes: 'Keep', handleOrUrl: '@CORNWALL_CT',
    url: 'https://instagram.com/Cornwall_CT/?ref=directory', lastFoundCount: 3, createdAt: '2026-12-20T00:00:00Z' };
  const duplicate = { ...saved, id: 'older', enabled: false };
  const active = { ...CORNWALL_INSTAGRAM[1], id: 'active', handleOrUrl: 'https://instagram.com/CORNWALLCHRONICLE/' };
  const unrelated = { ...saved, id: 'unrelated', handleOrUrl: '@centeronmain', url: 'https://www.instagram.com/centeronmain/' };
  const { initial, path, run, read } = await fixture([saved, duplicate, active, unrelated]);
  const preview = run();
  expect(preview).toMatchObject({ dryRun: true, enabled: ['@cornwall_ct'], repaired: ['@cornwall_ct'], enabledInstagram: 34 });
  expect(preview.added).toHaveLength(19);
  expect(await read()).toEqual(initial);
  expect(run('--apply')).toEqual({ ...preview, dryRun: false });
  const { sources, ...rest } = await read();
  expect(rest).toEqual({ events: initial.events, meta: initial.meta });
  expect(sources.slice(0, initial.sources.length)).toEqual([...original,
    { ...saved, enabled: true, url: CORNWALL_INSTAGRAM[0].url, updatedAt: expect.any(String) },
    duplicate, active, unrelated]);
  const before = await stat(path);
  expect(run('--apply')).toMatchObject({ added: [], enabled: [], repaired: [], enabledInstagram: 34 });
  expect((await stat(path)).ino).toBe(before.ino);
});

it('leaves the calendar untouched when a seed ID is already used by another account', async () => {
  const { initial, run, read } = await fixture([{ ...original[0], id: CORNWALL_INSTAGRAM.at(-1).id }]);
  expect(() => run('--apply')).toThrow(/Conflicting ID/);
  expect(await read()).toEqual(initial);
});

it('claims the explicitly authorized batch only once, rejecting altered and expired requests', async () => {
  const { path, run } = await fixture([]);
  const dir = dirname(path);
  expect(await claimOnboarding(dir)).toBeUndefined();
  expect(run('--apply', '--queue-sync').queueSync).toBe(true);
  const request = join(dir, 'instagram-onboarding.json');
  const data = JSON.parse(await readFile(request, 'utf8'));
  expect(await claimOnboarding(dir)).toEqual(CORNWALL_INSTAGRAM.map(f => f.url));
  expect(await claimOnboarding(dir)).toBeUndefined();
  expect(() => run('--apply', '--queue-sync')).toThrow(/initial addition/);
  for (const change of [{ urls: [] }, { maxTotalChargeUsd: 0.16 }, { requestedAt: 1 }]) {
    await writeFile(request, JSON.stringify({ ...data, ...change }));
    await expect(claimOnboarding(dir)).rejects.toThrow(/Invalid or expired/);
    expect(await claimOnboarding(dir)).toBeUndefined();
  }
});
