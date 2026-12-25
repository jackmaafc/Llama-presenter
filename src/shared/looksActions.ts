import {
  createDefaultCustomVariables,
  createDefaultMessages,
  createDefaultProps,
  toActiveMessage,
  toActiveProp,
  validateActiveMessageState,
  validateActivePropState,
  validateCustomVariables,
  validateMessageItem,
  validatePropItem,
  type ActiveMessageState,
  type ActivePropState,
  type PropItem,
  type StageMessageItem,
} from './messagesProps';
import {
  createDefaultGeneralTimers,
  createDefaultStageConfig,
  createDefaultStageTimers,
  startOnlyAgendaTimer,
  startTimer,
  validateStageDisplayConfig,
  validateStageTimer,
  type StageDisplayConfig,
  type StageDisplayMode,
  type StageTimer,
} from './stage';

export interface AudienceLook {
  id: string;
  name: string;
  showMedia: boolean;
  showLyrics: boolean;
  showMessages: boolean;
  showProps: boolean;
  showChords: boolean;
  templateId: string | null;
  builtIn?: boolean;
}

export type LookSlots = [string | null, string | null, string | null, string | null];

export type ActionStepType =
  | 'apply-look'
  | 'show-message'
  | 'clear-messages'
  | 'show-prop'
  | 'clear-props'
  | 'start-agenda-timer'
  | 'start-general-timer'
  | 'clear-stage-timer'
  | 'set-stage-mode'
  | 'clear-lyrics'
  | 'clear-media'
  | 'clear-all';

export interface ActionStep {
  id: string;
  type: ActionStepType;
  targetId?: string | null;
  stageMode?: StageDisplayMode;
}

export interface ActionItem {
  id: string;
  name: string;
  color: string;
  steps: ActionStep[];
}

export type TestPatternType =
  | 'blend-grid'
  | 'color-bars'
  | 'gradients'
  | 'solid-white'
  | 'solid-black'
  | 'solid-red'
  | 'solid-green'
  | 'solid-blue'
  | 'checkerboard'
  | 'focus'
  | 'radar';

export interface TestPatternMeta {
  id: TestPatternType;
  label: string;
  description: string;
}

export const TEST_PATTERNS: TestPatternMeta[] = [
  { id: 'blend-grid', label: 'Blend Grid', description: 'Geometry grid, safe-area frame, circles, and output ID badge.' },
  { id: 'color-bars', label: 'Color Bars', description: 'Broadcast color bars to check screen color and saturation.' },
  { id: 'gradients', label: 'Gradients', description: 'Smooth monochrome and RGB ramps to spot banding.' },
  { id: 'solid-white', label: 'Solid White', description: 'Full-screen white field for brightness and dead-pixel check.' },
  { id: 'solid-black', label: 'Solid Black', description: 'Full-screen black field for light bleed and black-level check.' },
  { id: 'solid-red', label: 'Solid Red', description: 'Red primary check for projector convergence and tint.' },
  { id: 'solid-green', label: 'Solid Green', description: 'Green primary check for projector convergence and tint.' },
  { id: 'solid-blue', label: 'Solid Blue', description: 'Blue primary check for projector convergence and tint.' },
  { id: 'checkerboard', label: 'Checkerboard', description: 'High-contrast checkerboard for lens sharpness and contrast.' },
  { id: 'focus', label: 'Focus Chart', description: 'Fine radial lines and concentric rings for projector focus.' },
  { id: 'radar', label: 'Radar Sweep', description: 'Polar grid with rotating sweep to verify frame rate and sync.' },
];

export const VALID_TEST_PATTERN_SET = new Set<TestPatternType>(TEST_PATTERNS.map((p) => p.id));

export const ACTION_STEP_LABELS: Record<ActionStepType, string> = {
  'apply-look': 'Apply Audience Look',
  'show-message': 'Show Message',
  'clear-messages': 'Clear Messages',
  'show-prop': 'Show Prop',
  'clear-props': 'Clear Props',
  'start-agenda-timer': 'Start Agenda Timer',
  'start-general-timer': 'Start General Timer',
  'clear-stage-timer': 'Clear/Pause Stage Timer',
  'set-stage-mode': 'Set Stage Mode',
  'clear-lyrics': 'Clear Lyrics',
  'clear-media': 'Clear Background Media',
  'clear-all': 'Clear Everything',
};

export interface StageStudioState {
  schemaVersion: number;
  stageTimers: StageTimer[];
  generalTimers: StageTimer[];
  stageConfig: StageDisplayConfig;
  messages: StageMessageItem[];
  customVariables: Record<string, string>;
  props: PropItem[];
  looks: AudienceLook[];
  lookSlots: LookSlots;
  activeLookId: string;
  actions: ActionItem[];
}

export interface LiveStudioSnapshot {
  activeLook: AudienceLook | null;
  activeMessages: ActiveMessageState[];
  activeProps: ActivePropState[];
  stageConfig: StageDisplayConfig;
  stageTimers: StageTimer[];
  generalTimers: StageTimer[];
  customVariables: Record<string, string>;
  activeTestPatterns: Record<string, TestPatternType>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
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

function sanitizeHexColor(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed) || /^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    return trimmed;
  }
  return fallback;
}

const VALID_STEP_TYPES = new Set<ActionStepType>(Object.keys(ACTION_STEP_LABELS) as ActionStepType[]);

export function createDefaultLooks(): AudienceLook[] {
  return [
    {
      id: 'look-default',
      name: 'Default',
      showMedia: true,
      showLyrics: true,
      showMessages: true,
      showProps: true,
      showChords: false,
      templateId: null,
      builtIn: true,
    },
    {
      id: 'look-words-only',
      name: 'Words only',
      showMedia: false,
      showLyrics: true,
      showMessages: false,
      showProps: false,
      showChords: false,
      templateId: null,
      builtIn: true,
    },
    {
      id: 'look-media-only',
      name: 'Media only',
      showMedia: true,
      showLyrics: false,
      showMessages: false,
      showProps: false,
      showChords: false,
      templateId: null,
      builtIn: true,
    },
    {
      id: 'look-stage-focus',
      name: 'Stage Focus',
      showMedia: false,
      showLyrics: true,
      showMessages: false,
      showProps: false,
      showChords: true,
      templateId: null,
      builtIn: true,
    },
  ];
}

export function createDefaultLookSlots(): LookSlots {
  return ['look-default', 'look-words-only', 'look-media-only', 'look-stage-focus'];
}

export function createDefaultActions(): ActionItem[] {
  return [
    {
      id: 'act-clear-everything',
      name: 'Clear Everything',
      color: '#E05252',
      steps: [{ id: 'st-clear-all', type: 'clear-all' }],
    },
    {
      id: 'act-preservice-welcome',
      name: 'Pre-Service Welcome',
      color: '#F5A524',
      steps: [
        { id: 'st-look', type: 'apply-look', targetId: 'look-default' },
        { id: 'st-prop', type: 'show-prop', targetId: 'prop-welcome-banner' },
        { id: 'st-msg', type: 'show-message', targetId: 'msg-welcome' },
        { id: 'st-timer', type: 'start-general-timer', targetId: 'gen-preservice' },
      ],
    },
  ];
}

export function createDefaultStageStudioState(): StageStudioState {
  return {
    schemaVersion: 1,
    stageTimers: createDefaultStageTimers(),
    generalTimers: createDefaultGeneralTimers(),
    stageConfig: createDefaultStageConfig(),
    messages: createDefaultMessages(),
    customVariables: createDefaultCustomVariables(),
    props: createDefaultProps(),
    looks: createDefaultLooks(),
    lookSlots: createDefaultLookSlots(),
    activeLookId: 'look-default',
    actions: createDefaultActions(),
  };
}

export function getActiveLook(state: Pick<StageStudioState, 'looks' | 'activeLookId'>): AudienceLook {
  return (
    state.looks.find((l) => l.id === state.activeLookId) ||
    state.looks[0] ||
    createDefaultLooks()[0]
  );
}

export function isLookActive(look: AudienceLook | null | undefined, layer: 'media' | 'lyrics' | 'messages' | 'props' | 'chords'): boolean {
  if (!look) return layer !== 'chords';
  switch (layer) {
    case 'media':
      return look.showMedia;
    case 'lyrics':
      return look.showLyrics;
    case 'messages':
      return look.showMessages;
    case 'props':
      return look.showProps;
    case 'chords':
      return look.showChords;
  }
}

export function recallLookSlot(
  state: StageStudioState,
  slotIndex: 0 | 1 | 2 | 3,
): { nextState: StageStudioState; recalledLook: AudienceLook | null } {
  const targetId = state.lookSlots[slotIndex];
  if (!targetId) return { nextState: state, recalledLook: null };
  const found = state.looks.find((l) => l.id === targetId);
  if (!found) return { nextState: state, recalledLook: null };
  return {
    nextState: { ...state, activeLookId: found.id },
    recalledLook: found,
  };
}

export interface ActionExecutionInput {
  action: ActionItem;
  studioState: StageStudioState;
  activeMessages: ActiveMessageState[];
  activeProps: ActivePropState[];
  nowMs?: number;
}

export interface ActionExecutionOutput {
  nextStudio: StageStudioState;
  nextActiveMessages: ActiveMessageState[];
  nextActiveProps: ActivePropState[];
  clearLyrics: boolean;
  clearMedia: boolean;
  blankOutputs: boolean;
}

/**
 * Pure multi-step Action execution engine.
 * Safe, deterministic, and directly testable without Electron/DOM.
 */
export function executeActionSteps(input: ActionExecutionInput): ActionExecutionOutput {
  const nowMs = input.nowMs ?? Date.now();
  let nextStudio: StageStudioState = {
    ...input.studioState,
    stageConfig: { ...input.studioState.stageConfig, quickMessage: { ...input.studioState.stageConfig.quickMessage } },
    stageTimers: input.studioState.stageTimers.map((t) => ({ ...t })),
    generalTimers: input.studioState.generalTimers.map((t) => ({ ...t })),
  };
  let nextActiveMessages = [...input.activeMessages];
  let nextActiveProps = [...input.activeProps];
  let clearLyrics = false;
  let clearMedia = false;
  let blankOutputs = false;

  for (const step of input.action.steps) {
    switch (step.type) {
      case 'apply-look': {
        if (step.targetId && nextStudio.looks.some((l) => l.id === step.targetId)) {
          nextStudio.activeLookId = step.targetId;
        }
        break;
      }
      case 'show-message': {
        const msg = nextStudio.messages.find((m) => m.id === step.targetId);
        if (msg) {
          nextActiveMessages = [
            ...nextActiveMessages.filter((m) => m.id !== msg.id),
            toActiveMessage(msg, nowMs),
          ];
        }
        break;
      }
      case 'clear-messages': {
        nextActiveMessages = [];
        break;
      }
      case 'show-prop': {
        const prop = nextStudio.props.find((p) => p.id === step.targetId);
        if (prop) {
          nextActiveProps = [
            ...nextActiveProps.filter((p) => p.id !== prop.id),
            toActiveProp(prop, nowMs),
          ];
        }
        break;
      }
      case 'clear-props': {
        nextActiveProps = [];
        break;
      }
      case 'start-agenda-timer': {
        const targetId = step.targetId || nextStudio.stageTimers[0]?.id;
        if (targetId) {
          nextStudio.stageTimers = startOnlyAgendaTimer(nextStudio.stageTimers, targetId, nowMs);
        }
        break;
      }
      case 'start-general-timer': {
        const targetId = step.targetId || nextStudio.generalTimers[0]?.id;
        if (targetId) {
          nextStudio.generalTimers = nextStudio.generalTimers.map((t) =>
            t.id === targetId
              ? startTimer(t.remainingSec <= 0 ? { ...t, remainingSec: t.durationSec } : t, nowMs)
              : t,
          );
        }
        break;
      }
      case 'clear-stage-timer': {
        nextStudio.stageTimers = nextStudio.stageTimers.map((t) =>
          t.status === 'running' ? { ...t, status: 'paused', endTargetMs: null } : t,
        );
        if (nextStudio.stageConfig.mode === 'timer') {
          nextStudio.stageConfig.mode = 'normal';
        }
        break;
      }
      case 'set-stage-mode': {
        const mode = step.stageMode;
        if (mode === 'normal' || mode === 'timer' || mode === 'mirror') {
          nextStudio.stageConfig.mode = mode;
        }
        break;
      }
      case 'clear-lyrics': {
        clearLyrics = true;
        break;
      }
      case 'clear-media': {
        clearMedia = true;
        break;
      }
      case 'clear-all': {
        clearLyrics = true;
        clearMedia = true;
        nextActiveMessages = [];
        nextActiveProps = [];
        nextStudio.stageTimers = nextStudio.stageTimers.map((t) =>
          t.status === 'running' ? { ...t, status: 'paused', endTargetMs: null } : t,
        );
        if (nextStudio.stageConfig.mode === 'timer') {
          nextStudio.stageConfig.mode = 'normal';
        }
        nextStudio.stageConfig.quickMessage.visible = false;
        blankOutputs = false;
        break;
      }
    }
  }

  return {
    nextStudio,
    nextActiveMessages,
    nextActiveProps,
    clearLyrics,
    clearMedia,
    blankOutputs,
  };
}

export function validateAudienceLook(raw: unknown, idx = 0): AudienceLook | null {
  if (!isRecord(raw)) return null;
  const name = asString(raw.name, 60).trim();
  if (!name) return null;
  const rawTemplateId =
    typeof raw.templateId === 'string' && raw.templateId.trim()
      ? raw.templateId.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 60)
      : null;
  return {
    id: sanitizeId(raw.id, `look-${idx + 1}`),
    name,
    showMedia: typeof raw.showMedia === 'boolean' ? raw.showMedia : true,
    showLyrics: typeof raw.showLyrics === 'boolean' ? raw.showLyrics : true,
    showMessages: typeof raw.showMessages === 'boolean' ? raw.showMessages : true,
    showProps: typeof raw.showProps === 'boolean' ? raw.showProps : true,
    showChords: Boolean(raw.showChords),
    templateId: rawTemplateId,
    builtIn: Boolean(raw.builtIn),
  };
}

export function validateActionStep(raw: unknown, idx = 0): ActionStep | null {
  if (!isRecord(raw)) return null;
  const type = raw.type as ActionStepType;
  if (!VALID_STEP_TYPES.has(type)) return null;
  const targetId =
    typeof raw.targetId === 'string' && raw.targetId.trim()
      ? sanitizeId(raw.targetId, '') || null
      : null;
  const stageMode =
    raw.stageMode === 'normal' || raw.stageMode === 'timer' || raw.stageMode === 'mirror'
      ? raw.stageMode
      : undefined;
  return {
    id: sanitizeId(raw.id, `step-${idx + 1}`),
    type,
    ...(targetId ? { targetId } : {}),
    ...(stageMode ? { stageMode } : {}),
  };
}

export function validateActionItem(raw: unknown, idx = 0): ActionItem | null {
  if (!isRecord(raw)) return null;
  const name = asString(raw.name, 60).trim();
  if (!name) return null;
  const rawSteps = Array.isArray(raw.steps) ? raw.steps : [];
  const steps = rawSteps
    .map((s, i) => validateActionStep(s, i))
    .filter((s): s is ActionStep => s !== null)
    .slice(0, 30);
  return {
    id: sanitizeId(raw.id, `act-${idx + 1}`),
    name,
    color: sanitizeHexColor(raw.color, '#F5A524'),
    steps,
  };
}

export function validateActiveTestPatterns(raw: unknown): Record<string, TestPatternType> {
  if (!isRecord(raw)) return {};
  const out: Record<string, TestPatternType> = {};
  let count = 0;
  for (const [key, val] of Object.entries(raw)) {
    if (count >= 20) break;
    const cleanKey = sanitizeId(key, '');
    if (!cleanKey) continue;
    if (typeof val === 'string' && VALID_TEST_PATTERN_SET.has(val as TestPatternType)) {
      out[cleanKey] = val as TestPatternType;
      count += 1;
    }
  }
  return out;
}

export function validateStageStudioState(raw: unknown): StageStudioState {
  const defaults = createDefaultStageStudioState();
  if (!isRecord(raw)) return defaults;

  const stageTimers = Array.isArray(raw.stageTimers)
    ? raw.stageTimers
        .map((t, i) => validateStageTimer(t, i))
        .filter((t): t is StageTimer => t !== null)
        .slice(0, 50)
    : defaults.stageTimers;

  const generalTimers = Array.isArray(raw.generalTimers)
    ? raw.generalTimers
        .map((t, i) => validateStageTimer(t, i))
        .filter((t): t is StageTimer => t !== null)
        .slice(0, 50)
    : defaults.generalTimers;

  const stageConfig = validateStageDisplayConfig(raw.stageConfig);

  const messages = Array.isArray(raw.messages)
    ? raw.messages
        .map((m, i) => validateMessageItem(m, i))
        .filter((m): m is StageMessageItem => m !== null)
        .slice(0, 100)
    : defaults.messages;

  const customVariables =
    raw.customVariables !== undefined
      ? validateCustomVariables(raw.customVariables)
      : defaults.customVariables;

  const props = Array.isArray(raw.props)
    ? raw.props
        .map((p, i) => validatePropItem(p, i))
        .filter((p): p is PropItem => p !== null)
        .slice(0, 100)
    : defaults.props;

  const parsedLooks = Array.isArray(raw.looks)
    ? raw.looks
        .map((l, i) => validateAudienceLook(l, i))
        .filter((l): l is AudienceLook => l !== null)
        .slice(0, 40)
    : defaults.looks;
  const looks = parsedLooks.length > 0 ? parsedLooks : defaults.looks;
  const lookIds = new Set(looks.map((l) => l.id));

  const rawSlots = Array.isArray(raw.lookSlots) ? raw.lookSlots : defaults.lookSlots;
  const lookSlots: LookSlots = [0, 1, 2, 3].map((idx) => {
    const val = rawSlots[idx];
    if (typeof val === 'string' && lookIds.has(val)) return val;
    return null;
  }) as LookSlots;

  const activeLookId =
    typeof raw.activeLookId === 'string' && lookIds.has(raw.activeLookId)
      ? raw.activeLookId
      : looks[0].id;

  const actions = Array.isArray(raw.actions)
    ? raw.actions
        .map((a, i) => validateActionItem(a, i))
        .filter((a): a is ActionItem => a !== null)
        .slice(0, 60)
    : defaults.actions;

  return {
    schemaVersion: 1,
    stageTimers,
    generalTimers,
    stageConfig,
    messages,
    customVariables,
    props,
    looks,
    lookSlots,
    activeLookId,
    actions,
  };
}

export function validateLiveStudioSnapshot(raw: unknown): LiveStudioSnapshot | undefined {
  if (!isRecord(raw)) return undefined;
  const activeLook = raw.activeLook ? validateAudienceLook(raw.activeLook, 0) : null;
  const activeMessages = Array.isArray(raw.activeMessages)
    ? raw.activeMessages
        .map((m, i) => validateActiveMessageState(m, i))
        .filter((m): m is ActiveMessageState => m !== null)
        .slice(0, 20)
    : [];
  const activeProps = Array.isArray(raw.activeProps)
    ? raw.activeProps
        .map((p, i) => validateActivePropState(p, i))
        .filter((p): p is ActivePropState => p !== null)
        .slice(0, 20)
    : [];
  const stageConfig = validateStageDisplayConfig(raw.stageConfig);
  const stageTimers = Array.isArray(raw.stageTimers)
    ? raw.stageTimers
        .map((t, i) => validateStageTimer(t, i))
        .filter((t): t is StageTimer => t !== null)
        .slice(0, 50)
    : [];
  const generalTimers = Array.isArray(raw.generalTimers)
    ? raw.generalTimers
        .map((t, i) => validateStageTimer(t, i))
        .filter((t): t is StageTimer => t !== null)
        .slice(0, 50)
    : [];
  const customVariables =
    raw.customVariables !== undefined ? validateCustomVariables(raw.customVariables) : {};
  const activeTestPatterns = validateActiveTestPatterns(raw.activeTestPatterns);

  return {
    activeLook,
    activeMessages,
    activeProps,
    stageConfig,
    stageTimers,
    generalTimers,
    customVariables,
    activeTestPatterns,
  };
}
