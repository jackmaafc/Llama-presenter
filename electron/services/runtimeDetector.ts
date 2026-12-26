import fs from 'fs';
import path from 'path';
import type { ExternalToolsStatus } from '../../src/shared/presentations';

export interface DetectExternalToolsOptions {
  platform?: NodeJS.Platform | string;
  env?: Record<string, string | undefined>;
  pathExists?: (p: string) => boolean;
}

function findExecutableInPath(
  names: string[],
  envPath: string | undefined,
  pathExists: (p: string) => boolean,
  isWin: boolean,
): string | null {
  if (!envPath) return null;
  const sep = isWin ? ';' : ':';
  const join = isWin ? path.win32.join : path.posix.join;
  for (const dir of envPath.split(sep)) {
    const clean = dir.trim();
    if (!clean) continue;
    for (const name of names) {
      const candidate = join(clean, name);
      try {
        if (pathExists(candidate)) return candidate;
      } catch {
        // Ignore unreadable dir
      }
    }
  }
  return null;
}

/**
 * Performs read-only filesystem checks for optional external tools:
 * - LibreOffice (for optional high-fidelity .pptx/.odp rasterization)
 * - FFmpeg (for optional MP4/H.264 transcoding from Background Video Maker)
 * Never downloads, installs, or spawns processes.
 */
export function detectExternalTools(options?: DetectExternalToolsOptions): ExternalToolsStatus {
  const platform = String(options?.platform ?? process.platform);
  const env = options?.env ?? process.env;
  const pathExists = options?.pathExists ?? ((p: string) => fs.existsSync(p));
  const isWin = platform === 'win32';
  const isMac = platform === 'darwin';

  const libreCandidates = isWin
    ? [
        path.win32.join(env.ProgramFiles || 'C:\\Program Files', 'LibreOffice', 'program', 'soffice.exe'),
        path.win32.join(env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'LibreOffice', 'program', 'soffice.exe'),
      ]
    : isMac
      ? [
          '/Applications/LibreOffice.app/Contents/MacOS/soffice',
          '/opt/homebrew/bin/soffice',
          '/usr/local/bin/soffice',
        ]
      : ['/usr/bin/libreoffice', '/usr/bin/soffice'];

  let libreOfficePath: string | null = null;
  for (const c of libreCandidates) {
    try {
      if (pathExists(c)) {
        libreOfficePath = c;
        break;
      }
    } catch {
      // Ignore
    }
  }
  if (!libreOfficePath) {
    libreOfficePath = findExecutableInPath(
      isWin ? ['soffice.exe', 'libreoffice.exe'] : ['soffice', 'libreoffice'],
      env.PATH ?? env.Path,
      pathExists,
      isWin,
    );
  }

  const ffmpegCandidates = isWin
    ? [
        path.win32.join(env.ProgramFiles || 'C:\\Program Files', 'ffmpeg', 'bin', 'ffmpeg.exe'),
        'C:\\ffmpeg\\bin\\ffmpeg.exe',
      ]
    : isMac
      ? ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg']
      : ['/usr/bin/ffmpeg', '/usr/local/bin/ffmpeg'];

  let ffmpegPath: string | null = null;
  for (const c of ffmpegCandidates) {
    try {
      if (pathExists(c)) {
        ffmpegPath = c;
        break;
      }
    } catch {
      // Ignore
    }
  }
  if (!ffmpegPath) {
    ffmpegPath = findExecutableInPath(
      isWin ? ['ffmpeg.exe'] : ['ffmpeg'],
      env.PATH ?? env.Path,
      pathExists,
      isWin,
    );
  }

  return {
    libreOfficeInstalled: Boolean(libreOfficePath),
    libreOfficePath,
    ffmpegInstalled: Boolean(ffmpegPath),
    ffmpegPath,
    checkedAt: new Date().toISOString(),
  };
}
