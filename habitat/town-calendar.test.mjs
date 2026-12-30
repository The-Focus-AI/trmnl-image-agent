import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import { mergeEvents, syncTownCalendar, townEvent } from './town-calendar.mjs';

const now = new Date('2026-12-27T13:00:00Z');
const feed = { url: 'https://cornwallct.org/', enabled: true, autoApprove: true, policy: 'local' };
const row = { status: 'publish', title: 'Movie Night &#8211; Library', id: 31, venue: { venue: 'The Cornwall Library' },
  url: 'https://cornwallct.org/event/movie-night-library/', utc_start_date: '2027-01-24 20:00:00',
  utc_end_date: '2027-01-24 22:00:00', description: '<p>Bring a friend.</p>' };
const state = events => ({ events, meta: { totalEvents: events.length }, sources: [{ ...feed }], newsletters: { draft: {} } });
const merge = (s, rows) => mergeEvents(s, rows, now.toISOString(), '2026-12-27', '2027-02-28');
const existing = { ...townEvent(row), id: 'original', status: 'approved', source: 'parallel-extract',
  title: 'Movie Night: “Alfie” with Michael Caine', time: '3:00 pm', location: 'The Cornwall Library, 30 Pine St',
  url: 'https://cornwalllibrary.org/event/movie-night-alfie-with-michael-caine/' };
afterEach(() => vi.unstubAllGlobals());

it('matches the organizer despite punctuation, subtitle or location suffix while keeping other sessions', () => {
  const s = state([existing]);
  const later = { ...row, id: 32, utc_start_date: '2027-01-24 23:00:00', utc_end_date: '2027-01-25 01:00:00' };
  const another = { ...row, id: 33, venue: { venue: 'Town Hall' }, url: 'https://cornwallct.org/event/other-film/' };
  expect(merge(s, [row, later, another])).toMatchObject({ received: 3, added: 2 });
  expect(s.events[0]).toEqual(existing);
  expect(s.events[1]).toMatchObject({ status: 'approved', date: '2027-01-24', time: '6:00 PM – 8:00 PM' });
  expect(merge(s, [row, later, another])).toMatchObject({ added: 0, updated: 2 });
  expect(s.events).toHaveLength(3);
  const other = state([{ ...existing, url: row.url }]);
  expect(merge(other, [row, later])).toMatchObject({ added: 1 });
  const films = state([existing]);
  expect(merge(films, [{ ...row, title: 'Movie Night: A different film' }])).toMatchObject({ added: 1 });
});

it.each([
  ["New Year's Dog Walk and Cocoa", 'New Year&#8217;s Dog Walk and Cocoa &#8211; Cooley Preserve', 'Cooley Preserve'],
  ['Opening Reception: “The Order of Things” – An Exhibition', 'Opening Reception: The Order of Things, An Exhibition &#8211; Library', 'The Cornwall Library'],
  ['LEGO Club', 'LEGO Club &#8211; Library', 'The Cornwall Library'],
])('keeps the publisher link for %s', (title, portalTitle, location) => {
  const s = state([{ ...existing, title, location }]);
  expect(merge(s, [{ ...row, title: portalTitle, venue: { venue: location } }])).toMatchObject({ added: 0 });
  expect(s.events[0].url).toEqual(existing.url);
});

it('retains human decisions and only reconciles untouched future entries for this feed', () => {
  const original = { ...townEvent(row), status: 'approved' };
  const keep = [
    { ...original, title: 'Custom title', editedByHuman: true },
    { ...original, id: 'cornwallct-32', status: 'hidden' },
    { ...original, id: 'cornwallct-33', pinToTrmnl: true },
    { ...original, id: 'cornwallct-34', trmnlTitleOverride: 'Film' },
    { ...original, id: 'cornwallct-35', date: '2026-11-01' },
    { ...original, id: 'cornwallct-36', date: '2027-04-01' },
  ];
  const s = state([...keep, { ...original, id: 'cornwallct-37' }]);
  expect(merge(s, [row, { ...row, id: 32 }])).toMatchObject({ added: 0, updated: 0, withdrawn: 1 });
  expect(s.events).toEqual(keep);
  expect(s.meta.totalEvents).toBe(keep.length);
  expect(s.meta.lastTownSyncAt).toBe(now.toISOString());
});

it('respects the portal policy, rejects invalid dates and prohibits external links', () => {
  const s = state([]);
  s.sources[0].policy = 'monitor';
  expect(() => merge(s, [row])).toThrow(/disabled/);
  s.sources[0].policy = 'regional';
  expect(merge(s, [row]).approved).toBe(false);
  expect(s.events[0].status).toBe('pending');
  expect(() => townEvent({ ...row, utc_start_date: '2026-11-31 20:00:00' })).toThrow(/UTC/);
  expect(() => townEvent({ ...row, url: 'https://cornwallct.org.evil.example/event/bad' })).toThrow(/identity/);
  expect(townEvent({ ...row, title: 'Canceled movie night' })).toBeUndefined();
});

const page = (events, total = 2, total_pages = 2) => Response.json({ events, total, total_pages });
async function fixture() {
  const dir = await mkdtemp(join(tmpdir(), 'town-calendar-'));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'calendar-state.json');
  const raw = JSON.stringify(state([existing]));
  await writeFile(path, raw);
  return { dir, path, raw };
}

it('collects every page under the supplied root before replacing the calendar', async () => {
  const { dir, path } = await fixture();
  const request = vi.fn().mockResolvedValueOnce(page([row])).mockResolvedValueOnce(page([{ ...row, id: 50, title: 'Talk' }]));
  vi.stubGlobal('fetch', request);
  expect(await syncTownCalendar(dir, now)).toMatchObject({ added: 1, received: 2 });
  expect(request.mock.calls[1][0]).toContain('page=2');
  expect(await readdir(join(dir, 'town-events'))).toHaveLength(2);
  expect(JSON.parse(await readFile(path, 'utf8'))).toMatchObject({
    meta: { totalEvents: 2, lastTownSyncAt: now.toISOString() }, newsletters: { draft: {} },
  });
});

it.each([
  ['HTTP error', () => new Response('', { status: 503 })],
  ['incomplete page', () => page([])],
  ['changed totals', () => page([row], 3)],
  ['duplicate record', () => page([row])],
  ['malformed record', () => page([{ id: 32 }])],
])('leaves the entire calendar intact on %s', async (name, response) => {
  const { dir, path, raw } = await fixture();
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(page([row])).mockResolvedValueOnce(response()));
  await expect(syncTownCalendar(dir, now)).rejects.toThrow();
  expect(await readFile(path, 'utf8')).toBe(raw);
});
