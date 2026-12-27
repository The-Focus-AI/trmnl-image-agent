import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { hash } from '../warehouse/provenance.mjs';
import { civicPrompt, installCivicTools } from './chat.mjs';
import { model, registerMycel } from './mycel.mjs';

const base = '/api/dispatch/ask-cornwall/';
const origin = 'https://cornwall-dispatch.gaia.thefocus.ai';
const login = 'https://gaia.thefocus.ai/login?redirect=' + encodeURIComponent(origin + '/ask-cornwall');
const privateHeaders = {
  'Cache-Control': 'private, no-store, no-transform',
  'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
};

// Gaia removes incoming x-gaia-* headers and adds these after checking the
// personal session. Operator and app credentials have no individual owner.
function owner(h) {
  const user = h['x-gaia-user-id'];
  if (h['x-gaia-habitat-id'] !== 'cornwall-dispatch' || h['x-gaia-auth-method'] !== 'session' ||
      !['admin','editor','viewer'].includes(h['x-gaia-agent-access']) ||
      typeof user !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(user) || user === 'operator') return;
  return hash('cornwall-dispatch/ask/' + user);
}

// Each private runtime owns its own SQLite database and thread metadata. It
// never registers with the shell's shared history browser or /_agent routes.
export function civicRuntime({ createFrontDoorRuntime, pi, completions, proxyFetch, invoke }) {
  return async (dir, account) => {
    const models = pi.createModels();
    // The default shell traces query uses the shared Habitat ID. Attribute
    // private calls separately without sending a Gaia ID or email to Mycel.
    registerMycel(models, pi, completions, () => proxyFetch, 'ask-' + hash(account).slice(0,32));
    const door = await createFrontDoorRuntime({
      habitatId:'cornwall-dispatch-ask', habitatName:'Ask Cornwall', habitatDescription:'Cornwall town records',
      workspaceDir:dir, dataDir:dir, storeDir:dir, models, defaultModel:{provider:'mycel',modelId:model},
      titleModel:'default', mycelUrl:'', mycelApiKey:'', proxyFetch,
    });
    installCivicTools(door.agent, invoke);
    return door;
  };
}

async function parse(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += Buffer.byteLength(chunk);
    if (size > 4096) return;
    chunks.push(Buffer.from(chunk));
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString());
    if (body && typeof body === 'object' && !Array.isArray(body)) return body;
  } catch { /* invalid JSON */ }
}

// The browser needs verified citation metadata and lookup names only.
function transcript(messages) {
  return messages.map(({role, text, calls, toolName, callId, isError}) => {
    if (role === 'tool') {
      let records = [];
      if (!isError) {
        try {
          records = JSON.parse(text).records.map(({sha256,page,title,format,url}) =>
            ({sha256,page,title,format,url}));
        } catch { isError = true; }
      }
      return {role,toolName,callId,isError,text:JSON.stringify({records})};
    }
    return {role, text, calls:calls?.map(({id,name}) => ({id,name}))};
  });
}

// Thread numbers repeat in separate SQLite stores. Scope every visible ID,
// including stream subscriptions, before resolving it in the owner's store.
function reference(account, id) {
  return hash(account + '/' + id);
}

function request(account, path, body) {
  const req = Readable.from(body ? [JSON.stringify(body)] : []);
  // Never forward the browser's cookie, session selector, user data or attachments.
  return Object.assign(req, {
    url:'/_agent/' + path, method:body ? 'POST' : 'GET',
    headers:{'content-type':'application/json','x-frontdoor-session':account},
  });
}

async function nativeJson(door, account, path, id, body) {
  const req = request(account,path,body);
  const url = new URL(req.url, origin);
  if (id) url.searchParams.set('threadId',id);
  let status, data;
  await door.handleRequest(req, {
    writeHead(code) { status = code; },
    end(bytes) { if (status === 200) data = JSON.parse(bytes); },
  }, url.pathname, url);
  if (!data) throw new Error('Chat request failed');
  return data;
}

// Only forward the progress indicators and answer text. Native events also
// contain reasoning, committed entries and tool arguments.
async function stream(door, account, id, res) {
  const req = request(account,'chat/stream');
  const url = new URL(req.url, origin);
  url.searchParams.set('threadId',id);
  const threadId = reference(account,id);
  const stop = () => req.destroy();
  res.once('close',stop);
  const timeout = setTimeout(stop, 5 * 60_000);
  timeout.unref();
  const output = {
    get writableEnded() { return res.writableEnded; },
    get destroyed() { return res.destroyed; },
    writeHead(code) {
      if (code !== 200) throw new Error('Stream unavailable');
      res.writeHead(200, {...privateHeaders, 'Content-Type':'text/event-stream', 'X-Accel-Buffering':'no'});
    },
    write(frame) {
      if (frame.startsWith(':')) return res.write(': keepalive\n\n');
      const match = /^event: (ready|tools|delta)\ndata: (.+)/.exec(frame);
      if (!match) return;
      const [,type,json] = match;
      const data = JSON.parse(json);
      if (String(data.threadId) !== id) return;
      const event = {threadId};
      if (type === 'tools') event.tools = data.tools.map(({name,callId}) => ({name,callId}));
      if (type === 'delta') event.fullText = data.fullText;
      return res.write('event: ' + type + '\ndata: ' + JSON.stringify(event) + '\n\n');
    },
    end() { if (!res.writableEnded) res.end(); },
  };
  try {
    await door.handleRequest(req, output, url.pathname, url);
    if (!res.destroyed && !res.writableEnded) await new Promise(done => res.once('close',done));
  } finally {
    clearTimeout(timeout);
    res.off('close',stop);
    stop();
  }
}

export function managedAsk({storeDir, open, idleMs = 5 * 60_000}) {
  const users = new Map();
  let stopped = false;
  async function acquire(account) {
    let user = users.get(account);
    if (user?.closing) {
      await user.closing;
      return acquire(account);
    }
    if (stopped) throw new Error('Chat is closing');
    if (!user) {
      const dir = join(storeDir, account);
      const runtime = mkdir(dir,{recursive:true,mode:0o700}).then(() => open(dir,account));
      user = {runtime,active:0,writing:false};
      users.set(account,user);
    }
    clearTimeout(user.timer);
    user.active++;
    return user;
  }
  function retire(account,user) {
    return user.closing ??= user.runtime.then(door => door.close()).catch(() => {})
      .finally(() => users.delete(account));
  }
  async function handle(req,res) {
    const url = new URL(req.url,origin);
    const entry = ['/ask-cornwall','/ask-cornwall/',base.slice(0,-1)].includes(url.pathname);
    if (!entry && !url.pathname.startsWith(base)) return false;
    const path = url.pathname.slice(base.length);
    const send = (status,body,type = 'application/json') => {
      if (!res.headersSent) res.writeHead(status, {...privateHeaders,'Content-Type':type+'; charset=utf-8'});
      res.end(req.method === 'HEAD' ? undefined : typeof body === 'string' ? body : JSON.stringify(body));
      return true;
    };
    const account = owner(req.headers);
    const read = req.method === 'GET' || req.method === 'HEAD';
    if (entry && read && account) return send(200,
      '<!doctype html><meta charset="utf-8"><title>Ask Cornwall</title><meta http-equiv="refresh" content="0;url='+base+'"><a href="'+base+'">Open Ask Cornwall</a>','text/html');
    if (!account || req.headers['x-gaia-surface'] !== 'shell') {
      if (read && (entry || !path)) return send(403,
        '<!doctype html><meta charset="utf-8"><title>Ask Cornwall</title><p>Ask Cornwall needs your personal Gaia account to keep your chats separate.</p><a href="'+login+'">Sign in to Gaia</a>', 'text/html');
      return send(403,{error:'Personal Gaia sign-in required'});
    }
    if (read && path === 'prompt') return send(200,civicPrompt(new Date()),'text/plain');
    if (read && (path === '' || path === 'ask.js')) {
      const file = await readFile(join(import.meta.dirname,path || 'ask.html'),'utf8');
      return path ? send(200,file,'text/javascript') :
        send(200,file.replace('src="/ask-cornwall.js"', 'src="'+base+'ask.js"'),'text/html');
    }
    const write = path === 'threads' || path === 'chat';
    if (!write && path !== 'state' && path !== 'chat/stream') return send(404,{error:'Unknown route'});
    if (req.method !== (write ? 'POST' : 'GET')) return send(405,{error:'Unsupported method'});
    const h = req.headers;
    if ((h['sec-fetch-site'] && h['sec-fetch-site'] !== 'same-origin' && h['sec-fetch-site'] !== 'none') ||
        (h.origin && h.origin !== origin) || (write && h['x-cornwall-account'] !== account))
      return send(403,{error:'Check your Gaia session'});
    let text, user, writing = false, heartbeat;
    let requested = url.searchParams.get('threadId');
    if (write) {
      if (h['content-type']?.split(';')[0] !== 'application/json') return send(415,{error:'Expected JSON'});
      const body = await parse(req);
      if (!body || Object.keys(body).some(k => path !== 'chat' || !['text','threadId'].includes(k)))
        return send(400,{error:'Invalid chat request'});
      if (path === 'chat') {
        text = typeof body.text === 'string' ? body.text.trim() : '';
        if (!text || text.length > 600) return send(400,{error:'Enter a question of up to 600 characters'});
        requested = body.threadId;
      }
    }
    const missing = () => send(404,{error:'Chat not found'});
    if ((path === 'chat' || path === 'chat/stream') && !requested) return missing();
    try {
      user = await acquire(account);
      if (write) {
        if (user.writing) return send(409,{error:'Wait for the current answer'});
        user.writing = writing = true;
      }
      const door = await user.runtime;
      const id = requested && door.listAllThreads(Infinity).find(t =>
        t.sessionId === account && reference(account,t.id) === requested)?.id;
      if (requested !== null && !id) return missing();
      if (path === 'chat/stream') {
        await stream(door,account,id,res);
        return true;
      }
      if (path === 'chat') {
        // Gaia limits time to response headers. Whitespace is valid before JSON.
        res.writeHead(200,{...privateHeaders,'Content-Type':'application/json; charset=utf-8'});
        res.write(' ');
        heartbeat = setInterval(() => { if (!res.destroyed) res.write(' '); },15000);
      }
      const result = await nativeJson(door,account,path,id,write ? (text ? {threadId:id,text} : {}) : undefined);
      const ref = value => value ? reference(account,value) : null;
      return send(200,{account, activeThreadId:ref(result.activeThreadId ?? result.threadId),
        threadId:ref(result.threadId), text:result.text, messages:transcript(result.messages),
        threads:result.threads.map(t=>({id:ref(t.id),title:t.title}))});
    } catch {
      return send(503,{error:'Ask Cornwall is unavailable'});
    } finally {
      clearInterval(heartbeat);
      if (user) {
        if (writing) user.writing = false;
        if (!--user.active && !stopped) {
          user.timer = setTimeout(() => retire(account,user), idleMs);
          user.timer.unref();
        }
      }
    }
  }
  return {handle, async close() {
    stopped = true;
    await Promise.all([...users].map(([account,user]) => {
      clearTimeout(user.timer);
      return retire(account,user);
    }));
  }};
}
