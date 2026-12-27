const form = document.querySelector('form');
const field = form.querySelector('textarea');
const submit = form.querySelector('button');
const reset = document.getElementById('reset');
const chat = document.getElementById('conversation');
const initialPlaceholder = field.placeholder;
const sessionKey = 'cornwall.chat.thread';
let threadId = sessionStorage.getItem(sessionKey) || undefined;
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
    const path = '/town-records/'+(pdf?'original/':'text/')+row.sha256+suffix;
    const title = row.title+(pdf?' · p. '+row.page:'');
    const original = /^https?:\/\//.test(row.url) ? row.url+suffix : null;
    records.set(key,{title,path,original});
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
  submit.disabled = reset.disabled = field.disabled = value;
}

async function post(path,body) {
  const response = await fetch('/_agent/'+path, {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body),
  });
  if (!response.ok) throw Error();
  return response.json();
}

// Subscribe before submitting the question. A single turn can include several
// tool runs, so only the final chat response closes a healthy stream.
function followTurn(id, status, draft) {
  if (!window.EventSource) return;
  return new Promise(resolve => {
    const stream = new EventSource('/_agent/chat/stream?threadId='+encodeURIComponent(id));
    const lookups = new Set();
    const timeout = setTimeout(disconnect,2500);
    function disconnect() {
      clearTimeout(timeout);
      stream.close();
      status.hidden = false;
      status.textContent = 'Waiting for the answer…';
      draft.textContent = '';
      resolve();
    }
    stream.onerror = disconnect;
    stream.addEventListener('ready',()=>{
      clearTimeout(timeout);
      resolve(stream);
    });
    stream.addEventListener('tools',event=>{
      const {tools} = JSON.parse(event.data);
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
      const {fullText} = JSON.parse(event.data);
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
  if (!text || submit.disabled) return;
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
    if (!threadId) {
      const created = await post('threads',{});
      if (!created.threadId) throw Error();
      threadId = String(created.threadId);
      sessionStorage.setItem(sessionKey,threadId);
    }
    stream = await followTurn(threadId,status,draft);
    const data = await post('chat',{text,threadId});
    if (String(data.threadId)!==threadId || !data.messages?.length) throw Error();
    const article = render(data.messages);
    if (!data.text) article.append(element('p','No answer came back. Try again or browse the records above.'));
    article.scrollIntoView({block:'nearest'});
  } catch {
    draft.remove();
    status.classList.remove('working');
    status.hidden = false;
    status.textContent = 'The chat request failed. You can still browse the town records.';
    field.value = text;
  } finally {
    stream?.close();
    busy(false);
    field.focus({preventScroll:true});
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
reset.onclick = () => {
  threadId = undefined;
  sessionStorage.removeItem(sessionKey);
  render([]);
  form.reset();
  field.focus();
};

if (threadId) {
  busy(true);
  try {
    const response = await fetch('/_agent/state?threadId='+encodeURIComponent(threadId));
    if (!response.ok) throw Error();
    const data = await response.json();
    if (String(data.activeThreadId)!==threadId) throw Error();
    render(data.messages);
  } catch {
    threadId = undefined;
    sessionStorage.removeItem(sessionKey);
  } finally { busy(false); }
}
