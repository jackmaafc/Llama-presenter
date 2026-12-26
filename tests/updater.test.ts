import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { UpdateService } from '../electron/services/updateService';
import {
  compareSemver,
  createInitialUpdateState,
  sanitizeReleaseNotes,
} from '../src/shared/updater';

describe('GitHub Releases Incremental Auto-Updater', () => {
  it('compares SemVer tags cleanly and sanitizes HTML release notes', () => {
    expect(compareSemver('v0.8.1', '0.8.0')).toBe(1);
    expect(compareSemver('0.8.0', '0.8.0')).toBe(0);
    expect(compareSemver('0.7.9', '0.8.0')).toBe(-1);
    expect(compareSemver('0.8.12', '0.8.2')).toBe(1);

    expect(sanitizeReleaseNotes('<b>Fix</b> <script>alert(1)</script> bug')).toBe('Fix alert(1) bug');
    expect(sanitizeReleaseNotes([{ note: 'Line 1' }, { note: 'Line 2' }])).toBe('Line 1\nLine 2');
  });

  it('starts with Restart to Install disabled and handles dev-mode release checks honestly', async () => {
    const initial = createInitialUpdateState('0.8.0', false);
    expect(initial.canRestartToInstall).toBe(false);
    expect(initial.autoDownload).toBe(true);

    const emitted: string[] = [];
    const svc = new UpdateService({
      currentVersion: '0.8.0',
      isPackaged: false,
      onStateChanged: (s) => emitted.push(s.stage),
      fetchLatestRelease: async () => ({
        tagName: 'v0.8.5',
        name: 'ChurchDesk v0.8.5',
        body: 'Incremental update test',
        publishedAt: '2026-12-26T00:00:00Z',
        htmlUrl: 'https://github.com/jackmaafc/Llama-presenter/releases/tag/v0.8.5',
      }),
    });

    const state = await svc.checkForUpdates();
    expect(state.stage).toBe('dev-mode');
    expect(state.availableVersion).toBe('0.8.5');
    expect(state.canRestartToInstall).toBe(false);
    expect(emitted).toContain('checking');
    expect(() => svc.quitAndInstall()).toThrow(/No downloaded update/i);
  });

  it('reports up-to-date when GitHub release matches current version', async () => {
    const svc = new UpdateService({
      currentVersion: '0.8.5',
      isPackaged: false,
      onStateChanged: () => {},
      fetchLatestRelease: async () => ({
        tagName: 'v0.8.5',
        name: 'ChurchDesk v0.8.5',
        body: 'Latest release',
        publishedAt: '2026-12-26T00:00:00Z',
        htmlUrl: null,
      }),
    });
    const state = await svc.checkForUpdates();
    expect(state.stage).toBe('up-to-date');
    expect(state.availableVersion).toBeNull();
  });

  it('fails gracefully on silent background check when offline', async () => {
    const svc = new UpdateService({
      currentVersion: '0.8.0',
      isPackaged: false,
      onStateChanged: () => {},
      fetchLatestRelease: async () => {
        throw new Error('ENOTFOUND api.github.com');
      },
    });
    const silentState = await svc.checkForUpdates({ silent: true });
    expect(silentState.stage).toBe('idle');
    expect(silentState.errorMessage).toBeNull();

    const loudState = await svc.checkForUpdates({ silent: false });
    expect(loudState.stage).toBe('error');
    expect(loudState.errorMessage).toContain('ENOTFOUND');
  });

  it('configures GitHub publish target, differential NSIS, and Actions release workflow', () => {
    const root = process.cwd();
    const builderCfg = fs.readFileSync(path.join(root, 'electron-builder.yml'), 'utf8');
    expect(builderCfg).toContain('provider: github');
    expect(builderCfg).toContain('owner: jackmaafc');
    expect(builderCfg).toContain('repo: Llama-presenter');
    expect(builderCfg).toContain('differentialPackage: true');

    const workflow = fs.readFileSync(path.join(root, '.github', 'workflows', 'release.yml'), 'utf8');
    expect(workflow).toContain('branches:');
    expect(workflow).toContain('- main');
    expect(workflow).toContain('electron-builder --win --x64 --publish always');
    expect(workflow).toContain('electron-builder --mac --arm64 --x64 --publish always');
  });
});
