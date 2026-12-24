import { describe, expect, it } from 'vitest';
import {
  deleteSection,
  duplicateSection,
  mergeSectionWithNext,
  moveSection,
  parseSectionHeading,
  parseSectionOrderInput,
  splitRawLyricsToSong,
  splitSectionAtLine,
} from '../src/shared/quickImport';

describe('Quick Import auto-splitter & manual section transforms', () => {
  it('detects common worship section headings in multiple styles', () => {
    expect(parseSectionHeading('Verse 1:')).toEqual({ type: 'verse', label: 'Verse 1' });
    expect(parseSectionHeading('[Chorus]')).toEqual({ type: 'chorus', label: 'Chorus' });
    expect(parseSectionHeading('Pre-Chorus')).toEqual({ type: 'prechorus', label: 'PreChorus' });
    expect(parseSectionHeading('(Bridge 2)')).toEqual({ type: 'bridge', label: 'Bridge 2' });
    expect(parseSectionHeading('Just a lyric line about grace')).toBeNull();
  });

  it('splits pasted lyrics, preserves inline chords, and reuses IDs for repeated choruses', () => {
    const raw = `Verse 1
[G]Line one of verse one
Line two of verse one

Chorus
Praise the Lord forever
Sing His holy name

Verse 2
Line one of verse two
Line two of verse two

Chorus
Praise the Lord forever
Sing His holy name`;

    const song = splitRawLyricsToSong(raw, { title: 'Praise Song', primaryLang: 'en' });
    expect(song.title).toBe('Praise Song');
    expect(song.sections).toHaveLength(3); // v1, c1, v2 (repeated chorus deduplicated!)
    expect(song.sectionOrder).toEqual(['v1', 'c1', 'v2', 'c1']);
    expect(song.sections[0].lyricsByLang.en).toContain('[G]Line one');
  });

  it('splits blank-line stanzas even without explicit headings', () => {
    const raw = `First line
Second line

Third line
Fourth line`;
    const song = splitRawLyricsToSong(raw);
    expect(song.sections).toHaveLength(2);
    expect(song.sections.map((s) => s.id)).toEqual(['v1', 'v2']);
  });

  it('handles manual transforms: move, split, merge, duplicate, delete, order edit', () => {
    const base = splitRawLyricsToSong(
      `Verse 1\nLine A\nLine B\nLine C\nLine D\n\nChorus\nChorus line`,
      { title: 'Edit Me' },
    );
    // Attach Tamil translation on v1 and c1
    base.sections[0].lyricsByLang.ta = 'வரி 1\nவரி 2';
    base.sections[1].lyricsByLang.ta = 'பல்லவி';

    // Move syncs simple 1:1 sectionOrder so slide grid actually reorders
    const moved = moveSection(base, 0, 1);
    expect(moved.sections.map((s) => s.id)).toEqual(['c1', 'v1']);
    expect(moved.sectionOrder).toEqual(['c1', 'v1']);

    // Move preserves complex repeated-chorus arrangements
    const repeated = { ...base, sectionOrder: ['v1', 'c1', 'v1', 'c1'] };
    const movedRepeated = moveSection(repeated, 0, 1);
    expect(movedRepeated.sections.map((s) => s.id)).toEqual(['c1', 'v1']);
    expect(movedRepeated.sectionOrder).toEqual(['v1', 'c1', 'v1', 'c1']);

    // Split v1 at line 2 -> creates new id right after v1 in sectionOrder
    const split = splitSectionAtLine(base, 0, 'en', 2);
    expect(split.sections).toHaveLength(3);
    expect(split.sections[0].lyricsByLang.en).toBe('Line A\nLine B');
    expect(split.sections[1].lyricsByLang.en).toBe('Line C\nLine D');
    expect(split.sectionOrder[0]).toBe('v1');
    expect(split.sectionOrder[1]).toBe(split.sections[1].id);

    // Merge preserves both English and Tamil translations
    const merged = mergeSectionWithNext(base, 0);
    expect(merged.sections).toHaveLength(1);
    expect(merged.sections[0].lyricsByLang.en).toContain('Line A');
    expect(merged.sections[0].lyricsByLang.en).toContain('Chorus line');
    expect(merged.sections[0].lyricsByLang.ta).toContain('வரி 1');
    expect(merged.sections[0].lyricsByLang.ta).toContain('பல்லவி');

    // Duplicate inserts directly after original in sectionOrder
    const duped = duplicateSection(base, 0);
    expect(duped.sections).toHaveLength(3);
    expect(duped.sectionOrder).toEqual(['v1', duped.sections[1].id, 'c1']);

    // Delete (never allows deleting last remaining section)
    const deletedOne = deleteSection(base, 1);
    expect(deletedOne.sections).toHaveLength(1);
    const tryDeleteLast = deleteSection(deletedOne, 0);
    expect(tryDeleteLast.sections).toHaveLength(1);

    // Arrangement input filters unknown IDs safely
    expect(parseSectionOrderInput('v1 bogus c1 v1', ['v1', 'c1'])).toEqual(['v1', 'c1', 'v1']);
  });
});
