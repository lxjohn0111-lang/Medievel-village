import * as THREE from 'three';
import { buildTextures } from './render/textures.js';
import { makeMaterials } from './render/materials.js';
import { PixelPipeline } from './render/pipeline.js';
import { DayNight } from './render/sky.js';
import { U } from './render/shared.js';
import { Terrain } from './world/terrain.js';
import { buildWater } from './world/water.js';
import { Vegetation, GrassField } from './world/vegetation.js';
import { Colliders } from './world/colliders.js';
import { PLACES } from './world/layout.js';
import { planWorld, buildWorld } from './world/world.js';
import { Architect } from './world/buildings.js';

const container = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.BasicShadowMap;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const vmScene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 2400);
const pipeline = new PixelPipeline(renderer);
const day = new DayNight(scene, vmScene);

const tex = buildTextures();
const mats = makeMaterials(tex);
const plan = planWorld();
const terrain = new Terrain();
terrain.generate();
terrain.buildMeshes(scene, tex);
buildWater(scene, terrain);
const colliders = new Colliders();
const arch = new Architect(terrain, colliders);
const worldInfo = buildWorld(plan, arch, terrain, colliders);
arch.finalize(scene, mats);
window.__arch = arch;
const veg = new Vegetation(scene, terrain, colliders, mats);
veg.plant();
const grass = new GrassField(scene, terrain, tex);

const q = new URLSearchParams(location.search);
const cp = (q.get('cam') || '').split(',').map(Number);
let yaw = cp.length >= 5 ? cp[3] : -0.9, pitch = cp.length >= 5 ? cp[4] : -0.08;
const sp = PLACES.spawn;
camera.position.set(cp[0] || sp.x, 0, cp[2] || sp.z);
camera.position.y = (cp[1] || 0) + terrain.getHeight(camera.position.x, camera.position.z) + 1.7;
if (q.get('t')) day.time = parseFloat(q.get('t'));

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  renderer.setPixelRatio(1);
  pipeline.setSize(w, h, 1, parseFloat(q.get('px') || '3'));
  camera.aspect = pipeline.aspect;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  U.uTime.value += dt;
  camera.rotation.set(pitch, yaw, 0, 'YXZ');
  U.uPlayerPos.value.copy(camera.position);
  day.update(q.get('t') ? 0 : dt, camera.position, pipeline);
  veg.updateLOD(camera.position);
  grass.update(camera.position);
  pipeline.render(scene, camera, vmScene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.__setCam = (x, y, z, yw, pt, t) => { camera.position.set(x, y + terrain.getHeight(x, z) + 1.7, z); yaw = yw; pitch = pt; if (t !== undefined) day.time = t; veg.updateLOD(camera.position, true); };
window.__ready = true;
