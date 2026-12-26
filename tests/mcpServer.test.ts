import http from 'http';
import { afterEach, describe, expect, it } from 'vitest';
import { McpServer } from '../electron/services/mcpServer';
import { MCP_TOOLS } from '../src/shared/mcp';
import type { PresentationDeck } from '../src/shared/presentations';
import type { Playlist, Song } from '../src/shared/types';

function postMcp(
  port: number,
  body: Record<string, unknown>,
  headers: Record<string, string> = {},
): Promise<{ status: number; body: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: '/mcp',
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
      },
      (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode || 0, body: JSON.parse(data) as Record<string, unknown> });
          } catch {
            resolve({ status: res.statusCode || 0, body: {} });
          }
        });
      },
    );
    req.on('error', reject);
    req.write(JSON.stringify(body));
    req.end();
  });
}

describe('Local Opt-in MCP Server (Phase 7)', () => {
  let server: McpServer | null = null;

  afterEach(async () => {
    if (server) {
      await server.stop();
      server = null;
    }
  });

  it('enforces loopback, rejects browser Origin, requires bearer token, allows content CRUD only, and forbids live control', async () => {
    const songs: Song[] = [];
    const playlists: Playlist[] = [];
    const decks: PresentationDeck[] = [];
    const mutations: string[] = [];
    const token = 'test-secret-mcp-token-1234567890';

    server = new McpServer({
      listSongs: () =>
        songs.map((s) => ({
          id: s.id,
          filename: s.filename,
          title: s.title,
          altTitles: s.altTitles,
          artist: s.artist,
          key: s.key,
          languages: ['en'],
          sectionCount: s.sections.length,
          updatedAt: s.updatedAt,
        })),
      getSong: (id) => {
        const f = songs.find((s) => s.id === id);
        if (!f) throw new Error('Not found');
        return f;
      },
      saveSong: (song) => {
        songs.push(song);
        return song;
      },
      listPlaylists: () => playlists,
      savePlaylist: (pl) => {
        playlists.push(pl);
        return pl;
      },
      listPresentations: () => decks,
      savePresentation: (d) => {
        decks.push(d);
        return d;
      },
      listTemplates: () => [{ id: 'default', name: 'Default' }],
      listMedia: () => [{ id: 'grad-1', name: 'Midnight', kind: 'gradient' }],
      listLooks: () => [{ id: 'look-1', name: 'Default' }],
      getToken: () => token,
      onLibraryMutated: (kind) => mutations.push(kind),
    });

    // Disabled initially
    expect(server.getStatus().running).toBe(false);

    // Ensure NO live-control tools exist in the declared tool list
    const toolNames = MCP_TOOLS.map((t) => t.name);
    expect(toolNames).not.toContain('go_live');
    expect(toolNames).not.toContain('next_slide');
    expect(toolNames).not.toContain('clear_everything');
    expect(toolNames).not.toContain('run_action');

    const started = await server.start(0);
    expect(started.running).toBe(true);
    expect(started.host).toBe('127.0.0.1');

    // Rejects missing bearer token
    const noAuth = await postMcp(started.port, { jsonrpc: '2.0', id: 1, method: 'ping' });
    expect(noAuth.status).toBe(401);

    // Rejects browser Origin header (blocks DNS rebinding / web-page CSRF)
    const withOrigin = await postMcp(
      started.port,
      { jsonrpc: '2.0', id: 2, method: 'ping' },
      { Authorization: `Bearer ${token}`, Origin: 'http://evil.example' },
    );
    expect(withOrigin.status).toBe(403);

    // Initialize + tools/list work with valid bearer token
    const init = await postMcp(
      started.port,
      { jsonrpc: '2.0', id: 3, method: 'initialize' },
      { Authorization: `Bearer ${token}` },
    );
    expect(init.status).toBe(200);
    expect((init.body.result as { serverInfo: { name: string } }).serverInfo.name).toBe('churchdesk-mcp');

    // Create song via MCP tool
    const createRes = await postMcp(
      started.port,
      {
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: {
          name: 'create_song',
          arguments: {
            title: 'Agent Hymn',
            sections: [{ id: 'v1', label: 'Verse 1', lyricsByLang: { en: 'Holy holy holy' } }],
          },
        },
      },
      { Authorization: `Bearer ${token}` },
    );
    expect(createRes.status).toBe(200);
    expect(songs).toHaveLength(1);
    expect(songs[0].title).toBe('Agent Hymn');
    expect(mutations).toContain('songs');

    // Disallowed live control tool call returns error
    const blocked = await postMcp(
      started.port,
      {
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: { name: 'clear_everything', arguments: {} },
      },
      { Authorization: `Bearer ${token}` },
    );
    expect((blocked.body.result as { isError: boolean }).isError).toBe(true);

    // Audit log captured calls
    expect(server.getStatus().auditLog.length).toBeGreaterThanOrEqual(3);
  });
});
