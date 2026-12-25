import { contextBridge, ipcRenderer } from 'electron';
import type {
  BibleFilePreview,
  BibleImportRequest,
  BiblePassage,
  BiblePassageRef,
  BibleSearchHit,
  BibleSearchOptions,
  BibleTranslation,
  BibleTranslationSummary,
} from '../src/shared/bible';
import type {
  MediaItem,
  MediaLibraryData,
  MediaPlaylist,
} from '../src/shared/media';
import type { StageStudioState } from '../src/shared/looksActions';
import type { SlideTemplate } from '../src/shared/templates';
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
  ZipImportReport,
} from '../src/shared/types';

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
  cleanUpUnlinkedMedia(extraReferencedFilenames?: string[]): Promise<OperationResult<{ removedCount: number; removedFiles: string[]; freedBytes: number }>>;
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

  // Events (unsubscribe returned)
  onLiveStateUpdated(callback: (state: LiveState) => void): () => void;
  onSettingsUpdated(callback: (settings: AppSettings) => void): () => void;
  onTemplatesUpdated(callback: (templates: SlideTemplate[]) => void): () => void;
  onOpenOutputsChanged(callback: (openIds: string[]) => void): () => void;
  onDisplaysChanged(callback: (displays: DisplayInfo[]) => void): () => void;
  onIpadStatusChanged(callback: (status: IpadServerStatus) => void): () => void;
  onMediaEnded(callback: (payload: { itemId: string; revision: number }) => void): () => void;
}

const api: ChurchDeskApi = {
  getAppInfo: () => ipcRenderer.invoke('app:info'),
  getSnapshot: () => ipcRenderer.invoke('library:snapshot'),
  getSong: (songId) => ipcRenderer.invoke('song:get', songId),
  saveSong: (song, isNew = false) => ipcRenderer.invoke('song:save', { song, isNew }),
  deleteSong: (songId) => ipcRenderer.invoke('song:delete', songId),
  searchSongs: (query) => ipcRenderer.invoke('search:songs', query),
  rebuildIndex: () => ipcRenderer.invoke('search:rebuild'),
  savePlaylist: (playlist) => ipcRenderer.invoke('playlist:save', playlist),
  deletePlaylist: (playlistId) => ipcRenderer.invoke('playlist:delete', playlistId),
  saveSettings: (patch) => ipcRenderer.invoke('settings:save', patch),
  openLibraryFolder: () => ipcRenderer.invoke('library:open-folder'),
  chooseLibraryFolder: () => ipcRenderer.invoke('library:choose-folder'),
  exportLibraryZip: () => ipcRenderer.invoke('library:export-zip'),
  importLibraryZip: () => ipcRenderer.invoke('library:import-zip'),
  createBackup: () => ipcRenderer.invoke('backup:create'),
  restoreBackup: (filename) => ipcRenderer.invoke('backup:restore', filename),
  openExternalSearch: (query) => ipcRenderer.invoke('external:search-lyrics', query),
  openExternalUrl: (url) => ipcRenderer.invoke('external:open-url', url),

  listBibles: () => ipcRenderer.invoke('bible:list'),
  getBible: (bibleId) => ipcRenderer.invoke('bible:get', bibleId),
  lookupPassage: (ref, translationIds) => ipcRenderer.invoke('bible:lookup', { ref, translationIds }),
  searchBible: (query, options) => ipcRenderer.invoke('bible:search', { query, options }),
  chooseAndPreviewBibleFile: () => ipcRenderer.invoke('bible:chooseAndPreviewFile'),
  importConfirmedBible: (input) => ipcRenderer.invoke('bible:importConfirmed', input),
  deleteBible: (bibleId) => ipcRenderer.invoke('bible:delete', bibleId),

  listTemplates: () => ipcRenderer.invoke('template:list'),
  saveTemplate: (template) => ipcRenderer.invoke('template:save', template),
  deleteTemplate: (templateId) => ipcRenderer.invoke('template:delete', templateId),

  getMediaLibrary: () => ipcRenderer.invoke('media:getLibrary'),
  importMediaDialog: () => ipcRenderer.invoke('media:importDialog'),
  updateMediaItem: (itemId, patch) => ipcRenderer.invoke('media:updateItem', { itemId, patch }),
  deleteMediaItem: (itemId) => ipcRenderer.invoke('media:deleteItem', itemId),
  createMediaPlaylist: (name) => ipcRenderer.invoke('media:createPlaylist', name),
  renameMediaPlaylist: (playlistId, name) => ipcRenderer.invoke('media:renamePlaylist', { playlistId, name }),
  deleteMediaPlaylist: (playlistId) => ipcRenderer.invoke('media:deletePlaylist', playlistId),
  addMediaToPlaylist: (playlistId, itemId) => ipcRenderer.invoke('media:addToPlaylist', { playlistId, itemId }),
  removeMediaFromPlaylist: (playlistId, itemId) => ipcRenderer.invoke('media:removeFromPlaylist', { playlistId, itemId }),
  cleanUpUnlinkedMedia: (extraReferencedFilenames) => ipcRenderer.invoke('media:cleanupUnlinked', extraReferencedFilenames),
  openMediaFolder: () => ipcRenderer.invoke('media:openFolder'),
  notifyMediaEnded: (itemId, revision) => ipcRenderer.invoke('media:ended', { itemId, revision }),

  getStageStudio: () => ipcRenderer.invoke('studio:get'),
  saveStageStudio: (state) => ipcRenderer.invoke('studio:save', state),

  getDisplays: () => ipcRenderer.invoke('display:list'),
  getOpenOutputs: () => ipcRenderer.invoke('display:open-ids'),
  openOutputWindow: (outputId, forcePreview = false) =>
    ipcRenderer.invoke('display:open-output', { outputId, forcePreview }),
  closeOutputWindow: (outputId) => ipcRenderer.invoke('display:close-output', outputId),
  identifyScreens: () => ipcRenderer.invoke('display:identify'),
  dismissIdentifyScreens: () => ipcRenderer.invoke('display:dismiss-identify'),
  publishLiveState: (state) => ipcRenderer.invoke('live:publish', state),
  getLiveState: () => ipcRenderer.invoke('live:get'),
  getSettings: () => ipcRenderer.invoke('settings:get'),

  getIpadStatus: () => ipcRenderer.invoke('ipad:status'),
  startIpadServer: (options) => ipcRenderer.invoke('ipad:start', options),
  stopIpadServer: () => ipcRenderer.invoke('ipad:stop'),
  setIpadPin: (options) => ipcRenderer.invoke('ipad:setPin', options),
  clearIpadPin: () => ipcRenderer.invoke('ipad:clearPin'),
  exportChordPdf: (options) => ipcRenderer.invoke('ipad:exportPdf', options),
  exportOfflineHtml: (options) => ipcRenderer.invoke('ipad:exportOfflineHtml', options),

  onLiveStateUpdated: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, state: LiveState) => callback(state);
    ipcRenderer.on('live:state-updated', listener);
    return () => ipcRenderer.removeListener('live:state-updated', listener);
  },
  onSettingsUpdated: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, settings: AppSettings) => callback(settings);
    ipcRenderer.on('settings:updated', listener);
    return () => ipcRenderer.removeListener('settings:updated', listener);
  },
  onTemplatesUpdated: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, templates: SlideTemplate[]) => callback(templates);
    ipcRenderer.on('templates:updated', listener);
    return () => ipcRenderer.removeListener('templates:updated', listener);
  },
  onOpenOutputsChanged: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, openIds: string[]) => callback(openIds);
    ipcRenderer.on('display:open-changed', listener);
    return () => ipcRenderer.removeListener('display:open-changed', listener);
  },
  onDisplaysChanged: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, displays: DisplayInfo[]) => callback(displays);
    ipcRenderer.on('display:changed', listener);
    return () => ipcRenderer.removeListener('display:changed', listener);
  },
  onIpadStatusChanged: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, status: IpadServerStatus) => callback(status);
    ipcRenderer.on('ipad:status-changed', listener);
    return () => ipcRenderer.removeListener('ipad:status-changed', listener);
  },
  onMediaEnded: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: { itemId: string; revision: number }) =>
      callback(payload);
    ipcRenderer.on('media:ended', listener);
    return () => ipcRenderer.removeListener('media:ended', listener);
  },
};

contextBridge.exposeInMainWorld('churchDesk', api);
