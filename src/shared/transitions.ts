export type TransitionPreset =
  | 'cut'
  | 'fade'
  | 'fade-black'
  | 'slide-left'
  | 'slide-right'
  | 'slide-up'
  | 'slide-down'
  | 'zoom'
  | 'dissolve';

export type TransitionEasing = 'linear' | 'ease' | 'ease-in' | 'ease-out' | 'ease-in-out';

export interface TransitionSettings {
  preset: TransitionPreset;
  /** Duration in milliseconds, strictly clamped to 100..2000 (ignored when preset === 'cut'). */
  durationMs: number;
  easing: TransitionEasing;
}

export interface TransitionFavorite {
  id: string;
  name: string;
  preset: TransitionPreset;
  durationMs: number;
  easing: TransitionEasing;
}

export interface TransitionPresetMeta {
  id: TransitionPreset;
  label: string;
  description: string;
}

export const TRANSITION_MIN_MS = 100;
export const TRANSITION_MAX_MS = 2000;
export const MAX_TRANSITION_FAVORITES = 20;

export const TRANSITION_PRESETS: TransitionPresetMeta[] = [
  { id: 'cut', label: 'Cut', description: 'Instant switch with no animation' },
  { id: 'fade', label: 'Fade', description: 'Smooth crossfade' },
  { id: 'fade-black', label: 'Fade Through Black', description: 'Dim out to black, then fade in' },
  { id: 'slide-left', label: 'Slide Left', description: 'Slide smoothly from right to left' },
  { id: 'slide-right', label: 'Slide Right', description: 'Slide smoothly from left to right' },
  { id: 'slide-up', label: 'Slide Up', description: 'Rise smoothly from the bottom' },
  { id: 'slide-down', label: 'Slide Down', description: 'Drop smoothly from the top' },
  { id: 'zoom', label: 'Zoom', description: 'Subtle scale and fade' },
  { id: 'dissolve', label: 'Dissolve', description: 'Soft focus dissolve' },
];

export const TRANSITION_EASINGS: Array<{ id: TransitionEasing; label: string }> = [
  { id: 'ease-out', label: 'Ease Out' },
  { id: 'ease-in-out', label: 'Ease In-Out' },
  { id: 'ease-in', label: 'Ease In' },
  { id: 'ease', label: 'Smooth Ease' },
  { id: 'linear', label: 'Linear' },
];

const VALID_PRESETS = new Set<TransitionPreset>(TRANSITION_PRESETS.map((p) => p.id));
const VALID_EASINGS = new Set<TransitionEasing>(TRANSITION_EASINGS.map((e) => e.id));

export const DEFAULT_LYRIC_TRANSITION: TransitionSettings = {
  preset: 'fade',
  durationMs: 280,
  easing: 'ease-out',
};

export const DEFAULT_MEDIA_TRANSITION: TransitionSettings = {
  preset: 'fade',
  durationMs: 550,
  easing: 'ease-in-out',
};

export const DEFAULT_TRANSITION_FAVORITES: TransitionFavorite[] = [
  { id: 'fav-cut', name: 'Instant Cut', preset: 'cut', durationMs: 100, easing: 'linear' },
  { id: 'fav-soft-fade', name: 'Soft Fade', preset: 'fade', durationMs: 400, easing: 'ease-out' },
  { id: 'fav-worship-dissolve', name: 'Worship Dissolve', preset: 'dissolve', durationMs: 700, easing: 'ease-in-out' },
  { id: 'fav-dip-black', name: 'Dip to Black', preset: 'fade-black', durationMs: 600, easing: 'ease-in-out' },
];

export function clampTransitionDuration(value: unknown, fallback = 300): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return Math.max(TRANSITION_MIN_MS, Math.min(TRANSITION_MAX_MS, Math.round(fallback)));
  }
  return Math.max(TRANSITION_MIN_MS, Math.min(TRANSITION_MAX_MS, Math.round(value)));
}

export function isValidTransitionPreset(value: unknown): value is TransitionPreset {
  return typeof value === 'string' && VALID_PRESETS.has(value as TransitionPreset);
}

export function isValidTransitionEasing(value: unknown): value is TransitionEasing {
  return typeof value === 'string' && VALID_EASINGS.has(value as TransitionEasing);
}

export function validateTransitionSettings(
  raw: unknown,
  fallback: TransitionSettings = DEFAULT_LYRIC_TRANSITION,
): TransitionSettings {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ...fallback };
  }
  const obj = raw as Record<string, unknown>;
  const preset: TransitionPreset = isValidTransitionPreset(obj.preset)
    ? obj.preset
    : fallback.preset;
  const durationMs = clampTransitionDuration(obj.durationMs, fallback.durationMs);
  const easing: TransitionEasing = isValidTransitionEasing(obj.easing)
    ? obj.easing
    : fallback.easing;
  return { preset, durationMs, easing };
}

export function validateTransitionFavorites(raw: unknown): TransitionFavorite[] {
  if (!Array.isArray(raw)) {
    return DEFAULT_TRANSITION_FAVORITES.map((f) => ({ ...f }));
  }
  const out: TransitionFavorite[] = [];
  const seenIds = new Set<string>();
  for (let i = 0; i < raw.length && out.length < MAX_TRANSITION_FAVORITES; i += 1) {
    const item = raw[i];
    if (typeof item !== 'object' || item === null || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    if (!isValidTransitionPreset(obj.preset)) continue;
    const rawId = typeof obj.id === 'string' ? obj.id.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60) : '';
    if (rawId && seenIds.has(rawId)) continue;
    const id = rawId || `fav-${i + 1}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);
    const name =
      typeof obj.name === 'string' && obj.name.trim()
        ? obj.name.trim().slice(0, 50)
        : getTransitionLabel(obj.preset);
    out.push({
      id,
      name,
      preset: obj.preset,
      durationMs: clampTransitionDuration(obj.durationMs, 350),
      easing: isValidTransitionEasing(obj.easing) ? obj.easing : 'ease-out',
    });
  }
  return out;
}

/** Resolves effective transition using priority: song override > global default. */
export function resolveEffectiveTransition(
  songOverride: TransitionSettings | null | undefined,
  globalDefault: TransitionSettings | null | undefined,
  fallback: TransitionSettings = DEFAULT_LYRIC_TRANSITION,
): TransitionSettings {
  if (songOverride) {
    return validateTransitionSettings(songOverride, fallback);
  }
  if (globalDefault) {
    return validateTransitionSettings(globalDefault, fallback);
  }
  return { ...fallback };
}

export function getTransitionLabel(preset: TransitionPreset): string {
  return TRANSITION_PRESETS.find((p) => p.id === preset)?.label ?? 'Fade';
}

export function formatTransitionSummary(t: TransitionSettings): string {
  const label = getTransitionLabel(t.preset);
  if (t.preset === 'cut') return label;
  return `${label} · ${t.durationMs}ms`;
}

export function transitionToCssEasing(easing: TransitionEasing): string {
  switch (easing) {
    case 'linear':
      return 'linear';
    case 'ease':
      return 'ease';
    case 'ease-in':
      return 'cubic-bezier(0.4, 0, 1, 1)';
    case 'ease-out':
      return 'cubic-bezier(0, 0, 0.2, 1)';
    case 'ease-in-out':
      return 'cubic-bezier(0.4, 0, 0.2, 1)';
  }
}

/** Parses an optional ChordPro `{x_transition: fade 400 ease-out}` directive value. */
export function parseTransitionDirective(raw: string): TransitionSettings | null {
  const parts = raw.trim().toLowerCase().split(/[\s,]+/).filter(Boolean);
  if (parts.length === 0) return null;
  if (!isValidTransitionPreset(parts[0])) return null;
  const preset = parts[0];
  const parsedMs = parts[1] ? Number(parts[1]) : DEFAULT_LYRIC_TRANSITION.durationMs;
  const durationMs = clampTransitionDuration(parsedMs, DEFAULT_LYRIC_TRANSITION.durationMs);
  const easing: TransitionEasing =
    parts[2] && isValidTransitionEasing(parts[2]) ? parts[2] : DEFAULT_LYRIC_TRANSITION.easing;
  return { preset, durationMs, easing };
}

/** Serializes transition settings into a compact ChordPro directive value. */
export function serializeTransitionDirective(t: TransitionSettings): string {
  const valid = validateTransitionSettings(t);
  if (valid.preset === 'cut') {
    return 'cut';
  }
  return `${valid.preset} ${valid.durationMs} ${valid.easing}`;
}
