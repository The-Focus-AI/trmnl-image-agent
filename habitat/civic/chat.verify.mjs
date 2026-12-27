import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cornwallClock, civicPrompt, instructions} from './chat.mjs';
import {civicToolDefinitions} from './tools.mjs';

test('the civic prompt names the same tools that the agent can call',()=>{
  const now=new Date('2027-01-01T04:59:00Z');
  const prompt=civicPrompt(now);
  assert.ok(prompt.includes(instructions));
  for(const {name,description} of civicToolDefinitions){
    assert.ok(prompt.includes(name));
    assert.ok(prompt.includes(description));
  }
  assert.match(prompt,/America\/New_York.*Thursday, December 31, 2026.*11:59 PM EST/);
  assert.match(prompt,/Tomorrow is Friday, January 1, 2027/);
});

test('the clock section uses local calendar dates across both daylight saving changes',()=>{
  const spring=cornwallClock(new Date('2026-03-09T03:30:00Z'));
  const fall=cornwallClock(new Date('2026-11-01T04:30:00Z'));
  assert.match(spring,/Today is Sunday, March 8, 2026.*11:30 PM EDT/);
  assert.match(spring,/Yesterday was Saturday, March 7, 2026/);
  assert.match(fall,/Today is Sunday, November 1, 2026/);
  assert.match(fall,/Tomorrow is Monday, November 2, 2026/);
});
