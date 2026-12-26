export type VideoLookId =
  | 'dawn-rays'
  | 'soft-bokeh'
  | 'slow-clouds'
  | 'golden-dust'
  | 'deep-ocean'
  | 'prism-drift'
  | 'starfield'
  | 'aurora-veil'
  | 'warm-ember'
  | 'stained-light'
  | 'minimal-grain'
  | 'geometric-mesh';

export interface VideoLookDefinition {
  id: VideoLookId;
  name: string;
  description: string;
  defaultColors: [string, string, string];
}

export interface VideoColorway {
  id: string;
  name: string;
  colors: [string, string, string];
}

export interface VideoResolutionPreset {
  id: string;
  label: string;
  width: number;
  height: number;
}

export type VideoQualityPreset = 'draft' | 'standard' | 'high';

export interface VideoRenderSettings {
  lookId: VideoLookId;
  colors: [string, string, string];
  speed: number; // 0.25 .. 3.0
  durationSec: number; // 4 .. 30
  width: number;
  height: number;
  fps: number;
  quality: VideoQualityPreset;
}

/**
 * 12 original procedural seamless-loop background looks created locally via Canvas 2D.
 * Every look uses periodic trig functions of `phase = 2π * (t / durationSec)` so frame 0 === frame N.
 */
export const VIDEO_LOOKS: VideoLookDefinition[] = [
  {
    id: 'dawn-rays',
    name: 'Dawn Rays',
    description: 'Slow warm diagonal shafts of light',
    defaultColors: ['#101828', '#3B4F7A', '#F5A524'],
  },
  {
    id: 'soft-bokeh',
    name: 'Soft Bokeh',
    description: 'Gently orbiting out-of-focus light circles',
    defaultColors: ['#0F172A', '#312E81', '#FDE68A'],
  },
  {
    id: 'slow-clouds',
    name: 'Slow Clouds',
    description: 'Calm layered atmospheric clouds drifting across',
    defaultColors: ['#0B1320', '#243B55', '#93C5FD'],
  },
  {
    id: 'golden-dust',
    name: 'Golden Dust',
    description: 'Warm floating light motes over deep velvet',
    defaultColors: ['#14100C', '#3A2614', '#FCDF50'],
  },
  {
    id: 'deep-ocean',
    name: 'Deep Ocean',
    description: 'Tranquil undulating teal and navy waves',
    defaultColors: ['#04151F', '#0B4F6C', '#20A4F3'],
  },
  {
    id: 'prism-drift',
    name: 'Prism Drift',
    description: 'Soft spectrum ribbons gliding across dark glass',
    defaultColors: ['#11111B', '#6D28D9', '#2DD4BF'],
  },
  {
    id: 'starfield',
    name: 'Starfield',
    description: 'Twinkling night sky stars in slow parallax',
    defaultColors: ['#05070F', '#111827', '#E0E7FF'],
  },
  {
    id: 'aurora-veil',
    name: 'Aurora Veil',
    description: 'Flowing northern-lights ribbons',
    defaultColors: ['#06131A', '#0F766E', '#67E8F9'],
  },
  {
    id: 'warm-ember',
    name: 'Warm Ember',
    description: 'Gentle rising amber glows for worship sets',
    defaultColors: ['#180B08', '#7C2D12', '#FB923C'],
  },
  {
    id: 'stained-light',
    name: 'Stained Light',
    description: 'Soft vertical cathedral window gradients',
    defaultColors: ['#1A1025', '#4C1D95', '#FBBF24'],
  },
  {
    id: 'minimal-grain',
    name: 'Minimal Breathing',
    description: 'Subtle meditative radial glow for lyrics readability',
    defaultColors: ['#0C0D12', '#1F2937', '#6B7280'],
  },
  {
    id: 'geometric-mesh',
    name: 'Geometric Mesh',
    description: 'Quiet connected constellation lines in motion',
    defaultColors: ['#0A0F1C', '#1E3A5F', '#60A5FA'],
  },
];

export const VIDEO_COLORWAYS: VideoColorway[] = [
  { id: 'gold-night', name: 'Gold & Midnight', colors: ['#0E1420', '#273452', '#FCDF50'] },
  { id: 'royal-violet', name: 'Royal Violet', colors: ['#120B1F', '#4C1D95', '#C084FC'] },
  { id: 'deep-teal', name: 'Sanctuary Teal', colors: ['#06151B', '#0F766E', '#5EEAD4'] },
  { id: 'sunrise-amber', name: 'Sunrise Amber', colors: ['#1A0F0A', '#9A3412', '#FDBA74'] },
  { id: 'slate-quiet', name: 'Quiet Slate', colors: ['#0D0E12', '#262A34', '#9CA3AF'] },
  { id: 'crimson-grace', name: 'Crimson Grace', colors: ['#180A10', '#7F1D1D', '#FCA5A5'] },
];

export const VIDEO_RESOLUTION_PRESETS: VideoResolutionPreset[] = [
  { id: '720p', label: 'HD 720p (1280×720)', width: 1280, height: 720 },
  { id: '1080p', label: 'Full HD 1080p (1920×1080)', width: 1920, height: 1080 },
  { id: '4k', label: '4K UHD (3840×2160)', width: 3840, height: 2160 },
  { id: 'vertical', label: 'Vertical 9:16 (1080×1920)', width: 1080, height: 1920 },
  { id: 'square', label: 'Square (1080×1080)', width: 1080, height: 1080 },
  { id: '4-3', label: 'Classic 4:3 (1440×1080)', width: 1440, height: 1080 },
  { id: 'ultrawide', label: 'Ultrawide (2560×1080)', width: 2560, height: 1080 },
];

export function getVideoBitrate(quality: VideoQualityPreset, width: number, height: number): number {
  const pixels = width * height;
  const scale = Math.max(0.5, Math.min(4, pixels / (1920 * 1080)));
  const base = quality === 'draft' ? 2_200_000 : quality === 'high' ? 8_500_000 : 4_800_000;
  return Math.round(base * scale);
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean.padEnd(6, '0').slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16) || 0;
  const g = parseInt(full.slice(2, 4), 16) || 0;
  const b = parseInt(full.slice(4, 6), 16) || 0;
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

function seededUnit(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export interface CanvasGradientLike {
  addColorStop(offset: number, color: string): void;
}

export interface Canvas2DContextLike {
  fillStyle: string | CanvasGradientLike | object;
  strokeStyle: string | CanvasGradientLike | object;
  lineWidth: number;
  globalCompositeOperation: string;
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  scale(x: number, y: number): void;
  beginPath(): void;
  closePath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  arc(x: number, y: number, r: number, startAngle: number, endAngle: number): void;
  fill(): void;
  stroke(): void;
  fillRect(x: number, y: number, w: number, h: number): void;
  createLinearGradient(x0: number, y0: number, x1: number, y1: number): CanvasGradientLike;
  createRadialGradient(
    x0: number,
    y0: number,
    r0: number,
    x1: number,
    y1: number,
    r1: number,
  ): CanvasGradientLike;
}

/**
 * Renders a single deterministic frame of the chosen procedural look.
 * `progress` is in [0, 1); all motion uses periodic sin/cos so loops are seamless.
 */
export function renderProceduralFrame(
  ctx: Canvas2DContextLike,
  width: number,
  height: number,
  progress: number,
  settings: Pick<VideoRenderSettings, 'lookId' | 'colors' | 'speed'>,
): void {
  const [c0, c1, c2] = settings.colors;
  const speedTurns = Math.max(1, Math.round(settings.speed));
  const phase = (progress % 1) * Math.PI * 2 * speedTurns;

  ctx.save();
  // Base background gradient
  const baseGrad = ctx.createLinearGradient(0, 0, width, height);
  baseGrad.addColorStop(0, c0);
  baseGrad.addColorStop(1, c1);
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, width, height);

  switch (settings.lookId) {
    case 'dawn-rays': {
      ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < 7; i += 1) {
        const offset = Math.sin(phase + i * 0.9) * width * 0.12;
        const x = (i / 6) * width + offset;
        const rayW = width * (0.1 + 0.04 * Math.cos(phase + i * 1.4));
        const g = ctx.createLinearGradient(x, 0, x + height * 0.35, height);
        g.addColorStop(0, hexToRgba(c2, 0.24));
        g.addColorStop(0.55, hexToRgba(c2, 0.08));
        g.addColorStop(1, hexToRgba(c0, 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(x - rayW * 0.5, 0);
        ctx.lineTo(x + rayW * 0.5, 0);
        ctx.lineTo(x + rayW * 1.4 + height * 0.3, height);
        ctx.lineTo(x - rayW * 0.2 + height * 0.3, height);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }

    case 'soft-bokeh': {
      ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < 18; i += 1) {
        const sx = seededUnit(i + 1);
        const sy = seededUnit(i + 41);
        const radius = (0.04 + seededUnit(i + 99) * 0.1) * Math.min(width, height);
        const cx = (sx + Math.sin(phase + i * 0.7) * 0.06) * width;
        const cy = (sy + Math.cos(phase + i * 1.1) * 0.06) * height;
        const alpha = 0.08 + 0.1 * (0.5 + 0.5 * Math.sin(phase + i * 1.7));
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
        g.addColorStop(0, hexToRgba(i % 2 === 0 ? c2 : c1, alpha));
        g.addColorStop(1, hexToRgba(c2, 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'slow-clouds': {
      ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < 12; i += 1) {
        const baseY = (0.15 + (i % 5) * 0.17) * height;
        const baseX = seededUnit(i + 7) * width;
        const cx = ((baseX + Math.sin(phase + i * 0.6) * width * 0.16) + width) % width;
        const rx = width * (0.28 + seededUnit(i + 23) * 0.18);
        const ry = height * (0.14 + seededUnit(i + 53) * 0.08);
        const g = ctx.createRadialGradient(cx, baseY, 0, cx, baseY, rx);
        g.addColorStop(0, hexToRgba(c2, 0.15));
        g.addColorStop(1, hexToRgba(c1, 0));
        ctx.fillStyle = g;
        ctx.save();
        ctx.translate(cx, baseY);
        ctx.scale(1, ry / rx);
        ctx.beginPath();
        ctx.arc(0, 0, rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      break;
    }

    case 'golden-dust': {
      ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < 42; i += 1) {
        const x = (seededUnit(i + 3) + Math.sin(phase + i * 0.8) * 0.04) * width;
        const yRaw = seededUnit(i + 17) - (progress * speedTurns);
        const y = (((yRaw % 1) + 1) % 1) * height;
        const r = (1.5 + seededUnit(i + 31) * 4.5) * (width / 1280);
        const twinkle = 0.25 + 0.65 * (0.5 + 0.5 * Math.sin(phase * 2 + i * 1.3));
        ctx.fillStyle = hexToRgba(c2, twinkle * 0.55);
        ctx.beginPath();
        ctx.arc(x, y, Math.max(1, r), 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'deep-ocean': {
      ctx.globalCompositeOperation = 'screen';
      for (let layer = 0; layer < 4; layer += 1) {
        ctx.beginPath();
        const yMid = height * (0.35 + layer * 0.16);
        ctx.moveTo(0, height);
        const steps = 36;
        for (let s = 0; s <= steps; s += 1) {
          const x = (s / steps) * width;
          const wave =
            Math.sin((s / steps) * Math.PI * 2 + phase + layer * 1.3) * height * 0.055 +
            Math.cos((s / steps) * Math.PI * 4 - phase + layer) * height * 0.02;
          ctx.lineTo(x, yMid + wave);
        }
        ctx.lineTo(width, height);
        ctx.closePath();
        ctx.fillStyle = hexToRgba(layer % 2 === 0 ? c2 : c1, 0.16);
        ctx.fill();
      }
      break;
    }

    case 'prism-drift': {
      ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < 6; i += 1) {
        const cx = width * (0.5 + Math.cos(phase + i * 1.05) * 0.34);
        const cy = height * (0.5 + Math.sin(phase + i * 1.05) * 0.28);
        const rad = Math.max(width, height) * 0.42;
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
        g.addColorStop(0, hexToRgba(i % 2 === 0 ? c2 : c1, 0.26));
        g.addColorStop(1, hexToRgba(c0, 0));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, width, height);
      }
      break;
    }

    case 'starfield': {
      ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < 70; i += 1) {
        const x = seededUnit(i + 5) * width;
        const y = seededUnit(i + 19) * height;
        const r = (0.8 + seededUnit(i + 47) * 2.2) * (width / 1280);
        const tw = 0.2 + 0.8 * (0.5 + 0.5 * Math.sin(phase * (1 + (i % 3)) + i * 2.1));
        ctx.fillStyle = hexToRgba(c2, tw * 0.78);
        ctx.beginPath();
        ctx.arc(x, y, Math.max(0.7, r), 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'aurora-veil': {
      ctx.globalCompositeOperation = 'screen';
      for (let b = 0; b < 3; b += 1) {
        const g = ctx.createLinearGradient(0, height * 0.1, 0, height * 0.85);
        g.addColorStop(0, hexToRgba(c2, 0));
        g.addColorStop(0.5, hexToRgba(c2, 0.24 - b * 0.05));
        g.addColorStop(1, hexToRgba(c1, 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        for (let s = 0; s <= 40; s += 1) {
          const x = (s / 40) * width;
          const y =
            height * (0.3 + b * 0.12) +
            Math.sin((s / 40) * Math.PI * 2 + phase + b * 1.4) * height * 0.12;
          if (s === 0) ctx.moveTo(x, y - height * 0.18);
          else ctx.lineTo(x, y - height * 0.18);
        }
        for (let s = 40; s >= 0; s -= 1) {
          const x = (s / 40) * width;
          const y =
            height * (0.3 + b * 0.12) +
            Math.sin((s / 40) * Math.PI * 2 + phase + b * 1.4) * height * 0.12;
          ctx.lineTo(x, y + height * 0.2);
        }
        ctx.closePath();
        ctx.fill();
      }
      break;
    }

    case 'warm-ember': {
      ctx.globalCompositeOperation = 'screen';
      const glow = ctx.createRadialGradient(
        width * 0.5,
        height * 0.95,
        0,
        width * 0.5,
        height * 0.95,
        Math.max(width, height) * 0.72,
      );
      glow.addColorStop(0, hexToRgba(c2, 0.34 + 0.08 * Math.sin(phase)));
      glow.addColorStop(1, hexToRgba(c0, 0));
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);

      for (let i = 0; i < 30; i += 1) {
        const x = (seededUnit(i + 11) + Math.sin(phase + i) * 0.03) * width;
        const yRaw = seededUnit(i + 61) - progress * speedTurns;
        const y = (((yRaw % 1) + 1) % 1) * height;
        const r = (2 + seededUnit(i + 29) * 5) * (width / 1280);
        const alpha = (1 - y / height) * 0.55;
        ctx.fillStyle = hexToRgba(c2, alpha);
        ctx.beginPath();
        ctx.arc(x, y, Math.max(1, r), 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'stained-light': {
      ctx.globalCompositeOperation = 'screen';
      const cols = 6;
      for (let i = 0; i < cols; i += 1) {
        const x = (i / cols) * width;
        const w = width / cols;
        const alpha = 0.08 + 0.14 * (0.5 + 0.5 * Math.sin(phase + i * 1.1));
        const g = ctx.createLinearGradient(x, 0, x, height);
        g.addColorStop(0, hexToRgba(c2, alpha));
        g.addColorStop(0.6, hexToRgba(c1, alpha * 0.8));
        g.addColorStop(1, hexToRgba(c0, 0));
        ctx.fillStyle = g;
        ctx.fillRect(x + 2, 0, w - 4, height);
      }
      break;
    }

    case 'minimal-grain': {
      ctx.globalCompositeOperation = 'screen';
      const scale = 0.5 + 0.15 * Math.sin(phase);
      const g = ctx.createRadialGradient(
        width * 0.5,
        height * 0.5,
        0,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * scale,
      );
      g.addColorStop(0, hexToRgba(c2, 0.22));
      g.addColorStop(1, hexToRgba(c0, 0));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, width, height);
      break;
    }

    case 'geometric-mesh': {
      const pts: Array<{ x: number; y: number }> = [];
      for (let i = 0; i < 18; i += 1) {
        pts.push({
          x: (seededUnit(i + 2) + Math.sin(phase + i * 0.9) * 0.06) * width,
          y: (seededUnit(i + 37) + Math.cos(phase + i * 1.2) * 0.06) * height,
        });
      }
      ctx.strokeStyle = hexToRgba(c2, 0.22);
      ctx.lineWidth = Math.max(1, width / 960);
      const maxDist = Math.min(width, height) * 0.36;
      for (let i = 0; i < pts.length; i += 1) {
        for (let j = i + 1; j < pts.length; j += 1) {
          const dx = pts[i].x - pts[j].x;
          const dy = pts[i].y - pts[j].y;
          if (Math.hypot(dx, dy) < maxDist) {
            ctx.beginPath();
            ctx.moveTo(pts[i].x, pts[i].y);
            ctx.lineTo(pts[j].x, pts[j].y);
            ctx.stroke();
          }
        }
        ctx.fillStyle = hexToRgba(c2, 0.55);
        ctx.beginPath();
        ctx.arc(pts[i].x, pts[i].y, Math.max(2, width / 420), 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
  }

  // Subtle dark vignette so white church lyrics stay crisp and legible
  ctx.globalCompositeOperation = 'source-over';
  const vig = ctx.createRadialGradient(
    width * 0.5,
    height * 0.5,
    Math.min(width, height) * 0.22,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.72,
  );
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.42)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);

  ctx.restore();
}
