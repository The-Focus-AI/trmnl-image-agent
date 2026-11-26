import 'dotenv/config';
import { loadTownPublicationData } from '../src/mockups/data.js';
import {
  ALL_MOCKUPS,
  getMockupBySlug,
  renderGalleryHtml,
} from '../src/mockups/index.js';
import { renderEditionDocument } from '../src/mockups/shell.js';
import type { MockupMode } from '../src/mockups/types.js';

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const editionSlug = url.searchParams.get('edition')?.trim() ?? '';
  const format = url.searchParams.get('format')?.trim() ?? '';
  const mode: MockupMode = url.searchParams.get('mode') === 'email' ? 'email' : 'web';
  const raw = url.searchParams.get('raw') === '1';
  const showChrome = !raw && url.searchParams.get('chrome') !== '0';

  const data = await loadTownPublicationData();

  if (format === 'json') {
    return Response.json(
      {
        editions: ALL_MOCKUPS.map((def) => ({
          slug: def.slug,
          name: def.name,
          formatLabel: def.formatLabel,
          category: def.category,
          audienceNote: def.audienceNote,
          palette: def.palette,
          fontPairing: def.fontPairing,
          previewImage: def.previewImage ?? null,
        })),
        data,
      },
      {
        status: 200,
        headers: {
          'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=3600',
        },
      },
    );
  }

  if (!editionSlug) {
    const html = renderGalleryHtml(data);
    return new Response(html, {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=3600',
      },
    });
  }

  const def = getMockupBySlug(editionSlug);
  if (!def) {
    return new Response(`Unknown mockup edition: ${editionSlug}`, {
      status: 404,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
      },
    });
  }

  const html = renderEditionDocument(def, data, ALL_MOCKUPS, {
    mode,
    showChrome,
  });

  return new Response(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=3600',
    },
  });
}
