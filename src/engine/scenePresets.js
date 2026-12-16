import * as THREE from 'three';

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
  { id: 'clay', label: 'Studio Clay', color: '#9ca3af', metalness: 0.04, roughness: 0.78, clearcoat: 0.0, emissive: '#000000', emissiveIntensity: 0, transmission: 0, texture: 'none' },
  { id: 'concrete', label: 'Stone / Concrete', color: '#8f969e', metalness: 0.05, roughness: 0.88, clearcoat: 0.0, emissive: '#000000', emissiveIntensity: 0, transmission: 0, texture: 'brick' },
  { id: 'wood', label: 'Timber Wood', color: '#a07958', metalness: 0.02, roughness: 0.72, clearcoat: 0.05, emissive: '#000000', emissiveIntensity: 0, transmission: 0, texture: 'wood' },
  { id: 'metal', label: 'Brushed Steel', color: '#cbd5e1', metalness: 0.85, roughness: 0.26, clearcoat: 0.2, emissive: '#000000', emissiveIntensity: 0, transmission: 0, texture: 'metal' },
  { id: 'chrome', label: 'Chrome', color: '#e2e8f0', metalness: 1.0, roughness: 0.08, clearcoat: 0.6, emissive: '#000000', emissiveIntensity: 0, transmission: 0, texture: 'none' },
  { id: 'glass', label: 'Architectural Glass', color: '#dbeafe', metalness: 0.05, roughness: 0.06, clearcoat: 1.0, emissive: '#000000', emissiveIntensity: 0, transmission: 0.88, texture: 'none' },
  { id: 'gold', label: 'Gold', color: '#eab308', metalness: 0.96, roughness: 0.2, clearcoat: 0.3, emissive: '#000000', emissiveIntensity: 0, transmission: 0, texture: 'none' },
  { id: 'emissive', label: 'Emissive Light', color: '#e0f2fe', metalness: 0.1, roughness: 0.25, clearcoat: 0.2, emissive: '#38bdf8', emissiveIntensity: 1.8, transmission: 0, texture: 'none' }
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

/* ==================== ARCHITECTURAL PREFAB BUILDERS ==================== */
function addBox(parent, w, h, d, x, y, z, mat, rx = 0, ry = 0, rz = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

export function createBackyardDeckGroup(mat) {
  const g = new THREE.Group();

  // Deck platform & recessed wooden planks look
  addBox(g, 7.2, 0.36, 5.2, 0, 0.18, 0, mat);
  for (let i = -2.4; i <= 2.4; i += 0.32) {
    addBox(g, 7.05, 0.04, 0.24, 0, 0.38, i, mat);
  }

  // Entry stairs on right side
  addBox(g, 0.55, 0.12, 1.8, 3.85, 0.06, 0.6, mat);
  addBox(g, 0.35, 0.24, 1.8, 3.65, 0.12, 0.6, mat);

  // 4 Pergola Corner Posts
  const posts = [[-3.3, -2.3], [3.3, -2.3], [-3.3, 2.3], [3.3, 2.3]];
  for (const [px, pz] of posts) {
    addBox(g, 0.26, 3.8, 0.26, px, 2.25, pz, mat);
  }

  // Main Header Beams
  addBox(g, 7.6, 0.26, 0.22, 0, 4.05, -2.3, mat);
  addBox(g, 7.6, 0.26, 0.22, 0, 4.05, 2.3, mat);
  addBox(g, 0.22, 0.24, 5.4, -3.3, 4.18, 0, mat);
  addBox(g, 0.22, 0.24, 5.4, 3.3, 4.18, 0, mat);

  // Pergola Roof Rafters (cast realistic crisp striped shadows!)
  for (let x = -3.6; x <= 3.61; x += 0.48) {
    addBox(g, 0.12, 0.2, 5.7, x, 4.34, 0, mat);
  }
  for (let z = -2.5; z <= 2.51; z += 1.0) {
    addBox(g, 7.6, 0.08, 0.08, 0, 4.46, z, mat);
  }

  // Perimeter Railings & Balusters
  const addRailSegment = (x1, z1, x2, z2) => {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const angle = Math.atan2(x2 - x1, z2 - z1);
    const mx = (x1 + x2) / 2;
    const mz = (z1 + z2) / 2;
    addBox(g, 0.1, 0.1, len, mx, 1.38, mz, mat, 0, angle, 0);
    addBox(g, 0.08, 0.08, len, mx, 0.54, mz, mat, 0, angle, 0);
    const steps = Math.max(2, Math.floor(len / 0.28));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const bx = x1 + (x2 - x1) * t;
      const bz = z1 + (z2 - z1) * t;
      addBox(g, 0.055, 0.82, 0.055, bx, 0.96, bz, mat);
    }
  };
  addRailSegment(-3.3, -2.3, 3.3, -2.3); // Back
  addRailSegment(-3.3, -2.3, -3.3, 2.3); // Left
  addRailSegment(-3.3, 2.3, 1.6, 2.3);   // Front-left
  addRailSegment(3.3, -2.3, 3.3, -0.35); // Right-back

  // BBQ Grill on left side
  addBox(g, 1.05, 0.95, 0.72, -2.5, 0.86, 0.9, mat);
  addBox(g, 1.12, 0.34, 0.76, -2.5, 1.48, 0.9, mat);
  addBox(g, 0.55, 0.06, 0.55, -2.5, 1.2, 1.55, mat);

  // Dining Table & 4 Chairs
  addBox(g, 2.1, 0.1, 1.25, 0.35, 1.15, -0.25, mat);
  for (const [lx, lz] of [[-0.55, -0.75], [1.25, -0.75], [-0.55, 0.25], [1.25, 0.25]]) {
    addBox(g, 0.09, 0.78, 0.09, lx, 0.76, lz, mat);
  }
  const chairs = [
    [-0.25, -1.12, 0],
    [0.95, -1.12, 0],
    [-0.25, 0.62, Math.PI],
    [0.95, 0.62, Math.PI]
  ];
  for (const [cx, cz, rotY] of chairs) {
    const cg = new THREE.Group();
    cg.position.set(cx, 0.38, cz);
    cg.rotation.y = rotY;
    addBox(cg, 0.56, 0.07, 0.54, 0, 0.45, 0, mat);
    addBox(cg, 0.56, 0.58, 0.07, 0, 0.76, -0.24, mat);
    for (const [lx, lz] of [[-0.24, -0.22], [0.24, -0.22], [-0.24, 0.22], [0.24, 0.22]]) {
      addBox(cg, 0.06, 0.45, 0.06, lx, 0.22, lz, mat);
    }
    g.add(cg);
  }

  return g;
}

export function createFirePitGroup(mat) {
  const g = new THREE.Group();
  const radius = 1.45;
  const bricksPerRing = 14;
  for (let row = 0; row < 3; row++) {
    const angleOff = (row % 2) * (Math.PI / bricksPerRing);
    for (let i = 0; i < bricksPerRing; i++) {
      const a = (i / bricksPerRing) * Math.PI * 2 + angleOff;
      addBox(
        g,
        0.58,
        0.2,
        0.38,
        Math.cos(a) * radius,
        0.1 + row * 0.21,
        Math.sin(a) * radius,
        mat,
        0,
        -a + Math.PI / 2,
        0
      );
    }
  }
  // Firewood logs crossed in center
  const logGeo = new THREE.CylinderGeometry(0.11, 0.12, 1.35, 10);
  for (let i = 0; i < 4; i++) {
    const log = new THREE.Mesh(logGeo, mat);
    const a = (i / 4) * Math.PI + 0.35;
    log.position.set(Math.cos(a) * 0.14, 0.16 + (i % 2) * 0.09, Math.sin(a) * 0.14);
    log.rotation.set(Math.PI / 2 - 0.16, a, 0.1);
    log.castShadow = true;
    log.receiveShadow = true;
    g.add(log);
  }
  return g;
}

export function createAdirondackChairGroup(mat) {
  const g = new THREE.Group();
  // Seat slats
  for (let i = 0; i < 4; i++) {
    addBox(g, 0.86, 0.055, 0.17, 0, 0.46 - i * 0.03, 0.34 - i * 0.2, mat, -0.18, 0, 0);
  }
  // Slanted fan backrest
  for (let i = -2; i <= 2; i++) {
    const h = 1.05 - Math.abs(i) * 0.08;
    addBox(g, 0.14, h, 0.05, i * 0.16, 0.78, -0.45, mat, -0.34, 0, i * -0.04);
  }
  // Wide armrests
  addBox(g, 0.18, 0.06, 0.96, -0.46, 0.68, 0.04, mat);
  addBox(g, 0.18, 0.06, 0.96, 0.46, 0.68, 0.04, mat);
  // Front legs & rear angled runners
  addBox(g, 0.08, 0.68, 0.09, -0.44, 0.34, 0.42, mat);
  addBox(g, 0.08, 0.68, 0.09, 0.44, 0.34, 0.42, mat);
  addBox(g, 0.08, 0.09, 1.08, -0.44, 0.24, -0.05, mat, 0.34, 0, 0);
  addBox(g, 0.08, 0.09, 1.08, 0.44, 0.24, -0.05, mat, 0.34, 0, 0);
  return g;
}
