import './styles.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

import { initNativeShell, hapticImpact } from './engine/mobileBridge.js';
import { TEXTURE_NAMES, getProceduralTextureSet } from './engine/proceduralTextures.js';
import { SKY_PRESETS, MATERIAL_PRESETS, createSkySystem } from './engine/scenePresets.js';
import { PlayModeController } from './engine/playMode.js';

// Initialize native Capacitor status bar / shell when on Android or iOS
initNativeShell();

const canvas = document.getElementById('viewport-canvas');
const viewportWrap = document.getElementById('viewport-wrap');

// 1. RENDERER & POST-PROCESSING
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: false
});
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2('#12122a', 0.0085);

const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 800);
camera.position.set(13, 9.5, 16);

// Crisp PBR environment reflections
const pmrem = new THREE.PMREMGenerator(renderer);
const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
scene.environment = envRT.texture;

// Post-processing Composer (UnrealBloom + ACES Output)
const composer = new EffectComposer(renderer);
const renderPass = new RenderPass(scene, camera);
const bloomPass = new UnrealBloomPass(new THREE.Vector2(800, 600), 0.55, 0.45, 0.78);
const outputPass = new OutputPass();
composer.addPass(renderPass);
composer.addPass(bloomPass);
composer.addPass(outputPass);

// Lighting & Sky
const sky = createSkySystem();
scene.add(sky.group);

const hemiLight = new THREE.HemisphereLight('#67e8f9', '#1e1b4b', 0.75);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight('#ff9a62', 2.6);
sunLight.position.set(24, 28, 18);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 2;
sunLight.shadow.camera.far = 110;
const d = 28;
sunLight.shadow.camera.left = -d;
sunLight.shadow.camera.right = d;
sunLight.shadow.camera.top = d;
sunLight.shadow.camera.bottom = -d;
sunLight.shadow.bias = -0.0004;
scene.add(sunLight);

const gridHelper = new THREE.GridHelper(60, 60, 0x38bdf8, 0x1e293b);
gridHelper.position.y = 0.005;
gridHelper.material.transparent = true;
gridHelper.material.opacity = 0.35;
scene.add(gridHelper);

// Controls
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.enableDamping = true;
orbit.dampingFactor = 0.07;
orbit.maxDistance = 160;
orbit.target.set(0, 1.8, 0);

const transformControls = new TransformControls(camera, renderer.domElement);
transformControls.setSize(0.9);
scene.add(transformControls);

// Selection Highlight Outline Box
const selectionBox = new THREE.BoxHelper(new THREE.Mesh(), 0x38bdf8);
selectionBox.visible = false;
scene.add(selectionBox);

// ENGINE STATE
const sceneObjects = [];
let selectedObject = null;
let activeTab = 'transform';
let shadingMode = 'rendered';
let worldPresetKey = 'neonDusk';
let bloomEnabled = true;
let snapEnabled = false;
let qualityIndex = 2; // 0: LOW, 1: MED, 2: HIGH, 3: ULTRA
const QUALITY_LEVELS = [
  { label: 'LOW', dpr: 1, bloom: false, shadows: false, shadowSize: 512 },
  { label: 'MED', dpr: 1.25, bloom: true, shadows: true, shadowSize: 1024 },
  { label: 'HIGH', dpr: 1.75, bloom: true, shadows: true, shadowSize: 2048 },
  { label: 'ULTRA', dpr: 2.0, bloom: true, shadows: true, shadowSize: 2048 }
];

// Undo/Redo History
const undoStack = [];
const redoStack = [];
let objectCounter = 1;

// Timeline Animation State
const TL_DURATION = 10;
let tlTime = 0;
let tlPlaying = false;

// Override materials for shading modes
const solidMat = new THREE.MeshStandardMaterial({ color: 0xb8c4d9, roughness: 0.55, metalness: 0.1 });
const wireMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, wireframe: true });
const normalMat = new THREE.MeshNormalMaterial();

// Toast utility
function showToast(msg) {
  const wrap = document.getElementById('toast-container');
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  wrap.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

// PLAY MODE CONTROLLER
const playController = new PlayModeController({
  scene,
  camera,
  getObjects: () => sceneObjects,
  onToast: showToast,
  onStop: () => setPlayMode(false)
});

let savedEditorCam = { pos: camera.position.clone(), target: orbit.target.clone() };

function setPlayMode(enable) {
  const playBtn = document.getElementById('btn-play');
  const playHud = document.getElementById('play-hud');
  const gizmoBar = document.getElementById('gizmo-toolbar');

  if (enable) {
    savedEditorCam.pos.copy(camera.position);
    savedEditorCam.target.copy(orbit.target);
    selectObject(null);
    orbit.enabled = false;
    transformControls.visible = false;
    gridHelper.visible = false;
    gizmoBar.classList.add('hidden');
    playHud.classList.remove('hidden');
    playBtn.classList.add('playing');
    playBtn.textContent = '■ STOP';

    // Hide panels on mobile/desktop during play
    document.getElementById('outliner-panel').classList.add('closed');
    document.getElementById('inspector-panel').classList.add('closed');
    document.getElementById('timeline-panel').classList.add('collapsed');

    playController.start();
  } else {
    playController.stop();
    orbit.enabled = true;
    transformControls.visible = true;
    gridHelper.visible = true;
    gizmoBar.classList.remove('hidden');
    playHud.classList.add('hidden');
    playBtn.classList.remove('playing');
    playBtn.textContent = '▶ PLAY';

    camera.position.copy(savedEditorCam.pos);
    orbit.target.copy(savedEditorCam.target);
    orbit.update();

    if (window.innerWidth > 920) {
      document.getElementById('outliner-panel').classList.remove('closed');
      document.getElementById('inspector-panel').classList.remove('closed');
    }
    refreshOutliner();
    renderInspector();
  }
}

// APPLY WORLD PRESET
function applyWorldPreset(key) {
  const p = SKY_PRESETS[key] || SKY_PRESETS.neonDusk;
  worldPresetKey = key;
  sky.skyMat.uniforms.uZenith.value.set(p.zenith);
  sky.skyMat.uniforms.uHorizon.value.set(p.horizon);
  sky.skyMat.uniforms.uGround.value.set(p.ground);
  sky.skyMat.uniforms.uSunColor.value.set(p.sunColor);
  sky.skyMat.uniforms.uSunDir.value.set(...p.sunDir).normalize();
  sky.stars.visible = p.stars;

  sunLight.color.set(p.sunColor);
  sunLight.position.set(...p.sunDir);
  sunLight.intensity = p.sunIntensity;

  hemiLight.color.set(p.hemiSky);
  hemiLight.groundColor.set(p.hemiGround);
  hemiLight.intensity = p.hemiIntensity;

  scene.fog.color.set(p.fogColor);
  scene.fog.density = p.fogDensity;

  bloomPass.strength = p.bloomStrength;
  bloomPass.threshold = p.bloomThreshold;
}

function applyQualityLevel(idx) {
  qualityIndex = idx % QUALITY_LEVELS.length;
  const q = QUALITY_LEVELS[qualityIndex];
  const dpr = Math.min(window.devicePixelRatio || 1, q.dpr);
  renderer.setPixelRatio(dpr);
  renderer.shadowMap.enabled = q.shadows;
  sunLight.castShadow = q.shadows;
  if (sunLight.shadow.mapSize.x !== q.shadowSize) {
    sunLight.shadow.mapSize.set(q.shadowSize, q.shadowSize);
    if (sunLight.shadow.map) {
      sunLight.shadow.map.dispose();
      sunLight.shadow.map = null;
    }
  }
  bloomEnabled = q.bloom;
  document.getElementById('hud-quality-btn').textContent = q.label;
  handleResize();
}

// OBJECT FACTORY
function createGeometry(kind) {
  switch (kind) {
    case 'sphere': return new THREE.SphereGeometry(0.85, 36, 24);
    case 'cylinder': return new THREE.CylinderGeometry(0.75, 0.75, 1.6, 32);
    case 'cone': return new THREE.ConeGeometry(0.85, 1.7, 32);
    case 'torus': return new THREE.TorusGeometry(0.95, 0.3, 24, 56);
    case 'torusKnot': return new THREE.TorusKnotGeometry(0.8, 0.24, 128, 24);
    case 'capsule': return new THREE.CapsuleGeometry(0.55, 0.8, 12, 24);
    case 'icosahedron': return new THREE.IcosahedronGeometry(0.9, 1);
    case 'plane': return new THREE.BoxGeometry(10, 0.3, 10);
    case 'box':
    default:
      return new THREE.BoxGeometry(1.4, 1.4, 1.4);
  }
}

function applyMaterialProps(mesh, opts = {}) {
  const mat = mesh.userData.originalMaterial || mesh.material;
  if (!mat || !mat.isMeshPhysicalMaterial) return;

  if (opts.color !== undefined) mat.color.set(opts.color);
  if (opts.emissive !== undefined) mat.emissive.set(opts.emissive);
  if (opts.emissiveIntensity !== undefined) mat.emissiveIntensity = Number(opts.emissiveIntensity);
  if (opts.metalness !== undefined) mat.metalness = Number(opts.metalness);
  if (opts.roughness !== undefined) mat.roughness = Number(opts.roughness);
  if (opts.clearcoat !== undefined) mat.clearcoat = Number(opts.clearcoat);
  if (opts.transmission !== undefined) {
    mat.transmission = Number(opts.transmission);
    mat.ior = 1.45;
    mat.thickness = 0.8;
  }
  if (opts.opacity !== undefined) {
    mat.opacity = Number(opts.opacity);
    mat.transparent = mat.opacity < 0.99 || mat.transmission > 0.01;
  }

  const texId = opts.texture !== undefined ? opts.texture : (mesh.userData.textureId || 'none');
  const rep = opts.uvRepeat !== undefined ? Number(opts.uvRepeat) : (mesh.userData.uvRepeat || 2);
  mesh.userData.textureId = texId;
  mesh.userData.uvRepeat = rep;

  const texSet = getProceduralTextureSet(texId, rep);
  if (texSet) {
    mat.map = texSet.map;
    mat.bumpMap = texSet.bumpMap;
    mat.bumpScale = 0.04;
  } else {
    mat.map = null;
    mat.bumpMap = null;
  }
  mat.needsUpdate = true;
}

function addObject(kind, overrides = {}, recordUndo = true) {
  let obj;
  let defaultName = kind.charAt(0).toUpperCase() + kind.slice(1);
  let role = overrides.role || 'static';

  if (kind === 'pointLight') {
    const light = new THREE.PointLight(overrides.color || '#38bdf8', overrides.intensity ?? 18, 26, 1.6);
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 16, 16),
      new THREE.MeshBasicMaterial({ color: overrides.color || '#38bdf8' })
    );
    light.add(bulb);
    light.position.set(...(overrides.pos || [0, 4, 0]));
    light.name = overrides.name || `PointLight_${objectCounter++}`;
    light.userData = {
      kind: 'pointLight',
      role: 'static',
      keyframes: overrides.keyframes || [],
      script: overrides.script || ''
    };
    obj = light;
  } else {
    let geomKind = kind;
    const matOpts = {
      color: '#cbd5e1',
      metalness: 0.25,
      roughness: 0.35,
      clearcoat: 0.25,
      emissive: '#000000',
      emissiveIntensity: 0,
      transmission: 0,
      opacity: 1,
      texture: 'none',
      uvRepeat: 2
    };

    if (kind === 'jumppad') {
      geomKind = 'cylinder';
      defaultName = 'JumpPad';
      role = 'jumppad';
      Object.assign(matOpts, { color: '#0ea5e9', emissive: '#22d3ee', emissiveIntensity: 2.2, metalness: 0.5, roughness: 0.2 });
    } else if (kind === 'coin') {
      geomKind = 'torus';
      defaultName = 'Coin';
      role = 'coin';
      Object.assign(matOpts, { color: '#fbbf24', emissive: '#f59e0b', emissiveIntensity: 1.5, metalness: 0.95, roughness: 0.14 });
    } else if (kind === 'movingPlatform') {
      geomKind = 'box';
      defaultName = 'MovingPlatform';
      role = 'moving';
      Object.assign(matOpts, { color: '#6366f1', emissive: '#4f46e5', emissiveIntensity: 0.5, metalness: 0.4, roughness: 0.3, texture: 'hex', uvRepeat: 2 });
    } else if (kind === 'crate') {
      geomKind = 'box';
      defaultName = 'Crate';
      role = 'dynamic';
      Object.assign(matOpts, { color: '#d97706', metalness: 0.1, roughness: 0.65, texture: 'wood', uvRepeat: 1 });
    } else if (kind === 'hazard') {
      geomKind = 'box';
      defaultName = 'Hazard';
      role = 'hazard';
      Object.assign(matOpts, { color: '#991b1b', emissive: '#ef4444', emissiveIntensity: 2.4, roughness: 0.4 });
    }

    Object.assign(matOpts, overrides.material || {});
    const mat = new THREE.MeshPhysicalMaterial({
      color: matOpts.color,
      metalness: matOpts.metalness,
      roughness: matOpts.roughness,
      clearcoat: matOpts.clearcoat,
      emissive: matOpts.emissive,
      emissiveIntensity: matOpts.emissiveIntensity,
      envMapIntensity: 1.15
    });

    const mesh = new THREE.Mesh(createGeometry(geomKind), mat);
    mesh.castShadow = overrides.castShadow !== false;
    mesh.receiveShadow = overrides.receiveShadow !== false;
    mesh.name = overrides.name || `${defaultName}_${objectCounter++}`;

    if (kind === 'jumppad') mesh.scale.set(1.5, 0.2, 1.5);
    else if (kind === 'coin') mesh.scale.set(0.55, 0.55, 0.55);
    else if (kind === 'movingPlatform') mesh.scale.set(2.4, 0.28, 1.8);

    if (overrides.scale) mesh.scale.set(...overrides.scale);
    if (overrides.pos) mesh.position.set(...overrides.pos);
    else mesh.position.set(0, kind === 'plane' ? 0 : 1.5, 0);
    if (overrides.rot) mesh.rotation.set(...overrides.rot);

    mesh.userData = {
      kind,
      geomKind,
      role,
      originalMaterial: mat,
      textureId: matOpts.texture,
      uvRepeat: matOpts.uvRepeat,
      jumpForce: overrides.jumpForce ?? 18.5,
      moveAxis: overrides.moveAxis || 'x',
      moveDistance: overrides.moveDistance ?? 4,
      moveSpeed: overrides.moveSpeed ?? 1.4,
      spinSpeed: overrides.spinSpeed ?? 0,
      keyframes: overrides.keyframes || [],
      script: overrides.script || ''
    };
    applyMaterialProps(mesh, matOpts);
    applyShadingToMesh(mesh);
    obj = mesh;
  }

  scene.add(obj);
  sceneObjects.push(obj);

  if (recordUndo) pushUndoState();
  refreshOutliner();
  return obj;
}

function applyShadingToMesh(obj) {
  if (!obj.isMesh || !obj.userData.originalMaterial) return;
  if (shadingMode === 'rendered') obj.material = obj.userData.originalMaterial;
  else if (shadingMode === 'solid') obj.material = solidMat;
  else if (shadingMode === 'wireframe') obj.material = wireMat;
  else if (shadingMode === 'normals') obj.material = normalMat;
}

function setShadingMode(mode) {
  shadingMode = mode;
  for (const obj of sceneObjects) applyShadingToMesh(obj);
  document.querySelectorAll('#shading-modes button').forEach((b) => {
    b.classList.toggle('active', b.dataset.shade === mode);
  });
}

function selectObject(obj) {
  selectedObject = obj;
  if (obj && !playController.active) {
    transformControls.attach(obj);
    if (obj.isMesh) {
      selectionBox.setFromObject(obj);
      selectionBox.visible = true;
    } else {
      selectionBox.visible = false;
    }
  } else {
    transformControls.detach();
    selectionBox.visible = false;
  }
  refreshOutliner();
  renderInspector();
  renderTimelineMarkers();
}

function deleteObject(obj) {
  if (!obj) return;
  if (selectedObject === obj) selectObject(null);
  const idx = sceneObjects.indexOf(obj);
  if (idx >= 0) sceneObjects.splice(idx, 1);
  scene.remove(obj);
  if (obj.geometry) obj.geometry.dispose();
  if (obj.userData.originalMaterial) obj.userData.originalMaterial.dispose();
  pushUndoState();
  refreshOutliner();
  renderInspector();
  hapticImpact('light');
}

function duplicateSelected() {
  if (!selectedObject) return;
  const data = serializeObject(selectedObject);
  data.name = `${data.name}_Copy`;
  data.pos = [data.pos[0] + 1.5, data.pos[1], data.pos[2]];
  const copy = addObject(data.kind, data, true);
  selectObject(copy);
  hapticImpact('light');
  showToast(`Duplicated ${selectedObject.name}`);
}

// SERIALIZATION & UNDO/REDO
function serializeObject(obj) {
  const base = {
    name: obj.name,
    kind: obj.userData.kind || 'box',
    role: obj.userData.role || 'static',
    pos: obj.position.toArray(),
    rot: [obj.rotation.x, obj.rotation.y, obj.rotation.z],
    scale: obj.scale.toArray(),
    jumpForce: obj.userData.jumpForce,
    moveAxis: obj.userData.moveAxis,
    moveDistance: obj.userData.moveDistance,
    moveSpeed: obj.userData.moveSpeed,
    spinSpeed: obj.userData.spinSpeed,
    keyframes: JSON.parse(JSON.stringify(obj.userData.keyframes || [])),
    script: obj.userData.script || ''
  };

  if (obj.isPointLight) {
    base.color = `#${obj.color.getHexString()}`;
    base.intensity = obj.intensity;
  } else if (obj.userData.originalMaterial) {
    const m = obj.userData.originalMaterial;
    base.material = {
      color: `#${m.color.getHexString()}`,
      emissive: `#${m.emissive.getHexString()}`,
      emissiveIntensity: m.emissiveIntensity,
      metalness: m.metalness,
      roughness: m.roughness,
      clearcoat: m.clearcoat,
      transmission: m.transmission,
      opacity: m.opacity,
      texture: obj.userData.textureId || 'none',
      uvRepeat: obj.userData.uvRepeat || 2
    };
  }
  return base;
}

function serializeScene() {
  return {
    version: 1,
    worldPreset: worldPresetKey,
    objects: sceneObjects.map(serializeObject)
  };
}

function clearScene() {
  selectObject(null);
  while (sceneObjects.length) {
    const o = sceneObjects.pop();
    scene.remove(o);
    if (o.geometry) o.geometry.dispose();
    if (o.userData.originalMaterial) o.userData.originalMaterial.dispose();
  }
  objectCounter = 1;
}

function loadSceneData(data, recordUndo = true) {
  clearScene();
  if (data.worldPreset) applyWorldPreset(data.worldPreset);
  for (const item of data.objects || []) {
    addObject(item.kind, item, false);
  }
  if (recordUndo) pushUndoState();
  refreshOutliner();
  renderInspector();
}

function pushUndoState() {
  undoStack.push(JSON.stringify(serializeScene()));
  if (undoStack.length > 35) undoStack.shift();
  redoStack.length = 0;
}

function undo() {
  if (undoStack.length <= 1) return showToast('Nothing to undo');
  const curr = undoStack.pop();
  redoStack.push(curr);
  loadSceneData(JSON.parse(undoStack[undoStack.length - 1]), false);
  showToast('Undo');
}

function redo() {
  if (!redoStack.length) return showToast('Nothing to redo');
  const next = redoStack.pop();
  undoStack.push(next);
  loadSceneData(JSON.parse(next), false);
  showToast('Redo');
}

// DEFAULT HIGH-GRAPHICS SHOWCASE SCENE
function buildShowcaseScene() {
  clearScene();
  applyWorldPreset('neonDusk');

  // Main Ground Island
  addObject('box', {
    name: 'StudioFloor',
    pos: [0, -0.4, 0],
    scale: [16, 0.6, 16],
    material: { color: '#334155', metalness: 0.35, roughness: 0.32, clearcoat: 0.4, texture: 'grid', uvRepeat: 6 }
  }, false);

  // Center Reflective Podium
  addObject('cylinder', {
    name: 'CenterPodium',
    pos: [0, 0.22, 0],
    scale: [4.2, 0.25, 4.2],
    material: { color: '#e2e8f0', metalness: 0.8, roughness: 0.18, clearcoat: 0.9, texture: 'marble', uvRepeat: 2 }
  }, false);

  // Hero Sculpted Torus Knot (Chrome + Animated)
  addObject('torusKnot', {
    name: 'AetherCore',
    pos: [0, 3.0, 0],
    scale: [1.15, 1.15, 1.15],
    spinSpeed: 0.8,
    material: { color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 0.75, metalness: 0.95, roughness: 0.08, clearcoat: 1.0 },
    keyframes: [
      { time: 0, pos: [0, 2.7, 0], rot: [0, 0, 0], scale: [1.15, 1.15, 1.15] },
      { time: 5, pos: [0, 3.6, 0], rot: [0, Math.PI, 0], scale: [1.22, 1.22, 1.22] },
      { time: 10, pos: [0, 2.7, 0], rot: [0, Math.PI * 2, 0], scale: [1.15, 1.15, 1.15] }
    ]
  }, false);

  // Glowing Neon Portal Ring
  addObject('torus', {
    name: 'NeonRing',
    pos: [0, 3.0, -5.5],
    scale: [2.8, 2.8, 1.2],
    spinSpeed: 0.3,
    material: { color: '#f472b6', emissive: '#ec4899', emissiveIntensity: 2.6, metalness: 0.2, roughness: 0.2 }
  }, false);

  // Glass Monolith
  addObject('box', {
    name: 'CrystalMonolith',
    pos: [-6.2, 2.3, -2.5],
    scale: [1.2, 3.4, 1.2],
    material: { color: '#bae6fd', metalness: 0.05, roughness: 0.05, clearcoat: 1.0, transmission: 0.92 }
  }, false);

  // Gold Metallic Sphere
  addObject('sphere', {
    name: 'GoldOrb',
    pos: [6.0, 1.4, -2.0],
    scale: [1.3, 1.3, 1.3],
    material: { color: '#fbbf24', metalness: 1.0, roughness: 0.12, clearcoat: 0.6 }
  }, false);

  // Jump Pad + Elevated Sky Platform
  addObject('jumppad', {
    name: 'CyberJumpPad',
    pos: [-5.5, 0.16, 4.2]
  }, false);

  addObject('box', {
    name: 'UpperDeck',
    pos: [-5.5, 5.2, -3.5],
    scale: [4.5, 0.35, 4.5],
    material: { color: '#1e293b', metalness: 0.5, roughness: 0.25, texture: 'hex', uvRepeat: 3 }
  }, false);

  // Moving Sky Bridge
  addObject('movingPlatform', {
    name: 'SkyBridge',
    pos: [1.5, 5.2, -3.5],
    moveAxis: 'x',
    moveDistance: 3.2,
    moveSpeed: 1.35
  }, false);

  // Pushable Crates
  addObject('crate', { name: 'CargoCrate_A', pos: [4.8, 0.72, 4.0] }, false);
  addObject('crate', { name: 'CargoCrate_B', pos: [6.4, 0.72, 3.6] }, false);

  // Collectible Coins
  addObject('coin', { name: 'Coin_1', pos: [-5.5, 6.4, -3.5] }, false);
  addObject('coin', { name: 'Coin_2', pos: [1.5, 6.5, -3.5] }, false);
  addObject('coin', { name: 'Coin_3', pos: [0, 1.5, -5.5] }, false);
  addObject('coin', { name: 'Coin_4', pos: [6.0, 3.1, -2.0] }, false);

  // Accent Neon Point Lights
  addObject('pointLight', { name: 'CyanKeyLight', pos: [-4, 5.5, 3], color: '#38bdf8', intensity: 28 }, false);
  addObject('pointLight', { name: 'MagentaRimLight', pos: [4, 5.0, -5], color: '#ec4899', intensity: 28 }, false);

  pushUndoState();
  selectObject(sceneObjects[2]); // Select AetherCore
}

function buildEmptyBaseplate() {
  clearScene();
  applyWorldPreset('alpineStudio');
  addObject('box', {
    name: 'Baseplate',
    pos: [0, -0.3, 0],
    scale: [24, 0.5, 24],
    material: { color: '#475569', metalness: 0.15, roughness: 0.55, texture: 'grid', uvRepeat: 10 }
  }, false);
  pushUndoState();
  selectObject(sceneObjects[0]);
}

// OUTLINER UI
function refreshOutliner() {
  const list = document.getElementById('outliner-list');
  const query = (document.getElementById('outliner-search').value || '').toLowerCase();
  document.getElementById('obj-count').textContent = String(sceneObjects.length);
  list.innerHTML = '';

  const iconFor = (o) => {
    if (o.isPointLight) return '💡';
    const r = o.userData.role;
    if (r === 'coin') return '★';
    if (r === 'jumppad') return '⚡';
    if (r === 'moving') return '⇄';
    if (r === 'hazard') return '🔥';
    if (r === 'dynamic') return '📦';
    return '◆';
  };

  for (const obj of sceneObjects) {
    if (query && !obj.name.toLowerCase().includes(query)) continue;
    const row = document.createElement('div');
    row.className = `outliner-item${selectedObject === obj ? ' selected' : ''}`;
    row.innerHTML = `
      <div class="outliner-left">
        <span>${iconFor(obj)}</span>
        <span class="outliner-name">${obj.name}</span>
      </div>
      <div class="outliner-actions">
        <button class="mini-btn" data-act="vis" title="Toggle Visibility">${obj.visible ? '👁' : '🚫'}</button>
        <button class="mini-btn" data-act="del" title="Delete">✕</button>
      </div>
    `;
    row.addEventListener('click', (e) => {
      const act = e.target.dataset?.act;
      if (act === 'vis') {
        obj.visible = !obj.visible;
        refreshOutliner();
      } else if (act === 'del') {
        deleteObject(obj);
      } else {
        selectObject(obj);
        hapticImpact('light');
      }
    });
    list.appendChild(row);
  }
}

// INSPECTOR UI
function renderInspector() {
  const body = document.getElementById('inspector-body');
  body.innerHTML = '';

  if (activeTab === 'world') {
    const presetOptions = Object.entries(SKY_PRESETS)
      .map(([k, v]) => `<option value="${k}" ${k === worldPresetKey ? 'selected' : ''}>${v.name}</option>`)
      .join('');

    body.innerHTML = `
      <div class="prop-card">
        <div class="prop-title">Sky & Environment</div>
        <div class="field-col">
          <label>Atmosphere Preset</label>
          <select id="w-preset">${presetOptions}</select>
        </div>
        <div class="field-col">
          <label><span>Exposure</span><span>${renderer.toneMappingExposure.toFixed(2)}</span></label>
          <input id="w-exp" type="range" min="0.4" max="2.2" step="0.05" value="${renderer.toneMappingExposure}" />
        </div>
        <div class="field-col">
          <label><span>Sun Intensity</span><span>${sunLight.intensity.toFixed(2)}</span></label>
          <input id="w-sun" type="range" min="0" max="5" step="0.1" value="${sunLight.intensity}" />
        </div>
        <div class="field-col">
          <label><span>Fog Density</span><span>${scene.fog.density.toFixed(4)}</span></label>
          <input id="w-fog" type="range" min="0" max="0.035" step="0.0005" value="${scene.fog.density}" />
        </div>
      </div>

      <div class="prop-card">
        <div class="prop-title">Post-Processing (UnrealBloom)</div>
        <div class="field-row">
          <label>Enable Bloom Glow</label>
          <input id="w-bloom-on" type="checkbox" ${bloomEnabled ? 'checked' : ''} />
        </div>
        <div class="field-col">
          <label><span>Bloom Strength</span><span>${bloomPass.strength.toFixed(2)}</span></label>
          <input id="w-bloom-str" type="range" min="0" max="2.5" step="0.05" value="${bloomPass.strength}" />
        </div>
        <div class="field-col">
          <label><span>Bloom Threshold</span><span>${bloomPass.threshold.toFixed(2)}</span></label>
          <input id="w-bloom-thr" type="range" min="0" max="1.2" step="0.02" value="${bloomPass.threshold}" />
        </div>
      </div>
    `;

    body.querySelector('#w-preset').addEventListener('change', (e) => {
      applyWorldPreset(e.target.value);
      renderInspector();
    });
    body.querySelector('#w-exp').addEventListener('input', (e) => {
      renderer.toneMappingExposure = Number(e.target.value);
      e.target.previousElementSibling.lastElementChild.textContent = renderer.toneMappingExposure.toFixed(2);
    });
    body.querySelector('#w-sun').addEventListener('input', (e) => {
      sunLight.intensity = Number(e.target.value);
      e.target.previousElementSibling.lastElementChild.textContent = sunLight.intensity.toFixed(2);
    });
    body.querySelector('#w-fog').addEventListener('input', (e) => {
      scene.fog.density = Number(e.target.value);
      e.target.previousElementSibling.lastElementChild.textContent = scene.fog.density.toFixed(4);
    });
    body.querySelector('#w-bloom-on').addEventListener('change', (e) => {
      bloomEnabled = e.target.checked;
    });
    body.querySelector('#w-bloom-str').addEventListener('input', (e) => {
      bloomPass.strength = Number(e.target.value);
      e.target.previousElementSibling.lastElementChild.textContent = bloomPass.strength.toFixed(2);
    });
    body.querySelector('#w-bloom-thr').addEventListener('input', (e) => {
      bloomPass.threshold = Number(e.target.value);
      e.target.previousElementSibling.lastElementChild.textContent = bloomPass.threshold.toFixed(2);
    });
    return;
  }

  if (!selectedObject) {
    body.innerHTML = `<div class="empty-state">Tap any 3D object in the viewport or Outliner to inspect its Transform, PBR Material, Physics, or Script.</div>`;
    return;
  }

  const obj = selectedObject;

  if (activeTab === 'transform') {
    const deg = (r) => ((r * 180) / Math.PI).toFixed(1);
    body.innerHTML = `
      <div class="prop-card">
        <div class="prop-title">Object Identity</div>
        <input id="inp-name" type="text" value="${obj.name}" />
      </div>
      <div class="prop-card">
        <div class="prop-title">Transform</div>
        <div class="vec3-row">
          <label>Pos</label>
          <input id="px" type="number" step="0.1" value="${obj.position.x.toFixed(2)}" />
          <input id="py" type="number" step="0.1" value="${obj.position.y.toFixed(2)}" />
          <input id="pz" type="number" step="0.1" value="${obj.position.z.toFixed(2)}" />
        </div>
        <div class="vec3-row">
          <label>Rot°</label>
          <input id="rx" type="number" step="5" value="${deg(obj.rotation.x)}" />
          <input id="ry" type="number" step="5" value="${deg(obj.rotation.y)}" />
          <input id="rz" type="number" step="5" value="${deg(obj.rotation.z)}" />
        </div>
        <div class="vec3-row">
          <label>Scl</label>
          <input id="sx" type="number" step="0.1" value="${obj.scale.x.toFixed(2)}" />
          <input id="sy" type="number" step="0.1" value="${obj.scale.y.toFixed(2)}" />
          <input id="sz" type="number" step="0.1" value="${obj.scale.z.toFixed(2)}" />
        </div>
        <button id="btn-reset-xf" class="preset-btn">Reset Transform</button>
      </div>
    `;

    body.querySelector('#inp-name').addEventListener('change', (e) => {
      obj.name = e.target.value.trim() || obj.name;
      refreshOutliner();
    });
    const bindNum = (id, fn) => body.querySelector(id).addEventListener('change', (e) => {
      fn(Number(e.target.value) || 0);
      pushUndoState();
    });
    bindNum('#px', (v) => { obj.position.x = v; });
    bindNum('#py', (v) => { obj.position.y = v; });
    bindNum('#pz', (v) => { obj.position.z = v; });
    bindNum('#rx', (v) => { obj.rotation.x = (v * Math.PI) / 180; });
    bindNum('#ry', (v) => { obj.rotation.y = (v * Math.PI) / 180; });
    bindNum('#rz', (v) => { obj.rotation.z = (v * Math.PI) / 180; });
    bindNum('#sx', (v) => { obj.scale.x = Math.max(0.05, v); });
    bindNum('#sy', (v) => { obj.scale.y = Math.max(0.05, v); });
    bindNum('#sz', (v) => { obj.scale.z = Math.max(0.05, v); });

    body.querySelector('#btn-reset-xf').addEventListener('click', () => {
      obj.position.set(0, 1.5, 0);
      obj.rotation.set(0, 0, 0);
      obj.scale.set(1, 1, 1);
      pushUndoState();
      renderInspector();
    });
  } else if (activeTab === 'material') {
    if (obj.isPointLight) {
      body.innerHTML = `
        <div class="prop-card">
          <div class="prop-title">Point Light Settings</div>
          <div class="field-row">
            <label>Light Color</label>
            <input id="l-col" type="color" value="#${obj.color.getHexString()}" />
          </div>
          <div class="field-col">
            <label><span>Intensity</span><span>${obj.intensity.toFixed(1)}</span></label>
            <input id="l-int" type="range" min="0" max="80" step="1" value="${obj.intensity}" />
          </div>
        </div>
      `;
      body.querySelector('#l-col').addEventListener('input', (e) => {
        obj.color.set(e.target.value);
        if (obj.children[0]) obj.children[0].material.color.set(e.target.value);
      });
      body.querySelector('#l-int').addEventListener('input', (e) => {
        obj.intensity = Number(e.target.value);
        e.target.previousElementSibling.lastElementChild.textContent = obj.intensity.toFixed(1);
      });
      return;
    }

    const m = obj.userData.originalMaterial;
    const texOptions = TEXTURE_NAMES.map(
      (t) => `<option value="${t.id}" ${t.id === (obj.userData.textureId || 'none') ? 'selected' : ''}>${t.label}</option>`
    ).join('');
    const presetButtons = MATERIAL_PRESETS.map(
      (p) => `<button class="preset-btn" data-mp="${p.id}">${p.label}</button>`
    ).join('');

    body.innerHTML = `
      <div class="prop-card">
        <div class="prop-title">Quick PBR Presets</div>
        <div class="preset-grid">${presetButtons}</div>
      </div>
      <div class="prop-card">
        <div class="prop-title">Physical Surface</div>
        <div class="field-row">
          <label>Base Color</label>
          <input id="m-col" type="color" value="#${m.color.getHexString()}" />
        </div>
        <div class="field-row">
          <label>Emissive Glow</label>
          <input id="m-emi" type="color" value="#${m.emissive.getHexString()}" />
        </div>
        <div class="field-col">
          <label><span>Emissive Power</span><span>${m.emissiveIntensity.toFixed(2)}</span></label>
          <input id="m-emi-int" type="range" min="0" max="5" step="0.1" value="${m.emissiveIntensity}" />
        </div>
        <div class="field-col">
          <label><span>Metalness</span><span>${m.metalness.toFixed(2)}</span></label>
          <input id="m-met" type="range" min="0" max="1" step="0.02" value="${m.metalness}" />
        </div>
        <div class="field-col">
          <label><span>Roughness</span><span>${m.roughness.toFixed(2)}</span></label>
          <input id="m-rgh" type="range" min="0.02" max="1" step="0.02" value="${m.roughness}" />
        </div>
        <div class="field-col">
          <label><span>Clearcoat</span><span>${m.clearcoat.toFixed(2)}</span></label>
          <input id="m-cc" type="range" min="0" max="1" step="0.05" value="${m.clearcoat}" />
        </div>
        <div class="field-col">
          <label><span>Transmission (Glass)</span><span>${m.transmission.toFixed(2)}</span></label>
          <input id="m-tr" type="range" min="0" max="1" step="0.05" value="${m.transmission}" />
        </div>
      </div>
      <div class="prop-card">
        <div class="prop-title">Procedural Texture</div>
        <select id="m-tex">${texOptions}</select>
        <div class="field-col">
          <label><span>UV Tiling</span><span>${obj.userData.uvRepeat || 2}x</span></label>
          <input id="m-rep" type="range" min="1" max="12" step="1" value="${obj.userData.uvRepeat || 2}" />
        </div>
      </div>
    `;

    body.querySelectorAll('[data-mp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = MATERIAL_PRESETS.find((x) => x.id === btn.dataset.mp);
        if (preset) {
          applyMaterialProps(obj, preset);
          pushUndoState();
          renderInspector();
          hapticImpact('light');
        }
      });
    });

    const bindMat = (sel, key, isRange = false) => {
      body.querySelector(sel).addEventListener('input', (e) => {
        const val = isRange ? Number(e.target.value) : e.target.value;
        applyMaterialProps(obj, { [key]: val });
        if (isRange) {
          e.target.previousElementSibling.lastElementChild.textContent =
            key === 'uvRepeat' ? `${val}x` : val.toFixed(2);
        }
      });
    };
    bindMat('#m-col', 'color');
    bindMat('#m-emi', 'emissive');
    bindMat('#m-emi-int', 'emissiveIntensity', true);
    bindMat('#m-met', 'metalness', true);
    bindMat('#m-rgh', 'roughness', true);
    bindMat('#m-cc', 'clearcoat', true);
    bindMat('#m-tr', 'transmission', true);
    bindMat('#m-tex', 'texture');
    bindMat('#m-rep', 'uvRepeat', true);
  } else if (activeTab === 'physics') {
    const role = obj.userData.role || 'static';
    body.innerHTML = `
      <div class="prop-card">
        <div class="prop-title">Game Behavior</div>
        <div class="field-col">
          <label>Object Role</label>
          <select id="g-role">
            <option value="static" ${role === 'static' ? 'selected' : ''}>Static Solid</option>
            <option value="dynamic" ${role === 'dynamic' ? 'selected' : ''}>Dynamic Pushable</option>
            <option value="jumppad" ${role === 'jumppad' ? 'selected' : ''}>Jump Pad</option>
            <option value="coin" ${role === 'coin' ? 'selected' : ''}>Collectible Coin</option>
            <option value="moving" ${role === 'moving' ? 'selected' : ''}>Moving Platform</option>
            <option value="hazard" ${role === 'hazard' ? 'selected' : ''}>Hazard (Respawn)</option>
            <option value="trigger" ${role === 'trigger' ? 'selected' : ''}>Non-Solid Visual</option>
          </select>
        </div>
        <div class="field-col">
          <label><span>Auto Spin Speed</span><span>${(obj.userData.spinSpeed || 0).toFixed(1)}</span></label>
          <input id="g-spin" type="range" min="-5" max="5" step="0.1" value="${obj.userData.spinSpeed || 0}" />
        </div>
        <div class="field-col">
          <label><span>Jump Pad Force</span><span>${(obj.userData.jumpForce ?? 18.5).toFixed(1)}</span></label>
          <input id="g-jump" type="range" min="8" max="32" step="0.5" value="${obj.userData.jumpForce ?? 18.5}" />
        </div>
        <div class="field-row">
          <label>Move Axis</label>
          <select id="g-axis">
            <option value="x" ${obj.userData.moveAxis === 'x' ? 'selected' : ''}>X Axis</option>
            <option value="y" ${obj.userData.moveAxis === 'y' ? 'selected' : ''}>Y Axis</option>
            <option value="z" ${obj.userData.moveAxis === 'z' ? 'selected' : ''}>Z Axis</option>
          </select>
        </div>
        <div class="field-col">
          <label><span>Move Distance</span><span>${(obj.userData.moveDistance ?? 4).toFixed(1)}</span></label>
          <input id="g-dist" type="range" min="1" max="14" step="0.5" value="${obj.userData.moveDistance ?? 4}" />
        </div>
        <div class="field-col">
          <label><span>Move Speed</span><span>${(obj.userData.moveSpeed ?? 1.4).toFixed(1)}</span></label>
          <input id="g-spd" type="range" min="0.2" max="5" step="0.1" value="${obj.userData.moveSpeed ?? 1.4}" />
        </div>
      </div>
    `;
    body.querySelector('#g-role').addEventListener('change', (e) => {
      obj.userData.role = e.target.value;
      refreshOutliner();
    });
    body.querySelector('#g-axis').addEventListener('change', (e) => {
      obj.userData.moveAxis = e.target.value;
    });
    const bindRange = (id, key) => body.querySelector(id).addEventListener('input', (e) => {
      obj.userData[key] = Number(e.target.value);
      e.target.previousElementSibling.lastElementChild.textContent = obj.userData[key].toFixed(1);
    });
    bindRange('#g-spin', 'spinSpeed');
    bindRange('#g-jump', 'jumpForce');
    bindRange('#g-dist', 'moveDistance');
    bindRange('#g-spd', 'moveSpeed');
  } else if (activeTab === 'script') {
    const snippets = {
      bob: `// Float and rotate during Play Mode\nobj.rotation.y += dt * 1.6;\nobj.position.y += Math.sin(time * 3.0) * dt * 0.8;`,
      pulse: `// Pulse emissive neon glow\nif (obj.material && obj.material.emissiveIntensity !== undefined) {\n  obj.material.emissiveIntensity = 1.5 + Math.sin(time * 5.0) * 1.2;\n}`,
      orbit: `// Orbit around world center\nconst r = 6;\nobj.position.x = Math.cos(time * 1.2) * r;\nobj.position.z = Math.sin(time * 1.2) * r;`
    };
    body.innerHTML = `
      <div class="prop-card">
        <div class="prop-title">Live JS Script (runs in Play Mode)</div>
        <div class="preset-grid">
          <button class="preset-btn" data-sn="bob">Bob & Spin</button>
          <button class="preset-btn" data-sn="pulse">Pulse Glow</button>
          <button class="preset-btn" data-sn="orbit">Orbit Origin</button>
          <button class="preset-btn" id="btn-clear-script">Clear</button>
        </div>
        <textarea id="script-ta" class="script-editor" placeholder="// Available: obj, dt, time, api">${obj.userData.script || ''}</textarea>
        <button id="btn-apply-script" class="tb-btn accent-soft">Validate & Save Script</button>
        <div id="script-err" class="script-error hidden"></div>
      </div>
    `;
    const ta = body.querySelector('#script-ta');
    const errBox = body.querySelector('#script-err');

    body.querySelectorAll('[data-sn]').forEach((b) => {
      b.addEventListener('click', () => {
        ta.value = snippets[b.dataset.sn];
        obj.userData.script = ta.value;
        showToast('Snippet loaded — hit PLAY to test!');
      });
    });
    body.querySelector('#btn-clear-script').addEventListener('click', () => {
      ta.value = '';
      obj.userData.script = '';
      errBox.classList.add('hidden');
    });
    body.querySelector('#btn-apply-script').addEventListener('click', () => {
      try {
        new Function('obj', 'dt', 'time', 'api', ta.value);
        obj.userData.script = ta.value;
        errBox.classList.add('hidden');
        showToast('Script saved!');
      } catch (err) {
        errBox.textContent = err.message;
        errBox.classList.remove('hidden');
      }
    });
  }
}

// TIMELINE & KEYFRAMES
function renderTimelineMarkers() {
  const wrap = document.getElementById('tl-markers');
  wrap.innerHTML = '';
  if (!selectedObject || !selectedObject.userData.keyframes) return;
  for (const kf of selectedObject.userData.keyframes) {
    const el = document.createElement('div');
    el.className = 'kf-diamond';
    el.style.left = `${(kf.time / TL_DURATION) * 100}%`;
    wrap.appendChild(el);
  }
}

function addKeyframe() {
  if (!selectedObject) return showToast('Select an object to keyframe');
  const kfs = selectedObject.userData.keyframes || [];
  const t = Number(tlTime.toFixed(2));
  const entry = {
    time: t,
    pos: selectedObject.position.toArray(),
    rot: [selectedObject.rotation.x, selectedObject.rotation.y, selectedObject.rotation.z],
    scale: selectedObject.scale.toArray()
  };
  const existing = kfs.findIndex((k) => Math.abs(k.time - t) < 0.08);
  if (existing >= 0) kfs[existing] = entry;
  else kfs.push(entry);
  kfs.sort((a, b) => a.time - b.time);
  selectedObject.userData.keyframes = kfs;
  renderTimelineMarkers();
  hapticImpact('light');
  showToast(`Keyframe set @ ${t.toFixed(2)}s`);
}

function evaluateKeyframesAt(time) {
  for (const obj of sceneObjects) {
    const kfs = obj.userData.keyframes;
    if (!kfs || kfs.length < 2) continue;
    if (time <= kfs[0].time) {
      obj.position.fromArray(kfs[0].pos);
      obj.rotation.set(...kfs[0].rot);
      obj.scale.fromArray(kfs[0].scale);
      continue;
    }
    const last = kfs[kfs.length - 1];
    if (time >= last.time) {
      obj.position.fromArray(last.pos);
      obj.rotation.set(...last.rot);
      obj.scale.fromArray(last.scale);
      continue;
    }
    for (let i = 0; i < kfs.length - 1; i++) {
      const a = kfs[i];
      const b = kfs[i + 1];
      if (time >= a.time && time <= b.time) {
        const u = (time - a.time) / Math.max(0.0001, b.time - a.time);
        const smooth = u * u * (3 - 2 * u);
        obj.position.set(
          THREE.MathUtils.lerp(a.pos[0], b.pos[0], smooth),
          THREE.MathUtils.lerp(a.pos[1], b.pos[1], smooth),
          THREE.MathUtils.lerp(a.pos[2], b.pos[2], smooth)
        );
        obj.rotation.set(
          THREE.MathUtils.lerp(a.rot[0], b.rot[0], smooth),
          THREE.MathUtils.lerp(a.rot[1], b.rot[1], smooth),
          THREE.MathUtils.lerp(a.rot[2], b.rot[2], smooth)
        );
        obj.scale.set(
          THREE.MathUtils.lerp(a.scale[0], b.scale[0], smooth),
          THREE.MathUtils.lerp(a.scale[1], b.scale[1], smooth),
          THREE.MathUtils.lerp(a.scale[2], b.scale[2], smooth)
        );
        break;
      }
    }
  }
}

// POINTER RAYCAST SELECTION IN VIEWPORT
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let downPos = { x: 0, y: 0 };

transformControls.addEventListener('dragging-changed', (e) => {
  orbit.enabled = !e.value && !playController.active;
  if (!e.value) {
    pushUndoState();
    renderInspector();
  }
});

renderer.domElement.addEventListener('pointerdown', (e) => {
  downPos = { x: e.clientX, y: e.clientY };
});

renderer.domElement.addEventListener('pointerup', (e) => {
  if (playController.active || transformControls.dragging) return;
  if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 7) return;

  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(sceneObjects, true);
  if (hits.length > 0) {
    let target = hits[0].object;
    while (target && !sceneObjects.includes(target)) target = target.parent;
    if (target) {
      selectObject(target);
      hapticImpact('light');
    }
  } else {
    selectObject(null);
  }
});

// CAMERA PRESETS & FOCUS
function setCameraPreset(view) {
  const t = selectedObject ? selectedObject.position.clone() : new THREE.Vector3(0, 1.5, 0);
  orbit.target.copy(t);
  if (view === 'top') camera.position.set(t.x, t.y + 22, t.z + 0.01);
  else if (view === 'front') camera.position.set(t.x, t.y + 2, t.z + 18);
  else if (view === 'side') camera.position.set(t.x + 18, t.y + 2, t.z);
  else camera.position.set(t.x + 13, t.y + 8, t.z + 15);
  orbit.update();
}

function focusSelected() {
  if (!selectedObject) return setCameraPreset('persp');
  const box = new THREE.Box3().setFromObject(selectedObject);
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3()).length() || 2;
  orbit.target.copy(center);
  camera.position.copy(center).add(new THREE.Vector3(size * 1.4, size * 0.9, size * 1.4));
  orbit.update();
}

// EXPORT / SAVE / LOAD
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function exportGLB() {
  const exporter = new GLTFExporter();
  const exportGroup = new THREE.Group();
  for (const o of sceneObjects) {
    if (o.isMesh) {
      const clone = o.clone();
      clone.material = o.userData.originalMaterial;
      exportGroup.add(clone);
    }
  }
  exporter.parse(
    exportGroup,
    (res) => {
      downloadBlob(new Blob([res], { type: 'model/gltf-binary' }), 'aether3d-scene.glb');
      showToast('Exported aether3d-scene.glb');
    },
    (err) => showToast(`GLB Export failed: ${err.message}`),
    { binary: true }
  );
}

// UI EVENT WIRING
const closeDropdowns = () => {
  document.getElementById('add-dropdown').classList.add('hidden');
  document.getElementById('file-dropdown').classList.add('hidden');
};

document.getElementById('btn-add-menu').addEventListener('click', (e) => {
  e.stopPropagation();
  const dd = document.getElementById('add-dropdown');
  const wasHidden = dd.classList.contains('hidden');
  closeDropdowns();
  if (wasHidden) {
    const r = e.currentTarget.getBoundingClientRect();
    dd.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - 205))}px`;
    dd.classList.remove('hidden');
  }
});

document.getElementById('btn-file-menu').addEventListener('click', (e) => {
  e.stopPropagation();
  const dd = document.getElementById('file-dropdown');
  const wasHidden = dd.classList.contains('hidden');
  closeDropdowns();
  if (wasHidden) {
    const r = e.currentTarget.getBoundingClientRect();
    dd.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - 205))}px`;
    dd.classList.remove('hidden');
  }
});

window.addEventListener('click', closeDropdowns);

document.querySelectorAll('#add-dropdown [data-add]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const obj = addObject(btn.dataset.add);
    selectObject(obj);
    closeDropdowns();
    hapticImpact('light');
    showToast(`Added ${obj.name}`);
  });
});

document.querySelectorAll('#shading-modes button').forEach((b) => {
  b.addEventListener('click', () => setShadingMode(b.dataset.shade));
});
document.querySelectorAll('#camera-views button').forEach((b) => {
  b.addEventListener('click', () => setCameraPreset(b.dataset.cam));
});

document.getElementById('btn-undo').addEventListener('click', undo);
document.getElementById('btn-redo').addEventListener('click', redo);

document.getElementById('btn-new-scene').addEventListener('click', () => {
  buildShowcaseScene();
  showToast('Loaded Showcase Scene');
});
document.getElementById('btn-empty-scene').addEventListener('click', () => {
  buildEmptyBaseplate();
  showToast('Created Empty Baseplate');
});
document.getElementById('btn-save-json').addEventListener('click', () => {
  const json = JSON.stringify(serializeScene(), null, 2);
  downloadBlob(new Blob([json], { type: 'application/json' }), 'aether3d-scene.json');
  showToast('Saved aether3d-scene.json');
});
document.getElementById('btn-load-json').addEventListener('click', () => {
  document.getElementById('file-import-input').click();
});
document.getElementById('file-import-input').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    loadSceneData(JSON.parse(text));
    showToast(`Loaded ${file.name}`);
  } catch {
    showToast('Invalid scene JSON file');
  }
  e.target.value = '';
});
document.getElementById('btn-export-glb').addEventListener('click', exportGLB);

document.getElementById('btn-play').addEventListener('click', () => setPlayMode(!playController.active));
document.getElementById('btn-stop-play').addEventListener('click', () => setPlayMode(false));

document.getElementById('btn-toggle-outliner').addEventListener('click', () => {
  document.getElementById('outliner-panel').classList.toggle('closed');
  setTimeout(handleResize, 40);
});
document.getElementById('btn-toggle-inspector').addEventListener('click', () => {
  document.getElementById('inspector-panel').classList.toggle('closed');
  setTimeout(handleResize, 40);
});
document.getElementById('btn-toggle-timeline').addEventListener('click', () => {
  document.getElementById('timeline-panel').classList.toggle('collapsed');
  setTimeout(handleResize, 40);
});

document.getElementById('outliner-search').addEventListener('input', refreshOutliner);

document.querySelectorAll('.inspector-tabs button').forEach((b) => {
  b.addEventListener('click', () => {
    activeTab = b.dataset.tab;
    document.querySelectorAll('.inspector-tabs button').forEach((x) => x.classList.toggle('active', x === b));
    renderInspector();
  });
});

// Gizmo Toolbar
function setTool(tool) {
  document.querySelectorAll('#gizmo-toolbar [data-tool]').forEach((b) => {
    b.classList.toggle('active', b.dataset.tool === tool);
  });
  if (tool === 'select') {
    transformControls.enabled = false;
    transformControls.visible = false;
  } else {
    transformControls.enabled = true;
    transformControls.visible = true;
    transformControls.setMode(tool);
  }
}

document.querySelectorAll('#gizmo-toolbar [data-tool]').forEach((b) => {
  b.addEventListener('click', () => setTool(b.dataset.tool));
});
document.getElementById('btn-space').addEventListener('click', (e) => {
  const next = transformControls.space === 'world' ? 'local' : 'world';
  transformControls.setSpace(next);
  e.currentTarget.textContent = next === 'world' ? 'WLD' : 'LOC';
});
document.getElementById('btn-snap').addEventListener('click', (e) => {
  snapEnabled = !snapEnabled;
  transformControls.setTranslationSnap(snapEnabled ? 0.5 : null);
  transformControls.setRotationSnap(snapEnabled ? THREE.MathUtils.degToRad(15) : null);
  e.currentTarget.classList.toggle('active', snapEnabled);
});
document.getElementById('btn-focus').addEventListener('click', focusSelected);
document.getElementById('btn-dup').addEventListener('click', duplicateSelected);
document.getElementById('btn-del').addEventListener('click', () => deleteObject(selectedObject));
document.getElementById('hud-quality-btn').addEventListener('click', () => {
  applyQualityLevel(qualityIndex + 1);
  showToast(`Graphics Quality: ${QUALITY_LEVELS[qualityIndex].label}`);
});

// Timeline Controls
const scrubber = document.getElementById('tl-scrubber');
const timeLabel = document.getElementById('tl-time-label');
function updateTimelineUI() {
  scrubber.value = String(tlTime);
  timeLabel.textContent = `${tlTime.toFixed(2)}s / ${TL_DURATION.toFixed(2)}s`;
}
scrubber.addEventListener('input', (e) => {
  tlTime = Number(e.target.value);
  evaluateKeyframesAt(tlTime);
  updateTimelineUI();
});
document.getElementById('tl-play').addEventListener('click', () => {
  tlPlaying = !tlPlaying;
  document.getElementById('tl-play').textContent = tlPlaying ? '❚❚' : '▶';
});
document.getElementById('tl-stop').addEventListener('click', () => {
  tlPlaying = false;
  tlTime = 0;
  document.getElementById('tl-play').textContent = '▶';
  evaluateKeyframesAt(0);
  updateTimelineUI();
});
document.getElementById('tl-keyframe').addEventListener('click', addKeyframe);
document.getElementById('tl-clear').addEventListener('click', () => {
  if (!selectedObject) return;
  selectedObject.userData.keyframes = [];
  renderTimelineMarkers();
  showToast('Cleared keyframes');
});

// Keyboard Shortcuts (Editor)
window.addEventListener('keydown', (e) => {
  if (playController.active) return;
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;

  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    undo();
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
    e.preventDefault();
    redo();
  } else if (e.shiftKey && e.key.toLowerCase() === 'd') {
    e.preventDefault();
    duplicateSelected();
  } else if (e.key.toLowerCase() === 'q') setTool('select');
  else if (e.key.toLowerCase() === 'w') setTool('translate');
  else if (e.key.toLowerCase() === 'e') setTool('rotate');
  else if (e.key.toLowerCase() === 's') setTool('scale');
  else if (e.key.toLowerCase() === 'f') focusSelected();
  else if (e.key.toLowerCase() === 'i') addKeyframe();
  else if (e.key === 'Delete' || e.key === 'Backspace') deleteObject(selectedObject);
});

// Responsive Layout Defaults (Collapse drawers on small phones so viewport shines immediately)
if (window.innerWidth <= 920) {
  document.getElementById('outliner-panel').classList.add('closed');
  document.getElementById('inspector-panel').classList.add('closed');
}

// RESIZE HANDLING
function handleResize() {
  const w = Math.max(1, viewportWrap.clientWidth);
  const h = Math.max(1, viewportWrap.clientHeight);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  bloomPass.setSize(w, h);
}
window.addEventListener('resize', handleResize);
new ResizeObserver(handleResize).observe(viewportWrap);

// BOOT ENGINE
applyQualityLevel(window.innerWidth <= 920 ? 1 : 2);
buildShowcaseScene();
handleResize();

// MAIN RENDER LOOP
const clock = new THREE.Clock();
let fpsFrames = 0;
let fpsAccum = 0;

function animate() {
  requestAnimationFrame(animate);
  const dt = clock.getDelta();

  fpsFrames++;
  fpsAccum += dt;
  if (fpsAccum >= 0.5) {
    const fps = Math.round(fpsFrames / fpsAccum);
    document.getElementById('hud-fps').textContent = `${fps} FPS`;
    document.getElementById('hud-tris').textContent = `${renderer.info.render.triangles.toLocaleString()} tris`;
    fpsFrames = 0;
    fpsAccum = 0;
  }

  if (playController.active) {
    playController.update(dt);
    evaluateKeyframesAt(playController.elapsed % TL_DURATION);
  } else {
    orbit.update();
    if (tlPlaying) {
      tlTime += dt;
      if (tlTime >= TL_DURATION) {
        if (document.getElementById('tl-loop').checked) tlTime %= TL_DURATION;
        else {
          tlTime = TL_DURATION;
          tlPlaying = false;
          document.getElementById('tl-play').textContent = '▶';
        }
      }
      evaluateKeyframesAt(tlTime);
      updateTimelineUI();
    }
    if (selectedObject && selectedObject.isMesh && selectionBox.visible) {
      selectionBox.update();
    }
  }

  if (bloomEnabled && shadingMode === 'rendered') {
    composer.render();
  } else {
    renderer.render(scene, camera);
  }
}

animate();
