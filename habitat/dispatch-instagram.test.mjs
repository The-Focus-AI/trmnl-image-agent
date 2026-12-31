import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { instagramReport } from '../src/admin-instagram.ts';
import { _resetCalendarMemoryCacheForTests, listFollowedFeeds } from '../src/calendar/store.ts';
import { startDispatch } from './dispatch.mjs';
import { buildSnapshot } from './pipeline.mjs';

// Exercise the real collector and storage without running OCR, DuckDB or the writer.
vi.mock('./pipeline.mjs', () => ({ buildSnapshot: vi.fn(async ({ batch }) => ({
  report: { checks: batch.checks },
})) }));

const account = 'https://www.instagram.com/cornwallchronicle/';
const post = {
  ownerUsername: 'cornwallchronicle', shortCode: 'localNews', caption: 'An update from Maria Horn',
  url: 'https://www.instagram.com/p/localNews/', displayUrl: 'https://scontent.cdninstagram.com/local.png',
};
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64');
const proxyFetch = vi.fn(async (_, init) => Response.json(init.method === 'POST'
  ? { data: { status: 'SUCCEEDED', defaultDatasetId: 'hourly' } } : [post]));
let dir, worker;
const read = async path => JSON.parse(await readFile(join(dir, path)));
const write = (path, data) => writeFile(join(dir, path), JSON.stringify(data));

beforeEach(async () => {
  const root = resolve('logs/habitat');
  await mkdir(root, { recursive: true });
  dir = await mkdtemp(join(root, 'hourly-instagram-test-'));
  vi.stubEnv('CORNWALL_LOCAL_DIR', dir);
  _resetCalendarMemoryCacheForTests();
  vi.spyOn(console, 'log').mockImplementation(() => {});
  worker = await startDispatch({ dir, managed: true, proxyFetch,
    readPhoto: async () => new Response(png, { headers: { 'Content-Type': 'image/png' } }) });
});

afterEach(async () => {
  await worker.stop();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  _resetCalendarMemoryCacheForTests();
  await rm(dir, { recursive: true, force: true });
});

it('checks only the Chronicle, retaining the other feeds and full receipt for the next edition', async () => {
  const feeds = await listFollowedFeeds();
  const paper = feeds.find(f => f.url === account);
  const market = feeds.find(f => f.handleOrUrl === '@cornwallmarket');
  const other = { sourceId: market.id, id: 'market-story' };
  const checks = [{ sourceId: market.id, status: 'ok', count: 1 },
    { sourceId: paper.id, status: 'empty', count: 0 }];
  const full = { checks, checkedAt: '2026-01-01T00:00:00.000Z' };
  await write('incoming.json', { checks, observations: [other] });
  await write('instagram-check.json', full);
  await write('instagram-dataset.json', { datasetId: 'full' });

  await worker.run('chronicle-instagram');
  expect(proxyFetch).toHaveBeenCalledTimes(2);
  const [url, init] = proxyFetch.mock.calls[0];
  expect(new URL(url).searchParams.get('maxTotalChargeUsd')).toBe('0.01');
  expect(JSON.parse(init.body)).toMatchObject({ directUrls: [account], resultsLimit: 3 });
  expect(await read('instagram-dataset.json')).toEqual({ datasetId: 'full' });
  expect(await read('instagram-check.json')).toEqual(full);
  expect(await read('chronicle-instagram/instagram-dataset.json')).toMatchObject({ datasetId: 'hourly' });
  const report = await instagramReport(dir, feeds, []);
  expect(report.checks).toContainEqual({ ...checks[0], checkedAt: full.checkedAt });
  expect(report.checks).toContainEqual(expect.objectContaining({
    sourceId: paper.id, count: 1, status: 'ok', checkedAt: report.checkedAt,
  }));
  const batch = await read('incoming.json');
  expect(batch.observations).toEqual([other, expect.objectContaining({ sourceId: paper.id, text: post.caption })]);
  const article = batch.observations[1];
  expect(await read('lake/original/' + article.rawArtifactId + '.json')).toEqual(post);
  expect(await readFile(join(dir, 'lake/original', article.media[0].artifactId))).toEqual(png);
  expect(buildSnapshot).toHaveBeenCalledWith(expect.objectContaining({ batch, mode: 'replay' }));
  await worker.run('edition');
  expect(buildSnapshot).toHaveBeenLastCalledWith(expect.objectContaining({ batch, mode: 'edition' }));

  await write('instagram-check.json', { ...full, checkedAt: '2099-01-01T00:00:00.000Z' });
  expect((await instagramReport(dir, feeds, [])).checks).toContainEqual(expect.objectContaining(checks[1]));
});

it('respects disabled accounts and finds the Chronicle even under a preexisting feed ID', async () => {
  const feed = { ...(await listFollowedFeeds()).find(f => f.url === account), id: 'legacy-chronicle' };
  await write('calendar-state.json', { sources: [{ ...feed, enabled: false }] });
  await worker.run('chronicle-instagram');
  expect(proxyFetch).not.toHaveBeenCalled();
  await write('calendar-state.json', { sources: [feed] });
  await worker.run('chronicle-instagram');
  expect((await read('incoming.json')).observations[0].sourceId).toBe(feed.id);
});

it('reports a failed Chronicle check without discarding verified evidence or retrying the actor', async () => {
  const feeds = await listFollowedFeeds();
  const sourceId = feeds.find(f => f.url === account).id;
  const previous = { observations: [{ sourceId, id: 'prior' }], checks: [{ sourceId, status: 'ok', count: 1 }] };
  await write('incoming.json', previous);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  proxyFetch.mockResolvedValueOnce(new Response(null, { status: 429 }));
  await expect(worker.run('chronicle-instagram')).rejects.toThrow('Instagram unavailable');
  expect(proxyFetch).toHaveBeenCalledOnce();
  expect(await read('incoming.json')).toEqual(previous);
  expect((await instagramReport(dir, feeds, previous.checks)).checks)
    .toContainEqual(expect.objectContaining({ sourceId, status: 'error' }));
  expect(buildSnapshot).not.toHaveBeenCalled();
});
