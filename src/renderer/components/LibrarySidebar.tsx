import React from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  ExternalLink,
  FileUp,
  ListMusic,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { Playlist, PlaylistItem, SearchResult } from '@shared/types';

interface LibrarySidebarProps {
  totalSongs: number;
  searchQuery: string;
  searchResults: SearchResult[];
  selectedSongId: string | null;
  activePlaylistId: string | null;
  activePlaylistItemId: string | null;
  playlists: Playlist[];
  onSearchChange: (q: string) => void;
  onWebSearch: (q: string) => void;
  onSelectSong: (songId: string) => void;
  onEditSong: (songId: string) => void;
  onAddSongToPlaylist: (songId: string) => void;
  onNewSong: () => void;
  onQuickImport: () => void;
  onImportProPresenter?: () => void;
  onSelectPlaylist: (playlistId: string | null) => void;
  onManagePlaylists: () => void;
  onSelectPlaylistItem: (playlistId: string, item: PlaylistItem) => void;
  onMovePlaylistItem: (playlistId: string, index: number, direction: -1 | 1) => void;
  onRemovePlaylistItem: (playlistId: string, itemId: string) => void;
}

export const LibrarySidebar: React.FC<LibrarySidebarProps> = ({
  totalSongs,
  searchQuery,
  searchResults,
  selectedSongId,
  activePlaylistId,
  activePlaylistItemId,
  playlists,
  onSearchChange,
  onWebSearch,
  onSelectSong,
  onEditSong,
  onAddSongToPlaylist,
  onNewSong,
  onQuickImport,
  onImportProPresenter,
  onSelectPlaylist,
  onManagePlaylists,
  onSelectPlaylistItem,
  onMovePlaylistItem,
  onRemovePlaylistItem,
}) => {
  const activePlaylist = playlists.find((p) => p.id === activePlaylistId) || null;
  const trimmedQuery = searchQuery.trim();

  return (
    <aside className="library-sidebar">
      {/* Top half: Song Library + Single Search Box */}
      <section className="sidebar-section sidebar-songs">
        <div className="sidebar-header">
          <span className="sidebar-title">
            Libraries
            <span className="count-badge">{totalSongs}</span>
          </span>
          <div className="row-wrap" style={{ gap: 2 }}>
            <button
              type="button"
              className="btn-icon"
              onClick={onQuickImport}
              title="Quick Import raw lyrics"
              aria-label="Quick Import raw lyrics"
            >
              <Sparkles size={14} />
            </button>
            {onImportProPresenter && (
              <button
                type="button"
                className="btn-icon"
                onClick={onImportProPresenter}
                title="Import ProPresenter (.pro / .pro6 / .proBundle)"
                aria-label="Import ProPresenter file"
              >
                <FileUp size={14} />
              </button>
            )}
            <button
              type="button"
              className="btn-icon"
              onClick={onNewSong}
              title="Create new song"
              aria-label="Create new song"
            >
              <Plus size={15} />
            </button>
          </div>
        </div>

        <div className="search-box-wrap">
          <div className="search-input-row">
            <Search size={13} className="search-icon" />
            <input
              type="text"
              className="search-input"
              placeholder="Search title, Tamil/Mal/Hindi, lyrics…"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              aria-label="Search song library"
            />
            {searchQuery && (
              <button
                type="button"
                className="search-clear-btn"
                onClick={() => onSearchChange('')}
                title="Clear search"
                aria-label="Clear search"
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>

        {trimmedQuery && searchResults.length === 0 && (
          <div className="web-search-fallback">
            <span>No song matched &ldquo;{trimmedQuery}&rdquo; in your library.</span>
            <button
              type="button"
              className="btn-accent"
              style={{ justifyContent: 'center', height: 28, fontSize: 11.5 }}
              onClick={() => onWebSearch(trimmedQuery)}
            >
              <ExternalLink size={12} />
              <span>Search web for &ldquo;{trimmedQuery}&rdquo; lyrics</span>
            </button>
            <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
              Opens in your normal browser. Then copy &amp; paste into Quick Import.
            </span>
          </div>
        )}

        <div className="sidebar-list">
          {searchResults.map((result) => {
            const isSelected = selectedSongId === result.songId && !activePlaylistItemId;
            return (
              <div
                key={result.songId}
                className={`list-item ${isSelected ? 'active' : ''}`}
                role="button"
                tabIndex={0}
                onClick={() => onSelectSong(result.songId)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectSong(result.songId);
                  }
                }}
              >
                <div className="list-item-main">
                  <span className="list-item-title">{result.title}</span>
                  <span className="list-item-sub">
                    {trimmedQuery && result.snippet
                      ? result.snippet
                      : result.artist || result.altTitles[0] || 'ChordPro song'}
                  </span>
                  <div className="lang-chips">
                    {result.languages.map((code) => (
                      <span key={code} className="lang-chip">
                        {code}
                      </span>
                    ))}
                  </div>
                </div>
                <div
                  className="row-wrap"
                  style={{ gap: 1, flexShrink: 0 }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    className="btn-icon"
                    title={
                      activePlaylist
                        ? `Add to "${activePlaylist.name}"`
                        : 'Create a playlist to add songs'
                    }
                    aria-label={`Add ${result.title} to playlist`}
                    onClick={() => onAddSongToPlaylist(result.songId)}
                  >
                    <Plus size={13} />
                  </button>
                  <button
                    type="button"
                    className="btn-icon"
                    title={`Edit ${result.title}`}
                    aria-label={`Edit ${result.title}`}
                    onClick={() => onEditSong(result.songId)}
                  >
                    <Pencil size={12} />
                  </button>
                </div>
              </div>
            );
          })}

          {trimmedQuery && searchResults.length > 0 && (
            <button
              type="button"
              className="btn-secondary"
              style={{ marginTop: 6, justifyContent: 'center', fontSize: 11 }}
              onClick={() => onWebSearch(trimmedQuery)}
            >
              <ExternalLink size={12} />
              <span>Search web for &ldquo;{trimmedQuery}&rdquo; lyrics</span>
            </button>
          )}
        </div>
      </section>

      {/* Bottom half: Service Playlists */}
      <section className="sidebar-section sidebar-playlists">
        <div className="sidebar-header">
          <span className="sidebar-title">
            <ListMusic size={12} />
            Playlists
            <span className="count-badge">{playlists.length}</span>
          </span>
          <button
            type="button"
            className="btn-secondary"
            style={{ height: 24, padding: '0 8px', fontSize: 11 }}
            onClick={onManagePlaylists}
          >
            Manage
          </button>
        </div>

        {playlists.length > 0 && (
          <div className="playlist-tabs">
            {playlists.map((pl) => (
              <button
                key={pl.id}
                type="button"
                className={`playlist-tab ${pl.id === activePlaylistId ? 'active' : ''}`}
                onClick={() => onSelectPlaylist(pl.id)}
              >
                {pl.name} ({pl.items.length})
              </button>
            ))}
          </div>
        )}

        <div className="sidebar-list">
          {!activePlaylist ? (
            <div style={{ padding: '12px 8px', fontSize: 11.5, color: 'var(--text-muted)' }}>
              No playlist yet. Click <strong>Manage</strong> to create a Sunday service setlist.
            </div>
          ) : activePlaylist.items.length === 0 ? (
            <div style={{ padding: '12px 8px', fontSize: 11.5, color: 'var(--text-muted)' }}>
              &ldquo;{activePlaylist.name}&rdquo; is empty. Click <strong>+</strong> next to any song above to add it.
            </div>
          ) : (
            activePlaylist.items.map((item, idx) => {
              const isActiveItem = item.id === activePlaylistItemId;
              const isScriptureItem = item.kind === 'scripture';
              return (
                <div
                  key={item.id}
                  className={`list-item ${isActiveItem ? 'active' : ''}`}
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectPlaylistItem(activePlaylist.id, item)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectPlaylistItem(activePlaylist.id, item);
                    }
                  }}
                >
                  <div className="list-item-main">
                    <span className="list-item-title" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                      {isScriptureItem && <BookOpen size={12} color="var(--accent)" style={{ flexShrink: 0 }} />}
                      <span>
                        {idx + 1}. {item.title}
                      </span>
                    </span>
                    {isScriptureItem && (
                      <span className="list-item-sub">
                        Scripture{item.scriptureRef ? ` · ${item.scriptureRef}` : ''}
                      </span>
                    )}
                  </div>
                  <div
                    className="row-wrap"
                    style={{ gap: 0, flexShrink: 0 }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      className="btn-icon"
                      disabled={idx === 0}
                      title="Move up"
                      onClick={() => onMovePlaylistItem(activePlaylist.id, idx, -1)}
                    >
                      <ArrowUp size={12} />
                    </button>
                    <button
                      type="button"
                      className="btn-icon"
                      disabled={idx === activePlaylist.items.length - 1}
                      title="Move down"
                      onClick={() => onMovePlaylistItem(activePlaylist.id, idx, 1)}
                    >
                      <ArrowDown size={12} />
                    </button>
                    <button
                      type="button"
                      className="btn-icon"
                      title="Remove from playlist"
                      onClick={() => onRemovePlaylistItem(activePlaylist.id, item.id)}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>
    </aside>
  );
};
