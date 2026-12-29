import { describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDefaultFollowedFeeds } from '../src/calendar/default-sources.ts';
import { collect, restorePhotos } from './collect.mjs';
import { MAX_IMAGE_BYTES } from './instagram-media.mjs';

const feeds = createDefaultFollowedFeeds();
const profiles = feeds.filter(feed => feed.type === 'instagram');
const town = feeds.find(feed => feed.id === 'feed-web-cornwall-gov');
const library = feeds.find(feed => feed.id === 'feed-web-cornwall-library');
const websites = count => Array.from({ length: count }, (_, i) => ({
  ...town, id: 'site-' + i, url: 'https://site-' + i + '.example.org/',
}));

describe('Dispatch Habitat source collection', () => {
  it('prioritizes the town and library, deduplicates URLs and keeps IDs stable until copy changes', async () => {
    let announcement = 'Town meeting Friday at 4 pm';
    const proxyFetch = vi.fn(async url => Response.json({
      results: url.endsWith('/extract')
        ? [{ url: town.url, excerpts: [announcement] }]
        : [
          { url: town.url, excerpts: ['Duplicate'] },
          { url: library.url, title: 'Book club', excerpts: ['Saturday'] },
          { url: 'https://cornwalllibrary.org.invalid/', excerpts: ['Spoofed'] },
          { url: 'https://user@cornwalllibrary.org/', excerpts: ['Unexpected URL'] },
        ],
    }));
    const run = () => collect({ feeds: [...feeds].reverse(), proxyFetch, websiteLimit: 6 });
    const first = await run();
    expect(first.observations).toHaveLength(2);
    expect(first.checks).toHaveLength(6);
    expect(proxyFetch).toHaveBeenCalledTimes(2);
    for (const [url, init] of proxyFetch.mock.calls) {
      expect(url).toMatch(/^https:\/\/api\.parallel\.ai\/v1\/(search|extract)$/);
      expect(init.headers).toEqual({ 'Content-Type': 'application/json' });
      expect(init.signal).toBeInstanceOf(AbortSignal);
    }
    const original = first.observations.find(item => item.sourceId === town.id);
    expect(original.text).toBe(announcement);
    expect((await run()).observations.map(item => item.id)).toContain(original.id);
    announcement = 'Meeting postponed until Monday';
    expect((await run()).observations.map(item => item.id)).not.toContain(original.id);
  });

  it('checks every enabled site with bounded requests, even if an earlier group fails', async () => {
    const sites = websites(35);
    sites[34].policy = 'monitor';
    let inFlight = 0, peak = 0;
    const extracts = [], searches = [];
    const proxyFetch = async (url, init) => {
      peak = Math.max(peak, ++inFlight);
      await Promise.resolve();
      inFlight--;
      const { urls, advanced_settings } = JSON.parse(init.body);
      if (url.endsWith('/search')) {
        searches.push(advanced_settings.source_policy.include_domains);
        return Response.json({ results: [] });
      }
      extracts.push(urls);
      if (urls.includes(sites[0].url)) return new Response(null, { status: 503 });
      return Response.json({ results: urls.map(url => ({ url, excerpts: ['Open house'] })) });
    };
    const pass = await collect({ feeds: [...sites, { ...library, enabled: false }], proxyFetch });
    expect(peak).toBe(3);
    expect(extracts.map(batch => batch.length)).toEqual([8, 8, 8, 8, 3]);
    expect(extracts.flat()).toEqual(sites.map(site => site.url));
    expect(searches.map(batch => batch.length)).toEqual([16, 16, 3]);
    expect(searches.flat()).toEqual(sites.map(site => new URL(site.url).hostname));
    expect(pass.checks.map(row => row.sourceId)).toEqual(sites.map(site => site.id));
    expect(pass.checks.slice(0, 8).every(row => row.status === 'error')).toBe(true);
    expect(pass.observations.map(row => row.sourceId)).toEqual(sites.slice(8).map(site => site.id));
  });

  it('keeps departments on one domain separate across groups and respects an explicit limit', async () => {
    const sites = websites(18);
    sites[0].url = 'https://www.cornwall.example.org/';
    sites[1].url = 'https://cornwall.example.org/parks/';
    sites[16].url = 'https://cornwall.example.org/parks/swimming';
    const proxyFetch = vi.fn(async url => Response.json(url.endsWith('/search') ? {
      results: [
        { url: 'https://cornwall.example.org/parkside', excerpts: ['Town'] },
        { url: 'https://cornwall.example.org/parks/hikes', excerpts: ['Hikes'] },
        { url: 'https://www.cornwall.example.org/parks/swimming/lessons', excerpts: ['Lessons'] },
      ],
    } : { results: [], failed_results: [{ url: sites[1].url }] }));
    const pass = await collect({ feeds: sites, proxyFetch, websiteLimit: 17 });
    expect(pass.checks).toHaveLength(17);
    expect(pass.observations.map(row => [row.sourceId, row.text])).toEqual([
      ['site-0', 'Town'], ['site-1', 'Hikes'], ['site-16', 'Lessons'],
    ]);
    expect(pass.checks.filter(row => row.detail).map(row => row.sourceId)).toEqual(['site-1']);
    const firstSearch = JSON.parse(proxyFetch.mock.calls[0][1].body);
    expect(firstSearch.advanced_settings.source_policy.include_domains).toHaveLength(15);
    proxyFetch.mockClear();
    await collect({ feeds: sites, proxyFetch, websiteLimit: 0 });
    expect(proxyFetch).not.toHaveBeenCalled();
  });

  it('never credits disabled or monitored department pages to an enabled parent', async () => {
    const parks = { ...town, id: 'parks', url: town.url + 'parks/', policy: 'monitor' };
    const pool = { ...town, id: 'pool', url: parks.url + 'pool/', enabled: false };
    const proxyFetch = vi.fn(async () => Response.json({ results: [town, parks, pool].map(feed =>
      ({ url: feed.url + 'hours', excerpts: ['Weekend schedule'] })) }));
    const pass = await collect({ feeds: [town, parks, pool], proxyFetch });
    expect(pass.observations.map(row => [row.sourceId, row.url])).toEqual([
      [town.id, town.url + 'hours'], [parks.id, parks.url + 'hours'],
    ]);
  });

  it('preserves successful pages while reporting per-feed failures without vendor errors', async () => {
    const proxyFetch = async url => {
      if (url.endsWith('/search')) throw new Error('sensitive error');
      return Response.json({
        results: [{ url: town.url, excerpts: ['Community day'] }],
        errors: [{ url: library.url, error: 'sensitive error' }],
      });
    };
    const pass = await collect({ feeds: [town, library], proxyFetch });
    expect(pass.checks.map(check => check.status)).toEqual(['ok', 'error']);
    expect(JSON.stringify(pass)).not.toContain('sensitive');
  });

  it('leaves disabled feeds and unrequested actors untouched', async () => {
    const proxyFetch = vi.fn();
    await collect({ feeds: [...profiles, { ...town, enabled: false }], proxyFetch, runInstagram: true });
    const pass = await collect({ feeds: profiles, proxyFetch, instagramLimit: 1 });
    expect(pass.checks[0].status).toBe('skipped');
    expect(proxyFetch).not.toHaveBeenCalled();
  });

  it('reads only matching public captions, deduplicates by shortcode and skips paid retries', async () => {
    const post = { ownerUsername: 'CornwallMarket', caption: 'Open Saturday', shortCode: 'AB_1',
      url: 'https://www.instagram.com/reel/AB_1/' };
    const proxyFetch = vi.fn(async () => Response.json([
      post, post, { ...post, shortCode: 'hidden', isPrivate: true },
      { ...post, shortCode: 'unrelated', ownerUsername: 'other' },
      { inputUrl: profiles[1].url, error: 'sensitive error' },
    ]));
    const options = { feeds: profiles, proxyFetch, instagramLimit: 2, instagramDatasetId: 'existing', runInstagram: true };
    const pass = await collect(options);
    expect(pass.observations).toMatchObject([{
      nativeId: 'AB_1', url: post.url, text: post.caption,
    }]);
    expect(pass.checks.map(check => check.status)).toEqual(['ok', 'error']);
    proxyFetch.mockResolvedValueOnce(new Response('sensitive error', { status: 403 }));
    const rejected = await collect(options);
    expect(rejected.checks[0].detail).toBe('HTTP 403');
    expect(proxyFetch.mock.calls.map(([, init]) => init.method)).toEqual(['GET', 'GET']);
  });

  it('requires the original Instagram permalink with the matching post ID', async () => {
    const post = { ownerUsername: 'CornwallMarket', caption: 'Market news', shortCode: 'ABC' };
    const proxyFetch = async () => Response.json([
      post,
      { ...post, url: 'https://www.instagram.com/cornwallmarket/' },
      { ...post, url: 'https://www.instagram.com/p/OTHER/' },
      { ...post, url: 'https://www.instagram.com/other/reel/ABC/' },
      { ...post, url: 'https://example.com/p/ABC/' },
    ]);
    const result = await collect({ feeds: profiles, proxyFetch, instagramLimit: 1, instagramDatasetId: 'existing' });
    expect(result.observations).toEqual([]);
  });

  it('launches one bounded run for every enabled profile and polls that same run', async () => {
    const posts = profiles.flatMap(f => [0,1,2].map(i => {
      const handle = new URL(f.url).pathname.split('/')[1];
      const shortCode = handle.replaceAll('.', '_') + i;
      return { shortCode, ownerUsername: handle, caption: 'Announcement', url: 'https://instagram.com/p/' + shortCode + '/' };
    }));
    const proxyFetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ data: { id: 'run1', status: 'RUNNING' } }))
      .mockResolvedValueOnce(Response.json({ data: { status: 'SUCCEEDED', defaultDatasetId: 'sample' } }))
      .mockResolvedValueOnce(Response.json(posts));
    const pass = await collect({ feeds: profiles, proxyFetch, instagramLimit: 99, runInstagram: true });
    const [[url, init], [poll], [dataset]] = proxyFetch.mock.calls;
    expect(new URL(url).searchParams.get('maxTotalChargeUsd')).toBe('0.15');
    expect(JSON.parse(init.body)).toMatchObject({ directUrls: profiles.map(f => f.url), resultsLimit: 3 });
    expect(poll).toContain('/actor-runs/run1?');
    expect(dataset).toContain('/datasets/sample/items?');
    expect(new URL(dataset).searchParams.has('fields')).toBe(false);
    expect(Number(new URL(dataset).searchParams.get('limit'))).toBeGreaterThanOrEqual(posts.length);
    expect(pass.observations).toHaveLength(posts.length);
    expect(pass.checks.every(c => c.status === 'ok' && c.count === 3)).toBe(true);
  });
});

describe('Instagram public originals', () => {
  const address = 'https://scontent.cdninstagram.com/1.png';
  const photo = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
  const hash = value => createHash('sha256').update(value).digest('hex');
  const post = (shortCode, fields) => ({
    ownerUsername: 'cornwallmarket', shortCode, url: 'https://www.instagram.com/p/' + shortCode + '/',
    timestamp: '2026-12-20T15:00:00Z', ...fields,
  });
  const png = () => new Response(photo, { headers: { 'content-type': 'image/png' } });
  async function options(onTestFinished, posts) {
    const dataDir = await mkdtemp(join(tmpdir(), 'dispatch-media-'));
    onTestFinished(() => rm(dataDir, { recursive: true, force: true }));
    return { dataDir, instagramDatasetId: 'existing', feeds: profiles, instagramLimit: 1,
      proxyFetch: vi.fn(async () => Response.json(posts)), readPhoto: vi.fn(async () => png()) };
  }

  it('recovers legacy photos using only GET when run time and all prior observations match', async ({ onTestFinished }) => {
    const input = await options(onTestFinished, [post('market', { caption: 'Open', displayUrl: address })]);
    const batch = await collect({ ...input, dataDir: undefined });
    const finishedAt = batch.observations[0].fetchedAt;
    const run = { status: 'SUCCEEDED', finishedAt, defaultDatasetId: 'earlier' };
    const runs = items => Response.json({ data: { items } });
    input.proxyFetch.mockResolvedValueOnce(runs([run, run]));
    await expect(restorePhotos({ ...input, batch })).rejects.toThrow('No unique matching');
    input.proxyFetch.mockResolvedValueOnce(runs([run])).mockResolvedValueOnce(Response.json([
      post('market', { caption: 'Other', displayUrl: address }),
    ]));
    await expect(restorePhotos({ ...input, batch })).rejects.toThrow('differ');
    expect(input.readPhoto).not.toHaveBeenCalled();
    input.proxyFetch.mockResolvedValueOnce(runs([run]));
    const recovered = await restorePhotos({ ...input, batch });
    expect(recovered.observations[0]).toMatchObject({ fetchedAt: finishedAt, media: [{ artifactId: hash(photo) }] });
    expect(input.proxyFetch.mock.calls.every(([, init]) => init.method === 'GET')).toBe(true);
  });

  it('keeps complete public JSON, captionless images, ordered carousel children and a private replay receipt', async ({ onTestFinished }) => {
    const second = 'https://scontent.xx.fbcdn.net/2.png';
    const rows = [
      post('one', { displayUrl: address, caption: '', likesCount: 53 }),
      post('two', { caption: 'Market news', displayUrl: address, images: [address, second],
        childPosts: [{ displayUrl: address }] }),
      post('three', { images: [second], caption: 'Another post' }),
    ];
    const input = await options(onTestFinished, [...rows, post('omitted', { isPrivate: true })]);
    const result = await collect(input);
    const root = join(input.dataDir, 'lake', 'original');
    const receipt = JSON.parse(await readFile(join(input.dataDir, 'instagram-dataset.json'), 'utf8'));
    expect(receipt.datasetId).toBe('existing');
    expect(JSON.stringify(result)).not.toContain('existing');
    expect(input.proxyFetch).toHaveBeenCalledTimes(1);
    expect(input.readPhoto).toHaveBeenCalledTimes(4);
    expect(result.observations.map(o => o.media.map(m => m.position))).toEqual([[0],[0,1],[0]]);
    expect(result.observations[0].text).toBe('Instagram post by @cornwallmarket');
    for (const [i, item] of result.observations.entries()) {
      expect(item.rawArtifactId).toBe(hash(JSON.stringify(rows[i])));
      expect(JSON.parse(await readFile(join(root, item.rawArtifactId + '.json'), 'utf8'))).toEqual(rows[i]);
      expect(item.media[0]).toEqual({ position: 0, artifactId: hash(photo), mimeType: 'image/png', byteLength: photo.length });
    }
    const artifact = join(root, hash(photo));
    expect(await readFile(artifact)).toEqual(photo);
    const first = await stat(artifact);
    await collect(input);
    expect((await stat(artifact)).ino).toBe(first.ino);
    expect(await readdir(root)).toHaveLength(4);
  });

  it('does not archive unexpected transport metadata, private posts or failed rows', async ({ onTestFinished }) => {
    const input = await options(onTestFinished, [
      post('one', { displayUrl: address, requestHeaders: { authorization: 'sensitive' } }),
      post('two', { displayUrl: address, isPrivate: true }),
      post('three', { displayUrl: address, error: 'sensitive' }),
    ]);
    const result = await collect(input);
    expect(result.observations).toHaveLength(0);
    expect(result.checks[0].status).toBe('error');
    expect(input.readPhoto).not.toHaveBeenCalled();
    expect(await readdir(join(input.dataDir, 'lake', 'original'))).toEqual([]);
    expect(JSON.stringify(result)).not.toContain('sensitive');
  });

  it('retries a transient CDN failure once without another Apify request', async ({ onTestFinished }) => {
    const input = await options(onTestFinished, [post('one', { images: [address, address] })]);
    const timeout = Object.assign(new Error('timed out'), { code: 'ABORT_ERR' });
    input.readPhoto.mockRejectedValueOnce(timeout).mockRejectedValueOnce(timeout).mockRejectedValueOnce(timeout);
    const result = await collect(input);
    expect(input.readPhoto).toHaveBeenCalledTimes(4);
    expect(input.proxyFetch).toHaveBeenCalledTimes(1);
    expect(result.observations[0].media).toHaveLength(1);
    expect(result.observations[0].mediaErrors).toBe(1);
  });

  it('retains a post and reports failed images without leaking vendor errors or fetching arbitrary URLs', async ({ onTestFinished }) => {
    const input = await options(onTestFinished, [post('one', { images: [
      'https://cdninstagram.com.example.com/a', 'http://scontent.cdninstagram.com/a', 'https://user@fbcdn.net/a',
      'https://127.0.0.1/a', 'https://fbcdn.net:8000/a', address, address, address, address, address,
    ] })]);
    input.readPhoto
      .mockResolvedValueOnce(new Response('not an image', { headers: { 'content-type': 'image/png' } }))
      .mockResolvedValueOnce(new Response(photo, { headers: { 'content-type': 'image/png', 'content-length': String(MAX_IMAGE_BYTES + 1) } }))
      .mockResolvedValueOnce(Response.redirect('https://example.org/'))
      .mockRejectedValueOnce(new Error('sensitive upstream error'));
    const result = await collect(input);
    expect(input.readPhoto).toHaveBeenCalledTimes(5);
    expect(result.observations[0]).toMatchObject({ mediaErrors: 9, media: [{ position: 9 }] });
    expect(result.checks[0]).toMatchObject({ status: 'ok', detail: 'Photos unavailable: 9' });
    expect(JSON.stringify(result)).not.toContain('sensitive');
  });
});
