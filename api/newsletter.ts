import 'dotenv/config';
import { isAdminAuthorized, unauthorizedJsonResponse } from '../src/auth.js';
import {
  generateWeeklyNewsletterDraft,
  getWeekWindow,
  updateWeeklyNewsletterDraft,
} from '../src/calendar/newsletter.js';
import { getNewsletterDraft } from '../src/calendar/store.js';

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET(request: Request): Promise<Response> {
  if (!isAdminAuthorized(request)) {
    return unauthorizedJsonResponse();
  }

  const url = new URL(request.url);
  const weekId = url.searchParams.get('weekId')?.trim() || getWeekWindow().weekId;
  const draft = await getNewsletterDraft(weekId);

  return Response.json(
    { ok: true, weekId, draft },
    { status: 200, headers: NO_STORE },
  );
}

export async function POST(request: Request): Promise<Response> {
  if (!isAdminAuthorized(request)) {
    return unauthorizedJsonResponse();
  }

  const url = new URL(request.url);
  let body: {
    action?: 'generate' | 'update' | 'publish';
    weekId?: string;
    subject?: string;
    introNote?: string;
    status?: 'draft' | 'published';
    includedEventIds?: string[];
  } = {};

  try {
    const text = await request.text();
    if (text.trim()) {
      body = JSON.parse(text) as typeof body;
    }
  } catch {
    return Response.json(
      { ok: false, error: 'Invalid JSON body' },
      { status: 400, headers: NO_STORE },
    );
  }

  const weekId =
    body.weekId?.trim() || url.searchParams.get('weekId')?.trim() || getWeekWindow().weekId;

  if (body.action === 'update' || body.action === 'publish') {
    const updated = await updateWeeklyNewsletterDraft(weekId, {
      subject: body.subject,
      introNote: body.introNote,
      status: body.action === 'publish' ? 'published' : body.status,
      includedEventIds: body.includedEventIds,
    });
    if (!updated) {
      return Response.json(
        { ok: false, error: `No newsletter draft found for ${weekId}` },
        { status: 404, headers: NO_STORE },
      );
    }
    return Response.json({ ok: true, draft: updated }, { status: 200, headers: NO_STORE });
  }

  const draft = await generateWeeklyNewsletterDraft({
    weekId,
    subject: body.subject,
    introNote: body.introNote,
    status: body.status,
    includedEventIds: body.includedEventIds,
  });

  return Response.json({ ok: true, draft }, { status: 200, headers: NO_STORE });
}
