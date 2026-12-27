import test from 'node:test';
import assert from 'node:assert/strict';
import { civicToolDefinitions, createCivicTools } from './tools.mjs';

const doc = (id, pages, date='2026-03-09') => ({
  board:'Inland Wetlands', date, kind:'minutes', pages,
  sha256:id.repeat(64), format:'pdf', url:'https://www.cornwallct.gov/'+id,
});
const motion='Moved to approve the application. The motion to approve carried unanimously.';
const march=doc('a',['IWA #698 Great Hollow Road',motion]);
const feb=doc('b',['IWA #698 Great Hollow Road tabled.'],'2026-02-03');
const annual={...doc('c',['Annual report']),kind:'report'};
const station={...doc('d',['Transfer Station']),kind:'hours'};
const args={listing:[march,feb,annual,station]};

test('schemas expose only bounded, named read operations and record identifiers',()=>{
  const tools=createCivicTools(args);
  assert.deepEqual(civicToolDefinitions.map(d=>d.name),Object.keys(tools));
  for(const {parameters} of civicToolDefinitions) assert.equal(parameters.additionalProperties,false);
  const {read_record_page:read}=tools;
  assert.equal(read({sha256:march.sha256,page:2})[0].text,motion);
  for(const page of [0,-1,1.5,3,'1']) assert.deepEqual(read({sha256:march.sha256,page}),[]);
  for(const sha256 of ['../data','f'.repeat(64)]) assert.deepEqual(read({sha256,page:1}),[]);
});

test('case history, board search and motions resolve a vote on the page after the case title',()=>{
  const row={reference:'IWA-698',locator:1};
  const t=createCivicTools({...args,docket:[
    {...row,url:feb.url,disposition:'Tabled',excerpt:feb.pages[0]},
    {...row,url:march.url,disposition:'Approved',excerpt:march.pages[0]+' … '+motion},
  ],motions:[{doc:march.sha256,board:march.board,day:march.date,page:2,quote:motion}]});
  const cases=t.get_case_history({reference:'IWA #698'});
  assert.deepEqual(cases.map(r=>r.page),[2,1]);
  assert.deepEqual(t.get_case_history({reference:'IWA-69'}),[]);
  const q={board:'Inland Wetlands Commission',query:'Great Hollow Road',date:'2026-03-09'};
  assert.deepEqual(t.search_town_records({...q,kind:'motions'}),cases.slice(0,1));
  assert.equal(t.search_town_records({date:'2026-03',kind:'motions'})[0].text,motion);
  assert.equal(t.search_town_records({...q,date:'2026-02'})[0].sha256,feb.sha256);
  assert.deepEqual(t.search_town_records({...q,board:'Board of Finance'}),[]);
});

test('reported totals preserve original categories and the distinction between fiscal and calendar years',()=>{
  const row={url:annual.url,locator:1,department:'Zoning permits',period:'2025-2026',category:'Generators',quantity:11};
  const {get_permit_totals:totals}=createCivicTools({...args,reported:[
    row,row,{...row,category:'Decks',quantity:6},{...row,period:'2025',department:'CT DECD',category:'Housing',quantity:12},
  ]});
  const [count]=totals({category:'generator permits',year:'FY 2025–26'});
  assert.match(count.title,/fiscal year 2025-2026/);
  assert.equal(count.text,'Generators 11');
  assert.match(totals({category:'housing',year:'2025'})[0].title,/calendar year 2025/);
  assert.deepEqual(totals({category:'housing',year:'2024-25'}),[]);
  assert.deepEqual(totals({category:'generators',year:'2024-2025'}),[]);
});

test('service hours, exceptions, school terms and snow days use the requested period',()=>{
  const row=(service,period,kind,value)=>({service,period,kind,value,locator:1,url:station.url});
  const {get_service_schedule:schedule}=createCivicTools({...args,schedules:[
    row('Transfer Station','Sunday','Regular hours','8 am–11 am'),
    row('Transfer Station','Sunday','Waste restrictions','No bulk waste'),
    row('Town offices and departments','2026-12-31','Holiday hours','Close at noon'),
    row('Town Clerk','Monday–Thursday','Regular hours','9 am–4 pm'),
    row('Region 1 schools','2026-12-23/2026-12-31','School closed','Holiday Recess'),
    row('Region 1 schools','2025-2026','Reported snow days','6'),
  ]});
  assert.match(schedule({service:'Transfer Station',date:'2026-12-27'})[0].text,/8 am–11 am.*No bulk/);
  assert.match(schedule({service:'Town Hall',date:'2026-12-31'})[0].text,/noon/);
  assert.match(schedule({service:'Town Hall',date:'2026-12-30'})[0].text,/9 am/);
  assert.match(schedule({service:'Region 1',date:'2026-12-26'})[0].text,/Holiday Recess/);
  assert.match(schedule({service:'schools',date:'2025-26'})[0].text,/Reported snow days · 6/);
  assert.deepEqual(schedule({service:'schools',date:'2026-12-22'}),[]);
});

test('page and text searches omit superseded records, meeting credentials and contact details',()=>{
  const page='Bridge repair. https://example.zoom.us/j/999 Meeting ID: 113 456 7890 Passcode: EXAMPLE contact@example.org 555-123-4567 '+'proposal '.repeat(600);
  const listing=Array.from('abcdef012345',c=>doc(c,[page]));
  listing[0].superseded=true;
  const t=createCivicTools({listing});
  const results=t.search_town_records({query:'bridge repair'});
  assert.equal(results.length,8);
  assert.deepEqual(t.read_record_page({sha256:listing[0].sha256,page:1}),[]);
  for(const r of [...results,...t.read_record_page({sha256:listing[1].sha256,page:1})]){
    assert.doesNotMatch(r.text,/zoom|113|example|555|passcode/i);
    assert.ok(r.text.length<=4801);
  }
});
