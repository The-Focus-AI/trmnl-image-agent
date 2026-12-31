import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmod, lstat, mkdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const dir = resolve('logs/habitat/production-seed');
await mkdir(dir, { recursive: true, mode: 0o700 });
const seed = 'published-readings.json';
const archive = JSON.parse(await readFile(join(dir, seed), 'utf8'));
assert(archive.length, 'Import the current reader archive first');
const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--',
  'package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'tsconfig.json', 'habitat.json',
  'devenv.lock', 'devenv.nix', 'devenv.yaml', 'nix/omnigraph.nix', 'habitat', 'src', 'api',
  'public', 'scripts/habitat/install-managed.mjs', 'scripts/habitat/publish.mjs',
  'scripts/habitat/import-archive.mjs', 'scripts/habitat/import-approved.mjs',
  'scripts/habitat/add-cornwall-feeds.mjs', 'scripts/habitat/add-chronicle-exclusives.mjs',
], { encoding: 'utf8' }).split('\0').filter(Boolean);
for (const file of files) {
  assert(!file.split('/').some(p => p.startsWith('.')) && !/\.(env|key|pem|sqlite)$/i.test(file), 'Unexpected release file');
  assert((await lstat(file)).isFile(), 'Unexpected link in release');
}
const bundle = join(dir, 'cornwall-dispatch.tar.gz');
execFileSync('tar', ['-czf', bundle, ...files, '-C', dir, seed], {
  env: { PATH: process.env.PATH, COPYFILE_DISABLE: '1' },
});
await chmod(bundle, 0o600);
console.log('Packaged %d runtime files and %d editions in %s', files.length, archive.length, bundle);
