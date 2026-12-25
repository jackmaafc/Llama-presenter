import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { LibraryService } from '../electron/services/libraryService';
import {
  MediaService,
  parseCdmediaRequestUrl,
  parseHttpRangeHeader,
  resolveCdmediaServe,
  resolveMediaFileInsideRoot,
  sniffMediaFormat,
} from '../electron/services/mediaService';
import { hashPin } from '../electron/services/pinAuth';
import { isSafeCdmediaUrl, isSafeGradientCss, isSafeMediaFilename } from '../src/shared/media';
import { duplicateTemplate, BUILT_IN_TEMPLATES } from '../src/shared/templates';

const VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
]);

const VALID_MP4 = Buffer.from([
  0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, // size 24 + 'ftyp'
  0x69, 0x73, 0x6f, 0x6d, // 'isom'
  0x00, 0x00, 0x02, 0x00,
  0x69, 0x73, 0x6f, 0x6d,
]);

const VALID_WEBM = Buffer.from([
  0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81,
  0x01, 0x42, 0xf7, 0x81, 0x01, 0x42, 0xf2, 0x81,
]);

const VALID_JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
const VALID_GIF = Buffer.from('GIF89a\x01\x00\x01\x00\x80\x00\x00\x00\x00\x00');
const VALID_WEBP = Buffer.from([
  0x52, 0x49, 0x46, 0x46, 0x20, 0x00, 0x00, 0x00,
  0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20,
]);
const VALID_M4V = Buffer.from([
  0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70,
  0x4d, 0x34, 0x56, 0x20, // 'M4V '
  0x00, 0x00, 0x02, 0x00,
]);
const VALID_MOV = Buffer.from([
  0x00, 0x00, 0x00, 0x14, 0x66, 0x74, 0x79, 0x70,
  0x71, 0x74, 0x20, 0x20, // 'qt  '
  0x00, 0x00, 0x02, 0x00,
]);
const FAKE_EXE = Buffer.concat([Buffer.from([0x4d, 0x5a, 0x90, 0x00]), Buffer.alloc(16, 0)]);
const FAKE_SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
const FAKE_HTML = Buffer.from('<!DOCTYPE html><html><script>alert(1)</script></html>');

const tempDirs: string[] = [];
function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'churchdesk-media-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const d = tempDirs.pop()!;
    fs.rmSync(d, { recursive: true, force: true });
  }
});

describe('Media Security, cdmedia:// Protocol, Range & Backups (Phase 4)', () => {
  it('sniffs valid magic bytes and rejects spoofed .exe/.svg/.html renamed to .png/.mp4', () => {
    expect(sniffMediaFormat(VALID_PNG, '.png').mimeType).toBe('image/png');
    expect(sniffMediaFormat(VALID_JPEG, '.jpg').mimeType).toBe('image/jpeg');
    expect(sniffMediaFormat(VALID_JPEG, '.jpeg').mimeType).toBe('image/jpeg');
    expect(sniffMediaFormat(VALID_GIF, '.gif').mimeType).toBe('image/gif');
    expect(sniffMediaFormat(VALID_WEBP, '.webp').mimeType).toBe('image/webp');
    expect(sniffMediaFormat(VALID_MP4, '.mp4').mimeType).toBe('video/mp4');
    expect(sniffMediaFormat(VALID_M4V, '.m4v').mimeType).toBe('video/x-m4v');
    expect(sniffMediaFormat(VALID_MOV, '.mov').mimeType).toBe('video/quicktime');
    expect(sniffMediaFormat(VALID_WEBM, '.webm').mimeType).toBe('video/webm');

    // Extension mismatch
    expect(() => sniffMediaFormat(VALID_PNG, '.mp4')).toThrow(/does not match/i);
    expect(() => sniffMediaFormat(VALID_MP4, '.png')).toThrow(/does not match/i);

    // Disallowed extensions
    expect(() => sniffMediaFormat(FAKE_SVG, '.svg')).toThrow(/unsupported/i);
    expect(() => sniffMediaFormat(FAKE_HTML, '.html')).toThrow(/unsupported/i);
    expect(() => sniffMediaFormat(FAKE_EXE, '.exe')).toThrow(/unsupported/i);

    // Spoofed dangerous files renamed to .png or .mp4
    expect(() => sniffMediaFormat(FAKE_EXE, '.png')).toThrow(/safety|not allowed/i);
    expect(() => sniffMediaFormat(FAKE_SVG, '.png')).toThrow(/safety|not allowed/i);
    expect(() => sniffMediaFormat(FAKE_HTML, '.mp4')).toThrow(/safety|not allowed/i);
  });

  it('rejects path traversal, encoded %2e%2e, wrong host, query strings, dotfiles, and reserved names in cdmedia://', () => {
    expect(parseCdmediaRequestUrl('cdmedia://local/worship-a1b2c3d4.png')).toBe('worship-a1b2c3d4.png');
    expect(isSafeCdmediaUrl('cdmedia://local/worship-a1b2c3d4.png')).toBe(true);

    const blockedUrls = [
      'cdmedia://evil/test.png',
      'cdmedia://local/../settings.json',
      'cdmedia://local/%2e%2e/settings.json',
      'cdmedia://local/sub/image.png',
      'cdmedia://local/image.png?foo=bar',
      'cdmedia://local/.hidden.png',
      'cdmedia://local/con.png',
      'cdmedia://local/con.test.png',
      'cdmedia://local/AUX.foo.mp4',
      'cdmedia://local/nul.bar.jpg',
      'cdmedia://local/lpt1.a.webp',
      'cdmedia://local/com2.z.gif',
      'cdmedia://local/exploit.svg',
      'cdmedia://local/exploit.html',
      'cdmedia://local/foo%5cbar.png',
      'cdmedia://user:pass@local/image.png',
      'file:///etc/passwd',
    ];
    for (const url of blockedUrls) {
      expect(() => parseCdmediaRequestUrl(url)).toThrow();
    }
    expect(isSafeMediaFilename('con.test.png')).toBe(false);
    expect(isSafeMediaFilename('AUX.foo.mp4')).toBe(false);
    expect(isSafeMediaFilename('nul.bar.jpg')).toBe(false);
    expect(isSafeMediaFilename('worship-a1b2c3d4.png')).toBe(true);

    expect(isSafeGradientCss('radial-gradient(circle at 20% 20%, #112233 0%, #000000 100%)')).toBe(true);
    expect(isSafeGradientCss('url(javascript:alert(1))')).toBe(false);
    expect(isSafeGradientCss('linear-gradient(red, blue); background: url(x)')).toBe(false);
  });

  it('parses HTTP Range headers safely with strict bounds checks', () => {
    expect(parseHttpRangeHeader(null, 1000)).toEqual({ kind: 'none' });
    expect(parseHttpRangeHeader('bytes=0-99', 1000)).toEqual({ kind: 'ok', start: 0, end: 99 });
    expect(parseHttpRangeHeader('bytes=500-', 1000)).toEqual({ kind: 'ok', start: 500, end: 999 });
    expect(parseHttpRangeHeader('bytes=-200', 1000)).toEqual({ kind: 'ok', start: 800, end: 999 });
    expect(parseHttpRangeHeader('bytes=0-99999', 1000)).toEqual({ kind: 'ok', start: 0, end: 999 });

    // Invalid ranges -> 416
    expect(parseHttpRangeHeader('bytes=1000-1200', 1000)).toEqual({ kind: 'invalid' });
    expect(parseHttpRangeHeader('bytes=500-200', 1000)).toEqual({ kind: 'invalid' });
    expect(parseHttpRangeHeader('bytes=0-10, 20-30', 1000)).toEqual({ kind: 'invalid' });
    expect(parseHttpRangeHeader('bytes=-0', 1000)).toEqual({ kind: 'invalid' });
    expect(parseHttpRangeHeader('items=0-10', 1000)).toEqual({ kind: 'invalid' });
  });

  it('serves valid PNG bytes with nosniff and 206 Partial Content, and blocks symlink escapes', () => {
    const libDir = makeTempDir();
    const outsideDir = makeTempDir();
    const mediaSvc = new MediaService(libDir);
    mediaSvc.ensureDirs();

    const srcPng = path.join(outsideDir, 'sanctuary.png');
    fs.writeFileSync(srcPng, VALID_PNG);
    const imported = mediaSvc.importMediaFile(srcPng);

    // 200 OK full response
    const full = resolveCdmediaServe(`cdmedia://local/${imported.filename}`, mediaSvc.getMediaDir(), null);
    expect(full.status).toBe(200);
    expect(full.headers['X-Content-Type-Options']).toBe('nosniff');
    expect(full.headers['Content-Type']).toBe('image/png');
    expect(full.headers['Content-Length']).toBe(String(VALID_PNG.length));

    // 206 Partial Content
    const partial = resolveCdmediaServe(`cdmedia://local/${imported.filename}`, mediaSvc.getMediaDir(), 'bytes=0-7');
    expect(partial.status).toBe(206);
    expect(partial.headers['Content-Range']).toBe(`bytes 0-7/${VALID_PNG.length}`);
    expect(partial.headers['Content-Length']).toBe('8');

    // 416 Range Not Satisfiable
    const badRange = resolveCdmediaServe(`cdmedia://local/${imported.filename}`, mediaSvc.getMediaDir(), 'bytes=999-1000');
    expect(badRange.status).toBe(416);
    expect(badRange.headers['Content-Type']).toBe('text/plain; charset=utf-8');

    // Attempt symlink escape (skip cleanly if OS disallows unprivileged symlink creation on Windows)
    const linkPath = path.join(mediaSvc.getMediaDir(), 'escape.png');
    let symlinkCreated = false;
    try {
      fs.symlinkSync(srcPng, linkPath);
      symlinkCreated = true;
    } catch {
      symlinkCreated = false;
    }
    if (symlinkCreated) {
      expect(() => resolveMediaFileInsideRoot(mediaSvc.getMediaDir(), 'escape.png')).toThrow(/symbolic link/i);
      const denied = resolveCdmediaServe('cdmedia://local/escape.png', mediaSvc.getMediaDir(), null);
      expect(denied.status).toBe(403);
    }
  });

  it('cleans up ONLY unlinked regular media files directly inside media/', () => {
    const libDir = makeTempDir();
    const srcDir = makeTempDir();
    const mediaSvc = new MediaService(libDir);
    mediaSvc.ensureDirs();

    const pngSrc = path.join(srcDir, 'kept.png');
    fs.writeFileSync(pngSrc, VALID_PNG);
    const kept = mediaSvc.importMediaFile(pngSrc);

    const orphan = path.join(mediaSvc.getMediaDir(), 'orphan-1234.png');
    fs.writeFileSync(orphan, VALID_PNG);

    const dotfile = path.join(mediaSvc.getMediaDir(), '.hidden.png');
    fs.writeFileSync(dotfile, VALID_PNG);

    const nonMedia = path.join(mediaSvc.getMediaDir(), 'notes.txt');
    fs.writeFileSync(nonMedia, 'keep me');

    const subDir = path.join(mediaSvc.getMediaDir(), 'nested');
    fs.mkdirSync(subDir);
    const nestedFile = path.join(subDir, 'nested.png');
    fs.writeFileSync(nestedFile, VALID_PNG);

    const report = mediaSvc.cleanUpUnlinkedMedia();
    expect(report.removedCount).toBe(1);
    expect(report.removedFiles).toEqual(['orphan-1234.png']);
    expect(fs.existsSync(path.join(mediaSvc.getMediaDir(), kept.filename!))).toBe(true);
    expect(fs.existsSync(orphan)).toBe(false);
    expect(fs.existsSync(dotfile)).toBe(true);
    expect(fs.existsSync(nonMedia)).toBe(true);
    expect(fs.existsSync(nestedFile)).toBe(true);
  });

  it('preserves templates.json, media-library.json, ipadPinHash, and bibles/*.json across backup & restore', async () => {
    const libDir = makeTempDir();
    const srcDir = makeTempDir();
    const svc = new LibraryService({ libraryPath: libDir });
    await svc.initialize();

    const pinHash = hashPin('246810');
    svc.saveSettings({ ...svc.getSettings(), ipadPinHash: pinHash });

    const customTpl = {
      ...duplicateTemplate(BUILT_IN_TEMPLATES[0], 'Backup Template'),
      id: 'backup-template',
    };
    await svc.saveTemplate(customTpl);

    const pngSrc = path.join(srcDir, 'bg.png');
    fs.writeFileSync(pngSrc, VALID_PNG);
    const importedMedia = svc.getMediaService().importMediaFile(pngSrc, 'Sanctuary Sky');
    const pl = svc.getMediaService().createPlaylist('Sunday Backgrounds');
    svc.getMediaService().addItemToPlaylist(pl.id, importedMedia.id);

    const backup = await svc.createBackup('phase4');
    // Mutate/delete metadata before restoring
    await svc.deleteTemplate('backup-template');
    svc.getMediaService().deletePlaylist(pl.id);
    expect(svc.listTemplates().some((t) => t.id === 'backup-template')).toBe(false);

    const report = await svc.restoreBackup(backup.filename);
    expect(report.templatesImported).toBe(1);
    expect(report.mediaCatalogRestored).toBe(true);
    expect(report.biblesImported).toBeGreaterThanOrEqual(1);
    expect(svc.listTemplates().some((t) => t.id === 'backup-template')).toBe(true);
    expect(svc.getMediaService().getLibrary().playlists.some((p) => p.name === 'Sunday Backgrounds')).toBe(true);
    expect(svc.getSettings().ipadPinHash).toBe(pinHash);
  });
});
