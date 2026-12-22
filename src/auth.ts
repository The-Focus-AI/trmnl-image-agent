import { createHmac, timingSafeEqual } from 'node:crypto';
import { isManagedEditor } from './managed-access.js';

export const ADMIN_SESSION_COOKIE = 'cornwall_admin_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function safeEqualUtf8(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function signSessionExpiry(expiresAtMs: number, adminSecret: string): string {
  return createHmac('sha256', adminSecret)
    .update(`cornwall-admin:${expiresAtMs}`)
    .digest('hex');
}

export function isAdminSecretConfigured(): boolean {
  return Boolean(process.env.ADMIN_SECRET?.trim());
}

export function verifyAdminSecret(candidate: string): boolean {
  const secret = process.env.ADMIN_SECRET?.trim();
  if (!secret || !candidate) return false;
  return safeEqualUtf8(candidate, secret);
}

export function createSessionToken(adminSecret: string, nowMs = Date.now()): string {
  const expiresAtMs = nowMs + SESSION_TTL_MS;
  const sig = signSessionExpiry(expiresAtMs, adminSecret);
  return `${expiresAtMs}.${sig}`;
}

export function verifySessionToken(
  token: string,
  adminSecret: string,
  nowMs = Date.now(),
): boolean {
  if (!token || !adminSecret) return false;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return false;
  const expStr = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!/^\d+$/.test(expStr) || !sig) return false;

  const expiresAtMs = Number(expStr);
  if (!Number.isFinite(expiresAtMs) || expiresAtMs <= nowMs) return false;

  const expectedSig = signSessionExpiry(expiresAtMs, adminSecret);
  return safeEqualUtf8(sig, expectedSig);
}

export function parseCookieHeader(cookieHeader: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;

  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const rawVal = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }
  return out;
}

export function buildAdminSessionCookie(token: string): string {
  const isProd = process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  const parts = [
    `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSec}`,
  ];
  if (isProd) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function buildClearedAdminSessionCookie(): string {
  const isProd = process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';
  const parts = [
    `${ADMIN_SESSION_COOKIE}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (isProd) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

function extractBearerToken(request: Request): string | null {
  const authHeader = request.headers.get('authorization');
  if (!authHeader) return null;
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  return match ? match[1].trim() : null;
}

/**
 * Checks whether a request is authorized for admin endpoints.
 * - Fails closed in production (`NODE_ENV === 'production'`) if `ADMIN_SECRET` is unset.
 * - Allows local dev bypass only when `NODE_ENV !== 'production'` and `ADMIN_SECRET` is unset.
 */
export function isAdminAuthorized(request: Request): boolean {
  if (isManagedEditor(request)) return true;
  const adminSecret = process.env.ADMIN_SECRET?.trim();
  if (!adminSecret) {
    return process.env.NODE_ENV !== 'production';
  }

  const bearer = extractBearerToken(request);
  if (bearer && safeEqualUtf8(bearer, adminSecret)) {
    return true;
  }

  const cookies = parseCookieHeader(request.headers.get('cookie'));
  const sessionToken = cookies[ADMIN_SESSION_COOKIE];
  if (sessionToken && verifySessionToken(sessionToken, adminSecret)) {
    return true;
  }

  return false;
}

/**
 * Checks whether a request is authorized via either `ADMIN_SECRET` (Bearer or session cookie)
 * or `CRON_SECRET` (`Authorization: Bearer`). Fails closed in production if neither is valid.
 */
export function isCronOrAdminAuthorized(request: Request): boolean {
  if (isManagedEditor(request)) return true;
  const adminSecret = process.env.ADMIN_SECRET?.trim();
  const cronSecret = process.env.CRON_SECRET?.trim();

  if (!adminSecret && !cronSecret) {
    return process.env.NODE_ENV !== 'production';
  }

  const bearer = extractBearerToken(request);
  if (cronSecret && bearer && safeEqualUtf8(bearer, cronSecret)) {
    return true;
  }

  return isAdminAuthorized(request);
}

export function unauthorizedJsonResponse(message = 'Unauthorized'): Response {
  return Response.json(
    { ok: false, error: message },
    {
      status: 401,
      headers: { 'Cache-Control': 'no-store' },
    },
  );
}

export async function handleAdminLogin(request: Request): Promise<Response> {
  const adminSecret = process.env.ADMIN_SECRET?.trim();
  if (!adminSecret) {
    if (process.env.NODE_ENV === 'production') {
      return Response.json(
        { ok: false, error: 'ADMIN_SECRET is not configured' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    return Response.json(
      { ok: true, mode: 'local-dev-bypass' },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  let candidate = '';
  try {
    const body = (await request.json()) as { secret?: unknown; password?: unknown };
    if (typeof body.secret === 'string') candidate = body.secret;
    else if (typeof body.password === 'string') candidate = body.password;
  } catch {
    // Invalid JSON
  }

  if (!verifyAdminSecret(candidate)) {
    return unauthorizedJsonResponse('Invalid admin secret');
  }

  const token = createSessionToken(adminSecret);
  return Response.json(
    { ok: true },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store',
        'Set-Cookie': buildAdminSessionCookie(token),
      },
    },
  );
}

export function handleAdminLogout(): Response {
  return Response.json(
    { ok: true },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store',
        'Set-Cookie': buildClearedAdminSessionCookie(),
      },
    },
  );
}
