import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { join } from 'node:path';
import { imageType, MAX_IMAGE_BYTES, MAX_PHOTOS, MAX_POST_BYTES } from '../instagram-media.mjs';

export const hash = data => createHash('sha256').update(data).digest('hex');
export const isDigest = id => typeof id === 'string' && /^[0-9a-f]{64}$/.test(id);

function instagramPost(url, nativeId) {
  const parsed = URL.parse(url);
  const post = /^\/(?:([\w.]+)\/)?(?:p|reel|tv)\/([\w-]+)\/?$/.exec(parsed?.pathname);
  return parsed?.protocol === 'https:' && !parsed.port && !parsed.username && !parsed.password
    && /^(www\.)?instagram\.com$/.test(parsed.hostname) && post?.[2] === nativeId;
}

// Keep only typed provenance. A signed CDN URL or an unfiltered vendor object
// must not be copied from the collector into the warehouse or graph.
export function addProvenance(row, { rawArtifactId, media, mediaErrors }) {
  if (rawArtifactId == null && media == null && mediaErrors == null) return;
  assert(isDigest(rawArtifactId), 'Invalid original post ID');
  assert(row.nativeId && instagramPost(row.url, row.nativeId), 'Invalid Instagram permalink');
  assert(Array.isArray(media) && media.length <= MAX_PHOTOS, 'Invalid photo list');
  const positions = new Set();
  row.rawArtifactId = rawArtifactId;
  row.media = media.map(({ artifactId, position, mimeType, byteLength }) => {
    assert(isDigest(artifactId), 'Invalid photo ID');
    assert(Number.isInteger(position) && position >= 0 && position < MAX_PHOTOS
      && !positions.has(position), 'Invalid or duplicate photo position');
    positions.add(position);
    assert(['image/jpeg', 'image/png', 'image/webp'].includes(mimeType), 'Invalid image type');
    assert(Number.isInteger(byteLength) && byteLength > 0 && byteLength <= MAX_IMAGE_BYTES, 'Invalid photo size');
    return { artifactId, position, mimeType, byteLength };
  }).sort((a, b) => a.position - b.position);
  if (mediaErrors != null) {
    assert(Number.isSafeInteger(mediaErrors) && mediaErrors >= 0 && mediaErrors <= 2147483647, 'Invalid media error count');
    row.mediaErrors = mediaErrors;
  }
}

// Return only bounded, verified bytes. Paths are derived from content hashes.
export async function originalBytes(root, id, json = false) {
  assert(isDigest(id), 'Invalid original ID');
  const file = id + (json ? '.json' : '');
  const handle = await open(join(root, 'lake', 'original', file), constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = await handle.stat();
    assert(stat.isFile() && stat.size > 0 && stat.size <= (json ? MAX_POST_BYTES : MAX_IMAGE_BYTES),
      'Invalid original file size');
    const bytes = await handle.readFile();
    assert(hash(bytes) === id, 'Original checksum mismatch');
    return bytes;
  } finally {
    await handle.close();
  }
}

// Hash a shared original once per incoming batch. Keep only its validated
// metadata in memory. A later acquisition rechecks the bytes on disk.
export async function verifyOriginals(observations, root) {
  const checked = new Map();
  async function inspect(id, json) {
    const file = id + (json ? '.json' : '');
    if (checked.has(file)) return checked.get(file);
    const bytes = await originalBytes(root, id, json);
    let metadata;
    if (json) {
      const raw = JSON.parse(bytes);
      assert(!raw?.isPrivate && !raw?.error && typeof raw?.ownerUsername === 'string' && raw.ownerUsername.trim()
        && typeof raw.shortCode === 'string' && instagramPost(raw.url, raw.shortCode), 'Invalid original post');
      metadata = { nativeId: raw.shortCode };
    } else {
      metadata = { mimeType: imageType(bytes), byteLength: bytes.length };
    }
    checked.set(file, metadata);
    return metadata;
  }
  for (const row of observations) {
    if (!row.rawArtifactId) continue;
    const post = await inspect(row.rawArtifactId, true);
    assert(post.nativeId === row.nativeId, 'Original post identity mismatch');
    for (const photo of row.media) {
      const actual = await inspect(photo.artifactId, false);
      assert(actual.byteLength === photo.byteLength && actual.mimeType === photo.mimeType,
        'Photo size or image type mismatch');
    }
  }
}
