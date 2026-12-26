import crypto from 'crypto';
import fs from 'fs';
import http, { type IncomingMessage, type ServerResponse } from 'http';
import path from 'path';
import { createDefaultSettings, DEFAULT_STREAM_PORT } from '../../src/shared/defaults';
import { buildStreamLivePayload, type StreamLivePayload } from '../../src/shared/lowerThirds';
import type { StreamServerStatus } from '../../src/shared/types';
import { listLanIpv4Interfaces } from './ipadServer';

const SSE_KEEPALIVE_MS = 20000;

const CSP_HEADER = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "font-src 'self' data:",
  "img-src 'self' data:",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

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

export interface StreamServerOptions {
  /** Directory containing lower3rd.html, lower3rd.css, lower3rd.js */
  webRootDir: string;
  /** Built renderer assets directory (`dist/assets`) containing bundled Noto `.woff2` fonts */
  fontsAssetsDir?: string;
  getStreamToken: () => string;
  getLocalReadOnlyNoToken?: () => boolean;
  onStatusChanged?: (status: StreamServerStatus) => void;
}

function applySecurityHeaders(res: ServerResponse): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', CSP_HEADER);
}

function sendJson(res: ServerResponse, statusCode: number, body: unknown): void {
  applySecurityHeaders(res);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.statusCode = statusCode;
  res.end(JSON.stringify(body));
}

function constantTimeTokenMatch(provided: string | null | undefined, expected: string): boolean {
  if (!provided || !expected) return false;
  const bufA = Buffer.from(provided, 'utf8');
  const bufB = Buffer.from(expected, 'utf8');
  if (bufA.length !== bufB.length) {
    crypto.timingSafeEqual(bufB, bufB);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function isLoopbackSocket(req: IncomingMessage): boolean {
  // Strictly inspect req.socket.remoteAddress; never trust X-Forwarded-For or Host headers
  const raw = req.socket?.remoteAddress || '';
  return raw === '127.0.0.1' || raw === '::1' || raw === '::ffff:127.0.0.1';
}

function extractRequestToken(req: IncomingMessage, parsedUrl: URL): string | null {
  const queryToken = parsedUrl.searchParams.get('token');
  if (queryToken && queryToken.trim()) {
    return queryToken.trim();
  }
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string') {
    const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    if (match && match[1].trim()) {
      return match[1].trim();
    }
  }
  return null;
}

function serializePayloadSignature(payload: StreamLivePayload): string {
  const { updatedAt: _ignored, ...rest } = payload;
  return JSON.stringify(rest);
}

export class StreamServer {
  private readonly opts: StreamServerOptions;
  /** Maps active SSE response -> whether authenticated via valid token (false = loopback no-token) */
  private readonly sseClients = new Map<ServerResponse, boolean>();
  private readonly allowedFonts = new Map<string, DiscoveredFont>();
  private fontsCss = '';

  private server: http.Server | null = null;
  private keepaliveTimer: NodeJS.Timeout | null = null;
  private boundHost = '127.0.0.1';
  private displayHost = '127.0.0.1';
  private port = DEFAULT_STREAM_PORT;
  private lastError: string | null = null;

  private tokenOverride: string | null = null;
  private localReadOnlyNoTokenOverride: boolean | null = null;

  private livePayload: StreamLivePayload;
  private lastBroadcastSignature: string | null = null;

  constructor(options: StreamServerOptions) {
    this.opts = options;
    this.livePayload = buildStreamLivePayload({
      liveState: null,
      settings: createDefaultSettings(''),
    });
    this.scanBundledFonts();
  }

  private getActiveToken(): string {
    return (this.tokenOverride ?? this.opts.getStreamToken() ?? '').trim();
  }

  private isLocalReadOnlyNoToken(): boolean {
    if (this.localReadOnlyNoTokenOverride !== null) {
      return this.localReadOnlyNoTokenOverride;
    }
    return Boolean(this.opts.getLocalReadOnlyNoToken?.());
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

  private pickDisplayHost(bindHost: string): string {
    if (bindHost && bindHost !== '0.0.0.0') {
      return bindHost;
    }
    const ifaces = listLanIpv4Interfaces();
    return ifaces[0]?.address || '127.0.0.1';
  }

  getStatus(): StreamServerStatus {
    const running = Boolean(this.server && this.server.listening);
    const token = this.getActiveToken();
    const localReadOnlyNoToken = this.isLocalReadOnlyNoToken();
    const encodedToken = token ? encodeURIComponent(token) : '';
    const urlLower3rd =
      running && token ? `http://${this.displayHost}:${this.port}/lower3rd?token=${encodedToken}` : null;
    const urlStream =
      running && token ? `http://${this.displayHost}:${this.port}/stream?token=${encodedToken}` : null;
    const urlNoTokenLower3rd =
      running && localReadOnlyNoToken ? `http://127.0.0.1:${this.port}/lower3rd` : null;

    return {
      running,
      host: this.boundHost,
      port: this.port,
      urlLower3rd,
      urlStream,
      urlNoTokenLower3rd,
      connectedClients: this.sseClients.size,
      hasToken: Boolean(token),
      localReadOnlyNoToken,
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

  /** Updates the Stream View token and immediately revokes & closes all active SSE streams. */
  setToken(newToken: string): StreamServerStatus {
    this.tokenOverride = (newToken || '').trim();
    for (const res of Array.from(this.sseClients.keys())) {
      this.closeSseClient(res);
    }
    const status = this.getStatus();
    this.opts.onStatusChanged?.(status);
    return status;
  }

  /** Toggles local loopback read-only no-token access; closes tokenless SSE clients when disabled. */
  setLocalReadOnlyNoToken(enabled: boolean): StreamServerStatus {
    this.localReadOnlyNoTokenOverride = Boolean(enabled);
    if (!this.localReadOnlyNoTokenOverride) {
      for (const [res, usedToken] of Array.from(this.sseClients.entries())) {
        if (!usedToken) {
          this.closeSseClient(res);
        }
      }
    }
    const status = this.getStatus();
    this.opts.onStatusChanged?.(status);
    return status;
  }

  /** Broadcasts updated StreamLivePayload to connected OBS/browser sources (deduplicated excluding updatedAt). */
  broadcastPayload(payload: StreamLivePayload): void {
    const nextSig = serializePayloadSignature(payload);
    this.livePayload = payload;

    if (nextSig === this.lastBroadcastSignature) {
      return;
    }
    this.lastBroadcastSignature = nextSig;

    if (this.sseClients.size === 0) return;
    const frame = `event: state\ndata: ${JSON.stringify(this.livePayload)}\n\n`;
    let changed = false;
    for (const res of Array.from(this.sseClients.keys())) {
      try {
        res.write(frame);
      } catch {
        if (this.sseClients.delete(res)) changed = true;
      }
    }
    if (changed) {
      this.emitStatus();
    }
  }

  async start(options?: { host?: string; port?: number }): Promise<StreamServerStatus> {
    if (this.server && this.server.listening) {
      await this.stop();
    }

    const host = (options?.host || '127.0.0.1').trim();
    const rawPort = options?.port ?? DEFAULT_STREAM_PORT;
    if (!Number.isInteger(rawPort) || (rawPort !== 0 && (rawPort < 1024 || rawPort > 65535))) {
      throw new Error('Port must be a number between 1024 and 65535.');
    }

    this.lastError = null;
    this.boundHost = host;
    this.scanBundledFonts();

    const server = http.createServer((req, res) => {
      this.handleRequest(req, res);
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

    this.keepaliveTimer = setInterval(() => {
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

  async stop(): Promise<StreamServerStatus> {
    if (this.keepaliveTimer) {
      clearInterval(this.keepaliveTimer);
      this.keepaliveTimer = null;
    }

    for (const res of Array.from(this.sseClients.keys())) {
      this.closeSseClient(res);
    }

    const srv = this.server;
    this.server = null;

    if (srv) {
      await new Promise<void>((resolve) => {
        srv.close(() => resolve());
        srv.closeAllConnections?.();
      });
    }

    this.emitStatus();
    return this.getStatus();
  }

  private authorizeRequest(
    req: IncomingMessage,
    parsedUrl: URL,
  ): { authorized: boolean; usedToken: boolean } {
    const expectedToken = this.getActiveToken();
    const providedToken = extractRequestToken(req, parsedUrl);
    if (expectedToken && constantTimeTokenMatch(providedToken, expectedToken)) {
      return { authorized: true, usedToken: true };
    }
    if (this.isLocalReadOnlyNoToken() && isLoopbackSocket(req)) {
      return { authorized: true, usedToken: false };
    }
    return { authorized: false, usedToken: false };
  }

  private handleRequest(req: IncomingMessage, res: ServerResponse): void {
    applySecurityHeaders(res);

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

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl, 'http://localhost');
    } catch {
      sendJson(res, 400, { error: 'Bad request URL.' });
      return;
    }

    const pathname = parsedUrl.pathname;
    if (pathname.includes('..') || pathname.includes('\\') || pathname.includes('\0')) {
      sendJson(res, 400, { error: 'Invalid path.' });
      return;
    }

    const method = (req.method || 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') {
      if (pathname.startsWith('/api/')) {
        sendJson(res, 403, { error: 'Stream View is strictly read-only.' });
        return;
      }
      res.setHeader('Allow', 'GET, HEAD');
      sendJson(res, 405, { error: 'Method not allowed.' });
      return;
    }

    // Dynamic bundled Noto fonts CSS
    if (pathname === '/fonts.css') {
      res.setHeader('Content-Type', 'text/css; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.statusCode = 200;
      res.end(method === 'HEAD' ? undefined : this.fontsCss);
      return;
    }

    // Allowlisted bundled Noto .woff2 fonts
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

    // Static CSS & JS assets for the lower-third view
    if (pathname === '/lower3rd.css' || pathname === '/lower3rd.js') {
      const fileName = pathname.slice(1);
      const rootDir = path.resolve(this.opts.webRootDir);
      const fullPath = path.resolve(rootDir, fileName);
      if (!fullPath.startsWith(rootDir + path.sep) || !fs.existsSync(fullPath)) {
        sendJson(res, 404, { error: 'Static asset not found.' });
        return;
      }
      res.setHeader(
        'Content-Type',
        fileName.endsWith('.css') ? 'text/css; charset=utf-8' : 'application/javascript; charset=utf-8',
      );
      res.setHeader('Cache-Control', 'no-store');
      res.statusCode = 200;
      if (method === 'HEAD') {
        res.end();
        return;
      }
      fs.createReadStream(fullPath).pipe(res);
      return;
    }

    // Authenticated Stream / Lower-Third HTML routes
    if (
      pathname === '/lower3rd' ||
      pathname === '/lower3rd/' ||
      pathname === '/stream' ||
      pathname === '/stream/'
    ) {
      const auth = this.authorizeRequest(req, parsedUrl);
      if (!auth.authorized) {
        sendJson(res, 401, { error: 'Valid Stream View token required.' });
        return;
      }
      const rootDir = path.resolve(this.opts.webRootDir);
      const fullPath = path.resolve(rootDir, 'lower3rd.html');
      if (!fullPath.startsWith(rootDir + path.sep) || !fs.existsSync(fullPath)) {
        sendJson(res, 404, { error: 'Stream view page not found.' });
        return;
      }
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.statusCode = 200;
      if (method === 'HEAD') {
        res.end();
        return;
      }
      fs.createReadStream(fullPath).pipe(res);
      return;
    }

    // Authenticated Read-Only JSON State API
    if (pathname === '/api/stream/state' || pathname === '/api/lower3rd/state') {
      const auth = this.authorizeRequest(req, parsedUrl);
      if (!auth.authorized) {
        sendJson(res, 401, { error: 'Valid Stream View token required.' });
        return;
      }
      if (method === 'HEAD') {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.statusCode = 200;
        res.end();
        return;
      }
      sendJson(res, 200, this.livePayload);
      return;
    }

    // Authenticated Read-Only SSE Events Stream
    if (pathname === '/api/stream/events' || pathname === '/api/lower3rd/stream') {
      const auth = this.authorizeRequest(req, parsedUrl);
      if (!auth.authorized) {
        sendJson(res, 401, { error: 'Valid Stream View token required.' });
        return;
      }
      if (method === 'HEAD') {
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.statusCode = 200;
        res.end();
        return;
      }
      this.handleSseStream(req, res, auth.usedToken);
      return;
    }

    sendJson(res, 404, { error: 'Not found.' });
  }

  private handleSseStream(req: IncomingMessage, res: ServerResponse, usedToken: boolean): void {
    applySecurityHeaders(res);
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    this.sseClients.set(res, usedToken);
    this.emitStatus();

    res.write(`event: state\ndata: ${JSON.stringify(this.livePayload)}\n\n`);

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
