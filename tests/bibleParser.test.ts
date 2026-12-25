import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  assertSafeXmlContent,
  decodeXmlEntities,
  MAX_BIBLE_FILE_BYTES,
  parseBibleContent,
  previewBibleFile,
} from '../electron/services/bibleParser';
import {
  BIBLE_BOOKS,
  buildPassageCards,
  mergeVerseCards,
  parseBibleReference,
  searchBibleText,
  splitVerseCard,
  type BibleTranslation,
} from '../src/shared/bible';
import { SEED_BIBLES } from '../src/shared/seedBibles';

describe('Bible canonical table, reference parser, sync alignment & keyword search', () => {
  it('defines all 66 canonical Protestant books (39 OT + 27 NT)', () => {
    expect(BIBLE_BOOKS).toHaveLength(66);
    expect(BIBLE_BOOKS.filter((b) => b.testament === 'OT')).toHaveLength(39);
    expect(BIBLE_BOOKS.filter((b) => b.testament === 'NT')).toHaveLength(27);
    expect(BIBLE_BOOKS[0].code).toBe('GEN');
    expect(BIBLE_BOOKS[65].code).toBe('REV');
  });

  it('parses single verses, ranges, whole chapters, case-insensitive abbreviations, and single-chapter books', () => {
    expect(parseBibleReference('John 3:16')).toMatchObject({
      bookCode: 'JHN',
      chapter: 3,
      startVerse: 16,
      endVerse: 16,
      isWholeChapter: false,
      displayRef: 'John 3:16',
    });
    expect(parseBibleReference('jn 3:16')?.bookCode).toBe('JHN');
    expect(parseBibleReference('Romans 2:11-15')).toMatchObject({
      bookCode: 'ROM',
      chapter: 2,
      startVerse: 11,
      endVerse: 15,
      isWholeChapter: false,
      displayRef: 'Romans 2:11-15',
    });
    // En-dash range + compressed book name
    expect(parseBibleReference('1Cor 13:4–7')).toMatchObject({
      bookCode: '1CO',
      chapter: 13,
      startVerse: 4,
      endVerse: 7,
    });
    expect(parseBibleReference('1 Cor 13:4-7')?.bookCode).toBe('1CO');
    expect(parseBibleReference('Psalm 23')).toMatchObject({
      bookCode: 'PSA',
      chapter: 23,
      isWholeChapter: true,
      displayRef: 'Psalm 23',
    });
    expect(parseBibleReference('ps 23')?.bookCode).toBe('PSA');
    // Reversed range gets normalized cleanly
    expect(parseBibleReference('Rom 8:39-28')).toMatchObject({
      startVerse: 28,
      endVerse: 39,
    });
    // Single-chapter book shorthand
    expect(parseBibleReference('Jude 4')).toMatchObject({
      bookCode: 'JUD',
      chapter: 1,
      startVerse: 4,
      endVerse: 4,
    });
    // Roman numeral with space must NOT collide with Isaiah
    expect(parseBibleReference('I Sa 1:1')).toMatchObject({
      bookCode: '1SA',
      chapter: 1,
      startVerse: 1,
    });
    expect(parseBibleReference('Isa 40:31')?.bookCode).toBe('ISA');
    expect(parseBibleReference('i cor 13:4')?.bookCode).toBe('1CO');
    // Invalid references return null
    expect(parseBibleReference('')).toBeNull();
    expect(parseBibleReference('NotABook 1:1')).toBeNull();
    expect(parseBibleReference('John 99:1')).toBeNull();
  });

  it('keeps verses strictly aligned by book+chapter+verse across languages even when a verse is missing', () => {
    const enBible: BibleTranslation = {
      id: 'en-test',
      name: 'English Test',
      abbreviation: 'ENT',
      language: 'en',
      licenceType: 'public-domain',
      licenceNote: 'PD',
      licenceConfirmed: true,
      sourceFormat: 'json',
      importedAt: '2026-01-01T00:00:00.000Z',
      books: [
        {
          code: 'JHN',
          name: 'John',
          chapters: {
            '3': {
              '15': 'Verse fifteen EN',
              '16': 'Verse sixteen EN',
              '17': 'Verse seventeen EN',
            },
          },
        },
      ],
    };
    // Secondary omits verse 15 and 17 — verse 16 must STILL align to card 16!
    const taBible: BibleTranslation = {
      ...enBible,
      id: 'ta-test',
      language: 'ta',
      books: [
        {
          code: 'JHN',
          name: 'John',
          chapters: {
            '3': {
              '16': 'வசனம் பதினாறு TA',
            },
          },
        },
      ],
    };

    const ref = parseBibleReference('John 3:15-17')!;
    const passage = buildPassageCards(enBible, [taBible], ref);
    expect(passage.cards).toHaveLength(3);
    expect(passage.cards[0].startVerse).toBe(15);
    expect(passage.cards[0].textByLang.en).toBe('Verse fifteen EN');
    expect(passage.cards[0].textByLang.ta).toBeUndefined();

    expect(passage.cards[1].startVerse).toBe(16);
    expect(passage.cards[1].textByLang.en).toBe('Verse sixteen EN');
    expect(passage.cards[1].textByLang.ta).toBe('வசனம் பதினாறு TA');

    expect(passage.cards[2].startVerse).toBe(17);
    expect(passage.cards[2].textByLang.ta).toBeUndefined();

    // Merge & Split preserve exact aligned languages
    const merged = mergeVerseCards(passage.cards[0], passage.cards[1]);
    expect(merged.reference).toBe('John 3:15-16');
    expect(merged.textByLang.en).toBe('Verse fifteen EN Verse sixteen EN');
    expect(merged.textByLang.ta).toBe('வசனம் பதினாறு TA');

    const split = splitVerseCard(merged);
    expect(split).toHaveLength(2);
    expect(split[0].textByLang.ta).toBeUndefined();
    expect(split[1].textByLang.ta).toBe('வசனம் பதினாறு TA');
  });

  it('performs Unicode NFC case-insensitive keyword search across EN, TA, ML, HI with filters and limit', () => {
    const bibles = SEED_BIBLES.map((s) => s.data);

    const enHits = searchBibleText(bibles, 'shepherd');
    expect(enHits.some((h) => h.reference === 'Psalm 23:1')).toBe(true);

    // Decomposed vs NFC Tamil/Malayalam/Hindi search
    const taHits = searchBibleText(bibles, 'மேய்ப்பராயிருக்கிறார்'.normalize('NFD'));
    expect(taHits[0]).toMatchObject({ language: 'ta', reference: 'Psalm 23:1' });

    const mlHits = searchBibleText(bibles, 'ഇടയനാകുന്നു');
    expect(mlHits[0]).toMatchObject({ language: 'ml', reference: 'Psalm 23:1' });

    const hiHits = searchBibleText(bibles, 'परमेश्वर');
    expect(hiHits[0]).toMatchObject({ language: 'hi', reference: 'John 3:16' });

    // Book & translation filter
    const filtered = searchBibleText(bibles, 'god', { translationId: 'kjv-sample', bookCode: 'GEN' });
    expect(filtered.length).toBeGreaterThan(0);
    expect(filtered.every((h) => h.bookCode === 'GEN' && h.translationId === 'kjv-sample')).toBe(true);

    // Limit cap
    const capped = searchBibleText(bibles, 'the', { limit: 3 });
    expect(capped).toHaveLength(3);
  });
});

describe('Safe multi-format Bible parser & XML security', () => {
  const tmpFiles: string[] = [];

  afterEach(() => {
    while (tmpFiles.length > 0) {
      const f = tmpFiles.pop()!;
      try {
        fs.rmSync(f, { force: true });
      } catch {
        // Ignore cleanup failure
      }
    }
  });

  it('rejects <!DOCTYPE and <!ENTITY declarations (XXE / billion-laughs protection)', () => {
    const xxe = `<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><XMLBIBLE><BIBLEBOOK bnumber="43"><CHAPTER cnumber="3"><VERS vnumber="16">&xxe;</VERS></CHAPTER></BIBLEBOOK></XMLBIBLE>`;
    expect(() => assertSafeXmlContent(xxe)).toThrow(/DOCTYPE|ENTITY/i);
    expect(() => parseBibleContent(xxe, 'evil.xml')).toThrow(/DOCTYPE|ENTITY/i);

    const lowerEntity = `<!entity lol "lol"><bible><b n="John"><c n="3"><v n="16">&lol;</v></c></b></bible>`;
    expect(() => parseBibleContent(lowerEntity, 'evil2.xml')).toThrow(/DOCTYPE|ENTITY/i);

    const spacedDoctype = `<! DOCTYPE html><XMLBIBLE></XMLBIBLE>`;
    expect(() => parseBibleContent(spacedDoctype, 'evil3.xml')).toThrow(/DOCTYPE|ENTITY/i);
  });

  it('safely decodes predefined & numeric XML entities without custom entity expansion', () => {
    expect(decodeXmlEntities('God &amp; man &lt;3 &gt; 2 &quot;hi&quot; &apos;ok&apos;')).toBe(
      `God & man <3 > 2 "hi" 'ok'`,
    );
    expect(decodeXmlEntities('&#65; &#x42; &#x0B85;')).toBe('A B அ');
    // Unknown custom entity stays untouched (never expanded!)
    expect(decodeXmlEntities('&customEntity;')).toBe('&customEntity;');
    // Invalid surrogate code points dropped safely
    expect(decodeXmlEntities('&#xD800;ok')).toBe('ok');
  });

  it('parses Zefania XML including metadata and entities', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<XMLBIBLE biblename="Test Zefania">
  <INFORMATION>
    <title>World English Sample</title>
    <identifier>WEB</identifier>
    <language>eng</language>
    <rights>Public Domain</rights>
  </INFORMATION>
  <BIBLEBOOK bnumber="43" bname="John" bsname="Joh">
    <CHAPTER cnumber="3">
      <VERS vnumber="16">For God so loved &amp; gave His Son&#x2014;everlasting life.</VERS>
    </CHAPTER>
  </BIBLEBOOK>
</XMLBIBLE>`;
    const parsed = parseBibleContent(xml, 'web.xml');
    expect(parsed.format).toBe('zefania');
    expect(parsed.inferredName).toBe('World English Sample');
    expect(parsed.inferredAbbreviation).toBe('WEB');
    expect(parsed.inferredLanguage).toBe('en');
    expect(parsed.licenceHint).toBe('Public Domain');
    expect(parsed.books[0].code).toBe('JHN');
    expect(parsed.books[0].chapters['3']['16']).toBe('For God so loved & gave His Son—everlasting life.');
  });

  it('parses OSIS XML in both container and sID/eID milestone forms, stripping footnotes', () => {
    const osis = `<?xml version="1.0" encoding="UTF-8"?>
<osis>
  <osisText osisIDWork="WEB" xml:lang="en">
    <header>
      <work osisWork="WEB">
        <title>OSIS Sample</title>
        <rights>Public Domain</rights>
      </work>
    </header>
    <div type="book" osisID="John">
      <chapter osisID="John.3" sID="John.3"/>
      <verse osisID="John.3.16" sID="John.3.16"/>For God so loved the world<note>study note</note>, that he gave his Son.<verse eID="John.3.16"/>
      <verse osisID="John.3.17">For God didn&apos;t send his Son to judge.<note>another note</note></verse>
      <chapter eID="John.3"/>
    </div>
  </osisText>
</osis>`;
    const parsed = parseBibleContent(osis, 'sample.osis.xml');
    expect(parsed.format).toBe('osis');
    expect(parsed.inferredName).toBe('OSIS Sample');
    expect(parsed.licenceHint).toBe('Public Domain');
    expect(parsed.books[0].code).toBe('JHN');
    expect(parsed.books[0].chapters['3']['16']).toBe('For God so loved the world, that he gave his Son.');
    expect(parsed.books[0].chapters['3']['17']).toBe("For God didn't send his Son to judge.");

    // OSIS CDATA sections must preserve inner text literally without leaking ![CDATA[
    const osisCdata = `<osis><osisText><div type="book" osisID="John"><chapter osisID="John.3"/><verse osisID="John.3.16"><![CDATA[God &amp; mercy.]]></verse></div></osisText></osis>`;
    const cdataParsed = parseBibleContent(osisCdata, 'cdata.osis.xml');
    expect(cdataParsed.books[0].chapters['3']['16']).toBe('God &amp; mercy.');
  });

  it('parses OpenSong XML cleanly', () => {
    const xml = `<bible name="OpenSong Sample" abbreviation="OSS" language="en">
  <b n="Psalm">
    <c n="23">
      <v n="1">The LORD is my shepherd; I shall not want.</v>
    </c>
  </b>
</bible>`;
    const parsed = parseBibleContent(xml, 'oss.xml');
    expect(parsed.format).toBe('opensong');
    expect(parsed.inferredAbbreviation).toBe('OSS');
    expect(parsed.books[0].code).toBe('PSA');
    expect(parsed.books[0].chapters['23']['1']).toBe('The LORD is my shepherd; I shall not want.');

    // Zefania CDATA must not double-decode XML entities and footnotes must not leave space before punctuation
    const zefEdge = `<XMLBIBLE><BIBLEBOOK bnumber="43"><CHAPTER cnumber="3"><VERS vnumber="16">For God<NOTE>fn</NOTE>, so loved <![CDATA[A &amp; B]]>.</VERS></CHAPTER></BIBLEBOOK></XMLBIBLE>`;
    expect(parseBibleContent(zefEdge, 'edge.xml').books[0].chapters['3']['16']).toBe(
      'For God, so loved A &amp; B.',
    );
  });

  it('parses USFM/SFM and strips inline formatting, Strongs attributes, footnotes, and cross-refs', () => {
    const usfm = `\\id JHN 43-JHN-web.sfm
\\ide UTF-8
\\toc1 Gospel of John
\\rem Copyright: Public Domain
\\c 3
\\s God loved the world
\\p
\\v 16 \\w For|strong="G1063"\\w* God so loved\\f + \\fr 3:16 \\ft footnote text\\f* the \\add world\\add*\\x + \\xo 3:16 \\xt Rom 5:8\\x*.
\\v 17 Indeed God sent
not his Son \\v 18 He that believeth on him is not condemned.`;
    const parsed = parseBibleContent(usfm, 'john.usfm');
    expect(parsed.format).toBe('usfm');
    expect(parsed.inferredName).toBe('Gospel of John');
    expect(parsed.licenceHint).toContain('Public Domain');
    expect(parsed.books[0].code).toBe('JHN');
    expect(parsed.books[0].chapters['3']['16']).toBe('For God so loved the world.');
    expect(parsed.books[0].chapters['3']['17']).toBe('Indeed God sent not his Son');
    expect(parsed.books[0].chapters['3']['18']).toBe('He that believeth on him is not condemned.');
  });

  it('previews a ChurchDesk JSON Bible file without modifying disk', () => {
    const tmpFile = path.join(os.tmpdir(), `churchdesk-preview-${Date.now()}.json`);
    tmpFiles.push(tmpFile);
    fs.writeFileSync(tmpFile, JSON.stringify(SEED_BIBLES[0].data), 'utf8');

    const preview = previewBibleFile(tmpFile);
    expect(preview.detectedFormat).toBe('json');
    expect(preview.bookCount).toBe(SEED_BIBLES[0].data.books.length);
    expect(preview.verseCount).toBeGreaterThan(30);
    expect(preview.sampleRef).toBe('John 3:16');
    expect(preview.sampleText).toContain('For God so loved the world');
    expect(MAX_BIBLE_FILE_BYTES).toBe(40 * 1024 * 1024);
  });
});
