export type TemplateTarget = 'lyrics' | 'scripture' | 'both';
export type TemplateTextCase = 'normal' | 'uppercase' | 'capitalize';
export type TemplateVerticalAlign = 'top' | 'center' | 'bottom';
export type TemplateBilingualLayout = 'stacked' | 'separate';

export interface SlideTemplate {
  id: string;
  name: string;
  target: TemplateTarget;
  builtIn?: boolean;
  fontFamily: string;
  /** Multiplier applied on top of viewport base size (0.5..2.0) */
  fontSizeScale: number;
  /** Numeric CSS weight (400..900) */
  fontWeight: number;
  textCase: TemplateTextCase;
  /** Line height ratio (0.9..2.2) */
  lineHeight: number;
  /** Letter spacing in em (-0.08..0.3) */
  letterSpacing: number;
  /** Hex color for primary text */
  textColor: string;
  /** Hex color for secondary language lines */
  secondaryColor: string;
  /** Hex color for Scripture reference caption */
  referenceColor: string;
  textAlign: 'center' | 'left' | 'right';
  verticalAlign: TemplateVerticalAlign;
  /** Horizontal safe margin as viewport % (2..25) */
  paddingX: number;
  /** Vertical safe margin as viewport % (2..25) */
  paddingY: number;
  /** Outline stroke width in px (0..6) */
  outlineWidth: number;
  /** Hex color for outline stroke */
  outlineColor: string;
  /** Drop shadow opacity (0..1) */
  shadowOpacity: number;
  /** Drop shadow blur in px (0..40) */
  shadowBlur: number;
  /** Optional translucent background plate behind text */
  plateEnabled: boolean;
  plateColor: string;
  /** Plate opacity (0..1) */
  plateOpacity: number;
  /** Plate border radius in px (0..48) */
  plateRadius: number;
  /** Plate internal padding in px (0..64) */
  platePadding: number;
  bilingualLayout: TemplateBilingualLayout;
  /** Relative size scale for secondary language lines (0.5..1.2) */
  secondaryScale: number;
}

export const SAFE_FONT_FAMILIES: Array<{ label: string; value: string }> = [
  {
    label: 'Noto Sans (Multilingual Default)',
    value: '"Noto Sans", "Noto Sans Tamil", "Noto Sans Malayalam", "Noto Sans Devanagari", sans-serif',
  },
  {
    label: 'Classic Serif (Editorial)',
    value: 'Georgia, "Times New Roman", serif',
  },
  {
    label: 'Clean Sans (System)',
    value: '-apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", sans-serif',
  },
  {
    label: 'Warm Humanist',
    value: '"Trebuchet MS", "Noto Sans", sans-serif',
  },
  {
    label: 'Bold Display',
    value: '"Arial Black", "Noto Sans", sans-serif',
  },
];

export const BUILT_IN_TEMPLATES: SlideTemplate[] = [
  {
    id: 'classic-dark',
    name: 'Classic Dark',
    target: 'both',
    builtIn: true,
    fontFamily: '"Noto Sans", "Noto Sans Tamil", "Noto Sans Malayalam", "Noto Sans Devanagari", sans-serif',
    fontSizeScale: 1.0,
    fontWeight: 600,
    textCase: 'normal',
    lineHeight: 1.26,
    letterSpacing: -0.005,
    textColor: '#FDF7E8',
    secondaryColor: '#E7DEC8',
    referenceColor: '#FCDF50',
    textAlign: 'center',
    verticalAlign: 'center',
    paddingX: 7,
    paddingY: 6,
    outlineWidth: 0,
    outlineColor: '#000000',
    shadowOpacity: 0.72,
    shadowBlur: 16,
    plateEnabled: false,
    plateColor: '#121216',
    plateOpacity: 0.55,
    plateRadius: 16,
    platePadding: 24,
    bilingualLayout: 'stacked',
    secondaryScale: 0.84,
  },
  {
    id: 'sanctuary-gold',
    name: 'Sanctuary Gold',
    target: 'both',
    builtIn: true,
    fontFamily: 'Georgia, "Times New Roman", serif',
    fontSizeScale: 1.02,
    fontWeight: 700,
    textCase: 'normal',
    lineHeight: 1.32,
    letterSpacing: 0.015,
    textColor: '#FDF7E8',
    secondaryColor: '#FCDF50',
    referenceColor: '#F5A524',
    textAlign: 'center',
    verticalAlign: 'center',
    paddingX: 8,
    paddingY: 7,
    outlineWidth: 0,
    outlineColor: '#191818',
    shadowOpacity: 0.85,
    shadowBlur: 22,
    plateEnabled: true,
    plateColor: '#191818',
    plateOpacity: 0.36,
    plateRadius: 20,
    platePadding: 28,
    bilingualLayout: 'stacked',
    secondaryScale: 0.82,
  },
  {
    id: 'clean-lower-band',
    name: 'Clean Lower Band',
    target: 'both',
    builtIn: true,
    fontFamily: '"Noto Sans", "Noto Sans Tamil", "Noto Sans Malayalam", "Noto Sans Devanagari", sans-serif',
    fontSizeScale: 0.82,
    fontWeight: 600,
    textCase: 'normal',
    lineHeight: 1.24,
    letterSpacing: 0.005,
    textColor: '#FFFFFF',
    secondaryColor: '#F5E5A4',
    referenceColor: '#FCDF50',
    textAlign: 'center',
    verticalAlign: 'bottom',
    paddingX: 5,
    paddingY: 5,
    outlineWidth: 0,
    outlineColor: '#000000',
    shadowOpacity: 0.55,
    shadowBlur: 10,
    plateEnabled: true,
    plateColor: '#141418',
    plateOpacity: 0.78,
    plateRadius: 12,
    platePadding: 20,
    bilingualLayout: 'stacked',
    secondaryScale: 0.86,
  },
  {
    id: 'high-contrast-bold',
    name: 'High-Contrast Bold',
    target: 'lyrics',
    builtIn: true,
    fontFamily: '"Noto Sans", "Noto Sans Tamil", "Noto Sans Malayalam", "Noto Sans Devanagari", sans-serif',
    fontSizeScale: 1.12,
    fontWeight: 800,
    textCase: 'uppercase',
    lineHeight: 1.2,
    letterSpacing: 0.04,
    textColor: '#FFFFFF',
    secondaryColor: '#FCDF50',
    referenceColor: '#FCDF50',
    textAlign: 'center',
    verticalAlign: 'center',
    paddingX: 6,
    paddingY: 6,
    outlineWidth: 2,
    outlineColor: '#000000',
    shadowOpacity: 0.9,
    shadowBlur: 18,
    plateEnabled: false,
    plateColor: '#000000',
    plateOpacity: 0.65,
    plateRadius: 10,
    platePadding: 18,
    bilingualLayout: 'stacked',
    secondaryScale: 0.8,
  },
  {
    id: 'calm-editorial',
    name: 'Calm Editorial',
    target: 'scripture',
    builtIn: true,
    fontFamily: 'Georgia, "Times New Roman", serif',
    fontSizeScale: 0.94,
    fontWeight: 400,
    textCase: 'normal',
    lineHeight: 1.48,
    letterSpacing: 0.01,
    textColor: '#FDF7E8',
    secondaryColor: '#D6CEBE',
    referenceColor: '#FCDF50',
    textAlign: 'left',
    verticalAlign: 'center',
    paddingX: 11,
    paddingY: 9,
    outlineWidth: 0,
    outlineColor: '#000000',
    shadowOpacity: 0.55,
    shadowBlur: 14,
    plateEnabled: true,
    plateColor: '#1E1E1E',
    plateOpacity: 0.5,
    plateRadius: 18,
    platePadding: 34,
    bilingualLayout: 'separate',
    secondaryScale: 0.86,
  },
];

export const DEFAULT_TEMPLATE_ID = 'classic-dark';

const BUILT_IN_IDS = new Set(BUILT_IN_TEMPLATES.map((t) => t.id));
const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const FORBIDDEN_CSS_RE = /(url\s*\(|javascript:|expression\s*\(|@import|;|[{}<>]|data:)/i;

export function isSafeHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOR_RE.test(value.trim());
}

export function sanitizeHexColor(value: unknown, fallback: string): string {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (HEX_COLOR_RE.test(trimmed)) {
      if (trimmed.length === 4) {
        const [, r, g, b] = trimmed;
        return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
      }
      return trimmed.toUpperCase();
    }
  }
  return fallback;
}

export function hexToRgba(hex: string, alpha: number): string {
  const safe = sanitizeHexColor(hex, '#121216');
  const r = parseInt(safe.slice(1, 3), 16);
  const g = parseInt(safe.slice(3, 5), 16);
  const b = parseInt(safe.slice(5, 7), 16);
  const a = Math.max(0, Math.min(1, Number.isFinite(alpha) ? alpha : 1));
  return `rgba(${r}, ${g}, ${b}, ${a.toFixed(2)})`;
}

export function sanitizeFontFamily(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 240) return fallback;
  if (FORBIDDEN_CSS_RE.test(trimmed)) return fallback;
  // Allow only letters, numbers, spaces, commas, quotes, hyphens, underscores
  if (!/^[a-zA-Z0-9\s,"'_-]+$/.test(trimmed)) return fallback;
  return trimmed;
}

function clampNum(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

export function slugifyTemplateId(name: string, fallback = 'custom-template'): string {
  const cleaned = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const base = cleaned || fallback;
  return BUILT_IN_IDS.has(base) ? `${base}-custom` : base;
}

export function isBuiltInTemplateId(id: string): boolean {
  return BUILT_IN_IDS.has(id);
}

/** Validates and clamps every field of a SlideTemplate, rejecting unsafe CSS/colors. */
export function validateSlideTemplate(
  raw: unknown,
  options?: { allowBuiltInFlag?: boolean; fallback?: SlideTemplate },
): SlideTemplate {
  const fallback = options?.fallback ?? BUILT_IN_TEMPLATES[0];
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error('Template must be an object.');
  }
  const obj = raw as Record<string, unknown>;
  const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 64) : '';
  if (!name) {
    throw new Error('Please enter a template name.');
  }

  const rawId =
    typeof obj.id === 'string'
      ? obj.id.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 60)
      : '';
  const id = rawId || slugifyTemplateId(name);

  const target: TemplateTarget =
    obj.target === 'lyrics' || obj.target === 'scripture' || obj.target === 'both'
      ? obj.target
      : fallback.target;

  const textCase: TemplateTextCase =
    obj.textCase === 'normal' || obj.textCase === 'uppercase' || obj.textCase === 'capitalize'
      ? obj.textCase
      : fallback.textCase;

  const textAlign: SlideTemplate['textAlign'] =
    obj.textAlign === 'left' || obj.textAlign === 'right' || obj.textAlign === 'center'
      ? obj.textAlign
      : fallback.textAlign;

  const verticalAlign: TemplateVerticalAlign =
    obj.verticalAlign === 'top' || obj.verticalAlign === 'bottom' || obj.verticalAlign === 'center'
      ? obj.verticalAlign
      : fallback.verticalAlign;

  const bilingualLayout: TemplateBilingualLayout =
    obj.bilingualLayout === 'separate' || obj.bilingualLayout === 'stacked'
      ? obj.bilingualLayout
      : fallback.bilingualLayout;

  const rawWeight = clampNum(obj.fontWeight, 400, 900, fallback.fontWeight);
  const fontWeight = Math.round(rawWeight / 100) * 100;

  return {
    id,
    name,
    target,
    ...(options?.allowBuiltInFlag && obj.builtIn === true ? { builtIn: true } : {}),
    fontFamily: sanitizeFontFamily(obj.fontFamily, fallback.fontFamily),
    fontSizeScale: Number(clampNum(obj.fontSizeScale, 0.5, 2.0, fallback.fontSizeScale).toFixed(2)),
    fontWeight,
    textCase,
    lineHeight: Number(clampNum(obj.lineHeight, 0.9, 2.2, fallback.lineHeight).toFixed(2)),
    letterSpacing: Number(clampNum(obj.letterSpacing, -0.08, 0.3, fallback.letterSpacing).toFixed(3)),
    textColor: sanitizeHexColor(obj.textColor, fallback.textColor),
    secondaryColor: sanitizeHexColor(obj.secondaryColor, fallback.secondaryColor),
    referenceColor: sanitizeHexColor(obj.referenceColor, fallback.referenceColor),
    textAlign,
    verticalAlign,
    paddingX: Math.round(clampNum(obj.paddingX, 2, 25, fallback.paddingX)),
    paddingY: Math.round(clampNum(obj.paddingY, 2, 25, fallback.paddingY)),
    outlineWidth: Number(clampNum(obj.outlineWidth, 0, 6, fallback.outlineWidth).toFixed(1)),
    outlineColor: sanitizeHexColor(obj.outlineColor, fallback.outlineColor),
    shadowOpacity: Number(clampNum(obj.shadowOpacity, 0, 1, fallback.shadowOpacity).toFixed(2)),
    shadowBlur: Math.round(clampNum(obj.shadowBlur, 0, 40, fallback.shadowBlur)),
    plateEnabled: typeof obj.plateEnabled === 'boolean' ? obj.plateEnabled : fallback.plateEnabled,
    plateColor: sanitizeHexColor(obj.plateColor, fallback.plateColor),
    plateOpacity: Number(clampNum(obj.plateOpacity, 0, 1, fallback.plateOpacity).toFixed(2)),
    plateRadius: Math.round(clampNum(obj.plateRadius, 0, 48, fallback.plateRadius)),
    platePadding: Math.round(clampNum(obj.platePadding, 0, 64, fallback.platePadding)),
    bilingualLayout,
    secondaryScale: Number(clampNum(obj.secondaryScale, 0.5, 1.2, fallback.secondaryScale).toFixed(2)),
  };
}

/**
 * Validates the parsed JSON content of `templates.json`.
 * Never lets custom templates override built-in IDs.
 */
export function validateTemplatesFile(raw: unknown): SlideTemplate[] {
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === 'object' && raw !== null && Array.isArray((raw as Record<string, unknown>).templates)
      ? ((raw as Record<string, unknown>).templates as unknown[])
      : [];

  const result: SlideTemplate[] = [];
  const seen = new Set<string>(BUILT_IN_IDS);
  for (const item of list.slice(0, 100)) {
    try {
      const validated = validateSlideTemplate(item, { allowBuiltInFlag: false });
      if (seen.has(validated.id)) continue;
      seen.add(validated.id);
      result.push({ ...validated, builtIn: false });
    } catch {
      // Skip invalid template entry without breaking the library
    }
  }
  return result;
}

export function mergeBuiltInAndCustomTemplates(customTemplates: SlideTemplate[]): SlideTemplate[] {
  const customClean = customTemplates.filter((t) => !BUILT_IN_IDS.has(t.id));
  return [...BUILT_IN_TEMPLATES.map((t) => ({ ...t })), ...customClean];
}

export function duplicateTemplate(source: SlideTemplate, newName?: string): SlideTemplate {
  const baseName = (newName || `${source.name} Copy`).trim().slice(0, 64);
  return {
    ...source,
    id: `${slugifyTemplateId(baseName)}-${Date.now().toString(36).slice(-4)}`,
    name: baseName,
    builtIn: false,
  };
}

/**
 * Resolves the effective template for a slide.
 * Priority: song override (for songs) > output assignment > Classic Dark built-in.
 */
export function resolveTemplateForSlide(params: {
  templates: SlideTemplate[];
  songTemplateId?: string | null;
  outputTemplateId?: string | null;
}): SlideTemplate {
  const list = params.templates.length > 0 ? params.templates : BUILT_IN_TEMPLATES;
  if (params.songTemplateId) {
    const bySong = list.find((t) => t.id === params.songTemplateId);
    if (bySong) return bySong;
  }
  if (params.outputTemplateId) {
    const byOutput = list.find((t) => t.id === params.outputTemplateId);
    if (byOutput) return byOutput;
  }
  return list.find((t) => t.id === DEFAULT_TEMPLATE_ID) || BUILT_IN_TEMPLATES[0];
}

export function buildTemplateTextShadow(template: SlideTemplate): string {
  const parts: string[] = [];
  if (template.outlineWidth > 0) {
    const w = template.outlineWidth;
    const c = sanitizeHexColor(template.outlineColor, '#000000');
    // 8-direction crisp outline fallback that works consistently across Chromium/macOS/Windows
    const diag = Number((w * 0.7).toFixed(1));
    parts.push(
      `${w}px 0 0 ${c}`,
      `-${w}px 0 0 ${c}`,
      `0 ${w}px 0 ${c}`,
      `0 -${w}px 0 ${c}`,
      `${diag}px ${diag}px 0 ${c}`,
      `-${diag}px ${diag}px 0 ${c}`,
      `${diag}px -${diag}px 0 ${c}`,
      `-${diag}px -${diag}px 0 ${c}`,
    );
  }
  if (template.shadowOpacity > 0 && template.shadowBlur > 0) {
    parts.push(`0 3px ${template.shadowBlur}px rgba(0, 0, 0, ${template.shadowOpacity.toFixed(2)})`);
  }
  return parts.length > 0 ? parts.join(', ') : 'none';
}
