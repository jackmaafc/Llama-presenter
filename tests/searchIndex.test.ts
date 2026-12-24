import { describe, expect, it } from 'vitest';
import { parseChordPro } from '../src/shared/chordpro';
import { buildSearchIndex, buildWebLyricsSearchUrl, searchIndex } from '../src/shared/searchIndex';
import { SEED_SONGS } from '../src/shared/seedSongs';

describe('Rebuildable multilingual search index', () => {
  const songs = SEED_SONGS.map((s) => parseChordPro(s.content, s.filename));
  const index = buildSearchIndex(songs);

  it('indexes all seeded songs and returns everything for an empty query', () => {
    expect(index.songCount).toBe(4);
    expect(searchIndex(index, '')).toHaveLength(4);
  });

  it('finds songs by title, alternate title, artist, and English lyrics', () => {
    expect(searchIndex(index, 'Doxology')[0]?.songId).toBe('doxology');
    expect(searchIndex(index, 'Old Hundredth')[0]?.songId).toBe('doxology');
    expect(searchIndex(index, 'Slane')[0]?.songId).toBe('be-thou-my-vision');
    expect(searchIndex(index, 'John Newton')[0]?.songId).toBe('amazing-grace');
    expect(searchIndex(index, 'golden crowns')[0]?.songId).toBe('holy-holy-holy');
  });

  it('finds songs by Tamil, Malayalam, and Hindi substrings (NFC normalized)', () => {
    const taRes = searchIndex(index, 'அதிசய');
    expect(taRes.map((r) => r.songId)).toContain('amazing-grace');

    const mlRes = searchIndex(index, 'രക്ഷിച്ചു');
    expect(mlRes.map((r) => r.songId)).toContain('amazing-grace');

    const hiRes = searchIndex(index, 'अनुग्रह');
    expect(hiRes.map((r) => r.songId)).toContain('amazing-grace');

    // NFD decomposed query still matches NFC normalized index
    const nfdQuery = 'अनुग्रह'.normalize('NFD');
    expect(searchIndex(index, nfdQuery).map((r) => r.songId)).toContain('amazing-grace');
  });

  it('does not falsely match inline ChordPro chord names like Am7', () => {
    const res = searchIndex(index, 'am7');
    expect(res).toHaveLength(0);
  });

  it('builds encoded HTTPS Google search URL for web lyrics fallback', () => {
    const url = buildWebLyricsSearchUrl('അത്ഭുത കൃപ hymn');
    expect(url.startsWith('https://www.google.com/search?q=')).toBe(true);
    expect(url).toContain(encodeURIComponent('lyrics'));
  });
});
