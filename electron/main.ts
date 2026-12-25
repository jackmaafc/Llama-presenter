import { app, BrowserWindow, dialog, ipcMain, screen, session, shell } from 'electron';
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import { APP_VERSION, DEFAULT_IPAD_PORT } from '../src/shared/defaults';
import { buildWebLyricsSearchUrl } from '../src/shared/searchIndex';
import type {
  AppSettings,
  IpadOfflineScope,
  LibrarySnapshot,
  OperationResult,
  Playlist,
  Song,
} from '../src/shared/types';
import { writeFileAtomicSync } from './services/atomicFile';
import { previewBibleFile } from './services/bibleParser';
import { exportChordPdfBytes, exportOfflineHtmlSongbook } from './services/chordExport';
import { DisplayService } from './services/displayService';
import { IpadServer } from './services/ipadServer';
import {
  validateBibleImportInput,
  validateBibleLookupInput,
  validateBibleSearchOptions,
  validateBindHost,
  validateExportScope,
  validateIdString,
  validateLiveStateInput,
  validatePlaylistInput,
  validatePort,
  validateQueryString,
  validateSettingsPatch,
  validateSongInput,
} from './services/ipcValidation';
import { LibraryService } from './services/libraryService';
import { generateRandomPin, hashPin, validatePinFormat } from './services/pinAuth';
import { assertSafeFilename, validateExternalHttpsUrl } from './services/security';

let mainWindow: BrowserWindow | null = null;
let libraryService: LibraryService | null = null;
let displayService: DisplayService | null = null;
let ipadServer: IpadServer | null = null;
/** Tracks absolute file paths explicitly picked by the user via the Bible open dialog. */
const approvedBibleImportPaths = new Set<string>();

/** Removes the scrypt PIN hash before sending settings to any renderer/projector window. */
function sanitizeSettingsForRenderer(settings: AppSettings): AppSettings {
  const { ipadPinHash: _omitted, ...safe } = settings;
  return safe;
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
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data:; connect-src 'self';";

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
    wrapIpc(() => {
      const next = validateSettingsPatch(libraryService!.getSettings(), rawPatch);
      const saved = libraryService!.saveSettings(next);
      const safe = sanitizeSettingsForRenderer(saved);
      displayService?.broadcastSettings(safe);
      displayService?.syncOutputsWithSettings(safe);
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
      const newPath = result.filePaths[0];
      const snap = await libraryService!.switchLibraryPath(newPath);
      const safeSnap = sanitizeSnapshotForRenderer(snap);
      displayService?.broadcastSettings(safeSnap.settings);
      ipadServer?.notifyPinChanged();
      ipadServer?.broadcastLibraryUpdated();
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
      const prevPinHash = libraryService!.getSettings().ipadPinHash ?? null;
      const report = await libraryService!.importLibraryFromZipPath(result.filePaths[0]);
      const nextSettings = libraryService!.getSettings();
      displayService?.broadcastSettings(sanitizeSettingsForRenderer(nextSettings));
      if ((nextSettings.ipadPinHash ?? null) !== prevPinHash) {
        ipadServer?.notifyPinChanged();
      }
      ipadServer?.broadcastLibraryUpdated();
      return report;
    }),
  );

  ipcMain.handle('backup:create', () => wrapIpc(() => libraryService!.createBackup('manual')));

  ipcMain.handle('backup:restore', (_event, rawFilename: unknown) =>
    wrapIpc(async () => {
      if (typeof rawFilename !== 'string') throw new Error('Invalid backup filename.');
      const safeName = assertSafeFilename(rawFilename, '.zip');
      const prevPinHash = libraryService!.getSettings().ipadPinHash ?? null;
      const report = await libraryService!.restoreBackup(safeName);
      const nextSettings = libraryService!.getSettings();
      displayService?.broadcastSettings(sanitizeSettingsForRenderer(nextSettings));
      if ((nextSettings.ipadPinHash ?? null) !== prevPinHash) {
        ipadServer?.notifyPinChanged();
      }
      ipadServer?.broadcastLibraryUpdated();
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

    const notifyDisplays = () => {
      if (mainWindow && !mainWindow.isDestroyed() && displayService) {
        mainWindow.webContents.send('display:changed', displayService.getDisplays());
      }
    };
    screen.on('display-added', notifyDisplays);
    screen.on('display-removed', notifyDisplays);
    screen.on('display-metrics-changed', notifyDisplays);

    registerIpcHandlers();
    mainWindow = createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        mainWindow = createMainWindow();
      }
    });
  });

  app.on('before-quit', () => {
    void ipadServer?.stop();
  });

  app.on('will-quit', () => {
    void ipadServer?.stop();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
