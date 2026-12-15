// CORS for a separately hosted web app: only origins listed in NC_ALLOWED_ORIGINS are allowed, with credentials.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

process.env.NC_DATA_DIR = mkdtempSync(join(tmpdir(), 'nc-cors-test-'));
process.env.NC_ALLOWED_ORIGINS = 'https://app.example.com';
process.env.NC_SCHEDULER = '0';

let app: typeof import('../src/app.ts').app;

beforeAll(async () => {
  ({ app } = await import('../src/app.ts'));
});

describe('cross-origin frontend support', () => {
  it('answers preflight requests from an allowed origin with credentials', async () => {
    const res = await app.request('https://api.example.com/api/rpc/listMyWorkspaces', {
      method: 'OPTIONS',
      headers: {
        origin: 'https://app.example.com',
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'content-type, x-lit-client-id',
      },
    });
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBe('https://app.example.com');
    expect(res.headers.get('access-control-allow-credentials')).toBe('true');
    expect(res.headers.get('access-control-allow-headers')).toContain('x-lit-client-id');
  });

  it('allows state-changing requests from an allowed origin even when Sec-Fetch-Site is same-site/cross-site', async () => {
    const res = await app.request('https://api.example.com/api/rpc/listMyWorkspaces', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'https://app.example.com',
        host: 'api.example.com',
        'sec-fetch-site': 'same-site',
      },
      body: '{}',
    });
    expect(res.status).toBe(401); // reaches the handler (not blocked by CSRF/origin checks)
    expect(res.headers.get('access-control-allow-origin')).toBe('https://app.example.com');
    expect(res.headers.get('access-control-allow-credentials')).toBe('true');
  });

  it('keeps rejecting origins that are not listed', async () => {
    const preflight = await app.request('/api/rpc/listMyWorkspaces', {
      method: 'OPTIONS',
      headers: { origin: 'https://evil.example', 'access-control-request-method': 'POST' },
    });
    expect(preflight.status).toBe(404);
    expect(preflight.headers.get('access-control-allow-origin')).toBeNull();

    const post = await app.request('https://api.example.com/api/rpc/listMyWorkspaces', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://evil.example', host: 'api.example.com', 'sec-fetch-site': 'cross-site' },
      body: '{}',
    });
    expect(post.status).toBe(403);
  });
});
