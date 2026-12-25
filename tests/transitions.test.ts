import { describe, expect, it } from 'vitest';
import { parseChordPro, serializeChordPro } from '../src/shared/chordpro';
import {
  DEFAULT_LYRIC_TRANSITION,
  TRANSITION_MAX_MS,
  TRANSITION_MIN_MS,
  TRANSITION_PRESETS,
  clampTransitionDuration,
  parseTransitionDirective,
  resolveEffectiveTransition,
  serializeTransitionDirective,
  validateTransitionFavorites,
  validateTransitionSettings,
} from '../src/shared/transitions';

describe('Slide & Background Transitions (Phase 4)', () => {
  it('exposes all 9 required transition presets', () => {
    const ids = TRANSITION_PRESETS.map((p) => p.id);
    expect(ids).toEqual([
      'cut',
      'fade',
      'fade-black',
      'slide-left',
      'slide-right',
      'slide-up',
      'slide-down',
      'zoom',
      'dissolve',
    ]);
  });

  it('strictly clamps durationMs between 100 and 2000 ms', () => {
    expect(clampTransitionDuration(0)).toBe(TRANSITION_MIN_MS);
    expect(clampTransitionDuration(-500)).toBe(TRANSITION_MIN_MS);
    expect(clampTransitionDuration(9999)).toBe(TRANSITION_MAX_MS);
    expect(clampTransitionDuration(Number.NaN, 420)).toBe(420);
    expect(clampTransitionDuration(456.7)).toBe(457);
  });

  it('validates transition settings and rejects unknown presets/easings', () => {
    const clean = validateTransitionSettings({
      preset: 'unknown-spin',
      durationMs: 5000,
      easing: 'bouncy-evil',
    });
    expect(clean.preset).toBe(DEFAULT_LYRIC_TRANSITION.preset);
    expect(clean.durationMs).toBe(2000);
    expect(clean.easing).toBe(DEFAULT_LYRIC_TRANSITION.easing);
  });

  it('resolves scope priority: song override > global default > fallback', () => {
    const globalDef = { preset: 'fade' as const, durationMs: 320, easing: 'ease-out' as const };
    const songOv = { preset: 'dissolve' as const, durationMs: 800, easing: 'ease-in-out' as const };

    expect(resolveEffectiveTransition(songOv, globalDef)).toEqual(songOv);
    expect(resolveEffectiveTransition(null, globalDef)).toEqual(globalDef);
    expect(resolveEffectiveTransition(undefined, undefined)).toEqual(DEFAULT_LYRIC_TRANSITION);
  });

  it('validates favorites, deduplicates IDs, and caps list at 20', () => {
    const many = Array.from({ length: 30 }, (_, i) => ({
      id: `fav-${i}`,
      name: `Preset ${i}`,
      preset: i % 2 === 0 ? 'fade' : 'zoom',
      durationMs: 50 + i * 200,
      easing: 'ease-out',
    }));
    const validated = validateTransitionFavorites(many);
    expect(validated).toHaveLength(20);
    expect(validated[0].durationMs).toBe(100);
    expect(validated[19].durationMs).toBe(2000);

    const dup = validateTransitionFavorites([
      { id: 'same', name: 'One', preset: 'cut', durationMs: 100, easing: 'linear' },
      { id: 'same', name: 'Two', preset: 'fade', durationMs: 300, easing: 'ease' },
      { id: 'bad', name: 'Bad', preset: 'hacked', durationMs: 300, easing: 'ease' },
    ]);
    expect(dup).toHaveLength(1);
    expect(dup[0].name).toBe('One');
  });

  it('round-trips optional {x_transition:} directive in ChordPro files', () => {
    expect(parseTransitionDirective('slide-up 450 ease-out')).toEqual({
      preset: 'slide-up',
      durationMs: 450,
      easing: 'ease-out',
    });
    expect(serializeTransitionDirective({ preset: 'cut', durationMs: 300, easing: 'linear' })).toBe('cut');

    const song = parseChordPro(
      '{title: Transition Song}\n{x_transition: dissolve 900 ease-in-out}\n{start_of_verse: id=v1 label="Verse 1"}\nLine one\n{end_of_verse}\n',
      'transition-song.cho',
    );
    expect(song.transition).toEqual({ preset: 'dissolve', durationMs: 900, easing: 'ease-in-out' });
    const reparsed = parseChordPro(serializeChordPro(song), 'transition-song.cho');
    expect(reparsed.transition).toEqual({ preset: 'dissolve', durationMs: 900, easing: 'ease-in-out' });
  });
});
