import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { managedRecords, openArchive } from './view.mjs';

const base = '/api/dispatch/town-records/';
const viewer = { 'x-gaia-surface': 'shell', 'x-gaia-agent-access': 'viewer' };
const sha256 = 'a'.repeat(64);
function response() {
  return {
    headers: {},
    setHeader(k, value) { this.headers[k] = value; },
    writeHead(status, headers) { this.status = status; Object.assign(this.headers, headers); return this; },
    end(body) { this.body = body; },
  };
}

describe('private Gaia civic reader', () => {
  let dir, records;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'cornwall-civic-test-'));
    records = managedRecords(dir);
  });
  afterEach(async () => { await rm(dir, { recursive: true, force: true }); });
  async function request(url, headers = viewer, method = 'GET') {
    const res = response();
    res.handled = await records({ url, headers, method }, res);
    return res;
  }
  it('keeps bookmarks as navigation only and requires private Gaia access on every resource', async () => {
    const alias = await request('/town-records/', {});
    expect(alias.body).toContain('url=' + base);
    expect((await request('/town-records/data', {})).status).toBe(404);
    for (const path of ['', 'reader.js', 'data', 'search?q=test']) {
      for (const headers of [{}, { ...viewer, 'x-gaia-agent-access': 'public' }, { ...viewer, 'x-gaia-surface': 'frontdoor' }]) {
        expect((await request(base + path, headers)).status).toBe(403);
      }
    }
    expect((await request(base + 'data', viewer, 'POST')).status).toBe(405);
    expect((await request('/api/dispatch/newsroom')).handled).toBe(false);
    expect((await request('/ask-cornwall')).handled).toBe(false);
    expect((await request('/_agent/chat')).handled).toBe(false);
    expect((await request(base + 'data')).status).toBe(503);
    expect((await request(base)).body.toString()).toContain('./reader.js');
    expect((await request(base + 'reader.js')).headers['Content-Type']).toMatch(/^text\/javascript/);
  });

  it('uses only verified.json for search and excerpts and disables raw downloads even for admins', async () => {
    const sample = { sha256, url:'https://www.cornwallct.gov/record', pages:['Public minutes', 'generator permit'] };
    await writeFile(join(dir, 'verified.json'), JSON.stringify({ summary:{}, listing:[sample],
      links:[], docket:[], reported:[], schedules:[], motions:[] }));
    const listing = await request(base + 'data');
    expect(listing.headers['Cache-Control']).toBe('no-store');
    expect(listing.body).not.toContain('generator permit');
    expect(JSON.parse(listing.body).docs[0]).not.toHaveProperty('pages');
    expect(JSON.parse((await request(base + 'search?q=generator')).body)[sha256].page).toBe(2);
    for (const path of ['text/' + sha256, 'original/' + sha256, 'verified.json']) {
      expect((await request(base + path, { ...viewer, 'x-gaia-agent-access': 'admin' })).status).toBe(404);
    }
    const local = openArchive(dir);
    const denied = response();
    await local.handle({ method:'GET', headers:{ ...viewer, host:'example.org' } }, denied, '/data');
    expect(denied.status).toBe(403);
    const allowed = response();
    await local.handle({ method:'GET', headers:{ host:'127.0.0.1:7461' } }, allowed, '/text/' + sha256);
    expect(allowed.body).toContain('generator permit');
  });
});
