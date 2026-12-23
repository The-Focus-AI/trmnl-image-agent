import { createHash, randomUUID } from 'node:crypto';
import { link, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { get } from 'node:https';
import { join } from 'node:path';
import { Readable } from 'node:stream';

export const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
export const MAX_POST_BYTES = 4 * 1024 * 1024;
export const MAX_PHOTOS = 20;

// Reject a malformed item rather than saving transport data or modifying an
// original. Apify returns ordinary JSON, so parsing never needs vendor headers.
export function postBytes(row) {
  const transportField = /^(?:authorization|proxy.*|cookie|set-cookie|token|accessToken|apiKey|password|(?:request|response)?headers)$/i;
  let unexpected = false;
  const bytes = Buffer.from(JSON.stringify(row, (key, value) => {
    if (transportField.test(key)) unexpected = true;
    return value;
  }));
  return unexpected || bytes.length > MAX_POST_BYTES ? null : bytes;
}

export function imageType(bytes) {
  const b = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  if (b.length < 24) return;
  if (b[0] === 255 && b[1] === 216 && b[2] === 255 && b.readUInt16BE(b.length - 2) === 0xffd9) return 'image/jpeg';
  if (b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' &&
      b.subarray(-8).toString('hex') === '49454e44ae426082') return 'image/png';
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP' &&
      b.readUInt32LE(4) === b.length - 8) return 'image/webp';
}

// A completed run can be replayed after an interrupted download without
// starting a second paid actor. This receipt stays outside the evidence lake.
export async function rememberDataset(dataDir, datasetId, urls, usageTotalUsd) {
  await mkdir(dataDir, { recursive: true, mode: 0o700 });
  const file = join(dataDir, 'instagram-dataset.json');
  if (usageTotalUsd === undefined) {
    try {
      const prior = JSON.parse(await readFile(file, 'utf8'));
      if (prior.datasetId === datasetId) return;
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  const temp = file + '.' + randomUUID();
  await writeFile(temp, JSON.stringify({ datasetId, urls, usageTotalUsd, capturedAt: new Date().toISOString() }), { flag: 'wx', mode: 0o600 });
  await rename(temp, file);
}

// Write privately, then hard-link into place. A crash cannot expose a partial
// original. Neither a retry nor a concurrent writer can overwrite a digest.
async function archive(dir, bytes, suffix = '') {
  const id = createHash('sha256').update(bytes).digest('hex');
  const path = join(dir, id + suffix);
  const temp = join(dir, '.' + randomUUID());
  await writeFile(temp, bytes, { mode: 0o600, flag: 'wx' });
  try {
    await link(temp, path);
  } catch (error) {
    if (error.code !== 'EEXIST' || !(await readFile(path)).equals(bytes)) throw error;
  } finally {
    await unlink(temp);
  }
  return id;
}

// Dedicated unauthenticated HTTPS connection. Never forward the Habitat
// proxy's identity headers, cookies or credentials to the image host.
function download(url, signal) {
  return new Promise((resolve, reject) => {
    get(url, { agent: false, signal, headers: { Accept: 'image/jpeg,image/png,image/webp' } }, response => {
      if (response.statusCode !== 200) {
        response.destroy(); // Includes redirects. Do not follow a second host.
        const error = new Error('Photo unavailable');
        if ([502, 503, 504].includes(response.statusCode)) error.code = 'CDN_TEMPORARY';
        reject(error);
        return;
      }
      resolve(new Response(Readable.toWeb(response), { headers: response.headers }));
    }).on('error', reject);
  });
}

async function fetchPhoto(dir, address, position, readPhoto, deadline) {
  const url = typeof address === 'string' && URL.parse(address);
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.port ||
      !/(^|\.)(cdninstagram\.com|fbcdn\.net)$/.test(url.hostname)) throw new Error('Untrusted photo URL');
  deadline.throwIfAborted();
  const response = await readPhoto(url, AbortSignal.any([deadline, AbortSignal.timeout(12_000)]));
  const mimeType = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (response.status !== 200 || response.redirected || !['image/jpeg','image/png','image/webp'].includes(mimeType) ||
      Number(response.headers.get('content-length')) > MAX_IMAGE_BYTES) {
    await response.body?.cancel();
    throw new Error('Unexpected photo response');
  }
  const chunks = [];
  let byteLength = 0;
  for await (const chunk of response.body) {
    byteLength += chunk.byteLength;
    if (byteLength > MAX_IMAGE_BYTES) throw new Error('Photo too large');
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks, byteLength);
  if (imageType(bytes) !== mimeType) throw new Error('Invalid photo');
  return { artifactId: await archive(dir, bytes), position, mimeType, byteLength };
}

// Instagram carousels expose both childPosts and images. Keep the child's
// original position and never fetch the cover twice or fetch video bytes.
function photoUrls(row) {
  const images = Array.isArray(row.images) ? row.images : [];
  const children = Array.isArray(row.childPosts) ? row.childPosts : [];
  const cover = row.displayUrl || row.thumbnailUrl;
  const length = Math.max(images.length, children.length, cover ? 1 : 0);
  return Array.from({ length }, (_, i) => children[i]?.displayUrl || children[i]?.thumbnailUrl ||
    images[i] || (i === 0 ? cover : null));
}

export async function archivePosts(dataDir, posts, readPhoto = download) {
  const dir = join(dataDir, 'lake', 'original');
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const queue = [];
  for (const { row, bytes, observation } of posts) {
    observation.rawArtifactId = await archive(dir, bytes, '.json');
    observation.media = [];
    const urls = photoUrls(row);
    if (urls.length > MAX_PHOTOS) observation.mediaErrors = urls.length - MAX_PHOTOS;
    for (const [position, url] of urls.slice(0, MAX_PHOTOS).entries()) {
      queue.push({ observation, position, url });
    }
  }
  // Bound in-flight memory and elapsed time across all profiles, including long carousels.
  const deadline = AbortSignal.timeout(120_000);
  async function worker() {
    while (queue.length) {
      const task = queue.shift();
      const { observation, position, url } = task;
      try {
        observation.media.push(await fetchPhoto(dir, url, position, readPhoto, deadline));
      } catch (error) {
        // Give a stalled CDN one more chance after the other slides. Keep
        // the original deadline and never retry a paid actor or a bad URL.
        if (!task.retried && !deadline.aborted &&
            ['ABORT_ERR', 'ETIMEDOUT', 'ECONNRESET', 'EAI_AGAIN', 'CDN_TEMPORARY'].includes(error?.code)) {
          queue.push({ ...task, retried: true });
          continue;
        }
        observation.mediaErrors = (observation.mediaErrors ?? 0) + 1;
      }
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));
  for (const { observation } of posts) observation.media.sort((a, b) => a.position - b.position);
}
