// Run as the managed service user. Republish locally without any collection.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { publicCopy, publishLocal } from '../../habitat/publication.mjs';

const [mode] = process.argv.slice(2);
const data = process.env.HABITAT_DATA_DIR;
assert(data && data.startsWith('/') && ['--local', '--replay'].includes(mode));
const dir = join(data, 'dispatch');
const load = async file => JSON.parse(await readFile(join(dir, file), 'utf8'));
process.umask(0o077);
process.env.CORNWALL_LOCAL_DIR = dir;
if (mode === '--replay') {
  const { startDispatch } = await import('../../habitat/dispatch.mjs');
  const worker = await startDispatch({ managed: true, dir, proxyFetch: () => { throw Error('Offline replay'); } });
  try {
    assert(await worker.run('replay'), 'A writer is already active');
    const { editions, verifiedPlacements } = worker.summary();
    console.log({ editions, verifiedPlacements });
  } finally { await worker.stop(); }
} else {
  const { createFrontPage } = await import('../../habitat/front-photo.mjs');
  const { listFollowedFeeds } = await import('../../src/calendar/store.ts');
  const snapshot = await load('active.json');
  const { photo, storyPhotos } = await createFrontPage(dir).current(snapshot, await listFollowedFeeds());
  const field = await load('field/verified.json').catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  const copy = publicCopy(snapshot, (await load('calendar-state.json')).events, snapshot.view, photo, storyPhotos, field?.notes);
  console.log(await publishLocal(dir, copy));
}
