import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2, X } from 'lucide-react';
import {
  ACTION_STEP_LABELS,
  type ActionItem,
  type ActionStep,
  type ActionStepType,
  type AudienceLook,
} from '@shared/looksActions';
import type { PropItem, StageMessageItem } from '@shared/messagesProps';
import type { StageDisplayMode, StageTimer } from '@shared/stage';

interface ActionEditorModalProps {
  action: ActionItem;
  looks: AudienceLook[];
  messages: StageMessageItem[];
  propsList: PropItem[];
  stageTimers: StageTimer[];
  generalTimers: StageTimer[];
  isNew: boolean;
  onClose: () => void;
  onSave: (action: ActionItem) => void;
  onDelete?: (actionId: string) => void;
}

const ACTION_COLORS = ['#F5A524', '#FCDF50', '#34D399', '#4B89DC', '#8E6CD9', '#E05252'];
const STEP_TYPES = Object.keys(ACTION_STEP_LABELS) as ActionStepType[];

export const ActionEditorModal: React.FC<ActionEditorModalProps> = ({
  action,
  looks,
  messages,
  propsList,
  stageTimers,
  generalTimers,
  isNew,
  onClose,
  onSave,
  onDelete,
}) => {
  const [name, setName] = useState(action.name);
  const [color, setColor] = useState(action.color);
  const [steps, setSteps] = useState<ActionStep[]>(() => action.steps.map((s) => ({ ...s })));

  const updateStep = (idx: number, patch: Partial<ActionStep>) => {
    setSteps((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  const addStep = () => {
    setSteps((prev) => [
      ...prev,
      {
        id: `st-${Date.now().toString(36)}-${prev.length}`,
        type: 'apply-look',
        targetId: looks[0]?.id || null,
      },
    ]);
  };

  const removeStep = (idx: number) => {
    setSteps((prev) => prev.filter((_, i) => i !== idx));
  };

  const moveStep = (idx: number, dir: -1 | 1) => {
    setSteps((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const handleSave = () => {
    const cleanName = name.trim();
    if (!cleanName) return;
    onSave({
      id: action.id,
      name: cleanName,
      color,
      steps,
    });
    onClose();
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={isNew ? 'New Action' : 'Edit Action'}>
      <div className="modal-dialog" style={{ maxWidth: 640 }}>
        <div className="modal-header">
          <div>
            <h2 className="modal-title">{isNew ? 'Create Action Macro' : `Edit Action — ${action.name}`}</h2>
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              Run multiple live steps with a single click from the Actions dock.
            </span>
          </div>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="form-grid" style={{ gridTemplateColumns: '1fr auto' }}>
            <div className="field">
              <label htmlFor="action-name">Button Name</label>
              <input
                id="action-name"
                className="input"
                value={name}
                maxLength={60}
                placeholder="e.g. Sermon Start"
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div className="field">
              <label>Color</label>
              <div className="row-wrap" style={{ gap: 6, height: 32 }}>
                {ACTION_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Color ${hex}`}
                    onClick={() => setColor(hex)}
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: '50%',
                      border: color === hex ? '2px solid #FDF7E8' : '1px solid rgba(255,255,255,0.2)',
                      backgroundColor: hex,
                      cursor: 'pointer',
                    }}
                  />
                ))}
              </div>
            </div>
          </div>

          <div className="card-box">
            <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
              <span className="rail-section-label">Steps ({steps.length})</span>
              <button type="button" className="btn-secondary" style={{ height: 24, fontSize: 11 }} onClick={addStep}>
                <Plus size={12} />
                <span>Add Step</span>
              </button>
            </div>

            {steps.length === 0 && (
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                No steps yet. Click &ldquo;Add Step&rdquo; to build this action.
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {steps.map((step, idx) => (
                <div key={step.id} className="cd-action-step-row">
                  <span className="cd-step-num">{idx + 1}</span>

                  <select
                    className="select"
                    value={step.type}
                    onChange={(e) => {
                      const nextType = e.target.value as ActionStepType;
                      updateStep(idx, {
                        type: nextType,
                        targetId:
                          nextType === 'apply-look'
                            ? looks[0]?.id || null
                            : nextType === 'show-message'
                              ? messages[0]?.id || null
                              : nextType === 'show-prop'
                                ? propsList[0]?.id || null
                                : nextType === 'start-agenda-timer'
                                  ? stageTimers[0]?.id || null
                                  : nextType === 'start-general-timer'
                                    ? generalTimers[0]?.id || null
                                    : null,
                        stageMode: nextType === 'set-stage-mode' ? 'timer' : undefined,
                      });
                    }}
                  >
                    {STEP_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {ACTION_STEP_LABELS[t]}
                      </option>
                    ))}
                  </select>

                  {step.type === 'apply-look' && (
                    <select
                      className="select"
                      value={step.targetId || ''}
                      onChange={(e) => updateStep(idx, { targetId: e.target.value || null })}
                    >
                      {looks.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name}
                        </option>
                      ))}
                    </select>
                  )}

                  {step.type === 'show-message' && (
                    <select
                      className="select"
                      value={step.targetId || ''}
                      onChange={(e) => updateStep(idx, { targetId: e.target.value || null })}
                    >
                      {messages.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  )}

                  {step.type === 'show-prop' && (
                    <select
                      className="select"
                      value={step.targetId || ''}
                      onChange={(e) => updateStep(idx, { targetId: e.target.value || null })}
                    >
                      {propsList.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  )}

                  {step.type === 'start-agenda-timer' && (
                    <select
                      className="select"
                      value={step.targetId || ''}
                      onChange={(e) => updateStep(idx, { targetId: e.target.value || null })}
                    >
                      {stageTimers.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  )}

                  {step.type === 'start-general-timer' && (
                    <select
                      className="select"
                      value={step.targetId || ''}
                      onChange={(e) => updateStep(idx, { targetId: e.target.value || null })}
                    >
                      {generalTimers.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  )}

                  {step.type === 'set-stage-mode' && (
                    <select
                      className="select"
                      value={step.stageMode || 'normal'}
                      onChange={(e) =>
                        updateStep(idx, { stageMode: e.target.value as StageDisplayMode })
                      }
                    >
                      <option value="normal">Normal Dashboard</option>
                      <option value="timer">Timer on Stage</option>
                      <option value="mirror">Mirror Audience</option>
                    </select>
                  )}

                  <div className="row-wrap" style={{ gap: 2, marginLeft: 'auto' }}>
                    <button
                      type="button"
                      className="btn-icon"
                      disabled={idx === 0}
                      onClick={() => moveStep(idx, -1)}
                      title="Move up"
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      type="button"
                      className="btn-icon"
                      disabled={idx === steps.length - 1}
                      onClick={() => moveStep(idx, 1)}
                      title="Move down"
                    >
                      <ArrowDown size={13} />
                    </button>
                    <button
                      type="button"
                      className="btn-icon"
                      onClick={() => removeStep(idx)}
                      title="Remove step"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="modal-footer">
          {!isNew && onDelete ? (
            <button
              type="button"
              className="btn-danger"
              onClick={() => {
                if (window.confirm(`Delete action "${action.name}"?`)) {
                  onDelete(action.id);
                  onClose();
                }
              }}
            >
              <Trash2 size={13} />
              <span>Delete</span>
            </button>
          ) : (
            <span />
          )}
          <div className="row-wrap">
            <button type="button" className="btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="btn-accent" disabled={!name.trim()} onClick={handleSave}>
              Save Action
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
