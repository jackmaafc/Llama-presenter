import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createDefaultAudioRoutingSettings,
  createEmptyAudioLibrary,
  type AudioLibraryData,
  type AudioRoutingSettings,
} from '@shared/audio';
import {
  formatBibleRefLabel,
  mergeVerseCards,
  splitVerseCard,
  type BibleSearchHit,
  type BibleTranslationSummary,
  type BibleVerseCard,
} from '@shared/bible';
import { expandSongSlides, slugifySongId } from '@shared/chordpro';
import {
  createDefaultStageStudioState,
  executeActionSteps,
  getActiveLook,
  recallLookSlot,
  type ActionItem,
  type AudienceLook,
  type LiveStudioSnapshot,
  type LookSlots,
  type StageStudioState,
  type TestPatternType,
} from '@shared/looksActions';
import {
  createDefaultLowerThirdConfig,
  DEFAULT_STREAM_PORT,
  isSpeakerCardExpired,
  toActiveSpeakerCard,
  validateLowerThirdConfig,
  type ActiveSpeakerCardState,
  type LowerThirdConfig,
  type NdiRuntimeStatus,
  type SpeakerCardItem,
  type StreamServerSettings,
} from '@shared/lowerThirds';
import {
  pruneExpiredOverlays,
  toActiveMessage,
  toActiveProp,
  type ActiveMessageState,
  type ActivePropState,
  type PropItem,
  type StageMessageItem,
} from '@shared/messagesProps';
import {
  hasAnyRunningTimer,
  tickTimerCollections,
  type StageDisplayConfig,
  type StageTimer,
} from '@shared/stage';
import {
  BUILT_IN_GRADIENTS,
  createEmptyMediaLibrary,
  toMediaBackgroundState,
  type MediaItem,
  type MediaLibraryData,
} from '@shared/media';
import {
  BUILT_IN_TEMPLATES,
  type SlideTemplate,
} from '@shared/templates';
import {
  DEFAULT_LYRIC_TRANSITION,
  DEFAULT_MEDIA_TRANSITION,
  DEFAULT_TRANSITION_FAVORITES,
  resolveEffectiveTransition,
  type TransitionFavorite,
  type TransitionSettings,
} from '@shared/transitions';
import { DEFAULT_MCP_PORT, type McpServerStatus } from '@shared/mcp';
import {
  getNextPresentationSlideIndex,
  shouldShowPresentationSlideOnStream,
  type ExternalToolsStatus,
  type PresentationDeck,
} from '@shared/presentations';
import {
  DEFAULT_REMOTE_PORT,
  type RemoteCommand,
  type RemoteLiveSnapshot,
  type RemoteServerStatus,
} from '@shared/remote';
import { createDefaultShortcutMap, matchesShortcut } from '@shared/shortcuts';
import { createInitialUpdateState, type UpdateState } from '@shared/updater';
import { APP_VERSION } from '@shared/defaults';
import type {
  AppSettings,
  BackupEntry,
  DisplayInfo,
  IpadExportResult,
  IpadOfflineScope,
  IpadServerStatus,
  LiveState,
  OutputCategory,
  OutputConfig,
  Playlist,
  PlaylistItem,
  SearchResult,
  Song,
  SongSlide,
  SongSummary,
  StreamServerStatus,
} from '@shared/types';
import { audioEngine, type AudioEngineSnapshot } from './audio/audioEngine';
import { ActionEditorModal } from './components/ActionEditorModal';
import { BibleBrowseModal } from './components/BibleBrowseModal';
import { BibleImportModal } from './components/BibleImportModal';
import { BroadcastView } from './components/BroadcastView';
import { DisplayModal } from './components/DisplayModal';
import { IpadChordModal } from './components/IpadChordModal';
import { LeftRail } from './components/LeftRail';
import { LibrarySidebar } from './components/LibrarySidebar';
import { LooksModal } from './components/LooksModal';
import { MediaInspectorModal } from './components/MediaInspectorModal';
import { MediaTray } from './components/MediaTray';
import { MessagesView } from './components/MessagesView';
import { OnboardingModal } from './components/OnboardingModal';
import { PhoneRemoteModal } from './components/PhoneRemoteModal';
import { PlaylistModal } from './components/PlaylistModal';
import { PresentationsView } from './components/PresentationsView';
import { ProPresenterImportModal } from './components/ProPresenterImportModal';
import { RightOutputRail } from './components/RightOutputRail';
import { ScriptureView, type ScripturePassageBlock } from './components/ScriptureView';
import { SettingsModal, type SettingsTab } from './components/SettingsModal';
import { SongEditorModal } from './components/SongEditorModal';
import { SongGridView } from './components/SongGridView';
import { StageView } from './components/StageView';
import { TemplateEditorModal } from './components/TemplateEditorModal';
import { TestPatternsModal } from './components/TestPatternsModal';
import { TopBar, type WorkspaceMode } from './components/TopBar';
import { VideoStudioModal } from './components/VideoStudioModal';
import { getApi } from './utils/api';

function createEmptySong(primaryLang = 'en'): Song {
  return {
    id: slugifySongId('untitled-song'),
    filename: 'untitled-song.cho',
    title: '',
    altTitles: [],
    artist: '',
    copyright: '',
    key: '',
    tempo: '',
    sectionOrder: ['v1'],
    notes: '',
    primaryLang,
    sections: [
      {
        id: 'v1',
        type: 'verse',
        label: 'Verse 1',
        defaultLang: primaryLang,
        lyricsByLang: { [primaryLang]: '' },
      },
    ],
    updatedAt: new Date().toISOString(),
  };
}

const INITIAL_LIVE_STATE: LiveState = {
  songId: null,
  songTitle: '',
  playlistId: null,
  playlistItemId: null,
  activeSlideIndex: null,
  totalSlides: 0,
  slide: null,
  cleared: true,
  backgroundMedia: null,
  lyricTransition: { ...DEFAULT_LYRIC_TRANSITION },
  mediaTransition: { ...DEFAULT_MEDIA_TRANSITION },
  songTemplateId: null,
  updatedAt: Date.now(),
};

const INITIAL_IPAD_STATUS: IpadServerStatus = {
  running: false,
  host: '0.0.0.0',
  port: 41700,
  url: null,
  qrDataUrl: null,
  connectedClients: 0,
  hasPin: false,
  interfaces: [],
  lastError: null,
};

const INITIAL_STREAM_STATUS: StreamServerStatus = {
  running: false,
  host: '127.0.0.1',
  port: DEFAULT_STREAM_PORT,
  urlLower3rd: null,
  urlStream: null,
  urlNoTokenLower3rd: null,
  connectedClients: 0,
  hasToken: false,
  localReadOnlyNoToken: false,
  interfaces: [],
  lastError: null,
};

const INITIAL_REMOTE_STATUS: RemoteServerStatus = {
  running: false,
  host: '0.0.0.0',
  port: DEFAULT_REMOTE_PORT,
  url: null,
  qrDataUrl: null,
  connectedClients: 0,
  hasPin: false,
  interfaces: [],
  lastError: null,
};

const INITIAL_MCP_STATUS: McpServerStatus = {
  running: false,
  enabled: false,
  host: '127.0.0.1',
  port: DEFAULT_MCP_PORT,
  url: `http://127.0.0.1:${DEFAULT_MCP_PORT}/mcp`,
  hasToken: false,
  requestCount: 0,
  lastError: null,
  auditLog: [],
};

interface ToastState {
  message: string;
  kind: 'info' | 'success' | 'error';
}

export const App: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [songs, setSongs] = useState<SongSummary[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [backups, setBackups] = useState<BackupEntry[]>([]);
  const [indexBuiltAt, setIndexBuiltAt] = useState<string | null>(null);
  const [indexSongCount, setIndexSongCount] = useState(0);

  const [displays, setDisplays] = useState<DisplayInfo[]>([]);
  const [openOutputIds, setOpenOutputIds] = useState<string[]>([]);
  const [ipadStatus, setIpadStatus] = useState<IpadServerStatus>(INITIAL_IPAD_STATUS);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [selectedSong, setSelectedSong] = useState<Song | null>(null);
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null);
  const [activePlaylistItemId, setActivePlaylistItemId] = useState<string | null>(null);

  const [previewOutputId, setPreviewOutputId] = useState<string>('audience');
  const [liveState, setLiveState] = useState<LiveState>(INITIAL_LIVE_STATE);

  // Phase 3: Scripture & Bible state
  const [workspace, setWorkspace] = useState<WorkspaceMode>('show');
  const [bibles, setBibles] = useState<BibleTranslationSummary[]>([]);
  const [browseLanguage, setBrowseLanguage] = useState<string>('en');
  const [selectedTranslationId, setSelectedTranslationId] = useState<string>('');
  const [scriptureBlocks, setScriptureBlocks] = useState<ScripturePassageBlock[]>([]);
  const [bibleSearchQuery, setBibleSearchQuery] = useState('');
  const [bibleSearchLastQuery, setBibleSearchLastQuery] = useState('');
  const [bibleSearchHits, setBibleSearchHits] = useState<BibleSearchHit[]>([]);
  const [bibleSearchBusy, setBibleSearchBusy] = useState(false);

  // Phase 4: Templates & Media Library state
  const [templates, setTemplates] = useState<SlideTemplate[]>(BUILT_IN_TEMPLATES);
  const [mediaLibrary, setMediaLibrary] = useState<MediaLibraryData>(() => ({
    ...createEmptyMediaLibrary(),
    items: BUILT_IN_GRADIENTS.map((g) => ({ ...g })),
  }));
  const mediaRevisionRef = useRef(1);
  const mediaTrayOrderRef = useRef<string[]>([]);
  const lastAutoAdvancedMediaKeyRef = useRef<string>('');
  const liveStateRef = useRef<LiveState>(liveState);
  liveStateRef.current = liveState;
  const mediaLibraryRef = useRef<MediaLibraryData>(mediaLibrary);
  mediaLibraryRef.current = mediaLibrary;
  const globalMediaTransitionRef = useRef<TransitionSettings>(DEFAULT_MEDIA_TRANSITION);

  // Phase 5: Stage Display, Timers, Messages, Props, Looks A-D, Actions, Test Patterns
  const [studioState, setStudioState] = useState<StageStudioState>(() => createDefaultStageStudioState());
  const [activeMessages, setActiveMessages] = useState<ActiveMessageState[]>([]);
  const [activeProps, setActiveProps] = useState<ActivePropState[]>([]);
  const [activeTestPatterns, setActiveTestPatterns] = useState<Record<string, TestPatternType>>({});
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const studioStateRef = useRef<StageStudioState>(studioState);
  studioStateRef.current = studioState;
  const activeMessagesRef = useRef<ActiveMessageState[]>(activeMessages);
  activeMessagesRef.current = activeMessages;
  const activePropsRef = useRef<ActivePropState[]>(activeProps);
  activePropsRef.current = activeProps;
  const activeTestPatternsRef = useRef<Record<string, TestPatternType>>(activeTestPatterns);
  activeTestPatternsRef.current = activeTestPatterns;
  const studioSaveTimerRef = useRef<number | null>(null);

  // Phase 6: Broadcast Lower Thirds, Speaker Cards, Stream Links, NDI Readiness, Music & Audio Routing
  const [audioLibrary, setAudioLibrary] = useState<AudioLibraryData>(() => createEmptyAudioLibrary());
  const [audioSnapshot, setAudioSnapshot] = useState<AudioEngineSnapshot>(() =>
    audioEngine.getSnapshot(),
  );
  const [streamStatus, setStreamStatus] = useState<StreamServerStatus>(INITIAL_STREAM_STATUS);
  const [ndiStatus, setNdiStatus] = useState<NdiRuntimeStatus | null>(null);
  const [activeSpeakerCard, setActiveSpeakerCard] = useState<ActiveSpeakerCardState | null>(null);
  const activeSpeakerCardRef = useRef<ActiveSpeakerCardState | null>(activeSpeakerCard);
  activeSpeakerCardRef.current = activeSpeakerCard;

  // Phase 7: Presentations, ProPresenter, Video Studio, Phone Remote, Local MCP, Custom Shortcuts
  const [presentations, setPresentations] = useState<PresentationDeck[]>([]);
  const [activePresentationId, setActivePresentationId] = useState<string | null>(null);
  const [externalTools, setExternalTools] = useState<ExternalToolsStatus | null>(null);
  const [remoteStatus, setRemoteStatus] = useState<RemoteServerStatus>(INITIAL_REMOTE_STATUS);
  const [mcpStatus, setMcpStatus] = useState<McpServerStatus>(INITIAL_MCP_STATUS);
  const [remoteModalOpen, setRemoteModalOpen] = useState(false);
  const [videoStudioOpen, setVideoStudioOpen] = useState(false);
  const [proPresenterOpen, setProPresenterOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [updateState, setUpdateState] = useState<UpdateState>(() =>
    createInitialUpdateState(APP_VERSION, false),
  );

  // Modals
  const [songEditorState, setSongEditorState] = useState<{
    mode: 'new' | 'edit' | 'quick-import';
    song: Song;
  } | null>(null);
  const [playlistModalOpen, setPlaylistModalOpen] = useState(false);
  const [displayModalState, setDisplayModalState] = useState<{
    open: boolean;
    category?: OutputCategory;
  }>({ open: false });
  const [settingsModalState, setSettingsModalState] = useState<{
    open: boolean;
    tab: SettingsTab;
  }>({ open: false, tab: 'library' });
  const [ipadModalOpen, setIpadModalOpen] = useState(false);
  const [bibleBrowseOpen, setBibleBrowseOpen] = useState(false);
  const [bibleImportOpen, setBibleImportOpen] = useState(false);
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [inspectingMediaId, setInspectingMediaId] = useState<string | null>(null);
  const [looksModalOpen, setLooksModalOpen] = useState(false);
  const [testPatternsModalOpen, setTestPatternsModalOpen] = useState(false);
  const [actionEditorState, setActionEditorState] = useState<{
    action: ActionItem;
    isNew: boolean;
  } | null>(null);

  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimer = useRef<number | null>(null);

  const showToast = useCallback((message: string, kind: ToastState['kind'] = 'info') => {
    setToast({ message, kind });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3500);
  }, []);

  const applySnapshot = useCallback((snap: {
    settings: AppSettings;
    songs: SongSummary[];
    playlists: Playlist[];
    backups: BackupEntry[];
    indexBuiltAt: string | null;
    indexSongCount: number;
    bibles?: BibleTranslationSummary[];
    templates?: SlideTemplate[];
    mediaLibrary?: MediaLibraryData;
    stageStudio?: StageStudioState;
    audioLibrary?: AudioLibraryData;
    presentations?: PresentationDeck[];
  }) => {
    setSettings(snap.settings);
    setSongs(snap.songs);
    setPlaylists(snap.playlists);
    setBackups(snap.backups);
    setIndexBuiltAt(snap.indexBuiltAt);
    setIndexSongCount(snap.indexSongCount);
    if (Array.isArray(snap.templates)) {
      setTemplates(snap.templates);
    }
    if (snap.mediaLibrary) {
      setMediaLibrary(snap.mediaLibrary);
    }
    if (snap.stageStudio) {
      studioStateRef.current = snap.stageStudio;
      setStudioState(snap.stageStudio);
    }
    if (snap.audioLibrary) {
      setAudioLibrary(snap.audioLibrary);
    }
    if (Array.isArray(snap.presentations)) {
      setPresentations(snap.presentations);
      setActivePresentationId((prev) => prev || snap.presentations?.[0]?.id || null);
    }
    if (snap.settings.onboardingCompleted === false) {
      setOnboardingOpen(true);
    }
    audioEngine.updateRouting(snap.settings.audio ?? createDefaultAudioRoutingSettings());
    if (Array.isArray(snap.bibles)) {
      setBibles(snap.bibles);
      setSelectedTranslationId((prev) => {
        if (prev && snap.bibles!.some((b) => b.id === prev)) return prev;
        const english = snap.bibles!.find((b) => b.language === 'en');
        return english?.id || snap.bibles![0]?.id || '';
      });
    }
    setPreviewOutputId((prev) =>
      snap.settings.outputs.some((o) => o.id === prev)
        ? prev
        : snap.settings.defaultPreviewOutputId || snap.settings.outputs[0]?.id || 'audience',
    );
    setActivePlaylistId((prev) =>
      prev && snap.playlists.some((p) => p.id === prev) ? prev : snap.playlists[0]?.id || null,
    );
  }, []);

  const runSearch = useCallback(async (query: string) => {
    try {
      const res = await getApi().searchSongs(query);
      if (res.ok && res.data) {
        setSearchResults(res.data);
      }
    } catch {
      // Ignored on unmount
    }
  }, []);

  const refreshSnapshot = useCallback(
    async (keepSelectedSongId?: string | null) => {
      const api = getApi();
      const res = await api.getSnapshot();
      if (!res.ok || !res.data) {
        showToast(res.error || 'Could not load library.', 'error');
        return;
      }
      applySnapshot(res.data);
      await runSearch(searchQuery);

      const targetId = keepSelectedSongId ?? selectedSong?.id ?? res.data.songs[0]?.id ?? null;
      if (targetId) {
        const sRes = await api.getSong(targetId);
        if (sRes.ok && sRes.data) {
          setSelectedSong(sRes.data);
        } else if (res.data.songs[0]) {
          const fallback = await api.getSong(res.data.songs[0].id);
          if (fallback.ok && fallback.data) setSelectedSong(fallback.data);
        } else {
          setSelectedSong(null);
        }
      } else {
        setSelectedSong(null);
      }
    },
    [applySnapshot, runSearch, searchQuery, selectedSong?.id, showToast],
  );

  // Initial load
  useEffect(() => {
    let mounted = true;
    const init = async () => {
      try {
        const api = getApi();
        const [snapRes, dispRes, openRes, searchRes, ipadRes, streamRes, ndiRes] = await Promise.all([
          api.getSnapshot(),
          api.getDisplays(),
          api.getOpenOutputs(),
          api.searchSongs(''),
          api.getIpadStatus(),
          api.getStreamStatus(),
          api.getNdiStatus(),
        ]);
        if (!mounted) return;
        if (snapRes.ok && snapRes.data) {
          applySnapshot(snapRes.data);
          if (!snapRes.data.audioLibrary) {
            const audioRes = await api.getAudioLibrary();
            if (mounted && audioRes.ok && audioRes.data) {
              setAudioLibrary(audioRes.data);
            }
          }
          if (snapRes.data.songs.length > 0) {
            const firstSongRes = await api.getSong(snapRes.data.songs[0].id);
            if (mounted && firstSongRes.ok && firstSongRes.data) {
              setSelectedSong(firstSongRes.data);
            }
          }
          if (mounted) {
            void publishLive(
              { ...INITIAL_LIVE_STATE, updatedAt: Date.now() },
              { studio: snapRes.data.stageStudio },
            );
          }
        } else {
          showToast(snapRes.error || 'Could not initialize ChurchDesk library.', 'error');
        }
        if (dispRes.ok && dispRes.data) setDisplays(dispRes.data);
        if (openRes.ok && openRes.data) setOpenOutputIds(openRes.data);
        if (searchRes.ok && searchRes.data) setSearchResults(searchRes.data);
        if (ipadRes.ok && ipadRes.data) setIpadStatus(ipadRes.data);
        if (streamRes.ok && streamRes.data) setStreamStatus(streamRes.data);
        if (ndiRes.ok && ndiRes.data) setNdiStatus(ndiRes.data);
      } catch (err) {
        if (mounted) {
          showToast(err instanceof Error ? err.message : 'Failed to start ChurchDesk.', 'error');
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };
    void init();

    const unsubAudio = audioEngine.subscribe(setAudioSnapshot);
    let unsubOpen: (() => void) | undefined;
    let unsubDisplays: (() => void) | undefined;
    let unsubIpad: (() => void) | undefined;
    let unsubStream: (() => void) | undefined;
    try {
      const api = getApi();
      unsubOpen = api.onOpenOutputsChanged((ids) => setOpenOutputIds(ids));
      unsubDisplays = api.onDisplaysChanged((next) => setDisplays(next));
      unsubIpad = api.onIpadStatusChanged((next) => setIpadStatus(next));
      unsubStream = api.onStreamStatusChanged((next) => setStreamStatus(next));
    } catch {
      // Non-Electron preview fallback
    }

    return () => {
      mounted = false;
      unsubAudio();
      unsubOpen?.();
      unsubDisplays?.();
      unsubIpad?.();
      unsubStream?.();
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Document-level drag/drop guard so dropping audio files outside MusicDockPanel never navigates Electron
  useEffect(() => {
    const preventNav = (e: DragEvent) => {
      e.preventDefault();
    };
    window.addEventListener('dragover', preventNav);
    window.addEventListener('drop', preventNav);
    return () => {
      window.removeEventListener('dragover', preventNav);
      window.removeEventListener('drop', preventNav);
    };
  }, []);

  // Keep AudioEngine routing synchronized with persisted settings
  useEffect(() => {
    if (!settings) return;
    audioEngine.updateRouting(settings.audio ?? createDefaultAudioRoutingSettings());
  }, [settings]);

  // Live search whenever query changes
  useEffect(() => {
    if (loading) return;
    const handle = window.setTimeout(() => {
      void runSearch(searchQuery);
    }, 60);
    return () => window.clearTimeout(handle);
  }, [loading, runSearch, searchQuery]);

  const slides = useMemo(() => (selectedSong ? expandSongSlides(selectedSong) : []), [selectedSong]);

  const buildStudioSnapshot = useCallback(
    (
      studioOverride?: StageStudioState,
      msgOverride?: ActiveMessageState[],
      propOverride?: ActivePropState[],
      patternOverride?: Record<string, TestPatternType>,
    ): LiveStudioSnapshot => {
      const s = studioOverride ?? studioStateRef.current;
      return {
        activeLook: getActiveLook(s),
        activeMessages: msgOverride ?? activeMessagesRef.current,
        activeProps: propOverride ?? activePropsRef.current,
        stageConfig: s.stageConfig,
        stageTimers: s.stageTimers,
        generalTimers: s.generalTimers,
        customVariables: s.customVariables,
        activeTestPatterns: patternOverride ?? activeTestPatternsRef.current,
      };
    },
    [],
  );

  const publishLive = useCallback(
    async (
      next: LiveState,
      overrides?: {
        studio?: StageStudioState;
        activeMessages?: ActiveMessageState[];
        activeProps?: ActivePropState[];
        activeTestPatterns?: Record<string, TestPatternType>;
      },
    ) => {
      const enriched: LiveState = {
        ...next,
        studio: buildStudioSnapshot(
          overrides?.studio,
          overrides?.activeMessages,
          overrides?.activeProps,
          overrides?.activeTestPatterns,
        ),
      };
      liveStateRef.current = enriched;
      setLiveState(enriched);
      try {
        await getApi().publishLiveState(enriched);
      } catch {
        // Keep UI responsive
      }
    },
    [buildStudioSnapshot],
  );

  const persistStudioState = useCallback((next: StageStudioState, immediate = false) => {
    studioStateRef.current = next;
    setStudioState(next);
    if (studioSaveTimerRef.current) {
      window.clearTimeout(studioSaveTimerRef.current);
      studioSaveTimerRef.current = null;
    }
    const doSave = () => {
      void getApi().saveStageStudio(studioStateRef.current);
    };
    if (immediate) doSave();
    else studioSaveTimerRef.current = window.setTimeout(doSave, 220);
  }, []);

  const commitStudioAndSync = useCallback(
    (
      next: StageStudioState,
      options?: {
        immediate?: boolean;
        messages?: ActiveMessageState[];
        props?: ActivePropState[];
        patterns?: Record<string, TestPatternType>;
      },
    ) => {
      persistStudioState(next, options?.immediate ?? true);
      if (options?.messages !== undefined) {
        activeMessagesRef.current = options.messages;
        setActiveMessages(options.messages);
      }
      if (options?.props !== undefined) {
        activePropsRef.current = options.props;
        setActiveProps(options.props);
      }
      if (options?.patterns !== undefined) {
        activeTestPatternsRef.current = options.patterns;
        setActiveTestPatterns(options.patterns);
      }
      void publishLive(
        {
          ...liveStateRef.current,
          updatedAt: Date.now(),
        },
        {
          studio: next,
          activeMessages: options?.messages,
          activeProps: options?.props,
          activeTestPatterns: options?.patterns,
        },
      );
    },
    [persistStudioState, publishLive],
  );

  // 1-second clock + timer tick + auto-dismiss expired messages/props/speaker card + Stream sync
  useEffect(() => {
    const interval = window.setInterval(() => {
      const now = Date.now();
      setNowMs(now);

      const s = studioStateRef.current;
      let shouldPublish = false;
      let speakerExpired = false;
      let nextStudio = s;
      let nextMsgs = activeMessagesRef.current;
      let nextProps = activePropsRef.current;

      if (hasAnyRunningTimer(s.stageTimers, s.generalTimers)) {
        const ticked = tickTimerCollections(s.stageTimers, s.generalTimers, now);
        if (ticked.changed) {
          nextStudio = {
            ...s,
            stageTimers: ticked.stageTimers,
            generalTimers: ticked.generalTimers,
          };
          studioStateRef.current = nextStudio;
          setStudioState(nextStudio);
          shouldPublish = true;
        }
      }

      const prunedMsgs = pruneExpiredOverlays(nextMsgs, now);
      if (prunedMsgs.changed) {
        nextMsgs = prunedMsgs.items;
        activeMessagesRef.current = nextMsgs;
        setActiveMessages(nextMsgs);
        shouldPublish = true;
      }

      const prunedProps = pruneExpiredOverlays(nextProps, now);
      if (prunedProps.changed) {
        nextProps = prunedProps.items;
        activePropsRef.current = nextProps;
        setActiveProps(nextProps);
        shouldPublish = true;
      }

      if (activeSpeakerCardRef.current && isSpeakerCardExpired(activeSpeakerCardRef.current, now)) {
        activeSpeakerCardRef.current = null;
        setActiveSpeakerCard(null);
        speakerExpired = true;
      }

      const hasStreamOverlays =
        nextMsgs.some((m) => m.targetCategories.includes('STREAM')) ||
        nextProps.some((p) => p.targetCategories.includes('STREAM'));

      if (shouldPublish) {
        const updatedLive = { ...liveStateRef.current, updatedAt: now };
        void publishLive(updatedLive, {
          studio: nextStudio,
          activeMessages: nextMsgs,
          activeProps: nextProps,
        });
        if (speakerExpired) {
          void getApi().publishStreamState({
            liveState: updatedLive,
            activeSpeakerCard: null,
          });
        }
      } else if (speakerExpired || hasStreamOverlays) {
        void getApi().publishStreamState({
          liveState: { ...liveStateRef.current, updatedAt: now },
          activeSpeakerCard: activeSpeakerCardRef.current,
        });
      }
    }, 1000);

    return () => window.clearInterval(interval);
  }, [publishLive]);

  useEffect(() => {
    return () => {
      if (studioSaveTimerRef.current) window.clearTimeout(studioSaveTimerRef.current);
    };
  }, []);

  const handleSelectSong = useCallback(
    async (songId: string, playlistId: string | null = null, playlistItemId: string | null = null) => {
      const res = await getApi().getSong(songId);
      if (res.ok && res.data) {
        setSelectedSong(res.data);
        if (playlistId) setActivePlaylistId(playlistId);
        setActivePlaylistItemId(playlistItemId);
      } else {
        showToast(res.error || 'Could not open song.', 'error');
      }
    },
    [showToast],
  );

  const globalLyricTransition: TransitionSettings =
    settings?.defaultLyricTransition || DEFAULT_LYRIC_TRANSITION;
  const globalMediaTransition: TransitionSettings =
    settings?.defaultMediaTransition || DEFAULT_MEDIA_TRANSITION;
  globalMediaTransitionRef.current = globalMediaTransition;
  const transitionFavorites: TransitionFavorite[] =
    settings?.transitionFavorites || DEFAULT_TRANSITION_FAVORITES;

  const handleMediaEnded = useCallback(
    (itemId: string, revision: number) => {
      const current = liveStateRef.current;
      const active = current.backgroundMedia;
      if (!active || active.itemId !== itemId || active.revision !== revision) return;
      if (active.playback !== 'next') return;
      const dedupeKey = `${itemId}:${revision}`;
      if (lastAutoAdvancedMediaKeyRef.current === dedupeKey) return;
      lastAutoAdvancedMediaKeyRef.current = dedupeKey;

      const libItems = mediaLibraryRef.current.items;
      const byId = new Map(libItems.map((it) => [it.id, it]));
      const orderedIds =
        mediaTrayOrderRef.current.length > 0
          ? mediaTrayOrderRef.current.filter((id) => byId.has(id))
          : libItems.map((it) => it.id);
      if (orderedIds.length < 2) return;

      const idx = orderedIds.indexOf(itemId);
      const nextId = idx >= 0 ? orderedIds[(idx + 1) % orderedIds.length] : orderedIds[0];
      const nextItem = byId.get(nextId);
      if (!nextItem || nextItem.id === itemId) return;

      mediaRevisionRef.current += 1;
      const bgState = toMediaBackgroundState(nextItem, mediaRevisionRef.current);
      void publishLive({
        ...current,
        backgroundMedia: bgState,
        mediaTransition: globalMediaTransitionRef.current,
        updatedAt: Date.now(),
      });
    },
    [publishLive],
  );

  useEffect(() => {
    let unsubEnded: (() => void) | undefined;
    try {
      unsubEnded = getApi().onMediaEnded(({ itemId, revision }) => {
        handleMediaEnded(itemId, revision);
      });
    } catch {
      // Non-Electron fallback
    }
    return () => {
      unsubEnded?.();
    };
  }, [handleMediaEnded]);

  const handleSlideClick = useCallback(
    (slide: SongSlide) => {
      if (!selectedSong) return;
      const cur = liveStateRef.current;
      const isAlreadyLive =
        !cur.cleared &&
        cur.songId === selectedSong.id &&
        cur.activeSlideIndex === slide.index;

      const lyricTransition = resolveEffectiveTransition(
        selectedSong.transition,
        globalLyricTransition,
      );

      // Verified Studio behavior: clicking the already-live slide card clears the lyric layer
      if (isAlreadyLive) {
        void publishLive({
          ...cur,
          activeSlideIndex: null,
          slide: null,
          nextSlide: null,
          cleared: true,
          lyricTransition,
          mediaTransition: globalMediaTransition,
          updatedAt: Date.now(),
        });
        return;
      }

      void publishLive({
        songId: selectedSong.id,
        songTitle: selectedSong.title,
        playlistId: activePlaylistId,
        playlistItemId: activePlaylistItemId,
        activeSlideIndex: slide.index,
        totalSlides: slides.length,
        slide,
        nextSlide: slides[slide.index + 1] ?? null,
        cleared: false,
        backgroundMedia: cur.backgroundMedia ?? null,
        lyricTransition,
        mediaTransition: globalMediaTransition,
        songTemplateId: selectedSong.templateId || null,
        updatedAt: Date.now(),
      });
    },
    [
      activePlaylistId,
      activePlaylistItemId,
      globalLyricTransition,
      globalMediaTransition,
      publishLive,
      selectedSong,
      slides,
    ],
  );

  const handleClearLyrics = useCallback(() => {
    const cur = liveStateRef.current;
    void publishLive({
      ...cur,
      activeSlideIndex: null,
      slide: null,
      nextSlide: null,
      cleared: true,
      updatedAt: Date.now(),
    });
  }, [publishLive]);

  const handleClearMedia = useCallback(() => {
    const cur = liveStateRef.current;
    void publishLive({
      ...cur,
      backgroundMedia: null,
      mediaTransition: globalMediaTransition,
      updatedAt: Date.now(),
    });
  }, [globalMediaTransition, publishLive]);

  const handleSelectMedia = useCallback(
    (item: MediaItem) => {
      const cur = liveStateRef.current;
      // Clicking the active media item again clears the background layer
      if (cur.backgroundMedia?.itemId === item.id) {
        handleClearMedia();
        return;
      }
      mediaRevisionRef.current += 1;
      const bgState = toMediaBackgroundState(item, mediaRevisionRef.current);
      void publishLive({
        ...cur,
        backgroundMedia: bgState,
        mediaTransition: globalMediaTransition,
        updatedAt: Date.now(),
      });
    },
    [globalMediaTransition, handleClearMedia, publishLive],
  );

  const handleSaveSettingsPatch = useCallback(
    async (patch: Partial<AppSettings>) => {
      let effectivePatch = patch;
      if (patch.outputs && !patch.lowerThird && settings) {
        const prevStream = settings.outputs.find((o) => o.category === 'STREAM');
        const nextStream = patch.outputs.find((o) => o.category === 'STREAM');
        if (
          nextStream &&
          (!prevStream ||
            prevStream.languages.join(',') !== nextStream.languages.join(','))
        ) {
          const baseLt = settings.lowerThird ?? createDefaultLowerThirdConfig();
          const syncedLangs =
            nextStream.languages.length > 0 ? [...nextStream.languages] : ['en'];
          effectivePatch = {
            ...patch,
            lowerThird: { ...baseLt, languages: syncedLangs },
          };
        }
      }
      const res = await getApi().saveSettings(effectivePatch);
      if (res.ok && res.data) {
        setSettings(res.data);
        void getApi().publishStreamState({
          liveState: liveStateRef.current,
          activeSpeakerCard: activeSpeakerCardRef.current,
        });
      } else {
        showToast(res.error || 'Could not save settings.', 'error');
      }
    },
    [settings, showToast],
  );

  const handleClearAudio = useCallback(() => {
    audioEngine.clearAudio();
  }, []);

  const handleClearEverything = useCallback(() => {
    const cur = liveStateRef.current;
    activeMessagesRef.current = [];
    activePropsRef.current = [];
    activeSpeakerCardRef.current = null;
    setActiveMessages([]);
    setActiveProps([]);
    setActiveSpeakerCard(null);
    audioEngine.clearAudio();
    const clearedState: LiveState = {
      ...cur,
      activeSlideIndex: null,
      slide: null,
      nextSlide: null,
      cleared: true,
      backgroundMedia: null,
      mediaTransition: globalMediaTransition,
      updatedAt: Date.now(),
    };
    void publishLive(clearedState, { activeMessages: [], activeProps: [] });
    void getApi().publishStreamState({
      liveState: clearedState,
      activeSpeakerCard: null,
    });
    if (settings) {
      const blankedOutputs = settings.outputs.map((o) => ({ ...o, blanked: true }));
      void handleSaveSettingsPatch({ outputs: blankedOutputs });
    }
    showToast('All screens & audio cleared (lyrics, media, audio, speaker card, messages & props).', 'info');
  }, [globalMediaTransition, handleSaveSettingsPatch, publishLive, settings, showToast]);

  const handleToggleBlankOutput = useCallback(
    (outputId: string) => {
      if (!settings) return;
      const next = settings.outputs.map((o) =>
        o.id === outputId ? { ...o, blanked: !o.blanked } : o,
      );
      void handleSaveSettingsPatch({ outputs: next });
    },
    [handleSaveSettingsPatch, settings],
  );

  const handleToggleLanguageForOutput = useCallback(
    (outputId: string, langCode: string) => {
      if (!settings) return;
      const primaryStream = settings.outputs.find((o) => o.category === 'STREAM');
      let updatedStreamLanguages: string[] | null = null;

      const next = settings.outputs.map((o) => {
        if (o.id !== outputId) return o;
        const has = o.languages.includes(langCode);
        const languages = has
          ? o.languages.filter((c) => c !== langCode)
          : [...o.languages, langCode];
        if (primaryStream && o.id === primaryStream.id) {
          updatedStreamLanguages = languages.length > 0 ? [...languages] : ['en'];
        }
        return { ...o, languages };
      });

      if (updatedStreamLanguages) {
        const baseLt = settings.lowerThird ?? createDefaultLowerThirdConfig();
        void handleSaveSettingsPatch({
          outputs: next,
          lowerThird: { ...baseLt, languages: updatedStreamLanguages },
        });
      } else {
        void handleSaveSettingsPatch({ outputs: next });
      }
    },
    [handleSaveSettingsPatch, settings],
  );

  const getTranslationIdsForLookup = useCallback(
    (primaryId: string): string[] => {
      if (!primaryId) return [];
      const primary = bibles.find((b) => b.id === primaryId);
      const ids = [primaryId];
      const seenLangs = new Set<string>(primary ? [primary.language] : []);
      // Include one translation per additional language so toggling languages ON stays strictly synchronized
      for (const b of bibles) {
        if (b.id === primaryId || seenLangs.has(b.language)) continue;
        seenLangs.add(b.language);
        ids.push(b.id);
      }
      return ids;
    },
    [bibles],
  );

  const handleRefreshBibles = useCallback(
    async (selectId?: string) => {
      const res = await getApi().listBibles();
      if (!res.ok || !res.data) return;
      const list = res.data;
      setBibles(list);
      if (selectId && list.some((b) => b.id === selectId)) {
        const picked = list.find((b) => b.id === selectId)!;
        setBrowseLanguage(picked.language);
        setSelectedTranslationId(picked.id);
      } else {
        setSelectedTranslationId((prev) => {
          if (prev && list.some((b) => b.id === prev)) return prev;
          const eng = list.find((b) => b.language === 'en');
          return eng?.id || list[0]?.id || '';
        });
      }
    },
    [],
  );

  const handleBrowseLanguageChange = useCallback(
    (langCode: string) => {
      setBrowseLanguage(langCode);
      const candidates = langCode === 'all' ? bibles : bibles.filter((b) => b.language === langCode);
      if (candidates.length > 0 && !candidates.some((b) => b.id === selectedTranslationId)) {
        setSelectedTranslationId(candidates[0].id);
      }
    },
    [bibles, selectedTranslationId],
  );

  const handleAddScriptureReference = useCallback(
    async (refInput: string, overrideTranslationId?: string): Promise<boolean> => {
      const primaryId =
        overrideTranslationId && bibles.some((b) => b.id === overrideTranslationId)
          ? overrideTranslationId
          : selectedTranslationId || bibles[0]?.id || '';
      if (!primaryId) {
        showToast('No Bible translation installed. Click Import Bible… to add one.', 'error');
        return false;
      }
      const lookupIds = getTranslationIdsForLookup(primaryId);
      const res = await getApi().lookupPassage(refInput, lookupIds);
      if (!res.ok || !res.data) {
        showToast(res.error || `Could not find "${refInput}".`, 'error');
        return false;
      }
      const { ref, passage } = res.data;
      if (passage.cards.length === 0) {
        const trans = bibles.find((b) => b.id === primaryId);
        showToast(
          `"${ref.displayRef}" is not in ${trans?.abbreviation || 'this translation'}. Import a full Bible file to browse all chapters.`,
          'info',
        );
        return false;
      }

      const newBlock: ScripturePassageBlock = {
        id: `blk-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        reference: ref.displayRef,
        translationId: passage.primaryTranslationId,
        translationAbbreviation: passage.primaryAbbreviation,
        primaryLanguage: passage.primaryLanguage,
        bookCode: ref.bookCode,
        bookName: ref.bookName,
        chapter: ref.chapter,
        cards: passage.cards,
        collapsed: false,
      };
      setScriptureBlocks((prev) => [newBlock, ...prev]);
      return true;
    },
    [bibles, getTranslationIdsForLookup, selectedTranslationId, showToast],
  );

  const handleRunBibleSearch = useCallback(async (query: string) => {
    const cleaned = query.trim();
    if (!cleaned) {
      setBibleSearchLastQuery('');
      setBibleSearchHits([]);
      return;
    }
    setBibleSearchBusy(true);
    try {
      const res = await getApi().searchBible(cleaned, { limit: 100 });
      if (res.ok && res.data) {
        setBibleSearchLastQuery(cleaned);
        setBibleSearchHits(res.data);
      } else {
        showToast(res.error || 'Bible search failed.', 'error');
      }
    } finally {
      setBibleSearchBusy(false);
    }
  }, [showToast]);

  const buildScriptureSlide = useCallback(
    (block: ScripturePassageBlock, card: BibleVerseCard, index: number): SongSlide => {
      const shortRef = formatBibleRefLabel(card.bookName, card.chapter, card.startVerse, card.endVerse);
      return {
        slideKey: `${block.id}:${card.key}`,
        index,
        sectionId: card.key,
        type: 'verse',
        label: shortRef,
        lyricsByLang: { ...card.textByLang },
        reference: `${shortRef} (${block.translationAbbreviation})`,
      };
    },
    [],
  );

  const handleVerseCardClick = useCallback(
    (block: ScripturePassageBlock, card: BibleVerseCard, index: number) => {
      const cur = liveStateRef.current;
      const liveSongId = `scripture:${block.id}`;
      const isAlreadyLive =
        !cur.cleared &&
        cur.songId === liveSongId &&
        cur.activeSlideIndex === index;

      if (isAlreadyLive) {
        void publishLive({
          ...cur,
          activeSlideIndex: null,
          slide: null,
          nextSlide: null,
          cleared: true,
          updatedAt: Date.now(),
        });
        return;
      }

      const slide = buildScriptureSlide(block, card, index);
      const nextCard = block.cards[index + 1];
      const nextSlide = nextCard ? buildScriptureSlide(block, nextCard, index + 1) : null;
      void publishLive({
        songId: liveSongId,
        songTitle: block.reference,
        playlistId: activePlaylistId,
        playlistItemId: activePlaylistItemId,
        activeSlideIndex: index,
        totalSlides: block.cards.length,
        slide,
        nextSlide,
        cleared: false,
        backgroundMedia: cur.backgroundMedia ?? null,
        lyricTransition: globalLyricTransition,
        mediaTransition: globalMediaTransition,
        songTemplateId: null,
        updatedAt: Date.now(),
      });
    },
    [
      activePlaylistId,
      activePlaylistItemId,
      buildScriptureSlide,
      globalLyricTransition,
      globalMediaTransition,
      publishLive,
    ],
  );

  const handleAddAdjacentVerse = useCallback(
    async (blockId: string, direction: 'prev' | 'next') => {
      const block = scriptureBlocks.find((b) => b.id === blockId);
      if (!block || block.cards.length === 0) return;
      const targetVerse =
        direction === 'prev'
          ? block.cards[0].startVerse - 1
          : block.cards[block.cards.length - 1].endVerse + 1;
      if (targetVerse < 1) return;

      const lookupIds = getTranslationIdsForLookup(block.translationId);
      const refStr = `${block.bookName} ${block.chapter}:${targetVerse}`;
      const res = await getApi().lookupPassage(refStr, lookupIds);
      if (!res.ok || !res.data || res.data.passage.cards.length === 0) {
        showToast(`Verse ${targetVerse} is not available in this translation.`, 'info');
        return;
      }
      const newCard = res.data.passage.cards[0];
      const nextCards = direction === 'prev' ? [newCard, ...block.cards] : [...block.cards, newCard];
      setScriptureBlocks((prev) =>
        prev.map((b) => {
          if (b.id !== blockId) return b;
          const cards = direction === 'prev' ? [newCard, ...b.cards] : [...b.cards, newCard];
          const firstV = cards[0].startVerse;
          const lastV = cards[cards.length - 1].endVerse;
          return {
            ...b,
            cards,
            reference: formatBibleRefLabel(b.bookName, b.chapter, firstV, lastV),
          };
        }),
      );
      if (!liveState.cleared && liveState.songId === `scripture:${blockId}` && liveState.activeSlideIndex !== null) {
        const shiftedIndex = direction === 'prev' ? liveState.activeSlideIndex + 1 : liveState.activeSlideIndex;
        const updatedBlock = { ...block, cards: nextCards };
        const nextCard = nextCards[shiftedIndex + 1];
        void publishLive({
          ...liveState,
          activeSlideIndex: shiftedIndex,
          totalSlides: nextCards.length,
          nextSlide: nextCard ? buildScriptureSlide(updatedBlock, nextCard, shiftedIndex + 1) : null,
          updatedAt: Date.now(),
        });
      }
    },
    [buildScriptureSlide, getTranslationIdsForLookup, liveState, publishLive, scriptureBlocks, showToast],
  );

  const handleJoinWithNext = useCallback((blockId: string, cardIndex: number) => {
    const block = scriptureBlocks.find((b) => b.id === blockId);
    if (!block || cardIndex < 0 || cardIndex >= block.cards.length - 1) return;
    const merged = mergeVerseCards(block.cards[cardIndex], block.cards[cardIndex + 1]);
    const nextCards = [...block.cards];
    nextCards.splice(cardIndex, 2, merged);
    setScriptureBlocks((prev) =>
      prev.map((b) => (b.id === blockId ? { ...b, cards: nextCards } : b)),
    );
    if (!liveState.cleared && liveState.songId === `scripture:${blockId}` && liveState.activeSlideIndex !== null) {
      const idx = liveState.activeSlideIndex;
      const nextIdx = idx > cardIndex ? idx - 1 : idx;
      const updatedBlock = { ...block, cards: nextCards };
      const slide = buildScriptureSlide(updatedBlock, nextCards[nextIdx], nextIdx);
      const nextCard = nextCards[nextIdx + 1];
      void publishLive({
        ...liveState,
        activeSlideIndex: nextIdx,
        totalSlides: nextCards.length,
        slide: idx === cardIndex || idx === cardIndex + 1 ? slide : liveState.slide,
        nextSlide: nextCard ? buildScriptureSlide(updatedBlock, nextCard, nextIdx + 1) : null,
        updatedAt: Date.now(),
      });
    }
  }, [buildScriptureSlide, liveState, publishLive, scriptureBlocks]);

  const handleSplitCard = useCallback((blockId: string, cardIndex: number) => {
    const block = scriptureBlocks.find((b) => b.id === blockId);
    if (!block || cardIndex < 0 || cardIndex >= block.cards.length) return;
    const parts = splitVerseCard(block.cards[cardIndex]);
    if (parts.length <= 1) return;
    const nextCards = [...block.cards];
    nextCards.splice(cardIndex, 1, ...parts);
    setScriptureBlocks((prev) =>
      prev.map((b) => (b.id === blockId ? { ...b, cards: nextCards } : b)),
    );
    if (!liveState.cleared && liveState.songId === `scripture:${blockId}` && liveState.activeSlideIndex !== null) {
      const idx = liveState.activeSlideIndex;
      const nextIdx = idx > cardIndex ? idx + (parts.length - 1) : idx;
      const updatedBlock = { ...block, cards: nextCards };
      const slide = buildScriptureSlide(updatedBlock, nextCards[nextIdx], nextIdx);
      const nextCard = nextCards[nextIdx + 1];
      void publishLive({
        ...liveState,
        activeSlideIndex: nextIdx,
        totalSlides: nextCards.length,
        slide: idx === cardIndex ? slide : liveState.slide,
        nextSlide: nextCard ? buildScriptureSlide(updatedBlock, nextCard, nextIdx + 1) : null,
        updatedAt: Date.now(),
      });
    }
  }, [buildScriptureSlide, liveState, publishLive, scriptureBlocks]);

  const handleRemoveVerseCard = useCallback((blockId: string, cardIndex: number) => {
    const block = scriptureBlocks.find((b) => b.id === blockId);
    if (!block) return;
    const nextCards = block.cards.filter((_, i) => i !== cardIndex);
    setScriptureBlocks((prev) =>
      prev
        .map((b) => {
          if (b.id !== blockId) return b;
          const cards = b.cards.filter((_, i) => i !== cardIndex);
          if (cards.length === 0) return null;
          return {
            ...b,
            cards,
            reference: formatBibleRefLabel(
              b.bookName,
              b.chapter,
              cards[0].startVerse,
              cards[cards.length - 1].endVerse,
            ),
          };
        })
        .filter((b): b is ScripturePassageBlock => b !== null),
    );
    if (!liveState.cleared && liveState.songId === `scripture:${blockId}` && liveState.activeSlideIndex !== null) {
      const idx = liveState.activeSlideIndex;
      if (nextCards.length === 0 || idx === cardIndex) {
        void publishLive({
          ...liveState,
          activeSlideIndex: null,
          slide: null,
          nextSlide: null,
          cleared: true,
          updatedAt: Date.now(),
        });
      } else {
        const nextIdx = idx > cardIndex ? idx - 1 : idx;
        const updatedBlock = { ...block, cards: nextCards };
        const nextCard = nextCards[nextIdx + 1];
        void publishLive({
          ...liveState,
          activeSlideIndex: nextIdx,
          totalSlides: nextCards.length,
          nextSlide: nextCard ? buildScriptureSlide(updatedBlock, nextCard, nextIdx + 1) : null,
          updatedAt: Date.now(),
        });
      }
    }
  }, [buildScriptureSlide, liveState, publishLive, scriptureBlocks]);

  const handleMoveScriptureBlock = useCallback((blockId: string, direction: -1 | 1) => {
    setScriptureBlocks((prev) => {
      const idx = prev.findIndex((b) => b.id === blockId);
      const target = idx + direction;
      if (idx === -1 || target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  }, []);

  const handleAddScriptureBlockToPlaylist = async (block: ScripturePassageBlock) => {
    const targetPl = playlists.find((p) => p.id === activePlaylistId);
    if (!targetPl) {
      setPlaylistModalOpen(true);
      showToast('Create a playlist first, then add Scripture passages.', 'info');
      return;
    }
    const updated: Playlist = {
      ...targetPl,
      items: [
        ...targetPl.items,
        {
          id: `item-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          songId: `scripture-${slugifySongId(block.reference, 'ref')}`,
          title: `${block.reference} (${block.translationAbbreviation})`,
          kind: 'scripture',
          scriptureRef: block.reference,
          translationId: block.translationId,
        },
      ],
    };
    await handleSavePlaylist(updated);
    showToast(`Added "${block.reference}" to "${targetPl.name}".`, 'success');
  };

  const handleSelectPlaylistItem = useCallback(
    async (playlistId: string, item: PlaylistItem) => {
      setActivePlaylistId(playlistId);
      setActivePlaylistItemId(item.id);
      if (item.kind === 'scripture' && item.scriptureRef) {
        setWorkspace('scripture');
        await handleAddScriptureReference(item.scriptureRef, item.translationId);
        return;
      }
      setWorkspace('show');
      await handleSelectSong(item.songId, playlistId, item.id);
    },
    [handleAddScriptureReference, handleSelectSong],
  );

  // Determine whether live navigation steps through Scripture verses or Song slides
  const liveScriptureBlock = useMemo(() => {
    if (!liveState.songId || !liveState.songId.startsWith('scripture:')) return null;
    const id = liveState.songId.slice('scripture:'.length);
    return scriptureBlocks.find((b) => b.id === id) || null;
  }, [liveState.songId, scriptureBlocks]);

  const activeScriptureBlock =
    workspace === 'scripture' ? liveScriptureBlock || scriptureBlocks[0] || null : null;

  const canPrevSlide = activeScriptureBlock
    ? activeScriptureBlock.cards.length > 0 &&
      !liveState.cleared &&
      liveState.songId === `scripture:${activeScriptureBlock.id}` &&
      (liveState.activeSlideIndex ?? 0) > 0
    : slides.length > 0 &&
      !liveState.cleared &&
      liveState.songId === selectedSong?.id &&
      (liveState.activeSlideIndex ?? 0) > 0;

  const canNextSlide = activeScriptureBlock
    ? activeScriptureBlock.cards.length > 0 &&
      (liveState.cleared ||
        liveState.songId !== `scripture:${activeScriptureBlock.id}` ||
        (liveState.activeSlideIndex ?? -1) < activeScriptureBlock.cards.length - 1)
    : slides.length > 0 &&
      (liveState.cleared ||
        liveState.songId !== selectedSong?.id ||
        (liveState.activeSlideIndex ?? -1) < slides.length - 1);

  const handlePrevSlide = useCallback(() => {
    if (activeScriptureBlock) {
      const liveId = `scripture:${activeScriptureBlock.id}`;
      const currentIdx =
        liveState.songId === liveId && !liveState.cleared ? liveState.activeSlideIndex ?? 0 : 0;
      const nextIdx = Math.max(0, currentIdx - 1);
      const card = activeScriptureBlock.cards[nextIdx];
      if (!card) return;
      const nextCard = activeScriptureBlock.cards[nextIdx + 1];
      void publishLive({
        songId: liveId,
        songTitle: activeScriptureBlock.reference,
        playlistId: activePlaylistId,
        playlistItemId: activePlaylistItemId,
        activeSlideIndex: nextIdx,
        totalSlides: activeScriptureBlock.cards.length,
        slide: buildScriptureSlide(activeScriptureBlock, card, nextIdx),
        nextSlide: nextCard ? buildScriptureSlide(activeScriptureBlock, nextCard, nextIdx + 1) : null,
        cleared: false,
        backgroundMedia: liveState.backgroundMedia ?? null,
        lyricTransition: globalLyricTransition,
        mediaTransition: globalMediaTransition,
        songTemplateId: null,
        updatedAt: Date.now(),
      });
      return;
    }

    if (!selectedSong || slides.length === 0) return;
    const currentIdx = liveState.songId === selectedSong.id && !liveState.cleared
      ? liveState.activeSlideIndex ?? 0
      : 0;
    const nextIdx = Math.max(0, currentIdx - 1);
    const target = slides[nextIdx];
    if (!target) return;
    void publishLive({
      songId: selectedSong.id,
      songTitle: selectedSong.title,
      playlistId: activePlaylistId,
      playlistItemId: activePlaylistItemId,
      activeSlideIndex: nextIdx,
      totalSlides: slides.length,
      slide: target,
      nextSlide: slides[nextIdx + 1] ?? null,
      cleared: false,
      backgroundMedia: liveState.backgroundMedia ?? null,
      lyricTransition: resolveEffectiveTransition(selectedSong.transition, globalLyricTransition),
      mediaTransition: globalMediaTransition,
      songTemplateId: selectedSong.templateId || null,
      updatedAt: Date.now(),
    });
  }, [
    activePlaylistId,
    activePlaylistItemId,
    activeScriptureBlock,
    buildScriptureSlide,
    globalLyricTransition,
    globalMediaTransition,
    liveState,
    publishLive,
    selectedSong,
    slides,
  ]);

  const handleNextSlide = useCallback(() => {
    if (activeScriptureBlock) {
      const liveId = `scripture:${activeScriptureBlock.id}`;
      const currentIdx =
        liveState.songId === liveId && !liveState.cleared ? liveState.activeSlideIndex ?? -1 : -1;
      const nextIdx = Math.min(activeScriptureBlock.cards.length - 1, currentIdx + 1);
      const card = activeScriptureBlock.cards[nextIdx];
      if (!card) return;
      const nextCard = activeScriptureBlock.cards[nextIdx + 1];
      void publishLive({
        songId: liveId,
        songTitle: activeScriptureBlock.reference,
        playlistId: activePlaylistId,
        playlistItemId: activePlaylistItemId,
        activeSlideIndex: nextIdx,
        totalSlides: activeScriptureBlock.cards.length,
        slide: buildScriptureSlide(activeScriptureBlock, card, nextIdx),
        nextSlide: nextCard ? buildScriptureSlide(activeScriptureBlock, nextCard, nextIdx + 1) : null,
        cleared: false,
        backgroundMedia: liveState.backgroundMedia ?? null,
        lyricTransition: globalLyricTransition,
        mediaTransition: globalMediaTransition,
        songTemplateId: null,
        updatedAt: Date.now(),
      });
      return;
    }

    if (!selectedSong || slides.length === 0) return;
    const currentIdx = liveState.songId === selectedSong.id && !liveState.cleared
      ? liveState.activeSlideIndex ?? -1
      : -1;
    const nextIdx = Math.min(slides.length - 1, currentIdx + 1);
    const target = slides[nextIdx];
    if (!target) return;
    void publishLive({
      songId: selectedSong.id,
      songTitle: selectedSong.title,
      playlistId: activePlaylistId,
      playlistItemId: activePlaylistItemId,
      activeSlideIndex: nextIdx,
      totalSlides: slides.length,
      slide: target,
      nextSlide: slides[nextIdx + 1] ?? null,
      cleared: false,
      backgroundMedia: liveState.backgroundMedia ?? null,
      lyricTransition: resolveEffectiveTransition(selectedSong.transition, globalLyricTransition),
      mediaTransition: globalMediaTransition,
      songTemplateId: selectedSong.templateId || null,
      updatedAt: Date.now(),
    });
  }, [
    activePlaylistId,
    activePlaylistItemId,
    activeScriptureBlock,
    buildScriptureSlide,
    globalLyricTransition,
    globalMediaTransition,
    liveState,
    publishLive,
    selectedSong,
    slides,
  ]);

  // Global keyboard navigation (disabled while typing or when any modal is open)
  const anyModalOpen =
    Boolean(songEditorState) ||
    playlistModalOpen ||
    displayModalState.open ||
    settingsModalState.open ||
    ipadModalOpen ||
    bibleBrowseOpen ||
    bibleImportOpen ||
    templateModalOpen ||
    Boolean(inspectingMediaId) ||
    looksModalOpen ||
    testPatternsModalOpen ||
    Boolean(actionEditorState);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (anyModalOpen) return;

      // Ctrl+F / Cmd+F in Scripture mode opens the Browse Bible picker
      if (workspace === 'scripture' && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setBibleBrowseOpen(true);
        return;
      }

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }

      if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === ' ') {
        e.preventDefault();
        handleNextSlide();
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        handlePrevSlide();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        handleClearLyrics();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [anyModalOpen, handleClearLyrics, handleNextSlide, handlePrevSlide, workspace]);

  // ---- Song CRUD handlers ----
  const handleSaveSong = async (song: Song, isNew: boolean) => {
    const res = await getApi().saveSong(song, isNew);
    if (!res.ok || !res.data) {
      throw new Error(res.error || 'Could not save song.');
    }
    const saved = res.data;
    setSongEditorState(null);
    await refreshSnapshot(saved.id);
    // Keep live state updated if operator edited the live song
    if (!liveState.cleared && liveState.songId === saved.id && liveState.activeSlideIndex !== null) {
      const updatedSlides = expandSongSlides(saved);
      const clampedIdx = Math.min(liveState.activeSlideIndex, updatedSlides.length - 1);
      const slide = updatedSlides[clampedIdx] || null;
      if (slide) {
        void publishLive({
          ...liveState,
          songTitle: saved.title,
          activeSlideIndex: clampedIdx,
          totalSlides: updatedSlides.length,
          slide,
          nextSlide: updatedSlides[clampedIdx + 1] ?? null,
          songTemplateId: saved.templateId || null,
          lyricTransition: resolveEffectiveTransition(saved.transition, globalLyricTransition),
          updatedAt: Date.now(),
        });
      }
    }
    showToast(`Saved "${saved.title}" (${saved.filename}).`, 'success');
  };

  const handleDeleteSong = async (song: Song) => {
    if (!window.confirm(`Delete "${song.title}" (${song.filename}) from your library folder?`)) {
      return;
    }
    const res = await getApi().deleteSong(song.id);
    if (!res.ok) {
      showToast(res.error || 'Could not delete song.', 'error');
      return;
    }
    if (liveState.songId === song.id) {
      handleClearLyrics();
    }
    await refreshSnapshot(null);
    showToast(`Deleted "${song.title}".`, 'info');
  };

  const handleEditSongById = async (songId: string) => {
    const res = await getApi().getSong(songId);
    if (res.ok && res.data) {
      setSongEditorState({ mode: 'edit', song: res.data });
    } else {
      showToast(res.error || 'Could not load song for editing.', 'error');
    }
  };

  // ---- Playlist handlers ----
  const handleSavePlaylist = async (pl: Playlist) => {
    const res = await getApi().savePlaylist(pl);
    if (!res.ok) {
      showToast(res.error || 'Could not save playlist.', 'error');
      return;
    }
    await refreshSnapshot(selectedSong?.id);
  };

  const handleDeletePlaylist = async (plId: string) => {
    const res = await getApi().deletePlaylist(plId);
    if (!res.ok) {
      showToast(res.error || 'Could not delete playlist.', 'error');
      return;
    }
    if (activePlaylistId === plId) {
      setActivePlaylistItemId(null);
    }
    await refreshSnapshot(selectedSong?.id);
    showToast('Playlist deleted.', 'info');
  };

  const handleAddSongToActivePlaylist = async (songId: string) => {
    const summary = songs.find((s) => s.id === songId);
    if (!summary) return;
    let targetPl = playlists.find((p) => p.id === activePlaylistId);
    if (!targetPl) {
      setPlaylistModalOpen(true);
      showToast('Create a playlist first, then click + to add songs.', 'info');
      return;
    }
    const updated: Playlist = {
      ...targetPl,
      items: [
        ...targetPl.items,
        {
          id: `item-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          songId: summary.id,
          title: summary.title,
        },
      ],
    };
    await handleSavePlaylist(updated);
    showToast(`Added "${summary.title}" to "${targetPl.name}".`, 'success');
  };

  const handleMovePlaylistItem = async (plId: string, index: number, direction: -1 | 1) => {
    const pl = playlists.find((p) => p.id === plId);
    if (!pl) return;
    const target = index + direction;
    if (target < 0 || target >= pl.items.length) return;
    const items = [...pl.items];
    const [moved] = items.splice(index, 1);
    items.splice(target, 0, moved);
    await handleSavePlaylist({ ...pl, items });
  };

  const handleRemovePlaylistItem = async (plId: string, itemId: string) => {
    const pl = playlists.find((p) => p.id === plId);
    if (!pl) return;
    await handleSavePlaylist({
      ...pl,
      items: pl.items.filter((i) => i.id !== itemId),
    });
  };

  // ---- Display & Output Window handlers ----
  const handleRefreshDisplays = async () => {
    const res = await getApi().getDisplays();
    if (res.ok && res.data) {
      setDisplays(res.data);
      showToast(`Detected ${res.data.length} display(s).`, 'info');
    }
  };

  const handleOpenOutputWindow = async (outputId: string, forcePreview: boolean) => {
    const res = await getApi().openOutputWindow(outputId, forcePreview);
    if (!res.ok) {
      showToast(res.error || 'Could not open output window.', 'error');
    }
  };

  const handleCloseOutputWindow = async (outputId: string) => {
    const res = await getApi().closeOutputWindow(outputId);
    if (!res.ok) {
      showToast(res.error || 'Could not close output window.', 'error');
    }
  };

  const handleIdentifyScreens = async () => {
    const res = await getApi().identifyScreens();
    if (!res.ok) {
      showToast(res.error || 'Could not identify screens.', 'error');
    }
  };

  // ---- Settings / Backups / ZIP handlers ----
  const handleOpenFolder = async () => {
    const res = await getApi().openLibraryFolder();
    if (!res.ok) showToast(res.error || 'Could not open folder.', 'error');
  };

  const handleChooseFolder = async () => {
    const res = await getApi().chooseLibraryFolder();
    if (res.ok && res.data) {
      applySnapshot(res.data);
      setActivePlaylistItemId(null);
      activeMessagesRef.current = [];
      activePropsRef.current = [];
      activeTestPatternsRef.current = {};
      activeSpeakerCardRef.current = null;
      setActiveMessages([]);
      setActiveProps([]);
      setActiveTestPatterns({});
      setActiveSpeakerCard(null);
      audioEngine.clearAudio();
      const freshLive: LiveState = { ...INITIAL_LIVE_STATE, updatedAt: Date.now() };
      await publishLive(freshLive, {
        studio: res.data.stageStudio,
        activeMessages: [],
        activeProps: [],
        activeTestPatterns: {},
      });
      await getApi().publishStreamState({ liveState: freshLive, activeSpeakerCard: null });
      const streamRes = await getApi().getStreamStatus();
      if (streamRes.ok && streamRes.data) setStreamStatus(streamRes.data);
      if (res.data.songs.length > 0) {
        const firstSongRes = await getApi().getSong(res.data.songs[0].id);
        setSelectedSong(firstSongRes.ok && firstSongRes.data ? firstSongRes.data : null);
      } else {
        setSelectedSong(null);
      }
      await runSearch(searchQuery);
      showToast('Library folder updated.', 'success');
    } else if (!res.ok) {
      showToast(res.error || 'Could not change library folder.', 'error');
    }
  };

  const handleRebuildIndex = async () => {
    const res = await getApi().rebuildIndex();
    if (res.ok && res.data) {
      setIndexBuiltAt(res.data.builtAt);
      setIndexSongCount(res.data.songCount);
      await runSearch(searchQuery);
      showToast(`Search index rebuilt (${res.data.songCount} songs).`, 'success');
    } else {
      showToast(res.error || 'Could not rebuild index.', 'error');
    }
  };

  const handleExportZip = async () => {
    const res = await getApi().exportLibraryZip();
    if (res.ok && res.data) {
      showToast(`Exported library ZIP successfully.`, 'success');
    } else if (!res.ok) {
      showToast(res.error || 'Could not export ZIP.', 'error');
    }
  };

  const handleImportZip = async () => {
    const res = await getApi().importLibraryZip();
    if (res.ok && res.data) {
      await refreshSnapshot(null);
      const streamRes = await getApi().getStreamStatus();
      if (streamRes.ok && streamRes.data) setStreamStatus(streamRes.data);
      const biblePart = res.data.biblesImported ? `, ${res.data.biblesImported} Bible(s)` : '';
      showToast(
        `Imported ${res.data.songsImported} song(s), ${res.data.playlistsImported} playlist(s)${biblePart}. Safety backup saved.`,
        'success',
      );
    } else if (!res.ok) {
      showToast(res.error || 'ZIP import rejected.', 'error');
    }
  };

  const handleCreateBackup = async () => {
    const res = await getApi().createBackup();
    if (res.ok && res.data) {
      await refreshSnapshot(selectedSong?.id);
      showToast(`Backup created: ${res.data.filename}`, 'success');
    } else {
      showToast(res.error || 'Could not create backup.', 'error');
    }
  };

  const handleRestoreBackup = async (filename: string) => {
    const res = await getApi().restoreBackup(filename);
    if (res.ok && res.data) {
      await refreshSnapshot(null);
      const streamRes = await getApi().getStreamStatus();
      if (streamRes.ok && streamRes.data) setStreamStatus(streamRes.data);
      showToast(
        `Restored ${res.data.songsImported} song(s). Safety backup created first.`,
        'success',
      );
    } else {
      showToast(res.error || 'Could not restore backup.', 'error');
    }
  };

  const handleWebSearch = async (query: string) => {
    const res = await getApi().openExternalSearch(query);
    if (!res.ok) showToast(res.error || 'Could not open browser search.', 'error');
  };

  // ---- iPad Chord View & Offline Exports (Phase 2) ----
  const handleRefreshIpadStatus = async () => {
    const res = await getApi().getIpadStatus();
    if (res.ok && res.data) {
      setIpadStatus(res.data);
    }
  };

  const handleStartIpadServer = async (host: string, port: number) => {
    const res = await getApi().startIpadServer({ host, port });
    if (res.ok && res.data) {
      setIpadStatus(res.data);
      setSettings((prev) => (prev ? { ...prev, ipadServerPort: res.data!.port } : prev));
      showToast(`iPad server running at ${res.data.url || 'LAN'}`, 'success');
    } else {
      showToast(res.error || 'Could not start iPad server.', 'error');
    }
  };

  const handleStopIpadServer = async () => {
    const res = await getApi().stopIpadServer();
    if (res.ok && res.data) {
      setIpadStatus(res.data);
      showToast('iPad server stopped.', 'info');
    } else {
      showToast(res.error || 'Could not stop iPad server.', 'error');
    }
  };

  const handleSetIpadPin = async (pin: string) => {
    const res = await getApi().setIpadPin({ pin });
    if (!res.ok || !res.data) {
      throw new Error(res.error || 'Could not save PIN.');
    }
    await handleRefreshIpadStatus();
    showToast('iPad PIN saved (stored securely as hash).', 'success');
  };

  const handleGenerateIpadPin = async (): Promise<string | null> => {
    const res = await getApi().setIpadPin({ generateRandom: true });
    if (!res.ok || !res.data) {
      throw new Error(res.error || 'Could not generate PIN.');
    }
    await handleRefreshIpadStatus();
    showToast('New random 6-digit PIN created. Share it once with musicians.', 'success');
    return res.data.generatedPin || null;
  };

  const handleClearIpadPin = async () => {
    const res = await getApi().clearIpadPin();
    if (res.ok) {
      await handleRefreshIpadStatus();
      showToast('iPad PIN removed.', 'info');
    } else {
      showToast(res.error || 'Could not remove PIN.', 'error');
    }
  };

  const handleExportChordPdf = async (scope: IpadOfflineScope): Promise<IpadExportResult | null> => {
    const res = await getApi().exportChordPdf({
      scope,
      songId: selectedSong?.id ?? null,
      playlistId: activePlaylistId,
    });
    if (!res.ok) {
      showToast(res.error || 'Could not export chord PDF.', 'error');
      return null;
    }
    if (res.data) {
      showToast(`Exported PDF (${res.data.songCount} song${res.data.songCount === 1 ? '' : 's'}).`, 'success');
    }
    return res.data ?? null;
  };

  const handleExportOfflineHtml = async (scope: IpadOfflineScope): Promise<IpadExportResult | null> => {
    const res = await getApi().exportOfflineHtml({
      scope,
      songId: selectedSong?.id ?? null,
      playlistId: activePlaylistId,
    });
    if (!res.ok) {
      showToast(res.error || 'Could not export offline HTML songbook.', 'error');
      return null;
    }
    if (res.data) {
      showToast(`Exported Offline HTML Songbook (${res.data.songCount} song${res.data.songCount === 1 ? '' : 's'}).`, 'success');
    }
    return res.data ?? null;
  };

  // ---- Phase 4: Templates, Transitions & Media Library handlers ----

  const handleSaveTemplate = async (template: SlideTemplate) => {
    const res = await getApi().saveTemplate(template);
    if (!res.ok || !res.data) {
      throw new Error(res.error || 'Could not save template.');
    }
    const listRes = await getApi().listTemplates();
    if (listRes.ok && listRes.data) setTemplates(listRes.data);
    showToast(`Saved template "${res.data.name}".`, 'success');
  };

  const handleDeleteTemplate = async (templateId: string) => {
    const res = await getApi().deleteTemplate(templateId);
    if (!res.ok || !res.data) {
      throw new Error(res.error || 'Could not delete template.');
    }
    setTemplates(res.data);
    showToast('Custom template deleted.', 'info');
  };

  const handleUpdateSongOverrides = async (
    song: Song,
    patch: { templateId?: string | null; transition?: TransitionSettings | null },
  ) => {
    const nextSong: Song = { ...song };
    if (patch.templateId !== undefined) {
      if (patch.templateId) nextSong.templateId = patch.templateId;
      else delete nextSong.templateId;
    }
    if (patch.transition !== undefined) {
      nextSong.transition = patch.transition;
    }
    const res = await getApi().saveSong(nextSong, false);
    if (!res.ok || !res.data) {
      showToast(res.error || 'Could not save song override.', 'error');
      return;
    }
    const saved = res.data;
    setSelectedSong(saved);
    if (liveState.songId === saved.id) {
      void publishLive({
        ...liveState,
        songTemplateId: saved.templateId || null,
        lyricTransition: resolveEffectiveTransition(saved.transition, globalLyricTransition),
        updatedAt: Date.now(),
      });
    }
  };

  const handleSaveTransitionFavorite = (name: string, tr: TransitionSettings) => {
    const nextFav: TransitionFavorite = {
      id: `fav-${Date.now().toString(36)}`,
      name,
      preset: tr.preset,
      durationMs: tr.durationMs,
      easing: tr.easing,
    };
    const next = [...transitionFavorites, nextFav].slice(-20);
    void handleSaveSettingsPatch({ transitionFavorites: next });
    showToast(`Saved transition favorite "${name}".`, 'success');
  };

  const handleDeleteTransitionFavorite = (favId: string) => {
    const next = transitionFavorites.filter((f) => f.id !== favId);
    void handleSaveSettingsPatch({ transitionFavorites: next });
  };

  const handleRefreshMediaLibrary = async () => {
    const res = await getApi().getMediaLibrary();
    if (res.ok && res.data) {
      setMediaLibrary(res.data);
    }
  };

  const handleImportMedia = async () => {
    const res = await getApi().importMediaDialog();
    if (!res.ok) {
      showToast(res.error || 'Could not import media.', 'error');
      return;
    }
    if (!res.data) return;
    await handleRefreshMediaLibrary();
    const { imported, rejected } = res.data;
    if (imported.length > 0 && rejected.length === 0) {
      showToast(`Imported ${imported.length} media file(s).`, 'success');
    } else if (imported.length > 0 && rejected.length > 0) {
      showToast(`Imported ${imported.length}, rejected ${rejected.length}: ${rejected[0]}`, 'info');
    } else if (rejected.length > 0) {
      showToast(`Rejected: ${rejected[0]}`, 'error');
    }
  };

  const handleUpdateMediaItem = async (itemId: string, patch: Partial<MediaItem>) => {
    const res = await getApi().updateMediaItem(itemId, patch);
    if (!res.ok || !res.data) {
      throw new Error(res.error || 'Could not save media changes.');
    }
    await handleRefreshMediaLibrary();
    if (liveState.backgroundMedia?.itemId === itemId) {
      const bgState = toMediaBackgroundState(res.data, liveState.backgroundMedia.revision);
      void publishLive({
        ...liveState,
        backgroundMedia: bgState,
        updatedAt: Date.now(),
      });
    }
    showToast(`Updated "${res.data.name}".`, 'success');
  };

  const handleDeleteMediaItem = async (itemId: string) => {
    const res = await getApi().deleteMediaItem(itemId);
    if (!res.ok || !res.data) {
      throw new Error(res.error || 'Could not delete media.');
    }
    setMediaLibrary(res.data);
    if (liveState.backgroundMedia?.itemId === itemId) {
      handleClearMedia();
    }
    showToast('Media deleted.', 'info');
  };

  const handleCreateMediaPlaylist = async (name: string) => {
    const res = await getApi().createMediaPlaylist(name);
    if (!res.ok) {
      showToast(res.error || 'Could not create media playlist.', 'error');
      return;
    }
    await handleRefreshMediaLibrary();
    showToast(`Created media playlist "${name}".`, 'success');
  };

  const handleDeleteMediaPlaylist = async (playlistId: string) => {
    const res = await getApi().deleteMediaPlaylist(playlistId);
    if (!res.ok || !res.data) {
      showToast(res.error || 'Could not delete media playlist.', 'error');
      return;
    }
    setMediaLibrary(res.data);
    showToast('Media playlist deleted.', 'info');
  };

  const handleToggleMediaPlaylistMembership = async (
    playlistId: string,
    itemId: string,
    member: boolean,
  ) => {
    const res = member
      ? await getApi().addMediaToPlaylist(playlistId, itemId)
      : await getApi().removeMediaFromPlaylist(playlistId, itemId);
    if (!res.ok) {
      showToast(res.error || 'Could not update media playlist.', 'error');
      return;
    }
    await handleRefreshMediaLibrary();
  };

  const handleCleanUpUnlinkedMedia = async () => {
    if (!window.confirm('Remove unused files in your library media/ folder that are not listed in ChurchDesk?')) {
      return;
    }
    const res = await getApi().cleanUpUnlinkedMedia();
    if (!res.ok || !res.data) {
      showToast(res.error || 'Clean up failed.', 'error');
      return;
    }
    if (res.data.removedCount === 0) {
      showToast('No unused media files found.', 'info');
    } else {
      showToast(`Cleaned up ${res.data.removedCount} unused media file(s).`, 'success');
    }
  };

  // ---- Phase 5: Stage Display, Timers, Messages, Props, Looks A-D, Actions & Test Patterns ----

  const syncLiveStudioOnly = useCallback(
    (overrides: {
      activeMessages?: ActiveMessageState[];
      activeProps?: ActivePropState[];
      activeTestPatterns?: Record<string, TestPatternType>;
    }) => {
      if (overrides.activeMessages !== undefined) {
        activeMessagesRef.current = overrides.activeMessages;
        setActiveMessages(overrides.activeMessages);
      }
      if (overrides.activeProps !== undefined) {
        activePropsRef.current = overrides.activeProps;
        setActiveProps(overrides.activeProps);
      }
      if (overrides.activeTestPatterns !== undefined) {
        activeTestPatternsRef.current = overrides.activeTestPatterns;
        setActiveTestPatterns(overrides.activeTestPatterns);
      }
      void publishLive(
        {
          ...liveStateRef.current,
          updatedAt: Date.now(),
        },
        overrides,
      );
    },
    [publishLive],
  );

  const handleSelectLook = useCallback(
    (lookId: string) => {
      const s = studioStateRef.current;
      if (!s.looks.some((l) => l.id === lookId)) return;
      commitStudioAndSync({ ...s, activeLookId: lookId });
    },
    [commitStudioAndSync],
  );

  const handleRecallLookSlot = useCallback(
    (slotIndex: 0 | 1 | 2 | 3) => {
      const { nextState, recalledLook } = recallLookSlot(studioStateRef.current, slotIndex);
      if (!recalledLook) return;
      commitStudioAndSync(nextState);
    },
    [commitStudioAndSync],
  );

  const handleSaveLooks = useCallback(
    (looks: AudienceLook[], lookSlots: LookSlots, activeLookId: string) => {
      commitStudioAndSync({
        ...studioStateRef.current,
        looks,
        lookSlots,
        activeLookId,
      });
      showToast('Audience Looks saved.', 'success');
    },
    [commitStudioAndSync, showToast],
  );

  const handleUpdateMessages = useCallback(
    (nextMessages: StageMessageItem[]) => {
      commitStudioAndSync(
        { ...studioStateRef.current, messages: nextMessages },
        { immediate: false },
      );
    },
    [commitStudioAndSync],
  );

  const handleUpdateVariables = useCallback(
    (nextVariables: Record<string, string>) => {
      commitStudioAndSync(
        { ...studioStateRef.current, customVariables: nextVariables },
        { immediate: false },
      );
    },
    [commitStudioAndSync],
  );

  const handleShowMessage = useCallback(
    (msg: StageMessageItem) => {
      const now = Date.now();
      const active = toActiveMessage(msg, now);
      const nextMsgs = [
        ...activeMessagesRef.current.filter((m) => m.id !== msg.id),
        active,
      ];
      syncLiveStudioOnly({ activeMessages: nextMsgs });
    },
    [syncLiveStudioOnly],
  );

  const handleFlashMessage = useCallback(
    (item: StageMessageItem) => {
      const now = Date.now();
      const flashSec = item.dismissSec > 0 ? item.dismissSec : 5;
      const active = toActiveMessage({ ...item, dismissSec: flashSec }, now);
      const nextMsgs = [
        ...activeMessagesRef.current.filter((m) => m.id !== item.id),
        active,
      ];
      syncLiveStudioOnly({ activeMessages: nextMsgs });
    },
    [syncLiveStudioOnly],
  );

  const handleHideMessage = useCallback(
    (msgId: string) => {
      const nextMsgs = activeMessagesRef.current.filter((m) => m.id !== msgId);
      syncLiveStudioOnly({ activeMessages: nextMsgs });
    },
    [syncLiveStudioOnly],
  );

  const handleClearMessages = useCallback(() => {
    syncLiveStudioOnly({ activeMessages: [] });
  }, [syncLiveStudioOnly]);

  const handleTogglePropLive = useCallback(
    (prop: PropItem) => {
      const existing = activePropsRef.current.some((p) => p.id === prop.id);
      const nextProps = existing
        ? activePropsRef.current.filter((p) => p.id !== prop.id)
        : [...activePropsRef.current, toActiveProp(prop, Date.now())];
      syncLiveStudioOnly({ activeProps: nextProps });
    },
    [syncLiveStudioOnly],
  );

  const handleSavePropItem = useCallback(
    (prop: PropItem) => {
      const s = studioStateRef.current;
      const exists = s.props.some((p) => p.id === prop.id);
      const nextList = exists
        ? s.props.map((p) => (p.id === prop.id ? prop : p))
        : [...s.props, prop];
      const nextActiveProps = activePropsRef.current.map((ap) => {
        if (ap.id !== prop.id) return ap;
        const autoClearSec = Math.max(0, Math.min(3600, Math.round(prop.autoClearSec || 0)));
        return {
          ...ap,
          name: prop.name,
          text: prop.text,
          position: prop.position,
          textColor: prop.textColor,
          bgColor: prop.bgColor,
          bgOpacity: prop.bgOpacity,
          fontScale: prop.fontScale,
          targetCategories: [...prop.targetCategories],
          expiresAtMs: autoClearSec > 0 ? ap.shownAtMs + autoClearSec * 1000 : null,
        };
      });
      commitStudioAndSync(
        { ...s, props: nextList },
        { immediate: true, props: nextActiveProps },
      );
      showToast(`Saved prop "${prop.name}".`, 'success');
    },
    [commitStudioAndSync, showToast],
  );

  const handleDeletePropItem = useCallback(
    (propId: string) => {
      const s = studioStateRef.current;
      const nextList = s.props.filter((p) => p.id !== propId);
      const nextActiveProps = activePropsRef.current.filter((p) => p.id !== propId);
      commitStudioAndSync(
        { ...s, props: nextList },
        { immediate: true, props: nextActiveProps },
      );
      showToast('Prop deleted.', 'info');
    },
    [commitStudioAndSync, showToast],
  );

  const handleClearProps = useCallback(() => {
    syncLiveStudioOnly({ activeProps: [] });
  }, [syncLiveStudioOnly]);

  const handleUpdateStageTimers = useCallback(
    (next: StageTimer[]) => {
      commitStudioAndSync({ ...studioStateRef.current, stageTimers: next });
    },
    [commitStudioAndSync],
  );

  const handleUpdateGeneralTimers = useCallback(
    (next: StageTimer[]) => {
      commitStudioAndSync({ ...studioStateRef.current, generalTimers: next });
    },
    [commitStudioAndSync],
  );

  const handleUpdateStageConfig = useCallback(
    (next: StageDisplayConfig) => {
      commitStudioAndSync(
        { ...studioStateRef.current, stageConfig: next },
        { immediate: false },
      );
    },
    [commitStudioAndSync],
  );

  const handleFlashStage = useCallback(() => {
    const s = studioStateRef.current;
    const nextConfig: StageDisplayConfig = {
      ...s.stageConfig,
      flashNonce: (s.stageConfig.flashNonce || 0) + 1,
    };
    commitStudioAndSync({ ...s, stageConfig: nextConfig });
  }, [commitStudioAndSync]);

  const handleRunAction = useCallback(
    (action: ActionItem) => {
      const now = Date.now();
      const hasClearAll = action.steps.some((s) => s.type === 'clear-all');
      const result = executeActionSteps({
        action,
        studioState: studioStateRef.current,
        activeMessages: activeMessagesRef.current,
        activeProps: activePropsRef.current,
        nowMs: now,
      });
      persistStudioState(result.nextStudio, true);
      activeMessagesRef.current = result.nextActiveMessages;
      activePropsRef.current = result.nextActiveProps;
      setActiveMessages(result.nextActiveMessages);
      setActiveProps(result.nextActiveProps);

      if (hasClearAll) {
        activeSpeakerCardRef.current = null;
        setActiveSpeakerCard(null);
        audioEngine.clearAudio();
      }

      const cur = liveStateRef.current;
      const nextLive: LiveState = {
        ...cur,
        ...(result.clearLyrics
          ? { activeSlideIndex: null, slide: null, nextSlide: null, cleared: true }
          : {}),
        ...(result.clearMedia ? { backgroundMedia: null } : {}),
        updatedAt: now,
      };
      void publishLive(nextLive, {
        studio: result.nextStudio,
        activeMessages: result.nextActiveMessages,
        activeProps: result.nextActiveProps,
      });
      if (hasClearAll) {
        void getApi().publishStreamState({ liveState: nextLive, activeSpeakerCard: null });
      }
      showToast(`Ran action "${action.name}".`, 'info');
    },
    [persistStudioState, publishLive, showToast],
  );

  const handleSaveAction = useCallback(
    (action: ActionItem) => {
      const s = studioStateRef.current;
      const exists = s.actions.some((a) => a.id === action.id);
      const nextActions = exists
        ? s.actions.map((a) => (a.id === action.id ? action : a))
        : [...s.actions, action];
      commitStudioAndSync({ ...s, actions: nextActions });
      showToast(`Saved action "${action.name}".`, 'success');
    },
    [commitStudioAndSync, showToast],
  );

  const handleDeleteAction = useCallback(
    (actionId: string) => {
      const s = studioStateRef.current;
      const nextActions = s.actions.filter((a) => a.id !== actionId);
      commitStudioAndSync({ ...s, actions: nextActions });
      showToast('Action deleted.', 'info');
    },
    [commitStudioAndSync, showToast],
  );

  const handleSetTestPattern = useCallback(
    (target: string | 'all', pattern: TestPatternType | null) => {
      let nextPatterns: Record<string, TestPatternType>;
      if (target === 'all') {
        if (pattern === null) {
          nextPatterns = {};
        } else {
          nextPatterns = {};
          const outs = settings?.outputs || [];
          for (const o of outs) {
            nextPatterns[o.id] = pattern;
          }
        }
      } else {
        nextPatterns = { ...activeTestPatternsRef.current };
        if (pattern === null) {
          delete nextPatterns[target];
        } else {
          nextPatterns[target] = pattern;
        }
      }
      syncLiveStudioOnly({ activeTestPatterns: nextPatterns });
    },
    [settings?.outputs, syncLiveStudioOnly],
  );

  // ---- Phase 6: Broadcast Lower Thirds, Speaker Cards, Stream Links, NDI & Audio ----

  const handleUpdateLowerThird = useCallback(
    (nextLt: LowerThirdConfig) => {
      if (!settings) return;
      const validated = validateLowerThirdConfig(nextLt, settings.lowerThird);
      const primaryStream = settings.outputs.find((o) => o.category === 'STREAM');
      if (
        primaryStream &&
        primaryStream.languages.join(',') !== validated.languages.join(',')
      ) {
        const nextOutputs = settings.outputs.map((o) =>
          o.id === primaryStream.id ? { ...o, languages: [...validated.languages] } : o,
        );
        void handleSaveSettingsPatch({ lowerThird: validated, outputs: nextOutputs });
      } else {
        void handleSaveSettingsPatch({ lowerThird: validated });
      }
    },
    [handleSaveSettingsPatch, settings],
  );

  const handleToggleStreamLanguage = useCallback(
    (langCode: string) => {
      if (!settings) return;
      const currentLt = settings.lowerThird ?? createDefaultLowerThirdConfig();
      const has = currentLt.languages.includes(langCode);
      const nextRaw = has
        ? currentLt.languages.filter((c) => c !== langCode)
        : [...currentLt.languages, langCode];
      const nextLangs = nextRaw.length > 0 ? nextRaw : ['en'];
      const nextLt: LowerThirdConfig = { ...currentLt, languages: nextLangs };
      const primaryStream = settings.outputs.find((o) => o.category === 'STREAM');
      if (primaryStream) {
        const nextOutputs = settings.outputs.map((o) =>
          o.id === primaryStream.id ? { ...o, languages: [...nextLangs] } : o,
        );
        void handleSaveSettingsPatch({ lowerThird: nextLt, outputs: nextOutputs });
      } else {
        void handleSaveSettingsPatch({ lowerThird: nextLt });
      }
    },
    [handleSaveSettingsPatch, settings],
  );

  const handleUpdateSpeakerCards = useCallback(
    (nextCards: SpeakerCardItem[]) => {
      void handleSaveSettingsPatch({ speakerCards: nextCards });
    },
    [handleSaveSettingsPatch],
  );

  const handleShowSpeakerCard = useCallback((card: SpeakerCardItem) => {
    const active = toActiveSpeakerCard(card, Date.now());
    activeSpeakerCardRef.current = active;
    setActiveSpeakerCard(active);
    void getApi().publishStreamState({
      liveState: liveStateRef.current,
      activeSpeakerCard: active,
    });
  }, []);

  const handleHideSpeakerCard = useCallback(() => {
    activeSpeakerCardRef.current = null;
    setActiveSpeakerCard(null);
    void getApi().publishStreamState({
      liveState: liveStateRef.current,
      activeSpeakerCard: null,
    });
  }, []);

  const handleSaveStreamServerSettings = useCallback(
    (patch: Partial<StreamServerSettings>) => {
      if (!settings) return;
      const current = settings.streamServer ?? {
        port: DEFAULT_STREAM_PORT,
        host: '127.0.0.1',
        streamToken: '',
        localReadOnlyNoToken: false,
      };
      void handleSaveSettingsPatch({
        streamServer: { ...current, ...patch },
      });
    },
    [handleSaveSettingsPatch, settings],
  );

  const handleRefreshStreamStatus = useCallback(async () => {
    const res = await getApi().getStreamStatus();
    if (res.ok && res.data) {
      setStreamStatus(res.data);
    }
  }, []);

  const handleStartStreamServer = useCallback(
    async (host: string, port: number) => {
      const res = await getApi().startStreamServer({ host, port });
      if (res.ok && res.data) {
        setStreamStatus(res.data);
        showToast(
          `Stream Server running on ${res.data.host}:${res.data.port}`,
          'success',
        );
      } else {
        showToast(res.error || 'Could not start Stream Server.', 'error');
      }
    },
    [showToast],
  );

  const handleStopStreamServer = useCallback(async () => {
    const res = await getApi().stopStreamServer();
    if (res.ok && res.data) {
      setStreamStatus(res.data);
      showToast('Stream Server stopped.', 'info');
    } else {
      showToast(res.error || 'Could not stop Stream Server.', 'error');
    }
  }, [showToast]);

  const handleRefreshStreamToken = useCallback(async () => {
    const res = await getApi().refreshStreamToken();
    if (res.ok && res.data) {
      setStreamStatus(res.data);
      showToast('Stream token refreshed. Update your OBS / vMix URLs.', 'info');
    } else {
      showToast(res.error || 'Could not refresh Stream token.', 'error');
    }
  }, [showToast]);

  const handleOpenStreamPreview = useCallback(async () => {
    const res = await getApi().openStreamPreview();
    if (!res.ok) {
      showToast(res.error || 'Could not open Stream preview in browser.', 'error');
    }
  }, [showToast]);

  const handleRefreshNdiStatus = useCallback(async () => {
    const res = await getApi().getNdiStatus();
    if (res.ok && res.data) {
      setNdiStatus(res.data);
    } else {
      showToast(res.error || 'Could not inspect NDI runtime status.', 'error');
    }
  }, [showToast]);

  const handleUpdateAudioSettings = useCallback(
    (patch: Partial<AudioRoutingSettings>) => {
      if (!settings) return;
      const current = settings.audio ?? createDefaultAudioRoutingSettings();
      void handleSaveSettingsPatch({ audio: { ...current, ...patch } });
    },
    [handleSaveSettingsPatch, settings],
  );

  // Phase 7 handlers
  const handleSavePresentation = useCallback(
    async (deck: PresentationDeck) => {
      const res = await getApi().savePresentation(deck);
      if (res.ok && res.data) {
        const saved = res.data;
        setPresentations((prev) => {
          const exists = prev.some((d) => d.id === saved.id);
          return exists ? prev.map((d) => (d.id === saved.id ? saved : d)) : [saved, ...prev];
        });
      } else {
        showToast(res.error || 'Could not save presentation.', 'error');
      }
    },
    [showToast],
  );

  const handleDeletePresentation = useCallback(
    async (deckId: string) => {
      const res = await getApi().deletePresentation(deckId);
      if (res.ok && res.data) {
        setPresentations(res.data);
        setActivePresentationId((prev) => (prev === deckId ? res.data?.[0]?.id || null : prev));
        if (liveStateRef.current.songId === `presentation:${deckId}`) {
          handleClearLyrics();
        }
        showToast('Presentation deleted.', 'info');
      } else {
        showToast(res.error || 'Could not delete presentation.', 'error');
      }
    },
    [handleClearLyrics, showToast],
  );

  const handleImportPresentation = useCallback(async () => {
    const res = await getApi().importPresentationDialog();
    if (!res.ok) {
      showToast(res.error || 'Presentation import failed.', 'error');
      return;
    }
    if (!res.data) return;
    const saved = res.data.deck;
    setPresentations((prev) => [saved, ...prev.filter((d) => d.id !== saved.id)]);
    setActivePresentationId(saved.id);
    setWorkspace('presentations');
    showToast(`Imported "${saved.title}" (${saved.slides.length} slides).`, 'success');
  }, [showToast]);

  const handlePresentSlide = useCallback(
    (deck: PresentationDeck, slideIndex: number) => {
      const slide = deck.slides[slideIndex];
      if (!slide) return;
      const nextIdx = getNextPresentationSlideIndex(slideIndex, deck.slides.length, deck.loopSlides);
      const nextSlideObj = nextIdx !== null ? deck.slides[nextIdx] : null;
      const showStream = shouldShowPresentationSlideOnStream(deck, slide);
      const liveSlide: SongSlide = {
        slideKey: `pres:${deck.id}:${slideIndex}`,
        index: slideIndex,
        sectionId: slide.id,
        type: 'verse',
        label: slide.title || `Slide ${slideIndex + 1}`,
        lyricsByLang: { en: slide.body || slide.title || '' },
        presentationMeta: {
          deckId: deck.id,
          deckTitle: deck.title,
          slideTitle: slide.title,
          backgroundColor: slide.backgroundColor,
          textColor: slide.textColor,
          backgroundMediaUrl: slide.backgroundMediaUrl,
          showOnStream: showStream,
        },
      };
      const nextLiveSlide: SongSlide | null = nextSlideObj
        ? {
            slideKey: `pres:${deck.id}:${nextIdx}`,
            index: nextIdx!,
            sectionId: nextSlideObj.id,
            type: 'verse',
            label: nextSlideObj.title || `Slide ${nextIdx! + 1}`,
            lyricsByLang: { en: nextSlideObj.body || nextSlideObj.title || '' },
          }
        : null;
      void publishLive({
        ...liveStateRef.current,
        songId: `presentation:${deck.id}`,
        songTitle: deck.title,
        activeSlideIndex: slideIndex,
        totalSlides: deck.slides.length,
        slide: liveSlide,
        nextSlide: nextLiveSlide,
        cleared: false,
        updatedAt: Date.now(),
      });
    },
    [publishLive],
  );

  const handleImportProPresenterSongs = useCallback(
    async (songsToAdd: Song[]) => {
      let added = 0;
      for (const s of songsToAdd) {
        const res = await getApi().saveSong(s, true);
        if (res.ok) added += 1;
      }
      const snap = await getApi().getSnapshot();
      if (snap.ok && snap.data) applySnapshot(snap.data);
      showToast(`Imported ${added} song(s) from ProPresenter.`, 'success');
    },
    [applySnapshot, showToast],
  );

  // Load Phase 7 runtime status & listen for Phone Remote / MCP events
  useEffect(() => {
    void getApi().getRemoteStatus().then((r) => r.ok && r.data && setRemoteStatus(r.data));
    void getApi().getMcpStatus().then((r) => r.ok && r.data && setMcpStatus(r.data));
    void getApi().getExternalToolsStatus().then((r) => r.ok && r.data && setExternalTools(r.data));
    void getApi().getUpdateState().then((r) => r.ok && r.data && setUpdateState(r.data));

    const unsubRemote = getApi().onRemoteStatusChanged((s) => setRemoteStatus(s));
    const unsubMcp = getApi().onMcpStatusChanged((s) => setMcpStatus(s));
    const unsubUpdate = getApi().onUpdateStateChanged((s) => {
      setUpdateState(s);
      if (s.canRestartToInstall) {
        showToast(`Update v${s.availableVersion} ready — open Settings → Updates to restart.`, 'success');
      }
    });
    const unsubMut = getApi().onLibraryMutated(() => {
      void getApi().getSnapshot().then((r) => r.ok && r.data && applySnapshot(r.data));
    });
    return () => {
      unsubRemote();
      unsubMcp();
      unsubUpdate();
      unsubMut();
    };
  }, [applySnapshot, showToast]);

  // Execute Phone Remote control commands
  useEffect(() => {
    const unsub = getApi().onRemoteCommand((cmd: RemoteCommand) => {
      switch (cmd.type) {
        case 'prev-slide':
          handlePrevSlide();
          break;
        case 'next-slide':
          handleNextSlide();
          break;
        case 'goto-slide': {
          const cur = liveStateRef.current;
          if (cur.songId?.startsWith('presentation:')) {
            const deckId = cur.songId.slice('presentation:'.length);
            const deck = presentations.find((d) => d.id === deckId);
            if (deck) handlePresentSlide(deck, cmd.index);
          } else if (selectedSong && slides[cmd.index]) {
            handleSlideClick(slides[cmd.index]);
          }
          break;
        }
        case 'clear-lyrics':
          handleClearLyrics();
          break;
        case 'clear-everything':
          handleClearEverything();
          break;
        case 'toggle-blank': {
          const targetOut = settings?.outputs.find(
            (o) => o.category.toLowerCase() === cmd.target,
          );
          if (targetOut) handleToggleBlankOutput(targetOut.id);
          break;
        }
        case 'recall-look':
          handleRecallLookSlot(cmd.slotIndex);
          break;
        case 'timer-action': {
          const curTimers = studioStateRef.current.stageTimers;
          if (curTimers.length === 0) break;
          const now = Date.now();
          const idx = Math.max(0, curTimers.findIndex((t) => t.status === 'running'));
          const next = curTimers.map((t, i) => {
            if (i !== idx) return t;
            if (cmd.action === 'start') {
              return { ...t, status: 'running' as const, endTargetMs: now + t.remainingSec * 1000 };
            }
            if (cmd.action === 'pause') {
              return { ...t, status: 'paused' as const, endTargetMs: null };
            }
            if (cmd.action === 'reset') {
              return { ...t, status: 'stopped' as const, remainingSec: t.durationSec, endTargetMs: null };
            }
            if (cmd.action === 'minus-1m') {
              const rem = Math.max(0, t.remainingSec - 60);
              return { ...t, remainingSec: rem, endTargetMs: t.status === 'running' ? now + rem * 1000 : null };
            }
            const rem = t.remainingSec + 60;
            return { ...t, remainingSec: rem, endTargetMs: t.status === 'running' ? now + rem * 1000 : null };
          });
          handleUpdateStageTimers(next);
          break;
        }
        case 'stage-message': {
          const curCfg = studioStateRef.current.stageConfig;
          const nextCfg = {
            ...curCfg,
            quickMessage: {
              ...curCfg.quickMessage,
              text: cmd.clear ? '' : cmd.text,
              visible: !cmd.clear && Boolean(cmd.text.trim()),
            },
          };
          handleUpdateStageConfig(nextCfg);
          break;
        }
        case 'select-playlist-item': {
          const pl = playlists.find((p) => p.id === activePlaylistId) || playlists[0];
          const item = pl?.items.find((it) => it.id === cmd.itemId);
          if (pl && item) {
            void handleSelectPlaylistItem(pl.id, item);
          }
          break;
        }
      }
    });
    return () => unsub();
  }, [
    activePlaylistId,
    handleClearEverything,
    handleClearLyrics,
    handleNextSlide,
    handlePresentSlide,
    handlePrevSlide,
    handleRecallLookSlot,
    handleSelectPlaylistItem,
    handleSlideClick,
    handleToggleBlankOutput,
    handleUpdateStageConfig,
    handleUpdateStageTimers,
    playlists,
    presentations,
    selectedSong,
    settings,
    slides,
  ]);

  // Publish live state snapshots to connected Phone Remotes
  useEffect(() => {
    if (!remoteStatus.running) return;
    const pl = playlists.find((p) => p.id === activePlaylistId) || playlists[0] || null;
    const primaryTimer =
      studioState.stageTimers.find((t) => t.status === 'running') ||
      studioState.stageTimers[0] ||
      null;
    const slideLabels =
      liveState.songId?.startsWith('presentation:')
        ? (() => {
            const deckId = liveState.songId.slice('presentation:'.length);
            const deck = presentations.find((d) => d.id === deckId);
            return (deck?.slides || []).map((s, idx) => ({
              index: idx,
              label: s.title || `Slide ${idx + 1}`,
              preview: s.body.split('\n')[0] || '',
            }));
          })()
        : slides.map((s) => ({
            index: s.index,
            label: s.label,
            preview: (s.lyricsByLang.en || Object.values(s.lyricsByLang)[0] || '').split('\n')[0] || '',
          }));

    const snap: RemoteLiveSnapshot = {
      songId: liveState.songId,
      songTitle: liveState.songTitle,
      activeSlideIndex: liveState.activeSlideIndex,
      totalSlides: liveState.totalSlides,
      currentLabel: liveState.slide?.label || '',
      currentText:
        liveState.slide?.lyricsByLang?.en ||
        (liveState.slide ? Object.values(liveState.slide.lyricsByLang)[0] || '' : ''),
      nextText:
        liveState.nextSlide?.lyricsByLang?.en ||
        (liveState.nextSlide ? Object.values(liveState.nextSlide.lyricsByLang)[0] || '' : ''),
      cleared: liveState.cleared,
      outputs: (settings?.outputs || []).map((o) => ({
        id: o.id,
        name: o.name,
        category: o.category,
        blanked: o.blanked,
      })),
      timerLabel: primaryTimer?.name || 'Stage Timer',
      timerRemainingSec: primaryTimer?.remainingSec || 0,
      timerRunning: primaryTimer?.status === 'running',
      activeLookId: studioState.activeLookId,
      lookSlots: (['A', 'B', 'C', 'D'] as const).map((slot, idx) => {
        const lid = studioState.lookSlots[idx] || null;
        const look = lid ? studioState.looks.find((l) => l.id === lid) : null;
        return { slot, lookId: lid, name: look?.name || slot };
      }),
      playlistName: pl?.name || 'Playlist',
      playlistItems: (pl?.items || []).map((it) => ({
        id: it.id,
        songId: it.songId,
        title: it.title,
        active: it.id === activePlaylistItemId,
      })),
      slideLabels,
      updatedAt: Date.now(),
    };
    void getApi().publishRemoteState(snap);
  }, [
    activePlaylistId,
    activePlaylistItemId,
    liveState,
    playlists,
    presentations,
    remoteStatus.running,
    settings,
    slides,
    studioState,
  ]);

  // Global custom keyboard shortcuts (Phase 7)
  useEffect(() => {
    const map = settings?.shortcuts ?? createDefaultShortcutMap();
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (matchesShortcut(e, map.focusSearch)) {
        e.preventDefault();
        const searchEl = document.querySelector<HTMLInputElement>('input[placeholder*="Search" i]');
        searchEl?.focus();
        return;
      }
      if (isEditable) return;

      if (matchesShortcut(e, map.nextSlide)) {
        e.preventDefault();
        handleNextSlide();
      } else if (matchesShortcut(e, map.prevSlide)) {
        e.preventDefault();
        handlePrevSlide();
      } else if (matchesShortcut(e, map.clearLyrics)) {
        e.preventDefault();
        handleClearLyrics();
      } else if (matchesShortcut(e, map.clearEverything)) {
        e.preventDefault();
        handleClearEverything();
      } else if (matchesShortcut(e, map.blankAudience)) {
        e.preventDefault();
        const out = settings?.outputs.find((o) => o.category === 'AUDIENCE');
        if (out) handleToggleBlankOutput(out.id);
      } else if (matchesShortcut(e, map.blankStream)) {
        e.preventDefault();
        const out = settings?.outputs.find((o) => o.category === 'STREAM');
        if (out) handleToggleBlankOutput(out.id);
      } else if (matchesShortcut(e, map.blankStage)) {
        e.preventDefault();
        const out = settings?.outputs.find((o) => o.category === 'STAGE');
        if (out) handleToggleBlankOutput(out.id);
      } else if (matchesShortcut(e, map.lookA)) {
        e.preventDefault();
        handleRecallLookSlot(0);
      } else if (matchesShortcut(e, map.lookB)) {
        e.preventDefault();
        handleRecallLookSlot(1);
      } else if (matchesShortcut(e, map.lookC)) {
        e.preventDefault();
        handleRecallLookSlot(2);
      } else if (matchesShortcut(e, map.lookD)) {
        e.preventDefault();
        handleRecallLookSlot(3);
      } else if (matchesShortcut(e, map.workspaceShow)) {
        e.preventDefault();
        setWorkspace('show');
      } else if (matchesShortcut(e, map.workspaceScripture)) {
        e.preventDefault();
        setWorkspace('scripture');
      } else if (matchesShortcut(e, map.workspacePresentations)) {
        e.preventDefault();
        setWorkspace('presentations');
      } else if (matchesShortcut(e, map.workspaceMessages)) {
        e.preventDefault();
        setWorkspace('messages');
      } else if (matchesShortcut(e, map.workspaceStage)) {
        e.preventDefault();
        setWorkspace('stage');
      } else if (matchesShortcut(e, map.workspaceBroadcast)) {
        e.preventDefault();
        setWorkspace('broadcast');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleClearEverything,
    handleClearLyrics,
    handleNextSlide,
    handlePrevSlide,
    handleRecallLookSlot,
    handleToggleBlankOutput,
    settings,
  ]);

  if (loading || !settings) {
    return (
      <div className="app-shell" style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ color: 'var(--text-secondary)', fontSize: 14 }}>Loading ChurchDesk library…</div>
      </div>
    );
  }

  const previewOutput: OutputConfig | undefined =
    settings.outputs.find((o) => o.id === previewOutputId) || settings.outputs[0];
  const previewLanguages =
    previewOutput && previewOutput.languages.length > 0 ? previewOutput.languages : ['en'];
  const stageOutput =
    settings.outputs.find((o) => o.category === 'STAGE') || previewOutput;
  const stageLanguages =
    stageOutput && stageOutput.languages.length > 0 ? stageOutput.languages : ['en'];
  const primaryBibleSummary =
    bibles.find((b) => b.id === selectedTranslationId) || bibles[0] || null;
  const activeLook = getActiveLook(studioState);

  return (
    <div className="app-shell">
      <TopBar
        workspace={workspace}
        openOutputCount={openOutputIds.length}
        hasLiveSlide={!liveState.cleared && liveState.slide !== null}
        ipadServerRunning={ipadStatus.running}
        ipadConnectedClients={ipadStatus.connectedClients}
        remoteServerRunning={remoteStatus.running}
        remoteConnectedClients={remoteStatus.connectedClients}
        streamServerRunning={streamStatus.running}
        streamConnectedClients={streamStatus.connectedClients}
        updateReady={updateState.canRestartToInstall}
        looks={studioState.looks}
        lookSlots={studioState.lookSlots}
        activeLookId={studioState.activeLookId}
        onSelectWorkspace={setWorkspace}
        onSelectLook={handleSelectLook}
        onRecallLookSlot={handleRecallLookSlot}
        onOpenLooksModal={() => setLooksModalOpen(true)}
        onNewSong={() => setSongEditorState({ mode: 'new', song: createEmptySong('en') })}
        onQuickImport={() =>
          setSongEditorState({ mode: 'quick-import', song: createEmptySong('en') })
        }
        onOpenTemplates={() => setTemplateModalOpen(true)}
        onOpenVideoStudio={() => setVideoStudioOpen(true)}
        onOpenIpadChords={() => {
          void handleRefreshIpadStatus();
          setIpadModalOpen(true);
        }}
        onOpenRemote={() => setRemoteModalOpen(true)}
        onOpenDisplay={() => setDisplayModalState({ open: true })}
        onOpenSettings={() =>
          setSettingsModalState({ open: true, tab: updateState.canRestartToInstall ? 'updates' : 'library' })
        }
      />

      <div className="console-body">
        <LeftRail
          workspace={workspace}
          collapsed={settings.leftRailCollapsed}
          languages={settings.languages}
          outputs={settings.outputs}
          bibles={bibles}
          browseLanguage={browseLanguage}
          selectedTranslationId={primaryBibleSummary?.id || ''}
          onBrowseLanguageChange={handleBrowseLanguageChange}
          onSelectedTranslationChange={setSelectedTranslationId}
          onOpenBibleImport={() => setBibleImportOpen(true)}
          onToggleCollapse={() =>
            void handleSaveSettingsPatch({ leftRailCollapsed: !settings.leftRailCollapsed })
          }
          onToggleLanguageForOutput={handleToggleLanguageForOutput}
          onOpenLanguagesSettings={() => setSettingsModalState({ open: true, tab: 'languages' })}
          onOpenDisplayModal={(cat) => setDisplayModalState({ open: true, category: cat })}
          onOpenSettingsModal={() => setSettingsModalState({ open: true, tab: 'library' })}
        />

        <div className="center-column-with-media">
          <div className="center-workspace">
            {workspace !== 'messages' &&
              workspace !== 'stage' &&
              workspace !== 'broadcast' &&
              workspace !== 'presentations' && (
              <LibrarySidebar
                totalSongs={songs.length}
                searchQuery={searchQuery}
                searchResults={searchResults}
                selectedSongId={selectedSong?.id ?? null}
                activePlaylistId={activePlaylistId}
                activePlaylistItemId={activePlaylistItemId}
                playlists={playlists}
                onSearchChange={setSearchQuery}
                onWebSearch={(q) => void handleWebSearch(q)}
                onSelectSong={(id) => {
                  setWorkspace('show');
                  void handleSelectSong(id);
                }}
                onEditSong={(id) => void handleEditSongById(id)}
                onAddSongToPlaylist={(id) => void handleAddSongToActivePlaylist(id)}
                onNewSong={() => setSongEditorState({ mode: 'new', song: createEmptySong('en') })}
                onQuickImport={() =>
                  setSongEditorState({ mode: 'quick-import', song: createEmptySong('en') })
                }
                onImportProPresenter={() => setProPresenterOpen(true)}
                onSelectPlaylist={(id) => setActivePlaylistId(id)}
                onManagePlaylists={() => setPlaylistModalOpen(true)}
                onSelectPlaylistItem={(plId, item) => void handleSelectPlaylistItem(plId, item)}
                onMovePlaylistItem={(plId, idx, dir) => void handleMovePlaylistItem(plId, idx, dir)}
                onRemovePlaylistItem={(plId, itemId) => void handleRemovePlaylistItem(plId, itemId)}
              />
            )}

            {workspace === 'presentations' ? (
              <PresentationsView
                decks={presentations}
                activeDeckId={activePresentationId}
                liveDeckId={
                  liveState.songId?.startsWith('presentation:')
                    ? liveState.songId.slice('presentation:'.length)
                    : null
                }
                liveSlideIndex={liveState.activeSlideIndex}
                externalTools={externalTools}
                onSelectDeck={setActivePresentationId}
                onSaveDeck={handleSavePresentation}
                onDeleteDeck={handleDeletePresentation}
                onImportPresentation={handleImportPresentation}
                onPresentSlide={handlePresentSlide}
                onClearPresentation={handleClearLyrics}
              />
            ) : workspace === 'broadcast' ? (
              <BroadcastView
                settings={settings}
                liveState={liveState}
                activeLook={activeLook}
                activeSpeakerCard={activeSpeakerCard}
                activeMessages={activeMessages}
                activeProps={activeProps}
                stageTimers={studioState.stageTimers}
                generalTimers={studioState.generalTimers}
                customVariables={studioState.customVariables}
                streamStatus={streamStatus}
                ndiStatus={ndiStatus}
                nowMs={nowMs}
                onUpdateLowerThird={handleUpdateLowerThird}
                onToggleStreamLanguage={handleToggleStreamLanguage}
                onUpdateSpeakerCards={handleUpdateSpeakerCards}
                onShowSpeakerCard={handleShowSpeakerCard}
                onHideSpeakerCard={handleHideSpeakerCard}
                onSaveStreamServerSettings={handleSaveStreamServerSettings}
                onStartStreamServer={handleStartStreamServer}
                onStopStreamServer={handleStopStreamServer}
                onRefreshStreamToken={handleRefreshStreamToken}
                onOpenStreamPreview={handleOpenStreamPreview}
                onRefreshStreamStatus={handleRefreshStreamStatus}
                onRefreshNdiStatus={handleRefreshNdiStatus}
              />
            ) : workspace === 'messages' ? (
              <MessagesView
                messages={studioState.messages}
                activeMessages={activeMessages}
                customVariables={studioState.customVariables}
                stageTimers={studioState.stageTimers}
                generalTimers={studioState.generalTimers}
                nowMs={nowMs}
                onUpdateMessages={handleUpdateMessages}
                onUpdateVariables={handleUpdateVariables}
                onShowMessage={handleShowMessage}
                onFlashMessage={handleFlashMessage}
                onHideMessage={handleHideMessage}
                onClearAllMessages={handleClearMessages}
              />
            ) : workspace === 'stage' ? (
              <StageView
                stageTimers={studioState.stageTimers}
                generalTimers={studioState.generalTimers}
                stageConfig={studioState.stageConfig}
                liveState={liveState}
                stageLanguages={stageLanguages}
                allLanguages={settings.languages}
                nowMs={nowMs}
                onUpdateStageTimers={handleUpdateStageTimers}
                onUpdateGeneralTimers={handleUpdateGeneralTimers}
                onUpdateStageConfig={handleUpdateStageConfig}
                onFlashStage={handleFlashStage}
              />
            ) : workspace === 'scripture' ? (
              <ScriptureView
                primaryTranslation={primaryBibleSummary}
                languages={settings.languages}
                previewLanguages={previewLanguages}
                blocks={scriptureBlocks}
                liveState={liveState}
                searchHits={bibleSearchHits}
                searchQuery={bibleSearchQuery}
                searchLastQuery={bibleSearchLastQuery}
                searchBusy={bibleSearchBusy}
                onSearchQueryChange={(q) => {
                  setBibleSearchQuery(q);
                  if (!q.trim()) {
                    setBibleSearchLastQuery('');
                    setBibleSearchHits([]);
                  }
                }}
                onRunKeywordSearch={(q) => void handleRunBibleSearch(q)}
                onAddReference={(ref, transId) => handleAddScriptureReference(ref, transId)}
                onOpenBrowse={() => setBibleBrowseOpen(true)}
                onOpenImport={() => setBibleImportOpen(true)}
                onToggleCollapseAll={() => {
                  const allCollapsed =
                    scriptureBlocks.length > 0 && scriptureBlocks.every((b) => b.collapsed);
                  setScriptureBlocks((prev) =>
                    prev.map((b) => ({ ...b, collapsed: !allCollapsed })),
                  );
                }}
                onToggleBlockCollapse={(blockId) =>
                  setScriptureBlocks((prev) =>
                    prev.map((b) => (b.id === blockId ? { ...b, collapsed: !b.collapsed } : b)),
                  )
                }
                onMoveBlock={handleMoveScriptureBlock}
                onRemoveBlock={(blockId) => {
                  if (liveState.songId === `scripture:${blockId}`) {
                    handleClearLyrics();
                  }
                  setScriptureBlocks((prev) => prev.filter((b) => b.id !== blockId));
                }}
                onAddBlockToPlaylist={(block) => void handleAddScriptureBlockToPlaylist(block)}
                onVerseCardClick={handleVerseCardClick}
                onAddAdjacentVerse={(blockId, dir) => void handleAddAdjacentVerse(blockId, dir)}
                onJoinWithNext={handleJoinWithNext}
                onSplitCard={handleSplitCard}
                onRemoveVerseCard={handleRemoveVerseCard}
              />
            ) : (
              <SongGridView
                song={selectedSong}
                slides={slides}
                groups={settings.groups}
                languages={settings.languages}
                templates={templates}
                previewLanguages={previewLanguages}
                liveState={liveState}
                globalLyricTransition={globalLyricTransition}
                transitionFavorites={transitionFavorites}
                onSlideClick={handleSlideClick}
                onEditSong={(song) => setSongEditorState({ mode: 'edit', song })}
                onDeleteSong={(song) => void handleDeleteSong(song)}
                onNewSong={() => setSongEditorState({ mode: 'new', song: createEmptySong('en') })}
                onUpdateSongOverrides={(song, patch) => void handleUpdateSongOverrides(song, patch)}
                onSaveTransitionFavorite={handleSaveTransitionFavorite}
                onDeleteTransitionFavorite={handleDeleteTransitionFavorite}
              />
            )}
          </div>

          <MediaTray
            library={mediaLibrary}
            activeItemId={liveState.backgroundMedia?.itemId ?? null}
            collapsed={Boolean(settings.mediaTrayCollapsed)}
            cardSize={settings.mediaCardSize || 160}
            mediaTransition={globalMediaTransition}
            favorites={transitionFavorites}
            onToggleCollapse={() =>
              void handleSaveSettingsPatch({ mediaTrayCollapsed: !settings.mediaTrayCollapsed })
            }
            onCardSizeChange={(size) => void handleSaveSettingsPatch({ mediaCardSize: size })}
            onSelectMedia={handleSelectMedia}
            onClearMedia={handleClearMedia}
            onInspectMedia={(item) => setInspectingMediaId(item.id)}
            onImportMedia={() => void handleImportMedia()}
            onOpenVideoStudio={() => setVideoStudioOpen(true)}
            onCreatePlaylist={handleCreateMediaPlaylist}
            onDeletePlaylist={handleDeleteMediaPlaylist}
            onCleanUpUnlinked={handleCleanUpUnlinkedMedia}
            onChangeMediaTransition={(next) => {
              void handleSaveSettingsPatch({ defaultMediaTransition: next });
              void publishLive({
                ...liveState,
                mediaTransition: next,
                updatedAt: Date.now(),
              });
            }}
            onSaveFavorite={handleSaveTransitionFavorite}
            onDeleteFavorite={handleDeleteTransitionFavorite}
            onVisibleItemsChange={(ids) => {
              mediaTrayOrderRef.current = ids;
            }}
          />
        </div>

        <RightOutputRail
          settings={settings}
          outputs={settings.outputs}
          openOutputIds={openOutputIds}
          previewOutputId={previewOutputId}
          languages={settings.languages}
          templates={templates}
          liveState={liveState}
          activeLook={activeLook}
          activeSpeakerCard={activeSpeakerCard}
          activeMessages={activeMessages}
          activeProps={activeProps}
          stageConfig={studioState.stageConfig}
          stageTimers={studioState.stageTimers}
          generalTimers={studioState.generalTimers}
          propsList={studioState.props}
          customVariables={studioState.customVariables}
          actions={studioState.actions}
          activeTestPatterns={activeTestPatterns}
          audioLibrary={audioLibrary}
          audioSettings={settings.audio ?? createDefaultAudioRoutingSettings()}
          audioSnapshot={audioSnapshot}
          nowMs={nowMs}
          canPrevSlide={canPrevSlide}
          canNextSlide={canNextSlide}
          onSelectPreviewOutput={(id) => {
            setPreviewOutputId(id);
            void handleSaveSettingsPatch({ defaultPreviewOutputId: id });
          }}
          onToggleBlankOutput={handleToggleBlankOutput}
          onOpenPreviewWindow={(id) => void handleOpenOutputWindow(id, true)}
          onClearLyrics={handleClearLyrics}
          onClearMedia={handleClearMedia}
          onClearAudio={handleClearAudio}
          onClearMessages={handleClearMessages}
          onClearProps={handleClearProps}
          onClearEverything={handleClearEverything}
          onPrevSlide={handlePrevSlide}
          onNextSlide={handleNextSlide}
          onUpdateStageTimers={handleUpdateStageTimers}
          onUpdateGeneralTimers={handleUpdateGeneralTimers}
          onTogglePropLive={handleTogglePropLive}
          onSavePropItem={handleSavePropItem}
          onDeletePropItem={handleDeletePropItem}
          onRunAction={handleRunAction}
          onNewAction={() =>
            setActionEditorState({
              isNew: true,
              action: {
                id: `act-${Date.now().toString(36)}`,
                name: 'New Action',
                color: '#F5A524',
                steps: [],
              },
            })
          }
          onEditAction={(action) => setActionEditorState({ isNew: false, action })}
          onAudioLibraryChange={setAudioLibrary}
          onUpdateAudioSettings={handleUpdateAudioSettings}
          onNotify={showToast}
          onMediaEnded={handleMediaEnded}
        />
      </div>

      {/* Modals */}
      {songEditorState && (
        <SongEditorModal
          mode={songEditorState.mode}
          initialSong={songEditorState.song}
          languages={settings.languages}
          onClose={() => setSongEditorState(null)}
          onSave={handleSaveSong}
        />
      )}

      {playlistModalOpen && (
        <PlaylistModal
          playlists={playlists}
          activePlaylistId={activePlaylistId}
          songs={songs}
          onClose={() => setPlaylistModalOpen(false)}
          onSavePlaylist={handleSavePlaylist}
          onDeletePlaylist={handleDeletePlaylist}
          onSelectActivePlaylist={(id) => setActivePlaylistId(id)}
        />
      )}

      {displayModalState.open && (
        <DisplayModal
          displays={displays}
          outputs={settings.outputs}
          openOutputIds={openOutputIds}
          languages={settings.languages}
          templates={templates}
          initialCategory={displayModalState.category}
          onClose={() => setDisplayModalState({ open: false })}
          onRefreshDisplays={() => void handleRefreshDisplays()}
          onIdentifyScreens={() => void handleIdentifyScreens()}
          onOpenTestPatterns={() => setTestPatternsModalOpen(true)}
          onUpdateOutputs={(outputs) => void handleSaveSettingsPatch({ outputs })}
          onOpenOutputWindow={(id, forcePreview) => void handleOpenOutputWindow(id, forcePreview)}
          onCloseOutputWindow={(id) => void handleCloseOutputWindow(id)}
        />
      )}

      {settingsModalState.open && (
        <SettingsModal
          initialTab={settingsModalState.tab}
          settings={settings}
          backups={backups}
          indexBuiltAt={indexBuiltAt}
          indexSongCount={indexSongCount}
          mcpStatus={mcpStatus}
          updateState={updateState}
          onMcpStatusChange={setMcpStatus}
          onCheckForUpdates={async () => {
            const res = await getApi().checkForUpdates();
            if (res.ok && res.data) setUpdateState(res.data);
          }}
          onDownloadUpdate={async () => {
            const res = await getApi().downloadUpdate();
            if (res.ok && res.data) setUpdateState(res.data);
          }}
          onToggleAutoDownloadUpdates={async (enabled) => {
            const res = await getApi().setAutoDownloadUpdates(enabled);
            if (res.ok && res.data) setUpdateState(res.data);
          }}
          onRestartToInstallUpdate={async () => {
            const res = await getApi().restartToInstallUpdate();
            if (!res.ok) showToast(res.error || 'Could not restart to install update.', 'error');
          }}
          onStartWelcomeTour={() => setOnboardingOpen(true)}
          onClose={() => setSettingsModalState({ open: false, tab: 'library' })}
          onOpenFolder={() => void handleOpenFolder()}
          onChooseFolder={() => void handleChooseFolder()}
          onRebuildIndex={() => void handleRebuildIndex()}
          onExportZip={() => void handleExportZip()}
          onImportZip={() => void handleImportZip()}
          onCreateBackup={() => void handleCreateBackup()}
          onRestoreBackup={(name) => void handleRestoreBackup(name)}
          onSaveSettings={(patch) => void handleSaveSettingsPatch(patch)}
        />
      )}

      {ipadModalOpen && (
        <IpadChordModal
          status={ipadStatus}
          configuredPort={settings.ipadServerPort || 41700}
          selectedSong={selectedSong}
          activePlaylist={playlists.find((p) => p.id === activePlaylistId) || null}
          totalSongs={songs.length}
          onClose={() => setIpadModalOpen(false)}
          onStart={handleStartIpadServer}
          onStop={handleStopIpadServer}
          onSetPin={handleSetIpadPin}
          onGeneratePin={handleGenerateIpadPin}
          onClearPin={handleClearIpadPin}
          onExportPdf={handleExportChordPdf}
          onExportOfflineHtml={handleExportOfflineHtml}
          onRefreshStatus={handleRefreshIpadStatus}
        />
      )}

      {bibleBrowseOpen && (
        <BibleBrowseModal
          translation={primaryBibleSummary}
          onClose={() => setBibleBrowseOpen(false)}
          onSelectPassage={(ref) => void handleAddScriptureReference(ref)}
        />
      )}

      {bibleImportOpen && (
        <BibleImportModal
          bibles={bibles}
          languages={settings.languages}
          onClose={() => setBibleImportOpen(false)}
          onBiblesChanged={handleRefreshBibles}
          onNotify={showToast}
        />
      )}

      {templateModalOpen && (
        <TemplateEditorModal
          templates={templates}
          languages={settings.languages}
          onClose={() => setTemplateModalOpen(false)}
          onSaveTemplate={handleSaveTemplate}
          onDeleteTemplate={handleDeleteTemplate}
        />
      )}

      {inspectingMediaId && (() => {
        const target = mediaLibrary.items.find((i) => i.id === inspectingMediaId);
        if (!target) return null;
        return (
          <MediaInspectorModal
            item={target}
            playlists={mediaLibrary.playlists}
            previewAudioDeviceId={settings.audio?.previewDeviceId}
            onClose={() => setInspectingMediaId(null)}
            onSaveItem={handleUpdateMediaItem}
            onDeleteItem={handleDeleteMediaItem}
            onTogglePlaylistMembership={handleToggleMediaPlaylistMembership}
            onSendLive={(item) => handleSelectMedia(item)}
            onMediaCreated={(created) => {
              setMediaLibrary((prev) => ({
                ...prev,
                items: [...prev.items, created],
              }));
              showToast(`Created H.264 MP4 "${created.name}".`, 'success');
            }}
          />
        );
      })()}

      {looksModalOpen && (
        <LooksModal
          looks={studioState.looks}
          lookSlots={studioState.lookSlots}
          activeLookId={studioState.activeLookId}
          templates={templates}
          onClose={() => setLooksModalOpen(false)}
          onSaveLooks={handleSaveLooks}
        />
      )}

      {testPatternsModalOpen && (
        <TestPatternsModal
          outputs={settings.outputs}
          activeTestPatterns={activeTestPatterns}
          onClose={() => setTestPatternsModalOpen(false)}
          onSetTestPattern={handleSetTestPattern}
        />
      )}

      {actionEditorState && (
        <ActionEditorModal
          action={actionEditorState.action}
          looks={studioState.looks}
          messages={studioState.messages}
          propsList={studioState.props}
          stageTimers={studioState.stageTimers}
          generalTimers={studioState.generalTimers}
          isNew={actionEditorState.isNew}
          onClose={() => setActionEditorState(null)}
          onSave={handleSaveAction}
          onDelete={handleDeleteAction}
        />
      )}

      {remoteModalOpen && (
        <PhoneRemoteModal
          status={remoteStatus}
          onStatusChange={setRemoteStatus}
          onClose={() => setRemoteModalOpen(false)}
        />
      )}

      {videoStudioOpen && (
        <VideoStudioModal
          externalTools={externalTools}
          onClose={() => setVideoStudioOpen(false)}
          onSavedToMedia={(item) => {
            setMediaLibrary((prev) => ({
              ...prev,
              items: [...prev.items, item],
            }));
            showToast(`Saved "${item.name}" to Media Library.`, 'success');
          }}
        />
      )}

      {proPresenterOpen && (
        <ProPresenterImportModal
          onClose={() => setProPresenterOpen(false)}
          onImportSongs={handleImportProPresenterSongs}
        />
      )}

      {onboardingOpen && (
        <OnboardingModal
          libraryPath={settings.libraryPath}
          onComplete={() => {
            setOnboardingOpen(false);
            if (!settings.onboardingCompleted) {
              void handleSaveSettingsPatch({ onboardingCompleted: true });
            }
          }}
          onOpenDisplay={() => setDisplayModalState({ open: true })}
          onOpenQuickImport={() =>
            setSongEditorState({ mode: 'quick-import', song: createEmptySong('en') })
          }
        />
      )}

      {toast && (
        <div className={`toast-bar ${toast.kind}`} role="status" aria-live="polite">
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
};
