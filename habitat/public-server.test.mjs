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

it('rejects mutation requests and protects private routes and unapproved calendar data', async () => {
  const get = reader();
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
    const response = await get('/api/calendar', method);
    expect(response.status).toBe(405);
    expect(response.headers.get('allow')).toBe('GET, HEAD');
  }
  for (const path of ['/api/publication', '/api/dispatch/photo/a', '/api/sources', '/api/cron',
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

it('redirects editor bookmarks without query data and retains Market menu, contact and store links', async () => {
  const get = reader();
  const old = 'https://cuboid-algae-fadn.squarespace.com';
  for (const [path, destination] of [
    ['/ask-cornwall?threadId=drop', origin + '/ask-cornwall'], ['/ask-cornwall/', origin + '/ask-cornwall'],
    ['/shell?next=https://other.example', origin + '/shell/'], ['/admin?secret=test', origin + '/admin'],
    ['/newsroom/instagram', origin + '/newsroom/instagram'], ['/newsroom', origin + '/newsroom'],
    ['/cornwall', '/'], ['/menus-1', old + '/pastries-1'],
    ...['/contact', '/pastries-1', '/lunch', '/cornwall-music-bowl', '/store',
      '/store/p/cornwall-music-bowl', '/cart'].map(path => [path, old + path]),
  ]) {
    const result = await get(path);
    expect(result.status, path).toBe(307);
    expect(result.headers.get('location')).toBe(destination);
  }
});
