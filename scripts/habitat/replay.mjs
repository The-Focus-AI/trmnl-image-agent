import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { sanitizeLedgerText } from '../../src/design/ledger-tokens.ts';
import { escapeHtml } from '../../src/render/svg.ts';
import { renderWhatsOnHtml } from '../../src/render/whats-on.ts';
import { sourceLink, storyAnchor } from '../../src/stories.ts';

const { values } = parseArgs({ options: {
  runtime: { type: 'string', default: '../habitats-agent' },
  omnigraph: { type: 'string' },
  history: { type: 'string' },
} });
const runtime = (file) => import(pathToFileURL(resolve(values.runtime, 'src', file)).href);
const { loadHabitatManifest } = await runtime('manifest.ts');
const { loadHabitatPlugin } = await runtime('plugin.ts');

// A small offline example for checkouts without any local Dispatch history.
function sample() {
  const item = (headline, url) => ({ headline, deck: '', paragraphs: [], source: { label: 'Sample', url } });
  const town = 'https://www.cornwallct.gov/Calendar.aspx?EID=482';
  const issue = 'https://example.org/issue.pdf';
  return [
    { timestamp: '2026-12-20T11:00:00Z', stories: [
      item('Parade tonight', town), item('Board meeting', issue), item('Library hours', issue),
    ] },
    { timestamp: '2026-12-20T12:00:00Z', stories: [item('Parade at six', town)] },
    { timestamp: '2026-12-20T13:00:00Z', stories: [item('Parade at six', town)] },
  ];
}

const history = values.history ? JSON.parse(await readFile(values.history, 'utf8')).history : sample();
// Project only the fields the reader uses. Never copy fullView or provider traces.
const placements = history.flatMap(({ timestamp, stories }) => (stories ?? []).map((story, slot) => {
  assert(Number.isFinite(Date.parse(timestamp)));
  const { headline, deck, paragraphs, source } = story;
  assert(typeof headline === 'string' && typeof deck === 'string'
    && Array.isArray(paragraphs) && paragraphs.every((p) => typeof p === 'string'));
  const copy = { headline, deck, paragraphs };
  if (source) {
    assert(typeof source.url === 'string' && typeof source.label === 'string');
    const link = sourceLink(source.label, source.url);
    assert(link, 'Unexpected source URL');
    copy.source = link;
  }
  return { anchor: storyAnchor(timestamp, slot), timestamp, slot, copy };
}));
assert(placements.length, 'No history entries with published stories');

const dir = await mkdtemp(join(tmpdir(), 'dispatch-habitat-'));
try {
  const manifest = await loadHabitatManifest(import.meta.dirname);
  const plugin = await loadHabitatPlugin(manifest.rootDir, manifest.pluginPaths[0], dir);
  const { state } = await plugin.setup({
    manifest, workspaceDir: manifest.rootDir, dataDir: dir, workDir: dir,
    options: { omnigraph: values.omnigraph && resolve(values.omnigraph) },
  });
  const { first, retried, main } = state.replay(placements);
  assert.deepEqual(main, [], 'Replay escaped the candidate branch');
  assert.deepEqual(retried, first, 'Retry changed the readings');
  assert.equal(first.length, placements.length);
  const editions = Map.groupBy(first, (row) => row.edition_time);
  const readings = [...editions].map(([generatedAt, rows]) => ({
    generatedAt,
    stories: rows.toSorted((a, b) => a.slot - b.slot).map((row) => JSON.parse(row.copy_json)),
  }));
  const page = renderWhatsOnHtml({
    readings, fullView: null, events: [],
    generatedAt: readings[0].generatedAt, nowIso: readings[0].generatedAt,
  });
  const byAnchor = new Map(first.map((row) => [row.anchor, row]));
  for (const { anchor, timestamp, slot, copy } of placements) {
    const row = byAnchor.get(anchor);
    assert(row, 'Missing fragment ' + anchor);
    assert.equal(row.edition_time, timestamp);
    assert.equal(row.slot, slot);
    assert.deepEqual(JSON.parse(row.copy_json), copy);
    const parts = page.split('<article id="' + anchor + '" class="reader">');
    assert.equal(parts.length, 2, 'Expected exactly one reader for ' + anchor);
    assert(parts[1].trimStart().startsWith('<h1>' + escapeHtml(sanitizeLedgerText(copy.headline)) + '</h1>'),
      'Wrong headline for ' + anchor);
  }
  const groups = Map.groupBy(first, (row) => row.subject_id);
  const repeated = [...groups].filter(([, rows]) => rows.length > 1);
  if (!values.history) {
    assert.equal(groups.size, 3);
    assert.equal(groups.get('cornwallct.gov:event:482').length, 3);
    assert.equal(new Set(first.map((row) => row.revision_id)).size, 4);
  }
  console.log({
    editions: editions.size,
    verifiedFragments: byAnchor.size, repeatedSubjects: repeated.length,
    unresolved: first.filter((row) => row.subject_id.startsWith('unresolved:')).length,
    retryUnchanged: true, mainReadings: main.length,
  });
  for (const [subject, rows] of repeated) {
    console.log(subject, rows.map(({ anchor, headline }) => ({ anchor, headline })));
  }
} finally {
  await rm(dir, { recursive: true, force: true });
}
