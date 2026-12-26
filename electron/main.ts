import { app, BrowserWindow, dialog, ipcMain, protocol, screen, session, shell } from 'electron';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import { ALLOWED_AUDIO_EXTENSIONS, type AudioTrack } from '../src/shared/audio';
import { APP_VERSION, DEFAULT_IPAD_PORT, DEFAULT_MCP_PORT, DEFAULT_REMOTE_PORT, DEFAULT_STREAM_PORT } from '../src/shared/defaults';
import {
  buildStreamLivePayload,
  createDefaultStreamServerSettings,
  type ActiveSpeakerCardState,
  type StreamServerSettings,
} from '../src/shared/lowerThirds';
import { createDefaultMcpSettings } from '../src/shared/mcp';
import { ALLOWED_MEDIA_EXTENSIONS, isSafeMediaFilename, type MediaItem } from '../src/shared/media';
import type { RemoteLiveSnapshot } from '../src/shared/remote';
import { buildWebLyricsSearchUrl } from '../src/shared/searchIndex';
import type {
  AppSettings,
  IpadOfflineScope,
  LibrarySnapshot,
  LiveState,
  OperationResult,
  Playlist,
  Song,
} from '../src/shared/types';
import { writeFileAtomicSync } from './services/atomicFile';
import { serveCdaudioResponse } from './services/audioService';
import { previewBibleFile } from './services/bibleParser';
import { exportChordPdfBytes, exportOfflineHtmlSongbook } from './services/chordExport';
import { DisplayService } from './services/displayService';
import { IpadServer } from './services/ipadServer';
import {
  validateActiveSpeakerCardInput,
  validateAudioBufferImport,
  validateAudioTrackIdList,
  validateBibleImportInput,
  validateBibleLookupInput,
  validateBibleSearchOptions,
  validateBindHost,
  validateExportScope,
  validateIdString,
  validateLiveStateInput,
  validateMediaBufferImport,
  validateMediaPlaylistName,
  validatePlaylistInput,
  validatePort,
  validatePresentationInput,
  validateQueryString,
  validateSettingsPatch,
  validateSongInput,
  validateStageStudioInput,
  validateTemplateInput,
} from './services/ipcValidation';
import { LibraryService } from './services/libraryService';
import { McpServer } from './services/mcpServer';
import { rasterizePresentationSlides, transcodeMediaItemToMp4 } from './services/mediaBridgeService';
import { serveCdmediaResponse } from './services/mediaService';
import { detectNdiRuntime } from './services/ndiService';
import { generateRandomPin, hashPin, validatePinFormat } from './services/pinAuth';
import { importPresentationFile, previewProPresenterFile } from './services/presentationImporter';
import { RemoteServer } from './services/remoteServer';
import { detectExternalTools } from './services/runtimeDetector';
import { assertSafeFilename, validateExternalHttpsUrl } from './services/security';
import { StreamServer } from './services/streamServer';
import { UpdateService } from './services/updateService';

// Register custom cdmedia:// and cdaudio:// protocols as privileged BEFORE app.whenReady()
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'cdmedia',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      corsEnabled: false,
    },
  },
  {
    scheme: 'cdaudio',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      corsEnabled: true,
    },
  },
]);

let mainWindow: BrowserWindow | null = null;
let libraryService: LibraryService | null = null;
let displayService: DisplayService | null = null;
let ipadServer: IpadServer | null = null;
let streamServer: StreamServer | null = null;
let remoteServer: RemoteServer | null = null;
let mcpServer: McpServer | null = null;
let updateService: UpdateService | null = null;
let currentActiveSpeakerCard: ActiveSpeakerCardState | null = null;
let lastForwardedMediaEndedKey = '';
/** Tracks absolute file paths explicitly picked by the user via the Bible open dialog. */
const approvedBibleImportPaths = new Set<string>();

/** Removes secrets (scrypt PIN hashes, OBS stream token, MCP token) before sending settings to any renderer/projector window. */
function sanitizeSettingsForRenderer(settings: AppSettings): AppSettings {
  const {
    ipadPinHash: _omittedPin,
    remotePinHash: _omittedRemotePin,
    streamServer: streamCfg,
    mcp: mcpCfg,
    ...safe
  } = settings;
  const result: AppSettings = { ...safe };
  if (streamCfg) {
    const { streamToken: _omittedToken, ...safeStream } = streamCfg;
    result.streamServer = {
      ...safeStream,
      streamToken: '',
    };
  }
  if (mcpCfg) {
    result.mcp = {
      enabled: mcpCfg.enabled,
      port: mcpCfg.port,
      token: '',
    };
  }
  return result;
}

function publishCurrentStreamPayload(
  liveStateOverride?: LiveState,
  speakerCardOverride?: ActiveSpeakerCardState | null,
): void {
  if (!streamServer || !libraryService || !displayService) return;
  const liveState = liveStateOverride ?? displayService.getLastLiveState();
  const settings = libraryService.getSettings();
  const speakerCard =
    speakerCardOverride !== undefined ? speakerCardOverride : currentActiveSpeakerCard;
  const payload = buildStreamLivePayload({
    liveState,
    settings,
    activeSpeakerCard: speakerCard,
  });
  streamServer.broadcastPayload(payload);
}

async function syncStreamServerAfterLibraryChange(
  prevStream: StreamServerSettings | undefined,
  forceRevokeToken = false,
): Promise<void> {
  if (!streamServer || !libraryService) return;
  const currentSettings = libraryService.getSettings();
  let streamCfg = currentSettings.streamServer ?? createDefaultStreamServerSettings();
  if (!streamCfg.streamToken || streamCfg.streamToken.trim().length < 16) {
    streamCfg = {
      ...streamCfg,
      streamToken: crypto.randomBytes(24).toString('base64url'),
    };
    libraryService.saveSettings({
      ...currentSettings,
      streamServer: streamCfg,
    });
  }

  if (forceRevokeToken || streamCfg.streamToken !== prevStream?.streamToken) {
    streamServer.setToken(streamCfg.streamToken);
  }
  streamServer.setLocalReadOnlyNoToken(Boolean(streamCfg.localReadOnlyNoToken));

  const status = streamServer.getStatus();
  if (
    status.running &&
    (status.host !== streamCfg.host || status.port !== streamCfg.port)
  ) {
    try {
      await streamServer.start({ host: streamCfg.host, port: streamCfg.port });
    } catch {
      try {
        await streamServer.start({ host: streamCfg.host, port: 0 });
      } catch {
        // Ignore bind error on switch
      }
    }
  }

  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('stream:status-changed', streamServer.getStatus());
  }
  publishCurrentStreamPayload();
}

function sanitizeSnapshotForRenderer(snapshot: LibrarySnapshot): LibrarySnapshot {
  return {
    ...snapshot,
    settings: sanitizeSettingsForRenderer(snapshot.settings),
  };
}

function getIpadWebDir(): string {
  const compiledWeb = path.join(__dirname, 'web');
  if (fs.existsSync(path.join(compiledWeb, 'ipad.html'))) {
    return compiledWeb;
  }
  return path.join(__dirname, '..', '..', 'electron', 'web');
}

function resolveSongsForExport(
  scope: IpadOfflineScope,
  rawSongId: unknown,
  rawPlaylistId: unknown,
): { songs: Song[]; playlists: Playlist[]; label: string } {
  const allSongs = libraryService!.loadAllSongs();
  const allPlaylists = libraryService!.listPlaylists();

  if (scope === 'current-song') {
    const songId = validateIdString(rawSongId, 'song ID');
    const song = libraryService!.getSong(songId);
    return { songs: [song], playlists: [], label: song.title };
  }

  if (scope === 'active-playlist') {
    const playlistId = validateIdString(rawPlaylistId, 'playlist ID');
    const pl = allPlaylists.find((p) => p.id === playlistId);
    if (!pl) {
      throw new Error('The selected playlist could not be found.');
    }
    const byId = new Map(allSongs.map((s) => [s.id, s]));
    const ordered: Song[] = [];
    for (const item of pl.items) {
      const found = byId.get(item.songId);
      if (found) ordered.push(found);
    }
    if (ordered.length === 0) {
      throw new Error(`Playlist "${pl.name}" does not contain any existing songs.`);
    }
    return { songs: ordered, playlists: [pl], label: pl.name };
  }

  return { songs: allSongs, playlists: allPlaylists, label: 'ChurchDesk Songbook' };
}

interface BootstrapConfig {
  libraryPath: string;
}

function getBootstrapConfigPath(): string {
  return path.join(app.getPath('userData'), 'churchdesk-config.json');
}

function loadBootstrapLibraryPath(): string {
  const defaultPath = path.join(app.getPath('documents'), 'ChurchDesk Library');
  const cfgPath = getBootstrapConfigPath();
  if (!fs.existsSync(cfgPath)) {
    return defaultPath;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as Partial<BootstrapConfig>;
    if (parsed.libraryPath && typeof parsed.libraryPath === 'string' && parsed.libraryPath.trim()) {
      return path.resolve(parsed.libraryPath);
    }
  } catch {
    // Fall back to default Documents folder
  }
  return defaultPath;
}

function saveBootstrapLibraryPath(newPath: string): void {
  writeFileAtomicSync(
    getBootstrapConfigPath(),
    JSON.stringify({ libraryPath: path.resolve(newPath) }, null, 2),
  );
}

function wrapIpc<T>(fn: () => T | Promise<T>): Promise<OperationResult<T>> {
  return Promise.resolve()
    .then(fn)
    .then((data) => ({ ok: true, data }))
    .catch((err: unknown) => {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Something went wrong while completing that action.';
      return { ok: false, error: message };
    });
}

function getPreloadPath(): string {
  return path.join(__dirname, 'preload.js');
}

function getDistDir(): string {
  return path.join(__dirname, '..', '..', 'dist');
}

function installStrictCsp(): void {
  const cspHeader =
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: cdmedia:; media-src 'self' cdmedia: cdaudio:; connect-src 'self';";

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const headers = { ...(details.responseHeaders || {}) };
    headers['Content-Security-Policy'] = [cspHeader];
    callback({ responseHeaders: headers });
  });
}

function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1080,
    minHeight: 680,
    backgroundColor: '#1E1E1E',
    title: 'ChurchDesk',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: getPreloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  const devUrl = process.env.CHURCHDESK_DEV_URL;
  const distIndexUrl = pathToFileURL(path.join(getDistDir(), 'index.html')).href.toLowerCase();
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, url) => {
    const normalized = url.toLowerCase();
    const allowedFile = normalized === distIndexUrl || normalized.startsWith(`${distIndexUrl}?`) || normalized.startsWith(`${distIndexUrl}#`);
    const allowedDev = Boolean(
      devUrl && devUrl.startsWith('http://localhost:5173') && url.startsWith('http://localhost:5173'),
    );
    if (!allowedFile && !allowedDev) {
      event.preventDefault();
    }
  });

  win.once('ready-to-show', () => {
    if (!win.isDestroyed()) {
      win.show();
    }
  });

  win.on('closed', () => {
    mainWindow = null;
    displayService?.closeAll();
  });

  if (devUrl && devUrl.startsWith('http://localhost:5173')) {
    void win.loadURL(devUrl);
  } else {
    void win.loadFile(path.join(getDistDir(), 'index.html'));
  }

  return win;
}

function registerIpcHandlers(): void {
  ipcMain.handle('app:info', () =>
    wrapIpc(() => ({
      version: APP_VERSION,
      platform: process.platform,
      libraryPath: libraryService!.getLibraryPath(),
    })),
  );

  ipcMain.handle('library:snapshot', () =>
    wrapIpc(() => sanitizeSnapshotForRenderer(libraryService!.getSnapshot())),
  );

  ipcMain.handle('song:get', (_event, rawId: unknown) =>
    wrapIpc(() => {
      const songId = validateIdString(rawId, 'song ID');
      return libraryService!.getSong(songId);
    }),
  );

  ipcMain.handle('song:save', (_event, payload: unknown) =>
    wrapIpc(async () => {
      const rawObj = typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : {};
      const song = validateSongInput(rawObj.song);
      const isNew = Boolean(rawObj.isNew);
      const saved = await libraryService!.saveSong(song, { isNew });
      ipadServer?.broadcastLibraryUpdated();
      return saved;
    }),
  );

  ipcMain.handle('song:delete', (_event, rawId: unknown) =>
    wrapIpc(async () => {
      const songId = validateIdString(rawId, 'song ID');
      await libraryService!.deleteSong(songId);
      ipadServer?.broadcastLibraryUpdated();
    }),
  );

  ipcMain.handle('search:songs', (_event, rawQuery: unknown) =>
    wrapIpc(() => libraryService!.searchSongs(validateQueryString(rawQuery))),
  );

  ipcMain.handle('search:rebuild', () =>
    wrapIpc(() => {
      const idx = libraryService!.rebuildSearchIndex();
      return { builtAt: idx.builtAt, songCount: idx.songCount };
    }),
  );

  ipcMain.handle('playlist:save', (_event, rawPlaylist: unknown) =>
    wrapIpc(async () => {
      const playlist = validatePlaylistInput(rawPlaylist);
      const saved = await libraryService!.savePlaylist(playlist);
      ipadServer?.broadcastLibraryUpdated();
      return saved;
    }),
  );

  ipcMain.handle('playlist:delete', (_event, rawId: unknown) =>
    wrapIpc(async () => {
      const playlistId = validateIdString(rawId, 'playlist ID');
      await libraryService!.deletePlaylist(playlistId);
      ipadServer?.broadcastLibraryUpdated();
    }),
  );

  ipcMain.handle('settings:get', () =>
    wrapIpc(() => sanitizeSettingsForRenderer(libraryService!.getSettings())),
  );

  ipcMain.handle('settings:save', (_event, rawPatch: unknown) =>
    wrapIpc(async () => {
      const prevSettings = libraryService!.getSettings();
      const next = validateSettingsPatch(prevSettings, rawPatch);
      const saved = libraryService!.saveSettings(next);
      const safe = sanitizeSettingsForRenderer(saved);
      displayService?.broadcastSettings(safe);
      displayService?.syncOutputsWithSettings(safe);
      if (streamServer) {
        const prevStream = prevSettings.streamServer;
        const nextStream = saved.streamServer;
        streamServer.setLocalReadOnlyNoToken(Boolean(nextStream?.localReadOnlyNoToken));
        const status = streamServer.getStatus();
        if (
          status.running &&
          nextStream &&
          (prevStream?.host !== nextStream.host || prevStream?.port !== nextStream.port)
        ) {
          await streamServer.start({ host: nextStream.host, port: nextStream.port });
        }
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('stream:status-changed', streamServer.getStatus());
        }
        publishCurrentStreamPayload();
      }
      return safe;
    }),
  );

  ipcMain.handle('library:open-folder', () =>
    wrapIpc(async () => {
      const folder = libraryService!.getLibraryPath();
      const errMsg = await shell.openPath(folder);
      if (errMsg) {
        throw new Error(`Could not open folder: ${errMsg}`);
      }
    }),
  );

  ipcMain.handle('library:choose-folder', () =>
    wrapIpc(async () => {
      if (!mainWindow) return null;
      const result = await dialog.showOpenDialog(mainWindow, {
        title: 'Choose ChurchDesk Library Folder',
        defaultPath: libraryService!.getLibraryPath(),
        properties: ['openDirectory', 'createDirectory'],
      });
      if (result.canceled || result.filePaths.length === 0) return null;
      const prevStream = libraryService!.getSettings().streamServer;
      const newPath = result.filePaths[0];
      const snap = await libraryService!.switchLibraryPath(newPath);
      const safeSnap = sanitizeSnapshotForRenderer(snap);
      displayService?.broadcastSettings(safeSnap.settings);
      displayService?.broadcastTemplates(libraryService!.listTemplates());
      ipadServer?.notifyPinChanged();
      ipadServer?.broadcastLibraryUpdated();
      await syncStreamServerAfterLibraryChange(prevStream, true);
      return safeSnap;
    }),
  );

  ipcMain.handle('library:export-zip', () =>
    wrapIpc(async () => {
      if (!mainWindow) return null;
      const stamp = new Date().toISOString().slice(0, 10);
      const result = await dialog.showSaveDialog(mainWindow, {
        title: 'Export ChurchDesk Library as ZIP',
        defaultPath: path.join(app.getPath('documents'), `ChurchDesk-Library-${stamp}.zip`),
        filters: [{ name: 'ZIP Archive', extensions: ['zip'] }],
      });
      if (result.canceled || !result.filePath) return null;
      const outPath = result.filePath.toLowerCase().endsWith('.zip')
        ? result.filePath
        : `${result.filePath}.zip`;
      return libraryService!.exportLibraryToZip(outPath);
    }),
  );

  ipcMain.handle('library:import-zip', () =>
    wrapIpc(async () => {
      if (!mainWindow) return null;
      const result = await dialog.showOpenDialog(mainWindow, {
        title: 'Import ChurchDesk Library ZIP',
        filters: [{ name: 'ZIP Archive', extensions: ['zip'] }],
        properties: ['openFile'],
      });
      if (result.canceled || result.filePaths.length === 0) return null;
      const prevSettings = libraryService!.getSettings();
      const prevPinHash = prevSettings.ipadPinHash ?? null;
      const prevStream = prevSettings.streamServer;
      const report = await libraryService!.importLibraryFromZipPath(result.filePaths[0]);
      const nextSettings = libraryService!.getSettings();
      displayService?.broadcastSettings(sanitizeSettingsForRenderer(nextSettings));
      displayService?.broadcastTemplates(libraryService!.listTemplates());
      if ((nextSettings.ipadPinHash ?? null) !== prevPinHash) {
        ipadServer?.notifyPinChanged();
      }
      ipadServer?.broadcastLibraryUpdated();
      await syncStreamServerAfterLibraryChange(prevStream, false);
      return report;
    }),
  );

  ipcMain.handle('backup:create', () => wrapIpc(() => libraryService!.createBackup('manual')));

  ipcMain.handle('backup:restore', (_event, rawFilename: unknown) =>
    wrapIpc(async () => {
      if (typeof rawFilename !== 'string') throw new Error('Invalid backup filename.');
      const safeName = assertSafeFilename(rawFilename, '.zip');
      const prevSettings = libraryService!.getSettings();
      const prevPinHash = prevSettings.ipadPinHash ?? null;
      const prevStream = prevSettings.streamServer;
      const report = await libraryService!.restoreBackup(safeName);
      const nextSettings = libraryService!.getSettings();
      displayService?.broadcastSettings(sanitizeSettingsForRenderer(nextSettings));
      displayService?.broadcastTemplates(libraryService!.listTemplates());
      if ((nextSettings.ipadPinHash ?? null) !== prevPinHash) {
        ipadServer?.notifyPinChanged();
      }
      ipadServer?.broadcastLibraryUpdated();
      await syncStreamServerAfterLibraryChange(prevStream, true);
      return report;
    }),
  );

  ipcMain.handle('external:search-lyrics', (_event, rawQuery: unknown) =>
    wrapIpc(async () => {
      const url = buildWebLyricsSearchUrl(validateQueryString(rawQuery));
      const safeUrl = validateExternalHttpsUrl(url);
      await shell.openExternal(safeUrl);
    }),
  );

  ipcMain.handle('external:open-url', (_event, rawUrl: unknown) =>
    wrapIpc(async () => {
      if (typeof rawUrl !== 'string') throw new Error('Invalid URL.');
      const safeUrl = validateExternalHttpsUrl(rawUrl);
      await shell.openExternal(safeUrl);
    }),
  );

  // ---- Bibles & Scripture (Phase 3) ----

  ipcMain.handle('bible:list', () => wrapIpc(() => libraryService!.listBibles()));

  ipcMain.handle('bible:get', (_event, rawId: unknown) =>
    wrapIpc(() => {
      const bibleId = validateIdString(rawId, 'Bible ID');
      return libraryService!.getBible(bibleId);
    }),
  );

  ipcMain.handle('bible:lookup', (_event, payload: unknown) =>
    wrapIpc(() => {
      const { ref, translationIds } = validateBibleLookupInput(payload);
      return libraryService!.lookupPassage(ref, translationIds);
    }),
  );

  ipcMain.handle('bible:search', (_event, payload: unknown) =>
    wrapIpc(() => {
      const rawObj = typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : {};
      const query = validateQueryString(rawObj.query);
      const options = validateBibleSearchOptions(rawObj.options);
      return libraryService!.searchBible(query, options);
    }),
  );

  ipcMain.handle('bible:chooseAndPreviewFile', () =>
    wrapIpc(async () => {
      if (!mainWindow) return null;
      const result = await dialog.showOpenDialog(mainWindow, {
        title: 'Choose a Bible File to Preview (Zefania / OSIS / OpenSong / USFM / JSON)',
        filters: [
          { name: 'Bible Files', extensions: ['xml', 'usfm', 'sfm', 'json', 'txt'] },
          { name: 'All Files', extensions: ['*'] },
        ],
        properties: ['openFile'],
      });
      if (result.canceled || result.filePaths.length === 0) return null;
      const chosenPath = path.resolve(result.filePaths[0]);
      const preview = previewBibleFile(chosenPath);
      approvedBibleImportPaths.clear();
      approvedBibleImportPaths.add(chosenPath);
      return preview;
    }),
  );

  ipcMain.handle('bible:importConfirmed', (_event, payload: unknown) =>
    wrapIpc(async () => {
      // Strictly enforce licence confirmation & required fields on the backend
      const validated = validateBibleImportInput(payload);
      const resolvedPath = path.resolve(validated.filePath);
      if (!approvedBibleImportPaths.has(resolvedPath)) {
        throw new Error(
          'Import rejected: please select and preview the Bible file using the Choose Bible File button first.',
        );
      }
      const summary = await libraryService!.importBible({
        ...validated,
        filePath: resolvedPath,
      });
      approvedBibleImportPaths.delete(resolvedPath);
      return summary;
    }),
  );

  ipcMain.handle('bible:delete', (_event, rawId: unknown) =>
    wrapIpc(async () => {
      const bibleId = validateIdString(rawId, 'Bible ID');
      await libraryService!.deleteBible(bibleId);
    }),
  );

  // ---- Slide Templates (Phase 4) ----

  ipcMain.handle('template:list', () => wrapIpc(() => libraryService!.listTemplates()));

  ipcMain.handle('template:save', (_event, rawTemplate: unknown) =>
    wrapIpc(async () => {
      const validated = validateTemplateInput(rawTemplate);
      const saved = await libraryService!.saveTemplate(validated);
      displayService?.broadcastTemplates(libraryService!.listTemplates());
      return saved;
    }),
  );

  ipcMain.handle('template:delete', (_event, rawId: unknown) =>
    wrapIpc(async () => {
      const templateId = validateIdString(rawId, 'template ID');
      await libraryService!.deleteTemplate(templateId);
      const next = libraryService!.listTemplates();
      displayService?.broadcastTemplates(next);
      return next;
    }),
  );

  // ---- Media Library (Phase 4) ----

  ipcMain.handle('media:getLibrary', () =>
    wrapIpc(() => libraryService!.getMediaService().getLibrary()),
  );

  ipcMain.handle('media:importDialog', () =>
    wrapIpc(async () => {
      if (!mainWindow) return null;
      const extensions = ALLOWED_MEDIA_EXTENSIONS.map((ext) => ext.slice(1));
      const result = await dialog.showOpenDialog(mainWindow, {
        title: 'Import Background Images or Videos',
        filters: [
          { name: 'Images & Videos', extensions },
          { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] },
          { name: 'Videos', extensions: ['mp4', 'webm', 'mov', 'm4v'] },
        ],
        properties: ['openFile', 'multiSelections'],
      });
      if (result.canceled || result.filePaths.length === 0) return null;

      const mediaService = libraryService!.getMediaService();
      const imported: MediaItem[] = [];
      const rejected: string[] = [];
      for (const filePath of result.filePaths) {
        try {
          imported.push(mediaService.importMediaFile(filePath));
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Invalid file.';
          rejected.push(`${path.basename(filePath)}: ${msg}`);
        }
      }
      return { imported, rejected };
    }),
  );

  ipcMain.handle('media:updateItem', (_event, payload: unknown) =>
    wrapIpc(() => {
      const rawObj = typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : {};
      const itemId = validateIdString(rawObj.itemId, 'media item ID');
      return libraryService!.getMediaService().updateMediaItem(itemId, rawObj.patch);
    }),
  );

  ipcMain.handle('media:deleteItem', (_event, rawId: unknown) =>
    wrapIpc(() => {
      const itemId = validateIdString(rawId, 'media item ID');
      const mediaService = libraryService!.getMediaService();
      mediaService.deleteMediaItem(itemId);
      return mediaService.getLibrary();
    }),
  );

  ipcMain.handle('media:createPlaylist', (_event, rawName: unknown) =>
    wrapIpc(() => {
      const name = validateMediaPlaylistName(rawName);
      return libraryService!.getMediaService().createPlaylist(name);
    }),
  );

  ipcMain.handle('media:renamePlaylist', (_event, payload: unknown) =>
    wrapIpc(() => {
      const rawObj = typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : {};
      const playlistId = validateIdString(rawObj.playlistId, 'media playlist ID');
      const name = validateMediaPlaylistName(rawObj.name);
      return libraryService!.getMediaService().renamePlaylist(playlistId, name);
    }),
  );

  ipcMain.handle('media:deletePlaylist', (_event, rawId: unknown) =>
    wrapIpc(() => {
      const playlistId = validateIdString(rawId, 'media playlist ID');
      const mediaService = libraryService!.getMediaService();
      mediaService.deletePlaylist(playlistId);
      return mediaService.getLibrary();
    }),
  );

  ipcMain.handle('media:addToPlaylist', (_event, payload: unknown) =>
    wrapIpc(() => {
      const rawObj = typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : {};
      const playlistId = validateIdString(rawObj.playlistId, 'media playlist ID');
      const itemId = validateIdString(rawObj.itemId, 'media item ID');
      return libraryService!.getMediaService().addItemToPlaylist(playlistId, itemId);
    }),
  );

  ipcMain.handle('media:removeFromPlaylist', (_event, payload: unknown) =>
    wrapIpc(() => {
      const rawObj = typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : {};
      const playlistId = validateIdString(rawObj.playlistId, 'media playlist ID');
      const itemId = validateIdString(rawObj.itemId, 'media item ID');
      return libraryService!.getMediaService().removeItemFromPlaylist(playlistId, itemId);
    }),
  );

  ipcMain.handle('media:cleanupUnlinked', (_event, rawExtra: unknown) =>
    wrapIpc(() => {
      const extra = Array.isArray(rawExtra)
        ? rawExtra.filter((x): x is string => typeof x === 'string' && isSafeMediaFilename(x))
        : [];
      return libraryService!.getMediaService().cleanUpUnlinkedMedia({
        extraReferencedFilenames: extra,
      });
    }),
  );

  ipcMain.handle('media:openFolder', () =>
    wrapIpc(async () => {
      const mediaDir = libraryService!.getMediaDir();
      fs.mkdirSync(mediaDir, { recursive: true });
      const errMsg = await shell.openPath(mediaDir);
      if (errMsg) {
        throw new Error(`Could not open media folder: ${errMsg}`);
      }
    }),
  );

  ipcMain.handle('media:ended', (_event, payload: unknown) =>
    wrapIpc(() => {
      const rawObj = typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : {};
      const itemId = validateIdString(rawObj.itemId, 'media item ID');
      const revision =
        typeof rawObj.revision === 'number' && Number.isInteger(rawObj.revision) && rawObj.revision >= 0
          ? rawObj.revision
          : -1;
      if (revision < 0) return;
      const dedupeKey = `${itemId}:${revision}`;
      if (lastForwardedMediaEndedKey === dedupeKey) return;
      lastForwardedMediaEndedKey = dedupeKey;
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('media:ended', { itemId, revision });
      }
    }),
  );

  // ---- Stage Studio (Phase 5) ----

  ipcMain.handle('studio:get', () => wrapIpc(() => libraryService!.getStageStudio()));

  ipcMain.handle('studio:save', (_event, rawStudio: unknown) =>
    wrapIpc(async () => {
      const validated = validateStageStudioInput(rawStudio);
      return libraryService!.saveStageStudio(validated);
    }),
  );

  // ---- Displays & Live State ----

  ipcMain.handle('display:list', () => wrapIpc(() => displayService!.getDisplays()));
  ipcMain.handle('display:open-ids', () => wrapIpc(() => displayService!.getOpenOutputIds()));

  ipcMain.handle('display:open-output', (_event, payload: unknown) =>
    wrapIpc(() => {
      const rawObj = typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : {};
      const outputId = validateIdString(rawObj.outputId, 'output ID');
      const forcePreview = Boolean(rawObj.forcePreview);
      const output = libraryService!.getSettings().outputs.find((o) => o.id === outputId);
      if (!output) {
        throw new Error('That output screen no longer exists.');
      }
      displayService!.broadcastSettings(sanitizeSettingsForRenderer(libraryService!.getSettings()));
      displayService!.openOutputWindow(output, forcePreview);
    }),
  );

  ipcMain.handle('display:close-output', (_event, rawId: unknown) =>
    wrapIpc(() => {
      const outputId = validateIdString(rawId, 'output ID');
      displayService!.closeOutputWindow(outputId);
    }),
  );

  ipcMain.handle('display:identify', () =>
    wrapIpc(() => {
      displayService!.identifyScreens();
    }),
  );

  ipcMain.handle('display:dismiss-identify', () =>
    wrapIpc(() => {
      displayService!.closeIdentifyWindows();
    }),
  );

  ipcMain.handle('live:publish', (_event, rawState: unknown) =>
    wrapIpc(() => {
      const state = validateLiveStateInput(rawState);
      displayService!.broadcastLiveState(state);
      ipadServer?.broadcastLiveState(state);
      publishCurrentStreamPayload(state);
    }),
  );

  ipcMain.handle('live:get', () => wrapIpc(() => displayService!.getLastLiveState()));

  // ---- iPad Chord View (Phase 2) ----

  ipcMain.handle('ipad:status', () => wrapIpc(() => ipadServer!.getStatus()));

  ipcMain.handle('ipad:start', (_event, payload: unknown) =>
    wrapIpc(async () => {
      const rawObj = typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : {};
      const host = validateBindHost(rawObj.host);
      const currentSettings = libraryService!.getSettings();
      const port = validatePort(rawObj.port, currentSettings.ipadServerPort || DEFAULT_IPAD_PORT);
      const status = await ipadServer!.start({ host, port });
      if (port !== currentSettings.ipadServerPort) {
        libraryService!.saveSettings({ ...currentSettings, ipadServerPort: port });
      }
      return status;
    }),
  );

  ipcMain.handle('ipad:stop', () => wrapIpc(() => ipadServer!.stop()));

  ipcMain.handle('ipad:setPin', (_event, payload: unknown) =>
    wrapIpc(() => {
      const rawObj = typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : {};
      const shouldGenerate = Boolean(rawObj.generateRandom);
      const rawPin = shouldGenerate ? generateRandomPin(6) : String(rawObj.pin ?? '');
      const validPin = validatePinFormat(rawPin);
      const pinHash = hashPin(validPin);
      const current = libraryService!.getSettings();
      libraryService!.saveSettings({ ...current, ipadPinHash: pinHash });
      ipadServer?.notifyPinChanged();
      return {
        hasPin: true,
        ...(shouldGenerate ? { generatedPin: validPin } : {}),
      };
    }),
  );

  ipcMain.handle('ipad:clearPin', () =>
    wrapIpc(() => {
      const current = libraryService!.getSettings();
      libraryService!.saveSettings({ ...current, ipadPinHash: null });
      ipadServer?.notifyPinChanged();
      return { hasPin: false };
    }),
  );

  ipcMain.handle('ipad:exportPdf', (_event, payload: unknown) =>
    wrapIpc(async () => {
      if (!mainWindow) return null;
      const rawObj = typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : {};
      const scope = validateExportScope(rawObj.scope);
      const { songs, label } = resolveSongsForExport(scope, rawObj.songId, rawObj.playlistId);
      const stamp = new Date().toISOString().slice(0, 10);
      const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'chords';
      const saveResult = await dialog.showSaveDialog(mainWindow, {
        title: 'Export Printable Chord Sheet PDF',
        defaultPath: path.join(app.getPath('documents'), `ChurchDesk-${slug}-${stamp}.pdf`),
        filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
      });
      if (saveResult.canceled || !saveResult.filePath) return null;
      const outPath = saveResult.filePath.toLowerCase().endsWith('.pdf')
        ? saveResult.filePath
        : `${saveResult.filePath}.pdf`;

      const pdfResult = await exportChordPdfBytes(songs, {
        title: label,
        showChords: true,
      });
      fs.writeFileSync(outPath, pdfResult.bytes);
      return {
        filePath: outPath,
        songCount: pdfResult.songCount,
        warnings: pdfResult.warnings,
      };
    }),
  );

  ipcMain.handle('ipad:exportOfflineHtml', (_event, payload: unknown) =>
    wrapIpc(async () => {
      if (!mainWindow) return null;
      const rawObj = typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : {};
      const scope = validateExportScope(rawObj.scope);
      const { songs, playlists, label } = resolveSongsForExport(scope, rawObj.songId, rawObj.playlistId);
      const stamp = new Date().toISOString().slice(0, 10);
      const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'songbook';
      const saveResult = await dialog.showSaveDialog(mainWindow, {
        title: 'Export Offline HTML Songbook',
        defaultPath: path.join(app.getPath('documents'), `ChurchDesk-${slug}-${stamp}.html`),
        filters: [{ name: 'HTML File', extensions: ['html'] }],
      });
      if (saveResult.canceled || !saveResult.filePath) return null;
      const outPath = saveResult.filePath.toLowerCase().endsWith('.html')
        ? saveResult.filePath
        : `${saveResult.filePath}.html`;

      const html = exportOfflineHtmlSongbook(songs, playlists, {
        title: label,
        languages: libraryService!.getSettings().languages,
        defaultLang: 'en',
      });
      writeFileAtomicSync(outPath, html);
      return {
        filePath: outPath,
        songCount: songs.length,
        warnings: [],
      };
    }),
  );

  // ---- Audio Library & Playlists (Phase 6) ----

  ipcMain.handle('audio:getLibrary', () =>
    wrapIpc(() => libraryService!.getAudioService().getLibrary()),
  );

  ipcMain.handle('audio:importDialog', () =>
    wrapIpc(async () => {
      if (!mainWindow) return null;
      const extensions = ALLOWED_AUDIO_EXTENSIONS.map((ext) => ext.slice(1));
      const result = await dialog.showOpenDialog(mainWindow, {
        title: 'Import Background Music & Audio Files',
        filters: [{ name: 'Audio Files', extensions }],
        properties: ['openFile', 'multiSelections'],
      });
      if (result.canceled || result.filePaths.length === 0) return null;

      const audioService = libraryService!.getAudioService();
      const imported: AudioTrack[] = [];
      const rejected: string[] = [];
      for (const filePath of result.filePaths) {
        try {
          imported.push(audioService.importAudioFile(filePath));
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Invalid audio file.';
          rejected.push(`${path.basename(filePath)}: ${msg}`);
        }
      }
      return { imported, rejected };
    }),
  );

  ipcMain.handle('audio:importBuffer', (_event, payload: unknown) =>
    wrapIpc(() => {
      const { filename, bytes } = validateAudioBufferImport(payload);
      return libraryService!.getAudioService().importAudioBuffer(filename, bytes);
    }),
  );

  ipcMain.handle('audio:updateTrack', (_event, payload: unknown) =>
    wrapIpc(() => {
      const rawObj = typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : {};
      const trackId = validateIdString(rawObj.trackId, 'audio track ID');
      return libraryService!.getAudioService().updateTrack(trackId, rawObj.patch);
    }),
  );

  ipcMain.handle('audio:deleteTrack', (_event, rawId: unknown) =>
    wrapIpc(() => {
      const trackId = validateIdString(rawId, 'audio track ID');
      return libraryService!.getAudioService().deleteTrack(trackId);
    }),
  );

  ipcMain.handle('audio:createPlaylist', (_event, rawName: unknown) =>
    wrapIpc(() => {
      const name = validateMediaPlaylistName(rawName);
      return libraryService!.getAudioService().createPlaylist(name);
    }),
  );

  ipcMain.handle('audio:renamePlaylist', (_event, payload: unknown) =>
    wrapIpc(() => {
      const rawObj = typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : {};
      const playlistId = validateIdString(rawObj.playlistId, 'audio playlist ID');
      const name = validateMediaPlaylistName(rawObj.name);
      return libraryService!.getAudioService().renamePlaylist(playlistId, name);
    }),
  );

  ipcMain.handle('audio:deletePlaylist', (_event, rawId: unknown) =>
    wrapIpc(() => {
      const playlistId = validateIdString(rawId, 'audio playlist ID');
      return libraryService!.getAudioService().deletePlaylist(playlistId);
    }),
  );

  ipcMain.handle('audio:addToPlaylist', (_event, payload: unknown) =>
    wrapIpc(() => {
      const rawObj = typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : {};
      const playlistId = validateIdString(rawObj.playlistId, 'audio playlist ID');
      const trackId = validateIdString(rawObj.trackId, 'audio track ID');
      return libraryService!.getAudioService().addTrackToPlaylist(playlistId, trackId);
    }),
  );

  ipcMain.handle('audio:removeFromPlaylist', (_event, payload: unknown) =>
    wrapIpc(() => {
      const rawObj = typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : {};
      const playlistId = validateIdString(rawObj.playlistId, 'audio playlist ID');
      const trackId = validateIdString(rawObj.trackId, 'audio track ID');
      return libraryService!.getAudioService().removeTrackFromPlaylist(playlistId, trackId);
    }),
  );

  ipcMain.handle('audio:reorderPlaylist', (_event, payload: unknown) =>
    wrapIpc(() => {
      const rawObj = typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : {};
      const playlistId = validateIdString(rawObj.playlistId, 'audio playlist ID');
      const trackIds = validateAudioTrackIdList(rawObj.trackIds);
      return libraryService!.getAudioService().reorderPlaylistTracks(playlistId, trackIds);
    }),
  );

  ipcMain.handle('audio:openFolder', () =>
    wrapIpc(async () => {
      const audioDir = libraryService!.getAudioDir();
      fs.mkdirSync(audioDir, { recursive: true });
      const errMsg = await shell.openPath(audioDir);
      if (errMsg) {
        throw new Error(`Could not open audio folder: ${errMsg}`);
      }
    }),
  );

  // ---- Stream / OBS Lower Thirds & NDI Readiness (Phase 6) ----

  ipcMain.handle('stream:status', () => wrapIpc(() => streamServer!.getStatus()));

  ipcMain.handle('stream:start', (_event, payload: unknown) =>
    wrapIpc(async () => {
      const rawObj = typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : {};
      const currentSettings = libraryService!.getSettings();
      const currentStream = currentSettings.streamServer ?? createDefaultStreamServerSettings();
      const host = validateBindHost(rawObj.host, currentStream.host || '127.0.0.1');
      const port = validatePort(rawObj.port, currentStream.port || DEFAULT_STREAM_PORT);
      const status = await streamServer!.start({ host, port });
      if (host !== currentStream.host || port !== currentStream.port) {
        libraryService!.saveSettings({
          ...currentSettings,
          streamServer: {
            ...currentStream,
            host,
            port: status.port,
          },
        });
      }
      return status;
    }),
  );

  ipcMain.handle('stream:stop', () => wrapIpc(() => streamServer!.stop()));

  ipcMain.handle('stream:refreshToken', () =>
    wrapIpc(() => {
      const currentSettings = libraryService!.getSettings();
      const currentStream = currentSettings.streamServer ?? createDefaultStreamServerSettings();
      const nextToken = crypto.randomBytes(24).toString('base64url');
      libraryService!.saveSettings({
        ...currentSettings,
        streamServer: {
          ...currentStream,
          streamToken: nextToken,
        },
      });
      return streamServer!.setToken(nextToken);
    }),
  );

  ipcMain.handle('stream:openPreview', () =>
    wrapIpc(async () => {
      const status = streamServer!.getStatus();
      if (!status.running) {
        throw new Error('Stream server is not running. Start it in Broadcast → Stream Links first.');
      }
      const streamCfg = libraryService!.getSettings().streamServer;
      const token = streamCfg?.streamToken || '';
      const rawUrl = streamCfg?.localReadOnlyNoToken
        ? `http://127.0.0.1:${status.port}/lower3rd`
        : `http://127.0.0.1:${status.port}/lower3rd?token=${encodeURIComponent(token)}`;
      const parsed = new URL(rawUrl);
      if (
        parsed.protocol !== 'http:' ||
        parsed.hostname !== '127.0.0.1' ||
        Number(parsed.port) !== status.port
      ) {
        throw new Error('Invalid local preview URL.');
      }
      await shell.openExternal(parsed.toString());
    }),
  );

  ipcMain.handle('stream:publishState', (_event, payload: unknown) =>
    wrapIpc(() => {
      const rawObj = typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : {};
      const nextLive =
        rawObj.liveState !== undefined ? validateLiveStateInput(rawObj.liveState) : undefined;
      if ('activeSpeakerCard' in rawObj) {
        currentActiveSpeakerCard = validateActiveSpeakerCardInput(rawObj.activeSpeakerCard);
      }
      publishCurrentStreamPayload(nextLive, currentActiveSpeakerCard);
    }),
  );

  ipcMain.handle('ndi:status', () => wrapIpc(() => detectNdiRuntime()));

  // Presentations & Importers (Phase 7)
  ipcMain.handle('presentation:list', () => wrapIpc(() => libraryService!.listPresentations()));

  ipcMain.handle('presentation:save', (_event, deckInput: unknown) =>
    wrapIpc(() => {
      const validated = validatePresentationInput(deckInput);
      return libraryService!.savePresentation(validated);
    }),
  );

  ipcMain.handle('presentation:delete', (_event, deckId: unknown) =>
    wrapIpc(() => libraryService!.deletePresentation(validateIdString(deckId, 'presentation ID'))),
  );

  ipcMain.handle('presentation:importDialog', () =>
    wrapIpc(async () => {
      if (!mainWindow) return null;
      const result = await dialog.showOpenDialog(mainWindow, {
        title: 'Import Presentation (.pptx, .odp, .pdf)',
        properties: ['openFile'],
        filters: [{ name: 'Presentations', extensions: ['pptx', 'odp', 'pdf'] }],
      });
      if (result.canceled || result.filePaths.length === 0) return null;
      const imported = await importPresentationFile(result.filePaths[0]);
      let finalDeck = imported.deck;
      const warnings = [...imported.warnings];
      const tools = detectExternalTools();
      if (tools.libreOfficeInstalled || path.extname(result.filePaths[0]).toLowerCase() === '.pdf') {
        try {
          const rast = await rasterizePresentationSlides({
            sourceFilePath: result.filePaths[0],
            deck: finalDeck,
            mediaService: libraryService!.getMediaService(),
          });
          finalDeck = rast.deck;
          warnings.push(...rast.warnings);
          if (rast.slidesRasterized > 0) {
            warnings.push(`Rendered ${rast.slidesRasterized} slide image(s) locally into your media library.`);
          }
        } catch (err) {
          warnings.push(
            err instanceof Error
              ? `Slide image rendering skipped: ${err.message}`
              : 'Slide image rendering skipped; extracted text slides were saved.',
          );
        }
      }
      const saved = libraryService!.savePresentation(finalDeck);
      return { deck: saved, warnings };
    }),
  );

  ipcMain.handle('propresenter:previewDialog', () =>
    wrapIpc(async () => {
      if (!mainWindow) return null;
      const result = await dialog.showOpenDialog(mainWindow, {
        title: 'Import ProPresenter Song (.pro, .pro6, .proBundle)',
        properties: ['openFile'],
        filters: [{ name: 'ProPresenter Files', extensions: ['pro', 'pro6', 'proBundle', 'xml', 'json'] }],
      });
      if (result.canceled || result.filePaths.length === 0) return null;
      return previewProPresenterFile(result.filePaths[0]);
    }),
  );

  ipcMain.handle('tools:status', () => wrapIpc(() => detectExternalTools()));

  ipcMain.handle('media:importBuffer', (_event, payload: unknown) =>
    wrapIpc(() => {
      const { filename, bytes } = validateMediaBufferImport(payload);
      return libraryService!.getMediaService().importBuffer(filename, bytes);
    }),
  );

  ipcMain.handle('media:convertToMp4', (_event, itemId: unknown) =>
    wrapIpc(async () => {
      const safeId = validateIdString(itemId, 'media item ID');
      const result = await transcodeMediaItemToMp4({
        mediaService: libraryService!.getMediaService(),
        itemId: safeId,
      });
      return result.mediaItem;
    }),
  );

  // Phone Remote Control (Phase 7 — completely separate PIN & session from read-only iPad view)
  ipcMain.handle('remote:status', () => wrapIpc(() => remoteServer!.getStatus()));

  ipcMain.handle('remote:start', (_event, rawOptions: unknown) =>
    wrapIpc(async () => {
      const opts = typeof rawOptions === 'object' && rawOptions !== null ? (rawOptions as Record<string, unknown>) : {};
      const host = validateBindHost(opts.host, '0.0.0.0');
      const currentSettings = libraryService!.getSettings();
      const port = validatePort(opts.port, currentSettings.remoteServerPort || DEFAULT_REMOTE_PORT);
      if (port !== currentSettings.remoteServerPort) {
        libraryService!.saveSettings({ ...currentSettings, remoteServerPort: port });
      }
      return remoteServer!.start({ host, port });
    }),
  );

  ipcMain.handle('remote:stop', () => wrapIpc(() => remoteServer!.stop()));

  ipcMain.handle('remote:setPin', (_event, rawOptions: unknown) =>
    wrapIpc(() => {
      const opts = typeof rawOptions === 'object' && rawOptions !== null ? (rawOptions as Record<string, unknown>) : {};
      const generate = opts.generateRandom === true;
      const pinValue = generate ? generateRandomPin(6) : validatePinFormat(String(opts.pin ?? '').trim());
      const pinHash = hashPin(pinValue);
      const currentSettings = libraryService!.getSettings();
      libraryService!.saveSettings({ ...currentSettings, remotePinHash: pinHash });
      remoteServer!.revokeAllSessions();
      return generate ? { hasPin: true, generatedPin: pinValue } : { hasPin: true };
    }),
  );

  ipcMain.handle('remote:clearPin', () =>
    wrapIpc(() => {
      const currentSettings = libraryService!.getSettings();
      libraryService!.saveSettings({ ...currentSettings, remotePinHash: null });
      remoteServer!.revokeAllSessions();
      return { hasPin: false };
    }),
  );

  ipcMain.handle('remote:publishState', (_event, snapshot: unknown) =>
    wrapIpc(() => {
      if (typeof snapshot === 'object' && snapshot !== null && !Array.isArray(snapshot)) {
        remoteServer?.broadcastState(snapshot as RemoteLiveSnapshot);
      }
    }),
  );

  // Local Opt-in MCP Server (Phase 7 — loopback 127.0.0.1 only, off by default)
  ipcMain.handle('mcp:status', () => wrapIpc(() => mcpServer!.getStatus()));

  ipcMain.handle('mcp:setEnabled', (_event, rawPayload: unknown) =>
    wrapIpc(async () => {
      const p = typeof rawPayload === 'object' && rawPayload !== null ? (rawPayload as Record<string, unknown>) : {};
      const enabled = p.enabled === true;
      const cur = libraryService!.getSettings();
      const curMcp = cur.mcp ?? createDefaultMcpSettings();
      const port = validatePort(p.port, curMcp.port || DEFAULT_MCP_PORT);
      const token = curMcp.token && curMcp.token.length >= 16 ? curMcp.token : crypto.randomBytes(24).toString('base64url');
      libraryService!.saveSettings({
        ...cur,
        mcp: { enabled, port, token },
      });
      if (enabled) {
        return mcpServer!.start(port);
      }
      return mcpServer!.stop();
    }),
  );

  ipcMain.handle('mcp:rotateToken', () =>
    wrapIpc(() => {
      const cur = libraryService!.getSettings();
      const curMcp = cur.mcp ?? createDefaultMcpSettings();
      const nextToken = crypto.randomBytes(24).toString('base64url');
      libraryService!.saveSettings({
        ...cur,
        mcp: { ...curMcp, token: nextToken },
      });
      return { status: mcpServer!.getStatus(), token: nextToken };
    }),
  );

  ipcMain.handle('mcp:revealToken', () =>
    wrapIpc(() => {
      const cur = libraryService!.getSettings();
      const token = cur.mcp?.token || '';
      if (!token || token.length < 16) {
        const nextToken = crypto.randomBytes(24).toString('base64url');
        const curMcp = cur.mcp ?? createDefaultMcpSettings();
        libraryService!.saveSettings({ ...cur, mcp: { ...curMcp, token: nextToken } });
        return nextToken;
      }
      return token;
    }),
  );

  // Incremental GitHub Releases Auto-Updater
  ipcMain.handle('updater:getState', () => wrapIpc(() => updateService!.getState()));

  ipcMain.handle('updater:check', () => wrapIpc(() => updateService!.checkForUpdates()));

  ipcMain.handle('updater:download', () => wrapIpc(() => updateService!.downloadUpdate()));

  ipcMain.handle('updater:setAutoDownload', (_event, enabled: unknown) =>
    wrapIpc(() => {
      const next = enabled === true;
      const cur = libraryService!.getSettings();
      libraryService!.saveSettings({ ...cur, autoDownloadUpdates: next });
      return updateService!.setAutoDownload(next);
    }),
  );

  ipcMain.handle('updater:restartAndInstall', () =>
    wrapIpc(() => {
      updateService!.quitAndInstall();
    }),
  );
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    installStrictCsp();

    const initialLibraryPath = loadBootstrapLibraryPath();
    libraryService = new LibraryService({
      libraryPath: initialLibraryPath,
      onLibraryPathChanged: saveBootstrapLibraryPath,
    });

    const snapshot = await libraryService.initialize({ createStartupBackup: true });

    // Register strict cdmedia:// local media handler (blocks traversal, symlinks, disallowed extensions)
    protocol.handle('cdmedia', (request) => {
      const mediaDir = libraryService!.getMediaDir();
      const rangeHeader = request.headers.get('range');
      return serveCdmediaResponse(request.url, mediaDir, rangeHeader);
    });

    // Register strict cdaudio:// local audio handler (blocks traversal, symlinks, includes CORS for Web Audio)
    protocol.handle('cdaudio', (request) => {
      const audioDir = libraryService!.getAudioDir();
      return serveCdaudioResponse(request.url, audioDir, request);
    });

    displayService = new DisplayService({
      preloadPath: getPreloadPath(),
      projectorHtmlPath: path.join(getDistDir(), 'projector.html'),
      onOpenOutputsChanged: (openIds) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('display:open-changed', openIds);
        }
      },
    });
    displayService.broadcastSettings(sanitizeSettingsForRenderer(snapshot.settings));
    displayService.broadcastTemplates(libraryService.listTemplates());

    ipadServer = new IpadServer({
      webRootDir: getIpadWebDir(),
      fontsAssetsDir: path.join(getDistDir(), 'assets'),
      getSongs: () => libraryService!.loadAllSongs(),
      getSong: (songId) => libraryService!.getSong(songId),
      getPlaylists: () => libraryService!.listPlaylists(),
      getLanguages: () => libraryService!.getSettings().languages,
      getPinHash: () => libraryService!.getSettings().ipadPinHash,
      onStatusChanged: (status) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('ipad:status-changed', status);
        }
      },
    });
    ipadServer.broadcastLiveState(displayService.getLastLiveState());

    const streamCfg = snapshot.settings.streamServer ?? createDefaultStreamServerSettings();
    streamServer = new StreamServer({
      webRootDir: getIpadWebDir(),
      fontsAssetsDir: path.join(getDistDir(), 'assets'),
      getStreamToken: () => libraryService!.getSettings().streamServer?.streamToken || '',
      getLocalReadOnlyNoToken: () =>
        Boolean(libraryService!.getSettings().streamServer?.localReadOnlyNoToken),
      onStatusChanged: (status) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('stream:status-changed', status);
        }
      },
    });
    publishCurrentStreamPayload(displayService.getLastLiveState(), null);
    try {
      await streamServer.start({ host: streamCfg.host, port: streamCfg.port });
    } catch {
      try {
        await streamServer.start({ host: streamCfg.host, port: 0 });
      } catch {
        // Keep app usable even if local socket bind is blocked
      }
    }

    remoteServer = new RemoteServer({
      webRootDir: getIpadWebDir(),
      getPinHash: () => libraryService!.getSettings().remotePinHash,
      onCommand: (cmd) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('remote:command', cmd);
        }
      },
      onStatusChanged: (status) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('remote:status-changed', status);
        }
      },
    });

    mcpServer = new McpServer({
      listSongs: () => libraryService!.getSongSummaries(),
      getSong: (songId) => libraryService!.getSong(songId),
      saveSong: (song, isNew) => libraryService!.saveSong(song, { isNew }),
      listPlaylists: () => libraryService!.listPlaylists(),
      savePlaylist: (playlist) => libraryService!.savePlaylist(playlist),
      listPresentations: () => libraryService!.listPresentations(),
      savePresentation: (deck) => libraryService!.savePresentation(deck),
      listTemplates: () =>
        libraryService!.listTemplates().map((t) => ({ id: t.id, name: t.name })),
      listMedia: () =>
        libraryService!.getMediaService().getLibrary().items.map((i) => ({ id: i.id, name: i.name, kind: i.kind })),
      listLooks: () =>
        libraryService!.getStageStudio().looks.map((l) => ({ id: l.id, name: l.name })),
      getToken: () => libraryService!.getSettings().mcp?.token || '',
      onStatusChanged: (status) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('mcp:status-changed', status);
        }
      },
      onLibraryMutated: (kind) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('library:mutated', kind);
        }
      },
    });
    if (snapshot.settings.mcp?.enabled) {
      try {
        await mcpServer.start(snapshot.settings.mcp.port || DEFAULT_MCP_PORT);
      } catch {
        // Stay usable if loopback port is busy
      }
    }

    const notifyDisplays = () => {
      if (mainWindow && !mainWindow.isDestroyed() && displayService) {
        mainWindow.webContents.send('display:changed', displayService.getDisplays());
      }
    };
    screen.on('display-added', notifyDisplays);
    screen.on('display-removed', notifyDisplays);
    screen.on('display-metrics-changed', notifyDisplays);

    registerIpcHandlers();
    updateService = new UpdateService({
      currentVersion: app.isPackaged ? app.getVersion() : APP_VERSION,
      isPackaged: app.isPackaged,
      autoDownload: snapshot.settings.autoDownloadUpdates !== false,
      onStateChanged: (state) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('updater:state-changed', state);
        }
      },
    });
    updateService.initialize();
    mainWindow = createMainWindow();

    // Silent background update check 6 seconds after launch (zero disruption if offline)
    setTimeout(() => {
      void updateService?.checkForUpdates({ silent: true });
    }, 6000);

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        mainWindow = createMainWindow();
      }
    });
  });

  app.on('before-quit', () => {
    void ipadServer?.stop();
    void streamServer?.stop();
    void remoteServer?.stop();
    void mcpServer?.stop();
  });

  app.on('will-quit', () => {
    void ipadServer?.stop();
    void streamServer?.stop();
    void remoteServer?.stop();
    void mcpServer?.stop();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
