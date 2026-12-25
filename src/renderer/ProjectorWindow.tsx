import React, { useEffect, useMemo, useState } from 'react';
import { DEFAULT_LANGUAGES } from '@shared/defaults';
import type { AppSettings, LiveState } from '@shared/types';
import { SlideTextView } from './components/SlideTextView';
import { getApi } from './utils/api';

function useQueryParams(): URLSearchParams {
  return useMemo(() => new URLSearchParams(window.location.search), []);
}

export const ProjectorWindow: React.FC = () => {
  const params = useQueryParams();
  const mode = params.get('mode') || 'output';
  const outputId = params.get('outputId') || 'audience';
  const isPreview = params.get('preview') === '1';

  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [liveState, setLiveState] = useState<LiveState | null>(null);
  const [viewportHeight, setViewportHeight] = useState<number>(() => window.innerHeight);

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
    void api.getLiveState().then((res) => {
      if (res.ok && res.data) setLiveState(res.data);
    });

    const unsubLive = api.onLiveStateUpdated((next) => setLiveState(next));
    const unsubSettings = api.onSettingsUpdated((next) => setSettings(next));

    return () => {
      unsubLive();
      unsubSettings();
    };
  }, [mode]);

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

  const output =
    settings?.outputs.find((o) => o.id === outputId) ||
    settings?.outputs[0] ||
    null;

  const languages = settings?.languages || DEFAULT_LANGUAGES;
  const shouldBlank = !output || !output.enabled || output.blanked;
  const hasSlide = Boolean(liveState && !liveState.cleared && liveState.slide && liveState.slide.type !== 'blank');
  const baseFontPx = Math.round(
    Math.max(24, Math.min(72, viewportHeight * 0.058)) * (output?.fontScale ?? 1),
  );

  return (
    <div
      className="projector-canvas"
      style={{
        backgroundColor: output?.backgroundColor || '#0D0D10',
      }}
    >
      {isPreview && output && (
        <div className="projector-preview-chip">
          Preview · {output.name}
          {output.blanked ? ' (Blanked)' : ''}
        </div>
      )}

      {!shouldBlank && hasSlide && liveState?.slide && (
        <SlideTextView
          lyricsByLang={liveState.slide.lyricsByLang}
          languagesToShow={output?.languages || ['en']}
          allLanguages={languages}
          showChords={output?.showChords ?? false}
          align={output?.textAlign ?? 'center'}
          mode="projector"
          baseFontSizePx={baseFontPx}
          reference={liveState.slide.reference}
        />
      )}
    </div>
  );
};
