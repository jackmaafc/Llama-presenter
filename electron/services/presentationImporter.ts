import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import {
  slugifyPresentationId,
  type PresentationDeck,
  type PresentationSlide,
  type ProPresenterImportPreview,
} from '../../src/shared/presentations';
import { validateZipEntryPath } from '../../src/shared/zipHelper';

const MAX_IMPORT_FILE_BYTES = 80 * 1024 * 1024; // 80 MB
const MAX_ZIP_ENTRIES = 1000;
const MAX_XML_ENTRY_BYTES = 12 * 1024 * 1024;

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
    });
}

/**
 * Extracts text paragraphs from a PowerPoint slide XML (`<a:p>` containing `<a:t>` runs).
 */
function extractPptxParagraphs(xml: string): string[] {
  const paragraphs: string[] = [];
  const pRegex = /<a:p\b[^>]*>([\s\S]*?)<\/a:p>/g;
  let pMatch: RegExpExecArray | null;
  while ((pMatch = pRegex.exec(xml)) !== null) {
    const block = pMatch[1];
    const tRegex = /<a:t\b[^>]*>([\s\S]*?)<\/a:t>/g;
    const runs: string[] = [];
    let tMatch: RegExpExecArray | null;
    while ((tMatch = tRegex.exec(block)) !== null) {
      runs.push(decodeXmlEntities(tMatch[1]));
    }
    const line = runs.join('').replace(/\r?\n/g, ' ').trim();
    if (line) paragraphs.push(line);
  }
  return paragraphs;
}

/**
 * Extracts text paragraphs from OpenDocument XML (`<text:p>` and `<text:h>`).
 */
function extractOdpParagraphs(xml: string): string[] {
  const lines: string[] = [];
  const regex = /<text:(?:p|h)\b[^>]*>([\s\S]*?)<\/text:(?:p|h)>/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(xml)) !== null) {
    const stripped = decodeXmlEntities(match[1].replace(/<[^>]+>/g, ' '))
      .replace(/\s+/g, ' ')
      .trim();
    if (stripped) lines.push(stripped);
  }
  return lines;
}

function assertSafeZipEntries(zip: JSZip): void {
  const names = Object.keys(zip.files);
  if (names.length > MAX_ZIP_ENTRIES) {
    throw new Error(`Archive contains too many entries (${names.length} > ${MAX_ZIP_ENTRIES}).`);
  }
  for (const name of names) {
    const check = validateZipEntryPath(name);
    if (!check.safe) {
      throw new Error(check.reason || `Unsafe archive path detected: ${name}`);
    }
  }
}

async function readZipEntryTextCapped(entry: JSZip.JSZipObject, maxBytes = MAX_XML_ENTRY_BYTES): Promise<string> {
  const buf = await entry.async('uint8array');
  if (buf.byteLength > maxBytes) {
    throw new Error(`Archive entry "${entry.name}" exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB safety cap.`);
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(buf);
}

/** Imports a PowerPoint `.pptx` file into a ChurchDesk PresentationDeck. */
export async function importPptxBuffer(
  bytes: Uint8Array,
  originalFilename: string,
): Promise<{ deck: PresentationDeck; warnings: string[] }> {
  if (bytes.byteLength > MAX_IMPORT_FILE_BYTES) {
    throw new Error('PPTX file exceeds the 80 MB safety limit.');
  }
  const zip = await JSZip.loadAsync(bytes);
  assertSafeZipEntries(zip);

  const slideEntries = Object.keys(zip.files)
    .map((name) => name.replace(/\\/g, '/'))
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const na = parseInt(a.match(/slide(\d+)\.xml$/i)?.[1] || '0', 10);
      const nb = parseInt(b.match(/slide(\d+)\.xml$/i)?.[1] || '0', 10);
      return na - nb;
    });

  if (slideEntries.length === 0) {
    throw new Error('No slides (ppt/slides/slide*.xml) were found in this PowerPoint file.');
  }

  const warnings: string[] = [];
  const slides: PresentationSlide[] = [];

  for (let i = 0; i < slideEntries.length; i += 1) {
    const entryName = slideEntries[i];
    const xml = await readZipEntryTextCapped(zip.files[entryName]);
    const paragraphs = extractPptxParagraphs(xml);
    const title = paragraphs[0] || `Slide ${i + 1}`;
    const body = paragraphs.slice(1).join('\n');

    // Attempt to read matching speaker notes
    const numMatch = entryName.match(/slide(\d+)\.xml$/i);
    let notes = '';
    if (numMatch) {
      const notesPath = `ppt/notesSlides/notesSlide${numMatch[1]}.xml`;
      if (zip.files[notesPath]) {
        try {
          const notesXml = await readZipEntryTextCapped(zip.files[notesPath]);
          notes = extractPptxParagraphs(notesXml)
            .filter((l) => l !== numMatch[1])
            .join('\n');
        } catch {
          // Ignore malformed notes
        }
      }
    }

    slides.push({
      id: `s-${i + 1}`,
      title: title.slice(0, 300),
      body: body.slice(0, 12000),
      notes: notes.slice(0, 5000),
      backgroundColor: '#14171F',
      textColor: '#FDF7E8',
    });
  }

  warnings.push(
    'Text and speaker notes were extracted locally from the .pptx archive. Complex animations, SmartArt, and custom layouts require Microsoft PowerPoint or LibreOffice to rasterize.',
  );

  const now = new Date().toISOString();
  const baseTitle = path.basename(originalFilename, path.extname(originalFilename)).trim() || 'Imported PowerPoint';
  return {
    deck: {
      id: `${slugifyPresentationId(baseTitle)}-${Date.now().toString(36).slice(-4)}`,
      title: baseTitle.slice(0, 200),
      notes: `Imported from ${path.basename(originalFilename)}`,
      sourceKind: 'pptx',
      sourceFilename: null,
      loopSlides: false,
      autoAdvanceSec: 0,
      showOnStream: false,
      transition: null,
      slides,
      createdAt: now,
      updatedAt: now,
    },
    warnings,
  };
}

/** Imports an OpenDocument Presentation `.odp` file into a ChurchDesk PresentationDeck. */
export async function importOdpBuffer(
  bytes: Uint8Array,
  originalFilename: string,
): Promise<{ deck: PresentationDeck; warnings: string[] }> {
  if (bytes.byteLength > MAX_IMPORT_FILE_BYTES) {
    throw new Error('ODP file exceeds the 80 MB safety limit.');
  }
  const zip = await JSZip.loadAsync(bytes);
  assertSafeZipEntries(zip);

  const contentFile = zip.files['content.xml'];
  if (!contentFile) {
    throw new Error('Invalid OpenDocument (.odp) file: missing content.xml.');
  }

  const xml = await readZipEntryTextCapped(contentFile);
  const pageRegex = /<draw:page\b([^>]*)>([\s\S]*?)<\/draw:page>/g;
  const slides: PresentationSlide[] = [];
  let pMatch: RegExpExecArray | null;
  let idx = 0;

  while ((pMatch = pageRegex.exec(xml)) !== null) {
    idx += 1;
    const attrs = pMatch[1];
    const bodyXml = pMatch[2];
    const nameMatch = attrs.match(/draw:name="([^"]+)"/);
    const notesMatch = bodyXml.match(/<presentation:notes\b[^>]*>([\s\S]*?)<\/presentation:notes>/);
    const notes = notesMatch ? extractOdpParagraphs(notesMatch[1]).join('\n') : '';
    const mainXml = notesMatch ? bodyXml.replace(notesMatch[0], '') : bodyXml;
    const paragraphs = extractOdpParagraphs(mainXml);

    slides.push({
      id: `s-${idx}`,
      title: (paragraphs[0] || (nameMatch ? decodeXmlEntities(nameMatch[1]) : `Slide ${idx}`)).slice(0, 300),
      body: paragraphs.slice(1).join('\n').slice(0, 12000),
      notes: notes.slice(0, 5000),
      backgroundColor: '#151923',
      textColor: '#FDF7E8',
    });
  }

  if (slides.length === 0) {
    throw new Error('No slides (<draw:page>) were found inside content.xml.');
  }

  const now = new Date().toISOString();
  const baseTitle = path.basename(originalFilename, path.extname(originalFilename)).trim() || 'Imported ODP';
  return {
    deck: {
      id: `${slugifyPresentationId(baseTitle)}-${Date.now().toString(36).slice(-4)}`,
      title: baseTitle.slice(0, 200),
      notes: `Imported from ${path.basename(originalFilename)}`,
      sourceKind: 'odp',
      sourceFilename: null,
      loopSlides: false,
      autoAdvanceSec: 0,
      showOnStream: false,
      transition: null,
      slides,
      createdAt: now,
      updatedAt: now,
    },
    warnings: [
      'Text and speaker notes were extracted from the .odp archive locally. Styled shapes and images are not rasterized automatically.',
    ],
  };
}

/** Imports a PDF presentation into slide stubs (validated via pdf-lib). */
export async function importPdfBuffer(
  bytes: Uint8Array,
  originalFilename: string,
): Promise<{ deck: PresentationDeck; warnings: string[] }> {
  if (bytes.byteLength > MAX_IMPORT_FILE_BYTES) {
    throw new Error('PDF file exceeds the 80 MB safety limit.');
  }
  if (
    bytes.byteLength < 5 ||
    bytes[0] !== 0x25 ||
    bytes[1] !== 0x50 ||
    bytes[2] !== 0x44 ||
    bytes[3] !== 0x46 ||
    bytes[4] !== 0x2d
  ) {
    throw new Error('File is not a valid PDF (%PDF- header missing).');
  }

  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const pageCount = doc.getPageCount();
  if (pageCount <= 0) {
    throw new Error('PDF file contains no pages.');
  }
  const cappedPages = Math.min(pageCount, 300);
  const docTitle = doc.getTitle()?.trim();
  const baseTitle = docTitle || path.basename(originalFilename, path.extname(originalFilename)).trim() || 'Imported PDF';

  const slides: PresentationSlide[] = [];
  for (let i = 1; i <= cappedPages; i += 1) {
    const page = doc.getPage(i - 1);
    const { width, height } = page.getSize();
    slides.push({
      id: `p-${i}`,
      title: `Page ${i}`,
      body: `PDF page ${i} of ${pageCount} (${Math.round(width)}×${Math.round(height)} pt).\nEdit slide notes or paste talking points here.`,
      notes: '',
      backgroundColor: '#16181F',
      textColor: '#FDF7E8',
      pdfPageNumber: i,
    });
  }

  const warnings: string[] = [
    'PDF page metadata was imported safely using pdf-lib. Automatic text/image rasterization of PDF pages requires LibreOffice or a PDF renderer installed separately.',
  ];
  if (pageCount > cappedPages) {
    warnings.push(`Only the first ${cappedPages} of ${pageCount} pages were imported.`);
  }

  const now = new Date().toISOString();
  return {
    deck: {
      id: `${slugifyPresentationId(baseTitle)}-${Date.now().toString(36).slice(-4)}`,
      title: baseTitle.slice(0, 200),
      notes: `Imported PDF (${pageCount} pages): ${path.basename(originalFilename)}`,
      sourceKind: 'pdf',
      sourceFilename: null,
      loopSlides: false,
      autoAdvanceSec: 0,
      showOnStream: false,
      transition: null,
      slides,
      createdAt: now,
      updatedAt: now,
    },
    warnings,
  };
}

/** Dispatches .pptx / .odp / .pdf import by extension. */
export async function importPresentationFile(filePath: string): Promise<{ deck: PresentationDeck; warnings: string[] }> {
  const stat = fs.statSync(filePath);
  if (!stat.isFile()) throw new Error('Selected path is not a file.');
  if (stat.size > MAX_IMPORT_FILE_BYTES) {
    throw new Error('Selected presentation file exceeds the 80 MB safety limit.');
  }
  const bytes = new Uint8Array(fs.readFileSync(filePath));
  const ext = path.extname(filePath).toLowerCase();
  const baseName = path.basename(filePath);

  if (ext === '.pptx') return importPptxBuffer(bytes, baseName);
  if (ext === '.odp') return importOdpBuffer(bytes, baseName);
  if (ext === '.pdf') return importPdfBuffer(bytes, baseName);
  throw new Error(`Unsupported presentation format "${ext}". Supported: .pptx, .odp, .pdf.`);
}

// ---------------------------------------------------------------------------
// ProPresenter Importer (.pro6 XML, JSON .pro, .proBundle ZIP, best-effort .pro)
// ---------------------------------------------------------------------------

function normalizeSectionKind(
  label: string,
): 'verse' | 'chorus' | 'prechorus' | 'bridge' | 'tag' | 'intro' | 'outro' {
  const low = label.toLowerCase();
  if (low.includes('pre')) return 'prechorus';
  if (low.includes('chorus')) return 'chorus';
  if (low.includes('bridge')) return 'bridge';
  if (low.includes('tag')) return 'tag';
  if (low.includes('intro')) return 'intro';
  if (low.includes('outro') || low.includes('ending')) return 'outro';
  return 'verse';
}

/** Decodes simple RTF text snippets commonly stored inside ProPresenter 6 XML files. */
export function decodeSimpleRtf(raw: string): string {
  if (!raw) return '';
  let text = raw.trim();
  if (!text.startsWith('{\\rtf')) {
    return decodeXmlEntities(text).trim();
  }
  // Strip common header/font/color groups
  text = text
    .replace(/\{\\fonttbl[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/g, '')
    .replace(/\{\\colortbl[^{}]*\}/g, '')
    .replace(/\{\\\*[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/g, '')
    .replace(/\\par\b\s?/g, '\n')
    .replace(/\\line\b\s?/g, '\n')
    .replace(/\\tab\b\s?/g, '  ')
    .replace(/\\'([0-9a-fA-F]{2})/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\u(-?\d+)\??/g, (_m, numStr) => {
      const code = parseInt(numStr, 10);
      const normalized = code < 0 ? code + 65536 : code;
      return normalized > 0 ? String.fromCharCode(normalized) : '';
    })
    .replace(/\\[a-zA-Z]+-?\d* ?/g, '')
    .replace(/[{}]/g, '');

  return text
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .join('\n')
    .trim();
}

function deduplicateAndBuildSections(
  rawSlides: Array<{ label: string; text: string }>,
): {
  sections: ProPresenterImportPreview['songs'][number]['sections'];
  deduplicatedCount: number;
} {
  const seenText = new Set<string>();
  const usedIds = new Set<string>();
  const sections: ProPresenterImportPreview['songs'][number]['sections'] = [];
  let deduplicatedCount = 0;

  for (let i = 0; i < rawSlides.length; i += 1) {
    const cleaned = rawSlides[i].text.replace(/\r\n/g, '\n').trim();
    if (!cleaned) continue;
    const fingerprint = cleaned.toLowerCase().replace(/\s+/g, ' ');
    if (seenText.has(fingerprint)) {
      deduplicatedCount += 1;
      continue;
    }
    seenText.add(fingerprint);
    const label = (rawSlides[i].label || `Verse ${sections.length + 1}`).trim().slice(0, 60);
    const type = normalizeSectionKind(label);
    const prefix = type === 'prechorus' ? 'pc' : type[0];
    let id = `${prefix}${sections.length + 1}`;
    while (usedIds.has(id)) id = `${id}a`;
    usedIds.add(id);

    sections.push({
      id,
      type,
      label,
      lyrics: cleaned,
    });
  }

  return { sections, deduplicatedCount };
}

function parseProPresenterXml(xml: string, fallbackTitle: string): ProPresenterImportPreview['songs'][number] | null {
  const titleMatch =
    xml.match(/title="([^"]+)"/i) ||
    xml.match(/<title>([\s\S]*?)<\/title>/i);
  const artistMatch = xml.match(/artist="([^"]+)"/i) || xml.match(/CCLIAuthor="([^"]+)"/i);
  const copyrightMatch = xml.match(/copyright="([^"]+)"/i) || xml.match(/CCLICopyrightInfo="([^"]+)"/i);

  const rawSlides: Array<{ label: string; text: string }> = [];

  // Match Pro6 RVSlideGrouping blocks
  const groupRegex = /<RVSlideGrouping\b([^>]*)>([\s\S]*?)<\/RVSlideGrouping>/gi;
  let gMatch: RegExpExecArray | null;
  while ((gMatch = groupRegex.exec(xml)) !== null) {
    const groupAttrs = gMatch[1];
    const groupBody = gMatch[2];
    const nameMatch = groupAttrs.match(/name="([^"]*)"/i);
    const groupLabel = nameMatch ? decodeXmlEntities(nameMatch[1]).trim() : '';

    const slideRegex = /<RVDisplaySlide\b[^>]*>([\s\S]*?)<\/RVDisplaySlide>/gi;
    let sMatch: RegExpExecArray | null;
    while ((sMatch = slideRegex.exec(groupBody)) !== null) {
      const slideXml = sMatch[1];
      const textParts: string[] = [];
      const nsRegex = /<NSString\b[^>]*rvXMLIvarName="(?:RTFData|PlainText)"[^>]*>([\s\S]*?)<\/NSString>/gi;
      let tMatch: RegExpExecArray | null;
      while ((tMatch = nsRegex.exec(slideXml)) !== null) {
        const inner = tMatch[1].trim();
        let decoded = inner;
        if (/^[A-Za-z0-9+/=\r\n]+$/.test(inner) && inner.length >= 8 && inner.length % 4 === 0) {
          try {
            const candidate = Buffer.from(inner.replace(/\s+/g, ''), 'base64').toString('utf8');
            if (candidate.startsWith('{\\rtf') || /^[\x09\x0a\x0d\x20-\x7e\u0080-\uffff]+$/.test(candidate)) {
              decoded = candidate;
            }
          } catch {
            // Keep raw inner text
          }
        }
        const plain = decodeSimpleRtf(decoded);
        if (plain) textParts.push(plain);
      }
      if (textParts.length > 0) {
        rawSlides.push({ label: groupLabel || `Slide ${rawSlides.length + 1}`, text: textParts.join('\n') });
      }
    }
  }

  // Fallback: match plain <text> tags
  if (rawSlides.length === 0) {
    const textTagRegex = /<(?:text|lyrics)>([\s\S]*?)<\/(?:text|lyrics)>/gi;
    let m: RegExpExecArray | null;
    while ((m = textTagRegex.exec(xml)) !== null) {
      const t = decodeSimpleRtf(m[1]);
      if (t) rawSlides.push({ label: `Verse ${rawSlides.length + 1}`, text: t });
    }
  }

  if (rawSlides.length === 0) return null;
  const { sections, deduplicatedCount } = deduplicateAndBuildSections(rawSlides);
  if (sections.length === 0) return null;

  return {
    title: (titleMatch ? decodeXmlEntities(titleMatch[1]).trim() : fallbackTitle) || fallbackTitle,
    artist: artistMatch ? decodeXmlEntities(artistMatch[1]).trim() : '',
    copyright: copyrightMatch ? decodeXmlEntities(copyrightMatch[1]).trim() : '',
    slideCount: rawSlides.length,
    deduplicatedCount,
    sections,
  };
}

function parseProPresenterJson(rawJson: string, fallbackTitle: string): ProPresenterImportPreview['songs'][number] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const obj = parsed as Record<string, unknown>;
  const title = typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim() : fallbackTitle;
  const artist = typeof obj.artist === 'string' ? obj.artist.trim() : '';
  const copyright = typeof obj.copyright === 'string' ? obj.copyright.trim() : '';
  const rawSlides: Array<{ label: string; text: string }> = [];

  if (Array.isArray(obj.slides)) {
    for (const s of obj.slides) {
      if (typeof s === 'string' && s.trim()) {
        rawSlides.push({ label: `Slide ${rawSlides.length + 1}`, text: s });
      } else if (typeof s === 'object' && s !== null) {
        const sr = s as Record<string, unknown>;
        const text =
          typeof sr.text === 'string'
            ? sr.text
            : typeof sr.lyrics === 'string'
              ? sr.lyrics
              : '';
        const label = typeof sr.label === 'string' ? sr.label : `Slide ${rawSlides.length + 1}`;
        if (text.trim()) rawSlides.push({ label, text });
      }
    }
  } else if (Array.isArray(obj.groups)) {
    for (const g of obj.groups) {
      if (typeof g !== 'object' || g === null) continue;
      const gr = g as Record<string, unknown>;
      const gLabel = typeof gr.name === 'string' ? gr.name : 'Verse';
      const gSlides = Array.isArray(gr.slides) ? gr.slides : [];
      for (const s of gSlides) {
        if (typeof s === 'string' && s.trim()) {
          rawSlides.push({ label: gLabel, text: s });
        } else if (typeof s === 'object' && s !== null) {
          const text = typeof (s as Record<string, unknown>).text === 'string' ? String((s as Record<string, unknown>).text) : '';
          if (text.trim()) rawSlides.push({ label: gLabel, text });
        }
      }
    }
  }

  if (rawSlides.length === 0) return null;
  const { sections, deduplicatedCount } = deduplicateAndBuildSections(rawSlides);
  if (sections.length === 0) return null;

  return {
    title,
    artist,
    copyright,
    slideCount: rawSlides.length,
    deduplicatedCount,
    sections,
  };
}

/**
 * Parses a ProPresenter `.pro6` (XML), JSON `.pro`, `.proBundle` (ZIP), or binary `.pro` file.
 * Extracts lyrics safely, deduplicates repeated lyric slides, and skips themes/media/Props/Actions.
 */
export async function parseProPresenterBuffer(
  bytes: Uint8Array,
  originalFilename: string,
): Promise<ProPresenterImportPreview> {
  if (bytes.byteLength > MAX_IMPORT_FILE_BYTES) {
    throw new Error('ProPresenter file exceeds the 80 MB safety limit.');
  }
  const baseTitle = path.basename(originalFilename, path.extname(originalFilename)).trim() || 'Imported Song';
  const ext = path.extname(originalFilename).toLowerCase();
  const warnings: string[] = [
    'Themes, media backgrounds, Looks, Props, and Actions from ProPresenter are not imported; only song lyrics and metadata are extracted.',
  ];

  // ZIP / .proBundle
  if (ext === '.probundle' || (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04)) {
    const zip = await JSZip.loadAsync(bytes);
    assertSafeZipEntries(zip);
    const songs: ProPresenterImportPreview['songs'] = [];
    for (const entryName of Object.keys(zip.files)) {
      const f = zip.files[entryName];
      if (f.dir) continue;
      const eExt = path.extname(entryName).toLowerCase();
      if (eExt === '.pro6' || eExt === '.xml' || eExt === '.pro') {
        try {
          const text = await readZipEntryTextCapped(f);
          const stem = path.basename(entryName, eExt);
          const parsed = text.trimStart().startsWith('{')
            ? parseProPresenterJson(text, stem)
            : parseProPresenterXml(text, stem);
          if (parsed) songs.push(parsed);
        } catch {
          warnings.push(`Skipped unreadable archive entry: ${entryName}`);
        }
      }
    }
    return {
      sourceName: path.basename(originalFilename),
      format: 'pro-bundle',
      songs,
      warnings,
    };
  }

  const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  const trimmed = text.trimStart();

  if (trimmed.startsWith('{')) {
    const song = parseProPresenterJson(text, baseTitle);
    return {
      sourceName: path.basename(originalFilename),
      format: 'pro-json',
      songs: song ? [song] : [],
      warnings,
    };
  }

  if (trimmed.startsWith('<') || ext === '.pro6' || ext === '.xml') {
    const song = parseProPresenterXml(text, baseTitle);
    return {
      sourceName: path.basename(originalFilename),
      format: 'pro6-xml',
      songs: song ? [song] : [],
      warnings,
    };
  }

  // Binary ProPresenter 7 protobuf .pro — honest best-effort RTF/readable-string scan
  const rtfMatches = text.match(/\{\\rtf[\s\S]{10,4000}?\}/g) || [];
  const rawSlides = rtfMatches
    .map((m, i) => ({ label: `Slide ${i + 1}`, text: decodeSimpleRtf(m) }))
    .filter((s) => s.text.length >= 4);

  if (rawSlides.length > 0) {
    const { sections, deduplicatedCount } = deduplicateAndBuildSections(rawSlides);
    warnings.push(
      'This appears to be a binary ProPresenter 7 (.pro) file. Lyrics were scanned from embedded RTF blocks — please review every slide before saving.',
    );
    return {
      sourceName: path.basename(originalFilename),
      format: 'pro-binary',
      songs:
        sections.length > 0
          ? [{ title: baseTitle, artist: '', copyright: '', slideCount: rawSlides.length, deduplicatedCount, sections }]
          : [],
      warnings,
    };
  }

  warnings.push(
    'No readable XML, JSON, or embedded RTF lyrics were found in this binary .pro file. Export as .pro6/XML or plain text from ProPresenter for best results.',
  );
  return {
    sourceName: path.basename(originalFilename),
    format: 'pro-binary',
    songs: [],
    warnings,
  };
}

export async function previewProPresenterFile(filePath: string): Promise<ProPresenterImportPreview> {
  const stat = fs.statSync(filePath);
  if (!stat.isFile()) throw new Error('Selected path is not a file.');
  if (stat.size > MAX_IMPORT_FILE_BYTES) {
    throw new Error('Selected ProPresenter file exceeds the 80 MB safety limit.');
  }
  const bytes = new Uint8Array(fs.readFileSync(filePath));
  return parseProPresenterBuffer(bytes, path.basename(filePath));
}
