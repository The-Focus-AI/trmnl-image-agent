import { createServer as httpServer } from 'node:http';
import { devNull } from 'node:os';
import { isAbsolute } from 'node:path';

// This service gets its configuration from the service manager. The shared
// development handlers import dotenv, but the reader needs no workspace secrets.
if (import.meta.main) process.env.DOTENV_CONFIG_PATH = devNull;
const { serveDispatch } = await import('../src/http.ts');
const { habitatEnabled } = await import('../src/publication.ts');

const publicOrigin = 'https://cornwallmarket.com';
const squarespace = 'https://cuboid-algae-fadn.squarespace.com';
const marketPages = new Set(['/pastries-1', '/lunch', '/contact', '/cornwall-music-bowl', '/store', '/cart']);
const privatePages = new Map([
  ['/ask-cornwall', '/ask-cornwall'], ['/ask-cornwall/', '/ask-cornwall'],
  ['/shell', '/shell/'], ['/shell/', '/shell/'], ['/api/shell', '/shell/'],
  ['/admin', '/admin'], ['/api/admin', '/admin'],
  ['/newsroom', '/newsroom'], ['/newsroom/instagram', '/newsroom/instagram'],
]);
const publicPages = new Set([
  '/', '/dispatch', '/dispatch/', '/whats-on', '/mockups', '/favicon.ico',
  '/api', '/api/index', '/api/market', '/api/whats-on', '/api/state', '/api/calendar', '/api/mockups',
  '/market/logo.png', '/market/map-preview.jpg', '/market/market.css',
]);

function respond(res, status, headers = {}) {
  res.writeHead(status, { 'Cache-Control': 'private, no-store', ...headers });
  res.end();
}

function route(req, res, habitatOrigin) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return respond(res, 405, { Allow: 'GET, HEAD' });
  }
  // Accept only origin-form requests, without allowing normalization to
  // turn an arbitrary request path or Host header into a redirect.
  const url = URL.parse(req.url, publicOrigin);
  if (!url || url.origin !== publicOrigin || url.pathname !== req.url.split('?', 1)[0]) return respond(res, 400);
  const { pathname, search, searchParams } = url;
  const editor = privatePages.get(pathname);
  if (editor) return respond(res, 307, { Location: habitatOrigin + editor, 'Referrer-Policy': 'no-referrer' });

  if (pathname === '/cornwall') return respond(res, 307, { Location: '/' + search });
  if (pathname === '/menus-1' || marketPages.has(pathname) || /^\/store\/p\/[\w-]+$/.test(pathname)) {
    return respond(res, 307, { Location: squarespace + (pathname === '/menus-1' ? '/pastries-1' : pathname) + search });
  }

  if (!publicPages.has(pathname) && !/^\/mockups\/[a-z0-9-]+\/?$/.test(pathname) &&
      !/^\/mockup-assets\/[a-z0-9-]+\.png$/.test(pathname)) return respond(res, 404);
  if (pathname === '/api/calendar' && (searchParams.has('all') ||
      searchParams.getAll('status').some(status => status !== 'approved'))) return respond(res, 403);

  // No cookies, Gaia role headers or bearer tokens pass into shared handlers.
  return serveDispatch({ method: req.method, headers: {} }, res, url);
}

export function createServer() {
  const file = process.env.CORNWALL_PUBLICATION_FILE;
  if (!file || !isAbsolute(file) || process.env.CORNWALL_LOCAL_DIR || !habitatEnabled()) {
    throw new Error('An absolute CORNWALL_PUBLICATION_FILE is required in a separate reader process.');
  }
  const origin = URL.parse(process.env.CORNWALL_HABITAT_ORIGIN ?? '');
  if (!origin || origin.protocol !== 'https:' || origin.href !== origin.origin + '/' ||
      ['cornwallmarket.com', 'www.cornwallmarket.com'].includes(origin.hostname)) {
    throw new Error('Set CORNWALL_HABITAT_ORIGIN to the HTTPS origin of the private Habitat.');
  }
  return httpServer(async (req, res) => {
    try {
      await route(req, res, origin.origin);
    } catch {
      if (res.headersSent) res.destroy();
      else respond(res, 503);
    }
  });
}

if (import.meta.main) {
  const port = Number(process.env.PORT ?? 7464);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new RangeError('Invalid PORT');
  const server = createServer();
  server.listen(port, '127.0.0.1', () => console.log('Cornwall public reader listening on 127.0.0.1:' + port));
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close());
}
