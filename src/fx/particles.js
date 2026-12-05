// CPU-simulated pixel particles (dithered solids + additive glows), ambient
// emitters (fires, chimney smoke, motes, fireflies) and a pooled point-light set.
import * as THREE from 'three';
import { U } from '../render/shared.js';

const VS = /* glsl */ `
attribute vec4 aCol; attribute vec2 aSize; varying vec4 vCol; varying float vShape;
uniform float uScale;
void main(){
  vCol = aCol; vShape = aSize.y;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = max(1.0, aSize.x * uScale / max(-mv.z, 0.05));
}`;
const FS_SOLID = /* glsl */ `
varying vec4 vCol; varying float vShape;
float bayer(vec2 p){ vec2 q = mod(floor(p), 4.0); int i = int(q.x + q.y * 4.0);
  int m[16] = int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5); return (float(m[i]) + 0.5) / 16.0; }
void main(){
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c) * 2.0;
  float a = vCol.a * (vShape > 0.5 ? smoothstep(1.0, 0.55, d) : step(d, 1.0));
  if (a < bayer(gl_FragCoord.xy)) discard;
  gl_FragColor = vec4(vCol.rgb, 1.0);
}`;
const FS_GLOW = /* glsl */ `
varying vec4 vCol; varying float vShape;
void main(){
  vec2 c = abs(gl_PointCoord - 0.5) * 2.0;
  float a;
  if (vShape > 0.5) { a = max(max(1.0 - c.x * 6.0, 0.0) * (1.0 - c.y), max(1.0 - c.y * 6.0, 0.0) * (1.0 - c.x)); a = max(a, smoothstep(0.5, 0.0, length(c))); }
  else a = smoothstep(1.0, 0.3, length(c));
  a *= vCol.a;
  if (a < 0.03) discard;
  gl_FragColor = vec4(vCol.rgb * a, 1.0);
}`;

class Pool {
  constructor(scene, n, additive) {
    this.n = n; this.count = 0;
    this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3);
    this.col = new Float32Array(n * 4); this.size = new Float32Array(n * 2);
    this.life = new Float32Array(n); this.max = new Float32Array(n);
    this.grav = new Float32Array(n); this.drag = new Float32Array(n); this.grow = new Float32Array(n);
    this.base = new Float32Array(n * 4); this.fade = new Float32Array(n);
    const g = new THREE.BufferGeometry();
    this.pa = new THREE.BufferAttribute(this.p, 3); this.ca = new THREE.BufferAttribute(this.col, 4); this.sa = new THREE.BufferAttribute(this.size, 2);
    this.pa.setUsage(THREE.DynamicDrawUsage); this.ca.setUsage(THREE.DynamicDrawUsage); this.sa.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pa); g.setAttribute('aCol', this.ca); g.setAttribute('aSize', this.sa);
    g.setDrawRange(0, 0);
    this.uScale = { value: 300 };
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uScale: this.uScale }, vertexShader: VS, fragmentShader: additive ? FS_GLOW : FS_SOLID,
      transparent: !!additive, depthWrite: !additive, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.mesh = new THREE.Points(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = additive ? 10 : 0;
    scene.add(this.mesh);
  }
  emit(x, y, z, vx, vy, vz, r, g, b, a, size, life, opts = {}) {
    let i = this.count;
    if (i >= this.n) { i = Math.floor(Math.random() * this.n); } else this.count++;
    this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z;
    this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz;
    this.base[i * 4] = r; this.base[i * 4 + 1] = g; this.base[i * 4 + 2] = b; this.base[i * 4 + 3] = a;
    this.size[i * 2] = size; this.size[i * 2 + 1] = opts.shape ?? 0;
    this.life[i] = life; this.max[i] = life;
    this.grav[i] = opts.grav ?? 0; this.drag[i] = opts.drag ?? 0; this.grow[i] = opts.grow ?? 0; this.fade[i] = opts.fade ?? 1;
  }
  update(dt) {
    let n = this.count;
    for (let i = 0; i < n; i++) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        n--;
        if (i !== n) {
          this.p.copyWithin(i * 3, n * 3, n * 3 + 3); this.v.copyWithin(i * 3, n * 3, n * 3 + 3);
          this.base.copyWithin(i * 4, n * 4, n * 4 + 4); this.size.copyWithin(i * 2, n * 2, n * 2 + 2);
          this.life[i] = this.life[n]; this.max[i] = this.max[n]; this.grav[i] = this.grav[n]; this.drag[i] = this.drag[n]; this.grow[i] = this.grow[n]; this.fade[i] = this.fade[n];
          i--;
        }
        continue;
      }
      const d = Math.exp(-this.drag[i] * dt);
      this.v[i * 3] *= d; this.v[i * 3 + 1] = this.v[i * 3 + 1] * d - this.grav[i] * dt; this.v[i * 3 + 2] *= d;
      this.p[i * 3] += this.v[i * 3] * dt; this.p[i * 3 + 1] += this.v[i * 3 + 1] * dt; this.p[i * 3 + 2] += this.v[i * 3 + 2] * dt;
      this.size[i * 2] += this.grow[i] * dt;
      const t = this.life[i] / this.max[i];
      const fa = this.fade[i] > 0.5 ? Math.min(1, t * 2.5) : 1;
      this.col[i * 4] = this.base[i * 4]; this.col[i * 4 + 1] = this.base[i * 4 + 1]; this.col[i * 4 + 2] = this.base[i * 4 + 2];
      this.col[i * 4 + 3] = this.base[i * 4 + 3] * fa;
    }
    this.count = n;
    this.mesh.geometry.setDrawRange(0, n);
    this.pa.needsUpdate = true; this.ca.needsUpdate = true; this.sa.needsUpdate = true;
  }
}

const rnd = (a, b) => a + Math.random() * (b - a);

export class FX {
  constructor(game) {
    this.g = game;
    this.solid = new Pool(game.scene, 2600, false);
    this.glow = new Pool(game.scene, 2600, true);
    this.fireT = 0; this.smokeT = 0; this.moteT = 0;
    this.waves = [];
    // point light pool
    this.lights = [];
    for (let i = 0; i < 6; i++) { const l = new THREE.PointLight(0xff9a40, 0, 16, 1.6); game.scene.add(l); this.lights.push(l); }
    this.flashes = [];
  }

  setScale(renderH, fov) { const s = renderH / (2 * Math.tan(fov * Math.PI / 360)); this.solid.uScale.value = s; this.glow.uScale.value = s; }

  sparks(x, y, z, n = 10, col = [1, 0.8, 0.4]) {
    for (let i = 0; i < n; i++) this.glow.emit(x, y, z, rnd(-4, 4), rnd(-1, 5), rnd(-4, 4), col[0] * 1.5, col[1] * 1.4, col[2], 1, rnd(0.03, 0.06), rnd(0.2, 0.5), { grav: 12, drag: 1.5 });
    this.flash(x, y, z, 0xffc070, 3, 0.12);
  }
  blood(x, y, z, n = 10) {
    for (let i = 0; i < n; i++) this.solid.emit(x, y, z, rnd(-2.2, 2.2), rnd(0, 3.5), rnd(-2.2, 2.2), rnd(0.35, 0.55), 0.03, 0.03, 1, rnd(0.04, 0.08), rnd(0.4, 0.8), { grav: 11, drag: 1 });
  }
  bone(x, y, z, n = 10) {
    for (let i = 0; i < n; i++) this.solid.emit(x, y, z, rnd(-2.5, 2.5), rnd(0, 4), rnd(-2.5, 2.5), 0.85, 0.82, 0.7, 1, rnd(0.04, 0.09), rnd(0.4, 0.9), { grav: 11, drag: 1 });
    for (let i = 0; i < 4; i++) this.solid.emit(x, y, z, rnd(-0.5, 0.5), rnd(0.2, 1), rnd(-0.5, 0.5), 0.6, 0.6, 0.62, 0.6, rnd(0.2, 0.35), rnd(0.6, 1.0), { drag: 2, grow: 0.5, shape: 1 });
  }
  dust(x, y, z, n = 8, r = 0.6) {
    for (let i = 0; i < n; i++) this.solid.emit(x + rnd(-r, r), y, z + rnd(-r, r), rnd(-1, 1), rnd(0.2, 1.2), rnd(-1, 1), 0.62, 0.55, 0.45, 0.7, rnd(0.18, 0.35), rnd(0.6, 1.2), { drag: 2.5, grow: 0.6, shape: 1 });
  }
  splash(x, y, z, n = 8) {
    for (let i = 0; i < n; i++) this.solid.emit(x + rnd(-0.3, 0.3), y, z + rnd(-0.3, 0.3), rnd(-1.2, 1.2), rnd(1.5, 3.2), rnd(-1.2, 1.2), 0.75, 0.85, 0.95, 0.9, rnd(0.04, 0.08), rnd(0.3, 0.6), { grav: 10 });
  }
  glint(x, y, z, col = 0xfff0c0) {
    const c = new THREE.Color(col);
    this.glow.emit(x, y, z, 0, 0, 0, c.r * 2, c.g * 2, c.b * 2, 1, 0.55, 0.28, { shape: 1, grow: -1.2, fade: 0 });
  }
  heal() {
    const P = this.g.player.pos;
    for (let i = 0; i < 26; i++) { const a = Math.random() * Math.PI * 2, r = rnd(0.4, 1.0); this.glow.emit(P.x + Math.cos(a) * r, P.y + rnd(0, 1.2), P.z + Math.sin(a) * r, 0, rnd(0.6, 1.6), 0, 0.9, 0.35, 0.4, 1, rnd(0.04, 0.07), rnd(0.8, 1.6), { drag: 0.5 }); }
  }
  levelUp() {
    const P = this.g.player.pos;
    for (let i = 0; i < 80; i++) { const a = Math.random() * Math.PI * 2, r = rnd(0.5, 1.6); this.glow.emit(P.x + Math.cos(a) * r, P.y + rnd(0, 0.5), P.z + Math.sin(a) * r, Math.cos(a) * 0.3, rnd(1.5, 4.5), Math.sin(a) * 0.3, 1.6, 1.2, 0.5, 1, rnd(0.04, 0.08), rnd(1, 2.2), { drag: 0.6 }); }
    this.flash(P.x, P.y + 2, P.z, 0xffd070, 8, 0.6);
  }
  magic(x, y, z, col = [0.5, 0.9, 1.3], n = 40) {
    for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, s = rnd(1, 4); this.glow.emit(x, y, z, Math.cos(a) * s, rnd(-1, 3), Math.sin(a) * s, col[0], col[1], col[2], 1, rnd(0.04, 0.09), rnd(0.6, 1.4), { drag: 2.2 }); }
  }
  coins(x, y, z, n = 8) {
    for (let i = 0; i < n; i++) this.glow.emit(x, y, z, rnd(-1.5, 1.5), rnd(2, 4), rnd(-1.5, 1.5), 1.6, 1.2, 0.3, 1, 0.05, rnd(0.4, 0.7), { grav: 9, shape: 1 });
  }
  shockwave(x, y, z, r, col) {
    const c = new THREE.Color(col);
    const n = Math.round(r * 14);
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2, s = r / 0.45;
      this.glow.emit(x, y + 0.2, z, Math.cos(a) * s, rnd(0.2, 1.5), Math.sin(a) * s, c.r * 1.8, c.g * 1.8, c.b * 1.8, 1, rnd(0.12, 0.22), 0.45, { drag: 0.5 });
      this.solid.emit(x + Math.cos(a) * r * 0.3, y + 0.1, z + Math.sin(a) * r * 0.3, Math.cos(a) * s * 0.6, rnd(0.5, 2), Math.sin(a) * s * 0.6, 0.55, 0.5, 0.45, 0.8, rnd(0.3, 0.5), rnd(0.6, 1), { drag: 2.5, grow: 0.8, shape: 1 });
    }
    this.flash(x, y + 1, z, col, 10, 0.3);
  }
  deathPoof(x, y, z, undead) {
    if (undead) { this.magic(x, y + 1, z, [0.4, 0.8, 1.2], 30); this.bone(x, y + 1, z, 16); }
    else this.dust(x, y + 0.2, z, 10, 0.8);
  }
  flash(x, y, z, col, intensity, dur) { this.flashes.push({ x, y, z, col: new THREE.Color(col), i: intensity, t: dur, d: dur }); }

  update(dt, camPos) {
    const g = this.g, arch = g.arch;
    const night = U.uNight.value, glowOn = U.uNightGlow.value;
    // fires
    this.fireT += dt;
    if (this.fireT > 0.03) {
      const k = this.fireT / 0.03; this.fireT = 0;
      for (const f of arch.fires) {
        if (f.lit === false) continue;
        const dx = f.x - camPos.x, dz = f.z - camPos.z, d2 = dx * dx + dz * dz;
        if (d2 > 90 * 90) continue;
        const s = f.size;
        for (let i = 0; i < Math.ceil(k * (s > 0.7 ? 2 : 1)); i++) {
          const hot = Math.random();
          this.glow.emit(f.x + rnd(-0.25, 0.25) * s, f.y + rnd(-0.1, 0.1), f.z + rnd(-0.25, 0.25) * s, rnd(-0.2, 0.2), rnd(0.9, 1.9) * s, rnd(-0.2, 0.2), 1.8, 0.7 + hot * 0.6, 0.15 + hot * 0.2, 1, rnd(0.1, 0.22) * s, rnd(0.3, 0.6), { grow: -0.25 * s, drag: 0.5 });
        }
        if (Math.random() < 0.25 * k) this.glow.emit(f.x, f.y + 0.3, f.z, rnd(-0.4, 0.4), rnd(1.5, 3), rnd(-0.4, 0.4), 1.8, 0.8, 0.2, 1, 0.03, rnd(1, 2), { drag: 0.3 });
        if (Math.random() < 0.15 * k && f.kind !== 'forge') this.solid.emit(f.x, f.y + 0.8 * s, f.z, rnd(-0.2, 0.2), rnd(0.8, 1.3), rnd(-0.2, 0.2), 0.32, 0.3, 0.32, 0.55, 0.3, rnd(2, 3.5), { grow: 0.6, drag: 0.2, shape: 1 });
      }
    }
    // chimney smoke
    this.smokeT += dt;
    if (this.smokeT > 0.12) {
      this.smokeT = 0;
      const wind = U.uWind.value;
      for (const s of arch.smoke) {
        const dx = s.x - camPos.x, dz = s.z - camPos.z;
        if (dx * dx + dz * dz > 160 * 160) continue;
        const shade = 0.55 + night * -0.3;
        this.solid.emit(s.x + rnd(-0.15, 0.15), s.y, s.z + rnd(-0.15, 0.15), wind.x * 0.5 + rnd(-0.15, 0.15), rnd(0.7, 1.1), wind.y * 0.5 + rnd(-0.15, 0.15), shade * 0.95, shade * 0.92, shade, 0.55, rnd(0.35, 0.5), rnd(3.5, 5.5), { grow: 0.45, drag: 0.15, shape: 1 });
      }
    }
    // ambient motes: pollen by day, fireflies at night
    this.moteT += dt;
    if (this.moteT > 0.08) {
      this.moteT = 0;
      const a = Math.random() * Math.PI * 2, r = rnd(3, 22);
      const x = camPos.x + Math.cos(a) * r, z = camPos.z + Math.sin(a) * r;
      const y = g.terrain.getHeight(x, z) + rnd(0.3, 2.5);
      if (night > 0.5) { if (Math.random() < 0.7) this.glow.emit(x, y, z, rnd(-0.3, 0.3), rnd(-0.1, 0.2), rnd(-0.3, 0.3), 0.9, 1.6, 0.5, 1, 0.045, rnd(2, 4), { drag: 0.2 }); }
      else this.glow.emit(x, y, z, rnd(-0.2, 0.4), rnd(-0.05, 0.15), rnd(-0.2, 0.3), 0.5, 0.45, 0.3, 0.8, 0.02, rnd(3, 5), {});
    }
    // shockwave & misc
    this.solid.update(dt); this.glow.update(dt);

    // light pool: nearest fires/lanterns + flashes
    const cands = [];
    for (const l of arch.lights) {
      if (l.kind === 'lantern' && glowOn < 0.2) continue;
      if (l.lit === false) continue;
      const d = (l.x - camPos.x) ** 2 + (l.z - camPos.z) ** 2;
      if (d < 60 * 60) cands.push([d, l]);
    }
    cands.sort((a, b) => a[0] - b[0]);
    this.flashes = this.flashes.filter((f) => (f.t -= dt) > 0);
    let li = 0;
    for (const f of this.flashes.slice(-2)) {
      const L = this.lights[li++];
      L.position.set(f.x, f.y, f.z); L.color.copy(f.col); L.intensity = f.i * (f.t / f.d) * 4; L.distance = 12;
    }
    const tt = g.time;
    for (const [, l] of cands) {
      if (li >= this.lights.length) break;
      const L = this.lights[li++];
      L.position.set(l.x, l.y, l.z); L.color.setHex(l.color); L.distance = l.kind === 'fire' ? 14 : 11;
      const fl = l.kind === 'fire' || l.kind === 'beacon' ? 0.8 + 0.2 * Math.sin(tt * 13 + l.x) * Math.sin(tt * 7.3 + l.z) : 0.92 + 0.08 * Math.sin(tt * 3 + l.x);
      L.intensity = (l.kind === 'lantern' ? 9 * glowOn : 14 * (0.45 + glowOn * 0.6)) * fl * (l.power || 1);
    }
    for (; li < this.lights.length; li++) this.lights[li].intensity = 0;
  }
}
