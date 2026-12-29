import { readFile } from 'node:fs/promises';
import type { ServerResponse } from 'node:http';
import { readMarket } from './market-content.js';
import { isMarketPage, marketSitemap, renderMarketPage } from './render/market.js';
import { MAILING_LIST_PATH } from './render/navigation.js';
import { escapeHtml } from './render/svg.js';

// Only these files are shared by the Market reader and the Habitat preview.
const assets = new Map([
  ['/market/logo.png', 'image/png'],
  ['/market/map-preview.jpg', 'image/jpeg'],
  ['/market/market.css', 'text/css; charset=utf-8'],
  ['/market/menus.css', 'text/css; charset=utf-8'],
  ['/market/contact.css', 'text/css; charset=utf-8'],
  ['/market/contact.js', 'text/javascript; charset=utf-8'],
  ['/market/shop.css', 'text/css; charset=utf-8'],
  ['/market/shop-bowl.webp', 'image/webp'],
  ['/market/catering.html', 'text/html; charset=utf-8'],
  ['/market/catering.css', 'text/css; charset=utf-8'],
  ['/market/catering.js', 'text/javascript; charset=utf-8'],
  ['/market/catering-stamp.png', 'image/png'],
  ['/market/catering-order-form.pdf', 'application/pdf'],
]);

function assetPath(path: string) {
  return path === '/catering' || path === '/catering/' ? '/market/catering.html' : path;
}

// Signup happens on Squarespace. Never forward visitor-supplied email addresses
// or redirect parameters to the form. Keep the existing store queries intact.
const storePath = /^\/(?:cart|store(?:\/p\/[\w-]+)?)\/?$/;
const isSignup = (path: string) => path === MAILING_LIST_PATH || path === MAILING_LIST_PATH + '/';

export function isMarketAsset(path: string): boolean {
  return isSignup(path) || storePath.test(path) || assets.has(assetPath(path)) || path === '/sitemap.xml' || isMarketPage(path);
}

export async function serveMarketAsset(path: string, res: ServerResponse, search = ''): Promise<boolean> {
  if (isSignup(path) || storePath.test(path)) {
    const destination = isSignup(path) ? MAILING_LIST_PATH : path.replace(/\/$/, '') + search;
    const location = 'https://cuboid-algae-fadn.squarespace.com' + destination;
    res.writeHead(307, { Location: location, 'Cache-Control': 'private, no-store' });
    res.end();
    return true;
  }
  if (path === '/sitemap.xml' || isMarketPage(path)) {
    const xml = path === '/sitemap.xml';
    const body = xml ? marketSitemap() : renderMarketPage(path, await readMarket());
    res.writeHead(200, { 'Content-Type': (xml ? 'application/xml' : 'text/html') + '; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(body);
    return true;
  }
  const file = assetPath(path);
  const type = assets.get(file);
  if (!type) return false;
  let bytes = await readFile(new URL('../public' + file, import.meta.url));
  if (file === '/market/catering.html') {
    const { cateringNotice } = await readMarket();
    if (cateringNotice) bytes = Buffer.from(bytes.toString().replace('<!-- pickup -->',
      () => `<p class="pickup-notice">${escapeHtml(cateringNotice)}</p>`));
  }
  const cache = type.startsWith('image/') ? 'public, max-age=300' : 'no-store';
  res.writeHead(200, { 'Content-Type': type, 'Cache-Control': cache });
  res.end(bytes);
  return true;
}
