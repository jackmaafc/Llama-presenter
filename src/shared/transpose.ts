/**
 * Shared Chord Transposer for ChurchDesk (Phase 2).
 * Transposes individual chord symbols and inline ChordPro `[Chord]` markers
 * without altering any lyric text (including Tamil, Malayalam, Hindi UTF-8 strings).
 */

const SHARP_NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
const FLAT_NOTES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

const NOTE_TO_SEMITONE: Record<string, number> = {
  C: 0,
  'B#': 0,
  'C#': 1,
  Db: 1,
  D: 2,
  'D#': 3,
  Eb: 3,
  E: 4,
  Fb: 4,
  F: 5,
  'E#': 5,
  'F#': 6,
  Gb: 6,
  G: 7,
  'G#': 8,
  Ab: 8,
  A: 9,
  'A#': 10,
  Bb: 10,
  B: 11,
  Cb: 11,
};

const FLAT_KEYS = new Set(['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Dm', 'Gm', 'Cm', 'Fm', 'Bbm', 'Ebm']);

/** Normalizes Unicode accidental symbols (♭, ♯) to ASCII b / # for parsing. */
function normalizeAccidentals(raw: string): string {
  return raw.replace(/♭/g, 'b').replace(/♯/g, '#');
}

/**
 * Normalizes semitone shift into the canonical `-12..+12` range (preserving sign),
 * then computes modulo-12 pitch class shift.
 */
export function clampSemitones(semitones: number): number {
  if (!Number.isFinite(semitones)) return 0;
  return Math.max(-12, Math.min(12, Math.round(semitones)));
}

/** Suggests whether flat spelling is conventional for a given key signature. */
export function detectPreferFlats(keySignature?: string): boolean {
  if (!keySignature) return false;
  const cleaned = normalizeAccidentals(keySignature.trim());
  if (!cleaned) return false;
  if (FLAT_KEYS.has(cleaned)) return true;
  const match = /^([A-G][b#]?)(m)?/.exec(cleaned);
  if (!match) return false;
  const key = `${match[1]}${match[2] ?? ''}`;
  return FLAT_KEYS.has(key);
}

export interface TransposeOptions {
  /** Use flats (Db, Eb, Gb, Ab, Bb) instead of sharps (C#, D#, F#, G#, A#). */
  preferFlats?: boolean;
  /** Optional musical notation symbol for flats/sharps in output (default ASCII `b`/`#`). */
  unicodeAccidentals?: boolean;
}

function formatPitch(pitchClass: number, preferFlats: boolean, unicodeAccidentals: boolean): string {
  const idx = ((pitchClass % 12) + 12) % 12;
  const raw = preferFlats ? FLAT_NOTES[idx] : SHARP_NOTES[idx];
  if (!unicodeAccidentals) return raw;
  return raw.replace(/b/g, '♭').replace(/#/g, '♯');
}

/** Transposes a single note root (e.g. "F#", "Bb", "C") by semitones. */
function transposeNote(note: string, semitones: number, preferFlats: boolean, unicodeAccidentals: boolean): string | null {
  const norm = normalizeAccidentals(note);
  const pc = NOTE_TO_SEMITONE[norm];
  if (pc === undefined) return null;
  return formatPitch(pc + semitones, preferFlats, unicodeAccidentals);
}

/**
 * Matches a single valid chord token:
 * - Group 1: Root note ([A-G] + optional #/b)
 * - Group 2: Chord quality/extensions (m, maj7, sus4, add9, dim, aug, 7, 9, 11, 13, (b5), #11, etc.)
 * - Group 3: Optional slash bass note (e.g. F# in D/F#)
 */
const CHORD_TOKEN_RE = /^([A-G][#b]?)((?:6\/9|maj|min|m|M|dim|aug|sus|add|no|alt|o|ø|°|\+|-|\d|\([^)]*\)|[#b]\d+)*)(?:\/([A-G][#b]?))?$/;

/**
 * Transposes an individual chord symbol (e.g. `G`, `Am7`, `D/F#`, `Bbmaj7`, `Csus4`, `Ebadd9`).
 * Non-chord tokens (like `N.C.`, `|`, `Intro`, or free text) are returned unchanged.
 */
export function transposeChord(
  chord: string,
  semitones: number,
  options: TransposeOptions = {},
): string {
  const trimmed = chord.trim();
  if (!trimmed) return chord;

  const shift = clampSemitones(semitones);
  const preferFlats = Boolean(options.preferFlats);
  const unicodeAccidentals = Boolean(options.unicodeAccidentals);

  // Preserve non-chord markers
  if (/^(n\.?c\.?|tacet|hold|break|rest)$/i.test(trimmed)) {
    return chord;
  }

  const leading = chord.slice(0, chord.length - chord.trimStart().length);
  const trailing = chord.slice(chord.trimEnd().length);
  const normalized = normalizeAccidentals(trimmed);

  // Handle "no-change" enharmonic toggle when shift === 0
  const match = CHORD_TOKEN_RE.exec(normalized);
  if (!match) {
    return chord;
  }

  const [, root, suffix = '', bass] = match;
  const transposedRoot = transposeNote(root, shift, preferFlats, unicodeAccidentals);
  if (!transposedRoot) return chord;

  let result = `${transposedRoot}${suffix}`;
  if (bass) {
    const transposedBass = transposeNote(bass, shift, preferFlats, unicodeAccidentals);
    if (!transposedBass) return chord;
    result += `/${transposedBass}`;
  }

  return `${leading}${result}${trailing}`;
}

/**
 * Transposes a song key string (e.g. `G`, `Am`, `Bb`, `F#m`).
 */
export function transposeKey(
  key: string,
  semitones: number,
  options: TransposeOptions = {},
): string {
  if (!key || !key.trim()) return key;
  return transposeChord(key, semitones, options);
}

/**
 * Transposes all inline ChordPro `[Chord]` markers in a string while keeping
 * every non-chord character (including Tamil, Malayalam, Hindi UTF-8) byte-for-byte identical.
 */
export function transposeChordPro(
  text: string,
  semitones: number,
  options: TransposeOptions = {},
): string {
  if (!text) return text;
  const shift = clampSemitones(semitones);
  // Still allow enharmonic spelling conversion when shift is 0 if text has chords
  return text.replace(/\[([^\]]+)\]/g, (full, inner: string) => {
    const transposed = transposeChord(inner, shift, options);
    return transposed === inner ? full : `[${transposed}]`;
  });
}
