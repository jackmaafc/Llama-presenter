import { contextBridge, ipcRenderer } from 'electron';
import type { ChurchDeskApi } from '../src/shared/ipcApi';
import type { McpServerStatus } from '../src/shared/mcp';
import type { RemoteCommand, RemoteServerStatus } from '../src/shared/remote';
import type { SlideTemplate } from '../src/shared/templates';
import type { UpdateState } from '../src/shared/updater';
import type {
  AppSettings,
  DisplayInfo,
  IpadServerStatus,
  LiveState,
  StreamServerStatus,
} from '../src/shared/types';

export type { ChurchDeskApi };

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

  // Audio Library & Playlists (Phase 6)
  getAudioLibrary: () => ipcRenderer.invoke('audio:getLibrary'),
  importAudioDialog: () => ipcRenderer.invoke('audio:importDialog'),
  importAudioBuffer: (input) => ipcRenderer.invoke('audio:importBuffer', input),
  updateAudioTrack: (trackId, patch) => ipcRenderer.invoke('audio:updateTrack', { trackId, patch }),
  deleteAudioTrack: (trackId) => ipcRenderer.invoke('audio:deleteTrack', trackId),
  createAudioPlaylist: (name) => ipcRenderer.invoke('audio:createPlaylist', name),
  renameAudioPlaylist: (playlistId, name) => ipcRenderer.invoke('audio:renamePlaylist', { playlistId, name }),
  deleteAudioPlaylist: (playlistId) => ipcRenderer.invoke('audio:deletePlaylist', playlistId),
  addAudioToPlaylist: (playlistId, trackId) => ipcRenderer.invoke('audio:addToPlaylist', { playlistId, trackId }),
  removeAudioFromPlaylist: (playlistId, trackId) => ipcRenderer.invoke('audio:removeFromPlaylist', { playlistId, trackId }),
  reorderAudioPlaylist: (playlistId, trackIds) => ipcRenderer.invoke('audio:reorderPlaylist', { playlistId, trackIds }),
  openAudioFolder: () => ipcRenderer.invoke('audio:openFolder'),

  // Stream / OBS Lower Thirds & NDI Readiness (Phase 6)
  getStreamStatus: () => ipcRenderer.invoke('stream:status'),
  startStreamServer: (options) => ipcRenderer.invoke('stream:start', options),
  stopStreamServer: () => ipcRenderer.invoke('stream:stop'),
  refreshStreamToken: () => ipcRenderer.invoke('stream:refreshToken'),
  openStreamPreview: () => ipcRenderer.invoke('stream:openPreview'),
  publishStreamState: (input) => ipcRenderer.invoke('stream:publishState', input),
  getNdiStatus: () => ipcRenderer.invoke('ndi:status'),

  // Presentations & Importers (Phase 7)
  listPresentations: () => ipcRenderer.invoke('presentation:list'),
  savePresentation: (deck) => ipcRenderer.invoke('presentation:save', deck),
  deletePresentation: (deckId) => ipcRenderer.invoke('presentation:delete', deckId),
  importPresentationDialog: () => ipcRenderer.invoke('presentation:importDialog'),
  previewProPresenterDialog: () => ipcRenderer.invoke('propresenter:previewDialog'),
  getExternalToolsStatus: () => ipcRenderer.invoke('tools:status'),
  importMediaBuffer: (input) => ipcRenderer.invoke('media:importBuffer', input),
  convertMediaToMp4: (itemId) => ipcRenderer.invoke('media:convertToMp4', itemId),

  // Phone Remote Control (Phase 7)
  getRemoteStatus: () => ipcRenderer.invoke('remote:status'),
  startRemoteServer: (options) => ipcRenderer.invoke('remote:start', options),
  stopRemoteServer: () => ipcRenderer.invoke('remote:stop'),
  setRemotePin: (options) => ipcRenderer.invoke('remote:setPin', options),
  clearRemotePin: () => ipcRenderer.invoke('remote:clearPin'),
  publishRemoteState: (snapshot) => ipcRenderer.invoke('remote:publishState', snapshot),

  // Local Opt-in MCP Server (Phase 7)
  getMcpStatus: () => ipcRenderer.invoke('mcp:status'),
  setMcpEnabled: (enabled, port) => ipcRenderer.invoke('mcp:setEnabled', { enabled, port }),
  rotateMcpToken: () => ipcRenderer.invoke('mcp:rotateToken'),
  revealMcpToken: () => ipcRenderer.invoke('mcp:revealToken'),

  // Incremental GitHub Releases Auto-Updater
  getUpdateState: () => ipcRenderer.invoke('updater:getState'),
  checkForUpdates: () => ipcRenderer.invoke('updater:check'),
  downloadUpdate: () => ipcRenderer.invoke('updater:download'),
  setAutoDownloadUpdates: (enabled) => ipcRenderer.invoke('updater:setAutoDownload', enabled),
  restartToInstallUpdate: () => ipcRenderer.invoke('updater:restartAndInstall'),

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
  onStreamStatusChanged: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, status: StreamServerStatus) => callback(status);
    ipcRenderer.on('stream:status-changed', listener);
    return () => ipcRenderer.removeListener('stream:status-changed', listener);
  },
  onRemoteStatusChanged: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, status: RemoteServerStatus) => callback(status);
    ipcRenderer.on('remote:status-changed', listener);
    return () => ipcRenderer.removeListener('remote:status-changed', listener);
  },
  onRemoteCommand: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, cmd: RemoteCommand) => callback(cmd);
    ipcRenderer.on('remote:command', listener);
    return () => ipcRenderer.removeListener('remote:command', listener);
  },
  onMcpStatusChanged: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, status: McpServerStatus) => callback(status);
    ipcRenderer.on('mcp:status-changed', listener);
    return () => ipcRenderer.removeListener('mcp:status-changed', listener);
  },
  onLibraryMutated: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, kind: 'songs' | 'playlists' | 'presentations') =>
      callback(kind);
    ipcRenderer.on('library:mutated', listener);
    return () => ipcRenderer.removeListener('library:mutated', listener);
  },
  onUpdateStateChanged: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, state: UpdateState) => callback(state);
    ipcRenderer.on('updater:state-changed', listener);
    return () => ipcRenderer.removeListener('updater:state-changed', listener);
  },
  onMediaEnded: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: { itemId: string; revision: number }) =>
      callback(payload);
    ipcRenderer.on('media:ended', listener);
    return () => ipcRenderer.removeListener('media:ended', listener);
  },
};

contextBridge.exposeInMainWorld('churchDesk', api);
