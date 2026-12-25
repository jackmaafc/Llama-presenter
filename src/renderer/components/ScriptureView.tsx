import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ListPlus,
  Merge,
  Plus,
  Search,
  SplitSquareHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatBibleRefLabel,
  type BibleSearchHit,
  type BibleTranslationSummary,
  type BibleVerseCard,
} from '@shared/bible';
import { getLanguageFontStack } from '@shared/defaults';
import type { LanguagePack, LiveState } from '@shared/types';

export interface ScripturePassageBlock {
  id: string;
  reference: string;
  translationId: string;
  translationAbbreviation: string;
  primaryLanguage: string;
  bookCode: string;
  bookName: string;
  chapter: number;
  cards: BibleVerseCard[];
  collapsed: boolean;
}

interface ScriptureViewProps {
  primaryTranslation: BibleTranslationSummary | null;
  languages: LanguagePack[];
  previewLanguages: string[];
  blocks: ScripturePassageBlock[];
  liveState: LiveState;
  searchHits: BibleSearchHit[];
  searchQuery: string;
  searchLastQuery: string;
  searchBusy: boolean;
  onSearchQueryChange: (q: string) => void;
  onRunKeywordSearch: (q: string) => void;
  onAddReference: (refInput: string, overrideTranslationId?: string) => Promise<boolean>;
  onOpenBrowse: () => void;
  onOpenImport: () => void;
  onToggleCollapseAll: () => void;
  onToggleBlockCollapse: (blockId: string) => void;
  onMoveBlock: (blockId: string, direction: -1 | 1) => void;
  onRemoveBlock: (blockId: string) => void;
  onAddBlockToPlaylist: (block: ScripturePassageBlock) => void;
  onVerseCardClick: (block: ScripturePassageBlock, card: BibleVerseCard, flatIndex: number) => void;
  onAddAdjacentVerse: (blockId: string, direction: 'prev' | 'next') => void;
  onJoinWithNext: (blockId: string, cardIndex: number) => void;
  onSplitCard: (blockId: string, cardIndex: number) => void;
  onRemoveVerseCard: (blockId: string, cardIndex: number) => void;
}

export const ScriptureView: React.FC<ScriptureViewProps> = ({
  primaryTranslation,
  languages,
  previewLanguages,
  blocks,
  liveState,
  searchHits,
  searchQuery,
  searchLastQuery,
  searchBusy,
  onSearchQueryChange,
  onRunKeywordSearch,
  onAddReference,
  onOpenBrowse,
  onOpenImport,
  onToggleCollapseAll,
  onToggleBlockCollapse,
  onMoveBlock,
  onRemoveBlock,
  onAddBlockToPlaylist,
  onVerseCardClick,
  onAddAdjacentVerse,
  onJoinWithNext,
  onSplitCard,
  onRemoveVerseCard,
}) => {
  const [refInput, setRefInput] = useState('');
  const [refBusy, setRefBusy] = useState(false);
  const [showSearchPanel, setShowSearchPanel] = useState(false);

  const allCollapsed = blocks.length > 0 && blocks.every((b) => b.collapsed);

  const handleSubmitRef = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = refInput.trim();
    if (!cleaned || refBusy) return;
    setRefBusy(true);
    try {
      const ok = await onAddReference(cleaned);
      if (ok) setRefInput('');
    } finally {
      setRefBusy(false);
    }
  };

  const handleSubmitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      onRunKeywordSearch(searchQuery.trim());
    }
  };

  return (
    <main className="scripture-pane">
      {/* Top Scripture Toolbar */}
      <div className="scripture-toolbar">
        <form className="scripture-ref-form" onSubmit={(e) => void handleSubmitRef(e)}>
          <BookOpen size={15} color="var(--accent)" style={{ flexShrink: 0 }} />
          <input
            type="text"
            className="input scripture-ref-input"
            value={refInput}
            onChange={(e) => setRefInput(e.target.value)}
            placeholder="Type reference (e.g. John 3:16, Ps 23, Rom 8:28-39)…"
            aria-label="Bible reference input"
          />
          <button type="submit" className="btn-accent" disabled={!refInput.trim() || refBusy || !primaryTranslation}>
            <Plus size={14} />
            <span>Add</span>
          </button>
        </form>

        <div className="row-wrap" style={{ gap: 6 }}>
          <button
            type="button"
            className="btn-secondary"
            onClick={onOpenBrowse}
            disabled={!primaryTranslation}
            title="Browse books, chapters, and verses (Ctrl+F)"
          >
            <BookOpen size={13} />
            <span>Browse (Ctrl+F)</span>
          </button>

          <button
            type="button"
            className={`btn-secondary ${showSearchPanel ? 'active-pill' : ''}`}
            onClick={() => setShowSearchPanel((prev) => !prev)}
            title="Search inside installed Bible text across English, Tamil, Malayalam, and Hindi"
          >
            <Search size={13} />
            <span>Keyword Search</span>
          </button>

          <button
            type="button"
            className="btn-secondary"
            onClick={onToggleCollapseAll}
            disabled={blocks.length === 0}
          >
            <span>{allCollapsed ? 'Expand all' : 'Collapse all'}</span>
          </button>
        </div>
      </div>

      {/* Helpful sample label if using starter sample */}
      {primaryTranslation?.isSample && (
        <div className="scripture-sample-banner">
          <span>
            Using <strong>{primaryTranslation.name}</strong> — contains selected public-domain starter passages only.
          </span>
          <button type="button" className="btn-secondary" style={{ height: 24, fontSize: 11 }} onClick={onOpenImport}>
            Import full Bible…
          </button>
        </div>
      )}

      {/* Collapsible Inline Keyword Search Panel */}
      {showSearchPanel && (
        <section className="scripture-search-panel">
          <form className="row-wrap" style={{ gap: 8 }} onSubmit={handleSubmitSearch}>
            <div className="search-input-row" style={{ flex: 1, minWidth: 220 }}>
              <Search size={13} className="search-icon" />
              <input
                type="text"
                className="search-input"
                value={searchQuery}
                onChange={(e) => onSearchQueryChange(e.target.value)}
                placeholder="Search words in English, தமிழ், മലയാളം, हिन्दी…"
                aria-label="Search Bible keyword"
              />
              {searchQuery && (
                <button
                  type="button"
                  className="search-clear-btn"
                  onClick={() => onSearchQueryChange('')}
                  aria-label="Clear Bible search"
                >
                  <X size={13} />
                </button>
              )}
            </div>
            <button type="submit" className="btn-accent" disabled={!searchQuery.trim() || searchBusy}>
              {searchBusy ? 'Searching…' : 'Search'}
            </button>
            <button type="button" className="btn-icon" onClick={() => setShowSearchPanel(false)} aria-label="Close keyword search">
              <X size={15} />
            </button>
          </form>

          {searchQuery.trim() && (searchBusy || searchLastQuery === searchQuery.trim()) && (
            <div className="scripture-search-results">
              {searchBusy ? (
                <div className="browse-empty">Searching installed Bibles…</div>
              ) : searchHits.length === 0 ? (
                <div className="browse-empty">No verses matched &ldquo;{searchLastQuery}&rdquo;.</div>
              ) : (
                searchHits.map((hit, idx) => (
                  <button
                    key={`${hit.translationId}-${hit.bookCode}-${hit.chapter}-${hit.verse}-${idx}`}
                    type="button"
                    className="scripture-hit-row"
                    onClick={() => void onAddReference(hit.reference, hit.translationId)}
                    title={`Click to add ${hit.reference} (${hit.translationAbbreviation}) to your Scripture workspace`}
                  >
                    <div className="row-wrap" style={{ gap: 6 }}>
                      <strong style={{ color: 'var(--accent)', fontSize: 12 }}>{hit.reference}</strong>
                      <span className="lang-chip">{hit.translationAbbreviation}</span>
                      <span className="lang-chip">{hit.language.toUpperCase()}</span>
                    </div>
                    <span
                      className="scripture-hit-text"
                      style={{ fontFamily: getLanguageFontStack(languages, hit.language) }}
                    >
                      {hit.text}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </section>
      )}

      {/* Prepared Passage Blocks */}
      <div className="scripture-blocks-scroll">
        {blocks.length === 0 ? (
          <div className="empty-state">
            <BookOpen size={36} color="#555" />
            <h2 style={{ margin: 0, fontSize: 18 }}>Prepare Scripture passages</h2>
            <p style={{ margin: 0, maxWidth: 420, fontSize: 12.5 }}>
              Type a reference above (like <strong>John 3:16</strong>, <strong>Psalm 23</strong>, or{' '}
              <strong>Romans 8:28-39</strong>), press <strong>Browse (Ctrl+F)</strong>, or use{' '}
              <strong>Keyword Search</strong> to add verses.
            </p>
            <div className="row-wrap" style={{ marginTop: 6 }}>
              <button type="button" className="btn-accent" onClick={() => void onAddReference('John 3:16')}>
                Add John 3:16
              </button>
              <button type="button" className="btn-secondary" onClick={() => void onAddReference('Psalm 23')}>
                Add Psalm 23
              </button>
              <button type="button" className="btn-secondary" onClick={onOpenBrowse}>
                Browse Bible
              </button>
            </div>
          </div>
        ) : (
          blocks.map((block, bIdx) => {
            const isBlockLive =
              !liveState.cleared && liveState.songId === `scripture:${block.id}`;

            return (
              <section key={block.id} className={`passage-block ${isBlockLive ? 'is-live' : ''}`}>
                <div className="passage-block-header">
                  <button
                    type="button"
                    className="passage-collapse-btn"
                    onClick={() => onToggleBlockCollapse(block.id)}
                    aria-expanded={!block.collapsed}
                  >
                    {block.collapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
                    <span className="passage-title">{block.reference}</span>
                    <span className="bible-abbr-badge">{block.translationAbbreviation}</span>
                    <span className="count-badge">{block.cards.length} slide{block.cards.length === 1 ? '' : 's'}</span>
                  </button>

                  <div className="row-wrap" style={{ gap: 4 }}>
                    <button
                      type="button"
                      className="btn-icon"
                      disabled={bIdx === 0}
                      title="Move passage up"
                      onClick={() => onMoveBlock(block.id, -1)}
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      type="button"
                      className="btn-icon"
                      disabled={bIdx === blocks.length - 1}
                      title="Move passage down"
                      onClick={() => onMoveBlock(block.id, 1)}
                    >
                      <ArrowDown size={13} />
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ height: 26, fontSize: 11, padding: '0 8px' }}
                      onClick={() => onAddBlockToPlaylist(block)}
                      title="Add this passage to your active playlist"
                    >
                      <ListPlus size={13} />
                      <span>Add to Playlist</span>
                    </button>
                    <button
                      type="button"
                      className="btn-danger"
                      style={{ height: 26, padding: '0 7px' }}
                      title="Remove passage block"
                      onClick={() => onRemoveBlock(block.id)}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>

                {!block.collapsed && (
                  <div className="verse-cards-grid">
                    {/* + Prev verse tile */}
                    <button
                      type="button"
                      className="verse-edge-tile"
                      disabled={(block.cards[0]?.startVerse ?? 1) <= 1}
                      onClick={() => onAddAdjacentVerse(block.id, 'prev')}
                      title="Add the previous verse in this chapter"
                    >
                      <ChevronLeft size={16} />
                      <span>+ Prev verse</span>
                    </button>

                    {block.cards.map((card, cIdx) => {
                      const isCardLive =
                        isBlockLive && liveState.activeSlideIndex === cIdx;
                      const activeLangs = previewLanguages.filter(
                        (code) => (card.textByLang[code] || '').trim().length > 0,
                      );
                      const displayLangs =
                        activeLangs.length > 0
                          ? activeLangs
                          : Object.keys(card.textByLang)
                              .filter((code) => (card.textByLang[code] || '').trim())
                              .slice(0, 1);
                      const isMerged = Boolean(card.parts && card.parts.length > 1);
                      const canJoin =
                        cIdx < block.cards.length - 1 &&
                        block.cards[cIdx + 1].bookCode === card.bookCode &&
                        block.cards[cIdx + 1].chapter === card.chapter;

                      return (
                        <div
                          key={card.key}
                          className={`verse-card ${isCardLive ? 'live' : ''}`}
                        >
                          <button
                            type="button"
                            className="verse-card-click"
                            onClick={() => onVerseCardClick(block, card, cIdx)}
                            title={
                              isCardLive
                                ? 'Click again to clear the live verse'
                                : `Click to project ${card.reference}`
                            }
                          >
                            <div className="verse-card-texts">
                              {displayLangs.map((code, lIdx) => (
                                <div
                                  key={code}
                                  className={`verse-card-line ${lIdx > 0 ? 'secondary' : ''}`}
                                  style={{
                                    fontFamily: getLanguageFontStack(languages, code),
                                  }}
                                >
                                  {displayLangs.length > 1 && (
                                    <span className="verse-lang-tag">{code.toUpperCase()}</span>
                                  )}
                                  <span>{card.textByLang[code]}</span>
                                </div>
                              ))}
                            </div>
                          </button>

                          <div className="verse-card-footer">
                            <span className="slide-card-label">
                              <span>
                                {formatBibleRefLabel(
                                  card.bookName,
                                  card.chapter,
                                  card.startVerse,
                                  card.endVerse,
                                )}
                              </span>
                              {isCardLive && <span className="slide-card-live-tag">LIVE</span>}
                            </span>

                            <div className="verse-card-actions">
                              {canJoin && (
                                <button
                                  type="button"
                                  className="verse-action-btn"
                                  title="Join with next verse on one slide"
                                  onClick={() => onJoinWithNext(block.id, cIdx)}
                                >
                                  <Merge size={11} />
                                  <span>Join</span>
                                </button>
                              )}
                              {isMerged && (
                                <button
                                  type="button"
                                  className="verse-action-btn"
                                  title="Split back into separate verses"
                                  onClick={() => onSplitCard(block.id, cIdx)}
                                >
                                  <SplitSquareHorizontal size={11} />
                                  <span>Split</span>
                                </button>
                              )}
                              <button
                                type="button"
                                className="verse-action-btn danger"
                                title="Remove this verse from passage"
                                onClick={() => onRemoveVerseCard(block.id, cIdx)}
                              >
                                <X size={11} />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}

                    {/* + Next verse tile */}
                    <button
                      type="button"
                      className="verse-edge-tile"
                      onClick={() => onAddAdjacentVerse(block.id, 'next')}
                      title="Add the next verse in this chapter"
                    >
                      <ChevronRight size={16} />
                      <span>+ Next verse</span>
                    </button>
                  </div>
                )}
              </section>
            );
          })
        )}
      </div>
    </main>
  );
};
