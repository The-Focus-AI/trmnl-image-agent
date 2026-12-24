import sharp from 'sharp';
import { GET as reader } from '../api/whats-on.ts';
import { createHash, generateKeyPairSync } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { get, head, put } from '@vercel/blob';
import { POST } from '../api/publication.ts';
import { readPublication } from '../src/publication.ts';
import { createPublisher, deliver, publicCopy, publishLocal, verificationKey } from './publication.mjs';

vi.mock('@vercel/blob', () => ({ get: vi.fn(), put: vi.fn(), head: vi.fn() }));
const { privateKey } = generateKeyPairSync('ed25519');
const generated = '2026-12-22T16:12:13.512Z';
const story = { headline: 'Holiday hours', deck: 'Updated hours', paragraphs: [],
  source: { label: 'Library', url: 'https://cornwalllibrary.org/events/' } };
function copy(photo) {
  const current = { generatedAt: generated, stories: [story] };
  return publicCopy({
    view: {
      capturedAt: generated, leadArchetype: 'dispatch', upcomingChronicleEvents: [],
      edition: { generatedAt: generated, leadStory: { headline: story.headline }, dispatches: [] },
      parallel: { decisions: { hasSchoolDisruption: false, rawAnswers: 'private' }, snippetsSentToSynthesis: ['private'] },
    },
    readings: [{ ...current, generatedAt: '2026-12-21T01:02:03.004Z' }, current],
    report: { graph: { verifiedPlacements: 2, placements: 2 }, checks: ['private'] },
  }, [{ status: 'hidden', title: 'private' }, { status: 'approved', title: 'Public', other: 'private' }], undefined, photo);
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
