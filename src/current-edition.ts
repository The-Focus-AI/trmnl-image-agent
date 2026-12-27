import { distinctListings, eventTime, eventTitle, isRoutineMeeting } from './calendar/listings.js';
import type { WhatsOnEvent } from './render/whats-on.js';
import { editionTitleForDaypart, getCornwallClock, type LocalClock } from './seasonal.js';
import { buildAlmanacData } from './sources/almanac.js';
import { isWeatherCurrent } from './sources/weather.js';
import { storyAnchor, storySource } from './stories.js';
import type { Edition, PublishedStory, UpcomingEventItem } from './types.js';

type Listing = WhatsOnEvent & {
  excludeFromTrmnl?: boolean;
  trmnlTitleOverride?: string;
  trmnlWhereTimeOverride?: string;
};
type Reading = { generatedAt: string; stories: PublishedStory[] };

function isDay(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value))
    && new Date(value).toISOString().startsWith(value);
}

// A Chronicle issue or a recurring series can describe several events.
// Only a unique, direct link can give a story a reliable end date.
export function expiredEventDay(url: string | undefined, events: WhatsOnEvent[], today: string): string | undefined {
  if (!url || !storySource('', url) || /\.pdf(?:$|[?#])/i.test(url)) return;
  const matches = events.filter(event => event.url === url && event.status === 'approved');
  if (matches.length !== 1 || matches[0].source === 'chronicle') return;
  const { date, endDate } = matches[0];
  const end = endDate || date;
  if (isDay(date) && isDay(end) && date <= end && end < today) return end;
}

// Only adjust the visible order. Empty order opens the calendar, while an
// undefined order retains the original lead, briefs and their QR anchors.
export function currentDisplayOrder(
  readings: Reading[], capturedAt: string, order: string[] | undefined, events: WhatsOnEvent[],
  now = new Date(), promoted?: ReadonlySet<string>,
): string[] | undefined {
  const today = getCornwallClock(now).dateIso;
  const stale = now.getTime() - Date.parse(capturedAt) > 48 * 60 * 60_000;
  const printed = readings.find(reading => reading.generatedAt === capturedAt)?.stories ?? [];
  const anchors = order ?? printed.map((_, slot) => storyAnchor(capturedAt, slot));
  const expired = new Set<string>();
  for (const { generatedAt, stories } of readings) {
    if (!order && generatedAt !== capturedAt) continue;
    stories.forEach((story, slot) => {
      const anchor = storyAnchor(generatedAt, slot);
      if (!anchors.includes(anchor)) return;
      // Only a deliberate promotion can place an older edition in this one.
      if ((stale && generatedAt === capturedAt && !promoted?.has(anchor)) ||
          expiredEventDay(story.source?.url, events, today)) expired.add(anchor);
    });
  }
  return expired.size || stale ? anchors.filter(anchor => !expired.has(anchor)) : order;
}

const dayLabel = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric',
});

function signListings(events: Listing[], clock: LocalClock): UpcomingEventItem[] {
  const upcoming = events.filter(event => {
    if (event.status !== 'approved' || event.excludeFromTrmnl || !isDay(event.date) || event.date < clock.dateIso) return false;
    if (!event.editedByHuman && isRoutineMeeting(event.title)) return false;
    if (/\b(cancelled|canceled|postponed)\b/i.test(event.title)) return false;
    if (event.source === 'chronicle' && event.time === 'TBA' && event.location === 'Cornwall, CT') return false;
    const time = eventTime(event.time);
    return event.date > clock.dateIso || time === undefined || time >= clock.hour * 60 + clock.minute;
  });
  return distinctListings(upcoming).sort((a, b) =>
    Number(!!b.pinToTrmnl) - Number(!!a.pinToTrmnl) || a.date.localeCompare(b.date)
      || (eventTime(a.time) ?? 1440) - (eventTime(b.time) ?? 1440)
  ).slice(0, 4).map(event => ({
    title: event.trmnlTitleOverride || eventTitle(event),
    whenLabel: event.date === clock.dateIso ? 'TODAY' : dayLabel.format(new Date(event.date)).replace(',', '').toUpperCase(),
    whereAndTime: event.trmnlWhereTimeOverride || [event.location, event.time].filter(Boolean).join(' · '),
  }));
}

// Project the last verified edition onto the sign without advancing its
// publication timestamp or relabeling the original reader stories.
export function currentSign(edition: Edition, events: Listing[], now = new Date()): Edition {
  const clock = getCornwallClock(now);
  if (edition.almanac.dateIso >= clock.dateIso) return edition;
  const almanac = buildAlmanacData(now);
  const upcomingEvents = signListings(events, clock);
  if (!upcomingEvents.length) upcomingEvents.push({
    whenLabel: 'CALENDAR', title: 'What’s on in Cornwall', whereAndTime: 'Scan for the town calendar and new listings.',
  });
  const first = upcomingEvents[0];
  const leadStory = edition.storyAnchors?.length === 0
    ? { kicker: 'Town calendar', headline: first.title, deck: [first.whenLabel, first.whereAndTime].filter(Boolean).join(' · '), body: '' }
    : edition.leadStory;
  return {
    ...edition, almanac, daypart: almanac.daypart, dateLabel: `${almanac.weekdayShort}, ${almanac.monthDayLabel}`,
    editionLabel: editionTitleForDaypart(almanac.daypart, clock),
    alertBanner: isWeatherCurrent(edition.weather, now) ? edition.weather.alerts[0]?.headline || null : null,
    leadStory, upcomingEvents,
    almanacFeature: { title: first.title, whenLabel: first.whenLabel, note: first.whereAndTime },
    seasonalSpotlight: {
      ...edition.seasonalSpotlight, kicker: 'Daylight', metric: almanac.daylightDeltaLabel,
      headline: `${almanac.dayLengthLabel} of daylight`, body: `Sunrise ${almanac.sunrise} · Sunset ${almanac.sunset}`,
    },
  };
}
