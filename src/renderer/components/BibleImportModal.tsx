import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  FileUp,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  BIBLE_LICENCE_LABELS,
  OPEN_BIBLE_ARCHIVE_LINKS,
  type BibleFilePreview,
  type BibleLicenceType,
  type BibleTranslationSummary,
} from '@shared/bible';
import type { LanguagePack } from '@shared/types';
import { formatBytes, getApi } from '../utils/api';

interface BibleImportModalProps {
  bibles: BibleTranslationSummary[];
  languages: LanguagePack[];
  onClose: () => void;
  onBiblesChanged: (newBibleId?: string) => Promise<void>;
  onNotify: (message: string, kind?: 'info' | 'success' | 'error') => void;
}

export const BibleImportModal: React.FC<BibleImportModalProps> = ({
  bibles,
  languages,
  onClose,
  onBiblesChanged,
  onNotify,
}) => {
  const [preview, setPreview] = useState<BibleFilePreview | null>(null);
  const [name, setName] = useState('');
  const [abbreviation, setAbbreviation] = useState('');
  const [language, setLanguage] = useState('en');
  const [licenceType, setLicenceType] = useState<BibleLicenceType>('public-domain');
  const [licenceNote, setLicenceNote] = useState('');
  const [licenceConfirmed, setLicenceConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleChooseFile = async () => {
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await getApi().chooseAndPreviewBibleFile();
      if (!res.ok) {
        setErrorMsg(res.error || 'Could not read that Bible file.');
        return;
      }
      if (!res.data) return; // User cancelled dialog
      const p = res.data;
      setPreview(p);
      setName(p.inferredName);
      setAbbreviation(p.inferredAbbreviation);
      setLanguage(p.inferredLanguage || 'en');
      setLicenceNote(p.licenceHint || '');
      // Always start unchecked so user explicitly confirms licence rights for every import
      setLicenceConfirmed(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to preview Bible file.');
    } finally {
      setBusy(false);
    }
  };

  const canConfirmImport = Boolean(
    preview &&
      name.trim() &&
      abbreviation.trim() &&
      language.trim() &&
      licenceNote.trim() &&
      licenceConfirmed &&
      !busy,
  );

  const handleConfirmImport = async () => {
    if (!preview || !canConfirmImport) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await getApi().importConfirmedBible({
        filePath: preview.filePath,
        name: name.trim(),
        abbreviation: abbreviation.trim().toUpperCase(),
        language: language.trim().toLowerCase(),
        licenceType,
        licenceNote: licenceNote.trim(),
        licenceConfirmed: true,
      });
      if (!res.ok || !res.data) {
        setErrorMsg(res.error || 'Import was rejected.');
        return;
      }
      const imported = res.data;
      setPreview(null);
      setLicenceConfirmed(false);
      setLicenceNote('');
      await onBiblesChanged(imported.id);
      onNotify(
        `Imported "${imported.name}" (${imported.bookCount} books, ${imported.verseCount.toLocaleString()} verses).`,
        'success',
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to import Bible.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (bible: BibleTranslationSummary) => {
    if (
      !window.confirm(
        `Delete "${bible.name}" (${bible.abbreviation}) from your ChurchDesk bibles/ folder?`,
      )
    ) {
      return;
    }
    setErrorMsg(null);
    const res = await getApi().deleteBible(bible.id);
    if (!res.ok) {
      setErrorMsg(res.error || 'Could not delete Bible translation.');
      return;
    }
    await onBiblesChanged();
    onNotify(`Removed "${bible.name}".`, 'info');
  };

  const handleOpenArchiveLink = async (url: string) => {
    const res = await getApi().openExternalUrl(url);
    if (!res.ok) {
      onNotify(res.error || 'Could not open external link.', 'error');
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Manage & Import Bibles">
      <div className="modal-dialog bible-import-modal">
        <div className="modal-header">
          <div className="row-wrap">
            <BookOpen size={17} color="var(--accent)" />
            <h2 className="modal-title">Bibles &amp; Licence-Checked Import</h2>
          </div>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body bible-import-body">
          {errorMsg && (
            <div className="ipad-warning-box" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <AlertTriangle size={15} />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Section 1: Installed Bibles */}
          <section className="card-box">
            <div className="row-between" style={{ marginBottom: 4 }}>
              <div>
                <h3 className="bible-section-title">Installed Bibles ({bibles.length})</h3>
                <p className="bible-section-desc">
                  Saved as clean UTF-8 JSON inside your Library&apos;s <code>bibles/</code> folder and included in backups.
                </p>
              </div>
              <button
                type="button"
                className="btn-accent"
                onClick={() => void handleChooseFile()}
                disabled={busy}
              >
                <FileUp size={14} />
                <span>{busy ? 'Reading…' : 'Choose Bible File…'}</span>
              </button>
            </div>

            {bibles.length === 0 ? (
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)', padding: '8px 0' }}>
                No Bibles installed yet. Choose a Zefania XML, OSIS XML, OpenSong XML, USFM/SFM, or ChurchDesk JSON file above.
              </div>
            ) : (
              <div className="bible-list">
                {bibles.map((b) => (
                  <div key={b.id} className="bible-list-row">
                    <div className="bible-list-main">
                      <div className="row-wrap" style={{ gap: 6 }}>
                        <span className="bible-abbr-badge">{b.abbreviation}</span>
                        <strong style={{ fontSize: 13 }}>{b.name}</strong>
                        <span className="lang-chip">{b.language.toUpperCase()}</span>
                        <span className="bible-licence-chip">
                          <ShieldCheck size={11} />
                          {BIBLE_LICENCE_LABELS[b.licenceType]}
                        </span>
                        {b.isSample && (
                          <span className="bible-sample-chip">Starter Sample</span>
                        )}
                      </div>
                      <div className="bible-list-meta">
                        {b.bookCount} book{b.bookCount === 1 ? '' : 's'} · {b.chapterCount} chapter{b.chapterCount === 1 ? '' : 's'} · {b.verseCount.toLocaleString()} verse{b.verseCount === 1 ? '' : 's'} · {b.sourceFormat.toUpperCase()}
                        {b.licenceNote ? ` — ${b.licenceNote}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn-danger"
                      onClick={() => void handleDelete(b)}
                      title={`Delete ${b.name}`}
                      style={{ height: 28, padding: '0 8px' }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Section 2: Preview + Required Licence Confirmation Form */}
          {preview && (
            <section className="card-box bible-confirm-card">
              <div className="row-between" style={{ marginBottom: 6 }}>
                <div className="row-wrap">
                  <CheckCircle2 size={16} color="var(--live-green)" />
                  <h3 className="bible-section-title" style={{ margin: 0 }}>
                    Preview: {preview.filename}
                  </h3>
                </div>
                <span className="lang-chip">
                  {preview.detectedFormat.toUpperCase()} · {formatBytes(preview.fileSizeBytes)}
                </span>
              </div>

              <div className="bible-preview-stats">
                <span><strong>{preview.bookCount}</strong> books</span>
                <span><strong>{preview.chapterCount}</strong> chapters</span>
                <span><strong>{preview.verseCount.toLocaleString()}</strong> verses</span>
              </div>

              {preview.sampleText && (
                <div className="bible-sample-quote">
                  <div style={{ fontSize: 11, color: 'var(--accent)', fontWeight: 700, marginBottom: 2 }}>
                    Sample verse — {preview.sampleRef}
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-primary)' }}>{preview.sampleText}</div>
                </div>
              )}

              {preview.warnings.length > 0 && (
                <div className="ipad-warning-box" style={{ marginTop: 8 }}>
                  {preview.warnings.join(' ')}
                </div>
              )}

              <div className="bible-form-grid">
                <label className="field">
                  <span>Translation Name *</span>
                  <input
                    type="text"
                    className="input"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. World English Bible"
                  />
                </label>

                <label className="field">
                  <span>Abbreviation *</span>
                  <input
                    type="text"
                    className="input"
                    value={abbreviation}
                    onChange={(e) => setAbbreviation(e.target.value.toUpperCase().slice(0, 12))}
                    placeholder="e.g. WEB"
                  />
                </label>

                <label className="field">
                  <span>Language *</span>
                  <select
                    className="select"
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                  >
                    {languages.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.label} ({l.nativeLabel})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="field">
                  <span>Licence Type *</span>
                  <select
                    className="select"
                    value={licenceType}
                    onChange={(e) => setLicenceType(e.target.value as BibleLicenceType)}
                  >
                    <option value="public-domain">Public Domain</option>
                    <option value="open-licence">Open Licence (CC / Open)</option>
                    <option value="personal-licensed">Personal / Church Licensed</option>
                  </select>
                </label>
              </div>

              <label className="field" style={{ marginTop: 4 }}>
                <span>Licence / Copyright Note *</span>
                <textarea
                  className="textarea"
                  rows={2}
                  style={{ minHeight: 58 }}
                  value={licenceNote}
                  onChange={(e) => setLicenceNote(e.target.value)}
                  placeholder="e.g. Public Domain — downloaded from eBible.org"
                />
              </label>

              <label className="bible-confirm-checkbox">
                <input
                  type="checkbox"
                  checked={licenceConfirmed}
                  onChange={(e) => setLicenceConfirmed(e.target.checked)}
                />
                <span>
                  I confirm that I have the legal right or licence to import, store, and project this Bible translation for our church.
                </span>
              </label>

              <div className="row-wrap" style={{ justifyContent: 'flex-end', marginTop: 10 }}>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    setPreview(null);
                    setLicenceConfirmed(false);
                  }}
                >
                  Cancel Preview
                </button>
                <button
                  type="button"
                  className="btn-accent"
                  disabled={!canConfirmImport}
                  onClick={() => void handleConfirmImport()}
                >
                  <ShieldCheck size={14} />
                  <span>Confirm &amp; Import</span>
                </button>
              </div>
            </section>
          )}

          {/* Section 3: Plain-language guide to free open archives (HTTPS external links only, NO scraping) */}
          <section className="card-box">
            <h3 className="bible-section-title">Where to find free, legal Bible files</h3>
            <p className="bible-section-desc" style={{ marginBottom: 4 }}>
              ChurchDesk never scrapes or downloads copyrighted Bibles automatically. You can download a
              free public-domain or open-licence file in your browser (Zefania XML, OSIS XML, OpenSong XML,
              or USFM), then import it here with the licence confirmation above.
            </p>
            <div className="bible-archives-grid">
              {OPEN_BIBLE_ARCHIVE_LINKS.map((link) => (
                <button
                  key={link.url}
                  type="button"
                  className="bible-archive-card"
                  onClick={() => void handleOpenArchiveLink(link.url)}
                >
                  <div className="row-between" style={{ width: '100%' }}>
                    <strong>{link.name}</strong>
                    <ExternalLink size={13} color="var(--accent)" />
                  </div>
                  <span>{link.note}</span>
                </button>
              ))}
            </div>
          </section>
        </div>

        <div className="modal-footer">
          <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            Security note: XML imports reject DOCTYPE/ENTITY declarations and files over 40 MB.
          </span>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
