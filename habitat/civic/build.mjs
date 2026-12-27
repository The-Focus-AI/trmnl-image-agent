// Local only. Never connect to the live Dispatch graph or its publication directory.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rename, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { duckdb, stage } from '../warehouse/stage.mjs';
import { hash, isDigest } from '../warehouse/provenance.mjs';
import { localGraph } from '../ontology/publish.mjs';

const run = promisify(execFile);
export const root = resolve(import.meta.dirname, '../../logs/habitat/civic');
const file = name => join(import.meta.dirname, name);
const readLines = async path => (await readFile(path, 'utf8')).split('\n').filter(Boolean).map(r => JSON.parse(r));
const key = (...values) => hash(JSON.stringify(values));
const types = { pdf:'application/pdf', doc:'application/msword', rtf:'application/rtf',
  docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  json:'application/json', html:'text/html', png:'image/png', jpg:'image/jpeg',pages:'application/vnd.apple.pages' };

export async function build(dir = root) {
  const [links, docs] = await Promise.all(['links', 'documents'].map(f => readLines(join(dir, f+'.jsonl'))));
  const current = new Map(docs.map(d => [d.sha256, d]));
  const files = new Map();
  for (const link of links) {
    if (!link.sha256) continue;
    assert(isDigest(link.sha256) && types[link.format]);
    if (!files.has(link.sha256)) {
      const bytes = await readFile(join(dir, 'lake/original', link.sha256));
      assert.equal(hash(bytes), link.sha256);
      assert.equal(bytes.length, link.size);
      files.set(link.sha256, link);
    }
  }
  assert(files.size, 'Run the public archive import first');
  const sources = new Map(), observations = new Map();
  const active = links.filter(l => !!l.sha256);
  for (const row of active) {
    const sourceId = 'civic:' + row.board;
    const id = key(row.url, row.sha256, sourceId, row.kind);
    row.observation = id;
    if (observations.has(id)) continue;
    const doc = current.get(row.sha256);
    const text = doc?.pages.join(' ').replace(/\s+/g, ' ').trim().slice(0, 1600) || row.title || row.kind;
    observations.set(id, { id, url:row.url, title:row.title || row.kind, fetchedAt:row.fetched, text, sourceId });
    sources.set(sourceId, (sources.get(sourceId) || 0) + 1);
  }
  const checks = Array.from(sources, ([sourceId, count]) => ({sourceId, count, status:'ok'}));
  const {batchId, observations:staged} = await stage({checks, observations:[...observations.values()]}, dir);
  const effective = staged.filter(o => observations.has(o.id));
  assert.equal(effective.length, observations.size);
  const nodes = new Map(), edges = new Map();
  function node(type, data) {
    const id = Object.values(data)[0];
    if (nodes.has(id)) assert.deepEqual(nodes.get(id), {type,data});
    else nodes.set(id, {type,data});
    return id;
  }
  const edge = (edge, from, to) => edges.set(key(edge,from,to), {edge, from, to, data:{}});
  for (const [digest, row] of files) node('Artifact', {artifact_id:digest, path:'lake/original/'+digest,
    mime_type:types[row.format], byte_length:row.size});
  for (const o of effective) {
    node('Observation', {observation_id:o.id, source_id:o.sourceId, url:o.url, title:o.title,
      evidence:o.text, fetched_at:o.fetchedAt});
    const capture = node('Capture',{capture_id:'capture:'+o.id, batch_id:o.batchId, record_hash:o.recordHash,
      published_at:'',media_errors:0});
    edge('CapturedBy',o.id,capture);
  }
  const citations = new Map();
  for (const l of active) {
    const board = node('CivicBoard',{board_id:'board:'+l.board,name:l.board});
    const id = node('CivicRecord',{record_id:'record:'+l.observation,kind:l.kind,
      readability:l.status,superseded:String(l.superseded)});
    edge('FiledUnder',id,board);
    edge('Cites',id,l.observation);
    edge('RawRecord',l.observation,l.sha256);
    if (!l.superseded && l.date && ['minutes','agenda','packet'].includes(l.kind)) {
      const day = node('MeetingDay',{day_id:'day:'+key(board,l.date),day:l.date});
      edge('DocumentsDay',id,day);
      edge('ConvenedBy',day,board);
    }
    if (!l.superseded && current.get(l.sha256)?.url === l.url) citations.set(l.sha256, id);
  }
  const actionRows = [], totals = new Map(), counts = new Set(), timetable = new Map();
  for (const doc of docs) {
    const record = citations.get(doc.sha256);
    assert(record);
    for (const fact of doc.schedule) {
      const id = node('ServiceSchedule',{schedule_id:'schedule:'+key(doc.sha256,fact), service:fact.service,
        rule:fact.kind,period:fact.period,value:fact.value,evidence:fact.quote,locator:fact.page});
      edge('DescribedIn',id,record);
      timetable.set(id,{...fact,doc:doc.sha256});
    }
    for (const a of doc.actions) {
      const id = 'action:'+key(doc.sha256,a);
      if (counts.has(id)) continue;
      counts.add(id);
      node('CivicAction',{action_id:id,kind:a.type,category:a.category,disposition:a.status,
        locator:a.page,excerpt:a.quote});
      edge('FoundIn',id,record);
      if (a.number) {
        const subject = node('Subject',{subject_id:'civic:'+a.number,title:doc.board+' · '+a.number});
        const caseId = node('CivicCase',{case_id:'case:'+a.number,reference:a.number});
        edge('Concerns',caseId,subject);
        edge('Addresses',id,caseId);
      }
      actionRows.push({id,...a,doc:doc.sha256,day:doc.date,board:doc.board,kind:doc.kind});
    }
    for (const t of doc.totals) {
      const id = 'total:'+key(t.period,t.department,t.category);
      if (totals.has(id)) {
        assert.equal(totals.get(id).count,t.count,'Conflicting annual counts need review');
        continue;
      }
      node('ReportedTotal',{total_id:id,fiscal_period:t.period,department:t.department,
        category:t.category,quantity:t.count,locator:t.page});
      edge('TabulatedIn',id,record);
      totals.set(id,{...t,doc:doc.sha256});
    }
  }
  const schema = (await readFile(file('../ontology/dispatch.pg'),'utf8')) + '\n' + (await readFile(file('civic.pg'),'utf8'));
  const data = [...nodes.values(),...edges.values()].map(r => JSON.stringify(r)).join('\n') + '\n';
  const snapshot = key(schema,hash(data));
  const folder = join(dir, 'snapshots', snapshot);
  await mkdir(join(dir,'snapshots'),{recursive:true});
  const ready = existsSync(folder);
  const tmp = ready ? folder : await mkdtemp(join(dir,'snapshots','.candidate-'));
  const graph = localGraph(tmp);
  const query = file('civic.gq');
  if (!ready) {
    await writeFile(join(tmp,'schema.pg'),schema);
    await writeFile(join(tmp,'data.jsonl'),data);
    await graph.run('lint','--schema','schema.pg','--query',query);
    await graph.run('init',graph.target,'--schema','schema.pg');
    await graph.command('--as','act-publisher','load','--branch','main','--mode','append','--data','data.jsonl');
  }
  const read = async name => JSON.parse(await graph.command('query',name,'--branch','main','--query',query,'--format','json')).rows;
  const [records, docket, reported, days, schedules] = await Promise.all(['records','docket','totals','meetings','schedules'].map(read));
  assert.equal(schedules.length,timetable.size);
  assert.equal(records.length, observations.size);
  assert.equal(docket.length, actionRows.filter(a=>a.number).length);
  assert.equal(reported.length, totals.size);
  assert.equal(days.length, [...edges.values()].filter(e=>e.edge==='DocumentsDay').length);
  for (const row of records) assert.equal(observations.get(row.id.slice(7)).url, row.url);
  if (!ready) await rename(tmp, folder);
  // The latest projection is replaceable. Original bytes, receipts and Parquet
  // batches stay immutable and the normal Dispatch warehouse is never opened.
  const writeRows = (name, rows) => writeFile(join(dir,name+'.jsonl'), rows.map(r => JSON.stringify(r)).join('\n')+'\n');
  await writeRows('actions',actionRows);
  await writeRows('totals',[...totals.values()]);
  await writeRows('schedules',[...timetable.values()]);
  await run(duckdb(),['-no-init','-batch','-bail','warehouse.duckdb','-c',await readFile(file('warehouse.sql'),'utf8')],
    {cwd:dir,env:{HOME:dir,PATH:process.env.PATH}});
  const summary = {snapshot,batchId,nodes:nodes.size,edges:edges.size,records:records.length,
    originals:files.size,days:new Set(days.map(r=>key(r.board,r.day))).size,
    cases:new Set(docket.map(r=>r.reference)).size,citations:docket.length,totals:reported.length,schedules:schedules.length};
  // A single atomic read for the local browser, even while the next refresh runs.
  const listing = docs.map(({actions,totals,schedule,...rest}) => rest);
  await writeFile(join(dir,'verified.tmp'),JSON.stringify({summary,records,days,docket,reported,schedules,
    listing,links,motions:actionRows.filter(a=>a.type==='motion')}));
  await rename(join(dir,'verified.tmp'),join(dir,'verified.json'));
  return summary;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) console.log(await build());
