import fs from 'fs';
import http, { type IncomingMessage, type ServerResponse } from 'http';
import os from 'os';
import path from 'path';
import QRCode from 'qrcode';
import { expandSongSlides } from '../../src/shared/chordpro';
import { DEFAULT_IPAD_PORT } from '../../src/shared/defaults';
import type {
  IpadInterfaceInfo,
  IpadLiveState,
  IpadServerStatus,
  LanguagePack,
  LiveState,
  Playlist,
  Song,
} from '../../src/shared/types';
import {
  DEFAULT_SESSION_TTL_MS,
  PinRateLimiter,
  SessionStore,
  isValidStoredPinHash,
  verifyPin,
} from './pinAuth';

const SESSION_COOKIE_NAME = 'cd_ipad_session';
const MAX_JSON_BODY_BYTES = 2048;
const SSE_KEEPALIVE_MS = 20000;

const STATIC_MIME: Record<string, string> = {
  '/': 'text/html; charset=utf-8',
  '/index.html': 'text/html; charset=utf-8',
  '/ipad.css': 'text/css; charset=utf-8',
  '/ipad.js': 'application/javascript; charset=utf-8',
  '/sw.js': 'application/javascript; charset=utf-8',
  '/manifest.webmanifest': 'application/manifest+json; charset=utf-8',
  '/icon.svg': 'image/svg+xml; charset=utf-8',
};

const STATIC_FILES: Record<string, string> = {
  '/': 'ipad.html',
  '/index.html': 'ipad.html',
  '/ipad.css': 'ipad.css',
  '/ipad.js': 'ipad.js',
  '/sw.js': 'sw.js',
  '/manifest.webmanifest': 'manifest.webmanifest',
  '/icon.svg': 'icon.svg',
};

const CSP_HEADER = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "font-src 'self' data:",
  "img-src 'self' data:",
  "connect-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join('; ');

export interface IpadServerOptions {
  /** Directory containing ipad.html, ipad.css, ipad.js, sw.js, manifest.webmanifest, icon.svg */
  webRootDir: string;
  /** Built renderer assets directory (`dist/assets`) containing bundled Noto `.woff2` fonts */
  fontsAssetsDir?: string;
  getSongs: () => Song[];
  getSong: (songId: string) => Song;
  getPlaylists: () => Playlist[];
  getLanguages: () => LanguagePack[];
  getPinHash: () => string | null | undefined;
  onStatusChanged?: (status: IpadServerStatus) => void;
  /** Override rate limiter window/attempts in tests */
  rateLimiterOptions?: { maxAttempts?: number; windowMs?: number };
}

function isPrivateLanIpv4(addr: string): boolean {
  if (addr.startsWith('192.168.')) return true;
  if (addr.startsWith('10.')) return true;
  const parts = addr.split('.').map((p) => Number(p));
  return parts.length === 4 && parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31;
}

/** Detects non-internal IPv4 LAN interfaces across Windows and macOS. */
export function listLanIpv4Interfaces(): IpadInterfaceInfo[] {
  const nets = os.networkInterfaces();
  const result: IpadInterfaceInfo[] = [];
  for (const [name, list] of Object.entries(nets)) {
    if (!list) continue;
    for (const info of list) {
      const fam = info.family as string | number;
      if ((fam === 'IPv4' || fam === 4) && !info.internal && info.address) {
        result.push({ name, address: info.address });
      }
    }
  }
  result.sort((a, b) => {
    const aPriv = isPrivateLanIpv4(a.address) ? 0 : 1;
    const bPriv = isPrivateLanIpv4(b.address) ? 0 : 1;
    if (aPriv !== bPriv) return aPriv - bPriv;
    return a.name.localeCompare(b.name);
  });
  return result;
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

class PayloadTooLargeError extends Error {
  constructor(message = 'Request body too large.') {
    super(message);
    this.name = 'PayloadTooLargeError';
  }
}

function getClientIp(req: IncomingMessage): string {
  // Never trust spoofable X-Forwarded-For on a direct local LAN server
  const raw = req.socket.remoteAddress || 'unknown';
  return raw.startsWith('::ffff:') ? raw.slice(7) : raw;
}

function applySecurityHeaders(res: ServerResponse): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', CSP_HEADER);
}

function sendJson(res: ServerResponse, statusCode: number, body: unknown, extraHeaders?: Record<string, string>): void {
  applySecurityHeaders(res);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      res.setHeader(k, v);
    }
  }
  res.statusCode = statusCode;
  res.end(JSON.stringify(body));
}

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;
    let tooLarge = false;

    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_JSON_BODY_BYTES) {
        tooLarge = true;
        chunks.length = 0;
        if (!settled) {
          settled = true;
          reject(new PayloadTooLargeError('Request body too large.'));
        }
        return;
      }
      if (!settled && !tooLarge) {
        chunks.push(chunk);
      }
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      if (total === 0) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
        if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
          reject(new Error('Invalid JSON payload.'));
          return;
        }
        resolve(parsed as Record<string, unknown>);
      } catch {
        reject(new Error('Invalid JSON payload.'));
      }
    });

    req.on('error', () => {
      if (!settled) {
        settled = true;
        reject(new Error('Could not read request body.'));
      }
    });
  });
}

function serializeSongForIpad(song: Song) {
  return {
    id: song.id,
    title: song.title,
    altTitles: song.altTitles,
    artist: song.artist,
    copyright: song.copyright,
    key: song.key,
    tempo: song.tempo,
    primaryLang: song.primaryLang || 'en',
    updatedAt: song.updatedAt,
    slides: expandSongSlides(song),
  };
}

interface DiscoveredFont {
  family: string;
  weight: string;
  filename: string;
  fullPath: string;
}

const FONT_MATCHERS: Array<{ family: string; weight: string; regex: RegExp }> = [
  { family: 'Noto Sans', weight: '400', regex: /^noto-sans-latin-400-normal-[A-Za-z0-9_-]+\.woff2$/ },
  { family: 'Noto Sans', weight: '700', regex: /^noto-sans-latin-700-normal-[A-Za-z0-9_-]+\.woff2$/ },
  { family: 'Noto Sans Tamil', weight: '400', regex: /^noto-sans-tamil-tamil-400-normal-[A-Za-z0-9_-]+\.woff2$/ },
  { family: 'Noto Sans Tamil', weight: '700', regex: /^noto-sans-tamil-tamil-700-normal-[A-Za-z0-9_-]+\.woff2$/ },
  { family: 'Noto Sans Malayalam', weight: '400', regex: /^noto-sans-malayalam-malayalam-400-normal-[A-Za-z0-9_-]+\.woff2$/ },
  { family: 'Noto Sans Malayalam', weight: '700', regex: /^noto-sans-malayalam-malayalam-700-normal-[A-Za-z0-9_-]+\.woff2$/ },
  { family: 'Noto Sans Devanagari', weight: '400', regex: /^noto-sans-devanagari-devanagari-400-normal-[A-Za-z0-9_-]+\.woff2$/ },
  { family: 'Noto Sans Devanagari', weight: '700', regex: /^noto-sans-devanagari-devanagari-700-normal-[A-Za-z0-9_-]+\.woff2$/ },
];

export class IpadServer {
  private readonly opts: IpadServerOptions;
  private readonly rateLimiter: PinRateLimiter;
  private readonly sessions = new SessionStore();
  /** Maps active SSE response -> session token (or null when PIN auth is disabled). */
  private readonly sseClients = new Map<ServerResponse, string | null>();
  private readonly allowedFonts = new Map<string, DiscoveredFont>();
  private fontsCss = '';

  private server: http.Server | null = null;
  private keepaliveTimer: NodeJS.Timeout | null = null;
  private boundHost = '0.0.0.0';
  private displayHost = '127.0.0.1';
  private port = DEFAULT_IPAD_PORT;
  private qrDataUrl: string | null = null;
  private lastError: string | null = null;

  private liveState: IpadLiveState = {
    songId: null,
    songTitle: '',
    playlistId: null,
    playlistItemId: null,
    activeSlideIndex: null,
    sectionId: null,
    totalSlides: 0,
    cleared: true,
    updatedAt: Date.now(),
  };
  private lastBroadcastSignature: string | null = null;

  constructor(options: IpadServerOptions) {
    this.opts = options;
    this.rateLimiter = new PinRateLimiter(options.rateLimiterOptions);
    this.scanBundledFonts();
  }

  private scanBundledFonts(): void {
    this.allowedFonts.clear();
    const cssRules: string[] = [];
    const dir = this.opts.fontsAssetsDir;
    if (!dir || !fs.existsSync(dir)) {
      this.fontsCss = '/* Bundled fonts directory unavailable; using system fonts. */\n';
      return;
    }

    let entries: string[];
    try {
      entries = fs.readdirSync(dir);
    } catch {
      this.fontsCss = '';
      return;
    }

    const resolvedDir = path.resolve(dir);
    for (const matcher of FONT_MATCHERS) {
      const hit = entries.find((name) => matcher.regex.test(name));
      if (!hit) continue;
      const fullPath = path.resolve(resolvedDir, hit);
      if (!fullPath.startsWith(resolvedDir + path.sep)) continue;
      this.allowedFonts.set(hit, {
        family: matcher.family,
        weight: matcher.weight,
        filename: hit,
        fullPath,
      });
      cssRules.push(
        `@font-face{font-family:"${matcher.family}";font-style:normal;font-weight:${matcher.weight};font-display:swap;src:url("/fonts/${hit}") format("woff2");}`,
      );
    }
    this.fontsCss = cssRules.join('\n') + '\n';
  }

  private isPinRequired(): boolean {
    return isValidStoredPinHash(this.opts.getPinHash());
  }

  private isAuthenticated(req: IncomingMessage): boolean {
    if (!this.isPinRequired()) return true;
    const cookies = parseCookies(req.headers.cookie);
    return this.sessions.validate(cookies[SESSION_COOKIE_NAME]);
  }

  private pickDisplayHost(bindHost: string): string {
    if (bindHost && bindHost !== '0.0.0.0') {
      return bindHost;
    }
    const ifaces = listLanIpv4Interfaces();
    return ifaces[0]?.address || '127.0.0.1';
  }

  getStatus(): IpadServerStatus {
    const running = Boolean(this.server && this.server.listening);
    const url = running ? `http://${this.displayHost}:${this.port}` : null;
    return {
      running,
      host: this.boundHost,
      port: this.port,
      url,
      qrDataUrl: running ? this.qrDataUrl : null,
      connectedClients: this.sseClients.size,
      hasPin: this.isPinRequired(),
      interfaces: listLanIpv4Interfaces(),
      lastError: this.lastError,
    };
  }

  private emitStatus(): void {
    this.opts.onStatusChanged?.(this.getStatus());
  }

  private closeSseClient(res: ServerResponse): boolean {
    const removed = this.sseClients.delete(res);
    try {
      res.end();
    } catch {
      // Ignore closed socket
    }
    return removed;
  }

  private pruneInvalidSseClients(): void {
    const pinRequired = this.isPinRequired();
    let changed = false;
    for (const [res, token] of Array.from(this.sseClients.entries())) {
      if (pinRequired && !this.sessions.validate(token)) {
        if (this.closeSseClient(res)) changed = true;
      }
    }
    if (changed) {
      this.emitStatus();
    }
  }

  /** Revokes all active sessions and disconnects SSE streams when the PIN changes or is cleared. */
  notifyPinChanged(): void {
    this.sessions.revokeAll();
    this.rateLimiter.clearAll();
    for (const res of Array.from(this.sseClients.keys())) {
      this.closeSseClient(res);
    }
    this.emitStatus();
  }

  /** Broadcasts updated live state from the desktop console to all connected iPads. */
  broadcastLiveState(state: LiveState | IpadLiveState): void {
    const slide = 'slide' in state ? state.slide : null;
    const sectionId =
      'sectionId' in state
        ? state.sectionId
        : slide?.sectionId ?? null;
    const reference =
      'reference' in state
        ? state.reference
        : slide?.reference;
    const isScripture =
      !state.cleared &&
      Boolean(
        reference ||
          (state.songId && state.songId.startsWith('scripture:')) ||
          (!state.songId && slide),
      );
    const lyricsByLang = isScripture
      ? 'lyricsByLang' in state
        ? state.lyricsByLang
        : slide?.lyricsByLang
      : undefined;

    const nextState: IpadLiveState = {
      songId: state.songId ?? null,
      songTitle: state.songTitle || '',
      playlistId: state.playlistId ?? null,
      playlistItemId: state.playlistItemId ?? null,
      activeSlideIndex: state.cleared ? null : state.activeSlideIndex ?? null,
      sectionId: state.cleared ? null : sectionId,
      totalSlides: state.totalSlides ?? 0,
      cleared: Boolean(state.cleared),
      ...(isScripture && reference ? { reference } : {}),
      ...(isScripture && lyricsByLang ? { lyricsByLang } : {}),
      updatedAt: Date.now(),
    };

    const nextSignature = JSON.stringify({
      songId: nextState.songId,
      songTitle: nextState.songTitle,
      playlistId: nextState.playlistId,
      playlistItemId: nextState.playlistItemId,
      activeSlideIndex: nextState.activeSlideIndex,
      sectionId: nextState.sectionId,
      totalSlides: nextState.totalSlides,
      cleared: nextState.cleared,
      reference: nextState.reference ?? null,
      lyricsByLang: nextState.lyricsByLang ?? null,
    });

    this.liveState = nextState;

    if (nextSignature === this.lastBroadcastSignature) {
      return;
    }
    this.lastBroadcastSignature = nextSignature;
    this.sendSseEvent('state', this.liveState);
  }

  /** Notifies connected iPads to refresh their song/playlist list after desktop edits. */
  broadcastLibraryUpdated(): void {
    this.sendSseEvent('library', { updatedAt: Date.now() });
  }

  private sendSseEvent(event: string, data: unknown): void {
    if (this.sseClients.size === 0) return;
    const pinRequired = this.isPinRequired();
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    let changed = false;
    for (const [res, token] of Array.from(this.sseClients.entries())) {
      if (pinRequired && !this.sessions.validate(token)) {
        if (this.closeSseClient(res)) changed = true;
        continue;
      }
      try {
        res.write(payload);
      } catch {
        if (this.sseClients.delete(res)) changed = true;
      }
    }
    if (changed) {
      this.emitStatus();
    }
  }

  async start(options?: { host?: string; port?: number }): Promise<IpadServerStatus> {
    if (this.server && this.server.listening) {
      await this.stop();
    }

    const host = (options?.host || '0.0.0.0').trim();
    const rawPort = options?.port ?? DEFAULT_IPAD_PORT;
    if (!Number.isInteger(rawPort) || rawPort < 0 || rawPort > 65535) {
      throw new Error('Port must be a number between 1024 and 65535.');
    }

    this.lastError = null;
    this.boundHost = host;
    this.scanBundledFonts();

    const server = http.createServer((req, res) => {
      void this.handleRequest(req, res);
    });

    await new Promise<void>((resolve, reject) => {
      const onError = (err: Error) => {
        server.removeListener('listening', onListening);
        this.lastError = err.message;
        reject(err);
      };
      const onListening = () => {
        server.removeListener('error', onError);
        resolve();
      };
      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(rawPort, host);
    });

    const addr = server.address();
    this.port = typeof addr === 'object' && addr ? addr.port : rawPort;
    this.displayHost = this.pickDisplayHost(host);
    this.server = server;

    const url = `http://${this.displayHost}:${this.port}`;
    try {
      this.qrDataUrl = await QRCode.toDataURL(url, {
        width: 240,
        margin: 1,
        color: { dark: '#111111', light: '#FDF7E8' },
      });
    } catch {
      this.qrDataUrl = null;
    }

    this.keepaliveTimer = setInterval(() => {
      this.pruneInvalidSseClients();
      let changed = false;
      for (const res of Array.from(this.sseClients.keys())) {
        try {
          res.write(': ping\n\n');
        } catch {
          if (this.sseClients.delete(res)) changed = true;
        }
      }
      if (changed) {
        this.emitStatus();
      }
    }, SSE_KEEPALIVE_MS);
    this.keepaliveTimer.unref?.();

    this.emitStatus();
    return this.getStatus();
  }

  async stop(): Promise<IpadServerStatus> {
    if (this.keepaliveTimer) {
      clearInterval(this.keepaliveTimer);
      this.keepaliveTimer = null;
    }

    for (const res of Array.from(this.sseClients.keys())) {
      this.closeSseClient(res);
    }
    this.sessions.revokeAll();
    this.rateLimiter.clearAll();

    const srv = this.server;
    this.server = null;
    this.qrDataUrl = null;

    if (srv) {
      await new Promise<void>((resolve) => {
        srv.close(() => resolve());
        // Node 18.2+ closes idle keep-alive sockets promptly
        srv.closeAllConnections?.();
      });
    }

    this.emitStatus();
    return this.getStatus();
  }

  private async handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    applySecurityHeaders(res);

    // Strict traversal guard on raw URL path BEFORE URL normalization/decoding
    const rawUrl = req.url || '/';
    if (
      rawUrl.includes('\0') ||
      rawUrl.includes('..') ||
      rawUrl.includes('\\') ||
      /%2e%2e/i.test(rawUrl) ||
      /%2f/i.test(rawUrl) ||
      /%5c/i.test(rawUrl)
    ) {
      sendJson(res, 400, { error: 'Invalid path.' });
      return;
    }

    const method = (req.method || 'GET').toUpperCase();
    let pathname: string;
    try {
      const parsedUrl = new URL(rawUrl, 'http://localhost');
      pathname = parsedUrl.pathname;
    } catch {
      sendJson(res, 400, { error: 'Bad request URL.' });
      return;
    }

    if (pathname.includes('..') || pathname.includes('\\') || pathname.includes('\0')) {
      sendJson(res, 400, { error: 'Invalid path.' });
      return;
    }

    // Strict read-only isolation: ONLY POST /api/auth/login & /api/auth/logout are permitted mutations
    if (pathname === '/api/auth/login' || pathname === '/api/auth/logout') {
      if (method !== 'POST') {
        res.setHeader('Allow', 'POST');
        sendJson(res, 405, { error: 'Method not allowed.' });
        return;
      }
      if (pathname === '/api/auth/login') {
        await this.handleLogin(req, res);
      } else {
        this.handleLogout(req, res);
      }
      return;
    }

    if (method !== 'GET' && method !== 'HEAD') {
      if (pathname.startsWith('/api/') && !pathname.startsWith('/api/auth/')) {
        sendJson(res, 403, { error: 'iPad Chord View is strictly read-only.' });
        return;
      }
      res.setHeader('Allow', 'GET, HEAD');
      sendJson(res, 405, { error: 'Method not allowed.' });
      return;
    }

    // Dynamic bundled fonts CSS
    if (pathname === '/fonts.css') {
      res.setHeader('Content-Type', 'text/css; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.statusCode = 200;
      res.end(method === 'HEAD' ? undefined : this.fontsCss);
      return;
    }

    // Allowlisted bundled Noto fonts (exact filename match only, zero traversal)
    if (pathname.startsWith('/fonts/')) {
      const fontName = pathname.slice('/fonts/'.length);
      const entry = this.allowedFonts.get(fontName);
      if (!entry || !fs.existsSync(entry.fullPath)) {
        sendJson(res, 404, { error: 'Font not found.' });
        return;
      }
      res.setHeader('Content-Type', 'font/woff2');
      res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
      res.statusCode = 200;
      if (method === 'HEAD') {
        res.end();
        return;
      }
      fs.createReadStream(entry.fullPath).pipe(res);
      return;
    }

    // Allowlisted static iPad web app files
    const staticFile = STATIC_FILES[pathname];
    if (staticFile) {
      const rootDir = path.resolve(this.opts.webRootDir);
      const fullPath = path.resolve(rootDir, staticFile);
      if (!fullPath.startsWith(rootDir + path.sep) || !fs.existsSync(fullPath)) {
        sendJson(res, 404, { error: 'Static asset not found.' });
        return;
      }
      res.setHeader('Content-Type', STATIC_MIME[pathname] || 'application/octet-stream');
      res.setHeader('Cache-Control', pathname === '/sw.js' ? 'no-cache' : 'no-store');
      res.statusCode = 200;
      if (method === 'HEAD') {
        res.end();
        return;
      }
      fs.createReadStream(fullPath).pipe(res);
      return;
    }

    // ---- Read-only API endpoints ----
    if (pathname === '/api/auth/status') {
      const pinRequired = this.isPinRequired();
      const authenticated = this.isAuthenticated(req);
      sendJson(res, 200, {
        pinRequired,
        authenticated,
        songCount: authenticated ? this.opts.getSongs().length : undefined,
      });
      return;
    }

    if (pathname.startsWith('/api/')) {
      if (!this.isAuthenticated(req)) {
        sendJson(res, 401, { error: 'PIN sign-in required.' });
        return;
      }

      if (pathname === '/api/state') {
        sendJson(res, 200, this.liveState);
        return;
      }

      if (pathname === '/api/songs') {
        const songs = this.opts.getSongs().map(serializeSongForIpad);
        const languages = this.opts.getLanguages().map((l) => ({
          code: l.code,
          label: l.label,
          nativeLabel: l.nativeLabel,
        }));
        sendJson(res, 200, {
          songs,
          languages,
          updatedAt: new Date().toISOString(),
        });
        return;
      }

      if (pathname.startsWith('/api/songs/')) {
        const rawId = pathname.slice('/api/songs/'.length);
        let songId: string;
        try {
          songId = decodeURIComponent(rawId);
        } catch {
          sendJson(res, 400, { error: 'Invalid song ID.' });
          return;
        }
        if (!songId || songId.includes('/') || songId.includes('\\') || songId.includes('..') || songId.includes('\0')) {
          sendJson(res, 400, { error: 'Invalid song ID.' });
          return;
        }
        try {
          const song = this.opts.getSong(songId);
          sendJson(res, 200, { song: serializeSongForIpad(song) });
        } catch {
          sendJson(res, 404, { error: 'Song not found.' });
        }
        return;
      }

      if (pathname === '/api/playlists') {
        sendJson(res, 200, {
          playlists: this.opts.getPlaylists(),
          updatedAt: new Date().toISOString(),
        });
        return;
      }

      if (pathname === '/api/stream') {
        if (method === 'HEAD') {
          res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
          res.statusCode = 200;
          res.end();
          return;
        }
        this.handleSseStream(req, res);
        return;
      }

      sendJson(res, 404, { error: 'Endpoint not found.' });
      return;
    }

    sendJson(res, 404, { error: 'Not found.' });
  }

  private async handleLogin(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const clientIp = getClientIp(req);
    const limitStatus = this.rateLimiter.check(clientIp);
    if (!limitStatus.allowed) {
      const mins = Math.max(1, Math.ceil(limitStatus.retryAfterSeconds / 60));
      sendJson(
        res,
        429,
        {
          error: `Too many wrong PIN attempts. Please wait ${mins} minute${mins === 1 ? '' : 's'} and try again.`,
          retryAfterSeconds: limitStatus.retryAfterSeconds,
        },
        { 'Retry-After': String(limitStatus.retryAfterSeconds) },
      );
      return;
    }

    let body: Record<string, unknown>;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      if (err instanceof PayloadTooLargeError) {
        sendJson(res, 413, { error: err.message }, { Connection: 'close' });
        return;
      }
      sendJson(res, 400, { error: err instanceof Error ? err.message : 'Invalid request.' });
      return;
    }

    const pinHash = this.opts.getPinHash();
    if (!isValidStoredPinHash(pinHash)) {
      sendJson(res, 200, { authenticated: true, pinRequired: false });
      return;
    }

    const candidate = typeof body.pin === 'string' ? body.pin : '';
    if (!verifyPin(candidate, pinHash)) {
      const nextLimit = this.rateLimiter.recordFailure(clientIp);
      if (!nextLimit.allowed) {
        const mins = Math.max(1, Math.ceil(nextLimit.retryAfterSeconds / 60));
        sendJson(
          res,
          429,
          {
            error: `Too many wrong PIN attempts. Please wait ${mins} minute${mins === 1 ? '' : 's'} and try again.`,
            retryAfterSeconds: nextLimit.retryAfterSeconds,
          },
          { 'Retry-After': String(nextLimit.retryAfterSeconds) },
        );
        return;
      }
      sendJson(res, 401, {
        error: `Incorrect PIN. ${nextLimit.remaining} attempt${nextLimit.remaining === 1 ? '' : 's'} remaining.`,
      });
      return;
    }

    this.rateLimiter.reset(clientIp);
    const token = this.sessions.issue();
    const maxAgeSec = Math.floor(DEFAULT_SESSION_TTL_MS / 1000);
    // `Secure` is intentionally omitted only because this server runs on local-LAN plain HTTP so iPad Safari sends the cookie.
    const cookie = `${SESSION_COOKIE_NAME}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAgeSec}`;
    sendJson(
      res,
      200,
      { authenticated: true, pinRequired: true },
      { 'Set-Cookie': cookie },
    );
  }

  private handleLogout(req: IncomingMessage, res: ServerResponse): void {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[SESSION_COOKIE_NAME];
    this.sessions.revoke(token);
    if (token) {
      let changed = false;
      for (const [sseRes, sseToken] of Array.from(this.sseClients.entries())) {
        if (sseToken === token) {
          if (this.closeSseClient(sseRes)) changed = true;
        }
      }
      if (changed) {
        this.emitStatus();
      }
    }
    const clearCookie = `${SESSION_COOKIE_NAME}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`;
    sendJson(res, 200, { authenticated: false }, { 'Set-Cookie': clearCookie });
  }

  private handleSseStream(req: IncomingMessage, res: ServerResponse): void {
    const cookies = parseCookies(req.headers.cookie);
    const token = this.isPinRequired() ? (cookies[SESSION_COOKIE_NAME] || null) : null;
    applySecurityHeaders(res);
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    this.sseClients.set(res, token);
    this.emitStatus();

    // Send current live state immediately upon connecting
    res.write(`event: state\ndata: ${JSON.stringify(this.liveState)}\n\n`);

    const cleanup = () => {
      if (this.sseClients.delete(res)) {
        this.emitStatus();
      }
    };

    req.on('close', cleanup);
    res.on('close', cleanup);
    res.on('error', cleanup);
  }
}
