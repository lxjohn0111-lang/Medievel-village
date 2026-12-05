// Low-resolution "micro pixel" render pipeline.
// The 3D scene is rendered into a small HDR target, then a post pass applies
// height fog that melts into the sky, painterly colour grading, luminance
// posterisation with ordered dither and depth silhouettes, and finally the
// image is scaled up with hard nearest-neighbour pixels.
import * as THREE from 'three';
import { U, SKY_UNIFORMS_GLSL, SKY_FUNCS_GLSL } from './shared.js';

const FS_TRI = new THREE.BufferGeometry();
FS_TRI.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
FS_TRI.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));

export class PixelPipeline {
  constructor(renderer) {
    this.renderer = renderer;
    this.pixelScale = 3;
    this.w = 1; this.h = 1;
    this.rt = new THREE.WebGLRenderTarget(4, 4, {
      type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true,
    });
    this.rt.depthTexture = new THREE.DepthTexture(4, 4);
    this.rt.depthTexture.type = THREE.UnsignedIntType;
    this.rtPost = new THREE.WebGLRenderTarget(4, 4, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });

    this.params = {
      exposure: 1.0, fogDensity: 0.0042, fogFalloff: 0.004, fogBase: 0.0, levels: 28.0, dither: 0.55,
      outline: 0.22, saturation: 1.18, vignette: 0.28, damage: 0, heal: 0, contrast: 1.06, fade: 0,
    };

    this.postMat = new THREE.ShaderMaterial({
      uniforms: {
        ...U,
        tColor: { value: this.rt.texture }, tDepth: { value: this.rt.depthTexture },
        uRes: { value: new THREE.Vector2(4, 4) }, uNear: { value: 0.1 }, uFar: { value: 2000 },
        uProjInv: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() }, uCamPos: { value: new THREE.Vector3() },
        uFogDensity: { value: 0.004 }, uFogFalloff: { value: 0.02 }, uFogBase: { value: 0 }, uExposure: { value: 1 },
        uLevels: { value: 28 }, uDither: { value: 0.5 }, uOutline: { value: 0.4 }, uSat: { value: 1.15 }, uVignette: { value: 0.3 },
        uDamage: { value: 0 }, uHeal: { value: 0 }, uContrast: { value: 1.05 }, uFade: { value: 0 },
      },
      vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: /* glsl */ `
        precision highp float;
        ${SKY_UNIFORMS_GLSL}
        ${SKY_FUNCS_GLSL}
        uniform sampler2D tColor; uniform sampler2D tDepth; uniform vec2 uRes; uniform float uNear; uniform float uFar;
        uniform mat4 uProjInv; uniform mat4 uCamWorld; uniform vec3 uCamPos;
        uniform float uFogDensity; uniform float uFogFalloff; uniform float uFogBase; uniform float uExposure;
        uniform float uLevels; uniform float uDither; uniform float uOutline; uniform float uSat; uniform float uVignette;
        uniform float uDamage; uniform float uHeal; uniform float uContrast; uniform float uFade;
        varying vec2 vUv;
        float viewZ(float d){ return (uNear * uFar) / ((uFar - uNear) * d - uFar); }
        float bayer4(vec2 p){
          ivec2 i = ivec2(mod(p, 4.0));
          int idx = i.y * 4 + i.x;
          float m[16] = float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
          return (m[idx] + 0.5) / 16.0;
        }
        vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
        void main(){
          vec2 px = 1.0 / uRes;
          vec3 col = texture2D(tColor, vUv).rgb;
          float d = texture2D(tDepth, vUv).r;
          vec4 ndc = vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
          vec4 vp = uProjInv * ndc; vp /= vp.w;
          vec3 wp = (uCamWorld * vec4(vp.xyz, 1.0)).xyz;
          vec3 ray = wp - uCamPos;
          float dist = length(ray);
          vec3 dir = ray / max(dist, 1e-4);
          bool sky = d >= 0.99999;
          float lz = -viewZ(d);
          // depth silhouettes (pixel-art outline)
          if (!sky && lz < 160.0) {
            float n0 = -viewZ(texture2D(tDepth, vUv + vec2(px.x, 0.0)).r);
            float n1 = -viewZ(texture2D(tDepth, vUv - vec2(px.x, 0.0)).r);
            float n2 = -viewZ(texture2D(tDepth, vUv + vec2(0.0, px.y)).r);
            float n3 = -viewZ(texture2D(tDepth, vUv - vec2(0.0, px.y)).r);
            float mx = max(max(n0, n1), max(n2, n3)) - lz;
            float th = lz * 0.12 + 0.4;
            if (mx > th) col *= mix(vec3(1.0), vec3(0.55, 0.5, 0.72), uOutline * smoothstep(160.0, 40.0, lz));
          }
          // height fog melting into the sky colour behind the pixel
          if (!sky) {
            float b = uFogFalloff;
            float fy = ray.y;
            float fogAmt = uFogDensity * exp(-(uCamPos.y - uFogBase) * b) * dist;
            if (abs(fy) > 0.01) fogAmt *= (1.0 - exp(-fy * b)) / (fy * b);
            float f = 1.0 - exp(-fogAmt);
            vec3 fc = skyGradient(normalize(vec3(dir.x, max(dir.y, 0.0) * 0.35, dir.z)));
            col = mix(col, fc, clamp(f, 0.0, 0.97));
          }
          col *= uExposure;
          col = aces(col);
          col = pow(col, vec3(1.0 / 2.2));
          // painterly grade: cool violet shadows, warm highlights
          float l = dot(col, vec3(0.299, 0.587, 0.114));
          col = mix(vec3(l), col, uSat);
          vec3 shadowTint = vec3(0.86, 0.86, 1.14);
          vec3 hiTint = vec3(1.05, 1.0, 0.9);
          col *= mix(shadowTint, hiTint, smoothstep(0.15, 0.75, l));
          col = (col - 0.5) * uContrast + 0.5;
          // vignette, damage & heal flashes
          vec2 vc = vUv - 0.5;
          float vig = 1.0 - dot(vc, vc) * uVignette * 2.2;
          col *= vig;
          col = mix(col, vec3(0.55, 0.05, 0.04), uDamage * smoothstep(0.15, 0.75, length(vc) * 1.4) );
          col = mix(col, vec3(0.9, 0.8, 0.35), uHeal * 0.25 * smoothstep(0.2, 0.8, length(vc) * 1.4));
          // luminance posterise with ordered dither -> clean pixel-art bands
          col = clamp(col, 0.0, 1.0);
          float L = max(max(col.r, col.g), col.b) + 1e-4;
          float bd = (bayer4(gl_FragCoord.xy) - 0.5) * uDither;
          float qL = floor(L * uLevels + 0.5 + bd) / uLevels;
          col = col * (qL / L);
          col = floor(col * 48.0 + 0.5) / 48.0;
          col = mix(col, vec3(0.0), uFade);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
      depthTest: false, depthWrite: false,
    });

    this.blitMat = new THREE.ShaderMaterial({
      uniforms: { tPost: { value: this.rtPost.texture }, uScale: { value: 3 }, uRes: { value: new THREE.Vector2(4, 4) } },
      vertexShader: /* glsl */ `void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D tPost; uniform float uScale; uniform vec2 uRes;
        void main(){ vec2 t = floor(gl_FragCoord.xy / uScale) + 0.5; gl_FragColor = texture2D(tPost, t / uRes); }
      `,
      depthTest: false, depthWrite: false,
    });
    this.quad = new THREE.Mesh(FS_TRI, this.postMat);
    this.quad.frustumCulled = false;
    this.quadScene = new THREE.Scene();
    this.quadScene.add(this.quad);
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }

  setSize(cssW, cssH, dpr, pixelScale) {
    this.pixelScale = pixelScale;
    const W = Math.floor(cssW * dpr), H = Math.floor(cssH * dpr);
    const scale = Math.max(1, Math.round(pixelScale * dpr));
    this.scale = scale;
    this.w = Math.ceil(W / scale); this.h = Math.ceil(H / scale);
    this.rt.setSize(this.w, this.h);
    this.rtPost.setSize(this.w, this.h);
    this.postMat.uniforms.uRes.value.set(this.w, this.h);
    this.blitMat.uniforms.uRes.value.set(this.w, this.h);
    this.blitMat.uniforms.uScale.value = scale;
  }

  get aspect() { return this.w / this.h; }

  render(scene, camera, vmScene, vmCamera) {
    const r = this.renderer;
    const p = this.params, u = this.postMat.uniforms;
    r.setRenderTarget(this.rt);
    r.autoClear = false;
    r.clear(true, true, true);
    r.render(scene, camera);
    if (vmScene) { r.clearDepth(); r.render(vmScene, vmCamera); }
    u.uNear.value = camera.near; u.uFar.value = camera.far;
    u.uProjInv.value.copy(camera.projectionMatrixInverse);
    u.uCamWorld.value.copy(camera.matrixWorld);
    u.uCamPos.value.setFromMatrixPosition(camera.matrixWorld);
    u.uFogDensity.value = p.fogDensity; u.uFogFalloff.value = p.fogFalloff; u.uFogBase.value = p.fogBase;
    u.uExposure.value = p.exposure; u.uLevels.value = p.levels; u.uDither.value = p.dither; u.uOutline.value = p.outline;
    u.uSat.value = p.saturation; u.uVignette.value = p.vignette; u.uDamage.value = p.damage; u.uHeal.value = p.heal;
    u.uContrast.value = p.contrast; u.uFade.value = p.fade;
    this.quad.material = this.postMat;
    r.setRenderTarget(this.rtPost);
    r.render(this.quadScene, this.quadCam);
    this.quad.material = this.blitMat;
    r.setRenderTarget(null);
    r.render(this.quadScene, this.quadCam);
    r.autoClear = true;
  }
}
