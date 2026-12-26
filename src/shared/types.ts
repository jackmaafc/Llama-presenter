export type SectionType =
  | 'verse'
  | 'chorus'
  | 'prechorus'
  | 'bridge'
  | 'tag'
  | 'intro'
  | 'interlude'
  | 'vamp'
  | 'turnaround'
  | 'ending'
  | 'outro'
  | 'blank';

export interface SongSection {
  /** Fixed section identifier (e.g. "v1", "c1", "b1") shared across all languages */
  id: string;
  /** ChordPro section type */
  type: SectionType;
  /** Human-readable label shown on slide cards (e.g. "Verse 1", "Chorus") */
  label: string;
  /** Default/primary language code (typically "en") */
  defaultLang: string;
  /** Map from language code (e.g. "en", "ta", "ml", "hi") to raw ChordPro lyric lines (with optional inline [Chords]) */
  lyricsByLang: Record<string, string>;
}

export interface Song {
  /** Stable filename stem (without .cho), e.g. "amazing-grace" */
  id: string;
  /** Filename inside songs/ (e.g. "amazing-grace.cho") */
  filename: string;
  title: string;
  altTitles: string[];
  artist: string;
  copyright: string;
  key: string;
  tempo: string;
  /** Sequence of section IDs to display, e.g. ["v1", "c1", "v2", "c1"] */
  sectionOrder: string[];
  /** Private operator notes (never shown on audience projector) */
  notes: string;
  /** Primary song language code */
  primaryLang: string;
  /** Optional per-song slide template override ID */
  templateId?: string;
  /** Optional per-song lyric transition override */
  transition?: import('./transitions').TransitionSettings | null;
  /** Unique section definitions keyed logically by section.id */
  sections: SongSection[];
  /** Raw UTF-8 ChordPro file timestamp */
  updatedAt: string;
}

export interface SongSummary {
  id: string;
  filename: string;
  title: string;
  altTitles: string[];
  artist: string;
  key: string;
  languages: string[];
  sectionCount: number;
  updatedAt: string;
}

export interface SongSlide {
  /** Unique key combining position and section ID, e.g. "0:v1" */
  slideKey: string;
  /** Index inside expanded arrangement */
  index: number;
  sectionId: string;
  type: SectionType;
  label: string;
  lyricsByLang: Record<string, string>;
  /** Optional Scripture reference caption (e.g. "John 3:16 (KJV Sample)") */
  reference?: string;
  /** Phase 7: Optional presentation slide metadata when presenting a PresentationDeck */
  presentationMeta?: {
    deckId: string;
    deckTitle: string;
    slideTitle: string;
    backgroundColor?: string;
    textColor?: string;
    backgroundMediaUrl?: string | null;
    showOnStream?: boolean;
  };
}

export interface SongGroup {
  id: string;
  name: string;
  hotkey: string;
  color: string;
  type: SectionType;
}

export interface LanguagePack {
  code: string;
  label: string;
  nativeLabel: string;
  fontFamily: string;
  isDefault?: boolean;
}

export type OutputCategory = 'AUDIENCE' | 'STREAM' | 'STAGE';

export interface OutputConfig {
  id: string;
  name: string;
  category: OutputCategory;
  enabled: boolean;
  /** Blanked hides live content on that output while keeping slide selection active */
  blanked: boolean;
  /** Electron display ID string, or "preview" / null for preview-window only */
  displayId: string | null;
  /** Ordered list of language codes shown simultaneously on this output */
  languages: string[];
  /** Whether inline ChordPro chords are displayed on this output */
  showChords: boolean;
  /** Multiplier for projector text sizing (0.6 to 1.8) */
  fontScale: number;
  /** Hex background color for this output */
  backgroundColor: string;
  /** Text alignment */
  textAlign: 'center' | 'left';
  /** Optional default slide template ID assigned to this output */
  templateId?: string | null;
}

export interface PlaylistItem {
  id: string;
  songId: string;
  /** Cached display title so missing song files still show clearly */
  title: string;
  /** Optional item kind; omitted items from Phase 1 default to 'song' */
  kind?: 'song' | 'scripture';
  /** Optional Scripture reference when kind === 'scripture' (e.g. "John 3:16-18") */
  scriptureRef?: string;
  /** Optional Bible translation ID when kind === 'scripture' */
  translationId?: string;
}

export interface Playlist {
  id: string;
  name: string;
  items: PlaylistItem[];
  createdAt: string;
  updatedAt: string;
}

export interface AppSettings {
  schemaVersion: number;
  libraryPath: string;
  languages: LanguagePack[];
  groups: SongGroup[];
  outputs: OutputConfig[];
  autoBackupEnabled: boolean;
  maxBackups: number;
  defaultPreviewOutputId: string;
  leftRailCollapsed: boolean;
  /** Local Wi-Fi iPad Chord View server port (default 41700) */
  ipadServerPort: number;
  /** scrypt random-salt hash (`salt:hash`) of the iPad PIN — never plaintext, never sent to renderer */
  ipadPinHash?: string | null;
  /** Phase 4: global default lyric/scripture transition */
  defaultLyricTransition?: import('./transitions').TransitionSettings;
  /** Phase 4: global default background media transition */
  defaultMediaTransition?: import('./transitions').TransitionSettings;
  /** Phase 4: saved favorite transition presets */
  transitionFavorites?: import('./transitions').TransitionFavorite[];
  /** Phase 4: docked MEDIA tray collapsed state */
  mediaTrayCollapsed?: boolean;
  /** Phase 4: docked MEDIA tray card width (120..240 px) */
  mediaCardSize?: number;
  /** Phase 6: Broadcast / OBS lower-third styling & language settings */
  lowerThird?: import('./lowerThirds').LowerThirdConfig;
  /** Phase 6: Saved reusable speaker name cards */
  speakerCards?: import('./lowerThirds').SpeakerCardItem[];
  /** Phase 6: Built-in OBS/vMix/Ecamm local HTTP + SSE server settings (streamToken stripped from renderer) */
  streamServer?: import('./lowerThirds').StreamServerSettings;
  /** Phase 6: Audio routing, channel count, delay, master level, and playback preferences */
  audio?: import('./audio').AudioRoutingSettings;
  /** Phase 7: Local Wi-Fi Phone Remote server port (separate from read-only iPad view) */
  remoteServerPort?: number;
  /** Phase 7: scrypt hash (`salt:hash`) of the Phone Remote PIN — NEVER plaintext, stripped from renderer */
  remotePinHash?: string | null;
  /** Phase 7: Local opt-in MCP server config (off by default, token stripped from renderer) */
  mcp?: import('./mcp').McpSettings;
  /** Phase 7: Customizable keyboard shortcut map */
  shortcuts?: import('./shortcuts').KeyboardShortcutMap;
  /** Phase 8: Whether the new-user welcome walkthrough has been completed or skipped */
  onboardingCompleted?: boolean;
  /** Whether incremental GitHub updates auto-download in the background */
  autoDownloadUpdates?: boolean;
}

export interface IpadInterfaceInfo {
  name: string;
  address: string;
}

export interface IpadLiveState {
  songId: string | null;
  songTitle: string;
  playlistId: string | null;
  playlistItemId: string | null;
  activeSlideIndex: number | null;
  sectionId: string | null;
  totalSlides: number;
  cleared: boolean;
  /** Optional Scripture reference caption when presenting a Bible verse */
  reference?: string;
  /** Optional verse text by language when presenting a Scripture slide */
  lyricsByLang?: Record<string, string>;
  updatedAt: number;
}

export interface IpadServerStatus {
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

export interface StreamServerStatus {
  running: boolean;
  host: string;
  port: number;
  urlLower3rd: string | null;
  urlStream: string | null;
  urlNoTokenLower3rd: string | null;
  connectedClients: number;
  hasToken: boolean;
  localReadOnlyNoToken: boolean;
  interfaces: IpadInterfaceInfo[];
  lastError: string | null;
}

export type IpadOfflineScope = 'current-song' | 'active-playlist' | 'full-library';

export interface IpadSetPinResult {
  hasPin: boolean;
  /** Only returned when the server generated a random PIN so the operator can share it once. */
  generatedPin?: string;
}

export interface IpadExportResult {
  filePath: string;
  songCount: number;
  warnings: string[];
}

export interface DisplayInfo {
  id: string;
  label: string;
  index: number;
  width: number;
  height: number;
  x: number;
  y: number;
  scaleFactor: number;
  isPrimary: boolean;
}

export interface LiveState {
  songId: string | null;
  songTitle: string;
  playlistId: string | null;
  playlistItemId: string | null;
  /** Index of active slide in the expanded slide list; null if lyric layer is cleared */
  activeSlideIndex: number | null;
  totalSlides: number;
  slide: SongSlide | null;
  /** Phase 5: upcoming slide preview for Stage Confidence Monitor */
  nextSlide?: SongSlide | null;
  /** When true, all lyric content is cleared globally */
  cleared: boolean;
  /** Phase 4: independent live background media layer (null when cleared) */
  backgroundMedia?: import('./media').MediaBackgroundState | null;
  /** Phase 4: effective foreground lyric/scripture transition */
  lyricTransition?: import('./transitions').TransitionSettings;
  /** Phase 4: effective background media transition */
  mediaTransition?: import('./transitions').TransitionSettings;
  /** Phase 4: optional per-song template override for the active lyric slide */
  songTemplateId?: string | null;
  /** Phase 5: active Look, Messages, Props, Stage config, Timers snapshot, and Test Patterns */
  studio?: import('./looksActions').LiveStudioSnapshot;
  updatedAt: number;
}

export interface BackupEntry {
  filename: string;
  sizeBytes: number;
  createdAt: string;
}

export interface SearchIndexDocument {
  songId: string;
  filename: string;
  title: string;
  titleNorm: string;
  altTitles: string[];
  altTitlesNorm: string[];
  artist: string;
  artistNorm: string;
  languages: string[];
  lyricsByLangNorm: Record<string, string>;
  fullTextNorm: string;
  updatedAt: string;
}

export interface SearchIndexData {
  version: number;
  builtAt: string;
  songCount: number;
  documents: SearchIndexDocument[];
}

export interface SearchResult {
  songId: string;
  title: string;
  altTitles: string[];
  artist: string;
  languages: string[];
  matchedIn: ('title' | 'altTitle' | 'artist' | 'lyrics')[];
  snippet: string;
}

export interface LibrarySnapshot {
  libraryPath: string;
  settings: AppSettings;
  songs: SongSummary[];
  playlists: Playlist[];
  backups: BackupEntry[];
  indexBuiltAt: string | null;
  indexSongCount: number;
  bibles?: import('./bible').BibleTranslationSummary[];
  templates?: import('./templates').SlideTemplate[];
  mediaLibrary?: import('./media').MediaLibraryData;
  stageStudio?: import('./looksActions').StageStudioState;
  audioLibrary?: import('./audio').AudioLibraryData;
  presentations?: import('./presentations').PresentationDeck[];
}

export interface ZipImportReport {
  songsImported: number;
  playlistsImported: number;
  biblesImported?: number;
  templatesImported?: number;
  mediaCatalogRestored?: boolean;
  stageStudioRestored?: boolean;
  audioCatalogRestored?: boolean;
  presentationsImported?: number;
  settingsRestored: boolean;
  safetyBackupFile: string | null;
  warnings: string[];
}

export interface OperationResult<T = void> {
  ok: boolean;
  data?: T;
  error?: string;
}

export interface ParsedChordLine {
  segments: Array<{
    chord: string | null;
    text: string;
  }>;
  hasChords: boolean;
}
