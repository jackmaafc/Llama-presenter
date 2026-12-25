import React, { useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_LANGUAGES } from '@shared/defaults';
import {
  BUILT_IN_TEMPLATES,
  resolveTemplateForSlide,
  type SlideTemplate,
} from '@shared/templates';
import {
  DEFAULT_LYRIC_TRANSITION,
  DEFAULT_MEDIA_TRANSITION,
  transitionToCssEasing,
  type TransitionSettings,
} from '@shared/transitions';
import type { AppSettings, LanguagePack, LiveState, OutputConfig, SongSlide } from '@shared/types';
import { BackgroundMediaLayer } from './components/BackgroundMediaLayer';
import { SlideTextView } from './components/SlideTextView';
import { getApi } from './utils/api';

function useQueryParams(): URLSearchParams {
  return useMemo(() => new URLSearchParams(window.location.search), []);
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

interface ForegroundSlideSnapshot {
  key: string;
  slide: SongSlide;
  template: SlideTemplate;
}

function renderSlideContent(
  snap: ForegroundSlideSnapshot,
  output: OutputConfig | null,
  languages: LanguagePack[],
  baseFontPx: number,
): React.ReactNode {
  const justifyContent =
    snap.template.verticalAlign === 'top'
      ? 'flex-start'
      : snap.template.verticalAlign === 'bottom'
        ? 'flex-end'
        : 'center';

  return (
    <div
      className="projector-fg-inner"
      style={{
        justifyContent,
        padding: `${snap.template.paddingY}vh ${snap.template.paddingX}vw`,
      }}
    >
      <SlideTextView
        lyricsByLang={snap.slide.lyricsByLang}
        languagesToShow={output?.languages || ['en']}
        allLanguages={languages}
        showChords={output?.showChords ?? false}
        align={snap.template.textAlign}
        mode="projector"
        baseFontSizePx={baseFontPx}
        reference={snap.slide.reference}
        template={snap.template}
      />
    </div>
  );
}

export const ProjectorWindow: React.FC = () => {
  const params = useQueryParams();
  const mode = params.get('mode') || 'output';
  const outputId = params.get('outputId') || 'audience';
  const isPreview = params.get('preview') === '1';

  const reducedMotion = usePrefersReducedMotion();
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [templates, setTemplates] = useState<SlideTemplate[]>(BUILT_IN_TEMPLATES);
  const [liveState, setLiveState] = useState<LiveState | null>(null);
  const [viewportHeight, setViewportHeight] = useState<number>(() => window.innerHeight);

  // Foreground double-buffer transition state
  const [activeFg, setActiveFg] = useState<ForegroundSlideSnapshot | null>(null);
  const [leavingFg, setLeavingFg] = useState<ForegroundSlideSnapshot | null>(null);
  const [fgAnimSeq, setFgAnimSeq] = useState(0);
  const fgTimerRef = useRef<number | null>(null);
  const prevFgKeyRef = useRef<string>('none');

  useEffect(() => {
    const onResize = () => setViewportHeight(window.innerHeight);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (mode !== 'output') return;
    const api = getApi();

    void api.getSettings().then((res) => {
      if (res.ok && res.data) setSettings(res.data);
    });
    void api.listTemplates().then((res) => {
      if (res.ok && res.data) setTemplates(res.data);
    });
    void api.getLiveState().then((res) => {
      if (res.ok && res.data) setLiveState(res.data);
    });

    const unsubLive = api.onLiveStateUpdated((next) => setLiveState(next));
    const unsubSettings = api.onSettingsUpdated((next) => setSettings(next));
    const unsubTemplates = api.onTemplatesUpdated((next) => setTemplates(next));

    return () => {
      unsubLive();
      unsubSettings();
      unsubTemplates();
    };
  }, [mode]);

  const output =
    settings?.outputs.find((o) => o.id === outputId) ||
    settings?.outputs[0] ||
    null;

  const languages = settings?.languages || DEFAULT_LANGUAGES;
  const shouldBlank = !output || !output.enabled || output.blanked;
  const hasSlide = Boolean(
    !shouldBlank &&
      liveState &&
      !liveState.cleared &&
      liveState.slide &&
      liveState.slide.type !== 'blank',
  );

  const resolvedTemplate = useMemo(
    () =>
      resolveTemplateForSlide({
        templates,
        songTemplateId: liveState?.songTemplateId,
        outputTemplateId: output?.templateId,
      }),
    [liveState?.songTemplateId, output?.templateId, templates],
  );

  const lyricTransition: TransitionSettings =
    liveState?.lyricTransition || settings?.defaultLyricTransition || DEFAULT_LYRIC_TRANSITION;
  const mediaTransition: TransitionSettings =
    liveState?.mediaTransition || settings?.defaultMediaTransition || DEFAULT_MEDIA_TRANSITION;

  const nextFg: ForegroundSlideSnapshot | null = useMemo(() => {
    if (!hasSlide || !liveState?.slide) return null;
    const lyricsSig = liveState.slide.lyricsByLang
      ? Object.keys(liveState.slide.lyricsByLang)
          .sort()
          .map((k) => `${k}=${liveState.slide!.lyricsByLang[k] || ''}`)
          .join('|')
      : '';
    // Deterministic compact hash over the full slide text + reference so >80-char slides never collide
    let hash = 2166136261;
    const sig = `${lyricsSig}#${liveState.slide.reference || ''}`;
    for (let i = 0; i < sig.length; i += 1) {
      hash ^= sig.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const key = `${liveState.songId || 'none'}:${liveState.slide.slideKey}:${(hash >>> 0).toString(36)}:${sig.length}`;
    return { key, slide: liveState.slide, template: resolvedTemplate };
  }, [hasSlide, liveState, resolvedTemplate]);

  useEffect(() => {
    const nextKey = nextFg?.key || 'none';
    if (nextKey === prevFgKeyRef.current) {
      // Update template/text in place without restarting animation when same slide stays live
      if (nextFg) setActiveFg(nextFg);
      return;
    }

    const prev = activeFg;
    prevFgKeyRef.current = nextKey;

    if (fgTimerRef.current) {
      window.clearTimeout(fgTimerRef.current);
      fgTimerRef.current = null;
    }

    const isCut = reducedMotion || lyricTransition.preset === 'cut';
    if (isCut) {
      setLeavingFg(null);
      setActiveFg(nextFg);
      return;
    }

    setLeavingFg(prev);
    setActiveFg(nextFg);
    setFgAnimSeq((s) => s + 1);
    const ms = Math.max(100, Math.min(2000, lyricTransition.durationMs || 280));
    fgTimerRef.current = window.setTimeout(() => {
      setLeavingFg(null);
      fgTimerRef.current = null;
    }, ms + 60);
  }, [activeFg, lyricTransition.durationMs, lyricTransition.preset, nextFg, reducedMotion]);

  useEffect(() => {
    return () => {
      if (fgTimerRef.current) window.clearTimeout(fgTimerRef.current);
    };
  }, []);

  if (mode === 'identify') {
    const idx = params.get('index') || '1';
    const label = params.get('label') || 'Display';
    const res = params.get('res') || '';
    const isPrimary = params.get('primary') === '1';

    return (
      <div
        className="identify-overlay"
        onClick={() => void getApi().dismissIdentifyScreens()}
        role="button"
        tabIndex={0}
      >
        <div className="identify-number">{idx}</div>
        <div className="identify-title">
          Screen {idx} — {label}
        </div>
        <div className="identify-sub">
          {res}
          {isPrimary ? ' · Primary Display' : ''} · Click anywhere to dismiss
        </div>
      </div>
    );
  }

  const baseFontPx = Math.round(
    Math.max(24, Math.min(72, viewportHeight * 0.058)) * (output?.fontScale ?? 1),
  );
  const isCut = reducedMotion || lyricTransition.preset === 'cut';
  const fgVars: React.CSSProperties = {
    ['--cd-tr-duration' as string]: isCut ? '0ms' : `${Math.max(100, Math.min(2000, lyricTransition.durationMs))}ms`,
    ['--cd-tr-easing' as string]: transitionToCssEasing(lyricTransition.easing),
  };

  return (
    <div
      className="projector-canvas"
      style={{
        backgroundColor: output?.backgroundColor || '#0D0D10',
      }}
    >
      {/* Layer 1: Independent Background Media (Gradients / Images / Videos) */}
      <BackgroundMediaLayer
        media={shouldBlank ? null : liveState?.backgroundMedia}
        transition={mediaTransition}
        forceMute={isPreview || output?.category === 'STAGE'}
        onMediaEnded={(ended) => {
          void getApi().notifyMediaEnded(ended.itemId, ended.revision);
        }}
      />

      {/* Layer 2: Independent Foreground Lyrics / Scripture */}
      <div className="projector-fg-layer" style={fgVars}>
        {leavingFg && !isCut && (
          <div
            key={`fg-leave-${leavingFg.key}-${fgAnimSeq}`}
            className={`cd-tr-slot cd-tr-leave cd-tr-${lyricTransition.preset}`}
          >
            {renderSlideContent(leavingFg, output, languages, baseFontPx)}
          </div>
        )}
        {activeFg && (
          <div
            key={`fg-enter-${activeFg.key}-${fgAnimSeq}`}
            className={`cd-tr-slot ${!isCut && fgAnimSeq > 0 ? `cd-tr-enter cd-tr-${lyricTransition.preset}` : ''}`}
          >
            {renderSlideContent(activeFg, output, languages, baseFontPx)}
          </div>
        )}
      </div>

      {isPreview && output && (
        <div className="projector-preview-chip">
          Preview · {output.name}
          {output.blanked ? ' (Blanked)' : ''}
        </div>
      )}
    </div>
  );
};
