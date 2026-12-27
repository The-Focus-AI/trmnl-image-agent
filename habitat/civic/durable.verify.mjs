import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { createFrontDoorRuntime } from '../../../habitats-agent/src/frontdoor.ts';
import * as pi from '../../../habitats-agent/node_modules/@earendil-works/pi-ai/dist/index.js';
import { installCivicTools } from './chat.mjs';
import { civicToolDefinitions, createCivicTools } from './tools.mjs';

// Exercise the same handler as the browser without opening a socket or a local user database.
const headers = {'content-type':'application/json', 'x-frontdoor-session':'civic-test'};
async function post(door, path, body) {
  const url = new URL(path, 'http://localhost');
  const req = Readable.from([JSON.stringify(body)]);
  req.method = 'POST';
  req.headers = headers;
  let result;
  await door.handleRequest(req, {
    writeHead(status) { assert.equal(status, 200); },
    end(body) { result = JSON.parse(body); },
  }, url.pathname, url);
  return result;
}

const chat = (door, text, threadId) => post(door, '/_agent/chat', {text, threadId});

async function frontDoor(t) {
  const provider = pi.fauxProvider({tokensPerSecond:10000});
  const models = pi.createModels();
  models.setProvider(provider.provider);
  const model = provider.getModel();
  const door = await createFrontDoorRuntime({
    habitatId:'civic-test', habitatName:'Ask Cornwall', habitatDescription:'Town records',
    workspaceDir:import.meta.dirname, storeDir:import.meta.dirname, dataDir:import.meta.dirname,
    inMemory:true, models, defaultModel:{provider:model.provider, modelId:model.id},
    titleModel:'default', mycelUrl:'', mycelApiKey:'', proxyFetch:()=>assert.fail('Unexpected network request'),
  });
  t.after(()=>door.close());
  return {door,provider};
}

test('the native front door executes a civic tool and sends its result and all turns back to the model', async t => {
  const {door,provider} = await frontDoor(t);
  let now = new Date('2027-01-01T04:59:00Z');
  const calls = [], requests = [];
  const name = 'get_case_history', args = {reference:'IWA-698'};
  const url = 'https://www.cornwallct.gov/example', excerpt = 'Motion carried unanimously.';
  const tools = createCivicTools({
    listing:[{board:'Inland Wetlands', kind:'minutes', date:'2026-03-09', pages:['IWA-698',excerpt],
      url, sha256:'a'.repeat(64), format:'pdf'}],
    docket:[{url, reference:args.reference, locator:2, disposition:'Approved', excerpt}],
  });
  installCivicTools(door.agent, async (tool, input) => {
    calls.push([tool,input]);
    return tools[tool](input);
  }, () => now);

  // Only the model is scripted. Habitat owns the conversation and dispatches the tool.
  provider.setResponses([
    pi.fauxAssistantMessage(pi.fauxToolCall(name,args), {stopReason:'toolUse'}),
    pi.fauxAssistantMessage('The motion carried [aaaaaaaa:2].'),
    pi.fauxAssistantMessage('It was unanimous.'),
    pi.fauxAssistantMessage('The case was IWA-698.'),
  ].map(reply => context => { requests.push(context.messages); return reply; }));

  const first = await chat(door,'What happened to IWA-698?');
  assert.deepEqual(calls, [[name,args]]);
  assert.deepEqual(pi.getCurrentTools(requests[0]).map(tool=>tool.name), civicToolDefinitions.map(tool=>tool.name));
  assert.deepEqual(first.messages.map(m=>m.role), ['user','assistant','tool','assistant']);
  const [,call,result,answer] = first.messages;
  assert.equal(call.calls[0].name, name);
  assert.equal(result.callId, call.calls[0].id);
  assert.equal(result.toolName, name);
  assert.match(result.text, /Motion carried unanimously/);
  assert.equal(JSON.parse(result.text).records[0].citation, '[aaaaaaaa:2]');
  assert.equal(answer.text, first.text);
  assert.equal(first.text, 'The motion carried [aaaaaaaa:2].');
  assert.equal(requests[1].at(-1).role, 'toolResult');

  await chat(door,'Was that unanimous?',first.threadId);
  now = new Date('2027-01-01T05:01:00Z');
  const third = await chat(door,'Which case did I originally ask about?',first.threadId);
  assert.equal(requests.length, 4);
  const history = requests[3].filter(m=>m.role!=='system');
  assert.deepEqual(history.map(m=>m.role), ['user','assistant','toolResult','assistant','user','assistant','user']);
  assert.equal(pi.contentText(history[0].content), first.messages[0].text);
  assert.equal(pi.contentText(history[2].content), result.text);
  assert.equal(pi.contentText(history[3].content), first.text);
  assert.match(pi.getCurrentSystemPrompt(requests[0]), /Thursday, December 31, 2026/);
  assert.match(pi.getCurrentSystemPrompt(requests[3]), /Friday, January 1, 2027/);
  assert.deepEqual((await door.getThreadMessages(first.threadId)).messages, third.messages);
});

test('the front door streams a civic lookup before the answer on a new thread', async t => {
  const {door,provider} = await frontDoor(t);
  const tools = createCivicTools({listing:[]});
  installCivicTools(door.agent, (name, args) => tools[name](args));
  const name = 'get_case_history';
  provider.setResponses([
    pi.fauxAssistantMessage(pi.fauxToolCall(name,{reference:'IWA-698'}), {stopReason:'toolUse'}),
    pi.fauxAssistantMessage('I found no matching records.'),
    pi.fauxAssistantMessage('IWA-698.'),
  ]);
  const {threadId} = await post(door,'/_agent/threads',{});
  const url = new URL('http://localhost/_agent/chat/stream?threadId='+encodeURIComponent(threadId));
  const req = Object.assign(Readable.from([]), {method:'GET',headers});
  const events = [];
  await door.handleRequest(req, {
    writeHead(status, fields) {
      assert.equal(status,200);
      assert.match(fields['content-type'],/^text\/event-stream/);
    },
    write(frame) {
      if (frame.startsWith(':')) return;
      const [,type,body] = frame.match(/^event: (\w+)\ndata: (.+)/);
      events.push({type,...JSON.parse(body)});
    },
    end() {},
  }, url.pathname, url);
  assert.equal(events[0].type,'ready');
  const answer = await chat(door,'What happened to IWA-698?',threadId);
  const lookup = events.find(e=>e.type==='tools' && e.tools.some(tool=>tool.name===name));
  assert.ok(lookup);
  assert.equal(lookup.tools[0].callId,answer.messages[1].calls[0].id);
  // A tool and the subsequent answer can have separate run IDs.
  const deltas = events.filter(e=>e.type==='delta');
  assert.ok(events.indexOf(lookup)<events.indexOf(deltas[0]));
  assert.equal(deltas.at(-1).fullText,answer.text);
  const followup = await chat(door,'What was that case?',threadId);
  req.destroy();
  assert.ok(events.every(e=>e.threadId===threadId));
  assert.equal(events.findLast(e=>e.type==='delta').fullText,followup.text);
});
