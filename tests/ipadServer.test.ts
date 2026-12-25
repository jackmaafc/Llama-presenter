import http from 'http';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { parseChordPro } from '../src/shared/chordpro';
import { SEED_SONGS } from '../src/shared/seedSongs';
import type { Playlist, Song } from '../src/shared/types';
import { IpadServer } from '../electron/services/ipadServer';
import { hashPin } from '../electron/services/pinAuth';

function makeSongs(): Song[] {
  return SEED_SONGS.map((s) => parseChordPro(s.content, s.filename));
}

function makePlaylists(songs: Song[]): Playlist[] {
  return [
    {
      id: 'sunday-morning',
      name: 'Sunday Morning',
      items: songs.slice(0, 2).map((s, idx) => ({
        id: `item-${idx}`,
        songId: s.id,
        title: s.title,
      })),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  ];
}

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

describe('iPad Chord View HTTP/SSE Server', () => {
  let server: IpadServer | null = null;

  afterEach(async () => {
    if (server) {
      await server.stop();
      server = null;
    }
  });

  function startTestServer(pinHash: string | null) {
    const songs = makeSongs();
    const playlists = makePlaylists(songs);
    let currentPinHash = pinHash;
    server = new IpadServer({
      webRootDir: path.resolve(__dirname, '..', 'electron', 'web'),
      fontsAssetsDir: path.resolve(__dirname, '..', 'dist', 'assets'),
      getSongs: () => songs,
      getSong: (id) => {
        const found = songs.find((s) => s.id === id);
        if (!found) throw new Error('Not found');
        return found;
      },
      getPlaylists: () => playlists,
      getLanguages: () => [
        { code: 'en', label: 'English', nativeLabel: 'English', fontFamily: 'sans-serif' },
        { code: 'ta', label: 'Tamil', nativeLabel: 'தமிழ்', fontFamily: 'sans-serif' },
      ],
      getPinHash: () => currentPinHash,
    });
    return {
      server,
      setPinHash: (h: string | null) => {
        currentPinHash = h;
        server?.notifyPinChanged();
      },
    };
  }

  it('serves security headers, static PWA assets, manifest, and service worker', async () => {
    const { server: srv } = startTestServer(hashPin('123456'));
    const status = await srv.start({ host: '127.0.0.1', port: 0 });
    expect(status.running).toBe(true);
    expect(status.qrDataUrl).toMatch(/^data:image\/png;base64,/);

    const htmlRes = await rawRequest(status.port, 'GET', '/');
    expect(htmlRes.status).toBe(200);
    expect(htmlRes.headers['x-content-type-options']).toBe('nosniff');
    expect(htmlRes.headers['x-frame-options']).toBe('DENY');
    expect(htmlRes.headers['referrer-policy']).toBe('no-referrer');
    expect(String(htmlRes.headers['content-security-policy'])).toContain("script-src 'self'");
    expect(htmlRes.body).toContain('ChurchDesk');

    const manifestRes = await rawRequest(status.port, 'GET', '/manifest.webmanifest');
    expect(manifestRes.status).toBe(200);
    expect(manifestRes.body).toContain('"standalone"');

    const swRes = await rawRequest(status.port, 'GET', '/sw.js');
    expect(swRes.status).toBe(200);
    expect(swRes.body).toContain('churchdesk-ipad-shell');

    const jsRes = await rawRequest(status.port, 'GET', '/ipad.js');
    expect(jsRes.status).toBe(200);
    expect(jsRes.body).not.toContain('innerHTML');

    const fontsCss = await rawRequest(status.port, 'GET', '/fonts.css');
    expect(fontsCss.status).toBe(200);
    expect(fontsCss.body).toContain('Noto Sans Tamil');
    expect(fontsCss.body).toContain('Noto Sans Malayalam');
    expect(fontsCss.body).toContain('Noto Sans Devanagari');
    const fontMatch = /url\("(\/fonts\/[^"]+\.woff2)"\)/.exec(fontsCss.body);
    expect(fontMatch).not.toBeNull();
    const fontBin = await rawRequest(status.port, 'GET', fontMatch![1]);
    expect(fontBin.status).toBe(200);
    expect(fontBin.headers['content-type']).toBe('font/woff2');
  });

  it('blocks unauthenticated API access, issues httpOnly SameSite=Strict cookie on login, and enforces logout', async () => {
    const { server: srv, setPinHash } = startTestServer(hashPin('4321'));
    const status = await srv.start({ host: '127.0.0.1', port: 0 });

    const unauthSongs = await rawRequest(status.port, 'GET', '/api/songs');
    expect(unauthSongs.status).toBe(401);

    const unauthState = await rawRequest(status.port, 'GET', '/api/state');
    expect(unauthState.status).toBe(401);

    const authStatus = await rawRequest(status.port, 'GET', '/api/auth/status');
    expect(JSON.parse(authStatus.body)).toEqual({ pinRequired: true, authenticated: false });

    const loginRes = await rawRequest(status.port, 'POST', '/api/auth/login', {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '4321' }),
    });
    expect(loginRes.status).toBe(200);
    const setCookie = String(loginRes.headers['set-cookie']?.[0] || '');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Strict');
    expect(setCookie).toContain('Path=/');
    expect(setCookie).not.toContain('4321');
    const cookieHeader = setCookie.split(';')[0];

    const songsRes = await rawRequest(status.port, 'GET', '/api/songs', {
      headers: { Cookie: cookieHeader },
    });
    expect(songsRes.status).toBe(200);
    const parsed = JSON.parse(songsRes.body);
    expect(parsed.songs.length).toBeGreaterThanOrEqual(4);
    expect(parsed.songs[0].slides.length).toBeGreaterThan(0);

    // Changing PIN must revoke existing session immediately
    setPinHash(hashPin('9876'));
    const afterPinChange = await rawRequest(status.port, 'GET', '/api/songs', {
      headers: { Cookie: cookieHeader },
    });
    expect(afterPinChange.status).toBe(401);

    // Login with new PIN then logout
    const login2 = await rawRequest(status.port, 'POST', '/api/auth/login', {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '9876' }),
    });
    expect(login2.status).toBe(200);
    const cookie2 = String(login2.headers['set-cookie']?.[0] || '').split(';')[0];

    const logoutRes = await rawRequest(status.port, 'POST', '/api/auth/logout', {
      headers: { Cookie: cookie2 },
    });
    expect(logoutRes.status).toBe(200);

    const afterLogout = await rawRequest(status.port, 'GET', '/api/songs', {
      headers: { Cookie: cookie2 },
    });
    expect(afterLogout.status).toBe(401);
  });

  it('rate-limits 5 wrong PIN attempts with HTTP 429', async () => {
    const { server: srv } = startTestServer(hashPin('5555'));
    const status = await srv.start({ host: '127.0.0.1', port: 0 });

    for (let i = 0; i < 4; i += 1) {
      const r = await rawRequest(status.port, 'POST', '/api/auth/login', {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: '0000' }),
      });
      expect(r.status).toBe(401);
    }

    const fifth = await rawRequest(status.port, 'POST', '/api/auth/login', {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '0000' }),
    });
    expect(fifth.status).toBe(429);
    expect(fifth.headers['retry-after']).toBeDefined();

    // Even the correct PIN is locked during the cooldown window
    const lockedGood = await rawRequest(status.port, 'POST', '/api/auth/login', {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '5555' }),
    });
    expect(lockedGood.status).toBe(429);
  });

  it('enforces strict read-only isolation and blocks path traversal', async () => {
    const { server: srv } = startTestServer(null);
    const status = await srv.start({ host: '127.0.0.1', port: 0 });

    expect((await rawRequest(status.port, 'POST', '/api/songs', { body: '{}' })).status).toBe(403);
    expect((await rawRequest(status.port, 'PUT', '/api/songs/amazing-grace', { body: '{}' })).status).toBe(403);
    expect((await rawRequest(status.port, 'DELETE', '/api/songs/amazing-grace')).status).toBe(403);
    expect((await rawRequest(status.port, 'POST', '/api/state', { body: '{}' })).status).toBe(403);
    expect((await rawRequest(status.port, 'PATCH', '/api/playlists')).status).toBe(403);
    expect((await rawRequest(status.port, 'DELETE', '/ipad.js')).status).toBe(405);

    // Path traversal attempts rejected strictly
    expect((await rawRequest(status.port, 'GET', '/fonts/../../package.json')).status).toBe(400);
    expect((await rawRequest(status.port, 'GET', '/fonts/%2e%2e/package.json')).status).toBe(400);
    expect((await rawRequest(status.port, 'GET', '/fonts/not-allowlisted.woff2')).status).toBe(404);
    expect((await rawRequest(status.port, 'GET', '/api/songs/..%2f..%2fsettings.json')).status).toBe(400);
    expect((await rawRequest(status.port, 'GET', '/api/songs/nonexistent-song')).status).toBe(404);

    // Accurate HTTP 405 & Allow headers on /api/auth/* routes
    const postStatus = await rawRequest(status.port, 'POST', '/api/auth/status');
    expect(postStatus.status).toBe(405);
    expect(postStatus.headers.allow).toBe('GET, HEAD');
    const getLogin = await rawRequest(status.port, 'GET', '/api/auth/login');
    expect(getLogin.status).toBe(405);
    expect(getLogin.headers.allow).toBe('POST');
    const getLogout = await rawRequest(status.port, 'GET', '/api/auth/logout');
    expect(getLogout.status).toBe(405);
    expect(getLogout.headers.allow).toBe('POST');

    // Oversized login JSON payload returns HTTP 413 cleanly instead of resetting socket
    const oversized = await rawRequest(status.port, 'POST', '/api/auth/login', {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '1'.repeat(3000) }),
    });
    expect(oversized.status).toBe(413);
  });

  it('streams initial live state and live broadcasts over SSE and tracks client count', async () => {
    const { server: srv } = startTestServer(null);
    const status = await srv.start({ host: '127.0.0.1', port: 0 });

    const events: string[] = [];
    await new Promise<void>((resolve, reject) => {
      const req = http.get(
        { hostname: '127.0.0.1', port: status.port, path: '/api/stream' },
        (res) => {
          expect(res.statusCode).toBe(200);
          expect(String(res.headers['content-type'])).toContain('text/event-stream');

          res.on('data', (chunk: Buffer) => {
            events.push(chunk.toString('utf8'));
            if (events.join('').includes('"songTitle":"Amazing Grace"')) {
              req.destroy();
              resolve();
            } else if (events.length === 1) {
              expect(srv.getStatus().connectedClients).toBe(1);
              srv.broadcastLiveState({
                songId: 'amazing-grace',
                songTitle: 'Amazing Grace',
                playlistId: 'sunday-morning',
                playlistItemId: 'item-0',
                activeSlideIndex: 1,
                sectionId: 'v2',
                totalSlides: 4,
                cleared: false,
                updatedAt: Date.now(),
              });
            }
          });
        },
      );
      req.on('error', (err) => {
        if (events.join('').includes('"songTitle":"Amazing Grace"')) {
          resolve();
        } else {
          reject(err);
        }
      });
    });

    const combined = events.join('');
    expect(combined).toContain('event: state');
    expect(combined).toContain('"songTitle":"Amazing Grace"');
    expect(combined).toContain('"sectionId":"v2"');

    // Give socket close event a brief tick to decrement connectedClients
    await new Promise((r) => setTimeout(r, 40));
    expect(srv.getStatus().connectedClients).toBe(0);
  });

  it('closes active SSE streams immediately on logout and stops delivering live broadcasts', async () => {
    const { server: srv } = startTestServer(hashPin('2468'));
    const status = await srv.start({ host: '127.0.0.1', port: 0 });

    const loginRes = await rawRequest(status.port, 'POST', '/api/auth/login', {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '2468' }),
    });
    expect(loginRes.status).toBe(200);
    const cookieHeader = String(loginRes.headers['set-cookie']?.[0] || '').split(';')[0];

    let gotLeakedEvent = false;
    let streamClosedByServer = false;

    await new Promise<void>((resolve, reject) => {
      const req = http.get(
        {
          hostname: '127.0.0.1',
          port: status.port,
          path: '/api/stream',
          headers: { Cookie: cookieHeader },
        },
        (res) => {
          expect(res.statusCode).toBe(200);
          res.on('data', (chunk: Buffer) => {
            if (chunk.toString('utf8').includes('post-logout-secret')) {
              gotLeakedEvent = true;
            }
          });
          res.on('end', () => {
            streamClosedByServer = true;
            resolve();
          });

          setTimeout(async () => {
            try {
              const logoutRes = await rawRequest(status.port, 'POST', '/api/auth/logout', {
                headers: { Cookie: cookieHeader },
              });
              expect(logoutRes.status).toBe(200);
              srv.broadcastLiveState({
                songId: 'secret',
                songTitle: 'post-logout-secret',
                playlistId: null,
                playlistItemId: null,
                activeSlideIndex: 0,
                sectionId: 'v1',
                totalSlides: 1,
                cleared: false,
                updatedAt: Date.now(),
              });
            } catch (err) {
              req.destroy();
              reject(err);
            }
          }, 30);
        },
      );
      req.on('error', reject);
      setTimeout(() => {
        req.destroy();
        resolve();
      }, 600);
    });

    expect(streamClosedByServer).toBe(true);
    expect(gotLeakedEvent).toBe(false);
    await new Promise((r) => setTimeout(r, 40));
    expect(srv.getStatus().connectedClients).toBe(0);
  });

  it('broadcasts Scripture reference and lyricsByLang cleanly without leaking song chord payloads', async () => {
    const { server: srv } = startTestServer(null);
    const status = await srv.start({ host: '127.0.0.1', port: 0 });

    // Normal song slide must NOT emit lyricsByLang
    srv.broadcastLiveState({
      songId: 'amazing-grace',
      songTitle: 'Amazing Grace',
      playlistId: null,
      playlistItemId: null,
      activeSlideIndex: 0,
      totalSlides: 1,
      slide: {
        slideKey: '0:v1',
        index: 0,
        sectionId: 'v1',
        type: 'verse',
        label: 'Verse 1',
        lyricsByLang: { en: '[G]Amazing grace' },
      },
      cleared: false,
      updatedAt: Date.now(),
    });
    const songState = JSON.parse((await rawRequest(status.port, 'GET', '/api/state')).body);
    expect(songState.lyricsByLang).toBeUndefined();
    expect(songState.reference).toBeUndefined();

    // Live Scripture slide with scripture:* emits reference + lyricsByLang
    srv.broadcastLiveState({
      songId: 'scripture:blk-1',
      songTitle: 'John 3:16',
      playlistId: null,
      playlistItemId: null,
      activeSlideIndex: 0,
      totalSlides: 1,
      slide: {
        slideKey: 'blk-1:JHN.3.16',
        index: 0,
        sectionId: 'JHN.3.16',
        type: 'verse',
        label: 'John 3:16',
        reference: 'John 3:16 (KJV)',
        lyricsByLang: { en: 'For God so loved the world.' },
      },
      cleared: false,
      updatedAt: Date.now(),
    });
    const scrState = JSON.parse((await rawRequest(status.port, 'GET', '/api/state')).body);
    expect(scrState.reference).toBe('John 3:16 (KJV)');
    expect(scrState.lyricsByLang).toEqual({ en: 'For God so loved the world.' });

    // Live Scripture slide with songId: null also emits reference + lyricsByLang
    srv.broadcastLiveState({
      songId: null,
      songTitle: 'Psalm 23:1',
      playlistId: null,
      playlistItemId: null,
      activeSlideIndex: 0,
      totalSlides: 1,
      slide: {
        slideKey: 'blk-2:PSA.23.1',
        index: 0,
        sectionId: 'PSA.23.1',
        type: 'verse',
        label: 'Psalm 23:1',
        reference: 'Psalm 23:1 (KJV)',
        lyricsByLang: { en: 'The LORD is my shepherd.' },
      },
      cleared: false,
      updatedAt: Date.now(),
    });
    const nullIdState = JSON.parse((await rawRequest(status.port, 'GET', '/api/state')).body);
    expect(nullIdState.songId).toBeNull();
    expect(nullIdState.reference).toBe('Psalm 23:1 (KJV)');
    expect(nullIdState.lyricsByLang).toEqual({ en: 'The LORD is my shepherd.' });
  });

  it('excludes Phase 5 studio/nextSlide payloads from iPad state and deduplicates identical timer-tick SSE broadcasts', async () => {
    const { server: srv } = startTestServer(null);
    const status = await srv.start({ host: '127.0.0.1', port: 0 });

    const studioBase = {
      activeLook: {
        id: 'look-default',
        name: 'Default',
        showMedia: true,
        showLyrics: true,
        showMessages: true,
        showProps: true,
        showChords: false,
        templateId: null,
        builtIn: true,
      },
      activeMessages: [],
      activeProps: [],
      stageConfig: {
        mode: 'normal' as const,
        quickMessage: {
          text: 'Private stage cue',
          color: 'white' as const,
          bold: true,
          uppercase: false,
          fullScreen: false,
          visible: true,
        },
        showChordsOnStage: true,
        flashNonce: 1,
      },
      stageTimers: [
        {
          id: 'ag-welcome',
          name: 'Welcome',
          speaker: 'Host',
          notes: '',
          durationSec: 300,
          autoAdvance: false,
          remainingSec: 250,
          status: 'running' as const,
          endTargetMs: Date.now() + 250_000,
        },
      ],
      generalTimers: [],
      customVariables: { WifiPasswordSecret: 'hidden' },
      activeTestPatterns: {},
    };

    const stateEvents: Array<Record<string, unknown>> = [];
    await new Promise<void>((resolve, reject) => {
      const req = http.get(
        { hostname: '127.0.0.1', port: status.port, path: '/api/stream' },
        (res) => {
          expect(res.statusCode).toBe(200);
          let buf = '';
          let sentInitial = false;

          res.on('data', (chunk: Buffer) => {
            buf += chunk.toString('utf8');
            const frames = buf.split('\n\n');
            buf = frames.pop() || '';
            for (const frame of frames) {
              const dataLine = frame
                .split('\n')
                .find((l) => l.startsWith('data: '));
              if (!dataLine) continue;
              const parsed = JSON.parse(dataLine.slice(6)) as Record<string, unknown>;
              stateEvents.push(parsed);
            }

            if (!sentInitial && stateEvents.length >= 1) {
              sentInitial = true;
              // 1) Initial live slide with Phase 5 studio + nextSlide
              srv.broadcastLiveState({
                songId: 'amazing-grace',
                songTitle: 'Amazing Grace',
                playlistId: 'sunday-morning',
                playlistItemId: 'item-0',
                activeSlideIndex: 0,
                totalSlides: 4,
                slide: {
                  slideKey: '0:v1',
                  index: 0,
                  sectionId: 'v1',
                  type: 'verse',
                  label: 'Verse 1',
                  lyricsByLang: { en: '[G]Amazing grace' },
                },
                nextSlide: {
                  slideKey: '1:v2',
                  index: 1,
                  sectionId: 'v2',
                  type: 'verse',
                  label: 'Verse 2',
                  lyricsByLang: { en: 'Twas grace that taught' },
                },
                cleared: false,
                studio: studioBase,
                updatedAt: Date.now(),
              });

              // 2) Two 1-second timer tick broadcasts where only studio countdown & updatedAt change
              setTimeout(() => {
                srv.broadcastLiveState({
                  songId: 'amazing-grace',
                  songTitle: 'Amazing Grace',
                  playlistId: 'sunday-morning',
                  playlistItemId: 'item-0',
                  activeSlideIndex: 0,
                  totalSlides: 4,
                  slide: {
                    slideKey: '0:v1',
                    index: 0,
                    sectionId: 'v1',
                    type: 'verse',
                    label: 'Verse 1',
                    lyricsByLang: { en: '[G]Amazing grace' },
                  },
                  nextSlide: {
                    slideKey: '1:v2',
                    index: 1,
                    sectionId: 'v2',
                    type: 'verse',
                    label: 'Verse 2',
                    lyricsByLang: { en: 'Twas grace that taught' },
                  },
                  cleared: false,
                  studio: {
                    ...studioBase,
                    stageTimers: [{ ...studioBase.stageTimers[0], remainingSec: 249 }],
                  },
                  updatedAt: Date.now() + 1000,
                });

                srv.broadcastLiveState({
                  songId: 'amazing-grace',
                  songTitle: 'Amazing Grace',
                  playlistId: 'sunday-morning',
                  playlistItemId: 'item-0',
                  activeSlideIndex: 0,
                  totalSlides: 4,
                  slide: {
                    slideKey: '0:v1',
                    index: 0,
                    sectionId: 'v1',
                    type: 'verse',
                    label: 'Verse 1',
                    lyricsByLang: { en: '[G]Amazing grace' },
                  },
                  cleared: false,
                  studio: {
                    ...studioBase,
                    stageTimers: [{ ...studioBase.stageTimers[0], remainingSec: 248 }],
                  },
                  updatedAt: Date.now() + 2000,
                });

                // 3) Real slide transition -> MUST emit a new SSE event
                srv.broadcastLiveState({
                  songId: 'amazing-grace',
                  songTitle: 'Amazing Grace',
                  playlistId: 'sunday-morning',
                  playlistItemId: 'item-0',
                  activeSlideIndex: 1,
                  totalSlides: 4,
                  slide: {
                    slideKey: '1:v2',
                    index: 1,
                    sectionId: 'v2',
                    type: 'verse',
                    label: 'Verse 2',
                    lyricsByLang: { en: 'Twas grace that taught' },
                  },
                  cleared: false,
                  studio: {
                    ...studioBase,
                    stageTimers: [{ ...studioBase.stageTimers[0], remainingSec: 247 }],
                  },
                  updatedAt: Date.now() + 3000,
                });
              }, 20);
            }

            if (stateEvents.some((e) => e.activeSlideIndex === 1)) {
              req.destroy();
              resolve();
            }
          });
        },
      );
      req.on('error', (err) => {
        if (stateEvents.some((e) => e.activeSlideIndex === 1)) {
          resolve();
        } else {
          reject(err);
        }
      });
      setTimeout(() => {
        req.destroy();
        resolve();
      }, 800);
    });

    // Should have: initial SSE snapshot (cleared: true), slide 0 (Amazing Grace), slide 1 (Amazing Grace).
    // The 2 timer-tick broadcasts with unchanged iPad fields must NOT emit extra SSE events.
    const songEvents = stateEvents.filter((e) => e.songId === 'amazing-grace');
    expect(songEvents).toHaveLength(2);
    expect(songEvents.map((e) => e.activeSlideIndex)).toEqual([0, 1]);

    // Verify /api/state contains zero Phase 5 studio/admin fields or nextSlide
    const apiState = JSON.parse((await rawRequest(status.port, 'GET', '/api/state')).body) as Record<string, unknown>;
    expect(apiState.studio).toBeUndefined();
    expect(apiState.nextSlide).toBeUndefined();
    expect(apiState.stageConfig).toBeUndefined();
    expect(apiState.stageTimers).toBeUndefined();
    expect(apiState.customVariables).toBeUndefined();
    expect(JSON.stringify(apiState)).not.toContain('Private stage cue');
    expect(JSON.stringify(apiState)).not.toContain('WifiPasswordSecret');
  });
});
