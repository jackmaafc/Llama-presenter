import http from 'http';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { hashPin } from '../electron/services/pinAuth';
import { RemoteServer } from '../electron/services/remoteServer';
import type { RemoteCommand } from '../src/shared/remote';

function httpRequest(
  url: string,
  options: { method?: string; headers?: Record<string, string>; body?: string } = {},
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }> {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = http.request(
      {
        hostname: u.hostname,
        port: u.port,
        path: u.pathname + u.search,
        method: options.method || 'GET',
        headers: options.headers,
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => resolve({ status: res.statusCode || 0, headers: res.headers, body: data }));
      },
    );
    req.on('error', reject);
    if (options.body) req.write(options.body);
    req.end();
  });
}

describe('Phone Remote Server (Phase 7)', () => {
  let server: RemoteServer | null = null;

  afterEach(async () => {
    if (server) {
      await server.stop();
      server = null;
    }
  });

  it('enforces separate PIN auth, HttpOnly SameSite=Strict cookie, rate limiting, Origin check, and live control commands', async () => {
    const received: RemoteCommand[] = [];
    const pinHash = hashPin('2468');
    server = new RemoteServer({
      webRootDir: path.join(process.cwd(), 'electron', 'web'),
      getPinHash: () => pinHash,
      onCommand: (cmd) => received.push(cmd),
      rateLimiterOptions: { maxAttempts: 3, windowMs: 60_000 },
    });

    const status = await server.start({ host: '127.0.0.1', port: 0 });
    expect(status.running).toBe(true);
    const base = `http://127.0.0.1:${status.port}`;

    // Serves remote HTML with security headers
    const htmlRes = await httpRequest(`${base}/`);
    expect(htmlRes.status).toBe(200);
    expect(htmlRes.body).toContain('ChurchDesk Remote');
    expect(htmlRes.headers['x-frame-options']).toBe('DENY');

    // Blocks unauthenticated command
    const unauth = await httpRequest(`${base}/api/remote/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'next-slide' }),
    });
    expect(unauth.status).toBe(401);

    // Blocks cross-origin login attempt
    const csrf = await httpRequest(`${base}/api/remote/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
      body: JSON.stringify({ pin: '2468' }),
    });
    expect(csrf.status).toBe(403);

    // Valid login sets HttpOnly SameSite=Strict cd_remote_session cookie
    const login = await httpRequest(`${base}/api/remote/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '2468' }),
    });
    expect(login.status).toBe(200);
    const setCookie = String(login.headers['set-cookie']?.[0] || '');
    expect(setCookie).toContain('cd_remote_session=');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Strict');
    const cookieHeader = setCookie.split(';')[0];

    // Executes allowed remote command
    const cmdRes = await httpRequest(`${base}/api/remote/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieHeader },
      body: JSON.stringify({ type: 'next-slide' }),
    });
    expect(cmdRes.status).toBe(200);
    expect(received).toEqual([{ type: 'next-slide' }]);

    // Rejects invalid command payload
    const badCmd = await httpRequest(`${base}/api/remote/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieHeader },
      body: JSON.stringify({ type: 'delete-database' }),
    });
    expect(badCmd.status).toBe(400);

    // Blocks cross-origin authenticated command
    const badOriginCmd = await httpRequest(`${base}/api/remote/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieHeader, Origin: 'https://evil.example' },
      body: JSON.stringify({ type: 'clear-everything' }),
    });
    expect(badOriginCmd.status).toBe(403);

    // Logout clears session
    await httpRequest(`${base}/api/remote/logout`, {
      method: 'POST',
      headers: { Cookie: cookieHeader },
    });
    const afterLogout = await httpRequest(`${base}/api/remote/state`, {
      headers: { Cookie: cookieHeader },
    });
    expect(afterLogout.status).toBe(401);

    // Rate-limits repeated wrong PIN attempts
    for (let i = 0; i < 2; i += 1) {
      const r = await httpRequest(`${base}/api/remote/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: '0000' }),
      });
      expect(r.status).toBe(401);
    }
    const locked = await httpRequest(`${base}/api/remote/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '0000' }),
    });
    expect(locked.status).toBe(429);
  });
});
