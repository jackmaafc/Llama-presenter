import React, { useEffect, useState } from 'react';
import { Copy, Eye, EyeOff, RefreshCw, ShieldCheck } from 'lucide-react';
import { buildMcpClientSnippets, type McpServerStatus } from '@shared/mcp';
import { getApi } from '../utils/api';

interface AgentsSettingsPanelProps {
  status: McpServerStatus;
  onStatusChange: (status: McpServerStatus) => void;
}

export const AgentsSettingsPanel: React.FC<AgentsSettingsPanelProps> = ({
  status,
  onStatusChange,
}) => {
  const [port, setPort] = useState(String(status.port || 41703));
  const [token, setToken] = useState<string | null>(null);
  const [showToken, setShowToken] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setPort(String(status.port || 41703));
  }, [status.port]);

  const handleToggle = async (enabled: boolean) => {
    setError(null);
    const res = await getApi().setMcpEnabled(enabled, Number(port) || 41703);
    if (!res.ok || !res.data) {
      setError(res.error || 'Could not update MCP server state.');
      return;
    }
    onStatusChange(res.data);
  };

  const handleReveal = async () => {
    if (showToken) {
      setShowToken(false);
      return;
    }
    const res = await getApi().revealMcpToken();
    if (res.ok && res.data) {
      setToken(res.data);
      setShowToken(true);
    }
  };

  const handleRotate = async () => {
    if (!window.confirm('Rotate bearer token? Existing AI clients will need the new token.')) return;
    const res = await getApi().rotateMcpToken();
    if (res.ok && res.data) {
      onStatusChange(res.data.status);
      setToken(res.data.token);
      setShowToken(true);
    }
  };

  const snippets = buildMcpClientSnippets(status.url, showToken && token ? token : '<YOUR_MCP_TOKEN>');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="card-box">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div>
            <span className="rail-section-label">Local MCP Server for AI Agents</span>
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 4 }}>
              Off by default. Binds strictly to <code>127.0.0.1</code> (this PC only), blocks web-page
              <code> Origin</code> headers, and requires a private bearer token.
            </div>
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', whiteSpace: 'nowrap' }}>
            <input
              type="checkbox"
              checked={status.running}
              onChange={(e) => void handleToggle(e.target.checked)}
            />
            <strong>Allow outside agents</strong>
          </label>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8, flexWrap: 'wrap' }}>
          <span className={`dot ${status.running ? 'green' : 'off'}`} />
          <code style={{ fontSize: 12.5, color: 'var(--accent)' }}>{status.url}</code>
          <input
            className="input"
            style={{ width: 82 }}
            value={port}
            disabled={status.running}
            onChange={(e) => setPort(e.target.value)}
            aria-label="MCP port"
          />
          <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            Requests handled: {status.requestCount}
          </span>
        </div>

        <div style={{ display: 'flex', gap: 6, marginTop: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <input
            className="input"
            style={{ flex: 1, fontFamily: 'ui-monospace, monospace' }}
            readOnly
            value={showToken && token ? token : '••••••••••••••••••••••••••••'}
            aria-label="MCP Bearer Token"
          />
          <button type="button" className="btn-secondary" onClick={() => void handleReveal()}>
            {showToken ? <EyeOff size={13} /> : <Eye size={13} />}
            <span>{showToken ? 'Hide' : 'Reveal'}</span>
          </button>
          {showToken && token && (
            <button type="button" className="btn-secondary" onClick={() => void navigator.clipboard.writeText(token)}>
              <Copy size={13} />
              <span>Copy</span>
            </button>
          )}
          <button type="button" className="btn-secondary" onClick={() => void handleRotate()}>
            <RefreshCw size={13} />
            <span>Rotate Token</span>
          </button>
        </div>
        {error && <div className="inline-error">{error}</div>}
      </div>

      <div className="card-box">
        <span className="rail-section-label">
          <ShieldCheck size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
          Safety Boundary (Always Enforced)
        </span>
        <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
          <div>• <strong>Allowed:</strong> list/read/create/update songs, playlists, presentations, list templates/media/looks.</div>
          <div>• <strong>Blocked:</strong> going live, changing slides on screen, blanking/clearing outputs, running Actions, changing PINs/tokens, or reading arbitrary files.</div>
        </div>
      </div>

      <div className="card-box">
        <span className="rail-section-label">Ready Client Config Snippets</span>
        {(
          [
            ['Claude Code', snippets.claudeCode],
            ['Codex CLI (TOML)', snippets.codex],
            ['Gemini CLI', snippets.geminiCli],
          ] as const
        ).map(([name, body]) => (
          <div key={name} style={{ marginTop: 6 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <strong style={{ fontSize: 11.5 }}>{name}</strong>
              <button
                type="button"
                className="btn-secondary"
                style={{ height: 22, fontSize: 10.5, padding: '0 8px' }}
                onClick={() => void navigator.clipboard.writeText(body)}
              >
                <Copy size={11} /> Copy
              </button>
            </div>
            <pre
              style={{
                margin: 0,
                padding: 8,
                borderRadius: 6,
                background: '#111',
                border: '1px solid var(--border-subtle)',
                fontSize: 11,
                overflowX: 'auto',
              }}
            >
              {body}
            </pre>
          </div>
        ))}
      </div>

      <div className="card-box">
        <span className="rail-section-label">Recent Tool Activity ({status.auditLog.length})</span>
        {status.auditLog.length === 0 ? (
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>No MCP requests recorded yet.</span>
        ) : (
          <div style={{ maxHeight: 160, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
            {status.auditLog.map((entry) => (
              <div
                key={entry.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 11.5,
                  padding: '4px 8px',
                  borderRadius: 5,
                  background: '#151515',
                }}
              >
                <span>
                  <span style={{ color: entry.ok ? '#37b28e' : '#e05a47', fontWeight: 700 }}>{entry.toolName}</span>{' '}
                  <span style={{ color: 'var(--text-muted)' }}>{entry.summary}</span>
                </span>
                <span style={{ color: 'var(--text-muted)', fontSize: 10.5 }}>
                  {new Date(entry.timestamp).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
