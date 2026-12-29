import 'dotenv/config';
import assert from 'node:assert/strict';

const port = Number(process.env.HABITAT_PORT ?? 7461);
const origin = 'http://127.0.0.1:' + port;
async function get(path) {
  const res = await fetch(origin + path, { redirect: 'error', signal: AbortSignal.timeout(10_000) });
  assert(res.ok, path + ' returned ' + res.status);
  return res;
}

await get('/readyz');
const home = await (await get('/')).text();
assert(home.includes('Cornwall Market'));
assert(!home.includes('<iframe'));
assert.equal(await (await get('/?utm_source=market')).text(), home);
assert.equal((await fetch(origin + '/market/index.mjs')).status, 404);
for (const route of ['/catering', '/menus', '/contact', '/cornwall-music-bowl', '/store', '/cart',
  '/whats-on', '/whats-on#calendar', '/whats-on#weather', '/dispatch?frame=1']) {
  assert(home.includes('href="' + route + '"'), 'Missing market link to ' + route);
}
const sitemap = await (await get('/sitemap.xml')).text();
for (const route of ['/menus', '/menus-1', '/breakfast', '/pastries', '/pastries-1', '/lunch', '/contact', '/cornwall-music-bowl']) {
  assert(sitemap.includes('<loc>https://cornwallmarket.com' + route + '</loc>'), 'Missing Market page ' + route);
  const body = await (await get(route)).text();
  assert(body.includes('<main class="market-page">') && !/squarespace/i.test(body), 'Expected native page for ' + route);
}
for (const route of ['/store', '/cart', '/store/p/cornwall-music-bowl-fan-club', '/store/p/eu1e5jpwyk9u48w5lz8cc7megoqhbt']) {
  const query = '?utm_source=market%20flyer&ref=qr';
  const response = await fetch(origin + route + '/' + query, { redirect: 'manual', signal: AbortSignal.timeout(10_000) });
  assert.equal(response.status, 307, 'Expected a store redirect on ' + route);
  assert.equal(response.headers.get('location'), 'https://cuboid-algae-fadn.squarespace.com' + route + query);
  await response.body?.cancel();
}
const catering = await (await get('/catering')).text();
assert(catering.includes('href="/market/catering-order-form.pdf"'));
assert((await get('/market/catering-order-form.pdf')).headers.get('content-type')?.startsWith('application/pdf'));
for (const [asset, type] of [['logo.png','image/png'], ['map-preview.jpg','image/jpeg'], ['market.css','text/css']]) {
  const path = '/market/' + asset;
  assert(home.includes('="' + path + '"'));
  const response = await get(path);
  assert(response.headers.get('content-type').startsWith(type));
  assert((await response.arrayBuffer()).byteLength > 0);
}
const shell = await get('/shell/');
assert(shell.headers.get('content-type').includes('text/html'));
const { cards } = await (await get('/api/shell-home')).json();
assert.equal(cards[0].href, '/api/market-editor');
assert.equal(cards[1].title, 'View website');
assert.equal(cards[1].href, '/', 'Local shell must link to the local Market homepage');
const editor = await (await get('/api/market-editor')).text();
assert(editor.includes('Edit website') && editor.includes('Preview change'));
assert(editor.includes('href="/" target="_blank" rel="noopener noreferrer">View website'));
const { authProxy, capabilities } = await (await get('/api/introspect')).json();
assert(capabilities.plugins.includes('dispatch'));
const status = await (await get('/api/dispatch/status')).json();
assert(status.report, 'Run a local refresh or replay in /newsroom first');
assert(!status.busy && status.phase === 'ready', 'Check the running job in /newsroom');
const { graph, groups } = status.report;
const reader = await (await get('/whats-on')).text();
assert(reader.includes('href="/">Cornwall Market</a>'));
assert(reader.includes('href="/dispatch?frame=1"'));
assert(reader.includes('id="calendar"') && reader.includes('id="weather"'));
const anchors = groups.flatMap(group => group.items.map(item => item.anchor));
assert(anchors.length && anchors.length === graph.verifiedPlacements);
assert.equal(new Set(anchors).size, anchors.length);
for (const anchor of anchors) {
  const parts = reader.split('<article id="' + anchor + '" class="reader">');
  assert.equal(parts.length, 2, anchor);
  const article = parts[1].split('</article>')[0];
  assert.match(article, /class="reader-source"><a href="https:\/\/[^"]+"[^>]*><span>Read original/, anchor);
}
const current = await (await get('/api/dispatch/edition')).json();
const lead = current.storyAnchors === undefined
  ? 's' + Date.parse(current.generatedAt).toString(36)
  : current.storyAnchors[0] ?? 'calendar';
assert(lead === 'calendar' || anchors.includes(lead));
assert(home.includes('class="headline" href="/whats-on#' + lead + '"'));
const raw = await get('/dispatch');
assert(raw.headers.has('x-dispatch-archetype'));
assert(!(await raw.text()).includes('class="preview-toolbar"'));
assert((await get('/?frame=1')).headers.has('x-dispatch-archetype'));
for (const archetype of ['broadsheet', 'poster', 'almanac', 'dispatch', 'handbill']) {
  const response = await get('/dispatch?frame=1&archetype=' + archetype + '&daypart=' + current.daypart);
  assert.equal(response.headers.get('x-dispatch-archetype'), archetype);
  const poster = await response.text();
  assert(poster.includes('href="/dispatch"') && poster.includes('href="/">Cornwall Market</a>'));
  assert(poster.includes('/whats-on#'));
  if (['broadsheet','poster'].includes(archetype)) {
    assert(poster.includes('/whats-on#' + lead));
  }
}
const admin = await (await get('/admin')).text();
assert(admin.includes('id="tab-review" class="tab-panel active"') && admin.includes('id="tab-newsletter"'));
const queue = await (await get('/api/dispatch/editorial')).json();
assert(Array.isArray(queue.stories) && Array.isArray(queue.photos));
const newsroom = await (await get('/newsroom')).text();
assert(newsroom.includes('Source reports') && newsroom.includes('href="/dispatch?frame=1"'));
assert(newsroom.includes('href="/newsroom/instagram"'));
const gallery = await (await get('/newsroom/instagram')).text();
assert(gallery.includes('Instagram') && gallery.includes('@cornwallmarket'));
const photos = new Set([...gallery.matchAll(/src="(\/api\/dispatch\/photo\/[a-f0-9]{64})"/g)].map(match => match[1]));
for (const photo of photos) {
  const res = await get(photo);
  assert(res.headers.get('content-type').startsWith('image/'));
  assert(res.headers.get('cache-control').includes('private'));
  await res.body.cancel();
}
const rejected = await fetch(origin + '/api/dispatch/refresh', { method: 'POST' });
assert.equal(rejected.status, 403);
console.log({ market: true, shell: true, dispatch: true, posters: 5, articles: anchors.length, photos: photos.size,
  proxy: authProxy.proxyConfigured, grants: ['parallel', 'apify'].filter(name =>
    authProxy.grantedKeys.some(item => item.name === name)) });
