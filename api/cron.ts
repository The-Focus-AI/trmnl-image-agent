import 'dotenv/config';
import { timingSafeEqual } from 'node:crypto';
import { habitatEnabled } from '../src/publication.js';
import { DISPLAY_PATH } from '../src/render/navigation.js';
import { buildStorefrontEdition } from '../src/synthesize.js';

function isAuthorizedCronRequest(request: Request, cronSecret: string): boolean {
  const expected = Buffer.from(`Bearer ${cronSecret}`, 'utf8');
  const actual = Buffer.from(request.headers.get('authorization') ?? '', 'utf8');
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}

export async function GET(request: Request): Promise<Response> {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (cronSecret && !isAuthorizedCronRequest(request, cronSecret)) {
    return Response.json(
      { ok: false, error: 'Unauthorized' },
      {
        status: 401,
        headers: { 'Cache-Control': 'no-store' },
      },
    );
  }

  const url = new URL(request.url);
  const startedAt = Date.now();
  const isRemote = !url.origin.includes('localhost') && !url.origin.includes('127.0.0.1');

  const habitat = habitatEnabled();
  if (isRemote || habitat) {
    // Only the standalone publisher needs a primed Chronicle. The Habitat
    // schedule owns all collection and generation once the cutover is live.
    const chronRes = habitat ? null : await fetch(`${url.origin}/api/chronicle`, {
      headers: { 'User-Agent': 'CornwallDispatch-CronWarmer/1.0' },
    }).catch(() => null);
    const chronJson =
      chronRes && chronRes.ok
        ? ((await chronRes.json().catch(() => null)) as { issueLabel?: string } | null)
        : null;

    // Warm the same URL the TRMNL devices request. A 200 homepage is not a poster.
    const displayRes = await fetch(`${url.origin}${DISPLAY_PATH}`, {
      headers: { 'User-Agent': 'CornwallDispatch-CronWarmer/1.0' },
    });
    await displayRes.text();
    const archetype = displayRes.headers.get('x-dispatch-archetype');
    const source = displayRes.headers.get('x-dispatch-source');
    const ok = displayRes.ok && Boolean(archetype) && (!habitat || source === 'habitat');

    return Response.json(
      {
        ok,
        elapsedMs: Date.now() - startedAt,
        chronicleCache: habitat ? 'SKIPPED' : chronRes?.headers.get('x-vercel-cache') ?? 'MISS',
        ...(habitat && { source, generatedAt: displayRes.headers.get('x-dispatch-generated') }),
        edgeCache: displayRes.headers.get('x-vercel-cache') ?? 'MISS',
        dateLabel: displayRes.headers.get('x-dispatch-date'),
        editionLabel: displayRes.headers.get('x-dispatch-edition'),
        archetype,
        seasonalSpotlight: displayRes.headers.get('x-dispatch-spotlight'),
        decisionProvider: displayRes.headers.get('x-dispatch-provider'),
        chronicleIssue:
          displayRes.headers.get('x-dispatch-chronicle') || chronJson?.issueLabel || null,
      },
      {
        status: ok ? 200 : 502,
        headers: { 'Cache-Control': 'no-store' },
      },
    );
  }

  const edition = await buildStorefrontEdition({
    requestOrigin: url.origin,
    forceRefresh: true,
    trigger: 'cron',
  });

  return Response.json(
    {
      ok: true,
      elapsedMs: Date.now() - startedAt,
      dateLabel: edition.dateLabel,
      editionLabel: edition.editionLabel,
      archetype: edition.archetype,
      seasonalSpotlight: edition.seasonalSpotlight.windowId,
      decisionProvider: edition.routingMeta.decisionProvider,
      chronicleIssue: edition.routingMeta.chronicleIssue,
    },
    {
      status: 200,
      headers: { 'Cache-Control': 'no-store' },
    },
  );
}
