import fs from 'fs';
import JSZip from 'jszip';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LibraryService } from '../electron/services/libraryService';
import { hashPin } from '../electron/services/pinAuth';
import type { Playlist, Song } from '../src/shared/types';

describe('LibraryService integration (atomic files, index rebuild, backups, ZIP import/export)', () => {
  let tempDir: string;
  let service: LibraryService;

  beforeEach(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'churchdesk-test-'));
    service = new LibraryService({ libraryPath: tempDir });
    await service.initialize({ createStartupBackup: true });
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('seeds 4 starter hymns on first run only and never re-seeds over user songs', async () => {
    expect(service.getSongSummaries()).toHaveLength(4);
    expect(fs.existsSync(service.getSearchIndexPath())).toBe(true);
    expect(service.listBackups()).toHaveLength(1);

    // Verify multilingual Amazing Grace exists on disk as readable UTF-8 .cho
    const amazing = service.getSong('amazing-grace');
    expect(amazing.sections[0].lyricsByLang.ta).toContain('அதிசய கிருபை');
    expect(amazing.sections[0].lyricsByLang.ml).toContain('അത്ഭുത കൃപ');
    expect(amazing.sections[0].lyricsByLang.hi).toContain('अद्भुत अनुग्रह');

    // Delete 3 songs, leaving 1 -> re-initializing must NOT re-seed
    await service.deleteSong('doxology');
    await service.deleteSong('holy-holy-holy');
    await service.deleteSong('be-thou-my-vision');
    const secondInit = new LibraryService({ libraryPath: tempDir });
    await secondInit.initialize({ createStartupBackup: false });
    expect(secondInit.getSongSummaries()).toHaveLength(1);
  });

  it('wipes cache/search-index.json and rebuilds cleanly from .cho files', async () => {
    fs.unlinkSync(service.getSearchIndexPath());
    expect(fs.existsSync(service.getSearchIndexPath())).toBe(false);

    const rebuilt = service.rebuildSearchIndex();
    expect(rebuilt.songCount).toBe(4);
    expect(fs.existsSync(service.getSearchIndexPath())).toBe(true);
    expect(service.searchSongs('அதிசய')[0]?.songId).toBe('amazing-grace');
  });

  it('saves, updates, and deletes custom songs and playlists atomically', async () => {
    const newSong: Song = {
      id: 'new-hymn',
      filename: 'new-hymn.cho',
      title: 'New Morning Hymn',
      altTitles: ['காலையின் கீதம்'],
      artist: 'Local Choir',
      copyright: 'Public Domain',
      key: 'F',
      tempo: '80',
      sectionOrder: ['v1'],
      notes: 'Capo 3',
      primaryLang: 'en',
      sections: [
        {
          id: 'v1',
          type: 'verse',
          label: 'Verse 1',
          defaultLang: 'en',
          lyricsByLang: {
            en: '[F]Morning mercies [Bb]are brand [F]new',
            ta: 'காலை கிருபை புதிதானதே',
          },
        },
      ],
      updatedAt: new Date().toISOString(),
    };

    const saved = await service.saveSong(newSong, { isNew: true });
    expect(saved.id).toBe('new-hymn');
    expect(service.searchSongs('காலை')[0]?.songId).toBe('new-hymn');

    // No stray .tmp files left behind
    const songDirFiles = fs.readdirSync(service.getSongsDir());
    expect(songDirFiles.some((f) => f.endsWith('.tmp'))).toBe(false);

    const playlist: Playlist = {
      id: 'sunday-am',
      name: 'Sunday AM',
      items: [{ id: 'item-1', songId: saved.id, title: saved.title }],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await service.savePlaylist(playlist);
    expect(service.listPlaylists()).toHaveLength(1);

    await service.deletePlaylist('sunday-am');
    expect(service.listPlaylists()).toHaveLength(0);
  });

  it('rotates rolling backups keeping only maxBackups snapshots', async () => {
    const s = service.getSettings();
    service.saveSettings({ ...s, maxBackups: 4 });

    for (let i = 0; i < 6; i += 1) {
      await service.createBackup(`snap${i}`);
      // Ensure distinct timestamp suffix in fast CI runs
      await new Promise((r) => setTimeout(r, 15));
    }

    const backups = service.listBackups();
    expect(backups.length).toBeLessThanOrEqual(4);
  });

  it('exports portable ZIP excluding cache/ and imports safely with pre-import safety backup', async () => {
    const zipBytes = await service.buildExportZipBuffer();
    const loaded = await JSZip.loadAsync(zipBytes);
    const names = Object.keys(loaded.files);
    expect(names.some((n) => n.startsWith('songs/'))).toBe(true);
    expect(names.some((n) => n.startsWith('cache/'))).toBe(false);
    expect(names.some((n) => n.startsWith('backups/'))).toBe(false);

    // Delete a song, then import the exported ZIP -> should restore + create safety backup
    await service.deleteSong('doxology');
    expect(service.getSongSummaries()).toHaveLength(3);
    const beforeBackupCount = service.listBackups().length;

    const report = await service.importLibraryFromZipBytes(zipBytes);
    expect(report.songsImported).toBe(4);
    expect(report.safetyBackupFile).toBeTruthy();
    expect(service.listBackups().length).toBeGreaterThanOrEqual(beforeBackupCount + 1);
    expect(service.getSongSummaries()).toHaveLength(4);
  });

  it('restores a previous backup safely and keeps a pre-restore safety backup', async () => {
    const initialBackup = service.listBackups()[0];
    await service.deleteSong('holy-holy-holy');
    expect(service.getSongSummaries()).toHaveLength(3);

    const report = await service.restoreBackup(initialBackup.filename);
    expect(report.songsImported).toBe(4);
    expect(report.safetyBackupFile).toContain('pre-restore');
    expect(service.getSongSummaries()).toHaveLength(4);
  });

  it('sanitizes poisoned settings.json and skips invalid playlists during ZIP import', async () => {
    const badZip = new JSZip();
    badZip.file('songs/valid.cho', '{title: Valid Imported}');
    badZip.file('playlists/bad.json', '{"notAPlaylist": true}');
    badZip.file(
      'settings.json',
      JSON.stringify({
        maxBackups: -999,
        outputs: [{ id: 'aud', name: 'Bad', category: 'AUDIENCE', backgroundColor: 'javascript:alert(1)' }],
        groups: 'broken',
      }),
    );
    const bytes = await badZip.generateAsync({ type: 'uint8array' });
    const report = await service.importLibraryFromZipBytes(bytes);

    expect(report.songsImported).toBe(1);
    expect(report.playlistsImported).toBe(0);
    expect(report.warnings.some((w) => w.includes('bad.json'))).toBe(true);

    const settings = service.getSettings();
    expect(settings.maxBackups).toBeGreaterThanOrEqual(3);
    expect(settings.outputs[0].backgroundColor).toBe('#0D0D10');
    expect(Array.isArray(settings.groups) && settings.groups.length).toBeGreaterThan(0);
  });

  it('creates unique backup filenames even when called back-to-back rapidly', async () => {
    const s = service.getSettings();
    service.saveSettings({ ...s, maxBackups: 10 });
    const first = await service.createBackup('rapid');
    const second = await service.createBackup('rapid');
    expect(second.filename).not.toBe(first.filename);
  });

  it('preserves ipadPinHash across backup restore and external ZIP import, and strips it from portable exports', async () => {
    const pinHash = hashPin('654321');
    service.saveSettings({ ...service.getSettings(), ipadPinHash: pinHash });

    const localBackup = await service.createBackup('withpin');
    await service.restoreBackup(localBackup.filename);
    expect(service.getSettings().ipadPinHash).toBe(pinHash);

    // Portable export strips ipadPinHash
    const exportedZipPath = path.join(tempDir, 'portable.zip');
    await service.exportLibraryToZip(exportedZipPath);
    const exportedLoaded = await JSZip.loadAsync(fs.readFileSync(exportedZipPath));
    const exportedSettings = JSON.parse(await exportedLoaded.file('settings.json')!.async('string'));
    expect(exportedSettings.ipadPinHash).toBeUndefined();

    // Importing an external ZIP (with no PIN or poisoned PIN) must preserve active local PIN hash
    const externalZip = new JSZip();
    externalZip.file('songs/ext.cho', '{title: External Song}');
    externalZip.file('settings.json', JSON.stringify({ ipadPinHash: null, maxBackups: 8 }));
    const externalBytes = await externalZip.generateAsync({ type: 'uint8array' });
    await service.importLibraryFromZipBytes(externalBytes, 'pre-import');
    expect(service.getSettings().ipadPinHash).toBe(pinHash);

    // Restoring a backup from before PIN was set must also preserve the active local PIN hash
    const prePinZip = new JSZip();
    prePinZip.file('songs/old.cho', '{title: Old Song}');
    prePinZip.file('settings.json', JSON.stringify({ maxBackups: 7 }));
    const prePinBytes = await prePinZip.generateAsync({ type: 'uint8array' });
    const prePinFile = path.join(service.getBackupsDir(), 'backup-pre-pin.zip');
    fs.writeFileSync(prePinFile, prePinBytes);
    await service.restoreBackup('backup-pre-pin.zip');
    expect(service.getSettings().ipadPinHash).toBe(pinHash);
  });
});
