import 'dotenv/config';
import {
  handleAdminLogin,
  handleAdminLogout,
  isAdminAuthorized,
  unauthorizedJsonResponse,
} from '../src/auth.js';
import {
  deleteCalendarEvent,
  generateIcsFeed,
  getCalendarIngestMeta,
  listCalendarEvents,
  updateCalendarEvent,
  upsertCalendarEvent,
} from '../src/calendar/store.js';
import type {
  CalendarEventCategory,
  CalendarEventStatus,
  CreateCalendarEventInput,
  UpdateCalendarEventInput,
} from '../src/calendar/types.js';
import {
  habitatEnabled,
  publicationHeaders,
  publicationUnavailable,
  readPublication,
} from '../src/publication.js';

const NO_STORE = { 'Cache-Control': 'no-store' };
const PUBLIC_CACHE = {
  'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=3600',
};

const VALID_CATEGORIES = new Set<CalendarEventCategory>([
  'community',
  'library',
  'town',
  'school',
  'outdoors',
  'arts',
  'business',
]);

const VALID_STATUSES = new Set<CalendarEventStatus>([
  'pending',
  'approved',
  'hidden',
]);

function parseCategory(raw: string | null): CalendarEventCategory | undefined {
  if (!raw) return undefined;
  return VALID_CATEGORIES.has(raw as CalendarEventCategory)
    ? (raw as CalendarEventCategory)
    : undefined;
}

function parseStatus(raw: string | null): CalendarEventStatus | undefined {
  if (!raw) return undefined;
  return VALID_STATUSES.has(raw as CalendarEventStatus)
    ? (raw as CalendarEventStatus)
    : undefined;
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const wantAll = url.searchParams.get('all') === '1';
  const requestedStatus = url.searchParams.get('status');
  const category = parseCategory(url.searchParams.get('category'));
  const fromDate = url.searchParams.get('from')?.trim() || undefined;
  const toDate = url.searchParams.get('to')?.trim() || undefined;
  const format = url.searchParams.get('format')?.toLowerCase();

  if (wantAll || (requestedStatus && requestedStatus !== 'approved')) {
    if (!isAdminAuthorized(request)) {
      return unauthorizedJsonResponse();
    }
    const statusFilter =
      requestedStatus && requestedStatus !== 'all'
        ? parseStatus(requestedStatus)
        : undefined;
    const [events, meta] = await Promise.all([
      listCalendarEvents({
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(category ? { category } : {}),
        ...(fromDate ? { fromDate } : {}),
        ...(toDate ? { toDate } : {}),
      }),
      getCalendarIngestMeta(),
    ]);

    return Response.json(
      { ok: true, events, count: events.length, meta },
      { status: 200, headers: NO_STORE },
    );
  }

  // Public calendar subscriptions follow the same verified edition as the
  // reader. An empty calendar is authoritative, even during migration.
  const managed = habitatEnabled();
  const publication = managed ? await readPublication().catch(() => null) : null;
  if (managed && !publication) return publicationUnavailable();
  const headers = publication ? publicationHeaders(publication) : PUBLIC_CACHE;
  const events = publication
    ? (publication.readerEvents ?? publication.events).filter((event) =>
        event.status === 'approved' &&
        (!category || event.category === category) &&
        (!fromDate || event.date >= fromDate) &&
        (!toDate || event.date <= toDate))
    : await listCalendarEvents({ status: 'approved', category, fromDate, toDate });

  if (format === 'ics') {
    const ics = generateIcsFeed(events, undefined, publication?.publishedAt);
    return new Response(ics, {
      status: 200,
      headers: {
        ...headers,
        'Content-Type': 'text/calendar; charset=utf-8',
        'Content-Disposition': 'attachment; filename="cornwall-dispatch-calendar.ics"',
      },
    });
  }

  return Response.json(
    { ok: true, events, count: events.length },
    { status: 200, headers },
  );
}

export async function POST(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const action = url.searchParams.get('action');
  if (action === 'login') {
    return handleAdminLogin(request);
  }
  if (action === 'logout') {
    return handleAdminLogout();
  }

  if (!isAdminAuthorized(request)) {
    return unauthorizedJsonResponse();
  }

  let body: Partial<CreateCalendarEventInput>;
  try {
    body = (await request.json()) as Partial<CreateCalendarEventInput>;
  } catch {
    return Response.json(
      { ok: false, error: 'Invalid JSON body' },
      { status: 400, headers: NO_STORE },
    );
  }

  if (!body.date?.trim() || !body.title?.trim()) {
    return Response.json(
      { ok: false, error: 'Both date and title are required' },
      { status: 400, headers: NO_STORE },
    );
  }

  const event = await upsertCalendarEvent({
    id: body.id,
    date: body.date,
    endDate: body.endDate,
    time: body.time,
    title: body.title,
    location: body.location,
    summary: body.summary,
    url: body.url,
    category: body.category,
    source: body.source ?? 'manual',
    sourceLabel: body.sourceLabel ?? 'Manual Entry',
    status: body.status ?? 'approved',
    pinToTrmnl: body.pinToTrmnl,
    excludeFromTrmnl: body.excludeFromTrmnl,
    trmnlTitleOverride: body.trmnlTitleOverride,
    trmnlWhereTimeOverride: body.trmnlWhereTimeOverride,
    isMajor: body.isMajor,
    editedByHuman: body.editedByHuman ?? true,
  });

  return Response.json({ ok: true, event }, { status: 201, headers: NO_STORE });
}

export async function PATCH(request: Request): Promise<Response> {
  if (!isAdminAuthorized(request)) {
    return unauthorizedJsonResponse();
  }

  const url = new URL(request.url);
  let body: (UpdateCalendarEventInput & { id?: string }) | null = null;
  try {
    body = (await request.json()) as UpdateCalendarEventInput & { id?: string };
  } catch {
    return Response.json(
      { ok: false, error: 'Invalid JSON body' },
      { status: 400, headers: NO_STORE },
    );
  }

  const id = (url.searchParams.get('id') ?? body?.id ?? '').trim();
  if (!id) {
    return Response.json(
      { ok: false, error: 'Event id is required' },
      { status: 400, headers: NO_STORE },
    );
  }

  const { id: _ignored, ...patch } = body;
  const updated = await updateCalendarEvent(id, {
    ...patch,
    editedByHuman: patch.editedByHuman ?? true,
  });

  if (!updated) {
    return Response.json(
      { ok: false, error: 'Event not found' },
      { status: 404, headers: NO_STORE },
    );
  }

  return Response.json({ ok: true, event: updated }, { status: 200, headers: NO_STORE });
}

export async function DELETE(request: Request): Promise<Response> {
  if (!isAdminAuthorized(request)) {
    return unauthorizedJsonResponse();
  }

  const url = new URL(request.url);
  let bodyId = '';
  try {
    const text = await request.text();
    if (text.trim()) {
      const parsed = JSON.parse(text) as { id?: string };
      if (typeof parsed.id === 'string') bodyId = parsed.id;
    }
  } catch {
    // Ignore non-JSON delete body if id is in query string
  }

  const id = (url.searchParams.get('id') ?? bodyId).trim();
  if (!id) {
    return Response.json(
      { ok: false, error: 'Event id is required' },
      { status: 400, headers: NO_STORE },
    );
  }

  const deleted = await deleteCalendarEvent(id);
  if (!deleted) {
    return Response.json(
      { ok: false, error: 'Event not found' },
      { status: 404, headers: NO_STORE },
    );
  }

  return Response.json({ ok: true, id }, { status: 200, headers: NO_STORE });
}
