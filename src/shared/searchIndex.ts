import { getSongLanguages, normalizeText, stripChords } from './chordpro';
import type { SearchIndexData, SearchIndexDocument, SearchResult, Song } from './types';

export const SEARCH_INDEX_VERSION = 1;

/** Unicode NFC + lowercase + collapsed whitespace normalization safe for Latin, Tamil, Malayalam, Hindi. */
export function normalizeForSearch(input: string): string {
  return normalizeText(input)
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Builds a rebuildable JSON search index strictly from parsed ChordPro Song objects. */
export function buildSearchIndex(songs: Song[], builtAt = new Date().toISOString()): SearchIndexData {
  const documents: SearchIndexDocument[] = songs.map((song) => {
    const titleNorm = normalizeForSearch(song.title);
    const altTitlesNorm = song.altTitles.map((a) => normalizeForSearch(a)).filter(Boolean);
    const artistNorm = normalizeForSearch(song.artist);
    const lyricsByLangNorm: Record<string, string> = {};

    for (const section of song.sections) {
      for (const [lang, rawLyrics] of Object.entries(section.lyricsByLang)) {
        const cleanLyrics = normalizeForSearch(stripChords(rawLyrics || ''));
        if (!cleanLyrics) continue;
        lyricsByLangNorm[lang] = lyricsByLangNorm[lang]
          ? `${lyricsByLangNorm[lang]}\n${cleanLyrics}`
          : cleanLyrics;
      }
    }

    const fullParts = [
      titleNorm,
      ...altTitlesNorm,
      artistNorm,
      ...Object.values(lyricsByLangNorm),
    ].filter(Boolean);

    return {
      songId: song.id,
      filename: song.filename,
      title: song.title,
      titleNorm,
      altTitles: [...song.altTitles],
      altTitlesNorm,
      artist: song.artist,
      artistNorm,
      languages: getSongLanguages(song),
      lyricsByLangNorm,
      fullTextNorm: fullParts.join(' '),
      updatedAt: song.updatedAt,
    };
  });

  documents.sort((a, b) => a.title.localeCompare(b.title));

  return {
    version: SEARCH_INDEX_VERSION,
    builtAt,
    songCount: documents.length,
    documents,
  };
}

/** Builds a short matching excerpt around the query (safe for Indic scripts). */
function extractSnippet(doc: SearchIndexDocument, normQuery: string): string {
  const firstToken = normQuery.split(' ')[0] || normQuery;
  for (const text of Object.values(doc.lyricsByLangNorm)) {
    const idx = text.indexOf(firstToken);
    if (idx !== -1) {
      const start = Math.max(0, idx - 24);
      const end = Math.min(text.length, idx + firstToken.length + 48);
      const prefix = start > 0 ? '…' : '';
      const suffix = end < text.length ? '…' : '';
      return `${prefix}${text.slice(start, end).trim()}${suffix}`;
    }
  }
  if (doc.artist) return doc.artist;
  const anyLyric = Object.values(doc.lyricsByLangNorm)[0] || '';
  return anyLyric.slice(0, 72) + (anyLyric.length > 72 ? '…' : '');
}

/**
 * Searches the rebuildable index across title, alternate titles, artist,
 * and every language's lyrics. Works cleanly with Tamil, Malayalam, and Hindi substrings.
 */
export function searchIndex(index: SearchIndexData, rawQuery: string): SearchResult[] {
  const normQuery = normalizeForSearch(rawQuery);
  if (!normQuery) {
    return index.documents.map((doc) => ({
      songId: doc.songId,
      title: doc.title,
      altTitles: doc.altTitles,
      artist: doc.artist,
      languages: doc.languages,
      matchedIn: [],
      snippet: doc.artist || Object.values(doc.lyricsByLangNorm)[0]?.slice(0, 64) || '',
    }));
  }

  const tokens = normQuery.split(' ').filter(Boolean);
  const scored: Array<{ score: number; result: SearchResult }> = [];

  for (const doc of index.documents) {
    const allTokensPresent = tokens.every((token) => doc.fullTextNorm.includes(token));
    if (!allTokensPresent) continue;

    const matchedIn: SearchResult['matchedIn'] = [];
    let score = 0;

    if (doc.titleNorm === normQuery) {
      score += 200;
      matchedIn.push('title');
    } else if (doc.titleNorm.startsWith(normQuery)) {
      score += 120;
      matchedIn.push('title');
    } else if (tokens.every((t) => doc.titleNorm.includes(t))) {
      score += 90;
      matchedIn.push('title');
    } else if (tokens.some((t) => doc.titleNorm.includes(t))) {
      score += 40;
      matchedIn.push('title');
    }

    if (doc.altTitlesNorm.some((alt) => alt.includes(normQuery))) {
      score += 75;
      matchedIn.push('altTitle');
    } else if (doc.altTitlesNorm.some((alt) => tokens.some((t) => alt.includes(t)))) {
      score += 35;
      matchedIn.push('altTitle');
    }

    if (doc.artistNorm && tokens.every((t) => doc.artistNorm.includes(t))) {
      score += 30;
      matchedIn.push('artist');
    }

    const lyricValues = Object.values(doc.lyricsByLangNorm);
    if (lyricValues.some((text) => text.includes(normQuery))) {
      score += 25;
      matchedIn.push('lyrics');
    } else if (lyricValues.some((text) => tokens.some((t) => text.includes(t)))) {
      score += 15;
      matchedIn.push('lyrics');
    }

    scored.push({
      score,
      result: {
        songId: doc.songId,
        title: doc.title,
        altTitles: doc.altTitles,
        artist: doc.artist,
        languages: doc.languages,
        matchedIn,
        snippet: extractSnippet(doc, normQuery),
      },
    });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.result.title.localeCompare(b.result.title);
  });

  return scored.map((entry) => entry.result);
}

/** Builds a safe, encoded Google web-search URL for missing lyrics (never scrapes!). */
export function buildWebLyricsSearchUrl(query: string): string {
  const cleaned = query.trim().slice(0, 160);
  const fullQuery = cleaned ? `${cleaned} lyrics` : 'church hymn lyrics';
  return `https://www.google.com/search?q=${encodeURIComponent(fullQuery)}`;
}
