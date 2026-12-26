import JSZip from 'jszip';

export const ZIP_MAX_ENTRIES = 1000;
export const ZIP_MAX_FILE_BYTES = 2 * 1024 * 1024; // 2 MB per song/playlist/settings file
export const ZIP_MAX_BIBLE_FILE_BYTES = 40 * 1024 * 1024; // 40 MB per Bible JSON file
export const ZIP_MAX_TOTAL_BYTES = 120 * 1024 * 1024; // 120 MB total uncompressed

export interface ArchiveEntryFile {
  /** Forward-slash relative path inside the archive (e.g. "songs/amazing-grace.cho") */
  path: string;
  content: string;
}

const WINDOWS_RESERVED_STEM = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/**
 * Validates that a ZIP entry path cannot escape the target library root (zip-slip protection),
 * is not absolute, contains no drive letter or null byte, and uses only safe relative segments.
 */
export function validateZipEntryPath(rawEntryPath: string): { safe: boolean; normalized: string; reason?: string } {
  if (!rawEntryPath || typeof rawEntryPath !== 'string') {
    return { safe: false, normalized: '', reason: 'Empty archive entry path.' };
  }
  if (rawEntryPath.includes('\0')) {
    return { safe: false, normalized: '', reason: 'Null byte detected in archive entry path.' };
  }
  // Normalize backslashes to forward slashes to catch Windows-style traversal too
  const normalizedSlashes = rawEntryPath.replace(/\\/g, '/');

  if (normalizedSlashes.startsWith('/')) {
    return { safe: false, normalized: '', reason: `Absolute path rejected: ${rawEntryPath}` };
  }
  if (/^[a-zA-Z]:/.test(normalizedSlashes)) {
    return { safe: false, normalized: '', reason: `Drive-letter path rejected: ${rawEntryPath}` };
  }

  const segments = normalizedSlashes.split('/').filter((seg) => seg !== '' && seg !== '.');
  if (segments.length === 0) {
    return { safe: false, normalized: '', reason: `Invalid empty path: ${rawEntryPath}` };
  }
  for (const seg of segments) {
    if (seg === '..') {
      return { safe: false, normalized: '', reason: `Parent traversal (..) rejected: ${rawEntryPath}` };
    }
    if (/[<>:"|?*]/.test(seg) || /[. ]$/.test(seg)) {
      return { safe: false, normalized: '', reason: `Unsafe character in path: ${rawEntryPath}` };
    }
  }

  return { safe: true, normalized: segments.join('/') };
}

/** Checks whether a normalized library-relative path is allowed in a ChurchDesk backup/export ZIP. */
export function isAllowedLibraryZipPath(normalizedPath: string): boolean {
  if (
    normalizedPath === 'settings.json' ||
    normalizedPath === 'templates.json' ||
    normalizedPath === 'media-library.json' ||
    normalizedPath === 'stage-studio.json' ||
    normalizedPath === 'audio-library.json' ||
    normalizedPath === 'presentations.json'
  ) {
    return true;
  }
  if (normalizedPath.startsWith('songs/') && normalizedPath.endsWith('.cho')) {
    const parts = normalizedPath.split('/');
    if (parts.length !== 2) return false;
    const filename = parts[1];
    if (filename.startsWith('.') || filename.length <= '.cho'.length) return false;
    const stem = filename.slice(0, -'.cho'.length);
    if (!stem || WINDOWS_RESERVED_STEM.test(stem)) return false;
    return true;
  }
  if (normalizedPath.startsWith('playlists/') && normalizedPath.endsWith('.json')) {
    const parts = normalizedPath.split('/');
    if (parts.length !== 2) return false;
    const filename = parts[1];
    if (filename.startsWith('.') || filename.length <= '.json'.length) return false;
    const stem = filename.slice(0, -'.json'.length);
    if (!stem || WINDOWS_RESERVED_STEM.test(stem)) return false;
    return true;
  }
  if (normalizedPath.startsWith('bibles/') && normalizedPath.endsWith('.json')) {
    const parts = normalizedPath.split('/');
    if (parts.length !== 2) return false;
    const filename = parts[1];
    if (filename.startsWith('.') || filename.length <= '.json'.length) return false;
    const stem = filename.slice(0, -'.json'.length);
    if (!stem || WINDOWS_RESERVED_STEM.test(stem)) return false;
    return true;
  }
  return false;
}

/** Builds a clean deflated ZIP buffer containing only songs (.cho), playlists (.json), and settings.json. */
export async function buildLibraryZipBuffer(files: ArchiveEntryFile[]): Promise<Uint8Array> {
  const zip = new JSZip();

  for (const file of files) {
    const check = validateZipEntryPath(file.path);
    if (!check.safe) {
      throw new Error(check.reason || `Unsafe archive path: ${file.path}`);
    }
    if (!isAllowedLibraryZipPath(check.normalized)) {
      continue;
    }
    zip.file(check.normalized, file.content, { compression: 'DEFLATE' });
  }

  return zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}

export interface ValidatedZipExtract {
  files: ArchiveEntryFile[];
  warnings: string[];
}

interface InternalZipStream {
  on(event: 'data', cb: (chunk: Uint8Array) => void): InternalZipStream;
  on(event: 'error', cb: (err: Error) => void): InternalZipStream;
  on(event: 'end', cb: () => void): InternalZipStream;
  resume(): void;
  pause(): void;
}

/**
 * Directly inspects ZIP Central Directory (PK\x01\x02) and Local File Header (PK\x03\x04) raw entry names
 * before JSZip sanitizes them. Catches zip-slip even on directory entries where JSZip drops unsafeOriginalName.
 */
function assertRawZipEntryNamesSafe(zipBytes: Uint8Array, maxEntries: number): void {
  const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
  const decoder = new TextDecoder('utf-8', { fatal: false });
  const len = zipBytes.byteLength;

  // Locate End of Central Directory (EOCD) signature 0x06054b50 from the end (max comment = 65535 bytes)
  const minPos = Math.max(0, len - 65557);
  let eocdOffset = -1;
  for (let pos = len - 22; pos >= minPos; pos -= 1) {
    if (view.getUint32(pos, true) === 0x06054b50) {
      eocdOffset = pos;
      break;
    }
  }
  if (eocdOffset === -1) {
    return; // Let JSZip raise standard corrupt-archive error
  }

  const cdEntryCount = view.getUint16(eocdOffset + 10, true);
  if (cdEntryCount > maxEntries) {
    throw new Error(`Archive rejected: contains ${cdEntryCount} entries (limit is ${maxEntries}).`);
  }
  let cdOffset = view.getUint32(eocdOffset + 16, true);
  for (let i = 0; i < cdEntryCount && cdOffset + 46 <= len; i += 1) {
    if (view.getUint32(cdOffset, true) !== 0x02014b50) break;
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const nameStart = cdOffset + 46;
    const nameEnd = nameStart + nameLen;
    if (nameEnd > len) break;

    const rawName = decoder.decode(zipBytes.subarray(nameStart, nameEnd));
    const check = validateZipEntryPath(rawName);
    if (!check.safe) {
      throw new Error(`Archive rejected for security: ${check.reason}`);
    }

    cdOffset = nameEnd + extraLen + commentLen;
  }
}

function readZipEntryWithLimit(
  entry: JSZip.JSZipObject,
  normalizedName: string,
  maxFileBytes: number,
  remainingTotalBytes: number,
  maxTotalBytes: number,
): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let collected = 0;
    let settled = false;

    const stream = (
      entry as unknown as { internalStream(type: 'uint8array'): InternalZipStream }
    ).internalStream('uint8array');

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      try {
        stream.pause();
      } catch {
        // Ignore pause error
      }
      reject(err);
    };

    stream
      .on('data', (chunk: Uint8Array) => {
        if (settled) return;
        collected += chunk.byteLength;
        if (collected > maxFileBytes) {
          fail(
            new Error(
              `Archive rejected: "${normalizedName}" is too large (exceeds ${maxFileBytes} bytes).`,
            ),
          );
          return;
        }
        if (collected > remainingTotalBytes) {
          fail(
            new Error(
              `Archive rejected: total uncompressed size exceeds limit (${maxTotalBytes} bytes).`,
            ),
          );
          return;
        }
        chunks.push(chunk);
      })
      .on('error', (err: Error) => {
        fail(err instanceof Error ? err : new Error(String(err)));
      })
      .on('end', () => {
        if (settled) return;
        settled = true;
        const out = new Uint8Array(collected);
        let offset = 0;
        for (const chunk of chunks) {
          out.set(chunk, offset);
          offset += chunk.byteLength;
        }
        resolve(out);
      })
      .resume();
  });
}

/**
 * Safely parses and validates a ChurchDesk ZIP archive completely in memory before writing anything to disk.
 * Enforces zip-slip protection (including directory entries), entry-count cap, streaming per-file size cap,
 * total uncompressed size cap (zip-bomb defense), allowed file extension whitelist, and strict UTF-8 decoding.
 */
export async function parseAndValidateLibraryZip(
  zipBytes: Uint8Array,
  limits?: {
    maxEntries: number;
    maxFileBytes: number;
    maxTotalBytes: number;
    maxBibleFileBytes?: number;
  },
): Promise<ValidatedZipExtract> {
  const effectiveLimits = limits ?? {
    maxEntries: ZIP_MAX_ENTRIES,
    maxFileBytes: ZIP_MAX_FILE_BYTES,
    maxTotalBytes: ZIP_MAX_TOTAL_BYTES,
    maxBibleFileBytes: ZIP_MAX_BIBLE_FILE_BYTES,
  };
  assertRawZipEntryNamesSafe(zipBytes, effectiveLimits.maxEntries);
  const zip = await JSZip.loadAsync(zipBytes);
  const allNames = Object.keys(zip.files);

  if (allNames.length > effectiveLimits.maxEntries) {
    throw new Error(
      `Archive rejected: contains ${allNames.length} entries (limit is ${effectiveLimits.maxEntries}).`,
    );
  }

  const decoder = new TextDecoder('utf-8', { fatal: true });
  const files: ArchiveEntryFile[] = [];
  const warnings: string[] = [];
  let totalBytes = 0;

  for (const rawName of allNames) {
    const entry = zip.files[rawName];

    // JSZip sanitizes entry.name on load and preserves the raw archive header name in unsafeOriginalName.
    // Validate BOTH on EVERY entry (including directories) so zip-slip archives are explicitly rejected.
    const unsafeOriginal = (entry as unknown as { unsafeOriginalName?: string }).unsafeOriginalName;
    if (unsafeOriginal) {
      const origCheck = validateZipEntryPath(unsafeOriginal);
      if (!origCheck.safe) {
        throw new Error(`Archive rejected for security: ${origCheck.reason}`);
      }
    }

    const check = validateZipEntryPath(rawName);
    if (!check.safe) {
      throw new Error(`Archive rejected for security: ${check.reason}`);
    }

    if (entry.dir) continue;

    if (!isAllowedLibraryZipPath(check.normalized)) {
      warnings.push(`Skipped non-library file: ${check.normalized}`);
      continue;
    }

    const remainingTotal = Math.max(0, effectiveLimits.maxTotalBytes - totalBytes);
    const isBibleFile = check.normalized.startsWith('bibles/') && check.normalized.endsWith('.json');
    const perFileLimit =
      isBibleFile && effectiveLimits.maxBibleFileBytes !== undefined
        ? effectiveLimits.maxBibleFileBytes
        : effectiveLimits.maxFileBytes;
    const bytes = await readZipEntryWithLimit(
      entry,
      check.normalized,
      perFileLimit,
      remainingTotal,
      effectiveLimits.maxTotalBytes,
    );
    totalBytes += bytes.byteLength;

    let decoded: string;
    try {
      decoded = decoder.decode(bytes);
    } catch {
      throw new Error(`Archive rejected: "${check.normalized}" is not valid UTF-8 text.`);
    }

    files.push({
      path: check.normalized,
      content: decoded,
    });
  }

  return { files, warnings };
}
