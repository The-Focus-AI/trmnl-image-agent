import 'dotenv/config';
import { isAdminAuthorized, unauthorizedJsonResponse } from '../src/auth.js';
import {
  generateWeeklyNewsletterDraft,
  newsletterEditor,
  NewsletterInputError,
  newsletterWeek,
  updateWeeklyNewsletterDraft,
  type NewsletterEdits,
} from '../src/calendar/newsletter.js';

const NO_STORE = { 'Cache-Control': 'no-store' };

function invalid(error: string, status = 400): Response {
  return Response.json({ ok: false, error }, { status, headers: NO_STORE });
}

function requestedWeek(request: Request, bodyWeek?: string) {
  const params = new URL(request.url).searchParams;
  return newsletterWeek(bodyWeek ?? params.get('weekId') ?? params.get('week') ?? undefined);
}

export async function GET(request: Request): Promise<Response> {
  if (!isAdminAuthorized(request)) return unauthorizedJsonResponse();
  try {
    const editor = await newsletterEditor(requestedWeek(request));
    return Response.json({ ok: true, ...editor }, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof NewsletterInputError) return invalid(error.message);
    throw error;
  }
}

interface NewsletterRequest extends NewsletterEdits {
  action?: 'preview' | 'generate' | 'save' | 'update' | 'publish';
  weekId?: string;
}

function validInput(value: unknown): value is NewsletterRequest {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const body = value as NewsletterRequest;
  if (body.action !== undefined && !['preview', 'generate', 'save', 'update', 'publish'].includes(body.action)) return false;
  if (body.status !== undefined && !['draft', 'published'].includes(body.status)) return false;
  if (body.status === 'published' && body.action !== 'publish') return false;
  if ([body.weekId, body.subject, body.introNote].some(v => v !== undefined && typeof v !== 'string')) return false;
  return [body.includedEventIds, body.includedStoryIds, body.includedPhotoIds].every(ids =>
    ids === undefined || (Array.isArray(ids) && ids.every(id => typeof id === 'string' && id.trim())));
}

export async function POST(request: Request): Promise<Response> {
  if (!isAdminAuthorized(request)) return unauthorizedJsonResponse();
  let body: unknown;
  try {
    const text = await request.text();
    body = text.trim() ? JSON.parse(text) : {};
  } catch {
    return invalid('Invalid JSON body');
  }
  if (!validInput(body)) return invalid('Invalid newsletter edits.');

  try {
    const week = requestedWeek(request, body.weekId);
    const action = body.action === 'save' ? 'update' : body.action ?? 'update';
    const draft = action === 'generate'
      ? await generateWeeklyNewsletterDraft({ ...body, weekId: week.weekId, now: undefined })
      : await updateWeeklyNewsletterDraft(week.weekId, body, action);
    return Response.json({ ok: true, draft }, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof NewsletterInputError) return invalid(error.message);
    if (body.action === 'generate') {
      return invalid('Could not generate the newsletter. You can still edit it manually.', 503);
    }
    throw error;
  }
}
