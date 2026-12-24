import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Merge,
  Plus,
  Scissors,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  defaultSectionLabel,
  sanitizeLangCode,
  slugifySongId,
} from '@shared/chordpro';
import { SECTION_TYPES } from '@shared/defaults';
import {
  deleteSection,
  duplicateSection,
  generateUniqueSectionId,
  mergeSectionWithNext,
  moveSection,
  parseSectionOrderInput,
  splitRawLyricsToSong,
  splitSectionAtLine,
} from '@shared/quickImport';
import type { LanguagePack, SectionType, Song, SongSection } from '@shared/types';

interface SongEditorModalProps {
  mode: 'new' | 'edit' | 'quick-import';
  initialSong: Song;
  languages: LanguagePack[];
  onClose: () => void;
  onSave: (song: Song, isNew: boolean) => Promise<void>;
}

export const SongEditorModal: React.FC<SongEditorModalProps> = ({
  mode,
  initialSong,
  languages,
  onClose,
  onSave,
}) => {
  const isNew = mode !== 'edit';
  const [step, setStep] = useState<'paste' | 'edit'>(mode === 'quick-import' ? 'paste' : 'edit');
  const [rawPaste, setRawPaste] = useState('');
  const [pasteTitle, setPasteTitle] = useState('');
  const [pasteLang, setPasteLang] = useState(initialSong.primaryLang || 'en');

  const [song, setSong] = useState<Song>(() => ({
    ...initialSong,
    altTitles: [...initialSong.altTitles],
    sectionOrder: [...initialSong.sectionOrder],
    sections: initialSong.sections.map((s) => ({
      ...s,
      lyricsByLang: { ...s.lyricsByLang },
    })),
  }));
  const [altTitlesText, setAltTitlesText] = useState(initialSong.altTitles.join('\n'));
  const [orderText, setOrderText] = useState(initialSong.sectionOrder.join(' '));
  const [activeLang, setActiveLang] = useState(initialSong.primaryLang || 'en');
  const [cursorLineByKey, setCursorLineByKey] = useState<Record<string, number>>({});
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const validSectionIds = useMemo(() => song.sections.map((s) => s.id), [song.sections]);

  // Keep any valid manual edits the user typed into orderText when invoking structural transforms
  const getSongWithCurrentOrder = (current: Song): Song => {
    const currentValidIds = current.sections.map((s) => s.id);
    const parsed = parseSectionOrderInput(orderText, currentValidIds);
    return parsed.length > 0 ? { ...current, sectionOrder: parsed } : current;
  };

  const applySongUpdate = (next: Song) => {
    setSong(next);
    setOrderText(next.sectionOrder.join(' '));
  };

  const handleAutoSplit = () => {
    const generated = splitRawLyricsToSong(rawPaste, {
      title: pasteTitle,
      primaryLang: pasteLang,
    });
    setSong(generated);
    setAltTitlesText('');
    setOrderText(generated.sectionOrder.join(' '));
    setActiveLang(pasteLang);
    setStep('edit');
  };

  const updateSection = (index: number, patch: Partial<SongSection>) => {
    const sections = song.sections.map((s, idx) => (idx === index ? { ...s, ...patch } : s));
    setSong({ ...song, sections });
  };

  const updateSectionLyrics = (index: number, langCode: string, text: string) => {
    const clean = sanitizeLangCode(langCode);
    const sections = song.sections.map((s, idx) =>
      idx === index
        ? { ...s, lyricsByLang: { ...s.lyricsByLang, [clean]: text } }
        : s,
    );
    setSong({ ...song, sections });
  };

  const handleAddSection = () => {
    const synced = getSongWithCurrentOrder(song);
    const newId = generateUniqueSectionId('verse', synced.sections.map((s) => s.id));
    const verseCount = synced.sections.filter((s) => s.type === 'verse').length + 1;
    const newSec: SongSection = {
      id: newId,
      type: 'verse',
      label: defaultSectionLabel('verse', verseCount),
      defaultLang: synced.primaryLang || 'en',
      lyricsByLang: { [activeLang]: '' },
    };
    applySongUpdate({
      ...synced,
      sections: [...synced.sections, newSec],
      sectionOrder: [...synced.sectionOrder, newId],
    });
  };

  const handleSplitSection = (index: number) => {
    const synced = getSongWithCurrentOrder(song);
    const sec = synced.sections[index];
    if (!sec) return;
    const txt = sec.lyricsByLang[activeLang] || '';
    const lines = txt.split('\n');
    if (lines.length < 2) {
      setErrorMsg('Add at least 2 lines in the selected language to split this section.');
      return;
    }
    const storedLine = cursorLineByKey[`${sec.id}:${activeLang}`];
    const splitLine =
      typeof storedLine === 'number' && storedLine > 0 && storedLine < lines.length
        ? storedLine
        : Math.ceil(lines.length / 2);
    setErrorMsg(null);
    applySongUpdate(splitSectionAtLine(synced, index, activeLang, splitLine));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!song.title.trim()) {
      setErrorMsg('Please enter a song title.');
      return;
    }

    const parsedOrder = parseSectionOrderInput(orderText, validSectionIds);
    const finalAltTitles = altTitlesText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    const finalSong: Song = {
      ...song,
      id: isNew ? slugifySongId(song.title) : song.id,
      filename: isNew ? `${slugifySongId(song.title)}.cho` : song.filename,
      title: song.title.trim(),
      altTitles: finalAltTitles,
      sectionOrder: parsedOrder.length > 0 ? parsedOrder : validSectionIds,
    };

    try {
      setSaving(true);
      await onSave(finalSong, isNew);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save song.');
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Song Editor">
      <div className="modal-dialog wide">
        <div className="modal-header">
          <div>
            <h2 className="modal-title">
              {mode === 'quick-import'
                ? 'Quick Import & Manual Song Editor'
                : mode === 'new'
                  ? 'New Song'
                  : `Edit Song — ${initialSong.title}`}
            </h2>
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              Saved as readable UTF-8 ChordPro (.cho) with fixed section IDs shared across languages.
            </span>
          </div>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        {mode === 'quick-import' && (
          <div className="modal-tabs">
            <button
              type="button"
              className={`nav-pill ${step === 'paste' ? 'active' : ''}`}
              onClick={() => setStep('paste')}
            >
              1. Paste Raw Lyrics
            </button>
            <button
              type="button"
              className={`nav-pill ${step === 'edit' ? 'active' : ''}`}
              onClick={() => setStep('edit')}
            >
              2. Review &amp; Tamper Manually
            </button>
          </div>
        )}

        {step === 'paste' ? (
          <>
            <div className="modal-body">
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="qi-title">Song Title (optional — auto-detected if blank)</label>
                  <input
                    id="qi-title"
                    className="input"
                    value={pasteTitle}
                    onChange={(e) => setPasteTitle(e.target.value)}
                    placeholder="e.g. Great Is Thy Faithfulness"
                  />
                </div>
                <div className="field">
                  <label htmlFor="qi-lang">Primary Language</label>
                  <select
                    id="qi-lang"
                    className="select"
                    value={pasteLang}
                    onChange={(e) => setPasteLang(e.target.value)}
                  >
                    {languages.map((lang) => (
                      <option key={lang.code} value={lang.code}>
                        {lang.label} ({lang.nativeLabel})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="field" style={{ flex: 1 }}>
                <label htmlFor="qi-raw">
                  Paste lyrics below (inline chords like [G], [Am7], [D/F#] are preserved)
                </label>
                <textarea
                  id="qi-raw"
                  className="textarea"
                  style={{ minHeight: 320, fontSize: 13 }}
                  value={rawPaste}
                  onChange={(e) => setRawPaste(e.target.value)}
                  placeholder={`Verse 1\n[G]Amazing grace how [C]sweet the [G]sound\nThat saved a wretch like [D]me\n\nChorus\nPraise God, praise God\n\nVerse 2\n...\n\nChorus\nPraise God, praise God`}
                />
              </div>

              <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                Auto-splitter detects headings (Verse, Chorus, Pre-Chorus, Bridge, Tag, Intro, Outro),
                blank-line stanzas, and repeated choruses — then lets you manually edit, split, merge, reorder,
                and add Tamil/Malayalam/Hindi translations on the exact same section IDs.
              </div>
            </div>

            <div className="modal-footer">
              <button type="button" className="btn-secondary" onClick={onClose}>
                Cancel
              </button>
              <button type="button" className="btn-accent" onClick={handleAutoSplit}>
                <Sparkles size={14} />
                <span>Auto-Split &amp; Edit Manually</span>
              </button>
            </div>
          </>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
            <div className="modal-body">
              {errorMsg && (
                <div
                  style={{
                    padding: '8px 12px',
                    borderRadius: 6,
                    border: '1px solid var(--live-red)',
                    background: 'var(--live-red-bg)',
                    color: '#ffd0d0',
                    fontSize: 12,
                  }}
                >
                  {errorMsg}
                </div>
              )}

              {/* Metadata */}
              <div className="card-box">
                <div className="form-grid">
                  <div className="field">
                    <label htmlFor="song-title">Title *</label>
                    <input
                      id="song-title"
                      className="input"
                      value={song.title}
                      onChange={(e) => setSong({ ...song, title: e.target.value })}
                      required
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="song-artist">Artist / Author</label>
                    <input
                      id="song-artist"
                      className="input"
                      value={song.artist}
                      onChange={(e) => setSong({ ...song, artist: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="song-key">Key</label>
                    <input
                      id="song-key"
                      className="input"
                      value={song.key}
                      onChange={(e) => setSong({ ...song, key: e.target.value })}
                      placeholder="e.g. G, D, Bb"
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="song-tempo">Tempo (BPM)</label>
                    <input
                      id="song-tempo"
                      className="input"
                      value={song.tempo}
                      onChange={(e) => setSong({ ...song, tempo: e.target.value })}
                      placeholder="e.g. 72"
                    />
                  </div>
                </div>

                <div className="form-grid">
                  <div className="field">
                    <label htmlFor="song-copyright">Copyright / Licence</label>
                    <input
                      id="song-copyright"
                      className="input"
                      value={song.copyright}
                      onChange={(e) => setSong({ ...song, copyright: e.target.value })}
                      placeholder="Public Domain or CCLI info"
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="song-alt-titles">Alternate Titles (one per line, searchable)</label>
                    <textarea
                      id="song-alt-titles"
                      className="textarea"
                      style={{ minHeight: 54 }}
                      value={altTitlesText}
                      onChange={(e) => setAltTitlesText(e.target.value)}
                      placeholder="e.g. Tamil title, Malayalam title, Hindi title"
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="song-notes">Private Operator Notes (hidden from projector)</label>
                    <textarea
                      id="song-notes"
                      className="textarea"
                      style={{ minHeight: 54 }}
                      value={song.notes}
                      onChange={(e) => setSong({ ...song, notes: e.target.value })}
                    />
                  </div>
                </div>

                {/* Section Arrangement Order */}
                <div className="field">
                  <label htmlFor="song-order">
                    Section Order / Arrangement (space-separated fixed IDs)
                  </label>
                  <div className="row-wrap">
                    <input
                      id="song-order"
                      className="input"
                      style={{ flex: 1, fontFamily: 'ui-monospace, monospace' }}
                      value={orderText}
                      onChange={(e) => setOrderText(e.target.value)}
                      placeholder="v1 c1 v2 c1 b1 c1"
                    />
                    {song.sections.map((sec) => (
                      <button
                        key={sec.id}
                        type="button"
                        className="order-chip"
                        onClick={() =>
                          setOrderText((prev) => (prev.trim() ? `${prev.trim()} ${sec.id}` : sec.id))
                        }
                        title={`Append ${sec.label} (${sec.id})`}
                      >
                        + {sec.id}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Active Language Switcher for editing linked translations */}
              <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
                <div className="row-wrap">
                  <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-secondary)' }}>
                    Editing Language:
                  </span>
                  {languages.map((lang) => {
                    const hasSome = song.sections.some((s) => (s.lyricsByLang[lang.code] || '').trim());
                    return (
                      <button
                        key={lang.code}
                        type="button"
                        className={`playlist-tab ${activeLang === lang.code ? 'active' : ''}`}
                        onClick={() => setActiveLang(lang.code)}
                      >
                        {lang.label} ({lang.code}) {hasSome ? '•' : ''}
                      </button>
                    );
                  })}
                </div>
                <button type="button" className="btn-secondary" onClick={handleAddSection}>
                  <Plus size={13} />
                  <span>Add Section</span>
                </button>
              </div>

              {/* Sections list */}
              {song.sections.map((sec, idx) => (
                <div key={sec.id} className="section-editor-card">
                  <div className="section-editor-toolbar">
                    <div className="row-wrap">
                      <span
                        style={{
                          padding: '2px 7px',
                          borderRadius: 4,
                          background: 'var(--bg-elevated)',
                          fontSize: 11,
                          fontFamily: 'ui-monospace, monospace',
                          color: 'var(--accent)',
                          fontWeight: 700,
                        }}
                        title="Fixed section ID linking all languages together"
                      >
                        id={sec.id}
                      </span>

                      <select
                        className="select"
                        style={{ padding: '4px 8px' }}
                        value={sec.type}
                        onChange={(e) => {
                          const newType = e.target.value as SectionType;
                          updateSection(idx, { type: newType });
                        }}
                        aria-label={`Section type for ${sec.id}`}
                      >
                        {SECTION_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>

                      <input
                        className="input"
                        style={{ width: 150, padding: '4px 8px' }}
                        value={sec.label}
                        onChange={(e) => updateSection(idx, { label: e.target.value })}
                        placeholder="Label"
                        aria-label={`Label for ${sec.id}`}
                      />
                    </div>

                    <div className="row-wrap" style={{ gap: 4 }}>
                      <button
                        type="button"
                        className="btn-icon"
                        disabled={idx === 0}
                        title="Move section up"
                        onClick={() => applySongUpdate(moveSection(getSongWithCurrentOrder(song), idx, -1))}
                      >
                        <ArrowUp size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn-icon"
                        disabled={idx === song.sections.length - 1}
                        title="Move section down"
                        onClick={() => applySongUpdate(moveSection(getSongWithCurrentOrder(song), idx, 1))}
                      >
                        <ArrowDown size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ height: 26, padding: '0 7px', fontSize: 11 }}
                        title="Split section at cursor line (or middle if cursor is on line 1)"
                        onClick={() => handleSplitSection(idx)}
                      >
                        <Scissors size={12} />
                        <span>Split</span>
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ height: 26, padding: '0 7px', fontSize: 11 }}
                        disabled={idx === song.sections.length - 1}
                        title="Merge with next section"
                        onClick={() => applySongUpdate(mergeSectionWithNext(getSongWithCurrentOrder(song), idx))}
                      >
                        <Merge size={12} />
                        <span>Merge</span>
                      </button>
                      <button
                        type="button"
                        className="btn-icon"
                        title="Duplicate section"
                        onClick={() => applySongUpdate(duplicateSection(getSongWithCurrentOrder(song), idx))}
                      >
                        <Copy size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn-icon"
                        disabled={song.sections.length <= 1}
                        title="Delete section"
                        onClick={() => applySongUpdate(deleteSection(getSongWithCurrentOrder(song), idx))}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>

                  <textarea
                    className="textarea"
                    style={{ minHeight: 86 }}
                    value={sec.lyricsByLang[activeLang] || ''}
                    onChange={(e) => updateSectionLyrics(idx, activeLang, e.target.value)}
                    onSelect={(e) => {
                      const target = e.currentTarget;
                      const beforeCursor = target.value.slice(0, target.selectionStart);
                      const lineNum = beforeCursor.split('\n').length - 1;
                      setCursorLineByKey((prev) => ({
                        ...prev,
                        [`${sec.id}:${activeLang}`]: lineNum,
                      }));
                    }}
                    placeholder={`Enter ${activeLang.toUpperCase()} lyrics for ${sec.label} (linked to id=${sec.id}). Inline chords like [G] or [Am7] supported.`}
                  />
                </div>
              ))}
            </div>

            <div className="modal-footer">
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                {song.sections.length} section{song.sections.length !== 1 ? 's' : ''} · File:{' '}
                <code>{isNew ? `${slugifySongId(song.title || 'song')}.cho` : song.filename}</code>
              </div>
              <div className="row-wrap">
                <button type="button" className="btn-secondary" onClick={onClose}>
                  Cancel
                </button>
                <button type="submit" className="btn-accent" disabled={saving}>
                  {saving ? 'Saving…' : isNew ? 'Save Song' : 'Save Changes'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
