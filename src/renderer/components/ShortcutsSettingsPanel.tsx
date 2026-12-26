import React, { useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import {
  DEFAULT_SHORTCUTS,
  createDefaultShortcutMap,
  eventToAccelerator,
  findShortcutConflicts,
  type KeyboardShortcutMap,
  type ShortcutActionId,
} from '@shared/shortcuts';

interface ShortcutsSettingsPanelProps {
  shortcuts: KeyboardShortcutMap;
  onSaveShortcuts: (next: KeyboardShortcutMap) => void;
}

export const ShortcutsSettingsPanel: React.FC<ShortcutsSettingsPanelProps> = ({
  shortcuts,
  onSaveShortcuts,
}) => {
  const [capturingId, setCapturingId] = useState<ShortcutActionId | null>(null);

  const conflicts = useMemo(() => findShortcutConflicts(shortcuts), [shortcuts]);
  const conflictSet = useMemo(() => {
    const s = new Set<ShortcutActionId>();
    conflicts.forEach((c) => c.actionIds.forEach((id) => s.add(id)));
    return s;
  }, [conflicts]);

  const handleKeyCapture = (id: ShortcutActionId, e: React.KeyboardEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Backspace' || e.key === 'Delete') {
      onSaveShortcuts({ ...shortcuts, [id]: '' });
      setCapturingId(null);
      return;
    }
    const accel = eventToAccelerator(e.nativeEvent);
    if (!accel) return;
    onSaveShortcuts({ ...shortcuts, [id]: accel });
    setCapturingId(null);
  };

  return (
    <div className="card-box" style={{ gap: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span className="rail-section-label">Custom Keyboard Shortcuts</span>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => onSaveShortcuts(createDefaultShortcutMap())}
        >
          <RotateCcw size={12} />
          <span>Reset Defaults</span>
        </button>
      </div>

      {conflicts.length > 0 && (
        <div className="inline-error">
          Conflict detected: {conflicts.map((c) => `${c.accelerator.toUpperCase()} (${c.actionIds.join(', ')})`).join(' · ')}
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 400, overflowY: 'auto' }}>
        {DEFAULT_SHORTCUTS.map((def) => {
          const isCapturing = capturingId === def.id;
          const isConflicting = conflictSet.has(def.id);
          return (
            <div
              key={def.id}
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 120px 160px',
                gap: 8,
                alignItems: 'center',
                padding: '6px 10px',
                borderRadius: 6,
                background: '#191919',
                border: isConflicting ? '1px solid #e05a47' : '1px solid transparent',
              }}
            >
              <div>
                <div style={{ fontSize: 12.5, fontWeight: 600 }}>{def.label}</div>
                <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>{def.category}</div>
              </div>
              <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                Default: {def.accelerator}
              </span>
              <button
                type="button"
                className={isCapturing ? 'btn-accent' : 'btn-secondary'}
                style={{ fontFamily: 'ui-monospace, monospace', fontSize: 11.5 }}
                onClick={() => setCapturingId(isCapturing ? null : def.id)}
                onKeyDown={isCapturing ? (e) => handleKeyCapture(def.id, e) : undefined}
              >
                {isCapturing ? 'Press keys…' : shortcuts[def.id] || 'Unassigned'}
              </button>
            </div>
          );
        })}
      </div>
      <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
        Click any binding and press a key combination. Press Backspace while capturing to clear.
      </span>
    </div>
  );
};
