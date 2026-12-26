import React from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  RefreshCw,
  RotateCw,
} from 'lucide-react';
import type { UpdateState } from '@shared/updater';
import { formatBytes, formatDateTime, getApi } from '../utils/api';

interface UpdatesSettingsPanelProps {
  updateState: UpdateState;
  onCheckForUpdates: () => Promise<void>;
  onDownloadUpdate: () => Promise<void>;
  onToggleAutoDownload: (enabled: boolean) => Promise<void>;
  onRestartToInstall: () => Promise<void>;
}

function getStageLabel(state: UpdateState): string {
  switch (state.stage) {
    case 'checking':
      return 'Checking GitHub Releases…';
    case 'up-to-date':
      return `Up to date (v${state.currentVersion})`;
    case 'available':
      return `Update v${state.availableVersion} available`;
    case 'downloading':
      return `Downloading incremental update v${state.availableVersion || ''} (${state.downloadPercent}%)`;
    case 'downloaded':
      return `Update v${state.availableVersion || ''} downloaded and ready to install`;
    case 'dev-mode':
      return state.availableVersion
        ? `Release v${state.availableVersion} found on GitHub (running in Dev Mode)`
        : 'Running in Dev Mode (npm start)';
    case 'error':
      return 'Could not check for updates';
    default:
      return `Installed version v${state.currentVersion}`;
  }
}

export const UpdatesSettingsPanel: React.FC<UpdatesSettingsPanelProps> = ({
  updateState,
  onCheckForUpdates,
  onDownloadUpdate,
  onToggleAutoDownload,
  onRestartToInstall,
}) => {
  const isChecking = updateState.stage === 'checking';
  const isDownloading = updateState.stage === 'downloading';
  const canDownload = updateState.isPackaged && updateState.stage === 'available';
  const canRestart = updateState.canRestartToInstall;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="card-box" style={{ gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <span className="rail-section-label">GitHub Incremental Updates</span>
            <div style={{ fontSize: 15, fontWeight: 700, marginTop: 4, display: 'flex', alignItems: 'center', gap: 8 }}>
              <span
                className={`dot ${
                  canRestart
                    ? 'amber'
                    : updateState.stage === 'up-to-date'
                      ? 'green'
                      : updateState.stage === 'error'
                        ? 'red'
                        : 'off'
                }`}
              />
              <span>{getStageLabel(updateState)}</span>
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>
              Current version: <code>v{updateState.currentVersion}</code> · Mode:{' '}
              <strong>{updateState.isPackaged ? 'Installed App (.blockmap incremental)' : 'Source / Dev Mode'}</strong>
              {updateState.lastCheckedAt && <> · Last checked: {formatDateTime(updateState.lastCheckedAt)}</>}
            </div>
          </div>

          <div className="row-wrap" style={{ gap: 6 }}>
            <button
              type="button"
              className="btn-secondary"
              disabled={isChecking || isDownloading}
              onClick={() => void onCheckForUpdates()}
            >
              <RefreshCw size={13} />
              <span>{isChecking ? 'Checking…' : 'Check for Updates'}</span>
            </button>

            {canDownload && (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => void onDownloadUpdate()}
              >
                <Download size={13} />
                <span>Download Update</span>
              </button>
            )}

            <button
              type="button"
              className="btn-accent"
              disabled={!canRestart}
              onClick={() => void onRestartToInstall()}
              title={
                canRestart
                  ? 'Restart ChurchDesk now to apply the downloaded incremental update'
                  : 'Enabled automatically once a new incremental update finishes downloading'
              }
            >
              <RotateCw size={13} />
              <span>Restart to Install</span>
            </button>
          </div>
        </div>

        {(isDownloading || updateState.stage === 'downloaded') && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
            <div
              style={{
                height: 8,
                borderRadius: 999,
                background: '#272727',
                border: '1px solid var(--border-subtle)',
                overflow: 'hidden',
              }}
              role="progressbar"
              aria-valuenow={updateState.downloadPercent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Update download progress"
            >
              <div
                style={{
                  width: `${updateState.downloadPercent}%`,
                  height: '100%',
                  background: 'var(--accent)',
                  transition: 'width 180ms ease',
                }}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: 'var(--text-muted)' }}>
              <span>
                {updateState.stage === 'downloaded' ? (
                  <>
                    <CheckCircle2 size={12} style={{ verticalAlign: 'middle', color: '#37b28e', marginRight: 4 }} />
                    Ready — click <strong>Restart to Install</strong> above to relaunch on v{updateState.availableVersion}.
                  </>
                ) : (
                  <>
                    {formatBytes(updateState.transferredBytes)}
                    {updateState.totalBytes > 0 ? ` / ${formatBytes(updateState.totalBytes)}` : ''}
                  </>
                )}
              </span>
              {isDownloading && updateState.bytesPerSecond > 0 && (
                <span>{formatBytes(updateState.bytesPerSecond)}/s</span>
              )}
            </div>
          </div>
        )}

        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: 'pointer', marginTop: 4 }}>
          <input
            type="checkbox"
            checked={updateState.autoDownload}
            onChange={(e) => void onToggleAutoDownload(e.target.checked)}
          />
          <span>Automatically download incremental updates in the background when pushed to GitHub</span>
        </label>

        {updateState.errorMessage && (
          <div className="inline-error">{updateState.errorMessage}</div>
        )}
      </div>

      {!updateState.isPackaged && (
        <div className="card-box" style={{ gap: 6 }}>
          <span className="rail-section-label">How Incremental Updates Work</span>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
            Every push to <code>main</code> triggers GitHub Actions to run tests and publish a new GitHub Release with
            Windows <code>.exe</code> + <code>.blockmap</code> + <code>latest.yml</code> (and macOS <code>.dmg</code>/<code>.zip</code> + <code>.blockmap</code> + <code>latest-mac.yml</code>).
            When you run the installed ChurchDesk app, it downloads <strong>only the changed chunks</strong> automatically and enables <strong>Restart to Install</strong> above.
          </div>
        </div>
      )}

      {(updateState.releaseNotes || updateState.releaseUrl) && (
        <div className="card-box" style={{ gap: 6 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="rail-section-label">
              {updateState.releaseName ? `Release Notes — ${updateState.releaseName}` : 'Release Notes'}
            </span>
            {updateState.releaseUrl && (
              <button
                type="button"
                className="btn-secondary"
                style={{ height: 24, fontSize: 11, padding: '0 8px' }}
                onClick={() => void getApi().openExternalUrl(updateState.releaseUrl!)}
              >
                <ExternalLink size={11} />
                <span>View on GitHub</span>
              </button>
            )}
          </div>
          {updateState.releaseNotes && (
            <pre
              style={{
                margin: 0,
                padding: 10,
                borderRadius: 6,
                background: '#141414',
                border: '1px solid var(--border-subtle)',
                fontSize: 11.5,
                lineHeight: 1.5,
                whiteSpace: 'pre-wrap',
                fontFamily: 'inherit',
                color: 'var(--text-secondary)',
                maxHeight: 200,
                overflowY: 'auto',
              }}
            >
              {updateState.releaseNotes}
            </pre>
          )}
        </div>
      )}
    </div>
  );
};
