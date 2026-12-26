import React, { useState } from 'react';
import { CheckCircle2, FileUp, X } from 'lucide-react';
import type { ProPresenterImportPreview } from '@shared/presentations';
import { slugifySongId } from '@shared/chordpro';
import type { Song } from '@shared/types';
import { getApi } from '../utils/api';

interface ProPresenterImportModalProps {
  onClose: () => void;
  onImportSongs: (songs: Song[]) => Promise<void>;
}

export const ProPresenterImportModal: React.FC<ProPresenterImportModalProps> = ({
  onClose,
  onImportSongs,
}) => {
  const [preview, setPreview] = useState<ProPresenterImportPreview | null>(null);
  const [selected, setSelected] = useState<Record<number, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleChooseFile = async () => {
    setError(null);
    setBusy(true);
    try {
      const res = await getApi().previewProPresenterDialog();
      if (!res.ok) {
        setError(res.error || 'Could not read ProPresenter file.');
        return;
      }
      if (!res.data) return;
      setPreview(res.data);
      const sel: Record<number, boolean> = {};
      res.data.songs.forEach((_s, idx) => {
        sel[idx] = true;
      });
      setSelected(sel);
    } finally {
      setBusy(false);
    }
  };

  const handleCommit = async () => {
    if (!preview) return;
    const songsToAdd: Song[] = [];
    preview.songs.forEach((ps, idx) => {
      if (!selected[idx]) return;
      const now = new Date().toISOString();
      const id = `${slugifySongId(ps.title)}-${Date.now().toString(36).slice(-4)}-${idx}`;
      songsToAdd.push({
        id,
        filename: `${id}.cho`,
        title: ps.title,
        altTitles: [],
        artist: ps.artist,
        copyright: ps.copyright,
        key: '',
        tempo: '',
        sectionOrder: ps.sections.map((s) => s.id),
        notes: `Imported from ${preview.sourceName} (${preview.format})`,
        primaryLang: 'en',
        sections: ps.sections.map((s) => ({
          id: s.id,
          type: s.type,
          label: s.label,
          defaultLang: 'en',
          lyricsByLang: { en: s.lyrics },
        })),
        updatedAt: now,
      });
    });
    if (songsToAdd.length === 0) return;
    setBusy(true);
    try {
      await onImportSongs(songsToAdd);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Import from ProPresenter">
      <div className="modal-dialog wide">
        <div className="modal-header">
          <h2 className="modal-title">Import from ProPresenter (.pro / .pro6 / .proBundle)</h2>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div className="modal-body">
          <div className="card-box">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                Extracts song lyrics &amp; metadata and automatically deduplicates repeated lyric slides.
                Themes, media, Looks, Props, and Actions are not imported.
              </span>
              <button type="button" className="btn-accent" onClick={() => void handleChooseFile()} disabled={busy}>
                <FileUp size={14} />
                <span>{busy ? 'Reading…' : 'Choose File…'}</span>
              </button>
            </div>
            {error && <div className="inline-error">{error}</div>}
          </div>

          {preview && (
            <>
              <div className="card-box">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong>{preview.sourceName}</strong>
                  <span style={{ fontSize: 11, color: 'var(--accent)' }}>
                    Format: {preview.format} · {preview.songs.length} song(s) found
                  </span>
                </div>
                {preview.warnings.map((w, i) => (
                  <div key={i} style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                    • {w}
                  </div>
                ))}
              </div>

              {preview.songs.map((song, idx) => (
                <div key={idx} className="card-box" style={{ gap: 6 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(selected[idx])}
                      onChange={(e) => setSelected((prev) => ({ ...prev, [idx]: e.target.checked }))}
                    />
                    <strong>{song.title}</strong>
                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      {song.sections.length} unique sections (from {song.slideCount} slides
                      {song.deduplicatedCount > 0 ? `, ${song.deduplicatedCount} duplicate(s) removed` : ''})
                    </span>
                  </label>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: 6 }}>
                    {song.sections.slice(0, 6).map((sec) => (
                      <div
                        key={sec.id}
                        style={{
                          padding: 8,
                          borderRadius: 6,
                          background: '#151515',
                          border: '1px solid var(--border-subtle)',
                          fontSize: 11.5,
                        }}
                      >
                        <div style={{ color: 'var(--accent)', fontWeight: 700, fontSize: 10.5 }}>{sec.label}</div>
                        <div style={{ whiteSpace: 'pre-wrap', marginTop: 2, color: 'var(--text-secondary)' }}>
                          {sec.lyrics.slice(0, 120)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
        <div className="modal-footer">
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button
            type="button"
            className="btn-accent"
            disabled={!preview || preview.songs.length === 0 || busy}
            onClick={() => void handleCommit()}
          >
            <CheckCircle2 size={14} />
            <span>Add Selected Songs to Library</span>
          </button>
        </div>
      </div>
    </div>
  );
};
