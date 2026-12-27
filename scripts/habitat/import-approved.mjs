// Import the public GET /api/calendar?status=approved response on stdin.
// Use --check first. Stop the managed worker during the final atomic merge.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { lstat, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

const root = process.env.HABITAT_DATA_DIR;
assert(root && isAbsolute(root), 'Set HABITAT_DATA_DIR to the absolute managed data directory');
const path = join(root, 'dispatch', 'calendar-state.json');
const dryRun = process.argv[2] === '--check';
assert(process.argv.length === (dryRun ? 3 : 2), 'Usage: node import-approved.mjs [--check] < calendar.json');

const requiredText = ['id', 'date', 'time', 'title', 'location', 'summary',
  'category', 'source', 'sourceLabel', 'createdAt', 'updatedAt', 'lastSeenAt'];
const optionalText = ['endDate', 'url', 'trmnlTitleOverride', 'trmnlWhereTimeOverride'];
const flags = ['pinToTrmnl', 'excludeFromTrmnl', 'isMajor', 'editedByHuman'];
const allowed = new Set(['status', ...requiredText, ...optionalText, ...flags]);
function validate(event) {
  assert(event?.status === 'approved', 'Only approved events may be imported');
  assert(Object.keys(event).every(k => allowed.has(k)), 'Unexpected calendar fields');
  assert(requiredText.every(k => typeof event[k] === 'string') &&
    optionalText.every(k => !(k in event) || typeof event[k] === 'string') &&
    flags.every(k => typeof event[k] === 'boolean'), 'Incomplete calendar record');
  assert(/^[\w.-]+$/.test(event.id) && event.title.trim(), 'Invalid event ID or title');
  assert(['community','library','town','school','outdoors','arts','business'].includes(event.category));
  assert(['chronicle','cornwallct','parallel-extract','parallel-search','instagram','facebook','manual'].includes(event.source));
  for (const date of [event.date, event.endDate ?? event.date]) {
    assert(/^\d{4}-\d\d-\d\d$/.test(date) && new Date(date).toISOString().startsWith(date), 'Invalid event date');
  }
  assert([event.createdAt, event.updatedAt, event.lastSeenAt].every(s => Number.isFinite(Date.parse(s))));
  if (event.url) {
    const url = URL.parse(event.url);
    assert(url && ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password &&
      !/[\r\n]/.test(event.url), 'Invalid public event URL');
  }
}

let text = '';
process.stdin.setEncoding('utf8');
for await (const chunk of process.stdin) {
  text += chunk;
  assert(text.length <= 16 * 1024 * 1024, 'Unexpected calendar size');
}
const { ok, events, count } = JSON.parse(text);
assert(ok === true && Array.isArray(events) && events.length && count === events.length,
  'Expected a complete nonempty public calendar');
events.forEach(validate);
assert(new Set(events.map(e => e.id)).size === count, 'Duplicate event ID in export');

// Gaia initializes this file with the local feed registry. A missing or
// malformed file likely means the wrong worker or path. Never replace it.
assert((await lstat(path)).isFile(), 'Expected a regular managed calendar file');
const raw = await readFile(path, 'utf8');
const state = JSON.parse(raw);
assert(Array.isArray(state?.events) && typeof state.meta?.totalEvents === 'number',
  'Missing managed calendar state');
const existing = new Map(state.events.map(e => [e.id, e]));
assert(existing.size === state.events.length, 'Duplicate event ID in managed calendar');
const additions = [];
for (const event of events) {
  if (!existing.has(event.id)) additions.push(event);
  else assert(isDeepStrictEqual(existing.get(event.id), event), 'Conflicting managed event ' + event.id);
}
if (!dryRun && additions.length) {
  state.events.push(...additions);
  state.meta.totalEvents = state.events.length;
  const tmp = path + '.' + randomUUID();
  await writeFile(tmp, JSON.stringify(state, null, 2), { flag: 'wx', mode: 0o600, flush: true });
  try {
    assert((await readFile(path, 'utf8')) === raw, 'Managed calendar changed during migration');
    await rename(tmp, path);
  } catch (error) {
    await unlink(tmp);
    throw error;
  }
}
console.log(JSON.stringify({ dryRun, approved: count, existing: existing.size, additions: additions.length }));
