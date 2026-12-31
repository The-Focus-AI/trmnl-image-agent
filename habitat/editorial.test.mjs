import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import sharp from 'sharp';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GET } from '../api/whats-on.ts';
import { _resetCalendarMemoryCacheForTests, upsertCalendarEvent } from '../src/calendar/store.ts';
import { getNewsletterChoices, retainNewsletterPhotos } from '../src/editorial.ts';
import { retainPublishedPhotos, weeklyPhotoBytes } from '../src/editorial-photos.ts';
import { checkPublication, readPublication } from '../src/publication.ts';
import { storyAnchor, storyPath } from '../src/stories.ts';
import { startDispatch } from './dispatch.mjs';
import { composeEditorial, decide, decisions, editorialId, editorialState } from './editorial.mjs';
import { reporting } from './pipeline.mjs';
import { candidates } from './front-photo.mjs';

const url = id => 'https://www.instagram.com/p/' + id + '/';
const generatedAt = '2026-12-23T16:00:00.000Z';
const otherDate = '2026-12-22T16:00:00.000Z';
const profile = (id, policy) => ({ id, type: 'instagram', url: 'https://www.instagram.com/' + id + '/',
  name: id, handleOrUrl: '@' + id, town: 'Cornwall', enabled: true, policy });
const feeds = [profile('local', 'local'), profile('lakevillejournal', 'regional'), profile('desk', 'monitor')];
const story = code => ({ headline: code + ' headline', deck: code + ' details', paragraphs: ['More'],
  source: { label: 'Instagram', url: url(code) } });
const post = (nativeId, sourceId) => ({
  id: 'observation-' + nativeId, nativeId, sourceId, url: url(nativeId), title: sourceId, text: 'Fresh news',
  publishedAt: generatedAt, fetchedAt: new Date().toISOString(),
});
const observations = [post('library', 'local'), post('school', 'lakevillejournal'), post('art', 'desk'),
  post('other', 'lakevillejournal'), post('old', 'local')];
const readings = [
  { generatedAt: otherDate, stories: [story('old')] },
  { generatedAt, stories: [story('library'), story('school'), story('art')] },
];
const edition = { generatedAt, leadStory: { ...story('library'), kicker: 'Library', body: 'Read' },
  dispatches: [story('school'), story('art')].map(s => ({ headline: s.headline, body: s.deck, kicker: 'News' })) };
const sample = { fullView: { capturedAt: generatedAt, edition, readerStories: readings[1].stories,
  parallel: { decisions: { hasSchoolDisruption: false } } }, publishedAt: generatedAt, readings, events: [] };
const proxyFetch = vi.fn(() => { throw Error('Unexpected network'); });
let dir, path, dispatch, frontPhoto, schoolPhoto;

async function makePhoto(code, handle, color, slot) {
  const bytes = await sharp({ create: { width: 320, height: 320, channels: 3, background: color } }).webp().toBuffer();
  return { id: createHash('sha256').update(bytes).digest('hex'), webp: bytes.toString('base64'), width: 320, height: 320,
    alt: handle, handle, url: url(code), slot, publishedAt: generatedAt,
    placement: slot < 0 ? 'town' : slot ? 'edition' : 'lead' };
}

beforeEach(async () => {
  const root = resolve('logs/habitat');
  await mkdir(root, { recursive: true });
  dir = await mkdtemp(join(root, 'editorial-test-'));
  await mkdir(join(dir, 'public'));
  path = join(dir, 'public/edition.json');
  await writeFile(join(dir, 'calendar-state.json'), JSON.stringify({ sources: feeds, events: [], newsletters: {} }));
  await writeFile(join(dir, 'incoming.json'), JSON.stringify({ observations }));
  vi.stubEnv('CORNWALL_LOCAL_DIR', dir);
  vi.stubEnv('CORNWALL_PUBLICATION_FILE', '');
  _resetCalendarMemoryCacheForTests();
  frontPhoto = await makePhoto('library', 'local', 'blue', 0);
  schoolPhoto = await makePhoto('school', 'lakevillejournal', 'red', 1);
});
afterEach(async () => {
  await dispatch?.stop();
  dispatch = undefined;
  vi.unstubAllEnvs();
  _resetCalendarMemoryCacheForTests();
  await rm(dir, { recursive: true, force: true });
  expect(proxyFetch).not.toHaveBeenCalled();
});

function open() {
  return startDispatch({ dir, proxyFetch, editorialPreview: { ...sample, frontPhoto, storyPhotos: [schoolPhoto] } });
}
async function request(input, headers = { 'x-dispatch-local': '1' }, chunks) {
  const req = Readable.from(chunks ?? (input ? [JSON.stringify(input)] : []));
  req.url = '/api/dispatch/editorial';
  req.method = input ? 'POST' : 'GET';
  req.headers = { host: 'localhost', ...headers };
  const response = {};
  await dispatch.handle(req, {
    writeHead(code) { response.code = code; },
    end(text) { response.data = JSON.parse(text); },
  });
  return response;
}

it('edits only written headlines, rejects stale saves and restores without changing moderation', async () => {
  dispatch = await open();
  const id = 'post-library';
  const headline = 'Library closed on New Year’s Day';
  const expectedHeadline = 'library headline';
  const change = { id, action: 'headline', expectedHeadline, headline };
  const stale = (await request()).data;
  expect((await request(change, {})).code).toBe(403);
  expect((await request({ ...change, id: 'post-other', expectedHeadline: 'lakevillejournal' })).code).toBe(422);
  for (const bad of [undefined, 42, [], ' ', 'a\nb', '<img>', 'a'.repeat(101)])
    expect((await request({ ...change, headline: bad })).code).toBe(422);
  const before = (await request({ id, action: 'promote' })).data;
  const saved = await request({ ...change, headline: '  ' + headline + '  ' });
  expect(saved.code).toBe(200);
  expect(saved.data.editionIds).toEqual(before.editionIds);
  expect(saved.data.stories[0]).toMatchObject({ id, title: headline, originalTitle: expectedHeadline, status: 'promoted' });
  expect(decide(dir, stale, { ...change, headline: 'Old tab' })).toMatch(/has changed/);
  expect((await request({ ...change, headline: null })).code).toBe(422);
  await dispatch.stop();
  dispatch = await open();
  expect((await getNewsletterChoices()).stories[0].title).toBe(headline);
  const edited = await dispatch.preview();
  expect(edited.headlineByAnchor).toEqual({ [storyAnchor(generatedAt)]: headline });
  expect(edited.readings).toEqual(readings);
  await writeFile(path, JSON.stringify(edited));
  vi.stubEnv('CORNWALL_PUBLICATION_FILE', path);
  const view = (await readPublication()).fullView;
  expect(view.edition.leadStory.headline).toBe(headline);
  expect(storyPath(view.edition)).toBe('/whats-on#' + storyAnchor(generatedAt));
  expect(view.readerStories[0]).toEqual({ ...story('library'), headline });
  await request({ id, action: 'hold' });
  expect((await dispatch.preview()).headlineByAnchor).toEqual(edited.headlineByAnchor);
  const restored = await request({ ...change, expectedHeadline: headline, headline: null });
  const item = restored.data.stories.find(s => s.id === id);
  expect(item).toMatchObject({ status: 'held', title: expectedHeadline });
  expect(item).not.toHaveProperty('originalTitle');
  expect((await dispatch.preview()).headlineByAnchor).toBeUndefined();
});

it('edits the summary and paragraphs without changing the headline, original post or publication status', async () => {
  dispatch = await open();
  const id = 'post-library', action = 'story';
  const summary = 'Holiday hours on Friday', paragraphs = ['Hours vary by day.', 'Library staff’s note.'];
  const change = { id, action, expectedSummary: 'library details', expectedParagraphs: ['More'], summary, paragraphs };
  const stale = (await request()).data;
  expect((await request(change, {})).code).toBe(403);
  expect((await request({ ...change, id: 'post-other' })).code).toBe(422);
  for (const bad of [{ summary: '' }, { summary: 'A'.repeat(241) }, { paragraphs: ['<script>'] },
    { paragraphs: ['a\nb'] }, { paragraphs: Array(13).fill('Text') }, { paragraphs: ['x'.repeat(6001)] },
    { paragraphs: [42] }, { paragraphs: null }, { summary: null }, { expectedParagraphs: ['Changed'] }])
    expect((await request({ ...change, ...bad })).code).toBe(422);
  expect((await request({ ...change, paragraphs: ['x'.repeat(65536)] })).code).toBe(413);
  const payload = Buffer.from(JSON.stringify(change));
  const split = payload.indexOf('’') + 1;
  const updated = await request(change, undefined, [payload.subarray(0, split), payload.subarray(split)]);
  expect(updated.code).toBe(200);
  expect(updated.data.editionIds).toEqual(stale.editionIds);
  expect(updated.data.stories[0]).toMatchObject({ title: 'library headline', summary, paragraphs,
    originalSummary: change.expectedSummary, originalParagraphs: ['More'], url: url('library') });
  expect(decide(dir, stale, change)).toMatch(/has changed/);
  await request({ id, action: 'headline', expectedHeadline: 'library headline', headline: 'Library hours' });
  await dispatch.stop();
  dispatch = await open();
  expect((await getNewsletterChoices()).stories[0]).toMatchObject({ summary, title: 'Library hours' });
  const edited = await dispatch.preview();
  expect(edited.readings).toEqual(readings);
  expect(edited.storyByAnchor).toEqual({ [storyAnchor(generatedAt)]: { deck: summary, paragraphs } });
  await writeFile(path, JSON.stringify(edited));
  vi.stubEnv('CORNWALL_PUBLICATION_FILE', path);
  const { fullView } = await readPublication();
  expect(fullView.edition.leadStory).toMatchObject({ headline: 'Library hours', deck: summary, body: paragraphs[0] });
  expect(fullView.readerStories[0]).toEqual({ ...story('library'), headline: 'Library hours', deck: summary, paragraphs });
  const next = { id, action, expectedSummary: summary, expectedParagraphs: paragraphs, summary, paragraphs: ['é'.repeat(6000)] };
  expect((await request(next)).code).toBe(200);
  const restored = await request({ ...next, expectedParagraphs: next.paragraphs, summary: null, paragraphs: null });
  expect(restored.data.stories[0]).toMatchObject({ title: 'Library hours', summary: 'library details', paragraphs: ['More'] });
  expect(restored.data.stories[0]).not.toHaveProperty('originalParagraphs');
  expect((await dispatch.preview()).storyByAnchor).toBeUndefined();
});

it('identifies the original story across editions without renaming another story from the same source', () => {
  const repeated = [{ generatedAt: otherDate, stories: [{ ...story('library'), headline: 'Earlier copy' }] }, readings[1]];
  const queue = () => composeEditorial({ feeds, observations, readings: repeated, capturedAt: generatedAt, ...editorialState(dir) });
  const headline = 'Library closed Friday';
  expect(decide(dir, queue().queue, { id: 'post-library', action: 'headline', expectedHeadline: 'library headline', headline })).toBeUndefined();
  expect(queue().headlineByAnchor).toEqual({ [storyAnchor(generatedAt)]: headline, [storyAnchor(otherDate)]: headline });
  const text = { deck: 'Friday only', paragraphs: [] };
  expect(decide(dir, queue().queue, { id: 'post-library', action: 'story', expectedSummary: 'library details',
    expectedParagraphs: ['More'], summary: text.deck, paragraphs: [] })).toBeUndefined();
  expect(queue().storyByAnchor).toEqual({ [storyAnchor(generatedAt)]: text, [storyAnchor(otherDate)]: text });
  expect(repeated[0].stories[0].headline).toBe('Earlier copy');
});

it('enforces explicit Cornwall confirmation and persists holds across restarts without changing any old QR', async () => {
  dispatch = await open();
  const initial = (await request()).data;
  expect(initial.editionIds).toEqual(['post-library']);
  expect(initial.townIds).toEqual([]);
  expect(initial.stories.find(s => s.id === 'post-other')).not.toHaveProperty('anchor');
  const school = initial.stories.find(item => item.url === url('school'));
  expect(school).toMatchObject({ policy: 'regional', status: 'pending' });
  expect(initial.stories.find(item => item.url === url('other'))).toMatchObject({ kind: 'observation', status: 'pending' });
  expect((await getNewsletterChoices()).photos.map(p => p.id)).toEqual([frontPhoto.id]);
  expect((await dispatch.preview()).storyPhotos).toBeUndefined();
  const promote = { id: school.id, action: 'promote' };
  expect((await request(promote, {})).code).toBe(403);
  expect((await request(promote)).code).toBe(422);
  expect((await request({ ...promote, cornwallRelevant: 'true' })).code).toBe(422);
  const response = await request({ ...promote, cornwallRelevant: true });
  expect(response.code).toBe(200);
  expect(response.data.editionIds).toEqual([school.id, 'post-library']);
  const raw = reporting(observations, feeds, decisions(dir));
  expect(raw.filter(s => s.source === 'lakevillejournal').map(s => s.url)).toEqual([url('school')]);
  const different = reporting([post('other', 'lakevillejournal'), post('school', 'desk')], feeds, decisions(dir));
  expect(different).toHaveLength(0);
  const promoted = await getNewsletterChoices();
  expect(promoted.stories[0].title).toBe('school headline');
  expect(promoted.photos[0].id).toBe(schoolPhoto.id);
  const arranged = await dispatch.preview();
  expect(arranged.frontPhoto.id).toBe(schoolPhoto.id);
  expect(arranged.displayOrder).toEqual([storyAnchor(generatedAt, 1), storyAnchor(generatedAt)]);
  expect(arranged.readings).toEqual(readings);
  expect(() => checkPublication({ ...arranged, displayOrder: ['made-up'] }, false)).toThrow();
  await writeFile(path, JSON.stringify(arranged));
  vi.stubEnv('CORNWALL_PUBLICATION_FILE', path);
  const view = (await readPublication()).fullView;
  const destinations = response.data.editionIds.map(id => response.data.stories.find(s => s.id === id).anchor);
  expect(destinations).toEqual(view.edition.storyAnchors);
  expect(view.edition.leadStory.headline).toBe('school headline');
  expect(storyPath(view.edition)).toBe('/whats-on#' + storyAnchor(generatedAt, 1));
  expect(storyPath(view.edition, 1)).toBe('/whats-on#' + storyAnchor(generatedAt));
  await request({ id: school.id, action: 'hold' });
  expect(reporting(observations, feeds, decisions(dir)).map(s => s.source)).toEqual(['local']);
  await dispatch.stop();
  dispatch = await open();
  expect((await request()).data.stories.find(s => s.id === school.id).status).toBe('held');
  expect((await getNewsletterChoices()).stories.map(s => s.title)).toEqual(['library headline', 'old headline']);
  const removed = await request({ id: school.id, action: 'dismiss' });
  expect(removed.data.stories.find(s => s.id === school.id).status).toBe('dismissed');
  expect((await request({ id: school.id, action: 'reset' })).data.stories.find(s => s.id === school.id).status).toBe('pending');
  const archive = initial.stories.find(s => s.title === 'old headline');
  await request({ id: archive.id, action: 'promote' });
  expect((await dispatch.preview()).displayOrder[0]).toBe(storyAnchor(otherDate));
});

it('shows the reader’s photo stories in display order, moving a featured story out of Around town', async () => {
  const extra = ['market', 'studio', 'guild'];
  const posts = ['old', ...extra];
  const photographs = await Promise.all(posts.map((code, i) =>
    makePhoto(code, i === 0 ? 'local' : code, ['green', 'orange', 'purple', 'teal'][i], -1)));
  const sources = [...feeds, ...extra.map(handle => profile(handle, 'local'))];
  await writeFile(join(dir, 'calendar-state.json'), JSON.stringify({ sources, events: [], newsletters: {} }));
  const archive = [{ generatedAt: otherDate, stories: posts.map(story) }, readings[1]];
  dispatch = await startDispatch({ dir, proxyFetch, editorialPreview: {
    ...sample, readings: archive, frontPhoto, storyPhotos: photographs,
  } });
  const initial = (await request()).data;
  expect(initial.editionIds).toEqual(['post-library']);
  expect(initial.townIds).toEqual(['post-market', 'post-studio', 'post-guild']);
  const after = (await request({ id: 'post-studio', action: 'promote' })).data;
  expect(after.editionIds).toEqual(['post-studio', 'post-library']);
  expect(after.townIds).toEqual(['post-old', 'post-market', 'post-guild']);
  expect(after.stories.find(s => s.id === 'post-studio').anchor).toBe(storyAnchor(otherDate, 2));
  const publicEdition = await dispatch.preview();
  expect(publicEdition).not.toHaveProperty('queue');
  expect(publicEdition).not.toHaveProperty('townIds');
  expect(publicEdition).not.toHaveProperty('editionIds');
  expect(JSON.stringify(after)).not.toContain(frontPhoto.webp);
});

it('provides the next five distinct approved activities before any edition has been printed', async () => {
  const restored = composeEditorial({ readings, observations, feeds, reviews: new Map([
    ['post-library', { action: 'promote', owner: 'local', at: Date.now() }],
  ]) });
  expect(restored.queue.editionIds).toEqual([]);
  expect(restored.queue.stories.some(s => s.inEdition)).toBe(false);
  dispatch = await startDispatch({ dir, proxyFetch });
  const activity = { title: 'Poetry reading', time: '4 pm', location: 'Cornwall Library' };
  await upsertCalendarEvent({ ...activity, date: '2099-02-01', status: 'pending' });
  await upsertCalendarEvent({ ...activity, date: '2099-02-02', status: 'hidden' });
  await upsertCalendarEvent({ ...activity, date: '2099-02-03', title: 'Library closed' });
  for (let i = 9; i >= 4; i--) {
    await upsertCalendarEvent({ ...activity, date: '2099-02-0' + i, id: 'event-' + i,
      title: 'Poetry reading – Library', summary: 'Details', url: 'https://cornwalllibrary.org/reading' });
  }
  await upsertCalendarEvent({ ...activity, date: '2099-02-04' });
  const initial = (await request()).data;
  expect(initial.editionIds).toEqual([]);
  expect(initial.townIds).toEqual([]);
  expect(initial.upcoming).toEqual([4, 5, 6, 7, 8].map(i => ({
    ...activity, date: '2099-02-0' + i, id: 'event-' + i, url: 'https://cornwalllibrary.org/reading',
  })));
  const after = (await request({ id: 'post-library', action: 'promote' })).data;
  expect(after.editionIds).toEqual([]);
  expect(after.upcoming).toEqual(initial.upcoming);
  expect(await getNewsletterChoices()).not.toHaveProperty('upcoming');
});

it('keeps monthly PDFs and Web Exclusives under separate editorial policies on the same host', () => {
  const origin = 'https://cornwallchronicle.org/';
  const sources = [
    { id: 'print', name: 'Monthly', type: 'chronicle', url: origin, policy: 'local', enabled: true },
    { id: 'web', name: 'Web Exclusives', type: 'website', url: origin + 'feed/', policy: 'monitor', enabled: true },
  ];
  const articles = ['issues/december.pdf', 'a-new-interview/'].map(path =>
    ({ ...story(path), source: { label: 'Chronicle', url: origin + path } }));
  for (const order of [sources, sources.toReversed()]) {
    const { queue } = composeEditorial({ readings: [{ generatedAt, stories: articles }], capturedAt: generatedAt, feeds: order });
    expect(queue.stories.find(s => s.sourceId === 'print')).toMatchObject({ inEdition: true, status: 'eligible' });
    expect(queue.stories.find(s => s.sourceId === 'web')).toMatchObject({ inEdition: false, status: 'pending' });
  }
});

it('requires manual review for orphaned Instagram links and links an empty issue to the calendar', () => {
  const result = composeEditorial({ readings, capturedAt: generatedAt, feeds });
  expect(result.queue.stories.every(s => s.status === 'pending' && s.policy === 'monitor')).toBe(true);
  expect(result.displayOrder).toEqual([]);
  const denied = new Map([['post-school', { action: 'promote', relevant: 0, owner: 'lakevillejournal' }]]);
  expect(reporting([post('school', 'lakevillejournal')], feeds, denied)).toEqual([]);
  expect(() => checkPublication({ ...sample, displayOrder: result.displayOrder }, false)).not.toThrow();
  expect(storyPath({ ...edition, storyAnchors: result.displayOrder })).toBe('/whats-on#calendar');
});

it('keeps unapproved raw material out of reporting and automatic or pinned photo choices', async () => {
  const id = editorialId(url('school'));
  const reviews = new Map([[id, { action: 'promote', relevant: 1, at: Date.now() }]]);
  const first = reporting(observations, feeds);
  expect(first.map(o => o.source)).toEqual(['local']);
  expect(reporting(observations, feeds, reviews).map(o => o.url)).toEqual([url('school'), url('library')]);
  const art = editorialId(url('art'));
  reviews.set(art, { action: 'promote', at: Date.now() });
  expect(reporting(observations, feeds, reviews).some(o => o.url === url('art'))).toBe(true);
  const image = 'a'.repeat(64);
  const graph = { posts: [{ ...observations[1], publishedAt: new Date().toISOString(), observationId: 'story' }],
    media: [{ nativeId: 'school', observationId: 'story', artifactId: image }],
    originals: [{ observationId: 'story', artifactId: 'b'.repeat(64) }], subjects: [] };
  const snapshot = { view: sample.fullView, readings, report: { groups: [] } };
  expect(candidates(snapshot, graph, feeds)).toHaveLength(0);
  expect(candidates(snapshot, graph, feeds, { image, post: 'school' })).toHaveLength(0);
  expect(candidates(snapshot, graph, feeds, null, Date.now(), reviews)).toHaveLength(1);
  const disabled = feeds.map(f => f.id === 'lakevillejournal' ? { ...f, enabled: false } : f);
  const result = composeEditorial({ capturedAt: generatedAt, readings, feeds: disabled,
    observations, photos: [frontPhoto, schoolPhoto], reviews });
  expect(result.storyPhotos).toHaveLength(0);
  expect(result.queue.stories.find(s => s.id === id)).toMatchObject({ enabled: false, status: 'held' });
  expect(decisions(dir).size).toBe(0);
});

it('restricts the private review endpoint to Gaia editors', async () => {
  dispatch = await startDispatch({ dir, proxyFetch, managed: true });
  const headers = { 'x-gaia-surface': 'shell', 'x-gaia-agent-access': 'viewer' };
  expect((await request(null, headers)).code).toBe(403);
  expect((await request(null, { ...headers, 'x-gaia-agent-access': 'editor' })).code).toBe(200);
  expect((await request({ id: 'unknown', action: 'hold' }, { ...headers, 'x-gaia-agent-access': 'editor',
    'sec-fetch-site': 'cross-site', 'x-dispatch-local': '1' })).code).toBe(403);
});

it('retains only explicitly selected public renditions for emails after the edition rotates', async () => {
  dispatch = await open();
  await writeFile(path, JSON.stringify(await dispatch.preview()));
  expect(await weeklyPhotoBytes(path, frontPhoto.id)).toBeNull();
  await expect(retainPublishedPhotos(path, [frontPhoto.id, schoolPhoto.id])).rejects.toThrow(/public edition/);
  expect(await weeklyPhotoBytes(path, frontPhoto.id)).toBeNull();
  await retainNewsletterPhotos([frontPhoto.id]);
  await writeFile(path, JSON.stringify(sample));
  vi.stubEnv('CORNWALL_PUBLICATION_FILE', path);
  const photo = id => GET(new Request('https://example.org/whats-on?photo=' + encodeURIComponent(id)));
  expect((await photo(frontPhoto.id)).status).toBe(200);
  expect((await photo(schoolPhoto.id)).status).toBe(404);
  expect((await photo('../active.json')).status).toBe(404);
  const file = join(dir, 'public/weekly-photos', frontPhoto.id + '.webp');
  expect((await readFile(file)).toString('base64')).toBe(frontPhoto.webp);
  await writeFile(file, Buffer.from(schoolPhoto.webp, 'base64'));
  expect((await photo(frontPhoto.id)).status).toBe(404);
});
