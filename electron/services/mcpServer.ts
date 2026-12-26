import crypto from 'crypto';
import http, { type IncomingMessage, type ServerResponse } from 'http';
import {
  DEFAULT_MCP_PORT,
  MCP_TOOLS,
  type McpAuditEntry,
  type McpServerStatus,
} from '../../src/shared/mcp';
import { validatePresentationDeck, type PresentationDeck } from '../../src/shared/presentations';
import { slugifySongId } from '../../src/shared/chordpro';
import type { Playlist, Song, SongSummary } from '../../src/shared/types';
import { validateSongInput } from './ipcValidation';

const MAX_BODY_BYTES = 1024 * 1024; // 1 MB JSON-RPC payload cap
const MAX_AUDIT_ENTRIES = 60;

export interface McpServerCallbacks {
  listSongs: () => SongSummary[];
  getSong: (songId: string) => Song;
  saveSong: (song: Song, isNew: boolean) => Song | Promise<Song>;
  listPlaylists: () => Playlist[];
  savePlaylist: (playlist: Playlist) => Playlist | Promise<Playlist>;
  listPresentations: () => PresentationDeck[];
  savePresentation: (deck: PresentationDeck) => PresentationDeck;
  listTemplates: () => Array<{ id: string; name: string; description?: string }>;
  listMedia: () => Array<{ id: string; name: string; kind: string }>;
  listLooks: () => Array<{ id: string; name: string }>;
  getToken: () => string;
  onStatusChanged?: (status: McpServerStatus) => void;
  onLibraryMutated?: (kind: 'songs' | 'playlists' | 'presentations') => void;
}

function isLoopbackAddress(remoteAddress: string | undefined): boolean {
  return (
    remoteAddress === '127.0.0.1' ||
    remoteAddress === '::1' ||
    remoteAddress === '::ffff:127.0.0.1'
  );
}

function constantTimeBearerMatch(authHeader: string | undefined, expectedToken: string): boolean {
  if (!authHeader || !expectedToken || expectedToken.length < 16) return false;
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (!match) return false;
  const provided = match[1].trim();
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expectedToken, 'utf8');
  if (a.length !== b.length) {
    crypto.timingSafeEqual(b, b);
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('JSON-RPC payload too large.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
          reject(new Error('JSON-RPC body must be an object.'));
          return;
        }
        resolve(parsed as Record<string, unknown>);
      } catch {
        reject(new Error('Invalid JSON.'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, statusCode: number, body: unknown): void {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.statusCode = statusCode;
  res.end(JSON.stringify(body));
}

/**
 * Local opt-in MCP server for AI agents (off by default).
 * Hard security guarantees:
 *  - Bound strictly to 127.0.0.1 (rejects non-loopback sockets)
 *  - Rejects any request containing a browser `Origin` header (blocks DNS rebinding / CSRF)
 *  - Requires private bearer token verified with crypto.timingSafeEqual
 *  - Exposes ONLY content tools (songs, playlists, presentations, templates, media, looks)
 *  - NEVER exposes live control tools (go live, advance slide, blank, clear, run actions)
 */
export class McpServer {
  private readonly cb: McpServerCallbacks;
  private server: http.Server | null = null;
  private port = DEFAULT_MCP_PORT;
  private enabled = false;
  private requestCount = 0;
  private lastError: string | null = null;
  private auditLog: McpAuditEntry[] = [];

  constructor(callbacks: McpServerCallbacks) {
    this.cb = callbacks;
  }

  getStatus(): McpServerStatus {
    const token = this.cb.getToken();
    return {
      running: Boolean(this.server && this.server.listening),
      enabled: this.enabled,
      host: '127.0.0.1',
      port: this.port,
      url: `http://127.0.0.1:${this.port}/mcp`,
      hasToken: Boolean(token && token.length >= 16),
      requestCount: this.requestCount,
      lastError: this.lastError,
      auditLog: this.auditLog.slice(0, MAX_AUDIT_ENTRIES),
    };
  }

  private emitStatus(): void {
    this.cb.onStatusChanged?.(this.getStatus());
  }

  private recordAudit(toolName: string, ok: boolean, summary: string): void {
    this.auditLog.unshift({
      id: crypto.randomBytes(4).toString('hex'),
      timestamp: new Date().toISOString(),
      toolName,
      ok,
      summary: summary.slice(0, 180),
    });
    if (this.auditLog.length > MAX_AUDIT_ENTRIES) {
      this.auditLog.length = MAX_AUDIT_ENTRIES;
    }
    this.emitStatus();
  }

  async start(port = DEFAULT_MCP_PORT): Promise<McpServerStatus> {
    if (this.server) await this.stop();
    this.lastError = null;
    this.enabled = true;
    const srv = http.createServer((req, res) => {
      void this.handleRequest(req, res);
    });
    await new Promise<void>((resolve, reject) => {
      srv.once('error', (err) => {
        this.lastError = err.message;
        reject(err);
      });
      srv.listen(port, '127.0.0.1', () => resolve());
    });
    this.server = srv;
    const addr = srv.address();
    this.port = typeof addr === 'object' && addr ? addr.port : port;
    this.emitStatus();
    return this.getStatus();
  }

  async stop(): Promise<McpServerStatus> {
    this.enabled = false;
    const srv = this.server;
    this.server = null;
    if (srv) {
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
    this.emitStatus();
    return this.getStatus();
  }

  private async executeTool(name: string, args: Record<string, unknown>): Promise<unknown> {
    switch (name) {
      case 'list_songs':
        return this.cb.listSongs();
      case 'get_song': {
        const songId = typeof args.songId === 'string' ? args.songId.trim() : '';
        if (!songId) throw new Error('songId is required.');
        return this.cb.getSong(songId);
      }
      case 'create_song': {
        const validated = validateSongInput({
          ...args,
          id: slugifySongId(String(args.title || 'song')),
        });
        const saved = await this.cb.saveSong(validated, true);
        this.cb.onLibraryMutated?.('songs');
        return saved;
      }
      case 'update_song': {
        const songId = typeof args.songId === 'string' ? args.songId.trim() : '';
        if (!songId) throw new Error('songId is required.');
        const existing = this.cb.getSong(songId);
        const merged = validateSongInput({
          ...existing,
          ...args,
          id: existing.id,
          sections: Array.isArray(args.sections) ? args.sections : existing.sections,
        });
        const saved = await this.cb.saveSong(merged, false);
        this.cb.onLibraryMutated?.('songs');
        return saved;
      }
      case 'list_playlists':
        return this.cb.listPlaylists();
      case 'create_or_update_playlist': {
        const plName = typeof args.name === 'string' ? args.name.trim() : '';
        if (!plName) throw new Error('name is required.');
        const songIds = Array.isArray(args.songIds) ? args.songIds.map((x) => String(x)) : [];
        const id =
          typeof args.id === 'string' && args.id.trim()
            ? args.id.trim()
            : slugifySongId(plName, 'playlist');
        const allSongs = new Map(this.cb.listSongs().map((s) => [s.id, s]));
        const now = new Date().toISOString();
        const saved = await this.cb.savePlaylist({
          id,
          name: plName,
          items: songIds.map((sid, idx) => ({
            id: `mcp-item-${idx + 1}`,
            songId: sid,
            title: allSongs.get(sid)?.title || sid,
          })),
          createdAt: now,
          updatedAt: now,
        });
        this.cb.onLibraryMutated?.('playlists');
        return saved;
      }
      case 'list_presentations':
        return this.cb.listPresentations();
      case 'create_or_update_presentation': {
        const deck = validatePresentationDeck({
          ...args,
          sourceKind: 'native',
        });
        const saved = this.cb.savePresentation(deck);
        this.cb.onLibraryMutated?.('presentations');
        return saved;
      }
      case 'list_templates':
        return this.cb.listTemplates();
      case 'list_media':
        return this.cb.listMedia();
      case 'list_looks':
        return this.cb.listLooks();
      default:
        throw new Error(`Unknown or disallowed tool "${name}". Live screen control is disabled on MCP.`);
    }
  }

  private async handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    // 1. Strict loopback check
    if (!isLoopbackAddress(req.socket?.remoteAddress)) {
      sendJson(res, 403, { error: 'MCP server accepts localhost (127.0.0.1) connections only.' });
      return;
    }

    // 2. Block all browser-origin requests (DNS rebinding / web-page CSRF defense)
    if (req.headers.origin) {
      sendJson(res, 403, { error: 'Browser Origin requests are rejected by ChurchDesk MCP.' });
      return;
    }

    // 3. Require valid bearer token
    if (!constantTimeBearerMatch(req.headers.authorization, this.cb.getToken())) {
      sendJson(res, 401, { error: 'Invalid or missing MCP bearer token.' });
      return;
    }

    const method = (req.method || 'GET').toUpperCase();
    const pathname = (req.url || '/').split('?')[0];
    if (pathname !== '/mcp') {
      sendJson(res, 404, { error: 'Use POST /mcp for JSON-RPC 2.0 requests.' });
      return;
    }
    if (method !== 'POST') {
      sendJson(res, 405, { error: 'Method not allowed. Use POST /mcp.' });
      return;
    }

    let body: Record<string, unknown>;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, 400, {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: err instanceof Error ? err.message : 'Parse error' },
      });
      return;
    }

    this.requestCount += 1;
    const id = body.id ?? null;
    const rpcMethod = typeof body.method === 'string' ? body.method : '';
    const params =
      typeof body.params === 'object' && body.params !== null && !Array.isArray(body.params)
        ? (body.params as Record<string, unknown>)
        : {};

    if (rpcMethod === 'notifications/initialized') {
      res.statusCode = 202;
      res.end();
      return;
    }

    if (rpcMethod === 'ping') {
      sendJson(res, 200, { jsonrpc: '2.0', id, result: {} });
      return;
    }

    if (rpcMethod === 'initialize') {
      sendJson(res, 200, {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2025-03-26',
          capabilities: { tools: {} },
          serverInfo: { name: 'churchdesk-mcp', version: '0.7.0' },
        },
      });
      this.recordAudit('initialize', true, 'AI client connected to local MCP');
      return;
    }

    if (rpcMethod === 'tools/list') {
      sendJson(res, 200, {
        jsonrpc: '2.0',
        id,
        result: { tools: MCP_TOOLS },
      });
      return;
    }

    if (rpcMethod === 'tools/call') {
      const toolName = typeof params.name === 'string' ? params.name : '';
      const toolArgs =
        typeof params.arguments === 'object' && params.arguments !== null && !Array.isArray(params.arguments)
          ? (params.arguments as Record<string, unknown>)
          : {};
      try {
        const result = await this.executeTool(toolName, toolArgs);
        this.recordAudit(toolName, true, `Completed ${toolName}`);
        sendJson(res, 200, {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
          },
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Tool error';
        this.recordAudit(toolName || 'unknown', false, message);
        sendJson(res, 200, {
          jsonrpc: '2.0',
          id,
          result: {
            isError: true,
            content: [{ type: 'text', text: message }],
          },
        });
      }
      return;
    }

    sendJson(res, 200, {
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${rpcMethod}` },
    });
  }
}
