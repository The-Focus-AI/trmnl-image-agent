import 'dotenv/config';
import { currentDisplay } from '../src/display.js';
import { readMarket } from '../src/market-content.js';
import { renderEditionHtml } from '../src/render/archetypes.js';

export async function GET(request: Request): Promise<Response> {
  const { searchParams } = new URL(request.url);
  const previewFrame = searchParams.get('frame') === '1' || searchParams.get('preview') === '1';
  const einkSim = searchParams.get('eink') !== '0';
  // A Market edit takes effect on the next screenshot without a new edition.
  // A broken menu file must never take down the town and weather posters.
  const [display, market] = await Promise.all([
    currentDisplay(request),
    readMarket().catch(() => {
      console.warn('[display] Unable to read the Market notice.');
      return undefined;
    }),
  ]);
  if (display instanceof Response) return display;
  const { edition, headers } = display;
  const html = renderEditionHtml(edition, { previewFrame, einkSim, market, slotStart: headers['X-Dispatch-Slot'] });

  return new Response(html, {
    status: 200,
    headers: {
      ...headers,
      'Content-Type': 'text/html; charset=utf-8',
      'X-Dispatch-Date': edition.dateLabel,
      'X-Dispatch-Edition': edition.editionLabel,
      'X-Dispatch-Spotlight': edition.seasonalSpotlight.windowId,
      'X-Dispatch-Provider': edition.routingMeta.decisionProvider,
      'X-Dispatch-Chronicle': edition.routingMeta.chronicleIssue ?? '',
    },
  });
}
