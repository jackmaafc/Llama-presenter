import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  FolderCheck,
  Monitor,
  Music2,
  Radio,
  Sparkles,
  X,
} from 'lucide-react';
import { Logo } from './Logo';

interface OnboardingModalProps {
  libraryPath: string;
  onComplete: () => void;
  onOpenDisplay: () => void;
  onOpenQuickImport: () => void;
}

interface TourStep {
  id: string;
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  highlights: Array<{ label: string; detail: string }>;
  tip: string;
}

const TOUR_STEPS: TourStep[] = [
  {
    id: 'welcome',
    title: 'Welcome to ChurchDesk',
    subtitle: 'Your offline-first desktop console for worship lyrics, Scripture, slides, stage timers, and livestream outputs.',
    icon: <Logo size={32} />,
    highlights: [
      { label: 'Top Bar', detail: 'Switch workspaces: Show, Scripture, Decks, Messages, Stage, and Broadcast.' },
      { label: 'Left Rail', detail: 'Choose which languages (English, Tamil, Malayalam, Hindi) show on Audience, Stream, and Stage.' },
      { label: 'Center Console', detail: 'Search songs, edit passages or decks, and click any slide card to send it live.' },
      { label: 'Right Live Rail', detail: 'Monitor the live output preview, blank/clear layers, run Music, Timers, Props, and Actions.' },
    ],
    tip: 'Everything stays on your computer in plain files — no accounts, subscriptions, watermarks, or internet required during service.',
  },
  {
    id: 'songs',
    title: 'Songs, Search & Multi-Language Lyrics',
    subtitle: 'Every song is stored as a readable UTF-8 ChordPro (.cho) file inside your library folder.',
    icon: <Music2 size={26} />,
    highlights: [
      { label: 'Single Search Box', detail: 'Press Ctrl+K to search by title, alternate title, Tamil/Malayalam/Hindi script, or any lyric line.' },
      { label: 'Quick Import & ProPresenter', detail: 'Paste raw lyrics into Import to auto-split sections, or use the upload icon to import .pro / .pro6 / .proBundle files.' },
      { label: 'Synced Translations', detail: 'One click advances all enabled languages together so Tamil, Malayalam, Hindi, and English never drift apart.' },
    ],
    tip: 'Click an active slide card a second time (or press Escape) to clear lyrics while keeping your background media running.',
  },
  {
    id: 'playlists',
    title: 'Service Playlists & Sunday Prep',
    subtitle: 'Build a running order so your whole service is one click away.',
    icon: <FolderCheck size={26} />,
    highlights: [
      { label: 'Playlists Panel', detail: 'Create a playlist for each Sunday service and mix songs with Scripture passages in exact order.' },
      { label: 'Reorder Anytime', detail: 'Use the arrow buttons inside a playlist to move songs up or down if the worship leader changes order.' },
      { label: 'Automatic Backups', detail: 'ChurchDesk creates rolling ZIP backups inside backups/ before imports and after edits.' },
    ],
    tip: 'Switch your library folder or export a portable ZIP anytime from Settings → Library & Backups.',
  },
  {
    id: 'displays',
    title: 'Connecting Projectors & 4+ Screens',
    subtitle: 'Assign physical displays once and control Audience, Stream, and Stage outputs independently.',
    icon: <Monitor size={26} />,
    highlights: [
      { label: 'Display Manager', detail: 'Click Display in the top bar to assign each projector, TV, or livestream window to a connected monitor.' },
      { label: 'Identify & Test Patterns', detail: 'Use Identify Screens to flash screen numbers on every monitor, and Test Patterns to align focus and framing.' },
      { label: 'Instant Blanking', detail: 'Press F1 (Audience), F2 (Stream), or F3 (Stage) to blank a single output without losing your active slide.' },
    ],
    tip: 'No second monitor connected yet? Click Preview on any output in the Display Manager to open a floating test window.',
  },
  {
    id: 'workspaces',
    title: 'Scripture, Decks, Messages & Stage',
    subtitle: 'Beyond songs, each workspace handles one focused part of your service.',
    icon: <BookOpen size={26} />,
    highlights: [
      { label: 'Scripture', detail: 'Type references like John 3:16, browse chapters, search words, or import licensed OSIS/USFM/XML/JSON Bibles.' },
      { label: 'Decks (Presentations)', detail: 'Create announcements or import .pptx, .odp, and .pdf files. Toggle Loop slides or Show on stream per deck or slide.' },
      { label: 'Messages & Stage', detail: 'Send congregation alerts with live clock/timer tokens, run agenda timers, and send private green/red cues to the stage TV.' },
    ],
    tip: 'Use Audience Looks A–D (top bar or Alt+1..4) to jump between Default, Words only, Media only, and Stage Focus instantly.',
  },
  {
    id: 'connect',
    title: 'Musicians, Remote & Livestream',
    subtitle: 'Share chord charts, hand off control, and feed transparent lower thirds to OBS.',
    icon: <Radio size={26} />,
    highlights: [
      { label: 'iPad Chords (Read-Only)', detail: 'Click iPad to start a PIN-protected Wi-Fi server with QR code, local transpose, offline PWA cache, and HTML/PDF export.' },
      { label: 'Phone Remote (Control)', detail: 'Click Remote for a separate PIN-protected mobile controller (slides, blanking, timers, Looks A–D, stage messages).' },
      { label: 'Broadcast & Music', detail: 'Broadcast serves transparent OBS/vMix browser sources (/lower3rd). The Music dock plays fading background audio.' },
    ],
    tip: 'Background Video Maker (Studio) renders original seamless looping videos locally — no cloud or watermark.',
  },
  {
    id: 'ready',
    title: 'You Are Ready for Sunday',
    subtitle: 'You can revisit this tour anytime from Settings → About → Start Welcome Tour.',
    icon: <Sparkles size={26} />,
    highlights: [
      { label: 'Your Library Folder', detail: 'All songs, playlists, media, and settings are saved locally.' },
      { label: 'Keyboard Shortcuts', detail: 'Customize Right/Left arrows, Escape, F1–F3, and Looks A–D in Settings → Shortcuts.' },
      { label: 'Optional AI Agents (MCP)', detail: 'Off by default. Enable in Settings → Agents (MCP) for localhost-only content prep without live-control access.' },
    ],
    tip: 'Start by checking your displays or pasting your first worship song into Quick Import.',
  },
];

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  libraryPath,
  onComplete,
  onOpenDisplay,
  onOpenQuickImport,
}) => {
  const [stepIndex, setStepIndex] = useState(0);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const step = TOUR_STEPS[stepIndex];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TOUR_STEPS.length - 1;

  useEffect(() => {
    closeBtnRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onComplete();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setStepIndex((i) => Math.min(TOUR_STEPS.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setStepIndex((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onComplete]);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
    >
      <div className="modal-dialog cd-onboarding-dialog">
        <div className="modal-header">
          <div className="cd-onboarding-head-left">
            <span className="cd-onboarding-step-badge">
              Step {stepIndex + 1} of {TOUR_STEPS.length}
            </span>
            <h2 id="onboarding-title" className="modal-title">
              Quick Setup Tour
            </h2>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="btn-icon"
            onClick={onComplete}
            aria-label="Skip welcome tour"
            title="Skip welcome tour (Escape)"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="cd-onboarding-dots" aria-label="Tour progress">
          {TOUR_STEPS.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              className={`cd-onboarding-dot ${idx === stepIndex ? 'active' : idx < stepIndex ? 'done' : ''}`}
              aria-current={idx === stepIndex ? 'step' : undefined}
              aria-label={`Go to step ${idx + 1}: ${s.title}`}
              onClick={() => setStepIndex(idx)}
            />
          ))}
        </nav>

        <div className="modal-body cd-onboarding-body">
          <div className="cd-onboarding-hero">
            <div className="cd-onboarding-icon" aria-hidden="true">
              {step.icon}
            </div>
            <div>
              <h3 className="cd-onboarding-title">{step.title}</h3>
              <p className="cd-onboarding-subtitle">{step.subtitle}</p>
            </div>
          </div>

          <ul className="cd-onboarding-list">
            {step.highlights.map((item) => (
              <li key={item.label} className="cd-onboarding-item">
                <CheckCircle2 size={16} className="cd-onboarding-check" aria-hidden="true" />
                <div>
                  <div className="cd-onboarding-item-label">{item.label}</div>
                  <div className="cd-onboarding-item-detail">{item.detail}</div>
                </div>
              </li>
            ))}
          </ul>

          {isLast && (
            <div className="cd-onboarding-path">
              <span className="rail-section-label">Library Path</span>
              <code>{libraryPath}</code>
              <div className="row-wrap" style={{ marginTop: 8 }}>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    onComplete();
                    onOpenDisplay();
                  }}
                >
                  <Monitor size={14} />
                  <span>Open Display Manager</span>
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    onComplete();
                    onOpenQuickImport();
                  }}
                >
                  <Sparkles size={14} />
                  <span>Quick Import a Song</span>
                </button>
              </div>
            </div>
          )}

          <p className="cd-onboarding-tip">{step.tip}</p>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn-secondary" onClick={onComplete}>
            Skip Tour
          </button>
          <div className="row-wrap">
            <button
              type="button"
              className="btn-secondary"
              disabled={isFirst}
              onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
            >
              <ArrowLeft size={14} />
              <span>Back</span>
            </button>
            {isLast ? (
              <button type="button" className="btn-accent" onClick={onComplete}>
                <span>Finish &amp; Start Presenting</span>
              </button>
            ) : (
              <button
                type="button"
                className="btn-accent"
                onClick={() => setStepIndex((i) => Math.min(TOUR_STEPS.length - 1, i + 1))}
              >
                <span>Next</span>
                <ArrowRight size={14} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
