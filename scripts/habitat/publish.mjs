// Run as the managed service user. Republish locally without any collection.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { startDispatch } from '../../habitat/dispatch.mjs';
import { publishLocal } from '../../habitat/publication.mjs';

const [mode] = process.argv.slice(2);
const data = process.env.HABITAT_DATA_DIR;
assert(data && data.startsWith('/') && ['--local', '--replay'].includes(mode));
const dir = join(data, 'dispatch');
process.umask(0o077);
const worker = await startDispatch({ managed: true, dir, proxyFetch: () => { throw Error('Offline replay'); } });
try {
  if (mode === '--replay') {
    assert(await worker.run('replay'), 'A writer is already active');
    const { editions, verifiedPlacements } = worker.summary();
    console.log({ editions, verifiedPlacements });
  } else {
    console.log(await publishLocal(dir, await worker.publication()));
  }
} finally { await worker.stop(); }
