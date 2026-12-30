import { createHash, randomUUID } from 'node:crypto';
import { chmod, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { frontPhotoBytes, MAX_FRONT_BYTES, type FrontPhoto } from './front-photo.js';
import { checkPublication, type Publication } from './publication.js';

// Retain only selected, validated WebPs. The private worker can supply an
// approved rendition for a slide which has never appeared in an edition.
export async function retainPublishedPhotos(publicationPath: string, ids: string[],
    archive?: (id: string) => Promise<FrontPhoto | undefined>) {
  if (!ids.length) return;
  const pub: Publication = JSON.parse(await readFile(publicationPath, 'utf8'));
  checkPublication(pub, false);
  const selected = new Map<string, Buffer>();
  for (const id of ids) {
    const image = await archive?.(id);
    const bytes = image ? frontPhotoBytes(image, image.id) : frontPhotoBytes(pub.frontPhoto, id, pub.storyPhotos);
    if (!bytes) throw new Error('Weekly photo is not in the public edition');
    selected.set(image?.id ?? id, bytes);
  }
  const folder = join(dirname(publicationPath), 'weekly-photos');
  await mkdir(folder, { recursive: true, mode: 0o755 });
  // The publishing worker and the read-only host can use different UIDs.
  await chmod(folder, 0o755);
  for (const [id, bytes] of selected) {
    const tmp = join(folder, randomUUID());
    try {
      await writeFile(tmp, bytes, { flag: 'wx', mode: 0o644, flush: true });
      await chmod(tmp, 0o644);
      await rename(tmp, join(folder, id + '.webp'));
    } catch (error) {
      await unlink(tmp).catch(() => {});
      throw error;
    }
  }
}

export async function weeklyPhotoBytes(publicationPath: string | undefined, id: string) {
  if (!publicationPath || !/^[a-f0-9]{64}$/.test(id)) return null;
  const bytes = await readFile(join(dirname(publicationPath), 'weekly-photos', id + '.webp')).catch(() => null);
  if (!bytes || bytes.length < 24 || bytes.length > MAX_FRONT_BYTES || bytes.toString('ascii', 0, 4) !== 'RIFF' ||
      bytes.toString('ascii', 8, 12) !== 'WEBP' || bytes.readUInt32LE(4) !== bytes.length - 8 ||
      createHash('sha256').update(bytes).digest('hex') !== id) return null;
  return bytes;
}
