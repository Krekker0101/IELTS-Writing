import http from 'node:http';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../../server.ts';
import { apiNotFoundHandler } from '../../server/security.ts';

let server: http.Server;
let baseUrl = '';

async function reqJson(path: string, init?: RequestInit) {
  const res = await fetch(`${baseUrl}${path}`, init);
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: res.status, headers: res.headers, json };
}

describe('E2E HTTP Server Smoke Flow', () => {
  beforeAll(async () => {
    await new Promise<void>((resolve) => {
      server = http.createServer(app);
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it('serves /api/public/overview with security headers and x-request-id', async () => {
    const res = await reqJson('/api/public/overview');
    expect(res.status).toBe(200);
    expect(res.headers.get('x-request-id')).toBeTruthy();
    expect(res.headers.get('x-powered-by')).toBeNull();
    const body = res.json as Record<string, unknown>;
    expect(body.toeflWordsCount).toBe(1800);
    expect(Array.isArray(body.modules)).toBe(true);
  });

  it('serves /api/healthz verifying database connectivity without exposing credentials', async () => {
    const res = await reqJson('/api/healthz');
    expect([200, 503]).toContain(res.status);
    const body = res.json as {
      status: string;
      checks: { database: { ok: boolean; latencyMs: number }; geminiConfigured: boolean };
    };
    expect(['ok', 'degraded']).toContain(body.status);
    expect(typeof body.checks.database.ok).toBe('boolean');
    expect(typeof body.checks.geminiConfigured).toBe('boolean');
    expect(JSON.stringify(body)).not.toContain('SQL_PASSWORD');
  });

  it('blocks unauthenticated access to protected user and admin endpoints with 401', async () => {
    const userRes = await reqJson('/api/bootstrap');
    expect(userRes.status).toBe(401);

    const adminHealth = await reqJson('/api/admin/system-health');
    expect(adminHealth.status).toBe(401);
  });

  it('returns structured JSON (never HTML fallback) for unknown /api/* endpoints', async () => {
    // Unauthenticated unknown /api/* hits requireAuth before route lookup -> structured JSON 401
    const unauthRes = await reqJson('/api/nonexistent-endpoint-stage10-check');
    expect(unauthRes.status).toBe(401);
    expect(unauthRes.headers.get('content-type')).toContain('application/json');
    expect((unauthRes.json as Record<string, unknown>)?.error).toBeTruthy();

    // Once past auth, apiNotFoundHandler returns structured JSON 404 instead of SPA HTML
    const subApp = express();
    subApp.use('/api', apiNotFoundHandler);
    await new Promise<void>((resolve, reject) => {
      const tmp = http.createServer(subApp);
      tmp.listen(0, '127.0.0.1', async () => {
        try {
          const addr = tmp.address();
          const port = addr && typeof addr === 'object' ? addr.port : 0;
          const r = await fetch(`http://127.0.0.1:${port}/api/nonexistent-endpoint-stage10-check`);
          const body = (await r.json()) as Record<string, unknown>;
          expect(r.status).toBe(404);
          expect(r.headers.get('content-type')).toContain('application/json');
          expect(body.error).toBeTruthy();
          tmp.close((err) => (err ? reject(err) : resolve()));
        } catch (err) {
          tmp.close(() => reject(err));
        }
      });
    });
  });
});
