// Entry point: loading screen → CrazyGames SDK → build the vale → straight
// into gameplay (no title menu).
import './ui/style.css';
import { Platform } from './platform/crazygames.js';
import { Game } from './game/game.js';

const loading = document.createElement('div');
loading.id = 'loading';
loading.innerHTML = `<div class="inner"><div class="crest"></div><div class="t1">Knight of<br>Merrowdale</div><div class="t2">A tale of the Vale</div><div class="lb"><i></i></div><div class="st">Preparing…</div></div>`;
document.body.appendChild(loading);
const bar = loading.querySelector('.lb i'), status = loading.querySelector('.st');
const progress = (p, s) => { bar.style.width = Math.round(p * 100) + '%'; if (s) status.textContent = s; };

async function boot() {
  const platform = new Platform();
  progress(0.02, 'Summoning the herald…');
  await platform.init();
  platform.loadingStart();
  const game = new Game(platform);
  window.__game = game;
  try {
    await game.load(progress);
  } catch (e) {
    console.error(e);
    status.textContent = 'Your browser could not start the game (WebGL2 is required).';
    platform.loadingStop();
    return;
  }
  platform.loadingStop();
  loading.style.opacity = '0';
  setTimeout(() => loading.remove(), 900);
  game.start();
  // audio may only start after a user gesture
  const unlock = () => { game.audio.init(); game.applySettings(); if (game.sdkMuted) game.audio.setMuted(true); };
  for (const ev of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(ev, unlock, { once: false, passive: true });
  window.__ready = true;
}
boot();
