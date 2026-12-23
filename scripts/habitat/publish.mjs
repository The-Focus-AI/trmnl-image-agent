// Run in the managed workspace as the service user. Only the verification
// key may leave Gaia. A one-shot upload never calls a collector.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { deliver, publicCopy, signingIdentity, verificationKey } from '../../habitat/publication.mjs';

const [mode, origin] = process.argv.slice(2);
const data = process.env.HABITAT_DATA_DIR;
assert(data && data.startsWith('/') && ['--init', '--send', '--replay'].includes(mode));
const dir = join(data, 'dispatch');
const load = async file => JSON.parse(await readFile(join(dir, file), 'utf8'));
process.umask(0o077);
process.env.CORNWALL_LOCAL_DIR = dir;
if (mode === '--init') {
  assert((await load('active.json')).report.graph.verifiedPlacements > 0);
  console.log(verificationKey(signingIdentity(dir, true)));
} else if (mode === '--replay') {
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
  const { photo } = await createFrontPage(dir).current(snapshot, await listFollowedFeeds());
  const copy = publicCopy(snapshot, (await load('calendar-state.json')).events, snapshot.view, photo);
  console.log(await deliver(copy, signingIdentity(dir), fetch, origin));
}
