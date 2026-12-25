import React, { useState } from 'react';
import {
  Eye,
  Grid3X3,
  Monitor,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import type { SlideTemplate } from '@shared/templates';
import type {
  DisplayInfo,
  LanguagePack,
  OutputCategory,
  OutputConfig,
} from '@shared/types';

interface DisplayModalProps {
  displays: DisplayInfo[];
  outputs: OutputConfig[];
  openOutputIds: string[];
  languages: LanguagePack[];
  templates: SlideTemplate[];
  initialCategory?: OutputCategory;
  onClose: () => void;
  onRefreshDisplays: () => void;
  onIdentifyScreens: () => void;
  onOpenTestPatterns: () => void;
  onUpdateOutputs: (outputs: OutputConfig[]) => void;
  onOpenOutputWindow: (outputId: string, forcePreview: boolean) => void;
  onCloseOutputWindow: (outputId: string) => void;
}

const CATEGORIES: OutputCategory[] = ['AUDIENCE', 'STREAM', 'STAGE'];

export const DisplayModal: React.FC<DisplayModalProps> = ({
  displays,
  outputs,
  openOutputIds,
  languages,
  templates,
  initialCategory,
  onClose,
  onRefreshDisplays,
  onIdentifyScreens,
  onOpenTestPatterns,
  onUpdateOutputs,
  onOpenOutputWindow,
  onCloseOutputWindow,
}) => {
  const defaultSelected =
    outputs.find((o) => initialCategory && o.category === initialCategory)?.id ||
    outputs[0]?.id ||
    '';
  const [selectedId, setSelectedId] = useState<string>(defaultSelected);

  const selected = outputs.find((o) => o.id === selectedId) || outputs[0] || null;

  const updateOne = (id: string, patch: Partial<OutputConfig>) => {
    const next = outputs.map((o) => (o.id === id ? { ...o, ...patch } : o));
    onUpdateOutputs(next);
  };

  const toggleLanguage = (output: OutputConfig, code: string) => {
    const has = output.languages.includes(code);
    const nextLangs = has
      ? output.languages.filter((c) => c !== code)
      : [...output.languages, code];
    updateOne(output.id, { languages: nextLangs });
  };

  const handleAddOutput = () => {
    const audienceCount = outputs.filter((o) => o.category === 'AUDIENCE').length;
    const newOut: OutputConfig = {
      id: `output-${Date.now().toString(36)}`,
      name: `Audience ${audienceCount + 1}`,
      category: 'AUDIENCE',
      enabled: true,
      blanked: false,
      displayId: null,
      languages: ['en'],
      showChords: false,
      fontScale: 1.0,
      backgroundColor: '#0D0D10',
      textAlign: 'center',
    };
    onUpdateOutputs([...outputs, newOut]);
    setSelectedId(newOut.id);
  };

  const handleDeleteOutput = (output: OutputConfig) => {
    if (outputs.length <= 1) return;
    if (!window.confirm(`Remove output "${output.name}"?`)) return;
    onCloseOutputWindow(output.id);
    const next = outputs.filter((o) => o.id !== output.id);
    onUpdateOutputs(next);
    setSelectedId(next[0]?.id || '');
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Display Output Manager">
      <div className="modal-dialog wide">
        <div className="modal-header">
          <div>
            <h2 className="modal-title">Display Output Manager (4+ Screens Ready)</h2>
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              Assign each output to a physical screen or open a resizable Preview Window to test on one laptop.
            </span>
          </div>
          <div className="row-wrap">
            <button type="button" className="btn-secondary" onClick={onOpenTestPatterns}>
              <Grid3X3 size={13} />
              <span>Test Patterns…</span>
            </button>
            <button type="button" className="btn-secondary" onClick={onRefreshDisplays}>
              <RefreshCw size={13} />
              <span>Refresh Displays</span>
            </button>
            <button type="button" className="btn-accent" onClick={onIdentifyScreens}>
              <Monitor size={13} />
              <span>Identify Screens</span>
            </button>
            <button type="button" className="btn-icon" onClick={onClose} aria-label="Close">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="modal-body">
          {/* Detected physical displays bar */}
          <div className="card-box">
            <span className="rail-section-label">Connected Displays ({displays.length})</span>
            <div className="row-wrap">
              {displays.map((d) => (
                <div
                  key={d.id}
                  style={{
                    padding: '6px 10px',
                    borderRadius: 6,
                    border: '1px solid var(--border-subtle)',
                    background: '#191919',
                    fontSize: 11.5,
                  }}
                >
                  <strong style={{ color: 'var(--accent)' }}>Screen {d.index}</strong> · {d.label}{' '}
                  <span style={{ color: 'var(--text-muted)' }}>
                    ({d.width}×{d.height}
                    {d.isPrimary ? ' · Primary' : ''})
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '280px 1fr', gap: 14 }}>
            {/* Outputs list grouped under AUDIENCE, STREAM, STAGE */}
            <div className="card-box">
              <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
                <span className="rail-section-label">Outputs ({outputs.length})</span>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ height: 24, fontSize: 11 }}
                  onClick={handleAddOutput}
                >
                  <Plus size={12} />
                  <span>Add Output</span>
                </button>
              </div>

              {CATEGORIES.map((cat) => {
                const items = outputs.filter((o) => o.category === cat);
                return (
                  <div key={cat} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                    <span style={{ fontSize: 9.5, fontWeight: 700, color: 'var(--text-muted)', marginTop: 4 }}>
                      {cat}
                    </span>
                    {items.length === 0 && (
                      <span style={{ fontSize: 11, color: '#5f5b53', paddingLeft: 4 }}>None</span>
                    )}
                    {items.map((out) => {
                      const isOpen = openOutputIds.includes(out.id);
                      return (
                        <button
                          key={out.id}
                          type="button"
                          className={`list-item ${out.id === selected?.id ? 'active' : ''}`}
                          onClick={() => setSelectedId(out.id)}
                        >
                          <div className="row-wrap" style={{ gap: 8 }}>
                            <span className={`dot ${!out.enabled ? 'off' : isOpen ? 'green' : 'amber'}`} />
                            <div className="list-item-main">
                              <span className="list-item-title">{out.name}</span>
                              <span className="list-item-sub">
                                {out.languages.map((c) => c.toUpperCase()).join(' + ') || 'Auto'}
                                {out.showChords ? ' · Chords' : ''}
                              </span>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>

            {/* Selected Output Inspector */}
            {selected && (
              <div className="card-box">
                <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
                  <div className="row-wrap">
                    <span className="rail-section-label">Output Settings</span>
                    {openOutputIds.includes(selected.id) && (
                      <span className="live-status-pill">
                        <span className="dot green" />
                        Window Open
                      </span>
                    )}
                  </div>
                  <div className="row-wrap">
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => onOpenOutputWindow(selected.id, true)}
                    >
                      <Eye size={13} />
                      <span>Open Preview Window</span>
                    </button>
                    {openOutputIds.includes(selected.id) ? (
                      <button
                        type="button"
                        className="btn-danger"
                        onClick={() => onCloseOutputWindow(selected.id)}
                      >
                        Close Window
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn-accent"
                        disabled={!selected.enabled}
                        onClick={() => onOpenOutputWindow(selected.id, !selected.displayId)}
                      >
                        <Monitor size={13} />
                        <span>Launch Output</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="form-grid">
                  <div className="field">
                    <label htmlFor="out-name">Output Name</label>
                    <input
                      id="out-name"
                      className="input"
                      value={selected.name}
                      onChange={(e) => updateOne(selected.id, { name: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="out-cat">Group</label>
                    <select
                      id="out-cat"
                      className="select"
                      value={selected.category}
                      onChange={(e) => updateOne(selected.id, { category: e.target.value as OutputCategory })}
                    >
                      {CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="out-display">Target Display</label>
                    <select
                      id="out-display"
                      className="select"
                      value={selected.displayId || 'preview'}
                      onChange={(e) =>
                        updateOne(selected.id, {
                          displayId: e.target.value === 'preview' ? null : e.target.value,
                        })
                      }
                    >
                      <option value="preview">Preview Window Only (no fullscreen lock)</option>
                      {displays.map((d) => (
                        <option key={d.id} value={d.id}>
                          Screen {d.index} — {d.label} ({d.width}×{d.height})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="row-wrap" style={{ gap: 18 }}>
                  <label className="row-wrap" style={{ cursor: 'pointer', fontSize: 12.5 }}>
                    <input
                      type="checkbox"
                      checked={selected.enabled}
                      onChange={(e) => updateOne(selected.id, { enabled: e.target.checked })}
                    />
                    <span>Output Enabled</span>
                  </label>

                  <label className="row-wrap" style={{ cursor: 'pointer', fontSize: 12.5 }}>
                    <input
                      type="checkbox"
                      checked={selected.showChords}
                      onChange={(e) => updateOne(selected.id, { showChords: e.target.checked })}
                    />
                    <span>Show Inline Chords (recommended for Stage)</span>
                  </label>
                </div>

                {/* Languages shown simultaneously */}
                <div className="field">
                  <label>Languages Shown on {selected.name} (stacked together on one slide)</label>
                  <div className="row-wrap">
                    {languages.map((lang) => {
                      const active = selected.languages.includes(lang.code);
                      return (
                        <button
                          key={lang.code}
                          type="button"
                          className={`playlist-tab ${active ? 'active' : ''}`}
                          onClick={() => toggleLanguage(selected, lang.code)}
                        >
                          {lang.label} ({lang.nativeLabel})
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="form-grid">
                  <div className="field">
                    <label htmlFor="out-scale">
                      Font Scale: <strong>{Math.round(selected.fontScale * 100)}%</strong>
                    </label>
                    <input
                      id="out-scale"
                      type="range"
                      min={0.6}
                      max={1.7}
                      step={0.05}
                      value={selected.fontScale}
                      onChange={(e) => updateOne(selected.id, { fontScale: parseFloat(e.target.value) })}
                    />
                  </div>

                  <div className="field">
                    <label htmlFor="out-bg">Background Color</label>
                    <div className="row-wrap">
                      <input
                        id="out-bg"
                        type="color"
                        value={selected.backgroundColor}
                        onChange={(e) => updateOne(selected.id, { backgroundColor: e.target.value })}
                        style={{ width: 42, height: 32, border: 'none', background: 'none', cursor: 'pointer' }}
                      />
                      <input
                        className="input"
                        style={{ width: 100, fontFamily: 'ui-monospace, monospace' }}
                        value={selected.backgroundColor}
                        onChange={(e) => updateOne(selected.id, { backgroundColor: e.target.value })}
                      />
                    </div>
                  </div>

                  <div className="field">
                    <label htmlFor="out-align">Text Alignment</label>
                    <select
                      id="out-align"
                      className="select"
                      value={selected.textAlign}
                      onChange={(e) =>
                        updateOne(selected.id, {
                          textAlign: e.target.value === 'left' ? 'left' : 'center',
                        })
                      }
                    >
                      <option value="center">Center</option>
                      <option value="left">Left</option>
                    </select>
                  </div>

                  <div className="field">
                    <label htmlFor="out-template">Slide Template</label>
                    <select
                      id="out-template"
                      className="select"
                      value={selected.templateId || 'classic-dark'}
                      onChange={(e) =>
                        updateOne(selected.id, {
                          templateId: e.target.value || null,
                        })
                      }
                    >
                      {templates.map((tpl) => (
                        <option key={tpl.id} value={tpl.id}>
                          {tpl.name}
                          {tpl.builtIn ? ' (Built-in)' : ' (Custom)'}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {outputs.length > 1 && (
                  <div style={{ marginTop: 8, paddingTop: 10, borderTop: '1px solid var(--border-subtle)' }}>
                    <button
                      type="button"
                      className="btn-danger"
                      onClick={() => handleDeleteOutput(selected)}
                    >
                      <Trash2 size={13} />
                      <span>Remove {selected.name} Output</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="modal-footer">
          <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            Tip: Changes apply instantly to every open projector and preview window.
          </span>
          <button type="button" className="btn-accent" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
