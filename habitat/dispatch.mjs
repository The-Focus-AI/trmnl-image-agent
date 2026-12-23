import { randomBytes } from 'node:crypto';
import { constants } from 'node:fs';
import { copyFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { originalBytes } from './warehouse/provenance.mjs';
import { DatabaseSync } from 'node:sqlite';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { configureHabitatTransport } from '../src/sources/parallel.ts';
import { createRiverReader } from '../src/sources/river.ts';
import { listCalendarEvents, listFollowedFeeds } from '../src/calendar/store.ts';
import { serveDispatch } from '../src/http.ts';
import { configureHabitatReader } from '../src/synthesize.ts';
import { renderWhatsOnHtml } from '../src/render/whats-on.ts';
import { hasDisplayParams, marketHome } from '../src/render/market.ts';
import { DISPLAY_PATH } from '../src/render/navigation.ts';
import { serveMarketAsset } from '../src/market-assets.ts';
import { collect, restorePhotos } from './collect.mjs';
import { claimOnboarding } from './instagram-onboarding.mjs';
import { createFrontPage } from './front-photo.mjs';
import { frontPhotoBytes } from '../src/front-photo.ts';
import { createSchedule, calendarDue } from './schedule.mjs';
import { createPublisher, publicCopy, signingIdentity } from './publication.mjs';
import { existsSync } from 'node:fs';
import { linkedReadings, originalSources } from './coverage.mjs';

const routes = new Set(['/','/dispatch','/dispatch/','/api','/api/index','/whats-on','/api/whats-on',
  '/admin','/api/admin','/api/calendar','/api/calendar-ingest','/api/sources',
  '/api/newsletter','/api/chronicle','/api/cron','/api/health','/mockups','/favicon.ico']);

async function load(path) {
  try { return JSON.parse(await readFile(path, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}

async function save(path, data) {
  await writeFile(path + '.next', JSON.stringify(data), { mode: 0o600 });
  await rename(path + '.next', path);
}

export async function startDispatch({ proxyFetch, readPhoto, dir = resolve(import.meta.dirname, '../logs/habitat'), managed = false, scheduled = false }) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  process.env.CORNWALL_LOCAL_DIR = dir;
  configureHabitatTransport(proxyFetch);
  for (const file of managed ? [] : ['dispatch-history.json', 'calendar-state.json', 'chronicle-cache.json']) {
    try { await copyFile(join(dir, '..', file), join(dir, file), constants.COPYFILE_EXCL); }
    catch (error) { if (!['ENOENT', 'EEXIST'].includes(error.code)) throw error; }
  }
  const latest = join(dir, 'active.json');
  const incoming = join(dir, 'incoming.json');
  let active = await load(latest);
  let job = null;
  let status = { phase: 'ready' };
  const readRiver = createRiverReader();
  const front = createFrontPage(dir);
  const schedule = createSchedule({ dir, run: mode => run(mode, false, true) });
  const publisher = scheduled && existsSync(join(dir, 'publisher.sqlite')) ? createPublisher({
    identity: signingIdentity(dir),
    transport: proxyFetch,
    async copy() {
      const snapshot = active;
      if (!snapshot?.view || job) return;
      const events = await listCalendarEvents({ status: 'approved' });
      const { photo } = await front.current(snapshot, await listFollowedFeeds());
      return publicCopy(snapshot, events, await withCurrentRiver(snapshot.view), photo);
    },
  }) : null;

  // An immediate transaction provides an OS-backed exclusive writer lease.
  // It is released on close or crash, including during an interrupted CLI sync.
  function run(mode, refreshChronicle = false, automatic = false, requestedUrls) {
    if (job) return Promise.resolve(false);
    const lock = new DatabaseSync(join(dir, 'writer.sqlite'));
    try {
      lock.exec('BEGIN IMMEDIATE');
    } catch (error) {
      lock.close();
      if (error.errcode === 5) return Promise.resolve(false);
      throw error;
    }
    status = { phase: mode };
    job = (async () => {
      if (!automatic) await schedule.record(mode);
      active = await load(latest) ?? active;
      if (automatic && mode === 'refresh') {
        const marker = join(dir, 'calendar-attempt.json');
        const now = new Date();
        if (calendarDue(now, (await load(marker))?.attemptedAt)) {
          await save(marker, { attemptedAt: now.toISOString() });
          try {
            const { ingestWeeklyCalendar } = await import('../src/calendar/ingest.ts');
            await ingestWeeklyCalendar({ trigger: 'cron' });
          } catch {
            console.warn('Weekly calendar ingest failed. Keeping the approved calendar.');
          }
        }
      }
      await refresh(mode, refreshChronicle, requestedUrls);
      return true;
    })().catch(error => {
      const source = error.stack?.match(/\/(weather|river|chronicle|parallel|synthesize|stage|publish|collect|instagram-media)\.(?:ts|mjs):\d+/)?.[0];
      const summary = error.message?.match(/^(?:Instagram unavailable|No previous dataset to resume|No enabled Instagram feeds|NWS weather API returned no forecast|Parallel [\w/.-]+ (?:failed with HTTP \d{3}|returned (?:empty message content|invalid JSON|no answers)))/)?.[0];
      const reason = [summary || error.cause?.code || error.code || error.name, source].filter(Boolean).join(' ');
      status = { phase: 'failed', step: status.phase, reason };
      console.error('Dispatch job failed', status.step, reason);
      throw error;
    }).finally(() => {
      job = null;
      lock.close();
      void publisher?.tick();
    });
    return job;
  }

  async function withCurrentRiver(view) {
    const river = await readRiver(view.edition.river);
    return { ...view, edition: { ...view.edition, river } };
  }

  async function refresh(mode, refreshChronicle, requestedUrls) {
    const feeds = await listFollowedFeeds();
    if (mode === 'restore') {
      const batch = await restorePhotos({ proxyFetch, feeds, batch: await load(incoming), dataDir: dir, readPhoto });
      if (!batch.observations.some(o => o.rawArtifactId)) throw new Error('No verified original posts recovered');
      await save(incoming, batch);
      mode = 'replay';
    }
    const social = mode === 'instagram' || mode === 'resume';
    if (mode === 'collect' || social || mode === 'refresh') {
      const receipt = mode === 'resume' ? await load(join(dir, 'instagram-dataset.json')) : undefined;
      const dataset = receipt?.datasetId;
      if (mode === 'resume' && !dataset) throw new Error('No previous dataset to resume');
      const urls = requestedUrls ?? receipt?.urls;
      const handles = feeds.filter(f => f.enabled && f.type === 'instagram' && (!urls || urls.includes(f.url)));
      if (requestedUrls && (handles.length !== requestedUrls.length ||
          new Set(handles.map(f => f.url)).size !== requestedUrls.length)) throw new Error('Instagram registry changed');
      if (social && !handles.length) throw new Error('No enabled Instagram feeds');
      if (social) status = { phase: 'Collecting Instagram posts and photos' };
      const data = await collect({ proxyFetch, readPhoto, feeds: social ? handles : feeds, websiteLimit: social ? 0 : 15,
        dataDir: dir, instagramDatasetId: dataset, instagramPostsPerHandle: requestedUrls ? 2 : 3,
        instagramLimit: social ? handles.length : 0, runInstagram: mode === 'instagram' });
      if (social) {
        const photos = data.observations.flatMap(o => o.media ?? []);
        const check = { checkedAt: new Date().toISOString(), profiles: handles.length,
          posts: data.observations.length, photos: photos.length,
          uniquePhotos: new Set(photos.map(p => p.artifactId)).size,
          failedPhotos: data.observations.reduce((n, o) => n + (o.mediaErrors ?? 0), 0),
          checks: data.checks.map(c => ({ ...c, handle: handles.find(f => f.id === c.sourceId)?.handleOrUrl })),
        };
        await save(join(dir, 'instagram-check.json'), check);
        console.log('Instagram collection', check);
        if (data.checks.length !== handles.length || data.checks.every(c => c.status === 'error' || c.status === 'skipped')) {
          throw new Error('Instagram unavailable');
        }
      }
      const previous = await load(incoming);
      const ids = new Set(data.checks.map((c) => c.sourceId));
      const combined = {
        // The warehouse retains older successful batches. Do not count old
        // observations toward a new empty or failed check.
        observations: [...(previous?.observations ?? []).filter(o => !ids.has(o.sourceId)), ...data.observations],
        checks: [...(previous?.checks ?? []).filter(c => !ids.has(c.sourceId)), ...data.checks],
      };
      await save(incoming, combined);
      status = { phase: 'collected', checks: combined.checks, received: data.observations.length };
      if (mode === 'collect') return;
    }
    const { buildSnapshot } = await import('./pipeline.mjs');
    // A social sync commits its originals, warehouse and graph independently
    // of the weather feed or the editor. A later edition uses the new records.
    const next = await buildSnapshot({ dir, active, feeds, batch: await load(incoming), mode: social ? 'replay' : mode, refreshChronicle,
      progress: phase => { status = { phase }; } });
    if (social) next.report.mode = mode;
    await save(latest, next);
    active = next;
    status = { phase: 'ready' };
  }

  configureHabitatReader(async (force, refreshChronicle) => {
    if (!managed && (force || refreshChronicle || !active?.view)) {
      await (job ?? run('refresh', refreshChronicle)).catch(() => {});
    }
    if (!active?.view) throw new Error('No verified local edition available. Check /newsroom.');
    return withCurrentRiver(active.view);
  });

  async function handle(req, res) {
    const send = (code, value, type = 'application/json') => {
      res.writeHead(code, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(typeof value === 'string' ? value : JSON.stringify(value));
      return true;
    };
    const url = new URL(req.url ?? '/', 'http://' + req.headers.host);
    let { pathname } = url;
    let editor = false;
    if (!job && !managed) active = await load(latest) ?? active;
    if (managed) {
      // Gaia protects /api/* and /shell/* even if the public front door is enabled.
      const protectedPages = {
        '/newsroom': '/api/dispatch/newsroom', '/newsroom/instagram': '/api/dispatch/newsroom/instagram',
        '/admin': '/api/admin',
      };
      if (Object.hasOwn(protectedPages, pathname)) {
        if (!['GET', 'HEAD'].includes(req.method)) {
          res.setHeader('Allow', 'GET, HEAD');
          return send(405, { error: 'Use the protected API for writes' });
        }
        // Gaia follows HTTP redirects inside its relay. Navigate in the browser
        // so the Hub can authorize this user's session on the protected route.
        const args = new URLSearchParams();
        if (pathname === '/admin') {
          const daypart = url.searchParams.get('daypart');
          if (['morning','midday','evening','weekend'].includes(daypart)) args.set('daypart', daypart);
          if (url.searchParams.get('format') === 'json') args.set('format', 'json');
          for (const flag of ['refresh','refreshChronicle']) {
            if (url.searchParams.get(flag) === '1') args.set(flag, '1');
          }
        }
        const dest = protectedPages[pathname] + (args.size ? '?' + args.toString().replaceAll('&', '&amp;') : '');
        res.setHeader('Referrer-Policy', 'no-referrer');
        res.setHeader('Content-Security-Policy', "default-src 'none'; base-uri 'none'; frame-ancestors 'none'");
        return send(200, `<!doctype html><html lang="en"><meta charset="utf-8">
          <meta http-equiv="refresh" content="0;url=${dest}"><title>The Cornwall Dispatch</title>
          <a href="${dest}">Continue to The Cornwall Dispatch</a></html>`, 'text/html');
      }
      if (pathname.startsWith('/api/') && (routes.has(pathname) || pathname.startsWith('/api/dispatch/'))) {
        // The managed worker requires the Hub's private bearer token on
        // loopback. Only trust its injected roles on protected shell routes.
        const role = req.headers['x-gaia-agent-access'];
        const shell = req.headers['x-gaia-surface'] === 'shell';
        editor = shell && ['admin', 'editor'].includes(role);
        const readOnly = req.method === 'GET' && pathname.startsWith('/api/dispatch/');
        if (!editor && !(shell && readOnly && ['viewer', 'token'].includes(role))) {
          return send(403, { error: 'Sign in with Gaia newsroom access' });
        }
        if (!readOnly && !['GET','HEAD'].includes(req.method) && req.headers['sec-fetch-site'] === 'cross-site')
          return send(403, { error: 'Cross-site write rejected' });
      }
      if (pathname === '/api/dispatch/newsroom' || pathname === '/api/dispatch/newsroom/instagram')
        pathname = pathname.slice('/api/dispatch'.length);
      if (pathname === '/whats-on' && url.searchParams.get('format') === 'json') return send(404, {});
      if (['/dispatch', '/dispatch/', '/whats-on'].includes(pathname) && !active?.view) return send(503, { error: 'Preparing first edition' });
    }
    // Keep existing bookmarked poster controls on / working. Ordinary visits
    // (including campaign links) open the market without invoking synthesis.
    if (pathname === '/') {
      if (!hasDisplayParams(url.searchParams)) return send(200, marketHome(active?.view?.edition), 'text/html');
      url.pathname = DISPLAY_PATH;
    }
    if (pathname.startsWith('/market/')) {
      return await serveMarketAsset(pathname, res) || send(404, 'Not found', 'text/plain');
    }
    if (pathname === '/api/dispatch/status') return send(200, { ...status, busy: Boolean(job), report: active?.report });
    if (pathname === '/api/dispatch/edition') {
      if (!active?.view) return send(404, {});
      return send(200, (await withCurrentRiver(active.view)).edition);
    }
    if (pathname === '/api/dispatch/refresh') {
      if (req.method !== 'POST' || req.headers['x-dispatch-local'] !== '1') return send(403, { error: 'Local POST required' });
      const mode = url.searchParams.get('mode') ?? 'refresh';
      if (!['refresh','collect','instagram','replay','edition'].includes(mode)) return send(400, { error: 'Unknown mode' });
      if (job) return send(409, { error: 'Run already in progress' });
      void run(mode).catch(() => {});
      if (!job) return send(409, { error: 'Another worker is running' });
      return send(202, { started: mode });
    }
    if (pathname === '/newsroom') {
      const { newsroom } = await import('./newsroom.mjs');
      return send(200, newsroom(active?.report, status, Boolean(job), managed), 'text/html');
    }
    if (pathname === '/api/dispatch/front-photo') {
      if (req.method !== 'POST' || req.headers['x-dispatch-local'] !== '1' ||
          req.headers['sec-fetch-site'] === 'cross-site') return send(403, { error: 'Editor request required' });
      const ok = await front.update(active, await listFollowedFeeds(), Object.fromEntries(url.searchParams));
      if (!ok) return send(422, { error: 'Choose an available photo from an enabled Instagram feed.' });
      void publisher?.tick();
      return send(200, { ok: true });
    }
    if (pathname === '/newsroom/instagram') {
      const nonce = randomBytes(18).toString('base64');
      res.setHeader('Content-Security-Policy', `default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; script-src 'nonce-${nonce}'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'`);
      res.setHeader('Referrer-Policy', 'no-referrer');
      const { photos } = await import('./photos.mjs');
      const last = await load(join(dir, 'instagram-check.json'));
      // A targeted sync only updates its own profiles. Keep earlier results
      // for the remaining accounts. The gallery uses the last check per ID.
      const report = { ...active?.report, ...(last && {
        checks: [...(active?.report?.checks ?? []), ...last.checks], checkedAt: last.checkedAt,
      }) };
      const feeds = await listFollowedFeeds();
      const options = { edit: !managed || editor, nonce, selection: graph => front.current(active, feeds, graph) };
      return send(200, await photos(dir, feeds, report, managed, options), 'text/html');
    }
    const image = /^\/api\/dispatch\/photo\/([a-f0-9]{64})$/.exec(pathname);
    if (image) {
      const { imageType } = await import('./instagram-media.mjs');
      const bytes = await originalBytes(dir, image[1]).catch(() => null);
      const type = bytes && imageType(bytes);
      if (!type) return send(404, {});
      res.writeHead(200, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store', 'Cross-Origin-Resource-Policy': 'same-origin' });
      res.end(bytes);
      return true;
    }
    if (pathname === '/whats-on' && url.searchParams.has('photo')) {
      const { photo } = await front.current(active, await listFollowedFeeds());
      const bytes = frontPhotoBytes(photo, url.searchParams.get('photo'));
      if (!bytes) return send(404, {});
      res.writeHead(200, { 'Content-Type': 'image/webp', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store' });
      res.end(bytes);
      return true;
    }
    if (active?.view && ['/whats-on', '/api/whats-on'].includes(pathname)) {
      const snapshot = active;
      const [events, fullView] = await Promise.all([
        listCalendarEvents({ status: 'approved' }), withCurrentRiver(snapshot.view),
      ]);
      const props = { fullView, events, generatedAt: new Date().toISOString() };
      if (url.searchParams.get('format') === 'json') return send(200, props);
      const resolveSource = originalSources(snapshot.view.parallel.snippetsSentToSynthesis, events);
      const { photo: frontPhoto } = await front.current(snapshot, await listFollowedFeeds());
      return send(200, renderWhatsOnHtml({ ...props, frontPhoto, readings: linkedReadings(snapshot, resolveSource) }), 'text/html');
    }
    if (!routes.has(pathname)
        && !pathname.startsWith('/mockups/') && !pathname.startsWith('/mockup-assets/')) return false;
    await serveDispatch(req, res, url, editor);
    return true;
  }
  function summary() {
    const r = active?.report;
    if (!r) return { phase: status.phase };
    return {
      phase: status.phase, generatedAt: r.generatedAt,
      reviewedSample: r.evaluation && {
        placements: r.evaluation.placements,
        result: 'The matcher correctly found ' + r.evaluation.correct + ' out of ' +
          r.evaluation.pairs + ' known duplicate pairs. It missed ' + r.evaluation.missed +
          ' pairs and falsely matched ' + r.evaluation.falseMatches + '.',
      },
      editions: r.graph.editions, verifiedPlacements: r.graph.verifiedPlacements, subjects: r.graph.subjects,
      instagramPosts: r.graph.instagramPosts, photos: r.graph.mediaArtifacts, occurrences: r.graph.mediaOccurrences,
      checked: r.checks.filter(c => c.status !== 'skipped').length,
      received: r.checks.filter(c => c.status === 'ok').length,
      unavailable: r.checks.filter(c => c.status === 'error').map(c => c.name),
      lead: active.view?.edition.leadStory.headline,
      coverage: r.groups.slice(0, 12).map(g => [g.title, g.items.length]),
    };
  }
  if (scheduled) {
    // A failed devenv build can leave the Hub online without data tools.
    // Verify those before the first scheduled actor request.
    const { duckdb } = await import('./warehouse/stage.mjs');
    const { localGraph } = await import('./ontology/publish.mjs');
    execFileSync(duckdb(), ['--version'], { env: { HOME: dir, PATH: process.env.PATH }, timeout: 10000 });
    await localGraph(dir).run('--version');
    const requested = await claimOnboarding(dir).catch(() => console.warn('Rejected Instagram onboarding request.'));
    if (requested) void run('instagram', false, false, requested).catch(() => {});
    publisher?.start();
    void schedule.start();
  }
  return { handle, summary, run, async stop() {
    await schedule.stop();
    await job?.catch(() => {});
    await publisher?.stop();
    configureHabitatReader();
    configureHabitatTransport();
  } };
}
