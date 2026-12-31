import { createHash } from 'node:crypto';
import { domain, websiteMatcher } from '../src/calendar/website-source.ts';
import { isChronicleWebFeed, readChronicleWeb } from './chronicle-web.mjs';
import { archivePosts, postBytes, rememberDataset } from './instagram-media.mjs';

const PARALLEL = 'https://api.parallel.ai/v1';
const APIFY = 'https://api.apify.com/v2';
const POSTS_PER_HANDLE = 3;
const EXTRACT_SIZE = 8;
const WEB_BATCH_SIZE = 2 * EXTRACT_SIZE;

// Only the Habitat proxy supplies credentials. Never persist vendor error bodies.
async function request(proxyFetch, url, body, timeoutMs) {
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    const response = await proxyFetch(url, {
      method: body ? 'POST' : 'GET',
      redirect: 'error',
      signal,
      ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
    if (!response.ok) return { error: `HTTP ${response.status}` };
    return { data: await response.json() };
  } catch {
    return { error: signal.aborted ? 'Request timed out' : 'Request failed' };
  }
}

function publicUrl(value) {
  const url = typeof value === 'string' && URL.parse(value);
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.port) return;
  return url;
}

function observe(feed, url, title, text, nativeId, publishedAt) {
  const id = createHash('sha256')
    .update(JSON.stringify([feed.id, nativeId ?? url, title, text]))
    .digest('hex');
  return {
    id, sourceId: feed.id, url, title, text, fetchedAt: new Date().toISOString(),
    ...(nativeId && { nativeId }),
    ...(typeof publishedAt === 'string' && Number.isFinite(Date.parse(publishedAt)) && { publishedAt }),
  };
}

function result(feed, observations, detail, skipped = false) {
  const count = observations.length;
  const status = skipped ? 'skipped' : count ? 'ok' : detail ? 'error' : 'empty';
  return { observations, check: { sourceId: feed.id, status, count, ...(detail && { detail }) } };
}

async function chronicleWeb(feed) {
  try {
    const pages = await readChronicleWeb();
    return result(feed, pages.map(page => observe(feed, page.url, page.title, page.text, undefined, page.publishedAt)));
  } catch {
    return result(feed, [], 'Could not read Chronicle Web Exclusives RSS');
  }
}

async function websites(proxyFetch, feeds, owner) {
  // Run one search and at most two extracts concurrently, even for large registries.
  const results = [];
  for (let i = 0; i < feeds.length; i += WEB_BATCH_SIZE) {
    results.push(...await websiteBatch(proxyFetch, feeds.slice(i, i + WEB_BATCH_SIZE), owner));
  }
  return results;
}

async function websiteBatch(proxyFetch, feeds, owner) {
  const sites = feeds.map(feed => ({ feed, url: publicUrl(feed.url) }));
  const valid = sites.filter(site => site.url);
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  const objective = `Find current public notices and upcoming events in Cornwall, Connecticut as of ${today}. Include dates, times, venues and what residents should know.`;
  const searches = ['Cornwall CT events public notices town calendar', 'Cornwall Connecticut library programs community events'];
  const search = valid.length && request(proxyFetch, `${PARALLEL}/search`, {
    objective, search_queries: searches, mode: 'fast',
    advanced_settings: {
      max_results: 8,
      source_policy: { include_domains: [...new Set(valid.map(site => domain(site.url)))] },
    },
  }, 10_000);
  for (let i = 0; i < valid.length; i += EXTRACT_SIZE) {
    const batch = valid.slice(i, i + EXTRACT_SIZE);
    const extract = request(proxyFetch, `${PARALLEL}/extract`, {
      urls: batch.map(site => site.url.href), objective, search_queries: searches,
      advanced_settings: {
        excerpt_settings: { max_chars_per_result: 3000 },
        fetch_policy: { max_age_seconds: 3600, timeout_seconds: 8 },
        full_content: false,
      },
    }, 13_000);
    for (const site of batch) site.extract = extract;
  }
  return Promise.all(sites.map(async ({ feed, url, extract }) => {
    if (!url) return result(feed, [], 'Invalid website URL');
    const [matched, discovery] = await Promise.all([extract, search]);
    const pages = new Map();
    const errors = [];
    for (const [label, response] of [['Extract', matched], ['Search', discovery]]) {
      if (!Array.isArray(response.data?.results)) {
        errors.push(`${label} ${response.error ?? 'invalid response'}`);
        continue;
      }
      const failures = response.data.errors ?? response.data.failed_results;
      if (Array.isArray(failures) && failures.some(row => owner(publicUrl(row?.url)) === feed)) {
        errors.push(`${label} failed for source`);
      }
      for (const row of response.data.results.slice(0, 8)) {
        const link = publicUrl(row?.url);
        if (owner(link) !== feed || pages.has(link.href)) continue;
        const excerpts = Array.isArray(row.excerpts) ? row.excerpts.filter(s => typeof s === 'string') : [];
        const text = (excerpts.join('\n').trim() || (typeof row.full_content === 'string' ? row.full_content.trim() : '')).slice(0, 3000);
        if (!text) continue;
        const title = (typeof row.title === 'string' && row.title.trim() || feed.name).slice(0, 240);
        pages.set(link.href, observe(feed, link.href, title, text, undefined, row.publish_date));
      }
    }
    return result(feed, [...pages.values()], errors.join(', '));
  }));
}

function profile(value) {
  const url = publicUrl(value);
  if (domain(url) === 'instagram.com') return /^\/([a-z0-9._]{1,30})\/?$/i.exec(url.pathname)?.[1].toLowerCase();
}

// One-time migration for older caption-only batches which had no receipt.
// Look up only run metadata. Refuse ambiguous matches before reading items,
// and verify every existing post ID before archiving anything.
export async function restorePhotos({ proxyFetch, feeds, batch, dataDir, readPhoto }) {
  const originals = batch?.observations.filter(o => o.nativeId) ?? [];
  const when = Date.parse(originals[0]?.fetchedAt);
  if (!originals.length || originals.some(o => o.rawArtifactId || Math.abs(Date.parse(o.fetchedAt) - when) > 1000))
    throw new Error('Expected one legacy social batch');
  const ids = new Set(batch.checks.filter(c => c.status !== 'skipped').map(c => c.sourceId));
  const profiles = feeds.filter(f => f.enabled && f.type === 'instagram' && ids.has(f.id));
  const runs = await request(proxyFetch, APIFY + '/acts/apify~instagram-scraper/runs?desc=true&limit=100&status=SUCCEEDED', null, 15000);
  const matches = runs.data?.data?.items?.filter(run => {
    const age = when - Date.parse(run.finishedAt);
    return run.status === 'SUCCEEDED' && age >= -1000 && age < 15000;
  });
  if (matches?.length !== 1 || !matches[0].defaultDatasetId)
    throw new Error('No unique matching Apify dataset');
  const rows = await instagram(proxyFetch, profiles, matches[0].defaultDatasetId, false, dataDir, readPhoto, { legacy: originals });
  const restored = new Map(rows.flatMap(r => r.observations).map(o => [o.id, o]));
  return { ...batch, observations: batch.observations.map(o => restored.has(o.id)
    ? { ...restored.get(o.id), fetchedAt: o.fetchedAt } : o) };
}

async function instagram(proxyFetch, feeds, dataset, launch, dataDir, readPhoto,
  { legacy, postsPerHandle = POSTS_PER_HANDLE, receiptDir = dataDir } = {}) {
  if (!feeds.length) return [];
  const fail = (detail, skipped) => feeds.map(feed => result(feed, [], detail, skipped));
  const handles = feeds.map(feed => profile(feed.url));
  const valid = [...new Set(handles.filter(Boolean))];
  if (!valid.length) return fail('Invalid Instagram profile');
  // A supplied dataset is read-only. Failed reads must never cause a paid retry.
  const startRun = dataset == null;
  let usageTotalUsd;
  if (startRun) {
    if (launch !== true) return fail('No dataset selected and actor disabled', true);
    if (!Number.isInteger(postsPerHandle) || postsPerHandle < 1 || postsPerHandle > POSTS_PER_HANDLE)
      throw new RangeError('Invalid Instagram result limit');
    const params = new URLSearchParams({
      waitForFinish: '20', timeout: '90', maxItems: String(valid.length * postsPerHandle),
      maxTotalChargeUsd: valid.length === 1 && valid[0] === 'cornwallchronicle' ? '0.01' : valid.length <= 3 ? '0.10' : '0.15',
    });
    let run = await request(proxyFetch, `${APIFY}/acts/apify~instagram-scraper/runs?${params}`, {
      directUrls: valid.map(handle => `https://www.instagram.com/${handle}/`),
      resultsType: 'posts', resultsLimit: postsPerHandle,
      onlyPostsNewerThan: new Date(Date.now() - 21 * 86400_000).toISOString(),
    }, 30_000);
    // A long-running actor only needs a status check. Never resubmit the POST.
    const runId = run.data?.data?.id;
    for (let attempt = 0; attempt < 4 && ['READY', 'RUNNING'].includes(run.data?.data?.status); attempt++) {
      if (typeof runId !== 'string' || !/^[\w-]{1,100}$/.test(runId)) break;
      run = await request(proxyFetch, `${APIFY}/actor-runs/${runId}?waitForFinish=20`, null, 26_000);
    }
    if (run.data?.data?.status !== 'SUCCEEDED') return fail(run.error ?? 'Instagram actor did not complete');
    dataset = run.data.data.defaultDatasetId;
    if (Number.isFinite(run.data.data.usageTotalUsd)) usageTotalUsd = run.data.data.usageTotalUsd;
  }
  if (typeof dataset !== 'string' || !/^[\w-]{1,100}$/.test(dataset)) return fail('Invalid dataset ID');
  if (startRun && receiptDir) await rememberDataset(receiptDir, dataset, feeds.map(f => f.url), usageTotalUsd);
  // Fetch complete public posts (including carousels), excluding Apify's
  // hidden fields. A 13-profile pass can return more than 30 records.
  const limit = Math.max(30, valid.length * POSTS_PER_HANDLE);
  const params = new URLSearchParams({
    clean: 'true', limit: String(limit), desc: 'true',
  });
  const rows = await request(proxyFetch, `${APIFY}/datasets/${dataset}/items?${params}`, null, 25_000);
  if (!Array.isArray(rows.data)) return fail(rows.error ?? 'Invalid dataset response');
  if (!startRun && receiptDir && !legacy) await rememberDataset(receiptDir, dataset, feeds.map(f => f.url));
  const originals = [];
  const results = feeds.map((feed, i) => {
    const handle = handles[i];
    if (!handle) return result(feed, [], 'Invalid Instagram profile');
    const posts = new Map();
    let detail;
    for (const row of rows.data.slice(0, limit)) {
      const owner = typeof row?.ownerUsername === 'string' && row.ownerUsername.toLowerCase();
      if (row?.error || row?.isPrivate) {
        if ((profile(row.inputUrl) === handle || owner === handle) && (row.isPrivate || row.error !== 'no_items'))
          detail = 'Instagram profile unavailable';
        continue;
      }
      if (owner !== handle) continue;
      const code = row.shortCode;
      if (typeof code !== 'string' || !/^[\w-]{1,64}$/.test(code) || posts.has(code)) continue;
      const caption = typeof row.caption === 'string' && row.caption.trim().slice(0, 3000);
      const link = publicUrl(row.url);
      if (domain(link) !== 'instagram.com') continue;
      const post = /^\/(?:([a-zA-Z0-9._]{1,30})\/)?(?:p|reel|tv)\/([\w-]+)\/?$/.exec(link.pathname);
      if (post?.[2] !== code || (post[1] && post[1].toLowerCase() !== handle)) continue;
      const bytes = postBytes(row);
      if (!bytes) {
        detail = 'Unexpected Instagram post metadata';
        continue;
      }
      const observation = observe(feed, link.origin + link.pathname, feed.name,
        caption || `Instagram post by @${handle}`, code, row.timestamp);
      originals.push({ row, bytes, observation });
      posts.set(code, observation);
      if (posts.size === POSTS_PER_HANDLE) break;
    }
    return result(feed, [...posts.values()], detail);
  });
  if (legacy) {
    const ids = new Set(legacy.map(o => o.id));
    if (originals.length !== ids.size || originals.some(o => !ids.has(o.observation.id)))
      throw new Error('Legacy observations differ from the dataset');
  }
  if (dataDir) await archivePosts(dataDir, originals, readPhoto);
  for (const { check, observations } of results) {
    const failures = observations.reduce((n, item) => n + (item.mediaErrors ?? 0), 0);
    if (failures) check.detail = [check.detail, `Photos unavailable: ${failures}`].filter(Boolean).join(', ');
  }
  return results;
}

/** Collect public evidence only. The caller handles the monthly PDF and editorial decisions. */
export async function collect({
  proxyFetch, feeds, websiteLimit = feeds.length, instagramLimit = 0, instagramDatasetId, runInstagram = false,
  dataDir, readPhoto, instagramPostsPerHandle, instagramReceiptDir,
}) {
  const enabled = feeds.filter(feed => feed.enabled);
  const limit = (n, max) => Number.isInteger(n) ? Math.max(0, Math.min(n, max)) : 0;
  const priority = feed => ['feed-web-cornwall-gov', 'feed-web-cornwall-library'].includes(feed.id);
  const web = enabled.filter(feed => feed.type === 'website')
    .sort((a, b) => Number(priority(b)) - Number(priority(a))).slice(0, limit(websiteLimit, enabled.length));
  const social = enabled.filter(feed => feed.type === 'instagram').slice(0, limit(instagramLimit, enabled.length));
  const results = (await Promise.all([
    websites(proxyFetch, web.filter(feed => !isChronicleWebFeed(feed)), websiteMatcher(feeds)),
    ...web.filter(isChronicleWebFeed).map(chronicleWeb),
    instagram(proxyFetch, social, instagramDatasetId, runInstagram, dataDir, readPhoto,
      { postsPerHandle: instagramPostsPerHandle, receiptDir: instagramReceiptDir }),
  ])).flat();
  return { observations: results.flatMap(item => item.observations), checks: results.map(item => item.check) };
}
