export const DEFAULT_MCP_PORT = 41703;

export interface McpSettings {
  /** Off by default for safety */
  enabled: boolean;
  /** Strictly loopback-only */
  port: number;
  /** Bearer token stripped before sending to renderer via regular settings payloads */
  token: string;
}

export interface McpAuditEntry {
  id: string;
  timestamp: string;
  toolName: string;
  ok: boolean;
  summary: string;
}

export interface McpServerStatus {
  running: boolean;
  enabled: boolean;
  host: '127.0.0.1';
  port: number;
  url: string;
  hasToken: boolean;
  requestCount: number;
  lastError: string | null;
  auditLog: McpAuditEntry[];
}

export interface McpToolSpec {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

/**
 * Intentionally read/write CONTENT tools only.
 * Live control (going live, changing slides, blanking/clearing outputs, running actions,
 * touching PINs/tokens, or reading arbitrary disk paths) is NEVER exposed over MCP.
 */
export const MCP_TOOLS: McpToolSpec[] = [
  {
    name: 'list_songs',
    description: 'List all songs in the ChurchDesk library (id, title, altTitles, artist, key, languages).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'get_song',
    description: 'Get full ChordPro song details including sections and translations.',
    inputSchema: {
      type: 'object',
      properties: { songId: { type: 'string', description: 'Song ID (filename stem without .cho).' } },
      required: ['songId'],
      additionalProperties: false,
    },
  },
  {
    name: 'create_song',
    description: 'Create a new UTF-8 ChordPro song in the library folder (does NOT go live).',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        artist: { type: 'string' },
        key: { type: 'string' },
        copyright: { type: 'string' },
        primaryLang: { type: 'string' },
        sections: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              type: { type: 'string' },
              label: { type: 'string' },
              lyricsByLang: { type: 'object', additionalProperties: { type: 'string' } },
            },
            required: ['id', 'label', 'lyricsByLang'],
          },
        },
      },
      required: ['title', 'sections'],
      additionalProperties: false,
    },
  },
  {
    name: 'update_song',
    description: 'Update an existing song in the library folder (atomic save, does NOT go live).',
    inputSchema: {
      type: 'object',
      properties: {
        songId: { type: 'string' },
        title: { type: 'string' },
        artist: { type: 'string' },
        key: { type: 'string' },
        notes: { type: 'string' },
        sections: { type: 'array' },
      },
      required: ['songId'],
      additionalProperties: false,
    },
  },
  {
    name: 'list_playlists',
    description: 'List all service playlists and their items.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'create_or_update_playlist',
    description: 'Create or update a service playlist (does NOT change live screen).',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        name: { type: 'string' },
        songIds: { type: 'array', items: { type: 'string' } },
      },
      required: ['name', 'songIds'],
      additionalProperties: false,
    },
  },
  {
    name: 'list_presentations',
    description: 'List all presentation decks in the library.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'create_or_update_presentation',
    description: 'Create or update a presentation slide deck (does NOT go live).',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        title: { type: 'string' },
        notes: { type: 'string' },
        loopSlides: { type: 'boolean' },
        showOnStream: { type: 'boolean' },
        slides: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              body: { type: 'string' },
              notes: { type: 'string' },
              backgroundColor: { type: 'string' },
              textColor: { type: 'string' },
            },
            required: ['title'],
          },
        },
      },
      required: ['title', 'slides'],
      additionalProperties: false,
    },
  },
  {
    name: 'list_templates',
    description: 'List available slide templates.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'list_media',
    description: 'List media library items (gradients, images, videos).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'list_looks',
    description: 'List Audience Looks (read-only).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
];

export function createDefaultMcpSettings(): McpSettings {
  return {
    enabled: false,
    port: DEFAULT_MCP_PORT,
    token: '',
  };
}

export function buildMcpClientSnippets(url: string, tokenPlaceholder = '<YOUR_MCP_TOKEN>'): {
  claudeCode: string;
  codex: string;
  geminiCli: string;
} {
  return {
    claudeCode: JSON.stringify(
      {
        mcpServers: {
          churchdesk: {
            type: 'http',
            url,
            headers: {
              Authorization: `Bearer ${tokenPlaceholder}`,
            },
          },
        },
      },
      null,
      2,
    ),
    codex: `[mcp_servers.churchdesk]\nurl = "${url}"\nhttp_headers = { Authorization = "Bearer ${tokenPlaceholder}" }`,
    geminiCli: JSON.stringify(
      {
        mcpServers: {
          churchdesk: {
            httpUrl: url,
            headers: {
              Authorization: `Bearer ${tokenPlaceholder}`,
            },
          },
        },
      },
      null,
      2,
    ),
  };
}
