import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Film,
  FolderPlus,
  Image as ImageIcon,
  LayoutGrid,
  List,
  Palette,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  SMART_MEDIA_BINS,
  buildMediaProtocolUrl,
  formatBytes,
  type MediaItem,
  type MediaLibraryData,
  type MediaSmartBin,
} from '@shared/media';
import {
  formatTransitionSummary,
  type TransitionFavorite,
  type TransitionSettings,
} from '@shared/transitions';
import { TransitionPicker } from './TransitionPicker';

interface MediaTrayProps {
  library: MediaLibraryData;
  activeItemId: string | null;
  collapsed: boolean;
  cardSize: number;
  mediaTransition: TransitionSettings;
  favorites: TransitionFavorite[];
  onToggleCollapse: () => void;
  onCardSizeChange: (size: number) => void;
  onSelectMedia: (item: MediaItem) => void;
  onClearMedia: () => void;
  onInspectMedia: (item: MediaItem) => void;
  onImportMedia: () => void;
  onOpenVideoStudio?: () => void;
  onCreatePlaylist: (name: string) => Promise<void>;
  onDeletePlaylist: (playlistId: string) => Promise<void>;
  onCleanUpUnlinked: () => Promise<void>;
  onChangeMediaTransition: (next: TransitionSettings) => void;
  onSaveFavorite: (name: string, settings: TransitionSettings) => void;
  onDeleteFavorite: (favId: string) => void;
  onVisibleItemsChange?: (itemIds: string[]) => void;
}

export const MediaTray: React.FC<MediaTrayProps> = ({
  library,
  activeItemId,
  collapsed,
  cardSize,
  mediaTransition,
  favorites,
  onToggleCollapse,
  onCardSizeChange,
  onSelectMedia,
  onClearMedia,
  onInspectMedia,
  onImportMedia,
  onOpenVideoStudio,
  onCreatePlaylist,
  onDeletePlaylist,
  onCleanUpUnlinked,
  onChangeMediaTransition,
  onSaveFavorite,
  onDeleteFavorite,
  onVisibleItemsChange,
}) => {
  const [selectedBin, setSelectedBin] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'cards' | 'list'>('cards');
  const [pickerOpen, setPickerOpen] = useState(false);

  const activeItem = useMemo(
    () => library.items.find((i) => i.id === activeItemId) || null,
    [activeItemId, library.items],
  );

  const isSmartBin = SMART_MEDIA_BINS.some((b) => b.id === selectedBin);
  const activePlaylist = useMemo(
    () => library.playlists.find((p) => p.id === selectedBin) || null,
    [library.playlists, selectedBin],
  );
  const effectiveSelectedBin = isSmartBin || activePlaylist ? selectedBin : 'all';

  const visibleItems = useMemo(() => {
    if (activePlaylist) {
      const byId = new Map(library.items.map((i) => [i.id, i]));
      return activePlaylist.itemIds
        .map((id) => byId.get(id))
        .filter((i): i is MediaItem => Boolean(i));
    }
    const bin = effectiveSelectedBin as MediaSmartBin;
    switch (bin) {
      case 'gradients':
        return library.items.filter((i) => i.kind === 'gradient');
      case 'images':
        return library.items.filter((i) => i.kind === 'image');
      case 'videos':
        return library.items.filter((i) => i.kind === 'video');
      case 'all':
      default:
        return library.items;
    }
  }, [activePlaylist, effectiveSelectedBin, library.items]);

  useEffect(() => {
    onVisibleItemsChange?.(visibleItems.map((i) => i.id));
  }, [onVisibleItemsChange, visibleItems]);

  const handleNewPlaylist = async () => {
    const name = window.prompt('Name for new media playlist:');
    if (!name || !name.trim()) return;
    await onCreatePlaylist(name.trim());
  };

  const handleDeletePlaylist = async () => {
    if (!activePlaylist) return;
    if (!window.confirm(`Delete media playlist "${activePlaylist.name}"? (Your files stay safe.)`)) return;
    await onDeletePlaylist(activePlaylist.id);
    setSelectedBin('all');
  };

  const handleQuickCutFade = () => {
    if (mediaTransition.preset === 'cut') {
      onChangeMediaTransition({ ...mediaTransition, preset: 'fade', durationMs: Math.max(250, mediaTransition.durationMs) });
    } else {
      onChangeMediaTransition({ ...mediaTransition, preset: 'cut' });
    }
  };

  return (
    <section className={`media-tray ${collapsed ? 'collapsed' : ''}`} aria-label="Background Media Tray">
      {/* Header Bar */}
      <div className="media-tray-header">
        <div className="row-wrap" style={{ gap: 8 }}>
          <button
            type="button"
            className="media-tray-toggle"
            onClick={onToggleCollapse}
            title={collapsed ? 'Expand MEDIA tray' : 'Collapse MEDIA tray'}
          >
            {collapsed ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            <span>MEDIA</span>
          </button>

          {activeItem ? (
            <span className="media-active-pill" title={`Active background: ${activeItem.name}`}>
              <span className="dot green" />
              <span>{activeItem.name}</span>
              <button
                type="button"
                className="media-active-clear"
                onClick={onClearMedia}
                title="Clear background media"
                aria-label="Clear background media"
              >
                <X size={11} />
              </button>
            </span>
          ) : (
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              Click any background to send live
            </span>
          )}
        </div>

        <div className="row-wrap" style={{ gap: 6, position: 'relative' }}>
          {!collapsed && (
            <>
              <select
                className="select media-bin-select"
                value={effectiveSelectedBin}
                onChange={(e) => setSelectedBin(e.target.value)}
                aria-label="Media category or playlist"
              >
                <optgroup label="Smart Bins">
                  {SMART_MEDIA_BINS.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.label}
                    </option>
                  ))}
                </optgroup>
                {library.playlists.length > 0 && (
                  <optgroup label="Playlists">
                    {library.playlists.map((pl) => (
                      <option key={pl.id} value={pl.id}>
                        {pl.name} ({pl.itemIds.length})
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>

              <button
                type="button"
                className="btn-icon"
                onClick={() => void handleNewPlaylist()}
                title="Create new media playlist"
                aria-label="Create new media playlist"
              >
                <FolderPlus size={14} />
              </button>

              {activePlaylist && (
                <button
                  type="button"
                  className="btn-icon"
                  onClick={() => void handleDeletePlaylist()}
                  title={`Delete playlist "${activePlaylist.name}"`}
                  aria-label="Delete selected media playlist"
                >
                  <Trash2 size={14} />
                </button>
              )}

              <div className="media-view-toggle">
                <button
                  type="button"
                  className={`media-vt-btn ${viewMode === 'cards' ? 'active' : ''}`}
                  onClick={() => setViewMode('cards')}
                  title="Card grid view"
                  aria-label="Card grid view"
                >
                  <LayoutGrid size={13} />
                </button>
                <button
                  type="button"
                  className={`media-vt-btn ${viewMode === 'list' ? 'active' : ''}`}
                  onClick={() => setViewMode('list')}
                  title="List view"
                  aria-label="List view"
                >
                  <List size={13} />
                </button>
              </div>

              {viewMode === 'cards' && (
                <input
                  type="range"
                  className="media-size-slider"
                  min={120}
                  max={240}
                  step={10}
                  value={cardSize}
                  onChange={(e) => onCardSizeChange(Number(e.target.value))}
                  title={`Thumbnail size: ${cardSize}px`}
                  aria-label="Media thumbnail size"
                />
              )}

              <button
                type="button"
                className="btn-secondary media-bar-btn"
                onClick={handleQuickCutFade}
                title="Quick toggle between Cut and Fade for background transitions"
              >
                <span>{mediaTransition.preset === 'cut' ? 'Cut' : 'Fade'}</span>
              </button>

              <button
                type="button"
                className={`btn-secondary media-bar-btn ${pickerOpen ? 'active-btn' : ''}`}
                onClick={() => setPickerOpen((o) => !o)}
                title="Configure background media transition"
              >
                <Sparkles size={12} />
                <span>{formatTransitionSummary(mediaTransition)}</span>
              </button>

              <button
                type="button"
                className="btn-secondary media-bar-btn"
                onClick={() => void onCleanUpUnlinked()}
                title="Remove unused files in the media/ folder that aren't in your library"
              >
                <Trash2 size={12} />
                <span>Clean Up</span>
              </button>
            </>
          )}

          {onOpenVideoStudio && (
            <button
              type="button"
              className="btn-secondary media-bar-btn"
              onClick={onOpenVideoStudio}
              title="Open local procedural Background Video Maker"
            >
              <Film size={12} />
              <span>Make Video…</span>
            </button>
          )}

          <button
            type="button"
            className="btn-accent media-bar-btn"
            onClick={onImportMedia}
            title="Import PNG, JPG, WEBP, GIF, MP4, WEBM, MOV, or M4V background media"
          >
            <Upload size={12} />
            <span>Import Media…</span>
          </button>

          {pickerOpen && (
            <div className="tp-popover" style={{ bottom: 'calc(100% + 8px)', right: 0 }}>
              <TransitionPicker
                title="Background Transition"
                value={mediaTransition}
                favorites={favorites}
                onChange={onChangeMediaTransition}
                onSaveFavorite={onSaveFavorite}
                onDeleteFavorite={onDeleteFavorite}
                onClose={() => setPickerOpen(false)}
              />
            </div>
          )}
        </div>
      </div>

      {/* Body */}
      {!collapsed && (
        <div className="media-tray-body">
          {visibleItems.length === 0 ? (
            <div className="media-empty-hint">
              No media in this view yet. Click <strong>Import Media…</strong> to add images or looping videos.
            </div>
          ) : viewMode === 'cards' ? (
            <div className="media-cards-row">
              {visibleItems.map((item) => {
                const isActive = item.id === activeItemId;
                const url = item.filename ? buildMediaProtocolUrl(item.filename) : undefined;
                return (
                  <div
                    key={item.id}
                    className={`media-card ${isActive ? 'live' : ''}`}
                    style={{ width: cardSize, minWidth: cardSize }}
                  >
                    <button
                      type="button"
                      className="media-card-trigger"
                      onClick={() => onSelectMedia(item)}
                      title={
                        isActive
                          ? `Click again to clear "${item.name}"`
                          : `Click to send "${item.name}" to the background layer`
                      }
                    >
                      <div className="media-card-thumb">
                        {item.kind === 'gradient' && (
                          <div className="bg-surface-fill" style={{ backgroundImage: item.gradientCss }} />
                        )}
                        {item.kind === 'image' && url && (
                          <img src={url} alt={item.name} className="media-card-img" loading="lazy" draggable={false} />
                        )}
                        {item.kind === 'video' && (
                          <div className="media-card-video-thumb">
                            <Film size={22} color="#fcdf50" />
                            <span>VIDEO</span>
                          </div>
                        )}
                        <span className="media-kind-badge">
                          {item.kind === 'gradient' ? (
                            <Palette size={10} />
                          ) : item.kind === 'image' ? (
                            <ImageIcon size={10} />
                          ) : (
                            <Film size={10} />
                          )}
                        </span>
                        {isActive && <span className="media-live-chip">LIVE</span>}
                      </div>
                      <span className="media-card-title">{item.name}</span>
                    </button>
                    <button
                      type="button"
                      className="media-card-inspect"
                      onClick={() => onInspectMedia(item)}
                      title={`Inspect "${item.name}"`}
                      aria-label={`Inspect ${item.name}`}
                    >
                      <SlidersHorizontal size={11} />
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="media-list-view">
              {visibleItems.map((item) => {
                const isActive = item.id === activeItemId;
                return (
                  <div key={item.id} className={`media-list-row ${isActive ? 'live' : ''}`}>
                    <button
                      type="button"
                      className="media-list-main"
                      onClick={() => onSelectMedia(item)}
                    >
                      <span className={`dot ${isActive ? 'green' : 'off'}`} />
                      <span className="media-list-name">{item.name}</span>
                      <span className="media-list-meta">
                        {item.kind.toUpperCase()} · {item.scaling}
                        {item.sizeBytes ? ` · ${formatBytes(item.sizeBytes)}` : ''}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ height: 24, fontSize: 11, padding: '0 8px' }}
                      onClick={() => onInspectMedia(item)}
                    >
                      <SlidersHorizontal size={11} />
                      <span>Inspect</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
