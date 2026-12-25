import fs from 'fs';
import JSZip from 'jszip';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { LibraryService } from '../electron/services/libraryService';
import { hashPin } from '../electron/services/pinAuth';
import {
  ACTION_STEP_LABELS,
  TEST_PATTERNS,
  VALID_TEST_PATTERN_SET,
  createDefaultLooks,
  createDefaultStageStudioState,
  executeActionSteps,
  getActiveLook,
  isLookActive,
  recallLookSlot,
  validateLiveStudioSnapshot,
  validateStageStudioState,
  type ActionItem,
  type ActionStepType,
} from '../src/shared/looksActions';
import { BUILT_IN_TEMPLATES, duplicateTemplate } from '../src/shared/templates';

const tempDirs: string[] = [];
function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'churchdesk-studio-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('Audience Looks, Actions, Test Patterns & Stage Studio Persistence (Phase 5)', () => {
  describe('Looks A–D and slot recall', () => {
    it('defines built-in Looks A–D with exact layer visibility defaults', () => {
      const looks = createDefaultLooks();
      expect(looks).toHaveLength(4);
      expect(looks.map((l) => l.name)).toEqual(['Default', 'Words only', 'Media only', 'Stage Focus']);

      const [def, words, media, stageFocus] = looks;
      expect(def).toMatchObject({
        id: 'look-default',
        showMedia: true,
        showLyrics: true,
        showMessages: true,
        showProps: true,
        showChords: false,
        builtIn: true,
      });
      expect(words).toMatchObject({
        id: 'look-words-only',
        showMedia: false,
        showLyrics: true,
        showMessages: false,
        showProps: false,
        showChords: false,
        builtIn: true,
      });
      expect(media).toMatchObject({
        id: 'look-media-only',
        showMedia: true,
        showLyrics: false,
        showMessages: false,
        showProps: false,
        showChords: false,
        builtIn: true,
      });
      expect(stageFocus).toMatchObject({
        id: 'look-stage-focus',
        showMedia: false,
        showLyrics: true,
        showMessages: false,
        showProps: false,
        showChords: true,
        builtIn: true,
      });

      expect(isLookActive(stageFocus, 'chords')).toBe(true);
      expect(isLookActive(media, 'lyrics')).toBe(false);
      expect(isLookActive(null, 'media')).toBe(true);
      expect(isLookActive(null, 'chords')).toBe(false);
    });

    it('recalls Look slots 0–3 and handles unassigned or missing look IDs gracefully', () => {
      const base = createDefaultStageStudioState();
      expect(getActiveLook(base).id).toBe('look-default');

      const slotB = recallLookSlot(base, 1);
      expect(slotB.recalledLook?.id).toBe('look-words-only');
      expect(slotB.nextState.activeLookId).toBe('look-words-only');

      const slotD = recallLookSlot(slotB.nextState, 3);
      expect(slotD.recalledLook?.id).toBe('look-stage-focus');
      expect(slotD.nextState.activeLookId).toBe('look-stage-focus');

      const unassignedState = {
        ...base,
        lookSlots: ['look-default', null, 'missing-id', 'look-stage-focus'] as typeof base.lookSlots,
      };
      const emptySlot = recallLookSlot(unassignedState, 1);
      expect(emptySlot.recalledLook).toBeNull();
      expect(emptySlot.nextState).toBe(unassignedState);

      const missingTarget = recallLookSlot(unassignedState, 2);
      expect(missingTarget.recalledLook).toBeNull();
      expect(missingTarget.nextState).toBe(unassignedState);
    });
  });

  describe('executeActionSteps (all 12 step types)', () => {
    it('executes each of the 12 ActionStepType actions deterministically', () => {
      const allStepTypes = Object.keys(ACTION_STEP_LABELS) as ActionStepType[];
      expect(allStepTypes).toHaveLength(12);

      const baseStudio = createDefaultStageStudioState();
      const nowMs = 1_700_000_000_000;

      // 1-9: apply-look, show-message, show-prop, start-agenda-timer, start-general-timer,
      //      set-stage-mode, clear-lyrics, clear-media, clear-stage-timer
      const setupAction: ActionItem = {
        id: 'act-setup',
        name: 'Setup Flow',
        color: '#F5A524',
        steps: [
          { id: 's1', type: 'apply-look', targetId: 'look-words-only' },
          { id: 's2', type: 'show-message', targetId: 'msg-welcome' },
          { id: 's3', type: 'show-prop', targetId: 'prop-welcome-banner' },
          { id: 's4', type: 'start-agenda-timer', targetId: 'ag-worship' },
          { id: 's5', type: 'start-general-timer', targetId: 'gen-preservice' },
          { id: 's6', type: 'set-stage-mode', stageMode: 'timer' },
          { id: 's7', type: 'clear-lyrics' },
          { id: 's8', type: 'clear-media' },
        ],
      };

      const res1 = executeActionSteps({
        action: setupAction,
        studioState: baseStudio,
        activeMessages: [],
        activeProps: [],
        nowMs,
      });

      expect(res1.nextStudio.activeLookId).toBe('look-words-only');
      expect(res1.nextActiveMessages.map((m) => m.id)).toEqual(['msg-welcome']);
      expect(res1.nextActiveProps.map((p) => p.id)).toEqual(['prop-welcome-banner']);
      expect(res1.nextStudio.stageTimers.find((t) => t.id === 'ag-worship')?.status).toBe('running');
      expect(res1.nextStudio.generalTimers.find((t) => t.id === 'gen-preservice')?.status).toBe('running');
      expect(res1.nextStudio.stageConfig.mode).toBe('timer');
      expect(res1.clearLyrics).toBe(true);
      expect(res1.clearMedia).toBe(true);

      // clear-messages, clear-props, clear-stage-timer
      const clearSpecificAction: ActionItem = {
        id: 'act-clear-specific',
        name: 'Clear Specific',
        color: '#4B89DC',
        steps: [
          { id: 'c1', type: 'clear-messages' },
          { id: 'c2', type: 'clear-props' },
          { id: 'c3', type: 'clear-stage-timer' },
        ],
      };
      const res2 = executeActionSteps({
        action: clearSpecificAction,
        studioState: res1.nextStudio,
        activeMessages: res1.nextActiveMessages,
        activeProps: res1.nextActiveProps,
        nowMs: nowMs + 5_000,
      });
      expect(res2.nextActiveMessages).toEqual([]);
      expect(res2.nextActiveProps).toEqual([]);
      expect(res2.nextStudio.stageTimers.every((t) => t.status !== 'running')).toBe(true);
      expect(res2.nextStudio.stageConfig.mode).toBe('normal');

      // clear-all
      const runningAgain = executeActionSteps({
        action: {
          id: 'act-prep',
          name: 'Prep',
          color: '#F5A524',
          steps: [
            { id: 'p1', type: 'show-message', targetId: 'msg-welcome' },
            { id: 'p2', type: 'show-prop', targetId: 'prop-clock-bug' },
            { id: 'p3', type: 'start-agenda-timer', targetId: 'ag-welcome' },
            { id: 'p4', type: 'set-stage-mode', stageMode: 'timer' },
          ],
        },
        studioState: {
          ...baseStudio,
          stageConfig: {
            ...baseStudio.stageConfig,
            quickMessage: { ...baseStudio.stageConfig.quickMessage, text: 'Alert', visible: true },
          },
        },
        activeMessages: [],
        activeProps: [],
        nowMs,
      });

      const resClearAll = executeActionSteps({
        action: { id: 'act-all', name: 'All', color: '#E05252', steps: [{ id: 'a1', type: 'clear-all' }] },
        studioState: runningAgain.nextStudio,
        activeMessages: runningAgain.nextActiveMessages,
        activeProps: runningAgain.nextActiveProps,
        nowMs: nowMs + 1_000,
      });
      expect(resClearAll.clearLyrics).toBe(true);
      expect(resClearAll.clearMedia).toBe(true);
      expect(resClearAll.nextActiveMessages).toEqual([]);
      expect(resClearAll.nextActiveProps).toEqual([]);
      expect(resClearAll.nextStudio.stageTimers.every((t) => t.status !== 'running')).toBe(true);
      expect(resClearAll.nextStudio.stageConfig.mode).toBe('normal');
      expect(resClearAll.nextStudio.stageConfig.quickMessage.visible).toBe(false);
    });
  });

  describe('Test Patterns & studio validators', () => {
    it('defines all 11 Test Patterns and validates activeTestPatterns strictly', () => {
      expect(TEST_PATTERNS).toHaveLength(11);
      expect(VALID_TEST_PATTERN_SET.size).toBe(11);
      expect(TEST_PATTERNS.map((p) => p.id)).toEqual([
        'blend-grid',
        'color-bars',
        'gradients',
        'solid-white',
        'solid-black',
        'solid-red',
        'solid-green',
        'solid-blue',
        'checkerboard',
        'focus',
        'radar',
      ]);

      const snapshot = validateLiveStudioSnapshot({
        activeLook: { id: 'look-words-only', name: 'Words only', showMedia: false },
        activeMessages: [{ id: 'm1', text: 'Hello', shownAtMs: 1000, expiresAtMs: null }],
        activeProps: [{ id: 'p1', text: 'Bug', shownAtMs: 1000, expiresAtMs: null }],
        stageConfig: { mode: 'mirror', flashNonce: 3 },
        stageTimers: [{ id: 'ag-1', name: 'Test', durationSec: 60 }],
        generalTimers: [],
        customVariables: { Church: 'Grace' },
        activeTestPatterns: {
          'main-aud': 'radar',
          'bad-out': 'non-existent-pattern',
          '../evil': 'color-bars',
        },
      });
      expect(snapshot).toBeDefined();
      expect(snapshot!.stageConfig.mode).toBe('mirror');
      expect(snapshot!.stageConfig.flashNonce).toBe(3);
      expect(snapshot!.activeTestPatterns).toEqual({
        'main-aud': 'radar',
        evil: 'color-bars',
      });
      expect(validateLiveStudioSnapshot('not-an-object')).toBeUndefined();
    });

    it('sanitizes corrupt StageStudioState payloads cleanly', () => {
      const sanitized = validateStageStudioState({
        schemaVersion: 99,
        stageTimers: [{ name: '' }, { id: 't1', name: 'Valid', durationSec: 999999 }],
        generalTimers: 'broken',
        looks: [{ id: 'custom-1', name: 'Custom Look', showMedia: false }],
        lookSlots: ['custom-1', 'non-existent', 123, 'custom-1'],
        activeLookId: 'non-existent',
        actions: [{ name: 'Run', color: 'badcolor', steps: [{ type: 'bogus' }, { type: 'clear-all' }] }],
      });

      expect(sanitized.schemaVersion).toBe(1);
      expect(sanitized.stageTimers).toHaveLength(1);
      expect(sanitized.stageTimers[0].durationSec).toBe(86400);
      expect(sanitized.generalTimers.length).toBeGreaterThan(0);
      expect(sanitized.lookSlots).toEqual(['custom-1', null, null, 'custom-1']);
      expect(sanitized.activeLookId).toBe('custom-1');
      expect(sanitized.actions[0].color).toBe('#F5A524');
      expect(sanitized.actions[0].steps.map((s) => s.type)).toEqual(['clear-all']);
    });
  });

  describe('LibraryService Phase 5 seeding, persistence & backup/ZIP round-trip', () => {
    it('seeds stage-studio.json on first initialize() and never overwrites user edits on re-init', async () => {
      const libDir = makeTempDir();
      const svc = new LibraryService({ libraryPath: libDir });
      const snap = await svc.initialize();

      const studioPath = svc.getStageStudioPath();
      expect(fs.existsSync(studioPath)).toBe(true);
      expect(snap.stageStudio).toBeDefined();
      expect(snap.stageStudio!.looks.map((l) => l.name)).toEqual([
        'Default',
        'Words only',
        'Media only',
        'Stage Focus',
      ]);
      expect(snap.stageStudio!.stageTimers.length).toBeGreaterThanOrEqual(4);
      expect(snap.stageStudio!.generalTimers.length).toBeGreaterThanOrEqual(2);
      expect(snap.stageStudio!.messages.length).toBeGreaterThanOrEqual(2);
      expect(snap.stageStudio!.props.length).toBeGreaterThanOrEqual(2);
      expect(snap.stageStudio!.actions.length).toBeGreaterThanOrEqual(2);

      // User clears timers/messages and saves atomically
      const customized = await svc.saveStageStudio({
        ...snap.stageStudio!,
        stageTimers: [],
        messages: [],
        activeLookId: 'look-words-only',
      });
      expect(customized.stageTimers).toEqual([]);
      expect(customized.messages).toEqual([]);
      expect(customized.activeLookId).toBe('look-words-only');

      // Re-initializing must NOT overwrite user edits
      const svc2 = new LibraryService({ libraryPath: libDir });
      const snap2 = await svc2.initialize({ createStartupBackup: false });
      expect(snap2.stageStudio!.stageTimers).toEqual([]);
      expect(snap2.stageStudio!.messages).toEqual([]);
      expect(snap2.stageStudio!.activeLookId).toBe('look-words-only');
    });

    it('sanitizes corrupt fields on saveStageStudio() and leaves no stray .tmp files', async () => {
      const libDir = makeTempDir();
      const svc = new LibraryService({ libraryPath: libDir });
      await svc.initialize({ createStartupBackup: false });

      const saved = await svc.saveStageStudio({
        schemaVersion: 1,
        stageTimers: [{ id: 't1', name: 'Sermon', durationSec: 1 }], // clamped to MIN_TIMER_SECONDS=5
        generalTimers: [],
        stageConfig: { mode: 'invalid', flashNonce: -9 },
        messages: [{ id: 'm1', name: 'Alert', text: 'Hi', bgColor: 'javascript:evil()' }],
        customVariables: { ChurchName: 'Hope Chapel' },
        props: [],
        looks: createDefaultLooks(),
        lookSlots: ['look-default', 'missing', null, null],
        activeLookId: 'missing',
        actions: [],
      });

      expect(saved.stageTimers[0].durationSec).toBe(5);
      expect(saved.stageConfig.mode).toBe('normal');
      expect(saved.stageConfig.flashNonce).toBe(0);
      expect(saved.messages[0].bgColor).toBe('#191818');
      expect(saved.lookSlots[1]).toBeNull();
      expect(saved.activeLookId).toBe('look-default');
      expect(fs.readdirSync(libDir).some((f) => f.endsWith('.tmp'))).toBe(false);
    });

    it('preserves stage-studio.json, ipadPinHash, bibles, templates, and media-library across backup/restore & ZIP import', async () => {
      const libDir = makeTempDir();
      const svc = new LibraryService({ libraryPath: libDir });
      await svc.initialize({ createStartupBackup: false });

      const pinHash = hashPin('135790');
      svc.saveSettings({ ...svc.getSettings(), ipadPinHash: pinHash });

      const customTpl = {
        ...duplicateTemplate(BUILT_IN_TEMPLATES[0], 'Stage Studio Template'),
        id: 'stage-studio-tpl',
      };
      await svc.saveTemplate(customTpl);
      const pl = svc.getMediaService().createPlaylist('Service Loops');

      const studio = svc.getStageStudio();
      await svc.saveStageStudio({
        ...studio,
        activeLookId: 'look-stage-focus',
        customVariables: { ...studio.customVariables, Campus: 'North Campus' },
      });

      // Backup & restore
      const backup = await svc.createBackup('phase5');
      await svc.saveStageStudio({ ...studio, activeLookId: 'look-default', customVariables: {} });
      await svc.deleteTemplate('stage-studio-tpl');
      svc.getMediaService().deletePlaylist(pl.id);

      const restoreReport = await svc.restoreBackup(backup.filename);
      expect(restoreReport.stageStudioRestored).toBe(true);
      expect(restoreReport.templatesImported).toBe(1);
      expect(restoreReport.mediaCatalogRestored).toBe(true);
      expect(restoreReport.biblesImported).toBeGreaterThanOrEqual(1);
      expect(svc.getStageStudio().activeLookId).toBe('look-stage-focus');
      expect(svc.getStageStudio().customVariables.Campus).toBe('North Campus');
      expect(svc.getSettings().ipadPinHash).toBe(pinHash);

      // Portable export ZIP -> import round-trip
      const zipBytes = await svc.buildExportZipBuffer({ stripPinHash: true });
      const loadedZip = await JSZip.loadAsync(zipBytes);
      expect(Object.keys(loadedZip.files)).toContain('stage-studio.json');

      await svc.saveStageStudio({ ...studio, activeLookId: 'look-words-only', customVariables: {} });
      const importReport = await svc.importLibraryFromZipBytes(zipBytes);
      expect(importReport.stageStudioRestored).toBe(true);
      expect(svc.getStageStudio().activeLookId).toBe('look-stage-focus');
      expect(svc.getStageStudio().customVariables.Campus).toBe('North Campus');
      expect(svc.getSettings().ipadPinHash).toBe(pinHash);
    });

    it('skips malformed stage-studio.json in a ZIP with a warning without overwriting existing studio state', async () => {
      const libDir = makeTempDir();
      const svc = new LibraryService({ libraryPath: libDir });
      await svc.initialize({ createStartupBackup: false });

      const initialStudio = svc.getStageStudio();
      await svc.saveStageStudio({
        ...initialStudio,
        customVariables: { ChurchName: 'Preserved Church' },
      });

      const badZip = new JSZip();
      badZip.file('songs/ok.cho', '{title: Valid Song}');
      // Missing schemaVersion: 1 and invalid array shapes
      badZip.file(
        'stage-studio.json',
        JSON.stringify({
          schemaVersion: 2,
          stageTimers: 'not-an-array',
          looks: null,
        }),
      );
      const bytes = await badZip.generateAsync({ type: 'uint8array' });
      const report = await svc.importLibraryFromZipBytes(bytes);

      expect(report.stageStudioRestored).toBe(false);
      expect(report.warnings).toContain('Skipped invalid stage-studio.json inside archive.');
      expect(svc.getStageStudio().customVariables.ChurchName).toBe('Preserved Church');
    });
  });
});
