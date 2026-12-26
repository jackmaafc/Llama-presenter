export type UpdateStage =
  | 'idle'
  | 'checking'
  | 'up-to-date'
  | 'available'
  | 'downloading'
  | 'downloaded'
  | 'error'
  | 'dev-mode';

export interface UpdateState {
  stage: UpdateStage;
  currentVersion: string;
  availableVersion: string | null;
  releaseName: string | null;
  releaseNotes: string;
  releaseDate: string | null;
  releaseUrl: string | null;
  /** 0..100 */
  downloadPercent: number;
  bytesPerSecond: number;
  transferredBytes: number;
  totalBytes: number;
  /** True only when electron-updater verified a differential/incremental download ready to install */
  canRestartToInstall: boolean;
  /** True when running inside a packaged installer build (.exe / .dmg) */
  isPackaged: boolean;
  autoDownload: boolean;
  lastCheckedAt: string | null;
  errorMessage: string | null;
  repoUrl: string;
}

export const GITHUB_REPO_OWNER = 'jackmaafc';
export const GITHUB_REPO_NAME = 'Llama-presenter';
export const GITHUB_REPO_URL = `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}`;
export const GITHUB_RELEASES_API_URL = `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases/latest`;

/** Strips HTML tags safely so release notes render strictly as plain text. */
export function sanitizeReleaseNotes(raw: unknown): string {
  if (typeof raw === 'string') {
    return raw
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+\n/g, '\n')
      .replace(/[ \t]{2,}/g, ' ')
      .trim()
      .slice(0, 4000);
  }
  if (Array.isArray(raw)) {
    return raw
      .map((item) => {
        if (typeof item === 'object' && item !== null && 'note' in item) {
          return String((item as { note: unknown }).note || '');
        }
        return String(item || '');
      })
      .join('\n')
      .replace(/<[^>]+>/g, ' ')
      .trim()
      .slice(0, 4000);
  }
  return '';
}

/** Compares two SemVer strings (`0.8.0` vs `v0.8.1`). Returns 1 if a > b, -1 if a < b, 0 if equal. */
export function compareSemver(a: string, b: string): number {
  const parse = (v: string) =>
    v
      .trim()
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((n) => parseInt(n, 10) || 0);
  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i += 1) {
    const na = pa[i] ?? 0;
    const nb = pb[i] ?? 0;
    if (na > nb) return 1;
    if (na < nb) return -1;
  }
  return 0;
}

export function createInitialUpdateState(currentVersion: string, isPackaged: boolean): UpdateState {
  return {
    stage: 'idle',
    currentVersion,
    availableVersion: null,
    releaseName: null,
    releaseNotes: '',
    releaseDate: null,
    releaseUrl: null,
    downloadPercent: 0,
    bytesPerSecond: 0,
    transferredBytes: 0,
    totalBytes: 0,
    canRestartToInstall: false,
    isPackaged,
    autoDownload: true,
    lastCheckedAt: null,
    errorMessage: null,
    repoUrl: GITHUB_REPO_URL,
  };
}
