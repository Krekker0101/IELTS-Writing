import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const PUBLIC_DIR = path.resolve(process.cwd(), 'public');

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter None
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function blendPixel(buf, width, height, x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= width || y >= height || a <= 0) return;
  const idx = (y * width + x) * 4;
  const srcA = Math.min(1, Math.max(0, a));
  const dstA = buf[idx + 3] / 255;
  const outA = srcA + dstA * (1 - srcA);
  if (outA <= 0) return;
  buf[idx] = Math.round((r * srcA + buf[idx] * dstA * (1 - srcA)) / outA);
  buf[idx + 1] = Math.round((g * srcA + buf[idx + 1] * dstA * (1 - srcA)) / outA);
  buf[idx + 2] = Math.round((b * srcA + buf[idx + 2] * dstA * (1 - srcA)) / outA);
  buf[idx + 3] = Math.round(outA * 255);
}

function sdRoundedRect(px, py, cx, cy, hw, hh, radius) {
  const dx = Math.abs(px - cx) - hw + radius;
  const dy = Math.abs(py - cy) - hh + radius;
  const ox = Math.max(dx, 0);
  const oy = Math.max(dy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(dx, dy), 0) - radius;
}

function pointInNibPolygon(u, v) {
  // Normalized coordinates around center (0,0), roughly [-0.25..0.25]
  // Top apex: (0, -0.30)
  // Right shoulder: (0.18, -0.02)
  // Bottom right: (0.095, 0.21)
  // Bottom left: (-0.095, 0.21)
  // Left shoulder: (-0.18, -0.02)
  const poly = [
    [0, -0.30],
    [0.18, -0.02],
    [0.095, 0.21],
    [-0.095, 0.21],
    [-0.18, -0.02],
  ];
  let inside = false;
  let minEdgeDist = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const intersect =
      yi > v !== yj > v && u < ((xj - xi) * (v - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;

    const ex = xj - xi;
    const ey = yj - yi;
    const t = Math.max(0, Math.min(1, ((u - xi) * ex + (v - yi) * ey) / (ex * ex + ey * ey)));
    const dist = Math.hypot(u - (xi + t * ex), v - (yi + t * ey));
    if (dist < minEdgeDist) minEdgeDist = dist;
  }
  return inside ? -minEdgeDist : minEdgeDist;
}

function renderIconPng(size, options) {
  const { maskable = false, fullBleed = false } = options;
  const rgba = Buffer.alloc(size * size * 4, 0);
  const symbolScale = maskable ? 0.66 : 0.92;
  const aa = 1.5 / size;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (x + 0.5) / size; // 0..1
      const ny = (y + 0.5) / size; // 0..1

      // Background rounded shape or full-bleed square
      let bgAlpha = 1;
      let rimAlpha = 0;
      if (!maskable && !fullBleed) {
        const dBg = sdRoundedRect(nx, ny, 0.5, 0.5, 0.46, 0.46, 0.19);
        bgAlpha = Math.max(0, Math.min(1, 0.5 - dBg / aa));
        const dRim = Math.abs(dBg + 0.012) - 0.004;
        rimAlpha = Math.max(0, Math.min(1, 0.5 - dRim / aa)) * 0.35;
      }

      if (bgAlpha > 0) {
        // Oceanic slate-navy gradient + sky caustic highlight
        const t = nx * 0.45 + ny * 0.55;
        const glowDist = Math.hypot(nx - 0.28, ny - 0.24);
        const glow = Math.max(0, 1 - glowDist / 0.68) ** 2;
        const r = Math.round(15 + t * 8 + glow * 34);
        const g = Math.round(23 + t * 18 + glow * 112);
        const b = Math.round(42 + t * 26 + glow * 165);
        blendPixel(rgba, size, size, x, y, r, g, b, bgAlpha);
        if (rimAlpha > 0) {
          blendPixel(rgba, size, size, x, y, 125, 211, 252, rimAlpha);
        }
      }

      // Centered scaled emblem coordinates u,v
      const u = (nx - 0.5) / symbolScale;
      const v = (ny - 0.5) / symbolScale;

      // Subtle translucent sea-glass ring around emblem
      const distCenter = Math.hypot(u, v);
      const ringFill = Math.max(0, Math.min(1, (0.31 - distCenter) / aa)) * 0.08;
      if (ringFill > 0) {
        blendPixel(rgba, size, size, x, y, 255, 255, 255, ringFill);
      }
      const ringStroke = Math.max(0, Math.min(1, (0.004 - Math.abs(distCenter - 0.31)) / aa)) * 0.26;
      if (ringStroke > 0) {
        blendPixel(rgba, size, size, x, y, 255, 255, 255, ringStroke);
      }

      // Fountain pen nib body
      const dNib = pointInNibPolygon(u, v);
      const nibAlpha = Math.max(0, Math.min(1, 0.5 - dNib / aa));
      if (nibAlpha > 0) {
        blendPixel(rgba, size, size, x, y, 255, 255, 255, nibAlpha);

        // Ink slit line from apex (0,-0.30) to breather hole (0,-0.02)
        if (v >= -0.30 && v <= -0.02) {
          const slitDist = Math.abs(u) - 0.011;
          const slitAlpha = Math.max(0, Math.min(1, 0.5 - slitDist / aa)) * nibAlpha;
          if (slitAlpha > 0) {
            blendPixel(rgba, size, size, x, y, 15, 23, 42, slitAlpha);
          }
        }

        // Coral breather dot inside nib
        const dHole = Math.hypot(u, v + 0.02) - 0.036;
        const holeAlpha = Math.max(0, Math.min(1, 0.5 - dHole / aa)) * nibAlpha;
        if (holeAlpha > 0) {
          blendPixel(rgba, size, size, x, y, 224, 50, 31, holeAlpha);
        }
      }

      // 5 Sound wave bars at base (Speaking Lab)
      const bars = [
        { cx: -0.14, cy: 0.29, hw: 0.024, hh: 0.024, color: [125, 211, 252] },
        { cx: -0.07, cy: 0.29, hw: 0.024, hh: 0.038, color: [255, 255, 255] },
        { cx: 0.0, cy: 0.29, hw: 0.025, hh: 0.048, color: [255, 75, 58] },
        { cx: 0.07, cy: 0.29, hw: 0.024, hh: 0.038, color: [255, 255, 255] },
        { cx: 0.14, cy: 0.29, hw: 0.024, hh: 0.024, color: [125, 211, 252] },
      ];
      for (const bar of bars) {
        const dBar = sdRoundedRect(u, v, bar.cx, bar.cy, bar.hw, bar.hh, bar.hw);
        const barAlpha = Math.max(0, Math.min(1, 0.5 - dBar / aa));
        if (barAlpha > 0) {
          blendPixel(rgba, size, size, x, y, bar.color[0], bar.color[1], bar.color[2], barAlpha);
        }
      }
    }
  }

  return encodePng(size, size, rgba);
}

fs.mkdirSync(PUBLIC_DIR, { recursive: true });

const targets = [
  { file: 'pwa-192x192.png', size: 192, options: { maskable: false, fullBleed: false } },
  { file: 'pwa-512x512.png', size: 512, options: { maskable: false, fullBleed: false } },
  { file: 'pwa-maskable-512x512.png', size: 512, options: { maskable: true, fullBleed: true } },
  { file: 'apple-touch-icon.png', size: 180, options: { maskable: false, fullBleed: true } },
];

for (const t of targets) {
  const png = renderIconPng(t.size, t.options);
  fs.writeFileSync(path.join(PUBLIC_DIR, t.file), png);
  console.log(`Generated ${t.file} (${png.length} bytes)`);
}
