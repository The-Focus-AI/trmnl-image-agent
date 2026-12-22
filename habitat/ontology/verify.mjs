import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { localGraph, publish, readInstagram, readPlacements } from './publish.mjs';

test('only a verified local snapshot replaces main and existing QR copy never changes', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'dispatch-ontology-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const subjectId = 'town:482';
  const timestamp = '2026-12-20T11:00:00Z';
  const url = 'https://example.org/event/482';
  const title = 'Parade of Lights';
  const copy = { headline: title, deck: 'Tonight at six', paragraphs: ['Music in Cornwall Village.'],
    source: { label: 'Town', url } };
  const first = { anchor: 's12345678', timestamp, slot: 0, copy, subjectId };
  const second = { ...first, timestamp: '2026-12-20T13:00:00Z', anchor: 's23456789' };
  const input = {
    subjects: [{ id: subjectId, title }],
    placements: [first, second],
    observations: [{ id: 'obs1', sourceId: 'town', url, title, text: 'Parade at 6', fetchedAt: timestamp, subjectId }],
    events: [{ id: '482', date: '2026-12-20', time: '6 PM', title, location: 'Village', status: 'approved', url, subjectId },
      { id: 'draft', status: 'pending' }],
  };
  const output = await publish(input, dir);
  assert.equal(output.events, 1);
  assert.equal(output.editions, 2);
  assert.equal(output.revisions, 1);
  assert.equal(output.verifiedPlacements, 2);
  assert.equal(output.changed, true);
  assert.deepEqual(await readPlacements(dir), input.placements);
  assert.deepEqual(await publish(input, dir), { ...output, changed: false });
  await assert.rejects(publish({ ...input, placements: [second] }, dir), /Cannot remove or rewrite/);
  await assert.rejects(publish({ ...input, subjects: [] }, dir));
  assert.deepEqual(await publish(input, dir), { ...output, changed: false });
  const updated = await publish({ ...input, events: [], observations: [] }, dir);
  assert.equal(updated.nodes, 6);
  assert.equal(updated.edges, 5);
  assert.notEqual(updated.commitId, output.commitId);
  assert.deepEqual(await readPlacements(dir), input.placements);
});

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const empty = { subjects: [], placements: [], observations: [], events: [] };
const timestamp = '2026-12-21T13:30:00Z';
const post = {
  nativeId: 'AB_123', id: 'first', sourceId: 'ig-market', url: 'https://www.instagram.com/p/AB_123/',
  title: 'Market', text: 'Carols on Sunday', fetchedAt: timestamp, publishedAt: '2026-12-20T13:30:00Z',
  batchId: digest('batch'), recordHash: digest('row'),
};

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), "dispatch's-social-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, 'lake/original'), { recursive: true });
  return dir;
}

async function save(dir, bytes, suffix = '') {
  const id = digest(bytes);
  await writeFile(join(dir, 'lake/original', id + suffix), bytes);
  return id;
}

test('preserves separate observations, one post, and ordered occurrences of shared media', async t => {
  const dir = await fixture(t);
  const raw = await save(dir, JSON.stringify({ shortCode: post.nativeId }), '.json');
  const image = Buffer.from('test slide');
  const slide = { artifactId: await save(dir, image), mimeType: 'image/jpeg', byteLength: image.length };
  const first = { ...post, subjectId: 'carols', rawArtifactId: raw, mediaErrors: 1,
    media: [{ ...slide, position: 2 }, { ...slide, position: 0 }] };
  const second = { ...post, subjectId: 'carols', id: 'second', text: 'Carols at noon', recordHash: digest('updated'),
    media: [{ ...slide, position: 0 }] };
  const input = { ...empty, subjects: [{ id: 'carols', title: 'Carols' }], observations: [first, second] };
  const stats = await publish(input, dir);
  assert.equal(stats.instagramPosts, 1);
  assert.equal(stats.instagramObservations, 2);
  assert.equal(stats.artifacts, 2);
  assert.equal(stats.mediaArtifacts, 1);
  assert.equal(stats.rawArtifacts, 1);
  assert.equal(stats.mediaOccurrences, 3);
  assert.equal(stats.mediaErrors, 1);
  const result = await readInstagram(dir);
  assert.deepEqual(result.posts[0], {
    nativeId: post.nativeId, observationId: post.id, sourceId: post.sourceId, url: post.url, title: post.title,
    text: post.text, fetchedAt: timestamp, publishedAt: post.publishedAt, batchId: post.batchId,
    recordHash: post.recordHash, mediaErrors: 1,
  });
  assert.equal(result.originals[0].path, 'lake/original/' + raw + '.json');
  assert.deepEqual(result.media.map(m => [m.observationId, m.position, m.artifactId]), [
    ['first', 0, slide.artifactId], ['first', 2, slide.artifactId], ['second', 0, slide.artifactId],
  ]);
  assert.deepEqual(result.subjects.map(s => [s.observationId, s.subjectId]), [['first', 'carols'], ['second', 'carols']]);
  assert.deepEqual(await publish(input, dir), { ...stats, changed: false });
  const invalid = changes => publish({ ...input, observations: [{ ...first, ...changes }] }, dir);
  await assert.rejects(invalid({ nativeId: 'wrong' }), /shortcode/);
  await assert.rejects(invalid({ rawArtifactId: '../invalid' }), /artifact ID/);
  await assert.rejects(invalid({ media: [first.media[0], first.media[0]] }), /position/);
  await assert.rejects(invalid({ media: [{ ...slide, position: 0, byteLength: 1 }] }), /length mismatch/);
  await writeFile(join(dir, result.media[0].path), 'bad bytes');
  await assert.rejects(publish(input, dir), /digest mismatch/);
  assert.deepEqual(await readInstagram(dir), result);
  const cleared = await publish(empty, dir);
  assert.equal(cleared.nodes, 0);
  assert.equal(cleared.edges, 0);
  assert.deepEqual(await readInstagram(dir), { posts: [], media: [], originals: [], subjects: [] });
});

test('migrates only the known v1 schema, with immutable QR placements and legacy text posts', async t => {
  const dir = await fixture(t);
  const { graph, run, target, command } = localGraph(dir);
  const v1 = join(import.meta.dirname, 'fixtures/dispatch-v1.pg');
  const marker = join(graph, '.dispatch-schema');
  const fingerprint = digest(await readFile(v1));
  const copy = { headline: 'Carols', deck: 'Market on Sunday', paragraphs: [], source: { label: 'Market', url: post.url } };
  const placement = { anchor: 's1234', timestamp, slot: 0, subjectId: 's1', copy };
  const records = [
    { type: 'Subject', data: { subject_id: 's1', title: 'Carols' } },
    { type: 'Edition', data: { edition_time: timestamp } },
    { type: 'StoryRevision', data: { revision_id: 'r1', headline: copy.headline, copy_json: JSON.stringify(copy) } },
    { type: 'Placement', data: { anchor: placement.anchor, slot: 0 } },
    { edge: 'Covers', from: 'r1', to: 's1', data: {} },
    { edge: 'InEdition', from: placement.anchor, to: timestamp, data: {} },
    { edge: 'Prints', from: placement.anchor, to: 'r1', data: {} },
  ];
  const payload = join(dir, 'prior.jsonl');
  await run('init', target, '--schema', v1);
  await writeFile(payload, records.map(r => JSON.stringify(r)).join('\n') + '\n');
  await command('load', '--branch', 'main', '--mode', 'append', '--data', payload);
  await writeFile(marker, 'unknown');
  await assert.rejects(publish(empty, dir), /Unknown Dispatch schema/);
  await writeFile(marker, fingerprint);
  const previous = await readPlacements(dir);
  assert.deepEqual(previous, [placement]);
  assert.deepEqual((await readInstagram(dir)).posts, []);
  await assert.rejects(publish(empty, dir), /Cannot remove or rewrite/);
  assert.equal(await readFile(marker, 'utf8'), fingerprint);
  const input = { ...empty, placements: previous, subjects: [{ id: 's1', title: 'Carols' }],
    observations: [{ ...post, subjectId: 's1', batchId: undefined, recordHash: undefined, publishedAt: undefined }] };
  const stats = await publish(input, dir);
  assert.notEqual(await readFile(marker, 'utf8'), fingerprint);
  assert.equal(stats.verifiedPlacements, 1);
  assert.equal(stats.mediaOccurrences, 0);
  assert.equal((await readInstagram(dir)).posts[0].publishedAt, '');
  assert.deepEqual(await readPlacements(dir), previous);
  assert.equal((await publish(input, dir)).changed, false);
});
