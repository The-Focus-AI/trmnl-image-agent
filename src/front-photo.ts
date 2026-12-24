import { createHash } from 'node:crypto';

// Only bounded renditions and public credits cross the Habitat boundary.
// Keep images outside fullView and the QR JSON responses.
export interface FrontPhoto {
  id: string;
  webp: string;
  width: number;
  height: number;
  slot: number;
  handle: string;
  url: string;
  alt: string;
  publishedAt: string;
  placement: 'lead' | 'edition' | 'town';
}

export const MAX_FRONT_BYTES = 180_000;
export const MAX_STORY_PHOTOS = 6;

export function instagramPostCode(url?: string) {
  const parsed = url && URL.parse(url);
  if (!parsed || parsed.username || parsed.password || !/^https:\/\/(?:www\.)?instagram\.com$/.test(parsed.origin)) return;
  return /^\/(?:[\w.]+\/)?(?:p|reel|tv)\/([\w-]{1,64})\/?$/i.exec(parsed.pathname)?.[1];
}

export function validFrontPhoto(photo: FrontPhoto): boolean {
  if (!photo || typeof photo.webp !== 'string' || photo.webp.length > MAX_FRONT_BYTES * 4 / 3 ||
    typeof photo.handle !== 'string' || !/^[a-z0-9._]{1,30}$/i.test(photo.handle) ||
    typeof photo.url !== 'string' || !/^https:\/\/www\.instagram\.com\/(?:p|reel|tv)\/[\w-]{1,64}\/$/.test(photo.url) ||
    typeof photo.alt !== 'string' || !photo.alt.trim() || photo.alt.length > 240 ||
    typeof photo.publishedAt !== 'string' || !Number.isFinite(Date.parse(photo.publishedAt)) ||
    ![photo.width,photo.height].every(n => Number.isInteger(n) && n > 0 && n <= 1200) ||
    !Number.isInteger(photo.slot) || photo.slot < -1 || photo.slot > 3 ||
    photo.placement !== (photo.slot === -1 ? 'town' : photo.slot === 0 ? 'lead' : 'edition')) return false;
  const image = Buffer.from(photo.webp, 'base64');
  return image.length >= 24 && image.toString('base64') === photo.webp &&
    image.toString('ascii', 0, 4) === 'RIFF' && image.toString('ascii', 8, 12) === 'WEBP' &&
    image.readUInt32LE(4) === image.length - 8 &&
    createHash('sha256').update(image).digest('hex') === photo.id;
}

// Never accept a Bronze ID or a remote URL as an image lookup.
export function frontPhotoBytes(front: FrontPhoto | undefined, id: string, stories?: FrontPhoto[]) {
  const photo = front?.id === id ? front : stories?.find(item => item.id === id);
  return photo && id === photo.id && validFrontPhoto(photo) ? Buffer.from(photo.webp, 'base64') : null;
}
