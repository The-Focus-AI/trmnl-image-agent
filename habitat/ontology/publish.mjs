import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { delimiter, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual, promisify } from 'node:util';
import { addCaptures } from './instagram.mjs';

const execute = promisify(execFile);
const schema = join(import.meta.dirname, 'dispatch.pg');
const previousSchema = join(import.meta.dirname, 'fixtures/dispatch-v1.pg');
const queries = join(import.meta.dirname, 'dispatch.gq');
const instagram = join(import.meta.dirname, 'instagram.gq');
const reset = join(import.meta.dirname, 'reset.gq');
const digest = (value) => createHash('sha256').update(value).digest('hex');

function binary() {
  if (process.env.OMNIGRAPH_BIN) return process.env.OMNIGRAPH_BIN;
  if (process.env.PATH?.split(delimiter).some((dir) => existsSync(join(dir, 'omnigraph')))) return 'omnigraph';
  if (existsSync('/nix/store')) {
    const pkg = readdirSync('/nix/store').find((name) => name.endsWith('-omnigraph-0.17.1'));
    if (pkg) return join('/nix/store', pkg, 'bin/omnigraph');
  }
  throw new Error('Install Omnigraph 0.17.1 or set OMNIGRAPH_BIN.');
}

// Explicit local target, isolated CLI configuration and no inherited credentials.
export function localGraph(dataDir) {
  const dir = resolve(dataDir);
  const graph = join(dir, 'graph');
  const target = pathToFileURL(graph).href;
  const executable = binary();
  async function run(...args) {
    const result = await execute(executable, args, {
      cwd: dir, env: { HOME: dir, PATH: process.env.PATH }, maxBuffer: 64 * 1024 * 1024,
    });
    return result.stdout;
  }
  const command = (...args) => run('--target', target, ...args);
  async function readings(branch) {
    const json = await command('query', 'readings', '--branch', branch, '--query', queries, '--format', 'json');
    const { rows, graph_commit_id: commitId } = JSON.parse(json);
    return { commitId, rows: rows.map(({ anchor, timestamp, slot, subject_id, copy_json }) => ({
      anchor, timestamp, slot, subjectId: subject_id, copy: JSON.parse(copy_json),
    })) };
  }
  return { dir, graph, target, run, command, readings };
}

export async function readPlacements(dataDir) {
  return (await localGraph(dataDir).readings('main')).rows;
}

// Pin all related queries to the same commit even during publication.
async function postRows(command, commitId) {
  const query = async name => JSON.parse(await command('query', 'instagram_' + name,
    '--snapshot', commitId, '--query', instagram, '--format', 'json')).rows;
  const [posts, originals, media, subjects] = await Promise.all(
    ['posts', 'originals', 'media', 'subjects'].map(query));
  return { posts, originals, media, subjects };
}

export async function readInstagram(dataDir) {
  const marker = join(dataDir, 'graph/.dispatch-schema');
  const empty = { posts: [], originals: [], media: [], subjects: [] };
  if (!existsSync(marker)) return empty;
  const version = await readFile(marker, 'utf8');
  if (version === digest(await readFile(previousSchema))) return empty;
  assert.equal(version, digest(await readFile(schema)), 'Unknown Dispatch schema');
  const { command, readings } = localGraph(dataDir);
  return postRows(command, (await readings('main')).commitId);
}

async function snapshot({ subjects, placements, observations, events }, dir) {
  const nodes = [], edges = [];
  const node = (type, data) => nodes.push({ type, data });
  const link = (edge, from, to) => edges.push({ edge, from, to, data: {} });
  const editions = new Set(), revisions = new Set(), expected = new Map();
  const approved = events.filter((e) => e.status === 'approved');
  for (const { id, title } of subjects) node('Subject', { subject_id: id, title });
  for (const { id, sourceId, url, title, text, fetchedAt, subjectId } of observations) {
    node('Observation', {
      observation_id: id, source_id: sourceId, url, title, evidence: text, fetched_at: fetchedAt,
    });
    if (subjectId) link('Observes', id, subjectId);
  }
  const captures = await addCaptures(observations, dir, node, link);
  for (const { id, date, time, title, location, url, subjectId } of approved) {
    node('CalendarEvent', { event_id: id, date_label: date, time_label: time, title, location, url: url ?? '' });
    if (subjectId) link('Schedules', id, subjectId);
  }
  for (const { anchor, timestamp, slot, subjectId, copy: { headline, deck, paragraphs, source } } of placements) {
    assert(anchor && !expected.has(anchor), 'Missing or duplicate placement anchor');
    assert(subjectId && Number.isFinite(Date.parse(timestamp)) && Number.isSafeInteger(slot), 'Invalid placement');
    const copy = { headline, deck, paragraphs };
    if (source) copy.source = { label: source.label, url: source.url };
    expected.set(anchor, { anchor, timestamp, slot, subjectId, copy });
    const revision = digest(JSON.stringify([subjectId, copy]));
    if (!editions.has(timestamp)) node('Edition', { edition_time: timestamp });
    if (!revisions.has(revision)) {
      node('StoryRevision', { revision_id: revision, headline, copy_json: JSON.stringify(copy) });
      link('Covers', revision, subjectId);
    }
    editions.add(timestamp);
    revisions.add(revision);
    node('Placement', { anchor, slot });
    link('InEdition', anchor, timestamp);
    link('Prints', anchor, revision);
  }
  const stats = {
    ...captures,
    editions: editions.size, revisions: revisions.size, placements: placements.length,
    subjects: subjects.length, observations: observations.length, events: approved.length,
    nodes: nodes.length, edges: edges.length,
  };
  return { records: [...nodes, ...edges], expected, stats };
}

// Export includes engine-generated IDs and may reorder properties or rows.
function canonical(records) {
  return records.map(({ type, edge, from, to, data }) =>
    JSON.stringify([type, edge, from, to, Object.entries(data).sort()])).sort();
}

export async function publish(input, dataDir) {
  const { dir, graph, target, run, command, readings } = localGraph(dataDir);
  const { records, expected, stats } = await snapshot(input, dir);
  const lock = join(dir, '.graph-publish');
  const payload = join(lock, 'snapshot.jsonl');
  const branch = 'candidate/' + randomUUID();
  const publisher = (...args) => command('--as', 'act-publisher', ...args);
  const desired = canonical(records);
  const exportedRecords = async (name) => {
    const exported = await command('export', '--branch', name);
    const actual = exported.trim().split('\n').filter(Boolean).map((line) => JSON.parse(line));
    return canonical(actual);
  };
  const matches = async (name) => isDeepStrictEqual(await exportedRecords(name), desired);
  function preserve(previous) {
    for (const row of previous) {
      const next = expected.get(row.anchor);
      assert(next && next.timestamp === row.timestamp && next.slot === row.slot
        && isDeepStrictEqual(next.copy, row.copy), 'Cannot remove or rewrite QR placement ' + row.anchor);
    }
  }
  async function verify(name) {
    const { rows, commitId } = await readings(name);
    assert(rows.length === expected.size && rows.every((row) => isDeepStrictEqual(expected.get(row.anchor), row)),
      'Graph placement verification failed on ' + name);
    const { posts, media, originals, subjects } = await postRows(command, commitId);
    assert(posts.length === stats.instagramObservations && media.length === stats.mediaOccurrences &&
      originals.length === input.observations.filter(o => o.rawArtifactId).length &&
      subjects.length === input.observations.filter(o => o.nativeId && o.subjectId).length,
    'Graph Instagram verification failed on ' + name);
    return { commitId, verifiedPlacements: rows.length };
  }

  await mkdir(dir, { recursive: true, mode: 0o700 });
  await mkdir(lock, { mode: 0o700 }); // one complete snapshot at a time
  let created = false;
  try {
    await run('lint', '--schema', schema, '--query', queries);
    await run('lint', '--schema', schema, '--query', instagram);
    const marker = join(graph, '.dispatch-schema');
    const fingerprint = digest(await readFile(schema));
    if (!existsSync(graph)) {
      await mkdir(graph, { mode: 0o700 });
      await run('init', target, '--schema', schema);
      await writeFile(marker, fingerprint, { flag: 'wx', mode: 0o600 });
    }
    const version = await readFile(marker, 'utf8');
    if (version !== fingerprint) {
      assert.equal(version, digest(await readFile(previousSchema)), 'Unknown Dispatch schema');
      // Keep every old commit. A blank plan also allows a retry after an
      // interruption between schema application and the atomic marker update.
      preserve((await readings('main')).rows);
      const original = await exportedRecords('main');
      const plan = JSON.parse(await command('schema', 'plan', '--schema', schema, '--json'));
      assert(plan.supported && plan.steps.every(step => step.kind === 'add_type'), 'Unsafe schema migration');
      if (plan.steps.length) await command('--as', 'act-release', 'schema', 'apply', '--schema', schema);
      assert(isDeepStrictEqual(original, await exportedRecords('main')), 'Migration changed existing graph data');
      const next = join(lock, 'fingerprint');
      await writeFile(next, fingerprint, { mode: 0o600 });
      await rename(next, marker);
    }
    const changed = !await matches('main');
    if (changed) {
      preserve((await readings('main')).rows);
      await publisher('branch', 'create', branch, '--from', 'main');
      created = true;
      await publisher('mutate', '--branch', branch, '--query', reset);
      if (records.length) {
        await writeFile(payload, records.map((r) => JSON.stringify(r)).join('\n') + '\n', { mode: 0o600 });
        await publisher('load', '--branch', branch, '--mode', 'append', '--data', payload);
      }
      assert(await matches(branch), 'Incomplete candidate snapshot');
      await verify(branch);
      await command('--as', 'act-release', 'branch', 'merge', branch, '--into', 'main', '--delete-branch');
      created = false;
      assert(await matches('main'), 'Published graph differs from verified snapshot');
    }
    return { ...stats, ...await verify('main'), branch: 'main', changed };
  } finally {
    if (created) await publisher('branch', 'delete', branch).catch(() => {});
    await rm(lock, { recursive: true, force: true });
  }
}
