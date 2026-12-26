export type ShortcutActionId =
  | 'nextSlide'
  | 'prevSlide'
  | 'clearLyrics'
  | 'clearEverything'
  | 'blankAudience'
  | 'blankStream'
  | 'blankStage'
  | 'focusSearch'
  | 'lookA'
  | 'lookB'
  | 'lookC'
  | 'lookD'
  | 'workspaceShow'
  | 'workspaceScripture'
  | 'workspacePresentations'
  | 'workspaceMessages'
  | 'workspaceStage'
  | 'workspaceBroadcast';

export interface ShortcutBinding {
  id: ShortcutActionId;
  label: string;
  category: 'Live Control' | 'Outputs' | 'Looks' | 'Navigation';
  /** Normalized accelerator string, e.g. "ArrowRight", "Ctrl+K", "F1", "Escape", "Ctrl+Shift+C" */
  accelerator: string;
}

export const DEFAULT_SHORTCUTS: ShortcutBinding[] = [
  { id: 'nextSlide', label: 'Next Slide', category: 'Live Control', accelerator: 'ArrowRight' },
  { id: 'prevSlide', label: 'Previous Slide', category: 'Live Control', accelerator: 'ArrowLeft' },
  { id: 'clearLyrics', label: 'Clear Lyrics / Verse', category: 'Live Control', accelerator: 'Escape' },
  { id: 'clearEverything', label: 'Clear Everything', category: 'Live Control', accelerator: 'Ctrl+Shift+X' },
  { id: 'blankAudience', label: 'Toggle Blank Audience', category: 'Outputs', accelerator: 'F1' },
  { id: 'blankStream', label: 'Toggle Blank Stream', category: 'Outputs', accelerator: 'F2' },
  { id: 'blankStage', label: 'Toggle Blank Stage', category: 'Outputs', accelerator: 'F3' },
  { id: 'focusSearch', label: 'Focus Song Search', category: 'Navigation', accelerator: 'Ctrl+K' },
  { id: 'lookA', label: 'Recall Look A', category: 'Looks', accelerator: 'Alt+1' },
  { id: 'lookB', label: 'Recall Look B', category: 'Looks', accelerator: 'Alt+2' },
  { id: 'lookC', label: 'Recall Look C', category: 'Looks', accelerator: 'Alt+3' },
  { id: 'lookD', label: 'Recall Look D', category: 'Looks', accelerator: 'Alt+4' },
  { id: 'workspaceShow', label: 'Open Show Workspace', category: 'Navigation', accelerator: 'Ctrl+1' },
  { id: 'workspaceScripture', label: 'Open Scripture Workspace', category: 'Navigation', accelerator: 'Ctrl+2' },
  { id: 'workspacePresentations', label: 'Open Presentations Workspace', category: 'Navigation', accelerator: 'Ctrl+3' },
  { id: 'workspaceMessages', label: 'Open Messages Workspace', category: 'Navigation', accelerator: 'Ctrl+4' },
  { id: 'workspaceStage', label: 'Open Stage Workspace', category: 'Navigation', accelerator: 'Ctrl+5' },
  { id: 'workspaceBroadcast', label: 'Open Broadcast Workspace', category: 'Navigation', accelerator: 'Ctrl+6' },
];

export type KeyboardShortcutMap = Record<ShortcutActionId, string>;

export function createDefaultShortcutMap(): KeyboardShortcutMap {
  const out = {} as KeyboardShortcutMap;
  for (const b of DEFAULT_SHORTCUTS) {
    out[b.id] = b.accelerator;
  }
  return out;
}

const VALID_IDS = new Set<string>(DEFAULT_SHORTCUTS.map((s) => s.id));

export function normalizeAccelerator(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const parts = trimmed.split('+').map((p) => p.trim()).filter(Boolean);
  const mods: string[] = [];
  let key = '';
  for (const p of parts) {
    const low = p.toLowerCase();
    if (low === 'ctrl' || low === 'control' || low === 'cmd' || low === 'meta' || low === 'cmdorctrl') {
      if (!mods.includes('Ctrl')) mods.push('Ctrl');
    } else if (low === 'alt' || low === 'option') {
      if (!mods.includes('Alt')) mods.push('Alt');
    } else if (low === 'shift') {
      if (!mods.includes('Shift')) mods.push('Shift');
    } else {
      key = p.length === 1 ? p.toUpperCase() : p;
    }
  }
  if (!key) return '';
  return [...mods, key].join('+');
}

export interface KeyEventLike {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

export function eventToAccelerator(e: KeyEventLike): string {
  const k = e.key;
  if (k === 'Control' || k === 'Meta' || k === 'Alt' || k === 'Shift') {
    return '';
  }
  const mods: string[] = [];
  if (e.ctrlKey || e.metaKey) mods.push('Ctrl');
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey) mods.push('Shift');
  let keyName = k;
  if (k === ' ') keyName = 'Space';
  else if (k.length === 1) keyName = k.toUpperCase();
  return [...mods, keyName].join('+');
}

export function matchesShortcut(e: KeyEventLike, accelerator: string): boolean {
  const expected = normalizeAccelerator(accelerator);
  if (!expected) return false;
  const actual = eventToAccelerator(e);
  return actual.toLowerCase() === expected.toLowerCase();
}

export function validateKeyboardShortcuts(raw: unknown): KeyboardShortcutMap {
  const defaults = createDefaultShortcutMap();
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return defaults;
  }
  const rec = raw as Record<string, unknown>;
  for (const [key, val] of Object.entries(rec)) {
    if (!VALID_IDS.has(key)) continue;
    if (typeof val === 'string') {
      defaults[key as ShortcutActionId] = normalizeAccelerator(val.slice(0, 48));
    }
  }
  return defaults;
}

export function findShortcutConflicts(
  map: KeyboardShortcutMap,
): Array<{ accelerator: string; actionIds: ShortcutActionId[] }> {
  const byAccel = new Map<string, ShortcutActionId[]>();
  for (const def of DEFAULT_SHORTCUTS) {
    const accel = normalizeAccelerator(map[def.id] || '');
    if (!accel) continue;
    const key = accel.toLowerCase();
    const list = byAccel.get(key) ?? [];
    list.push(def.id);
    byAccel.set(key, list);
  }
  const conflicts: Array<{ accelerator: string; actionIds: ShortcutActionId[] }> = [];
  for (const [accel, actionIds] of byAccel.entries()) {
    if (actionIds.length > 1) {
      conflicts.push({ accelerator: accel, actionIds });
    }
  }
  return conflicts;
}
