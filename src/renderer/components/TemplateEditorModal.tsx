import React, { useMemo, useState } from 'react';
import { Copy, Plus, Save, Trash2, X } from 'lucide-react';
import { BUILT_IN_GRADIENTS } from '@shared/media';
import {
  BUILT_IN_TEMPLATES,
  SAFE_FONT_FAMILIES,
  duplicateTemplate,
  slugifyTemplateId,
  type SlideTemplate,
  type TemplateBilingualLayout,
  type TemplateTarget,
  type TemplateTextCase,
  type TemplateVerticalAlign,
} from '@shared/templates';
import type { LanguagePack } from '@shared/types';
import { SlideTextView } from './SlideTextView';

interface TemplateEditorModalProps {
  templates: SlideTemplate[];
  languages: LanguagePack[];
  onClose: () => void;
  onSaveTemplate: (template: SlideTemplate) => Promise<void>;
  onDeleteTemplate: (templateId: string) => Promise<void>;
}

type PreviewSampleMode = '1lang' | '2lang' | 'scripture';

const SAMPLE_LYRICS_1 = {
  en: 'Amazing grace, how sweet the sound\nThat saved a wretch like me',
};

const SAMPLE_LYRICS_2 = {
  en: 'Amazing grace, how sweet the sound\nThat saved a wretch like me',
  ta: 'அற்புத கிருபை எவ்வளவு இனியது\nஎன்னைப் போன்ற பாவியை இரட்சித்தது',
};

const SAMPLE_SCRIPTURE = {
  en: 'For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.',
};

export const TemplateEditorModal: React.FC<TemplateEditorModalProps> = ({
  templates,
  languages,
  onClose,
  onSaveTemplate,
  onDeleteTemplate,
}) => {
  const [selectedId, setSelectedId] = useState<string>(templates[0]?.id || BUILT_IN_TEMPLATES[0].id);
  const [draft, setDraft] = useState<SlideTemplate>(() => ({
    ...(templates[0] || BUILT_IN_TEMPLATES[0]),
  }));
  const [previewMode, setPreviewMode] = useState<PreviewSampleMode>('1lang');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);

  const selectedTemplate = useMemo(
    () => templates.find((t) => t.id === selectedId) || templates[0] || BUILT_IN_TEMPLATES[0],
    [selectedId, templates],
  );

  const isBuiltIn = Boolean(draft.builtIn);

  const selectTemplate = (tpl: SlideTemplate) => {
    setSelectedId(tpl.id);
    setDraft({ ...tpl });
    setDirty(false);
    setErrorMsg(null);
  };

  const patchDraft = (patch: Partial<SlideTemplate>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
    setDirty(true);
    setErrorMsg(null);
  };

  const handleCreateCustom = () => {
    const base = duplicateTemplate(BUILT_IN_TEMPLATES[0], 'Custom Template');
    base.id = `custom-${Date.now().toString(36)}`;
    setDraft(base);
    setSelectedId(base.id);
    setDirty(true);
    setErrorMsg(null);
  };

  const handleDuplicate = () => {
    const copy = duplicateTemplate(draft, `${draft.name} Copy`);
    setDraft(copy);
    setSelectedId(copy.id);
    setDirty(true);
    setErrorMsg(null);
  };

  const handleSave = async () => {
    if (isBuiltIn) {
      handleDuplicate();
      return;
    }
    const cleanName = draft.name.trim();
    if (!cleanName) {
      setErrorMsg('Please enter a template name.');
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      const toSave: SlideTemplate = {
        ...draft,
        id: draft.id || slugifyTemplateId(cleanName),
        name: cleanName,
        builtIn: false,
      };
      await onSaveTemplate(toSave);
      setDraft(toSave);
      setSelectedId(toSave.id);
      setDirty(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save template.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (isBuiltIn) return;
    if (!window.confirm(`Delete custom template "${draft.name}"?`)) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      await onDeleteTemplate(draft.id);
      const fallback = templates.find((t) => t.id !== draft.id) || BUILT_IN_TEMPLATES[0];
      selectTemplate(fallback);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not delete template.');
    } finally {
      setSaving(false);
    }
  };

  const justifyContent =
    draft.verticalAlign === 'top'
      ? 'flex-start'
      : draft.verticalAlign === 'bottom'
        ? 'flex-end'
        : 'center';

  const previewLyrics =
    previewMode === '2lang'
      ? SAMPLE_LYRICS_2
      : previewMode === 'scripture'
        ? SAMPLE_SCRIPTURE
        : SAMPLE_LYRICS_1;
  const previewLangs = previewMode === '2lang' ? ['en', 'ta'] : ['en'];
  const previewRef = previewMode === 'scripture' ? 'John 3:16 (KJV Sample)' : undefined;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Slide Template Editor">
      <div className="modal-dialog tpl-modal">
        <div className="modal-header">
          <div>
            <h2 className="modal-title">Slide Templates</h2>
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              Style how lyrics and Scripture look on your projector. Duplicate any built-in look to customize it.
            </span>
          </div>
          <div className="row-wrap">
            <button type="button" className="btn-secondary" onClick={handleCreateCustom}>
              <Plus size={13} />
              <span>New Custom</span>
            </button>
            <button type="button" className="btn-secondary" onClick={handleDuplicate}>
              <Copy size={13} />
              <span>Duplicate</span>
            </button>
            <button type="button" className="btn-icon" onClick={onClose} aria-label="Close">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="tpl-modal-body">
          {/* Left: Template List */}
          <div className="tpl-list-pane">
            <span className="rail-section-label">Built-In Looks</span>
            {templates
              .filter((t) => t.builtIn)
              .map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  className={`list-item ${selectedId === tpl.id && !dirty ? 'active' : selectedTemplate.id === tpl.id && isBuiltIn ? 'active' : ''}`}
                  onClick={() => selectTemplate(tpl)}
                >
                  <div className="list-item-main">
                    <span className="list-item-title">{tpl.name}</span>
                    <span className="list-item-sub">
                      Built-in · {tpl.target === 'both' ? 'Lyrics & Scripture' : tpl.target === 'lyrics' ? 'Lyrics' : 'Scripture'}
                    </span>
                  </div>
                </button>
              ))}

            <div className="rail-divider" style={{ margin: '8px 0' }} />
            <span className="rail-section-label">Custom Templates</span>
            {templates.filter((t) => !t.builtIn).length === 0 && !(!isBuiltIn && dirty) && (
              <span style={{ fontSize: 11, color: 'var(--text-muted)', padding: '4px 6px' }}>
                None yet. Click Duplicate or New Custom to make one.
              </span>
            )}
            {templates
              .filter((t) => !t.builtIn)
              .map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  className={`list-item ${selectedId === tpl.id ? 'active' : ''}`}
                  onClick={() => selectTemplate(tpl)}
                >
                  <div className="list-item-main">
                    <span className="list-item-title">{tpl.name}</span>
                    <span className="list-item-sub">
                      Custom · {tpl.target === 'both' ? 'Lyrics & Scripture' : tpl.target === 'lyrics' ? 'Lyrics' : 'Scripture'}
                    </span>
                  </div>
                </button>
              ))}
          </div>

          {/* Center + Right: Live 16:9 Preview & Controls */}
          <div className="tpl-editor-pane">
            {/* Live 16:9 preview */}
            <div className="tpl-preview-section">
              <div className="row-between" style={{ marginBottom: 6 }}>
                <span className="rail-section-label">Live 16:9 Preview</span>
                <div className="row-wrap" style={{ gap: 4 }}>
                  <button
                    type="button"
                    className={`playlist-tab ${previewMode === '1lang' ? 'active' : ''}`}
                    onClick={() => setPreviewMode('1lang')}
                  >
                    1 Language
                  </button>
                  <button
                    type="button"
                    className={`playlist-tab ${previewMode === '2lang' ? 'active' : ''}`}
                    onClick={() => setPreviewMode('2lang')}
                  >
                    2 Languages
                  </button>
                  <button
                    type="button"
                    className={`playlist-tab ${previewMode === 'scripture' ? 'active' : ''}`}
                    onClick={() => setPreviewMode('scripture')}
                  >
                    Scripture
                  </button>
                </div>
              </div>

              <div
                className="tpl-preview-stage"
                style={{
                  backgroundImage: BUILT_IN_GRADIENTS[0].gradientCss,
                  justifyContent,
                  padding: `${(draft.paddingY * 9) / 16}% ${draft.paddingX}%`,
                }}
              >
                <SlideTextView
                  lyricsByLang={previewLyrics}
                  languagesToShow={previewLangs}
                  allLanguages={languages}
                  showChords={false}
                  align={draft.textAlign}
                  mode="preview"
                  baseFontSizePx={previewMode === 'scripture' ? 20 : 24}
                  reference={previewRef}
                  template={draft}
                />
              </div>
            </div>

            {isBuiltIn && (
              <div className="tpl-readonly-note">
                This is a built-in starter template. Click <strong>Duplicate</strong> to save your own editable copy.
              </div>
            )}

            {errorMsg && <div className="error-banner">{errorMsg}</div>}

            {/* Editor Controls */}
            <div className="tpl-controls-scroll">
              <div className="form-grid">
                <label className="field">
                  <span>Template Name</span>
                  <input
                    className="input"
                    value={draft.name}
                    disabled={isBuiltIn}
                    maxLength={64}
                    onChange={(e) => patchDraft({ name: e.target.value })}
                  />
                </label>

                <label className="field">
                  <span>Best Used For</span>
                  <select
                    className="select"
                    value={draft.target}
                    disabled={isBuiltIn}
                    onChange={(e) => patchDraft({ target: e.target.value as TemplateTarget })}
                  >
                    <option value="both">Lyrics & Scripture</option>
                    <option value="lyrics">Songs / Lyrics</option>
                    <option value="scripture">Scripture</option>
                  </select>
                </label>

                <label className="field">
                  <span>Font Family</span>
                  <select
                    className="select"
                    value={draft.fontFamily}
                    disabled={isBuiltIn}
                    onChange={(e) => patchDraft({ fontFamily: e.target.value })}
                  >
                    {SAFE_FONT_FAMILIES.map((f) => (
                      <option key={f.label} value={f.value}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="form-grid">
                <label className="field">
                  <span>
                    Text Size: <strong>{Math.round(draft.fontSizeScale * 100)}%</strong>
                  </span>
                  <input
                    type="range"
                    min={0.5}
                    max={1.8}
                    step={0.02}
                    disabled={isBuiltIn}
                    value={draft.fontSizeScale}
                    onChange={(e) => patchDraft({ fontSizeScale: Number(e.target.value) })}
                  />
                </label>

                <label className="field">
                  <span>Font Weight</span>
                  <select
                    className="select"
                    disabled={isBuiltIn}
                    value={draft.fontWeight}
                    onChange={(e) => patchDraft({ fontWeight: Number(e.target.value) })}
                  >
                    <option value={400}>Regular (400)</option>
                    <option value={500}>Medium (500)</option>
                    <option value={600}>SemiBold (600)</option>
                    <option value={700}>Bold (700)</option>
                    <option value={800}>ExtraBold (800)</option>
                    <option value={900}>Black (900)</option>
                  </select>
                </label>

                <label className="field">
                  <span>Letter Case</span>
                  <select
                    className="select"
                    disabled={isBuiltIn}
                    value={draft.textCase}
                    onChange={(e) => patchDraft({ textCase: e.target.value as TemplateTextCase })}
                  >
                    <option value="normal">Normal</option>
                    <option value="uppercase">UPPERCASE</option>
                    <option value="capitalize">Title Case</option>
                  </select>
                </label>
              </div>

              <div className="form-grid">
                <label className="field">
                  <span>
                    Line Height: <strong>{draft.lineHeight.toFixed(2)}</strong>
                  </span>
                  <input
                    type="range"
                    min={0.95}
                    max={2.0}
                    step={0.02}
                    disabled={isBuiltIn}
                    value={draft.lineHeight}
                    onChange={(e) => patchDraft({ lineHeight: Number(e.target.value) })}
                  />
                </label>

                <label className="field">
                  <span>
                    Letter Spacing: <strong>{draft.letterSpacing.toFixed(3)}em</strong>
                  </span>
                  <input
                    type="range"
                    min={-0.05}
                    max={0.2}
                    step={0.005}
                    disabled={isBuiltIn}
                    value={draft.letterSpacing}
                    onChange={(e) => patchDraft({ letterSpacing: Number(e.target.value) })}
                  />
                </label>

                <label className="field">
                  <span>
                    2nd Language Scale: <strong>{Math.round(draft.secondaryScale * 100)}%</strong>
                  </span>
                  <input
                    type="range"
                    min={0.55}
                    max={1.15}
                    step={0.02}
                    disabled={isBuiltIn}
                    value={draft.secondaryScale}
                    onChange={(e) => patchDraft({ secondaryScale: Number(e.target.value) })}
                  />
                </label>
              </div>

              <div className="form-grid">
                <label className="field">
                  <span>Text Color</span>
                  <div className="row-wrap" style={{ gap: 6 }}>
                    <input
                      type="color"
                      disabled={isBuiltIn}
                      value={draft.textColor}
                      onChange={(e) => patchDraft({ textColor: e.target.value })}
                      className="color-swatch-input"
                    />
                    <span className="mono-small">{draft.textColor}</span>
                  </div>
                </label>

                <label className="field">
                  <span>2nd Language Color</span>
                  <div className="row-wrap" style={{ gap: 6 }}>
                    <input
                      type="color"
                      disabled={isBuiltIn}
                      value={draft.secondaryColor}
                      onChange={(e) => patchDraft({ secondaryColor: e.target.value })}
                      className="color-swatch-input"
                    />
                    <span className="mono-small">{draft.secondaryColor}</span>
                  </div>
                </label>

                <label className="field">
                  <span>Reference Color</span>
                  <div className="row-wrap" style={{ gap: 6 }}>
                    <input
                      type="color"
                      disabled={isBuiltIn}
                      value={draft.referenceColor}
                      onChange={(e) => patchDraft({ referenceColor: e.target.value })}
                      className="color-swatch-input"
                    />
                    <span className="mono-small">{draft.referenceColor}</span>
                  </div>
                </label>
              </div>

              <div className="form-grid">
                <label className="field">
                  <span>Text Align</span>
                  <select
                    className="select"
                    disabled={isBuiltIn}
                    value={draft.textAlign}
                    onChange={(e) =>
                      patchDraft({ textAlign: e.target.value as SlideTemplate['textAlign'] })
                    }
                  >
                    <option value="center">Center</option>
                    <option value="left">Left</option>
                    <option value="right">Right</option>
                  </select>
                </label>

                <label className="field">
                  <span>Vertical Position</span>
                  <select
                    className="select"
                    disabled={isBuiltIn}
                    value={draft.verticalAlign}
                    onChange={(e) =>
                      patchDraft({ verticalAlign: e.target.value as TemplateVerticalAlign })
                    }
                  >
                    <option value="top">Top</option>
                    <option value="center">Center</option>
                    <option value="bottom">Lower Band (Bottom)</option>
                  </select>
                </label>

                <label className="field">
                  <span>Bilingual Layout</span>
                  <select
                    className="select"
                    disabled={isBuiltIn}
                    value={draft.bilingualLayout}
                    onChange={(e) =>
                      patchDraft({ bilingualLayout: e.target.value as TemplateBilingualLayout })
                    }
                  >
                    <option value="stacked">Stacked Close</option>
                    <option value="separate">Separated with Divider</option>
                  </select>
                </label>
              </div>

              <div className="form-grid">
                <label className="field">
                  <span>
                    Side Safe Margin: <strong>{draft.paddingX}%</strong>
                  </span>
                  <input
                    type="range"
                    min={2}
                    max={25}
                    step={1}
                    disabled={isBuiltIn}
                    value={draft.paddingX}
                    onChange={(e) => patchDraft({ paddingX: Number(e.target.value) })}
                  />
                </label>

                <label className="field">
                  <span>
                    Top/Bottom Margin: <strong>{draft.paddingY}%</strong>
                  </span>
                  <input
                    type="range"
                    min={2}
                    max={25}
                    step={1}
                    disabled={isBuiltIn}
                    value={draft.paddingY}
                    onChange={(e) => patchDraft({ paddingY: Number(e.target.value) })}
                  />
                </label>

                <label className="field">
                  <span>
                    Outline Width: <strong>{draft.outlineWidth}px</strong>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={5}
                    step={0.5}
                    disabled={isBuiltIn}
                    value={draft.outlineWidth}
                    onChange={(e) => patchDraft({ outlineWidth: Number(e.target.value) })}
                  />
                </label>
              </div>

              <div className="form-grid">
                <label className="field">
                  <span>Outline Color</span>
                  <div className="row-wrap" style={{ gap: 6 }}>
                    <input
                      type="color"
                      disabled={isBuiltIn}
                      value={draft.outlineColor}
                      onChange={(e) => patchDraft({ outlineColor: e.target.value })}
                      className="color-swatch-input"
                    />
                    <span className="mono-small">{draft.outlineColor}</span>
                  </div>
                </label>

                <label className="field">
                  <span>
                    Shadow Strength: <strong>{Math.round(draft.shadowOpacity * 100)}%</strong>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    disabled={isBuiltIn}
                    value={draft.shadowOpacity}
                    onChange={(e) => patchDraft({ shadowOpacity: Number(e.target.value) })}
                  />
                </label>

                <label className="field">
                  <span>
                    Shadow Blur: <strong>{draft.shadowBlur}px</strong>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={40}
                    step={1}
                    disabled={isBuiltIn}
                    value={draft.shadowBlur}
                    onChange={(e) => patchDraft({ shadowBlur: Number(e.target.value) })}
                  />
                </label>
              </div>

              {/* Background Plate/Box Controls */}
              <div className="card-box" style={{ marginTop: 4 }}>
                <label className="row-wrap" style={{ cursor: isBuiltIn ? 'default' : 'pointer', fontSize: 12.5 }}>
                  <input
                    type="checkbox"
                    disabled={isBuiltIn}
                    checked={draft.plateEnabled}
                    onChange={(e) => patchDraft({ plateEnabled: e.target.checked })}
                  />
                  <strong>Show translucent box behind text (Plate)</strong>
                </label>

                {draft.plateEnabled && (
                  <div className="form-grid" style={{ marginTop: 8 }}>
                    <label className="field">
                      <span>Box Color</span>
                      <div className="row-wrap" style={{ gap: 6 }}>
                        <input
                          type="color"
                          disabled={isBuiltIn}
                          value={draft.plateColor}
                          onChange={(e) => patchDraft({ plateColor: e.target.value })}
                          className="color-swatch-input"
                        />
                        <span className="mono-small">{draft.plateColor}</span>
                      </div>
                    </label>

                    <label className="field">
                      <span>
                        Opacity: <strong>{Math.round(draft.plateOpacity * 100)}%</strong>
                      </span>
                      <input
                        type="range"
                        min={0.1}
                        max={1}
                        step={0.02}
                        disabled={isBuiltIn}
                        value={draft.plateOpacity}
                        onChange={(e) => patchDraft({ plateOpacity: Number(e.target.value) })}
                      />
                    </label>

                    <label className="field">
                      <span>
                        Corner Radius: <strong>{draft.plateRadius}px</strong>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={48}
                        step={2}
                        disabled={isBuiltIn}
                        value={draft.plateRadius}
                        onChange={(e) => patchDraft({ plateRadius: Number(e.target.value) })}
                      />
                    </label>

                    <label className="field">
                      <span>
                        Inner Padding: <strong>{draft.platePadding}px</strong>
                      </span>
                      <input
                        type="range"
                        min={6}
                        max={64}
                        step={2}
                        disabled={isBuiltIn}
                        value={draft.platePadding}
                        onChange={(e) => patchDraft({ platePadding: Number(e.target.value) })}
                      />
                    </label>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <div className="row-wrap">
            {!isBuiltIn && templates.some((t) => t.id === draft.id) && (
              <button
                type="button"
                className="btn-danger"
                disabled={saving}
                onClick={() => void handleDelete()}
              >
                <Trash2 size={13} />
                <span>Delete Custom</span>
              </button>
            )}
          </div>
          <div className="row-wrap">
            <button type="button" className="btn-secondary" onClick={onClose}>
              Close
            </button>
            {isBuiltIn ? (
              <button type="button" className="btn-accent" onClick={handleDuplicate}>
                <Copy size={13} />
                <span>Duplicate to Customize</span>
              </button>
            ) : (
              <button
                type="button"
                className="btn-accent"
                disabled={saving}
                onClick={() => void handleSave()}
              >
                <Save size={13} />
                <span>{saving ? 'Saving…' : 'Save Template'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
