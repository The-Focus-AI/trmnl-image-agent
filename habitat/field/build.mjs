import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { localGraph } from '../ontology/publish.mjs';
import { batchObservations, stage } from '../warehouse/stage.mjs';
import { hash, isDigest } from '../warehouse/provenance.mjs';

const file = name => join(import.meta.dirname, name);
const key = (...values) => hash(JSON.stringify(values));

export async function buildField(dir, { runId }) {
  assert(isDigest(runId));
  const raw = await readFile(join(dir, 'runs', runId));
  assert.equal(hash(raw), runId, 'Corrupt field receipt');
  const { checkedAt, checks, receipts, notes } = JSON.parse(raw);
  assert(notes.length, 'No records to verify');
  const nodes = new Map(), edges = [];
  function node(type, data) {
    const id = Object.values(data)[0];
    if (nodes.has(id)) assert.deepEqual(nodes.get(id), { type, data });
    else nodes.set(id, { type, data });
    return id;
  }
  function edge(edge, from, to) {
    edges.push({ edge, from, to, data: {} });
  }
  for (const { sha, size, mime } of receipts) {
    assert(isDigest(sha));
    const path = 'lake/original/' + sha;
    const bytes = await readFile(join(dir, path));
    assert.equal(hash(bytes), sha, 'Original checksum mismatch');
    assert.equal(bytes.length, size);
    node('Artifact', { artifact_id: sha, path, mime_type: mime, byte_length: size });
  }
  const byId = new Map(notes.map(n => [key(n.sourceId, n.id), n]));
  const observations = Array.from(byId, ([id, n]) => ({
    id, sourceId: n.sourceId, nativeId: n.id, title: n.title, text: n.text, url: n.url, fetchedAt: checkedAt,
    subjectId: n.species ? 'taxon:' + n.species : n.kind === 'snow' ? 'mountain:' + n.place : 'field:' + id,
  }));
  const { batchId } = await stage({ checks, observations }, dir);
  // Silver includes older batches. Project only this check, even when an
  // older provider returned sightings which are now private or retracted.
  for (const o of await batchObservations(dir, batchId)) {
    const n = byId.get(o.id);
    assert(n && nodes.has(n.artifact));
    node('Observation', { observation_id: o.id, source_id: o.sourceId, title: o.title, evidence: o.text,
      url: o.url, fetched_at: o.fetchedAt });
    edge('CapturedBy', o.id, node('Capture', { capture_id: 'capture:' + o.id, record_hash: o.recordHash,
      batch_id: o.batchId, published_at: '', media_errors: 0 }));
    edge('RawRecord', o.id, n.artifact);
    edge('Observes', o.id, node('Subject', { subject_id: o.subjectId, title: n.species || n.title }));
    const id = node('FieldNote', { note_id: 'note:' + o.id, kind: n.kind, day: n.date,
      starts_at: n.startsAt || '', origin: n.archival ? 'archive' : 'direct' });
    edge('Cites', id, o.id);
    edge('AtPlace', id, node('FieldPlace', { place_id: 'place:' + n.place, name: n.place }));
    if (n.kind === 'snow') edge('Conditions', id, node('SnowReport', { report_id: 'snow:' + o.id,
      trails_open: n.trailsOpen, trails_total: n.trailsTotal, lifts_open: n.liftsOpen, lifts_total: n.liftsTotal }));
  }

  const schema = (await readFile(file('../ontology/dispatch.pg'), 'utf8')) + '\n' + await readFile(file('field.pg'), 'utf8');
  const data = [...nodes.values(), ...edges].map(row => JSON.stringify(row)).join('\n') + '\n';
  const snapshots = join(dir, 'snapshots');
  await mkdir(snapshots, { recursive: true, mode: 0o700 });
  const folder = await mkdtemp(join(snapshots, 'field-'));
  const graph = localGraph(folder);
  const query = file('field.gq');
  await writeFile(join(folder, 'schema.pg'), schema);
  await writeFile(join(folder, 'data.jsonl'), data);
  await graph.run('lint', '--schema', 'schema.pg', '--query', query);
  await graph.run('init', graph.target, '--schema', 'schema.pg');
  await graph.command('--as', 'act-publisher', 'load', '--branch', 'main', '--mode', 'append', '--data', 'data.jsonl');
  const read = async name => JSON.parse(await graph.command('query', name, '--branch', 'main',
    '--query', query, '--format', 'json')).rows;
  const [rows, reports] = await Promise.all(['notes', 'snow'].map(read));
  assert.equal(rows.length, notes.length);
  assert.equal(new Set(rows.map(row => row.id)).size, notes.length);
  assert.equal(reports.length, notes.filter(n => n.kind === 'snow').length);
  for (const row of rows) {
    const n = byId.get(row.id.slice(5));
    assert(row.artifact === n.artifact && row.batch === batchId && row.url === n.url &&
      row.day === n.date && row.source === n.sourceId && row.title === n.title && row.evidence === n.text);
    if (row.kind === 'snow') {
      const counts = reports.find(r => r.id === row.id);
      assert.deepEqual(counts, { id: row.id, trails_open: n.trailsOpen, trails_total: n.trailsTotal,
        lifts_open: n.liftsOpen, lifts_total: n.liftsTotal });
      Object.assign(row, counts);
    }
  }
  const summary = { runId, checkedAt, batchId, snapshot: folder.slice(snapshots.length + 1),
    records: rows.length, originals: receipts.length, nodes: nodes.size, edges: edges.length };
  const result = { summary, checks, notes: rows.sort((a, b) => b.day.localeCompare(a.day) || a.title.localeCompare(b.title)) };
  // The reader switches only after all graph queries and checks succeed.
  const tmp = join(folder, 'verified.tmp');
  await writeFile(tmp, JSON.stringify(result), { mode: 0o600 });
  await rename(tmp, join(dir, 'verified.json'));
  return result;
}
