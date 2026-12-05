// Day/night cycle: keyframed palettes for a whimsical golden-hour world.
import * as THREE from 'three';
import { U, skyMaterial } from './shared.js';

const c = (h) => new THREE.Color(h);
// t: 0 = midnight, 0.25 = sunrise, 0.5 = noon, 0.75 = sunset
const KEYS = [
  { t: 0.00, zen: c(0x060a1e), hor: c(0x1c2246), gnd: c(0x10142a), sun: c(0x8c9cdc), sunI: 0.85, hemiS: c(0x44508e), hemiG: c(0x1e2032), hemiI: 0.95, cl: c(0x8a90b8), cs: c(0x262a4a), exp: 1.4, fog: 0.0065, night: 1, glow: 1 },
  { t: 0.20, zen: c(0x0e1430), hor: c(0x2c2a54), gnd: c(0x181a34), sun: c(0x8c9cdc), sunI: 0.75, hemiS: c(0x48508e), hemiG: c(0x202232), hemiI: 0.9, cl: c(0x9a90c0), cs: c(0x2e2c52), exp: 1.35, fog: 0.0070, night: 0.95, glow: 1 },
  { t: 0.255, zen: c(0x3a4a8a), hor: c(0xf0a080), gnd: c(0x7a6a8a), sun: c(0xff9a50), sunI: 1.6, hemiS: c(0x8a8ac8), hemiG: c(0x5a4a40), hemiI: 0.8, cl: c(0xffd0a0), cs: c(0x7a6a9a), exp: 1.0, fog: 0.0056, night: 0.2, glow: 0.6 },
  { t: 0.32, zen: c(0x3e66b8), hor: c(0xbcc0e0), gnd: c(0x8a88a8), sun: c(0xffd8a0), sunI: 2.7, hemiS: c(0x9aa8e0), hemiG: c(0x6a5a40), hemiI: 0.95, cl: c(0xfff4e8), cs: c(0x8a90c4), exp: 1.0, fog: 0.0043, night: 0, glow: 0 },
  { t: 0.50, zen: c(0x3a64c0), hor: c(0xbccbe8), gnd: c(0x8a92b0), sun: c(0xfff0d8), sunI: 3.0, hemiS: c(0xa0b4e8), hemiG: c(0x6a6048), hemiI: 1.0, cl: c(0xffffff), cs: c(0x9aa2cc), exp: 0.95, fog: 0.0039, night: 0, glow: 0 },
  { t: 0.66, zen: c(0x3c58b0), hor: c(0xb4b4dc), gnd: c(0x8a88b0), sun: c(0xffd294), sunI: 3.1, hemiS: c(0x9a9ce0), hemiG: c(0x7a5a3a), hemiI: 1.0, cl: c(0xfff2e0), cs: c(0x8486c4), exp: 1.05, fog: 0.0040, night: 0, glow: 0 },
  { t: 0.72, zen: c(0x3a4aa0), hor: c(0xbcaed4), gnd: c(0x8a7ea6), sun: c(0xffb466), sunI: 2.9, hemiS: c(0x8e8ad4), hemiG: c(0x7a5434), hemiI: 0.95, cl: c(0xffe4bc), cs: c(0x7c78b8), exp: 1.05, fog: 0.0043, night: 0, glow: 0.1 },
  { t: 0.765, zen: c(0x2c3474), hor: c(0xf08a6a), gnd: c(0x6a5274), sun: c(0xff7a3a), sunI: 1.7, hemiS: c(0x6a62a8), hemiG: c(0x4a3228), hemiI: 0.72, cl: c(0xffb08a), cs: c(0x5a4a86), exp: 1.05, fog: 0.0053, night: 0.25, glow: 0.7 },
  { t: 0.81, zen: c(0x101634), hor: c(0x3a2a5a), gnd: c(0x1c1a34), sun: c(0x8c9cdc), sunI: 0.75, hemiS: c(0x48508e), hemiG: c(0x202232), hemiI: 0.9, cl: c(0x8a80b0), cs: c(0x2a2a4e), exp: 1.35, fog: 0.0070, night: 0.95, glow: 1 },
  { t: 1.00, zen: c(0x060a1e), hor: c(0x1c2246), gnd: c(0x10142a), sun: c(0x8c9cdc), sunI: 0.85, hemiS: c(0x44508e), hemiG: c(0x1e2032), hemiI: 0.95, cl: c(0x8a90b8), cs: c(0x262a4a), exp: 1.4, fog: 0.0065, night: 1, glow: 1 },
];

const tmpA = new THREE.Color(), tmpB = new THREE.Color();
function lerpKey(t) {
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1].t <= t) i++;
  const a = KEYS[i], b = KEYS[i + 1];
  const f = (t - a.t) / (b.t - a.t);
  const s = f * f * (3 - 2 * f);
  const out = {};
  for (const k in a) {
    if (k === 't') continue;
    if (a[k] instanceof THREE.Color) out[k] = a[k].clone().lerp(b[k], s);
    else out[k] = a[k] + (b[k] - a[k]) * s;
  }
  return out;
}

export class DayNight {
  constructor(scene, vmScene) {
    this.time = 0.69; // golden afternoon
    this.daySeconds = 960; // full cycle length in real seconds
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 16), skyMaterial());
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -1000;
    scene.add(this.sky);

    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -70; sc.right = 70; sc.top = 70; sc.bottom = -70; sc.near = 1; sc.far = 400;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.04;
    scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xa0a8e0, 0x6a5040, 0.8);
    scene.add(this.hemi);
    // viewmodel lights (separate scene)
    this.vmSun = new THREE.DirectionalLight(0xffffff, 3);
    this.vmHemi = new THREE.HemisphereLight(0xa0a8e0, 0x6a5040, 0.8);
    vmScene.add(this.vmSun, this.vmSun.target, this.vmHemi);
    this.state = lerpKey(this.time);
    this.dayCount = 1;
  }

  get isNight() { return this.state.night > 0.6; }
  get hour() { return (this.time * 24) % 24; }

  update(dt, focus, pipeline) {
    // night passes faster than day
    const speed = (this.state.night > 0.5 ? 1.8 : 1.0) / this.daySeconds;
    const prev = this.time;
    this.time = (this.time + dt * speed) % 1;
    if (this.time < prev) this.dayCount++;
    const s = (this.state = lerpKey(this.time));
    // sun path: rises east (+x), sets west (-x), tilted south
    const ang = (this.time - 0.25) * Math.PI * 2;
    const sunDir = new THREE.Vector3(Math.cos(ang), Math.sin(ang), 0.35).normalize();
    // keep a low golden sun for longer in afternoon
    U.uSunDir.value.copy(sunDir);
    U.uMoonDir.value.set(-sunDir.x, -sunDir.y, -0.25).normalize();
    const lightDir = sunDir.y > -0.05 ? sunDir.clone() : U.uMoonDir.value.clone();
    if (lightDir.y < 0.12) lightDir.y = 0.12;
    lightDir.normalize();
    U.uSunColor.value.copy(s.sun);
    U.uZenith.value.copy(s.zen);
    U.uHorizon.value.copy(s.hor);
    U.uGround.value.copy(s.gnd);
    U.uCloudLit.value.copy(s.cl);
    U.uCloudShade.value.copy(s.cs);
    U.uNight.value = s.night;
    U.uNightGlow.value = s.glow;

    this.sun.color.copy(s.sun);
    this.sun.intensity = s.sunI;
    this.hemi.color.copy(s.hemiS);
    this.hemi.groundColor.copy(s.hemiG);
    this.hemi.intensity = s.hemiI;
    this.vmSun.color.copy(s.sun); this.vmSun.intensity = s.sunI * 0.9;
    this.vmHemi.color.copy(s.hemiS); this.vmHemi.groundColor.copy(s.hemiG); this.vmHemi.intensity = s.hemiI * 1.1;

    // shadow frustum follows the focus point, snapped to shadow texels to avoid shimmer
    const texel = 140 / 2048;
    const f = focus.clone();
    const lightPos = f.clone().addScaledVector(lightDir, 150);
    const m = new THREE.Matrix4().lookAt(lightPos, f, new THREE.Vector3(0, 1, 0));
    const inv = m.clone().invert();
    const ls = f.clone().applyMatrix4(inv);
    ls.x = Math.round(ls.x / texel) * texel; ls.y = Math.round(ls.y / texel) * texel;
    const snapped = ls.applyMatrix4(m);
    this.sun.target.position.copy(snapped);
    this.sun.position.copy(snapped).addScaledVector(lightDir, 150);
    this.sun.target.updateMatrixWorld();
    this.vmSun.position.copy(lightDir).multiplyScalar(10);
    this.vmSun.target.position.set(0, 0, 0);

    this.sky.position.copy(focus);
    if (pipeline) { pipeline.params.exposure = s.exp; pipeline.params.fogDensity = s.fog; }
  }
}
