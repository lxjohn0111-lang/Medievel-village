// Geometry batcher. All architecture, props and characters are built from
// boxes, cylinders, lathes and prisms whose faces are UV-mapped in real metres
// onto tiles of a pixel atlas, then merged into very few draw calls.
import * as THREE from 'three';

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _m3 = new THREE.Matrix3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();

export function M(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  _e.set(rx, ry, rz, 'YXZ');
  _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
}

export class Batch {
  constructor(tileMeters = 2, tiles = 8) {
    this.tm = tileMeters; this.tiles = tiles;
    this.pos = []; this.nrm = []; this.uv = []; this.tile = []; this.col = []; this.emit = []; this.idx = [];
    this.vcount = 0;
    this.color = [1, 1, 1];
    this.emitV = [0, 0, 0, 0];
    this.stack = [];
  }
  push(m) { this.stack.push(m); return this; }
  pop() { this.stack.pop(); return this; }
  _world(m) {
    if (!this.stack.length) return m;
    const out = new THREE.Matrix4();
    for (const s of this.stack) out.multiply(s);
    return out.multiply(m);
  }
  tint(r, g, b) { this.color = [r, g, b]; return this; }
  resetTint() { this.color = [1, 1, 1]; return this; }
  glow(r, g, b, mode) { this.emitV = [r, g, b, mode]; return this; }
  noGlow() { this.emitV = [0, 0, 0, 0]; return this; }

  _vert(p, n, u, v, tile, shade = 1) {
    this.pos.push(p.x, p.y, p.z); this.nrm.push(n.x, n.y, n.z); this.uv.push(u, v);
    this.tile.push(tile % this.tiles, Math.floor(tile / this.tiles));
    this.col.push(this.color[0] * shade, this.color[1] * shade, this.color[2] * shade);
    this.emit.push(...this.emitV);
    return this.vcount++;
  }

  // Quad from 4 local points (counter-clockwise when viewed from the front).
  quadPts(m, pts, uvs, tile, shades = null, normal = null) {
    const W = this._world(m);
    _m3.getNormalMatrix(W);
    const wp = pts.map((p) => new THREE.Vector3(p[0], p[1], p[2]).applyMatrix4(W));
    let n;
    if (normal) n = new THREE.Vector3(...normal).applyMatrix3(_m3).normalize();
    else n = new THREE.Vector3().subVectors(wp[1], wp[0]).cross(new THREE.Vector3().subVectors(wp[2], wp[0])).normalize();
    const base = this.vcount;
    for (let i = 0; i < 4; i++) this._vert(wp[i], n, uvs[i][0], uvs[i][1], tile, shades ? shades[i] : 1);
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  tri(m, pts, uvs, tile) {
    const W = this._world(m);
    const wp = pts.map((p) => new THREE.Vector3(p[0], p[1], p[2]).applyMatrix4(W));
    const n = new THREE.Vector3().subVectors(wp[1], wp[0]).cross(new THREE.Vector3().subVectors(wp[2], wp[0])).normalize();
    const base = this.vcount;
    for (let i = 0; i < 3; i++) this._vert(wp[i], n, uvs[i][0], uvs[i][1], tile);
    this.idx.push(base, base + 1, base + 2);
  }

  // Axis-aligned box centred at origin (before transform m), size w,h,d.
  // opts: tiles {px,nx,py,ny,pz,nz} or tile number; stretch: map whole tile per face; off: uv offset; skip: set of faces; ao: darken bottom
  box(tile, w, h, d, m = new THREE.Matrix4(), opts = {}) {
    const hw = w / 2, hh = h / 2, hd = d / 2;
    const tm = this.tm * (opts.uvScale || 1);
    const off = opts.off || [0, 0];
    const st = opts.stretch;
    const ao = opts.ao ?? 0;
    const faces = {
      pz: [[-hw, -hh, hd], [hw, -hh, hd], [hw, hh, hd], [-hw, hh, hd], w, h],
      nz: [[hw, -hh, -hd], [-hw, -hh, -hd], [-hw, hh, -hd], [hw, hh, -hd], w, h],
      px: [[hw, -hh, hd], [hw, -hh, -hd], [hw, hh, -hd], [hw, hh, hd], d, h],
      nx: [[-hw, -hh, -hd], [-hw, -hh, hd], [-hw, hh, hd], [-hw, hh, -hd], d, h],
      py: [[-hw, hh, hd], [hw, hh, hd], [hw, hh, -hd], [-hw, hh, -hd], w, d],
      ny: [[-hw, -hh, -hd], [hw, -hh, -hd], [hw, -hh, hd], [-hw, -hh, hd], w, d],
    };
    for (const k in faces) {
      if (opts.skip && opts.skip.includes(k)) continue;
      const f = faces[k];
      const t = typeof tile === 'object' ? (k in tile ? tile[k] : (tile.side ?? tile.all)) : tile;
      if (t === undefined || t === null) continue;
      const u1 = st ? 0.999 : f[4] / tm, v1 = st ? 0.999 : f[5] / tm;
      const uvs = [[off[0], off[1]], [off[0] + u1, off[1]], [off[0] + u1, off[1] + v1], [off[0], off[1] + v1]];
      const sh = (k === 'ny') ? [1 - ao, 1 - ao, 1 - ao, 1 - ao] : (k === 'py' ? null : [1 - ao, 1 - ao, 1, 1]);
      this.quadPts(m, f.slice(0, 4), uvs, t, sh);
    }
    return this;
  }

  // Cylinder / cone frustum along Y, base at y=0.
  cyl(tile, rTop, rBot, h, seg, m = new THREE.Matrix4(), opts = {}) {
    const W = this._world(m);
    _m3.getNormalMatrix(W);
    const tm = this.tm * (opts.uvScale || 1);
    const capTile = opts.cap ?? tile;
    const circ = Math.PI * 2 * Math.max(rTop, rBot);
    const uMax = opts.stretch ? 0.999 : circ / tm;
    const vMax = opts.stretch ? 0.999 : h / tm;
    const slope = (rBot - rTop) / h;
    const a0 = opts.angle0 || 0;
    const base = this.vcount;
    for (let i = 0; i <= seg; i++) {
      const a = a0 + (i / seg) * Math.PI * 2;
      const cx = Math.cos(a), sz = Math.sin(a);
      _n.set(cx, slope, sz).normalize().applyMatrix3(_m3).normalize();
      const n = _n.clone();
      const pb = new THREE.Vector3(cx * rBot, 0, sz * rBot).applyMatrix4(W);
      const pt = new THREE.Vector3(cx * rTop, h, sz * rTop).applyMatrix4(W);
      this._vert(pb, n, (i / seg) * uMax, 0, tile, 1 - (opts.ao || 0));
      this._vert(pt, n, (i / seg) * uMax, vMax, tile);
    }
    for (let i = 0; i < seg; i++) {
      const a = base + i * 2;
      this.idx.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
    if (opts.caps !== false) {
      for (const [y, r, up] of [[h, rTop, 1], [0, rBot, -1]]) {
        if (r <= 0.001 || (up < 0 && opts.noBottom) || (up > 0 && opts.noTop)) continue;
        const n = new THREE.Vector3(0, up, 0).applyMatrix3(_m3).normalize();
        const c = new THREE.Vector3(0, y, 0).applyMatrix4(W);
        const ci = this._vert(c, n, 0.5, 0.5, capTile);
        const cs = opts.stretchCap ? 0.4995 : r / tm;
        const ring = [];
        for (let i = 0; i <= seg; i++) {
          const a = a0 + (i / seg) * Math.PI * 2;
          const p = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r).applyMatrix4(W);
          ring.push(this._vert(p, n, 0.5 + Math.cos(a) * cs, 0.5 + Math.sin(a) * cs, capTile));
        }
        for (let i = 0; i < seg; i++) {
          if (up > 0) this.idx.push(ci, ring[i + 1], ring[i]); else this.idx.push(ci, ring[i], ring[i + 1]);
        }
      }
    }
    return this;
  }

  // Lathe: profile [[r,y],...] bottom to top.
  lathe(tile, prof, seg, m = new THREE.Matrix4(), opts = {}) {
    const W = this._world(m);
    _m3.getNormalMatrix(W);
    const tm = this.tm * (opts.uvScale || 1);
    const maxR = Math.max(...prof.map((p) => p[0]));
    const uMax = opts.stretch ? 0.999 : (Math.PI * 2 * maxR) / tm;
    let len = 0; const vs = [0];
    for (let j = 1; j < prof.length; j++) { len += Math.hypot(prof[j][0] - prof[j - 1][0], prof[j][1] - prof[j - 1][1]); vs.push(len); }
    const vScale = opts.stretch ? 0.999 / len : 1 / tm;
    const base = this.vcount;
    const rows = prof.length;
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      for (let j = 0; j < rows; j++) {
        const [r, y] = prof[j];
        const jp = prof[Math.max(0, j - 1)], jn = prof[Math.min(rows - 1, j + 1)];
        const dy = jn[1] - jp[1], dr = jn[0] - jp[0];
        _n.set(ca * dy, -dr, sa * dy).normalize().applyMatrix3(_m3).normalize();
        const p = new THREE.Vector3(ca * r, y, sa * r).applyMatrix4(W);
        this._vert(p, _n.clone(), (i / seg) * uMax, vs[j] * vScale, typeof tile === 'function' ? tile(j) : tile);
      }
    }
    for (let i = 0; i < seg; i++) for (let j = 0; j < rows - 1; j++) {
      const a = base + i * rows + j, b = base + (i + 1) * rows + j;
      this.idx.push(a, b + 1, b, a, a + 1, b + 1);
    }
    return this;
  }

  // Gable roof: ridge along X, width w (x), depth d (z), rise h, thickness t, overhang o.
  gableRoof(tile, w, d, h, m, opts = {}) {
    const t = opts.thick ?? 0.12;
    const hd = d / 2;
    const slopeLen = Math.hypot(hd, h);
    const ang = Math.atan2(h, hd);
    for (const s of [1, -1]) {
      const mm = new THREE.Matrix4().multiplyMatrices(m, M(0, h / 2, (s * hd) / 2, s * ang, 0, 0));
      this.box({ py: tile, ny: opts.under ?? T_UNDER, px: opts.edge ?? T_UNDER, nx: opts.edge ?? T_UNDER, pz: opts.edge ?? T_UNDER, nz: opts.edge ?? T_UNDER },
        w, t, slopeLen, mm, { off: [s > 0 ? 0 : 0.37, 0] });
    }
    return this;
  }

  // Triangle gable wall (in XY plane facing +Z), width w, height h.
  gable(tile, w, h, m, opts = {}) {
    const tm = this.tm;
    const both = opts.both !== false;
    this.tri(m, [[-w / 2, 0, 0], [w / 2, 0, 0], [0, h, 0]], [[0, 0], [w / tm, 0], [w / 2 / tm, h / tm]], tile);
    if (both) this.tri(m, [[w / 2, 0, 0], [-w / 2, 0, 0], [0, h, 0]], [[0, 0], [w / tm, 0], [w / 2 / tm, h / tm]], tile);
    return this;
  }

  append(b) {
    const o = this.vcount;
    this.pos.push(...b.pos); this.nrm.push(...b.nrm); this.uv.push(...b.uv); this.tile.push(...b.tile);
    this.col.push(...b.col); this.emit.push(...b.emit);
    for (const i of b.idx) this.idx.push(i + o);
    this.vcount += b.vcount;
    return this;
  }

  // Append another batch transformed by matrix m.
  appendT(b, m) {
    const o = this.vcount;
    _m3.getNormalMatrix(m);
    for (let i = 0; i < b.vcount; i++) {
      _v.set(b.pos[i * 3], b.pos[i * 3 + 1], b.pos[i * 3 + 2]).applyMatrix4(m);
      _n.set(b.nrm[i * 3], b.nrm[i * 3 + 1], b.nrm[i * 3 + 2]).applyMatrix3(_m3).normalize();
      this.pos.push(_v.x, _v.y, _v.z); this.nrm.push(_n.x, _n.y, _n.z);
    }
    this.uv.push(...b.uv); this.tile.push(...b.tile); this.col.push(...b.col); this.emit.push(...b.emit);
    for (const i of b.idx) this.idx.push(i + o);
    this.vcount += b.vcount;
    return this;
  }

  get empty() { return this.vcount === 0; }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aTile', new THREE.Float32BufferAttribute(this.tile, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aEmit', new THREE.Float32BufferAttribute(this.emit, 4));
    g.setIndex(this.vcount > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

const T_UNDER = 4; // planks underside of roofs
