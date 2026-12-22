import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { GET } from '../api/calendar.ts';
import { listCalendarEvents } from '../src/calendar/store.ts';

const publication = vi.hoisted(() => vi.fn());
vi.mock('../src/publication.js', () => ({
  habitatEnabled: () => true,
  readPublication: publication,
  publicationHeaders: () => ({ 'X-Dispatch-Source': 'habitat', 'Cache-Control': 'private, no-store' }),
  publicationUnavailable: () => new Response(null, { status: 503 }),
}));
vi.mock('../src/calendar/store.js', async original => ({
  ...await original(),
  listCalendarEvents: vi.fn(() => { throw Error('Unexpected legacy read'); }),
}));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

const stamp = '2026-12-22T12:00:00.000Z';
const event = {
  id: 'festival-1', date: '2026-12-24', endDate: '2026-12-26', time: 'All day',
  title: 'Festival', location: 'Town Hall', summary: 'Open to all', category: 'town',
  url: 'https://example.org/festival', source: 'manual', sourceLabel: 'Town', status: 'approved',
  pinToTrmnl: false, excludeFromTrmnl: true, trmnlTitleOverride: 'Festival!',
  isMajor: true, editedByHuman: true, createdAt: stamp, updatedAt: stamp, lastSeenAt: stamp,
};
const get = query => GET(new Request('https://example.org/api/calendar?' + query));

it('preserves filters, exclusions and ICS identities using the approved Habitat calendar', async () => {
  publication.mockResolvedValue({ events: [event, { ...event, id: '2', status: 'pending' },
    { ...event, id: '3', date: '2026-12-23' }, { ...event, id: '4', category: 'library' },
    { ...event, id: '5', date: '2026-12-25' }] });
  const filters = 'status=approved&category=town&from=2026-12-24&to=2026-12-24';
  const response = await get(filters);
  expect(response.headers.get('X-Dispatch-Source')).toBe('habitat');
  expect(await response.json()).toEqual({ ok: true, events: [event], count: 1 });
  const calendar = await get(filters + '&format=ics');
  expect(calendar.headers.get('content-type')).toContain('text/calendar');
  const ics = await calendar.text();
  expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
  expect(ics).toContain('UID:festival-1@cornwalldispatch.com');
  expect(ics).toContain('DTEND;VALUE=DATE:20261227');
  expect(ics).toContain('LOCATION:Town Hall');
  expect(listCalendarEvents).not.toHaveBeenCalled();
});

it('protects private requests and never falls back to legacy events', async () => {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('ADMIN_SECRET', '');
  expect((await get('all=1')).status).toBe(401);
  expect(publication).not.toHaveBeenCalled();
  publication.mockResolvedValueOnce({ events: [] }).mockRejectedValueOnce(Error('not ready'));
  expect(await (await get('')).json()).toEqual({ ok: true, events: [], count: 0 });
  expect((await get('format=ics')).status).toBe(503);
  expect(listCalendarEvents).not.toHaveBeenCalled();
});

it('merges once, preserves local state, and fails atomically on private or conflicting events', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'calendar-import-'));
  t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, 'dispatch'));
  const path = join(dir, 'dispatch/calendar-state.json');
  const state = {
    events: [{ ...event, id: 'existing', status: 'hidden' }], meta: { totalEvents: 1 },
    newsletters: { local: {} }, sources: [{ id: 'f' }],
  };
  await writeFile(path, JSON.stringify(state));
  const read = async () => JSON.parse(await readFile(path, 'utf8'));
  const run = (events, ...args) => spawnSync(process.execPath, ['scripts/habitat/import-approved.mjs', ...args], {
    env: { HABITAT_DATA_DIR: dir }, input: JSON.stringify({ ok: true, count: events.length, events }),
  }).status;
  expect(run([event], '--check')).toBe(0);
  expect(await read()).toEqual(state);
  expect(run([event])).toBe(0);
  const expected = { ...state, events: [...state.events, event], meta: { totalEvents: 2 } };
  expect(await read()).toEqual(expected);
  expect(run([event])).toBe(0);
  expect(run([{ ...event, id: 'extra' }, { ...event, title: 'Conflict' }])).toBe(1);
  expect(run([{ ...event, id: 'private', status: 'pending' }])).toBe(1);
  expect(await read()).toEqual(expected);
});
