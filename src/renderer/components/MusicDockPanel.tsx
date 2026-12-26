import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  FolderPlus,
  ListMusic,
  Mic,
  Music,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat,
  Repeat1,
  Scissors,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  MAX_AUDIO_FILE_BYTES,
  buildAudioProtocolUrl,
  computePlaylistTotalDuration,
  computeTrimmedTrackDuration,
  isAllowedAudioExtension,
  type AudioLibraryData,
  type AudioPlaybackMode,
  type AudioPlaylist,
  type AudioRoutingSettings,
  type AudioTrack,
} from '@shared/audio';
import { audioEngine, type AudioEngineSnapshot } from '../audio/audioEngine';
import { getApi } from '../utils/api';

export interface MusicDockPanelProps {
  library: AudioLibraryData;
  audioSettings: AudioRoutingSettings;
  snapshot?: AudioEngineSnapshot;
  onLibraryChange: (next: AudioLibraryData) => void;
  onUpdateAudioSettings: (patch: Partial<AudioRoutingSettings>) => void;
  onNotify?: (message: string, kind?: 'info' | 'success' | 'error') => void;
}

export function formatAudioTime(seconds: number | null | undefined): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) {
    return '--:--';
  }
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function getFileExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot >= 0 ? name.slice(dot).toLowerCase() : '';
}

function nextPlaybackMode(mode: AudioPlaybackMode): AudioPlaybackMode {
  if (mode === 'next') return 'loop';
  if (mode === 'loop') return 'stop';
  return 'next';
}

function playbackModeLabel(mode: AudioPlaybackMode): string {
  if (mode === 'loop') return 'Loop';
  if (mode === 'stop') return 'Stop';
  return 'Next';
}

export const MusicDockPanel: React.FC<MusicDockPanelProps> = ({
  library,
  audioSettings,
  snapshot: externalSnapshot,
  onLibraryChange,
  onUpdateAudioSettings,
  onNotify,
}) => {
  const [internalSnapshot, setInternalSnapshot] = useState<AudioEngineSnapshot>(() =>
    audioEngine.getSnapshot(),
  );
  const snapshot = externalSnapshot ?? internalSnapshot;

  useEffect(() => {
    if (externalSnapshot) return;
    return audioEngine.subscribe(setInternalSnapshot);
  }, [externalSnapshot]);

  useEffect(() => {
    audioEngine.updateRouting(audioSettings);
  }, [audioSettings]);

  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isDragOver, setIsDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [inlineError, setInlineError] = useState<string | null>(null);

  // Inline playlist create/rename state (avoids unsupported window.prompt in Electron)
  const [playlistFormMode, setPlaylistFormMode] = useState<'create' | 'rename' | null>(null);
  const [playlistNameInput, setPlaylistNameInput] = useState('');

  // Per-track trim editor state
  const [editingTrackId, setEditingTrackId] = useState<string | null>(null);
  const [trimStartInput, setTrimStartInput] = useState('0');
  const [trimEndInput, setTrimEndInput] = useState('');
  const [trackVolumeInput, setTrackVolumeInput] = useState(1);

  // Add-to-playlist picker per track
  const [addingToPlaylistTrackId, setAddingToPlaylistTrackId] = useState<string | null>(null);

  const libraryRef = useRef(library);
  libraryRef.current = library;
  const onLibraryChangeRef = useRef(onLibraryChange);
  onLibraryChangeRef.current = onLibraryChange;
  const probedIdsRef = useRef<Set<string>>(new Set());

  const activePlaylist: AudioPlaylist | null = useMemo(
    () => library.playlists.find((p) => p.id === selectedPlaylistId) || null,
    [library.playlists, selectedPlaylistId],
  );
  const effectivePlaylistId = activePlaylist ? activePlaylist.id : 'all';

  const tracksById = useMemo(() => {
    const map = new Map<string, AudioTrack>();
    for (const t of library.tracks) {
      map.set(t.id, t);
    }
    return map;
  }, [library.tracks]);

  const playlistTracks = useMemo(() => {
    if (!activePlaylist) {
      return library.tracks;
    }
    return activePlaylist.trackIds
      .map((id) => tracksById.get(id))
      .filter((t): t is AudioTrack => Boolean(t));
  }, [activePlaylist, library.tracks, tracksById]);

  const visibleTracks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return playlistTracks;
    return playlistTracks.filter(
      (t) => t.name.toLowerCase().includes(q) || t.filename.toLowerCase().includes(q),
    );
  }, [playlistTracks, searchQuery]);

  // Keep engine queue synced to current view tracks
  useEffect(() => {
    audioEngine.setQueue(playlistTracks);
  }, [playlistTracks]);

  const totalDurationSec = useMemo(() => {
    if (activePlaylist) {
      return computePlaylistTotalDuration(activePlaylist, library.tracks);
    }
    return Number(
      library.tracks.reduce((sum, t) => sum + computeTrimmedTrackDuration(t), 0).toFixed(2),
    );
  }, [activePlaylist, library.tracks]);

  // Automatic metadata duration probe for non-WAV tracks where durationSec === null
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const pending = library.tracks.filter(
      (t) => t.durationSec === null && !probedIdsRef.current.has(t.id),
    );
    if (pending.length === 0) return;

    let cancelled = false;
    const activeElements: HTMLAudioElement[] = [];

    const probeOne = (track: AudioTrack) =>
      new Promise<void>((resolve) => {
        if (cancelled) {
          resolve();
          return;
        }
        probedIdsRef.current.add(track.id);
        const el = document.createElement('audio');
        activeElements.push(el);
        el.preload = 'metadata';
        el.crossOrigin = 'anonymous';

        const cleanup = () => {
          el.removeEventListener('loadedmetadata', onMeta);
          el.removeEventListener('error', onErr);
          el.removeAttribute('src');
          try {
            el.load();
          } catch {
            // Ignore
          }
        };

        const timer = window.setTimeout(() => {
          cleanup();
          resolve();
        }, 6000);

        const onMeta = async () => {
          window.clearTimeout(timer);
          const dur = el.duration;
          cleanup();
          if (!cancelled && Number.isFinite(dur) && dur > 0) {
            try {
              const res = await getApi().updateAudioTrack(track.id, {
                durationSec: Number(dur.toFixed(2)),
              });
              if (res.ok && res.data && !cancelled) {
                const updatedTrack = res.data;
                const cur = libraryRef.current;
                onLibraryChangeRef.current({
                  ...cur,
                  tracks: cur.tracks.map((t) => (t.id === updatedTrack.id ? updatedTrack : t)),
                });
              }
            } catch {
              // Ignore duration persistence failure
            }
          }
          resolve();
        };

        const onErr = () => {
          window.clearTimeout(timer);
          cleanup();
          resolve();
        };

        el.addEventListener('loadedmetadata', () => {
          void onMeta();
        });
        el.addEventListener('error', onErr);
        try {
          el.src = buildAudioProtocolUrl(track.filename);
        } catch {
          window.clearTimeout(timer);
          cleanup();
          resolve();
        }
      });

    void (async () => {
      for (const track of pending) {
        if (cancelled) break;
        await probeOne(track);
      }
    })();

    return () => {
      cancelled = true;
      for (const el of activeElements) {
        el.removeAttribute('src');
      }
    };
  }, [library.tracks]);

  const reportError = (msg: string) => {
    setInlineError(msg);
    onNotify?.(msg, 'error');
  };

  const refreshLibraryFromMain = async () => {
    const res = await getApi().getAudioLibrary();
    if (res.ok && res.data) {
      onLibraryChange(res.data);
    }
  };

  const handleImportDialog = async () => {
    setInlineError(null);
    setBusy(true);
    try {
      const res = await getApi().importAudioDialog();
      if (!res.ok) {
        reportError(res.error || 'Could not import audio files.');
        return;
      }
      if (!res.data) return;
      const { imported, rejected } = res.data;
      if (imported.length > 0) {
        await refreshLibraryFromMain();
        if (activePlaylist) {
          for (const t of imported) {
            await getApi().addAudioToPlaylist(activePlaylist.id, t.id);
          }
          await refreshLibraryFromMain();
        }
        onNotify?.(`Imported ${imported.length} audio file(s).`, 'success');
      }
      if (rejected.length > 0) {
        reportError(`Skipped invalid file(s): ${rejected.join(', ')}`);
      }
    } catch (err) {
      reportError(err instanceof Error ? err.message : 'Audio import failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDropFiles = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    setInlineError(null);

    const files = Array.from(e.dataTransfer.files || []);
    if (files.length === 0) return;

    setBusy(true);
    const importedTracks: AudioTrack[] = [];
    const rejected: string[] = [];

    try {
      for (const file of files) {
        const ext = getFileExtension(file.name);
        if (!isAllowedAudioExtension(ext)) {
          rejected.push(`${file.name} (unsupported type)`);
          continue;
        }
        if (file.size <= 0 || file.size > MAX_AUDIO_FILE_BYTES) {
          rejected.push(`${file.name} (exceeds 250 MB limit)`);
          continue;
        }
        try {
          const buf = await file.arrayBuffer();
          const res = await getApi().importAudioBuffer({
            filename: file.name,
            bytes: new Uint8Array(buf),
          });
          if (res.ok && res.data) {
            importedTracks.push(res.data);
          } else {
            rejected.push(`${file.name} (${res.error || 'rejected'})`);
          }
        } catch (err) {
          rejected.push(
            `${file.name} (${err instanceof Error ? err.message : 'read failed'})`,
          );
        }
      }

      if (importedTracks.length > 0) {
        if (activePlaylist) {
          for (const t of importedTracks) {
            await getApi().addAudioToPlaylist(activePlaylist.id, t.id);
          }
        }
        await refreshLibraryFromMain();
        onNotify?.(`Imported ${importedTracks.length} audio track(s).`, 'success');
      }
      if (rejected.length > 0) {
        reportError(`Skipped: ${rejected.join('; ')}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitPlaylistForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = playlistNameInput.trim();
    if (!trimmed) return;
    setInlineError(null);

    try {
      if (playlistFormMode === 'create') {
        const res = await getApi().createAudioPlaylist(trimmed);
        if (!res.ok || !res.data) {
          reportError(res.error || 'Could not create playlist.');
          return;
        }
        onLibraryChange({
          ...library,
          playlists: [...library.playlists, res.data],
        });
        setSelectedPlaylistId(res.data.id);
        onNotify?.(`Created playlist "${res.data.name}".`, 'success');
      } else if (playlistFormMode === 'rename' && activePlaylist) {
        const res = await getApi().renameAudioPlaylist(activePlaylist.id, trimmed);
        if (!res.ok || !res.data) {
          reportError(res.error || 'Could not rename playlist.');
          return;
        }
        const updated = res.data;
        onLibraryChange({
          ...library,
          playlists: library.playlists.map((p) => (p.id === updated.id ? updated : p)),
        });
      }
      setPlaylistFormMode(null);
      setPlaylistNameInput('');
    } catch (err) {
      reportError(err instanceof Error ? err.message : 'Playlist update failed.');
    }
  };

  const handleDeletePlaylist = async () => {
    if (!activePlaylist) return;
    setInlineError(null);
    try {
      const res = await getApi().deleteAudioPlaylist(activePlaylist.id);
      if (!res.ok || !res.data) {
        reportError(res.error || 'Could not delete playlist.');
        return;
      }
      onLibraryChange(res.data);
      setSelectedPlaylistId('all');
      onNotify?.(`Deleted playlist "${activePlaylist.name}".`, 'info');
    } catch (err) {
      reportError(err instanceof Error ? err.message : 'Could not delete playlist.');
    }
  };

  const handleDeleteTrack = async (track: AudioTrack) => {
    setInlineError(null);
    try {
      if (snapshot.currentTrackId === track.id) {
        audioEngine.clearAudio();
      }
      const res = await getApi().deleteAudioTrack(track.id);
      if (!res.ok || !res.data) {
        reportError(res.error || 'Could not delete track.');
        return;
      }
      onLibraryChange(res.data);
      if (editingTrackId === track.id) {
        setEditingTrackId(null);
      }
      onNotify?.(`Removed "${track.name}".`, 'info');
    } catch (err) {
      reportError(err instanceof Error ? err.message : 'Delete track failed.');
    }
  };

  const handleAddToPlaylist = async (playlistId: string, trackId: string) => {
    setInlineError(null);
    try {
      const res = await getApi().addAudioToPlaylist(playlistId, trackId);
      if (!res.ok || !res.data) {
        reportError(res.error || 'Could not add track to playlist.');
        return;
      }
      const updated = res.data;
      onLibraryChange({
        ...library,
        playlists: library.playlists.map((p) => (p.id === updated.id ? updated : p)),
      });
      setAddingToPlaylistTrackId(null);
    } catch (err) {
      reportError(err instanceof Error ? err.message : 'Failed to add to playlist.');
    }
  };

  const handleRemoveFromPlaylist = async (playlistId: string, trackId: string) => {
    setInlineError(null);
    try {
      const res = await getApi().removeAudioFromPlaylist(playlistId, trackId);
      if (!res.ok || !res.data) {
        reportError(res.error || 'Could not remove track from playlist.');
        return;
      }
      const updated = res.data;
      onLibraryChange({
        ...library,
        playlists: library.playlists.map((p) => (p.id === updated.id ? updated : p)),
      });
    } catch (err) {
      reportError(err instanceof Error ? err.message : 'Failed to remove from playlist.');
    }
  };

  const handleMoveTrackInPlaylist = async (index: number, delta: -1 | 1) => {
    if (!activePlaylist) return;
    const orderedIds = playlistTracks.map((t) => t.id);
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= orderedIds.length) return;
    const nextIds = [...orderedIds];
    const [moved] = nextIds.splice(index, 1);
    nextIds.splice(targetIdx, 0, moved);

    try {
      const res = await getApi().reorderAudioPlaylist(activePlaylist.id, nextIds);
      if (!res.ok || !res.data) {
        reportError(res.error || 'Could not reorder playlist.');
        return;
      }
      const updated = res.data;
      onLibraryChange({
        ...library,
        playlists: library.playlists.map((p) => (p.id === updated.id ? updated : p)),
      });
    } catch (err) {
      reportError(err instanceof Error ? err.message : 'Reorder failed.');
    }
  };

  const openTrimEditor = (track: AudioTrack) => {
    if (editingTrackId === track.id) {
      setEditingTrackId(null);
      return;
    }
    setEditingTrackId(track.id);
    setTrimStartInput(String(track.trimStartSec));
    setTrimEndInput(track.trimEndSec !== null ? String(track.trimEndSec) : '');
    setTrackVolumeInput(track.volume);
  };

  const handleSaveTrackTrim = async (track: AudioTrack) => {
    setInlineError(null);
    const startVal = Math.max(0, Number(trimStartInput) || 0);
    const rawEnd = trimEndInput.trim() === '' ? null : Number(trimEndInput);
    const endVal =
      rawEnd !== null && Number.isFinite(rawEnd) && rawEnd > startVal
        ? Number(rawEnd.toFixed(2))
        : null;

    try {
      const res = await getApi().updateAudioTrack(track.id, {
        trimStartSec: Number(startVal.toFixed(2)),
        trimEndSec: endVal,
        volume: Number(Math.max(0, Math.min(1, trackVolumeInput)).toFixed(2)),
      });
      if (!res.ok || !res.data) {
        reportError(res.error || 'Could not update track trim.');
        return;
      }
      const updatedTrack = res.data;
      onLibraryChange({
        ...library,
        tracks: library.tracks.map((t) => (t.id === updatedTrack.id ? updatedTrack : t)),
      });
      setEditingTrackId(null);
    } catch (err) {
      reportError(err instanceof Error ? err.message : 'Track update failed.');
    }
  };

  const handleUpdateSetting = (patch: Partial<AudioRoutingSettings>) => {
    audioEngine.updateRouting(patch);
    onUpdateAudioSettings(patch);
  };

  const scrubMin = snapshot.effectiveStartSec;
  const scrubMax =
    snapshot.effectiveEndSec > scrubMin
      ? snapshot.effectiveEndSec
      : snapshot.durationSec > scrubMin
        ? snapshot.durationSec
        : scrubMin + 1;
  const scrubVal = Math.max(scrubMin, Math.min(scrubMax, snapshot.currentTimeSec));
  const hasLoadedTrack = snapshot.currentTrackId !== null;
  const displayedTotalSec =
    snapshot.effectiveEndSec > snapshot.effectiveStartSec
      ? snapshot.effectiveEndSec - snapshot.effectiveStartSec
      : snapshot.durationSec;
  const displayedElapsedSec = Math.max(0, snapshot.currentTimeSec - snapshot.effectiveStartSec);

  return (
    <div
      className={`cd-music-dock ${isDragOver ? 'is-drag-over' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!isDragOver) setIsDragOver(true);
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragOver(false);
      }}
      onDrop={(e) => void handleDropFiles(e)}
    >
      {/* Playlist & Import Header */}
      <div className="cd-music-header">
        <div className="cd-music-playlist-row">
          <ListMusic size={13} style={{ color: 'var(--accent)', flexShrink: 0 }} />
          <select
            className="select cd-music-playlist-select"
            aria-label="Audio playlist"
            value={effectivePlaylistId}
            onChange={(e) => {
              setSelectedPlaylistId(e.target.value);
              setPlaylistFormMode(null);
            }}
          >
            <option value="all">All Tracks ({library.tracks.length})</option>
            {library.playlists.map((pl) => (
              <option key={pl.id} value={pl.id}>
                {pl.name} ({pl.trackIds.length})
              </option>
            ))}
          </select>

          <button
            type="button"
            className="btn-icon"
            title="New audio playlist"
            aria-label="Create playlist"
            onClick={() => {
              setPlaylistFormMode('create');
              setPlaylistNameInput('');
            }}
          >
            <FolderPlus size={13} />
          </button>

          {activePlaylist && (
            <>
              <button
                type="button"
                className="btn-icon"
                title="Rename playlist"
                aria-label="Rename playlist"
                onClick={() => {
                  setPlaylistFormMode('rename');
                  setPlaylistNameInput(activePlaylist.name);
                }}
              >
                <Pencil size={12} />
              </button>
              <button
                type="button"
                className="btn-icon"
                title="Delete playlist"
                aria-label="Delete playlist"
                onClick={() => void handleDeletePlaylist()}
              >
                <Trash2 size={12} />
              </button>
            </>
          )}
        </div>

        <div className="cd-music-meta-row">
          <span className="cd-music-count-meta">
            {playlistTracks.length} {playlistTracks.length === 1 ? 'track' : 'tracks'} ·{' '}
            {formatAudioTime(totalDurationSec)}
          </span>
          <button
            type="button"
            className="btn-secondary cd-music-add-btn"
            disabled={busy}
            onClick={() => void handleImportDialog()}
            title="Import MP3, WAV, M4A, AAC, OGG, or FLAC audio"
          >
            <Upload size={11} />
            <span>{busy ? 'Adding…' : 'Add Files…'}</span>
          </button>
        </div>
      </div>

      {/* Inline Playlist Create / Rename Form */}
      {playlistFormMode && (
        <form className="cd-music-pl-form" onSubmit={(e) => void handleSubmitPlaylistForm(e)}>
          <input
            className="input cd-music-pl-input"
            autoFocus
            maxLength={80}
            placeholder={
              playlistFormMode === 'create' ? 'New playlist name…' : 'Rename playlist…'
            }
            value={playlistNameInput}
            onChange={(e) => setPlaylistNameInput(e.target.value)}
          />
          <button type="submit" className="btn-accent cd-music-pl-save" aria-label="Save playlist name">
            <Check size={12} />
          </button>
          <button
            type="button"
            className="btn-icon"
            aria-label="Cancel playlist form"
            onClick={() => {
              setPlaylistFormMode(null);
              setPlaylistNameInput('');
            }}
          >
            <X size={12} />
          </button>
        </form>
      )}

      {/* Search + Playback Options Row */}
      <div className="cd-music-controls-bar">
        <div className="cd-music-search-wrap">
          <Search size={11} className="cd-music-search-icon" />
          <input
            className="input cd-music-search-input"
            placeholder="Filter tracks…"
            aria-label="Filter tracks"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button
              type="button"
              className="cd-music-search-clear"
              aria-label="Clear filter"
              onClick={() => setSearchQuery('')}
            >
              <X size={10} />
            </button>
          )}
        </div>

        <div className="cd-music-toggles-row">
          <button
            type="button"
            className={`btn-secondary cd-music-chip-btn ${audioSettings.shuffle ? 'is-toggled' : ''}`}
            onClick={() => handleUpdateSetting({ shuffle: !audioSettings.shuffle })}
            title={audioSettings.shuffle ? 'Shuffle ON' : 'Shuffle OFF'}
            aria-pressed={audioSettings.shuffle}
          >
            <Shuffle size={11} />
            <span>Shuffle</span>
          </button>

          <button
            type="button"
            className={`btn-secondary cd-music-chip-btn ${audioSettings.playbackMode !== 'stop' ? 'is-toggled' : ''}`}
            onClick={() =>
              handleUpdateSetting({ playbackMode: nextPlaybackMode(audioSettings.playbackMode) })
            }
            title="Cycle playback mode: Next / Loop / Stop"
          >
            {audioSettings.playbackMode === 'loop' ? (
              <Repeat1 size={11} />
            ) : audioSettings.playbackMode === 'next' ? (
              <Repeat size={11} />
            ) : (
              <Square size={10} />
            )}
            <span>{playbackModeLabel(audioSettings.playbackMode)}</span>
          </button>

          <button
            type="button"
            className={`btn-secondary cd-music-chip-btn ${audioSettings.duckingEnabled ? 'is-toggled' : ''}`}
            onClick={() => handleUpdateSetting({ duckingEnabled: !audioSettings.duckingEnabled })}
            title="Duck music gently when a speaker talks"
            aria-pressed={audioSettings.duckingEnabled}
          >
            <Mic size={11} />
            <span>Duck</span>
          </button>
        </div>

        <label className="cd-music-fade-row">
          <span>Fade</span>
          <input
            type="range"
            min={0}
            max={5000}
            step={100}
            aria-label="Fade length milliseconds"
            value={audioSettings.fadeDurationMs}
            onChange={(e) => handleUpdateSetting({ fadeDurationMs: Number(e.target.value) })}
          />
          <span className="cd-music-fade-val">{audioSettings.fadeDurationMs} ms</span>
        </label>
      </div>

      {/* Inline Warnings / Errors */}
      {(inlineError || snapshot.error || snapshot.capability.warning) && (
        <div className="cd-music-notice" role="status">
          {inlineError || snapshot.error || snapshot.capability.warning}
        </div>
      )}

      {/* Track List / Drop Zone */}
      <div className={`cd-music-track-list ${isDragOver ? 'drag-active' : ''}`}>
        {visibleTracks.length === 0 ? (
          <div className="cd-music-empty">
            <Music size={18} style={{ opacity: 0.55 }} />
            <span>
              {library.tracks.length === 0
                ? 'Drop MP3, WAV, M4A, AAC, OGG, or FLAC files here or click Add Files…'
                : activePlaylist && playlistTracks.length === 0
                  ? 'This playlist has no tracks yet. Switch to All Tracks to add songs.'
                  : 'No tracks match your filter.'}
            </span>
          </div>
        ) : (
          visibleTracks.map((track, idx) => {
            const isCurrent = snapshot.currentTrackId === track.id;
            const isPlaying = isCurrent && snapshot.playing;
            const isEditing = editingTrackId === track.id;
            const isAddingPl = addingToPlaylistTrackId === track.id;
            const trimmedDur =
              track.durationSec !== null || track.trimEndSec !== null
                ? computeTrimmedTrackDuration(track)
                : null;
            const hasTrim = track.trimStartSec > 0 || track.trimEndSec !== null;

            return (
              <div
                key={`${track.id}-${idx}`}
                className={`cd-music-track-item ${isCurrent ? 'is-current' : ''}`}
              >
                <div className="cd-music-track-main-row">
                  <button
                    type="button"
                    className="cd-music-track-play"
                    onClick={() => {
                      if (isCurrent) {
                        void audioEngine.togglePlayPause();
                      } else {
                        void audioEngine.playTrack(track, playlistTracks);
                      }
                    }}
                    title={isPlaying ? `Pause ${track.name}` : `Play ${track.name}`}
                    aria-label={isPlaying ? `Pause ${track.name}` : `Play ${track.name}`}
                  >
                    {isPlaying ? <Pause size={11} /> : <Play size={11} />}
                  </button>

                  <div className="cd-music-track-info">
                    <span className="cd-music-track-name" title={track.name}>
                      {track.name}
                    </span>
                    <span className="cd-music-track-sub">
                      {formatAudioTime(trimmedDur)}
                      {hasTrim ? ' · Trimmed' : ''}
                      {track.volume < 0.99 ? ` · ${Math.round(track.volume * 100)}%` : ''}
                    </span>
                  </div>

                  <div className="cd-music-track-actions">
                    {activePlaylist && !searchQuery.trim() && (
                      <>
                        <button
                          type="button"
                          className="btn-icon"
                          disabled={idx === 0}
                          onClick={() => void handleMoveTrackInPlaylist(idx, -1)}
                          title="Move up"
                          aria-label={`Move ${track.name} up`}
                        >
                          <ArrowUp size={11} />
                        </button>
                        <button
                          type="button"
                          className="btn-icon"
                          disabled={idx === visibleTracks.length - 1}
                          onClick={() => void handleMoveTrackInPlaylist(idx, 1)}
                          title="Move down"
                          aria-label={`Move ${track.name} down`}
                        >
                          <ArrowDown size={11} />
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      className={`btn-icon ${isEditing ? 'is-toggled' : ''}`}
                      onClick={() => openTrimEditor(track)}
                      title="Edit trim in/out & track volume"
                      aria-label={`Trim ${track.name}`}
                    >
                      <Scissors size={11} />
                    </button>

                    {!activePlaylist && library.playlists.length > 0 && (
                      <button
                        type="button"
                        className="btn-icon"
                        onClick={() =>
                          setAddingToPlaylistTrackId(isAddingPl ? null : track.id)
                        }
                        title="Add to playlist"
                        aria-label={`Add ${track.name} to playlist`}
                      >
                        <Plus size={11} />
                      </button>
                    )}

                    {activePlaylist ? (
                      <button
                        type="button"
                        className="btn-icon"
                        onClick={() => void handleRemoveFromPlaylist(activePlaylist.id, track.id)}
                        title="Remove from playlist"
                        aria-label={`Remove ${track.name} from playlist`}
                      >
                        <X size={11} />
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn-icon"
                        onClick={() => void handleDeleteTrack(track)}
                        title="Delete audio file from library"
                        aria-label={`Delete ${track.name}`}
                      >
                        <Trash2 size={11} />
                      </button>
                    )}
                  </div>
                </div>

                {isAddingPl && library.playlists.length > 0 && (
                  <div className="cd-music-pl-assign">
                    {library.playlists.map((pl) => {
                      const inPl = pl.trackIds.includes(track.id);
                      return (
                        <button
                          key={pl.id}
                          type="button"
                          className={`playlist-tab ${inPl ? 'active' : ''}`}
                          onClick={() =>
                            inPl
                              ? void handleRemoveFromPlaylist(pl.id, track.id)
                              : void handleAddToPlaylist(pl.id, track.id)
                          }
                        >
                          {inPl ? '✓ ' : '+ '}
                          {pl.name}
                        </button>
                      );
                    })}
                  </div>
                )}

                {isEditing && (
                  <div className="cd-music-trim-editor">
                    <div className="cd-music-trim-grid">
                      <label className="field">
                        <span>Trim In (s)</span>
                        <input
                          type="number"
                          className="input"
                          min={0}
                          step={0.5}
                          value={trimStartInput}
                          onChange={(e) => setTrimStartInput(e.target.value)}
                        />
                      </label>
                      <label className="field">
                        <span>Trim Out (s)</span>
                        <input
                          type="number"
                          className="input"
                          min={0}
                          step={0.5}
                          placeholder="End"
                          value={trimEndInput}
                          onChange={(e) => setTrimEndInput(e.target.value)}
                        />
                      </label>
                      <label className="field">
                        <span>Vol ({Math.round(trackVolumeInput * 100)}%)</span>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.05}
                          value={trackVolumeInput}
                          onChange={(e) => setTrackVolumeInput(Number(e.target.value))}
                        />
                      </label>
                    </div>
                    <div className="row-wrap" style={{ justifyContent: 'flex-end', gap: 6 }}>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ height: 22, fontSize: 10.5 }}
                        onClick={() => setEditingTrackId(null)}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="btn-accent"
                        style={{ height: 22, fontSize: 10.5 }}
                        onClick={() => void handleSaveTrackTrim(track)}
                      >
                        Save Trim
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Transport & Scrub Bar */}
      <div className="cd-music-transport">
        <div className="cd-music-now-playing">
          <span className={`dot ${snapshot.playing ? 'green' : hasLoadedTrack ? 'amber' : 'off'}`} />
          <span className="cd-music-now-title">
            {snapshot.currentTrackName
              ? `${snapshot.currentTrackName}${snapshot.status === 'fading-out' ? ' (Fading…)' : ''}`
              : 'No audio playing'}
          </span>
          <span className="cd-music-time-readout">
            {hasLoadedTrack
              ? `${formatAudioTime(displayedElapsedSec)} / ${formatAudioTime(displayedTotalSec)}`
              : '00:00 / 00:00'}
          </span>
        </div>

        <input
          type="range"
          className="cd-music-scrub"
          aria-label="Audio scrub position"
          disabled={!hasLoadedTrack}
          min={scrubMin}
          max={scrubMax}
          step={0.25}
          value={scrubVal}
          onChange={(e) => audioEngine.seek(Number(e.target.value))}
        />

        <div className="cd-music-transport-btns">
          <button
            type="button"
            className="btn-secondary"
            disabled={playlistTracks.length === 0}
            onClick={() => void audioEngine.prev()}
            title="Previous track"
            aria-label="Previous track"
          >
            <SkipBack size={12} />
          </button>

          <button
            type="button"
            className="btn-accent cd-music-play-main"
            disabled={!hasLoadedTrack && playlistTracks.length === 0}
            onClick={() => void audioEngine.togglePlayPause()}
            title={snapshot.playing ? 'Pause' : 'Play'}
          >
            {snapshot.playing ? <Pause size={13} /> : <Play size={13} />}
            <span>{snapshot.playing ? 'Pause' : 'Play'}</span>
          </button>

          <button
            type="button"
            className="btn-secondary"
            disabled={playlistTracks.length === 0}
            onClick={() => void audioEngine.next()}
            title="Next track"
            aria-label="Next track"
          >
            <SkipForward size={12} />
          </button>

          <button
            type="button"
            className="btn-secondary"
            disabled={!hasLoadedTrack}
            onClick={() => audioEngine.clearAudio()}
            title="Fade out and stop music"
            aria-label="Fade out and stop music"
          >
            <Square size={11} />
          </button>
        </div>
      </div>
    </div>
  );
};
