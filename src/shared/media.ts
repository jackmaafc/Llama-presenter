export type MediaKind = 'gradient' | 'image' | 'video';
export type MediaScaling = 'cover' | 'contain' | 'fill' | 'blur';
export type MediaPlayback = 'loop' | 'stop' | 'next';
export type MediaSmartBin = 'all' | 'gradients' | 'images' | 'videos';

export interface MediaCueBookmark {
  id: string;
  label: string;
  timeSec: number;
}

export interface MediaItem {
  id: string;
  name: string;
  kind: MediaKind;
  builtIn?: boolean;
  /** Built-in gradient preset ID when kind === 'gradient' */
  gradientId?: string;
  /** Pure CSS gradient string (validated strictly against allowlist) */
  gradientCss?: string;
  /** Single-segment safe filename inside `<library>/media/` for user images/videos */
  filename?: string;
  mimeType?: string;
  sizeBytes?: number;
  width?: number;
  height?: number;
  durationSec?: number;
  scaling: MediaScaling;
  playback: MediaPlayback;
  /** Volume from 0 to 1 */
  volume: number;
  muted: boolean;
  /** Playback rate from 0.5 to 2.0 */
  playbackRate: number;
  /** Optional trim start time in seconds (>= 0) */
  trimStartSec: number;
  /** Optional trim end time in seconds (null means full length) */
  trimEndSec: number | null;
  cues: MediaCueBookmark[];
  createdAt: string;
  updatedAt: string;
}

export interface MediaPlaylist {
  id: string;
  name: string;
  itemIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface MediaLibraryData {
  schemaVersion: number;
  items: MediaItem[];
  playlists: MediaPlaylist[];
}

export interface MediaBackgroundState {
  itemId: string;
  name: string;
  kind: MediaKind;
  gradientCss?: string;
  /** Strictly `cdmedia://local/<filename>` for user images/videos */
  url?: string;
  scaling: MediaScaling;
  playback: MediaPlayback;
  volume: number;
  muted: boolean;
  playbackRate: number;
  trimStartSec: number;
  trimEndSec: number | null;
  /** Incremented on each live send or re-trigger so transitions animate cleanly */
  revision: number;
}

export const MEDIA_LIBRARY_SCHEMA_VERSION = 1;
export const MAX_MEDIA_FILE_BYTES = 500 * 1024 * 1024; // 500 MB
export const ALLOWED_MEDIA_EXTENSIONS = [
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.mp4',
  '.webm',
  '.mov',
  '.m4v',
] as const;

export const IMAGE_EXTENSIONS = new Set<string>(['.png', '.jpg', '.jpeg', '.webp', '.gif']);
export const VIDEO_EXTENSIONS = new Set<string>(['.mp4', '.webm', '.mov', '.m4v']);

export const SMART_MEDIA_BINS: Array<{ id: MediaSmartBin; label: string }> = [
  { id: 'all', label: 'All Media' },
  { id: 'gradients', label: 'Gradients' },
  { id: 'images', label: 'Images' },
  { id: 'videos', label: 'Videos' },
];

export const BUILT_IN_GRADIENTS: MediaItem[] = [
  {
    id: 'grad-midnight-sanctuary',
    name: 'Midnight Sanctuary',
    kind: 'gradient',
    builtIn: true,
    gradientId: 'grad-midnight-sanctuary',
    gradientCss: 'radial-gradient(circle at 25% 20%, #2c3e6b 0%, #161d30 48%, #0b0d14 100%)',
    scaling: 'cover',
    playback: 'loop',
    volume: 0,
    muted: true,
    playbackRate: 1,
    trimStartSec: 0,
    trimEndSec: null,
    cues: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'grad-amber-horizon',
    name: 'Amber Horizon',
    kind: 'gradient',
    builtIn: true,
    gradientId: 'grad-amber-horizon',
    gradientCss: 'linear-gradient(155deg, #1b1716 0%, #4e2d18 48%, #9b5b22 78%, #211612 100%)',
    scaling: 'cover',
    playback: 'loop',
    volume: 0,
    muted: true,
    playbackRate: 1,
    trimStartSec: 0,
    trimEndSec: null,
    cues: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'grad-deep-ocean',
    name: 'Deep Ocean',
    kind: 'gradient',
    builtIn: true,
    gradientId: 'grad-deep-ocean',
    gradientCss: 'radial-gradient(circle at 75% 75%, #1d5b6e 0%, #103242 46%, #07131a 100%)',
    scaling: 'cover',
    playback: 'loop',
    volume: 0,
    muted: true,
    playbackRate: 1,
    trimStartSec: 0,
    trimEndSec: null,
    cues: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'grad-forest-stillness',
    name: 'Forest Stillness',
    kind: 'gradient',
    builtIn: true,
    gradientId: 'grad-forest-stillness',
    gradientCss: 'linear-gradient(135deg, #0b1614 0%, #16332c 45%, #234739 76%, #09110f 100%)',
    scaling: 'cover',
    playback: 'loop',
    volume: 0,
    muted: true,
    playbackRate: 1,
    trimStartSec: 0,
    trimEndSec: null,
    cues: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'grad-dawn-gold',
    name: 'Dawn Gold',
    kind: 'gradient',
    builtIn: true,
    gradientId: 'grad-dawn-gold',
    gradientCss: 'radial-gradient(ellipse at 50% 90%, #b57b24 0%, #5c3f1c 42%, #1d191a 100%)',
    scaling: 'cover',
    playback: 'loop',
    volume: 0,
    muted: true,
    playbackRate: 1,
    trimStartSec: 0,
    trimEndSec: null,
    cues: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'grad-obsidian-velvet',
    name: 'Obsidian Velvet',
    kind: 'gradient',
    builtIn: true,
    gradientId: 'grad-obsidian-velvet',
    gradientCss: 'radial-gradient(circle at 20% 80%, #3d2247 0%, #1c1424 52%, #0c0c10 100%)',
    scaling: 'cover',
    playback: 'loop',
    volume: 0,
    muted: true,
    playbackRate: 1,
    trimStartSec: 0,
    trimEndSec: null,
    cues: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

const BUILT_IN_GRADIENT_CSS_MAP = new Map<string, string>(
  BUILT_IN_GRADIENTS.map((g) => [g.id, g.gradientCss!]),
);
const BUILT_IN_GRADIENT_CSS_SET = new Set<string>(BUILT_IN_GRADIENTS.map((g) => g.gradientCss!));
const WINDOWS_RESERVED_STEM = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
const FORBIDDEN_GRADIENT_RE = /(url\s*\(|javascript:|expression\s*\(|;|[{}<>]|data:|@import)/i;
const SAFE_GRADIENT_START_RE = /^(linear-gradient|radial-gradient)\([a-zA-Z0-9\s,#%.()-]+\)$/;

export function isAllowedMediaExtension(ext: string): boolean {
  const lower = ext.toLowerCase();
  return (ALLOWED_MEDIA_EXTENSIONS as readonly string[]).includes(lower);
}

export function isSafeMediaFilename(filename: string): boolean {
  if (!filename || typeof filename !== 'string') return false;
  if (filename.includes('\0') || filename.includes('/') || filename.includes('\\')) return false;
  if (filename.startsWith('.') || filename.includes('..')) return false;
  if (/[<>:"|?*\x00-\x1f]/.test(filename) || /[. ]$/.test(filename)) return false;
  const dotIdx = filename.lastIndexOf('.');
  if (dotIdx <= 0) return false;
  const stem = filename.slice(0, dotIdx);
  const firstSegment = stem.split('.')[0];
  const ext = filename.slice(dotIdx).toLowerCase();
  if (!stem || !firstSegment || WINDOWS_RESERVED_STEM.test(firstSegment)) return false;
  return isAllowedMediaExtension(ext);
}

export function isSafeGradientCss(css: unknown): css is string {
  if (typeof css !== 'string') return false;
  const trimmed = css.trim();
  if (!trimmed || trimmed.length > 360) return false;
  if (FORBIDDEN_GRADIENT_RE.test(trimmed)) return false;
  return BUILT_IN_GRADIENT_CSS_SET.has(trimmed) || SAFE_GRADIENT_START_RE.test(trimmed);
}

export function isSafeCdmediaUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  if (!url.startsWith('cdmedia://local/')) return false;
  const rest = url.slice('cdmedia://local/'.length);
  if (!rest || rest.includes('/') || rest.includes('\\') || rest.includes('?') || rest.includes('#')) {
    return false;
  }
  let decoded: string;
  try {
    decoded = decodeURIComponent(rest);
  } catch {
    return false;
  }
  return isSafeMediaFilename(decoded);
}

export function buildMediaProtocolUrl(filename: string): string {
  if (!isSafeMediaFilename(filename)) {
    throw new Error(`Unsafe media filename: ${filename}`);
  }
  return `cdmedia://local/${encodeURIComponent(filename)}`;
}

export function createEmptyMediaLibrary(): MediaLibraryData {
  return {
    schemaVersion: MEDIA_LIBRARY_SCHEMA_VERSION,
    items: [],
    playlists: [],
  };
}

export function mergeBuiltInGradients(userItems: MediaItem[]): MediaItem[] {
  const cleanUser = userItems.filter((item) => item.kind !== 'gradient');
  return [...BUILT_IN_GRADIENTS.map((g) => ({ ...g })), ...cleanUser];
}

function clamp(n: unknown, min: number, max: number, fallback: number): number {
  if (typeof n !== 'number' || !Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function validateMediaCues(raw: unknown): MediaCueBookmark[] {
  if (!Array.isArray(raw)) return [];
  const out: MediaCueBookmark[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < raw.length && out.length < 50; i += 1) {
    const entry = raw[i];
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) continue;
    const obj = entry as Record<string, unknown>;
    const rawId = typeof obj.id === 'string' ? obj.id.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60) : '';
    if (rawId && seen.has(rawId)) continue;
    const id = rawId || `cue-${i + 1}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const label = typeof obj.label === 'string' ? obj.label.trim().slice(0, 60) : `Cue ${i + 1}`;
    const timeSec = Number(clamp(obj.timeSec, 0, 86400, 0).toFixed(2));
    out.push({ id, label: label || `Cue ${i + 1}`, timeSec });
  }
  return out;
}

export function validateMediaScaling(value: unknown, fallback: MediaScaling = 'cover'): MediaScaling {
  if (value === 'cover' || value === 'contain' || value === 'fill' || value === 'blur') {
    return value;
  }
  return fallback;
}

export function validateMediaPlayback(value: unknown, fallback: MediaPlayback = 'loop'): MediaPlayback {
  if (value === 'loop' || value === 'stop' || value === 'next') {
    return value;
  }
  return fallback;
}

export function validateMediaItemPatch(base: MediaItem, patch: unknown): MediaItem {
  if (typeof patch !== 'object' || patch === null || Array.isArray(patch)) {
    throw new Error('Media update must be an object.');
  }
  const obj = patch as Record<string, unknown>;
  const name =
    typeof obj.name === 'string' && obj.name.trim()
      ? obj.name.trim().slice(0, 120)
      : base.name;
  const scaling = validateMediaScaling(obj.scaling, base.scaling);
  const playback = validateMediaPlayback(obj.playback, base.playback);
  const volume = Number(clamp(obj.volume, 0, 1, base.volume).toFixed(2));
  const muted = typeof obj.muted === 'boolean' ? obj.muted : base.muted;
  const playbackRate = Number(clamp(obj.playbackRate, 0.5, 2.0, base.playbackRate).toFixed(2));
  const trimStartSec = Number(clamp(obj.trimStartSec, 0, 86400, base.trimStartSec).toFixed(2));

  let trimEndSec: number | null = base.trimEndSec;
  if (obj.trimEndSec === null) {
    trimEndSec = null;
  } else if (typeof obj.trimEndSec === 'number' && Number.isFinite(obj.trimEndSec)) {
    const candidate = Number(clamp(obj.trimEndSec, 0, 86400, 0).toFixed(2));
    trimEndSec = candidate > trimStartSec ? candidate : null;
  }
  if (trimEndSec !== null && trimEndSec <= trimStartSec) {
    trimEndSec = null;
  }

  const cues = obj.cues !== undefined ? validateMediaCues(obj.cues) : base.cues;

  return {
    ...base,
    name,
    scaling,
    playback,
    volume,
    muted,
    playbackRate,
    trimStartSec,
    trimEndSec,
    cues,
    updatedAt: new Date().toISOString(),
  };
}

export function validateMediaLibraryData(raw: unknown): MediaLibraryData {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return createEmptyMediaLibrary();
  }
  const obj = raw as Record<string, unknown>;
  const items: MediaItem[] = [];
  const seenItemIds = new Set<string>(BUILT_IN_GRADIENTS.map((g) => g.id));

  if (Array.isArray(obj.items)) {
    for (const rawItem of obj.items.slice(0, 2000)) {
      if (typeof rawItem !== 'object' || rawItem === null || Array.isArray(rawItem)) continue;
      const it = rawItem as Record<string, unknown>;
      const id = typeof it.id === 'string' ? it.id.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) : '';
      if (!id || seenItemIds.has(id)) continue;

      if (it.kind === 'image' || it.kind === 'video') {
        if (typeof it.filename !== 'string' || !isSafeMediaFilename(it.filename)) continue;
        const name = typeof it.name === 'string' && it.name.trim() ? it.name.trim().slice(0, 120) : it.filename;
        const now = new Date().toISOString();
        const base: MediaItem = {
          id,
          name,
          kind: it.kind,
          builtIn: false,
          filename: it.filename,
          mimeType: typeof it.mimeType === 'string' ? it.mimeType.slice(0, 80) : undefined,
          sizeBytes: typeof it.sizeBytes === 'number' && Number.isFinite(it.sizeBytes) && it.sizeBytes >= 0 ? Math.round(it.sizeBytes) : undefined,
          width: typeof it.width === 'number' && Number.isFinite(it.width) && it.width > 0 ? Math.round(it.width) : undefined,
          height: typeof it.height === 'number' && Number.isFinite(it.height) && it.height > 0 ? Math.round(it.height) : undefined,
          durationSec: typeof it.durationSec === 'number' && Number.isFinite(it.durationSec) && it.durationSec >= 0 ? Number(it.durationSec.toFixed(2)) : undefined,
          scaling: 'cover',
          playback: 'loop',
          volume: 0.7,
          muted: true,
          playbackRate: 1,
          trimStartSec: 0,
          trimEndSec: null,
          cues: [],
          createdAt: typeof it.createdAt === 'string' ? it.createdAt.slice(0, 64) : now,
          updatedAt: typeof it.updatedAt === 'string' ? it.updatedAt.slice(0, 64) : now,
        };
        seenItemIds.add(id);
        items.push(validateMediaItemPatch(base, it));
      }
    }
  }

  const playlists: MediaPlaylist[] = [];
  const seenPlIds = new Set<string>();
  if (Array.isArray(obj.playlists)) {
    for (const rawPl of obj.playlists.slice(0, 200)) {
      if (typeof rawPl !== 'object' || rawPl === null || Array.isArray(rawPl)) continue;
      const pl = rawPl as Record<string, unknown>;
      const id = typeof pl.id === 'string' ? pl.id.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) : '';
      const name = typeof pl.name === 'string' ? pl.name.trim().slice(0, 80) : '';
      if (!id || !name || seenPlIds.has(id)) continue;
      seenPlIds.add(id);
      const now = new Date().toISOString();
      const itemIds = Array.isArray(pl.itemIds)
        ? Array.from(
            new Set(
              pl.itemIds
                .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
                .map((x) => x.trim().slice(0, 80)),
            ),
          ).slice(0, 500)
        : [];
      playlists.push({
        id,
        name,
        itemIds,
        createdAt: typeof pl.createdAt === 'string' ? pl.createdAt.slice(0, 64) : now,
        updatedAt: typeof pl.updatedAt === 'string' ? pl.updatedAt.slice(0, 64) : now,
      });
    }
  }

  return {
    schemaVersion: MEDIA_LIBRARY_SCHEMA_VERSION,
    items,
    playlists,
  };
}

export function toMediaBackgroundState(item: MediaItem, revision: number): MediaBackgroundState {
  if (item.kind === 'gradient') {
    const css = BUILT_IN_GRADIENT_CSS_MAP.get(item.id) || (isSafeGradientCss(item.gradientCss) ? item.gradientCss : BUILT_IN_GRADIENTS[0].gradientCss!);
    return {
      itemId: item.id,
      name: item.name,
      kind: 'gradient',
      gradientCss: css,
      scaling: item.scaling,
      playback: item.playback,
      volume: 0,
      muted: true,
      playbackRate: 1,
      trimStartSec: 0,
      trimEndSec: null,
      revision,
    };
  }
  const url = item.filename ? buildMediaProtocolUrl(item.filename) : undefined;
  return {
    itemId: item.id,
    name: item.name,
    kind: item.kind,
    url,
    scaling: item.scaling,
    playback: item.playback,
    volume: item.volume,
    muted: item.muted,
    playbackRate: item.playbackRate,
    trimStartSec: item.trimStartSec,
    trimEndSec: item.trimEndSec,
    revision,
  };
}

export function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatSeconds(sec: number | null | undefined): string {
  if (sec === null || sec === undefined || !Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
