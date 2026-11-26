import { rm } from 'node:fs/promises';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchAndParseChronicleWithMeta } from '../sources/chronicle.js';
import {
  gatherLiveLocalEvidenceDetailed,
  parallelChatJson,
  ParallelRequiredError,
  requireParallelApiKey,
  routeEditionWithDecisions,
} from '../sources/parallel.js';
import type { LocalClock } from '../seasonal.js';
import type { RiverData, WeatherData } from '../types.js';

const MOCK_CLOCK: LocalClock = {
  year: 2026,
  month: 11,
  day: 25,
  hour: 8,
  minute: 0,
  weekday: 3,
  dateIso: '2026-11-25',
};

const MOCK_WEATHER: WeatherData = {
  fetchedAt: '2026-11-25T13:00:00Z',
  currentTempF: 34,
  conditions: 'Cloudy',
  wind: 'NW 8 mph',
  highF: 40,
  lowF: 24,
  todayPrecipPct: 20,
  tonightPrecipPct: 10,
  todaySummary: 'Cloudy and cold',
  tonightSummary: 'Clear and frosty',
  tomorrowSummary: 'Sunny and brisk',
  hourly: [],
  periods: [],
  alerts: [],
};

const MOCK_RIVER: RiverData = {
  siteName: 'Housatonic River at Falls Village',
  siteCode: '01199000',
  dischargeCfs: 420,
  gageHeightFt: 3.1,
  waterTempF: 41,
  statusLabel: 'Steady',
  anglerNote: 'Clear winter flows',
  observedAt: '2026-11-25T12:00:00Z',
};

describe('parallel upgrades', () => {
  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;

  beforeEach(async () => {
    process.env = { ...originalEnv };
    process.env.VERCEL = '1';
    await rm('/tmp/cornwall-chronicle-cache.json', { force: true });
  });

  afterEach(async () => {
    process.env = { ...originalEnv };
    globalThis.fetch = originalFetch;
    await rm('/tmp/cornwall-chronicle-cache.json', { force: true });
    vi.restoreAllMocks();
  });

  it('defaults parallelChatJson to model "speed"', async () => {
    process.env.PARALLEL_API_KEY = 'test-key';
    const bodies: Array<Record<string, unknown>> = [];

    globalThis.fetch = vi.fn(async (_input, init) => {
      bodies.push(JSON.parse(String(init?.body ?? '{}')));
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify({ ok: true }) } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    const result = await parallelChatJson<{ ok: boolean }>({
      systemPrompt: 'sys',
      userPrompt: 'usr',
      schemaName: 'test_schema',
      schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] },
    });

    expect(result).toEqual({ ok: true });
    expect(bodies).toHaveLength(1);
    expect(bodies[0].model).toBe('speed');
  });

  it('wires hasSchoolDisruption >= 0.7 into hasUrgentBanner in routeEditionWithDecisions', async () => {
    process.env.PARALLEL_API_KEY = 'test-key';

    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          answers: {
            archetype: { choice: 'dispatch' },
            hasUrgentBanner: { noul: 0.2 },
            hasSchoolDisruption: { noul: 0.72 },
          },
          citations: [],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    ) as typeof fetch;

    const result = await routeEditionWithDecisions({
      clock: MOCK_CLOCK,
      daypart: 'morning',
      weather: MOCK_WEATHER,
      river: MOCK_RIVER,
      eligibleWindows: [],
      chronicle: null,
      liveEvidence: [],
    });

    expect(result.provider).toBe('parallel');
    expect(result.hasSchoolDisruption).toBe(true);
    expect(result.hasUrgentBanner).toBe(true);
  });

  it('uses model "speed" for Chronicle PDF chunk parsing', async () => {
    process.env.PARALLEL_API_KEY = 'test-key';
    const chatModels: string[] = [];

    globalThis.fetch = vi.fn(async (input, init) => {
      const url = String(input);
      if (url === 'https://cornwallchronicle.org/') {
        return new Response(
          '<a href="https://cornwallchronicle.org/wp-content/uploads/2099/11/November_2099.pdf">PDF</a>',
          { status: 200 },
        );
      }
      if (url.endsWith('/v1/extract')) {
        return new Response(
          JSON.stringify({
            results: [
              {
                url: 'https://cornwallchronicle.org/wp-content/uploads/2099/11/November_2099.pdf',
                title: 'November 2099 Chronicle',
                full_content: 'SUNDAY MONDAY COMING EVENTS 10 AM Library Talk\n\n'.repeat(120),
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/v1beta/chat/completions')) {
        const body = JSON.parse(String(init?.body ?? '{}'));
        chatModels.push(String(body.model));
        const isEvents = body.response_format?.json_schema?.name === 'chronicle_events';
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify(
                    isEvents
                      ? { issueLabel: 'NOVEMBER 2026', events: [] }
                      : { issueLabel: 'NOVEMBER 2026', briefs: [], natureAndLore: [] },
                  ),
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    const trace = await fetchAndParseChronicleWithMeta();
    expect(trace.digest?.issueLabel).toBe('NOVEMBER 2026');
    expect(chatModels.length).toBeGreaterThanOrEqual(2);
    expect(chatModels.every((m) => m === 'speed')).toBe(true);
  });

  it('throws ParallelRequiredError instead of falling back when PARALLEL_API_KEY is missing', async () => {
    delete process.env.PARALLEL_API_KEY;

    expect(() => requireParallelApiKey()).toThrow(ParallelRequiredError);

    await expect(
      parallelChatJson({
        systemPrompt: 'sys',
        userPrompt: 'usr',
        schemaName: 'test_schema',
        schema: { type: 'object', properties: {} },
      }),
    ).rejects.toThrow(ParallelRequiredError);

    await expect(gatherLiveLocalEvidenceDetailed(MOCK_CLOCK)).rejects.toThrow(
      ParallelRequiredError,
    );

    await expect(
      routeEditionWithDecisions({
        clock: MOCK_CLOCK,
        daypart: 'morning',
        weather: MOCK_WEATHER,
        river: MOCK_RIVER,
        eligibleWindows: [],
        chronicle: null,
        liveEvidence: [],
      }),
    ).rejects.toThrow(ParallelRequiredError);
  });

  it('throws on HTTP 500 from Parallel instead of returning deterministic fallback', async () => {
    process.env.PARALLEL_API_KEY = 'test-key';
    globalThis.fetch = vi.fn(
      async () => new Response('Internal Server Error', { status: 500 }),
    ) as typeof fetch;

    await expect(
      routeEditionWithDecisions({
        clock: MOCK_CLOCK,
        daypart: 'morning',
        weather: MOCK_WEATHER,
        river: MOCK_RIVER,
        eligibleWindows: [],
        chronicle: null,
        liveEvidence: [],
      }),
    ).rejects.toThrow(/HTTP 500/);
  });
});
