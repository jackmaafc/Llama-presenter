import React, { useEffect, useRef, useState } from 'react';
import { BookmarkPlus, Play, Save, Trash2, Volume2, VolumeX, X } from 'lucide-react';
import {
  buildMediaProtocolUrl,
  formatBytes,
  formatSeconds,
  type MediaCueBookmark,
  type MediaItem,
  type MediaPlayback,
  type MediaPlaylist,
  type MediaScaling,
} from '@shared/media';
import { applyMediaSinkId } from '../audio/audioEngine';
import { getApi } from '../utils/api';

interface MediaInspectorModalProps {
  item: MediaItem;
  playlists: MediaPlaylist[];
  previewAudioDeviceId?: string;
  onClose: () => void;
  onSaveItem: (itemId: string, patch: Partial<MediaItem>) => Promise<void>;
  onDeleteItem: (itemId: string) => Promise<void>;
  onTogglePlaylistMembership: (playlistId: string, itemId: string, member: boolean) => Promise<void>;
  onSendLive: (item: MediaItem) => void;
  onMediaCreated?: (item: MediaItem) => void;
}

export const MediaInspectorModal: React.FC<MediaInspectorModalProps> = ({
  item,
  playlists,
  previewAudioDeviceId,
  onClose,
  onSaveItem,
  onDeleteItem,
  onTogglePlaylistMembership,
  onSendLive,
  onMediaCreated,
}) => {
  const [name, setName] = useState(item.name);
  const [scaling, setScaling] = useState<MediaScaling>(item.scaling);
  const [playback, setPlayback] = useState<MediaPlayback>(item.playback);
  const [volume, setVolume] = useState<number>(item.volume);
  const [muted, setMuted] = useState<boolean>(item.muted);
  const [playbackRate, setPlaybackRate] = useState<number>(item.playbackRate);
  const [trimStartSec, setTrimStartSec] = useState<number>(item.trimStartSec);
  const [trimEndSec, setTrimEndSec] = useState<string>(
    item.trimEndSec !== null ? String(item.trimEndSec) : '',
  );
  const [cues, setCues] = useState<MediaCueBookmark[]>(item.cues || []);
  const [newCueLabel, setNewCueLabel] = useState('');
  const [newCueTime, setNewCueTime] = useState('0');
  const [saving, setSaving] = useState(false);
  const [convertingMp4, setConvertingMp4] = useState(false);
  const [mp4Note, setMp4Note] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const previewBgVideoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const v = previewVideoRef.current;
    if (!v) return;
    v.muted = muted;
    v.volume = muted ? 0 : Math.max(0, Math.min(1, volume));
    v.playbackRate = Math.max(0.5, Math.min(2.0, playbackRate));
    if (!muted) {
      void applyMediaSinkId(v, previewAudioDeviceId);
    }
    if (previewBgVideoRef.current) {
      previewBgVideoRef.current.playbackRate = Math.max(0.5, Math.min(2.0, playbackRate));
    }
  }, [muted, playbackRate, previewAudioDeviceId, volume]);

  const isBuiltIn = Boolean(item.builtIn);
  const mediaUrl = item.filename ? buildMediaProtocolUrl(item.filename) : undefined;

  const handleAddCue = () => {
    const t = Math.max(0, Number(newCueTime) || 0);
    const label = newCueLabel.trim() || `Cue at ${formatSeconds(t)}`;
    setCues((prev) => [
      ...prev,
      {
        id: `cue-${Date.now().toString(36)}`,
        label: label.slice(0, 60),
        timeSec: Number(t.toFixed(2)),
      },
    ]);
    setNewCueLabel('');
  };

  const handleCaptureCurrentTime = () => {
    const v = previewVideoRef.current;
    if (!v) return;
    setNewCueTime(v.currentTime.toFixed(1));
  };

  const handleJumpToCue = (timeSec: number) => {
    const v = previewVideoRef.current;
    if (!v) return;
    v.currentTime = timeSec;
    void v.play().catch(() => {});
  };

  const handleSave = async () => {
    if (isBuiltIn) {
      onClose();
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      const parsedEnd = trimEndSec.trim() === '' ? null : Number(trimEndSec);
      const validEnd =
        parsedEnd !== null && Number.isFinite(parsedEnd) && parsedEnd > trimStartSec
          ? Number(parsedEnd.toFixed(2))
          : null;
      await onSaveItem(item.id, {
        name: name.trim() || item.name,
        scaling,
        playback,
        volume,
        muted,
        playbackRate,
        trimStartSec: Math.max(0, Number(trimStartSec) || 0),
        trimEndSec: validEnd,
        cues,
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save media settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (isBuiltIn) return;
    if (!window.confirm(`Delete "${item.name}" from your library and media folder?`)) return;
    setSaving(true);
    try {
      await onDeleteItem(item.id);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not delete media.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Media Inspector">
      <div className="modal-dialog wide">
        <div className="modal-header">
          <div>
            <h2 className="modal-title">Media Inspector</h2>
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              {item.kind.toUpperCase()} · {item.builtIn ? 'Built-in original gradient' : `${item.filename} (${formatBytes(item.sizeBytes)})`}
            </span>
          </div>
          <div className="row-wrap">
            <button
              type="button"
              className="btn-accent"
              onClick={() => onSendLive(item)}
            >
              <Play size={13} />
              <span>Send to Background</span>
            </button>
            <button type="button" className="btn-icon" onClick={onClose} aria-label="Close">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Visual Preview */}
          <div className="mi-preview-frame">
            {item.kind === 'gradient' && (
              <div className="bg-surface-fill" style={{ backgroundImage: item.gradientCss }} />
            )}
            {item.kind === 'image' && mediaUrl && (
              scaling === 'blur' ? (
                <div className="bg-surface-fill bg-blur-wrap">
                  <img src={mediaUrl} alt="" aria-hidden="true" className="bg-blur-backdrop" />
                  <img src={mediaUrl} alt={name} className="bg-blur-foreground" />
                </div>
              ) : (
                <img
                  src={mediaUrl}
                  alt={name}
                  className="bg-surface-media"
                  style={{ objectFit: scaling }}
                />
              )
            )}
            {item.kind === 'video' && mediaUrl && (
              scaling === 'blur' ? (
                <div className="bg-surface-fill bg-blur-wrap">
                  <video
                    ref={previewBgVideoRef}
                    src={mediaUrl}
                    className="bg-blur-backdrop"
                    muted
                    playsInline
                    autoPlay
                    loop
                  />
                  <video
                    ref={previewVideoRef}
                    src={mediaUrl}
                    className="bg-blur-foreground"
                    controls
                    muted={muted}
                    playsInline
                    onLoadedMetadata={(e) => {
                      e.currentTarget.playbackRate = playbackRate;
                      e.currentTarget.volume = muted ? 0 : Math.max(0, Math.min(1, volume));
                    }}
                    onPlay={() => void previewBgVideoRef.current?.play().catch(() => {})}
                    onPause={() => previewBgVideoRef.current?.pause()}
                    onSeeked={(e) => {
                      if (previewBgVideoRef.current) {
                        previewBgVideoRef.current.currentTime = e.currentTarget.currentTime;
                      }
                    }}
                  />
                </div>
              ) : (
                <video
                  ref={previewVideoRef}
                  src={mediaUrl}
                  className="bg-surface-media"
                  style={{ objectFit: scaling }}
                  controls
                  muted={muted}
                  playsInline
                  onLoadedMetadata={(e) => {
                    e.currentTarget.playbackRate = playbackRate;
                    e.currentTarget.volume = muted ? 0 : Math.max(0, Math.min(1, volume));
                  }}
                />
              )
            )}
          </div>

          {errorMsg && <div className="error-banner">{errorMsg}</div>}

          <div className="form-grid">
            <label className="field">
              <span>Display Name</span>
              <input
                className="input"
                value={name}
                disabled={isBuiltIn}
                maxLength={120}
                onChange={(e) => setName(e.target.value)}
              />
            </label>

            <label className="field">
              <span>Scaling</span>
              <select
                className="select"
                value={scaling}
                disabled={isBuiltIn}
                onChange={(e) => setScaling(e.target.value as MediaScaling)}
              >
                <option value="cover">Fill Screen (Cover)</option>
                <option value="contain">Fit Inside (Contain)</option>
                <option value="fill">Stretch (Fill)</option>
                <option value="blur">Blurred Backdrop Fit</option>
              </select>
            </label>

            {item.kind === 'video' && (
              <label className="field">
                <span>When Video Ends</span>
                <select
                  className="select"
                  value={playback}
                  disabled={isBuiltIn}
                  onChange={(e) => setPlayback(e.target.value as MediaPlayback)}
                >
                  <option value="loop">Loop Smoothly</option>
                  <option value="stop">Hold Last Frame</option>
                  <option value="next">Advance to Next Item</option>
                </select>
              </label>
            )}
          </div>

          {item.kind === 'video' && (
            <>
              <div className="form-grid">
                <label className="field">
                  <span className="row-wrap" style={{ gap: 6 }}>
                    <button
                      type="button"
                      className="btn-icon"
                      style={{ width: 22, height: 22 }}
                      onClick={() => setMuted((m) => !m)}
                      title={muted ? 'Unmute video' : 'Mute video'}
                    >
                      {muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
                    </button>
                    <span>
                      Volume: <strong>{muted ? 'Muted' : `${Math.round(volume * 100)}%`}</strong>
                    </span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    disabled={isBuiltIn || muted}
                    value={volume}
                    onChange={(e) => setVolume(Number(e.target.value))}
                  />
                </label>

                <label className="field">
                  <span>
                    Speed: <strong>{playbackRate.toFixed(2)}×</strong>
                  </span>
                  <input
                    type="range"
                    min={0.5}
                    max={2.0}
                    step={0.05}
                    disabled={isBuiltIn}
                    value={playbackRate}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      setPlaybackRate(next);
                      if (previewVideoRef.current) previewVideoRef.current.playbackRate = next;
                    }}
                  />
                </label>
              </div>

              <div className="form-grid">
                <label className="field">
                  <span>Trim In (seconds)</span>
                  <input
                    type="number"
                    className="input"
                    min={0}
                    step={0.5}
                    disabled={isBuiltIn}
                    value={trimStartSec}
                    onChange={(e) => setTrimStartSec(Math.max(0, Number(e.target.value) || 0))}
                  />
                </label>
                <label className="field">
                  <span>Trim Out (seconds, blank = full length)</span>
                  <input
                    type="number"
                    className="input"
                    min={0}
                    step={0.5}
                    disabled={isBuiltIn}
                    placeholder="Full length"
                    value={trimEndSec}
                    onChange={(e) => setTrimEndSec(e.target.value)}
                  />
                </label>
              </div>

              {/* Cue Bookmarks */}
              <div className="card-box">
                <span className="rail-section-label">Cue Bookmarks</span>
                {cues.length === 0 ? (
                  <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                    No bookmarks yet. Add timestamps to jump to key moments quickly.
                  </span>
                ) : (
                  <div className="row-wrap" style={{ gap: 6, marginTop: 4 }}>
                    {cues.map((cue) => (
                      <div key={cue.id} className="tp-fav-chip">
                        <button
                          type="button"
                          className="tp-fav-apply"
                          onClick={() => handleJumpToCue(cue.timeSec)}
                          title={`Jump preview to ${formatSeconds(cue.timeSec)}`}
                        >
                          {cue.label} ({formatSeconds(cue.timeSec)})
                        </button>
                        <button
                          type="button"
                          className="tp-fav-remove"
                          onClick={() => setCues((prev) => prev.filter((c) => c.id !== cue.id))}
                          aria-label={`Remove cue ${cue.label}`}
                        >
                          <X size={10} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="row-wrap" style={{ gap: 6, marginTop: 8 }}>
                  <input
                    className="input"
                    style={{ flex: 1, height: 28 }}
                    placeholder="Cue name (e.g. Chorus loop)"
                    value={newCueLabel}
                    maxLength={60}
                    onChange={(e) => setNewCueLabel(e.target.value)}
                  />
                  <input
                    type="number"
                    className="input"
                    style={{ width: 88, height: 28 }}
                    min={0}
                    step={0.5}
                    value={newCueTime}
                    onChange={(e) => setNewCueTime(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ height: 28, fontSize: 11 }}
                    onClick={handleCaptureCurrentTime}
                  >
                    Use Current
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ height: 28, fontSize: 11 }}
                    onClick={handleAddCue}
                  >
                    <BookmarkPlus size={12} />
                    <span>Add Cue</span>
                  </button>
                </div>
              </div>
            </>
          )}

          {/* Media Playlists Membership */}
          {playlists.length > 0 && (
            <div className="card-box">
              <span className="rail-section-label">Include in Media Playlists</span>
              <div className="row-wrap" style={{ gap: 6, marginTop: 6 }}>
                {playlists.map((pl) => {
                  const isMember = pl.itemIds.includes(item.id);
                  return (
                    <button
                      key={pl.id}
                      type="button"
                      className={`playlist-tab ${isMember ? 'active' : ''}`}
                      onClick={() => void onTogglePlaylistMembership(pl.id, item.id, !isMember)}
                    >
                      {isMember ? '✓ ' : '+ '}
                      {pl.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {!isBuiltIn && (
              <button
                type="button"
                className="btn-danger"
                disabled={saving || convertingMp4}
                onClick={() => void handleDelete()}
              >
                <Trash2 size={13} />
                <span>Delete Media</span>
              </button>
            )}
            {!isBuiltIn && item.kind === 'video' && item.filename && !item.filename.toLowerCase().endsWith('.mp4') && (
              <button
                type="button"
                className="btn-secondary"
                disabled={saving || convertingMp4}
                onClick={() => {
                  setErrorMsg(null);
                  setMp4Note(null);
                  setConvertingMp4(true);
                  void getApi()
                    .convertMediaToMp4(item.id)
                    .then((res) => {
                      if (!res.ok || !res.data) {
                        setErrorMsg(res.error || 'MP4 conversion failed.');
                        return;
                      }
                      onMediaCreated?.(res.data);
                      setMp4Note(`Created H.264 MP4: "${res.data.name}"`);
                    })
                    .finally(() => setConvertingMp4(false));
                }}
              >
                <span>{convertingMp4 ? 'Converting MP4…' : 'Convert to MP4 (FFmpeg)'}</span>
              </button>
            )}
            {mp4Note && <span style={{ fontSize: 11.5, color: '#37b28e' }}>{mp4Note}</span>}
          </div>
          <div className="row-wrap">
            <button type="button" className="btn-secondary" onClick={onClose}>
              Cancel
            </button>
            {!isBuiltIn && (
              <button
                type="button"
                className="btn-accent"
                disabled={saving}
                onClick={() => void handleSave()}
              >
                <Save size={13} />
                <span>{saving ? 'Saving…' : 'Save Changes'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
