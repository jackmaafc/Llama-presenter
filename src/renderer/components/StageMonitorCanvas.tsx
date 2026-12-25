import React from 'react';
import {
  formatClock,
  formatDuration,
  getActiveAgendaTimer,
  type StageDisplayConfig,
  type StageTimer,
} from '@shared/stage';
import type { LanguagePack, SongSlide } from '@shared/types';
import { SlideTextView } from './SlideTextView';

interface StageMonitorCanvasProps {
  slide: SongSlide | null;
  nextSlide: SongSlide | null;
  cleared: boolean;
  languagesToShow: string[];
  allLanguages: LanguagePack[];
  stageConfig: StageDisplayConfig;
  stageTimers: StageTimer[];
  nowMs: number;
  showChords: boolean;
  flashing?: boolean;
  compact?: boolean;
}

const STAGE_MSG_COLORS = {
  white: '#FDF7E8',
  green: '#34D399',
  red: '#FF5A5F',
} as const;

export const StageMonitorCanvas: React.FC<StageMonitorCanvasProps> = ({
  slide,
  nextSlide,
  cleared,
  languagesToShow,
  allLanguages,
  stageConfig,
  stageTimers,
  nowMs,
  showChords,
  flashing = false,
  compact = false,
}) => {
  const activeTimer = getActiveAgendaTimer(stageTimers);
  const qm = stageConfig.quickMessage;
  const qmColor = STAGE_MSG_COLORS[qm.color] || STAGE_MSG_COLORS.white;
  const hasQuickMsg = qm.visible && qm.text.trim().length > 0;
  const timerOvertime = activeTimer && activeTimer.remainingSec < 0;
  const timerUrgent = activeTimer && activeTimer.remainingSec <= 60 && activeTimer.remainingSec >= 0;
  const timerColor = timerOvertime ? '#FF5A5F' : timerUrgent ? '#F5A524' : '#34D399';

  const clockStr = formatClock(nowMs, '12');

  // Full-screen private stage message overrides layout cleanly when enabled
  if (hasQuickMsg && qm.fullScreen) {
    return (
      <div
        className={`cd-stage-monitor ${compact ? 'compact' : ''} ${flashing ? 'is-flashing' : ''}`}
      >
        <div
          className="cd-stage-fullscreen-msg"
          style={{
            color: qmColor,
            fontWeight: qm.bold ? 800 : 500,
            textTransform: qm.uppercase ? 'uppercase' : 'none',
            fontSize: compact ? 22 : 'clamp(42px, 8vw, 128px)',
          }}
        >
          {qm.text}
        </div>
        <div className="cd-stage-corner-clock">{clockStr}</div>
      </div>
    );
  }

  // Dedicated "Timer on Stage" mode
  if (stageConfig.mode === 'timer') {
    return (
      <div
        className={`cd-stage-monitor cd-stage-timer-mode ${compact ? 'compact' : ''} ${flashing ? 'is-flashing' : ''}`}
      >
        <div className="cd-stage-timer-label">
          {activeTimer ? activeTimer.name : 'NO TIMER SELECTED'}
          {activeTimer?.speaker ? ` · ${activeTimer.speaker}` : ''}
        </div>
        <div className="cd-stage-timer-huge" style={{ color: timerColor }}>
          {activeTimer ? formatDuration(activeTimer.remainingSec) : '--:--'}
        </div>
        <div className="cd-stage-timer-sub">
          <span>NOW {clockStr}</span>
          {activeTimer?.notes ? <span> · {activeTimer.notes}</span> : null}
        </div>
        {hasQuickMsg && (
          <div
            className="cd-stage-msg-bar"
            style={{
              color: qmColor,
              fontWeight: qm.bold ? 800 : 500,
              textTransform: qm.uppercase ? 'uppercase' : 'none',
            }}
          >
            {qm.text}
          </div>
        )}
      </div>
    );
  }

  const showCurrent = !cleared && slide && slide.type !== 'blank';

  return (
    <div
      className={`cd-stage-monitor ${compact ? 'compact' : ''} ${flashing ? 'is-flashing' : ''}`}
    >
      {/* Top Row: Current Slide */}
      <div className="cd-stage-card cd-stage-current">
        <div className="cd-stage-card-header">
          <span>CURRENT SLIDE</span>
          {showCurrent && slide?.label && (
            <span className="cd-stage-label-chip">{slide.label}</span>
          )}
        </div>
        <div className="cd-stage-card-body">
          {showCurrent && slide ? (
            <SlideTextView
              lyricsByLang={slide.lyricsByLang}
              languagesToShow={languagesToShow}
              allLanguages={allLanguages}
              showChords={showChords}
              align="left"
              mode={compact ? 'preview' : 'projector'}
              baseFontSizePx={compact ? 13 : 36}
              reference={slide.reference}
            />
          ) : (
            <div className="cd-stage-empty">Stage Clear — waiting for next slide</div>
          )}
        </div>
      </div>

      {/* Bottom Dashboard Row: Next Slide + Clock/Agenda + Stage Message */}
      <div className="cd-stage-bottom-grid">
        <div className="cd-stage-card cd-stage-next">
          <div className="cd-stage-card-header">
            <span>NEXT SLIDE</span>
            {nextSlide?.label && (
              <span className="cd-stage-label-chip">{nextSlide.label}</span>
            )}
          </div>
          <div className="cd-stage-card-body">
            {nextSlide ? (
              <SlideTextView
                lyricsByLang={nextSlide.lyricsByLang}
                languagesToShow={languagesToShow}
                allLanguages={allLanguages}
                showChords={showChords}
                align="left"
                mode="preview"
                baseFontSizePx={compact ? 10 : 20}
                reference={nextSlide.reference}
              />
            ) : (
              <div className="cd-stage-empty">End of song / passage</div>
            )}
          </div>
        </div>

        <div className="cd-stage-side-stack">
          <div className="cd-stage-card cd-stage-metrics">
            <div className="cd-stage-metric-col">
              <div className="cd-stage-card-header">CLOCK</div>
              <div className="cd-stage-clock-val">{clockStr}</div>
            </div>
            <div className="cd-stage-metric-col">
              <div className="cd-stage-card-header">
                AGENDA{activeTimer ? ` · ${activeTimer.name}` : ''}
              </div>
              <div className="cd-stage-agenda-val" style={{ color: timerColor }}>
                {activeTimer ? formatDuration(activeTimer.remainingSec) : '--:--'}
              </div>
            </div>
          </div>

          <div className="cd-stage-card cd-stage-message-card">
            <div className="cd-stage-card-header">STAGE MESSAGE</div>
            {hasQuickMsg ? (
              <div
                className="cd-stage-msg-text"
                style={{
                  color: qmColor,
                  fontWeight: qm.bold ? 800 : 500,
                  textTransform: qm.uppercase ? 'uppercase' : 'none',
                }}
              >
                {qm.text}
              </div>
            ) : (
              <div className="cd-stage-empty">No private stage message</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
