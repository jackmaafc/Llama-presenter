import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { expandSongSlides, parseChordLine } from '../../src/shared/chordpro';
import { detectPreferFlats, transposeChordPro, transposeKey } from '../../src/shared/transpose';
import type { LanguagePack, Playlist, Song } from '../../src/shared/types';

export interface PdfExportOptions {
  title?: string;
  semitones?: number;
  preferFlats?: boolean;
  /** Languages to include per song; defaults to primaryLang (single language) */
  languages?: string[];
  showChords?: boolean;
}

export interface PdfExportOutput {
  bytes: Uint8Array;
  songCount: number;
  warnings: string[];
}

/** Safely encodes text for pdf-lib's built-in WinAnsi Helvetica fonts without ever throwing. */
function normalizeForWinAnsi(input: string): { text: string; hadUnsupported: boolean } {
  // Replace common typography & music symbols with clean WinAnsi/ASCII equivalents first
  const pre = input
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u266D/g, 'b')
    .replace(/\u266F/g, '#')
    .replace(/\u00A0/g, ' ')
    .replace(/\t/g, '  ');

  let out = '';
  let hadUnsupported = false;
  for (const ch of pre) {
    const code = ch.codePointAt(0) ?? 0;
    // Standard WinAnsi printable range: ASCII 0x20..0x7E and Latin-1 Supplement 0xA0..0xFF
    if ((code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff)) {
      out += ch;
    } else if (code === 0x0a || code === 0x0d) {
      out += ' ';
    } else {
      // Skip combining marks and non-Latin script characters safely
      hadUnsupported = true;
    }
  }

  return { text: out, hadUnsupported };
}

/** Checks if a string contains Tamil, Malayalam, or Devanagari (Hindi) script codepoints. */
function hasIndicScript(input: string): boolean {
  return /[\u0900-\u097F\u0B80-\u0BFF\u0D00-\u0D7F]/.test(input);
}

/** Measures string width safely using the PDF font. */
function safeWidth(font: PDFFont, text: string, size: number): number {
  if (!text) return 0;
  try {
    return font.widthOfTextAtSize(text, size);
  } catch {
    return text.length * size * 0.5;
  }
}

/**
 * Generates a clean, printable chord-above-lyrics PDF using `pdf-lib`.
 * Non-Latin scripts (Tamil, Malayalam, Hindi) are skipped cleanly with a clear warning
 * instead of crashing; full Unicode script fidelity is available in the Offline HTML Songbook
 * and live iPad Chord View.
 */
export async function exportChordPdfBytes(
  songs: Song[],
  options: PdfExportOptions = {},
): Promise<PdfExportOutput> {
  const doc = await PDFDocument.create();
  doc.setTitle(normalizeForWinAnsi(options.title || 'ChurchDesk Chord Book').text || 'ChurchDesk Chord Book');
  doc.setAuthor('ChurchDesk');
  doc.setCreator('ChurchDesk');

  const regularFont = await doc.embedFont(StandardFonts.Helvetica);
  const boldFont = await doc.embedFont(StandardFonts.HelveticaBold);
  const obliqueFont = await doc.embedFont(StandardFonts.HelveticaOblique);

  const pageWidth = 612; // US Letter
  const pageHeight = 792;
  const marginX = 48;
  const marginTop = 50;
  const marginBottom = 46;
  const contentWidth = pageWidth - marginX * 2;

  const inkDark = rgb(0.11, 0.11, 0.12);
  const inkMuted = rgb(0.42, 0.42, 0.45);
  const chordColor = rgb(0.58, 0.36, 0.02); // Warm amber-brown readable on white paper
  const ruleColor = rgb(0.84, 0.84, 0.86);

  const warnings: string[] = [];
  let warnedIndic = false;
  let warnedOtherNonLatin = false;
  const showChords = options.showChords !== false;
  const semitones = options.semitones ?? 0;

  let page: PDFPage = doc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - marginTop;
  let pageNumber = 1;

  const drawFooter = (p: PDFPage, num: number) => {
    const label = `ChurchDesk Chord Sheet  |  Page ${num}`;
    p.drawText(label, {
      x: marginX,
      y: 24,
      size: 8.5,
      font: regularFont,
      color: inkMuted,
    });
  };

  const newPage = () => {
    drawFooter(page, pageNumber);
    page = doc.addPage([pageWidth, pageHeight]);
    pageNumber += 1;
    y = pageHeight - marginTop;
  };

  const ensureSpace = (heightNeeded: number) => {
    if (y - heightNeeded < marginBottom) {
      newPage();
    }
  };

  const cleanText = (raw: string): string => {
    if (hasIndicScript(raw)) {
      warnedIndic = true;
    }
    const res = normalizeForWinAnsi(raw);
    if (res.hadUnsupported && !hasIndicScript(raw)) {
      warnedOtherNonLatin = true;
    }
    return res.text;
  };

  if (songs.length === 0) {
    page.drawText('ChurchDesk Chord Book', {
      x: marginX,
      y,
      size: 18,
      font: boldFont,
      color: inkDark,
    });
    y -= 28;
    page.drawText('No songs were selected for export.', {
      x: marginX,
      y,
      size: 11,
      font: regularFont,
      color: inkMuted,
    });
    drawFooter(page, pageNumber);
    return { bytes: await doc.save(), songCount: 0, warnings };
  }

  songs.forEach((song, songIdx) => {
    if (songIdx > 0) {
      newPage();
    }

    const preferFlats = options.preferFlats ?? detectPreferFlats(song.key);
    const displayKey = song.key
      ? transposeKey(song.key, semitones, { preferFlats })
      : '';

    const titleClean = cleanText(song.title || 'Untitled Song').trim() || 'Untitled Song';
    const titleSize = 20;
    const titleWords = titleClean.split(/\s+/);
    let titleBuf = '';
    const flushTitleLine = (txt: string) => {
      ensureSpace(26);
      page.drawText(txt, {
        x: marginX,
        y,
        size: titleSize,
        font: boldFont,
        color: inkDark,
      });
      y -= 23;
    };
    for (const word of titleWords) {
      const candidate = titleBuf ? `${titleBuf} ${word}` : word;
      if (safeWidth(boldFont, candidate, titleSize) > contentWidth && titleBuf) {
        flushTitleLine(titleBuf);
        titleBuf = word;
      } else {
        titleBuf = candidate;
      }
    }
    if (titleBuf) flushTitleLine(titleBuf);

    const metaParts: string[] = [];
    if (displayKey) metaParts.push(`Key: ${cleanText(displayKey)}`);
    if (song.tempo) metaParts.push(`Tempo: ${cleanText(song.tempo)} BPM`);
    if (song.artist) metaParts.push(cleanText(song.artist));
    if (metaParts.length > 0) {
      page.drawText(metaParts.join('  |  '), {
        x: marginX,
        y,
        size: 10,
        font: regularFont,
        color: inkMuted,
      });
      y -= 14;
    }

    page.drawLine({
      start: { x: marginX, y },
      end: { x: pageWidth - marginX, y },
      thickness: 0.75,
      color: ruleColor,
    });
    y -= 18;

    const slides = expandSongSlides(song);
    const requestedLangs =
      options.languages && options.languages.length > 0
        ? options.languages
        : [song.primaryLang || 'en'];

    let skippedIndicLinesInSong = false;

    for (const slide of slides) {
      ensureSpace(44);
      const secLabel = cleanText(slide.label || slide.type).trim().toUpperCase() || 'SECTION';
      page.drawText(secLabel, {
        x: marginX,
        y,
        size: 9.5,
        font: boldFont,
        color: inkMuted,
      });
      y -= 14;

      const langsToPrint = requestedLangs.filter((lang) => {
        const val = slide.lyricsByLang[lang];
        return typeof val === 'string' && val.trim().length > 0;
      });
      // Fall back to first available non-empty language if requested language isn't present in this section
      const effectiveLangs =
        langsToPrint.length > 0
          ? langsToPrint
          : Object.keys(slide.lyricsByLang).filter((k) => (slide.lyricsByLang[k] || '').trim().length > 0).slice(0, 1);

      for (const lang of effectiveLangs) {
        const rawBlock = slide.lyricsByLang[lang] || '';
        const transposedBlock = showChords
          ? transposeChordPro(rawBlock, semitones, { preferFlats })
          : rawBlock;
        const rawLines = transposedBlock.replace(/\r\n?/g, '\n').split('\n');

        for (const rawLine of rawLines) {
          if (!rawLine.trim()) {
            y -= 8;
            continue;
          }

          if (hasIndicScript(rawLine) && !cleanText(rawLine.replace(/\[[^\]]+\]/g, '')).trim()) {
            skippedIndicLinesInSong = true;
            continue;
          }

          const parsed = parseChordLine(rawLine);
          if (showChords && parsed.hasChords) {
            ensureSpace(28);
            let x = marginX;
            const chordSize = 9.5;
            const lyricSize = 11;

            for (const seg of parsed.segments) {
              if (hasIndicScript(seg.text) || (seg.chord && hasIndicScript(seg.chord))) {
                skippedIndicLinesInSong = true;
              }
              const segChord = seg.chord ? cleanText(seg.chord) : '';
              const segText = cleanText(seg.text);

              const chordW = segChord ? safeWidth(boldFont, segChord, chordSize) + 5 : 0;
              const textW = safeWidth(regularFont, segText, lyricSize);
              const adv = Math.max(chordW, textW);

              if (x + adv > pageWidth - marginX && x > marginX) {
                y -= 28;
                ensureSpace(28);
                x = marginX;
              }

              if (segChord) {
                page.drawText(segChord, {
                  x,
                  y,
                  size: chordSize,
                  font: boldFont,
                  color: chordColor,
                });
              }
              if (segText) {
                page.drawText(segText, {
                  x,
                  y: y - 12,
                  size: lyricSize,
                  font: regularFont,
                  color: inkDark,
                });
              }
              x += adv;
            }
            y -= 27;
          } else {
            if (hasIndicScript(rawLine)) {
              skippedIndicLinesInSong = true;
            }
            const plain = cleanText(rawLine.replace(/\[[^\]]+\]/g, '')).trim();
            if (!plain) {
              continue;
            }
            const words = plain.split(/\s+/);
            let lineBuf = '';
            const lyricSize = 11;
            const flushLine = (txt: string) => {
              ensureSpace(16);
              page.drawText(txt, {
                x: marginX,
                y,
                size: lyricSize,
                font: regularFont,
                color: inkDark,
              });
              y -= 15;
            };
            for (const word of words) {
              const candidate = lineBuf ? `${lineBuf} ${word}` : word;
              if (safeWidth(regularFont, candidate, lyricSize) > contentWidth && lineBuf) {
                flushLine(lineBuf);
                lineBuf = word;
              } else {
                lineBuf = candidate;
              }
            }
            if (lineBuf) flushLine(lineBuf);
          }
        }
      }
      y -= 10;
    }

    if (skippedIndicLinesInSong) {
      ensureSpace(22);
      page.drawText(
        'Note: Tamil / Malayalam / Hindi lyrics are omitted in basic PDF export. Use Offline HTML Songbook or iPad View for full script support.',
        {
          x: marginX,
          y,
          size: 8.5,
          font: obliqueFont,
          color: inkMuted,
        },
      );
      y -= 16;
    }

    if (song.copyright.trim()) {
      ensureSpace(20);
      const copyClean = cleanText(song.copyright.trim());
      if (copyClean) {
        page.drawText(copyClean, {
          x: marginX,
          y: Math.max(marginBottom, y - 6),
          size: 8.5,
          font: obliqueFont,
          color: inkMuted,
        });
      }
    }
  });

  drawFooter(page, pageNumber);

  if (warnedIndic) {
    warnings.push(
      'Tamil, Malayalam, or Hindi text cannot be rendered by built-in PDF fonts and was skipped safely. Use Export Offline HTML Songbook or live iPad Chord View for full script fidelity.',
    );
  }
  if (warnedOtherNonLatin) {
    warnings.push(
      'Some special non-Latin characters were skipped because built-in PDF fonts only support Latin characters.',
    );
  }

  return {
    bytes: await doc.save(),
    songCount: songs.length,
    warnings,
  };
}

/**
 * Escapes JSON safely for embedding inside `<script type="application/json">`.
 * Neutralizes `<`, `>`, `&`, U+2028, and U+2029 so untrusted song text such as
 * `</script><img onerror=...>` can NEVER break out or execute.
 */
export function escapeJsonForScriptTag(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export interface OfflineHtmlOptions {
  title?: string;
  languages?: LanguagePack[];
  defaultLang?: string;
  generatedAt?: string;
}

/**
 * Generates a single self-contained, zero-external-URL, read-only offline HTML songbook.
 * All dynamic rendering uses `textContent` / `createElement` (never `innerHTML`).
 */
export function exportOfflineHtmlSongbook(
  songs: Song[],
  playlists: Playlist[],
  options: OfflineHtmlOptions = {},
): string {
  const title = (options.title || 'ChurchDesk Offline Songbook').trim() || 'ChurchDesk Offline Songbook';
  const generatedAt = options.generatedAt || new Date().toISOString();
  const safeDefaultLang = options.defaultLang || 'en';

  const payload = {
    title,
    generatedAt,
    defaultLang: safeDefaultLang,
    languages: (options.languages && options.languages.length > 0
      ? options.languages
      : [
          { code: 'en', label: 'English', nativeLabel: 'English' },
          { code: 'ta', label: 'Tamil', nativeLabel: 'தமிழ்' },
          { code: 'ml', label: 'Malayalam', nativeLabel: 'മലയാളം' },
          { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी' },
        ]
    ).map((l) => ({ code: l.code, label: l.label, nativeLabel: l.nativeLabel })),
    playlists: playlists.map((p) => ({
      id: p.id,
      name: p.name,
      items: p.items.map((i) => ({ id: i.id, songId: i.songId, title: i.title })),
    })),
    songs: songs.map((s) => ({
      id: s.id,
      title: s.title,
      artist: s.artist,
      copyright: s.copyright,
      key: s.key,
      tempo: s.tempo,
      primaryLang: s.primaryLang || 'en',
      slides: expandSongSlides(s),
    })),
  };

  const jsonData = escapeJsonForScriptTag(payload);
  const safeTitle = title
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; font-src data:;">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="theme-color" content="#1E1E1E">
<title>${safeTitle}</title>
<style>
  :root {
    --bg: #1e1e1e;
    --panel: #242424;
    --elev: #2d2d2d;
    --border: #3a3a3a;
    --text: #fdf7e8;
    --muted: #b9b1a0;
    --accent: #fcdf50;
    --accent-ink: #191818;
    --font-sans: "Noto Sans", "Noto Sans Tamil", "Noto Sans Malayalam", "Noto Sans Devanagari", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  }
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: var(--bg);
    color: var(--text);
    font-family: var(--font-sans);
    -webkit-text-size-adjust: 100%;
    min-height: 100vh;
  }
  header {
    position: sticky;
    top: 0;
    z-index: 10;
    background: #171717;
    border-bottom: 1px solid var(--border);
    padding: 10px 14px;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
  }
  .brand { font-weight: 700; font-size: 15px; display: flex; align-items: center; gap: 8px; }
  .badge { font-size: 11px; padding: 2px 8px; border-radius: 99px; background: #2c2814; color: var(--accent); border: 1px solid #5d4f18; }
  .controls { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
  button, select, input {
    background: var(--elev);
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 6px 10px;
    font-size: 13px;
    font-family: inherit;
    min-height: 36px;
  }
  button { cursor: pointer; }
  button.active { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); font-weight: 700; }
  .layout {
    display: grid;
    grid-template-columns: 270px 1fr;
    min-height: calc(100vh - 58px);
  }
  @media (max-width: 820px) {
    .layout { grid-template-columns: 1fr; }
    aside { border-right: none; border-bottom: 1px solid var(--border); max-height: 240px; }
  }
  aside {
    background: #191919;
    border-right: 1px solid var(--border);
    padding: 10px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .song-btn {
    width: 100%;
    text-align: left;
    padding: 8px 10px;
    border-radius: 8px;
    background: transparent;
    border: 1px solid transparent;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .song-btn:hover { background: var(--panel); }
  .song-btn.active { background: var(--panel); border-color: var(--accent); }
  .song-btn-title { font-weight: 600; color: var(--text); font-size: 14px; }
  .song-btn-meta { font-size: 11px; color: var(--muted); }
  main { padding: 20px 22px 64px; max-width: 920px; width: 100%; }
  .song-header { margin-bottom: 18px; padding-bottom: 12px; border-bottom: 1px solid var(--border); }
  .song-title { margin: 0 0 6px; font-size: 26px; font-weight: 700; }
  .song-meta { color: var(--muted); font-size: 13px; display: flex; flex-wrap: wrap; gap: 12px; }
  .lang-row { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
  .section {
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 14px 16px;
    margin-bottom: 14px;
  }
  .section-label {
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--accent);
    margin-bottom: 10px;
  }
  .lang-block { margin-bottom: 10px; }
  .lang-block:last-child { margin-bottom: 0; }
  .lang-tag { font-size: 10px; color: var(--muted); text-transform: uppercase; margin-bottom: 2px; }
  .chord-line {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    margin-bottom: 0.35em;
    line-height: 1.35;
  }
  .chord-seg {
    display: inline-flex;
    flex-direction: column;
    align-items: flex-start;
    white-space: pre;
    min-width: 0;
  }
  .chord {
    color: var(--accent);
    font-weight: 700;
    font-size: 0.85em;
    min-height: 1.15em;
    padding-right: 4px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  }
  .plain-line { white-space: pre-wrap; margin-bottom: 0.25em; line-height: 1.45; }
  .empty { color: var(--muted); padding: 24px 0; }
  footer { margin-top: 24px; color: var(--muted); font-size: 11.5px; }
</style>
</head>
<body>
<header>
  <div class="brand">
    <span id="book-title"></span>
    <span class="badge">Offline Read-Only Copy</span>
  </div>
  <div class="controls">
    <button type="button" id="tr-down" title="Transpose down">-</button>
    <button type="button" id="tr-reset" title="Reset key">0</button>
    <button type="button" id="tr-up" title="Transpose up">+</button>
    <button type="button" id="toggle-acc" title="Switch sharps and flats"># / b</button>
    <button type="button" id="font-down" title="Smaller text">A-</button>
    <button type="button" id="font-up" title="Larger text">A+</button>
    <button type="button" id="toggle-chords" class="active">Chords</button>
  </div>
</header>
<div class="layout">
  <aside>
    <select id="playlist-filter" aria-label="Filter by playlist"></select>
    <input id="search-input" type="search" placeholder="Search songs..." aria-label="Search songs">
    <div id="song-list"></div>
  </aside>
  <main id="song-view"></main>
</div>
<script id="churchdesk-data" type="application/json">${jsonData}</script>
<script>
(function () {
  'use strict';
  var dataEl = document.getElementById('churchdesk-data');
  var DATA = JSON.parse(dataEl.textContent || '{}');
  var SHARP = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
  var FLAT  = ['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];
  var MAP = {C:0,'B#':0,'C#':1,Db:1,D:2,'D#':3,Eb:3,E:4,Fb:4,F:5,'E#':5,'F#':6,Gb:6,G:7,'G#':8,Ab:8,A:9,'A#':10,Bb:10,B:11,Cb:11};
  var CHORD_RE = /^([A-G][#b]?)((?:6\\/9|maj|min|m|M|dim|aug|sus|add|no|alt|o|ø|°|\\+|-|\\d|\\([^)]*\\)|[#b]\\d+)*)(?:\\/([A-G][#b]?))?$/;

  function trNote(n, s, f) {
    var pc = MAP[n.replace(/♭/g,'b').replace(/♯/g,'#')];
    if (pc === undefined) return null;
    var arr = f ? FLAT : SHARP;
    return arr[((pc + s) % 12 + 12) % 12];
  }
  function trChord(ch, s, f) {
    var t = ch.trim();
    if (!t || /^(n\\.?c\\.?|tacet|hold|break|rest)$/i.test(t)) return ch;
    var m = CHORD_RE.exec(t.replace(/♭/g,'b').replace(/♯/g,'#'));
    if (!m) return ch;
    var r = trNote(m[1], s, f);
    if (!r) return ch;
    var out = r + (m[2] || '');
    if (m[3]) {
      var b = trNote(m[3], s, f);
      if (!b) return ch;
      out += '/' + b;
    }
    return out;
  }
  function trLine(line, s, f) {
    return line.replace(/\\[([^\\]]+)\\]/g, function (full, inner) {
      var next = trChord(inner, s, f);
      return next === inner ? full : '[' + next + ']';
    });
  }
  function parseChordLine(line) {
    var re = /\\[([^\\]]+)\\]/g, segs = [], last = 0, pending = null, has = false, m;
    while ((m = re.exec(line)) !== null) {
      var before = line.slice(last, m.index);
      if (before.length > 0 || pending !== null) segs.push({ chord: pending, text: before });
      pending = m[1].trim();
      has = true;
      last = re.lastIndex;
    }
    var tail = line.slice(last);
    if (tail.length > 0 || pending !== null) segs.push({ chord: pending, text: tail });
    if (segs.length === 0) segs.push({ chord: null, text: '' });
    return { segs: segs, hasChords: has };
  }

  var state = {
    songId: DATA.songs && DATA.songs[0] ? DATA.songs[0].id : null,
    playlistId: 'all',
    search: '',
    transpose: 0,
    preferFlats: false,
    fontSize: 18,
    showChords: true,
    selectedLangs: [DATA.defaultLang || 'en']
  };

  document.getElementById('book-title').textContent = DATA.title || 'ChurchDesk Offline Songbook';

  var plSelect = document.getElementById('playlist-filter');
  var allOpt = document.createElement('option');
  allOpt.value = 'all';
  allOpt.textContent = 'All Songs (' + (DATA.songs ? DATA.songs.length : 0) + ')';
  plSelect.appendChild(allOpt);
  (DATA.playlists || []).forEach(function (p) {
    var opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = 'Playlist: ' + p.name + ' (' + p.items.length + ')';
    plSelect.appendChild(opt);
  });

  function getFilteredSongs() {
    var songs = DATA.songs || [];
    if (state.playlistId !== 'all') {
      var pl = (DATA.playlists || []).find(function (p) { return p.id === state.playlistId; });
      if (pl) {
        var byId = {};
        songs.forEach(function (s) { byId[s.id] = s; });
        songs = pl.items.map(function (it) { return byId[it.songId]; }).filter(Boolean);
      }
    }
    var q = state.search.trim().toLowerCase();
    if (!q) return songs;
    return songs.filter(function (s) {
      return (s.title || '').toLowerCase().indexOf(q) !== -1 ||
             (s.artist || '').toLowerCase().indexOf(q) !== -1;
    });
  }

  function renderList() {
    var listEl = document.getElementById('song-list');
    listEl.textContent = '';
    var items = getFilteredSongs();
    if (items.length === 0) {
      var empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'No matching songs.';
      listEl.appendChild(empty);
      return;
    }
    items.forEach(function (s) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'song-btn' + (s.id === state.songId ? ' active' : '');
      var t = document.createElement('span');
      t.className = 'song-btn-title';
      t.textContent = s.title || s.id;
      var meta = document.createElement('span');
      meta.className = 'song-btn-meta';
      var parts = [];
      if (s.key) parts.push('Key ' + trChord(s.key, state.transpose, state.preferFlats));
      if (s.artist) parts.push(s.artist);
      meta.textContent = parts.join(' • ') || 'Song';
      btn.appendChild(t);
      btn.appendChild(meta);
      btn.addEventListener('click', function () {
        state.songId = s.id;
        renderList();
        renderSong();
      });
      listEl.appendChild(btn);
    });
  }

  function availableLangsForSong(song) {
    var seen = {};
    (song.slides || []).forEach(function (sl) {
      Object.keys(sl.lyricsByLang || {}).forEach(function (code) {
        if ((sl.lyricsByLang[code] || '').trim()) seen[code] = true;
      });
    });
    var list = Object.keys(seen);
    return list.length ? list : [song.primaryLang || 'en'];
  }

  function langLabel(code) {
    var found = (DATA.languages || []).find(function (l) { return l.code === code; });
    return found ? (found.nativeLabel || found.label) : code.toUpperCase();
  }

  function renderSong() {
    var main = document.getElementById('song-view');
    main.textContent = '';
    var song = (DATA.songs || []).find(function (s) { return s.id === state.songId; });
    if (!song) {
      var empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'Select a song from the list.';
      main.appendChild(empty);
      return;
    }

    var hdr = document.createElement('div');
    hdr.className = 'song-header';
    var h1 = document.createElement('h1');
    h1.className = 'song-title';
    h1.textContent = song.title || song.id;
    hdr.appendChild(h1);

    var meta = document.createElement('div');
    meta.className = 'song-meta';
    if (song.key) {
      var ks = document.createElement('span');
      ks.textContent = 'Key: ' + trChord(song.key, state.transpose, state.preferFlats) +
        (state.transpose !== 0 ? ' (orig ' + song.key + ')' : '');
      meta.appendChild(ks);
    }
    if (song.tempo) {
      var ts = document.createElement('span');
      ts.textContent = 'Tempo: ' + song.tempo + ' BPM';
      meta.appendChild(ts);
    }
    if (song.artist) {
      var ar = document.createElement('span');
      ar.textContent = song.artist;
      meta.appendChild(ar);
    }
    hdr.appendChild(meta);

    var availLangs = availableLangsForSong(song);
    if (availLangs.length > 1) {
      var lr = document.createElement('div');
      lr.className = 'lang-row';
      availLangs.forEach(function (code) {
        var b = document.createElement('button');
        b.type = 'button';
        var on = state.selectedLangs.indexOf(code) !== -1;
        b.className = on ? 'active' : '';
        b.textContent = langLabel(code);
        b.addEventListener('click', function () {
          var idx = state.selectedLangs.indexOf(code);
          if (idx !== -1) {
            if (state.selectedLangs.length > 1) state.selectedLangs.splice(idx, 1);
          } else {
            state.selectedLangs.push(code);
          }
          renderSong();
        });
        lr.appendChild(b);
      });
      hdr.appendChild(lr);
    }
    main.appendChild(hdr);

    var activeLangs = state.selectedLangs.filter(function (c) { return availLangs.indexOf(c) !== -1; });
    if (activeLangs.length === 0) activeLangs = [availLangs[0]];

    (song.slides || []).forEach(function (sl) {
      var card = document.createElement('section');
      card.className = 'section';
      card.style.fontSize = state.fontSize + 'px';
      var lbl = document.createElement('div');
      lbl.className = 'section-label';
      lbl.textContent = sl.label || sl.type;
      card.appendChild(lbl);

      activeLangs.forEach(function (code) {
        var raw = (sl.lyricsByLang && sl.lyricsByLang[code]) || '';
        if (!raw.trim()) return;
        var block = document.createElement('div');
        block.className = 'lang-block';
        if (activeLangs.length > 1) {
          var lt = document.createElement('div');
          lt.className = 'lang-tag';
          lt.textContent = langLabel(code);
          block.appendChild(lt);
        }
        var lines = raw.replace(/\\r\\n?/g, '\\n').split('\\n');
        lines.forEach(function (line) {
          if (!line.trim()) return;
          if (state.showChords) {
            var tr = trLine(line, state.transpose, state.preferFlats);
            var parsed = parseChordLine(tr);
            if (parsed.hasChords) {
              var row = document.createElement('div');
              row.className = 'chord-line';
              parsed.segs.forEach(function (seg) {
                var sp = document.createElement('span');
                sp.className = 'chord-seg';
                var ch = document.createElement('span');
                ch.className = 'chord';
                ch.textContent = seg.chord || ' ';
                var tx = document.createElement('span');
                tx.textContent = seg.text || ' ';
                sp.appendChild(ch);
                sp.appendChild(tx);
                row.appendChild(sp);
              });
              block.appendChild(row);
              return;
            }
          }
          var plain = document.createElement('div');
          plain.className = 'plain-line';
          plain.textContent = line.replace(/\\[[^\\]]+\\]/g, '').replace(/[ \\t]{2,}/g, ' ').trimEnd();
          block.appendChild(plain);
        });
        card.appendChild(block);
      });
      main.appendChild(card);
    });

    if (song.copyright) {
      var cp = document.createElement('footer');
      cp.textContent = song.copyright;
      main.appendChild(cp);
    }
    var foot = document.createElement('footer');
    foot.textContent = 'Exported from ChurchDesk on ' + (DATA.generatedAt || '').slice(0, 10) + ' • Works 100% offline';
    main.appendChild(foot);
  }

  function syncToolbar() {
    document.getElementById('tr-reset').textContent = state.transpose > 0 ? '+' + state.transpose : String(state.transpose);
    document.getElementById('toggle-acc').textContent = state.preferFlats ? 'b' : '#';
    document.getElementById('toggle-chords').className = state.showChords ? 'active' : '';
  }

  document.getElementById('tr-down').addEventListener('click', function () {
    state.transpose = Math.max(-12, state.transpose - 1);
    syncToolbar(); renderList(); renderSong();
  });
  document.getElementById('tr-up').addEventListener('click', function () {
    state.transpose = Math.min(12, state.transpose + 1);
    syncToolbar(); renderList(); renderSong();
  });
  document.getElementById('tr-reset').addEventListener('click', function () {
    state.transpose = 0;
    syncToolbar(); renderList(); renderSong();
  });
  document.getElementById('toggle-acc').addEventListener('click', function () {
    state.preferFlats = !state.preferFlats;
    syncToolbar(); renderList(); renderSong();
  });
  document.getElementById('font-down').addEventListener('click', function () {
    state.fontSize = Math.max(12, state.fontSize - 2);
    renderSong();
  });
  document.getElementById('font-up').addEventListener('click', function () {
    state.fontSize = Math.min(34, state.fontSize + 2);
    renderSong();
  });
  document.getElementById('toggle-chords').addEventListener('click', function () {
    state.showChords = !state.showChords;
    syncToolbar(); renderSong();
  });
  plSelect.addEventListener('change', function () {
    state.playlistId = plSelect.value;
    renderList();
  });
  document.getElementById('search-input').addEventListener('input', function (e) {
    state.search = e.target.value || '';
    renderList();
  });

  syncToolbar();
  renderList();
  renderSong();
})();
</script>
</body>
</html>
`;
}
