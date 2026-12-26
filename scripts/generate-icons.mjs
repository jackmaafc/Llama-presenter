import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

const BUILD_DIR = path.resolve(process.cwd(), 'build');
fs.mkdirSync(BUILD_DIR, { recursive: true });

// Pure Node PNG + ICO generator for ChurchDesk's geometric logo mark (zero native deps).
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function distToRoundedRect(x, y, rx, ry, rw, rh, rad) {
  const cx = rx + rw / 2;
  const cy = ry + rh / 2;
  const dx = Math.abs(x - cx) - (rw / 2 - rad);
  const dy = Math.abs(y - cy) - (rh / 2 - rad);
  const ox = Math.max(dx, 0);
  const oy = Math.max(dy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(dx, dy), 0) - rad;
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  const t = lenSq === 0 ? 0 : Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function blend(dst, src, a) {
  const ca = Math.max(0, Math.min(1, a));
  const outA = ca + dst[3] * (1 - ca);
  if (outA <= 0) return [0, 0, 0, 0];
  return [
    (src[0] * ca + dst[0] * dst[3] * (1 - ca)) / outA,
    (src[1] * ca + dst[1] * dst[3] * (1 - ca)) / outA,
    (src[2] * ca + dst[2] * dst[3] * (1 - ca)) / outA,
    outA,
  ];
}

function renderIconRgba(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const scale = size / 32;
  const aa = 0.08 * (32 / size) + 0.03;

  const colDark = [25, 24, 24];
  const colScreen = [42, 38, 24];
  const colGold = [252, 223, 80];
  const colCream = [253, 247, 232];
  const colAmber = [245, 165, 36];

  const smoothAlpha = (d) => Math.max(0, Math.min(1, 0.5 - d / aa));

  for (let py = 0; py < size; py += 1) {
    for (let px = 0; px < size; px += 1) {
      const x = (px + 0.5) / scale;
      const y = (py + 0.5) / scale;
      let c = [0, 0, 0, 0];

      // Outer rounded rect fill + gold stroke
      const dOuter = distToRoundedRect(x, y, 2, 2, 28, 28, 8);
      c = blend(c, colDark, smoothAlpha(dOuter + 0.9));
      c = blend(c, colGold, smoothAlpha(Math.abs(dOuter) - 0.95));

      // Inner screen rect fill + gold stroke
      const dInner = distToRoundedRect(x, y, 7, 8.5, 18, 12, 2.5);
      c = blend(c, colScreen, smoothAlpha(dInner));
      c = blend(c, colGold, smoothAlpha(Math.abs(dInner) - 0.72));

      // Cross mark inside screen
      const dV = distToSegment(x, y, 16, 11, 16, 18) - 0.9;
      const dH = distToSegment(x, y, 13, 13.7, 19, 13.7) - 0.9;
      c = blend(c, colCream, smoothAlpha(Math.min(dV, dH)));

      // Projection stand bar
      const dBar = distToSegment(x, y, 11, 23.5, 21, 23.5) - 1.0;
      c = blend(c, colAmber, smoothAlpha(dBar));

      const i = (py * size + px) * 4;
      rgba[i] = Math.round(c[0]);
      rgba[i + 1] = Math.round(c[1]);
      rgba[i + 2] = Math.round(c[2]);
      rgba[i + 3] = Math.round(c[3] * 255);
    }
  }
  return rgba;
}

function encodePng(size) {
  const rgba = renderIconRgba(size);
  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y += 1) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function encodeIco(pngBuffersWithSizes) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2); // ICO
  header.writeUInt16LE(pngBuffersWithSizes.length, 4);

  let offset = 6 + pngBuffersWithSizes.length * 16;
  const entries = [];
  for (const item of pngBuffersWithSizes) {
    const entry = Buffer.alloc(16);
    entry[0] = item.size >= 256 ? 0 : item.size;
    entry[1] = item.size >= 256 ? 0 : item.size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4); // planes
    entry.writeUInt16LE(32, 6); // bpp
    entry.writeUInt32LE(item.png.length, 8);
    entry.writeUInt32LE(offset, 12);
    entries.push(entry);
    offset += item.png.length;
  }
  return Buffer.concat([header, ...entries, ...pngBuffersWithSizes.map((i) => i.png)]);
}

const sizes = [16, 32, 48, 64, 128, 256, 512];
const map = new Map();
for (const s of sizes) {
  map.set(s, encodePng(s));
}

fs.writeFileSync(path.join(BUILD_DIR, 'icon.png'), map.get(512));
const ico = encodeIco([16, 32, 48, 64, 128, 256].map((size) => ({ size, png: map.get(size) })));
fs.writeFileSync(path.join(BUILD_DIR, 'icon.ico'), ico);
console.log(`Generated build/icon.png (${map.get(512).length} B) and build/icon.ico (${ico.length} B).`);
