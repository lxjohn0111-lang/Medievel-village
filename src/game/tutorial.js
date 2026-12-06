// First-time training: a straw dummy on the ridge and seven bite-sized steps
// (look, walk, jump, strike, smash, block, roll). Each card is a key icon and
// a word or two; every step pays out a cheer and a coin, the last a purse.
import * as THREE from 'three';
import { M } from '../render/batch.js';
import { C } from '../render/textures.js';
import { CB } from '../entities/models.js';
import { angleDiff } from '../core/math.js';

const PI = Math.PI;
const rnd = (a, b) => a + Math.random() * (b - a);
const CHEERS = ['Nice!', 'Great!', 'Huzzah!', 'Superb!', 'Mighty!'];

// keys: k = keycap, ml/mr = mouse button, mh = hold mouse, look = mouse wiggle;
// touch: tb = on-screen button glyph, stick, swipe
const STEPS = [
  { id: 'look', word: 'Look around', keys: [['look']], touch: [['swipe']], tword: 'Swipe to look' },
  { id: 'move', word: 'Walk', keys: [['k', 'W'], ['k', 'A'], ['k', 'S'], ['k', 'D']], touch: [['stick']] },
  { id: 'jump', word: 'Jump!', keys: [['k', 'Space', 'wide']], touch: [['tb', '⤒']], btn: 't-jump' },
  { id: 'strike', word: 'Hit it!', keys: [['ml']], touch: [['tb', '⚔']], btn: 't-attack', need: 3 },
  { id: 'heavy', word: 'Hold · Smash!', keys: [['mh']], touch: [['tb', '⚔', 'hold']], btn: 't-attack' },
  { id: 'block', word: 'Block!', keys: [['mr']], touch: [['tb', '🛡']], btn: 't-block' },
  { id: 'dodge', word: 'Roll!', keys: [['k', 'Q']], touch: [['tb', '↯']], btn: 't-dodge' },
];

// ------------------------------------------------------------------ the dummy
function dummyParts() {
  const base = CB(), body = CB(), head = CB(), arm = CB();
  // crossed feet planks, stake and a tuft of fallen straw
  base.box(C.WOOD, 0.95, 0.07, 0.12, M(0, 0.035, 0, 0, 0.5, 0));
  base.box(C.WOOD, 0.95, 0.07, 0.12, M(0, 0.07, 0, 0, -1.07, 0));
  base.cyl(C.WOOD, 0.065, 0.075, 0.5, 7, M(0, 0.0, 0));
  for (let i = 0; i < 7; i++) base.box(C.STRAW, 0.012, 0.012, rnd(0.16, 0.3), M(rnd(-0.35, 0.35), 0.015, rnd(-0.35, 0.35), 0, rnd(0, PI), 0));
  // post, straw sack body with rope bands and a painted target
  body.cyl(C.WOOD, 0.055, 0.06, 1.0, 7, M(0, 0, 0));
  body.lathe(C.STRAW, [[0.1, 0.22], [0.22, 0.3], [0.27, 0.45], [0.27, 0.6], [0.24, 0.72], [0.15, 0.8], [0.07, 0.83]], 10, M(0, 0, 0), { stretch: true });
  for (const [y, r] of [[0.32, 0.235], [0.52, 0.278], [0.7, 0.255]]) body.cyl(C.LEATHER_DARK, r, r, 0.025, 10, M(0, y, 0), { caps: false });
  const tz = 0.268;
  body.cyl(C.CLOTH_RED, 0.12, 0.12, 0.012, 12, M(0, 0.6, tz, PI / 2, 0, 0));
  body.cyl(C.LINEN, 0.082, 0.082, 0.014, 12, M(0, 0.6, tz + 0.002, PI / 2, 0, 0));
  body.cyl(C.CLOTH_RED, 0.04, 0.04, 0.016, 10, M(0, 0.6, tz + 0.004, PI / 2, 0, 0));
  for (let i = 0; i < 16; i++) {
    const a = rnd(0, PI * 2), y = rnd(0.24, 0.8), r = 0.25 - Math.abs(y - 0.52) * 0.25;
    body.box(C.STRAW, 0.012, 0.012, rnd(0.08, 0.16), M(Math.sin(a) * r, y, Math.cos(a) * r, rnd(-0.6, 0.6), a, rnd(-0.6, 0.6)));
  }
  // crossbar, buckler with a painted ring on the left, shoulder pegs
  body.cyl(C.WOOD, 0.035, 0.035, 1.0, 6, M(0.5, 0.74, 0, 0, 0, PI / 2));
  body.cyl(C.SHIELD_WOOD, 0.2, 0.2, 0.035, 12, M(0.5, 0.72, 0.06, PI / 2, 0, 0));
  body.cyl(C.CLOTH_RED, 0.15, 0.15, 0.037, 12, M(0.5, 0.72, 0.062, PI / 2, 0, 0), { caps: true });
  body.cyl(C.SHIELD_WOOD, 0.1, 0.1, 0.039, 12, M(0.5, 0.72, 0.064, PI / 2, 0, 0));
  body.lathe(C.PLATE_DARK, [[0.05, 0], [0.045, 0.02], [0.02, 0.04], [0, 0.045]], 8, M(0.5, 0.72, 0.08, PI / 2, 0, 0));
  // burlap head: stitched X eyes, a lopsided grin, straw hair and a dented pot helmet
  head.cyl(C.LEATHER_DARK, 0.075, 0.08, 0.04, 8, M(0, 0, 0));
  head.lathe(C.LINEN, [[0.06, 0.02], [0.14, 0.06], [0.165, 0.15], [0.155, 0.24], [0.1, 0.3], [0.02, 0.32]], 10, M(0, 0, 0), { stretch: true });
  for (const sx of [-1, 1]) for (const r of [0.75, -0.75]) head.box(C.BLACK, 0.06, 0.014, 0.012, M(sx * 0.055, 0.17, 0.16, 0, 0, r));
  head.box(C.CLOTH_RED, 0.1, 0.016, 0.012, M(0.0, 0.1, 0.158, 0, 0, 0.12));
  for (let i = 0; i < 4; i++) head.box(C.BLACK, 0.006, 0.03, 0.013, M(-0.035 + i * 0.024, 0.102 + i * 0.003, 0.16));
  for (let i = 0; i < 12; i++) { const a = rnd(0, PI * 2); head.box(C.STRAW, 0.012, rnd(0.1, 0.18), 0.012, M(Math.sin(a) * 0.09, 0.29, Math.cos(a) * 0.09, Math.cos(a) * 0.7, 0, -Math.sin(a) * 0.7)); }
  head.lathe(C.RUST, [[0.17, 0], [0.175, 0.03], [0.16, 0.09], [0.12, 0.13], [0, 0.145]], 10, M(0.02, 0.25, -0.02, -0.22, 0, 0.18));
  head.cyl(C.RUST, 0.03, 0.03, 0.06, 6, M(0.17, 0.3, -0.02, 0, 0, 1.2));
  // practice sword on a swinging arm (hangs from the right shoulder peg)
  arm.cyl(C.WOOD, 0.04, 0.04, 0.12, 6, M(0, -0.06, 0, 0, 0, 0));
  arm.box(C.LEATHER_DARK, 0.05, 0.14, 0.05, M(0, -0.16, 0));
  arm.box(C.WOOD, 0.18, 0.035, 0.05, M(0, -0.25, 0));
  arm.box(C.WOOD, 0.055, 0.6, 0.022, M(0, -0.56, 0), { stretch: true });
  arm.box(C.WOOD, 0.035, 0.04, 0.022, M(0, -0.88, 0, 0, 0, PI / 4));
  return { base, body, head, arm };
}

class Dummy {
  constructor(game, x, z, yaw) {
    this.g = game;
    const { base, body, head, arm } = dummyParts();
    const mat = game.mats.char;
    const mk = (b) => { const m = new THREE.Mesh(b.geometry(), mat); m.castShadow = true; m.receiveShadow = true; return m; };
    this.root = new THREE.Group();
    this.y = game.terrain.getHeight(x, z);
    this.root.position.set(x, this.y, z);
    this.root.add(mk(base));
    this.pivot = new THREE.Group(); this.pivot.position.y = 0.48; this.root.add(this.pivot);
    this.pivot.add(mk(body));
    this.head = mk(head); this.head.position.set(0, 0.83, 0); this.pivot.add(this.head);
    this.shoulder = new THREE.Group(); this.shoulder.position.set(-0.5, 0.74, 0.02); this.pivot.add(this.shoulder);
    this.shoulder.add(mk(arm));
    this.peg = mk((() => { const b = CB(); b.cyl(C.WOOD, 0.045, 0.045, 0.08, 6, M(0, 0, 0, 0, 0, PI / 2)); return b; })());
    this.shoulder.add(this.peg);
    game.scene.add(this.root);
    this.yaw = yaw; this.spin = 0; this.spinV = 0;
    this.tilt = new THREE.Vector2(); this.tiltV = new THREE.Vector2();
    this.armA = 0.15; this.armState = 'rest'; this.armT = 0; this.swingCd = 1.4;
    this.headFly = null; this.headBack = 1;
    this.collider = game.colliders.addCircle(x, z, 0.62, { tag: 'dummy' });
    this.x = x; this.z = z;
  }

  get pos() { return this.root.position; }

  hit(kind, fromYaw) {
    // knock away from the knight: local frame faces the knight (+z)
    const side = kind === 'a1' ? 1 : kind === 'a2' ? -1 : (Math.random() - 0.5);
    const k = kind === 'heavy' ? 2.2 : kind === 'a3' ? 1.4 : 1;
    this.tiltV.x -= 4.2 * k; this.tiltV.y += side * 3.4 * k;
    if (kind === 'heavy') this.spinV += (Math.random() < 0.5 ? -1 : 1) * 15;
    else this.spinV += side * 2.5;
    const g = this.g, p = this.pos, hy = p.y + 1.15;
    this.straw(p.x, hy, p.z, kind === 'heavy' ? 34 : 14, kind === 'heavy' ? 1.6 : 1);
    if (kind === 'heavy') g.fx.dust(p.x, p.y + 0.2, p.z, 3, 0.3);
    g.audio.step('dirt', 1); g.audio.play('hitBone', 0.45, p);
    if (kind === 'heavy') this.popHead(fromYaw);
  }

  // bits of straw burst from the sack
  straw(x, y, z, n, s) {
    for (let i = 0; i < n; i++) {
      this.g.fx.solid.emit(x + rnd(-0.15, 0.15), y + rnd(-0.25, 0.2), z + rnd(-0.15, 0.15), rnd(-2.4, 2.4) * s, rnd(0.5, 3.6) * s, rnd(-2.4, 2.4) * s,
        rnd(0.78, 0.95), rnd(0.62, 0.78), rnd(0.28, 0.4), 1, rnd(0.025, 0.05), rnd(0.6, 1.3), { grav: 6, drag: 2.2 });
    }
  }

  popHead(fromYaw) {
    if (this.headFly) return;
    const g = this.g;
    this.head.updateWorldMatrix(true, false);
    g.scene.attach(this.head);
    const dx = -Math.sin(fromYaw), dz = -Math.cos(fromYaw);
    this.headFly = { v: new THREE.Vector3(dx * 3.2 + rnd(-0.8, 0.8), 5.2, dz * 3.2 + rnd(-0.8, 0.8)), w: new THREE.Vector3(rnd(-9, 9), rnd(-6, 6), rnd(-9, 9)), t: 0 };
    g.audio.play('cork', 1, this.pos);
  }

  resetHead() {
    const g = this.g, p = this.head.position;
    this.straw(p.x, p.y, p.z, 10, 0.6);
    this.pivot.add(this.head);
    this.head.position.set(0, 0.83, 0); this.head.rotation.set(0, 0, 0);
    this.headFly = null; this.headBack = 0;
    this.straw(this.pos.x, this.pos.y + 1.4, this.pos.z, 14, 0.8);
    g.audio.play('cork', 0.7, this.pos);
  }

  // dummy's swing; returns true on the frame the blow lands
  updateArm(dt, attack) {
    let landed = false;
    this.armT += dt;
    if (this.armState === 'rest') {
      this.armA += (0.15 + Math.sin(this.g.time * 2.2) * 0.05 - this.armA) * Math.min(1, dt * 6);
      if (attack) { this.swingCd -= dt; if (this.swingCd <= 0) { this.armState = 'wind'; this.armT = 0; this.g.audio.play('telegraph', 0.8, this.pos); } }
    } else if (this.armState === 'wind') {
      this.armA += (-2.5 - this.armA) * Math.min(1, dt * 7);
      if (this.armT > 0.42 && !this.glinted) { this.glinted = true; const tip = this.armTip(); this.g.fx.glint(tip.x, tip.y, tip.z); }
      if (this.armT > 0.75) { this.armState = 'swing'; this.armT = 0; this.glinted = false; this.g.audio.play('swing', 0.9, this.pos); }
    } else if (this.armState === 'swing') {
      this.armA += (1.45 - this.armA) * Math.min(1, dt * 26);
      if (this.armT > 0.09 && !this.landed) { this.landed = true; landed = true; }
      if (this.armT > 0.45) { this.armState = 'rest'; this.armT = 0; this.landed = false; this.swingCd = 1.5; }
    }
    this.shoulder.rotation.x = -this.armA;
    return landed;
  }

  armTip() {
    const v = new THREE.Vector3(0, -0.88, 0);
    this.shoulder.updateWorldMatrix(true, false);
    return v.applyMatrix4(this.shoulder.matrixWorld);
  }

  update(dt, faceYaw) {
    // turn to face the knight, plus any spin from a heavy blow
    this.spinV *= Math.exp(-dt * 2.4);
    this.spin += this.spinV * dt;
    if (Math.abs(this.spinV) < 1.5) this.spin += angleDiff(this.spin, 0) * Math.min(1, dt * 3);
    if (faceYaw !== null) this.yaw += angleDiff(this.yaw, faceYaw) * Math.min(1, dt * 2.5);
    this.root.rotation.y = this.yaw + this.spin;
    // springy wobble on the post
    this.tiltV.x += (-this.tilt.x * 70 - this.tiltV.x * 3.2) * dt;
    this.tiltV.y += (-this.tilt.y * 70 - this.tiltV.y * 3.2) * dt;
    this.tilt.x += this.tiltV.x * dt; this.tilt.y += this.tiltV.y * dt;
    this.tilt.clampScalar(-0.7, 0.7);
    this.pivot.rotation.set(this.tilt.x, 0, this.tilt.y);
    // flying head: tumble, bounce, roll to a stop, then pop back on
    if (this.headFly) {
      const f = this.headFly, h = this.head;
      f.t += dt; f.v.y -= 12 * dt;
      h.position.addScaledVector(f.v, dt);
      h.rotation.x += f.w.x * dt; h.rotation.y += f.w.y * dt; h.rotation.z += f.w.z * dt;
      const gy = this.g.terrain.getHeight(h.position.x, h.position.z) + 0.12;
      if (h.position.y < gy) {
        h.position.y = gy;
        if (f.v.y < -1.5) { this.g.fx.dust(h.position.x, gy, h.position.z, 2, 0.1); this.g.audio.step('dirt', 0.6); }
        f.v.y = Math.abs(f.v.y) * 0.38; f.v.x *= 0.6; f.v.z *= 0.6; f.w.multiplyScalar(0.55);
      }
      if (f.t > 2.2) this.resetHead();
    } else if (this.headBack < 1) {
      this.headBack = Math.min(1, this.headBack + dt * 3.5);
      const k = this.headBack, s = 1 + Math.sin(k * PI) * 0.35;
      this.head.scale.setScalar(Math.max(0.01, k * s));
    }
  }

  dispose() {
    this.g.scene.remove(this.root);
    if (this.headFly) this.g.scene.remove(this.head);
    this.g.colliders.remove(this.collider);
  }
}

// ------------------------------------------------------------------ tutorial
export class Tutorial {
  constructor(game) {
    this.g = game;
    this.active = false;
    this.dummy = null;
    this.card = null;
  }

  // place the dummy a few strides ahead, clear of trees and walls
  begin() {
    const g = this.g, P = g.player;
    if (this.active) return;
    if (this.dummy && Math.hypot(this.dummy.pos.x - P.pos.x, this.dummy.pos.z - P.pos.z) > 12) { this.dummy.dispose(); this.dummy = null; }
    if (!this.dummy) {
      let spot = null;
      for (const [d, off] of [[4, 0], [4.5, 0.35], [4.5, -0.35], [5.5, 0.6], [5.5, -0.6], [3.4, 0]]) {
        const a = P.yaw + off, x = P.pos.x - Math.sin(a) * d, z = P.pos.z - Math.cos(a) * d;
        if (!this._clear(x, z, 0.9)) continue;
        if (Math.abs(g.terrain.getHeight(x, z) - P.pos.y) > 1.2) continue;
        spot = [x, z]; break;
      }
      if (!spot) spot = [P.pos.x - Math.sin(P.yaw) * 4, P.pos.z - Math.cos(P.yaw) * 4];
      const yaw = Math.atan2(P.pos.x - spot[0], P.pos.z - spot[1]);
      this.dummy = new Dummy(g, spot[0], spot[1], yaw);
      g.fx.dust(spot[0], this.dummy.y + 0.3, spot[1], 8, 0.4);
    }
    this.active = true;
    this.i = 0;
    this.count = 0;
    this.lookAcc = 0; this.moveAcc = 0;
    this.lastYaw = P.yaw; this.lastPitch = P.pitch; this.lastPos = P.pos.clone();
    this.wait = 0; this.later = 0;
    this.rewards = !g.state.tutorialDone; // coins only on the first run-through
    g.hud.banner.classList.remove('on');
    this._buildCard();
    this._show();
  }

  // true when nothing solid (tree, wall, fence) is within r of (x, z)
  _clear(x, z, r) {
    for (const o of this.g.colliders.near(x, z, r + 1)) {
      if (!o.solid) continue;
      const dx = x - o.x, dz = z - o.z;
      if (o.type === 0) { if (Math.hypot(dx, dz) < o.r + r) return false; continue; }
      const lx = dx * o.c - dz * o.s, lz = dx * o.s + dz * o.c;
      if (Math.abs(lx) < o.hw + r && Math.abs(lz) < o.hd + r) return false;
    }
    return true;
  }

  _buildCard() {
    if (this.card) return;
    const el = document.createElement('div');
    el.className = 'tut';
    el.innerHTML = '<div class="tut-dots"></div><div class="tut-keys"></div><div class="tut-word"></div><div class="tut-skip"></div>';
    this.g.hud.root.appendChild(el);
    this.card = el;
    const skip = el.querySelector('.tut-skip');
    skip.textContent = this.g.input.touch ? 'skip ›' : '↵ skip';
    skip.addEventListener('click', () => this.finish(false));
    skip.addEventListener('touchstart', (e) => { e.preventDefault(); this.finish(false); }, { passive: false });
  }

  _keysHTML(step) {
    const touch = this.g.input.touch;
    return (touch ? step.touch : step.keys).map(([t, a, b]) => {
      if (t === 'k') return `<span class="kc${b ? ' ' + b : ''}">${a}</span>`;
      if (t === 'ml') return '<span class="ms l"></span>';
      if (t === 'mr') return '<span class="ms r"></span>';
      if (t === 'mh') return '<span class="ms l"></span><span class="holdbar"><i></i></span>';
      if (t === 'look') return '<span class="ms look"></span>';
      if (t === 'tb') return `<span class="tb${b ? ' ' + b : ''}">${a}</span>${b === 'hold' ? '<span class="holdbar"><i></i></span>' : ''}`;
      if (t === 'stick') return '<span class="tstick"><i></i></span>';
      if (t === 'swipe') return '<span class="swipe">☝</span>';
      return '';
    }).join('');
  }

  _word(step) {
    const w = this.g.input.touch && step.tword ? step.tword : step.word;
    return step.need ? `${w} <em>${this.count}/${step.need}</em>` : w;
  }

  _show() {
    const step = STEPS[this.i], el = this.card;
    el.querySelector('.tut-dots').innerHTML = STEPS.map((_, j) => `<i class="${j < this.i ? 'd' : j === this.i ? 'c' : ''}"></i>`).join('');
    el.querySelector('.tut-keys').innerHTML = this._keysHTML(step);
    el.querySelector('.tut-word').innerHTML = this._word(step);
    el.className = 'tut';
    void el.offsetWidth;
    el.classList.add('on');
    this._glow(step.btn);
    this.g.audio.play('ui', 0.6);
  }

  _glow(cls) {
    for (const b of document.querySelectorAll('.tbtn.tut-glow, .stick.tut-glow')) b.classList.remove('tut-glow');
    if (!this.g.input.touch) return;
    const sel = cls ? '.' + cls : (STEPS[this.i]?.id === 'move' ? '.stick' : null);
    if (sel) document.querySelector('.touch ' + sel)?.classList.add('tut-glow');
  }

  _flash(text) {
    const w = this.card.querySelector('.tut-word');
    w.innerHTML = text;
    clearTimeout(this.flashTO);
    this.flashTO = setTimeout(() => { if (this.active && this.wait <= 0) w.innerHTML = this._word(STEPS[this.i]); }, 900);
  }

  _complete() {
    const g = this.g, el = this.card;
    clearTimeout(this.flashTO);
    el.querySelector('.tut-word').innerHTML = `<b>✓</b> ${CHEERS[Math.floor(Math.random() * CHEERS.length)]}`;
    el.classList.add('done');
    g.audio.play(this.rewards ? 'coin' : 'ui', 0.9);
    if (this.rewards) {
      g.addGold(3, false);
      const p = this.i >= 3 ? this.dummy.pos : g.player.pos;
      g.fx.coins(p.x, p.y + 1.4, p.z, 6);
    }
    this.i++;
    this.count = 0;
    this.wait = 0.95;
    this._glow(null);
    if (this.i >= STEPS.length) { this.wait = 0; this._finale(); }
  }

  _finale() {
    const g = this.g, el = this.card, p = this.dummy.pos;
    el.querySelector('.tut-dots').innerHTML = STEPS.map(() => '<i class="d"></i>').join('');
    el.querySelector('.tut-keys').innerHTML = '<span class="crest"></span>';
    el.querySelector('.tut-word').innerHTML = 'Ready, knight!';
    el.querySelector('.tut-skip').style.visibility = 'hidden';
    el.className = 'tut on final';
    if (this.rewards) { g.addGold(25, false); g.fx.coins(p.x, p.y + 1.6, p.z, 24); }
    g.fx.magic(p.x, p.y + 1.2, p.z, [1.5, 1.2, 0.5], 40);
    g.audio.play('quest');
    this.dummy.spinV += 22; this.dummy.tiltV.x += 4;
    g.platform.happytime();
    this.finish(true);
  }

  // done = finished every step; false = skipped
  finish(done) {
    const g = this.g;
    if (!this.active) return;
    this.active = false;
    g.state.tutorialDone = true;
    this._glow(null);
    for (const id of ['move', 'combat']) g.hud.shownHints.add(id);
    g.state.hints = [...g.hud.shownHints];
    const el = this.card;
    setTimeout(() => { el.classList.remove('on'); }, done ? 2400 : 0);
    setTimeout(() => { el.remove(); if (this.card === el) this.card = null; }, done ? 3200 : 600);
    setTimeout(() => g.hud.hint('compass', 'Follow the <b>yellow arrow</b>'), done ? 2600 : 400);
    g.save();
  }

  // called from the knight's strike; returns true when the dummy was hit
  strike(kind, reach, arc) {
    const d = this.dummy;
    if (!d) return false;
    const P = this.g.player, dx = d.pos.x - P.pos.x, dz = d.pos.z - P.pos.z;
    const dist = Math.hypot(dx, dz) - 0.5;
    const ang = Math.abs(angleDiff(P.yaw, Math.atan2(-dx, -dz)));
    if (dist > reach || (ang > arc && dist > 0.6)) {
      if (this.active && dist > reach && dist < 12 && (STEPS[this.i]?.id === 'strike' || STEPS[this.i]?.id === 'heavy')) this._flash('Closer!');
      return false;
    }
    d.hit(kind, P.yaw);
    this.g.hud.hitMarker(false);
    this.g.hitstop = Math.max(this.g.hitstop, kind === 'heavy' ? 0.09 : 0.045);
    P.trauma = Math.max(P.trauma, kind === 'heavy' ? 0.35 : 0.14);
    if (!this.active || this.wait > 0) return true;
    const step = STEPS[this.i];
    if (step.id === 'strike' && kind !== 'heavy' && kind !== 'bash') {
      this.count++;
      this.g.hud.floatText(`${this.count}/3`, d.pos.x, d.pos.y + 1.9, d.pos.z, 'gold');
      this.card.querySelector('.tut-word').innerHTML = this._word(step);
      if (this.count >= step.need) this._complete();
    } else if (step.id === 'heavy' && kind === 'heavy') {
      this.g.hud.floatText('SMASH!', d.pos.x, d.pos.y + 1.9, d.pos.z, 'crit');
      this._complete();
    }
    return true;
  }

  update(dt) {
    const g = this.g, P = g.player, d = this.dummy;
    if (d) {
      const dx = P.pos.x - d.pos.x, dz = P.pos.z - d.pos.z, dist = Math.hypot(dx, dz);
      const step = this.active ? STEPS[this.i] : null;
      const attacking = !!step && this.wait <= 0 && (step.id === 'block' || step.id === 'dodge') && !P.dead;
      d.update(dt, dist < 14 ? Math.atan2(dx, dz) : null);
      if (d.updateArm(dt, attacking) && attacking) {
        if (dist < 3.4) {
          const r = P.takeHit(3, d.pos, 'melee', null);
          if (step.id === 'block' && (r === 'blocked' || r === 'parried')) { if (r === 'parried') this._flash('Parry!!'); this.later = r === 'parried' ? 0.45 : 0.15; }
          else if (r === 'hit') this._flash(step.id === 'block' ? 'Too slow!' : 'Ouch!');
          else if (r === 'dodged' && step.id === 'dodge') this._complete();
        } else this._flash('Closer!');
      }
      // the dummy stays as a practice target; tidy it up once the knight leaves
      if (!this.active && dist > 70) { d.dispose(); this.dummy = null; }
    }
    if (!this.active) return;
    if (P.dead || g.hud.modal) return;
    if (g.input.hit('Enter') || g.input.hit('NumpadEnter')) { this.finish(false); return; }
    if (this.later > 0) { this.later -= dt; if (this.later <= 0) this._complete(); return; }
    if (this.wait > 0) { this.wait -= dt; if (this.wait <= 0) this._show(); return; }
    // wandered off down the road: let them go
    if (d && Math.hypot(P.pos.x - d.pos.x, P.pos.z - d.pos.z) > 32) { this.finish(false); return; }
    const step = STEPS[this.i];
    if (step.id === 'look') {
      this.lookAcc += Math.abs(angleDiff(this.lastYaw, P.yaw)) + Math.abs(P.pitch - this.lastPitch);
      if (this.lookAcc > 1.6) this._complete();
    } else if (step.id === 'move') {
      this.moveAcc += Math.hypot(P.pos.x - this.lastPos.x, P.pos.z - this.lastPos.z);
      if (this.moveAcc > 3.5) this._complete();
    } else if (step.id === 'jump') {
      if (!P.grounded && P.vel.y > 2 && !P.swimming) this._complete();
    } else if (step.id === 'dodge') {
      if (P.action === 'dodge') this._complete();
    }
    this.lastYaw = P.yaw; this.lastPitch = P.pitch; this.lastPos.copy(P.pos);
  }
}

