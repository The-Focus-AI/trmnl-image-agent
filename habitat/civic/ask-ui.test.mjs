import { afterEach, expect, it, vi } from 'vitest';

const api = '/api/dispatch/ask-cornwall/';
const state = {account:'reader-one',activeThreadId:'one',messages:[{role:'user',text:'My question'}]};

// Exercise the browser script without a live account, network or model.
async function open(initial = state, local = false) {
  const nodes = {};
  const find = key => nodes[key] ??= node();
  function node() {
    return {
      classList:{toggle(){},add(){},remove(){}}, children:[], value:'',
      get childElementCount(){return this.children.length;},
      setAttribute(){}, remove(){}, focus(){}, scrollIntoView(){}, reset(){},
      querySelector:find,
      append(...items) {this.children.push(...items);},
      replaceChildren(...items) {this.children=items;},
    };
  }
  const document = Object.assign(new EventTarget(),{
    body:node(),getElementById:find,querySelector:find,querySelectorAll:()=>[],
    createElement:node,createDocumentFragment:node,hidden:false,
  });
  const route = {pathname:local ? '/ask-cornwall' : api,reload:vi.fn()};
  const fetch = vi.fn().mockResolvedValueOnce(Response.json(initial));
  const storage = {getItem:vi.fn(()=>'one'),setItem:vi.fn(),removeItem:vi.fn()};
  vi.stubGlobal('document',document);
  vi.stubGlobal('window',new EventTarget());
  vi.stubGlobal('location',route);
  vi.stubGlobal('sessionStorage',storage);
  vi.stubGlobal('fetch',fetch);
  await import('./ask.js');
  return {fetch,storage,route,...nodes};
}
afterEach(()=>{
  vi.unstubAllGlobals();
  vi.resetModules();
});

it('uses only account-bound managed requests and creates an empty thread on reset',async()=>{
  const ui=await open();
  expect(ui.storage.getItem).not.toHaveBeenCalled();
  expect(ui.fetch).toHaveBeenCalledWith(api+'state',expect.objectContaining({cache:'no-store'}));
  expect(ui.records.href).toBe('/api/dispatch/town-records/');
  expect(ui.prompt.href).toBe(api+'prompt');
  ui.fetch.mockResolvedValueOnce(Response.json({threadId:'two'}));
  await ui.reset.onclick();
  expect(ui.fetch).toHaveBeenCalledWith(api+'threads',expect.objectContaining({
    headers:expect.objectContaining({'X-Cornwall-Account':'reader-one'}),
  }));
  ui.textarea.value='What time is it?';
  ui.fetch.mockResolvedValueOnce(new Response('',{status:403}));
  await ui.form.onsubmit({preventDefault(){}});
  expect(ui.fetch).toHaveBeenCalledWith(api+'chat',expect.objectContaining({
    body:JSON.stringify({text:'What time is it?',threadId:'two'}),
    headers:expect.objectContaining({'X-Cornwall-Account':'reader-one'}),
  }));
  expect(ui.main.hidden).toBe(true);
  expect(ui.textarea.value).toBe('');
  expect(ui.session.children.at(-1).href).toBe('/ask-cornwall');
  expect(ui.storage.setItem).not.toHaveBeenCalled();
});

it('resumes only a selected chat for the signed-in account and clears titles on sign-out',async()=>{
  const threads=[{id:'one',title:'My question'},{id:'two',title:'Other question'}];
  const ui=await open({...state,threads});
  expect(ui.history.hidden).toBe(false);
  expect(ui.history.children.map(item=>item.textContent)).toEqual(['Previous chats','Other question']);
  ui.history.value='two';
  ui.fetch.mockResolvedValueOnce(Response.json({
    ...state,threads,activeThreadId:'two',messages:[{role:'user',text:'Other question'}],
  }));
  await ui.history.onchange();
  expect(ui.fetch.mock.calls.at(-1)[0]).toBe(api+'state?threadId=two');
  expect(JSON.stringify(ui.conversation)).toContain('Other question');
  expect(JSON.stringify(ui.conversation)).not.toContain('My question');
  ui.history.value='one';
  ui.fetch.mockResolvedValueOnce(Response.json({...state,account:'reader-two'}));
  await ui.history.onchange();
  expect(ui.history.children).toEqual([]);
  expect(ui.main.hidden).toBe(true);
  expect(JSON.stringify(ui.conversation)).not.toContain('My question');
});

it('streams lookup progress and links citations to the original public PDF',async()=>{
  const ui=await open();
  let stream;
  class Source extends EventTarget {
    constructor(url) {super();stream=this;this.url=url;}
    close(){this.closed=true;}
  }
  window.EventSource=Source;
  vi.stubGlobal('EventSource',Source);
  const result=Promise.withResolvers();
  ui.fetch.mockReturnValueOnce(result.promise);
  ui.textarea.value='How many generators?';
  const done=ui.form.onsubmit({preventDefault(){}});
  expect(stream.url).toBe(api+'chat/stream?threadId=one');
  stream.dispatchEvent(new Event('ready'));
  const name='get_permit_totals';
  stream.dispatchEvent(new MessageEvent('tools',{data:JSON.stringify({threadId:'one',tools:[{callId:'x',name}]})}));
  expect(JSON.stringify(ui.conversation)).toContain('Checking permit totals');
  stream.dispatchEvent(new MessageEvent('delta',{data:JSON.stringify({threadId:'two',fullText:'Other chat data '})}));
  expect(JSON.stringify(ui.conversation)).not.toContain('Other chat data');
  stream.dispatchEvent(new MessageEvent('delta',{data:JSON.stringify({threadId:'one',fullText:'Two generators '})}));
  expect(JSON.stringify(ui.conversation)).toContain('Two generators');
  const text='Two [aaaaaaaa:2].';
  const records=[{sha256:'a'.repeat(64),page:2,format:'pdf',url:'https://example.org/report.pdf',title:'Report'}];
  result.resolve(Response.json({threadId:'one',text,messages:[
    {role:'user',text:'How many generators?'},{role:'assistant',calls:[{name,id:'x'}]},
    {role:'tool',toolName:name,callId:'x',text:JSON.stringify({records})},{role:'assistant',text},
  ]}));
  await done;
  expect(stream.closed).toBe(true);
  expect(JSON.stringify(ui.conversation)).toContain('https://example.org/report.pdf#page=2');
  expect(JSON.stringify(ui.conversation)).not.toContain('/town-records/original/');
});

it('clears the previous account on tab return or browser history restore',async()=>{
  const ui=await open();
  expect(JSON.stringify(ui.conversation)).toContain('My question');
  ui.textarea.value='Private draft';
  document.hidden=true;
  document.dispatchEvent(new Event('visibilitychange'));
  expect(ui.main.inert).toBe(true);
  ui.fetch.mockResolvedValueOnce(Response.json({...state,account:'reader-two'}));
  document.hidden=false;
  document.dispatchEvent(new Event('visibilitychange'));
  await vi.waitFor(()=>expect(ui.route.reload).toHaveBeenCalledOnce());
  expect(JSON.stringify(ui.conversation)).not.toContain('My question');
  expect(ui.textarea.value).toBe('');
  window.dispatchEvent(new Event('pagehide'));
  window.dispatchEvent(Object.assign(new Event('pageshow'),{persisted:true}));
  expect(ui.route.reload).toHaveBeenCalledTimes(2);
});

it('retains the local front door and tab-specific thread on loopback',async()=>{
  const ui=await open(state,true);
  expect(ui.storage.getItem).toHaveBeenCalledWith('cornwall.chat.thread');
  expect(ui.fetch.mock.calls[0][0]).toBe('/_agent/state?threadId=one');
  await ui.reset.onclick();
  expect(ui.storage.removeItem).toHaveBeenCalledWith('cornwall.chat.thread');
  expect(ui.fetch).toHaveBeenCalledOnce();
});
