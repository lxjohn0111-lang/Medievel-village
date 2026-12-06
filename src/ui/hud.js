// DOM heads-up display and menus, all in a chunky pixel style.
import * as THREE from 'three';
import { clamp } from '../core/math.js';

const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const _v = new THREE.Vector3();

export class HUD {
  constructor(game, root) {
    this.g = game; this.root = root;
    this.resize();
    window.addEventListener('resize', () => this.resize());
    // quest waypoint: a bobbing yellow arrow above wherever the story wants you to go
    this.wp = h('div', 'wp', `<div class="wp-in"><svg viewBox="0 0 16 19" shape-rendering="crispEdges" aria-hidden="true">
      <path d="M5 1h6v7h4l-7 9.5L1 8h4z" fill="#ffd23a" stroke="#1a1014" stroke-width="1.3" stroke-linejoin="round"/>
      <path d="M6.2 2.2h1.6v6.9H4.4l3.6 4.7V15L3.2 9.1h3z" fill="#fff3a8"/>
      <path d="M9.8 2.2h1v6.9h1.9L8.4 14.8V13l3-3.9H9.8z" fill="#e09a1c"/></svg></div><div class="wp-d"></div>`);
    root.appendChild(this.wp);
    this.wpIn = this.wp.querySelector('.wp-in'); this.wpD = this.wp.querySelector('.wp-d');
    // compass
    this.compass = h('div', 'compass');
    this.cStrip = h('div', 'strip'); this.compass.appendChild(this.cStrip);
    this.compass.appendChild(h('div', 'center'));
    root.appendChild(this.compass);
    this.cards = [];
    for (const [l, a] of [['N', 0], ['NE', 45], ['E', 90], ['SE', 135], ['S', 180], ['SW', 225], ['W', 270], ['NW', 315]]) {
      const e = h('div', 'card' + (l === 'N' ? ' n' : ''), l); if (l.length > 1) e.style.fontSize = 'calc(11px * var(--s))';
      this.cStrip.appendChild(e); this.cards.push([e, a]);
    }
    this.ticks = [];
    for (let a = 0; a < 360; a += 15) { if (a % 45 === 0) continue; const e = h('div', 'tick'); this.cStrip.appendChild(e); this.ticks.push([e, a]); }
    this.markers = new Map();
    // tracker
    this.tracker = h('div', 'tracker');
    this.tracker.innerHTML = '<div class="chap"></div><div class="qt title-font"></div><div class="objs"></div><div class="bounty"></div>';
    root.appendChild(this.tracker);
    // vitals
    this.vitals = h('div', 'vitals');
    this.vitals.innerHTML = `
      <div class="vit-row"><div class="lvl px-frame">1</div><div class="xpbar"><div class="fill"></div></div><div class="potions"></div></div>
      <div class="bar hp"><div class="lag"></div><div class="fill"></div><div class="txt"></div></div>
      <div class="bar st"><div class="fill"></div></div>`;
    root.appendChild(this.vitals);
    this.hpFill = this.vitals.querySelector('.hp .fill'); this.hpLag = this.vitals.querySelector('.hp .lag'); this.hpTxt = this.vitals.querySelector('.hp .txt');
    this.stBar = this.vitals.querySelector('.st'); this.stFill = this.vitals.querySelector('.st .fill');
    this.lvlEl = this.vitals.querySelector('.lvl'); this.xpFill = this.vitals.querySelector('.xpbar .fill');
    this.potEl = this.vitals.querySelector('.potions');
    this.purse = h('div', 'purse', '<div class="gold">0</div><div class="stones"></div><div class="day"></div>');
    root.appendChild(this.purse);
    // center
    root.appendChild(h('div', 'cross'));
    this.hitmark = h('div', 'hitmark'); root.appendChild(this.hitmark);
    this.prompt = h('div', 'prompt'); root.appendChild(this.prompt);
    this.banner = h('div', 'banner'); root.appendChild(this.banner);
    this.toasts = h('div', 'toasts'); root.appendChild(this.toasts);
    this.floatLayer = h('div', ''); root.appendChild(this.floatLayer);
    this.floats = [];
    this.bubbles = [];
    this.boss = h('div', 'bossbar', '<div class="name title-font"></div><div class="bar"><div class="lag"></div><div class="fill"></div></div>');
    root.appendChild(this.boss);
    this.hintEl = h('div', 'hint px-frame'); root.appendChild(this.hintEl);
    this.clickPlay = h('div', 'clickplay', 'Click to take up your sword'); root.appendChild(this.clickPlay);
    this.fade = h('div', 'fadeblack'); root.appendChild(this.fade);
    this.modal = null;
    this.shownHints = new Set();
    this.hintQueue = [];
    this.hintT = 0;
    this.lastHp = 1;
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    const touch = this.g.input ? this.g.input.touch : ('ontouchstart' in window || navigator.maxTouchPoints > 0);
    // phones and tablets read the HUD from further away: ~30% larger text there
    const s = touch ? clamp(Math.min(w / 1280, h / 760) * 1.3, 0.55, 1.6) : clamp(Math.min(w / 1280, h / 760), 0.42, 1.6);
    document.documentElement.style.setProperty('--s', s.toFixed(3));
    this.s = s;
    // touch controls: sized for the thumb, shrunk on short landscape phones
    const ts = clamp(Math.min(w / 860, h / 470) * 1.15, 0.7, 1.4);
    document.documentElement.style.setProperty('--ts', ts.toFixed(3));
  }

  // --------------------------------------------------------------- stats
  updateStats() {
    const g = this.g, P = g.player, S = g.state, st = P.stats;
    const hpF = clamp(P.hp / st.maxHp, 0, 1);
    this.hpFill.style.width = (hpF * 100).toFixed(1) + '%';
    this.hpLag.style.width = (hpF * 100).toFixed(1) + '%';
    this.hpTxt.textContent = `${Math.ceil(P.hp)} / ${Math.round(st.maxHp)}`;
    this.lvlEl.textContent = S.level;
    this.xpFill.style.width = (clamp(S.xp / g.xpFor(S.level), 0, 1) * 100).toFixed(1) + '%';
    let pots = '';
    for (let i = 0; i < S.maxPotions; i++) pots += `<div class="flask${i < S.potions ? '' : ' empty'}"></div>`;
    this.potEl.innerHTML = pots + '<span class="key">[R]</span>';
    this.purse.querySelector('.gold').textContent = S.gold;
    this.purse.querySelector('.stones').textContent = S.sunstones.length ? `✦ Sunstones ${S.sunstones.length} / 10` : '';
  }
  frame(dt) {
    const g = this.g, P = g.player, st = P.stats;
    this.stFill.style.width = (clamp(P.stamina / st.maxSt, 0, 1) * 100).toFixed(1) + '%';
    const hpF = clamp(P.hp / st.maxHp, 0, 1);
    if (Math.abs(hpF - this.lastHp) > 0.002) { this.lastHp = hpF; this.hpFill.style.width = (hpF * 100).toFixed(1) + '%'; this.hpLag.style.width = (hpF * 100).toFixed(1) + '%'; this.hpTxt.textContent = `${Math.ceil(P.hp)} / ${Math.round(st.maxHp)}`; }
    const hr = g.day.hour;
    const hh = Math.floor(hr), mm = Math.floor((hr - hh) * 6) * 10;
    this.purse.querySelector('.day').textContent = `Day ${g.day.dayCount} · ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}${g.day.isNight ? ' ☾' : ' ☀'}`;
    this.updateCompass();
    this.updateWaypoint(dt);
    this.updateFloats(dt);
    // hints
    this.hintT -= dt;
    if (this.hintT <= 0) {
      this.hintEl.classList.remove('on');
      if (this.hintQueue.length && this.hintT < -0.5 && !g.tutorial?.active) { const t = this.hintQueue.shift(); this.hintEl.innerHTML = t; this.hintEl.classList.add('on'); this.hintT = 6.5; }
    }
    this.clickPlay.style.display = (!g.input.locked && !g.input.freeMouse && !g.input.touch && !this.modal && !P.dead) ? 'block' : 'none';
    if (g.input.everLocked) this.clickPlay.textContent = 'Click to resume';
  }

  flashStamina() { this.stBar.classList.remove('flash'); void this.stBar.offsetWidth; this.stBar.classList.add('flash'); }

  // --------------------------------------------------------------- compass
  updateCompass() {
    const g = this.g, P = g.player;
    const W = this.compass.clientWidth, fovDeg = 170;
    const heading = ((-P.yaw * 180 / Math.PI) % 360 + 360) % 360; // 0 = north (-z)
    const place = (el, ang) => {
      let d = ((ang - heading + 540) % 360) - 180;
      if (Math.abs(d) > fovDeg / 2) { el.style.display = 'none'; return false; }
      el.style.display = ''; el.style.left = (W / 2 + d / (fovDeg / 2) * (W / 2)) + 'px';
      el.style.opacity = (1 - Math.pow(Math.abs(d) / (fovDeg / 2), 3)).toFixed(2);
      return true;
    };
    for (const [e, a] of this.cards) place(e, a);
    for (const [e, a] of this.ticks) place(e, a);
    // markers
    const want = g.compassMarkers();
    const seen = new Set();
    for (const m of want) {
      let el = this.markers.get(m.id);
      if (!el) { el = h('div', 'mk ' + (m.cls || '')); this.cStrip.appendChild(el); this.markers.set(m.id, el); }
      seen.add(m.id);
      const dx = m.x - P.pos.x, dz = m.z - P.pos.z, dist = Math.hypot(dx, dz);
      const ang = (Math.atan2(dx, -dz) * 180 / Math.PI + 360) % 360;
      const html = m.icon + (m.cls === 'quest' || m.showDist ? `<small>${Math.round(dist)}m</small>` : '');
      if (el._h !== html) { el.innerHTML = html; el._h = html; }
      place(el, ang);
    }
    for (const [id, el] of this.markers) if (!seen.has(id)) { el.remove(); this.markers.delete(id); }
  }

  // --------------------------------------------------------------- tracker
  setQuest(chap, title, objs, bounty) {
    const t = this.tracker;
    const qt = t.querySelector('.qt');
    if (qt.textContent !== title) { t.classList.remove('flash'); void t.offsetWidth; t.classList.add('flash'); }
    t.querySelector('.chap').textContent = chap || '';
    qt.textContent = title || '';
    t.querySelector('.objs').innerHTML = (objs || []).map((o) => `<div class="obj${o.done ? ' done' : ''}">${o.text}</div>`).join('');
    t.querySelector('.bounty').textContent = bounty || '';
    t.querySelector('.bounty').style.display = bounty ? '' : 'none';
  }

  // --------------------------------------------------------------- messages
  toast(text, cls = '', dur = 3.2) {
    const e = h('div', 'toast px-frame ' + cls, text);
    this.toasts.appendChild(e);
    while (this.toasts.children.length > 5) this.toasts.firstChild.remove();
    setTimeout(() => { e.classList.add('out'); setTimeout(() => e.remove(), 450); }, dur * 1000);
    if (cls === 'gold' || cls === 'good' || cls === 'magic') this.g.audio.play('toast', 0.6);
  }
  showBanner(big, sub, epic = false, dur = 4) {
    this.banner.className = 'banner' + (epic ? ' epic' : '');
    this.banner.innerHTML = `<div class="big title-font">${big}</div><span class="orn"></span><div class="sub">${sub || ''}</div>`;
    void this.banner.offsetWidth;
    this.banner.classList.add('on');
    clearTimeout(this.bannerTO);
    this.bannerTO = setTimeout(() => this.banner.classList.remove('on'), dur * 1000);
  }
  hint(id, html, force = false) {
    if (!force && this.shownHints.has(id)) return;
    this.shownHints.add(id);
    this.g.state.hints = [...this.shownHints];
    if (this.hintQueue.length < 4) this.hintQueue.push(html);
  }
  setPrompt(key, text) {
    if (!text) { this.prompt.classList.remove('on'); return; }
    const k = this.g.input.touch && key === 'E' ? 'E' : key;
    const html = `<span class="k">${k}</span>${text}`;
    if (this.prompt._h !== html) { this.prompt.innerHTML = html; this.prompt._h = html; }
    this.prompt.classList.add('on');
  }
  hitMarker(crit) {
    this.hitmark.className = 'hitmark' + (crit ? ' crit' : '');
    void this.hitmark.offsetWidth;
    this.hitmark.classList.add('on');
  }

  floatText(text, x, y, z, cls = 'dmg') {
    const e = h('div', 'float ' + cls, text);
    this.floatLayer.appendChild(e);
    this.floats.push({ e, x: x + (Math.random() - 0.5) * 0.4, y, z: z + (Math.random() - 0.5) * 0.4, t: 0, life: cls === 'parry' ? 1.2 : 0.95, vy: 1.4 });
    if (this.floats.length > 30) { const f = this.floats.shift(); f.e.remove(); }
  }
  bubble(actor, text) {
    for (const b of this.bubbles) if (b.a === actor) { b.e.remove(); b.t = 99; }
    const e = h('div', 'bubble', `<span class="who">${actor.name}</span>${text}`);
    this.floatLayer.appendChild(e);
    this.bubbles.push({ e, a: actor, t: 0, life: 3.8 + text.length * 0.03 });
  }
  updateWaypoint(dt) {
    const g = this.g, P = g.player, t = g.questTarget();
    const hide = !t || P.dead || this.modal || g.tutorial?.active || !g.started;
    this.wpA = clamp((this.wpA || 0) + (hide ? -dt : dt) * 3, 0, 1);
    if (this.wpA <= 0) { if (this.wp.style.display !== 'none') this.wp.style.display = 'none'; return; }
    if (hide && !this.wpLast) return;
    const tgt = hide ? this.wpLast : t;
    this.wpLast = tgt;
    // height: over an NPC's head, or hovering above a spot on the map
    const y = tgt.y !== undefined ? tgt.y + (tgt.isVector3 ? 2.75 : 1.4) : g.terrain.getHeight(tgt.x, tgt.z) + 3.4;
    const dist = Math.hypot(tgt.x - P.pos.x, tgt.z - P.pos.z);
    const cam = g.camera, W = window.innerWidth, H = window.innerHeight;
    cam.updateMatrixWorld();
    _v.set(tgt.x, y, tgt.z).applyMatrix4(cam.matrixWorldInverse);
    const behind = _v.z > -0.1;
    _v.set(tgt.x, y, tgt.z).project(cam);
    let sx = (_v.x * 0.5 + 0.5) * W, sy = (-_v.y * 0.5 + 0.5) * H;
    const m = Math.max(46, 70 * (this.s || 1));
    const onScreen = !behind && sx > m && sx < W - m && sy > m && sy < H - m;
    let rot = 0, scale = clamp(1.3 - dist / 220, 0.95, 1.25), alpha = this.wpA * clamp((dist - 2.5) / 2.5, 0, 1);
    if (!onScreen) {
      // pin to the screen edge and point the way to turn
      let dx, dy;
      if (behind) { _v.set(tgt.x, y, tgt.z).applyMatrix4(cam.matrixWorldInverse); dx = Math.sign(_v.x) || 1; dy = 0; }
      else { dx = sx - W / 2; dy = sy - H / 2; }
      const k = Math.min((W / 2 - m) / Math.max(1e-3, Math.abs(dx)), (H / 2 - m) / Math.max(1e-3, Math.abs(dy)));
      sx = W / 2 + dx * k; sy = H / 2 + dy * k;
      rot = Math.atan2(-dx, dy) * 180 / Math.PI;
      scale = 0.85; alpha = this.wpA;
    }
    if (this.wp.style.display !== 'block') this.wp.style.display = 'block';
    this.wp.classList.toggle('edge', !onScreen);
    this.wp.style.opacity = alpha.toFixed(2);
    this.wp.style.transform = `translate(${sx.toFixed(0)}px, ${sy.toFixed(0)}px) translate(-50%, -100%) scale(${scale.toFixed(2)})`;
    this.wpIn.style.transform = `rotate(${rot.toFixed(0)}deg)`;
    const dtext = onScreen && dist > 12 ? Math.round(dist) + 'm' : '';
    if (this.wpD.textContent !== dtext) this.wpD.textContent = dtext;
  }

  updateFloats(dt) {
    const cam = this.g.camera, W = window.innerWidth, H = window.innerHeight;
    this.floats = this.floats.filter((f) => {
      f.t += dt; f.y += f.vy * dt; f.vy *= Math.exp(-dt * 2.5);
      if (f.t > f.life) { f.e.remove(); return false; }
      _v.set(f.x, f.y, f.z).project(cam);
      if (_v.z > 1) { f.e.style.display = 'none'; return true; }
      f.e.style.display = '';
      const sx = (_v.x * 0.5 + 0.5) * W, sy = (-_v.y * 0.5 + 0.5) * H;
      const pop = f.t < 0.1 ? 1 + (0.1 - f.t) * 6 : 1;
      f.e.style.transform = `translate(-50%, -50%) translate(${sx.toFixed(0)}px, ${sy.toFixed(0)}px) scale(${pop.toFixed(2)})`;
      f.e.style.opacity = f.t > f.life - 0.3 ? ((f.life - f.t) / 0.3).toFixed(2) : '1';
      return true;
    });
    this.bubbles = this.bubbles.filter((b) => {
      b.t += dt;
      if (b.t > b.life) { b.e.remove(); return false; }
      const p = b.a.pos;
      _v.set(p.x, p.y + 2.3 * (b.a.o?.scale || 1), p.z).project(cam);
      const dist = Math.hypot(p.x - this.g.player.pos.x, p.z - this.g.player.pos.z);
      if (_v.z > 1 || dist > 14) { b.e.style.display = 'none'; return true; }
      b.e.style.display = '';
      const sx = (_v.x * 0.5 + 0.5) * W, sy = (-_v.y * 0.5 + 0.5) * H;
      b.e.style.transform = `translate(-50%, -100%) translate(${sx.toFixed(0)}px, ${sy.toFixed(0)}px)`;
      b.e.style.opacity = b.t > b.life - 0.4 ? ((b.life - b.t) / 0.4).toFixed(2) : '1';
      return true;
    });
  }

  bossBar(enemy) {
    if (!enemy) { this.boss.classList.remove('on'); this.bossEnemy = null; return; }
    if (this.bossEnemy !== enemy) { this.boss.querySelector('.name').textContent = enemy.name; this.bossEnemy = enemy; }
    this.boss.classList.add('on');
    const f = clamp(enemy.hp / enemy.maxHp, 0, 1) * 100;
    this.boss.querySelector('.fill').style.width = f.toFixed(1) + '%';
    this.boss.querySelector('.lag').style.width = f.toFixed(1) + '%';
  }

  // --------------------------------------------------------------- modals
  openModal(el, opts = {}) {
    this.closeModal(true);
    const bg = h('div', 'modal-bg');
    if (opts.clear) bg.style.background = 'transparent';
    bg.appendChild(el);
    this.root.appendChild(bg);
    this.modal = { bg, onClose: opts.onClose, kind: opts.kind };
    this.g.input.uiOpen = true;
    this.g.input.exitLock();
    this.g.audio.play('uiOpen');
    this.g.platform.gameplayStop();
    return bg;
  }
  closeModal(silent = false) {
    if (!this.modal) return;
    const m = this.modal; this.modal = null;
    m.bg.remove();
    this.g.input.uiOpen = false;
    m.onClose?.();
    if (!this.modal && !this.g.player.dead && !this.g.paused) this.g.platform.gameplayStart();
    if (!silent && !this.g.input.touch) this.g.input.requestLock();
  }

  // Dialog with typewriter text and options: lines = [{who, text, opts:[{label, fn, next}]}]
  dialog(lines, done) {
    const g = this.g;
    let i = 0;
    const box = h('div', 'panel dialog px-frame');
    const finish = () => { clearInterval(this.typeIv); this.dialogNext = null; this.closeModal(true); done?.(); };
    const show = () => {
      const L = lines[i];
      box.innerHTML = `<div class="who title-font"></div><div class="txt"></div><div class="opts"></div>${L.opts ? '' : '<div class="cont">click / E to continue ▸</div>'}`;
      box.querySelector('.who').textContent = L.who;
      const txt = box.querySelector('.txt');
      let n = 0; const full = L.text;
      clearInterval(this.typeIv);
      this.typeIv = setInterval(() => { n += 2; txt.textContent = full.slice(0, n); if (n >= full.length) clearInterval(this.typeIv); }, 16);
      box._skip = () => { if (n < full.length) { n = full.length; txt.textContent = full; clearInterval(this.typeIv); return true; } return false; };
      const opts = box.querySelector('.opts');
      (L.opts || []).forEach((o, k) => {
        const b = h('button', 'btn' + (o.ad ? ' ad' : ''), `${k + 1}. ${o.label}${o.right ? `<span class="r">${o.right}</span>` : ''}`);
        if (o.disabled) b.disabled = true;
        b.onclick = (e) => {
          e.stopPropagation(); g.audio.play('ui');
          if (o.next) { i++; if (i < lines.length) { o.fn?.(); show(); return; } }
          finish(); o.fn?.();
          if (!this.modal && !g.input.touch) g.input.requestLock();
        };
        opts.appendChild(b);
      });
      box._opts = L.opts;
    };
    const next = () => {
      if (box._skip && box._skip()) return;
      if (box._opts) return;
      i++;
      if (i >= lines.length) { finish(); if (!this.modal && !g.input.touch) g.input.requestLock(); return; }
      show();
    };
    box.onclick = () => next();
    this.dialogNext = (k) => {
      if (k !== undefined && box._opts && box._opts[k] && !box._opts[k].disabled) { box.querySelectorAll('.opts .btn')[k]?.click(); return; }
      next();
    };
    this.openModal(box, { clear: true, kind: 'dialog' });
    show();
  }
}
