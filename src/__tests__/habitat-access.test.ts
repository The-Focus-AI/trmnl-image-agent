import { afterEach, expect, it, vi } from 'vitest';
import { GET } from '../../api/shell.js';
import { isAdminAuthorized } from '../auth.js';
import { markManagedEditor } from '../managed-access.js';

const request = () => new Request('https://market.example/shell?next=https://external.example/', {
  headers: { 'x-gaia-agent-access': 'admin', 'x-gaia-surface': 'shell' },
});

afterEach(() => vi.unstubAllEnvs());

it('rejects forged Gaia roles on the public standalone handler', () => {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('ADMIN_SECRET', '');
  const editor = request();
  expect(isAdminAuthorized(editor)).toBe(false);
  markManagedEditor(editor);
  expect(isAdminAuthorized(editor)).toBe(true);
  expect(isAdminAuthorized(request())).toBe(false);
});

it('redirects only to the configured shell, without forwarding a request query', () => {
  vi.stubEnv('CORNWALL_HABITAT_ORIGIN', 'https://newsroom.example');
  const response = GET(request());
  expect(response.status).toBe(307);
  expect(response.headers.get('location')).toBe('https://newsroom.example/shell/');
  expect(response.headers.get('cache-control')).toContain('no-store');
});

it.each(['', 'http://localhost', 'https://name@newsroom.example', 'https://example.org/x', 'https://market.example'])(
  'refuses a missing or invalid destination %s', value => {
    vi.stubEnv('CORNWALL_HABITAT_ORIGIN', value);
    expect(GET(request()).status).toBe(503);
  },
);
