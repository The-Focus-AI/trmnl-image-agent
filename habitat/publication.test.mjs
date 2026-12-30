import sharp from 'sharp';
import { GET as reader } from '../api/whats-on.ts';
import { GET as calendar } from '../api/calendar.ts';
import { createHash, generateKeyPairSync } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { get, head, put } from '@vercel/blob';
import { POST } from '../api/publication.ts';
import { checkPublication, readPublication } from '../src/publication.ts';
import { storyAnchor } from '../src/stories.ts';
import { createPublisher, deliver, publicCopy, publishLocal, verificationKey } from './publication.mjs';

vi.mock('@vercel/blob', () => ({ get: vi.fn(), put: vi.fn(), head: vi.fn() }));
const { privateKey } = generateKeyPairSync('ed25519');
const generated = '2026-12-22T16:12:13.512Z';
const story = { headline: 'Holiday hours', deck: 'Updated hours', paragraphs: [],
  source: { label: 'Library', url: 'https://cornwalllibrary.org/events/' } };
function copy(photo, fieldNotes, events = []) {
  const current = { generatedAt: generated, stories: [story] };
  return publicCopy({
    view: {
      capturedAt: generated, leadArchetype: 'dispatch', upcomingChronicleEvents: [],
      edition: { generatedAt: generated, leadStory: { headline: story.headline }, dispatches: [] },
      parallel: { decisions: { hasSchoolDisruption: false, rawAnswers: 'private' }, snippetsSentToSynthesis: ['private'] },
    },
    readings: [{ ...current, generatedAt: '2026-12-21T01:02:03.004Z' }, current],
    report: { graph: { verifiedPlacements: 2, placements: 2 }, checks: ['private'] },
  }, [{ status: 'hidden', title: 'private' }, { status: 'approved', title: 'Public', other: 'private' }, ...events],
    undefined, photo, [], fieldNotes);
}
const send = (url, init) => POST(new Request(url, init));
beforeEach(() => {
  vi.stubEnv('CORNWALL_LOCAL_DIR', '');
  vi.stubEnv('CORNWALL_PUBLISHER_KEY', verificationKey(privateKey));
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-22T17:00:00Z'));
  let file;
  head.mockResolvedValue({ etag: 'first' });
  get.mockImplementation(async () => file ? {
    stream: new Response(file).body, statusCode: 200, blob: { etag: 'W/"first"' },
  } : null);
  put.mockImplementation(async (_path, text) => { file = text; });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.restoreAllMocks(); vi.clearAllMocks(); });

const sighting = {
  id: 'note:' + 'a'.repeat(64), source: 'inaturalist', origin: 'direct', kind: 'sighting', day: '2026-12-21',
  title: 'Gray Fox', place: 'Cornwall', subject: 'Urocyon cinereoargenteus', starts_at: '',
  url: 'https://www.inaturalist.org/observations/123', evidence: 'Seen in Cornwall.',
};
const outing = {
  id: 'note:' + 'b'.repeat(64), source: 'trust', origin: 'direct', kind: 'outing', day: '2027-01-02',
  title: 'Winter walk', place: 'Cooley Preserve', subject: 'Winter walk', starts_at: '2027-01-02T15:00:00.000Z',
  url: 'https://cornwallconservationtrust.org/event/walk/', evidence: 'Meet at the trailhead.',
};

it('applies headline corrections to the sign and QR without rewriting the archive or extending a story’s life', async () => {
  const pub = copy();
  const anchor = storyAnchor(generated);
  const headline = 'Library closed on Friday';
  for (const bad of [null, [], { unknown: headline }, { [anchor]: '' }, { [anchor]: '<script>' }])
    expect(() => checkPublication({ ...pub, publishedAt: generated, headlineByAnchor: bad }, false)).toThrow(/headline/);
  const dir = await mkdtemp(join(tmpdir(), 'dispatch-headline-'));
  try {
    vi.stubEnv('CORNWALL_PUBLICATION_FILE', join(dir, 'public/edition.json'));
    await publishLocal(dir, pub);
    vi.advanceTimersByTime(1000);
    await publishLocal(dir, { ...pub, headlineByAnchor: { [anchor]: headline } });
    const { fullView, readings } = await readPublication();
    expect(fullView.edition.storyAnchors).toBeUndefined();
    expect(fullView.edition.leadStory.headline).toBe(headline);
    expect(fullView.readerStories[0]).toEqual({ ...story, headline });
    expect(readings[1].stories[0].headline).toBe(headline);
    expect(readings[0].stories[0].headline).toBe(story.headline);
    vi.advanceTimersByTime(48 * 3600000);
    const expired = await readPublication();
    expect(expired.fullView.edition.storyAnchors).toEqual([]);
    expect(expired.readings[1].stories[0].headline).toBe(headline);
    await publishLocal(dir, pub);
    expect((await readPublication()).readings[1].stories[0].headline).toBe(story.headline);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

it('projects only edited story text by verified anchor across reordered and default views', async () => {
  const pub = copy();
  const [old, current] = pub.readings;
  const anchor = storyAnchor(generated);
  const brief = storyAnchor(generated, 1);
  const text = { deck: 'Library closes early', paragraphs: ['On Friday.', 'Open Saturday.'] };
  const short = { deck: 'Different hours', paragraphs: [] };
  current.stories = [story, { ...story, headline: 'Second story' }];
  pub.fullView.readerStories = current.stories;
  pub.fullView.edition.dispatches = [{ headline: 'Second story', body: 'Original summary' }];
  for (const bad of [null, [], { unknown: text }, { [anchor]: { ...text, source: story.source } },
    { [anchor]: { ...text, paragraphs: ['<script>'] } }, { [anchor]: { ...text, deck: 2 } }])
    expect(() => checkPublication({ ...pub, publishedAt: generated, storyByAnchor: bad }, false)).toThrow(/story/);
  const edited = { ...pub, storyByAnchor: { [anchor]: text, [brief]: short } };
  await deliver(edited, privateKey, send);
  const first = await readPublication();
  expect(first.fullView.edition.leadStory).toMatchObject({ deck: text.deck, body: text.paragraphs[0] });
  expect(first.fullView.edition.dispatches[0].body).toBe(short.deck);
  expect(first.fullView.readerStories).toEqual(first.readings[1].stories);
  expect(first.readings[0]).toEqual(old);
  vi.advanceTimersByTime(1000);
  await deliver({ ...edited, displayOrder: [brief, anchor] }, privateKey, send);
  const next = await readPublication();
  expect(next.fullView.edition.leadStory).toMatchObject({ deck: short.deck, body: '' });
  expect(next.fullView.edition.dispatches[0].body).toBe(text.deck);
  expect(next.fullView.readerStories[1]).toEqual({ ...story, ...text });
  vi.advanceTimersByTime(1000);
  await deliver(pub, privateKey, send);
  expect((await readPublication()).readings).toEqual(pub.readings);
});

it('projects only public field attributes and keeps calendar decisions private', () => {
  const rich = { ...sighting, artifact: 'private', batch: 'private', path: 'private', observer: 'private',
    coordinates: [41.8, -73.3], fetched: 'private' };
  const notes = [rich, outing];
  for (const status of ['pending', 'hidden']) {
    const pub = copy(undefined, notes, [{ status, url: outing.url, title: 'private' }]);
    expect(pub.fieldNotes).toEqual([sighting]);
    expect(JSON.stringify(pub)).not.toContain('private');
    expect(pub.fullView.edition).not.toHaveProperty('storyAnchors');
  }
  expect(copy()).not.toHaveProperty('fieldNotes');
});

it('includes verified Trust outings once in the public calendar and subscription through their start', async () => {
  const pub = copy(undefined, [{ ...outing, artifact: 'private', coordinates: [41.8, -73.3] }, sighting]);
  pub.events = [];
  await deliver(pub, privateKey, send);
  const getCalendar = query => calendar(new Request('https://example.org/api/calendar?' + query));
  const list = async query => (await getCalendar(query)).json();
  const subscription = async () => (await getCalendar('format=ics')).text();
  const readerJson = await (await reader(new Request('https://example.org/whats-on?format=json'))).json();
  expect(await list('')).toEqual({ ok: true, count: 1, events: readerJson.events });
  expect(await list('category=library')).toMatchObject({ count: 0 });
  expect(await list('from=2027-01-03')).toMatchObject({ count: 0 });
  expect(await list('category=outdoors&to=2027-01-02')).toMatchObject({ count: 1 });
  vi.advanceTimersByTime(60_000);
  const feed = await subscription();
  expect(feed.match(/BEGIN:VEVENT/g)).toHaveLength(1);
  expect(feed).toContain('DTSTAMP:20261222T170000Z');
  expect(feed).toContain('DTSTART;TZID=America/New_York:20270102T100000');
  expect(feed).toContain('SUMMARY:' + outing.title);
  expect(feed).toContain('URL:' + outing.url);
  expect(feed + JSON.stringify(readerJson.events)).not.toMatch(/private|coordinates|Gray Fox/);
  vi.setSystemTime(new Date(outing.starts_at));
  expect(await list('')).toMatchObject({ count: 0 });
  expect(await subscription()).not.toContain('BEGIN:VEVENT');
});

it('rejects malformed field records, mismatched origins and cross-site or signed URLs', () => {
  const check = fieldNotes => checkPublication({ ...copy(), fieldNotes, publishedAt: new Date().toISOString() });
  expect(check([sighting, outing]).size).toBe(2);
  for (const invalid of [
    { ...sighting, latitude: 41.8 }, { ...sighting, place: 'private' }, { ...sighting, origin: 'archive' },
    { ...sighting, day: '2026-02-30' }, { ...sighting, day: '2026-12-23' }, { ...sighting, kind: 'snow' },
    { ...sighting, url: 'https://www.inaturalist.org.evil.invalid/observations/123' },
    { ...sighting, url: sighting.url + '?token=private' }, { ...outing, day: '2027-01-03' },
    { ...outing, url: 'https://cornwallconservationtrust.org/wp-json/' },
  ]) expect(() => check([invalid])).toThrow('Invalid field notes');
  expect(() => check([sighting, sighting])).toThrow('Invalid field notes');
});

it('ages the sign, QR reader and outing independently of publication while preserving promotions', async () => {
  const publication = copy(undefined, [sighting, outing]);
  Object.assign(publication.fullView.edition, {
    almanac: { dateIso: '2026-12-22' }, weather: { fetchedAt: generated, alerts: [], periods: [] },
    river: { dischargeCfs: null }, upcomingEvents: [], almanacFeature: {}, seasonalSpotlight: {},
  });
  publication.events = [];
  await deliver(publication, privateKey, send);
  vi.setSystemTime(new Date('2026-12-27T17:00:00Z'));
  const old = await readPublication();
  expect(old.fullView.edition.leadStory.headline).toBe(outing.title);
  expect(old.fullView.edition.storyAnchors).toEqual([]);
  expect(old.readings.at(-1).stories[0]).toEqual(story);
  const page = await reader(new Request('https://example.org/whats-on'));
  const html = await page.text();
  expect(html).toContain('id="field-notes"');
  expect(html).toContain(sighting.url);
  expect(html).toContain(outing.url);
  expect(html).toContain('id="' + storyAnchor(generated) + '"');

  await deliver({ ...publication, displayOrder: [storyAnchor(generated)] }, privateKey, send);
  vi.setSystemTime(new Date(outing.starts_at));
  const later = await readPublication();
  expect(later.fullView.edition.leadStory.headline).toBe(story.headline);
  expect(later.fieldNotes).toEqual([sighting]);
  expect(later.readerEvents).toEqual([]);
  expect(later.readings).toEqual(old.readings);
});

it('serves a durable local edition without a Vercel client or a second sync', async ({ onTestFinished }) => {
  const dir = await mkdtemp(join(tmpdir(), 'dispatch-site-'));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  vi.stubEnv('CORNWALL_PUBLICATION_FILE', join(dir, 'public/edition.json'));
  vi.stubEnv('CORNWALL_PUBLISHER_KEY', '');
  await expect(readPublication()).rejects.toMatchObject({ code: 'ENOENT' });
  await publishLocal(dir, copy());
  const first = await readPublication();
  vi.advanceTimersByTime(86_400_000);
  expect(await readPublication()).toEqual(first);
  const lost = copy();
  lost.readings.shift();
  await expect(publishLocal(dir, lost)).rejects.toThrow('archive');
  expect(await readPublication()).toEqual(first);
  await publishLocal(dir, copy());
  expect((await readPublication()).publishedAt).not.toBe(first.publishedAt);
  expect(get).not.toHaveBeenCalled();
  expect(put).not.toHaveBeenCalled();
});

it('sends only reader data and conditionally replaces only the private Habitat publication', async () => {
  await deliver(copy(), privateKey, send);
  const pub = await readPublication();
  expect(pub.events).toEqual([{ status: 'approved', title: 'Public' }]);
  expect(JSON.stringify(pub)).not.toContain('private');
  expect(put.mock.calls[0][2]).toMatchObject({ access: 'private', allowOverwrite: false });
  vi.advanceTimersByTime(1000);
  await deliver(copy(), privateKey, send);
  expect(put.mock.calls[1][2]).toMatchObject({ access: 'private', ifMatch: 'first' });
});

it('rejects unsigned, modified and expired requests without touching storage', async () => {
  expect((await POST(new Request('https://example.org'))).status).toBe(401);
  await expect(deliver(copy(), privateKey, (url, init) => send(url, { ...init, body: 'modified' })))
    .rejects.toThrow('401');
  await expect(deliver(copy(), privateKey, (url, init) => {
    vi.advanceTimersByTime(360000);
    return send(url, init);
  })).rejects.toThrow('422');
  expect(get).not.toHaveBeenCalled();
  expect(put).not.toHaveBeenCalled();
});

it('rejects a rewind, a missing current reading, or a lost or changed historic QR destination', async () => {
  await deliver(copy(), privateKey, send);
  await expect(deliver(copy(), privateKey, send)).rejects.toThrow('409');
  vi.advanceTimersByTime(1000);
  const currentMissing = copy();
  currentMissing.readings.pop();
  await expect(deliver(currentMissing, privateKey, send)).rejects.toThrow('422');
  const subset = copy();
  subset.readings.shift();
  await expect(deliver(subset, privateKey, send)).rejects.toThrow('409');
  const changed = copy();
  changed.readings[0].stories[0].headline = 'Unrelated';
  await expect(deliver(changed, privateKey, send)).rejects.toThrow('409');
  expect(put).toHaveBeenCalledTimes(1);
});

it('retries delivery without recollecting and stops resending unchanged copy', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
  const transport = vi.fn(send).mockRejectedValueOnce(new Error('offline'));
  const publisher = createPublisher({ copy, publish: next => deliver(next, privateKey, transport) });
  await Promise.all([publisher.tick(), publisher.tick()]);
  await publisher.tick();
  await publisher.tick();
  expect(transport).toHaveBeenCalledTimes(2);
  expect(put).toHaveBeenCalledTimes(1);
});

it('publishes one bounded rendition and serves only its ID without exposing the archive to JSON readers', async () => {
  const bytes = await sharp({ create: { width: 400, height: 320, channels: 3, background: 'navy' } }).webp().toBuffer();
  const id = createHash('sha256').update(bytes).digest('hex');
  const photo = { id, webp: bytes.toString('base64'), width: 400, height: 320, slot: -1, placement: 'town',
    url: 'https://www.instagram.com/p/approved/', handle: 'farm', publishedAt: generated, alt: 'Farm',
    artifactId: 'private', caption: 'private' };
  const read = query => reader(new Request('https://example.org/whats-on?' + query));
  await expect(deliver(copy({ ...photo, id: 'wrong' }), privateKey, send)).rejects.toThrow('422');
  await expect(deliver(copy({ ...photo, url: 'https://example.org/p/approved/' }), privateKey, send)).rejects.toThrow('422');
  await deliver(copy(photo), privateKey, send);
  const publication = await readPublication();
  expect(publication.frontPhoto).not.toHaveProperty('artifactId');
  expect(publication.frontPhoto).not.toHaveProperty('caption');
  expect((await read('photo=unknown')).status).toBe(404);
  const image = await read('photo=' + id);
  expect(image.headers.get('content-type')).toBe('image/webp');
  expect(Buffer.from(await image.arrayBuffer())).toEqual(bytes);
  expect(await (await read('format=json')).text()).not.toContain(photo.webp);
  vi.advanceTimersByTime(1000);
  await deliver(copy(), privateKey, send);
  expect((await read('photo=' + id)).status).toBe(404);
});

it('requires a published citation for every extra photo and serves only the allowed digest', async () => {
  const photo = async (background, post) => {
    const bytes = await sharp({ create: { width: 420, height: 320, channels: 3, background } }).webp().toBuffer();
    return { id: createHash('sha256').update(bytes).digest('hex'), webp: bytes.toString('base64'),
      width: 420, height: 320, slot: -1, placement: 'town', handle: 'library', publishedAt: generated,
      alt: 'A print', url: 'https://www.instagram.com/p/' + post + '/' };
  };
  const pub = copy(await photo('blue', 'first'));
  const extra = await photo('green', 'second');
  pub.storyPhotos = [extra];
  await expect(deliver(pub, privateKey, send)).rejects.toThrow('422');
  pub.readings[0].stories[0].source.url = extra.url;
  await expect(deliver({ ...pub, storyPhotos: [extra, extra] }, privateKey, send)).rejects.toThrow('422');
  await deliver(pub, privateKey, send);
  const res = await reader(new Request('https://example.org/whats-on?photo=' + extra.id));
  expect(Buffer.from(await res.arrayBuffer()).toString('base64')).toBe(extra.webp);
  expect(await (await reader(new Request('https://example.org/whats-on?format=json'))).text()).not.toContain(extra.webp);
});
