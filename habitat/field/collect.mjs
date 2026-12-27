import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { hash } from '../warehouse/provenance.mjs';
import { ebird } from './ebird.mjs';
import { inaturalist } from './inaturalist.mjs';
import { trust, mohawk } from './places.mjs';

const adapters = { ebird, inaturalist, trust, mohawk };
const localDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' });

async function archive(folder, bytes) {
  const digest = hash(bytes);
  const path = join(folder, digest);
  try { await writeFile(path, bytes, { flag: 'wx', mode: 0o600 }); }
  catch (error) {
    if (error.code !== 'EEXIST') throw error;
    assert.equal(hash(await readFile(path)), digest, 'Original checksum mismatch');
  }
  return digest;
}

// Keep originals private. Neither request headers nor a provider's error body
// belong in the receipts, graph, source checks or phone responses.
export async function collectField(dir, now = new Date(), sources = adapters, request = fetch) {
  const folder = join(dir, 'lake/original');
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const checkedAt = now.toISOString();
  const results = await Promise.all(Object.entries(sources).map(async ([sourceId, adapter]) => {
    const receipts = [], warnings = [];
    async function get(url, options = {}) {
      const uri = new URL(url);
      assert(uri.protocol === 'https:' && !uri.username && !uri.password);
      const response = await request(uri, { signal: AbortSignal.timeout(25000), ...options });
      if (!response.ok) throw Object.assign(new Error('Feed request failed'), { status: response.status });
      const bytes = Buffer.from(await response.clone().arrayBuffer());
      assert(bytes.length > 0 && bytes.length <= 8 * 1024 * 1024);
      receipts.push({ url: response.url || uri.href, sha: await archive(folder, bytes),
        mime: response.headers.get('content-type')?.split(';')[0] || 'application/octet-stream', size: bytes.length });
      return response;
    }
    try {
      const rows = await adapter({ get, now, warn: message => warnings.push(message) });
      const notes = rows.map(row => {
        const receipt = row.feed ? receipts.find(r => r.url === row.feed) : receipts.at(-1);
        const url = URL.parse(row.url);
        assert(receipt && url?.protocol === 'https:' && !url.username && !url.password);
        assert([row.id, row.title, row.text, row.place].every(s => typeof s === 'string' && s.trim()));
        assert(/^\d{4}-\d{2}-\d{2}$/.test(row.date) && new Date(row.date).toISOString().startsWith(row.date));
        assert(row.scheduled ? Date.parse(row.startsAt) > now.getTime() : row.date <= localDay.format(now));
        const kind = row.scheduled ? 'outing' : row.species ? 'sighting' : sourceId === 'mohawk' ? 'snow' : 'conservation';
        if (kind === 'snow') for (const name of ['trails', 'lifts']) {
          const open = row[name+'Open'], total = row[name+'Total'];
          assert(Number.isInteger(open) && Number.isInteger(total) && open >= 0 && total >= open && total > 0);
        }
        return { ...row, sourceId, kind, artifact: receipt.sha };
      });
      assert.equal(new Set(notes.map(n => n.id)).size, notes.length);
      return { sourceId, notes, receipts, status: notes.length ? 'ok' : 'empty', detail: warnings.join('. ') || undefined };
    } catch (error) {
      const detail = Number.isInteger(error.status) ? 'HTTP ' + error.status : 'Could not fetch or validate this feed';
      return { sourceId, notes: [], receipts, status: 'error', detail };
    }
  }));
  const batch = { checkedAt, checks: results.map(({ sourceId, status, notes, detail }) =>
    ({ sourceId, status, count: notes.length, detail })), receipts: results.flatMap(r => r.receipts),
    notes: results.flatMap(r => r.notes) };
  const runs = join(dir, 'runs');
  await mkdir(runs, { recursive: true, mode: 0o700 });
  const runId = await archive(runs, JSON.stringify(batch));
  return { ...batch, runId };
}
