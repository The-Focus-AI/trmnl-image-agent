import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { CORNWALL_INSTAGRAM, createDefaultFollowedFeeds } from '../src/calendar/default-sources.ts';
import { startDispatch } from './dispatch.mjs';
import { readInstagram } from './ontology/publish.mjs';
import { duckdb } from './warehouse/stage.mjs';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const imageId = digest(png);
const feeds = createDefaultFollowedFeeds().filter(f => f.type === 'instagram' && f.enabled);
const dataset = feeds.flatMap(({ handleOrUrl }, i) => [0, 1, 2].map(n => {
  const shortCode = 'post_' + i + '_' + n;
  const displayUrl = 'https://scontent.cdninstagram.com/' + shortCode + '.png';
  return {
    ownerUsername: handleOrUrl.slice(1), shortCode, displayUrl,
    url: 'https://www.instagram.com/p/' + shortCode + '/',
    ...(i === 0 && n === 0
      ? { images: [displayUrl, 'https://scontent.cdninstagram.com/second.png'] }
      : { caption: 'Market update ' + shortCode }),
  };
}));
const occurrences = dataset.length + 1; // First post includes one extra carousel slide.

async function get(handle, url, expected = 200, headers = {}, method = 'GET') {
  const result = { headers: {} };
  const handled = await handle({ url, method, headers: { host: 'localhost', ...headers } }, {
    setHeader(key, value) { result.headers[key] = value; },
    writeHead(status, headers) { result.status = status; Object.assign(result.headers, headers); return this; },
    end(body) { result.body = body; },
  });
  assert.equal(handled, true, url);
  assert.equal(result.status, expected, url);
  return result;
}

function warehouseCounts(dir) {
  const sql = `SELECT
    (SELECT count(*) FROM silver.instagram_posts) AS posts,
    (SELECT count(*) FROM silver.photos) AS photos,
    (SELECT count(*) FROM gold.photo_lineage) AS occurrences,
    (SELECT count(DISTINCT sourceId) FROM gold.photo_lineage) AS profiles,
    (SELECT count(DISTINCT batchId) FROM bronze.observations) AS batches`;
  return JSON.parse(execFileSync(duckdb(), ['-no-init', '-readonly', '-batch', '-bail', '-json', 'warehouse.duckdb', '-c', sql],
    { cwd: dir, env: { PATH: process.env.PATH, HOME: dir }, encoding: 'utf8' }))[0];
}

test('onboarding and receipt replay keep the prior 13 results and charge at most once for 21 profiles', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'dispatch-onboarding-'));
  const previous = process.env.CORNWALL_LOCAL_DIR;
  t.after(async () => {
    if (previous == null) delete process.env.CORNWALL_LOCAL_DIR;
    else process.env.CORNWALL_LOCAL_DIR = previous;
    await rm(dir, { recursive: true, force: true });
  });
  const urls = CORNWALL_INSTAGRAM.map(f => f.url);
  const prior = feeds.filter(f => !urls.includes(f.url) && f.policy !== 'regional')
    .map(f => ({ sourceId: f.id, status: 'empty', count: 0 }));
  await writeFile(join(dir, 'incoming.json'), JSON.stringify({ observations: [], checks: prior }));
  t.mock.method(console, 'log', () => {});
  const proxyFetch = t.mock.fn(async (url, init) => {
    if (init.method === 'POST') {
      assert.equal(new URL(url).searchParams.get('maxTotalChargeUsd'), '0.15');
      assert.equal(new URL(url).searchParams.get('maxItems'), '42');
      assert.deepEqual(JSON.parse(init.body).directUrls.toSorted(), urls.toSorted());
      assert.equal(JSON.parse(init.body).resultsLimit, 2);
      return Response.json({ data: { status: 'SUCCEEDED', defaultDatasetId: 'new', usageTotalUsd: 0.06 } });
    }
    return Response.json([{ inputUrl: urls[0], error: 'no_items' }]);
  });
  const { run, stop } = await startDispatch({ dir, proxyFetch, managed: true });
  try {
    await run('instagram', false, false, urls);
    await run('resume');
    const saved = JSON.parse(await readFile(join(dir, 'incoming.json')));
    assert.equal(saved.checks.length, 34);
    assert.deepEqual(saved.checks.slice(0, 13), prior);
    assert(saved.checks.every(c => c.status === 'empty'));
    const receipt = JSON.parse(await readFile(join(dir, 'instagram-dataset.json')));
    assert.equal(receipt.usageTotalUsd, 0.06);
    assert.deepEqual(receipt.urls.sort(), urls.sort());
    assert.deepEqual(proxyFetch.mock.calls.map(c => c.arguments[1].method), ['POST', 'GET', 'GET']);
  } finally { await stop(); }
});

test('Instagram sync, dataset resume and offline replay preserve every default account and gallery positions', async t => {
  const root = await mkdtemp(join(tmpdir(), 'dispatch-sync-'));
  const dir = join(root, 'habitat'); // Its parent is empty, so even legacy imports stay isolated.
  const previous = process.env.CORNWALL_LOCAL_DIR;
  t.after(async () => {
    if (previous == null) delete process.env.CORNWALL_LOCAL_DIR;
    else process.env.CORNWALL_LOCAL_DIR = previous;
    await rm(root, { recursive: true, force: true });
  });
  assert.equal(feeds.length, 35);
  t.mock.method(console, 'log', () => {}); // Omit the two full account reports.
  const network = t.mock.method(globalThis, 'fetch', async () => assert.fail('Unexpected fetch'));
  const proxyFetch = t.mock.fn(async (address, init) => {
    const url = new URL(address);
    assert.equal(url.origin, 'https://api.apify.com');
    if (init.method === 'POST') {
      assert.equal(url.pathname, '/v2/acts/apify~instagram-scraper/runs');
      assert.deepEqual(JSON.parse(init.body).directUrls.toSorted(), feeds.map(f => f.url).sort());
      return Response.json({ data: { status: 'SUCCEEDED', defaultDatasetId: 'offline' } });
    }
    assert.equal(url.pathname, '/v2/datasets/offline/items');
    assert.equal(url.searchParams.get('limit'), String(dataset.length));
    return Response.json(dataset);
  });
  const readPhoto = t.mock.fn(async url => {
    assert.equal(url.origin, 'https://scontent.cdninstagram.com');
    return new Response(png, { headers: { 'Content-Type': 'image/png' } });
  });
  const { run, handle, stop } = await startDispatch({ dir, proxyFetch, readPhoto });
  const load = async file => JSON.parse(await readFile(join(dir, file)));
  try {
    let resumed;
    for (const mode of ['instagram', 'resume', 'replay']) {
      assert.equal(await run(mode), true);
      const { report } = await load('active.json');
      assert.equal(report.mode, mode);
      assert.equal(report.graph.instagramPosts, dataset.length);
      assert.equal(report.graph.instagramObservations, dataset.length);
      assert.equal(report.graph.rawArtifacts, dataset.length);
      assert.equal(report.graph.mediaArtifacts, 1);
      assert.equal(report.graph.mediaOccurrences, occurrences);
      assert.equal(report.graph.mediaErrors, 0);
      const checks = report.checks.filter(c => c.status === 'ok');
      assert.deepEqual(checks.map(c => c.sourceId).sort(), feeds.map(f => f.id).sort());
      assert(checks.every(c => c.count === 3));
      const counts = warehouseCounts(dir);
      assert.deepEqual(counts, { posts: dataset.length, photos: 1, occurrences, profiles: feeds.length, batches: mode === 'instagram' ? 1 : 2 });
      const { posts, media, originals } = await readInstagram(dir);
      assert.equal(posts.length, dataset.length);
      assert.equal(originals.length, dataset.length);
      assert.equal(media.length, occurrences);
      assert(media.every(m => m.artifactId === imageId));
      assert.deepEqual(media.filter(m => m.nativeId === dataset[0].shortCode).map(m => m.position), [0, 1]);
      if (mode === 'resume') resumed = report;
      if (mode === 'replay') {
        assert.equal(report.batchId, resumed.batchId);
        assert.deepEqual(report.graph, { ...resumed.graph, changed: false });
      }
    }
    assert.deepEqual(proxyFetch.mock.calls.map(c => c.arguments[1].method), ['POST', 'GET', 'GET']);
    assert.equal(readPhoto.mock.callCount(), 2 * occurrences);
    assert.equal(network.mock.callCount(), 0);
    assert.equal((await load('instagram-dataset.json')).datasetId, 'offline');
    const check = await load('instagram-check.json');
    assert.deepEqual([check.profiles, check.posts, check.photos, check.uniquePhotos, check.failedPhotos], [feeds.length, dataset.length, occurrences, 1, 0]);
    assert.equal((await readdir(join(dir, 'lake/original'))).length, dataset.length + 1);
    const raw = digest(JSON.stringify(dataset[0]));
    assert.deepEqual(await load('lake/original/' + raw + '.json'), dataset[0]);
    // Gaia streams even empty response bodies, so a 204 breaks its relay.
    const icon = await get(handle, '/favicon.ico');
    assert.equal(icon.headers['Content-Type'], 'image/svg+xml');
    assert.match(icon.body, /<svg\b/);
    assert.match((await get(handle, '/newsroom')).body, /href="\/newsroom\/instagram"/);
    const page = await get(handle, '/newsroom/instagram');
    assert.match(page.headers['Content-Security-Policy'], /img-src 'self'/);
    assert.match(page.body, /35 of 35 accounts checked/);
    assert(page.body.includes('Instagram post by ' + feeds[0].handleOrUrl));
    assert(page.body.includes('href="' + dataset[0].url + '"'));
    assert.equal(page.body.split('src="/api/dispatch/photo/' + imageId + '"').length - 1, occurrences);
    assert.doesNotMatch(page.body, /cdninstagram|lake\/original/);
    const image = await get(handle, '/api/dispatch/photo/' + imageId);
    assert.equal(image.headers['Content-Type'], 'image/png');
    assert.equal(image.headers['Cache-Control'], 'private, no-store');
    assert.equal(digest(image.body), imageId);
    await get(handle, '/api/dispatch/photo/' + raw, 404);
    // Even a valid PNG cannot be served under another artifact's digest.
    await writeFile(join(dir, 'lake/original', raw), png, { flag: 'wx' });
    await get(handle, '/api/dispatch/photo/' + raw, 404);
  } finally {
    await stop();
  }
  const managed = await startDispatch({ dir, proxyFetch, managed: true });
  try {
    const gallery = '/api/dispatch/newsroom/instagram';
    for (const [alias, dest] of [
      ['/newsroom', '/api/dispatch/newsroom'],
      ['/newsroom/instagram?next=https://example.org', gallery],
      ['/admin?daypart=weekend&format=json&next=https://example.org', '/api/admin?daypart=weekend&amp;format=json'],
      ['/admin?daypart=%22%3E%3Cscript%3E&format=bad&refreshChronicle=1', '/api/admin?refreshChronicle=1'],
    ]) {
      const page = await get(managed.handle, alias);
      assert.equal(page.headers.Location, undefined);
      assert.equal(page.headers['Cache-Control'], 'no-store');
      assert(page.body.includes(`http-equiv="refresh" content="0;url=${dest}"`));
      assert(page.body.includes(`href="${dest}"`));
      assert.doesNotMatch(page.body, /example\.org|script|Archived posts|Source health/i);
      await get(managed.handle, alias, 405, {}, 'POST');
    }
    await get(managed.handle, '/api/admin', 403);
    await get(managed.handle, '/api/dispatch/newsroom', 403);
    await get(managed.handle, gallery, 403);
    await get(managed.handle, '/api/dispatch/photo/' + imageId, 403);
    await get(managed.handle, gallery, 403, { 'x-gaia-agent-access': 'admin', 'x-gaia-surface': 'frontdoor' });
    const viewer = { 'x-gaia-surface': 'shell', 'x-gaia-agent-access': 'viewer', 'x-dispatch-local': '1' };
    const galleryPage = await get(managed.handle, gallery, 200, viewer);
    assert(galleryPage.body.includes('href="/api/dispatch/newsroom"'));
    assert(!galleryPage.body.includes('Local newsroom'));
    assert.doesNotMatch(galleryPage.body, /data-choice="pin"|data-account="/);
    const choice = '/api/dispatch/front-photo?mode=bridge';
    const editor = { ...viewer, 'x-gaia-agent-access': 'editor' };
    await get(managed.handle, choice, 403, viewer, 'POST');
    await get(managed.handle, choice, 403, { ...editor, 'sec-fetch-site': 'cross-site' }, 'POST');
    await get(managed.handle, choice, 403, { ...editor, 'x-dispatch-local': '' }, 'POST');
    await get(managed.handle, choice, 200, editor, 'POST');
    assert.deepEqual(await load('front-photo.json'), { mode: 'bridge' });
    await get(managed.handle, '/api/dispatch/front-photo?mode=pin&image=../foo', 422, editor, 'POST');
    await get(managed.handle, '/api/dispatch/front-photo?mode=auto', 200, editor, 'POST');
    assert.deepEqual(await load('front-photo.json'), { mode: 'auto' });
    const reviewPage = await get(managed.handle, '/api/dispatch/newsroom', 200, viewer);
    assert(reviewPage.body.includes(`href="${gallery}"`));
    assert(!reviewPage.body.includes('href="/api/admin'));
    assert(!reviewPage.body.includes('<button data-mode='));
    const reports = await get(managed.handle, '/api/dispatch/newsroom', 200, editor);
    assert(reports.body.includes('href="/api/admin#review"'));
    await get(managed.handle, '/api/dispatch/editorial', 403, viewer);
    await get(managed.handle, '/api/dispatch/editorial/photo/' + imageId, 403, viewer);
    await get(managed.handle, '/api/dispatch/editorial', 403, { ...editor, 'sec-fetch-site': 'cross-site' }, 'POST');
    const queue = await get(managed.handle, '/api/dispatch/editorial', 200, editor);
    const regional = JSON.parse(queue.body).stories.filter(s => s.policy === 'regional');
    assert.equal(regional.length, 3);
    assert(regional.every(s => s.status === 'pending' && s.source === 'The Lakeville Journal'
      && s.reviewPhoto?.url === '/api/dispatch/photo/' + imageId && !s.photoIds.length));
    await get(managed.handle, '/api/dispatch/photo/' + imageId, 200, viewer);
    await get(managed.handle, '/api/dispatch/refresh?mode=instagram', 403, viewer, 'POST');
    await get(managed.handle, '/api/dispatch/refresh?mode=instagram', 403,
      { ...viewer, 'x-gaia-agent-access': 'editor', 'sec-fetch-site': 'cross-site' }, 'POST');
    assert.equal(proxyFetch.mock.callCount(), 3);
  } finally {
    await managed.stop();
  }
});
