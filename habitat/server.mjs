import 'dotenv/config';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Select the Hub's agent-specific proxy and CA instead of an inherited
// machine-wide proxy. Do this before Habitat initializes its HTTP dispatcher.
const useHub = Boolean(
  (process.env.HABITAT_HUB_URL || process.env.GAIA_HUB_URL) &&
  (process.env.HABITAT_HUB_KEY || process.env.GAIA_HUB_KEY || process.env.GAIA_AGENT_TOKEN),
);
if (useHub) {
  for (const name of ['HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'http_proxy', 'https_proxy', 'no_proxy']) {
    delete process.env[name];
  }
}

// The native terminal accepts WebSocket connections. Require the same
// loopback authority on both HTTP requests and upgrades from browsers.
function protectLoopback(httpServer) {
  const { port } = httpServer.address();
  const localHosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
  for (const event of ['request', 'upgrade']) {
    const handlers = httpServer.listeners(event);
    httpServer.removeAllListeners(event);
    httpServer.on(event, (req, output, head) => {
      const { host, origin } = req.headers;
      if (!localHosts.has(host) || (origin && origin !== `http://${host}`)) {
        if (event === 'upgrade') output.destroy();
        else output.writeHead(403).end();
        return;
      }
      for (const handler of handlers) handler.call(httpServer, req, output, head);
    });
  }
}

async function main() {
  // Rebuilding old batches is an offline operation. It needs no Hub, shell
  // listener or provider credentials.
  if (process.argv.includes('--replay')) {
    const { startDispatch } = await import('./dispatch.mjs');
    const instance = await startDispatch({ proxyFetch: () => { throw new Error('Offline replay'); } });
    try {
      if (!(await instance.run('replay'))) throw Object.assign(new Error('Another worker is running'), { code: 'BUSY' });
      console.log(instance.summary());
    } finally { await instance.stop(); }
    return;
  }
  const { serveHabitat } = await import('../../habitats-agent/src/habitat.ts');
  const { parallelModels } = await import('./parallel.mjs');
  const { openArchive } = await import('./civic/view.mjs');
  const { installCivicTools, civicPrompt } = await import('./civic/chat.mjs');
  const { registerMycel, model } = await import('./civic/mycel.mjs');
  const { startDispatch } = await import('./dispatch.mjs');
  const root = fileURLToPath(new URL('../', import.meta.url));
  const state = join(root, 'logs/habitat');
  const workspaceDir = join(state, 'workspace');
  const once = process.argv.find(arg => ['--sync-instagram','--resume-instagram','--restore-photos','--check-hub','--check-mycel','--check-ask','--edition'].includes(arg));
  const runtime = join(state, once ? 'worker' : 'runtime');
  const home = join(runtime, 'home');
  // Avoid picking up Git metadata from the parent checkout or loading the
  // operator's personal shell startup files in the workbench terminal.
  process.env.GIT_CEILING_DIRECTORIES = state;
  await mkdir(workspaceDir, { recursive: true });
  await mkdir(home, { recursive: true, mode: 0o700 });
  // The local launcher injects the plugin with an isolated, loopback-only workspace.
  const manifest = JSON.parse(await readFile(join(root, 'habitat.json'), 'utf8'));
  delete manifest.plugin;
  manifest.frontDoorModel = 'mycel:' + model;
  const homeCard = manifest.shellHome.cards.find(card => card.id === 'market-home');
  if (homeCard) Object.assign(homeCard, { href: '/', eyebrow: 'LOCAL SITE', subtitle: 'Open the local homepage in a new tab.' });
  await writeFile(join(workspaceDir, 'habitat.json'), JSON.stringify(manifest));
  const port = once ? 0 : Number(process.env.HABITAT_PORT ?? 7461);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new RangeError('Invalid Habitat port');

  let proxyFetch;
  let dispatch;
  const pi = await import('../../habitats-agent/node_modules/@earendil-works/pi-ai/dist/index.js');
  const models = parallelModels((url, init) => proxyFetch(url, init), () => dispatch?.summary(), pi,
    undefined, 'http://127.0.0.1:' + port);
  const archive = openArchive(join(state, 'civic'));
  const { openAICompletionsApi } = await import('../../habitats-agent/node_modules/@earendil-works/pi-ai/dist/api/openai-completions.lazy.js');
  let mycelProxy;
  registerMycel(models, pi, openAICompletionsApi(), () => mycelProxy);
  const handle = async (req, res) => {
    const { pathname, search } = new URL(req.url, 'http://localhost');
    if (pathname === '/town-records') {
      res.writeHead(302, {Location:'/town-records/'+search}).end();
      return true;
    }
    if (pathname.startsWith('/town-records/')) {
      await archive.handle(req, res, pathname.slice('/town-records'.length)+search);
      return true;
    }
    if (pathname === '/ask-cornwall/prompt') {
      res.writeHead(200, {'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'})
        .end(civicPrompt(new Date()));
      return true;
    }
    if (['/ask-cornwall','/ask-cornwall.js'].includes(pathname)) {
      const js = pathname.endsWith('.js');
      const data = await readFile(join(root,'habitat/civic',js?'ask.js':'ask.html'));
      res.writeHead(200, {
        'Content-Type':(js?'text/javascript':'text/html')+'; charset=utf-8',
        'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
        'Referrer-Policy':'no-referrer', 'X-Content-Type-Options':'nosniff', 'Cache-Control':'no-store',
      }).end(data);
      return true;
    }
    if (dispatch) return dispatch.handle(req, res);
    res.writeHead(503, { 'Retry-After': '1' }).end();
    return true;
  };
  const running = await serveHabitat({
    hostname: '127.0.0.1',
    port,
    workspaceDir,
    workDir: join(runtime, 'store'),
    dataDir: join(runtime, 'data'),
    terminal: once ? false : undefined,
    terminalEnv: { HOME: home, ZDOTDIR: home, GIT_CEILING_DIRECTORIES: state },
    models,
    decisionModel: 'parallel:speed',
    // Use Habitat's local title heuristic instead of a second chat request.
    titleModel: 'default',
    mycelUrl: '',
    mycelApiKey: '',
    hubCheckin: false,
    readOnlyWorkspace: true,
    mcpServer: false,
    mcpSkills: false,
    plugins: [{
      name: 'dispatch',
      setup: () => ({
        extraApiHandler: handle,
        extraHandler: handle,
        async onStart(server) {
          protectLoopback(server.httpServer);
          proxyFetch = server.proxyFetch;
          const { authProxy, hub } = await server.introspect();
          if (authProxy.proxyConfigured && (!useHub || hub.connected)) mycelProxy = proxyFetch;
          installCivicTools(server.frontDoor.agent, archive.invoke);
          if (useHub && !authProxy.proxyConfigured) {
            console.warn('Gaia did not provide a proxy. Check the Habitat identity and Hub connection.');
          }
          dispatch = await startDispatch({ proxyFetch, dir: state });
        },
        async onStop() {
          await dispatch?.stop();
        },
      }),
    }],
  });
  if (once) {
    try {
      const { identity, hub, authProxy } = await running.introspect();
      const grantNames = authProxy.grantedKeys.map(k => k.name);
      console.log({ habitat: identity.id, node: identity.node, connected: hub.connected,
        publicOrigin: identity.publicUrl && new URL(identity.publicUrl).origin,
        proxy: authProxy.proxyConfigured, apify: grantNames.includes('apify'), parallel: grantNames.includes('parallel'),
        mycel: grantNames.includes('mycel') });
      if (once === '--check-ask') {
        const { checkAsk } = await import('./civic/check-ask.mjs');
        const worker = join(root,'../habitats-gaia/packages/gaia-node/src/managed-agent-worker.ts');
        if (!mycelProxy || !await checkAsk(worker,mycelProxy,join(state,'civic'))) process.exitCode = 1;
      } else if (once === '--check-mycel') {
        const reply = await models.completeSimple(models.getModel('mycel',model), {
          messages:[{role:'user',content:'Reply with just the word PONG.',timestamp:Date.now()}],
        });
        const ok = reply.stopReason==='stop' && /^pong[.!]?$/i.test(pi.contentText(reply.content).trim());
        console.log({model, supplier:'thor', free:true, chat:ok});
        if (!ok) process.exitCode = 1;
      } else if (once !== '--check-hub') {
        if (!authProxy.proxyConfigured || (useHub && !hub.connected)) throw new Error('No proxy');
        const mode = { '--sync-instagram': 'instagram', '--resume-instagram': 'resume',
          '--restore-photos': 'restore', '--edition': 'edition' }[once];
        if (!(await dispatch.run(mode))) throw Object.assign(new Error('Another worker is running'), { code: 'BUSY' });
        console.log(dispatch.summary());
      }
    } finally { await running.close(); }
    return;
  }
  console.log(`Cornwall Market ${running.url}/ · Dispatch ${running.url}/dispatch?frame=1 · Ask ${running.url}/ask-cornwall · Habitat ${running.url}/shell/`);
  let closing = false;
  async function stop() {
    if (closing) return;
    closing = true;
    try {
      await running.close();
      process.exit(0);
    } catch {
      console.error('Could not shut down the Habitat cleanly.');
      process.exit(1);
    }
  }
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

main().catch((error) => {
  // No upstream error bodies, request headers or environment values in logs.
  console.error('Dispatch Habitat failed to start.', error.code ?? error.name);
  process.exit(1);
});
