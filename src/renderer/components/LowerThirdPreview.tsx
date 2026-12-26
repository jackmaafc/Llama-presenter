import React, { useEffect, useRef, useState } from 'react';
import { parseChordLine, stripChords } from '@shared/chordpro';
import { getLanguageFontStack } from '@shared/defaults';
import type { StreamLivePayload } from '@shared/lowerThirds';
import { hexToRgba } from '@shared/messagesProps';

export interface LowerThirdPreviewProps {
  payload: StreamLivePayload;
  /** Render transparent checkerboard behind the overlay (default true). */
  checkerboard?: boolean;
  /** Compact embedded mode for RightOutputRail Stream preview tab (default false). */
  embedded?: boolean;
  /** Optional status label shown in top-left corner when not embedded. */
  badgeLabel?: string;
  className?: string;
}

const PROP_POSITIONS: Record<string, React.CSSProperties> = {
  'top-left': { top: '4%', left: '3%' },
  'top-right': { top: '4%', right: '3%' },
  'bottom-left': { bottom: '4%', left: '3%' },
  'bottom-right': { bottom: '4%', right: '3%' },
  center: { top: '50%', left: '50%', transform: 'translate(-50%, -50%)' },
  'bottom-bar': { bottom: 0, left: 0, right: 0, borderRadius: 0, textAlign: 'center' },
};

const MSG_POSITIONS: Record<string, React.CSSProperties> = {
  top: { top: '6%', left: '50%', transform: 'translateX(-50%)' },
  center: { top: '50%', left: '50%', transform: 'translate(-50%, -50%)' },
  bottom: { bottom: '7%', left: '50%', transform: 'translateX(-50%)' },
};

function resolveFontFamily(
  payloadLanguages: StreamLivePayload['languages'],
  langCode: string,
): string {
  const matched = payloadLanguages.find(
    (l) => l.code.toLowerCase() === langCode.toLowerCase(),
  );
  if (matched && matched.fontFamily.trim()) {
    return matched.fontFamily;
  }
  return getLanguageFontStack([], langCode);
}

/**
 * Pure-React live preview canvas for Broadcast Lower Thirds, Speaker Cards,
 * and Stream-targeted Messages & Props. Never uses innerHTML.
 */
export const LowerThirdPreview: React.FC<LowerThirdPreviewProps> = ({
  payload,
  checkerboard = true,
  embedded = false,
  badgeLabel,
  className = '',
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stageWidth, setStageWidth] = useState<number>(embedded ? 300 : 680);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const updateWidth = () => {
      const next = el.clientWidth;
      if (next > 0) {
        setStageWidth(next);
      }
    };
    updateWidth();

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const scale = Math.max(0.12, stageWidth / 1920);
  const { lowerThird, slide, activeSpeakerCard, messages, props, look } = payload;

  const bottomPx = Math.round(lowerThird.bottomMarginPx * scale);
  const sidePx = Math.round(lowerThird.sideMarginPx * scale);
  const primaryFontPx = Math.max(
    embedded ? 7 : 9,
    Math.round(34 * lowerThird.fontScale * scale),
  );
  const secondaryFontPx = Math.max(
    embedded ? 6 : 8,
    Math.round(28 * lowerThird.fontScale * scale),
  );
  const referenceFontPx = Math.max(
    embedded ? 6 : 8,
    Math.round(20 * lowerThird.fontScale * scale),
  );
  const chordFontPx = Math.max(
    embedded ? 5 : 7,
    Math.round(18 * lowerThird.fontScale * scale),
  );
  const plateRadiusPx = Math.round(lowerThird.plateRadius * scale);
  const padY = Math.max(embedded ? 3 : 6, Math.round(16 * scale));
  const padX = Math.max(embedded ? 6 : 10, Math.round(28 * scale));

  const showLyricBand =
    !payload.streamBlanked &&
    !payload.cleared &&
    lowerThird.enabled &&
    look.showLyrics &&
    slide !== null;

  const showSpeakerCard = !payload.streamBlanked && activeSpeakerCard !== null;
  const showChords = Boolean(lowerThird.showChords || look.showChords);

  // Resolve languages present on the slide matching Stream lowerThird.languages
  const slideLangs = slide
    ? (() => {
        const chosen = lowerThird.languages.filter((code) => {
          const text = slide.lyricsByLang[code];
          return typeof text === 'string' && text.trim().length > 0;
        });
        if (chosen.length > 0) return chosen;
        return Object.keys(slide.lyricsByLang)
          .filter((code) => (slide.lyricsByLang[code] || '').trim().length > 0)
          .slice(0, 1);
      })()
    : [];

  const hasVisibleSlideContent = showLyricBand && slideLangs.length > 0;

  // Band plate visual treatment
  const getBandPlateStyle = (): React.CSSProperties => {
    const isMinimal = lowerThird.bandStyle === 'minimal-shadow' || !lowerThird.plateEnabled;
    const baseShadow =
      '0 2px 10px rgba(0, 0, 0, 0.92), 0 0 3px rgba(0, 0, 0, 0.95)';

    if (isMinimal) {
      return {
        backgroundColor: 'transparent',
        border: 'none',
        borderRadius: 0,
        padding: `${Math.round(padY * 0.6)}px ${Math.round(padX * 0.5)}px`,
        textShadow: baseShadow,
      };
    }

    const bgRgba = hexToRgba(lowerThird.bgColor, lowerThird.plateOpacity);
    const backdropFilter = lowerThird.blurBackdrop ? 'blur(10px)' : undefined;

    switch (lowerThird.bandStyle) {
      case 'glass-pill':
        return {
          backgroundColor: bgRgba,
          backdropFilter,
          WebkitBackdropFilter: backdropFilter,
          border: '1px solid rgba(255, 255, 255, 0.22)',
          borderRadius: Math.max(plateRadiusPx, Math.round(999 * scale)),
          padding: `${padY}px ${Math.round(padX * 1.25)}px`,
          boxShadow: '0 8px 28px rgba(0, 0, 0, 0.45)',
        };
      case 'accent-left': {
        const stripePx = Math.max(2, Math.round(6 * scale));
        return {
          backgroundColor: bgRgba,
          backdropFilter,
          WebkitBackdropFilter: backdropFilter,
          border: '1px solid rgba(255, 255, 255, 0.1)',
          borderLeft: `${stripePx}px solid ${lowerThird.accentColor}`,
          borderRadius: `0 ${plateRadiusPx}px ${plateRadiusPx}px 0`,
          padding: `${padY}px ${padX}px`,
          boxShadow: '0 6px 22px rgba(0, 0, 0, 0.45)',
        };
      }
      case 'solid-strip': {
        const rulePx = Math.max(1, Math.round(3 * scale));
        return {
          backgroundColor: hexToRgba(lowerThird.bgColor, Math.max(0.92, lowerThird.plateOpacity)),
          backdropFilter,
          WebkitBackdropFilter: backdropFilter,
          borderTop: `${rulePx}px solid ${lowerThird.accentColor}`,
          borderRadius: Math.min(plateRadiusPx, Math.max(2, Math.round(4 * scale))),
          padding: `${padY}px ${padX}px`,
          boxShadow: '0 6px 20px rgba(0, 0, 0, 0.5)',
        };
      }
      case 'clean-bar':
      default:
        return {
          backgroundColor: bgRgba,
          backdropFilter,
          WebkitBackdropFilter: backdropFilter,
          border: '1px solid rgba(255, 255, 255, 0.12)',
          borderRadius: plateRadiusPx,
          padding: `${padY}px ${padX}px`,
          boxShadow: '0 6px 22px rgba(0, 0, 0, 0.42)',
        };
    }
  };

  const positionJustify: React.CSSProperties['justifyContent'] =
    lowerThird.position === 'bottom-left'
      ? 'flex-start'
      : lowerThird.position === 'bottom-right'
        ? 'flex-end'
        : 'center';

  const bandWidthStyle: React.CSSProperties =
    lowerThird.position === 'bottom-full'
      ? { width: '100%' }
      : { maxWidth: '100%', minWidth: embedded ? '42%' : '38%' };

  const transitionStyle: React.CSSProperties =
    lowerThird.transition === 'cut'
      ? {}
      : {
          transition: `opacity ${lowerThird.transitionMs}ms ease, transform ${lowerThird.transitionMs}ms ease`,
        };

  const backgroundStyle: React.CSSProperties = checkerboard
    ? {
        backgroundColor: '#1b1b20',
        backgroundImage:
          'linear-gradient(45deg, #24242a 25%, transparent 25%), ' +
          'linear-gradient(-45deg, #24242a 25%, transparent 25%), ' +
          'linear-gradient(45deg, transparent 75%, #24242a 75%), ' +
          'linear-gradient(-45deg, transparent 75%, #24242a 75%)',
        backgroundSize: embedded ? '14px 14px' : '22px 22px',
        backgroundPosition: embedded
          ? '0 0, 0 7px, 7px -7px, -7px 0'
          : '0 0, 0 11px, 11px -11px, -11px 0',
      }
    : {
        backgroundColor: 'transparent',
      };

  const speakerTitlePx = Math.max(
    embedded ? 7 : 10,
    Math.round(30 * scale),
  );
  const speakerSubPx = Math.max(
    embedded ? 6 : 8,
    Math.round(20 * scale),
  );

  const visibleMessages = !payload.streamBlanked && look.showMessages ? messages : [];
  const visibleProps = !payload.streamBlanked && look.showProps ? props : [];

  return (
    <div
      ref={stageRef}
      className={`cd-lt-preview-stage ${embedded ? 'is-embedded' : ''} ${checkerboard ? 'is-checkerboard' : ''} ${className}`.trim()}
      style={{
        position: 'relative',
        width: '100%',
        height: embedded ? '100%' : undefined,
        aspectRatio: embedded ? undefined : '16 / 9',
        overflow: 'hidden',
        borderRadius: embedded ? 0 : 'var(--radius-md)',
        border: embedded ? 'none' : '1px solid var(--border-strong)',
        pointerEvents: 'none',
        userSelect: 'none',
        ...backgroundStyle,
      }}
    >
      {/* Optional corner label */}
      {!embedded && badgeLabel && (
        <div
          className="cd-lt-preview-badge"
          style={{
            position: 'absolute',
            top: 8,
            left: 8,
            zIndex: 12,
            padding: '2px 8px',
            borderRadius: 4,
            backgroundColor: 'rgba(20, 20, 24, 0.82)',
            border: '1px solid var(--border-subtle)',
            color: 'var(--text-secondary)',
            fontSize: 10.5,
            fontWeight: 600,
          }}
        >
          {badgeLabel}
        </div>
      )}

      {/* Stream Blanked / Disabled notice */}
      {payload.streamBlanked ? (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: 'rgba(10, 10, 14, 0.65)',
            zIndex: 10,
          }}
        >
          <span
            style={{
              padding: embedded ? '2px 7px' : '5px 12px',
              borderRadius: 999,
              backgroundColor: 'rgba(25, 24, 24, 0.9)',
              border: '1px solid var(--accent-glow)',
              color: 'var(--accent)',
              fontSize: embedded ? 9.5 : 12,
              fontWeight: 700,
            }}
          >
            Stream Blanked
          </span>
        </div>
      ) : (
        <>
          {/* Stream-targeted Props layer */}
          {visibleProps.length > 0 && (
            <div
              className="cd-lt-props-layer"
              style={{ position: 'absolute', inset: 0, zIndex: 4 }}
            >
              {visibleProps.map((prop) => {
                const pos = PROP_POSITIONS[prop.position] || PROP_POSITIONS['bottom-right'];
                const fontPx = Math.max(
                  embedded ? 6 : 8,
                  Math.round(24 * prop.fontScale * scale),
                );
                return (
                  <div
                    key={prop.instanceId}
                    className="cd-lt-prop-pill"
                    style={{
                      position: 'absolute',
                      ...pos,
                      color: prop.textColor,
                      backgroundColor: hexToRgba(prop.bgColor, prop.bgOpacity),
                      fontSize: `${fontPx}px`,
                      fontWeight: 700,
                      lineHeight: 1.25,
                      borderRadius: prop.position === 'bottom-bar' ? 0 : Math.max(3, Math.round(8 * scale)),
                      padding: embedded
                        ? prop.position === 'bottom-bar' ? '2px 6px' : '2px 5px'
                        : prop.position === 'bottom-bar' ? '5px 12px' : '4px 9px',
                      maxWidth: prop.position === 'bottom-bar' ? '100%' : '76%',
                      boxShadow: '0 4px 12px rgba(0, 0, 0, 0.45)',
                    }}
                  >
                    {prop.text}
                  </div>
                );
              })}
            </div>
          )}

          {/* Stream-targeted Messages layer */}
          {visibleMessages.length > 0 && (
            <div
              className="cd-lt-messages-layer"
              style={{ position: 'absolute', inset: 0, zIndex: 5 }}
            >
              {visibleMessages.map((msg) => {
                const pos = MSG_POSITIONS[msg.position] || MSG_POSITIONS.bottom;
                const fontPx = Math.max(
                  embedded ? 7 : 9,
                  Math.round(28 * msg.fontScale * scale),
                );
                return (
                  <div
                    key={msg.instanceId}
                    className="cd-lt-message-banner"
                    style={{
                      position: 'absolute',
                      ...pos,
                      color: msg.textColor,
                      backgroundColor: hexToRgba(msg.bgColor, msg.bgOpacity),
                      fontSize: `${fontPx}px`,
                      fontWeight: 700,
                      lineHeight: 1.3,
                      textAlign: 'center',
                      borderRadius: Math.max(4, Math.round(10 * scale)),
                      padding: embedded ? '3px 8px' : '6px 14px',
                      maxWidth: '86%',
                      boxShadow: '0 6px 18px rgba(0, 0, 0, 0.5)',
                    }}
                  >
                    {msg.text}
                  </div>
                );
              })}
            </div>
          )}

          {/* Bottom safe-area stack: Speaker Card + Lower-Third Lyrics */}
          <div
            className="cd-lt-bottom-stack"
            style={{
              position: 'absolute',
              bottom: `${bottomPx}px`,
              left: `${sidePx}px`,
              right: `${sidePx}px`,
              zIndex: 6,
              display: 'flex',
              flexDirection: 'column',
              gap: `${Math.max(4, Math.round(12 * scale))}px`,
              ...transitionStyle,
            }}
          >
            {showSpeakerCard && activeSpeakerCard && (
              <div
                className="cd-lt-speaker-card"
                style={{
                  alignSelf:
                    lowerThird.position === 'bottom-right' ? 'flex-end' : 'flex-start',
                  display: 'flex',
                  alignItems: 'stretch',
                  maxWidth: '72%',
                  backgroundColor: hexToRgba(
                    lowerThird.bgColor,
                    Math.max(0.84, lowerThird.plateOpacity),
                  ),
                  backdropFilter: lowerThird.blurBackdrop ? 'blur(10px)' : undefined,
                  WebkitBackdropFilter: lowerThird.blurBackdrop ? 'blur(10px)' : undefined,
                  borderRadius: Math.max(3, Math.round(Math.min(lowerThird.plateRadius, 16) * scale)),
                  border: '1px solid rgba(255, 255, 255, 0.14)',
                  boxShadow: '0 6px 20px rgba(0, 0, 0, 0.5)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${Math.max(2, Math.round(7 * scale))}px`,
                    backgroundColor: activeSpeakerCard.accentColor,
                    flexShrink: 0,
                  }}
                />
                <div
                  style={{
                    padding: embedded ? '3px 7px' : `${Math.max(4, Math.round(10 * scale))}px ${Math.max(7, Math.round(18 * scale))}px`,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: `${Math.max(1, Math.round(2 * scale))}px`,
                  }}
                >
                  <div
                    style={{
                      color: lowerThird.textColor,
                      fontSize: `${speakerTitlePx}px`,
                      fontWeight: 700,
                      lineHeight: 1.2,
                      fontFamily: '"Noto Sans", sans-serif',
                    }}
                  >
                    {activeSpeakerCard.title}
                  </div>
                  {activeSpeakerCard.subtitle && (
                    <div
                      style={{
                        color: lowerThird.secondaryColor,
                        fontSize: `${speakerSubPx}px`,
                        fontWeight: 500,
                        lineHeight: 1.25,
                        fontFamily: '"Noto Sans", sans-serif',
                      }}
                    >
                      {activeSpeakerCard.subtitle}
                    </div>
                  )}
                </div>
              </div>
            )}

            {hasVisibleSlideContent && slide && (
              <div
                className={`cd-lt-band-row pos-${lowerThird.position}`}
                style={{
                  display: 'flex',
                  justifyContent: positionJustify,
                  width: '100%',
                }}
              >
                <div
                  className={`cd-lt-band band-${lowerThird.bandStyle}`}
                  style={{
                    ...bandWidthStyle,
                    ...getBandPlateStyle(),
                    textAlign: lowerThird.textAlign,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: `${Math.max(2, Math.round(6 * scale))}px`,
                  }}
                >
                  {slideLangs.map((langCode, langIdx) => {
                    const rawText = slide.lyricsByLang[langCode] || '';
                    const cleanedLines = (showChords ? rawText : stripChords(rawText))
                      .replace(/\r\n?/g, '\n')
                      .split('\n')
                      .slice(0, Math.max(1, lowerThird.maxLines));

                    const fontFamily = resolveFontFamily(payload.languages, langCode);
                    const fontSize = langIdx === 0 ? primaryFontPx : secondaryFontPx;
                    const color =
                      langIdx === 0 ? lowerThird.textColor : lowerThird.secondaryColor;

                    return (
                      <div
                        key={langCode}
                        className={`cd-lt-lang-block ${langIdx > 0 ? 'is-secondary' : 'is-primary'}`}
                        style={{
                          fontFamily,
                          fontSize: `${fontSize}px`,
                          fontWeight: langIdx === 0 ? 600 : 500,
                          lineHeight: 1.32,
                          color,
                        }}
                      >
                        {cleanedLines.map((line, lineIdx) => {
                          if (!showChords) {
                            return (
                              <div key={lineIdx} className="cd-lt-lyric-line">
                                {line || '\u00A0'}
                              </div>
                            );
                          }
                          const parsed = parseChordLine(line);
                          if (!parsed.hasChords) {
                            return (
                              <div key={lineIdx} className="cd-lt-lyric-line">
                                {line || '\u00A0'}
                              </div>
                            );
                          }
                          return (
                            <div
                              key={lineIdx}
                              className="cd-lt-chords-row"
                              style={{
                                display: 'flex',
                                flexWrap: 'wrap',
                                justifyContent:
                                  lowerThird.textAlign === 'left'
                                    ? 'flex-start'
                                    : lowerThird.textAlign === 'right'
                                      ? 'flex-end'
                                      : 'center',
                                alignItems: 'flex-end',
                                columnGap: `${Math.max(1, Math.round(3 * scale))}px`,
                              }}
                            >
                              {parsed.segments.map((seg, segIdx) => (
                                <span
                                  key={segIdx}
                                  style={{
                                    display: 'inline-flex',
                                    flexDirection: 'column',
                                    alignItems: 'flex-start',
                                  }}
                                >
                                  <span
                                    style={{
                                      fontSize: `${chordFontPx}px`,
                                      fontWeight: 700,
                                      lineHeight: 1.1,
                                      color: lowerThird.accentColor,
                                    }}
                                  >
                                    {seg.chord || '\u00A0'}
                                  </span>
                                  <span>{seg.text || (seg.chord ? ' ' : '\u00A0')}</span>
                                </span>
                              ))}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}

                  {lowerThird.showReference && slide.reference && (
                    <div
                      className="cd-lt-reference"
                      style={{
                        fontSize: `${referenceFontPx}px`,
                        fontWeight: 700,
                        color: lowerThird.referenceColor,
                        marginTop: `${Math.max(1, Math.round(2 * scale))}px`,
                        letterSpacing: '0.02em',
                      }}
                    >
                      {slide.reference}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Empty / disabled hint in non-embedded Broadcast preview */}
          {!embedded &&
            !hasVisibleSlideContent &&
            !showSpeakerCard &&
            visibleMessages.length === 0 &&
            visibleProps.length === 0 && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--text-muted)',
                  fontSize: 12,
                }}
              >
                {!lowerThird.enabled
                  ? 'Lower Thirds Disabled (Speaker Cards & Stream Overlays still active)'
                  : 'No live Stream slide — select a slide or switch preview to Sample'}
              </div>
            )}
        </>
      )}
    </div>
  );
};
