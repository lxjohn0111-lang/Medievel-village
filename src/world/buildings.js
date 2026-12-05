// Architecture builders. Everything is assembled from atlas-textured boxes,
// prisms, cylinders and lathes into per-site merged meshes.
import * as THREE from 'three';
import { Batch, M } from '../render/batch.js';
import { T } from '../render/textures.js';
import { RNG } from '../core/math.js';

const PI = Math.PI;
const WARM = [1.0, 0.62, 0.28];

export class Architect {
  constructor(terrain, colliders) {
    this.t = terrain; this.col = colliders;
    this.sites = [];
    this.lights = []; this.smoke = []; this.fires = []; this.interact = []; this.spots = {};
    this.anim = []; this.groups = [];
    this.begin('misc');
  }
  begin(name) {
    this.cur = new Batch(2, 8); this.cut = new Batch(2, 8);
    this.sites.push({ name, b: this.cur, c: this.cut });
    return this;
  }
  finalize(scene, mats) {
    for (const s of this.sites) {
      if (!s.b.empty) { const m = new THREE.Mesh(s.b.geometry(), mats.atlas); m.castShadow = true; m.receiveShadow = true; scene.add(m); }
      if (!s.c.empty) { const m = new THREE.Mesh(s.c.geometry(), mats.atlasDouble); m.castShadow = true; m.receiveShadow = true; scene.add(m); }
    }
    for (const g of this.groups) {
      const [sb, sc] = g.userData.batches || [];
      if (sb && !sb.empty) { const m = new THREE.Mesh(sb.geometry(), mats.atlas); m.castShadow = true; g.add(m); }
      if (sc && !sc.empty) { const m = new THREE.Mesh(sc.geometry(), mats.atlasDouble); m.castShadow = true; g.add(m); }
      scene.add(g);
    }
  }
  h(x, z) { return this.t.getHeight(x, z); }
  // world-space helpers for a local frame (x,z,rot)
  toWorld(f, lx, lz) { const c = Math.cos(f.rot), s = Math.sin(f.rot); return [f.x + lx * c + lz * s, f.z - lx * s + lz * c]; }

  // ------------------------------------------------------------------ walls
  _walls(W, D) {
    return [
      { rot: 0, ox: 0, oz: D / 2, L: W, front: true },
      { rot: PI / 2, ox: W / 2, oz: 0, L: D },
      { rot: PI, ox: 0, oz: -D / 2, L: W },
      { rot: -PI / 2, ox: -W / 2, oz: 0, L: D },
    ];
  }

  window(b, u, y, w, h, r, opts = {}) {
    // glass (night glow)
    b.glow(...WARM, 2);
    b.box(T.WINDOW, w, h, 0.04, M(u, y, 0.02), { stretch: true, skip: ['nz'] });
    b.noGlow();
    const fr = 0.1;
    b.box(T.TIMBER, w + fr * 2, fr, 0.14, M(u, y + h / 2 + fr / 2, 0.07));
    b.box(T.TIMBER, fr, h, 0.14, M(u - w / 2 - fr / 2, y, 0.07));
    b.box(T.TIMBER, fr, h, 0.14, M(u + w / 2 + fr / 2, y, 0.07));
    b.box(T.PLANKS, w + 0.35, 0.08, 0.24, M(u, y - h / 2 - 0.04, 0.12)); // sill
    if (opts.shutters) {
      const st = opts.shutterTile;
      for (const s of [-1, 1]) {
        const ang = s * (PI * 0.62 + r.range(-0.15, 0.15));
        const hx = u + s * (w / 2 + fr);
        b.push(M(hx, y, 0.1, 0, ang, 0));
        b.box(st, w / 2 + 0.02, h + 0.05, 0.05, M(s * (w / 4 + 0.01), 0, 0), { stretch: true });
        b.pop();
      }
    }
    if (opts.flowers) {
      b.box({ py: T.FLOWERBOX, side: T.PLANKS, ny: T.PLANKS }, w + 0.2, 0.24, 0.3, M(u, y - h / 2 - 0.22, 0.2));
      // little blooms poking up
      for (let i = 0; i < 4; i++) b.box(T.FLOWERBOX, 0.16, 0.12, 0.16, M(u - w / 2 + 0.15 + i * (w - 0.3) / 3, y - h / 2 - 0.04, 0.2 + r.range(-0.05, 0.05)), { stretch: true });
    }
  }

  door(b, u, w, h, y = 0) {
    b.box(T.DOOR, w, h, 0.05, M(u, y + h / 2, 0.025), { stretch: true, skip: ['nz'] });
    b.box(T.TIMBER, w + 0.3, 0.18, 0.18, M(u, y + h + 0.09, 0.09));
    b.box(T.TIMBER, 0.15, h, 0.16, M(u - w / 2 - 0.075, y + h / 2, 0.08));
    b.box(T.TIMBER, 0.15, h, 0.16, M(u + w / 2 + 0.075, y + h / 2, 0.08));
  }

  // timber frame + openings for one storey
  frame(b, W, D, y0, H, r, o) {
    const walls = this._walls(W, D);
    for (const wl of walls) {
      b.push(M(wl.ox, 0, wl.oz, 0, wl.rot, 0));
      const L = wl.L;
      const openings = [];
      if (wl.front && o.door) { const du = o.doorU ?? r.range(-L * 0.2, L * 0.2); openings.push({ u: du, w: 1.15, door: true }); }
      const nWin = Math.max(1, Math.floor(L / 2.3));
      for (let i = 0; i < nWin; i++) {
        const u = -L / 2 + (i + 0.5) * L / nWin;
        if (openings.some((p) => Math.abs(p.u - u) < 1.35)) continue;
        if (!wl.front && r.chance(0.25)) continue;
        openings.push({ u, w: r.chance(0.3) ? 0.7 : 0.9, door: false });
      }
      // sill and head beams
      b.box(T.TIMBER, L + 0.12, 0.2, 0.14, M(0, y0 + 0.1, 0.07));
      b.box(T.TIMBER, L + 0.12, 0.2, 0.14, M(0, y0 + H - 0.1, 0.07));
      // posts at corners and between openings
      const posts = [-L / 2, L / 2];
      for (let u = -L / 2 + 1.1; u < L / 2 - 0.5; u += 1.1) if (!openings.some((p) => Math.abs(p.u - u) < p.w / 2 + 0.25)) posts.push(u);
      for (const u of posts) b.box(T.TIMBER, 0.18, H, 0.14, M(u, y0 + H / 2, 0.07));
      // mid rail segments (skip openings)
      const railY = y0 + 0.95;
      const cuts = openings.map((p) => [p.u - p.w / 2 - 0.12, p.u + p.w / 2 + 0.12]).sort((a, c) => a[0] - c[0]);
      let s = -L / 2;
      for (const [a, c] of [...cuts, [L / 2, L / 2]]) { if (a - s > 0.3) b.box(T.TIMBER, a - s, 0.14, 0.12, M((a + s) / 2, railY, 0.06)); s = Math.max(s, c); }
      // braces near corners
      for (const sgn of [-1, 1]) {
        const cu = sgn * (L / 2 - 0.55);
        if (openings.some((p) => Math.abs(p.u - cu) < p.w / 2 + 0.6)) continue;
        const len = Math.hypot(0.9, H * 0.55);
        b.box(T.TIMBER, 0.14, len, 0.12, M(cu, y0 + H * 0.3 + 0.2, 0.065, 0, 0, sgn * Math.atan2(0.9, H * 0.55)));
      }
      for (const p of openings) {
        if (p.door) {
          this.door(b, p.u, p.w, 2.1, y0);
          if (o.lantern) { b.glow(1.0, 0.7, 0.3, 2); b.box(T.LANTERN, 0.18, 0.26, 0.18, M(p.u + p.w / 2 + 0.4, y0 + 2.1, 0.25), { stretch: true }); b.noGlow(); b.box(T.IRON, 0.04, 0.04, 0.3, M(p.u + p.w / 2 + 0.4, y0 + 2.27, 0.15)); }
        } else this.window(b, p.u, y0 + (o.upper ? 1.35 : 1.45), p.w, o.upper ? 1.0 : 1.05, r, { shutters: r.chance(0.65), shutterTile: o.shutter, flowers: !o.upper ? r.chance(0.5) : r.chance(0.3) });
      }
      b.pop();
    }
  }

  // ------------------------------------------------------------------ house
  house(o) {
    const r = new RNG(o.seed || 1);
    const { x, z, rot } = o;
    const W = o.w, D = o.d, floors = o.floors || 1;
    const y0 = o.y ?? this.h(x, z);
    const b = this.cur;
    const plasterTile = o.plaster ?? r.pick([T.PLASTER, T.PLASTER, T.PLASTER_CREAM, T.PLASTER_OCHRE]);
    const roofTile = o.roof ?? r.pick([T.ROOF_RED, T.ROOF_RED, T.ROOF_BROWN, T.ROOF_SLATE, T.THATCH]);
    const shutter = r.pick([T.SHUTTER_GREEN, T.SHUTTER_BLUE, T.PLANKS_V]);
    b.push(M(x, y0, z, 0, rot, 0));
    const plinth = 0.5, H1 = 2.7, H2 = 2.45, jet = floors > 1 ? 0.38 : 0;
    b.box(T.STONE, W + 0.3, plinth + 1.0, D + 0.3, M(0, plinth / 2 - 0.5, 0), { off: [r.next(), r.next()] });
    const tint = r.range(0.92, 1.04);
    b.tint(tint, tint * r.range(0.97, 1.0), tint * r.range(0.93, 1.0));
    b.box(plasterTile, W, H1, D, M(0, plinth + H1 / 2, 0), { ao: 0.3, skip: ['ny', 'py'], off: [r.next(), r.next()] });
    b.resetTint();
    this.frame(b, W, D, plinth, H1, r, { door: true, doorU: o.doorU, shutter, lantern: true });
    let top = plinth + H1;
    let Wt = W, Dt = D;
    if (floors > 1) {
      for (let u = -W / 2 + 0.25; u <= W / 2 - 0.2; u += 0.6) b.box(T.TIMBER, 0.14, 0.16, D + 2 * jet + 0.12, M(u, top + 0.08, 0));
      b.box(T.TIMBER, W + 2 * jet + 0.1, 0.18, D + 2 * jet + 0.1, M(0, top + 0.25, 0));
      Wt = W + 2 * jet; Dt = D + 2 * jet;
      b.tint(tint, tint * 0.99, tint * 0.97);
      b.box(plasterTile, Wt, H2, Dt, M(0, top + 0.34 + H2 / 2, 0), { skip: ['ny', 'py'], off: [r.next(), r.next()] });
      b.resetTint();
      this.frame(b, Wt, Dt, top + 0.34, H2, r, { door: false, upper: true, shutter });
      top += 0.34 + H2;
    }
    b.box(T.PLANKS, Wt, 0.1, Dt, M(0, top - 0.05, 0));
    // roof
    const ov = 0.5, pitch = o.pitch ?? r.range(0.78, 0.95);
    const thick = roofTile === T.THATCH ? 0.32 : 0.16;
    const rise = (Dt / 2 + ov) * Math.tan(pitch);
    const ry = top - ov * Math.tan(pitch);
    b.gableRoof(roofTile, Wt + 2 * ov, Dt + 2 * ov, rise, M(0, ry, 0), { thick });
    b.box(T.TIMBER, Wt + 2 * ov + 0.15, 0.22, 0.22, M(0, ry + rise + 0.02, 0));
    if (roofTile !== T.THATCH) b.box(roofTile, Wt + 2 * ov, 0.14, 0.42, M(0, ry + rise + 0.12, 0));
    else b.box(T.THATCH, Wt + 2 * ov + 0.1, 0.3, 0.7, M(0, ry + rise + 0.05, 0));
    // gables with timber
    const gh = (Dt / 2) * Math.tan(pitch);
    for (const s of [-1, 1]) {
      b.push(M(s * Wt / 2, top, 0, 0, s * PI / 2, 0));
      b.tint(tint, tint, tint);
      b.gable(plasterTile, Dt, gh, M(0, 0, 0), { both: false });
      b.resetTint();
      b.box(T.TIMBER, 0.16, gh * 0.95, 0.12, M(0, gh * 0.47, 0.06));
      b.box(T.TIMBER, Dt * 0.7, 0.14, 0.12, M(0, gh * 0.33, 0.06));
      if (r.chance(0.7)) this.window(b, 0, gh * 0.33 + 0.6, 0.55, 0.55, r, {});
      b.pop();
    }
    // chimney
    if (o.chimney !== false && r.chance(0.8)) {
      const cx = (r.chance(0.5) ? 1 : -1) * (Wt / 2 - 0.9), cz = r.range(-0.3, 0.3);
      const ch = ry + rise + 1.0;
      const ct = r.chance(0.5) ? T.BRICK : T.STONE;
      b.box(ct, 0.9, ch, 0.9, M(cx, ch / 2, cz - Dt * 0.18), { off: [r.next(), 0] });
      b.box(T.STONE, 1.1, 0.15, 1.1, M(cx, ch, cz - Dt * 0.18));
      b.cyl(T.POTTERY, 0.14, 0.16, 0.35, 6, M(cx - 0.2, ch + 0.07, cz - Dt * 0.18));
      b.cyl(T.POTTERY, 0.14, 0.16, 0.3, 6, M(cx + 0.2, ch + 0.07, cz - Dt * 0.18));
      const [wx, wz] = this.toWorld({ x, z, rot }, cx, cz - Dt * 0.18);
      this.smoke.push(new THREE.Vector3(wx, y0 + ch + 0.4, wz));
    }
    // dormer on front slope
    if (o.dormer ?? r.chance(0.35)) {
      const dz = Dt / 2 - 0.7, dy = top + 0.1;
      b.tint(tint, tint, tint);
      b.box(plasterTile, 1.3, 1.25, 1.4, M(0, dy + 0.62, dz - 0.4), { skip: ['ny'] });
      b.resetTint();
      this.window(b, 0, dy + 0.65, 0.6, 0.6, r, {});
      b.push(M(0, dy + 0.65, dz + 0.31)); this.window(b, 0, 0, 0.6, 0.6, r, {}); b.pop();
      b.gableRoof(roofTile, 1.6, 1.7, 0.7, M(0, dy + 1.25, dz - 0.4, 0, PI / 2, 0), { thick: 0.1 });
    }
    // front step & yard props
    b.box(T.STONE, 1.4, 0.3, 0.6, M(o.doorU ?? 0, 0.1, D / 2 + 0.35), { off: [r.next(), r.next()] });
    b.pop();
    // props around
    const f = { x, z, rot };
    if (r.chance(0.6)) this.woodpile(f, (r.chance(0.5) ? 1 : -1) * (W / 2 + 0.6), -D * 0.1, r);
    if (r.chance(0.5)) this.barrel(...this.toWorld(f, W / 2 - 0.4, D / 2 + 0.8), r.next() * 6, r);
    if (r.chance(0.35)) this.bench(f, -W / 2 + 1.1, D / 2 + 0.7);
    this.col.addBox(x, z, W / 2 + 0.15, D / 2 + 0.15, rot, { tag: 'building' });
    this.spots[o.id || ('house' + this.groups.length + '_' + Math.round(x))] = { x: this.toWorld(f, o.doorU ?? 0, D / 2 + 1.6)[0], z: this.toWorld(f, o.doorU ?? 0, D / 2 + 1.6)[1], rot };
    return { top, y0 };
  }

  woodpile(f, lx, lz, r) {
    const [x, z] = this.toWorld(f, lx, lz);
    const y = this.h(x, z);
    const b = this.cur;
    b.push(M(x, y, z, 0, f.rot + PI / 2, 0));
    b.box({ pz: T.FIREWOOD, nz: T.FIREWOOD, px: T.BARK, nx: T.BARK, py: T.BARK, ny: T.BARK }, 1.8, 1.1, 0.6, M(0, 0.55, 0), { stretch: true });
    b.box(T.PLANKS, 2.0, 0.08, 0.8, M(0, 1.18, 0, 0.15, 0, 0));
    b.pop();
    this.col.addBox(x, z, 0.9, 0.35, f.rot + PI / 2, { tag: 'prop', y1: y + 1.2 });
  }

  barrel(x, z, rot, r, opts = {}) {
    const y = opts.y ?? this.h(x, z);
    const b = this.cur;
    b.push(M(x, y, z, 0, rot, 0));
    const prof = [[0.27, 0], [0.33, 0.25], [0.35, 0.45], [0.33, 0.68], [0.27, 0.9]];
    b.lathe(T.BARREL, prof, 10, M(0, 0, 0), { stretch: true });
    b.cyl(T.LOG_END, 0.26, 0.26, 0.02, 10, M(0, 0.88, 0), { stretchCap: true, cap: T.LOG_END });
    for (const hy of [0.12, 0.72]) b.cyl(T.IRON, 0.315, 0.305, 0.06, 10, M(0, hy, 0), { caps: false });
    b.cyl(T.IRON, 0.355, 0.355, 0.05, 10, M(0, 0.43, 0), { caps: false });
    b.pop();
    if (!opts.noCollide) this.col.addCircle(x, z, 0.38, { tag: 'prop', y1: y + 0.9 });
  }

  crate(x, z, rot, s = 0.8, y = null) {
    const yy = y ?? this.h(x, z);
    this.cur.box(T.CRATE, s, s, s, M(x, yy + s / 2, z, 0, rot, 0), { stretch: true });
    this.col.addBox(x, z, s / 2 + 0.05, s / 2 + 0.05, rot, { tag: 'prop', y1: yy + s });
  }

  bench(f, lx, lz) {
    const [x, z] = this.toWorld(f, lx, lz);
    const y = this.h(x, z), b = this.cur;
    b.push(M(x, y, z, 0, f.rot, 0));
    b.box(T.PLANKS, 1.6, 0.08, 0.4, M(0, 0.45, 0));
    for (const s of [-0.6, 0.6]) b.box(T.TIMBER, 0.1, 0.45, 0.32, M(s, 0.22, 0));
    b.pop();
  }

  lamppost(x, z) {
    const y = this.h(x, z), b = this.cur;
    b.cyl(T.TIMBER, 0.09, 0.12, 3.1, 6, M(x, y, z));
    b.box(T.TIMBER, 0.9, 0.1, 0.1, M(x + 0.35, y + 3.0, z));
    b.box(T.IRON, 0.03, 0.3, 0.03, M(x + 0.7, y + 2.8, z));
    b.glow(1, 0.7, 0.3, 2);
    b.box(T.LANTERN, 0.26, 0.36, 0.26, M(x + 0.7, y + 2.5, z), { stretch: true });
    b.noGlow();
    b.cyl(T.IRON, 0.02, 0.2, 0.14, 4, M(x + 0.7, y + 2.68, z), { angle0: PI / 4 });
    this.col.addCircle(x, z, 0.18, { tag: 'post' });
    this.lights.push({ x: x + 0.7, y: y + 2.4, z, color: 0xffa050, kind: 'lantern' });
  }

  // ------------------------------------------------------------------ village features
  well(x, z) {
    const y = this.h(x, z), b = this.cur;
    b.push(M(x, y, z));
    b.cyl(T.STONE, 1.15, 1.2, 1.0, 14, M(0, -0.1, 0), { noTop: true });
    b.cyl(T.STONE_MOSS, 0.85, 0.85, 1.0, 14, M(0, -0.1, 0), { caps: false });
    b.lathe(T.STONE, [[0.85, 0.9], [1.25, 0.92], [1.25, 1.02], [0.85, 1.02]], 14, M(0, 0, 0));
    b.cyl(T.BLACK, 0.86, 0.86, 0.02, 14, M(0, 0.35, 0), { caps: true });
    for (const s of [-1, 1]) b.box(T.TIMBER, 0.18, 2.5, 0.18, M(s * 1.0, 1.2, 0));
    b.box(T.TIMBER, 2.3, 0.16, 0.16, M(0, 2.25, 0));
    b.cyl(T.LOG_END, 0.12, 0.12, 1.6, 8, M(-0.8, 1.7, 0, 0, 0, PI / 2), { cap: T.LOG_END });
    b.box(T.IRON, 0.05, 0.4, 0.05, M(0.95, 1.6, 0.2));
    b.box(T.ROPE, 0.04, 1.1, 0.04, M(0, 1.15, 0));
    b.cyl(T.BARREL, 0.15, 0.13, 0.25, 8, M(0, 0.55, 0));
    b.gableRoof(T.ROOF_BROWN, 2.8, 2.2, 0.9, M(0, 2.35, 0), { thick: 0.1 });
    b.pop();
    this.col.addCircle(x, z, 1.3, { tag: 'well', y1: y + 1.1 });
  }

  stall(x, z, rot, r, awning) {
    const y = this.h(x, z), b = this.cur, c = this.cut;
    b.push(M(x, y, z, 0, rot, 0)); c.push(M(x, y, z, 0, rot, 0));
    for (const [px, pz, ph] of [[-1.3, 0.9, 2.3], [1.3, 0.9, 2.3], [-1.3, -0.9, 2.7], [1.3, -0.9, 2.7]]) b.box(T.TIMBER, 0.14, ph, 0.14, M(px, ph / 2, pz));
    b.box(T.PLANKS, 2.8, 0.12, 1.0, M(0, 0.95, 0.5));
    b.box(T.PLANKS_V, 2.7, 0.9, 0.06, M(0, 0.45, 1.0));
    const goods = r.pick([T.PRODUCE, T.BREAD, T.POTTERY, T.HAY]);
    b.box({ py: goods, side: T.PLANKS, ny: T.PLANKS }, 2.4, 0.2, 0.7, M(0, 1.11, 0.5), { stretch: true });
    for (let i = 0; i < 3; i++) b.box(T.CRATE, 0.45, 0.45, 0.45, M(-0.9 + i * 0.9, 0.22, -0.4, 0, r.next(), 0), { stretch: true });
    if (goods === T.POTTERY) for (let i = 0; i < 4; i++) b.lathe(T.POTTERY, [[0.06, 0], [0.14, 0.08], [0.15, 0.18], [0.08, 0.3], [0.1, 0.36]], 8, M(-0.9 + i * 0.6, 1.21, 0.4));
    const slope = Math.atan2(0.45, 2.0);
    c.box({ py: awning, ny: awning, side: awning }, 3.2, 0.04, 2.2, M(0, 2.55, 0, -slope, 0, 0), { stretch: true });
    c.box(awning, 3.2, 0.5, 0.03, M(0, 2.1, 1.1), { stretch: true });
    b.pop(); c.pop();
    this.col.addBox(x, z, 1.45, 1.0, rot, { tag: 'stall' });
  }

  noticeBoard(x, z, rot) {
    const y = this.h(x, z), b = this.cur;
    b.push(M(x, y, z, 0, rot, 0));
    for (const s of [-0.85, 0.85]) b.box(T.TIMBER, 0.14, 2.4, 0.14, M(s, 1.2, 0));
    b.box({ pz: T.NOTICE, nz: T.PLANKS, side: T.PLANKS }, 1.6, 1.1, 0.08, M(0, 1.45, 0), { stretch: true });
    b.gableRoof(T.ROOF_BROWN, 2.1, 0.7, 0.3, M(0, 2.35, 0), { thick: 0.06 });
    b.pop();
    this.col.addBox(x, z, 0.9, 0.15, rot, { tag: 'board' });
    const [ix, iz] = this.toWorld({ x, z, rot }, 0, 0.9);
    this.interact.push({ x: ix, z: iz, y: y + 1.4, r: 2.2, type: 'board', label: 'Read the Notice Board' });
  }

  signpost(x, z, targets) {
    const y = this.h(x, z), b = this.cur;
    b.cyl(T.TIMBER, 0.08, 0.1, 2.6, 6, M(x, y, z));
    targets.forEach((ang, i) => {
      b.push(M(x, y + 2.2 - i * 0.35, z, 0, ang, 0));
      b.box(T.PLANKS, 0.06, 0.24, 1.1, M(0, 0, 0.6));
      b.box(T.PLANKS, 0.06, 0.16, 0.2, M(0, 0, 1.2, PI / 4, 0, 0));
      b.pop();
    });
    this.col.addCircle(x, z, 0.15, { tag: 'post' });
  }

  fence(pts, opts = {}) {
    const b = this.cur;
    const post = opts.post ?? 2.2;
    for (let k = 0; k < pts.length - 1; k++) {
      const [ax, az] = pts[k], [bx, bz] = pts[k + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const n = Math.max(1, Math.round(len / post));
      for (let i = 0; i <= n; i++) {
        if (i === n && k < pts.length - 2) continue;
        const x = ax + (bx - ax) * i / n, z = az + (bz - az) * i / n;
        const y = this.h(x, z);
        b.box(T.TIMBER, 0.13, 1.2, 0.13, M(x, y + 0.5, z, 0, Math.atan2(bx - ax, bz - az), (i * 7 % 3 - 1) * 0.04));
        if (i < n) {
          const x2 = ax + (bx - ax) * (i + 1) / n, z2 = az + (bz - az) * (i + 1) / n, y2 = this.h(x2, z2);
          const seg = Math.hypot(x2 - x, z2 - z), mx = (x + x2) / 2, mz = (z + z2) / 2, my = (y + y2) / 2;
          const ang = Math.atan2(x2 - x, z2 - z), tilt = Math.atan2(y2 - y, seg);
          for (const ry of [0.45, 0.85]) b.box(T.PLANKS, 0.06, 0.1, seg + 0.1, M(mx, my + ry, mz, -tilt, ang, 0));
          if (opts.collide !== false) this.col.addBox(mx, mz, 0.08, seg / 2, ang, { tag: 'fence', y1: my + 1.0 });
        }
      }
    }
  }

  stoneWall(pts, height = 0.9) {
    const b = this.cur;
    for (let k = 0; k < pts.length - 1; k++) {
      const [ax, az] = pts[k], [bx, bz] = pts[k + 1];
      const len = Math.hypot(bx - ax, bz - az), n = Math.ceil(len / 2.5);
      for (let i = 0; i < n; i++) {
        const x = ax + (bx - ax) * (i + 0.5) / n, z = az + (bz - az) * (i + 0.5) / n, y = this.h(x, z);
        const ang = Math.atan2(bx - ax, bz - az);
        b.box(T.STONE_MOSS, 0.7, height + 0.4, len / n + 0.05, M(x, y + height / 2 - 0.2, z, 0, ang, 0), { off: [i * 0.37, 0] });
        this.col.addBox(x, z, 0.35, len / n / 2, ang, { tag: 'wall', y1: y + height });
      }
    }
  }

  haystack(x, z, r) {
    const y = this.h(x, z), b = this.cur;
    const s = r.range(0.9, 1.2);
    b.lathe(T.HAY, [[1.3 * s, -0.2], [1.45 * s, 0.6], [1.35 * s, 1.3], [0.9 * s, 2.1], [0.3 * s, 2.6], [0.05, 2.7]], 12, M(x, y, z, 0, r.next() * 6, 0));
    b.cyl(T.TIMBER, 0.05, 0.05, 1.0, 4, M(x, y + 2.4, z));
    this.col.addCircle(x, z, 1.4 * s, { tag: 'hay', y1: y + 2.5 });
  }

  hayBale(x, z, rot) {
    const y = this.h(x, z);
    this.cur.cyl(T.HAY, 0.6, 0.6, 1.1, 10, M(x, y + 0.6, z, 0, rot, PI / 2), { cap: T.HAY });
    this.col.addCircle(x, z, 0.65, { tag: 'hay', y1: y + 1.2 });
  }

  cart(x, z, rot, r) {
    const y = this.h(x, z), b = this.cur, c = this.cut;
    b.push(M(x, y, z, 0, rot, 0));
    b.box(T.PLANKS, 1.5, 0.1, 2.4, M(0, 0.75, 0));
    for (const s of [-1, 1]) { b.box(T.PLANKS, 0.08, 0.45, 2.4, M(s * 0.74, 1.0, 0)); }
    b.box(T.PLANKS, 1.5, 0.45, 0.08, M(0, 1.0, -1.18));
    for (const s of [-0.35, 0.35]) b.box(T.TIMBER, 0.1, 0.1, 1.8, M(s, 0.62, 2.0, -0.12, 0, 0));
    b.cyl(T.IRON, 0.05, 0.05, 1.9, 6, M(-0.95, 0.5, 0, 0, 0, PI / 2), { caps: false });
    if (r.chance(0.5)) b.box({ py: T.HAY, side: T.HAY }, 1.4, 0.5, 2.2, M(0, 1.05, 0), { stretch: true });
    else for (let i = 0; i < 3; i++) b.box(T.BURLAP, 0.5, 0.35, 0.6, M(r.range(-0.35, 0.35), 0.98, -0.7 + i * 0.7, 0, r.next(), 0.1));
    b.pop();
    c.push(M(x, y, z, 0, rot, 0));
    for (const s of [-1, 1]) c.box({ px: T.WHEEL, nx: T.WHEEL, side: null }, 0.06, 1.0, 1.0, M(s * 0.88, 0.5, 0), { stretch: true });
    c.pop();
    this.col.addBox(x, z, 0.85, 1.3, rot, { tag: 'cart', y1: y + 1.3 });
  }

  // ------------------------------------------------------------------ special buildings
  tavern(x, z, rot) {
    const res = this.house({ x, z, rot, w: 10, d: 7, floors: 2, roof: T.THATCH, plaster: T.PLASTER_CREAM, seed: 77, doorU: 0, dormer: true, id: 'tavern' });
    const f = { x, z, rot }, b = this.cur;
    // hanging sign
    const [sx, sz] = this.toWorld(f, 2.2, 3.5 + 0.9);
    b.push(M(sx, res.y0, sz, 0, rot, 0));
    b.box(T.TIMBER, 0.12, 0.12, 1.3, M(0, 3.15, -0.35));
    b.box(T.IRON, 0.03, 0.25, 0.03, M(0, 2.95, 0.15));
    b.box({ pz: T.SIGN_MUG, nz: T.SIGN_MUG, side: T.PLANKS }, 0.9, 0.9, 0.06, M(0, 2.4, 0.15), { stretch: true });
    b.pop();
    for (const lx of [-3.2, 3.2]) {
      const [tx, tz] = this.toWorld(f, lx, 6.4);
      const y = this.h(tx, tz);
      b.push(M(tx, y, tz, 0, rot, 0));
      b.box(T.PLANKS, 1.0, 0.08, 2.0, M(0, 0.78, 0));
      b.box(T.TIMBER, 0.12, 0.75, 1.6, M(0, 0.38, 0));
      for (const s of [-0.85, 0.85]) b.box(T.PLANKS, 0.35, 0.06, 1.8, M(s, 0.45, 0));
      b.cyl(T.BARREL, 0.06, 0.05, 0.16, 6, M(0.2, 0.82, 0.3));
      b.cyl(T.BARREL, 0.06, 0.05, 0.16, 6, M(-0.15, 0.82, -0.4));
      b.pop();
      this.col.addBox(tx, tz, 0.9, 1.0, rot, { tag: 'table', y1: y + 0.8 });
    }
    for (let i = 0; i < 3; i++) { const [bx, bz] = this.toWorld(f, -5.6, -1.5 + i * 0.8); this.barrel(bx, bz, i, new RNG(i)); }
    const [b2x, b2z] = this.toWorld(f, -5.6, -0.7); this.barrel(b2x, b2z, 0, new RNG(9), { y: this.h(b2x, b2z) + 0.9, noCollide: true });
  }

  smithy(x, z, rot) {
    this.house({ x, z, rot, w: 6, d: 5.5, floors: 1, roof: T.ROOF_SLATE, plaster: T.PLASTER, seed: 31, doorU: -1.2, chimney: false, id: 'smithy' });
    const f = { x, z, rot }, b = this.cur;
    // open forge shed in front-right
    const [sx, sz] = this.toWorld(f, 5.6, 0.5);
    const y = this.h(sx, sz);
    b.push(M(sx, y, sz, 0, rot, 0));
    for (const [px, pz] of [[-2.4, 2.2], [2.4, 2.2], [-2.4, -2.2], [2.4, -2.2]]) b.box(T.TIMBER, 0.2, 3.2, 0.2, M(px, 1.6, pz));
    b.box(T.TIMBER, 5.2, 0.2, 0.2, M(0, 3.2, 2.2)); b.box(T.TIMBER, 5.2, 0.2, 0.2, M(0, 3.2, -2.2));
    b.box(T.ROOF_SLATE, 5.8, 0.12, 5.4, M(0, 3.45, 0, 0.12, 0, 0));
    b.box(T.COBBLE, 5.0, 0.12, 4.6, M(0, 0.0, 0));
    // forge
    b.box(T.STONE, 1.8, 1.0, 1.4, M(-1.2, 0.5, -1.3));
    b.glow(1.0, 0.45, 0.12, 3); b.box(T.COALS, 1.4, 0.06, 1.0, M(-1.2, 1.02, -1.3), { stretch: true }); b.noGlow();
    b.box(T.BRICK, 1.2, 3.6, 1.0, M(-1.2, 2.6, -1.6));
    b.box(T.BRICK, 0.8, 1.6, 0.8, M(-1.2, 4.4, -1.6));
    b.box(T.LEATHER, 0.6, 0.35, 0.9, M(-2.2, 0.95, -1.3, 0, 0, 0.2));
    // anvil
    b.box(T.LOG_END, 0.6, 0.6, 0.6, M(0.5, 0.3, 0.2), { stretch: true });
    b.box(T.IRON, 0.35, 0.25, 0.3, M(0.5, 0.72, 0.2));
    b.box(T.IRON, 0.9, 0.18, 0.34, M(0.5, 0.92, 0.2));
    b.cyl(T.IRON, 0.0, 0.12, 0.35, 6, M(1.12, 0.92, 0.2, 0, 0, -PI / 2), { caps: false });
    // quench barrel & grindstone & rack
    b.cyl(T.BARREL, 0.38, 0.36, 0.75, 10, M(1.6, 0, -1.4)); b.cyl(T.BLACK, 0.34, 0.34, 0.02, 10, M(1.6, 0.7, -1.4));
    b.cyl(T.STONE, 0.45, 0.45, 0.16, 12, M(1.7, 0.85, 1.2, PI / 2, 0, 0), { cap: T.STONE });
    b.box(T.TIMBER, 0.12, 0.8, 0.12, M(1.55, 0.4, 1.2)); b.box(T.TIMBER, 0.12, 0.8, 0.12, M(1.85, 0.4, 1.2));
    b.box(T.TIMBER, 1.8, 0.1, 0.1, M(-1.0, 1.4, 2.0)); b.box(T.TIMBER, 1.8, 0.1, 0.1, M(-1.0, 0.4, 2.0));
    for (let i = 0; i < 5; i++) { b.box(T.STEEL, 0.06, 1.2, 0.02, M(-1.7 + i * 0.35, 1.0, 2.05)); b.box(T.GOLD, 0.22, 0.05, 0.05, M(-1.7 + i * 0.35, 1.5, 2.05)); }
    b.box({ pz: T.SIGN_ANVIL, nz: T.SIGN_ANVIL, side: T.PLANKS }, 0.9, 0.9, 0.06, M(2.4, 2.4, 2.6), { stretch: true });
    b.pop();
    this.col.addBox(...this.toWorld(f, 4.4, -0.8), 0.9, 0.7, rot, { tag: 'forge' });
    this.col.addBox(...this.toWorld(f, 4.4, -1.1), 0.5, 0.5, rot, { tag: 'forge' });
    const [fx, fz] = this.toWorld(f, 4.4, -0.8);
    this.fires.push({ x: fx, y: y + 1.1, z: fz, size: 0.6, kind: 'forge' });
    this.lights.push({ x: fx, y: y + 1.6, z: fz, color: 0xff7a30, kind: 'fire' });
    const [cx, cz] = this.toWorld(f, 4.4, -1.1);
    this.smoke.push(new THREE.Vector3(cx, y + 5.3, cz));
    const [ax, az] = this.toWorld(f, 6.1, 0.7);
    this.col.addCircle(ax, az, 0.45, { tag: 'anvil', y1: y + 1 });
    const spot = this.toWorld(f, 5.4, 2.0);
    this.spots.smith = { x: spot[0], z: spot[1], rot };
  }

  chapel(x, z, rot) {
    const y0 = this.h(x, z), b = this.cur, r = new RNG(5);
    const W = 7, D = 13, H = 6;
    b.push(M(x, y0, z, 0, rot, 0));
    b.box(T.STONE, W + 0.6, 1.2, D + 0.6, M(0, -0.2, 0));
    b.box(T.STONE, W, H, D, M(0, H / 2 + 0.4, 0), { ao: 0.3 });
    // buttresses
    for (let i = -2; i <= 2; i++) for (const s of [-1, 1]) b.box(T.STONE_MOSS, 0.6, H * 0.75, 0.8, M(s * (W / 2 + 0.3), H * 0.375, i * 2.6, 0, 0, s * -0.06));
    // tall windows
    for (let i = -2; i <= 2; i++) for (const s of [-1, 1]) {
      b.push(M(s * W / 2, 0, i * 2.6 + 1.3, 0, s * PI / 2, 0));
      if (i < 2) this.window(b, 0, 3.4, 0.8, 2.4, r, {});
      b.pop();
    }
    const rise = 5.2;
    b.push(M(0, H + 0.4, 0, 0, PI / 2, 0));
    b.gableRoof(T.ROOF_SLATE, D + 1, W + 1.2, rise, M(0, -0.3, 0), { thick: 0.18 });
    b.pop();
    for (const s of [-1, 1]) { b.push(M(0, H + 0.4, s * D / 2, 0, s > 0 ? 0 : PI, 0)); b.gable(T.STONE, W, rise - 0.3, M(0, 0, 0), { both: false }); b.pop(); }
    // tower at front
    const tz = D / 2 + 1.8;
    b.box(T.STONE, 3.6, 13, 3.6, M(0, 6.3, tz), { ao: 0.25 });
    b.push(M(0, 0, tz + 1.8)); this.door(b, 0, 1.6, 2.8, 0.2); b.pop();
    b.push(M(0, 0, tz + 1.8)); this.window(b, 0, 7.5, 0.6, 1.2, r, {}); b.pop();
    for (const s of [0, PI / 2, PI, -PI / 2]) { b.push(M(0, 0, tz, 0, s, 0)); b.box(T.BLACK, 1.2, 1.8, 0.1, M(0, 11.2, 1.78), { stretch: true }); b.pop(); }
    b.cyl(T.ROOF_SLATE, 0.05, 3.2, 5.5, 4, M(0, 12.8, tz, 0, PI / 4, 0), { angle0: PI / 4 });
    b.cyl(T.GOLD, 0.06, 0.06, 1.2, 4, M(0, 18.2, tz));
    b.box(T.GOLD, 0.6, 0.08, 0.08, M(0, 18.9, tz));
    // bell
    b.lathe(T.GOLD, [[0.05, 0.6], [0.3, 0.5], [0.4, 0.1], [0.5, 0]], 10, M(0, 10.6, tz));
    b.box(T.STONE, 3.8, 0.4, 3.8, M(0, 12.8, tz));
    b.pop();
    this.col.addBox(x, z, W / 2 + 0.7, D / 2 + 0.4, rot, { tag: 'chapel' });
    const [tx, tzz] = this.toWorld({ x, z, rot }, 0, tz);
    this.col.addBox(tx, tzz, 1.85, 1.85, rot, { tag: 'chapel' });
    const sp = this.toWorld({ x, z, rot }, 1.8, tz + 3.0);
    this.spots.priest = { x: sp[0], z: sp[1], rot };
  }

  graveyard(x, z, rot, r) {
    const f = { x, z, rot }, b = this.cur;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
      const [gx, gz] = this.toWorld(f, -5 + i * 3.2 + r.range(-0.3, 0.3), -3 + j * 3 + r.range(-0.3, 0.3));
      const y = this.h(gx, gz);
      const tilt = r.range(-0.15, 0.15);
      if (r.chance(0.7)) b.box({ pz: T.TOMB, nz: T.TOMB, side: T.STONE }, 0.7, 1.0, 0.18, M(gx, y + 0.35, gz, tilt, rot, r.range(-0.1, 0.1)), { stretch: true });
      else { b.box(T.STONE, 0.14, 1.3, 0.14, M(gx, y + 0.55, gz, tilt, rot, 0)); b.box(T.STONE, 0.7, 0.14, 0.14, M(gx, y + 0.9, gz, tilt, rot, 0)); }
      b.box(T.DIRT, 0.8, 0.2, 1.6, M(...[gx, y + 0.02, gz], 0, rot, 0));
    }
    const c = [[-7, -5], [7, -5], [7, 5], [-7, 5], [-7, -5]].map(([lx, lz]) => this.toWorld(f, lx, lz));
    for (let k = 0; k < 4; k++) {
      const [ax, az] = c[k], [bx, bz] = c[k + 1];
      const len = Math.hypot(bx - ax, bz - az), n = Math.round(len / 0.5);
      for (let i = 0; i < n; i++) {
        if (k === 2 && Math.abs(i - n / 2) < 2) continue;
        const px = ax + (bx - ax) * i / n, pz = az + (bz - az) * i / n, y = this.h(px, pz);
        b.box(T.IRON, 0.05, 1.2, 0.05, M(px, y + 0.6, pz));
        b.box(T.IRON, 0.1, 0.1, 0.1, M(px, y + 1.22, pz, PI / 4, 0, PI / 4));
      }
      for (const hy of [0.3, 1.0]) {
        const y = (this.h(ax, az) + this.h(bx, bz)) / 2;
        b.box(T.IRON, 0.04, 0.05, len, M((ax + bx) / 2, y + hy, (az + bz) / 2, 0, Math.atan2(bx - ax, bz - az), 0));
      }
    }
  }

  windmill(x, z) {
    const y0 = this.h(x, z), b = this.cur, r = new RNG(12);
    b.push(M(x, y0, z));
    b.lathe(T.STONE, [[3.2, -1], [3.1, 0], [2.6, 6], [2.2, 10.5]], 16, M(0, 0, 0));
    b.lathe(T.ROOF_BROWN, [[2.6, 10.3], [2.4, 11.6], [1.5, 12.8], [0.4, 13.6], [0.05, 13.8]], 16, M(0, 0, 0));
    b.push(M(0, 0, 3.1)); this.door(b, 0, 1.2, 2.2, 0); b.pop();
    for (const [a, hy] of [[0.4, 4.5], [-0.6, 7.5], [2.6, 5.5]]) { b.push(M(Math.sin(a) * 2.8, 0, Math.cos(a) * 2.8, 0, a, 0)); this.window(b, 0, hy, 0.6, 0.8, r, {}); b.pop(); }
    b.box(T.TIMBER, 0.5, 0.5, 2.2, M(0, 11.3, 2.0));
    b.pop();
    // rotating sails (separate mesh)
    const sb = new Batch(2, 8), sc = new Batch(2, 8);
    sb.cyl(T.TIMBER, 0.35, 0.35, 0.5, 8, M(0, 0, 0, PI / 2, 0, 0), { cap: T.LOG_END });
    for (let k = 0; k < 4; k++) {
      const a = k * PI / 2;
      sb.box(T.TIMBER, 0.22, 8.5, 0.16, M(Math.sin(a) * 4.4, Math.cos(a) * 4.4, 0.2, 0, 0, -a));
      for (let i = 0; i < 7; i++) {
        const d = 1.6 + i * 1.0;
        sb.box(T.TIMBER, 1.9, 0.07, 0.07, M(Math.sin(a) * d + Math.cos(a) * 0.85, Math.cos(a) * d - Math.sin(a) * 0.85, 0.25, 0, 0, -a));
      }
      sc.box(T.CLOTH_CREAM, 1.7, 6.8, 0.03, M(Math.sin(a) * 5.0 + Math.cos(a) * 0.85, Math.cos(a) * 5.0 - Math.sin(a) * 0.85, 0.3, 0, 0, -a), { stretch: true });
    }
    const g = new THREE.Group();
    g.position.set(x, y0 + 11.3, z + 3.2);
    g.userData.batches = [sb, sc];
    this.groups.push(g);
    this.anim.push({ type: 'spin', obj: g, axis: 'z', speed: 0.35 });
    this.col.addCircle(x, z, 3.2, { tag: 'mill' });
    return g;
  }

  bridge(x, z, len, rot) {
    const ex = Math.cos(rot) * len / 2, ez = -Math.sin(rot) * len / 2;
    const top = Math.max(this.h(x + ex, z + ez), this.h(x - ex, z - ez)) + 0.35;
    const b = this.cur, r = new RNG(3);
    b.push(M(x, top, z, 0, rot, 0));
    // deck along local x
    for (let i = 0; i < Math.floor(len / 0.4); i++) b.box(T.PLANKS, 0.38, 0.12, 3.6 + r.range(-0.1, 0.1), M(-len / 2 + 0.2 + i * 0.4, -0.06, 0, 0, r.range(-0.02, 0.02), 0), { off: [r.next(), r.next()] });
    for (const s of [-1, 1]) {
      b.box(T.TIMBER, len, 0.25, 0.25, M(0, -0.25, s * 1.6));
      b.box(T.TIMBER, len, 0.12, 0.12, M(0, 1.0, s * 1.75));
      for (let i = 0; i <= Math.floor(len / 2); i++) {
        const px = -len / 2 + i * 2;
        b.box(T.TIMBER, 0.16, 1.2, 0.16, M(px, 0.45, s * 1.75));
        b.box(T.TIMBER, 0.25, 3.5, 0.25, M(px, -1.8, s * 1.4));
        if (i < Math.floor(len / 2)) b.box(T.TIMBER, 0.08, 0.08, 2.3, M(px + 1, 0.45, s * 1.75, 0.0, PI / 2, 0.45));
      }
    }
    b.pop();
    this.col.addPlatform(x, z, len / 2 + 0.5, 1.75, rot, top, { surface: 'wood' });
    for (const s of [-1, 1]) {
      const ox = Math.sin(rot) * s * 1.85, oz = Math.cos(rot) * s * 1.85;
      this.col.addBox(x + ox, z + oz, len / 2, 0.12, rot, { tag: 'rail', y0: top - 0.5 });
    }
    return top;
  }

  watchtower(x, z) {
    const y = this.h(x, z), b = this.cur, c = this.cut;
    b.push(M(x, y, z));
    for (const [px, pz] of [[-1.6, -1.6], [1.6, -1.6], [1.6, 1.6], [-1.6, 1.6]]) b.cyl(T.BARK, 0.18, 0.22, 9.5, 6, M(px, -0.5, pz));
    for (let lv = 0; lv < 3; lv++) {
      const hy = 1.5 + lv * 2.6;
      for (const [a, ox, oz] of [[0, 0, 1.6], [PI / 2, 1.6, 0], [PI, 0, -1.6], [-PI / 2, -1.6, 0]]) b.box(T.TIMBER, 0.1, 0.12, 4.4, M(ox, hy + 1.2, oz, 0, a + PI / 2, 0.55 * (lv % 2 ? 1 : -1)));
    }
    b.box(T.PLANKS, 4.2, 0.2, 4.2, M(0, 7.2, 0));
    for (const [a, ox, oz] of [[0, 0, 2.05], [PI / 2, 2.05, 0], [PI, 0, -2.05], [-PI / 2, -2.05, 0]]) {
      b.box(T.PLANKS_V, 4.2, 1.0, 0.08, M(ox, 7.8, oz, 0, a, 0));
    }
    for (const [px, pz] of [[-1.9, -1.9], [1.9, -1.9], [1.9, 1.9], [-1.9, 1.9]]) b.box(T.TIMBER, 0.14, 2.4, 0.14, M(px, 8.4, pz));
    b.cyl(T.THATCH, 0.1, 3.6, 2.4, 4, M(0, 9.5, 0, 0, PI / 4, 0), { angle0: PI / 4 });
    // ladder
    for (const s of [-0.3, 0.3]) b.box(T.TIMBER, 0.08, 7.4, 0.08, M(s, 3.6, 2.1, 0.1, 0, 0));
    for (let i = 0; i < 16; i++) b.box(T.TIMBER, 0.6, 0.05, 0.06, M(0, 0.3 + i * 0.45, 2.1 - i * 0.045));
    b.pop();
    c.box(T.BANNER_SUN, 0.9, 1.6, 0.02, M(x + 2.1, y + 10.2, z), { stretch: true });
    b.cyl(T.TIMBER, 0.04, 0.04, 3.2, 4, M(x + 2.1, y + 9.4, z - 0.5));
    for (const [px, pz] of [[-1.6, -1.6], [1.6, -1.6], [1.6, 1.6], [-1.6, 1.6]]) this.col.addCircle(x + px, z + pz, 0.25, { tag: 'post' });
  }

  barn(x, z, rot) {
    const y0 = this.h(x, z), b = this.cur, r = new RNG(66);
    const W = 9, D = 7, H = 3.6;
    b.push(M(x, y0, z, 0, rot, 0));
    b.box(T.STONE, W + 0.3, 1.2, D + 0.3, M(0, -0.2, 0));
    b.tint(0.85, 0.62, 0.5);
    b.box(T.PLANKS_V, W, H, D, M(0, 0.4 + H / 2, 0), { ao: 0.3 });
    b.resetTint();
    for (const u of [-W / 2, W / 2]) for (const s of [-1, 1]) b.box(T.TIMBER, 0.25, H, 0.25, M(u, 0.4 + H / 2, s * D / 2));
    b.box(T.PLANKS_V, 3.0, 3.0, 0.1, M(0, 1.9, D / 2 + 0.05));
    b.box(T.TIMBER, 3.2, 0.15, 0.14, M(0, 1.9, D / 2 + 0.12, 0, 0, 0.75));
    b.box(T.TIMBER, 3.2, 0.15, 0.14, M(0, 1.9, D / 2 + 0.12, 0, 0, -0.75));
    const rise = 3.2;
    b.gableRoof(T.ROOF_BROWN, W + 1, D + 1.2, rise, M(0, 0.4 + H - 0.3, 0), { thick: 0.16 });
    for (const s of [-1, 1]) { b.push(M(s * W / 2, 0.4 + H, 0, 0, s * PI / 2, 0)); b.tint(0.85, 0.62, 0.5); b.gable(T.PLANKS_V, D, rise - 0.5, M(0, 0, 0), { both: false }); b.resetTint(); b.pop(); }
    b.box(T.HAY, 1.2, 0.8, 0.1, M(0, 0.4 + H + 1.0, D / 2 + 0.06), { stretch: true });
    b.pop();
    this.col.addBox(x, z, W / 2 + 0.2, D / 2 + 0.2, rot, { tag: 'barn' });
    const f = { x, z, rot };
    for (let i = 0; i < 3; i++) this.hayBale(...this.toWorld(f, W / 2 + 1.6, -2 + i * 1.6), rot + r.range(-0.2, 0.2));
  }

  scarecrow(x, z, rot) {
    const y = this.h(x, z), b = this.cur;
    b.push(M(x, y, z, 0, rot, 0));
    b.box(T.TIMBER, 0.1, 2.4, 0.1, M(0, 1.2, 0));
    b.box(T.TIMBER, 1.6, 0.08, 0.08, M(0, 1.8, 0));
    b.box(T.CLOTH_RED, 0.6, 0.7, 0.3, M(0, 1.55, 0));
    b.box(T.BURLAP, 0.32, 0.32, 0.32, M(0, 2.15, 0));
    b.cyl(T.HAY, 0.02, 0.45, 0.3, 8, M(0, 2.3, 0));
    b.box(T.HAY, 0.25, 0.3, 0.2, M(-0.75, 1.65, 0)); b.box(T.HAY, 0.25, 0.3, 0.2, M(0.75, 1.65, 0));
    b.pop();
  }

  tent(x, z, rot, big = false) {
    const y = this.h(x, z), b = this.cur;
    const W = big ? 4.4 : 3.0, D = big ? 5 : 3.6, H = big ? 2.9 : 2.1;
    b.push(M(x, y, z, 0, rot, 0));
    b.gableRoof(big ? T.CLOTH_RED : T.TENT, D, W, H, M(0, 0, 0, 0, PI / 2, 0), { thick: 0.04, under: big ? T.CLOTH_RED : T.TENT, edge: T.TENT });
    b.box(T.TIMBER, 0.08, 0.08, D + 0.4, M(0, H + 0.02, 0));
    for (const s of [-1, 1]) b.box(T.TIMBER, 0.08, H, 0.08, M(0, H / 2, s * D / 2));
    b.push(M(0, 0, -D / 2, 0, PI, 0)); b.gable(big ? T.CLOTH_RED : T.TENT, W, H, M(0, 0, 0)); b.pop();
    b.box(T.BURLAP, W * 0.7, 0.15, D * 0.8, M(0, 0.05, 0));
    b.pop();
    this.col.addBox(x, z, W / 2, D / 2, rot, { tag: 'tent' });
  }

  campfire(x, z, big = false) {
    const y = this.h(x, z), b = this.cur;
    const n = 9;
    for (let i = 0; i < n; i++) { const a = i / n * PI * 2; b.box(T.ROCK, 0.35, 0.25, 0.3, M(x + Math.cos(a) * 0.75, y + 0.1, z + Math.sin(a) * 0.75, 0, a, 0)); }
    for (let i = 0; i < 4; i++) { const a = i * PI / 2 + 0.3; b.cyl(T.BARK, 0.08, 0.08, 1.1, 5, M(x, y + 0.15, z, 0, a, 1.2), { cap: T.LOG_END }); }
    b.glow(1, 0.45, 0.12, 3); b.cyl(T.COALS, 0.45, 0.5, 0.12, 8, M(x, y, z)); b.noGlow();
    if (big) {
      for (const a of [0, 2.1, 4.2]) b.box(T.TIMBER, 0.06, 1.9, 0.06, M(x + Math.cos(a) * 0.5, y + 0.9, z + Math.sin(a) * 0.5, Math.sin(a) * 0.25, 0, -Math.cos(a) * 0.25));
      b.lathe(T.IRON, [[0.05, 0.7], [0.3, 0.75], [0.35, 0.95], [0.3, 1.1]], 8, M(x, y, z));
    }
    this.fires.push({ x, y: y + 0.25, z, size: big ? 1 : 0.8, kind: 'camp' });
    this.lights.push({ x, y: y + 1, z, color: 0xff8a3a, kind: 'fire' });
    this.col.addCircle(x, z, 0.9, { tag: 'fire', y1: y + 0.5 });
  }

  brazier(x, z, y = null) {
    const yy = y ?? this.h(x, z), b = this.cur;
    b.cyl(T.IRON, 0.08, 0.12, 1.1, 6, M(x, yy, z));
    b.lathe(T.IRON, [[0.15, 1.05], [0.45, 1.25], [0.5, 1.45]], 8, M(x, yy, z));
    b.glow(1, 0.45, 0.12, 3); b.cyl(T.COALS, 0.42, 0.42, 0.05, 8, M(x, yy + 1.38, z)); b.noGlow();
    this.fires.push({ x, y: yy + 1.5, z, size: 0.6, kind: 'brazier' });
    this.lights.push({ x, y: yy + 2, z, color: 0xff8a3a, kind: 'fire' });
    this.col.addCircle(x, z, 0.4, { tag: 'post' });
  }

  palisade(cx, cz, rad, gapAng, gapW) {
    const b = this.cur;
    const n = Math.floor(rad * PI * 2 / 0.5);
    for (let i = 0; i < n; i++) {
      const a = i / n * PI * 2;
      let da = Math.abs(((a - gapAng + PI * 3) % (PI * 2)) - PI);
      if (da < gapW) continue;
      const x = cx + Math.cos(a) * rad, z = cz + Math.sin(a) * rad, y = this.h(x, z);
      const hh = 3.0 + ((i * 7) % 5) * 0.15;
      b.cyl(T.BARK, 0.24, 0.24, hh, 6, M(x, y - 0.5, z, 0, a, 0));
      b.cyl(T.LOG_END, 0.0, 0.24, 0.6, 6, M(x, y - 0.5 + hh, z, 0, a, 0), { caps: false });
    }
    for (let i = 0; i < 48; i++) {
      const a = i / 48 * PI * 2;
      let da = Math.abs(((a - gapAng + PI * 3) % (PI * 2)) - PI);
      if (da < gapW) continue;
      const x = cx + Math.cos(a) * rad, z = cz + Math.sin(a) * rad;
      this.col.addBox(x, z, 0.3, rad * PI / 48 + 0.1, -a, { tag: 'palisade' });
      b.box(T.TIMBER, 0.1, 0.12, rad * PI * 2 / 48 + 0.1, M(cx + Math.cos(a) * (rad - 0.25), this.h(x, z) + 1.6, cz + Math.sin(a) * (rad - 0.25), 0, -a, 0));
    }
  }

  banner(x, z, y, rot, tile, h = 2.4) {
    const b = this.cur, c = this.cut;
    b.cyl(T.TIMBER, 0.06, 0.07, h + 1.6, 5, M(x, y, z));
    b.box(T.TIMBER, 1.1, 0.07, 0.07, M(x, y + h + 1.3, z, 0, rot, 0));
    c.box(tile, 1.0, h * 0.75, 0.02, M(x, y + h + 1.3 - h * 0.38, z, 0, rot, 0), { stretch: true });
    this.col.addCircle(x, z, 0.12, { tag: 'post' });
  }

  // ------------------------------------------------------------------ castle (The Hollow Keep)
  castle(cx, cz) {
    this.begin('castle');
    const b = this.cur, c = this.cut, r = new RNG(99);
    const S = 22, WH = 9, WT = 2.2;
    const yb = this.h(cx, cz);
    const towerAt = [[-S, -S], [S, -S], [S, S], [-S, S]];
    const wallSeg = (ax, az, bx, bz, skipMid = 0) => {
      const len = Math.hypot(bx - ax, bz - az), ang = Math.atan2(bx - ax, bz - az);
      const n = Math.ceil(len / 4);
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        if (skipMid && Math.abs(t - 0.5) * len < skipMid) continue;
        const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
        const y = Math.min(this.h(cx + x, cz + z), yb + 0.5);
        const broken = r.chance(0.12);
        const hh = broken ? WH * r.range(0.45, 0.7) : WH;
        b.box(i % 3 === 0 ? T.CASTLE_DARK : T.CASTLE, WT, hh + 3, len / n + 0.02, M(cx + x, y + hh / 2 - 1.5, cz + z, 0, ang, 0), { off: [t * 3, 0], ao: 0.3 });
        if (!broken) for (let m = 0; m < 2; m++) b.box(T.CASTLE, WT + 0.2, 1.0, 0.9, M(cx + x + Math.sin(ang) * (m - 0.5) * len / n * 0.5, y + hh + 0.5, cz + z + Math.cos(ang) * (m - 0.5) * len / n * 0.5, 0, ang, 0));
        else for (let k = 0; k < 3; k++) b.box(T.CASTLE_DARK, r.range(0.6, 1.4), r.range(0.4, 0.9), r.range(0.6, 1.4), M(cx + x + r.range(-2, 2), this.h(cx + x, cz + z) + 0.3, cz + z + r.range(-2, 2), r.next(), r.next(), r.next()));
        this.col.addBox(cx + x, cz + z, WT / 2, len / n / 2 + 0.05, ang, { tag: 'castle' });
      }
    };
    for (let k = 0; k < 4; k++) {
      const [ax, az] = towerAt[k], [bx, bz] = towerAt[(k + 1) % 4];
      wallSeg(ax, az, bx, bz, k === 2 ? 3.2 : 0);
    }
    for (let k = 0; k < 4; k++) {
      const [tx, tz] = towerAt[k];
      const y = this.h(cx + tx, cz + tz);
      const th = 15 + r.range(-1, 2);
      b.cyl(T.CASTLE, 3.6, 4.0, th + 2, 14, M(cx + tx, y - 2, cz + tz), { off: [k, 0] });
      for (let m = 0; m < 10; m++) { const a = m / 10 * PI * 2; b.box(T.CASTLE, 1.0, 1.1, 0.8, M(cx + tx + Math.cos(a) * 3.6, y + th + 0.5, cz + tz + Math.sin(a) * 3.6, 0, -a, 0)); }
      b.cyl(T.CASTLE_DARK, 4.0, 4.0, 0.3, 14, M(cx + tx, y + th - 0.2, cz + tz));
      if (k % 2 === 0) b.cyl(T.ROOF_SLATE, 0.05, 4.3, 6, 14, M(cx + tx, y + th, cz + tz));
      for (let w = 0; w < 3; w++) { const a = w * 2.1 + k; b.push(M(cx + tx + Math.cos(a) * 3.7, 0, cz + tz + Math.sin(a) * 3.7, 0, PI / 2 - a, 0)); b.box(T.BLACK, 0.3, 1.2, 0.1, M(0, y + 5 + w * 3, 0.0), { stretch: true }); b.pop(); }
      this.col.addCircle(cx + tx, cz + tz, 4.0, { tag: 'castle' });
      c.box(T.BANNER_HOLLOW, 1.4, 3.4, 0.02, M(cx + tx + (tx > 0 ? -1 : 1) * 0.1, y + th - 3, cz + tz + (tz > 0 ? 4.05 : -4.05)), { stretch: true });
    }
    // gatehouse on +z side
    const gz = S;
    for (const s of [-1, 1]) {
      const y = this.h(cx + s * 4.2, cz + gz);
      b.cyl(T.CASTLE, 2.6, 2.9, 15, 12, M(cx + s * 4.2, y - 2, cz + gz + 0.6));
      for (let m = 0; m < 8; m++) { const a = m / 8 * PI * 2; b.box(T.CASTLE, 0.9, 1.0, 0.7, M(cx + s * 4.2 + Math.cos(a) * 2.6, y + 13.4, cz + gz + 0.6 + Math.sin(a) * 2.6, 0, -a, 0)); }
      this.col.addCircle(cx + s * 4.2, cz + gz + 0.6, 2.9, { tag: 'castle' });
      this.brazier(cx + s * 3.4, cz + gz + 4.4);
    }
    const gy = this.h(cx, cz + gz);
    b.box(T.CASTLE, 6, 4.5, WT + 1, M(cx, gy + 7.5, cz + gz));
    b.box(T.IRON, 3.6, 1.6, 0.25, M(cx, gy + 4.6, cz + gz + 0.2));
    for (let i = 0; i < 7; i++) b.box(T.IRON, 0.1, 1.2, 0.12, M(cx - 1.5 + i * 0.5, gy + 3.6, cz + gz + 0.2));
    // keep
    const kz = -S + 9, ky = this.h(cx, cz + kz);
    b.box(T.CASTLE, 16, 20, 11, M(cx, ky + 8, cz + kz), { ao: 0.3 });
    for (let i = 0; i < 8; i++) for (const s of [-1, 1]) b.box(T.CASTLE, 1.1, 1.2, 0.8, M(cx - 7 + i * 2, ky + 18.6, cz + kz + s * 5.4));
    for (let i = 0; i < 5; i++) for (const s of [-1, 1]) b.box(T.CASTLE, 0.8, 1.2, 1.1, M(cx + s * 7.9, ky + 18.6, cz + kz - 4 + i * 2));
    b.push(M(cx, ky, cz + kz + 5.5)); this.door(b, 0, 2.4, 3.6, 0); b.pop();
    b.box(T.CASTLE_DARK, 6, 0.6, 3, M(cx, ky + 0.0, cz + kz + 7));
    for (let i = 0; i < 4; i++) { b.push(M(cx - 6 + i * 4, ky, cz + kz + 5.51)); b.box(T.BLACK, 0.5, 1.6, 0.05, M(0, 9 + (i % 2) * 3, 0), { stretch: true }); b.pop(); }
    c.box(T.BANNER_HOLLOW, 2.2, 6, 0.02, M(cx - 4.5, ky + 13, cz + kz + 5.56), { stretch: true });
    c.box(T.BANNER_HOLLOW, 2.2, 6, 0.02, M(cx + 4.5, ky + 13, cz + kz + 5.56), { stretch: true });
    this.col.addBox(cx, cz + kz, 8, 5.5, 0, { tag: 'keep' });
    // courtyard dressing
    this.brazier(cx - 7, cz + kz + 9);
    this.brazier(cx + 7, cz + kz + 9);
    this.brazier(cx - 12, cz + 8); this.brazier(cx + 12, cz + 8);
    for (let i = 0; i < 8; i++) b.box(T.CASTLE_DARK, r.range(0.5, 1.2), r.range(0.3, 0.8), r.range(0.5, 1.2), M(cx + r.range(-18, 18), this.h(cx, cz) + 0.2, cz + r.range(-10, 18), r.next(), r.next(), r.next()));
    this.spots.bossArena = { x: cx, z: cz + 2, rot: 0 };
    this.spots.castleGate = { x: cx, z: cz + gz + 6, rot: 0 };
    this.begin('misc2');
  }

  // ------------------------------------------------------------------ ruins
  ruins(cx, cz) {
    this.begin('ruins');
    const b = this.cur, r = new RNG(17);
    const y0 = this.h(cx, cz);
    // central dais
    b.cyl(T.CASTLE, 7.5, 8, 1.0, 20, M(cx, y0 - 0.6, cz));
    b.cyl(T.STONE_MOSS, 5.5, 5.8, 1.3, 20, M(cx, y0 - 0.6, cz));
    this.col.addPlatform(cx, cz, 5.5, 5.5, 0, y0 + 0.7, { surface: 'stone' });
    this.col.addPlatform(cx, cz, 7.6, 7.6, 0, y0 + 0.4, { surface: 'stone' });
    // ring of columns
    const n = 12;
    for (let i = 0; i < n; i++) {
      const a = i / n * PI * 2, x = cx + Math.cos(a) * 12, z = cz + Math.sin(a) * 12, y = this.h(x, z);
      const broken = r.chance(0.45), hh = broken ? r.range(1.5, 4) : 6;
      b.cyl(T.CASTLE, 0.85, 0.85, 0.5, 8, M(x, y - 0.2, z), { cap: T.CASTLE });
      b.cyl(T.STONE_MOSS, 0.55, 0.6, hh, 10, M(x, y + 0.3, z), { off: [i, 0] });
      if (!broken) { b.cyl(T.CASTLE, 0.8, 0.6, 0.5, 8, M(x, y + 6.3, z)); }
      else for (let k = 0; k < 2; k++) b.cyl(T.STONE_MOSS, 0.55, 0.55, r.range(1, 2), 10, M(x + Math.cos(a) * (2 + k * 1.6), y + 0.5, z + Math.sin(a) * (2 + k * 1.6), PI / 2, a + r.range(-0.4, 0.4), 0));
      this.col.addCircle(x, z, 0.7, { tag: 'column' });
      if (!broken && i % 2 === 0) {
        const a2 = (i + 1) / n * PI * 2, x2 = cx + Math.cos(a2) * 12, z2 = cz + Math.sin(a2) * 12;
        const len = Math.hypot(x2 - x, z2 - z);
        b.box(T.CASTLE, 1.2, 0.8, len + 1.2, M((x + x2) / 2, y + 6.9, (z + z2) / 2, 0, Math.atan2(x2 - x, z2 - z), 0));
      }
    }
    // broken walls & arches
    for (let i = 0; i < 6; i++) {
      const a = r.next() * PI * 2, d = r.range(18, 30), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d, y = this.h(x, z);
      const len = r.range(4, 9), hh = r.range(1.5, 4);
      b.box(T.STONE_MOSS, 1.0, hh + 1, len, M(x, y + hh / 2 - 0.5, z, 0, a, r.range(-0.05, 0.05)), { off: [i * 0.3, 0] });
      this.col.addBox(x, z, 0.5, len / 2, a, { tag: 'ruin', y1: y + hh });
    }
    for (let i = 0; i < 2; i++) {
      const a = i * PI + 0.6, x = cx + Math.cos(a) * 22, z = cz + Math.sin(a) * 22, y = this.h(x, z);
      for (const s of [-1, 1]) { b.box(T.CASTLE, 1.0, 5, 1.0, M(x + Math.sin(a) * s * 2, y + 2.3, z - Math.cos(a) * s * 2, 0, a, 0)); this.col.addCircle(x + Math.sin(a) * s * 2, z - Math.cos(a) * s * 2, 0.7, { tag: 'arch' }); }
      for (let k = 0; k < 7; k++) { const t = k / 6 * PI; b.box(T.CASTLE, 0.9, 0.7, 0.9, M(x + Math.sin(a) * -Math.cos(t) * 2, y + 4.8 + Math.sin(t) * 1.6, z - Math.cos(a) * -Math.cos(t) * 2, 0, a, -t + PI / 2)); }
    }
    // three beacon shrines around the dais (gameplay)
    this.beacons = [];
    for (let i = 0; i < 3; i++) {
      const a = i / 3 * PI * 2 + PI / 6, x = cx + Math.cos(a) * 5.6, z = cz + Math.sin(a) * 5.6, y = y0 + 0.7;
      b.box(T.RUNE, 1.0, 2.4, 1.0, M(x, y + 1.2, z, 0, -a, 0), { stretch: true });
      b.glow(0.3, 0.9, 1.0, 1);
      b.box(T.RUNE, 1.02, 2.0, 1.02, M(x, y + 1.2, z, 0, -a, 0), { stretch: true });
      b.noGlow();
      b.lathe(T.IRON, [[0.2, 2.4], [0.6, 2.6], [0.65, 2.85]], 8, M(x, y, z));
      this.col.addCircle(x, z, 0.75, { tag: 'beacon' });
      this.beacons.push({ x, y: y + 2.9, z, lit: false });
      this.interact.push({ x, z, y: y + 1.5, r: 2.4, type: 'beacon', idx: i, label: 'Rekindle the Beacon' });
    }
    this.spots.ruins = { x: cx, z: cz, y: y0 + 0.7 };
    this.begin('misc3');
  }

  // ------------------------------------------------------------------ bandit camp
  camp(cx, cz) {
    this.begin('camp');
    const r = new RNG(23);
    this.palisade(cx, cz, 21, PI * 0.82, 0.22);
    this.campfire(cx, cz, true);
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * PI * 2 + 0.4, d = 11;
      this.tent(cx + Math.cos(a) * d, cz + Math.sin(a) * d, -a + PI / 2, false);
    }
    this.tent(cx - 4, cz - 14, 0.2, true);
    for (let i = 0; i < 6; i++) {
      const a = r.next() * PI * 2, d = r.range(4, 16);
      const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      if (r.chance(0.5)) this.crate(x, z, r.next() * 3); else this.barrel(x, z, r.next() * 3, r);
    }
    for (let i = 0; i < 4; i++) { const a = i * PI / 2 + 0.7; const x = cx + Math.cos(a) * 2.6, z = cz + Math.sin(a) * 2.6, y = this.h(x, z); this.cur.cyl(T.BARK, 0.25, 0.25, 1.8, 6, M(x, y + 0.25, z, 0, -a, PI / 2), { cap: T.LOG_END }); }
    this.banner(cx + Math.cos(PI * 0.82) * 23, cz + Math.sin(PI * 0.82) * 23 + 3, this.h(cx - 19, cz + 12), 0.5, T.BANNER_BANDIT);
    this.banner(cx + Math.cos(PI * 0.82) * 23 + 2, cz + Math.sin(PI * 0.82) * 23 - 3.5, this.h(cx - 19, cz + 12), 0.5, T.BANNER_BANDIT);
    // weapon rack
    const wx = cx + 6, wz = cz - 5, wy = this.h(wx, wz), b = this.cur;
    b.box(T.TIMBER, 2, 0.1, 0.1, M(wx, wy + 1.3, wz)); b.box(T.TIMBER, 0.1, 1.4, 0.1, M(wx - 0.9, wy + 0.7, wz)); b.box(T.TIMBER, 0.1, 1.4, 0.1, M(wx + 0.9, wy + 0.7, wz));
    for (let i = 0; i < 4; i++) b.box(T.RUST, 0.05, 1.3, 0.03, M(wx - 0.6 + i * 0.4, wy + 0.8, wz + 0.08, 0.15, 0, 0));
    this.spots.camp = { x: cx, z: cz };
    this.spots.campChief = { x: cx - 4, z: cz - 9 };
    this.begin('misc4');
  }

  // relic shrine: small stone pillar with glowing orb (collectible)
  shrine(x, z, idx) {
    const y = this.h(x, z), b = this.cur;
    b.cyl(T.STONE_MOSS, 0.7, 0.8, 0.35, 8, M(x, y - 0.1, z));
    b.cyl(T.CASTLE, 0.28, 0.35, 1.3, 8, M(x, y + 0.2, z));
    b.lathe(T.CASTLE, [[0.28, 1.45], [0.5, 1.55], [0.45, 1.7]], 8, M(x, y, z));
    this.col.addCircle(x, z, 0.5, { tag: 'shrine' });
    this.interact.push({ x, z, y: y + 1.9, r: 2.2, type: 'relic', idx, label: 'Claim the Sunstone' });
    return y + 1.95;
  }

  chest(x, z, rot, idx) {
    const y = this.h(x, z);
    this.col.addBox(x, z, 0.5, 0.35, rot, { tag: 'chest', y1: y + 0.7 });
    this.interact.push({ x, z, y: y + 0.6, r: 2.0, type: 'chest', idx, rot, label: 'Open the Chest' });
  }
}
