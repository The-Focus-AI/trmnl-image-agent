import { findPackageJSON } from 'node:module';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parallelModels } from './parallel.mjs';
import { managedRecords, openArchive } from './civic/view.mjs';
import { civicRuntime, managedAsk } from './civic/managed-ask.mjs';

// Resolve the *worker's* model registry. A second copy in the workspace
// would leave the native shell unaware of the Parallel provider.
async function hostModule(name, worker) {
  const path = findPackageJSON(name, pathToFileURL(worker));
  if (!path) throw new Error('Missing Gaia worker dependency ' + name);
  const { main } = JSON.parse(await readFile(path, 'utf8'));
  return import(pathToFileURL(resolve(dirname(path), main)).href);
}

export async function registerParallel(worker, proxy, summary) {
  const [pi, registry] = await Promise.all([
    hostModule('@earendil-works/pi-ai', worker), hostModule('@umwelten/pi', worker),
  ]);
  return parallelModels(proxy, summary, pi, registry.getPiModels());
}

// Use the installed worker's native Front Door with a private model registry.
// Neither shell history nor the built-in /_agent routes see these conversations.
export async function openCivicRuntime(worker, proxyFetch, invoke) {
  const [pi, habitat] = await Promise.all([
    hostModule('@earendil-works/pi-ai', worker),
    hostModule('@the-focus-ai/habitats-agent', worker),
  ]);
  const pkg = findPackageJSON('@earendil-works/pi-ai', pathToFileURL(worker));
  const { openAICompletionsApi } = await import(pathToFileURL(join(dirname(pkg), 'dist/api/openai-completions.lazy.js')));
  return civicRuntime({ createFrontDoorRuntime:habitat.createFrontDoorRuntime,
    pi, completions:openAICompletionsApi(), proxyFetch, invoke });
}

// Managed agents already run serveHabitat. Register Dispatch routes in
// that server so Gaia owns sign-in, shell WebSockets and the credential proxy.
export default {
  name: 'dispatch',
  async setup({ workspaceDir, dataDir, workDir }) {
    if (!dataDir || !workDir || !process.env.GAIA_AGENT_DIR || !process.env.GAIA_AGENT_ID)
      throw new Error('Launch via Gaia or use mise run habitat for a local workspace');
    let dispatch, proxy, ask;
    const dir = join(dataDir, 'dispatch/civic');
    const archive = openArchive(dir, {managed:true});
    const records = managedRecords(dir, archive);
    await registerParallel(process.argv[1], (url, init) => proxy(url, init), () => dispatch?.summary());
    const handle = async (req, res) => {
      if (dispatch) return await ask?.handle(req, res) || await records(req, res) || dispatch.handle(req, res);
      res.writeHead(503, { 'Retry-After': '5' }).end();
      return true;
    };
    return {
      extraHandler: handle,
      extraApiHandler: handle,
      async onStart(server) {
        const { authProxy, identity } = await server.introspect();
        if (!authProxy.proxyConfigured) throw new Error('Gaia auth proxy is required');
        proxy = server.proxyFetch;
        // Only the canonical managed workspace can automatically spend.
        // Gaia runs editor previews in a separate worktree.
        const scheduled = identity.id === 'cornwall-dispatch' &&
          process.env.GAIA_AGENT_ID === identity.id &&
          resolve(workspaceDir) === resolve(process.env.GAIA_AGENT_DIR, 'workspace');
        if (scheduled) {
          const open = await openCivicRuntime(process.argv[1], proxy, archive.invoke);
          ask = managedAsk({storeDir:join(workDir, 'ask-cornwall'), open});
        }
        const mod = pathToFileURL(join(workspaceDir, 'habitat', 'dispatch.mjs'));
        const { startDispatch } = await import(mod.href);
        dispatch = await startDispatch({ proxyFetch: proxy, dir: join(dataDir, 'dispatch'), managed: true, scheduled });
      },
      async onStop() { await Promise.all([ask?.close(), dispatch?.stop()]); },
    };
  },
};
