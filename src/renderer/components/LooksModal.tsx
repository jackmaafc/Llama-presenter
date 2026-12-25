import React, { useState } from 'react';
import { Copy, Plus, Trash2, X } from 'lucide-react';
import type { AudienceLook, LookSlots } from '@shared/looksActions';
import type { SlideTemplate } from '@shared/templates';

interface LooksModalProps {
  looks: AudienceLook[];
  lookSlots: LookSlots;
  activeLookId: string;
  templates: SlideTemplate[];
  onClose: () => void;
  onSaveLooks: (looks: AudienceLook[], lookSlots: LookSlots, activeLookId: string) => void;
}

const SLOT_LABELS = ['A', 'B', 'C', 'D'] as const;

export const LooksModal: React.FC<LooksModalProps> = ({
  looks,
  lookSlots,
  activeLookId,
  templates,
  onClose,
  onSaveLooks,
}) => {
  const [draftLooks, setDraftLooks] = useState<AudienceLook[]>(() =>
    looks.map((l) => ({ ...l })),
  );
  const [draftSlots, setDraftSlots] = useState<LookSlots>([...lookSlots] as LookSlots);
  const [selectedId, setSelectedId] = useState<string>(activeLookId || looks[0]?.id || '');

  const selected = draftLooks.find((l) => l.id === selectedId) || draftLooks[0] || null;

  const updateSelected = (patch: Partial<AudienceLook>) => {
    if (!selected) return;
    setDraftLooks((prev) => prev.map((l) => (l.id === selected.id ? { ...l, ...patch } : l)));
  };

  const handleAdd = () => {
    const newLook: AudienceLook = {
      id: `look-${Date.now().toString(36)}`,
      name: `Custom Look ${draftLooks.length + 1}`,
      showMedia: true,
      showLyrics: true,
      showMessages: true,
      showProps: true,
      showChords: false,
      templateId: null,
      builtIn: false,
    };
    setDraftLooks((prev) => [...prev, newLook]);
    setSelectedId(newLook.id);
  };

  const handleDuplicate = () => {
    if (!selected) return;
    const copy: AudienceLook = {
      ...selected,
      id: `look-${Date.now().toString(36)}`,
      name: `${selected.name} Copy`,
      builtIn: false,
    };
    setDraftLooks((prev) => [...prev, copy]);
    setSelectedId(copy.id);
  };

  const handleDelete = () => {
    if (!selected || selected.builtIn || draftLooks.length <= 1) return;
    if (!window.confirm(`Delete Look "${selected.name}"?`)) return;
    const nextLooks = draftLooks.filter((l) => l.id !== selected.id);
    const nextSlots = draftSlots.map((id) => (id === selected.id ? null : id)) as LookSlots;
    setDraftLooks(nextLooks);
    setDraftSlots(nextSlots);
    setSelectedId(nextLooks[0]?.id || '');
  };

  const handleSave = () => {
    const nextActive = draftLooks.some((l) => l.id === activeLookId)
      ? activeLookId
      : draftLooks[0]?.id || 'look-default';
    onSaveLooks(draftLooks, draftSlots, nextActive);
    onClose();
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Edit Audience Looks">
      <div className="modal-dialog wide">
        <div className="modal-header">
          <div>
            <h2 className="modal-title">Audience Looks &amp; A–D Quick Buttons</h2>
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              Control which layers appear live (Media, Lyrics, Messages, Props, Chords) and assign instant A–D recall buttons.
            </span>
          </div>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* A-D Quick Slot Assignment Bar */}
          <div className="card-box">
            <span className="rail-section-label">Top Bar A–D Quick Slots</span>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
              {SLOT_LABELS.map((letter, idx) => (
                <div key={letter} className="field">
                  <label htmlFor={`look-slot-${letter}`}>Slot {letter}</label>
                  <select
                    id={`look-slot-${letter}`}
                    className="select"
                    value={draftSlots[idx] || ''}
                    onChange={(e) => {
                      const val = e.target.value || null;
                      setDraftSlots((prev) => {
                        const copy = [...prev] as LookSlots;
                        copy[idx] = val;
                        return copy;
                      });
                    }}
                  >
                    <option value="">(Unassigned)</option>
                    {draftLooks.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '240px 1fr', gap: 14 }}>
            <div className="card-box">
              <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
                <span className="rail-section-label">Looks ({draftLooks.length})</span>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ height: 24, fontSize: 11 }}
                  onClick={handleAdd}
                >
                  <Plus size={12} />
                  <span>New</span>
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {draftLooks.map((look) => (
                  <button
                    key={look.id}
                    type="button"
                    className={`list-item ${selected?.id === look.id ? 'active' : ''}`}
                    onClick={() => setSelectedId(look.id)}
                  >
                    <div className="list-item-main">
                      <span className="list-item-title">{look.name}</span>
                      <span className="list-item-sub">
                        {[
                          look.showMedia && 'Media',
                          look.showLyrics && 'Lyrics',
                          look.showMessages && 'Msg',
                          look.showProps && 'Props',
                          look.showChords && 'Chords',
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'All layers hidden'}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {selected && (
              <div className="card-box">
                <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
                  <span className="rail-section-label">
                    Look Settings{selected.builtIn ? ' (Starter)' : ''}
                  </span>
                  <div className="row-wrap">
                    <button type="button" className="btn-secondary" onClick={handleDuplicate}>
                      <Copy size={12} />
                      <span>Duplicate</span>
                    </button>
                    {!selected.builtIn && draftLooks.length > 1 && (
                      <button type="button" className="btn-danger" onClick={handleDelete}>
                        <Trash2 size={12} />
                        <span>Delete</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="field">
                  <label htmlFor="look-name">Look Name</label>
                  <input
                    id="look-name"
                    className="input"
                    value={selected.name}
                    maxLength={60}
                    onChange={(e) => updateSelected({ name: e.target.value })}
                  />
                </div>

                <div className="field">
                  <label>Visible Layers</label>
                  <div className="cd-checkbox-grid">
                    {(
                      [
                        ['showMedia', 'Background Media'],
                        ['showLyrics', 'Lyrics & Scripture'],
                        ['showMessages', 'Messages'],
                        ['showProps', 'Props / Overlays'],
                        ['showChords', 'Inline Chords'],
                      ] as const
                    ).map(([key, label]) => (
                      <label key={key} className="cd-check-pill">
                        <input
                          type="checkbox"
                          checked={selected[key]}
                          onChange={(e) => updateSelected({ [key]: e.target.checked })}
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="field">
                  <label htmlFor="look-template">Optional Template Override</label>
                  <select
                    id="look-template"
                    className="select"
                    value={selected.templateId || ''}
                    onChange={(e) => updateSelected({ templateId: e.target.value || null })}
                  >
                    <option value="">Use output / song default template</option>
                    {templates.map((tpl) => (
                      <option key={tpl.id} value={tpl.id}>
                        {tpl.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn-accent" onClick={handleSave}>
            Save Looks
          </button>
        </div>
      </div>
    </div>
  );
};
