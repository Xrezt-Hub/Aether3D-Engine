import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

/**
 * Heavily Optimized Volumetric Fog, Shadow-Occluded Sunrays & Local Light Rays Pass
 * Designed for 60 FPS on Android & iOS WebGL2 GPUs:
 * - Renders volumetric raymarching at quarter/half resolution (0.35x–0.55x)
 * - Uses Interleaved Gradient Noise (IGN) jitter so 12–20 steps look smooth as 64+
 * - Reuses already-cached Directional & SpotLight shadow maps (ZERO extra shadow passes!)
 * - Supports Henyey-Greenstein forward scattering, height-based exponential fog, subtle mist drift,
 *   and up to 6 simultaneous PointLight / SpotLight volumetric cones & halos
 * - Edge-preserving depth-aware bilateral upsample composites cleanly without object halos
 */

const MAX_LOCAL_LIGHTS = 6;

export const VOLUMETRIC_QUALITY = {
  performance: { label: 'Performance (Mobile 60fps)', scale: 0.36, steps: 12 },
  balanced: { label: 'Balanced (Sharp & Fast)', scale: 0.46, steps: 16 },
  cinematic: { label: 'Cinematic (Ultra Rays)', scale: 0.56, steps: 24 }
};

export const VOLUMETRIC_PRESETS = {
  studioDaylight: {
    fogDensity: 0.016,
    fogHeight: 2.2,
    fogFalloff: 0.22,
    fogColor: '#c9daf0',
    sunRays: 0.85,
    lightRays: 0.9,
    anisotropy: 0.74,
    mistDrift: 0.25
  },
  warmInterior: {
    fogDensity: 0.022,
    fogHeight: 3.6,
    fogFalloff: 0.14,
    fogColor: '#ffe0b5',
    sunRays: 0.18,
    lightRays: 1.35,
    anisotropy: 0.62,
    mistDrift: 0.18
  },
  goldenHour: {
    fogDensity: 0.026,
    fogHeight: 2.8,
    fogFalloff: 0.2,
    fogColor: '#ffc288',
    sunRays: 1.4,
    lightRays: 1.0,
    anisotropy: 0.78,
    mistDrift: 0.3
  },
  clayStudio: {
    fogDensity: 0.012,
    fogHeight: 2.0,
    fogFalloff: 0.24,
    fogColor: '#a8b3c2',
    sunRays: 0.45,
    lightRays: 0.75,
    anisotropy: 0.65,
    mistDrift: 0.15
  },
  midnightStudio: {
    fogDensity: 0.024,
    fogHeight: 2.6,
    fogFalloff: 0.2,
    fogColor: '#486ba3',
    sunRays: 0.65,
    lightRays: 1.3,
    anisotropy: 0.72,
    mistDrift: 0.28
  }
};

function makeWhiteDummyTex() {
  const data = new Uint8Array([255, 255, 255, 255]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.needsUpdate = true;
  return tex;
}

const VOLUMETRIC_RAYMARCH_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const VOLUMETRIC_RAYMARCH_FRAG = /* glsl */ `
  precision highp float;

  varying vec2 vUv;

  uniform sampler2D tDepth;
  uniform sampler2D tSunShadow;
  uniform sampler2D tSpotShadow;

  uniform mat4 uInvViewProj;
  uniform mat4 uSunShadowMatrix;
  uniform mat4 uSpotShadowMatrix;
  uniform vec3 uCamPos;
  uniform vec2 uVolRes;
  uniform float uTime;

  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uSunIntensity;
  uniform float uHasSunShadow;

  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uFogHeight;
  uniform float uFogFalloff;
  uniform float uSunRays;
  uniform float uLightRays;
  uniform float uAnisotropy;
  uniform float uMistDrift;
  uniform float uMaxDist;
  uniform int uSteps;

  uniform int uLightCount;
  uniform int uHeroSpotIndex;
  uniform vec3 uLightPos[${MAX_LOCAL_LIGHTS}];
  uniform vec3 uLightColor[${MAX_LOCAL_LIGHTS}];
  uniform vec3 uLightDir[${MAX_LOCAL_LIGHTS}];
  // x: range, y: decay, z: cosOuterAngle (<= -1.5 means PointLight), w: penumbra
  uniform vec4 uLightParams[${MAX_LOCAL_LIGHTS}];

  // Three.js RGBADepthPacking unpacker
  float unpackRGBAToDepth(const in vec4 v) {
    return dot(v, vec4(1.0 / (256.0 * 256.0 * 256.0), 1.0 / (256.0 * 256.0), 1.0 / 256.0, 1.0) * (255.0 / 256.0));
  }

  // Interleaved Gradient Noise (fast, artifact-free blue-noise-like jitter)
  float ign(vec2 p) {
    return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
  }

  // Henyey-Greenstein anisotropic scattering phase function
  float hgPhase(float cosTheta, float g) {
    float g2 = g * g;
    float denom = max(0.08, 1.0 + g2 - 2.0 * g * cosTheta);
    return (1.0 - g2) / (4.0 * 3.14159265 * pow(denom, 1.5));
  }

  // Ultra-cheap 3D mist modulation (no texture fetch)
  float mistNoise(vec3 p, float t) {
    vec3 q = p * 0.26 + vec3(t * 0.16, t * 0.04, -t * 0.12);
    float n1 = sin(q.x + cos(q.z * 1.15)) * cos(q.y * 0.85 + sin(q.x * 0.7));
    float n2 = sin(q.z * 1.9 - q.x * 1.4 + t * 0.22);
    return 0.5 + 0.5 * (n1 * 0.65 + n2 * 0.35);
  }

  float sampleShadow(sampler2D shadowTex, mat4 shadowMat, vec3 worldPos, float bias) {
    vec4 sc = shadowMat * vec4(worldPos, 1.0);
    if (sc.w <= 0.0001) return 1.0;
    vec3 proj = sc.xyz / sc.w;
    if (proj.x < 0.002 || proj.x > 0.998 || proj.y < 0.002 || proj.y > 0.998 || proj.z < 0.0 || proj.z > 1.0) {
      return 1.0;
    }
    float d = unpackRGBAToDepth(texture2D(shadowTex, proj.xy));
    return step(proj.z - bias, d);
  }

  void main() {
    float rawDepth = texture2D(tDepth, vUv).x;
    vec4 ndc = vec4(vUv * 2.0 - 1.0, rawDepth * 2.0 - 1.0, 1.0);
    vec4 wp4 = uInvViewProj * ndc;
    vec3 worldPos = wp4.xyz / wp4.w;

    vec3 rayVec = worldPos - uCamPos;
    float sceneDist = length(rayVec);
    vec3 rayDir = rayVec / max(0.0001, sceneDist);

    // Clamp sky depth so crepuscular sunbeams stream through open air
    bool isSky = rawDepth >= 0.9998;
    float marchDist = isSky ? uMaxDist : min(sceneDist, uMaxDist);

    if (marchDist < 0.05) {
      gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
      return;
    }

    int steps = uSteps;
    float fSteps = float(steps);
    float stepLen = marchDist / fSteps;
    float jitter = ign(gl_FragCoord.xy);

    // Sun forward-scattering phase (precomputed once per ray!)
    float sunCos = dot(rayDir, uSunDir);
    float sunPhase = mix(0.25, hgPhase(sunCos, uAnisotropy), 0.85);
    // Extra forward sun halo glow when looking near the sun
    float sunHalo = pow(max(sunCos, 0.0), 12.0) * 0.45;

    vec3 accumLight = vec3(0.0);
    float transmittance = 1.0;

    float baseDens = max(0.0, uFogDensity);

    for (int i = 0; i < 24; i++) {
      if (i >= steps) break;
      float t = (float(i) + jitter) * stepLen;
      vec3 p = uCamPos + rayDir * t;

      // Height-based exponential fog density + subtle animated mist texture
      float heightFactor = exp(-max(0.0, p.y - uFogHeight) * uFogFalloff);
      float drift = uMistDrift > 0.001 ? mix(1.0, 0.45 + mistNoise(p, uTime) * 1.15, uMistDrift) : 1.0;
      float localDensity = baseDens * heightFactor * drift;

      // 1. Directional Sunrays (true shadow-occluded volumetric god rays!)
      vec3 stepScatter = uFogColor * (localDensity * 0.32);

      if (uSunRays > 0.001 && uSunIntensity > 0.01) {
        float sunVis = uHasSunShadow > 0.5
          ? sampleShadow(tSunShadow, uSunShadowMatrix, p, 0.003)
          : 1.0;
        float rayContrib = sunVis * (sunPhase + sunHalo * (isSky ? 1.0 : 0.45));
        // Keep subtle sunray shafts visible even when base fog density is low
        float sunMedia = max(localDensity, baseDens * 0.35 + 0.004 * heightFactor);
        stepScatter += uSunColor * (uSunIntensity * uSunRays * rayContrib * sunMedia * 1.55);
      }

      // 2. Local PointLight & SpotLight Volumetric Rays (with SpotLight cone + shadow occlusion!)
      if (uLightRays > 0.001 && uLightCount > 0) {
        float lightMedia = max(localDensity, baseDens * 0.5 + 0.005);
        for (int li = 0; li < ${MAX_LOCAL_LIGHTS}; li++) {
          if (li >= uLightCount) break;
          vec3 toLight = uLightPos[li] - p;
          float d2 = dot(toLight, toLight);
          float range = uLightParams[li].x;
          if (d2 >= range * range) continue;

          float d = sqrt(max(0.0004, d2));
          vec3 lDir = toLight / d;

          // Smooth distance attenuation matching physically-based Three.js falloff
          float rangeRatio = clamp(1.0 - pow(d / range, 4.0), 0.0, 1.0);
          float atten = (rangeRatio * rangeRatio) / (1.0 + d2 * 0.35 * uLightParams[li].y);

          // SpotLight cone check (cosOuter > -1.5 identifies a SpotLight)
          float cosOuter = uLightParams[li].z;
          float spotFactor = 1.0;
          if (cosOuter > -1.5) {
            float theta = dot(-lDir, uLightDir[li]);
            float penumbra = clamp(uLightParams[li].w, 0.02, 0.99);
            float cosInner = mix(cosOuter, 1.0, penumbra * 0.55);
            spotFactor = smoothstep(cosOuter, max(cosOuter + 0.005, cosInner), theta);
            if (spotFactor <= 0.002) continue;

            // True shadow-occluded SpotLight volumetric shaft on hero SpotLight!
            if (li == uHeroSpotIndex) {
              spotFactor *= sampleShadow(tSpotShadow, uSpotShadowMatrix, p, 0.0045);
            }
          }

          float lCos = dot(rayDir, lDir);
          float lPhase = mix(0.32, hgPhase(lCos, min(0.72, uAnisotropy * 0.85)), 0.72);
          stepScatter += uLightColor[li] * (atten * spotFactor * lPhase * lightMedia * uLightRays * 0.95);
        }
      }

      // Beer-Lambert optical integration
      float extinction = localDensity * stepLen;
      float stepTrans = exp(-extinction);
      accumLight += transmittance * stepScatter * stepLen;
      transmittance *= stepTrans;

      if (transmittance < 0.02) break;
    }

    // Clamp HDR spikes so Bloom stays tasteful and clean
    accumLight = min(accumLight, vec3(3.2));
    gl_FragColor = vec4(accumLight, clamp(transmittance, 0.0, 1.0));
  }
`;

const VOLUMETRIC_COMPOSITE_FRAG = /* glsl */ `
  precision highp float;

  varying vec2 vUv;

  uniform sampler2D tDiffuse;
  uniform sampler2D tDepth;
  uniform sampler2D tVolumetric;
  uniform vec2 uVolTexel;
  uniform float uNear;
  uniform float uFar;

  float linearizeDepth(float d) {
    float z = d * 2.0 - 1.0;
    return (2.0 * uNear * uFar) / max(0.0001, uFar + uNear - z * (uFar - uNear));
  }

  void main() {
    vec4 base = texture2D(tDiffuse, vUv);
    float centerLin = linearizeDepth(texture2D(tDepth, vUv).x);

    // Fast 5-tap depth-aware bilateral upsample removes IGN jitter while preserving crisp object edges
    vec2 offsets[5];
    offsets[0] = vec2(0.0, 0.0);
    offsets[1] = vec2(uVolTexel.x, 0.0);
    offsets[2] = vec2(-uVolTexel.x, 0.0);
    offsets[3] = vec2(0.0, uVolTexel.y);
    offsets[4] = vec2(0.0, -uVolTexel.y);

    float spatialW[5];
    spatialW[0] = 0.40;
    spatialW[1] = 0.15;
    spatialW[2] = 0.15;
    spatialW[3] = 0.15;
    spatialW[4] = 0.15;

    vec4 volSum = vec4(0.0);
    float wSum = 0.0;

    for (int i = 0; i < 5; i++) {
      vec2 sampleUv = clamp(vUv + offsets[i], vec2(0.001), vec2(0.999));
      float sampleLin = linearizeDepth(texture2D(tDepth, sampleUv).x);
      float depthDiff = abs(sampleLin - centerLin) / max(1.0, centerLin * 0.25);
      float w = spatialW[i] * exp(-depthDiff * 2.2);
      volSum += texture2D(tVolumetric, sampleUv) * w;
      wSum += w;
    }

    vec4 vol = wSum > 0.0001 ? (volSum / wSum) : texture2D(tVolumetric, vUv);

    // Physical compositing: attenuate distant scene by fog transmittance, add in-scattered light rays
    vec3 finalRgb = base.rgb * vol.a + vol.rgb;
    gl_FragColor = vec4(finalRgb, base.a);
  }
`;

export class VolumetricPass extends Pass {
  constructor({ camera, sunLight, getSceneObjects }) {
    super();

    this.camera = camera;
    this.sunLight = sunLight;
    this.getSceneObjects = getSceneObjects;
    this.needsSwap = true;

    this.qualityKey = 'balanced';
    this.enabled = true;

    this.settings = {
      ...VOLUMETRIC_PRESETS.studioDaylight,
      maxDist: 52
    };

    this.dummyWhite = makeWhiteDummyTex();
    this.invViewProj = new THREE.Matrix4();
    this.viewProj = new THREE.Matrix4();
    this.tmpPos = new THREE.Vector3();
    this.tmpTgt = new THREE.Vector3();
    this.tmpDir = new THREE.Vector3();
    this.tmpCol = new THREE.Color();

    this.fullWidth = 800;
    this.fullHeight = 600;

    this.volumetricRT = new THREE.WebGLRenderTarget(320, 180, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false
    });

    const lightPosArr = Array.from({ length: MAX_LOCAL_LIGHTS }, () => new THREE.Vector3());
    const lightColArr = Array.from({ length: MAX_LOCAL_LIGHTS }, () => new THREE.Color());
    const lightDirArr = Array.from({ length: MAX_LOCAL_LIGHTS }, () => new THREE.Vector3(0, -1, 0));
    const lightParamsArr = Array.from({ length: MAX_LOCAL_LIGHTS }, () => new THREE.Vector4(10, 1.5, -2.0, 0.5));

    this.raymarchMat = new THREE.ShaderMaterial({
      vertexShader: VOLUMETRIC_RAYMARCH_VERT,
      fragmentShader: VOLUMETRIC_RAYMARCH_FRAG,
      depthWrite: false,
      depthTest: false,
      uniforms: {
        tDepth: { value: null },
        tSunShadow: { value: this.dummyWhite },
        tSpotShadow: { value: this.dummyWhite },
        uInvViewProj: { value: new THREE.Matrix4() },
        uSunShadowMatrix: { value: new THREE.Matrix4() },
        uSpotShadowMatrix: { value: new THREE.Matrix4() },
        uCamPos: { value: new THREE.Vector3() },
        uVolRes: { value: new THREE.Vector2(320, 180) },
        uTime: { value: 0 },

        uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.4).normalize() },
        uSunColor: { value: new THREE.Color('#fff6ea') },
        uSunIntensity: { value: 2.5 },
        uHasSunShadow: { value: 0 },

        uFogColor: { value: new THREE.Color(this.settings.fogColor) },
        uFogDensity: { value: this.settings.fogDensity },
        uFogHeight: { value: this.settings.fogHeight },
        uFogFalloff: { value: this.settings.fogFalloff },
        uSunRays: { value: this.settings.sunRays },
        uLightRays: { value: this.settings.lightRays },
        uAnisotropy: { value: this.settings.anisotropy },
        uMistDrift: { value: this.settings.mistDrift },
        uMaxDist: { value: this.settings.maxDist },
        uSteps: { value: VOLUMETRIC_QUALITY.balanced.steps },

        uLightCount: { value: 0 },
        uHeroSpotIndex: { value: -1 },
        uLightPos: { value: lightPosArr },
        uLightColor: { value: lightColArr },
        uLightDir: { value: lightDirArr },
        uLightParams: { value: lightParamsArr }
      }
    });

    this.compositeMat = new THREE.ShaderMaterial({
      vertexShader: VOLUMETRIC_RAYMARCH_VERT,
      fragmentShader: VOLUMETRIC_COMPOSITE_FRAG,
      depthWrite: false,
      depthTest: false,
      uniforms: {
        tDiffuse: { value: null },
        tDepth: { value: null },
        tVolumetric: { value: this.volumetricRT.texture },
        uVolTexel: { value: new THREE.Vector2(1 / 320, 1 / 180) },
        uNear: { value: 0.1 },
        uFar: { value: 700 }
      }
    });

    this.raymarchQuad = new FullScreenQuad(this.raymarchMat);
    this.compositeQuad = new FullScreenQuad(this.compositeMat);
  }

  applyWorldPreset(presetKey) {
    const p = VOLUMETRIC_PRESETS[presetKey] || VOLUMETRIC_PRESETS.studioDaylight;
    Object.assign(this.settings, p);
  }

  setQuality(key) {
    this.qualityKey = VOLUMETRIC_QUALITY[key] ? key : 'balanced';
    const q = VOLUMETRIC_QUALITY[this.qualityKey];
    this.raymarchMat.uniforms.uSteps.value = q.steps;
    this.updateVolumetricTargetSize();
  }

  updateVolumetricTargetSize() {
    const q = VOLUMETRIC_QUALITY[this.qualityKey] || VOLUMETRIC_QUALITY.balanced;
    const vw = Math.max(96, Math.round(this.fullWidth * q.scale));
    const vh = Math.max(54, Math.round(this.fullHeight * q.scale));
    this.volumetricRT.setSize(vw, vh);
    this.raymarchMat.uniforms.uVolRes.value.set(vw, vh);
    this.compositeMat.uniforms.uVolTexel.value.set(1 / vw, 1 / vh);
  }

  setSize(width, height) {
    this.fullWidth = Math.max(1, width);
    this.fullHeight = Math.max(1, height);
    this.updateVolumetricTargetSize();
  }

  collectLocalLights() {
    const u = this.raymarchMat.uniforms;
    const objs = this.getSceneObjects ? this.getSceneObjects() : [];
    const camPos = this.camera.position;

    // Collect visible SpotLights & PointLights, prioritized by proximity & brightness
    const candidates = [];
    for (const o of objs) {
      if (!o.visible || (!o.isPointLight && !o.isSpotLight)) continue;
      const volMul = o.userData.volumetricIntensity ?? 1.0;
      if (o.intensity <= 0.05 || volMul <= 0.01) continue;
      o.getWorldPosition(this.tmpPos);
      const dist = this.tmpPos.distanceTo(camPos);
      const range = o.distance > 0 ? o.distance : 18;
      if (dist > range + this.settings.maxDist) continue;
      const score = (o.intensity * volMul) / (1 + dist * 0.25) + (o.isSpotLight && o.castShadow ? 100 : 0);
      candidates.push({ light: o, score, volMul });
    }

    candidates.sort((a, b) => b.score - a.score);
    const count = Math.min(MAX_LOCAL_LIGHTS, candidates.length);
    u.uLightCount.value = count;
    u.uHeroSpotIndex.value = -1;
    u.tSpotShadow.value = this.dummyWhite;

    for (let i = 0; i < count; i++) {
      const { light, volMul } = candidates[i];
      light.getWorldPosition(this.tmpPos);
      u.uLightPos.value[i].copy(this.tmpPos);

      // Scale light color by intensity & per-light volumetric multiplier
      const effIntensity = Math.min(18, light.intensity * 0.12 * volMul);
      u.uLightColor.value[i].copy(light.color).multiplyScalar(effIntensity);

      const range = light.distance > 0 ? light.distance : 18;
      const decay = light.decay ?? 1.6;

      if (light.isSpotLight) {
        light.target.getWorldPosition(this.tmpTgt);
        this.tmpDir.subVectors(this.tmpTgt, this.tmpPos).normalize();
        u.uLightDir.value[i].copy(this.tmpDir);
        const cosOuter = Math.cos(light.angle || Math.PI / 3.4);
        u.uLightParams.value[i].set(range, decay, cosOuter, light.penumbra ?? 0.6);

        if (u.uHeroSpotIndex.value === -1 && light.castShadow && light.shadow?.map) {
          u.uHeroSpotIndex.value = i;
          u.tSpotShadow.value = light.shadow.map.texture;
          u.uSpotShadowMatrix.value.copy(light.shadow.matrix);
        }
      } else {
        u.uLightDir.value[i].set(0, -1, 0);
        // z = -2.0 signals PointLight in fragment shader
        u.uLightParams.value[i].set(range, decay, -2.0, 0.0);
      }
    }
  }

  render(renderer, writeBuffer, readBuffer, deltaTime) {
    if (!readBuffer?.depthTexture) {
      // Fallback safely if depth texture isn't ready
      return;
    }

    const u = this.raymarchMat.uniforms;
    u.uTime.value += Math.min(deltaTime || 0.016, 0.05);
    u.tDepth.value = readBuffer.depthTexture;

    // Camera matrices for world-space reconstruction
    this.camera.updateMatrixWorld();
    this.viewProj.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    this.invViewProj.copy(this.viewProj).invert();
    u.uInvViewProj.value.copy(this.invViewProj);
    u.uCamPos.value.copy(this.camera.position);

    // Sun directional light + real cached shadow map
    if (this.sunLight) {
      this.sunLight.getWorldPosition(this.tmpDir).normalize();
      u.uSunDir.value.copy(this.tmpDir);
      u.uSunColor.value.copy(this.sunLight.color);
      u.uSunIntensity.value = this.sunLight.intensity;
      if (this.sunLight.castShadow && this.sunLight.shadow?.map) {
        u.uHasSunShadow.value = 1.0;
        u.tSunShadow.value = this.sunLight.shadow.map.texture;
        u.uSunShadowMatrix.value.copy(this.sunLight.shadow.matrix);
      } else {
        u.uHasSunShadow.value = 0.0;
        u.tSunShadow.value = this.dummyWhite;
      }
    }

    // Sync user-tunable volumetric uniforms
    u.uFogColor.value.set(this.settings.fogColor || '#c9daf0');
    u.uFogDensity.value = this.settings.fogDensity;
    u.uFogHeight.value = this.settings.fogHeight;
    u.uFogFalloff.value = this.settings.fogFalloff;
    u.uSunRays.value = this.settings.sunRays;
    u.uLightRays.value = this.settings.lightRays;
    u.uAnisotropy.value = this.settings.anisotropy;
    u.uMistDrift.value = this.settings.mistDrift;
    u.uMaxDist.value = this.settings.maxDist;

    this.collectLocalLights();

    // 1. Quarter/half-res volumetric raymarch pass
    renderer.setRenderTarget(this.volumetricRT);
    this.raymarchQuad.render(renderer);

    // 2. Depth-aware bilateral upsample & physical composite pass
    const cu = this.compositeMat.uniforms;
    cu.tDiffuse.value = readBuffer.texture;
    cu.tDepth.value = readBuffer.depthTexture;
    cu.tVolumetric.value = this.volumetricRT.texture;
    cu.uNear.value = this.camera.near;
    cu.uFar.value = this.camera.far;

    if (this.renderToScreen) {
      renderer.setRenderTarget(null);
    } else {
      renderer.setRenderTarget(writeBuffer);
    }
    this.compositeQuad.render(renderer);
  }

  dispose() {
    this.volumetricRT.dispose();
    this.dummyWhite.dispose();
    this.raymarchMat.dispose();
    this.compositeMat.dispose();
    this.raymarchQuad.dispose();
    this.compositeQuad.dispose();
  }
}
