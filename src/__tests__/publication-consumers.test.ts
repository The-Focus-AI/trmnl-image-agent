import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GET as calendar } from '../../api/calendar.js';
import { GET as cron } from '../../api/cron.js';
import { GET as poster } from '../../api/index.js';
import { GET as market } from '../../api/market.js';
import { GET as state } from '../../api/state.js';
import { GET as reader } from '../../api/whats-on.js';
import { listCalendarEvents } from '../calendar/store.js';
import { getLatestFullDataView, listHistory } from '../history.js';
import { readPublication, type Publication } from '../publication.js';
import { storyAnchor } from '../stories.js';
import { buildStorefrontEdition, buildStorefrontFullView } from '../synthesize.js';

vi.mock('../publication.js', async (original) => ({
  ...await original<typeof import('../publication.js')>(), readPublication: vi.fn(),
}));
vi.mock('../synthesize.js', () => ({ buildStorefrontEdition: vi.fn(), buildStorefrontFullView: vi.fn() }));
vi.mock('../history.js', () => ({ getLatestFullDataView: vi.fn(), listHistory: vi.fn() }));
vi.mock('../calendar/store.js', () => ({ listCalendarEvents: vi.fn() }));

const request = (path: string) => new Request('https://store.example' + path);
const generatedAt = '2026-12-22T12:01:00.000Z';
const story = {
  headline: 'Market opens early', deck: 'Doors open at seven.', paragraphs: [],
  source: { label: 'Market', url: 'https://example.org/hours' },
};
const snapshot = {
  publishedAt: '2026-12-22T12:02:00.000Z',
  fullView: {
    capturedAt: generatedAt, leadArchetype: 'dispatch', upcomingChronicleEvents: [],
    parallel: { decisions: { hasSchoolDisruption: false } },
    edition: {
      generatedAt, daypart: 'morning', dateLabel: 'TUE, DEC 22', editionLabel: 'MORNING EDITION',
      almanac: { dateIso: '2026-12-22' }, almanacFeature: {}, seasonalSpotlight: {},
      leadStory: { ...story, kicker: 'AROUND TOWN', body: '' }, dispatches: [], upcomingEvents: [],
      weather: { conditions: 'Clear', currentTempF: 28, periods: [], alerts: [] },
      river: { dischargeCfs: null }, weatherCallout: {}, routingMeta: { decisionProvider: 'parallel' },
    },
  },
  readings: [
    { generatedAt: '2026-12-21T15:04:21.322Z', stories: [{ ...story, headline: 'Earlier story' }] },
    { generatedAt, stories: [story] },
  ],
  events: [{ id: 'event', status: 'approved', date: '2026-12-23', time: '7 PM',
    title: 'Library reading', summary: 'Meet the author', location: 'Library', category: 'arts' }],
} as unknown as Publication;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-22T12:15:00Z'));
  vi.stubEnv('CORNWALL_LOCAL_DIR', '');
  vi.stubEnv('CORNWALL_PUBLISHER_KEY', 'configured');
  vi.stubEnv('CRON_SECRET', '');
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('Unexpected network request'))));
  vi.mocked(readPublication).mockResolvedValue(snapshot);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  for (const legacy of [buildStorefrontEdition, buildStorefrontFullView, getLatestFullDataView, listHistory, listCalendarEvents])
    expect(legacy).not.toHaveBeenCalled();
  vi.resetAllMocks();
});

it('serves one Habitat edition on both displays and the Market, rotating only the poster', async () => {
  const [first, second, root] = await Promise.all([
    poster(request('/dispatch')), poster(request('/dispatch')), market(request('/')),
  ]);
  for (const response of [first, second, root]) {
    expect(response.headers.get('x-dispatch-source')).toBe('habitat');
    expect(response.headers.get('x-dispatch-generated')).toBe(generatedAt);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
  }
  const html = await first.text();
  expect(await second.text()).toBe(html);
  const link = '/whats-on#' + storyAnchor(generatedAt);
  expect(html).toContain(link);
  expect(await root.text()).toContain(link);
  expect(first.headers.get('x-dispatch-archetype')).toBe('broadsheet');
  vi.advanceTimersByTime(15 * 60_000);
  const next = await state(request('/api/state?refresh=1'));
  expect(await next.json()).toMatchObject({ generatedAt, archetype: 'handbill' });
  const preview = await poster(request('/dispatch?refresh=1&archetype=broadsheet&frame=1'));
  expect(await preview.text()).toContain(link);
});

it('keeps old QR destinations and current approved events together and omits the archive from JSON', async () => {
  const page = await reader(request('/whats-on'));
  const html = await page.text();
  expect(page.headers.get('cache-control')).toBe('private, no-store');
  expect(html).toMatch(/id="smxxeocay" class="reader">\s*<h1>Earlier story<\/h1>/);
  expect(html).toContain('id="' + storyAnchor(generatedAt) + '"');
  expect(html).toContain('Library reading');
  const data = await reader(request('/whats-on?format=json'));
  expect(await data.json()).toEqual({ events: snapshot.events,
    fullView: { ...snapshot.fullView, parallel: undefined }, generatedAt });
  const events = await calendar(request('/api/calendar'));
  expect((await events.json()).events).toEqual(snapshot.events);
});

it('keeps store information accessible when publication fails without printing new QR codes', async () => {
  vi.mocked(readPublication).mockRejectedValue(new Error('Snapshot missing'));
  for (const handler of [poster, state, reader, calendar]) {
    const response = await handler(request('/?refresh=1'));
    expect(response.status).toBe(503);
    expect(response.headers.get('cache-control')).toContain('no-store');
  }
  const root = await market(request('/'));
  expect(root.status).toBe(200);
  expect(await root.text()).not.toContain('/whats-on#s');
});

it('probes the Habitat poster without warming a separate Chronicle or generating an edition', async () => {
  const fetch = vi.fn(async (url: string) => poster(new Request(url)));
  vi.stubGlobal('fetch', fetch);
  const response = await cron(request('/api/cron'));
  expect(fetch.mock.calls.map(([url]) => url)).toEqual(['https://store.example/dispatch']);
  expect(await response.json()).toMatchObject({ ok: true, source: 'habitat', generatedAt });
});

it('uses only matching posts on archived QR pages and lists each post once on the front', async () => {
  const pub = structuredClone(snapshot);
  const url = 'https://www.instagram.com/p/holiday/';
  const image = {
    handle: 'library', publishedAt: generatedAt, id: 'a'.repeat(64),
    url, slot: -1, placement: 'town' as const, alt: 'Library & friends', width: 510, height: 530, webp: 'private',
  };
  pub.frontPhoto = { ...image, placement: 'lead', slot: 0, url: 'https://www.instagram.com/p/new/', id: 'b'.repeat(64) };
  pub.storyPhotos = [image];
  const article = pub.readings[0].stories[0];
  article.source = { label: 'The Library', url: 'https://instagram.com/library/p/holiday/?ref=feed' };
  pub.readings.unshift({ generatedAt: '2026-12-21T13:04:21.322Z', stories: [article, story] });
  vi.mocked(readPublication).mockResolvedValue(pub);
  const html = await (await reader(request('/whats-on'))).text();
  const archived = html.split('id="smxxeocay"')[1].split('</article>')[0];
  expect(archived).toContain('?photo=' + image.id);
  expect(archived).toContain('Library &amp; friends');
  expect(archived).not.toContain('?photo=' + pub.frontPhoto.id);
  const unrelated = html.split('id="' + storyAnchor(pub.readings[0].generatedAt, 1) + '"')[1].split('</article>')[0];
  expect(unrelated).not.toContain('dispatch-photo');
  const around = html.split('<section class="around-town">')[1].split('</section>')[0];
  expect(around.match(/class="print-image"/g)).toHaveLength(1);
  expect(around).toContain('href="#smxxeocay"');
  expect(html).not.toContain('private');
  expect(await (await reader(request('/whats-on?format=json'))).text()).not.toContain('webp');
});
