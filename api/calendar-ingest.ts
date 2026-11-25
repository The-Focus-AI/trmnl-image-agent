import 'dotenv/config';
import { isCronOrAdminAuthorized, unauthorizedJsonResponse } from '../src/auth.js';
import { ingestWeeklyCalendar } from '../src/calendar/ingest.js';

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET(request: Request): Promise<Response> {
  return POST(request);
}

export async function POST(request: Request): Promise<Response> {
  if (!isCronOrAdminAuthorized(request)) {
    return unauthorizedJsonResponse();
  }

  const url = new URL(request.url);
  let forceRefresh = url.searchParams.get('force') === '1';
  let trigger: 'manual' | 'cron' | 'auto' = 'manual';

  try {
    const text = await request.text();
    if (text.trim()) {
      const body = JSON.parse(text) as {
        forceRefresh?: boolean;
        trigger?: 'manual' | 'cron' | 'auto';
      };
      if (typeof body.forceRefresh === 'boolean') forceRefresh = body.forceRefresh;
      if (body.trigger === 'cron' || body.trigger === 'auto' || body.trigger === 'manual') {
        trigger = body.trigger;
      }
    }
  } catch {
    // Ignore empty or non-JSON body
  }

  const result = await ingestWeeklyCalendar({
    requestOrigin: url.origin,
    forceRefresh,
    trigger,
  });

  return Response.json(
    {
      ok: true,
      meta: result.meta,
      count: result.events.length,
    },
    { status: 200, headers: NO_STORE },
  );
}
