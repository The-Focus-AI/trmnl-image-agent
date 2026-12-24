import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { expect, it, vi } from 'vitest';
import { frontPhotoBytes, validFrontPhoto } from '../src/front-photo.ts';
import { storyAnchor } from '../src/stories.ts';
import { candidates, createFrontPage } from './front-photo.mjs';
import { readInstagram } from './ontology/publish.mjs';
import { hash } from './warehouse/provenance.mjs';
import directory from '../src/calendar/social-directory.json' with { type: 'json' };
import { socialDirectory } from './social-directory.mjs';
import { CORNWALL_INSTAGRAM, REGIONAL_INSTAGRAM, createDefaultFollowedFeeds } from '../src/calendar/default-sources.ts';

vi.mock('./ontology/publish.mjs', () => ({ readInstagram: vi.fn() }));
const feeds = [{ id: 'one', type: 'instagram', url: 'https://www.instagram.com/farm/', enabled: true }];
const generatedAt = new Date().toISOString();
const postUrl = code => 'https://www.instagram.com/p/' + code + '/';
const snapshot = {
  view: { capturedAt: generatedAt },
  readings: [{ generatedAt, stories: [{ source: { url: postUrl('lead') } }, { source: { url: 'https://example.org' } }] }],
  report: { graph: { commitId: 'one' }, groups: [
    { id: 'brief', items: [{ timestamp: generatedAt, anchor: storyAnchor(generatedAt, 1) }] },
  ] },
};

function gallery() {
  const posts = ['town', 'brief', 'lead', 'old'].map((nativeId, i) => ({
    nativeId, url: postUrl(nativeId) + '?tracking=redact', observationId: nativeId, sourceId: 'one',
    publishedAt: new Date(Date.now() - [1, 2, 3, 25][i] * 86_400_000).toISOString(),
  }));
  return { posts,
    originals: posts.map(p => ({ observationId: p.observationId, artifactId: hash(p.url) })),
    media: posts.map(p => ({ nativeId: p.nativeId, observationId: p.observationId, position: 0, artifactId: hash(p.nativeId) })),
    subjects: [{ observationId: 'brief', subjectId: 'brief' }],
  };
}

it('ranks lead, linked brief and local posts, omitting stale, disabled and mismatched items', () => {
  const graph = gallery();
  const choices = () => candidates(snapshot, graph, feeds).map(c => [c.post.nativeId, c.slot]);
  expect(choices()).toEqual([['lead', 0], ['brief', 1], ['town', -1]]);
  expect(candidates(snapshot, graph, [{ ...feeds[0], enabled: false }])).toEqual([]);
  graph.posts[2].url = 'https://www.instagram.com.example.org/p/lead/';
  graph.media[0].nativeId = 'wrong';
  expect(choices()).toEqual([['brief', 1]]);
  graph.subjects.length = 0;
  expect(choices()).toEqual([['brief', -1]]);
});

it('uses verified archive bytes, pins a specific slide across restarts and restores automatic selection', async ctx => {
  const dir = await mkdtemp(join(tmpdir(), 'front-photo-'));
  ctx.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const originals = join(dir, 'lake/original');
  await mkdir(originals, { recursive: true });
  const graph = gallery();
  graph.media = [];
  for (const [position, background] of ['green', 'blue'].entries()) {
    const bytes = await sharp({ create: { width: 800, height: 600, channels: 3, background } })
      .withMetadata().jpeg().toBuffer();
    const artifactId = hash(bytes);
    await writeFile(join(originals, artifactId), bytes);
    graph.media.push({ artifactId, nativeId: 'lead', observationId: 'lead', mimeType: 'image/jpeg', byteLength: bytes.length, position });
  }
  const raw = JSON.stringify({ shortCode: 'lead', ownerUsername: 'farm', alt: 'First photo',
    childPosts: [{}, { alt: 'Second photo' }], caption: 'Private evidence', displayUrl: 'https://cdn.example.org' });
  const rawId = hash(raw);
  await writeFile(join(originals, rawId + '.json'), raw);
  graph.originals = [{ observationId: 'lead', artifactId: rawId }];
  readInstagram.mockResolvedValue(graph);
  const first = createFrontPage(dir);
  const auto = await first.current(snapshot, feeds);
  expect(auto.photo).toMatchObject({ alt: 'First photo', handle: 'farm', placement: 'lead', url: postUrl('lead') });
  expect(JSON.stringify(auto.photo)).not.toMatch(/tracking|Private evidence|cdn\.example/);
  expect(validFrontPhoto(auto.photo)).toBe(true);
  const webp = frontPhotoBytes(auto.photo, auto.photo.id);
  expect((await sharp(webp).metadata()).exif).toBeUndefined();
  expect(frontPhotoBytes(auto.photo, auto.image)).toBeNull();
  expect(validFrontPhoto({ ...auto.photo, url: 'https://evil.example/' })).toBe(false);
  const pin = { mode: 'pin', post: 'lead', image: graph.media[1].artifactId };
  expect(await first.update(snapshot, feeds, { ...pin, post: 'brief' })).toBe(false);
  expect(await first.update(snapshot, feeds, pin)).toBe(true);
  const second = createFrontPage(dir);
  const picked = await second.current(snapshot, feeds);
  expect(picked.mode).toBe('pin');
  expect(picked.photo.alt).toBe('Second photo');
  expect(picked.photo.id).not.toBe(auto.photo.id);
  expect((await second.current(snapshot, [])).photo).toBeUndefined();
  await second.update(snapshot, feeds, { mode: 'bridge' });
  expect(await second.current(snapshot, feeds)).toEqual({ mode: 'bridge' });
  await second.update(snapshot, feeds, { mode: 'auto' });
  expect((await second.current(snapshot, feeds)).photo.id).toBe(auto.photo.id);
  await writeFile(join(originals, auto.image), 'corrupt');
  expect((await createFrontPage(dir).current(snapshot, feeds)).image).toBe(pin.image);
});

it('keeps directory entries unique and excludes scheduled accounts and school pages from quick add', () => {
  const existing = createDefaultFollowedFeeds();
  const selected = new Set([...CORNWALL_INSTAGRAM, ...REGIONAL_INSTAGRAM].map(f => f.id));
  const known = new Set(existing.filter(f => !selected.has(f.id)).map(f => f.url.toLowerCase().replace(/\/$/, '')));
  for (const { instagram, facebook, proof } of directory) {
    expect(proof).toMatch(/^https:\/\//);
    expect(instagram || facebook).toBeTruthy();
    if (instagram) expect(instagram).toMatch(/^[a-z0-9_.]{1,30}$/);
    if (facebook) expect(facebook).toMatch(/^https:\/\/(www\.)?facebook\.com\//);
    for (const url of [instagram && 'https://www.instagram.com/' + instagram, facebook].filter(Boolean)) {
      const key = url.toLowerCase().replace(/\/$/, '');
      expect(known.has(key), key).toBe(false);
      known.add(key);
    }
  }
  expect(socialDirectory(existing, false)).not.toContain('data-account=');
  const html = socialDirectory([...existing, {type:'instagram',handleOrUrl:'@CENTERONMAIN'}], true);
  expect(html).not.toContain('data-account="centeronmain"');
  expect(html).not.toContain('data-account="cornwall_ct"');
  expect(html).not.toContain('data-account="hvrhs_ct"');
  expect(html).not.toContain('data-account="cornwallchronicle"');
  expect(html).not.toContain('data-account="lakevillejournal"');
  expect(html).toContain('data-account="musicmountainct"');
  for (const handle of ['housatonicrivercommission', 'housatonicriveroutfitters', 'housatonicriverguides', 'cornwallbridgecoffee']) {
    expect(html).toContain('data-account="' + handle + '"');
    expect(existing.some(feed => feed.handleOrUrl === '@' + handle)).toBe(false);
  }
  expect(html).toContain('href="https://www.facebook.com/CornwallRec/"');
  expect(existing.some(feed => feed.url === 'https://www.facebook.com/CornwallRec/')).toBe(false);
});

it('selects only recent QR citations for additional photos and skips duplicate post and image IDs', async ctx => {
  const dir = await mkdtemp(join(tmpdir(), 'story-photos-'));
  ctx.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const originals = join(dir, 'lake/original');
  await mkdir(originals, { recursive: true });
  const graph = gallery();
  for (const [i, post] of graph.posts.entries()) {
    const background = ['orange', 'teal', 'pink', 'blue'][i];
    const bytes = await sharp({ create: { width: 400, height: 400, channels: 3, background } }).jpeg().toBuffer();
    const raw = JSON.stringify({ shortCode: post.nativeId, ownerUsername: 'farm' });
    graph.originals[i].artifactId = hash(raw);
    Object.assign(graph.media[i], { artifactId: hash(bytes), mimeType: 'image/jpeg', byteLength: bytes.length });
    await writeFile(join(originals, hash(bytes)), bytes);
    await writeFile(join(originals, hash(raw) + '.json'), raw);
  }
  const archived = { ...snapshot, readings: [...snapshot.readings,
    { generatedAt: new Date(Date.now() - 86400000).toISOString(),
      stories: ['brief', 'brief', 'lead', 'old'].map(code => ({ source: { url: postUrl(code) } })) },
    { generatedAt: new Date(Date.now() - 8 * 86400000).toISOString(), stories: [{ source: { url: postUrl('town') } }] },
  ] };
  const result = await createFrontPage(dir).current(archived, feeds, graph);
  expect(result.photo.url).toBe(postUrl('lead'));
  expect(result.storyPhotos.map(photo => photo.url)).toEqual([postUrl('brief')]);
  expect(validFrontPhoto(result.storyPhotos[0])).toBe(true);
  Object.assign(graph.media[1], { artifactId: graph.media[2].artifactId, byteLength: graph.media[2].byteLength });
  expect((await createFrontPage(dir).current(archived, feeds, graph)).storyPhotos).toEqual([]);
});
