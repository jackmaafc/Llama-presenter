import { app, BrowserWindow, dialog, ipcMain, screen, session, shell } from 'electron';
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import { APP_VERSION } from '../src/shared/defaults';
import { buildWebLyricsSearchUrl } from '../src/shared/searchIndex';
import type { OperationResult } from '../src/shared/types';
import { writeFileAtomicSync } from './services/atomicFile';
import { DisplayService } from './services/displayService';
import {
  validateIdString,
  validateLiveStateInput,
  validatePlaylistInput,
  validateQueryString,
  validateSettingsPatch,
  validateSongInput,
} from './services/ipcValidation';
import { LibraryService } from './services/libraryService';
import { assertSafeFilename, validateExternalHttpsUrl } from './services/security';

let mainWindow: BrowserWindow | null = null;
let libraryService: LibraryService | null = null;
let displayService: DisplayService | null = null;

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

  ipcMain.handle('library:snapshot', () => wrapIpc(() => libraryService!.getSnapshot()));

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
      return libraryService!.saveSong(song, { isNew });
    }),
  );

  ipcMain.handle('song:delete', (_event, rawId: unknown) =>
    wrapIpc(async () => {
      const songId = validateIdString(rawId, 'song ID');
      await libraryService!.deleteSong(songId);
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
      return libraryService!.savePlaylist(playlist);
    }),
  );

  ipcMain.handle('playlist:delete', (_event, rawId: unknown) =>
    wrapIpc(async () => {
      const playlistId = validateIdString(rawId, 'playlist ID');
      await libraryService!.deletePlaylist(playlistId);
    }),
  );

  ipcMain.handle('settings:get', () => wrapIpc(() => libraryService!.getSettings()));

  ipcMain.handle('settings:save', (_event, rawPatch: unknown) =>
    wrapIpc(() => {
      const next = validateSettingsPatch(libraryService!.getSettings(), rawPatch);
      const saved = libraryService!.saveSettings(next);
      displayService?.broadcastSettings(saved);
      displayService?.syncOutputsWithSettings(saved);
      return saved;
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
      displayService?.broadcastSettings(snap.settings);
      return snap;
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
      const report = await libraryService!.importLibraryFromZipPath(result.filePaths[0]);
      displayService?.broadcastSettings(libraryService!.getSettings());
      return report;
    }),
  );

  ipcMain.handle('backup:create', () => wrapIpc(() => libraryService!.createBackup('manual')));

  ipcMain.handle('backup:restore', (_event, rawFilename: unknown) =>
    wrapIpc(async () => {
      if (typeof rawFilename !== 'string') throw new Error('Invalid backup filename.');
      const safeName = assertSafeFilename(rawFilename, '.zip');
      const report = await libraryService!.restoreBackup(safeName);
      displayService?.broadcastSettings(libraryService!.getSettings());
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
      displayService!.broadcastSettings(libraryService!.getSettings());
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
    }),
  );

  ipcMain.handle('live:get', () => wrapIpc(() => displayService!.getLastLiveState()));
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
    displayService.broadcastSettings(snapshot.settings);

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

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
