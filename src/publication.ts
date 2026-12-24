import { createPublicKey, verify } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { readFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { get, head, put } from '@vercel/blob';
import type { CalendarEventRecord } from './calendar/types.js';
import type { ReaderView, WhatsOnPageProps } from './render/whats-on.js';
import { sourceLink } from './stories.js';
import { applyDisplayOrder } from './editorial-order.js';
import { instagramPostCode, MAX_STORY_PHOTOS, validFrontPhoto, type FrontPhoto } from './front-photo.js';

export interface Publication {
  displayOrder?: string[];
  frontPhoto?: FrontPhoto;
  storyPhotos?: FrontPhoto[];
  publishedAt: string;
  fullView: ReaderView;
  events: CalendarEventRecord[];
  readings: NonNullable<WhatsOnPageProps['readings']>;
}

// The legacy Vercel history can still be read during migration. Never overwrite it.
const path = 'cornwall-dispatch/habitat-publication-v1.json';

export function habitatEnabled() {
  return Boolean(process.env.CORNWALL_PUBLICATION_FILE) ||
    (!process.env.CORNWALL_LOCAL_DIR && Boolean(process.env.CORNWALL_PUBLISHER_KEY));
}

export function publicationHeaders(pub: Publication): Record<string, string> {
  return {
    'X-Dispatch-Source': 'habitat',
    'X-Dispatch-Generated': pub.fullView.edition.generatedAt,
    'X-Dispatch-Published': pub.publishedAt,
    'Cache-Control': 'private, no-store',
  };
}

export function publicationUnavailable() {
  return new Response('The latest Dispatch is temporarily unavailable. Please try again.', {
    status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '15' },
  });
}

async function latest() {
  const blob = await get(path, { access: 'private', useCache: false, abortSignal: AbortSignal.timeout(3500),
    headers: { 'Accept-Encoding': 'identity' } });
  if (!blob) return null;
  if (blob.statusCode !== 200 || !blob.blob.etag) throw new Error('Unreadable edition');
  const value: Publication = await new Response(blob.stream).json();
  return { value, etag: blob.blob.etag };
}

export async function readPublication(): Promise<Publication> {
  const file = process.env.CORNWALL_PUBLICATION_FILE;
  if (file) {
    const pub: Publication = JSON.parse(await readFile(file, 'utf8'));
    // A verified edition stays readable during worker maintenance.
    checkPublication(pub, false);
    return { ...pub, fullView: applyDisplayOrder(pub.fullView, pub.readings, pub.displayOrder) };
  }
  const stored = await latest();
  if (!stored) throw new Error('Waiting for a verified edition');
  const pub = stored.value;
  return { ...pub, fullView: applyDisplayOrder(pub.fullView, pub.readings, pub.displayOrder) };
}

const iso = (s: string) => typeof s === 'string' && Number.isFinite(Date.parse(s)) && new Date(s).toISOString() === s;

export function checkPublication(pub: Publication, requireFresh = true) {
  const { edition, capturedAt, parallel } = pub.fullView;
  if (pub.frontPhoto !== undefined && !validFrontPhoto(pub.frontPhoto)) throw new Error('Invalid front photo');
  if (!iso(pub.publishedAt) || (requireFresh && Math.abs(Date.now() - Date.parse(pub.publishedAt)) > 300_000) ||
      !iso(capturedAt) || capturedAt !== edition.generatedAt || capturedAt > pub.publishedAt ||
      typeof parallel.decisions.hasSchoolDisruption !== 'boolean' ||
      !Array.isArray(pub.events) || pub.events.some(e => e.status !== 'approved' ||
        (e.url && !sourceLink('', e.url)))) throw new Error('Invalid edition');
  const editions = new Map<string, Publication['readings'][number]['stories']>();
  for (const { generatedAt, stories } of pub.readings) {
    if (!iso(generatedAt) || editions.has(generatedAt) || !Array.isArray(stories) || !stories.length ||
        stories.some(s => !s.headline || typeof s.deck !== 'string' || !Array.isArray(s.paragraphs) ||
          !sourceLink(s.source?.label ?? '', s.source?.url))) throw new Error('Invalid archive');
    editions.set(generatedAt, stories);
  }
  if (pub.storyPhotos !== undefined) {
    if (!pub.frontPhoto || !Array.isArray(pub.storyPhotos) || pub.storyPhotos.length > MAX_STORY_PHOTOS)
      throw new Error('Invalid story photos');
    const codes = new Set(pub.readings.flatMap(r => r.stories.map(s => instagramPostCode(s.source?.url))));
    const ids = new Set([pub.frontPhoto.id]);
    codes.delete(instagramPostCode(pub.frontPhoto.url));
    for (const photo of pub.storyPhotos) {
      if (!validFrontPhoto(photo) || ids.has(photo.id) || !codes.delete(instagramPostCode(photo.url)))
        throw new Error('Invalid or uncited story photo');
      ids.add(photo.id);
    }
  }
  const current = editions.get(capturedAt);
  const printed = [edition.leadStory, ...edition.dispatches];
  if (!current || printed.length !== current.length ||
      printed.some((item, index) => item.headline !== current[index].headline)) throw new Error('Missing QR target');
  if (edition.storyAnchors !== undefined) throw new Error('Unexpected display override');
  applyDisplayOrder(pub.fullView, pub.readings, pub.displayOrder);
  return editions;
}

export function preservesArchive(old: Publication, pub: Publication, editions: ReturnType<typeof checkPublication>) {
  return old.publishedAt < pub.publishedAt && old.fullView.capturedAt <= pub.fullView.capturedAt &&
    old.readings.every(r => isDeepStrictEqual(r.stories, editions.get(r.generatedAt)));
}

export async function receivePublication(req: Request): Promise<Response> {
  const reply = (status: number) => Response.json({ ok: status === 200 }, {
    status, headers: { 'Cache-Control': 'no-store' },
  });
  const key = process.env.CORNWALL_PUBLISHER_KEY;
  if (process.env.CORNWALL_PUBLICATION_FILE || !habitatEnabled() || !key) return reply(404);
  const signature = req.headers.get('x-dispatch-signature');
  if (!signature || !/^[A-Za-z0-9_-]{86}$/.test(signature)) return reply(401);
  const bytes = Buffer.from(await req.arrayBuffer());
  if (bytes.length > 4_000_000) return reply(413);
  const signer = createPublicKey({ key: Buffer.from(key, 'base64url'), format: 'der', type: 'spki' });
  if (signer.asymmetricKeyType !== 'ed25519' ||
      !verify(null, bytes, signer, Buffer.from(signature, 'base64url'))) return reply(401);

  let pub: Publication;
  let editions: ReturnType<typeof checkPublication>;
  try {
    pub = JSON.parse(gunzipSync(bytes, { maxOutputLength: 32 * 1024 * 1024 }).toString('utf8'));
    editions = checkPublication(pub);
  } catch {
    return reply(422);
  }

  // A signed retry cannot rewind the display, remove a QR code or silently
  // change an old story. Conditional writes cover concurrent deployments.
  const previous = await latest();
  if (previous) {
    const old = previous.value;
    if (!preservesArchive(old, pub, editions)) return reply(409);
    // Conditional writes require the storage ETag. A download can have a
    // weak tag for a compressed representation. Verify the original version
    // is still current before using its storage tag as a write precondition.
    const metadata = await head(path);
    if (!metadata.etag) return reply(503);
    if (previous.etag !== metadata.etag) {
      const confirmed = await latest();
      if (!confirmed || !isDeepStrictEqual(confirmed.value, previous.value)) return reply(409);
    }
    previous.etag = metadata.etag;
  }
  await put(path, JSON.stringify(pub), {
    access: 'private', addRandomSuffix: false, contentType: 'application/json',
    ...(previous ? { ifMatch: previous.etag, allowOverwrite: true } : { allowOverwrite: false }),
  });
  return reply(200);
}
