import React, { useState } from 'react';
import { BookmarkPlus, RotateCcw, Sparkles, X } from 'lucide-react';
import {
  TRANSITION_EASINGS,
  TRANSITION_MAX_MS,
  TRANSITION_MIN_MS,
  TRANSITION_PRESETS,
  type TransitionEasing,
  type TransitionFavorite,
  type TransitionPreset,
  type TransitionSettings,
} from '@shared/transitions';

interface TransitionPickerProps {
  title: string;
  value: TransitionSettings;
  favorites: TransitionFavorite[];
  /** When true, indicates this is an optional per-song override */
  isOverride?: boolean;
  onChange: (next: TransitionSettings) => void;
  onClearOverride?: () => void;
  onSaveFavorite?: (name: string, settings: TransitionSettings) => void;
  onDeleteFavorite?: (favId: string) => void;
  onClose?: () => void;
}

export const TransitionPicker: React.FC<TransitionPickerProps> = ({
  title,
  value,
  favorites,
  isOverride = false,
  onChange,
  onClearOverride,
  onSaveFavorite,
  onDeleteFavorite,
  onClose,
}) => {
  const [favName, setFavName] = useState('');

  const handleSaveFav = () => {
    if (!onSaveFavorite) return;
    const presetLabel = TRANSITION_PRESETS.find((p) => p.id === value.preset)?.label || value.preset;
    const name = favName.trim() || `${presetLabel} ${value.durationMs}ms`;
    onSaveFavorite(name, value);
    setFavName('');
  };

  return (
    <div className="transition-picker" role="dialog" aria-label={title}>
      <div className="row-between" style={{ marginBottom: 8 }}>
        <div className="row-wrap" style={{ gap: 6 }}>
          <Sparkles size={13} color="#fcdf50" />
          <span style={{ fontWeight: 700, fontSize: 12.5 }}>{title}</span>
          {isOverride && (
            <span className="tp-override-chip">Song Override</span>
          )}
        </div>
        {onClose && (
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Close transition picker">
            <X size={15} />
          </button>
        )}
      </div>

      {/* Preset Grid */}
      <div className="tp-preset-grid">
        {TRANSITION_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className={`tp-preset-btn ${value.preset === preset.id ? 'active' : ''}`}
            onClick={() => onChange({ ...value, preset: preset.id as TransitionPreset })}
            title={preset.description}
          >
            {preset.label}
          </button>
        ))}
      </div>

      {/* Duration & Easing */}
      {value.preset !== 'cut' && (
        <div className="tp-controls-grid">
          <label className="field" style={{ gap: 4 }}>
            <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
              Duration: <strong>{value.durationMs} ms</strong>
            </span>
            <input
              type="range"
              min={TRANSITION_MIN_MS}
              max={TRANSITION_MAX_MS}
              step={20}
              value={value.durationMs}
              onChange={(e) =>
                onChange({ ...value, durationMs: Number(e.target.value) })
              }
            />
          </label>

          <label className="field" style={{ gap: 4 }}>
            <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>Easing</span>
            <select
              className="select"
              style={{ height: 28, fontSize: 11.5 }}
              value={value.easing}
              onChange={(e) =>
                onChange({ ...value, easing: e.target.value as TransitionEasing })
              }
            >
              {TRANSITION_EASINGS.map((ease) => (
                <option key={ease.id} value={ease.id}>
                  {ease.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      {/* Favorites */}
      {favorites.length > 0 && (
        <div className="tp-fav-section">
          <span className="rail-section-label">Favorites</span>
          <div className="tp-fav-list">
            {favorites.map((fav) => (
              <div key={fav.id} className="tp-fav-chip">
                <button
                  type="button"
                  className="tp-fav-apply"
                  onClick={() =>
                    onChange({
                      preset: fav.preset,
                      durationMs: fav.durationMs,
                      easing: fav.easing,
                    })
                  }
                  title={`${fav.name} (${fav.preset}${fav.preset === 'cut' ? '' : ` · ${fav.durationMs}ms`})`}
                >
                  {fav.name}
                </button>
                {onDeleteFavorite && (
                  <button
                    type="button"
                    className="tp-fav-remove"
                    onClick={() => onDeleteFavorite(fav.id)}
                    aria-label={`Remove favorite ${fav.name}`}
                    title="Remove favorite"
                  >
                    <X size={10} />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Save favorite */}
      {onSaveFavorite && (
        <div className="row-wrap" style={{ marginTop: 8, gap: 6 }}>
          <input
            className="input"
            style={{ flex: 1, height: 26, fontSize: 11.5 }}
            placeholder="Save as favorite…"
            value={favName}
            maxLength={50}
            onChange={(e) => setFavName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSaveFav();
            }}
          />
          <button
            type="button"
            className="btn-secondary"
            style={{ height: 26, fontSize: 11, padding: '0 8px' }}
            onClick={handleSaveFav}
          >
            <BookmarkPlus size={12} />
            <span>Save</span>
          </button>
        </div>
      )}

      {/* Reset Song Override */}
      {isOverride && onClearOverride && (
        <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--border-subtle)' }}>
          <button
            type="button"
            className="btn-secondary"
            style={{ width: '100%', justifyContent: 'center', height: 26, fontSize: 11 }}
            onClick={onClearOverride}
          >
            <RotateCcw size={12} />
            <span>Use Global Default Transition</span>
          </button>
        </div>
      )}
    </div>
  );
};
