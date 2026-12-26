import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { LibraryService } from '../electron/services/libraryService';
import { hashPin } from '../electron/services/pinAuth';
import {
  BUILT_IN_PRESENTATION_TEMPLATES,
  createPresentationFromTemplate,
  getNextPresentationSlideIndex,
  shouldShowPresentationSlideOnStream,
} from '../src/shared/presentations';
import {
  createDefaultShortcutMap,
  findShortcutConflicts,
  matchesShortcut,
  validateKeyboardShortcuts,
} from '../src/shared/shortcuts';
import { VIDEO_LOOKS, getVideoBitrate } from '../src/shared/videoStudio';

describe('Phase 7 Shortcuts, Video Studio, Presentations & Secret Stripping', () => {
  it('matches custom keyboard shortcuts and detects conflicts', () => {
    const map = createDefaultShortcutMap();
    expect(
      matchesShortcut({ key: 'k', ctrlKey: true, metaKey: false, altKey: false, shiftKey: false }, map.focusSearch),
    ).toBe(true);
    expect(
      matchesShortcut({ key: 'ArrowRight', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false }, map.nextSlide),
    ).toBe(true);
    expect(findShortcutConflicts(map)).toHaveLength(0);

    const conflicted = validateKeyboardShortcuts({ nextSlide: 'F1', blankAudience: 'F1' });
    expect(findShortcutConflicts(conflicted)).toHaveLength(1);
  });

  it('provides 12 original procedural video looks and scales bitrates cleanly', () => {
    expect(VIDEO_LOOKS).toHaveLength(12);
    const ids = new Set(VIDEO_LOOKS.map((l) => l.id));
    expect(ids.size).toBe(12);
    expect(getVideoBitrate('high', 1920, 1080)).toBeGreaterThan(getVideoBitrate('draft', 1920, 1080));
  });

  it('handles presentation looping and per-slide stream visibility overrides', () => {
    const deck = createPresentationFromTemplate(BUILT_IN_PRESENTATION_TEMPLATES[0]);
    expect(getNextPresentationSlideIndex(2, 3, false)).toBeNull();
    expect(getNextPresentationSlideIndex(2, 3, true)).toBe(0);

    deck.showOnStream = true;
    deck.slides[0].showOnStream = false;
    expect(shouldShowPresentationSlideOnStream(deck, deck.slides[0])).toBe(false);
    expect(shouldShowPresentationSlideOnStream(deck, deck.slides[1])).toBe(true);
  });

  it('persists presentations.json and strips ipadPinHash, remotePinHash, streamToken, and mcp.token on external ZIP export', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'churchdesk-p7-'));
    try {
      const lib = new LibraryService({ libraryPath: tmpDir });
      await lib.initialize({ createStartupBackup: false });

      const cur = lib.getSettings();
      lib.saveSettings({
        ...cur,
        ipadPinHash: hashPin('1111'),
        remotePinHash: hashPin('2222'),
        mcp: { enabled: true, port: 41703, token: 'super-secret-mcp-token-abcdef1234' },
      });

      const customDeck = createPresentationFromTemplate(BUILT_IN_PRESENTATION_TEMPLATES[1], 'Easter Sermon');
      lib.savePresentation(customDeck);
      expect(lib.listPresentations().some((d) => d.title === 'Easter Sermon')).toBe(true);

      const exportBuf = await lib.buildExportZipBuffer({ stripPinHash: true });
      const JSZip = (await import('jszip')).default;
      const zip = await JSZip.loadAsync(exportBuf);
      expect(zip.files['presentations.json']).toBeDefined();
      const exportedSettings = JSON.parse(await zip.files['settings.json'].async('string')) as Record<string, unknown>;
      expect(exportedSettings.ipadPinHash).toBeUndefined();
      expect(exportedSettings.remotePinHash).toBeUndefined();
      expect((exportedSettings.streamServer as Record<string, unknown>).streamToken).toBeUndefined();
      expect((exportedSettings.mcp as Record<string, unknown>).token).toBeUndefined();
      expect((exportedSettings.mcp as Record<string, unknown>).enabled).toBe(false);

      // Internal backup restore preserves all secrets + presentations
      const backup = await lib.createBackup('test');
      const report = await lib.restoreBackup(backup.filename);
      expect(report.presentationsImported).toBeGreaterThanOrEqual(1);
      const after = lib.getSettings();
      expect(after.remotePinHash).toBeTruthy();
      expect(after.mcp?.token).toBe('super-secret-mcp-token-abcdef1234');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
