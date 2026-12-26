import path from 'path';
import {
  MAX_AUDIO_FILE_BYTES,
  isAllowedAudioExtension,
  validateAudioRoutingSettings,
} from '../../src/shared/audio';
import { normalizeBibleBookCode, type BibleImportRequest, type BibleLicenceType, type BibleSearchOptions } from '../../src/shared/bible';
import { normalizeSectionType, sanitizeLangCode, sanitizeSectionId, slugifySongId } from '../../src/shared/chordpro';
import { DEFAULT_IPAD_PORT, DEFAULT_MCP_PORT, DEFAULT_REMOTE_PORT } from '../../src/shared/defaults';
import {
  validateLiveStudioSnapshot,
  validateStageStudioState,
  type StageStudioState,
} from '../../src/shared/looksActions';
import {
  validateActiveSpeakerCard,
  validateLowerThirdConfig,
  validateSpeakerCards,
  validateStreamServerSettings,
  type ActiveSpeakerCardState,
} from '../../src/shared/lowerThirds';
import {
  isSafeCdmediaUrl,
  isSafeGradientCss,
  validateMediaPlayback,
  validateMediaScaling,
  type MediaBackgroundState,
} from '../../src/shared/media';
import { validatePresentationDeck, type PresentationDeck } from '../../src/shared/presentations';
import { validateKeyboardShortcuts } from '../../src/shared/shortcuts';
import { validateSlideTemplate, type SlideTemplate } from '../../src/shared/templates';
import {
  validateTransitionFavorites,
  validateTransitionSettings,
} from '../../src/shared/transitions';
import type {
  AppSettings,
  IpadOfflineScope,
  LanguagePack,
  LiveState,
  OutputCategory,
  OutputConfig,
  Playlist,
  PlaylistItem,
  Song,
  SongGroup,
  SongSection,
} from '../../src/shared/types';
import { isValidStoredPinHash } from './pinAuth';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asString(value: unknown, maxLen = 10000, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  return value.length > maxLen ? value.slice(0, maxLen) : value;
}

function asBoolean(value: unknown, fallback = false): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function asNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

function asSafeColor(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed) || /^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    return trimmed;
  }
  return fallback;
}

const WINDOWS_RESERVED_STEM = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

export function validateIdString(value: unknown, label = 'ID'): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`Invalid ${label}.`);
  }
  const cleaned = value.trim();
  if (cleaned.length > 120) {
    throw new Error(`Invalid ${label} length.`);
  }
  // Allow Unicode letters/numbers, spaces, hyphens, underscores for user-placed .cho/.json files,
  // while strictly blocking path traversal, separators, null bytes, control chars, and reserved names.
  if (
    cleaned.includes('\0') ||
    cleaned.includes('/') ||
    cleaned.includes('\\') ||
    cleaned.includes('..') ||
    cleaned.startsWith('.') ||
    /[. ]$/.test(cleaned) ||
    /[<>:"|?*\x00-\x1f]/.test(cleaned) ||
    WINDOWS_RESERVED_STEM.test(cleaned)
  ) {
    throw new Error(`Invalid characters in ${label}.`);
  }
  return cleaned;
}

export function validateQueryString(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.slice(0, 200);
}

export function validateSongInput(value: unknown): Song {
  if (!isRecord(value)) {
    throw new Error('Song data must be an object.');
  }
  const title = asString(value.title, 200).trim();
  if (!title) {
    throw new Error('Please enter a song title before saving.');
  }

  const rawId = asString(value.id, 100).trim();
  const id = rawId && /^[a-z0-9_-]+$/.test(rawId) ? rawId : slugifySongId(title);

  const altTitles = Array.isArray(value.altTitles)
    ? value.altTitles.map((item) => asString(item, 200).trim()).filter(Boolean).slice(0, 20)
    : [];

  const primaryLang = sanitizeLangCode(asString(value.primaryLang, 16, 'en'));

  const rawSections = Array.isArray(value.sections) ? value.sections : [];
  if (rawSections.length === 0) {
    throw new Error('A song must contain at least one section.');
  }
  if (rawSections.length > 200) {
    throw new Error('Song has too many sections (limit 200).');
  }

  const usedIds = new Set<string>();
  const sections: SongSection[] = rawSections.map((raw, idx) => {
    if (!isRecord(raw)) {
      throw new Error(`Section ${idx + 1} is invalid.`);
    }
    const type = normalizeSectionType(asString(raw.type, 32, 'verse'));
    let secId = sanitizeSectionId(asString(raw.id, 40, `v${idx + 1}`), `v${idx + 1}`);
    if (usedIds.has(secId)) {
      let bump = 2;
      while (usedIds.has(`${secId}-${bump}`)) bump += 1;
      secId = `${secId}-${bump}`;
    }
    usedIds.add(secId);

    const lyricsByLang: Record<string, string> = {};
    if (isRecord(raw.lyricsByLang)) {
      for (const [langKey, langText] of Object.entries(raw.lyricsByLang)) {
        const cleanLang = sanitizeLangCode(langKey);
        lyricsByLang[cleanLang] = asString(langText, 20000, '');
      }
    }
    if (Object.keys(lyricsByLang).length === 0) {
      lyricsByLang[primaryLang] = '';
    }

    return {
      id: secId,
      type,
      label: asString(raw.label, 80, secId).trim() || secId,
      defaultLang: sanitizeLangCode(asString(raw.defaultLang, 16, primaryLang)),
      lyricsByLang,
    };
  });

  const validIds = new Set(sections.map((s) => s.id));
  const rawOrder = Array.isArray(value.sectionOrder)
    ? value.sectionOrder.map((item) => sanitizeSectionId(asString(item, 40), '')).filter((idStr) => validIds.has(idStr))
    : [];

  const rawTemplateId = asString(value.templateId, 64).trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  const transition =
    value.transition === null
      ? null
      : value.transition !== undefined
        ? validateTransitionSettings(value.transition)
        : undefined;

  return {
    id,
    filename: `${id}.cho`,
    title,
    altTitles,
    artist: asString(value.artist, 200).trim(),
    copyright: asString(value.copyright, 300).trim(),
    key: asString(value.key, 24).trim(),
    tempo: asString(value.tempo, 24).trim(),
    sectionOrder: rawOrder.length > 0 ? rawOrder : sections.map((s) => s.id),
    notes: asString(value.notes, 5000),
    primaryLang,
    ...(rawTemplateId ? { templateId: rawTemplateId } : {}),
    ...(transition !== undefined ? { transition } : {}),
    sections,
    updatedAt: new Date().toISOString(),
  };
}

export function validatePlaylistInput(value: unknown): Playlist {
  if (!isRecord(value)) {
    throw new Error('Playlist data must be an object.');
  }
  const name = asString(value.name, 120).trim();
  if (!name) {
    throw new Error('Please enter a playlist name.');
  }
  const id = validateIdString(asString(value.id, 100) || slugifySongId(name, 'playlist'), 'playlist ID');

  const rawItems = Array.isArray(value.items) ? value.items : [];
  if (rawItems.length > 500) {
    throw new Error('Playlist cannot exceed 500 items.');
  }

  const items: PlaylistItem[] = rawItems.map((raw, idx) => {
    if (!isRecord(raw)) {
      throw new Error(`Playlist item ${idx + 1} is invalid.`);
    }
    const itemId = asString(raw.id, 100).trim().replace(/[^a-zA-Z0-9_-]/g, '') || `item-${idx + 1}`;
    const songId = validateIdString(raw.songId, 'song ID');
    const kind = raw.kind === 'scripture' ? 'scripture' : raw.kind === 'song' ? 'song' : undefined;
    const item: PlaylistItem = {
      id: itemId,
      songId,
      title: asString(raw.title, 200, songId).trim() || songId,
    };
    if (kind) item.kind = kind;
    if (kind === 'scripture') {
      const refStr = asString(raw.scriptureRef, 120).trim();
      if (refStr) item.scriptureRef = refStr;
      if (typeof raw.translationId === 'string' && raw.translationId.trim()) {
        item.translationId = validateIdString(raw.translationId, 'translation ID');
      }
    }
    return item;
  });

  const now = new Date().toISOString();
  return {
    id,
    name,
    items,
    createdAt: asString(value.createdAt, 64, now) || now,
    updatedAt: now,
  };
}

function validateLanguagePack(raw: unknown): LanguagePack | null {
  if (!isRecord(raw)) return null;
  const code = sanitizeLangCode(asString(raw.code, 16, ''));
  const label = asString(raw.label, 60).trim();
  if (!code || !label) return null;
  return {
    code,
    label,
    nativeLabel: asString(raw.nativeLabel, 60, label).trim() || label,
    fontFamily: asString(raw.fontFamily, 200, '"Noto Sans", sans-serif').trim() || '"Noto Sans", sans-serif',
    isDefault: asBoolean(raw.isDefault, false),
  };
}

function validateSongGroup(raw: unknown, idx: number): SongGroup | null {
  if (!isRecord(raw)) return null;
  const name = asString(raw.name, 40).trim();
  if (!name) return null;
  const id = asString(raw.id, 50).trim().replace(/[^a-zA-Z0-9_-]/g, '') || `group-${idx + 1}`;
  return {
    id,
    name,
    hotkey: asString(raw.hotkey, 8).trim().slice(0, 1).toUpperCase(),
    color: asSafeColor(raw.color, '#4B89DC'),
    type: normalizeSectionType(asString(raw.type, 32, 'verse')),
  };
}

function validateOutputConfig(raw: unknown, idx: number): OutputConfig | null {
  if (!isRecord(raw)) return null;
  const id = asString(raw.id, 60).trim().replace(/[^a-zA-Z0-9_-]/g, '') || `output-${idx + 1}`;
  const name = asString(raw.name, 60).trim() || `Output ${idx + 1}`;
  const catRaw = asString(raw.category, 16, 'AUDIENCE').toUpperCase();
  const category: OutputCategory =
    catRaw === 'STREAM' || catRaw === 'STAGE' ? catRaw : 'AUDIENCE';
  const displayRaw = raw.displayId;
  const displayId = typeof displayRaw === 'string' && displayRaw.trim() ? displayRaw.trim().slice(0, 100) : null;
  const languages = Array.isArray(raw.languages)
    ? Array.from(new Set(raw.languages.map((l) => sanitizeLangCode(asString(l, 16))).filter(Boolean)))
    : ['en'];

  const rawTemplateId =
    typeof raw.templateId === 'string' && raw.templateId.trim()
      ? raw.templateId.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 60)
      : null;

  return {
    id,
    name,
    category,
    enabled: asBoolean(raw.enabled, true),
    blanked: asBoolean(raw.blanked, false),
    displayId,
    languages,
    showChords: asBoolean(raw.showChords, false),
    fontScale: asNumber(raw.fontScale, 0.5, 2.0, 1.0),
    backgroundColor: asSafeColor(raw.backgroundColor, '#0D0D10'),
    textAlign: raw.textAlign === 'left' ? 'left' : 'center',
    templateId: rawTemplateId,
  };
}

export function validateSettingsPatch(
  current: AppSettings,
  patch: unknown,
  options?: { allowPinHash?: boolean; allowStreamToken?: boolean; allowRemotePinHash?: boolean; allowMcpToken?: boolean },
): AppSettings {
  if (!isRecord(patch)) {
    throw new Error('Settings update must be an object.');
  }
  const next: AppSettings = { ...current };

  if (Array.isArray(patch.languages)) {
    const validated = patch.languages.map(validateLanguagePack).filter((l): l is LanguagePack => l !== null);
    if (validated.length > 0) {
      // Deduplicate by code
      const seen = new Set<string>();
      next.languages = validated.filter((l) => {
        if (seen.has(l.code)) return false;
        seen.add(l.code);
        return true;
      });
    }
  }

  if (Array.isArray(patch.groups)) {
    const validated = patch.groups.map(validateSongGroup).filter((g): g is SongGroup => g !== null);
    if (validated.length > 0) {
      next.groups = validated.slice(0, 60);
    }
  }

  if (Array.isArray(patch.outputs)) {
    const validated = patch.outputs.map(validateOutputConfig).filter((o): o is OutputConfig => o !== null);
    if (validated.length > 0) {
      next.outputs = validated.slice(0, 16);
    }
  }

  if (typeof patch.autoBackupEnabled === 'boolean') {
    next.autoBackupEnabled = patch.autoBackupEnabled;
  }
  if (typeof patch.maxBackups === 'number') {
    next.maxBackups = Math.round(asNumber(patch.maxBackups, 3, 50, 10));
  }
  if (typeof patch.defaultPreviewOutputId === 'string' && patch.defaultPreviewOutputId.trim()) {
    next.defaultPreviewOutputId = patch.defaultPreviewOutputId.trim().slice(0, 60);
  }
  if (typeof patch.leftRailCollapsed === 'boolean') {
    next.leftRailCollapsed = patch.leftRailCollapsed;
  }
  if (typeof patch.ipadServerPort === 'number' && Number.isFinite(patch.ipadServerPort)) {
    next.ipadServerPort = Math.round(asNumber(patch.ipadServerPort, 1024, 65535, DEFAULT_IPAD_PORT));
  }
  if (patch.defaultLyricTransition !== undefined) {
    next.defaultLyricTransition = validateTransitionSettings(
      patch.defaultLyricTransition,
      current.defaultLyricTransition,
    );
  }
  if (patch.defaultMediaTransition !== undefined) {
    next.defaultMediaTransition = validateTransitionSettings(
      patch.defaultMediaTransition,
      current.defaultMediaTransition,
    );
  }
  if (patch.transitionFavorites !== undefined) {
    next.transitionFavorites = validateTransitionFavorites(patch.transitionFavorites);
  }
  if (typeof patch.mediaTrayCollapsed === 'boolean') {
    next.mediaTrayCollapsed = patch.mediaTrayCollapsed;
  }
  if (typeof patch.mediaCardSize === 'number' && Number.isFinite(patch.mediaCardSize)) {
    next.mediaCardSize = Math.round(asNumber(patch.mediaCardSize, 120, 240, 160));
  }
  if (patch.lowerThird !== undefined) {
    next.lowerThird = validateLowerThirdConfig(patch.lowerThird, current.lowerThird);
  }
  if (patch.speakerCards !== undefined) {
    next.speakerCards = validateSpeakerCards(patch.speakerCards);
  }
  if (patch.streamServer !== undefined) {
    next.streamServer = validateStreamServerSettings(patch.streamServer, current.streamServer, {
      allowToken: options?.allowStreamToken === true,
    });
  }
  if (patch.audio !== undefined) {
    next.audio = validateAudioRoutingSettings(patch.audio, current.audio);
  }
  if (typeof patch.remoteServerPort === 'number' && Number.isFinite(patch.remoteServerPort)) {
    next.remoteServerPort = Math.round(asNumber(patch.remoteServerPort, 1024, 65535, DEFAULT_REMOTE_PORT));
  }
  if (patch.shortcuts !== undefined) {
    next.shortcuts = validateKeyboardShortcuts(patch.shortcuts);
  }
  if (typeof patch.onboardingCompleted === 'boolean') {
    next.onboardingCompleted = patch.onboardingCompleted;
  }
  if (typeof patch.autoDownloadUpdates === 'boolean') {
    next.autoDownloadUpdates = patch.autoDownloadUpdates;
  }
  if (patch.mcp !== undefined && isRecord(patch.mcp)) {
    const curMcp = current.mcp ?? { enabled: false, port: DEFAULT_MCP_PORT, token: '' };
    const nextPort =
      typeof patch.mcp.port === 'number' && Number.isFinite(patch.mcp.port)
        ? Math.round(asNumber(patch.mcp.port, 1024, 65535, DEFAULT_MCP_PORT))
        : curMcp.port;
    const nextToken =
      options?.allowMcpToken && typeof patch.mcp.token === 'string'
        ? patch.mcp.token.trim().slice(0, 128)
        : curMcp.token;
    next.mcp = {
      enabled: typeof patch.mcp.enabled === 'boolean' ? patch.mcp.enabled : curMcp.enabled,
      port: nextPort,
      token: nextToken,
    };
  }
  // Only accept a valid scrypt `salt:hash` when loading settings.json; renderer patches strip this explicitly.
  if (options?.allowPinHash && (patch.ipadPinHash === null || isValidStoredPinHash(patch.ipadPinHash))) {
    next.ipadPinHash = patch.ipadPinHash;
  }
  if (options?.allowRemotePinHash && (patch.remotePinHash === null || isValidStoredPinHash(patch.remotePinHash))) {
    next.remotePinHash = patch.remotePinHash;
  }

  return next;
}

export function validatePort(value: unknown, fallback = DEFAULT_IPAD_PORT): number {
  if (value === undefined || value === null || value === '') return fallback;
  const num = typeof value === 'string' ? Number(value.trim()) : value;
  if (typeof num !== 'number' || !Number.isInteger(num) || num < 1024 || num > 65535) {
    throw new Error('Port must be a whole number between 1024 and 65535.');
  }
  return num;
}

export function validateBindHost(value: unknown, fallback = '0.0.0.0'): string {
  if (typeof value !== 'string' || !value.trim()) return fallback;
  const host = value.trim();
  if (host === '0.0.0.0' || host === '127.0.0.1') return host;
  // Allow strict IPv4 literals only
  const parts = host.split('.');
  if (parts.length !== 4) {
    throw new Error('Invalid network interface address.');
  }
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) throw new Error('Invalid network interface address.');
    const n = Number(part);
    if (n < 0 || n > 255) throw new Error('Invalid network interface address.');
  }
  return host;
}

export function validateExportScope(value: unknown): IpadOfflineScope {
  if (value === 'current-song' || value === 'active-playlist' || value === 'full-library') {
    return value;
  }
  return 'full-library';
}

function validateBackgroundMediaState(raw: unknown): MediaBackgroundState | null {
  if (raw === null || raw === undefined) return null;
  if (!isRecord(raw)) return null;
  const kind = raw.kind === 'gradient' || raw.kind === 'image' || raw.kind === 'video' ? raw.kind : null;
  if (!kind) return null;
  const itemId = asString(raw.itemId, 80).trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (!itemId) return null;

  let gradientCss: string | undefined;
  let url: string | undefined;
  if (kind === 'gradient') {
    if (!isSafeGradientCss(raw.gradientCss)) return null;
    gradientCss = raw.gradientCss.trim();
  } else {
    if (!isSafeCdmediaUrl(raw.url)) return null;
    url = raw.url;
  }

  const trimStartSec = Number(asNumber(raw.trimStartSec, 0, 86400, 0).toFixed(2));
  let trimEndSec: number | null = null;
  if (typeof raw.trimEndSec === 'number' && Number.isFinite(raw.trimEndSec) && raw.trimEndSec > trimStartSec) {
    trimEndSec = Number(asNumber(raw.trimEndSec, 0, 86400, 0).toFixed(2));
  }

  return {
    itemId,
    name: asString(raw.name, 120, 'Background').trim() || 'Background',
    kind,
    ...(gradientCss ? { gradientCss } : {}),
    ...(url ? { url } : {}),
    scaling: validateMediaScaling(raw.scaling, 'cover'),
    playback: validateMediaPlayback(raw.playback, 'loop'),
    volume: Number(asNumber(raw.volume, 0, 1, 0).toFixed(2)),
    muted: asBoolean(raw.muted, true),
    playbackRate: Number(asNumber(raw.playbackRate, 0.5, 2.0, 1).toFixed(2)),
    trimStartSec,
    trimEndSec,
    revision: Math.max(0, Math.round(asNumber(raw.revision, 0, 1_000_000_000, 0))),
  };
}

function validateSongSlideInput(raw: unknown): LiveState['slide'] {
  if (!isRecord(raw)) return null;
  const lyricsByLang: Record<string, string> = {};
  if (isRecord(raw.lyricsByLang)) {
    for (const [k, v] of Object.entries(raw.lyricsByLang)) {
      lyricsByLang[sanitizeLangCode(k)] = asString(v, 20000, '');
    }
  }
  const slide: NonNullable<LiveState['slide']> = {
    slideKey: asString(raw.slideKey, 100, '0:v1'),
    index: asNumber(raw.index, 0, 500, 0),
    sectionId: sanitizeSectionId(asString(raw.sectionId, 40, 'v1')),
    type: normalizeSectionType(asString(raw.type, 32, 'verse')),
    label: asString(raw.label, 80, ''),
    lyricsByLang,
  };
  if (typeof raw.reference === 'string' && raw.reference.trim()) {
    slide.reference = raw.reference.trim().slice(0, 160);
  }
  if (isRecord(raw.presentationMeta)) {
    slide.presentationMeta = {
      deckId: asString(raw.presentationMeta.deckId, 80, ''),
      deckTitle: asString(raw.presentationMeta.deckTitle, 200, ''),
      slideTitle: asString(raw.presentationMeta.slideTitle, 300, ''),
      backgroundColor: asSafeColor(raw.presentationMeta.backgroundColor, '#0D0D10'),
      textColor: asSafeColor(raw.presentationMeta.textColor, '#FDF7E8'),
      backgroundMediaUrl: isSafeCdmediaUrl(raw.presentationMeta.backgroundMediaUrl)
        ? (raw.presentationMeta.backgroundMediaUrl as string)
        : null,
      showOnStream: asBoolean(raw.presentationMeta.showOnStream, false),
    };
  }
  return slide;
}

export function validateLiveStateInput(value: unknown): LiveState {
  if (!isRecord(value)) {
    throw new Error('Live state must be an object.');
  }
  const cleared = asBoolean(value.cleared, true);
  const songId = typeof value.songId === 'string' && value.songId.trim() ? value.songId.trim().slice(0, 100) : null;
  const activeSlideIndex =
    typeof value.activeSlideIndex === 'number' && Number.isInteger(value.activeSlideIndex) && value.activeSlideIndex >= 0
      ? value.activeSlideIndex
      : null;

  const slide = !cleared ? validateSongSlideInput(value.slide) : null;
  const nextSlide = !cleared && value.nextSlide ? validateSongSlideInput(value.nextSlide) : null;

  const backgroundMedia = validateBackgroundMediaState(value.backgroundMedia);
  const lyricTransition =
    value.lyricTransition !== undefined ? validateTransitionSettings(value.lyricTransition) : undefined;
  const mediaTransition =
    value.mediaTransition !== undefined ? validateTransitionSettings(value.mediaTransition) : undefined;
  const songTemplateId =
    typeof value.songTemplateId === 'string' && value.songTemplateId.trim()
      ? value.songTemplateId.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 60)
      : null;
  const studio = validateLiveStudioSnapshot(value.studio);

  return {
    songId,
    songTitle: asString(value.songTitle, 200, ''),
    playlistId: typeof value.playlistId === 'string' && value.playlistId.trim() ? value.playlistId.trim().slice(0, 100) : null,
    playlistItemId: typeof value.playlistItemId === 'string' && value.playlistItemId.trim() ? value.playlistItemId.trim().slice(0, 100) : null,
    activeSlideIndex: cleared ? null : activeSlideIndex,
    totalSlides: asNumber(value.totalSlides, 0, 500, 0),
    slide: cleared ? null : slide,
    nextSlide: cleared ? null : nextSlide,
    cleared,
    backgroundMedia,
    ...(lyricTransition ? { lyricTransition } : {}),
    ...(mediaTransition ? { mediaTransition } : {}),
    songTemplateId,
    ...(studio ? { studio } : {}),
    updatedAt: Date.now(),
  };
}

export function validateStageStudioInput(value: unknown): StageStudioState {
  if (!isRecord(value)) {
    throw new Error('Stage studio state must be an object.');
  }
  return validateStageStudioState(value);
}

export function validateTemplateInput(value: unknown): SlideTemplate {
  return validateSlideTemplate(value, { allowBuiltInFlag: false });
}

export function validateMediaPlaylistName(value: unknown): string {
  const name = asString(value, 80).trim();
  if (!name) {
    throw new Error('Please enter a playlist name.');
  }
  return name;
}

export function validateBibleLicenceType(value: unknown): BibleLicenceType {
  if (value === 'public-domain' || value === 'open-licence' || value === 'personal-licensed') {
    return value;
  }
  throw new Error('Please choose a valid Bible licence type (Public Domain, Open Licence, or Personal/Church Licensed).');
}

/**
 * Strictly enforces backend licence confirmation before any Bible file can be imported.
 * Never trusts client-side validation alone.
 */
export function validateBibleImportInput(value: unknown): BibleImportRequest {
  if (!isRecord(value)) {
    throw new Error('Bible import request must be an object.');
  }
  if (value.licenceConfirmed !== true) {
    throw new Error(
      'Import rejected: you must explicitly confirm you have the licence or legal right to use this Bible translation.',
    );
  }
  const licenceType = validateBibleLicenceType(value.licenceType);
  const licenceNote = asString(value.licenceNote, 1000).trim();
  if (!licenceNote) {
    throw new Error('Import rejected: please provide a licence or copyright note before importing.');
  }
  const filePath = asString(value.filePath, 1000).trim();
  if (!filePath || filePath.includes('\0')) {
    throw new Error('Invalid Bible file path.');
  }
  const name = asString(value.name, 160).trim();
  if (!name) {
    throw new Error('Please enter a name for this Bible translation.');
  }
  const abbreviation = asString(value.abbreviation, 16).trim().toUpperCase();
  if (!abbreviation) {
    throw new Error('Please enter a short abbreviation (e.g. KJV, WEB, TB).');
  }
  const language = sanitizeLangCode(asString(value.language, 16, 'en'));
  const description = typeof value.description === 'string' ? value.description.trim().slice(0, 600) : undefined;

  return {
    filePath,
    name,
    abbreviation,
    language,
    licenceType,
    licenceNote,
    licenceConfirmed: true,
    ...(description ? { description } : {}),
  };
}

export function validateBibleSearchOptions(value: unknown): BibleSearchOptions {
  if (!isRecord(value)) return {};
  const opts: BibleSearchOptions = {};
  if (typeof value.translationId === 'string' && value.translationId.trim()) {
    opts.translationId = validateIdString(value.translationId, 'translation ID');
  }
  if (typeof value.bookCode === 'string' && value.bookCode.trim()) {
    const normalized = normalizeBibleBookCode(value.bookCode);
    if (normalized) opts.bookCode = normalized;
  }
  if (typeof value.limit === 'number' && Number.isFinite(value.limit)) {
    opts.limit = Math.round(asNumber(value.limit, 1, 200, 100));
  }
  return opts;
}

export function validateBibleLookupInput(value: unknown): { ref: string; translationIds: string[] } {
  if (!isRecord(value)) {
    throw new Error('Bible lookup payload must be an object.');
  }
  const ref = asString(value.ref, 120).trim();
  if (!ref) {
    throw new Error('Please enter a Bible reference (e.g. John 3:16).');
  }
  const rawIds = Array.isArray(value.translationIds) ? value.translationIds : [];
  const translationIds = Array.from(
    new Set(
      rawIds
        .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
        .map((id) => validateIdString(id, 'translation ID')),
    ),
  ).slice(0, 10);
  if (translationIds.length === 0) {
    throw new Error('Please select at least one Bible translation.');
  }
  return { ref, translationIds };
}

export function validateAudioBufferImport(payload: unknown): {
  filename: string;
  bytes: Uint8Array;
} {
  if (!isRecord(payload)) {
    throw new Error('Audio upload payload must be an object.');
  }
  const rawName = asString(payload.filename, 200).trim();
  if (!rawName || rawName.includes('\0')) {
    throw new Error('Invalid audio filename.');
  }
  const baseName = path.basename(rawName);
  const ext = path.extname(baseName).toLowerCase();
  if (!isAllowedAudioExtension(ext)) {
    throw new Error(`Unsupported audio file type "${ext || 'unknown'}".`);
  }

  const rawBytes = payload.bytes;
  let bytes: Uint8Array;
  if (rawBytes instanceof Uint8Array) {
    bytes = rawBytes;
  } else if (rawBytes instanceof ArrayBuffer) {
    bytes = new Uint8Array(rawBytes);
  } else {
    throw new Error('Audio bytes must be a Uint8Array or ArrayBuffer.');
  }

  if (bytes.byteLength <= 0) {
    throw new Error('Audio file is empty.');
  }
  if (bytes.byteLength > MAX_AUDIO_FILE_BYTES) {
    throw new Error(
      `Audio file exceeds the 250 MB safety limit (${Math.round(bytes.byteLength / (1024 * 1024))} MB).`,
    );
  }

  return { filename: baseName, bytes };
}

export function validateAudioTrackIdList(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    throw new Error('Track IDs must be an array.');
  }
  return raw
    .slice(0, 500)
    .map((item) => validateIdString(item, 'audio track ID'));
}

export function validateActiveSpeakerCardInput(raw: unknown): ActiveSpeakerCardState | null {
  if (raw === null || raw === undefined) return null;
  return validateActiveSpeakerCard(raw);
}

export function validatePresentationInput(raw: unknown): PresentationDeck {
  return validatePresentationDeck(raw);
}

export function validateMediaBufferImport(payload: unknown): {
  filename: string;
  bytes: Uint8Array;
} {
  if (!isRecord(payload)) {
    throw new Error('Media upload payload must be an object.');
  }
  const rawName = asString(payload.filename, 200).trim();
  if (!rawName || rawName.includes('\0')) {
    throw new Error('Invalid media filename.');
  }
  const baseName = path.basename(rawName);
  const rawBytes = payload.bytes;
  let bytes: Uint8Array;
  if (rawBytes instanceof Uint8Array) {
    bytes = rawBytes;
  } else if (rawBytes instanceof ArrayBuffer) {
    bytes = new Uint8Array(rawBytes);
  } else {
    throw new Error('Media bytes must be a Uint8Array or ArrayBuffer.');
  }
  if (bytes.byteLength <= 0) {
    throw new Error('Rendered media file is empty.');
  }
  if (bytes.byteLength > 250 * 1024 * 1024) {
    throw new Error('Rendered media file exceeds 250 MB safety limit.');
  }
  return { filename: baseName, bytes };
}
