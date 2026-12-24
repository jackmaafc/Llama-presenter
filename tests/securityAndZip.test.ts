import JSZip from 'jszip';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { validateIdString } from '../electron/services/ipcValidation';
import {
  assertSafeFilename,
  resolveInsideRoot,
  validateExternalHttpsUrl,
} from '../electron/services/security';
import {
  buildLibraryZipBuffer,
  isAllowedLibraryZipPath,
  parseAndValidateLibraryZip,
  validateZipEntryPath,
} from '../src/shared/zipHelper';

describe('Security: path traversal, external URLs, and ZIP safety', () => {
  it('blocks path traversal and absolute paths in resolveInsideRoot', () => {
    const root = path.resolve('C:/ChurchDeskTestLib');
    expect(() => resolveInsideRoot(root, '../secret.txt')).toThrow();
    expect(() => resolveInsideRoot(root, 'songs/../../etc/passwd')).toThrow();
    expect(() => resolveInsideRoot(root, '/etc/passwd')).toThrow();
    expect(() => resolveInsideRoot(root, 'C:\\Windows\\system32\\cmd.exe')).toThrow();
    expect(() => resolveInsideRoot(root, 'songs/bad\0.cho')).toThrow();

    const safe = resolveInsideRoot(root, 'songs/amazing-grace.cho');
    expect(safe.startsWith(root)).toBe(true);
  });

  it('validates single-segment filenames strictly', () => {
    expect(assertSafeFilename('amazing-grace.cho', '.cho')).toBe('amazing-grace.cho');
    expect(() => assertSafeFilename('../evil.cho', '.cho')).toThrow();
    expect(() => assertSafeFilename('sub/evil.cho', '.cho')).toThrow();
    expect(() => assertSafeFilename('evil.exe', '.cho')).toThrow();
  });

  it('allows only safe https:// external URLs without embedded credentials', () => {
    expect(validateExternalHttpsUrl('https://www.google.com/search?q=grace')).toContain('https://');
    expect(() => validateExternalHttpsUrl('http://example.com')).toThrow();
    expect(() => validateExternalHttpsUrl('javascript:alert(1)')).toThrow();
    expect(() => validateExternalHttpsUrl('file:///etc/passwd')).toThrow();
    expect(() => validateExternalHttpsUrl('https://user:pass@example.com')).toThrow();
  });

  it('rejects zip-slip paths, absolute paths, and drive letters', () => {
    expect(validateZipEntryPath('../evil.cho').safe).toBe(false);
    expect(validateZipEntryPath('songs/../../evil.cho').safe).toBe(false);
    expect(validateZipEntryPath('songs\\..\\..\\evil.cho').safe).toBe(false);
    expect(validateZipEntryPath('/etc/passwd').safe).toBe(false);
    expect(validateZipEntryPath('C:/evil.cho').safe).toBe(false);
    expect(validateZipEntryPath('songs/ok.cho')).toEqual({ safe: true, normalized: 'songs/ok.cho' });
  });

  it('rejects malicious ZIP archives containing zip-slip, invalid UTF-8, or exceeding limits', async () => {
    // 1. Real zip-slip archive: write valid ZIP with same-length placeholder "XX/escaped.cho",
    //    then patch the raw local + central directory filename bytes to "../escaped.cho".
    const evilZip = new JSZip();
    evilZip.file('XX/escaped.cho', '{title: Evil}');
    const rawBuf = Buffer.from(await evilZip.generateAsync({ type: 'uint8array' }));
    const needle = Buffer.from('XX/escaped.cho', 'utf8');
    const replacement = Buffer.from('../escaped.cho', 'utf8');
    let idx = rawBuf.indexOf(needle);
    expect(idx).toBeGreaterThan(-1);
    while (idx !== -1) {
      replacement.copy(rawBuf, idx);
      idx = rawBuf.indexOf(needle, idx + replacement.length);
    }
    await expect(parseAndValidateLibraryZip(new Uint8Array(rawBuf))).rejects.toThrow(/traversal|security/i);

    // 2. Entry-count cap
    const manyZip = new JSZip();
    for (let i = 0; i < 6; i += 1) {
      manyZip.file(`songs/song-${i}.cho`, '{title: S}');
    }
    const manyBytes = await manyZip.generateAsync({ type: 'uint8array' });
    await expect(
      parseAndValidateLibraryZip(manyBytes, { maxEntries: 5, maxFileBytes: 10000, maxTotalBytes: 50000 }),
    ).rejects.toThrow(/entries/i);

    // 3. Per-file size cap
    const bigZip = new JSZip();
    bigZip.file('songs/huge.cho', 'A'.repeat(200));
    const bigBytes = await bigZip.generateAsync({ type: 'uint8array' });
    await expect(
      parseAndValidateLibraryZip(bigBytes, { maxEntries: 10, maxFileBytes: 100, maxTotalBytes: 50000 }),
    ).rejects.toThrow(/too large/i);

    // 4. Invalid UTF-8 bytes
    const binZip = new JSZip();
    binZip.file('songs/bad-utf8.cho', new Uint8Array([0xff, 0xfe, 0xfd]));
    const binBytes = await binZip.generateAsync({ type: 'uint8array' });
    await expect(parseAndValidateLibraryZip(binBytes)).rejects.toThrow(/UTF-8/i);
  });

  it('excludes cache/ and backups/ when building library export ZIP', async () => {
    const bytes = await buildLibraryZipBuffer([
      { path: 'songs/amazing-grace.cho', content: '{title: Amazing Grace}' },
      { path: 'playlists/sunday.json', content: '{"id":"sunday","name":"Sunday","items":[]}' },
      { path: 'settings.json', content: '{}' },
      { path: 'cache/search-index.json', content: '{"should":"skip"}' },
      { path: 'backups/old.zip', content: 'skip' },
    ]);
    const parsed = await parseAndValidateLibraryZip(bytes);
    expect(parsed.files.map((f) => f.path).sort()).toEqual([
      'playlists/sunday.json',
      'settings.json',
      'songs/amazing-grace.cho',
    ]);
  });

  it('rejects zip-slip directory entries, dotfiles, reserved names, and validates song IDs', async () => {
    // Directory entry with traversal patched in raw ZIP bytes
    const dirZip = new JSZip();
    dirZip.folder('XX/evil/');
    const rawDirBuf = Buffer.from(await dirZip.generateAsync({ type: 'uint8array' }));
    const needle = Buffer.from('XX/evil/', 'utf8');
    const replacement = Buffer.from('../evil/', 'utf8');
    let idx = rawDirBuf.indexOf(needle);
    expect(idx).toBeGreaterThan(-1);
    while (idx !== -1) {
      replacement.copy(rawDirBuf, idx);
      idx = rawDirBuf.indexOf(needle, idx + replacement.length);
    }
    await expect(parseAndValidateLibraryZip(new Uint8Array(rawDirBuf))).rejects.toThrow(/traversal|security/i);

    expect(isAllowedLibraryZipPath('songs/.hidden.cho')).toBe(false);
    expect(isAllowedLibraryZipPath('songs/CON.cho')).toBe(false);
    expect(isAllowedLibraryZipPath('songs/NUL.cho')).toBe(false);
    expect(validateZipEntryPath('songs/trailing.cho.').safe).toBe(false);

    // Safe Unicode/space song IDs allowed; traversal/reserved blocked
    expect(validateIdString('My Hymn 1')).toBe('My Hymn 1');
    expect(validateIdString('அதிசய_கிருபை')).toBe('அதிசய_கிருபை');
    expect(() => validateIdString('../secret')).toThrow();
    expect(() => validateIdString('CON')).toThrow();
    expect(() => validateIdString('.hidden')).toThrow();
  });

  it('aborts highly compressible oversized ZIP entry during streaming read', async () => {
    const bombZip = new JSZip();
    bombZip.file('songs/bomb.cho', 'A'.repeat(200_000), { compression: 'DEFLATE' });
    const bytes = await bombZip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
    // Compressed size is tiny (< 2 KB), uncompressed is 200 KB -> must reject under 50 KB cap
    expect(bytes.byteLength).toBeLessThan(5_000);
    await expect(
      parseAndValidateLibraryZip(bytes, { maxEntries: 10, maxFileBytes: 50_000, maxTotalBytes: 100_000 }),
    ).rejects.toThrow(/too large/i);
  });
});
