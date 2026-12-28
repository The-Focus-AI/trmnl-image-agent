import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { weeklyProposal } from './market-weekly.mjs';
import { updateWeeklyNewsletterDraft } from '../src/calendar/newsletter.ts';
import {
  _resetCalendarMemoryCacheForTests, getNewsletterDraft, updateCalendarEvent, upsertCalendarEvent,
} from '../src/calendar/store.ts';
import { configureEditorialQueue } from '../src/editorial.ts';
import { configureHabitatTransport } from '../src/sources/parallel.ts';

let dir, answer, transport, prompt, story;
const next = '2027-W01';
const photo = '1'.repeat(64);
const request = 'Draft a note inviting neighbors to the library and include the photo.';

beforeEach(async () => {
  const root = resolve('logs/habitat');
  await mkdir(root, { recursive: true });
  dir = await mkdtemp(resolve(root, 'market-weekly-'));
  vi.stubEnv('CORNWALL_LOCAL_DIR', dir);
  _resetCalendarMemoryCacheForTests();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2027-01-04T02:00:00Z')); // Still Sunday evening in Cornwall.
  story = { id: 'reading', enabled: true, kind: 'story', status: 'eligible', title: 'Library news',
    source: 'Cornwall Library', summary: 'Winter reading group', url: 'https://example.org/library', photoIds: [photo] };
  configureEditorialQueue(async () => ({
    stories: [story, { ...story, id: 'held', title: 'Held story', status: 'held' }],
    photos: [{ id: photo, storyId: story.id, sourceUrl: 'https://www.instagram.com/p/Abc/',
      credit: '@cornwalllibrary', alt: 'The reading room' }],
  }), () => { throw Error('Must never publish photos'); });
  await upsertCalendarEvent({ id: 'prior', title: 'Sunday supper', date: '2027-01-03' });
  await upsertCalendarEvent({ id: 'book', title: 'Library talk', date: '2027-01-04', time: '4 pm' });
  await upsertCalendarEvent({ id: 'hike', title: 'Morning hike', date: '2027-01-06' });
  await upsertCalendarEvent({ id: 'pending', title: 'Not confirmed', date: '2027-01-05', status: 'pending' });
  answer = {
    subject: 'Winter reading', introNote: 'Visit the library this week.',
    events: ['e1'], stories: ['s1'], photos: ['p1'],
  };
  transport = vi.fn(async (_, init) => {
    prompt = JSON.parse(JSON.parse(init.body).messages[1].content);
    return Response.json({ choices: [{ message: { content: JSON.stringify(answer) } }] });
  });
  configureHabitatTransport(transport);
});

afterEach(async () => {
  vi.useRealTimers();
  configureEditorialQueue();
  configureHabitatTransport();
  _resetCalendarMemoryCacheForTests();
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});

it('drafts the quoted example from the first three upcoming suggestions without a model', async () => {
  vi.setSystemTime(new Date('2027-01-06T14:00:00Z'));
  await upsertCalendarEvent({ id: 'bake', title: 'Bake sale', date: '2027-01-07' });
  await upsertCalendarEvent({ id: 'club', title: 'Bird club', date: '2027-01-08' });
  await upsertCalendarEvent({ id: 'concert', title: 'Concert', date: '2027-01-09' });
  const proposal = await weeklyProposal('Draft this week’s email. Open with “Apple turnovers are back.” Include three local events.');
  expect(proposal.weekId).toBe(next);
  expect(proposal.after).toContain('Market note: Apple turnovers are back.');
  expect(proposal.after).not.toMatch(/Library talk|Not confirmed|Concert/);
  expect(await getNewsletterDraft(next)).toBeNull();
  await proposal.apply();
  expect(await getNewsletterDraft(next)).toMatchObject({
    status: 'draft', introNote: 'Apple turnovers are back.', includedEventIds: ['hike', 'bake', 'club'],
  });
  expect(transport).not.toHaveBeenCalled();
});

it('uses a numeric count for next week while retaining the draft subject, stories and photos', async () => {
  await updateWeeklyNewsletterDraft(next, { subject: 'Market news', includedStoryIds: ['reading'], includedPhotoIds: [photo] });
  const proposal = await weeklyProposal('Draft next week\'s email. Open with "Don’t miss Friday’s pie sale!" Include 1 local event.');
  expect(proposal.weekId).toBe(next);
  expect(proposal.after).toContain('Library talk');
  expect(proposal.after).not.toContain('Morning hike');
  await proposal.apply();
  expect(await getNewsletterDraft(next)).toMatchObject({
    status: 'draft', subject: 'Market news', introNote: 'Don’t miss Friday’s pie sale!',
    includedEventIds: ['book'], includedStoryIds: ['reading'], includedPhotoIds: [photo],
  });
  expect(transport).not.toHaveBeenCalled();
});

it('never invents an event or pulls from another week to meet the requested count', async () => {
  const proposal = await weeklyProposal('Draft this week’s email. Open with “See you next week!” Include 3 local events.', 'next');
  expect(proposal.weekId).toBe('2026-W53');
  await proposal.apply();
  expect((await getNewsletterDraft(proposal.weekId)).includedEventIds).toEqual(['prior']);
  expect(transport).not.toHaveBeenCalled();
});

it('still uses the model when the request includes extra instructions', async () => {
  const custom = 'Draft next week’s email. Open with “See you soon!” Include three local events. Add a photo.';
  await weeklyProposal(custom, 'next');
  expect(prompt.request).toBe(custom);
  expect(transport).toHaveBeenCalledTimes(1);
});

it('uses the Cornwall week and shows a preview before saving the exact selections, without a second model call', async () => {
  const proposal = await weeklyProposal(request, 'next');
  expect(proposal.weekId).toBe(next);
  expect(prompt).toMatchObject({ request, today: '2027-01-03', from: '2027-01-04', through: '2027-01-10' });
  expect(JSON.stringify(prompt)).not.toMatch(/Held story|Not confirmed|Sunday supper/);
  expect(proposal.before).toContain('Morning hike');
  expect(proposal.after).not.toContain('Morning hike');
  for (const text of [answer.subject, answer.introNote, 'Library talk', 'The reading room', 'Library news']) {
    expect(proposal.after).toContain(text);
  }
  expect(await getNewsletterDraft(next)).toBeNull();
  await proposal.apply();
  expect(await getNewsletterDraft(next)).toMatchObject({
    status: 'draft', subject: answer.subject, introNote: answer.introNote,
    includedEventIds: ['book'], includedStoryIds: ['reading'], includedPhotoIds: [photo],
  });
  expect(transport).toHaveBeenCalledTimes(1);
});

it('starts with an existing draft and supports clearing selections in the current week', async () => {
  await updateWeeklyNewsletterDraft('2026-W53', { subject: 'Saved draft', introNote: 'Welcome.', includedEventIds: ['prior'] });
  Object.assign(answer, { events: [], stories: [], photos: [] });
  const proposal = await weeklyProposal('Remove all selections.', 'current');
  expect(proposal.weekId).toBe('2026-W53');
  expect(proposal.before).toContain('Saved draft');
  expect(proposal.before).toContain('Sunday supper');
  expect(prompt.events[0].selected).toBe(true);
  await proposal.apply();
  expect((await getNewsletterDraft('2026-W53')).includedEventIds).toEqual([]);
});

it.each([{ events: ['pending'] }, { photos: ['s1'] }, { stories: ['s2'] }, { status: 'published' }])(
  'rejects unknown selections and unsafe actions %j', async invalid => {
    Object.assign(answer, invalid);
    await expect(weeklyProposal(request, 'next')).rejects.toThrow();
    expect(await getNewsletterDraft(next)).toBeNull();
  });

it('does not edit an already published issue or overwrite a concurrent publication', async () => {
  const proposal = await weeklyProposal(request, 'next');
  await updateWeeklyNewsletterDraft(next, { subject: 'Final copy' });
  await updateWeeklyNewsletterDraft(next, {}, 'publish');
  await expect(proposal.apply()).rejects.toThrow(/published/);
  await expect(weeklyProposal(request, 'next')).rejects.toThrow(/published/);
  expect(transport).toHaveBeenCalledTimes(1);
  expect(await getNewsletterDraft(next)).toMatchObject({ status: 'published', subject: 'Final copy' });
});

it('keeps another editor’s changes', async () => {
  const proposal = await weeklyProposal(request, 'next');
  await updateWeeklyNewsletterDraft(next, { subject: 'Revised' });
  await expect(proposal.apply()).rejects.toThrow(/changed/);
  expect((await getNewsletterDraft(next)).subject).toBe('Revised');
});

it('checks source copy and editorial eligibility again at approval', async () => {
  const proposal = await weeklyProposal(request, 'next');
  await updateCalendarEvent('book', { summary: 'Registration now required' });
  await expect(proposal.apply()).rejects.toThrow(/changed/);
  const second = await weeklyProposal(request, 'next');
  story.status = 'held';
  await expect(second.apply()).rejects.toThrow(/changed/);
  expect(await getNewsletterDraft(next)).toBeNull();
});

it('retains existing selections beyond the recent stories offered to the model', async () => {
  const stories = Array.from({length: 60}, (_, i) => ({ ...story, id: 'story' + i, title: 'Coverage ' + i }));
  configureEditorialQueue(async () => ({ stories, photos: [] }));
  await updateWeeklyNewsletterDraft(next, { includedStoryIds: ['story59'] });
  answer.stories = ['s41'];
  answer.photos = [];
  const proposal = await weeklyProposal(request, 'next');
  expect(prompt.stories).toHaveLength(41);
  expect(prompt.stories.at(-1)).toMatchObject({ ref: 's41', selected: true });
  expect(proposal.before).toContain('Coverage 59');
  await proposal.apply();
  expect((await getNewsletterDraft(next)).includedStoryIds).toEqual(['story59']);
});
