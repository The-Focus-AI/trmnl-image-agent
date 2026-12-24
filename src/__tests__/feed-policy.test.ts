import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { beforeEach, expect, it, vi } from 'vitest';
import { GET, PATCH, POST } from '../../api/sources.js';
import { createDefaultFollowedFeeds } from '../calendar/default-sources.js';
import { ingestWeeklyCalendar } from '../calendar/ingest.js';
import {
  _resetCalendarMemoryCacheForTests,
  deleteFollowedFeed,
  listFollowedFeeds,
  saveFollowedFeeds,
  updateFollowedFeed,
} from '../calendar/store.js';
import { markManagedEditor } from '../managed-access.js';

const { extract } = vi.hoisted(() => ({ extract: vi.fn() }));
vi.mock('../sources/parallel.js', () => ({
  requireParallelApiKey: () => '',
  postParallelJson: async () => ({ results: [{ title: 'Community schedules', excerpts: ['Fixture'] }] }),
  parallelChatJson: extract,
}));
vi.mock('../sources/chronicle.js', () => ({ getChronicleDigestWithMeta: async () => null }));

const defaults = createDefaultFollowedFeeds();
const journal = defaults.find(f => f.handleOrUrl === '@lakevillejournal')!;
const legacy = defaults.filter(f => f !== journal).map(({ policy, ...feed }) => feed);
let file: string;

beforeEach(async ({ onTestFinished }) => {
  await mkdir('logs/habitat', { recursive: true });
  const dir = await mkdtemp(resolve('logs/habitat/test-feed-policy-'));
  file = join(dir, 'calendar-state.json');
  vi.stubEnv('CORNWALL_LOCAL_DIR', dir);
  _resetCalendarMemoryCacheForTests();
  onTestFinished(async () => {
    vi.unstubAllEnvs();
    _resetCalendarMemoryCacheForTests();
    await rm(dir, { recursive: true, force: true });
  });
});

function editor(method: string, body?: object) {
  const request = new Request('http://localhost/api/sources', {
    method,
    body: body && JSON.stringify(body),
  });
  markManagedEditor(request);
  return request;
}

it('upgrades a saved registry once and honors suppression and deletion after restarting', async () => {
  await writeFile(file, JSON.stringify({ sources: legacy, events: [{ id: 'kept' }], newsletters: { saved: {} } }));
  const initial = await listFollowedFeeds({ type: 'instagram' });
  expect(initial).toHaveLength(35);
  expect(initial.filter(f => f.policy === 'regional')).toMatchObject([
    { id: journal.id, enabled: true, autoApprove: false },
  ]);
  await updateFollowedFeed(journal.id, { enabled: false });
  _resetCalendarMemoryCacheForTests();
  expect(await listFollowedFeeds({ enabled: false })).toMatchObject([{ id: journal.id }]);
  await deleteFollowedFeed(journal.id);
  _resetCalendarMemoryCacheForTests();
  expect(await listFollowedFeeds({ type: 'instagram' })).toHaveLength(34);
  expect(JSON.parse(await readFile(file, 'utf8'))).toMatchObject({
    events: [{ id: 'kept' }], newsletters: { saved: {} },
  });
});

it('keeps a previously saved Journal account, its ID and suppression state', async () => {
  await writeFile(file, JSON.stringify({ sources: [...legacy, {
    ...journal, id: 'saved', handleOrUrl: '@LakevilleJournal', policy: undefined,
    url: 'https://instagram.com/LakevilleJournal/?ref=editor', enabled: false, autoApprove: true,
  }] }));
  const response = await GET(editor('GET'));
  const data = await response.json();
  expect(data.counts.instagram).toBe(35);
  expect(data.feeds).toContainEqual(expect.objectContaining({
    id: 'saved', policy: 'regional', enabled: false, autoApprove: false,
  }));
});

it('validates source policy and limits calendar auto-approval to local feeds', async () => {
  const feed = { type: 'website', name: 'Community news', handleOrUrl: 'https://example.org/', autoApprove: true };
  expect((await POST(editor('POST', { ...feed, policy: 'invalid' }))).status).toBe(400);
  const response = await POST(editor('POST', { ...feed, policy: 'local' }));
  const { feed: { id, autoApprove } } = await response.json();
  expect(autoApprove).toBe(true);
  for (const policy of ['regional', 'monitor']) {
    const updated = await PATCH(editor('PATCH', { id, policy, autoApprove: true }));
    expect((await updated.json()).feed).toMatchObject({ id, policy, autoApprove: false });
  }
  expect((await PATCH(editor('PATCH', { id, policy: 'invalid' }))).status).toBe(400);
  expect((await listFollowedFeeds()).find(f => f.id === id)?.policy).toBe('monitor');
});

it('holds regional events for review even when a caption mentions a trusted local organization', async () => {
  const library = defaults.find(f => f.id === 'feed-web-cornwall-library')!;
  const monitored = defaults.find(f => f.id === 'feed-web-cornwall-gov')!;
  await saveFollowedFeeds([library, { ...journal, autoApprove: true }, { ...monitored, policy: 'monitor' }]);
  const entry = { date: '2026-12-26', title: 'Concert', sourceLabel: '@lakevillejournal · Cornwall Library Events',
    sourceType: 'instagram', url: 'https://www.instagram.com/p/demo/' };
  extract.mockResolvedValue({ events: [entry,
    { ...entry, title: 'Meeting', sourceLabel: monitored.name, sourceType: 'parallel-search', url: monitored.url },
  ] });
  const { events } = await ingestWeeklyCalendar({ now: new Date('2026-12-21T17:00:00Z') });
  expect(events).toMatchObject([{ title: 'Concert', status: 'pending', source: 'instagram' }]);
  expect((await listFollowedFeeds()).find(f => f.id === journal.id)?.lastFoundCount).toBe(1);
});
