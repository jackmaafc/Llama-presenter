import fs from 'fs';
import http, { type IncomingMessage, type ServerResponse } from 'http';
import path from 'path';
import QRCode from 'qrcode';
import {
  DEFAULT_REMOTE_PORT,
  validateRemoteCommand,
  type RemoteCommand,
  type RemoteLiveSnapshot,
  type RemoteServerStatus,
} from '../../src/shared/remote';
import { listLanIpv4Interfaces } from './ipadServer';
import {
  DEFAULT_SESSION_TTL_MS,
  PinRateLimiter,
  SessionStore,
  isValidStoredPinHash,
  verifyPin,
} from './pinAuth';

const SESSION_COOKIE_NAME = 'cd_remote_session';
const MAX_JSON_BODY_BYTES = 4096;
const SSE_KEEPALIVE_MS = 20000;

const STATIC_MIME: Record<string, string> = {
  '/': 'text/html; charset=utf-8',
  '/index.html': 'text/html; charset=utf-8',
  '/remote.css': 'text/css; charset=utf-8',
  '/remote.js': 'application/javascript; charset=utf-8',
  '/icon.svg': 'image/svg+xml; charset=utf-8',
};

const STATIC_FILES: Record<string, string> = {
  '/': 'remote.html',
  '/index.html': 'remote.html',
  '/remote.css': 'remote.css',
  '/remote.js': 'remote.js',
  '/icon.svg': 'icon.svg',
};

const CSP_HEADER = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "font-src 'self' data:",
  "img-src 'self' data:",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join('; ');

export interface RemoteServerOptions {
  webRootDir: string;
  getPinHash: () => string | null | undefined;
  onCommand: (cmd: RemoteCommand) => void;
  onStatusChanged?: (status: RemoteServerStatus) => void;
  rateLimiterOptions?: { maxAttempts?: number; windowMs?: number };
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) {
      try {
        out[k] = decodeURIComponent(v);
      } catch {
        out[k] = v;
      }
    }
  }
  return out;
}

function applySecurityHeaders(res: ServerResponse): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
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

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_JSON_BODY_BYTES) {
        reject(new Error('Request body too large.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
          reject(new Error('JSON body must be an object.'));
          return;
        }
        resolve(parsed as Record<string, unknown>);
      } catch {
        reject(new Error('Invalid JSON payload.'));
      }
    });
    req.on('error', reject);
  });
}

function isSameOriginHeader(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) return true; // Non-browser clients / same-origin fetch without Origin
  const host = req.headers.host;
  if (!host) return false;
  try {
    const parsed = new URL(origin);
    return parsed.host === host;
  } catch {
    return false;
  }
}

/**
 * Separate PIN-protected Phone Remote HTTP + SSE control server.
 * Completely isolated from the read-only iPad Chord View (own PIN hash, own rate limiter,
 * own session store, own cookie name, own port).
 */
export class RemoteServer {
  private readonly opts: RemoteServerOptions;
  private readonly rateLimiter: PinRateLimiter;
  private readonly sessions = new SessionStore({ ttlMs: DEFAULT_SESSION_TTL_MS });
  private readonly sseClients = new Map<ServerResponse, string>();
  private server: http.Server | null = null;
  private keepaliveTimer: NodeJS.Timeout | null = null;
  private boundHost = '0.0.0.0';
  private displayHost = '127.0.0.1';
  private port = DEFAULT_REMOTE_PORT;
  private lastError: string | null = null;
  private lastQrDataUrl: string | null = null;
  private lastUrl: string | null = null;

  private liveSnapshot: RemoteLiveSnapshot = {
    songId: null,
    songTitle: '',
    activeSlideIndex: null,
    totalSlides: 0,
    currentLabel: '',
    currentText: '',
    nextText: '',
    cleared: true,
    outputs: [],
    timerLabel: '',
    timerRemainingSec: 0,
    timerRunning: false,
    activeLookId: '',
    lookSlots: [],
    playlistName: '',
    playlistItems: [],
    slideLabels: [],
    updatedAt: Date.now(),
  };

  constructor(options: RemoteServerOptions) {
    this.opts = options;
    this.rateLimiter = new PinRateLimiter(options.rateLimiterOptions);
  }

  getStatus(): RemoteServerStatus {
    const interfaces = listLanIpv4Interfaces();
    return {
      running: Boolean(this.server && this.server.listening),
      host: this.boundHost,
      port: this.port,
      url: this.lastUrl,
      qrDataUrl: this.lastQrDataUrl,
      connectedClients: this.sseClients.size,
      hasPin: isValidStoredPinHash(this.opts.getPinHash()),
      interfaces,
      lastError: this.lastError,
    };
  }

  private emitStatus(): void {
    this.opts.onStatusChanged?.(this.getStatus());
  }

  revokeAllSessions(): void {
    this.sessions.revokeAll();
    for (const res of Array.from(this.sseClients.keys())) {
      try {
        res.end();
      } catch {
        // Ignore
      }
      this.sseClients.delete(res);
    }
    this.emitStatus();
  }

  broadcastState(snapshot: RemoteLiveSnapshot): void {
    this.liveSnapshot = { ...snapshot, updatedAt: Date.now() };
    if (this.sseClients.size === 0) return;
    const payload = `event: state\ndata: ${JSON.stringify(this.liveSnapshot)}\n\n`;
    for (const [res, token] of Array.from(this.sseClients.entries())) {
      if (!this.sessions.validate(token)) {
        try {
          res.end();
        } catch {
          // Ignore
        }
        this.sseClients.delete(res);
        continue;
      }
      try {
        res.write(payload);
      } catch {
        this.sseClients.delete(res);
      }
    }
  }

  async start(options?: { host?: string; port?: number }): Promise<RemoteServerStatus> {
    if (this.server) {
      await this.stop();
    }
    this.lastError = null;
    const requestedHost = options?.host?.trim() || '0.0.0.0';
    const requestedPort = options?.port ?? DEFAULT_REMOTE_PORT;

    const srv = http.createServer((req, res) => {
      void this.handleRequest(req, res);
    });

    await new Promise<void>((resolve, reject) => {
      srv.once('error', (err) => {
        this.lastError = err.message;
        reject(err);
      });
      srv.listen(requestedPort, requestedHost, () => {
        resolve();
      });
    });

    this.server = srv;
    this.boundHost = requestedHost;
    const addr = srv.address();
    this.port = typeof addr === 'object' && addr ? addr.port : requestedPort;
    const interfaces = listLanIpv4Interfaces();
    this.displayHost =
      requestedHost === '0.0.0.0'
        ? interfaces[0]?.address || '127.0.0.1'
        : requestedHost;
    this.lastUrl = `http://${this.displayHost}:${this.port}/`;
    try {
      this.lastQrDataUrl = await QRCode.toDataURL(this.lastUrl, {
        width: 240,
        margin: 1,
        color: { dark: '#191818', light: '#FDF7E8' },
      });
    } catch {
      this.lastQrDataUrl = null;
    }

    this.keepaliveTimer = setInterval(() => {
      for (const res of Array.from(this.sseClients.keys())) {
        try {
          res.write(': keepalive\n\n');
        } catch {
          this.sseClients.delete(res);
        }
      }
    }, SSE_KEEPALIVE_MS);

    const status = this.getStatus();
    this.emitStatus();
    return status;
  }

  async stop(): Promise<RemoteServerStatus> {
    if (this.keepaliveTimer) {
      clearInterval(this.keepaliveTimer);
      this.keepaliveTimer = null;
    }
    this.revokeAllSessions();
    const srv = this.server;
    this.server = null;
    this.lastUrl = null;
    this.lastQrDataUrl = null;
    if (srv) {
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
    const status = this.getStatus();
    this.emitStatus();
    return status;
  }

  private getSessionToken(req: IncomingMessage): string | null {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[SESSION_COOKIE_NAME];
    if (!token || !this.sessions.validate(token)) return null;
    return token;
  }

  private getClientIp(req: IncomingMessage): string {
    return req.socket?.remoteAddress || 'unknown';
  }

  private async handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const method = (req.method || 'GET').toUpperCase();
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    } catch {
      sendJson(res, 400, { error: 'Malformed URL.' });
      return;
    }
    const pathname = parsedUrl.pathname;

    // Static assets (GET/HEAD)
    if (Object.prototype.hasOwnProperty.call(STATIC_FILES, pathname)) {
      if (method !== 'GET' && method !== 'HEAD') {
        sendJson(res, 405, { error: 'Method not allowed.' });
        return;
      }
      const filename = STATIC_FILES[pathname];
      const fullPath = path.join(this.opts.webRootDir, filename);
      if (!fs.existsSync(fullPath)) {
        sendJson(res, 404, { error: 'Remote UI file missing.' });
        return;
      }
      applySecurityHeaders(res);
      res.setHeader('Content-Type', STATIC_MIME[pathname]);
      res.setHeader('Cache-Control', 'no-store');
      res.statusCode = 200;
      if (method === 'HEAD') {
        res.end();
        return;
      }
      res.end(fs.readFileSync(fullPath));
      return;
    }

    if (pathname === '/api/remote/session' && method === 'GET') {
      const hasPin = isValidStoredPinHash(this.opts.getPinHash());
      const authenticated = Boolean(this.getSessionToken(req));
      sendJson(res, 200, { authenticated, hasPin });
      return;
    }

    if (pathname === '/api/remote/login' && method === 'POST') {
      if (!isSameOriginHeader(req)) {
        sendJson(res, 403, { error: 'Cross-origin request rejected.' });
        return;
      }
      const pinHash = this.opts.getPinHash();
      if (!isValidStoredPinHash(pinHash)) {
        sendJson(res, 403, { error: 'Remote control PIN is not configured on the desktop app yet.' });
        return;
      }
      const ip = this.getClientIp(req);
      const gate = this.rateLimiter.check(ip);
      if (!gate.allowed) {
        const retrySec = gate.retryAfterSeconds;
        res.setHeader('Retry-After', String(retrySec));
        sendJson(res, 429, { error: `Too many wrong PIN attempts. Try again in ${retrySec}s.` });
        return;
      }
      let body: Record<string, unknown>;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        sendJson(res, 400, { error: err instanceof Error ? err.message : 'Invalid body.' });
        return;
      }
      const pin = typeof body.pin === 'string' ? body.pin.trim() : '';
      if (!verifyPin(pin, pinHash)) {
        const failed = this.rateLimiter.recordFailure(ip);
        if (!failed.allowed) {
          const retrySec = failed.retryAfterSeconds;
          res.setHeader('Retry-After', String(retrySec));
          sendJson(res, 429, { error: `Too many wrong PIN attempts. Locked for ${retrySec}s.` });
          return;
        }
        sendJson(res, 401, { error: `Incorrect PIN (${failed.remaining} attempt(s) left).` });
        return;
      }
      this.rateLimiter.reset(ip);
      const token = this.sessions.issue();
      applySecurityHeaders(res);
      res.setHeader(
        'Set-Cookie',
        `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${Math.floor(DEFAULT_SESSION_TTL_MS / 1000)}`,
      );
      sendJson(res, 200, { ok: true });
      return;
    }

    if (pathname === '/api/remote/logout' && method === 'POST') {
      if (!isSameOriginHeader(req)) {
        sendJson(res, 403, { error: 'Cross-origin request rejected.' });
        return;
      }
      const token = this.getSessionToken(req);
      if (token) {
        this.sessions.revoke(token);
        for (const [sseRes, sseToken] of Array.from(this.sseClients.entries())) {
          if (sseToken === token) {
            try {
              sseRes.end();
            } catch {
              // Ignore
            }
            this.sseClients.delete(sseRes);
          }
        }
        this.emitStatus();
      }
      res.setHeader('Set-Cookie', `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`);
      sendJson(res, 200, { ok: true });
      return;
    }

    // All remaining endpoints require an authenticated remote control session
    const token = this.getSessionToken(req);
    if (!token) {
      sendJson(res, 401, { error: 'Remote PIN sign-in required.' });
      return;
    }

    if (pathname === '/api/remote/state' && method === 'GET') {
      sendJson(res, 200, this.liveSnapshot);
      return;
    }

    if (pathname === '/api/remote/events' && method === 'GET') {
      applySecurityHeaders(res);
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      });
      res.write(`event: state\ndata: ${JSON.stringify(this.liveSnapshot)}\n\n`);
      this.sseClients.set(res, token);
      this.emitStatus();
      req.on('close', () => {
        this.sseClients.delete(res);
        this.emitStatus();
      });
      return;
    }

    if (pathname === '/api/remote/command' && method === 'POST') {
      if (!isSameOriginHeader(req)) {
        sendJson(res, 403, { error: 'Cross-origin control command rejected.' });
        return;
      }
      let body: Record<string, unknown>;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        sendJson(res, 400, { error: err instanceof Error ? err.message : 'Invalid JSON.' });
        return;
      }
      const cmd = validateRemoteCommand(body);
      if (!cmd) {
        sendJson(res, 400, { error: 'Unsupported or invalid remote command.' });
        return;
      }
      this.opts.onCommand(cmd);
      sendJson(res, 200, { ok: true, command: cmd.type });
      return;
    }

    sendJson(res, 404, { error: 'Not found.' });
  }
}
