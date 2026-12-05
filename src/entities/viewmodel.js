// First-person viewmodel: plate gauntlets, the knight's sword and shield,
// a healing flask, keyframed swings and a pixel smear trail.
import * as THREE from 'three';
import { Batch, M } from '../render/batch.js';
import { C } from '../render/textures.js';
import { swordBatch, shieldBatch, ARMORS, SHIELDS, prismPoly, kiteShape, heaterShape } from './models.js';
import { clamp, lerp } from '../core/math.js';

const PI = Math.PI;
const VB = () => new Batch(0.2, 8);
const mesh = (b, mat) => { const m = new THREE.Mesh(b.geometry(), mat); m.frustumCulled = false; return m; };

// keyframe track: [[t, [x,y,z], [rx,ry,rz]], ...]
class Track {
  constructor(frames) {
    this.f = frames.map(([t, p, r]) => ({ t, p: new THREE.Vector3(...p), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0], r[1], r[2], 'YXZ')) }));
  }
  sample(t, outP, outQ) {
    const f = this.f;
    let i = 0; while (i < f.length - 2 && f[i + 1].t <= t) i++;
    const a = f[i], b = f[i + 1];
    const k = clamp((t - a.t) / (b.t - a.t), 0, 1);
    const e = k * k * (3 - 2 * k);
    outP.lerpVectors(a.p, b.p, e);
    outQ.slerpQuaternions(a.q, b.q, e);
  }
}

const R_IDLE = [[0.27, -0.27, -0.58], [-1.05, 0.05, -0.16]];
const L_IDLE = [[-0.5, -0.47, -0.62], [0.1, 1.0, 0.12]];
const L_BLOCK = [[-0.14, -0.26, -0.58], [0.08, 0.2, 0.02]];

const TRACKS = {
  // right-to-left slash
  a1: new Track([[0, ...R_IDLE], [0.32, [0.42, -0.08, -0.52], [-0.25, -0.45, -1.15]], [0.48, [0.1, -0.24, -0.62], [-0.9, 0.3, 0.6]], [0.62, [-0.34, -0.32, -0.55], [-0.4, 0.7, 1.7]], [1, ...R_IDLE]]),
  // left-to-right rising backhand
  a2: new Track([[0, ...R_IDLE], [0.3, [-0.22, -0.08, -0.48], [-0.3, 0.6, 1.35]], [0.47, [0.12, -0.25, -0.65], [-1.0, -0.2, -0.2]], [0.62, [0.48, -0.38, -0.56], [-0.5, -0.6, -1.8]], [1, ...R_IDLE]]),
  // overhead chop
  a3: new Track([[0, ...R_IDLE], [0.36, [0.2, 0.1, -0.52], [0.75, 0.1, 0.15]], [0.5, [0.08, -0.12, -0.7], [-1.2, 0.05, 0.08]], [0.64, [0.06, -0.38, -0.62], [-1.72, 0.0, 0.08]], [1, ...R_IDLE]]),
  // heavy: charged overhead cleave
  heavy: new Track([[0, [0.22, 0.12, -0.5], [0.95, 0.15, 0.3]], [0.18, [0.1, -0.05, -0.75], [-1.0, 0.05, 0.1]], [0.32, [0.04, -0.4, -0.64], [-1.78, 0.0, 0.08]], [0.55, [0.06, -0.38, -0.62], [-1.72, 0.0, 0.08]], [1, ...R_IDLE]]),
  charge: new Track([[0, ...R_IDLE], [1, [0.22, 0.12, -0.5], [0.95, 0.15, 0.3]]]),
  bash: new Track([[0, ...L_BLOCK], [0.35, [-0.06, -0.18, -0.78], [0.0, 0.0, 0.0]], [1, ...L_BLOCK]]),
  parry: new Track([[0, ...L_BLOCK], [0.3, [-0.02, -0.12, -0.58], [0.15, -0.3, -0.25]], [1, ...L_BLOCK]]),
};

export class Viewmodel {
  constructor(scene, mats) {
    this.scene = scene; this.mats = mats;
    this.root = new THREE.Group();
    scene.add(this.root);
    this.fill = new THREE.DirectionalLight(0xffe8d0, 0.8);
    this.fill.position.set(0.4, 0.6, 1);
    scene.add(this.fill);
    this.right = new THREE.Group(); this.left = new THREE.Group();
    this.root.add(this.right, this.left);
    this.swordHolder = new THREE.Group(); this.right.add(this.swordHolder);
    this.shieldHolder = new THREE.Group(); this.shieldHolder.scale.setScalar(0.82); this.left.add(this.shieldHolder);
    this.flask = this._flask(); this.flask.visible = false; this.left.add(this.flask);
    this.armorTier = -1; this.swordTier = -1; this.shieldTier = -1;
    this.t = 0; this.bobPhase = 0;
    this.rp = new THREE.Vector3(...R_IDLE[0]); this.rq = new THREE.Quaternion().setFromEuler(new THREE.Euler(...R_IDLE[1], 'YXZ'));
    this.lp = new THREE.Vector3(...L_IDLE[0]); this.lq = new THREE.Quaternion().setFromEuler(new THREE.Euler(...L_IDLE[1], 'YXZ'));
    this.sway = new THREE.Vector2(); this.swayV = new THREE.Vector2();
    this.landDip = 0;
    this.equipT = 1;
    this._trail();
    this.tmpP = new THREE.Vector3(); this.tmpQ = new THREE.Quaternion();
    this.shR = new THREE.Vector3(0.34, -0.62, 0.15); this.shL = new THREE.Vector3(-0.36, -0.62, 0.15);
  }

  setGear(swordTier, shieldTier, armorTier, sunfire = false) {
    if (armorTier !== this.armorTier) {
      this.armorTier = armorTier;
      if (this.rArm) { this.right.remove(this.rArm); this.left.remove(this.lArm); this.root.remove(this.rFore, this.lFore); }
      this.rArm = mesh(this._fist(armorTier, false), this.mats.vmShiny);
      this.lArm = mesh(this._fist(armorTier, true), this.mats.vmShiny);
      this.rFore = mesh(this._forearm(armorTier), this.mats.vmShiny);
      this.lFore = mesh(this._forearm(armorTier), this.mats.vmShiny);
      this.right.add(this.rArm); this.left.add(this.lArm); this.root.add(this.rFore, this.lFore);
    }
    if (swordTier !== this.swordTier || sunfire !== this.sunfire) {
      this.swordTier = swordTier; this.sunfire = sunfire;
      this.swordHolder.clear();
      const sb = swordBatch(swordTier);
      const sm = mesh(sb, this.mats.vmShiny);
      this.swordHolder.add(sm);
      this.bladeLen = [0.78, 0.88, 0.98, 1.04, 1.08][swordTier] + 0.12;
      if (sunfire) {
        const g = VB(); g.glow(1.0, 0.6, 0.2, 1);
        for (let i = 0; i < 6; i++) g.box(C.GLOW, 0.012, 0.03, 0.012, M((i % 2 ? 1 : -1) * 0.03, 0.25 + i * 0.13, 0));
        this.swordHolder.add(mesh(g, this.mats.vm));
      }
      this.equipT = 0;
    }
    if (shieldTier !== this.shieldTier) {
      this.shieldTier = shieldTier;
      this.shieldHolder.clear();
      const sm = mesh(this._shield(shieldTier), this.mats.vmShiny);
      this.shieldHolder.add(sm);
      this.equipT = Math.min(this.equipT, 0.3);
    }
  }

  // Gauntleted fist around a grip running along +y (sword grip / shield handle).
  _fist(tier, left) {
    const A = ARMORS[tier] ?? ARMORS[0];
    const b = VB();
    const hand = A.hand, plate = tier >= 2;
    if (left) b.push(M(0, 0, 0, 0, 0, PI / 2));
    b.box(hand, 0.075, 0.1, 0.09, M(0.012, 0, 0.01));
    for (let i = 0; i < 4; i++) b.box(plate ? C.PLATE : C.LEATHER_DARK, 0.08, 0.022, 0.03, M(0.008, 0.038 - i * 0.025, -0.036));
    b.box(hand, 0.032, 0.05, 0.036, M(-0.032, 0.04, -0.012, 0, 0, 0.5));
    b.box(plate ? C.PLATE : hand, 0.026, 0.108, 0.08, M(0.052, 0.0, 0.012));
    if (plate) for (let i = 0; i < 3; i++) b.box(C.GOLD_TRIM, 0.028, 0.006, 0.082, M(0.053, -0.03 + i * 0.03, 0.012));
    if (left) b.pop();
    return b;
  }

  // Forearm along +y from the wrist (y=0) toward the elbow; oriented every frame toward the shoulder.
  _forearm(tier) {
    const A = ARMORS[tier] ?? ARMORS[0];
    const b = VB();
    const plate = tier >= 2;
    b.lathe(plate ? C.PLATE : A.hand, [[0.042, 0], [0.056, 0.03], [0.058, 0.08], [0.05, 0.095]], 10, M(0, 0, 0));
    if (tier === 0) {
      b.cyl(C.LINEN, 0.05, 0.044, 0.55, 9, M(0, 0.08, 0), { caps: false });
      for (let i = 0; i < 3; i++) b.cyl(C.LEATHER_DARK, 0.049, 0.049, 0.018, 9, M(0, 0.16 + i * 0.1, 0), { caps: false });
    } else {
      b.cyl(C.MAIL, 0.05, 0.045, 0.58, 9, M(0, 0.08, 0), { caps: false });
      b.lathe(plate ? C.PLATE : C.LEATHER, [[0.048, 0.1], [0.054, 0.12], [0.06, 0.32], [0.052, 0.36]], 9, M(0, 0, 0));
      for (const y of [0.16, 0.28]) b.cyl(plate ? C.GOLD_TRIM : C.LEATHER_DARK, 0.061, 0.061, 0.012, 9, M(0, y, 0), { caps: false });
      if (tier === 3) b.box(C.TABARD_SUN, 0.04, 0.16, 0.016, M(0.0, 0.46, 0.055), { stretch: true });
    }
    return b;
  }

  _shield(tier) {
    const s = SHIELDS[tier] ?? SHIELDS[0];
    const b = VB();
    b.push(M(-0.1, 0.03, -0.1, 0, PI, 0));
    if (s.kind === 'round') {
      b.cyl(C.SHIELD_WOOD, 0.33, 0.33, 0.035, 16, M(0, 0, 0, PI / 2, 0, 0), { cap: C.SHIELD_WOOD, uvScale: 1.6 });
      b.cyl(s.rim, 0.345, 0.345, 0.05, 16, M(0, 0, -0.008, PI / 2, 0, 0), { caps: false });
      b.lathe(C.PLATE, [[0.09, 0.035], [0.085, 0.06], [0.05, 0.085], [0.0, 0.095]], 10, M(0, 0, 0, PI / 2, 0, 0));
      for (let i = 0; i < 10; i++) { const a = i / 10 * PI * 2; b.box(C.GOLD, 0.02, 0.02, 0.06, M(Math.cos(a) * 0.29, Math.sin(a) * 0.29, 0.02)); }
      // planks visible on the back
      for (let i = -2; i <= 2; i++) b.box(C.WOOD, 0.012, 0.6 - Math.abs(i) * 0.1, 0.01, M(i * 0.12, 0, -0.002));
    } else {
      const shape = s.kind === 'kite' ? kiteShape(0.56, 0.9) : heaterShape(0.6, 0.72);
      prismPoly(b, s.face, s.rim, shape, 0.04, M(0, 0, 0), C.SHIELD_WOOD);
      for (let i = 0; i < shape.length; i++) {
        const a = shape[i], c = shape[(i + 1) % shape.length];
        const l = Math.hypot(c[0] - a[0], c[1] - a[1]);
        b.box(s.rim, l + 0.012, 0.022, 0.06, M((a[0] + c[0]) / 2 * 1.02, (a[1] + c[1]) / 2 * 1.02, 0, 0, 0, Math.atan2(c[1] - a[1], c[0] - a[0])));
      }
      if (tier === 3) { b.glow(1, 0.8, 0.3, 1); b.box(C.GOLD, 0.07, 0.07, 0.03, M(0, 0.1, 0.03, 0, 0, PI / 4)); b.noGlow(); }
    }
    b.box(C.LEATHER, 0.3, 0.05, 0.03, M(-0.02, 0.0, -0.04));
    b.pop();
    return b;
  }

  _flask() {
    const g = new THREE.Group();
    const b = VB();
    // red draught seen through the glass, with a glassy neck, wax and cork
    b.glow(0.9, 0.12, 0.15, 1);
    b.lathe(C.CLOTH_RED, [[0.0, 0], [0.05, 0.004], [0.064, 0.04], [0.06, 0.085], [0.026, 0.12]], 10, M(0, 0, 0));
    b.noGlow();
    b.lathe(C.BLADE, [[0.026, 0.118], [0.019, 0.13], [0.018, 0.165], [0.023, 0.17]], 8, M(0, 0, 0));
    b.cyl(C.WOOD, 0.019, 0.016, 0.035, 6, M(0, 0.185, 0));
    b.cyl(C.CLOTH_RED, 0.024, 0.024, 0.012, 8, M(0, 0.168, 0), { caps: false });
    b.cyl(C.LEATHER_DARK, 0.066, 0.066, 0.016, 10, M(0, 0.05, 0), { caps: false });
    b.box(C.LINEN, 0.05, 0.035, 0.006, M(0, 0.07, 0.064));
    g.add(mesh(b, this.mats.vmShiny));
    g.position.set(0.04, 0.02, -0.02);
    g.scale.setScalar(0.85);
    return g;
  }

  _trail() {
    this.trailN = 9;
    this.trailPts = [];
    const g = new THREE.BufferGeometry();
    this.trailPos = new Float32Array(this.trailN * 2 * 3);
    this.trailA = new Float32Array(this.trailN * 2);
    g.setAttribute('position', new THREE.BufferAttribute(this.trailPos, 3));
    g.setAttribute('aA', new THREE.BufferAttribute(this.trailA, 1));
    const idx = [];
    for (let i = 0; i < this.trailN - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setIndex(idx);
    this.trailMat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(1, 0.95, 0.8) }, uI: { value: 0 } },
      vertexShader: 'attribute float aA; varying float vA; void main(){ vA = aA; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform vec3 uColor; uniform float uI; varying float vA;
        void main(){ float a = vA * uI; if (a < 0.42) discard; gl_FragColor = vec4(uColor * (0.25 + a * 0.75), 1.0); }`,
      side: THREE.DoubleSide, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending,
    });
    this.trail = new THREE.Mesh(g, this.trailMat);
    this.trail.frustumCulled = false;
    this.scene.add(this.trail);
  }

  _updateTrail(active, sunfire) {
    const base = new THREE.Vector3(0, (this.bladeLen || 1) * 0.45, 0), tip = new THREE.Vector3(0, (this.bladeLen || 1) * 1.02, 0);
    this.swordHolder.updateWorldMatrix(true, false);
    base.applyMatrix4(this.swordHolder.matrixWorld); tip.applyMatrix4(this.swordHolder.matrixWorld);
    this.trailPts.unshift([base, tip]);
    if (this.trailPts.length > this.trailN) this.trailPts.pop();
    const n = this.trailPts.length;
    for (let i = 0; i < this.trailN; i++) {
      const p = this.trailPts[Math.min(i, n - 1)];
      this.trailPos.set([p[0].x, p[0].y, p[0].z], i * 6);
      this.trailPos.set([p[1].x, p[1].y, p[1].z], i * 6 + 3);
      const a = 1 - i / (this.trailN - 1);
      this.trailA[i * 2] = a * 0.55; this.trailA[i * 2 + 1] = a;
    }
    this.trail.geometry.attributes.position.needsUpdate = true;
    this.trail.geometry.attributes.aA.needsUpdate = true;
    const target = active ? 1 : 0;
    this.trailMat.uniforms.uI.value += (target - this.trailMat.uniforms.uI.value) * (active ? 0.6 : 0.25);
    this.trailMat.uniforms.uColor.value.set(sunfire ? 0xffb050 : 0xfff2d8);
  }

  // s: { speed, sprint, grounded, block, action, at, charge, lookDX, lookDY, hurt }
  update(dt, s) {
    this.t += dt;
    const P = this.tmpP, Q = this.tmpQ;
    // ---- right hand
    let rp = new THREE.Vector3(...R_IDLE[0]), rq = new THREE.Quaternion().setFromEuler(new THREE.Euler(...R_IDLE[1], 'YXZ'));
    let lp = new THREE.Vector3(...L_IDLE[0]), lq = new THREE.Quaternion().setFromEuler(new THREE.Euler(...L_IDLE[1], 'YXZ'));
    let snapR = false, snapL = false, swinging = false;
    const a = s.action, t = s.at || 0;
    if (s.sprint && !a) {
      rp.set(0.3, -0.38, -0.42); rq.setFromEuler(new THREE.Euler(-1.1, 0.3, 0.5, 'YXZ'));
      lp.set(-0.4, -0.48, -0.45);
    }
    if (a === 'a1' || a === 'a2' || a === 'a3' || a === 'heavy') {
      TRACKS[a].sample(t, rp, rq); snapR = true; swinging = t > 0.28 && t < 0.68;
      if (a === 'heavy') swinging = t < 0.4;
      lp.set(-0.42, -0.42, -0.42); lq.setFromEuler(new THREE.Euler(0.1, 0.9, 0.1, 'YXZ'));
    } else if (a === 'charge') {
      TRACKS.charge.sample(clamp(s.charge || 0, 0, 1), rp, rq); snapR = true;
      const tr = clamp(s.charge || 0, 0, 1) * 0.004;
      rp.x += (Math.random() - 0.5) * tr; rp.y += (Math.random() - 0.5) * tr;
    } else if (a === 'bash' || a === 'parry') {
      TRACKS[a].sample(t, lp, lq); snapL = true;
      rp.set(0.36, -0.36, -0.42); rq.setFromEuler(new THREE.Euler(-0.8, 0.2, 0.2, 'YXZ'));
    } else if (a === 'drink') {
      // shield lowers out of view, flask rises to the lips
      const down = new THREE.Vector3(-0.3, -0.95, -0.45);
      const lips = new THREE.Vector3(-0.05, -0.15, -0.34);
      if (t < 0.22) lp.lerp(down, t / 0.22);
      else if (t < 0.42) lp.copy(down).lerp(lips, (t - 0.22) / 0.2);
      else if (t < 0.78) lp.copy(lips);
      else if (t < 0.9) lp.copy(lips).lerp(down, (t - 0.78) / 0.12);
      else lp.copy(down).lerp(new THREE.Vector3(...L_IDLE[0]), (t - 0.9) / 0.1);
      const drinking = t > 0.22 && t < 0.9;
      this.flask.visible = drinking; this.shieldHolder.visible = !drinking;
      if (drinking) { const tilt = t > 0.42 && t < 0.78 ? 1.45 : 0.5; lq.setFromEuler(new THREE.Euler(tilt, 0.2, 0.0, 'YXZ')); }
      snapL = true;
    } else if (s.block) {
      lp.set(...L_BLOCK[0]); lq.setFromEuler(new THREE.Euler(...L_BLOCK[1], 'YXZ'));
      rp.set(0.34, -0.36, -0.44); rq.setFromEuler(new THREE.Euler(-0.9, 0.2, 0.3, 'YXZ'));
    }
    if (a !== 'drink') { this.flask.visible = false; this.shieldHolder.visible = true; }
    // equip raise
    if (this.equipT < 1) { this.equipT = Math.min(1, this.equipT + dt * 2.2); const k = 1 - this.equipT; rp.y -= k * k * 0.7; rq.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(k * 0.8, 0, 0))); }
    // ---- procedural bob / sway / breathing
    const sp = s.grounded ? clamp(s.speed / 6, 0, 1.5) : 0;
    this.bobPhase += dt * (4 + s.speed * 1.35);
    const bx = Math.sin(this.bobPhase) * 0.012 * sp, by = -Math.abs(Math.cos(this.bobPhase)) * 0.016 * sp;
    const br = Math.sin(this.t * 1.6) * 0.004;
    // inertial sway from mouse look
    this.swayV.x += (-(s.lookDX || 0) * 0.0009 - this.sway.x) * 0.0 + (-(s.lookDX || 0) * 0.00025);
    this.swayV.y += ((s.lookDY || 0) * 0.00025);
    this.swayV.multiplyScalar(Math.exp(-dt * 9));
    this.sway.add(this.swayV);
    this.sway.multiplyScalar(Math.exp(-dt * 7));
    this.sway.clampScalar(-0.06, 0.06);
    this.landDip *= Math.exp(-dt * 7);
    const off = new THREE.Vector3(bx + this.sway.x, by + br - this.landDip + this.sway.y, 0);
    if (s.hurt > 0) { off.x += (Math.random() - 0.5) * 0.02 * s.hurt; off.y -= 0.03 * s.hurt; }
    // ---- blend
    const kr = snapR ? 1 - Math.exp(-dt * 40) : 1 - Math.exp(-dt * 11);
    const kl = snapL ? 1 - Math.exp(-dt * 40) : 1 - Math.exp(-dt * (s.block ? 18 : 10));
    this.rp.lerp(rp, kr); this.rq.slerp(rq, kr);
    this.lp.lerp(lp, kl); this.lq.slerp(lq, kl);
    this.right.position.copy(this.rp).add(off); this.right.quaternion.copy(this.rq);
    this.left.position.copy(this.lp).add(off); this.left.quaternion.copy(this.lq);
    this._aimFore(this.rFore, this.right, 0.016, -0.03, 0.05, this.shR);
    this._aimFore(this.lFore, this.left, -0.05, 0.0, 0.02, this.shL);
    this._updateTrail(swinging, this.sunfire);
  }

  _aimFore(fore, hand, ox, oy, oz, shoulder) {
    if (!fore) return;
    const wrist = new THREE.Vector3(ox, oy, oz).applyQuaternion(hand.quaternion).add(hand.position);
    const dir = shoulder.clone().sub(wrist).normalize();
    fore.position.copy(wrist);
    fore.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  }

  land(v) { this.landDip = Math.min(0.08, this.landDip + v * 0.012); }
}
