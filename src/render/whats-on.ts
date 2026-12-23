import {
  LEDGER_CSS_VARS,
  LEDGER_FONTS_HEAD_TAGS,
  sanitizeLedgerText,
} from '../design/ledger-tokens.js';
import { publishStories, sourceLink, storyAnchor } from '../stories.js';
import { reviewedStories } from '../reviewed-sources.js';
import type { FrontPhoto } from '../front-photo.js';
import type { FullDataView, PublishedStory, UpcomingEventItem } from '../types.js';
import { PREVIEW_PATH } from './navigation.js';
import { READER_STYLES } from './reader-styles.js';
import { escapeHtml, renderCoveredBridgeEmblemSvg, renderWeatherGlyphSvg } from './svg.js';

export type WhatsOnCategory =
  | 'town'
  | 'library'
  | 'arts'
  | 'outdoors'
  | 'community'
  | 'business'
  | 'school';

export interface WhatsOnEvent {
  id: string;
  date: string; // YYYY-MM-DD or recurring label (e.g. "EVERY THU")
  endDate?: string;
  time: string;
  title: string;
  location: string;
  summary: string;
  url?: string;
  category: WhatsOnCategory | string;
  source: string;
  sourceLabel: string;
  status?: 'pending' | 'approved' | 'hidden';
  pinToTrmnl?: boolean;
  isMajor?: boolean;
}

// The public reader only needs one decision flag. The rest of the editorial
// traces and the text sent to synthesis stay in the newsroom.
export type ReaderView = Pick<FullDataView,
  'capturedAt' | 'leadArchetype' | 'edition' | 'upcomingChronicleEvents' | 'readerStories'
> & {
  parallel: { decisions: Pick<FullDataView['parallel']['decisions'], 'hasSchoolDisruption'> };
};

export interface WhatsOnPageProps {
  frontPhoto?: FrontPhoto;
  events: WhatsOnEvent[];
  fullView: ReaderView | null;
  generatedAt: string;
  nowIso?: string;
  readings?: Array<{ generatedAt: string; stories: PublishedStory[] }>;
}

const CORNWALL_TZ = 'America/New_York';

function getCornwallDateParts(date: Date): {
  iso: string;
  weekdayShort: string;
  weekdayLong: string;
  monthShort: string;
  monthLong: string;
  dayNum: number;
  yearNum: number;
  dayOfWeek: number; // 0=Sun..6=Sat
} {
  const iso = new Intl.DateTimeFormat('en-CA', {
    timeZone: CORNWALL_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);

  const weekdayShort = new Intl.DateTimeFormat('en-US', {
    timeZone: CORNWALL_TZ,
    weekday: 'short',
  }).format(date);

  const weekdayLong = new Intl.DateTimeFormat('en-US', {
    timeZone: CORNWALL_TZ,
    weekday: 'long',
  }).format(date);

  const monthShort = new Intl.DateTimeFormat('en-US', {
    timeZone: CORNWALL_TZ,
    month: 'short',
  }).format(date);

  const monthLong = new Intl.DateTimeFormat('en-US', {
    timeZone: CORNWALL_TZ,
    month: 'long',
  }).format(date);

  const dayNum = Number(
    new Intl.DateTimeFormat('en-US', {
      timeZone: CORNWALL_TZ,
      day: 'numeric',
    }).format(date),
  );

  const yearNum = Number(
    new Intl.DateTimeFormat('en-US', {
      timeZone: CORNWALL_TZ,
      year: 'numeric',
    }).format(date),
  );

  const weekdayIdxMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };

  return {
    iso,
    weekdayShort,
    weekdayLong,
    monthShort,
    monthLong,
    dayNum,
    yearNum,
    dayOfWeek: weekdayIdxMap[weekdayShort] ?? 0,
  };
}

function addDaysIso(baseDate: Date, offsetDays: number): Date {
  return new Date(baseDate.getTime() + offsetDays * 86_400_000);
}

function formatEventDateParts(dateStr: string): { top: string; bottom: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const clean = sanitizeLedgerText(dateStr.trim());
    const parts = clean.split(/\s+/);
    return {
      top: (parts[0] ?? 'Sched').slice(0, 7),
      bottom: (parts[1] ?? 'Weekly').slice(0, 7),
    };
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1, 12, 0, 0));
  const month = new Intl.DateTimeFormat('en-US', {
    timeZone: CORNWALL_TZ,
    month: 'short',
  }).format(dt);
  const weekday = new Intl.DateTimeFormat('en-US', {
    timeZone: CORNWALL_TZ,
    weekday: 'short',
  }).format(dt);
  return {
    top: `${month} ${d}`,
    bottom: weekday,
  };
}

function normalizeCategory(cat: string): string {
  const c = (cat || 'community').toLowerCase().trim();
  if (
    c === 'town' ||
    c === 'library' ||
    c === 'arts' ||
    c === 'outdoors' ||
    c === 'community' ||
    c === 'business' ||
    c === 'school'
  ) {
    return c;
  }
  return 'community';
}

function categoryLabel(cat: string): string {
  const c = normalizeCategory(cat);
  return c.charAt(0).toUpperCase() + c.slice(1);
}

const readingDate = new Intl.DateTimeFormat('en-US', {
  timeZone: CORNWALL_TZ, month: 'short', day: 'numeric', year: 'numeric',
  hour: 'numeric', minute: '2-digit',
});

function dateline(iso: string): string {
  if (!Number.isFinite(Date.parse(iso))) return '';
  return `<time class="reader-date" datetime="${escapeHtml(iso)}">${readingDate.format(new Date(iso))} ET</time>`;
}

const MARKET_LINK = '<a href="/">Cornwall Market</a>';

function renderReadings({ fullView, readings = [] }: WhatsOnPageProps): string {
  const editions = new Map(readings.map((item) => [item.generatedAt, item.stories]));
  const current = fullView?.edition;
  if (current && !editions.has(current.generatedAt)) {
    editions.set(current.generatedAt, fullView?.readerStories ?? reviewedStories(current.generatedAt, publishStories(current)));
  }
  const copy = (s: string) => escapeHtml(sanitizeLedgerText(s));
  return [...editions].map(([generatedAt, stories]) => {
    const date = dateline(generatedAt);
    if (!date) return '';
    return stories.map((story, i) => {
      const source = sourceLink(story.source?.label ?? '', story.source?.url);
      return `<article id="${storyAnchor(generatedAt, i)}" class="reader">
        <h1>${copy(story.headline)}</h1>
        ${date}
        <p class="ledger-deck">${copy(story.deck)}</p>
        ${story.paragraphs.map((p) => `<p>${copy(p)}</p>`).join('')}
        ${source ? `<p class="reader-source"><a href="${escapeHtml(source.url)}" rel="noopener noreferrer"><span>Read original <span aria-hidden="true">↗</span></span> <span>${copy(source.label)}</span></a></p>` : ''}
        ${i === 0 && stories.length > 1 ? `<aside class="reader-briefs">
          <h2 class="ledger-section-title">More from this edition</h2>
          ${stories.slice(1).map((brief, j) =>
            `<a href="#${storyAnchor(generatedAt, j + 1)}">${copy(brief.headline)}</a>`,
          ).join('')}
        </aside>` : ''}
        <nav aria-label="Continue reading">
          ${i ? `<a href="#${storyAnchor(generatedAt)}">Lead story</a>` : ''}
          <a href="/whats-on">Today’s edition</a>
          <a href="#calendar">Town calendar</a>
          ${MARKET_LINK}
        </nav>
      </article>`;
    }).join('');
  }).join('');
}

// The posted selections can include Chronicle listings that are absent
// from the approved calendar. Reuse only the copy already on the sign.
function postedEvents(view: ReaderView | null, today: string): UpcomingEventItem[] {
  if (!view || view.edition.almanac.dateIso !== today) return [];
  const { upcomingEvents, almanacFeature } = view.edition;
  const events = [...upcomingEvents];
  if (almanacFeature.title && !events.some((event) => event.title === almanacFeature.title)) {
    events.push({
      title: almanacFeature.title,
      whenLabel: almanacFeature.whenLabel || '',
      whereAndTime: almanacFeature.note,
    });
  }
  return events;
}

function renderPostedEvents(events: UpcomingEventItem[]): string {
  if (!events.length) return '';
  return `<div class="posted-events">
    <h2 class="ledger-section-title">Also on today’s display</h2>
    ${events.map((event) => `<p><strong>${escapeHtml(event.title)}</strong><br>
      ${escapeHtml(event.whenLabel)} · ${escapeHtml(event.whereAndTime)}</p>`).join('')}
  </div>`;
}

function calendarListings(props: WhatsOnPageProps, week: string[]) {
  const events = props.events.filter((ev) => !ev.status || ev.status === 'approved');
  const undated: UpcomingEventItem[] = [];
  const posted = postedEvents(props.fullView, week[0]);
  if (!posted.length) return { events, undated };

  // Resolve short dates against the visible week and known calendar dates.
  // Do not infer a year for a label with multiple possible matches.
  const dates = new Set([...week, ...events.map((e) => e.date),
    ...(props.fullView?.upcomingChronicleEvents ?? []).map((e) => e.date)]);
  const labels = new Map([['TODAY', week[0]], ['TOMORROW', week[1]]]);
  for (const date of dates) {
    if (date < week[0] || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const { top, bottom } = formatEventDateParts(date);
    const key = `${bottom} ${top}`.toUpperCase();
    labels.set(key, labels.has(key) ? '' : date);
  }
  const titleKey = (s: string) => s.toLowerCase().replace(/\b(annual|community)\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim();
  for (const item of posted) {
    const date = labels.get(item.whenLabel.toUpperCase().replace(',', '').trim());
    if (!date) {
      undated.push(item);
      continue;
    }
    const title = titleKey(item.title);
    const dayTitles = events.filter((event) => event.date === date).map((event) => titleKey(event.title));
    if (dayTitles.includes(title)) continue;
    // A single line on the sign can combine two listings with different
    // start times. Keep both original times and omit the combined repeat.
    const parts = item.title.split(/\s+(?:&|and)\s+/i).map(titleKey);
    if (parts.length === 2 && parts.every((part) => part.includes(' '))) {
      const [first, second] = parts;
      const contains = (name: string, part: string) => (' ' + name + ' ').includes(' ' + part + ' ');
      if (dayTitles.some((a) => contains(a, first) &&
        dayTitles.some((b) => b !== a && contains(b, second)))) continue;
    }
    events.push({
      id: `display-${date}-${title}`, date, title: item.title, time: item.whereAndTime,
      location: '', summary: '', category: 'community', source: 'display',
      sourceLabel: 'On today’s display',
    });
  }
  return { events, undated };
}

function frontFigure(edition: ReaderView['edition'], photo?: FrontPhoto) {
  if (!photo) return `<figure class="ledger-figure">
    <img src="/mockup-assets/covered-bridge.png" alt="West Cornwall Covered Bridge spanning the Housatonic River in late autumn" loading="lazy" />
    <figcaption class="ledger-caption">West Cornwall Covered Bridge</figcaption>
  </figure>`;
  const brief = photo.slot > 0 && edition.dispatches[photo.slot - 1];
  const heading = brief ? `<h2 class="photo-heading"><a href="#${storyAnchor(edition.generatedAt, photo.slot)}">${escapeHtml(sanitizeLedgerText(brief.headline))} →</a></h2>`
    : photo.placement === 'town' ? '<h2 class="photo-heading">Around town</h2>' : '';
  const img = `<img src="/whats-on?photo=${escapeHtml(photo.id)}" alt="${escapeHtml(photo.alt)}" width="${photo.width}" height="${photo.height}" decoding="async">`;
  const date = new Date(photo.publishedAt).toLocaleDateString('en-US', {
    timeZone: CORNWALL_TZ, month: 'short', day: 'numeric', year: 'numeric',
  });
  return `${heading}<figure class="ledger-figure dispatch-photo">
    <a href="${escapeHtml(photo.url)}" rel="noopener noreferrer" target="_blank">
      <template>${img}</template><noscript>${img}</noscript>
    </a>
    <figcaption class="ledger-caption">
      ${brief ? `<span class="photo-summary">${escapeHtml(sanitizeLedgerText(brief.body))}</span>` : ''}
      <span>${escapeHtml(date)}</span>
      <a href="${escapeHtml(photo.url)}" rel="noopener noreferrer" target="_blank">@${escapeHtml(photo.handle)} on Instagram ↗</a>
    </figcaption>
  </figure>`;
}

function renderBroadsheetFront(fullView: ReaderView | null, frontPhoto?: FrontPhoto): string {
  if (!fullView) {
    return `
    <section class="ledger-front" aria-label="Town edition front page">
      <article class="ledger-lead">
        <h1>What is happening across Cornwall and West Cornwall</h1>
        <p class="ledger-deck">Live town meetings, library programs, seasonal notices, and neighborhood gatherings curated from the Cornwall Chronicle and local sources.</p>
        <figure class="ledger-figure">
          <img src="/mockup-assets/covered-bridge.png" alt="West Cornwall Covered Bridge spanning the Housatonic River in late autumn" />
          <figcaption class="ledger-caption">The West Cornwall Covered Bridge over the Housatonic River. Live weather and river telemetry sync automatically.</figcaption>
        </figure>
      </article>
      <aside class="ledger-rail" aria-label="Valley desk">
        <h2 class="ledger-section-title">Valley desk</h2>
        <div class="ledger-desk-block">
          <h3>Weather and wind</h3>
          <div class="ledger-desk-stat">Forecast syncing</div>
          <p class="ledger-desk-note">NOAA/NWS BOX/12,35 updates on the 15-minute storefront cycle.</p>
        </div>
        <div class="ledger-desk-block">
          <h3>Housatonic River</h3>
          <div class="ledger-desk-stat">USGS 01199000</div>
          <p class="ledger-desk-note">Falls Village gage readings sync with each edition.</p>
        </div>
        <div class="ledger-desk-block">
          <h3>Region 1 schools</h3>
          <div class="ledger-desk-stat">Normal schedule</div>
          <p class="ledger-desk-note">Cornwall Consolidated School and HVRHS notices.</p>
        </div>
      </aside>
    </section>`;
  }

  const { edition, parallel } = fullView;
  const { weather, river, almanac, seasonalSpotlight } = edition;
  const hasAlert = Boolean(edition.alertBanner) || weather.alerts.length > 0;
  const schoolDisruption = parallel.decisions.hasSchoolDisruption;

  const riverVal = river.dischargeCfs === null
    ? 'No recent flow reading'
    : `${river.dischargeCfs.toLocaleString('en-US')} cfs${river.gageHeightFt !== null ? ` · ${river.gageHeightFt.toFixed(2)} ft` : ''}`;

  const alertMessage = edition.alertBanner
    ? sanitizeLedgerText(edition.alertBanner)
    : weather.alerts[0]?.headline
      ? sanitizeLedgerText(weather.alerts[0].headline)
      : '';

  const briefsHtml = edition.dispatches
    .slice(0, 3)
    .map(
      (d, i) => frontPhoto?.slot === i + 1 ? '' : `
      <article class="ledger-brief">
        <h3><a href="#${storyAnchor(edition.generatedAt, i + 1)}">${escapeHtml(sanitizeLedgerText(d.headline))}</a></h3>
        <p>${escapeHtml(sanitizeLedgerText(d.body))}</p>
      </article>`,
    )
    .join('');

  return `
    ${
      alertMessage
        ? `<div class="ledger-alert ${hasAlert || schoolDisruption ? 'is-alert' : ''}" role="status">${escapeHtml(alertMessage)}</div>`
        : ''
    }
    <section class="ledger-front" aria-label="Town edition front page">
      <article class="ledger-lead">
        <h1><a href="#${storyAnchor(edition.generatedAt)}">${escapeHtml(sanitizeLedgerText(edition.leadStory.headline))}</a></h1>
        <p class="ledger-deck">${escapeHtml(sanitizeLedgerText(edition.leadStory.deck))}</p>
        <a class="ledger-details-link read-more" href="#${storyAnchor(edition.generatedAt)}">Read the full story <span aria-hidden="true">→</span></a>
        ${frontFigure(edition, frontPhoto)}
        ${briefsHtml ? `<div class="ledger-briefs-row">${briefsHtml}</div>` : ''}
      </article>

      <aside class="ledger-rail" aria-label="Valley desk">
        <h2 class="ledger-section-title">Valley desk</h2>
        <div class="ledger-desk-block" id="weather">
          <div class="reader-only">
            <h1>Cornwall forecast</h1>
            ${dateline(weather.fetchedAt || edition.generatedAt)}
            <div class="weather-now">
              ${weather.conditions ? renderWeatherGlyphSvg(weather.conditions, 52) : ''}
              <div><strong>${weather.currentTempF}°F · ${escapeHtml(weather.conditions)}</strong>
              <div>High ${weather.highF}° / Low ${weather.lowF}° · ${escapeHtml(weather.wind)}</div></div>
            </div>
          </div>
          <h3>Weather and wind</h3>
          <div class="ledger-desk-stat">${weather.currentTempF}°F · High ${weather.highF}° / Low ${weather.lowF}°</div>
          <p class="ledger-desk-note">${escapeHtml(sanitizeLedgerText(weather.conditions))} · ${escapeHtml(sanitizeLedgerText(weather.wind))}. ${escapeHtml(sanitizeLedgerText(edition.weatherCallout.lookaheadLine))}</p>
          ${weather.periods.slice(0, 3).map((period) =>
            `<p class="forecast-period"><strong>${escapeHtml(period.name)}</strong> ${escapeHtml(sanitizeLedgerText(period.detailedForecast || period.shortForecast))}</p>`,
          ).join('')}
        </div>
        <div class="ledger-desk-block river-level">
          <h3>Housatonic River</h3>
          <div class="ledger-desk-stat">${escapeHtml(riverVal)}</div>
          ${river.dischargeCfs !== null && river.observedAt ? dateline(river.observedAt) : ''}
          <p class="ledger-desk-note"><a href="https://waterdata.usgs.gov/monitoring-location/USGS-01199000/">USGS at Falls Village</a>${river.dischargeCfs !== null && river.statusLabel === 'PROVISIONAL' ? ' · Provisional' : ''}</p>
        </div>
        <div class="ledger-desk-block">
          <h3>Region 1 and roads</h3>
          <div class="ledger-desk-stat">${schoolDisruption ? 'Check Region 1 notices' : 'Normal schedule'}</div>
          <p class="ledger-desk-note">Cornwall Consolidated School and Housatonic Valley Regional High School.</p>
        </div>
        <div class="ledger-desk-block" id="almanac">
          <div class="reader-only">
            <h1>Cornwall almanac</h1>
            ${dateline(edition.generatedAt)}
            <p>Sunrise ${escapeHtml(almanac.sunrise)} · Sunset ${escapeHtml(almanac.sunset)}</p>
          </div>
          <h3>Almanac and season</h3>
          <div class="ledger-desk-stat">${escapeHtml(sanitizeLedgerText(almanac.sunrise))} to ${escapeHtml(sanitizeLedgerText(almanac.sunset))}</div>
          <p class="ledger-desk-note">${escapeHtml(sanitizeLedgerText(almanac.moonPhaseName))} (${almanac.moonIlluminationPct}% lit). ${escapeHtml(sanitizeLedgerText(seasonalSpotlight.headline))}: ${escapeHtml(sanitizeLedgerText(seasonalSpotlight.body))}</p>
        </div>
      </aside>
    </section>`;
}

export function renderWhatsOnHtml(props: WhatsOnPageProps): string {
  const now = props.nowIso ? new Date(props.nowIso) : new Date();
  const todayParts = getCornwallDateParts(now);
  const fullDateLabel = `${todayParts.weekdayLong}, ${todayParts.monthLong} ${todayParts.dayNum}, ${todayParts.yearNum}`;

  const noon = new Date(todayParts.iso + 'T12:00:00Z');
  const week = Array.from({ length: 7 }, (_, i) => getCornwallDateParts(addDaysIso(noon, i)));
  const { events, undated } = calendarListings(props, week.map((day) => day.iso));
  const sevenDays = week.map((parts, i) => {
    const count = events.filter((ev) => ev.date === parts.iso).length;
    return {
      offset: i,
      iso: parts.iso,
      weekdayShort: i === 0 ? 'Today' : parts.weekdayShort,
      monthShort: parts.monthShort,
      dayNum: parts.dayNum,
      dayOfWeek: parts.dayOfWeek,
      count,
    };
  });

  const daysUntilFriday = (5 - todayParts.dayOfWeek + 7) % 7;
  const weekendStartOffset =
    todayParts.dayOfWeek === 0 || todayParts.dayOfWeek === 6 ? 0 : daysUntilFriday;
  const weekendEndOffset =
    todayParts.dayOfWeek === 0 ? 0 : todayParts.dayOfWeek === 6 ? 1 : daysUntilFriday + 2;

  const weekendStartIso = getCornwallDateParts(addDaysIso(now, weekendStartOffset)).iso;
  const weekendEndIso = getCornwallDateParts(addDaysIso(now, weekendEndOffset)).iso;

  const daysUntilNextMon = ((8 - todayParts.dayOfWeek) % 7) || 7;
  const nextWeekStartIso = getCornwallDateParts(addDaysIso(now, daysUntilNextMon)).iso;
  const nextWeekEndIso = getCornwallDateParts(addDaysIso(now, daysUntilNextMon + 6)).iso;

  const sortedEvents = events.filter((event) => {
    const end = event.endDate || event.date;
    return !/^\d{4}-\d{2}-\d{2}$/.test(end) || end >= todayParts.iso;
  }).sort((a, b) => {
    if (a.pinToTrmnl && !b.pinToTrmnl) return -1;
    if (!a.pinToTrmnl && b.pinToTrmnl) return 1;
    return a.date.localeCompare(b.date) || a.time.localeCompare(b.time);
  });

  const categories: Array<{ id: string; label: string }> = [
    { id: 'all', label: 'All categories' },
    { id: 'town', label: 'Town' },
    { id: 'library', label: 'Library' },
    { id: 'arts', label: 'Arts' },
    { id: 'outdoors', label: 'Outdoors' },
    { id: 'community', label: 'Community' },
    { id: 'business', label: 'Business' },
    { id: 'school', label: 'School' },
  ];

  const eventCardsHtml = sortedEvents
    .map((ev) => {
      const dateParts = formatEventDateParts(ev.date);
      const cat = normalizeCategory(ev.category);
      const cleanTime = sanitizeLedgerText(ev.time || 'See details');
      const cleanLocation = sanitizeLedgerText(ev.location || (ev.source === 'display' ? '' : 'Cornwall, CT'));
      const cleanSource = sanitizeLedgerText(ev.sourceLabel || ev.source);
      const cleanTitle = sanitizeLedgerText(ev.title);
      const cleanSummary = sanitizeLedgerText(ev.summary);

      const whenWhere = [cleanTime, cleanLocation].filter(Boolean).join(' · ');
      const metaSegments = [
        categoryLabel(cat),
        cleanSource,
        ev.pinToTrmnl ? 'Featured on e-ink display' : '',
      ].filter(Boolean);

      return `
      <article
        class="event-card"
        data-date="${escapeHtml(ev.date)}"
        data-end-date="${escapeHtml(ev.endDate ?? '')}"
        data-category="${escapeHtml(cat)}"
      >
        <div class="event-date-col">
          <div class="event-date-top">${escapeHtml(dateParts.top)}</div>
          <div class="event-date-day">${escapeHtml(dateParts.bottom)}</div>
        </div>
        <div class="event-main">
          <h3 class="event-title">
            ${
              ev.url
                ? `<a href="${escapeHtml(ev.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(cleanTitle)}</a>`
                : escapeHtml(cleanTitle)
            }
          </h3>
          <div class="event-where-when">${escapeHtml(whenWhere)}<span class="event-meta"> · ${escapeHtml(metaSegments.join(' · '))}</span></div>
          ${cleanSummary ? `<p class="event-summary">${escapeHtml(cleanSummary)}</p>` : ''}
        </div>
        ${
          ev.url
            ? `<div class="event-cta">
                <a class="ledger-details-link" href="${escapeHtml(ev.url)}" target="_blank" rel="noopener noreferrer">Details &#x2197;</a>
              </div>`
            : ''
        }
      </article>`;
    })
    .join('\n');

  const mastheadRight = props.fullView
    ? `${props.fullView.edition.weather.currentTempF}°F · ${escapeHtml(sanitizeLedgerText(props.fullView.edition.weather.conditions))}`
    : 'Community calendar';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>The Cornwall Dispatch: What is happening in Cornwall, Connecticut</title>
  ${LEDGER_FONTS_HEAD_TAGS}
  <style>
    ${LEDGER_CSS_VARS}
    *, *::before, *::after { box-sizing: border-box; }
    img { max-width: 100%; height: auto; display: block; }
    body {
      margin: 0;
      background: var(--ledger-bg);
      color: var(--ledger-ink);
      font-family: var(--ledger-sans);
      font-size: var(--text-body);
      line-height: 1.58;
      font-variant-numeric: tabular-nums;
    }
    a { color: inherit; }

    .ledger-shell {
      max-width: 1180px;
      margin: 0 auto;
      padding: 24px 28px 72px;
    }
    .ledger-masthead {
      display: grid;
      grid-template-columns: 1fr auto 1fr;
      align-items: end;
      gap: 20px;
      padding-bottom: 18px;
      border-bottom: 5px double var(--ledger-ink);
    }
    .ledger-meta-left, .ledger-meta-right {
      font-size: var(--text-sm);
      color: var(--ledger-muted);
      line-height: 1.45;
    }
    .ledger-meta-right { text-align: right; }
    .ledger-wordmark {
      font-family: var(--ledger-serif);
      font-size: clamp(2.35rem, 5vw, 3.9rem);
      font-weight: 700;
      line-height: 0.96;
      letter-spacing: -0.03em;
      text-align: center;
      color: var(--ledger-ink);
      text-decoration: none;
    }
    .ledger-nav {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 0;
      border-bottom: 1px solid var(--ledger-rule);
      font-size: var(--text-sm);
    }
    .ledger-nav-links {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 20px;
    }
    .ledger-nav-links a {
      text-decoration: none;
      color: var(--ledger-ink);
      font-weight: 500;
      transition: color 160ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .ledger-nav-links a:hover { color: var(--ledger-accent); }
    .ledger-ics-link {
      background: var(--ledger-accent);
      color: #ffffff;
      text-decoration: none;
      font-weight: 600;
      padding: 7px 14px;
      border-radius: 5px;
      transition: background-color 160ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .ledger-ics-link:hover { background: var(--ledger-accent-hover); }

    .ledger-alert {
      margin-top: 16px;
      padding: 11px 16px;
      background: var(--ledger-surface);
      border-left: 4px solid var(--ledger-accent);
      font-size: var(--text-sm);
      font-weight: 500;
    }
    .ledger-alert.is-alert {
      background: var(--ledger-alert-bg);
      border-left-color: var(--ledger-alert);
      color: var(--ledger-alert);
    }

    .ledger-front {
      display: grid;
      grid-template-columns: 7fr 5fr;
      gap: 32px;
      margin-top: 26px;
      padding-bottom: 30px;
      border-bottom: 1px solid var(--ledger-rule);
    }
    .ledger-lead h1 {
      font-family: var(--ledger-serif);
      font-size: clamp(2rem, 3.4vw, 2.75rem);
      font-weight: 700;
      line-height: 1.07;
      letter-spacing: -0.025em;
      margin: 0 0 12px;
    }
    .ledger-deck {
      font-family: var(--ledger-serif);
      font-size: var(--text-heading);
      line-height: 1.38;
      color: var(--ledger-muted);
      margin: 0 0 18px;
      max-width: 65ch;
    }
    .ledger-figure { margin: 0 0 18px; }
    .ledger-lead :is(h1,h3) a { text-decoration: none; }
    .ledger-lead :is(h1,h3) a:hover { text-decoration: underline; }
    .read-more { display: inline-block; margin-bottom: 18px; }
    .ledger-figure img {
      width: 100%;
      aspect-ratio: 16 / 9;
      object-fit: cover;
    }
    .photo-heading {
      border-top: 1px solid var(--ledger-rule);
      margin: 0 0 12px;
      padding-top: 18px;
      font: 700 var(--text-heading)/1.15 var(--ledger-serif);
    }
    .photo-heading a { color: inherit; text-decoration: none; }
    .photo-heading a:hover { text-decoration: underline; }
    .dispatch-photo img { aspect-ratio: auto; max-height: 72vh; object-fit: contain; background: var(--ledger-surface); }
    .dispatch-photo > a { display: block; }
    .dispatch-photo .ledger-caption {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 4px 14px;
      max-width: none;
    }
    .photo-summary { flex-basis: 100%; color: var(--ledger-ink); line-height: 1.45; }
    .dispatch-photo .ledger-caption a { font-weight: 600; color: var(--ledger-accent); overflow-wrap: anywhere; }
    .ledger-caption {
      font-size: var(--text-sm);
      color: var(--ledger-muted);
      margin-top: 8px;
      max-width: 65ch;
    }
    .ledger-briefs-row {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
      gap: 18px;
      padding-top: 16px;
      border-top: 1px solid var(--ledger-rule);
    }
    .ledger-brief h3 {
      font-family: var(--ledger-serif);
      font-size: var(--text-body);
      font-weight: 700;
      margin: 0 0 4px;
      line-height: 1.3;
    }
    .ledger-brief p {
      margin: 0;
      font-size: var(--text-sm);
      color: var(--ledger-muted);
      max-width: 65ch;
    }

    .ledger-rail {
      border-left: 1px solid var(--ledger-rule);
      padding-left: 26px;
    }
    .ledger-section-title {
      font-family: var(--ledger-serif);
      font-size: var(--text-heading);
      font-weight: 700;
      letter-spacing: -0.02em;
      margin: 0 0 16px;
      padding-bottom: 8px;
      border-bottom: 1.5px solid var(--ledger-ink);
    }
    .ledger-desk-block {
      padding: 14px 16px;
      background: var(--ledger-surface);
      margin-bottom: 14px;
    }
    .ledger-desk-block:last-child { margin-bottom: 0; }
    .ledger-desk-block h3 {
      margin: 0 0 4px;
      font-size: var(--text-sm);
      font-weight: 700;
      color: var(--ledger-accent);
    }
    .ledger-desk-stat {
      font-family: var(--ledger-serif);
      font-size: var(--text-heading);
      font-weight: 700;
      line-height: 1.2;
      margin-bottom: 4px;
    }
    .ledger-desk-note {
      font-size: var(--text-sm);
      color: var(--ledger-muted);
      margin: 0;
      max-width: 65ch;
    }

    .calendar-section { margin-top: 34px; }
    .posted-events { display: none; }
    #calendar:target .posted-events { display: block; margin-bottom: 30px; }

    .seven-day-strip {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
      gap: 8px;
      margin-bottom: 18px;
    }
    .day-chip {
      background: var(--ledger-card);
      border: 1px solid var(--ledger-rule);
      padding: 10px 8px;
      text-align: center;
      cursor: pointer;
      font-family: var(--ledger-sans);
      color: var(--ledger-ink);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 2px;
      transition: border-color 160ms cubic-bezier(0.22, 1, 0.36, 1), background-color 160ms cubic-bezier(0.22, 1, 0.36, 1), color 160ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .day-chip:hover { border-color: var(--ledger-ink); }
    .day-chip.active {
      background: var(--ledger-accent);
      color: #ffffff;
      border-color: var(--ledger-accent);
    }
    .day-chip-wk {
      font-size: var(--text-sm);
      font-weight: 500;
      opacity: 0.85;
    }
    .day-chip-num {
      font-family: var(--ledger-serif);
      font-size: var(--text-heading);
      font-weight: 700;
      line-height: 1.1;
    }
    .day-chip-count {
      font-size: var(--text-sm);
      color: var(--ledger-muted);
    }
    .day-chip.active .day-chip-count { color: #e7f0ec; }

    .controls-bar {
      background: var(--ledger-surface);
      border-top: 1px solid var(--ledger-rule);
      border-bottom: 1px solid var(--ledger-rule);
      padding: 14px 16px;
      margin-bottom: 20px;
    }
    .tabs-row {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      padding-bottom: 12px;
      border-bottom: 1px solid var(--ledger-rule);
      margin-bottom: 12px;
    }
    .time-tabs {
      display: inline-flex;
      flex-wrap: wrap;
      background: var(--ledger-card);
      border: 1px solid var(--ledger-rule);
      border-radius: 6px;
      padding: 2px;
      gap: 2px;
    }
    .time-tab {
      font-family: var(--ledger-sans);
      font-size: var(--text-sm);
      font-weight: 600;
      padding: 6px 12px;
      border: 0;
      border-radius: 4px;
      background: transparent;
      color: var(--ledger-ink);
      cursor: pointer;
      transition: background-color 160ms cubic-bezier(0.22, 1, 0.36, 1), color 160ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .time-tab.active {
      background: var(--ledger-ink);
      color: #ffffff;
    }
    .search-input {
      font-family: var(--ledger-sans);
      font-size: var(--text-sm);
      padding: 8px 12px;
      border: 1px solid var(--ledger-rule);
      min-width: 240px;
      background: var(--ledger-card);
      color: var(--ledger-ink);
    }
    .cat-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .cat-pills {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .cat-filter-pill {
      font-family: var(--ledger-sans);
      font-size: var(--text-sm);
      padding: 5px 10px;
      border: 1px solid transparent;
      border-radius: 4px;
      background: transparent;
      color: var(--ledger-muted);
      cursor: pointer;
      font-weight: 500;
      transition: background-color 160ms cubic-bezier(0.22, 1, 0.36, 1), color 160ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .cat-filter-pill:hover { color: var(--ledger-ink); }
    .cat-filter-pill.active {
      background: var(--ledger-accent);
      color: #ffffff;
      font-weight: 600;
    }
    .results-count {
      font-size: var(--text-sm);
      color: var(--ledger-muted);
      font-weight: 500;
    }

    .events-list {
      border-top: 1px solid var(--ledger-ink);
    }
    .event-card {
      padding: 18px 0;
      border-bottom: 1px solid var(--ledger-rule);
      display: grid;
      grid-template-columns: 108px 1fr auto;
      gap: 20px;
      align-items: start;
    }
    .event-card.hidden-event { display: none; }
    .event-date-top {
      font-size: var(--text-body);
      font-weight: 700;
      color: var(--ledger-accent);
      line-height: 1.25;
    }
    .event-date-day {
      font-size: var(--text-sm);
      color: var(--ledger-muted);
      margin-top: 2px;
    }
    .event-title {
      margin: 0 0 4px;
      font-family: var(--ledger-serif);
      font-size: var(--text-heading);
      font-weight: 700;
      line-height: 1.22;
    }
    .event-title a { text-decoration: none; }
    .event-title a:hover {
      text-decoration: underline;
      text-underline-offset: 3px;
      color: var(--ledger-accent);
    }
    .event-where-when {
      font-size: var(--text-sm);
      color: var(--ledger-muted);
      margin-bottom: 6px;
    }
    .event-summary {
      margin: 0;
      font-size: var(--text-body);
      color: var(--ledger-ink);
      max-width: 65ch;
    }
    .ledger-details-link {
      font-size: var(--text-sm);
      font-weight: 600;
      text-decoration: underline;
      text-underline-offset: 3px;
      color: var(--ledger-accent);
      white-space: nowrap;
    }
    .empty-state {
      background: var(--ledger-surface);
      border: 1px solid var(--ledger-rule);
      padding: 36px 20px;
      text-align: center;
      display: none;
    }
    .empty-state.visible { display: block; }
    .footer-note {
      margin-top: 32px;
      padding-top: 18px;
      border-top: 1px solid var(--ledger-rule);
      font-size: var(--text-sm);
      color: var(--ledger-muted);
    }

    @media (max-width: 900px) {
      .ledger-front { grid-template-columns: 1fr; }
      .ledger-rail {
        border-left: 0;
        border-top: 1px solid var(--ledger-rule);
        padding-left: 0;
        padding-top: 22px;
      }
    }
    @media (max-width: 720px) {
      .ledger-shell { padding: 18px 16px 56px; }
      .ledger-masthead {
        grid-template-columns: 1fr;
        text-align: center;
        gap: 6px;
      }
      .ledger-meta-left, .ledger-meta-right { text-align: center; }
      .seven-day-strip { grid-template-columns: repeat(4, minmax(0, 1fr)); }
      .time-tab { padding: 6px 9px; font-size: 13px; }
      .event-card {
        grid-template-columns: 1fr;
        gap: 8px;
      }
      .search-input { min-width: 100%; }
    }
    ${READER_STYLES}
  </style>
</head>
<body>
  <div class="ledger-shell">
    <header class="ledger-masthead">
      <div class="ledger-meta-left">
        <div>Cornwall and West Cornwall, Connecticut</div>
        <div>Town and Chronicle Edition</div>
      </div>
      <a class="ledger-wordmark" href="/whats-on">${renderCoveredBridgeEmblemSvg(46, 20)}The Cornwall Dispatch</a>
      <div class="ledger-meta-right">
        <div>${escapeHtml(fullDateLabel)}</div>
        <div>${mastheadRight}</div>
      </div>
    </header>

    <nav class="ledger-nav" aria-label="Primary navigation">
      <div class="ledger-nav-links publisher-links">
        ${MARKET_LINK}
        <a href="${PREVIEW_PATH}">E-ink display</a>
        <a href="/mockups">Design system</a>
        <a href="/admin">Pressroom admin</a>
      </div>
      <div class="ledger-nav-links phone-links">
        ${MARKET_LINK}
        <a href="#calendar">Calendar</a>
        ${props.fullView ? '<a href="#weather">Forecast</a>' : ''}
      </div>
      <a class="ledger-ics-link" href="/api/calendar?format=ics" aria-label="Subscribe to the town calendar">Subscribe</a>
    </nav>

    <main>
      ${renderReadings(props)}
      <p id="expired-story" role="status" hidden>That story is no longer available. Here’s the latest edition.</p>
      ${renderBroadsheetFront(props.fullView, props.frontPhoto)}

      <section class="calendar-section" id="calendar" aria-label="Upcoming town calendar">
        <div class="reader-only">
          <h1>Town calendar</h1>
          <div class="reader-date">${escapeHtml(fullDateLabel)}</div>
        </div>
        <h2 class="ledger-section-title">Upcoming town calendar</h2>

        <details class="calendar-filters">
          <summary>Search and filter <span id="filter-status"></span><span class="filter-mark" aria-hidden="true"></span></summary>
          <div class="seven-day-strip" aria-label="Next 7 days">
            ${sevenDays
              .map(
                (d) => `
                <button
                  type="button"
                  class="day-chip"
                  data-day-iso="${escapeHtml(d.iso)}"
                >
                  <span class="day-chip-wk">${escapeHtml(d.weekdayShort)}</span>
                  <span class="day-chip-num">${d.dayNum}</span>
                  <span class="day-chip-count">${d.count} ${d.count === 1 ? 'event' : 'events'}</span>
                </button>`,
              )
              .join('')}
          </div>

          <div class="controls-bar">
            <div class="tabs-row">
              <div class="time-tabs" role="tablist" aria-label="Timeframe">
                <button type="button" class="time-tab active" data-range="all">All upcoming</button>
                <button type="button" class="time-tab" data-range="today">Today</button>
                <button type="button" class="time-tab" data-range="weekend">This weekend</button>
                <button type="button" class="time-tab" data-range="next-week">Next week</button>
              </div>
              <input
                id="whats-on-search"
                class="search-input"
                type="search"
                placeholder="Search events, venues, towns..."
                aria-label="Search events"
              />
            </div>
            <div class="cat-row">
              <div class="cat-pills" role="group" aria-label="Categories">
                ${categories
                  .map(
                    (c, idx) =>
                      `<button type="button" class="cat-filter-pill ${idx === 0 ? 'active' : ''}" data-cat="${escapeHtml(c.id)}">${escapeHtml(c.label)}</button>`,
                  )
                  .join('')}
              </div>
              <div id="whats-on-count" class="results-count">${sortedEvents.length} upcoming events</div>
            </div>
          </div>
        </details>

        <section id="events-list" class="events-list">
          ${eventCardsHtml}
        </section>
        ${renderPostedEvents(undated)}

        <div id="whats-on-empty" class="empty-state ${sortedEvents.length === 0 ? 'visible' : ''}">
          <p style="font-family:var(--ledger-serif);font-size:var(--text-heading);margin:0 0 8px;">No matching events for this filter.</p>
          <p style="color:var(--ledger-muted);margin:0 0 14px;font-size:var(--text-sm);">Try clearing your date or category filter to see all upcoming Cornwall gatherings.</p>
          <button type="button" id="reset-filters-btn" class="time-tab active">Reset all filters</button>
        </div>
      </section>
      <nav class="reader-navigation" aria-label="Explore Cornwall">
        ${MARKET_LINK}
        <a href="/whats-on">Today’s edition</a>
        <a href="#calendar">Town calendar</a>
        ${props.fullView ? '<a href="#weather">Forecast</a>' : ''}
      </nav>

      <p class="footer-note">
        Updated ${escapeHtml(
          Number.isFinite(Date.parse(props.generatedAt))
            ? new Intl.DateTimeFormat('en-US', {
                timeZone: CORNWALL_TZ,
                month: 'short',
                day: 'numeric',
                year: 'numeric',
                hour: 'numeric',
                minute: '2-digit',
              }).format(new Date(props.generatedAt)) + ' ET'
            : props.generatedAt,
        )} · Curated from the Cornwall Chronicle, Town of Cornwall, Cornwall Library, and local organizations.
      </p>
    </main>
  </div>

  <script>
    (function () {
      // QR destinations hide the front page. Defer its image request until
      // the reader actually returns to the edition, including via Back.
      const template = document.querySelector('.dispatch-photo template');
      const frontTitle = document.title;
      const filters = document.querySelector('.calendar-filters');
      // Native summary activation keeps the controls immediate. Keyboard and
      // assistive clicks have no pointer click count.
      filters.querySelector('summary').addEventListener('click', event => {
        filters.classList.toggle('pointer-toggle', event.detail > 0);
      });
      function showDestination() {
        const target = document.getElementById(location.hash.slice(1));
        if (template && template.isConnected && !target?.matches('.reader, .calendar-section, .ledger-desk-block')) {
          const photo = template.content.querySelector('img');
          photo.addEventListener('error', () => photo.closest('figure').hidden = true, { once: true });
          template.replaceWith(photo);
        }
        const title = target && target.querySelector('h1');
        document.title = title ? title.textContent + ' | The Cornwall Dispatch' : frontTitle;
        filters.classList.remove('pointer-toggle');
        filters.open = location.hash !== '#calendar';
      }
      showDestination();
      window.addEventListener('hashchange', showDestination);

      // A cached page can predate the poster. Retry once with a fresh cache key.
      function checkStory() {
        const anchor = location.hash.slice(1);
        const notice = document.getElementById('expired-story');
        notice.hidden = true;
        if (!/^s[a-z0-9]{8,10}(-[1-3])?$/.test(anchor) || document.getElementById(anchor)) return;
        const url = new URL(location.href);
        if (url.searchParams.get('v') !== anchor) {
          url.searchParams.set('v', anchor);
          location.replace(url.href);
          return;
        }
        notice.hidden = false;
      }
      checkStory();
      window.addEventListener('hashchange', checkStory);
      var TODAY_ISO = ${JSON.stringify(todayParts.iso)};
      var WEEKEND_START = ${JSON.stringify(weekendStartIso)};
      var WEEKEND_END = ${JSON.stringify(weekendEndIso)};
      var NEXT_WEEK_START = ${JSON.stringify(nextWeekStartIso)};
      var NEXT_WEEK_END = ${JSON.stringify(nextWeekEndIso)};

      var state = {
        range: 'all',
        dayIso: '',
        category: 'all',
        query: ''
      };

      var cards = Array.prototype.slice.call(document.querySelectorAll('.event-card'));
      var timeTabs = Array.prototype.slice.call(document.querySelectorAll('.time-tab[data-range]'));
      var dayChips = Array.prototype.slice.call(document.querySelectorAll('.day-chip'));
      var catPills = Array.prototype.slice.call(document.querySelectorAll('.cat-filter-pill'));
      var searchInput = document.getElementById('whats-on-search');
      var countEl = document.getElementById('whats-on-count');
      var emptyEl = document.getElementById('whats-on-empty');
      var resetBtn = document.getElementById('reset-filters-btn');

      function applyFilters() {
        var visible = 0;
        var q = state.query.toLowerCase();

        cards.forEach(function (card) {
          var evDate = card.getAttribute('data-date') || '';
          var evCat = card.getAttribute('data-category') || '';
          var isIso = /^\\d{4}-\\d{2}-\\d{2}$/.test(evDate);

          var matchRange = true;
          if (state.dayIso) {
            matchRange = evDate === state.dayIso;
          } else if (state.range === 'today') {
            matchRange = evDate === TODAY_ISO;
          } else if (state.range === 'weekend') {
            matchRange = isIso && evDate >= WEEKEND_START && evDate <= WEEKEND_END;
          } else if (state.range === 'next-week') {
            matchRange = isIso && evDate >= NEXT_WEEK_START && evDate <= NEXT_WEEK_END;
          }

          var matchCat = state.category === 'all' || evCat === state.category;
          var matchQuery = !q || (card.textContent || '').toLowerCase().indexOf(q) !== -1;

          var show = matchRange && matchCat && matchQuery;
          card.classList.toggle('hidden-event', !show);
          if (show) visible++;
        });

        if (countEl) {
          countEl.textContent = visible + (visible === 1 ? ' upcoming event' : ' upcoming events');
        }
        document.getElementById('filter-status').textContent =
          (state.range !== 'all' || state.dayIso || state.category !== 'all' || q)
            ? visible + (visible === 1 ? ' result' : ' results') : '';
        if (emptyEl) {
          emptyEl.classList.toggle('visible', visible === 0);
        }
      }

      timeTabs.forEach(function (btn) {
        btn.addEventListener('click', function () {
          state.range = btn.getAttribute('data-range') || 'all';
          state.dayIso = '';
          dayChips.forEach(function (c) { c.classList.remove('active'); });
          timeTabs.forEach(function (t) { t.classList.toggle('active', t === btn); });
          applyFilters();
        });
      });

      dayChips.forEach(function (chip) {
        chip.addEventListener('click', function () {
          var iso = chip.getAttribute('data-day-iso') || '';
          if (state.dayIso === iso) {
            state.dayIso = '';
            chip.classList.remove('active');
          } else {
            state.dayIso = iso;
            dayChips.forEach(function (c) { c.classList.toggle('active', c === chip); });
            timeTabs.forEach(function (t) { t.classList.remove('active'); });
          }
          applyFilters();
        });
      });

      catPills.forEach(function (pill) {
        pill.addEventListener('click', function () {
          state.category = pill.getAttribute('data-cat') || 'all';
          catPills.forEach(function (p) { p.classList.toggle('active', p === pill); });
          applyFilters();
        });
      });

      if (searchInput) {
        searchInput.addEventListener('input', function () {
          state.query = searchInput.value.trim();
          applyFilters();
        });
      }

      if (resetBtn) {
        resetBtn.addEventListener('click', function () {
          state.range = 'all';
          state.dayIso = '';
          state.category = 'all';
          state.query = '';
          if (searchInput) searchInput.value = '';
          dayChips.forEach(function (c) { c.classList.remove('active'); });
          timeTabs.forEach(function (t) {
            t.classList.toggle('active', t.getAttribute('data-range') === 'all');
          });
          catPills.forEach(function (p) {
            p.classList.toggle('active', p.getAttribute('data-cat') === 'all');
          });
          applyFilters();
        });
      }
    })();
  </script>
</body>
</html>`;
}
