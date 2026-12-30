import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET, POST } from '../../api/newsletter.js';
import { parseWeekIdToWindow, suggestedEvents } from '../calendar/newsletter.js';
import {
  _resetCalendarMemoryCacheForTests, getNewsletterDraft, updateCalendarEvent, upsertCalendarEvent,
} from '../calendar/store.js';
import { configureEditorialQueue, type EditorialStory } from '../editorial.js';
import { markManagedEditor } from '../managed-access.js';
import { WEEKLY_SCRIPT } from '../render/weekly-editor.js';
import { configureHabitatTransport } from '../sources/parallel.js';

const route = 'http://localhost/api/newsletter';
const weekId = '2026-W53';
const photoId = 'a'.repeat(64);
const original = 'https://www.instagram.com/p/Example/';
const article = 'https://lakevillejournal.com/cornwall-library';
const entry: EditorialStory = {
  id: 'library', title: 'Books & neighbors', summary: 'A new reading group <opens> for winter.',
  url: article, source: 'The Lakeville Journal', sourceId: 'journal', policy: 'regional',
  status: 'promoted', publishedAt: '2026-12-21T16:00:00Z', photoIds: [photoId],
  cornwallRelevant: true, kind: 'story', inEdition: false, enabled: true,
};

function request(search: string, body?: object) {
  const req = new Request(route + search, body ? { method: 'POST', body: JSON.stringify(body) } : {});
  markManagedEditor(req);
  return req;
}

async function read(search = '?weekId=' + weekId) {
  const response = await GET(request(search));
  expect(response.status).toBe(200);
  return response.json();
}

function write(edits: object) {
  return POST(request('', { weekId, action: 'update', ...edits }));
}

it.each([
  ['?weekId=2026-W52', '?weekId=2026-W52'],
  ['?weekId=2026-W54', ''],
  ['', ''],
])('opens the weekly email link %s and previews the requested edition', async (search, expected) => {
  const control = () => ({ value: '', dataset: {}, addEventListener() {}, setAttribute() {}, querySelectorAll: () => [] });
  const controls = new Map<string, ReturnType<typeof control>>();
  const byId = (id: string) => {
    if (!controls.has(id)) controls.set(id, control());
    return controls.get(id)!;
  };
  const selected = expected ? '2026-W52' : weekId;
  const deskRequest = vi.fn().mockResolvedValueOnce({
    ...parseWeekIdToWindow(selected), events: [], stories: [], photos: [], suggestedEventIds: [],
    draft: { subject: 'Market news', introNote: 'See you Saturday.' },
  }).mockResolvedValueOnce({ draft: {} });
  const editor = runInNewContext(WEEKLY_SCRIPT + '\nweeklyEditor()', {
    window: { location: new URL('https://cornwallmarket.com/api/admin' + search + '#newsletter'), addEventListener() {} },
    byId, URLSearchParams, deskRequest, clearTimeout,
  });
  await editor.load();
  expect(deskRequest).toHaveBeenNthCalledWith(1, '/api/newsletter' + expected);
  expect(byId('nl-week-input').value).toBe(selected);
  expect(deskRequest).toHaveBeenNthCalledWith(2, '/api/newsletter', expect.objectContaining({
    action: 'preview', weekId: selected, subject: 'Market news', introNote: 'See you Saturday.',
  }));
});

it('opens the photo picker with available and selected counts and keeps the private photo URL out of exported HTML', async () => {
  const privateId = 'b'.repeat(64);
  const tab = { dataset: { kind: 'photos' }, count: { textContent: '' }, focus: vi.fn(),
    setAttribute() {}, querySelector() { return this.count; } };
  const controls = new Map();
  const byId = (id: string) => {
    if (!controls.has(id)) controls.set(id, {
      value: id === 'nl-mode' ? 'preview' : '', dataset: {}, setAttribute() {},
      addEventListener() {}, querySelectorAll: () => [tab], querySelector: () => tab,
    });
    return controls.get(id);
  };
  const html = '<img src="https://cornwallmarket.com/whats-on?photo=' + photoId + '">';
  const deskRequest = vi.fn().mockResolvedValueOnce({
    ...parseWeekIdToWindow(weekId), events: [], stories: [], suggestedEventIds: [],
    photos: [{ id: privateId, alt: 'Snow', handle: 'farm' }], suggestedSubject: 'December', draft: null,
  }).mockResolvedValueOnce({ draft: {} });
  const editor = runInNewContext(WEEKLY_SCRIPT + '\nweeklyEditor()', {
    window: { location: new URL(route), addEventListener() {} },
    byId, URLSearchParams, deskRequest, clearTimeout, esc: String, deskImage: String,
  });
  await editor.load();
  expect(byId('nl-choose-photos').textContent).toBe('Choose photos (1)');
  expect(byId('nl-options').innerHTML).not.toContain('<img');
  byId('nl-only').checked = true;
  byId('nl-search').value = 'no matches';
  byId('nl-choose-photos').onclick();
  expect(byId('nl-extras').open).toBe(true);
  expect(tab.focus).toHaveBeenCalled();
  expect(tab.count.textContent).toBe('0 of 1');
  expect(byId('nl-options').innerHTML).toContain('/api/dispatch/editorial/photo/' + privateId);
  const draft = { subject: 'December', includedPhotoIds: [privateId], html };
  deskRequest.mockResolvedValueOnce({
    ...parseWeekIdToWindow(weekId), events: [], stories: [], suggestedEventIds: [],
    photos: [{ id: privateId, alt: 'Snow', handle: 'farm' }], draft,
  }).mockResolvedValueOnce({ draft });
  editor.invalidate();
  await editor.load();
  expect(tab.count.textContent).toBe('1 of 1');
  expect(byId('nl-preview-iframe').srcdoc).toContain('/api/dispatch/editorial/photo/' + privateId);
  expect(draft.html).toBe(html);
});

describe('Weekly email editor', () => {
  let dir: string;
  let story: EditorialStory;
  const archive = vi.fn(async (_ids: string[]) => {});
  beforeEach(async () => {
    const root = resolve('logs/habitat');
    await mkdir(root, { recursive: true });
    dir = await mkdtemp(resolve(root, 'weekly-test-'));
    vi.stubEnv('CORNWALL_LOCAL_DIR', dir);
    vi.stubEnv('PARALLEL_API_KEY', '');
    _resetCalendarMemoryCacheForTests();
    archive.mockClear();
    story = { ...entry };
    configureEditorialQueue(async () => ({
      stories: [story, { ...entry, id: 'pending', status: 'pending', title: 'Unreviewed item' }],
      photos: [{
        id: photoId, storyId: 'library', url: '/api/dispatch/photo/' + photoId, sourceUrl: original,
        credit: '@cornwalllibrary', alt: 'Inside the "reading room"',
      }],
    }), archive);
    await upsertCalendarEvent({ id: 'first', date: '2026-12-28', title: 'Monday reading' });
    await upsertCalendarEvent({ id: 'last', date: '2027-01-03', title: 'Sunday choir' });
    await upsertCalendarEvent({ id: 'held', date: '2027-01-01', title: 'Tentative', status: 'pending' });
    await upsertCalendarEvent({ id: 'next', date: '2027-01-04', title: 'Next week' });
  });
  afterEach(async () => {
    vi.useRealTimers();
    configureEditorialQueue();
    configureHabitatTransport();
    _resetCalendarMemoryCacheForTests();
    vi.unstubAllEnvs();
    await rm(dir, { recursive: true, force: true });
  });

  it('starts a fresh week with a subject and upcoming events, without generating copy or saving a preview', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-30T18:00:00Z'));
    const transport = vi.fn(async () => { throw Error('Unexpected generation'); });
    configureHabitatTransport(transport);
    await upsertCalendarEvent({ id: 'walk', date: '2027-01-02', title: 'New Year’s Dog Walk – Cooley Preserve', time: '10 am',
      location: 'Cooley Preserve', url: 'https://cornwallct.org/event/new-year-walk' });
    await upsertCalendarEvent({ id: 'closed', date: '2027-01-01', title: 'Library closed for the holiday' });
    const editor = await read();
    expect(editor).toMatchObject({
      nextWeekId: '2027-W01', suggestedSubject: 'Around Cornwall, Dec 28 to Jan 3',
      suggestedEventIds: ['walk', 'last'], draft: null,
    });
    expect(editor.events.map((e: { id: string }) => e.id)).toEqual(['first', 'closed', 'walk', 'last']);
    expect(editor.events.find((e: { id: string }) => e.id === 'walk').displayTitle).toEqual('New Year’s Dog Walk');
    const introNote = 'Soup is back at the Market. Come say hello!';
    const { draft } = await (await write({ action: 'preview', introNote })).json();
    expect(draft).toMatchObject({ subject: editor.suggestedSubject, introNote, includedEventIds: ['walk', 'last'],
      includedStoryIds: [], includedPhotoIds: [] });
    for (const output of [draft.html, draft.markdown, draft.plainText]) {
      expect(output).toContain('From the Market');
      expect(output).toContain(introNote);
      expect(output).toContain('https://cornwallct.org/event/new-year-walk');
      expect(output).toContain('https://cornwallmarket.com/whats-on#calendar');
      expect(output.indexOf(introNote)).toBeLessThan(output.indexOf('New Year’s Dog Walk'));
      expect(output).not.toMatch(/Monday reading|Library closed|Tentative|Next week|Housatonic River/);
    }
    expect(await getNewsletterDraft(weekId)).toBeNull();
    const saved = await POST(request('', { weekId, introNote }));
    expect(saved.status).toBe(200);
    expect((await read()).draft.includedEventIds).toEqual(editor.suggestedEventIds);
    expect(transport).not.toHaveBeenCalled();
    await write({ includedEventIds: ['closed'], subject: 'Our winter hours' });
    expect((await read()).draft).toMatchObject({ includedEventIds: ['closed'], subject: 'Our winter hours' });
  });

  it('combines duplicate Chronicle and organizer sessions while preserving separate times and venues', async () => {
    const reading = await upsertCalendarEvent({ id: 'print', date: '2026-12-26', title: 'Boxing Day Reading',
      time: '4–5 pm', location: 'North Cornwall Meeting House', source: 'chronicle', editedByHuman: false,
      url: 'https://cornwallchronicle.org/december.pdf' });
    const organizer = { ...reading, id: 'organizer', title: 'Boxing Day Reading – North Cornwall Meeting House',
      source: 'parallel-extract' as const, url: 'https://cornwalllibrary.org/event/boxing-day-reading-2026/',
      time: '4:00 pm - 5:00 pm', location: 'North Cornwall Meeting House, West Cornwall, CT' };
    const candidates = [
      reading, organizer,
      { ...reading, id: 'later', time: '7:00 pm' },
      { ...reading, id: 'other', location: 'Town Hall' },
      { ...reading, id: 'earlier', time: '11 am' },
      { ...reading, id: 'morning', time: '10:45' },
    ];
    expect(suggestedEvents(candidates, new Date('2026-12-26T17:00:00Z')).map(e => e.id))
      .toEqual(['other', 'organizer', 'later']);
    expect(suggestedEvents(candidates, new Date('2026-12-26T22:00:00Z')).map(e => e.id)).toEqual(['later']);
    const breakfast = { ...reading, title: 'Senior Breakfast', time: '9:30 am', location: 'Cornwall Inn' };
    expect(suggestedEvents([
      breakfast,
      { ...breakfast, title: 'Community/Senior Breakfast', time: '9:30–10:30 am', id: 'grid' },
      { ...breakfast, time: '11:30', id: 'second-session' },
      { ...breakfast, date: '2026-12-27', id: 'next-day' },
    ], new Date('2026-12-26T12:00:00Z')).map(e => e.id)).toEqual(['grid', 'second-session', 'next-day']);
  });

  it('uses Cornwall time and leaves out private functions, notices and offers while keeping all-day outings', async () => {
    const event = await upsertCalendarEvent({ id: 'fair', date: '2026-12-28', title: 'Winter fair', time: 'All day' });
    const notices = ['Private party', 'Annual meeting for members only', 'ZBA', 'Christmas Day', 'Open studio canceled',
      'Online book discussion', 'Winter ticket deadline', 'Flash sale', 'Library Board meeting'];
    const events = [...notices.map((title, i) => ({ ...event, id: 'notice' + i, title })), event,
      { ...event, id: 'hearing', title: 'Planning and Zoning public hearing', time: '7:30 pm' },
      { ...event, id: 'past', title: 'Bake sale', time: '6 pm' },
      { ...event, id: 'pending', status: 'pending' as const },
      { ...event, id: 'hidden', status: 'hidden' as const },
    ];
    expect(suggestedEvents(events, new Date('2026-12-29T00:00:00Z')).map(e => e.id)).toEqual(['hearing', 'fair']);
    expect(suggestedEvents(events, new Date('2026-12-29T05:00:00Z'))).toEqual([]);
  });

  it('returns approved events from Monday through Sunday for both week parameters', async () => {
    const editor = await read('?week=' + weekId);
    expect(editor).toMatchObject({
      weekStartIso: '2026-12-28', weekEndIso: '2027-01-03', canGenerate: false, draft: null,
      events: [{ id: 'first' }, { id: 'last' }], stories: [{ id: 'library' }], photos: [{ id: photoId }],
    });
    expect((await read('?weekId=2027-W01')).events).toMatchObject([{ id: 'next' }]);
    expect(parseWeekIdToWindow('2027-W53')).toBeNull();
    expect((await GET(request('?weekId=2027-W53'))).status).toBe(400);
    expect((await write({ weekId: '2027-W00' })).status).toBe(400);
  });

  it('previews selected items across editions without writing a draft or generating text', async () => {
    const response = await write({
      action: 'preview', subject: '', introNote: '',
      includedEventIds: ['last'], includedPhotoIds: [photoId], includedStoryIds: ['library', 'library'],
    });
    expect(response.status).toBe(200);
    const { draft } = await response.json();
    expect(draft.includedStoryIds).toEqual(['library']);
    for (const output of [draft.html, draft.markdown, draft.plainText]) {
      expect(output).toContain('Sunday choir');
      expect(output).toContain(article);
      expect(output).toContain(original);
      expect(output).toContain('@cornwalllibrary');
      expect(output).not.toMatch(/Monday reading|Unreviewed item|Tentative|Next week|\/api\/dispatch\/photo/);
    }
    expect(draft.html).toContain('Books &amp; neighbors');
    expect(draft.html).toContain('&lt;opens&gt;');
    expect(draft.html).toContain('alt="Inside the &quot;reading room&quot;"');
    expect(draft.html).toContain(`src="https://cornwallmarket.com/whats-on?photo=${photoId}"`);
    expect(draft.markdown).toContain('![Inside the "reading room"]');
    expect(await getNewsletterDraft(weekId)).toBeNull();
  });

  it('keeps independent selections across saves, even when the editor deselects everything', async () => {
    const saved = await write({
      action: 'save', subject: 'By the river', includedEventIds: [], includedStoryIds: [], includedPhotoIds: [photoId],
    });
    expect(saved.status).toBe(200);
    const { draft } = await read();
    expect(draft.html).toContain('<img ');
    expect(draft.html).not.toContain(article);
    expect(draft.includedEventIds).toEqual([]);
    expect((await read('?week=2027-W01')).draft).toBeNull();
    await write({ includedPhotoIds: [], includedStoryIds: ['library'] });
    const revised = (await read()).draft;
    expect(revised.html).toContain(article);
    expect(revised.html).not.toContain('<img ');
    const published = await write({ action: 'publish', includedStoryIds: [] });
    expect((await published.json()).draft).toMatchObject({
      subject: 'By the river', status: 'published', includedEventIds: [], includedStoryIds: [], includedPhotoIds: [],
    });
    expect((await read()).draft.html).not.toMatch(/Monday reading|Sunday choir|Books &amp; neighbors|<img /);
    const updated = await write({ introNote: 'Reworking this issue' });
    expect((await updated.json()).draft.status).toBe('draft');
  });

  it('rejects bad selections before generation or persistence and reconciles later editorial holds', async () => {
    for (const invalid of [
      { includedStoryIds: ['pending'] }, { includedPhotoIds: ['missing'] },
      { includedEventIds: ['next'] }, { includedEventIds: ['held'] },
      { action: 'unknown' }, { includedPhotoIds: [123] }, { subject: true }, { weekId: {} },
    ]) {
      expect((await write(invalid)).status).toBe(400);
    }
    expect(await getNewsletterDraft(weekId)).toBeNull();
    await write({ includedEventIds: ['first'], includedPhotoIds: [photoId], includedStoryIds: ['library'] });
    story.status = 'held';
    await updateCalendarEvent('first', { status: 'hidden' });
    const { draft, removedCount } = await read();
    expect(removedCount).toEqual(3);
    expect(draft).toMatchObject({ includedStoryIds: [], includedPhotoIds: [], includedEventIds: [] });
    expect(draft.html).not.toMatch(/Monday reading|Books &amp; neighbors|<img /);
  });

  it('archives photos only on publication and leaves the draft intact on archive failure', async () => {
    const edits = { includedPhotoIds: [photoId], includedEventIds: [], subject: 'A holiday photo' };
    expect((await write({ ...edits, action: 'preview' })).status).toBe(200);
    expect((await write(edits)).status).toBe(200);
    expect((await write({ status: 'published' })).status).toBe(400);
    expect(archive).not.toHaveBeenCalled();
    archive.mockRejectedValueOnce(new Error('Archive unavailable'));
    const failed = await write({ action: 'publish' });
    expect(failed.status).toBe(400);
    expect((await read()).draft.status).toBe('draft');
    const published = await write({ action: 'publish' });
    expect(archive).toHaveBeenLastCalledWith([photoId]);
    expect((await published.json()).draft.status).toBe('published');
  });

  it('updates corrected copy in drafts, keeps published copy, and omits the private revision history', async () => {
    await write({ includedStoryIds: [story.id] });
    story.originalTitle = story.title;
    story.originalSummary = story.summary;
    story.originalParagraphs = ['Former body'];
    story.paragraphs = ['New body'];
    story.title = 'Updated headline';
    story.summary = 'Updated summary';
    const editor = await read();
    expect(editor.draft.html).toContain('Updated headline');
    expect(editor.draft.html).toContain('Updated summary');
    expect(JSON.stringify(editor.stories)).not.toMatch(/Former body|New body|originalTitle|originalSummary/);
    await write({ action: 'publish' });
    story.title = 'Later headline';
    expect((await read()).draft.html).toContain('Updated headline');
  });

  it('does not copy untrusted markup or non-web links into an email', async () => {
    await upsertCalendarEvent({ id: 'unsafe', date: '2026-12-29', title: '<script>stop</script>',
      url: 'javascript:alert(document.domain)' });
    const response = await write({ action: 'preview', includedEventIds: ['unsafe'] });
    const { draft } = await response.json();
    expect(draft.html).toContain('&lt;script&gt;stop&lt;/script&gt;');
    expect(draft.html).not.toContain('<script>');
    expect(draft.markdown).not.toContain('<script>');
    expect(draft.html + draft.markdown + draft.plainText).not.toContain('javascript:');
  });

  it('only asks Parallel for copy when requested and supplies selected facts', async () => {
    const transport = vi.fn(async (_url, init) => {
      const { messages } = JSON.parse(init.body);
      expect(messages[1].content).toContain(entry.title);
      expect(messages[1].content).toContain('Sunday choir');
      expect(messages[1].content).not.toMatch(/Monday reading|Tentative|Unreviewed item/);
      const content = JSON.stringify({ subject: 'Reading in Cornwall', introNote: 'Join us this week.' });
      return Response.json({ choices: [{ message: { content } }] });
    });
    configureHabitatTransport(transport);
    expect((await read()).canGenerate).toBe(true);
    await write({ action: 'preview', introNote: '' });
    await write({ subject: 'Manual subject' });
    expect(transport).not.toHaveBeenCalled();
    const generated = await write({ action: 'generate', includedStoryIds: ['library'], includedEventIds: ['last'] });
    expect((await generated.json()).draft.subject).toEqual('Reading in Cornwall');
    expect(transport).toHaveBeenCalledTimes(1);
  });
});
