import React from 'react';
import {
  Cast,
  ChevronLeft,
  ChevronRight,
  Monitor,
  Plus,
  Settings,
  Tv2,
  Users,
} from 'lucide-react';
import type { LanguagePack, OutputConfig } from '@shared/types';

interface LeftRailProps {
  collapsed: boolean;
  languages: LanguagePack[];
  outputs: OutputConfig[];
  onToggleCollapse: () => void;
  onToggleLanguageForOutput: (outputId: string, langCode: string) => void;
  onOpenLanguagesSettings: () => void;
  onOpenDisplayModal: (focusCategory?: 'AUDIENCE' | 'STREAM' | 'STAGE') => void;
  onOpenSettingsModal: () => void;
}

export const LeftRail: React.FC<LeftRailProps> = ({
  collapsed,
  languages,
  outputs,
  onToggleCollapse,
  onToggleLanguageForOutput,
  onOpenLanguagesSettings,
  onOpenDisplayModal,
  onOpenSettingsModal,
}) => {
  // Show primary output for each category in the quick language matrix
  const primaryAud = outputs.find((o) => o.category === 'AUDIENCE');
  const primaryStr = outputs.find((o) => o.category === 'STREAM');
  const primaryStg = outputs.find((o) => o.category === 'STAGE');
  const matrixCols = [
    { key: 'AUD', output: primaryAud },
    { key: 'STR', output: primaryStr },
    { key: 'STG', output: primaryStg },
  ];

  return (
    <aside className={`left-rail ${collapsed ? 'collapsed' : ''}`}>
      <div className="rail-top">
        <div className="rail-header">
          {!collapsed && <span className="rail-section-label">Song Languages</span>}
          <button
            type="button"
            className="btn-icon"
            onClick={onToggleCollapse}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
          </button>
        </div>

        {!collapsed && (
          <>
            <div className="lang-matrix-header">
              <span>Language</span>
              <span title={primaryAud?.name || 'Audience'}>AUD</span>
              <span title={primaryStr?.name || 'Stream'}>STR</span>
              <span title={primaryStg?.name || 'Stage'}>STG</span>
            </div>

            {languages.map((lang) => (
              <div key={lang.code} className="lang-row">
                <div className="lang-name" title={`${lang.label} (${lang.code})`}>
                  <span className="lang-name-main">{lang.label}</span>
                  <span className="lang-name-native">{lang.nativeLabel}</span>
                </div>
                {matrixCols.map((col) => {
                  const active = col.output?.languages.includes(lang.code) ?? false;
                  return (
                    <button
                      key={col.key}
                      type="button"
                      className={`lang-toggle ${active ? 'on' : ''}`}
                      disabled={!col.output}
                      title={
                        col.output
                          ? `${active ? 'Hide' : 'Show'} ${lang.label} on ${col.output.name}`
                          : `No ${col.key} output configured`
                      }
                      onClick={() => col.output && onToggleLanguageForOutput(col.output.id, lang.code)}
                    >
                      {active ? 'ON' : '—'}
                    </button>
                  );
                })}
              </div>
            ))}

            <button
              type="button"
              className="rail-link-btn"
              onClick={onOpenLanguagesSettings}
              title="Add or manage custom language packs"
            >
              <Plus size={14} />
              <span>Add Language…</span>
            </button>
          </>
        )}
      </div>

      <div className="rail-bottom">
        <button
          type="button"
          className="rail-link-btn"
          onClick={() => onOpenDisplayModal('AUDIENCE')}
          title="Configure Audience projector outputs"
        >
          <Users size={15} />
          {!collapsed && <span>Audience</span>}
        </button>
        <button
          type="button"
          className="rail-link-btn"
          onClick={() => onOpenDisplayModal('STREAM')}
          title="Configure Stream outputs"
        >
          <Cast size={15} />
          {!collapsed && <span>Stream</span>}
        </button>
        <button
          type="button"
          className="rail-link-btn"
          onClick={() => onOpenDisplayModal('STAGE')}
          title="Configure Stage display outputs"
        >
          <Tv2 size={15} />
          {!collapsed && <span>Stage</span>}
        </button>

        <div className="rail-divider" />

        <button
          type="button"
          className="rail-link-btn"
          onClick={() => onOpenDisplayModal()}
          title="Open Display Output Manager"
        >
          <Monitor size={15} />
          {!collapsed && <span>Display</span>}
        </button>
        <button
          type="button"
          className="rail-link-btn"
          onClick={onOpenSettingsModal}
          title="Open Settings"
        >
          <Settings size={15} />
          {!collapsed && <span>Settings</span>}
        </button>
      </div>
    </aside>
  );
};
