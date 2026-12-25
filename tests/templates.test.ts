import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { parseChordPro, serializeChordPro } from '../src/shared/chordpro';
import {
  BUILT_IN_TEMPLATES,
  buildTemplateTextShadow,
  duplicateTemplate,
  hexToRgba,
  resolveTemplateForSlide,
  sanitizeFontFamily,
  sanitizeHexColor,
  validateSlideTemplate,
  validateTemplatesFile,
} from '../src/shared/templates';
import { LibraryService } from '../electron/services/libraryService';

const tempDirs: string[] = [];
function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'churchdesk-tpl-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const d = tempDirs.pop()!;
    fs.rmSync(d, { recursive: true, force: true });
  }
});

describe('Slide Templates (Phase 4)', () => {
  it('provides 5 original built-in starter templates with valid properties', () => {
    expect(BUILT_IN_TEMPLATES).toHaveLength(5);
    const names = BUILT_IN_TEMPLATES.map((t) => t.name);
    expect(names).toEqual([
      'Classic Dark',
      'Sanctuary Gold',
      'Clean Lower Band',
      'High-Contrast Bold',
      'Calm Editorial',
    ]);
    for (const tpl of BUILT_IN_TEMPLATES) {
      expect(tpl.builtIn).toBe(true);
      expect(() => validateSlideTemplate(tpl, { allowBuiltInFlag: true })).not.toThrow();
    }
  });

  it('clamps numeric values and rejects unsafe CSS / javascript: / url(...) injections', () => {
    const hostile = {
      id: '../evil/tpl',
      name: '  Custom Evil  ',
      target: 'invalid-target',
      builtIn: true, // Must be stripped when allowBuiltInFlag is false
      fontFamily: 'Arial; background: url(javascript:alert(1))',
      fontSizeScale: 99,
      fontWeight: 950,
      textCase: 'shouty',
      lineHeight: 0.1,
      letterSpacing: 10,
      textColor: 'javascript:alert(1)',
      secondaryColor: '#f0a',
      referenceColor: 'url(http://evil.test/x.png)',
      textAlign: 'justify',
      verticalAlign: 'middle',
      paddingX: -10,
      paddingY: 80,
      outlineWidth: 20,
      outlineColor: 'red',
      shadowOpacity: 3,
      shadowBlur: -5,
      plateEnabled: true,
      plateColor: '#112233',
      plateOpacity: -0.5,
      plateRadius: 100,
      platePadding: 200,
      bilingualLayout: 'overlay',
      secondaryScale: 5,
    };

    const validated = validateSlideTemplate(hostile, { allowBuiltInFlag: false });
    expect(validated.builtIn).toBeUndefined();
    expect(validated.id).toBe('eviltpl');
    expect(validated.name).toBe('Custom Evil');
    expect(validated.target).toBe('both');
    expect(validated.fontFamily).toBe(BUILT_IN_TEMPLATES[0].fontFamily);
    expect(validated.fontSizeScale).toBe(2.0);
    expect(validated.fontWeight).toBe(900);
    expect(validated.textCase).toBe('normal');
    expect(validated.lineHeight).toBe(0.9);
    expect(validated.letterSpacing).toBe(0.3);
    expect(validated.textColor).toBe(BUILT_IN_TEMPLATES[0].textColor);
    expect(validated.secondaryColor).toBe('#FF00AA');
    expect(validated.referenceColor).toBe(BUILT_IN_TEMPLATES[0].referenceColor);
    expect(validated.textAlign).toBe('center');
    expect(validated.verticalAlign).toBe('center');
    expect(validated.paddingX).toBe(2);
    expect(validated.paddingY).toBe(25);
    expect(validated.outlineWidth).toBe(6);
    expect(validated.outlineColor).toBe('#000000');
    expect(validated.shadowOpacity).toBe(1);
    expect(validated.shadowBlur).toBe(0);
    expect(validated.plateOpacity).toBe(0);
    expect(validated.plateRadius).toBe(48);
    expect(validated.platePadding).toBe(64);
    expect(validated.bilingualLayout).toBe('stacked');
    expect(validated.secondaryScale).toBe(1.2);
  });

  it('sanitizes hex colors, rgba conversion, font families, and text shadows', () => {
    expect(sanitizeHexColor('#abc', '#000000')).toBe('#AABBCC');
    expect(sanitizeHexColor('expression(x)', '#123456')).toBe('#123456');
    expect(hexToRgba('#102030', 0.5)).toBe('rgba(16, 32, 48, 0.50)');
    expect(sanitizeFontFamily('"Noto Sans", sans-serif', 'serif')).toBe('"Noto Sans", sans-serif');
    expect(sanitizeFontFamily('url(data:text/css,evil)', 'serif')).toBe('serif');
    expect(buildTemplateTextShadow(BUILT_IN_TEMPLATES[3])).toContain('2px 0 0 #000000');
  });

  it('prevents custom templates in templates.json from overriding built-in IDs', () => {
    const parsed = validateTemplatesFile({
      templates: [
        { ...BUILT_IN_TEMPLATES[0], name: 'Fake Built-in Override' },
        { ...duplicateTemplate(BUILT_IN_TEMPLATES[1], 'Sunday Gold'), id: 'sunday-gold' },
      ],
    });
    expect(parsed).toHaveLength(1);
    expect(parsed[0].id).toBe('sunday-gold');
    expect(parsed[0].builtIn).toBe(false);
  });

  it('resolves template precedence: song override > output assignment > Classic Dark default', () => {
    const custom = { ...duplicateTemplate(BUILT_IN_TEMPLATES[2], 'Worship Band'), id: 'worship-band' };
    const all = [...BUILT_IN_TEMPLATES, custom];

    expect(resolveTemplateForSlide({ templates: all }).id).toBe('classic-dark');
    expect(resolveTemplateForSlide({ templates: all, outputTemplateId: 'sanctuary-gold' }).id).toBe('sanctuary-gold');
    expect(
      resolveTemplateForSlide({
        templates: all,
        outputTemplateId: 'sanctuary-gold',
        songTemplateId: 'worship-band',
      }).id,
    ).toBe('worship-band');
    expect(
      resolveTemplateForSlide({
        templates: all,
        outputTemplateId: 'sanctuary-gold',
        songTemplateId: 'missing-id',
      }).id,
    ).toBe('sanctuary-gold');
  });

  it('persists custom template CRUD atomically in templates.json and blocks built-in mutation', async () => {
    const libDir = makeTempDir();
    const svc = new LibraryService({ libraryPath: libDir });
    await svc.initialize();

    await expect(
      svc.saveTemplate({ ...BUILT_IN_TEMPLATES[0], name: 'Mutated' }),
    ).rejects.toThrow(/cannot be overwritten/i);

    await expect(svc.deleteTemplate('classic-dark')).rejects.toThrow(/cannot be deleted/i);

    const custom = {
      ...duplicateTemplate(BUILT_IN_TEMPLATES[0], 'Evening Candlelight'),
      id: 'evening-candlelight',
      fontSizeScale: 1.15,
      plateEnabled: true,
    };
    const saved = await svc.saveTemplate(custom);
    expect(saved.builtIn).toBe(false);
    expect(fs.existsSync(path.join(libDir, 'templates.json'))).toBe(true);

    const all = svc.listTemplates();
    expect(all.length).toBe(6);
    expect(all.find((t) => t.id === 'evening-candlelight')?.fontSizeScale).toBe(1.15);

    await svc.deleteTemplate('evening-candlelight');
    expect(svc.listTemplates().length).toBe(5);
  });

  it('round-trips optional {x_template:} directive in ChordPro without breaking legacy songs', () => {
    const legacy = parseChordPro(
      '{title: Old Hymn}\n{start_of_verse: id=v1 label="Verse 1"}\nHello world\n{end_of_verse}\n',
      'old-hymn.cho',
    );
    expect(legacy.templateId).toBeUndefined();
    expect(serializeChordPro(legacy)).not.toContain('{x_template:');

    const withTpl = { ...legacy, templateId: 'sanctuary-gold' };
    const serialized = serializeChordPro(withTpl);
    expect(serialized).toContain('{x_template: sanctuary-gold}');
    const reparsed = parseChordPro(serialized, 'old-hymn.cho');
    expect(reparsed.templateId).toBe('sanctuary-gold');
  });
});
