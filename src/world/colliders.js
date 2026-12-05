// 2D collision world (circles + oriented boxes with vertical extents) on a
// spatial hash, plus walkable platforms (bridge decks, stairs, floors).
export class Colliders {
  constructor(cell = 8) { this.cell = cell; this.map = new Map(); this.platforms = []; this.pmap = new Map(); }
  _key(i, j) { return i * 73856093 ^ j * 19349663; }
  _insert(obj, map, minX, minZ, maxX, maxZ) {
    const c = this.cell;
    obj._keys = [];
    for (let i = Math.floor(minX / c); i <= Math.floor(maxX / c); i++) for (let j = Math.floor(minZ / c); j <= Math.floor(maxZ / c); j++) {
      const k = this._key(i, j);
      let arr = map.get(k); if (!arr) map.set(k, (arr = []));
      arr.push(obj); obj._keys.push(k);
    }
    return obj;
  }
  addCircle(x, z, r, opts = {}) {
    return this._insert({ type: 0, x, z, r, y0: opts.y0 ?? -1e9, y1: opts.y1 ?? 1e9, tag: opts.tag, solid: true }, this.map, x - r, z - r, x + r, z + r);
  }
  addBox(x, z, hw, hd, rot = 0, opts = {}) {
    const c = Math.cos(rot), s = Math.sin(rot);
    const ext = Math.abs(hw * c) + Math.abs(hd * s), extz = Math.abs(hw * s) + Math.abs(hd * c);
    return this._insert({ type: 1, x, z, hw, hd, c, s, y0: opts.y0 ?? -1e9, y1: opts.y1 ?? 1e9, tag: opts.tag, solid: true }, this.map, x - ext, z - extz, x + ext, z + extz);
  }
  remove(obj) {
    for (const k of obj._keys || []) { const arr = this.map.get(k); if (arr) { const i = arr.indexOf(obj); if (i >= 0) arr.splice(i, 1); } }
    obj._keys = [];
  }
  addPlatform(x, z, hw, hd, rot, top, opts = {}) {
    const c = Math.cos(rot), s = Math.sin(rot);
    const ext = Math.abs(hw * c) + Math.abs(hd * s) + 1, extz = Math.abs(hw * s) + Math.abs(hd * c) + 1;
    // slope: top height varies along local x from topA to topB (for ramps/stairs)
    return this._insert({ x, z, hw, hd, c, s, top, slope: opts.slope || 0, surface: opts.surface || 'wood' }, this.pmap, x - ext, z - extz, x + ext, z + extz);
  }
  near(x, z, r, map = this.map) {
    const c = this.cell, out = new Set();
    for (let i = Math.floor((x - r) / c); i <= Math.floor((x + r) / c); i++) for (let j = Math.floor((z - r) / c); j <= Math.floor((z + r) / c); j++) {
      const arr = map.get(this._key(i, j)); if (arr) for (const o of arr) out.add(o);
    }
    return out;
  }
  // Highest platform top under (x,z) not more than `maxUp` above y.
  platformAt(x, z, y, maxUp = 0.6) {
    let best = -Infinity, surf = null;
    for (const p of this.near(x, z, 0.5, this.pmap)) {
      const dx = x - p.x, dz = z - p.z;
      const lx = dx * p.c - dz * p.s, lz = dx * p.s + dz * p.c;
      if (Math.abs(lx) > p.hw || Math.abs(lz) > p.hd) continue;
      const top = p.top + lx * p.slope;
      if (top <= y + maxUp && top > best) { best = top; surf = p.surface; }
    }
    return { y: best, surface: surf };
  }
  // Push a cylinder (pos.x, pos.z, radius, feet y .. y+height) out of solids.
  resolve(pos, radius, height = 1.8) {
    let hit = false;
    for (let iter = 0; iter < 2; iter++) {
      for (const o of this.near(pos.x, pos.z, radius + 1)) {
        if (!o.solid) continue;
        if (pos.y + height < o.y0 || pos.y > o.y1) continue;
        if (o.type === 0) {
          const dx = pos.x - o.x, dz = pos.z - o.z, d = Math.hypot(dx, dz), m = o.r + radius;
          if (d < m && d > 1e-5) { pos.x = o.x + (dx / d) * m; pos.z = o.z + (dz / d) * m; hit = true; }
        } else {
          const dx = pos.x - o.x, dz = pos.z - o.z;
          let lx = dx * o.c - dz * o.s, lz = dx * o.s + dz * o.c;
          const cx = Math.max(-o.hw, Math.min(o.hw, lx)), cz = Math.max(-o.hd, Math.min(o.hd, lz));
          let ex = lx - cx, ez = lz - cz, d = Math.hypot(ex, ez);
          if (d < radius) {
            if (d < 1e-5) {
              // inside: push out along smallest axis
              const px = o.hw - Math.abs(lx), pz = o.hd - Math.abs(lz);
              if (px < pz) lx = Math.sign(lx || 1) * (o.hw + radius); else lz = Math.sign(lz || 1) * (o.hd + radius);
            } else { lx = cx + (ex / d) * radius; lz = cz + (ez / d) * radius; }
            pos.x = o.x + lx * o.c + lz * o.s; pos.z = o.z - lx * o.s + lz * o.c; hit = true;
          }
        }
      }
    }
    return hit;
  }
  // Segment test for line of sight / arrows (2D, ignoring height ranges below y)
  blocked(ax, az, bx, bz, y) {
    const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.8);
    for (let i = 1; i < steps; i++) {
      const x = ax + (bx - ax) * i / steps, z = az + (bz - az) * i / steps;
      for (const o of this.near(x, z, 0.5)) {
        if (!o.solid || y < o.y0 || y > o.y1) continue;
        if (o.type === 0) { if (Math.hypot(x - o.x, z - o.z) < o.r) return true; }
        else { const dx = x - o.x, dz = z - o.z; if (Math.abs(dx * o.c - dz * o.s) < o.hw && Math.abs(dx * o.s + dz * o.c) < o.hd) return true; }
      }
    }
    return false;
  }
}
