import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as pi from '../../../habitats-agent/node_modules/@earendil-works/pi-ai/dist/index.js';
import { openAICompletionsApi } from '../../../habitats-agent/node_modules/@earendil-works/pi-ai/dist/api/openai-completions.lazy.js';
import { mycelFetch, registerMycel } from './mycel.mjs';
import { civicToolDefinitions } from './tools.mjs';

const id='qwen4-35b-a3b';
const messages=[{role:'system',content:'Civic records'}, {role:'user',content:'Look up the schedule.'},
  {role:'assistant',tool_calls:[{id:'a1',type:'function',function:{name:'get_service_schedule',arguments:'{}'}}]},
  {role:'tool',tool_call_id:'a1',content:'Sunday mornings.'}];
const tools=[{type:'function',function:{name:'get_service_schedule',parameters:{type:'object'}}}];
const send=proxyFetch=>mycelFetch(proxyFetch,'https://mycel.thefocus.ai/v1/chat/completions',{
  method:'POST',body:JSON.stringify({model:id,stream:true,messages,tools}),headers:{Authorization:'unused'},
});
const chat='/v1/chat/completions';
const grants='/api/introspect/models';
const catalog='/v1/models';

function fixture() {
  const entry={id,status:'available',capabilities:['chat','streaming','tool-calling'],guarantees:['free-gpu','on-premise'],
    pricing:{prompt:0,completion:0}};
  const offer={id,supplierId:'thor',pricing:{retailPromptPerMillion:0,retailCompletionPerMillion:0}};
  const responses={
    [catalog]:{data:[entry]},
    [grants]:{models:[offer]},
    [chat]:new Response('data: [DONE]'),
  };
  const calls=[];
  async function proxyFetch(url,options) {
    const {origin,pathname}=new URL(url);
    calls.push({origin,pathname,...options});
    const body=responses[pathname];
    if(body instanceof Error) throw body;
    return body instanceof Response ? body : Response.json(body);
  }
  return {entry,offer,responses,calls,proxyFetch};
}

test('the proxy gets the exact free model and both guarantees, with no local credentials', async () => {
  const {calls,proxyFetch}=fixture();
  assert.equal(await (await send(proxyFetch)).text(),'data: [DONE]');
  assert.equal(calls.length,3);
  for(const call of calls) {
    assert.equal(call.origin,'https://mycel.thefocus.ai');
    assert.equal(call.redirect,'error');
    assert.equal(call.headers['X-Mycel-End-User'],'cornwall-dispatch');
    assert.ok(!new Headers(call.headers).has('Authorization'));
    assert.ok(call.signal instanceof AbortSignal);
  }
  assert.deepEqual(calls.slice(0,2).map(c=>c.pathname).sort(),[grants,catalog]);
  assert.ok(calls.slice(0,2).every(c=>!c.body));
  const request=calls[2];
  assert.equal(request.pathname,chat);
  assert.equal(request.method,'POST');
  assert.equal(request.headers['Content-Type'],'application/json');
  assert.equal(request.headers['X-Exchange-Require-Guarantee'],'free-gpu,on-premise');
  const body=JSON.parse(request.body);
  assert.equal(body.model,id);
  assert.deepEqual(body.messages,messages);
  assert.deepEqual(body.tools,tools);
  assert.equal(body.stream,true);
  assert.equal(request.headers['X-Exchange-Require-Capability'],'chat,streaming,tool-calling');
  assert.equal(body.chat_template_kwargs.enable_thinking,false);
});

test('the native Pi provider exposes the tools to Qwen and decodes streamed function calls', async () => {
  const f=fixture();
  const models=pi.createModels();
  registerMycel(models,pi,openAICompletionsApi(),()=>f.proxyFetch);
  const name='get_permit_totals';
  const chunk=(delta,finish_reason=null)=>'data: '+JSON.stringify({
    id:'example',object:'chat.completion.chunk',model:id,choices:[{index:0,delta,finish_reason}],
  })+'\n\n';
  f.responses[chat]=new Response(
    chunk({role:'assistant',tool_calls:[{index:0,id:'a1',type:'function',function:{name,arguments:'{"category":'}}]})+
    chunk({tool_calls:[{index:0,function:{arguments:'"generators"}'}}]},'tool_calls')+
    'data: [DONE]\n\n',{headers:{'content-type':'text/event-stream'}});
  const result=await models.completeSimple(models.getModel('mycel',id),{messages:[
    {role:'system',content:'Use the archive.',toolsAdded:civicToolDefinitions,timestamp:1},
    {role:'user',content:'How many generator permits?',timestamp:2},
  ]});
  const body=JSON.parse(f.calls.at(-1).body);
  assert.deepEqual(body.tools.map(t=>t.function.name),civicToolDefinitions.map(t=>t.name));
  assert.equal(body.messages[0].content,'Use the archive.');
  assert.equal(result.stopReason,'toolUse');
  const call=result.content.find(c=>c.type==='toolCall');
  assert.equal(call.name,name);
  assert.equal(call.id,'a1');
  assert.deepEqual(call.arguments,{category:'generators'});
});

test('missing, ambiguous or paid offers never send a chat or try an alternative', async () => {
  for(const [name,mutate] of Object.entries({
    'other catalog model':({entry})=>entry.id+='-other',
    'other grant model':({offer})=>offer.id+='-other',
    'other supplier':({offer})=>offer.supplierId='alternate',
    'duplicate model':({responses,entry})=>responses[catalog].data.push(entry),
    'ambiguous grant':({responses,offer})=>responses[grants].models.push({...offer,supplierId:'alternate'}),
    'unavailable':({entry})=>entry.status='offline',
    'no tools':({entry})=>entry.capabilities=['chat','streaming'],
    'no streaming':({entry})=>entry.capabilities=['chat','tool-calling'],
    'no chat':({entry})=>entry.capabilities=[],
    'no free gpu':({entry})=>entry.guarantees=['on-premise'],
    'no on-premise':({entry})=>entry.guarantees=['free-gpu'],
    'public prompt cost':({entry})=>entry.pricing.prompt=0.01,
    'public completion cost':({entry})=>entry.pricing.completion=0.01,
    'retail prompt cost':({offer})=>offer.pricing.retailPromptPerMillion=0.01,
    'retail completion cost':({offer})=>offer.pricing.retailCompletionPerMillion=0.01,
    'unknown public price':({entry})=>delete entry.pricing,
    'unknown buyer price':({offer})=>delete offer.pricing,
  })) {
    const f=fixture();
    mutate(f);
    await assert.rejects(send(f.proxyFetch),{code:'MYCEL_NO_FREE_THOR'},name);
    assert.ok(f.calls.every(c=>[grants,catalog].includes(c.pathname)&&!c.body),name);
  }
});

test('no alternate host, model, or non-streaming requests reach the proxy', async()=>{
  const f=fixture();
  const url='https://mycel.thefocus.ai/v1/chat/completions';
  for(const [target,model,stream] of [['https://example.org',id,true],[url,'other',true],[url,id,false]]) {
    await assert.rejects(mycelFetch(f.proxyFetch,target,{method:'POST',body:JSON.stringify({model,stream})}));
  }
  assert.equal(f.calls.length,0);
});

test('a failed price check or chat request stops without leaking upstream diagnostics or retrying', async () => {
  for(const path of [catalog,grants,chat]) {
    for(const failure of [new Error('private upstream detail'),new Response('private upstream detail',{status:503})]) {
      const {calls,proxyFetch,responses}=fixture();
      responses[path]=failure;
      await assert.rejects(send(proxyFetch),error=>!String(error).includes('private upstream detail'));
      assert.equal(calls.filter(c=>c.pathname===chat).length,path===chat ? 1 : 0);
      assert.equal(calls.filter(c=>c.pathname===path).length,1);
    }
  }
});
