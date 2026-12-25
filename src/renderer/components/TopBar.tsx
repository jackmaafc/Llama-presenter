import React from 'react';
import { BookOpen, FilePlus2, LayoutTemplate, Monitor, Music2, Settings, Smartphone, Sparkles } from 'lucide-react';
import { Logo } from './Logo';

export type WorkspaceMode = 'show' | 'scripture';

interface TopBarProps {
  workspace: WorkspaceMode;
  openOutputCount: number;
  hasLiveSlide: boolean;
  ipadServerRunning: boolean;
  ipadConnectedClients: number;
  onSelectWorkspace: (mode: WorkspaceMode) => void;
  onNewSong: () => void;
  onQuickImport: () => void;
  onOpenTemplates: () => void;
  onOpenIpadChords: () => void;
  onOpenDisplay: () => void;
  onOpenSettings: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  workspace,
  openOutputCount,
  hasLiveSlide,
  ipadServerRunning,
  ipadConnectedClients,
  onSelectWorkspace,
  onNewSong,
  onQuickImport,
  onOpenTemplates,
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
          <span className="brand-badge">Phase 4</span>
        </div>

        <button
          type="button"
          className={`nav-pill ${workspace === 'show' ? 'active' : ''}`}
          onClick={() => onSelectWorkspace('show')}
          title="Song library, playlists, and slide console"
        >
          <Music2 size={14} />
          <span>Show</span>
        </button>

        <button
          type="button"
          className={`nav-pill ${workspace === 'scripture' ? 'active' : ''}`}
          onClick={() => onSelectWorkspace('scripture')}
          title="Bible search, passages, multilingual verses, and Bible file import"
        >
          <BookOpen size={14} />
          <span>Scripture</span>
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

        <button
          type="button"
          className="nav-pill"
          onClick={onOpenTemplates}
          title="Customize slide templates, fonts, colors, outlines, and plates"
        >
          <LayoutTemplate size={14} />
          <span>Templates</span>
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
