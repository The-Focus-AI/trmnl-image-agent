import 'dotenv/config';
import { frontPhotoBytes } from '../src/front-photo.js';
import { weeklyPhotoBytes } from '../src/editorial-photos.js';
import { getLatestFullDataView, listHistory, MAX_HISTORY_ITEMS } from '../src/history.js';
import { habitatEnabled, publicationHeaders, publicationUnavailable, readPublication } from '../src/publication.js';
import {
  renderWhatsOnHtml,
  type WhatsOnEvent,
  type WhatsOnPageProps,
} from '../src/render/whats-on.js';
import { buildStorefrontFullView } from '../src/synthesize.js';
import type { FullDataView } from '../src/types.js';

async function loadApprovedCalendarEvents(origin: string): Promise<WhatsOnEvent[] | null> {
  // 1. Try dynamic import of src/calendar/store.ts if available in merged codebase
  try {
    const storePath = '../src/calendar/store.js';
    const storeMod = (await import(storePath)) as {
      listCalendarEvents?: (opts?: { status?: string }) => Promise<WhatsOnEvent[]>;
      listEvents?: (opts?: { status?: string }) => Promise<WhatsOnEvent[]>;
    };
    const fn = storeMod.listCalendarEvents ?? storeMod.listEvents;
    if (typeof fn === 'function') {
      const items = await fn({ status: 'approved' });
      if (Array.isArray(items)) {
        return items.filter((e) => !e.status || e.status === 'approved');
      }
    }
  } catch {
    // Store module not yet present or failed; fall back to /api/calendar
  }

  // 2. Fallback to GET /api/calendar?status=approved
  try {
    const res = await fetch(`${origin}/api/calendar?status=approved`, {
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const data = (await res.json()) as
        | WhatsOnEvent[]
        | { events?: WhatsOnEvent[] };
      if (Array.isArray(data)) return data;
      if (Array.isArray(data?.events)) return data.events;
    }
  } catch {
    // Ignore network fallback failure
  }

  return null;
}

async function loadFullViewLiveOrPersisted(origin: string): Promise<FullDataView> {
  const latest = await getLatestFullDataView('published');
  if (latest) return latest;
  return buildStorefrontFullView({ requestOrigin: origin, trigger: 'live-miss' });
}

function mapChronicleFallbackEvents(fullView: FullDataView | null): WhatsOnEvent[] {
  if (!fullView) return [];
  return (fullView.upcomingChronicleEvents ?? []).map((ev, idx) => ({
    id: `chronicle-${idx}-${ev.date}`,
    date: ev.date,
    time: ev.time,
    title: ev.title,
    location: ev.location,
    summary: ev.summary,
    category: 'community',
    source: 'chronicle',
    sourceLabel: fullView.edition.routingMeta.chronicleIssue || 'Cornwall Chronicle',
    status: 'approved',
    isMajor: ev.isMajor,
  }));
}

async function standaloneProps(origin: string): Promise<WhatsOnPageProps> {
  const [fullView, storeEvents] = await Promise.all([
    loadFullViewLiveOrPersisted(origin),
    loadApprovedCalendarEvents(origin),
  ]);
  return {
    events: storeEvents?.length ? storeEvents : mapChronicleFallbackEvents(fullView),
    fullView,
    generatedAt: new Date().toISOString(),
  };
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const habitat = habitatEnabled();
  const publication = habitat ? await readPublication().catch(() => null) : null;
  if (habitat && !publication) return publicationUnavailable();
  const photoId = url.searchParams.get('photo');
  if (photoId !== null) {
    const bytes = frontPhotoBytes(publication?.frontPhoto, photoId, publication?.storyPhotos)
      ?? await weeklyPhotoBytes(process.env.CORNWALL_PUBLICATION_FILE, photoId);
    return new Response(bytes ? new Uint8Array(bytes) : null, {
      status: bytes ? 200 : 404,
      headers: { 'Content-Type': 'image/webp', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store' },
    });
  }
  const props: WhatsOnPageProps = publication ? {
    events: publication.readerEvents ?? publication.events,
    fullView: publication.fullView,
    generatedAt: publication.fullView.edition.generatedAt,
  } : await standaloneProps(url.origin);

  if (url.searchParams.get('format') === 'json') {
    const response = publication
      ? { ...props, fullView: { ...publication.fullView, parallel: undefined } } : props;
    return Response.json(response, {
      headers: publication ? publicationHeaders(publication) : {
        'Cache-Control': 'public, max-age=0, s-maxage=60, must-revalidate',
      },
    });
  }

  // QR fragments never reach the server. Include every verified placement
  // from the same publication as the lead, without applying the legacy cap.
  const readings = publication ? publication.readings
    : (await listHistory(MAX_HISTORY_ITEMS)).flatMap(({ timestamp, stories }) =>
      stories?.length ? [{ generatedAt: timestamp, stories }] : []);
  return new Response(renderWhatsOnHtml({ ...props, readings, fieldNotes: publication?.fieldNotes, frontPhoto: publication?.frontPhoto,
    storyPhotos: publication?.storyPhotos }), {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'private, no-store',
      ...(publication && publicationHeaders(publication)),
    },
  });
}
