import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { LibraryService } from '../electron/services/libraryService';
import {
  rasterizePresentationSlides,
  transcodeMediaItemToMp4,
} from '../electron/services/mediaBridgeService';
import { MediaService } from '../electron/services/mediaService';
import {
  BUILT_IN_PRESENTATION_TEMPLATES,
  createPresentationFromTemplate,
} from '../src/shared/presentations';

// Minimal valid 1x1 PNG bytes
const TINY_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c63f8cfc0f01f00050001ff89993d1d0000000049454e44ae426082',
  'hex',
);

// Minimal valid MP4 header bytes (`ftypisom`)
const TINY_MP4 = Buffer.concat([
  Buffer.from([0x00, 0x00, 0x00, 0x18]),
  Buffer.from('ftypisom', 'ascii'),
  Buffer.alloc(32),
]);

// Minimal valid WebM EBML header bytes
const TINY_WEBM = Buffer.concat([
  Buffer.from([0x1a, 0x45, 0xdf, 0xa3]),
  Buffer.alloc(32),
]);

describe('Phase 8 Media Bridges, Onboarding Setting & Packaging Assets', () => {
  it('fails honestly when FFmpeg is absent and transcodes safely when FFmpeg runs', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'churchdesk-p8-mp4-'));
    try {
      const media = new MediaService(tmpDir);
      const src = media.importBuffer('sample-loop.webm', new Uint8Array(TINY_WEBM));

      await expect(
        transcodeMediaItemToMp4({
          mediaService: media,
          itemId: src.id,
          ffmpegPathOverride: '',
        }),
      ).rejects.toThrow(/FFmpeg is not installed/i);

      const calls: Array<{ cmd: string; args: string[] }> = [];
      const result = await transcodeMediaItemToMp4({
        mediaService: media,
        itemId: src.id,
        ffmpegPathOverride: 'C:\\ffmpeg\\bin\\ffmpeg.exe',
        runner: async (cmd, args) => {
          calls.push({ cmd, args });
          const outPath = args[args.length - 1];
          fs.writeFileSync(outPath, TINY_MP4);
          return { stdout: '', stderr: '' };
        },
      });

      expect(calls).toHaveLength(1);
      expect(calls[0].args).toContain('libx264');
      expect(calls[0].args).toContain('+faststart');
      expect(result.mediaItem.mimeType).toBe('video/mp4');
      expect(result.mediaItem.filename?.endsWith('.mp4')).toBe(true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('rasterizes .pptx slides via mocked LibreOffice + pdftoppm and attaches cdmedia:// URLs', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'churchdesk-p8-lo-'));
    const srcPptx = path.join(tmpDir, 'sermon.pptx');
    fs.writeFileSync(srcPptx, Buffer.from('placeholder'));

    try {
      const media = new MediaService(tmpDir);
      const deck = createPresentationFromTemplate(BUILT_IN_PRESENTATION_TEMPLATES[0], 'Sermon');

      await expect(
        rasterizePresentationSlides({
          sourceFilePath: srcPptx,
          deck,
          mediaService: media,
          libreOfficePathOverride: '',
        }),
      ).rejects.toThrow(/LibreOffice is not installed/i);

      const rast = await rasterizePresentationSlides({
        sourceFilePath: srcPptx,
        deck,
        mediaService: media,
        libreOfficePathOverride: '/usr/bin/soffice',
        pdftoppmPathOverride: '/usr/bin/pdftoppm',
        runner: async (cmd, args) => {
          if (cmd.includes('soffice')) {
            const outDir = args[args.indexOf('--outdir') + 1];
            fs.writeFileSync(path.join(outDir, 'sermon.pdf'), Buffer.from('%PDF-1.4'));
          } else if (cmd.includes('pdftoppm')) {
            const prefix = args[args.length - 1];
            fs.writeFileSync(`${prefix}-1.png`, TINY_PNG);
            fs.writeFileSync(`${prefix}-2.png`, TINY_PNG);
          }
          return { stdout: '', stderr: '' };
        },
      });

      expect(rast.slidesRasterized).toBe(2);
      expect(rast.deck.slides[0].backgroundMediaUrl?.startsWith('cdmedia://local/')).toBe(true);
      expect(rast.deck.slides[1].backgroundMediaUrl?.startsWith('cdmedia://local/')).toBe(true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('persists onboardingCompleted setting cleanly', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'churchdesk-p8-onb-'));
    try {
      const lib = new LibraryService({ libraryPath: tmpDir });
      await lib.initialize({ createStartupBackup: false });
      expect(lib.getSettings().onboardingCompleted).toBe(false);

      lib.saveSettings({ ...lib.getSettings(), onboardingCompleted: true });
      const lib2 = new LibraryService({ libraryPath: tmpDir });
      await lib2.initialize({ createStartupBackup: false });
      expect(lib2.getSettings().onboardingCompleted).toBe(true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('generates valid PNG and ICO packaging icons and keeps electron-builder.yml', () => {
    const root = process.cwd();
    const pngPath = path.join(root, 'build', 'icon.png');
    const icoPath = path.join(root, 'build', 'icon.ico');
    const cfgPath = path.join(root, 'electron-builder.yml');
    expect(fs.existsSync(pngPath)).toBe(true);
    expect(fs.existsSync(icoPath)).toBe(true);
    expect(fs.existsSync(cfgPath)).toBe(true);

    const pngHeader = fs.readFileSync(pngPath).subarray(0, 8);
    expect([...pngHeader]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);

    const icoHeader = fs.readFileSync(icoPath).subarray(0, 4);
    expect([...icoHeader]).toEqual([0, 0, 1, 0]);
  });
});
