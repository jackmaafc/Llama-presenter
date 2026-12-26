import fs from 'fs';
import path from 'path';
import type { NdiRuntimeStatus } from '../../src/shared/lowerThirds';

export interface DetectNdiRuntimeOptions {
  platform?: NodeJS.Platform | string;
  env?: Record<string, string | undefined>;
  pathExists?: (candidatePath: string) => boolean;
}

function collectUniquePaths(candidates: string[], caseInsensitive: boolean): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of candidates) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = caseInsensitive ? trimmed.toLowerCase() : trimmed;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

function buildWindowsCandidatePaths(env: Record<string, string | undefined>): string[] {
  const candidates: string[] = [];
  const envDirs = [
    env.NDI_RUNTIME_DIR_V6,
    env.NDI_RUNTIME_DIR_V5,
    env.NDI_RUNTIME_DIR_V4,
  ];

  for (const dir of envDirs) {
    if (!dir || !dir.trim()) continue;
    const cleanDir = dir.trim();
    candidates.push(
      path.win32.join(cleanDir, 'Processing.NDI.Lib.x64.dll'),
      path.win32.join(cleanDir, 'Processing.NDI.Lib.x86.dll'),
    );
  }

  const programFilesBases = collectUniquePaths(
    [
      env.ProgramFiles || '',
      env['ProgramFiles(x86)'] || '',
      'C:\\Program Files',
    ],
    true,
  );

  for (const base of programFilesBases) {
    candidates.push(
      path.win32.join(base, 'NDI', 'NDI 6 Runtime', 'v6', 'Processing.NDI.Lib.x64.dll'),
      path.win32.join(base, 'NDI', 'NDI 5 Runtime', 'v5', 'Processing.NDI.Lib.x64.dll'),
      path.win32.join(base, 'NDI', 'NDI 4 Runtime', 'v4', 'Processing.NDI.Lib.x64.dll'),
      path.win32.join(base, 'NDI', 'NDI 6 Tools', 'Router', 'Processing.NDI.Lib.x64.dll'),
      path.win32.join(base, 'NDI', 'NDI 6 Tools', 'Studio Monitor', 'Processing.NDI.Lib.x64.dll'),
      path.win32.join(base, 'NDI', 'NDI 6 Tools', 'Processing.NDI.Lib.x64.dll'),
      path.win32.join(base, 'NDI', 'NDI 6 SDK', 'Bin', 'x64', 'Processing.NDI.Lib.x64.dll'),
      path.win32.join(base, 'NDI', 'NDI 5 SDK', 'Bin', 'x64', 'Processing.NDI.Lib.x64.dll'),
    );
  }

  return collectUniquePaths(candidates, true);
}

function buildMacCandidatePaths(): string[] {
  return [
    '/Library/NDI SDK for Apple/lib/macOS/libndi.dylib',
    '/Library/NDI SDK for Apple/lib/macOS/libndi.6.dylib',
    '/Library/NDI SDK for Apple/lib/macOS/libndi.5.dylib',
    '/usr/local/lib/libndi.dylib',
    '/opt/homebrew/lib/libndi.dylib',
    '/Library/Application Support/NewTek/NDI/libndi.dylib',
  ];
}

function buildLinuxCandidatePaths(): string[] {
  return [
    '/usr/lib/libndi.so',
    '/usr/local/lib/libndi.so',
  ];
}

function inferNdiVersion(detectedPath: string | null): string | null {
  if (!detectedPath) return null;
  if (/(?:ndi[\s_-]*6|\\v6\\|runtime_dir_v6|libndi\.6\.dylib)/i.test(detectedPath)) {
    return 'NDI 6';
  }
  if (/(?:ndi[\s_-]*5|\\v5\\|runtime_dir_v5|libndi\.5\.dylib)/i.test(detectedPath)) {
    return 'NDI 5';
  }
  if (/(?:ndi[\s_-]*4|\\v4\\|runtime_dir_v4)/i.test(detectedPath)) {
    return 'NDI 4';
  }
  return null;
}

/**
 * Performs read-only filesystem checks for standard NDI Runtime libraries on Windows, macOS, and Linux.
 * Never probes network services, spawns processes, or downloads/installs third-party runtimes.
 */
export function detectNdiRuntime(options?: DetectNdiRuntimeOptions): NdiRuntimeStatus {
  const platform = String(options?.platform ?? process.platform);
  const env = options?.env ?? process.env;
  const pathExists = options?.pathExists ?? ((candidate: string) => fs.existsSync(candidate));

  let checkedPaths: string[];
  if (platform === 'win32') {
    checkedPaths = buildWindowsCandidatePaths(env);
  } else if (platform === 'darwin') {
    checkedPaths = buildMacCandidatePaths();
  } else {
    checkedPaths = buildLinuxCandidatePaths();
  }

  let detectedPath: string | null = null;
  for (const candidate of checkedPaths) {
    try {
      if (pathExists(candidate)) {
        detectedPath = candidate;
        break;
      }
    } catch {
      // Ignore unreadable candidate path
    }
  }

  const runtimeInstalled = detectedPath !== null;
  const detectedVersion = inferNdiVersion(detectedPath);
  const syphonSupportedOnMac = platform === 'darwin';

  let summary: string;
  if (runtimeInstalled) {
    const versionPart = detectedVersion ? ` (${detectedVersion})` : '';
    summary = `Installed${versionPart} at ${detectedPath}. Native NDI output bridge is not built yet — use OBS Browser Source (/lower3rd) for live streaming today.`;
  } else if (syphonSupportedOnMac) {
    summary =
      'Not Installed. No local NDI Runtime was found in standard macOS locations (Syphon is also supported on macOS if a native bridge is added later). Use OBS Browser Source (/lower3rd) for live streaming today.';
  } else {
    summary =
      'Not Installed. No local NDI Runtime was found in standard system locations. Use OBS Browser Source (/lower3rd) for transparent lower-third streaming today.';
  }

  return {
    platform,
    status: runtimeInstalled ? 'installed' : 'not-installed',
    runtimeInstalled,
    detectedPath,
    detectedVersion,
    checkedPaths,
    nativeBridgeBuilt: false,
    syphonSupportedOnMac,
    checkedAt: new Date().toISOString(),
    summary,
  };
}
