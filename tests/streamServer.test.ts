import fs from 'fs';
import http from 'http';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { StreamServer } from '../electron/services/streamServer';
import { createDefaultSettings } from '../src/shared/defaults';
import { buildStreamLivePayload, type StreamLivePayload } from '../src/shared/lowerThirds';
import { createDefaultStageStudioState } from '../src/shared/looksActions';
import { toActiveMessage, toActiveProp } from '../src/shared/messagesProps';
import type { LiveState } from '../src/shared/types';

function rawRequest(
  port: number,
  method: string,
  reqPath: string,
  options?: { headers?: Record<string, string>; body?: string },
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        method,
        path: reqPath,
        headers: options?.headers,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          resolve({
            status: res.statusCode || 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
      },
    );
    req.on('error', reject);
    if (options?.body) req.write(options.body);
    req.end();
  });
}

function makePayload(overrides?: Partial<StreamLivePayload>): StreamLivePayload {
  const settings = createDefaultSettings('/tmp/churchdesk-stream-test');
  const base = buildStreamLivePayload({
    liveState: {
      songId: 'amazing-grace',
      songTitle: 'Amazing Grace',
      playlistId: null,
      playlistItemId: null,
      activeSlideIndex: 0,
      totalSlides: 2,
      cleared: false,
      slide: {
        slideKey: '0:v1',
        index: 0,
        sectionId: 'v1',
        type: 'verse',
        label: 'Verse 1',
        lyricsByLang: {
          en: '[G]Amazing grace how sweet the sound',
        },
      },
      updatedAt: 1_700_000_000_000,
    },
    settings,
    nowMs: 1_700_000_000_000,
  });
  return { ...base, ...overrides };
}

describe('StreamServer OBS Browser Source & Security (Phase 6)', () => {
  let server: StreamServer | null = null;
  const webRootDir = path.resolve(__dirname, '..', 'electron', 'web');
  const fontsAssetsDir = path.resolve(__dirname, '..', 'dist', 'assets');

  afterEach(async () => {
    if (server) {
      await server.stop();
      server = null;
    }
  });

  function startTestServer(options?: {
    token?: string;
    localReadOnlyNoToken?: boolean;
    fontsDir?: string;
  }) {
    let token = options?.token ?? 'stream-secret-token-0123456789abcdef';
    let localNoToken = options?.localReadOnlyNoToken ?? false;
    server = new StreamServer({
      webRootDir,
      fontsAssetsDir: options?.fontsDir ?? fontsAssetsDir,
      getStreamToken: () => token,
      getLocalReadOnlyNoToken: () => localNoToken,
    });
    return {
      server,
      getToken: () => token,
      setBackingToken: (next: string) => {
        token = next;
      },
      setBackingLocalNoToken: (next: boolean) => {
        localNoToken = next;
      },
    };
  }

  it('requires valid token via ?token= or Authorization: Bearer when localReadOnlyNoToken is false', async () => {
    const { server: srv, getToken } = startTestServer();
    const status = await srv.start({ host: '127.0.0.1', port: 0 });
    expect(status.running).toBe(true);
    expect(status.hasToken).toBe(true);
    expect(status.localReadOnlyNoToken).toBe(false);
    expect(status.urlLower3rd).toBe(`http://127.0.0.1:${status.port}/lower3rd?token=${getToken()}`);
    expect(status.urlStream).toBe(`http://127.0.0.1:${status.port}/stream?token=${getToken()}`);
    expect(status.urlNoTokenLower3rd).toBeNull();

    // Unauthenticated -> 401
    for (const route of ['/lower3rd', '/stream', '/api/stream/state', '/api/stream/events']) {
      const noToken = await rawRequest(status.port, 'GET', route);
      expect(noToken.status).toBe(401);

      const wrongToken = await rawRequest(status.port, 'GET', `${route}?token=wrong-token`);
      expect(wrongToken.status).toBe(401);
    }

    // Authenticated via ?token= -> 200
    const tokenQ = encodeURIComponent(getToken());
    expect((await rawRequest(status.port, 'GET', `/lower3rd?token=${tokenQ}`)).status).toBe(200);
    expect((await rawRequest(status.port, 'GET', `/stream?token=${tokenQ}`)).status).toBe(200);
    expect((await rawRequest(status.port, 'GET', `/api/stream/state?token=${tokenQ}`)).status).toBe(200);

    // Authenticated via Authorization: Bearer -> 200
    const bearerHeaders = { Authorization: `Bearer ${getToken()}` };
    expect(
      (await rawRequest(status.port, 'GET', '/lower3rd', { headers: bearerHeaders })).status,
    ).toBe(200);
    expect(
      (await rawRequest(status.port, 'GET', '/stream', { headers: bearerHeaders })).status,
    ).toBe(200);
    expect(
      (await rawRequest(status.port, 'GET', '/api/stream/state', { headers: bearerHeaders })).status,
    ).toBe(200);

    // SSE authenticated via ?token= and Bearer -> 200
    await new Promise<void>((resolve, reject) => {
      const req = http.get(
        {
          hostname: '127.0.0.1',
          port: status.port,
          path: `/api/stream/events?token=${tokenQ}`,
        },
        (res) => {
          expect(res.statusCode).toBe(200);
          expect(String(res.headers['content-type'])).toContain('text/event-stream');
          req.destroy();
          resolve();
        },
      );
      req.on('error', reject);
    });
  });

  it('enforces security headers, read-only /api/* 403, and traversal 400', async () => {
    const { server: srv, getToken } = startTestServer();
    const status = await srv.start({ host: '127.0.0.1', port: 0 });
    const tokenQ = encodeURIComponent(getToken());

    const htmlRes = await rawRequest(status.port, 'GET', `/lower3rd?token=${tokenQ}`);
    expect(htmlRes.status).toBe(200);
    expect(htmlRes.headers['x-content-type-options']).toBe('nosniff');
    expect(htmlRes.headers['referrer-policy']).toBe('no-referrer');
    const csp = String(htmlRes.headers['content-security-policy'] || '');
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("style-src 'self'");

    // Read-only API blocks mutations with 403
    expect(
      (await rawRequest(status.port, 'POST', '/api/stream/state', { body: '{}' })).status,
    ).toBe(403);
    expect(
      (await rawRequest(status.port, 'PUT', '/api/stream/state', { body: '{}' })).status,
    ).toBe(403);
    expect((await rawRequest(status.port, 'DELETE', '/api/stream/events')).status).toBe(403);

    // Non-GET/HEAD static route returns 405
    expect((await rawRequest(status.port, 'DELETE', '/lower3rd.css')).status).toBe(405);

    // Traversal attempts -> 400
    expect((await rawRequest(status.port, 'GET', '/../../package.json')).status).toBe(400);
    expect((await rawRequest(status.port, 'GET', '/%2e%2e/package.json')).status).toBe(400);
    expect((await rawRequest(status.port, 'GET', '/fonts/%2e%2e/package.json')).status).toBe(400);
    expect((await rawRequest(status.port, 'GET', '/fonts/foo%5cbar.woff2')).status).toBe(400);
    expect((await rawRequest(status.port, 'GET', '/api/stream%2fstate')).status).toBe(400);
  });

  it('serves transparent lower3rd.css and CSP-safe lower3rd.js free of unsafe DOM/eval patterns', async () => {
    const { server: srv } = startTestServer();
    const status = await srv.start({ host: '127.0.0.1', port: 0 });

    const cssRes = await rawRequest(status.port, 'GET', '/lower3rd.css');
    expect(cssRes.status).toBe(200);
    expect(cssRes.headers['x-content-type-options']).toBe('nosniff');
    expect(cssRes.body).toContain('rgba(0, 0, 0, 0)');

    const jsRes = await rawRequest(status.port, 'GET', '/lower3rd.js');
    expect(jsRes.status).toBe(200);
    expect(jsRes.headers['x-content-type-options']).toBe('nosniff');
    expect(jsRes.body).not.toContain('innerHTML');
    expect(jsRes.body).not.toContain('outerHTML');
    expect(jsRes.body).not.toContain('document.write');
    expect(jsRes.body).not.toMatch(/\beval\s*\(/);
    expect(jsRes.body).not.toContain("setAttribute('style'");
    expect(jsRes.body).not.toContain('setAttribute("style"');

    // Also verify fonts.css works cleanly when fontsAssetsDir is empty or populated
    const fontsCss = await rawRequest(status.port, 'GET', '/fonts.css');
    expect(fontsCss.status).toBe(200);
    if (fs.existsSync(fontsAssetsDir)) {
      const match = /url\("(\/fonts\/[^"]+\.woff2)"\)/.exec(fontsCss.body);
      if (match) {
        const woffRes = await rawRequest(status.port, 'GET', match[1]);
        expect(woffRes.status).toBe(200);
        expect(woffRes.headers['content-type']).toBe('font/woff2');
      }
    }
  });

  it('streams initial and real-time SSE state updates, tracks connectedClients, and revokes active SSE on setToken()', async () => {
    const { server: srv, getToken } = startTestServer();
    const initial = makePayload({ cleared: true, slide: null });
    srv.broadcastPayload(initial);
    const status = await srv.start({ host: '127.0.0.1', port: 0 });
    const oldToken = getToken();
    const oldTokenQ = encodeURIComponent(oldToken);

    const chunks: string[] = [];
    let closedByServer = false;

    await new Promise<void>((resolve, reject) => {
      const req = http.get(
        {
          hostname: '127.0.0.1',
          port: status.port,
          path: `/api/stream/events?token=${oldTokenQ}`,
        },
        (res) => {
          expect(res.statusCode).toBe(200);

          res.on('data', (chunk: Buffer) => {
            const text = chunk.toString('utf8');
            chunks.push(text);
            const joined = chunks.join('');

            if (chunks.length === 1) {
              expect(srv.getStatus().connectedClients).toBe(1);
              expect(joined).toContain('event: state');
              expect(joined).toContain('"cleared":true');

              // Broadcast real-time update
              srv.broadcastPayload(
                makePayload({
                  cleared: false,
                  slide: {
                    slideKey: '1:c1',
                    label: 'Chorus',
                    lyricsByLang: { en: 'How sweet the sound' },
                    isScripture: false,
                  },
                }),
              );
            } else if (joined.includes('"How sweet the sound"')) {
              // Revoke token -> server must immediately close active SSE stream
              srv.setToken('brand-new-rotated-token-9876543210');
            }
          });

          res.on('end', () => {
            closedByServer = true;
            resolve();
          });
        },
      );
      req.on('error', reject);
      setTimeout(() => {
        req.destroy();
        resolve();
      }, 1500);
    });

    expect(closedByServer).toBe(true);
    expect(chunks.join('')).toContain('"How sweet the sound"');

    await new Promise((r) => setTimeout(r, 40));
    expect(srv.getStatus().connectedClients).toBe(0);

    // Old token must now be rejected with 401; new token must succeed
    expect(
      (await rawRequest(status.port, 'GET', `/api/stream/state?token=${oldTokenQ}`)).status,
    ).toBe(401);
    expect(
      (
        await rawRequest(
          status.port,
          'GET',
          '/api/stream/state?token=brand-new-rotated-token-9876543210',
        )
      ).status,
    ).toBe(200);
  });

  it('supports localReadOnlyNoToken on loopback with 127.0.0.1 URL and closes only tokenless SSE streams when disabled', async () => {
    const { server: srv, getToken } = startTestServer({ localReadOnlyNoToken: true });
    // Even if bound to 0.0.0.0 or 127.0.0.1, urlNoTokenLower3rd must always use 127.0.0.1
    const status = await srv.start({ host: '127.0.0.1', port: 0 });
    expect(status.localReadOnlyNoToken).toBe(true);
    expect(status.urlNoTokenLower3rd).toBe(`http://127.0.0.1:${status.port}/lower3rd`);

    // Loopback requests without token succeed
    expect((await rawRequest(status.port, 'GET', '/lower3rd')).status).toBe(200);
    expect((await rawRequest(status.port, 'GET', '/api/stream/state')).status).toBe(200);

    // Open BOTH a tokenless SSE connection and a token-authenticated SSE connection
    let tokenlessEnded = false;
    let tokenedEnded = false;
    let tokenedData = '';

    const tokenlessReq = await new Promise<http.ClientRequest>((resolve, reject) => {
      const req = http.get(
        { hostname: '127.0.0.1', port: status.port, path: '/api/stream/events' },
        (res) => {
          expect(res.statusCode).toBe(200);
          res.once('data', () => resolve(req));
          res.on('end', () => {
            tokenlessEnded = true;
          });
        },
      );
      req.on('error', reject);
    });

    const tokenedReq = await new Promise<http.ClientRequest>((resolve, reject) => {
      const req = http.get(
        {
          hostname: '127.0.0.1',
          port: status.port,
          path: `/api/stream/events?token=${encodeURIComponent(getToken())}`,
        },
        (res) => {
          expect(res.statusCode).toBe(200);
          res.on('data', (chunk: Buffer) => {
            tokenedData += chunk.toString('utf8');
          });
          res.once('data', () => resolve(req));
          res.on('end', () => {
            tokenedEnded = true;
          });
        },
      );
      req.on('error', reject);
    });

    expect(srv.getStatus().connectedClients).toBe(2);

    // Disable localReadOnlyNoToken -> tokenless stream closes immediately, tokened stays open
    const afterToggle = srv.setLocalReadOnlyNoToken(false);
    expect(afterToggle.localReadOnlyNoToken).toBe(false);
    expect(afterToggle.urlNoTokenLower3rd).toBeNull();

    await new Promise((r) => setTimeout(r, 50));
    expect(tokenlessEnded).toBe(true);
    expect(tokenedEnded).toBe(false);
    expect(srv.getStatus().connectedClients).toBe(1);

    // Tokened client still receives new broadcastPayload events
    srv.broadcastPayload(
      makePayload({
        cleared: false,
        slide: {
          slideKey: '2:v2',
          label: 'Verse 2',
          lyricsByLang: { en: 'Still connected via token' },
          isScripture: false,
        },
      }),
    );
    await new Promise((r) => setTimeout(r, 40));
    expect(tokenedData).toContain('Still connected via token');

    // Tokenless requests now return 401
    expect((await rawRequest(status.port, 'GET', '/lower3rd')).status).toBe(401);
    expect((await rawRequest(status.port, 'GET', '/api/stream/state')).status).toBe(401);

    tokenlessReq.destroy();
    tokenedReq.destroy();
    await new Promise((r) => setTimeout(r, 40));
    expect(srv.getStatus().connectedClients).toBe(0);
  });

  it('never exposes ipadPinHash, streamToken, desktop controls, or private Stage-only messages/variables in /api/stream/state', async () => {
    const { server: srv, getToken } = startTestServer();
    const status = await srv.start({ host: '127.0.0.1', port: 0 });

    const studio = createDefaultStageStudioState();
    const nowMs = 1_700_000_000_000;

    const settings = {
      ...createDefaultSettings('/tmp/churchdesk-stream-test'),
      ipadPinHash: 'scrypt:secret-pin-hash-value',
      streamServer: {
        port: 41710,
        host: '127.0.0.1',
        streamToken: getToken(),
        localReadOnlyNoToken: false,
      },
    };

    const stageOnlyMsg = toActiveMessage(
      {
        id: 'msg-stage-private',
        name: 'Private Stage Cue',
        text: 'STAGE SECRET: Wrap up in 2 mins',
        position: 'top',
        textColor: '#FDF7E8',
        bgColor: '#191818',
        bgOpacity: 0.9,
        fontScale: 1,
        targetCategories: ['STAGE'],
        dismissSec: 0,
      },
      nowMs,
    );

    const streamMsg = toActiveMessage(
      {
        id: 'msg-stream-public',
        name: 'Stream Welcome',
        text: 'Welcome to {{PublicChurch}}',
        position: 'top',
        textColor: '#FDF7E8',
        bgColor: '#191818',
        bgOpacity: 0.9,
        fontScale: 1,
        targetCategories: ['STREAM'],
        dismissSec: 0,
      },
      nowMs,
    );

    const stageOnlyProp = toActiveProp(
      {
        id: 'prop-aud-only',
        name: 'Aud Only Prop',
        text: 'AUDIENCE SECRET PROP',
        position: 'bottom-bar',
        textColor: '#FDF7E8',
        bgColor: '#191818',
        bgOpacity: 0.8,
        fontScale: 1,
        targetCategories: ['AUDIENCE'],
        autoClearSec: 0,
      },
      nowMs,
    );

    const liveState: LiveState = {
      songId: 'amazing-grace',
      songTitle: 'Amazing Grace',
      playlistId: null,
      playlistItemId: null,
      activeSlideIndex: 0,
      totalSlides: 1,
      cleared: false,
      slide: {
        slideKey: '0:v1',
        index: 0,
        sectionId: 'v1',
        type: 'verse',
        label: 'Verse 1',
        lyricsByLang: { en: 'Amazing grace' },
      },
      studio: {
        activeLook: studio.looks[0],
        activeMessages: [stageOnlyMsg, streamMsg],
        activeProps: [stageOnlyProp],
        stageConfig: {
          mode: 'normal',
          quickMessage: {
            text: 'PRIVATE QUICK CUE FOR PASTOR',
            color: 'red',
            bold: true,
            uppercase: true,
            fullScreen: true,
            visible: true,
          },
          showChordsOnStage: true,
          flashNonce: 3,
        },
        stageTimers: studio.stageTimers,
        generalTimers: studio.generalTimers,
        customVariables: {
          PublicChurch: 'Grace Chapel',
          PrivateWifiPassword: 'SuperSecretWifiPassword123',
        },
        activeTestPatterns: { 'main-aud': 'color-bars' },
      },
      updatedAt: nowMs,
    };

    const payload = buildStreamLivePayload({ liveState, settings, nowMs });
    srv.broadcastPayload(payload);

    const res = await rawRequest(
      status.port,
      'GET',
      `/api/stream/state?token=${encodeURIComponent(getToken())}`,
    );
    expect(res.status).toBe(200);

    const bodyStr = res.body;
    expect(bodyStr).not.toContain('scrypt:secret-pin-hash-value');
    expect(bodyStr).not.toContain(getToken());
    expect(bodyStr).not.toContain('STAGE SECRET');
    expect(bodyStr).not.toContain('AUDIENCE SECRET PROP');
    expect(bodyStr).not.toContain('PRIVATE QUICK CUE FOR PASTOR');
    expect(bodyStr).not.toContain('SuperSecretWifiPassword123');
    expect(bodyStr).not.toContain('PrivateWifiPassword');

    const parsed = JSON.parse(bodyStr) as StreamLivePayload & Record<string, unknown>;
    expect(parsed.messages).toHaveLength(1);
    expect(parsed.messages[0].text).toBe('Welcome to Grace Chapel');
    expect(parsed.props).toEqual([]);
    expect(parsed.ipadPinHash).toBeUndefined();
    expect(parsed.streamToken).toBeUndefined();
    expect(parsed.streamServer).toBeUndefined();
    expect(parsed.stageConfig).toBeUndefined();
    expect(parsed.customVariables).toBeUndefined();
    expect(parsed.outputs).toBeUndefined();
  });
});
