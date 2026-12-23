import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FullDataView } from '../types.js';

const MOCK_FULL_VIEW: FullDataView = {
  capturedAt: '2026-11-26T10:00:00.000Z',
  totalElapsedMs: 1200,
  parallelConfigured: true,
  leadArchetype: 'broadsheet',
  eligibleWindows: [],
  upcomingChronicleEvents: [
    {
      date: '2026-11-28',
      time: '4:00 pm',
      title: 'Cornwall Reads Cornwall',
      location: 'UCC, 8 Bolton Hill Road',
      summary: 'Thanksgiving weekend literary reading.',
      isMajor: true,
    },
  ],
  edition: {
    generatedAt: '2026-11-26T10:00:00.000Z',
    dateLabel: 'THU, NOV 26',
    editionLabel: 'MORNING EDITION',
    volumeLabel: 'CORNWALL, CT',
    daypart: 'morning',
    archetype: 'broadsheet',
    alertBanner: null,
    leadStory: {
      kicker: 'TOWN HALL',
      headline: 'Cornwall clears remaining municipal bonds',
      deck: 'Town finances move into the black ahead of winter.',
      body: 'Officials confirmed early bond retirement ahead of capital planning.',
    },
    weatherCallout: {
      summaryLine: 'Cloudy near 39°F across Cornwall.',
      lookaheadLine: 'Cold tonight near 27°F.',
    },
    dispatches: [
      {
        kicker: 'LIBRARY',
        headline: 'Dr. Cara Johnson joins library',
        body: 'Winter programs open on Pine Street.',
      },
      {
        kicker: 'ARTS',
        headline: 'Finkelstein landscapes on view',
        body: 'Outdoor Cornwall paintings hang through December.',
      },
    ],
    upcomingEvents: [
      {
        whenLabel: 'SAT NOV 28',
        title: 'Cornwall Reads Cornwall',
        whereAndTime: 'UCC · 4:00 pm',
      },
    ],
    seasonalSpotlight: {
      windowId: 'winter_hearth',
      kicker: 'WINTER HEARTH',
      headline: 'Stick-season ridgelines',
      metric: '42° / 27°',
      body: 'Bare stone walls along Cream Hill.',
    },
    almanacFeature: {
      whenLabel: 'SAT NOV 28',
      title: 'Cornwall Reads Cornwall',
      note: 'UCC at 8 Bolton Hill Road, 4:00 pm.',
    },
    weather: {
      fetchedAt: '2026-11-26T10:00:00.000Z',
      currentTempF: 39,
      conditions: 'Mostly Cloudy',
      wind: 'E 9 mph',
      highF: 42,
      lowF: 27,
      todayPrecipPct: 10,
      tonightPrecipPct: 20,
      todaySummary: 'Mostly cloudy.',
      tonightSummary: 'Cold overnight.',
      tomorrowSummary: 'Light rain.',
      hourly: Array.from({ length: 12 }, (_, idx) => ({
        hourLabel: `${idx + 1}p`,
        isoTime: `2026-11-26T${String(12 + idx).padStart(2, '0')}:00:00Z`,
        tempF: 39 - Math.floor(idx / 2),
        precipPct: 10,
        shortForecast: 'Cloudy',
        isDaytime: idx < 6,
      })),
      periods: [],
      alerts: [],
    },
    river: {
      siteName: 'Housatonic River at Falls Village',
      siteCode: '01199000',
      dischargeCfs: null,
      gageHeightFt: null,
      waterTempF: null,
      statusLabel: 'UNAVAILABLE',
      anglerNote: 'USGS gauge temporarily offline.',
      observedAt: null,
    },
    almanac: {
      dateIso: '2026-11-26',
      weekdayShort: 'THU',
      weekdayLong: 'Thursday',
      monthDayLabel: 'NOV 26',
      fullDateLabel: 'Thursday, November 26, 2026',
      editionTimeLabel: '6:00 AM',
      daypart: 'morning',
      sunrise: '6:55 am',
      sunset: '4:26 pm',
      dayLengthLabel: '9h 31m',
      daylightDeltaLabel: '-1m 52s',
      moonPhaseName: 'Waning Gibbous',
      moonIlluminationPct: 86,
      moonPhaseFraction: 0.62,
      phenologyNote: 'Bare sugar maples along Cream Hill.',
    },
    routingMeta: {
      decisionProvider: 'parallel',
      chronicleIssue: 'NOVEMBER 2026',
    },
  },
  parallel: {
    extract: {
      attempted: true,
      ok: true,
      elapsedMs: 300,
      urls: [],
      objective: '',
      results: [],
      failedResults: [],
    },
    search: {
      attempted: true,
      ok: true,
      elapsedMs: 250,
      objective: '',
      searchQueries: [],
      results: [],
    },
    chronicle: {
      fromCache: true,
      elapsedMs: 10,
      discoveredMainPdfUrl: null,
      discoveredInsertPdfUrls: [],
      sourcePdfs: [],
      combinedChars: 1000,
      chunkCount: 1,
      digest: {
        issueLabel: 'NOVEMBER 2026',
        pdfUrl: 'https://cornwallchronicle.org/nov.pdf',
        fetchedAt: '2026-11-26T09:00:00Z',
        events: [],
        briefs: [],
        natureAndLore: [
          {
            title: 'Black squirrels in November',
            snippet: 'Melanistic Eastern gray squirrels cache acorns along Cream Hill.',
            byline: 'Heidi Cunnick',
          },
        ],
      },
    },
    decisions: {
      provider: 'parallel',
      archetype: 'broadsheet',
      spotlightId: 'winter_hearth',
      hasUrgentBanner: false,
      isMohawkSkiOpen: false,
      hasSchoolDisruption: false,
      probabilities: {},
      citations: [],
    },
    copySynthesis: {
      provider: 'parallel',
      model: 'speed',
      elapsedMs: 400,
      contextChars: 2000,
    },
    snippetsSentToSynthesis: [],
  },
};

const mockGetLatestFullDataView = vi.fn(async (): Promise<FullDataView | null> => MOCK_FULL_VIEW);

vi.mock('../history.js', () => ({
  getLatestFullDataView: () => mockGetLatestFullDataView(),
}));

vi.mock('../calendar/store.js', () => ({
  listCalendarEvents: vi.fn(async () => []),
}));

import { GET as handleMockups } from '../../api/mockups.js';
import { ParallelRequiredError } from '../sources/parallel.js';
import { ALL_MOCKUPS } from '../mockups/index.js';

describe('Town newspaper and newsletter mockups', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    mockGetLatestFullDataView.mockResolvedValue(MOCK_FULL_VIEW);
  });

  it('defines 10 distinct editions with unique slugs and existing PNG assets', () => {
    expect(ALL_MOCKUPS).toHaveLength(10);

    const slugs = new Set(ALL_MOCKUPS.map((m) => m.slug));
    expect(slugs.size).toBe(10);

    for (const def of ALL_MOCKUPS) {
      if (def.previewImage) {
        const rel = def.previewImage.replace(/^\/+/, '');
        const fullPath = resolve(process.cwd(), 'public', rel);
        expect(existsSync(fullPath), `Missing asset: ${fullPath}`).toBe(true);
      }
    }
  });

  it('renders the /api/mockups gallery with links to all 10 editions and no fake 629 fallback', async () => {
    const res = await handleMockups(new Request('http://localhost:3000/api/mockups'));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');

    const html = await res.text();
    expect(html).toContain('href="/">Cornwall Market');
    expect(html).toContain('href="/dispatch?frame=1">E-ink display');
    expect(html).not.toContain('—');
    expect(html).not.toContain(' – ');
    expect(html).not.toContain('transition: all');
    expect(html).not.toContain('<br><em>');
    expect(html).not.toContain('629');
    expect(html).toContain('@media (prefers-reduced-motion: reduce)');

    for (const def of ALL_MOCKUPS) {
      expect(html).toContain(`/mockups/${def.slug}`);
      expect(html).toContain(`/mockups/${def.slug}?mode=email`);
    }
  });

  it('returns 404 for unknown mockup slugs', async () => {
    const res = await handleMockups(
      new Request('http://localhost:3000/api/mockups?edition=does-not-exist'),
    );
    expect(res.status).toBe(404);
  });

  it('renders valid web, email preview, and raw email HTML for all 10 editions without fake 629 fallback', async () => {
    for (const def of ALL_MOCKUPS) {
      const webRes = await handleMockups(
        new Request(`http://localhost:3000/api/mockups?edition=${def.slug}`),
      );
      expect(webRes.status).toBe(200);
      const webHtml = await webRes.text();
      expect(webHtml).toContain(def.name);
      expect(webHtml).not.toContain('—');
      expect(webHtml).not.toContain(' – ');
      expect(webHtml).not.toContain('transition: all');
      expect(webHtml).not.toContain('<br><em>');
      expect(webHtml).not.toContain('629 cfs');
      expect(webHtml).toContain('@media (prefers-reduced-motion: reduce)');

      const emailPreviewRes = await handleMockups(
        new Request(`http://localhost:3000/api/mockups?edition=${def.slug}&mode=email`),
      );
      expect(emailPreviewRes.status).toBe(200);
      const emailPreviewHtml = await emailPreviewRes.text();
      expect(emailPreviewHtml).toContain('<iframe');
      expect(emailPreviewHtml).toContain('Copy email HTML');

      const rawEmailRes = await handleMockups(
        new Request(`http://localhost:3000/api/mockups?edition=${def.slug}&mode=email&raw=1`),
      );
      expect(rawEmailRes.status).toBe(200);
      const rawEmailHtml = await rawEmailRes.text();
      expect(rawEmailHtml).toContain('href="https://cornwall-market.gaia.thefocus.ai/dispatch?frame=1"');
      expect(rawEmailHtml).toContain('href="https://cornwall-market.gaia.thefocus.ai/whats-on#calendar"');
      expect(rawEmailHtml).toContain('<table');
      expect(rawEmailHtml).toContain('role="presentation"');
      expect(rawEmailHtml).toMatch(/max-width:\s*(600|620|640)px/);
      expect(rawEmailHtml).not.toContain('—');
      expect(rawEmailHtml).not.toContain(' – ');
      expect(rawEmailHtml).not.toContain('629 cfs');
    }
  });

  it('throws ParallelRequiredError when no persisted view exists and PARALLEL_API_KEY is unset', async () => {
    mockGetLatestFullDataView.mockResolvedValueOnce(null);
    delete process.env.PARALLEL_API_KEY;

    await expect(
      handleMockups(new Request('http://localhost:3000/api/mockups')),
    ).rejects.toThrow(ParallelRequiredError);
  });
});
