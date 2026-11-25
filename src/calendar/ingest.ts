import { getCornwallClock, isMohawkWindowOpen } from '../seasonal.js';
import { getChronicleDigestWithMeta } from '../sources/chronicle.js';
import { parallelChatJson, postParallelJson } from '../sources/parallel.js';
import {
  computeEventId,
  listCalendarEvents,
  saveCalendarEvents,
  saveCalendarIngestMeta,
} from './store.js';
import type {
  CalendarEventCategory,
  CalendarEventRecord,
  CalendarEventSource,
  CalendarIngestMeta,
  CalendarIngestResult,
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

const MOHAWK_URL = 'https://www.mohawkmtn.com/snow-report/';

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
}

function inferCategory(text: string): CalendarEventCategory {
  const lower = text.toLowerCase();
  if (/library|book|author|storytime|cornwall library/.test(lower)) return 'library';
  if (/selectmen|planning|zoning|town hall|budget|hearing|board of/.test(lower)) return 'town';
  if (/school|region 1|housatonic valley|ccs|pto/.test(lower)) return 'school';
  if (/trail|hike|conservation|river|ski|mohawk|bird|walk|outdoor/.test(lower)) return 'outdoors';
  if (/art|gallery|concert|music|theater|film|exhibit|craft/.test(lower)) return 'arts';
  if (/market|shop|farm|store|business|cafe/.test(lower)) return 'business';
  return 'community';
}

function isIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value.trim());
}

function sanitizeCategory(raw: unknown, fallbackText: string): CalendarEventCategory {
  if (typeof raw === 'string' && VALID_CATEGORIES.has(raw as CalendarEventCategory)) {
    return raw as CalendarEventCategory;
  }
  return inferCategory(fallbackText);
}

async function gatherParallelCalendarCandidates(
  dateIso: string,
  urls: string[],
): Promise<{
  candidates: ExtractedEventCandidate[];
  sourcesUsed: string[];
  errors: string[];
}> {
  const parallelKey = process.env.PARALLEL_API_KEY?.trim();
  if (!parallelKey) {
    return { candidates: [], sourcesUsed: [], errors: [] };
  }

  const sourcesUsed: string[] = [];
  const errors: string[] = [];

  const extractObjective = `Extract upcoming dated community events, meetings, library programs, school dates, and local happenings in Cornwall, CT on or after ${dateIso}.`;
  const searchObjective = `Find upcoming dated events, town meetings, library programs, and community gatherings in Cornwall, Connecticut and Region 1 Schools on or after ${dateIso}.`;

  const [extractRes, searchRes] = await Promise.all([
    postParallelJson<{
      results?: Array<{ url?: string; title?: string; excerpts?: unknown[] }>;
    }>(
      '/v1/extract',
      {
        urls,
        objective: extractObjective,
        search_queries: [
          'upcoming events calendar schedule dates Cornwall CT',
          'library programs town meetings public hearings',
        ],
        advanced_settings: {
          excerpt_settings: { max_chars_per_result: 3500 },
          fetch_policy: { max_age_seconds: 3600, timeout_seconds: 8 },
          full_content: false,
        },
      },
      parallelKey,
      12_000,
    ),
    postParallelJson<{
      results?: Array<{ url?: string; title?: string; excerpts?: unknown[] }>;
    }>(
      '/v1/search',
      {
        objective: searchObjective,
        search_queries: [
          'Cornwall CT upcoming events calendar',
          'Cornwall Library CT events',
          'Town of Cornwall CT meetings calendar',
        ],
        mode: 'fast',
        advanced_settings: { max_results: 6 },
      },
      parallelKey,
      9_000,
    ),
  ]);

  const evidenceBlocks: string[] = [];

  if (extractRes?.results?.length) {
    sourcesUsed.push('parallel-extract');
    for (const item of extractRes.results) {
      const excerpts = Array.isArray(item.excerpts)
        ? item.excerpts.map((e) => String(e ?? '').trim()).filter(Boolean)
        : [];
      if (excerpts.length > 0) {
        evidenceBlocks.push(
          `[EXTRACT] ${item.title ?? item.url ?? 'Local Page'} (${item.url ?? ''})\n${excerpts.join('\n')}`,
        );
      }
    }
  } else {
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
  } else {
    errors.push('parallel-search returned no results');
  }

  if (evidenceBlocks.length === 0) {
    return { candidates: [], sourcesUsed, errors };
  }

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
      sourceType: 'parallel-extract' | 'parallel-search';
      sourceLabel: string;
      isMajor: boolean;
    }>;
  }>({
    systemPrompt:
      'You extract verified upcoming local events for Cornwall, Connecticut. Only include events with a concrete YYYY-MM-DD date on or after the reference date. Do not invent dates or events.',
    userPrompt: `Reference date: ${dateIso}\n\nExtract upcoming Cornwall, CT events from the evidence below:\n\n${evidenceBlocks.join('\n\n---\n\n').slice(0, 14_000)}`,
    schemaName: 'cornwall_calendar_events',
    model: 'lite',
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
                enum: ['parallel-extract', 'parallel-search'],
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
  for (const ev of structured.events) {
    if (!isIsoDate(ev.date) || !ev.title?.trim()) continue;
    candidates.push({
      date: ev.date.trim(),
      ...(ev.endDate && isIsoDate(ev.endDate) ? { endDate: ev.endDate.trim() } : {}),
      time: ev.time?.trim() || 'TBA',
      title: ev.title.trim(),
      location: ev.location?.trim() || 'Cornwall, CT',
      summary: ev.summary?.trim() || '',
      ...(ev.url?.trim() ? { url: ev.url.trim() } : {}),
      category: sanitizeCategory(ev.category, `${ev.title} ${ev.location} ${ev.summary}`),
      source: ev.sourceType === 'parallel-search' ? 'parallel-search' : 'parallel-extract',
      sourceLabel: ev.sourceLabel?.trim() || 'Parallel Web',
      isMajor: Boolean(ev.isMajor),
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

  const urls = isMohawkWindowOpen(clock)
    ? [...CORNWALL_CORE_URLS, MOHAWK_URL]
    : CORNWALL_CORE_URLS;

  const [chronicleTrace, parallelResult, existingEvents] = await Promise.all([
    getChronicleDigestWithMeta(options?.requestOrigin, Boolean(options?.forceRefresh)),
    gatherParallelCalendarCandidates(clock.dateIso, urls),
    listCalendarEvents(),
  ]);

  const sourcesUsed = new Set<string>(parallelResult.sourcesUsed);
  const errors = [...parallelResult.errors];
  const candidates: ExtractedEventCandidate[] = [];

  const digest = chronicleTrace.digest;
  if (digest) {
    sourcesUsed.add('chronicle');
    const issueLabel = digest.issueLabel || 'Cornwall Chronicle';

    for (const ev of digest.events ?? []) {
      if (!isIsoDate(ev.date) || !ev.title?.trim()) continue;
      candidates.push({
        date: ev.date.trim(),
        time: ev.time?.trim() || 'TBA',
        title: ev.title.trim(),
        location: ev.location?.trim() || 'Cornwall, CT',
        summary: ev.summary?.trim() || '',
        url: digest.pdfUrl || undefined,
        category: inferCategory(`${ev.title} ${ev.location} ${ev.summary}`),
        source: 'chronicle',
        sourceLabel: issueLabel,
        isMajor: Boolean(ev.isMajor),
      });
    }

    for (const brief of digest.briefs ?? []) {
      if (brief.isRetrospective || !brief.eventDate || !isIsoDate(brief.eventDate)) continue;
      if (!brief.headline?.trim()) continue;
      candidates.push({
        date: brief.eventDate.trim(),
        time: 'TBA',
        title: brief.headline.trim(),
        location: 'Cornwall, CT',
        summary: brief.detail?.trim() || '',
        url: digest.pdfUrl || undefined,
        category: inferCategory(`${brief.headline} ${brief.detail}`),
        source: 'chronicle',
        sourceLabel: issueLabel,
        isMajor: false,
      });
    }
  } else {
    errors.push('chronicle digest unavailable');
  }

  candidates.push(...parallelResult.candidates);

  // Deduplicate candidates by deterministic id, preferring chronicle > parallel-extract > parallel-search
  const sourceRank: Record<CalendarEventSource, number> = {
    manual: 4,
    chronicle: 3,
    'parallel-extract': 2,
    'parallel-search': 1,
  };
  const deduped = new Map<string, ExtractedEventCandidate>();
  for (const cand of candidates) {
    const id = computeEventId(cand.date, cand.title);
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

  for (const [id, cand] of deduped.entries()) {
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
        status: 'pending',
        pinToTrmnl: false,
        excludeFromTrmnl: false,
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
      // Preserve all human-edited fields; only refresh lastSeenAt
      byId.set(id, {
        ...existing,
        lastSeenAt: nowIso,
      });
      preservedHumanEdits += 1;
      continue;
    }

    byId.set(id, {
      ...existing,
      ...(cand.endDate ? { endDate: cand.endDate } : {}),
      time: cand.time || existing.time,
      location: cand.location || existing.location,
      summary: cand.summary || existing.summary,
      ...(cand.url ? { url: cand.url } : {}),
      category: cand.category,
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

  const meta: CalendarIngestMeta = {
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
