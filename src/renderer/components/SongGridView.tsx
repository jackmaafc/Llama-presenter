import React, { useState } from 'react';
import { Eye, EyeOff, LayoutTemplate, Music, Pencil, Sparkles, StickyNote, Trash2 } from 'lucide-react';
import { getGroupColor } from '@shared/defaults';
import type { SlideTemplate } from '@shared/templates';
import {
  formatTransitionSummary,
  type TransitionFavorite,
  type TransitionSettings,
} from '@shared/transitions';
import type { LanguagePack, LiveState, Song, SongGroup, SongSlide } from '@shared/types';
import { SlideTextView } from './SlideTextView';
import { TransitionPicker } from './TransitionPicker';

interface SongGridViewProps {
  song: Song | null;
  slides: SongSlide[];
  groups: SongGroup[];
  languages: LanguagePack[];
  templates: SlideTemplate[];
  previewLanguages: string[];
  liveState: LiveState;
  globalLyricTransition: TransitionSettings;
  transitionFavorites: TransitionFavorite[];
  onSlideClick: (slide: SongSlide) => void;
  onEditSong: (song: Song) => void;
  onDeleteSong: (song: Song) => void;
  onNewSong: () => void;
  onUpdateSongOverrides: (song: Song, patch: { templateId?: string | null; transition?: TransitionSettings | null }) => void;
  onSaveTransitionFavorite: (name: string, settings: TransitionSettings) => void;
  onDeleteTransitionFavorite: (favId: string) => void;
}

export const SongGridView: React.FC<SongGridViewProps> = ({
  song,
  slides,
  groups,
  languages,
  templates,
  previewLanguages,
  liveState,
  globalLyricTransition,
  transitionFavorites,
  onSlideClick,
  onEditSong,
  onDeleteSong,
  onNewSong,
  onUpdateSongOverrides,
  onSaveTransitionFavorite,
  onDeleteTransitionFavorite,
}) => {
  const [showChordsInGrid, setShowChordsInGrid] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const [transitionOpen, setTransitionOpen] = useState(false);

  if (!song) {
    return (
      <main className="song-grid-pane">
        <div className="empty-state">
          <Music size={36} color="#555" />
          <h2 style={{ margin: 0, fontSize: 18 }}>Select a song to present</h2>
          <p style={{ margin: 0, maxWidth: 380, fontSize: 12.5 }}>
            Pick any song from Libraries or Playlists on the left, or create a new song / paste lyrics into Quick Import.
          </p>
          <button type="button" className="btn-accent" onClick={onNewSong}>
            Create New Song
          </button>
        </div>
      </main>
    );
  }

  const isThisSongLive = liveState.songId === song.id && !liveState.cleared;

  return (
    <main className="song-grid-pane">
      <div className="song-header">
        <div className="song-header-top">
          <div className="song-title-block">
            <h1 className="song-title-heading">{song.title}</h1>
            <div className="song-meta-row">
              {song.artist && <span>{song.artist}</span>}
              {song.key && <span>Key: <strong>{song.key}</strong></span>}
              {song.tempo && <span>Tempo: <strong>{song.tempo} BPM</strong></span>}
              {song.copyright && <span>© {song.copyright}</span>}
              <span>{song.filename}</span>
            </div>
          </div>

          <div className="song-header-actions" style={{ position: 'relative' }}>
            <div className="row-wrap" style={{ gap: 4 }} title="Optional template override for this song">
              <LayoutTemplate size={13} color="var(--text-muted)" />
              <select
                className="select"
                style={{ height: 30, fontSize: 11.5, padding: '0 8px', maxWidth: 155 }}
                value={song.templateId || ''}
                onChange={(e) =>
                  onUpdateSongOverrides(song, { templateId: e.target.value || null })
                }
                aria-label="Song template override"
              >
                <option value="">Template: Output Default</option>
                {templates.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.name}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              className={`btn-secondary ${song.transition ? 'active-override' : ''}`}
              onClick={() => setTransitionOpen((o) => !o)}
              title="Set a custom slide transition just for this song"
            >
              <Sparkles size={13} color={song.transition ? '#fcdf50' : undefined} />
              <span>
                {song.transition
                  ? formatTransitionSummary(song.transition)
                  : 'Transition'}
              </span>
            </button>

            {transitionOpen && (
              <div className="tp-popover" style={{ top: 'calc(100% + 6px)', right: 0 }}>
                <TransitionPicker
                  title={`Transition · ${song.title}`}
                  value={song.transition || globalLyricTransition}
                  favorites={transitionFavorites}
                  isOverride={Boolean(song.transition)}
                  onChange={(next) => onUpdateSongOverrides(song, { transition: next })}
                  onClearOverride={() => onUpdateSongOverrides(song, { transition: null })}
                  onSaveFavorite={onSaveTransitionFavorite}
                  onDeleteFavorite={onDeleteTransitionFavorite}
                  onClose={() => setTransitionOpen(false)}
                />
              </div>
            )}

            <button
              type="button"
              className="btn-secondary"
              onClick={() => setShowChordsInGrid((prev) => !prev)}
              title="Show or hide ChordPro inline chords on these cards"
            >
              {showChordsInGrid ? <EyeOff size={13} /> : <Eye size={13} />}
              <span>{showChordsInGrid ? 'Hide Chords' : 'Show Chords'}</span>
            </button>

            {song.notes.trim() && (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setShowNotes((prev) => !prev)}
                title="Toggle private operator notes"
              >
                <StickyNote size={13} />
                <span>Notes</span>
              </button>
            )}

            <button
              type="button"
              className="btn-accent"
              onClick={() => onEditSong(song)}
              title="Edit lyrics, chords, arrangement, and translations"
            >
              <Pencil size={13} />
              <span>Edit</span>
            </button>

            <button
              type="button"
              className="btn-danger"
              onClick={() => onDeleteSong(song)}
              title="Delete this song file from disk"
            >
              <Trash2 size={13} />
            </button>
          </div>
        </div>

        {/* Song arrangement strip */}
        <div className="song-arrangement-bar">
          <span style={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
            Order:
          </span>
          {slides.map((slide) => {
            const isSlideLive = isThisSongLive && liveState.activeSlideIndex === slide.index;
            return (
              <button
                key={slide.slideKey}
                type="button"
                className={`order-chip ${isSlideLive ? 'live' : ''}`}
                onClick={() => onSlideClick(slide)}
                title={`Jump to slide ${slide.index + 1} (${slide.label})`}
              >
                {slide.label}
              </button>
            );
          })}
        </div>

        {showNotes && song.notes.trim() && (
          <div className="song-notes-banner">
            <strong>Operator notes (private — never shown on projector):</strong> {song.notes}
          </div>
        )}
      </div>

      <div className="slides-scroll">
        <div className="slides-grid">
          {slides.map((slide) => {
            const isLive = isThisSongLive && liveState.activeSlideIndex === slide.index;
            const dotColor = getGroupColor(groups, slide.label, slide.type);

            return (
              <button
                key={slide.slideKey}
                type="button"
                className={`slide-card ${isLive ? 'live' : ''}`}
                onClick={() => onSlideClick(slide)}
                title={
                  isLive
                    ? 'Click again to clear the lyric layer'
                    : `Click to send slide ${slide.index + 1} live`
                }
              >
                <div className="slide-card-body">
                  {slide.type === 'blank' ? (
                    <span style={{ color: 'var(--text-muted)', textAlign: 'center', fontStyle: 'italic' }}>
                      (Blank slide)
                    </span>
                  ) : (
                    <SlideTextView
                      lyricsByLang={slide.lyricsByLang}
                      languagesToShow={previewLanguages}
                      allLanguages={languages}
                      showChords={showChordsInGrid}
                      align="center"
                      mode="card"
                    />
                  )}
                </div>

                <div className="slide-card-footer">
                  <span className="slide-card-label">
                    <span className="dot" style={{ background: dotColor }} />
                    <span>{slide.label}</span>
                  </span>
                  <div className="row-wrap" style={{ gap: 6 }}>
                    {isLive && <span className="slide-card-live-tag">LIVE</span>}
                    <span className="slide-card-num">#{slide.index + 1}</span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </main>
  );
};
