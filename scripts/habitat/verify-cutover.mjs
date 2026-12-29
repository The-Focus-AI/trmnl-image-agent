// Capture the old public reader before promoting a release. Fragments never
// reach the server, so verify every destination in the same HTML document.
import assert from 'node:assert/strict';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { renderSVG } from 'uqr';

// The old host can still be passed to capture. Even a loopback candidate
// must embed the public Market address in every QR code.
const production = 'https://cornwallmarket.com';
const baseline = resolve('logs/habitat/cutover-before.json');
const [mode, origin = production, option] = process.argv.slice(2);
assert(['capture', 'verify'].includes(mode) && (option === undefined || mode === 'verify' && option === '--baseline-only'),
  'Use capture [origin] or verify [origin] [--baseline-only]');
const url = new URL(origin);
assert(url.origin === origin && (url.protocol === 'https:' || url.hostname === '127.0.0.1'), 'Expected a public origin');

async function get(path, type = 'text/html') {
  const res = await fetch(origin + path, { redirect: 'manual', signal: AbortSignal.timeout(20_000) });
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
  // The weather section shares the reader layout. Only stories have QR article IDs.
  const count = [...byDate.values()].flat().length;
  assert.equal(html.match(/<article\b[^>]*\bclass="reader"/g)?.length, count, 'Some articles could not be parsed');
  assert.equal([...ids].filter(id => id.startsWith('s')).length, count, 'Unparsed story destination');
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
  const edition = page.fullView?.edition ?? page.edition;
  assert.equal(edition?.generatedAt, generated);
  assert.deepEqual(state.storyAnchors, edition.storyAnchors, 'Reader and display disagree on reviewed stories');
  const lead = state.storyAnchors === undefined ? anchor(generated) : state.storyAnchors[0] ?? 'calendar';
  if (lead !== 'calendar') {
    assert(current.has(lead), 'Missing destination for the reviewed lead');
    assert.equal(current.get(lead).headline, state.leadStory.headline, 'Lead QR points to a different article');
  } else {
    assert.deepEqual(state.storyAnchors, [], 'Calendar fallback requires an empty selection');
  }
  assert(html.includes('read-more" href="#' + lead + '"'), 'Reader lead differs from edition');
  assert(Array.isArray(page.events) && page.events.every(ev => !ev.status || ev.status === 'approved'));
  check(root, '/');
  const home = await root.text();
  assert(home.includes('Cornwall Market') && home.includes('class="headline" href="/whats-on#' + lead + '"'));
  const checkSignup = body => assert.equal((body.match(/href="\/mailing-list"/g) ?? []).length, 2,
    'Expected signup links in the Market header and footer');
  checkSignup(home);
  const signup = await fetch(origin + '/mailing-list', { redirect: 'manual', signal: AbortSignal.timeout(10_000) });
  const formUrl = 'https://cuboid-algae-fadn.squarespace.com/mailing-list';
  assert.equal(signup.status, 307);
  assert.equal(signup.headers.get('location'), formUrl);
  await signup.body?.cancel();
  for (const path of ['/catering', '/menus', '/pastries', '/lunch', '/contact', '/cornwall-music-bowl',
    '/store', '/cart', '/whats-on#calendar', '/whats-on#weather', '/dispatch?frame=1']) {
    assert(home.includes('href="' + path + '"'), 'Missing homepage link to ' + path);
  }
  const sitemap = await (await get('/sitemap.xml', 'application/xml')).text();
  const marketPages = ['/menus', '/menus-1', '/breakfast', '/pastries', '/pastries-1', '/lunch', '/contact',
    '/cornwall-music-bowl'];
  for (const path of marketPages) {
    assert(sitemap.includes('<loc>' + production + path + '</loc>'), 'Missing sitemap entry for ' + path);
    const body = await (await get(path)).text();
    checkSignup(body);
    assert(body.includes('<main class="market-page">') && body.includes('<h1>'), 'Missing Market content on ' + path);
    assert(!/squarespace/i.test(body), 'Legacy host in ' + path);
  }
  // Inspect redirects only. Never follow a product QR into checkout during a release check.
  const storePaths = ['/store', '/cart', '/store/p/cornwall-music-bowl', '/store/p/cornwall-music-bowl-fan-club',
    '/store/p/cornwall-music-bowl-booster-club-1', '/store/p/eu1e5jpwyk9u48w5lz8cc7megoqhbt'];
  for (const path of storePaths) {
    const query = '?utm_source=market%20flyer&ref=qr';
    const response = await fetch(origin + path + '/' + query, { redirect: 'manual', signal: AbortSignal.timeout(20_000) });
    assert.equal(response.status, 307, 'Expected a store redirect on ' + path);
    assert.equal(response.headers.get('location'), 'https://cuboid-algae-fadn.squarespace.com' + path + query);
    await response.body?.cancel();
  }
  const editor = await fetch(origin + '/api/market-editor', { redirect: 'manual', signal: AbortSignal.timeout(20_000) });
  assert.equal(editor.status, 404, 'The public reader must not expose the editor');
  await editor.body?.cancel();
  const catering = await (await get('/catering')).text();
  assert(!/squarespace/i.test(home + sitemap + catering), 'Legacy host in Market navigation');
  const orderForm = '/market/catering-order-form.pdf';
  assert(catering.includes('href="' + orderForm + '"'), 'Missing printable catering form');
  const pdf = await get(orderForm, 'application/pdf');
  assert.equal(Buffer.from(await pdf.arrayBuffer()).toString('ascii', 0, 5), '%PDF-');
  const [calendar, feed, preview] = await Promise.all([
    json('/api/calendar'), get('/api/calendar?format=ics', 'text/calendar'), get('/dispatch?frame=1'),
  ]);
  check(feed, '/api/calendar?format=ics');
  check(preview, '/dispatch?frame=1');
  const previewHtml = await preview.text();
  assert(previewHtml.includes('class="preview-toolbar"'), 'Missing preview controls');
  const deadline = html => html.match(/const remaining = (\d+) - Date\.now\(\)/)?.[1];
  const banner = deadline(home)
    ? home.match(/<div class="ribbon">([\s\S]*?)<\/div>/)?.[1].replaceAll('<br>', ' ').replace(/\s+/g, ' ').trim()
    : undefined;
  function checkNotice(html) {
    assert.equal(deadline(html), deadline(home), 'Market and display have different banner deadlines');
    assert.equal(html.match(/class="market-notice"[^>]*><strong>.*?<\/strong><span>(.*?)<\/span>/)?.[1],
      banner, 'Display notice differs from the Market banner');
  }
  checkNotice(previewHtml);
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
    checkNotice(body);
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
  // Only load the public page. A successful redirect alone can lead to a 404
  // or to a regular contact page that never records a subscription.
  const form = await fetch(formUrl, { redirect: 'error', signal: AbortSignal.timeout(15_000) });
  assert.equal(form.status, 200, 'Squarespace signup page is unavailable');
  assert.match(await form.text(), /class="[^"]*\b(?:newsletter-form|sqs-block-newsletter)\b/i,
    'Missing Squarespace newsletter block');
  console.log({ generated, lead, slot: market.slot, poster: state.archetype,
    identicalDisplayResponses: true, checkedPosters: Object.keys(targets), qrOrigin: production, homepage: true, readerJson: true,
    marketPages: marketPages.length, mailingList: true, activeBanner: !!banner, storeRedirects: storePaths.length, editorPrivate: true,
    calendarEvents: page.events.length, subscription: true, preview: true });
}
