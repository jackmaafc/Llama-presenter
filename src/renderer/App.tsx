import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { expandSongSlides, slugifySongId } from '@shared/chordpro';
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
  SearchResult,
  Song,
  SongSlide,
  SongSummary,
} from '@shared/types';
import { DisplayModal } from './components/DisplayModal';
import { IpadChordModal } from './components/IpadChordModal';
import { LeftRail } from './components/LeftRail';
import { LibrarySidebar } from './components/LibrarySidebar';
import { PlaylistModal } from './components/PlaylistModal';
import { RightOutputRail } from './components/RightOutputRail';
import { SettingsModal, type SettingsTab } from './components/SettingsModal';
import { SongEditorModal } from './components/SongEditorModal';
import { SongGridView } from './components/SongGridView';
import { TopBar } from './components/TopBar';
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
  }) => {
    setSettings(snap.settings);
    setSongs(snap.songs);
    setPlaylists(snap.playlists);
    setBackups(snap.backups);
    setIndexBuiltAt(snap.indexBuiltAt);
    setIndexSongCount(snap.indexSongCount);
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
        const [snapRes, dispRes, openRes, searchRes, ipadRes] = await Promise.all([
          api.getSnapshot(),
          api.getDisplays(),
          api.getOpenOutputs(),
          api.searchSongs(''),
          api.getIpadStatus(),
        ]);
        if (!mounted) return;
        if (snapRes.ok && snapRes.data) {
          applySnapshot(snapRes.data);
          if (snapRes.data.songs.length > 0) {
            const firstSongRes = await api.getSong(snapRes.data.songs[0].id);
            if (mounted && firstSongRes.ok && firstSongRes.data) {
              setSelectedSong(firstSongRes.data);
            }
          }
        } else {
          showToast(snapRes.error || 'Could not initialize ChurchDesk library.', 'error');
        }
        if (dispRes.ok && dispRes.data) setDisplays(dispRes.data);
        if (openRes.ok && openRes.data) setOpenOutputIds(openRes.data);
        if (searchRes.ok && searchRes.data) setSearchResults(searchRes.data);
        if (ipadRes.ok && ipadRes.data) setIpadStatus(ipadRes.data);
      } catch (err) {
        if (mounted) {
          showToast(err instanceof Error ? err.message : 'Failed to start ChurchDesk.', 'error');
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };
    void init();

    let unsubOpen: (() => void) | undefined;
    let unsubDisplays: (() => void) | undefined;
    let unsubIpad: (() => void) | undefined;
    try {
      const api = getApi();
      unsubOpen = api.onOpenOutputsChanged((ids) => setOpenOutputIds(ids));
      unsubDisplays = api.onDisplaysChanged((next) => setDisplays(next));
      unsubIpad = api.onIpadStatusChanged((next) => setIpadStatus(next));
    } catch {
      // Non-Electron preview fallback
    }

    return () => {
      mounted = false;
      unsubOpen?.();
      unsubDisplays?.();
      unsubIpad?.();
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Live search whenever query changes
  useEffect(() => {
    if (loading) return;
    const handle = window.setTimeout(() => {
      void runSearch(searchQuery);
    }, 60);
    return () => window.clearTimeout(handle);
  }, [loading, runSearch, searchQuery]);

  const slides = useMemo(() => (selectedSong ? expandSongSlides(selectedSong) : []), [selectedSong]);

  const publishLive = useCallback(async (next: LiveState) => {
    setLiveState(next);
    try {
      await getApi().publishLiveState(next);
    } catch {
      // Keep UI responsive
    }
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

  const handleSlideClick = useCallback(
    (slide: SongSlide) => {
      if (!selectedSong) return;
      const isAlreadyLive =
        !liveState.cleared &&
        liveState.songId === selectedSong.id &&
        liveState.activeSlideIndex === slide.index;

      // Verified Studio behavior: clicking the already-live slide card clears the lyric layer
      if (isAlreadyLive) {
        void publishLive({
          ...liveState,
          activeSlideIndex: null,
          slide: null,
          cleared: true,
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
        cleared: false,
        updatedAt: Date.now(),
      });
    },
    [activePlaylistId, activePlaylistItemId, liveState, publishLive, selectedSong, slides.length],
  );

  const handleClearLyrics = useCallback(() => {
    void publishLive({
      ...liveState,
      activeSlideIndex: null,
      slide: null,
      cleared: true,
      updatedAt: Date.now(),
    });
  }, [liveState, publishLive]);

  const handleSaveSettingsPatch = useCallback(
    async (patch: Partial<AppSettings>) => {
      const res = await getApi().saveSettings(patch);
      if (res.ok && res.data) {
        setSettings(res.data);
      } else {
        showToast(res.error || 'Could not save settings.', 'error');
      }
    },
    [showToast],
  );

  const handleClearEverything = useCallback(() => {
    handleClearLyrics();
    if (settings) {
      const blankedOutputs = settings.outputs.map((o) => ({ ...o, blanked: true }));
      void handleSaveSettingsPatch({ outputs: blankedOutputs });
    }
    showToast('All screens cleared.', 'info');
  }, [handleClearLyrics, handleSaveSettingsPatch, settings, showToast]);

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
      const next = settings.outputs.map((o) => {
        if (o.id !== outputId) return o;
        const has = o.languages.includes(langCode);
        const languages = has
          ? o.languages.filter((c) => c !== langCode)
          : [...o.languages, langCode];
        return { ...o, languages };
      });
      void handleSaveSettingsPatch({ outputs: next });
    },
    [handleSaveSettingsPatch, settings],
  );

  const canPrevSlide =
    slides.length > 0 &&
    !liveState.cleared &&
    liveState.songId === selectedSong?.id &&
    (liveState.activeSlideIndex ?? 0) > 0;

  const canNextSlide =
    slides.length > 0 &&
    (liveState.cleared ||
      liveState.songId !== selectedSong?.id ||
      (liveState.activeSlideIndex ?? -1) < slides.length - 1);

  const handlePrevSlide = useCallback(() => {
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
      cleared: false,
      updatedAt: Date.now(),
    });
  }, [activePlaylistId, activePlaylistItemId, liveState, publishLive, selectedSong, slides]);

  const handleNextSlide = useCallback(() => {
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
      cleared: false,
      updatedAt: Date.now(),
    });
  }, [activePlaylistId, activePlaylistItemId, liveState, publishLive, selectedSong, slides]);

  // Global keyboard navigation (disabled while typing or when any modal is open)
  const anyModalOpen =
    Boolean(songEditorState) ||
    playlistModalOpen ||
    displayModalState.open ||
    settingsModalState.open ||
    ipadModalOpen;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (anyModalOpen) return;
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
  }, [anyModalOpen, handleClearLyrics, handleNextSlide, handlePrevSlide]);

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
      const slide = updatedSlides[Math.min(liveState.activeSlideIndex, updatedSlides.length - 1)] || null;
      if (slide) {
        void publishLive({
          ...liveState,
          songTitle: saved.title,
          totalSlides: updatedSlides.length,
          slide,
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
      await publishLive({ ...INITIAL_LIVE_STATE, updatedAt: Date.now() });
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
      showToast(
        `Imported ${res.data.songsImported} song(s) and ${res.data.playlistsImported} playlist(s). Safety backup saved.`,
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

  return (
    <div className="app-shell">
      <TopBar
        openOutputCount={openOutputIds.length}
        hasLiveSlide={!liveState.cleared && liveState.slide !== null}
        ipadServerRunning={ipadStatus.running}
        ipadConnectedClients={ipadStatus.connectedClients}
        onNewSong={() => setSongEditorState({ mode: 'new', song: createEmptySong('en') })}
        onQuickImport={() =>
          setSongEditorState({ mode: 'quick-import', song: createEmptySong('en') })
        }
        onOpenIpadChords={() => {
          void handleRefreshIpadStatus();
          setIpadModalOpen(true);
        }}
        onOpenDisplay={() => setDisplayModalState({ open: true })}
        onOpenSettings={() => setSettingsModalState({ open: true, tab: 'library' })}
      />

      <div className="console-body">
        <LeftRail
          collapsed={settings.leftRailCollapsed}
          languages={settings.languages}
          outputs={settings.outputs}
          onToggleCollapse={() =>
            void handleSaveSettingsPatch({ leftRailCollapsed: !settings.leftRailCollapsed })
          }
          onToggleLanguageForOutput={handleToggleLanguageForOutput}
          onOpenLanguagesSettings={() => setSettingsModalState({ open: true, tab: 'languages' })}
          onOpenDisplayModal={(cat) => setDisplayModalState({ open: true, category: cat })}
          onOpenSettingsModal={() => setSettingsModalState({ open: true, tab: 'library' })}
        />

        <div className="center-workspace">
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
            onSelectSong={(id) => void handleSelectSong(id)}
            onEditSong={(id) => void handleEditSongById(id)}
            onAddSongToPlaylist={(id) => void handleAddSongToActivePlaylist(id)}
            onNewSong={() => setSongEditorState({ mode: 'new', song: createEmptySong('en') })}
            onQuickImport={() =>
              setSongEditorState({ mode: 'quick-import', song: createEmptySong('en') })
            }
            onSelectPlaylist={(id) => setActivePlaylistId(id)}
            onManagePlaylists={() => setPlaylistModalOpen(true)}
            onSelectPlaylistItem={(plId, itemId, songId) =>
              void handleSelectSong(songId, plId, itemId)
            }
            onMovePlaylistItem={(plId, idx, dir) => void handleMovePlaylistItem(plId, idx, dir)}
            onRemovePlaylistItem={(plId, itemId) => void handleRemovePlaylistItem(plId, itemId)}
          />

          <SongGridView
            song={selectedSong}
            slides={slides}
            groups={settings.groups}
            languages={settings.languages}
            previewLanguages={previewLanguages}
            liveState={liveState}
            onSlideClick={handleSlideClick}
            onEditSong={(song) => setSongEditorState({ mode: 'edit', song })}
            onDeleteSong={(song) => void handleDeleteSong(song)}
            onNewSong={() => setSongEditorState({ mode: 'new', song: createEmptySong('en') })}
          />
        </div>

        <RightOutputRail
          outputs={settings.outputs}
          openOutputIds={openOutputIds}
          previewOutputId={previewOutputId}
          languages={settings.languages}
          liveState={liveState}
          canPrevSlide={canPrevSlide}
          canNextSlide={canNextSlide}
          onSelectPreviewOutput={(id) => {
            setPreviewOutputId(id);
            void handleSaveSettingsPatch({ defaultPreviewOutputId: id });
          }}
          onToggleBlankOutput={handleToggleBlankOutput}
          onOpenPreviewWindow={(id) => void handleOpenOutputWindow(id, true)}
          onClearLyrics={handleClearLyrics}
          onClearEverything={handleClearEverything}
          onPrevSlide={handlePrevSlide}
          onNextSlide={handleNextSlide}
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
          initialCategory={displayModalState.category}
          onClose={() => setDisplayModalState({ open: false })}
          onRefreshDisplays={() => void handleRefreshDisplays()}
          onIdentifyScreens={() => void handleIdentifyScreens()}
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

      {toast && (
        <div className={`toast-bar ${toast.kind}`} role="status" aria-live="polite">
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
};
