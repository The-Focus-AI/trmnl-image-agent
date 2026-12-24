import 'dotenv/config';
import { isAdminAuthorized, unauthorizedJsonResponse } from '../src/auth.js';
import { isFeedPolicy } from '../src/calendar/default-sources.js';
import {
  deleteFollowedFeed,
  listFollowedFeeds,
  updateFollowedFeed,
  upsertFollowedFeed,
} from '../src/calendar/store.js';
import type {
  CalendarEventCategory,
  CreateFollowedFeedInput,
  FollowedFeedType,
  UpdateFollowedFeedInput,
} from '../src/calendar/types.js';

const NO_STORE = { 'Cache-Control': 'no-store' };

const VALID_TYPES = new Set<FollowedFeedType>([
  'website',
  'instagram',
  'facebook',
  'chronicle',
]);

const VALID_CATEGORIES = new Set<CalendarEventCategory>([
  'community',
  'library',
  'town',
  'school',
  'outdoors',
  'arts',
  'business',
]);

function parseType(raw: unknown): FollowedFeedType | undefined {
  if (typeof raw === 'string' && VALID_TYPES.has(raw as FollowedFeedType)) {
    return raw as FollowedFeedType;
  }
  return undefined;
}

function parseCategory(raw: unknown): CalendarEventCategory | undefined {
  if (typeof raw === 'string' && VALID_CATEGORIES.has(raw as CalendarEventCategory)) {
    return raw as CalendarEventCategory;
  }
  return undefined;
}

export async function GET(request: Request): Promise<Response> {
  if (!isAdminAuthorized(request)) {
    return unauthorizedJsonResponse();
  }

  const url = new URL(request.url);
  const typeFilter = parseType(url.searchParams.get('type'));
  const enabledParam = url.searchParams.get('enabled');
  const enabledFilter =
    enabledParam === 'true' ? true : enabledParam === 'false' ? false : undefined;

  const allFeeds = await listFollowedFeeds();
  const feeds = allFeeds.filter((feed) => {
    if (typeFilter && feed.type !== typeFilter) return false;
    if (typeof enabledFilter === 'boolean' && feed.enabled !== enabledFilter) return false;
    return true;
  });

  const counts = {
    total: allFeeds.length,
    enabled: allFeeds.filter((f) => f.enabled).length,
    suppressed: allFeeds.filter((f) => !f.enabled).length,
    website: allFeeds.filter((f) => f.type === 'website').length,
    instagram: allFeeds.filter((f) => f.type === 'instagram').length,
    facebook: allFeeds.filter((f) => f.type === 'facebook').length,
    chronicle: allFeeds.filter((f) => f.type === 'chronicle').length,
  };

  return Response.json({ ok: true, feeds, counts }, { status: 200, headers: NO_STORE });
}

export async function POST(request: Request): Promise<Response> {
  if (!isAdminAuthorized(request)) {
    return unauthorizedJsonResponse();
  }

  let body: Partial<CreateFollowedFeedInput>;
  try {
    body = (await request.json()) as Partial<CreateFollowedFeedInput>;
  } catch {
    return Response.json(
      { ok: false, error: 'Invalid JSON body' },
      { status: 400, headers: NO_STORE },
    );
  }

  if (!body || (body.policy !== undefined && !isFeedPolicy(body.policy))) {
    return Response.json({ ok: false, error: 'Invalid feed policy' }, { status: 400, headers: NO_STORE });
  }
  const type = parseType(body.type);
  if (!body.name?.trim() || !type || !body.handleOrUrl?.trim()) {
    return Response.json(
      { ok: false, error: 'name, type, and handleOrUrl are required' },
      { status: 400, headers: NO_STORE },
    );
  }

  const feed = await upsertFollowedFeed({
    id: body.id,
    name: body.name,
    type,
    handleOrUrl: body.handleOrUrl,
    url: body.url,
    town: body.town,
    category: parseCategory(body.category),
    enabled: body.enabled,
    policy: body.policy,
    autoApprove: body.autoApprove,
    notes: body.notes,
  });

  return Response.json({ ok: true, feed }, { status: 201, headers: NO_STORE });
}

export async function PATCH(request: Request): Promise<Response> {
  if (!isAdminAuthorized(request)) {
    return unauthorizedJsonResponse();
  }

  const url = new URL(request.url);
  let body: (UpdateFollowedFeedInput & { id?: string }) | null = null;
  try {
    body = (await request.json()) as UpdateFollowedFeedInput & { id?: string };
  } catch {
    return Response.json(
      { ok: false, error: 'Invalid JSON body' },
      { status: 400, headers: NO_STORE },
    );
  }

  if (!body || (body.policy !== undefined && !isFeedPolicy(body.policy))) {
    return Response.json({ ok: false, error: 'Invalid feed policy' }, { status: 400, headers: NO_STORE });
  }
  const id = (url.searchParams.get('id') ?? body.id ?? '').trim();
  if (!id) {
    return Response.json(
      { ok: false, error: 'Feed id is required' },
      { status: 400, headers: NO_STORE },
    );
  }

  const { id: _ignored, ...patch } = body;
  const updated = await updateFollowedFeed(id, {
    ...patch,
    ...(patch.type ? { type: parseType(patch.type) } : {}),
    ...(patch.category ? { category: parseCategory(patch.category) } : {}),
  });

  if (!updated) {
    return Response.json(
      { ok: false, error: 'Feed not found' },
      { status: 404, headers: NO_STORE },
    );
  }

  return Response.json({ ok: true, feed: updated }, { status: 200, headers: NO_STORE });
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
    // Ignore non-JSON body when id is in query string
  }

  const id = (url.searchParams.get('id') ?? bodyId).trim();
  if (!id) {
    return Response.json(
      { ok: false, error: 'Feed id is required' },
      { status: 400, headers: NO_STORE },
    );
  }

  const deleted = await deleteFollowedFeed(id);
  if (!deleted) {
    return Response.json(
      { ok: false, error: 'Feed not found' },
      { status: 404, headers: NO_STORE },
    );
  }

  return Response.json({ ok: true, id }, { status: 200, headers: NO_STORE });
}
