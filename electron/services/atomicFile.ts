import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const RENAME_RETRY_CODES = new Set(['EPERM', 'EBUSY', 'EACCES']);

function sleepSync(ms: number): void {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    // Tiny bounded backoff for Windows antivirus/indexer file locks
  }
}

/**
 * Atomically writes raw bytes to `filePath`:
 * writes to a sibling `.tmp` file, fsyncs it to disk, then renames it over the target.
 * A crash mid-write never corrupts the existing song, playlist, or settings file.
 */
export function writeFileAtomicSync(filePath: string, data: string | Uint8Array): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });

  const suffix = crypto.randomBytes(6).toString('hex');
  const tmpPath = path.join(dir, `.${path.basename(filePath)}.${suffix}.tmp`);
  const buffer = typeof data === 'string' ? Buffer.from(data, 'utf8') : Buffer.from(data);

  let fd: number | null = null;
  try {
    fd = fs.openSync(tmpPath, 'w');
    fs.writeFileSync(fd, buffer);
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;

    let lastErr: unknown = null;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      try {
        fs.renameSync(tmpPath, filePath);
        return;
      } catch (err) {
        lastErr = err;
        const code = (err as NodeJS.ErrnoException)?.code;
        if (code && RENAME_RETRY_CODES.has(code) && attempt < 3) {
          sleepSync(25 * (attempt + 1));
          continue;
        }
        throw err;
      }
    }
    throw lastErr;
  } catch (err) {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // Ignore close errors while unwinding
      }
    }
    try {
      if (fs.existsSync(tmpPath)) {
        fs.unlinkSync(tmpPath);
      }
    } catch {
      // Best-effort temp cleanup
    }
    throw err;
  }
}
