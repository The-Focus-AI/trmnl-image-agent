import { waitUntil } from '@vercel/functions';
import { getDisplaySource, getStorageStatus, type DisplaySource } from './history.js';
import { habitatEnabled, publicationHeaders, publicationUnavailable, readPublication } from './publication.js';
import { computeDaypart, editionTitleForDaypart, getCornwallClock, selectRotatingArchetype } from './seasonal.js';
import { buildStorefrontFullView } from './synthesize.js';
import type { ArchetypeId } from './types.js';

const SLOT_MS = 15 * 60_000;
const endOfSlot = (time: number) => time - time % SLOT_MS + SLOT_MS;

export function computeSlotAlignedSMaxAge(nowMs = Date.now()): number {
  return Math.floor((endOfSlot(nowMs) - nowMs) / 1000);
}

const refreshing = new Map<number, Promise<void>>();

function prepareNextEdition(source: DisplaySource, until: number, requestOrigin: string) {
  let job = refreshing.get(until);
  if (!job) {
    const { capturedAt, edition, leadArchetype, readerStories } = source;
    job = buildStorefrontFullView({
      requestOrigin, forceRefresh: true, trigger: 'live-miss',
      activeDisplay: { capturedAt, edition, leadArchetype, readerStories, until },
    }).then(() => {}).catch(() => {
      console.warn('[display] Background refresh failed. Will retry on the next slot.');
    }).finally(() => refreshing.delete(until));
    refreshing.set(until, job);
  }
  waitUntil(job);
}

async function loadSource(request: Request, url: URL): Promise<DisplaySource> {
  const daypartOverride = url.searchParams.get('daypart');
  const forceRefresh = url.searchParams.get('refresh') === '1';
  const requestOrigin = url.origin;
  const shared = getStorageStatus().persistentInCloud;
  if (shared && !forceRefresh) {
    const published = await getDisplaySource();
    const now = Date.now();
    const clock = getCornwallClock(new Date(now));
    const until = endOfSlot(now);
    const slotStart = until - SLOT_MS;
    const captured = Date.parse(published?.capturedAt ?? '');
    if (published && published.edition.almanac?.dateIso === clock.dateIso &&
        published.edition.daypart === computeDaypart(clock) &&
        captured <= now && captured > slotStart - 2 * SLOT_MS) {
      // Data can span two posters. Rebuild off the screenshot's critical path.
      // A prepared edition already has an active display pinned to this slot.
      const next = getCornwallClock(new Date(until));
      const newPeriod = clock.dateIso !== next.dateIso || computeDaypart(clock) !== computeDaypart(next);
      if ((newPeriod || captured <= slotStart - SLOT_MS) && !('until' in published) && !url.search) {
        prepareNextEdition(published, until, requestOrigin);
      }
      return published;
    }
  }
  const warmer = request.headers.get('user-agent')?.includes('CornwallDispatch-CronWarmer');
  return buildStorefrontFullView({
    daypartOverride: shared ? null : daypartOverride, requestOrigin, forceRefresh,
    trigger: warmer ? 'cron' : forceRefresh ? 'admin-refresh' : 'live-miss',
  });
}

export async function currentDisplay(request: Request) {
  const url = new URL(request.url);
  // In Habitat mode even a preview or ?refresh=1 can only read a verified
  // edition. A Vercel refresh could otherwise print an unarchived QR code.
  const habitat = habitatEnabled();
  const publication = habitat ? await readPublication().catch(() => null) : null;
  if (habitat && !publication) return publicationUnavailable();
  const source = publication ? publication.fullView : await loadSource(request, url);
  // Choose the poster *after* any slow reads or synthesis. A request can cross
  // a quarter hour, and the stored edition's archetype was for its own slot.
  const now = Date.now();
  const clock = getCornwallClock(new Date(now));
  const part = url.searchParams.get('daypart');
  const daypart = part ? computeDaypart(clock, part) : source.edition.daypart;
  const preview = part ? { daypart, editionLabel: editionTitleForDaypart(daypart, clock) } : {};
  const override = url.searchParams.get('archetype');
  const archetype = override && ['dispatch', 'broadsheet', 'handbill', 'almanac', 'poster'].includes(override)
    ? override as ArchetypeId
    : selectRotatingArchetype(clock, source.leadArchetype, Boolean(source.edition.alertBanner));
  const ttl = computeSlotAlignedSMaxAge(now);
  const headers = publication ? publicationHeaders(publication) : {
    'Cache-Control': url.search || !ttl
      ? 'private, no-store'
      : `public, max-age=0, s-maxage=${ttl}, must-revalidate`,
    'X-Dispatch-Generated': source.capturedAt,
  };
  return {
    edition: { ...source.edition, ...preview, archetype },
    headers: {
      ...headers,
      'X-Dispatch-Slot': new Date(endOfSlot(now) - SLOT_MS).toISOString(),
      'X-Dispatch-Archetype': archetype,
    },
  };
}
