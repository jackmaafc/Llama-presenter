import { createDefaultAudioRoutingSettings } from './audio';
import {
  createDefaultLowerThirdConfig,
  createDefaultSpeakerCards,
  createDefaultStreamServerSettings,
  DEFAULT_STREAM_PORT,
} from './lowerThirds';
import { createDefaultMcpSettings, DEFAULT_MCP_PORT } from './mcp';
import { DEFAULT_REMOTE_PORT } from './remote';
import { createDefaultShortcutMap } from './shortcuts';
import {
  DEFAULT_LYRIC_TRANSITION,
  DEFAULT_MEDIA_TRANSITION,
  DEFAULT_TRANSITION_FAVORITES,
} from './transitions';
import type { AppSettings, LanguagePack, OutputConfig, SongGroup } from './types';

export const APP_VERSION = '0.8.0';
export const SCHEMA_VERSION = 1;
export const MAX_BACKUPS_DEFAULT = 10;
export const DEFAULT_IPAD_PORT = 41700;
export { DEFAULT_MCP_PORT, DEFAULT_REMOTE_PORT, DEFAULT_STREAM_PORT };

export const SECTION_TYPES = [
  'verse',
  'chorus',
  'prechorus',
  'bridge',
  'tag',
  'intro',
  'interlude',
  'vamp',
  'turnaround',
  'ending',
  'outro',
  'blank',
] as const;

export const DEFAULT_LANGUAGES: LanguagePack[] = [
  {
    code: 'en',
    label: 'English',
    nativeLabel: 'English',
    fontFamily: '"Noto Sans", sans-serif',
    isDefault: true,
  },
  {
    code: 'ta',
    label: 'Tamil',
    nativeLabel: 'தமிழ்',
    fontFamily: '"Noto Sans Tamil", "Noto Sans", sans-serif',
    isDefault: true,
  },
  {
    code: 'ml',
    label: 'Malayalam',
    nativeLabel: 'മലയാളം',
    fontFamily: '"Noto Sans Malayalam", "Noto Sans", sans-serif',
    isDefault: true,
  },
  {
    code: 'hi',
    label: 'Hindi',
    nativeLabel: 'हिन्दी',
    fontFamily: '"Noto Sans Devanagari", "Noto Sans", sans-serif',
    isDefault: true,
  },
];

/**
 * 19 default song section groups matching verified Phase 0 FEATURES.md inventory.
 */
export const DEFAULT_SONG_GROUPS: SongGroup[] = [
  { id: 'verse', name: 'Verse', hotkey: 'V', color: '#4B89DC', type: 'verse' },
  { id: 'verse-1', name: 'Verse 1', hotkey: '1', color: '#4B89DC', type: 'verse' },
  { id: 'verse-2', name: 'Verse 2', hotkey: '2', color: '#3B78CC', type: 'verse' },
  { id: 'verse-3', name: 'Verse 3', hotkey: '3', color: '#2F68B8', type: 'verse' },
  { id: 'verse-4', name: 'Verse 4', hotkey: '4', color: '#2558A0', type: 'verse' },
  { id: 'chorus', name: 'Chorus', hotkey: 'C', color: '#E05A47', type: 'chorus' },
  { id: 'chorus-1', name: 'Chorus 1', hotkey: '5', color: '#E05A47', type: 'chorus' },
  { id: 'chorus-2', name: 'Chorus 2', hotkey: '6', color: '#C94836', type: 'chorus' },
  { id: 'prechorus', name: 'PreChorus', hotkey: 'P', color: '#F5A524', type: 'prechorus' },
  { id: 'bridge', name: 'Bridge', hotkey: 'B', color: '#8E6CD9', type: 'bridge' },
  { id: 'bridge-2', name: 'Bridge 2', hotkey: '7', color: '#7854C4', type: 'bridge' },
  { id: 'tag', name: 'Tag', hotkey: 'T', color: '#37B28E', type: 'tag' },
  { id: 'intro', name: 'Intro', hotkey: 'I', color: '#5D6B7E', type: 'intro' },
  { id: 'interlude', name: 'Interlude', hotkey: 'N', color: '#6E7F91', type: 'interlude' },
  { id: 'vamp', name: 'Vamp', hotkey: 'M', color: '#D47B48', type: 'vamp' },
  { id: 'turnaround', name: 'Turnaround', hotkey: 'U', color: '#A38B4D', type: 'turnaround' },
  { id: 'ending', name: 'Ending', hotkey: 'E', color: '#628B6D', type: 'ending' },
  { id: 'outro', name: 'Outro', hotkey: 'O', color: '#4E6E58', type: 'outro' },
  { id: 'blank', name: 'Blank', hotkey: 'X', color: '#3D3D3D', type: 'blank' },
];

export const DEFAULT_OUTPUTS: OutputConfig[] = [
  {
    id: 'audience',
    name: 'Audience',
    category: 'AUDIENCE',
    enabled: true,
    blanked: false,
    displayId: null,
    languages: ['en'],
    showChords: false,
    fontScale: 1.0,
    backgroundColor: '#0D0D10',
    textAlign: 'center',
  },
  {
    id: 'stream',
    name: 'Stream',
    category: 'STREAM',
    enabled: true,
    blanked: false,
    displayId: null,
    languages: ['en'],
    showChords: false,
    fontScale: 0.9,
    backgroundColor: '#0A0A0D',
    textAlign: 'center',
  },
  {
    id: 'stage',
    name: 'Stage',
    category: 'STAGE',
    enabled: true,
    blanked: false,
    displayId: null,
    languages: ['en'],
    showChords: true,
    fontScale: 0.95,
    backgroundColor: '#0A101C',
    textAlign: 'left',
  },
];

export function createDefaultSettings(libraryPath: string): AppSettings {
  return {
    schemaVersion: SCHEMA_VERSION,
    libraryPath,
    languages: DEFAULT_LANGUAGES.map((l) => ({ ...l })),
    groups: DEFAULT_SONG_GROUPS.map((g) => ({ ...g })),
    outputs: DEFAULT_OUTPUTS.map((o) => ({ ...o, languages: [...o.languages] })),
    autoBackupEnabled: true,
    maxBackups: MAX_BACKUPS_DEFAULT,
    defaultPreviewOutputId: 'audience',
    leftRailCollapsed: false,
    ipadServerPort: DEFAULT_IPAD_PORT,
    ipadPinHash: null,
    defaultLyricTransition: { ...DEFAULT_LYRIC_TRANSITION },
    defaultMediaTransition: { ...DEFAULT_MEDIA_TRANSITION },
    transitionFavorites: DEFAULT_TRANSITION_FAVORITES.map((f) => ({ ...f })),
    mediaTrayCollapsed: false,
    mediaCardSize: 160,
    lowerThird: createDefaultLowerThirdConfig(),
    speakerCards: createDefaultSpeakerCards(),
    streamServer: createDefaultStreamServerSettings(),
    audio: createDefaultAudioRoutingSettings(),
    remoteServerPort: DEFAULT_REMOTE_PORT,
    remotePinHash: null,
    mcp: createDefaultMcpSettings(),
    shortcuts: createDefaultShortcutMap(),
    onboardingCompleted: false,
  };
}

export function getGroupColor(groups: SongGroup[], label: string, type: string): string {
  const normLabel = label.trim().toLowerCase();
  const byName = groups.find((g) => g.name.trim().toLowerCase() === normLabel);
  if (byName) return byName.color;
  const byType = groups.find((g) => g.type === type);
  if (byType) return byType.color;
  return '#4B89DC';
}

export function getLanguageFontStack(languages: LanguagePack[], code: string): string {
  const found = languages.find((l) => l.code.toLowerCase() === code.toLowerCase());
  if (found && found.fontFamily.trim()) {
    return found.fontFamily;
  }
  return '"Noto Sans", "Noto Sans Tamil", "Noto Sans Malayalam", "Noto Sans Devanagari", sans-serif';
}
