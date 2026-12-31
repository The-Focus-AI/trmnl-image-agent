import { eventTime, isRoutineMeeting } from './listings.js';
import { instagramHandle, isChronicleWebFeed } from './default-sources.js';
import { domain, websiteMatcher } from './website-source.js';
import { getCornwallClock } from '../seasonal.js';
import { getChronicleDigestWithMeta } from '../sources/chronicle.js';
import {
  parallelChatJson,
  postParallelJson,
  requireParallelApiKey,
} from '../sources/parallel.js';
import {
  computeEventId,
  getCalendarIngestMeta,
  listCalendarEvents,
  listFollowedFeeds,
  saveCalendarEvents,
  saveCalendarIngestMeta,
  saveFollowedFeeds,
} from './store.js';
import type {
  CalendarEventCategory,
  CalendarEventRecord,
  CalendarEventSource,
  CalendarIngestMeta,
  CalendarIngestResult,
  FollowedFeedRecord,
} from './types.js';

export const CORNWALL_CORE_URLS = [
  'https://www.cornwallct.gov/',
  'https://cornwallct.org/',
  'https://cornwalllibrary.org/events/',
  'https://cornwalllibrary.org/',
  'https://cornwallconservationtrust.org/',
  'https://hughesmemorialunion.com/',
  'https://region1schools.org/',
];

const VALID_CATEGORIES: ReadonlySet<CalendarEventCategory> = new Set([
  'community',
  'library',
  'town',
  'school',
  'outdoors',
  'arts',
  'business',
]);

interface ExtractedEventCandidate {
  date: string;
  endDate?: string;
  time: string;
  title: string;
  location: string;
  summary: string;
  url?: string;
  category: CalendarEventCategory;
  source: CalendarEventSource;
  sourceLabel: string;
  isMajor: boolean;
  excludeFromTrmnl?: boolean;
  autoApprove: boolean;
  feedId?: string;
}

function inferCategory(text: string): CalendarEventCategory {
  const lower = text.toLowerCase();
  if (/library|book|author|storytime|cornwall library/.test(lower)) return 'library';
  if (/selectmen|planning|zoning|town hall|budget|hearing|board of|fire dept/.test(lower)) {
    return 'town';
  }
  if (/school|region 1|housatonic valley|ccs|pto/.test(lower)) return 'school';
  if (/trail|hike|conservation|river|ski|mohawk|bird|walk|outdoor|ebike/.test(lower)) {
    return 'outdoors';
  }
  if (/art|gallery|concert|music|theater|film|exhibit|craft|pottery|playhouse/.test(lower)) {
    return 'arts';
  }
  if (/market|shop|farm|store|business|cafe|chocolate|inn|brunch/.test(lower)) return 'business';
  return 'community';
}

function isIsoDate(value: string): boolean {
  const date = value?.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const utc = new Date(date + 'T00:00:00Z');
  return Number.isFinite(utc.getTime()) && utc.toISOString().startsWith(date);
}

function sanitizeCategory(raw: unknown, fallbackText: string): CalendarEventCategory {
  if (typeof raw === 'string' && VALID_CATEGORIES.has(raw as CalendarEventCategory)) {
    return raw as CalendarEventCategory;
  }
  return inferCategory(fallbackText);
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

function matchFeedForCandidate(
  ev: { url?: string; sourceLabel?: string; sourceType?: string },
  feeds: FollowedFeedRecord[],
  matchWebsite: ReturnType<typeof websiteMatcher>,
): FollowedFeedRecord | undefined {
  const evUrl = (ev.url ?? '').trim();
  const link = URL.parse(evUrl);
  const evHost = domain(link);
  const evLabel = (ev.sourceLabel ?? '').toLowerCase();
  // A regional post can mention a trusted local publication or event host.
  // Its title and URL slug convey no publishing authority.
  const candidates = feeds.filter(feed => !evHost || domain(URL.parse(feed.url)) === evHost);
  if (evHost === 'instagram.com' || ev.sourceType === 'instagram') {
    const profiles = candidates.filter(f => f.type === 'instagram');
    const handle = instagramHandle(evUrl) ?? instagramHandle(evLabel) ??
      /^@([a-z0-9._]{1,30})(?=\s|$)/.exec(evLabel)?.[1];
    if (handle) return profiles.find(f => instagramHandle(f.url) === handle);
    return profiles.find(f => f.name.toLowerCase() === evLabel);
  }
  if (evHost === 'facebook.com' || ev.sourceType === 'facebook') {
    return candidates.find(f => f.type === 'facebook' &&
      (f.name.toLowerCase() === evLabel || evUrl.toLowerCase() === f.url.toLowerCase()));
  }
  return evHost ? matchWebsite(link) : candidates.find(f => f.type === 'website' && f.name.toLowerCase() === evLabel);
}

function buildSocialSearchQueries(
  igFeeds: FollowedFeedRecord[],
  fbFeeds: FollowedFeedRecord[],
): string[] {
  const queries = [
    'Cornwall CT upcoming events calendar town library',
    'West Cornwall Cornwall Bridge CT market events gallery live music',
  ];

  if (igFeeds.length > 0) {
    const igTerms = igFeeds
      .slice(0, 6)
      .map((f) => f.name)
      .join(' OR ');
    queries.push(`(${igTerms}) Cornwall CT upcoming events OR hours OR special`);
  }

  if (fbFeeds.length > 0) {
    const fbTerms = fbFeeds
      .slice(0, 5)
      .map((f) => f.name.replace(/\s*\(Facebook\)\s*/i, ''))
      .join(' OR ');
    queries.push(`(${fbTerms}) Cornwall CT event schedule`);
  }

  return queries.slice(0, 4);
}

async function gatherParallelCalendarCandidates(
  dateIso: string,
  feeds: FollowedFeedRecord[],
): Promise<{
  candidates: ExtractedEventCandidate[];
  sourcesUsed: string[];
  errors: string[];
}> {
  const parallelKey = requireParallelApiKey();

  const enabledFeeds = feeds.filter(f => f.enabled && f.policy !== 'monitor');
  const websiteFeeds = enabledFeeds.filter((f) => f.type === 'website' && !isChronicleWebFeed(f));
  const igFeeds = enabledFeeds.filter((f) => f.type === 'instagram');
  const fbFeeds = enabledFeeds.filter((f) => f.type === 'facebook');

  const urls = websiteFeeds.map((f) => f.url).filter(Boolean);
  const urlBatches = chunkArray(urls, 8);

  const sourcesUsed: string[] = [];
  const errors: string[] = [];
  const evidenceBlocks: string[] = [];

  const extractObjective = `Extract upcoming dated community events, meetings, library programs, school dates, gallery openings, farmstand hours, and local happenings in Cornwall, West Cornwall, Cornwall Bridge, and Region 1 CT on or after ${dateIso}.`;
  const searchObjective = `Find upcoming dated events, town meetings, library programs, local shop specials, gallery openings, and community gatherings in Cornwall, Connecticut and nearby Region 1 towns on or after ${dateIso}.`;
  const searchQueries = buildSocialSearchQueries(igFeeds, fbFeeds);

  const extractPromises = urlBatches.map((batch) =>
    postParallelJson<{
      results?: Array<{ url?: string; title?: string; excerpts?: unknown[] }>;
    }>(
      '/v1/extract',
      {
        urls: batch,
        objective: extractObjective,
        search_queries: [
          'upcoming events calendar schedule dates Cornwall CT',
          'library programs town meetings gallery openings hours specials',
        ],
        advanced_settings: {
          excerpt_settings: { max_chars_per_result: 3500 },
          fetch_policy: { max_age_seconds: 3600, timeout_seconds: 10 },
          full_content: false,
        },
      },
      parallelKey,
      14_000,
    ),
  );

  const searchPromise =
    searchQueries.length > 0
      ? postParallelJson<{
          results?: Array<{ url?: string; title?: string; excerpts?: unknown[] }>;
        }>(
          '/v1/search',
          {
            objective: searchObjective,
            search_queries: searchQueries,
            mode: 'fast',
            advanced_settings: { max_results: 8 },
          },
          parallelKey,
          10_000,
        )
      : Promise.resolve(null);

  const [extractResponses, searchRes] = await Promise.all([
    Promise.all(extractPromises),
    searchPromise,
  ]);

  let extractHitCount = 0;
  for (const extractRes of extractResponses) {
    if (!extractRes?.results?.length) continue;
    for (const item of extractRes.results) {
      const excerpts = Array.isArray(item.excerpts)
        ? item.excerpts.map((e) => String(e ?? '').trim()).filter(Boolean)
        : [];
      if (excerpts.length > 0) {
        extractHitCount += 1;
        evidenceBlocks.push(
          `[EXTRACT] ${item.title ?? item.url ?? 'Local Page'} (${item.url ?? ''})\n${excerpts.join('\n')}`,
        );
      }
    }
  }
  if (extractHitCount > 0) {
    sourcesUsed.push('parallel-extract');
  } else if (urlBatches.length > 0) {
    errors.push('parallel-extract returned no results');
  }

  if (searchRes?.results?.length) {
    sourcesUsed.push('parallel-search');
    for (const item of searchRes.results) {
      const excerpts = Array.isArray(item.excerpts)
        ? item.excerpts.map((e) => String(e ?? '').trim()).filter(Boolean)
        : [];
      if (excerpts.length > 0) {
        evidenceBlocks.push(
          `[SEARCH] ${item.title ?? item.url ?? 'Search Hit'} (${item.url ?? ''})\n${excerpts.join('\n')}`,
        );
      }
    }
  } else if (searchQueries.length > 0) {
    errors.push('parallel-search returned no results');
  }

  if (evidenceBlocks.length === 0) {
    return { candidates: [], sourcesUsed, errors };
  }

  const followedSummary = enabledFeeds
    .filter((f) => f.type === 'instagram' || f.type === 'facebook')
    .map((f) => `${f.name} (${f.type}: ${f.handleOrUrl})`)
    .join(', ');

  const structured = await parallelChatJson<{
    events: Array<{
      date: string;
      endDate?: string;
      time: string;
      title: string;
      location: string;
      summary: string;
      url?: string;
      category: CalendarEventCategory;
      sourceType: 'parallel-extract' | 'parallel-search' | 'instagram' | 'facebook';
      sourceLabel: string;
      isMajor: boolean;
    }>;
  }>({
    systemPrompt:
      'You extract verified upcoming local events for Cornwall, Connecticut and nearby Region 1 towns. Only include events with a concrete YYYY-MM-DD date on or after the reference date. Do not invent dates or events. Tag sourceType as instagram or facebook when the evidence comes from an Instagram account or Facebook page.',
    userPrompt: `Reference date: ${dateIso}\nFollowed social feeds: ${followedSummary || 'none'}\n\nExtract upcoming Cornwall-area events from the evidence below:\n\n${evidenceBlocks.join('\n\n---\n\n').slice(0, 14_000)}`,
    schemaName: 'cornwall_calendar_events',
    model: 'speed',
    timeoutMs: 18_000,
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['events'],
      properties: {
        events: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: [
              'date',
              'time',
              'title',
              'location',
              'summary',
              'category',
              'sourceType',
              'sourceLabel',
              'isMajor',
            ],
            properties: {
              date: { type: 'string' },
              endDate: { type: 'string' },
              time: { type: 'string' },
              title: { type: 'string' },
              location: { type: 'string' },
              summary: { type: 'string' },
              url: { type: 'string' },
              category: {
                type: 'string',
                enum: ['community', 'library', 'town', 'school', 'outdoors', 'arts', 'business'],
              },
              sourceType: {
                type: 'string',
                enum: ['parallel-extract', 'parallel-search', 'instagram', 'facebook'],
              },
              sourceLabel: { type: 'string' },
              isMajor: { type: 'boolean' },
            },
          },
        },
      },
    },
  });

  if (!structured?.events) {
    errors.push('parallelChatJson event extraction returned null');
    return { candidates: [], sourcesUsed, errors };
  }

  const candidates: ExtractedEventCandidate[] = [];
  const matchWebsite = websiteMatcher(feeds.filter(f => !isChronicleWebFeed(f)));
  for (const ev of structured.events) {
    if (!isIsoDate(ev.date) || !ev.title?.trim()) continue;
    const trimmedDate = ev.date.trim();
    if (trimmedDate < dateIso) continue;

    const matchedFeed = matchFeedForCandidate(ev, feeds, matchWebsite);
    // Parallel search can rediscover a suppressed or monitored site.
    if (matchedFeed && (!matchedFeed.enabled || matchedFeed.policy === 'monitor')) continue;
    let source: CalendarEventSource = 'parallel-extract';
    if (ev.sourceType === 'instagram' || matchedFeed?.type === 'instagram') {
      source = 'instagram';
    } else if (ev.sourceType === 'facebook' || matchedFeed?.type === 'facebook') {
      source = 'facebook';
    } else if (ev.sourceType === 'parallel-search') {
      source = 'parallel-search';
    }

    candidates.push({
      date: trimmedDate,
      ...(ev.endDate && isIsoDate(ev.endDate) ? { endDate: ev.endDate.trim() } : {}),
      time: ev.time?.trim() || 'TBA',
      title: ev.title.trim(),
      location: ev.location?.trim() || 'Cornwall, CT',
      summary: ev.summary?.trim() || '',
      ...(ev.url?.trim()
        ? { url: ev.url.trim() }
        : matchedFeed?.url
          ? { url: matchedFeed.url }
          : {}),
      category: sanitizeCategory(ev.category, `${ev.title} ${ev.location} ${ev.summary}`),
      source,
      sourceLabel: ev.sourceLabel?.trim() || matchedFeed?.name || 'Parallel Web',
      isMajor: Boolean(ev.isMajor),
      autoApprove: Boolean(matchedFeed?.autoApprove),
      ...(matchedFeed ? { feedId: matchedFeed.id } : {}),
    });
  }

  return { candidates, sourcesUsed, errors };
}

export async function ingestWeeklyCalendar(options?: {
  requestOrigin?: string;
  forceRefresh?: boolean;
  trigger?: 'manual' | 'cron' | 'auto';
  now?: Date;
}): Promise<CalendarIngestResult> {
  const now = options?.now ?? new Date();
  const nowIso = now.toISOString();
  const clock = getCornwallClock(now);
  const trigger = options?.trigger ?? 'manual';

  const [allFeeds, existingEvents] = await Promise.all([
    listFollowedFeeds(),
    listCalendarEvents(),
  ]);
  const chronicleFeed = allFeeds.find((f) => f.type === 'chronicle' && f.enabled && f.policy !== 'monitor');

  const [chronicleTrace, parallelResult] = await Promise.all([
    chronicleFeed
      ? getChronicleDigestWithMeta(options?.requestOrigin, Boolean(options?.forceRefresh))
      : Promise.resolve(null),
    gatherParallelCalendarCandidates(clock.dateIso, allFeeds),
  ]);

  const sourcesUsed = new Set<string>(parallelResult.sourcesUsed);
  const errors = [...parallelResult.errors];
  const candidates: ExtractedEventCandidate[] = [];

  const digest = chronicleTrace?.digest ?? null;
  if (chronicleFeed && digest) {
    sourcesUsed.add('chronicle');
    errors.push(...(digest.calendarWarnings ?? []));
    const issueLabel = digest.issueLabel || 'Cornwall Chronicle';

    for (const ev of digest.events ?? []) {
      if (!isIsoDate(ev.date) || !ev.title?.trim()) continue;
      if (ev.date.trim() < clock.dateIso) continue;
      candidates.push({
        date: ev.date.trim(),
        time: ev.time?.trim() || 'TBA',
        title: ev.title.trim(),
        location: ev.location?.trim() || 'Cornwall, CT',
        summary: ev.summary?.trim() || '',
        url: digest.pdfUrl || chronicleFeed.url,
        category: inferCategory(`${ev.title} ${ev.location} ${ev.summary}`),
        source: 'chronicle',
        sourceLabel: issueLabel,
        isMajor: Boolean(ev.isMajor),
        excludeFromTrmnl: ev.excludeFromTrmnl,
        autoApprove: chronicleFeed.autoApprove,
        feedId: chronicleFeed.id,
      });
    }

    for (const brief of digest.briefs ?? []) {
      if (brief.isRetrospective || !brief.eventDate || !isIsoDate(brief.eventDate)) continue;
      if (brief.eventDate.trim() < clock.dateIso || !brief.headline?.trim()) continue;
      candidates.push({
        date: brief.eventDate.trim(),
        time: 'TBA',
        title: brief.headline.trim(),
        location: 'Cornwall, CT',
        summary: brief.detail?.trim() || '',
        url: digest.pdfUrl || chronicleFeed.url,
        category: inferCategory(`${brief.headline} ${brief.detail}`),
        source: 'chronicle',
        sourceLabel: issueLabel,
        isMajor: false,
        autoApprove: chronicleFeed.autoApprove,
        feedId: chronicleFeed.id,
      });
    }
  } else if (chronicleFeed) {
    errors.push('chronicle digest unavailable');
  }

  candidates.push(...parallelResult.candidates);

  // Deduplicate candidates by deterministic id, preferring manual > chronicle > parallel-extract > instagram/facebook > parallel-search
  const sourceRank: Record<CalendarEventSource, number> = {
    manual: 5,
    cornwallct: 4,
    chronicle: 4,
    'parallel-extract': 3,
    instagram: 2,
    facebook: 2,
    'parallel-search': 1,
  };
  const deduped = new Map<string, ExtractedEventCandidate>();
  for (const cand of candidates) {
    let id = computeEventId(cand.date, cand.title);
    const first = deduped.get(id);
    // Keep the existing event ID for the first occurrence. Only a second,
    // explicitly timed session in the same issue needs a distinct ID.
    if (first?.source === 'chronicle' && cand.source === 'chronicle') {
      const [a, b] = [eventTime(first.time), eventTime(cand.time)];
      if (a !== undefined && b !== undefined && a !== b) id = computeEventId(cand.date, cand.title + ' ' + b);
    }
    if (cand.excludeFromTrmnl || isRoutineMeeting(cand.title)) {
      cand.excludeFromTrmnl = true;
      cand.isMajor = false;
      cand.category = 'town';
    }
    const prev = deduped.get(id);
    if (!prev || sourceRank[cand.source] > sourceRank[prev.source]) {
      deduped.set(id, cand);
    }
  }

  const byId = new Map<string, CalendarEventRecord>(
    existingEvents.map((ev) => [ev.id, ev]),
  );

  let addedCount = 0;
  let updatedCount = 0;
  let preservedHumanEdits = 0;
  const feedHitCounts = new Map<string, number>();
  // A feed may have been suppressed or moved to review during extraction.
  const latest = new Map((await listFollowedFeeds()).map(feed => [feed.id, feed]));

  for (const [id, cand] of deduped.entries()) {
    const feed = cand.feedId ? latest.get(cand.feedId) : undefined;
    if (cand.feedId && (!feed?.enabled || feed.policy === 'monitor')) continue;
    const approved = cand.autoApprove && feed?.autoApprove && feed.policy === 'local';
    if (cand.feedId) {
      feedHitCounts.set(cand.feedId, (feedHitCounts.get(cand.feedId) ?? 0) + 1);
    }

    const existing = byId.get(id);
    if (!existing) {
      byId.set(id, {
        id,
        date: cand.date,
        ...(cand.endDate ? { endDate: cand.endDate } : {}),
        time: cand.time,
        title: cand.title,
        location: cand.location,
        summary: cand.summary,
        ...(cand.url ? { url: cand.url } : {}),
        category: cand.category,
        source: cand.source,
        sourceLabel: cand.sourceLabel,
        status: approved ? 'approved' : 'pending',
        pinToTrmnl: false,
        excludeFromTrmnl: Boolean(cand.excludeFromTrmnl),
        isMajor: cand.isMajor,
        editedByHuman: false,
        createdAt: nowIso,
        updatedAt: nowIso,
        lastSeenAt: nowIso,
      });
      addedCount += 1;
      continue;
    }

    if (existing.editedByHuman) {
      byId.set(id, {
        ...existing,
        lastSeenAt: nowIso,
      });
      preservedHumanEdits += 1;
      continue;
    }

    // Review-only evidence cannot replace previously published copy in place.
    if (!approved && existing.status === 'approved') continue;
    byId.set(id, {
      ...existing,
      ...(cand.endDate ? { endDate: cand.endDate } : {}),
      time: cand.time || existing.time,
      location: cand.location || existing.location,
      summary: cand.summary || existing.summary,
      ...(cand.url ? { url: cand.url } : {}),
      category: cand.category,
      excludeFromTrmnl: existing.excludeFromTrmnl || Boolean(cand.excludeFromTrmnl),
      source: cand.source,
      sourceLabel: cand.sourceLabel,
      isMajor: cand.isMajor,
      updatedAt: nowIso,
      lastSeenAt: nowIso,
    });
    updatedCount += 1;
  }

  const mergedEvents = Array.from(byId.values());
  await saveCalendarEvents(mergedEvents);

  const updatedFeeds = (await listFollowedFeeds()).map((feed) => {
    if (!feed.enabled || feed.policy === 'monitor') return feed;
    const found = feedHitCounts.get(feed.id) ?? 0;
    return {
      ...feed,
      lastCheckedAt: nowIso,
      lastFoundCount: found,
      updatedAt: nowIso,
    };
  });
  await saveFollowedFeeds(updatedFeeds);

  const { lastTownSyncAt } = await getCalendarIngestMeta();
  const meta: CalendarIngestMeta = {
    ...(lastTownSyncAt && { lastTownSyncAt }),
    lastIngestedAt: nowIso,
    lastTrigger: trigger,
    chronicleIssue: digest?.issueLabel ?? null,
    totalEvents: mergedEvents.length,
    addedCount,
    updatedCount,
    preservedHumanEdits,
    sourcesUsed: Array.from(sourcesUsed),
    errors,
  };
  await saveCalendarIngestMeta(meta);

  return { meta, events: mergedEvents };
}
