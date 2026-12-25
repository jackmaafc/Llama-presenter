import React from 'react';
import type { TestPatternType } from '@shared/looksActions';

interface TestPatternOverlayProps {
  pattern: TestPatternType;
  outputLabel?: string;
  compact?: boolean;
}

const SOLID_COLORS: Record<string, string> = {
  'solid-white': '#FFFFFF',
  'solid-black': '#000000',
  'solid-red': '#FF0000',
  'solid-green': '#00FF00',
  'solid-blue': '#0000FF',
};

const SMPTE_BARS = [
  '#C0C0C0',
  '#C0C000',
  '#00C0C0',
  '#00C000',
  '#C000C0',
  '#C00000',
  '#0000C0',
];

const SMPTE_SUB = [
  '#0000C0',
  '#191919',
  '#C000C0',
  '#191919',
  '#00C0C0',
  '#191919',
  '#C0C0C0',
];

export const TestPatternOverlay: React.FC<TestPatternOverlayProps> = ({
  pattern,
  outputLabel = 'OUTPUT',
  compact = false,
}) => {
  const solidBg = SOLID_COLORS[pattern];
  if (solidBg) {
    return (
      <div
        className="cd-test-pattern"
        style={{ backgroundColor: solidBg }}
        aria-label={`Test pattern: ${pattern}`}
      >
        {!compact && (
          <div
            className="cd-tp-corner-badge"
            style={{
              color: pattern === 'solid-white' || pattern === 'solid-green' ? '#111' : '#fff',
              background:
                pattern === 'solid-white' || pattern === 'solid-green'
                  ? 'rgba(255,255,255,0.45)'
                  : 'rgba(0,0,0,0.45)',
            }}
          >
            {outputLabel} · {pattern.replace('solid-', '').toUpperCase()}
          </div>
        )}
      </div>
    );
  }

  if (pattern === 'color-bars') {
    return (
      <div className="cd-test-pattern cd-tp-bars" aria-label="Test pattern: color bars">
        <div className="cd-tp-bars-top">
          {SMPTE_BARS.map((color, i) => (
            <div key={i} style={{ backgroundColor: color, flex: 1 }} />
          ))}
        </div>
        <div className="cd-tp-bars-mid">
          {SMPTE_SUB.map((color, i) => (
            <div key={i} style={{ backgroundColor: color, flex: 1 }} />
          ))}
        </div>
        <div className="cd-tp-bars-bot">
          <div style={{ flex: 1.25, background: '#00214C' }} />
          <div style={{ flex: 1.25, background: '#FFFFFF' }} />
          <div style={{ flex: 1.25, background: '#32006A' }} />
          <div style={{ flex: 2.25, background: '#131313' }} />
          <div style={{ flex: 1, background: '#090909' }} />
        </div>
        {!compact && <div className="cd-tp-corner-badge">{outputLabel} · COLOR BARS</div>}
      </div>
    );
  }

  if (pattern === 'gradients') {
    return (
      <div className="cd-test-pattern cd-tp-gradients" aria-label="Test pattern: gradients">
        <div style={{ flex: 1, background: 'linear-gradient(90deg, #000000, #FFFFFF)' }} />
        <div style={{ flex: 1, background: 'linear-gradient(90deg, #FFFFFF, #000000)' }} />
        <div style={{ flex: 1, background: 'linear-gradient(90deg, #000000, #FF0000)' }} />
        <div style={{ flex: 1, background: 'linear-gradient(90deg, #000000, #00FF00)' }} />
        <div style={{ flex: 1, background: 'linear-gradient(90deg, #000000, #0000FF)' }} />
        <div style={{ flex: 1, background: 'linear-gradient(90deg, #1E1E1E, #F5A524, #FCDF50, #FDF7E8)' }} />
        {!compact && <div className="cd-tp-corner-badge">{outputLabel} · GRADIENTS</div>}
      </div>
    );
  }

  if (pattern === 'checkerboard') {
    return (
      <div
        className="cd-test-pattern cd-tp-checkerboard"
        style={{
          backgroundSize: compact ? '20px 20px' : '96px 96px',
        }}
        aria-label="Test pattern: checkerboard"
      >
        {!compact && <div className="cd-tp-corner-badge">{outputLabel} · CHECKERBOARD</div>}
      </div>
    );
  }

  if (pattern === 'focus') {
    const rays: React.ReactNode[] = [];
    for (let deg = 0; deg < 360; deg += 15) {
      const rad = (deg * Math.PI) / 180;
      const x2 = 500 + Math.cos(rad) * 520;
      const y2 = 500 + Math.sin(rad) * 520;
      rays.push(
        <line
          key={deg}
          x1={500}
          y1={500}
          x2={x2}
          y2={y2}
          stroke={deg % 45 === 0 ? '#FCDF50' : '#FFFFFF'}
          strokeWidth={deg % 45 === 0 ? 2.2 : 1}
          strokeOpacity={deg % 45 === 0 ? 0.9 : 0.45}
        />,
      );
    }
    return (
      <div className="cd-test-pattern" style={{ backgroundColor: '#0A0A0D' }} aria-label="Test pattern: focus chart">
        <svg viewBox="0 0 1000 1000" preserveAspectRatio="xMidYMid slice" className="cd-tp-svg">
          {rays}
          {[60, 120, 180, 240, 300, 360, 420].map((r) => (
            <circle
              key={r}
              cx={500}
              cy={500}
              r={r}
              fill="none"
              stroke={r === 240 || r === 420 ? '#FCDF50' : '#FFFFFF'}
              strokeWidth={r === 240 ? 3 : 1.4}
            />
          ))}
          <rect x={40} y={40} width={920} height={920} fill="none" stroke="#FFFFFF" strokeWidth={2} />
          <circle cx={500} cy={500} r={14} fill="#FCDF50" />
          {[
            [110, 110],
            [890, 110],
            [110, 890],
            [890, 890],
          ].map(([cx, cy], idx) => (
            <g key={idx}>
              <circle cx={cx} cy={cy} r={48} fill="none" stroke="#FDF7E8" strokeWidth={2} />
              <circle cx={cx} cy={cy} r={24} fill="none" stroke="#FCDF50" strokeWidth={1.5} />
              <line x1={cx - 56} y1={cy} x2={cx + 56} y2={cy} stroke="#FDF7E8" strokeWidth={1.2} />
              <line x1={cx} y1={cy - 56} x2={cx} y2={cy + 56} stroke="#FDF7E8" strokeWidth={1.2} />
            </g>
          ))}
        </svg>
        {!compact && <div className="cd-tp-corner-badge">{outputLabel} · FOCUS CHART</div>}
      </div>
    );
  }

  if (pattern === 'radar') {
    return (
      <div className="cd-test-pattern" style={{ backgroundColor: '#06120E' }} aria-label="Test pattern: radar sweep">
        <svg viewBox="0 0 1000 1000" preserveAspectRatio="xMidYMid slice" className="cd-tp-svg">
          {[80, 160, 240, 320, 400, 480].map((r) => (
            <circle key={r} cx={500} cy={500} r={r} fill="none" stroke="#34D399" strokeOpacity={0.35} strokeWidth={1.5} />
          ))}
          <line x1={0} y1={500} x2={1000} y2={500} stroke="#34D399" strokeOpacity={0.35} strokeWidth={1.5} />
          <line x1={500} y1={0} x2={500} y2={1000} stroke="#34D399" strokeOpacity={0.35} strokeWidth={1.5} />
          <g className="cd-tp-radar-sweep">
            <path d="M500,500 L500,20 A480,480 0 0,1 839,161 Z" fill="rgba(52, 211, 153, 0.28)" />
            <line x1={500} y1={500} x2={500} y2={20} stroke="#34D399" strokeWidth={3} />
          </g>
          <circle cx={500} cy={500} r={10} fill="#34D399" />
        </svg>
        {!compact && <div className="cd-tp-corner-badge">{outputLabel} · RADAR</div>}
      </div>
    );
  }

  // Default: blend-grid (geometry + safe-area frame + output ID badge)
  const vLines: React.ReactNode[] = [];
  const hLines: React.ReactNode[] = [];
  for (let i = 0; i <= 16; i += 1) {
    const x = (i / 16) * 1600;
    vLines.push(
      <line
        key={`v-${i}`}
        x1={x}
        y1={0}
        x2={x}
        y2={900}
        stroke={i === 8 ? '#FCDF50' : '#FFFFFF'}
        strokeOpacity={i === 8 ? 0.9 : 0.35}
        strokeWidth={i === 8 ? 3 : 1.5}
      />,
    );
  }
  for (let j = 0; j <= 9; j += 1) {
    const y = (j / 9) * 900;
    hLines.push(
      <line
        key={`h-${j}`}
        x1={0}
        y1={y}
        x2={1600}
        y2={y}
        stroke={j === 4 || j === 5 ? '#FCDF50' : '#FFFFFF'}
        strokeOpacity={j === 4 || j === 5 ? 0.5 : 0.35}
        strokeWidth={1.5}
      />,
    );
  }
  return (
    <div className="cd-test-pattern" style={{ backgroundColor: '#121216' }} aria-label="Test pattern: blend grid">
      <svg viewBox="0 0 1600 900" preserveAspectRatio="none" className="cd-tp-svg">
        {vLines}
        {hLines}
        <line x1={0} y1={0} x2={1600} y2={900} stroke="#F5A524" strokeOpacity={0.55} strokeWidth={2} />
        <line x1={1600} y1={0} x2={0} y2={900} stroke="#F5A524" strokeOpacity={0.55} strokeWidth={2} />
        <line x1={0} y1={450} x2={1600} y2={450} stroke="#FCDF50" strokeWidth={3} />
        {/* Title & Action safe frames */}
        <rect x={80} y={45} width={1440} height={810} fill="none" stroke="#34D399" strokeWidth={3} strokeDasharray="16 10" />
        <rect x={160} y={90} width={1280} height={720} fill="none" stroke="#FCDF50" strokeWidth={2.5} />
        {/* Center geometry circle */}
        <circle cx={800} cy={450} r={300} fill="none" stroke="#FDF7E8" strokeWidth={3} />
        <circle cx={800} cy={450} r={140} fill="none" stroke="#FCDF50" strokeWidth={2.5} />
        {/* Outer border */}
        <rect x={2} y={2} width={1596} height={896} fill="none" stroke="#FFFFFF" strokeWidth={4} />
      </svg>
      <div className={`cd-tp-center-badge ${compact ? 'compact' : ''}`}>
        <div className="cd-tp-center-title">{outputLabel}</div>
        {!compact && <div className="cd-tp-center-sub">BLEND GRID · SAFE AREA 90% / 80%</div>}
      </div>
    </div>
  );
};
