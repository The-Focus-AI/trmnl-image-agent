import 'dotenv/config';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { GET as handleAdminGet, POST as handleAdminPost } from '../api/admin.js';
import {
  DELETE as handleCalendarDelete,
  GET as handleCalendarGet,
  PATCH as handleCalendarPatch,
  POST as handleCalendarPost,
} from '../api/calendar.js';
import {
  GET as handleCalendarIngestGet,
  POST as handleCalendarIngestPost,
} from '../api/calendar-ingest.js';
import { GET as handleChronicle } from '../api/chronicle.js';
import { GET as handleCron } from '../api/cron.js';
import { GET as handleHealth } from '../api/health.js';
import { GET as handleIndex } from '../api/index.js';
import { GET as handleMarket } from '../api/market.js';
import { serveMarketAsset } from './market-assets.js';
import { renderCoveredBridgeEmblemSvg } from './render/svg.js';
import { markManagedEditor } from './managed-access.js';
import { GET as handleMockups } from '../api/mockups.js';
import {
  GET as handleNewsletterGet,
  POST as handleNewsletterPost,
} from '../api/newsletter.js';
import {
  DELETE as handleSourcesDelete,
  GET as handleSourcesGet,
  PATCH as handleSourcesPatch,
  POST as handleSourcesPost,
} from '../api/sources.js';
import { GET as handleState } from '../api/state.js';
import { GET as handleWhatsOn } from '../api/whats-on.js';

async function readRequestBody(req: import('node:http').IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

export async function serveDispatch(req: IncomingMessage, res: ServerResponse, fullUrl: URL, managedEditor = false) {
  const method = (req.method ?? 'GET').toUpperCase();
  const hasBody = method !== 'GET' && method !== 'HEAD';
  const bodyBuf = hasBody ? await readRequestBody(req) : undefined;

  const webReq = new Request(fullUrl.toString(), {
    method,
    headers: req.headers as HeadersInit,
    ...(bodyBuf && bodyBuf.length > 0 ? { body: new Uint8Array(bodyBuf) } : {}),
  });
  if (managedEditor) markManagedEditor(webReq);

  try {
    let webRes: Response;
    switch (fullUrl.pathname) {
      case '/':
      case '/api/market':
        webRes = await handleMarket(webReq);
        break;
      case '/dispatch':
      case '/dispatch/':
      case '/api':
      case '/api/index':
        webRes = await handleIndex(webReq);
        break;
      case '/admin':
      case '/api/admin':
        webRes =
          method === 'POST' ? await handleAdminPost(webReq) : await handleAdminGet(webReq);
        break;
      case '/whats-on':
      case '/api/whats-on':
        webRes = await handleWhatsOn(webReq);
        break;
      case '/mockups':
      case '/api/mockups':
        webRes = await handleMockups(webReq);
        break;
      case '/api/calendar':
        if (method === 'POST') webRes = await handleCalendarPost(webReq);
        else if (method === 'PATCH') webRes = await handleCalendarPatch(webReq);
        else if (method === 'DELETE') webRes = await handleCalendarDelete(webReq);
        else webRes = await handleCalendarGet(webReq);
        break;
      case '/api/calendar-ingest':
        webRes =
          method === 'POST'
            ? await handleCalendarIngestPost(webReq)
            : await handleCalendarIngestGet(webReq);
        break;
      case '/api/newsletter':
        webRes =
          method === 'POST'
            ? await handleNewsletterPost(webReq)
            : await handleNewsletterGet(webReq);
        break;
      case '/api/sources':
        if (method === 'POST') webRes = await handleSourcesPost(webReq);
        else if (method === 'PATCH') webRes = await handleSourcesPatch(webReq);
        else if (method === 'DELETE') webRes = await handleSourcesDelete(webReq);
        else webRes = await handleSourcesGet(webReq);
        break;
      case '/api/chronicle':
        webRes = await handleChronicle();
        break;
      case '/api/state':
        webRes = await handleState(webReq);
        break;
      case '/api/cron':
        webRes = await handleCron(webReq);
        break;
      case '/api/health':
        webRes = await handleHealth();
        break;
      case '/favicon.ico':
        // The managed HTTP relay wraps responses in a stream. A 204 cannot
        // have a streamed body, even an empty one. Serve the Dispatch emblem.
        res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=86400' });
        res.end(renderCoveredBridgeEmblemSvg());
        return;
      default: {
        if (!hasBody && await serveMarketAsset(fullUrl.pathname, res, fullUrl.search)) return;
        if (fullUrl.pathname.startsWith('/mockups/')) {
          const slug = fullUrl.pathname.slice('/mockups/'.length).replace(/\/+$/, '');
          const rewrittenUrl = new URL(fullUrl.toString());
          rewrittenUrl.pathname = '/api/mockups';
          if (slug) rewrittenUrl.searchParams.set('edition', slug);
          webRes = await handleMockups(new Request(rewrittenUrl.toString(), { method }));
        } else if (fullUrl.pathname.startsWith('/mockup-assets/')) {
          const fileName = fullUrl.pathname.slice('/mockup-assets/'.length);
          if (!/^[a-z0-9-]+\.png$/.test(fileName)) {
            webRes = new Response('Not Found', { status: 404 });
          } else {
            try {
              const assetPath = new URL('../public/mockup-assets/' + fileName, import.meta.url);
              const bytes = await readFile(assetPath);
              webRes = new Response(new Uint8Array(bytes), {
                status: 200,
                headers: {
                  'Content-Type': 'image/png',
                  'Cache-Control': 'public, max-age=3600',
                },
              });
            } catch {
              webRes = new Response('Not Found', { status: 404 });
            }
          }
        } else {
          webRes = new Response('Not Found', { status: 404 });
        }
        break;
      }
    }

    const headersObj: Record<string, string> = {};
    webRes.headers.forEach((v, k) => {
      headersObj[k] = v;
    });

    res.writeHead(webRes.status, headersObj);
    const buf = Buffer.from(await webRes.arrayBuffer());
    res.end(buf);
  } catch (err) {
    if (process.env.CORNWALL_PUBLICATION_FILE) {
      res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'private, no-store' });
      res.end('The latest Dispatch is temporarily unavailable. Please try again.');
      return;
    }
    if (process.env.CORNWALL_LOCAL_DIR) {
      res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('The local request failed. Check /newsroom for feed and edition status.');
      return;
    }
    console.error('[dev-server] Unhandled error:', err);
    if (err instanceof Error && err.name === 'ParallelRequiredError') {
      res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(`503 Service Unavailable\n${err.message}`);
      return;
    }
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(`Internal Server Error\n${err instanceof Error ? err.stack : String(err)}`);
  }
}
