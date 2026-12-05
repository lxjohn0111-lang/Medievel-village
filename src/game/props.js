// Interactive world objects: treasure chests, Sunstone relics, the three ruin
// beacons, the Hollow Keep's warding seal, coin/flask pickups and arrows.
import * as THREE from 'three';
import { Batch, M } from '../render/batch.js';
import { T, C } from '../render/textures.js';
import { CB } from '../entities/models.js';
import { arrowMesh } from './actors.js';

const PI = Math.PI;

function chestBatches() {
  const base = new Batch(2, 8), lid = new Batch(2, 8);
  const W = 1.0, D = 0.66, H = 0.5;
  base.box(T.PLANKS, W, H, D, M(0, H / 2, 0), { uvScale: 0.35 });
  for (const x of [-0.42, 0.42]) base.box(T.IRON, 0.07, H + 0.02, D + 0.03, M(x, H / 2, 0), { uvScale: 0.3 });
  base.box(T.IRON, W + 0.03, 0.06, D + 0.03, M(0, 0.03, 0), { uvScale: 0.3 });
  base.glow(1, 0.75, 0.35, 2); base.box(T.GOLD, 0.12, 0.14, 0.04, M(0, H - 0.08, D / 2 + 0.02), { stretch: true }); base.noGlow();
  // lid built around hinge at back top edge
  lid.box(T.PLANKS, W, 0.12, D, M(0, 0.06, D / 2), { uvScale: 0.35 });
  lid.cyl(T.PLANKS, D / 2, D / 2, W, 10, M(-W / 2, 0.1, D / 2, 0, 0, -PI / 2), { uvScale: 0.35, cap: T.PLANKS });
  for (const x of [-0.42, 0.42]) lid.cyl(T.IRON, D / 2 + 0.02, D / 2 + 0.02, 0.07, 10, M(x - 0.035, 0.1, D / 2, 0, 0, -PI / 2), { uvScale: 0.3, caps: false });
  return { base, lid, D, H };
}

export class Props {
  constructor(game) {
    this.g = game;
    const { scene, arch, terrain, mats, state } = game;
    this.scene = scene;
    // ---- chests
    this.chests = [];
    const cb = chestBatches();
    const baseGeo = cb.base.geometry(), lidGeo = cb.lid.geometry();
    arch.interact.filter((i) => i.type === 'chest').forEach((it) => {
      const g = new THREE.Group();
      const y = terrain.getHeight(it.x, it.z);
      g.position.set(it.x, y, it.z); g.rotation.y = it.rot;
      const base = new THREE.Mesh(baseGeo, mats.atlas); base.castShadow = true; base.receiveShadow = true;
      const hinge = new THREE.Group(); hinge.position.set(0, cb.H, -cb.D / 2);
      const lid = new THREE.Mesh(lidGeo, mats.atlas); lid.castShadow = true; hinge.add(lid);
      g.add(base, hinge); scene.add(g);
      const opened = state.chests.includes(it.idx);
      if (opened) { hinge.rotation.x = -1.9; it.done = true; it.label = null; }
      this.chests.push({ it, g, hinge, open: opened ? 1 : 0, opening: false });
    });
    // ---- sunstones
    this.stones = [];
    const sb = CB();
    sb.glow(1.0, 0.8, 0.35, 1);
    sb.lathe(C.GLOW, [[0, -0.22], [0.13, -0.05], [0.15, 0.02], [0.1, 0.14], [0, 0.26]], 6, M(0, 0, 0), { stretch: true });
    sb.noGlow();
    const stoneGeo = sb.geometry();
    arch.interact.filter((i) => i.type === 'relic').forEach((it) => {
      const m = new THREE.Mesh(stoneGeo, mats.char);
      m.position.set(it.x, it.y + 0.35, it.z);
      scene.add(m);
      const claimed = state.sunstones.includes(it.idx);
      m.visible = !claimed;
      if (claimed) { it.done = true; it.label = null; }
      const light = { x: it.x, y: it.y + 0.6, z: it.z, color: 0xffc860, kind: 'beacon', power: 0.5, lit: !claimed };
      arch.lights.push(light);
      this.stones.push({ it, m, light });
    });
    // ---- beacons at the ruins
    this.beacons = (arch.beacons || []).map((b, i) => {
      const fire = { x: b.x, y: b.y, z: b.z, size: 1.0, kind: 'beacon', lit: !!state.beacons[i] };
      arch.fires.push(fire);
      const light = { x: b.x, y: b.y + 0.8, z: b.z, color: 0xffa040, kind: 'beacon', lit: !!state.beacons[i], power: 1.4 };
      arch.lights.push(light);
      const it = arch.interact.find((x) => x.type === 'beacon' && x.idx === i);
      if (state.beacons[i] && it) { it.done = true; it.label = null; }
      return { fire, light, it };
    });
    // ---- the Hollow Keep's seal
    const gate = arch.spots.castleGate;
    if (gate) {
      const gz = gate.z - 6.0, gy = terrain.getHeight(gate.x, gz);
      const geo = new THREE.PlaneGeometry(6.4, 8.5, 1, 1);
      this.sealMat = new THREE.ShaderMaterial({
        uniforms: { uTime: game.U.uTime, uFade: { value: 1 } },
        vertexShader: 'varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: `uniform float uTime; uniform float uFade; varying vec2 vUv; varying vec3 vW;
          float bayer(vec2 p){ vec2 q = mod(floor(p), 4.0); int i = int(q.x + q.y * 4.0);
            int m[16] = int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5); return (float(m[i]) + 0.5) / 16.0; }
          void main(){
            vec2 p = floor(vW.xy * 8.0 + vec2(vW.z * 8.0, 0.0)) / 8.0;
            float w = sin(p.y * 3.0 - uTime * 2.0 + sin(p.x * 2.0 + uTime) * 1.5) * 0.5 + 0.5;
            float runes = step(0.82, fract(sin(dot(floor(p * 2.0), vec2(12.9898, 78.233))) * 43758.5453)) * step(0.5, fract(uTime * 0.5 + p.y * 0.1));
            float edge = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x) * smoothstep(1.0, 0.85, vUv.y);
            float a = (0.25 + 0.45 * w + runes * 0.5) * edge * uFade;
            if (a < bayer(gl_FragCoord.xy)) discard;
            gl_FragColor = vec4(mix(vec3(0.2, 0.55, 1.0), vec3(0.8, 0.95, 1.0), w + runes) * 1.6, 1.0);
          }`,
        side: THREE.DoubleSide,
      });
      this.seal = new THREE.Mesh(geo, this.sealMat);
      this.seal.position.set(gate.x, gy + 4.2, gz);
      scene.add(this.seal);
      this.sealCollider = game.colliders.addBox(gate.x, gz, 3.4, 0.5, 0, { tag: 'seal' });
      arch.interact.push({ x: gate.x, z: gz + 1.5, y: gy + 1.6, r: 3.2, type: 'seal', label: 'Touch the Warding Seal' });
      if (state.sunfire) this.breakSeal(true);
    }
    // ---- pickups & arrows
    const coinB = CB(); coinB.glow(1, 0.8, 0.3, 1); coinB.cyl(C.GOLD, 0.07, 0.07, 0.02, 8, M(0, 0, 0, PI / 2, 0, 0), { cap: C.GOLD });
    this.coinGeo = coinB.geometry();
    const flB = CB(); flB.glow(1, 0.2, 0.25, 1); flB.lathe(C.CLOTH_RED, [[0, 0], [0.09, 0.01], [0.1, 0.08], [0.04, 0.17], [0.03, 0.24]], 8, M(0, 0, 0)); flB.noGlow(); flB.cyl(C.WOOD, 0.03, 0.03, 0.05, 6, M(0, 0.23, 0));
    this.flaskGeo = flB.geometry();
    this.pickups = [];
    this.arrows = [];
  }

  breakSeal(instant = false) {
    if (!this.seal || this.sealBroken) return;
    this.sealBroken = true;
    this.g.colliders.remove(this.sealCollider);
    const it = this.g.arch.interact.find((i) => i.type === 'seal'); if (it) { it.done = true; it.label = null; }
    if (instant) { this.seal.visible = false; return; }
    this.sealFade = 1;
    this.g.fx.magic(this.seal.position.x, this.seal.position.y, this.seal.position.z, [0.5, 0.9, 1.5], 120);
  }

  openChest(idx) {
    const c = this.chests.find((c) => c.it.idx === idx);
    if (!c || c.opening || c.it.done) return null;
    c.opening = true; c.it.done = true; c.it.label = null;
    return c;
  }

  dropCoins(x, y, z, amount) {
    const n = Math.min(10, Math.max(1, Math.round(amount / 4)));
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(this.coinGeo, this.g.mats.char);
      m.position.set(x, y + 0.8, z);
      this.scene.add(m);
      const a = Math.random() * PI * 2, s = 1 + Math.random() * 2.2;
      this.pickups.push({ m, kind: 'gold', value: Math.round(amount / n) + (i === 0 ? amount % n : 0), vel: new THREE.Vector3(Math.cos(a) * s, 3.5 + Math.random() * 2, Math.sin(a) * s), t: 0, grounded: false });
    }
  }
  dropFlask(x, y, z) {
    const m = new THREE.Mesh(this.flaskGeo, this.g.mats.char);
    m.position.set(x, y + 0.8, z); this.scene.add(m);
    this.pickups.push({ m, kind: 'flask', value: 1, vel: new THREE.Vector3((Math.random() - 0.5) * 2, 4, (Math.random() - 0.5) * 2), t: 0 });
  }

  shootArrow(from, target, dmg) {
    const m = arrowMesh(this.g.mats);
    const start = new THREE.Vector3(from.pos.x + Math.sin(from.yaw) * 0.5, from.pos.y + 1.5, from.pos.z + Math.cos(from.yaw) * 0.5);
    const P = this.g.player;
    const aim = new THREE.Vector3(target.x, target.y + 1.25, target.z);
    const dist = start.distanceTo(aim);
    const speed = 34, t = dist / speed;
    aim.addScaledVector(P.vel, t * 0.6);
    aim.x += (Math.random() - 0.5) * 0.6; aim.z += (Math.random() - 0.5) * 0.6;
    const vel = aim.sub(start).divideScalar(t);
    vel.y += 0.5 * 9.8 * t;
    m.position.copy(start);
    this.scene.add(m);
    this.arrows.push({ m, vel, t: 0, dmg, from, stuck: false });
  }

  update(dt) {
    const g = this.g, P = g.player;
    // chests open animation
    for (const c of this.chests) if (c.opening && c.open < 1) { c.open = Math.min(1, c.open + dt * 2.2); c.hinge.rotation.x = -1.9 * (1 - Math.pow(1 - c.open, 3)); }
    // sunstones bob
    for (const s of this.stones) if (s.m.visible) { s.m.rotation.y += dt * 1.2; s.m.position.y = s.it.y + 0.35 + Math.sin(g.time * 2 + s.it.idx) * 0.08; }
    // seal
    if (this.seal) {
      if (this.sealFade !== undefined) { this.sealFade -= dt * 0.5; this.sealMat.uniforms.uFade.value = Math.max(0, this.sealFade); if (this.sealFade <= 0) this.seal.visible = false; }
    }
    // pickups
    this.pickups = this.pickups.filter((p) => {
      p.t += dt;
      const dx = P.pos.x - p.m.position.x, dy = P.pos.y + 1.0 - p.m.position.y, dz = P.pos.z - p.m.position.z, d = Math.hypot(dx, dy, dz);
      if (p.t > 0.6 && d < 5 && !P.dead) {
        const s = 14 / Math.max(d, 0.5);
        p.vel.set(dx / d * Math.min(18, s + p.t * 6), dy / d * Math.min(18, s + p.t * 6), dz / d * Math.min(18, s + p.t * 6));
        if (d < 0.6) { g.collect(p); this.scene.remove(p.m); return false; }
      } else {
        p.vel.y -= 14 * dt;
        const gy = g.groundAt(p.m.position.x, p.m.position.z, p.m.position.y) + 0.1;
        if (p.m.position.y < gy && p.vel.y < 0) { p.m.position.y = gy; p.vel.y *= -0.35; p.vel.x *= 0.6; p.vel.z *= 0.6; }
      }
      p.m.position.addScaledVector(p.vel, dt);
      p.m.rotation.y += dt * 5;
      if (p.t > 40) { this.scene.remove(p.m); return false; }
      return true;
    });
    // arrows
    this.arrows = this.arrows.filter((a) => {
      a.t += dt;
      if (a.stuck) { if (a.t > 6) { this.scene.remove(a.m); return false; } return true; }
      a.vel.y -= 9.8 * dt;
      const prev = a.m.position.clone();
      a.m.position.addScaledVector(a.vel, dt);
      a.m.lookAt(a.m.position.clone().add(a.vel));
      // hit the knight?
      const c = new THREE.Vector3(P.pos.x, P.pos.y + 1.1, P.pos.z);
      const seg = a.m.position.clone().sub(prev), l = seg.length();
      const tt = Math.max(0, Math.min(1, c.clone().sub(prev).dot(seg) / (l * l || 1)));
      const closest = prev.clone().addScaledVector(seg, tt);
      if (closest.distanceTo(c) < 0.55 && !P.dead) {
        const r = P.takeHit(a.dmg, a.from.pos, 'arrow', null);
        if (r === 'hit') { g.audio.play('arrowHit'); g.fx.blood(c.x, c.y, c.z, 5); }
        else if (r === 'blocked' || r === 'parried') { g.audio.play('block'); }
        this.scene.remove(a.m); return false;
      }
      const gy = g.terrain.getHeight(a.m.position.x, a.m.position.z);
      if (a.m.position.y < gy || g.colliders.blocked(prev.x, prev.z, a.m.position.x, a.m.position.z, a.m.position.y)) { a.stuck = true; a.t = 0; g.audio.play('arrowHit', 0.5, a.m.position); return true; }
      if (a.t > 4) { this.scene.remove(a.m); return false; }
      return true;
    });
  }
}
