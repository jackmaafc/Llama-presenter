import React, { useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_LANGUAGES } from '@shared/defaults';
import { createDefaultStageConfig } from '@shared/stage';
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
import { StageMonitorCanvas } from './components/StageMonitorCanvas';
import { StageOverlays } from './components/StageOverlays';
import { TestPatternOverlay } from './components/TestPatternOverlay';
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
  showChords: boolean,
): React.ReactNode {
  const pm = snap.slide.presentationMeta;
  if (pm) {
    if (pm.backgroundMediaUrl) {
      return (
        <div
          className="projector-fg-inner"
          style={{
            backgroundColor: pm.backgroundColor || '#0D0D10',
            justifyContent: 'center',
            alignItems: 'center',
            padding: 0,
          }}
        >
          <img
            src={pm.backgroundMediaUrl}
            alt={pm.slideTitle || 'Presentation slide'}
            style={{ width: '100%', height: '100%', objectFit: 'contain' }}
          />
        </div>
      );
    }
    return (
      <div
        className="projector-fg-inner"
        style={{
          justifyContent: 'center',
          alignItems: 'center',
          textAlign: 'center',
          backgroundColor: pm.backgroundColor || '#14171F',
          color: pm.textColor || '#FDF7E8',
          padding: '6vh 8vw',
        }}
      >
        {pm.slideTitle && (
          <div
            style={{
              fontSize: Math.round(baseFontPx * 1.18),
              fontWeight: 800,
              lineHeight: 1.2,
              marginBottom: '2.5vh',
            }}
          >
            {pm.slideTitle}
          </div>
        )}
        {snap.slide.lyricsByLang?.en && (
          <div
            style={{
              fontSize: Math.round(baseFontPx * 0.72),
              lineHeight: 1.48,
              whiteSpace: 'pre-wrap',
              maxWidth: '82vw',
              opacity: 0.94,
            }}
          >
            {snap.slide.lyricsByLang.en}
          </div>
        )}
      </div>
    );
  }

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
        showChords={showChords}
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
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [flashing, setFlashing] = useState(false);

  // Track flashNonce transitions for Stage output amber flash
  const lastFlashNonceRef = useRef<number | null>(null);
  const flashTimerRef = useRef<number | null>(null);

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
    const interval = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [mode]);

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

  const studio = liveState?.studio;
  const stageConfig = studio?.stageConfig || createDefaultStageConfig();
  const activeLook = studio?.activeLook ?? null;
  const activeMessages = studio?.activeMessages ?? [];
  const activeProps = studio?.activeProps ?? [];
  const stageTimers = studio?.stageTimers ?? [];
  const generalTimers = studio?.generalTimers ?? [];
  const customVariables = studio?.customVariables ?? {};
  const activeTestPatterns = studio?.activeTestPatterns ?? {};

  const output =
    settings?.outputs.find((o) => o.id === outputId) ||
    settings?.outputs[0] ||
    null;

  // Trigger brief amber flash ring when flashNonce increments on Stage output
  useEffect(() => {
    const nonce = stageConfig.flashNonce ?? 0;
    if (lastFlashNonceRef.current === null) {
      lastFlashNonceRef.current = nonce;
      return;
    }
    if (nonce !== lastFlashNonceRef.current) {
      lastFlashNonceRef.current = nonce;
      if (output?.category === 'STAGE') {
        setFlashing(true);
        if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
        flashTimerRef.current = window.setTimeout(() => {
          setFlashing(false);
          flashTimerRef.current = null;
        }, 1200);
      }
    }
  }, [output?.category, stageConfig.flashNonce]);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    };
  }, []);

  const languages = settings?.languages || DEFAULT_LANGUAGES;
  const shouldBlank = !output || !output.enabled || output.blanked;
  const activePattern = output ? activeTestPatterns[output.id] : undefined;

  const lookAllowsMedia = activeLook ? activeLook.showMedia : true;
  const lookAllowsLyrics = activeLook ? activeLook.showLyrics : true;
  const lookAllowsMessages = activeLook ? activeLook.showMessages : true;
  const lookAllowsProps = activeLook ? activeLook.showProps : true;
  const effectiveShowChords = Boolean(
    output && (output.showChords || activeLook?.showChords),
  );

  const hasSlide = Boolean(
    !shouldBlank &&
      lookAllowsLyrics &&
      liveState &&
      !liveState.cleared &&
      liveState.slide &&
      liveState.slide.type !== 'blank',
  );

  const resolvedTemplate = useMemo(
    () =>
      resolveTemplateForSlide({
        templates,
        songTemplateId: activeLook?.templateId || liveState?.songTemplateId,
        outputTemplateId: output?.templateId,
      }),
    [activeLook?.templateId, liveState?.songTemplateId, output?.templateId, templates],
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

  const tokenContext = {
    nowMs,
    stageTimers,
    generalTimers,
    variables: customVariables,
  };

  const isDedicatedStage = output?.category === 'STAGE' && stageConfig.mode !== 'mirror';

  return (
    <div
      className={`projector-canvas ${flashing && output?.category === 'STAGE' ? 'cd-flash-ring' : ''}`}
      style={{
        backgroundColor: output?.backgroundColor || '#0D0D10',
      }}
    >
      {/* Highest Priority: Display Test Pattern Overlay */}
      {activePattern ? (
        <TestPatternOverlay
          pattern={activePattern}
          outputLabel={(output?.name || outputId).toUpperCase()}
        />
      ) : isDedicatedStage ? (
        /* Dedicated Stage Confidence Monitor (Normal or Timer on Stage mode) */
        shouldBlank ? null : (
          <StageMonitorCanvas
            slide={liveState?.slide ?? null}
            nextSlide={liveState?.nextSlide ?? null}
            cleared={liveState?.cleared ?? true}
            languagesToShow={output?.languages || ['en']}
            allLanguages={languages}
            stageConfig={stageConfig}
            stageTimers={stageTimers}
            nowMs={nowMs}
            showChords={Boolean(stageConfig.showChordsOnStage && (output?.showChords || activeLook?.showChords))}
            flashing={flashing}
          />
        )
      ) : (
        <>
          {/* Layer 1: Independent Background Media */}
          <BackgroundMediaLayer
            media={shouldBlank || !lookAllowsMedia ? null : liveState?.backgroundMedia}
            transition={mediaTransition}
            forceMute={isPreview || output?.category === 'STAGE'}
            audioDeviceId={settings?.audio?.mediaDeviceId}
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
                {renderSlideContent(leavingFg, output, languages, baseFontPx, effectiveShowChords)}
              </div>
            )}
            {activeFg && (
              <div
                key={`fg-enter-${activeFg.key}-${fgAnimSeq}`}
                className={`cd-tr-slot ${!isCut && fgAnimSeq > 0 ? `cd-tr-enter cd-tr-${lyricTransition.preset}` : ''}`}
              >
                {renderSlideContent(activeFg, output, languages, baseFontPx, effectiveShowChords)}
              </div>
            )}
          </div>

          {/* Layer 3: Messages & Props Overlays (Audience/Stream or Stage Mirror mode) */}
          {!shouldBlank && output && (
            <StageOverlays
              category={output.category}
              activeMessages={activeMessages}
              activeProps={activeProps}
              showMessages={lookAllowsMessages}
              showProps={lookAllowsProps}
              tokenContext={tokenContext}
            />
          )}
        </>
      )}

      {isPreview && output && (
        <div className="projector-preview-chip">
          Preview · {output.name}
          {output.blanked ? ' (Blanked)' : ''}
          {activePattern ? ` · Pattern` : ''}
        </div>
      )}
    </div>
  );
};
