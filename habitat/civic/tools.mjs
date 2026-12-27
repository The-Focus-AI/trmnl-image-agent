import { clean, decisionPage, normalize } from './evidence.mjs';

const string = description => ({type:'string',description,maxLength:160});
const tool = (name,description,properties,required=[]) => ({
  name,description,parameters:{type:'object',properties,required,additionalProperties:false},
});
const date = string('Cornwall date YYYY-MM-DD, month YYYY-MM or year YYYY. Omit for all dates.');
export const civicToolDefinitions = [
  tool('search_town_records','Find matching excerpts in town records, newest minutes first. Searches are partial. Use get_case_history for decisions and get_permit_totals for counts.',{
    query:string('Topic or short phrase, such as Great Hollow Road. Omit to browse by board or date.'),
    board:string('Board or committee, e.g. Inland Wetlands, Board of Finance, Planning & Zoning.'),
    date,kind:{type:'string',enum:['minutes','motions','agenda','report','notice','permits'],description:'Optional record type. Use motions to find recorded motions.'},
  }),
  tool('get_case_history','Look up proceedings and outcomes for one case reference. An agenda entry alone does not show a decision.',{
    reference:string('Case number including its prefix, e.g. IWA-698, ZP-1171 or PDR-19-2024.'),
  },['reference']),
  tool('get_permit_totals','Look up published annual permit counts, wetlands actions and housing totals. Omit year to find recent reported years. A missing figure is unknown.',{
    year:string('Fiscal year e.g. 2025-26 or 2025-2026. A single year also matches fiscal periods containing that year.'),
    category:string('Category or department such as generators, zoning, electrical, building, wetlands or housing.'),
  }),
  tool('get_service_schedule','Look up published hours, dated exceptions, waste restrictions, Region 1 school calendars and reported snow days. These are schedules, not live status.',{
    service:string('Transfer Station, Town Hall, Town Clerk, Assessor, Selectmen, or Region 1 schools.'),
    date:string('Use YYYY-MM-DD for a specific day, YYYY-MM, YYYY or school year YYYY-YYYY. Omit for the weekly schedule and recent exceptions.'),
  },['service']),
  tool('read_record_page','Read a page of an archived record by the document identifier from another result. Long pages are truncated.',{
    sha256:{type:'string',pattern:'^[a-f0-9]{64}$',description:'Exact document SHA-256 from a tool result.'},
    page:{type:'integer',minimum:1,description:'One-based page number.'},
  },['sha256','page']),
];

const input = value => String(value ?? '').trim().slice(0,160);
const period = value => input(value).replace(/^fy\s*/i,'').replace(/^(\d{4})\s*[-–/]\s*(?:20)?(\d{2})$/,
  (s,y,end)=>Number(y)+1===Number('20'+end) ? y+'-20'+end : s);
const weekdays = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
function covers(period, date) {
  if (!date) return true;
  if (!period || !/^20\d\d(?:-\d\d(?:-\d\d)?|-20\d\d)?$/.test(date)) return false;
  if (/^20\d\d-20\d\d$/.test(date))
    return period===date || (period.length>=10 && period>=date.slice(0,4)+'-07-01' && period<date.slice(-4)+'-07-01');
  if (period.includes('/')) return period.slice(0,date.length)<=date && period.slice(-10).slice(0,date.length)>=date;
  return period.startsWith(date) || (date.length===4 && period===String(+date-1)+'-'+date);
}

const tokens = value => normalize(input(value)).split(' ').filter(w=>w && !['and','of','the'].includes(w));
const matches = (text,words) => words.every(w=>text.includes(w));
const boardName = value => normalize(value).replace(/\b(?:and|commission|committee|cornwall)\b/g,'').replace(/\s+/g,' ').trim();
const newest = (a,b)=>b.day.localeCompare(a.day);

export function createCivicTools({listing,links=[],motions=[],docket=[],reported=[],schedules=[]}) {
  const docs = listing.filter(d=>!d.superseded && !['packet','attachment','other'].includes(d.kind));
  const byId = new Map(docs.map(d=>[d.sha256,d]));
  const byUrl = new Map(docs.map(d=>[d.url,d]));
  const days = new Map();
  for (const link of links) if (link.kind==='minutes' && !link.superseded && link.date && byId.has(link.sha256)) {
    if (!days.has(link.sha256)) days.set(link.sha256,new Set());
    days.get(link.sha256).add(link.date);
  }
  const source = (doc,page,title,text,size=1000) => {
    if (!doc || !Number.isInteger(page) || page<1 || page>doc.pages.length) return;
    const excerpt = clean(text);
    if (!excerpt) return;
    return {title:clean(title).slice(0,160),text:excerpt.length>size ? excerpt.slice(0,size)+'…' : excerpt,
      sha256:doc.sha256,page,url:doc.url,format:doc.format};
  };
  const grouped = (rows,label,line,size) => Object.values(Object.groupBy(rows,r=>[r.url,r.locator,label(r)].join('|')))
    .map(group=>source(byUrl.get(group[0].url),group[0].locator,label(group[0]),
      [...new Set(group.map(line))].join('. '),size)).filter(Boolean).slice(0,8);
  const proceeding = row => {
    const doc=byUrl.get(row.url);
    if (!doc) return;
    const page=row.disposition==='Mentioned'?row.locator:decisionPage(doc,row.locator,row.excerpt);
    // Older excerpts join the applicant to "… moved", omitting the mover.
    // Recover the lead-in from the actual vote page when the text matches.
    let excerpt=row.excerpt;
    const [lead,motion]=excerpt.split(' … ');
    if (motion?.startsWith('moved to ') && doc.pages[page-1]) {
      const text=clean(doc.pages[page-1]);
      const at=text.indexOf(clean(motion).slice(0,80));
      if (at>0) excerpt=lead+' … '+text.slice(Math.max(0,at-90),at)+motion;
    }
    return source(doc,page,[row.reference,doc.board,doc.date,doc.kind].join(' · '),row.disposition+'. '+excerpt);
  };

  function search_town_records({query,board,date,kind}={}) {
    const topic=tokens(query), name=boardName(input(board)), when=period(date);
    const accepts = doc=>doc && (!name || boardName(doc.board).includes(name));
    if (kind==='motions') {
      // A vote can say only "the application". A docket excerpt joins the
      // corresponding case number and street to the actual motion.
      const cases = topic.length ? docket.filter(r=>{
        const doc=byUrl.get(r.url);
        return accepts(doc) && doc.kind==='minutes' && covers(doc.date,when) &&
          /\bmotion\b/i.test(r.excerpt) && matches(normalize(r.excerpt),topic);
      }).sort((a,b)=>byUrl.get(b.url).date.localeCompare(byUrl.get(a.url).date)).map(proceeding) : [];
      const rows = motions.filter(m=>accepts(byId.get(m.doc)) && covers(m.day,when) &&
        matches(normalize(m.quote),topic)).sort(newest);
      for (const m of rows) {
        if (cases.length>=8) break;
        if (!cases.some(c=>c?.sha256===m.doc && c.page===m.page && c.text.includes(clean(m.quote))))
          cases.push(source(byId.get(m.doc),m.page,m.board+' · '+m.day+' · motion',m.quote));
      }
      return cases.filter(Boolean).slice(0,8);
    }
    const hits=[];
    for (const doc of docs) {
      if (!accepts(doc) || (kind && kind!==doc.kind)) continue;
      const dates=[...(days.get(doc.sha256)??[doc.date])].filter(d=>covers(d,when)).sort();
      if (!dates.length) continue;
      const day=dates.at(-1) || '';
      for (const [i,page] of doc.pages.entries()) {
        if (!page.trim()) continue;
        if (topic.length && !page.toLowerCase().includes(topic[0])) continue;
        const text=clean(page);
        const lower=text.toLowerCase();
        const phrase=lower.indexOf(topic.join(' '));
        const at=phrase===-1 ? lower.indexOf(topic[0]) : phrase;
        if (at<0) continue;
        const sample=text.slice(Math.max(0,at-220),at+750);
        if (!matches(normalize(sample),topic)) continue;
        const rank=(doc.kind==='minutes'?2:0)+(topic.length && normalize(sample).includes(topic.join(' '))?1:0);
        hits.push({doc,day,rank,page:i+1,sample});
        if (!topic.length) break;
      }
    }
    return hits.sort((a,b)=>b.rank-a.rank || newest(a,b)).slice(0,8)
      .map(({doc,day,page,sample})=>source(doc,page,[doc.board,day,doc.kind].filter(Boolean).join(' · '),sample)).filter(Boolean);
  }

  function get_case_history({reference}={}) {
    const id=normalize(input(reference)).replaceAll(' ','');
    if (!id) return [];
    const entries=docket.filter(r=>normalize(r.reference).replaceAll(' ','')===id && byUrl.has(r.url))
      .map(row=>({row,doc:byUrl.get(row.url),day:byUrl.get(row.url).date}));
    return entries.sort((a,b)=>Number(b.doc.kind==='minutes')-Number(a.doc.kind==='minutes') || newest(a,b))
      .map(({row})=>proceeding(row)).filter(Boolean).slice(0,8);
  }

  function get_permit_totals({year,category}={}) {
    const when=period(year), terms=tokens(category).filter(w=>!/^permits?$/.test(w)).map(w=>w.replace(/s$/,''));
    const rows=reported.filter(r=>covers(r.period,when) && matches(normalize(r.department+' '+r.category),terms))
      .sort((a,b)=>b.period.localeCompare(a.period));
    return grouped(rows,r=>r.department+' · '+(r.period.length===4?'calendar':'fiscal')+' year '+r.period,
      r=>r.category+' '+r.quantity);
  }

  function get_service_schedule({service,date}={}) {
    const key=normalize(input(service)), when=period(date);
    if (!key) return [];
    const weekday=/^20\d\d-\d\d-\d\d$/.test(when) ? weekdays[new Date(when+'T00:00Z').getUTCDay()] : '';
    const select = /\b(?:schools?|region 1|ccs)\b/.test(key) ? /School|school/ :
      /\b(?:town hall|town offices?)\b/.test(key) ? /Town|Assessor|Selectmen/ :
      /\b(?:transfer station|dump)\b/.test(key) ? /Transfer Station/ :
      key.includes('assessor') ? /Assessor|Town offices/ : key.includes('clerk') ? /Town Clerk|Town offices/ :
      key.includes('selectmen') ? /Selectmen|Town offices/ : null;
    if (!select) return [];
    const rows=schedules.filter(s=>select.test(s.service) && (covers(s.period,when) ||
      ['Regular hours','Waste restrictions','Attendance'].includes(s.kind)));
    // Show exceptions first. Keep the weekly schedule even when the requested
    // weekday is missing, so the reader can distinguish missing from closed.
    const rank=s=>s.period===weekday?2:['Reported snow days','School term','Snow policy','Snow day'].includes(s.kind)?4:
      /^\d{4}-\d\d-/.test(s.period)?3:0;
    rows.sort((a,b)=>rank(b)-rank(a)||b.period.localeCompare(a.period));
    return grouped(rows,s=>s.service+' · published schedule',s=>[s.period,s.kind,s.value].join(' · '),2400);
  }

  function read_record_page({sha256,page}={}) {
    const doc=byId.get(sha256);
    if (!doc || !/^[a-f0-9]{64}$/.test(sha256) || !Number.isInteger(page) || page<1 || page>doc.pages.length) return [];
    return [source(doc,page,doc.title || [doc.board,doc.date,doc.kind].join(' · '),doc.pages[page-1],4800)].filter(Boolean);
  }
  return {search_town_records,get_case_history,get_permit_totals,get_service_schedule,read_record_page};
}
