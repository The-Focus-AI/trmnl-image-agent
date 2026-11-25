import 'dotenv/config';
import { renderEditionHtml } from '../src/render/archetypes.js';
import { buildStorefrontEdition } from '../src/synthesize.js';

const SLOT_SECONDS = 900;
const MIN_S_MAXAGE_SECONDS = 30;

/**
 * Returns seconds remaining until the next 15-minute UTC slot boundary,
 * clamped to [30, 900] so CDN caching stays aligned with TRMNL's 15m rotation.
 */
export function computeSlotAlignedSMaxAge(nowMs = Date.now()): number {
  const elapsedInSlot = Math.floor(nowMs / 1000) % SLOT_SECONDS;
  const remaining = SLOT_SECONDS - elapsedInSlot;
  return Math.max(MIN_S_MAXAGE_SECONDS, Math.min(SLOT_SECONDS, remaining));
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const archetypeOverride = url.searchParams.get('archetype');
  const daypartOverride = url.searchParams.get('daypart');
  const previewFrame =
    url.searchParams.get('frame') === '1' || url.searchParams.get('preview') === '1';
  const einkSim = url.searchParams.get('eink') !== '0';
  const forceRefresh = url.searchParams.get('refresh') === '1';

  const hasCustomQuery = Boolean(
    archetypeOverride || daypartOverride || previewFrame || forceRefresh,
  );

  const isCronWarmer = (request.headers.get('user-agent') ?? '').includes(
    'CornwallDispatch-CronWarmer',
  );

  const edition = await buildStorefrontEdition({
    archetypeOverride,
    daypartOverride,
    requestOrigin: url.origin,
    forceRefresh,
    trigger: isCronWarmer ? 'cron' : forceRefresh ? 'admin-refresh' : 'live-miss',
  });

  const html = renderEditionHtml(edition, { previewFrame, einkSim });

  return new Response(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': hasCustomQuery
        ? 'private, no-store'
        : `public, s-maxage=${computeSlotAlignedSMaxAge()}, stale-while-revalidate=86400`,
      'X-Dispatch-Date': edition.dateLabel,
      'X-Dispatch-Edition': edition.editionLabel,
      'X-Dispatch-Archetype': edition.archetype,
      'X-Dispatch-Spotlight': edition.seasonalSpotlight.windowId,
      'X-Dispatch-Provider': edition.routingMeta.decisionProvider,
      'X-Dispatch-Chronicle': edition.routingMeta.chronicleIssue ?? '',
    },
  });
}
