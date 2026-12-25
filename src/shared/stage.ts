export type TimerStatus = 'stopped' | 'running' | 'paused';

export interface StageTimer {
  id: string;
  name: string;
  speaker: string;
  notes: string;
  /** Target duration in whole seconds (1..86400) */
  durationSec: number;
  /** For Agenda (stage) timers: automatically start next timer when reaching 0 */
  autoAdvance: boolean;
  /** Remaining seconds (can go negative during overtime on agenda/general timers) */
  remainingSec: number;
  status: TimerStatus;
  /** Epoch ms timestamp when the timer was last started/resumed while running */
  endTargetMs: number | null;
}

export type StageDisplayMode = 'normal' | 'timer' | 'mirror';
export type StageQuickMessageColor = 'white' | 'green' | 'red';

export interface StageQuickMessage {
  text: string;
  color: StageQuickMessageColor;
  bold: boolean;
  uppercase: boolean;
  fullScreen: boolean;
  visible: boolean;
}

export interface StageDisplayConfig {
  mode: StageDisplayMode;
  quickMessage: StageQuickMessage;
  showChordsOnStage: boolean;
  /** Incremented each time operator clicks Flash; triggers one brief amber flash ring on Stage output */
  flashNonce: number;
}

export const MIN_TIMER_SECONDS = 5;
export const MAX_TIMER_SECONDS = 86400; // 24 hours
export const MIN_OVERTIME_SECONDS = -86400;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function sanitizeId(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return cleaned || fallback;
}

function asString(raw: unknown, maxLen: number, fallback = ''): string {
  if (typeof raw !== 'string') return fallback;
  return raw.length > maxLen ? raw.slice(0, maxLen) : raw;
}

/** Formats seconds into `MM:SS` or `H:MM:SS` (prefixed with `-` if overtime). */
export function formatDuration(totalSeconds: number): string {
  const safe = Number.isFinite(totalSeconds) ? Math.round(totalSeconds) : 0;
  const negative = safe < 0;
  const abs = Math.abs(safe);
  const hours = Math.floor(abs / 3600);
  const minutes = Math.floor((abs % 3600) / 60);
  const seconds = abs % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  const body = hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
  return negative ? `-${body}` : body;
}

/** Formats wall-clock time as `10:30 AM` (12-hour) or `22:30` (24-hour). */
export function formatClock(nowMs: number = Date.now(), style: '12' | '24' = '12'): string {
  const d = new Date(nowMs);
  if (Number.isNaN(d.getTime())) return '';
  const hours24 = d.getHours();
  const minutes = String(d.getMinutes()).padStart(2, '0');
  if (style === '24') {
    return `${String(hours24).padStart(2, '0')}:${minutes}`;
  }
  const suffix = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 || 12;
  return `${hours12}:${minutes} ${suffix}`;
}

/** Formats the estimated wall-clock finish time given remaining seconds. */
export function formatEndsAt(remainingSec: number, nowMs: number = Date.now()): string {
  const safe = Number.isFinite(remainingSec) ? remainingSec : 0;
  const endMs = nowMs + safe * 1000;
  return formatClock(endMs, '12');
}

export function startTimer(timer: StageTimer, nowMs: number = Date.now()): StageTimer {
  return {
    ...timer,
    status: 'running',
    endTargetMs: nowMs + timer.remainingSec * 1000,
  };
}

export function pauseTimer(timer: StageTimer, nowMs: number = Date.now()): StageTimer {
  if (timer.status !== 'running') return timer;
  const remainingSec =
    timer.endTargetMs !== null
      ? Math.round((timer.endTargetMs - nowMs) / 1000)
      : timer.remainingSec;
  return {
    ...timer,
    status: 'paused',
    remainingSec: clamp(remainingSec, MIN_OVERTIME_SECONDS, MAX_TIMER_SECONDS),
    endTargetMs: null,
  };
}

export function resetTimer(timer: StageTimer): StageTimer {
  return {
    ...timer,
    status: 'stopped',
    remainingSec: timer.durationSec,
    endTargetMs: null,
  };
}

export function adjustTimerSeconds(
  timer: StageTimer,
  deltaSec: number,
  nowMs: number = Date.now(),
): StageTimer {
  const safeDelta = Number.isFinite(deltaSec) ? Math.round(deltaSec) : 0;
  const currentRem =
    timer.status === 'running' && timer.endTargetMs !== null
      ? Math.round((timer.endTargetMs - nowMs) / 1000)
      : timer.remainingSec;
  const nextRem = clamp(currentRem + safeDelta, MIN_OVERTIME_SECONDS, MAX_TIMER_SECONDS);
  return {
    ...timer,
    remainingSec: nextRem,
    endTargetMs: timer.status === 'running' ? nowMs + nextRem * 1000 : null,
  };
}

/**
 * Pure tick helper for Agenda (stage) timers + General timers.
 * - General timers run independently in parallel.
 * - Stage (agenda) timers run one at a time; when an agenda timer with `autoAdvance: true`
 *   reaches <= 0, it stops and automatically starts the next agenda timer in the list.
 */
export function tickTimerCollections(
  stageTimers: StageTimer[],
  generalTimers: StageTimer[],
  nowMs: number = Date.now(),
): { stageTimers: StageTimer[]; generalTimers: StageTimer[]; changed: boolean } {
  let changed = false;

  const nextGeneral = generalTimers.map((t) => {
    if (t.status !== 'running' || t.endTargetMs === null) return t;
    const rem = clamp(Math.round((t.endTargetMs - nowMs) / 1000), MIN_OVERTIME_SECONDS, MAX_TIMER_SECONDS);
    if (rem === t.remainingSec) return t;
    changed = true;
    return { ...t, remainingSec: rem };
  });

  const nextStage = stageTimers.map((t) => ({ ...t }));
  const runningIdx = nextStage.findIndex((t) => t.status === 'running');
  if (runningIdx >= 0) {
    const active = nextStage[runningIdx];
    const targetMs = active.endTargetMs ?? nowMs + active.remainingSec * 1000;
    const rem = clamp(Math.round((targetMs - nowMs) / 1000), MIN_OVERTIME_SECONDS, MAX_TIMER_SECONDS);
    if (rem <= 0 && active.autoAdvance && runningIdx < nextStage.length - 1) {
      nextStage[runningIdx] = {
        ...active,
        remainingSec: 0,
        status: 'stopped',
        endTargetMs: null,
      };
      const upcoming = nextStage[runningIdx + 1];
      nextStage[runningIdx + 1] = startTimer(
        { ...upcoming, remainingSec: upcoming.durationSec },
        nowMs,
      );
      changed = true;
    } else if (rem !== active.remainingSec || active.endTargetMs === null) {
      nextStage[runningIdx] = {
        ...active,
        remainingSec: rem,
        endTargetMs: targetMs,
      };
      changed = true;
    }
  }

  return {
    stageTimers: changed ? nextStage : stageTimers,
    generalTimers: changed ? nextGeneral : generalTimers,
    changed,
  };
}

export function startOnlyAgendaTimer(
  stageTimers: StageTimer[],
  targetId: string,
  nowMs: number = Date.now(),
): StageTimer[] {
  return stageTimers.map((t) => {
    if (t.id === targetId) {
      return startTimer(t.remainingSec <= 0 ? { ...t, remainingSec: t.durationSec } : t, nowMs);
    }
    if (t.status === 'running') {
      const paused = pauseTimer(t, nowMs);
      return { ...paused, status: 'stopped', endTargetMs: null };
    }
    if (t.status === 'paused') {
      return { ...t, status: 'stopped', endTargetMs: null };
    }
    return t;
  });
}

export function getActiveAgendaTimer(stageTimers: StageTimer[]): StageTimer | null {
  return (
    stageTimers.find((t) => t.status === 'running') ||
    stageTimers.find((t) => t.status === 'paused') ||
    stageTimers[0] ||
    null
  );
}

export function hasAnyRunningTimer(stageTimers: StageTimer[], generalTimers: StageTimer[]): boolean {
  return (
    stageTimers.some((t) => t.status === 'running') ||
    generalTimers.some((t) => t.status === 'running')
  );
}

export function createDefaultStageTimers(): StageTimer[] {
  return [
    {
      id: 'ag-welcome',
      name: 'Welcome',
      speaker: 'Host',
      notes: 'Greet guests and announcements',
      durationSec: 300,
      autoAdvance: true,
      remainingSec: 300,
      status: 'stopped',
      endTargetMs: null,
    },
    {
      id: 'ag-worship',
      name: 'Worship Set',
      speaker: 'Worship Team',
      notes: 'Opening praise & congregational songs',
      durationSec: 1200,
      autoAdvance: false,
      remainingSec: 1200,
      status: 'stopped',
      endTargetMs: null,
    },
    {
      id: 'ag-sermon',
      name: 'Sermon',
      speaker: 'Pastor',
      notes: 'Main message',
      durationSec: 2100,
      autoAdvance: false,
      remainingSec: 2100,
      status: 'stopped',
      endTargetMs: null,
    },
    {
      id: 'ag-closing',
      name: 'Closing',
      speaker: 'Host',
      notes: 'Benediction & dismissal',
      durationSec: 300,
      autoAdvance: false,
      remainingSec: 300,
      status: 'stopped',
      endTargetMs: null,
    },
  ];
}

export function createDefaultGeneralTimers(): StageTimer[] {
  return [
    {
      id: 'gen-preservice',
      name: 'Pre-Service',
      speaker: '',
      notes: 'Countdown before service starts',
      durationSec: 600,
      autoAdvance: false,
      remainingSec: 600,
      status: 'stopped',
      endTargetMs: null,
    },
    {
      id: 'gen-offering',
      name: 'Offering',
      speaker: '',
      notes: 'Collection & announcement window',
      durationSec: 180,
      autoAdvance: false,
      remainingSec: 180,
      status: 'stopped',
      endTargetMs: null,
    },
  ];
}

export function createDefaultStageConfig(): StageDisplayConfig {
  return {
    mode: 'normal',
    quickMessage: {
      text: '',
      color: 'white',
      bold: true,
      uppercase: false,
      fullScreen: false,
      visible: false,
    },
    showChordsOnStage: true,
    flashNonce: 0,
  };
}

export function validateStageTimer(raw: unknown, idx = 0): StageTimer | null {
  if (!isRecord(raw)) return null;
  const name = asString(raw.name, 80).trim();
  if (!name) return null;
  const durationRaw =
    typeof raw.durationSec === 'number' && Number.isFinite(raw.durationSec)
      ? Math.round(raw.durationSec)
      : 300;
  const durationSec = clamp(durationRaw, MIN_TIMER_SECONDS, MAX_TIMER_SECONDS);
  const remRaw =
    typeof raw.remainingSec === 'number' && Number.isFinite(raw.remainingSec)
      ? Math.round(raw.remainingSec)
      : durationSec;
  const remainingSec = clamp(remRaw, MIN_OVERTIME_SECONDS, MAX_TIMER_SECONDS);
  const status: TimerStatus =
    raw.status === 'running' || raw.status === 'paused' ? raw.status : 'stopped';
  const endTargetMs =
    status === 'running' && typeof raw.endTargetMs === 'number' && Number.isFinite(raw.endTargetMs)
      ? raw.endTargetMs
      : null;

  return {
    id: sanitizeId(raw.id, `timer-${idx + 1}`),
    name,
    speaker: asString(raw.speaker, 80).trim(),
    notes: asString(raw.notes, 300).trim(),
    durationSec,
    autoAdvance: Boolean(raw.autoAdvance),
    remainingSec,
    status: status === 'running' && endTargetMs === null ? 'paused' : status,
    endTargetMs: status === 'running' ? endTargetMs : null,
  };
}

export function validateStageQuickMessage(raw: unknown): StageQuickMessage {
  const defaults = createDefaultStageConfig().quickMessage;
  if (!isRecord(raw)) return defaults;
  const color: StageQuickMessageColor =
    raw.color === 'green' || raw.color === 'red' ? raw.color : 'white';
  return {
    text: asString(raw.text, 500),
    color,
    bold: typeof raw.bold === 'boolean' ? raw.bold : defaults.bold,
    uppercase: Boolean(raw.uppercase),
    fullScreen: Boolean(raw.fullScreen),
    visible: Boolean(raw.visible),
  };
}

export function validateStageDisplayConfig(raw: unknown): StageDisplayConfig {
  const defaults = createDefaultStageConfig();
  if (!isRecord(raw)) return defaults;
  const mode: StageDisplayMode =
    raw.mode === 'timer' || raw.mode === 'mirror' ? raw.mode : 'normal';
  const flashNonce =
    typeof raw.flashNonce === 'number' && Number.isFinite(raw.flashNonce) && raw.flashNonce >= 0
      ? Math.min(1_000_000_000, Math.round(raw.flashNonce))
      : 0;
  return {
    mode,
    quickMessage: validateStageQuickMessage(raw.quickMessage),
    showChordsOnStage: typeof raw.showChordsOnStage === 'boolean' ? raw.showChordsOnStage : true,
    flashNonce,
  };
}
