import 'dotenv/config';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { renderAdminHtml, renderAdminLoginHtml } from '../src/render/admin.js';
import { instagramReport } from '../src/admin-instagram.js';
import { listFollowedFeeds } from '../src/calendar/store.js';
import { buildAdminDataPayload } from '../src/synthesize.js';
import { isManagedEditor } from '../src/managed-access.js';
import { habitatEnabled } from '../src/publication.js';
import { habitatRedirect } from './shell.js';

const SESSION_COOKIE_NAME = 'cornwall_admin_session';

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function signSessionToken(secret: string): string {
  const payload = 'cornwall-admin-v1';
  const sig = createHmac('sha256', secret).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

function parseCookieHeader(cookieHeader: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

async function checkAdminAuth(request: Request): Promise<{
  authorized: boolean;
  authEnabled: boolean;
  secretMissingInProd: boolean;
  makeSessionCookie?: () => string;
  clearSessionCookie?: () => string;
}> {
  if (isManagedEditor(request)) return { authorized: true, authEnabled: false, secretMissingInProd: false };
  // Prefer shared src/auth.ts if available after merge
  try {
    const authPath = '../src/auth.js';
    const authMod = (await import(authPath)) as {
      isAuthorizedAdminRequest?: (req: Request) => boolean;
      createAdminSessionCookie?: () => string;
      clearAdminSessionCookie?: () => string;
    };
    if (typeof authMod.isAuthorizedAdminRequest === 'function') {
      const secret = process.env.ADMIN_SECRET?.trim() ?? '';
      return {
        authorized: authMod.isAuthorizedAdminRequest(request),
        authEnabled: Boolean(secret),
        secretMissingInProd: process.env.NODE_ENV === 'production' && !secret,
        makeSessionCookie: authMod.createAdminSessionCookie,
        clearSessionCookie: authMod.clearAdminSessionCookie,
      };
    }
  } catch {
    // Fallback to built-in check below
  }

  const secret = process.env.ADMIN_SECRET?.trim() ?? '';
  const isProd = process.env.NODE_ENV === 'production';

  if (!secret) {
    return {
      authorized: !isProd,
      authEnabled: false,
      secretMissingInProd: isProd,
    };
  }

  const authHeader = request.headers.get('authorization');
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (safeEqual(token, secret)) {
      return { authorized: true, authEnabled: true, secretMissingInProd: false };
    }
  }

  const cookies = parseCookieHeader(request.headers.get('cookie'));
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken && safeEqual(cookieToken, signSessionToken(secret))) {
    return { authorized: true, authEnabled: true, secretMissingInProd: false };
  }

  return { authorized: false, authEnabled: true, secretMissingInProd: false };
}

function buildCookieHeader(value: string, maxAgeSeconds: number): string {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure}`;
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const format = url.searchParams.get('format');
  if (habitatEnabled() && format !== 'json') return habitatRedirect(request, '/admin');
  const daypartOverride = url.searchParams.get('daypart');
  const forceRefresh = url.searchParams.get('refresh') === '1';
  const forceChronicleRefresh = url.searchParams.get('refreshChronicle') === '1';

  const auth = await checkAdminAuth(request);
  if (!auth.authorized) {
    if (format === 'json') {
      return Response.json(
        { error: 'Unauthorized' },
        {
          status: 401,
          headers: { 'Cache-Control': 'private, no-store' },
        },
      );
    }
    return new Response(
      renderAdminLoginHtml({ secretMissingInProd: auth.secretMissingInProd }),
      {
        status: 401,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'private, no-store',
        },
      },
    );
  }

  const payload = await buildAdminDataPayload({
    requestOrigin: url.origin,
    forceRefresh,
    forceChronicleRefresh,
    daypartOverride,
  });

  if (format === 'json') {
    return Response.json(payload, {
      status: 200,
      headers: {
        'Cache-Control': 'private, no-store',
      },
    });
  }

  const dir = process.env.CORNWALL_LOCAL_DIR;
  const feeds = dir ? await listFollowedFeeds({ type: 'instagram' }) : [];
  const html = renderAdminHtml(payload, {
    activeDaypartOverride: daypartOverride,
    authEnabled: auth.authEnabled,
    instagram: dir ? {
      feeds,
      managed: isManagedEditor(request),
      report: await instagramReport(dir, feeds).catch(() => undefined),
    } : undefined,
  });

  return new Response(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'private, no-store',
    },
  });
}

export async function POST(request: Request): Promise<Response> {
  const url = new URL(request.url);
  let daypartOverride = url.searchParams.get('daypart');
  let forceChronicleRefresh = url.searchParams.get('refreshChronicle') === '1';
  let action = '';
  let submittedSecret = '';

  const contentType = request.headers.get('content-type') ?? '';
  if (contentType.includes('application/x-www-form-urlencoded')) {
    const text = await request.text().catch(() => '');
    const params = new URLSearchParams(text);
    action = params.get('action') ?? '';
    submittedSecret = params.get('secret') ?? '';
    if (params.get('daypart')) {
      daypartOverride = params.get('daypart');
    }
    if (params.get('refreshChronicle') === '1') {
      forceChronicleRefresh = true;
    }
  } else if (contentType.includes('application/json')) {
    const body = (await request.json().catch(() => ({}))) as {
      action?: string;
      secret?: string;
    };
    action = body.action ?? '';
    submittedSecret = body.secret ?? '';
  }

  const auth = await checkAdminAuth(request);

  if (action === 'logout') {
    const clearCookie = auth.clearSessionCookie
      ? auth.clearSessionCookie()
      : buildCookieHeader('', 0);
    return new Response(null, {
      status: 303,
      headers: {
        Location: '/admin',
        'Set-Cookie': clearCookie,
        'Cache-Control': 'private, no-store',
      },
    });
  }

  if (action === 'login') {
    const secret = process.env.ADMIN_SECRET?.trim() ?? '';
    if (!secret || !safeEqual(submittedSecret.trim(), secret)) {
      return new Response(
        renderAdminLoginHtml({
          error: 'Invalid ADMIN_SECRET.',
          secretMissingInProd: !secret && process.env.NODE_ENV === 'production',
        }),
        {
          status: 401,
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'private, no-store',
          },
        },
      );
    }

    const setCookie = auth.makeSessionCookie
      ? auth.makeSessionCookie()
      : buildCookieHeader(signSessionToken(secret), 60 * 60 * 24 * 7);

    return new Response(null, {
      status: 303,
      headers: {
        Location: '/admin',
        'Set-Cookie': setCookie,
        'Cache-Control': 'private, no-store',
      },
    });
  }

  if (!auth.authorized) {
    return Response.json(
      { error: 'Unauthorized' },
      {
        status: 401,
        headers: { 'Cache-Control': 'private, no-store' },
      },
    );
  }

  await buildAdminDataPayload({
    requestOrigin: url.origin,
    forceRefresh: true,
    forceChronicleRefresh,
    daypartOverride,
  });

  const redirectUrl = new URL('/admin', url.origin);
  if (daypartOverride) {
    redirectUrl.searchParams.set('daypart', daypartOverride);
  }

  return new Response(null, {
    status: 303,
    headers: {
      Location: redirectUrl.pathname + redirectUrl.search,
      'Cache-Control': 'private, no-store',
    },
  });
}
