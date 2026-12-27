import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCivicTools} from './tools.mjs';

test('read the name of the mover from the vote page, separately from the applicant',()=>{
  const motion='moved to approve the application for a subdivision. The motion to approve carried unanimously.';
  const url='https://www.cornwallct.gov/example';
  const doc={url,board:'Inland Wetlands',date:'2026-03-09',kind:'minutes',format:'pdf',sha256:'c'.repeat(64),
    pages:['IWA #698 – Example Applicant','With no further discussion I. Tyson '+motion]};
  const t=createCivicTools({listing:[doc],docket:[{url,reference:'IWA-698',disposition:'Approved',locator:1,
    excerpt:doc.pages[0]+' … '+motion}]});
  const [result]=t.get_case_history({reference:'IWA-698'});
  assert.equal(result.page,2);
  assert.match(result.text,/Example Applicant .*I\. Tyson moved to approve/);
});

test('separate dates for bundled minutes remain searchable',()=>{
  const row={board:'Board of Selectmen',date:'2025-01-07',kind:'minutes',sha256:'a'.repeat(64),
    format:'pdf',pages:['A bridge repair project.'],url:'https://www.cornwallct.gov/minutes'};
  const {search_town_records:search}=createCivicTools({listing:[row],links:[row,{...row,date:'2025-01-08'}]});
  const q={board:row.board,query:'bridge repair'};
  assert.match(search({...q,date:'2025-01-08'})[0].title,/2025-01-08/);
  assert.deepEqual(search({...q,date:'2025-01-09'}),[]);
});
