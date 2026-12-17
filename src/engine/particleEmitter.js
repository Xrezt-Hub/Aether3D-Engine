import * as THREE from 'three';

/**
 * Configurable 3D Particle Emitter System for Aether3D Engine
 * GPU-friendly ShaderMaterial points with per-particle color, alpha fade, and size curve.
 * Presets: Fire, Smoke, Sparks, Rain, Snow, Magic Portal.
 */

const MAX_POOL = 360;

export const PARTICLE_PRESETS = {
  fire: {
    label: 'Fire',
    enabled: true,
    rate: 72,
    lifetime: 1.05,
    speed: 2.2,
    spread: 0.45,
    size: 1.15,
    gravity: 1.4,
    turbulence: 0.9,
    colorStart: '#fef08a',
    colorEnd: '#ea580c',
    blending: 'additive',
    opacity: 0.92,
    softness: 1.85,
    sizeEndRatio: 0.25,
    gizmoColor: '#f97316'
  },
  smoke: {
    label: 'Smoke',
    enabled: true,
    rate: 32,
    lifetime: 2.8,
    speed: 1.1,
    spread: 0.5,
    size: 1.8,
    gravity: 0.45,
    turbulence: 0.75,
    colorStart: '#9ca3af',
    colorEnd: '#334155',
    blending: 'normal',
    opacity: 0.46,
    softness: 2.2,
    sizeEndRatio: 2.1,
    gizmoColor: '#94a3b8'
  },
  sparks: {
    label: 'Sparks',
    enabled: true,
    rate: 85,
    lifetime: 1.15,
    speed: 4.8,
    spread: 0.25,
    size: 0.42,
    gravity: -9.2,
    turbulence: 0.5,
    colorStart: '#ffffff',
    colorEnd: '#f59e0b',
    blending: 'additive',
    opacity: 1.0,
    softness: 1.15,
    sizeEndRatio: 0.18,
    gizmoColor: '#fbbf24'
  },
  rain: {
    label: 'Rain',
    enabled: true,
    rate: 185,
    lifetime: 1.45,
    speed: 9.8,
    spread: 8.5,
    size: 0.34,
    gravity: -5.5,
    turbulence: 0.2,
    colorStart: '#bae6fd',
    colorEnd: '#38bdf8',
    blending: 'normal',
    opacity: 0.65,
    softness: 1.0,
    sizeEndRatio: 0.85,
    gizmoColor: '#38bdf8'
  },
  snow: {
    label: 'Snow',
    enabled: true,
    rate: 95,
    lifetime: 4.2,
    speed: 1.65,
    spread: 9.0,
    size: 0.52,
    gravity: -0.35,
    turbulence: 1.25,
    colorStart: '#ffffff',
    colorEnd: '#cbd5e1',
    blending: 'normal',
    opacity: 0.85,
    softness: 1.45,
    sizeEndRatio: 0.85,
    gizmoColor: '#e2e8f0'
  },
  portal: {
    label: 'Magic Portal',
    enabled: true,
    rate: 115,
    lifetime: 1.6,
    speed: 1.5,
    spread: 1.6,
    size: 0.82,
    gravity: 0.35,
    turbulence: 1.1,
    colorStart: '#22d3ee',
    colorEnd: '#818cf8',
    blending: 'additive',
    opacity: 0.95,
    softness: 1.5,
    sizeEndRatio: 0.18,
    gizmoColor: '#818cf8'
  }
};

export function getEmitterPresetConfig(presetKey = 'fire') {
  const key = PARTICLE_PRESETS[presetKey] ? presetKey : 'fire';
  return { preset: key, ...PARTICLE_PRESETS[key] };
}

function createParticleMaterial(cfg) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: cfg.blending === 'normal' ? THREE.NormalBlending : THREE.AdditiveBlending,
    uniforms: {
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uOpacity: { value: cfg.opacity ?? 0.9 },
      uSoftness: { value: cfg.softness ?? 1.6 }
    },
    vertexShader: `
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aAlpha;
      varying vec3 vColor;
      varying float vAlpha;
      uniform float uPixelRatio;

      void main() {
        vColor = aColor;
        vAlpha = aAlpha;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float dist = max(0.6, -mvPosition.z);
        gl_PointSize = clamp(aSize * uPixelRatio * (260.0 / dist), 1.0, 140.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vAlpha;
      uniform float uOpacity;
      uniform float uSoftness;

      void main() {
        if (vAlpha <= 0.004) discard;
        vec2 uv = gl_PointCoord - vec2(0.5);
        float d = length(uv) * 2.0;
        if (d > 1.0) discard;
        float falloff = pow(1.0 - d, uSoftness);
        float alpha = falloff * vAlpha * uOpacity;
        if (alpha <= 0.004) discard;
        gl_FragColor = vec4(vColor, alpha);
      }
    `
  });
}

export function createParticleEmitterNode(presetKey = 'fire', overrides = {}) {
  const baseCfg = getEmitterPresetConfig(presetKey);
  const cfg = { ...baseCfg, ...(overrides.emitter || {}) };
  if (overrides.preset && PARTICLE_PRESETS[overrides.preset]) {
    cfg.preset = overrides.preset;
  }

  const group = new THREE.Group();
  group.name = overrides.name || `${PARTICLE_PRESETS[cfg.preset]?.label.replace(/\s+/g, '') || 'Particle'}FX`;

  // Lightweight clickable gizmo diamond shown in Editor mode (hidden automatically during Play Mode)
  const gizmoMat = new THREE.MeshStandardMaterial({
    color: cfg.gizmoColor || cfg.colorStart || '#38bdf8',
    emissive: cfg.colorStart || '#38bdf8',
    emissiveIntensity: 0.75,
    roughness: 0.25,
    metalness: 0.2,
    transparent: true,
    opacity: 0.78
  });
  const gizmoMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), gizmoMat);
  gizmoMesh.userData.isEmitterGizmo = true;
  gizmoMesh.castShadow = false;
  gizmoMesh.receiveShadow = false;
  group.add(gizmoMesh);

  // Particle BufferGeometry pool
  const positions = new Float32Array(MAX_POOL * 3);
  const colors = new Float32Array(MAX_POOL * 3);
  const sizes = new Float32Array(MAX_POOL);
  const alphas = new Float32Array(MAX_POOL);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));

  const mat = createParticleMaterial(cfg);
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  // Disable raycasting on individual points so clicking empty space selects cleanly via the core handle
  points.raycast = () => {};
  group.add(points);

  // Per-particle simulation arrays
  const particles = Array.from({ length: MAX_POOL }, () => ({
    alive: false,
    age: 0,
    maxAge: 1,
    vx: 0,
    vy: 0,
    vz: 0,
    angle: 0,
    radius: 0,
    seed: Math.random() * 100
  }));

  const runtime = {
    points,
    geo,
    mat,
    gizmoMesh,
    particles,
    positions,
    colors,
    sizes,
    alphas,
    emitAccum: 0,
    cursor: 0,
    elapsed: 0,
    cStart: new THREE.Color(cfg.colorStart),
    cEnd: new THREE.Color(cfg.colorEnd),
    tmpColor: new THREE.Color()
  };

  group.userData = {
    kind: 'emitter',
    isEmitter: true,
    role: 'trigger',
    emitter: cfg,
    _emitterRuntime: runtime,
    keyframes: overrides.keyframes || [],
    script: overrides.script || '',
    scriptLang: overrides.scriptLang || 'lfs'
  };

  // Pre-warm a small batch so the effect is visible immediately when added
  prewarmEmitter(group, 0.75);
  return group;
}

export function applyEmitterPreset(obj, presetKey) {
  if (!obj?.userData?.isEmitter) return;
  const fresh = getEmitterPresetConfig(presetKey);
  Object.assign(obj.userData.emitter, fresh);
  syncEmitterVisuals(obj);
  clearEmitterParticles(obj);
  prewarmEmitter(obj, 0.65);
}

export function syncEmitterVisuals(obj) {
  if (!obj?.userData?.isEmitter) return;
  const cfg = obj.userData.emitter;
  const rt = obj.userData._emitterRuntime;
  if (!rt) return;

  rt.cStart.set(cfg.colorStart || '#ffffff');
  rt.cEnd.set(cfg.colorEnd || '#38bdf8');
  rt.mat.uniforms.uOpacity.value = Math.max(0.05, Math.min(1, Number(cfg.opacity ?? 0.9)));
  rt.mat.uniforms.uSoftness.value = Math.max(0.6, Math.min(4, Number(cfg.softness ?? 1.6)));
  rt.mat.blending = cfg.blending === 'normal' ? THREE.NormalBlending : THREE.AdditiveBlending;
  rt.mat.needsUpdate = true;

  if (rt.gizmoMesh?.material) {
    rt.gizmoMesh.material.color.set(cfg.colorStart || '#38bdf8');
    rt.gizmoMesh.material.emissive.set(cfg.colorStart || '#38bdf8');
  }
}

export function clearEmitterParticles(obj) {
  const rt = obj?.userData?._emitterRuntime;
  if (!rt) return;
  for (let i = 0; i < MAX_POOL; i++) {
    rt.particles[i].alive = false;
    rt.alphas[i] = 0;
    rt.sizes[i] = 0;
  }
  rt.geo.attributes.aAlpha.needsUpdate = true;
  rt.geo.attributes.aSize.needsUpdate = true;
}

export function setEmitterGizmoVisible(obj, visible) {
  const rt = obj?.userData?._emitterRuntime;
  if (rt?.gizmoMesh) {
    rt.gizmoMesh.visible = !!visible;
  }
}

function spawnOneParticle(obj) {
  const cfg = obj.userData.emitter;
  const rt = obj.userData._emitterRuntime;
  const idx = rt.cursor;
  rt.cursor = (rt.cursor + 1) % MAX_POOL;

  const p = rt.particles[idx];
  p.alive = true;
  p.age = 0;
  p.maxAge = Math.max(0.15, (Number(cfg.lifetime) || 1.2) * (0.72 + Math.random() * 0.55));
  p.seed = Math.random() * Math.PI * 2;

  const spread = Math.max(0.02, Number(cfg.spread) || 0.4);
  const spd = Number(cfg.speed) || 1.5;
  const preset = cfg.preset || 'fire';

  let px = 0;
  let py = 0;
  let pz = 0;

  if (preset === 'fire') {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * spread;
    px = Math.cos(a) * r;
    py = Math.random() * 0.14;
    pz = Math.sin(a) * r;
    p.vx = (Math.random() - 0.5) * 0.55;
    p.vy = spd * (0.7 + Math.random() * 0.6);
    p.vz = (Math.random() - 0.5) * 0.55;
  } else if (preset === 'smoke') {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * spread;
    px = Math.cos(a) * r;
    py = Math.random() * 0.25;
    pz = Math.sin(a) * r;
    p.vx = (Math.random() - 0.5) * 0.6;
    p.vy = spd * (0.7 + Math.random() * 0.55);
    p.vz = (Math.random() - 0.5) * 0.6;
  } else if (preset === 'sparks') {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.random() * Math.PI * 0.58;
    const v = spd * (0.55 + Math.random() * 0.8);
    px = (Math.random() - 0.5) * spread;
    py = Math.random() * 0.15;
    pz = (Math.random() - 0.5) * spread;
    p.vx = Math.sin(phi) * Math.cos(theta) * v;
    p.vy = Math.cos(phi) * v + 0.8;
    p.vz = Math.sin(phi) * Math.sin(theta) * v;
  } else if (preset === 'rain') {
    px = (Math.random() - 0.5) * spread * 2;
    py = (Math.random() - 0.2) * 1.4;
    pz = (Math.random() - 0.5) * spread * 2;
    p.vx = -0.6 + (Math.random() - 0.5) * 0.2;
    p.vy = -Math.abs(spd) * (0.85 + Math.random() * 0.3);
    p.vz = 0.25;
  } else if (preset === 'snow') {
    px = (Math.random() - 0.5) * spread * 2;
    py = (Math.random() - 0.2) * 1.6;
    pz = (Math.random() - 0.5) * spread * 2;
    p.vx = (Math.random() - 0.5) * 0.45;
    p.vy = -Math.abs(spd) * (0.65 + Math.random() * 0.5);
    p.vz = (Math.random() - 0.5) * 0.45;
  } else if (preset === 'portal') {
    p.angle = Math.random() * Math.PI * 2;
    p.radius = spread * (0.75 + Math.random() * 0.35);
    px = Math.cos(p.angle) * p.radius;
    py = (Math.random() - 0.5) * 0.45;
    pz = Math.sin(p.angle) * p.radius;
    p.vx = 0;
    p.vy = spd * 0.45 * (0.6 + Math.random() * 0.8);
    p.vz = 0;
  } else {
    px = (Math.random() - 0.5) * spread;
    py = 0;
    pz = (Math.random() - 0.5) * spread;
    p.vx = (Math.random() - 0.5) * spd;
    p.vy = spd;
    p.vz = (Math.random() - 0.5) * spd;
  }

  rt.positions[idx * 3] = px;
  rt.positions[idx * 3 + 1] = py;
  rt.positions[idx * 3 + 2] = pz;
}

export function updateParticleEmitter(obj, dt) {
  if (!obj?.userData?.isEmitter || !obj.visible) return;
  const cfg = obj.userData.emitter;
  const rt = obj.userData._emitterRuntime;
  if (!rt) return;

  const step = Math.min(dt, 0.05);
  rt.elapsed += step;

  // Gently spin editor handle diamond
  if (rt.gizmoMesh && rt.gizmoMesh.visible) {
    rt.gizmoMesh.rotation.y += step * 1.2;
  }

  if (cfg.enabled !== false) {
    const rate = Math.max(0, Math.min(260, Number(cfg.rate) || 0));
    rt.emitAccum += rate * step;
    const toSpawn = Math.min(24, Math.floor(rt.emitAccum));
    if (toSpawn > 0) {
      rt.emitAccum -= toSpawn;
      for (let s = 0; s < toSpawn; s++) spawnOneParticle(obj);
    }
  }

  const preset = cfg.preset || 'fire';
  const gravity = Number(cfg.gravity) || 0;
  const turb = Number(cfg.turbulence) || 0;
  const baseSize = Math.max(0.08, Number(cfg.size) || 0.8);
  const endRatio = cfg.sizeEndRatio ?? (preset === 'smoke' ? 2.1 : 0.25);

  for (let i = 0; i < MAX_POOL; i++) {
    const p = rt.particles[i];
    if (!p.alive) continue;

    p.age += step;
    if (p.age >= p.maxAge) {
      p.alive = false;
      rt.alphas[i] = 0;
      rt.sizes[i] = 0;
      continue;
    }

    const t = p.age / p.maxAge;
    const i3 = i * 3;

    if (preset === 'portal') {
      p.angle += step * (2.4 + Number(cfg.speed || 1.5) * 0.7);
      const r = p.radius * (1 - t * 0.62);
      rt.positions[i3] = Math.cos(p.angle) * r;
      rt.positions[i3 + 1] += p.vy * step;
      rt.positions[i3 + 2] = Math.sin(p.angle) * r;
    } else {
      p.vy += gravity * step;
      if (turb > 0) {
        const wave = Math.sin(rt.elapsed * 3.4 + p.seed + p.age * 2.5);
        const waveZ = Math.cos(rt.elapsed * 2.8 + p.seed + p.age * 2.1);
        if (preset === 'fire') {
          // Pull flame gently inward as it rises
          rt.positions[i3] *= Math.max(0.92, 1 - step * 0.65);
          rt.positions[i3 + 2] *= Math.max(0.92, 1 - step * 0.65);
        }
        rt.positions[i3] += (p.vx + wave * turb * 0.65) * step;
        rt.positions[i3 + 1] += p.vy * step;
        rt.positions[i3 + 2] += (p.vz + waveZ * turb * 0.65) * step;
      } else {
        rt.positions[i3] += p.vx * step;
        rt.positions[i3 + 1] += p.vy * step;
        rt.positions[i3 + 2] += p.vz * step;
      }
    }

    // Smooth fade-in then fade-out envelope
    const fadeIn = Math.min(1, t / 0.14);
    const fadeOut = Math.pow(1 - t, preset === 'rain' ? 0.65 : 1.35);
    rt.alphas[i] = fadeIn * fadeOut;

    // Interpolate size & color across particle lifetime
    rt.sizes[i] = baseSize * (1 + (endRatio - 1) * t);
    rt.tmpColor.copy(rt.cStart).lerp(rt.cEnd, t);
    rt.colors[i3] = rt.tmpColor.r;
    rt.colors[i3 + 1] = rt.tmpColor.g;
    rt.colors[i3 + 2] = rt.tmpColor.b;
  }

  rt.geo.attributes.position.needsUpdate = true;
  rt.geo.attributes.aColor.needsUpdate = true;
  rt.geo.attributes.aSize.needsUpdate = true;
  rt.geo.attributes.aAlpha.needsUpdate = true;
}

export function prewarmEmitter(obj, seconds = 0.7) {
  const steps = Math.ceil(seconds / 0.04);
  for (let i = 0; i < steps; i++) {
    updateParticleEmitter(obj, 0.04);
  }
}

export function disposeEmitter(obj) {
  const rt = obj?.userData?._emitterRuntime;
  if (!rt) return;
  rt.geo.dispose();
  rt.mat.dispose();
  if (rt.gizmoMesh) {
    rt.gizmoMesh.geometry.dispose();
    rt.gizmoMesh.material.dispose();
  }
}
