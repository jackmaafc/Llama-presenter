import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { validateAudioLibraryData } from '../../src/shared/audio';
import { createDefaultStreamServerSettings } from '../../src/shared/lowerThirds';
import {
  buildPassageCards,
  parseBibleReference,
  searchBibleText,
  slugifyBibleId,
  toBibleSummary,
  type BibleImportRequest,
  type BiblePassage,
  type BiblePassageRef,
  type BibleSearchHit,
  type BibleSearchOptions,
  type BibleTranslation,
  type BibleTranslationSummary,
} from '../../src/shared/bible';
import {
  getSongLanguages,
  parseChordPro,
  serializeChordPro,
  slugifySongId,
} from '../../src/shared/chordpro';
import { createDefaultSettings } from '../../src/shared/defaults';
import { buildSearchIndex, searchIndex } from '../../src/shared/searchIndex';
import { SEED_BIBLES } from '../../src/shared/seedBibles';
import { SEED_SONGS } from '../../src/shared/seedSongs';
import {
  isBuiltInTemplateId,
  mergeBuiltInAndCustomTemplates,
  validateSlideTemplate,
  validateTemplatesFile,
  type SlideTemplate,
} from '../../src/shared/templates';
import {
  createDefaultStageStudioState,
  validateStageStudioState,
  type StageStudioState,
} from '../../src/shared/looksActions';
import { validateMediaLibraryData } from '../../src/shared/media';
import {
  BUILT_IN_PRESENTATION_TEMPLATES,
  createPresentationFromTemplate,
  validatePresentationDeck,
  validatePresentationsFile,
  type PresentationDeck,
} from '../../src/shared/presentations';
import { createDefaultMcpSettings } from '../../src/shared/mcp';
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
import { AudioService } from './audioService';
import { readAndParseBibleFile, validateBibleTranslationJson } from './bibleParser';
import {
  validateBibleImportInput,
  validateIdString,
  validatePlaylistInput,
  validateSettingsPatch,
} from './ipcValidation';
import { MediaService } from './mediaService';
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
  private bibleCache = new Map<string, { mtimeMs: number; size: number; data: BibleTranslation }>();
  private mediaService: MediaService;
  private audioService: AudioService;
  private lastAutoBackupAt = 0;
  private onLibraryPathChanged?: (newPath: string) => void;

  constructor(options: LibraryServiceOptions) {
    this.libraryPath = path.resolve(options.libraryPath);
    this.onLibraryPathChanged = options.onLibraryPathChanged;
    this.mediaService = new MediaService(this.libraryPath);
    this.audioService = new AudioService(this.libraryPath);
  }

  getMediaService(): MediaService {
    return this.mediaService;
  }

  getAudioService(): AudioService {
    return this.audioService;
  }

  getMediaDir(): string {
    return resolveInsideRoot(this.libraryPath, 'media');
  }

  getMediaLibraryPath(): string {
    return resolveInsideRoot(this.libraryPath, 'media-library.json');
  }

  getAudioDir(): string {
    return resolveInsideRoot(this.libraryPath, 'audio');
  }

  getAudioLibraryPath(): string {
    return resolveInsideRoot(this.libraryPath, 'audio-library.json');
  }

  getPresentationsPath(): string {
    return resolveInsideRoot(this.libraryPath, 'presentations.json');
  }

  getTemplatesPath(): string {
    return resolveInsideRoot(this.libraryPath, 'templates.json');
  }

  getStageStudioPath(): string {
    return resolveInsideRoot(this.libraryPath, 'stage-studio.json');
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

  getBiblesDir(): string {
    return resolveInsideRoot(this.libraryPath, 'bibles');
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
    fs.mkdirSync(this.getBiblesDir(), { recursive: true });
    fs.mkdirSync(this.getBackupsDir(), { recursive: true });
    fs.mkdirSync(this.getCacheDir(), { recursive: true });
    fs.mkdirSync(this.getMediaDir(), { recursive: true });
    fs.mkdirSync(this.getAudioDir(), { recursive: true });

    this.settings = this.loadOrCreateSettings();
    this.seedStarterSongsIfEmpty();
    this.seedStarterBiblesIfEmpty();
    this.seedStageStudioIfMissing();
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
    this.mediaService = new MediaService(resolved);
    this.audioService = new AudioService(resolved);
    this.searchIndexData = null;
    this.bibleCache.clear();
    this.lastAutoBackupAt = 0;
    const snap = await this.initialize({ createStartupBackup: true });
    this.onLibraryPathChanged?.(resolved);
    return snap;
  }

  private generateStreamToken(): string {
    return crypto.randomBytes(24).toString('base64url');
  }

  private ensureStreamToken(settings: AppSettings): AppSettings {
    const stream = settings.streamServer ?? createDefaultStreamServerSettings();
    const withStream =
      stream.streamToken && stream.streamToken.trim().length >= 16
        ? { ...settings, streamServer: stream }
        : {
            ...settings,
            streamServer: {
              ...stream,
              streamToken: this.generateStreamToken(),
            },
          };
    const mcp = withStream.mcp ?? createDefaultMcpSettings();
    return mcp.token && mcp.token.trim().length >= 16
      ? { ...withStream, mcp }
      : {
          ...withStream,
          mcp: {
            ...mcp,
            token: this.generateStreamToken(),
          },
        };
  }

  private loadOrCreateSettings(): AppSettings {
    const settingsFile = this.getSettingsPath();
    const defaults = this.ensureStreamToken(createDefaultSettings(this.libraryPath));

    if (!fs.existsSync(settingsFile)) {
      writeFileAtomicSync(settingsFile, JSON.stringify(defaults, null, 2));
      return defaults;
    }

    try {
      const raw = JSON.parse(fs.readFileSync(settingsFile, 'utf8')) as unknown;
      const validated = validateSettingsPatch(defaults, raw, {
        allowPinHash: true,
        allowStreamToken: true,
        allowRemotePinHash: true,
        allowMcpToken: true,
      });
      const hadToken = Boolean(
        typeof raw === 'object' &&
          raw !== null &&
          !Array.isArray(raw) &&
          typeof (raw as Record<string, unknown>).streamServer === 'object' &&
          (raw as Record<string, unknown>).streamServer !== null &&
          typeof ((raw as Record<string, unknown>).streamServer as Record<string, unknown>).streamToken === 'string' &&
          (((raw as Record<string, unknown>).streamServer as Record<string, unknown>).streamToken as string).trim().length >= 16,
      );
      const ensured = this.ensureStreamToken({
        ...validated,
        libraryPath: this.libraryPath,
      });
      if (!hadToken) {
        writeFileAtomicSync(settingsFile, JSON.stringify(ensured, null, 2));
      }
      return ensured;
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

  /** Seeds small public-domain starter Bible samples ONLY if `bibles/` has zero `.json` files. */
  private seedStarterBiblesIfEmpty(): boolean {
    const biblesDir = this.getBiblesDir();
    const existing = fs
      .readdirSync(biblesDir)
      .filter((name) => name.toLowerCase().endsWith('.json') && !name.startsWith('.'));
    if (existing.length > 0) {
      return false;
    }

    for (const seed of SEED_BIBLES) {
      const target = resolveInsideRoot(biblesDir, assertSafeFilename(seed.filename, '.json'));
      writeFileAtomicSync(target, JSON.stringify(seed.data, null, 2));
    }
    return true;
  }

  /** Seeds `stage-studio.json` ONLY if it does not exist yet on disk. Never overwrites existing user state. */
  private seedStageStudioIfMissing(): boolean {
    const studioPath = this.getStageStudioPath();
    if (fs.existsSync(studioPath)) {
      return false;
    }
    writeFileAtomicSync(studioPath, JSON.stringify(createDefaultStageStudioState(), null, 2));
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

  // ---- Bibles ----

  private loadAllBibles(): BibleTranslation[] {
    const dir = this.getBiblesDir();
    if (!fs.existsSync(dir)) return [];

    const files = fs
      .readdirSync(dir)
      .filter((name) => name.toLowerCase().endsWith('.json') && !name.startsWith('.'))
      .sort((a, b) => a.localeCompare(b));

    const bibles: BibleTranslation[] = [];
    const seenFiles = new Set<string>();
    for (const file of files) {
      seenFiles.add(file);
      try {
        const fullPath = resolveInsideRoot(dir, assertSafeFilename(file, '.json'));
        const stat = fs.statSync(fullPath);
        if (!stat.isFile()) continue;
        const cached = this.bibleCache.get(file);
        if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
          bibles.push(cached.data);
          continue;
        }
        const raw = JSON.parse(fs.readFileSync(fullPath, 'utf8')) as unknown;
        const validated = validateBibleTranslationJson(raw);
        this.bibleCache.set(file, { mtimeMs: stat.mtimeMs, size: stat.size, data: validated });
        bibles.push(validated);
      } catch {
        // Skip unreadable individual Bible JSON without breaking library load
      }
    }
    for (const cachedFile of Array.from(this.bibleCache.keys())) {
      if (!seenFiles.has(cachedFile)) this.bibleCache.delete(cachedFile);
    }

    bibles.sort((a, b) => {
      // Keep English primary starter near top, then sort alphabetically by name
      if (a.language === 'en' && b.language !== 'en') return -1;
      if (b.language === 'en' && a.language !== 'en') return 1;
      return a.name.localeCompare(b.name);
    });
    return bibles;
  }

  listBibles(): BibleTranslationSummary[] {
    return this.loadAllBibles().map(toBibleSummary);
  }

  getBible(bibleId: string): BibleTranslation {
    const safeId = validateIdString(bibleId, 'Bible ID');
    const safeFile = assertSafeFilename(`${safeId}.json`, '.json');
    const filePath = resolveInsideRoot(this.getBiblesDir(), safeFile);
    if (!fs.existsSync(filePath)) {
      throw new Error(`Bible translation "${bibleId}" was not found in your library folder.`);
    }
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as unknown;
    return validateBibleTranslationJson(raw);
  }

  async importBible(input: BibleImportRequest): Promise<BibleTranslationSummary> {
    // Re-validate unconditionally on the backend (never trust caller or client validation)
    const validated = validateBibleImportInput(input);
    const { parsed } = readAndParseBibleFile(validated.filePath);

    const biblesDir = this.getBiblesDir();
    fs.mkdirSync(biblesDir, { recursive: true });

    const baseId = slugifyBibleId(`${validated.abbreviation}-${validated.language}`, 'bible');
    let id = baseId;
    let counter = 2;
    while (fs.existsSync(resolveInsideRoot(biblesDir, assertSafeFilename(`${id}.json`, '.json')))) {
      id = `${baseId}-${counter}`;
      counter += 1;
    }

    const translation: BibleTranslation = {
      id,
      name: validated.name,
      abbreviation: validated.abbreviation,
      language: validated.language,
      licenceType: validated.licenceType,
      licenceNote: validated.licenceNote,
      licenceConfirmed: true,
      sourceFormat: parsed.format,
      description: validated.description || parsed.description || undefined,
      isSample: false,
      books: parsed.books,
      importedAt: new Date().toISOString(),
    };

    const targetPath = resolveInsideRoot(biblesDir, assertSafeFilename(`${id}.json`, '.json'));
    // Write compact JSON so full 66-book Bibles stay small and fast to back up and load
    writeFileAtomicSync(targetPath, JSON.stringify(translation));
    this.bibleCache.delete(`${id}.json`);
    await this.maybeAutoBackup();

    return toBibleSummary(translation);
  }

  async deleteBible(bibleId: string): Promise<void> {
    const safeId = validateIdString(bibleId, 'Bible ID');
    const safeFile = assertSafeFilename(`${safeId}.json`, '.json');
    const targetPath = resolveInsideRoot(this.getBiblesDir(), safeFile);
    if (!fs.existsSync(targetPath)) {
      throw new Error(`Bible translation "${bibleId}" does not exist.`);
    }
    fs.unlinkSync(targetPath);
    this.bibleCache.delete(safeFile);
    await this.maybeAutoBackup();
  }

  searchBible(query: string, options?: BibleSearchOptions): BibleSearchHit[] {
    const bibles = this.loadAllBibles();
    return searchBibleText(bibles, query, options);
  }

  lookupPassage(
    refInput: string,
    translationIds: string[],
  ): { ref: BiblePassageRef; passage: BiblePassage } | null {
    const parsedRef = parseBibleReference(refInput);
    if (!parsedRef) {
      throw new Error(`Could not understand reference "${refInput}". Try formats like "John 3:16", "Psalm 23", or "Romans 8:28-39".`);
    }
    if (!translationIds || translationIds.length === 0) {
      throw new Error('Please choose a Bible translation first.');
    }

    const primary = this.getBible(translationIds[0]);
    const secondaries: BibleTranslation[] = [];
    for (const id of translationIds.slice(1)) {
      try {
        secondaries.push(this.getBible(id));
      } catch {
        // Ignore missing optional secondary translation
      }
    }

    const passage = buildPassageCards(primary, secondaries, parsedRef);
    return { ref: passage.ref, passage };
  }

  // ---- Slide Templates (Phase 4) ----

  listCustomTemplates(): SlideTemplate[] {
    const filePath = this.getTemplatesPath();
    if (!fs.existsSync(filePath)) return [];
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as unknown;
      return validateTemplatesFile(parsed);
    } catch {
      return [];
    }
  }

  listTemplates(): SlideTemplate[] {
    return mergeBuiltInAndCustomTemplates(this.listCustomTemplates());
  }

  async saveTemplate(templateInput: SlideTemplate): Promise<SlideTemplate> {
    const validated = validateSlideTemplate(templateInput, { allowBuiltInFlag: false });
    if (isBuiltInTemplateId(validated.id)) {
      throw new Error('Built-in templates cannot be overwritten. Duplicate the template to customize it.');
    }
    const existing = this.listCustomTemplates();
    const idx = existing.findIndex((t) => t.id === validated.id);
    const saved: SlideTemplate = { ...validated, builtIn: false };
    if (idx >= 0) {
      existing[idx] = saved;
    } else {
      existing.push(saved);
    }
    writeFileAtomicSync(
      this.getTemplatesPath(),
      JSON.stringify({ schemaVersion: 1, templates: existing }, null, 2),
    );
    await this.maybeAutoBackup();
    return saved;
  }

  async deleteTemplate(templateId: string): Promise<void> {
    const cleanId = validateIdString(templateId, 'template ID');
    if (isBuiltInTemplateId(cleanId)) {
      throw new Error('Built-in templates cannot be deleted.');
    }
    const existing = this.listCustomTemplates();
    const next = existing.filter((t) => t.id !== cleanId);
    writeFileAtomicSync(
      this.getTemplatesPath(),
      JSON.stringify({ schemaVersion: 1, templates: next }, null, 2),
    );
    await this.maybeAutoBackup();
  }

  // ---- Stage Studio: Timers, Messages, Props, Looks, Actions (Phase 5) ----

  getStageStudio(): StageStudioState {
    const filePath = this.getStageStudioPath();
    if (!fs.existsSync(filePath)) {
      return createDefaultStageStudioState();
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as unknown;
      return validateStageStudioState(parsed);
    } catch {
      return createDefaultStageStudioState();
    }
  }

  async saveStageStudio(input: unknown): Promise<StageStudioState> {
    const validated = validateStageStudioState(input);
    writeFileAtomicSync(this.getStageStudioPath(), JSON.stringify(validated, null, 2));
    await this.maybeAutoBackup();
    return validated;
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

    const biblesDir = this.getBiblesDir();
    if (fs.existsSync(biblesDir)) {
      for (const name of fs.readdirSync(biblesDir)) {
        if (!name.toLowerCase().endsWith('.json') || name.startsWith('.')) continue;
        const fullPath = resolveInsideRoot(biblesDir, assertSafeFilename(name, '.json'));
        if (fs.statSync(fullPath).isFile()) {
          files.push({
            path: `bibles/${name}`,
            content: fs.readFileSync(fullPath, 'utf8'),
          });
        }
      }
    }

    const templatesPath = this.getTemplatesPath();
    if (fs.existsSync(templatesPath)) {
      files.push({
        path: 'templates.json',
        content: fs.readFileSync(templatesPath, 'utf8'),
      });
    }

    const mediaCatalogPath = this.getMediaLibraryPath();
    if (fs.existsSync(mediaCatalogPath)) {
      files.push({
        path: 'media-library.json',
        content: fs.readFileSync(mediaCatalogPath, 'utf8'),
      });
    }

    const stageStudioPath = this.getStageStudioPath();
    if (fs.existsSync(stageStudioPath)) {
      files.push({
        path: 'stage-studio.json',
        content: fs.readFileSync(stageStudioPath, 'utf8'),
      });
    }

    const audioCatalogPath = this.getAudioLibraryPath();
    if (fs.existsSync(audioCatalogPath)) {
      files.push({
        path: 'audio-library.json',
        content: fs.readFileSync(audioCatalogPath, 'utf8'),
      });
    }

    const presentationsPath = this.getPresentationsPath();
    if (fs.existsSync(presentationsPath)) {
      files.push({
        path: 'presentations.json',
        content: fs.readFileSync(presentationsPath, 'utf8'),
      });
    }

    const settingsPath = this.getSettingsPath();
    if (fs.existsSync(settingsPath)) {
      let settingsContent = fs.readFileSync(settingsPath, 'utf8');
      if (options?.stripPinHash) {
        try {
          const parsed = JSON.parse(settingsContent) as Record<string, unknown>;
          delete parsed.ipadPinHash;
          delete parsed.remotePinHash;
          if (
            parsed.streamServer &&
            typeof parsed.streamServer === 'object' &&
            !Array.isArray(parsed.streamServer)
          ) {
            delete (parsed.streamServer as Record<string, unknown>).streamToken;
          }
          if (parsed.mcp && typeof parsed.mcp === 'object' && !Array.isArray(parsed.mcp)) {
            const mcpObj = parsed.mcp as Record<string, unknown>;
            delete mcpObj.token;
            mcpObj.enabled = false;
          }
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
    let biblesImported = 0;
    let templatesImported = 0;
    let mediaCatalogRestored = false;
    let stageStudioRestored = false;
    let audioCatalogRestored = false;
    let presentationsImported = 0;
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
      } else if (file.path.startsWith('bibles/') && file.path.endsWith('.json')) {
        try {
          const parsedBible = JSON.parse(file.content) as unknown;
          const validatedBible = validateBibleTranslationJson(parsedBible);
          if (safetyReason !== 'pre-restore' && !validatedBible.licenceConfirmed) {
            warnings.push(`Skipped unconfirmed Bible JSON (licence confirmation required): ${file.path}`);
            continue;
          }
          writeFileAtomicSync(targetPath, JSON.stringify(validatedBible));
          this.bibleCache.delete(path.basename(file.path));
          biblesImported += 1;
        } catch {
          warnings.push(`Skipped invalid Bible JSON: ${file.path}`);
        }
      } else if (file.path === 'templates.json') {
        try {
          const parsedTemplates = JSON.parse(file.content) as unknown;
          const validatedTemplates = validateTemplatesFile(parsedTemplates);
          writeFileAtomicSync(
            this.getTemplatesPath(),
            JSON.stringify({ schemaVersion: 1, templates: validatedTemplates }, null, 2),
          );
          templatesImported = validatedTemplates.length;
        } catch {
          warnings.push('Skipped invalid templates.json inside archive.');
        }
      } else if (file.path === 'media-library.json') {
        try {
          const parsedMedia = JSON.parse(file.content) as unknown;
          const validatedMedia = validateMediaLibraryData(parsedMedia);
          writeFileAtomicSync(
            this.getMediaLibraryPath(),
            JSON.stringify(validatedMedia, null, 2),
          );
          mediaCatalogRestored = true;
        } catch {
          warnings.push('Skipped invalid media-library.json inside archive.');
        }
      } else if (file.path === 'stage-studio.json') {
        try {
          const parsedStudio = JSON.parse(file.content) as unknown;
          if (typeof parsedStudio !== 'object' || parsedStudio === null || Array.isArray(parsedStudio)) {
            throw new Error('stage-studio.json must be an object');
          }
          const rec = parsedStudio as Record<string, unknown>;
          if (
            rec.schemaVersion !== 1 ||
            !Array.isArray(rec.stageTimers) ||
            !Array.isArray(rec.generalTimers) ||
            !Array.isArray(rec.looks) ||
            !Array.isArray(rec.messages) ||
            !Array.isArray(rec.props) ||
            !Array.isArray(rec.actions)
          ) {
            throw new Error('stage-studio.json failed strict structural validation');
          }
          const validatedStudio = validateStageStudioState(parsedStudio);
          writeFileAtomicSync(
            this.getStageStudioPath(),
            JSON.stringify(validatedStudio, null, 2),
          );
          stageStudioRestored = true;
        } catch {
          warnings.push('Skipped invalid stage-studio.json inside archive.');
        }
      } else if (file.path === 'audio-library.json') {
        try {
          const parsedAudio = JSON.parse(file.content) as unknown;
          const validatedAudio = validateAudioLibraryData(parsedAudio);
          writeFileAtomicSync(
            this.getAudioLibraryPath(),
            JSON.stringify(validatedAudio, null, 2),
          );
          audioCatalogRestored = true;
        } catch {
          warnings.push('Skipped invalid audio-library.json inside archive.');
        }
      } else if (file.path === 'presentations.json') {
        try {
          const parsedDecks = JSON.parse(file.content) as unknown;
          const validatedDecks = validatePresentationsFile(parsedDecks);
          writeFileAtomicSync(
            this.getPresentationsPath(),
            JSON.stringify(validatedDecks, null, 2),
          );
          presentationsImported = validatedDecks.length;
        } catch {
          warnings.push('Skipped invalid presentations.json inside archive.');
        }
      } else if (file.path === 'settings.json') {
        try {
          const parsed = JSON.parse(file.content) as unknown;
          const defaults = createDefaultSettings(this.libraryPath);
          const isInternalRestore = safetyReason === 'pre-restore';
          const validated = validateSettingsPatch(defaults, parsed, {
            allowPinHash: isInternalRestore,
            allowStreamToken: isInternalRestore,
            allowRemotePinHash: isInternalRestore,
            allowMcpToken: isInternalRestore,
          });
          // Never let an external ZIP import or older pre-PIN backup silently wipe active secrets.
          const preservedPinHash = isInternalRestore
            ? (this.settings.ipadPinHash ?? validated.ipadPinHash ?? null)
            : (this.settings.ipadPinHash ?? null);
          const preservedRemotePinHash = isInternalRestore
            ? (this.settings.remotePinHash ?? validated.remotePinHash ?? null)
            : (this.settings.remotePinHash ?? null);
          const currentToken = this.settings.streamServer?.streamToken || '';
          const restoredToken = isInternalRestore
            ? (validated.streamServer?.streamToken || currentToken || this.generateStreamToken())
            : (currentToken || this.generateStreamToken());
          const currentMcpToken = this.settings.mcp?.token || '';
          const restoredMcpToken = isInternalRestore
            ? (validated.mcp?.token || currentMcpToken || this.generateStreamToken())
            : (currentMcpToken || this.generateStreamToken());
          this.saveSettings({
            ...validated,
            ipadPinHash: preservedPinHash,
            remotePinHash: preservedRemotePinHash,
            streamServer: {
              ...(validated.streamServer ?? defaults.streamServer!),
              streamToken: restoredToken,
            },
            mcp: {
              enabled: isInternalRestore ? Boolean(validated.mcp?.enabled) : Boolean(this.settings.mcp?.enabled),
              port: validated.mcp?.port ?? this.settings.mcp?.port ?? defaults.mcp!.port,
              token: restoredMcpToken,
            },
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
      biblesImported,
      templatesImported,
      mediaCatalogRestored,
      stageStudioRestored,
      audioCatalogRestored,
      presentationsImported,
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

  listPresentations(): PresentationDeck[] {
    const file = this.getPresentationsPath();
    if (!fs.existsSync(file)) {
      const seed = [createPresentationFromTemplate(BUILT_IN_PRESENTATION_TEMPLATES[0])];
      writeFileAtomicSync(file, JSON.stringify(seed, null, 2));
      return seed;
    }
    try {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
      return validatePresentationsFile(raw);
    } catch {
      return [];
    }
  }

  savePresentation(input: PresentationDeck): PresentationDeck {
    const validated = validatePresentationDeck(input);
    const list = this.listPresentations();
    const idx = list.findIndex((d) => d.id === validated.id);
    if (idx >= 0) {
      list[idx] = { ...validated, createdAt: list[idx].createdAt, updatedAt: new Date().toISOString() };
    } else {
      list.unshift(validated);
    }
    writeFileAtomicSync(this.getPresentationsPath(), JSON.stringify(list, null, 2));
    void this.maybeAutoBackup();
    return idx >= 0 ? list[idx] : validated;
  }

  deletePresentation(deckId: string): PresentationDeck[] {
    const safeId = validateIdString(deckId, 'presentation ID');
    const next = this.listPresentations().filter((d) => d.id !== safeId);
    writeFileAtomicSync(this.getPresentationsPath(), JSON.stringify(next, null, 2));
    void this.maybeAutoBackup();
    return next;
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
      bibles: this.listBibles(),
      templates: this.listTemplates(),
      mediaLibrary: this.mediaService.getLibrary(),
      stageStudio: this.getStageStudio(),
      audioLibrary: this.audioService.getLibrary(),
      presentations: this.listPresentations(),
    };
  }
}
