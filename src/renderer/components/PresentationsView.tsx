import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Copy,
  FilePlus2,
  Play,
  Radio,
  Repeat,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  BUILT_IN_PRESENTATION_TEMPLATES,
  createPresentationFromTemplate,
  shouldShowPresentationSlideOnStream,
  type ExternalToolsStatus,
  type PresentationDeck,
  type PresentationSlide,
} from '@shared/presentations';

interface PresentationsViewProps {
  decks: PresentationDeck[];
  activeDeckId: string | null;
  liveDeckId: string | null;
  liveSlideIndex: number | null;
  externalTools: ExternalToolsStatus | null;
  onSelectDeck: (deckId: string) => void;
  onSaveDeck: (deck: PresentationDeck) => Promise<void>;
  onDeleteDeck: (deckId: string) => Promise<void>;
  onImportPresentation: () => Promise<void>;
  onPresentSlide: (deck: PresentationDeck, slideIndex: number) => void;
  onClearPresentation: () => void;
}

export const PresentationsView: React.FC<PresentationsViewProps> = ({
  decks,
  activeDeckId,
  liveDeckId,
  liveSlideIndex,
  externalTools,
  onSelectDeck,
  onSaveDeck,
  onDeleteDeck,
  onImportPresentation,
  onPresentSlide,
  onClearPresentation,
}) => {
  const activeDeck = decks.find((d) => d.id === activeDeckId) || decks[0] || null;
  const [selectedSlideIdx, setSelectedSlideIdx] = useState(0);
  const [templateMenuOpen, setTemplateMenuOpen] = useState(false);

  useEffect(() => {
    setSelectedSlideIdx(0);
  }, [activeDeck?.id]);

  const activeSlide = activeDeck?.slides[selectedSlideIdx] || activeDeck?.slides[0] || null;

  const updateDeck = (patch: Partial<PresentationDeck>) => {
    if (!activeDeck) return;
    void onSaveDeck({ ...activeDeck, ...patch, updatedAt: new Date().toISOString() });
  };

  const updateSlide = (index: number, patch: Partial<PresentationSlide>) => {
    if (!activeDeck) return;
    const slides = activeDeck.slides.map((s, idx) => (idx === index ? { ...s, ...patch } : s));
    updateDeck({ slides });
  };

  const addSlide = () => {
    if (!activeDeck) return;
    const next: PresentationSlide = {
      id: `s-${Date.now().toString(36)}`,
      title: `Slide ${activeDeck.slides.length + 1}`,
      body: '',
      notes: '',
      backgroundColor: '#14171F',
      textColor: '#FDF7E8',
    };
    updateDeck({ slides: [...activeDeck.slides, next] });
    setSelectedSlideIdx(activeDeck.slides.length);
  };

  const duplicateSlide = (idx: number) => {
    if (!activeDeck) return;
    const orig = activeDeck.slides[idx];
    if (!orig) return;
    const copy: PresentationSlide = { ...orig, id: `s-${Date.now().toString(36)}` };
    const slides = [...activeDeck.slides];
    slides.splice(idx + 1, 0, copy);
    updateDeck({ slides });
    setSelectedSlideIdx(idx + 1);
  };

  const deleteSlide = (idx: number) => {
    if (!activeDeck || activeDeck.slides.length <= 1) return;
    const slides = activeDeck.slides.filter((_, i) => i !== idx);
    updateDeck({ slides });
    setSelectedSlideIdx(Math.max(0, idx - 1));
  };

  const moveSlide = (idx: number, dir: -1 | 1) => {
    if (!activeDeck) return;
    const target = idx + dir;
    if (target < 0 || target >= activeDeck.slides.length) return;
    const slides = [...activeDeck.slides];
    const [item] = slides.splice(idx, 1);
    slides.splice(target, 0, item);
    updateDeck({ slides });
    setSelectedSlideIdx(target);
  };

  const createFromTemplate = async (tplId: string) => {
    const tpl = BUILT_IN_PRESENTATION_TEMPLATES.find((t) => t.id === tplId) || BUILT_IN_PRESENTATION_TEMPLATES[0];
    const deck = createPresentationFromTemplate(tpl);
    await onSaveDeck(deck);
    onSelectDeck(deck.id);
    setTemplateMenuOpen(false);
  };

  return (
    <div className="cd-pres-workspace">
      <aside className="cd-pres-sidebar">
        <div className="cd-pres-sidebar-head">
          <span className="rail-section-label">Presentations ({decks.length})</span>
          <div style={{ display: 'flex', gap: 4 }}>
            <button
              type="button"
              className="btn-secondary"
              style={{ height: 26, fontSize: 11, padding: '0 8px' }}
              onClick={() => setTemplateMenuOpen((v) => !v)}
              title="New presentation from template"
            >
              <FilePlus2 size={12} />
              <span>New</span>
            </button>
            <button
              type="button"
              className="btn-accent"
              style={{ height: 26, fontSize: 11, padding: '0 8px' }}
              onClick={() => void onImportPresentation()}
              title="Import .pptx, .odp, or .pdf"
            >
              <Upload size={12} />
              <span>Import</span>
            </button>
          </div>
        </div>

        {templateMenuOpen && (
          <div className="card-box" style={{ gap: 6, marginBottom: 8 }}>
            <span className="rail-section-label">Pick Template</span>
            {BUILT_IN_PRESENTATION_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                className="btn-secondary"
                style={{ justifyContent: 'flex-start', height: 'auto', padding: '6px 8px', textAlign: 'left' }}
                onClick={() => void createFromTemplate(tpl.id)}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: 12 }}>{tpl.name}</div>
                  <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>{tpl.description}</div>
                </div>
              </button>
            ))}
          </div>
        )}

        <div className="cd-pres-deck-list">
          {decks.map((deck) => (
            <button
              key={deck.id}
              type="button"
              className={`list-item ${activeDeck?.id === deck.id ? 'active' : ''}`}
              onClick={() => onSelectDeck(deck.id)}
            >
              <div className="list-item-main">
                <span className="list-item-title">{deck.title}</span>
                <span className="list-item-sub">
                  {deck.slides.length} slide{deck.slides.length === 1 ? '' : 's'} · {deck.sourceKind.toUpperCase()}
                  {deck.loopSlides ? ' · Loop' : ''}
                  {deck.showOnStream ? ' · Stream' : ''}
                </span>
              </div>
              {liveDeckId === deck.id && <span className="dot red" title="Live" />}
            </button>
          ))}
        </div>

        {externalTools && (
          <div className="cd-pres-tools-note">
            <span>LibreOffice: {externalTools.libreOfficeInstalled ? 'Detected' : 'Not installed'}</span>
            <span style={{ color: 'var(--text-muted)', fontSize: 10.5 }}>
              .pptx/.odp text &amp; notes extract locally with zero extra software.
            </span>
          </div>
        )}
      </aside>

      <div className="cd-pres-main">
        {!activeDeck ? (
          <div className="empty-state">
            <h3>No presentation selected</h3>
            <p>Create a deck from a built-in template or import a .pptx, .odp, or .pdf file.</p>
          </div>
        ) : (
          <>
            <div className="cd-pres-header">
              <input
                className="input cd-pres-title-input"
                value={activeDeck.title}
                onChange={(e) => updateDeck({ title: e.target.value })}
                aria-label="Presentation title"
              />
              <label className="cd-pres-toggle" title="Loop back to slide 1 automatically when advancing past the last slide">
                <input
                  type="checkbox"
                  checked={activeDeck.loopSlides}
                  onChange={(e) => updateDeck({ loopSlides: e.target.checked })}
                />
                <Repeat size={12} />
                <span>Loop slides</span>
              </label>
              <label className="cd-pres-toggle" title="Show this presentation deck on the Livestream / Lower-Third output when live">
                <input
                  type="checkbox"
                  checked={activeDeck.showOnStream}
                  onChange={(e) => updateDeck({ showOnStream: e.target.checked })}
                />
                <Radio size={12} />
                <span>Show on stream</span>
              </label>
              <button
                type="button"
                className="btn-secondary"
                onClick={addSlide}
                title="Add new slide"
              >
                <FilePlus2 size={13} />
                <span>Add Slide</span>
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  if (window.confirm(`Delete presentation "${activeDeck.title}"?`)) {
                    void onDeleteDeck(activeDeck.id);
                  }
                }}
                title="Delete deck"
              >
                <Trash2 size={13} />
              </button>
            </div>

            <div className="cd-pres-grid">
              {activeDeck.slides.map((slide, idx) => {
                const isLive = liveDeckId === activeDeck.id && liveSlideIndex === idx;
                const isSelected = idx === selectedSlideIdx;
                const onStream = shouldShowPresentationSlideOnStream(activeDeck, slide);
                return (
                  <div
                    key={slide.id}
                    className={`cd-pres-card ${isSelected ? 'selected' : ''} ${isLive ? 'live' : ''}`}
                    style={{ background: slide.backgroundColor || '#14171F', color: slide.textColor || '#FDF7E8' }}
                    onClick={() => {
                      setSelectedSlideIdx(idx);
                      onPresentSlide(activeDeck, idx);
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedSlideIdx(idx);
                        onPresentSlide(activeDeck, idx);
                      }
                    }}
                  >
                    <div className="cd-pres-card-top">
                      <span>#{idx + 1}</span>
                      <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                        {onStream && (
                          <span title="Shown on stream" style={{ display: 'inline-flex' }}>
                            <Radio size={10} />
                          </span>
                        )}
                        {isLive && <span className="cd-pres-live-badge">LIVE</span>}
                      </div>
                    </div>
                    <div className="cd-pres-card-title">{slide.title || 'Untitled slide'}</div>
                    <div className="cd-pres-card-body">{slide.body}</div>
                  </div>
                );
              })}
            </div>

            {activeSlide && (
              <div className="cd-pres-editor">
                <div className="cd-pres-editor-bar">
                  <span className="rail-section-label">
                    Edit Slide #{selectedSlideIdx + 1}
                  </span>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button type="button" className="btn-accent" style={{ height: 28, fontSize: 12 }} onClick={() => onPresentSlide(activeDeck, selectedSlideIdx)}>
                      <Play size={12} />
                      <span>Present</span>
                    </button>
                    {liveDeckId === activeDeck.id && (
                      <button type="button" className="btn-secondary" style={{ height: 28, fontSize: 12 }} onClick={onClearPresentation}>
                        Clear
                      </button>
                    )}
                    <button type="button" className="btn-secondary" style={{ height: 28, fontSize: 12 }} onClick={() => moveSlide(selectedSlideIdx, -1)} disabled={selectedSlideIdx === 0} title="Move earlier">
                      <ChevronUp size={13} />
                    </button>
                    <button type="button" className="btn-secondary" style={{ height: 28, fontSize: 12 }} onClick={() => moveSlide(selectedSlideIdx, 1)} disabled={selectedSlideIdx >= activeDeck.slides.length - 1} title="Move later">
                      <ChevronDown size={13} />
                    </button>
                    <button type="button" className="btn-secondary" style={{ height: 28, fontSize: 12 }} onClick={() => duplicateSlide(selectedSlideIdx)} title="Duplicate slide">
                      <Copy size={12} />
                    </button>
                    <button type="button" className="btn-secondary" style={{ height: 28, fontSize: 12 }} onClick={() => deleteSlide(selectedSlideIdx)} disabled={activeDeck.slides.length <= 1} title="Delete slide">
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>

                <div className="cd-pres-editor-grid">
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div className="cd-pres-field">
                      <label className="field-label" htmlFor="pres-slide-title">Slide Title</label>
                      <input
                        id="pres-slide-title"
                        className="input"
                        value={activeSlide.title}
                        onChange={(e) => updateSlide(selectedSlideIdx, { title: e.target.value })}
                      />
                    </div>
                    <div className="cd-pres-field">
                      <label className="field-label" htmlFor="pres-slide-body">Body Text</label>
                      <textarea
                        id="pres-slide-body"
                        className="textarea"
                        rows={4}
                        value={activeSlide.body}
                        onChange={(e) => updateSlide(selectedSlideIdx, { body: e.target.value })}
                      />
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div className="cd-pres-field">
                      <label className="field-label" htmlFor="pres-slide-notes">Speaker Notes (private)</label>
                      <textarea
                        id="pres-slide-notes"
                        className="textarea"
                        rows={4}
                        value={activeSlide.notes || ''}
                        onChange={(e) => updateSlide(selectedSlideIdx, { notes: e.target.value })}
                      />
                    </div>
                    <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                      <label style={{ fontSize: 11.5, display: 'flex', alignItems: 'center', gap: 6 }}>
                        BG
                        <input
                          type="color"
                          value={activeSlide.backgroundColor || '#14171F'}
                          onChange={(e) => updateSlide(selectedSlideIdx, { backgroundColor: e.target.value })}
                        />
                      </label>
                      <label style={{ fontSize: 11.5, display: 'flex', alignItems: 'center', gap: 6 }}>
                        Text
                        <input
                          type="color"
                          value={activeSlide.textColor || '#FDF7E8'}
                          onChange={(e) => updateSlide(selectedSlideIdx, { textColor: e.target.value })}
                        />
                      </label>
                      <label className="cd-pres-toggle">
                        <input
                          type="checkbox"
                          checked={shouldShowPresentationSlideOnStream(activeDeck, activeSlide)}
                          onChange={(e) => updateSlide(selectedSlideIdx, { showOnStream: e.target.checked })}
                        />
                        <span>Stream this slide</span>
                      </label>
                    </div>
                  </div>
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Save size={11} />
                  <span>Changes save automatically to <code>presentations.json</code> in your library folder.</span>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
