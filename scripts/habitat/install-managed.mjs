// First installation on the Hub's local managed node. Run as Gaia's service user
// from the unpacked bundle. Do not overwrite an existing agent or data store.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFile, cp, mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const id = 'cornwall-dispatch';
const gaia = (...args) => {
  try {
    return JSON.parse(execFileSync('gaia', args, {
      encoding: 'utf8', timeout: 720_000, maxBuffer: 16 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'],
    }));
  } catch {
    throw new Error('Gaia command failed (' + args.slice(0, 2).join(' ') + ')');
  }
};
const [flag, origin] = process.argv.slice(2);
assert(flag === '--install' && origin, 'Use --install followed by the intended HTTPS Gaia Hub origin');
assert.equal(new URL(origin).protocol, 'https:');
const fleet = gaia('status');
assert.equal(fleet.origin, origin, 'Unexpected Gaia Hub');
assert(fleet.hub.baseDomain, 'Cornwall requires a dedicated Gaia subdomain for root-relative links');
assert(!fleet.agents.some(a => a.id === id), 'Habitat already exists');
const local = fleet.nodes.find(n => n.id === 'local' && n.kind === 'managed' && n.connected);
assert(local, 'No connected local managed node');
const grants = ['apify', 'parallel', 'mycel'];
for (const name of grants) {
  const host = {apify:'api.apify.com',parallel:'api.parallel.ai',mycel:'mycel.thefocus.ai'}[name];
  assert(local.keys.some(k => k.name === name && k.host === host), 'Missing proxy service ' + name);
}
const state = await realpath(fleet.hub.stateDir);
assert.equal(state, await realpath(gaia('env').stateDir), 'CLI must run on the Hub host');
const agent = join(state, 'agents', id);
const workspace = join(agent, 'workspace');
const data = join(agent, 'data', 'dispatch');
const readings = JSON.parse(await readFile('published-readings.json', 'utf8'));
const expected = readings.flatMap(r => r.stories).length;
const manifest = JSON.parse(await readFile('habitat.json', 'utf8'));
assert(expected && manifest.id === id && manifest.name);
assert(!workspace.startsWith(resolve('.') + '/'), 'Unpack the bundle outside the agent directory');
execFileSync('pnpm', ['install', '--frozen-lockfile'], { stdio: 'inherit' });
await mkdir(agent, { mode: 0o700 }); // exclusive creation
await mkdir(workspace, { mode: 0o700 });
await writeFile(join(workspace, '.gitignore'), 'node_modules/\n.devenv*\n.habitat/\n.env*\n*.sqlite*\nlogs/\n', { flag: 'wx' });
for (const path of ['api','src','habitat','public','nix','devenv.nix','devenv.lock','devenv.yaml',
  'habitat.json','pnpm-lock.yaml','package.json','pnpm-workspace.yaml','tsconfig.json',
  'scripts/habitat/publish.mjs','scripts/habitat/import-archive.mjs','scripts/habitat/import-approved.mjs',
  'scripts/habitat/add-cornwall-feeds.mjs','scripts/habitat/add-chronicle-exclusives.mjs'])
  await cp(path, join(workspace, path), { recursive: true });
execFileSync('pnpm', ['install', '--offline', '--frozen-lockfile'], { cwd: workspace, stdio: 'inherit' });
await mkdir(data, { recursive: true, mode: 0o700 });
await copyFile('published-readings.json', join(data, 'published-readings.json'));
for (const name of grants) {
  const key = local.keys.find(k => k.name === name);
  if (!key.grants.includes('*') && !key.grants.includes(id)) {
    const granted = gaia('key', 'grant', name, id, '--node', 'local');
    assert(granted.grants?.includes(id) || granted.key?.grants?.includes(id), 'Could not verify ' + name + ' grant');
  }
}
const currentAgent = () => gaia('status').agents.find(a => a.id === id && a.nodeId === local.id &&
  a.mode === 'managed' && a.environment === 'production' && a.publicFrontend === false);
try {
  gaia('agent', 'create', id, '--node', 'local', '--env', 'production', '--model', 'parallel:speed',
    '--name', manifest.name, '--no-public-frontend');
} catch (error) {
  // Gaia's registration RPC can expire while devenv is still building.
  // Never repeat a create or start a second actor on an ambiguous result.
  if (!currentAgent()) throw error;
}
async function saved(file) {
  try { return JSON.parse(await readFile(join(data, file), 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}
for (let n = 0; n < 180; n++) {
  if (n % 6 === 0) {
    const current = currentAgent();
    assert(current && current.state.phase !== 'failed', 'Gaia could not start the private Habitat');
  }
  const check = await saved('instagram-check.json');
  const active = await saved('active.json');
  const graph = active?.report?.graph;
  if (check?.profiles >= 34 && check.uniquePhotos > 0 && graph?.mediaArtifacts >= check.uniquePhotos &&
      graph.verifiedPlacements >= expected && active.view?.edition) {
    const current = currentAgent();
    assert(current?.state.running);
    assert.equal(current.url, 'https://' + id + '.' + fleet.hub.baseDomain);
    const shell = new URL('/shell/', current.url);
    assert.equal(shell.protocol, 'https:');
    const ready = await fetch(new URL('/readyz', shell), { redirect: 'error', signal: AbortSignal.timeout(12_000) });
    const health = await ready.json();
    assert(ready.ok && health.ready && health.id === id, 'Worker readiness check failed');
    const probe = await fetch(shell, { redirect: 'manual', signal: AbortSignal.timeout(12_000) });
    assert([401,403].includes(probe.status) ||
      ([302,303,307].includes(probe.status) && /\/login/.test(probe.headers.get('location') || '')),
    'Anonymous request did not reach the Gaia sign-in boundary');
    console.log({ shell: shell.href, profiles: check.profiles, posts: check.posts, photos: check.uniquePhotos,
      failedPhotos: check.failedPhotos, placements: graph.verifiedPlacements });
    process.exit(0);
  }
  await sleep(5_000);
}
throw new Error('Gaia startup or data verification incomplete. Inspect the current agent before retrying.');
