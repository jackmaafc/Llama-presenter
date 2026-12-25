import fs from 'fs';
import path from 'path';
import {
  formatBibleRefLabel,
  getBookMetaByCode,
  resolveBibleBook,
  type BibleBook,
  type BibleFilePreview,
  type BibleFormat,
  type BibleLicenceType,
  type BibleTranslation,
} from '../../src/shared/bible';
import { sanitizeLangCode } from '../../src/shared/chordpro';

export const MAX_BIBLE_FILE_BYTES = 40 * 1024 * 1024; // 40 MB safety cap

export interface ParsedBibleResult {
  format: BibleFormat;
  inferredName: string;
  inferredAbbreviation: string;
  inferredLanguage: string;
  licenceHint: string;
  description: string;
  books: BibleBook[];
  warnings: string[];
}

const UNSAFE_XML_DECL_RE = /<!\s*(DOCTYPE|ENTITY)\b/i;

/**
 * Security check: strictly rejects XML DOCTYPE and ENTITY declarations
 * to prevent XXE and entity expansion (billion-laughs) attacks.
 */
export function assertSafeXmlContent(xml: string): void {
  if (UNSAFE_XML_DECL_RE.test(xml)) {
    throw new Error(
      'XML file rejected for security: <!DOCTYPE and <!ENTITY declarations are not allowed.',
    );
  }
}

/**
 * Safely decodes ONLY the 5 predefined XML entities plus valid numeric character references.
 * Never expands custom entities.
 */
export function decodeXmlEntities(input: string): string {
  if (!input || !input.includes('&')) return input;
  return input.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (match, entity: string) => {
    switch (entity) {
      case 'amp':
        return '&';
      case 'lt':
        return '<';
      case 'gt':
        return '>';
      case 'quot':
        return '"';
      case 'apos':
        return "'";
      default: {
        if (entity.startsWith('#x') || entity.startsWith('#X')) {
          const cp = parseInt(entity.slice(2), 16);
          if (Number.isInteger(cp) && cp >= 0x09 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff)) {
            return String.fromCodePoint(cp);
          }
          return '';
        }
        if (entity.startsWith('#')) {
          const cp = parseInt(entity.slice(1), 10);
          if (Number.isInteger(cp) && cp >= 0x09 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff)) {
            return String.fromCodePoint(cp);
          }
          return '';
        }
        return match;
      }
    }
  });
}

function normalizeVerseText(raw: string): string {
  return raw
    .normalize('NFC')
    .replace(/\r\n?/g, ' ')
    .replace(/\n/g, ' ')
    .replace(/\s+/g, ' ')
    // Clean stray space before punctuation introduced when stripping footnotes/inline markers
    .replace(/\s+([,.;:!?\)\]])/g, '$1')
    .replace(/([(\[])\s+/g, '$1')
    .trim();
}

function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function parseAttributes(attrString: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRe = /([A-Za-z_][A-Za-z0-9_.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = attrRe.exec(attrString)) !== null) {
    const key = m[1].toLowerCase();
    const val = m[2] !== undefined ? m[2] : m[3] ?? '';
    attrs[key] = decodeXmlEntities(val);
  }
  return attrs;
}

function stripXmlCommentsAndPIs(xml: string): string {
  return xml
    .replace(/<\?[\s\S]*?\?>/g, '')
    .replace(/<!--[\s\S]*?-->/g, '');
}

function stripInlineTags(raw: string): string {
  const withoutNotes = raw
    .replace(/<note\b[\s\S]*?<\/note>/gi, ' ')
    .replace(/<NOTE\b[\s\S]*?<\/NOTE>/g, ' ')
    .replace(/<rf\b[\s\S]*?<\/rf>/gi, ' ')
    .replace(/<fn\b[\s\S]*?<\/fn>/gi, ' ');
  // Keep CDATA text literal (do NOT decode XML entities inside CDATA),
  // while decoding XML entities on regular text outside tags and CDATA.
  const parts: string[] = [];
  const segRe = /<!\[CDATA\[([\s\S]*?)\]\]>|(<[^>]+>)|([^<]+)/g;
  let m: RegExpExecArray | null;
  while ((m = segRe.exec(withoutNotes)) !== null) {
    if (m[1] !== undefined) {
      parts.push(m[1]);
    } else if (m[3] !== undefined) {
      parts.push(decodeXmlEntities(m[3]));
    }
  }
  return normalizeVerseText(parts.join(''));
}

function ensureBook(bookMap: Map<string, BibleBook>, code: string, name: string): BibleBook {
  let book = bookMap.get(code);
  if (!book) {
    book = { code, name, chapters: {} };
    bookMap.set(code, book);
  }
  return book;
}

function setVerse(
  bookMap: Map<string, BibleBook>,
  rawBook: string | number,
  chapterNum: number,
  verseNum: number,
  text: string,
): boolean {
  const cleaned = normalizeVerseText(text);
  if (!cleaned || !Number.isInteger(chapterNum) || chapterNum < 1 || !Number.isInteger(verseNum) || verseNum < 1) {
    return false;
  }
  const meta = resolveBibleBook(rawBook);
  if (!meta) return false;
  const book = ensureBook(bookMap, meta.code, meta.name);
  const cKey = String(chapterNum);
  if (!book.chapters[cKey]) {
    book.chapters[cKey] = {};
  }
  book.chapters[cKey][String(verseNum)] = cleaned;
  return true;
}

function orderedBooks(bookMap: Map<string, BibleBook>): BibleBook[] {
  return Array.from(bookMap.values()).sort((a, b) => {
    const orderA = getBookMetaByCode(a.code)?.order ?? 999;
    const orderB = getBookMetaByCode(b.code)?.order ?? 999;
    return orderA - orderB;
  });
}

function inferLanguageHint(raw: string): string {
  const norm = (raw || '').trim().toLowerCase();
  if (!norm) return 'en';
  if (norm === 'eng' || norm === 'english' || norm.startsWith('en-') || norm === 'en') return 'en';
  if (norm === 'tam' || norm === 'tamil' || norm.startsWith('ta-') || norm === 'ta') return 'ta';
  if (norm === 'mal' || norm === 'malayalam' || norm.startsWith('ml-') || norm === 'ml') return 'ml';
  if (norm === 'hin' || norm === 'hindi' || norm.startsWith('hi-') || norm === 'hi') return 'hi';
  if (/^[a-z]{2}$/.test(norm)) return norm;
  if (/^[a-z]{2}-[a-z]{2,}$/.test(norm)) return norm.slice(0, 2);
  return sanitizeLangCode(norm.slice(0, 8)) || 'en';
}

function filenameBase(fileHint?: string): string {
  if (!fileHint) return 'Imported Bible';
  const base = path.basename(fileHint, path.extname(fileHint)).replace(/[_-]+/g, ' ').trim();
  return base || 'Imported Bible';
}

function extractSimpleXmlTag(xml: string, tagName: string): string {
  const re = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const m = re.exec(xml);
  return m ? stripInlineTags(m[1]) : '';
}

function inferAbbreviation(name: string, explicit?: string): string {
  if (explicit && explicit.trim()) {
    return explicit.trim().toUpperCase().slice(0, 12);
  }
  const words = name
    .replace(/[^A-Za-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 6).toUpperCase();
  return words
    .slice(0, 5)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
}

// ---- 1. Zefania XML Parser ----

function parseZefaniaXml(rawXml: string, fileHint?: string): ParsedBibleResult {
  const xml = stripXmlCommentsAndPIs(rawXml);
  const warnings: string[] = [];
  const bookMap = new Map<string, BibleBook>();

  const rootMatch = /<XMLBIBLE\b([^>]*)>/i.exec(xml);
  const rootAttrs = rootMatch ? parseAttributes(rootMatch[1]) : {};
  const infoBlockMatch = /<INFORMATION\b[^>]*>([\s\S]*?)<\/INFORMATION>/i.exec(xml);
  const infoBlock = infoBlockMatch ? infoBlockMatch[1] : '';

  const title = extractSimpleXmlTag(infoBlock, 'title') || rootAttrs.biblename || filenameBase(fileHint);
  const ident = extractSimpleXmlTag(infoBlock, 'identifier') || rootAttrs.identifier || '';
  const langRaw = extractSimpleXmlTag(infoBlock, 'language') || rootAttrs.language || '';
  const rights = extractSimpleXmlTag(infoBlock, 'rights') || extractSimpleXmlTag(infoBlock, 'publisher') || '';
  const description = extractSimpleXmlTag(infoBlock, 'description') || '';

  const bookRe = /<BIBLEBOOK\b([^>]*)>([\s\S]*?)<\/BIBLEBOOK>/gi;
  let bMatch: RegExpExecArray | null;
  let skippedBooks = 0;

  while ((bMatch = bookRe.exec(xml)) !== null) {
    const bAttrs = parseAttributes(bMatch[1]);
    const bBody = bMatch[2];
    const bookKey = bAttrs.bnumber || bAttrs.bsname || bAttrs.bname || '';
    const meta = resolveBibleBook(bookKey) || resolveBibleBook(bAttrs.bname || '') || resolveBibleBook(bAttrs.bsname || '');
    if (!meta) {
      skippedBooks += 1;
      continue;
    }

    const chapRe = /<CHAPTER\b([^>]*)>([\s\S]*?)<\/CHAPTER>/gi;
    let cMatch: RegExpExecArray | null;
    while ((cMatch = chapRe.exec(bBody)) !== null) {
      const cAttrs = parseAttributes(cMatch[1]);
      const cNum = Number(cAttrs.cnumber);
      if (!Number.isInteger(cNum) || cNum < 1) continue;

      const cBody = cMatch[2];
      const versRe = /<VERS\b([^>]*)>([\s\S]*?)<\/VERS>/gi;
      let vMatch: RegExpExecArray | null;
      while ((vMatch = versRe.exec(cBody)) !== null) {
        const vAttrs = parseAttributes(vMatch[1]);
        const vNum = Number(vAttrs.vnumber);
        const text = stripInlineTags(vMatch[2]);
        setVerse(bookMap, meta.code, cNum, vNum, text);
      }
    }
  }

  if (skippedBooks > 0) {
    warnings.push(`Skipped ${skippedBooks} non-canonical or unrecognized book section(s).`);
  }

  return {
    format: 'zefania',
    inferredName: title,
    inferredAbbreviation: inferAbbreviation(title, ident),
    inferredLanguage: inferLanguageHint(langRaw),
    licenceHint: rights,
    description,
    books: orderedBooks(bookMap),
    warnings,
  };
}

// ---- 2. OSIS XML Parser (both container and sID/eID milestone forms!) ----

function parseOsisId(osisId: string): { bookRaw: string; chapter: number; verse: number } | null {
  if (!osisId) return null;
  // Sometimes multiple space-separated osisIDs appear; use the first
  const first = osisId.trim().split(/\s+/)[0];
  const parts = first.split('.');
  if (parts.length < 3) return null;
  const chapter = Number(parts[1]);
  const verse = Number(parts[2]);
  if (!Number.isInteger(chapter) || !Number.isInteger(verse)) return null;
  return { bookRaw: parts[0], chapter, verse };
}

function parseOsisChapterId(osisId: string): { bookRaw: string; chapter: number } | null {
  if (!osisId) return null;
  const first = osisId.trim().split(/\s+/)[0];
  const parts = first.split('.');
  if (parts.length < 2) return null;
  const chapter = Number(parts[1]);
  if (!Number.isInteger(chapter)) return null;
  return { bookRaw: parts[0], chapter };
}

function parseOsisXml(rawXml: string, fileHint?: string): ParsedBibleResult {
  const xml = stripXmlCommentsAndPIs(rawXml);
  const warnings: string[] = [];
  const bookMap = new Map<string, BibleBook>();

  const headerMatch = /<header\b[^>]*>([\s\S]*?)<\/header>/i.exec(xml);
  const header = headerMatch ? headerMatch[1] : '';
  const workMatch = /<work\b([^>]*)>([\s\S]*?)<\/work>/i.exec(header);
  const workAttrs = workMatch ? parseAttributes(workMatch[1]) : {};
  const workBody = workMatch ? workMatch[2] : header;

  const osisTextMatch = /<osisText\b([^>]*)>/i.exec(xml);
  const osisTextAttrs = osisTextMatch ? parseAttributes(osisTextMatch[1]) : {};

  const title = extractSimpleXmlTag(workBody, 'title') || filenameBase(fileHint);
  const ident = osisTextAttrs.osistestament || workAttrs.osiswork || extractSimpleXmlTag(workBody, 'identifier') || '';
  const langRaw = osisTextAttrs['xml:lang'] || extractSimpleXmlTag(workBody, 'language') || '';
  const rights = extractSimpleXmlTag(workBody, 'rights') || extractSimpleXmlTag(workBody, 'publisher') || '';
  const description = extractSimpleXmlTag(workBody, 'description') || '';

  // Remove <header>...</header> so metadata tags aren't scanned as verse text
  const body = xml.replace(/<header\b[\s\S]*?<\/header>/gi, '');

  // Tokenize OSIS XML sequentially to handle CDATA, container <verse>...</verse>,
  // AND milestone <verse osisID="..." sID="..."/>text<verse eID="..."/> cleanly!
  const tokenRe = /(<!\[CDATA\[[\s\S]*?\]\]>)|(<\/?[A-Za-z_][A-Za-z0-9_.:-]*\b[^>]*>)|([^<]+)/g;
  let currentBookCode: string | null = null;
  let currentChapter = 0;
  let activeVerse: { bookCode: string; chapter: number; verse: number; sId?: string; isMilestone: boolean } | null = null;
  let verseChunks: string[] = [];
  let noteDepth = 0;
  let divDepth = 0;
  const bookDivDepths: Array<{ depth: number; bookCode: string }> = [];

  const flushVerse = () => {
    if (!activeVerse) return;
    const text = normalizeVerseText(verseChunks.join(''));
    if (text) {
      setVerse(bookMap, activeVerse.bookCode, activeVerse.chapter, activeVerse.verse, text);
    }
    activeVerse = null;
    verseChunks = [];
  };

  let tok: RegExpExecArray | null;
  while ((tok = tokenRe.exec(body)) !== null) {
    const cdataNode = tok[1];
    const tag = tok[2];
    const textNode = tok[3];

    if (cdataNode !== undefined) {
      if (activeVerse && noteDepth === 0) {
        verseChunks.push(cdataNode.slice(9, -3));
      }
      continue;
    }

    if (textNode !== undefined) {
      if (activeVerse && noteDepth === 0) {
        verseChunks.push(decodeXmlEntities(textNode));
      }
      continue;
    }

    if (!tag) continue;
    const isClosing = tag.startsWith('</');
    const isSelfClosing = tag.endsWith('/>');
    const nameMatch = /^<\/?([A-Za-z_][A-Za-z0-9_.:-]*)/.exec(tag);
    if (!nameMatch) continue;
    const tagName = nameMatch[1].toLowerCase();

    if (tagName === 'note' || tagName === 'rdg') {
      if (isClosing) {
        noteDepth = Math.max(0, noteDepth - 1);
      } else if (!isSelfClosing) {
        noteDepth += 1;
      }
      continue;
    }

    if (noteDepth > 0) continue;

    if (tagName === 'div') {
      if (isClosing) {
        while (bookDivDepths.length > 0 && bookDivDepths[bookDivDepths.length - 1].depth >= divDepth) {
          bookDivDepths.pop();
        }
        currentBookCode = bookDivDepths.length > 0 ? bookDivDepths[bookDivDepths.length - 1].bookCode : null;
        divDepth = Math.max(0, divDepth - 1);
      } else {
        const attrPart = tag.slice(nameMatch[0].length, isSelfClosing ? -2 : -1);
        const attrs = parseAttributes(attrPart);
        if (!isSelfClosing) divDepth += 1;
        if (attrs.type && attrs.type.toLowerCase() === 'book' && attrs.osisid) {
          const meta = resolveBibleBook(attrs.osisid);
          if (meta) {
            currentBookCode = meta.code;
            if (!isSelfClosing) {
              bookDivDepths.push({ depth: divDepth, bookCode: meta.code });
            }
          }
        }
      }
      continue;
    }

    if (tagName === 'chapter') {
      if (!isClosing) {
        const attrPart = tag.slice(nameMatch[0].length, isSelfClosing ? -2 : -1);
        const attrs = parseAttributes(attrPart);
        if (attrs.eid && !attrs.sid) {
          flushVerse();
        } else if (attrs.osisid) {
          const parsed = parseOsisChapterId(attrs.osisid);
          if (parsed) {
            const meta = resolveBibleBook(parsed.bookRaw);
            if (meta) currentBookCode = meta.code;
            currentChapter = parsed.chapter;
          }
        }
      }
      continue;
    }

    if (tagName === 'verse') {
      if (isClosing) {
        if (activeVerse && !activeVerse.isMilestone) {
          flushVerse();
        }
        continue;
      }
      const attrPart = tag.slice(nameMatch[0].length, isSelfClosing ? -2 : -1);
      const attrs = parseAttributes(attrPart);

      // End milestone: <verse eID="..."/>
      if (attrs.eid && !attrs.sid) {
        if (activeVerse && (!activeVerse.sId || activeVerse.sId === attrs.eid)) {
          flushVerse();
        } else if (activeVerse) {
          flushVerse();
        }
        continue;
      }

      // Start milestone or container opening <verse osisID="John.3.16" ...>
      const parsedId = parseOsisId(attrs.osisid || attrs.sid || '');
      if (parsedId) {
        flushVerse();
        const meta = resolveBibleBook(parsedId.bookRaw);
        const bookCode = meta?.code || currentBookCode;
        if (bookCode) {
          activeVerse = {
            bookCode,
            chapter: parsedId.chapter || currentChapter,
            verse: parsedId.verse,
            sId: attrs.sid,
            isMilestone: Boolean(attrs.sid || isSelfClosing),
          };
          verseChunks = [];
        }
      }
      continue;
    }

    if (tagName === 'lb' && activeVerse) {
      verseChunks.push(' ');
    }
  }

  flushVerse();

  return {
    format: 'osis',
    inferredName: title,
    inferredAbbreviation: inferAbbreviation(title, ident),
    inferredLanguage: inferLanguageHint(langRaw),
    licenceHint: rights,
    description,
    books: orderedBooks(bookMap),
    warnings,
  };
}

// ---- 3. OpenSong XML Parser ----

function parseOpenSongXml(rawXml: string, fileHint?: string): ParsedBibleResult {
  const xml = stripXmlCommentsAndPIs(rawXml);
  const warnings: string[] = [];
  const bookMap = new Map<string, BibleBook>();

  const rootMatch = /<bible\b([^>]*)>/i.exec(xml);
  const rootAttrs = rootMatch ? parseAttributes(rootMatch[1]) : {};

  const title = rootAttrs.name || rootAttrs.title || filenameBase(fileHint);
  const ident = rootAttrs.abbreviation || rootAttrs.abbr || '';
  const langRaw = rootAttrs.lang || rootAttrs.language || '';
  const rights = rootAttrs.copyright || rootAttrs.licence || rootAttrs.license || '';
  const description = rootAttrs.description || '';

  const bookRe = /<b\b([^>]*)>([\s\S]*?)<\/b>/gi;
  let bMatch: RegExpExecArray | null;
  let skippedBooks = 0;

  while ((bMatch = bookRe.exec(xml)) !== null) {
    const bAttrs = parseAttributes(bMatch[1]);
    const meta = resolveBibleBook(bAttrs.n || bAttrs.name || bAttrs.id || '');
    if (!meta) {
      skippedBooks += 1;
      continue;
    }
    const bBody = bMatch[2];
    const chapRe = /<c\b([^>]*)>([\s\S]*?)<\/c>/gi;
    let cMatch: RegExpExecArray | null;
    while ((cMatch = chapRe.exec(bBody)) !== null) {
      const cAttrs = parseAttributes(cMatch[1]);
      const cNum = Number(cAttrs.n);
      if (!Number.isInteger(cNum) || cNum < 1) continue;

      const cBody = cMatch[2];
      const vRe = /<v\b([^>]*)>([\s\S]*?)<\/v>/gi;
      let vMatch: RegExpExecArray | null;
      while ((vMatch = vRe.exec(cBody)) !== null) {
        const vAttrs = parseAttributes(vMatch[1]);
        const vNum = Number(vAttrs.n);
        const text = stripInlineTags(vMatch[2]);
        setVerse(bookMap, meta.code, cNum, vNum, text);
      }
    }
  }

  if (skippedBooks > 0) {
    warnings.push(`Skipped ${skippedBooks} non-canonical or unrecognized book section(s).`);
  }

  return {
    format: 'opensong',
    inferredName: title,
    inferredAbbreviation: inferAbbreviation(title, ident),
    inferredLanguage: inferLanguageHint(langRaw),
    licenceHint: rights,
    description,
    books: orderedBooks(bookMap),
    warnings,
  };
}

// ---- 4. USFM / SFM Parser ----

function cleanUsfmVerseText(raw: string): string {
  let out = raw;
  // Strip footnotes \f ... \f*, cross-references \x ... \x*, figures \fig ... \fig*
  out = out.replace(/\\f\b[\s\S]*?\\f\*/g, ' ');
  out = out.replace(/\\fe\b[\s\S]*?\\fe\*/g, ' ');
  out = out.replace(/\\x\b[\s\S]*?\\x\*/g, ' ');
  out = out.replace(/\\fig\b[\s\S]*?\\fig\*/g, ' ');
  out = out.replace(/\\rq\b[\s\S]*?\\rq\*/g, ' ');
  // Unwrap \w word|strong="G1234"\w* -> word (also handles \rb base|gloss\rb* -> base)
  out = out.replace(/\\(?:w|rb)\s+([^|\\]+)(?:\|[^\\]*)?\\(?:w|rb)\*/g, '$1');
  // Strip remaining inline character markers like \add, \add*, \nd, \nd*, \it, \wj, \+w, etc.
  out = out.replace(/\\\+?[a-zA-Z0-9-]+\*?/g, ' ');
  // Remove stray pipe metadata if any remained
  out = out.replace(/\|[a-zA-Z0-9-]+="[^"]*"/g, '');
  return normalizeVerseText(out);
}

function parseUsfm(rawText: string, fileHint?: string): ParsedBibleResult {
  const text = stripBom(rawText).replace(/\r\n?/g, '\n');
  const warnings: string[] = [];
  const bookMap = new Map<string, BibleBook>();

  let currentBookCode: string | null = null;
  let currentChapter = 0;
  let currentVerse = 0;
  let verseBuffer = '';
  let inferredName = '';
  let inferredNameFromToc = false;
  let inferredLanguage = '';
  const licenceHints: string[] = [];

  const flushVerse = () => {
    if (currentBookCode && currentChapter > 0 && currentVerse > 0 && verseBuffer.trim()) {
      const cleaned = cleanUsfmVerseText(verseBuffer);
      if (cleaned) {
        setVerse(bookMap, currentBookCode, currentChapter, currentVerse, cleaned);
      }
    }
    verseBuffer = '';
  };

  const processVerseSegments = (segmentText: string) => {
    const parts = segmentText.split(/(?=\\v\s+\d+)/);
    for (const p of parts) {
      const vm = /^\\v\s+(\d+)(?:-\d+)?\s*([\s\S]*)$/.exec(p.trim());
      if (vm) {
        flushVerse();
        currentVerse = Number(vm[1]);
        verseBuffer = vm[2] || '';
      } else if (currentVerse > 0 && p.trim()) {
        verseBuffer += (verseBuffer ? ' ' : '') + p.trim();
      }
    }
  };

  const lines = text.split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    // \id GEN ...
    const idMatch = /^\\id\s+([A-Za-z0-9]{2,6})(?:\s+(.*))?$/.exec(trimmed);
    if (idMatch) {
      flushVerse();
      const meta = resolveBibleBook(idMatch[1]);
      currentBookCode = meta?.code ?? null;
      currentChapter = 0;
      currentVerse = 0;
      if (idMatch[2] && !inferredName) {
        const rest = idMatch[2].trim();
        if (/public domain|copyright|creative commons|cc-by|licence|license/i.test(rest)) {
          licenceHints.push(rest);
        } else if (rest.length <= 80 && !/\.(?:sfm|usfm|txt)$/i.test(rest)) {
          inferredName = rest;
        }
      }
      continue;
    }

    // \rem comment (often carries copyright / licence notice)
    const remMatch = /^\\rem\s+(.*)$/.exec(trimmed);
    if (remMatch) {
      const note = remMatch[1].trim();
      if (/public domain|copyright|©|creative commons|cc-by|licence|license/i.test(note) && licenceHints.length < 3) {
        licenceHints.push(note);
      }
      continue;
    }

    // \c 3
    const chapMatch = /^\\c\s+(\d+)/.exec(trimmed);
    if (chapMatch) {
      flushVerse();
      currentChapter = Number(chapMatch[1]);
      currentVerse = 0;
      continue;
    }

    // Skip section headings, titles, metadata lines cleanly (and flush active verse before headings)
    if (/^\\(?:h|toc\d|toca\d|mt\d?|ms\d?|mr|s\d?|sr|sp|r|d|cl|cp|ca|ide|usfm|sts)\b/.test(trimmed)) {
      if (/^\\s\d?|^\\ms\d?|^\\mr/.test(trimmed)) {
        flushVerse();
        currentVerse = 0;
      }
      const ideMatch = /^\\ide\s+(\S+)/.exec(trimmed);
      if (ideMatch && ideMatch[1].toLowerCase() === 'utf-8') continue;
      if (/^\\toc1\s+/.test(trimmed) && !inferredNameFromToc) {
        const tocName = trimmed.replace(/^\\toc1\s+/, '').trim();
        if (tocName) {
          inferredName = tocName;
          inferredNameFromToc = true;
        }
      }
      continue;
    }

    // Paragraph markers that can carry an inline \v on the same line or just break paragraphs
    if (/^\\(?:p|m|po|pr|cls|pmo|pm|pmc|pmr|pi\d?|mi|nb|pc|ph\d?|q\d?|qr|qc|qs|qa|qm\d?|qd|b|li\d?)\b/.test(trimmed)) {
      const rest = trimmed.replace(/^\\[a-zA-Z0-9-]+\s*/, '');
      if (!rest) continue;
      processVerseSegments(rest);
      continue;
    }

    // Verse marker line (possibly multiple \v markers on one line)
    if (trimmed.startsWith('\\v ')) {
      processVerseSegments(trimmed);
      continue;
    }

    // Continuation text inside the current verse (may still contain inline \v N!)
    if (currentVerse > 0 && !trimmed.startsWith('\\')) {
      processVerseSegments(trimmed);
    }
  }

  flushVerse();

  const name = inferredName || filenameBase(fileHint);
  return {
    format: 'usfm',
    inferredName: name,
    inferredAbbreviation: inferAbbreviation(name),
    inferredLanguage: inferLanguageHint(inferredLanguage),
    licenceHint: licenceHints.join(' — '),
    description: '',
    books: orderedBooks(bookMap),
    warnings,
  };
}

// ---- 5. ChurchDesk JSON Parser ----

export function validateBibleJsonBooks(rawBooks: unknown): BibleBook[] {
  if (!Array.isArray(rawBooks)) {
    throw new Error('Bible JSON must contain a "books" array.');
  }
  const bookMap = new Map<string, BibleBook>();
  for (const entry of rawBooks) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const obj = entry as Record<string, unknown>;
    const rawCode = typeof obj.code === 'string' ? obj.code : typeof obj.name === 'string' ? obj.name : '';
    const meta = resolveBibleBook(rawCode);
    if (!meta) continue;
    const chaptersRaw = obj.chapters;
    if (!chaptersRaw || typeof chaptersRaw !== 'object' || Array.isArray(chaptersRaw)) continue;

    for (const [cKey, versesRaw] of Object.entries(chaptersRaw as Record<string, unknown>)) {
      const cNum = Number(cKey);
      if (!Number.isInteger(cNum) || cNum < 1) continue;
      if (!versesRaw || typeof versesRaw !== 'object' || Array.isArray(versesRaw)) continue;
      for (const [vKey, txt] of Object.entries(versesRaw as Record<string, unknown>)) {
        const vNum = Number(vKey);
        if (typeof txt !== 'string' || !Number.isInteger(vNum) || vNum < 1) continue;
        setVerse(bookMap, meta.code, cNum, vNum, txt);
      }
    }
  }
  return orderedBooks(bookMap);
}

export function validateBibleTranslationJson(raw: unknown): BibleTranslation {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Bible JSON must be an object.');
  }
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' ? obj.id.trim() : '';
  const name = typeof obj.name === 'string' ? obj.name.trim() : '';
  if (!id || !name) {
    throw new Error('Bible JSON is missing required id or name fields.');
  }
  const books = validateBibleJsonBooks(obj.books);
  if (books.length === 0) {
    throw new Error('Bible JSON contains no valid canonical verses.');
  }
  const licenceTypeRaw = obj.licenceType;
  const licenceType: BibleLicenceType =
    licenceTypeRaw === 'public-domain' ||
    licenceTypeRaw === 'open-licence' ||
    licenceTypeRaw === 'personal-licensed'
      ? licenceTypeRaw
      : 'open-licence';

  const sourceFormatRaw = obj.sourceFormat;
  const sourceFormat: BibleFormat =
    sourceFormatRaw === 'zefania' ||
    sourceFormatRaw === 'osis' ||
    sourceFormatRaw === 'opensong' ||
    sourceFormatRaw === 'usfm' ||
    sourceFormatRaw === 'json'
      ? sourceFormatRaw
      : 'json';

  return {
    id,
    name: name.slice(0, 160),
    abbreviation:
      typeof obj.abbreviation === 'string' && obj.abbreviation.trim()
        ? obj.abbreviation.trim().toUpperCase().slice(0, 16)
        : inferAbbreviation(name),
    language: sanitizeLangCode(typeof obj.language === 'string' ? obj.language : 'en'),
    licenceType,
    licenceNote:
      typeof obj.licenceNote === 'string' && obj.licenceNote.trim()
        ? obj.licenceNote.trim().slice(0, 1000)
        : 'Imported Bible translation',
    licenceConfirmed: obj.licenceConfirmed === true,
    sourceFormat,
    description: typeof obj.description === 'string' ? obj.description.slice(0, 600) : undefined,
    isSample: obj.isSample === true,
    books,
    importedAt: typeof obj.importedAt === 'string' ? obj.importedAt : new Date().toISOString(),
  };
}

function parseChurchDeskJson(rawText: string, fileHint?: string): ParsedBibleResult {
  const parsed = JSON.parse(stripBom(rawText)) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid ChurchDesk Bible JSON file.');
  }
  const obj = parsed as Record<string, unknown>;
  const books = validateBibleJsonBooks(obj.books);
  const name =
    typeof obj.name === 'string' && obj.name.trim()
      ? obj.name.trim()
      : filenameBase(fileHint);
  const abbr =
    typeof obj.abbreviation === 'string' && obj.abbreviation.trim()
      ? obj.abbreviation.trim()
      : '';
  const lang = typeof obj.language === 'string' ? obj.language : 'en';
  const licenceHint = typeof obj.licenceNote === 'string' ? obj.licenceNote : '';
  const description = typeof obj.description === 'string' ? obj.description : '';

  return {
    format: 'json',
    inferredName: name,
    inferredAbbreviation: inferAbbreviation(name, abbr),
    inferredLanguage: inferLanguageHint(lang),
    licenceHint,
    description,
    books,
    warnings: [],
  };
}

// ---- Format Detection & Public API ----

export function detectBibleFormat(rawContent: string, fileHint?: string): BibleFormat {
  const sample = stripBom(rawContent).trimStart().slice(0, 4096);
  const ext = fileHint ? path.extname(fileHint).toLowerCase() : '';

  if (ext === '.json' || sample.startsWith('{')) {
    return 'json';
  }
  if (sample.startsWith('\\id') || /(?:^|\n)\\(?:id|c|v)\s+/m.test(sample) || ext === '.usfm' || ext === '.sfm') {
    return 'usfm';
  }
  if (/<XMLBIBLE\b/i.test(sample)) {
    return 'zefania';
  }
  if (/<osis\b/i.test(sample) || /<osisText\b/i.test(sample)) {
    return 'osis';
  }
  if (/<bible\b/i.test(sample) && /<b\s+n=/i.test(sample)) {
    return 'opensong';
  }
  if (sample.startsWith('<')) {
    // Check slightly further in case of large XML comments/header
    if (/<XMLBIBLE\b/i.test(rawContent)) return 'zefania';
    if (/<osis\b/i.test(rawContent)) return 'osis';
    if (/<bible\b/i.test(rawContent)) return 'opensong';
  }

  throw new Error(
    'Unrecognized Bible file format. Supported formats: Zefania XML, OSIS XML, OpenSong XML, USFM/SFM, or ChurchDesk JSON.',
  );
}

export function parseBibleContent(rawContent: string, fileHint?: string): ParsedBibleResult {
  if (typeof rawContent !== 'string' || !rawContent.trim()) {
    throw new Error('The selected Bible file is empty.');
  }
  const content = stripBom(rawContent);

  // Strictly reject DOCTYPE / ENTITY anywhere in any XML-like input BEFORE format parsing
  if (content.trimStart().startsWith('<') || UNSAFE_XML_DECL_RE.test(content.slice(0, 65536))) {
    assertSafeXmlContent(content);
  }

  const format = detectBibleFormat(content, fileHint);
  let result: ParsedBibleResult;
  switch (format) {
    case 'zefania':
      result = parseZefaniaXml(content, fileHint);
      break;
    case 'osis':
      result = parseOsisXml(content, fileHint);
      break;
    case 'opensong':
      result = parseOpenSongXml(content, fileHint);
      break;
    case 'usfm':
      result = parseUsfm(content, fileHint);
      break;
    case 'json':
      result = parseChurchDeskJson(content, fileHint);
      break;
  }

  if (result.books.length === 0) {
    throw new Error(
      `Parsed as ${format.toUpperCase()}, but no valid Bible verses were found. Check that the file uses standard book names/codes and UTF-8 text.`,
    );
  }

  return result;
}

export function readAndParseBibleFile(filePath: string): {
  parsed: ParsedBibleResult;
  fileSizeBytes: number;
} {
  if (!filePath || typeof filePath !== 'string') {
    throw new Error('Invalid Bible file path.');
  }
  const stat = fs.statSync(filePath);
  if (!stat.isFile()) {
    throw new Error('Selected path is not a file.');
  }
  if (stat.size > MAX_BIBLE_FILE_BYTES) {
    throw new Error(
      `Bible file is too large (${(stat.size / (1024 * 1024)).toFixed(1)} MB). Maximum allowed size is 40 MB.`,
    );
  }
  const rawContent = fs.readFileSync(filePath, 'utf8');
  const parsed = parseBibleContent(rawContent, filePath);
  return { parsed, fileSizeBytes: stat.size };
}

function findSampleVerse(books: BibleBook[]): { ref: string; text: string } {
  // Prefer John 3:16 or Psalm 23:1 or Genesis 1:1 if present, otherwise first verse
  const preferred: Array<[string, string, string]> = [
    ['JHN', '3', '16'],
    ['PSA', '23', '1'],
    ['GEN', '1', '1'],
  ];
  for (const [code, ch, v] of preferred) {
    const b = books.find((bk) => bk.code === code);
    const txt = b?.chapters[ch]?.[v];
    if (b && txt) {
      return {
        ref: formatBibleRefLabel(b.name, Number(ch), Number(v), Number(v)),
        text: txt,
      };
    }
  }

  for (const b of books) {
    for (const cKey of Object.keys(b.chapters).sort((a, b2) => Number(a) - Number(b2))) {
      const verses = b.chapters[cKey];
      for (const vKey of Object.keys(verses).sort((a, b2) => Number(a) - Number(b2))) {
        if (verses[vKey]) {
          return {
            ref: formatBibleRefLabel(b.name, Number(cKey), Number(vKey), Number(vKey)),
            text: verses[vKey],
          };
        }
      }
    }
  }
  return { ref: '', text: '' };
}

/**
 * Parses a Bible file strictly in memory and returns preview metadata without writing anything to disk.
 */
export function previewBibleFile(filePath: string): BibleFilePreview {
  const { parsed, fileSizeBytes } = readAndParseBibleFile(filePath);
  let chapterCount = 0;
  let verseCount = 0;
  for (const b of parsed.books) {
    const cKeys = Object.keys(b.chapters);
    chapterCount += cKeys.length;
    for (const cKey of cKeys) {
      verseCount += Object.keys(b.chapters[cKey]).length;
    }
  }
  const sample = findSampleVerse(parsed.books);

  return {
    filePath: path.resolve(filePath),
    filename: path.basename(filePath),
    fileSizeBytes,
    detectedFormat: parsed.format,
    inferredName: parsed.inferredName,
    inferredAbbreviation: parsed.inferredAbbreviation,
    inferredLanguage: parsed.inferredLanguage,
    licenceHint: parsed.licenceHint,
    bookCount: parsed.books.length,
    chapterCount,
    verseCount,
    sampleRef: sample.ref,
    sampleText: sample.text,
    warnings: parsed.warnings,
  };
}
