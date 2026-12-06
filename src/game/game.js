// Game orchestrator: builds the vale, runs the simulation loop, resolves
// combat, drives the story, spawners, saves, ads and the soundtrack.
import * as THREE from 'three';
import { buildTextures } from '../render/textures.js';
import { makeMaterials } from '../render/materials.js';
import { PixelPipeline } from '../render/pipeline.js';
import { DayNight } from '../render/sky.js';
import { U } from '../render/shared.js';
import { Terrain } from '../world/terrain.js';
import { buildWater } from '../world/water.js';
import { Vegetation, GrassField } from '../world/vegetation.js';
import { Colliders } from '../world/colliders.js';
import { PLACES, riverX, riverWidth } from '../world/layout.js';
import { planWorld, buildWorld } from '../world/world.js';
import { Architect } from '../world/buildings.js';
import { Viewmodel } from '../entities/viewmodel.js';
import { SWORDS } from '../entities/models.js';
import { Player } from './player.js';
import { Enemy, NPC, Animal } from './actors.js';
import { Props } from './props.js';
import { Tutorial } from './tutorial.js';
import { Input } from './input.js';
import { FX } from '../fx/particles.js';
import { Audio } from '../audio/audio.js';
import { HUD } from '../ui/hud.js';
import { openSmith, openMerchant, openPerks, openMap, openPause, openDeath, openEnding } from '../ui/menus.js';
import { STEPS, PLACE_INFO, BOUNTIES, NPC_BARKS } from './story.js';
import { clamp, angleDiff } from '../core/math.js';

const PI = Math.PI;
const SAVE_KEY = 'kom_save_v1', SET_KEY = 'kom_settings_v1';
const rnd = (a, b) => a + Math.random() * (b - a);
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

function defaultState() {
  return {
    v: 1, level: 1, xp: 0, gold: 20, potions: 3, maxPotions: 3, sword: 0, shield: 0, armor: 0,
    perks: {}, pendingPerks: 0, step: 0, stepProg: 0, sunstones: [], chests: [], beacons: [false, false, false],
    discovered: [], bounty: null, bountiesDone: 0, kills: 0, sunfire: false, bossDead: false, chiefDead: false,
    time: 0.69, day: 1, pos: null, yaw: -0.95, hints: [], ngPlus: false, stoneMap: false, chestMap: false, raidDay: 0, campKills: 0,
  };
}

export class Game {
  constructor(platform) {
    this.platform = platform;
    this.U = U;
    this.time = 0;
    this.paused = false; this.adPause = false; this.started = false;
    this.hitstop = 0; this.slowmo = 0; this.slowmoScale = 1;
    this.tokens = new Set();
    this.inCombat = false; this.combatT = 0;
    this.settings = Object.assign({ master: 0.8, music: 0.55, sfx: 0.9, sens: 1, pixel: 3, quality: 'high', invertY: false }, this._load(SET_KEY) || {});
  }

  _load(key) { try { const s = this.platform.getItem(key); return s ? JSON.parse(s) : null; } catch (e) { return null; } }

  async load(progress) {
    const container = document.getElementById('game');
    const renderer = (this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false }));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.BasicShadowMap;
    container.appendChild(renderer.domElement);
    this.scene = new THREE.Scene();
    this.vmScene = new THREE.Scene();
    this._qInv = new THREE.Quaternion();
    this.camera = new THREE.PerspectiveCamera(72, 1, 0.1, 2400);
    this.vmCamera = new THREE.PerspectiveCamera(66, 1, 0.01, 10);
    this.pipeline = new PixelPipeline(renderer);
    this.pipeline.params.fade = 1;
    this.day = new DayNight(this.scene, this.vmScene);
    const saved = this._load(SAVE_KEY);
    this.state = Object.assign(defaultState(), saved || {});
    this.isNew = !saved;
    progress(0.08, 'Grinding pigments…'); await nextFrame();
    this.tex = buildTextures();
    this.mats = makeMaterials(this.tex);
    progress(0.22, 'Raising the hills…'); await nextFrame();
    this.plan = planWorld();
    this.terrain = new Terrain();
    this.terrain.generate();
    this.terrain.buildMeshes(this.scene, this.tex);
    buildWater(this.scene, this.terrain);
    progress(0.42, 'Building Merrowdale…'); await nextFrame();
    this.colliders = new Colliders();
    this.arch = new Architect(this.terrain, this.colliders);
    this.worldInfo = buildWorld(this.plan, this.arch, this.terrain, this.colliders);
    this.arch.finalize(this.scene, this.mats);
    progress(0.6, 'Planting the forests…'); await nextFrame();
    this.veg = new Vegetation(this.scene, this.terrain, this.colliders, this.mats);
    this.veg.plant();
    this.grass = new GrassField(this.scene, this.terrain, this.tex);
    progress(0.76, 'Waking the townsfolk…'); await nextFrame();
    const device = this.platform.deviceType();
    this.input = new Input(renderer.domElement, document.getElementById('ui'), device ? device !== 'desktop' : null);
    if (this.input.touch) document.body.classList.add('touchmode');
    this.audio = new Audio();
    this.fx = new FX(this);
    this.hud = new HUD(this, document.getElementById('ui'));
    this.player = new Player(this);
    this.vm = new Viewmodel(this.vmScene, this.mats);
    this.props = new Props(this);
    this.tutorial = new Tutorial(this);
    this.actors = { enemies: [], npcs: [], animals: [] };
    this.spawnNPCs();
    this.spawnAnimals();
    this.setupSpawners();
    this.windmills = this.arch.anim;
    progress(0.9, 'Lighting the lanterns…'); await nextFrame();
    // restore
    const S = this.state;
    this.hud.shownHints = new Set(S.hints || []);
    this.day.time = S.time ?? 0.69; this.day.dayCount = S.day || 1;
    if (S.pos) this.player.spawn(S.pos[0], S.pos[2], S.yaw ?? 0);
    else this.player.spawn(PLACES.spawn.x, PLACES.spawn.z, -0.95);
    this.player.hp = this.player.stats.maxHp; this.player.stamina = this.player.stats.maxSt;
    this.equipChanged();
    this.applySettings();
    window.addEventListener('resize', () => this.resize());
    this.resize();
    // compile shaders up front with a first render
    this.player.updateCamera(this.camera, 0.016);
    this.day.update(0, this.player.pos, this.pipeline);
    this.veg.updateLOD(this.camera.position, true);
    this.grass.update(this.camera.position);
    this.pipeline.render(this.scene, this.camera, this.vmScene, this.vmCamera);
    this.input.onLockChange = (locked) => {
      if (!locked && this.started && !this.hud.modal && !this.player.dead && !this.input.touch) openPause(this);
      if (locked) this.audio.init();
    };
    progress(1, 'Ready');
  }

  // ------------------------------------------------------------------ setup
  spawnNPCs() {
    const P = PLACES.plaza, sp = this.arch.spots;
    const stallA = 0.85;
    const mx = P.x + Math.cos(stallA) * 10.4, mz = P.z + Math.sin(stallA) * 10.4;
    const smithSpot = sp.smith || { x: 24, z: 22, rot: 0 };
    const anvil = this.arch.toWorld({ x: 22, z: 19, rot: PI }, 6.1, 0.7);
    const bx = riverX(9.3) - riverWidth(9.3) / 2 - 6;
    const ring = (r) => [0, 1, 2, 3, 4, 5].map((i) => [P.x + Math.cos(i * PI / 3 + 0.4) * r, P.z + Math.sin(i * PI / 3 + 0.4) * r]);
    const roadsP = [[[14, 8], [28, 9], [14, 8]], [[-12, -20], [-16, -40], [-12, -20]], [[-36, 22], [-58, 39], [-36, 22]], [[-14, 40], [-22, 64], [-14, 40]], [[-40, -6], [-62, -18], [-40, -6]]];
    const defs = [
      { id: 'reeve', name: 'Reeve Aldric', outfit: 'reeve', x: P.x + 5.6, z: P.z + 0.6, talk: true, barks: ['The vale needs you, ser.', 'Speak to me when you are ready.'] },
      { id: 'smith', name: 'Holt the Smith', outfit: 'smith', x: smithSpot.x, z: smithSpot.z, rot: Math.atan2(anvil[0] - smithSpot.x, anvil[1] - smithSpot.z), idle: 'hammer', talk: true },
      { id: 'merchant', name: 'Odo the Merchant', outfit: 'merchant', x: mx, z: mz, rot: Math.atan2(P.x - mx, P.z - mz), talk: true, barks: ['Draughts! Fresh draughts!', 'Charts of the vale, cheap!', 'Step closer, ser knight!'] },
      { id: 'priest', name: 'Father Wendel', outfit: 'priest', x: sp.priest ? sp.priest.x : -24, z: sp.priest ? sp.priest.z : -38, talk: true, barks: ['The Sun watches over us still.', 'Peace be with you, child.'] },
      { id: 'guard', name: 'Sergeant Bram', outfit: 'guard', x: bx, z: 12.5, rot: PI / 2, barks: NPC_BARKS.guard, brave: true },
      { id: 'guard2', name: 'Watchman Edric', outfit: 'guard', x: PLACES.watchtower.x + 3.5, z: PLACES.watchtower.z + 3.5, rot: 0.6, barks: NPC_BARKS.guard, brave: true },
      { id: 'tavern', name: 'Greta', outfit: 'woman', x: sp.tavern ? sp.tavern.x : 6, z: sp.tavern ? sp.tavern.z : -8, barks: NPC_BARKS.tavern },
      { id: 'farmW', name: 'Farmer Wat', outfit: 'farmer', x: -76, z: 18, wander: 7, barks: NPC_BARKS.farmer },
      { id: 'farmE', name: 'Farmer Hobb', outfit: 'farmer', x: 98, z: -54, wander: 7, barks: NPC_BARKS.farmer },
      { id: 'fisher', name: 'Old Fenn', outfit: 'villager', x: 22, z: 186, rot: 2.0, barks: NPC_BARKS.fisher },
      { id: 'pip', name: 'Pip', outfit: 'villager', scale: 0.64, x: P.x - 4, z: P.z + 5, wander: 13, speed: 2.6, barks: NPC_BARKS.kid },
    ];
    const names = [['Mara', 'woman'], ['Tobin', 'villager'], ['Elsa', 'woman'], ['Gil', 'villager'], ['Wenna', 'woman'], ['Rook', 'villager'], ['Ansel', 'villager']];
    names.forEach(([n, o], i) => {
      const path = ring(6.5 + (i % 2) * 1.5).concat(roadsP[i % roadsP.length]);
      const s = path[i % path.length];
      defs.push({ id: 'v' + i, name: n, outfit: o, x: s[0], z: s[1], wander: 10, path: i % 3 === 0 ? null : path, barks: NPC_BARKS[o === 'woman' ? 'woman' : 'villager'], homeDoor: true });
    });
    const houseSpots = Object.entries(sp).filter(([k]) => k.startsWith('house')).map(([, v]) => v);
    for (const d of defs) {
      if (d.homeDoor && houseSpots.length) { let best = null, bd = 1e9; for (const h of houseSpots) { const dd = Math.hypot(h.x - d.x, h.z - d.z); if (dd < bd) { bd = dd; best = h; } } d.homeDoor = best; }
      const n = new NPC(this, d);
      this.actors.npcs.push(n);
    }
  }

  spawnAnimals() {
    const Me = PLACES.meadow;
    for (let i = 0; i < 9; i++) { const a = Math.random() * PI * 2, r = Math.random() * 8; this.actors.animals.push(new Animal(this, 'sheep', Me.x + Math.cos(a) * r, Me.z + Math.sin(a) * r, { x: Me.x, z: Me.z }, 8.5)); }
    const coops = [[-70, 13], [-84, 20], [98, -58], [-20, 18], [6, -10], [-30, -4]];
    coops.forEach(([x, z], k) => { for (let i = 0; i < 3; i++) this.actors.animals.push(new Animal(this, 'chicken', x + rnd(-2, 2), z + rnd(-2, 2), { x, z }, 5)); });
  }

  setupSpawners() {
    const S = () => this.state;
    this.spawners = [
      { id: 'millhill', x: -112, z: -82, r: 22, types: ['wolf'], n: 4, respawn: 70 },
      { id: 'eastwood', x: 138, z: -12, r: 24, types: ['wolf'], n: 3, respawn: 90 },
      { id: 'lakeside', x: 48, z: 238, r: 22, types: ['wolf'], n: 3, respawn: 100 },
      { id: 'westwood', x: -205, z: 40, r: 24, types: ['wolf'], n: 3, respawn: 100 },
      { id: 'southwood', x: -128, z: 205, r: 22, types: ['wolf'], n: 2, respawn: 110 },
      { id: 'northwood', x: 70, z: -170, r: 24, types: ['wolf', 'wolf', 'bandit'], n: 3, respawn: 110 },
      { id: 'quarry', x: -190, z: -46, r: 14, types: ['bandit', 'archer', 'cutthroat', 'bandit'], n: 4, respawn: 140 },
      { id: 'camp', x: 150, z: -96, r: 14, types: ['bandit', 'cutthroat', 'archer', 'bandit', 'cutthroat', 'archer', 'bandit'], n: 7, respawn: 9999, onKill: () => { S().campKills++; } },
      { id: 'ruinsNight', x: 172, z: 96, r: 16, types: ['skeleton'], n: 3, respawn: 60, cond: () => this.day.isNight },
      { id: 'graveNight', x: -28, z: -60, r: 8, types: ['skeleton'], n: 2, respawn: 90, cond: () => this.day.isNight && S().step >= 3 },
      { id: 'castle', x: -30, z: -200, r: 13, types: ['skeleton', 'knight', 'skeleton', 'skeleton', 'knight', 'skeleton'], n: 6, respawn: 240, cond: () => S().step >= 10 && !S().bossDead },
      { id: 'castleOut', x: -30, z: -160, r: 18, types: ['skeleton', 'skeleton'], n: 2, respawn: 120 },
    ];
    for (const s of this.spawners) { s.list = []; s.timer = 0; s.populated = false; }
    if (this.state.chiefDead) this.spawners.find((s) => s.id === 'camp').respawn = 240;
    this.spawnerT = 0;
  }

  // ------------------------------------------------------------------ helpers
  groundAt(x, z, y) {
    let h = this.terrain.getHeight(x, z);
    const p = this.colliders.platformAt(x, z, y, 0.65);
    if (p.y > h) h = p.y;
    return h;
  }
  surfaceAt(x, z) {
    const s = this.terrain.splatAt(x, z);
    if (s.cobble > 0.45) return 'stone';
    if (s.dirt > 0.45 || s.field > 0.5 || s.sand > 0.5) return 'dirt';
    return 'grass';
  }
  blockers() { /* dynamic blockers are registered with the collider set */ }
  // nearest living foe in front of the knight between min and max distance (for attack lunges)
  nearestFoe(min, max) {
    const P = this.player;
    for (const e of this.actors.enemies) {
      if (e.dead) continue;
      const dx = e.pos.x - P.pos.x, dz = e.pos.z - P.pos.z, d = Math.hypot(dx, dz) - e.radius;
      if (d > min && d < max && Math.abs(angleDiff(P.yaw, Math.atan2(-dx, -dz))) < 0.7) return e;
    }
    return null;
  }
  npcPos(id) { const n = this.actors.npcs.find((n) => n.id === id); return n ? n.pos : null; }
  nearestStone() {
    let best = null, bd = 1e9; const P = this.player.pos;
    for (const s of this.props.stones) if (s.m.visible) { const d = Math.hypot(s.it.x - P.x, s.it.z - P.z); if (d < bd) { bd = d; best = { x: s.it.x, y: s.it.y, z: s.it.z }; } }
    return best;
  }
  questTarget() { const st = STEPS[this.state.step]; return st && st.target ? st.target(this) : null; }
  xpFor(l) { return 90 + (l - 1) * 55 + (l - 1) * (l - 1) * 9; }

  compassMarkers() {
    const out = [], S = this.state, P = this.player.pos;
    const t = this.questTarget();
    if (t) out.push({ id: 'quest', x: t.x, z: t.z, icon: '◆', cls: 'quest' });
    if (S.bounty && S.bounty.target) out.push({ id: 'bounty', x: S.bounty.target.x, z: S.bounty.target.z, icon: '✦', showDist: true });
    for (const info of PLACE_INFO) {
      const p = PLACES[info.key];
      if (!S.discovered.includes(info.key) && Math.hypot(p.x - P.x, p.z - P.z) > 160) continue;
      out.push({ id: 'pl_' + info.key, x: p.x, z: p.z, icon: info.icon });
    }
    if (S.stoneMap || S.step >= 8) for (const s of this.props.stones) if (s.m.visible && (S.stoneMap || Math.hypot(s.it.x - P.x, s.it.z - P.z) < 70)) out.push({ id: 'st' + s.it.idx, x: s.it.x, z: s.it.z, icon: '<span style="color:#9ae0ff">✦</span>', showDist: true });
    if (S.chestMap) for (const c of this.props.chests) if (!c.it.done) out.push({ id: 'ch' + c.it.idx, x: c.it.x, z: c.it.z, icon: '<span style="color:#e8b84a">▣</span>' });
    for (const e of this.actors.enemies) if (!e.dead && (e.state === 'chase' || e.state === 'attack') && e.distTo(P) < 40) out.push({ id: 'en' + e.uid, x: e.pos.x, z: e.pos.z, icon: '●', cls: 'enemy' });
    return out;
  }

  // ------------------------------------------------------------------ enemies
  spawnEnemy(type, x, z, opts = {}) {
    const e = new Enemy(this, type, x, z, opts);
    e.uid = (this._uid = (this._uid || 0) + 1);
    this.actors.enemies.push(e);
    return e;
  }
  removeEnemy(e) { e.dispose(); e.removed = true; this.tokens.delete(e); }
  requestToken(e) {
    if (e.hasToken) return true;
    if (e.boss) { e.hasToken = true; return true; }
    for (const t of this.tokens) if (t.dead || t.removed || !t.hasToken) this.tokens.delete(t);
    if (this.tokens.size < 2) { this.tokens.add(e); e.hasToken = true; return true; }
    return false;
  }
  releaseToken(e) { this.tokens.delete(e); }

  updateSpawners(dt) {
    this.spawnerT -= dt;
    if (this.spawnerT > 0) return;
    this.spawnerT = 0.5;
    const P = this.player.pos;
    for (const sp of this.spawners) {
      sp.list = sp.list.filter((e) => !e.removed);
      const d = Math.hypot(sp.x - P.x, sp.z - P.z);
      const active = sp.cond ? sp.cond() : true;
      if (d > 175 || !active) {
        for (const e of sp.list) if (!e.dead && (e.state === 'idle' || e.state === 'return') && e.distTo(P) > 60) this.removeEnemy(e);
        if (!active) sp.populated = false;
        continue;
      }
      if (d < 150) {
        const alive = sp.list.filter((e) => !e.dead).length;
        if (alive < sp.n) {
          sp.timer -= 0.5;
          const fill = !sp.populated;
          if (fill || sp.timer <= 0) {
            const count = fill ? (sp.id === 'camp' ? Math.max(0, sp.n - this.state.campKills) : sp.n - alive) : 1;
            for (let i = 0; i < count; i++) {
              let x, z, ok = false;
              for (let k = 0; k < 12 && !ok; k++) {
                const a = Math.random() * PI * 2, r = Math.random() * sp.r;
                x = sp.x + Math.cos(a) * r; z = sp.z + Math.sin(a) * r;
                ok = this.terrain.waterAt(x, z) === -Infinity && (fill || Math.hypot(x - P.x, z - P.z) > 28);
                if (ok) { const pos = { x, y: 0, z }; if (this.colliders.resolve(pos, 0.6, 1.8)) ok = false; }
              }
              if (!ok) continue;
              const type = sp.types[(sp.list.length + i) % sp.types.length];
              const e = this.spawnEnemy(type, x, z, { spawner: sp });
              sp.list.push(e);
            }
            sp.timer = sp.respawn;
          }
        }
        sp.populated = true;
      }
    }
    // Gorran the Red
    const S = this.state, camp = this.arch.spots.campChief;
    if (!S.chiefDead && camp && !this.chief && Math.hypot(camp.x - P.x, camp.z - P.z) < 110) {
      this.chief = this.spawnEnemy('chief', camp.x, camp.z, { persistent: true, yaw: 0.6, leash: 45 });
    }
    // The Hollow Warlord
    const arena = this.arch.spots.bossArena;
    if (S.step >= 10 && !S.bossDead && !this.warlord && arena && this.props.sealBroken && Math.hypot(arena.x - P.x, arena.z - P.z) < 24) {
      this.warlord = this.spawnEnemy('warlord', arena.x, arena.z - 6, { persistent: true, yaw: 0, leash: 999, aggro: 60, state: 'idle' });
      this.warlord.aggro();
      this.hud.showBanner('The Hollow Warlord', 'Last of the Fallen Wardens', true, 4.5);
      this.audio.play('bossRoar');
      this.player.trauma = 0.6;
    }
    // night raid on the village
    if (this.day.isNight && S.step >= 3 && S.raidDay !== this.day.dayCount && Math.hypot(PLACES.village.x - P.x, PLACES.village.z - P.z) < 90 && !this.raid) {
      S.raidDay = this.day.dayCount;
      this.raid = [];
      const spots = [[-28, -58], [-44, -60], [-60, 30], [30, 40], [-50, -20]];
      const n = 4 + Math.min(4, Math.floor(S.level / 3));
      for (let i = 0; i < n; i++) {
        const [x, z] = spots[i % spots.length];
        const e = this.spawnEnemy(i % 4 === 3 ? 'knight' : 'skeleton', x + rnd(-3, 3), z + rnd(-3, 3), { aggro: 120, leash: 200 });
        e.aggro(); this.raid.push(e);
      }
      this.hud.showBanner('The Dead Walk', 'Defend Merrowdale', false, 3.5);
      this.audio.play('bell', 1); setTimeout(() => this.audio.play('bell', 1), 1600);
    }
    if (this.raid && this.raid.every((e) => e.dead || e.removed)) {
      this.raid = null;
      this.hud.toast('The village is safe until the next nightfall. (+60 gold)', 'good');
      this.addGold(60, false); this.addXP(80);
    }
  }

  // ------------------------------------------------------------------ combat
  playerStrike(kind) {
    const P = this.player, st = P.stats, S = this.state;
    let reach = 2.75 + (SWORDS[S.sword].len - 0.78) * 0.9, arc = 1.15, mult = 1, maxHits = 2;
    if (kind === 'a3') mult = 1.35;
    if (kind === 'heavy') { mult = st.heavyMul * (0.6 + 0.4 * (P.heavyPower ?? 1)); arc = 1.45; maxHits = 6; reach += 0.35; }
    if (kind === 'bash') { mult = 0.25; reach = 1.95; arc = 0.95; }
    const targets = [];
    for (const e of this.actors.enemies) {
      if (e.dead) continue;
      const dx = e.pos.x - P.pos.x, dz = e.pos.z - P.pos.z;
      const d = Math.hypot(dx, dz) - e.radius;
      if (d > reach || Math.abs(e.pos.y - P.pos.y) > 2.2) continue;
      const ang = Math.abs(angleDiff(P.yaw, Math.atan2(-dx, -dz)));
      if (ang > arc && d > 0.6) continue;
      targets.push([d, e]);
    }
    targets.sort((a, b) => a[0] - b[0]);
    let hits = this.tutorial.strike(kind, reach, arc) ? 1 : 0;
    for (const [, e] of targets.slice(0, maxHits)) {
      const crit = Math.random() < st.crit + (kind === 'heavy' ? 0.12 : 0);
      let dmg = st.dmg * mult * (crit ? 1.85 : 1) * rnd(0.92, 1.08);
      if (S.sunfire && e.def.undead) dmg *= 1.5;
      if (e.stagger > 0) dmg *= 1 + 0.5 * (S.perks.riposte || 0);
      const r = e.receiveHit(dmg, kind, P.pos);
      if (!r) continue;
      const hy = e.pos.y + 1.2 * (e.def.scale || 1) * (e.def.beast ? 0.6 : 1);
      if (r.blocked) {
        this.audio.play('clang', 1, e.pos); this.fx.sparks(e.pos.x, hy + 0.2, e.pos.z, 14);
        this.hud.floatText('BLOCKED', e.pos.x, hy + 0.6, e.pos.z, 'weak');
        P.trauma = Math.max(P.trauma, 0.25); this.hitstop = Math.max(this.hitstop, 0.06);
        if (kind !== 'heavy') { P.action = null; P.vm_recoil = 0.3; }
        this.hud.hint('guardbreak', this.input.touch ? 'Shielded foes: <b>hold ⚔</b> for a heavy blow or <b>bash</b> while blocking to break their guard' : 'Shielded foes: <b>hold left click</b> for a heavy blow, or <b>left click while blocking</b> to shield-bash');
        hits++;
        continue;
      }
      hits++;
      const und = e.def.undead;
      if (und) { this.fx.bone(e.pos.x, hy, e.pos.z, crit ? 18 : 10); this.audio.play('hitBone', 1, e.pos); }
      else { this.fx.blood(e.pos.x, hy, e.pos.z, crit ? 18 : 10); this.audio.play('hitFlesh', 1, e.pos); }
      if (S.sunfire && und) this.fx.sparks(e.pos.x, hy, e.pos.z, 8, [1.2, 0.6, 0.15]);
      if (crit) this.audio.play('crit', 0.8);
      this.hud.floatText(Math.round(r.dmg) + (crit ? '!' : ''), e.pos.x, hy + 0.7, e.pos.z, crit ? 'crit' : 'dmg');
      this.hud.hitMarker(crit);
      this.hitstop = Math.max(this.hitstop, kind === 'heavy' ? 0.1 : crit ? 0.08 : 0.055);
      P.trauma = Math.max(P.trauma, kind === 'heavy' ? 0.42 : 0.18);
      if (st.lifesteal) P.hp = Math.min(st.maxHp, P.hp + r.dmg * st.lifesteal);
    }
    // startle animals
    for (const a of this.actors.animals) {
      const dx = a.pos.x - P.pos.x, dz = a.pos.z - P.pos.z, d = Math.hypot(dx, dz);
      if (d < reach && Math.abs(angleDiff(P.yaw, Math.atan2(-dx, -dz))) < arc) { a.flee = 3; this.audio.play(a.kind === 'sheep' ? 'baa' : 'cluck', 1, a.pos); if (a.kind === 'chicken') this.fx.dust(a.pos.x, a.pos.y + 0.3, a.pos.z, 6, 0.2); }
    }
    return hits;
  }

  onParry(attacker) {
    const P = this.player;
    this.audio.play('parry');
    const fx = P.pos.x - Math.sin(P.yaw) * 0.8, fz = P.pos.z - Math.cos(P.yaw) * 0.8;
    this.fx.sparks(fx, P.pos.y + 1.4, fz, 26, [1.3, 1.1, 0.7]);
    this.fx.flash(fx, P.pos.y + 1.5, fz, 0xfff0c0, 12, 0.25);
    this.hud.floatText('PARRY!', fx, P.pos.y + 1.9, fz, 'parry');
    this.slowmo = 0.38; this.slowmoScale = 0.22;
    P.trauma = Math.max(P.trauma, 0.3);
    P.stamina = Math.min(P.stats.maxSt, P.stamina + 18);
    this.pipeline.params.heal = 0.35;
    this.hud.hint('riposte', 'Parried foes are <b>staggered</b> — strike now for bonus damage!');
  }

  onAggro(e) {
    if (!this.hud.shownHints.has('combat')) this.hud.hint('combat', this.input.touch ? 'Tap <b>⚔</b> to strike (chain 3 blows), <b>hold</b> for a heavy blow' : '<b>Left click</b> to strike — chain up to 3 blows. <b>Hold</b> for a charged heavy blow.');
    if (e.type === 'chief' && !this.chiefIntro) { this.chiefIntro = true; this.hud.showBanner('Gorran the Red', 'Chief of the Pinewood Bandits', false, 3.5); this.audio.play('bossRoar', 0.7); this.hud.bubble(e, 'Another tin-can knight? I\'ll make a pot of you!'); }
    if (e.def.ranged) this.hud.hint('archers', 'Archers! Raise your <b>shield</b> toward their arrows, or close the distance.');
  }

  onBossPhase(e) {
    if (e.type === 'warlord') {
      this.hud.bubble(e, 'Rise, my sworn dead! RISE!');
      this.audio.play('bossRoar');
      for (let i = 0; i < 3; i++) { const a = i / 3 * PI * 2; const s = this.spawnEnemy(i === 0 ? 'knight' : 'skeleton', e.pos.x + Math.cos(a) * 7, e.pos.z + Math.sin(a) * 7, { aggro: 60 }); s.aggro(); this.fx.magic(s.pos.x, s.pos.y + 1, s.pos.z, [0.4, 0.8, 1.3], 30); }
      e.dmg *= 1.2; e.def = Object.assign({}, e.def, { speed: e.def.speed * 1.2 });
      this.hud.toast('The Warlord is enraged!', 'danger');
    } else if (e.type === 'chief') {
      this.hud.bubble(e, 'To me, lads! Gut this knight!');
      for (let i = 0; i < 2; i++) { const s = this.spawnEnemy('cutthroat', e.pos.x + rnd(-8, 8), e.pos.z + rnd(-8, 8)); s.aggro(); }
    }
  }

  onEnemyKilled(e) {
    const S = this.state;
    S.kills++;
    const und = e.def.undead;
    this.fx.deathPoof(e.pos.x, e.pos.y, e.pos.z, und);
    this.audio.play(und ? 'rattle' : (e.def.beast ? 'snarl' : 'grunt'), 0.8, e.pos);
    this.hitstop = Math.max(this.hitstop, 0.09);
    const [g0, g1] = e.def.gold;
    if (!e.noLoot) {
      this.props.dropCoins(e.pos.x, e.pos.y, e.pos.z, Math.round(rnd(g0, g1) * (1 + 0.25 * (S.perks.fortune || 0)) * (S.ngPlus ? 1.5 : 1)));
      if (Math.random() < (e.boss ? 1 : e.def.elite ? 0.5 : 0.07)) this.props.dropFlask(e.pos.x, e.pos.y, e.pos.z);
    }
    this.addXP(Math.round(e.def.xp * (S.ngPlus ? 1.5 : 1)), e.pos);
    if (e.spawner?.onKill) e.spawner.onKill();
    // story
    const step = STEPS[S.step].id;
    if (step === 'wolves' && e.def.beast) { S.stepProg++; this.refreshQuest(); }
    if (step === 'camp' && ['bandit', 'cutthroat', 'archer'].includes(e.type)) { S.stepProg++; this.refreshQuest(); }
    if (e.type === 'chief') {
      S.chiefDead = true; this.chief = null;
      this.spawners.find((s) => s.id === 'camp').respawn = 240;
      this.hud.showBanner('Gorran Falls', 'Pinewood Hollow is free', false, 3.5);
      this.hud.toast("Found: the Warden's Seal", 'magic');
      this.platform.happytime();
      this.slowmo = 1.2; this.slowmoScale = 0.25;
    }
    if (e.type === 'warlord') this.onBossDefeated(e);
    // bounty
    const B = S.bounty;
    if (B) {
      const match = (B.kind === 'wolf' && e.def.beast) || (B.kind === 'bandit' && ['bandit', 'cutthroat', 'archer', 'chief'].includes(e.type)) || (B.kind === 'undead' && und) || (B.kind === 'alpha' && e.type === 'alpha');
      if (match) {
        B.prog++;
        if (B.prog >= B.count) {
          this.hud.toast(`Bounty fulfilled: ${B.title} (+${B.gold} gold)`, 'gold', 4);
          this.addGold(B.gold, false); this.addXP(B.xp);
          S.bounty = null; S.bountiesDone++;
          this.audio.play('quest');
        }
        this.refreshQuest();
      }
    }
    this.save();
  }

  onBossDefeated(e) {
    const S = this.state;
    S.bossDead = true; this.warlord = null;
    this.slowmo = 2.0; this.slowmoScale = 0.2;
    this.hud.showBanner('Victory', 'The Hollow Warlord is no more', true, 5);
    this.audio.play('quest'); this.audio.play('relic');
    this.platform.happytime();
    this.fx.magic(e.pos.x, e.pos.y + 1.5, e.pos.z, [1.4, 1.1, 0.5], 140);
    // dawn breaks over the vale
    this.dawnT = 0;
    setTimeout(() => { this.setStep(11); openEnding(this); }, 5200);
  }

  onPlayerDeath() {
    this.audio.play('death');
    const lines = ['The vale grows darker without its knight.', 'Even the bravest fall. Rise, and try again.', 'Your shield arm wavers… but your oath does not.', 'Remember: block just before the blow lands.'];
    this.deathLine = lines[Math.floor(Math.random() * lines.length)];
    this.releaseAllTokens();
    setTimeout(() => openDeath(this), 1700);
  }
  releaseAllTokens() { for (const e of this.tokens) e.hasToken = false; this.tokens.clear(); }

  respawn(inPlace) {
    const P = this.player, S = this.state;
    if (!inPlace) {
      const pr = this.npcPos('priest') || PLACES.plaza;
      P.spawn(pr.x + 2.5, pr.z + 2.5, 0);
      for (const e of this.actors.enemies) if (!e.dead && !e.persistent) { e.state = 'return'; e.releaseToken(); }
      if (this.warlord) { this.warlord.hp = this.warlord.maxHp; this.warlord.state = 'idle'; this.removeEnemy(this.warlord); this.warlord = null; }
      if (this.chief) { this.chief.hp = this.chief.maxHp; this.chief.state = 'return'; }
    } else { P.dead = false; P.action = null; }
    P.hp = P.stats.maxHp; P.stamina = P.stats.maxSt;
    P.invuln = 2.5;
    S.potions = Math.max(S.potions, Math.min(S.maxPotions, 2));
    this.pipeline.params.fade = 1;
    this.hud.updateStats();
    if (!this.hud.modal) this.platform.gameplayStart();
    if (!this.input.touch) this.input.requestLock();
    this.save();
  }

  addXP(n, pos) {
    const S = this.state;
    S.xp += n;
    if (pos) this.hud.floatText(`+${n} XP`, pos.x, pos.y + 2.4, pos.z, 'xp');
    while (S.xp >= this.xpFor(S.level)) {
      S.xp -= this.xpFor(S.level); S.level++; S.pendingPerks++;
      this.fx.levelUp(); this.audio.play('levelup');
      this.hud.showBanner(`Level ${S.level}`, 'Your legend grows', false, 2.8);
      this.player.hp = this.player.stats.maxHp;
      this.platform.happytime();
    }
    this.hud.updateStats();
  }
  addGold(n, fortune = true) {
    const S = this.state;
    const v = fortune ? Math.round(n * (1 + 0.25 * (S.perks.fortune || 0))) : n;
    S.gold += v;
    this.hud.updateStats();
    return v;
  }
  collect(p) {
    const P = this.player;
    if (p.kind === 'gold') { this.state.gold += p.value; this.audio.play('coin', 0.7); this.hud.floatText(`+${p.value}`, P.pos.x, P.pos.y + 1.5, P.pos.z, 'gold'); this.fx.coins(P.pos.x, P.pos.y + 1, P.pos.z, 3); }
    else if (p.kind === 'flask') {
      if (this.state.potions < this.state.maxPotions) { this.state.potions++; this.hud.toast('+1 Healing Draught', 'good'); }
      else { this.state.gold += 15; this.hud.toast('Flasks full — sold the draught for 15 gold', 'gold'); }
      this.audio.play('cork');
    }
    this.hud.updateStats();
  }

  shootArrow(e, target) { this.props.shootArrow(e, target, e.dmg); this.audio.play('arrow', 1, e.pos); }

  equipChanged() {
    const S = this.state;
    this.vm.setGear(S.sword, S.shield, S.armor, S.sunfire);
    this.hud.updateStats();
  }

  // ------------------------------------------------------------------ story
  setStep(n) {
    const S = this.state;
    S.step = Math.min(n, STEPS.length - 1); S.stepProg = 0;
    if (STEPS[S.step].id === 'camp') S.stepProg = Math.min(6, S.campKills);
    this.refreshQuest(true);
    this.save();
  }
  refreshQuest(newStep = false) {
    const S = this.state, st = STEPS[S.step];
    const B = S.bounty;
    this.hud.setQuest(st.chap, st.title, st.objs(this), B ? `Bounty: ${B.title}  ${B.prog}/${B.count}` : '');
    if (newStep) this.audio.play('toast');
  }
  completeStep(goldR, xpR, msg) {
    this.audio.play('quest');
    this.hud.toast(`Quest complete: ${STEPS[this.state.step].title}${goldR ? ` (+${goldR} gold)` : ''}`, 'gold', 4);
    if (goldR) this.addGold(goldR, false);
    if (xpR) this.addXP(xpR);
    if (msg) setTimeout(() => this.hud.toast(msg, 'magic', 5), 900);
    this.platform.happytime();
  }

  updateStory(dt) {
    const S = this.state, P = this.player.pos, id = STEPS[S.step].id;
    this.discoverT = (this.discoverT || 0) - dt;
    if (this.discoverT < 0) {
      this.discoverT = 0.5;
      for (const info of PLACE_INFO) {
        if (S.discovered.includes(info.key)) continue;
        const p = PLACES[info.key], r = (p.r || 22) + 6;
        if (Math.hypot(p.x - P.x, p.z - P.z) < r) {
          S.discovered.push(info.key);
          this.hud.showBanner(p.name, info.sub, info.key === 'castle', 3.6);
          this.audio.play('discover');
          this.addXP(25);
          if (info.key === 'village') this.hud.hint('talk', this.input.touch ? 'Tap <b>E</b> near townsfolk to talk' : 'Press <b>E</b> to speak with the townsfolk');
          this.save();
        }
      }
    }
    if (id === 'descend') {
      const pl = PLACES.plaza;
      if (Math.hypot(pl.x - P.x, pl.z - P.z) < 18) this.setStep(1);
      // a wolf ambush on the road down
      if (!this.ambush && P.x > -122 && P.x < -80 && P.z < 92 && P.z > 50) {
        this.ambush = true;
        for (let i = 0; i < 2; i++) { const e = this.spawnEnemy('wolf', -96 + i * 3, 52 - i * 2, { aggro: 50, hpMul: 0.8 }); e.aggro(); }
      }
    }
    if (id === 'wolves' && S.stepProg >= 6) { this.completeStep(80, 120, 'Return to Reeve Aldric with the good news.'); this.setStep(4); }
    if (id === 'camp' && S.chiefDead) { this.completeStep(0, 150, "Bring the Warden's Seal to Reeve Aldric."); this.setStep(6); }
    if (id === 'light' && S.beacons.every(Boolean) && S.sunstones.length >= 3) { this.completeStep(100, 200, 'Return to Father Wendel at the chapel.'); this.setStep(9); }
    // dawn after the boss
    if (this.dawnT !== undefined) {
      this.dawnT += dt;
      const target = 0.27;
      const dtime = ((target - this.day.time) + 1) % 1;
      if (dtime > 0.005 && dtime < 0.95) this.day.time = (this.day.time + Math.min(dtime, dt * 0.08)) % 1;
      else this.dawnT = undefined;
    }
    // pending perks when safe
    if (S.pendingPerks > 0 && !this.inCombat && !this.hud.modal && !this.player.dead) {
      this.perkWait = (this.perkWait || 0) + dt;
      if (this.perkWait > 1.2) { this.perkWait = 0; openPerks(this); }
    } else this.perkWait = 0;
  }

  // ------------------------------------------------------------------ interaction
  findInteract() {
    const P = this.player, fw = P.forward();
    let best = null, bs = 1e9;
    const consider = (x, z, r, obj) => {
      const dx = x - P.pos.x, dz = z - P.pos.z, d = Math.hypot(dx, dz);
      if (d > r) return;
      const dot = d > 0.01 ? (dx * fw.x + dz * fw.z) / d : 1;
      if (dot < 0.35 && d > 1.3) return;
      const s = d * (2 - dot);
      if (s < bs) { bs = s; best = obj; }
    };
    for (const n of this.actors.npcs) if (!n.hidden) consider(n.pos.x, n.pos.z, 2.8, { type: 'npc', npc: n, label: n.o.talk ? `Talk to ${n.name}` : `Greet ${n.name}` });
    for (const it of this.arch.interact) if (!it.done && it.label) consider(it.x, it.z, it.r + 0.4, { type: it.type, it, label: it.label });
    return best;
  }

  interact(t) {
    const S = this.state;
    if (t.type === 'npc') return this.talk(t.npc);
    if (t.type === 'chest') {
      const c = this.props.openChest(t.it.idx);
      if (!c) return;
      S.chests.push(t.it.idx);
      this.audio.play('chest', 1, t.it);
      const gold = Math.round(rnd(45, 95) * (1 + S.chests.length * 0.06));
      setTimeout(() => {
        this.props.dropCoins(t.it.x, this.terrain.getHeight(t.it.x, t.it.z) + 0.2, t.it.z, Math.round(gold * (1 + 0.25 * (S.perks.fortune || 0))));
        if (Math.random() < 0.45) this.props.dropFlask(t.it.x, this.terrain.getHeight(t.it.x, t.it.z), t.it.z);
        this.fx.coins(t.it.x, this.terrain.getHeight(t.it.x, t.it.z) + 0.7, t.it.z, 14);
      }, 450);
      this.addXP(30);
      this.hud.toast(`Treasure! (${S.chests.length}/12 chests)`, 'gold');
      this.platform.happytime();
      this.save();
      return;
    }
    if (t.type === 'relic') {
      const s = this.props.stones.find((s) => s.it.idx === t.it.idx);
      if (!s || !s.m.visible) return;
      s.m.visible = false; s.light.lit = false; t.it.done = true; t.it.label = null;
      S.sunstones.push(t.it.idx);
      this.fx.magic(t.it.x, t.it.y + 0.4, t.it.z, [1.5, 1.2, 0.5], 70);
      this.fx.flash(t.it.x, t.it.y + 0.5, t.it.z, 0xffd070, 10, 0.6);
      this.audio.play('relic');
      this.player.hp += 10;
      this.hud.showBanner('Sunstone Claimed', `${S.sunstones.length} of 10 · Maximum health +10`, false, 3);
      this.addXP(60);
      this.platform.happytime();
      this.refreshQuest();
      this.save();
      return;
    }
    if (t.type === 'beacon') {
      if (S.step < 8) { this.hud.toast('The beacon is cold and silent. Perhaps someone in Merrowdale knows its purpose.', 'warn', 4); return; }
      const i = t.it.idx, b = this.props.beacons[i];
      S.beacons[i] = true; b.fire.lit = true; b.light.lit = true; t.it.done = true; t.it.label = null;
      this.audio.play('beacon'); this.fx.magic(b.fire.x, b.fire.y, b.fire.z, [1.6, 0.9, 0.3], 60);
      this.addXP(50);
      const lit = S.beacons.filter(Boolean).length;
      if (lit === 3) { this.hud.showBanner('The Beacons Burn', 'The Sun Wardens\' fire returns', false, 3.5); this.platform.happytime(); }
      else this.hud.toast(`Beacon rekindled (${lit}/3) — something stirs in the ruins…`, 'magic');
      // the dead answer the flame
      const R = this.arch.spots.ruins;
      for (let k = 0; k < 2 + i; k++) { const a = Math.random() * PI * 2; const e = this.spawnEnemy(k === 2 ? 'knight' : 'skeleton', R.x + Math.cos(a) * 13, R.z + Math.sin(a) * 13, { aggro: 50 }); e.aggro(); this.fx.magic(e.pos.x, e.pos.y + 1, e.pos.z, [0.4, 0.8, 1.3], 25); }
      this.refreshQuest(); this.save();
      return;
    }
    if (t.type === 'seal') {
      if (!S.sunfire) { this.hud.toast('A ward of cold blue fire bars the way. Only Sunfire could break it.', 'warn', 4); this.audio.play('denied'); this.player.trauma = 0.2; return; }
      this.props.breakSeal();
      this.audio.play('relic'); this.audio.play('slam');
      this.hud.showBanner('The Seal Shatters', 'The Hollow Keep lies open', false, 3.5);
      this.refreshQuest(); this.save();
      return;
    }
    if (t.type === 'board') return this.noticeBoard();
  }

  noticeBoard() {
    const S = this.state;
    if (S.step < 2) { this.hud.dialog([{ who: 'Notice Board', text: '"By order of the Reeve: all able swords report to Reeve Aldric in the square." The rest of the parchments are soaked illegible.' }]); return; }
    if (S.bounty) {
      const B = S.bounty;
      this.hud.dialog([{ who: 'Notice Board', text: `Your posted bounty: "${B.title}" — ${B.text}. Progress ${B.prog}/${B.count}. Reward ${B.gold} gold.`, opts: [{ label: 'Keep hunting' }, { label: 'Tear it down (abandon)', fn: () => { S.bounty = null; this.refreshQuest(); } }] }]);
      return;
    }
    const pool = BOUNTIES.slice().sort(() => Math.random() - 0.5).slice(0, 3);
    const scale = 1 + S.bountiesDone * 0.12;
    this.hud.dialog([{ who: 'Notice Board', text: 'Fresh bounties flutter on the board, each sealed with the Reeve\'s wax.', opts: pool.map((b) => ({ label: b.title, right: `${Math.round(b.gold * scale)} g`, fn: () => this.takeBounty(b, scale) })).concat([{ label: 'Leave them be' }]) }]);
  }
  takeBounty(b, scale) {
    const S = this.state;
    S.bounty = { ...b, gold: Math.round(b.gold * scale), xp: Math.round(b.xp * scale), prog: 0 };
    if (b.kind === 'alpha') {
      const spots = [[130, -30], [44, 232], [-200, 20], [-120, 210], [70, -175]];
      const [x, z] = spots[Math.floor(Math.random() * spots.length)];
      S.bounty.target = { x, z };
      this.spawnEnemy('alpha', x, z, { persistent: true });
      this.spawnEnemy('wolf', x + 4, z + 3); this.spawnEnemy('wolf', x - 3, z + 4);
    }
    if (b.place) S.bounty.target = { x: PLACES[b.place].x, z: PLACES[b.place].z };
    this.hud.toast(`Bounty taken: ${b.title}`, 'magic');
    this.refreshQuest(); this.save();
  }

  talk(n) {
    const S = this.state, step = STEPS[S.step].id;
    n.talking = 0.5;
    const D = (lines, done) => { n.talking = 999; this.hud.dialog(lines.map((l) => (typeof l === 'string' ? { who: n.name, text: l } : { who: n.name, ...l })), () => { n.talking = 0.5; done?.(); }); };
    if (n.id === 'reeve') {
      if (step === 'descend' || step === 'reeve1') {
        D(["A knight! By the saints, you're a welcome sight. I am Aldric, Reeve of Merrowdale.",
          'Since the Sunstone beacons went dark, ill fortune has crept into our vale. Wolves grow bold, bandits raid our farms… and on moonless nights the dead climb out of the Hollow Keep.',
          "Our coffers are thin, but our gratitude is not. Take this purse — and visit Holt at the forge. That rusted blade of yours won't see you through a week here."],
        () => { this.addGold(40, false); this.hud.toast('+40 gold', 'gold'); this.setStep(2); });
      } else if (step === 'smith1') D(['Holt\'s forge is just east of the square, by the road to the bridge. Follow the smoke and the clanging.']);
      else if (step === 'wolves') D(['The wolves have been circling Millhill, past the western fields. Thin the pack, ser — six should send the rest running.']);
      else if (step === 'reeve2') {
        D(['The mill-folk are singing your name! The wolves will think twice now.',
          'But there is worse news. Bandits under Gorran the Red have made a lair in Pinewood Hollow, east past the watchtower. They grow bolder each week.',
          'Break them, ser. End Gorran, and Merrowdale will sleep easier.'], () => { this.completeStep(60, 80); this.setStep(5); this.midgameAd(); });
      } else if (step === 'camp') D(['Pinewood Hollow lies east, past Eastwatch tower. Gorran keeps to the great tent. Mind his archers.']);
      else if (step === 'reeve3') {
        D(['Gorran… dead? Ha! And what is this — the Warden\'s Seal! The bandit must have looted it from the old shrines.',
          'This bears the sun-mark of the Wardens who once kept the beacons lit. Father Wendel at the chapel knows the old lore. Take it to him.'], () => { this.completeStep(80, 60); this.setStep(7); this.midgameAd(); });
      } else if (step === 'free') {
        D([{ text: 'Merrowdale owes you everything, Champion. The beacons blaze, and the dead sleep at last. What would you do now?', opts: [{ label: 'Keep wandering the vale' }, { label: 'A New Dawn — begin New Game+ (keep your gear)', fn: () => this.newGamePlus() }] }]);
      } else D(['The vale is counting on you, ser knight. Check the notice board if you seek honest work — and honest coin.']);
      return;
    }
    if (n.id === 'smith') {
      const shop = { label: 'Show me your wares', fn: () => openSmith(this) };
      if (step === 'smith1') {
        D(['Aldric sent you? Hah. Let me see that blade… rust and wishful thinking.',
          { text: "Here — an iron longsword. Balanced it myself. Bring me coin and I'll forge you finer steel, stouter shields and plate fit for a lord.", opts: [shop, { label: 'My thanks, Holt' }] }],
        );
        if (S.sword < 1) { S.sword = 1; this.equipChanged(); this.hud.toast('Received: Iron Longsword', 'gold'); this.audio.play('clang', 0.6); }
        this.setStep(3);
        this.hud.hint('dodge', this.input.touch ? 'Tap <b>↯</b> to dodge-roll, <b>🛡</b> to block' : '<b>Right click</b> blocks. Block <b>just as a blow lands</b> to PARRY. <b>Q</b> to dodge-roll.');
      } else D([{ text: ['Steel\'s hot, ser. What\'ll it be?', 'Every dent in your shield is a story. Want a new one?', 'Coin for steel. Simple as that.'][Math.floor(Math.random() * 3)], opts: [shop, { label: 'Farewell' }] }]);
      return;
    }
    if (n.id === 'merchant') { D([{ text: 'Odo\'s the name, quality\'s the game! Draughts, charts and curiosities, ser.', opts: [{ label: 'Let me see your wares', fn: () => openMerchant(this) }, { label: 'Farewell' }] }]); return; }
    if (n.id === 'priest') {
      const heal = { label: 'Pray for healing', fn: () => { this.player.hp = this.player.stats.maxHp; this.fx.heal(); this.audio.play('relic'); this.hud.updateStats(); } };
      if (step === 'priest1') {
        D(['The Warden\'s Seal… I never thought to see it again. Sit, child, and hear the old tale.',
          'Long ago the Sun Wardens kept three beacons burning at the shrine you now call the Sunken Ruins. Their fire held back the dark that sleeps beneath the Hollow Keep.',
          'Their captain fell to that darkness — he is the Hollow Warlord now, and his ward seals the Keep\'s gate.',
          'Rekindle the three beacons, and gather Sunstones from the Wardens\' old shrines across the vale. Bring me three, and I shall wake Sunfire upon your blade.'], () => { this.completeStep(0, 60); this.setStep(8); });
      } else if (step === 'light') D([{ text: `The beacons burn: ${S.beacons.filter(Boolean).length} of 3. Sunstones gathered: ${S.sunstones.length}. The shrines glow faintly at night — look for their light.`, opts: [heal, { label: 'I will return' }] }]);
      else if (step === 'priest2') {
        D(['I can feel the Sunstones\' warmth from here. Kneel, and raise your blade.',
          'By the last light of the Wardens… SUNFIRE, awaken!'], () => {
          S.sunfire = true; this.equipChanged();
          this.fx.magic(this.player.pos.x, this.player.pos.y + 1.4, this.player.pos.z, [1.6, 1.0, 0.4], 120);
          this.audio.play('relic'); this.audio.play('levelup');
          this.hud.showBanner('Sunfire', 'Your blade burns with the Wardens\' light', true, 4);
          this.completeStep(0, 150, 'Break the seal of the Hollow Keep, far to the north.');
          this.setStep(10); this.midgameAd();
        });
      } else D([{ text: ['The Sun watches over you, child.', 'Rest a moment. Let the light mend you.'][Math.floor(Math.random() * 2)], opts: [heal, { label: 'Farewell, Father' }] }]);
      return;
    }
    // townsfolk: a friendly bark
    const pool = this.day.isNight ? NPC_BARKS.night : (n.o.barks || NPC_BARKS.villager);
    this.hud.bubble(n, pool[Math.floor(Math.random() * pool.length)]);
    n.talking = 2.5;
  }

  newGamePlus() {
    const S = this.state;
    const keep = { tutorialDone: true, level: S.level, xp: S.xp, gold: S.gold, sword: S.sword, shield: S.shield, armor: S.armor, perks: S.perks, maxPotions: S.maxPotions, sunstones: S.sunstones, stoneMap: S.stoneMap, chestMap: S.chestMap, hints: S.hints, discovered: S.discovered };
    this.state = Object.assign(defaultState(), keep, { ngPlus: true, step: 1, sunfire: false });
    this.save();
    location.reload();
  }
  restart() { this.platform.removeItem(SAVE_KEY); this.wiping = true; location.reload(); }

  // ------------------------------------------------------------------ save & settings
  save() {
    if (this.wiping) return;
    const S = this.state, P = this.player;
    S.time = this.day.time; S.day = this.day.dayCount;
    if (!P.dead && P.grounded && !P.swimming) { S.pos = [P.pos.x, P.pos.y, P.pos.z]; S.yaw = P.yaw; }
    try { this.platform.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) { /* ignore */ }
  }
  saveSettings() { try { this.platform.setItem(SET_KEY, JSON.stringify(this.settings)); } catch (e) { /* ignore */ } }
  applySettings() {
    const s = this.settings;
    this.audio.vol.master = s.master; this.audio.vol.music = s.music; this.audio.vol.sfx = s.sfx;
    this.audio.applyVolume();
    this.input.sens = s.sens; this.input.invertY = s.invertY;
    const hi = s.quality === 'high';
    this.day.sun.castShadow = true;
    const size = hi ? 2048 : 1024;
    if (this.day.sun.shadow.mapSize.x !== size) { this.day.sun.shadow.mapSize.set(size, size); this.day.sun.shadow.map?.dispose(); this.day.sun.shadow.map = null; }
    this.grass.setQuality?.(hi ? 1 : 0.5);
    this.resize();
  }
  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(w, h, false);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.pipeline.setSize(w, h, 1, this.settings.pixel * (h > 1200 ? 1.3 : 1) * (dpr > 1.5 && w < 900 ? 0.8 : 1));
    this.camera.aspect = this.pipeline.aspect; this.camera.updateProjectionMatrix();
    this.vmCamera.aspect = this.pipeline.aspect; this.vmCamera.updateProjectionMatrix();
  }

  setPaused(p) {
    this.paused = p;
    if (p) { this.platform.gameplayStop(); this.audio.suspend?.(); }
    else { this.platform.gameplayStart(); this.audio.resume?.(); }
  }
  async midgameAd() {
    if (!this.platform.available || !this.platform.canMidgame()) return;
    this.platform.gameplayStop();
    await this.platform.midgame();
    if (!this.hud.modal && !this.player.dead && !this.paused) this.platform.gameplayStart();
  }
  async rewardedAd() { return this.platform.rewarded(); }

  // ------------------------------------------------------------------ loop
  start() {
    this.started = true;
    this.platform.gameplayStart();
    this.platform.onAdStart = () => { this.adPause = true; this.audio.setMuted(true); this.audio.suspend(); };
    this.platform.onAdEnd = () => { this.adPause = false; this.audio.setMuted(this.sdkMuted || false); this.audio.resume(); };
    this.platform.onMuteChange = (m) => { this.sdkMuted = m; this.audio.setMuted(m); };
    this.refreshQuest();
    this.hud.updateStats();
    if (this.isNew) {
      setTimeout(() => this.hud.showBanner('Knight of Merrowdale', 'The vale awaits its champion', true, 5), 600);
      // first steps are taught by the training dummy (see tutorial.js)
      if (!this.state.tutorialDone) this.tutorialPending = true;
      else setTimeout(() => this.hud.hint('compass', 'Follow the <b>yellow arrow</b>'), 6000);
    } else {
      setTimeout(() => this.hud.showBanner('Welcome Back', `Day ${this.day.dayCount} in the Vale of Merrowdale`, false, 3), 500);
    }
    this.autosaveT = 15;
    this.last = performance.now();
    const loop = (now) => { this.frame(now); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    window.addEventListener('beforeunload', () => this.save());
    document.addEventListener('visibilitychange', () => { if (document.hidden) { this.save(); this.audio.suspend(); } else if (!this.paused && !this.adPause) this.audio.resume(); });
  }

  frame(now) {
    const realDt = Math.max(0, Math.min(0.05, (now - this.last) / 1000 || 0));
    this.last = now;
    if (this.debugHold) return;
    this.tick(realDt);
  }

  // deterministic stepping for automated checks
  debugStep(n, dt = 1 / 60) {
    this.debugHold = true;
    for (let i = 0; i < n; i++) this.tick(dt, i < n - 1);
  }

  tick(realDt, skipRender = false) {
    const inp = this.input;
    this.handleUIKeys();
    if (this.paused || this.adPause) {
      if (!skipRender) this.pipeline.render(this.scene, this.camera, this.vmScene, this.vmCamera);
      inp.endFrame();
      return;
    }
    let ts = 1;
    if (this.hitstop > 0) { this.hitstop -= realDt; ts = 0.04; }
    else if (this.slowmo > 0) { this.slowmo -= realDt; ts = this.slowmoScale; }
    const dt = realDt * ts;
    this.time += dt;
    U.uTime.value += dt;
    const P = this.player;
    // pipeline fades
    const pp = this.pipeline.params;
    pp.fade = Math.max(0, pp.fade - realDt * 0.6);
    pp.damage = Math.max(0, pp.damage - realDt * 1.5);
    pp.heal = Math.max(0, pp.heal - realDt * 1.2);
    if (P.dead) pp.saturation = Math.max(0.2, pp.saturation - realDt * 0.5); else pp.saturation = Math.min(1.18, pp.saturation + realDt);
    const lowHp = P.hp / P.stats.maxHp;
    if (lowHp < 0.3 && !P.dead) pp.damage = Math.max(pp.damage, 0.25 + Math.sin(this.time * 6) * 0.1);
    if (lowHp < 0.4 && !P.dead && P.hp > 0) this.hud.hint('potion', this.input.touch ? 'Tap <b>♥</b> to drink a healing draught' : 'Press <b>R</b> to drink a healing draught');

    const modal = !!this.hud.modal;
    inp.enabled = !modal;
    P.update(dt);
    // actors
    const pp3 = P.pos;
    let combat = false;
    const act = (list, isEnemy) => {
      for (let i = list.length - 1; i >= 0; i--) {
        const a = list[i];
        if (a.removed) { list.splice(i, 1); continue; }
        const d = Math.hypot(a.pos.x - pp3.x, a.pos.z - pp3.z);
        const vis = d < 150 && !a.hidden;
        a.root.visible = vis;
        if (!vis && (!isEnemy || a.state === 'idle')) continue;
        a.model.mesh.castShadow = d < 45;
        const alive = a.update(dt, d > 85 || (d > 45 && (this.frameN & 1)));
        if (isEnemy) {
          if (!alive) { this.removeEnemy(a); list.splice(i, 1); continue; }
          if (!a.dead && (a.state === 'chase' || a.state === 'attack' || a.state === 'alert') && d < 38) combat = true;
          if (a.flash > 0 && a.model.mesh.material) a.root.position.y += 0; // flash handled via scale pop
          const pop = 1 + a.flash * 0.04; a.model.mesh.scale.setScalar(pop);
        }
      }
    };
    act(this.actors.enemies, true);
    act(this.actors.npcs, false);
    act(this.actors.animals, false);
    this.updateNightNPCs(dt);
    if (combat) this.combatT = 4; else this.combatT -= dt;
    this.inCombat = this.combatT > 0;
    this.props.update(dt);
    this.sinceStart = (this.sinceStart || 0) + realDt;
    if (this.tutorialPending && this.sinceStart > 3.8 && (this.input.locked || this.input.freeMouse || this.input.touch) && !this.hud.modal && !this.player.dead) {
      this.tutorialPending = false; this.tutorial.begin();
    }
    this.tutorial.update(dt);
    this.updateSpawners(dt);
    this.updateStory(dt);
    // boss bar
    const boss = (this.warlord && !this.warlord.dead && this.warlord.state !== 'idle') ? this.warlord : (this.chief && !this.chief.dead && (this.chief.state === 'chase' || this.chief.state === 'attack') ? this.chief : null);
    this.hud.bossBar(boss && boss.distTo(P.pos) < 60 ? boss : null);
    // interaction
    this.focus = !modal && !P.dead ? this.findInteract() : null;
    this.hud.setPrompt('E', this.focus ? this.focus.label : null);
    if (this.focus && (inp.hit('KeyE') || inp.hit('Enter')) && !P.action) this.interact(this.focus);
    if (inp.hit('KeyE') && this.focus === null && !modal) { /* nothing */ }
    // world animation
    for (const a of this.windmills) if (a.type === 'spin') a.obj.rotation[a.axis] += dt * a.speed * (1 + U.uWindStrength.value * 0.3);
    // sky, vegetation, fx
    this.day.update(dt, P.pos, this.pipeline);
    // the viewmodel scene lives in camera space: bring the sun direction into it
    this.day.vmSun.position.applyQuaternion(this._qInv.copy(this.camera.quaternion).invert());
    if (this.dawnT === undefined && this.day.isNight !== this._wasNight) { this._wasNight = this.day.isNight; if (this.started && this.time > 5) this.hud.toast(this.day.isNight ? 'Night falls over the vale…' : 'Dawn breaks.', this.day.isNight ? 'magic' : 'good'); }
    this.veg.updateLOD(this.camera.position);
    this.grass.update(this.camera.position);
    P.updateCamera(this.camera, realDt);
    U.uPlayerPos.value.copy(P.pos);
    this.fx.setScale(this.pipeline.h, this.camera.fov);
    this.fx.update(dt, this.camera.position);
    const vs = P.vmState();
    this.vm.root.visible = !P.dead;
    this.vm.update(realDt * (ts < 1 ? Math.max(ts, 0.25) : 1), vs);
    this.hud.frame(realDt);
    // audio
    const A = this.audio;
    A.listener.x = P.pos.x; A.listener.z = P.pos.z; A.listener.yaw = P.yaw;
    this.envT = (this.envT || 0) - realDt;
    if (this.envT < 0) {
      this.envT = 0.25;
      const rz = clamp(P.pos.z, -300, 172), rd = Math.abs(P.pos.x - riverX(rz)) - riverWidth(rz) / 2;
      let fire = 0;
      for (const f of this.arch.fires) { if (f.lit === false) continue; const d = Math.hypot(f.x - P.pos.x, f.z - P.pos.z); if (d < 12) fire = Math.max(fire, 1 - d / 12); }
      const vd = Math.hypot(PLACES.village.x - P.pos.x, PLACES.village.z - P.pos.z);
      this.ambEnv = { wind: clamp((P.pos.y - 5) / 40, 0, 1), river: clamp(1 - rd / 35, 0, 1) * (P.pos.z < 175 ? 1 : 0), fire, night: U.uNight.value, village: vd < 60, birds: true };
      const bossOn = this.warlord && !this.warlord.dead && this.warlord.state !== 'idle';
      A.setMode(bossOn ? 'boss' : this.inCombat ? 'combat' : this.day.isNight ? 'night' : 'explore');
    }
    if (this.ambEnv) A.updateAmbience(realDt, this.ambEnv);
    // autosave
    this.autosaveT -= realDt;
    if (this.autosaveT < 0) { this.autosaveT = 15; this.save(); }
    this.vm.fill.intensity = 0.25 + 0.75 * (1 - U.uNight.value);
    if (!skipRender) this.pipeline.render(this.scene, this.camera, this.vmScene, this.vmCamera);
    this.frameN = (this.frameN || 0) + 1;
    inp.endFrame();
  }

  updateNightNPCs() {
    const night = this.day.isNight;
    for (const n of this.actors.npcs) {
      if (!n.o.homeDoor) continue;
      if (night && !n.hidden) {
        const d = n.o.homeDoor;
        n.target = new THREE.Vector3(d.x, 0, d.z); n.waitT = 99;
        if (Math.hypot(n.pos.x - d.x, n.pos.z - d.z) < 1.5) n.hidden = true;
      } else if (!night && n.hidden) { n.hidden = false; n.waitT = rnd(0, 3); n.target = null; }
    }
  }

  handleUIKeys() {
    const inp = this.input, hud = this.hud;
    const k = inp.pressed;
    if (k.has('Escape') || k.has('KeyP')) {
      if (hud.modal) { if (!['death', 'ending'].includes(hud.modal.kind)) hud.closeModal(); }
      else if (!this.player.dead && this.started) openPause(this);
    }
    if ((k.has('KeyM') || k.has('Tab')) && !this.player.dead) {
      if (hud.modal?.kind === 'map') hud.closeModal();
      else if (!hud.modal) openMap(this);
    }
    if (hud.modal?.kind === 'dialog' && hud.dialogNext) {
      if (k.has('KeyE') || k.has('Space') || k.has('Enter')) hud.dialogNext();
      for (let i = 0; i < 5; i++) if (k.has('Digit' + (i + 1))) hud.dialogNext(i);
    }
    if (hud.modal?.kind === 'perks' && this.perkKeys) for (let i = 0; i < 3; i++) if (k.has('Digit' + (i + 1))) this.perkKeys(i);
    if (hud.modal?.kind === 'dialog' || hud.modal?.kind === 'perks') { k.delete('KeyE'); k.delete('Space'); }
  }
}
