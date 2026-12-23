import { listCalendarEvents } from '../calendar/store.js';
import type { CalendarEventRecord } from '../calendar/types.js';
import { getLatestFullDataView } from '../history.js';
import { habitatEnabled, readPublication } from '../publication.js';
import type { ReaderView } from '../render/whats-on.js';
import { buildStorefrontFullView } from '../synthesize.js';
import type { FullDataView } from '../types.js';
import type {
  TownBriefItem,
  TownEventItem,
  TownPublicationData,
} from './types.js';

const CORNWALL_TZ = 'America/New_York';

export function sanitizeEditorialText(input: string): string {
  return String(input ?? '')
    .replace(/\s*—\s*/g, ', ')
    .replace(/\s+–\s+/g, ' to ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function formatLongDate(date: Date): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: CORNWALL_TZ,
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}

function formatShortDateParts(ymd: string): { dateLabel: string; dayShort: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) {
    return {
      dateLabel: sanitizeEditorialText(ymd),
      dayShort: 'Sched',
    };
  }
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1, 12, 0, 0));
  const month = new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    month: 'short',
  }).format(dt);
  const weekday = new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    weekday: 'short',
  }).format(dt);
  return {
    dateLabel: `${month} ${d}`,
    dayShort: weekday,
  };
}

export function buildTownPublicationDataFromView(
  fullView: FullDataView | ReaderView,
  storedEvents: CalendarEventRecord[],
  now: Date = new Date(),
): TownPublicationData {
  const { edition, parallel } = fullView;
  const issueDate = formatLongDate(now);
  const chronicle = 'chronicle' in parallel ? parallel.chronicle.digest : undefined;

  const approvedEvents: TownEventItem[] =
    storedEvents.length > 0
      ? storedEvents.map((ev) => {
          const { dateLabel, dayShort } = formatShortDateParts(ev.date);
          return {
            id: ev.id,
            date: ev.date,
            dateLabel,
            dayShort,
            time: sanitizeEditorialText(ev.time || 'See details').replace(/\s*-\s*/g, ' to '),
            title: sanitizeEditorialText(ev.title),
            location: sanitizeEditorialText(ev.location || 'Cornwall, CT'),
            summary: sanitizeEditorialText(ev.summary || ''),
            category: ev.category || 'community',
            url: ev.url,
            isMajor: ev.isMajor,
          };
        })
      : (fullView.upcomingChronicleEvents ?? []).map((ev, idx) => {
          const { dateLabel, dayShort } = formatShortDateParts(ev.date);
          return {
            id: `chronicle-${idx}-${ev.date}`,
            date: ev.date,
            dateLabel,
            dayShort,
            time: sanitizeEditorialText(ev.time || 'See details').replace(/\s*-\s*/g, ' to '),
            title: sanitizeEditorialText(ev.title),
            location: sanitizeEditorialText(ev.location || 'Cornwall, CT'),
            summary: sanitizeEditorialText(ev.summary || ''),
            category: 'community',
            isMajor: ev.isMajor,
          };
        });

  approvedEvents.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));

  const riverStatusClean =
    edition.river.statusLabel && edition.river.statusLabel !== 'UNAVAILABLE'
      ? sanitizeEditorialText(edition.river.statusLabel)
      : 'USGS gage offline';
  const riverReadingLabel =
    edition.river.dischargeCfs !== null
      ? `${edition.river.dischargeCfs} cfs`
      : riverStatusClean;

  const briefsFromDispatches: TownBriefItem[] = edition.dispatches.map((d) => ({
    topic: sanitizeEditorialText(d.kicker),
    headline: sanitizeEditorialText(d.headline),
    body: sanitizeEditorialText(d.body),
  }));

  const briefsFromChronicle: TownBriefItem[] = (chronicle?.briefs ?? [])
    .filter((b) => !b.isRetrospective)
    .map((b) => ({
      topic: chronicle?.issueLabel ? sanitizeEditorialText(chronicle.issueLabel) : 'Town Brief',
      headline: sanitizeEditorialText(b.headline),
      body: sanitizeEditorialText(b.detail),
    }));

  const seenBriefHeads = new Set<string>();
  const briefs: TownBriefItem[] = [];
  for (const item of [...briefsFromDispatches, ...briefsFromChronicle]) {
    const key = item.headline.toLowerCase();
    if (!key || seenBriefHeads.has(key)) continue;
    seenBriefHeads.add(key);
    briefs.push(item);
    if (briefs.length >= 5) break;
  }

  const lore = chronicle?.natureAndLore?.[0];
  const natureColumn = lore
    ? {
        title: sanitizeEditorialText(lore.title),
        byline: lore.byline
          ? sanitizeEditorialText(lore.byline)
          : sanitizeEditorialText(chronicle?.issueLabel || 'Cornwall Chronicle'),
        summary: sanitizeEditorialText(lore.snippet),
        paragraphs: [sanitizeEditorialText(lore.snippet)],
      }
    : {
        title: sanitizeEditorialText(edition.almanacFeature.title),
        byline: sanitizeEditorialText(chronicle?.issueLabel || 'Cornwall Almanac'),
        summary: sanitizeEditorialText(edition.almanacFeature.note),
        paragraphs: [
          sanitizeEditorialText(edition.almanacFeature.note),
          sanitizeEditorialText(edition.almanac.phenologyNote),
        ],
      };

  const leadParagraphs = [
    sanitizeEditorialText(edition.leadStory.deck),
    sanitizeEditorialText(edition.leadStory.body),
  ].filter(Boolean);

  return {
    generatedAt: fullView.capturedAt,
    issueDate,
    weekRange: edition.dateLabel,
    volumeLabel: sanitizeEditorialText(edition.routingMeta.chronicleIssue || edition.editionLabel),
    townLine: 'Cornwall and West Cornwall, Connecticut',
    alertBanner: edition.alertBanner ? sanitizeEditorialText(edition.alertBanner) : null,
    weather: {
      currentTempF: edition.weather.currentTempF,
      highF: edition.weather.highF,
      lowF: edition.weather.lowF,
      conditions: sanitizeEditorialText(edition.weather.conditions),
      wind: sanitizeEditorialText(edition.weather.wind),
      summaryLine: sanitizeEditorialText(edition.weatherCallout.summaryLine),
      lookaheadLine: sanitizeEditorialText(edition.weatherCallout.lookaheadLine),
      hourly: edition.weather.hourly,
    },
    river: {
      siteName: sanitizeEditorialText(edition.river.siteName),
      siteCode: edition.river.siteCode,
      dischargeCfs: edition.river.dischargeCfs,
      gageHeightFt: edition.river.gageHeightFt,
      readingLabel: riverReadingLabel,
      statusLabel: riverStatusClean,
      anglerNote: sanitizeEditorialText(edition.river.anglerNote),
    },
    schools: {
      statusLabel: parallel.decisions.hasSchoolDisruption
        ? 'Check Region 1 notices'
        : 'Normal schedule',
      detail:
        'Cornwall Consolidated School and Housatonic Valley Regional High School status verified via Parallel.',
    },
    almanac: {
      sunrise: sanitizeEditorialText(edition.almanac.sunrise),
      sunset: sanitizeEditorialText(edition.almanac.sunset),
      dayLengthLabel: sanitizeEditorialText(edition.almanac.dayLengthLabel),
      daylightDeltaLabel: sanitizeEditorialText(edition.almanac.daylightDeltaLabel),
      moonPhaseName: sanitizeEditorialText(edition.almanac.moonPhaseName),
      moonIlluminationPct: edition.almanac.moonIlluminationPct,
      moonPhaseFraction: edition.almanac.moonPhaseFraction,
      phenologyNote: sanitizeEditorialText(edition.almanac.phenologyNote),
    },
    seasonalSpotlight: {
      label: sanitizeEditorialText(edition.seasonalSpotlight.kicker),
      headline: sanitizeEditorialText(edition.seasonalSpotlight.headline),
      metric: sanitizeEditorialText(edition.seasonalSpotlight.metric),
      body: sanitizeEditorialText(edition.seasonalSpotlight.body),
    },
    leadStory: {
      headline: sanitizeEditorialText(edition.leadStory.headline),
      deck: sanitizeEditorialText(edition.leadStory.deck),
      byline: `Synthesized via Parallel (${edition.routingMeta.chronicleIssue})`,
      paragraphs: leadParagraphs,
      pullQuote: sanitizeEditorialText(
        edition.leadStory.deck || edition.seasonalSpotlight.body,
      ),
    },
    briefs,
    natureColumn,
    events: approvedEvents.slice(0, 10),
  };
}

export async function loadTownPublicationData(
  now: Date = new Date(),
): Promise<TownPublicationData> {
  if (habitatEnabled()) {
    const { fullView, events } = await readPublication();
    return buildTownPublicationDataFromView(fullView, events, now);
  }
  const [persistedView, storedEvents] = await Promise.all([
    getLatestFullDataView(),
    listCalendarEvents({ status: 'approved' }),
  ]);

  const fullView = persistedView ?? (await buildStorefrontFullView({ now }));
  return buildTownPublicationDataFromView(fullView, storedEvents, now);
}
