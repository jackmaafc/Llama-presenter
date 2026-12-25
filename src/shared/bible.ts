export type BibleLicenceType = 'public-domain' | 'open-licence' | 'personal-licensed';

export type BibleFormat = 'zefania' | 'osis' | 'opensong' | 'usfm' | 'json';

export interface BibleBookMeta {
  /** 1-based canonical order (1 = Genesis .. 66 = Revelation) */
  order: number;
  /** Canonical OSIS/USFM 3-letter code ('GEN'..'REV') */
  code: string;
  /** Canonical full English name */
  name: string;
  testament: 'OT' | 'NT';
  chapterCount: number;
  /** Common OSIS identifiers & English abbreviations (lowercased, punctuation ignored when matching) */
  abbreviations: string[];
}

export interface BibleVerseRef {
  bookCode: string;
  chapter: number;
  verse: number;
}

export interface BiblePassageRef {
  bookCode: string;
  bookName: string;
  chapter: number;
  startVerse: number;
  endVerse: number;
  isWholeChapter: boolean;
  displayRef: string;
}

export interface BibleBook {
  code: string;
  name: string;
  /** Map of chapter number string (e.g. "3") -> verse number string (e.g. "16") -> normalized UTF-8 verse text */
  chapters: Record<string, Record<string, string>>;
}

export interface BibleTranslation {
  id: string;
  name: string;
  abbreviation: string;
  language: string;
  licenceType: BibleLicenceType;
  licenceNote: string;
  licenceConfirmed: boolean;
  sourceFormat: BibleFormat;
  description?: string;
  isSample?: boolean;
  books: BibleBook[];
  importedAt: string;
}

export interface BibleTranslationSummary {
  id: string;
  name: string;
  abbreviation: string;
  language: string;
  licenceType: BibleLicenceType;
  licenceNote: string;
  licenceConfirmed: boolean;
  sourceFormat: BibleFormat;
  description?: string;
  isSample?: boolean;
  bookCount: number;
  chapterCount: number;
  verseCount: number;
  availableBooks: string[];
  importedAt: string;
}

export interface BibleVerseCard {
  /** Unique card key, e.g. "JHN.3.16" or "JHN.3.16-17" when merged */
  key: string;
  bookCode: string;
  bookName: string;
  chapter: number;
  startVerse: number;
  endVerse: number;
  /** Human-readable reference e.g. "John 3:16" or "John 3:16-17" */
  reference: string;
  /** Synchronized verse text keyed by language code (e.g. en, ta, ml, hi) */
  textByLang: Record<string, string>;
  /** Synchronized verse text keyed by translation ID */
  textByTranslationId: Record<string, string>;
  /** Individual verses kept inside this card so Split restores exact alignment */
  parts?: Array<{
    verse: number;
    textByLang: Record<string, string>;
    textByTranslationId: Record<string, string>;
  }>;
}

export interface BiblePassage {
  ref: BiblePassageRef;
  primaryTranslationId: string;
  primaryAbbreviation: string;
  primaryLanguage: string;
  secondaryTranslationIds: string[];
  /** Canonical ordered list of verse cards synchronized by book+chapter+verse */
  cards: BibleVerseCard[];
}

export interface BibleSearchHit {
  translationId: string;
  translationAbbreviation: string;
  language: string;
  bookCode: string;
  bookName: string;
  chapter: number;
  verse: number;
  reference: string;
  text: string;
}

export interface BibleSearchOptions {
  translationId?: string;
  bookCode?: string;
  limit?: number;
}

export interface BibleFilePreview {
  filePath: string;
  filename: string;
  fileSizeBytes: number;
  detectedFormat: BibleFormat;
  inferredName: string;
  inferredAbbreviation: string;
  inferredLanguage: string;
  licenceHint: string;
  bookCount: number;
  chapterCount: number;
  verseCount: number;
  sampleRef: string;
  sampleText: string;
  warnings: string[];
}

export interface BibleImportRequest {
  filePath: string;
  name: string;
  abbreviation: string;
  language: string;
  licenceType: BibleLicenceType;
  licenceNote: string;
  licenceConfirmed: boolean;
  description?: string;
}

export const BIBLE_SEARCH_LIMIT_DEFAULT = 100;
export const BIBLE_SEARCH_LIMIT_MAX = 200;

/**
 * Complete 66-book Protestant canonical table with OSIS/USFM codes,
 * full English names, chapter counts, and common abbreviations.
 */
export const BIBLE_BOOKS: BibleBookMeta[] = [
  // Old Testament (39)
  { order: 1, code: 'GEN', name: 'Genesis', testament: 'OT', chapterCount: 50, abbreviations: ['gen', 'ge', 'gn', 'genesis'] },
  { order: 2, code: 'EXO', name: 'Exodus', testament: 'OT', chapterCount: 40, abbreviations: ['exo', 'exod', 'ex', 'exodus'] },
  { order: 3, code: 'LEV', name: 'Leviticus', testament: 'OT', chapterCount: 27, abbreviations: ['lev', 'le', 'lv', 'leviticus'] },
  { order: 4, code: 'NUM', name: 'Numbers', testament: 'OT', chapterCount: 36, abbreviations: ['num', 'nu', 'nm', 'nb', 'numbers'] },
  { order: 5, code: 'DEU', name: 'Deuteronomy', testament: 'OT', chapterCount: 34, abbreviations: ['deu', 'deut', 'dt', 'deuteronomy'] },
  { order: 6, code: 'JOS', name: 'Joshua', testament: 'OT', chapterCount: 24, abbreviations: ['jos', 'josh', 'jsh', 'joshua'] },
  { order: 7, code: 'JDG', name: 'Judges', testament: 'OT', chapterCount: 21, abbreviations: ['jdg', 'judg', 'jg', 'jdgs', 'judges'] },
  { order: 8, code: 'RUT', name: 'Ruth', testament: 'OT', chapterCount: 4, abbreviations: ['rut', 'ruth', 'rth', 'ru'] },
  { order: 9, code: '1SA', name: '1 Samuel', testament: 'OT', chapterCount: 31, abbreviations: ['1sa', '1sam', '1sm', '1samuel', 'isam', 'isamuel', 'firstsamuel'] },
  { order: 10, code: '2SA', name: '2 Samuel', testament: 'OT', chapterCount: 24, abbreviations: ['2sa', '2sam', '2sm', '2samuel', 'iisam', 'iisamuel', 'secondsamuel'] },
  { order: 11, code: '1KI', name: '1 Kings', testament: 'OT', chapterCount: 22, abbreviations: ['1ki', '1kgs', '1kg', '1kings', '1king', 'ikgs', 'ikings'] },
  { order: 12, code: '2KI', name: '2 Kings', testament: 'OT', chapterCount: 25, abbreviations: ['2ki', '2kgs', '2kg', '2kings', '2king', 'iikgs', 'iikings'] },
  { order: 13, code: '1CH', name: '1 Chronicles', testament: 'OT', chapterCount: 29, abbreviations: ['1ch', '1chr', '1chron', '1chronicles', 'ichr', 'ichron'] },
  { order: 14, code: '2CH', name: '2 Chronicles', testament: 'OT', chapterCount: 36, abbreviations: ['2ch', '2chr', '2chron', '2chronicles', 'iichr', 'iichron'] },
  { order: 15, code: 'EZR', name: 'Ezra', testament: 'OT', chapterCount: 10, abbreviations: ['ezr', 'ezra', 'ez'] },
  { order: 16, code: 'NEH', name: 'Nehemiah', testament: 'OT', chapterCount: 13, abbreviations: ['neh', 'ne', 'nehemiah'] },
  { order: 17, code: 'EST', name: 'Esther', testament: 'OT', chapterCount: 10, abbreviations: ['est', 'esth', 'es', 'esther'] },
  { order: 18, code: 'JOB', name: 'Job', testament: 'OT', chapterCount: 42, abbreviations: ['job', 'jb'] },
  { order: 19, code: 'PSA', name: 'Psalms', testament: 'OT', chapterCount: 150, abbreviations: ['psa', 'ps', 'pslm', 'psm', 'psalm', 'psalms'] },
  { order: 20, code: 'PRO', name: 'Proverbs', testament: 'OT', chapterCount: 31, abbreviations: ['pro', 'prov', 'pr', 'prv', 'proverb', 'proverbs'] },
  { order: 21, code: 'ECC', name: 'Ecclesiastes', testament: 'OT', chapterCount: 12, abbreviations: ['ecc', 'eccl', 'eccles', 'ec', 'qoh', 'ecclesiastes'] },
  { order: 22, code: 'SNG', name: 'Song of Solomon', testament: 'OT', chapterCount: 8, abbreviations: ['sng', 'song', 'sos', 'so', 'cant', 'canticles', 'songofsolomon', 'songofsongs'] },
  { order: 23, code: 'ISA', name: 'Isaiah', testament: 'OT', chapterCount: 66, abbreviations: ['isa', 'is', 'isaiah'] },
  { order: 24, code: 'JER', name: 'Jeremiah', testament: 'OT', chapterCount: 52, abbreviations: ['jer', 'je', 'jr', 'jeremiah'] },
  { order: 25, code: 'LAM', name: 'Lamentations', testament: 'OT', chapterCount: 5, abbreviations: ['lam', 'la', 'lamentations'] },
  { order: 26, code: 'EZK', name: 'Ezekiel', testament: 'OT', chapterCount: 48, abbreviations: ['ezk', 'ezek', 'eze', 'ezekiel'] },
  { order: 27, code: 'DAN', name: 'Daniel', testament: 'OT', chapterCount: 12, abbreviations: ['dan', 'da', 'dn', 'daniel'] },
  { order: 28, code: 'HOS', name: 'Hosea', testament: 'OT', chapterCount: 14, abbreviations: ['hos', 'ho', 'hosea'] },
  { order: 29, code: 'JOL', name: 'Joel', testament: 'OT', chapterCount: 3, abbreviations: ['jol', 'joel', 'jl'] },
  { order: 30, code: 'AMO', name: 'Amos', testament: 'OT', chapterCount: 9, abbreviations: ['amo', 'amos', 'am'] },
  { order: 31, code: 'OBA', name: 'Obadiah', testament: 'OT', chapterCount: 1, abbreviations: ['oba', 'obad', 'ob', 'obadiah'] },
  { order: 32, code: 'JON', name: 'Jonah', testament: 'OT', chapterCount: 4, abbreviations: ['jon', 'jonah', 'jnh'] },
  { order: 33, code: 'MIC', name: 'Micah', testament: 'OT', chapterCount: 7, abbreviations: ['mic', 'micah', 'mc'] },
  { order: 34, code: 'NAM', name: 'Nahum', testament: 'OT', chapterCount: 3, abbreviations: ['nam', 'nah', 'na', 'nahum'] },
  { order: 35, code: 'HAB', name: 'Habakkuk', testament: 'OT', chapterCount: 3, abbreviations: ['hab', 'hb', 'habakkuk'] },
  { order: 36, code: 'ZEP', name: 'Zephaniah', testament: 'OT', chapterCount: 3, abbreviations: ['zep', 'zeph', 'zp', 'zephaniah'] },
  { order: 37, code: 'HAG', name: 'Haggai', testament: 'OT', chapterCount: 2, abbreviations: ['hag', 'hg', 'haggai'] },
  { order: 38, code: 'ZEC', name: 'Zechariah', testament: 'OT', chapterCount: 14, abbreviations: ['zec', 'zech', 'zc', 'zechariah'] },
  { order: 39, code: 'MAL', name: 'Malachi', testament: 'OT', chapterCount: 4, abbreviations: ['mal', 'ml', 'malachi'] },
  // New Testament (27)
  { order: 40, code: 'MAT', name: 'Matthew', testament: 'NT', chapterCount: 28, abbreviations: ['mat', 'matt', 'mt', 'matthew'] },
  { order: 41, code: 'MRK', name: 'Mark', testament: 'NT', chapterCount: 16, abbreviations: ['mrk', 'mark', 'mk', 'mr'] },
  { order: 42, code: 'LUK', name: 'Luke', testament: 'NT', chapterCount: 24, abbreviations: ['luk', 'luke', 'lk'] },
  { order: 43, code: 'JHN', name: 'John', testament: 'NT', chapterCount: 21, abbreviations: ['jhn', 'john', 'jn', 'joh'] },
  { order: 44, code: 'ACT', name: 'Acts', testament: 'NT', chapterCount: 28, abbreviations: ['act', 'acts', 'ac'] },
  { order: 45, code: 'ROM', name: 'Romans', testament: 'NT', chapterCount: 16, abbreviations: ['rom', 'ro', 'rm', 'romans'] },
  { order: 46, code: '1CO', name: '1 Corinthians', testament: 'NT', chapterCount: 16, abbreviations: ['1co', '1cor', '1corinthians', 'icor', 'icorinthians'] },
  { order: 47, code: '2CO', name: '2 Corinthians', testament: 'NT', chapterCount: 13, abbreviations: ['2co', '2cor', '2corinthians', 'iicor', 'iicorinthians'] },
  { order: 48, code: 'GAL', name: 'Galatians', testament: 'NT', chapterCount: 6, abbreviations: ['gal', 'ga', 'galatians'] },
  { order: 49, code: 'EPH', name: 'Ephesians', testament: 'NT', chapterCount: 6, abbreviations: ['eph', 'ep', 'ephesians'] },
  { order: 50, code: 'PHP', name: 'Philippians', testament: 'NT', chapterCount: 4, abbreviations: ['php', 'phil', 'pp', 'philippians'] },
  { order: 51, code: 'COL', name: 'Colossians', testament: 'NT', chapterCount: 4, abbreviations: ['col', 'co', 'colossians'] },
  { order: 52, code: '1TH', name: '1 Thessalonians', testament: 'NT', chapterCount: 5, abbreviations: ['1th', '1thes', '1thess', '1thessalonians', 'ithes', 'ithess'] },
  { order: 53, code: '2TH', name: '2 Thessalonians', testament: 'NT', chapterCount: 3, abbreviations: ['2th', '2thes', '2thess', '2thessalonians', 'iithes', 'iithess'] },
  { order: 54, code: '1TI', name: '1 Timothy', testament: 'NT', chapterCount: 6, abbreviations: ['1ti', '1tim', '1tm', '1timothy', 'itim', 'itimothy'] },
  { order: 55, code: '2TI', name: '2 Timothy', testament: 'NT', chapterCount: 4, abbreviations: ['2ti', '2tim', '2tm', '2timothy', 'iitim', 'iitimothy'] },
  { order: 56, code: 'TIT', name: 'Titus', testament: 'NT', chapterCount: 3, abbreviations: ['tit', 'ti', 'titus'] },
  { order: 57, code: 'PHM', name: 'Philemon', testament: 'NT', chapterCount: 1, abbreviations: ['phm', 'phlm', 'philemon', 'pm'] },
  { order: 58, code: 'HEB', name: 'Hebrews', testament: 'NT', chapterCount: 13, abbreviations: ['heb', 'hebrews', 'he'] },
  { order: 59, code: 'JAS', name: 'James', testament: 'NT', chapterCount: 5, abbreviations: ['jas', 'james', 'jm', 'jam'] },
  { order: 60, code: '1PE', name: '1 Peter', testament: 'NT', chapterCount: 5, abbreviations: ['1pe', '1pet', '1pt', '1peter', 'ipet', 'ipeter'] },
  { order: 61, code: '2PE', name: '2 Peter', testament: 'NT', chapterCount: 3, abbreviations: ['2pe', '2pet', '2pt', '2peter', 'iipet', 'iipeter'] },
  { order: 62, code: '1JN', name: '1 John', testament: 'NT', chapterCount: 5, abbreviations: ['1jn', '1jhn', '1john', 'ijn', 'ijohn'] },
  { order: 63, code: '2JN', name: '2 John', testament: 'NT', chapterCount: 1, abbreviations: ['2jn', '2jhn', '2john', 'iijn', 'iijohn'] },
  { order: 64, code: '3JN', name: '3 John', testament: 'NT', chapterCount: 1, abbreviations: ['3jn', '3jhn', '3john', 'iiijn', 'iiijohn'] },
  { order: 65, code: 'JUD', name: 'Jude', testament: 'NT', chapterCount: 1, abbreviations: ['jud', 'jude', 'jd'] },
  { order: 66, code: 'REV', name: 'Revelation', testament: 'NT', chapterCount: 22, abbreviations: ['rev', 're', 'revelation', 'revelations', 'apoc', 'apocalypse'] },
];

const BOOK_BY_CODE = new Map<string, BibleBookMeta>();
const BOOK_BY_ORDER = new Map<number, BibleBookMeta>();
const BOOK_BY_ALIAS = new Map<string, BibleBookMeta>();

function normalizeAliasKey(raw: string): string {
  return raw
    .normalize('NFC')
    .toLowerCase()
    .trim()
    .replace(/^iii[\s.]+/, '3')
    .replace(/^ii[\s.]+/, '2')
    .replace(/^i[\s.]+/, '1')
    .replace(/\./g, '')
    .replace(/\s+/g, '')
    .replace(/^(iii)(?=[a-z])/, '3')
    .replace(/^(ii)(?=[a-z])/, '2')
    .replace(/^(i)(?=(sam|kgs|kg|chr|chron|cor|thes|thess|tim|pet|jn|jhn|john))/, '1');
}

for (const meta of BIBLE_BOOKS) {
  BOOK_BY_CODE.set(meta.code, meta);
  BOOK_BY_ORDER.set(meta.order, meta);
  BOOK_BY_ALIAS.set(normalizeAliasKey(meta.code), meta);
  BOOK_BY_ALIAS.set(normalizeAliasKey(meta.name), meta);
  for (const abbr of meta.abbreviations) {
    BOOK_BY_ALIAS.set(normalizeAliasKey(abbr), meta);
  }
}

export function getBookMetaByCode(code: string): BibleBookMeta | null {
  return BOOK_BY_CODE.get(code.trim().toUpperCase()) ?? null;
}

export function getBookMetaByOrder(order: number): BibleBookMeta | null {
  return BOOK_BY_ORDER.get(order) ?? null;
}

/**
 * Normalizes a book name, OSIS code, USFM code, common abbreviation, or 1-66 book number
 * into a canonical BibleBookMeta entry.
 */
export function resolveBibleBook(raw: string | number): BibleBookMeta | null {
  if (typeof raw === 'number') {
    return BOOK_BY_ORDER.get(raw) ?? null;
  }
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d+$/.test(trimmed)) {
    return BOOK_BY_ORDER.get(Number(trimmed)) ?? null;
  }
  const byCode = BOOK_BY_CODE.get(trimmed.toUpperCase());
  if (byCode) return byCode;
  const key = normalizeAliasKey(trimmed);
  return BOOK_BY_ALIAS.get(key) ?? null;
}

export function normalizeBibleBookCode(raw: string | number): string | null {
  return resolveBibleBook(raw)?.code ?? null;
}

export function formatBibleRefLabel(bookName: string, chapter: number, startVerse?: number, endVerse?: number): string {
  const displayName = bookName === 'Psalms' ? 'Psalm' : bookName;
  if (!startVerse) {
    return `${displayName} ${chapter}`;
  }
  if (!endVerse || endVerse === startVerse) {
    return `${displayName} ${chapter}:${startVerse}`;
  }
  return `${displayName} ${chapter}:${startVerse}-${endVerse}`;
}

/**
 * Parses human-typed Bible references:
 * - Single verse: "John 3:16", "jn 3:16", "1Cor 13:4"
 * - Ranges: "Romans 2:11-15", "Rom 8:28–39", "1 Cor 13:4-7"
 * - Whole chapters: "Psalm 23", "Jn 3", "1 Cor 13"
 * - Single-chapter book shorthand: "Jude 4" -> Jude 1:4
 */
export function parseBibleReference(input: string): BiblePassageRef | null {
  if (!input || typeof input !== 'string') return null;
  const cleaned = input
    .normalize('NFC')
    .trim()
    .replace(/[–—−]/g, '-')
    .replace(/\s+/g, ' ');
  if (!cleaned) return null;

  // Pattern: <book name (may start with 1/2/3/I/II/III)> <chapter>[:<startVerse>[-<endVerse>]]
  const match = /^([1-3I]{1,3}\s*\.?\s*[A-Za-z][A-Za-z.\s]*?|[A-Za-z][A-Za-z.\s]*?)\s*(\d{1,3})(?:\s*[:.]\s*(\d{1,3})(?:\s*-\s*(\d{1,3}))?)?$/.exec(cleaned);
  if (!match) return null;

  const bookPart = match[1].trim();
  const num1 = Number(match[2]);
  const num2 = match[3] ? Number(match[3]) : null;
  const num3 = match[4] ? Number(match[4]) : null;

  const meta = resolveBibleBook(bookPart);
  if (!meta) return null;
  if (!Number.isInteger(num1) || num1 < 1) return null;

  // Single-chapter book shorthand like "Jude 4" -> Jude 1:4
  if (num2 === null && meta.chapterCount === 1 && num1 > 1) {
    return {
      bookCode: meta.code,
      bookName: meta.name,
      chapter: 1,
      startVerse: num1,
      endVerse: num1,
      isWholeChapter: false,
      displayRef: formatBibleRefLabel(meta.name, 1, num1, num1),
    };
  }

  // Whole chapter (e.g. "Psalm 23", "Jn 3")
  if (num2 === null) {
    if (num1 > meta.chapterCount) return null;
    return {
      bookCode: meta.code,
      bookName: meta.name,
      chapter: num1,
      startVerse: 1,
      endVerse: 999,
      isWholeChapter: true,
      displayRef: formatBibleRefLabel(meta.name, num1),
    };
  }

  if (num1 > meta.chapterCount || num2 < 1) return null;

  let startVerse = num2;
  let endVerse = num3 ?? num2;
  if (endVerse < startVerse) {
    const tmp = startVerse;
    startVerse = endVerse;
    endVerse = tmp;
  }

  return {
    bookCode: meta.code,
    bookName: meta.name,
    chapter: num1,
    startVerse,
    endVerse,
    isWholeChapter: false,
    displayRef: formatBibleRefLabel(meta.name, num1, startVerse, endVerse),
  };
}

/** Counts books, chapters, and verses in a BibleTranslation. */
export function getBibleStats(translation: BibleTranslation): {
  bookCount: number;
  chapterCount: number;
  verseCount: number;
  availableBooks: string[];
} {
  let chapterCount = 0;
  let verseCount = 0;
  const availableBooks: string[] = [];

  for (const book of translation.books) {
    const chapKeys = Object.keys(book.chapters);
    if (chapKeys.length === 0) continue;
    availableBooks.push(book.code);
    for (const cKey of chapKeys) {
      const verses = book.chapters[cKey];
      const vCount = Object.keys(verses || {}).length;
      if (vCount > 0) {
        chapterCount += 1;
        verseCount += vCount;
      }
    }
  }

  return {
    bookCount: availableBooks.length,
    chapterCount,
    verseCount,
    availableBooks,
  };
}

export function toBibleSummary(translation: BibleTranslation): BibleTranslationSummary {
  const stats = getBibleStats(translation);
  return {
    id: translation.id,
    name: translation.name,
    abbreviation: translation.abbreviation,
    language: translation.language,
    licenceType: translation.licenceType,
    licenceNote: translation.licenceNote,
    licenceConfirmed: translation.licenceConfirmed,
    sourceFormat: translation.sourceFormat,
    description: translation.description,
    isSample: translation.isSample,
    bookCount: stats.bookCount,
    chapterCount: stats.chapterCount,
    verseCount: stats.verseCount,
    availableBooks: stats.availableBooks,
    importedAt: translation.importedAt,
  };
}

export function getChapterVerses(
  translation: BibleTranslation | null | undefined,
  bookCode: string,
  chapter: number,
): Record<string, string> {
  if (!translation) return {};
  const book = translation.books.find((b) => b.code === bookCode);
  if (!book) return {};
  return book.chapters[String(chapter)] ?? {};
}

export function getVerseText(
  translation: BibleTranslation | null | undefined,
  bookCode: string,
  chapter: number,
  verse: number,
): string {
  const verses = getChapterVerses(translation, bookCode, chapter);
  return verses[String(verse)] ?? '';
}

/**
 * Builds synchronized verse cards strictly aligned by (bookCode, chapter, verse)
 * across the primary translation and any optional secondary translations.
 * Verse N never drifts out of sync across languages even if one translation omits a verse.
 */
export function buildPassageCards(
  primaryTranslation: BibleTranslation,
  secondaryTranslations: BibleTranslation[],
  ref: BiblePassageRef,
): BiblePassage {
  const allTranslations = [
    primaryTranslation,
    ...secondaryTranslations.filter((t) => t.id !== primaryTranslation.id),
  ];

  const verseNumSet = new Set<number>();
  for (const trans of allTranslations) {
    const chapVerses = getChapterVerses(trans, ref.bookCode, ref.chapter);
    for (const vKey of Object.keys(chapVerses)) {
      const n = Number(vKey);
      if (!Number.isInteger(n) || n < 1) continue;
      if (ref.isWholeChapter || (n >= ref.startVerse && n <= ref.endVerse)) {
        if ((chapVerses[vKey] || '').trim().length > 0) {
          verseNumSet.add(n);
        }
      }
    }
  }

  const orderedVerses = Array.from(verseNumSet).sort((a, b) => a - b);
  const cards: BibleVerseCard[] = orderedVerses.map((vNum) => {
    const textByLang: Record<string, string> = {};
    const textByTranslationId: Record<string, string> = {};

    for (const trans of allTranslations) {
      const txt = getVerseText(trans, ref.bookCode, ref.chapter, vNum).trim();
      if (!txt) continue;
      textByTranslationId[trans.id] = txt;
      if (!textByLang[trans.language]) {
        textByLang[trans.language] = txt;
      }
    }

    return {
      key: `${ref.bookCode}.${ref.chapter}.${vNum}`,
      bookCode: ref.bookCode,
      bookName: ref.bookName,
      chapter: ref.chapter,
      startVerse: vNum,
      endVerse: vNum,
      reference: formatBibleRefLabel(ref.bookName, ref.chapter, vNum, vNum),
      textByLang,
      textByTranslationId,
    };
  });

  const resolvedRef: BiblePassageRef =
    cards.length > 0
      ? {
          ...ref,
          startVerse: cards[0].startVerse,
          endVerse: cards[cards.length - 1].endVerse,
          displayRef: ref.isWholeChapter
            ? formatBibleRefLabel(ref.bookName, ref.chapter)
            : formatBibleRefLabel(
                ref.bookName,
                ref.chapter,
                cards[0].startVerse,
                cards[cards.length - 1].endVerse,
              ),
        }
      : ref;

  return {
    ref: resolvedRef,
    primaryTranslationId: primaryTranslation.id,
    primaryAbbreviation: primaryTranslation.abbreviation,
    primaryLanguage: primaryTranslation.language,
    secondaryTranslationIds: secondaryTranslations.map((t) => t.id),
    cards,
  };
}

/** Merges two adjacent verse cards from the same book & chapter cleanly, keeping split parts. */
export function mergeVerseCards(first: BibleVerseCard, second: BibleVerseCard): BibleVerseCard {
  const firstParts =
    first.parts && first.parts.length > 0
      ? first.parts
      : [
          {
            verse: first.startVerse,
            textByLang: { ...first.textByLang },
            textByTranslationId: { ...first.textByTranslationId },
          },
        ];
  const secondParts =
    second.parts && second.parts.length > 0
      ? second.parts
      : [
          {
            verse: second.startVerse,
            textByLang: { ...second.textByLang },
            textByTranslationId: { ...second.textByTranslationId },
          },
        ];

  const allParts = [...firstParts, ...secondParts].sort((a, b) => a.verse - b.verse);
  const langCodes = new Set<string>();
  const transIds = new Set<string>();
  for (const p of allParts) {
    Object.keys(p.textByLang).forEach((c) => langCodes.add(c));
    Object.keys(p.textByTranslationId).forEach((id) => transIds.add(id));
  }

  const textByLang: Record<string, string> = {};
  for (const code of langCodes) {
    const joined = allParts
      .map((p) => (p.textByLang[code] || '').trim())
      .filter(Boolean)
      .join(' ');
    if (joined) textByLang[code] = joined;
  }

  const textByTranslationId: Record<string, string> = {};
  for (const id of transIds) {
    const joined = allParts
      .map((p) => (p.textByTranslationId[id] || '').trim())
      .filter(Boolean)
      .join(' ');
    if (joined) textByTranslationId[id] = joined;
  }

  const startVerse = allParts[0].verse;
  const endVerse = allParts[allParts.length - 1].verse;
  return {
    key: `${first.bookCode}.${first.chapter}.${startVerse}-${endVerse}`,
    bookCode: first.bookCode,
    bookName: first.bookName,
    chapter: first.chapter,
    startVerse,
    endVerse,
    reference: formatBibleRefLabel(first.bookName, first.chapter, startVerse, endVerse),
    textByLang,
    textByTranslationId,
    parts: allParts,
  };
}

/** Splits a merged verse card back into its original aligned single-verse cards. */
export function splitVerseCard(card: BibleVerseCard): BibleVerseCard[] {
  if (!card.parts || card.parts.length <= 1) {
    return [card];
  }
  return card.parts.map((p) => ({
    key: `${card.bookCode}.${card.chapter}.${p.verse}`,
    bookCode: card.bookCode,
    bookName: card.bookName,
    chapter: card.chapter,
    startVerse: p.verse,
    endVerse: p.verse,
    reference: formatBibleRefLabel(card.bookName, card.chapter, p.verse, p.verse),
    textByLang: { ...p.textByLang },
    textByTranslationId: { ...p.textByTranslationId },
  }));
}

/**
 * Unicode NFC case-insensitive substring search across loaded Bible translations.
 * Works reliably for English, Tamil, Malayalam, Hindi, and other scripts.
 */
export function searchBibleText(
  translations: BibleTranslation[],
  query: string,
  options: BibleSearchOptions = {},
): BibleSearchHit[] {
  const normQuery = (query || '').normalize('NFC').trim().toLowerCase();
  if (!normQuery) return [];

  const limit = Math.max(
    1,
    Math.min(BIBLE_SEARCH_LIMIT_MAX, options.limit ?? BIBLE_SEARCH_LIMIT_DEFAULT),
  );
  const filterTransId = options.translationId?.trim() || null;
  const filterBookCode = options.bookCode ? normalizeBibleBookCode(options.bookCode) : null;

  const hits: BibleSearchHit[] = [];

  for (const trans of translations) {
    if (filterTransId && trans.id !== filterTransId) continue;

    for (const book of trans.books) {
      if (filterBookCode && book.code !== filterBookCode) continue;

      const chapterNums = Object.keys(book.chapters)
        .map((k) => Number(k))
        .filter((n) => Number.isInteger(n))
        .sort((a, b) => a - b);

      for (const chNum of chapterNums) {
        const verses = book.chapters[String(chNum)] || {};
        const verseNums = Object.keys(verses)
          .map((k) => Number(k))
          .filter((n) => Number.isInteger(n))
          .sort((a, b) => a - b);

        for (const vNum of verseNums) {
          const text = verses[String(vNum)];
          if (!text) continue;
          const normText = text.normalize('NFC').toLowerCase();
          if (normText.includes(normQuery)) {
            hits.push({
              translationId: trans.id,
              translationAbbreviation: trans.abbreviation,
              language: trans.language,
              bookCode: book.code,
              bookName: book.name,
              chapter: chNum,
              verse: vNum,
              reference: formatBibleRefLabel(book.name, chNum, vNum, vNum),
              text,
            });
            if (hits.length >= limit) {
              return hits;
            }
          }
        }
      }
    }
  }

  return hits;
}

export function slugifyBibleId(raw: string, fallback = 'bible'): string {
  const slug = raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  if (!slug || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(slug)) {
    return fallback;
  }
  return slug;
}

export const BIBLE_LICENCE_LABELS: Record<BibleLicenceType, string> = {
  'public-domain': 'Public Domain',
  'open-licence': 'Open Licence (CC / Open)',
  'personal-licensed': 'Personal / Church Licensed',
};

/** Safe curated external HTTPS links to free public-domain / open-licence Bible archives (NO scraping). */
export const OPEN_BIBLE_ARCHIVE_LINKS: Array<{ name: string; url: string; note: string }> = [
  {
    name: 'eBible.org',
    url: 'https://ebible.org/find/',
    note: 'Hundreds of free public-domain & open-licence Bibles (USFM, OSIS, Zefania) including Tamil, Malayalam & Hindi.',
  },
  {
    name: 'Zefania XML Bibles',
    url: 'https://sourceforge.net/projects/zefania-sharp/files/Bibles/',
    note: 'Large archive of Zefania XML Bible files across world languages.',
  },
  {
    name: 'Beblia Holy Bible XML',
    url: 'https://github.com/Beblia/Holy-Bible-XML-Format',
    note: 'Public repository of XML Bibles ready to import (check each file’s licence before importing).',
  },
  {
    name: 'OpenSong Scripture Archive',
    url: 'https://www.opensong.org/home/download',
    note: 'OpenSong XML Bible downloads for worship presentation software.',
  },
];
