const $ = id => document.getElementById(id);
const el = (tag, text, cls) => {
  const e = document.createElement(tag);
  if (text != null) e.textContent = text;
  if (cls) e.className = cls;
  return e;
};
const prefix = location.pathname.replace(/\/$/, '');
const managed = prefix === '/api/dispatch/town-records';
$('ask').href = managed ? '/api/dispatch/ask-cornwall/' : prefix ? '/ask-cornwall' : 'http://127.0.0.1:7461/ask-cornwall';
$('ask').textContent = 'Ask Cornwall ↗';
const num = n => n.toLocaleString('en-US');
const unique = list => [...new Set(list.filter(Boolean))].sort();
const year = s => s?.slice(0,4);
const button = (label, press) => {
  const b = el('button',label);
  b.addEventListener('click',press);
  return b;
};
const link = (name,url) => {
  const a = el('a',name);
  if (/^https?:\/\//i.test(url) || /^\/(?:original|text)\/[a-f0-9]{64}/.test(url)) {
    a.href = url.startsWith('/') ? prefix+url : url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
  }
  return a;
};
const get = async path => {
  const res = await fetch(prefix+path);
  if (!res.ok) throw Error('Unavailable archive');
  return res.json();
};
const tabs = {coverage:'Boards',records:'Documents',cases:'Case history',totals:'Permit totals',hours:'Hours & schools',gaps:'Gaps'};
const table = titles => {
  const t = el('table'), head = t.createTHead().insertRow();
  for(const title of titles) head.append(el('th',title));
  const body = t.createTBody();
  $('body').append(t);
  return (...cells)=>{
    const row = body.insertRow();
    cells.forEach((v,i)=>{
      const c = row.insertCell();
      c.append(v);
      if (typeof v==='number') c.className='num';
      if(titles[i]==='Volume') c.className=head.cells[i].className='vol';
      if(['First date','Last date','Agendas'].includes(titles[i])) c.className=head.cells[i].className='wide';
    });
  };
};
function chart(count,max){
  const track = el('span',null,'chart'),bar=el('span');
  bar.style.width=100*count/Math.max(1,max)+'%';
  track.append(bar);
  track.setAttribute('aria-hidden','true');
  return track;
}

async function start() {
  const {summary,docs,cases,reported,schedules,gaps,motions,versions} = await get('/data');
  const byId = new Map(docs.map(d=>[d.sha256,d]));
  const byUrl = new Map(docs.map(d=>[d.url,d]));
  const minutes = docs.filter(d=>d.kind==='minutes');
  const boards = unique([...docs,...gaps].filter(d=>['agenda','minutes','packet'].includes(d.kind)).map(d=>d.board));
  const boardKeys = unique(docs.map(d=>d.board));
  const totalDepts = unique(reported.map(x=>x.department));
  const byDay = (a,b)=>(b.date||'').localeCompare(a.date||'');
  const aliases = d => d.dates?.length ? d.dates : d.date ? [d.date] : [];
  const hits = new Map();
  for(const motion of motions) {
    if(!hits.has(motion.doc)) hits.set(motion.doc,[]);
    hits.get(motion.doc).push(motion);
  }
  const pub = (row,doc,page=1) => {
    if(!doc) return;
    const pdf = doc.format==='pdf', url=doc.url;
    const suffix = pdf && page>0 ? '#page='+page : '';
    if (!managed) row.append(link(pdf ? 'Local PDF · p. '+page : 'Download original','/original/'+doc.sha256+suffix),
      link('Text','/text/'+doc.sha256));
    row.append(link('Source ↗',url+suffix));
  };
  const introduction = (title,details) => $('intro').append(el('h2',title), el('p',details,'note'));
  const jump = (...items)=>{
    const box = el('div',null,'jump');
    for(const [label,values] of items) box.append(button(label,()=>go(values)));
    $('intro').append(box);
  };
  const list = (rows,draw,label='results')=>{
    $('count').textContent=num(rows.length)+' '+label;
    const more=button('Show more',()=>{more.remove(); render()});
    more.className='next';
    let k=0;
    function render() {
      for(const row of rows.slice(k,k+30)) $('body').append(draw(row));
      k+=30;
      if(k<rows.length) $('body').append(more);
    }
    if(!rows.length) $('body').append(el('p','No matching records in this snapshot.','note'));
    render();
  };
  const stat = [num(boards.length)+' boards and groups',num(docs.length)+' documents',
    num(minutes.length)+' minutes files',num(summary.cases)+' case references'].join(' · ');
  $('summary').textContent=stat;
  $('stamp').textContent='Omnigraph '+summary.snapshot.slice(0,10)+' · '+num(summary.nodes)+' nodes · '+num(summary.edges)+' links';
  let state, seq=0, timer;
  function go(values) {
    const hash=new URLSearchParams(values).toString();
    if(location.hash.slice(1)===hash) open();
    else location.hash=hash;
  }
  function control(key,label,options) {
    const select=el('select');
    select.setAttribute('aria-label',label);
    select.add(new Option(label,''));
    for(const v of options) select.add(new Option(v,v));
    select.value=state[key]||'';
    if (!select.value) delete state[key];
    select.onchange=()=>{ state[key]=select.value; update(); };
    $('filters').append(select);
  }
  function search(placeholder) {
    const field=el('input');
    field.type='search';field.placeholder=placeholder;field.value=state.q||'';
    field.setAttribute('aria-label',placeholder);
    field.oninput=()=>{state.q=field.value;clearTimeout(timer);timer=setTimeout(update,180)};
    $('filters').append(field);
  }
  function open() {
    clearTimeout(timer);
    state=Object.fromEntries(new URLSearchParams(location.hash.slice(1)));
    if(!Object.hasOwn(tabs,state.view)) state.view='coverage';
    for(const key of ['views','intro','filters','body','count']) $(key).replaceChildren();
    for(const [key,name] of Object.entries(tabs)) {
      const b=button(name,()=>go({view:key}));
      b.setAttribute('aria-pressed',String(state.view===key));
      $('views').append(b);
    }
    switch(state.view) {
      case 'coverage':
        introduction('Coverage by board','Each file counts once. One file can cover several dates. Coverage varies by year, and some boards published only a few sets of minutes.');
        jump(['Generator records',{view:'cases',q:'generator'}],['Great Hollow Road',{view:'cases',q:'IWA-698'}],
          ['Zoning permits',{view:'totals',dept:'Zoning permits',period:'2025-2026'}],
          [num(gaps.length)+' missing records',{view:'gaps',issue:'Missing original'}]);
        break;
      case 'records':
        introduction('Source documents','Search the archived text, including minutes, agendas, packets and annual reports. Check the original when a scan or date is uncertain.');
        search('Search the full text');
        control('board','All sources',boardKeys);
        control('kind','All documents',unique(docs.map(d=>d.kind)));
        control('year','All years',unique(docs.flatMap(d=>aliases(d).map(year))).reverse());
        break;
      case 'cases':
        introduction('Numbered cases','These are references in public records. A number can be reused, and one case can appear many times. Check the cited page for each outcome. A permit does not establish that work was completed.');
        jump(['Generators',{view:'cases',q:'generator'}],['Two generators on one permit',{view:'cases',q:'ZP-1195'}],
          ['Great Hollow Road',{view:'cases',q:'IWA-698'}],['All references',{view:'cases'}]);
        search('Reference, address or phrase');
        control('board','All boards',unique(cases.map(c=>byId.get(c.doc)?.board)));
        control('series','All series',unique(cases.map(c=>c.reference.split('-')[0])));
        control('status','All outcomes',unique(cases.map(c=>c.disposition)));
        break;
      case 'totals':
        state.dept ||= 'Zoning permits';
        introduction('Reported totals','Figures come directly from reports. Fiscal years run July to June. State figures use calendar years. One project may have several kinds of permits.');
        control('dept','All measures',totalDepts);
        control('period','All periods',unique(reported.map(r=>r.period)).reverse());
        break;
      case 'hours':
        introduction('Published schedules','Regular hours, holiday changes and district calendars. These records do not confirm live opening or a same-day weather closure.');
        control('service','All services',unique(schedules.map(s=>s.service)));
        control('rule','All rules',unique(schedules.map(s=>s.kind)));
        search('Date or keyword');
        break;
      case 'gaps':
        introduction('Coverage gaps','Known missing records, conflicting dates and sparse pages. Some sparse pages are blank. Earlier versions are preserved separately. This list can only show gaps we could identify.');
        control('issue','All issues',['Missing original','Text unavailable','Sparse pages','Date discrepancy','Earlier version']);
        control('board','All boards',boards);
        break;
    }
    update();
  }
  async function update(){
    const id=++seq;
    const v=state.view, q=(state.q||'').toLowerCase().trim();
    history.replaceState(null,'','#'+new URLSearchParams(state));
    const fits=(key,value)=>!state[key]||state[key]===value;
    $('body').replaceChildren();
    $('count').textContent='';
    if(v==='coverage'){
      const rows=boards.map(board=>{
        const group=docs.filter(d=>d.board===board);
        const files=group.filter(d=>d.kind==='minutes');
        const dates=unique(files.flatMap(aliases));
        return {board,n:files.length,dates,agendas:group.filter(d=>d.kind==='agenda').length};
      }).sort((a,b)=>b.n-a.n);
      const add=table(['Board or committee','Volume','First date','Last date','Agendas','Minutes']);
      for(const r of rows) add(button(r.board,()=>go({view:'records',board:r.board,kind:r.n?'minutes':''})),
        chart(r.n,rows[0].n),r.dates[0]||'·',r.dates.at(-1)||'·',r.agendas,r.n);
    }
    if(v==='records'){
      const found=q?await get('/search?q='+encodeURIComponent(q)):{};
      if(id!==seq)return;
      const results=docs.filter(d=>fits('board',d.board)&&fits('kind',d.kind)&&
        (!state.year||aliases(d).some(s=>year(s)===state.year))&&
        (!q||found[d.sha256]||[d.title,d.board,d.date].join(' ').toLowerCase().includes(q))).sort(byDay);
      list(results,d=>{
        const r=el('article'),match=found[d.sha256];
        r.append(el('small',[(aliases(d).join(', ')||'Date unconfirmed'),d.kind,d.format.toUpperCase(),
          d.ocr.length?'OCR':'',d.status==='ok'?'':d.status].filter(Boolean).join(' · ')),el('h3',d.board),el('p',match?.text||d.sample||d.title));
        if(d.dateNote)r.append(el('p',d.dateNote,'warn'));
        pub(r,d,match?.page);
        const snippets=hits.get(d.sha256);
        if(snippets?.length){
          const details=el('details');
          details.append(el('summary','Review motion excerpts ('+snippets.length+')'));
          for(const m of snippets) details.append(el('p',m.category+' · '+m.quote));
          r.append(details);
        }
        return r;
      },'documents');
    }
    if(v==='cases'){
      const match=cases.filter(c=>fits('board',byId.get(c.doc)?.board)&&fits('status',c.disposition)&&fits('series',c.reference.split('-')[0])&&
        [c.reference,c.category,c.excerpt].join(' ').toLowerCase().includes(q));
      const refs=new Set(match.map(c=>c.reference));
      const rows=match.map(c=>({...c,date:byId.get(c.doc)?.date})).sort(byDay);
      list(rows,c=>{
        const r=el('article'),d=byId.get(c.doc);
        r.append(el('small',[d.date||'Date unconfirmed',d.board,d.kind].join(' · ')),
          el('h3',c.reference+' · '+c.disposition),el('p',c.excerpt));
        if(d.dateNote)r.append(el('p',d.dateNote,'warn'));
        if(['ZP-1082','ZP-1147','ZP-1180','ZP-115','IWA-318'].includes(c.reference))
          r.append(el('p','Check the original. This number may have been reused or misprinted.','warn'));
        pub(r,d,c.locator);
        return r;
      },(rows.length===1?'citation':'citations')+' · '+num(refs.size)+' distinct '+(refs.size===1?'reference':'references'));
    }
    if(v==='totals'){
      const rows=reported.filter(r=>fits('dept',r.department)&&fits('period',r.period))
        .sort((a,b)=>b.period.localeCompare(a.period)||a.department.localeCompare(b.department)||b.quantity-a.quantity);
      if(!rows.length) return $('body').append(el('p','No table for that period. Select all periods to see available figures.','note'));
      for(const key of new Set(rows.map(r=>r.department+' · '+r.period))){
        const group=rows.filter(r=>r.department+' · '+r.period===key);
        $('body').append(el('h2',key));
        if (group.length>1 && !key.startsWith('CT DECD')) $('body').append(el('p',group.reduce((a,r)=>a+r.quantity,0)+' in total','note'));
        const add=table(['Measure','Volume','Count']);
        for(const r of group)add(r.category,chart(r.quantity,group[0].quantity),r.quantity);
        const block=el('article');
        pub(block,byUrl.get(group[0].url),group[0].locator);
        $('body').append(block);
      }
    }
    if(v==='hours'){
      const rows=schedules.filter(s=>fits('service',s.service)&&fits('rule',s.kind)&&
        [s.period,s.service,s.value,s.kind].join(' ').toLowerCase().includes(q))
        .sort((a,b)=>Number(a.service.startsWith('Region'))-Number(b.service.startsWith('Region'))||
          a.service.localeCompare(b.service)||b.period.localeCompare(a.period));
      list(rows,s=>{
        const r=el('article');
        r.append(el('small',s.service+' · '+s.kind),el('h3',s.period.replace('/',' to ')),el('p',s.value));
        pub(r,byUrl.get(s.url),s.locator);
        return r;
      },'published schedule entries');
    }
    if(v==='gaps'){
      const rows=[...gaps.map(d=>({...d,group:'Missing original'})),...docs.filter(d=>d.status!=='ok').map(d=>
        ({...d,group:d.status==='partial'?'Sparse pages':'Text unavailable'})),...docs.filter(d=>d.dateNote)
        .map(d=>({...d,group:'Date discrepancy'})),...versions.map(d=>({...d,group:'Earlier version'}))]
        .filter(d=>fits('issue',d.group)&&fits('board',d.board));
      list(rows,d=>{
        const r=el('article');
        const issue=d.group==='Sparse pages' ? 'Check pages '+d.sparse.join(', ') : d.dateNote||d.issue||d.title;
        r.append(el('small',[d.date,d.board,d.kind].join(' · ')),el('h3',d.group),el('p',issue));
        if(d.sha256&&byId.has(d.sha256))pub(r,d);
        else r.append(link('Source listing ↗',d.source),link('Source file ↗',d.url));
        return r;
      },'records to inspect');
    }
  }
  addEventListener('hashchange',open);
  open();
}
start().catch(()=>{$('summary').textContent=managed ? 'Town records could not be loaded. Check your Habitat sign-in and reload.'
  : 'The archive is not ready. Run the local civic build and refresh.'});
