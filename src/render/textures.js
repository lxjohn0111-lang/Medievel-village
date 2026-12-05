// Procedural hand-pixeled textures. Every surface in the game is painted here,
// pixel by pixel, from small palette ramps with ordered dithering so the world
// reads as detailed pixel art once the renderer quantises it.
import * as THREE from 'three';
import { tileFbm, tileNoise, tileNoiseXY, hash3, mulberry32 } from '../core/math.js';

const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
export const hex = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
const R = (arr) => arr.map(hex);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export class Pix {
  constructor(w, h) { this.w = w; this.h = h; this.d = new Uint8Array(w * h * 4); }
  idx(x, y) { x = ((x % this.w) + this.w) % this.w; y = ((y % this.h) + this.h) % this.h; return (y * this.w + x) * 4; }
  set(x, y, c, a = 255) { const i = this.idx(x | 0, y | 0); this.d[i] = c[0]; this.d[i + 1] = c[1]; this.d[i + 2] = c[2]; this.d[i + 3] = a; }
  get(x, y) { const i = this.idx(x | 0, y | 0); return [this.d[i], this.d[i + 1], this.d[i + 2], this.d[i + 3]]; }
  alpha(x, y) { return this.d[this.idx(x | 0, y | 0) + 3]; }
  shade(x, y, f) { const i = this.idx(x | 0, y | 0); for (let k = 0; k < 3; k++) this.d[i + k] = clamp(Math.round(this.d[i + k] * f), 0, 255); }
  mix(x, y, c, t) { const i = this.idx(x | 0, y | 0); for (let k = 0; k < 3; k++) this.d[i + k] = Math.round(this.d[i + k] * (1 - t) + c[k] * t); }
  fill(fn) { for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) { const c = fn(x, y); if (c) this.set(x, y, c, c[3] ?? 255); } }
  rect(x0, y0, w, h, c, a = 255) { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) this.set(x, y, c, a); }
  blit(src, dx, dy) {
    for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) {
      const si = (y * src.w + x) * 4, di = ((dy + y) * this.w + dx + x) * 4;
      for (let k = 0; k < 4; k++) this.d[di + k] = src.d[si + k];
    }
  }
  line(x0, y0, x1, y1, c, a = 255) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= n; i++) this.set(Math.round(x0 + (x1 - x0) * i / n), Math.round(y0 + (y1 - y0) * i / n), c, a);
  }
  disc(cx, cy, r, c) { for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r + 0.5) this.set(cx + x, cy + y, c); }
}

export const dith = (x, y) => BAYER4[((y & 3) << 2) | (x & 3)];
export function ramp(pal, t, x, y, d = 0.7) {
  const i = Math.floor(t * pal.length + (dith(x, y) - 0.5) * d);
  return pal[clamp(i, 0, pal.length - 1)];
}
const nz = (x, y, cells, W, oct = 3, seed = 0) => tileFbm((x / W) * cells, (y / W) * cells, cells, oct, seed);

// ---------------------------------------------------------------------------
// Ground textures (individual repeating textures, 64x64 = 4m)
// ---------------------------------------------------------------------------
function paintGrass(P, seed, dry = 0) {
  const pal = dry ? R([0x4a4a1c, 0x5f5a22, 0x7a7029, 0x958633, 0xb09d40, 0xc6b452])
    : R([0x3e5a20, 0x4e7026, 0x60882c, 0x76a034, 0x8eb43e, 0xa8c64c]);
  const W = P.w;
  P.fill((x, y) => {
    const t = nz(x, y, 4, W, 3, seed) * 0.75 + tileNoise((x / W) * 16, (y / W) * 16, 16, seed + 3) * 0.35 - 0.05;
    return ramp(pal, t, x, y);
  });
  const r = mulberry32(seed + 11);
  for (let i = 0; i < 260; i++) {
    const x = Math.floor(r() * W), y = Math.floor(r() * W), len = 2 + Math.floor(r() * 3);
    const lit = r() < 0.55;
    const c = lit ? pal[Math.min(pal.length - 1, 3 + Math.floor(r() * 3))] : pal[Math.floor(r() * 2)];
    const lean = r() < 0.5 ? 0 : (r() < 0.5 ? -1 : 1);
    for (let k = 0; k < len; k++) P.set(x + (k === len - 1 ? lean : 0), y - k, c);
  }
  if (!dry) {
    const dryC = R([0x8f8a3a, 0xa59c45]);
    for (let i = 0; i < 40; i++) P.set(Math.floor(r() * W), Math.floor(r() * W), dryC[i & 1]);
    const fl = R([0xe8e2c8, 0xf2d04a, 0x9a7ad8, 0xd8503a]);
    for (let i = 0; i < 9; i++) { const x = Math.floor(r() * W), y = Math.floor(r() * W); P.set(x, y, fl[i % 4]); }
  }
}

function paintDirt(P, seed, wet = false) {
  const pal = wet ? R([0x24170f, 0x2f1e13, 0x3c2718, 0x4a311e, 0x5a3c24])
    : R([0x4a2e18, 0x5e3c20, 0x744c28, 0x8c5e32, 0xa4713e, 0xb8844c]);
  const W = P.w;
  P.fill((x, y) => {
    const t = nz(x, y, 4, W, 4, seed) * 0.8 + tileNoise((x / W) * 32, (y / W) * 32, 32, seed + 9) * 0.3 - 0.1;
    return ramp(pal, t, x, y, 0.9);
  });
  const r = mulberry32(seed + 5);
  const peb = R([0x8a8070, 0xa49a88, 0x6c6458]);
  for (let i = 0; i < 46; i++) {
    const x = Math.floor(r() * W), y = Math.floor(r() * W), s = r() < 0.25 ? 2 : 1;
    for (let a = 0; a < s; a++) for (let b = 0; b < s; b++) P.set(x + a, y + b, peb[(a + b) % 2]);
    P.set(x + s - 1, y + s, pal[0]);
  }
  // cart ruts / footprints darker streaks
  for (let i = 0; i < 8; i++) {
    const x = Math.floor(r() * W), y = Math.floor(r() * W);
    for (let k = 0; k < 6; k++) P.shade(x + k, y + (k >> 2), 0.82);
  }
}

function paintField(P, seed) {
  const pal = R([0x7a561e, 0x9a7026, 0xb88a30, 0xd2a43c, 0xe6bc4c, 0xf4d264]);
  const W = P.w;
  P.fill((x, y) => {
    let t = nz(x, y, 4, W, 3, seed) * 0.6 + tileNoise((x / W) * 32, (y / W) * 64, 32, seed) * 0.4;
    if (y % 8 === 0 || y % 8 === 1) t -= 0.35; // furrow rows
    if (y % 8 === 2) t -= 0.12;
    return ramp(pal, t, x, y, 0.8);
  });
  const r = mulberry32(seed + 3);
  for (let i = 0; i < 160; i++) {
    const x = Math.floor(r() * W), y = Math.floor(r() * W);
    if (y % 8 < 2) continue;
    P.set(x, y, pal[5]); P.set(x, y - 1, pal[4]);
  }
}

function paintRock(P, seed, palIn) {
  const pal = palIn || R([0x343843, 0x444955, 0x575c66, 0x6d7179, 0x868990, 0xa2a4a6]);
  const W = P.w;
  P.fill((x, y) => {
    const a = nz(x, y, 4, W, 4, seed);
    const b = Math.abs(tileNoise((x / W) * 8, (y / W) * 8, 8, seed + 2) - 0.5) * 2;
    let t = a * 0.85 + b * 0.25 - 0.05;
    if (b < 0.07) t -= 0.45; // crack lines
    return ramp(pal, t, x, y, 0.8);
  });
  const r = mulberry32(seed + 7);
  const lich = R([0x7d8a3a, 0x9aa64c, 0xb8a856]);
  for (let i = 0; i < 6; i++) {
    const cx = Math.floor(r() * W), cy = Math.floor(r() * W), rad = 1 + Math.floor(r() * 3);
    for (let y = -rad; y <= rad; y++) for (let x = -rad; x <= rad; x++) if (x * x + y * y <= rad * rad && r() < 0.7) P.set(cx + x, cy + y, lich[Math.floor(r() * 3)]);
  }
}

function paintSnow(P, seed) {
  const pal = R([0x8d97b8, 0xa9b2cf, 0xc4cbe0, 0xdde2ee, 0xf2f4f8]);
  const W = P.w;
  P.fill((x, y) => ramp(pal, nz(x, y, 4, W, 3, seed) * 0.8 + 0.25, x, y));
}

function paintForestFloor(P, seed) {
  const pal = R([0x2a3818, 0x36461c, 0x445622, 0x56642c, 0x6a6e32, 0x807638]);
  const W = P.w;
  P.fill((x, y) => ramp(pal, nz(x, y, 4, W, 4, seed) * 0.9 + tileNoise((x / W) * 32, (y / W) * 32, 32, seed) * 0.2 - 0.05, x, y, 1));
  const r = mulberry32(seed + 21);
  const needle = R([0x7a5530, 0x8f6638, 0x5e4026]);
  for (let i = 0; i < 120; i++) {
    const x = Math.floor(r() * W), y = Math.floor(r() * W), dx = r() < 0.5 ? 1 : -1;
    P.set(x, y, needle[i % 3]); P.set(x + dx, y + 1, needle[i % 3]);
  }
  const moss = R([0x4e6a2a, 0x648434]);
  for (let i = 0; i < 50; i++) P.set(Math.floor(r() * W), Math.floor(r() * W), moss[i & 1]);
}

function paintSand(P, seed) {
  const pal = R([0x8f7a55, 0xa48c62, 0xb89e70, 0xc9b07e, 0xd8c08e]);
  const W = P.w;
  P.fill((x, y) => ramp(pal, nz(x, y, 4, W, 3, seed) * 0.6 + tileNoise((x / W) * 32, (y / W) * 32, 32, seed) * 0.45 - 0.05, x, y, 1));
}

function paintCobble(P, seed, palIn) {
  // Voronoi cobblestones (tileable)
  const W = P.w, cells = 7;
  const r = mulberry32(seed);
  const pts = [];
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) pts.push([(i + 0.15 + r() * 0.7) * W / cells, (j + 0.15 + r() * 0.7) * W / cells, r()]);
  const pal = palIn || R([0x3d3a3c, 0x4f4b4b, 0x625d5a, 0x77706a, 0x8d857b, 0xa39a8c]);
  const mortar = R([0x2a2420, 0x352d26]);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    let d1 = 1e9, d2 = 1e9, best = null;
    for (const p of pts) for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
      const dx = x - (p[0] + ox * W), dy = y - (p[1] + oy * W);
      const d = dx * dx + dy * dy;
      if (d < d1) { d2 = d1; d1 = d; best = [p, dx, dy]; } else if (d < d2) d2 = d;
    }
    const edge = Math.sqrt(d2) - Math.sqrt(d1);
    if (edge < 1.3) { P.set(x, y, mortar[(x + y) & 1]); continue; }
    const [p, dx, dy] = best;
    const light = (-dx - dy) / (W / cells) * 0.35;
    const t = 0.25 + p[2] * 0.35 + light + (tileNoise((x / W) * 32, (y / W) * 32, 32, seed) - 0.5) * 0.3 - (edge < 2.4 ? 0.18 : 0);
    P.set(x, y, ramp(pal, t, x, y));
  }
}

// ---------------------------------------------------------------------------
// Atlas tile painters (64x64, tile = 2m for world atlas)
// ---------------------------------------------------------------------------
function plaster(P, seed, base) {
  const W = P.w;
  const b = hex(base);
  const pal = [0.78, 0.86, 0.93, 1.0, 1.04].map((f) => b.map((c) => clamp(Math.round(c * f), 0, 255)));
  P.fill((x, y) => {
    let t = nz(x, y, 4, W, 4, seed) * 0.7 + tileNoise((x / W) * 32, (y / W) * 32, 32, seed) * 0.25 + 0.1;
    if (y > 50) t -= (y - 50) / 30; // grime near bottom
    return ramp(pal, t, x, y);
  });
  const r = mulberry32(seed + 1);
  // hairline cracks
  for (let c = 0; c < 3; c++) {
    let x = Math.floor(r() * W), y = Math.floor(r() * W);
    for (let i = 0; i < 9; i++) { P.shade(x, y, 0.72); x += r() < 0.5 ? 1 : 0; y += 1; if (r() < 0.3) x -= 1; }
  }
  // exposed brick patch
  if (seed % 2 === 0) {
    const bx = Math.floor(r() * 40) + 6, by = Math.floor(r() * 30) + 10;
    const br = R([0x7a3424, 0x8f402c, 0xa04c33]);
    for (let y = 0; y < 7; y++) for (let x = 0; x < 11; x++) {
      if ((x - 5) * (x - 5) / 30 + (y - 3) * (y - 3) / 12 > 1 + (r() - 0.5) * 0.6) continue;
      const mort = y % 3 === 2 || (x + (Math.floor(y / 3) % 2) * 3) % 6 === 0;
      P.set(bx + x, by + y, mort ? [120, 108, 96] : br[(x + y) % 3]);
    }
  }
}

function timber(P, seed) {
  const W = P.w;
  const pal = R([0x231610, 0x2e1d13, 0x3a2617, 0x48301c, 0x573a22]);
  P.fill((x, y) => {
    const t = tileNoiseXY((x / W) * 16, (y / W) * 2, 16, 2, seed) * 0.7 + tileNoiseXY((x / W) * 32, (y / W) * 8, 32, 8, seed + 1) * 0.35;
    return ramp(pal, t, x, y, 0.5);
  });
  const r = mulberry32(seed);
  for (let i = 0; i < 3; i++) { const x = Math.floor(r() * W), y = Math.floor(r() * W); P.set(x, y, pal[0]); P.set(x, y + 1, pal[0]); P.set(x + 1, y, pal[1]); }
}

function planks(P, seed, palIn, vertical = false, boardPx = 8) {
  const W = P.w;
  const pal = palIn || R([0x3b2615, 0x4c321b, 0x5f4022, 0x734e2a, 0x875d33, 0x9b6c3c]);
  const r = mulberry32(seed);
  const tones = []; for (let i = 0; i < 16; i++) tones.push((r() - 0.5) * 0.3);
  const joints = []; for (let i = 0; i < 16; i++) joints.push(Math.floor(r() * W));
  P.fill((x0, y0) => {
    const x = vertical ? y0 : x0, y = vertical ? x0 : y0;
    const row = Math.floor(y / boardPx), ry = y % boardPx;
    let t = 0.45 + tones[row % 16] + tileNoiseXY((x / W) * 4, (y / W) * 32, 4, 32, seed + row) * 0.35 - 0.15;
    if (ry === 0) t = -1; else if (ry === 1) t += 0.18; else if (ry === boardPx - 1) t -= 0.2;
    if (x === joints[row % 16]) t = -1;
    if ((x === joints[row % 16] + 2 || x === joints[row % 16] - 3) && (ry === 2 || ry === boardPx - 3)) t = -1; // nails
    return ramp(pal, t, x0, y0, 0.5);
  });
}

function roofTiles(P, seed, palHex) {
  const W = P.w;
  const pal = R(palHex);
  const r = mulberry32(seed);
  const var_ = []; for (let i = 0; i < 128; i++) var_.push((r() - 0.5) * 0.35);
  P.fill((x, y) => {
    const row = Math.floor(y / 8), ry = y % 8;
    const off = (row % 2) * 4;
    const col = Math.floor((x + off) / 8), rx = (x + off) % 8;
    let t = 0.55 + var_[(row * 8 + col) % 128] - ry * 0.035;
    const cx = rx - 3.5;
    if (ry >= 6 && Math.abs(cx) > 2.5) t = 0.05; // gaps between rounded ends
    if (ry === 7) t -= 0.35;
    if (rx === 0) t -= 0.25;
    if (ry <= 1) t -= 0.3; // shadow from row above
    t += (tileNoise((x / W) * 16, (y / W) * 16, 16, seed) - 0.5) * 0.3;
    return ramp(pal, t, x, y, 0.6);
  });
  const moss = R([0x4e5f2a, 0x667a34]);
  for (let i = 0; i < 25; i++) { const x = Math.floor(r() * W), y = Math.floor(r() * W); P.set(x, y, moss[i & 1]); if (r() < 0.5) P.set(x + 1, y, moss[0]); }
}

function thatch(P, seed) {
  const W = P.w;
  const pal = R([0x4a3418, 0x63461f, 0x7e5a28, 0x987133, 0xb28a42, 0xc8a254]);
  P.fill((x, y) => ramp(pal, 0.35 + nz(x, y, 4, W, 2, seed) * 0.3 - (y % 16 < 2 ? 0.3 : 0), x, y));
  const r = mulberry32(seed + 4);
  for (let i = 0; i < 520; i++) {
    const x = Math.floor(r() * W), y = Math.floor(r() * W), len = 5 + Math.floor(r() * 9);
    const c = pal[1 + Math.floor(r() * 5)], lean = r() < 0.5 ? 0 : 1;
    for (let k = 0; k < len; k++) P.set(x + (lean && k % 4 === 3 ? 1 : 0) + Math.floor(k / 6) * lean, y + k, c);
  }
  for (let x = 0; x < W; x++) { P.shade(x, 15, 0.6); P.shade(x, 31, 0.6); P.shade(x, 47, 0.6); P.shade(x, 63, 0.6); }
}

function stoneWall(P, seed, palIn, mossy = false, big = false) {
  const W = P.w;
  const pal = palIn || R([0x3e3b3c, 0x504c4b, 0x63605c, 0x77736c, 0x8c877d, 0xa39d90]);
  const r = mulberry32(seed);
  const mort = R([0x2c2824, 0x36302a]);
  const rowsH = []; let acc = 0;
  while (acc < W) { let h = big ? 14 + Math.floor(r() * 4) : 9 + Math.floor(r() * 5); if (acc + h > W - 6) h = W - acc; rowsH.push([acc, h]); acc += h; }
  const stones = [];
  for (const [y0, h] of rowsH) {
    let x = Math.floor(r() * 10);
    const start = x;
    while (x < start + W) { const w = big ? 20 + Math.floor(r() * 14) : 11 + Math.floor(r() * 12); stones.push([x, y0, Math.min(w, start + W - x), h, r()]); x += w; }
  }
  P.fill((x, y) => mort[(x + y) & 1]);
  for (const [sx, sy, sw, sh, tone] of stones) {
    for (let y = 1; y < sh - 1; y++) for (let x = 1; x < sw - 1; x++) {
      const corner = (x === 1 || x === sw - 2) && (y === 1 || y === sh - 2);
      if (corner && r() < 0.6) continue;
      let t = 0.3 + tone * 0.4 + (tileNoise(((sx + x) / W) * 16, ((sy + y) / W) * 16, 16, seed) - 0.5) * 0.35;
      if (y === 1 || x === 1) t += 0.2;
      if (y === sh - 2 || x === sw - 2) t -= 0.2;
      P.set(sx + x, sy + y, ramp(pal, t, sx + x, sy + y));
    }
  }
  if (mossy) {
    const moss = R([0x334a1e, 0x45632a, 0x5a7c34]);
    P.fill((x, y) => {
      const m = nz(x, y, 4, W, 3, seed + 9) + (y / W) * 0.25;
      if (m > 0.62) { const c = P.get(x, y); if (c[0] > 50) return ramp(moss, (m - 0.62) * 3, x, y); }
      return null;
    });
  }
}

function brick(P, seed) {
  const W = P.w;
  const pal = R([0x5a2219, 0x6e2c1f, 0x823626, 0x96432f, 0xa9553a]);
  const r = mulberry32(seed);
  const tone = []; for (let i = 0; i < 256; i++) tone.push(r());
  P.fill((x, y) => {
    const row = Math.floor(y / 6), off = (row % 2) * 6, col = Math.floor((x + off) / 12);
    if (y % 6 === 5 || (x + off) % 12 === 11) return [92, 82, 74];
    let t = 0.2 + tone[(row * 7 + col) % 256] * 0.6 + (y % 6 === 0 ? 0.15 : 0);
    return ramp(pal, t, x, y);
  });
}

function metal(P, seed, palHex, brushed = true, scratches = 10) {
  const W = P.w;
  const pal = R(palHex);
  P.fill((x, y) => {
    let t = 0.5 + (nz(x, y, 2, W, 2, seed) - 0.5) * 0.5;
    if (brushed) t += (tileNoiseXY((x / W) * 2, (y / W) * 32, 2, 32, seed) - 0.5) * 0.35;
    return ramp(pal, t, x, y);
  });
  const r = mulberry32(seed);
  for (let i = 0; i < scratches; i++) {
    const x = Math.floor(r() * W), y = Math.floor(r() * W), l = 3 + Math.floor(r() * 6);
    for (let k = 0; k < l; k++) P.set(x + k, y + (k >> 2), pal[pal.length - 1]);
  }
}

function cloth(P, seed, base, fold = true) {
  const W = P.w; const b = hex(base);
  const pal = [0.55, 0.7, 0.85, 1.0, 1.12].map((f) => b.map((c) => clamp(Math.round(c * f), 0, 255)));
  P.fill((x, y) => {
    let t = 0.55 + ((x + y) % 2 ? 0.06 : -0.06) + (tileNoise((x / W) * 16, (y / W) * 16, 16, seed) - 0.5) * 0.3;
    if (fold) t += Math.sin((x / W) * Math.PI * 6) * 0.22;
    if (y > 54) t -= (y - 54) * 0.03;
    return ramp(pal, t, x, y, 0.6);
  });
}

function stripes(P, a, b) {
  const W = P.w; const ca = hex(a), cb = hex(b);
  P.fill((x, y) => {
    const c = (Math.floor(x / 8) % 2) ? ca : cb;
    const f = 0.82 + Math.sin((x / 8) * Math.PI) * 0.18 * ((Math.floor(x / 8) % 2) ? 1 : -1) * 0 + ((x % 8) < 1 ? -0.12 : 0) + (y > 56 ? -0.15 : 0) + ((x + y) % 2) * 0.03;
    return c.map((v) => clamp(Math.round(v * f), 0, 255));
  });
  for (let x = 0; x < W; x++) for (let y = 58; y < W; y++) if (((x + 4) % 8) > 5 && y > 60) P.set(x, y, [0, 0, 0], 0);
}

function banner(P, kind) {
  const W = P.w;
  const bg = { sun: 0x2c3f7a, bandit: 0x7a1f1a, hollow: 0x1b1a22 }[kind];
  cloth(P, 77, bg, true);
  const gold = R([0x9a6a1c, 0xd6a032, 0xf2cc5a]);
  // border
  for (let i = 0; i < W; i++) { P.set(i, 1, gold[1]); P.set(1, i, gold[1]); P.set(W - 2, i, gold[1]); P.set(i, 2, gold[0]); }
  const cx = 32, cy = 26;
  if (kind === 'sun') {
    for (let a = 0; a < 12; a++) { const an = a / 12 * Math.PI * 2; for (let rr = 9; rr < 15; rr++) P.set(cx + Math.round(Math.cos(an) * rr), cy + Math.round(Math.sin(an) * rr), gold[rr < 12 ? 2 : 1]); }
    for (let y = -8; y <= 8; y++) for (let x = -8; x <= 8; x++) { const d = x * x + y * y; if (d <= 64) P.set(cx + x, cy + y, d < 36 ? gold[2] : gold[1]); }
    P.set(cx - 3, cy - 2, gold[0]); P.set(cx + 3, cy - 2, gold[0]); P.line(cx - 3, cy + 3, cx + 3, cy + 3, gold[0]);
  } else if (kind === 'bandit') {
    const bk = R([0x1a1210, 0x2a1d18]);
    P.line(cx - 12, cy - 12, cx + 12, cy + 12, bk[0]); P.line(cx - 11, cy - 12, cx + 13, cy + 12, bk[1]);
    P.line(cx + 12, cy - 12, cx - 12, cy + 12, bk[0]); P.line(cx + 13, cy - 12, cx - 11, cy + 12, bk[1]);
    for (let y = -5; y <= 0; y++) for (let x = 0; x < 6 + y; x++) { P.set(cx - 12 + x, cy - 12 + y + 3, bk[0]); P.set(cx + 12 - x, cy - 12 + y + 3, bk[0]); }
    P.disc(cx, cy + 2, 6, [208, 196, 170]); P.set(cx - 2, cy + 1, bk[0]); P.set(cx + 2, cy + 1, bk[0]); P.line(cx - 2, cy + 5, cx + 2, cy + 5, bk[0]);
  } else {
    const pale = R([0x6a7a8a, 0x9ab0c0, 0xcfe4f0]);
    for (let a = 0; a < 64; a++) { const an = a / 64 * Math.PI * 2; P.set(cx + Math.round(Math.cos(an) * 12), cy + Math.round(Math.sin(an) * 12), pale[1]); P.set(cx + Math.round(Math.cos(an) * 11), cy + Math.round(Math.sin(an) * 11), pale[0]); }
    for (let x = -7; x <= 7; x++) { const h = Math.round(Math.sqrt(Math.max(0, 49 - x * x)) * 0.45); for (let y = -h; y <= h; y++) P.set(cx + x, cy + y, pale[2]); }
    P.disc(cx, cy, 2, [20, 20, 30]);
  }
  for (let x = 0; x < W; x++) for (let y = 52; y < W; y++) if (y > 52 + Math.abs(((x + 4) % 16) - 8)) P.set(x, y, [0, 0, 0], 0);
}

function windowTile(P) {
  const W = P.w;
  const glass = R([0x14202e, 0x1d3044, 0x2a4560, 0x3d6282, 0x6f93ad]);
  const lead = [26, 24, 26];
  P.fill((x, y) => {
    const u = x + y, v = x - y + 64;
    if (u % 10 === 0 || v % 10 === 0) return lead;
    let t = 0.3 + (1 - y / W) * 0.35 + ((x - y + 64) % 20 < 3 ? 0.3 : 0) + (dith(x, y) - 0.5) * 0.1;
    return ramp(glass, t, x, y);
  });
  const frame = R([0x2e1d12, 0x48301c, 0x5f4024]);
  for (let i = 0; i < W; i++) for (let k = 0; k < 4; k++) { const c = frame[k === 0 ? 0 : k === 3 ? 0 : 2]; P.set(i, k, c); P.set(i, W - 1 - k, c); P.set(k, i, c); P.set(W - 1 - k, i, c); }
  for (let i = 0; i < W; i++) { P.set(31, i, frame[1]); P.set(32, i, frame[2]); P.set(i, 31, frame[1]); P.set(i, 32, frame[2]); }
}

function doorTile(P) {
  planks(P, 90, R([0x2c1b10, 0x3c2616, 0x4e321d, 0x603e24, 0x704a2a]), true, 16);
  const iron = R([0x1b1b20, 0x2c2c33, 0x45454f, 0x5c5c66]);
  for (const sy of [10, 52]) for (let x = 2; x < 62; x++) for (let k = 0; k < 4; k++) P.set(x, sy + k, iron[k === 0 ? 3 : k === 3 ? 0 : 1 + (x % 7 === 0 ? 1 : 0)]);
  for (const sy of [11, 53]) for (let x = 6; x < 62; x += 9) { P.set(x, sy + 1, iron[3]); P.set(x, sy + 2, iron[0]); }
  // ring handle
  for (let a = 0; a < 20; a++) { const an = a / 20 * Math.PI * 2; P.set(48 + Math.round(Math.cos(an) * 4), 34 + Math.round(Math.sin(an) * 4), iron[a < 10 ? 3 : 1]); }
  for (let y = 0; y < 64; y++) { P.shade(0, y, 0.5); P.shade(63, y, 0.5); }
}

function barrelTile(P) {
  const W = P.w;
  const pal = R([0x3a2414, 0x4d311b, 0x613f23, 0x764e2c, 0x8b5e36, 0xa06f40]);
  const r = mulberry32(5);
  const tone = []; for (let i = 0; i < 16; i++) tone.push((r() - 0.5) * 0.35);
  P.fill((x, y) => {
    const s = Math.floor(x / 8), sx = x % 8;
    let t = 0.5 + tone[s] + tileNoiseXY((x / W) * 32, (y / W) * 4, 32, 4, 3) * 0.3 - 0.15;
    if (sx === 0) t = -1; else if (sx === 1) t += 0.15; else if (sx === 7) t -= 0.2;
    return ramp(pal, t, x, y, 0.5);
  });
}

function crateTile(P) {
  const W = P.w;
  planks(P, 31, R([0x4a3018, 0x5f3f20, 0x765029, 0x8c6033, 0xa2723e, 0xb5844a]), false, 8);
  const frame = R([0x3a2412, 0x523419, 0x6b4522, 0x7f532a]);
  const inFrame = (x, y) => x < 7 || x > W - 8 || y < 7 || y > W - 8;
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    if (inFrame(x, y)) {
      let t = (x < 1 || y < 1 || x > W - 2 || y > W - 2) ? 0 : (x < 2 || y < 2) ? 3 : (x > W - 3 || y > W - 3) ? 0 : 2;
      if (x === 6 || y === 6 || x === W - 7 || y === W - 7) t = 0;
      P.set(x, y, frame[t]);
    }
  }
  for (let i = 7; i < W - 7; i++) { for (let k = -2; k <= 2; k++) P.set(i, i + k, frame[k === -2 ? 3 : k === 2 ? 0 : 2]); }
  for (const [x, y] of [[3, 3], [W - 4, 3], [3, W - 4], [W - 4, W - 4]]) { P.set(x, y, [40, 40, 44]); P.set(x + 1, y, [120, 120, 128]); }
}

function hayTile(P, seed) {
  const W = P.w;
  const pal = R([0x7a5a1e, 0x9a7428, 0xb88f34, 0xd0a843, 0xe6c35a, 0xf2d87a]);
  P.fill((x, y) => ramp(pal, 0.45 + nz(x, y, 4, W, 3, seed) * 0.35 - 0.15, x, y));
  const r = mulberry32(seed);
  for (let i = 0; i < 500; i++) {
    const x = Math.floor(r() * W), y = Math.floor(r() * W), len = 3 + Math.floor(r() * 7), dir = r() < 0.5 ? 1 : -1;
    const c = pal[Math.floor(r() * 6)];
    for (let k = 0; k < len; k++) P.set(x + (r() < 0.3 ? dir * k : 0), y + k * (r() < 0.6 ? 0 : 1) + (k > 0 ? 0 : 0), c);
  }
}

function logEnd(P) {
  const W = P.w;
  const pal = R([0x5a3a1c, 0x7a5228, 0x96683a, 0xb08250, 0xc49a62]);
  P.fill((x, y) => {
    const d = Math.hypot(x - 31.5, y - 31.5);
    if (d > 31) return R([0x2e1d12])[0];
    if (d > 28) return R([0x3a2818])[0];
    let t = 0.55 + Math.sin(d * 1.3 + tileNoise(x / 8, y / 8, 8, 1) * 3) * 0.25 - d / 120;
    return ramp(pal, t, x, y);
  });
  for (let i = 0; i < 12; i++) P.set(31 + i, 31 + (i >> 1), [60, 36, 20]);
}

function iconSign(P, icon) {
  planks(P, 44, R([0x3b2615, 0x4c321b, 0x5f4022, 0x734e2a, 0x875d33]), false, 16);
  const W = P.w;
  for (let i = 0; i < W; i++) for (let k = 0; k < 3; k++) { P.set(i, k, [46, 30, 18]); P.set(i, W - 1 - k, [46, 30, 18]); P.set(k, i, [46, 30, 18]); P.set(W - 1 - k, i, [46, 30, 18]); }
  const g = R([0x8a5a14, 0xc8901e, 0xf0c040, 0xfff0a0]);
  const ic = R([0x1c1c22, 0x34343e, 0x5a5a68, 0x8a8a98]);
  if (icon === 'anvil') {
    P.rect(16, 22, 32, 6, ic[2]); P.rect(10, 22, 8, 4, ic[2]); P.rect(16, 22, 32, 1, ic[3]);
    P.rect(24, 28, 16, 10, ic[1]); P.rect(18, 38, 28, 6, ic[1]); P.rect(18, 43, 28, 1, ic[0]);
    P.rect(36, 10, 4, 10, g[1]); P.rect(30, 8, 16, 4, ic[2]);
  } else if (icon === 'mug') {
    P.rect(20, 20, 20, 26, g[1]); P.rect(20, 20, 20, 2, g[3]); P.rect(22, 24, 2, 20, g[2]);
    P.rect(40, 26, 6, 3, g[0]); P.rect(44, 26, 3, 14, g[0]); P.rect(40, 37, 6, 3, g[0]);
    P.rect(18, 15, 24, 6, [240, 236, 220]); P.rect(22, 12, 8, 4, [240, 236, 220]);
  } else if (icon === 'coin') {
    P.disc(32, 32, 14, g[1]); P.disc(32, 32, 11, g[2]); P.disc(30, 30, 3, g[3]);
    P.rect(30, 24, 4, 16, g[0]); P.rect(26, 26, 12, 3, g[0]); P.rect(26, 35, 12, 3, g[0]);
  } else if (icon === 'notice') {
    const paper = R([0xb8a27a, 0xd2bf96, 0xe8d9b4]);
    const r = mulberry32(9);
    for (const [px, py, pw, ph] of [[6, 6, 22, 26], [32, 8, 26, 20], [10, 36, 20, 22], [34, 32, 22, 26]]) {
      P.rect(px, py, pw, ph, paper[1]); P.rect(px, py, pw, 1, paper[2]); P.rect(px + pw - 1, py, 1, ph, paper[0]);
      for (let ly = py + 4; ly < py + ph - 3; ly += 3) for (let lx = px + 2; lx < px + pw - 3; lx++) if (r() < 0.7) P.set(lx, ly, [70, 52, 40]);
      P.set(px + (pw >> 1), py + 1, [180, 30, 30]);
    }
  }
}

function coals(P) {
  const W = P.w;
  const pal = R([0x140c0a, 0x2a1210, 0x6a1a0c, 0xc0400e, 0xf08a1c, 0xffd25a]);
  P.fill((x, y) => {
    const t = nz(x, y, 8, W, 3, 4);
    const v = tileNoise(x / 4, y / 4, 16, 2);
    return ramp(pal, t * t * 1.6 + (v > 0.7 ? 0.25 : 0), x, y, 1);
  });
}

function runeStone(P) {
  stoneWall(P, 61, R([0x23232c, 0x2e2e38, 0x3a3a46, 0x484856, 0x585866]), false, true);
  const glow = R([0x30d0e0, 0x80f0ff, 0xd0ffff]);
  const r = mulberry32(3);
  for (let g = 0; g < 6; g++) {
    const x0 = 8 + (g % 3) * 18, y0 = 10 + Math.floor(g / 3) * 26;
    for (let s = 0; s < 4; s++) {
      const x1 = x0 + Math.floor(r() * 10), y1 = y0 + Math.floor(r() * 16);
      P.line(x0 + Math.floor(r() * 8), y0 + Math.floor(r() * 4), x1, y1, glow[1]);
    }
    P.set(x0 + 4, y0 + 8, glow[2]);
  }
}

function tombTile(P) {
  stoneWall(P, 71, R([0x56565a, 0x67676a, 0x78787a, 0x8a8a8a, 0x9c9c98]), false, true);
  const W = P.w;
  P.fill((x, y) => ramp(R([0x5a5a5e, 0x6c6c6e, 0x7e7e7e, 0x908f8c]), 0.5 + (nz(x, y, 4, W, 3, 8) - 0.5) * 0.8, x, y));
  const eng = [52, 52, 56];
  P.rect(30, 8, 4, 22, eng); P.rect(22, 14, 20, 4, eng);
  for (let ly = 36; ly < 56; ly += 5) P.rect(16, ly, 32, 2, eng);
  const moss = R([0x45632a, 0x5a7c34]);
  for (let x = 0; x < W; x++) for (let y = 54; y < W; y++) if (hash3(x, y, 4) < (y - 54) / 10) P.set(x, y, moss[(x + y) & 1]);
}

function produce(P) {
  const W = P.w;
  P.fill((x, y) => [40, 26, 16]);
  const r = mulberry32(12);
  const apples = [R([0x6a1410, 0xa02018, 0xd03a24, 0xf07050]), R([0x5a6a14, 0x88a020, 0xb8cc3a, 0xe0ea80]), R([0x8a5a10, 0xc08a1c, 0xe8b83a, 0xfff0a0])];
  for (let i = 0; i < 40; i++) {
    const cx = Math.floor(r() * W), cy = Math.floor(r() * W), pal = apples[Math.floor(r() * 3)], rad = 3 + Math.floor(r() * 2);
    for (let y = -rad; y <= rad; y++) for (let x = -rad; x <= rad; x++) {
      const d = x * x + y * y; if (d > rad * rad) continue;
      const l = (-x - y) / (rad * 2) + 0.5 - d / (rad * rad * 3);
      P.set(cx + x, cy + y, ramp(pal, l, cx + x, cy + y));
    }
    P.set(cx, cy - rad, [50, 30, 10]);
  }
}

function bread(P) {
  const W = P.w;
  P.fill((x, y) => [60, 40, 24]);
  const pal = R([0x6a3a14, 0x8f5420, 0xb8742e, 0xd8984a, 0xf0c070]);
  const r = mulberry32(14);
  for (let i = 0; i < 14; i++) {
    const cx = Math.floor(r() * W), cy = Math.floor(r() * W), rx = 7 + Math.floor(r() * 3), ry = 4;
    for (let y = -ry; y <= ry; y++) for (let x = -rx; x <= rx; x++) {
      const d = (x * x) / (rx * rx) + (y * y) / (ry * ry); if (d > 1) continue;
      let l = 0.75 - d * 0.5 - y * 0.06;
      if ((x + 40) % 5 === 0 && Math.abs(y) < 2) l -= 0.3;
      P.set(cx + x, cy + y, ramp(pal, l, cx + x, cy + y));
    }
  }
}

function pottery(P) {
  const W = P.w;
  const pal = R([0x5a2a14, 0x7a3a1c, 0x9a4e28, 0xb86434, 0xcc7a46]);
  P.fill((x, y) => {
    let t = 0.5 + (nz(x, y, 4, W, 2, 5) - 0.5) * 0.4 + Math.sin(x / W * Math.PI * 2) * 0.15;
    if (y % 16 === 4 || y % 16 === 5) t = 0.05;
    if (y % 16 === 10 && x % 4 < 2) t = 0.95;
    return ramp(pal, t, x, y);
  });
}

function parchment(P) {
  const W = P.w;
  const pal = R([0x9a845c, 0xb8a27a, 0xd2bf96, 0xe8d9b4]);
  P.fill((x, y) => ramp(pal, 0.6 + (nz(x, y, 4, W, 3, 22) - 0.5) * 0.6 - (x < 3 || y < 3 || x > 60 || y > 60 ? 0.4 : 0), x, y));
}

function wheel(P) {
  const W = P.w;
  const pal = R([0x2e1d12, 0x4a311c, 0x654328, 0x7d5432]);
  P.fill((x, y) => {
    const dx = x - 31.5, dy = y - 31.5, d = Math.hypot(dx, dy);
    if (d > 31) return [0, 0, 0, 0];
    if (d > 26) return d > 30 ? [40, 40, 46] : ramp(pal, 0.6 + (d - 28) * 0.05, x, y);
    if (d < 5) return ramp(pal, 0.4, x, y);
    const a = Math.atan2(dy, dx), s = Math.abs(((a / (Math.PI * 2)) * 8 + 8) % 1 - 0.5);
    if (s > 0.42) return ramp(pal, 0.5, x, y);
    return [0, 0, 0, 0];
  });
}

function bones(P) {
  const W = P.w;
  P.fill((x, y) => ramp(R([0x2a2420, 0x3a322a, 0x4a4034]), nz(x, y, 4, W, 2, 3), x, y));
  const b = R([0x9c9480, 0xc4bca4, 0xe2dcc8]);
  const r = mulberry32(15);
  for (let i = 0; i < 18; i++) {
    const x0 = Math.floor(r() * W), y0 = Math.floor(r() * W), a = r() * Math.PI, l = 6 + Math.floor(r() * 8);
    const x1 = x0 + Math.round(Math.cos(a) * l), y1 = y0 + Math.round(Math.sin(a) * l);
    P.line(x0, y0, x1, y1, b[1]); P.line(x0, y0 + 1, x1, y1 + 1, b[0]);
    P.disc(x0, y0, 1, b[2]); P.disc(x1, y1, 1, b[2]);
  }
  for (let i = 0; i < 3; i++) { const cx = 10 + Math.floor(r() * 44), cy = 10 + Math.floor(r() * 44); P.disc(cx, cy, 4, b[2]); P.disc(cx, cy + 2, 3, b[1]); P.set(cx - 2, cy, [30, 26, 22]); P.set(cx + 2, cy, [30, 26, 22]); P.set(cx, cy + 3, [30, 26, 22]); }
}

function firewood(P) {
  const W = P.w;
  P.fill(() => [34, 22, 14]);
  const pal = R([0x6a4422, 0x8a5c30, 0xa8763e, 0xc4925a]);
  for (let row = 0; row < 6; row++) for (let col = 0; col < 7; col++) {
    const cx = col * 10 + (row % 2) * 5 + 3, cy = row * 11 + 5, rad = 4 + ((row * 7 + col) % 2);
    for (let y = -rad; y <= rad; y++) for (let x = -rad; x <= rad; x++) {
      const d = Math.hypot(x, y); if (d > rad) continue;
      P.set(cx + x, cy + y, d > rad - 1 ? [58, 38, 22] : ramp(pal, 0.5 + Math.sin(d * 2) * 0.25 + (-x - y) * 0.03, cx + x, cy + y));
    }
  }
}

function canvasTent(P) {
  cloth(P, 81, 0xb7a888, false);
  const r = mulberry32(81);
  for (let i = 0; i < 3; i++) {
    const x0 = Math.floor(r() * 48), y0 = Math.floor(r() * 48);
    const c = hex([0x8a7458, 0x9a8a68, 0x6a5a48][i]);
    for (let y = 0; y < 12; y++) for (let x = 0; x < 14; x++) P.set(x0 + x, y0 + y, (x === 0 || y === 0 || x === 13 || y === 11) && (x + y) % 2 ? [60, 50, 40] : c.map((v) => v + ((x + y) % 2) * 6));
  }
  const W = P.w;
  for (let x = 0; x < W; x++) for (let y = 0; y < W; y++) { const s = nz(x, y, 4, W, 3, 2); if (s > 0.65) P.shade(x, y, 0.85); }
}

function shutters(P, color) {
  planks(P, 55, null, true, 16);
  const c = hex(color);
  const W = P.w;
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const p = P.get(x, y); const l = (p[0] + p[1] + p[2]) / 3 / 140;
    const worn = nz(x, y, 8, W, 3, 6) > 0.68;
    if (!worn) P.set(x, y, c.map((v) => clamp(Math.round(v * (0.55 + l * 0.6)), 0, 255)));
  }
  for (let i = 4; i < 60; i++) for (let k = 0; k < 4; k++) P.set(i, 60 - i + k - 2, [50, 34, 20]);
}

function flowerBox(P) {
  const W = P.w;
  P.fill((x, y) => ramp(R([0x24160c, 0x34200f, 0x46301a]), nz(x, y, 8, W, 2, 3), x, y));
  const r = mulberry32(17);
  const leaf = R([0x2c4a1e, 0x3e6a26, 0x5a8a34]);
  const fl = [R([0xa01828, 0xe0304a, 0xff7a8a]), R([0xc08a10, 0xf0c020, 0xfff08a]), R([0x5a3aa0, 0x8a6ad8, 0xc0b0ff])];
  for (let i = 0; i < 160; i++) P.set(Math.floor(r() * W), Math.floor(r() * W), leaf[Math.floor(r() * 3)]);
  for (let i = 0; i < 26; i++) { const cx = Math.floor(r() * W), cy = Math.floor(r() * W), p = fl[i % 3]; P.set(cx, cy, p[1]); P.set(cx + 1, cy, p[0]); P.set(cx, cy - 1, p[2]); P.set(cx - 1, cy, p[1]); P.set(cx, cy + 1, p[0]); }
}

function lanternGlow(P) {
  const W = P.w;
  P.fill((x, y) => {
    const d = Math.hypot(x - 31.5, y - 31.5) / 32;
    const frame = x % 16 < 2 || y % 21 < 2;
    if (frame) return [30, 24, 20];
    return ramp(R([0xc06018, 0xf09a30, 0xffd070, 0xfff4c0]), 1 - d * 0.8, x, y);
  });
}

function leather(P, seed, base) {
  const W = P.w; const b = hex(base);
  const pal = [0.6, 0.75, 0.9, 1.0, 1.1].map((f) => b.map((c) => clamp(Math.round(c * f), 0, 255)));
  P.fill((x, y) => ramp(pal, 0.55 + (nz(x, y, 4, W, 3, seed) - 0.5) * 0.7 + (tileNoise(x / 2, y / 2, 32, seed) - 0.5) * 0.2, x, y));
}

function rope(P) {
  const W = P.w;
  const pal = R([0x5a4428, 0x7a5e38, 0x9a7a4a, 0xb8965e]);
  P.fill((x, y) => ramp(pal, 0.5 + Math.sin((x + y) * 0.9) * 0.35 + (dith(x, y) - 0.5) * 0.2, x, y));
}

function paintLeaves(P, seed, palHex, holes = 0.18, berries = null) {
  const W = P.w;
  const pal = R(palHex);
  const r = mulberry32(seed);
  const blobs = [];
  for (let i = 0; i < 7; i++) blobs.push([W * (0.22 + r() * 0.56), W * (0.22 + r() * 0.56), W * (0.16 + r() * 0.14)]);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    let best = -1, shade = 0;
    for (const [cx, cy, rad] of blobs) {
      const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy) / rad;
      const edge = 1 + (tileNoise(x / 3, y / 3, 64, seed) - 0.5) * 0.7;
      if (d < edge) { const s = (1 - d) * 0.5 + (-dx - dy * 1.3) / rad * 0.35 + 0.35; if (s > best) { best = s; shade = s; } }
    }
    if (best < 0) continue;
    if (hash3(x, y, seed) < holes && shade < 0.75) continue;
    // individual leaf clusters: 2x2 grain
    const g = hash3(x >> 1, y >> 1, seed + 1);
    P.set(x, y, ramp(pal, shade + (g - 0.5) * 0.35, x, y, 0.8));
  }
  // stray leaves on the rim
  for (let i = 0; i < 70; i++) {
    const a = r() * Math.PI * 2, b = blobs[Math.floor(r() * blobs.length)];
    const x = Math.round(b[0] + Math.cos(a) * b[2] * 1.15), y = Math.round(b[1] + Math.sin(a) * b[2] * 1.15);
    if (x > 0 && y > 0 && x < W - 1 && y < W - 1) P.set(x, y, pal[Math.floor(r() * pal.length)]);
  }
  if (berries) {
    const bc = R(berries);
    for (let i = 0; i < 26; i++) { const x = Math.floor(r() * W), y = Math.floor(r() * W); if (P.alpha(x, y) > 0) { P.set(x, y, bc[1]); P.set(x + 1, y, bc[0]); P.set(x, y - 1, bc[2]); } }
  }
}

function paintPineBranch(P, seed) {
  // u: trunk(0) -> tip(W); v: top(0) -> bottom. Drooping needle strands.
  const W = P.w, H = P.h;
  const top = R([0x46642a, 0x628432, 0x84a03a, 0xa8b848]);
  const mid = R([0x243a1c, 0x2e4822, 0x3a5828, 0x48682e]);
  const r = mulberry32(seed);
  const stemY = (x) => 10 + (x / W) * 12 + Math.sin(x / W * 3) * 2;
  for (let x = 0; x < W; x++) {
    const env = (1 - x / W) * 0.65 + 0.35;
    const sy = stemY(x);
    // needle strands
    for (let k = 0; k < 3; k++) {
      if (r() < 0.25) continue;
      const len = Math.floor((6 + r() * 22) * env);
      const sx = x + Math.floor((r() - 0.5) * 3);
      for (let i = 0; i < len; i++) {
        const y = Math.floor(sy + i - 2), xx = sx + (i > len * 0.6 ? 1 : 0);
        if (y >= H || xx >= W || xx < 0) break;
        const shade = 1 - i / len;
        P.set(xx, y, ramp(mid, shade * 0.9 + 0.1, xx, y, 0.9));
      }
    }
    // lit top needles
    const lh = Math.floor((2 + r() * 5) * env);
    for (let i = 0; i < lh; i++) { const y = Math.floor(sy - i); if (y >= 0) P.set(x, y, ramp(top, 0.4 + i / lh * 0.6 + (r() - 0.5) * 0.3, x, y)); }
    P.set(x, Math.floor(sy), x % 5 === 0 ? [74, 52, 30] : top[1]);
  }
  // break up silhouette
  for (let i = 0; i < 220; i++) { const x = Math.floor(r() * W), y = Math.floor(r() * H); if (y > stemY(x) + 3) P.set(x, y, [0, 0, 0], 0); }
}

function paintBlades(P, seed, palHex, count = 9, tipHex = null) {
  const W = P.w, H = P.h;
  const pal = R(palHex);
  const tip = tipHex ? R(tipHex) : null;
  const r = mulberry32(seed);
  for (let b = 0; b < count; b++) {
    const x0 = 2 + r() * (W - 4), lean = (r() - 0.5) * W * 0.5, h = H * (0.55 + r() * 0.45), wid = r() < 0.4 ? 2 : 1;
    for (let i = 0; i < h; i++) {
      const t = i / h; const y = H - 1 - i;
      const x = Math.round(x0 + lean * t * t);
      const c = ramp(pal, 0.15 + t * 0.85 + (r() - 0.5) * 0.15, x, y);
      P.set(x, y, c);
      if (wid > 1 && t < 0.6) P.set(x + 1, y, pal[Math.max(0, Math.floor(t * pal.length) - 1)]);
      if (tip && t > 0.82) P.set(x, y, tip[Math.floor(r() * tip.length)]);
    }
  }
}

function paintWheat(P, seed) {
  const W = P.w, H = P.h;
  const stem = R([0x7a5a1e, 0xa07a2a, 0xc49a3a]);
  const head = R([0x9a7020, 0xc89a34, 0xe8c050, 0xfae08a]);
  const r = mulberry32(seed);
  for (let b = 0; b < 7; b++) {
    const x0 = 2 + r() * (W - 4), lean = (r() - 0.5) * 8, h = H * (0.75 + r() * 0.25);
    let lx = 0, ly = 0;
    for (let i = 0; i < h; i++) {
      const t = i / h, y = H - 1 - i, x = Math.round(x0 + lean * t * t);
      P.set(x, y, ramp(stem, 0.2 + t * 0.8, x, y)); lx = x; ly = y;
    }
    for (let k = 0; k < 10; k++) {
      const y = ly + k, side = k % 2 ? 1 : -1;
      P.set(lx, y, head[Math.min(3, 1 + (k < 3 ? 2 : 0))]);
      P.set(lx + side, y, head[k % 3]);
      if (k < 2) P.set(lx, y - 2, head[3]);
    }
  }
}

function paintFlowers(P, seed) {
  const W = P.w, H = P.h;
  paintBlades(P, seed, [0x24401a, 0x2f5420, 0x3f6a28, 0x548232], 6);
  const r = mulberry32(seed + 1);
  const cols = [R([0xb01e2a, 0xe63a3a, 0xff7a6a]), R([0x2a3ab0, 0x4a6ae6, 0x9ab0ff]), R([0xc8c0b0, 0xf0ece0, 0xffffff]), R([0x8a3aa0, 0xb060d0, 0xe0a0ff]), R([0xc08010, 0xf0c020, 0xfff07a])];
  for (let f = 0; f < 6; f++) {
    const x0 = 3 + Math.floor(r() * (W - 6)), h = Math.floor(H * (0.45 + r() * 0.45));
    for (let i = 0; i < h; i++) P.set(x0 + (i > h * 0.7 ? 1 : 0), H - 1 - i, [52, 96, 40]);
    const pal = cols[Math.floor(r() * cols.length)], cx = x0 + 1, cy = H - 1 - h;
    P.set(cx, cy, pal[1]); P.set(cx - 1, cy, pal[0]); P.set(cx + 1, cy, pal[1]); P.set(cx, cy - 1, pal[2]); P.set(cx, cy + 1, pal[0]);
    if (r() < 0.5) { P.set(cx - 1, cy - 1, pal[2]); P.set(cx + 1, cy + 1, pal[0]); }
    P.set(cx, cy, [250, 220, 90]);
  }
}

function paintFern(P, seed) {
  const W = P.w, H = P.h;
  const pal = R([0x1e3418, 0x2a4a1e, 0x3a6226, 0x527e30, 0x6e9a3a]);
  const r = mulberry32(seed);
  for (let i = 0; i < H; i++) {
    const t = i / H, y = H - 1 - i, x = Math.round(W / 2 + Math.sin(t * 2) * 3);
    P.set(x, y, pal[1]);
    if (i % 3 === 0) {
      const len = Math.floor((1 - Math.abs(t - 0.45) * 1.6) * W * 0.45);
      for (let k = 1; k < len; k++) { P.set(x + k, y + Math.floor(k / 4), ramp(pal, 0.4 + t * 0.5, x + k, y)); P.set(x - k, y + Math.floor(k / 4), ramp(pal, 0.3 + t * 0.5, x - k, y)); }
    }
  }
}


// Bottom 6 rows of each foliage card texture hold an opaque bark strip so a
// whole tree (trunk + foliage) renders with one material / one draw call.
function barkStrip(P, kind) {
  const pals = {
    pine: R([0x2a1810, 0x3a2216, 0x4e2e1c, 0x643c24]),
    birch: R([0x9a968a, 0xc8c4b6, 0xe6e2d6, 0xf4f2ea]),
    oak: R([0x2a241c, 0x3a3226, 0x4c4232, 0x5e5240]),
    dead: R([0x2e2620, 0x40362c, 0x544838, 0x665a48]),
  };
  const pal = pals[kind];
  for (let y = P.h - 6; y < P.h; y++) for (let x = 0; x < P.w; x++) {
    let t = 0.5 + (tileNoiseXY(x / 4, y, 16, 6, 3) - 0.5) * 0.7;
    if (kind === 'birch' && hash3(x >> 2, 0, 7) < 0.3 && (x % 4) < 3) t = -1;
    P.set(x, y, kind === 'birch' && t < 0 ? [30, 28, 26] : ramp(pal, t, x, y));
  }
}
function birchBark(P) {
  const W = P.w;
  const pal = R([0x9a968a, 0xc8c4b6, 0xe6e2d6, 0xf4f2ea]);
  P.fill((x, y) => ramp(pal, 0.65 + (nz(x, y, 4, W, 2, 51) - 0.5) * 0.4, x, y));
  const r = mulberry32(51);
  for (let i = 0; i < 40; i++) { const x = Math.floor(r() * W), y = Math.floor(r() * W), l = 2 + Math.floor(r() * 6); for (let k = 0; k < l; k++) P.set(x + k, y, [34, 30, 28]); if (r() < 0.5) P.set(x + 1, y + 1, [70, 64, 58]); }
}

// ---------------------------------------------------------------------------
// Character atlas painters (32x32 tiles)
// ---------------------------------------------------------------------------
function cFace(P, opt) {
  const skin = opt.skin || R([0x6a3a24, 0x8a5034, 0xa86a48, 0xc8875e, 0xe0a07a]);
  const W = P.w;
  P.fill((x, y) => ramp(skin, 0.62 + (nz(x, y, 4, W, 2, 3) - 0.5) * 0.2 - Math.abs(x - 15.5) * 0.012, x, y));
  const hair = opt.hair ? R(opt.hair) : null;
  if (hair) for (let y = 0; y < 7; y++) for (let x = 0; x < W; x++) if (y < 5 || hash3(x, y, 1) < 0.5) P.set(x, y, ramp(hair, 0.5 + (hash3(x, y, 2) - 0.5) * 0.6, x, y));
  // brows & eyes
  const eyeY = 12;
  const brow = hair ? hair[0] : [50, 30, 20];
  P.rect(7, eyeY - 2, 6, 1, brow); P.rect(19, eyeY - 2, 6, 1, brow);
  if (opt.glow) { P.rect(8, eyeY, 4, 2, [140, 240, 255]); P.rect(20, eyeY, 4, 2, [140, 240, 255]); }
  else {
    P.rect(8, eyeY, 4, 2, [235, 230, 220]); P.rect(20, eyeY, 4, 2, [235, 230, 220]);
    P.rect(10, eyeY, 2, 2, [40, 50, 70]); P.rect(20, eyeY, 2, 2, [40, 50, 70]);
    P.rect(8, eyeY + 2, 4, 1, skin[1]); P.rect(20, eyeY + 2, 4, 1, skin[1]);
  }
  // nose
  P.rect(15, eyeY + 1, 2, 6, skin[3]); P.rect(17, eyeY + 2, 1, 5, skin[1]); P.rect(14, eyeY + 6, 4, 1, skin[1]);
  // mouth
  P.rect(12, 23, 8, 1, [110, 50, 40]); P.rect(13, 24, 6, 1, skin[2]);
  if (opt.beard) {
    const b = R(opt.beard);
    for (let y = 18; y < 32; y++) for (let x = 3; x < 29; x++) {
      const inMouth = y >= 22 && y <= 24 && x > 11 && x < 20;
      if (inMouth) continue;
      const shape = y > 20 || (x < 9 || x > 22);
      if (shape && hash3(x, y, 9) < 0.92) P.set(x, y, ramp(b, 0.3 + (hash3(x >> 1, y, 3)) * 0.6 - (y - 18) * 0.02, x, y));
    }
  }
  if (opt.mustache) { const b = R(opt.mustache); P.rect(10, 21, 12, 2, b[1]); P.rect(9, 22, 2, 3, b[0]); P.rect(21, 22, 2, 3, b[0]); }
  if (opt.mask) { const m = R(opt.mask); for (let y = 18; y < 32; y++) for (let x = 0; x < W; x++) P.set(x, y, ramp(m, 0.5 + Math.sin(x * 0.8 + y * 0.3) * 0.2, x, y)); }
  if (opt.soot) for (let i = 0; i < 40; i++) P.shade(Math.floor(hash3(i, 1, 5) * 32), Math.floor(hash3(i, 2, 5) * 32), 0.7);
  if (opt.scar) P.line(20, 6, 25, 20, [140, 60, 50]);
}

function cSkull(P) {
  const bone = R([0x6a6252, 0x8c846e, 0xb0a88e, 0xd4ccb2, 0xeee8d4]);
  const W = P.w;
  P.fill((x, y) => ramp(bone, 0.7 + (nz(x, y, 4, W, 2, 5) - 0.5) * 0.3, x, y));
  P.rect(6, 10, 8, 8, [20, 16, 14]); P.rect(18, 10, 8, 8, [20, 16, 14]);
  P.rect(9, 13, 2, 2, [255, 120, 40]); P.rect(21, 13, 2, 2, [255, 120, 40]);
  P.rect(14, 18, 4, 4, [30, 24, 20]);
  for (let x = 8; x < 24; x += 2) { P.rect(x, 24, 1, 5, [40, 34, 28]); }
  P.rect(8, 23, 16, 1, bone[1]);
}

function cHelmHollow(P) {
  metal(P, 21, [0x0e0e14, 0x17171f, 0x22222c, 0x30303c, 0x464656], false, 4);
  P.rect(4, 12, 24, 3, [6, 6, 10]); P.rect(15, 15, 2, 12, [6, 6, 10]);
  P.rect(7, 12, 6, 2, [120, 230, 255]); P.rect(19, 12, 6, 2, [120, 230, 255]);
  for (let y = 18; y < 28; y += 3) for (let x = 6; x < 26; x += 3) if (x < 14 || x > 18) P.set(x, y, [5, 5, 8]);
}

function chainmail(P) {
  const W = P.w;
  const pal = R([0x1e2028, 0x3a3e48, 0x5e636e, 0x8a909a, 0xb8bec6]);
  P.fill((x, y) => {
    const rx = (x + (Math.floor(y / 2) % 2) * 1) % 3, ry = y % 2;
    let t = rx === 0 ? 0.1 : ry === 0 ? 0.75 : 0.45;
    t += (nz(x, y, 4, W, 2, 7) - 0.5) * 0.4;
    return ramp(pal, t, x, y, 0.3);
  });
}

function plate(P, seed, palHex) {
  metal(P, seed, palHex, true, 4);
  const W = P.w;
  const pal = R(palHex);
  for (let x = 0; x < W; x++) { P.set(x, 0, pal[pal.length - 1]); P.set(x, 15, pal[0]); P.set(x, 16, pal[pal.length - 1]); P.set(x, 31, pal[0]); }
  for (const [x, y] of [[3, 3], [28, 3], [3, 19], [28, 19]]) { P.set(x, y, pal[pal.length - 1]); P.set(x + 1, y + 1, pal[0]); }
}

function tabard(P, base, emblem) {
  cloth(P, 33, base, true);
  if (emblem === 'sun') {
    const g = R([0xa87018, 0xe0a832, 0xffd860]);
    P.disc(16, 13, 5, g[1]); P.disc(15, 12, 3, g[2]);
    for (let a = 0; a < 8; a++) { const an = a / 8 * Math.PI * 2; P.set(16 + Math.round(Math.cos(an) * 8), 13 + Math.round(Math.sin(an) * 8), g[0]); P.set(16 + Math.round(Math.cos(an) * 7), 13 + Math.round(Math.sin(an) * 7), g[1]); }
  } else if (emblem === 'patch') {
    P.rect(4, 18, 8, 7, [92, 74, 54]); P.rect(20, 5, 6, 6, [60, 50, 40]);
  }
  for (let x = 0; x < 32; x++) P.set(x, 31, [40, 30, 24]);
}

function fur(P, seed, palHex, dir = 1) {
  const W = P.w;
  const pal = R(palHex);
  P.fill((x, y) => ramp(pal, 0.5 + (nz(x, y, 4, W, 2, seed) - 0.5) * 0.5, x, y));
  const r = mulberry32(seed);
  for (let i = 0; i < 140; i++) {
    const x = Math.floor(r() * W), y = Math.floor(r() * W), l = 2 + Math.floor(r() * 3), c = pal[Math.floor(r() * pal.length)];
    for (let k = 0; k < l; k++) P.set(x + (k > 1 ? dir : 0), y + k, c);
  }
}

function wolfFace(P) {
  fur(P, 42, [0x2e2c2e, 0x4a4648, 0x6a6466, 0x8c8686, 0xb0aaa6]);
  P.rect(6, 10, 6, 3, [230, 190, 60]); P.rect(20, 10, 6, 3, [230, 190, 60]);
  P.rect(8, 10, 2, 3, [10, 10, 10]); P.rect(22, 10, 2, 3, [10, 10, 10]);
  P.rect(12, 22, 8, 5, [20, 18, 18]); P.rect(13, 22, 6, 2, [50, 46, 46]);
  for (let x = 9; x < 23; x += 3) { P.set(x, 28, [230, 226, 210]); P.set(x, 29, [200, 196, 180]); }
}

function sheepFace(P) {
  const W = P.w;
  P.fill((x, y) => ramp(R([0x1e1a18, 0x2e2826, 0x403836, 0x564c48]), 0.5 + (nz(x, y, 4, W, 2, 3) - 0.5) * 0.4, x, y));
  P.rect(6, 11, 5, 3, [220, 210, 160]); P.rect(21, 11, 5, 3, [220, 210, 160]); P.rect(8, 12, 2, 1, [10, 10, 10]); P.rect(22, 12, 2, 1, [10, 10, 10]);
  P.rect(12, 24, 8, 3, [90, 70, 70]);
}

function wool(P) {
  const W = P.w;
  const pal = R([0x8a8270, 0xaaa290, 0xc8c0ac, 0xe0dac8, 0xf4f0e4]);
  P.fill((x, y) => {
    const c = tileNoise(x / 3, y / 3, 32 / 3 | 0 || 10, 5);
    const curl = Math.sin(x * 1.3 + Math.sin(y * 0.9) * 2) * Math.sin(y * 1.1);
    return ramp(pal, 0.55 + curl * 0.25 + (c - 0.5) * 0.3, x, y);
  });
}

function feathers(P, base) {
  const W = P.w; const b = hex(base);
  const pal = [0.55, 0.7, 0.85, 1, 1.08].map((f) => b.map((c) => clamp(Math.round(c * f), 0, 255)));
  P.fill((x, y) => { const row = y % 6; return ramp(pal, 0.85 - row * 0.1 + (hash3(Math.floor((x + (Math.floor(y / 6) % 2) * 3) / 6), Math.floor(y / 6), 1) - 0.5) * 0.3, x, y); });
}

function chickenFace(P) {
  feathers(P, 0xf0ece0);
  P.rect(6, 10, 4, 4, [20, 20, 20]); P.rect(22, 10, 4, 4, [20, 20, 20]); P.set(7, 11, [255, 255, 255]); P.set(23, 11, [255, 255, 255]);
  P.rect(12, 14, 8, 6, [230, 160, 40]); P.rect(13, 19, 6, 2, [200, 120, 30]);
  P.rect(13, 22, 6, 6, [200, 30, 30]); P.rect(11, 0, 10, 6, [220, 30, 30]);
}

function belt(P) {
  leather(P, 31, 0x3a2414);
  P.rect(0, 9, 32, 14, [60, 38, 22]); P.rect(0, 9, 32, 1, [96, 64, 38]); P.rect(0, 22, 32, 1, [30, 18, 10]);
  P.rect(12, 8, 8, 16, [200, 160, 60]); P.rect(14, 10, 4, 12, [60, 38, 22]); P.rect(12, 8, 8, 1, [250, 220, 120]);
}

function bladeTile(P, palHex) {
  const W = P.w;
  const pal = R(palHex);
  P.fill((x, y) => {
    let t = x < 16 ? 0.35 + x / 16 * 0.5 : 0.85 - (x - 16) / 16 * 0.6;
    if (x === 15 || x === 16) t = 0.98;
    t += (tileNoiseXY(x / 4, y / 1, 8, 32, 3) - 0.5) * 0.12;
    return ramp(pal, t, x, y, 0.4);
  });
}

// ---------------------------------------------------------------------------
// Texture factories
// ---------------------------------------------------------------------------
function toTexture(P, { repeat = true, mip = true, srgb = true, flip = true } = {}) {
  let data = P.d;
  if (flip) {
    data = new Uint8Array(P.d.length);
    const row = P.w * 4;
    for (let y = 0; y < P.h; y++) data.set(P.d.subarray(y * row, (y + 1) * row), (P.h - 1 - y) * row);
  }
  const t = new THREE.DataTexture(data, P.w, P.h, THREE.RGBAFormat);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = mip ? THREE.NearestMipmapNearestFilter : THREE.NearestFilter;
  t.generateMipmaps = mip;
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 1;
  t.needsUpdate = true;
  return t;
}

const make = (w, h, fn, opts) => { const P = new Pix(w, h); fn(P); return toTexture(P, opts); };

// World atlas tile indices
export const T = {
  PLASTER: 0, PLASTER_CREAM: 1, PLASTER_OCHRE: 2, TIMBER: 3, PLANKS: 4, PLANKS_V: 5, ROOF_RED: 6, ROOF_BROWN: 7,
  ROOF_SLATE: 8, THATCH: 9, STONE: 10, STONE_MOSS: 11, COBBLE: 12, CASTLE: 13, ROCK: 14, IRON: 15,
  GOLD: 16, WINDOW: 17, DOOR: 18, BARREL: 19, CRATE: 20, HAY: 21, CLOTH_RED: 22, CLOTH_BLUE: 23,
  CLOTH_CREAM: 24, AWNING_RED: 25, AWNING_BLUE: 26, BANNER_SUN: 27, BANNER_BANDIT: 28, BANNER_HOLLOW: 29, LOG_END: 30, BARK: 31,
  DIRT: 32, GRASS: 33, ROPE: 34, COALS: 35, BRICK: 36, TOMB: 37, RUNE: 38, BURLAP: 39,
  PRODUCE: 40, BREAD: 41, POTTERY: 42, STEEL: 43, RUST: 44, LEATHER: 45, PARCHMENT: 46, NOTICE: 47,
  SIGN_ANVIL: 48, SIGN_MUG: 49, SIGN_COIN: 50, BIRCH: 51, WHEEL: 52, FLOWERBOX: 53, CASTLE_DARK: 54, SHUTTER_GREEN: 55,
  SHUTTER_BLUE: 56, TENT: 57, BONES: 58, FIREWOOD: 59, CLOTH_GREEN: 60, LANTERN: 61, WHITE: 62, BLACK: 63,
};

// Character atlas tile indices
export const C = {
  SKIN: 0, SKIN_TAN: 1, FACE: 2, FACE_BEARD: 3, FACE_BANDIT: 4, FACE_OLD: 5, HAIR_BROWN: 6, HAIR_BLOND: 7,
  MAIL: 8, PLATE: 9, PLATE_DARK: 10, LEATHER: 11, LEATHER_DARK: 12, CLOTH_RED: 13, CLOTH_BLUE: 14, CLOTH_GREEN: 15,
  LINEN: 16, CLOTH_BROWN: 17, APRON: 18, FUR_GREY: 19, FUR_DARK: 20, WOLF_FACE: 21, BONE: 22, SKULL: 23,
  GOLD_TRIM: 24, HOLLOW_HELM: 25, WOOL: 26, SHEEP_FACE: 27, FEATHER: 28, CHICKEN_FACE: 29, BOOTS: 30, BELT: 31,
  WOOD: 32, BLADE: 33, RUST: 34, GOLD: 35, HOOD: 36, TABARD_SUN: 37, TABARD_BANDIT: 38, STRAW: 39,
  GLOW: 40, FUR_BROWN: 41, FACE_SMITH: 42, FACE_WOMAN: 43, HAIR_RED: 44, CLOTH_PURPLE: 45, CLOTH_YELLOW: 46, BLADE_DARK: 47,
  FACE_PRIEST: 48, SHIELD_WOOD: 49, BLACK: 50, BLADE_SUN: 51, HORN: 52,
};

export function buildTextures() {
  const tex = {};
  tex.grass = make(64, 64, (P) => paintGrass(P, 1));
  tex.dryGrass = make(64, 64, (P) => paintGrass(P, 2, 1));
  tex.dirt = make(64, 64, (P) => paintDirt(P, 3));
  tex.mud = make(64, 64, (P) => paintDirt(P, 4, true));
  tex.field = make(64, 64, (P) => paintField(P, 5));
  tex.rock = make(64, 64, (P) => paintRock(P, 6));
  tex.snow = make(64, 64, (P) => paintSnow(P, 7));
  tex.forest = make(64, 64, (P) => paintForestFloor(P, 8));
  tex.sand = make(64, 64, (P) => paintSand(P, 9));
  tex.cobble = make(64, 64, (P) => paintCobble(P, 10));
  // noise texture for dithered splat edges (1 texel = 1/16 m when sampled at wuv*0.25)
  tex.noise = make(64, 64, (P) => P.fill((x, y) => { const v = Math.floor((tileNoise(x / 4, y / 4, 16, 3) * 0.6 + hash3(x, y, 2) * 0.4) * 255); return [v, Math.floor(hash3(x, y, 5) * 255), Math.floor(tileFbm(x / 16, y / 16, 4, 3, 9) * 255)]; }), { srgb: false, mip: false, flip: false });

  // Foliage cards
  const nomip = { mip: false, repeat: false };
  tex.pine = make(64, 64, (P) => { paintPineBranch(P, 3); barkStrip(P, 'pine'); }, nomip);
  tex.pineDark = make(64, 64, (P) => { paintPineBranch(P, 9); barkStrip(P, 'pine'); }, nomip);
  tex.leavesAutumn = make(64, 64, (P) => { paintLeaves(P, 4, [0x6a2a0c, 0x9a4412, 0xc8661a, 0xe8902a, 0xf6b83e, 0xffdc6a]); barkStrip(P, 'birch'); }, nomip);
  tex.leavesGold = make(64, 64, (P) => { paintLeaves(P, 14, [0x7a4a10, 0xa8701a, 0xd09a26, 0xeec03a, 0xfadc5e, 0xfff09a]); barkStrip(P, 'birch'); }, nomip);
  tex.leavesGreen = make(64, 64, (P) => { paintLeaves(P, 5, [0x182e14, 0x22421a, 0x2e5820, 0x406e28, 0x5a8a32, 0x7aa43e]); barkStrip(P, 'oak'); }, nomip);
  tex.leavesBush = make(64, 64, (P) => { paintLeaves(P, 6, [0x142612, 0x1e3818, 0x2a4c1e, 0x3a6226, 0x527a30], 0.12, [0x701018, 0xb02030, 0xff6a6a]); barkStrip(P, 'oak'); }, nomip);
  tex.leavesDead = make(64, 64, (P) => { paintLeaves(P, 7, [0x3a2a1a, 0x4e3a22, 0x64482a, 0x7a5a34], 0.4); barkStrip(P, 'dead'); }, nomip);
  tex.blades = make(32, 64, (P) => paintBlades(P, 7, [0x2e4a1c, 0x3c6022, 0x4e782a, 0x689432, 0x86ae3c, 0xa8c650], 9, [0xc8cc60, 0xb8c454]), nomip);
  tex.bladesDry = make(32, 64, (P) => paintBlades(P, 8, [0x5a4a1a, 0x7a6424, 0x9a7e2e, 0xbc9a3a, 0xd8b850, 0xf0d470], 8, [0xf6e09a, 0xffeebb]), nomip);
  tex.wheat = make(32, 64, (P) => paintWheat(P, 9), nomip);
  tex.flowers = make(32, 32, (P) => paintFlowers(P, 10), nomip);
  tex.fern = make(32, 32, (P) => paintFern(P, 11), nomip);

  // World atlas 512x512 (8x8 tiles of 64px)
  const A = new Pix(512, 512);
  const tile = (i, fn) => { const P = new Pix(64, 64); fn(P); A.blit(P, (i % 8) * 64, Math.floor(i / 8) * 64); };
  tile(T.PLASTER, (P) => plaster(P, 2, 0xe4dccb));
  tile(T.PLASTER_CREAM, (P) => plaster(P, 3, 0xe2cfa4));
  tile(T.PLASTER_OCHRE, (P) => plaster(P, 4, 0xd0a868));
  tile(T.TIMBER, (P) => timber(P, 5));
  tile(T.PLANKS, (P) => planks(P, 6));
  tile(T.PLANKS_V, (P) => planks(P, 7, null, true));
  tile(T.ROOF_RED, (P) => roofTiles(P, 8, [0x4a1812, 0x6a2418, 0x86301f, 0xa03e28, 0xb85234, 0xcc6a44]));
  tile(T.ROOF_BROWN, (P) => roofTiles(P, 9, [0x3a2416, 0x4e301c, 0x644024, 0x7a502e, 0x8e6038, 0xa47244]));
  tile(T.ROOF_SLATE, (P) => roofTiles(P, 10, [0x1e2234, 0x283048, 0x343e5c, 0x424e70, 0x546286, 0x6a7a9e]));
  tile(T.THATCH, (P) => thatch(P, 11));
  tile(T.STONE, (P) => stoneWall(P, 12));
  tile(T.STONE_MOSS, (P) => stoneWall(P, 13, null, true));
  tile(T.COBBLE, (P) => paintCobble(P, 14));
  tile(T.CASTLE, (P) => stoneWall(P, 15, R([0x4e4a46, 0x625d57, 0x78726a, 0x8e877c, 0xa49c8e, 0xb8b0a0]), false, true));
  tile(T.ROCK, (P) => paintRock(P, 16));
  tile(T.IRON, (P) => metal(P, 17, [0x14141a, 0x1e1e26, 0x2a2a34, 0x383844, 0x4a4a58]));
  tile(T.GOLD, (P) => metal(P, 18, [0x6a4210, 0x9a6418, 0xc88e26, 0xe8b440, 0xfad870]));
  tile(T.WINDOW, (P) => windowTile(P));
  tile(T.DOOR, (P) => doorTile(P));
  tile(T.BARREL, (P) => barrelTile(P));
  tile(T.CRATE, (P) => crateTile(P));
  tile(T.HAY, (P) => hayTile(P, 19));
  tile(T.CLOTH_RED, (P) => cloth(P, 20, 0x9a2a22));
  tile(T.CLOTH_BLUE, (P) => cloth(P, 21, 0x2e4a8a));
  tile(T.CLOTH_CREAM, (P) => cloth(P, 22, 0xd8ccb0));
  tile(T.AWNING_RED, (P) => stripes(P, 0xa83228, 0xe8dcc0));
  tile(T.AWNING_BLUE, (P) => stripes(P, 0x2e5296, 0xe8dcc0));
  tile(T.BANNER_SUN, (P) => banner(P, 'sun'));
  tile(T.BANNER_BANDIT, (P) => banner(P, 'bandit'));
  tile(T.BANNER_HOLLOW, (P) => banner(P, 'hollow'));
  tile(T.LOG_END, (P) => logEnd(P));
  tile(T.BARK, (P) => fur(P, 31, [0x2a1c12, 0x3a2a1a, 0x4a3824, 0x5c4630, 0x6e563c]));
  tile(T.DIRT, (P) => paintDirt(P, 32));
  tile(T.GRASS, (P) => paintGrass(P, 33));
  tile(T.ROPE, (P) => rope(P));
  tile(T.COALS, (P) => coals(P));
  tile(T.BRICK, (P) => brick(P, 36));
  tile(T.TOMB, (P) => tombTile(P));
  tile(T.RUNE, (P) => runeStone(P));
  tile(T.BURLAP, (P) => cloth(P, 39, 0x9a8058, false));
  tile(T.PRODUCE, (P) => produce(P));
  tile(T.BREAD, (P) => bread(P));
  tile(T.POTTERY, (P) => pottery(P));
  tile(T.STEEL, (P) => metal(P, 43, [0x4a5260, 0x687282, 0x8c96a6, 0xb4bcc8, 0xdce2ea]));
  tile(T.RUST, (P) => metal(P, 44, [0x3a1e12, 0x5a2e18, 0x7a4022, 0x8e5a34, 0x6a6058], false, 20));
  tile(T.LEATHER, (P) => leather(P, 45, 0x6a4024));
  tile(T.PARCHMENT, (P) => parchment(P));
  tile(T.NOTICE, (P) => iconSign(P, 'notice'));
  tile(T.SIGN_ANVIL, (P) => iconSign(P, 'anvil'));
  tile(T.SIGN_MUG, (P) => iconSign(P, 'mug'));
  tile(T.SIGN_COIN, (P) => iconSign(P, 'coin'));
  tile(T.BIRCH, (P) => birchBark(P));
  tile(T.WHEEL, (P) => wheel(P));
  tile(T.FLOWERBOX, (P) => flowerBox(P));
  tile(T.CASTLE_DARK, (P) => stoneWall(P, 54, R([0x24232a, 0x302e36, 0x3c3a44, 0x4a4852, 0x5a5862, 0x6c6a72]), true, true));
  tile(T.SHUTTER_GREEN, (P) => shutters(P, 0x3e6a4a));
  tile(T.SHUTTER_BLUE, (P) => shutters(P, 0x3a5a8a));
  tile(T.TENT, (P) => canvasTent(P));
  tile(T.BONES, (P) => bones(P));
  tile(T.FIREWOOD, (P) => firewood(P));
  tile(T.CLOTH_GREEN, (P) => cloth(P, 60, 0x3e6a34));
  tile(T.LANTERN, (P) => lanternGlow(P));
  tile(T.WHITE, (P) => P.fill(() => [235, 235, 235]));
  tile(T.BLACK, (P) => P.fill(() => [16, 16, 18]));
  tex.atlas = toTexture(A, { repeat: false, mip: true });
  tex.atlasTiles = 8;

  // Character atlas 256x256 (8x8 tiles of 32px)
  const CA = new Pix(256, 256);
  const ct = (i, fn) => { const P = new Pix(32, 32); fn(P); CA.blit(P, (i % 8) * 32, Math.floor(i / 8) * 32); };
  const skinPal = R([0x6a3a24, 0x8a5034, 0xa86a48, 0xc8875e, 0xe0a07a]);
  const tanPal = R([0x4a2a18, 0x64381e, 0x7e4c2c, 0x9a6440, 0xb47a52]);
  ct(C.SKIN, (P) => P.fill((x, y) => ramp(skinPal, 0.62 + (hash3(x, y, 1) - 0.5) * 0.2, x, y)));
  ct(C.SKIN_TAN, (P) => P.fill((x, y) => ramp(tanPal, 0.62 + (hash3(x, y, 1) - 0.5) * 0.2, x, y)));
  ct(C.FACE, (P) => cFace(P, { hair: [0x2a1a10, 0x3e2816, 0x56381e] }));
  ct(C.FACE_BEARD, (P) => cFace(P, { hair: [0x3a2010, 0x5a3418, 0x7a4a22], beard: [0x3a2010, 0x5a3418, 0x7a4a22] }));
  ct(C.FACE_BANDIT, (P) => cFace(P, { skin: tanPal, mask: [0x2a1a14, 0x3a2a20, 0x4a382a], scar: true }));
  ct(C.FACE_OLD, (P) => cFace(P, { hair: [0x8a8a8a, 0xb0b0ac, 0xd8d8d0], beard: [0x9a9a96, 0xc0c0ba, 0xe8e8e0] }));
  ct(C.HAIR_BROWN, (P) => fur(P, 6, [0x24160c, 0x342010, 0x482c16, 0x5e3a1e]));
  ct(C.HAIR_BLOND, (P) => fur(P, 7, [0x8a6a2a, 0xa88234, 0xc8a044, 0xe0c060]));
  ct(C.MAIL, chainmail);
  ct(C.PLATE, (P) => plate(P, 9, [0x3a404c, 0x58606e, 0x7c8696, 0xa6b0be, 0xd4dae2]));
  ct(C.PLATE_DARK, (P) => plate(P, 10, [0x0c0c12, 0x16161e, 0x22222c, 0x30303e, 0x4a4a5c]));
  ct(C.LEATHER, (P) => leather(P, 11, 0x6a4226));
  ct(C.LEATHER_DARK, (P) => { leather(P, 12, 0x3a2618); for (let y = 3; y < 32; y += 7) for (let x = 3; x < 32; x += 7) { P.set(x, y, [170, 160, 140]); P.set(x + 1, y + 1, [40, 30, 20]); } });
  ct(C.CLOTH_RED, (P) => cloth(P, 13, 0x8a2420));
  ct(C.CLOTH_BLUE, (P) => cloth(P, 14, 0x2a467e));
  ct(C.CLOTH_GREEN, (P) => cloth(P, 15, 0x3e5a2a));
  ct(C.LINEN, (P) => cloth(P, 16, 0xcabc9c));
  ct(C.CLOTH_BROWN, (P) => cloth(P, 17, 0x5e4228));
  ct(C.APRON, (P) => { leather(P, 18, 0x4a3020); for (let i = 0; i < 30; i++) P.shade(Math.floor(hash3(i, 3, 3) * 32), Math.floor(hash3(i, 4, 3) * 32), 0.6); });
  ct(C.FUR_GREY, (P) => fur(P, 19, [0x3a383a, 0x585456, 0x787274, 0x9a9494, 0xbab4b0]));
  ct(C.FUR_DARK, (P) => fur(P, 20, [0x141214, 0x221e20, 0x302c2e, 0x423c3e, 0x544e50]));
  ct(C.WOLF_FACE, wolfFace);
  ct(C.BONE, (P) => P.fill((x, y) => ramp(R([0x6a6252, 0x8c846e, 0xb0a88e, 0xd4ccb2, 0xeee8d4]), 0.6 + Math.sin(y * 0.8) * 0.15 + (hash3(x, y, 2) - 0.5) * 0.25, x, y)));
  ct(C.SKULL, cSkull);
  ct(C.GOLD_TRIM, (P) => metal(P, 24, [0x6a4210, 0x9a6418, 0xc88e26, 0xe8b440, 0xfad870]));
  ct(C.HOLLOW_HELM, cHelmHollow);
  ct(C.WOOL, wool);
  ct(C.SHEEP_FACE, sheepFace);
  ct(C.FEATHER, (P) => feathers(P, 0xece6d6));
  ct(C.CHICKEN_FACE, chickenFace);
  ct(C.BOOTS, (P) => leather(P, 30, 0x2e1e14));
  ct(C.BELT, belt);
  ct(C.WOOD, (P) => timber(P, 32));
  ct(C.BLADE, (P) => bladeTile(P, [0x4a5260, 0x6e7888, 0x96a0b0, 0xc0c8d4, 0xeef2f8]));
  ct(C.RUST, (P) => metal(P, 34, [0x3a1e12, 0x5a2e18, 0x7a4022, 0x8e5a34, 0x6a6058], false, 12));
  ct(C.GOLD, (P) => metal(P, 35, [0x6a4210, 0x9a6418, 0xc88e26, 0xe8b440, 0xfad870]));
  ct(C.HOOD, (P) => cloth(P, 36, 0x2e2a26));
  ct(C.TABARD_SUN, (P) => tabard(P, 0x2a467e, 'sun'));
  ct(C.TABARD_BANDIT, (P) => tabard(P, 0x7a2018, 'patch'));
  ct(C.STRAW, (P) => hayTile(P, 39));
  ct(C.GLOW, (P) => P.fill(() => [160, 240, 255]));
  ct(C.FUR_BROWN, (P) => fur(P, 41, [0x2a1a10, 0x3e2a1a, 0x543a24, 0x6c4c30, 0x86603e]));
  ct(C.FACE_SMITH, (P) => cFace(P, { hair: [0x1a1210, 0x2a1e18, 0x3a2a20], mustache: [0x1a1210, 0x2a1e18], soot: true }));
  ct(C.FACE_WOMAN, (P) => { cFace(P, { hair: [0x5a2010, 0x7a3018, 0x9a4420] }); for (let y = 0; y < 32; y++) for (let x of [0, 1, 2, 29, 30, 31]) P.set(x, y, [122, 48, 24]); });
  ct(C.HAIR_RED, (P) => fur(P, 44, [0x4a1a0c, 0x6a2a12, 0x8a3c1a, 0xa85024]));
  ct(C.CLOTH_PURPLE, (P) => cloth(P, 45, 0x4a2e6a));
  ct(C.CLOTH_YELLOW, (P) => cloth(P, 46, 0xb08a2a));
  ct(C.BLADE_DARK, (P) => bladeTile(P, [0x0e0e14, 0x1a1a24, 0x2a2a38, 0x3e3e52, 0x6a6a8a]));
  ct(C.FACE_PRIEST, (P) => cFace(P, { hair: [0x6a6a6a, 0x8a8a8a, 0xa0a0a0] }));
  ct(C.SHIELD_WOOD, (P) => planks(P, 49, R([0x3b2615, 0x4c321b, 0x5f4022, 0x734e2a, 0x875d33]), true, 8));
  ct(C.BLACK, (P) => P.fill(() => [14, 14, 18]));
  ct(C.BLADE_SUN, (P) => bladeTile(P, [0x8a5a10, 0xc08a20, 0xf0c040, 0xffe890, 0xfffce0]));
  ct(C.HORN, (P) => P.fill((x, y) => ramp(R([0x3a3024, 0x5a4a36, 0x7a684e, 0xa08c6a]), 0.3 + (y % 6) / 8, x, y)));
  tex.charAtlas = toTexture(CA, { repeat: false, mip: true });
  tex.charTiles = 8;
  return tex;
}
