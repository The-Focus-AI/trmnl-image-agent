import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { localGraph } from '../ontology/publish.mjs';
import { hash } from '../warehouse/provenance.mjs';
import { buildField } from './build.mjs';
import { collectField } from './collect.mjs';

test('field evidence survives graph replay and a corrupt original cannot replace the verified reader', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'dispatch-field-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const now = new Date('2026-12-27T16:00:00Z');
  const bird = { id: '1', species: 'Cyanocitta cristata', title: 'Blue Jay', place: 'Cornwall' };
  const rows = {
    ebird: { ...bird, date: '2025-12-24', archival: true, text: 'Two on the checklist.' },
    inaturalist: { ...bird, date: '2026-12-26', text: 'Photographed in town.' },
    trust: { id: '1', date: '2026-12-30', scheduled: true, startsAt: '2026-12-30T15:00:00Z',
      title: 'Winter walk', place: 'Trailhead', text: 'Meet at 10 am.' },
    mohawk: { id: '1', date: '2026-12-27', title: 'Snow report', place: 'Mohawk Mountain',
      text: 'Two trails open.', trailsOpen: 2, trailsTotal: 26, liftsOpen: 1, liftsTotal: 8 },
  };
  const header = 'fixture-header-never-store';
  const request = async (url, { headers }) => {
    assert.equal(headers['X-eBirdApiToken'], header);
    const source = url.pathname.slice(1);
    if (source === 'offline') return new Response('private-error-body', { status: 503 });
    return Response.json([{ ...rows[source], url: `https://example.org/${source}/1` }]);
  };
  const sources = Object.fromEntries([...Object.keys(rows), 'offline'].map(source => [source, async ({ get }) => {
    const res = await get(`https://feeds.example.org/${source}`, { headers: { 'X-eBirdApiToken': header } });
    return res.json();
  }]));

  const batch = await collectField(dir, now, sources, request);
  assert.deepEqual(batch.checks.at(-1), { sourceId: 'offline', status: 'error', count: 0, detail: 'HTTP 503' });
  assert.equal(batch.receipts.length, 4);
  const first = await buildField(dir, batch);
  const { batchId, snapshot, originals, records, nodes, edges } = first.summary;
  // Two sources cite the same taxon and place but have independent captures.
  assert.deepEqual([originals, records, nodes, edges], [4, 4, 23, 21]);
  const graph = localGraph(join(dir, 'snapshots', snapshot));
  const read = async name => JSON.parse(await graph.command('query', name, '--branch', 'main',
    '--query', join(import.meta.dirname, 'field.gq'), '--format', 'json')).rows;
  const notes = await read('notes');
  assert.equal(new Set(notes.map(n => n.id)).size, 4);
  for (const [source, row] of Object.entries(rows)) {
    const note = notes.find(n => n.source === source);
    assert.equal(note.batch, batchId);
    assert.equal(note.day, row.date);
    assert.equal(note.place, row.place);
    assert.equal(note.subject, row.species ?? row.title);
    assert.equal(note.origin, row.archival ? 'archive' : 'direct');
    assert.equal(note.starts_at, row.startsAt ?? '');
    assert.equal(note.url, `https://example.org/${source}/1`);
    assert.equal(note.artifact, hash(JSON.stringify([{ ...row, url: note.url }])));
  }
  const snow = first.notes.find(n => n.kind === 'snow');
  assert.deepEqual(await read('snow'), [{ id: snow.id, trails_open: 2, trails_total: 26, lifts_open: 1, lifts_total: 8 }]);
  assert.equal(snow.trails_open, 2);

  const replay = await collectField(dir, now, sources, request);
  assert.equal(replay.runId, batch.runId);
  const later = await collectField(dir, new Date(now.getTime() + 3600000), sources, request);
  const newer = await buildField(dir, later);
  assert.notEqual(newer.summary.batchId, batchId);
  const rebuilt = await buildField(dir, { runId: replay.runId });
  assert.deepEqual(rebuilt.notes, first.notes);
  assert.equal(rebuilt.summary.batchId, batchId);
  const file = join(dir, 'verified.json');
  const verified = await readFile(file, 'utf8');
  assert.deepEqual(JSON.parse(verified), rebuilt);
  for (const path of [file, join(dir, 'runs', batch.runId), join(dir, 'snapshots', snapshot, 'data.jsonl'),
    join(dir, 'lake', batchId, 'checks.json'), join(dir, 'lake', batchId, 'observations.json'),
    ...batch.receipts.map(r => join(dir, 'lake/original', r.sha))]) {
    assert.doesNotMatch(await readFile(path, 'utf8'), /fixture-header-never-store|X-eBirdApiToken|private-error-body/i);
  }
  await writeFile(join(dir, 'lake/original', snow.artifact), 'changed');
  await assert.rejects(buildField(dir, batch), /Original checksum mismatch/);
  assert.equal(await readFile(file, 'utf8'), verified);
});
