import React from 'react';
import { FilePlus2, Monitor, Settings, Smartphone, Sparkles, Music2 } from 'lucide-react';
import { Logo } from './Logo';

interface TopBarProps {
  openOutputCount: number;
  hasLiveSlide: boolean;
  ipadServerRunning: boolean;
  ipadConnectedClients: number;
  onNewSong: () => void;
  onQuickImport: () => void;
  onOpenIpadChords: () => void;
  onOpenDisplay: () => void;
  onOpenSettings: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  openOutputCount,
  hasLiveSlide,
  ipadServerRunning,
  ipadConnectedClients,
  onNewSong,
  onQuickImport,
  onOpenIpadChords,
  onOpenDisplay,
  onOpenSettings,
}) => {
  return (
    <header className="topbar">
      <div className="topbar-left">
        <div className="brand">
          <Logo size={26} />
          <span className="brand-name">ChurchDesk</span>
          <span className="brand-badge">Phase 2</span>
        </div>

        <button type="button" className="nav-pill active" title="Song library, playlists, and slide console">
          <Music2 size={14} />
          <span>Show</span>
        </button>

        <button
          type="button"
          className="nav-pill"
          onClick={onQuickImport}
          title="Paste raw lyrics and auto-split into editable sections"
        >
          <Sparkles size={14} />
          <span>Quick Import</span>
        </button>

        <button
          type="button"
          className="nav-pill"
          onClick={onNewSong}
          title="Create a new song manually"
        >
          <FilePlus2 size={14} />
          <span>New Song</span>
        </button>
      </div>

      <div className="topbar-right">
        <div className="live-status-pill" title="Number of open projector or preview windows">
          <span className={`dot ${hasLiveSlide ? 'red' : openOutputCount > 0 ? 'green' : 'off'}`} />
          <span>
            {hasLiveSlide
              ? 'LIVE'
              : openOutputCount > 0
                ? `${openOutputCount} Output${openOutputCount > 1 ? 's' : ''} Open`
                : 'Ready'}
          </span>
        </div>

        <button
          type="button"
          className="btn-secondary"
          onClick={onOpenIpadChords}
          title="Share read-only live chord charts with iPads over local Wi-Fi or export offline songbooks"
        >
          {ipadServerRunning && <span className="dot green" />}
          <Smartphone size={14} />
          <span>
            iPad Chords{ipadServerRunning && ipadConnectedClients > 0 ? ` (${ipadConnectedClients})` : ''}
          </span>
        </button>

        <button type="button" className="btn-secondary" onClick={onOpenDisplay}>
          <Monitor size={14} />
          <span>Display</span>
        </button>

        <button type="button" className="btn-secondary" onClick={onOpenSettings}>
          <Settings size={14} />
          <span>Settings</span>
        </button>
      </div>
    </header>
  );
};
