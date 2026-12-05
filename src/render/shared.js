// Uniforms shared by every custom shader (sky, water, terrain, foliage, post).
import * as THREE from 'three';
import { GLSL_NOISE } from '../core/math.js';

export const U = {
  uTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0.4, 0.5, 0.3).normalize() },
  uMoonDir: { value: new THREE.Vector3(-0.4, 0.5, -0.3).normalize() },
  uSunColor: { value: new THREE.Color(1, 0.8, 0.55) },
  uZenith: { value: new THREE.Color(0.18, 0.28, 0.62) },
  uHorizon: { value: new THREE.Color(0.75, 0.72, 0.85) },
  uGround: { value: new THREE.Color(0.45, 0.42, 0.55) },
  uCloudLit: { value: new THREE.Color(1.0, 0.95, 0.9) },
  uCloudShade: { value: new THREE.Color(0.45, 0.47, 0.72) },
  uCloudCover: { value: 0.44 },
  uNight: { value: 0 },
  uNightGlow: { value: 0 },
  uWind: { value: new THREE.Vector2(1.0, 0.35) },
  uWindStrength: { value: 1 },
  uPlayerPos: { value: new THREE.Vector3() },
};

export const SKY_UNIFORMS_GLSL = /* glsl */ `
uniform float uTime; uniform vec3 uSunDir; uniform vec3 uMoonDir; uniform vec3 uSunColor; uniform vec3 uZenith; uniform vec3 uHorizon;
uniform vec3 uGround; uniform vec3 uCloudLit; uniform vec3 uCloudShade; uniform float uCloudCover; uniform float uNight; uniform vec2 uWind;
`;

export const SKY_FUNCS_GLSL = /* glsl */ `
${GLSL_NOISE}
vec3 skyGradient(vec3 dir){
  float h = dir.y;
  vec3 c = mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.5));
  c = mix(c, uGround, smoothstep(0.0, -0.25, h));
  float sd = max(dot(dir, uSunDir), 0.0);
  c += uSunColor * (pow(sd, 5.0) * 0.32 + pow(sd, 48.0) * 0.6) * (1.0 - uNight * 0.9);
  float md = max(dot(dir, uMoonDir), 0.0);
  c += vec3(0.35, 0.45, 0.7) * pow(md, 24.0) * 0.4 * uNight;
  return c;
}
float cloudDens(vec2 p){
  vec2 w = vec2(fbm3(p * 0.55 + vec2(uTime * 0.004, 0.0)), fbm3(p * 0.55 + vec2(5.2, 1.3)));
  return fbm5(p + w * 1.4 + uWind * uTime * 0.006);
}
vec4 cloudLayer(vec3 dir, float quality){
  if (dir.y < 0.005) return vec4(0.0);
  vec2 p = dir.xz / (dir.y + 0.10) * 1.25;
  float d = cloudDens(p);
  float cov = uCloudCover;
  if (d < cov - 0.02) return vec4(0.0);
  vec2 sd2 = normalize(uSunDir.xz + vec2(1e-4));
  float dl = cloudDens(p + sd2 * 0.18);
  float thick = clamp((d - cov) / (1.0 - cov) * 2.4, 0.0, 1.0);
  float lit = clamp(0.55 + (d - dl) * 5.5 - thick * 0.35 + uSunDir.y * 0.25, 0.0, 1.0);
  lit = floor(lit * 4.0 + 0.5) / 4.0;
  vec3 col = mix(uCloudShade, uCloudLit, lit);
  float edge = 1.0 - smoothstep(0.0, 0.07, d - cov);
  col = mix(col, uCloudLit * 1.12 + uSunColor * 0.12, edge * step(0.5, lit) * 0.85);
  float sd = max(dot(dir, uSunDir), 0.0);
  col += uSunColor * pow(sd, 10.0) * 0.45 * (1.0 - thick);
  float hz = smoothstep(0.0, 0.25, dir.y);
  col = mix(mix(uHorizon, uCloudShade, 0.35), col, 0.45 + 0.55 * hz);
  float a = smoothstep(cov - 0.02, cov + 0.012, d) * smoothstep(0.005, 0.06, dir.y);
  return vec4(col, a);
}
vec3 starField(vec3 dir){
  vec3 s = dir * 220.0;
  vec3 i = floor(s);
  float h = hash12(i.xy + i.z * 17.17);
  float star = step(0.9965, h) * (0.6 + 0.4 * sin(uTime * 2.0 + h * 100.0));
  return vec3(star) * smoothstep(0.0, 0.3, dir.y);
}
vec3 skyFull(vec3 dir){
  vec3 c = skyGradient(dir);
  float sd = dot(dir, uSunDir);
  c = mix(c, uSunColor * 3.5 + 0.5, smoothstep(0.9993, 0.9996, sd) * (1.0 - uNight));
  float md = dot(dir, uMoonDir);
  if (md > 0.9985) {
    vec2 mp = vec2(dot(dir, normalize(cross(uMoonDir, vec3(0.0,1.0,0.0)))), dir.y - uMoonDir.y) * 600.0;
    float crater = vnoise(mp * 0.9) * 0.35;
    c = mix(c, vec3(0.92, 0.95, 1.0) * (1.0 - crater), smoothstep(0.9985, 0.9988, md) * uNight);
  }
  c += starField(dir) * uNight * (1.0 - smoothstep(0.995, 1.0, md));
  vec4 cl = cloudLayer(dir, 1.0);
  cl.rgb = mix(cl.rgb, cl.rgb * vec3(0.22, 0.26, 0.42), uNight * 0.85);
  c = mix(c, cl.rgb, cl.a);
  return c;
}
vec3 skyReflect(vec3 dir){
  dir.y = abs(dir.y);
  vec3 c = skyGradient(dir);
  vec4 cl = cloudLayer(dir, 0.5);
  cl.rgb = mix(cl.rgb, cl.rgb * vec3(0.22, 0.26, 0.42), uNight * 0.85);
  return mix(c, cl.rgb, cl.a);
}
`;

export function skyMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: U,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vDir = wp.xyz - cameraPosition; gl_Position = projectionMatrix * viewMatrix * wp; gl_Position.z = gl_Position.w; }
    `,
    fragmentShader: /* glsl */ `
      ${SKY_UNIFORMS_GLSL}
      ${SKY_FUNCS_GLSL}
      varying vec3 vDir;
      void main(){ vec3 d = normalize(vDir); gl_FragColor = vec4(skyFull(d), 1.0); }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
  });
}
