import React, { useState } from 'react';
import { Copy, KeyRound, Play, RefreshCw, Smartphone, Square, Trash2, X } from 'lucide-react';
import type { RemoteServerStatus } from '@shared/remote';
import { getApi } from '../utils/api';

interface PhoneRemoteModalProps {
  status: RemoteServerStatus;
  onStatusChange: (status: RemoteServerStatus) => void;
  onClose: () => void;
}

export const PhoneRemoteModal: React.FC<PhoneRemoteModalProps> = ({
  status,
  onStatusChange,
  onClose,
}) => {
  const [port, setPort] = useState(String(status.port || 41702));
  const [pinInput, setPinInput] = useState('');
  const [generatedPin, setGeneratedPin] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleToggleServer = async () => {
    setError(null);
    setBusy(true);
    try {
      if (status.running) {
        const res = await getApi().stopRemoteServer();
        if (res.ok && res.data) onStatusChange(res.data);
        else setError(res.error || 'Could not stop Phone Remote.');
      } else {
        const res = await getApi().startRemoteServer({ port: Number(port) || 41702 });
        if (res.ok && res.data) onStatusChange(res.data);
        else setError(res.error || 'Could not start Phone Remote.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSavePin = async () => {
    setError(null);
    setGeneratedPin(null);
    const res = await getApi().setRemotePin({ pin: pinInput });
    if (!res.ok) {
      setError(res.error || 'Invalid PIN.');
      return;
    }
    setPinInput('');
    const s = await getApi().getRemoteStatus();
    if (s.ok && s.data) onStatusChange(s.data);
  };

  const handleRandomPin = async () => {
    setError(null);
    const res = await getApi().setRemotePin({ generateRandom: true });
    if (!res.ok || !res.data) {
      setError(res.error || 'Could not generate PIN.');
      return;
    }
    setGeneratedPin(res.data.generatedPin || null);
    const s = await getApi().getRemoteStatus();
    if (s.ok && s.data) onStatusChange(s.data);
  };

  const handleClearPin = async () => {
    setGeneratedPin(null);
    await getApi().clearRemotePin();
    const s = await getApi().getRemoteStatus();
    if (s.ok && s.data) onStatusChange(s.data);
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Phone Remote Control">
      <div className="modal-dialog">
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Smartphone size={18} color="var(--accent)" />
            <h2 className="modal-title">Phone Remote Control</h2>
          </div>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="card-box">
            <span style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Operator remote on local Wi-Fi allowing slide navigation, blanking, timers, Looks A–D,
              and private stage messages. Uses a <strong>completely separate PIN, session cookie, and port</strong>{' '}
              from the read-only iPad Chord View.
            </span>
          </div>

          <div className="card-box">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <div>
                <span className="rail-section-label">Server Status</span>
                <div style={{ fontSize: 13, marginTop: 2 }}>
                  <span className={`dot ${status.running ? 'green' : 'off'}`} />{' '}
                  {status.running ? `Running · ${status.connectedClients} device(s) connected` : 'Stopped'}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <input
                  className="input"
                  style={{ width: 84 }}
                  value={port}
                  onChange={(e) => setPort(e.target.value)}
                  disabled={status.running}
                  aria-label="Remote port"
                />
                <button
                  type="button"
                  className={status.running ? 'btn-secondary' : 'btn-accent'}
                  onClick={() => void handleToggleServer()}
                  disabled={busy}
                >
                  {status.running ? <Square size={12} /> : <Play size={12} />}
                  <span>{status.running ? 'Stop' : 'Start'}</span>
                </button>
              </div>
            </div>

            {status.running && status.url && (
              <div style={{ display: 'flex', gap: 14, alignItems: 'center', marginTop: 10 }}>
                {status.qrDataUrl && (
                  <img
                    src={status.qrDataUrl}
                    alt="QR code for Phone Remote"
                    style={{ width: 128, height: 128, borderRadius: 8, background: '#fdf7e8', padding: 4 }}
                  />
                )}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Open on your phone (same Wi-Fi):</div>
                  <code style={{ fontSize: 13.5, color: 'var(--accent)' }}>{status.url}</code>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ height: 28, fontSize: 11.5, width: 'fit-content' }}
                    onClick={() => void navigator.clipboard.writeText(status.url || '')}
                  >
                    <Copy size={12} />
                    <span>Copy Address</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="card-box">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="rail-section-label">
                <KeyRound size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                Remote Control PIN ({status.hasPin ? 'Configured' : 'Required to unlock'})
              </span>
              {status.hasPin && (
                <button type="button" className="btn-secondary" style={{ height: 26, fontSize: 11 }} onClick={() => void handleClearPin()}>
                  <Trash2 size={11} />
                  <span>Clear PIN</span>
                </button>
              )}
            </div>

            <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
              <input
                className="input"
                type="password"
                inputMode="numeric"
                maxLength={8}
                placeholder="4–8 digit PIN"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
              />
              <button type="button" className="btn-accent" onClick={() => void handleSavePin()}>
                Save PIN
              </button>
              <button type="button" className="btn-secondary" onClick={() => void handleRandomPin()}>
                <RefreshCw size={12} />
                <span>Random</span>
              </button>
            </div>

            {generatedPin && (
              <div style={{ fontSize: 12.5, color: 'var(--accent)', marginTop: 6 }}>
                Generated PIN (shown once): <strong>{generatedPin}</strong>
              </div>
            )}
            {error && <div className="inline-error">{error}</div>}
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn-accent" onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  );
};
