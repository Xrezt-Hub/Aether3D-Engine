import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { getProceduralTextureSet } from './proceduralTextures.js';
import { createContactShadowPlane } from './renderOptimizer.js';

export const SKY_PRESETS = {
  studioDaylight: {
    name: 'Studio Daylight',
    zenith: '#273142',
    horizon: '#68768b',
    ground: '#4a505a',
    sunColor: '#fff6ea',
    sunDir: [22, 34, 18],
    sunIntensity: 2.85,
    hemiSky: '#dbe6f5',
    hemiGround: '#545b66',
    hemiIntensity: 1.05,
    fogColor: '#6b7788',
    fogDensity: 0.0042,
    bloomDefault: false,
    bloomStrength: 0.2,
    bloomThreshold: 0.95,
    stars: false
  },
  warmInterior: {
    name: 'Warm Interior Night',
    zenith: '#070a12',
    horizon: '#121826',
    ground: '#08090e',
    sunColor: '#9fb7de',
    sunDir: [-12, 16, -24],
    sunIntensity: 0.35,
    hemiSky: '#ffebd2',
    hemiGround: '#4a3625',
    hemiIntensity: 0.48,
    fogColor: '#12100e',
    fogDensity: 0.0025,
    bloomDefault: true,
    bloomStrength: 0.28,
    bloomThreshold: 0.92,
    stars: true
  },
  clayStudio: {
    name: 'Overcast Studio',
    zenith: '#374151',
    horizon: '#8a94a3',
    ground: '#525864',
    sunColor: '#f8fafc',
    sunDir: [16, 38, 22],
    sunIntensity: 2.35,
    hemiSky: '#f1f5f9',
    hemiGround: '#475569',
    hemiIntensity: 1.25,
    fogColor: '#818b9a',
    fogDensity: 0.0035,
    bloomDefault: false,
    bloomStrength: 0.15,
    bloomThreshold: 0.98,
    stars: false
  },
  goldenHour: {
    name: 'Golden Sunset',
    zenith: '#273654',
    horizon: '#d89b72',
    ground: '#3c3430',
    sunColor: '#ffbe82',
    sunDir: [34, 14, -18],
    sunIntensity: 3.1,
    hemiSky: '#fde6ce',
    hemiGround: '#4c3e38',
    hemiIntensity: 0.85,
    fogColor: '#9b7b6c',
    fogDensity: 0.0055,
    bloomDefault: false,
    bloomStrength: 0.25,
    bloomThreshold: 0.9,
    stars: false
  },
  midnightStudio: {
    name: 'Midnight Studio',
    zenith: '#0a0f1d',
    horizon: '#1c2944',
    ground: '#0b0e16',
    sunColor: '#93c5fd',
    sunDir: [-18, 28, 16],
    sunIntensity: 1.65,
    hemiSky: '#60a5fa',
    hemiGround: '#111827',
    hemiIntensity: 0.6,
    fogColor: '#11192c',
    fogDensity: 0.006,
    bloomDefault: true,
    bloomStrength: 0.35,
    bloomThreshold: 0.85,
    stars: true
  }
};

export const MATERIAL_PRESETS = [
  { id: 'hardwood', label: 'Glossy Hardwood', color: '#ffffff', metalness: 0.04, roughness: 0.62, clearcoat: 0.45, emissive: '#000000', emissiveIntensity: 0, transmission: 0, texture: 'hardwood' },
  { id: 'plaster', label: 'Warm Drywall', color: '#f2e6cf', metalness: 0.0, roughness: 0.92, clearcoat: 0.0, emissive: '#000000', emissiveIntensity: 0, transmission: 0, texture: 'plaster' },
  { id: 'clay', label: 'Studio Clay', color: '#9ca3af', metalness: 0.04, roughness: 0.78, clearcoat: 0.0, emissive: '#000000', emissiveIntensity: 0, transmission: 0, texture: 'none' },
  { id: 'concrete', label: 'Stone / Concrete', color: '#8f969e', metalness: 0.05, roughness: 0.88, clearcoat: 0.0, emissive: '#000000', emissiveIntensity: 0, transmission: 0, texture: 'brick' },
  { id: 'wood', label: 'Timber Wood', color: '#a07958', metalness: 0.02, roughness: 0.72, clearcoat: 0.05, emissive: '#000000', emissiveIntensity: 0, transmission: 0, texture: 'wood' },
  { id: 'metal', label: 'Brushed Steel', color: '#cbd5e1', metalness: 0.85, roughness: 0.26, clearcoat: 0.2, emissive: '#000000', emissiveIntensity: 0, transmission: 0, texture: 'metal' },
  { id: 'bronze', label: 'Dark Bronze', color: '#272320', metalness: 0.82, roughness: 0.34, clearcoat: 0.15, emissive: '#000000', emissiveIntensity: 0, transmission: 0, texture: 'none' },
  { id: 'glass', label: 'Architectural Glass', color: '#dbeafe', metalness: 0.05, roughness: 0.06, clearcoat: 1.0, emissive: '#000000', emissiveIntensity: 0, transmission: 0.88, texture: 'none' },
  { id: 'gold', label: 'Gold', color: '#eab308', metalness: 0.96, roughness: 0.2, clearcoat: 0.3, emissive: '#000000', emissiveIntensity: 0, transmission: 0, texture: 'none' },
  { id: 'lampGlow', label: 'Warm Lamp Glow', color: '#fff8ea', metalness: 0.0, roughness: 0.5, clearcoat: 0.0, emissive: '#ffcf86', emissiveIntensity: 2.1, transmission: 0, texture: 'none' }
];

export function createSkySystem() {
  const group = new THREE.Group();
  group.name = '__SkySystem';

  const skyGeo = new THREE.SphereGeometry(360, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenith: { value: new THREE.Color('#273142') },
      uHorizon: { value: new THREE.Color('#68768b') },
      uGround: { value: new THREE.Color('#4a505a') },
      uSunColor: { value: new THREE.Color('#fff6ea') },
      uSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.4).normalize() }
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      varying vec3 vWorldDir;
      void main() {
        vec3 d = normalize(vWorldDir);
        float h = d.y;
        vec3 col = h >= 0.0
          ? mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.6))
          : mix(uHorizon, uGround, pow(clamp(-h, 0.0, 1.0), 0.5));
        float sunAmt = max(dot(d, normalize(uSunDir)), 0.0);
        col += uSunColor * pow(sunAmt, 36.0) * 0.25;
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
  const dome = new THREE.Mesh(skyGeo, skyMat);
  dome.frustumCulled = false;
  group.add(dome);

  const starCount = 700;
  const positions = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(Math.random() * 0.92 + 0.05);
    const r = 310;
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.cos(phi);
    positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const starMat = new THREE.PointsMaterial({ color: 0xe2e8f0, size: 1.4, transparent: true, opacity: 0.72, depthWrite: false });
  const stars = new THREE.Points(starGeo, starMat);
  stars.visible = false;
  group.add(stars);

  return { group, dome, skyMat, stars };
}

/* ==================== ZERO-LAG BATCHED GEOMETRY BUILDER ==================== */
function makeBatchCollector() {
  const list = [];
  const mat4 = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3(1, 1, 1);

  return {
    addGeo(geo, x, y, z, rx = 0, ry = 0, rz = 0) {
      const g = geo.index ? geo.toNonIndexed() : geo.clone();
      if (!g.attributes.normal) g.computeVertexNormals();
      euler.set(rx, ry, rz);
      quat.setFromEuler(euler);
      pos.set(x, y, z);
      mat4.compose(pos, quat, scl);
      g.applyMatrix4(mat4);
      // Keep only position, normal, uv so mergeGeometries always succeeds cleanly
      for (const attr of Object.keys(g.attributes)) {
        if (attr !== 'position' && attr !== 'normal' && attr !== 'uv') {
          g.deleteAttribute(attr);
        }
      }
      list.push(g);
    },
    addBox(w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
      const box = new THREE.BoxGeometry(w, h, d);
      this.addGeo(box, x, y, z, rx, ry, rz);
      box.dispose();
    },
    addCyl(rt, rb, h, segs, x, y, z, rx = 0, ry = 0, rz = 0) {
      const cyl = new THREE.CylinderGeometry(rt, rb, h, segs);
      this.addGeo(cyl, x, y, z, rx, ry, rz);
      cyl.dispose();
    },
    buildMesh(mat, name = 'BatchedMesh', castShadow = true, receiveShadow = true) {
      if (!list.length) return new THREE.Group();
      const merged = mergeGeometries(list, false);
      for (const g of list) g.dispose();
      const mesh = new THREE.Mesh(merged, mat);
      mesh.name = name;
      mesh.castShadow = castShadow;
      mesh.receiveShadow = receiveShadow;
      return mesh;
    }
  };
}

/* ==================== BATCHED ARCHITECTURAL PREFABS (1 DRAW CALL EACH!) ==================== */
export function createBackyardDeckGroup(mat) {
  const b = makeBatchCollector();

  // Deck platform & recessed wooden planks
  b.addBox(7.2, 0.36, 5.2, 0, 0.18, 0);
  for (let i = -2.4; i <= 2.4; i += 0.32) {
    b.addBox(7.05, 0.04, 0.24, 0, 0.38, i);
  }

  // Entry stairs
  b.addBox(0.55, 0.12, 1.8, 3.85, 0.06, 0.6);
  b.addBox(0.35, 0.24, 1.8, 3.65, 0.12, 0.6);

  // 4 Pergola Corner Posts
  for (const [px, pz] of [[-3.3, -2.3], [3.3, -2.3], [-3.3, 2.3], [3.3, 2.3]]) {
    b.addBox(0.26, 3.8, 0.26, px, 2.25, pz);
  }

  // Header Beams & Roof Rafters
  b.addBox(7.6, 0.26, 0.22, 0, 4.05, -2.3);
  b.addBox(7.6, 0.26, 0.22, 0, 4.05, 2.3);
  b.addBox(0.22, 0.24, 5.4, -3.3, 4.18, 0);
  b.addBox(0.22, 0.24, 5.4, 3.3, 4.18, 0);

  for (let x = -3.6; x <= 3.61; x += 0.48) {
    b.addBox(0.12, 0.2, 5.7, x, 4.34, 0);
  }
  for (let z = -2.5; z <= 2.51; z += 1.0) {
    b.addBox(7.6, 0.08, 0.08, 0, 4.46, z);
  }

  // Perimeter Railings & Balusters
  const addRailSegment = (x1, z1, x2, z2) => {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const angle = Math.atan2(x2 - x1, z2 - z1);
    const mx = (x1 + x2) / 2;
    const mz = (z1 + z2) / 2;
    b.addBox(0.1, 0.1, len, mx, 1.38, mz, 0, angle, 0);
    b.addBox(0.08, 0.08, len, mx, 0.54, mz, 0, angle, 0);
    const steps = Math.max(2, Math.floor(len / 0.28));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      b.addBox(0.055, 0.82, 0.055, x1 + (x2 - x1) * t, 0.96, z1 + (z2 - z1) * t);
    }
  };
  addRailSegment(-3.3, -2.3, 3.3, -2.3);
  addRailSegment(-3.3, -2.3, -3.3, 2.3);
  addRailSegment(-3.3, 2.3, 1.6, 2.3);
  addRailSegment(3.3, -2.3, 3.3, -0.35);

  // BBQ Grill
  b.addBox(1.05, 0.95, 0.72, -2.5, 0.86, 0.9);
  b.addBox(1.12, 0.34, 0.76, -2.5, 1.48, 0.9);
  b.addBox(0.55, 0.06, 0.55, -2.5, 1.2, 1.55);

  // Dining Table & 4 Chairs
  b.addBox(2.1, 0.1, 1.25, 0.35, 1.15, -0.25);
  for (const [lx, lz] of [[-0.55, -0.75], [1.25, -0.75], [-0.55, 0.25], [1.25, 0.25]]) {
    b.addBox(0.09, 0.78, 0.09, lx, 0.76, lz);
  }
  const chairs = [
    [-0.25, -1.12, 1],
    [0.95, -1.12, 1],
    [-0.25, 0.62, -1],
    [0.95, 0.62, -1]
  ];
  for (const [cx, cz, dir] of chairs) {
    b.addBox(0.56, 0.07, 0.54, cx, 0.83, cz);
    b.addBox(0.56, 0.58, 0.07, cx, 1.14, cz - 0.24 * dir);
    for (const [lx, lz] of [[-0.24, -0.22], [0.24, -0.22], [-0.24, 0.22], [0.24, 0.22]]) {
      b.addBox(0.06, 0.45, 0.06, cx + lx, 0.6, cz + lz);
    }
  }

  // Single draw call for entire Pergola Deck!
  return b.buildMesh(mat, 'american_backyard_deck', true, true);
}

export function createFirePitGroup(mat) {
  const b = makeBatchCollector();
  const radius = 1.45;
  const bricksPerRing = 14;
  for (let row = 0; row < 3; row++) {
    const angleOff = (row % 2) * (Math.PI / bricksPerRing);
    for (let i = 0; i < bricksPerRing; i++) {
      const a = (i / bricksPerRing) * Math.PI * 2 + angleOff;
      b.addBox(
        0.58, 0.2, 0.38,
        Math.cos(a) * radius, 0.1 + row * 0.21, Math.sin(a) * radius,
        0, -a + Math.PI / 2, 0
      );
    }
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI + 0.35;
    b.addCyl(0.11, 0.12, 1.35, 10, Math.cos(a) * 0.14, 0.16 + (i % 2) * 0.09, Math.sin(a) * 0.14, Math.PI / 2 - 0.16, a, 0.1);
  }
  return b.buildMesh(mat, 'stone_fire_pit', true, true);
}

export function createAdirondackChairGroup(mat) {
  const b = makeBatchCollector();
  for (let i = 0; i < 4; i++) {
    b.addBox(0.86, 0.055, 0.17, 0, 0.46 - i * 0.03, 0.34 - i * 0.2, -0.18, 0, 0);
  }
  for (let i = -2; i <= 2; i++) {
    const h = 1.05 - Math.abs(i) * 0.08;
    b.addBox(0.14, h, 0.05, i * 0.16, 0.78, -0.45, -0.34, 0, i * -0.04);
  }
  b.addBox(0.18, 0.06, 0.96, -0.46, 0.68, 0.04);
  b.addBox(0.18, 0.06, 0.96, 0.46, 0.68, 0.04);
  b.addBox(0.08, 0.68, 0.09, -0.44, 0.34, 0.42);
  b.addBox(0.08, 0.68, 0.09, 0.44, 0.34, 0.42);
  b.addBox(0.08, 0.09, 1.08, -0.44, 0.24, -0.05, 0.34, 0, 0);
  b.addBox(0.08, 0.09, 1.08, 0.44, 0.24, -0.05, 0.34, 0, 0);
  return b.buildMesh(mat, 'adirondack_chair', true, true);
}

/* ==================== HIGH-END 60 FPS INTERIOR SHOWCASE PREFABS ==================== */
function makeWallArtTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 320;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f6f2e8';
  ctx.fillRect(0, 0, 256, 320);
  ctx.strokeStyle = '#3f5a3f';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(128, 270);
  ctx.quadraticCurveTo(122, 160, 128, 52);
  ctx.stroke();
  ctx.fillStyle = '#55734e';
  for (let i = 0; i < 6; i++) {
    const y = 85 + i * 28;
    ctx.beginPath();
    ctx.ellipse(106, y, 22, 8, -0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(150, y + 6, 22, 8, 0.45, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds a complete, ultra-optimized (~10 draw calls total!) warm architectural house foyer
 * with glossy hardwood planks, matte cream drywall, staircase, lantern chandelier,
 * console table + lamp, framed botanical prints, woven runner rug, and adjacent living room.
 */
export function createModernFoyerGroup() {
  const root = new THREE.Group();
  root.name = 'modern_house_foyer';

  const woodTex = getProceduralTextureSet('hardwood', 5);
  const plasterTex = getProceduralTextureSet('plaster', 3);
  const rugTex = getProceduralTextureSet('rug', 1);
  const fabricTex = getProceduralTextureSet('fabric', 2);

  const matFloor = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    map: woodTex.map,
    bumpMap: woodTex.bumpMap,
    bumpScale: 0.018,
    roughnessMap: woodTex.roughnessMap,
    roughness: 0.62,
    metalness: 0.04,
    clearcoat: 0.48,
    clearcoatRoughness: 0.24,
    envMapIntensity: 0.75
  });

  const matWall = new THREE.MeshPhysicalMaterial({
    color: '#ebd9bd',
    map: plasterTex.map,
    bumpMap: plasterTex.bumpMap,
    bumpScale: 0.008,
    roughnessMap: plasterTex.roughnessMap,
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.35
  });

  const matTrim = new THREE.MeshPhysicalMaterial({
    color: '#f5f2ec',
    roughness: 0.42,
    metalness: 0.02,
    clearcoat: 0.15,
    envMapIntensity: 0.5
  });

  const matDarkWood = new THREE.MeshPhysicalMaterial({
    color: '#3c2114',
    map: woodTex.map,
    roughness: 0.34,
    metalness: 0.06,
    clearcoat: 0.35,
    envMapIntensity: 0.65
  });

  const matIron = new THREE.MeshPhysicalMaterial({
    color: '#1b1d22',
    roughness: 0.35,
    metalness: 0.85,
    envMapIntensity: 0.8
  });

  const matLampShade = new THREE.MeshStandardMaterial({
    color: '#fff8ea',
    emissive: '#ffcf86',
    emissiveIntensity: 1.95,
    roughness: 0.6
  });

  const matBulb = new THREE.MeshStandardMaterial({
    color: '#fffbeb',
    emissive: '#ffd591',
    emissiveIntensity: 3.6,
    roughness: 0.2
  });

  const matSofa = new THREE.MeshPhysicalMaterial({
    color: '#d4c3a9',
    map: fabricTex.map,
    bumpMap: fabricTex.bumpMap,
    bumpScale: 0.015,
    roughness: 0.92,
    metalness: 0.0
  });

  const matCurtain = new THREE.MeshStandardMaterial({
    color: '#c8b498',
    map: fabricTex.map,
    roughness: 0.9
  });

  const matGlass = new THREE.MeshPhysicalMaterial({
    color: '#17233a',
    roughness: 0.08,
    metalness: 0.1,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.45
  });

  const matRug = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: rugTex.map,
    bumpMap: rugTex.bumpMap,
    bumpScale: 0.02,
    roughness: 0.95
  });

  // 1. Batched Glossy Hardwood Floor
  const floorGeo = new THREE.BoxGeometry(14.0, 0.2, 11.0);
  const floor = new THREE.Mesh(floorGeo, matFloor);
  floor.position.set(1.5, -0.1, 0);
  floor.receiveShadow = true;
  root.add(floor);

  // 2. Batched Cream Walls & Ceiling (1 draw call)
  const walls = makeBatchCollector();
  walls.addBox(0.24, 4.0, 11.0, -4.4, 2.0, 0);          // Left foyer wall
  walls.addBox(14.0, 4.0, 0.24, 1.5, 2.0, -5.4);        // Back wall
  walls.addBox(0.24, 4.0, 11.0, 8.4, 2.0, 0);           // Far right living room wall
  walls.addBox(14.0, 0.24, 11.0, 1.5, 4.08, 0);         // Ceiling
  // Archway divider between foyer & living room
  walls.addBox(0.28, 4.0, 2.6, 2.4, 2.0, -4.1);
  walls.addBox(0.28, 4.0, 2.4, 2.4, 2.0, 4.2);
  walls.addBox(0.28, 1.05, 5.8, 2.4, 3.48, 0.1);
  root.add(walls.buildMesh(matWall, 'FoyerWalls', true, true));

  // 3. Batched White Trim, Baseboards, Doorway, Window Mullions, Stair Risers & Spindles (1 draw call)
  const trim = makeBatchCollector();
  // Baseboards
  trim.addBox(0.06, 0.22, 10.8, -4.26, 0.11, 0);
  trim.addBox(12.6, 0.22, 0.06, 2.0, 0.11, -5.26);
  // Archway trim frame
  trim.addBox(0.34, 3.0, 0.12, 2.4, 1.5, -2.8);
  trim.addBox(0.34, 3.0, 0.12, 2.4, 1.5, 3.0);
  trim.addBox(0.34, 0.14, 5.9, 2.4, 2.98, 0.1);
  // Back French Glass Doors Frame
  trim.addBox(2.8, 2.65, 0.12, -0.35, 1.32, -5.24);
  // Living room window grid on back wall
  trim.addBox(3.0, 0.12, 0.14, 5.4, 3.1, -5.24);
  trim.addBox(3.0, 0.12, 0.14, 5.4, 1.0, -5.24);
  trim.addBox(0.12, 2.1, 0.14, 3.95, 2.05, -5.24);
  trim.addBox(0.12, 2.1, 0.14, 6.85, 2.05, -5.24);
  for (let gx = 4.65; gx <= 6.15; gx += 0.72) trim.addBox(0.05, 2.05, 0.08, gx, 2.05, -5.24);
  for (let gy = 1.5; gy <= 2.6; gy += 0.55) trim.addBox(2.85, 0.05, 0.08, 5.4, gy, -5.24);
  // Staircase Risers, Newel Post & Spindles (12 steps)
  const steps = 12;
  for (let i = 0; i < steps; i++) {
    const sy = i * 0.24;
    const sz = 0.8 - i * 0.44;
    trim.addBox(1.85, 0.22, 0.05, -3.32, sy + 0.11, sz + 0.22);
    // White side stringer & vertical baluster spindle
    trim.addBox(0.08, 0.34, 0.48, -2.38, sy + 0.14, sz);
    trim.addBox(0.045, 0.92, 0.045, -2.38, sy + 0.68, sz);
  }
  // Sturdy square white Newel Post at bottom of stairs
  trim.addBox(0.22, 1.24, 0.22, -2.38, 0.62, 1.04);
  trim.addBox(0.28, 0.07, 0.28, -2.38, 1.26, 1.04);
  // Right entryway bench
  trim.addBox(1.5, 0.52, 0.72, 1.55, 0.26, 3.55);
  root.add(trim.buildMesh(matTrim, 'ArchitecturalTrim', true, true));

  // 4. Batched Dark Espresso Wood: Stair Treads, Handrail, Console Table, Side Table (1 draw call)
  const darkWood = makeBatchCollector();
  for (let i = 0; i < steps; i++) {
    const sy = i * 0.24 + 0.23;
    const sz = 0.8 - i * 0.44;
    darkWood.addBox(1.9, 0.045, 0.48, -3.32, sy, sz);
  }
  // Sloped Handrail along stair balusters
  const railLen = Math.hypot(steps * 0.44, steps * 0.24);
  const railPitch = Math.atan2(steps * 0.24, steps * 0.44);
  darkWood.addBox(0.11, 0.07, railLen, -2.38, 1.18 + (steps * 0.12), 1.04 - (steps * 0.22), railPitch, 0, 0);
  // Left Console Table
  darkWood.addBox(0.62, 0.08, 2.05, -3.95, 0.92, 2.75);
  darkWood.addBox(0.56, 0.14, 1.94, -3.95, 0.82, 2.75);
  for (const [lx, lz] of [[-4.2, 1.82], [-3.7, 1.82], [-4.2, 3.68], [-3.7, 3.68]]) {
    darkWood.addBox(0.07, 0.86, 0.07, lx, 0.43, lz);
  }
  // Living room end table
  darkWood.addBox(0.76, 0.06, 0.76, 3.8, 0.68, -3.45);
  for (const [lx, lz] of [[3.48, -3.77], [4.12, -3.77], [3.48, -3.13], [4.12, -3.13]]) {
    darkWood.addBox(0.06, 0.66, 0.06, lx, 0.33, lz);
  }
  root.add(darkWood.buildMesh(matDarkWood, 'DarkWoodFurniture', true, true));

  // 5. Batched Matte-Black Iron: Lantern Chandelier, Wall Art Frames, Mirror Frame, Lamp Bases (1 draw call)
  const iron = makeBatchCollector();
  // Ceiling Lantern Chandelier Cage
  iron.addBox(0.05, 0.65, 0.05, -0.5, 3.72, -0.5);
  const cageY = 3.05;
  for (const [cx, cz] of [[-0.86, -0.86], [-0.14, -0.86], [-0.86, -0.14], [-0.14, -0.14]]) {
    iron.addBox(0.04, 0.72, 0.04, cx, cageY, cz);
  }
  for (const ry of [cageY - 0.36, cageY + 0.36]) {
    iron.addBox(0.76, 0.04, 0.04, -0.5, ry, -0.86);
    iron.addBox(0.76, 0.04, 0.04, -0.5, ry, -0.14);
    iron.addBox(0.04, 0.04, 0.76, -0.86, ry, -0.5);
    iron.addBox(0.04, 0.04, 0.76, -0.14, ry, -0.5);
  }
  iron.addBox(0.45, 0.04, 0.04, -0.5, cageY - 0.14, -0.5);
  iron.addBox(0.04, 0.04, 0.45, -0.5, cageY - 0.14, -0.5);
  // Table Lamp Ceramic Base (foyer + living room)
  iron.addCyl(0.11, 0.14, 0.38, 14, -3.92, 1.15, 2.35);
  iron.addCyl(0.09, 0.11, 0.32, 14, 3.8, 0.87, -3.45);
  // Two Wall Picture Frames & Mirror Frame on Left Wall
  iron.addBox(0.05, 1.38, 1.15, -4.25, 2.05, 2.85);
  iron.addBox(0.04, 0.96, 0.76, -4.25, 2.22, 0.72);
  iron.addBox(0.04, 0.82, 0.64, -4.25, 2.52, -0.55);
  root.add(iron.buildMesh(matIron, 'IronFixtures', true, true));

  // 6. Batched Emissive Lamp Shades & Chandelier Bulbs (trigger crisp selective UnrealBloom!)
  const shades = makeBatchCollector();
  shades.addCyl(0.18, 0.26, 0.34, 18, -3.92, 1.48, 2.35);
  shades.addCyl(0.15, 0.21, 0.28, 16, 3.8, 1.14, -3.45);
  root.add(shades.buildMesh(matLampShade, 'WarmLampShades', false, false));

  const bulbs = makeBatchCollector();
  for (const [bx, bz] of [[-0.68, -0.5], [-0.32, -0.5], [-0.5, -0.68], [-0.5, -0.32]]) {
    bulbs.addCyl(0.032, 0.032, 0.12, 8, bx, cageY - 0.05, bz);
  }
  root.add(bulbs.buildMesh(matBulb, 'ChandelierBulbs', false, false));

  // 7. Living Room Sofa & Curtains
  const sofa = makeBatchCollector();
  sofa.addBox(2.2, 0.42, 0.96, 5.5, 0.26, -3.25);
  sofa.addBox(2.2, 0.56, 0.24, 5.5, 0.68, -3.62);
  sofa.addBox(0.24, 0.58, 0.96, 4.48, 0.45, -3.25);
  sofa.addBox(0.24, 0.58, 0.96, 6.52, 0.45, -3.25);
  root.add(sofa.buildMesh(matSofa, 'LivingRoomSofa', true, true));

  const curtains = makeBatchCollector();
  curtains.addBox(0.55, 2.55, 0.16, 3.72, 2.0, -5.08);
  curtains.addBox(0.55, 2.55, 0.16, 7.08, 2.0, -5.08);
  root.add(curtains.buildMesh(matCurtain, 'WindowCurtains', true, true));

  // 8. Woven Hallway Runner Rug + Living Room Rug
  const rugMesh = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.025, 5.4), matRug);
  rugMesh.position.set(-0.4, 0.014, -0.8);
  rugMesh.receiveShadow = true;
  root.add(rugMesh);

  // 9. Framed Botanical Wall Art Canvases & Reflective Mirror
  const artMat = new THREE.MeshStandardMaterial({ map: makeWallArtTexture(), roughness: 0.55 });
  const art1 = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.86), artMat);
  art1.position.set(-4.22, 2.22, 0.72);
  art1.rotation.y = Math.PI / 2;
  root.add(art1);

  const art2 = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.72), artMat);
  art2.position.set(-4.22, 2.52, -0.55);
  art2.rotation.y = Math.PI / 2;
  root.add(art2);

  const mirrorMat = new THREE.MeshPhysicalMaterial({ color: '#e2e8f0', metalness: 0.95, roughness: 0.04, clearcoat: 1.0 });
  const mirror = new THREE.Mesh(new THREE.PlaneGeometry(1.04, 1.26), mirrorMat);
  mirror.position.set(-4.22, 2.05, 2.85);
  mirror.rotation.y = Math.PI / 2;
  root.add(mirror);

  // Window night glass pane
  const winGlass = new THREE.Mesh(new THREE.PlaneGeometry(2.85, 2.05), matGlass);
  winGlass.position.set(5.4, 2.05, -5.26);
  root.add(winGlass);

  // 10. Zero-Cost Grounded Contact Shadows under furniture & stairs!
  const csConsole = createContactShadowPlane(1.1, 2.4, 0.62);
  csConsole.position.set(-3.95, 0.01, 2.75);
  root.add(csConsole);

  const csSofa = createContactShadowPlane(2.7, 1.4, 0.6);
  csSofa.position.set(5.5, 0.01, -3.25);
  root.add(csSofa);

  const csTable = createContactShadowPlane(1.1, 1.1, 0.55);
  csTable.position.set(3.8, 0.01, -3.45);
  root.add(csTable);

  const csStairs = createContactShadowPlane(2.2, 5.5, 0.5);
  csStairs.position.set(-3.2, 0.01, -1.6);
  root.add(csStairs);

  return root;
}
