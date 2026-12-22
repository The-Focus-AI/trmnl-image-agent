import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// A town calendar record identifies a subject. A whole PDF or a home page
// does not. Keep unknown subjects separate until an editor can link them.
function subjectFor(anchor, source) {
  if (source) {
    const url = new URL(source.url);
    const ids = url.searchParams.getAll('EID');
    if (url.origin === 'https://www.cornwallct.gov' && url.pathname === '/Calendar.aspx'
        && ids.length === 1 && /^\d+$/.test(ids[0])) {
      return 'cornwallct.gov:event:' + ids[0];
    }
  }
  return 'unresolved:' + anchor;
}

function buildRecords(placements) {
  const records = [];
  const anchors = new Set();
  const revisions = new Set();
  const subjects = new Set();
  for (const { anchor, timestamp, slot, copy } of placements) {
    if (anchors.has(anchor)) throw new Error('Duplicate QR fragment ' + anchor);
    anchors.add(anchor);
    const subject = subjectFor(anchor, copy.source);
    const json = JSON.stringify(copy);
    const revision = createHash('sha256').update(JSON.stringify([subject, json])).digest('hex');
    if (!subjects.has(subject)) {
      records.push({ type: 'Subject', data: { subject_id: subject } });
      subjects.add(subject);
    }
    if (!revisions.has(revision)) {
      records.push({ type: 'StoryRevision', data: {
        revision_id: revision, headline: copy.headline, copy_json: json,
      } });
      records.push({ edge: 'Covers', from: revision, to: subject, data: {} });
      revisions.add(revision);
    }
    records.push({ type: 'Placement', data: { anchor, edition_time: timestamp, slot } });
    records.push({ edge: 'Prints', from: anchor, to: revision, data: {} });
  }
  return records.map((record) => JSON.stringify(record)).join('\n') + '\n';
}

// Only the local driver invokes this plugin. No model, HTTP endpoints or jobs.
export default function setup({ workspaceDir, dataDir, options }) {
  function replay(placements) {
    const payload = buildRecords(placements);
    const dir = mkdtempSync(join(dataDir, 'replay-'));
    const target = pathToFileURL(join(dir, 'graph')).href;
    const schema = join(workspaceDir, 'dispatch.pg');
    const query = join(workspaceDir, 'dispatch.gq');
    const data = join(dir, 'records.jsonl');
    writeFileSync(data, payload, { mode: 0o600 });
    const run = (...args) => execFileSync(options?.omnigraph ?? 'omnigraph', args, {
      encoding: 'utf8', stdio: 'pipe', cwd: dir, env: { PATH: process.env.PATH, HOME: dir },
    });
    run('lint', '--schema', schema, '--query', query);
    run('init', target, '--schema', schema);
    const branch = 'candidate/replay';
    function read(name) {
      const result = run('--target', target, 'query', 'readings', '--branch', name,
        '--query', query, '--format', 'json');
      return JSON.parse(result).rows;
    }
    function load() {
      run('--target', target, 'load', '--branch', branch, '--from', 'main',
        '--mode', 'merge', '--data', data);
      return read(branch);
    }
    return { first: load(), retried: load(), main: read('main') };
  }
  return { state: { replay } };
}
