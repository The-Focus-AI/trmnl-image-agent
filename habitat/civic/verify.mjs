import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { hash } from '../warehouse/provenance.mjs';
import { build } from './build.mjs';

test('two meeting days and two URLs can share one original and one citation', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'dispatch-civic-'));
  t.after(() => rm(dir,{recursive:true,force:true}));
  const raw=Buffer.from('Minutes of two meetings');
  const sha256=hash(raw);
  const file=join(dir,'lake/original',sha256);
  await mkdir(join(dir,'lake/original'),{recursive:true});
  await writeFile(file,raw);
  const row={board:'Inland Wetlands',date:'2026-03-09',kind:'minutes',title:'Meeting minutes',
    url:'https://www.cornwallct.gov/one',sha256,format:'pdf',size:raw.length,
    status:'ok',superseded:false,fetched:'2026-03-14T12:00:00Z'};
  const links=[row,{...row,date:'2026-03-10'},{...row,url:'https://www.cornwallct.gov/two'},
    {board:row.board,date:'2026-01-01',kind:'minutes',url:'https://www.cornwallct.gov/missing',issue:'HTTP 404'}];
  const action={type:'case',number:'IWA-698',status:'Approved',category:'Wetlands application',page:1,quote:'Motion carried.'};
  const doc={...row,pages:[raw.toString()],actions:[action,action],ocr:[],sparse:[],totals:[],schedule:[]};
  await writeFile(join(dir,'links.jsonl'),links.map(l=>JSON.stringify(l)).join('\n'));
  await writeFile(join(dir,'documents.jsonl'),JSON.stringify(doc));
  const first=await build(dir);
  assert.deepEqual([first.days,first.originals,first.records,first.cases,first.citations],[2,1,2,1,1]);
  assert.deepEqual(await build(dir),first);
  const snapshot=await readFile(join(dir,'verified.json'),'utf8');
  assert.equal(JSON.parse(snapshot).docket[0].url,row.url);
  await writeFile(file, 'Changed');
  await assert.rejects(build(dir),{code:'ERR_ASSERTION'});
  assert.equal(await readFile(join(dir,'verified.json'),'utf8'),snapshot);
});
