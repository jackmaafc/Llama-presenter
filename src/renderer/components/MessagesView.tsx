import React, { useRef, useState } from 'react';
import { Copy, Eye, EyeOff, Plus, Trash2, Zap } from 'lucide-react';
import {
  DISMISS_PRESET_SECONDS,
  hexToRgba,
  interpolateTokens,
  type ActiveMessageState,
  type MessagePosition,
  type StageMessageItem,
} from '@shared/messagesProps';
import type { StageTimer } from '@shared/stage';
import type { OutputCategory } from '@shared/types';

interface MessagesViewProps {
  messages: StageMessageItem[];
  activeMessages: ActiveMessageState[];
  customVariables: Record<string, string>;
  stageTimers: StageTimer[];
  generalTimers: StageTimer[];
  nowMs: number;
  onUpdateMessages: (next: StageMessageItem[]) => void;
  onUpdateVariables: (next: Record<string, string>) => void;
  onShowMessage: (msg: StageMessageItem) => void;
  onFlashMessage: (item: StageMessageItem) => void;
  onHideMessage: (msgId: string) => void;
  onClearAllMessages: () => void;
}

const CATEGORIES: OutputCategory[] = ['AUDIENCE', 'STREAM', 'STAGE'];

export const MessagesView: React.FC<MessagesViewProps> = ({
  messages,
  activeMessages,
  customVariables,
  stageTimers,
  generalTimers,
  nowMs,
  onUpdateMessages,
  onUpdateVariables,
  onShowMessage,
  onFlashMessage,
  onHideMessage,
  onClearAllMessages,
}) => {
  const [selectedId, setSelectedId] = useState<string>(messages[0]?.id || '');
  const [newVarKey, setNewVarKey] = useState('');
  const [newVarVal, setNewVarVal] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const selected = messages.find((m) => m.id === selectedId) || messages[0] || null;

  const tokenContext = {
    nowMs,
    stageTimers,
    generalTimers,
    variables: customVariables,
  };

  const updateSelected = (patch: Partial<StageMessageItem>) => {
    if (!selected) return;
    onUpdateMessages(messages.map((m) => (m.id === selected.id ? { ...m, ...patch } : m)));
  };

  const handleNew = () => {
    const created: StageMessageItem = {
      id: `msg-${Date.now().toString(36)}`,
      name: `Message ${messages.length + 1}`,
      text: 'Welcome! Service starts at {{clock12}}.',
      position: 'bottom',
      textColor: '#FDF7E8',
      bgColor: '#191818',
      bgOpacity: 0.88,
      fontScale: 1.0,
      dismissSec: 0,
      targetCategories: ['AUDIENCE', 'STREAM'],
    };
    onUpdateMessages([...messages, created]);
    setSelectedId(created.id);
  };

  const handleDuplicate = () => {
    if (!selected) return;
    const copy: StageMessageItem = {
      ...selected,
      id: `msg-${Date.now().toString(36)}`,
      name: `${selected.name} Copy`,
      targetCategories: [...selected.targetCategories],
    };
    onUpdateMessages([...messages, copy]);
    setSelectedId(copy.id);
  };

  const handleDelete = () => {
    if (!selected) return;
    onHideMessage(selected.id);
    const next = messages.filter((m) => m.id !== selected.id);
    onUpdateMessages(next);
    setSelectedId(next[0]?.id || '');
  };

  const handleInsertToken = (token: string) => {
    if (!selected) return;
    const el = textareaRef.current;
    const text = selected.text;
    if (!el) {
      updateSelected({ text: `${text}${token}` });
      return;
    }
    const start = el.selectionStart ?? text.length;
    const end = el.selectionEnd ?? text.length;
    const nextText = text.slice(0, start) + token + text.slice(end);
    updateSelected({ text: nextText.slice(0, 500) });
    window.requestAnimationFrame(() => {
      el.focus();
      const pos = start + token.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const toggleCategory = (cat: OutputCategory) => {
    if (!selected) return;
    const has = selected.targetCategories.includes(cat);
    const nextCats = has
      ? selected.targetCategories.filter((c) => c !== cat)
      : [...selected.targetCategories, cat];
    if (nextCats.length === 0) return;
    updateSelected({ targetCategories: nextCats });
  };

  const handleAddVar = (e: React.FormEvent) => {
    e.preventDefault();
    const key = newVarKey.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
    if (!key) return;
    onUpdateVariables({ ...customVariables, [key]: newVarVal.slice(0, 200) });
    setNewVarKey('');
    setNewVarVal('');
  };

  const isSelectedLive = selected ? activeMessages.some((m) => m.id === selected.id) : false;

  const insertTokens: string[] = [
    '{{clock}}',
    '{{clock24}}',
    '{{clock12}}',
    '{{agenda:any}}',
    ...generalTimers.slice(0, 4).map((t) => `{{timer:${t.name}}}`),
    ...Object.keys(customVariables).slice(0, 8).map((k) => `{{${k}}}`),
  ];

  return (
    <section className="cd-workspace-pane" aria-label="Messages">
      <div className="cd-workspace-header">
        <div className="row-wrap" style={{ gap: 10 }}>
          <h2 className="cd-workspace-title">Messages</h2>
          <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            Reusable live alerts with safe clock, timer, and custom variables.
          </span>
        </div>
        <div className="row-wrap">
          {activeMessages.length > 0 && (
            <button type="button" className="btn-danger" onClick={onClearAllMessages}>
              <EyeOff size={13} />
              <span>Clear Active ({activeMessages.length})</span>
            </button>
          )}
          <button type="button" className="btn-accent" onClick={handleNew}>
            <Plus size={13} />
            <span>New Message</span>
          </button>
        </div>
      </div>

      <div className="cd-messages-layout">
        {/* Left saved messages list */}
        <div className="cd-messages-list">
          {messages.length === 0 && (
            <div style={{ fontSize: 12, color: 'var(--text-muted)', padding: 12 }}>
              No saved messages yet. Click &ldquo;New Message&rdquo;.
            </div>
          )}
          {messages.map((msg) => {
            const isLive = activeMessages.some((m) => m.id === msg.id);
            return (
              <div
                key={msg.id}
                className={`cd-msg-list-card ${selected?.id === msg.id ? 'active' : ''} ${isLive ? 'live' : ''}`}
                onClick={() => setSelectedId(msg.id)}
                role="button"
                tabIndex={0}
              >
                <div className="list-item-main">
                  <span className="list-item-title">
                    {isLive && <span className="dot red" style={{ display: 'inline-block', marginRight: 6 }} />}
                    {msg.name}
                  </span>
                  <span className="list-item-sub" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {interpolateTokens(msg.text, tokenContext)}
                  </span>
                </div>
                <div className="row-wrap" style={{ gap: 4 }}>
                  <button
                    type="button"
                    className={isLive ? 'btn-danger' : 'btn-secondary'}
                    style={{ height: 24, fontSize: 11, padding: '0 8px' }}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (isLive) onHideMessage(msg.id);
                      else onShowMessage(msg);
                    }}
                  >
                    {isLive ? 'Hide' : 'Show'}
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ height: 24, fontSize: 11, padding: '0 7px' }}
                    title={`Flash "${msg.name}" briefly`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onFlashMessage(msg);
                    }}
                  >
                    <Zap size={11} />
                    <span>Flash</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Right editor + preview + variables */}
        <div className="cd-messages-editor">
          {selected ? (
            <>
              {/* Live preview banner */}
              <div className="card-box">
                <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
                  <span className="rail-section-label">Live Message Preview</span>
                  <div className="row-wrap">
                    <button
                      type="button"
                      className={isSelectedLive ? 'btn-danger' : 'btn-accent'}
                      onClick={() => (isSelectedLive ? onHideMessage(selected.id) : onShowMessage(selected))}
                    >
                      {isSelectedLive ? <EyeOff size={13} /> : <Eye size={13} />}
                      <span>{isSelectedLive ? 'Hide Message' : 'Show Live'}</span>
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => onFlashMessage(selected)}
                      title={`Briefly display this message (${selected.dismissSec > 0 ? selected.dismissSec : 5}s)`}
                    >
                      <Zap size={12} />
                      <span>Flash</span>
                    </button>
                    <button type="button" className="btn-secondary" onClick={handleDuplicate}>
                      <Copy size={12} />
                      <span>Duplicate</span>
                    </button>
                    <button type="button" className="btn-danger" onClick={handleDelete}>
                      <Trash2 size={12} />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>

                <div className="cd-msg-preview-stage">
                  <div
                    className="cd-message-banner"
                    style={{
                      position: 'relative',
                      transform: 'none',
                      left: 'auto',
                      top: 'auto',
                      bottom: 'auto',
                      color: selected.textColor,
                      backgroundColor: hexToRgba(selected.bgColor, selected.bgOpacity),
                      fontSize: `${Math.round(16 * selected.fontScale)}px`,
                      padding: '10px 22px',
                      maxWidth: '92%',
                    }}
                  >
                    {interpolateTokens(selected.text, tokenContext) || '(empty message)'}
                  </div>
                </div>
              </div>

              {/* Message editor */}
              <div className="card-box">
                <div className="form-grid" style={{ gridTemplateColumns: '1fr 150px 150px' }}>
                  <div className="field">
                    <label htmlFor="msg-name">Message Name</label>
                    <input
                      id="msg-name"
                      className="input"
                      value={selected.name}
                      maxLength={80}
                      onChange={(e) => updateSelected({ name: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="msg-pos">Position</label>
                    <select
                      id="msg-pos"
                      className="select"
                      value={selected.position}
                      onChange={(e) => updateSelected({ position: e.target.value as MessagePosition })}
                    >
                      <option value="top">Top</option>
                      <option value="center">Center</option>
                      <option value="bottom">Bottom</option>
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="msg-dismiss">Auto-Dismiss</label>
                    <select
                      id="msg-dismiss"
                      className="select"
                      value={selected.dismissSec}
                      onChange={(e) => updateSelected({ dismissSec: Number(e.target.value) })}
                    >
                      {DISMISS_PRESET_SECONDS.map((s) => (
                        <option key={s} value={s}>
                          {s === 0 ? 'Manual (stays on)' : `After ${s} sec`}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="field">
                  <label htmlFor="msg-text">Message Text (plain text — variables insert safely)</label>
                  <textarea
                    id="msg-text"
                    ref={textareaRef}
                    className="textarea"
                    rows={3}
                    maxLength={500}
                    value={selected.text}
                    onChange={(e) => updateSelected({ text: e.target.value })}
                  />
                </div>

                <div className="field">
                  <label>Insert Variable at Cursor</label>
                  <div className="row-wrap" style={{ gap: 5 }}>
                    {insertTokens.map((tok) => (
                      <button
                        key={tok}
                        type="button"
                        className="cd-token-chip"
                        onClick={() => handleInsertToken(tok)}
                      >
                        {tok}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="form-grid" style={{ gridTemplateColumns: 'auto 1fr 1fr 1fr' }}>
                  <div className="field">
                    <label>Show On</label>
                    <div className="row-wrap" style={{ gap: 6, height: 32 }}>
                      {CATEGORIES.map((cat) => (
                        <label key={cat} className="cd-mini-check">
                          <input
                            type="checkbox"
                            checked={selected.targetCategories.includes(cat)}
                            onChange={() => toggleCategory(cat)}
                          />
                          <span>{cat === 'AUDIENCE' ? 'Audience' : cat === 'STREAM' ? 'Stream' : 'Stage'}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                  <div className="field">
                    <label htmlFor="msg-fg">Text Color</label>
                    <div className="row-wrap">
                      <input
                        id="msg-fg"
                        type="color"
                        value={selected.textColor}
                        onChange={(e) => updateSelected({ textColor: e.target.value })}
                        style={{ width: 34, height: 28, border: 'none', background: 'none' }}
                      />
                      <input
                        className="input"
                        style={{ width: 82 }}
                        value={selected.textColor}
                        onChange={(e) => updateSelected({ textColor: e.target.value })}
                      />
                    </div>
                  </div>
                  <div className="field">
                    <label htmlFor="msg-bg">Background Color</label>
                    <div className="row-wrap">
                      <input
                        id="msg-bg"
                        type="color"
                        value={selected.bgColor}
                        onChange={(e) => updateSelected({ bgColor: e.target.value })}
                        style={{ width: 34, height: 28, border: 'none', background: 'none' }}
                      />
                      <input
                        className="input"
                        style={{ width: 82 }}
                        value={selected.bgColor}
                        onChange={(e) => updateSelected({ bgColor: e.target.value })}
                      />
                    </div>
                  </div>
                  <div className="field">
                    <label htmlFor="msg-opacity">Opacity ({Math.round(selected.bgOpacity * 100)}%)</label>
                    <input
                      id="msg-opacity"
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={selected.bgOpacity}
                      onChange={(e) => updateSelected({ bgOpacity: parseFloat(e.target.value) })}
                    />
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="card-box">Select or create a message to start editing.</div>
          )}

          {/* Custom Variables Manager */}
          <div className="card-box">
            <span className="rail-section-label">Custom Variables ({Object.keys(customVariables).length})</span>
            <div className="cd-vars-grid">
              {Object.entries(customVariables).map(([key, val]) => (
                <div key={key} className="cd-var-row">
                  <code className="cd-var-key">{`{{${key}}}`}</code>
                  <input
                    className="input"
                    style={{ flex: 1, height: 26 }}
                    value={val}
                    maxLength={200}
                    onChange={(e) => onUpdateVariables({ ...customVariables, [key]: e.target.value })}
                  />
                  <button
                    type="button"
                    className="btn-icon"
                    title={`Delete ${key}`}
                    onClick={() => {
                      const next = { ...customVariables };
                      delete next[key];
                      onUpdateVariables(next);
                    }}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>
            <form className="row-wrap" onSubmit={handleAddVar} style={{ gap: 6 }}>
              <input
                className="input"
                style={{ width: 140 }}
                placeholder="Name (e.g. Pastor)"
                value={newVarKey}
                maxLength={40}
                onChange={(e) => setNewVarKey(e.target.value)}
              />
              <input
                className="input"
                style={{ flex: 1, minWidth: 160 }}
                placeholder="Value"
                value={newVarVal}
                maxLength={200}
                onChange={(e) => setNewVarVal(e.target.value)}
              />
              <button type="submit" className="btn-secondary" disabled={!newVarKey.trim()}>
                <Plus size={13} />
                <span>Add Variable</span>
              </button>
            </form>
          </div>
        </div>
      </div>
    </section>
  );
};
