export type AudioPlaybackMode = 'loop' | 'next' | 'stop';
export type AudioChannelCount = 2 | 4 | 8 | 16;

export interface AudioTrack {
  id: string;
  name: string;
  /** Safe single-segment inside <library>/audio/ */
  filename: string;
  mimeType: string;
  sizeBytes: number;
  durationSec: number | null;
  trimStartSec: number;
  trimEndSec: number | null;
  volume: number;
  createdAt: string;
  updatedAt: string;
}

export interface AudioPlaylist {
  id: string;
  name: string;
  trackIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface AudioLibraryData {
  schemaVersion: number;
  tracks: AudioTrack[];
  playlists: AudioPlaylist[];
}

export interface AudioRoutingSettings {
  channelCount: AudioChannelCount;
  musicDeviceId: string;
  mediaDeviceId: string;
  previewDeviceId: string;
  masterLevelDb: number;
  delayMs: number;
  fadeDurationMs: number;
  duckingEnabled: boolean;
  duckingLevel: number;
  playbackMode: AudioPlaybackMode;
  shuffle: boolean;
}

export const AUDIO_LIBRARY_SCHEMA_VERSION = 1;
export const MAX_AUDIO_FILE_BYTES = 250 * 1024 * 1024; // 250 MB
export const ALLOWED_AUDIO_EXTENSIONS = ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac'] as const;

const WINDOWS_RESERVED_STEM = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
const VALID_CHANNEL_COUNTS = new Set<number>([2, 4, 8, 16]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clamp(n: unknown, min: number, max: number, fallback: number): number {
  if (typeof n !== 'number' || !Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function isAllowedAudioExtension(ext: string): boolean {
  if (typeof ext !== 'string') return false;
  const lower = ext.toLowerCase();
  return (ALLOWED_AUDIO_EXTENSIONS as readonly string[]).includes(lower);
}

export function isSafeAudioFilename(filename: string): boolean {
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
  return isAllowedAudioExtension(ext);
}

export function isSafeCdaudioUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  if (!url.startsWith('cdaudio://local/')) return false;
  const rest = url.slice('cdaudio://local/'.length);
  if (!rest || rest.includes('/') || rest.includes('\\') || rest.includes('?') || rest.includes('#')) {
    return false;
  }
  let decoded: string;
  try {
    decoded = decodeURIComponent(rest);
  } catch {
    return false;
  }
  return isSafeAudioFilename(decoded);
}

export function buildAudioProtocolUrl(filename: string): string {
  if (!isSafeAudioFilename(filename)) {
    throw new Error(`Unsafe audio filename: ${filename}`);
  }
  return `cdaudio://local/${encodeURIComponent(filename)}`;
}

export function createEmptyAudioLibrary(): AudioLibraryData {
  return {
    schemaVersion: AUDIO_LIBRARY_SCHEMA_VERSION,
    tracks: [],
    playlists: [],
  };
}

export function createDefaultAudioRoutingSettings(): AudioRoutingSettings {
  return {
    channelCount: 2,
    musicDeviceId: 'default',
    mediaDeviceId: 'default',
    previewDeviceId: 'default',
    masterLevelDb: 0,
    delayMs: 0,
    fadeDurationMs: 700,
    duckingEnabled: false,
    duckingLevel: 0.25,
    playbackMode: 'next',
    shuffle: false,
  };
}

export function validateAudioTrackPatch(base: AudioTrack, patch: unknown): AudioTrack {
  if (!isRecord(patch)) {
    throw new Error('Audio track update must be an object.');
  }

  const name =
    typeof patch.name === 'string' && patch.name.trim()
      ? patch.name.trim().slice(0, 120)
      : base.name;

  let durationSec = base.durationSec;
  if (patch.durationSec === null) {
    durationSec = null;
  } else if (typeof patch.durationSec === 'number' && Number.isFinite(patch.durationSec)) {
    durationSec = Number(clamp(patch.durationSec, 0, 86400, 0).toFixed(2));
  }

  const volume = Number(clamp(patch.volume, 0, 1, base.volume).toFixed(2));
  const trimStartSec = Number(clamp(patch.trimStartSec, 0, 86400, base.trimStartSec).toFixed(2));

  let trimEndSec: number | null = base.trimEndSec;
  if (patch.trimEndSec === null) {
    trimEndSec = null;
  } else if (typeof patch.trimEndSec === 'number' && Number.isFinite(patch.trimEndSec)) {
    const candidate = Number(clamp(patch.trimEndSec, 0, 86400, 0).toFixed(2));
    trimEndSec = candidate > trimStartSec ? candidate : null;
  }
  if (trimEndSec !== null && trimEndSec <= trimStartSec) {
    trimEndSec = null;
  }

  return {
    ...base,
    name,
    durationSec,
    trimStartSec,
    trimEndSec,
    volume,
    updatedAt: new Date().toISOString(),
  };
}

export function validateAudioLibraryData(raw: unknown): AudioLibraryData {
  if (!isRecord(raw)) {
    return createEmptyAudioLibrary();
  }

  const tracks: AudioTrack[] = [];
  const seenTrackIds = new Set<string>();

  if (Array.isArray(raw.tracks)) {
    for (const rawTrack of raw.tracks.slice(0, 2000)) {
      if (!isRecord(rawTrack)) continue;
      const id =
        typeof rawTrack.id === 'string'
          ? rawTrack.id.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80)
          : '';
      if (!id || seenTrackIds.has(id)) continue;
      if (typeof rawTrack.filename !== 'string' || !isSafeAudioFilename(rawTrack.filename)) continue;

      const name =
        typeof rawTrack.name === 'string' && rawTrack.name.trim()
          ? rawTrack.name.trim().slice(0, 120)
          : rawTrack.filename;
      const mimeType =
        typeof rawTrack.mimeType === 'string' && rawTrack.mimeType.trim()
          ? rawTrack.mimeType.trim().slice(0, 80)
          : 'audio/mpeg';
      const sizeBytes =
        typeof rawTrack.sizeBytes === 'number' &&
        Number.isFinite(rawTrack.sizeBytes) &&
        rawTrack.sizeBytes >= 0
          ? Math.round(rawTrack.sizeBytes)
          : 0;
      const now = new Date().toISOString();

      const base: AudioTrack = {
        id,
        name,
        filename: rawTrack.filename,
        mimeType,
        sizeBytes,
        durationSec: null,
        trimStartSec: 0,
        trimEndSec: null,
        volume: 1.0,
        createdAt: typeof rawTrack.createdAt === 'string' ? rawTrack.createdAt.slice(0, 64) : now,
        updatedAt: typeof rawTrack.updatedAt === 'string' ? rawTrack.updatedAt.slice(0, 64) : now,
      };
      seenTrackIds.add(id);
      const validated = validateAudioTrackPatch(base, rawTrack);
      tracks.push({
        ...validated,
        updatedAt: typeof rawTrack.updatedAt === 'string' ? rawTrack.updatedAt.slice(0, 64) : now,
      });
    }
  }

  const playlists: AudioPlaylist[] = [];
  const seenPlIds = new Set<string>();

  if (Array.isArray(raw.playlists)) {
    for (const rawPl of raw.playlists.slice(0, 200)) {
      if (!isRecord(rawPl)) continue;
      const id =
        typeof rawPl.id === 'string'
          ? rawPl.id.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80)
          : '';
      const name = typeof rawPl.name === 'string' ? rawPl.name.trim().slice(0, 80) : '';
      if (!id || !name || seenPlIds.has(id)) continue;
      seenPlIds.add(id);

      const now = new Date().toISOString();
      const trackIds = Array.isArray(rawPl.trackIds)
        ? Array.from(
            new Set(
              rawPl.trackIds
                .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
                .map((x) => x.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80))
                .filter(Boolean),
            ),
          ).slice(0, 500)
        : [];

      playlists.push({
        id,
        name,
        trackIds,
        createdAt: typeof rawPl.createdAt === 'string' ? rawPl.createdAt.slice(0, 64) : now,
        updatedAt: typeof rawPl.updatedAt === 'string' ? rawPl.updatedAt.slice(0, 64) : now,
      });
    }
  }

  return {
    schemaVersion: AUDIO_LIBRARY_SCHEMA_VERSION,
    tracks,
    playlists,
  };
}

function sanitizeDeviceId(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim().slice(0, 200);
  return trimmed || fallback;
}

export function validateAudioRoutingSettings(
  raw: unknown,
  fallback?: AudioRoutingSettings,
): AudioRoutingSettings {
  const base = fallback ? { ...fallback } : createDefaultAudioRoutingSettings();
  if (!isRecord(raw)) return base;

  const channelCount: AudioChannelCount =
    typeof raw.channelCount === 'number' && VALID_CHANNEL_COUNTS.has(raw.channelCount)
      ? (raw.channelCount as AudioChannelCount)
      : base.channelCount;

  const playbackMode: AudioPlaybackMode =
    raw.playbackMode === 'loop' || raw.playbackMode === 'next' || raw.playbackMode === 'stop'
      ? raw.playbackMode
      : base.playbackMode;

  return {
    channelCount,
    musicDeviceId: sanitizeDeviceId(raw.musicDeviceId, base.musicDeviceId),
    mediaDeviceId: sanitizeDeviceId(raw.mediaDeviceId, base.mediaDeviceId),
    previewDeviceId: sanitizeDeviceId(raw.previewDeviceId, base.previewDeviceId),
    masterLevelDb: Number(clamp(raw.masterLevelDb, -60, 6, base.masterLevelDb).toFixed(1)),
    delayMs: Math.round(clamp(raw.delayMs, 0, 500, base.delayMs)),
    fadeDurationMs: Math.round(clamp(raw.fadeDurationMs, 0, 5000, base.fadeDurationMs)),
    duckingEnabled:
      typeof raw.duckingEnabled === 'boolean' ? raw.duckingEnabled : base.duckingEnabled,
    duckingLevel: Number(clamp(raw.duckingLevel, 0.05, 0.8, base.duckingLevel).toFixed(2)),
    playbackMode,
    shuffle: typeof raw.shuffle === 'boolean' ? raw.shuffle : base.shuffle,
  };
}

export function dbToGain(db: number): number {
  if (typeof db !== 'number' || !Number.isFinite(db)) return 1;
  if (db <= -60) return 0;
  const clamped = Math.min(6, db);
  return Math.min(2.0, Math.max(0, Math.pow(10, clamped / 20)));
}

export function computeTrimmedTrackDuration(
  track: Pick<AudioTrack, 'durationSec' | 'trimStartSec' | 'trimEndSec'>,
): number {
  const start =
    typeof track.trimStartSec === 'number' && Number.isFinite(track.trimStartSec)
      ? Math.max(0, track.trimStartSec)
      : 0;
  const endRaw = track.trimEndSec ?? track.durationSec ?? 0;
  const end = typeof endRaw === 'number' && Number.isFinite(endRaw) ? endRaw : 0;
  return Math.max(0, end - start);
}

export function computePlaylistTotalDuration(
  playlist: Pick<AudioPlaylist, 'trackIds'>,
  tracks: AudioTrack[],
): number {
  const byId = new Map<string, AudioTrack>();
  for (const t of tracks) {
    byId.set(t.id, t);
  }
  let total = 0;
  for (const id of playlist.trackIds) {
    const track = byId.get(id);
    if (track) {
      total += computeTrimmedTrackDuration(track);
    }
  }
  return Number(total.toFixed(2));
}

export interface PickNextTrackInput {
  orderedIds: string[];
  currentId: string | null;
  mode: AudioPlaybackMode;
  shuffle: boolean;
  direction?: 'next' | 'prev';
  rng?: () => number;
}

export function pickNextTrackId(input: PickNextTrackInput): string | null {
  const { orderedIds, currentId, mode, shuffle } = input;
  if (!orderedIds || orderedIds.length === 0) return null;

  const direction = input.direction ?? 'next';
  const rng = input.rng ?? Math.random;
  const currentIdx = currentId ? orderedIds.indexOf(currentId) : -1;

  if (currentIdx === -1) {
    if (shuffle && orderedIds.length > 1) {
      const idx = Math.floor(Math.max(0, Math.min(0.999999, rng())) * orderedIds.length);
      return orderedIds[idx];
    }
    return direction === 'prev' ? orderedIds[orderedIds.length - 1] : orderedIds[0];
  }

  if (mode === 'stop') {
    return null;
  }

  if (mode === 'loop') {
    return orderedIds[currentIdx];
  }

  if (shuffle) {
    if (orderedIds.length === 1) return orderedIds[0];
    const pool = orderedIds.filter((_, idx) => idx !== currentIdx);
    const pickIdx = Math.floor(Math.max(0, Math.min(0.999999, rng())) * pool.length);
    return pool[pickIdx];
  }

  if (direction === 'prev') {
    return orderedIds[(currentIdx - 1 + orderedIds.length) % orderedIds.length];
  }
  return orderedIds[(currentIdx + 1) % orderedIds.length];
}
