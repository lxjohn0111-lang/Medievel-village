// Keyboard, mouse (pointer lock) and touch input, unified into actions.
export class Input {
  constructor(canvas, ui, touchDevice = null) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set();
    this.released = new Set();
    this.mouseDX = 0; this.mouseDY = 0;
    this.lmb = false; this.rmb = false;
    this.locked = false;
    this.sens = 1;
    this.invertY = false;
    this.enabled = true;
    // the platform's device type wins; raw touch detection is only a fallback
    this.touch = touchDevice ?? ('ontouchstart' in window || navigator.maxTouchPoints > 0);
    this.touchMove = { x: 0, y: 0 };
    this.onLockChange = null;
    this.uiOpen = false;
    this.freeMouse = false;

    const prevent = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'KeyQ', 'KeyF', 'KeyE', 'KeyR', 'KeyM', 'ShiftLeft', 'ControlLeft', 'AltLeft']);
    window.addEventListener('keydown', (e) => {
      if (prevent.has(e.code) || e.code.startsWith('Arrow')) e.preventDefault();
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => { this.keys.delete(e.code); this.released.add(e.code); });
    window.addEventListener('blur', () => { this.keys.clear(); this.lmb = this.rmb = false; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('mousedown', (e) => {
      if (!this.locked && !this.touch && !this.freeMouse) { this.requestLock(); if (!this.everLocked) return; }
      if (e.button === 0) { this.lmb = true; this.pressed.add('Mouse0'); }
      if (e.button === 2) { this.rmb = true; this.pressed.add('Mouse2'); }
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0 && this.lmb) { this.lmb = false; this.released.add('Mouse0'); }
      if (e.button === 2 && this.rmb) { this.rmb = false; this.released.add('Mouse2'); }
    });
    window.addEventListener('mousemove', (e) => {
      if (!this.locked && !(this.freeMouse && !this.uiOpen)) return;
      this.mouseDX += e.movementX; this.mouseDY += e.movementY;
    });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      if (this.locked) this.everLocked = true;
      if (!this.locked) { this.lmb = this.rmb = false; }
      this.onLockChange?.(this.locked);
    });
    // Pointer lock refused (e.g. inside a sandboxed frame): fall back to a free
    // cursor whose movement still turns the camera, so the game stays playable.
    document.addEventListener('pointerlockerror', () => { if (!this.everLocked && !this.touch) this.freeMouse = true; });
    window.addEventListener('wheel', (e) => { if (this.locked) e.preventDefault(); }, { passive: false });
    if (this.touch) this._buildTouch(ui);
  }

  requestLock() {
    if (this.touch || this.uiOpen) return;
    const plain = () => {
      try {
        const q = this.canvas.requestPointerLock();
        if (q && q.catch) q.catch(() => { if (!this.everLocked) this.freeMouse = true; });
      } catch (e) { if (!this.everLocked) this.freeMouse = true; }
    };
    try {
      const p = this.canvas.requestPointerLock({ unadjustedMovement: true });
      if (p && p.catch) p.catch(plain);
    } catch (e) { plain(); }
  }
  exitLock() { if (document.pointerLockElement) document.exitPointerLock(); }

  down(code) { return this.enabled && this.keys.has(code); }
  hit(code) { return this.enabled && this.pressed.has(code); }
  up(code) { return this.released.has(code); }

  get moveX() { if (!this.enabled) return 0; let x = (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) - (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0); return x || this.touchMove.x; }
  get moveY() { if (!this.enabled) return 0; let y = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) - (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0); return y || this.touchMove.y; }
  get attackHeld() { return this.enabled && (this.lmb || this.tAttack); }
  get blockHeld() { return this.enabled && (this.rmb || this.tBlock); }
  get sprint() { return this.enabled && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.tSprint); }

  endFrame() { this.pressed.clear(); this.released.clear(); this.mouseDX = 0; this.mouseDY = 0; }

  // ---------------------------------------------------------------- touch
  _buildTouch(ui) {
    const root = document.createElement('div');
    root.className = 'touch';
    root.innerHTML = `
      <div class="stick"><div class="knob"></div></div>
      <div class="tbtn t-attack" data-k="attack">⚔</div>
      <div class="tbtn t-block" data-k="block">🛡</div>
      <div class="tbtn t-jump" data-k="Space">⤒</div>
      <div class="tbtn t-dodge" data-k="KeyQ">↯</div>
      <div class="tbtn t-use" data-k="KeyE">E</div>
      <div class="tbtn t-potion" data-k="KeyR">♥</div>
      <div class="tbtn t-sprint" data-k="sprint">»</div>
      <div class="tbtn t-map" data-k="KeyM">⌖</div>
      <div class="tbtn t-pause" data-k="Escape">II</div>`;
    ui.appendChild(root);
    this.touchRoot = root;
    const stick = root.querySelector('.stick'), knob = root.querySelector('.knob');
    let stickId = null, sx = 0, sy = 0, lookId = null, lx = 0, ly = 0;
    const R = 50;
    stick.addEventListener('touchstart', (e) => { e.preventDefault(); const t = e.changedTouches[0]; stickId = t.identifier; const r = stick.getBoundingClientRect(); sx = r.left + r.width / 2; sy = r.top + r.height / 2; this._stick(t, sx, sy, R, knob); }, { passive: false });
    for (const b of root.querySelectorAll('.tbtn')) {
      const k = b.dataset.k;
      b.addEventListener('touchstart', (e) => {
        e.preventDefault(); b.classList.add('on');
        if (k === 'attack') { this.tAttack = true; this.pressed.add('Mouse0'); }
        else if (k === 'block') { this.tBlock = true; this.pressed.add('Mouse2'); }
        else if (k === 'sprint') { this.tSprint = !this.tSprint; b.classList.toggle('lock', this.tSprint); }
        else { this.pressed.add(k); this.keys.add(k); }
      }, { passive: false });
      b.addEventListener('touchend', (e) => {
        e.preventDefault(); b.classList.remove('on');
        if (k === 'attack') { this.tAttack = false; this.released.add('Mouse0'); }
        else if (k === 'block') { this.tBlock = false; this.released.add('Mouse2'); }
        else if (k !== 'sprint') { this.keys.delete(k); this.released.add(k); }
      }, { passive: false });
    }
    window.addEventListener('touchstart', (e) => {
      for (const t of e.changedTouches) {
        if (t.target.closest && (t.target.closest('.tbtn') || t.target.closest('.stick') || t.target.closest('.panel'))) continue;
        if (lookId === null && t.clientX > window.innerWidth * 0.35) { lookId = t.identifier; lx = t.clientX; ly = t.clientY; }
      }
    }, { passive: true });
    window.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === stickId) this._stick(t, sx, sy, R, knob);
        if (t.identifier === lookId) { this.mouseDX += (t.clientX - lx) * 2.2; this.mouseDY += (t.clientY - ly) * 2.2; lx = t.clientX; ly = t.clientY; }
      }
      if (e.cancelable) e.preventDefault();
    }, { passive: false });
    const end = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === stickId) { stickId = null; this.touchMove.x = 0; this.touchMove.y = 0; knob.style.transform = ''; }
        if (t.identifier === lookId) lookId = null;
      }
    };
    window.addEventListener('touchend', end); window.addEventListener('touchcancel', end);
  }
  _stick(t, sx, sy, R, knob) {
    let dx = t.clientX - sx, dy = t.clientY - sy;
    const d = Math.hypot(dx, dy); if (d > R) { dx *= R / d; dy *= R / d; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    this.touchMove.x = dx / R; this.touchMove.y = -dy / R;
  }
}
