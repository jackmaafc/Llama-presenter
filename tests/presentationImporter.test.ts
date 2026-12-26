import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import {
  decodeSimpleRtf,
  importOdpBuffer,
  importPdfBuffer,
  importPptxBuffer,
  parseProPresenterBuffer,
} from '../electron/services/presentationImporter';
import { detectExternalTools } from '../electron/services/runtimeDetector';

describe('Presentation & ProPresenter Importers (Phase 7)', () => {
  it('extracts slides and speaker notes in order from a .pptx archive', async () => {
    const zip = new JSZip();
    zip.file(
      'ppt/slides/slide2.xml',
      '<p:sld><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>Second Slide</a:t></a:r></a:p><a:p><a:r><a:t>Line &amp; More</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>',
    );
    zip.file(
      'ppt/slides/slide1.xml',
      '<p:sld><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>Welcome Title</a:t></a:r></a:p><a:p><a:r><a:t>Sunday Service</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>',
    );
    zip.file(
      'ppt/notesSlides/notesSlide1.xml',
      '<p:notes><p:txBody><a:p><a:r><a:t>Pastor speaks here</a:t></a:r></a:p></p:txBody></p:notes>',
    );
    const bytes = await zip.generateAsync({ type: 'uint8array' });

    const { deck, warnings } = await importPptxBuffer(bytes, 'sunday-welcome.pptx');
    expect(deck.sourceKind).toBe('pptx');
    expect(deck.slides).toHaveLength(2);
    expect(deck.slides[0].title).toBe('Welcome Title');
    expect(deck.slides[0].body).toBe('Sunday Service');
    expect(deck.slides[0].notes).toContain('Pastor speaks here');
    expect(deck.slides[1].title).toBe('Second Slide');
    expect(deck.slides[1].body).toBe('Line & More');
    expect(warnings.length).toBeGreaterThan(0);
  });

  it('rejects zip-slip paths inside malformed .pptx archives', async () => {
    const zip = new JSZip();
    zip.file('../evil.xml', '<x/>');
    zip.file('ppt/slides/slide1.xml', '<a:p><a:t>Hi</a:t></a:p>');
    const bytes = await zip.generateAsync({ type: 'uint8array' });
    await expect(importPptxBuffer(bytes, 'bad.pptx')).rejects.toThrow(/traversal|absolute/i);
  });

  it('extracts slides and notes from an OpenDocument .odp archive', async () => {
    const zip = new JSZip();
    zip.file(
      'content.xml',
      `<office:document-content>
        <office:body><office:presentation>
          <draw:page draw:name="Intro">
            <draw:frame><draw:text-box><text:p>Announcements</text:p><text:p>Prayer Wed 7pm</text:p></draw:text-box></draw:frame>
            <presentation:notes><draw:frame><draw:text-box><text:p>Remember mic check</text:p></draw:text-box></draw:frame></presentation:notes>
          </draw:page>
        </office:presentation></office:body>
      </office:document-content>`,
    );
    const bytes = await zip.generateAsync({ type: 'uint8array' });
    const { deck } = await importOdpBuffer(bytes, 'announce.odp');
    expect(deck.sourceKind).toBe('odp');
    expect(deck.slides).toHaveLength(1);
    expect(deck.slides[0].title).toBe('Announcements');
    expect(deck.slides[0].body).toBe('Prayer Wed 7pm');
    expect(deck.slides[0].notes).toBe('Remember mic check');
  });

  it('imports PDF page metadata safely using pdf-lib and rejects non-PDF bytes', async () => {
    const pdf = await PDFDocument.create();
    pdf.setTitle('Easter Deck');
    pdf.addPage([640, 360]);
    pdf.addPage([640, 360]);
    const bytes = await pdf.save();
    const { deck } = await importPdfBuffer(bytes, 'easter.pdf');
    expect(deck.sourceKind).toBe('pdf');
    expect(deck.title).toBe('Easter Deck');
    expect(deck.slides).toHaveLength(2);
    expect(deck.slides[0].pdfPageNumber).toBe(1);

    await expect(importPdfBuffer(new TextEncoder().encode('not a pdf'), 'fake.pdf')).rejects.toThrow(/%PDF-/);
  });

  it('decodes simple RTF and imports ProPresenter 6 XML with deduplication', async () => {
    expect(decodeSimpleRtf('{\\rtf1\\ansi Hello\\par World}')).toBe('Hello\nWorld');

    const chorusRtf = Buffer.from('{\\rtf1\\ansi Praise the Lord\\par Forevermore}', 'utf8').toString('base64');
    const verseRtf = Buffer.from('{\\rtf1\\ansi Amazing grace\\par How sweet the sound}', 'utf8').toString('base64');
    const xml = `
      <RVPresentationDocument title="Amazing Grace Test" artist="John Newton">
        <RVSlideGrouping name="Verse 1">
          <RVDisplaySlide><NSString rvXMLIvarName="RTFData">${verseRtf}</NSString></RVDisplaySlide>
        </RVSlideGrouping>
        <RVSlideGrouping name="Chorus">
          <RVDisplaySlide><NSString rvXMLIvarName="RTFData">${chorusRtf}</NSString></RVDisplaySlide>
          <RVDisplaySlide><NSString rvXMLIvarName="RTFData">${chorusRtf}</NSString></RVDisplaySlide>
        </RVSlideGrouping>
      </RVPresentationDocument>
    `;
    const preview = await parseProPresenterBuffer(new TextEncoder().encode(xml), 'grace.pro6');
    expect(preview.format).toBe('pro6-xml');
    expect(preview.songs).toHaveLength(1);
    expect(preview.songs[0].title).toBe('Amazing Grace Test');
    expect(preview.songs[0].deduplicatedCount).toBe(1);
    expect(preview.songs[0].sections).toHaveLength(2);
    expect(preview.songs[0].sections[0].lyrics).toContain('Amazing grace');
  });

  it('imports ProPresenter JSON and .proBundle ZIP archives', async () => {
    const jsonSong = JSON.stringify({
      title: 'How Great',
      artist: 'Sample',
      groups: [
        { name: 'Verse 1', slides: ['O Lord my God'] },
        { name: 'Chorus', slides: ['Then sings my soul', 'Then sings my soul'] },
      ],
    });
    const zip = new JSZip();
    zip.file('songs/how-great.pro', jsonSong);
    const bytes = await zip.generateAsync({ type: 'uint8array' });

    const preview = await parseProPresenterBuffer(bytes, 'setlist.proBundle');
    expect(preview.format).toBe('pro-bundle');
    expect(preview.songs).toHaveLength(1);
    expect(preview.songs[0].title).toBe('How Great');
    expect(preview.songs[0].deduplicatedCount).toBe(1);
  });

  it('detects optional LibreOffice and FFmpeg read-only via mocked filesystem', () => {
    const status = detectExternalTools({
      platform: 'win32',
      env: { ProgramFiles: 'C:\\Program Files', PATH: 'C:\\tools' },
      pathExists: (p) => p.includes('soffice.exe') || p.includes('ffmpeg.exe'),
    });
    expect(status.libreOfficeInstalled).toBe(true);
    expect(status.ffmpegInstalled).toBe(true);

    const missing = detectExternalTools({
      platform: 'darwin',
      env: { PATH: '' },
      pathExists: () => false,
    });
    expect(missing.libreOfficeInstalled).toBe(false);
    expect(missing.ffmpegInstalled).toBe(false);
  });
});
