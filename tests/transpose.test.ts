import { describe, expect, it } from 'vitest';
import {
  detectPreferFlats,
  transposeChord,
  transposeChordPro,
  transposeKey,
} from '../src/shared/transpose';

describe('Shared Chord Transposer', () => {
  it('transposes common chord qualities, extensions, and slash chords accurately', () => {
    expect(transposeChord('G', 2)).toBe('A');
    expect(transposeChord('Am7', 3)).toBe('Cm7');
    expect(transposeChord('D/F#', 2)).toBe('E/G#');
    expect(transposeChord('Csus4', 5)).toBe('Fsus4');
    expect(transposeChord('F#m', 1, { preferFlats: true })).toBe('Gm');
    expect(transposeChord('F#m', 1, { preferFlats: false })).toBe('Gm');
    expect(transposeChord('Ebadd9', 2, { preferFlats: false })).toBe('Fadd9');
    expect(transposeChord('Bbmaj7', -2, { preferFlats: true })).toBe('Abmaj7');
    expect(transposeChord('G7', -1, { preferFlats: true })).toBe('Gb7');
    expect(transposeChord('G7', -1, { preferFlats: false })).toBe('F#7');
    expect(transposeChord('C6/9', 2)).toBe('D6/9');
    expect(transposeChord('Bb6/9/D', 2, { preferFlats: false })).toBe('C6/9/E');
  });

  it('handles enharmonic toggling (# vs b) even at 0 semitones', () => {
    expect(transposeChord('F#', 0, { preferFlats: true })).toBe('Gb');
    expect(transposeChord('Bb', 0, { preferFlats: false })).toBe('A#');
    expect(transposeChord('D/F#', 0, { preferFlats: true, unicodeAccidentals: true })).toBe('D/G♭');
    expect(transposeChord('Eb', 0, { preferFlats: false, unicodeAccidentals: true })).toBe('D♯');
  });

  it('wraps around cleanly at +12 and -12 and clamps extremes', () => {
    expect(transposeChord('G', 12)).toBe('G');
    expect(transposeChord('G', -12)).toBe('G');
    expect(transposeChord('C', 24)).toBe('C'); // clamped to +12
    expect(transposeChord('C', -24)).toBe('C'); // clamped to -12
    expect(transposeChord('B', 1)).toBe('C');
    expect(transposeChord('C', -1, { preferFlats: false })).toBe('B');
    expect(transposeChord('C', -1, { preferFlats: true })).toBe('B');
  });

  it('leaves non-chord markers untouched', () => {
    expect(transposeChord('N.C.', 3)).toBe('N.C.');
    expect(transposeChord('Tacet', 2)).toBe('Tacet');
    expect(transposeChord('Intro', 5)).toBe('Intro');
    expect(transposeChord('', 4)).toBe('');
  });

  it('transposes inline ChordPro lines while preserving Tamil, Malayalam, and Hindi identically', () => {
    const sample = [
      'A[G]mazing grace how [C]sweet the [G]sound',
      '[D/F#]அதிசய [Em7]கிருபை எவ்வளவு இனிமை',
      '[Bbmaj7]അത്ഭുത കൃപ എത്ര [Csus4]മധുരം',
      '[Ebadd9]अद्भुत अनुग्रह कितना मधुर है',
    ].join('\n');

    const upTwo = transposeChordPro(sample, 2, { preferFlats: false });
    expect(upTwo).toBe([
      'A[A]mazing grace how [D]sweet the [A]sound',
      '[E/G#]அதிசய [F#m7]கிருபை எவ்வளவு இனிமை',
      '[Cmaj7]അത്ഭുത കൃപ എത്ര [Dsus4]മധുരം',
      '[Fadd9]अद्भुत अनुग्रह कितना मधुर है',
    ].join('\n'));

    // Round-trip back down -2 must preserve every Indic character byte-for-byte
    const back = transposeChordPro(upTwo, -2, { preferFlats: true });
    expect(back).toContain('அதிசய');
    expect(back).toContain('கிருபை எவ்வளவு இனிமை');
    expect(back).toContain('അത്ഭുത കൃപ എത്ര');
    expect(back).toContain('अद्भुत अनुग्रह कितना मधुर है');
    expect(back).toContain('[Bbmaj7]');
    expect(back).toContain('[Ebadd9]');
  });

  it('transposes keys and detects flat keys', () => {
    expect(transposeKey('G', -2)).toBe('F');
    expect(transposeKey('Am', 3)).toBe('Cm');
    expect(detectPreferFlats('F')).toBe(true);
    expect(detectPreferFlats('Bb')).toBe(true);
    expect(detectPreferFlats('Dm')).toBe(true);
    expect(detectPreferFlats('G')).toBe(false);
    expect(detectPreferFlats('D')).toBe(false);
  });
});
