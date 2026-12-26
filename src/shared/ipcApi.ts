import type { AudioLibraryData, AudioPlaylist, AudioTrack } from './audio';
import type {
  BibleFilePreview,
  BibleImportRequest,
  BiblePassage,
  BiblePassageRef,
  BibleSearchHit,
  BibleSearchOptions,
  BibleTranslation,
  BibleTranslationSummary,
} from './bible';
import type { StageStudioState } from './looksActions';
import type { ActiveSpeakerCardState, NdiRuntimeStatus } from './lowerThirds';
import type { McpServerStatus } from './mcp';
import type { MediaItem, MediaLibraryData, MediaPlaylist } from './media';
import type {
  ExternalToolsStatus,
  PresentationDeck,
  ProPresenterImportPreview,
} from './presentations';
import type { RemoteCommand, RemoteLiveSnapshot, RemoteServerStatus } from './remote';
import type { SlideTemplate } from './templates';
import type { UpdateState } from './updater';
import type {
  AppSettings,
  BackupEntry,
  DisplayInfo,
  IpadExportResult,
  IpadOfflineScope,
  IpadServerStatus,
  IpadSetPinResult,
  LibrarySnapshot,
  LiveState,
  OperationResult,
  Playlist,
  SearchResult,
  Song,
  StreamServerStatus,
  ZipImportReport,
} from './types';

export interface ChurchDeskApi {
  getAppInfo(): Promise<OperationResult<{ version: string; platform: string; libraryPath: string }>>;
  getSnapshot(): Promise<OperationResult<LibrarySnapshot>>;
  getSong(songId: string): Promise<OperationResult<Song>>;
  saveSong(song: Song, isNew?: boolean): Promise<OperationResult<Song>>;
  deleteSong(songId: string): Promise<OperationResult<void>>;
  searchSongs(query: string): Promise<OperationResult<SearchResult[]>>;
  rebuildIndex(): Promise<OperationResult<{ builtAt: string; songCount: number }>>;
  savePlaylist(playlist: Playlist): Promise<OperationResult<Playlist>>;
  deletePlaylist(playlistId: string): Promise<OperationResult<void>>;
  saveSettings(patch: Partial<AppSettings>): Promise<OperationResult<AppSettings>>;
  openLibraryFolder(): Promise<OperationResult<void>>;
  chooseLibraryFolder(): Promise<OperationResult<LibrarySnapshot | null>>;
  exportLibraryZip(): Promise<OperationResult<string | null>>;
  importLibraryZip(): Promise<OperationResult<ZipImportReport | null>>;
  createBackup(): Promise<OperationResult<BackupEntry>>;
  restoreBackup(filename: string): Promise<OperationResult<ZipImportReport>>;
  openExternalSearch(query: string): Promise<OperationResult<void>>;
  openExternalUrl(url: string): Promise<OperationResult<void>>;

  // Bibles & Scripture (Phase 3)
  listBibles(): Promise<OperationResult<BibleTranslationSummary[]>>;
  getBible(bibleId: string): Promise<OperationResult<BibleTranslation>>;
  lookupPassage(
    ref: string,
    translationIds: string[],
  ): Promise<OperationResult<{ ref: BiblePassageRef; passage: BiblePassage } | null>>;
  searchBible(
    query: string,
    options?: BibleSearchOptions,
  ): Promise<OperationResult<BibleSearchHit[]>>;
  chooseAndPreviewBibleFile(): Promise<OperationResult<BibleFilePreview | null>>;
  importConfirmedBible(input: BibleImportRequest): Promise<OperationResult<BibleTranslationSummary>>;
  deleteBible(bibleId: string): Promise<OperationResult<void>>;

  // Slide Templates (Phase 4)
  listTemplates(): Promise<OperationResult<SlideTemplate[]>>;
  saveTemplate(template: SlideTemplate): Promise<OperationResult<SlideTemplate>>;
  deleteTemplate(templateId: string): Promise<OperationResult<SlideTemplate[]>>;

  // Media Library (Phase 4)
  getMediaLibrary(): Promise<OperationResult<MediaLibraryData>>;
  importMediaDialog(): Promise<OperationResult<{ imported: MediaItem[]; rejected: string[] } | null>>;
  updateMediaItem(itemId: string, patch: Partial<MediaItem>): Promise<OperationResult<MediaItem>>;
  deleteMediaItem(itemId: string): Promise<OperationResult<MediaLibraryData>>;
  createMediaPlaylist(name: string): Promise<OperationResult<MediaPlaylist>>;
  renameMediaPlaylist(playlistId: string, name: string): Promise<OperationResult<MediaPlaylist>>;
  deleteMediaPlaylist(playlistId: string): Promise<OperationResult<MediaLibraryData>>;
  addMediaToPlaylist(playlistId: string, itemId: string): Promise<OperationResult<MediaPlaylist>>;
  removeMediaFromPlaylist(playlistId: string, itemId: string): Promise<OperationResult<MediaPlaylist>>;
  cleanUpUnlinkedMedia(
    extraReferencedFilenames?: string[],
  ): Promise<OperationResult<{ removedCount: number; removedFiles: string[]; freedBytes: number }>>;
  openMediaFolder(): Promise<OperationResult<void>>;
  notifyMediaEnded(itemId: string, revision: number): Promise<OperationResult<void>>;

  // Stage Studio (Phase 5: timers, messages, props, looks, actions)
  getStageStudio(): Promise<OperationResult<StageStudioState>>;
  saveStageStudio(state: StageStudioState): Promise<OperationResult<StageStudioState>>;

  // Displays & Live Output
  getDisplays(): Promise<OperationResult<DisplayInfo[]>>;
  getOpenOutputs(): Promise<OperationResult<string[]>>;
  openOutputWindow(outputId: string, forcePreview?: boolean): Promise<OperationResult<void>>;
  closeOutputWindow(outputId: string): Promise<OperationResult<void>>;
  identifyScreens(): Promise<OperationResult<void>>;
  dismissIdentifyScreens(): Promise<OperationResult<void>>;
  publishLiveState(state: LiveState): Promise<OperationResult<void>>;
  getLiveState(): Promise<OperationResult<LiveState>>;
  getSettings(): Promise<OperationResult<AppSettings>>;

  // iPad Chord View (Phase 2)
  getIpadStatus(): Promise<OperationResult<IpadServerStatus>>;
  startIpadServer(options?: { host?: string; port?: number }): Promise<OperationResult<IpadServerStatus>>;
  stopIpadServer(): Promise<OperationResult<IpadServerStatus>>;
  setIpadPin(options: { pin?: string; generateRandom?: boolean }): Promise<OperationResult<IpadSetPinResult>>;
  clearIpadPin(): Promise<OperationResult<IpadSetPinResult>>;
  exportChordPdf(options: {
    scope: IpadOfflineScope;
    songId?: string | null;
    playlistId?: string | null;
  }): Promise<OperationResult<IpadExportResult | null>>;
  exportOfflineHtml(options: {
    scope: IpadOfflineScope;
    songId?: string | null;
    playlistId?: string | null;
  }): Promise<OperationResult<IpadExportResult | null>>;

  // Audio Library & Playlists (Phase 6)
  getAudioLibrary(): Promise<OperationResult<AudioLibraryData>>;
  importAudioDialog(): Promise<OperationResult<{ imported: AudioTrack[]; rejected: string[] } | null>>;
  importAudioBuffer(input: {
    filename: string;
    bytes: Uint8Array | ArrayBuffer;
  }): Promise<OperationResult<AudioTrack>>;
  updateAudioTrack(trackId: string, patch: Partial<AudioTrack>): Promise<OperationResult<AudioTrack>>;
  deleteAudioTrack(trackId: string): Promise<OperationResult<AudioLibraryData>>;
  createAudioPlaylist(name: string): Promise<OperationResult<AudioPlaylist>>;
  renameAudioPlaylist(playlistId: string, name: string): Promise<OperationResult<AudioPlaylist>>;
  deleteAudioPlaylist(playlistId: string): Promise<OperationResult<AudioLibraryData>>;
  addAudioToPlaylist(playlistId: string, trackId: string): Promise<OperationResult<AudioPlaylist>>;
  removeAudioFromPlaylist(playlistId: string, trackId: string): Promise<OperationResult<AudioPlaylist>>;
  reorderAudioPlaylist(playlistId: string, trackIds: string[]): Promise<OperationResult<AudioPlaylist>>;
  openAudioFolder(): Promise<OperationResult<void>>;

  // Stream / OBS Lower Thirds & NDI Readiness (Phase 6)
  getStreamStatus(): Promise<OperationResult<StreamServerStatus>>;
  startStreamServer(options?: { host?: string; port?: number }): Promise<OperationResult<StreamServerStatus>>;
  stopStreamServer(): Promise<OperationResult<StreamServerStatus>>;
  refreshStreamToken(): Promise<OperationResult<StreamServerStatus>>;
  openStreamPreview(): Promise<OperationResult<void>>;
  publishStreamState(input?: {
    liveState?: LiveState;
    activeSpeakerCard?: ActiveSpeakerCardState | null;
  }): Promise<OperationResult<void>>;
  getNdiStatus(): Promise<OperationResult<NdiRuntimeStatus>>;

  // Presentations & Importers (Phase 7)
  listPresentations(): Promise<OperationResult<PresentationDeck[]>>;
  savePresentation(deck: PresentationDeck): Promise<OperationResult<PresentationDeck>>;
  deletePresentation(deckId: string): Promise<OperationResult<PresentationDeck[]>>;
  importPresentationDialog(): Promise<OperationResult<{ deck: PresentationDeck; warnings: string[] } | null>>;
  previewProPresenterDialog(): Promise<OperationResult<ProPresenterImportPreview | null>>;
  getExternalToolsStatus(): Promise<OperationResult<ExternalToolsStatus>>;
  importMediaBuffer(input: {
    filename: string;
    bytes: Uint8Array | ArrayBuffer;
  }): Promise<OperationResult<MediaItem>>;
  convertMediaToMp4(itemId: string): Promise<OperationResult<MediaItem>>;

  // Phone Remote Control (Phase 7 — separate PIN & session from read-only iPad view)
  getRemoteStatus(): Promise<OperationResult<RemoteServerStatus>>;
  startRemoteServer(options?: { host?: string; port?: number }): Promise<OperationResult<RemoteServerStatus>>;
  stopRemoteServer(): Promise<OperationResult<RemoteServerStatus>>;
  setRemotePin(options: { pin?: string; generateRandom?: boolean }): Promise<OperationResult<IpadSetPinResult>>;
  clearRemotePin(): Promise<OperationResult<IpadSetPinResult>>;
  publishRemoteState(snapshot: RemoteLiveSnapshot): Promise<OperationResult<void>>;

  // Local Opt-in MCP Server (Phase 7 — loopback 127.0.0.1 only, off by default)
  getMcpStatus(): Promise<OperationResult<McpServerStatus>>;
  setMcpEnabled(enabled: boolean, port?: number): Promise<OperationResult<McpServerStatus>>;
  rotateMcpToken(): Promise<OperationResult<{ status: McpServerStatus; token: string }>>;
  revealMcpToken(): Promise<OperationResult<string>>;

  // Incremental GitHub Releases Auto-Updater
  getUpdateState(): Promise<OperationResult<UpdateState>>;
  checkForUpdates(): Promise<OperationResult<UpdateState>>;
  downloadUpdate(): Promise<OperationResult<UpdateState>>;
  setAutoDownloadUpdates(enabled: boolean): Promise<OperationResult<UpdateState>>;
  restartToInstallUpdate(): Promise<OperationResult<void>>;

  // Events (unsubscribe returned)
  onLiveStateUpdated(callback: (state: LiveState) => void): () => void;
  onSettingsUpdated(callback: (settings: AppSettings) => void): () => void;
  onTemplatesUpdated(callback: (templates: SlideTemplate[]) => void): () => void;
  onOpenOutputsChanged(callback: (openIds: string[]) => void): () => void;
  onDisplaysChanged(callback: (displays: DisplayInfo[]) => void): () => void;
  onIpadStatusChanged(callback: (status: IpadServerStatus) => void): () => void;
  onStreamStatusChanged(callback: (status: StreamServerStatus) => void): () => void;
  onRemoteStatusChanged(callback: (status: RemoteServerStatus) => void): () => void;
  onRemoteCommand(callback: (cmd: RemoteCommand) => void): () => void;
  onMcpStatusChanged(callback: (status: McpServerStatus) => void): () => void;
  onLibraryMutated(callback: (kind: 'songs' | 'playlists' | 'presentations') => void): () => void;
  onUpdateStateChanged(callback: (state: UpdateState) => void): () => void;
  onMediaEnded(callback: (payload: { itemId: string; revision: number }) => void): () => void;
}
