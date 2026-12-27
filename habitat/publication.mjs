import assert from 'node:assert/strict';
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { chmod, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { gzipSync } from 'node:zlib';
import { checkPublication, fieldNoteKeys, preservesArchive } from '../src/publication.ts';
import { fieldPreview } from '../src/render/field-notes.ts';
import { sourceLink } from '../src/stories.ts';

// The private signing identity lives only in this Habitat's data directory.
// Provision explicitly once. A missing key must never cause automatic rotation.
export function signingIdentity(dir, initialize = false) {
  const db = new DatabaseSync(join(dir, 'publisher.sqlite'), { readOnly: !initialize });
  try {
    if (initialize) db.exec('CREATE TABLE IF NOT EXISTS publisher(id INTEGER PRIMARY KEY CHECK(id=1), signing BLOB NOT NULL)');
    const row = db.prepare('SELECT signing FROM publisher WHERE id=1').get();
    if (row) return createPrivateKey({ key: Buffer.from(row.signing), format: 'der', type: 'pkcs8' });
    assert(initialize, 'No signing identity');
    const { privateKey } = generateKeyPairSync('ed25519');
    db.prepare('INSERT INTO publisher VALUES (1,?)').run(privateKey.export({ format: 'der', type: 'pkcs8' }));
    return privateKey;
  } finally {
    db.close();
  }
}

export function verificationKey(identity) {
  return createPublicKey(identity).export({ format: 'der', type: 'spki' }).toString('base64url');
}

function pick(value, fields) {
  return Object.fromEntries(fields.split(' ').filter(k => value[k] !== undefined).map(k => [k, value[k]]));
}

// Exclude graph internals, unapproved events, original media, and provider traces.
// Preserve the public edition time and the exact order of the graph placements.
export function publicCopy(snapshot, events, currentView = snapshot.view, frontPhoto, storyPhotos = [], fieldNotes = []) {
  const { graph } = snapshot.report;
  const { capturedAt, leadArchetype, edition, upcomingChronicleEvents, parallel } = currentView;
  assert(edition.generatedAt === capturedAt && capturedAt === snapshot.view.edition.generatedAt);
  const readings = snapshot.readings.map(({ generatedAt, stories }) => ({
    generatedAt,
    stories: stories.map(({ headline, deck, paragraphs, source }) => {
      const link = sourceLink(source?.label, source?.url);
      assert(link, 'Missing original story link');
      return { headline, deck, paragraphs, source: link };
    }),
  }));
  assert(graph.verifiedPlacements > 0 && graph.placements === graph.verifiedPlacements &&
    readings.reduce((n, r) => n + r.stories.length, 0) === graph.verifiedPlacements, 'Unverified QR archive');
  const current = readings.find(r => r.generatedAt === capturedAt);
  assert(current && current.stories[0].headline === edition.leadStory.headline, 'Missing current reading');
  const rendition = photo => pick(photo, 'id webp width height slot handle url alt publishedAt placement');
  // Apply hidden and pending calendar decisions before removing those private
  // records. The public side can age an outing out, never restore a hidden one.
  const notes = fieldPreview(fieldNotes, events, new Date()).fieldNotes
    .map(note => pick(note, fieldNoteKeys.join(' ')));
  return {
    ...(notes.length && { fieldNotes: notes }),
    ...(frontPhoto && { frontPhoto: rendition(frontPhoto) }),
    ...(storyPhotos.length && { storyPhotos: storyPhotos.map(rendition) }),
    fullView: {
      capturedAt, leadArchetype,
      edition: pick(edition, 'generatedAt dateLabel editionLabel volumeLabel daypart archetype alertBanner leadStory weatherCallout dispatches upcomingEvents seasonalSpotlight almanacFeature weather river almanac routingMeta'),
      readerStories: current.stories,
      upcomingChronicleEvents: upcomingChronicleEvents.map(e => pick(e, 'date time title location summary isMajor')),
      parallel: { decisions: { hasSchoolDisruption: Boolean(parallel.decisions.hasSchoolDisruption) } },
    },
    events: events.filter(e => e.status === 'approved').map(e => {
      const event = pick(e, 'id date endDate time title location summary category source sourceLabel status pinToTrmnl excludeFromTrmnl trmnlTitleOverride trmnlWhereTimeOverride isMajor editedByHuman createdAt updatedAt lastSeenAt');
      const url = sourceLink('', e.url)?.url;
      if (url) event.url = url;
      return event;
    }),
    readings,
  };
}

// Only the sanitized edition crosses the read-only bind mount into the
// public process. The private parent directory stays with the Habitat.
export async function publishLocal(dir, copy) {
  const folder = join(dir, 'public');
  const path = join(folder, 'edition.json');
  const publishedAt = new Date().toISOString();
  const text = JSON.stringify({ ...copy, publishedAt });
  const pub = JSON.parse(text);
  const editions = checkPublication(pub);
  await mkdir(folder, { recursive: true });
  await chmod(folder, 0o755);
  try {
    const old = JSON.parse(await readFile(path, 'utf8'));
    assert(preservesArchive(old, pub, editions), 'Publication would rewind or change the archive');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const temp = path + '.' + randomUUID();
  await writeFile(temp, text, { flag: 'wx', mode: 0o600, flush: true });
  try {
    await chmod(temp, 0o644);
    await rename(temp, path);
  } catch (error) {
    await unlink(temp).catch(() => {});
    throw error;
  }
  return { publishedAt, edition: pub.fullView.capturedAt, events: pub.events.length,
    articles: pub.readings.reduce((n, r) => n + r.stories.length, 0) };
}

// Legacy transport is retained solely for testing the prior signed receiver.
const legacyOrigin = 'https://trmnl-image-agent.vercel.app';
export async function deliver(copy, identity, transport, origin = legacyOrigin) {
  assert(origin === legacyOrigin || /^https:\/\/trmnl-image-agent-[a-z0-9]+-thefocusai\.vercel\.app$/.test(origin));
  const publishedAt = new Date().toISOString();
  const body = gzipSync(JSON.stringify({ publishedAt, ...copy }));
  const signature = sign(null, body, identity).toString('base64url');
  const response = await transport(origin + '/api/publication', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20_000),
    headers: { 'Content-Type': 'application/octet-stream', 'X-Dispatch-Signature': signature },
    body,
  });
  if (!response.ok || (await response.json()).ok !== true) throw new Error('Publication HTTP ' + response.status);
  return { publishedAt, edition: copy.fullView.capturedAt, events: copy.events.length,
    articles: copy.readings.reduce((n, r) => n + r.stories.length, 0) };
}

// Delivery has its own retry loop. A transient outage never re-runs the
// collectors or regenerates copy. The last complete edition stays in place.
export function createPublisher({ copy, publish }) {
  let sent, pending, timer;
  async function send() {
    const next = await copy();
    if (!next) return;
    const digest = createHash('sha256').update(JSON.stringify(next)).digest('hex');
    if (sent === digest) return;
    const receipt = await publish(next);
    sent = digest;
    console.log('Dispatch published', JSON.stringify(receipt));
  }
  function tick() {
    return pending ??= send().catch(error => {
      console.warn('Dispatch publication retry pending', /^Publication HTTP \d+$/.test(error.message) ? error.message : error.name);
    }).finally(() => { pending = undefined; });
  }
  return {
    tick,
    start() {
      timer = setInterval(tick, 60_000);
      timer.unref();
      void tick();
    },
    async stop() { clearInterval(timer); await pending; },
  };
}
