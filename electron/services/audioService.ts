import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';
import {
  ALLOWED_AUDIO_EXTENSIONS,
  MAX_AUDIO_FILE_BYTES,
  createEmptyAudioLibrary,
  isAllowedAudioExtension,
  isSafeAudioFilename,
  validateAudioLibraryData,
  validateAudioTrackPatch,
  type AudioLibraryData,
  type AudioPlaylist,
  type AudioTrack,
} from '../../src/shared/audio';
import { writeFileAtomicSync } from './atomicFile';
import { parseHttpRangeHeader } from './mediaService';
import { resolveInsideRoot } from './security';

const AUDIO_MIME_BY_EXT: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.flac': 'audio/flac',
};

const M4A_BRANDS = new Set([
  'M4A ',
  'M4B ',
  'M4P ',
  'mp42',
  'isom',
  'iso2',
  'F4A ',
]);

export interface AudioFormatMatch {
  mimeType: string;
  detectedFormat: string;
}

export interface CdaudioServeDescriptor {
  status: 200 | 206 | 400 | 403 | 404 | 416;
  headers: Record<string, string>;
  filePath?: string;
  start?: number;
  end?: number;
  bodyText?: string;
}

function asciiAt(buf: Uint8Array, offset: number, length: number): string {
  if (buf.byteLength < offset + length) return '';
  let s = '';
  for (let i = offset; i < offset + length; i += 1) {
    s += String.fromCharCode(buf[i]);
  }
  return s;
}

function looksLikeExecutableOrMarkup(buf: Uint8Array): boolean {
  if (buf.byteLength >= 2 && buf[0] === 0x4d && buf[1] === 0x5a) return true; // PE/MZ
  if (
    buf.byteLength >= 4 &&
    buf[0] === 0x7f &&
    buf[1] === 0x45 &&
    buf[2] === 0x4c &&
    buf[3] === 0x46
  ) {
    return true; // ELF
  }
  if (
    buf.byteLength >= 4 &&
    buf[0] === 0x25 &&
    buf[1] === 0x50 &&
    buf[2] === 0x44 &&
    buf[3] === 0x46
  ) {
    return true; // PDF
  }
  const head = asciiAt(buf, 0, Math.min(256, buf.byteLength)).trimStart().toLowerCase();
  if (
    head.startsWith('<svg') ||
    head.startsWith('<?xml') ||
    head.startsWith('<!doctype html') ||
    head.startsWith('<html') ||
    head.startsWith('<script') ||
    head.startsWith('#!/')
  ) {
    return true;
  }
  return false;
}

/**
 * Inspects file header magic bytes and verifies they match the claimed audio extension.
 * Rejects SVG, XML, HTML, scripts, PDFs, executables, and spoofed container types.
 */
export function sniffAudioFormat(headerBytes: Uint8Array, rawExt: string): AudioFormatMatch {
  const ext = (rawExt || '').toLowerCase();
  if (!isAllowedAudioExtension(ext)) {
    throw new Error(
      `Unsupported audio file type "${ext || 'unknown'}". Allowed: ${ALLOWED_AUDIO_EXTENSIONS.join(', ')}.`,
    );
  }
  if (!headerBytes || headerBytes.byteLength < 4) {
    throw new Error('This file is too small or empty to be a valid audio file.');
  }
  if (looksLikeExecutableOrMarkup(headerBytes)) {
    throw new Error(
      'Rejected for safety: SVG, XML, HTML, scripts, PDFs, and executable files are not allowed in the audio library.',
    );
  }

  // WAV: RIFF....WAVE
  if (asciiAt(headerBytes, 0, 4) === 'RIFF') {
    if (headerBytes.byteLength >= 12 && asciiAt(headerBytes, 8, 4) === 'WAVE') {
      if (ext !== '.wav') {
        throw new Error(`File contents are WAV, which does not match extension "${ext}".`);
      }
      return { mimeType: 'audio/wav', detectedFormat: 'wav' };
    }
    throw new Error('Rejected invalid RIFF container (not a WAVE audio file).');
  }

  // OGG: OggS
  if (asciiAt(headerBytes, 0, 4) === 'OggS') {
    if (ext !== '.ogg') {
      throw new Error(`File contents are OGG, which does not match extension "${ext}".`);
    }
    return { mimeType: 'audio/ogg', detectedFormat: 'ogg' };
  }

  // FLAC: fLaC
  if (asciiAt(headerBytes, 0, 4) === 'fLaC') {
    if (ext !== '.flac') {
      throw new Error(`File contents are FLAC, which does not match extension "${ext}".`);
    }
    return { mimeType: 'audio/flac', detectedFormat: 'flac' };
  }

  // M4A (ISOBMFF): 'ftyp' at 4..7 with allowed M4A/MP4 audio brand at 8..11
  if (headerBytes.byteLength >= 12 && asciiAt(headerBytes, 4, 4) === 'ftyp') {
    const majorBrand = asciiAt(headerBytes, 8, 4);
    const boxSize =
      ((headerBytes[0] << 24) >>> 0) +
      (headerBytes[1] << 16) +
      (headerBytes[2] << 8) +
      headerBytes[3];
    const isValidBoxSize = boxSize === 0 || boxSize === 1 || boxSize >= 12;
    if (!isValidBoxSize) {
      throw new Error('Rejected invalid M4A container header.');
    }
    if (!M4A_BRANDS.has(majorBrand)) {
      throw new Error(`Unsupported M4A/MP4 major brand "${majorBrand}".`);
    }
    if (ext !== '.m4a') {
      throw new Error(`File contents are M4A/MP4, which does not match extension "${ext}".`);
    }
    return { mimeType: 'audio/mp4', detectedFormat: 'm4a' };
  }

  // AAC ADIF: "ADIF"
  if (asciiAt(headerBytes, 0, 4) === 'ADIF') {
    if (ext !== '.aac') {
      throw new Error(`File contents are AAC (ADIF), which does not match extension "${ext}".`);
    }
    return { mimeType: 'audio/aac', detectedFormat: 'aac' };
  }

  // AAC ADTS sync: 0xFF followed by (b1 & 0xF6) === 0xF0
  const isAdts = headerBytes[0] === 0xff && (headerBytes[1] & 0xf6) === 0xf0;
  if (isAdts) {
    if (ext !== '.aac') {
      throw new Error(`File contents are AAC (ADTS), which does not match extension "${ext}".`);
    }
    return { mimeType: 'audio/aac', detectedFormat: 'aac' };
  }

  // MP3: "ID3" or MPEG frame sync (0xFF, (b1 & 0xE0) === 0xE0, excluding ADTS)
  const isId3 =
    headerBytes[0] === 0x49 && headerBytes[1] === 0x44 && headerBytes[2] === 0x33;
  const isMpegSync = headerBytes[0] === 0xff && (headerBytes[1] & 0xe0) === 0xe0 && !isAdts;
  if (isId3 || isMpegSync) {
    if (ext !== '.mp3') {
      throw new Error(`File contents are MP3, which does not match extension "${ext}".`);
    }
    return { mimeType: 'audio/mpeg', detectedFormat: 'mp3' };
  }

  throw new Error(`This "${ext}" file does not match valid audio magic bytes and was rejected.`);
}

/**
 * Parses a RIFF/WAVE buffer to compute duration in seconds from `fmt ` byteRate and `data` chunk size.
 */
export function parseWavDurationSec(buf: Uint8Array): number | null {
  if (!buf || buf.byteLength < 20) return null;
  if (asciiAt(buf, 0, 4) !== 'RIFF' || asciiAt(buf, 8, 4) !== 'WAVE') {
    return null;
  }

  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let byteRate = 0;
  let dataSize: number | null = null;
  let offset = 12;

  while (offset + 8 <= buf.byteLength) {
    const chunkId = asciiAt(buf, offset, 4);
    const chunkSize = view.getUint32(offset + 4, true);
    const dataOffset = offset + 8;

    if (chunkId === 'fmt ' && chunkSize >= 16 && dataOffset + 12 <= buf.byteLength) {
      byteRate = view.getUint32(dataOffset + 8, true);
    } else if (chunkId === 'data') {
      dataSize = chunkSize;
      break;
    }

    const paddedSize = chunkSize + (chunkSize % 2);
    const nextOffset = dataOffset + paddedSize;
    if (nextOffset <= offset) break;
    offset = nextOffset;
  }

  if (byteRate <= 0 || dataSize === null || dataSize < 0) {
    return null;
  }
  return Number((dataSize / byteRate).toFixed(2));
}

/**
 * Generates a collision-free, cross-platform safe filename for `<library>/audio/`.
 */
export function generateSafeAudioFilename(originalName: string, ext: string): string {
  const lowerExt = ext.toLowerCase();
  if (!isAllowedAudioExtension(lowerExt)) {
    throw new Error(`Disallowed audio extension: ${ext}`);
  }
  const baseName = path.basename(originalName, path.extname(originalName));
  const stem = baseName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42);
  const safeStem =
    !stem || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(stem) ? 'audio' : stem;
  const suffix = crypto.randomBytes(4).toString('hex');
  return `${safeStem}-${suffix}${lowerExt}`;
}

/**
 * Strictly validates a `cdaudio://local/<filename>` URL and returns the single safe filename.
 */
export function parseCdaudioRequestUrl(rawUrl: string): string {
  if (!rawUrl || typeof rawUrl !== 'string') {
    throw new Error('Empty audio URL.');
  }
  if (rawUrl.includes('\0')) {
    throw new Error('Null byte rejected in audio URL.');
  }
  const lowerRaw = rawUrl.toLowerCase();
  if (
    lowerRaw.includes('%2e') ||
    lowerRaw.includes('%2f') ||
    lowerRaw.includes('%5c') ||
    lowerRaw.includes('%00') ||
    lowerRaw.includes('\\')
  ) {
    throw new Error('Encoded path traversal rejected in audio URL.');
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid audio URL.');
  }
  if (parsed.protocol !== 'cdaudio:') {
    throw new Error('Unsupported protocol.');
  }
  if (parsed.hostname !== 'local') {
    throw new Error('Disallowed audio host.');
  }
  if (parsed.username || parsed.password || parsed.port) {
    throw new Error('Unexpected URL authority components.');
  }
  if (parsed.search || parsed.hash) {
    throw new Error('Query parameters and fragments are not allowed in audio URLs.');
  }
  if (!parsed.pathname.startsWith('/') || parsed.pathname.length < 2) {
    throw new Error('Missing audio filename.');
  }

  const rawSegment = parsed.pathname.slice(1);
  if (rawSegment.includes('/')) {
    throw new Error('Nested paths are not allowed in audio URLs.');
  }

  let decoded: string;
  try {
    decoded = decodeURIComponent(rawSegment);
  } catch {
    throw new Error('Malformed URL encoding.');
  }
  if (!isSafeAudioFilename(decoded)) {
    throw new Error('Invalid or disallowed audio filename.');
  }
  return decoded;
}

/**
 * Resolves a filename strictly inside `<audioDir>` using `realpathSync` to defeat symlink escapes.
 */
export function resolveAudioFileInsideRoot(audioDir: string, filename: string): string {
  if (!isSafeAudioFilename(filename)) {
    throw new Error(`Unsafe audio filename: ${filename}`);
  }
  if (!fs.existsSync(audioDir)) {
    throw new Error('Audio folder does not exist.');
  }
  const audioDirReal = fs.realpathSync(audioDir);
  const candidate = resolveInsideRoot(audioDirReal, filename);

  if (!fs.existsSync(candidate)) {
    throw new Error('Audio file not found.');
  }

  const lstat = fs.lstatSync(candidate);
  if (lstat.isSymbolicLink()) {
    throw new Error('Symbolic links are not allowed in the audio folder.');
  }

  const targetReal = fs.realpathSync(candidate);
  const rootWithSep = audioDirReal.endsWith(path.sep) ? audioDirReal : audioDirReal + path.sep;
  const isInside =
    process.platform === 'win32'
      ? targetReal.toLowerCase().startsWith(rootWithSep.toLowerCase())
      : targetReal.startsWith(rootWithSep);
  if (!isInside) {
    throw new Error('Audio path escapes the audio folder.');
  }
  const stat = fs.statSync(targetReal);
  if (!stat.isFile()) {
    throw new Error('Requested audio path is not a regular file.');
  }
  return targetReal;
}

/**
 * Pure descriptor builder for serving `cdaudio://` requests with Range and CORS headers
 * (CORS `*` is required for Web Audio `MediaElementAudioSourceNode`).
 */
export function resolveCdaudioServe(
  rawUrl: string,
  audioDir: string,
  rangeHeader?: string | null,
): CdaudioServeDescriptor {
  const baseHeaders: Record<string, string> = {
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
  };

  let filename: string;
  try {
    filename = parseCdaudioRequestUrl(rawUrl);
  } catch (err) {
    return {
      status: 403,
      headers: { ...baseHeaders, 'Content-Type': 'text/plain; charset=utf-8' },
      bodyText: err instanceof Error ? err.message : 'Forbidden audio request.',
    };
  }

  let filePath: string;
  try {
    filePath = resolveAudioFileInsideRoot(audioDir, filename);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Not found';
    const isNotFound = msg === 'Audio file not found.' || msg === 'Audio folder does not exist.';
    return {
      status: isNotFound ? 404 : 403,
      headers: { ...baseHeaders, 'Content-Type': 'text/plain; charset=utf-8' },
      bodyText: msg,
    };
  }

  const stat = fs.statSync(filePath);
  const totalSize = stat.size;
  const ext = path.extname(filename).toLowerCase();
  const mimeType = AUDIO_MIME_BY_EXT[ext] || 'application/octet-stream';

  const range = parseHttpRangeHeader(rangeHeader, totalSize);
  if (range.kind === 'invalid') {
    return {
      status: 416,
      headers: {
        ...baseHeaders,
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Range': `bytes */${totalSize}`,
        'Accept-Ranges': 'bytes',
      },
      bodyText: 'Range Not Satisfiable',
    };
  }

  if (range.kind === 'ok') {
    const chunkSize = range.end - range.start + 1;
    return {
      status: 206,
      headers: {
        ...baseHeaders,
        'Content-Type': mimeType,
        'Accept-Ranges': 'bytes',
        'Content-Range': `bytes ${range.start}-${range.end}/${totalSize}`,
        'Content-Length': String(chunkSize),
      },
      filePath,
      start: range.start,
      end: range.end,
    };
  }

  return {
    status: 200,
    headers: {
      ...baseHeaders,
      'Content-Type': mimeType,
      'Accept-Ranges': 'bytes',
      'Content-Length': String(totalSize),
    },
    filePath,
    start: 0,
    end: Math.max(0, totalSize - 1),
  };
}

type RequestLike = {
  method?: string;
  headers?: { get(name: string): string | null };
};

/** Converts a `CdaudioServeDescriptor` into a Web `Response` for Electron `protocol.handle`. */
export function serveCdaudioResponse(
  rawUrl: string,
  audioDir: string,
  requestOrRange?: RequestLike | string | null,
): Response {
  let rangeHeader: string | null | undefined = null;
  let isHead = false;
  if (typeof requestOrRange === 'string' || requestOrRange == null) {
    rangeHeader = requestOrRange;
  } else {
    rangeHeader = requestOrRange.headers?.get('range') ?? null;
    isHead = (requestOrRange.method || 'GET').toUpperCase() === 'HEAD';
  }

  const desc = resolveCdaudioServe(rawUrl, audioDir, rangeHeader);
  if (!desc.filePath) {
    return new Response(isHead ? null : desc.bodyText || '', {
      status: desc.status,
      headers: desc.headers,
    });
  }
  if (isHead) {
    return new Response(null, {
      status: desc.status,
      headers: desc.headers,
    });
  }
  const stream =
    desc.status === 206
      ? fs.createReadStream(desc.filePath, { start: desc.start, end: desc.end })
      : fs.createReadStream(desc.filePath);
  const webStream = Readable.toWeb(stream) as ReadableStream<Uint8Array>;
  return new Response(webStream, {
    status: desc.status,
    headers: desc.headers,
  });
}

function readWavDurationFromFile(filePath: string, fileSize: number): number | null {
  const probeSize = Math.min(fileSize, 65536);
  const buf = Buffer.alloc(probeSize);
  const fd = fs.openSync(filePath, 'r');
  try {
    fs.readSync(fd, buf, 0, probeSize, 0);
  } finally {
    fs.closeSync(fd);
  }
  return parseWavDurationSec(buf);
}

export class AudioService {
  private readonly libraryPath: string;

  constructor(libraryPath: string) {
    this.libraryPath = path.resolve(libraryPath);
  }

  getAudioDir(): string {
    return resolveInsideRoot(this.libraryPath, 'audio');
  }

  getCatalogPath(): string {
    return resolveInsideRoot(this.libraryPath, 'audio-library.json');
  }

  ensureDirs(): void {
    fs.mkdirSync(this.getAudioDir(), { recursive: true });
  }

  private readCatalogRaw(): AudioLibraryData {
    const catalogPath = this.getCatalogPath();
    if (!fs.existsSync(catalogPath)) {
      return createEmptyAudioLibrary();
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(catalogPath, 'utf8')) as unknown;
      return validateAudioLibraryData(parsed);
    } catch {
      return createEmptyAudioLibrary();
    }
  }

  private writeCatalogRaw(data: AudioLibraryData): void {
    const clean = validateAudioLibraryData(data);
    writeFileAtomicSync(this.getCatalogPath(), JSON.stringify(clean, null, 2));
  }

  getLibrary(): AudioLibraryData {
    return this.readCatalogRaw();
  }

  importAudioFile(sourcePath: string, overrideName?: string): AudioTrack {
    this.ensureDirs();
    if (!sourcePath || typeof sourcePath !== 'string' || sourcePath.includes('\0')) {
      throw new Error('Invalid audio file path.');
    }
    const resolvedSrc = path.resolve(sourcePath);
    if (!fs.existsSync(resolvedSrc)) {
      throw new Error('Selected audio file does not exist.');
    }
    const stat = fs.statSync(resolvedSrc);
    if (!stat.isFile()) {
      throw new Error('Selected path is not a regular file.');
    }
    if (stat.size <= 0) {
      throw new Error('Selected audio file is empty.');
    }
    if (stat.size > MAX_AUDIO_FILE_BYTES) {
      throw new Error(
        `Audio file exceeds the 250 MB safety limit (${Math.round(stat.size / (1024 * 1024))} MB).`,
      );
    }

    const ext = path.extname(resolvedSrc).toLowerCase();
    const headerBuf = Buffer.alloc(Math.min(512, stat.size));
    const fd = fs.openSync(resolvedSrc, 'r');
    try {
      fs.readSync(fd, headerBuf, 0, headerBuf.length, 0);
    } finally {
      fs.closeSync(fd);
    }

    const format = sniffAudioFormat(headerBuf, ext);
    const uniqueName = generateSafeAudioFilename(path.basename(resolvedSrc), ext);
    const targetPath = resolveInsideRoot(this.getAudioDir(), uniqueName);
    fs.copyFileSync(resolvedSrc, targetPath);

    const displayName =
      overrideName && overrideName.trim()
        ? overrideName.trim().slice(0, 120)
        : path.basename(resolvedSrc, path.extname(resolvedSrc)).slice(0, 120) || uniqueName;

    const durationSec = ext === '.wav' ? readWavDurationFromFile(targetPath, stat.size) : null;
    const now = new Date().toISOString();
    const track: AudioTrack = {
      id: `aud-${crypto.randomBytes(6).toString('hex')}`,
      name: displayName,
      filename: uniqueName,
      mimeType: format.mimeType,
      sizeBytes: stat.size,
      durationSec,
      trimStartSec: 0,
      trimEndSec: null,
      volume: 1.0,
      createdAt: now,
      updatedAt: now,
    };

    const catalog = this.readCatalogRaw();
    catalog.tracks.push(track);
    this.writeCatalogRaw(catalog);
    return track;
  }

  importAudioBuffer(originalName: string, bytes: Uint8Array | ArrayBuffer): AudioTrack {
    this.ensureDirs();
    if (!originalName || typeof originalName !== 'string' || originalName.includes('\0')) {
      throw new Error('Invalid audio filename.');
    }
    const baseOriginal = path.basename(originalName.trim());
    const ext = path.extname(baseOriginal).toLowerCase();
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (u8.byteLength <= 0) {
      throw new Error('Selected audio file is empty.');
    }
    if (u8.byteLength > MAX_AUDIO_FILE_BYTES) {
      throw new Error(
        `Audio file exceeds the 250 MB safety limit (${Math.round(u8.byteLength / (1024 * 1024))} MB).`,
      );
    }

    const format = sniffAudioFormat(u8.subarray(0, Math.min(512, u8.byteLength)), ext);
    const uniqueName = generateSafeAudioFilename(baseOriginal, ext);
    const targetPath = resolveInsideRoot(this.getAudioDir(), uniqueName);
    writeFileAtomicSync(targetPath, u8);

    const displayName =
      path.basename(baseOriginal, path.extname(baseOriginal)).slice(0, 120) || uniqueName;
    const durationSec = ext === '.wav' ? parseWavDurationSec(u8) : null;
    const now = new Date().toISOString();
    const track: AudioTrack = {
      id: `aud-${crypto.randomBytes(6).toString('hex')}`,
      name: displayName,
      filename: uniqueName,
      mimeType: format.mimeType,
      sizeBytes: u8.byteLength,
      durationSec,
      trimStartSec: 0,
      trimEndSec: null,
      volume: 1.0,
      createdAt: now,
      updatedAt: now,
    };

    const catalog = this.readCatalogRaw();
    catalog.tracks.push(track);
    this.writeCatalogRaw(catalog);
    return track;
  }

  updateTrack(trackId: string, patch: unknown): AudioTrack {
    const catalog = this.readCatalogRaw();
    const idx = catalog.tracks.findIndex((t) => t.id === trackId);
    if (idx === -1) {
      throw new Error('Audio track not found.');
    }
    const updated = validateAudioTrackPatch(catalog.tracks[idx], patch);
    catalog.tracks[idx] = updated;
    this.writeCatalogRaw(catalog);
    return updated;
  }

  deleteTrack(trackId: string): AudioLibraryData {
    const catalog = this.readCatalogRaw();
    const target = catalog.tracks.find((t) => t.id === trackId);
    if (!target) {
      throw new Error('Audio track not found.');
    }
    catalog.tracks = catalog.tracks.filter((t) => t.id !== trackId);
    catalog.playlists = catalog.playlists.map((pl) => ({
      ...pl,
      trackIds: pl.trackIds.filter((id) => id !== trackId),
      updatedAt: new Date().toISOString(),
    }));
    this.writeCatalogRaw(catalog);

    if (target.filename && isSafeAudioFilename(target.filename)) {
      try {
        const realPath = resolveAudioFileInsideRoot(this.getAudioDir(), target.filename);
        fs.unlinkSync(realPath);
      } catch {
        // File may already be missing on disk; catalog cleanup still succeeds
      }
    }
    return this.readCatalogRaw();
  }

  createPlaylist(name: string): AudioPlaylist {
    const clean = name.trim().slice(0, 80);
    if (!clean) throw new Error('Please enter a playlist name.');
    const now = new Date().toISOString();
    const pl: AudioPlaylist = {
      id: `apl-${crypto.randomBytes(5).toString('hex')}`,
      name: clean,
      trackIds: [],
      createdAt: now,
      updatedAt: now,
    };
    const catalog = this.readCatalogRaw();
    catalog.playlists.push(pl);
    this.writeCatalogRaw(catalog);
    return pl;
  }

  renamePlaylist(playlistId: string, name: string): AudioPlaylist {
    const clean = name.trim().slice(0, 80);
    if (!clean) throw new Error('Please enter a playlist name.');
    const catalog = this.readCatalogRaw();
    const pl = catalog.playlists.find((p) => p.id === playlistId);
    if (!pl) throw new Error('Audio playlist not found.');
    pl.name = clean;
    pl.updatedAt = new Date().toISOString();
    this.writeCatalogRaw(catalog);
    return pl;
  }

  deletePlaylist(playlistId: string): AudioLibraryData {
    const catalog = this.readCatalogRaw();
    catalog.playlists = catalog.playlists.filter((p) => p.id !== playlistId);
    this.writeCatalogRaw(catalog);
    return this.readCatalogRaw();
  }

  addTrackToPlaylist(playlistId: string, trackId: string): AudioPlaylist {
    const catalog = this.readCatalogRaw();
    const pl = catalog.playlists.find((p) => p.id === playlistId);
    if (!pl) throw new Error('Audio playlist not found.');
    if (!catalog.tracks.some((t) => t.id === trackId)) {
      throw new Error('Audio track not found.');
    }
    if (!pl.trackIds.includes(trackId)) {
      pl.trackIds.push(trackId);
      pl.updatedAt = new Date().toISOString();
      this.writeCatalogRaw(catalog);
    }
    return pl;
  }

  removeTrackFromPlaylist(playlistId: string, trackId: string): AudioPlaylist {
    const catalog = this.readCatalogRaw();
    const pl = catalog.playlists.find((p) => p.id === playlistId);
    if (!pl) throw new Error('Audio playlist not found.');
    pl.trackIds = pl.trackIds.filter((id) => id !== trackId);
    pl.updatedAt = new Date().toISOString();
    this.writeCatalogRaw(catalog);
    return pl;
  }

  reorderPlaylistTracks(playlistId: string, trackIds: string[]): AudioPlaylist {
    const catalog = this.readCatalogRaw();
    const pl = catalog.playlists.find((p) => p.id === playlistId);
    if (!pl) throw new Error('Audio playlist not found.');
    const knownTracks = new Set(catalog.tracks.map((t) => t.id));
    const seen = new Set<string>();
    const nextIds: string[] = [];
    for (const id of trackIds) {
      if (typeof id === 'string' && knownTracks.has(id) && !seen.has(id)) {
        seen.add(id);
        nextIds.push(id);
      }
    }
    pl.trackIds = nextIds;
    pl.updatedAt = new Date().toISOString();
    this.writeCatalogRaw(catalog);
    return pl;
  }
}
