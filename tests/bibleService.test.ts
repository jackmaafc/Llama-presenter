import fs from 'fs';
import JSZip from 'jszip';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { validateBibleImportInput, validatePlaylistInput } from '../electron/services/ipcValidation';
import { LibraryService } from '../electron/services/libraryService';
import { hashPin } from '../electron/services/pinAuth';
import { isAllowedLibraryZipPath } from '../src/shared/zipHelper';

describe('Bible LibraryService integration, licence enforcement, backups & ZIP', () => {
  let tempDir: string;
  let service: LibraryService;

  beforeEach(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'churchdesk-bible-test-'));
    service = new LibraryService({ libraryPath: tempDir });
    await service.initialize({ createStartupBackup: true });
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('seeds starter Bible samples on first run only and never re-seeds over user deletions', async () => {
    const bibles = service.listBibles();
    expect(bibles.length).toBe(4);
    expect(bibles.find((b) => b.id === 'kjv-sample')?.isSample).toBe(true);
    expect(bibles.find((b) => b.id === 'ta-sample')?.language).toBe('ta');
    expect(bibles.find((b) => b.id === 'ml-sample')?.language).toBe('ml');
    expect(bibles.find((b) => b.id === 'hi-sample')?.language).toBe('hi');

    await service.deleteBible('ta-sample');
    await service.deleteBible('ml-sample');
    await service.deleteBible('hi-sample');
    expect(service.listBibles()).toHaveLength(1);

    const reinit = new LibraryService({ libraryPath: tempDir });
    await reinit.initialize({ createStartupBackup: false });
    expect(reinit.listBibles()).toHaveLength(1);
  });

  it('strictly rejects imports without licenceConfirmed === true or non-empty licenceType/licenceNote', async () => {
    const sampleXmlPath = path.join(tempDir, 'sample-web.xml');
    fs.writeFileSync(
      sampleXmlPath,
      `<bible name="Test Bible" abbreviation="TB" language="en"><b n="John"><c n="3"><v n="16">For God so loved the world.</v></c></b></bible>`,
      'utf8',
    );

    // Missing confirmation
    await expect(
      service.importBible({
        filePath: sampleXmlPath,
        name: 'Test Bible',
        abbreviation: 'TB',
        language: 'en',
        licenceType: 'public-domain',
        licenceNote: 'Public domain',
        licenceConfirmed: false,
      }),
    ).rejects.toThrow(/confirm/i);

    // Empty licence note
    await expect(
      service.importBible({
        filePath: sampleXmlPath,
        name: 'Test Bible',
        abbreviation: 'TB',
        language: 'en',
        licenceType: 'open-licence',
        licenceNote: '   ',
        licenceConfirmed: true,
      }),
    ).rejects.toThrow(/licence|copyright/i);

    // Invalid licence type via validator
    expect(() =>
      validateBibleImportInput({
        filePath: sampleXmlPath,
        name: 'Test Bible',
        abbreviation: 'TB',
        language: 'en',
        licenceType: 'pirated',
        licenceNote: 'Nope',
        licenceConfirmed: true,
      }),
    ).toThrow(/licence type/i);

    // Valid confirmed import succeeds
    const imported = await service.importBible({
      filePath: sampleXmlPath,
      name: 'Test Bible',
      abbreviation: 'TB',
      language: 'en',
      licenceType: 'public-domain',
      licenceNote: 'Public domain verified',
      licenceConfirmed: true,
    });
    expect(imported.abbreviation).toBe('TB');
    expect(imported.verseCount).toBe(1);
    expect(imported.isSample).toBe(false);
    expect(service.getBible(imported.id).books[0].chapters['3']['16']).toBe(
      'For God so loved the world.',
    );

    // Reject path traversal IDs
    expect(() => service.getBible('../settings')).toThrow();
    await expect(service.deleteBible('../settings')).rejects.toThrow();
  });

  it('supports synchronized multilingual lookupPassage and keyword search', () => {
    const result = service.lookupPassage('John 3:16', [
      'kjv-sample',
      'ta-sample',
      'ml-sample',
      'hi-sample',
    ]);
    expect(result).not.toBeNull();
    expect(result!.passage.cards).toHaveLength(1);
    const card = result!.passage.cards[0];
    expect(card.textByLang.en).toContain('For God so loved the world');
    expect(card.textByLang.ta).toContain('தேவன்');
    expect(card.textByLang.ml).toContain('ദൈവം');
    expect(card.textByLang.hi).toContain('परमेश्वर');

    const hits = service.searchBible('everlasting life');
    expect(hits.some((h) => h.reference === 'John 3:16')).toBe(true);
  });

  it('includes bibles/*.json in ZIP export/import and backups while preserving ipadPinHash', async () => {
    expect(isAllowedLibraryZipPath('bibles/kjv-sample.json')).toBe(true);
    expect(isAllowedLibraryZipPath('bibles/.hidden.json')).toBe(false);
    expect(isAllowedLibraryZipPath('bibles/CON.json')).toBe(false);
    expect(isAllowedLibraryZipPath('bibles/sub/kjv.json')).toBe(false);

    const pinHash = hashPin('987654');
    service.saveSettings({ ...service.getSettings(), ipadPinHash: pinHash });

    const zipBytes = await service.buildExportZipBuffer({ stripPinHash: true });
    const loaded = await JSZip.loadAsync(zipBytes);
    expect(Object.keys(loaded.files).some((n) => n === 'bibles/kjv-sample.json')).toBe(true);
    const exportedSettings = JSON.parse(await loaded.file('settings.json')!.async('string'));
    expect(exportedSettings.ipadPinHash).toBeUndefined();

    // Delete a Bible, re-import ZIP -> restored AND ipadPinHash preserved!
    await service.deleteBible('kjv-sample');
    expect(service.listBibles().some((b) => b.id === 'kjv-sample')).toBe(false);

    const report = await service.importLibraryFromZipBytes(zipBytes, 'pre-import');
    expect(report.biblesImported).toBe(4);
    expect(service.listBibles().some((b) => b.id === 'kjv-sample')).toBe(true);
    expect(service.getSettings().ipadPinHash).toBe(pinHash);

    // Invalid Bible JSON inside ZIP is skipped cleanly
    const badZip = new JSZip();
    badZip.file('bibles/broken.json', '{"notABible": true}');
    badZip.file(
      'bibles/unconfirmed.json',
      JSON.stringify({
        id: 'unconfirmed',
        name: 'Unconfirmed Bible',
        abbreviation: 'UNC',
        language: 'en',
        licenceType: 'public-domain',
        licenceNote: 'Not confirmed',
        licenceConfirmed: false,
        sourceFormat: 'json',
        books: [{ code: 'JHN', name: 'John', chapters: { '3': { '16': 'Test' } } }],
      }),
    );
    const badBytes = await badZip.generateAsync({ type: 'uint8array' });
    const badReport = await service.importLibraryFromZipBytes(badBytes, 'pre-import');
    expect(badReport.biblesImported).toBe(0);
    expect(badReport.warnings.some((w) => w.includes('broken.json'))).toBe(true);
    expect(badReport.warnings.some((w) => w.includes('unconfirmed.json'))).toBe(true);
    expect(service.listBibles().some((b) => b.id === 'unconfirmed')).toBe(false);
  });

  it('keeps Phase 1 playlists backwards-compatible and validates new scripture playlist items', () => {
    const phase1Playlist = validatePlaylistInput({
      id: 'legacy-sunday',
      name: 'Legacy Sunday',
      items: [{ id: 'item-1', songId: 'amazing-grace', title: 'Amazing Grace' }],
    });
    expect(phase1Playlist.items[0].kind).toBeUndefined();

    const mixedPlaylist = validatePlaylistInput({
      id: 'mixed-sunday',
      name: 'Mixed Sunday',
      items: [
        { id: 'item-1', songId: 'amazing-grace', title: 'Amazing Grace' },
        {
          id: 'item-2',
          songId: 'scripture-john-3-16',
          title: 'John 3:16 (KJV)',
          kind: 'scripture',
          scriptureRef: 'John 3:16',
          translationId: 'kjv-sample',
        },
      ],
    });
    expect(mixedPlaylist.items[1]).toMatchObject({
      kind: 'scripture',
      scriptureRef: 'John 3:16',
      translationId: 'kjv-sample',
    });
  });
});
