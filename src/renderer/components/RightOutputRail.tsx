import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Eraser,
  ExternalLink,
  ImageOff,
  X,
} from 'lucide-react';
import { resolveTemplateForSlide, type SlideTemplate } from '@shared/templates';
import { DEFAULT_MEDIA_TRANSITION } from '@shared/transitions';
import type { LanguagePack, LiveState, OutputConfig } from '@shared/types';
import { BackgroundMediaLayer } from './BackgroundMediaLayer';
import { SlideTextView } from './SlideTextView';

interface RightOutputRailProps {
  outputs: OutputConfig[];
  openOutputIds: string[];
  previewOutputId: string;
  languages: LanguagePack[];
  templates: SlideTemplate[];
  liveState: LiveState;
  canPrevSlide: boolean;
  canNextSlide: boolean;
  onSelectPreviewOutput: (outputId: string) => void;
  onToggleBlankOutput: (outputId: string) => void;
  onOpenPreviewWindow: (outputId: string) => void;
  onClearLyrics: () => void;
  onClearMedia: () => void;
  onClearEverything: () => void;
  onPrevSlide: () => void;
  onNextSlide: () => void;
  onMediaEnded?: (itemId: string, revision: number) => void;
}

export const RightOutputRail: React.FC<RightOutputRailProps> = ({
  outputs,
  openOutputIds,
  previewOutputId,
  languages,
  templates,
  liveState,
  canPrevSlide,
  canNextSlide,
  onSelectPreviewOutput,
  onToggleBlankOutput,
  onOpenPreviewWindow,
  onClearLyrics,
  onClearMedia,
  onClearEverything,
  onPrevSlide,
  onNextSlide,
  onMediaEnded,
}) => {
  const previewOutput =
    outputs.find((o) => o.id === previewOutputId) || outputs[0] || null;
  const hasLiveContent = !liveState.cleared && liveState.slide !== null;
  const hasLiveMedia = Boolean(liveState.backgroundMedia);
  const isPreviewOpen = previewOutput ? openOutputIds.includes(previewOutput.id) : false;
  const resolvedTemplate = resolveTemplateForSlide({
    templates,
    songTemplateId: liveState.songTemplateId,
    outputTemplateId: previewOutput?.templateId,
  });
  const justifyContent =
    resolvedTemplate.verticalAlign === 'top'
      ? 'flex-start'
      : resolvedTemplate.verticalAlign === 'bottom'
        ? 'flex-end'
        : 'center';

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
              justifyContent,
              padding: `${(resolvedTemplate.paddingY * 9) / 16}% ${resolvedTemplate.paddingX}%`,
            }}
          >
            {previewOutput && previewOutput.enabled && !previewOutput.blanked && hasLiveMedia && (
              <BackgroundMediaLayer
                media={liveState.backgroundMedia}
                transition={liveState.mediaTransition || DEFAULT_MEDIA_TRANSITION}
                forceMute={true}
                onMediaEnded={(ended) => onMediaEnded?.(ended.itemId, ended.revision)}
              />
            )}

            {previewOutput && (
              <span className="mini-preview-badge" style={{ zIndex: 3 }}>
                {previewOutput.name}
                {previewOutput.blanked ? ' · Blanked' : ''}
              </span>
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
              {!previewOutput || !previewOutput.enabled ? (
                <span className="mini-preview-blank">Output Disabled</span>
              ) : previewOutput.blanked ? (
                <span className="mini-preview-blank">Screen Blanked</span>
              ) : !hasLiveContent || !liveState.slide ? (
                hasLiveMedia ? null : <span className="mini-preview-blank">No Live Slide</span>
              ) : liveState.slide.type === 'blank' ? (
                hasLiveMedia ? null : <span className="mini-preview-blank">Blank Slide</span>
              ) : (
                <SlideTextView
                  lyricsByLang={liveState.slide.lyricsByLang}
                  languagesToShow={previewOutput.languages}
                  allLanguages={languages}
                  showChords={previewOutput.showChords}
                  align={resolvedTemplate.textAlign}
                  mode="preview"
                  baseFontSizePx={Math.round(13 * previewOutput.fontScale)}
                  reference={liveState.slide.reference}
                  template={resolvedTemplate}
                />
              )}
            </div>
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

        {/* Dedicated vertical Clear strip */}
        <div className="clear-strip">
          <button
            type="button"
            className="clear-strip-btn"
            disabled={!hasLiveContent}
            onClick={onClearLyrics}
            title="Clear Lyric/Verse (Esc)"
          >
            <Eraser size={14} />
            <span>Lyric</span>
          </button>

          <button
            type="button"
            className="clear-strip-btn"
            disabled={!hasLiveMedia}
            onClick={onClearMedia}
            title="Clear background media independently of lyrics"
          >
            <ImageOff size={14} />
            <span>Media</span>
          </button>

          <button
            type="button"
            className="clear-strip-btn"
            disabled={!previewOutput}
            onClick={() => previewOutput && onOpenPreviewWindow(previewOutput.id)}
            title={`Open a separate Preview Window for ${previewOutput?.name || 'output'}`}
          >
            <ExternalLink size={14} />
            <span>{isPreviewOpen ? 'Focus' : 'Open'}</span>
          </button>

          <button
            type="button"
            className="clear-strip-btn clear-all"
            disabled={!hasLiveContent && !hasLiveMedia && outputs.every((o) => o.blanked)}
            onClick={onClearEverything}
            title="Clear Everything — clear lyrics, clear background media, and blank all active outputs"
          >
            <X size={16} />
            <span>Clear</span>
          </button>
        </div>
      </div>

      {/* Live Slide Transport */}
      <div className="right-panel-card">
        <div className="right-panel-title">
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
        {previewOutput && (
          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            Showing languages:{' '}
            <strong style={{ color: 'var(--text-secondary)' }}>
              {previewOutput.languages.length > 0
                ? previewOutput.languages.map((c) => c.toUpperCase()).join(' + ')
                : 'Auto'}
            </strong>
            {previewOutput.showChords ? ' · Chords ON' : ' · Chords OFF'}
          </div>
        )}
      </div>

      {/* Keyboard shortcuts */}
      <div className="right-panel-card">
        <div className="right-panel-title">Keyboard Shortcuts</div>
        <div className="shortcut-grid">
          <span className="kbd">→ / ↓ / Space</span>
          <span>Next slide</span>
          <span className="kbd">← / ↑</span>
          <span>Previous slide</span>
          <span className="kbd">Esc</span>
          <span>Clear lyric layer</span>
        </div>
      </div>
    </aside>
  );
};
