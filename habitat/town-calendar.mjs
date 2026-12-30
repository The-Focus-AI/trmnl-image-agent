// Read the community calendar directly into one Habitat's private calendar.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { lstat, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { isAbsolute, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { feedPolicy } from '../src/calendar/default-sources.ts';
import { eventTime, isRoutineMeeting, sameSession } from '../src/calendar/listings.ts';
import { hash } from './warehouse/provenance.mjs';

const localDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' });
const clock = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' });
const base = 'https://cornwallct.org';
const source = 'cornwallct';

function plain(value = '') {
  assert.equal(typeof value, 'string', 'Invalid calendar text');
  const named = { amp: '&', nbsp: ' ', quot: '"', apos: "'", lt: '<', gt: '>' };
  return value.replace(/<[^>]+>/g, ' ').replace(/&(amp|nbsp|quot|apos|lt|gt|#\d{1,6});/g,
    (_, name) => named[name] ?? String.fromCodePoint(Number(name.slice(1)))).replace(/\s+/g, ' ').trim();
}

function utc(value) {
  assert(typeof value === 'string' && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(value), 'Missing UTC time');
  const iso = value.replace(' ', 'T') + '.000Z';
  const date = new Date(iso);
  assert(Number.isFinite(date.getTime()) && date.toISOString() === iso, 'Invalid UTC time');
  return date;
}

function category(title, place) {
  if (/\b(meeting|commission|hearing|board)\b/i.test(title)) return 'town';
  if (/\b(library|storybook|lego)\b/i.test(title + ' ' + place)) return 'library';
  if (/\b(hike|walk|skating|tubing|trails?)\b/i.test(title)) return 'outdoors';
  if (/\b(drawing|music|concert|singing|exhibition|art)\b/i.test(title)) return 'arts';
  return 'community';
}

export function townEvent(row) {
  assert(typeof row?.status === 'string' && row.status, 'Missing event status');
  if (row.status !== 'publish') return;
  for (const key of ['hide_from_listings', 'all_day', 'featured']) {
    assert(row[key] === undefined || typeof row[key] === 'boolean', 'Invalid event flag');
  }
  if (row.hide_from_listings || /\b(cancelled|canceled|postponed)\b/i.test(row.title)) return;
  const link = URL.parse(row.url);
  assert(Number.isSafeInteger(row.id) && row.id > 0 && link?.origin === base && !link.username && !link.password &&
    /^\/event\/[^/]/.test(link.pathname) && !/[\r\n]/.test(row.url), 'Invalid event identity');
  const start = utc(row.utc_start_date);
  const end = utc(row.utc_end_date);
  assert(end >= start, 'Invalid event times');
  const date = localDay.format(start), endDate = localDay.format(end);
  const [title, site] = plain(row.title).split(/\s+–\s+(?=[^–]+$)/);
  assert(title, 'Missing event title');
  const location = /\b(gym|hybrid)\b/i.test(site || '') ? site : plain(row.venue?.venue) || site || 'Cornwall, CT';
  const summary = plain(row.description).match(/^.{1,220}?(?:[.!?](?=\s|$)|$)/)?.[0] ?? '';
  return { id: 'cornwallct-' + row.id, date, endDate, title, location, url: link.href,
    time: row.all_day ? 'All day' : clock.format(start) + (date === endDate && end > start ? ' – ' + clock.format(end) : ''),
    summary, category: category(title, location), source, sourceLabel: 'Cornwall Community Calendar',
    excludeFromTrmnl: isRoutineMeeting(title), isMajor: Boolean(row.featured) };
}

function sameListing(a, b) {
  if (a.date !== b.date) return false;
  const start = eventTime(a.time), other = eventTime(b.time);
  if (a.url === b.url) return start === other || start === undefined || other === undefined;
  if (start === undefined || start !== other) return false;
  if (sameSession(a, b)) return true;
  // Organizers often give a film or speaker after a colon. A short title
  // can match its expanded form, but two different subtitles stay separate.
  const main = row => ({ ...row, title: row.title.split(/:\s+/, 1)[0] });
  return (main(a).title === a.title || main(b).title === b.title) &&
    sameSession(main(a), main(b));
}

function protectedEvent(e) {
  return e.editedByHuman || e.pinToTrmnl || e.trmnlTitleOverride || e.trmnlWhereTimeOverride || e.status === 'hidden';
}

function portal(state) {
  const feed = state.sources?.find(f => f.url === base + '/');
  assert(feed?.enabled === true && feedPolicy(feed) !== 'monitor', 'Cornwall CT Portal feed is disabled');
  return feed;
}

export function mergeEvents(state, rows, now, from, through) {
  const feed = portal(state);
  const approved = feed.autoApprove === true && feedPolicy(feed) === 'local';
  assert(Array.isArray(state.events) && state.meta && typeof state.meta === 'object', 'Missing calendar state');
  const byId = new Map(state.events.map(e => [e.id, e]));
  assert.equal(byId.size, state.events.length, 'Duplicate event ID in calendar');
  const fresh = new Set();
  let added = 0, updated = 0, withdrawn = 0;
  for (const row of rows) {
    const event = townEvent(row);
    if (!event || event.endDate < from || event.date > through) continue;
    assert(!fresh.has(event.id), 'Repeated event in paginated response');
    fresh.add(event.id);
    const prior = byId.get(event.id);
    if (prior && (prior.source !== source || protectedEvent(prior))) continue;
    if (state.events.some(e => e.source !== source && sameListing(e, event))) {
      if (prior && prior.status === 'approved') {
        byId.delete(event.id);
        withdrawn++;
      }
      continue;
    }
    byId.set(event.id, { ...event, status: prior?.status ?? (approved ? 'approved' : 'pending'),
      editedByHuman: false, pinToTrmnl: false, createdAt: prior?.createdAt ?? now, updatedAt: now, lastSeenAt: now });
    if (prior) updated++;
    else added++;
  }
  assert(fresh.size, 'No confirmed events. Keeping the calendar intact.');
  // Reconcile only this feed's own untouched upcoming rows after a complete fetch.
  for (const e of state.events) {
    if (e.source !== source || e.date < from || e.date > through || fresh.has(e.id) ||
        protectedEvent(e) || e.status !== 'approved') continue;
    byId.delete(e.id);
    withdrawn++;
  }
  state.events = [...byId.values()];
  state.meta.totalEvents = state.events.length;
  state.meta.lastTownSyncAt = now;
  feed.lastCheckedAt = now;
  feed.lastFoundCount = fresh.size;
  return { from, through, received: fresh.size, added, updated, withdrawn, approved };
}

export async function syncTownCalendar(dir, now = new Date()) {
  assert(isAbsolute(dir), 'Expected an absolute Habitat app directory');
  const path = join(dir, 'calendar-state.json');
  assert((await lstat(path)).isFile(), 'Expected a regular calendar file');
  portal(JSON.parse(await readFile(path, 'utf8')));
  const folder = join(dir, 'town-events');
  const from = localDay.format(now);
  const end = new Date(from);
  end.setUTCMonth(end.getUTCMonth() + 3, 0);
  const through = end.toISOString().slice(0, 10);
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const rows = [];
  let pages = 1, total;
  for (let page = 1; page <= pages; page++) {
    const params = new URLSearchParams({ start_date: from, end_date: through, per_page: '100' });
    if (page > 1) params.set('page', String(page));
    const response = await fetch(base + '/wp-json/tribe/events/v1/events?' + params,
      { signal: AbortSignal.timeout(20000), redirect: 'error' });
    assert(response.ok, 'Cornwall calendar HTTP ' + response.status);
    const bytes = Buffer.from(await response.arrayBuffer());
    const result = JSON.parse(bytes);
    if (page === 1) {
      pages = result.total_pages;
      total = result.total;
      assert(Number.isSafeInteger(pages) && pages > 0 && pages <= 20 &&
        Number.isSafeInteger(total) && total > 0 && total <= pages * 100, 'Missing or oversized calendar');
    }
    assert(Array.isArray(result.events) && result.events.length && result.events.length <= 100 &&
      result.total_pages === pages && result.total === total, 'Incomplete town event feed');
    await writeFile(join(folder, hash(bytes) + '.json'), bytes, { mode: 0o600 });
    rows.push(...result.events);
  }
  assert.equal(total, rows.length, 'Incomplete town event feed');
  assert.equal(new Set(rows.map(row => row.id)).size, total, 'Duplicate event on calendar pages');
  // Re-read after fetching so any intervening editor changes are respected.
  const before = await readFile(path, 'utf8');
  const state = JSON.parse(before);
  const stats = mergeEvents(state, rows, now.toISOString(), from, through);
  const tmp = path + '.' + randomUUID();
  await writeFile(tmp, JSON.stringify(state, null, 2), { mode: 0o600, flag: 'wx', flush: true });
  try {
    assert((await readFile(path, 'utf8')) === before, 'Calendar changed during sync. Retry.');
    await rename(tmp, path);
  } catch (error) {
    await unlink(tmp);
    throw error;
  }
  return stats;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const root = process.env.HABITAT_DATA_DIR;
  console.log(await syncTownCalendar(root ? join(root, 'dispatch') : resolve(import.meta.dirname, '../logs/habitat')));
}
