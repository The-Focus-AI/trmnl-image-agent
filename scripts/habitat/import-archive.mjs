import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { reviewedStories } from '../../src/reviewed-sources.ts';
import { sourceLink, storyAnchor } from '../../src/stories.ts';

// Read the existing Vercel history on stdin. Only public story fields cross
// into the managed workspace. The next replay verifies and commits the union.
const dir = process.env.HABITAT_DATA_DIR ? join(process.env.HABITAT_DATA_DIR, 'dispatch')
  : resolve('logs/habitat/production-seed');
let input = '';
process.stdin.setEncoding('utf8');
for await (const chunk of process.stdin) {
  input += chunk;
  assert(input.length <= 32 * 1024 * 1024, 'Unexpected archive size');
}
const { history } = JSON.parse(input);
const anchors = new Set();
const readings = [];
for (const { timestamp, stories } of history) {
  if (!stories?.length) continue;
  assert.equal(new Date(timestamp).toISOString(), timestamp);
  const copies = reviewedStories(timestamp, stories).map(({ headline, deck, paragraphs, source }, slot) => {
    const id = storyAnchor(timestamp, slot);
    assert(!anchors.has(id), 'Repeated QR destination');
    anchors.add(id);
    assert(typeof headline === 'string' && headline.trim() && typeof deck === 'string');
    assert(Array.isArray(paragraphs) && paragraphs.every(p => typeof p === 'string'));
    const link = sourceLink(source?.label, source?.url);
    assert(link, 'Missing original source at ' + id);
    return { headline, deck, paragraphs, source: link };
  });
  readings.push({ timestamp, stories: copies });
}
assert(anchors.size, 'No published QR stories');
await mkdir(dir, { recursive: true, mode: 0o700 });
const path = join(dir, 'published-readings.json');
const tmp = path + '.' + randomUUID();
await writeFile(tmp, JSON.stringify(readings), { flag: 'wx', mode: 0o600, flush: true });
await rename(tmp, path);
console.log({ editions: readings.length, qrDestinations: anchors.size });
