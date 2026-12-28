import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  _resetCalendarMemoryCacheForTests, listCalendarEvents, upsertCalendarEvent,
} from '../src/calendar/store.ts';
import { configureHabitatTransport } from '../src/sources/parallel.ts';
import { eventProposal } from './market-event.mjs';

const request = 'Add Winter Reading at Cornwall Library on January 9 at 4 pm.';
const event = { singleEvent: true, title: 'Winter Reading', location: 'Cornwall Library',
  date: '2027-01-09', time: '4:00 PM', url: '' };
let dir, prompt, reply;

beforeEach(async () => {
  const root = resolve('logs/habitat');
  await mkdir(root, { recursive: true });
  dir = await mkdtemp(resolve(root, 'market-event-'));
  vi.stubEnv('CORNWALL_LOCAL_DIR', dir);
  _resetCalendarMemoryCacheForTests();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2027-01-01T02:00:00Z'));
  reply = event;
  configureHabitatTransport(async (_, init) => {
    prompt = JSON.parse(JSON.parse(init.body).messages[1].content);
    return Response.json({ choices: [{ message: { content: JSON.stringify(reply) } }] });
  });
});

afterEach(async () => {
  vi.useRealTimers();
  configureHabitatTransport();
  _resetCalendarMemoryCacheForTests();
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});

it('previews the guide and button examples without ever calling Parallel', async () => {
  const model = vi.fn();
  configureHabitatTransport(model);
  const guide = await eventProposal('Add Winter Reading to the calendar. January 9 at 4 pm, Cornwall Library.');
  const button = await eventProposal('Add Winter Reading at Cornwall Library on January 9 at 4 pm to the calendar.');
  expect(guide.after).toBe(button.after);
  expect(guide.after).toContain('Winter Reading\n2027-01-09 at 4 pm ET\nCornwall Library');
  const another = await eventProposal('Please add Bake Sale to the calendar. May 5, 2027 at 11:30 AM, St. Peter’s Church. https://example.org/bake');
  expect(another.after).toContain('Bake Sale\n2027-05-05 at 11:30 AM ET\nSt. Peter’s Church\nhttps://example.org/bake');
  expect(await listCalendarEvents()).toEqual([]);
  await guide.apply();
  expect(await listCalendarEvents()).toMatchObject([{ title: event.title, date: event.date, location: event.location }]);
  await expect(button.apply()).rejects.toThrow(/already/);
  expect(model).not.toHaveBeenCalled();
});

it('rejects ambiguous or incomplete template fields locally', async () => {
  const model = vi.fn();
  configureHabitatTransport(model);
  for (const fields of ['January 9 at 4, Library', 'January 9 or 10 at 4 pm, Library', 'Friday at 4 pm, Library',
    'January 9 at 4 pm, TBD', 'January 9 at 4 pm, Library or Town Hall', 'January 9 at 4 pm, Library. http://example.org']) {
    await expect(eventProposal('Add Winter Reading to the calendar. ' + fields), fields).rejects.toThrow();
  }
  expect(model).not.toHaveBeenCalled();
  expect(await listCalendarEvents()).toEqual([]);
});

it('previews in Cornwall time and writes only an approved manual entry on confirmation', async () => {
  const url = 'https://cornwalllibrary.org/events/reading';
  reply = { ...event, url };
  const draft = await eventProposal(request + ' Register at ' + url + '.');
  expect(prompt).toMatchObject({ today: '2026-12-31', hour: 21 });
  expect(draft.before).toMatch(/no matching/i);
  for (const field of [event.date, '4 pm', event.title, event.location, url, 'Public']) expect(draft.after).toContain(field);
  expect(await listCalendarEvents()).toEqual([]);
  await draft.apply();
  expect(await listCalendarEvents()).toMatchObject([{ title: event.title, time: '4 pm', date: event.date,
    location: event.location, url, source: 'manual', status: 'approved', editedByHuman: true }]);
  await expect(draft.apply()).rejects.toThrow(/already/);
});

it('checks the date and start time again after a preview', async () => {
  reply = { ...event, date: '2027-01-01' };
  const draft = await eventProposal(request.replace('January 9', 'tomorrow'));
  vi.setSystemTime(new Date('2027-01-01T21:05:00Z'));
  await expect(draft.apply()).rejects.toThrow(/future/);
  expect(await listCalendarEvents()).toEqual([]);
});

it('preserves a hidden or pending match even with a different ID and title punctuation', async () => {
  const draft = await eventProposal(request);
  const row = await upsertCalendarEvent({ id: 'town-8', title: 'Winter reading!', date: event.date, status: 'hidden' });
  await expect(draft.apply()).rejects.toThrow(/already/);
  await expect(eventProposal(request)).rejects.toThrow(/already/);
  expect(await listCalendarEvents()).toEqual([row]);
});

it('refuses a second simultaneous confirmation', async () => {
  const a = await eventProposal(request);
  const b = await eventProposal(request);
  const saved = await Promise.allSettled([a.apply(), b.apply()]);
  expect(saved.filter(item => item.status === 'fulfilled')).toHaveLength(1);
  expect(await listCalendarEvents()).toHaveLength(1);
});

it('rejects incomplete requests, guesses, conflicting dates, unsafe links and unreviewed fields', async () => {
  for (const [input, change] of [
    ['', {}], ['Add a reading', {}], [request.replace('January 9', 'Friday'), {}],
    [request.replace('January 9', 'February 30'), { date: '2027-03-02' }],
    [request.replace('January 9', '2026-01-09'), { date: '2026-01-09' }],
    [request + ' And on January 10.', {}], [request.replace('4 pm', '4'), {}],
    [request.replace('4 pm', '3 or 4 pm'), {}], [request.replace('4 pm', '04:00'), { time: '4 am' }],
    [request, { time: '5 pm' }], [request, { title: 'Invented title' }], [request, { location: 'Market' }],
    [request, { singleEvent: false }], [request, { id: 'replace' }], [request, { url: 'https://example.org/' }],
    [request + ' https://example.org/event', { url: 'https://example.org' }],
    ...['javascript:alert(1)', 'http://unsafe.example', 'https://me@unsafe.example', 'https:///bad.example',
      'https://localhost'].map(url => [request + ' ' + url, { url }]),
  ]) {
    reply = { ...event, ...change };
    await expect(eventProposal(input), input).rejects.toThrow();
  }
  expect(await listCalendarEvents()).toEqual([]);
});
