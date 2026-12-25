import fs from 'fs';
import path from 'path';
import {
  getSongLanguages,
  parseChordPro,
  serializeChordPro,
  slugifySongId,
} from '../../src/shared/chordpro';
import { createDefaultSettings } from '../../src/shared/defaults';
import { buildSearchIndex, searchIndex } from '../../src/shared/searchIndex';
import { SEED_SONGS } from '../../src/shared/seedSongs';
import type {
  AppSettings,
  BackupEntry,
  LibrarySnapshot,
  Playlist,
  SearchIndexData,
  SearchResult,
  Song,
  SongSummary,
  ZipImportReport,
} from '../../src/shared/types';
import {
  buildLibraryZipBuffer,
  parseAndValidateLibraryZip,
} from '../../src/shared/zipHelper';
import { writeFileAtomicSync } from './atomicFile';
import { validatePlaylistInput, validateSettingsPatch } from './ipcValidation';
import { assertSafeFilename, resolveInsideRoot } from './security';

const BACKUP_THROTTLE_MS = 5 * 60 * 1000; // 5 minutes between automatic edit backups
const MAX_COMPRESSED_ZIP_BYTES = 100 * 1024 * 1024; // 100 MB safety cap before reading ZIP into RAM

export interface LibraryServiceOptions {
  libraryPath: string;
  /** Optional callback invoked when the library directory is switched */
  onLibraryPathChanged?: (newPath: string) => void;
}

function safeTimestampForFilename(date = new Date()): string {
  return date
    .toISOString()
    .replace(/[:.]/g, '-')
    .replace('T', '_')
    .replace('Z', '');
}

export class LibraryService {
  private libraryPath: string;
  private settings!: AppSettings;
  private searchIndexData: SearchIndexData | null = null;
  private lastAutoBackupAt = 0;
  private onLibraryPathChanged?: (newPath: string) => void;

  constructor(options: LibraryServiceOptions) {
    this.libraryPath = path.resolve(options.libraryPath);
    this.onLibraryPathChanged = options.onLibraryPathChanged;
  }

  getLibraryPath(): string {
    return this.libraryPath;
  }

  getSongsDir(): string {
    return resolveInsideRoot(this.libraryPath, 'songs');
  }

  getPlaylistsDir(): string {
    return resolveInsideRoot(this.libraryPath, 'playlists');
  }

  getBackupsDir(): string {
    return resolveInsideRoot(this.libraryPath, 'backups');
  }

  getCacheDir(): string {
    return resolveInsideRoot(this.libraryPath, 'cache');
  }

  getSettingsPath(): string {
    return resolveInsideRoot(this.libraryPath, 'settings.json');
  }

  getSearchIndexPath(): string {
    return resolveInsideRoot(this.libraryPath, path.join('cache', 'search-index.json'));
  }

  /** Ensures folder structure exists, seeds starter hymns if songs/ is empty, loads settings & search index. */
  async initialize(options?: { createStartupBackup?: boolean }): Promise<LibrarySnapshot> {
    fs.mkdirSync(this.getSongsDir(), { recursive: true });
    fs.mkdirSync(this.getPlaylistsDir(), { recursive: true });
    fs.mkdirSync(this.getBackupsDir(), { recursive: true });
    fs.mkdirSync(this.getCacheDir(), { recursive: true });

    this.settings = this.loadOrCreateSettings();
    this.seedStarterSongsIfEmpty();
    this.loadOrRebuildSearchIndex();

    if (options?.createStartupBackup && this.settings.autoBackupEnabled) {
      await this.createBackup('startup');
      this.lastAutoBackupAt = Date.now();
    }

    return this.getSnapshot();
  }

  /** Switches the active library directory safely and initializes it. */
  async switchLibraryPath(newPath: string): Promise<LibrarySnapshot> {
    const resolved = path.resolve(newPath);
    if (!resolved || resolved === this.libraryPath) {
      return this.getSnapshot();
    }
    this.libraryPath = resolved;
    this.searchIndexData = null;
    this.lastAutoBackupAt = 0;
    const snap = await this.initialize({ createStartupBackup: true });
    this.onLibraryPathChanged?.(resolved);
    return snap;
  }

  private loadOrCreateSettings(): AppSettings {
    const settingsFile = this.getSettingsPath();
    const defaults = createDefaultSettings(this.libraryPath);

    if (!fs.existsSync(settingsFile)) {
      writeFileAtomicSync(settingsFile, JSON.stringify(defaults, null, 2));
      return defaults;
    }

    try {
      const raw = JSON.parse(fs.readFileSync(settingsFile, 'utf8')) as unknown;
      const validated = validateSettingsPatch(defaults, raw, { allowPinHash: true });
      return {
        ...validated,
        libraryPath: this.libraryPath,
      };
    } catch {
      // Back up unreadable settings file rather than silently destroying it
      const corruptPath = resolveInsideRoot(
        this.libraryPath,
        `settings.corrupt-${safeTimestampForFilename()}.json`,
      );
      try {
        fs.copyFileSync(settingsFile, corruptPath);
      } catch {
        // Ignore backup error
      }
      writeFileAtomicSync(settingsFile, JSON.stringify(defaults, null, 2));
      return defaults;
    }
  }

  getSettings(): AppSettings {
    return this.settings;
  }

  saveSettings(next: AppSettings): AppSettings {
    const sanitized: AppSettings = {
      ...next,
      libraryPath: this.libraryPath,
    };
    this.settings = sanitized;
    writeFileAtomicSync(this.getSettingsPath(), JSON.stringify(sanitized, null, 2));
    return this.settings;
  }

  /** Seeds 4 public-domain starter hymns ONLY if `songs/` has zero `.cho` files. */
  private seedStarterSongsIfEmpty(): boolean {
    const songsDir = this.getSongsDir();
    const existing = fs
      .readdirSync(songsDir)
      .filter((name) => name.toLowerCase().endsWith('.cho'));
    if (existing.length > 0) {
      return false;
    }

    for (const seed of SEED_SONGS) {
      const target = resolveInsideRoot(songsDir, assertSafeFilename(seed.filename, '.cho'));
      writeFileAtomicSync(target, seed.content);
    }
    return true;
  }

  /** Lists and parses all valid `.cho` files strictly inside `songs/`. */
  loadAllSongs(): Song[] {
    const songsDir = this.getSongsDir();
    if (!fs.existsSync(songsDir)) return [];

    const filenames = fs
      .readdirSync(songsDir)
      .filter((name) => name.toLowerCase().endsWith('.cho') && !name.startsWith('.'))
      .sort((a, b) => a.localeCompare(b));

    const songs: Song[] = [];
    for (const filename of filenames) {
      try {
        const filePath = resolveInsideRoot(songsDir, assertSafeFilename(filename, '.cho'));
        const stat = fs.statSync(filePath);
        if (!stat.isFile()) continue;
        const content = fs.readFileSync(filePath, 'utf8');
        songs.push(parseChordPro(content, filename, stat.mtime.toISOString()));
      } catch {
        // Skip unreadable individual file without breaking library load
      }
    }

    songs.sort((a, b) => a.title.localeCompare(b.title));
    return songs;
  }

  getSongSummaries(): SongSummary[] {
    return this.loadAllSongs().map((song) => ({
      id: song.id,
      filename: song.filename,
      title: song.title,
      altTitles: song.altTitles,
      artist: song.artist,
      key: song.key,
      languages: getSongLanguages(song),
      sectionCount: song.sections.length,
      updatedAt: song.updatedAt,
    }));
  }

  getSong(songId: string): Song {
    const safeFile = assertSafeFilename(`${songId}.cho`, '.cho');
    const filePath = resolveInsideRoot(this.getSongsDir(), safeFile);
    if (!fs.existsSync(filePath)) {
      throw new Error(`Song "${songId}" was not found in your library folder.`);
    }
    const stat = fs.statSync(filePath);
    const content = fs.readFileSync(filePath, 'utf8');
    return parseChordPro(content, safeFile, stat.mtime.toISOString());
  }

  async saveSong(songInput: Song, options?: { isNew?: boolean }): Promise<Song> {
    const songsDir = this.getSongsDir();
    let songId = songInput.id || slugifySongId(songInput.title);

    // Prevent silently overwriting another song when creating a brand new song with the same title
    if (options?.isNew) {
      let candidate = songId;
      let counter = 2;
      while (fs.existsSync(resolveInsideRoot(songsDir, assertSafeFilename(`${candidate}.cho`, '.cho')))) {
        candidate = `${songId}-${counter}`;
        counter += 1;
      }
      songId = candidate;
    }

    const filename = assertSafeFilename(`${songId}.cho`, '.cho');
    const songToSave: Song = {
      ...songInput,
      id: songId,
      filename,
      updatedAt: new Date().toISOString(),
    };

    const targetPath = resolveInsideRoot(songsDir, filename);
    const serialized = serializeChordPro(songToSave);
    writeFileAtomicSync(targetPath, serialized);

    this.rebuildSearchIndex();
    await this.maybeAutoBackup();

    return this.getSong(songId);
  }

  async deleteSong(songId: string): Promise<void> {
    const safeFile = assertSafeFilename(`${songId}.cho`, '.cho');
    const targetPath = resolveInsideRoot(this.getSongsDir(), safeFile);
    if (!fs.existsSync(targetPath)) {
      throw new Error(`Song "${songId}" does not exist.`);
    }
    fs.unlinkSync(targetPath);
    this.rebuildSearchIndex();
    await this.maybeAutoBackup();
  }

  /** Reads `cache/search-index.json` if valid, otherwise rebuilds from `.cho` files. */
  private loadOrRebuildSearchIndex(): SearchIndexData {
    const idxPath = this.getSearchIndexPath();
    if (fs.existsSync(idxPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(idxPath, 'utf8')) as SearchIndexData;
        if (parsed && typeof parsed.version === 'number' && Array.isArray(parsed.documents)) {
          this.searchIndexData = parsed;
          return parsed;
        }
      } catch {
        // Fall through to rebuild
      }
    }
    return this.rebuildSearchIndex();
  }

  /** Rebuilds `cache/search-index.json` completely from `.cho` files on disk. */
  rebuildSearchIndex(): SearchIndexData {
    const songs = this.loadAllSongs();
    const index = buildSearchIndex(songs);
    this.searchIndexData = index;
    writeFileAtomicSync(this.getSearchIndexPath(), JSON.stringify(index, null, 2));
    return index;
  }

  searchSongs(query: string): SearchResult[] {
    if (!this.searchIndexData) {
      this.loadOrRebuildSearchIndex();
    }
    return searchIndex(this.searchIndexData!, query);
  }

  // ---- Playlists ----

  listPlaylists(): Playlist[] {
    const dir = this.getPlaylistsDir();
    if (!fs.existsSync(dir)) return [];

    const files = fs
      .readdirSync(dir)
      .filter((name) => name.toLowerCase().endsWith('.json') && !name.startsWith('.'))
      .sort((a, b) => a.localeCompare(b));

    const playlists: Playlist[] = [];
    for (const file of files) {
      try {
        const filePath = resolveInsideRoot(dir, assertSafeFilename(file, '.json'));
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Playlist;
        if (parsed && typeof parsed.id === 'string' && typeof parsed.name === 'string') {
          playlists.push({
            ...parsed,
            items: Array.isArray(parsed.items) ? parsed.items : [],
          });
        }
      } catch {
        // Skip invalid JSON playlist file
      }
    }
    playlists.sort((a, b) => a.name.localeCompare(b.name));
    return playlists;
  }

  async savePlaylist(playlist: Playlist): Promise<Playlist> {
    const safeFile = assertSafeFilename(`${playlist.id}.json`, '.json');
    const targetPath = resolveInsideRoot(this.getPlaylistsDir(), safeFile);
    const updated: Playlist = {
      ...playlist,
      updatedAt: new Date().toISOString(),
    };
    writeFileAtomicSync(targetPath, JSON.stringify(updated, null, 2));
    await this.maybeAutoBackup();
    return updated;
  }

  async deletePlaylist(playlistId: string): Promise<void> {
    const safeFile = assertSafeFilename(`${playlistId}.json`, '.json');
    const targetPath = resolveInsideRoot(this.getPlaylistsDir(), safeFile);
    if (fs.existsSync(targetPath)) {
      fs.unlinkSync(targetPath);
      await this.maybeAutoBackup();
    }
  }

  // ---- Backups & ZIP Export/Import ----

  private collectArchiveFiles(options?: { stripPinHash?: boolean }): Array<{ path: string; content: string }> {
    const files: Array<{ path: string; content: string }> = [];

    const songsDir = this.getSongsDir();
    if (fs.existsSync(songsDir)) {
      for (const name of fs.readdirSync(songsDir)) {
        if (!name.toLowerCase().endsWith('.cho') || name.startsWith('.')) continue;
        const fullPath = resolveInsideRoot(songsDir, assertSafeFilename(name, '.cho'));
        if (fs.statSync(fullPath).isFile()) {
          files.push({
            path: `songs/${name}`,
            content: fs.readFileSync(fullPath, 'utf8'),
          });
        }
      }
    }

    const playlistsDir = this.getPlaylistsDir();
    if (fs.existsSync(playlistsDir)) {
      for (const name of fs.readdirSync(playlistsDir)) {
        if (!name.toLowerCase().endsWith('.json') || name.startsWith('.')) continue;
        const fullPath = resolveInsideRoot(playlistsDir, assertSafeFilename(name, '.json'));
        if (fs.statSync(fullPath).isFile()) {
          files.push({
            path: `playlists/${name}`,
            content: fs.readFileSync(fullPath, 'utf8'),
          });
        }
      }
    }

    const settingsPath = this.getSettingsPath();
    if (fs.existsSync(settingsPath)) {
      let settingsContent = fs.readFileSync(settingsPath, 'utf8');
      if (options?.stripPinHash) {
        try {
          const parsed = JSON.parse(settingsContent) as Record<string, unknown>;
          delete parsed.ipadPinHash;
          settingsContent = JSON.stringify(parsed, null, 2);
        } catch {
          // Keep original unreadable content unchanged
        }
      }
      files.push({
        path: 'settings.json',
        content: settingsContent,
      });
    }

    return files;
  }

  /** Builds a portable ZIP archive of songs + playlists + settings (excludes cache/ and backups/). */
  async buildExportZipBuffer(options?: { stripPinHash?: boolean }): Promise<Uint8Array> {
    const files = this.collectArchiveFiles(options);
    return buildLibraryZipBuffer(files);
  }

  async exportLibraryToZip(destinationPath: string): Promise<string> {
    const zipBytes = await this.buildExportZipBuffer({ stripPinHash: true });
    writeFileAtomicSync(destinationPath, zipBytes);
    return destinationPath;
  }

  listBackups(): BackupEntry[] {
    const dir = this.getBackupsDir();
    if (!fs.existsSync(dir)) return [];

    const entries: BackupEntry[] = [];
    for (const name of fs.readdirSync(dir)) {
      if (!name.toLowerCase().endsWith('.zip') || name.startsWith('.')) continue;
      try {
        const fullPath = resolveInsideRoot(dir, assertSafeFilename(name, '.zip'));
        const stat = fs.statSync(fullPath);
        if (stat.isFile()) {
          entries.push({
            filename: name,
            sizeBytes: stat.size,
            createdAt: stat.mtime.toISOString(),
          });
        }
      } catch {
        // Ignore invalid entry
      }
    }

    entries.sort((a, b) => b.filename.localeCompare(a.filename));
    return entries;
  }

  async createBackup(reason = 'manual'): Promise<BackupEntry> {
    const cleanReason = reason.replace(/[^a-z0-9_-]/gi, '').slice(0, 20) || 'manual';
    const baseStamp = safeTimestampForFilename();
    const backupsDir = this.getBackupsDir();
    let filename = `backup-${baseStamp}-${cleanReason}.zip`;
    let counter = 2;
    while (fs.existsSync(resolveInsideRoot(backupsDir, assertSafeFilename(filename, '.zip')))) {
      filename = `backup-${baseStamp}-${counter}-${cleanReason}.zip`;
      counter += 1;
    }
    const targetPath = resolveInsideRoot(backupsDir, assertSafeFilename(filename, '.zip'));
    const zipBytes = await this.buildExportZipBuffer();
    writeFileAtomicSync(targetPath, zipBytes);
    this.pruneOldBackups();

    const stat = fs.statSync(targetPath);
    return {
      filename,
      sizeBytes: stat.size,
      createdAt: stat.mtime.toISOString(),
    };
  }

  private async maybeAutoBackup(): Promise<void> {
    if (!this.settings.autoBackupEnabled) return;
    if (Date.now() - this.lastAutoBackupAt < BACKUP_THROTTLE_MS) return;
    this.lastAutoBackupAt = Date.now();
    try {
      await this.createBackup('auto');
    } catch {
      // Never block user save if backup fails
    }
  }

  private pruneOldBackups(): void {
    const maxKeep = Math.max(3, Math.min(50, this.settings?.maxBackups ?? 10));
    const backups = this.listBackups();
    if (backups.length <= maxKeep) return;

    const toDelete = backups.slice(maxKeep);
    for (const entry of toDelete) {
      try {
        const fullPath = resolveInsideRoot(this.getBackupsDir(), assertSafeFilename(entry.filename, '.zip'));
        fs.unlinkSync(fullPath);
      } catch {
        // Best-effort cleanup
      }
    }
  }

  /**
   * Safely imports a ZIP buffer into the library after strict validation.
   * Always creates a safety backup BEFORE writing any imported files.
   */
  async importLibraryFromZipBytes(zipBytes: Uint8Array, safetyReason = 'pre-import'): Promise<ZipImportReport> {
    // 1. Validate EVERYTHING in memory first (throws on zip-slip, oversized, invalid UTF-8)
    const validated = await parseAndValidateLibraryZip(zipBytes);

    if (validated.files.length === 0) {
      throw new Error('This ZIP file does not contain any ChurchDesk songs, playlists, or settings.');
    }

    // 2. Auto-create safety backup of current library
    const safety = await this.createBackup(safetyReason);

    let songsImported = 0;
    let playlistsImported = 0;
    let settingsRestored = false;
    const warnings = [...validated.warnings];

    // 3. Apply validated files atomically inside strictly resolved library paths
    for (const file of validated.files) {
      const targetPath = resolveInsideRoot(this.libraryPath, file.path);
      if (file.path.startsWith('songs/') && file.path.endsWith('.cho')) {
        writeFileAtomicSync(targetPath, file.content);
        songsImported += 1;
      } else if (file.path.startsWith('playlists/') && file.path.endsWith('.json')) {
        try {
          const parsedPlaylist = JSON.parse(file.content) as unknown;
          const validatedPlaylist = validatePlaylistInput(parsedPlaylist);
          writeFileAtomicSync(targetPath, JSON.stringify(validatedPlaylist, null, 2));
          playlistsImported += 1;
        } catch {
          warnings.push(`Skipped invalid playlist JSON: ${file.path}`);
        }
      } else if (file.path === 'settings.json') {
        try {
          const parsed = JSON.parse(file.content) as unknown;
          const defaults = createDefaultSettings(this.libraryPath);
          const isInternalRestore = safetyReason === 'pre-restore';
          const validated = validateSettingsPatch(defaults, parsed, {
            allowPinHash: isInternalRestore,
          });
          // Never let an external ZIP import or older pre-PIN backup silently wipe the active iPad PIN.
          const preservedPinHash = isInternalRestore
            ? (this.settings.ipadPinHash ?? validated.ipadPinHash ?? null)
            : (this.settings.ipadPinHash ?? null);
          this.saveSettings({
            ...validated,
            ipadPinHash: preservedPinHash,
            libraryPath: this.libraryPath,
          });
          settingsRestored = true;
        } catch {
          warnings.push('Skipped invalid settings.json inside archive.');
        }
      }
    }

    // 4. Rebuild search index from imported .cho files
    this.rebuildSearchIndex();

    return {
      songsImported,
      playlistsImported,
      settingsRestored,
      safetyBackupFile: safety.filename,
      warnings,
    };
  }

  async importLibraryFromZipPath(zipPath: string): Promise<ZipImportReport> {
    const stat = fs.statSync(zipPath);
    if (!stat.isFile()) {
      throw new Error('Selected path is not a ZIP file.');
    }
    if (stat.size > MAX_COMPRESSED_ZIP_BYTES) {
      throw new Error(`Archive rejected: file is too large (${stat.size} bytes, limit ${MAX_COMPRESSED_ZIP_BYTES}).`);
    }
    const bytes = fs.readFileSync(zipPath);
    return this.importLibraryFromZipBytes(new Uint8Array(bytes), 'pre-import');
  }

  async restoreBackup(backupFilename: string): Promise<ZipImportReport> {
    const safeFile = assertSafeFilename(backupFilename, '.zip');
    const fullPath = resolveInsideRoot(this.getBackupsDir(), safeFile);
    if (!fs.existsSync(fullPath)) {
      throw new Error(`Backup "${backupFilename}" was not found.`);
    }
    const bytes = fs.readFileSync(fullPath);
    return this.importLibraryFromZipBytes(new Uint8Array(bytes), 'pre-restore');
  }

  getSnapshot(): LibrarySnapshot {
    return {
      libraryPath: this.libraryPath,
      settings: this.settings,
      songs: this.getSongSummaries(),
      playlists: this.listPlaylists(),
      backups: this.listBackups(),
      indexBuiltAt: this.searchIndexData?.builtAt ?? null,
      indexSongCount: this.searchIndexData?.songCount ?? 0,
    };
  }
}
