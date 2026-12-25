import { SECTION_TYPES } from './defaults';
import {
  parseTransitionDirective,
  serializeTransitionDirective,
  type TransitionSettings,
} from './transitions';
import type { ParsedChordLine, SectionType, Song, SongSection, SongSlide } from './types';

const VALID_SECTION_TYPE_SET = new Set<string>(SECTION_TYPES);

/** Normalizes any string to Unicode NFC and Unix newlines. */
export function normalizeText(input: string): string {
  return input.replace(/\r\n?/g, '\n').normalize('NFC');
}

/**
 * Generates a safe, filesystem-friendly song ID (no spaces, slashes, dots, or OS-reserved chars).
 * Works cleanly across Windows and macOS.
 */
export function slugifySongId(title: string, fallbackSeed = 'song'): string {
  const normalized = normalizeText(title).trim().toLowerCase();
  const ascii = normalized
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);

  if (ascii.length >= 2) {
    // Avoid Windows reserved device names
    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(ascii)) {
      return `${ascii}-song`;
    }
    return ascii;
  }

  // Fallback for purely non-Latin titles (Tamil/Malayalam/Hindi)
  let hash = 0;
  const source = normalized || fallbackSeed;
  for (let i = 0; i < source.length; i += 1) {
    hash = (hash * 31 + source.charCodeAt(i)) >>> 0;
  }
  return `song-${hash.toString(36).slice(0, 8)}`;
}

/** Maps a free-form type string to a canonical SectionType. */
export function normalizeSectionType(rawType: string): SectionType {
  const cleaned = rawType.trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (cleaned === 'prechorus' || cleaned === 'pre') return 'prechorus';
  if (VALID_SECTION_TYPE_SET.has(cleaned)) {
    return cleaned as SectionType;
  }
  if (cleaned === 'c' || cleaned === 'refrain') return 'chorus';
  if (cleaned === 'v') return 'verse';
  if (cleaned === 'b') return 'bridge';
  if (cleaned === 't') return 'tag';
  if (cleaned === 'i') return 'intro';
  if (cleaned === 'o') return 'outro';
  return 'verse';
}

/** Returns short prefix used when generating fixed section IDs (e.g. v1, c1, b1). */
export function sectionTypePrefix(type: SectionType): string {
  switch (type) {
    case 'verse':
      return 'v';
    case 'chorus':
      return 'c';
    case 'prechorus':
      return 'p';
    case 'bridge':
      return 'b';
    case 'tag':
      return 't';
    case 'intro':
      return 'i';
    case 'interlude':
      return 'n';
    case 'vamp':
      return 'm';
    case 'turnaround':
      return 'u';
    case 'ending':
      return 'e';
    case 'outro':
      return 'o';
    case 'blank':
      return 'x';
  }
}

/** Default readable label for a section type and optional number. */
export function defaultSectionLabel(type: SectionType, number?: number): string {
  const base: Record<SectionType, string> = {
    verse: 'Verse',
    chorus: 'Chorus',
    prechorus: 'PreChorus',
    bridge: 'Bridge',
    tag: 'Tag',
    intro: 'Intro',
    interlude: 'Interlude',
    vamp: 'Vamp',
    turnaround: 'Turnaround',
    ending: 'Ending',
    outro: 'Outro',
    blank: 'Blank',
  };
  return number && number > 0 ? `${base[type]} ${number}` : base[type];
}

/** Escapes attribute values inside ChordPro section headers. */
function escapeAttrValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\}/g, '');
}

/** Escapes directive single-line values so newlines and closing braces cannot break parsing. */
function escapeDirectiveValue(value: string): string {
  return normalizeText(value)
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/\}/g, '\\}');
}

/** Unescapes directive single-line values. */
function unescapeDirectiveValue(value: string): string {
  let out = '';
  for (let i = 0; i < value.length; i += 1) {
    const ch = value[i];
    if (ch === '\\' && i + 1 < value.length) {
      const next = value[i + 1];
      if (next === 'n') {
        out += '\n';
        i += 1;
        continue;
      }
      if (next === '}' || next === '"' || next === '\\') {
        out += next;
        i += 1;
        continue;
      }
    }
    out += ch;
  }
  return out;
}

/** Parses attributes like `id=v1 lang=ta label="Verse 1"` inside a start_of_* directive. */
function parseAttributes(attrString: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const regex = /([a-zA-Z_][a-zA-Z0-9_-]*)\s*=\s*(?:"((?:\\.|[^"\\])*)"|([^\s}]+))/g;
  let match: RegExpExecArray | null = null;
  while ((match = regex.exec(attrString)) !== null) {
    const key = match[1].toLowerCase();
    const rawVal = match[2] !== undefined ? match[2] : match[3];
    attrs[key] = unescapeDirectiveValue(rawVal);
  }
  return attrs;
}

/** Strips ChordPro inline chords like [G], [Am7], [D/F#] while cleaning extra double spaces. */
export function stripChords(text: string): string {
  const normalized = normalizeText(text);
  return normalized
    .split('\n')
    .map((line) => line.replace(/\[[^\]]+\]/g, '').replace(/[ \t]{2,}/g, ' ').trimEnd())
    .join('\n');
}

/** Checks whether text contains any inline ChordPro chord markers `[...]`. */
export function hasInlineChords(text: string): boolean {
  return /\[[A-G][^\]]*\]/.test(text);
}

/**
 * Splits a single ChordPro lyric line into `{ chord, text }` segments
 * so stage/editor views can display chords aligned cleanly above lyrics.
 */
export function parseChordLine(line: string): ParsedChordLine {
  const normalized = normalizeText(line);
  const regex = /\[([^\]]+)\]/g;
  const segments: ParsedChordLine['segments'] = [];
  let lastIndex = 0;
  let pendingChord: string | null = null;
  let hasChords = false;
  let match: RegExpExecArray | null = null;

  while ((match = regex.exec(normalized)) !== null) {
    const textBefore = normalized.slice(lastIndex, match.index);
    if (textBefore.length > 0 || pendingChord !== null) {
      segments.push({ chord: pendingChord, text: textBefore });
    }
    pendingChord = match[1].trim();
    hasChords = true;
    lastIndex = regex.lastIndex;
  }

  const trailingText = normalized.slice(lastIndex);
  if (trailingText.length > 0 || pendingChord !== null) {
    segments.push({ chord: pendingChord, text: trailingText });
  }

  if (segments.length === 0) {
    segments.push({ chord: null, text: '' });
  }

  return { segments, hasChords };
}

/**
 * Sanitizes a section ID to safe characters (lowercase letters, numbers, underscore, hyphen).
 */
export function sanitizeSectionId(rawId: string, fallback = 'v1'): string {
  const cleaned = rawId
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return cleaned || fallback;
}

/** Sanitizes a language code (e.g. "en", "ta", "ml", "hi", "te-IN"). */
export function sanitizeLangCode(rawCode: string): string {
  const cleaned = rawCode
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '')
    .slice(0, 12);
  return cleaned || 'en';
}

/** Splits a single directive line into key + value respecting escaped `}` braces. */
function parseDirectiveLine(line: string): { key: string; value: string } | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return null;
  const inner = trimmed.slice(1, -1);
  const colonIdx = inner.indexOf(':');
  if (colonIdx === -1) {
    return { key: inner.trim().toLowerCase(), value: '' };
  }
  const key = inner.slice(0, colonIdx).trim().toLowerCase();
  const value = inner.slice(colonIdx + 1).trim();
  return { key, value };
}

/** Parses a UTF-8 ChordPro `.cho` file string into a structured `Song`. */
export function parseChordPro(content: string, filename = 'untitled.cho', updatedAt = new Date().toISOString()): Song {
  const text = normalizeText(content);
  const lines = text.split('\n');
  const id = filename.replace(/\.cho$/i, '') || 'untitled';

  let title = '';
  const altTitles: string[] = [];
  let artist = '';
  let copyright = '';
  let key = '';
  let tempo = '';
  let sectionOrder: string[] = [];
  let notes = '';
  let primaryLang = 'en';
  let templateId: string | undefined;
  let transition: TransitionSettings | null = null;

  const sections: SongSection[] = [];
  const sectionById = new Map<string, SongSection>();
  const typeCounters = new Map<SectionType, number>();

  let currentBlock: {
    id: string;
    type: SectionType;
    label: string;
    lang: string;
    lines: string[];
  } | null = null;

  const looseLines: string[] = [];

  const nextAutoId = (type: SectionType): string => {
    const count = (typeCounters.get(type) ?? 0) + 1;
    typeCounters.set(type, count);
    const prefix = sectionTypePrefix(type);
    let candidate = `${prefix}${count}`;
    let bump = count;
    while (sectionById.has(candidate)) {
      bump += 1;
      candidate = `${prefix}${bump}`;
    }
    return candidate;
  };

  const commitBlock = () => {
    if (!currentBlock) return;
    const lyrics = currentBlock.lines.join('\n').replace(/\n+$/, '');
    const lang = sanitizeLangCode(currentBlock.lang);
    const existing = sectionById.get(currentBlock.id);
    if (existing) {
      // Attach translation or additional lines to the exact same fixed section ID
      if (!existing.lyricsByLang[lang]) {
        existing.lyricsByLang[lang] = lyrics;
      } else if (lyrics) {
        existing.lyricsByLang[lang] = `${existing.lyricsByLang[lang]}\n${lyrics}`;
      }
      if (!existing.label && currentBlock.label) {
        existing.label = currentBlock.label;
      }
    } else {
      const section: SongSection = {
        id: currentBlock.id,
        type: currentBlock.type,
        label: currentBlock.label || defaultSectionLabel(currentBlock.type),
        defaultLang: lang,
        lyricsByLang: { [lang]: lyrics },
      };
      sections.push(section);
      sectionById.set(section.id, section);
    }
    currentBlock = null;
  };

  for (const rawLine of lines) {
    const directive = parseDirectiveLine(rawLine);

    if (directive) {
      const { key: dirKey, value: dirVal } = directive;

      if (dirKey.startsWith('start_of_') || dirKey === 'sov' || dirKey === 'soc' || dirKey === 'sob') {
        commitBlock();
        let rawType = dirKey.replace(/^start_of_/, '');
        if (dirKey === 'sov') rawType = 'verse';
        if (dirKey === 'soc') rawType = 'chorus';
        if (dirKey === 'sob') rawType = 'bridge';

        const type = normalizeSectionType(rawType);
        const attrs = parseAttributes(dirVal);
        const secId = attrs.id ? sanitizeSectionId(attrs.id) : nextAutoId(type);
        const lang = attrs.lang ? sanitizeLangCode(attrs.lang) : primaryLang;
        const existingSection = sectionById.get(secId);

        let label = attrs.label || existingSection?.label || '';
        if (!existingSection) {
          const nextNum = (typeCounters.get(type) ?? 0) + 1;
          // If attrs.id was supplied, advance typeCounters so subsequent sections get sequential numbers
          if (attrs.id) {
            typeCounters.set(type, nextNum);
          }
          if (!label) {
            const idNumMatch = /(\d+)$/.exec(secId);
            const fallbackNum = idNumMatch ? parseInt(idNumMatch[1], 10) : (typeCounters.get(type) ?? 1);
            label = defaultSectionLabel(type, fallbackNum);
          }
        }

        currentBlock = {
          id: secId,
          type,
          label,
          lang,
          lines: [],
        };
        continue;
      }

      if (dirKey.startsWith('end_of_') || dirKey === 'eov' || dirKey === 'eoc' || dirKey === 'eob') {
        commitBlock();
        continue;
      }

      // Only handle metadata directives outside blocks
      if (!currentBlock) {
        switch (dirKey) {
          case 'title':
          case 't':
            title = unescapeDirectiveValue(dirVal);
            break;
          case 'x_alt_title':
          case 'subtitle':
          case 'st':
            if (dirVal.trim()) {
              altTitles.push(unescapeDirectiveValue(dirVal));
            }
            break;
          case 'artist':
          case 'author':
            artist = unescapeDirectiveValue(dirVal);
            break;
          case 'copyright':
            copyright = unescapeDirectiveValue(dirVal);
            break;
          case 'key':
            key = unescapeDirectiveValue(dirVal);
            break;
          case 'tempo':
            tempo = unescapeDirectiveValue(dirVal);
            break;
          case 'x_lang':
          case 'language':
            primaryLang = sanitizeLangCode(unescapeDirectiveValue(dirVal));
            break;
          case 'x_section_order':
            sectionOrder = unescapeDirectiveValue(dirVal)
              .split(/[\s,]+/)
              .map((s) => sanitizeSectionId(s, ''))
              .filter(Boolean);
            break;
          case 'x_notes':
            notes = notes
              ? `${notes}\n${unescapeDirectiveValue(dirVal)}`
              : unescapeDirectiveValue(dirVal);
            break;
          case 'x_template': {
            const cleanTpl = unescapeDirectiveValue(dirVal)
              .trim()
              .toLowerCase()
              .replace(/[^a-z0-9_-]/g, '')
              .slice(0, 60);
            if (cleanTpl) templateId = cleanTpl;
            break;
          }
          case 'x_transition': {
            const parsedTr = parseTransitionDirective(unescapeDirectiveValue(dirVal));
            if (parsedTr) transition = parsedTr;
            break;
          }
          default:
            break;
        }
        continue;
      }

      // Inside a section block, skip explicit ChordPro comment directives, keep any other {...} lyric text
      if (dirKey === 'comment' || dirKey === 'c' || dirKey === 'ci' || dirKey === 'cb') {
        continue;
      }
    }

    if (currentBlock) {
      currentBlock.lines.push(rawLine);
    } else if (rawLine.trim() !== '') {
      // Skip comment lines starting with # outside blocks
      if (!rawLine.trim().startsWith('#')) {
        looseLines.push(rawLine);
      }
    } else if (looseLines.length > 0 && looseLines[looseLines.length - 1] !== '') {
      looseLines.push('');
    }
  }

  commitBlock();

  // If a plain ChordPro file had lyrics without start_of_* blocks, wrap them into verse sections
  if (sections.length === 0 && looseLines.length > 0) {
    const stanzas = looseLines.join('\n').trim().split(/\n{2,}/);
    stanzas.forEach((stanza, idx) => {
      const secId = `v${idx + 1}`;
      sections.push({
        id: secId,
        type: 'verse',
        label: `Verse ${idx + 1}`,
        defaultLang: primaryLang,
        lyricsByLang: { [primaryLang]: stanza.trim() },
      });
    });
  }

  const validIds = new Set(sections.map((s) => s.id));
  const cleanOrder = sectionOrder.filter((secId) => validIds.has(secId));
  const finalOrder = cleanOrder.length > 0 ? cleanOrder : sections.map((s) => s.id);

  return {
    id,
    filename: filename.endsWith('.cho') ? filename : `${id}.cho`,
    title: title || id,
    altTitles,
    artist,
    copyright,
    key,
    tempo,
    sectionOrder: finalOrder,
    notes,
    primaryLang,
    ...(templateId ? { templateId } : {}),
    ...(transition ? { transition } : {}),
    sections,
    updatedAt,
  };
}

/** Serializes a `Song` into a clean, human-readable UTF-8 ChordPro `.cho` file. */
export function serializeChordPro(song: Song): string {
  const lines: string[] = [];

  lines.push(`{title: ${escapeDirectiveValue(song.title || 'Untitled Song')}}`);
  for (const alt of song.altTitles) {
    if (alt.trim()) {
      lines.push(`{x_alt_title: ${escapeDirectiveValue(alt.trim())}}`);
    }
  }
  if (song.artist.trim()) {
    lines.push(`{artist: ${escapeDirectiveValue(song.artist.trim())}}`);
  }
  if (song.copyright.trim()) {
    lines.push(`{copyright: ${escapeDirectiveValue(song.copyright.trim())}}`);
  }
  if (song.key.trim()) {
    lines.push(`{key: ${escapeDirectiveValue(song.key.trim())}}`);
  }
  if (song.tempo.trim()) {
    lines.push(`{tempo: ${escapeDirectiveValue(song.tempo.trim())}}`);
  }
  if (song.primaryLang && song.primaryLang !== 'en') {
    lines.push(`{x_lang: ${sanitizeLangCode(song.primaryLang)}}`);
  }
  if (song.sectionOrder.length > 0) {
    lines.push(`{x_section_order: ${song.sectionOrder.map((id) => sanitizeSectionId(id)).join(' ')}}`);
  }
  if (song.notes.trim()) {
    lines.push(`{x_notes: ${escapeDirectiveValue(song.notes.trim())}}`);
  }
  if (song.templateId && song.templateId.trim()) {
    const cleanTpl = song.templateId.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 60);
    if (cleanTpl) {
      lines.push(`{x_template: ${cleanTpl}}`);
    }
  }
  if (song.transition) {
    lines.push(`{x_transition: ${serializeTransitionDirective(song.transition)}}`);
  }

  for (const section of song.sections) {
    const type = normalizeSectionType(section.type);
    const secId = sanitizeSectionId(section.id);
    const label = escapeAttrValue(section.label || defaultSectionLabel(type));
    const baseLang = sanitizeLangCode(section.defaultLang || song.primaryLang || 'en');

    const langKeys = Object.keys(section.lyricsByLang);
    const orderedLangs = [
      baseLang,
      ...langKeys.filter((l) => l !== baseLang).sort(),
    ];

    let wrotePrimary = false;
    for (const lang of orderedLangs) {
      const rawLyrics = section.lyricsByLang[lang];
      // Always emit the primary section block (even if blank section); skip empty extra translations
      if (rawLyrics === undefined) continue;
      if (lang !== baseLang && rawLyrics.trim() === '') continue;

      const isPrimary: boolean = !wrotePrimary && lang === baseLang;
      wrotePrimary = wrotePrimary || isPrimary;

      const normalizedLyrics = normalizeText(rawLyrics).replace(/\n+$/, '');
      const headerAttrs =
        isPrimary && lang === 'en'
          ? `id=${secId} label="${label}"`
          : `id=${secId} lang=${sanitizeLangCode(lang)} label="${label}"`;

      lines.push('');
      lines.push(`{start_of_${type}: ${headerAttrs}}`);
      if (normalizedLyrics.length > 0) {
        lines.push(normalizedLyrics);
      }
      lines.push(`{end_of_${type}}`);
    }

    if (!wrotePrimary) {
      const headerAttrs =
        baseLang === 'en'
          ? `id=${secId} label="${label}"`
          : `id=${secId} lang=${baseLang} label="${label}"`;
      lines.push('');
      lines.push(`{start_of_${type}: ${headerAttrs}}`);
      lines.push(`{end_of_${type}}`);
    }
  }

  return lines.join('\n') + '\n';
}

/** Collects all unique language codes that have non-empty lyrics in a song. */
export function getSongLanguages(song: Song): string[] {
  const langs = new Set<string>();
  for (const section of song.sections) {
    for (const [lang, text] of Object.entries(section.lyricsByLang)) {
      if (text && text.trim().length > 0) {
        langs.add(sanitizeLangCode(lang));
      }
    }
  }
  if (langs.size === 0) {
    langs.add(sanitizeLangCode(song.primaryLang || 'en'));
  }
  return Array.from(langs);
}

/** Expands a song's `sectionOrder` into ordered slides ready for the grid and projector. */
export function expandSongSlides(song: Song): SongSlide[] {
  const byId = new Map<string, SongSection>();
  for (const section of song.sections) {
    byId.set(section.id, section);
  }

  const order = song.sectionOrder.length > 0 ? song.sectionOrder : song.sections.map((s) => s.id);
  const slides: SongSlide[] = [];

  order.forEach((secId, index) => {
    const section = byId.get(secId);
    if (!section) return;
    slides.push({
      slideKey: `${index}:${section.id}`,
      index,
      sectionId: section.id,
      type: section.type,
      label: section.label,
      lyricsByLang: { ...section.lyricsByLang },
    });
  });

  // Fallback if sectionOrder pointed to removed IDs
  if (slides.length === 0 && song.sections.length > 0) {
    song.sections.forEach((section, index) => {
      slides.push({
        slideKey: `${index}:${section.id}`,
        index,
        sectionId: section.id,
        type: section.type,
        label: section.label,
        lyricsByLang: { ...section.lyricsByLang },
      });
    });
  }

  return slides;
}
