import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createServer } from './public-server.mjs';

const origin = 'https://cornwall-dispatch.gaia.thefocus.ai';
const generatedAt = '2026-12-22T12:01:00.000Z';
const story = {
  headline: 'Market opens early', deck: 'Doors open at seven.', paragraphs: [],
  source: { label: 'Market', url: 'https://example.org/hours' },
};
const publication = {
  publishedAt: '2026-12-22T12:02:00.000Z',
  fullView: {
    capturedAt: generatedAt, leadArchetype: 'dispatch', readerStories: [story], upcomingChronicleEvents: [],
    parallel: { decisions: { hasSchoolDisruption: false } },
    edition: {
      generatedAt, daypart: 'morning', dateLabel: 'TUE, DEC 22', editionLabel: 'MORNING EDITION',
      almanac: { dateIso: '2026-12-22' }, almanacFeature: {}, seasonalSpotlight: {},
      leadStory: { ...story, kicker: 'AROUND TOWN', body: '' }, dispatches: [], upcomingEvents: [],
      weather: { conditions: 'Clear', currentTempF: 28, periods: [], alerts: [], hourly: [] },
      river: { dischargeCfs: null }, weatherCallout: {}, routingMeta: { decisionProvider: 'parallel' },
    },
  },
  readings: [
    { generatedAt: '2026-12-21T15:04:21.322Z', stories: [{ ...story, headline: 'Earlier story' }] },
    { generatedAt, stories: [story] },
  ],
  events: [{ id: 'event', status: 'approved', date: '2026-12-23', time: '7 PM',
    title: 'Library reading', summary: 'Meet the author', location: 'Library', category: 'arts' }],
};

let dir, file;
beforeEach(async () => {
  const root = resolve('logs/habitat');
  await mkdir(root, { recursive: true });
  dir = await mkdtemp(join(root, 'reader-test-'));
  file = join(dir, 'publication.json');
  vi.stubEnv('CORNWALL_LOCAL_DIR', '');
  vi.stubEnv('CORNWALL_PUBLICATION_FILE', file);
  vi.stubEnv('CORNWALL_HABITAT_ORIGIN', origin);
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('No network in public reader'))));
});

afterEach(async () => {
  vi.useRealTimers();
  const requests = fetch.mock.calls.length;
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await rm(dir, { recursive: true, force: true });
  expect(requests).toBe(0);
});

// Drive the actual HTTP callback without requiring a port in the offline CI sandbox.
function reader() {
  const [handle] = createServer().listeners('request');
  return async (url, method = 'GET') => {
    const result = {};
    await handle({ url, method, headers: {
      host: 'outside.example', 'x-gaia-agent-access': 'admin', 'x-gaia-surface': 'shell',
    } }, {
      writeHead(status, headers) { result.status = status; result.headers = new Headers(headers); },
      end(bytes) { result.body = bytes?.toString() ?? ''; },
    });
    return result;
  };
}

it('requires a dedicated publication file and a distinct HTTPS editor origin', () => {
  for (const invalid of ['', 'http://example.org', origin + '/shell/', 'https://cornwallmarket.com']) {
    vi.stubEnv('CORNWALL_HABITAT_ORIGIN', invalid);
    expect(() => createServer()).toThrow(/HABITAT_ORIGIN/);
  }
  vi.stubEnv('CORNWALL_HABITAT_ORIGIN', origin);
  vi.stubEnv('CORNWALL_PUBLICATION_FILE', 'relative-path');
  expect(() => createServer()).toThrow(/PUBLICATION_FILE/);
});

it('serves a single verified edition including archive, posters, read-only APIs, mockups and assets', async () => {
  vi.useFakeTimers({ toFake: ['Date'] }).setSystemTime(new Date(publication.publishedAt));
  await writeFile(file, JSON.stringify(publication));
  const get = reader();
  for (const path of ['/', '/whats-on', '/api/whats-on?format=json', '/api/calendar?format=ics',
    '/dispatch?archetype=broadsheet&refresh=1', '/api/state', '/api/index?archetype=broadsheet']) {
    const response = await get(path);
    expect(response.status, path).toBe(200);
    expect(response.headers.get('x-dispatch-generated'), path).toBe(generatedAt);
    expect(response.headers.get('cache-control'), path).toContain('no-store');
  }
  expect((await get('/whats-on')).body).toContain('id="smxxeocay" class="reader"');
  expect((await get('/whats-on?format=json')).body).not.toContain('"parallel":');
  expect((await get('/api/calendar?format=ics')).body).toContain('BEGIN:VEVENT');
  expect((await get('/mockups')).status).toBe(200);
  expect((await get('/mockups/the-cornwall-ledger')).body).toContain('Market opens early');
  expect((await get('/mockup-assets/covered-bridge.png')).headers.get('content-type')).toBe('image/png');
  expect((await get('/market/market.css', 'HEAD')).status).toBe(200);
  vi.setSystemTime(new Date('2026-12-25T12:02:00.000Z'));
  expect((await get('/mockups/the-cornwall-ledger')).body).not.toContain('Market opens early');
  expect((await get('/whats-on')).body).toContain('Market opens early');
});

it('serves store information but never regenerates missing publications or discloses error details', async () => {
  const get = reader();
  expect((await get('/')).body).toContain('Cornwall Market');
  for (const path of ['/dispatch?refresh=1', '/whats-on', '/api/calendar', '/api/state', '/mockups']) {
    const response = await get(path);
    expect(response.status, path).toBe(503);
    expect(response.body).not.toContain(dir);
  }
});

it('keeps catering and its printable order pad available independently of the edition', async () => {
  const get = reader();
  const home = (await get('/')).body;
  expect(home.match(/href="\/catering"/g)).toHaveLength(2);
  expect(home).toContain('https://cornwallmarket.toast.site/order/');
  const page = await get('/catering');
  expect(page.status).toBe(200);
  expect((await get('/catering/')).body).toBe(page.body);
  expect(page.body.match(/type="checkbox"/g)).toHaveLength(12);
  expect(page.body).toContain('mailto:info@cornwallmarket.com');
  for (const [file, type] of [
    ['catering.css', 'text/css'], ['catering.js', 'text/javascript'],
    ['catering-stamp.png', 'image/png'], ['catering-order-form.pdf', 'application/pdf'],
  ]) {
    const path = '/market/' + file;
    expect(page.body).toContain('="' + path + '"');
    const asset = await get(path);
    expect(asset.status, path).toBe(200);
    expect(asset.headers.get('content-type')).toContain(type);
    if (type === 'application/pdf') expect(asset.body.startsWith('%PDF-')).toBe(true);
  }
  expect((await get('/catering', 'POST')).status).toBe(405);
  expect((await get('/market/private.pdf')).status).toBe(404);
});

it('rejects mutation requests and protects private routes and unapproved calendar data', async () => {
  const get = reader();
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
    const response = await get('/api/calendar', method);
    expect(response.status).toBe(405);
    expect(response.headers.get('allow')).toBe('GET, HEAD');
  }
  expect((await get('/api/market-editor', 'POST')).status).toBe(405);
  for (const path of ['/api/market-editor', '/api/market-editor/', '/api/publication', '/api/dispatch/photo/a', '/api/sources', '/api/cron',
    '/api/dispatch/refresh', '/_agent/state', '/api/dispatch/newsroom', '/api/health', '/shell/terminal', '/habitat.json',
    '/town-records/', '/api/dispatch/town-records/data', '/api/dispatch/ask-cornwall/state']) {
    expect((await get(path)).status, path).toBe(404);
  }
  for (const path of ['?all=1', '?status=pending', '?status=approved&status=hidden']) {
    expect((await get('/api/calendar' + path)).status).toBe(403);
  }
  for (const path of ['//example.org/admin', '/market/../admin', 'https://outside.example/dispatch']) {
    expect((await get(path)).status).toBe(400);
  }
});

it('redirects editor bookmarks without query data and keeps campaign parameters on the old Market homepage', async () => {
  const get = reader();
  for (const [path, destination] of [
    ['/ask-cornwall?threadId=drop', origin + '/ask-cornwall'], ['/ask-cornwall/', origin + '/ask-cornwall'],
    ['/shell?next=https://other.example', origin + '/shell/'], ['/admin?secret=test', origin + '/admin'],
    ['/newsroom/instagram', origin + '/newsroom/instagram'], ['/newsroom', origin + '/newsroom'],
    ['/cornwall', '/'], ['/cornwall/?utm_source=flyer', '/?utm_source=flyer'],
  ]) {
    const result = await get(path);
    expect(result.status, path).toBe(307);
    expect(result.headers.get('location')).toBe(destination);
  }
});

it('links both signup buttons to the Squarespace newsletter without passing visitor data', async () => {
  const get = reader();
  for (const path of ['/', '/menus', '/menus-1', '/breakfast', '/lunch', '/pastries', '/pastries-1', '/contact', '/cornwall-music-bowl']) {
    const { body } = await get(path);
    expect(body.match(/href="\/mailing-list">Join the mailing list/g), path).toHaveLength(2);
    expect(body).not.toMatch(/mailing list by email|mailto:[^"]*mailing%20list/i);
  }
  for (const path of ['/mailing-list', '/mailing-list/?email=private&next=https://example.com']) {
    for (const method of ['GET', 'HEAD']) {
      const response = await get(path, method);
      expect(response.status).toBe(307);
      expect(response.headers.get('location')).toBe('https://cuboid-algae-fadn.squarespace.com/mailing-list');
      expect(response.headers.get('cache-control')).toContain('no-store');
    }
  }
  expect((await get('/mailing-list', 'POST')).status).toBe(405);
  expect((await get('/mailing-list/extra')).status).toBe(404);
});

it('keeps the original Squarespace store, cart and product QR destinations intact', async () => {
  const get = reader();
  const sitemap = (await get('/sitemap.xml')).body;
  for (const path of ['/store', '/cart', '/store/p/cornwall-music-bowl', '/store/p/cornwall-music-bowl-fan-club',
    '/store/p/cornwall-music-bowl-booster-club-1', '/store/p/eu1e5jpwyk9u48w5lz8cc7megoqhbt', '/store/p/future_item-2']) {
    expect(sitemap).not.toContain('<loc>https://cornwallmarket.com' + path + '</loc>');
    for (const [method, suffix, query] of [['GET', '', ''], ['GET', '/', '?utm_source=tea%20flyer&item=2'], ['HEAD', '', '?ref=market']]) {
      const response = await get(path + suffix + query, method);
      expect(response.status, path).toBe(307);
      expect(response.headers.get('location')).toBe('https://cuboid-algae-fadn.squarespace.com' + path + query);
    }
  }
  for (const path of ['/checkout', '/store/p/', '/store/p/fake/extra', '/store/p/fake%2Fextra', '/market/shop.js']) {
    expect((await get(path)).status, path).toBe(404);
  }
  expect((await get('/cart', 'POST')).status).toBe(405);
});

it('serves native Market pages even without an edition', async () => {
  const get = reader();
  const home = (await get('/')).body;
  for (const path of ['/menus', '/contact', '/cornwall-music-bowl', '/store', '/cart', '/lunch', '/pastries']) {
    expect(home).toContain('href="' + path + '"');
  }
  const sitemap = await get('/sitemap.xml');
  expect(sitemap.status).toBe(200);
  expect(sitemap.headers.get('content-type')).toContain('application/xml');
  expect(home + sitemap.body).not.toMatch(/squarespace/i);
  for (const [path, title] of [
    ['/menus', 'Market menus'], ['/lunch', 'Breakfast &amp; lunch'], ['/breakfast', 'Breakfast &amp; lunch'],
    ['/menus-1', 'Pastries &amp; bread'], ['/pastries-1', 'Pastries &amp; bread'], ['/pastries', 'Pastries &amp; bread'],
    ['/contact', 'Contact the Market'], ['/cornwall-music-bowl', 'Cornwall Music Bowl'],
  ]) {
    const page = await get(path);
    expect(page.status, path).toBe(200);
    expect(page.headers.get('location')).toBeNull();
    expect(page.headers.get('content-type')).toContain('text/html');
    expect(page.headers.get('cache-control')).toContain('no-store');
    expect(page.body, path).toContain('<h1>' + title + '</h1>');
    expect(page.body).not.toMatch(/squarespace/i);
    expect((await get(path + '/?utm_source=flyer')).body).toBe(page.body);
    expect(sitemap.body).toContain('<loc>https://cornwallmarket.com' + path + '</loc>');
  }
  for (const [asset, type] of [
    ['menus.css', 'text/css'], ['contact.css', 'text/css'], ['contact.js', 'text/javascript'],
    ['shop.css', 'text/css'], ['shop-bowl.webp', 'image/webp'],
  ]) {
    const response = await get('/market/' + asset);
    expect(response.status, asset).toBe(200);
    expect(response.headers.get('content-type'), asset).toContain(type);
    expect(response.body.length, asset).toBeGreaterThan(0);
  }
});

it('reads published Market edits alongside the edition without exposing raw files or drafts', async () => {
  vi.useFakeTimers({ toFake: ['Date'] }).setSystemTime(new Date('2027-01-09T19:00:00Z'));
  const get = reader();
  const market = join(dir, 'market.json');
  await writeFile(file, JSON.stringify(publication));
  await writeFile(market, JSON.stringify({
    announcement: 'Closed <today>', announcementThrough: '2027-01-09', hours: 'Wednesday 8–3', offerings: 'Bread & coffee',
    pastries: 'Plum tart', breads: 'Seeded rye', breakfast: 'Baked eggs', lunch: 'Soup | Carrot & ginger',
    salads: 'Winter slaw', contactNote: 'Call for pickup', cateringNotice: 'Order by <Friday>',
    musicBowlNotice: 'Music & dancing', draft: 'PRIVATE_DRAFT',
  }));
  for (const [path, ...copy] of [
    ['/', 'Closed &lt;today&gt;', 'Wednesday 8–3', 'Bread &amp; coffee'],
    ['/menus', 'Plum tart', 'Seeded rye', 'Baked eggs', 'Carrot &amp; ginger', 'Winter slaw'],
    ['/pastries-1', 'Plum tart', 'Seeded rye'], ['/menus-1', 'Plum tart'],
    ['/lunch', 'Baked eggs', 'Carrot &amp; ginger', 'Winter slaw'],
    ['/contact', 'Call for pickup', 'Wednesday 8–3'], ['/catering', 'Order by &lt;Friday&gt;'],
    ['/cornwall-music-bowl', 'Music &amp; dancing'],
  ]) {
    const page = await get(path);
    expect(page.status, path).toBe(200);
    for (const text of copy) expect(page.body, path).toContain(text);
    expect(page.body).not.toMatch(/PRIVATE_DRAFT|<today>|<Friday>/);
  }
  for (const path of ['/market.json', '/market/market.json', '/public/market.json', '/api/dispatch/market']) {
    expect((await get(path)).status, path).toBe(404);
  }
  vi.setSystemTime(new Date('2027-01-10T05:00:00Z'));
  for (const path of ['/', '/menus', '/contact']) {
    const page = await get(path);
    expect(page.body).not.toContain('Closed &lt;today&gt;');
    expect(page.body).toContain('See hours');
  }
  await writeFile(market, JSON.stringify({ pastries: 'Cherry tart' }));
  expect((await get('/pastries-1')).body).toContain('Cherry tart');
  expect((await get('/menus')).body).not.toContain('Plum tart');
  await writeFile(market, JSON.stringify({ hours: ['invalid'] }));
  const broken = await get('/contact');
  expect(broken.status).toBe(503);
  expect(broken.body).not.toContain(dir);
});

it('reads the current Market banner on each display request, independently of the edition', async () => {
  vi.useFakeTimers({ toFake: ['Date'] }).setSystemTime(new Date('2026-12-23T04:59:59Z'));
  await writeFile(file, JSON.stringify(publication));
  const market = join(dir, 'market.json');
  const get = reader();
  const path = '/dispatch?archetype=broadsheet';
  const plain = await get(path);
  const withNotice = { announcement: 'Cider & pie', announcementThrough: '2026-12-22', draft: 'UNPUBLISHED' };
  await writeFile(market, JSON.stringify(withNotice));
  const marketPoster = await get(path);
  expect(marketPoster.body).toContain('Cider &amp; pie');
  expect(marketPoster.body).not.toContain('UNPUBLISHED');
  expect(marketPoster.headers.get('cache-control')).toContain('no-store');
  expect((await get(path)).body).toBe(marketPoster.body);
  await writeFile(market, JSON.stringify({ ...withNotice, announcement: 'Sold out' }));
  for (const url of [path, path + '&frame=1', '/api/index?archetype=broadsheet']) {
    const response = await get(url);
    expect(response.body).toContain('Sold out');
    expect(response.body).not.toContain('Cider &amp; pie');
    expect(response.headers.get('x-dispatch-generated')).toBe(generatedAt);
  }
  for (const invalid of ['{}', '{"announcement":"No end"}', '{']) {
    await writeFile(market, invalid);
    expect((await get(path)).body).toBe(plain.body);
  }
  await writeFile(market, JSON.stringify(withNotice));
  vi.setSystemTime(new Date('2026-12-23T05:00:00Z'));
  expect((await get(path)).body).not.toContain('Cider &amp; pie');
});
