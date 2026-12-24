import { describe, expect, it } from 'vitest';
import {
  expandSongSlides,
  getSongLanguages,
  parseChordLine,
  parseChordPro,
  serializeChordPro,
  slugifySongId,
  stripChords,
} from '../src/shared/chordpro';
import { SEED_SONGS } from '../src/shared/seedSongs';

describe('ChordPro UTF-8 round-trip & parsing', () => {
  it('round-trips English, Tamil, Malayalam, and Hindi with inline chords and fixed section IDs', () => {
    const amazingSeed = SEED_SONGS.find((s) => s.filename === 'amazing-grace.cho')!;
    const parsed = parseChordPro(amazingSeed.content, amazingSeed.filename);

    expect(parsed.title).toBe('Amazing Grace');
    expect(parsed.altTitles).toEqual(['அதிசய கிருபை', 'അത്ഭുത കൃപ', 'अद्भुत अनुग्रह']);
    expect(parsed.artist).toBe('John Newton (1779)');
    expect(parsed.copyright).toBe('Public Domain');
    expect(parsed.key).toBe('G');
    expect(parsed.tempo).toBe('72');
    expect(parsed.sectionOrder).toEqual(['v1', 'v2', 'v3', 'v4']);
    expect(getSongLanguages(parsed).sort()).toEqual(['en', 'hi', 'ml', 'ta']);

    const v1 = parsed.sections.find((s) => s.id === 'v1')!;
    expect(v1.lyricsByLang.en).toContain('A[G]mazing grace');
    expect(v1.lyricsByLang.ta).toContain('அதிசய கிருபை');
    expect(v1.lyricsByLang.ml).toContain('അത്ഭുത കൃപ');
    expect(v1.lyricsByLang.hi).toContain('अद्भुत अनुग्रह');

    // Serialize and re-parse -> must stay identical in structure & text
    const serialized = serializeChordPro(parsed);
    const reparsed = parseChordPro(serialized, parsed.filename);
    expect(reparsed.title).toBe(parsed.title);
    expect(reparsed.altTitles).toEqual(parsed.altTitles);
    expect(reparsed.sectionOrder).toEqual(parsed.sectionOrder);
    expect(reparsed.sections).toEqual(parsed.sections);
    expect(reparsed.notes).toBe(parsed.notes);
  });

  it('expands sectionOrder including repeated choruses and preserves inline chords', () => {
    const sample = `{title: Test Hymn}
{x_section_order: v1 c1 v2 c1}
{x_notes: First line\\nSecond line}

{start_of_verse: id=v1 label="Verse 1"}
[G]Line one [Am7]here [D/F#]now
{end_of_verse}

{start_of_chorus: id=c1 label="Chorus"}
[C]Sing praise [G]forever
{end_of_chorus}

{start_of_verse: id=v2 label="Verse 2"}
[Em]Line two here
{end_of_verse}
`;
    const song = parseChordPro(sample, 'test-hymn.cho');
    expect(song.notes).toBe('First line\nSecond line');

    const slides = expandSongSlides(song);
    expect(slides.map((s) => s.sectionId)).toEqual(['v1', 'c1', 'v2', 'c1']);
    expect(slides[1].label).toBe('Chorus');
    expect(slides[3].slideKey).toBe('3:c1');
  });

  it('handles Windows CRLF endings and strips inline chords cleanly', () => {
    const crlf = '{title: CRLF Song}\r\n{start_of_verse: id=v1 label="Verse 1"}\r\n[G]Grace [C]and [D/F#]peace\r\n{end_of_verse}\r\n';
    const song = parseChordPro(crlf, 'crlf-song.cho');
    expect(song.sections[0].lyricsByLang.en).toBe('[G]Grace [C]and [D/F#]peace');
    expect(stripChords(song.sections[0].lyricsByLang.en)).toBe('Grace and peace');
  });

  it('parses chord lines into aligned segments for stage/editor views', () => {
    const parsed = parseChordLine('A[G]mazing grace how [Am7]sweet');
    expect(parsed.hasChords).toBe(true);
    expect(parsed.segments).toEqual([
      { chord: null, text: 'A' },
      { chord: 'G', text: 'mazing grace how ' },
      { chord: 'Am7', text: 'sweet' },
    ]);

    const plain = parseChordLine('No chords here');
    expect(plain.hasChords).toBe(false);
  });

  it('falls back gracefully for plain lyric files without start_of_* blocks', () => {
    const plain = `{title: Simple Song}

First stanza line one
First stanza line two

Second stanza line one`;
    const song = parseChordPro(plain, 'simple.cho');
    expect(song.sections).toHaveLength(2);
    expect(song.sections[0].id).toBe('v1');
    expect(song.sections[1].id).toBe('v2');
  });

  it('slugifies titles safely including Tamil-only titles and Windows reserved names', () => {
    expect(slugifySongId('Holy, Holy, Holy!')).toBe('holy-holy-holy');
    expect(slugifySongId('CON')).toBe('con-song');
    const taSlug = slugifySongId('அதிசய கிருபை');
    expect(taSlug).toMatch(/^song-[a-z0-9]+$/);
  });

  it('assigns sequential labels when explicit section IDs omit label attribute', () => {
    const sample = `{title: No Labels}
{start_of_verse: id=v1}
First verse
{end_of_verse}
{start_of_verse: id=v2}
Second verse
{end_of_verse}
{start_of_chorus: id=c1}
Chorus text
{end_of_chorus}
{start_of_verse: id=v3 lang=ta}
மூன்றாவது வசனம்
{end_of_verse}
`;
    const song = parseChordPro(sample, 'no-labels.cho');
    expect(song.sections.map((s) => s.label)).toEqual(['Verse 1', 'Verse 2', 'Chorus 1', 'Verse 3']);
  });

  it('skips comment directives inside blocks without dropping arbitrary braced lyrics', () => {
    const sample = `{title: Braces Test}
{start_of_verse: id=v1 label="Verse 1"}
{comment: Repeat twice softly}
Sing {Hallelujah} together
{Praise the Lord}
{end_of_verse}
`;
    const song = parseChordPro(sample, 'braces-test.cho');
    expect(song.sections[0].lyricsByLang.en).toBe('Sing {Hallelujah} together\n{Praise the Lord}');
  });
});
