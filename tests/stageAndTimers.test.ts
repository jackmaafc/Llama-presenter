import { describe, expect, it } from 'vitest';
import {
  MAX_TIMER_SECONDS,
  MIN_OVERTIME_SECONDS,
  MIN_TIMER_SECONDS,
  adjustTimerSeconds,
  createDefaultGeneralTimers,
  createDefaultStageConfig,
  createDefaultStageTimers,
  formatClock,
  formatDuration,
  formatEndsAt,
  getActiveAgendaTimer,
  hasAnyRunningTimer,
  pauseTimer,
  resetTimer,
  startOnlyAgendaTimer,
  startTimer,
  tickTimerCollections,
  validateStageDisplayConfig,
  validateStageQuickMessage,
  validateStageTimer,
  type StageTimer,
} from '../src/shared/stage';

function makeTimer(overrides: Partial<StageTimer> = {}): StageTimer {
  return {
    id: 'timer-1',
    name: 'Test Timer',
    speaker: 'Host',
    notes: '',
    durationSec: 300,
    autoAdvance: false,
    remainingSec: 300,
    status: 'stopped',
    endTargetMs: null,
    ...overrides,
  };
}

describe('Stage & Timers (Phase 5)', () => {
  describe('formatting helpers', () => {
    it('formats positive, zero, hour-long, non-finite, and negative overtime durations', () => {
      expect(formatDuration(0)).toBe('00:00');
      expect(formatDuration(5)).toBe('00:05');
      expect(formatDuration(65)).toBe('01:05');
      expect(formatDuration(3661)).toBe('1:01:01');
      expect(formatDuration(-1)).toBe('-00:01');
      expect(formatDuration(-75)).toBe('-01:15');
      expect(formatDuration(-3665)).toBe('-1:01:05');
      expect(formatDuration(Number.NaN)).toBe('00:00');
    });

    it('formats 12-hour and 24-hour wall-clock times and estimated end times', () => {
      const morning = new Date(2026, 0, 15, 9, 5, 0).getTime();
      const midnight = new Date(2026, 0, 15, 0, 7, 0).getTime();
      const noon = new Date(2026, 0, 15, 12, 0, 0).getTime();
      const night = new Date(2026, 0, 15, 22, 30, 0).getTime();

      expect(formatClock(morning, '12')).toBe('9:05 AM');
      expect(formatClock(morning, '24')).toBe('09:05');
      expect(formatClock(midnight, '12')).toBe('12:07 AM');
      expect(formatClock(midnight, '24')).toBe('00:07');
      expect(formatClock(noon, '12')).toBe('12:00 PM');
      expect(formatClock(night, '12')).toBe('10:30 PM');
      expect(formatClock(night, '24')).toBe('22:30');
      expect(formatClock(Number.NaN, '12')).toBe('');

      expect(formatEndsAt(600, morning)).toBe('9:15 AM');
      expect(formatEndsAt(-300, night)).toBe('10:25 PM');
    });
  });

  describe('timer lifecycle manipulation', () => {
    it('starts, pauses, resets, and adjusts timer seconds with clamping and overtime', () => {
      const baseTime = 1_700_000_000_000;
      const initial = makeTimer({ durationSec: 300, remainingSec: 300 });

      const started = startTimer(initial, baseTime);
      expect(started.status).toBe('running');
      expect(started.endTargetMs).toBe(baseTime + 300_000);

      // Pause after 45 seconds elapsed
      const paused = pauseTimer(started, baseTime + 45_000);
      expect(paused.status).toBe('paused');
      expect(paused.remainingSec).toBe(255);
      expect(paused.endTargetMs).toBeNull();

      // Pausing a non-running timer is a no-op
      expect(pauseTimer(paused, baseTime + 50_000)).toBe(paused);

      // Adjust while paused (can go into overtime, clamped at bounds)
      const minusFiveMin = adjustTimerSeconds(paused, -300, baseTime + 50_000);
      expect(minusFiveMin.remainingSec).toBe(-45);
      expect(minusFiveMin.endTargetMs).toBeNull();

      const clampedMin = adjustTimerSeconds(paused, -999_999, baseTime + 50_000);
      expect(clampedMin.remainingSec).toBe(MIN_OVERTIME_SECONDS);

      const clampedMax = adjustTimerSeconds(paused, 999_999, baseTime + 50_000);
      expect(clampedMax.remainingSec).toBe(MAX_TIMER_SECONDS);

      // Adjust while running recomputes endTargetMs from current remaining time
      const runningAgain = startTimer(paused, baseTime + 60_000); // 255s left
      const plusMinute = adjustTimerSeconds(runningAgain, 60, baseTime + 70_000); // 245 + 60 = 305s
      expect(plusMinute.remainingSec).toBe(305);
      expect(plusMinute.endTargetMs).toBe(baseTime + 70_000 + 305_000);

      // Reset restores durationSec and stops timer
      const reset = resetTimer(plusMinute);
      expect(reset.status).toBe('stopped');
      expect(reset.remainingSec).toBe(300);
      expect(reset.endTargetMs).toBeNull();
    });
  });

  describe('single active agenda timer invariant & ticking', () => {
    it('startOnlyAgendaTimer transitions other running or paused agenda timers to stopped', () => {
      const baseTime = 1_700_000_000_000;
      const timers: StageTimer[] = [
        makeTimer({ id: 'ag-1', name: 'Welcome', durationSec: 300, remainingSec: 120, status: 'paused' }),
        makeTimer({
          id: 'ag-2',
          name: 'Worship',
          durationSec: 600,
          remainingSec: 600,
          status: 'running',
          endTargetMs: baseTime + 600_000,
        }),
        makeTimer({ id: 'ag-3', name: 'Sermon', durationSec: 1200, remainingSec: 1200, status: 'stopped' }),
      ];

      // Start ag-3 at baseTime + 30s: ag-1 (paused) and ag-2 (running -> remainingSec 570) must become stopped
      const afterSwitch = startOnlyAgendaTimer(timers, 'ag-3', baseTime + 30_000);
      expect(afterSwitch[0].status).toBe('stopped');
      expect(afterSwitch[0].remainingSec).toBe(120);
      expect(afterSwitch[0].endTargetMs).toBeNull();

      expect(afterSwitch[1].status).toBe('stopped');
      expect(afterSwitch[1].remainingSec).toBe(570);
      expect(afterSwitch[1].endTargetMs).toBeNull();

      expect(afterSwitch[2].status).toBe('running');
      expect(afterSwitch[2].remainingSec).toBe(1200);
      expect(afterSwitch[2].endTargetMs).toBe(baseTime + 30_000 + 1_200_000);

      expect(getActiveAgendaTimer(afterSwitch)?.id).toBe('ag-3');

      // Pausing ag-3 must keep ag-3 as active timer (must NOT snap back to ag-1)
      const pausedSwitch = afterSwitch.map((t) => (t.id === 'ag-3' ? pauseTimer(t, baseTime + 40_000) : t));
      expect(getActiveAgendaTimer(pausedSwitch)?.id).toBe('ag-3');

      // Starting a timer whose remainingSec <= 0 resets it to durationSec before starting
      const depleted = afterSwitch.map((t) => (t.id === 'ag-1' ? { ...t, remainingSec: -10 } : t));
      const restarted = startOnlyAgendaTimer(depleted, 'ag-1', baseTime + 50_000);
      expect(restarted[0].status).toBe('running');
      expect(restarted[0].remainingSec).toBe(300);
      expect(restarted[2].status).toBe('stopped');
    });

    it('tickTimerCollections advances autoAdvance agenda timers at <= 0 and ticks general timers in parallel', () => {
      const t0 = 1_700_000_000_000;
      const stageTimers: StageTimer[] = [
        makeTimer({
          id: 'ag-1',
          name: 'Welcome',
          durationSec: 10,
          remainingSec: 10,
          autoAdvance: true,
          status: 'running',
          endTargetMs: t0 + 10_000,
        }),
        makeTimer({
          id: 'ag-2',
          name: 'Worship',
          durationSec: 600,
          remainingSec: 600,
          autoAdvance: false,
          status: 'stopped',
        }),
      ];
      const generalTimers: StageTimer[] = [
        makeTimer({
          id: 'gen-1',
          name: 'Pre-Service',
          durationSec: 300,
          remainingSec: 300,
          status: 'running',
          endTargetMs: t0 + 300_000,
        }),
        makeTimer({
          id: 'gen-2',
          name: 'Offering',
          durationSec: 180,
          remainingSec: 180,
          status: 'running',
          endTargetMs: t0 + 180_000,
        }),
      ];

      expect(hasAnyRunningTimer(stageTimers, generalTimers)).toBe(true);

      // Tick at +5s: all running timers count down independently
      const mid = tickTimerCollections(stageTimers, generalTimers, t0 + 5_000);
      expect(mid.changed).toBe(true);
      expect(mid.stageTimers[0].remainingSec).toBe(5);
      expect(mid.stageTimers[1].status).toBe('stopped');
      expect(mid.generalTimers[0].remainingSec).toBe(295);
      expect(mid.generalTimers[1].remainingSec).toBe(175);

      // Tick at +10s: ag-1 hits 0 and hands off to ag-2; general timers continue independently
      const handoff = tickTimerCollections(mid.stageTimers, mid.generalTimers, t0 + 10_000);
      expect(handoff.changed).toBe(true);
      expect(handoff.stageTimers[0].status).toBe('stopped');
      expect(handoff.stageTimers[0].remainingSec).toBe(0);
      expect(handoff.stageTimers[0].endTargetMs).toBeNull();
      expect(handoff.stageTimers[1].status).toBe('running');
      expect(handoff.stageTimers[1].remainingSec).toBe(600);
      expect(handoff.stageTimers[1].endTargetMs).toBe(t0 + 10_000 + 600_000);
      expect(handoff.generalTimers[0].remainingSec).toBe(290);
      expect(handoff.generalTimers[1].remainingSec).toBe(170);

      // Without autoAdvance on the last timer, it counts into negative overtime
      const overtime = tickTimerCollections(handoff.stageTimers, handoff.generalTimers, t0 + 10_000 + 615_000);
      expect(overtime.stageTimers[1].status).toBe('running');
      expect(overtime.stageTimers[1].remainingSec).toBe(-15);

      // Idle check when nothing is running
      expect(
        hasAnyRunningTimer(createDefaultStageTimers(), createDefaultGeneralTimers()),
      ).toBe(false);
    });
  });

  describe('validators & hostile input sanitization', () => {
    it('validates and clamps StageTimer fields and rejects invalid entries', () => {
      expect(validateStageTimer(null)).toBeNull();
      expect(validateStageTimer({ name: '   ' })).toBeNull();

      const sanitized = validateStageTimer(
        {
          id: '../evil/id!@#',
          name: '  Sermon  ',
          speaker: '  Pastor  ',
          notes: '  Main note  ',
          durationSec: 1, // below MIN_TIMER_SECONDS
          remainingSec: -999_999, // below MIN_OVERTIME_SECONDS
          autoAdvance: 1,
          status: 'running',
          endTargetMs: null, // running with null endTargetMs degrades safely to paused
        },
        2,
      );

      expect(sanitized).not.toBeNull();
      expect(sanitized!.id).toBe('evilid');
      expect(sanitized!.name).toBe('Sermon');
      expect(sanitized!.speaker).toBe('Pastor');
      expect(sanitized!.notes).toBe('Main note');
      expect(sanitized!.durationSec).toBe(MIN_TIMER_SECONDS);
      expect(sanitized!.remainingSec).toBe(MIN_OVERTIME_SECONDS);
      expect(sanitized!.autoAdvance).toBe(true);
      expect(sanitized!.status).toBe('paused');
      expect(sanitized!.endTargetMs).toBeNull();

      const maxClamped = validateStageTimer({
        name: 'Long',
        durationSec: 999_999,
        remainingSec: 999_999,
        status: 'bogus',
      });
      expect(maxClamped!.durationSec).toBe(MAX_TIMER_SECONDS);
      expect(maxClamped!.remainingSec).toBe(MAX_TIMER_SECONDS);
      expect(maxClamped!.status).toBe('stopped');
    });

    it('sanitizes StageQuickMessage and StageDisplayConfig', () => {
      const defaultCfg = createDefaultStageConfig();
      expect(validateStageQuickMessage('bad')).toEqual(defaultCfg.quickMessage);

      const qm = validateStageQuickMessage({
        text: 'A'.repeat(700),
        color: 'javascript:alert(1)',
        bold: 'yes',
        uppercase: 1,
        fullScreen: true,
        visible: 1,
      });
      expect(qm.text).toHaveLength(500);
      expect(qm.color).toBe('white');
      expect(qm.bold).toBe(true);
      expect(qm.uppercase).toBe(true);
      expect(qm.fullScreen).toBe(true);
      expect(qm.visible).toBe(true);

      expect(validateStageDisplayConfig(null)).toEqual(defaultCfg);
      const cfg = validateStageDisplayConfig({
        mode: 'hacked',
        showChordsOnStage: 'no',
        flashNonce: -5,
        quickMessage: { color: 'red', text: 'Wrap up' },
      });
      expect(cfg.mode).toBe('normal');
      expect(cfg.showChordsOnStage).toBe(true);
      expect(cfg.flashNonce).toBe(0);
      expect(cfg.quickMessage.color).toBe('red');
      expect(cfg.quickMessage.text).toBe('Wrap up');
    });
  });
});
