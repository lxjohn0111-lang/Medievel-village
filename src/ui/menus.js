// Shop, perk selection, map & journal, pause/settings, death and ending screens.
import { SWORDS, SHIELDS, ARMORS } from '../entities/models.js';
import { PERKS, STEPS, PLACE_INFO } from '../game/story.js';
import { PLACES, ROADS, WORLD, riverX, riverWidth, RIVER_Z0, RIVER_Z1 } from '../world/layout.js';
import { LAKE_LEVEL } from '../world/terrain.js';

const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };

// ------------------------------------------------------------------ shops
export function openSmith(g) {
  const S = g.state;
  const panel = h('div', 'panel shop px-frame');
  const render = () => {
    const rows = [];
    const tierRow = (list, cur, key, icon, stat) => list.forEach((it, i) => {
      if (i === 0) return;
      const owned = cur >= i;
      const canBuy = !owned && S.gold >= it.cost;
      rows.push(`<div class="row"><div class="ic">${icon}</div><div class="info"><div class="nm">${it.name}</div><div class="ds">${stat(it)}</div></div>${owned ? '<div class="owned">✓ Owned</div>' : `<button class="btn" data-k="${key}" data-i="${i}" ${canBuy ? '' : 'disabled'}>${it.cost} g</button>`}</div>`);
    });
    tierRow(SWORDS, S.sword, 'sword', '⚔', (s) => `Damage ${s.dmg}${s.glow ? ' · sun-forged, glows like dawn' : ''}`);
    tierRow(SHIELDS, S.shield, 'shield', '⛨', (s) => `Blocks ${Math.round(s.block * 100)}% of a blow`);
    tierRow(ARMORS, S.armor, 'armor', '♜', (a) => `Reduces damage taken by ${Math.round(a.def * 100)}%`);
    panel.innerHTML = `<h2 class="title-font">Holt's Forge</h2><div class="sub">"Good steel never goes out of fashion."</div><div class="purse-line">Your purse: ${S.gold} gold</div>${rows.join('')}<button class="btn close" style="text-align:center;margin-top:14px">Leave the forge</button>`;
    panel.querySelectorAll('button[data-k]').forEach((b) => b.onclick = () => {
      const k = b.dataset.k, i = +b.dataset.i, list = k === 'sword' ? SWORDS : k === 'shield' ? SHIELDS : ARMORS;
      if (S.gold < list[i].cost) { g.audio.play('denied'); return; }
      S.gold -= list[i].cost; S[k] = i;
      g.audio.play('buy'); g.audio.play('clang', 0.5);
      g.equipChanged();
      g.hud.toast(`Equipped: ${list[i].name}`, 'gold');
      g.save();
      render();
    });
    panel.querySelector('.close').onclick = () => g.hud.closeModal();
  };
  render();
  g.hud.openModal(panel, { kind: 'shop' });
}

export function openMerchant(g) {
  const S = g.state;
  const panel = h('div', 'panel shop px-frame');
  const render = () => {
    const adReady = g.platform.available && Date.now() - (g.lastFreeRefill || 0) > 4 * 60 * 1000;
    const items = [
      { id: 'potion', ic: '<div class="flask-ic">♥</div>', nm: 'Healing Draught', ds: `Restores health over a few breaths · carrying ${S.potions}/${S.maxPotions}`, cost: 30, ok: S.potions < S.maxPotions },
      { id: 'fill', ic: '♥♥', nm: 'Fill every flask', ds: 'Top up all of your draughts at once', cost: 30 * (S.maxPotions - S.potions), ok: S.potions < S.maxPotions },
      { id: 'belt', ic: '⚗', nm: 'Bandolier', ds: `+1 flask slot (max 7) · now ${S.maxPotions}`, cost: 80 + (S.maxPotions - 3) * 70, ok: S.maxPotions < 7 },
      { id: 'stonemap', ic: '✦', nm: "Warden's Star-Chart", ds: 'Marks every unclaimed Sunstone on your compass and map', cost: 160, ok: !S.stoneMap, owned: S.stoneMap },
      { id: 'chestmap', ic: '⚿', nm: "Treasure-hunter's Notes", ds: 'Marks hidden chests on your compass and map', cost: 120, ok: !S.chestMap, owned: S.chestMap },
    ];
    const rows = items.map((it) => `<div class="row"><div class="ic">${it.ic}</div><div class="info"><div class="nm">${it.nm}</div><div class="ds">${it.ds}</div></div>${it.owned ? '<div class="owned">✓ Owned</div>' : `<button class="btn" data-id="${it.id}" data-c="${it.cost}" ${it.ok && S.gold >= it.cost ? '' : 'disabled'}>${it.cost} g</button>`}</div>`);
    if (g.platform.available) rows.push(`<div class="row"><div class="ic">▶</div><div class="info"><div class="nm">Odo's Favour</div><div class="ds">Watch a short ad to refill every flask for free</div></div><button class="btn ad" data-id="ad" ${adReady && S.potions < S.maxPotions ? '' : 'disabled'}>Free</button></div>`);
    panel.innerHTML = `<h2 class="title-font">Odo's Wares</h2><div class="sub">"Potions, charts, curiosities — all genuine, mostly."</div><div class="purse-line">Your purse: ${S.gold} gold</div>${rows.join('')}<button class="btn close" style="text-align:center;margin-top:14px">Farewell</button>`;
    panel.querySelectorAll('button[data-id]').forEach((b) => b.onclick = async () => {
      const id = b.dataset.id, cost = +b.dataset.c;
      if (id === 'ad') {
        b.disabled = true;
        const r = await g.rewardedAd();
        if (r === 'ok') { S.potions = S.maxPotions; g.lastFreeRefill = Date.now(); g.hud.toast('Odo fills your flasks. "A pleasure, ser!"', 'good'); g.audio.play('buy'); }
        else g.hud.toast('The ad could not be shown right now.', 'warn');
        g.hud.updateStats(); render(); return;
      }
      if (S.gold < cost) { g.audio.play('denied'); return; }
      S.gold -= cost;
      if (id === 'potion') S.potions++;
      if (id === 'fill') S.potions = S.maxPotions;
      if (id === 'belt') { S.maxPotions++; S.potions++; }
      if (id === 'stonemap') S.stoneMap = true;
      if (id === 'chestmap') S.chestMap = true;
      g.audio.play('buy'); g.audio.play('coin', 0.6);
      g.hud.updateStats(); g.save(); render();
    });
    panel.querySelector('.close').onclick = () => g.hud.closeModal();
  };
  render();
  g.hud.openModal(panel, { kind: 'shop' });
}

// ------------------------------------------------------------------ perks
export function openPerks(g) {
  const S = g.state;
  if (S.pendingPerks <= 0) return;
  const avail = PERKS.filter((p) => (S.perks[p.id] || 0) < p.max);
  const pick = [];
  while (pick.length < 3 && avail.length) pick.push(avail.splice(Math.floor(Math.random() * avail.length), 1)[0]);
  const wrap = h('div', 'panel perks');
  wrap.innerHTML = `<h2 class="title-font">Level ${S.level}</h2><div class="sub">Choose a boon${S.pendingPerks > 1 ? ` · ${S.pendingPerks} to choose` : ''}</div><div class="cards"></div>`;
  const cards = wrap.querySelector('.cards');
  pick.forEach((p, k) => {
    const c = h('div', 'perk px-frame', `<div class="ic">${p.icon}</div><div class="nm title-font">${p.name}</div><div class="ds">${p.desc}</div><div class="rank">Rank ${(S.perks[p.id] || 0) + 1} / ${p.max} · [${k + 1}]</div>`);
    c.onclick = () => choose(p);
    cards.appendChild(c);
  });
  const choose = (p) => {
    S.perks[p.id] = (S.perks[p.id] || 0) + 1;
    S.pendingPerks--;
    g.audio.play('levelup');
    if (p.id === 'vigor') g.player.hp += 25;
    if (p.id === 'endurance') g.player.stamina += 20;
    g.hud.toast(`${p.name} — rank ${S.perks[p.id]}`, 'magic');
    g.hud.updateStats(); g.save();
    g.hud.closeModal();
    if (S.pendingPerks > 0) setTimeout(() => openPerks(g), 250);
  };
  g.perkKeys = (k) => { if (pick[k]) choose(pick[k]); };
  g.hud.openModal(wrap, { kind: 'perks', onClose: () => { g.perkKeys = null; } });
}

// ------------------------------------------------------------------ map
let mapCache = null;
function buildMapCanvas(g) {
  if (mapCache) return mapCache;
  const N = 320, cv = document.createElement('canvas'); cv.width = N; cv.height = N;
  const ctx = cv.getContext('2d'), img = ctx.createImageData(N, N), d = img.data;
  const half = WORLD.half, sc = (WORLD.size) / N;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = -half + (i + 0.5) * sc, z = -half + (j + 0.5) * sc;
    const y = g.terrain.getHeight(x, z);
    const hx = g.terrain.getHeight(x + sc, z), hz = g.terrain.getHeight(x, z + sc);
    const shade = Math.max(0.55, Math.min(1.25, 1 + (y - hx) * 0.25 + (y - hz) * 0.25));
    let c;
    const w = g.terrain.waterAt(x, z);
    if (w > -Infinity) c = [70, 110, 150];
    else if (y > 60) c = [228, 226, 236];
    else if (y > 26) c = [138, 126, 118];
    else {
      const s = g.terrain.splatAt(x, z);
      if (s.cobble > 0.3) c = [168, 150, 128];
      else if (s.dirt > 0.3) c = [176, 140, 92];
      else if (s.field > 0.3) c = [212, 180, 92];
      else { const f = s.forest ?? 0; c = [112 - f * 40, 140 - f * 40, 72 - f * 18]; }
    }
    const k = (j * N + i) * 4;
    // parchment tint
    d[k] = Math.min(255, c[0] * shade * 0.85 + 34); d[k + 1] = Math.min(255, c[1] * shade * 0.85 + 26); d[k + 2] = Math.min(255, c[2] * shade * 0.8 + 14); d[k + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  mapCache = { cv, N, sc, half };
  return mapCache;
}

export function openMap(g) {
  const S = g.state;
  const panel = h('div', 'panel map px-frame');
  const cache = buildMapCanvas(g);
  const cv = document.createElement('canvas'); cv.width = 640; cv.height = 640;
  const ctx = cv.getContext('2d'); ctx.imageSmoothingEnabled = false;
  ctx.drawImage(cache.cv, 0, 0, 640, 640);
  const toM = (x, z) => [(x + cache.half) / WORLD.size * 640, (z + cache.half) / WORLD.size * 640];
  // houses as tiny blocks
  ctx.fillStyle = '#5a3424';
  for (const b of g.plan.houses) { const [px, pz] = toM(b.x, b.z); ctx.fillRect(Math.round(px) - 2, Math.round(pz) - 2, 4, 4); }
  ctx.font = '13px "Pixelify Sans", monospace'; ctx.textAlign = 'center';
  for (const info of PLACE_INFO) {
    const p = PLACES[info.key]; const [px, pz] = toM(p.x, p.z);
    const known = S.discovered.includes(info.key);
    ctx.fillStyle = '#1a1014'; ctx.fillText(known ? `${info.icon} ${p.name}` : '?', px + 1, pz + 1);
    ctx.fillStyle = known ? '#f4e6c4' : '#a89880'; ctx.fillText(known ? `${info.icon} ${p.name}` : '?', px, pz);
  }
  const dot = (x, z, col, r = 4, star = false) => { const [px, pz] = toM(x, z); ctx.fillStyle = '#1a1014'; ctx.fillRect(px - r - 1, pz - r - 1, r * 2 + 2, r * 2 + 2); ctx.fillStyle = col; ctx.fillRect(px - r, pz - r, r * 2, r * 2); if (star) { ctx.fillRect(px - r - 3, pz - 1, r * 2 + 6, 2); ctx.fillRect(px - 1, pz - r - 3, 2, r * 2 + 6); } };
  if (S.stoneMap) for (const s of g.props.stones) if (s.m.visible) dot(s.it.x, s.it.z, '#7ad8ff', 3, true);
  if (S.chestMap) for (const c of g.props.chests) if (!c.it.done) dot(c.it.x, c.it.z, '#e8b84a', 3);
  const tgt = g.questTarget();
  if (tgt) dot(tgt.x, tgt.z, '#ffd040', 5, true);
  // player arrow
  const [ppx, ppz] = toM(g.player.pos.x, g.player.pos.z);
  ctx.save(); ctx.translate(ppx, ppz); ctx.rotate(-g.player.yaw);
  ctx.fillStyle = '#1a1014'; ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(8, 8); ctx.lineTo(-8, 8); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ff5040'; ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(5, 5); ctx.lineTo(-5, 5); ctx.closePath(); ctx.fill();
  ctx.restore();
  const step = STEPS[S.step];
  panel.appendChild(cv);
  const side = h('div', 'map-side', `<h2 class="title-font">The Vale of Merrowdale</h2>`);
  panel.appendChild(side);
  side.appendChild(h('div', 'legend', `<span style="color:#ff5040">You</span><span style="color:#ffd040">Objective</span>${S.stoneMap ? '<span style="color:#7ad8ff">Sunstone</span>' : ''}${S.chestMap ? '<span style="color:#e8b84a">Chest</span>' : ''}`));
  side.appendChild(h('div', 'qlog', `<b style="color:var(--gold)">${step.chap} — ${step.title}</b><br>${step.objs(g).map((o) => (o.done ? '✓ ' : '◆ ') + o.text).join('<br>')}${S.bounty ? `<br><span style="color:#d8b0ff">✦ Bounty: ${S.bounty.title} ${S.bounty.prog}/${S.bounty.count}</span>` : ''}<br><span style="opacity:.7">Kills ${S.kills} · Sunstones ${S.sunstones.length}/10 · Chests ${S.chests.length}/12 · Level ${S.level}</span>`));
  const close = h('button', 'btn', 'Close [M]'); close.style.textAlign = 'center'; close.onclick = () => g.hud.closeModal();
  side.appendChild(close);
  g.hud.openModal(panel, { kind: 'map' });
}

// ------------------------------------------------------------------ pause
export function openPause(g) {
  const panel = h('div', 'panel pause px-frame');
  const set = g.settings;
  const render = (tab = 'main') => {
    if (tab === 'main') {
      panel.innerHTML = `<h2 class="title-font">Paused</h2>
        <button class="btn" data-a="resume" style="text-align:center">Resume the Quest</button>
        <button class="btn" data-a="map">Map & Journal</button>
        <button class="btn" data-a="settings">Settings</button>
        <button class="btn" data-a="controls">Controls</button>
        <button class="btn" data-a="training">Training dummy</button>
        <button class="btn" data-a="restart" style="opacity:.8">Begin a new journey…</button>`;
    } else if (tab === 'settings') {
      const sl = (k, label, min, max, stepv) => `<div class="set"><span>${label}</span><input type="range" min="${min}" max="${max}" step="${stepv}" value="${set[k]}" data-k="${k}"></div>`;
      panel.innerHTML = `<h2 class="title-font">Settings</h2>
        ${sl('master', 'Master volume', 0, 1, 0.05)}${sl('music', 'Music', 0, 1, 0.05)}${sl('sfx', 'Effects', 0, 1, 0.05)}${sl('sens', 'Mouse sensitivity', 0.2, 3, 0.05)}
        <div class="set"><span>Pixel size</span><span class="tabs">${[2, 3, 4].map((p) => `<button class="btn${set.pixel === p ? ' sel' : ''}" data-px="${p}" style="width:auto;margin:0;padding:4px 10px">${p === 2 ? 'Fine' : p === 3 ? 'Classic' : 'Chunky'}</button>`).join('')}</span></div>
        <div class="set"><span>Shadows & grass</span><span class="tabs">${['low', 'high'].map((q) => `<button class="btn${set.quality === q ? ' sel' : ''}" data-q="${q}" style="width:auto;margin:0;padding:4px 10px">${q === 'low' ? 'Fast' : 'Beautiful'}</button>`).join('')}</span></div>
        <div class="set"><span>Invert mouse Y</span><button class="btn${set.invertY ? ' sel' : ''}" data-inv="1" style="width:auto;margin:0;padding:4px 10px">${set.invertY ? 'On' : 'Off'}</button></div>
        <button class="btn" data-a="main" style="text-align:center">Back</button>`;
      panel.querySelectorAll('input[type=range]').forEach((r) => r.oninput = () => { set[r.dataset.k] = +r.value; g.applySettings(); });
      panel.querySelectorAll('[data-px]').forEach((b) => b.onclick = () => { set.pixel = +b.dataset.px; g.applySettings(); render('settings'); });
      panel.querySelectorAll('[data-q]').forEach((b) => b.onclick = () => { set.quality = b.dataset.q; g.applySettings(); render('settings'); });
      panel.querySelector('[data-inv]').onclick = () => { set.invertY = !set.invertY; g.applySettings(); render('settings'); };
    } else if (tab === 'controls') {
      panel.innerHTML = `<h2 class="title-font">Controls</h2><div class="controls">
        <b>WASD / arrows</b> move<br><b>Mouse</b> look<br><b>Shift</b> sprint<br><b>Space</b> jump<br><b>C / Q</b> dodge roll<br>
        <b>Left click</b> strike (chain 3)<br><b>Hold left</b> charged heavy blow<br><b>Right click</b> raise shield<br><b>Block just in time</b> PARRY<br><b>Left while blocking</b> shield bash<br>
        <b>E</b> talk / interact<br><b>R / F</b> drink a draught<br><b>M / Tab</b> map & journal<br><b>P / Esc</b> pause</div>
        <button class="btn" data-a="main" style="text-align:center">Back</button>`;
    } else if (tab === 'restart') {
      panel.innerHTML = `<h2 class="title-font">New Journey?</h2><div style="text-align:center;margin-bottom:10px">All progress in this vale will be lost.</div>
        <button class="btn" data-a="doRestart" style="text-align:center;color:#ff8a7a">Yes, begin anew</button><button class="btn" data-a="main" style="text-align:center">No, go back</button>`;
    }
    panel.querySelectorAll('[data-a]').forEach((b) => b.onclick = () => {
      const a = b.dataset.a;
      g.audio.play('ui');
      if (a === 'resume') g.hud.closeModal();
      else if (a === 'map') { g.hud.closeModal(true); openMap(g); }
      else if (a === 'doRestart') g.restart();
      else if (a === 'training') { g.hud.closeModal(); g.tutorial.begin(); }
      else render(a);
    });
  };
  render();
  g.setPaused(true);
  g.hud.openModal(panel, { kind: 'pause', onClose: () => { g.setPaused(false); g.saveSettings(); } });
}

// ------------------------------------------------------------------ death
export function openDeath(g) {
  const panel = h('div', 'panel death px-frame');
  const canAd = g.platform.available;
  const loss = Math.floor(g.state.gold * 0.1);
  panel.innerHTML = `<h2 class="title-font">Thou Art Fallen</h2><div class="sub">${g.deathLine || 'The vale grows darker without its knight.'}</div>
    ${canAd ? '<button class="btn ad" data-a="ad">Rise again where you fell (watch ad)</button>' : ''}
    <button class="btn" data-a="chapel">Awaken at Merrowdale Chapel${loss ? ` (lose ${loss} gold)` : ''}</button>`;
  panel.querySelectorAll('[data-a]').forEach((b) => b.onclick = async () => {
    panel.querySelectorAll('button').forEach((x) => (x.disabled = true));
    if (b.dataset.a === 'ad') {
      const r = await g.rewardedAd();
      if (r === 'ok') { g.hud.closeModal(); g.respawn(true); return; }
      g.hud.toast('No ad available — you awaken at the chapel instead.', 'warn');
    }
    g.state.gold -= loss;
    g.hud.closeModal();
    await g.midgameAd();
    g.respawn(false);
  });
  g.hud.openModal(panel, { kind: 'death' });
}

export function openEnding(g) {
  const wrap = h('div', 'panel ending');
  wrap.innerHTML = `<h1 class="title-font">The Vale is Saved</h1>
    <p>The Hollow Warlord crumbles to ash, and with the first light of dawn the Sunstone beacons blaze across Merrowdale once more.</p>
    <p>Songs will be sung of the knight who walked the long road down from Highwold Ridge.</p>
    <p style="color:var(--gold)">Level ${g.state.level} · ${g.state.kills} foes vanquished · ${g.state.sunstones.length}/10 Sunstones · ${g.state.chests.length}/12 chests</p>
    <div style="max-width:420px;margin:18px auto 0"><button class="btn" data-a="roam" style="text-align:center">Continue exploring the vale</button>
    <button class="btn" data-a="ng" style="text-align:center">A New Dawn — New Game+ (keep your gear, fiercer foes)</button></div>`;
  wrap.querySelector('[data-a=roam]').onclick = () => g.hud.closeModal();
  wrap.querySelector('[data-a=ng]').onclick = () => { g.hud.closeModal(); g.newGamePlus(); };
  g.hud.openModal(wrap, { kind: 'ending' });
}
