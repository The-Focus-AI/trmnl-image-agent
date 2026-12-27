import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { get as blobGet, put as blobPut } from '@vercel/blob';
import { DISPATCH_NAME } from '../brand.js';
import { createDefaultFollowedFeeds, feedPolicy, instagramHandle } from './default-sources.js';
import type {
  CalendarEventCategory,
  CalendarEventRecord,
  CalendarEventStatus,
  CalendarIngestMeta,
  CreateCalendarEventInput,
  CreateFollowedFeedInput,
  FollowedFeedRecord,
  FollowedFeedType,
  UpdateCalendarEventInput,
  UpdateFollowedFeedInput,
  WeeklyNewsletterDraft,
} from './types.js';

export const REDIS_CALENDAR_EVENTS_KEY = 'cornwall:calendar:events:v1';
export const REDIS_CALENDAR_META_KEY = 'cornwall:calendar:meta:v1';
export const REDIS_CALENDAR_SOURCES_KEY = 'cornwall:calendar:sources:v1';
export const REDIS_NEWSLETTER_KEY_PREFIX = 'cornwall:newsletter:';
export const BLOB_CALENDAR_STATE_PATH = 'cornwall-dispatch/calendar-state.json';

interface PersistedCalendarBundle {
  events: CalendarEventRecord[];
  meta: CalendarIngestMeta;
  newsletters: Record<string, WeeklyNewsletterDraft>;
  sources?: FollowedFeedRecord[];
}

const DEFAULT_META: CalendarIngestMeta = {
  lastIngestedAt: null,
  lastTrigger: null,
  chronicleIssue: null,
  totalEvents: 0,
  addedCount: 0,
  updatedCount: 0,
  preservedHumanEdits: 0,
  sourcesUsed: [],
  errors: [],
};

let memoryEvents: CalendarEventRecord[] | null = null;
let memoryMeta: CalendarIngestMeta | null = null;
let memoryNewsletters: Record<string, WeeklyNewsletterDraft> = {};
let memorySources: FollowedFeedRecord[] | null = null;
let detectedBlobAccess: 'private' | 'public' = 'private';

export function _resetCalendarMemoryCacheForTests(): void {
  memoryEvents = null;
  memoryMeta = null;
  memoryNewsletters = {};
  memorySources = null;
}

export function newsletterRedisKey(weekId: string): string {
  return `${REDIS_NEWSLETTER_KEY_PREFIX}${weekId}:v1`;
}

export function normalizeEventTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function computeEventId(date: string, title: string): string {
  return createHash('sha256')
    .update(`${date.trim()}${normalizeEventTitle(title)}`)
    .digest('hex')
    .slice(0, 12);
}

function getUpstashCredentials(): { url: string; token: string } | null {
  if (process.env.CORNWALL_LOCAL_DIR) return null;
  const url = (
    process.env.UPSTASH_REDIS_REST_URL ??
    process.env.KV_REST_API_URL ??
    ''
  )
    .trim()
    .replace(/\/+$/, '');
  const token = (
    process.env.UPSTASH_REDIS_REST_TOKEN ??
    process.env.KV_REST_API_TOKEN ??
    ''
  ).trim();
  if (!url || !token) return null;
  return { url, token };
}

function hasVercelBlobToken(): boolean {
  if (process.env.CORNWALL_LOCAL_DIR) return false;
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim());
}

async function upstashPipeline(
  creds: { url: string; token: string },
  commands: string[][],
): Promise<Array<{ result?: unknown; error?: string }> | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`${creds.url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${creds.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(commands),
      signal: controller.signal,
    });
    if (!res.ok) {
      console.warn(`[calendar-store] Upstash Redis HTTP ${res.status}`);
      return null;
    }
    return (await res.json()) as Array<{ result?: unknown; error?: string }>;
  } catch (err) {
    console.warn('[calendar-store] Upstash Redis error:', err);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function readBlobBundle(): Promise<PersistedCalendarBundle | null> {
  const accessOrder: Array<'private' | 'public'> =
    detectedBlobAccess === 'private' ? ['private', 'public'] : ['public', 'private'];

  for (const access of accessOrder) {
    try {
      const res = await blobGet(BLOB_CALENDAR_STATE_PATH, {
        access,
        useCache: false,
      });
      if (!res) return null;
      detectedBlobAccess = access;
      if (res.statusCode === 200 && res.stream) {
        const text = await new Response(res.stream).text();
        return JSON.parse(text) as PersistedCalendarBundle;
      }
      return null;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/public|private|access/i.test(msg)) continue;
      if (/not found|404/i.test(msg)) return null;
      console.warn(`[calendar-store] Vercel Blob read (${access}) failed:`, msg);
    }
  }
  return null;
}

async function writeBlobBundle(bundle: PersistedCalendarBundle): Promise<boolean> {
  const payload = JSON.stringify(bundle);
  const accessOrder: Array<'private' | 'public'> =
    detectedBlobAccess === 'private' ? ['private', 'public'] : ['public', 'private'];

  for (const access of accessOrder) {
    try {
      await blobPut(BLOB_CALENDAR_STATE_PATH, payload, {
        access,
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType: 'application/json',
      });
      detectedBlobAccess = access;
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/public|private|access/i.test(msg)) continue;
      console.warn(`[calendar-store] Vercel Blob write (${access}) failed:`, msg);
      return false;
    }
  }
  return false;
}

function getLocalCalendarPaths(): string[] {
  if (process.env.CORNWALL_LOCAL_DIR) return [resolve(process.env.CORNWALL_LOCAL_DIR, 'calendar-state.json')];
  const custom = process.env.CORNWALL_CALENDAR_STATE_PATH?.trim();
  if (custom) {
    return [custom];
  }
  if (process.env.VERCEL) {
    return ['/tmp/cornwall-calendar-state.json'];
  }
  return [
    resolve(process.cwd(), 'logs/calendar-state.json'),
    '/tmp/cornwall-calendar-state.json',
  ];
}

async function readLocalBundle(): Promise<PersistedCalendarBundle | null> {
  for (const filePath of getLocalCalendarPaths()) {
    try {
      const raw = await readFile(filePath, 'utf8');
      return JSON.parse(raw) as PersistedCalendarBundle;
    } catch {
      // Try next fallback path
    }
  }
  return null;
}

async function writeLocalBundle(bundle: PersistedCalendarBundle): Promise<void> {
  const payload = JSON.stringify(bundle, null, 2);
  for (const filePath of getLocalCalendarPaths()) {
    try {
      await mkdir(dirname(filePath), { recursive: true });
      await writeFile(filePath, payload, 'utf8');
      return;
    } catch {
      // Try next fallback path
    }
  }
}

async function readBundleFallback(): Promise<PersistedCalendarBundle> {
  if (hasVercelBlobToken()) {
    const blob = await readBlobBundle();
    if (blob) {
      return {
        events: Array.isArray(blob.events) ? blob.events : [],
        meta: blob.meta ?? { ...DEFAULT_META },
        newsletters: blob.newsletters ?? {},
        ...(Array.isArray(blob.sources) ? { sources: blob.sources } : {}),
      };
    }
  }
  const local = await readLocalBundle();
  if (local) {
    return {
      events: Array.isArray(local.events) ? local.events : [],
      meta: local.meta ?? { ...DEFAULT_META },
      newsletters: local.newsletters ?? {},
      ...(Array.isArray(local.sources) ? { sources: local.sources } : {}),
    };
  }
  return {
    events: memoryEvents ?? [],
    meta: memoryMeta ?? { ...DEFAULT_META },
    newsletters: { ...memoryNewsletters },
    ...(memorySources ? { sources: memorySources } : {}),
  };
}

async function writeBundleFallback(bundle: PersistedCalendarBundle): Promise<void> {
  if (hasVercelBlobToken()) {
    const saved = await writeBlobBundle(bundle);
    if (saved) return;
  }
  await writeLocalBundle(bundle);
}

function sortEvents<T extends Pick<CalendarEventRecord, 'date' | 'time' | 'title'>>(events: T[]): T[] {
  return [...events].sort((a, b) => {
    const dateCmp = a.date.localeCompare(b.date);
    if (dateCmp !== 0) return dateCmp;
    const timeCmp = a.time.localeCompare(b.time);
    if (timeCmp !== 0) return timeCmp;
    return a.title.localeCompare(b.title);
  });
}

export async function listCalendarEvents(filter?: {
  status?: CalendarEventStatus;
  category?: CalendarEventCategory;
  fromDate?: string;
  toDate?: string;
}): Promise<CalendarEventRecord[]> {
  let events: CalendarEventRecord[] | null = null;

  const upstash = getUpstashCredentials();
  if (upstash) {
    const res = await upstashPipeline(upstash, [['GET', REDIS_CALENDAR_EVENTS_KEY]]);
    const raw = res?.[0]?.result;
    if (typeof raw === 'string' && raw.trim()) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          events = parsed as CalendarEventRecord[];
          memoryEvents = events;
        }
      } catch {
        // Ignore parse error
      }
    } else if (res && res[0] && res[0].result === null) {
      events = [];
      memoryEvents = [];
    }
  }

  if (events === null) {
    const bundle = await readBundleFallback();
    events = bundle.events;
    memoryEvents = events;
    if (!memoryMeta) memoryMeta = bundle.meta;
    memoryNewsletters = { ...bundle.newsletters, ...memoryNewsletters };
  }

  const sorted = sortEvents(events);
  if (!filter) return sorted;

  return sorted.filter((ev) => {
    if (filter.status && ev.status !== filter.status) return false;
    if (filter.category && ev.category !== filter.category) return false;
    if (filter.fromDate && ev.date < filter.fromDate) return false;
    if (filter.toDate && ev.date > filter.toDate) return false;
    return true;
  });
}

export async function getCalendarEvent(id: string): Promise<CalendarEventRecord | null> {
  const events = await listCalendarEvents();
  return events.find((ev) => ev.id === id) ?? null;
}

export async function saveCalendarEvents(events: CalendarEventRecord[]): Promise<void> {
  const sorted = sortEvents(events);
  memoryEvents = sorted;

  const upstash = getUpstashCredentials();
  if (upstash) {
    const ok = await upstashPipeline(upstash, [
      ['SET', REDIS_CALENDAR_EVENTS_KEY, JSON.stringify(sorted)],
    ]);
    if (ok) return;
  }

  const existing = await readBundleFallback();
  await writeBundleFallback({
    events: sorted,
    meta: memoryMeta ?? existing.meta,
    newsletters: { ...existing.newsletters, ...memoryNewsletters },
    ...(memorySources ?? existing.sources
      ? { sources: memorySources ?? existing.sources }
      : {}),
  });
}

export async function upsertCalendarEvent(
  input: CreateCalendarEventInput,
): Promise<CalendarEventRecord> {
  const events = await listCalendarEvents();
  const nowIso = new Date().toISOString();
  const date = input.date.trim();
  const title = input.title.trim();
  const id = input.id?.trim() || computeEventId(date, title);

  const existingIdx = events.findIndex((ev) => ev.id === id);
  const existing = existingIdx >= 0 ? events[existingIdx] : null;

  const record: CalendarEventRecord = {
    id,
    date,
    ...(input.endDate ? { endDate: input.endDate.trim() } : {}),
    time: (input.time ?? existing?.time ?? 'TBA').trim() || 'TBA',
    title,
    location: (input.location ?? existing?.location ?? 'Cornwall, CT').trim() || 'Cornwall, CT',
    summary: (input.summary ?? existing?.summary ?? '').trim(),
    ...(input.url ? { url: input.url.trim() } : {}),
    category: input.category ?? existing?.category ?? 'community',
    source: input.source ?? existing?.source ?? 'manual',
    sourceLabel: (input.sourceLabel ?? existing?.sourceLabel ?? 'Manual Entry').trim(),
    status: input.status ?? existing?.status ?? 'approved',
    pinToTrmnl: input.pinToTrmnl ?? existing?.pinToTrmnl ?? false,
    excludeFromTrmnl: input.excludeFromTrmnl ?? existing?.excludeFromTrmnl ?? false,
    ...(input.trmnlTitleOverride
      ? { trmnlTitleOverride: input.trmnlTitleOverride.trim() }
      : {}),
    ...(input.trmnlWhereTimeOverride
      ? { trmnlWhereTimeOverride: input.trmnlWhereTimeOverride.trim() }
      : {}),
    isMajor: input.isMajor ?? existing?.isMajor ?? false,
    editedByHuman: input.editedByHuman ?? true,
    createdAt: existing?.createdAt ?? nowIso,
    updatedAt: nowIso,
    lastSeenAt: nowIso,
  };

  const next =
    existingIdx >= 0
      ? events.map((ev, i) => (i === existingIdx ? record : ev))
      : [...events, record];

  await saveCalendarEvents(next);
  return record;
}

export async function updateCalendarEvent(
  id: string,
  patch: UpdateCalendarEventInput,
): Promise<CalendarEventRecord | null> {
  const events = await listCalendarEvents();
  const idx = events.findIndex((ev) => ev.id === id);
  if (idx < 0) return null;

  const current = events[idx];
  const nowIso = new Date().toISOString();

  const updated: CalendarEventRecord = {
    ...current,
    ...(patch.date !== undefined ? { date: patch.date.trim() } : {}),
    ...(patch.time !== undefined ? { time: patch.time.trim() } : {}),
    ...(patch.title !== undefined ? { title: patch.title.trim() } : {}),
    ...(patch.location !== undefined ? { location: patch.location.trim() } : {}),
    ...(patch.summary !== undefined ? { summary: patch.summary.trim() } : {}),
    ...(patch.category !== undefined ? { category: patch.category } : {}),
    ...(patch.status !== undefined ? { status: patch.status } : {}),
    ...(patch.pinToTrmnl !== undefined ? { pinToTrmnl: patch.pinToTrmnl } : {}),
    ...(patch.excludeFromTrmnl !== undefined
      ? { excludeFromTrmnl: patch.excludeFromTrmnl }
      : {}),
    ...(patch.isMajor !== undefined ? { isMajor: patch.isMajor } : {}),
    editedByHuman: patch.editedByHuman ?? true,
    updatedAt: nowIso,
  };

  if (patch.endDate === null) {
    delete updated.endDate;
  } else if (patch.endDate !== undefined) {
    updated.endDate = patch.endDate.trim();
  }

  if (patch.url === null) {
    delete updated.url;
  } else if (patch.url !== undefined) {
    updated.url = patch.url.trim();
  }

  if (patch.trmnlTitleOverride === null) {
    delete updated.trmnlTitleOverride;
  } else if (patch.trmnlTitleOverride !== undefined) {
    updated.trmnlTitleOverride = patch.trmnlTitleOverride.trim();
  }

  if (patch.trmnlWhereTimeOverride === null) {
    delete updated.trmnlWhereTimeOverride;
  } else if (patch.trmnlWhereTimeOverride !== undefined) {
    updated.trmnlWhereTimeOverride = patch.trmnlWhereTimeOverride.trim();
  }

  const next = events.map((ev, i) => (i === idx ? updated : ev));
  await saveCalendarEvents(next);
  return updated;
}

export async function deleteCalendarEvent(id: string): Promise<boolean> {
  const events = await listCalendarEvents();
  const next = events.filter((ev) => ev.id !== id);
  if (next.length === events.length) return false;
  await saveCalendarEvents(next);
  return true;
}

export async function getCalendarIngestMeta(): Promise<CalendarIngestMeta> {
  const upstash = getUpstashCredentials();
  if (upstash) {
    const res = await upstashPipeline(upstash, [['GET', REDIS_CALENDAR_META_KEY]]);
    const raw = res?.[0]?.result;
    if (typeof raw === 'string' && raw.trim()) {
      try {
        const parsed = JSON.parse(raw) as CalendarIngestMeta;
        memoryMeta = parsed;
        return parsed;
      } catch {
        // Ignore parse error
      }
    } else if (res && res[0] && res[0].result === null) {
      return { ...DEFAULT_META };
    }
  }

  const bundle = await readBundleFallback();
  memoryMeta = bundle.meta;
  return bundle.meta;
}

export async function saveCalendarIngestMeta(meta: CalendarIngestMeta): Promise<void> {
  memoryMeta = meta;

  const upstash = getUpstashCredentials();
  if (upstash) {
    const ok = await upstashPipeline(upstash, [
      ['SET', REDIS_CALENDAR_META_KEY, JSON.stringify(meta)],
    ]);
    if (ok) return;
  }

  const existing = await readBundleFallback();
  await writeBundleFallback({
    events: memoryEvents ?? existing.events,
    meta,
    newsletters: { ...existing.newsletters, ...memoryNewsletters },
    ...(memorySources ?? existing.sources
      ? { sources: memorySources ?? existing.sources }
      : {}),
  });
}

export async function getNewsletterDraft(
  weekId: string,
): Promise<WeeklyNewsletterDraft | null> {
  const upstash = getUpstashCredentials();
  if (upstash) {
    const res = await upstashPipeline(upstash, [['GET', newsletterRedisKey(weekId)]]);
    const raw = res?.[0]?.result;
    if (typeof raw === 'string' && raw.trim()) {
      try {
        const parsed = JSON.parse(raw) as WeeklyNewsletterDraft;
        memoryNewsletters[weekId] = parsed;
        return parsed;
      } catch {
        // Ignore parse error
      }
    } else if (res && res[0] && res[0].result === null) {
      return null;
    }
  }

  const bundle = await readBundleFallback();
  const draft = bundle.newsletters[weekId] ?? memoryNewsletters[weekId] ?? null;
  if (draft) memoryNewsletters[weekId] = draft;
  return draft;
}

export async function saveNewsletterDraft(draft: WeeklyNewsletterDraft): Promise<void> {
  memoryNewsletters[draft.weekId] = draft;

  const upstash = getUpstashCredentials();
  if (upstash) {
    const ok = await upstashPipeline(upstash, [
      ['SET', newsletterRedisKey(draft.weekId), JSON.stringify(draft)],
    ]);
    if (ok) return;
  }

  const existing = await readBundleFallback();
  await writeBundleFallback({
    events: memoryEvents ?? existing.events,
    meta: memoryMeta ?? existing.meta,
    newsletters: {
      ...existing.newsletters,
      ...memoryNewsletters,
      [draft.weekId]: draft,
    },
    ...(memorySources ?? existing.sources
      ? { sources: memorySources ?? existing.sources }
      : {}),
  });
}

// --- Followed Feeds Store ---

function normalizeFeedUrl(type: FollowedFeedType, handleOrUrl: string, explicitUrl?: string): string {
  if (explicitUrl?.trim()) return explicitUrl.trim();
  const raw = handleOrUrl.trim();
  if (/^https?:\/\//i.test(raw)) return raw;
  if (type === 'instagram') {
    const cleanHandle = raw.replace(/^@+/, '').replace(/\/+$/, '');
    return `https://www.instagram.com/${cleanHandle}/`;
  }
  if (type === 'facebook') {
    const cleanPage = raw.replace(/^@+/, '').replace(/^\/+/, '');
    return `https://www.facebook.com/${cleanPage}`;
  }
  return `https://${raw.replace(/^\/+/, '')}`;
}

function computeFeedId(type: FollowedFeedType, handleOrUrl: string): string {
  return `feed-${createHash('sha256')
    .update(`${type}:${handleOrUrl.trim().toLowerCase()}`)
    .digest('hex')
    .slice(0, 10)}`;
}

function normalizePolicy(feed: FollowedFeedRecord): FollowedFeedRecord {
  const policy = feedPolicy(feed);
  return { ...feed, policy, autoApprove: policy === 'local' && feed.autoApprove === true };
}

function sameProfile(feed: FollowedFeedRecord, handle: string) {
  return feed.type === 'instagram' &&
    (instagramHandle(feed.url) === handle || instagramHandle(feed.handleOrUrl) === handle);
}

function sortFeeds(feeds: FollowedFeedRecord[]): FollowedFeedRecord[] {
  const order: Record<FollowedFeedType, number> = {
    chronicle: 0,
    website: 1,
    instagram: 2,
    facebook: 3,
  };
  return [...feeds].sort((a, b) => {
    if (order[a.type] !== order[b.type]) return order[a.type] - order[b.type];
    return a.name.localeCompare(b.name);
  });
}

export async function saveFollowedFeeds(feeds: FollowedFeedRecord[]): Promise<void> {
  const sorted = sortFeeds(feeds.map(normalizePolicy));
  memorySources = sorted;

  const upstash = getUpstashCredentials();
  if (upstash) {
    const ok = await upstashPipeline(upstash, [
      ['SET', REDIS_CALENDAR_SOURCES_KEY, JSON.stringify(sorted)],
    ]);
    if (ok) return;
  }

  const existing = await readBundleFallback();
  await writeBundleFallback({
    events: memoryEvents ?? existing.events,
    meta: memoryMeta ?? existing.meta,
    newsletters: { ...existing.newsletters, ...memoryNewsletters },
    sources: sorted,
  });
}

export async function listFollowedFeeds(filter?: {
  type?: FollowedFeedType;
  enabled?: boolean;
}): Promise<FollowedFeedRecord[]> {
  let feeds: FollowedFeedRecord[] | null = null;

  const upstash = getUpstashCredentials();
  if (upstash) {
    const res = await upstashPipeline(upstash, [['GET', REDIS_CALENDAR_SOURCES_KEY]]);
    const raw = res?.[0]?.result;
    if (typeof raw === 'string' && raw.trim()) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          feeds = parsed as FollowedFeedRecord[];
          memorySources = feeds;
        }
      } catch {
        // Ignore parse error
      }
    }
  }

  if (feeds === null) {
    const bundle = await readBundleFallback();
    if (Array.isArray(bundle.sources)) {
      feeds = bundle.sources;
      memorySources = feeds;
    } else if (memorySources !== null) {
      feeds = memorySources;
    }
  }

  if (feeds === null) {
    feeds = createDefaultFollowedFeeds();
    await saveFollowedFeeds(feeds);
  } else if (feeds.length && feeds.every(feed => feed.policy === undefined)) {
    // Upgrade legacy registries just once. Every saved feed gets an explicit
    // policy, so deleting the Journal (or all feeds) remains an editorial choice.
    const regional = createDefaultFollowedFeeds().filter(feed => feed.policy === 'regional');
    for (const seed of regional) {
      const handle = instagramHandle(seed.url);
      if (handle && !feeds.some(f => f.id === seed.id || sameProfile(f, handle))) {
        feeds.push(seed);
      }
    }
    await saveFollowedFeeds(feeds);
  }

  const sorted = sortFeeds(feeds.map(normalizePolicy));
  if (!filter) return sorted;

  return sorted.filter((feed) => {
    if (filter.type && feed.type !== filter.type) return false;
    if (typeof filter.enabled === 'boolean' && feed.enabled !== filter.enabled) return false;
    return true;
  });
}

export async function upsertFollowedFeed(
  input: CreateFollowedFeedInput,
): Promise<FollowedFeedRecord> {
  const feeds = await listFollowedFeeds();
  const nowIso = new Date().toISOString();
  const handleOrUrl = input.handleOrUrl.trim();
  const handle = input.type === 'instagram' && instagramHandle(handleOrUrl);
  const matching = handle && feeds.find(f => sameProfile(f, handle));
  const id = input.id?.trim() || (matching && matching.id) || computeFeedId(input.type, handleOrUrl);
  const existingIdx = feeds.findIndex((f) => f.id === id);
  const existing = existingIdx >= 0 ? feeds[existingIdx] : null;

  const record = normalizePolicy({
    id,
    name: input.name.trim(),
    type: input.type,
    handleOrUrl,
    url: normalizeFeedUrl(input.type, handleOrUrl, input.url),
    town: (input.town ?? existing?.town ?? 'Cornwall').trim() || 'Cornwall',
    category: input.category ?? existing?.category ?? 'community',
    enabled: input.enabled ?? existing?.enabled ?? true,
    policy: input.policy ?? existing?.policy,
    autoApprove: input.autoApprove ?? existing?.autoApprove ?? false,
    ...(input.notes !== undefined
      ? { notes: input.notes.trim() }
      : existing?.notes
        ? { notes: existing.notes }
        : {}),
    lastCheckedAt: existing?.lastCheckedAt ?? null,
    lastFoundCount: existing?.lastFoundCount ?? 0,
    createdAt: existing?.createdAt ?? nowIso,
    updatedAt: nowIso,
  });

  const next =
    existingIdx >= 0
      ? feeds.map((f, i) => (i === existingIdx ? record : f))
      : [...feeds, record];
  await saveFollowedFeeds(next);
  return record;
}

export async function updateFollowedFeed(
  id: string,
  patch: UpdateFollowedFeedInput,
): Promise<FollowedFeedRecord | null> {
  const feeds = await listFollowedFeeds();
  const idx = feeds.findIndex((f) => f.id === id);
  if (idx < 0) return null;

  const current = feeds[idx];
  const nextType = patch.type ?? current.type;
  const nextHandle =
    patch.handleOrUrl !== undefined ? patch.handleOrUrl.trim() : current.handleOrUrl;

  const updated = normalizePolicy({
    ...current,
    ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
    type: nextType,
    handleOrUrl: nextHandle,
    url:
      patch.url !== undefined
        ? patch.url.trim()
        : patch.handleOrUrl !== undefined || patch.type !== undefined
          ? normalizeFeedUrl(nextType, nextHandle)
          : current.url,
    ...(patch.town !== undefined ? { town: patch.town.trim() } : {}),
    ...(patch.category !== undefined ? { category: patch.category } : {}),
    ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
    ...(patch.policy !== undefined ? { policy: patch.policy } : {}),
    ...(patch.autoApprove !== undefined ? { autoApprove: patch.autoApprove } : {}),
    updatedAt: new Date().toISOString(),
  });

  if (patch.notes === null) {
    delete updated.notes;
  } else if (patch.notes !== undefined) {
    updated.notes = patch.notes.trim();
  }

  const next = feeds.map((f, i) => (i === idx ? updated : f));
  await saveFollowedFeeds(next);
  return updated;
}

export async function deleteFollowedFeed(id: string): Promise<boolean> {
  const feeds = await listFollowedFeeds();
  const next = feeds.filter((f) => f.id !== id);
  if (next.length === feeds.length) return false;
  await saveFollowedFeeds(next);
  return true;
}

// --- ICS Feed Generation (RFC 5545) ---

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r\n/g, '\\n')
    .replace(/\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function formatUtcTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  }
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function addDaysYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}${mm}${dd}`;
}

function parseStartTime24(timeStr: string): { hour: number; minute: number } | null {
  const trimmed = timeStr.trim();
  if (!trimmed || /all[\s-]*day|tba|various/i.test(trimmed)) return null;

  const amPmMatch = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i.exec(trimmed);
  if (amPmMatch) {
    let hour = Number(amPmMatch[1]);
    const minute = Number(amPmMatch[2] ?? '0');
    const meridiem = amPmMatch[3].toLowerCase();
    if (hour < 1 || hour > 12 || minute < 0 || minute > 59) return null;
    if (meridiem === 'pm' && hour !== 12) hour += 12;
    if (meridiem === 'am' && hour === 12) hour = 0;
    return { hour, minute };
  }

  const milMatch = /^([01]?\d|2[0-3]):([0-5]\d)\b/.exec(trimmed);
  if (milMatch) {
    return { hour: Number(milMatch[1]), minute: Number(milMatch[2]) };
  }

  return null;
}

// Reader-only outings have no persisted edit timestamps. Use the public
// edition's timestamp so repeated subscription reads are stable.
type IcsEvent = Pick<CalendarEventRecord,
  'id' | 'date' | 'endDate' | 'time' | 'title' | 'summary' | 'sourceLabel' | 'location' | 'url'> &
  Partial<Pick<CalendarEventRecord, 'createdAt' | 'updatedAt'>> & { category: string };

export function generateIcsFeed(
  events: IcsEvent[],
  calendarName = `${DISPATCH_NAME} — Community Calendar`,
  publishedAt = new Date().toISOString(),
): string {
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:-//${DISPATCH_NAME}//Community Calendar//EN`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(calendarName)}`,
    'X-WR-TIMEZONE:America/New_York',
  ];

  const validDateRe = /^\d{4}-\d{2}-\d{2}$/;

  for (const ev of sortEvents(events)) {
    if (!validDateRe.test(ev.date)) continue;

    const ymdCompact = ev.date.replace(/-/g, '');
    const parsedTime = parseStartTime24(ev.time);
    const descriptionParts = [ev.summary, ev.sourceLabel ? `Source: ${ev.sourceLabel}` : '']
      .filter(Boolean)
      .join('\n\n');

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${ev.id}@cornwalldispatch.com`);
    lines.push(`DTSTAMP:${formatUtcTimestamp(ev.updatedAt || ev.createdAt || publishedAt)}`);

    if (parsedTime) {
      const hh = String(parsedTime.hour).padStart(2, '0');
      const mm = String(parsedTime.minute).padStart(2, '0');
      const endHour = (parsedTime.hour + 1) % 24;
      const endYmd =
        parsedTime.hour === 23 ? addDaysYmd(ev.date, 1) : ymdCompact;
      const endHh = String(endHour).padStart(2, '0');
      lines.push(`DTSTART;TZID=America/New_York:${ymdCompact}T${hh}${mm}00`);
      lines.push(`DTEND;TZID=America/New_York:${endYmd}T${endHh}${mm}00`);
    } else {
      const endDate =
        ev.endDate && validDateRe.test(ev.endDate) ? ev.endDate : ev.date;
      lines.push(`DTSTART;VALUE=DATE:${ymdCompact}`);
      lines.push(`DTEND;VALUE=DATE:${addDaysYmd(endDate, 1)}`);
    }

    lines.push(`SUMMARY:${escapeIcsText(ev.title)}`);
    if (ev.location) {
      lines.push(`LOCATION:${escapeIcsText(ev.location)}`);
    }
    if (descriptionParts) {
      lines.push(`DESCRIPTION:${escapeIcsText(descriptionParts)}`);
    }
    if (ev.url) {
      lines.push(`URL:${ev.url}`);
    }
    lines.push(`CATEGORIES:${ev.category.toUpperCase()}`);
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}
