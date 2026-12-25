import React, { useLayoutEffect, useRef, useState } from 'react';
import { parseChordLine, stripChords } from '@shared/chordpro';
import { getLanguageFontStack } from '@shared/defaults';
import { buildTemplateTextShadow, hexToRgba, type SlideTemplate } from '@shared/templates';
import type { LanguagePack } from '@shared/types';

interface SlideTextViewProps {
  lyricsByLang: Record<string, string>;
  languagesToShow: string[];
  allLanguages: LanguagePack[];
  showChords: boolean;
  align?: 'center' | 'left' | 'right';
  mode: 'card' | 'preview' | 'projector';
  baseFontSizePx?: number;
  /** Optional Scripture reference caption rendered cleanly below the verse text */
  reference?: string;
  /** Optional Phase 4 slide template styling */
  template?: SlideTemplate | null;
}

/**
 * Shared pure-React renderer for multilingual lyrics with optional inline chords.
 * Never uses innerHTML. Renders English, Tamil, Malayalam, and Hindi with bundled Noto fonts.
 */
export const SlideTextView: React.FC<SlideTextViewProps> = ({
  lyricsByLang,
  languagesToShow,
  allLanguages,
  showChords,
  align = 'center',
  mode,
  baseFontSizePx,
  reference,
  template,
}) => {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [fitRatio, setFitRatio] = useState(1);

  const activeLangs = languagesToShow.filter((code) => {
    const txt = lyricsByLang[code];
    return typeof txt === 'string' && txt.trim().length > 0;
  });

  // Fallback: if chosen output languages aren't present in this song, show first available language
  const finalLangs =
    activeLangs.length > 0
      ? activeLangs
      : Object.keys(lyricsByLang).filter((code) => lyricsByLang[code]?.trim()).slice(0, 1);

  const shouldAutoFit = mode === 'projector' || mode === 'preview';
  const effectiveAlign = template ? template.textAlign : align;
  const effectiveBasePx = baseFontSizePx
    ? baseFontSizePx * (template && mode !== 'card' ? template.fontSizeScale : 1)
    : undefined;
  const fitKey = `${mode}|${effectiveBasePx ?? ''}|${showChords}|${reference ?? ''}|${template?.id ?? ''}|${template?.fontSizeScale ?? ''}|${template?.lineHeight ?? ''}|${template?.plateEnabled ?? ''}|${template?.platePadding ?? ''}|${finalLangs.join(',')}|${finalLangs.map((c) => lyricsByLang[c] || '').join('\n')}`;

  // Reset ratio when content or target size changes, then shrink just enough to prevent clipping.
  useLayoutEffect(() => {
    if (!shouldAutoFit) return;
    setFitRatio(1);
  }, [shouldAutoFit, fitKey]);

  useLayoutEffect(() => {
    if (!shouldAutoFit) return;
    const el = wrapRef.current;
    const parent = el?.parentElement;
    if (!el || !parent) return;

    const measure = () => {
      const pcs = getComputedStyle(parent);
      const padY = (parseFloat(pcs.paddingTop) || 0) + (parseFloat(pcs.paddingBottom) || 0);
      const padX = (parseFloat(pcs.paddingLeft) || 0) + (parseFloat(pcs.paddingRight) || 0);
      const availH = Math.max(1, parent.clientHeight - padY);
      const availW = Math.max(1, parent.clientWidth - padX);
      const neededH = el.scrollHeight;
      const neededW = el.scrollWidth;
      const overH = neededH > availH ? availH / neededH : 1;
      const overW = neededW > availW ? availW / neededW : 1;
      const ratio = Math.min(overH, overW);
      if (ratio < 0.99) {
        setFitRatio((prev) => {
          const next = Math.max(0.28, Math.floor(prev * ratio * 94) / 100);
          return next < prev - 0.01 ? next : prev;
        });
      }
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(parent);
    return () => ro.disconnect();
  }, [shouldAutoFit, fitKey, fitRatio]);

  if (finalLangs.length === 0) {
    return null;
  }

  const isProjector = mode === 'projector';
  const isStyled = Boolean(template && mode !== 'card');
  const textShadow = isStyled && template ? buildTemplateTextShadow(template) : undefined;
  const plateStyle: React.CSSProperties | undefined =
    isStyled && template && template.plateEnabled
      ? {
          backgroundColor: hexToRgba(template.plateColor, template.plateOpacity),
          borderRadius: `${mode === 'preview' ? Math.max(4, Math.round(template.plateRadius * 0.35)) : template.plateRadius}px`,
          padding: `${mode === 'preview' ? Math.max(4, Math.round(template.platePadding * 0.3)) : template.platePadding}px`,
          width: 'fit-content',
          maxWidth: '100%',
          marginLeft: effectiveAlign === 'right' ? 'auto' : effectiveAlign === 'left' ? '0' : 'auto',
          marginRight: effectiveAlign === 'left' ? 'auto' : effectiveAlign === 'right' ? '0' : 'auto',
        }
      : undefined;

  const isSeparateBilingual = Boolean(isStyled && template?.bilingualLayout === 'separate' && finalLangs.length > 1);
  const textTransform = isStyled && template ? (template.textCase === 'normal' ? 'none' : template.textCase) : undefined;

  return (
    <div
      ref={wrapRef}
      className={isProjector ? 'projector-lyrics-wrap' : 'slide-text-stack'}
      style={{
        textAlign: effectiveAlign,
        ...(isSeparateBilingual ? { gap: mode === 'preview' ? '0.9em' : '1.4em' } : {}),
        ...plateStyle,
      }}
    >
      {finalLangs.map((langCode, langIdx) => {
        const raw = lyricsByLang[langCode] || '';
        const langFont = getLanguageFontStack(allLanguages, langCode);
        const fontFamily =
          isStyled && template && langCode === 'en'
            ? template.fontFamily
            : langFont;
        const scale =
          langIdx === 0
            ? 1
            : isStyled && template
              ? template.secondaryScale
              : mode === 'card'
                ? 0.88
                : 0.84;
        const sizeStyle = effectiveBasePx
          ? `${Math.max(mode === 'preview' ? 6 : 14, effectiveBasePx * scale * (shouldAutoFit ? fitRatio : 1)).toFixed(1)}px`
          : undefined;
        const lines = showChords ? raw.split('\n') : stripChords(raw).split('\n');

        return (
          <div
            key={langCode}
            className={
              isProjector
                ? 'projector-lang-block'
                : `slide-lang-block ${langIdx > 0 ? 'secondary' : ''}`
            }
            style={{
              fontFamily,
              fontSize: sizeStyle,
              fontWeight: isStyled && template ? template.fontWeight : undefined,
              textTransform,
              lineHeight: isStyled && template ? template.lineHeight : undefined,
              letterSpacing: isStyled && template ? `${template.letterSpacing}em` : undefined,
              color:
                isStyled && template
                  ? langIdx === 0
                    ? template.textColor
                    : template.secondaryColor
                  : langIdx === 0
                    ? '#FDF7E8'
                    : '#E7DEC8',
              textShadow: isStyled ? textShadow : undefined,
              ...(isSeparateBilingual && langIdx > 0
                ? {
                    paddingTop: mode === 'preview' ? '0.4em' : '0.8em',
                    borderTop: '1px solid rgba(253, 247, 232, 0.22)',
                  }
                : {}),
            }}
          >
            {lines.map((line, lineIdx) => {
              if (!showChords) {
                return (
                  <div
                    key={lineIdx}
                    className={isProjector ? 'projector-line' : 'slide-lyric-line'}
                    style={
                      isStyled && template
                        ? {
                            lineHeight: template.lineHeight,
                            textShadow,
                          }
                        : undefined
                    }
                  >
                    {line || '\u00A0'}
                  </div>
                );
              }
              const parsed = parseChordLine(line);
              if (!parsed.hasChords) {
                return (
                  <div
                    key={lineIdx}
                    className={isProjector ? 'projector-line' : 'slide-lyric-line'}
                    style={
                      isStyled && template
                        ? {
                            lineHeight: template.lineHeight,
                            textShadow,
                          }
                        : undefined
                    }
                  >
                    {line || '\u00A0'}
                  </div>
                );
              }
              return (
                <div
                  key={lineIdx}
                  className={
                    isProjector
                      ? `projector-chords-row ${effectiveAlign}`
                      : `chord-line-segments ${effectiveAlign === 'left' ? 'left' : effectiveAlign === 'right' ? 'right' : ''}`
                  }
                >
                  {parsed.segments.map((seg, segIdx) => (
                    <span key={segIdx} className={isProjector ? 'projector-chord-seg' : 'chord-seg'}>
                      <span className={isProjector ? 'projector-chord-label' : 'chord-label'}>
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
      {reference && (
        <div
          className={isProjector ? 'projector-scripture-ref' : 'slide-scripture-ref'}
          style={{
            fontSize: effectiveBasePx
              ? `${Math.max(mode === 'preview' ? 6 : 12, effectiveBasePx * 0.44 * (shouldAutoFit ? fitRatio : 1)).toFixed(1)}px`
              : undefined,
            color: isStyled && template ? template.referenceColor : undefined,
            textShadow: isStyled ? textShadow : undefined,
            textAlign: effectiveAlign,
          }}
        >
          {reference}
        </div>
      )}
    </div>
  );
};
