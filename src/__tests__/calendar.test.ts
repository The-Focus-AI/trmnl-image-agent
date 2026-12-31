import { rm, writeFile } from 'node:fs/promises';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockGetChronicleDigestWithMeta,
  mockPostParallelJson,
  mockParallelChatJson,
} = vi.hoisted(() => ({
  mockGetChronicleDigestWithMeta: vi.fn(),
  mockPostParallelJson: vi.fn(),
  mockParallelChatJson: vi.fn(),
}));

vi.mock('../sources/chronicle.js', () => ({
  getChronicleDigestWithMeta: mockGetChronicleDigestWithMeta,
}));

vi.mock('../sources/parallel.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../sources/parallel.js')>();
  return {
    ParallelRequiredError: actual.ParallelRequiredError,
    requireParallelApiKey: actual.requireParallelApiKey,
    postParallelJson: mockPostParallelJson,
    parallelChatJson: mockParallelChatJson,
  };
});

import { GET as handleCalendarGet, POST as handleCalendarPost, PATCH as handleCalendarPatch, DELETE as handleCalendarDelete } from '../../api/calendar.js';
import { POST as handleCalendarIngestPost } from '../../api/calendar-ingest.js';
import { GET as handleNewsletterGet, POST as handleNewsletterPost } from '../../api/newsletter.js';
import {
  DELETE as handleSourcesDelete,
  GET as handleSourcesGet,
  PATCH as handleSourcesPatch,
  POST as handleSourcesPost,
} from '../../api/sources.js';
import {
  ADMIN_SESSION_COOKIE,
  createSessionToken,
  handleAdminLogin,
  handleAdminLogout,
  isAdminAuthorized,
  isCronOrAdminAuthorized,
  verifySessionToken,
} from '../auth.js';
import { ingestWeeklyCalendar } from '../calendar/ingest.js';
import {
  generateWeeklyNewsletterDraft,
  getWeekWindow,
  parseWeekIdToWindow,
  updateWeeklyNewsletterDraft,
} from '../calendar/newsletter.js';
import {
  _resetCalendarMemoryCacheForTests,
  computeEventId,
  deleteCalendarEvent,
  generateIcsFeed,
  getCalendarEvent,
  getCalendarIngestMeta,
  listCalendarEvents,
  listFollowedFeeds,
  saveFollowedFeeds,
  updateCalendarEvent,
  upsertCalendarEvent,
} from '../calendar/store.js';

const TMP_STATE_PATH = '/tmp/cornwall-calendar-test-state.json';

describe('Calendar backend, auth, ingest, newsletter, and API routes', () => {
  const originalEnv = { ...process.env };

  beforeEach(async () => {
    process.env = { ...originalEnv };
    // Force isolated temp state path so tests never touch repo logs/
    process.env.VERCEL = '1';
    process.env.CORNWALL_CALENDAR_STATE_PATH = TMP_STATE_PATH;
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    delete process.env.KV_REST_API_URL;
    delete process.env.KV_REST_API_TOKEN;
    delete process.env.BLOB_READ_WRITE_TOKEN;
    _resetCalendarMemoryCacheForTests();
    await rm(TMP_STATE_PATH, { force: true });
    vi.clearAllMocks();
  });

  afterEach(async () => {
    process.env = { ...originalEnv };
    _resetCalendarMemoryCacheForTests();
    await rm(TMP_STATE_PATH, { force: true });
  });

  describe('src/auth.ts', () => {
    it('fails closed in production when ADMIN_SECRET is unset, and allows local dev bypass when non-production', () => {
      delete process.env.ADMIN_SECRET;
      process.env.NODE_ENV = 'production';
      expect(isAdminAuthorized(new Request('http://localhost/api/calendar'))).toBe(false);

      process.env.NODE_ENV = 'test';
      expect(isAdminAuthorized(new Request('http://localhost/api/calendar'))).toBe(true);
    });

    it('verifies Bearer token and HMAC-SHA256 HttpOnly session cookie', async () => {
      process.env.ADMIN_SECRET = 'super-secret-cornwall';
      process.env.NODE_ENV = 'production';

      const badBearer = new Request('http://localhost/api/calendar', {
        headers: { Authorization: 'Bearer wrong' },
      });
      expect(isAdminAuthorized(badBearer)).toBe(false);

      const goodBearer = new Request('http://localhost/api/calendar', {
        headers: { Authorization: 'Bearer super-secret-cornwall' },
      });
      expect(isAdminAuthorized(goodBearer)).toBe(true);

      // Login sets HttpOnly cookie
      const loginRes = await handleAdminLogin(
        new Request('http://localhost/api/calendar?action=login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ secret: 'super-secret-cornwall' }),
        }),
      );
      expect(loginRes.status).toBe(200);
      const setCookie = loginRes.headers.get('set-cookie') ?? '';
      expect(setCookie).toContain(`${ADMIN_SESSION_COOKIE}=`);
      expect(setCookie).toContain('HttpOnly');

      const cookieValue = setCookie.split(';')[0].split('=')[1];
      const decodedToken = decodeURIComponent(cookieValue);
      expect(verifySessionToken(decodedToken, 'super-secret-cornwall')).toBe(true);
      expect(verifySessionToken(`${decodedToken}tamper`, 'super-secret-cornwall')).toBe(false);

      const cookieReq = new Request('http://localhost/api/calendar', {
        headers: { Cookie: `${ADMIN_SESSION_COOKIE}=${cookieValue}` },
      });
      expect(isAdminAuthorized(cookieReq)).toBe(true);

      const expiredToken = createSessionToken('super-secret-cornwall', Date.now() - 10 * 24 * 3600 * 1000);
      expect(verifySessionToken(expiredToken, 'super-secret-cornwall')).toBe(false);

      const logoutRes = handleAdminLogout();
      expect(logoutRes.headers.get('set-cookie')).toContain('Max-Age=0');
    });

    it('authorizes cron or admin via either CRON_SECRET or ADMIN_SECRET', () => {
      process.env.NODE_ENV = 'production';
      process.env.ADMIN_SECRET = 'admin-123';
      process.env.CRON_SECRET = 'cron-456';

      expect(isCronOrAdminAuthorized(new Request('http://localhost/api/calendar-ingest'))).toBe(false);
      expect(
        isCronOrAdminAuthorized(
          new Request('http://localhost/api/calendar-ingest', {
            headers: { Authorization: 'Bearer cron-456' },
          }),
        ),
      ).toBe(true);
      expect(
        isCronOrAdminAuthorized(
          new Request('http://localhost/api/calendar-ingest', {
            headers: { Authorization: 'Bearer admin-123' },
          }),
        ),
      ).toBe(true);
    });
  });

  describe('src/calendar/store.ts', () => {
    it('computes deterministic 12-char sha256 IDs and supports CRUD + ICS export', async () => {
      const id1 = computeEventId('2026-11-28', 'Cornwall Library Book Sale!');
      const id2 = computeEventId('2026-11-28', '  cornwall library book sale ');
      expect(id1).toHaveLength(12);
      expect(id1).toBe(id2);

      const created = await upsertCalendarEvent({
        date: '2026-11-28',
        time: '10:00 AM',
        title: 'Cornwall Library Book Sale',
        location: 'Cornwall Library, Pine St',
        summary: 'Annual fall sale, coffee & cider.',
        category: 'library',
        status: 'approved',
      });
      expect(created.id).toBe(id1);

      const all = await listCalendarEvents();
      expect(all).toHaveLength(1);

      const updated = await updateCalendarEvent(created.id, {
        pinToTrmnl: true,
        trmnlTitleOverride: 'Library Book Sale',
      });
      expect(updated?.pinToTrmnl).toBe(true);
      expect(updated?.trmnlTitleOverride).toBe('Library Book Sale');

      const fetched = await getCalendarEvent(created.id);
      expect(fetched?.pinToTrmnl).toBe(true);

      const ics = generateIcsFeed([fetched!]);
      expect(ics).toContain('X-WR-CALNAME:The Cornwall Market Dispatch — Community Calendar');
      expect(ics).toContain('BEGIN:VCALENDAR');
      expect(ics).toContain('BEGIN:VEVENT');
      expect(ics).toContain(`UID:${created.id}@cornwalldispatch.com`);
      expect(ics).toContain('DTSTART;TZID=America/New_York:20261128T100000');
      expect(ics).toContain('SUMMARY:Cornwall Library Book Sale');
      expect(ics).toContain('LOCATION:Cornwall Library\\, Pine St');
      expect(ics).toContain('END:VCALENDAR');

      const deleted = await deleteCalendarEvent(created.id);
      expect(deleted).toBe(true);
      expect(await listCalendarEvents()).toHaveLength(0);
    });
  });

  describe('src/calendar/ingest.ts', () => {
    it('shows the last direct town update separately from the weekly import and preserves both across writes', async () => {
      process.env.PARALLEL_API_KEY = 'test-parallel-key';
      mockPostParallelJson.mockResolvedValue({ results: [] });
      const at = '2026-12-30T13:37:47.946Z';
      const weekly = '2026-12-28T12:33:37.173Z';
      const row = { source: 'cornwallct', date: '2026-12-30', title: 'Swim', lastSeenAt: at, editedByHuman: false };
      const events = [
        { ...row, id: 'cornwallct-1', time: '2 PM' },
        { ...row, id: 'cornwallct-2', time: '9 AM', lastSeenAt: weekly },
        { ...row, id: 'cornwallct-3', time: '12 PM', editedByHuman: true, lastSeenAt: '2026-12-30T14:00:00.000Z' },
      ];
      const meta = { lastIngestedAt: weekly };
      await writeFile(TMP_STATE_PATH, JSON.stringify({ events, meta, sources: [] }));
      expect(await getCalendarIngestMeta()).toMatchObject({ lastTownSyncAt: at, lastIngestedAt: weekly });
      expect((await listCalendarEvents()).map(e => e.time)).toEqual(['9 AM', '12 PM', '2 PM']);
      // A direct sync can replace the bundle while older rows are cached.
      const updated = '2026-12-30T19:37:47.946Z';
      await writeFile(TMP_STATE_PATH, JSON.stringify({ events: events.slice(1), meta: { ...meta, lastTownSyncAt: updated }, sources: [] }));
      await saveFollowedFeeds([]);
      const now = new Date('2027-01-04T12:30:00.000Z');
      const result = await ingestWeeklyCalendar({ now });
      expect(result.events).toHaveLength(2);
      expect(await getCalendarIngestMeta()).toMatchObject({ lastTownSyncAt: updated, lastIngestedAt: now.toISOString() });
    });

    it('keeps separate Chronicle sessions, excludes routine meetings only from the sign, and reports gaps', async () => {
      process.env.PARALLEL_API_KEY = 'test-parallel-key';
      mockPostParallelJson.mockResolvedValue({ results: [] });
      mockParallelChatJson.mockResolvedValue({ events: [] });
      const swim = { title: 'Lap swim', date: '2026-12-30', location: 'YMCA', time: '11 AM' };
      mockGetChronicleDigestWithMeta.mockResolvedValue({
        digest: {
          issueLabel: 'DECEMBER 2026',
          calendarWarnings: ['Chronicle calendar may be missing 1 listing on 2026-12-29'],
          events: [
            swim, { ...swim, time: '11:00 AM' }, { ...swim, time: '3 PM' },
            { ...swim, date: 'EVERY WED' }, { ...swim, date: '2026-12-32' },
            { date: '2026-12-28', title: 'ZBA', time: '7 pm', isMajor: true },
          ],
        },
      });
      const result = await ingestWeeklyCalendar({ now: new Date('2026-12-23T17:00:00Z') });
      expect(result.meta.errors).toContainEqual(expect.stringContaining('2026-12-29'));
      expect(result.events).toHaveLength(3);
      expect(result.events.find(e => e.title === 'ZBA')).toMatchObject({
        status: 'approved', category: 'town', excludeFromTrmnl: true, isMajor: false,
      });
      expect(result.events.filter(e => e.title === 'Lap swim').map(e => e.time)).toEqual(['11 AM', '3 PM']);
    });

    it('ingests Chronicle + Parallel events and preserves editedByHuman records', async () => {
      process.env.PARALLEL_API_KEY = 'test-parallel-key';

      // Pre-seed a human-edited event that matches a Chronicle event by deterministic ID
      const humanId = computeEventId('2026-11-29', 'Selectmen Meeting');
      await upsertCalendarEvent({
        id: humanId,
        date: '2026-11-29',
        time: '7:30 PM (Zoom)',
        title: 'Selectmen Meeting',
        location: 'Town Hall + Zoom',
        summary: 'Human curated agenda note',
        category: 'town',
        status: 'approved',
        pinToTrmnl: true,
        editedByHuman: true,
      });

      mockGetChronicleDigestWithMeta.mockResolvedValue({
        fromCache: false,
        elapsedMs: 12,
        discoveredMainPdfUrl: 'https://cornwallchronicle.org/nov.pdf',
        discoveredInsertPdfUrls: [],
        sourcePdfs: [],
        combinedChars: 1000,
        chunkCount: 1,
        digest: {
          issueLabel: 'NOVEMBER 2026',
          pdfUrl: 'https://cornwallchronicle.org/nov.pdf',
          fetchedAt: '2026-11-25T12:00:00Z',
          events: [
            {
              date: '2026-11-29',
              time: '7:00 PM',
              title: 'Selectmen Meeting',
              location: 'Town Hall',
              summary: 'Original Chronicle summary',
              isMajor: false,
            },
            {
              date: '2026-11-30',
              time: '6:00 PM',
              title: 'Thanksgiving Community Potluck',
              location: 'UCC Parish House',
              summary: 'Bring a dish to share.',
              isMajor: true,
            },
          ],
          briefs: [],
          natureAndLore: [],
        },
      });

      mockPostParallelJson.mockResolvedValue({
        results: [
          {
            url: 'https://cornwalllibrary.org/events/',
            title: 'Cornwall Library Events',
            excerpts: ['Author Talk on Dec 1 at 5:00 PM at Cornwall Library.'],
          },
        ],
      });

      mockParallelChatJson.mockResolvedValue({
        events: [
          {
            date: '2026-12-01',
            time: '5:00 PM',
            title: 'Local Author Talk',
            location: 'Cornwall Library',
            summary: 'Evening reading and Q&A.',
            url: 'https://cornwalllibrary.org/events/',
            category: 'library',
            sourceType: 'parallel-extract',
            sourceLabel: 'Cornwall Library',
            isMajor: false,
          },
        ],
      });

      const result = await ingestWeeklyCalendar({
        now: new Date('2026-11-25T15:00:00Z'),
        trigger: 'manual',
      });

      expect(result.meta.addedCount).toBe(2);
      expect(result.meta.preservedHumanEdits).toBe(1);
      expect(result.meta.chronicleIssue).toBe('NOVEMBER 2026');
      expect(result.meta.sourcesUsed).toContain('chronicle');
      expect(result.meta.sourcesUsed).toContain('parallel-extract');

      const humanRecord = await getCalendarEvent(humanId);
      expect(humanRecord?.summary).toBe('Human curated agenda note');
      expect(humanRecord?.status).toBe('approved');
      expect(humanRecord?.pinToTrmnl).toBe(true);
    });
  });

  describe('src/calendar/newsletter.ts', () => {
    it('generates and updates WeeklyNewsletterDraft with HTML, Markdown, and Plain Text', async () => {
      process.env.PARALLEL_API_KEY = 'test-parallel-key';
      const targetNow = new Date('2026-11-25T15:00:00Z');
      const win = getWeekWindow(targetNow);
      expect(parseWeekIdToWindow(win.weekId)).toEqual(win);

      await upsertCalendarEvent({
        date: '2026-11-28',
        time: '10:00 AM',
        title: 'Farmers Market',
        location: 'Town Green',
        summary: 'Local produce and bread.',
        category: 'business',
        status: 'approved',
      });

      await upsertCalendarEvent({
        date: win.weekEndIso,
        time: '4:00 PM',
        title: 'Hidden Event',
        location: 'Somewhere',
        summary: 'Should not appear',
        status: 'pending',
      });

      mockParallelChatJson.mockResolvedValue({
        subject: 'Cornwall This Week: Market & More',
        introNote: 'Warm greetings from Cornwall! Here is what is happening around town this week.',
      });

      const draft = await generateWeeklyNewsletterDraft({ now: targetNow });
      expect(draft.weekId).toBe(win.weekId);
      expect(draft.status).toBe('draft');
      expect(draft.includedEventIds).toHaveLength(1);
      expect(draft.subject).toBe('Cornwall This Week: Market & More');
      expect(draft.html).toContain('Farmers Market');
      expect(draft.html).not.toContain('Hidden Event');
      expect(draft.markdown).toContain('## ');
      expect(draft.plainText).toContain('Farmers Market');
      expect(mockParallelChatJson).toHaveBeenCalledWith(
        expect.objectContaining({ model: 'speed' }),
      );

      const published = await updateWeeklyNewsletterDraft(win.weekId, {
        status: 'published',
        subject: 'Updated Subject',
      });
      expect(published?.status).toBe('published');
      expect(published?.subject).toBe('Updated Subject');
      expect(published?.html).toContain('Updated Subject');
    });

    it('throws ParallelRequiredError when generating newsletter or ingesting without PARALLEL_API_KEY', async () => {
      delete process.env.PARALLEL_API_KEY;
      await expect(generateWeeklyNewsletterDraft()).rejects.toThrow(/PARALLEL_API_KEY/);
      await expect(ingestWeeklyCalendar()).rejects.toThrow(/PARALLEL_API_KEY/);
    });
  });

  describe('API handlers (/api/calendar, /api/calendar-ingest, /api/newsletter)', () => {
    it('enforces auth on admin endpoints and serves public approved JSON + ICS', async () => {
      process.env.NODE_ENV = 'production';
      process.env.ADMIN_SECRET = 'adm-secret';
      process.env.CRON_SECRET = 'crn-secret';
      process.env.PARALLEL_API_KEY = 'test-parallel-key';

      // Unauthenticated admin GET ?all=1 -> 401
      const unauthAll = await handleCalendarGet(
        new Request('http://localhost/api/calendar?all=1'),
      );
      expect(unauthAll.status).toBe(401);

      // Admin POST creates event
      const postRes = await handleCalendarPost(
        new Request('http://localhost/api/calendar', {
          method: 'POST',
          headers: {
            Authorization: 'Bearer adm-secret',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            date: '2026-12-05',
            time: '2:00 PM',
            title: 'Holiday Craft Fair',
            location: 'Cornwall Consolidated School',
            status: 'approved',
          }),
        }),
      );
      expect(postRes.status).toBe(201);
      const createdBody = (await postRes.json()) as { ok: boolean; event: { id: string } };
      expect(createdBody.ok).toBe(true);

      // Admin POST creates pending event (should be excluded from public GET)
      await handleCalendarPost(
        new Request('http://localhost/api/calendar', {
          method: 'POST',
          headers: {
            Authorization: 'Bearer adm-secret',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            date: '2026-12-06',
            title: 'Pending Review Item',
            status: 'pending',
          }),
        }),
      );

      // Public GET returns only approved
      const pubRes = await handleCalendarGet(new Request('http://localhost/api/calendar'));
      expect(pubRes.status).toBe(200);
      const pubJson = (await pubRes.json()) as { count: number; events: Array<{ title: string }> };
      expect(pubJson.count).toBe(1);
      expect(pubJson.events[0].title).toBe('Holiday Craft Fair');

      // Public ICS export
      const icsRes = await handleCalendarGet(
        new Request('http://localhost/api/calendar?format=ics'),
      );
      expect(icsRes.status).toBe(200);
      expect(icsRes.headers.get('content-type')).toContain('text/calendar');
      const icsBody = await icsRes.text();
      expect(icsBody).toContain('Holiday Craft Fair');
      expect(icsBody).not.toContain('Pending Review Item');

      // Admin PATCH
      const patchRes = await handleCalendarPatch(
        new Request(`http://localhost/api/calendar?id=${createdBody.event.id}`, {
          method: 'PATCH',
          headers: {
            Authorization: 'Bearer adm-secret',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ pinToTrmnl: true }),
        }),
      );
      expect(patchRes.status).toBe(200);

      // Admin DELETE
      const delRes = await handleCalendarDelete(
        new Request(`http://localhost/api/calendar?id=${createdBody.event.id}`, {
          method: 'DELETE',
          headers: { Authorization: 'Bearer adm-secret' },
        }),
      );
      expect(delRes.status).toBe(200);

      // /api/calendar-ingest requires CRON_SECRET or ADMIN_SECRET
      const unauthIngest = await handleCalendarIngestPost(
        new Request('http://localhost/api/calendar-ingest', { method: 'POST' }),
      );
      expect(unauthIngest.status).toBe(401);

      mockGetChronicleDigestWithMeta.mockResolvedValue({
        fromCache: true,
        elapsedMs: 1,
        discoveredMainPdfUrl: null,
        discoveredInsertPdfUrls: [],
        sourcePdfs: [],
        combinedChars: 0,
        chunkCount: 0,
        digest: null,
      });

      const authIngest = await handleCalendarIngestPost(
        new Request('http://localhost/api/calendar-ingest', {
          method: 'POST',
          headers: { Authorization: 'Bearer crn-secret' },
        }),
      );
      expect(authIngest.status).toBe(200);

      // /api/newsletter requires ADMIN_SECRET
      const unauthNews = await handleNewsletterGet(
        new Request('http://localhost/api/newsletter'),
      );
      expect(unauthNews.status).toBe(401);

      const postNews = await handleNewsletterPost(
        new Request('http://localhost/api/newsletter', {
          method: 'POST',
          headers: {
            Authorization: 'Bearer adm-secret',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ weekId: '2026-W48' }),
        }),
      );
      expect(postNews.status).toBe(200);

      const getNews = await handleNewsletterGet(
        new Request('http://localhost/api/newsletter?weekId=2026-W48', {
          headers: { Authorization: 'Bearer adm-secret' },
        }),
      );
      expect(getNews.status).toBe(200);
      const getNewsJson = (await getNews.json()) as { draft: { weekId: string } | null };
      expect(getNewsJson.draft?.weekId).toBe('2026-W48');
    });
  });

  describe('Followed feeds registry, /api/sources, and feed-driven ingestion', () => {
    it('auto-seeds default Websites, Instagram handles, Facebook pages, and Chronicle', async () => {
      const feeds = await listFollowedFeeds();
      expect(feeds).toHaveLength(59);
      expect(feeds.find(f => f.id === 'feed-web-chronicle-exclusives')).toMatchObject({
        url: 'https://cornwallchronicle.org/feed/', enabled: true, type: 'website', policy: 'local', autoApprove: false,
      });
      expect(feeds.filter(f => f.type === 'instagram' && f.enabled)).toHaveLength(35);
      expect(feeds.find(f => f.handleOrUrl === '@lakevillejournal')).toMatchObject({
        name: 'The Lakeville Journal', town: 'Lakeville', policy: 'regional', autoApprove: false,
      });
      expect(feeds.some((f) => f.type === 'chronicle')).toBe(true);
      expect(feeds.some((f) => f.type === 'website' && f.url.includes('cornwalllibrary.org'))).toBe(true);
      expect(feeds.some((f) => f.type === 'instagram' && f.handleOrUrl === '@cornwallmarket')).toBe(true);
      expect(feeds.some((f) => f.type === 'facebook' && f.url.includes('facebook.com'))).toBe(true);
    });

    it('supports GET, POST, PATCH (suppress/enable), and DELETE on /api/sources', async () => {
      process.env.NODE_ENV = 'production';
      process.env.ADMIN_SECRET = 'adm-secret';

      const unauth = await handleSourcesGet(new Request('http://localhost/api/sources'));
      expect(unauth.status).toBe(401);

      const listRes = await handleSourcesGet(
        new Request('http://localhost/api/sources', {
          headers: { Authorization: 'Bearer adm-secret' },
        }),
      );
      expect(listRes.status).toBe(200);
      const listJson = (await listRes.json()) as {
        ok: boolean;
        feeds: Array<{ id: string }>;
        counts: { instagram: number; facebook: number; website: number };
      };
      expect(listJson.ok).toBe(true);
      expect(listJson.counts.instagram).toBeGreaterThanOrEqual(10);
      expect(listJson.counts.facebook).toBeGreaterThanOrEqual(5);

      const postRes = await handleSourcesPost(
        new Request('http://localhost/api/sources', {
          method: 'POST',
          headers: {
            Authorization: 'Bearer adm-secret',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            name: 'Cornwall Farmstand',
            type: 'instagram',
            handleOrUrl: '@cornwallfarmstand',
            town: 'West Cornwall',
            category: 'business',
          }),
        }),
      );
      expect(postRes.status).toBe(201);
      const created = (await postRes.json()) as {
        feed: { id: string; url: string; enabled: boolean };
      };
      expect(created.feed.url).toBe('https://www.instagram.com/cornwallfarmstand/');
      expect(created.feed.enabled).toBe(true);

      const patchRes = await handleSourcesPatch(
        new Request(`http://localhost/api/sources?id=${created.feed.id}`, {
          method: 'PATCH',
          headers: {
            Authorization: 'Bearer adm-secret',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ enabled: false }),
        }),
      );
      expect(patchRes.status).toBe(200);
      const patched = (await patchRes.json()) as { feed: { enabled: boolean } };
      expect(patched.feed.enabled).toBe(false);

      const delRes = await handleSourcesDelete(
        new Request(`http://localhost/api/sources?id=${created.feed.id}`, {
          method: 'DELETE',
          headers: { Authorization: 'Bearer adm-secret' },
        }),
      );
      expect(delRes.status).toBe(200);
    });

    it('keeps department policies independent from a trusted parent website', async () => {
      process.env.PARALLEL_API_KEY = 'test-key';
      const town = (await listFollowedFeeds()).find(feed => feed.id === 'feed-web-cornwall-gov')!;
      const parks = { ...town, id: 'parks', name: 'Parks', url: town.url + 'parks/', autoApprove: false };
      await saveFollowedFeeds([
        town, parks,
        { ...parks, id: 'pool', name: 'Pool', url: parks.url + 'pool/', policy: 'monitor' },
        { ...parks, id: 'trails', name: 'Trails', url: parks.url + 'trails/', enabled: false },
      ]);
      mockPostParallelJson.mockResolvedValue({ results: [{ url: town.url, excerpts: ['Community events'] }] });
      mockParallelChatJson.mockResolvedValue({ events: ['town', 'parks', 'parks/pool', 'parks/trails'].map(title => ({
        title, date: '2026-11-29', time: '2:00 PM', location: 'Cornwall', sourceType: 'parallel-search',
        url: town.url.replace('www.', '') + title + '/calendar', sourceLabel: town.name,
      })) });
      const result = await ingestWeeklyCalendar({ now: new Date('2026-11-25T15:00:00Z') });
      expect(Object.fromEntries(result.events.map(event => [event.title, event.status]))).toEqual({
        town: 'approved', parks: 'pending',
      });
    });

    it('excludes suppressed feeds from ingestWeeklyCalendar and respects autoApprove trust', async () => {
      process.env.PARALLEL_API_KEY = 'test-key';
      const feeds = await listFollowedFeeds();
      const suppressedUrl = 'https://www.sharonplayhouse.org/';
      await saveFollowedFeeds(
        feeds.map((f) => (f.url === suppressedUrl ? { ...f, enabled: false } : f)),
      );

      mockGetChronicleDigestWithMeta.mockResolvedValue({
        fromCache: true,
        elapsedMs: 1,
        discoveredMainPdfUrl: 'https://cornwallchronicle.org/nov.pdf',
        discoveredInsertPdfUrls: [],
        sourcePdfs: [],
        combinedChars: 100,
        chunkCount: 1,
        digest: {
          issueLabel: 'NOVEMBER 2026',
          pdfUrl: 'https://cornwallchronicle.org/nov.pdf',
          fetchedAt: '2026-11-25T12:00:00.000Z',
          events: [
            {
              date: '2026-11-28',
              time: '6:00 PM',
              title: 'Cornwall Chronicle Town Gathering',
              location: 'Town Hall',
              summary: 'Monthly community gathering.',
              isMajor: true,
            },
          ],
          briefs: [],
          natureAndLore: [],
        },
      });

      const extractUrlsSeen: string[] = [];
      mockPostParallelJson.mockImplementation(async (path: string, body: { urls?: string[] }) => {
        if (path === '/v1/extract') {
          extractUrlsSeen.push(...(body.urls ?? []));
          return {
            results: [
              {
                url: 'https://cornwalllibrary.org/events/',
                title: 'Cornwall Library Events',
                excerpts: ['Author Reading on 2026-11-29 at 4:00 PM'],
              },
            ],
          };
        }
        return {
          results: [
            {
              url: 'https://www.instagram.com/cornwallmarket/',
              title: 'Cornwall Market',
              excerpts: ['Weekend Acoustic Night 2026-11-29 at 5:30 PM'],
            },
          ],
        };
      });

      mockParallelChatJson.mockResolvedValue({
        events: [
          {
            date: '2026-11-29',
            time: '4:00 PM',
            title: 'Library Author Reading',
            location: 'Cornwall Library',
            summary: 'Talk with local author.',
            url: 'https://cornwalllibrary.org/events/',
            category: 'library',
            sourceType: 'parallel-extract',
            sourceLabel: 'Cornwall Library Events',
            isMajor: false,
          },
          {
            date: '2026-11-29',
            time: '5:30 PM',
            title: 'Market Acoustic Night',
            location: 'Cornwall Market',
            summary: 'Live music and pastries.',
            url: 'https://www.instagram.com/cornwallmarket/',
            category: 'business',
            sourceType: 'instagram',
            sourceLabel: '@cornwallmarket',
            isMajor: false,
          },
        ],
      });

      const result = await ingestWeeklyCalendar({
        now: new Date('2026-11-25T15:00:00Z'),
      });

      expect(extractUrlsSeen).not.toContain(suppressedUrl);
      const chronicleEv = result.events.find((e) => e.title === 'Cornwall Chronicle Town Gathering');
      const libraryEv = result.events.find((e) => e.title === 'Library Author Reading');
      const igEv = result.events.find((e) => e.title === 'Market Acoustic Night');

      expect(chronicleEv?.status).toBe('approved');
      expect(libraryEv?.status).toBe('approved');
      expect(igEv?.source).toBe('instagram');
      expect(igEv?.status).toBe('pending');
    });
  });
});
