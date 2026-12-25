import { formatClock, formatDuration, getActiveAgendaTimer, type StageTimer } from './stage';
import type { OutputCategory } from './types';

export type MessagePosition = 'top' | 'center' | 'bottom';

export type PropPosition =
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right'
  | 'center'
  | 'bottom-bar';

export interface StageMessageItem {
  id: string;
  name: string;
  text: string;
  position: MessagePosition;
  textColor: string;
  bgColor: string;
  /** 0.0 to 1.0 */
  bgOpacity: number;
  /** 0.6 to 2.0 */
  fontScale: number;
  /** 0 = manual dismiss; > 0 auto-hides after this many seconds */
  dismissSec: number;
  targetCategories: OutputCategory[];
}

export interface ActiveMessageState {
  instanceId: string;
  id: string;
  name: string;
  text: string;
  position: MessagePosition;
  textColor: string;
  bgColor: string;
  bgOpacity: number;
  fontScale: number;
  targetCategories: OutputCategory[];
  shownAtMs: number;
  expiresAtMs: number | null;
}

export interface PropItem {
  id: string;
  name: string;
  text: string;
  position: PropPosition;
  textColor: string;
  bgColor: string;
  /** 0.0 to 1.0 */
  bgOpacity: number;
  /** 0.6 to 2.0 */
  fontScale: number;
  /** 0 = stays until cleared; > 0 auto-hides after this many seconds */
  autoClearSec: number;
  targetCategories: OutputCategory[];
}

export interface ActivePropState {
  instanceId: string;
  id: string;
  name: string;
  text: string;
  position: PropPosition;
  textColor: string;
  bgColor: string;
  bgOpacity: number;
  fontScale: number;
  targetCategories: OutputCategory[];
  shownAtMs: number;
  expiresAtMs: number | null;
}

export interface TokenContext {
  nowMs?: number;
  stageTimers?: StageTimer[];
  generalTimers?: StageTimer[];
  variables?: Record<string, string>;
}

export const DISMISS_PRESET_SECONDS = [0, 5, 8, 10, 15, 30, 60] as const;

const TOKEN_REGEX = /\{\{([a-zA-Z0-9_ :.-]{1,64})\}\}/g;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function asString(raw: unknown, maxLen: number, fallback = ''): string {
  if (typeof raw !== 'string') return fallback;
  return raw.length > maxLen ? raw.slice(0, maxLen) : raw;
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

function sanitizeCategories(raw: unknown, fallback: OutputCategory[]): OutputCategory[] {
  if (!Array.isArray(raw)) return [...fallback];
  const out: OutputCategory[] = [];
  for (const item of raw) {
    if (item === 'AUDIENCE' || item === 'STREAM' || item === 'STAGE') {
      if (!out.includes(item)) out.push(item);
    }
  }
  return out.length > 0 ? out : [...fallback];
}

function sanitizeMessagePosition(raw: unknown): MessagePosition {
  if (raw === 'top' || raw === 'center' || raw === 'bottom') return raw;
  return 'bottom';
}

function sanitizePropPosition(raw: unknown): PropPosition {
  if (
    raw === 'top-left' ||
    raw === 'top-right' ||
    raw === 'bottom-left' ||
    raw === 'bottom-right' ||
    raw === 'center' ||
    raw === 'bottom-bar'
  ) {
    return raw;
  }
  return 'bottom-right';
}

/**
 * Pure, safe template token resolver.
 * Never evaluates code, never parses HTML; output is ALWAYS plain text for React text nodes.
 * Supports:
 * - `{{clock}}` / `{{clock12}}` -> e.g. `10:30 AM`
 * - `{{clock24}}` -> e.g. `22:30`
 * - `{{agenda:any}}` -> active Agenda timer label (e.g. `Worship Set`)
 * - `{{agenda:<name>}}` -> remaining time of the named Agenda timer (`MM:SS`)
 * - `{{timer:<name>}}` -> remaining time of the named General or Agenda timer (`MM:SS`)
 * - `{{VariableName}}` -> custom variable value (case-insensitive fallback)
 * Unknown tokens are left intact as safe literal text.
 */
export function interpolateTokens(template: string, context: TokenContext = {}): string {
  if (typeof template !== 'string' || !template) return '';
  const nowMs = typeof context.nowMs === 'number' && Number.isFinite(context.nowMs) ? context.nowMs : Date.now();
  const stageTimers = context.stageTimers ?? [];
  const generalTimers = context.generalTimers ?? [];
  const variables = context.variables ?? {};

  const lowerVarMap = new Map<string, string>();
  for (const [k, v] of Object.entries(variables)) {
    if (typeof v === 'string') {
      lowerVarMap.set(k.trim().toLowerCase(), v);
    }
  }

  return template.replace(TOKEN_REGEX, (fullMatch, rawToken: string) => {
    const token = rawToken.trim();
    const lower = token.toLowerCase();

    if (lower === 'clock' || lower === 'clock12') {
      return formatClock(nowMs, '12');
    }
    if (lower === 'clock24') {
      return formatClock(nowMs, '24');
    }

    if (lower.startsWith('agenda:')) {
      const target = token.slice(7).trim().toLowerCase();
      if (target === 'any' || target === 'current' || target === 'active') {
        const active = getActiveAgendaTimer(stageTimers);
        return active ? active.name : '';
      }
      const match = stageTimers.find((t) => t.name.trim().toLowerCase() === target);
      if (match) {
        return formatDuration(match.remainingSec);
      }
      return fullMatch;
    }

    if (lower.startsWith('timer:')) {
      const target = token.slice(6).trim().toLowerCase();
      const match =
        generalTimers.find((t) => t.name.trim().toLowerCase() === target) ||
        stageTimers.find((t) => t.name.trim().toLowerCase() === target);
      if (match) {
        return formatDuration(match.remainingSec);
      }
      return fullMatch;
    }

    if (Object.prototype.hasOwnProperty.call(variables, token)) {
      return variables[token];
    }
    if (lowerVarMap.has(lower)) {
      return lowerVarMap.get(lower)!;
    }

    return fullMatch;
  });
}

export function hexToRgba(hex: string, opacity: number): string {
  const safeHex = sanitizeHexColor(hex, '#191818');
  const alpha = clamp(Number.isFinite(opacity) ? opacity : 0.85, 0, 1);
  let r = 25;
  let g = 24;
  let b = 24;
  if (safeHex.length === 4) {
    r = parseInt(safeHex[1] + safeHex[1], 16);
    g = parseInt(safeHex[2] + safeHex[2], 16);
    b = parseInt(safeHex[3] + safeHex[3], 16);
  } else if (safeHex.length === 7) {
    r = parseInt(safeHex.slice(1, 3), 16);
    g = parseInt(safeHex.slice(3, 5), 16);
    b = parseInt(safeHex.slice(5, 7), 16);
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(2)})`;
}

export function isOverlayExpired(item: { expiresAtMs: number | null }, nowMs: number): boolean {
  return item.expiresAtMs !== null && nowMs >= item.expiresAtMs;
}

export function pruneExpiredOverlays<T extends { expiresAtMs: number | null }>(
  items: T[],
  nowMs: number = Date.now(),
): { items: T[]; changed: boolean } {
  const kept = items.filter((item) => !isOverlayExpired(item, nowMs));
  return { items: kept, changed: kept.length !== items.length };
}

export function toActiveMessage(item: StageMessageItem, nowMs: number = Date.now()): ActiveMessageState {
  const dismissSec = clamp(Math.round(item.dismissSec || 0), 0, 3600);
  return {
    instanceId: `${item.id}-${nowMs.toString(36)}`,
    id: item.id,
    name: item.name,
    text: item.text,
    position: item.position,
    textColor: item.textColor,
    bgColor: item.bgColor,
    bgOpacity: item.bgOpacity,
    fontScale: item.fontScale,
    targetCategories: [...item.targetCategories],
    shownAtMs: nowMs,
    expiresAtMs: dismissSec > 0 ? nowMs + dismissSec * 1000 : null,
  };
}

export function toActiveProp(item: PropItem, nowMs: number = Date.now()): ActivePropState {
  const autoClearSec = clamp(Math.round(item.autoClearSec || 0), 0, 3600);
  return {
    instanceId: `${item.id}-${nowMs.toString(36)}`,
    id: item.id,
    name: item.name,
    text: item.text,
    position: item.position,
    textColor: item.textColor,
    bgColor: item.bgColor,
    bgOpacity: item.bgOpacity,
    fontScale: item.fontScale,
    targetCategories: [...item.targetCategories],
    shownAtMs: nowMs,
    expiresAtMs: autoClearSec > 0 ? nowMs + autoClearSec * 1000 : null,
  };
}

export function filterOverlaysForOutput<T extends { targetCategories: OutputCategory[]; expiresAtMs: number | null }>(
  overlays: T[],
  category: OutputCategory,
  nowMs: number = Date.now(),
): T[] {
  return overlays.filter(
    (item) => item.targetCategories.includes(category) && !isOverlayExpired(item, nowMs),
  );
}

export function createDefaultMessages(): StageMessageItem[] {
  return [
    {
      id: 'msg-welcome',
      name: 'Welcome',
      text: 'Welcome to our service — starting in {{timer:Pre-Service}}',
      position: 'bottom',
      textColor: '#FDF7E8',
      bgColor: '#191818',
      bgOpacity: 0.88,
      fontScale: 1.0,
      dismissSec: 0,
      targetCategories: ['AUDIENCE', 'STREAM'],
    },
    {
      id: 'msg-service-starting',
      name: 'Service Starting',
      text: 'Service begins at {{clock12}}',
      position: 'center',
      textColor: '#191818',
      bgColor: '#FCDF50',
      bgOpacity: 0.94,
      fontScale: 1.1,
      dismissSec: 10,
      targetCategories: ['AUDIENCE', 'STREAM', 'STAGE'],
    },
  ];
}

export function createDefaultCustomVariables(): Record<string, string> {
  return {
    ChurchName: 'Grace Church',
    WifiName: 'Guest Wi-Fi',
  };
}

export function createDefaultProps(): PropItem[] {
  return [
    {
      id: 'prop-welcome-banner',
      name: 'Welcome Banner',
      text: 'Welcome to {{ChurchName}}',
      position: 'bottom-right',
      textColor: '#191818',
      bgColor: '#FCDF50',
      bgOpacity: 0.95,
      fontScale: 0.95,
      autoClearSec: 0,
      targetCategories: ['AUDIENCE', 'STREAM'],
    },
    {
      id: 'prop-clock-bug',
      name: 'Live Clock Bug',
      text: '{{clock12}}',
      position: 'top-right',
      textColor: '#FDF7E8',
      bgColor: '#191818',
      bgOpacity: 0.8,
      fontScale: 0.9,
      autoClearSec: 0,
      targetCategories: ['AUDIENCE', 'STREAM'],
    },
  ];
}

export function validateMessageItem(raw: unknown, idx = 0): StageMessageItem | null {
  if (!isRecord(raw)) return null;
  const name = asString(raw.name, 80).trim();
  if (!name) return null;
  const dismissSec =
    typeof raw.dismissSec === 'number' && Number.isFinite(raw.dismissSec)
      ? clamp(Math.round(raw.dismissSec), 0, 3600)
      : 0;
  return {
    id: sanitizeId(raw.id, `msg-${idx + 1}`),
    name,
    text: asString(raw.text, 500),
    position: sanitizeMessagePosition(raw.position),
    textColor: sanitizeHexColor(raw.textColor, '#FDF7E8'),
    bgColor: sanitizeHexColor(raw.bgColor, '#191818'),
    bgOpacity: Number(clamp(typeof raw.bgOpacity === 'number' && Number.isFinite(raw.bgOpacity) ? raw.bgOpacity : 0.88, 0, 1).toFixed(2)),
    fontScale: Number(clamp(typeof raw.fontScale === 'number' && Number.isFinite(raw.fontScale) ? raw.fontScale : 1, 0.6, 2).toFixed(2)),
    dismissSec,
    targetCategories: sanitizeCategories(raw.targetCategories, ['AUDIENCE', 'STREAM']),
  };
}

export function validatePropItem(raw: unknown, idx = 0): PropItem | null {
  if (!isRecord(raw)) return null;
  const name = asString(raw.name, 80).trim();
  if (!name) return null;
  const autoClearSec =
    typeof raw.autoClearSec === 'number' && Number.isFinite(raw.autoClearSec)
      ? clamp(Math.round(raw.autoClearSec), 0, 3600)
      : 0;
  return {
    id: sanitizeId(raw.id, `prop-${idx + 1}`),
    name,
    text: asString(raw.text, 300),
    position: sanitizePropPosition(raw.position),
    textColor: sanitizeHexColor(raw.textColor, '#FDF7E8'),
    bgColor: sanitizeHexColor(raw.bgColor, '#191818'),
    bgOpacity: Number(clamp(typeof raw.bgOpacity === 'number' && Number.isFinite(raw.bgOpacity) ? raw.bgOpacity : 0.85, 0, 1).toFixed(2)),
    fontScale: Number(clamp(typeof raw.fontScale === 'number' && Number.isFinite(raw.fontScale) ? raw.fontScale : 0.95, 0.6, 2).toFixed(2)),
    autoClearSec,
    targetCategories: sanitizeCategories(raw.targetCategories, ['AUDIENCE', 'STREAM']),
  };
}

export function validateCustomVariables(raw: unknown): Record<string, string> {
  if (!isRecord(raw)) return createDefaultCustomVariables();
  const out: Record<string, string> = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw)) {
    if (count >= 50) break;
    const key = k.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
    if (!key) continue;
    if (typeof v === 'string') {
      out[key] = asString(v, 200);
      count += 1;
    }
  }
  return out;
}

export function validateActiveMessageState(raw: unknown, idx = 0): ActiveMessageState | null {
  if (!isRecord(raw)) return null;
  const id = sanitizeId(raw.id, `active-msg-${idx + 1}`);
  const text = asString(raw.text, 500);
  if (!text.trim()) return null;
  return {
    instanceId: sanitizeId(raw.instanceId, `${id}-${idx}`),
    id,
    name: asString(raw.name, 80, 'Message'),
    text,
    position: sanitizeMessagePosition(raw.position),
    textColor: sanitizeHexColor(raw.textColor, '#FDF7E8'),
    bgColor: sanitizeHexColor(raw.bgColor, '#191818'),
    bgOpacity: Number(clamp(typeof raw.bgOpacity === 'number' && Number.isFinite(raw.bgOpacity) ? raw.bgOpacity : 0.88, 0, 1).toFixed(2)),
    fontScale: Number(clamp(typeof raw.fontScale === 'number' && Number.isFinite(raw.fontScale) ? raw.fontScale : 1, 0.6, 2).toFixed(2)),
    targetCategories: sanitizeCategories(raw.targetCategories, ['AUDIENCE', 'STREAM']),
    shownAtMs: typeof raw.shownAtMs === 'number' && Number.isFinite(raw.shownAtMs) ? raw.shownAtMs : Date.now(),
    expiresAtMs: typeof raw.expiresAtMs === 'number' && Number.isFinite(raw.expiresAtMs) ? raw.expiresAtMs : null,
  };
}

export function validateActivePropState(raw: unknown, idx = 0): ActivePropState | null {
  if (!isRecord(raw)) return null;
  const id = sanitizeId(raw.id, `active-prop-${idx + 1}`);
  const text = asString(raw.text, 300);
  if (!text.trim()) return null;
  return {
    instanceId: sanitizeId(raw.instanceId, `${id}-${idx}`),
    id,
    name: asString(raw.name, 80, 'Prop'),
    text,
    position: sanitizePropPosition(raw.position),
    textColor: sanitizeHexColor(raw.textColor, '#FDF7E8'),
    bgColor: sanitizeHexColor(raw.bgColor, '#191818'),
    bgOpacity: Number(clamp(typeof raw.bgOpacity === 'number' && Number.isFinite(raw.bgOpacity) ? raw.bgOpacity : 0.85, 0, 1).toFixed(2)),
    fontScale: Number(clamp(typeof raw.fontScale === 'number' && Number.isFinite(raw.fontScale) ? raw.fontScale : 0.95, 0.6, 2).toFixed(2)),
    targetCategories: sanitizeCategories(raw.targetCategories, ['AUDIENCE', 'STREAM']),
    shownAtMs: typeof raw.shownAtMs === 'number' && Number.isFinite(raw.shownAtMs) ? raw.shownAtMs : Date.now(),
    expiresAtMs: typeof raw.expiresAtMs === 'number' && Number.isFinite(raw.expiresAtMs) ? raw.expiresAtMs : null,
  };
}
