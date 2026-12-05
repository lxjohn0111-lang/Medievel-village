// River and lake surfaces: pixel-snapped ripples reflecting the painterly sky,
// with shallow-water tint and foam where the water meets the banks.
import * as THREE from 'three';
import { U, SKY_UNIFORMS_GLSL, SKY_FUNCS_GLSL } from '../render/shared.js';
import { riverX, riverWidth, waterLevel, RIVER_Z0, RIVER_Z1, PLACES } from './layout.js';
import { LAKE_LEVEL } from './terrain.js';

function waterMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { ...U },
    vertexShader: /* glsl */ `
      attribute float aDepth; attribute vec2 aFlow;
      varying vec3 vWPos; varying float vDepth; varying vec2 vFlow;
      void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vWPos = wp.xyz; vDepth = aDepth; vFlow = aFlow; gl_Position = projectionMatrix * viewMatrix * wp; }
    `,
    fragmentShader: /* glsl */ `
      ${SKY_UNIFORMS_GLSL}
      ${SKY_FUNCS_GLSL}
      varying vec3 vWPos; varying float vDepth; varying vec2 vFlow;
      void main(){
        vec2 p = floor(vWPos.xz * 8.0) / 8.0;
        vec2 flow = vFlow * uTime * 0.8;
        float n1 = vnoise(p * 0.9 - flow + uTime * 0.15);
        float n2 = vnoise(p * 2.3 - flow * 1.6 - uTime * 0.2);
        vec3 nrm = normalize(vec3((n1 - 0.5) * 0.35 + (n2 - 0.5) * 0.25, 1.0, (n2 - 0.5) * 0.35));
        vec3 vdir = normalize(vWPos - cameraPosition);
        vec3 rd = reflect(vdir, nrm);
        vec3 refl = skyReflect(rd) * vec3(0.5, 0.62, 0.92);
        float fres = 0.3 + 0.5 * pow(1.0 - max(-vdir.y, 0.0), 4.0);
        vec3 deep = mix(vec3(0.04, 0.1, 0.24), vec3(0.03, 0.05, 0.12), uNight);
        vec3 shallow = mix(vec3(0.12, 0.24, 0.3), vec3(0.05, 0.08, 0.14), uNight);
        float dpt = clamp(vDepth / 1.6, 0.0, 1.0);
        vec3 base = mix(shallow, deep, dpt) * (0.6 + 0.4 * (uSunColor.r));
        vec3 col = mix(base, refl, fres * 0.9);
        float spec = pow(max(dot(rd, uSunDir), 0.0), 220.0) * (1.0 - uNight);
        col += uSunColor * step(0.35, spec) * 1.6;
        float foam = step(0.93, vnoise(p * 3.0 + flow * 2.0) * 0.6 + (1.0 - smoothstep(0.0, 0.25, vDepth)) * 0.5);
        col = mix(col, mix(vec3(0.75, 0.8, 0.88), vec3(0.3, 0.32, 0.45), uNight), foam * 0.6);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

export function buildWater(scene, terrain) {
  const mat = waterMaterial();
  const meshes = [];
  // River strip
  const pos = [], depth = [], flow = [], idx = [];
  const ACROSS = 8;
  let rows = 0;
  for (let z = RIVER_Z0 - 40; z <= RIVER_Z1 + 6; z += 2) {
    const cx = riverX(z), w = riverWidth(z) / 2 + 1.6, wl = waterLevel(Math.min(z, RIVER_Z1));
    const dxdz = (riverX(z + 1) - riverX(z - 1)) / 2;
    for (let i = 0; i <= ACROSS; i++) {
      const t = i / ACROSS * 2 - 1;
      const x = cx + t * w;
      pos.push(x, wl, z);
      depth.push(Math.max(0, wl - terrain.getHeight(x, z)));
      flow.push(dxdz, 1);
    }
    rows++;
  }
  for (let r = 0; r < rows - 1; r++) for (let i = 0; i < ACROSS; i++) {
    const a = r * (ACROSS + 1) + i, b = a + 1, c = a + ACROSS + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aDepth', new THREE.Float32BufferAttribute(depth, 1));
  g.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 2));
  g.setIndex(idx);
  g.computeBoundingSphere();
  const river = new THREE.Mesh(g, mat);
  scene.add(river); meshes.push(river);

  // Lake disc
  const L = PLACES.lake;
  const lp = [], ld = [], lf = [], li = [];
  const RINGS = 14, SEG = 64, R = L.r * 1.45;
  lp.push(L.x, LAKE_LEVEL, L.z); ld.push(3); lf.push(0, 0.1);
  for (let r = 1; r <= RINGS; r++) for (let s = 0; s < SEG; s++) {
    const a = (s / SEG) * Math.PI * 2, rr = (r / RINGS) * R;
    const x = L.x + Math.cos(a) * rr, z = L.z + Math.sin(a) * rr;
    lp.push(x, LAKE_LEVEL, z); ld.push(Math.max(0, LAKE_LEVEL - terrain.getHeight(x, z))); lf.push(0.05, 0.1);
  }
  for (let s = 0; s < SEG; s++) li.push(0, 1 + ((s + 1) % SEG), 1 + s);
  for (let r = 1; r < RINGS; r++) for (let s = 0; s < SEG; s++) {
    const a = 1 + (r - 1) * SEG + s, b = 1 + (r - 1) * SEG + ((s + 1) % SEG), c = a + SEG, d = b + SEG;
    li.push(a, b, c, b, d, c);
  }
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
  lg.setAttribute('aDepth', new THREE.Float32BufferAttribute(ld, 1));
  lg.setAttribute('aFlow', new THREE.Float32BufferAttribute(lf, 2));
  lg.setIndex(li);
  lg.computeBoundingSphere();
  const lake = new THREE.Mesh(lg, mat);
  scene.add(lake); meshes.push(lake);
  return meshes;
}
