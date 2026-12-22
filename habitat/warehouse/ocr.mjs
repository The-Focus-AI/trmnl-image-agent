import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { imageType } from '../instagram-media.mjs';
import { hash, isDigest, originalBytes } from './provenance.mjs';

const exec = promisify(execFile);
const recipe = { engine: 'tesseract', language: 'eng', oem: 3, psm: 3, minConfidence: 30, minWords: 3 };
const limit = 4000;

// Pass the same verified bytes to Tesseract, without reopening a mutable
// path or asking the CLI to interpret a filename from the source.
function localRun(binary, args, options, bytes) {
  const result = exec(binary, args, options);
  if (bytes) {
    // If the engine exits early (e.g. missing language data), exec already
    // reports its exit code. The pipe can also close while sending bytes.
    result.child.stdin.on('error', () => {});
    result.child.stdin.end(bytes);
  }
  return result;
}

// Match Fisher's confidence threshold, minimum word count and line grouping.
function readLines(tsv) {
  const lines = new Map();
  let count = 0;
  for (const row of tsv.split(/\r?\n/)) {
    const columns = row.split('\t');
    const word = columns[11]?.trim();
    if (columns[0] !== '5' || !word || !(Number(columns[10]) >= recipe.minConfidence)) continue;
    const key = columns.slice(1, 5).join(':');
    if (!lines.has(key)) lines.set(key, []);
    lines.get(key).push(word);
    count++;
  }
  return count < recipe.minWords ? '' : [...lines.values()].map(words => words.join(' ')).join('\n').slice(0, limit);
}

async function cached(path, id, version) {
  try {
    const item = JSON.parse(await readFile(path, 'utf8'));
    if (item.artifactId === id && item.version === 1 && (!version || item.engineVersion === version)
      && Object.entries(recipe).every(([k, v]) => item[k] === v)
      && typeof item.ocrText === 'string' && item.ocrText.length <= limit && hash(item.ocrText) === item.textHash)
      return item.ocrText;
  } catch {
    // A missing or corrupt derivative can be regenerated from the original.
  }
}

// Keep derived text separate from the original evidence. The caller decides
// which observations are eligible for reporting. Never overwrite a caption.
export async function enrichPhotos(dir, observations, run = localRun) {
  const photos = new Map();
  for (const row of observations) {
    for (const photo of row.media ?? []) if (isDigest(photo.artifactId)) photos.set(photo.artifactId, photo);
  }
  if (!photos.size) return observations.slice();

  const folder = join(dir, 'lake', 'bronze', 'artifact_image_labels');
  const binary = process.env.TESSERACT_BIN || 'tesseract';
  const options = {
    cwd: dir, timeout: 12_000, maxBuffer: 1024 * 1024,
    env: { PATH: process.env.PATH, HOME: dir, OMP_THREAD_LIMIT: '1',
      ...(process.env.TESSDATA_PREFIX && { TESSDATA_PREFIX: process.env.TESSDATA_PREFIX }) },
  };
  let version;
  try {
    const { stdout } = await run(binary, ['--version'], options);
    version = /^tesseract\s+(\S+)/i.exec(stdout)?.[1];
  } catch {
    // The engine is optional. Previously verified derivatives are still usable.
  }

  const results = new Map();
  const queue = photos.values();
  async function worker() {
    for (const { artifactId, mimeType } of queue) {
      const path = join(folder, artifactId + '.json');
      const hit = await cached(path, artifactId, version);
      if (hit != null) {
        results.set(artifactId, hit);
        continue;
      }
      if (!version) continue;
      try {
        const bytes = await originalBytes(dir, artifactId);
        if (!mimeType || imageType(bytes) !== mimeType) continue;
        const { stdout } = await run(binary, ['stdin', 'stdout',
          '--oem', String(recipe.oem), '--psm', String(recipe.psm), '-l', recipe.language, 'tsv'], options, bytes);
        const ocrText = readLines(stdout);
        const item = { version: 1, artifactId, ...recipe, engineVersion: version,
          extractedAt: new Date().toISOString(), ocrText, textHash: hash(ocrText) };
        await mkdir(folder, { recursive: true, mode: 0o700 });
        const tmp = path + '.' + randomUUID();
        try {
          await writeFile(tmp, JSON.stringify(item), { mode: 0o600, flag: 'wx' });
          await rename(tmp, path);
        } finally {
          await rm(tmp, { force: true });
        }
        results.set(artifactId, ocrText);
      } catch {
        // A failed image or timeout is retryable. Do not cache it as blank.
      }
    }
  }
  await Promise.all([worker(), worker()]);
  return observations.map(row => {
    const media = (row.media ?? []).toSorted((a, b) => a.position - b.position);
    const texts = media.map(p => results.get(p.artifactId)).filter(Boolean);
    const ocrText = [...new Set(texts)].join('\n\n').slice(0, limit);
    return ocrText ? { ...row, ocrText } : row;
  });
}
