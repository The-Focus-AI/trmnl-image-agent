import 'dotenv/config';
import { getLatestFullDataView } from '../src/history.js';
import {
  renderWhatsOnHtml,
  type WhatsOnEvent,
  type WhatsOnPageProps,
} from '../src/render/whats-on.js';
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

async function loadFullViewWithFallback(origin: string): Promise<FullDataView | null> {
  try {
    const latest = await getLatestFullDataView();
    if (latest) return latest;
  } catch {
    // Fall through to /api/state
  }

  try {
    const res = await fetch(`${origin}/api/state`, {
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const data = (await res.json()) as
        | FullDataView
        | { currentView?: FullDataView };
      if (data && 'edition' in data) return data;
      if (data && 'currentView' in data && data.currentView) return data.currentView;
    }
  } catch {
    // Ignore
  }

  return null;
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
    loadFullViewWithFallback(url.origin),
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
