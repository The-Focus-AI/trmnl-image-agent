const form = document.querySelector('form');
const field = form.querySelector('textarea');
const submit = form.querySelector('button');
const reset = document.getElementById('reset');
const previous = document.getElementById('history');
const chat = document.getElementById('conversation');
const main = document.querySelector('main');
const session = document.getElementById('session');
const managed = location.pathname.startsWith('/api/dispatch/ask-cornwall');
const api = managed ? '/api/dispatch/ask-cornwall/' : '/_agent/';
if (managed) {
  document.getElementById('records').href = '/api/dispatch/town-records/';
  document.getElementById('prompt').href = api+'prompt';
}
document.getElementById('privacy').textContent = managed
  ? 'Habitat saves your chats under your Gaia account. Starting a new chat keeps the previous one.'
  : 'Habitat saves this chat on this computer.';
const initialPlaceholder = field.placeholder;
const sessionKey = 'cornwall.chat.thread';
// Only the loopback demo remembers its thread in the tab. Gaia chooses the
// signed-in reader's own thread on every fresh visit.
let threadId = managed ? undefined : sessionStorage.getItem(sessionKey) || undefined;
let account;
const lifetime = new AbortController();
const unavailable = 'Ask Cornwall couldn’t answer just now. Try again or browse the town records.';
const lookupNames = {
  search_town_records:'town records', get_case_history:'the case history',
  get_permit_totals:'permit totals', get_service_schedule:'the published schedule',
  read_record_page:'source pages',
};
const listFormat = new Intl.ListFormat('en');
function element(tag, text) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  return node;
}
function link(label, href) {
  const a = element('a',label);
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  return a;
}

// The durable tool result is the sole source of document links. A later answer
// may cite a record from any earlier turn, even without calling the tool again.
function collectSources(result, records) {
  let rows;
  try { rows = JSON.parse(result.text).records; } catch { return; }
  if (!Array.isArray(rows)) return;
  for (const row of rows) {
    if (!/^[a-f0-9]{64}$/.test(row.sha256) || !Number.isInteger(row.page) || row.page<1) continue;
    const key = '['+row.sha256.slice(0,8)+':'+row.page+']';
    const pdf = row.format==='pdf';
    const suffix = pdf ? '#page='+row.page : '';
    const title = row.title+(pdf?' · p. '+row.page:'');
    const original = /^https?:\/\//.test(row.url) ? row.url.split('#')[0]+suffix : null;
    // Only the local viewer can serve private copies of the original files.
    if (managed && !original) continue;
    const path = managed ? original : '/town-records/'+(pdf?'original/':'text/')+row.sha256+suffix;
    records.set(key,{title,path,original:managed ? null : original});
  }
}
function addAnswer(article, text, records) {
  const body = element('p');
  body.className = 'answer';
  const list = element('ol');
  const numbers = new Map();
  for (const part of text.split(/(\[[0-9a-f]{8}:\d+\])/gi)) {
    const key = part.toLowerCase();
    const source = records.get(key);
    if (!source) {
      body.append(/^\[[0-9a-f]{8}:\d+\]$/i.test(part)?'[unverified source]':part);
      continue;
    }
    if (!numbers.has(key)) {
      numbers.set(key,'['+(numbers.size+1)+']');
      const li = element('li');
      li.append(link(numbers.get(key)+' '+source.title,source.path));
      if (source.original) li.append(link('Original source ↗',source.original));
      list.append(li);
    }
    body.append(link(numbers.get(key),source.path));
  }
  article.append(body);
  if (list.childElementCount) article.append(list);
}
function render(messages) {
  const calls = new Map(), records = new Map();
  const turns = document.createDocumentFragment();
  let article, summary, checks;
  for (const m of messages) {
    if (m.role==='user') {
      calls.clear();
      article = element('article');
      checks = new Set();
      summary = element('p');
      summary.className = 'checks';
      summary.hidden = true;
      article.append(element('h2',m.text),summary);
      turns.append(article);
    } else if (article && m.role==='assistant') {
      for (const call of m.calls || []) calls.set(call.id,call);
      if (!m.calls?.length && m.text) addAnswer(article,m.text,records);
    } else if (article && m.role==='tool' && m.toolName===calls.get(m.callId)?.name &&
               Object.hasOwn(lookupNames,m.toolName)) {
      const label = lookupNames[m.toolName];
      checks.add(m.isError ? label+' (lookup failed)' : label);
      summary.textContent = 'Checked '+listFormat.format(checks);
      summary.hidden = false;
      if (!m.isError) collectSources(m,records);
    }
  }
  chat.replaceChildren(turns);
  reset.hidden = !article;
  document.body.classList.toggle('started',!!article);
  field.placeholder = article ? 'Ask a follow-up…' : initialPlaceholder;
  return article;
}
function busy(value) {
  submit.disabled = reset.disabled = previous.disabled = field.disabled = value;
  for (const example of document.querySelectorAll('.example')) example.disabled = value;
}
function listThreads(threads) {
  previous.replaceChildren();
  previous.hidden = true;
  if (!managed || !Array.isArray(threads) || threads.length<2) return;
  const label = element('option','Previous chats');
  label.value = '';
  label.disabled = label.selected = true;
  previous.append(label);
  for (const {id,title} of threads) {
    if (!id || String(id)===threadId) continue;
    const option = element('option',title || 'Untitled chat');
    option.value = String(id);
    previous.append(option);
  }
  previous.hidden = previous.childElementCount<2;
}

function forget() {
  lifetime.abort();
  account = threadId = undefined;
  field.value = '';
  render([]);
  listThreads([]);
  main.hidden = true;
}
function stopSession(signedOut) {
  forget();
  const action = element('a',signedOut ? 'Sign in to Gaia' : 'Try again');
  action.href = '/ask-cornwall';
  session.replaceChildren(signedOut ? 'Your Gaia session has changed.' : 'Couldn’t open your chat.',action);
  session.hidden = false;
}
async function request(path,body) {
  lifetime.signal.throwIfAborted();
  const response = await fetch(api+path, {
    signal:lifetime.signal, cache:'no-store', redirect:'manual',
    ...(body && {
      method:'POST',
      headers:{'Content-Type':'application/json',...(managed && {'X-Cornwall-Account':account})},
      body:JSON.stringify(body),
    }),
  });
  if (managed && (response.status===401 || response.status===403 || response.type==='opaqueredirect')) {
    stopSession(true);
    throw Error();
  }
  if (!response.ok) throw Error();
  const data = await response.json();
  lifetime.signal.throwIfAborted();
  if (managed && account && data.account && account!==data.account) {
    forget();
    location.reload();
    throw Error();
  }
  return data;
}

async function createThread() {
  const created = await request('threads',{});
  if (!created.threadId) throw Error();
  threadId = String(created.threadId);
  if (managed) listThreads(created.threads);
  else sessionStorage.setItem(sessionKey,threadId);
}

// Subscribe before submitting the question. A single turn can include several
// tool runs, so only the final chat response closes a healthy stream.
function followTurn(id, status, draft) {
  if (!window.EventSource) return;
  return new Promise(resolve => {
    const stream = new EventSource(api+'chat/stream?threadId='+encodeURIComponent(id));
    const lookups = new Set();
    const timeout = setTimeout(disconnect,2500);
    lifetime.signal.addEventListener('abort',disconnect,{once:true});
    function close() {
      clearTimeout(timeout);
      lifetime.signal.removeEventListener('abort',disconnect);
      stream.close();
    }
    function disconnect() {
      close();
      status.hidden = false;
      status.textContent = 'Waiting for the answer…';
      draft.textContent = '';
      resolve();
    }
    stream.onerror = disconnect;
    stream.addEventListener('ready',()=>{
      clearTimeout(timeout);
      resolve({close});
    });
    stream.addEventListener('tools',event=>{
      const {tools,threadId} = JSON.parse(event.data);
      if (String(threadId)!==id) return;
      const names = new Set();
      for (const tool of tools) {
        if (!Object.hasOwn(lookupNames,tool.name) || lookups.has(tool.callId)) continue;
        lookups.add(tool.callId);
        names.add(lookupNames[tool.name]);
      }
      if (!names.size) return;
      draft.textContent = '';
      status.hidden = false;
      status.textContent = (lookups.size>1?'Step '+lookups.size+' · ':'')+'Checking '+listFormat.format(names)+'…';
    });
    stream.addEventListener('delta',event=>{
      // Hide source IDs, including tokens split across chunks. Only the
      // completed, saved transcript can turn them into verified links.
      const {fullText,threadId} = JSON.parse(event.data);
      if (String(threadId)!==id) return;
      // Wait for a word boundary so a partial number never flashes as a count.
      const text = fullText.replace(/\S+$/u,'').replace(/ *\[[a-f0-9]{8}:\d+\]/gi,'');
      if (!text.trim() || draft.textContent===text) return;
      status.hidden = true;
      draft.textContent = text;
    });
  });
}

form.onsubmit = async event => {
  event.preventDefault();
  const text = field.value.trim();
  if (!text || submit.disabled || main.inert || lifetime.signal.aborted) return;
  session.hidden = true;
  busy(true);
  document.body.classList.add('started');
  reset.hidden = false;
  const pending = element('article');
  const status = element('p','Reading your question…');
  status.className = 'checks working';
  status.setAttribute('role','status');
  const draft = element('p');
  draft.className = 'answer writing';
  draft.setAttribute('aria-live','off');
  pending.append(element('h2',text),status,draft);
  chat.append(pending);
  field.value = '';
  pending.scrollIntoView({block:'nearest'});
  let stream;
  try {
    if (!threadId) await createThread();
    stream = await followTurn(threadId,status,draft);
    const data = await request('chat',{text,threadId});
    if (String(data.threadId)!==threadId || !data.messages?.length) throw Error();
    const article = render(data.messages);
    if (managed) listThreads(data.threads);
    if (!data.text) article.append(element('p',unavailable));
    article.scrollIntoView({block:'nearest'});
  } catch {
    if (lifetime.signal.aborted) return;
    draft.remove();
    status.classList.remove('working');
    status.hidden = false;
    status.textContent = unavailable;
    field.value = text;
  } finally {
    stream?.close();
    if (!lifetime.signal.aborted) {
      busy(false);
      field.focus({preventScroll:true});
    }
  }
};
field.onkeydown = event => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    form.requestSubmit();
  }
};
for (const b of document.querySelectorAll('.example')) b.onclick = () => {
  field.value = b.textContent;
  form.requestSubmit();
};
reset.onclick = async () => {
  if (reset.disabled || main.inert || lifetime.signal.aborted) return;
  busy(true);
  session.hidden = true;
  try {
    if (managed) {
      if (threadId) await createThread();
    } else {
      threadId = undefined;
      sessionStorage.removeItem(sessionKey);
    }
    render([]);
    form.reset();
  } catch {
    if (lifetime.signal.aborted) return;
    session.textContent = 'Couldn’t start a new chat. Please try again.';
    session.hidden = false;
  } finally {
    if (!lifetime.signal.aborted) {
      busy(false);
      field.focus();
    }
  }
};

if (managed) {
  // Never restore a previous reader's transcript from browser history. While
  // switching apps, hide it until Gaia confirms this is still the same user.
  main.inert = true;
  session.textContent = 'Opening your chat…';
  session.hidden = false;
  window.addEventListener('pagehide',forget);
  window.addEventListener('pageshow',event => {
    if (event.persisted) location.reload();
  });
  let check = 0;
  async function checkSession(id) {
    if (document.hidden || lifetime.signal.aborted) return;
    const current = ++check;
    main.inert = true;
    try {
      const data = await request(id ? 'state?threadId='+encodeURIComponent(id) : 'state');
      if (check!==current) return;
      if (typeof data.account!=='string' || !data.account || !Array.isArray(data.messages)) throw Error();
      if (id && String(data.activeThreadId)!==id) throw Error();
      if (!account || id) {
        account = data.account;
        threadId = data.activeThreadId ? String(data.activeThreadId) : undefined;
        form.reset();
        const last = render(data.messages);
        listThreads(data.threads);
        session.hidden = true;
        if (id) last?.scrollIntoView({block:'nearest'});
      }
      main.inert = document.hidden;
    } catch {
      if (current===check && !lifetime.signal.aborted) stopSession(false);
    }
  }
  previous.onchange = () => {
    if (previous.value && !previous.disabled && !main.inert) return checkSession(previous.value);
  };
  document.addEventListener('visibilitychange',() => {
    if (document.hidden) main.inert = true;
    else checkSession();
  });
  window.addEventListener('focus',() => {
    if (account && !main.inert) checkSession();
  });
  await checkSession();
} else if (threadId) {
  busy(true);
  try {
    const data = await request('state?threadId='+encodeURIComponent(threadId));
    if (String(data.activeThreadId)!==threadId) throw Error();
    render(data.messages);
  } catch {
    threadId = undefined;
    sessionStorage.removeItem(sessionKey);
  } finally { busy(false); }
}
