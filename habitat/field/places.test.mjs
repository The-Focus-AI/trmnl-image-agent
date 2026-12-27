import { describe, expect, it, vi } from 'vitest';
import { mohawk, trust } from './places.mjs';

const now = new Date('2026-12-27T12:00:00Z');

describe('Mohawk Mountain reports', () => {
  const row = (type, status) => `<div class="${type} clearfix">
    <div class="cell">Name</div><div class="cell">Type</div><div class="cell">${status}</div>
    <div class="cell"><img class="img-night-skiing-trail"></div></div>`;
  const header = '<div id="snow-report-updated-wrapper"><h5>Date<span>December 18, 2026</span></h5></div>';
  const getReport = html => mohawk({ now, get: async () => new Response(html) });

  it('reads the dated Open column independently of grooming and night skiing', async () => {
    const rows = row('trail', 'No') + row('trail', '<img class="img-trail-open">')
      + row('lift', '<img class="img-lift-open">') + row('lift', 'Yes');
    expect(await getReport(header + rows)).toMatchObject([{
      date: '2026-12-18', trailsOpen: 1, trailsTotal: 2, liftsOpen: 2, liftsTotal: 2,
      text: expect.stringContaining('On December 18, 2026'),
    }]);
  });

  it('only reports zero with explicit evidence and never infers a closure', async () => {
    const [report] = await getReport(header + row('trail', 'No') + row('lift', 'No'));
    expect(report).toMatchObject({ trailsOpen: 0, liftsOpen: 0 });
    expect(report.text).not.toMatch(/today|closed/i);
    await expect(getReport(header)).rejects.toThrow(/trail table/);
    await expect(getReport(header + row('trail', '?'))).rejects.toThrow(/status/);
    await expect(getReport('')).rejects.toThrow(/date/);
    await expect(getReport(header.replace('2026', '2027'))).rejects.toThrow(/Future/);
  });
});

describe('Cornwall Conservation Trust', () => {
  const post = {
    id: 1, date: '2026-05-20T09:53:32', link: 'https://cornwallconservationtrust.org/trail/',
    title: { rendered: 'New trail' }, content: { rendered: '<p>Happy hiking! A trail opens in Cornwall.</p>' },
  };
  const outing = {
    id: 2, url: 'https://cornwallconservationtrust.org/event/walk/', status: 'publish',
    title: 'New Year&#8217;s walk', venue: { venue: 'Cooley Preserve' }, description: '<p>Meet at the trailhead.</p>',
    date: '2026-11-18 10:04:21', utc_start_date: '2027-01-02 15:00:00',
  };
  const feeds = (posts, events) => async url => ({ url, json: async () => url.includes('tribe') ? { events } : posts });

  it('separates reports from scheduled outings, using the local start date and time', async () => {
    const get = feeds([post, { ...post, date: '2027-01-03' }, { ...post, title: { rendered: 'Trail fundraiser' } }],
      [outing, { ...outing, title: 'Cancelled walk' }, { ...outing, utc_start_date: '2026-12-27 11:00:00' }]);
    expect(await trust({ get, now })).toMatchObject([
      { id: 'post-1', date: '2026-05-20', text: 'A trail opens in Cornwall.', url: post.link, feed: expect.stringContaining('wp/v2/posts') },
      { id: 'event-2', title: 'New Year’s walk', date: '2027-01-02', scheduled: true, place: 'Cooley Preserve',
        startsAt: '2027-01-02T15:00:00.000Z', feed: expect.stringContaining('tribe/events'),
        text: 'Scheduled for 10:00 AM. Meet at the trailhead.', url: outing.url },
    ]);
  });

  it('retains the working endpoint and surfaces a safe warning when only one request fails', async () => {
    const warn = vi.fn();
    const get = async url => url.includes('tribe') ? new Response('invalid') : Response.json([post]);
    expect(await trust({ get, now, warn })).toHaveLength(1);
    expect(warn).toHaveBeenCalledWith('Trust outings could not be read');
    expect(await trust({ get: feeds([], []), now })).toEqual([]);
    await expect(trust({ get: async () => { throw new Error('private'); }, now })).rejects.toThrow('Trust news and outings could not be read');
  });
});
