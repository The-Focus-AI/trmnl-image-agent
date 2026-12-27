// Operator-initiated smoke check. Use the same proxy and verified records
// as the worker, with disposable storage and a fixed, public question.
import { mkdtemp, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { Readable } from 'node:stream';
import { openCivicRuntime } from '../plugin.mjs';
import { openArchive } from './view.mjs';
import { managedAsk } from './managed-ask.mjs';

export async function checkAsk(worker, proxyFetch, civicDir) {
  const {invoke} = openArchive(civicDir,{managed:true});
  const open = await openCivicRuntime(worker,proxyFetch,invoke);
  const storeDir = await mkdtemp(join(tmpdir(),'cornwall-smoke-'));
  const app = managedAsk({storeDir,open});
  // This calls the handler in process. No impersonation or live account is required.
  const headers = {'x-gaia-habitat-id':'cornwall-dispatch','x-gaia-surface':'shell',
    'x-gaia-auth-method':'session','x-gaia-agent-access':'viewer',
    'x-gaia-user-id':'isolated-deployment-check','content-type':'application/json'};
  async function run(path, body) {
    const req = Object.assign(Readable.from(body ? [JSON.stringify(body)] : []),{
      url:'/api/dispatch/ask-cornwall/'+path,method:body?'POST':'GET',headers,
    });
    let raw='';
    await app.handle(req,{
      writeHead(status) { this.headersSent=true; this.status=status; },
      write(bytes) { raw+=bytes; },
      end(bytes) { raw+=bytes; },
    });
    return JSON.parse(raw);
  }
  try {
    headers['x-cornwall-account'] = (await run('state')).account;
    const {threadId} = await run('threads',{});
    const result = await run('chat',{threadId,text:'When is the Cornwall transfer station open on Sundays? Check the published schedule and cite the source.'});
    const saved = await run('state');
    const tools=(saved.messages||[]).filter(m=>m.role==='tool'&&!m.isError);
    const cited=tools.some(m=>JSON.parse(m.text).records.some(r=>r.url &&
      result.text?.includes('['+r.sha256.slice(0,8)+':'+r.page+']')));
    const restored=!!result.text && saved.activeThreadId===threadId && saved.messages?.at(-1)?.text===result.text;
    console.log('Cornwall check '+JSON.stringify({lookup:tools.some(t=>t.toolName==='get_service_schedule'),cited,restored}));
    return cited && restored;
  } finally {
    await app.close();
    await rm(storeDir,{recursive:true,force:true});
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  if (!process.env.HABITAT_DATA_DIR || !process.env.HTTPS_PROXY || !process.execArgv.includes('--use-env-proxy'))
    throw new Error('Use the managed Gaia terminal with --use-env-proxy');
  const passed = await checkAsk(resolve(process.argv[2]),fetch,join(process.env.HABITAT_DATA_DIR,'dispatch/civic'));
  if (!passed) process.exitCode=1;
}
