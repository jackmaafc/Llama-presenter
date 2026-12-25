import React, { useState } from 'react';
import { EyeOff, Monitor, X } from 'lucide-react';
import { TEST_PATTERNS, type TestPatternType } from '@shared/looksActions';
import type { OutputConfig } from '@shared/types';
import { TestPatternOverlay } from './TestPatternOverlay';

interface TestPatternsModalProps {
  outputs: OutputConfig[];
  activeTestPatterns: Record<string, TestPatternType>;
  onClose: () => void;
  onSetTestPattern: (target: string | 'all', pattern: TestPatternType | null) => void;
}

export const TestPatternsModal: React.FC<TestPatternsModalProps> = ({
  outputs,
  activeTestPatterns,
  onClose,
  onSetTestPattern,
}) => {
  const [target, setTarget] = useState<string>('all');
  const [selectedPattern, setSelectedPattern] = useState<TestPatternType>('blend-grid');

  const activeCount = Object.keys(activeTestPatterns).length;
  const targetLabel =
    target === 'all'
      ? 'ALL OUTPUTS'
      : (outputs.find((o) => o.id === target)?.name || target).toUpperCase();

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Display Test Patterns">
      <div className="modal-dialog wide">
        <div className="modal-header">
          <div>
            <h2 className="modal-title">Display Test Patterns</h2>
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              Align projectors, verify colors, focus lenses, and check screen IDs with zero external media.
            </span>
          </div>
          <div className="row-wrap">
            {activeCount > 0 && (
              <button
                type="button"
                className="btn-danger"
                onClick={() => onSetTestPattern('all', null)}
              >
                <EyeOff size={13} />
                <span>Hide All ({activeCount})</span>
              </button>
            )}
            <button type="button" className="btn-icon" onClick={onClose} aria-label="Close">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
            <div className="row-wrap">
              <span className="rail-section-label">Target Output:</span>
              <button
                type="button"
                className={`playlist-tab ${target === 'all' ? 'active' : ''}`}
                onClick={() => setTarget('all')}
              >
                All Outputs
              </button>
              {outputs.map((out) => {
                const activePat = activeTestPatterns[out.id];
                return (
                  <button
                    key={out.id}
                    type="button"
                    className={`playlist-tab ${target === out.id ? 'active' : ''}`}
                    onClick={() => setTarget(out.id)}
                  >
                    {out.name}
                    {activePat ? ' ●' : ''}
                  </button>
                );
              })}
            </div>

            <div className="row-wrap">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => onSetTestPattern(target, null)}
              >
                <EyeOff size={13} />
                <span>Hide Pattern{target === 'all' ? 's' : ''}</span>
              </button>
              <button
                type="button"
                className="btn-accent"
                onClick={() => onSetTestPattern(target, selectedPattern)}
              >
                <Monitor size={13} />
                <span>Show on {target === 'all' ? 'All' : targetLabel}</span>
              </button>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 320px', gap: 16 }}>
            <div className="cd-tp-grid">
              {TEST_PATTERNS.map((pat) => {
                const isSelected = selectedPattern === pat.id;
                const isLiveHere =
                  target === 'all'
                    ? outputs.some((o) => activeTestPatterns[o.id] === pat.id)
                    : activeTestPatterns[target] === pat.id;
                return (
                  <button
                    key={pat.id}
                    type="button"
                    className={`cd-tp-card ${isSelected ? 'active' : ''} ${isLiveHere ? 'live' : ''}`}
                    onClick={() => setSelectedPattern(pat.id)}
                    onDoubleClick={() => onSetTestPattern(target, pat.id)}
                  >
                    <div className="cd-tp-thumb">
                      <TestPatternOverlay pattern={pat.id} outputLabel={targetLabel} compact />
                    </div>
                    <div className="cd-tp-card-label">
                      <span>{pat.label}</span>
                      {isLiveHere && <span className="dot red" />}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="card-box">
              <span className="rail-section-label">Live Pattern Preview</span>
              <div className="cd-tp-large-preview">
                <TestPatternOverlay pattern={selectedPattern} outputLabel={targetLabel} />
              </div>
              <div style={{ fontSize: 12.5, fontWeight: 600 }}>
                {TEST_PATTERNS.find((p) => p.id === selectedPattern)?.label}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                {TEST_PATTERNS.find((p) => p.id === selectedPattern)?.description}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 4 }}>
                Tip: Double-click any pattern tile to send it straight to the selected output.
              </div>
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            Test patterns sit above slides, media, messages, and props until hidden.
          </span>
          <button type="button" className="btn-accent" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
