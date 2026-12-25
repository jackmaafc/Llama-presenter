import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileText,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Square,
  Play,
  Trash2,
  X,
} from 'lucide-react';
import type {
  IpadExportResult,
  IpadOfflineScope,
  IpadServerStatus,
  Playlist,
  Song,
} from '@shared/types';

interface IpadChordModalProps {
  status: IpadServerStatus;
  configuredPort: number;
  selectedSong: Song | null;
  activePlaylist: Playlist | null;
  totalSongs: number;
  onClose: () => void;
  onStart: (host: string, port: number) => Promise<void>;
  onStop: () => Promise<void>;
  onSetPin: (pin: string) => Promise<void>;
  onGeneratePin: () => Promise<string | null>;
  onClearPin: () => Promise<void>;
  onExportPdf: (scope: IpadOfflineScope) => Promise<IpadExportResult | null>;
  onExportOfflineHtml: (scope: IpadOfflineScope) => Promise<IpadExportResult | null>;
  onRefreshStatus: () => Promise<void>;
}

export const IpadChordModal: React.FC<IpadChordModalProps> = ({
  status,
  configuredPort,
  selectedSong,
  activePlaylist,
  totalSongs,
  onClose,
  onStart,
  onStop,
  onSetPin,
  onGeneratePin,
  onClearPin,
  onExportPdf,
  onExportOfflineHtml,
  onRefreshStatus,
}) => {
  const [selectedHost, setSelectedHost] = useState<string>(status.host || '0.0.0.0');
  const [portInput, setPortInput] = useState<string>(String(status.port || configuredPort || 41700));
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [generatedPinOnce, setGeneratedPinOnce] = useState<string | null>(null);
  const [exportScope, setExportScope] = useState<IpadOfflineScope>(
    activePlaylist ? 'active-playlist' : 'full-library',
  );
  const [exportNotice, setExportNotice] = useState<{ text: string; warnings: string[] } | null>(null);

  const handleToggleServer = async () => {
    setBusy(true);
    try {
      if (status.running) {
        await onStop();
      } else {
        const parsedPort = Number(portInput.trim());
        await onStart(selectedHost, Number.isFinite(parsedPort) ? parsedPort : configuredPort);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCopyUrl = async () => {
    if (!status.url) return;
    try {
      await navigator.clipboard.writeText(status.url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API fallback ignored if unavailable
    }
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError(null);
    setGeneratedPinOnce(null);
    const trimmed = pinInput.trim();
    if (!/^[0-9]{4,8}$/.test(trimmed)) {
      setPinError('Please enter 4 to 8 digits (numbers 0–9 only).');
      return;
    }
    setBusy(true);
    try {
      await onSetPin(trimmed);
      setPinInput('');
    } catch (err) {
      setPinError(err instanceof Error ? err.message : 'Could not save PIN.');
    } finally {
      setBusy(false);
    }
  };

  const handleGeneratePin = async () => {
    setPinError(null);
    setBusy(true);
    try {
      const pin = await onGeneratePin();
      if (pin) {
        setGeneratedPinOnce(pin);
        setPinInput('');
      }
    } catch (err) {
      setPinError(err instanceof Error ? err.message : 'Could not generate PIN.');
    } finally {
      setBusy(false);
    }
  };

  const handleClearPin = async () => {
    if (!window.confirm('Remove the iPad PIN? Anyone on the same Wi-Fi will be able to open the read-only chord view.')) {
      return;
    }
    setPinError(null);
    setGeneratedPinOnce(null);
    setBusy(true);
    try {
      await onClearPin();
    } finally {
      setBusy(false);
    }
  };

  const handlePdfExport = async () => {
    setExportNotice(null);
    setBusy(true);
    try {
      const res = await onExportPdf(exportScope);
      if (res) {
        setExportNotice({
          text: `Saved PDF with ${res.songCount} song${res.songCount === 1 ? '' : 's'}.`,
          warnings: res.warnings,
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleHtmlExport = async () => {
    setExportNotice(null);
    setBusy(true);
    try {
      const res = await onExportOfflineHtml(exportScope);
      if (res) {
        setExportNotice({
          text: `Saved Offline HTML Songbook with ${res.songCount} song${res.songCount === 1 ? '' : 's'}. Works with Tamil, Malayalam, Hindi, and transpose offline.`,
          warnings: res.warnings,
        });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="iPad Chord View & Offline Export">
      <div className="modal-dialog wide">
        <div className="modal-header">
          <div className="row-wrap" style={{ gap: 10 }}>
            <Smartphone size={18} color="var(--accent)" />
            <div>
              <h2 className="modal-title">iPad Chord View &amp; Offline Songbooks</h2>
              <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                Read-only local Wi-Fi chord charts for musicians — iPads can never change the projector screen.
              </span>
            </div>
          </div>
          <div className="row-wrap">
            <button type="button" className="btn-secondary" onClick={() => void onRefreshStatus()}>
              <RefreshCw size={13} />
              <span>Refresh</span>
            </button>
            <button type="button" className="btn-icon" onClick={onClose} aria-label="Close">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="modal-body">
          <div className="ipad-modal-grid">
            {/* Left column: Wi-Fi Server & QR Code */}
            <div className="card-box">
              <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
                <span className="rail-section-label">Local Wi-Fi Server</span>
                <span className="live-status-pill">
                  <span className={`dot ${status.running ? 'green' : 'off'}`} />
                  <span>
                    {status.running
                      ? `Running · ${status.connectedClients} iPad${status.connectedClients === 1 ? '' : 's'} connected`
                      : 'Stopped'}
                  </span>
                </span>
              </div>

              <div className="ipad-iface-row">
                <div className="field">
                  <label htmlFor="ipad-iface">Network Interface</label>
                  <select
                    id="ipad-iface"
                    className="select"
                    value={selectedHost}
                    disabled={status.running}
                    onChange={(e) => setSelectedHost(e.target.value)}
                  >
                    <option value="0.0.0.0">All Wi-Fi / LAN (Recommended)</option>
                    {status.interfaces.map((iface) => (
                      <option key={`${iface.name}-${iface.address}`} value={iface.address}>
                        {iface.name} — {iface.address}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="ipad-port">Port</label>
                  <input
                    id="ipad-port"
                    className="input"
                    type="number"
                    min={1024}
                    max={65535}
                    disabled={status.running}
                    value={portInput}
                    onChange={(e) => setPortInput(e.target.value)}
                  />
                </div>
              </div>

              <button
                type="button"
                className={status.running ? 'btn-danger' : 'btn-accent'}
                disabled={busy}
                onClick={() => void handleToggleServer()}
                style={{ justifyContent: 'center', height: 36 }}
              >
                {status.running ? <Square size={14} /> : <Play size={14} />}
                <span>{status.running ? 'Stop iPad Server' : 'Start iPad Server'}</span>
              </button>

              {status.lastError && (
                <div className="ipad-warning-box">{status.lastError}</div>
              )}

              {status.running && status.url ? (
                <div className="ipad-qr-section">
                  {status.qrDataUrl && (
                    <img
                      src={status.qrDataUrl}
                      alt={`QR code for ${status.url}`}
                      className="ipad-qr-img"
                    />
                  )}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 1, minWidth: 180 }}>
                    <span className="rail-section-label">Scan with iPad Camera</span>
                    <div className="ipad-url-row">
                      <code className="ipad-url-code">{status.url}</code>
                      <button type="button" className="btn-secondary" onClick={() => void handleCopyUrl()}>
                        {copied ? <Check size={13} /> : <Copy size={13} />}
                        <span>{copied ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                    <p style={{ margin: 0, fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                      Keep your iPad and this computer on the same church Wi-Fi or phone hotspot.
                      In Safari, tap <strong>Share → Add to Home Screen</strong> so it works like an app.
                    </p>
                  </div>
                </div>
              ) : (
                <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.45 }}>
                  Click <strong>Start iPad Server</strong> to generate a scannable QR code and share live chord charts with your band.
                </p>
              )}
            </div>

            {/* Right column: PIN Security & Option C Offline Exports */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="card-box">
                <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
                  <div className="row-wrap" style={{ gap: 6 }}>
                    <KeyRound size={14} color="var(--accent)" />
                    <span className="rail-section-label">Musician PIN Security</span>
                  </div>
                  <span className="live-status-pill">
                    <ShieldCheck size={12} color={status.hasPin ? 'var(--live-green)' : 'var(--text-muted)'} />
                    <span>{status.hasPin ? 'PIN Enabled' : 'No PIN (Open LAN)'}</span>
                  </span>
                </div>

                <form onSubmit={(e) => void handleSavePin(e)} className="row-wrap" style={{ gap: 8 }}>
                  <input
                    className="input"
                    type="password"
                    inputMode="numeric"
                    maxLength={8}
                    placeholder="4–8 digit PIN"
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value.replace(/[^0-9]/g, ''))}
                    style={{ flex: 1, minWidth: 130, letterSpacing: '0.15em' }}
                  />
                  <button type="submit" className="btn-secondary" disabled={busy}>
                    Save PIN
                  </button>
                  <button
                    type="button"
                    className="btn-accent"
                    disabled={busy}
                    onClick={() => void handleGeneratePin()}
                  >
                    Generate Random 6-Digit PIN
                  </button>
                </form>

                {generatedPinOnce && (
                  <div className="ipad-pin-once">
                    <div>
                      <strong style={{ color: 'var(--accent)' }}>New PIN (shown once):</strong>{' '}
                      <code style={{ fontSize: 16, fontWeight: 700, letterSpacing: '0.2em' }}>
                        {generatedPinOnce}
                      </code>
                    </div>
                    <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                      Share this with your musicians now — ChurchDesk stores only an encrypted hash, never the PIN text.
                    </span>
                  </div>
                )}

                {pinError && <div className="ipad-warning-box">{pinError}</div>}

                <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
                  <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    Wrong PIN attempts are limited to 5 tries per 15 minutes per device.
                  </span>
                  {status.hasPin && (
                    <button type="button" className="btn-danger" disabled={busy} onClick={() => void handleClearPin()}>
                      <Trash2 size={12} />
                      <span>Remove PIN</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="card-box">
                <div className="row-wrap" style={{ gap: 6 }}>
                  <Download size={14} color="var(--accent)" />
                  <span className="rail-section-label">Option C — Offline Exports (No Wi-Fi Needed)</span>
                </div>

                <div className="field">
                  <label htmlFor="ipad-export-scope">What to export</label>
                  <select
                    id="ipad-export-scope"
                    className="select"
                    value={exportScope}
                    onChange={(e) => setExportScope(e.target.value as IpadOfflineScope)}
                  >
                    <option value="current-song" disabled={!selectedSong}>
                      Current Song {selectedSong ? `(${selectedSong.title})` : '(none selected)'}
                    </option>
                    <option value="active-playlist" disabled={!activePlaylist}>
                      Active Playlist {activePlaylist ? `(${activePlaylist.name})` : '(none selected)'}
                    </option>
                    <option value="full-library">Full Library ({totalSongs} songs)</option>
                  </select>
                </div>

                <div className="row-wrap" style={{ gap: 8 }}>
                  <button
                    type="button"
                    className="btn-accent"
                    disabled={busy}
                    onClick={() => void handleHtmlExport()}
                  >
                    <Download size={13} />
                    <span>Export Offline HTML Songbook</span>
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={busy}
                    onClick={() => void handlePdfExport()}
                  >
                    <FileText size={13} />
                    <span>Export Chord PDF</span>
                  </button>
                </div>

                {exportNotice && (
                  <div className="ipad-export-notice">
                    <strong>{exportNotice.text}</strong>
                    {exportNotice.warnings.map((w, idx) => (
                      <p key={idx} style={{ margin: '4px 0 0', fontSize: 11, color: '#ffe3a3' }}>
                        {w}
                      </p>
                    ))}
                  </div>
                )}

                <span style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.4 }}>
                  For Tamil, Malayalam, or Hindi lyrics, choose <strong>Offline HTML Songbook</strong> (full Unicode &amp; live transpose in one file).
                  Printable <strong>Chord PDF</strong> is best for English/Latin chord sheets.
                </span>
              </div>
            </div>
          </div>

          <div className="card-box">
            <span className="rail-section-label">Plain-Language Musician Guide</span>
            <div className="ipad-tips-grid">
              <div>
                <strong>Sync ON vs Sync OFF</strong>
                <p>
                  When <em>Sync ON</em> is green, each iPad follows the live song and highlights the exact section on screen.
                  Tap <em>Sync OFF</em> (or pick any song) to browse freely; tap <em>Back to Live</em> anytime to rejoin instantly.
                </p>
              </div>
              <div>
                <strong>Wi-Fi Drops &amp; Offline Mode</strong>
                <p>
                  On the iPad, tap <em>Refresh Offline Copy</em> before service. If Wi-Fi drops, the iPad keeps showing charts with an amber banner and reconnects automatically.
                </p>
              </div>
              <div>
                <strong>Cloud Backup Tip</strong>
                <p>
                  Open <em>Settings → Library Folder</em> and pick a folder inside OneDrive, Google Drive, or iCloud Drive to keep your songs backed up safely across computers.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            Transpose, text size, chords toggle, and language picker save separately on each iPad.
          </span>
          <button type="button" className="btn-accent" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
