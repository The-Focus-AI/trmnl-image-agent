import { generateKeyPairSync } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { get, head, put } from '@vercel/blob';
import { POST } from '../api/publication.ts';
import { readPublication } from '../src/publication.ts';
import { createPublisher, deliver, publicCopy, verificationKey } from './publication.mjs';

vi.mock('@vercel/blob', () => ({ get: vi.fn(), put: vi.fn(), head: vi.fn() }));
const { privateKey } = generateKeyPairSync('ed25519');
const generated = '2026-12-22T16:12:13.512Z';
const story = { headline: 'Holiday hours', deck: 'Updated hours', paragraphs: [],
  source: { label: 'Library', url: 'https://cornwalllibrary.org/events/' } };
function copy() {
  const current = { generatedAt: generated, stories: [story] };
  return publicCopy({
    view: {
      capturedAt: generated, leadArchetype: 'dispatch', upcomingChronicleEvents: [],
      edition: { generatedAt: generated, leadStory: { headline: story.headline }, dispatches: [] },
      parallel: { decisions: { hasSchoolDisruption: false, rawAnswers: 'private' }, snippetsSentToSynthesis: ['private'] },
    },
    readings: [{ ...current, generatedAt: '2026-12-21T01:02:03.004Z' }, current],
    report: { graph: { verifiedPlacements: 2, placements: 2 }, checks: ['private'] },
  }, [{ status: 'hidden', title: 'private' }, { status: 'approved', title: 'Public', other: 'private' }]);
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
  const publisher = createPublisher({ identity: privateKey, copy, transport });
  await Promise.all([publisher.tick(), publisher.tick()]);
  await publisher.tick();
  await publisher.tick();
  expect(transport).toHaveBeenCalledTimes(2);
  expect(put).toHaveBeenCalledTimes(1);
});
