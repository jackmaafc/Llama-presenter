import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, X } from 'lucide-react';
import {
  BIBLE_BOOKS,
  formatBibleRefLabel,
  type BibleBookMeta,
  type BibleTranslation,
  type BibleTranslationSummary,
} from '@shared/bible';
import { getApi } from '../utils/api';

interface BibleBrowseModalProps {
  translation: BibleTranslationSummary | null;
  onClose: () => void;
  onSelectPassage: (reference: string) => void;
}

export const BibleBrowseModal: React.FC<BibleBrowseModalProps> = ({
  translation,
  onClose,
  onSelectPassage,
}) => {
  const [testament, setTestament] = useState<'ALL' | 'OT' | 'NT'>('ALL');
  const [selectedBookCode, setSelectedBookCode] = useState<string>('JHN');
  const [selectedChapter, setSelectedChapter] = useState<number>(3);
  const [startVerse, setStartVerse] = useState<number | null>(null);
  const [endVerse, setEndVerse] = useState<number | null>(null);
  const [loadedBible, setLoadedBible] = useState<BibleTranslation | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!translation) {
      setLoadedBible(null);
      return;
    }
    let mounted = true;
    setLoading(true);
    void getApi()
      .getBible(translation.id)
      .then((res) => {
        if (!mounted) return;
        if (res.ok && res.data) {
          setLoadedBible(res.data);
          // Default to first available book if JHN isn't in a snippet
          const hasCurrent = res.data.books.some((b) => b.code === selectedBookCode);
          if (!hasCurrent && res.data.books.length > 0) {
            const firstBook = res.data.books[0];
            setSelectedBookCode(firstBook.code);
            const firstChap = Number(Object.keys(firstBook.chapters).sort((a, b) => Number(a) - Number(b))[0] || 1);
            setSelectedChapter(firstChap);
          }
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [translation?.id]);

  const availableBookSet = useMemo(() => {
    return new Set(translation?.availableBooks ?? []);
  }, [translation]);

  const visibleBooks = useMemo(() => {
    return BIBLE_BOOKS.filter((b) => testament === 'ALL' || b.testament === testament);
  }, [testament]);

  const selectedBookMeta: BibleBookMeta =
    BIBLE_BOOKS.find((b) => b.code === selectedBookCode) || BIBLE_BOOKS[42];

  const loadedBook = useMemo(() => {
    return loadedBible?.books.find((b) => b.code === selectedBookCode) || null;
  }, [loadedBible, selectedBookCode]);

  const availableChapters = useMemo(() => {
    if (!loadedBook) return [];
    return Object.keys(loadedBook.chapters)
      .map((k) => Number(k))
      .filter((n) => Number.isInteger(n))
      .sort((a, b) => a - b);
  }, [loadedBook]);

  const chapterVerses = useMemo(() => {
    if (!loadedBook) return [];
    const map = loadedBook.chapters[String(selectedChapter)] || {};
    return Object.keys(map)
      .map((k) => Number(k))
      .filter((n) => Number.isInteger(n))
      .sort((a, b) => a - b);
  }, [loadedBook, selectedChapter]);

  const handlePickBook = (book: BibleBookMeta) => {
    setSelectedBookCode(book.code);
    setStartVerse(null);
    setEndVerse(null);
    const match = loadedBible?.books.find((b) => b.code === book.code);
    if (match) {
      const chaps = Object.keys(match.chapters).map(Number).sort((a, b) => a - b);
      setSelectedChapter(chaps[0] || 1);
    } else {
      setSelectedChapter(1);
    }
  };

  const handlePickChapter = (chapNum: number) => {
    setSelectedChapter(chapNum);
    setStartVerse(null);
    setEndVerse(null);
  };

  const handlePickVerse = (vNum: number) => {
    if (startVerse === null) {
      setStartVerse(vNum);
      setEndVerse(vNum);
      return;
    }
    if (endVerse !== null && startVerse === endVerse) {
      if (vNum < startVerse) {
        setStartVerse(vNum);
      } else {
        setEndVerse(vNum);
      }
      return;
    }
    setStartVerse(vNum);
    setEndVerse(vNum);
  };

  const selectedRefPreview =
    startVerse !== null
      ? formatBibleRefLabel(selectedBookMeta.name, selectedChapter, startVerse, endVerse ?? startVerse)
      : formatBibleRefLabel(selectedBookMeta.name, selectedChapter);

  const handleAdd = () => {
    onSelectPassage(selectedRefPreview);
    onClose();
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
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Browse Bible">
      <div className="modal-dialog bible-browse-modal">
        <div className="modal-header">
          <div className="row-wrap">
            <BookOpen size={17} color="var(--accent)" />
            <h2 className="modal-title">Browse Bible</h2>
            {translation && (
              <span className="brand-badge">
                {translation.abbreviation} · {translation.isSample ? 'Starter Sample' : `${translation.bookCount} books`}
              </span>
            )}
          </div>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body bible-browse-body">
          {/* Column 1: Books */}
          <div className="browse-col">
            <div className="browse-col-head">
              <span>Books</span>
              <div className="row-wrap" style={{ gap: 3 }}>
                {(['ALL', 'OT', 'NT'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    className={`browse-filter-pill ${testament === t ? 'active' : ''}`}
                    onClick={() => setTestament(t)}
                  >
                    {t === 'ALL' ? 'All' : t}
                  </button>
                ))}
              </div>
            </div>
            <div className="browse-books-list">
              {visibleBooks.map((book) => {
                const isAvailable = availableBookSet.has(book.code);
                const isSelected = book.code === selectedBookCode;
                return (
                  <button
                    key={book.code}
                    type="button"
                    className={`browse-book-item ${isSelected ? 'active' : ''} ${!isAvailable ? 'unavailable' : ''}`}
                    onClick={() => handlePickBook(book)}
                    title={
                      isAvailable
                        ? `${book.name} (${book.testament})`
                        : `${book.name} is not in this starter sample — import a full Bible file to unlock all chapters.`
                    }
                  >
                    <span>{book.name}</span>
                    {!isAvailable && <span className="browse-na-dot">N/A</span>}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Column 2: Chapters */}
          <div className="browse-col">
            <div className="browse-col-head">
              <span>{selectedBookMeta.name} — Chapters</span>
              {availableChapters.length > 0 && (
                <button
                  type="button"
                  className="browse-filter-pill active"
                  onClick={() => {
                    setStartVerse(null);
                    setEndVerse(null);
                  }}
                  title="Select the whole chapter"
                >
                  Whole Chapter
                </button>
              )}
            </div>
            <div className="browse-grid">
              {loading ? (
                <div className="browse-empty">Loading chapters…</div>
              ) : availableChapters.length === 0 ? (
                <div className="browse-empty">
                  This book is not included in <strong>{translation?.name || 'this sample'}</strong>.
                  <br />
                  Import a full Zefania, OSIS, OpenSong, or USFM Bible file to browse all 66 books.
                </div>
              ) : (
                availableChapters.map((ch) => (
                  <button
                    key={ch}
                    type="button"
                    className={`browse-num-cell ${ch === selectedChapter ? 'active' : ''}`}
                    onClick={() => handlePickChapter(ch)}
                  >
                    {ch}
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Column 3: Verses */}
          <div className="browse-col">
            <div className="browse-col-head">
              <span>Verses (tap start &amp; end)</span>
            </div>
            <div className="browse-grid">
              {chapterVerses.length === 0 ? (
                <div className="browse-empty">Select an available chapter to see verses.</div>
              ) : (
                chapterVerses.map((v) => {
                  const inRange =
                    startVerse !== null &&
                    endVerse !== null &&
                    v >= startVerse &&
                    v <= endVerse;
                  return (
                    <button
                      key={v}
                      type="button"
                      className={`browse-num-cell ${inRange ? 'active' : ''}`}
                      onClick={() => handlePickVerse(v)}
                    >
                      {v}
                    </button>
                  );
                })
              )}
            </div>
            {startVerse !== null && loadedBook && (
              <div className="browse-verse-preview">
                <strong>{selectedRefPreview}</strong>
                <span>{loadedBook.chapters[String(selectedChapter)]?.[String(startVerse)] || ''}</span>
              </div>
            )}
          </div>
        </div>

        <div className="modal-footer">
          <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
            Selected: <strong style={{ color: 'var(--accent)' }}>{selectedRefPreview}</strong>
          </span>
          <div className="row-wrap">
            <button type="button" className="btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="btn-accent"
              disabled={chapterVerses.length === 0}
              onClick={handleAdd}
            >
              Add to Scripture
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
