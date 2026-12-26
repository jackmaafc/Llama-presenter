import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Eraser,
  ExternalLink,
  ImageOff,
  Layers,
  MessageSquareOff,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  VolumeX,
  X,
} from 'lucide-react';
import type { AudioLibraryData, AudioRoutingSettings } from '@shared/audio';
import type { ActionItem, AudienceLook, TestPatternType } from '@shared/looksActions';
import {
  buildStreamLivePayload,
  isSpeakerCardExpired,
  type ActiveSpeakerCardState,
} from '@shared/lowerThirds';
import {
  interpolateTokens,
  type ActiveMessageState,
  type ActivePropState,
  type PropItem,
  type PropPosition,
} from '@shared/messagesProps';
import {
  formatDuration,
  getActiveAgendaTimer,
  pauseTimer,
  resetTimer,
  startOnlyAgendaTimer,
  startTimer,
  type StageDisplayConfig,
  type StageTimer,
} from '@shared/stage';
import { resolveTemplateForSlide, type SlideTemplate } from '@shared/templates';
import { DEFAULT_MEDIA_TRANSITION } from '@shared/transitions';
import type { AppSettings, LanguagePack, LiveState, OutputCategory, OutputConfig } from '@shared/types';
import type { AudioEngineSnapshot } from '../audio/audioEngine';
import { BackgroundMediaLayer } from './BackgroundMediaLayer';
import { LowerThirdPreview } from './LowerThirdPreview';
import { MusicDockPanel } from './MusicDockPanel';
import { SlideTextView } from './SlideTextView';
import { StageMonitorCanvas } from './StageMonitorCanvas';
import { StageOverlays } from './StageOverlays';
import { TestPatternOverlay } from './TestPatternOverlay';

type DockTab = 'live' | 'music' | 'timers' | 'props' | 'actions';

interface RightOutputRailProps {
  settings: AppSettings;
  outputs: OutputConfig[];
  openOutputIds: string[];
  previewOutputId: string;
  languages: LanguagePack[];
  templates: SlideTemplate[];
  liveState: LiveState;
  activeLook: AudienceLook;
  activeSpeakerCard: ActiveSpeakerCardState | null;
  activeMessages: ActiveMessageState[];
  activeProps: ActivePropState[];
  stageConfig: StageDisplayConfig;
  stageTimers: StageTimer[];
  generalTimers: StageTimer[];
  propsList: PropItem[];
  customVariables: Record<string, string>;
  actions: ActionItem[];
  activeTestPatterns: Record<string, TestPatternType>;
  audioLibrary: AudioLibraryData;
  audioSettings: AudioRoutingSettings;
  audioSnapshot: AudioEngineSnapshot;
  nowMs: number;
  canPrevSlide: boolean;
  canNextSlide: boolean;
  onSelectPreviewOutput: (outputId: string) => void;
  onToggleBlankOutput: (outputId: string) => void;
  onOpenPreviewWindow: (outputId: string) => void;
  onClearLyrics: () => void;
  onClearMedia: () => void;
  onClearAudio: () => void;
  onClearMessages: () => void;
  onClearProps: () => void;
  onClearEverything: () => void;
  onPrevSlide: () => void;
  onNextSlide: () => void;
  onUpdateStageTimers: (next: StageTimer[]) => void;
  onUpdateGeneralTimers: (next: StageTimer[]) => void;
  onTogglePropLive: (prop: PropItem) => void;
  onSavePropItem: (prop: PropItem) => void;
  onDeletePropItem: (propId: string) => void;
  onRunAction: (action: ActionItem) => void;
  onNewAction: () => void;
  onEditAction: (action: ActionItem) => void;
  onAudioLibraryChange: (next: AudioLibraryData) => void;
  onUpdateAudioSettings: (patch: Partial<AudioRoutingSettings>) => void;
  onNotify?: (message: string, kind?: 'info' | 'success' | 'error') => void;
  onMediaEnded?: (itemId: string, revision: number) => void;
}

const PROP_POSITIONS: Array<{ value: PropPosition; label: string }> = [
  { value: 'top-left', label: 'Top Left' },
  { value: 'top-right', label: 'Top Right' },
  { value: 'bottom-left', label: 'Bottom Left' },
  { value: 'bottom-right', label: 'Bottom Right' },
  { value: 'center', label: 'Center' },
  { value: 'bottom-bar', label: 'Bottom Bar' },
];

export const RightOutputRail: React.FC<RightOutputRailProps> = ({
  settings,
  outputs,
  openOutputIds,
  previewOutputId,
  languages,
  templates,
  liveState,
  activeLook,
  activeSpeakerCard,
  activeMessages,
  activeProps,
  stageConfig,
  stageTimers,
  generalTimers,
  propsList,
  customVariables,
  actions,
  activeTestPatterns,
  audioLibrary,
  audioSettings,
  audioSnapshot,
  nowMs,
  canPrevSlide,
  canNextSlide,
  onSelectPreviewOutput,
  onToggleBlankOutput,
  onOpenPreviewWindow,
  onClearLyrics,
  onClearMedia,
  onClearAudio,
  onClearMessages,
  onClearProps,
  onClearEverything,
  onPrevSlide,
  onNextSlide,
  onUpdateStageTimers,
  onUpdateGeneralTimers,
  onTogglePropLive,
  onSavePropItem,
  onDeletePropItem,
  onRunAction,
  onNewAction,
  onEditAction,
  onAudioLibraryChange,
  onUpdateAudioSettings,
  onNotify,
  onMediaEnded,
}) => {
  const [dockTab, setDockTab] = useState<DockTab>('live');
  const [editingProp, setEditingProp] = useState<PropItem | null>(null);

  const previewOutput =
    outputs.find((o) => o.id === previewOutputId) || outputs[0] || null;
  const hasLiveContent = !liveState.cleared && liveState.slide !== null;
  const hasLiveMedia = Boolean(liveState.backgroundMedia);
  const hasLiveAudio = audioSnapshot.currentTrackId !== null && audioSnapshot.status !== 'stopped';
  const liveSpeaker =
    activeSpeakerCard && !isSpeakerCardExpired(activeSpeakerCard, nowMs)
      ? activeSpeakerCard
      : null;
  const hasActiveSpeakerCard = Boolean(liveSpeaker);
  const isPreviewOpen = previewOutput ? openOutputIds.includes(previewOutput.id) : false;
  const activePattern = previewOutput ? activeTestPatterns[previewOutput.id] : undefined;

  const isStagePreview = previewOutput?.category === 'STAGE' && stageConfig.mode !== 'mirror';
  const isStreamPreview = previewOutput?.category === 'STREAM';
  const showMediaLayer = activeLook.showMedia && hasLiveMedia;
  const showLyricsLayer = activeLook.showLyrics && hasLiveContent && liveState.slide !== null;
  const showChordsOnPreview = Boolean(
    previewOutput && (previewOutput.showChords || activeLook.showChords),
  );

  const streamPreviewPayload = useMemo(
    () =>
      buildStreamLivePayload({
        liveState: {
          ...liveState,
          studio: {
            activeLook,
            activeMessages,
            activeProps,
            stageTimers,
            generalTimers,
            customVariables,
            stageConfig,
            activeTestPatterns,
          },
        },
        settings,
        activeSpeakerCard: liveSpeaker,
        nowMs,
      }),
    [
      activeLook,
      activeMessages,
      activeProps,
      activeTestPatterns,
      customVariables,
      generalTimers,
      liveSpeaker,
      liveState,
      nowMs,
      settings,
      stageConfig,
      stageTimers,
    ],
  );
  const useStreamLowerThirdOverlay =
    isStreamPreview && (streamPreviewPayload.lowerThird.enabled || hasActiveSpeakerCard);

  const resolvedTemplate = resolveTemplateForSlide({
    templates,
    songTemplateId: activeLook.templateId || liveState.songTemplateId,
    outputTemplateId: previewOutput?.templateId,
  });
  const justifyContent =
    resolvedTemplate.verticalAlign === 'top'
      ? 'flex-start'
      : resolvedTemplate.verticalAlign === 'bottom'
        ? 'flex-end'
        : 'center';

  const tokenContext = {
    nowMs,
    stageTimers,
    generalTimers,
    variables: customVariables,
  };

  const activeAgenda = getActiveAgendaTimer(stageTimers);

  const startNewProp = () => {
    setEditingProp({
      id: `prop-${Date.now().toString(36)}`,
      name: 'New Prop',
      text: '{{clock12}}',
      position: 'bottom-right',
      textColor: '#FDF7E8',
      bgColor: '#191818',
      bgOpacity: 0.85,
      fontScale: 0.95,
      autoClearSec: 0,
      targetCategories: ['AUDIENCE', 'STREAM'],
    });
  };

  return (
    <aside className="right-rail">
      {/* Live output blank toggles */}
      <div className="output-toggles-row">
        {outputs.map((out) => {
          const isOpen = openOutputIds.includes(out.id);
          const dotClass = !out.enabled
            ? 'off'
            : out.blanked
              ? 'amber'
              : hasLiveContent && isOpen
                ? 'red'
                : 'green';

          return (
            <button
              key={out.id}
              type="button"
              className={`output-toggle-pill ${out.blanked ? 'blanked' : ''} ${!out.enabled ? 'disabled' : ''}`}
              onClick={() => onToggleBlankOutput(out.id)}
              title={
                !out.enabled
                  ? `${out.name} is disabled in Display Manager`
                  : out.blanked
                    ? `${out.name} is blanked — click to show live output`
                    : `Click to blank ${out.name}`
              }
            >
              <span className={`dot ${dotClass}`} />
              <span>{out.name}</span>
            </button>
          );
        })}
      </div>

      {/* Live Preview Canvas + Vertical Clear Strip */}
      <div className="preview-area">
        <div className="preview-main-col">
          <div
            className="mini-preview-frame"
            style={{
              backgroundColor: previewOutput?.backgroundColor || '#0D0D10',
              position: 'relative',
              overflow: 'hidden',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: isStagePreview ? 'stretch' : justifyContent,
              padding: isStagePreview
                ? 0
                : `${(resolvedTemplate.paddingY * 9) / 16}% ${resolvedTemplate.paddingX}%`,
            }}
          >
            {activePattern ? (
              <TestPatternOverlay
                pattern={activePattern}
                outputLabel={previewOutput?.name.toUpperCase() || 'OUTPUT'}
                compact
              />
            ) : !previewOutput || !previewOutput.enabled ? (
              <span className="mini-preview-blank">Output Disabled</span>
            ) : previewOutput.blanked ? (
              <span className="mini-preview-blank">Screen Blanked</span>
            ) : isStagePreview ? (
              <StageMonitorCanvas
                slide={liveState.slide}
                nextSlide={liveState.nextSlide ?? null}
                cleared={liveState.cleared}
                languagesToShow={previewOutput.languages}
                allLanguages={languages}
                stageConfig={stageConfig}
                stageTimers={stageTimers}
                nowMs={nowMs}
                showChords={stageConfig.showChordsOnStage && (previewOutput.showChords || activeLook.showChords)}
                compact
              />
            ) : isStreamPreview && useStreamLowerThirdOverlay ? (
              <>
                {showMediaLayer && (
                  <BackgroundMediaLayer
                    media={liveState.backgroundMedia}
                    transition={liveState.mediaTransition || DEFAULT_MEDIA_TRANSITION}
                    forceMute={true}
                    onMediaEnded={(ended) => onMediaEnded?.(ended.itemId, ended.revision)}
                  />
                )}

                {!showMediaLayer &&
                  !streamPreviewPayload.slide &&
                  !streamPreviewPayload.activeSpeakerCard &&
                  streamPreviewPayload.messages.length === 0 &&
                  streamPreviewPayload.props.length === 0 && (
                    <span className="mini-preview-blank" style={{ position: 'relative', zIndex: 2 }}>
                      {!streamPreviewPayload.lowerThird.enabled && hasLiveContent
                        ? 'Lower Thirds Off'
                        : 'No Live Slide'}
                    </span>
                  )}

                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    zIndex: 4,
                  }}
                >
                  <LowerThirdPreview
                    payload={streamPreviewPayload}
                    checkerboard={false}
                    embedded={true}
                  />
                </div>
              </>
            ) : (
              <>
                {showMediaLayer && (
                  <BackgroundMediaLayer
                    media={liveState.backgroundMedia}
                    transition={liveState.mediaTransition || DEFAULT_MEDIA_TRANSITION}
                    forceMute={true}
                    onMediaEnded={(ended) => onMediaEnded?.(ended.itemId, ended.revision)}
                  />
                )}

                <div
                  className="mini-preview-fg"
                  style={{
                    position: 'relative',
                    zIndex: 2,
                    width: '100%',
                    height: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent,
                  }}
                >
                  {!showLyricsLayer || !liveState.slide ? (
                    showMediaLayer ? null : <span className="mini-preview-blank">No Live Slide</span>
                  ) : liveState.slide.type === 'blank' ? (
                    showMediaLayer ? null : <span className="mini-preview-blank">Blank Slide</span>
                  ) : (
                    <SlideTextView
                      lyricsByLang={liveState.slide.lyricsByLang}
                      languagesToShow={previewOutput.languages}
                      allLanguages={languages}
                      showChords={showChordsOnPreview}
                      align={resolvedTemplate.textAlign}
                      mode="preview"
                      baseFontSizePx={Math.round(13 * previewOutput.fontScale)}
                      reference={liveState.slide.reference}
                      template={resolvedTemplate}
                    />
                  )}
                </div>

                <StageOverlays
                  category={previewOutput.category}
                  activeMessages={activeMessages}
                  activeProps={activeProps}
                  showMessages={activeLook.showMessages}
                  showProps={activeLook.showProps}
                  tokenContext={tokenContext}
                  compact
                />
              </>
            )}

            {previewOutput && (
              <span
                className="mini-preview-badge"
                style={{
                  zIndex: 10,
                  top: 3,
                  left: 5,
                  fontSize: 8.5,
                  padding: '1px 4px',
                  opacity: 0.65,
                  pointerEvents: 'none',
                  display: previewOutput.blanked || activePattern ? 'inline-block' : 'none',
                }}
              >
                {previewOutput.name}
                {previewOutput.blanked ? ' · Blanked' : ''}
                {activePattern ? ' · Pattern' : ''}
              </span>
            )}
          </div>

          <div className="preview-tabs">
            {outputs.map((out) => (
              <button
                key={out.id}
                type="button"
                className={`preview-tab ${out.id === previewOutput?.id ? 'active' : ''}`}
                onClick={() => onSelectPreviewOutput(out.id)}
              >
                {out.name}
              </button>
            ))}
          </div>
        </div>

        {/* Dedicated vertical Clear strip: Lyric, Media, Msg, Props, Open, Clear */}
        <div className="clear-strip">
          <button
            type="button"
            className="clear-strip-btn"
            disabled={!hasLiveContent}
            onClick={onClearLyrics}
            title="Clear Lyric/Verse (Esc)"
          >
            <Eraser size={13} />
            <span>Lyric</span>
          </button>

          <button
            type="button"
            className="clear-strip-btn"
            disabled={!hasLiveMedia}
            onClick={onClearMedia}
            title="Clear background media independently of lyrics"
          >
            <ImageOff size={13} />
            <span>Media</span>
          </button>

          <button
            type="button"
            className="clear-strip-btn"
            disabled={!hasLiveAudio}
            onClick={onClearAudio}
            title="Fade out and stop background music"
          >
            <VolumeX size={13} />
            <span>Audio</span>
          </button>

          <button
            type="button"
            className="clear-strip-btn"
            disabled={activeMessages.length === 0}
            onClick={onClearMessages}
            title="Clear active Messages"
          >
            <MessageSquareOff size={13} />
            <span>Msg</span>
          </button>

          <button
            type="button"
            className="clear-strip-btn"
            disabled={activeProps.length === 0}
            onClick={onClearProps}
            title="Clear active Props"
          >
            <Layers size={13} />
            <span>Props</span>
          </button>

          <button
            type="button"
            className="clear-strip-btn"
            disabled={!previewOutput}
            onClick={() => previewOutput && onOpenPreviewWindow(previewOutput.id)}
            title={`Open a separate Preview Window for ${previewOutput?.name || 'output'}`}
          >
            <ExternalLink size={13} />
            <span>{isPreviewOpen ? 'Focus' : 'Open'}</span>
          </button>

          <button
            type="button"
            className="clear-strip-btn clear-all"
            disabled={
              !hasLiveContent &&
              !hasLiveMedia &&
              !hasLiveAudio &&
              !hasActiveSpeakerCard &&
              activeMessages.length === 0 &&
              activeProps.length === 0 &&
              outputs.every((o) => o.blanked)
            }
            onClick={onClearEverything}
            title="Clear Everything — lyrics, media, audio, speaker card, messages, props, and blank outputs"
          >
            <X size={15} />
            <span>Clear</span>
          </button>
        </div>
      </div>

      {/* Compact 5-Tab Bottom Dock: Live | Music | Timers | Props | Actions */}
      <div className="cd-dock-card">
        <div className="cd-dock-tabs" role="tablist">
          {(
            [
              ['live', 'Live'],
              ['music', audioSnapshot.playing ? 'Music ●' : 'Music'],
              ['timers', 'Timers'],
              ['props', `Props${activeProps.length ? ` (${activeProps.length})` : ''}`],
              ['actions', 'Actions'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={dockTab === id}
              className={`cd-dock-tab ${dockTab === id ? 'active' : ''}`}
              onClick={() => setDockTab(id)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="cd-dock-body">
          {dockTab === 'music' && (
            <MusicDockPanel
              library={audioLibrary}
              audioSettings={audioSettings}
              snapshot={audioSnapshot}
              onLibraryChange={onAudioLibraryChange}
              onUpdateAudioSettings={onUpdateAudioSettings}
              onNotify={onNotify}
            />
          )}

          {dockTab === 'live' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>
                <div className="right-panel-title" style={{ marginBottom: 6 }}>
                  Live Controls
                  {hasLiveContent && liveState.totalSlides > 0 && (
                    <span style={{ float: 'right', color: 'var(--text-secondary)' }}>
                      {(liveState.activeSlideIndex ?? 0) + 1} / {liveState.totalSlides}
                    </span>
                  )}
                </div>
                <div className="nav-controls-row">
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={!canPrevSlide}
                    onClick={onPrevSlide}
                  >
                    <ChevronLeft size={14} />
                    <span>Prev</span>
                  </button>
                  <button
                    type="button"
                    className="btn-accent"
                    disabled={!canNextSlide}
                    onClick={onNextSlide}
                  >
                    <span>Next</span>
                    <ChevronRight size={14} />
                  </button>
                </div>
              </div>

              {previewOutput && (
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  Look: <strong style={{ color: 'var(--accent)' }}>{activeLook.name}</strong> ·{' '}
                  {previewOutput.languages.map((c) => c.toUpperCase()).join(' + ') || 'Auto'}
                  {showChordsOnPreview ? ' · Chords ON' : ''}
                </div>
              )}

              <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 8 }}>
                <div className="right-panel-title" style={{ marginBottom: 6 }}>
                  Keyboard Shortcuts
                </div>
                <div className="shortcut-grid">
                  <span className="kbd">→ / ↓ / Space</span>
                  <span>Next slide</span>
                  <span className="kbd">← / ↑</span>
                  <span>Previous slide</span>
                  <span className="kbd">Esc</span>
                  <span>Clear lyric layer</span>
                </div>
              </div>
            </div>
          )}

          {dockTab === 'timers' && (
            <div className="cd-dock-list">
              <div className="cd-dock-section-label">Active Agenda</div>
              {activeAgenda ? (
                <div className={`cd-dock-timer-row ${activeAgenda.status === 'running' ? 'is-running' : ''}`}>
                  <div className="list-item-main">
                    <span className="list-item-title">{activeAgenda.name}</span>
                    <span className="cd-dock-timer-val">{formatDuration(activeAgenda.remainingSec)}</span>
                  </div>
                  <div className="row-wrap" style={{ gap: 2 }}>
                    <button
                      type="button"
                      className="btn-icon"
                      onClick={() =>
                        onUpdateStageTimers(
                          activeAgenda.status === 'running'
                            ? stageTimers.map((t) =>
                                t.id === activeAgenda.id ? pauseTimer(t, nowMs) : t,
                              )
                            : startOnlyAgendaTimer(stageTimers, activeAgenda.id, nowMs),
                        )
                      }
                      title={activeAgenda.status === 'running' ? 'Pause' : 'Start'}
                    >
                      {activeAgenda.status === 'running' ? <Pause size={13} /> : <Play size={13} />}
                    </button>
                    <button
                      type="button"
                      className="btn-icon"
                      onClick={() =>
                        onUpdateStageTimers(
                          stageTimers.map((t) => (t.id === activeAgenda.id ? resetTimer(t) : t)),
                        )
                      }
                      title="Reset"
                    >
                      <RotateCcw size={13} />
                    </button>
                  </div>
                </div>
              ) : (
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>No agenda timers</div>
              )}

              <div className="cd-dock-section-label" style={{ marginTop: 6 }}>General Countdowns</div>
              {generalTimers.map((t) => (
                <div key={t.id} className={`cd-dock-timer-row ${t.status === 'running' ? 'is-running' : ''}`}>
                  <div className="list-item-main">
                    <span className="list-item-title">{t.name}</span>
                    <span className="cd-dock-timer-val">{formatDuration(t.remainingSec)}</span>
                  </div>
                  <div className="row-wrap" style={{ gap: 2 }}>
                    <button
                      type="button"
                      className="btn-icon"
                      onClick={() =>
                        onUpdateGeneralTimers(
                          generalTimers.map((item) =>
                            item.id === t.id
                              ? item.status === 'running'
                                ? pauseTimer(item, nowMs)
                                : startTimer(item, nowMs)
                              : item,
                          ),
                        )
                      }
                      title={t.status === 'running' ? 'Pause' : 'Start'}
                    >
                      {t.status === 'running' ? <Pause size={13} /> : <Play size={13} />}
                    </button>
                    <button
                      type="button"
                      className="btn-icon"
                      onClick={() =>
                        onUpdateGeneralTimers(
                          generalTimers.map((item) => (item.id === t.id ? resetTimer(item) : item)),
                        )
                      }
                      title="Reset"
                    >
                      <RotateCcw size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {dockTab === 'props' && (
            <div className="cd-dock-list">
              <div className="row-wrap" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                <span className="cd-dock-section-label">Persistent Overlays</span>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ height: 22, fontSize: 10.5, padding: '0 7px' }}
                  onClick={startNewProp}
                >
                  <Plus size={11} />
                  <span>New</span>
                </button>
              </div>

              {editingProp ? (
                <div className="cd-prop-editor">
                  <input
                    className="input"
                    style={{ height: 26 }}
                    placeholder="Prop name"
                    value={editingProp.name}
                    onChange={(e) => setEditingProp({ ...editingProp, name: e.target.value })}
                  />
                  <input
                    className="input"
                    style={{ height: 26 }}
                    placeholder="Text (supports {{clock12}}, {{timer:...}})"
                    value={editingProp.text}
                    onChange={(e) => setEditingProp({ ...editingProp, text: e.target.value })}
                  />
                  <div className="row-wrap" style={{ gap: 6 }}>
                    <select
                      className="select"
                      style={{ flex: 1, height: 26, fontSize: 11 }}
                      value={editingProp.position}
                      onChange={(e) =>
                        setEditingProp({ ...editingProp, position: e.target.value as PropPosition })
                      }
                    >
                      {PROP_POSITIONS.map((p) => (
                        <option key={p.value} value={p.value}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                    <select
                      className="select"
                      aria-label="Auto-Clear"
                      title="Auto-Clear timer"
                      style={{ width: 92, height: 26, fontSize: 11 }}
                      value={editingProp.autoClearSec}
                      onChange={(e) =>
                        setEditingProp({ ...editingProp, autoClearSec: Number(e.target.value) })
                      }
                    >
                      <option value={0}>Manual</option>
                      <option value={5}>5s</option>
                      <option value={10}>10s</option>
                      <option value={15}>15s</option>
                      <option value={30}>30s</option>
                      <option value={60}>60s</option>
                    </select>
                    <input
                      type="color"
                      value={editingProp.bgColor}
                      onChange={(e) => setEditingProp({ ...editingProp, bgColor: e.target.value })}
                      title="Background color"
                      style={{ width: 26, height: 24, border: 'none', background: 'none' }}
                    />
                    <input
                      type="color"
                      value={editingProp.textColor}
                      onChange={(e) => setEditingProp({ ...editingProp, textColor: e.target.value })}
                      title="Text color"
                      style={{ width: 26, height: 24, border: 'none', background: 'none' }}
                    />
                  </div>
                  <div className="row-wrap" style={{ gap: 6 }}>
                    {(['AUDIENCE', 'STREAM', 'STAGE'] as OutputCategory[]).map((cat) => (
                      <label key={cat} className="cd-mini-check">
                        <input
                          type="checkbox"
                          checked={editingProp.targetCategories.includes(cat)}
                          onChange={() => {
                            const has = editingProp.targetCategories.includes(cat);
                            const next = has
                              ? editingProp.targetCategories.filter((c) => c !== cat)
                              : [...editingProp.targetCategories, cat];
                            if (next.length > 0) setEditingProp({ ...editingProp, targetCategories: next });
                          }}
                        />
                        <span>{cat[0] + cat.slice(1).toLowerCase()}</span>
                      </label>
                    ))}
                  </div>
                  <div className="row-wrap" style={{ justifyContent: 'space-between', marginTop: 2 }}>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ height: 24, fontSize: 11 }}
                      onClick={() => setEditingProp(null)}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="btn-accent"
                      style={{ height: 24, fontSize: 11 }}
                      disabled={!editingProp.name.trim()}
                      onClick={() => {
                        onSavePropItem(editingProp);
                        setEditingProp(null);
                      }}
                    >
                      Save Prop
                    </button>
                  </div>
                </div>
              ) : (
                propsList.map((prop) => {
                  const isLive = activeProps.some((p) => p.id === prop.id);
                  return (
                    <div key={prop.id} className={`cd-dock-prop-row ${isLive ? 'is-live' : ''}`}>
                      <button
                        type="button"
                        className="cd-dock-prop-toggle"
                        onClick={() => onTogglePropLive(prop)}
                        title={isLive ? 'Click to hide prop' : 'Click to show prop live'}
                      >
                        <span className={`dot ${isLive ? 'amber' : 'off'}`} />
                        <div className="list-item-main">
                          <span className="list-item-title">{prop.name}</span>
                          <span className="list-item-sub" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {interpolateTokens(prop.text, tokenContext)}
                          </span>
                        </div>
                      </button>
                      <button
                        type="button"
                        className="btn-icon"
                        onClick={() => setEditingProp({ ...prop, targetCategories: [...prop.targetCategories] })}
                        title="Edit prop"
                      >
                        <Pencil size={11} />
                      </button>
                      <button
                        type="button"
                        className="btn-icon"
                        onClick={() => onDeletePropItem(prop.id)}
                        title="Delete prop"
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {dockTab === 'actions' && (
            <div className="cd-dock-list">
              <div className="row-wrap" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                <span className="cd-dock-section-label">One-Click Macros</span>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ height: 22, fontSize: 10.5, padding: '0 7px' }}
                  onClick={onNewAction}
                >
                  <Plus size={11} />
                  <span>New</span>
                </button>
              </div>
              {actions.map((act) => (
                <div key={act.id} className="cd-dock-action-row">
                  <button
                    type="button"
                    className="cd-action-btn"
                    style={{ borderLeftColor: act.color }}
                    onClick={() => onRunAction(act)}
                    title={`Run ${act.name} (${act.steps.length} step${act.steps.length === 1 ? '' : 's'})`}
                  >
                    <span className="cd-action-dot" style={{ backgroundColor: act.color }} />
                    <span className="cd-action-name">{act.name}</span>
                    <span className="cd-action-steps">{act.steps.length}</span>
                  </button>
                  <button
                    type="button"
                    className="btn-icon"
                    onClick={() => onEditAction(act)}
                    title={`Edit ${act.name}`}
                  >
                    <Pencil size={11} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
