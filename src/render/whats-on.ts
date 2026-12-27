import { DISPATCH_NAME } from '../brand.js';
import { distinctListings, eventTime, eventTitle } from '../calendar/listings.js';
import { sanitizeLedgerText } from '../design/ledger-tokens.js';
import { CALENDAR_CONTROLS, CALENDAR_SCRIPT, CALENDAR_STYLES } from './month-calendar.js';
import { editionStoryAnchor, publishStories, sourceLink, storyAnchor } from '../stories.js';
import { reviewedStories } from '../reviewed-sources.js';
import { instagramPostCode, type FrontPhoto } from '../front-photo.js';
import { selectTownStories } from '../town-stories.js';
import { expiredEventDay } from '../current-edition.js';
import { renderFieldNotes, type FieldNote } from './field-notes.js';
import { buildAlmanacData } from '../sources/almanac.js';
import { isWeatherCurrent } from '../sources/weather.js';
import type { FullDataView, PublishedStory, UpcomingEventItem } from '../types.js';
import { PREVIEW_PATH } from './navigation.js';
import { READER_STYLES } from './reader-styles.js';
import { dispatchWordmark } from './dispatch-wordmark.js';
import { NOTEBOOK_FONTS_HEAD_TAGS, PINE, UNDERLINE, RIVER } from './notebook.js';
import { NOTEBOOK_STYLES } from './notebook-styles.js';
import { escapeHtml, renderMoonMedallionSvg, renderWeatherGlyphSvg } from './svg.js';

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
  editedByHuman?: boolean;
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
  fieldNotes?: FieldNote[];
  frontPhoto?: FrontPhoto;
  storyPhotos?: FrontPhoto[];
  events: WhatsOnEvent[];
  fullView: ReaderView | null;
  generatedAt: string;
  nowIso?: string;
  readings?: Array<{ generatedAt: string; stories: PublishedStory[] }>;
}

const CORNWALL_TZ = 'America/New_York';
const cornwallDay = new Intl.DateTimeFormat('en-CA', { timeZone: CORNWALL_TZ });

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

function renderReadings(props: WhatsOnPageProps, today: string): string {
  const { fullView, readings = [], frontPhoto } = props;
  const photos = photoIndex(props);
  const editions = new Map(readings.map((item) => [item.generatedAt, item.stories]));
  const current = fullView?.edition;
  if (current && !editions.has(current.generatedAt)) {
    editions.set(current.generatedAt, fullView?.readerStories ?? reviewedStories(current.generatedAt, publishStories(current)));
  }
  return [...editions].map(([generatedAt, stories]) => {
    const date = dateline(generatedAt);
    if (!date) return '';
    const oldEdition = cornwallDay.format(new Date(generatedAt)) < today;
    return stories.map((story, i) => {
      // Keep printed destinations intact. Cross-links from a reviewed edition
      // should follow its actual running order, including promoted archives.
      const anchor = storyAnchor(generatedAt, i);
      const visibleSlot = current?.storyAnchors?.indexOf(anchor) ?? -1;
      const reviewed = current?.storyAnchors && (generatedAt === current.generatedAt || visibleSlot >= 0)
        ? current : undefined;
      const isLead = reviewed ? visibleSlot === 0 : i === 0;
      const briefs = reviewed ? reviewed.dispatches : stories.slice(1);
      const destination = (slot: number) => reviewed ? editionStoryAnchor(reviewed, slot) : storyAnchor(generatedAt, slot);
      const source = sourceLink(story.source?.label ?? '', story.source?.url);
      const ended = expiredEventDay(source?.url, props.events, today);
      const archive = ended ? 'This event has passed.' : oldEdition ? 'From the Dispatch archive.' : '';
      const post = instagramPostCode(source?.url);
      const photo = post ? photos.get(post) :
        current && frontPhoto && frontPhoto.slot >= 0 &&
        editionStoryAnchor(current, frontPhoto.slot) === anchor ? frontPhoto : undefined;
      return `<article id="${anchor}" class="reader">
        <h1>${copy(story.headline)}</h1>
        ${date}
        ${archive ? `<div class="archive-note"><strong>${archive}</strong> <a href="#calendar">See upcoming events →</a></div>` : ''}
        ${photo ? printPhoto(photo) : ''}
        <p class="ledger-deck">${copy(story.deck)}</p>
        ${story.paragraphs.map((p) => `<p>${copy(p)}</p>`).join('')}
        ${source ? `<p class="reader-source"><a href="${escapeHtml(source.url)}" rel="noopener noreferrer"><span>Read original <span aria-hidden="true">↗</span></span> <span>${copy(source.label)}</span></a></p>` : ''}
        ${isLead && briefs.length ? `<aside class="reader-briefs">
          <h2 class="ledger-section-title">More from this edition</h2>
          ${briefs.map((brief, j) =>
            `<a href="#${destination(j + 1)}">${copy(brief.headline)}</a>`,
          ).join('')}
        </aside>` : ''}
        <nav aria-label="Continue reading">
          ${!isLead && destination(0) !== 'calendar' ? `<a href="#${destination(0)}">Lead story</a>` : ''}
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
  const approved = distinctListings(props.events.filter(ev => !ev.status || ev.status === 'approved'));
  // One slot, two credits. Never change a saved event or collapse different sessions.
  const credits = new Map<WhatsOnEvent, WhatsOnEvent>();
  const events = approved.filter(entry => {
    if (entry.source !== 'chronicle' || entry.pinToTrmnl || !entry.location || eventTime(entry.time) === undefined) return true;
    const original = approved.find(other =>
      other.source === 'parallel-extract' && other.url && other.date === entry.date &&
      eventTitle(other) === eventTitle(entry) && eventTime(other.time) === eventTime(entry.time) &&
      other.location.split(',')[0] === entry.location.split(',')[0]);
    if (!original) return true;
    credits.set(original, entry);
    return false;
  });
  const undated: UpcomingEventItem[] = [];
  const posted = postedEvents(props.fullView, week[0]);
  if (!posted.length) return { events, undated, credits };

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
    const start = eventTime(item.whereAndTime);
    const dayEvents = events.filter(event => event.date === date);
    const dayTitles = dayEvents.map(event => titleKey(eventTitle(event)));
    if (dayEvents.some((event, i) => {
      const time = eventTime(event.time);
      if (dayTitles[i] === title) return time === undefined || start === undefined || start === time;
      // Long names on the sign can lose a surname. Require the same hour and venue.
      const venue = item.whereAndTime.split(/[•·]/)[0].trim();
      return title.split(' ').length >= 3 && dayTitles[i].startsWith(title + ' ') &&
        start !== undefined && start === time && venue === event.location.split(',')[0];
    })) continue;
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
  return { events, undated, credits };
}

// Keep photos separate from the immutable printed copy. An archive match needs
// the very same post, never just a shared publisher, caption or headline.
function photoIndex({ frontPhoto, storyPhotos = [] }: WhatsOnPageProps) {
  const photos = new Map<string, FrontPhoto>();
  for (const photo of [...storyPhotos, frontPhoto]) {
    const code = instagramPostCode(photo?.url);
    if (photo && code) photos.set(code, photo);
  }
  return photos;
}

const copy = (s: string) => escapeHtml(sanitizeLedgerText(s));

function printPhoto(photo: FrontPhoto, storyHref?: string) {
  const original = escapeHtml(photo.url);
  const img = `<img src="/whats-on?photo=${escapeHtml(photo.id)}" alt="${escapeHtml(photo.alt)}" width="${photo.width}" height="${photo.height}" decoding="async"${storyHref ? ' loading="lazy"' : ''}>`;
  const date = new Date(photo.publishedAt).toLocaleDateString('en-US', {
    timeZone: CORNWALL_TZ, month: 'short', day: 'numeric',
  });
  return `<figure class="ledger-figure dispatch-photo">
    <a class="print-image" href="${storyHref || original}"${storyHref ? '' : ' rel="noopener noreferrer" target="_blank"'}>
      <template>${img}</template><noscript>${img}</noscript>
    </a>
    <figcaption class="ledger-caption">
      <a href="${original}" rel="noopener noreferrer" target="_blank" aria-label="Original Instagram post by @${escapeHtml(photo.handle)}">@${escapeHtml(photo.handle)} ↗</a>
      <time datetime="${escapeHtml(photo.publishedAt)}">${escapeHtml(date)}</time>
    </figcaption>
  </figure>`;
}

function frontFigure(edition?: ReaderView['edition'], photo?: FrontPhoto) {
  if (!photo || !edition) return `<figure class="ledger-figure">
    <img src="/mockup-assets/covered-bridge.png" alt="West Cornwall Covered Bridge spanning the Housatonic River in late autumn" loading="lazy" />
    <figcaption class="ledger-caption">West Cornwall Covered Bridge</figcaption>
  </figure>`;
  const brief = photo.slot > 0 && edition.dispatches[photo.slot - 1];
  const caption = brief
    ? `<a href="#${editionStoryAnchor(edition, photo.slot)}">${copy(brief.headline)} →</a>`
    : photo.placement === 'town' ? 'Around town' : '';
  return `<div class="front-print">${printPhoto(photo)}${caption ? `<div class="photo-heading">${caption}</div>` : ''}</div>`;
}

function aroundTown({ fullView, readings = [], storyPhotos = [], frontPhoto }: WhatsOnPageProps) {
  if (!fullView || !storyPhotos.length) return '';
  const stories = selectTownStories({
    edition: fullView.edition, readings, storyPhotos, frontPhoto,
  }).map(({ photo, anchor, headline }) => {
    const href = '#' + anchor;
    return `<article>${printPhoto(photo, href)}<h3><a href="${href}">${copy(headline)}</a></h3></article>`;
  });
  return stories.length ? `<section class="around-town">
    <h2 class="ledger-section-title">Around town</h2>
    <div class="photo-row">${stories.join('')}</div>
  </section>` : '';
}

function renderNotebookFront(props: WhatsOnPageProps, now: Date): string {
  const { fullView, frontPhoto } = props;
  if (!fullView) {
    return `<section class="ledger-front" aria-label="Town edition front page">
      <article class="ledger-lead">
        <div class="lead-copy">
          <h1>What’s on in Cornwall</h1>${UNDERLINE}
          <p class="ledger-deck">Explore town meetings, library programs and neighborhood gatherings in the calendar.</p>
          <a class="read-more" href="#calendar">Open the calendar →</a>
        </div>
        ${frontFigure()}
      </article>
    </section>`;
  }
  const { edition, parallel } = fullView;
  const { weather, river } = edition;
  // Sun and moon follow the reader's Cornwall date. The original edition
  // date still controls which stories and posted events belong to that day.
  const almanac = buildAlmanacData(now);
  const sameDay = cornwallDay.format(new Date(edition.generatedAt)) === almanac.dateIso;
  const current = isWeatherCurrent(weather, now);
  const riverVal = river.dischargeCfs === null
    ? 'No recent flow reading'
    : `${river.dischargeCfs.toLocaleString('en-US')} cfs${river.gageHeightFt != null ? ` · ${river.gageHeightFt.toFixed(2)} ft` : ''}`;
  const alert = (current && weather.alerts[0]?.headline) || (sameDay && (
    (current && edition.alertBanner) ||
    (parallel.decisions.hasSchoolDisruption && 'Check Region 1 school notices for schedule changes.')));
  const briefs = edition.dispatches.slice(0, 3).map((d, i) => `
    <article class="ledger-brief">
      <h3><a href="#${editionStoryAnchor(edition, i + 1)}">${copy(d.headline)}</a></h3>
      <p>${copy(d.body)}</p>
    </article>`).join('');
  const glyph = current && weather.conditions ? renderWeatherGlyphSvg(weather.conditions, 54) : '';
  const moon = renderMoonMedallionSvg(almanac.moonPhaseFraction, 54);
  const conditions = current ? (weather.hourly?.length ? `${weather.currentTempF}°F · ` : '') + copy(weather.conditions) : 'Forecast delayed';
  const forecastLink = '<a href="https://forecast.weather.gov/MapClick.php?lat=41.8456&amp;lon=-73.3284">National Weather Service ↗</a>';
  const outlook = current ? `High ${weather.highF}° / Low ${weather.lowF}° · ${copy(weather.wind)}` : forecastLink;
  const phase = `${copy(almanac.moonPhaseName)} · ${almanac.moonIlluminationPct}% lit`;
  const sunlight = `<span>Sunrise ${copy(almanac.sunrise)}</span> · <span>Sunset ${copy(almanac.sunset)}</span>`;
  const riverSource = `<a href="https://waterdata.usgs.gov/monitoring-location/USGS-01199000/">USGS at Falls Village ↗</a>${river.dischargeCfs !== null && river.statusLabel === 'PROVISIONAL' ? ' · Provisional' : ''}`;
  return `
    ${alert ? `<div class="ledger-alert" role="status">${copy(alert)}</div>` : ''}
    <section id="weather" class="reader" aria-label="Weather and almanac">
      <h1>Weather &amp; almanac</h1>
      ${props.fieldNotes?.length ? '<a class="field-jump" href="#field-notes">Field notes ↓</a>' : ''}
      ${current ? `<div class="weather-source">${forecastLink} ${dateline(weather.fetchedAt)}</div>` : ''}
      <div class="weather-now">
        ${glyph}
        <div><strong>${conditions}</strong>${outlook}</div>
      </div>
      <section id="almanac" aria-label="Sun and moon">
        <div class="weather-now">
          ${renderWeatherGlyphSvg('Sunny', 48)}
          <div><strong>${sunlight}</strong>${copy(almanac.dayLengthLabel)} of daylight · ${copy(almanac.daylightDeltaLabel)} from yesterday</div>
        </div>
        <div class="weather-now">
          ${moon}
          <div><strong>${copy(almanac.moonPhaseName)}</strong>${almanac.moonIlluminationPct}% illuminated</div>
        </div>
      </section>
      <div class="weather-now river-level">
        ${RIVER}
        <div><strong>Housatonic River <span>${escapeHtml(riverVal)}</span></strong>
          <div class="weather-source">${riverSource} ${river.dischargeCfs !== null && river.observedAt ? dateline(river.observedAt) : ''}</div>
        </div>
      </div>
      ${current && weather.periods.length ? `<h2 class="ledger-section-title">Forecast</h2>
        ${weather.periods.slice(0, 5).map(period => `<div class="forecast-period">
          <h3>${copy(period.name)}</h3><p>${copy(period.detailedForecast || period.shortForecast)}</p>
        </div>`).join('')}` : ''}
      ${renderFieldNotes(props.fieldNotes ?? [], almanac.dateIso)}
    </section>
    <section class="ledger-front" aria-label="Town edition front page">
      <article class="ledger-lead">
        <div class="lead-copy">
          <h1><a href="#${editionStoryAnchor(edition)}">${copy(edition.leadStory.headline)}</a></h1>
          ${UNDERLINE}
          <p class="ledger-deck">${copy(edition.leadStory.deck)}</p>
          <div class="lead-action">
            <a class="ledger-details-link read-more" href="#${editionStoryAnchor(edition)}">${editionStoryAnchor(edition) === 'calendar' ? 'Open the calendar' : 'Read the full story'} <span aria-hidden="true">→</span></a>
            ${PINE}
          </div>
        </div>
        ${frontFigure(edition, frontPhoto)}
      </article>
      ${briefs ? `<div class="ledger-briefs-row">${briefs}</div>` : ''}
      <aside class="ledger-rail" aria-label="Conditions in Cornwall">
        <div class="ledger-desk-block">
          <h3><a href="#weather">Weather and wind <span aria-hidden="true">↗</span></a></h3>
          <div class="field-icon">${glyph}</div>
          <div class="ledger-desk-stat">${conditions}</div>
          <p class="ledger-desk-note">${outlook}</p>
        </div>
        <div class="ledger-desk-block river-level">
          <h3>Housatonic River</h3>
          <div class="field-icon">${RIVER}</div>
          <div class="ledger-desk-stat">${escapeHtml(riverVal)}</div>
          <p class="ledger-desk-note">${riverSource}</p>
        </div>
        <div class="ledger-desk-block">
          <h3><a href="#weather">Sun and moon <span aria-hidden="true">↗</span></a></h3>
          <div class="field-icon">${moon}</div>
          <div class="ledger-desk-stat">${phase}</div>
          <p class="ledger-desk-note">${sunlight}</p>
        </div>
      </aside>
      ${aroundTown(props)}
    </section>`;
}


export function renderWhatsOnHtml(props: WhatsOnPageProps): string {
  const now = props.nowIso ? new Date(props.nowIso) : new Date();
  const todayParts = getCornwallDateParts(now);
  const fullDateLabel = `${todayParts.weekdayLong}, ${todayParts.monthLong} ${todayParts.dayNum}, ${todayParts.yearNum}`;

  const noon = new Date(todayParts.iso + 'T12:00:00Z');
  const week = Array.from({ length: 7 }, (_, i) => getCornwallDateParts(addDaysIso(noon, i)));
  const { events, undated, credits } = calendarListings(props, week.map((day) => day.iso));
  const sevenDays = week.map((parts, i) => {
    const count = events.filter(ev => ev.date <= parts.iso && (ev.endDate || ev.date) >= parts.iso).length;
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

  const weekendStartIso = getCornwallDateParts(addDaysIso(noon, weekendStartOffset)).iso;
  const weekendEndIso = getCornwallDateParts(addDaysIso(noon, weekendEndOffset)).iso;

  const daysUntilNextMon = ((8 - todayParts.dayOfWeek) % 7) || 7;
  const nextWeekStartIso = getCornwallDateParts(addDaysIso(noon, daysUntilNextMon)).iso;
  const nextWeekEndIso = getCornwallDateParts(addDaysIso(noon, daysUntilNextMon + 6)).iso;

  const past = (event: WhatsOnEvent) => {
    const end = event.endDate || event.date;
    return /^\d{4}-\d{2}-\d{2}$/.test(end) && end < todayParts.iso;
  };
  const upcoming = events.filter(event => !past(event)).length;
  const sortedEvents = events.sort((a, b) => {
    if (a.pinToTrmnl && !b.pinToTrmnl) return -1;
    if (!a.pinToTrmnl && b.pinToTrmnl) return 1;
    return a.date.localeCompare(b.date) || (eventTime(a.time) ?? Infinity) - (eventTime(b.time) ?? Infinity) ||
      a.time.localeCompare(b.time);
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
      const chronicle = ev.source === 'chronicle' ? ev : credits.get(ev);
      const cleanSource = ev.source === 'chronicle' ? '' : sanitizeLedgerText(ev.sourceLabel || ev.source);
      const issue = chronicle?.sourceLabel?.replace(/^Cornwall Chronicle[ ·]*/i, '').trim();
      const credit = 'Cornwall Chronicle' + (issue ? ' · ' + sanitizeLedgerText(issue) : '');
      const issueLink = chronicle?.url && /^https:\/\/(?:www\.)?cornwallchronicle\.org\//i.test(chronicle.url)
        ? `<a href="${escapeHtml(chronicle.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(credit)} ↗</a>`
        : escapeHtml(credit);
      const cleanTitle = sanitizeLedgerText(eventTitle(ev));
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
        data-category="${escapeHtml(cat)}"${chronicle ? ' data-chronicle' : ''}${past(ev) ? ' hidden' : ''}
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
          ${chronicle ? `<p class="issue-credit">${issueLink}</p>` : ''}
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

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${DISPATCH_NAME}: What is happening in Cornwall, Connecticut</title>
  ${NOTEBOOK_FONTS_HEAD_TAGS}
  <style>
    ${NOTEBOOK_STYLES}
    ${READER_STYLES}
    ${CALENDAR_STYLES}
  </style>
</head>
<body>
  <div class="dispatch-ribbon">
    <span>Cornwall, Connecticut</span><time datetime="${todayParts.iso}">${escapeHtml(fullDateLabel)}</time>
  </div>
  <div class="ledger-shell">
    <header class="ledger-masthead">
      <a class="ledger-wordmark" href="/whats-on">${dispatchWordmark()}</a>
      <nav class="ledger-nav" aria-label="Primary navigation">
        <a href="#calendar">Calendar</a>
        ${props.fullView ? '<a href="#weather">Weather &amp; almanac</a>' : ''}
        ${props.fullView && props.fieldNotes?.length ? '<a href="#field-notes">Field notes</a>' : ''}
      </nav>
      ${MARKET_LINK}
      <a class="edition-back" href="/whats-on"><span aria-hidden="true">←</span> Today’s edition</a>
    </header>

    <main>
      ${renderReadings(props, todayParts.iso)}
      <p id="expired-story" role="status" hidden>That story is no longer available. Here’s the latest edition.</p>
      ${renderNotebookFront(props, now)}

      <section class="calendar-section" id="calendar" aria-label="Town calendar">
        <div class="reader-only">
          <h1>Town calendar</h1>
        </div>
        <div class="calendar-heading">
          <h2 class="ledger-section-title">Town calendar</h2>
          <div class="calendar-modes" role="group" aria-label="Calendar view" hidden>
            <button type="button" data-mode="month"><svg viewBox="0 0 18 18" aria-hidden="true"><rect x="2" y="3.5" width="14" height="12.5" rx="1"/><path d="M2 7h14M6 1v5m6-5v5M5 10h2m1 0h2m1 0h2m-8 3h2m1 0h2"/></svg>Month</button>
            <button type="button" data-mode="list"><svg viewBox="0 0 18 18" aria-hidden="true"><path d="M1 4h2m2 0h12M1 9h2m2 0h12M1 14h2m2 0h12"/></svg>List</button>
          </div>
          <a class="ledger-ics-link" href="/api/calendar?format=ics" aria-label="Subscribe to the town calendar">Subscribe ↗</a>
        </div>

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
              <div class="time-tabs" role="group" aria-label="Timeframe">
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
              <label class="chronicle-only"><input type="checkbox" id="chronicle-only"> Cornwall Chronicle only</label>
            </div>
          </div>
        </details>

        <div class="calendar-layout">
          ${CALENDAR_CONTROLS}
          <div class="calendar-agenda">
            <div class="agenda-top">
              <h3 id="agenda-heading">Coming up</h3>
              <span id="whats-on-count" class="results-count" role="status">${upcoming} upcoming events</span>
              <button type="button" id="clear-day" hidden>All dates</button>
            </div>
            <section id="events-list" class="events-list">
              ${eventCardsHtml}
            </section>
            ${renderPostedEvents(undated)}

            <div id="whats-on-empty" class="empty-state ${upcoming === 0 ? 'visible' : ''}">
              <p>No matching listings.</p>
              <button type="button" id="reset-filters-btn" class="time-tab active">Show all upcoming events</button>
            </div>
          </div>
        </div>
      </section>
      <nav class="reader-navigation" aria-label="Explore Cornwall">
        ${MARKET_LINK}
        <a href="/whats-on">Today’s edition</a>
        <a href="#calendar">Town calendar</a>
        ${props.fullView ? '<a href="#weather">Weather &amp; almanac</a>' : ''}
      </nav>

      <footer class="footer-note">
        <nav aria-label="Dispatch links">
          ${MARKET_LINK}
          <a href="${PREVIEW_PATH}">E-ink display</a>
          <a href="/admin">Pressroom admin</a>
        </nav>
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
      </footer>
    </main>
  </div>

  <script>
    (function () {
      // QR destinations hide the front page. Defer its image request until
      // the reader actually returns to the edition, including via Back.
      const front = document.querySelector('.ledger-front');
      const frontTitle = document.title;
      // Hash navigation does not request a new edition. Refresh the weather
      // when returning to a long-open tab or crossing midnight in Cornwall.
      const opened = Date.now();
      const localDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' });
      const openedDay = localDay.format(opened);
      function refreshConditions() {
        if (document.hidden) return;
        const conditions = ['#weather', '#almanac', '#field-notes'].includes(location.hash);
        if ((conditions && Date.now() - opened >= 900000) || localDay.format(Date.now()) !== openedDay) location.reload();
      }
      setInterval(refreshConditions, 60000);
      document.addEventListener('visibilitychange', refreshConditions);
      window.addEventListener('pageshow', refreshConditions);
      window.addEventListener('hashchange', refreshConditions);
      const filters = document.querySelector('.calendar-filters');
      // Native summary activation keeps the controls immediate. Keyboard and
      // assistive clicks have no pointer click count.
      filters.querySelector('summary').addEventListener('click', event => {
        filters.classList.toggle('pointer-toggle', event.detail > 0);
      });
      function showDestination() {
        const target = document.getElementById(['#almanac', '#field-notes'].includes(location.hash) ? 'weather' : location.hash.slice(1));
        const focused = target?.matches('.reader, .calendar-section');
        const section = focused ? target : front;
        section.querySelectorAll('.dispatch-photo template').forEach(template => {
          const photo = template.content.querySelector('img');
          photo.addEventListener('error', () => { photo.closest('figure').hidden = true; }, { once: true });
          template.replaceWith(photo);
        });
        if (location.hash === '#field-notes') document.getElementById('field-notes')?.scrollIntoView();
        else if (focused) window.scrollTo(0, 0);
        const title = target && target.querySelector('h1');
        document.title = title ? title.textContent + ' | ${DISPATCH_NAME}' : frontTitle;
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

      ${CALENDAR_SCRIPT}
    })();
  </script>
</body>
</html>`;
}
