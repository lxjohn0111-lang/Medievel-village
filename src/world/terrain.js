// Heightmap terrain: generation, splat painting, chunked meshes with a
// dithered multi-texture shader (grass, dirt roads with sky-reflecting
// puddles, wheat soil, forest floor, cobbles, sand, rock and snow).
import * as THREE from 'three';
import { fbm2, ridge2, perlin2, smoothstep, clamp, lerp, distToSegment, hash2 } from '../core/math.js';
import { WORLD, PLACES, ROADS, FIELDS, PADS, riverX, riverWidth, waterLevel, RIVER_Z0, RIVER_Z1, inRect } from './layout.js';
import { U, SKY_UNIFORMS_GLSL, SKY_FUNCS_GLSL } from '../render/shared.js';

const GRID = 2; // metres per height sample
const N = WORLD.size / GRID + 1; // 321
const HALF = WORLD.half;
const SPLAT_RES = 640; // 1 m per splat texel

const gauss = (x, z, p, r) => { const dx = x - p.x, dz = z - p.z; return Math.exp(-(dx * dx + dz * dz) / (r * r)); };
export const LAKE_LEVEL = waterLevel(RIVER_Z1);

export function baseHeight(x, z) {
  const r = Math.hypot(x * 0.95, z);
  let h = fbm2(x * 0.0045 + 10, z * 0.0045 - 3, 4) * 16 + fbm2(x * 0.017, z * 0.017, 3) * 3.2;
  const hilly = smoothstep(30, 190, r);
  h = 4.5 + h * (0.35 + 0.65 * hilly);
  const m = smoothstep(200, 340, r);
  h += m * m * (26 + ridge2(x * 0.009, z * 0.009, 5) * 42 + fbm2(x * 0.004, z * 0.004, 3) * 20);
  const mid = smoothstep(380, 620, r);
  h += mid * (24 + ridge2(x * 0.005 + 3, z * 0.005, 5) * 55);
  const far = smoothstep(700, 1250, r);
  h += far * (50 + Math.pow(ridge2(x * 0.0026 + 7, z * 0.0026, 6), 2.2) * 260);
  h += gauss(x, z, PLACES.castle, 62) * 26;
  h += gauss(x, z, PLACES.spawn, 46) * 13;
  h += gauss(x, z, PLACES.windmill, 32) * 9;
  h += gauss(x, z, PLACES.watchtower, 26) * 5;
  h -= gauss(x, z, PLACES.ruins, 40) * 2.5;
  h += gauss(x, z, PLACES.camp, 70) * 4;
  return h;
}

// Water carving: river channel, lake basin, quarry pit.
function carve(x, z, h) {
  // river
  if (z > RIVER_Z0 - 80 && z < RIVER_Z1 + 40) {
    const wl = waterLevel(Math.min(z, RIVER_Z1));
    const w = riverWidth(z) / 2;
    const dr = Math.abs(x - riverX(z));
    const endFade = smoothstep(RIVER_Z1 + 30, RIVER_Z1 - 10, z) * smoothstep(RIVER_Z0 - 80, RIVER_Z0 + 20, z);
    const valley = smoothstep(70, w + 6, dr) * endFade;
    const floorH = wl + 1.3 + Math.max(0, dr - w - 3) * 0.05;
    if (h > floorH) h = lerp(h, floorH + (h - floorH) * 0.25, valley);
    if (dr < w * 1.7) {
      const t = dr / w;
      let bed;
      if (t < 1) bed = wl - 0.25 - 1.5 * (1 - t * t);
      else bed = lerp(wl - 0.25, wl + 0.7, (t - 1) / 0.7);
      h = lerp(h, Math.min(h, bed), endFade);
    }
  }
  // lake
  const L = PLACES.lake;
  const dl = Math.hypot(x - L.x, z - L.z);
  const ang = Math.atan2(z - L.z, x - L.x);
  const lr = L.r * (1 + perlin2(Math.cos(ang) * 1.5 + 3, Math.sin(ang) * 1.5) * 0.25);
  if (dl < lr + 40) {
    const t = dl / lr;
    const shore = LAKE_LEVEL + 0.9 + Math.max(0, dl - lr) * 0.06;
    if (t < 1) h = Math.min(h, LAKE_LEVEL - 0.3 - 3.2 * (1 - t * t));
    else h = lerp(Math.min(h, shore), h, smoothstep(lr, lr + 40, dl));
  }
  // quarry pit with terraced cliffs
  const Q = PLACES.quarry;
  const dq = Math.hypot((x - Q.x) * 1.15, z - Q.z);
  if (dq < Q.r + 12) {
    const floorQ = baseHeight(Q.x, Q.z) - 9;
    if (dq < Q.r) {
      const terr = Math.floor(smoothstep(Q.r * 0.55, Q.r, dq) * 3) / 3;
      h = lerp(floorQ, h, terr * 0.85);
    }
  }
  return h;
}

export class Terrain {
  constructor() {
    this.N = N; this.grid = GRID;
    this.h = new Float32Array(N * N);
    this.splatA = new Uint8Array(SPLAT_RES * SPLAT_RES * 4); // dirt, field, forest, sand
    this.splatB = new Uint8Array(SPLAT_RES * SPLAT_RES * 4); // cobble, grass, flowers, dry grass
  }

  generate() {
    const { h } = this;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = -HALF + i * GRID, z = -HALF + j * GRID;
      h[j * N + i] = carve(x, z, baseHeight(x, z));
    }
    this._applyPads();
    this._applyRoads();
    this._paintSplat();
  }

  _applyPads() {
    const { h } = this;
    for (const p of PADS) {
      const target = p.height ?? this.getHeight(p.x, p.z);
      p.height = target;
      const ext = Math.max(p.rx, p.rz) + p.blend + 2;
      const i0 = Math.max(0, Math.floor((p.x - ext + HALF) / GRID)), i1 = Math.min(N - 1, Math.ceil((p.x + ext + HALF) / GRID));
      const j0 = Math.max(0, Math.floor((p.z - ext + HALF) / GRID)), j1 = Math.min(N - 1, Math.ceil((p.z + ext + HALF) / GRID));
      const c = Math.cos(p.rot), s = Math.sin(p.rot);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = -HALF + i * GRID - p.x, z = -HALF + j * GRID - p.z;
        const lx = Math.abs(x * c - z * s) - p.rx, lz = Math.abs(x * s + z * c) - p.rz;
        const d = Math.hypot(Math.max(lx, 0), Math.max(lz, 0));
        const w = smoothstep(p.blend, 0, d);
        if (w > 0) h[j * N + i] = lerp(h[j * N + i], target, w);
      }
    }
  }

  _applyRoads() {
    const { h } = this;
    const orig = h.slice();
    const sample = (x, z) => this._sampleArr(orig, x, z);
    for (const road of ROADS) {
      const pts = road.pts;
      for (let k = 0; k < pts.length - 1; k++) {
        const [ax, az] = pts[k], [bx, bz] = pts[k + 1];
        const ext = road.w / 2 + 3;
        const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - ext + HALF) / GRID)), i1 = Math.min(N - 1, Math.ceil((Math.max(ax, bx) + ext + HALF) / GRID));
        const j0 = Math.max(0, Math.floor((Math.min(az, bz) - ext + HALF) / GRID)), j1 = Math.min(N - 1, Math.ceil((Math.max(az, bz) + ext + HALF) / GRID));
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const x = -HALF + i * GRID, z = -HALF + j * GRID;
          const { d, t } = distToSegment(x, z, ax, az, bx, bz);
          if (d > ext) continue;
          const cx = ax + (bx - ax) * t, cz = az + (bz - az) * t;
          // don't fill the river channel under bridges
          const rw = riverWidth(cz) / 2 + 2.5;
          if (Math.abs(x - riverX(z)) < rw && z < RIVER_Z1) continue;
          const ch = sample(cx, cz) - 0.06;
          const w = smoothstep(ext, road.w / 2, d);
          h[j * N + i] = lerp(h[j * N + i], ch, w * 0.9);
        }
      }
    }
  }

  _paintSplat() {
    const A = this.splatA, B = this.splatB;
    const R = SPLAT_RES;
    const roadsSegs = [];
    for (const road of ROADS) for (let k = 0; k < road.pts.length - 1; k++) roadsSegs.push([...road.pts[k], ...road.pts[k + 1], road.w]);
    const V = PLACES.village, P = PLACES.plaza;
    for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) {
      const x = -HALF + (i + 0.5) * (WORLD.size / R), z = -HALF + (j + 0.5) * (WORLD.size / R);
      let dirt = 0, field = 0, forest = 0, sand = 0, cobble = 0;
      // roads
      for (const s of roadsSegs) {
        if (x < Math.min(s[0], s[2]) - 8 || x > Math.max(s[0], s[2]) + 8 || z < Math.min(s[1], s[3]) - 8 || z > Math.max(s[1], s[3]) + 8) continue;
        const { d } = distToSegment(x, z, s[0], s[1], s[2], s[3]);
        const wob = perlin2(x * 0.3, z * 0.3) * 0.6;
        dirt = Math.max(dirt, smoothstep(s[4] / 2 + 1.2 + wob, s[4] / 2 - 0.6 + wob, d));
      }
      // plaza cobbles & village yards
      const dp = Math.hypot(x - P.x, z - P.z);
      cobble = smoothstep(P.r + 1.5, P.r - 1, dp + perlin2(x * 0.2, z * 0.2) * 2);
      const dv = Math.hypot(x - V.x, z - V.z);
      if (dv < V.r * 0.75) cobble = Math.max(cobble, dirt * smoothstep(V.r * 0.75, V.r * 0.45, dv));
      for (const p of PADS) {
        if (!p.yard) continue;
        const c = Math.cos(p.rot), s = Math.sin(p.rot);
        const dx = x - p.x, dz = z - p.z;
        const lx = Math.abs(dx * c - dz * s) - p.rx - p.yard, lz = Math.abs(dx * s + dz * c) - p.rz - p.yard;
        const d = Math.hypot(Math.max(lx, 0), Math.max(lz, 0));
        dirt = Math.max(dirt, smoothstep(2.0, 0.0, d + perlin2(x * 0.4, z * 0.4) * 1.2) * (p.yardAmt ?? 0.75));
      }
      // fields
      for (const f of FIELDS) if (inRect(x, z, f)) field = 1;
      else if (inRect(x, z, f, 1.5)) field = Math.max(field, 0.5);
      // forest floor
      forest = smoothstep(0.42, 0.62, forestDensity(x, z));
      // water banks
      const hgt = this.getHeight(x, z);
      const wl = z < RIVER_Z1 ? waterLevel(z) : LAKE_LEVEL;
      const nearRiver = Math.abs(x - riverX(z)) < riverWidth(z) / 2 + 3 && z < RIVER_Z1 + 5 && z > RIVER_Z0 - 60;
      const dl = Math.hypot(x - PLACES.lake.x, z - PLACES.lake.z);
      if (nearRiver || dl < PLACES.lake.r + 14) sand = smoothstep(wl + 1.2, wl + 0.4, hgt);
      // quarry & camp & ruins dirt
      const Q = PLACES.quarry;
      if (Math.hypot((x - Q.x) * 1.15, z - Q.z) < Q.r) dirt = Math.max(dirt, 0.7 + perlin2(x * 0.1, z * 0.1) * 0.5);
      const Cp = PLACES.camp;
      dirt = Math.max(dirt, smoothstep(Cp.r * 0.75, Cp.r * 0.35, Math.hypot(x - Cp.x, z - Cp.z) + perlin2(x * 0.15, z * 0.15) * 6));
      const Ca = PLACES.castle;
      dirt = Math.max(dirt, smoothstep(26, 18, Math.hypot(x - Ca.x, z - Ca.z)) * 0.8);
      dirt = clamp(dirt, 0, 1);
      // grass density masks
      let grass = (1 - dirt) * (1 - field) * (1 - cobble) * (1 - sand * 0.9);
      if (hgt < wl + 0.25 && (nearRiver || dl < PLACES.lake.r + 6)) grass = 0;
      const mountain = smoothstep(240, 280, Math.hypot(x * 0.95, z));
      grass *= 1 - mountain * 0.85;
      const meadow = smoothstep(0.45, 0.75, fbm2(x * 0.02 + 40, z * 0.02 - 11, 3) * 0.5 + 0.5);
      const flowers = grass * (0.15 + meadow * 0.85) * (1 - forest * 0.7);
      const dry = grass * smoothstep(0.5, 0.7, fbm2(x * 0.03 - 70, z * 0.03 + 5, 3) * 0.5 + 0.5 + dirt * 0.4);
      const o = (j * R + i) * 4;
      A[o] = dirt * 255; A[o + 1] = field * 255; A[o + 2] = forest * 255; A[o + 3] = sand * 255;
      B[o] = cobble * 255; B[o + 1] = grass * (1 - forest * 0.55) * 255; B[o + 2] = flowers * 255; B[o + 3] = dry * 255;
    }
    // grass near roadsides (golden tall grass like the reference) - boost dry near dirt edges
    this.texA = this._dataTex(A);
    this.texB = this._dataTex(B);
    // float height texture for GPU grass placement
    this.heightTex = new THREE.DataTexture(this.h, N, N, THREE.RedFormat, THREE.FloatType);
    this.heightTex.needsUpdate = true;
  }

  _dataTex(arr) {
    const t = new THREE.DataTexture(arr, SPLAT_RES, SPLAT_RES, THREE.RGBAFormat);
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.needsUpdate = true;
    return t;
  }

  splatAt(x, z) {
    const i = clamp(Math.floor((x + HALF) / (WORLD.size / SPLAT_RES)), 0, SPLAT_RES - 1);
    const j = clamp(Math.floor((z + HALF) / (WORLD.size / SPLAT_RES)), 0, SPLAT_RES - 1);
    const o = (j * SPLAT_RES + i) * 4;
    const A = this.splatA, B = this.splatB;
    return { dirt: A[o] / 255, field: A[o + 1] / 255, forest: A[o + 2] / 255, sand: A[o + 3] / 255, cobble: B[o] / 255, grass: B[o + 1] / 255, flowers: B[o + 2] / 255, dry: B[o + 3] / 255 };
  }

  _sampleArr(arr, x, z) {
    const fx = clamp((x + HALF) / GRID, 0, N - 1.001), fz = clamp((z + HALF) / GRID, 0, N - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    const a = arr[j * N + i], b = arr[j * N + i + 1], c = arr[(j + 1) * N + i], d = arr[(j + 1) * N + i + 1];
    // match mesh triangulation (diagonal from (i+1,j) to (i,j+1))
    if (u + v <= 1) return a + (b - a) * u + (c - a) * v;
    return d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }

  getHeight(x, z) {
    if (Math.abs(x) > HALF - 1 || Math.abs(z) > HALF - 1) return carve(x, z, baseHeight(x, z));
    return this._sampleArr(this.h, x, z);
  }

  getNormal(x, z, out = new THREE.Vector3()) {
    const e = 1.0;
    const hl = this.getHeight(x - e, z), hr = this.getHeight(x + e, z), hd = this.getHeight(x, z - e), hu = this.getHeight(x, z + e);
    return out.set(hl - hr, 2 * e, hd - hu).normalize();
  }

  waterAt(x, z) {
    // returns water surface height or -Infinity
    const L = PLACES.lake;
    const dl = Math.hypot(x - L.x, z - L.z);
    if (dl < L.r * 1.3 && this.getHeight(x, z) < LAKE_LEVEL) return LAKE_LEVEL;
    if (z > RIVER_Z0 - 40 && z < RIVER_Z1 + 10 && Math.abs(x - riverX(z)) < riverWidth(z) / 2 + 1.5) {
      const wl = waterLevel(z);
      if (this.getHeight(x, z) < wl) return wl;
    }
    return -Infinity;
  }

  buildMeshes(scene, tex) {
    this.material = terrainMaterial(tex, this);
    const CH = 40; // quads per chunk side
    const chunks = (N - 1) / CH;
    const { h } = this;
    const nrm = new Float32Array(N * N * 3);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const hl = h[j * N + Math.max(0, i - 1)], hr = h[j * N + Math.min(N - 1, i + 1)];
      const hd = h[Math.max(0, j - 1) * N + i], hu = h[Math.min(N - 1, j + 1) * N + i];
      const v = new THREE.Vector3(hl - hr, 2 * GRID, hd - hu).normalize();
      nrm.set([v.x, v.y, v.z], (j * N + i) * 3);
    }
    this.meshes = [];
    for (let cj = 0; cj < chunks; cj++) for (let ci = 0; ci < chunks; ci++) {
      const pos = [], nor = [], idx = [];
      for (let j = 0; j <= CH; j++) for (let i = 0; i <= CH; i++) {
        const gi = ci * CH + i, gj = cj * CH + j;
        pos.push(-HALF + gi * GRID, h[gj * N + gi], -HALF + gj * GRID);
        const o = (gj * N + gi) * 3;
        nor.push(nrm[o], nrm[o + 1], nrm[o + 2]);
      }
      const row = CH + 1;
      for (let j = 0; j < CH; j++) for (let i = 0; i < CH; i++) {
        const a = j * row + i, b = a + 1, c = a + row, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setIndex(idx);
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, this.material);
      m.receiveShadow = true;
      m.castShadow = true;
      scene.add(m);
      this.meshes.push(m);
    }
    // far terrain / mountain ring (coarse grid with a hole for the detailed area)
    const FS = 2600, FG = 20, FN = FS / FG + 1;
    const pos = [], nor = [], idx = [];
    const fh = (x, z) => {
      const inner = Math.max(Math.abs(x), Math.abs(z));
      let y = carve(x, z, baseHeight(x, z));
      if (inner < HALF + 4) y -= 1.5;
      return y;
    };
    for (let j = 0; j < FN; j++) for (let i = 0; i < FN; i++) {
      const x = -FS / 2 + i * FG, z = -FS / 2 + j * FG;
      const y = fh(x, z);
      pos.push(x, y, z);
      const e = FG;
      const v = new THREE.Vector3(fh(x - e, z) - fh(x + e, z), 2 * e, fh(x, z - e) - fh(x, z + e)).normalize();
      nor.push(v.x, v.y, v.z);
    }
    for (let j = 0; j < FN - 1; j++) for (let i = 0; i < FN - 1; i++) {
      const x0 = -FS / 2 + i * FG, z0 = -FS / 2 + j * FG;
      if (x0 >= -HALF + 2 && x0 + FG <= HALF - 2 && z0 >= -HALF + 2 && z0 + FG <= HALF - 2) continue;
      const a = j * FN + i, b = a + 1, c = a + FN, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setIndex(new THREE.Uint32BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    const far = new THREE.Mesh(g, this.material);
    far.receiveShadow = true;
    scene.add(far);
    this.far = far;
  }
}

// Forest density used by both splat and tree placement.
export function forestDensity(x, z) {
  let d = fbm2(x * 0.011 + 3, z * 0.011 + 9, 4) * 0.5 + 0.5;
  const r = Math.hypot(x * 0.95, z);
  d += smoothstep(150, 240, r) * 0.25;
  const C = PLACES.camp;
  d += Math.exp(-((x - C.x) ** 2 + (z - C.z) ** 2) / (95 * 95)) * 0.35;
  const V = PLACES.village;
  d -= Math.exp(-((x - V.x) ** 2 + (z - V.z) ** 2) / (75 * 75)) * 0.55;
  d -= Math.exp(-((x - PLACES.meadow.x) ** 2 + (z - PLACES.meadow.z) ** 2) / (45 * 45)) * 0.5;
  d -= Math.exp(-((x - PLACES.spawn.x) ** 2 + (z - PLACES.spawn.z) ** 2) / (28 * 28)) * 0.6;
  d -= Math.exp(-((x - PLACES.ruins.x) ** 2 + (z - PLACES.ruins.z) ** 2) / (36 * 36)) * 0.35;
  d -= Math.exp(-((x - PLACES.castle.x) ** 2 + (z - PLACES.castle.z) ** 2) / (50 * 50)) * 0.6;
  return d;
}

function terrainMaterial(tex, terrain) {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.uniforms.tGrass = { value: tex.grass }; sh.uniforms.tDry = { value: tex.dryGrass }; sh.uniforms.tDirt = { value: tex.dirt };
    sh.uniforms.tMud = { value: tex.mud }; sh.uniforms.tField = { value: tex.field }; sh.uniforms.tRock = { value: tex.rock };
    sh.uniforms.tSnow = { value: tex.snow }; sh.uniforms.tForest = { value: tex.forest }; sh.uniforms.tSand = { value: tex.sand };
    sh.uniforms.tCobble = { value: tex.cobble }; sh.uniforms.tNoise = { value: tex.noise };
    sh.uniforms.tSplatA = { value: terrain.texA }; sh.uniforms.tSplatB = { value: terrain.texB };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWNrm;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vWNrm = normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        ${SKY_UNIFORMS_GLSL.replace('uniform float uTime;', '')}
        uniform float uTime;
        ${SKY_FUNCS_GLSL}
        uniform sampler2D tGrass, tDry, tDirt, tMud, tField, tRock, tSnow, tForest, tSand, tCobble, tNoise, tSplatA, tSplatB;
        varying vec3 vWPos; varying vec3 vWNrm;
        float puddleMask; vec3 wetTint;
      `)
      .replace('#include <map_fragment>', `
        vec2 wuv = vWPos.xz;
        vec2 suv = (wuv + ${HALF.toFixed(1)}) / ${WORLD.size.toFixed(1)};
        vec4 sa = texture2D(tSplatA, suv);
        vec4 sb = texture2D(tSplatB, suv);
        vec2 tuv = wuv / 4.0;
        vec2 snapped = floor(wuv * 16.0) / 16.0;
        vec4 nz = texture2D(tNoise, wuv * 0.25);
        float thr = 0.25 + nz.r * 0.5;
        vec3 col = texture2D(tGrass, tuv).rgb;
        vec3 dry = texture2D(tDry, tuv * 0.75 + 0.3).rgb;
        col = mix(col, dry, step(thr, sb.a * 0.9));
        col = mix(col, texture2D(tForest, tuv).rgb, step(thr, sa.b));
        col = mix(col, texture2D(tField, tuv).rgb, step(thr, sa.g));
        col = mix(col, texture2D(tSand, tuv).rgb, step(thr, sa.a));
        float dirtAmt = sa.r;
        vec3 dirtCol = texture2D(tDirt, tuv).rgb;
        // puddles on roads (pixel-snapped noise)
        float pn = fbm3(snapped * 0.22 + 7.0);
        float pud = step(0.6, dirtAmt) * step(0.655, pn);
        float wet = step(0.6, dirtAmt) * step(0.6, pn);
        dirtCol = mix(dirtCol, texture2D(tMud, tuv).rgb, wet);
        col = mix(col, dirtCol, step(thr, dirtAmt));
        col = mix(col, texture2D(tCobble, tuv).rgb, step(thr, sb.r));
        // slopes -> rock, heights -> snow
        float slope = 1.0 - normalize(vWNrm).y;
        float rockAmt = smoothstep(0.28, 0.42, slope + (nz.g - 0.5) * 0.12);
        col = mix(col, texture2D(tRock, tuv * 0.5).rgb, step(0.5, rockAmt));
        float snowAmt = smoothstep(175.0, 215.0, vWPos.y + nz.b * 30.0) * (1.0 - smoothstep(0.55, 0.75, slope));
        col = mix(col, texture2D(tSnow, tuv).rgb, step(0.5, snowAmt));
        float farFade = smoothstep(250.0, 700.0, length(vWPos.xz));
        col = mix(col, col * vec3(0.78, 0.86, 0.95), farFade * (1.0 - snowAmt));
        puddleMask = pud * (1.0 - step(thr, sb.r));
        diffuseColor.rgb *= col;
      `)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        if (puddleMask > 0.5) {
          vec3 vdir = normalize(vWPos - cameraPosition);
          float rip = (vnoise(snapped * 3.0 + uTime * 0.6) - 0.5) * 0.08;
          vec3 rd = reflect(vdir, normalize(vec3(rip, 1.0, rip * 0.7)));
          vec3 refl = skyReflect(rd) * vec3(0.62, 0.7, 0.95);
          float fres = 0.45 + 0.4 * pow(1.0 - max(-vdir.y, 0.0), 3.0);
          gl_FragColor.rgb = mix(gl_FragColor.rgb * 0.35 + vec3(0.02, 0.04, 0.1), refl, fres);
        }
      `);
  };
  m.customProgramCacheKey = () => 'terrain';
  return m;
}
