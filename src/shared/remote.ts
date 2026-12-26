import type { IpadInterfaceInfo } from './types';

export const DEFAULT_REMOTE_PORT = 41702;

export type RemoteCommand =
  | { type: 'prev-slide' }
  | { type: 'next-slide' }
  | { type: 'goto-slide'; index: number }
  | { type: 'clear-lyrics' }
  | { type: 'clear-everything' }
  | { type: 'toggle-blank'; target: 'audience' | 'stream' | 'stage' }
  | { type: 'recall-look'; slotIndex: 0 | 1 | 2 | 3 }
  | { type: 'timer-action'; action: 'start' | 'pause' | 'reset' | 'minus-1m' | 'plus-1m' }
  | { type: 'stage-message'; text: string; clear?: boolean }
  | { type: 'select-playlist-item'; playlistId: string; itemId: string };

export interface RemoteLiveSnapshot {
  songId: string | null;
  songTitle: string;
  activeSlideIndex: number | null;
  totalSlides: number;
  currentLabel: string;
  currentText: string;
  nextText: string;
  cleared: boolean;
  outputs: Array<{
    id: string;
    name: string;
    category: 'AUDIENCE' | 'STREAM' | 'STAGE';
    blanked: boolean;
  }>;
  timerLabel: string;
  timerRemainingSec: number;
  timerRunning: boolean;
  activeLookId: string;
  lookSlots: Array<{ slot: 'A' | 'B' | 'C' | 'D'; lookId: string | null; name: string }>;
  playlistName: string;
  playlistItems: Array<{ id: string; songId: string; title: string; active: boolean }>;
  slideLabels: Array<{ index: number; label: string; preview: string }>;
  updatedAt: number;
}

export interface RemoteServerStatus {
  running: boolean;
  host: string;
  port: number;
  url: string | null;
  qrDataUrl: string | null;
  connectedClients: number;
  hasPin: boolean;
  interfaces: IpadInterfaceInfo[];
  lastError: string | null;
}

export function validateRemoteCommand(raw: unknown): RemoteCommand | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  switch (r.type) {
    case 'prev-slide':
    case 'next-slide':
    case 'clear-lyrics':
    case 'clear-everything':
      return { type: r.type };
    case 'goto-slide':
      if (typeof r.index === 'number' && Number.isInteger(r.index) && r.index >= 0 && r.index <= 500) {
        return { type: 'goto-slide', index: r.index };
      }
      return null;
    case 'toggle-blank':
      if (r.target === 'audience' || r.target === 'stream' || r.target === 'stage') {
        return { type: 'toggle-blank', target: r.target };
      }
      return null;
    case 'recall-look':
      if (r.slotIndex === 0 || r.slotIndex === 1 || r.slotIndex === 2 || r.slotIndex === 3) {
        return { type: 'recall-look', slotIndex: r.slotIndex };
      }
      return null;
    case 'timer-action':
      if (
        r.action === 'start' ||
        r.action === 'pause' ||
        r.action === 'reset' ||
        r.action === 'minus-1m' ||
        r.action === 'plus-1m'
      ) {
        return { type: 'timer-action', action: r.action };
      }
      return null;
    case 'stage-message': {
      const text = typeof r.text === 'string' ? r.text.slice(0, 300) : '';
      return { type: 'stage-message', text, clear: r.clear === true };
    }
    case 'select-playlist-item': {
      const playlistId = typeof r.playlistId === 'string' ? r.playlistId.trim().slice(0, 100) : '';
      const itemId = typeof r.itemId === 'string' ? r.itemId.trim().slice(0, 100) : '';
      if (!playlistId || !itemId) return null;
      return { type: 'select-playlist-item', playlistId, itemId };
    }
    default:
      return null;
  }
}
