// Enemies (wolves, bandits, archers, the restless dead, two bosses), townsfolk
// and farm animals, with steering, attack tokens, telegraphs and projectiles.
import * as THREE from 'three';
import { Humanoid, Quadruped, CB } from '../entities/models.js';
import { M } from '../render/batch.js';
import { C } from '../render/textures.js';
import { clamp, lerp, angleDiff, RNG } from '../core/math.js';
import { PLACES } from '../world/layout.js';

const PI = Math.PI;
const rnd = (a, b) => a + Math.random() * (b - a);

export const ENEMY = {
  wolf: { model: 'wolf', hp: 46, dmg: 9, speed: 6.6, reach: 1.9, xp: 14, gold: [2, 6], aggro: 24, poise: 0, radius: 0.45, name: 'Grey Wolf', beast: true,
    moves: [{ anim: 'attack', dur: 0.8, hits: [0.5], reach: 2.0, arc: 1.0, mult: 1, lunge: 7 }] },
  alpha: { model: 'wolf', dark: true, scale: 1.4, hp: 190, dmg: 17, speed: 7.0, reach: 2.4, xp: 90, gold: [30, 45], aggro: 30, poise: 30, radius: 0.6, name: 'Ashmaw, the Alpha', beast: true, elite: true,
    moves: [{ anim: 'attack', dur: 0.85, hits: [0.5], reach: 2.6, arc: 1.0, mult: 1, lunge: 8 }, { anim: 'attack', dur: 0.7, hits: [0.45], reach: 2.4, arc: 1.2, mult: 0.8, lunge: 5, chain: 1 }] },
  bandit: { model: 'bandit', hp: 76, dmg: 13, speed: 4.4, reach: 2.3, xp: 24, gold: [6, 14], aggro: 21, poise: 18, block: 0.3, radius: 0.42, name: 'Pinewood Bandit',
    moves: [{ anim: 'attack', dur: 1.0, hits: [0.56], reach: 2.4, arc: 1.1, mult: 1 }] },
  cutthroat: { model: 'banditSword', hp: 64, dmg: 12, speed: 4.9, reach: 2.2, xp: 22, gold: [5, 12], aggro: 21, poise: 12, radius: 0.4, name: 'Cutthroat',
    moves: [{ anim: 'attack', dur: 0.82, hits: [0.55], reach: 2.3, arc: 1.1, mult: 1, chain: 1 }, { anim: 'attack', dur: 0.75, hits: [0.55], reach: 2.3, arc: 1.1, mult: 0.9 }] },
  archer: { model: 'archer', hp: 46, dmg: 11, speed: 4.1, xp: 22, gold: [5, 12], aggro: 30, poise: 6, radius: 0.4, name: 'Bandit Archer', ranged: true, range: 30, keep: 12,
    moves: [{ anim: 'shoot', dur: 1.5, hits: [0.78], mult: 1 }] },
  chief: { model: 'chief', hp: 560, dmg: 24, speed: 4.7, reach: 2.9, xp: 260, gold: [140, 160], aggro: 24, poise: 140, radius: 0.6, scale: 1.12, name: 'Gorran the Red', boss: true, shiny: true,
    moves: [{ anim: 'attack', dur: 1.25, hits: [0.56], reach: 3.1, arc: 1.2, mult: 1 }, { anim: 'heavy', dur: 1.1, hits: [0.56], reach: 3.0, arc: 1.4, mult: 0.8, chain: 1 }, { anim: 'slam', dur: 1.5, hits: [0.6], reach: 4.6, arc: 3.2, mult: 1.3, kind: 'aoe', w: 0.6 }] },
  skeleton: { model: 'skeleton', hp: 58, dmg: 12, speed: 4.0, reach: 2.2, xp: 20, gold: [3, 9], aggro: 24, poise: 10, block: 0.22, radius: 0.38, name: 'Restless Dead', undead: true,
    moves: [{ anim: 'attack', dur: 0.95, hits: [0.56], reach: 2.3, arc: 1.1, mult: 1 }] },
  knight: { model: 'skeletonKnight', hp: 140, dmg: 18, speed: 4.2, reach: 2.6, xp: 60, gold: [14, 26], aggro: 26, poise: 50, block: 0.4, radius: 0.45, name: 'Hollow Knight', undead: true, shiny: true, scale: 1.08,
    moves: [{ anim: 'attack', dur: 1.0, hits: [0.56], reach: 2.7, arc: 1.1, mult: 1, chain: 1 }, { anim: 'heavy', dur: 1.15, hits: [0.56], reach: 2.7, arc: 1.3, mult: 1.3 }] },
  warlord: { model: 'warlord', hp: 1800, dmg: 30, speed: 4.6, reach: 3.6, xp: 1200, gold: [500, 500], aggro: 40, poise: 320, radius: 0.8, scale: 1.42, name: 'The Hollow Warlord', boss: true, undead: true, shiny: true,
    moves: [{ anim: 'attack', dur: 1.15, hits: [0.56], reach: 3.8, arc: 1.2, mult: 1, chain: 2 }, { anim: 'heavy', dur: 1.35, hits: [0.56], reach: 3.6, arc: 1.5, mult: 1.4, kind: 'unblockable', w: 0.7 },
      { anim: 'slam', dur: 1.6, hits: [0.62], reach: 6.5, arc: 3.2, mult: 1.2, kind: 'aoe', w: 0.8 }] },
};

const OUTFIT_FOR = { skeletonKnight: { face: C.SKULL, torso: C.MAIL, vest: C.TABARD_BANDIT, arms: C.BONE, legs: C.BONE, boots: C.PLATE_DARK, skeleton: true, weapon: 'sword', shield: 'rust', helmet: 'rusthelm', pauldrons: C.PLATE_DARK } };

function buildModel(def, mats) {
  const mat = def.shiny ? mats.charShiny : mats.char;
  if (def.model === 'wolf') return new Quadruped('wolf', mat, { dark: def.dark, scale: def.scale || 1 });
  return new Humanoid(OUTFIT_FOR[def.model] || def.model, mat, { scale: def.scale || 1 });
}

// ------------------------------------------------------------------ Enemy
export class Enemy {
  constructor(game, type, x, z, opts = {}) {
    this.g = game; this.type = type;
    const def = (this.def = ENEMY[type]);
    this.model = buildModel(def, game.mats);
    this.root = this.model.root;
    game.scene.add(this.root);
    this.pos = new THREE.Vector3(x, game.terrain.getHeight(x, z), z);
    this.home = new THREE.Vector3(x, 0, z);
    this.vel = new THREE.Vector3();
    this.yaw = opts.yaw ?? Math.random() * PI * 2;
    const lvl = 1 + Math.max(0, game.state.level - 1) * 0.05 * (opts.scaleWithLevel === false ? 0 : 1);
    this.maxHp = Math.round(def.hp * (opts.hpMul || 1) * (def.boss ? 1 : lvl) * (game.state.ngPlus ? 1.6 : 1));
    this.hp = this.maxHp;
    this.dmg = def.dmg * (def.boss ? 1 : Math.sqrt(lvl)) * (game.state.ngPlus ? 1.4 : 1);
    this.state = opts.state || 'idle'; this.st = 0;
    this.cd = rnd(0.5, 1.5);
    this.alertT = 0; this.poise = 0; this.flinch = 0; this.stagger = 0;
    this.move = null; this.at = 0; this.hitIdx = 0; this.chain = 0;
    this.dead = false; this.deathT = 0;
    this.wanderT = rnd(1, 5); this.wanderTo = null;
    this.strafeDir = Math.random() < 0.5 ? -1 : 1; this.strafeT = 0;
    this.tag = opts.tag; this.spawner = opts.spawner;
    this.aggroRange = opts.aggro ?? def.aggro;
    this.leash = opts.leash ?? 70;
    this.hasToken = false;
    this.blocking = false;
    this.anim = { speed: 0, action: null, at: 0, combat: false };
    this.flash = 0;
    this.radius = def.radius * (def.scale || 1);
    this.name = def.name;
    this.persistent = !!opts.persistent;
    this.noLoot = !!opts.noLoot;
    this.phase = 1;
    this.root.position.copy(this.pos);
  }

  get alive() { return !this.dead; }
  get boss() { return !!this.def.boss; }

  distTo(p) { return Math.hypot(p.x - this.pos.x, p.z - this.pos.z); }

  update(dt, far) {
    const g = this.g, P = g.player, def = this.def;
    if (this.dead) {
      this.deathT += dt;
      this.anim.dead = true; this.anim.deathT = this.deathT;
      if (this.deathT > 6) this.root.position.y -= dt * 0.4;
      if (!far) this.model.update(dt, this.anim);
      return this.deathT < 8;
    }
    const pp = P.pos;
    const dx = pp.x - this.pos.x, dz = pp.z - this.pos.z;
    const dist = Math.hypot(dx, dz);
    const toPlayer = Math.atan2(dx, dz);
    let wantYaw = null, wantSpeed = 0, moveDir = null;
    this.st += dt; this.cd -= dt; this.flash = Math.max(0, this.flash - dt * 4);
    this.poise = Math.max(0, this.poise - dt * (def.poise * 0.25 + 5));
    const visible = !P.dead;

    if (this.stagger > 0) {
      this.stagger -= dt;
      this.anim.action = 'stagger'; this.anim.at = 1 - clamp(this.stagger / 1.1, 0, 1);
      this.releaseToken();
      if (this.stagger <= 0) { this.anim.action = null; this.state = 'chase'; }
    } else if (this.flinch > 0) {
      this.flinch -= dt;
      this.anim.action = 'hit'; this.anim.at = 1 - this.flinch / 0.3;
      if (this.flinch <= 0) this.anim.action = null;
    } else if (this.state === 'idle') {
      this.anim.combat = false;
      this.wanderT -= dt;
      if (this.wanderT < 0) {
        this.wanderT = rnd(4, 9);
        const a = Math.random() * PI * 2, r = rnd(2, def.beast ? 14 : 8);
        this.wanderTo = Math.random() < 0.65 ? new THREE.Vector3(this.home.x + Math.cos(a) * r, 0, this.home.z + Math.sin(a) * r) : null;
      }
      if (this.wanderTo) {
        const wx = this.wanderTo.x - this.pos.x, wz = this.wanderTo.z - this.pos.z, wd = Math.hypot(wx, wz);
        if (wd < 0.8) this.wanderTo = null; else { moveDir = [wx / wd, wz / wd]; wantSpeed = def.beast ? 1.8 : 1.3; }
      }
      const range = this.aggroRange * (g.day.isNight && def.undead ? 1.3 : 1) * (P.sprinting ? 1.2 : 1) * (P.crouch ? 0.6 : 1);
      if (visible && dist < range && (dist < 9 || !g.colliders.blocked(this.pos.x, this.pos.z, pp.x, pp.z, this.pos.y + 1.4))) this.aggro();
    } else if (this.state === 'alert') {
      this.alertT -= dt; wantYaw = toPlayer;
      this.anim.action = def.beast ? 'howl' : (this.boss ? 'cheer' : null);
      if (this.alertT <= 0) { this.state = 'chase'; this.anim.action = null; }
    } else if (this.state === 'return') {
      const hx = this.home.x - this.pos.x, hz = this.home.z - this.pos.z, hd = Math.hypot(hx, hz);
      this.hp = Math.min(this.maxHp, this.hp + this.maxHp * 0.25 * dt);
      if (hd < 2) { this.state = 'idle'; this.hp = this.maxHp; }
      else { moveDir = [hx / hd, hz / hd]; wantSpeed = def.speed * 0.7; }
      if (dist < 6 && visible) this.aggro();
    } else if (this.state === 'chase') {
      this.anim.combat = true;
      wantYaw = toPlayer;
      const homeD = Math.hypot(this.pos.x - this.home.x, this.pos.z - this.home.z);
      if (!visible || (homeD > this.leash && !this.boss) || dist > 60) { this.state = 'return'; this.releaseToken(); }
      else if (def.ranged) {
        // archers keep their distance and loose arrows
        const los = !g.colliders.blocked(this.pos.x, this.pos.z, pp.x, pp.z, this.pos.y + 1.5);
        if (dist < def.keep - 3) { moveDir = [-dx / dist, -dz / dist]; wantSpeed = def.speed; }
        else if (dist > def.range * 0.85 || !los) { moveDir = [dx / dist, dz / dist]; wantSpeed = def.speed; }
        else { this.strafeT -= dt; if (this.strafeT < 0) { this.strafeT = rnd(1, 2.5); this.strafeDir *= -1; } moveDir = [-dz / dist * this.strafeDir, dx / dist * this.strafeDir]; wantSpeed = 1.6; }
        if (this.cd <= 0 && los && dist < def.range) this.startMove(def.moves[0]);
      } else {
        const reach = def.reach;
        if (this.cd <= 0 && !this.hasToken) g.requestToken(this);
        if (this.hasToken && this.cd <= 0) {
          if (dist < reach + 0.1) this.startMove(this.pickMove(dist));
          else { moveDir = [dx / dist, dz / dist]; wantSpeed = def.speed; }
        } else if (dist > 5.5) {
          moveDir = [dx / dist, dz / dist]; wantSpeed = def.speed * (dist > 8 ? 1 : 0.8);
        } else {
          // circle the knight while waiting for an opening
          this.strafeT -= dt;
          if (this.strafeT < 0) { this.strafeT = rnd(0.8, 2.2); this.strafeDir *= -1; }
          const ring = def.beast ? 3.4 : 2.9;
          const inward = dist > ring + 0.5 ? 0.6 : (dist < ring - 0.6 ? -0.6 : 0);
          moveDir = [-dz / dist * this.strafeDir + dx / dist * inward, dx / dist * this.strafeDir + dz / dist * inward];
          const l = Math.hypot(moveDir[0], moveDir[1]); moveDir[0] /= l; moveDir[1] /= l;
          wantSpeed = def.beast ? 3.2 : 1.6;
        }
      }
      // boss phases
      if (this.boss) this.bossLogic(dt);
    } else if (this.state === 'attack') {
      const mv = this.move;
      this.at += dt / mv.dur;
      this.anim.action = mv.anim; this.anim.at = this.at;
      const hitAt = mv.hits[this.hitIdx];
      // track the player during the wind-up only
      if (this.at < (hitAt ?? 1) - 0.12) wantYaw = toPlayer;
      if (mv.lunge && this.at > 0.3 && this.at < 0.55) { moveDir = [Math.sin(this.yaw), Math.cos(this.yaw)]; wantSpeed = dist > 1.4 ? mv.lunge : 0; }
      if (!def.beast && !def.ranged && this.at > 0.25 && this.at < 0.5 && dist > 1.8) { moveDir = [Math.sin(this.yaw), Math.cos(this.yaw)]; wantSpeed = 2.2; }
      // telegraph glint
      if (hitAt !== undefined && !this.glinted && this.at > hitAt - 0.3) {
        this.glinted = true;
        const col = mv.kind === 'unblockable' ? 0xff3020 : (mv.kind === 'aoe' ? 0x60c0ff : 0xfff0c0);
        g.fx.glint(this.pos.x + Math.sin(this.yaw) * 0.5, this.pos.y + 1.6 * (def.scale || 1), this.pos.z + Math.cos(this.yaw) * 0.5, col);
        g.audio.play(def.beast ? 'snarl' : (mv.kind === 'unblockable' ? 'warn' : 'telegraph'), 0.8, this.pos);
        if (mv.kind === 'unblockable') g.hud.toast('Unblockable — dodge!', 'danger', 1.2);
      }
      if (hitAt !== undefined && this.at >= hitAt) {
        this.hitIdx++; this.glinted = false;
        if (def.ranged) g.shootArrow(this, pp);
        else this.strike(mv, dist, toPlayer);
      }
      if (this.at >= 1) {
        this.releaseToken();
        if (mv.chain && this.chain < mv.chain && dist < mv.reach + 1.2 && !P.dead) { this.chain++; this.startMove(def.moves[0], true); }
        else { this.state = 'chase'; this.anim.action = null; this.cd = this.boss ? rnd(0.5, 1.3) / (this.phase > 1 ? 1.4 : 1) : rnd(1.0, 2.4); this.chain = 0; }
      }
    }

    // ---- steering
    if (wantYaw !== null || moveDir) {
      const target = wantYaw ?? Math.atan2(moveDir[0], moveDir[1]);
      this.yaw += angleDiff(this.yaw, target) * Math.min(1, dt * (this.state === 'attack' ? 5 : 8));
    }
    const tvx = moveDir ? moveDir[0] * wantSpeed : 0, tvz = moveDir ? moveDir[1] * wantSpeed : 0;
    const k = 1 - Math.exp(-dt * 8);
    this.vel.x += (tvx - this.vel.x) * k; this.vel.z += (tvz - this.vel.z) * k;
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
    // separation from the knight and other foes
    if (dist < this.radius + P.radius + 0.1 && dist > 1e-3) { const push = (this.radius + P.radius + 0.1 - dist); this.pos.x -= dx / dist * push; this.pos.z -= dz / dist * push; }
    g.colliders.resolve(this.pos, this.radius, 1.8);
    const gy = g.groundAt(this.pos.x, this.pos.z, this.pos.y);
    const wl = g.terrain.waterAt(this.pos.x, this.pos.z);
    this.pos.y = Math.max(gy, wl > -1e9 ? Math.max(gy, wl - 1.2) : gy);
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;
    this.anim.speed = Math.hypot(this.vel.x, this.vel.z);
    this.anim.combat = this.state === 'chase' || this.state === 'attack';
    if (this.state !== 'attack' && this.stagger <= 0 && this.flinch <= 0 && this.state !== 'alert') this.anim.action = null;
    this.anim.look = undefined;
    if (!far) this.model.update(dt, this.anim);
    // hurt flash
    return true;
  }

  aggro() {
    if (this.state === 'chase' || this.state === 'attack' || this.dead) return;
    this.state = 'alert'; this.alertT = this.boss ? 1.2 : rnd(0.3, 0.7);
    this.g.audio.play(this.def.beast ? 'growl' : (this.def.undead ? 'rattle' : 'shout'), 1, this.pos);
    this.g.onAggro(this);
    // alert friends nearby
    for (const e of this.g.actors.enemies) if (e !== this && !e.dead && e.state === 'idle' && e.distTo(this.pos) < 14) { e.state = 'alert'; e.alertT = rnd(0.4, 0.9); }
  }

  pickMove(dist) {
    const ms = this.def.moves;
    let total = 0; const opts = [];
    for (const m of ms) { if (m.reach + 0.4 < dist) continue; const w = m.w ?? 1; total += w; opts.push([m, w]); }
    if (!opts.length) return ms[0];
    let r = Math.random() * total;
    for (const [m, w] of opts) { r -= w; if (r <= 0) return m; }
    return opts[0][0];
  }

  startMove(mv, chained = false) {
    this.state = 'attack'; this.move = mv; this.at = chained ? 0.15 : 0; this.hitIdx = 0; this.glinted = false;
    if (!chained) this.chain = 0;
  }

  strike(mv, dist, toPlayer) {
    const g = this.g, P = g.player;
    const off = Math.abs(angleDiff(this.yaw, toPlayer));
    if (mv.kind === 'aoe') {
      g.fx.shockwave(this.pos.x + Math.sin(this.yaw) * 1.5, this.pos.y + 0.1, this.pos.z + Math.cos(this.yaw) * 1.5, mv.reach, this.def.undead ? 0x60c0ff : 0xffa040);
      g.audio.play('slam', 1, this.pos);
      P.trauma = Math.max(P.trauma, clamp(1 - dist / 14, 0.2, 0.9));
      if (dist < mv.reach && P.grounded) {
        const r = P.takeHit(this.dmg * mv.mult, this.pos, 'unblockable', this);
        if (r === 'hit') { P.vel.y = 4; }
      }
      return;
    }
    if (dist < mv.reach + P.radius && off < mv.arc && Math.abs(P.pos.y - this.pos.y) < 2.2) {
      const r = P.takeHit(this.dmg * mv.mult, this.pos, mv.kind || 'melee', this);
      if (r === 'hit') { g.audio.play(this.def.beast ? 'bite' : 'hitPlayer', 1); g.fx.blood(P.pos.x, P.pos.y + 1.2, P.pos.z, 6); }
      if (r === 'parried') this.staggerFor(1.3);
      if (r === 'blocked' && this.def.beast) { this.vel.x -= Math.sin(this.yaw) * 5; this.vel.z -= Math.cos(this.yaw) * 5; }
    } else g.audio.play('whiff', 0.6, this.pos);
  }

  staggerFor(t) {
    if (this.dead) return;
    this.stagger = this.boss ? t * 0.6 : t;
    this.state = 'chase'; this.move = null; this.anim.action = 'stagger';
    this.releaseToken();
  }

  releaseToken() { if (this.hasToken) { this.hasToken = false; this.g.releaseToken(this); } }

  // Returns {dmg, blocked}
  receiveHit(dmg, kind, from, opts = {}) {
    if (this.dead) return null;
    const g = this.g, def = this.def;
    if (this.state === 'idle' || this.state === 'return' || this.state === 'alert') { this.state = 'chase'; this.cd = 0.4; g.onAggro(this); }
    // shield block chance when facing the knight and not mid-swing
    const toP = Math.atan2(from.x - this.pos.x, from.z - this.pos.z);
    const facing = Math.abs(angleDiff(this.yaw, toP)) < 1.0;
    if (def.block && facing && this.state !== 'attack' && this.stagger <= 0 && kind !== 'heavy' && kind !== 'bash' && Math.random() < def.block) {
      this.anim.action = 'block'; this.flinch = 0.25;
      return { dmg: 0, blocked: true };
    }
    if (kind === 'bash') { if (!this.boss) this.staggerFor(1.0); else this.poise += 30; }
    let d = dmg * (this.stagger > 0 ? 1.5 : 1);
    this.hp -= d; this.flash = 1;
    this.poise += d * (kind === 'heavy' ? 2.2 : 1);
    if (this.poise > def.poise && this.state !== 'attack') { this.flinch = 0.3; this.poise = 0; }
    else if (this.poise > def.poise * 2) { this.state = 'chase'; this.releaseToken(); this.flinch = 0.35; this.poise = 0; }
    if (kind === 'heavy' && !this.boss) { this.staggerFor(0.9); }
    // knockback
    const kx = this.pos.x - from.x, kz = this.pos.z - from.z, kl = Math.hypot(kx, kz) || 1;
    const kb = (kind === 'heavy' ? 6 : 2.5) * (this.boss ? 0.2 : 1);
    this.vel.x += kx / kl * kb; this.vel.z += kz / kl * kb;
    if (this.hp <= 0) this.die(from);
    return { dmg: d, blocked: false };
  }

  die(from) {
    this.dead = true; this.hp = 0; this.deathT = 0;
    this.releaseToken();
    this.anim.fallDir = 1;
    this.g.onEnemyKilled(this);
  }

  bossLogic() {
    const g = this.g;
    const f = this.hp / this.maxHp;
    if (this.phase === 1 && f < 0.5) {
      this.phase = 2;
      this.staggerFor(1.2);
      g.onBossPhase(this);
    }
  }

  dispose() { this.g.scene.remove(this.root); }
}

// ------------------------------------------------------------------ NPCs
export class NPC {
  constructor(game, o) {
    this.g = game; this.o = o;
    this.model = new Humanoid(o.outfit, o.shiny ? game.mats.charShiny : game.mats.char, { scale: o.scale || 1 });
    this.root = this.model.root;
    game.scene.add(this.root);
    this.pos = new THREE.Vector3(o.x, game.terrain.getHeight(o.x, o.z), o.z);
    this.home = this.pos.clone();
    this.yaw = o.rot ?? 0; this.baseYaw = this.yaw;
    this.vel = new THREE.Vector3();
    this.anim = { speed: 0, action: o.idle || null, at: 0 };
    this.target = null; this.waitT = rnd(1, 4);
    this.barkCd = rnd(2, 8);
    this.name = o.name; this.id = o.id;
    this.talking = 0;
    this.path = o.path || null; this.pathI = 0;
    this.flee = 0;
  }
  update(dt, far) {
    const g = this.g, o = this.o;
    const P = g.player.pos;
    const dx = P.x - this.pos.x, dz = P.z - this.pos.z, dist = Math.hypot(dx, dz);
    let wantYaw = null, mv = null, sp = 0;
    if (this.talking > 0) { this.talking -= dt; wantYaw = Math.atan2(dx, dz); this.anim.action = 'talk'; }
    else if (g.inCombat && dist < 30 && o.wander && !o.brave) {
      // cower: run away from danger
      const away = Math.atan2(-dx, -dz);
      mv = [Math.sin(away), Math.cos(away)]; sp = 3.6;
    } else if (o.wander) {
      this.anim.action = null;
      if (!this.target) {
        this.waitT -= dt;
        if (this.waitT < 0) {
          if (this.path) { this.pathI = (this.pathI + 1) % this.path.length; const p = this.path[this.pathI]; this.target = new THREE.Vector3(p[0], 0, p[1]); }
          else { const a = Math.random() * PI * 2, r = rnd(2, o.wander); this.target = new THREE.Vector3(this.home.x + Math.cos(a) * r, 0, this.home.z + Math.sin(a) * r); }
        }
      } else {
        const tx = this.target.x - this.pos.x, tz = this.target.z - this.pos.z, td = Math.hypot(tx, tz);
        if (td < 0.7 || this.stuck > 3) { this.target = null; this.waitT = rnd(2, 7); this.stuck = 0; }
        else { mv = [tx / td, tz / td]; sp = o.speed || 1.35; }
      }
      if (dist < 3 && !mv) wantYaw = Math.atan2(dx, dz);
    } else {
      this.anim.action = o.idle || null;
      wantYaw = dist < 6 && !o.idle ? Math.atan2(dx, dz) : this.baseYaw;
    }
    if (mv) wantYaw = Math.atan2(mv[0], mv[1]);
    if (wantYaw !== null) this.yaw += angleDiff(this.yaw, wantYaw) * Math.min(1, dt * 5);
    const k = 1 - Math.exp(-dt * 6);
    this.vel.x += ((mv ? mv[0] * sp : 0) - this.vel.x) * k; this.vel.z += ((mv ? mv[1] * sp : 0) - this.vel.z) * k;
    const ox = this.pos.x, oz = this.pos.z;
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
    if (dist < 0.9 && dist > 1e-3) { this.pos.x -= dx / dist * (0.9 - dist); this.pos.z -= dz / dist * (0.9 - dist); }
    g.colliders.resolve(this.pos, 0.35, 1.8);
    if (mv && Math.hypot(this.pos.x - ox, this.pos.z - oz) < sp * dt * 0.3) this.stuck = (this.stuck || 0) + dt;
    this.pos.y = g.groundAt(this.pos.x, this.pos.z, this.pos.y + 0.3);
    this.root.position.copy(this.pos); this.root.rotation.y = this.yaw;
    this.anim.speed = Math.hypot(this.vel.x, this.vel.z);
    // head tracks the knight
    if (dist < 7) { const rel = angleDiff(this.yaw, Math.atan2(dx, dz)); this.anim.look = clamp(rel, -1.0, 1.0); } else this.anim.look = 0;
    if (!far) this.model.update(dt, this.anim);
    // ambient barks
    this.barkCd -= dt;
    if (this.barkCd < 0 && dist < 7 && o.barks && !g.hud.modal) {
      this.barkCd = rnd(12, 22);
      g.hud.bubble(this, o.barks[Math.floor(Math.random() * o.barks.length)]);
    }
    return true;
  }
}

// ------------------------------------------------------------------ Animals
export class Animal {
  constructor(game, kind, x, z, home, radius) {
    this.g = game; this.kind = kind;
    this.model = new Quadruped(kind, game.mats.char);
    this.root = this.model.root;
    game.scene.add(this.root);
    this.pos = new THREE.Vector3(x, game.terrain.getHeight(x, z), z);
    this.home = home; this.radius = radius;
    this.yaw = Math.random() * PI * 2;
    this.vel = new THREE.Vector3();
    this.target = null; this.waitT = rnd(0, 4);
    this.anim = { speed: 0, action: null, at: 0 };
    this.flee = 0; this.soundCd = rnd(4, 20);
    this.hop = 0;
  }
  update(dt, far) {
    const g = this.g, P = g.player;
    const dx = P.pos.x - this.pos.x, dz = P.pos.z - this.pos.z, dist = Math.hypot(dx, dz);
    let mv = null, sp = 0;
    const chick = this.kind === 'chicken';
    if (dist < (chick ? 3.2 : 4) && (P.hspeed > 3 || P.action)) this.flee = chick ? 1.5 : 2;
    if (this.flee > 0) {
      this.flee -= dt;
      const a = Math.atan2(-dx, -dz) + Math.sin(g.time * 3 + this.home.x) * 0.6;
      mv = [Math.sin(a), Math.cos(a)]; sp = chick ? 3.4 : 3.2;
      this.anim.action = null;
      if (chick) this.hop = Math.max(this.hop, Math.abs(Math.sin(g.time * 18)) * 0.12);
    } else {
      if (!this.target) {
        this.waitT -= dt;
        this.anim.action = this.kind === 'sheep' ? 'graze' : 'peck';
        if (this.waitT < 0) { const a = Math.random() * PI * 2, r = Math.random() * this.radius; this.target = new THREE.Vector3(this.home.x + Math.cos(a) * r, 0, this.home.z + Math.sin(a) * r); this.anim.action = null; }
      } else {
        const tx = this.target.x - this.pos.x, tz = this.target.z - this.pos.z, td = Math.hypot(tx, tz);
        if (td < 0.4) { this.target = null; this.waitT = rnd(2, 8); }
        else { mv = [tx / td, tz / td]; sp = chick ? 0.9 : 0.7; }
      }
    }
    // keep inside home radius (sheep fold)
    const hx = this.pos.x - this.home.x, hz = this.pos.z - this.home.z, hd = Math.hypot(hx, hz);
    if (hd > this.radius && mv) { mv[0] -= hx / hd; mv[1] -= hz / hd; const l = Math.hypot(mv[0], mv[1]) || 1; mv[0] /= l; mv[1] /= l; }
    if (mv) this.yaw += angleDiff(this.yaw, Math.atan2(mv[0], mv[1])) * Math.min(1, dt * 6);
    const k = 1 - Math.exp(-dt * 5);
    this.vel.x += ((mv ? mv[0] * sp : 0) - this.vel.x) * k; this.vel.z += ((mv ? mv[1] * sp : 0) - this.vel.z) * k;
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
    g.colliders.resolve(this.pos, chick ? 0.15 : 0.4, 1);
    this.hop *= Math.exp(-dt * 10);
    this.pos.y = g.groundAt(this.pos.x, this.pos.z, this.pos.y + 0.3);
    this.root.position.set(this.pos.x, this.pos.y + this.hop, this.pos.z); this.root.rotation.y = this.yaw;
    this.anim.speed = Math.hypot(this.vel.x, this.vel.z);
    if (!far) this.model.update(dt, this.anim);
    this.soundCd -= dt;
    if (this.soundCd < 0) { this.soundCd = rnd(6, 22); if (dist < 30) g.audio.play(this.kind === 'sheep' ? 'baa' : 'cluck', 0.6, this.pos); }
    return true;
  }
}

// ------------------------------------------------------------------ Arrows
export function arrowMesh(mats) {
  const b = CB();
  b.box(C.WOOD, 0.015, 0.015, 0.75, M(0, 0, 0));
  b.box(C.PLATE, 0.03, 0.025, 0.07, M(0, 0, 0.4));
  b.box(C.LINEN, 0.002, 0.05, 0.12, M(0, 0.015, -0.32));
  b.box(C.LINEN, 0.05, 0.002, 0.12, M(0, 0, -0.32));
  const m = new THREE.Mesh(b.geometry(), mats.char);
  m.castShadow = true;
  return m;
}
