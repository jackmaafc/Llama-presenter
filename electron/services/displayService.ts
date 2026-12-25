import { BrowserWindow, screen } from 'electron';
import path from 'path';
import { pathToFileURL } from 'url';
import type { AppSettings, DisplayInfo, LiveState, OutputConfig } from '../../src/shared/types';
import type { SlideTemplate } from '../../src/shared/templates';

export interface DisplayServiceOptions {
  preloadPath: string;
  projectorHtmlPath: string;
  onOpenOutputsChanged?: (openIds: string[]) => void;
}

export class DisplayService {
  private preloadPath: string;
  private projectorHtmlPath: string;
  private outputWindows = new Map<string, { win: BrowserWindow; isPreview: boolean; displayId: string | null }>();
  private identifyWindows: BrowserWindow[] = [];
  private identifyTimer: NodeJS.Timeout | null = null;
  private onOpenOutputsChanged?: (openIds: string[]) => void;

  private lastLiveState: LiveState = {
    songId: null,
    songTitle: '',
    playlistId: null,
    playlistItemId: null,
    activeSlideIndex: null,
    totalSlides: 0,
    slide: null,
    cleared: true,
    updatedAt: Date.now(),
  };
  private lastSettings: AppSettings | null = null;
  private lastTemplates: SlideTemplate[] | null = null;

  constructor(options: DisplayServiceOptions) {
    this.preloadPath = options.preloadPath;
    this.projectorHtmlPath = options.projectorHtmlPath;
    this.onOpenOutputsChanged = options.onOpenOutputsChanged;
  }

  getDisplays(): DisplayInfo[] {
    const primaryId = screen.getPrimaryDisplay().id;
    const all = screen.getAllDisplays();
    return all.map((d, idx) => ({
      id: String(d.id),
      label: d.label?.trim() || (d.id === primaryId ? 'Primary Display' : `Display ${idx + 1}`),
      index: idx + 1,
      width: d.bounds.width,
      height: d.bounds.height,
      x: d.bounds.x,
      y: d.bounds.y,
      scaleFactor: d.scaleFactor || 1,
      isPrimary: d.id === primaryId,
    }));
  }

  getOpenOutputIds(): string[] {
    return Array.from(this.outputWindows.keys()).filter((id) => {
      const entry = this.outputWindows.get(id);
      return entry && !entry.win.isDestroyed();
    });
  }

  private notifyOpenChanged(): void {
    this.onOpenOutputsChanged?.(this.getOpenOutputIds());
  }

  private applySecurityGuards(win: BrowserWindow): void {
    const projectorUrl = pathToFileURL(path.resolve(this.projectorHtmlPath)).href.toLowerCase();
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (event, url) => {
      const normalized = url.toLowerCase();
      const allowed =
        normalized === projectorUrl ||
        normalized.startsWith(`${projectorUrl}?`) ||
        normalized.startsWith(`${projectorUrl}#`);
      if (!allowed) {
        event.preventDefault();
      }
    });
  }

  openOutputWindow(output: OutputConfig, forcePreview = false): void {
    const existing = this.outputWindows.get(output.id);
    const displays = screen.getAllDisplays();
    const matchedDisplay = !forcePreview && output.displayId && output.displayId !== 'preview'
      ? displays.find((d) => String(d.id) === output.displayId)
      : undefined;

    const shouldBePreview = forcePreview || !matchedDisplay;

    if (existing && !existing.win.isDestroyed()) {
      if (existing.isPreview === shouldBePreview) {
        existing.displayId = matchedDisplay ? String(matchedDisplay.id) : null;
        if (matchedDisplay) {
          existing.win.setBounds(matchedDisplay.bounds);
          existing.win.setFullScreen(true);
        }
        existing.win.show();
        existing.win.focus();
        this.sendStateToWindow(existing.win);
        return;
      }
      // Mode changed (preview <-> physical fullscreen): recreate cleanly
      this.outputWindows.delete(output.id);
      existing.win.close();
    }

    const winOptions: Electron.BrowserWindowConstructorOptions = {
      title: shouldBePreview ? `ChurchDesk Preview — ${output.name}` : `ChurchDesk — ${output.name}`,
      backgroundColor: output.backgroundColor || '#0D0D10',
      show: false,
      autoHideMenuBar: true,
      webPreferences: {
        preload: this.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false,
      },
    };

    if (shouldBePreview) {
      winOptions.width = 960;
      winOptions.height = 540;
      winOptions.minWidth = 480;
      winOptions.minHeight = 270;
      winOptions.frame = true;
      winOptions.resizable = true;
    } else if (matchedDisplay) {
      winOptions.x = matchedDisplay.bounds.x;
      winOptions.y = matchedDisplay.bounds.y;
      winOptions.width = matchedDisplay.bounds.width;
      winOptions.height = matchedDisplay.bounds.height;
      winOptions.frame = false;
      winOptions.resizable = false;
      winOptions.skipTaskbar = false;
    }

    const win = new BrowserWindow(winOptions);
    this.applySecurityGuards(win);

    if (!shouldBePreview && matchedDisplay) {
      win.setAlwaysOnTop(true, 'screen-saver');
      win.setFullScreen(true);
    }

    win.once('ready-to-show', () => {
      if (!win.isDestroyed()) {
        win.show();
        this.sendStateToWindow(win);
      }
    });

    win.on('closed', () => {
      // Guard against async 'closed' firing after a replacement window reused output.id
      if (this.outputWindows.get(output.id)?.win === win) {
        this.outputWindows.delete(output.id);
        this.notifyOpenChanged();
      }
    });

    this.outputWindows.set(output.id, {
      win,
      isPreview: shouldBePreview,
      displayId: matchedDisplay ? String(matchedDisplay.id) : null,
    });
    this.notifyOpenChanged();

    const query: Record<string, string> = {
      mode: 'output',
      outputId: output.id,
      preview: shouldBePreview ? '1' : '0',
    };
    void win.loadFile(this.projectorHtmlPath, { query });
  }

  closeOutputWindow(outputId: string): void {
    const existing = this.outputWindows.get(outputId);
    if (existing && !existing.win.isDestroyed()) {
      existing.win.close();
    }
    this.outputWindows.delete(outputId);
    this.notifyOpenChanged();
  }

  /** Opens/closes/updates output windows to match enabled outputs and display assignments. */
  syncOutputsWithSettings(settings: AppSettings): void {
    this.lastSettings = settings;
    const validIds = new Set(settings.outputs.map((o) => o.id));
    const displays = screen.getAllDisplays();

    for (const [id, entry] of Array.from(this.outputWindows.entries())) {
      const cfg = settings.outputs.find((o) => o.id === id);
      if (!validIds.has(id) || !cfg || !cfg.enabled) {
        this.outputWindows.delete(id);
        if (!entry.win.isDestroyed()) entry.win.close();
        continue;
      }

      if (!entry.win.isDestroyed()) {
        entry.win.setBackgroundColor(cfg.backgroundColor || '#0D0D10');
        // Move non-preview fullscreen window if target physical display changed
        const desiredDisplayId = cfg.displayId && cfg.displayId !== 'preview' ? cfg.displayId : null;
        if (!entry.isPreview && desiredDisplayId && desiredDisplayId !== entry.displayId) {
          const target = displays.find((d) => String(d.id) === desiredDisplayId);
          if (target) {
            entry.displayId = String(target.id);
            entry.win.setFullScreen(false);
            entry.win.setBounds(target.bounds);
            entry.win.setFullScreen(true);
          }
        }
        this.sendStateToWindow(entry.win);
      }
    }
    this.notifyOpenChanged();
  }

  broadcastLiveState(state: LiveState): void {
    this.lastLiveState = state;
    for (const entry of this.outputWindows.values()) {
      if (!entry.win.isDestroyed()) {
        entry.win.webContents.send('live:state-updated', state);
      }
    }
  }

  broadcastSettings(settings: AppSettings): void {
    this.lastSettings = settings;
    for (const entry of this.outputWindows.values()) {
      if (!entry.win.isDestroyed()) {
        entry.win.webContents.send('settings:updated', settings);
      }
    }
  }

  broadcastTemplates(templates: SlideTemplate[]): void {
    this.lastTemplates = templates;
    for (const entry of this.outputWindows.values()) {
      if (!entry.win.isDestroyed()) {
        entry.win.webContents.send('templates:updated', templates);
      }
    }
  }

  getLastLiveState(): LiveState {
    return this.lastLiveState;
  }

  private sendStateToWindow(win: BrowserWindow): void {
    if (win.isDestroyed()) return;
    if (this.lastSettings) {
      win.webContents.send('settings:updated', this.lastSettings);
    }
    if (this.lastTemplates) {
      win.webContents.send('templates:updated', this.lastTemplates);
    }
    win.webContents.send('live:state-updated', this.lastLiveState);
  }

  /** Flashes Screen 1, Screen 2, etc. identification overlays on all connected displays. */
  identifyScreens(): void {
    this.closeIdentifyWindows();
    const displays = this.getDisplays();

    for (const d of displays) {
      const win = new BrowserWindow({
        x: d.x,
        y: d.y,
        width: d.width,
        height: d.height,
        frame: false,
        transparent: true,
        alwaysOnTop: true,
        skipTaskbar: true,
        resizable: false,
        focusable: true,
        webPreferences: {
          preload: this.preloadPath,
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
          spellcheck: false,
        },
      });
      this.applySecurityGuards(win);
      win.setAlwaysOnTop(true, 'screen-saver');

      void win.loadFile(path.resolve(this.projectorHtmlPath), {
        query: {
          mode: 'identify',
          index: String(d.index),
          label: d.label,
          res: `${d.width}×${d.height}`,
          primary: d.isPrimary ? '1' : '0',
        },
      });

      this.identifyWindows.push(win);
    }

    this.identifyTimer = setTimeout(() => {
      this.closeIdentifyWindows();
    }, 3200);
  }

  closeIdentifyWindows(): void {
    if (this.identifyTimer) {
      clearTimeout(this.identifyTimer);
      this.identifyTimer = null;
    }
    for (const win of this.identifyWindows) {
      if (!win.isDestroyed()) {
        win.close();
      }
    }
    this.identifyWindows = [];
  }

  closeAll(): void {
    this.closeIdentifyWindows();
    for (const entry of this.outputWindows.values()) {
      if (!entry.win.isDestroyed()) {
        entry.win.close();
      }
    }
    this.outputWindows.clear();
  }
}
