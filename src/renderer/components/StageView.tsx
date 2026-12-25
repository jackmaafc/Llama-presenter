import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  EyeOff,
  Minus,
  Monitor,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  adjustTimerSeconds,
  formatClock,
  formatDuration,
  formatEndsAt,
  getActiveAgendaTimer,
  pauseTimer,
  resetTimer,
  startOnlyAgendaTimer,
  startTimer,
  type StageDisplayConfig,
  type StageQuickMessageColor,
  type StageTimer,
} from '@shared/stage';
import type { LanguagePack, LiveState } from '@shared/types';
import { StageMonitorCanvas } from './StageMonitorCanvas';

interface StageViewProps {
  stageTimers: StageTimer[];
  generalTimers: StageTimer[];
  stageConfig: StageDisplayConfig;
  liveState: LiveState;
  stageLanguages: string[];
  allLanguages: LanguagePack[];
  nowMs: number;
  onUpdateStageTimers: (next: StageTimer[]) => void;
  onUpdateGeneralTimers: (next: StageTimer[]) => void;
  onUpdateStageConfig: (next: StageDisplayConfig) => void;
  onFlashStage: () => void;
}

export const StageView: React.FC<StageViewProps> = ({
  stageTimers,
  generalTimers,
  stageConfig,
  liveState,
  stageLanguages,
  allLanguages,
  nowMs,
  onUpdateStageTimers,
  onUpdateGeneralTimers,
  onUpdateStageConfig,
  onFlashStage,
}) => {
  const [newAgendaName, setNewAgendaName] = useState('');
  const [newAgendaMins, setNewAgendaMins] = useState('10');
  const [newAgendaSpeaker, setNewAgendaSpeaker] = useState('');
  const [newGeneralName, setNewGeneralName] = useState('');
  const [newGeneralMins, setNewGeneralMins] = useState('5');

  const activeTimer = getActiveAgendaTimer(stageTimers);
  const activeIdx = activeTimer ? stageTimers.findIndex((t) => t.id === activeTimer.id) : -1;
  const qm = stageConfig.quickMessage;

  const handleToggleMode = (mode: 'timer' | 'mirror') => {
    onUpdateStageConfig({
      ...stageConfig,
      mode: stageConfig.mode === mode ? 'normal' : mode,
    });
  };

  const handleClearStageTimer = () => {
    const nextTimers = stageTimers.map((t) =>
      t.status === 'running' ? pauseTimer(t, nowMs) : t,
    );
    onUpdateStageTimers(nextTimers);
    if (stageConfig.mode === 'timer') {
      onUpdateStageConfig({ ...stageConfig, mode: 'normal' });
    }
  };

  const handleStartPauseActive = () => {
    if (!activeTimer) return;
    if (activeTimer.status === 'running') {
      onUpdateStageTimers(
        stageTimers.map((t) => (t.id === activeTimer.id ? pauseTimer(t, nowMs) : t)),
      );
    } else {
      onUpdateStageTimers(startOnlyAgendaTimer(stageTimers, activeTimer.id, nowMs));
    }
  };

  const handleStepAgenda = (dir: -1 | 1) => {
    if (stageTimers.length === 0) return;
    const nextIdx = Math.max(0, Math.min(stageTimers.length - 1, (activeIdx >= 0 ? activeIdx : 0) + dir));
    const target = stageTimers[nextIdx];
    if (!target) return;
    const wasRunning = activeTimer?.status === 'running';
    const next = stageTimers.map((t, i) => {
      if (i === nextIdx) {
        const refreshed = resetTimer(t);
        return wasRunning ? startTimer(refreshed, nowMs) : { ...refreshed, status: 'paused' as const };
      }
      if (t.status === 'running') {
        const paused = pauseTimer(t, nowMs);
        return { ...paused, status: 'stopped' as const, endTargetMs: null };
      }
      if (t.status === 'paused') {
        return { ...t, status: 'stopped' as const, endTargetMs: null };
      }
      return t;
    });
    onUpdateStageTimers(next);
  };

  const handleAdjustActive = (deltaSec: number) => {
    if (!activeTimer) return;
    onUpdateStageTimers(
      stageTimers.map((t) => (t.id === activeTimer.id ? adjustTimerSeconds(t, deltaSec, nowMs) : t)),
    );
  };

  const handleResetActive = () => {
    if (!activeTimer) return;
    onUpdateStageTimers(
      stageTimers.map((t) => (t.id === activeTimer.id ? resetTimer(t) : t)),
    );
  };

  const handleAddAgendaTimer = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newAgendaName.trim();
    const mins = Math.max(0.5, Math.min(240, Number(newAgendaMins) || 5));
    if (!name) return;
    const durationSec = Math.round(mins * 60);
    const created: StageTimer = {
      id: `ag-${Date.now().toString(36)}`,
      name,
      speaker: newAgendaSpeaker.trim(),
      notes: '',
      durationSec,
      autoAdvance: false,
      remainingSec: durationSec,
      status: 'stopped',
      endTargetMs: null,
    };
    onUpdateStageTimers([...stageTimers, created]);
    setNewAgendaName('');
    setNewAgendaSpeaker('');
  };

  const handleMoveAgenda = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= stageTimers.length) return;
    const copy = [...stageTimers];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    onUpdateStageTimers(copy);
  };

  const handleAddGeneralTimer = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newGeneralName.trim();
    const mins = Math.max(0.5, Math.min(240, Number(newGeneralMins) || 5));
    if (!name) return;
    const durationSec = Math.round(mins * 60);
    const created: StageTimer = {
      id: `gen-${Date.now().toString(36)}`,
      name,
      speaker: '',
      notes: '',
      durationSec,
      autoAdvance: false,
      remainingSec: durationSec,
      status: 'stopped',
      endTargetMs: null,
    };
    onUpdateGeneralTimers([...generalTimers, created]);
    setNewGeneralName('');
  };

  return (
    <section className="cd-workspace-pane" aria-label="Stage Display and Timers">
      {/* Stage Top Action Bar */}
      <div className="cd-workspace-header">
        <div className="row-wrap" style={{ gap: 10 }}>
          <h2 className="cd-workspace-title">Stage Display &amp; Timers</h2>
          <span className="cd-mode-chip">
            Mode: {stageConfig.mode === 'timer' ? 'Timer on Stage' : stageConfig.mode === 'mirror' ? 'Mirror Audience' : 'Dashboard'}
          </span>
        </div>

        <div className="row-wrap" style={{ gap: 8 }}>
          <button
            type="button"
            className={`btn-secondary ${stageConfig.mode === 'timer' ? 'is-toggled' : ''}`}
            onClick={() => handleToggleMode('timer')}
            title="Show full-screen active timer on Stage output"
          >
            <Clock size={13} />
            <span>Timer on Stage</span>
          </button>
          <button
            type="button"
            className={`btn-secondary ${stageConfig.mode === 'mirror' ? 'is-toggled' : ''}`}
            onClick={() => handleToggleMode('mirror')}
            title="Mirror the Audience screen on Stage output"
          >
            <Monitor size={13} />
            <span>Mirror to Stage</span>
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={handleClearStageTimer}
            title="Pause running Agenda timer and return to Stage Dashboard"
          >
            <EyeOff size={13} />
            <span>Clear Timer</span>
          </button>
          <button
            type="button"
            className="btn-accent"
            onClick={onFlashStage}
            title="Trigger one brief high-visibility amber flash on Stage output"
          >
            <Zap size={13} />
            <span>Flash</span>
          </button>
        </div>
      </div>

      <div className="cd-stage-scroll">
        {/* Live Stage Preview + Active Timer Transport */}
        <div className="cd-stage-top-grid">
          <div className="card-box">
            <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
              <span className="rail-section-label">Stage Dashboard Preview</span>
              <label className="row-wrap" style={{ fontSize: 11.5, cursor: 'pointer', color: 'var(--text-secondary)' }}>
                <input
                  type="checkbox"
                  checked={stageConfig.showChordsOnStage}
                  onChange={(e) =>
                    onUpdateStageConfig({ ...stageConfig, showChordsOnStage: e.target.checked })
                  }
                />
                <span>Show Chords on Stage</span>
              </label>
            </div>
            <div className="cd-stage-preview-wrap">
              <StageMonitorCanvas
                slide={liveState.slide}
                nextSlide={liveState.nextSlide ?? null}
                cleared={liveState.cleared}
                languagesToShow={stageLanguages}
                allLanguages={allLanguages}
                stageConfig={stageConfig}
                stageTimers={stageTimers}
                nowMs={nowMs}
                showChords={stageConfig.showChordsOnStage}
                compact
              />
            </div>
          </div>

          <div className="card-box" style={{ justifyContent: 'space-between' }}>
            <div>
              <span className="rail-section-label">
                Active Agenda Timer{activeTimer ? ` — ${activeTimer.name}` : ''}
              </span>

              <div className="cd-timer-readout-row">
                <div className="cd-timer-stat">
                  <span className="cd-timer-stat-label">LEFT</span>
                  <span
                    className="cd-timer-stat-val"
                    style={{
                      color:
                        activeTimer && activeTimer.remainingSec < 0
                          ? '#FF5A5F'
                          : activeTimer && activeTimer.remainingSec <= 60
                            ? '#F5A524'
                            : '#34D399',
                    }}
                  >
                    {activeTimer ? formatDuration(activeTimer.remainingSec) : '--:--'}
                  </span>
                </div>
                <div className="cd-timer-stat">
                  <span className="cd-timer-stat-label">NOW</span>
                  <span className="cd-timer-stat-val">{formatClock(nowMs, '12')}</span>
                </div>
                <div className="cd-timer-stat">
                  <span className="cd-timer-stat-label">ENDS</span>
                  <span className="cd-timer-stat-val">
                    {activeTimer ? formatEndsAt(activeTimer.remainingSec, nowMs) : '--:--'}
                  </span>
                </div>
              </div>

              {activeTimer && (activeTimer.speaker || activeTimer.notes) && (
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 8 }}>
                  {activeTimer.speaker && <strong>{activeTimer.speaker}</strong>}
                  {activeTimer.speaker && activeTimer.notes ? ' · ' : ''}
                  {activeTimer.notes}
                </div>
              )}
            </div>

            <div className="cd-timer-transport">
              <button
                type="button"
                className="btn-secondary"
                disabled={!activeTimer}
                onClick={() => handleAdjustActive(-60)}
                title="Subtract 1 minute"
              >
                <Minus size={12} />
                <span>1m</span>
              </button>
              <button
                type="button"
                className="btn-secondary"
                disabled={activeIdx <= 0}
                onClick={() => handleStepAgenda(-1)}
                title="Previous agenda item"
              >
                <ChevronLeft size={14} />
              </button>
              <button
                type="button"
                className="btn-accent"
                disabled={!activeTimer}
                onClick={handleStartPauseActive}
                style={{ minWidth: 96, justifyContent: 'center' }}
              >
                {activeTimer?.status === 'running' ? <Pause size={14} /> : <Play size={14} />}
                <span>{activeTimer?.status === 'running' ? 'Pause' : 'Start'}</span>
              </button>
              <button
                type="button"
                className="btn-secondary"
                disabled={activeIdx < 0 || activeIdx >= stageTimers.length - 1}
                onClick={() => handleStepAgenda(1)}
                title="Next agenda item"
              >
                <ChevronRight size={14} />
              </button>
              <button
                type="button"
                className="btn-secondary"
                disabled={!activeTimer}
                onClick={() => handleAdjustActive(60)}
                title="Add 1 minute"
              >
                <Plus size={12} />
                <span>1m</span>
              </button>
              <button
                type="button"
                className="btn-secondary"
                disabled={!activeTimer}
                onClick={handleResetActive}
                title="Reset active timer"
              >
                <RotateCcw size={13} />
              </button>
            </div>
          </div>
        </div>

        {/* Quick Private Stage Messages Panel */}
        <div className="card-box">
          <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
            <span className="rail-section-label">Quick Stage Message (private — Stage screen only)</span>
            <span className={`live-status-pill ${qm.visible ? 'is-live' : ''}`}>
              <span className={`dot ${qm.visible ? 'red' : 'off'}`} />
              <span>{qm.visible ? 'Showing on Stage' : 'Hidden'}</span>
            </span>
          </div>

          <div className="row-wrap" style={{ gap: 8 }}>
            <input
              className="input"
              style={{ flex: 1, minWidth: 220 }}
              placeholder="Type a private note for the stage/band (e.g. Wrap up in 2 mins)"
              value={qm.text}
              maxLength={500}
              onChange={(e) =>
                onUpdateStageConfig({
                  ...stageConfig,
                  quickMessage: { ...qm, text: e.target.value },
                })
              }
            />
            <div className="row-wrap" style={{ gap: 4 }}>
              {(['white', 'green', 'red'] as StageQuickMessageColor[]).map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`cd-swatch-btn ${qm.color === c ? 'active' : ''}`}
                  style={{
                    backgroundColor: c === 'white' ? '#FDF7E8' : c === 'green' ? '#34D399' : '#FF5A5F',
                  }}
                  title={`Color: ${c}`}
                  onClick={() =>
                    onUpdateStageConfig({ ...stageConfig, quickMessage: { ...qm, color: c } })
                  }
                />
              ))}
            </div>
            <button
              type="button"
              className={`btn-secondary ${qm.bold ? 'is-toggled' : ''}`}
              onClick={() =>
                onUpdateStageConfig({ ...stageConfig, quickMessage: { ...qm, bold: !qm.bold } })
              }
              title="Toggle bold text"
            >
              <strong>B</strong>
            </button>
            <button
              type="button"
              className={`btn-secondary ${qm.uppercase ? 'is-toggled' : ''}`}
              onClick={() =>
                onUpdateStageConfig({
                  ...stageConfig,
                  quickMessage: { ...qm, uppercase: !qm.uppercase },
                })
              }
              title="Toggle capitals"
            >
              AA
            </button>
            <button
              type="button"
              className={`btn-secondary ${qm.fullScreen ? 'is-toggled' : ''}`}
              onClick={() =>
                onUpdateStageConfig({
                  ...stageConfig,
                  quickMessage: { ...qm, fullScreen: !qm.fullScreen },
                })
              }
              title="Fill the entire Stage screen with this message"
            >
              Full Screen
            </button>
            <button
              type="button"
              className={qm.visible ? 'btn-danger' : 'btn-accent'}
              disabled={!qm.visible && !qm.text.trim()}
              onClick={() =>
                onUpdateStageConfig({
                  ...stageConfig,
                  quickMessage: { ...qm, visible: !qm.visible },
                })
              }
            >
              {qm.visible ? <EyeOff size={13} /> : <Eye size={13} />}
              <span>{qm.visible ? 'Hide' : 'Show'}</span>
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={onFlashStage}
              title="Flash amber alert border on Stage screen"
            >
              <Zap size={13} />
              <span>Flash</span>
            </button>
          </div>
        </div>

        {/* Timers Lists: Agenda (one active) + General (parallel) */}
        <div className="cd-timers-lists-grid">
          <div className="card-box">
            <span className="rail-section-label">
              Stage (Agenda) Timers ({stageTimers.length}) — one active at a time
            </span>

            <div className="cd-timer-list">
              {stageTimers.map((timer, idx) => (
                <div
                  key={timer.id}
                  className={`cd-timer-row ${timer.status === 'running' ? 'is-running' : ''}`}
                >
                  <div className="cd-timer-row-main">
                    <div className="cd-timer-row-title">
                      <span>{timer.name}</span>
                      {timer.speaker && <span className="cd-mini-tag">{timer.speaker}</span>}
                      {timer.autoAdvance && <span className="cd-mini-tag accent">Auto-Next</span>}
                    </div>
                    <div className="cd-timer-row-sub">
                      {formatDuration(timer.remainingSec)} / {formatDuration(timer.durationSec)}
                    </div>
                  </div>
                  <div className="row-wrap" style={{ gap: 4 }}>
                    <label className="cd-mini-check" title="Auto-advance to next timer at 00:00">
                      <input
                        type="checkbox"
                        checked={timer.autoAdvance}
                        onChange={(e) =>
                          onUpdateStageTimers(
                            stageTimers.map((t) =>
                              t.id === timer.id ? { ...t, autoAdvance: e.target.checked } : t,
                            ),
                          )
                        }
                      />
                      <span>Auto</span>
                    </label>
                    <button
                      type="button"
                      className="btn-icon"
                      onClick={() =>
                        onUpdateStageTimers(
                          timer.status === 'running'
                            ? stageTimers.map((t) =>
                                t.id === timer.id ? pauseTimer(t, nowMs) : t,
                              )
                            : startOnlyAgendaTimer(stageTimers, timer.id, nowMs),
                        )
                      }
                      title={timer.status === 'running' ? 'Pause' : 'Start'}
                    >
                      {timer.status === 'running' ? <Pause size={13} /> : <Play size={13} />}
                    </button>
                    <button
                      type="button"
                      className="btn-icon"
                      onClick={() =>
                        onUpdateStageTimers(
                          stageTimers.map((t) => (t.id === timer.id ? resetTimer(t) : t)),
                        )
                      }
                      title="Reset"
                    >
                      <RotateCcw size={13} />
                    </button>
                    <button
                      type="button"
                      className="btn-icon"
                      disabled={idx === 0}
                      onClick={() => handleMoveAgenda(idx, -1)}
                      title="Move up"
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      type="button"
                      className="btn-icon"
                      disabled={idx === stageTimers.length - 1}
                      onClick={() => handleMoveAgenda(idx, 1)}
                      title="Move down"
                    >
                      <ArrowDown size={13} />
                    </button>
                    <button
                      type="button"
                      className="btn-icon"
                      onClick={() =>
                        onUpdateStageTimers(stageTimers.filter((t) => t.id !== timer.id))
                      }
                      title="Delete timer"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <form className="row-wrap" onSubmit={handleAddAgendaTimer} style={{ gap: 6, marginTop: 6 }}>
              <input
                className="input"
                style={{ flex: 1, minWidth: 110 }}
                placeholder="Agenda title"
                value={newAgendaName}
                maxLength={80}
                onChange={(e) => setNewAgendaName(e.target.value)}
              />
              <input
                className="input"
                style={{ width: 96 }}
                placeholder="Speaker"
                value={newAgendaSpeaker}
                maxLength={80}
                onChange={(e) => setNewAgendaSpeaker(e.target.value)}
              />
              <input
                className="input"
                style={{ width: 64 }}
                type="number"
                min={0.5}
                max={240}
                step={0.5}
                value={newAgendaMins}
                onChange={(e) => setNewAgendaMins(e.target.value)}
                title="Duration in minutes"
              />
              <button type="submit" className="btn-secondary" disabled={!newAgendaName.trim()}>
                <Plus size={13} />
                <span>Add</span>
              </button>
            </form>
          </div>

          <div className="card-box">
            <span className="rail-section-label">
              General Timers ({generalTimers.length}) — run in parallel
            </span>

            <div className="cd-timer-list">
              {generalTimers.map((timer) => (
                <div
                  key={timer.id}
                  className={`cd-timer-row ${timer.status === 'running' ? 'is-running' : ''}`}
                >
                  <div className="cd-timer-row-main">
                    <div className="cd-timer-row-title">
                      <span>{timer.name}</span>
                    </div>
                    <div className="cd-timer-row-sub">
                      {formatDuration(timer.remainingSec)} / {formatDuration(timer.durationSec)} · Token:{' '}
                      <code>{`{{timer:${timer.name}}}`}</code>
                    </div>
                  </div>
                  <div className="row-wrap" style={{ gap: 4 }}>
                    <button
                      type="button"
                      className="btn-icon"
                      onClick={() =>
                        onUpdateGeneralTimers(
                          generalTimers.map((t) =>
                            t.id === timer.id ? adjustTimerSeconds(t, -60, nowMs) : t,
                          ),
                        )
                      }
                      title="Subtract 1 minute (-1m)"
                    >
                      <Minus size={13} />
                    </button>
                    <button
                      type="button"
                      className="btn-icon"
                      onClick={() =>
                        onUpdateGeneralTimers(
                          generalTimers.map((t) =>
                            t.id === timer.id
                              ? t.status === 'running'
                                ? pauseTimer(t, nowMs)
                                : startTimer(t, nowMs)
                              : t,
                          ),
                        )
                      }
                      title={timer.status === 'running' ? 'Pause' : 'Start'}
                    >
                      {timer.status === 'running' ? <Pause size={13} /> : <Play size={13} />}
                    </button>
                    <button
                      type="button"
                      className="btn-icon"
                      onClick={() =>
                        onUpdateGeneralTimers(
                          generalTimers.map((t) =>
                            t.id === timer.id ? adjustTimerSeconds(t, 60, nowMs) : t,
                          ),
                        )
                      }
                      title="Add 1 minute (+1m)"
                    >
                      <Plus size={13} />
                    </button>
                    <button
                      type="button"
                      className="btn-icon"
                      onClick={() =>
                        onUpdateGeneralTimers(
                          generalTimers.map((t) => (t.id === timer.id ? resetTimer(t) : t)),
                        )
                      }
                      title="Reset"
                    >
                      <RotateCcw size={13} />
                    </button>
                    <button
                      type="button"
                      className="btn-icon"
                      onClick={() =>
                        onUpdateGeneralTimers(generalTimers.filter((t) => t.id !== timer.id))
                      }
                      title="Delete timer"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <form className="row-wrap" onSubmit={handleAddGeneralTimer} style={{ gap: 6, marginTop: 6 }}>
              <input
                className="input"
                style={{ flex: 1, minWidth: 140 }}
                placeholder="Countdown name (e.g. Pre-Service)"
                value={newGeneralName}
                maxLength={80}
                onChange={(e) => setNewGeneralName(e.target.value)}
              />
              <input
                className="input"
                style={{ width: 64 }}
                type="number"
                min={0.5}
                max={240}
                step={0.5}
                value={newGeneralMins}
                onChange={(e) => setNewGeneralMins(e.target.value)}
                title="Duration in minutes"
              />
              <button type="submit" className="btn-secondary" disabled={!newGeneralName.trim()}>
                <Plus size={13} />
                <span>Add</span>
              </button>
            </form>
          </div>
        </div>
      </div>
    </section>
  );
};
