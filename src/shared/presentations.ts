import type { TransitionSettings } from './transitions';

export type PresentationSourceKind = 'native' | 'pptx' | 'odp' | 'pdf';

export interface PresentationSlide {
  id: string;
  title: string;
  body: string;
  notes?: string;
  /** Optional safe cdmedia:// URL or embedded background hex color */
  backgroundColor?: string;
  backgroundMediaUrl?: string | null;
  textColor?: string;
  /** Per-slide override for showing on livestream/lower-third output */
  showOnStream?: boolean;
  /** Optional per-slide transition override */
  transition?: TransitionSettings | null;
  /** For PDF slides, 1-indexed page number */
  pdfPageNumber?: number;
}

export interface PresentationDeck {
  id: string;
  title: string;
  notes: string;
  sourceKind: PresentationSourceKind;
  /** Optional safe filename inside library presentations/ folder for original PDF */
  sourceFilename?: string | null;
  loopSlides: boolean;
  /** Auto-advance interval in seconds (0 = manual only) */
  autoAdvanceSec: number;
  /** Whole-deck default for showing on livestream output */
  showOnStream: boolean;
  transition?: TransitionSettings | null;
  slides: PresentationSlide[];
  createdAt: string;
  updatedAt: string;
}

export interface PresentationTemplate {
  id: string;
  name: string;
  description: string;
  slides: Array<{
    title: string;
    body: string;
    backgroundColor: string;
    textColor: string;
  }>;
}

export const BUILT_IN_PRESENTATION_TEMPLATES: PresentationTemplate[] = [
  {
    id: 'tpl-welcome',
    name: 'Sunday Welcome Pack',
    description: 'Welcome slide, announcements, and closing blessing',
    slides: [
      {
        title: 'Welcome to Worship',
        body: 'We are glad you are here today.\nPlease silence your phones during the service.',
        backgroundColor: '#141B2D',
        textColor: '#FDF7E8',
      },
      {
        title: 'Announcements',
        body: '• Midweek Prayer — Wednesday 7:00 PM\n• Youth Fellowship — Friday 6:30 PM\n• Sunday Service — 9:30 AM',
        backgroundColor: '#1A2421',
        textColor: '#FDF7E8',
      },
      {
        title: 'May the Lord Bless You',
        body: 'Thank you for worshiping with us.\nHave a blessed week ahead!',
        backgroundColor: '#23192D',
        textColor: '#FDF7E8',
      },
    ],
  },
  {
    id: 'tpl-sermon',
    name: 'Sermon Outline',
    description: 'Title slide plus three main talking points',
    slides: [
      {
        title: 'Sermon Title',
        body: 'Scripture Reference\nSpeaker Name',
        backgroundColor: '#1C1917',
        textColor: '#FCDF50',
      },
      {
        title: 'Point 1',
        body: 'Write your first main point and supporting verse here.',
        backgroundColor: '#1E1E22',
        textColor: '#FDF7E8',
      },
      {
        title: 'Point 2',
        body: 'Write your second main point and application here.',
        backgroundColor: '#1E1E22',
        textColor: '#FDF7E8',
      },
      {
        title: 'Point 3',
        body: 'Write your third main point and takeaway here.',
        backgroundColor: '#1E1E22',
        textColor: '#FDF7E8',
      },
    ],
  },
  {
    id: 'tpl-offering',
    name: 'Tithes & Offering',
    description: 'Clean offering prompt with verse',
    slides: [
      {
        title: 'Tithes & Offering',
        body: '“Each of you should give what you have decided in your heart to give.”\n2 Corinthians 9:7',
        backgroundColor: '#162229',
        textColor: '#FDF7E8',
      },
    ],
  },
  {
    id: 'tpl-blank',
    name: 'Blank Deck',
    description: 'Single clean slide ready to customize',
    slides: [
      {
        title: 'New Slide',
        body: '',
        backgroundColor: '#0D0D10',
        textColor: '#FDF7E8',
      },
    ],
  },
];

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function asSafeHex(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed) || /^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    return trimmed;
  }
  return fallback;
}

export function slugifyPresentationId(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned || `deck-${Date.now().toString(36)}`;
}

export function createPresentationFromTemplate(
  template: PresentationTemplate,
  titleOverride?: string,
): PresentationDeck {
  const now = new Date().toISOString();
  const title = (titleOverride ?? template.name).trim() || 'Untitled Presentation';
  const id = `${slugifyPresentationId(title)}-${Date.now().toString(36).slice(-4)}`;
  return {
    id,
    title,
    notes: '',
    sourceKind: 'native',
    sourceFilename: null,
    loopSlides: false,
    autoAdvanceSec: 0,
    showOnStream: false,
    transition: null,
    slides: template.slides.map((s, idx) => ({
      id: `s-${idx + 1}-${Math.random().toString(36).slice(2, 6)}`,
      title: s.title,
      body: s.body,
      notes: '',
      backgroundColor: s.backgroundColor,
      textColor: s.textColor,
      showOnStream: undefined,
      transition: null,
    })),
    createdAt: now,
    updatedAt: now,
  };
}

export function validatePresentationSlide(raw: unknown, idx: number): PresentationSlide {
  if (!isRecord(raw)) {
    throw new Error(`Slide ${idx + 1} must be an object.`);
  }
  const idRaw = typeof raw.id === 'string' ? raw.id.trim().replace(/[^a-zA-Z0-9_-]/g, '') : '';
  const id = idRaw.slice(0, 64) || `s-${idx + 1}`;
  const title = typeof raw.title === 'string' ? raw.title.slice(0, 300) : '';
  const body = typeof raw.body === 'string' ? raw.body.slice(0, 12000) : '';
  const notes = typeof raw.notes === 'string' ? raw.notes.slice(0, 5000) : '';
  const backgroundColor = asSafeHex(raw.backgroundColor, '#0D0D10');
  const textColor = asSafeHex(raw.textColor, '#FDF7E8');
  const backgroundMediaUrl =
    typeof raw.backgroundMediaUrl === 'string' && raw.backgroundMediaUrl.startsWith('cdmedia://')
      ? raw.backgroundMediaUrl.slice(0, 300)
      : null;
  const showOnStream = typeof raw.showOnStream === 'boolean' ? raw.showOnStream : undefined;
  const pdfPageNumber =
    typeof raw.pdfPageNumber === 'number' && Number.isInteger(raw.pdfPageNumber) && raw.pdfPageNumber >= 1
      ? raw.pdfPageNumber
      : undefined;

  return {
    id,
    title,
    body,
    notes,
    backgroundColor,
    backgroundMediaUrl,
    textColor,
    ...(showOnStream !== undefined ? { showOnStream } : {}),
    ...(pdfPageNumber !== undefined ? { pdfPageNumber } : {}),
  };
}

export function validatePresentationDeck(raw: unknown): PresentationDeck {
  if (!isRecord(raw)) {
    throw new Error('Presentation deck must be an object.');
  }
  const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 200) : '';
  if (!title) {
    throw new Error('Presentation title is required.');
  }
  const idRaw = typeof raw.id === 'string' ? raw.id.trim().replace(/[^a-zA-Z0-9_-]/g, '') : '';
  const id = idRaw.slice(0, 80) || slugifyPresentationId(title);
  const sourceKindRaw = typeof raw.sourceKind === 'string' ? raw.sourceKind : 'native';
  const sourceKind: PresentationSourceKind =
    sourceKindRaw === 'pptx' || sourceKindRaw === 'odp' || sourceKindRaw === 'pdf'
      ? sourceKindRaw
      : 'native';
  const sourceFilename =
    typeof raw.sourceFilename === 'string' &&
    raw.sourceFilename.trim() &&
    !raw.sourceFilename.includes('/') &&
    !raw.sourceFilename.includes('\\') &&
    !raw.sourceFilename.includes('..')
      ? raw.sourceFilename.trim().slice(0, 160)
      : null;
  const rawSlides = Array.isArray(raw.slides) ? raw.slides : [];
  if (rawSlides.length === 0) {
    throw new Error('A presentation must contain at least one slide.');
  }
  if (rawSlides.length > 500) {
    throw new Error('Presentation cannot exceed 500 slides.');
  }
  const slides = rawSlides.map((s, idx) => validatePresentationSlide(s, idx));
  const autoAdvanceSec =
    typeof raw.autoAdvanceSec === 'number' && Number.isFinite(raw.autoAdvanceSec)
      ? Math.max(0, Math.min(3600, Math.round(raw.autoAdvanceSec)))
      : 0;
  const now = new Date().toISOString();
  return {
    id,
    title,
    notes: typeof raw.notes === 'string' ? raw.notes.slice(0, 10000) : '',
    sourceKind,
    sourceFilename,
    loopSlides: raw.loopSlides === true,
    autoAdvanceSec,
    showOnStream: raw.showOnStream === true,
    transition: null,
    slides,
    createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt.slice(0, 64) : now,
    updatedAt: now,
  };
}

export function validatePresentationsFile(raw: unknown): PresentationDeck[] {
  if (!Array.isArray(raw)) return [];
  const out: PresentationDeck[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    try {
      const deck = validatePresentationDeck(item);
      if (!seen.has(deck.id)) {
        seen.add(deck.id);
        out.push(deck);
      }
    } catch {
      // Skip invalid entries safely
    }
  }
  return out;
}

export function shouldShowPresentationSlideOnStream(
  deck: Pick<PresentationDeck, 'showOnStream'>,
  slide: Pick<PresentationSlide, 'showOnStream'>,
): boolean {
  if (typeof slide.showOnStream === 'boolean') return slide.showOnStream;
  return deck.showOnStream;
}

export function getNextPresentationSlideIndex(
  currentIndex: number,
  totalSlides: number,
  loopSlides: boolean,
): number | null {
  if (totalSlides <= 0) return null;
  if (currentIndex + 1 < totalSlides) return currentIndex + 1;
  return loopSlides ? 0 : null;
}

export interface ProPresenterImportPreview {
  sourceName: string;
  format: 'pro6-xml' | 'pro-json' | 'pro-bundle' | 'pro-binary';
  songs: Array<{
    title: string;
    artist: string;
    copyright: string;
    slideCount: number;
    deduplicatedCount: number;
    sections: Array<{
      id: string;
      type: 'verse' | 'chorus' | 'prechorus' | 'bridge' | 'tag' | 'intro' | 'outro';
      label: string;
      lyrics: string;
    }>;
  }>;
  warnings: string[];
}

export interface ExternalToolsStatus {
  libreOfficeInstalled: boolean;
  libreOfficePath: string | null;
  ffmpegInstalled: boolean;
  ffmpegPath: string | null;
  checkedAt: string;
}
