import { autoUpdater, type UpdateInfo } from 'electron-updater';
import https from 'https';
import {
  GITHUB_RELEASES_API_URL,
  GITHUB_REPO_URL,
  compareSemver,
  createInitialUpdateState,
  sanitizeReleaseNotes,
  type UpdateState,
} from '../../src/shared/updater';

export interface UpdateServiceOptions {
  currentVersion: string;
  isPackaged: boolean;
  autoDownload?: boolean;
  onStateChanged: (state: UpdateState) => void;
  /** Optional override for unit testing dev-mode GitHub Releases check */
  fetchLatestRelease?: () => Promise<GitHubReleaseSummary | null>;
}

export interface GitHubReleaseSummary {
  tagName: string;
  name: string;
  body: string;
  publishedAt: string | null;
  htmlUrl: string | null;
}

function defaultFetchLatestRelease(): Promise<GitHubReleaseSummary | null> {
  return new Promise((resolve, reject) => {
    const req = https.get(
      GITHUB_RELEASES_API_URL,
      {
        headers: {
          'User-Agent': 'ChurchDesk-Updater',
          Accept: 'application/vnd.github+json',
        },
        timeout: 12_000,
      },
      (res) => {
        if (res.statusCode === 404) {
          resolve(null);
          res.resume();
          return;
        }
        if ((res.statusCode || 0) >= 400) {
          reject(new Error(`GitHub returned HTTP ${res.statusCode}.`));
          res.resume();
          return;
        }
        let body = '';
        res.on('data', (chunk) => {
          if (body.length < 512_000) body += String(chunk);
        });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(body) as Record<string, unknown>;
            const rawUrl = typeof parsed.html_url === 'string' ? parsed.html_url : null;
            const safeUrl =
              rawUrl && rawUrl.startsWith(GITHUB_REPO_URL) ? rawUrl : null;
            resolve({
              tagName: String(parsed.tag_name || '').trim(),
              name: String(parsed.name || parsed.tag_name || '').trim(),
              body: String(parsed.body || ''),
              publishedAt: typeof parsed.published_at === 'string' ? parsed.published_at : null,
              htmlUrl: safeUrl,
            });
          } catch (err) {
            reject(err);
          }
        });
      },
    );
    req.on('timeout', () => {
      req.destroy(new Error('Update check timed out (no internet or GitHub unreachable).'));
    });
    req.on('error', reject);
  });
}

/**
 * Manages incremental differential updates from GitHub Releases (`jackmaafc/Llama-presenter`).
 * - Packaged builds (.exe / .dmg): uses `electron-updater` with `.blockmap` differential downloads
 *   and `autoUpdater.quitAndInstall(false, true)` when the user clicks Restart to Install.
 * - Dev / source runs (`npm start`): performs a real read-only HTTPS check against GitHub Releases
 *   and clearly reports that in-place blockmap installation requires a packaged build.
 */
export class UpdateService {
  private readonly opts: UpdateServiceOptions;
  private state: UpdateState;
  private configured = false;
  private downloadInFlight = false;

  constructor(options: UpdateServiceOptions) {
    this.opts = options;
    this.state = createInitialUpdateState(options.currentVersion, options.isPackaged);
    this.state.autoDownload = options.autoDownload !== false;
  }

  getState(): UpdateState {
    return { ...this.state };
  }

  private patchState(patch: Partial<UpdateState>): UpdateState {
    this.state = { ...this.state, ...patch };
    this.opts.onStateChanged(this.getState());
    return this.getState();
  }

  setAutoDownload(enabled: boolean): UpdateState {
    const next = Boolean(enabled);
    if (this.opts.isPackaged) {
      autoUpdater.autoDownload = next;
    }
    return this.patchState({ autoDownload: next });
  }

  /** Registers `electron-updater` event listeners once for packaged builds. */
  initialize(): void {
    if (!this.opts.isPackaged || this.configured) return;
    this.configured = true;

    autoUpdater.autoDownload = this.state.autoDownload;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.allowDowngrade = false;
    autoUpdater.allowPrerelease = false;
    autoUpdater.disableWebInstaller = false;
    autoUpdater.disableDifferentialDownload = false; // Explicitly keep incremental .blockmap updates ON

    autoUpdater.on('checking-for-update', () => {
      this.patchState({
        stage: 'checking',
        errorMessage: null,
        lastCheckedAt: new Date().toISOString(),
      });
    });

    autoUpdater.on('update-available', (info: UpdateInfo) => {
      this.patchState({
        stage: this.state.autoDownload ? 'downloading' : 'available',
        availableVersion: info.version,
        releaseName: info.releaseName || `v${info.version}`,
        releaseNotes: sanitizeReleaseNotes(info.releaseNotes),
        releaseDate: info.releaseDate || null,
        releaseUrl: `${GITHUB_REPO_URL}/releases/tag/v${info.version}`,
        canRestartToInstall: false,
        downloadPercent: 0,
        errorMessage: null,
      });
    });

    autoUpdater.on('update-not-available', () => {
      this.downloadInFlight = false;
      this.patchState({
        stage: 'up-to-date',
        availableVersion: null,
        canRestartToInstall: false,
        downloadPercent: 0,
        errorMessage: null,
        lastCheckedAt: new Date().toISOString(),
      });
    });

    autoUpdater.on('download-progress', (progress) => {
      this.downloadInFlight = true;
      this.patchState({
        stage: 'downloading',
        downloadPercent: Math.max(0, Math.min(100, Math.round(progress.percent))),
        bytesPerSecond: Math.round(progress.bytesPerSecond || 0),
        transferredBytes: Math.round(progress.transferred || 0),
        totalBytes: Math.round(progress.total || 0),
        canRestartToInstall: false,
      });
    });

    autoUpdater.on('update-downloaded', (info: UpdateInfo) => {
      this.downloadInFlight = false;
      this.patchState({
        stage: 'downloaded',
        availableVersion: info.version,
        releaseName: info.releaseName || `v${info.version}`,
        releaseNotes: sanitizeReleaseNotes(info.releaseNotes),
        releaseDate: info.releaseDate || null,
        releaseUrl: `${GITHUB_REPO_URL}/releases/tag/v${info.version}`,
        downloadPercent: 100,
        bytesPerSecond: 0,
        canRestartToInstall: true,
        errorMessage: null,
      });
    });

    autoUpdater.on('error', (err) => {
      this.downloadInFlight = false;
      this.patchState({
        stage: 'error',
        bytesPerSecond: 0,
        errorMessage: err instanceof Error ? err.message : String(err || 'Update check failed.'),
      });
    });
  }

  async checkForUpdates(options?: { silent?: boolean }): Promise<UpdateState> {
    if (this.state.stage === 'downloading' || this.downloadInFlight) {
      return this.getState();
    }

    if (this.opts.isPackaged) {
      this.initialize();
      try {
        await autoUpdater.checkForUpdates();
      } catch (err) {
        if (!options?.silent) {
          this.patchState({
            stage: 'error',
            errorMessage: err instanceof Error ? err.message : 'Could not check GitHub for updates.',
            lastCheckedAt: new Date().toISOString(),
          });
        }
      }
      return this.getState();
    }

    // Dev / unpacked source mode: honest read-only check against GitHub Releases API
    this.patchState({
      stage: 'checking',
      errorMessage: null,
      lastCheckedAt: new Date().toISOString(),
    });
    try {
      const fetcher = this.opts.fetchLatestRelease ?? defaultFetchLatestRelease;
      const latest = await fetcher();
      if (!latest || !latest.tagName) {
        return this.patchState({
          stage: 'dev-mode',
          availableVersion: null,
          releaseNotes: 'No GitHub Releases published yet. Push to main to trigger the first automated release build.',
          canRestartToInstall: false,
          lastCheckedAt: new Date().toISOString(),
        });
      }
      const cleanVer = latest.tagName.replace(/^v/i, '');
      const cmp = compareSemver(cleanVer, this.opts.currentVersion);
      if (cmp > 0) {
        return this.patchState({
          stage: 'dev-mode',
          availableVersion: cleanVer,
          releaseName: latest.name || latest.tagName,
          releaseNotes: sanitizeReleaseNotes(latest.body),
          releaseDate: latest.publishedAt,
          releaseUrl: latest.htmlUrl || `${GITHUB_REPO_URL}/releases`,
          canRestartToInstall: false,
          lastCheckedAt: new Date().toISOString(),
        });
      }
      return this.patchState({
        stage: 'up-to-date',
        availableVersion: null,
        releaseName: latest.name || latest.tagName,
        releaseNotes: sanitizeReleaseNotes(latest.body),
        releaseDate: latest.publishedAt,
        releaseUrl: latest.htmlUrl || `${GITHUB_REPO_URL}/releases`,
        canRestartToInstall: false,
        lastCheckedAt: new Date().toISOString(),
      });
    } catch (err) {
      if (options?.silent) {
        return this.patchState({ stage: 'idle', errorMessage: null });
      }
      return this.patchState({
        stage: 'error',
        errorMessage: err instanceof Error ? err.message : 'Unable to reach GitHub Releases.',
        lastCheckedAt: new Date().toISOString(),
      });
    }
  }

  async downloadUpdate(): Promise<UpdateState> {
    if (!this.opts.isPackaged) {
      return this.patchState({
        stage: 'dev-mode',
        errorMessage: 'In-app incremental download runs inside the installed ChurchDesk app (.exe / .dmg), not npm start.',
      });
    }
    this.initialize();
    if (this.state.stage === 'downloaded' || this.downloadInFlight) {
      return this.getState();
    }
    this.downloadInFlight = true;
    this.patchState({ stage: 'downloading', downloadPercent: 0, errorMessage: null });
    try {
      await autoUpdater.downloadUpdate();
    } catch (err) {
      this.downloadInFlight = false;
      this.patchState({
        stage: 'error',
        errorMessage: err instanceof Error ? err.message : 'Download failed.',
      });
    }
    return this.getState();
  }

  quitAndInstall(): void {
    if (!this.opts.isPackaged || !this.state.canRestartToInstall) {
      throw new Error('No downloaded update is ready to install yet.');
    }
    // isSilent=false (show clean progress), isForceRunAfter=true (relaunch ChurchDesk automatically)
    setImmediate(() => {
      autoUpdater.quitAndInstall(false, true);
    });
  }
}
