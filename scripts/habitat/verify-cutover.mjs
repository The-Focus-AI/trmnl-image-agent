// Capture the old public reader before promoting a release. Fragments never
// reach the server, so verify every destination in the same HTML document.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { renderSVG } from 'uqr';

const production = 'https://trmnl-image-agent.vercel.app';
const baseline = resolve('logs/habitat/cutover-before.json');
const [mode, origin = production, option] = process.argv.slice(2);
assert(['capture', 'verify'].includes(mode) && (option === undefined || mode === 'verify' && option === '--baseline-only'),
  'Use capture [origin] or verify [origin] [--baseline-only]');
const url = new URL(origin);
assert(url.origin === origin && (url.protocol === 'https:' || url.hostname === '127.0.0.1'), 'Expected a public origin');

async function request(path) {
  if (!/^https:\/\/trmnl-image-agent-[a-z0-9]+-thefocusai\.vercel\.app$/.test(origin)) {
    return fetch(origin + path, { redirect: 'manual', signal: AbortSignal.timeout(20_000) });
  }
  // CLI handles authentication to unpromoted builds. Never save cookies or
  // access credentials in a baseline or send them to a redirect target.
  const { stdout } = await promisify(execFile)('vercel', ['curl', path, '--deployment', origin, '--',
    '-sS', '--max-time', '20', '--include'], { maxBuffer: 16 * 1024 * 1024, timeout: 45_000 });
  const header = stdout.match(/^HTTP\/[\d.]+ (\d+)[^\n]*\n([\s\S]*?)\r?\n\r?\n/);
  assert(header, 'Missing HTTP headers on ' + path);
  const headers = new Headers();
  for (const line of header[2].split(/\r?\n/)) {
    const [name, ...values] = line.split(':');
    if (/^(x-dispatch-.+|content-type|cache-control|date)$/i.test(name)) headers.set(name, values.join(':').trim());
  }
  return new Response(stdout.slice(header[0].length), { status: Number(header[1]), headers });
}

async function get(path, type = 'text/html') {
  const res = await request(path);
  assert.equal(res.status, 200, path + ' returned ' + res.status);
  assert(res.headers.get('content-type')?.startsWith(type), 'Wrong content type on ' + path);
  return res;
}

// The public renderer escapes text and attributes with escapeHtml.
const entities = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" };
const decode = text => text.replace(/&(amp|lt|gt|quot|#39);/g, (_, entity) => entities[entity]);
const anchor = (timestamp, i = 0) => 's' + Date.parse(timestamp).toString(36) + (i ? '-' + i : '');

function extract(html) {
  const byDate = new Map();
  const ids = new Set();
  for (const [, id] of html.matchAll(/\sid="((?:s[a-z0-9]+(?:-\d+)?)|calendar|weather|almanac)"/g)) {
    assert(!ids.has(id), 'Duplicate DOM destination #' + id);
    ids.add(id);
  }
  for (const id of ['calendar', 'weather', 'almanac']) assert(ids.has(id), 'Missing #' + id);
  assert(/\.reader:target,[^{]+\{\s*display: block/.test(html), 'Article fragments do not reveal the reader');
  const articles = /<article id="([^"]+)" class="reader">([\s\S]*?)<\/article>/g;
  for (const [, id, body] of html.matchAll(articles)) {
    const date = body.match(/<time class="reader-date" datetime="([^"]+)"/)?.[1];
    assert(date && Number.isFinite(Date.parse(date)), 'Missing edition date for #' + id);
    if (!byDate.has(date)) byDate.set(date, []);
    const stories = byDate.get(date);
    assert.equal(id, anchor(date, stories.length), 'Wrong QR order at #' + id);
    const headline = body.match(/<h1>([^<]+)<\/h1>/)?.[1];
    const deck = body.match(/<p class="ledger-deck">([^<]*)<\/p>/)?.[1];
    const source = body.match(/<p class="reader-source"><a href="(https:\/\/[^"]+)"[^>]*><span>Read original [\s\S]*?<\/span> <span>([^<]+)<\/span><\/a><\/p>/);
    assert(headline && deck !== undefined && source, 'Incomplete reader copy or source at #' + id);
    stories.push({
      headline: decode(headline), deck: decode(deck),
      paragraphs: [...body.matchAll(/<p>([^<]*)<\/p>/g)].map(([, p]) => decode(p)),
      source: { url: decode(source[1]), label: decode(source[2]) },
    });
  }
  assert(byDate.size, 'Reader archive is empty');
  assert.equal(html.match(/class="reader"/g)?.length, [...byDate.values()].flat().length, 'Some articles could not be parsed');
  return [...byDate].map(([timestamp, stories]) => ({ timestamp, stories }))
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

function index(history) {
  const copies = new Map();
  for (const { timestamp, stories } of history) {
    stories.forEach((story, i) => copies.set(anchor(timestamp, i), story));
  }
  return copies;
}

const reader = await get('/whats-on');
const html = await reader.text();
const history = extract(html);
const current = index(history);
if (mode === 'capture') {
  await mkdir(dirname(baseline), { recursive: true });
  const tmp = baseline + '.' + process.pid;
  await writeFile(tmp, JSON.stringify({ history }), { flag: 'wx', mode: 0o600 });
  await rename(tmp, baseline);
  console.log({ baseline, origin, editions: history.length, articles: current.size });
} else {
  const original = index(JSON.parse(await readFile(baseline, 'utf8')).history);
  assert(original.size, 'Empty cutover baseline');
  const missing = [...original.keys()].filter(id => !current.has(id));
  assert(!missing.length, 'Missing articles: ' + missing.join(', '));
  for (const [id, copy] of original) assert.deepEqual(current.get(id), copy, 'Changed copy or source for #' + id);
  for (const [, id] of html.matchAll(/href="#(s[a-z0-9]+(?:-\d+)?)"/g)) {
    assert(current.has(id), 'Unresolved story link #' + id);
  }
  console.log({ origin, preserved: original.size, articles: current.size, editions: history.length,
    calendar: true, weather: true, almanac: true });
  if (option !== '--baseline-only') await verifySurfaces();
}

async function verifySurfaces() {
  const generated = reader.headers.get('x-dispatch-generated');
  assert(generated && Number.isFinite(Date.parse(generated)), 'Missing reader edition');
  const lead = anchor(generated);
  assert(current.has(lead) && html.includes('read-more" href="#' + lead + '"'), 'Reader lead differs from edition');
  assert(reader.headers.get('cache-control')?.includes('no-store'), 'Reader caching can strand new QR targets');
  function check(res, path) {
    assert.equal(res.headers.get('x-dispatch-source'), 'habitat', 'Expected Habitat on ' + path);
    assert.equal(res.headers.get('x-dispatch-generated'), generated, 'Edition changed during check of ' + path);
  }
  check(reader, '/whats-on');

  async function json(path) {
    const res = await get(path, 'application/json');
    check(res, path);
    const data = await res.text();
    assert(!/"(?:parallel|rawOutput|rawAnswers|snippetsSentToSynthesis|datasetId|artifactId|rawArtifactId|observations|checks|report|storage|apiKey|token)"\s*:/i.test(data),
      'Unexpected internal fields in ' + path);
    return JSON.parse(data);
  }
  const [state, page, root] = await Promise.all([json('/api/state'), json('/whats-on?format=json'), get('/')]);
  assert.equal(state.generatedAt, generated);
  assert.equal(page.fullView?.edition?.generatedAt ?? page.edition?.generatedAt, generated);
  assert(Array.isArray(page.events) && page.events.every(ev => !ev.status || ev.status === 'approved'));
  check(root, '/');
  const home = await root.text();
  assert(home.includes('Cornwall Market') && home.includes('class="headline" href="/whats-on#' + lead + '"'));
  for (const path of ['/whats-on#calendar', '/whats-on#weather', '/dispatch?frame=1']) {
    assert(home.includes('href="' + path + '"'), 'Missing homepage link to ' + path);
  }
  const [calendar, feed, preview] = await Promise.all([
    json('/api/calendar'), get('/api/calendar?format=ics', 'text/calendar'), get('/dispatch?frame=1'),
  ]);
  check(feed, '/api/calendar?format=ics');
  check(preview, '/dispatch?frame=1');
  assert((await preview.text()).includes('class="preview-toolbar"'), 'Missing preview controls');
  assert.deepEqual(calendar.events, page.events, 'Calendar and reader listings differ');
  const ics = await feed.text();
  assert(ics.startsWith('BEGIN:VCALENDAR') && ics.trimEnd().endsWith('END:VCALENDAR'));
  assert.equal([...ics.matchAll(/^BEGIN:VEVENT\r?$/gm)].length,
    page.events.filter(event => /^\d{4}-\d\d-\d\d$/.test(event.date)).length, 'Calendar subscription count differs');

  const targets = { dispatch: 'weather', broadsheet: lead, handbill: 'calendar', almanac: 'calendar', poster: lead };
  async function display(archetype = state.archetype, path = '/dispatch') {
    const res = await get(path);
    check(res, path);
    assert.equal(res.headers.get('x-dispatch-archetype'), archetype);
    const body = await res.text();
    assert(body.includes('content="width=800,') && /width:\s*800px;\s*height:\s*480px;/.test(body));
    assert(body.includes('data-archetype="' + archetype + '"') && !body.includes('class="preview-toolbar"'));
    for (const [, id] of body.matchAll(/href="\/whats-on#([^"]+)"/g)) {
      assert(['weather', 'almanac', 'calendar'].includes(id) || current.has(id), 'Missing link #' + id);
    }
    const link = '/whats-on#' + targets[archetype];
    const svg = renderSVG(production + link, { ecc: 'M', border: 4, pixelSize: 3, blackColor: '#000', whiteColor: '#fff' });
    assert(body.includes('class="scan-link" href="' + link + '"') && body.includes(svg), 'Incorrect QR on ' + path);
    const slot = res.headers.get('x-dispatch-slot');
    const now = Date.parse(res.headers.get('date')) || Date.now();
    assert.equal(Date.parse(slot), Math.floor(now / 900_000) * 900_000, 'Unexpected rotation slot on ' + path);
    return { slot, body };
  }

  // Both devices use the same Screenshot setting. Compare two separate requests.
  const market = await display();
  const cafe = await display();
  assert.equal(market.slot, cafe.slot, 'Different rotation slots');
  assert(market.body === cafe.body, 'Different raw posters within a slot');
  for (const archetype of Object.keys(targets)) await display(archetype, '/dispatch?archetype=' + archetype);
  console.log({ generated, lead, slot: market.slot, poster: state.archetype,
    identicalDisplayResponses: true, checkedPosters: Object.keys(targets), homepage: true, readerJson: true,
    calendarEvents: page.events.length, subscription: true, preview: true });
}
