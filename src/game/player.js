// The knight: first-person movement, stamina, and the melee combat state
// machine (3-hit combo, charged heavy, block/parry, shield bash, dodge, flask).
import * as THREE from 'three';
import { clamp, lerp, angleDiff } from '../core/math.js';
import { SWORDS, SHIELDS, ARMORS } from '../entities/models.js';

const DUR = { a1: 0.5, a2: 0.48, a3: 0.6, heavy: 0.78, bash: 0.5, parry: 0.42, drink: 1.25, dodge: 0.36, stagger: 0.7 };
const HIT_AT = { a1: 0.46, a2: 0.45, a3: 0.5, heavy: 0.2, bash: 0.3 };

export class Player {
  constructor(game) {
    this.g = game;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0;
    this.grounded = true;
    this.eye = 1.62;
    this.radius = 0.38;
    this.hp = 100; this.stamina = 100;
    this.action = null; this.at = 0; this.actionTime = 0;
    this.combo = 0; this.comboTimer = 0; this.queued = null;
    this.pressT = 0; this.pressing = false; this.charge = 0;
    this.blockTime = 0; this.blocking = false;
    this.invuln = 0; this.hurt = 0; this.staminaDelay = 0;
    this.trauma = 0; this.fovKick = 0; this.roll = 0;
    this.bob = 0; this.stepDist = 0;
    this.dodgeDir = new THREE.Vector3();
    this.inWater = 0; this.swimming = false;
    this.dead = false;
    this.healOverTime = 0;
    this.lastSafe = new THREE.Vector3();
    this.surface = 'grass';
    this.hitDone = false;
    this.camPos = new THREE.Vector3();
    this.fallV = 0;
  }

  get s() { return this.g.state; }
  get stats() {
    const s = this.s, p = s.perks;
    const sw = SWORDS[s.sword], sh = SHIELDS[s.shield], ar = ARMORS[s.armor];
    return {
      dmg: sw.dmg * (1 + 0.12 * (p.might || 0)) * (1 + (s.level - 1) * 0.03),
      heavyMul: 2.1 + 0.35 * (p.cleave || 0),
      block: sh.block, def: ar.def + 0.05 * (p.bulwark || 0),
      maxHp: 100 + (s.level - 1) * 8 + s.sunstones.length * 10 + 25 * (p.vigor || 0),
      maxSt: 100 + 20 * (p.endurance || 0),
      stRegen: 34 * (1 + 0.25 * (p.endurance || 0)),
      crit: 0.06 + 0.07 * (p.precision || 0),
      lifesteal: 0.04 * (p.leech || 0),
      parryWin: 0.2 + 0.07 * (p.riposte || 0),
      potionHeal: 0.5 + 0.15 * (p.alchemy || 0),
      speed: 1 + 0.06 * (p.fleet || 0),
    };
  }

  spawn(x, z, yaw) {
    const y = this.groundAt(x, z, 999).y;
    this.pos.set(x, y, z); this.vel.set(0, 0, 0); this.yaw = yaw; this.pitch = -0.05;
    this.lastSafe.copy(this.pos);
    this.dead = false; this.action = null;
  }

  groundAt(x, z, feetY) {
    const g = this.g;
    let y = g.terrain.getHeight(x, z), surf = null;
    const p = g.colliders.platformAt(x, z, feetY, 0.65);
    if (p.y > y) { y = p.y; surf = p.surface; }
    return { y, surf };
  }

  forward(out = new THREE.Vector3()) { return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); }

  startAction(a) {
    this.action = a; this.at = 0; this.actionTime = 0; this.hitDone = false;
  }

  update(dt) {
    const g = this.g, inp = g.input, st = this.stats;
    if (this.dead) { this.updateDeath(dt); return; }
    // ---------------------------------------------------- look
    const sens = 0.0022 * inp.sens;
    this.lookDX = inp.mouseDX; this.lookDY = inp.mouseDY;
    this.yaw -= inp.mouseDX * sens;
    this.pitch -= inp.mouseDY * sens * (inp.invertY ? -1 : 1);
    this.pitch = clamp(this.pitch, -1.45, 1.45);

    // ---------------------------------------------------- actions
    if (this.action) {
      this.actionTime += dt;
      this.at = this.actionTime / (DUR[this.action] || 1);
      const hitAt = HIT_AT[this.action];
      if (hitAt !== undefined && !this.hitDone && this.at >= hitAt) { this.hitDone = true; g.playerStrike(this.action); }
      if (this.action === 'drink' && !this.hitDone && this.at > 0.55) { this.hitDone = true; this.healOverTime += this.stats.maxHp * st.potionHeal; g.audio.play('gulp'); g.fx.heal(); }
      if (this.at >= 1) {
        const was = this.action;
        this.action = null;
        if (this.queued && (was === 'a1' || was === 'a2' || was === 'a3')) { const q = this.queued; this.queued = null; this.tryAttack(q); }
      }
    }
    this.comboTimer -= dt;
    if (this.comboTimer < 0) this.combo = 0;

    // attack input: tap = combo swing, hold = charged heavy
    const canAct = !this.action || (this.action === 'a1' || this.action === 'a2' || this.action === 'a3') && this.at > 0.62;
    if (inp.hit('Mouse0')) {
      if (this.blocking && !this.action) { if (this.useStamina(18)) { this.startAction('bash'); g.audio.play('swing', 0.6); } }
      else { this.pressing = true; this.pressT = 0; }
    }
    if (this.pressing) {
      this.pressT += dt;
      if (!inp.attackHeld) {
        this.pressing = false;
        if (this.action === 'charge') {
          if (this.charge > 0.3 && this.useStamina(26)) { this.heavyPower = this.charge; this.startAction('heavy'); g.audio.play('heavySwing'); }
          else { this.action = null; this.tryAttack('light'); }
        } else if (canAct) this.tryAttack('light');
        else if (this.action && this.action.startsWith('a')) this.queued = 'light';
      } else if (this.pressT > 0.24 && !this.action && this.stamina > 10) {
        this.startAction('charge'); this.charge = 0; g.audio.play('charge');
      }
    }
    if (this.action === 'charge') { this.charge = Math.min(1, this.charge + dt * 1.4); this.actionTime = 0; this.at = 0; }

    // block / parry
    const wantBlock = inp.blockHeld && (!this.action || this.action === 'parry' || this.action === 'bash') && this.stamina > 0;
    if (wantBlock && !this.blocking) { this.blockTime = g.time; g.audio.play('shieldUp'); }
    this.blocking = wantBlock;

    // dodge
    if ((inp.hit('KeyQ') || inp.hit('AltLeft') || inp.hit('ControlLeft') || inp.hit('KeyC')) && (!this.action || canAct || this.action === 'charge') && this.grounded) {
      if (this.useStamina(22)) {
        const mx = inp.moveX, my = inp.moveY;
        const f = this.forward(), r = new THREE.Vector3(-f.z, 0, f.x);
        this.dodgeDir.set(0, 0, 0).addScaledVector(f, my || (mx ? 0 : -1)).addScaledVector(r, mx).normalize();
        this.startAction('dodge'); this.invuln = Math.max(this.invuln, 0.3);
        g.audio.play('dodge'); this.pressing = false;
      }
    }
    // flask
    if ((inp.hit('KeyR') || inp.hit('KeyF')) && !this.action) {
      if (this.s.potions > 0) { this.s.potions--; this.startAction('drink'); g.audio.play('cork'); g.hud.updateStats(); }
      else g.hud.toast('No healing draughts left — buy more from Odo the merchant', 'warn');
    }

    // ---------------------------------------------------- movement
    const f = this.forward(), r = new THREE.Vector3(-f.z, 0, f.x);
    const mx = inp.moveX, my = inp.moveY;
    const wish = new THREE.Vector3().addScaledVector(f, my).addScaledVector(r, mx);
    if (wish.lengthSq() > 1) wish.normalize();
    let speed = 4.5 * st.speed;
    const sprinting = inp.sprint && my > 0.3 && this.stamina > 1 && !this.blocking && (!this.action || this.action === 'dodge') && !this.swimming;
    if (sprinting) { speed = 7.8 * st.speed; this.stamina -= 13 * dt; this.staminaDelay = 0.6; }
    if (my < -0.1) speed *= 0.78;
    if (this.blocking) speed = 2.5;
    if (this.action === 'charge') speed = 2.4;
    if (this.action === 'drink') speed *= 0.5;
    if (this.action && this.action[0] === 'a') speed *= 0.55;
    if (this.action === 'heavy') speed *= 0.4;
    if (this.inWater > 0.35) speed *= this.swimming ? 0.55 : 0.68;
    this.sprinting = sprinting;

    const target = wish.multiplyScalar(speed);
    if (this.action === 'dodge') {
      const k = 1 - this.at;
      target.copy(this.dodgeDir).multiplyScalar(11 * k + 2);
    }
    if (this.action === 'heavy' && this.at < 0.25) target.addScaledVector(f, 4.5);
    if (this.action && this.action[0] === 'a' && this.at > 0.25 && this.at < 0.5) target.addScaledVector(f, this.g.nearestFoe(2.6, 4.2) ? 4.2 : 2.0);
    const accel = this.grounded ? (wish.lengthSq() > 0 ? 14 : 12) : 2.5;
    const k = 1 - Math.exp(-accel * dt);
    this.vel.x += (target.x - this.vel.x) * (this.action === 'dodge' ? 1 : k);
    this.vel.z += (target.z - this.vel.z) * (this.action === 'dodge' ? 1 : k);

    // jump & gravity
    if (inp.hit('Space') && this.grounded && !this.action && this.useStamina(8)) {
      this.vel.y = this.swimming ? 3.4 : 5.4; this.grounded = false; g.audio.play('jump');
    }
    this.vel.y -= 16 * dt;

    // horizontal move with slope limit
    const ox = this.pos.x, oz = this.pos.z;
    const nx = ox + this.vel.x * dt, nz = oz + this.vel.z * dt;
    const hOld = g.terrain.getHeight(ox, oz), hNew = g.terrain.getHeight(nx, nz);
    const dist = Math.hypot(nx - ox, nz - oz);
    const slope = dist > 1e-4 ? (hNew - hOld) / dist : 0;
    if (slope > 1.25 && hNew > this.pos.y + 0.2) {
      // too steep: slide along contour
      const n = g.terrain.getNormal(nx, nz);
      const vx = this.vel.x, vz = this.vel.z;
      const into = vx * n.x + vz * n.z;
      if (into < 0) { this.vel.x -= n.x * into * 1.1; this.vel.z -= n.z * into * 1.1; }
      this.pos.x += this.vel.x * dt * 0.5; this.pos.z += this.vel.z * dt * 0.5;
    } else { this.pos.x = nx; this.pos.z = nz; }
    // world boundary
    const R = 272, d = Math.hypot(this.pos.x * 0.95, this.pos.z);
    if (d > R) { this.pos.x *= R / d; this.pos.z *= R / d; }
    g.colliders.resolve(this.pos, this.radius, 1.8);
    g.blockers(this.pos, this.radius);

    // vertical
    this.pos.y += this.vel.y * dt;
    const gr = this.groundAt(this.pos.x, this.pos.z, this.pos.y);
    const water = g.terrain.waterAt(this.pos.x, this.pos.z);
    this.inWater = Math.max(0, water - gr.y);
    this.swimming = this.inWater > 1.35;
    let floor = gr.y;
    if (this.swimming) floor = water - 1.3;
    if (this.pos.y <= floor) {
      if (!this.grounded) {
        const impact = -this.vel.y;
        if (impact > 4) { g.vm.land(impact); g.audio.play('land', clamp(impact / 10, 0.3, 1)); this.trauma = Math.max(this.trauma, clamp((impact - 6) / 12, 0, 0.5)); }
        if (impact > 13 && !this.swimming) this.damage(Math.round((impact - 13) * 9), null, 'fall');
      }
      this.pos.y = floor; this.vel.y = Math.max(0, this.vel.y); this.grounded = true;
    } else if (this.pos.y > floor + 0.08 && this.vel.y < 0 && this.grounded && this.pos.y - floor < 0.5) {
      // stick to slopes / stairs going down
      this.pos.y = floor;
    } else if (this.pos.y > floor + 0.08) this.grounded = false;
    this.surface = this.swimming || this.inWater > 0.1 ? 'water' : (gr.surf || g.surfaceAt(this.pos.x, this.pos.z));
    if (this.grounded && !this.swimming && this.inWater < 0.2) this.lastSafe.copy(this.pos);

    // footsteps
    const hs = Math.hypot(this.vel.x, this.vel.z);
    if (this.grounded && hs > 0.5) {
      this.stepDist += hs * dt;
      const stride = sprinting ? 2.3 : 1.75;
      if (this.stepDist > stride) { this.stepDist = 0; g.audio.step(this.surface, sprinting ? 1 : 0.7); if (this.inWater > 0.1) g.fx.splash(this.pos.x, this.pos.y + this.inWater, this.pos.z, 4); }
    }
    this.hspeed = hs;

    // stamina
    this.staminaDelay -= dt;
    if (this.staminaDelay <= 0 && !this.sprinting) {
      const rate = st.stRegen * (this.blocking ? 0.35 : 1) * (this.action ? 0.5 : 1);
      this.stamina = Math.min(st.maxSt, this.stamina + rate * dt);
    }
    if (this.stamina < 0) this.stamina = 0;
    // healing over time from the flask
    if (this.healOverTime > 0) {
      const h = Math.min(this.healOverTime, st.maxHp * 0.4 * dt);
      this.healOverTime -= h; this.hp = Math.min(st.maxHp, this.hp + h);
    }
    // regen out of combat
    if (!g.inCombat && this.hp < st.maxHp) this.hp = Math.min(st.maxHp, this.hp + st.maxHp * 0.012 * dt);
    this.invuln -= dt;
    this.hurt = Math.max(0, this.hurt - dt * 2.5);
  }

  useStamina(n) {
    if (this.stamina <= 0.5) { this.g.hud.flashStamina(); return false; }
    this.stamina -= n; this.staminaDelay = 0.7;
    if (this.stamina < 0) this.stamina = 0;
    return true;
  }

  tryAttack() {
    if (!this.useStamina(11)) return;
    const seq = ['a1', 'a2', 'a3'];
    const a = seq[this.combo % 3];
    this.combo = (this.combo + 1) % 3;
    this.comboTimer = 0.95;
    this.startAction(a);
    this.g.audio.play('swing', a === 'a3' ? 1.1 : 1);
  }

  // Returns 'dodged' | 'parried' | 'blocked' | 'hit'
  takeHit(dmg, from, kind = 'melee', attacker = null) {
    const g = this.g;
    if (this.dead) return 'hit';
    if (this.invuln > 0 && this.action === 'dodge') { g.hud.floatText('DODGE', this.pos.x, this.pos.y + 1.5, this.pos.z, 'dodge'); return 'dodged'; }
    if (this.invuln > 0.0 && kind !== 'boss') return 'dodged';
    let facing = true;
    if (from) {
      const ang = Math.atan2(-(from.x - this.pos.x), -(from.z - this.pos.z));
      facing = Math.abs(angleDiff(this.yaw, ang)) < 1.25;
    }
    const st = this.stats;
    if (this.blocking && facing) {
      const since = g.time - this.blockTime;
      if (since < st.parryWin && kind !== 'unblockable') {
        this.startAction('parry');
        g.onParry(attacker);
        return 'parried';
      }
      if (kind !== 'unblockable') {
        const through = dmg * (1 - st.block);
        this.stamina -= dmg * 1.2 * (1.1 - st.block);
        g.audio.play('block'); g.fx.sparks(this.pos.x - Math.sin(this.yaw) * 0.7, this.pos.y + 1.3, this.pos.z - Math.cos(this.yaw) * 0.7, 12);
        this.trauma = Math.max(this.trauma, 0.25);
        if (this.stamina <= 0) {
          this.stamina = 0; this.blocking = false; this.startAction('stagger'); g.hud.toast('Guard broken!', 'warn');
          this.damage(through + dmg * 0.4, from, kind);
        } else if (through > 0.5) this.damage(through, from, kind, true);
        return 'blocked';
      }
    }
    this.damage(dmg, from, kind);
    return 'hit';
  }

  damage(dmg, from, kind, soft = false) {
    const g = this.g, st = this.stats;
    if (this.dead) return;
    const d = kind === 'fall' ? dmg : dmg * (1 - st.def);
    this.hp -= d;
    this.invuln = soft ? 0.1 : 0.35;
    this.hurt = soft ? 0.3 : 1;
    this.trauma = Math.max(this.trauma, soft ? 0.2 : 0.55);
    g.pipeline.params.damage = Math.min(1, g.pipeline.params.damage + (soft ? 0.25 : 0.7));
    if (!soft) g.audio.play('hurt');
    if (from && !soft) {
      const dx = this.pos.x - from.x, dz = this.pos.z - from.z, l = Math.hypot(dx, dz) || 1;
      this.vel.x += dx / l * 4; this.vel.z += dz / l * 4;
      if (this.action === 'charge' || this.action === 'drink') { this.action = null; this.pressing = false; }
    }
    g.hud.updateStats();
    if (this.hp <= 0) { this.hp = 0; this.die(); }
  }

  die() {
    this.dead = true; this.deathT = 0; this.action = null; this.blocking = false;
    this.g.onPlayerDeath();
  }
  updateDeath(dt) {
    this.deathT += dt;
    this.vel.set(0, 0, 0);
    this.pitch = lerp(this.pitch, 0.4, dt * 2);
  }

  // Camera transform with bob, shake, sprint FOV kick and strafe roll.
  updateCamera(cam, dt) {
    const hs = this.hspeed || 0;
    this.bob += dt * (this.grounded ? hs * 1.55 : 0);
    const bobAmt = this.grounded ? clamp(hs / 6, 0, 1.3) : 0;
    const by = Math.abs(Math.sin(this.bob)) * 0.055 * bobAmt, bx = Math.cos(this.bob) * 0.03 * bobAmt;
    let eye = this.eye;
    if (this.dead) eye = lerp(this.eye, 0.35, clamp(this.deathT / 1.2, 0, 1));
    if (this.action === 'dodge') eye -= Math.sin(this.at * Math.PI) * 0.35;
    const f = this.forward(), r = new THREE.Vector3(-f.z, 0, f.x);
    this.camPos.set(this.pos.x, this.pos.y + eye + by, this.pos.z).addScaledVector(r, bx);
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    const sh = this.trauma * this.trauma;
    const t = this.g.time * 31;
    const shx = (Math.sin(t * 1.3) + Math.sin(t * 2.9)) * 0.5 * sh * 0.06, shy = (Math.sin(t * 1.7 + 2) + Math.sin(t * 3.3)) * 0.5 * sh * 0.06, shr = Math.sin(t * 2.1 + 5) * sh * 0.05;
    cam.position.copy(this.camPos);
    const strafe = this.g.input.moveX;
    this.roll = lerp(this.roll, -strafe * 0.018 + (this.action === 'a1' ? -0.03 : this.action === 'a2' ? 0.03 : 0) * Math.sin(this.at * Math.PI), 1 - Math.exp(-dt * 8));
    const deathRoll = this.dead ? clamp(this.deathT / 1.2, 0, 1) * 0.9 : 0;
    cam.rotation.set(this.pitch + shy, this.yaw + shx, this.roll + shr + deathRoll, 'YXZ');
    const fovT = 72 + (this.sprinting ? 7 : 0) + (this.action === 'heavy' && this.at < 0.3 ? 5 : 0) - (this.action === 'charge' ? this.charge * 4 : 0);
    this.fovKick = lerp(this.fovKick, fovT, 1 - Math.exp(-dt * 6));
    if (Math.abs(cam.fov - this.fovKick) > 0.01) { cam.fov = this.fovKick; cam.updateProjectionMatrix(); }
  }

  vmState() {
    return {
      speed: this.hspeed || 0, sprint: this.sprinting, grounded: this.grounded,
      block: this.blocking, action: this.action === 'dodge' || this.action === 'stagger' ? null : this.action, at: this.at, charge: this.charge,
      lookDX: this.lookDX, lookDY: this.lookDY, hurt: this.hurt,
    };
  }
}
