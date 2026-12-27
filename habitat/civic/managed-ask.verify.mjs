import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { openCivicRuntime } from '../plugin.mjs';
import { managedAsk } from './managed-ask.mjs';
import { model } from './mycel.mjs';

const worker = process.env.CORNWALL_TEST_WORKER || resolve(import.meta.dirname,
  '../../../habitats-gaia/packages/gaia-node/src/managed-agent-worker.ts');
const base = '/api/dispatch/ask-cornwall/';
const identity = id => ({
  'x-gaia-user-id':id, 'x-gaia-surface':'shell', 'x-gaia-agent-access':'viewer',
  'x-gaia-habitat-id':'cornwall-dispatch', 'x-gaia-auth-method':'session',
  'x-frontdoor-session':'sameBrowser', cookie:'frontdoor_session=sameBrowser',
  'content-type':'application/json', origin:'https://cornwall-dispatch.gaia.thefocus.ai',
});
function send(app,headers,path,body) {
  const req = Object.assign(Readable.from(body ? [JSON.stringify(body)] : []),
    {method:body?'POST':'GET',headers,url:path.startsWith('/')?path:base+path});
  const res = Object.assign(new EventEmitter(),{
    raw:'', writeHead(code,headers) { this.status=code; this.headers=headers; this.headersSent=true; return this; },
    write(bytes) { this.raw+=bytes; this.emit('chunk'); return true; },
    end(bytes) { if (bytes) this.write(bytes); this.writableEnded=true; this.emit('close'); },
    getJson() { return JSON.parse(this.raw); },
  });
  res.done = app.handle(req,res);
  return res;
}
async function request(...args) {
  const res=send(...args);
  assert(await res.done);
  assert.match(res.headers['Cache-Control'],/no-store/);
  return res;
}

test('Ask requires a personal Gaia session and the right shell surface before accessing storage', async () => {
  const app = managedAsk({storeDir:'unused',open:()=>assert.fail()});
  const h = identity('first');
  for (const bad of [{},...[
    {'x-gaia-user-id':''},{'x-gaia-user-id':'../../data'},{'x-gaia-user-id':'operator'},
    {'x-gaia-auth-method':'operator'},{'x-gaia-auth-method':'agent-token'},{'x-gaia-auth-method':'jwt'},
    {'x-gaia-agent-access':'token'},{'x-gaia-agent-access':'public'},{'x-gaia-surface':'frontdoor'},
    {'x-gaia-habitat-id':'elsewhere'},
  ].map(part=>({...h,...part}))]) {
    for(const path of ['','ask.js','prompt','state','chat/stream?threadId=guess','threads','chat']) {
      assert.equal((await request(app,bad,path)).status,403);
    }
  }
  assert.equal((await request(app,h,'threads',{})).status,403);
  assert.match((await request(app,h,'/ask-cornwall')).raw,/url=\/api\/dispatch\/ask-cornwall\//);
  assert.match((await request(app,h,'')).raw,/src="\/api\/dispatch\/ask-cornwall\/ask.js"/);
  assert.equal((await request(app,h,'attachments')).status,404);
  assert.equal((await request(app,h,'chat/abort',{})).status,404);
  assert.equal(await send(app,h,'/_agent/state').done,false);
});

// Use the installed native Gaia runtime, SQLite, Pi tool calls and SSE.
// Only the upstream model and one civic record are fixtures.
test('two users on one browser have separate durable history, tools, streams and inference contexts', {timeout:30000}, async t => {
  const dir = await mkdtemp(join(tmpdir(),'cornwall-ask-'));
  const calls=[];
  const proxy = async (uri,init) => {
    if (uri.endsWith('/api/introspect/models')) return Response.json({models:[{id:model,supplierId:'thor',
      pricing:{retailPromptPerMillion:0,retailCompletionPerMillion:0}}]});
    if (uri.endsWith('/v1/models')) return Response.json({data:[{id:model,status:'available',
      capabilities:['chat','streaming','tool-calling'],guarantees:['free-gpu','on-premise'],pricing:{prompt:0,completion:0}}]});
    assert(uri.endsWith('/v1/chat/completions'));
    const {messages,tools}=JSON.parse(init.body);
    assert.equal(tools.length,5);
    const endUser = init.headers['X-Mycel-End-User'];
    calls.push({endUser,messages});
    const last=messages.at(-1);
    const useTool=last.role==='user' && last.content.includes('willow');
    const delta = useTool ? {tool_calls:[{index:0,id:'call1',type:'function',
      function:{name:'get_case_history',arguments:'{"reference":"IWA-698"}'}}]} :
      {content:last.role==='tool'?'Motion carried [aaaaaaaa:2].':'Second private answer.'};
    const chunk={id:'test',model,object:'chat.completion.chunk',
      choices:[{index:0,delta:{role:'assistant',...delta},finish_reason:useTool?'tool_calls':'stop'}]};
    return new Response('data: '+JSON.stringify(chunk)+'\n\ndata: [DONE]\n\n',{headers:{'Content-Type':'text/event-stream'}});
  };
  const open=await openCivicRuntime(worker,proxy,async () => [
    {sha256:'a'.repeat(64),page:2,url:'https://cornwallct.gov/minutes.pdf',title:'Minutes',format:'pdf',excerpt:'Private details'},
  ]);
  let app=managedAsk({storeDir:dir,open});
  t.after(async()=>{await app.close();await rm(dir,{recursive:true,force:true});});
  const a=identity('account-A'), b=identity('account-B');
  const json=async (h,path,body)=>{
    const r=await request(app,h,path,body);
    assert.equal(r.status,200,r.raw.slice(0,100));
    return r.getJson();
  };
  for(const h of [a,b]){
    const state=await json(h,'state');
    assert.equal(state.activeThreadId,null);
    h['x-cornwall-account']=state.account;
  }
  const [first,second]=await Promise.all([json(a,'threads',{}),json(b,'threads',{})]);
  assert.notEqual(first.threadId,second.threadId);
  const id=first.threadId;
  const payload={threadId:id,text:'willow question'};
  for(const [path,body] of [['state?threadId='+id],['chat/stream?threadId='+id],['chat',payload]]) {
    assert.equal((await request(app,b,path,body)).status,404);
  }
  for(const h of [{...b,'x-cornwall-account':first.account},{...a,origin:'https://other.example'},
    {...a,'sec-fetch-site':'cross-site'}]) assert.equal((await request(app,h,'chat',payload)).status,403);
  assert.equal((await request(app,a,'chat',{...payload,attachments:[{}]})).status,400);
  assert.equal(calls.length,0);
  const stream=send(app,a,'chat/stream?threadId='+id);
  await new Promise(resolve=>stream.once('chunk',resolve));
  assert.match(stream.raw,/event: ready/);
  const [one,two]=await Promise.all([json(a,'chat',payload),json(b,'chat',{threadId:second.threadId,text:'maple question'})]);
  stream.end();
  await stream.done;
  assert.match(stream.raw,/event: tools/);
  assert.match(stream.raw,/event: delta/);
  assert.doesNotMatch(stream.raw,/committed|thinking|maple|Private details|arguments/);
  assert.equal(one.text,'Motion carried [aaaaaaaa:2].');
  assert.match(one.messages[2].text,/minutes\.pdf/);
  assert.doesNotMatch(JSON.stringify(one),/Private details|maple|arguments/);
  assert.equal(two.text,'Second private answer.');
  assert.doesNotMatch(JSON.stringify(two),/willow|Motion carried/);
  assert.equal(new Set(calls.map(c=>c.endUser)).size,2);
  for(const call of calls) {
    assert.match(call.endUser,/^ask-[0-9a-f]+$/);
    const s=JSON.stringify(call.messages);
    assert(!s.includes('account-A') && !s.includes('account-B') && !(s.includes('maple')&&s.includes('willow')));
  }
  const next=await json(a,'threads',{});
  assert.equal(next.threads.length,2);
  assert.equal((await json(b,'state')).threads.length,1);
  await app.close();
  app=managedAsk({storeDir:dir,open});
  assert.equal((await json(a,'state')).activeThreadId,next.threadId);
  assert.deepEqual((await json(a,'state?threadId='+id)).messages,one.messages);
  assert.equal((await request(app,b,'state?threadId='+id)).status,404);
  assert.deepEqual((await json(b,'state')).messages,two.messages);
  const dirs=await readdir(dir);
  assert.equal(dirs.length,2);
  for(const name of dirs) {
    assert.match(name,/^[0-9a-f]{64}$/);
    assert.equal((await stat(join(dir,name))).mode&0o777,0o700);
    assert.ok((await stat(join(dir,name,'frontdoor.sqlite'))).size);
  }
});
