import React, { useState } from 'react';
import {
  ArchiveRestore,
  Download,
  FolderOpen,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { sanitizeLangCode } from '@shared/chordpro';
import { createDefaultAudioRoutingSettings } from '@shared/audio';
import { APP_VERSION, DEFAULT_SONG_GROUPS, SECTION_TYPES } from '@shared/defaults';
import type {
  AppSettings,
  BackupEntry,
  LanguagePack,
  SectionType,
  SongGroup,
} from '@shared/types';
import type { McpServerStatus } from '@shared/mcp';
import type { KeyboardShortcutMap } from '@shared/shortcuts';
import { createDefaultShortcutMap } from '@shared/shortcuts';
import type { UpdateState } from '@shared/updater';
import { formatBytes, formatDateTime } from '../utils/api';
import { AgentsSettingsPanel } from './AgentsSettingsPanel';
import { AudioSettingsPanel } from './AudioSettingsPanel';
import { ShortcutsSettingsPanel } from './ShortcutsSettingsPanel';
import { UpdatesSettingsPanel } from './UpdatesSettingsPanel';

export type SettingsTab = 'library' | 'languages' | 'audio' | 'groups' | 'shortcuts' | 'agents' | 'updates' | 'about';

interface SettingsModalProps {
  initialTab?: SettingsTab;
  settings: AppSettings;
  backups: BackupEntry[];
  indexBuiltAt: string | null;
  indexSongCount: number;
  mcpStatus: McpServerStatus;
  updateState: UpdateState;
  onMcpStatusChange: (status: McpServerStatus) => void;
  onCheckForUpdates: () => Promise<void>;
  onDownloadUpdate: () => Promise<void>;
  onToggleAutoDownloadUpdates: (enabled: boolean) => Promise<void>;
  onRestartToInstallUpdate: () => Promise<void>;
  onStartWelcomeTour?: () => void;
  onClose: () => void;
  onOpenFolder: () => void;
  onChooseFolder: () => void;
  onRebuildIndex: () => void;
  onExportZip: () => void;
  onImportZip: () => void;
  onCreateBackup: () => void;
  onRestoreBackup: (filename: string) => void;
  onSaveSettings: (patch: Partial<AppSettings>) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  initialTab = 'library',
  settings,
  backups,
  indexBuiltAt,
  indexSongCount,
  mcpStatus,
  updateState,
  onMcpStatusChange,
  onCheckForUpdates,
  onDownloadUpdate,
  onToggleAutoDownloadUpdates,
  onRestartToInstallUpdate,
  onStartWelcomeTour,
  onClose,
  onOpenFolder,
  onChooseFolder,
  onRebuildIndex,
  onExportZip,
  onImportZip,
  onCreateBackup,
  onRestoreBackup,
  onSaveSettings,
}) => {
  const [tab, setTab] = useState<SettingsTab>(initialTab);

  // Add custom language form state
  const [newLangCode, setNewLangCode] = useState('');
  const [newLangLabel, setNewLangLabel] = useState('');
  const [newLangNative, setNewLangNative] = useState('');

  const handleAddLanguage = () => {
    const code = sanitizeLangCode(newLangCode);
    const label = newLangLabel.trim();
    if (!code || !label) return;
    if (settings.languages.some((l) => l.code === code)) return;
    const newPack: LanguagePack = {
      code,
      label,
      nativeLabel: newLangNative.trim() || label,
      fontFamily: '"Noto Sans", "Noto Sans Tamil", "Noto Sans Malayalam", "Noto Sans Devanagari", sans-serif',
      isDefault: false,
    };
    onSaveSettings({ languages: [...settings.languages, newPack] });
    setNewLangCode('');
    setNewLangLabel('');
    setNewLangNative('');
  };

  const handleRemoveLanguage = (code: string) => {
    if (settings.languages.length <= 1) return;
    onSaveSettings({
      languages: settings.languages.filter((l) => l.code !== code),
    });
  };

  const updateGroup = (index: number, patch: Partial<SongGroup>) => {
    const next = settings.groups.map((g, idx) => (idx === index ? { ...g, ...patch } : g));
    onSaveSettings({ groups: next });
  };

  const handleAddGroup = () => {
    const next: SongGroup[] = [
      ...settings.groups,
      {
        id: `custom-${Date.now().toString(36)}`,
        name: 'Custom Section',
        hotkey: '',
        color: '#8E6CD9',
        type: 'verse',
      },
    ];
    onSaveSettings({ groups: next });
  };

  const handleRestoreDefaultGroups = () => {
    if (!window.confirm('Restore all 19 default song section groups, colors, and hot keys?')) {
      return;
    }
    onSaveSettings({ groups: DEFAULT_SONG_GROUPS.map((g) => ({ ...g })) });
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Settings">
      <div className="modal-dialog wide">
        <div className="modal-header">
          <h2 className="modal-title">Settings</h2>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="modal-tabs">
          <button
            type="button"
            className={`nav-pill ${tab === 'library' ? 'active' : ''}`}
            onClick={() => setTab('library')}
          >
            Library &amp; Backups
          </button>
          <button
            type="button"
            className={`nav-pill ${tab === 'languages' ? 'active' : ''}`}
            onClick={() => setTab('languages')}
          >
            Languages &amp; Fonts
          </button>
          <button
            type="button"
            className={`nav-pill ${tab === 'audio' ? 'active' : ''}`}
            onClick={() => setTab('audio')}
          >
            Audio
          </button>
          <button
            type="button"
            className={`nav-pill ${tab === 'groups' ? 'active' : ''}`}
            onClick={() => setTab('groups')}
          >
            Groups ({settings.groups.length})
          </button>
          <button
            type="button"
            className={`nav-pill ${tab === 'shortcuts' ? 'active' : ''}`}
            onClick={() => setTab('shortcuts')}
          >
            Shortcuts
          </button>
          <button
            type="button"
            className={`nav-pill ${tab === 'agents' ? 'active' : ''}`}
            onClick={() => setTab('agents')}
          >
            Agents (MCP)
          </button>
          <button
            type="button"
            className={`nav-pill ${tab === 'updates' ? 'active' : ''}`}
            onClick={() => setTab('updates')}
          >
            {updateState.canRestartToInstall && <span className="dot amber" />}
            Updates
          </button>
          <button
            type="button"
            className={`nav-pill ${tab === 'about' ? 'active' : ''}`}
            onClick={() => setTab('about')}
          >
            About
          </button>
        </div>

        <div className="modal-body">
          {tab === 'library' && (
            <>
              <div className="card-box">
                <span className="rail-section-label">Library Folder (Readable ChordPro .cho Files)</span>
                <div className="row-wrap">
                  <input
                    className="input"
                    style={{ flex: 1, fontFamily: 'ui-monospace, monospace' }}
                    value={settings.libraryPath}
                    readOnly
                  />
                  <button type="button" className="btn-secondary" onClick={onOpenFolder}>
                    <FolderOpen size={13} />
                    <span>Open Folder</span>
                  </button>
                  <button type="button" className="btn-secondary" onClick={onChooseFolder}>
                    Change Folder…
                  </button>
                </div>
                <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  Your songs are plain UTF-8 text files inside <code>songs/</code>, playlists inside{' '}
                  <code>playlists/</code>, and rolling backups inside <code>backups/</code>.
                </span>
              </div>

              <div className="card-box">
                <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
                  <div>
                    <span className="rail-section-label">Search Index</span>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
                      Indexed <strong>{indexSongCount}</strong> song(s) · Last built:{' '}
                      {formatDateTime(indexBuiltAt)}
                    </div>
                  </div>
                  <button type="button" className="btn-secondary" onClick={onRebuildIndex}>
                    <RefreshCw size={13} />
                    <span>Rebuild Search Index</span>
                  </button>
                </div>
                <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  Stored separately at <code>cache/search-index.json</code>. Deleting it never loses any song.
                </span>
              </div>

              <div className="card-box">
                <span className="rail-section-label">Portable ZIP Export &amp; Safe Import</span>
                <div className="row-wrap">
                  <button type="button" className="btn-accent" onClick={onExportZip}>
                    <Download size={13} />
                    <span>Export Library (.zip)</span>
                  </button>
                  <button type="button" className="btn-secondary" onClick={onImportZip}>
                    <Upload size={13} />
                    <span>Import Library (.zip)</span>
                  </button>
                  <button type="button" className="btn-secondary" onClick={onCreateBackup}>
                    <Save size={13} />
                    <span>Backup Now</span>
                  </button>
                </div>
                <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  Imports validate all paths and UTF-8 text before writing, and automatically create a safety backup first.
                </span>
              </div>

              <div className="card-box">
                <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
                  <span className="rail-section-label">
                    Automatic Rolling Backups ({backups.length} / {settings.maxBackups})
                  </span>
                  <label className="row-wrap" style={{ fontSize: 12, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={settings.autoBackupEnabled}
                      onChange={(e) => onSaveSettings({ autoBackupEnabled: e.target.checked })}
                    />
                    <span>Auto-backup enabled</span>
                  </label>
                </div>

                {backups.length === 0 ? (
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>No backups yet.</span>
                ) : (
                  <div style={{ maxHeight: 210, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {backups.map((b) => (
                      <div key={b.filename} className="list-item" style={{ background: '#191919' }}>
                        <div className="list-item-main">
                          <span className="list-item-title" style={{ fontFamily: 'ui-monospace, monospace', fontSize: 11.5 }}>
                            {b.filename}
                          </span>
                          <span className="list-item-sub">
                            {formatDateTime(b.createdAt)} · {formatBytes(b.sizeBytes)}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ height: 26, fontSize: 11 }}
                          onClick={() => {
                            if (
                              window.confirm(
                                `Restore "${b.filename}"?\nA safety backup of your current library will be created first.`,
                              )
                            ) {
                              onRestoreBackup(b.filename);
                            }
                          }}
                        >
                          <ArchiveRestore size={12} />
                          <span>Restore</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {tab === 'languages' && (
            <>
              <div className="card-box">
                <span className="rail-section-label">Bundled Offline Noto Font Preview</span>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 10 }}>
                  <div style={{ padding: 10, borderRadius: 6, background: '#151515', border: '1px solid var(--border-subtle)' }}>
                    <div style={{ fontSize: 10, color: 'var(--accent)', fontWeight: 700 }}>ENGLISH (Noto Sans)</div>
                    <div style={{ fontSize: 16, marginTop: 4, fontFamily: '"Noto Sans", sans-serif' }}>
                      Amazing grace how sweet the sound
                    </div>
                  </div>
                  <div style={{ padding: 10, borderRadius: 6, background: '#151515', border: '1px solid var(--border-subtle)' }}>
                    <div style={{ fontSize: 10, color: 'var(--accent)', fontWeight: 700 }}>TAMIL (Noto Sans Tamil)</div>
                    <div style={{ fontSize: 16, marginTop: 4, fontFamily: '"Noto Sans Tamil", sans-serif' }}>
                      அதிசய கிருபை எவ்வளவு இனிமை
                    </div>
                  </div>
                  <div style={{ padding: 10, borderRadius: 6, background: '#151515', border: '1px solid var(--border-subtle)' }}>
                    <div style={{ fontSize: 10, color: 'var(--accent)', fontWeight: 700 }}>MALAYALAM (Noto Sans Malayalam)</div>
                    <div style={{ fontSize: 16, marginTop: 4, fontFamily: '"Noto Sans Malayalam", sans-serif' }}>
                      അത്ഭുത കൃപ എത്ര മധുരം
                    </div>
                  </div>
                  <div style={{ padding: 10, borderRadius: 6, background: '#151515', border: '1px solid var(--border-subtle)' }}>
                    <div style={{ fontSize: 10, color: 'var(--accent)', fontWeight: 700 }}>HINDI (Noto Sans Devanagari)</div>
                    <div style={{ fontSize: 16, marginTop: 4, fontFamily: '"Noto Sans Devanagari", sans-serif' }}>
                      अद्भुत अनुग्रह कितना मधुर है
                    </div>
                  </div>
                </div>
                <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  All four fonts are bundled directly inside ChurchDesk — no internet required on Windows or Mac.
                </span>
              </div>

              <div className="card-box">
                <span className="rail-section-label">Active Languages</span>
                {settings.languages.map((lang) => (
                  <div key={lang.code} className="list-item" style={{ background: '#191919' }}>
                    <div className="list-item-main">
                      <span className="list-item-title">
                        {lang.label} <span style={{ color: 'var(--text-muted)' }}>({lang.nativeLabel})</span>
                      </span>
                      <span className="list-item-sub">
                        ChordPro code: <code>lang={lang.code}</code>
                      </span>
                    </div>
                    {!lang.isDefault && (
                      <button
                        type="button"
                        className="btn-icon"
                        onClick={() => handleRemoveLanguage(lang.code)}
                        title={`Remove ${lang.label}`}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                ))}

                <div style={{ paddingTop: 8, borderTop: '1px solid var(--border-subtle)' }}>
                  <span className="rail-section-label">Add Custom Language Pack</span>
                  <div className="form-grid" style={{ marginTop: 8 }}>
                    <input
                      className="input"
                      placeholder="Code (e.g. te, kn, fr)"
                      value={newLangCode}
                      onChange={(e) => setNewLangCode(e.target.value)}
                    />
                    <input
                      className="input"
                      placeholder="English name (e.g. Telugu)"
                      value={newLangLabel}
                      onChange={(e) => setNewLangLabel(e.target.value)}
                    />
                    <input
                      className="input"
                      placeholder="Native name (e.g. తెలుగు)"
                      value={newLangNative}
                      onChange={(e) => setNewLangNative(e.target.value)}
                    />
                    <button type="button" className="btn-accent" onClick={handleAddLanguage}>
                      <Plus size={13} />
                      <span>Add Language</span>
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}

          {tab === 'audio' && (
            <AudioSettingsPanel
              audioSettings={settings.audio ?? createDefaultAudioRoutingSettings()}
              onSaveAudioSettings={(patch) => {
                const current = settings.audio ?? createDefaultAudioRoutingSettings();
                onSaveSettings({ audio: { ...current, ...patch } });
              }}
            />
          )}

          {tab === 'groups' && (
            <div className="card-box">
              <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
                <span className="rail-section-label">Song Section Groups ({settings.groups.length})</span>
                <div className="row-wrap">
                  <button type="button" className="btn-secondary" onClick={handleAddGroup}>
                    <Plus size={13} />
                    <span>Add Group</span>
                  </button>
                  <button type="button" className="btn-secondary" onClick={handleRestoreDefaultGroups}>
                    <RotateCcw size={13} />
                    <span>Restore 19 Defaults</span>
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 420, overflowY: 'auto' }}>
                {settings.groups.map((group, idx) => (
                  <div
                    key={group.id}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '36px 1fr 120px 64px 30px',
                      gap: 8,
                      alignItems: 'center',
                      padding: '4px 6px',
                      borderRadius: 6,
                      background: '#191919',
                    }}
                  >
                    <input
                      type="color"
                      value={group.color}
                      onChange={(e) => updateGroup(idx, { color: e.target.value })}
                      style={{ width: 32, height: 26, border: 'none', background: 'none', cursor: 'pointer' }}
                      aria-label={`Color for ${group.name}`}
                    />
                    <input
                      className="input"
                      style={{ padding: '4px 8px' }}
                      value={group.name}
                      onChange={(e) => updateGroup(idx, { name: e.target.value })}
                    />
                    <select
                      className="select"
                      style={{ padding: '4px 6px' }}
                      value={group.type}
                      onChange={(e) => updateGroup(idx, { type: e.target.value as SectionType })}
                    >
                      {SECTION_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                    <input
                      className="input"
                      style={{ padding: '4px 6px', textAlign: 'center', textTransform: 'uppercase' }}
                      maxLength={1}
                      value={group.hotkey}
                      onChange={(e) => updateGroup(idx, { hotkey: e.target.value.toUpperCase() })}
                      placeholder="Key"
                      title="Hot key"
                    />
                    <button
                      type="button"
                      className="btn-icon"
                      disabled={settings.groups.length <= 1}
                      title="Delete group"
                      onClick={() =>
                        onSaveSettings({
                          groups: settings.groups.filter((_, gIdx) => gIdx !== idx),
                        })
                      }
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'shortcuts' && (
            <ShortcutsSettingsPanel
              shortcuts={settings.shortcuts ?? createDefaultShortcutMap()}
              onSaveShortcuts={(next: KeyboardShortcutMap) => onSaveSettings({ shortcuts: next })}
            />
          )}

          {tab === 'agents' && (
            <AgentsSettingsPanel status={mcpStatus} onStatusChange={onMcpStatusChange} />
          )}

          {tab === 'updates' && (
            <UpdatesSettingsPanel
              updateState={updateState}
              onCheckForUpdates={onCheckForUpdates}
              onDownloadUpdate={onDownloadUpdate}
              onToggleAutoDownload={onToggleAutoDownloadUpdates}
              onRestartToInstall={onRestartToInstallUpdate}
            />
          )}

          {tab === 'about' && (
            <div className="card-box" style={{ gap: 12 }}>
              <h3 style={{ margin: 0, fontSize: 18 }}>ChurchDesk v{APP_VERSION}</h3>
              <p style={{ margin: 0, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                A personal, offline-first church presentation desktop app built for Windows and Mac.
                ChurchDesk v{APP_VERSION} (Phases 1–7) includes readable ChordPro UTF-8 song storage,
                multilingual Tamil/Malayalam/Hindi translations, rebuildable search, service playlists,
                local Wi-Fi iPad Chord View with offline songbooks, Scripture lookup &amp; Bible import,
                slide templates, transitions &amp; background media, Stage confidence monitor &amp; timers,
                live Messages, Props, Audience Looks A–D, Actions macros, Display Test Patterns,
                Broadcast Lower Thirds &amp; Speaker Cards, transparent OBS/vMix/Ecamm Browser Source,
                read-only NDI Runtime readiness checks, a docked Music Player &amp; Playlists, Audio Output Routing,
                Presentations workspace with <code>.pptx</code>/<code>.odp</code>/<code>.pdf</code> import,
                ProPresenter (<code>.pro</code>/<code>.pro6</code>/<code>.proBundle</code>) song importer,
                PIN-protected Phone Remote control, opt-in loopback-only local MCP server for AI agents,
                custom keyboard shortcuts, and a local procedural Background Video Maker.
              </p>
              <div
                style={{
                  padding: 12,
                  borderRadius: 8,
                  background: '#181818',
                  border: '1px solid var(--border-subtle)',
                  fontSize: 12.5,
                  color: 'var(--text-primary)',
                  lineHeight: 1.7,
                }}
              >
                <div>• <strong>Offline ready:</strong> works completely without internet (except the optional web-search lyrics button).</div>
                <div>• <strong>No accounts or cloud lock-in:</strong> your files stay on your computer in readable text format.</div>
                <div>• <strong>No billing, no watermarks, no usage limits:</strong> unlimited songs, playlists, languages, and screens.</div>
              </div>
              {onStartWelcomeTour && (
                <div>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      onClose();
                      onStartWelcomeTour();
                    }}
                  >
                    Start Welcome Tour
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="modal-footer">
          <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            All changes are saved automatically to your library&apos;s <code>settings.json</code>.
          </span>
          <button type="button" className="btn-accent" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
