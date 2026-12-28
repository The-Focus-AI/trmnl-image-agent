import { getLatestFullDataView } from '../src/history.js';
import { readMarket } from '../src/market-content.js';
import { habitatEnabled, publicationHeaders, readPublication } from '../src/publication.js';
import { hasDisplayParams, marketHome } from '../src/render/market.js';
import { DISPLAY_PATH } from '../src/render/navigation.js';

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  if (hasDisplayParams(url.searchParams)) {
    return new Response(null, {
      status: 307,
      headers: { Location: DISPLAY_PATH + url.search, 'Cache-Control': 'no-store' },
    });
  }

  // Visitors should still see the store, map and contact details if the archive is offline.
  const habitat = habitatEnabled();
  const publication = habitat ? await readPublication().catch(() => null) : null;
  const published = habitat ? publication?.fullView : await getLatestFullDataView('published').catch(() => null);
  return new Response(marketHome(published?.edition, await readMarket()), {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': habitat ? 'private, no-store' : 'public, max-age=0, s-maxage=60',
      ...(publication && publicationHeaders(publication)),
    },
  });
}
