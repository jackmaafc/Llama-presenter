import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  MonitorCheck,
  Pencil,
  Play,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Square,
  Trash2,
  UserCheck,
} from 'lucide-react';
import type { AudienceLook } from '@shared/looksActions';
import {
  buildStreamLivePayload,
  createDefaultLowerThirdConfig,
  DEFAULT_STREAM_PORT,
  isSpeakerCardExpired,
  type ActiveSpeakerCardState,
  type LowerThirdBandStyle,
  type LowerThirdConfig,
  type LowerThirdPosition,
  type LowerThirdTransition,
  type NdiRuntimeStatus,
  type SpeakerCardItem,
  type StreamServerSettings,
} from '@shared/lowerThirds';
import type { ActiveMessageState, ActivePropState } from '@shared/messagesProps';
import { createDefaultStageConfig, type StageTimer } from '@shared/stage';
import type {
  AppSettings,
  LiveState,
  StreamServerStatus,
} from '@shared/types';
import { formatDateTime } from '../utils/api';
import { LowerThirdPreview } from './LowerThirdPreview';

export type BroadcastTab = 'lower-thirds' | 'stream-links' | 'ndi';

type PreviewSourceMode = 'live' | 'sample-song' | 'sample-scripture';

export interface BroadcastViewProps {
  initialTab?: BroadcastTab;
  settings: AppSettings;
  liveState: LiveState;
  activeLook: AudienceLook;
  activeSpeakerCard: ActiveSpeakerCardState | null;
  activeMessages: ActiveMessageState[];
  activeProps: ActivePropState[];
  stageTimers: StageTimer[];
  generalTimers: StageTimer[];
  customVariables: Record<string, string>;
  streamStatus: StreamServerStatus;
  ndiStatus: NdiRuntimeStatus | null;
  nowMs: number;
  onUpdateLowerThird: (next: LowerThirdConfig) => void;
  onToggleStreamLanguage: (langCode: string) => void;
  onUpdateSpeakerCards: (next: SpeakerCardItem[]) => void;
  onShowSpeakerCard: (card: SpeakerCardItem) => void;
  onHideSpeakerCard: () => void;
  onSaveStreamServerSettings: (patch: Partial<StreamServerSettings>) => void;
  onStartStreamServer: (host: string, port: number) => Promise<void>;
  onStopStreamServer: () => Promise<void>;
  onRefreshStreamToken: () => Promise<void>;
  onOpenStreamPreview: () => Promise<void>;
  onRefreshStreamStatus: () => Promise<void>;
  onRefreshNdiStatus: () => Promise<void>;
}

const BAND_STYLES: Array<{ value: LowerThirdBandStyle; label: string }> = [
  { value: 'clean-bar', label: 'Clean Bar' },
  { value: 'glass-pill', label: 'Glass Pill' },
  { value: 'accent-left', label: 'Accent Left' },
  { value: 'solid-strip', label: 'Solid Strip' },
  { value: 'minimal-shadow', label: 'Minimal Shadow' },
];

const POSITIONS: Array<{ value: LowerThirdPosition; label: string }> = [
  { value: 'bottom-center', label: 'Bottom Center' },
  { value: 'bottom-left', label: 'Bottom Left' },
  { value: 'bottom-right', label: 'Bottom Right' },
  { value: 'bottom-full', label: 'Bottom Full Width' },
];

const TRANSITIONS: Array<{ value: LowerThirdTransition; label: string }> = [
  { value: 'fade', label: 'Fade' },
  { value: 'cut', label: 'Cut' },
  { value: 'slide-up', label: 'Slide Up' },
];

const SPEAKER_DISMISS_PRESETS = [0, 5, 8, 10, 15, 30, 60] as const;

const SAMPLE_SONG_LIVE_STATE: LiveState = {
  songId: 'sample-amazing-grace',
  songTitle: 'Amazing Grace',
  playlistId: null,
  playlistItemId: null,
  activeSlideIndex: 0,
  totalSlides: 1,
  slide: {
    slideKey: 'sample:v1',
    index: 0,
    sectionId: 'v1',
    type: 'verse',
    label: 'Verse 1',
    lyricsByLang: {
      en: '[G]Amazing grace, how [C]sweet the [G]sound\nThat saved a wretch like [D]me',
      ta: 'அதிசய கிருபை எவ்வளவு இனிமை\nஎன்னைப் போன்ற பாவியை இரட்சித்ததே',
      ml: 'അത്ഭുത കൃപ എത്ര മധുരം\nഎന്നെപ്പോലുള്ള പാപിയെ രക്ഷിച്ചു',
      hi: 'अद्भुत अनुग्रह कितना मधुर है\nजिसने मुझ जैसे पापी को बचाया',
    },
  },
  cleared: false,
  updatedAt: 0,
};

const SAMPLE_SCRIPTURE_LIVE_STATE: LiveState = {
  songId: null,
  songTitle: 'John 3:16',
  playlistId: null,
  playlistItemId: null,
  activeSlideIndex: 0,
  totalSlides: 1,
  slide: {
    slideKey: 'scripture:john-3-16',
    index: 0,
    sectionId: 'scripture-1',
    type: 'verse',
    label: 'Scripture',
    reference: 'John 3:16 (KJV Sample)',
    lyricsByLang: {
      en: 'For God so loved the world, that he gave his only begotten Son,\nthat whosoever believeth in him should not perish, but have everlasting life.',
      ta: 'தேவன், தம்முடைய ஒரேபேறான குமாரனை விசுவாசிக்கிறவன் எவனோ அவன் கெட்டுப்போகாமல் நித்திய ஜீவனை அடையும்படிக்கு, அவரைத் தந்தருளி, இவ்வளவாய் உலகத்தில் அன்புகூர்ந்தார்.',
      ml: 'തന്റെ ഏകജാതനായ പുത്രനിൽ വിശ്വസിക്കുന്ന ഏവനും നശിച്ചുപോകാതെ നിത്യജീവൻ പ്രാപിക്കേണ്ടതിന്നു ദൈവം അവനെ നൽകുവാൻ തക്കവണ്ണം ലോകത്തെ സ്നേഹിച്ചു.',
      hi: 'क्योंकि परमेश्वर ने जगत से ऐसा प्रेम रखा कि उस ने अपना एकलौता पुत्र दे दिया, ताकि जो कोई उस पर विश्वास करे, वह नाश न हो, परन्तु अनन्त जीवन पाए।',
    },
  },
  cleared: false,
  updatedAt: 0,
};

function formatPlatformName(platform: string): string {
  switch (platform) {
    case 'win32':
      return 'Windows';
    case 'darwin':
      return 'macOS';
    case 'linux':
      return 'Linux';
    default:
      return platform || 'Desktop';
  }
}

export const BroadcastView: React.FC<BroadcastViewProps> = ({
  initialTab = 'lower-thirds',
  settings,
  liveState,
  activeLook,
  activeSpeakerCard,
  activeMessages,
  activeProps,
  stageTimers,
  generalTimers,
  customVariables,
  streamStatus,
  ndiStatus,
  nowMs,
  onUpdateLowerThird,
  onToggleStreamLanguage,
  onUpdateSpeakerCards,
  onShowSpeakerCard,
  onHideSpeakerCard,
  onSaveStreamServerSettings,
  onStartStreamServer,
  onStopStreamServer,
  onRefreshStreamToken,
  onOpenStreamPreview,
  onRefreshStreamStatus,
  onRefreshNdiStatus,
}) => {
  const [tab, setTab] = useState<BroadcastTab>(initialTab);
  const [previewMode, setPreviewMode] = useState<PreviewSourceMode>('live');
  const [checkerboard, setCheckerboard] = useState<boolean>(true);

  // Speaker card editor state
  const speakerCards = settings.speakerCards ?? [];
  const [editingCard, setEditingCard] = useState<SpeakerCardItem | null>(null);
  const [isNewCard, setIsNewCard] = useState<boolean>(false);

  // Stream server controls state
  const configuredHost = settings.streamServer?.host || streamStatus.host || '127.0.0.1';
  const configuredPort = settings.streamServer?.port || streamStatus.port || DEFAULT_STREAM_PORT;
  const [hostInput, setHostInput] = useState<string>(configuredHost);
  const [portInput, setPortInput] = useState<string>(String(configuredPort));
  const [busy, setBusy] = useState<boolean>(false);
  const [copiedKey, setCopiedKey] = useState<'lower3rd' | 'stream' | 'notoken' | null>(null);
  const [tokenRotatedNotice, setTokenRotatedNotice] = useState<boolean>(false);

  useEffect(() => {
    setHostInput(configuredHost);
  }, [configuredHost]);

  useEffect(() => {
    setPortInput(String(configuredPort));
  }, [configuredPort]);

  const lowerThird = useMemo(
    () => settings.lowerThird ?? createDefaultLowerThirdConfig(),
    [settings.lowerThird],
  );

  const liveSpeakerActive =
    activeSpeakerCard && !isSpeakerCardExpired(activeSpeakerCard, nowMs)
      ? activeSpeakerCard
      : null;

  const liveSpeakerRemainingSec = liveSpeakerActive?.expiresAtMs
    ? Math.max(0, Math.ceil((liveSpeakerActive.expiresAtMs - nowMs) / 1000))
    : null;

  const previewLiveState: LiveState = useMemo(() => {
    const studioSnapshot = {
      activeLook,
      activeMessages,
      activeProps,
      stageTimers,
      generalTimers,
      customVariables,
      stageConfig: liveState.studio?.stageConfig ?? createDefaultStageConfig(),
      activeTestPatterns: liveState.studio?.activeTestPatterns ?? {},
    };

    if (previewMode === 'sample-song') {
      return { ...SAMPLE_SONG_LIVE_STATE, studio: studioSnapshot };
    }
    if (previewMode === 'sample-scripture') {
      return { ...SAMPLE_SCRIPTURE_LIVE_STATE, studio: studioSnapshot };
    }
    return {
      ...liveState,
      studio: studioSnapshot,
    };
  }, [
    activeLook,
    activeMessages,
    activeProps,
    customVariables,
    generalTimers,
    liveState,
    previewMode,
    stageTimers,
  ]);

  const previewPayload = useMemo(
    () =>
      buildStreamLivePayload({
        liveState: previewLiveState,
        settings,
        activeSpeakerCard: liveSpeakerActive,
        nowMs,
      }),
    [liveSpeakerActive, nowMs, previewLiveState, settings],
  );

  const patchLowerThird = (patch: Partial<LowerThirdConfig>) => {
    onUpdateLowerThird({
      ...lowerThird,
      ...patch,
      languages: patch.languages ? [...patch.languages] : [...lowerThird.languages],
    });
  };

  const handleResetLowerThirdDefaults = () => {
    const defaults = createDefaultLowerThirdConfig();
    onUpdateLowerThird({
      ...defaults,
      languages: [...lowerThird.languages],
    });
  };

  const handleStartNewCard = () => {
    setEditingCard({
      id: `spk-${Date.now().toString(36)}`,
      title: '',
      subtitle: '',
      accentColor: '#FCDF50',
      autoDismissSec: 8,
    });
    setIsNewCard(true);
  };

  const handleEditCard = (card: SpeakerCardItem) => {
    setEditingCard({ ...card });
    setIsNewCard(false);
  };

  const handleSaveCard = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCard) return;
    const cleanTitle = editingCard.title.trim().slice(0, 100);
    if (!cleanTitle) return;
    const normalized: SpeakerCardItem = {
      ...editingCard,
      title: cleanTitle,
      subtitle: editingCard.subtitle.trim().slice(0, 160),
    };
    if (isNewCard) {
      onUpdateSpeakerCards([...speakerCards, normalized]);
    } else {
      onUpdateSpeakerCards(
        speakerCards.map((c) => (c.id === normalized.id ? normalized : c)),
      );
    }
    setEditingCard(null);
    setIsNewCard(false);
  };

  const handleDeleteCard = (cardId: string) => {
    if (liveSpeakerActive?.id === cardId) {
      onHideSpeakerCard();
    }
    onUpdateSpeakerCards(speakerCards.filter((c) => c.id !== cardId));
    if (editingCard?.id === cardId) {
      setEditingCard(null);
      setIsNewCard(false);
    }
  };

  const parseValidPort = (): number => {
    const n = Number(portInput.trim());
    if (Number.isInteger(n) && n >= 1024 && n <= 65535) return n;
    return DEFAULT_STREAM_PORT;
  };

  const serverConfigDirty =
    hostInput !== streamStatus.host || parseValidPort() !== streamStatus.port;

  const handleToggleServer = async () => {
    setBusy(true);
    try {
      if (streamStatus.running) {
        await onStopStreamServer();
      } else {
        const port = parseValidPort();
        setPortInput(String(port));
        onSaveStreamServerSettings({ host: hostInput, port });
        await onStartStreamServer(hostInput, port);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleApplyServerHostPort = async () => {
    const port = parseValidPort();
    setPortInput(String(port));
    setBusy(true);
    try {
      onSaveStreamServerSettings({ host: hostInput, port });
      if (streamStatus.running) {
        await onStartStreamServer(hostInput, port);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = async (key: 'lower3rd' | 'stream' | 'notoken', value: string | null) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      // Clipboard write unavailable in headless environments
    }
  };

  const handleRotateToken = async () => {
    if (
      !window.confirm(
        'Generate a new Stream Token? Existing OBS / vMix Browser Source URLs using the old token will disconnect immediately until updated.',
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      await onRefreshStreamToken();
      setTokenRotatedNotice(true);
      window.setTimeout(() => setTokenRotatedNotice(false), 5000);
    } finally {
      setBusy(false);
    }
  };

  const streamOutput = settings.outputs.find((o) => o.category === 'STREAM');

  return (
    <section className="cd-workspace-pane cd-broadcast-pane" aria-label="Broadcast and Lower Thirds">
      {/* Workspace Header */}
      <div className="cd-workspace-header cd-broadcast-header">
        <div className="row-wrap" style={{ gap: 10 }}>
          <h2 className="cd-workspace-title">Broadcast &amp; Lower Thirds</h2>
          <span className="live-status-pill" title="OBS / vMix / Ecamm Browser Source Server">
            <span className={`dot ${streamStatus.running ? 'green' : 'off'}`} />
            <span>
              {streamStatus.running
                ? `Stream Server · ${streamStatus.connectedClients} viewer${streamStatus.connectedClients === 1 ? '' : 's'}`
                : 'Stream Server Stopped'}
            </span>
          </span>
          <span className="cd-mode-chip">Look: {activeLook.name}</span>
          {streamOutput?.blanked && (
            <span className="live-status-pill" style={{ borderColor: 'var(--accent-glow)', color: 'var(--accent)' }}>
              <span className="dot amber" />
              <span>Stream Output Blanked</span>
            </span>
          )}
        </div>

        <div className="cd-broadcast-tabs" role="tablist" aria-label="Broadcast sections">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'lower-thirds'}
            className={`nav-pill ${tab === 'lower-thirds' ? 'active' : ''}`}
            onClick={() => setTab('lower-thirds')}
          >
            Lower Thirds &amp; Speaker Cards
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'stream-links'}
            className={`nav-pill ${tab === 'stream-links' ? 'active' : ''}`}
            onClick={() => setTab('stream-links')}
          >
            Stream Links (OBS / vMix / Ecamm)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'ndi'}
            className={`nav-pill ${tab === 'ndi' ? 'active' : ''}`}
            onClick={() => setTab('ndi')}
          >
            NDI Status &amp; Readiness
          </button>
        </div>
      </div>

      {/* Scrollable Tab Content */}
      <div className="cd-broadcast-scroll">
        {tab === 'lower-thirds' && (
          <div className="cd-broadcast-lt-workspace">
            {/* Live Preview Card */}
            <div className="card-box cd-broadcast-preview-card">
              <div className="row-wrap" style={{ justifyContent: 'space-between', gap: 8 }}>
                <div className="row-wrap" style={{ gap: 8 }}>
                  <span className="rail-section-label">OBS Transparent Lower-Third Preview</span>
                  <span className="cd-mini-tag accent">
                    {lowerThird.languages.map((c) => c.toUpperCase()).join(' + ')}
                  </span>
                </div>

                <div className="row-wrap" style={{ gap: 6 }}>
                  <div className="cd-broadcast-seg-group" role="group" aria-label="Preview source">
                    {(
                      [
                        ['live', 'Live Output'],
                        ['sample-song', 'Sample Song'],
                        ['sample-scripture', 'Sample Scripture'],
                      ] as const
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        className={`btn-secondary ${previewMode === mode ? 'is-toggled' : ''}`}
                        style={{ height: 26, fontSize: 11, padding: '0 8px' }}
                        onClick={() => setPreviewMode(mode)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    className={`btn-secondary ${checkerboard ? 'is-toggled' : ''}`}
                    style={{ height: 26, fontSize: 11, padding: '0 8px' }}
                    onClick={() => setCheckerboard((v) => !v)}
                    title="Toggle transparent checkerboard vs dark studio backdrop"
                  >
                    {checkerboard ? 'Transparent Grid' : 'Dark Frame'}
                  </button>
                </div>
              </div>

              <div className="cd-broadcast-preview-frame">
                <LowerThirdPreview
                  payload={previewPayload}
                  checkerboard={checkerboard}
                  badgeLabel={
                    previewMode === 'live'
                      ? 'LIVE STREAM PREVIEW'
                      : previewMode === 'sample-song'
                        ? 'SAMPLE SONG PREVIEW'
                        : 'SAMPLE SCRIPTURE PREVIEW'
                  }
                />
              </div>
            </div>

            {/* Lower-Third Configuration + Speaker Cards Grid */}
            <div className="cd-broadcast-lt-grid">
              {/* Column 1: Geometry, Band Style & Transitions */}
              <div className="card-box cd-broadcast-card">
                <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
                  <span className="rail-section-label">Layout, Band Style &amp; Transitions</span>
                  <div className="row-wrap" style={{ gap: 8 }}>
                    <label className="cd-mini-check" style={{ fontSize: 12, color: 'var(--text-primary)' }}>
                      <input
                        type="checkbox"
                        checked={lowerThird.enabled}
                        onChange={(e) => patchLowerThird({ enabled: e.target.checked })}
                      />
                      <span>Enable Lower Thirds</span>
                    </label>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ height: 24, fontSize: 11, padding: '0 8px' }}
                      onClick={handleResetLowerThirdDefaults}
                      title="Reset lower-third styling to defaults"
                    >
                      <RotateCcw size={11} />
                      <span>Reset</span>
                    </button>
                  </div>
                </div>

                <div className="form-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
                  <div className="field">
                    <label htmlFor="lt-band-style">Band Style</label>
                    <select
                      id="lt-band-style"
                      className="select"
                      value={lowerThird.bandStyle}
                      onChange={(e) =>
                        patchLowerThird({ bandStyle: e.target.value as LowerThirdBandStyle })
                      }
                    >
                      {BAND_STYLES.map((s) => (
                        <option key={s.value} value={s.value}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="field">
                    <label htmlFor="lt-position">Position</label>
                    <select
                      id="lt-position"
                      className="select"
                      value={lowerThird.position}
                      onChange={(e) =>
                        patchLowerThird({ position: e.target.value as LowerThirdPosition })
                      }
                    >
                      {POSITIONS.map((p) => (
                        <option key={p.value} value={p.value}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="field">
                    <label htmlFor="lt-bottom-margin">
                      Bottom Margin ({lowerThird.bottomMarginPx} px)
                    </label>
                    <input
                      id="lt-bottom-margin"
                      type="range"
                      min={0}
                      max={240}
                      step={2}
                      value={lowerThird.bottomMarginPx}
                      onChange={(e) =>
                        patchLowerThird({ bottomMarginPx: Number(e.target.value) })
                      }
                    />
                  </div>

                  <div className="field">
                    <label htmlFor="lt-side-margin">
                      Side Margin ({lowerThird.sideMarginPx} px)
                    </label>
                    <input
                      id="lt-side-margin"
                      type="range"
                      min={0}
                      max={240}
                      step={2}
                      value={lowerThird.sideMarginPx}
                      onChange={(e) =>
                        patchLowerThird({ sideMarginPx: Number(e.target.value) })
                      }
                    />
                  </div>

                  <div className="field">
                    <label htmlFor="lt-font-scale">
                      Font Scale ({lowerThird.fontScale.toFixed(2)}×)
                    </label>
                    <input
                      id="lt-font-scale"
                      type="range"
                      min={0.6}
                      max={1.8}
                      step={0.05}
                      value={lowerThird.fontScale}
                      onChange={(e) =>
                        patchLowerThird({ fontScale: Number(e.target.value) })
                      }
                    />
                  </div>

                  <div className="field">
                    <label htmlFor="lt-max-lines">Max Lines per Language ({lowerThird.maxLines})</label>
                    <select
                      id="lt-max-lines"
                      className="select"
                      value={lowerThird.maxLines}
                      onChange={(e) =>
                        patchLowerThird({ maxLines: Number(e.target.value) })
                      }
                    >
                      {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                        <option key={n} value={n}>
                          {n} {n === 1 ? 'line' : 'lines'}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="field">
                    <label htmlFor="lt-transition">Transition</label>
                    <select
                      id="lt-transition"
                      className="select"
                      value={lowerThird.transition}
                      onChange={(e) =>
                        patchLowerThird({ transition: e.target.value as LowerThirdTransition })
                      }
                    >
                      {TRANSITIONS.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="field">
                    <label htmlFor="lt-transition-ms">
                      Transition Duration ({lowerThird.transitionMs} ms)
                    </label>
                    <input
                      id="lt-transition-ms"
                      type="range"
                      min={0}
                      max={1500}
                      step={20}
                      disabled={lowerThird.transition === 'cut'}
                      value={lowerThird.transitionMs}
                      onChange={(e) =>
                        patchLowerThird({ transitionMs: Number(e.target.value) })
                      }
                    />
                  </div>
                </div>

                <div className="row-wrap" style={{ justifyContent: 'space-between', gap: 10, paddingTop: 4 }}>
                  <div className="field" style={{ gap: 4 }}>
                    <label>Text Alignment</label>
                    <div className="row-wrap" style={{ gap: 4 }}>
                      {(['left', 'center', 'right'] as const).map((align) => (
                        <button
                          key={align}
                          type="button"
                          className={`btn-secondary ${lowerThird.textAlign === align ? 'is-toggled' : ''}`}
                          style={{ height: 26, fontSize: 11, padding: '0 10px', textTransform: 'capitalize' }}
                          onClick={() => patchLowerThird({ textAlign: align })}
                        >
                          {align}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="row-wrap" style={{ gap: 14, paddingTop: 14 }}>
                    <label className="cd-mini-check">
                      <input
                        type="checkbox"
                        checked={lowerThird.showReference}
                        onChange={(e) => patchLowerThird({ showReference: e.target.checked })}
                      />
                      <span>Show Reference</span>
                    </label>
                    <label className="cd-mini-check">
                      <input
                        type="checkbox"
                        checked={lowerThird.showChords}
                        onChange={(e) => patchLowerThird({ showChords: e.target.checked })}
                      />
                      <span>Show Chords</span>
                    </label>
                  </div>
                </div>
              </div>

              {/* Column 2: Languages, Colors & Plate */}
              <div className="card-box cd-broadcast-card">
                <span className="rail-section-label">Stream Languages (Synced with STR Output)</span>
                <div className="cd-broadcast-lang-pills">
                  {settings.languages.map((lang) => {
                    const active = lowerThird.languages.includes(lang.code);
                    const isLastActive = active && lowerThird.languages.length <= 1;
                    return (
                      <button
                        key={lang.code}
                        type="button"
                        className={`btn-secondary cd-broadcast-lang-btn ${active ? 'is-toggled' : ''}`}
                        disabled={isLastActive}
                        title={
                          isLastActive
                            ? 'At least one Stream language must stay enabled (default: English)'
                            : `${active ? 'Hide' : 'Show'} ${lang.label} on Stream Lower Thirds`
                        }
                        onClick={() => onToggleStreamLanguage(lang.code)}
                      >
                        <span style={{ fontWeight: 700 }}>{lang.code.toUpperCase()}</span>
                        <span>{lang.label}</span>
                        <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>{lang.nativeLabel}</span>
                      </button>
                    );
                  })}
                </div>
                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  Default is single-language English (<code>en</code>). Toggle Tamil, Malayalam, Hindi, or installed languages independently from Audience &amp; Stage.
                </span>

                <div className="rail-divider" />
                <span className="rail-section-label">Plate &amp; Colors</span>

                <div className="row-wrap" style={{ gap: 14 }}>
                  <label className="cd-mini-check">
                    <input
                      type="checkbox"
                      checked={lowerThird.plateEnabled}
                      onChange={(e) => patchLowerThird({ plateEnabled: e.target.checked })}
                    />
                    <span>Background Plate</span>
                  </label>
                  <label className="cd-mini-check">
                    <input
                      type="checkbox"
                      disabled={!lowerThird.plateEnabled}
                      checked={lowerThird.blurBackdrop}
                      onChange={(e) => patchLowerThird({ blurBackdrop: e.target.checked })}
                    />
                    <span>Blur Backdrop</span>
                  </label>
                </div>

                <div className="form-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
                  <div className="field">
                    <label htmlFor="lt-plate-opacity">
                      Plate Opacity ({Math.round(lowerThird.plateOpacity * 100)}%)
                    </label>
                    <input
                      id="lt-plate-opacity"
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      disabled={!lowerThird.plateEnabled}
                      value={lowerThird.plateOpacity}
                      onChange={(e) =>
                        patchLowerThird({ plateOpacity: Number(e.target.value) })
                      }
                    />
                  </div>

                  <div className="field">
                    <label htmlFor="lt-plate-radius">
                      Plate Radius ({lowerThird.plateRadius} px)
                    </label>
                    <input
                      id="lt-plate-radius"
                      type="range"
                      min={0}
                      max={32}
                      step={1}
                      disabled={!lowerThird.plateEnabled}
                      value={lowerThird.plateRadius}
                      onChange={(e) =>
                        patchLowerThird({ plateRadius: Number(e.target.value) })
                      }
                    />
                  </div>
                </div>

                <div className="cd-broadcast-color-grid">
                  {(
                    [
                      ['textColor', 'Primary Text'],
                      ['secondaryColor', 'Secondary Lang'],
                      ['referenceColor', 'Reference'],
                      ['accentColor', 'Accent Stripe'],
                      ['bgColor', 'Plate Bg'],
                    ] as const
                  ).map(([fieldKey, label]) => (
                    <div key={fieldKey} className="field">
                      <label htmlFor={`lt-color-${fieldKey}`}>{label}</label>
                      <div className="row-wrap" style={{ gap: 6 }}>
                        <input
                          id={`lt-color-${fieldKey}`}
                          type="color"
                          className="color-swatch-input"
                          value={lowerThird[fieldKey]}
                          onChange={(e) => patchLowerThird({ [fieldKey]: e.target.value })}
                        />
                        <input
                          className="input"
                          style={{ width: 82, height: 26, fontSize: 11 }}
                          value={lowerThird[fieldKey]}
                          maxLength={7}
                          onChange={(e) => patchLowerThird({ [fieldKey]: e.target.value })}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Saved Reusable Speaker Name Cards */}
            <div className="card-box cd-broadcast-speaker-panel">
              <div className="row-wrap" style={{ justifyContent: 'space-between', gap: 10 }}>
                <div className="row-wrap" style={{ gap: 8 }}>
                  <UserCheck size={15} color="var(--accent)" />
                  <span className="rail-section-label">
                    Saved Speaker Name Cards ({speakerCards.length})
                  </span>
                  {liveSpeakerActive && (
                    <span className="live-status-pill is-live">
                      <span className="dot red" />
                      <span>
                        Live: {liveSpeakerActive.title}
                        {liveSpeakerRemainingSec !== null ? ` (${liveSpeakerRemainingSec}s)` : ''}
                      </span>
                    </span>
                  )}
                </div>

                <div className="row-wrap" style={{ gap: 8 }}>
                  {liveSpeakerActive && (
                    <button type="button" className="btn-danger" onClick={onHideSpeakerCard}>
                      <EyeOff size={13} />
                      <span>Hide Live Card</span>
                    </button>
                  )}
                  <button type="button" className="btn-accent" onClick={handleStartNewCard}>
                    <Plus size={13} />
                    <span>New Speaker Card</span>
                  </button>
                </div>
              </div>

              {editingCard && (
                <form className="cd-broadcast-speaker-form" onSubmit={handleSaveCard}>
                  <div className="form-grid" style={{ gridTemplateColumns: '1fr 1.2fr 140px 140px' }}>
                    <div className="field">
                      <label htmlFor="spk-title">Speaker Name</label>
                      <input
                        id="spk-title"
                        className="input"
                        maxLength={100}
                        placeholder="e.g. Pastor John"
                        value={editingCard.title}
                        onChange={(e) =>
                          setEditingCard({ ...editingCard, title: e.target.value })
                        }
                        required
                      />
                    </div>

                    <div className="field">
                      <label htmlFor="spk-subtitle">Role / Message Title</label>
                      <input
                        id="spk-subtitle"
                        className="input"
                        maxLength={160}
                        placeholder="e.g. Sunday Morning Message"
                        value={editingCard.subtitle}
                        onChange={(e) =>
                          setEditingCard({ ...editingCard, subtitle: e.target.value })
                        }
                      />
                    </div>

                    <div className="field">
                      <label htmlFor="spk-dismiss">Auto-Dismiss</label>
                      <select
                        id="spk-dismiss"
                        className="select"
                        value={editingCard.autoDismissSec}
                        onChange={(e) =>
                          setEditingCard({
                            ...editingCard,
                            autoDismissSec: Number(e.target.value),
                          })
                        }
                      >
                        {SPEAKER_DISMISS_PRESETS.map((sec) => (
                          <option key={sec} value={sec}>
                            {sec === 0 ? 'Manual (stays on)' : `${sec}s`}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="field">
                      <label htmlFor="spk-accent">Accent Color</label>
                      <div className="row-wrap" style={{ gap: 6 }}>
                        <input
                          id="spk-accent"
                          type="color"
                          className="color-swatch-input"
                          value={editingCard.accentColor}
                          onChange={(e) =>
                            setEditingCard({ ...editingCard, accentColor: e.target.value })
                          }
                        />
                        <input
                          className="input"
                          style={{ width: 82, height: 28, fontSize: 11 }}
                          value={editingCard.accentColor}
                          maxLength={7}
                          onChange={(e) =>
                            setEditingCard({ ...editingCard, accentColor: e.target.value })
                          }
                        />
                      </div>
                    </div>
                  </div>

                  <div className="row-wrap" style={{ justifyContent: 'flex-end', gap: 8 }}>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => {
                        setEditingCard(null);
                        setIsNewCard(false);
                      }}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="btn-accent"
                      disabled={!editingCard.title.trim()}
                    >
                      {isNewCard ? 'Create Speaker Card' : 'Save Speaker Card'}
                    </button>
                  </div>
                </form>
              )}

              {speakerCards.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--text-muted)', padding: '6px 0' }}>
                  No saved speaker name cards yet. Click &ldquo;New Speaker Card&rdquo; to create reusable lower-third name plates.
                </div>
              ) : (
                <div className="cd-broadcast-speaker-list">
                  {speakerCards.map((card) => {
                    const isLive = liveSpeakerActive?.id === card.id;
                    return (
                      <div
                        key={card.id}
                        className={`cd-broadcast-speaker-item ${isLive ? 'is-live' : ''}`}
                      >
                        <div className="row-wrap" style={{ gap: 8, minWidth: 0, flex: 1 }}>
                          <span
                            className="cd-broadcast-speaker-dot"
                            style={{
                              width: 10,
                              height: 10,
                              borderRadius: '50%',
                              backgroundColor: card.accentColor,
                              flexShrink: 0,
                            }}
                          />
                          <div className="list-item-main">
                            <span className="list-item-title">
                              {card.title}
                              <span className="cd-mini-tag" style={{ marginLeft: 8 }}>
                                {card.autoDismissSec === 0 ? 'Manual' : `${card.autoDismissSec}s`}
                              </span>
                            </span>
                            {card.subtitle && (
                              <span className="list-item-sub">{card.subtitle}</span>
                            )}
                          </div>
                        </div>

                        <div className="row-wrap" style={{ gap: 6 }}>
                          <button
                            type="button"
                            className={isLive ? 'btn-danger' : 'btn-accent'}
                            style={{ height: 28, fontSize: 11.5 }}
                            onClick={() => (isLive ? onHideSpeakerCard() : onShowSpeakerCard(card))}
                          >
                            {isLive ? <EyeOff size={12} /> : <Eye size={12} />}
                            <span>{isLive ? 'Hide' : 'Show'}</span>
                          </button>
                          <button
                            type="button"
                            className="btn-icon"
                            title={`Edit ${card.title}`}
                            onClick={() => handleEditCard(card)}
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            type="button"
                            className="btn-icon"
                            title={`Delete ${card.title}`}
                            onClick={() => handleDeleteCard(card.id)}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'stream-links' && (
          <div className="cd-broadcast-stream-grid">
            {/* Server Status & Binding */}
            <div className="card-box cd-broadcast-card">
              <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
                <div className="row-wrap" style={{ gap: 8 }}>
                  <Radio size={15} color="var(--accent)" />
                  <span className="rail-section-label">Built-In OBS / vMix / Ecamm Server</span>
                </div>
                <div className="row-wrap" style={{ gap: 8 }}>
                  <span className="live-status-pill">
                    <span className={`dot ${streamStatus.running ? 'green' : 'off'}`} />
                    <span>
                      {streamStatus.running
                        ? `Running · ${streamStatus.connectedClients} live viewer${streamStatus.connectedClients === 1 ? '' : 's'}`
                        : 'Stopped'}
                    </span>
                  </span>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ height: 26, fontSize: 11 }}
                    onClick={() => void onRefreshStreamStatus()}
                  >
                    <RefreshCw size={12} />
                    <span>Refresh</span>
                  </button>
                </div>
              </div>

              <div className="form-grid" style={{ gridTemplateColumns: '1fr 120px' }}>
                <div className="field">
                  <label htmlFor="stream-host">Bind Interface</label>
                  <select
                    id="stream-host"
                    className="select"
                    value={hostInput}
                    onChange={(e) => setHostInput(e.target.value)}
                  >
                    <option value="127.0.0.1">Local Only (127.0.0.1 — Recommended)</option>
                    <option value="0.0.0.0">All Network Interfaces (LAN / Multi-PC)</option>
                    {streamStatus.interfaces.map((iface) => (
                      <option key={`${iface.name}-${iface.address}`} value={iface.address}>
                        {iface.name} — {iface.address}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="stream-port">Port</label>
                  <input
                    id="stream-port"
                    className="input"
                    type="number"
                    min={1024}
                    max={65535}
                    value={portInput}
                    onChange={(e) => setPortInput(e.target.value)}
                  />
                </div>
              </div>

              <div className="row-wrap" style={{ gap: 8 }}>
                <button
                  type="button"
                  className={streamStatus.running ? 'btn-danger' : 'btn-accent'}
                  disabled={busy}
                  onClick={() => void handleToggleServer()}
                >
                  {streamStatus.running ? <Square size={13} /> : <Play size={13} />}
                  <span>{streamStatus.running ? 'Stop Stream Server' : 'Start Stream Server'}</span>
                </button>

                {streamStatus.running && serverConfigDirty && (
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={busy}
                    onClick={() => void handleApplyServerHostPort()}
                  >
                    Apply &amp; Restart Server
                  </button>
                )}

                <button
                  type="button"
                  className="btn-secondary"
                  disabled={!streamStatus.running}
                  onClick={() => void onOpenStreamPreview()}
                >
                  <ExternalLink size={13} />
                  <span>Open Preview</span>
                </button>

                <button
                  type="button"
                  className="btn-secondary"
                  disabled={busy}
                  onClick={() => void handleRotateToken()}
                >
                  <RefreshCw size={13} />
                  <span>Refresh Stream Token</span>
                </button>
              </div>

              {streamStatus.lastError && (
                <div className="error-banner">{streamStatus.lastError}</div>
              )}

              {tokenRotatedNotice && (
                <div className="cd-broadcast-info-banner">
                  Stream token refreshed. Copy the updated URL below into OBS / vMix / Ecamm.
                </div>
              )}
            </div>

            {/* Browser Source URLs */}
            <div className="card-box cd-broadcast-card">
              <span className="rail-section-label">OBS / vMix / Ecamm Browser Source URLs</span>

              {streamStatus.running && streamStatus.urlLower3rd ? (
                <div className="cd-broadcast-urls-list">
                  <div className="field">
                    <label>Lower Thirds Overlay URL (<code>/lower3rd</code>)</label>
                    <div className="row-wrap" style={{ gap: 8 }}>
                      <input
                        className="input mono-small"
                        style={{ flex: 1 }}
                        readOnly
                        value={streamStatus.urlLower3rd}
                      />
                      <button
                        type="button"
                        className="btn-accent"
                        onClick={() => void handleCopy('lower3rd', streamStatus.urlLower3rd)}
                      >
                        {copiedKey === 'lower3rd' ? <Check size={13} /> : <Copy size={13} />}
                        <span>{copiedKey === 'lower3rd' ? 'Copied' : 'Copy OBS Browser Source URL'}</span>
                      </button>
                    </div>
                  </div>

                  {streamStatus.urlStream && (
                    <div className="field">
                      <label>Stream Alias URL (<code>/stream</code>)</label>
                      <div className="row-wrap" style={{ gap: 8 }}>
                        <input
                          className="input mono-small"
                          style={{ flex: 1 }}
                          readOnly
                          value={streamStatus.urlStream}
                        />
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => void handleCopy('stream', streamStatus.urlStream)}
                        >
                          {copiedKey === 'stream' ? <Check size={13} /> : <Copy size={13} />}
                          <span>{copiedKey === 'stream' ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {streamStatus.localReadOnlyNoToken && streamStatus.urlNoTokenLower3rd && (
                    <div className="field">
                      <label>Local Loopback URL Without Token (<code>127.0.0.1</code> only)</label>
                      <div className="row-wrap" style={{ gap: 8 }}>
                        <input
                          className="input mono-small"
                          style={{ flex: 1 }}
                          readOnly
                          value={streamStatus.urlNoTokenLower3rd}
                        />
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => void handleCopy('notoken', streamStatus.urlNoTokenLower3rd)}
                        >
                          {copiedKey === 'notoken' ? <Check size={13} /> : <Copy size={13} />}
                          <span>{copiedKey === 'notoken' ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  Start the Stream Server above to generate your tokenized <code>/lower3rd</code> and <code>/stream</code> Browser Source URLs.
                </div>
              )}
            </div>

            {/* Optional Local Read-Only Without Token Toggle + Prominent Amber Warning */}
            <div className="card-box cd-broadcast-card">
              <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
                <div className="row-wrap" style={{ gap: 8 }}>
                  <ShieldAlert size={15} color="#F5A524" />
                  <span className="rail-section-label">Token &amp; Local Read-Only Access</span>
                </div>
                <span className="live-status-pill">
                  <span className={`dot ${streamStatus.hasToken ? 'green' : 'off'}`} />
                  <span>{streamStatus.hasToken ? 'Stream Token Active' : 'Token Pending'}</span>
                </span>
              </div>

              <label
                className="cd-check-pill"
                style={{
                  borderColor: streamStatus.localReadOnlyNoToken
                    ? 'rgba(245, 165, 36, 0.6)'
                    : 'var(--border-subtle)',
                }}
              >
                <input
                  type="checkbox"
                  checked={Boolean(settings.streamServer?.localReadOnlyNoToken)}
                  onChange={(e) =>
                    onSaveStreamServerSettings({ localReadOnlyNoToken: e.target.checked })
                  }
                />
                <span>Allow local-only read-only access without token (<code>127.0.0.1</code> only)</span>
              </label>

              <div
                className="cd-broadcast-warning-amber"
                role="note"
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 10,
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid rgba(245, 165, 36, 0.6)',
                  backgroundColor: 'rgba(245, 165, 36, 0.12)',
                  color: '#FDF7E8',
                  fontSize: 12,
                  lineHeight: 1.5,
                }}
              >
                <AlertTriangle size={16} color="#F5A524" style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  <strong style={{ color: '#FCDF50' }}>Read-Only Local Loopback Notice:</strong>{' '}
                  Enabling this option removes the <code>?token=</code> requirement{' '}
                  <strong>only for local loopback viewers on this computer</strong> (<code>127.0.0.1</code> / <code>::1</code>).
                  Network/LAN clients must still present the Stream Token. This endpoint is strictly read-only and{' '}
                  <strong>never</strong> exposes desktop controls, Song Editor, or the iPad musician PIN.
                </div>
              </div>
            </div>

            {/* Plain-language OBS / vMix / Ecamm guide */}
            <div className="card-box cd-broadcast-card">
              <span className="rail-section-label">How to Add to OBS Studio, vMix, or Ecamm Live</span>
              <ol
                style={{
                  margin: 0,
                  paddingLeft: 18,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  fontSize: 12,
                  color: 'var(--text-secondary)',
                  lineHeight: 1.5,
                }}
              >
                <li>Copy the <strong>Lower Thirds Overlay URL</strong> (<code>/lower3rd</code>) above.</li>
                <li>In OBS Studio, add a new <strong>Browser</strong> source; in vMix, add <strong>Web Browser</strong>; in Ecamm Live, add a <strong>Widget / Web Overlay</strong>.</li>
                <li>Set Width to <code>1920</code>, Height to <code>1080</code>, and FPS to <code>30</code> or <code>60</code>.</li>
                <li>No green screen or chroma key is needed — the page background is natively transparent (<code>rgba(0,0,0,0)</code>) and uses ChurchDesk&apos;s bundled offline Noto fonts for English, Tamil, Malayalam, and Hindi.</li>
              </ol>
            </div>
          </div>
        )}

        {tab === 'ndi' && (
          <div className="cd-broadcast-ndi-grid">
            <div className="card-box cd-broadcast-card">
              <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
                <div className="row-wrap" style={{ gap: 8 }}>
                  <MonitorCheck size={15} color="var(--accent)" />
                  <span className="rail-section-label">NDI Runtime Status &amp; Readiness</span>
                </div>

                <div className="row-wrap" style={{ gap: 8 }}>
                  <span
                    className={`live-status-pill ${ndiStatus?.status === 'installed' ? '' : 'cd-broadcast-ndi-missing'}`}
                    style={
                      ndiStatus?.status === 'installed'
                        ? { borderColor: 'rgba(52, 211, 153, 0.5)', color: '#34D399' }
                        : { borderColor: 'rgba(245, 165, 36, 0.55)', color: '#FCDF50' }
                    }
                  >
                    <span
                      className={`dot ${ndiStatus?.status === 'installed' ? 'green' : 'amber'}`}
                    />
                    <span>
                      {ndiStatus
                        ? ndiStatus.status === 'installed'
                          ? 'Installed'
                          : 'Not Installed'
                        : 'Checking…'}
                    </span>
                  </span>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => void onRefreshNdiStatus()}
                  >
                    <RefreshCw size={13} />
                    <span>Refresh Check</span>
                  </button>
                </div>
              </div>

              {ndiStatus ? (
                <>
                  <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-primary)', lineHeight: 1.55 }}>
                    {ndiStatus.summary}
                  </p>

                  <div className="cd-broadcast-ndi-meta">
                    <div className="cd-timer-stat">
                      <span className="cd-timer-stat-label">PLATFORM</span>
                      <span style={{ fontSize: 13.5, fontWeight: 700 }}>
                        {formatPlatformName(ndiStatus.platform)}
                      </span>
                    </div>
                    <div className="cd-timer-stat">
                      <span className="cd-timer-stat-label">NDI RUNTIME</span>
                      <span
                        style={{
                          fontSize: 13.5,
                          fontWeight: 700,
                          color: ndiStatus.runtimeInstalled ? '#34D399' : '#F5A524',
                        }}
                      >
                        {ndiStatus.runtimeInstalled ? 'Installed' : 'Not Installed'}
                      </span>
                    </div>
                    <div className="cd-timer-stat">
                      <span className="cd-timer-stat-label">DETECTED VERSION</span>
                      <span style={{ fontSize: 13.5, fontWeight: 700 }}>
                        {ndiStatus.detectedVersion || 'None'}
                      </span>
                    </div>
                    <div className="cd-timer-stat">
                      <span className="cd-timer-stat-label">NATIVE NDI BRIDGE</span>
                      <span style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-secondary)' }}>
                        Not Built (Read-Only Check)
                      </span>
                    </div>
                  </div>

                  <div className="field">
                    <label>Detected Runtime File</label>
                    <input
                      className="input mono-small"
                      readOnly
                      value={ndiStatus.detectedPath || 'Not detected on standard Windows / macOS NDI paths'}
                    />
                  </div>

                  <div className="field">
                    <label>
                      Inspected Standard Paths ({ndiStatus.checkedPaths.length}) · Checked{' '}
                      {formatDateTime(ndiStatus.checkedAt)}
                    </label>
                    <div className="cd-broadcast-ndi-paths">
                      {ndiStatus.checkedPaths.map((p) => {
                        const matched = ndiStatus.detectedPath === p;
                        return (
                          <div
                            key={p}
                            className={`cd-broadcast-ndi-path-row ${matched ? 'is-found' : ''}`}
                            style={{
                              padding: '5px 8px',
                              borderRadius: 4,
                              backgroundColor: matched
                                ? 'rgba(52, 211, 153, 0.12)'
                                : '#161619',
                              border: `1px solid ${matched ? 'rgba(52, 211, 153, 0.45)' : 'var(--border-subtle)'}`,
                              fontFamily: 'ui-monospace, monospace',
                              fontSize: 11,
                              color: matched ? '#34D399' : 'var(--text-secondary)',
                              wordBreak: 'break-all',
                            }}
                          >
                            {matched ? '✓ ' : '• '}
                            {p}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              ) : (
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  Click &ldquo;Refresh Check&rdquo; to inspect standard Windows and macOS NDI Runtime locations.
                </div>
              )}
            </div>

            {/* Plain-language Setup & Syphon Explanation */}
            <div className="card-box cd-broadcast-card">
              <span className="rail-section-label">Plain-Language Setup Guide (Windows, macOS &amp; Syphon)</span>

              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                  fontSize: 12.5,
                  color: 'var(--text-secondary)',
                  lineHeight: 1.6,
                }}
              >
                <div>
                  <strong style={{ color: 'var(--text-primary)' }}>1. What this check does:</strong>{' '}
                  ChurchDesk inspects standard read-only system locations for the official NDI Runtime library without downloading packages, probing unknown services, or modifying your system.
                </div>
                <div>
                  <strong style={{ color: 'var(--text-primary)' }}>2. Windows &amp; macOS NDI Runtime:</strong>{' '}
                  If you plan to use a future native NDI video bridge, install the official NDI Tools / NDI Runtime from{' '}
                  <code>ndi.video</code>, then click <strong>Refresh Check</strong>. ChurchDesk does not install NDI Runtime automatically and does not include a native NDI sender in this release.
                </div>
                <div>
                  <strong style={{ color: 'var(--text-primary)' }}>3. macOS Syphon Note:</strong>{' '}
                  {ndiStatus?.syphonSupportedOnMac
                    ? 'You are running on macOS, where Syphon is supported by macOS video tools (like OBS, Resolume, and Ecamm) for zero-copy GPU texture sharing alongside NDI.'
                    : 'On macOS, Syphon provides native GPU frame sharing between apps alongside NDI. On Windows, NDI or OBS Browser Source is used instead.'}
                </div>
                <div>
                  <strong style={{ color: 'var(--accent)' }}>4. Ready Today Without NDI:</strong>{' '}
                  Use the <strong>Stream Links (OBS / vMix / Ecamm)</strong> tab to add ChurchDesk&apos;s transparent <code>/lower3rd</code> Browser Source directly in OBS, vMix, or Ecamm Live with zero extra drivers.
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
