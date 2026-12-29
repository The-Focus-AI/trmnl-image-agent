import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { bannerExpiresAt, marketDefaults, readMarket } from '../src/market-content.ts';
import { marketHome, renderMarketPage } from '../src/render/market.ts';
import { configureHabitatTransport } from '../src/sources/parallel.ts';
import { createMarketEditor } from './market-editor.mjs';
import { decisions } from './editorial.mjs';

const headers = { 'x-gaia-surface': 'shell', 'x-gaia-habitat-id': 'cornwall-dispatch', 'x-gaia-agent-access': 'editor',
  'x-gaia-user-id': 'one', 'x-gaia-auth-method': 'session', 'content-type': 'application/json', 'x-dispatch-local': '1' };
let dir, file, handler, changed, stories, modelResponse, provider;
beforeEach(async () => {
  const base = resolve('logs/habitat');
  await mkdir(base, { recursive: true });
  dir = await mkdtemp(join(base, 'market-edit-'));
  file = join(dir, 'public/market.json');
  changed = vi.fn();
  stories = [{ id: 'talk', title: 'Reading at the library', source: 'Library', policy: 'local',
    enabled: true, kind: 'story', sourceId: 'library', status: 'eligible' }];
  handler = createMarketEditor({ dir, managed: true, changed, today: async () => ({ stories }) });
  modelResponse = { changes: [] };
  provider = vi.fn(async () => Response.json({ choices: [{ message: { content: JSON.stringify(modelResponse) } }] }));
  configureHabitatTransport(provider);
});

afterEach(async () => {
  vi.useRealTimers();
  configureHabitatTransport();
  vi.restoreAllMocks();
  await rm(dir, { recursive: true, force: true });
});

async function call(input, extra = {}, method = 'POST') {
  const req = Object.assign(Readable.from([JSON.stringify(input)]), { method, headers: { ...headers, ...extra } });
  return handler(req, (code, body) => ({ code, ...typeof body === 'string' ? { html: body } : body }));
}

it('puts the public homepage beside Edit website and keeps the editor open when viewing it', async () => {
  const { shellHome } = JSON.parse(await readFile(new URL('../habitat.json', import.meta.url), 'utf8'));
  const [edit, view] = shellHome.cards;
  expect(edit.href).toBe('/api/market-editor');
  expect(view).toMatchObject({ id: 'market-home', title: 'View website', href: 'https://cornwallmarket.com/' });
  const { html } = await call({}, {}, 'GET');
  expect(html).toContain('href="/shell/"');
  expect(html).toContain(`href="${view.href}" target="_blank" rel="noopener noreferrer">View website`);
});

it('opens the local homepage from the local editor', async () => {
  handler = createMarketEditor({ dir, managed: false, changed });
  const { html } = await call({}, {}, 'GET');
  expect(html).toContain('href="/" target="_blank" rel="noopener noreferrer">View website');
});

it('requires a personal editor session and same-site writes', async () => {
  expect((await call({}, {}, 'GET')).html).toContain('Preview change');
  for (const change of [{ 'x-gaia-surface': 'frontDoor' }, { 'x-gaia-habitat-id': 'other' },
    { 'x-gaia-agent-access': 'viewer' }, { 'x-gaia-user-id': '' }, { 'x-gaia-auth-method': 'token' },
    { 'x-dispatch-local': '' }, { 'sec-fetch-site': 'cross-site' }, { 'content-type': 'text/plain' }]) {
    expect((await call({ request: 'change the hours' }, change)).code).toBe(403);
  }
  expect(provider).not.toHaveBeenCalled();
});

it('keeps previews private, accepts only the approved text once and rejects stale changes', async () => {
  const preview = await call({ request: 'Set the banner to “Closing at 3 pm this Friday.”' });
  const other = await call({ request: 'Add apple turnovers to pastries.' });
  expect(preview.after).toContain('Closing at 3 pm this Friday.');
  expect((await call({ token: preview.token }, { 'x-gaia-user-id': 'two' })).code).toBe(409);
  expect(await readMarket(file)).toEqual(marketDefaults);
  expect((await call({ token: preview.token, value: 'Tampered' })).url).toBe('https://cornwallmarket.com/');
  expect(JSON.parse(await readFile(file,'utf8'))).toEqual({ announcement: 'Closing at 3 pm this Friday.',
    announcementThrough: preview.banner.through });
  expect((await call({ token: preview.token })).code).toBe(409);
  expect((await call({ token: other.token })).code).toBe(422);
  const clear = await call({ request: 'Clear the banner.' });
  await call({ token: clear.token });
  expect(await readMarket(file)).toEqual(marketDefaults);
  expect(provider).not.toHaveBeenCalled();
});

it('expires previews and updates new and bookmarked menu pages from one approval', async () => {
  const request = 'Add apple turnovers to pastries.';
  const first = await call({ request });
  const time = vi.spyOn(Date,'now').mockReturnValue(Date.now() + 601000);
  expect((await call({ token: first.token })).code).toBe(409);
  time.mockRestore();
  const { token } = await call({ request });
  expect((await call({ token })).code).toBe(200);
  for (const path of ['/pastries', '/pastries-1','/menus']) {
    expect(renderMarketPage(path, await readMarket(file))).toContain('Apple turnovers');
  }
  expect((await call({ request })).code).toBe(422);
});

it('can change one day, including a grouped weekday, without calling the model', async () => {
  const { token } = await call({ request: 'Change only Sunday’s hours to 8 am–3 pm.' });
  expect((await call({ token })).code).toBe(200);
  const preview = await call({ request: 'Change Wednesday hours to closed.' });
  expect(preview.after).toBe('Opening hours\nMon – Tue 7 am – 5 pm\nWed closed\nThu – Fri 7 am – 5 pm\nSat 8 am – 6 pm\nSun 8 am – 3 pm');
  expect((await call({ request: 'Change Friday hours to 5 pm–8 am.' })).code).toBe(422);
  expect(provider).not.toHaveBeenCalled();
});

it('validates the entire model response before preview and stores only allowed plain text', async () => {
  const request = 'We now close at three on Sundays. Update the hours.';
  const hours = { field: 'hours', value: marketDefaults.hours.replace('4 pm','3 pm') };
  for (const field of ['constructor','__proto__','orderUrl','../calendar-state.json']) {
    modelResponse = { changes: [hours, { field, value: 'wrong' }] };
    expect((await call({ request })).code).toBe(422);
  }
  expect((await call({ request: 'Set the banner to “<script>”' })).code).toBe(422);
  modelResponse = { changes: [hours] };
  const preview = await call({ request });
  expect(preview.after).toContain('Sun 8 am – 3 pm');
  expect(await readMarket(file)).toEqual(marketDefaults);
  await call({ token: preview.token });
  expect(marketHome(undefined, await readMarket(file))).toContain('Sun 8 am – 3 pm');
});

it('requires an unambiguous headline and keeps regional decisions in review', async () => {
  const request = 'Feature “Reading at the library”';
  stories.push({ ...stories[0], id: 'other' });
  expect((await call({ request })).code).toBe(422);
  stories.pop();
  const preview = await call({ request });
  stories[0].policy = 'regional';
  expect((await call({ request })).code).toBe(422);
  expect((await call({ token: preview.token })).code).toBe(422);
  expect(changed).not.toHaveBeenCalled();
  const hold = await call({ request: 'Hold Reading at the library' });
  expect((await call({ token: hold.token })).code).toBe(200);
  expect(decisions(dir).get('talk').action).toBe('hold');
  expect(changed).toHaveBeenCalledOnce();
});

it('passes a shell request into the editor without a model call, saving only after approval', async () => {
  const { editLink } = await import('./parallel.mjs');
  expect(editLink('What are the Market hours?')).toBeUndefined();
  const request = 'Please set the banner to Fresh rolls (today) & coffee!';
  const link = editLink(request);
  const url = new URL(link.match(/\]\(([^)]+)\)/)[1], 'https://example.org');
  expect(url.origin).toBe('https://cornwall-dispatch.gaia.thefocus.ai');
  expect(url.pathname).toBe('/api/market-editor');
  expect(url.search).toBe('');
  const prefill = new URLSearchParams(url.hash.slice(1)).get('request');
  expect(prefill).toBe(request);
  const preview = await call({ request: prefill });
  expect(preview.after).toContain('Fresh rolls (today) & coffee!');
  expect(await readMarket(file)).toEqual(marketDefaults);
  expect((await call({ token: preview.token })).code).toBe(200);
  expect((await readMarket(file)).announcement).toBe('Fresh rolls (today) & coffee!');
  expect(provider).not.toHaveBeenCalled();
});

it.each([
  ['Hot cider at the counter.', '2026-12-28'],
  ['Closing at 3 today.', '2026-12-28'],
  ['Closing early tomorrow.', '2026-12-29'],
  ['Closing at 3 pm this Friday.', '2027-01-01'],
  ['Fresh apple pies this weekend.', '2027-01-03'],
  ['Closed for vacation through January 8.', '2027-01-08'],
])('uses a finite, previewed Cornwall date for “%s”', async (message, through) => {
  vi.useFakeTimers({ toFake: ['Date'] }).setSystemTime(new Date('2026-12-29T03:00:00Z'));
  const preview = await call({ request: 'Set the banner to “' + message + '”' });
  expect(preview.banner).toEqual({ today: '2026-12-28', through });
  const saved = await call({ token: preview.token });
  expect(saved.through).toBe(through);
  expect((await readMarket(file)).announcementThrough).toBe(through);
  expect(provider).not.toHaveBeenCalled();
});

it('preserves the chosen last day during other edits and expires across the fall clock change', async () => {
  vi.useFakeTimers({ toFake: ['Date'] }).setSystemTime(new Date('2027-11-06T12:00:00Z'));
  const { token } = await call({ request: 'Set the banner to “Cider donuts”' });
  expect((await call({ token, through: '2027-11-07' })).through).toBe('2027-11-07');
  const menu = await call({ request: 'Add apple turnovers to pastries.' });
  expect(menu.banner).toBeUndefined();
  await call({ token: menu.token, through: '2027-11-12' });
  vi.setSystemTime(new Date('2027-11-08T04:59:59.999Z'));
  expect((await readMarket(file)).announcement).toBe('Cider donuts');
  vi.setSystemTime(new Date('2027-11-08T05:00:00Z'));
  expect(await readMarket(file)).toMatchObject({ announcement: '', announcementThrough: '', pastries: expect.stringContaining('Apple turnovers') });
  expect(bannerExpiresAt('2027-03-13')).toBe(Date.parse('2027-03-14T05:00:00Z'));
  expect(bannerExpiresAt('2027-11-06')).toBe(Date.parse('2027-11-07T04:00:00Z'));
});

it('applies the timeout to model suggestions and rejects past, invalid and missing deadlines', async () => {
  vi.useFakeTimers({ toFake: ['Date'] }).setSystemTime(new Date('2027-01-02T04:59:00Z'));
  modelResponse = { changes: [{ field: 'announcement', value: 'New soup!' }] };
  const request = 'Put a note about our soup on the homepage.';
  for (const through of ['2026-12-31', '2027-02-30', 'never', '', null, 55]) {
    const { token } = await call({ request });
    expect((await call({ token, through })).code).toBe(422);
  }
  const proposal = await call({ request });
  expect(proposal.banner.through).toBe('2027-01-01');
  vi.setSystemTime(new Date('2027-01-02T05:00:00Z'));
  expect((await call({ token: proposal.token })).code).toBe(422);
  expect(await readMarket(file)).toEqual(marketDefaults);
});
