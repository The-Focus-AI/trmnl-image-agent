import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { renderNewsletterFormats } from '../calendar/newsletter.js';
import { LEDGER_TOKENS } from '../design/ledger-tokens.js';
import { renderAdminHtml, renderAdminLoginHtml } from '../render/admin.js';
import { renderEditionHtml } from '../render/archetypes.js';
import { marketHome } from '../render/market.js';
import { renderWhatsOnHtml } from '../render/whats-on.js';
import type { AdminDataPayload, Edition, FullDataView } from '../types.js';

function makeMinimalEdition(): Edition {
  return {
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
      deck: 'Town operating budget moves into the black ahead of winter.',
      body: 'Officials confirmed early bond retirement ahead of capital planning.',
    },
    weatherCallout: {
      summaryLine: 'Cool and breezy near 43°F.',
      lookaheadLine: 'Overnight low near 28°F.',
    },
    dispatches: [
      {
        kicker: 'LIBRARY',
        headline: 'Dr. Cara Johnson joins library',
        body: 'New library director starts winter programming on Pine Street.',
      },
    ],
    upcomingEvents: [
      {
        whenLabel: 'SAT NOV 28',
        title: 'Cornwall Reads Cornwall',
        whereAndTime: 'UCC · 4 PM',
      },
    ],
    seasonalSpotlight: {
      windowId: 'winter_hearth',
      kicker: 'WINTER HEARTH',
      headline: 'Stick-season ridgelines',
      metric: '43° / 28°',
      body: 'Bare stone walls along Cream Hill.',
    },
    almanacFeature: {
      title: 'Waning Gibbous',
      note: 'Crisp November dusk at 4:26 pm.',
    },
    weather: {
      fetchedAt: '2026-11-26T10:00:00.000Z',
      currentTempF: 43,
      conditions: 'Mostly Cloudy',
      wind: 'E 12 mph',
      highF: 43,
      lowF: 28,
      todayPrecipPct: 10,
      tonightPrecipPct: 15,
      todaySummary: 'Mostly cloudy.',
      tonightSummary: 'Chilly overnight.',
      tomorrowSummary: 'Light rain.',
      hourly: [],
      periods: [],
      alerts: [],
    },
    river: {
      siteName: 'Housatonic River at Falls Village',
      siteCode: '01199000',
      dischargeCfs: 629,
      gageHeightFt: 4.1,
      waterTempF: 42,
      statusLabel: 'Prime wading',
      anglerNote: 'Steady flows below Covered Bridge.',
      observedAt: '2026-11-26T09:45:00.000Z',
    },
    almanac: {
      dateIso: '2026-11-26',
      weekdayShort: 'THU',
      weekdayLong: 'Thursday',
      monthDayLabel: 'NOV 26',
      fullDateLabel: 'Thursday, November 26, 2026',
      editionTimeLabel: '8:00 AM',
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
  };
}

describe('Cornwall Ledger Design System Rollout', () => {
  it('documents the design system in DESIGN.md and ADR 0004', () => {
    const designPath = resolve(process.cwd(), 'DESIGN.md');
    const adrPath = resolve(process.cwd(), 'docs/adr/0004-cornwall-ledger-design-system.md');
    expect(existsSync(designPath)).toBe(true);
    expect(existsSync(adrPath)).toBe(true);

    const designDoc = readFileSync(designPath, 'utf8');
    expect(designDoc).toContain(LEDGER_TOKENS.bg);
    expect(designDoc).toContain(LEDGER_TOKENS.accent);
    expect(designDoc).toContain('Newsreader');
    expect(designDoc).toContain('Inter');
  });

  it('pairs the Market palette and stacked Dispatch wordmark with the notebook photos on /whats-on', () => {
    const edition = makeMinimalEdition();
    const fullView: FullDataView = {
      capturedAt: edition.generatedAt,
      totalElapsedMs: 100,
      parallelConfigured: true,
      leadArchetype: 'broadsheet',
      edition,
      eligibleWindows: [],
      upcomingChronicleEvents: [],
      parallel: {
        extract: {
          attempted: false,
          ok: true,
          elapsedMs: 0,
          urls: [],
          objective: '',
          results: [],
          failedResults: [],
        },
        search: {
          attempted: false,
          ok: true,
          elapsedMs: 0,
          objective: '',
          searchQueries: [],
          results: [],
        },
        chronicle: {
          fromCache: true,
          elapsedMs: 0,
          discoveredMainPdfUrl: null,
          discoveredInsertPdfUrls: [],
          sourcePdfs: [],
          combinedChars: 0,
          chunkCount: 0,
          digest: null,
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
          elapsedMs: 0,
          contextChars: 0,
        },
        snippetsSentToSynthesis: [],
      },
    };

    const html = renderWhatsOnHtml({
      events: [
        {
          id: 'ev-1',
          date: '2026-11-28',
          time: '4:00 pm',
          title: 'Cornwall Reads Cornwall',
          location: 'UCC, 8 Bolton Hill Road',
          summary: 'Thanksgiving weekend literary gathering.',
          category: 'library',
          source: 'chronicle',
          sourceLabel: 'Cornwall Chronicle',
          pinToTrmnl: true,
        },
      ],
      fullView,
      generatedAt: edition.generatedAt,
      nowIso: edition.generatedAt,
    });

    const market = readFileSync(resolve('public/market/market.css'), 'utf8');
    for (const [name, property] of Object.entries({paper: 'bg', ink: 'ink', blue: 'accent', muted: 'muted', rule: 'rule'})) {
      const value = market.match(new RegExp(`--${name}: (#[0-9a-f]{6});`))?.[1];
      expect(value).toBeTruthy();
      expect(html).toContain(`--ledger-${property}: ${value};`);
    }
    expect(html).toContain('--font-display: Georgia');
    expect(html).toContain('--font-sans: Inter');
    expect(html).toContain("--mono: 'Courier New'");
    expect(html).toContain('aria-label="The Cornwall Market Dispatch"');
    expect(html).toContain('<title>The Cornwall Market Dispatch');
    expect(html).toContain("title.textContent + ' | The Cornwall Market Dispatch'");
    expect(html).toContain('viewBox="0 0 682 234"');
    expect(html).not.toContain('Caveat');
    expect(html).toContain('class="pine"');
    expect(html).toContain('@media (prefers-reduced-motion: reduce)');
    expect(html).not.toContain('transition: all');
    expect(html).not.toContain('—');
    expect(html).not.toContain(' – ');
  });

  it('keeps reader motion on decorative marks and the calendar on native controls', () => {
    const edition = makeMinimalEdition();
    const { generatedAt, leadStory } = edition;
    const html = renderWhatsOnHtml({
      events: [], generatedAt, nowIso: generatedAt,
      fullView: {
        edition, capturedAt: generatedAt, leadArchetype: 'broadsheet', upcomingChronicleEvents: [],
        parallel: { decisions: { hasSchoolDisruption: false } },
        readerStories: [{
          ...leadStory, paragraphs: [leadStory.body],
          source: { label: 'Town', url: 'https://cornwallct.gov/news/' },
        }],
      },
    });
    expect(html).toContain('Read the full story <span aria-hidden="true">→</span>');
    expect(html).toContain('Read original <span aria-hidden="true">↗</span>');
    expect(html).toMatch(/<details class="calendar-filters">\s*<summary>[^\n]*class="filter-mark" aria-hidden="true"/);
    expect(html).toContain("classList.toggle('pointer-toggle', event.detail > 0)");
    expect(html).toContain('.calendar-filters[open] .filter-mark::after { transform: scaleY(0)');
    expect(html).toContain('@media (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
    expect(html).toContain('a:active:not(:focus-visible) [aria-hidden] { transform: translate(2px, -2px)');
  });

  it('limits Market arrow movement to precise hover and uses opacity for reduced motion', () => {
    const styles = readFileSync(resolve(process.cwd(), 'public/market/market.css'), 'utf8');
    expect(marketHome()).toContain('The Cornwall Market Dispatch <span aria-hidden="true">→</span>');
    expect(styles).toContain('@media (hover: hover) and (pointer: fine)');
    expect(styles).toContain('#dispatch a:hover:not(:focus-visible) span');
    expect(styles).toMatch(/@media \(prefers-reduced-motion: reduce\)[^@]+transition: opacity 100ms[^@]+transform: none/);
  });

  it('applies Cornwall Ledger tokens across /admin login and pressroom', () => {
    const loginHtml = renderAdminLoginHtml({ error: 'Invalid secret' });
    expect(loginHtml).toContain(LEDGER_TOKENS.bg);
    expect(loginHtml).toContain(LEDGER_TOKENS.accent);
    expect(loginHtml).toContain('Newsreader');
    expect(loginHtml).toContain('@media (prefers-reduced-motion: reduce)');
    expect(loginHtml).not.toContain('transition: all');

    const edition = makeMinimalEdition();
    const payload: AdminDataPayload = {
      generatedAt: edition.generatedAt,
      storage: {
        backend: 'local-file',
        persistentInCloud: false,
        configured: { upstashRedis: false, vercelBlob: false },
      },
      currentView: {
        capturedAt: edition.generatedAt,
        totalElapsedMs: 100,
        parallelConfigured: true,
        leadArchetype: 'broadsheet',
        edition,
        eligibleWindows: [],
        upcomingChronicleEvents: [],
        parallel: {
          extract: {
            attempted: true,
            ok: true,
            elapsedMs: 100,
            urls: [],
            objective: '',
            results: [],
            failedResults: [],
          },
          search: {
            attempted: true,
            ok: true,
            elapsedMs: 100,
            objective: '',
            searchQueries: [],
            results: [],
          },
          chronicle: {
            fromCache: false,
            elapsedMs: 0,
            discoveredMainPdfUrl: null,
            discoveredInsertPdfUrls: [],
            sourcePdfs: [],
            combinedChars: 0,
            chunkCount: 0,
            digest: null,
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
            elapsedMs: 100,
            contextChars: 500,
          },
          snippetsSentToSynthesis: [],
        },
      },
      history: [],
    };

    const adminHtml = renderAdminHtml(payload);
    expect(adminHtml).toContain('href="/">Cornwall Market');
    expect(adminHtml).toContain('href="/dispatch?frame=1">E-ink simulator');
    expect(adminHtml).toContain('href="/dispatch">Raw 800×480');
    expect(adminHtml).toContain(LEDGER_TOKENS.bg);
    expect(adminHtml).toContain(LEDGER_TOKENS.accent);
    expect(adminHtml).toContain('Newsreader');
    expect(adminHtml).toContain('@media (prefers-reduced-motion: reduce)');
    expect(adminHtml).not.toContain('transition: all');
  });

  it('applies the River Notebook frame to /dispatch?frame=1 without altering raw 1-bit canvas', () => {
    const edition = makeMinimalEdition();
    const previewHtml = renderEditionHtml(edition, { previewFrame: true });
    expect(previewHtml).toContain('#eae8dd');
    expect(previewHtml).toContain('#203dbb');
    expect(previewHtml).toContain('viewBox="0 0 682 234"');
    expect(previewHtml.match(/class="dispatch-wordmark"/g)).toHaveLength(2);
    expect(previewHtml).toContain('preview-header');

    const rawHtml = renderEditionHtml(edition);
    expect(rawHtml).toContain('aria-label="The Cornwall Market Dispatch"');
    expect(rawHtml).toContain('viewBox="0 0 1605 84"');
    expect(rawHtml).not.toContain('#eae8dd');
    expect(rawHtml).not.toContain('#203dbb');
  });

  it('formats weekly newsletter HTML with the 620px Cornwall Ledger table scaffold', () => {
    const rendered = renderNewsletterFormats({
      weekId: '2026-W48',
      weekStartIso: '2026-11-23',
      weekEndIso: '2026-11-29',
      subject: 'Cornwall This Week',
      introNote: 'Here is what is happening around Cornwall.',
      weatherLine: '43°F · Mostly Cloudy',
      riverLine: '629 cfs · Prime wading',
      events: [],
    });

    expect(rendered.html).toContain('role="presentation"');
    for (const format of [rendered.html, rendered.markdown, rendered.plainText]) {
      expect(format).toContain('The Cornwall Market Dispatch');
    }
    expect(rendered.html).toContain('max-width:620px');
    expect(rendered.html).toContain(LEDGER_TOKENS.bg);
    expect(rendered.html).toContain(LEDGER_TOKENS.accent);
    expect(rendered.html).toContain('43°F');
    expect(rendered.html).toContain('629 cfs');
    expect(rendered.html).not.toContain('—');
    expect(rendered.html).not.toContain(' – ');
  });
});
