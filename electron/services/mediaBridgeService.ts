import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { MediaItem } from '../../src/shared/media';
import type { PresentationDeck, PresentationSlide } from '../../src/shared/presentations';
import type { MediaService } from './mediaService';
import { detectExternalTools } from './runtimeDetector';
import { resolveInsideRoot } from './security';

export interface ExecFileRunnerResult {
  stdout: string;
  stderr: string;
}

export type ExecFileRunner = (
  cmd: string,
  args: string[],
  options: { timeoutMs: number },
) => Promise<ExecFileRunnerResult>;

const defaultExecFileRunner: ExecFileRunner = (cmd, args, options) =>
  new Promise((resolve, reject) => {
    execFile(
      cmd,
      args,
      { timeout: options.timeoutMs, windowsHide: true, maxBuffer: 8 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) {
          reject(new Error(`${err.message}${stderr ? ` (${String(stderr).slice(0, 240)})` : ''}`));
          return;
        }
        resolve({ stdout: String(stdout || ''), stderr: String(stderr || '') });
      },
    );
  });

export interface TranscodeMp4Result {
  mediaItem: MediaItem;
  ffmpegPath: string;
  sizeBytes: number;
}

/**
 * Safely transcodes an existing library media video (e.g. a rendered .webm loop)
 * into H.264 `.mp4` using an already-installed local FFmpeg binary.
 * Uses `execFile` with explicit argv array (no shell interpolation, zero injection risk).
 */
export async function transcodeMediaItemToMp4(options: {
  mediaService: MediaService;
  itemId: string;
  ffmpegPathOverride?: string | null;
  runner?: ExecFileRunner;
}): Promise<TranscodeMp4Result> {
  const tools = detectExternalTools();
  const ffmpegPath = options.ffmpegPathOverride ?? tools.ffmpegPath;
  if (!ffmpegPath) {
    throw new Error(
      'FFmpeg is not installed on this computer. Install FFmpeg to export H.264 .mp4 files (built-in .webm export still works offline).',
    );
  }

  const lib = options.mediaService.getLibrary();
  const item = lib.items.find((i) => i.id === options.itemId);
  if (!item || item.kind !== 'video' || !item.filename) {
    throw new Error('Only imported video files can be converted to MP4.');
  }

  const mediaDir = options.mediaService.getMediaDir();
  const inputPath = resolveInsideRoot(mediaDir, item.filename);
  if (!fs.existsSync(inputPath)) {
    throw new Error('Source video file is missing from the media folder.');
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'churchdesk-mp4-'));
  const outputPath = path.join(tmpDir, 'output.mp4');
  const runner = options.runner ?? defaultExecFileRunner;

  try {
    await runner(
      ffmpegPath,
      [
        '-y',
        '-i',
        inputPath,
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-preset',
        'medium',
        '-crf',
        '20',
        '-movflags',
        '+faststart',
        '-an',
        outputPath,
      ],
      { timeoutMs: 120_000 },
    );

    if (!fs.existsSync(outputPath)) {
      throw new Error('FFmpeg completed without producing an output MP4 file.');
    }

    const bytes = new Uint8Array(fs.readFileSync(outputPath));
    const safeStem = item.name.replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 60) || 'clip';
    const imported = options.mediaService.importBuffer(`${safeStem}.mp4`, bytes);
    return {
      mediaItem: imported,
      ffmpegPath,
      sizeBytes: bytes.byteLength,
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

export interface RasterizeDeckResult {
  deck: PresentationDeck;
  slidesRasterized: number;
  warnings: string[];
}

function findPdftoppmPath(pathExists: (p: string) => boolean = (p) => fs.existsSync(p)): string | null {
  const isWin = process.platform === 'win32';
  const names = isWin ? ['pdftoppm.exe'] : ['pdftoppm'];
  const sep = isWin ? ';' : ':';
  const join = isWin ? path.win32.join : path.posix.join;
  const envPath = process.env.PATH ?? process.env.Path ?? '';
  for (const dir of envPath.split(sep)) {
    const clean = dir.trim();
    if (!clean) continue;
    for (const n of names) {
      const candidate = join(clean, n);
      try {
        if (pathExists(candidate)) return candidate;
      } catch {
        // Ignore
      }
    }
  }
  const common = isWin
    ? ['C:\\Program Files\\poppler\\Library\\bin\\pdftoppm.exe']
    : ['/opt/homebrew/bin/pdftoppm', '/usr/local/bin/pdftoppm', '/usr/bin/pdftoppm'];
  for (const c of common) {
    try {
      if (pathExists(c)) return c;
    } catch {
      // Ignore
    }
  }
  return null;
}

/**
 * High-fidelity slide rasterization bridge using optional locally installed LibreOffice
 * (plus `pdftoppm` when rendering multi-page PDFs to individual PNG slide backgrounds).
 * Uses `execFile` exclusively — no shell invocation or arbitrary downloads.
 */
export async function rasterizePresentationSlides(options: {
  sourceFilePath: string;
  deck: PresentationDeck;
  mediaService: MediaService;
  libreOfficePathOverride?: string | null;
  pdftoppmPathOverride?: string | null;
  runner?: ExecFileRunner;
}): Promise<RasterizeDeckResult> {
  const ext = path.extname(options.sourceFilePath).toLowerCase();
  if (ext !== '.pptx' && ext !== '.odp' && ext !== '.pdf') {
    throw new Error(`Unsupported format "${ext}" for high-fidelity rendering.`);
  }

  const tools = detectExternalTools();
  const librePath = options.libreOfficePathOverride ?? tools.libreOfficePath;
  if (!librePath && ext !== '.pdf') {
    throw new Error(
      'LibreOffice is not installed. High-fidelity slide image rendering needs LibreOffice; text & notes extraction already works without it.',
    );
  }

  const pdftoppmPath = options.pdftoppmPathOverride ?? findPdftoppmPath();
  const runner = options.runner ?? defaultExecFileRunner;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'churchdesk-slides-'));
  const warnings: string[] = [];

  try {
    let pdfPath = options.sourceFilePath;

    if (ext === '.pptx' || ext === '.odp') {
      await runner(
        librePath!,
        ['--headless', '--norestore', '--convert-to', 'pdf', '--outdir', tmpDir, options.sourceFilePath],
        { timeoutMs: 120_000 },
      );
      const baseStem = path.basename(options.sourceFilePath, ext);
      const candidatePdf = path.join(tmpDir, `${baseStem}.pdf`);
      if (!fs.existsSync(candidatePdf)) {
        const pdfFiles = fs.readdirSync(tmpDir).filter((f) => f.toLowerCase().endsWith('.pdf'));
        if (pdfFiles.length === 0) {
          throw new Error('LibreOffice did not generate a PDF during conversion.');
        }
        pdfPath = path.join(tmpDir, pdfFiles[0]);
      } else {
        pdfPath = candidatePdf;
      }
    }

    if (!pdftoppmPath) {
      warnings.push(
        ext === '.pdf'
          ? 'pdftoppm (Poppler) was not found, so PDF pages could not be converted to PNG images automatically.'
          : 'LibreOffice converted the deck to PDF, but pdftoppm (Poppler) is not installed to split pages into PNG images.',
      );
      return { deck: options.deck, slidesRasterized: 0, warnings };
    }

    const prefix = path.join(tmpDir, 'slide');
    await runner(pdftoppmPath, ['-png', '-r', '150', pdfPath, prefix], { timeoutMs: 120_000 });

    const pngNames = fs
      .readdirSync(tmpDir)
      .filter((f) => /^slide-\d+\.png$/i.test(f))
      .sort((a, b) => {
        const na = parseInt(a.match(/(\d+)\.png$/i)?.[1] || '0', 10);
        const nb = parseInt(b.match(/(\d+)\.png$/i)?.[1] || '0', 10);
        return na - nb;
      });

    if (pngNames.length === 0) {
      warnings.push('No slide PNG images were produced.');
      return { deck: options.deck, slidesRasterized: 0, warnings };
    }

    const nextSlides: PresentationSlide[] = [];
    const total = Math.max(options.deck.slides.length, pngNames.length);
    for (let i = 0; i < total; i += 1) {
      const existing = options.deck.slides[i];
      const pngName = pngNames[i];
      let mediaUrl = existing?.backgroundMediaUrl ?? null;
      if (pngName) {
        const pngBytes = new Uint8Array(fs.readFileSync(path.join(tmpDir, pngName)));
        const mediaItem = options.mediaService.importBuffer(
          `${options.deck.id}-slide-${i + 1}.png`,
          pngBytes,
        );
        if (mediaItem.filename) {
          mediaUrl = `cdmedia://local/${encodeURIComponent(mediaItem.filename)}`;
        }
      }
      nextSlides.push({
        id: existing?.id || `s-${i + 1}`,
        title: existing?.title || `Slide ${i + 1}`,
        body: existing?.body || '',
        notes: existing?.notes || '',
        backgroundColor: existing?.backgroundColor || '#0D0D10',
        textColor: existing?.textColor || '#FDF7E8',
        backgroundMediaUrl: mediaUrl,
        ...(existing?.showOnStream !== undefined ? { showOnStream: existing.showOnStream } : {}),
        ...(existing?.pdfPageNumber !== undefined ? { pdfPageNumber: existing.pdfPageNumber } : {}),
      });
    }

    return {
      deck: { ...options.deck, slides: nextSlides, updatedAt: new Date().toISOString() },
      slidesRasterized: pngNames.length,
      warnings,
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}
