import 'dotenv/config';
import { getLatestFullDataView } from '../src/history.js';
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
  const latest = await getLatestFullDataView();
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

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const format = url.searchParams.get('format');

  const [fullView, storeEvents] = await Promise.all([
    loadFullViewLiveOrPersisted(url.origin),
    loadApprovedCalendarEvents(url.origin),
  ]);

  const events =
    storeEvents && storeEvents.length > 0
      ? storeEvents
      : mapChronicleFallbackEvents(fullView);

  const props: WhatsOnPageProps = {
    events,
    fullView,
    generatedAt: new Date().toISOString(),
  };

  if (format === 'json') {
    return Response.json(props, {
      status: 200,
      headers: {
        'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=3600',
      },
    });
  }

  const html = renderWhatsOnHtml(props);
  return new Response(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=3600',
    },
  });
}
