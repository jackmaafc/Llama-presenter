import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';
import {
  IMAGE_EXTENSIONS,
  MAX_MEDIA_FILE_BYTES,
  VIDEO_EXTENSIONS,
  createEmptyMediaLibrary,
  isAllowedMediaExtension,
  isSafeMediaFilename,
  mergeBuiltInGradients,
  validateMediaItemPatch,
  validateMediaLibraryData,
  type MediaItem,
  type MediaKind,
  type MediaLibraryData,
  type MediaPlaylist,
} from '../../src/shared/media';
import { writeFileAtomicSync } from './atomicFile';
import { resolveInsideRoot } from './security';

const MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
  '.m4v': 'video/x-m4v',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
};

const MP4_BRANDS = new Set([
  'isom',
  'iso2',
  'iso3',
  'iso4',
  'iso5',
  'iso6',
  'mp41',
  'mp42',
  'mp4v',
  'M4V ',
  'M4VP',
  'M4VH',
  'avc1',
  'dash',
  'MSNV',
  'f4v ',
  '3gp4',
  '3gp5',
  '3gp6',
]);

const MOV_BRANDS = new Set([...MP4_BRANDS, 'qt  ', 'QT  ']);

export interface MediaFormatMatch {
  kind: 'image' | 'video';
  mimeType: string;
  detectedFormat: string;
}

export type HttpRangeResult =
  | { kind: 'none' }
  | { kind: 'invalid' }
  | { kind: 'ok'; start: number; end: number };

export interface MediaCleanupReport {
  removedCount: number;
  removedFiles: string[];
  freedBytes: number;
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
  if (buf.byteLength >= 2 && buf[0] === 0x4d && buf[1] === 0x5a) return true; // PE/MZ exe
  if (
    buf.byteLength >= 4 &&
    buf[0] === 0x7f &&
    buf[1] === 0x45 &&
    buf[2] === 0x4c &&
    buf[3] === 0x46
  ) {
    return true; // ELF
  }
  if (buf.byteLength >= 4 && buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46) {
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
 * Inspects file header magic bytes and verifies they match the claimed media extension.
 * Rejects SVG, HTML, JS, PDF, executables, and spoofed files (e.g., PNG renamed .mp4 or EXE renamed .png).
 */
export function sniffMediaFormat(headerBytes: Uint8Array, rawExt: string): MediaFormatMatch {
  const ext = rawExt.toLowerCase();
  if (!isAllowedMediaExtension(ext)) {
    throw new Error(`Unsupported media file type "${ext || 'unknown'}". Allowed: PNG, JPG, WEBP, GIF, MP4, WEBM, MOV, M4V.`);
  }
  if (headerBytes.byteLength < 12) {
    throw new Error('This file is too small or empty to be a valid image or video.');
  }
  if (looksLikeExecutableOrMarkup(headerBytes)) {
    throw new Error('Rejected for safety: SVG, HTML, scripts, PDFs, and executable files are not allowed in the media library.');
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  const isPng =
    headerBytes[0] === 0x89 &&
    headerBytes[1] === 0x50 &&
    headerBytes[2] === 0x4e &&
    headerBytes[3] === 0x47 &&
    headerBytes[4] === 0x0d &&
    headerBytes[5] === 0x0a &&
    headerBytes[6] === 0x1a &&
    headerBytes[7] === 0x0a;
  if (isPng) {
    if (ext !== '.png') {
      throw new Error(`File contents are PNG, which does not match extension "${ext}".`);
    }
    return { kind: 'image', mimeType: 'image/png', detectedFormat: 'png' };
  }

  // JPEG: FF D8 FF
  const isJpeg = headerBytes[0] === 0xff && headerBytes[1] === 0xd8 && headerBytes[2] === 0xff;
  if (isJpeg) {
    if (ext !== '.jpg' && ext !== '.jpeg') {
      throw new Error(`File contents are JPEG, which does not match extension "${ext}".`);
    }
    return { kind: 'image', mimeType: 'image/jpeg', detectedFormat: 'jpeg' };
  }

  // GIF: GIF87a or GIF89a
  const gifSig = asciiAt(headerBytes, 0, 6);
  if (gifSig === 'GIF87a' || gifSig === 'GIF89a') {
    if (ext !== '.gif') {
      throw new Error(`File contents are GIF, which does not match extension "${ext}".`);
    }
    return { kind: 'image', mimeType: 'image/gif', detectedFormat: 'gif' };
  }

  // WebP: RIFF....WEBP
  if (asciiAt(headerBytes, 0, 4) === 'RIFF' && asciiAt(headerBytes, 8, 4) === 'WEBP') {
    if (ext !== '.webp') {
      throw new Error(`File contents are WebP, which does not match extension "${ext}".`);
    }
    return { kind: 'image', mimeType: 'image/webp', detectedFormat: 'webp' };
  }

  // WebM (EBML): 1A 45 DF A3
  const isEbml =
    headerBytes[0] === 0x1a &&
    headerBytes[1] === 0x45 &&
    headerBytes[2] === 0xdf &&
    headerBytes[3] === 0xa3;
  if (isEbml) {
    if (ext !== '.webm') {
      throw new Error(`File contents are WebM/MKV, which does not match extension "${ext}".`);
    }
    return { kind: 'video', mimeType: 'video/webm', detectedFormat: 'webm' };
  }

  // MP4 / M4V / MOV (ISOBMFF): 'ftyp' at offset 4..7
  if (asciiAt(headerBytes, 4, 4) === 'ftyp') {
    const majorBrand = asciiAt(headerBytes, 8, 4);
    const boxSize =
      ((headerBytes[0] << 24) >>> 0) +
      (headerBytes[1] << 16) +
      (headerBytes[2] << 8) +
      headerBytes[3];
    const isValidBoxSize = boxSize === 0 || boxSize === 1 || boxSize >= 12;
    if (!isValidBoxSize) {
      throw new Error('Rejected invalid video container header.');
    }
    if (ext === '.mov') {
      if (!MOV_BRANDS.has(majorBrand)) {
        throw new Error(`Unsupported QuickTime/MOV brand "${majorBrand}".`);
      }
      return { kind: 'video', mimeType: 'video/quicktime', detectedFormat: 'mov' };
    }
    if (ext === '.mp4' || ext === '.m4v') {
      if (!MP4_BRANDS.has(majorBrand)) {
        throw new Error(`Unsupported MP4/M4V brand "${majorBrand}".`);
      }
      return {
        kind: 'video',
        mimeType: ext === '.m4v' ? 'video/x-m4v' : 'video/mp4',
        detectedFormat: ext.slice(1),
      };
    }
    throw new Error(`File contents are video (MP4/MOV), which does not match extension "${ext}".`);
  }

  if (IMAGE_EXTENSIONS.has(ext)) {
    throw new Error(`This "${ext}" file does not match valid image bytes and was rejected.`);
  }
  if (VIDEO_EXTENSIONS.has(ext)) {
    throw new Error(`This "${ext}" file does not match valid video bytes and was rejected.`);
  }
  throw new Error('Unrecognized media file format.');
}

/**
 * Generates a collision-free, cross-platform safe filename for `<library>/media/`.
 */
export function generateSafeMediaFilename(originalName: string, ext: string): string {
  const lowerExt = ext.toLowerCase();
  if (!isAllowedMediaExtension(lowerExt)) {
    throw new Error(`Disallowed media extension: ${ext}`);
  }
  const baseName = path.basename(originalName, path.extname(originalName));
  const stem = baseName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42);
  const safeStem =
    !stem || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(stem) ? 'media' : stem;
  const suffix = crypto.randomBytes(4).toString('hex');
  return `${safeStem}-${suffix}${lowerExt}`;
}

/**
 * Parses a single HTTP `Range` header safely for media streaming.
 */
export function parseHttpRangeHeader(
  rangeHeader: string | null | undefined,
  totalSize: number,
): HttpRangeResult {
  if (!rangeHeader || !rangeHeader.trim()) {
    return { kind: 'none' };
  }
  if (!Number.isInteger(totalSize) || totalSize <= 0) {
    return { kind: 'invalid' };
  }
  const trimmed = rangeHeader.trim();
  if (!trimmed.toLowerCase().startsWith('bytes=')) {
    return { kind: 'invalid' };
  }
  const spec = trimmed.slice(6).trim();
  // Reject multi-range requests (comma) for simplicity & safety
  if (!spec || spec.includes(',')) {
    return { kind: 'invalid' };
  }
  const match = /^(\d*)-(\d*)$/.exec(spec);
  if (!match) {
    return { kind: 'invalid' };
  }
  const [, startStr, endStr] = match;
  if (!startStr && !endStr) {
    return { kind: 'invalid' };
  }

  // Suffix range: bytes=-500
  if (!startStr && endStr) {
    const suffix = Number(endStr);
    if (!Number.isSafeInteger(suffix) || suffix <= 0) {
      return { kind: 'invalid' };
    }
    const start = Math.max(0, totalSize - suffix);
    return { kind: 'ok', start, end: totalSize - 1 };
  }

  const start = Number(startStr);
  if (!Number.isSafeInteger(start) || start < 0 || start >= totalSize) {
    return { kind: 'invalid' };
  }

  // Open-ended range: bytes=100-
  if (!endStr) {
    return { kind: 'ok', start, end: totalSize - 1 };
  }

  const end = Number(endStr);
  if (!Number.isSafeInteger(end) || end < start) {
    return { kind: 'invalid' };
  }
  return { kind: 'ok', start, end: Math.min(end, totalSize - 1) };
}

/**
 * Strictly validates a `cdmedia://local/<filename>` URL and returns the single safe filename.
 */
export function parseCdmediaRequestUrl(rawUrl: string): string {
  if (!rawUrl || typeof rawUrl !== 'string') {
    throw new Error('Empty media URL.');
  }
  if (rawUrl.includes('\0')) {
    throw new Error('Null byte rejected in media URL.');
  }
  // Block raw encoded traversal or separators before URL normalization can collapse them
  const lowerRaw = rawUrl.toLowerCase();
  if (
    lowerRaw.includes('%2e') ||
    lowerRaw.includes('%2f') ||
    lowerRaw.includes('%5c') ||
    lowerRaw.includes('%00') ||
    lowerRaw.includes('\\')
  ) {
    throw new Error('Encoded path traversal rejected in media URL.');
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid media URL.');
  }
  if (parsed.protocol !== 'cdmedia:') {
    throw new Error('Unsupported protocol.');
  }
  if (parsed.hostname !== 'local') {
    throw new Error('Disallowed media host.');
  }
  if (parsed.username || parsed.password || parsed.port) {
    throw new Error('Unexpected URL authority components.');
  }
  if (parsed.search || parsed.hash) {
    throw new Error('Query parameters and fragments are not allowed in media URLs.');
  }
  if (!parsed.pathname.startsWith('/') || parsed.pathname.length < 2) {
    throw new Error('Missing media filename.');
  }

  const rawSegment = parsed.pathname.slice(1);
  if (rawSegment.includes('/')) {
    throw new Error('Nested paths are not allowed in media URLs.');
  }

  let decoded: string;
  try {
    decoded = decodeURIComponent(rawSegment);
  } catch {
    throw new Error('Malformed URL encoding.');
  }
  if (!isSafeMediaFilename(decoded)) {
    throw new Error('Invalid or disallowed media filename.');
  }
  return decoded;
}

/**
 * Resolves a filename strictly inside `<mediaDir>` using `realpathSync` to defeat symlink escapes.
 */
export function resolveMediaFileInsideRoot(mediaDir: string, filename: string): string {
  if (!isSafeMediaFilename(filename)) {
    throw new Error(`Unsafe media filename: ${filename}`);
  }
  if (!fs.existsSync(mediaDir)) {
    throw new Error('Media folder does not exist.');
  }
  const mediaDirReal = fs.realpathSync(mediaDir);
  const candidate = resolveInsideRoot(mediaDirReal, filename);

  if (!fs.existsSync(candidate)) {
    throw new Error('Media file not found.');
  }

  const lstat = fs.lstatSync(candidate);
  if (lstat.isSymbolicLink()) {
    throw new Error('Symbolic links are not allowed in the media folder.');
  }

  const targetReal = fs.realpathSync(candidate);
  const rootWithSep = mediaDirReal.endsWith(path.sep) ? mediaDirReal : mediaDirReal + path.sep;
  const isInside =
    process.platform === 'win32'
      ? targetReal.toLowerCase().startsWith(rootWithSep.toLowerCase())
      : targetReal.startsWith(rootWithSep);
  if (!isInside) {
    throw new Error('Media path escapes the media folder.');
  }
  const stat = fs.statSync(targetReal);
  if (!stat.isFile()) {
    throw new Error('Requested media path is not a regular file.');
  }
  return targetReal;
}

export interface CdmediaServeDescriptor {
  status: 200 | 206 | 400 | 403 | 404 | 416;
  headers: Record<string, string>;
  filePath?: string;
  start?: number;
  end?: number;
  bodyText?: string;
}

/**
 * Pure descriptor builder for serving `cdmedia://` requests (easy to unit test without Electron).
 */
export function resolveCdmediaServe(
  rawUrl: string,
  mediaDir: string,
  rangeHeader?: string | null,
): CdmediaServeDescriptor {
  const baseHeaders: Record<string, string> = {
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
  };

  let filename: string;
  try {
    filename = parseCdmediaRequestUrl(rawUrl);
  } catch (err) {
    return {
      status: 403,
      headers: { ...baseHeaders, 'Content-Type': 'text/plain; charset=utf-8' },
      bodyText: err instanceof Error ? err.message : 'Forbidden media request.',
    };
  }

  let filePath: string;
  try {
    filePath = resolveMediaFileInsideRoot(mediaDir, filename);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Not found';
    const isNotFound = msg === 'Media file not found.' || msg === 'Media folder does not exist.';
    return {
      status: isNotFound ? 404 : 403,
      headers: { ...baseHeaders, 'Content-Type': 'text/plain; charset=utf-8' },
      bodyText: msg,
    };
  }

  const stat = fs.statSync(filePath);
  const totalSize = stat.size;
  const ext = path.extname(filename).toLowerCase();
  const mimeType = MIME_BY_EXT[ext] || 'application/octet-stream';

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

/** Converts a `CdmediaServeDescriptor` into a Web `Response` for Electron `protocol.handle`. */
export function serveCdmediaResponse(
  rawUrl: string,
  mediaDir: string,
  rangeHeader?: string | null,
): Response {
  const desc = resolveCdmediaServe(rawUrl, mediaDir, rangeHeader);
  if (!desc.filePath) {
    return new Response(desc.bodyText || '', {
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

export class MediaService {
  private readonly libraryPath: string;

  constructor(libraryPath: string) {
    this.libraryPath = path.resolve(libraryPath);
  }

  getMediaDir(): string {
    return resolveInsideRoot(this.libraryPath, 'media');
  }

  getCatalogPath(): string {
    return resolveInsideRoot(this.libraryPath, 'media-library.json');
  }

  ensureDirs(): void {
    fs.mkdirSync(this.getMediaDir(), { recursive: true });
  }

  private readCatalogRaw(): MediaLibraryData {
    const catalogPath = this.getCatalogPath();
    if (!fs.existsSync(catalogPath)) {
      return createEmptyMediaLibrary();
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(catalogPath, 'utf8')) as unknown;
      return validateMediaLibraryData(parsed);
    } catch {
      return createEmptyMediaLibrary();
    }
  }

  private writeCatalogRaw(data: MediaLibraryData): void {
    const clean = validateMediaLibraryData(data);
    writeFileAtomicSync(this.getCatalogPath(), JSON.stringify(clean, null, 2));
  }

  /** Returns merged library (6 built-in gradients + user images/videos + custom playlists). */
  getLibrary(): MediaLibraryData {
    const raw = this.readCatalogRaw();
    return {
      schemaVersion: raw.schemaVersion,
      items: mergeBuiltInGradients(raw.items),
      playlists: raw.playlists,
    };
  }

  /** Validates magic bytes, size limit, and extension, then copies safely into `<library>/media/`. */
  importMediaFile(sourcePath: string, overrideName?: string): MediaItem {
    this.ensureDirs();
    if (!sourcePath || typeof sourcePath !== 'string' || sourcePath.includes('\0')) {
      throw new Error('Invalid media file path.');
    }
    const resolvedSrc = path.resolve(sourcePath);
    if (!fs.existsSync(resolvedSrc)) {
      throw new Error('Selected media file does not exist.');
    }
    const stat = fs.statSync(resolvedSrc);
    if (!stat.isFile()) {
      throw new Error('Selected path is not a regular file.');
    }
    if (stat.size <= 0) {
      throw new Error('Selected media file is empty.');
    }
    if (stat.size > MAX_MEDIA_FILE_BYTES) {
      throw new Error(`Media file exceeds the 500 MB safety limit (${Math.round(stat.size / (1024 * 1024))} MB).`);
    }

    const ext = path.extname(resolvedSrc).toLowerCase();
    const headerBuf = Buffer.alloc(Math.min(512, stat.size));
    const fd = fs.openSync(resolvedSrc, 'r');
    try {
      fs.readSync(fd, headerBuf, 0, headerBuf.length, 0);
    } finally {
      fs.closeSync(fd);
    }

    const format = sniffMediaFormat(headerBuf, ext);
    const uniqueName = generateSafeMediaFilename(path.basename(resolvedSrc), ext);
    const targetPath = resolveInsideRoot(this.getMediaDir(), uniqueName);
    fs.copyFileSync(resolvedSrc, targetPath);

    const displayName =
      overrideName && overrideName.trim()
        ? overrideName.trim().slice(0, 120)
        : path.basename(resolvedSrc, path.extname(resolvedSrc)).slice(0, 120) || uniqueName;

    const now = new Date().toISOString();
    const item: MediaItem = {
      id: `media-${crypto.randomBytes(6).toString('hex')}`,
      name: displayName,
      kind: format.kind as MediaKind,
      builtIn: false,
      filename: uniqueName,
      mimeType: format.mimeType,
      sizeBytes: stat.size,
      scaling: 'cover',
      playback: 'loop',
      volume: format.kind === 'video' ? 0.5 : 0,
      muted: true,
      playbackRate: 1,
      trimStartSec: 0,
      trimEndSec: null,
      cues: [],
      createdAt: now,
      updatedAt: now,
    };

    const catalog = this.readCatalogRaw();
    catalog.items.push(item);
    this.writeCatalogRaw(catalog);
    return item;
  }

  /**
   * Imports an in-memory rendered media buffer (e.g. a seamless .webm loop from Video Studio).
   * Runs the exact same extension, size, magic-byte sniffing, and atomic write guards as disk imports.
   */
  importBuffer(originalFilename: string, rawBytes: Uint8Array): MediaItem {
    this.ensureDirs();
    const baseName = path.basename(originalFilename);
    const ext = path.extname(baseName).toLowerCase();
    if (!isAllowedMediaExtension(ext)) {
      throw new Error(`Unsupported media file type "${ext || 'unknown'}".`);
    }
    if (rawBytes.byteLength <= 0) {
      throw new Error('Rendered media file is empty.');
    }
    if (rawBytes.byteLength > MAX_MEDIA_FILE_BYTES) {
      throw new Error('Media file exceeds the 250 MB safety limit.');
    }
    const format = sniffMediaFormat(rawBytes.subarray(0, Math.min(256, rawBytes.byteLength)), ext);
    const id = `med-${crypto.randomBytes(6).toString('hex')}`;
    const storedFilename = `${id}${ext}`;
    const destPath = resolveInsideRoot(this.getMediaDir(), storedFilename);
    const tempPath = `${destPath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tempPath, rawBytes);
    try {
      fs.renameSync(tempPath, destPath);
    } catch (err) {
      try {
        if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
      } catch {
        // Ignore cleanup error
      }
      throw err;
    }

    const now = new Date().toISOString();
    const displayName = path.basename(baseName, ext).trim().slice(0, 120) || 'Generated Loop';
    const item: MediaItem = {
      id,
      name: displayName,
      kind: format.kind,
      filename: storedFilename,
      mimeType: format.mimeType,
      sizeBytes: rawBytes.byteLength,
      scaling: 'cover',
      playback: format.kind === 'video' ? 'loop' : 'stop',
      volume: 0,
      muted: true,
      playbackRate: 1,
      trimStartSec: 0,
      trimEndSec: null,
      cues: [],
      createdAt: now,
      updatedAt: now,
    };

    const catalog = this.readCatalogRaw();
    catalog.items.push(item);
    this.writeCatalogRaw(catalog);
    return item;
  }

  updateMediaItem(itemId: string, patch: unknown): MediaItem {
    const catalog = this.readCatalogRaw();
    const idx = catalog.items.findIndex((item) => item.id === itemId);
    if (idx === -1) {
      throw new Error('Built-in gradients cannot be edited here, or media item was not found.');
    }
    const updated = validateMediaItemPatch(catalog.items[idx], patch);
    catalog.items[idx] = updated;
    this.writeCatalogRaw(catalog);
    return updated;
  }

  deleteMediaItem(itemId: string): void {
    const catalog = this.readCatalogRaw();
    const target = catalog.items.find((item) => item.id === itemId);
    if (!target) {
      throw new Error('Media item not found (built-in gradients cannot be deleted).');
    }
    catalog.items = catalog.items.filter((item) => item.id !== itemId);
    catalog.playlists = catalog.playlists.map((pl) => ({
      ...pl,
      itemIds: pl.itemIds.filter((id) => id !== itemId),
      updatedAt: new Date().toISOString(),
    }));
    this.writeCatalogRaw(catalog);

    if (target.filename && isSafeMediaFilename(target.filename)) {
      try {
        const realPath = resolveMediaFileInsideRoot(this.getMediaDir(), target.filename);
        fs.unlinkSync(realPath);
      } catch {
        // File may already be missing on disk; catalog cleanup still succeeds
      }
    }
  }

  createPlaylist(name: string): MediaPlaylist {
    const clean = name.trim().slice(0, 80);
    if (!clean) throw new Error('Please enter a playlist name.');
    const now = new Date().toISOString();
    const pl: MediaPlaylist = {
      id: `mpl-${crypto.randomBytes(5).toString('hex')}`,
      name: clean,
      itemIds: [],
      createdAt: now,
      updatedAt: now,
    };
    const catalog = this.readCatalogRaw();
    catalog.playlists.push(pl);
    this.writeCatalogRaw(catalog);
    return pl;
  }

  renamePlaylist(playlistId: string, name: string): MediaPlaylist {
    const clean = name.trim().slice(0, 80);
    if (!clean) throw new Error('Please enter a playlist name.');
    const catalog = this.readCatalogRaw();
    const pl = catalog.playlists.find((p) => p.id === playlistId);
    if (!pl) throw new Error('Media playlist not found.');
    pl.name = clean;
    pl.updatedAt = new Date().toISOString();
    this.writeCatalogRaw(catalog);
    return pl;
  }

  deletePlaylist(playlistId: string): void {
    const catalog = this.readCatalogRaw();
    catalog.playlists = catalog.playlists.filter((p) => p.id !== playlistId);
    this.writeCatalogRaw(catalog);
  }

  addItemToPlaylist(playlistId: string, itemId: string): MediaPlaylist {
    const catalog = this.readCatalogRaw();
    const pl = catalog.playlists.find((p) => p.id === playlistId);
    if (!pl) throw new Error('Media playlist not found.');
    if (!pl.itemIds.includes(itemId)) {
      pl.itemIds.push(itemId);
      pl.updatedAt = new Date().toISOString();
      this.writeCatalogRaw(catalog);
    }
    return pl;
  }

  removeItemFromPlaylist(playlistId: string, itemId: string): MediaPlaylist {
    const catalog = this.readCatalogRaw();
    const pl = catalog.playlists.find((p) => p.id === playlistId);
    if (!pl) throw new Error('Media playlist not found.');
    pl.itemIds = pl.itemIds.filter((id) => id !== itemId);
    pl.updatedAt = new Date().toISOString();
    this.writeCatalogRaw(catalog);
    return pl;
  }

  /**
   * Deletes ONLY unreferenced regular media files directly inside `<library>/media/` (depth 1).
   * Strictly refuses symlinks, dotfiles, subdirectories, and non-media extensions.
   */
  cleanUpUnlinkedMedia(options?: { extraReferencedFilenames?: string[] }): MediaCleanupReport {
    const mediaDir = this.getMediaDir();
    if (!fs.existsSync(mediaDir)) {
      return { removedCount: 0, removedFiles: [], freedBytes: 0 };
    }

    const catalog = this.readCatalogRaw();
    const referenced = new Set<string>();
    for (const item of catalog.items) {
      if (item.filename) referenced.add(item.filename);
    }
    for (const extra of options?.extraReferencedFilenames ?? []) {
      if (extra) referenced.add(extra);
    }

    const mediaDirReal = fs.realpathSync(mediaDir);
    const rootWithSep = mediaDirReal.endsWith(path.sep) ? mediaDirReal : mediaDirReal + path.sep;
    const entries = fs.readdirSync(mediaDirReal);

    const removedFiles: string[] = [];
    let freedBytes = 0;

    for (const entry of entries) {
      if (entry.startsWith('.')) continue;
      if (!isSafeMediaFilename(entry)) continue;
      if (referenced.has(entry)) continue;

      const candidate = resolveInsideRoot(mediaDirReal, entry);
      let lstat: fs.Stats;
      try {
        lstat = fs.lstatSync(candidate);
      } catch {
        continue;
      }
      if (lstat.isSymbolicLink() || !lstat.isFile()) continue;

      const realTarget = fs.realpathSync(candidate);
      const isInside =
        process.platform === 'win32'
          ? realTarget.toLowerCase().startsWith(rootWithSep.toLowerCase()) &&
            path.dirname(realTarget).toLowerCase() === mediaDirReal.toLowerCase()
          : realTarget.startsWith(rootWithSep) && path.dirname(realTarget) === mediaDirReal;
      if (!isInside) continue;

      fs.unlinkSync(realTarget);
      removedFiles.push(entry);
      freedBytes += lstat.size;
    }

    return {
      removedCount: removedFiles.length,
      removedFiles,
      freedBytes,
    };
  }
}
