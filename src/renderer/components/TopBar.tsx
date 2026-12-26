import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  FilePlus2,
  Film,
  Layers,
  LayoutTemplate,
  MessageSquare,
  Monitor,
  Music2,
  Presentation,
  Radio,
  Settings,
  Smartphone,
  Sparkles,
  Timer,
} from 'lucide-react';
import type { AudienceLook, LookSlots } from '@shared/looksActions';
import { Logo } from './Logo';

export type WorkspaceMode = 'show' | 'scripture' | 'presentations' | 'messages' | 'stage' | 'broadcast';

interface TopBarProps {
  workspace: WorkspaceMode;
  openOutputCount: number;
  hasLiveSlide: boolean;
  ipadServerRunning: boolean;
  ipadConnectedClients: number;
  remoteServerRunning: boolean;
  remoteConnectedClients: number;
  streamServerRunning: boolean;
  streamConnectedClients: number;
  updateReady?: boolean;
  looks: AudienceLook[];
  lookSlots: LookSlots;
  activeLookId: string;
  onSelectWorkspace: (mode: WorkspaceMode) => void;
  onSelectLook: (lookId: string) => void;
  onRecallLookSlot: (slotIndex: 0 | 1 | 2 | 3) => void;
  onOpenLooksModal: () => void;
  onNewSong: () => void;
  onQuickImport: () => void;
  onOpenTemplates: () => void;
  onOpenVideoStudio: () => void;
  onOpenIpadChords: () => void;
  onOpenRemote: () => void;
  onOpenDisplay: () => void;
  onOpenSettings: () => void;
}

const SLOT_LETTERS = ['A', 'B', 'C', 'D'] as const;

export const TopBar: React.FC<TopBarProps> = ({
  workspace,
  openOutputCount,
  hasLiveSlide,
  ipadServerRunning,
  ipadConnectedClients,
  remoteServerRunning,
  remoteConnectedClients,
  streamServerRunning,
  streamConnectedClients,
  updateReady = false,
  looks,
  lookSlots,
  activeLookId,
  onSelectWorkspace,
  onSelectLook,
  onRecallLookSlot,
  onOpenLooksModal,
  onNewSong,
  onQuickImport,
  onOpenTemplates,
  onOpenVideoStudio,
  onOpenIpadChords,
  onOpenRemote,
  onOpenDisplay,
  onOpenSettings,
}) => {
  const [looksMenuOpen, setLooksMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!looksMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setLooksMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onDocClick);
    return () => window.removeEventListener('mousedown', onDocClick);
  }, [looksMenuOpen]);

  const activeLook = looks.find((l) => l.id === activeLookId) || looks[0] || null;

  return (
    <header className="topbar">
      <div className="topbar-left">
        <div className="brand">
          <Logo size={24} />
          <span className="brand-name">ChurchDesk</span>
        </div>

        <button
          type="button"
          className={`nav-pill ${workspace === 'show' ? 'active' : ''}`}
          onClick={() => onSelectWorkspace('show')}
          title="Song library, playlists, and slide console (Ctrl+1)"
        >
          <Music2 size={13} />
          <span>Show</span>
        </button>

        <button
          type="button"
          className={`nav-pill ${workspace === 'scripture' ? 'active' : ''}`}
          onClick={() => onSelectWorkspace('scripture')}
          title="Bible search, passages, multilingual verses, and Bible file import (Ctrl+2)"
        >
          <BookOpen size={13} />
          <span>Scripture</span>
        </button>

        <button
          type="button"
          className={`nav-pill ${workspace === 'presentations' ? 'active' : ''}`}
          onClick={() => onSelectWorkspace('presentations')}
          title="Presentation decks, templates, looping slides, and .pptx/.odp/.pdf import (Ctrl+3)"
        >
          <Presentation size={13} />
          <span>Decks</span>
        </button>

        <button
          type="button"
          className={`nav-pill ${workspace === 'messages' ? 'active' : ''}`}
          onClick={() => onSelectWorkspace('messages')}
          title="Live audience/stream/stage messages with clock & timer tokens (Ctrl+4)"
        >
          <MessageSquare size={13} />
          <span>Messages</span>
        </button>

        <button
          type="button"
          className={`nav-pill ${workspace === 'stage' ? 'active' : ''}`}
          onClick={() => onSelectWorkspace('stage')}
          title="Stage confidence monitor, agenda timers, general timers, and stage messages (Ctrl+5)"
        >
          <Timer size={13} />
          <span>Stage</span>
        </button>

        <button
          type="button"
          className={`nav-pill ${workspace === 'broadcast' ? 'active' : ''}`}
          onClick={() => onSelectWorkspace('broadcast')}
          title="Broadcast lower thirds, speaker cards, OBS/vMix/Ecamm links, and NDI status (Ctrl+6)"
        >
          {streamServerRunning && (
            <span className={`dot ${streamConnectedClients > 0 ? 'red' : 'green'}`} />
          )}
          <Radio size={13} />
          <span>Broadcast</span>
          {streamServerRunning && streamConnectedClients > 0 && (
            <span className="cd-broadcast-count-pill">{streamConnectedClients}</span>
          )}
        </button>

        <button
          type="button"
          className="nav-pill topbar-icon-pill"
          onClick={onQuickImport}
          title="Quick Import: paste raw lyrics and auto-split into editable sections"
          aria-label="Quick Import lyrics"
        >
          <Sparkles size={13} />
        </button>

        <button
          type="button"
          className="nav-pill topbar-icon-pill"
          onClick={onNewSong}
          title="Create a new song manually"
          aria-label="New song"
        >
          <FilePlus2 size={13} />
        </button>

        <button
          type="button"
          className="nav-pill topbar-icon-pill"
          onClick={onOpenTemplates}
          title="Customize slide templates, fonts, colors, outlines, and plates"
          aria-label="Slide templates"
        >
          <LayoutTemplate size={13} />
        </button>

        <button
          type="button"
          className="nav-pill topbar-icon-pill"
          onClick={onOpenVideoStudio}
          title="Background Video Maker: create seamless looping videos locally"
          aria-label="Background Video Studio"
        >
          <Film size={13} />
        </button>
      </div>

      <div className="topbar-right">
        {/* Compact Audience Looks dropdown + A-D quick buttons */}
        <div className="cd-looks-cluster" ref={menuRef}>
          <div style={{ position: 'relative' }}>
            <button
              type="button"
              className="btn-secondary cd-looks-trigger"
              onClick={() => setLooksMenuOpen((v) => !v)}
              title="Switch active Audience Look"
            >
              <Layers size={13} />
              <span>{activeLook ? activeLook.name : 'Looks'}</span>
              <ChevronDown size={12} />
            </button>

            {looksMenuOpen && (
              <div className="cd-looks-menu" role="menu">
                {looks.map((look) => (
                  <button
                    key={look.id}
                    type="button"
                    role="menuitem"
                    className={`cd-looks-menu-item ${look.id === activeLookId ? 'active' : ''}`}
                    onClick={() => {
                      onSelectLook(look.id);
                      setLooksMenuOpen(false);
                    }}
                  >
                    <span>{look.name}</span>
                    {look.id === activeLookId && <span className="dot amber" />}
                  </button>
                ))}
                <div className="cd-looks-menu-sep" />
                <button
                  type="button"
                  role="menuitem"
                  className="cd-looks-menu-item edit"
                  onClick={() => {
                    setLooksMenuOpen(false);
                    onOpenLooksModal();
                  }}
                >
                  Edit Looks…
                </button>
              </div>
            )}
          </div>

          <div className="cd-look-slots" role="group" aria-label="Quick Look slots A to D">
            {SLOT_LETTERS.map((letter, idx) => {
              const slotLookId = lookSlots[idx];
              const slotLook = slotLookId ? looks.find((l) => l.id === slotLookId) : null;
              const isActive = Boolean(slotLookId && slotLookId === activeLookId);
              return (
                <button
                  key={letter}
                  type="button"
                  className={`cd-look-slot-btn ${isActive ? 'active' : ''}`}
                  disabled={!slotLook}
                  title={
                    slotLook
                      ? `Slot ${letter}: ${slotLook.name}`
                      : `Slot ${letter}: Unassigned (click Edit Looks…)`
                  }
                  onClick={() => onRecallLookSlot(idx as 0 | 1 | 2 | 3)}
                >
                  {letter}
                </button>
              );
            })}
          </div>
        </div>

        <div className="live-status-pill" title="Number of open projector or preview windows">
          <span className={`dot ${hasLiveSlide ? 'red' : openOutputCount > 0 ? 'green' : 'off'}`} />
          <span>
            {hasLiveSlide
              ? 'LIVE'
              : openOutputCount > 0
                ? `${openOutputCount}`
                : 'Ready'}
          </span>
        </div>

        <button
          type="button"
          className="btn-secondary topbar-compact-btn"
          onClick={onOpenIpadChords}
          title="Share read-only live chord charts with iPads over local Wi-Fi or export offline songbooks"
        >
          {ipadServerRunning && <span className="dot green" />}
          <Smartphone size={13} />
          <span>
            iPad{ipadServerRunning && ipadConnectedClients > 0 ? ` (${ipadConnectedClients})` : ''}
          </span>
        </button>

        <button
          type="button"
          className="btn-secondary topbar-compact-btn"
          onClick={onOpenRemote}
          title="Open PIN-protected operator Phone Remote over local Wi-Fi"
        >
          {remoteServerRunning && <span className="dot green" />}
          <Radio size={13} />
          <span>
            Remote{remoteServerRunning && remoteConnectedClients > 0 ? ` (${remoteConnectedClients})` : ''}
          </span>
        </button>

        <button
          type="button"
          className="btn-secondary topbar-compact-btn"
          onClick={onOpenDisplay}
          title="Display Manager: connect 4+ screens and Test Patterns"
        >
          <Monitor size={13} />
          <span>Display</span>
        </button>

        <button
          type="button"
          className="btn-secondary topbar-compact-btn"
          onClick={onOpenSettings}
          title={updateReady ? 'Settings (Update ready to install!)' : 'Settings'}
          aria-label="Settings"
        >
          {updateReady && <span className="dot amber" />}
          <Settings size={13} />
        </button>
      </div>
    </header>
  );
};
