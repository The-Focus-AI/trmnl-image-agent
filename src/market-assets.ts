import { readFile } from 'node:fs/promises';
import type { ServerResponse } from 'node:http';

// The two local servers mirror Vercel's static public/market directory.
const assets = new Map([
  ['/market/logo.png', 'image/png'],
  ['/market/map-preview.jpg', 'image/jpeg'],
  ['/market/market.css', 'text/css; charset=utf-8'],
]);

export async function serveMarketAsset(path: string, res: ServerResponse): Promise<boolean> {
  const type = assets.get(path);
  if (!type) return false;
  const bytes = await readFile(new URL('../public' + path, import.meta.url));
  const cache = type.startsWith('image/') ? 'public, max-age=300' : 'no-store';
  res.writeHead(200, { 'Content-Type': type, 'Cache-Control': cache });
  res.end(bytes);
  return true;
}
