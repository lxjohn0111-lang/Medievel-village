// Shared materials. All are standard three.js lit materials (so they receive
// the sun's shadows) patched with small shader hooks: atlas tiling, night
// glow emission, foliage wind and soft volumetric foliage normals.
import * as THREE from 'three';
import { U } from './shared.js';

const WIND_GLSL = /* glsl */ `
uniform float uTime; uniform float uWindStrength;
vec3 windOffset(vec3 wpos, float h, float stiff){
  float t = uTime;
  float ph = dot(wpos.xz, vec2(0.13, 0.17));
  float sway = sin(t * 1.3 + ph) * 0.6 + sin(t * 2.7 + ph * 1.7) * 0.25 + sin(t * 0.55 + ph * 0.3) * 0.5;
  float flutter = sin(t * 7.0 + wpos.x * 3.1 + wpos.z * 2.3) * 0.08;
  float k = h * h * stiff * uWindStrength;
  return vec3(sway * 0.09 + flutter, 0.0, sway * 0.05 + flutter * 0.6) * k;
}
`;

export function atlasMaterial(texture, tiles, opts = {}) {
  const m = opts.phong
    ? new THREE.MeshPhongMaterial({ map: texture, vertexColors: true, side: opts.side ?? THREE.FrontSide, shininess: 60, specular: 0x887766 })
    : new THREE.MeshLambertMaterial({ map: texture, vertexColors: true, side: opts.side ?? THREE.FrontSide });
  if (opts.alphaTest) m.alphaTest = opts.alphaTest;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNightGlow = U.uNightGlow;
    sh.uniforms.uTime = U.uTime;
    sh.uniforms.uHorizon = U.uHorizon;
    sh.uniforms.uNight = U.uNight;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aTile; attribute vec4 aEmit; varying vec2 vTile; varying vec4 vEmit;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvTile = aTile; vEmit = aEmit;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vTile; varying vec4 vEmit; uniform float uNightGlow; uniform float uTime; uniform vec3 uHorizon; uniform float uNight;`)
      .replace('#include <map_fragment>', `
        vec2 tg = vMapUv / ${tiles.toFixed(1)};
        vec2 tuv = (vTile + fract(vMapUv)) / ${tiles.toFixed(1)};
        tuv.y = 1.0 - ((vTile.y + 1.0 - fract(vMapUv.y)) / ${tiles.toFixed(1)});
        vec4 sampledDiffuseColor = textureGrad(map, tuv, dFdx(tg), dFdy(tg));
        ${opts.alphaTest ? 'if (sampledDiffuseColor.a < 0.5) discard;' : ''}
        diffuseColor *= sampledDiffuseColor;
      `)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float emOn = vEmit.w > 1.5 ? uNightGlow : (vEmit.w > 0.5 ? 1.0 : 0.0);
        if (vEmit.w > 2.5) emOn = 0.75 + 0.25 * sin(uTime * 9.0 + vMapUv.x * 7.0) * sin(uTime * 5.3);
        float lum = dot(sampledDiffuseColor.rgb, vec3(0.333));
        totalEmissiveRadiance += vEmit.rgb * emOn * smoothstep(0.12, 0.55, lum) * sampledDiffuseColor.rgb * 2.2;
        ${opts.rim ? `{
          float fres = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
          float rimK = pow(fres, 2.2) * ${opts.rim.toFixed(2)} * (1.0 - uNight * 0.55);
          totalEmissiveRadiance += (uHorizon * 0.9 + 0.1) * diffuseColor.rgb * rimK + diffuseColor.rgb * uHorizon * ${(opts.rim * 0.3).toFixed(3)};
        }` : ''}
      `);
  };
  m.customProgramCacheKey = () => 'atlas' + tiles + (opts.alphaTest ? 'a' : '') + (opts.phong ? 'p' : '') + (opts.rim ? 'r' + opts.rim : '');
  return m;
}

// Foliage: alpha-tested cards, wind sway, spherical normals (no back-face flip).
export function foliageMaterial(texture, opts = {}) {
  const m = new THREE.MeshLambertMaterial({ map: texture, side: THREE.DoubleSide, alphaTest: 0.5, vertexColors: !!opts.vertexColors });
  const stiff = (opts.stiff ?? 1).toFixed(3);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime;
    sh.uniforms.uWindStrength = U.uWindStrength;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + WIND_GLSL)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          vec3 ip = vec3(0.0);
          #ifdef USE_INSTANCING
            ip = instanceMatrix[3].xyz;
          #endif
          vec3 wp = (modelMatrix * vec4(ip + transformed, 1.0)).xyz;
          transformed += windOffset(wp, max(position.y, 0.0) * ${opts.heightScale ?? '0.12'}, ${stiff});
        }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <normal_fragment_begin>', `
        vec3 normal = normalize( vNormal );
        vec3 nonPerturbedNormal = normal;
      `)
      .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
      `)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * ${(opts.translucency ?? 0.08).toFixed(3)};
      `);
  };
  m.customProgramCacheKey = () => 'foliage' + stiff + (opts.heightScale ?? '0.12') + (opts.translucency ?? 0.08);
  return m;
}

export function makeMaterials(tex) {
  const mats = {};
  mats.atlas = atlasMaterial(tex.atlas, tex.atlasTiles);
  mats.atlasDouble = atlasMaterial(tex.atlas, tex.atlasTiles, { side: THREE.DoubleSide, alphaTest: 0.5 });
  mats.char = atlasMaterial(tex.charAtlas, tex.charTiles, { rim: 0.9 });
  mats.charShiny = atlasMaterial(tex.charAtlas, tex.charTiles, { phong: true, rim: 0.9 });
  // first-person hands/sword/shield: no rim (they are lit by their own fill light)
  mats.vm = atlasMaterial(tex.charAtlas, tex.charTiles);
  mats.vmShiny = atlasMaterial(tex.charAtlas, tex.charTiles, { phong: true });
  mats.pine = foliageMaterial(tex.pine, { stiff: 0.5, heightScale: '0.08' });
  mats.pineDark = foliageMaterial(tex.pineDark, { stiff: 0.5, heightScale: '0.08' });
  mats.leavesAutumn = foliageMaterial(tex.leavesAutumn, { stiff: 0.8, translucency: 0.14 });
  mats.leavesGold = foliageMaterial(tex.leavesGold, { stiff: 0.8, translucency: 0.16 });
  mats.leavesGreen = foliageMaterial(tex.leavesGreen, { stiff: 0.7 });
  mats.leavesBush = foliageMaterial(tex.leavesBush, { stiff: 1.6, heightScale: '0.5' });
  mats.leavesDead = foliageMaterial(tex.leavesDead, { stiff: 0.4 });
  mats.fern = foliageMaterial(tex.fern, { stiff: 2.5, heightScale: '0.9' });
  mats.bark = atlasMaterial(tex.atlas, tex.atlasTiles);
  return mats;
}
