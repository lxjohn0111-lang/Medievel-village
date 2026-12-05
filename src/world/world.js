// Plans the whole valley (registers flattening pads before the terrain bake)
// and then builds every structure, prop, collectible and spawn point.
import * as THREE from 'three';
import { RNG, distToSegment } from '../core/math.js';
import { PLACES, ROADS, FIELDS, PADS, riverX, riverWidth, inRect } from './layout.js';
import { T } from '../render/textures.js';
import { M } from '../render/batch.js';

const PI = Math.PI;

function pad(x, z, rx, rz, rot, opts = {}) {
  const p = { x, z, rx, rz, rot, height: opts.height ?? null, blend: opts.blend ?? 4, yard: opts.yard ?? 0, yardAmt: opts.yardAmt, clear: opts.clear };
  PADS.push(p);
  return p;
}

function nearRoad(x, z, margin) {
  for (const r of ROADS) for (let k = 0; k < r.pts.length - 1; k++) {
    const { d } = distToSegment(x, z, ...r.pts[k], ...r.pts[k + 1]);
    if (d < r.w / 2 + margin) return true;
  }
  return false;
}

export function planWorld() {
  const r = new RNG(2024);
  const plan = { houses: [], specials: [], fields: FIELDS };
  const P = PLACES.plaza;
  const taken = [];
  const free = (x, z, rad) => taken.every((t) => Math.hypot(t.x - x, t.z - z) > t.r + rad);
  const facing = (x, z, tx, tz) => Math.atan2(tx - x, tz - z);

  // special buildings around the plaza
  const around = (ang, dist, D) => [P.x + Math.cos(ang) * (dist + D / 2), P.z + Math.sin(ang) * (dist + D / 2)];
  const [tx, tz] = around(-PI / 4, P.r + 3, 7);
  plan.specials.push({ type: 'tavern', x: tx, z: tz, rot: facing(tx, tz, P.x, P.z) });
  pad(tx, tz, 6, 4.5, facing(tx, tz, P.x, P.z), { yard: 3 });
  taken.push({ x: tx, z: tz, r: 8 });
  const [rx, rz] = around(-PI * 0.72, P.r + 3, 7);
  plan.houses.push({ x: rx, z: rz, rot: facing(rx, rz, P.x, P.z), w: 8.5, d: 6.5, floors: 2, roof: T.ROOF_SLATE, plaster: T.PLASTER, seed: 501, doorU: 0, id: 'reeve' });
  pad(rx, rz, 5, 4, facing(rx, rz, P.x, P.z), { yard: 2.5 });
  taken.push({ x: rx, z: rz, r: 7 });
  const [mx, mz] = around(PI * 0.3, P.r + 3, 6);
  plan.houses.push({ x: mx, z: mz, rot: facing(mx, mz, P.x, P.z), w: 7, d: 6, floors: 2, roof: T.ROOF_RED, seed: 502, doorU: 0, id: 'merchant' });
  pad(mx, mz, 4.5, 4, facing(mx, mz, P.x, P.z), { yard: 2.5 });
  taken.push({ x: mx, z: mz, r: 6.5 });
  // smithy on the east road near the bridge
  plan.specials.push({ type: 'smithy', x: 22, z: 19, rot: PI });
  pad(19.5, 19, 6.5, 3.8, PI, { yard: 2 });
  taken.push({ x: 19.5, z: 19, r: 8.5 });
  // chapel north, west of the north road
  const chx = -30.5, chz = -42;
  plan.specials.push({ type: 'chapel', x: chx, z: chz, rot: PI / 2 });
  pad(chx + 1.8, chz, 5, 9.2, PI / 2, { yard: 1.5 });
  taken.push({ x: chx, z: chz, r: 12 });
  plan.specials.push({ type: 'graveyard', x: chx + 1, z: chz - 16, rot: PI / 2 });
  pad(chx + 1, chz - 16, 7, 7, PI / 2, { yard: 0, blend: 6 });
  taken.push({ x: chx + 1, z: chz - 16, r: 9 });
  taken.push({ x: P.x, z: P.z, r: P.r + 2 });

  // houses along the village roads
  const villageRoads = [ROADS[0], ROADS[1], ROADS[4], ROADS[5], ROADS[7]];
  for (const road of villageRoads) {
    const pts = road.pts;
    let along = 0;
    for (let k = 0; k < pts.length - 1; k++) {
      const [ax, az] = pts[k], [bx, bz] = pts[k + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const dx = (bx - ax) / len, dz = (bz - az) / len;
      for (let t = 0; t < len; t += 1) {
        const px = ax + dx * t, pz = az + dz * t;
        const dv = Math.hypot(px - PLACES.village.x, pz - PLACES.village.z);
        if (dv > PLACES.village.r + 6 || dv < P.r + 4) continue;
        if ((along + t) % 9 > 1) continue;
        for (const side of [-1, 1]) {
          if (!r.chance(0.82)) continue;
          const W = r.range(5.5, 8), D = r.range(4.6, 6.2);
          const nx = -dz * side, nz = dx * side;
          const off = road.w / 2 + 2.2 + D / 2;
          const x = px + nx * off, z = pz + nz * off;
          const rad = Math.max(W, D) / 2 + 1.6;
          if (!free(x, z, rad)) continue;
          if (Math.abs(x - riverX(z)) < riverWidth(z) / 2 + 8) continue;
          let bad = false;
          const rot = Math.atan2(-nx, -nz);
          for (const [cx, cz] of [[-W / 2, -D / 2], [W / 2, -D / 2], [W / 2, D / 2], [-W / 2, D / 2], [0, 0]]) {
            const c = Math.cos(rot), s = Math.sin(rot);
            if (nearRoad(x + cx * c + cz * s, z - cx * s + cz * c, 0.6)) bad = true;
          }
          if (bad) continue;
          taken.push({ x, z, r: rad });
          plan.houses.push({ x, z, rot, w: W, d: D, floors: r.chance(0.55) ? 2 : 1, seed: r.int(1, 99999) });
          pad(x, z, W / 2 + 0.4, D / 2 + 0.4, rot, { yard: 1.8 });
        }
      }
      along += len;
    }
  }
  // farmsteads
  plan.specials.push({ type: 'barn', x: -84, z: 14, rot: 0.3 });
  pad(-84, 14, 5.5, 4.5, 0.3, { yard: 4 });
  plan.houses.push({ x: -70, z: 8, rot: 0.3 + PI, w: 6.5, d: 5, floors: 1, roof: T.THATCH, seed: 811, id: 'farmW' });
  pad(-70, 8, 3.6, 3, 0.3 + PI, { yard: 2.5 });
  plan.specials.push({ type: 'barn', x: 98, z: -64, rot: -0.2 });
  pad(98, -64, 5.5, 4.5, -0.2, { yard: 4 });
  plan.houses.push({ x: 104, z: -48, rot: -0.2 + PI / 2, w: 6, d: 5, floors: 1, roof: T.THATCH, seed: 812, id: 'farmE' });
  pad(104, -48, 3.4, 3, -0.2 + PI / 2, { yard: 2.5 });
  // hamlet by the lake
  plan.houses.push({ x: 12, z: 168, rot: 1.9, w: 6, d: 5, floors: 1, roof: T.THATCH, seed: 813, id: 'fisher' });
  pad(12, 168, 3.4, 3, 1.9, { yard: 2 });
  // landmarks
  pad(PLACES.windmill.x, PLACES.windmill.z, 4, 4, 0, { yard: 2, blend: 6 });
  pad(PLACES.watchtower.x, PLACES.watchtower.z, 3, 3, 0, { yard: 2 });
  pad(PLACES.castle.x, PLACES.castle.z, 25, 25, 0, { blend: 12, clear: 6 });
  pad(PLACES.ruins.x, PLACES.ruins.z, 9, 9, 0, { blend: 10 });
  pad(PLACES.camp.x, PLACES.camp.z, 20, 20, 0, { blend: 8, clear: 3 });
  const B = PLACES.bridge;
  pad(PLACES.meadow.x, PLACES.meadow.z, 10, 10, 0, { blend: 6, clear: 1 });
  plan.taken = taken;
  return plan;
}

export function buildWorld(plan, A, terrain, colliders) {
  const r = new RNG(77);
  const P = PLACES.plaza;
  A.begin('village');
  for (const s of plan.specials) {
    if (s.type === 'tavern') A.tavern(s.x, s.z, s.rot);
    if (s.type === 'smithy') A.smithy(s.x, s.z, s.rot);
    if (s.type === 'chapel') A.chapel(s.x, s.z, s.rot);
    if (s.type === 'graveyard') A.graveyard(s.x, s.z, s.rot, r);
  }
  for (const h of plan.houses) A.house(h);
  // plaza
  A.well(P.x, P.z);
  A.noticeBoard(P.x + 3.8, P.z + 2.6, -0.6);
  const stallAngles = [0.85, 2.18, 3.05, 3.9];
  stallAngles.forEach((a, i) => {
    const x = P.x + Math.cos(a) * 9, z = P.z + Math.sin(a) * 9;
    A.stall(x, z, Math.atan2(P.x - x, P.z - z), r, i % 2 ? T.AWNING_BLUE : T.AWNING_RED);
  });
  for (const deg of [30, 75, 125, 175, 230, 290, 330]) { const a = deg * PI / 180; A.lamppost(P.x + Math.cos(a) * (P.r + 0.8), P.z + Math.sin(a) * (P.r + 0.8)); }
  // lamps along main roads in the village
  for (const [x, z] of [[8, 11.5], [-20, -18], [-34, 17], [-12, 26], [-36, -9], [-14, 38], [16, 4], [-15, -32]]) A.lamppost(x, z);
  A.signpost(P.x - 2.5, P.z - 3.5, [PI / 2, 0.2, -PI / 2]);
  A.signpost(100.5, 19, [PI * 0.25, -PI * 0.7, -PI / 2]);
  A.signpost(-70, -18.5, [-PI / 2, PI, 0.2]);
  A.signpost(-27, 85, [PI * 0.75, 0.2, PI]);
  // props in the village
  for (let i = 0; i < 18; i++) {
    const a = r.next() * PI * 2, d = r.range(P.r + 2, 36);
    const x = P.x + Math.cos(a) * d, z = P.z + Math.sin(a) * d;
    if (nearRoad(x, z, 0.5) || plan.taken.some((t) => Math.hypot(t.x - x, t.z - z) < t.r)) continue;
    const k = r.next();
    if (k < 0.35) A.barrel(x, z, r.next() * 6, r); else if (k < 0.6) A.crate(x, z, r.next() * 6, r.range(0.6, 0.9)); else if (k < 0.8) A.cart(x, z, r.next() * 6, r); else A.hayBale(x, z, r.next() * 6);
  }
  // bridge
  const bz = 9.3, bx = riverX(bz);
  A.bridge(bx, bz, riverWidth(bz) + 8, 0);
  A.watchtower(PLACES.watchtower.x, PLACES.watchtower.z);

  // farms
  A.begin('farms');
  for (const s of plan.specials) if (s.type === 'barn') A.barn(s.x, s.z, s.rot);
  for (const f of FIELDS) {
    const c = Math.cos(f.rot), s = Math.sin(f.rot);
    const corner = (lx, lz) => [f.x + lx * c + lz * s, f.z - lx * s + lz * c];
    const hw = f.w / 2 + 1, hd = f.d / 2 + 1;
    const pts = [corner(-hw, -hd), corner(hw, -hd), corner(hw, hd), corner(-hw, hd), corner(-hw, -hd)];
    // fence with gaps where roads pass
    for (let k = 0; k < 4; k++) {
      const [ax, az] = pts[k], [bx2, bz2] = pts[k + 1];
      const segs = []; let cur = null;
      const n = Math.ceil(Math.hypot(bx2 - ax, bz2 - az) / 2.2);
      for (let i = 0; i <= n; i++) {
        const x = ax + (bx2 - ax) * i / n, z = az + (bz2 - az) * i / n;
        if (nearRoad(x, z, 1.2) || (k === 0 && Math.abs(i - n / 2) < 1)) { if (cur && cur.length > 1) segs.push(cur); cur = null; continue; }
        if (!cur) cur = [];
        cur.push([x, z]);
      }
      if (cur && cur.length > 1) segs.push(cur);
      for (const sg of segs) A.fence(sg);
    }
    if (r.chance(0.7)) A.scarecrow(...corner(r.range(-f.w / 4, f.w / 4), r.range(-f.d / 4, f.d / 4)), r.next() * 6);
  }
  for (const [x, z] of [[-90, 26], [-78, 2], [90, -74], [108, -58], [-58, 20]]) if (!nearRoad(x, z, 2)) A.haystack(x, z, r);
  A.cart(-78, 20, 1.2, r); A.cart(92, -54, 2.4, r);
  // sheep fold at the southern meadow
  const Me = PLACES.meadow;
  const fold = [];
  for (let i = 0; i <= 20; i++) { const a = i / 20 * PI * 2; if (i > 0 && i < 3) continue; fold.push([Me.x + Math.cos(a) * 11, Me.z + Math.sin(a) * 11]); }
  A.fence(fold.slice(0, -1), { post: 2.4 });
  // windmill
  A.begin('mill');
  A.windmill(PLACES.windmill.x, PLACES.windmill.z);
  // quarry dressing
  const Q = PLACES.quarry;
  const qy = terrain.getHeight(Q.x, Q.z);
  for (let i = 0; i < 10; i++) {
    const x = Q.x + r.range(-14, 14), z = Q.z + r.range(-12, 12);
    const y = terrain.getHeight(x, z), s = r.range(0.6, 1.3);
    A.cur.box(T.CASTLE, 1.4 * s, 0.9 * s, 1.0 * s, M(x, y + 0.45 * s, z, 0, r.next() * 3, 0));
    colliders.addBox(x, z, 0.7 * s, 0.6 * s, 0, { tag: 'block', y1: y + 0.9 * s });
  }
  {
    const x = Q.x + 6, z = Q.z - 8, y = terrain.getHeight(x, z), b = A.cur;
    b.box(T.TIMBER, 0.3, 7, 0.3, M(x, y + 3.5, z));
    b.box(T.TIMBER, 0.25, 0.25, 6, M(x, y + 6.8, z + 2.5, -0.2, 0, 0));
    b.box(T.ROPE, 0.05, 3, 0.05, M(x, y + 5, z + 5.2));
    b.box(T.CASTLE, 1.0, 0.8, 0.8, M(x, y + 3.2, z + 5.2));
    for (let i = 0; i < 3; i++) b.box(T.TIMBER, 0.12, 2.6, 0.12, M(x + Math.cos(i * 2.1) * 1.2, y + 1.0, z + Math.sin(i * 2.1) * 1.2, Math.sin(i * 2.1) * 0.45, 0, -Math.cos(i * 2.1) * 0.45));
    colliders.addCircle(x, z, 0.4, { tag: 'post' });
  }
  A.campfire(Q.x - 10, Q.z + 10);
  A.tent(Q.x - 14, Q.z + 4, 0.6);
  A.begin('lakeside');
  // jetty at the lake hamlet
  {
    const x = 26, z = 190, y = terrain.getHeight(x, z), b = A.cur;
    const top = Math.max(y, 0.9) + 0.5;
    for (let i = 0; i < 12; i++) b.box(T.PLANKS, 1.8, 0.1, 0.42, M(x + i * 0.45 * 0.9, top, z + i * 0.45 * 0.43, 0, 1.12, 0));
    for (let i = 0; i < 4; i++) for (const s of [-0.8, 0.8]) b.box(T.TIMBER, 0.15, 2.5, 0.15, M(x + i * 1.6 * 0.9 + s * 0.4, top - 1.2, z + i * 1.6 * 0.43 - s * 0.8));
    colliders.addPlatform(x + 2.4, z + 1.2, 2.8, 0.9, -0.45, top + 0.05, { surface: 'wood' });
  }
  // castle, ruins, camp
  A.castle(PLACES.castle.x, PLACES.castle.z);
  A.ruins(PLACES.ruins.x, PLACES.ruins.z);
  A.camp(PLACES.camp.x, PLACES.camp.z);

  // relic shrines (collectibles) and chests
  A.begin('shrines');
  const shrineSpots = [[-160, 80], [-205, -18], [210, -40], [120, 160], [-118, -150], [40, -150], [100, 235], [-150, 200], [205, 135], [-50, -250]];
  const relics = [];
  shrineSpots.forEach(([x, z], i) => { const y = A.shrine(x, z, i); relics.push({ x, y, z }); });
  const chestSpots = [[-182, -60], [156, -110], [182, 88], [-40, -205], [-66, 175], [96, 36], [-150, 150], [140, 170], [-120, -90], [60, -120], [-200, 60], [30, 120]];
  const chests = chestSpots.map(([x, z], i) => { const rot = r.next() * 6; A.chest(x, z, rot, i); return { x, z, rot, y: terrain.getHeight(x, z) }; });
  return { relics, chests };
}
