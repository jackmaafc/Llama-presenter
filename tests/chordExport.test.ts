import { describe, expect, it } from 'vitest';
import { parseChordPro } from '../src/shared/chordpro';
import { SEED_SONGS } from '../src/shared/seedSongs';
import type { Playlist, Song } from '../src/shared/types';
import {
  escapeJsonForScriptTag,
  exportChordPdfBytes,
  exportOfflineHtmlSongbook,
} from '../electron/services/chordExport';

describe('Option C Offline Exporters (PDF & Offline HTML Songbook)', () => {
  it('generates valid %PDF- bytes without crashing on Tamil, Malayalam, or Hindi lyrics', async () => {
    const songs = SEED_SONGS.map((s) => parseChordPro(s.content, s.filename));
    const result = await exportChordPdfBytes(songs, {
      title: 'Sunday Chord Book',
      showChords: true,
      languages: ['en', 'ta', 'ml', 'hi'],
    });

    expect(result.songCount).toBe(songs.length);
    expect(result.bytes.length).toBeGreaterThan(1000);
    const header = Buffer.from(result.bytes.slice(0, 5)).toString('ascii');
    expect(header).toBe('%PDF-');
    expect(result.warnings.some((w) => w.includes('Tamil') || w.includes('Offline HTML'))).toBe(true);
  });

  it('handles empty song arrays cleanly when exporting PDF', async () => {
    const result = await exportChordPdfBytes([], { title: 'Empty Book' });
    expect(result.songCount).toBe(0);
    expect(Buffer.from(result.bytes.slice(0, 5)).toString('ascii')).toBe('%PDF-');
  });

  it('warns on mixed English+Indic chord lines and wraps long titles without crashing PDF export', async () => {
    const song: Song = {
      id: 'mixed-long',
      filename: 'mixed-long.cho',
      title: 'A Very Long Worship Song Title That Should Wrap Cleanly Across Multiple Lines In PDF Export',
      altTitles: [],
      artist: 'Choir',
      copyright: '',
      key: 'C',
      tempo: '90',
      sectionOrder: ['v1'],
      notes: '',
      primaryLang: 'en',
      sections: [
        {
          id: 'v1',
          type: 'verse',
          label: 'Verse 1',
          defaultLang: 'en',
          lyricsByLang: {
            en: '[C6/9]Praise Him [G]அல்லேலூயா',
          },
        },
      ],
      updatedAt: new Date().toISOString(),
    };
    const result = await exportChordPdfBytes([song], { showChords: true, semitones: 2 });
    expect(result.songCount).toBe(1);
    expect(Buffer.from(result.bytes.slice(0, 5)).toString('ascii')).toBe('%PDF-');
    expect(result.warnings.some((w) => w.includes('Tamil'))).toBe(true);
  });

  it('escapes </script> and HTML injection payloads safely in offline HTML songbook with zero external URLs', () => {
    const hostileSong: Song = {
      id: 'xss-test',
      filename: 'xss-test.cho',
      title: '</script><img src=x onerror=alert(1)>',
      altTitles: [],
      artist: '<script>alert("xss")</script>',
      copyright: 'Public Domain',
      key: 'G',
      tempo: '80',
      sectionOrder: ['v1'],
      notes: '',
      primaryLang: 'en',
      sections: [
        {
          id: 'v1',
          type: 'verse',
          label: 'Verse 1 </script>',
          defaultLang: 'en',
          lyricsByLang: {
            en: '[G]Sing <b>loud</b> </script><script>alert(2)</script>',
            ta: '[C]அதிசய கிருபை',
            ml: '[D]അത്ഭുത കൃപ',
            hi: '[Em]अद्भुत अनुग्रह',
          },
        },
      ],
      updatedAt: new Date().toISOString(),
    };

    const playlists: Playlist[] = [
      {
        id: 'pl-xss',
        name: '"><svg onload=alert(3)>',
        items: [{ id: 'i1', songId: hostileSong.id, title: hostileSong.title }],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ];

    const escaped = escapeJsonForScriptTag({ bad: '</script><img onerror=1>' });
    expect(escaped).not.toContain('</script>');
    expect(escaped).not.toContain('<img');
    expect(escaped).toContain('\\u003c/script\\u003e');

    const html = exportOfflineHtmlSongbook([hostileSong], playlists, {
      title: 'Test Songbook <script>',
    });

    // Ensure embedded JSON script payload never contains raw </script> or <img
    const match = /<script id="churchdesk-data" type="application\/json">([\s\S]*?)<\/script>/.exec(html);
    expect(match).not.toBeNull();
    const jsonBlock = match![1];
    expect(jsonBlock).not.toContain('<');
    expect(jsonBlock).not.toContain('>');
    expect(jsonBlock).not.toContain('&');

    // Parse embedded JSON back and verify multilingual text survives intact
    const parsedData = JSON.parse(jsonBlock);
    expect(parsedData.songs[0].title).toBe('</script><img src=x onerror=alert(1)>');
    expect(parsedData.songs[0].slides[0].lyricsByLang.ta).toBe('[C]அதிசய கிருபை');
    expect(parsedData.songs[0].slides[0].lyricsByLang.ml).toBe('[D]അത്ഭുത കൃപ');
    expect(parsedData.songs[0].slides[0].lyricsByLang.hi).toBe('[Em]अद्भुत अनुग्रह');

    // Ensure zero external HTTP/HTTPS URLs and zero innerHTML usage
    expect(html).not.toMatch(/https?:\/\//i);
    expect(html).not.toContain('innerHTML');
    expect(html).toContain("default-src 'none'");
  });
});
