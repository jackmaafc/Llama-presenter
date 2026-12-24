import {
  defaultSectionLabel,
  normalizeSectionType,
  normalizeText,
  sanitizeSectionId,
  sectionTypePrefix,
  slugifySongId,
  stripChords,
} from './chordpro';
import type { SectionType, Song, SongSection } from './types';

interface HeadingMatch {
  type: SectionType;
  label: string;
}

const HEADING_REGEX =
  /^\s*[\[(]?\s*(verse|v|chorus|c|refrain|pre[\s-]*chorus|prechorus|bridge|b|tag|intro|interlude|vamp|turnaround|ending|outro|blank)(?:\s*(\d+))?\s*[:\-–—.]?\s*[\])]?\s*$/i;

/** Detects section heading lines like "Verse 1:", "[Chorus]", "Pre-Chorus", "Bridge 2". */
export function parseSectionHeading(line: string): HeadingMatch | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 40) return null;
  const match = HEADING_REGEX.exec(trimmed);
  if (!match) return null;

  const type = normalizeSectionType(match[1]);
  const num = match[2] ? parseInt(match[2], 10) : undefined;
  return {
    type,
    label: defaultSectionLabel(type, num),
  };
}

/** Normalizes lyrics for duplicate-section (repeated chorus) detection. */
function lyricFingerprint(text: string): string {
  return normalizeText(stripChords(text))
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** Generates a unique section ID not currently present in `existingIds`. */
export function generateUniqueSectionId(type: SectionType, existingIds: Iterable<string>): string {
  const used = new Set<string>(Array.from(existingIds));
  const prefix = sectionTypePrefix(type);
  let num = 1;
  while (used.has(`${prefix}${num}`)) {
    num += 1;
  }
  return `${prefix}${num}`;
}

export interface QuickImportOptions {
  title?: string;
  primaryLang?: string;
  artist?: string;
  copyright?: string;
  key?: string;
  tempo?: string;
}

/**
 * Splits raw pasted lyrics into structured ChordPro sections with fixed IDs
 * and repeated-chorus detection (automatically referencing the same ID in `sectionOrder`).
 */
export function splitRawLyricsToSong(rawText: string, options: QuickImportOptions = {}): Song {
  const primaryLang = options.primaryLang || 'en';
  const normalized = normalizeText(rawText).trim();
  const lines = normalized ? normalized.split('\n') : [];

  const blocks: Array<{ heading: HeadingMatch | null; lines: string[] }> = [];
  let current: { heading: HeadingMatch | null; lines: string[] } = { heading: null, lines: [] };

  const flushCurrent = () => {
    const trimmedLines = [...current.lines];
    while (trimmedLines.length > 0 && trimmedLines[0].trim() === '') trimmedLines.shift();
    while (trimmedLines.length > 0 && trimmedLines[trimmedLines.length - 1].trim() === '') {
      trimmedLines.pop();
    }
    if (trimmedLines.length > 0 || current.heading !== null) {
      blocks.push({ heading: current.heading, lines: trimmedLines });
    }
    current = { heading: null, lines: [] };
  };

  for (const line of lines) {
    const heading = parseSectionHeading(line);
    if (heading) {
      if (current.lines.some((l) => l.trim() !== '') || current.heading !== null) {
        flushCurrent();
      }
      current.heading = heading;
      continue;
    }

    if (line.trim() === '') {
      if (current.lines.some((l) => l.trim() !== '')) {
        flushCurrent();
      }
      continue;
    }

    current.lines.push(line);
  }
  flushCurrent();

  const sections: SongSection[] = [];
  const sectionOrder: string[] = [];
  const fingerprintToId = new Map<string, string>();
  const usedIds = new Set<string>();
  const typeCounts = new Map<SectionType, number>();

  for (const block of blocks) {
    const bodyText = block.lines.join('\n').trim();
    const fp = lyricFingerprint(bodyText);

    // Repeated block detection: if identical lyrics appear again, reuse exact fixed section ID
    if (fp && fingerprintToId.has(fp)) {
      const existingId = fingerprintToId.get(fp)!;
      sectionOrder.push(existingId);
      continue;
    }

    const type: SectionType = block.heading?.type ?? 'verse';
    const count = (typeCounts.get(type) ?? 0) + 1;
    typeCounts.set(type, count);

    const secId = generateUniqueSectionId(type, usedIds);
    usedIds.add(secId);

    const label = block.heading?.label ?? defaultSectionLabel(type, count);
    sections.push({
      id: secId,
      type,
      label,
      defaultLang: primaryLang,
      lyricsByLang: { [primaryLang]: bodyText },
    });

    if (fp) {
      fingerprintToId.set(fp, secId);
    }
    sectionOrder.push(secId);
  }

  // Fallback if user pasted nothing yet
  if (sections.length === 0) {
    sections.push({
      id: 'v1',
      type: 'verse',
      label: 'Verse 1',
      defaultLang: primaryLang,
      lyricsByLang: { [primaryLang]: '' },
    });
    sectionOrder.push('v1');
  }

  const guessedTitle =
    options.title?.trim() ||
    (sections[0].lyricsByLang[primaryLang]?.split('\n')[0]
      ? stripChords(sections[0].lyricsByLang[primaryLang].split('\n')[0])
          .replace(/[^\p{L}\p{N}\s'-]/gu, '')
          .trim()
          .slice(0, 48)
      : '') ||
    'Untitled Song';

  const id = slugifySongId(guessedTitle);

  return {
    id,
    filename: `${id}.cho`,
    title: guessedTitle,
    altTitles: [],
    artist: options.artist?.trim() || '',
    copyright: options.copyright?.trim() || '',
    key: options.key?.trim() || '',
    tempo: options.tempo?.trim() || '',
    sectionOrder,
    notes: '',
    primaryLang,
    sections,
    updatedAt: new Date().toISOString(),
  };
}

/** Moves a section up (`-1`) or down (`+1`) inside `song.sections` and syncs simple arrangements. */
export function moveSection(song: Song, index: number, direction: -1 | 1): Song {
  const target = index + direction;
  if (index < 0 || index >= song.sections.length || target < 0 || target >= song.sections.length) {
    return song;
  }
  const sections = [...song.sections];
  const [moved] = sections.splice(index, 1);
  sections.splice(target, 0, moved);

  // If sectionOrder is currently a 1:1 permutation of the section list (no repeated choruses),
  // keep it synchronized so slide cards immediately reflect the Move Up/Down button.
  const prevIds = song.sections.map((s) => s.id);
  const isSimpleOrder =
    song.sectionOrder.length === prevIds.length &&
    song.sectionOrder.every((id, i) => id === prevIds[i]);
  const sectionOrder = isSimpleOrder ? sections.map((s) => s.id) : song.sectionOrder;

  return { ...song, sections, sectionOrder };
}

/** Splits a section at the given line index into two sections with unique fixed IDs. */
export function splitSectionAtLine(
  song: Song,
  sectionIndex: number,
  lang: string,
  lineIndex: number,
): Song {
  const section = song.sections[sectionIndex];
  if (!section) return song;

  const text = normalizeText(section.lyricsByLang[lang] || '');
  const lines = text.split('\n');
  if (lineIndex <= 0 || lineIndex >= lines.length) return song;

  const partA = lines.slice(0, lineIndex).join('\n').trimEnd();
  const partB = lines.slice(lineIndex).join('\n').trimStart();
  const newId = generateUniqueSectionId(section.type, song.sections.map((s) => s.id));

  const first: SongSection = {
    ...section,
    lyricsByLang: { ...section.lyricsByLang, [lang]: partA },
  };
  const second: SongSection = {
    id: newId,
    type: section.type,
    label: `${section.label} (b)`,
    defaultLang: section.defaultLang,
    lyricsByLang: { [lang]: partB },
  };

  const sections = [...song.sections];
  sections.splice(sectionIndex, 1, first, second);

  // Insert the newly split section right after every occurrence of the original ID in sectionOrder
  const sectionOrder: string[] = [];
  for (const orderId of song.sectionOrder) {
    sectionOrder.push(orderId);
    if (orderId === section.id) {
      sectionOrder.push(newId);
    }
  }

  return { ...song, sections, sectionOrder };
}

/** Merges section at `sectionIndex` with the next section, preserving all languages. */
export function mergeSectionWithNext(song: Song, sectionIndex: number): Song {
  if (sectionIndex < 0 || sectionIndex >= song.sections.length - 1) return song;
  const first = song.sections[sectionIndex];
  const second = song.sections[sectionIndex + 1];

  const allLangs = new Set<string>([
    ...Object.keys(first.lyricsByLang),
    ...Object.keys(second.lyricsByLang),
  ]);
  const mergedLyrics: Record<string, string> = {};
  for (const lang of allLangs) {
    const a = (first.lyricsByLang[lang] || '').trimEnd();
    const b = (second.lyricsByLang[lang] || '').trimStart();
    if (a && b) mergedLyrics[lang] = `${a}\n${b}`;
    else mergedLyrics[lang] = a || b;
  }

  const merged: SongSection = {
    ...first,
    lyricsByLang: mergedLyrics,
  };

  const sections = [...song.sections];
  sections.splice(sectionIndex, 2, merged);

  // Remove orphaned references to `second.id` (and collapse immediate duplicate `first.id` -> `first.id`)
  const sectionOrder: string[] = [];
  for (const orderId of song.sectionOrder) {
    if (orderId === second.id) {
      if (sectionOrder[sectionOrder.length - 1] !== first.id) {
        sectionOrder.push(first.id);
      }
      continue;
    }
    sectionOrder.push(orderId);
  }

  return { ...song, sections, sectionOrder };
}

/** Duplicates a section with a fresh fixed ID directly below it. */
export function duplicateSection(song: Song, sectionIndex: number): Song {
  const original = song.sections[sectionIndex];
  if (!original) return song;
  const newId = generateUniqueSectionId(original.type, song.sections.map((s) => s.id));
  const copy: SongSection = {
    id: newId,
    type: original.type,
    label: `${original.label} Copy`,
    defaultLang: original.defaultLang,
    lyricsByLang: { ...original.lyricsByLang },
  };
  const sections = [...song.sections];
  sections.splice(sectionIndex + 1, 0, copy);
  const firstOrderIdx = song.sectionOrder.indexOf(original.id);
  const sectionOrder = [...song.sectionOrder];
  if (firstOrderIdx !== -1) {
    sectionOrder.splice(firstOrderIdx + 1, 0, newId);
  } else {
    sectionOrder.push(newId);
  }
  return { ...song, sections, sectionOrder };
}

/** Deletes a section (keeping at least 1 section so a song is never completely empty). */
export function deleteSection(song: Song, sectionIndex: number): Song {
  if (song.sections.length <= 1 || sectionIndex < 0 || sectionIndex >= song.sections.length) {
    return song;
  }
  const removed = song.sections[sectionIndex];
  const sections = song.sections.filter((_, idx) => idx !== sectionIndex);
  const sectionOrder = song.sectionOrder.filter((id) => id !== removed.id);
  return {
    ...song,
    sections,
    sectionOrder: sectionOrder.length > 0 ? sectionOrder : [sections[0].id],
  };
}

/** Parses a space- or comma-separated arrangement string keeping only valid section IDs. */
export function parseSectionOrderInput(raw: string, validSectionIds: string[]): string[] {
  const validSet = new Set(validSectionIds);
  const tokens = raw
    .split(/[\s,]+/)
    .map((t) => sanitizeSectionId(t, ''))
    .filter((t) => t && validSet.has(t));
  return tokens;
}
