import React, { useState } from 'react';
import { Copy, Plus, Trash2, X } from 'lucide-react';
import { slugifySongId } from '@shared/chordpro';
import type { Playlist, SongSummary } from '@shared/types';

interface PlaylistModalProps {
  playlists: Playlist[];
  activePlaylistId: string | null;
  songs: SongSummary[];
  onClose: () => void;
  onSavePlaylist: (playlist: Playlist) => Promise<void>;
  onDeletePlaylist: (playlistId: string) => Promise<void>;
  onSelectActivePlaylist: (playlistId: string | null) => void;
}

export const PlaylistModal: React.FC<PlaylistModalProps> = ({
  playlists,
  activePlaylistId,
  songs,
  onClose,
  onSavePlaylist,
  onDeletePlaylist,
  onSelectActivePlaylist,
}) => {
  const [newName, setNewName] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(
    activePlaylistId || playlists[0]?.id || null,
  );
  const [renameValue, setRenameValue] = useState(
    playlists.find((p) => p.id === (activePlaylistId || playlists[0]?.id))?.name || '',
  );

  const selected = playlists.find((p) => p.id === selectedId) || null;

  const handleSelect = (pl: Playlist) => {
    setSelectedId(pl.id);
    setRenameValue(pl.name);
    onSelectActivePlaylist(pl.id);
  };

  const handleCreate = async () => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    let id = slugifySongId(trimmed, 'playlist');
    const existingIds = new Set(playlists.map((p) => p.id));
    let bump = 2;
    while (existingIds.has(id)) {
      id = `${slugifySongId(trimmed, 'playlist')}-${bump}`;
      bump += 1;
    }
    const now = new Date().toISOString();
    const pl: Playlist = {
      id,
      name: trimmed,
      items: [],
      createdAt: now,
      updatedAt: now,
    };
    await onSavePlaylist(pl);
    setNewName('');
    setSelectedId(pl.id);
    setRenameValue(pl.name);
    onSelectActivePlaylist(pl.id);
  };

  const handleRename = async () => {
    if (!selected || !renameValue.trim()) return;
    await onSavePlaylist({ ...selected, name: renameValue.trim() });
  };

  const handleDuplicate = async (pl: Playlist) => {
    const copyName = `${pl.name} (Copy)`;
    let id = slugifySongId(copyName, 'playlist');
    const existingIds = new Set(playlists.map((p) => p.id));
    let bump = 2;
    while (existingIds.has(id)) {
      id = `${slugifySongId(copyName, 'playlist')}-${bump}`;
      bump += 1;
    }
    const now = new Date().toISOString();
    const copy: Playlist = {
      id,
      name: copyName,
      items: pl.items.map((item, idx) => ({
        ...item,
        id: `item-${Date.now()}-${idx}`,
      })),
      createdAt: now,
      updatedAt: now,
    };
    await onSavePlaylist(copy);
    handleSelect(copy);
  };

  const handleDelete = async (pl: Playlist) => {
    if (!window.confirm(`Delete playlist "${pl.name}"? Your songs will NOT be deleted.`)) return;
    await onDeletePlaylist(pl.id);
    if (selectedId === pl.id) {
      const remaining = playlists.filter((p) => p.id !== pl.id);
      setSelectedId(remaining[0]?.id || null);
      setRenameValue(remaining[0]?.name || '');
    }
  };

  const handleAddSong = async (song: SongSummary) => {
    if (!selected) return;
    const item = {
      id: `item-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      songId: song.id,
      title: song.title,
    };
    await onSavePlaylist({
      ...selected,
      items: [...selected.items, item],
    });
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Manage Playlists">
      <div className="modal-dialog">
        <div className="modal-header">
          <div>
            <h2 className="modal-title">Manage Service Playlists</h2>
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              Stored as readable JSON files inside your library&apos;s <code>playlists/</code> folder.
            </span>
          </div>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="card-box">
            <div className="row-wrap">
              <input
                className="input"
                style={{ flex: 1 }}
                placeholder="New playlist name (e.g. Sunday Morning Service)"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void handleCreate()}
              />
              <button type="button" className="btn-accent" onClick={() => void handleCreate()}>
                <Plus size={14} />
                <span>Create Playlist</span>
              </button>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '260px 1fr', gap: 14 }}>
            <div className="card-box">
              <span className="rail-section-label">Your Playlists ({playlists.length})</span>
              {playlists.length === 0 ? (
                <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>No playlists yet.</span>
              ) : (
                playlists.map((pl) => (
                  <div
                    key={pl.id}
                    className={`list-item ${pl.id === selectedId ? 'active' : ''}`}
                    onClick={() => handleSelect(pl)}
                    role="button"
                    tabIndex={0}
                  >
                    <div className="list-item-main">
                      <span className="list-item-title">{pl.name}</span>
                      <span className="list-item-sub">{pl.items.length} item(s)</span>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="card-box">
              {!selected ? (
                <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                  Create or select a playlist on the left to rename, duplicate, or add songs.
                </span>
              ) : (
                <>
                  <div className="row-wrap">
                    <input
                      className="input"
                      style={{ flex: 1 }}
                      value={renameValue}
                      onChange={(e) => setRenameValue(e.target.value)}
                    />
                    <button type="button" className="btn-secondary" onClick={() => void handleRename()}>
                      Rename
                    </button>
                    <button type="button" className="btn-secondary" onClick={() => void handleDuplicate(selected)}>
                      <Copy size={13} />
                      <span>Duplicate</span>
                    </button>
                    <button type="button" className="btn-danger" onClick={() => void handleDelete(selected)}>
                      <Trash2 size={13} />
                      <span>Delete</span>
                    </button>
                  </div>

                  <span className="rail-section-label" style={{ marginTop: 6 }}>
                    Quick-Add Songs to &ldquo;{selected.name}&rdquo;
                  </span>
                  <div style={{ maxHeight: 260, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {songs.map((song) => (
                      <div key={song.id} className="list-item" style={{ background: '#1a1a1a' }}>
                        <div className="list-item-main">
                          <span className="list-item-title">{song.title}</span>
                          <span className="list-item-sub">{song.artist || song.filename}</span>
                        </div>
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ height: 26, fontSize: 11 }}
                          onClick={() => void handleAddSong(song)}
                        >
                          <Plus size={12} />
                          <span>Add</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <span />
          <button type="button" className="btn-accent" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
