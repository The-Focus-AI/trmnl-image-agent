import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import { createNewsletterPhotos } from './newsletter-photos.mjs';
import { readInstagram } from './ontology/publish.mjs';
import { hash } from './warehouse/provenance.mjs';
import { decide } from './editorial.mjs';
import { publishLocal } from './publication.mjs';
import { startDispatch } from './dispatch.mjs';
import { _resetCalendarMemoryCacheForTests } from '../src/calendar/store.ts';
import { newsletterEditor, newsletterWeek, updateWeeklyNewsletterDraft } from '../src/calendar/newsletter.ts';
import { weeklyPhotoBytes } from '../src/editorial-photos.ts';

vi.mock('./ontology/publish.mjs', () => ({ readInstagram: vi.fn() }));
const profile = (id, policy = 'local') => ({ id, policy, type: 'instagram', enabled: true, name: id,
  handleOrUrl: '@' + id, url: 'https://www.instagram.com/' + id + '/' });
const feeds = [profile('farm'), profile('paper', 'regional'), { ...profile('closed'), enabled: false }];
const generatedAt = new Date(Date.now() - 60000).toISOString();
const story = { headline: 'Library hours', deck: 'Open on Friday', paragraphs: ['Readers welcome'],
  source: { label: 'Library', url: 'https://cornwalllibrary.org/events/' } };
const snapshot = {
  report: { graph: { commitId: 'demo', placements: 1, verifiedPlacements: 1 }, groups: [] },
  view: { capturedAt: generatedAt, edition: { generatedAt, leadStory: story, dispatches: [] },
    upcomingChronicleEvents: [], parallel: { decisions: { hasSchoolDisruption: false } } },
  readings: [{ generatedAt, stories: [story] }],
};
let dir, graph, worker;
const week = newsletterWeek('2026-W53');
const workerOptions = () => ({ dir, managed: true, proxyFetch: () => { throw Error('Unexpected network'); } });
async function capture(code, handle, colors, owner = handle) {
  const originals = join(dir, 'lake/original');
  const raw = JSON.stringify({ shortCode: code, ownerUsername: owner, caption: 'Private context',
    displayUrl: 'https://cdn.example.org', alt: 'Photo at the farm', childPosts: [{}, { alt: 'At the barn' }] });
  const observationId = code + graph.posts.length;
  const post = { nativeId: code, observationId, sourceId: handle, url: 'https://www.instagram.com/p/' + code + '/',
    publishedAt: '2025-12-01T09:00:00Z', fetchedAt: generatedAt };
  graph.posts.push(post);
  await writeFile(join(originals, hash(raw) + '.json'), raw);
  graph.originals.push({ observationId, artifactId: hash(raw) });
  for (const [position, background] of colors.entries()) {
    const bytes = await sharp({ create: { width: 400, height: 430, channels: 3, background } }).withMetadata().jpeg().toBuffer();
    await writeFile(join(originals, hash(bytes)), bytes);
    graph.media.push({ observationId, nativeId: code, artifactId: hash(bytes), mimeType: 'image/jpeg', byteLength: bytes.length, position });
  }
}
beforeEach(async () => {
  const root = resolve('logs/habitat');
  await mkdir(root, { recursive: true });
  dir = await mkdtemp(join(root, 'photo-test-'));
  await mkdir(join(dir, 'lake/original'), { recursive: true });
  graph = { posts: [], originals: [], media: [], subjects: [] };
  await capture('barn', 'farm', ['green', 'blue']);
  await capture('barn', 'farm', ['green', 'blue']);
  await capture('article', 'paper', ['purple']);
  await capture('private', 'closed', ['green']);
  await capture('invalid', 'farm', ['yellow'], 'other');
  readInstagram.mockResolvedValue(graph);
  vi.stubEnv('CORNWALL_LOCAL_DIR', dir);
  _resetCalendarMemoryCacheForTests();
});
afterEach(async () => {
  await worker?.stop();
  worker = undefined;
  _resetCalendarMemoryCacheForTests();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
  await rm(dir, { recursive: true, force: true });
});

it('lists verified carousel slides once and enforces feed and post decisions on previews too', async () => {
  let sources = feeds;
  const choices = createNewsletterPhotos(dir, async () => ({ snapshot, feeds: sources }));
  const list = await choices.list();
  expect(list.map(item => item.alt)).toEqual(['Photo at the farm', 'At the barn']);
  expect(JSON.stringify(list)).not.toMatch(/Private context|cdn\.example|webp|artifactId|ownerUsername/);
  expect(JSON.stringify(list)).not.toContain(graph.media[0].artifactId);
  const id = list[0].id;
  expect(await choices.bytes(graph.media[0].artifactId)).toBeNull();
  expect(await choices.bytes(id)).toBeInstanceOf(Buffer);
  expect(readInstagram).toHaveBeenCalledOnce();
  const queue = { stories: [
    { id: 'post-barn', enabled: true, policy: 'local', sourceId: 'farm' },
    { id: 'post-article', enabled: true, policy: 'regional', sourceId: 'paper' },
  ] };
  decide(dir, queue, { id: 'post-barn', action: 'hold' });
  expect(await choices.bytes(id)).toBeNull();
  expect(await choices.list()).toEqual([]);
  decide(dir, queue, { id: 'post-article', action: 'promote', cornwallRelevant: true });
  expect(await choices.list()).toMatchObject([{ handle: 'paper' }]);
  sources = [];
  expect(await choices.list()).toEqual([]);
});

it('previews and reopens archive-only picks privately, then retains only selected sanitized photos', async () => {
  await writeFile(join(dir, 'calendar-state.json'), JSON.stringify({ sources: feeds, events: [], newsletters: {} }));
  await writeFile(join(dir, 'active.json'), JSON.stringify(snapshot));
  await writeFile(join(dir, 'front-photo.json'), JSON.stringify({ mode: 'bridge' }));
  worker = await startDispatch(workerOptions());
  await publishLocal(dir, await worker.publication());
  const path = join(dir, 'public/edition.json');
  const editor = await newsletterEditor(week);
  expect(editor.photos).toHaveLength(2);
  expect(editor.stories[0]).not.toHaveProperty('paragraphs');
  expect(editor.stories[0].photoIds).toEqual([]);
  const id = editor.photos[1].id;
  const input = { includedStoryIds: [], includedPhotoIds: [id], includedEventIds: [] };
  const preview = await updateWeeklyNewsletterDraft(week.weekId, input, 'preview');
  const digest = /whats-on\?photo=([a-f0-9]{64})/.exec(preview.html)[1];
  expect(digest).not.toBe(id);
  expect(preview.html).toContain('At the barn');
  expect(preview.html).not.toMatch(/Library hours|\/api\/dispatch|Private context/);
  expect(await weeklyPhotoBytes(path, digest)).toBeNull();
  await updateWeeklyNewsletterDraft(week.weekId, input);
  expect(await weeklyPhotoBytes(path, digest)).toBeNull();
  await worker.stop();
  worker = await startDispatch(workerOptions());
  const reopened = await newsletterEditor(week);
  expect(reopened.draft.includedPhotoIds).toEqual([id]);
  expect(reopened.draft.html).toBe(preview.html);
  const published = await updateWeeklyNewsletterDraft(week.weekId, input, 'publish');
  expect(published.status).toBe('published');
  expect(published.html).toBe(preview.html);
  expect(await readdir(join(dir, 'public/weekly-photos'))).toEqual([digest + '.webp']);
  const bytes = await weeklyPhotoBytes(path, digest);
  expect(bytes).toBeInstanceOf(Buffer);
  expect((await sharp(bytes).metadata()).exif).toBeUndefined();
  expect(await weeklyPhotoBytes(path, id)).toBeNull();
  expect(await readFile(path, 'utf8')).not.toContain(digest);
});
