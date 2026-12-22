import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { open } from 'node:fs/promises';
import { constants } from 'node:fs';
import { join } from 'node:path';

const hash = /^[a-f0-9]{64}$/;
const types = new Set(['image/jpeg', 'image/png', 'image/webp']);

// Verify the staged bytes independently of DuckDB. Never put the raw post,
// a credential-bearing CDN URL, or an absolute local path in the graph.
async function fileSize(dir, path, id) {
  const file = await open(join(dir, path), constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = await file.stat();
    assert(stat.isFile() && stat.size > 0, 'Expected a nonempty original');
    const digest = createHash('sha256');
    for await (const chunk of file.createReadStream({ autoClose: false })) digest.update(chunk);
    assert.equal(digest.digest('hex'), id, 'Original digest mismatch');
    return stat.size;
  } finally {
    await file.close();
  }
}

export async function addCaptures(rows, dir, node, link) {
  const artifacts = new Map(), posts = new Set(), subjects = new Set();
  let instagramObservations = 0, mediaOccurrences = 0, rawArtifacts = 0, mediaErrors = 0;

  async function artifact(id, mimeType, byteLength) {
    assert(typeof id === 'string' && hash.test(id), 'Invalid original artifact ID');
    const raw = mimeType === 'application/json';
    const path = 'lake/original/' + id + (raw ? '.json' : '');
    let item = artifacts.get(id);
    if (!item) {
      item = { artifact_id: id, path, mime_type: mimeType, byte_length: await fileSize(dir, path, id) };
      artifacts.set(id, item);
      node('Artifact', item);
      if (raw) rawArtifacts++;
    }
    assert.equal(item.mime_type, mimeType, 'Conflicting artifact type');
    if (!raw) assert.equal(item.byte_length, byteLength, 'Original length mismatch');
  }

  for (const row of rows) {
    const { id, nativeId, batchId, recordHash, rawArtifactId, media = [] } = row;
    assert(Array.isArray(media), 'Invalid media list');
    if (batchId != null || recordHash != null) {
      assert(hash.test(batchId) && hash.test(recordHash), 'Invalid capture provenance');
    }
    const errors = row.mediaErrors ?? 0;
    assert(Number.isSafeInteger(errors) && errors >= 0, 'Invalid media error count');
    const capture = 'capture:' + id;
    node('Capture', { capture_id: capture, batch_id: batchId ?? '', record_hash: recordHash ?? '',
      published_at: row.publishedAt ?? '', media_errors: errors });
    link('CapturedBy', id, capture);
    if (nativeId == null) {
      assert(rawArtifactId == null && !media.length && !errors, 'Media requires an Instagram post');
      continue;
    }
    const url = URL.parse(row.url);
    const code = /^\/(?:[\w.]+\/)?(?:p|reel|tv)\/([\w-]+)\/?$/.exec(url?.pathname ?? '')?.[1];
    assert(code === nativeId && url.protocol === 'https:' && !url.username && !url.password && !url.port
      && /^(?:www\.)?instagram\.com$/.test(url.hostname), 'Instagram permalink and shortcode differ');
    instagramObservations++;
    mediaErrors += errors;
    if (!posts.has(nativeId)) node('InstagramPost', { shortcode: nativeId });
    posts.add(nativeId);
    link('RecordsPost', id, nativeId);
    if (row.subjectId) {
      const key = JSON.stringify([nativeId, row.subjectId]);
      if (!subjects.has(key)) link('PostAbout', nativeId, row.subjectId);
      subjects.add(key);
    }
    if (rawArtifactId != null) {
      await artifact(rawArtifactId, 'application/json');
      link('RawRecord', id, rawArtifactId);
    }
    // Capture-relative positions can have holes if a slide failed to download.
    const positions = new Set();
    for (const { artifactId, position, mimeType, byteLength } of media) {
      assert(Number.isSafeInteger(position) && position >= 0 && !positions.has(position), 'Invalid or repeated media position');
      positions.add(position);
      assert(types.has(mimeType), 'Unsupported media type');
      await artifact(artifactId, mimeType, byteLength);
      const occurrence = id + ':' + position;
      node('MediaOccurrence', { occurrence_id: occurrence, position });
      link('AppearsIn', occurrence, id);
      link('UsesArtifact', occurrence, artifactId);
      mediaOccurrences++;
    }
  }
  return {
    instagramPosts: posts.size, instagramObservations, artifacts: artifacts.size, rawArtifacts,
    mediaArtifacts: artifacts.size - rawArtifacts, mediaOccurrences, mediaErrors,
  };
}
