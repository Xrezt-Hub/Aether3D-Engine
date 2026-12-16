import * as THREE from 'three';

export const SKY_PRESETS = {
  neonDusk: {
    name: 'Neon Dusk',
    zenith: '#090d24',
    horizon: '#2d194d',
    ground: '#080b14',
    sunColor: '#ff9a62',
    sunDir: [24, 28, 18],
    sunIntensity: 2.6,
    hemiSky: '#67e8f9',
    hemiGround: '#1e1b4b',
    hemiIntensity: 0.75,
    fogColor: '#12122a',
    fogDensity: 0.0085,
    bloomStrength: 0.55,
    bloomThreshold: 0.78,
    stars: true
  },
  alpineStudio: {
    name: 'Alpine Studio',
    zenith: '#1d4ed8',
    horizon: '#bae6fd',
    ground: '#334155',
    sunColor: '#fff7e6',
    sunDir: [30, 44, 24],
    sunIntensity: 3.1,
    hemiSky: '#e0f2fe',
    hemiGround: '#475569',
    hemiIntensity: 1.0,
    fogColor: '#9ecae6',
    fogDensity: 0.004,
    bloomStrength: 0.28,
    bloomThreshold: 0.92,
    stars: false
  },
  cyberMidnight: {
    name: 'Cyber Midnight',
    zenith: '#02040a',
    horizon: '#0c1a38',
    ground: '#03050a',
    sunColor: '#60a5fa',
    sunDir: [-20, 26, -15],
    sunIntensity: 1.7,
    hemiSky: '#38bdf8',
    hemiGround: '#090d16',
    hemiIntensity: 0.55,
    fogColor: '#050914',
    fogDensity: 0.011,
    bloomStrength: 0.85,
    bloomThreshold: 0.65,
    stars: true
  },
  marsHorizon: {
    name: 'Mars Horizon',
    zenith: '#2c1117',
    horizon: '#c2410c',
    ground: '#1f0f0c',
    sunColor: '#fdba74',
    sunDir: [35, 16, -22],
    sunIntensity: 2.9,
    hemiSky: '#fed7aa',
    hemiGround: '#431407',
    hemiIntensity: 0.75,
    fogColor: '#4a1d14',
    fogDensity: 0.009,
    bloomStrength: 0.45,
    bloomThreshold: 0.82,
    stars: false
  },
  emeraldVoid: {
    name: 'Emerald Void',
    zenith: '#031214',
    horizon: '#0f3d3e',
    ground: '#04090b',
    sunColor: '#5eead4',
    sunDir: [18, 32, 22],
    sunIntensity: 2.2,
    hemiSky: '#2dd4bf',
    hemiGround: '#052e16',
    hemiIntensity: 0.7,
    fogColor: '#071b1e',
    fogDensity: 0.01,
    bloomStrength: 0.72,
    bloomThreshold: 0.72,
    stars: true
  }
};

export const MATERIAL_PRESETS = [
  { id: 'chrome', label: 'Chrome', color: '#e2e8f0', metalness: 1.0, roughness: 0.06, clearcoat: 0.8, emissive: '#000000', emissiveIntensity: 0, transmission: 0, texture: 'none' },
  { id: 'gold', label: 'Gold', color: '#fbbf24', metalness: 1.0, roughness: 0.16, clearcoat: 0.5, emissive: '#000000', emissiveIntensity: 0, transmission: 0, texture: 'metal' },
  { id: 'neonCyan', label: 'Neon Cyan', color: '#38bdf8', metalness: 0.2, roughness: 0.2, clearcoat: 0.4, emissive: '#22d3ee', emissiveIntensity: 2.4, transmission: 0, texture: 'none' },
  { id: 'neonPink', label: 'Neon Pink', color: '#f472b6', metalness: 0.2, roughness: 0.2, clearcoat: 0.4, emissive: '#ec4899', emissiveIntensity: 2.4, transmission: 0, texture: 'none' },
  { id: 'glass', label: 'Crystal Glass', color: '#bae6fd', metalness: 0.05, roughness: 0.05, clearcoat: 1.0, emissive: '#000000', emissiveIntensity: 0, transmission: 0.92, texture: 'none' },
  { id: 'carbon', label: 'Carbon Fiber', color: '#cbd5e1', metalness: 0.45, roughness: 0.35, clearcoat: 0.9, emissive: '#000000', emissiveIntensity: 0, transmission: 0, texture: 'carbon' },
  { id: 'lava', label: 'Magma Core', color: '#7f1d1d', metalness: 0.1, roughness: 0.65, clearcoat: 0.0, emissive: '#f97316', emissiveIntensity: 2.8, transmission: 0, texture: 'brick' },
  { id: 'matte', label: 'Studio Clay', color: '#cbd5e1', metalness: 0.0, roughness: 0.85, clearcoat: 0.0, emissive: '#000000', emissiveIntensity: 0, transmission: 0, texture: 'none' }
];

export function createSkySystem() {
  const group = new THREE.Group();
  group.name = '__SkySystem';

  const skyGeo = new THREE.SphereGeometry(360, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenith: { value: new THREE.Color('#090d24') },
      uHorizon: { value: new THREE.Color('#2d194d') },
      uGround: { value: new THREE.Color('#080b14') },
      uSunColor: { value: new THREE.Color('#ff9a62') },
      uSunDir: { value: new THREE.Vector3(0.5, 0.5, 0.5).normalize() }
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
          ? mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.55))
          : mix(uHorizon, uGround, pow(clamp(-h, 0.0, 1.0), 0.45));
        float sunAmt = max(dot(d, normalize(uSunDir)), 0.0);
        col += uSunColor * pow(sunAmt, 24.0) * 0.55;
        col += uSunColor * pow(sunAmt, 320.0) * 1.4;
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
  const dome = new THREE.Mesh(skyGeo, skyMat);
  dome.frustumCulled = false;
  group.add(dome);

  // Starfield
  const starCount = 900;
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
  const starMat = new THREE.PointsMaterial({
    color: 0xdbeafe,
    size: 1.6,
    transparent: true,
    opacity: 0.78,
    depthWrite: false
  });
  const stars = new THREE.Points(starGeo, starMat);
  group.add(stars);

  return { group, dome, skyMat, stars };
}
