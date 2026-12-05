// Vegetation: multi-LOD instanced trees (one draw call per species & LOD),
// boulders, and a GPU-placed grass / wildflower / wheat carpet that follows
// the camera, sways in the wind and bends away from the player.
import * as THREE from 'three';
import { RNG, hash2, smoothstep } from '../core/math.js';
import { U } from '../render/shared.js';
import { forestDensity } from './terrain.js';
import { WORLD, PLACES, PADS, riverX, riverWidth, RIVER_Z1 } from './layout.js';
import { Batch, M } from '../render/batch.js';
import { T } from '../render/textures.js';

const V0 = 6 / 64 + 0.005; // bark strip occupies v in [0, 6/64]

class FGeo {
  constructor() { this.pos = []; this.nrm = []; this.uv = []; this.idx = []; this.n = 0; }
  v(p, n, u, v) { this.pos.push(p.x, p.y, p.z); this.nrm.push(n.x, n.y, n.z); this.uv.push(u, v); return this.n++; }
  card(p, uv, nf) {
    const b = this.n;
    for (let i = 0; i < 4; i++) this.v(p[i], nf(p[i]), uv[i][0], uv[i][1]);
    this.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  trunk(base, top, r0, r1, seg) {
    const axis = new THREE.Vector3().subVectors(top, base);
    const len = axis.length(); axis.normalize();
    const tmp = Math.abs(axis.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const side = new THREE.Vector3().crossVectors(axis, tmp).normalize();
    const fwd = new THREE.Vector3().crossVectors(side, axis).normalize();
    const b = this.n;
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const d = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(fwd, Math.sin(a));
      this.v(base.clone().addScaledVector(d, r0), d, i / seg, 0.008);
      this.v(top.clone().addScaledVector(d, r1), d, i / seg, V0 - 0.012);
    }
    for (let i = 0; i < seg; i++) { const a = b + i * 2; this.idx.push(a, a + 3, a + 1, a, a + 2, a + 3); }
    return len;
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

const UP = new THREE.Vector3(0, 1, 0);
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

function pineGeo(seed, lod) {
  const r = new RNG(seed);
  const g = new FGeo();
  const H = 13, R = 3.6;
  g.trunk(v3(0, -0.4, 0), v3(0, H, 0), 0.32, 0.05, lod === 0 ? 7 : 5);
  const whorls = [14, 8, 5][lod];
  const nb = [7, 5, 5][lod];
  const center = v3(0, H * 0.45, 0);
  const nf = (p) => {
    const rad = v3(p.x, 0, p.z);
    const l = rad.length();
    if (l < 0.2) rad.set(0, 0, 0); else rad.divideScalar(l);
    return rad.multiplyScalar(0.8).add(v3(0, 0.55 + (p.y - center.y) * 0.02, 0)).normalize();
  };
  for (let k = 0; k < whorls; k++) {
    const t = k / (whorls - 1);
    const y = H * (0.14 + 0.84 * t);
    const rr = R * Math.pow(1 - t, 0.9) + 0.35;
    const a0 = r.next() * Math.PI * 2;
    for (let b = 0; b < nb; b++) {
      const a = a0 + (b / nb) * Math.PI * 2 + r.range(-0.25, 0.25);
      const dir = v3(Math.cos(a), 0, Math.sin(a));
      const side = v3(-dir.z, 0, dir.x);
      const len = rr * r.range(0.85, 1.15) * (lod === 2 ? 1.3 : lod === 1 ? 1.1 : 1);
      const droop = len * r.range(0.25, 0.42);
      const hgt = len * (lod === 2 ? 0.9 : 0.62) + 0.5;
      const root = v3(0, y + 0.15, 0);
      const tip = dir.clone().multiplyScalar(len).add(v3(0, y - droop, 0));
      g.card([root, tip, tip.clone().add(v3(0, -hgt, 0)), v3(0, y - hgt * 0.45, 0)].map((p) => p.clone()),
        [[0, 1], [1, 1], [1, V0], [0, V0]], nf);
      if (lod < 2) {
        const w0 = 0.25, w1 = hgt * 0.55;
        g.card([root.clone().addScaledVector(side, -w0), tip.clone().addScaledVector(side, -w1).add(v3(0, -0.15, 0)), tip.clone().addScaledVector(side, w1).add(v3(0, -0.15, 0)), root.clone().addScaledVector(side, w0)],
          [[0, 1], [1, 1], [1, V0 + 0.15], [0, V0 + 0.15]], nf);
      }
    }
  }
  // spire
  for (let i = 0; i < 2; i++) {
    const a = i * Math.PI / 2, d = v3(Math.cos(a), 0, Math.sin(a));
    g.card([v3(0, H + 1.6, 0).addScaledVector(d, -0.1), v3(0, H + 1.6, 0).addScaledVector(d, 0.1), v3(0, H - 1.2, 0).addScaledVector(d, 0.8), v3(0, H - 1.2, 0).addScaledVector(d, -0.8)],
      [[0.45, 1], [0.55, 1], [1, V0], [0, V0]], () => UP.clone());
  }
  return g.geometry();
}

function clusterCards(g, c, size, nf, r) {
  const ax = [v3(1, 0, 0), v3(0, 1, 0), v3(0, 0, 1)];
  const rot = new THREE.Quaternion().setFromEuler(new THREE.Euler(r.range(-0.5, 0.5), r.next() * Math.PI, r.range(-0.5, 0.5)));
  for (let k = 0; k < 3; k++) {
    const a = ax[(k + 1) % 3].clone().applyQuaternion(rot).multiplyScalar(size / 2);
    const b = ax[(k + 2) % 3].clone().applyQuaternion(rot).multiplyScalar(size / 2);
    if (k === 1) { b.y = Math.abs(b.y); }
    g.card([c.clone().sub(a).sub(b), c.clone().add(a).sub(b), c.clone().add(a).add(b), c.clone().sub(a).add(b)],
      [[0, V0], [1, V0], [1, 1], [0, 1]], nf);
  }
}

function broadleafGeo(seed, lod, kind) {
  const r = new RNG(seed);
  const g = new FGeo();
  const oak = kind === 'oak';
  const H = oak ? 7.5 : 9, crownR = oak ? 4.2 : 2.6, crownY = oak ? 7 : 7.2;
  const lean = v3(r.range(-0.3, 0.3), 0, r.range(-0.3, 0.3));
  const top = v3(0, H, 0).add(lean);
  g.trunk(v3(0, -0.4, 0), top, oak ? 0.55 : 0.22, oak ? 0.25 : 0.08, lod === 0 ? 7 : 5);
  const center = v3(lean.x, crownY, lean.z);
  const nf = (p) => p.clone().sub(center).multiply(v3(1, 0.8, 1)).normalize().add(v3(0, 0.35, 0)).normalize();
  const nBr = lod === 2 ? 0 : (oak ? 6 : 4);
  const ends = [];
  for (let i = 0; i < nBr; i++) {
    const a = (i / nBr) * Math.PI * 2 + r.next();
    const y0 = H * r.range(0.35, 0.7);
    const base = v3(lean.x * y0 / H, y0, lean.z * y0 / H);
    const end = base.clone().add(v3(Math.cos(a) * crownR * 0.75, r.range(1.2, 2.6), Math.sin(a) * crownR * 0.75));
    g.trunk(base, end, oak ? 0.2 : 0.08, 0.04, 4);
    ends.push(end);
  }
  const nC = [oak ? 30 : 20, oak ? 12 : 9, oak ? 5 : 4][lod];
  for (let i = 0; i < nC; i++) {
    let c;
    if (ends.length && i < ends.length) c = ends[i].clone();
    else {
      const u = r.next() * Math.PI * 2, v = Math.acos(r.range(-0.6, 1));
      const rr = Math.cbrt(r.next()) * crownR;
      c = v3(Math.sin(v) * Math.cos(u) * rr, Math.cos(v) * rr * (oak ? 0.7 : 1.3), Math.sin(v) * Math.sin(u) * rr).add(center);
    }
    const size = (lod === 2 ? 3.6 : lod === 1 ? 2.8 : 2.0) * (oak ? 1.25 : 1) * r.range(0.85, 1.2);
    clusterCards(g, c, size, nf, r);
  }
  return g.geometry();
}

function deadTreeGeo(seed) {
  const r = new RNG(seed);
  const g = new FGeo();
  const H = 7;
  g.trunk(v3(0, -0.4, 0), v3(0.3, H, 0.1), 0.35, 0.06, 6);
  const nf = (p) => v3(p.x, 0.5, p.z).normalize();
  for (let i = 0; i < 6; i++) {
    const a = r.next() * Math.PI * 2, y0 = r.range(2.5, 6);
    const base = v3(0.3 * y0 / H, y0, 0.1 * y0 / H);
    const end = base.clone().add(v3(Math.cos(a) * r.range(1.5, 3), r.range(0.5, 2.5), Math.sin(a) * r.range(1.5, 3)));
    g.trunk(base, end, 0.1, 0.02, 4);
    if (r.chance(0.5)) clusterCards(g, end, 1.4, nf, r);
  }
  return g.geometry();
}

function bushGeo(seed) {
  const r = new RNG(seed);
  const g = new FGeo();
  const nf = (p) => v3(p.x, p.y * 0.8 + 0.3, p.z).normalize();
  for (let i = 0; i < 6; i++) {
    const c = v3(r.range(-0.6, 0.6), r.range(0.4, 0.9), r.range(-0.6, 0.6));
    clusterCards(g, c, r.range(1.1, 1.6), nf, r);
  }
  return g.geometry();
}

function fernGeo(seed) {
  const r = new RNG(seed);
  const g = new FGeo();
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + r.next() * 0.5;
    const d = v3(Math.cos(a), 0, Math.sin(a)), s = v3(-d.z, 0, d.x);
    const l = r.range(0.7, 1.0);
    g.card([s.clone().multiplyScalar(-0.25), s.clone().multiplyScalar(0.25), d.clone().multiplyScalar(l).add(s.clone().multiplyScalar(0.25)).add(v3(0, 0.7, 0)), d.clone().multiplyScalar(l).add(s.clone().multiplyScalar(-0.25)).add(v3(0, 0.7, 0))],
      [[0, 0], [1, 0], [1, 1], [0, 1]], () => UP.clone());
  }
  return g.geometry();
}

function rockBatch(seed, size) {
  const r = new RNG(seed);
  const b = new Batch(2);
  const ico = new THREE.IcosahedronGeometry(1, 1);
  const pos = ico.attributes.position;
  const verts = [];
  const tmp = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    tmp.fromBufferAttribute(pos, i);
    const k = `${tmp.x.toFixed(3)},${tmp.y.toFixed(3)},${tmp.z.toFixed(3)}`;
    const n = 0.75 + hash2(Math.round(tmp.x * 100) + seed, Math.round(tmp.y * 100 + tmp.z * 37)) * 0.5;
    verts.push([tmp.x * n * size, Math.max(tmp.y * n * size * 0.7, -0.3), tmp.z * n * size * r.range(0.8, 1.1)]);
  }
  for (let i = 0; i < verts.length; i += 3) {
    const [a, c, d] = [verts[i], verts[i + 1], verts[i + 2]];
    const u = (p) => [(p[0] + p[2]) * 0.5, p[1] * 0.5 + 0.5];
    b.tri(new THREE.Matrix4(), [a, c, d], [u(a), u(c), u(d)], T.ROCK);
  }
  return b;
}

// --------------------------------------------------------------------------
export class Vegetation {
  constructor(scene, terrain, colliders, mats) {
    this.scene = scene; this.terrain = terrain; this.colliders = colliders; this.mats = mats;
    this.species = [];
    this.lodDist = [55, 150];
  }

  // Exclusion test for placing big plants
  _blocked(x, z, rad) {
    const s = this.terrain.splatAt(x, z);
    if (s.dirt > 0.15 || s.field > 0.1 || s.cobble > 0.1 || s.sand > 0.3) return true;
    if (this.terrain.waterAt(x, z) > -Infinity) return true;
    if (z < RIVER_Z1 + 10 && Math.abs(x - riverX(z)) < riverWidth(z) / 2 + 3) return true;
    for (const p of PADS) {
      const ext = Math.max(p.rx, p.rz) + rad + (p.clear ?? 2.5);
      if (Math.abs(x - p.x) < ext && Math.abs(z - p.z) < ext) return true;
    }
    if (Math.hypot(x * 0.95, z) > 300) return true;
    return false;
  }

  plant() {
    const r = new RNG(4242);
    const defs = {
      pine: { geos: [0, 1, 2].map((l) => pineGeo(11, l)), geos2: [0, 1, 2].map((l) => pineGeo(29, l)), mat: this.mats.pine, mat2: this.mats.pineDark, list: [], col: 0.4 },
      birch: { geos: [0, 1, 2].map((l) => broadleafGeo(7, l, 'birch')), mat: this.mats.leavesAutumn, list: [], col: 0.3 },
      gold: { geos: [0, 1, 2].map((l) => broadleafGeo(13, l, 'birch')), mat: this.mats.leavesGold, list: [], col: 0.3 },
      oak: { geos: [0, 1, 2].map((l) => broadleafGeo(3, l, 'oak')), mat: this.mats.leavesGreen, list: [], col: 0.6 },
      dead: { geos: [0, 1, 2].map(() => deadTreeGeo(5)), mat: this.mats.leavesDead, list: [], col: 0.35 },
      bush: { geos: [0, 1, 2].map(() => bushGeo(9)), mat: this.mats.leavesBush, list: [], col: 0 },
      fern: { geos: [0, 1, 2].map(() => fernGeo(5)), mat: this.mats.fern, list: [], col: 0 },
    };
    this.defs = defs;
    const S = 6.5;
    for (let gz = -WORLD.half; gz < WORLD.half; gz += S) for (let gx = -WORLD.half; gx < WORLD.half; gx += S) {
      const x = gx + r.range(0, S), z = gz + r.range(0, S);
      const fd = forestDensity(x, z);
      const rr = Math.hypot(x * 0.95, z);
      let p = smoothstep(0.48, 0.68, fd) * 0.95 + 0.03;
      if (r.next() > p) {
        // undergrowth outside dense forest
        if (r.chance(0.05) && !this._blocked(x, z, 1)) this._add(defs.bush, x, z, r, 0.8, 1.3);
        continue;
      }
      if (this._blocked(x, z, 1.5)) continue;
      const north = z < -120, nearCamp = Math.hypot(x - PLACES.camp.x, z - PLACES.camp.z) < 110;
      const southWest = x < 40 && z > 40;
      const v = hash2(Math.floor(x / 40), Math.floor(z / 40));
      let sp;
      if (rr > 230 || nearCamp || north) sp = r.chance(0.92) ? 'pine' : (north && r.chance(0.5) ? 'dead' : 'oak');
      else if (southWest) sp = v < 0.5 ? (r.chance(0.6) ? 'birch' : 'gold') : (r.chance(0.55) ? 'pine' : (r.chance(0.5) ? 'gold' : 'oak'));
      else sp = v < 0.35 ? 'pine' : v < 0.6 ? (r.chance(0.5) ? 'birch' : 'gold') : v < 0.8 ? 'oak' : (r.chance(0.6) ? 'pine' : 'birch');
      const sc = sp === 'pine' ? r.range(0.75, 1.35) : sp === 'oak' ? r.range(0.8, 1.2) : r.range(0.8, 1.25);
      this._add(defs[sp], x, z, r, sc, sc, sp);
      if (r.chance(0.35)) {
        const fx = x + r.range(-3, 3), fz = z + r.range(-3, 3);
        if (!this._blocked(fx, fz, 0.5)) this._add(fd > 0.55 ? defs.fern : defs.bush, fx, fz, r, 0.7, 1.2);
      }
    }
    // Hand-placed landmark trees around the village & roads (golden autumn accents)
    const accents = [[-30, 30], [-44, 18], [12, 32], [-2, 44], [-50, -20], [24, -24], [-24, 60], [-60, 4], [16, -40], [-56, 48], [6, 70], [-90, 88], [-112, 70], [-76, 100]];
    for (const [ax, az] of accents) {
      for (let k = 0; k < 3; k++) {
        const x = ax + r.range(-4, 4), z = az + r.range(-4, 4);
        if (!this._blocked(x, z, 1.5)) this._add(r.chance(0.5) ? defs.gold : defs.birch, x, z, r, 0.9, 1.25, 'birch');
      }
    }
    for (const key in defs) this._buildSpecies(key, defs[key]);
    this._plantRocks(r);
  }

  _add(def, x, z, r, s0, s1, sp) {
    const s = r.range(s0, s1);
    const y = this.terrain.getHeight(x, z);
    const alt = def.geos2 && r.chance(0.4);
    const c = new THREE.Color().setHSL(0, 0, 1);
    const tint = r.range(0.82, 1.08);
    c.setRGB(tint * r.range(0.95, 1.05), tint, tint * r.range(0.92, 1.02));
    def.list.push({ x, y, z, s, rot: r.next() * Math.PI * 2, alt, c });
    if (sp === 'pine' || sp === 'dead') this.colliders.addCircle(x, z, 0.35 * s, { tag: 'tree' });
    else if (sp === 'oak') this.colliders.addCircle(x, z, 0.6 * s, { tag: 'tree' });
    else if (sp === 'birch') this.colliders.addCircle(x, z, 0.25 * s, { tag: 'tree' });
  }

  _buildSpecies(key, def) {
    const n = def.list.length;
    if (!n) return;
    const variants = def.geos2 ? [[def.geos, def.mat, (t) => !t.alt], [def.geos2, def.mat2, (t) => t.alt]] : [[def.geos, def.mat, () => true]];
    for (const [geos, mat, filt] of variants) {
      const items = def.list.filter(filt);
      if (!items.length) continue;
      const lods = geos.map((geo, l) => {
        const im = new THREE.InstancedMesh(geo, mat, items.length);
        im.count = 0;
        im.castShadow = l < 2 && key !== 'fern';
        im.receiveShadow = true;
        im.frustumCulled = false;
        im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(items.length * 3), 3);
        this.scene.add(im);
        return im;
      });
      const mats = items.map((t) => new THREE.Matrix4().compose(v3(t.x, t.y - 0.05, t.z), new THREE.Quaternion().setFromAxisAngle(UP, t.rot), v3(t.s, t.s, t.s)));
      this.species.push({ key, items, lods, mats, small: key === 'fern' || key === 'bush' });
    }
  }

  _plantRocks(r) {
    const big = rockBatch(3, 1.6), small = rockBatch(8, 0.6);
    const place = (batch, count, filter, sMin, sMax, collide) => {
      const list = [];
      let tries = 0;
      while (list.length < count && tries++ < count * 20) {
        const x = r.range(-WORLD.half + 20, WORLD.half - 20), z = r.range(-WORLD.half + 20, WORLD.half - 20);
        if (!filter(x, z) || this._blocked(x, z, 2)) continue;
        const s = r.range(sMin, sMax);
        list.push(M(x, this.terrain.getHeight(x, z) - 0.2 * s, z, r.range(-0.2, 0.2), r.next() * 6.28, 0, s, s, s));
        if (collide) this.colliders.addCircle(x, z, 1.3 * s, { tag: 'rock', y1: this.terrain.getHeight(x, z) + 1.4 * s });
      }
      const im = new THREE.InstancedMesh(batch.geometry(), this.mats.atlas, list.length);
      list.forEach((m, i) => im.setMatrixAt(i, m));
      im.castShadow = true; im.receiveShadow = true;
      im.computeBoundingSphere();
      this.scene.add(im);
    };
    const Q = PLACES.quarry;
    place(big, 140, (x, z) => forestDensity(x, z) > 0.45 || Math.hypot(x, z) > 200 || Math.hypot(x - Q.x, z - Q.z) < 50, 0.6, 1.8, true);
    place(small, 420, () => true, 0.4, 1.2, false);
  }

  // Assign instances to LOD buckets around the camera.
  updateLOD(cam, force = false) {
    if (!force && this._last && this._last.distanceToSquared(cam) < 9) return;
    this._last = cam.clone();
    const [d0, d1] = this.lodDist;
    const d0s = d0 * d0, d1s = d1 * d1;
    for (const sp of this.species) {
      const counts = [0, 0, 0];
      const maxD = sp.small ? 90 * 90 : 1e12;
      for (let i = 0; i < sp.items.length; i++) {
        const t = sp.items[i];
        const dx = t.x - cam.x, dz = t.z - cam.z, d = dx * dx + dz * dz;
        if (d > maxD) continue;
        const l = d < d0s ? 0 : d < d1s ? 1 : 2;
        const im = sp.lods[l];
        im.setMatrixAt(counts[l], sp.mats[i]);
        im.setColorAt(counts[l], t.c);
        counts[l]++;
      }
      sp.lods.forEach((im, l) => { im.count = counts[l]; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; });
    }
  }
}

// --------------------------------------------------------------------------
// GPU grass carpet
function clumpGeometry(quads, w, h) {
  const pos = [], uv = [], idx = [], nrm = [];
  for (let q = 0; q < quads; q++) {
    const a = (q / quads) * Math.PI;
    const dx = Math.cos(a) * w / 2, dz = Math.sin(a) * w / 2;
    const b = pos.length / 3;
    pos.push(-dx, 0, -dz, dx, 0, dz, dx, h, dz, -dx, h, -dz);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    nrm.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

export class GrassField {
  constructor(scene, terrain, tex) {
    this.layers = [];
    const H = WORLD.half, N = terrain.N;
    const mk = (texture, spacing, radius, quads, w, h, maskA, maskB, opts = {}) => {
      const n = Math.ceil(radius / spacing);
      const pairs = [];
      for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) if (i * i + j * j <= n * n) pairs.push([i, j]);
      pairs.sort((a, b) => (a[0] * a[0] + a[1] * a[1]) - (b[0] * b[0] + b[1] * b[1]));
      const cells = pairs.flat();
      const g = clumpGeometry(quads, w, h);
      g.setAttribute('aCell', new THREE.InstancedBufferAttribute(new Float32Array(cells), 2));
      g.instanceCount = cells.length / 2;
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
      const mat = new THREE.MeshLambertMaterial({ map: texture, alphaTest: 0.5, side: THREE.DoubleSide });
      const uni = {
        uCenter: { value: new THREE.Vector3() }, uSpacing: { value: spacing }, uRadius: { value: radius },
        tHeight: { value: terrain.heightTex }, tMaskA: { value: terrain.texA }, tMaskB: { value: terrain.texB },
        uMaskA: { value: new THREE.Vector4(...maskA) }, uMaskB: { value: new THREE.Vector4(...maskB) },
        uScale: { value: opts.scale ?? 1 }, uTime: U.uTime, uWindStrength: U.uWindStrength, uPlayerPos: U.uPlayerPos,
      };
      mat.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, uni);
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', `#include <common>
            attribute vec2 aCell;
            uniform vec3 uCenter; uniform float uSpacing; uniform float uRadius; uniform sampler2D tHeight;
            uniform sampler2D tMaskA; uniform sampler2D tMaskB; uniform vec4 uMaskA; uniform vec4 uMaskB; uniform float uScale;
            uniform float uTime; uniform float uWindStrength; uniform vec3 uPlayerPos;
            varying float vShade;
            float gh(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
            float hAt(vec2 w){
              vec2 g = clamp((w + ${H.toFixed(1)}) / 2.0, vec2(0.0), vec2(${(N - 1.001).toFixed(3)}));
              ivec2 i = ivec2(floor(g)); vec2 f = fract(g);
              float a = texelFetch(tHeight, i, 0).r, b = texelFetch(tHeight, i + ivec2(1,0), 0).r;
              float c = texelFetch(tHeight, i + ivec2(0,1), 0).r, d = texelFetch(tHeight, i + ivec2(1,1), 0).r;
              if (f.x + f.y <= 1.0) return a + (b - a) * f.x + (c - a) * f.y;
              return d + (c - d) * (1.0 - f.x) + (b - d) * (1.0 - f.y);
            }
          `)
          .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
          .replace('#include <begin_vertex>', `
            vec2 cellW = (floor(uCenter.xz / uSpacing) + aCell) * uSpacing;
            float r1 = gh(cellW * 1.37 + 0.1), r2 = gh(cellW * 2.71 + 3.1), r3 = gh(cellW * 0.93 + 7.7);
            vec2 wp = cellW + (vec2(r1, r2) - 0.5) * uSpacing;
            vec2 muv = (wp + ${H.toFixed(1)}) / ${WORLD.size.toFixed(1)};
            float dens = dot(texture2D(tMaskA, muv), uMaskA) + dot(texture2D(tMaskB, muv), uMaskB);
            float dC = length(wp - uCenter.xz);
            float keep = step(r3, dens) * (1.0 - smoothstep(uRadius * 0.7, uRadius, dC));
            float s = keep * (0.65 + r1 * 0.7) * uScale;
            float ang = r2 * 6.2831;
            vec3 transformed = position;
            transformed.xz = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * transformed.xz;
            transformed *= vec3(s, s * (0.75 + r3 * 0.45), s);
            float hgt = transformed.y;
            float ph = dot(wp, vec2(0.21, 0.17));
            float sway = sin(uTime * 1.6 + ph) * 0.6 + sin(uTime * 3.1 + ph * 2.3) * 0.25;
            transformed.x += sway * hgt * 0.22 * uWindStrength;
            transformed.z += sway * hgt * 0.12 * uWindStrength;
            vec2 away = wp - uPlayerPos.xz; float dd = length(away) + 1e-3;
            float push = smoothstep(1.3, 0.2, dd) * step(abs(uPlayerPos.y - hAt(wp)), 2.5);
            transformed.xz += away / dd * hgt * push * 0.9;
            transformed.y *= 1.0 - push * 0.45;
            transformed += vec3(wp.x, hAt(wp) - 0.04, wp.y);
            vShade = 0.85 + r3 * 0.3;
          `);
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize( vNormal ); vec3 nonPerturbedNormal = normal;')
          .replace('#include <common>', '#include <common>\nvarying float vShade;')
          .replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb *= vShade;');
      };
      mat.customProgramCacheKey = () => 'grass' + spacing + radius;
      const mesh = new THREE.Mesh(g, mat);
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      scene.add(mesh);
      this.layers.push({ mesh, uni, spacing });
    };
    // texB = (cobble, grass, flowers, dry) ; texA = (dirt, field, forest, sand)
    mk(tex.blades, 0.4, 30, 3, 0.6, 0.42, [0, 0, 0, 0], [0, 1, 0, -0.2]);
    mk(tex.bladesDry, 0.7, 38, 3, 0.8, 0.85, [0.25, 0, 0, 0], [0, 0, 0, 0.8]);
    mk(tex.flowers, 0.8, 30, 2, 0.5, 0.45, [0, 0, 0, 0], [0, 0, 0.75, 0]);
    mk(tex.wheat, 0.45, 40, 2, 0.55, 1.0, [-1.5, 1.1, 0, 0], [0, 0, 0, 0]);
    this.quality = 1;
  }

  setQuality(q) {
    this.quality = q;
    // lower quality: fewer instances by reducing radius
    for (const l of this.layers) {
      const full = l.mesh.geometry.attributes.aCell.count;
      l.mesh.geometry.instanceCount = q >= 1 ? full : Math.floor(full * (q >= 0.5 ? 0.55 : 0.3));
    }
  }

  update(camPos) {
    for (const l of this.layers) l.uni.uCenter.value.copy(camPos);
  }
}
