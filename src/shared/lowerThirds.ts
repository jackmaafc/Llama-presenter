import { filterOverlaysForOutput, interpolateTokens } from './messagesProps';
import type { AppSettings, LanguagePack, LiveState } from './types';

export type LowerThirdBandStyle =
  | 'clean-bar'
  | 'glass-pill'
  | 'accent-left'
  | 'solid-strip'
  | 'minimal-shadow';

export type LowerThirdPosition =
  | 'bottom-center'
  | 'bottom-left'
  | 'bottom-right'
  | 'bottom-full';

export type LowerThirdTransition = 'fade' | 'cut' | 'slide-up';

export interface LowerThirdConfig {
  enabled: boolean;
  bandStyle: LowerThirdBandStyle;
  position: LowerThirdPosition;
  /** Bottom margin in px at 1080p reference (0..240, default 42) */
  bottomMarginPx: number;
  /** Side horizontal margin in px (0..240, default 56) */
  sideMarginPx: number;
  /** Text scale multiplier (0.6..1.8, default 1.0) */
  fontScale: number;
  textAlign: 'left' | 'center' | 'right';
  /** Max displayed lyric lines per language (1..8, default 4) */
  maxLines: number;
  showReference: boolean;
  showChords: boolean;
  textColor: string;
  secondaryColor: string;
  referenceColor: string;
  accentColor: string;
  bgColor: string;
  plateEnabled: boolean;
  plateOpacity: number;
  plateRadius: number;
  blurBackdrop: boolean;
  transition: LowerThirdTransition;
  transitionMs: number;
  /** Independent Stream lower-third languages, default ['en'] (synced with primary STREAM output) */
  languages: string[];
}

export interface SpeakerCardItem {
  id: string;
  title: string;
  subtitle: string;
  accentColor: string;
  /** 0 = stay until hidden; > 0 auto-dismiss after N seconds */
  autoDismissSec: number;
}

export interface ActiveSpeakerCardState {
  instanceId: string;
  id: string;
  title: string;
  subtitle: string;
  accentColor: string;
  shownAtMs: number;
  expiresAtMs: number | null;
}

export interface StreamServerSettings {
  port: number;
  host: string;
  streamToken: string;
  /** Optional local-only read-only toggle allowing 127.0.0.1/::1 without ?token= */
  localReadOnlyNoToken: boolean;
}

export interface StreamOverlayBanner {
  instanceId: string;
  text: string;
  position: string;
  textColor: string;
  bgColor: string;
  bgOpacity: number;
  fontScale: number;
}

export interface StreamLivePayload {
  cleared: boolean;
  streamBlanked: boolean;
  look: {
    id: string;
    name: string;
    showLyrics: boolean;
    showMessages: boolean;
    showProps: boolean;
    showChords: boolean;
  };
  lowerThird: LowerThirdConfig;
  slide: {
    slideKey: string;
    label: string;
    lyricsByLang: Record<string, string>;
    reference?: string;
    isScripture: boolean;
  } | null;
  activeSpeakerCard: ActiveSpeakerCardState | null;
  messages: StreamOverlayBanner[];
  props: StreamOverlayBanner[];
  languages: Array<{ code: string; label: string; nativeLabel: string; fontFamily: string }>;
  updatedAt: number;
}

export interface NdiRuntimeStatus {
  platform: string;
  status: 'installed' | 'not-installed';
  runtimeInstalled: boolean;
  detectedPath: string | null;
  detectedVersion: string | null;
  checkedPaths: string[];
  nativeBridgeBuilt: false;
  syphonSupportedOnMac: boolean;
  checkedAt: string;
  summary: string;
}

export interface BuildStreamLivePayloadInput {
  liveState: LiveState | null | undefined;
  settings: AppSettings;
  activeSpeakerCard?: ActiveSpeakerCardState | null;
  nowMs?: number;
}

export const DEFAULT_STREAM_PORT = 41710;

export const DEFAULT_LOWER_THIRD_CONFIG: LowerThirdConfig = {
  enabled: true,
  bandStyle: 'clean-bar',
  position: 'bottom-center',
  bottomMarginPx: 42,
  sideMarginPx: 56,
  fontScale: 1.0,
  textAlign: 'center',
  maxLines: 4,
  showReference: true,
  showChords: false,
  textColor: '#FDF7E8',
  secondaryColor: '#F5E5A4',
  referenceColor: '#FCDF50',
  accentColor: '#FCDF50',
  bgColor: '#141418',
  plateEnabled: true,
  plateOpacity: 0.84,
  plateRadius: 12,
  blurBackdrop: true,
  transition: 'fade',
  transitionMs: 280,
  languages: ['en'],
};

const FALLBACK_LANGUAGES: LanguagePack[] = [
  {
    code: 'en',
    label: 'English',
    nativeLabel: 'English',
    fontFamily: '"Noto Sans", sans-serif',
    isDefault: true,
  },
  {
    code: 'ta',
    label: 'Tamil',
    nativeLabel: 'தமிழ்',
    fontFamily: '"Noto Sans Tamil", "Noto Sans", sans-serif',
    isDefault: true,
  },
  {
    code: 'ml',
    label: 'Malayalam',
    nativeLabel: 'മലയാളം',
    fontFamily: '"Noto Sans Malayalam", "Noto Sans", sans-serif',
    isDefault: true,
  },
  {
    code: 'hi',
    label: 'Hindi',
    nativeLabel: 'हिन्दी',
    fontFamily: '"Noto Sans Devanagari", "Noto Sans", sans-serif',
    isDefault: true,
  },
];

const VALID_BAND_STYLES = new Set<LowerThirdBandStyle>([
  'clean-bar',
  'glass-pill',
  'accent-left',
  'solid-strip',
  'minimal-shadow',
]);

const VALID_POSITIONS = new Set<LowerThirdPosition>([
  'bottom-center',
  'bottom-left',
  'bottom-right',
  'bottom-full',
]);

const VALID_TRANSITIONS = new Set<LowerThirdTransition>(['fade', 'cut', 'slide-up']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function asFiniteNumber(raw: unknown, fallback: number): number {
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback;
}

function sanitizeId(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return cleaned || fallback;
}

function sanitizeHexColor(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed) || /^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    return trimmed;
  }
  return fallback;
}

function sanitizeLangCodeLocal(rawCode: unknown): string {
  if (typeof rawCode !== 'string') return '';
  return rawCode
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '')
    .slice(0, 12);
}

function stripInlineChordsLocal(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .normalize('NFC')
    .split('\n')
    .map((line) => line.replace(/\[[^\]]+\]/g, '').replace(/[ \t]{2,}/g, ' ').trimEnd())
    .join('\n');
}

function isValidIpv4Literal(host: string): boolean {
  const parts = host.split('.');
  if (parts.length !== 4) return false;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return false;
    const n = Number(part);
    if (n < 0 || n > 255) return false;
  }
  return true;
}

export function createDefaultLowerThirdConfig(): LowerThirdConfig {
  return {
    ...DEFAULT_LOWER_THIRD_CONFIG,
    languages: [...DEFAULT_LOWER_THIRD_CONFIG.languages],
  };
}

export function createDefaultSpeakerCards(): SpeakerCardItem[] {
  return [
    {
      id: 'spk-pastor',
      title: 'Pastor',
      subtitle: 'Sunday Morning Message',
      accentColor: '#FCDF50',
      autoDismissSec: 8,
    },
    {
      id: 'spk-worship',
      title: 'Worship Team',
      subtitle: 'Praise & Worship',
      accentColor: '#F5A524',
      autoDismissSec: 8,
    },
    {
      id: 'spk-guest',
      title: 'Guest Speaker',
      subtitle: 'Special Message',
      accentColor: '#FCDF50',
      autoDismissSec: 0,
    },
  ];
}

export function createDefaultStreamServerSettings(): StreamServerSettings {
  return {
    port: DEFAULT_STREAM_PORT,
    host: '127.0.0.1',
    streamToken: '',
    localReadOnlyNoToken: false,
  };
}

export function validateLowerThirdConfig(
  raw: unknown,
  fallback?: LowerThirdConfig,
): LowerThirdConfig {
  const base = fallback
    ? { ...fallback, languages: [...fallback.languages] }
    : createDefaultLowerThirdConfig();
  if (!isRecord(raw)) return base;

  const bandStyle =
    typeof raw.bandStyle === 'string' && VALID_BAND_STYLES.has(raw.bandStyle as LowerThirdBandStyle)
      ? (raw.bandStyle as LowerThirdBandStyle)
      : base.bandStyle;

  const position =
    typeof raw.position === 'string' && VALID_POSITIONS.has(raw.position as LowerThirdPosition)
      ? (raw.position as LowerThirdPosition)
      : base.position;

  const textAlign: LowerThirdConfig['textAlign'] =
    raw.textAlign === 'left' || raw.textAlign === 'center' || raw.textAlign === 'right'
      ? raw.textAlign
      : base.textAlign;

  const transition =
    typeof raw.transition === 'string' && VALID_TRANSITIONS.has(raw.transition as LowerThirdTransition)
      ? (raw.transition as LowerThirdTransition)
      : base.transition;

  let languages = base.languages;
  if (Array.isArray(raw.languages)) {
    const cleaned = Array.from(
      new Set(raw.languages.map((l) => sanitizeLangCodeLocal(l)).filter(Boolean)),
    ).slice(0, 8);
    if (cleaned.length > 0) {
      languages = cleaned;
    } else {
      languages = ['en'];
    }
  }
  if (languages.length === 0) {
    languages = ['en'];
  }

  return {
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : base.enabled,
    bandStyle,
    position,
    bottomMarginPx: Math.round(clamp(asFiniteNumber(raw.bottomMarginPx, base.bottomMarginPx), 0, 240)),
    sideMarginPx: Math.round(clamp(asFiniteNumber(raw.sideMarginPx, base.sideMarginPx), 0, 240)),
    fontScale: Number(clamp(asFiniteNumber(raw.fontScale, base.fontScale), 0.6, 1.8).toFixed(2)),
    textAlign,
    maxLines: Math.round(clamp(asFiniteNumber(raw.maxLines, base.maxLines), 1, 8)),
    showReference: typeof raw.showReference === 'boolean' ? raw.showReference : base.showReference,
    showChords: typeof raw.showChords === 'boolean' ? raw.showChords : base.showChords,
    textColor: sanitizeHexColor(raw.textColor, base.textColor),
    secondaryColor: sanitizeHexColor(raw.secondaryColor, base.secondaryColor),
    referenceColor: sanitizeHexColor(raw.referenceColor, base.referenceColor),
    accentColor: sanitizeHexColor(raw.accentColor, base.accentColor),
    bgColor: sanitizeHexColor(raw.bgColor, base.bgColor),
    plateEnabled: typeof raw.plateEnabled === 'boolean' ? raw.plateEnabled : base.plateEnabled,
    plateOpacity: Number(clamp(asFiniteNumber(raw.plateOpacity, base.plateOpacity), 0, 1).toFixed(2)),
    plateRadius: Math.round(clamp(asFiniteNumber(raw.plateRadius, base.plateRadius), 0, 32)),
    blurBackdrop: typeof raw.blurBackdrop === 'boolean' ? raw.blurBackdrop : base.blurBackdrop,
    transition,
    transitionMs: Math.round(clamp(asFiniteNumber(raw.transitionMs, base.transitionMs), 0, 1500)),
    languages,
  };
}

export function validateSpeakerCardItem(raw: unknown, idx = 0): SpeakerCardItem | null {
  if (!isRecord(raw)) return null;
  const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 100) : '';
  if (!title) return null;
  const subtitle = typeof raw.subtitle === 'string' ? raw.subtitle.trim().slice(0, 160) : '';
  const autoDismissSec = Math.round(clamp(asFiniteNumber(raw.autoDismissSec, 0), 0, 3600));
  return {
    id: sanitizeId(raw.id, `speaker-${idx + 1}`),
    title,
    subtitle,
    accentColor: sanitizeHexColor(raw.accentColor, '#FCDF50'),
    autoDismissSec,
  };
}

export function validateSpeakerCards(raw: unknown): SpeakerCardItem[] {
  if (!Array.isArray(raw)) {
    return createDefaultSpeakerCards();
  }
  const out: SpeakerCardItem[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < raw.length && out.length < 50; i += 1) {
    const item = validateSpeakerCardItem(raw[i], i);
    if (!item) continue;
    let id = item.id;
    if (seen.has(id)) {
      let bump = 2;
      while (seen.has(`${id}-${bump}`)) bump += 1;
      id = `${id}-${bump}`;
    }
    seen.add(id);
    out.push({ ...item, id });
  }
  return out;
}

export function validateActiveSpeakerCard(raw: unknown): ActiveSpeakerCardState | null {
  if (!isRecord(raw)) return null;
  const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 100) : '';
  if (!title) return null;
  const id = sanitizeId(raw.id, 'speaker');
  const subtitle = typeof raw.subtitle === 'string' ? raw.subtitle.trim().slice(0, 160) : '';
  const shownAtMs =
    typeof raw.shownAtMs === 'number' && Number.isFinite(raw.shownAtMs) ? raw.shownAtMs : Date.now();
  const expiresAtMs =
    typeof raw.expiresAtMs === 'number' && Number.isFinite(raw.expiresAtMs) ? raw.expiresAtMs : null;
  return {
    instanceId: sanitizeId(raw.instanceId, `${id}-${Math.round(shownAtMs).toString(36)}`),
    id,
    title,
    subtitle,
    accentColor: sanitizeHexColor(raw.accentColor, '#FCDF50'),
    shownAtMs,
    expiresAtMs,
  };
}

export function toActiveSpeakerCard(
  item: SpeakerCardItem,
  nowMs: number = Date.now(),
): ActiveSpeakerCardState {
  const autoDismissSec = Math.round(clamp(asFiniteNumber(item.autoDismissSec, 0), 0, 3600));
  return {
    instanceId: `${item.id}-${nowMs.toString(36)}`,
    id: item.id,
    title: item.title,
    subtitle: item.subtitle,
    accentColor: sanitizeHexColor(item.accentColor, '#FCDF50'),
    shownAtMs: nowMs,
    expiresAtMs: autoDismissSec > 0 ? nowMs + autoDismissSec * 1000 : null,
  };
}

export function isSpeakerCardExpired(
  card: { expiresAtMs: number | null } | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  return Boolean(card && card.expiresAtMs !== null && nowMs >= card.expiresAtMs);
}

export function validateStreamServerSettings(
  raw: unknown,
  fallback?: StreamServerSettings,
  options?: { allowToken?: boolean },
): StreamServerSettings {
  const base = fallback ? { ...fallback } : createDefaultStreamServerSettings();
  if (!isRecord(raw)) return base;

  const port =
    typeof raw.port === 'number' &&
    Number.isInteger(raw.port) &&
    raw.port >= 1024 &&
    raw.port <= 65535
      ? raw.port
      : base.port;

  let host = base.host;
  if (typeof raw.host === 'string') {
    const trimmed = raw.host.trim();
    if (trimmed === '127.0.0.1' || trimmed === '0.0.0.0' || isValidIpv4Literal(trimmed)) {
      host = trimmed;
    }
  }

  let streamToken = base.streamToken;
  if (options?.allowToken === true && typeof raw.streamToken === 'string') {
    const candidate = raw.streamToken.trim();
    if (/^[a-zA-Z0-9_-]{16,128}$/.test(candidate)) {
      streamToken = candidate;
    }
  }

  const localReadOnlyNoToken =
    typeof raw.localReadOnlyNoToken === 'boolean'
      ? raw.localReadOnlyNoToken
      : base.localReadOnlyNoToken;

  return {
    port,
    host,
    streamToken,
    localReadOnlyNoToken,
  };
}

export function buildStreamLivePayload(input: BuildStreamLivePayloadInput): StreamLivePayload {
  const nowMs =
    typeof input.nowMs === 'number' && Number.isFinite(input.nowMs) ? input.nowMs : Date.now();
  const lowerThird = validateLowerThirdConfig(input.settings.lowerThird);
  const streamOutput = (input.settings.outputs ?? []).find((o) => o.category === 'STREAM') ?? null;
  const streamBlanked = streamOutput ? !streamOutput.enabled || streamOutput.blanked : false;

  const activeLook = input.liveState?.studio?.activeLook ?? null;
  const look = {
    id: activeLook?.id ?? 'look-default',
    name: activeLook?.name ?? 'Default',
    showLyrics: activeLook ? activeLook.showLyrics : true,
    showMessages: activeLook ? activeLook.showMessages : true,
    showProps: activeLook ? activeLook.showProps : true,
    showChords: activeLook ? activeLook.showChords : false,
  };

  const cleared = input.liveState ? Boolean(input.liveState.cleared) : true;
  const keepChords = Boolean(lowerThird.showChords || look.showChords);

  let slide: StreamLivePayload['slide'] = null;
  if (!streamBlanked && !cleared && lowerThird.enabled && look.showLyrics && input.liveState?.slide) {
    const srcSlide = input.liveState.slide;
    const lyricsByLang: Record<string, string> = {};
    for (const [langCode, rawText] of Object.entries(srcSlide.lyricsByLang || {})) {
      const cleanLang = sanitizeLangCodeLocal(langCode);
      if (!cleanLang || typeof rawText !== 'string') continue;
      lyricsByLang[cleanLang] = keepChords
        ? rawText.replace(/\r\n?/g, '\n').normalize('NFC')
        : stripInlineChordsLocal(rawText);
    }
    const isScripture = Boolean(
      (srcSlide.reference && srcSlide.reference.trim()) ||
        srcSlide.sectionId.startsWith('scripture'),
    );
    slide = {
      slideKey: srcSlide.slideKey,
      label: srcSlide.label,
      lyricsByLang,
      ...(lowerThird.showReference && srcSlide.reference
        ? { reference: srcSlide.reference }
        : {}),
      isScripture,
    };
  }

  const activeSpeakerCard =
    !streamBlanked && input.activeSpeakerCard && !isSpeakerCardExpired(input.activeSpeakerCard, nowMs)
      ? { ...input.activeSpeakerCard }
      : null;

  const tokenCtx = {
    nowMs,
    stageTimers: input.liveState?.studio?.stageTimers,
    generalTimers: input.liveState?.studio?.generalTimers,
    variables: input.liveState?.studio?.customVariables,
  };

  const messages: StreamOverlayBanner[] =
    !streamBlanked && look.showMessages
      ? filterOverlaysForOutput(
          input.liveState?.studio?.activeMessages ?? [],
          'STREAM',
          nowMs,
        ).map((m) => ({
          instanceId: m.instanceId,
          text: interpolateTokens(m.text, tokenCtx),
          position: m.position,
          textColor: m.textColor,
          bgColor: m.bgColor,
          bgOpacity: m.bgOpacity,
          fontScale: m.fontScale,
        }))
      : [];

  const props: StreamOverlayBanner[] =
    !streamBlanked && look.showProps
      ? filterOverlaysForOutput(
          input.liveState?.studio?.activeProps ?? [],
          'STREAM',
          nowMs,
        ).map((p) => ({
          instanceId: p.instanceId,
          text: interpolateTokens(p.text, tokenCtx),
          position: p.position,
          textColor: p.textColor,
          bgColor: p.bgColor,
          bgOpacity: p.bgOpacity,
          fontScale: p.fontScale,
        }))
      : [];

  const langSource =
    input.settings.languages && input.settings.languages.length > 0
      ? input.settings.languages
      : FALLBACK_LANGUAGES;
  const languages = langSource.map((l) => ({
    code: l.code,
    label: l.label,
    nativeLabel: l.nativeLabel,
    fontFamily: l.fontFamily,
  }));

  return {
    cleared,
    streamBlanked,
    look,
    lowerThird,
    slide,
    activeSpeakerCard,
    messages,
    props,
    languages,
    updatedAt: nowMs,
  };
}
