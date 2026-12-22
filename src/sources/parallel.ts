import {
  defaultArchetypeForDaypart,
  isMohawkWindowOpen,
  type LocalClock,
} from '../seasonal.js';
import type {
  ArchetypeId,
  ChronicleDigest,
  Daypart,
  DecisionRoutingResult,
  EligibleSeasonalCandidate,
  ParallelExtractedPage,
  ParallelExtractFailure,
  ParallelExtractTrace,
  ParallelSearchHit,
  ParallelSearchTrace,
  RiverData,
  SeasonalWindowId,
  WeatherData,
  WebEvidenceSnippet,
} from '../types.js';

const PARALLEL_BASE = 'https://api.parallel.ai';

const CORNWALL_CORE_URLS = [
  'https://www.cornwallct.gov/',
  'https://cornwallct.org/',
  'https://cornwalllibrary.org/events/',
  'https://cornwalllibrary.org/',
  'https://cornwallconservationtrust.org/',
  'https://hughesmemorialunion.com/',
  'https://region1schools.org/',
];

const MOHAWK_URL = 'https://www.mohawkmtn.com/snow-report/';

let chatUsesBearer = false;
let habitatFetch: typeof fetch | undefined;

// The Habitat is a separate local process. Its proxy adds authorization
// upstream, so the Dispatch never constructs a credential for that path.
export function configureHabitatTransport(transport?: typeof fetch): void {
  habitatFetch = transport;
}

export class ParallelRequiredError extends Error {
  constructor(
    message = "Start the Gaia-backed app with 'mise run habitat' or configure PARALLEL_API_KEY for standalone use.",
  ) {
    super(message);
    this.name = 'ParallelRequiredError';
  }
}

export function requireParallelApiKey(): string | typeof fetch {
  if (habitatFetch) return habitatFetch;
  const apiKey = process.env.PARALLEL_API_KEY?.trim();
  if (!apiKey) {
    throw new ParallelRequiredError();
  }
  return apiKey;
}

export async function postParallelJson<T>(
  path: string,
  body: Record<string, unknown>,
  apiKey: string | typeof fetch,
  timeoutMs = 10_000,
): Promise<T> {
  if (typeof apiKey === 'function') {
    const response = await apiKey(PARALLEL_BASE + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`Parallel ${path} failed with HTTP ${response.status}`);
    }
    return await response.json() as T;
  }
  const isChat = path.includes('/chat/completions');
  const preferBearer = isChat && (chatUsesBearer || apiKey.startsWith('pak_'));
  const serializedBody = JSON.stringify(body);

  const attemptFetch = async (useBearer: boolean): Promise<Response> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(`${PARALLEL_BASE}${path}`, {
        method: 'POST',
        headers: useBearer
          ? {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${apiKey}`,
            }
          : {
              'Content-Type': 'application/json',
              'x-api-key': apiKey,
            },
        body: serializedBody,
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  };

  let res: Response;
  try {
    res = await attemptFetch(preferBearer);

    // Accommodate pak_* or key-type auth differences with a fresh timeout budget
    if (res.status === 401 && isChat) {
      const nextUseBearer = !preferBearer;
      res = await attemptFetch(nextUseBearer);
      if (res.ok) {
        chatUsesBearer = nextUseBearer;
      }
    }
  } catch (err) {
    const reason =
      err instanceof Error && err.name === 'AbortError'
        ? `timed out after ${timeoutMs}ms`
        : err instanceof Error
          ? err.message
          : String(err);
    throw new Error(`Parallel ${path} request failed: ${reason}`);
  }

  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Parallel ${path} failed with HTTP ${res.status}: ${txt.slice(0, 240)}`);
  }

  return (await res.json()) as T;
}

export async function parallelChatJson<T>(params: {
  systemPrompt: string;
  userPrompt: string;
  schemaName: string;
  schema: Record<string, unknown>;
  model?: 'speed' | 'lite' | 'base' | 'core';
  timeoutMs?: number;
}): Promise<T> {
  const apiKey = requireParallelApiKey();

  const {
    systemPrompt,
    userPrompt,
    schemaName,
    schema,
    model = 'speed',
    timeoutMs = 22_000,
  } = params;

  const res = await postParallelJson<{
    choices?: Array<{ message?: { content?: string | null } }>;
  }>(
    '/v1beta/chat/completions',
    {
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: schemaName,
          strict: true,
          schema,
        },
      },
    },
    apiKey,
    timeoutMs,
  );

  const rawContent = res?.choices?.[0]?.message?.content;
  if (!rawContent) {
    throw new Error(`Parallel ${schemaName} returned empty message content`);
  }

  try {
    return JSON.parse(rawContent) as T;
  } catch (err) {
    throw new Error(
      `Parallel ${schemaName} returned invalid JSON: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

export async function gatherLiveLocalEvidenceDetailed(clock: LocalClock): Promise<{
  snippets: WebEvidenceSnippet[];
  extract: ParallelExtractTrace;
  search: ParallelSearchTrace;
}> {
  const urls = isMohawkWindowOpen(clock)
    ? [...CORNWALL_CORE_URLS, MOHAWK_URL]
    : CORNWALL_CORE_URLS;

  const extractObjective = `Extract current ${clock.dateIso} community announcements, upcoming events, library/market programs, school schedule alerts, and ski trail status for Cornwall, Connecticut.`;
  const searchObjective = `Find recent local community news, road/bridge notices, outdoor conditions, and cultural events in Cornwall CT, Region 1 Schools, and Litchfield County around ${clock.dateIso}. Exclude national politics and crime.`;
  const searchQueries = [
    'Cornwall CT news events announcements',
    'Region 1 schools Cornwall Consolidated Housatonic news',
    'West Cornwall Cornwall Bridge Litchfield County events',
  ];

  const parallelKey = requireParallelApiKey();

  const extractStart = Date.now();
  const searchStart = Date.now();
  const sessionId = `cornwall-dispatch-${clock.dateIso}-${clock.hour}`;

  const [extractOutcome, searchOutcome] = await Promise.all([
    postParallelJson<any>(
      '/v1/extract',
      {
        urls,
        objective: extractObjective,
        search_queries: [
          'Cornwall CT upcoming events calendar schedule',
          'community announcements notices closures library town hall',
          'trail conditions snow report market',
        ],
        session_id: sessionId,
        advanced_settings: {
          excerpt_settings: {
            max_chars_per_result: 3000,
          },
          fetch_policy: {
            max_age_seconds: 3600,
            timeout_seconds: 8,
          },
          full_content: false,
        },
      },
      parallelKey,
      11_000,
    ).then((res) => ({ res, elapsedMs: Date.now() - extractStart })),
    postParallelJson<any>(
      '/v1/search',
      {
        objective: searchObjective,
        search_queries: searchQueries,
        session_id: sessionId,
        mode: 'fast',
        advanced_settings: {
          max_results: 6,
        },
      },
      parallelKey,
      8000,
    ).then((res) => ({ res, elapsedMs: Date.now() - searchStart })),
  ]);

  const extractRes = extractOutcome.res;
  const searchRes = searchOutcome.res;

  const snippets: WebEvidenceSnippet[] = [];
  const extractedPages: ParallelExtractedPage[] = [];
  const failedResults: ParallelExtractFailure[] = [];

  for (const item of extractRes?.results ?? []) {
    const rawExcerpts: string[] = Array.isArray(item.excerpts)
      ? item.excerpts
          .map((e: unknown) => String(e ?? '').trim())
          .filter(Boolean)
      : [];
    const fullContentStr = item.full_content ? String(item.full_content).trim() : '';
    const pageUrl = String(item.url ?? '');
    const pageTitle = String(item.title ?? item.url ?? 'Local Cornwall Page');
    const publishedAt = item.publish_date ? String(item.publish_date) : undefined;

    extractedPages.push({
      url: pageUrl,
      title: pageTitle,
      publishedAt,
      excerpts: rawExcerpts,
      ...(fullContentStr ? { fullContentPreview: fullContentStr.slice(0, 2000) } : {}),
    });

    const excerpt =
      rawExcerpts.length > 0
        ? rawExcerpts.join(' ').slice(0, 500)
        : fullContentStr.slice(0, 500);
    if (excerpt.trim()) {
      snippets.push({
        source: 'parallel-extract',
        url: pageUrl,
        title: pageTitle,
        excerpt: excerpt.trim(),
        publishedAt,
      });
    }
  }

  for (const fail of extractRes?.errors ?? extractRes?.failed_results ?? []) {
    const statusSuffix = fail?.http_status_code ? ` (HTTP ${fail.http_status_code})` : '';
    failedResults.push({
      url: String(fail?.url ?? ''),
      error: `${String(fail?.error ?? fail?.error_type ?? 'Extraction failed')}${statusSuffix}`,
    });
  }

  const searchHits: ParallelSearchHit[] = [];
  for (const item of searchRes?.results ?? []) {
    const rawExcerpts: string[] = Array.isArray(item.excerpts)
      ? item.excerpts
          .map((e: unknown) => String(e ?? '').trim())
          .filter(Boolean)
      : [];
    const hitUrl = String(item.url ?? '');
    const hitTitle = String(item.title ?? 'Northwest Corner Dispatch');
    const publishedAt = item.publish_date ? String(item.publish_date) : undefined;

    searchHits.push({
      url: hitUrl,
      title: hitTitle,
      publishedAt,
      excerpts: rawExcerpts,
    });

    const excerpt = rawExcerpts.join(' ').slice(0, 420);
    if (excerpt.trim()) {
      snippets.push({
        source: 'parallel-search',
        url: hitUrl,
        title: hitTitle,
        excerpt: excerpt.trim(),
        publishedAt,
      });
    }
  }

  return {
    snippets,
    extract: {
      attempted: true,
      ok: Boolean(extractRes),
      elapsedMs: extractOutcome.elapsedMs,
      urls,
      objective: extractObjective,
      results: extractedPages,
      failedResults,
    },
    search: {
      attempted: true,
      ok: Boolean(searchRes),
      elapsedMs: searchOutcome.elapsedMs,
      objective: searchObjective,
      searchQueries,
      results: searchHits,
    },
  };
}

export async function gatherLiveLocalEvidence(
  clock: LocalClock,
): Promise<WebEvidenceSnippet[]> {
  const { snippets } = await gatherLiveLocalEvidenceDetailed(clock);
  return snippets;
}

const ARCHETYPE_CRITERIA: Record<ArchetypeId, string> = {
  dispatch:
    'SKY & RIVER POSTER — Giant Cornwall temperature, 12-hour forecast curve, and Housatonic River CFS. Best lead card on crisp mornings, changing skies, or prime river/mountain days.',
  broadsheet:
    'TOWN BULLETIN POSTER — One bold 36px Cornwall headline plus two punchy civic/community bullet takeaways. Best lead card when notable local Cornwall news or Town Meeting notices are fresh.',
  handbill:
    'COMING UP EVENTS POSTER — Three upcoming Cornwall community events in big counter-readable rows. Best lead card Thu–Sun or whenever talks, fairs, concerts, or markets are coming right up.',
  almanac:
    'ALMANAC & WOODS POSTER — Giant woodcut lunar phase medallion, sunrise/sunset daylight shift, and seasonal phenology spotlight. Best lead card on calm afternoons and evenings.',
  poster:
    'URGENT ADVISORY POSTER — Full-screen striped bulletin reserved ONLY for active NWS severe weather warnings/advisories, school closures/snow days, or a marquee town-wide festival happening TODAY.',
};

export async function routeEditionWithDecisions(params: {
  clock: LocalClock;
  daypart: Daypart;
  weather: WeatherData;
  river: RiverData;
  eligibleWindows: EligibleSeasonalCandidate[];
  chronicle: ChronicleDigest | null;
  liveEvidence: WebEvidenceSnippet[];
  archetypeOverride?: ArchetypeId | null;
}): Promise<DecisionRoutingResult> {
  const {
    clock,
    daypart,
    weather,
    river,
    eligibleWindows,
    chronicle,
    liveEvidence,
    archetypeOverride,
  } = params;

  const fallbackArchetype =
    archetypeOverride ??
    defaultArchetypeForDaypart(daypart, clock, weather.alerts.length > 0);
  const fallbackSpotlight: SeasonalWindowId = eligibleWindows[0]?.id ?? 'winter_hearth';

  const spotlightCriteria: Record<string, string> = {};
  for (const w of eligibleWindows) {
    spotlightCriteria[w.id] = `${w.label} (${w.windowRule}): ${w.factualContext}`;
  }
  const hasMultipleSpotlights = Object.keys(spotlightCriteria).length >= 2;

  const sharedStateSummary = {
    location: 'Cornwall, Litchfield County, Connecticut',
    date: clock.dateIso,
    daypart,
    weather: {
      currentTempF: weather.currentTempF,
      highF: weather.highF,
      lowF: weather.lowF,
      conditions: weather.conditions,
      alerts: weather.alerts.map((a) => a.event),
      todaySummary: weather.todaySummary,
      tonightSummary: weather.tonightSummary,
    },
    housatonicRiver: {
      cfs: river.dischargeCfs,
      status: river.statusLabel,
    },
    eligibleSeasonalWindows: eligibleWindows,
    chronicleUpcomingEvents: (chronicle?.events ?? []).slice(0, 8),
    chronicleBriefs: (chronicle?.briefs ?? []).slice(0, 5),
    liveWebSnippets: liveEvidence.slice(0, 6),
  };

  const parallelKey = requireParallelApiKey();

  const questions: Record<string, unknown> = {
    hasUrgentBanner: {
      type: 'noul',
      instructions:
        'Is there an active NWS severe weather warning/advisory, a confirmed Region 1 school closure/snow day, or an extraordinary emergency in Cornwall CT today?',
    },
    hasSchoolDisruption: {
      type: 'noul',
      instructions:
        'Does Region 1 Schools (Cornwall Consolidated School or Housatonic Valley Regional High School) have a snow day, delay, or unscheduled closure today or tomorrow?',
    },
    archetype: {
      type: 'choice',
      instructions: `Select the best-fitting 800x480 print Archetype for the ${daypart.toUpperCase()} Edition at a Cornwall storefront on ${clock.dateIso}.`,
      criteria: ARCHETYPE_CRITERIA,
    },
  };

  if (isMohawkWindowOpen(clock)) {
    questions.isMohawkSkiOpen = {
      type: 'noul',
      instructions:
        'Is Mohawk Mountain Ski Area in Cornwall CT currently open with lift-served skiing/riding trails today?',
    };
  }

  if (hasMultipleSpotlights) {
    questions.spotlight = {
      type: 'choice',
      instructions:
        'Among ONLY these calendar-eligible Cornwall seasonal windows, pick the single most relevant and authentic spotlight for today.',
      criteria: spotlightCriteria,
    };
  }

  const startedAt = Date.now();
  const res = await postParallelJson<any>(
    '/v1/decisions',
    {
      state: sharedStateSummary,
      questions,
    },
    parallelKey,
    8500,
  );
  const elapsedMs = Date.now() - startedAt;

  if (!res?.answers) {
    throw new Error('Parallel /v1/decisions returned no answers');
  }

  const chosenArch = String(res.answers.archetype?.choice ?? fallbackArchetype);
  const validArch: ArchetypeId =
    archetypeOverride ??
    (['broadsheet', 'handbill', 'almanac', 'dispatch', 'poster'].includes(chosenArch)
      ? (chosenArch as ArchetypeId)
      : fallbackArchetype);

  const chosenSpot = String(res.answers.spotlight?.choice ?? fallbackSpotlight);
  const validSpot: SeasonalWindowId = eligibleWindows.some((w) => w.id === chosenSpot)
    ? (chosenSpot as SeasonalWindowId)
    : fallbackSpotlight;

  const urgentProb = Number(
    res.answers.hasUrgentBanner?.noul ?? res.answers.hasUrgentBanner?.probability ?? 0,
  );
  const skiProb = Number(
    res.answers.isMohawkSkiOpen?.noul ?? res.answers.isMohawkSkiOpen?.probability ?? 0,
  );
  const schoolProb = Number(
    res.answers.hasSchoolDisruption?.noul ??
      res.answers.hasSchoolDisruption?.probability ??
      0,
  );

  const citations: WebEvidenceSnippet[] = (res.citations ?? []).map((c: any) => ({
    source: 'parallel-decisions',
    url: String(c.url ?? ''),
    title: String(c.title ?? 'Verified Web Source'),
    excerpt: Array.isArray(c.excerpts) ? c.excerpts.join(' ').slice(0, 800) : '',
  }));

  const hasSchoolDisruption = schoolProb >= 0.7;

  return {
    provider: 'parallel',
    archetype: validArch,
    spotlightId: validSpot,
    hasUrgentBanner: weather.alerts.length > 0 || urgentProb >= 0.75 || hasSchoolDisruption,
    isMohawkSkiOpen: skiProb >= 0.65,
    hasSchoolDisruption,
    probabilities: {
      urgent: urgentProb,
      skiOpen: skiProb,
      schoolDisruption: schoolProb,
    },
    citations,
    elapsedMs,
    questionsAsked: questions,
    rawAnswers: res.answers as Record<string, unknown>,
  };
}
