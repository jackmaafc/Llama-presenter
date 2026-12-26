import { describe, expect, it } from 'vitest';
import { detectNdiRuntime } from '../electron/services/ndiService';

describe('NDI Runtime Readiness Detection (Phase 6)', () => {
  it('detects Windows NDI 6 Runtime via NDI_RUNTIME_DIR_V6 env var', () => {
    const v6Dll = 'C:\\CustomNDI\\v6\\Processing.NDI.Lib.x64.dll';
    const status = detectNdiRuntime({
      platform: 'win32',
      env: {
        NDI_RUNTIME_DIR_V6: 'C:\\CustomNDI\\v6',
        ProgramFiles: 'C:\\Program Files',
      },
      pathExists: (candidate) => candidate === v6Dll,
    });

    expect(status.platform).toBe('win32');
    expect(status.status).toBe('installed');
    expect(status.runtimeInstalled).toBe(true);
    expect(status.detectedPath).toBe(v6Dll);
    expect(status.detectedVersion).toBe('NDI 6');
    expect(status.nativeBridgeBuilt).toBe(false);
    expect(status.syphonSupportedOnMac).toBe(false);
    expect(status.checkedPaths).toContain(v6Dll);
    expect(status.summary).toContain('Installed');
  });

  it('detects Windows NDI 6 Runtime in Program Files when env vars are unset', () => {
    const standardPath = 'C:\\Program Files\\NDI\\NDI 6 Runtime\\v6\\Processing.NDI.Lib.x64.dll';
    const status = detectNdiRuntime({
      platform: 'win32',
      env: {
        ProgramFiles: 'C:\\Program Files',
        'ProgramFiles(x86)': 'C:\\Program Files (x86)',
      },
      pathExists: (candidate) => candidate === standardPath,
    });

    expect(status.platform).toBe('win32');
    expect(status.status).toBe('installed');
    expect(status.runtimeInstalled).toBe(true);
    expect(status.detectedPath).toBe(standardPath);
    expect(status.detectedVersion).toBe('NDI 6');
    expect(status.nativeBridgeBuilt).toBe(false);
    expect(status.syphonSupportedOnMac).toBe(false);
    expect(status.checkedPaths).toContain(standardPath);
  });

  it('detects macOS NDI SDK dylib and reports syphonSupportedOnMac: true', () => {
    const appleSdkLib = '/Library/NDI SDK for Apple/lib/macOS/libndi.dylib';
    const status1 = detectNdiRuntime({
      platform: 'darwin',
      env: {},
      pathExists: (candidate) => candidate === appleSdkLib,
    });

    expect(status1.platform).toBe('darwin');
    expect(status1.status).toBe('installed');
    expect(status1.runtimeInstalled).toBe(true);
    expect(status1.detectedPath).toBe(appleSdkLib);
    expect(status1.nativeBridgeBuilt).toBe(false);
    expect(status1.syphonSupportedOnMac).toBe(true);
    expect(status1.checkedPaths).toContain(appleSdkLib);

    const homebrewLib = '/opt/homebrew/lib/libndi.dylib';
    const status2 = detectNdiRuntime({
      platform: 'darwin',
      env: {},
      pathExists: (candidate) => candidate === homebrewLib,
    });

    expect(status2.platform).toBe('darwin');
    expect(status2.status).toBe('installed');
    expect(status2.runtimeInstalled).toBe(true);
    expect(status2.detectedPath).toBe(homebrewLib);
    expect(status2.nativeBridgeBuilt).toBe(false);
    expect(status2.syphonSupportedOnMac).toBe(true);
    expect(status2.checkedPaths).toContain(homebrewLib);
  });

  it('returns honest not-installed status on Windows, macOS, and Linux when no runtime exists', () => {
    const winMissing = detectNdiRuntime({
      platform: 'win32',
      env: { ProgramFiles: 'C:\\Program Files' },
      pathExists: () => false,
    });
    expect(winMissing.status).toBe('not-installed');
    expect(winMissing.runtimeInstalled).toBe(false);
    expect(winMissing.nativeBridgeBuilt).toBe(false);
    expect(winMissing.detectedPath).toBeNull();
    expect(winMissing.detectedVersion).toBeNull();
    expect(winMissing.syphonSupportedOnMac).toBe(false);
    expect(winMissing.checkedPaths.length).toBeGreaterThan(0);
    expect(winMissing.summary).toContain('Not Installed');

    const macMissing = detectNdiRuntime({
      platform: 'darwin',
      env: {},
      pathExists: () => false,
    });
    expect(macMissing.status).toBe('not-installed');
    expect(macMissing.runtimeInstalled).toBe(false);
    expect(macMissing.nativeBridgeBuilt).toBe(false);
    expect(macMissing.detectedPath).toBeNull();
    expect(macMissing.syphonSupportedOnMac).toBe(true);
    expect(macMissing.checkedPaths).toContain('/Library/NDI SDK for Apple/lib/macOS/libndi.dylib');
    expect(macMissing.checkedPaths).toContain('/opt/homebrew/lib/libndi.dylib');
    expect(macMissing.summary).toContain('Syphon');

    const linuxMissing = detectNdiRuntime({
      platform: 'linux',
      env: {},
      pathExists: () => false,
    });
    expect(linuxMissing.status).toBe('not-installed');
    expect(linuxMissing.runtimeInstalled).toBe(false);
    expect(linuxMissing.nativeBridgeBuilt).toBe(false);
    expect(linuxMissing.detectedPath).toBeNull();
    expect(linuxMissing.syphonSupportedOnMac).toBe(false);
  });
});
