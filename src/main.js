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
import {
  getAllTextureOptions,
  getProceduralTextureSet,
  importCustomTextureFile
} from './engine/proceduralTextures.js';
import {
  SKY_PRESETS,
  MATERIAL_PRESETS,
  createSkySystem,
  createBackyardDeckGroup,
  createFirePitGroup,
  createAdirondackChairGroup,
  createModernFoyerGroup
} from './engine/scenePresets.js';
import { ViewCubeController } from './engine/viewCube.js';
import { PlayModeController } from './engine/playMode.js';
import {
  importModelFiles,
  instantiateImportedAsset,
  getImportedAssetsList,
  restoreImportedMaterials,
  updateImportedMaterialProps
} from './engine/modelImporter.js';
import { compileLFSScript, LFS_TEMPLATES, LFS_CHEATSHEET } from './engine/lfs.js';
import { UIOverlayManager } from './engine/uiEditor.js';
import { CodeEditorController } from './engine/codeEditor.js';
import { AudioEngine, BUILTIN_SOUNDS } from './engine/audioEngine.js';
import {
  PARTICLE_PRESETS,
  createParticleEmitterNode,
  applyEmitterPreset,
  syncEmitterVisuals,
  clearEmitterParticles,
  updateParticleEmitter,
  disposeEmitter
} from './engine/particleEmitter.js';
import { buildStandaloneGameHTML } from './engine/gameExporter.js';
import { RenderOptimizer } from './engine/renderOptimizer.js';
import { VolumetricPass, VOLUMETRIC_QUALITY } from './engine/volumetrics.js';
import { GRAVITY_PRESETS } from './engine/physicsWorld.js';

initNativeShell();

window.addEventListener('error', (ev) => {
  const wrap = document.getElementById('toast-container');
  if (wrap) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = `Engine error: ${ev.message}`;
    wrap.appendChild(el);
    setTimeout(() => el.remove(), 5000);
  }
});

const canvas = document.getElementById('viewport-canvas');
const viewportFrame = document.getElementById('viewport-frame');

// ==================== AUDIO ENGINE ====================
const audioEngine = new AudioEngine();

// ==================== RENDERER & HIGH-END PBR PIPELINE ====================
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance'
});
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.AgXToneMapping ?? THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const TONE_MAPPINGS = [
  { id: 'agx', label: 'AgX Filmic (Blender)', value: THREE.AgXToneMapping ?? THREE.ACESFilmicToneMapping },
  { id: 'aces', label: 'ACES Filmic (Unreal)', value: THREE.ACESFilmicToneMapping },
  { id: 'reinhard', label: 'Reinhard Soft', value: THREE.ReinhardToneMapping },
  { id: 'linear', label: 'Linear Raw', value: THREE.LinearToneMapping }
];
let toneMappingKey = 'agx';

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2('#6b7788', 0.0042);

const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 700);
camera.position.set(11.5, 9.2, 13.5);

let envIntensity = 0.6;
try {
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
} catch {
  // Fallback cleanly if PMREM fails on restricted WebViews
}

// Sky & Studio Architectural Lighting
const sky = createSkySystem();
scene.add(sky.group);

const hemiLight = new THREE.HemisphereLight('#dbe6f5', '#545b66', 1.05);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight('#fff6ea', 2.85);
sunLight.name = 'SunLight';
sunLight.position.set(22, 34, 18);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 2;
sunLight.shadow.camera.far = 110;
const shadowBound = 24;
sunLight.shadow.camera.left = -shadowBound;
sunLight.shadow.camera.right = shadowBound;
sunLight.shadow.camera.top = shadowBound;
sunLight.shadow.camera.bottom = -shadowBound;
sunLight.shadow.bias = -0.00035;
sunLight.shadow.normalBias = 0.02;
scene.add(sunLight);

// ==================== DEPTH-ENABLED COMPOSER + QUARTER-RES VOLUMETRICS ====================
const sceneObjects = [];

function makeDepthComposerTarget(w, h) {
  const depthTexture = new THREE.DepthTexture(w, h);
  depthTexture.format = THREE.DepthFormat;
  depthTexture.type = THREE.UnsignedIntType;
  depthTexture.minFilter = THREE.NearestFilter;
  depthTexture.magFilter = THREE.NearestFilter;
  return new THREE.WebGLRenderTarget(w, h, {
    type: THREE.HalfFloatType,
    depthBuffer: true,
    stencilBuffer: false,
    depthTexture
  });
}

const composer = new EffectComposer(renderer, makeDepthComposerTarget(800, 600));
composer.renderTarget2.dispose();
composer.renderTarget2 = makeDepthComposerTarget(800, 600);
composer.readBuffer = composer.renderTarget2;

const renderPass = new RenderPass(scene, camera);
composer.addPass(renderPass);

const volumetricPass = new VolumetricPass({
  camera,
  sunLight,
  getSceneObjects: () => sceneObjects
});
composer.addPass(volumetricPass);

const bloomPass = new UnrealBloomPass(new THREE.Vector2(800, 600), 0.22, 0.42, 0.92);
bloomPass.enabled = false;
composer.addPass(bloomPass);

composer.addPass(new OutputPass());

const renderOptimizer = new RenderOptimizer(renderer, () => handleResize());

const gridHelper = new THREE.GridHelper(60, 60, 0x3b4252, 0x2a303c);
gridHelper.position.y = 0.006;
gridHelper.material.transparent = true;
gridHelper.material.opacity = 0.22;
gridHelper.visible = false;
scene.add(gridHelper);

// Controls & ViewCube (2D Canvas projected — zero extra WebGL context!)
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.enableDamping = true;
orbit.dampingFactor = 0.075;
orbit.maxDistance = 160;
orbit.target.set(0.5, 1.2, 1.0);

const transformControls = new TransformControls(camera, renderer.domElement);
transformControls.setSize(0.85);
scene.add(transformControls);

const viewCube = new ViewCubeController(
  document.getElementById('viewcube-canvas'),
  camera,
  orbit
);

const selectionBox = new THREE.BoxHelper(new THREE.Mesh(), 0x60a5fa);
selectionBox.visible = false;
scene.add(selectionBox);

// ==================== ENGINE STATE ====================
const animationMixers = new Map();
let selectedNode = null;
let selectedSet = new Set();
let worldPresetKey = 'studioDaylight';
let worldGravity = -12.5;
let bloomEnabled = false;
let volumetricEnabled = true;
let shadingMode = 'rendered';
const SHADING_ORDER = ['rendered', 'solid', 'wireframe', 'normals'];
const CAM_VIEWS = ['Persp', 'Top', 'Front', 'Side'];
let camViewIdx = 0;
let activeTool = 'translate';
let activeWorkspaceMode = 'home';
let snapEnabled = false;
let envExpanded = true;
let activeDrawer = null;
let qualityIndex = 2;
let scriptEditor = null;
let pendingTexTargetObj = null;

const QUALITY_LEVELS = [
  { label: 'Low', dpr: 1.0, shadows: false, shadowSize: 512, volQuality: 'performance' },
  { label: 'Medium', dpr: 1.35, shadows: true, shadowSize: 1024, volQuality: 'performance' },
  { label: 'High', dpr: 1.75, shadows: true, shadowSize: 2048, volQuality: 'balanced' },
  { label: 'Ultra', dpr: 2.0, shadows: true, shadowSize: 2048, volQuality: 'cinematic' }
];

const undoStack = [];
const redoStack = [];
let objectCounter = 1;
const TL_DURATION = 10;
let tlTime = 0;
let tlPlaying = false;

const solidMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.72, metalness: 0.05 });
const wireMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0, wireframe: true });
const normalMat = new THREE.MeshNormalMaterial();

// ==================== LOGGING & TOASTS ====================
function logOutput(msg) {
  const out = document.getElementById('drawer-output');
  if (!out) return;
  const now = new Date();
  const ts = now.toTimeString().slice(0, 8);
  const line = document.createElement('div');
  line.className = 'log-line';
  line.innerHTML = `<span class="log-time">[${ts}]</span>${msg}`;
  out.appendChild(line);
  out.scrollTop = out.scrollHeight;
}

function showToast(msg) {
  const wrap = document.getElementById('toast-container');
  if (!wrap) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  wrap.appendChild(el);
  setTimeout(() => el.remove(), 2400);
}

function syncPostProcessFlags() {
  volumetricPass.enabled = volumetricEnabled;
  bloomPass.enabled = bloomEnabled;
  document.getElementById('btn-toggle-volumetric')?.classList.toggle('active-soft', volumetricEnabled);
  document.getElementById('btn-toggle-bloom')?.classList.toggle('active-soft', bloomEnabled);
}

function syncEnvIntensityToScene() {
  for (const obj of sceneObjects) {
    obj.traverse((c) => {
      if (!c.isMesh || !c.material) return;
      const mats = Array.isArray(c.material) ? c.material : [c.material];
      for (const m of mats) {
        if ('envMapIntensity' in m) {
          m.envMapIntensity = envIntensity;
          m.needsUpdate = true;
        }
      }
    });
  }
}

// ==================== AUDIO LIBRARY DRAWER & IMPORTING ====================
const SVG_VOL_ON = `<svg class="ic" viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 010 7.07"/><path d="M19.07 4.93a10 10 0 010 14.14"/></svg>`;
const SVG_VOL_OFF = `<svg class="ic" viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`;

function syncMuteButton() {
  const btn = document.getElementById('btn-mute');
  if (!btn) return;
  const muted = audioEngine.isMuted();
  btn.classList.toggle('muted', muted);
  btn.innerHTML = muted ? SVG_VOL_OFF : SVG_VOL_ON;
  btn.title = muted ? 'Unmute Audio' : 'Mute Audio';
}

function triggerAudioFilePicker() {
  closePopovers();
  document.getElementById('audio-import-input').click();
}

async function handleAudioImport(fileList) {
  try {
    showToast('Decoding audio...');
    const entries = await audioEngine.importAudioFiles(fileList);
    if (!entries.length) return;
    populateAudioDrawer();
    refreshFilesList();
    if (activeWorkspaceMode === 'ui') renderProperties();
    const last = entries[entries.length - 1];
    audioEngine.playSound(last.name, 0.85);
    hapticImpact('light');
    for (const e of entries) {
      logOutput(`Imported audio "${e.name}" (${e.duration.toFixed(1)}s) — use play_sound "${e.name}" in LFS.`);
    }
    showToast(`Imported audio: ${last.name}`);
  } catch (err) {
    logOutput(`Audio import failed: ${err.message}`);
    showToast(`Audio import failed: ${err.message}`);
  }
}

function populateAudioDrawer() {
  const wrap = document.getElementById('drawer-audio');
  if (!wrap) return;
  wrap.innerHTML = '';

  const bar = document.createElement('div');
  bar.className = 'audio-toolbar';
  bar.innerHTML = `
    <button id="aud-import-btn" class="asset-card import-card" style="padding:4px 9px;font-size:11px">⬆ Import Audio (.mp3/.wav/.ogg)</button>
    <button id="aud-stop-btn" class="pill-btn sm-btn">■ Stop All</button>
    <label class="audio-vol-wrap">
      <span>Vol</span>
      <input id="aud-vol" type="range" min="0" max="1" step="0.05" value="${audioEngine.getMasterVolume()}" />
      <span id="aud-vol-lbl">${Math.round(audioEngine.getMasterVolume() * 100)}%</span>
    </label>
  `;
  wrap.appendChild(bar);

  bar.querySelector('#aud-import-btn').addEventListener('click', triggerAudioFilePicker);
  bar.querySelector('#aud-stop-btn').addEventListener('click', () => {
    audioEngine.stopAll();
    showToast('Stopped active audio');
  });
  bar.querySelector('#aud-vol').addEventListener('input', (e) => {
    const v = Number(e.target.value);
    audioEngine.setMasterVolume(v);
    if (audioEngine.isMuted() && v > 0) {
      audioEngine.setMuted(false);
      syncMuteButton();
    }
    bar.querySelector('#aud-vol-lbl').textContent = `${Math.round(v * 100)}%`;
  });

  const chips = document.createElement('div');
  chips.className = 'audio-chips-wrap';

  for (const snd of audioEngine.getCustomSoundsList()) {
    const chip = document.createElement('div');
    chip.className = 'sound-chip custom';
    chip.title = `Tap to preview • LFS: play_sound "${snd.name}"`;
    chip.innerHTML = `
      <span>♫ ${snd.name}</span>
      <span class="snd-meta">${snd.duration.toFixed(1)}s</span>
      <button class="snd-del" title="Remove sound">×</button>
    `;
    chip.addEventListener('click', (e) => {
      if (e.target.classList.contains('snd-del')) {
        audioEngine.removeCustomSound(snd.name);
        populateAudioDrawer();
        refreshFilesList();
        return;
      }
      audioEngine.playSound(snd.name, 0.9);
      if (activeWorkspaceMode === 'script' && scriptEditor) {
        scriptEditor.insertAtCursor(`play_sound "${snd.name}"`);
      } else {
        showToast(`Playing "${snd.name}" — LFS: play_sound "${snd.name}"`);
      }
    });
    chips.appendChild(chip);
  }

  for (const s of BUILTIN_SOUNDS) {
    const chip = document.createElement('button');
    chip.className = 'sound-chip';
    chip.title = `${s.desc} • LFS: play_sound "${s.id}"`;
    chip.innerHTML = `<span>▶ ${s.label}</span><span class="snd-meta">"${s.id}"</span>`;
    chip.addEventListener('click', () => {
      audioEngine.playSound(s.id, 0.9);
      if (activeWorkspaceMode === 'script' && scriptEditor) {
        scriptEditor.insertAtCursor(`play_sound "${s.id}"`);
      }
    });
    chips.appendChild(chip);
  }

  wrap.appendChild(chips);
}

// ==================== 2D HUD & UI OVERLAY MANAGER ====================
const uiManager = new UIOverlayManager({
  onSelect: () => {
    refreshUILayersList();
    if (activeWorkspaceMode === 'ui') renderProperties();
  },
  onChange: () => {
    refreshUILayersList();
    pushUndoState();
  },
  onAction: (widget) => {
    playController.handleHudButtonAction(widget);
  },
  onToast: showToast,
  onLog: logOutput
});

function refreshUILayersList() {
  const list = document.getElementById('ui-layers-list');
  if (!list || !uiManager) return;
  list.innerHTML = '';

  const iconFor = (t) => {
    if (t === 'bar') return '▬';
    if (t === 'label') return 'T';
    if (t === 'button') return '▣';
    if (t === 'crosshair') return '✛';
    return '▢';
  };

  for (const el of uiManager.elements) {
    const row = document.createElement('div');
    row.className = `ui-layer-row${el.id === uiManager.selectedId ? ' selected' : ''}`;
    row.innerHTML = `
      <span style="opacity:0.75;width:14px;text-align:center">${iconFor(el.type)}</span>
      <span class="ui-layer-name">${el.name}</span>
      <button class="tree-vis" title="Toggle Visibility">${el.visible ? '●' : '○'}</button>
    `;
    row.addEventListener('click', (e) => {
      if (e.target.classList.contains('tree-vis')) {
        el.visible = !el.visible;
        uiManager.renderEditorCanvas();
        refreshUILayersList();
        if (activeWorkspaceMode === 'ui') renderProperties();
      } else {
        uiManager.select(el.id);
      }
    });
    list.appendChild(row);
  }
}

function initUIStudioControls() {
  document.querySelectorAll('[data-ui-add]').forEach((btn) => {
    btn.addEventListener('click', () => uiManager.addElement(btn.dataset.uiAdd));
  });

  document.getElementById('ui-preset-select').addEventListener('change', (e) => {
    if (!e.target.value) return;
    uiManager.loadPreset(e.target.value, true);
    e.target.value = '';
  });

  document.getElementById('ui-btn-snap').addEventListener('click', (e) => {
    uiManager.snapGrid = !uiManager.snapGrid;
    e.currentTarget.classList.toggle('sw-primary-btn', uiManager.snapGrid);
    uiManager.renderEditorCanvas();
  });

  document.getElementById('ui-btn-dup').addEventListener('click', () => uiManager.duplicateSelected());
  document.getElementById('ui-btn-del').addEventListener('click', () => uiManager.deleteSelected());

  document.getElementById('ui-chk-runtime').addEventListener('change', (e) => {
    uiManager.showInPlayMode = e.target.checked;
    showToast(uiManager.showInPlayMode ? 'Custom HUD enabled in Play Mode' : 'Custom HUD hidden in Play Mode');
  });

  document.getElementById('ui-btn-test').addEventListener('click', () => {
    uiManager.showInPlayMode = true;
    document.getElementById('ui-chk-runtime').checked = true;
    setWorkspaceMode('home');
    startPlayMode();
  });

  document.getElementById('ui-btn-close').addEventListener('click', () => setWorkspaceMode('home'));
}

// ==================== WORKSPACE MODE & LFS SCRIPT STUDIO ====================
function validateScriptCode(code, lang = 'lfs') {
  if (!code || !code.trim()) return { ok: true };
  try {
    if (lang === 'js') {
      new Function('obj', 'dt', 'time', 'api', code);
    } else {
      compileLFSScript(code);
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

function getScriptTargetObject() {
  if (selectedNode && typeof selectedNode !== 'string') return selectedNode;
  const sel = document.getElementById('sw-node-select');
  const found = sceneObjects.find((o) => o.uuid === sel.value);
  return found || sceneObjects.find((o) => o.name !== 'Ground') || sceneObjects[0] || null;
}

function syncScriptWorkspace() {
  const sel = document.getElementById('sw-node-select');

  sel.innerHTML = '';
  for (const obj of sceneObjects) {
    const opt = document.createElement('option');
    opt.value = obj.uuid;
    const hasScript = obj.userData.script && obj.userData.script.trim();
    opt.textContent = hasScript ? `${obj.name} (${(obj.userData.scriptLang || 'lfs').toUpperCase()})` : obj.name;
    sel.appendChild(opt);
  }

  const target = getScriptTargetObject();
  if (!target) {
    if (scriptEditor) scriptEditor.setValue('', 'lfs');
    return;
  }

  sel.value = target.uuid;
  const lang = target.userData.scriptLang || 'lfs';
  document.getElementById('sw-lang-lfs').classList.toggle('active', lang === 'lfs');
  document.getElementById('sw-lang-js').classList.toggle('active', lang === 'js');
  if (scriptEditor) {
    scriptEditor.setValue(target.userData.script || '', lang);
  }
}

function setWorkspaceMode(mode) {
  activeWorkspaceMode = mode;
  document.querySelectorAll('#workspace-modes button').forEach((x) => {
    x.classList.toggle('active', x.dataset.mode === mode);
  });

  const isScript = mode === 'script';
  const isUI = mode === 'ui';
  document.getElementById('viewport-frame').classList.toggle('hidden', isScript || isUI);
  document.getElementById('script-workspace').classList.toggle('hidden', !isScript);
  document.getElementById('ui-workspace').classList.toggle('hidden', !isUI);

  if (isScript) {
    if (!selectedNode || typeof selectedNode === 'string') {
      const firstEditable = sceneObjects.find((o) => o.name !== 'Ground') || sceneObjects[0];
      if (firstEditable) selectNode(firstEditable);
    }
    syncScriptWorkspace();
  } else if (isUI) {
    uiManager.renderEditorCanvas();
    refreshUILayersList();
    renderProperties();
  } else if (mode === 'model') {
    if (activeDrawer !== 'assets') setDrawer('assets');
    renderProperties();
    setTimeout(handleResize, 30);
  } else {
    renderProperties();
    setTimeout(handleResize, 30);
  }
}

function initScriptStudioUI() {
  scriptEditor = new CodeEditorController({
    textarea: document.getElementById('sw-editor'),
    highlightPre: document.getElementById('sw-highlight'),
    highlightCodeEl: document.getElementById('sw-highlight-code'),
    gutterEl: document.getElementById('sw-gutter'),
    cursorPosEl: document.getElementById('sw-cursor-pos'),
    lineCountEl: document.getElementById('sw-line-count'),
    liveStatusEl: document.getElementById('sw-live-status'),
    errorBoxEl: document.getElementById('sw-error'),
    onValidate: (code, lang) => validateScriptCode(code, lang)
  });

  const tplWrap = document.getElementById('sw-templates');
  tplWrap.innerHTML = '';
  for (const tpl of LFS_TEMPLATES) {
    const btn = document.createElement('button');
    btn.className = 'sw-tpl-btn';
    btn.textContent = tpl.label;
    btn.addEventListener('click', () => {
      const target = getScriptTargetObject();
      if (!target) return;
      target.userData.scriptLang = 'lfs';
      target.userData.script = tpl.code;
      syncScriptWorkspace();
      refreshExplorer();
      renderProperties();
      refreshFilesList();
      document.getElementById('sb-script-status').textContent = 'main.lfs OK';
      logOutput(`Loaded LFS template "${tpl.label}" onto ${target.name}.`);
      showToast(`Loaded "${tpl.label}"`);
    });
    tplWrap.appendChild(btn);
  }

  const csWrap = document.getElementById('sw-cheatsheet');
  csWrap.innerHTML = '';
  for (const [syntax, desc] of LFS_CHEATSHEET) {
    const row = document.createElement('div');
    row.className = 'cs-row';
    row.title = 'Tap to insert snippet into editor';
    row.innerHTML = `<div class="cs-code">${syntax}</div><div class="cs-desc">${desc}</div>`;
    row.addEventListener('click', () => {
      const insert = syntax.includes('...') ? syntax.replace('...', '\n    # code here\n') : syntax;
      scriptEditor.insertAtCursor(insert);
    });
    csWrap.appendChild(row);
  }

  document.getElementById('sw-node-select').addEventListener('change', (e) => {
    const obj = sceneObjects.find((o) => o.uuid === e.target.value);
    if (obj) selectNode(obj);
  });

  const switchLang = (lang) => {
    const target = getScriptTargetObject();
    if (!target) return;
    target.userData.scriptLang = lang;
    document.getElementById('sw-lang-lfs').classList.toggle('active', lang === 'lfs');
    document.getElementById('sw-lang-js').classList.toggle('active', lang === 'js');
    scriptEditor.setLanguage(lang);
    renderProperties();
  };
  document.getElementById('sw-lang-lfs').addEventListener('click', () => switchLang('lfs'));
  document.getElementById('sw-lang-js').addEventListener('click', () => switchLang('js'));

  const saveFromStudio = () => {
    const target = getScriptTargetObject();
    if (!target) return false;
    const code = scriptEditor.getValue();
    const lang = target.userData.scriptLang || 'lfs';
    const res = validateScriptCode(code, lang);
    if (!res.ok) {
      scriptEditor.setError(res.error);
      document.getElementById('sb-script-status').textContent = `${lang.toUpperCase()} ERR`;
      logOutput(`${lang.toUpperCase()} error on ${target.name}: ${res.error}`);
      return false;
    }
    scriptEditor.setError(null);
    target.userData.script = code;
    document.getElementById('sb-script-status').textContent = 'main.lfs OK';
    pushUndoState();
    refreshExplorer();
    renderProperties();
    refreshFilesList();
    logOutput(`Saved ${lang.toUpperCase()} script on ${target.name}.`);
    showToast(`Saved ${target.name}.${lang}`);
    return true;
  };

  document.getElementById('sw-apply').addEventListener('click', saveFromStudio);
  document.getElementById('sw-run').addEventListener('click', () => {
    if (saveFromStudio()) {
      setWorkspaceMode('home');
      startPlayMode();
    }
  });
  document.getElementById('sw-clear').addEventListener('click', () => {
    const target = getScriptTargetObject();
    if (!target) return;
    target.userData.script = '';
    scriptEditor.setValue('', target.userData.scriptLang || 'lfs');
    refreshExplorer();
    renderProperties();
    refreshFilesList();
  });
  document.getElementById('sw-export-lfs').addEventListener('click', () => {
    const target = getScriptTargetObject();
    if (!target) return;
    const code = scriptEditor.getValue() || '';
    const ext = (target.userData.scriptLang || 'lfs') === 'js' ? 'js' : 'lfs';
    downloadBlob(new Blob([code], { type: 'text/plain' }), `${target.name}.${ext}`);
    showToast(`Exported ${target.name}.${ext}`);
  });
  document.getElementById('sw-close').addEventListener('click', () => setWorkspaceMode('home'));
}

// ==================== PLAY MODE ====================
const playController = new PlayModeController({
  scene,
  camera,
  getObjects: () => sceneObjects,
  uiManager,
  audioEngine,
  volumetricPass,
  getWorldGravity: () => worldGravity,
  onToast: showToast,
  onStop: () => stopPlayMode(),
  onLog: logOutput
});

let savedEditorCam = { pos: camera.position.clone(), target: orbit.target.clone() };

function startPlayMode() {
  if (activeWorkspaceMode === 'script' || activeWorkspaceMode === 'ui') {
    setWorkspaceMode('home');
  }
  if (playController.active) {
    if (playController.paused) {
      playController.setPaused(false);
      document.getElementById('btn-pause').classList.remove('active');
      document.getElementById('btn-play').classList.add('active');
    }
    return;
  }
  savedEditorCam.pos.copy(camera.position);
  savedEditorCam.target.copy(orbit.target);
  selectNode(null);
  orbit.enabled = false;
  transformControls.visible = false;
  document.getElementById('left-gizmo-pill').classList.add('hidden');
  document.getElementById('top-right-pill').classList.add('hidden');
  document.getElementById('bottom-action-pill').classList.add('hidden');
  document.getElementById('viewcube-wrap').classList.add('hidden');
  document.getElementById('play-hud').classList.remove('hidden');
  document.getElementById('btn-play').classList.add('active');
  playController.start();
  renderOptimizer.markShadowsDirty();
}

function pausePlayMode() {
  if (!playController.active) return;
  const next = !playController.paused;
  playController.setPaused(next);
  document.getElementById('btn-pause').classList.toggle('active', next);
  document.getElementById('btn-play').classList.toggle('active', !next);
}

function stopPlayMode() {
  if (!playController.active) return;
  playController.stop();
  volumetricEnabled = volumetricPass.enabled;
  syncPostProcessFlags();
  orbit.enabled = true;
  transformControls.visible = true;
  document.getElementById('left-gizmo-pill').classList.remove('hidden');
  document.getElementById('top-right-pill').classList.remove('hidden');
  document.getElementById('bottom-action-pill').classList.remove('hidden');
  document.getElementById('viewcube-wrap').classList.remove('hidden');
  document.getElementById('play-hud').classList.add('hidden');
  document.getElementById('btn-play').classList.remove('active');
  document.getElementById('btn-pause').classList.remove('active');
  camera.position.copy(savedEditorCam.pos);
  orbit.target.copy(savedEditorCam.target);
  orbit.update();
  refreshExplorer();
  renderProperties();
  renderOptimizer.markShadowsDirty();
}

// ==================== WORLD & QUALITY ====================
function applyWorldPreset(key) {
  const p = SKY_PRESETS[key] || SKY_PRESETS.studioDaylight;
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

  bloomEnabled = !!p.bloomDefault;
  bloomPass.strength = p.bloomStrength;
  bloomPass.threshold = p.bloomThreshold;

  volumetricPass.applyWorldPreset(key);
  syncPostProcessFlags();
  renderOptimizer.markShadowsDirty();
}

function applyQualityLevel(idx) {
  qualityIndex = idx % QUALITY_LEVELS.length;
  const q = QUALITY_LEVELS[qualityIndex];
  renderOptimizer.setTargetDpr(q.dpr);
  renderer.shadowMap.enabled = q.shadows;
  sunLight.castShadow = q.shadows;
  volumetricPass.setQuality(q.volQuality);
  if (qualityIndex === 0) {
    volumetricEnabled = false;
    syncPostProcessFlags();
  }
  if (sunLight.shadow.mapSize.x !== q.shadowSize) {
    sunLight.shadow.mapSize.set(q.shadowSize, q.shadowSize);
    if (sunLight.shadow.map) {
      sunLight.shadow.map.dispose();
      sunLight.shadow.map = null;
    }
  }
  renderOptimizer.markShadowsDirty();
  handleResize();
  logOutput(`Graphics quality set to ${q.label} (Volumetric: ${q.volQuality}).`);
}

// ==================== OBJECT FACTORY & MODEL IMPORTING ====================
const FX_KIND_MAP = {
  fxFire: 'fire',
  fxSmoke: 'smoke',
  fxSparks: 'sparks',
  fxRain: 'rain',
  fxSnow: 'snow',
  fxPortal: 'portal'
};

function createGeometry(kind) {
  switch (kind) {
    case 'sphere':
    case 'bouncyBall':
      return new THREE.SphereGeometry(0.65, 32, 22);
    case 'cylinder':
    case 'barrel':
      return new THREE.CylinderGeometry(0.58, 0.58, 1.35, 28);
    case 'cone': return new THREE.ConeGeometry(0.8, 1.6, 32);
    case 'torus': return new THREE.TorusGeometry(0.85, 0.25, 22, 48);
    case 'capsule': return new THREE.CapsuleGeometry(0.5, 0.75, 12, 24);
    case 'plane': return new THREE.BoxGeometry(28, 0.3, 28);
    case 'ramp': return new THREE.BoxGeometry(4.5, 0.28, 7.5);
    case 'domino': return new THREE.BoxGeometry(1.1, 2.2, 0.28);
    case 'box':
    default:
      return new THREE.BoxGeometry(1.4, 1.4, 1.4);
  }
}

function setGroupMaterial(obj, mat) {
  if (obj.isMesh) {
    obj.material = mat;
  } else {
    obj.traverse((c) => {
      if (c.isMesh) c.material = mat;
    });
  }
}

function applyMaterialProps(obj, opts = {}) {
  if (obj.userData.isEmitter || obj.userData.isMultiMaterialPrefab) return;
  if (obj.userData.isImported) {
    updateImportedMaterialProps(obj, opts);
    return;
  }
  const mat = obj.userData.originalMaterial;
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
    mat.thickness = 0.7;
    mat.transparent = mat.transmission > 0.01;
  }

  const texId = opts.texture !== undefined ? opts.texture : (obj.userData.textureId || 'none');
  const rep = opts.uvRepeat !== undefined ? Number(opts.uvRepeat) : (obj.userData.uvRepeat || 2);
  obj.userData.textureId = texId;
  obj.userData.uvRepeat = rep;

  const texSet = getProceduralTextureSet(texId, rep);
  if (texSet) {
    mat.map = texSet.map;
    mat.bumpMap = texSet.bumpMap;
    mat.bumpScale = 0.025;
    mat.roughnessMap = texSet.roughnessMap || null;
  } else {
    mat.map = null;
    mat.bumpMap = null;
    mat.roughnessMap = null;
  }
  mat.envMapIntensity = envIntensity;
  mat.needsUpdate = true;
}

function applyShadingToObj(obj) {
  if (obj.userData.isEmitter) return;
  if (obj.userData.isImported || obj.userData.isMultiMaterialPrefab) {
    obj.traverse((c) => {
      if (!c.isMesh) return;
      if (shadingMode === 'rendered') {
        if (c.userData._activeMat) c.material = c.userData._activeMat;
        else if (c.userData._origMat) c.material = c.userData._origMat;
      } else {
        if (!c.userData._activeMat || (c.material !== solidMat && c.material !== wireMat && c.material !== normalMat)) {
          c.userData._activeMat = c.material;
        }
        if (shadingMode === 'solid') c.material = solidMat;
        else if (shadingMode === 'wireframe') c.material = wireMat;
        else if (shadingMode === 'normals') c.material = normalMat;
      }
    });
    return;
  }
  if (!obj.userData.originalMaterial) return;
  if (shadingMode === 'rendered') setGroupMaterial(obj, obj.userData.originalMaterial);
  else if (shadingMode === 'solid') setGroupMaterial(obj, solidMat);
  else if (shadingMode === 'wireframe') setGroupMaterial(obj, wireMat);
  else if (shadingMode === 'normals') setGroupMaterial(obj, normalMat);
}

function setupModelAnimations(obj, clips) {
  if (!clips || !clips.length) return;
  const mixer = new THREE.AnimationMixer(obj);
  const action = mixer.clipAction(clips[0]);
  action.play();
  animationMixers.set(obj.uuid, { mixer, action, playing: true, clipIdx: 0, clips });
}

function addObject(kind, overrides = {}, recordUndo = true) {
  let obj;
  let role = overrides.role || 'static';
  const scriptLang = overrides.scriptLang || 'lfs';

  if (kind === 'emitter' || FX_KIND_MAP[kind]) {
    const presetKey = FX_KIND_MAP[kind] || overrides.emitter?.preset || overrides.preset || 'fire';
    const defaultLabel = PARTICLE_PRESETS[presetKey]?.label.replace(/\s+/g, '') || 'Particle';
    obj = createParticleEmitterNode(presetKey, {
      ...overrides,
      name: overrides.name || `${defaultLabel}FX_${objectCounter++}`
    });
    if (overrides.scale) obj.scale.set(...overrides.scale);
    if (overrides.pos) {
      obj.position.set(...overrides.pos);
    } else {
      const defaultY = (presetKey === 'rain' || presetKey === 'snow') ? 9.5 : 0.6;
      obj.position.set(0, defaultY, 0);
    }
    if (overrides.rot) obj.rotation.set(...overrides.rot);
  } else if (kind === 'foyer') {
    obj = createModernFoyerGroup();
    obj.name = overrides.name || 'modern_house_foyer';
    if (overrides.pos) obj.position.set(...overrides.pos);
    if (overrides.rot) obj.rotation.set(...overrides.rot);
    if (overrides.scale) obj.scale.set(...overrides.scale);
    obj.userData = {
      kind: 'foyer',
      isMultiMaterialPrefab: true,
      role: 'trigger',
      keyframes: overrides.keyframes || [],
      script: overrides.script || '',
      scriptLang
    };
    applyShadingToObj(obj);
  } else if (kind === 'imported') {
    const inst = instantiateImportedAsset(overrides.importId, overrides.name);
    if (inst) {
      obj = inst.object;
      obj.userData = {
        kind: 'imported',
        isImported: true,
        importId: inst.entry.importId,
        sourceFile: inst.entry.sourceFile,
        format: inst.entry.format,
        meshCount: inst.entry.meshCount,
        triCount: inst.entry.triCount,
        clips: inst.entry.animations || [],
        role,
        mass: overrides.mass ?? 3.0,
        restitution: overrides.restitution ?? 0.2,
        friction: overrides.friction ?? 0.5,
        damping: overrides.damping ?? 0.08,
        lockRotation: !!overrides.lockRotation,
        colliderShape: overrides.colliderShape || 'auto',
        jumpForce: overrides.jumpForce ?? 17.5,
        moveAxis: overrides.moveAxis || 'x',
        moveDistance: overrides.moveDistance ?? 4,
        moveSpeed: overrides.moveSpeed ?? 1.4,
        spinSpeed: overrides.spinSpeed ?? 0,
        keyframes: overrides.keyframes || [],
        script: overrides.script || '',
        scriptLang
      };
      if (inst.entry.animations?.length) {
        setupModelAnimations(obj, inst.entry.animations);
      }
    } else {
      const phMat = new THREE.MeshBasicMaterial({ color: '#f59e0b', wireframe: true });
      obj = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.5, 1.5), phMat);
      obj.name = overrides.name || `Missing_${overrides.sourceFile || 'Model'}`;
      obj.userData = {
        kind: 'imported',
        isImported: true,
        importId: overrides.importId,
        sourceFile: overrides.sourceFile || 'unknown',
        format: overrides.format || '3D',
        missingSource: true,
        role,
        keyframes: overrides.keyframes || [],
        script: overrides.script || '',
        scriptLang
      };
      logOutput(`Re-import "${overrides.sourceFile}" to restore external mesh data.`);
    }

    if (overrides.scale) obj.scale.set(...overrides.scale);
    if (overrides.pos) obj.position.set(...overrides.pos);
    else obj.position.set(0, 0, 0);
    if (overrides.rot) obj.rotation.set(...overrides.rot);

    applyShadingToObj(obj);
  } else if (kind === 'pointLight') {
    const light = new THREE.PointLight(
      overrides.color || '#ffd6a1',
      overrides.intensity ?? 18,
      overrides.distance ?? 18,
      overrides.decay ?? 1.8
    );
    light.castShadow = !!overrides.castShadow;
    light.shadow.mapSize.set(512, 512);
    light.shadow.bias = -0.001;
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 12, 12),
      new THREE.MeshBasicMaterial({ color: overrides.color || '#ffd6a1' })
    );
    bulb.userData.isLightHelper = true;
    light.add(bulb);
    light.position.set(...(overrides.pos || [0, 3.2, 0]));
    light.name = overrides.name || `PointLight_${objectCounter++}`;
    light.userData = {
      kind: 'pointLight',
      role: 'static',
      bulbMesh: bulb,
      volumetricIntensity: overrides.volumetricIntensity ?? 1.0,
      keyframes: overrides.keyframes || [],
      script: overrides.script || '',
      scriptLang
    };
    obj = light;
  } else if (kind === 'spotLight') {
    const light = new THREE.SpotLight(
      overrides.color || '#ffe1b5',
      overrides.intensity ?? 42,
      overrides.distance ?? 24,
      overrides.angle ?? Math.PI / 3.4,
      overrides.penumbra ?? 0.65,
      overrides.decay ?? 1.6
    );
    light.castShadow = overrides.castShadow !== false;
    light.shadow.mapSize.set(1024, 1024);
    light.shadow.bias = -0.0005;
    light.shadow.normalBias = 0.02;
    light.target.position.set(0, -4, 0);
    light.add(light.target);

    const coneHelper = new THREE.Mesh(
      new THREE.ConeGeometry(0.2, 0.36, 12),
      new THREE.MeshBasicMaterial({ color: overrides.color || '#ffe1b5', wireframe: true })
    );
    coneHelper.position.y = -0.18;
    coneHelper.userData.isLightHelper = true;
    light.add(coneHelper);

    light.position.set(...(overrides.pos || [0, 4.2, 0]));
    if (overrides.rot) light.rotation.set(...overrides.rot);
    light.name = overrides.name || `SpotLight_${objectCounter++}`;
    light.userData = {
      kind: 'spotLight',
      role: 'static',
      bulbMesh: coneHelper,
      volumetricIntensity: overrides.volumetricIntensity ?? 1.25,
      keyframes: overrides.keyframes || [],
      script: overrides.script || '',
      scriptLang
    };
    obj = light;
  } else {
    const matOpts = {
      color: '#9ca3af',
      metalness: 0.06,
      roughness: 0.76,
      clearcoat: 0.0,
      emissive: '#000000',
      emissiveIntensity: 0,
      transmission: 0,
      texture: 'none',
      uvRepeat: 2
    };

    let defaultMass = 2.5;
    let defaultRest = 0.22;
    let defaultFric = 0.48;
    let defaultDamp = 0.06;
    let defaultRot = null;

    if (kind === 'jumppad') {
      role = 'jumppad';
      Object.assign(matOpts, { color: '#3b82f6', emissive: '#2563eb', emissiveIntensity: 0.9, roughness: 0.25 });
    } else if (kind === 'coin') {
      role = 'coin';
      Object.assign(matOpts, { color: '#eab308', metalness: 0.92, roughness: 0.18 });
    } else if (kind === 'movingPlatform') {
      role = 'moving';
      Object.assign(matOpts, { color: '#64748b', metalness: 0.3, roughness: 0.45 });
    } else if (kind === 'crate') {
      role = overrides.role || 'dynamic';
      defaultMass = 3.0;
      defaultRest = 0.18;
      defaultFric = 0.55;
      Object.assign(matOpts, { color: '#b48358', roughness: 0.72, texture: 'wood', uvRepeat: 1 });
    } else if (kind === 'bouncyBall') {
      role = overrides.role || 'dynamic';
      defaultMass = 1.4;
      defaultRest = 0.88;
      defaultFric = 0.25;
      defaultDamp = 0.02;
      Object.assign(matOpts, { color: '#38bdf8', metalness: 0.15, roughness: 0.2, clearcoat: 0.85 });
    } else if (kind === 'barrel') {
      role = overrides.role || 'dynamic';
      defaultMass = 4.2;
      defaultRest = 0.25;
      defaultFric = 0.42;
      Object.assign(matOpts, { color: '#dc2626', metalness: 0.65, roughness: 0.35, texture: 'metal', uvRepeat: 1 });
    } else if (kind === 'domino') {
      role = overrides.role || 'dynamic';
      defaultMass = 1.8;
      defaultRest = 0.15;
      defaultFric = 0.5;
      Object.assign(matOpts, { color: '#e2e8f0', metalness: 0.08, roughness: 0.38, clearcoat: 0.3 });
    } else if (kind === 'ramp') {
      role = overrides.role || 'static';
      defaultFric = 0.25;
      defaultRot = [0.3, 0, 0];
      Object.assign(matOpts, { color: '#64748b', metalness: 0.35, roughness: 0.42, texture: 'grid', uvRepeat: 2 });
    }

    Object.assign(matOpts, overrides.material || {});
    const mat = new THREE.MeshPhysicalMaterial({
      color: matOpts.color,
      metalness: matOpts.metalness,
      roughness: matOpts.roughness,
      clearcoat: matOpts.clearcoat,
      emissive: matOpts.emissive,
      emissiveIntensity: matOpts.emissiveIntensity,
      envMapIntensity: envIntensity
    });

    if (kind === 'deck') {
      obj = createBackyardDeckGroup(mat);
      obj.name = overrides.name || `american_backyard_deck`;
    } else if (kind === 'firepit') {
      obj = createFirePitGroup(mat);
      obj.name = overrides.name || `stone_fire_pit`;
    } else if (kind === 'chair') {
      obj = createAdirondackChairGroup(mat);
      obj.name = overrides.name || `adirondack_chair_${objectCounter++}`;
    } else {
      const geomKind = kind === 'jumppad' ? 'cylinder' : kind === 'coin' ? 'torus' : (kind === 'movingPlatform' || kind === 'crate') ? 'box' : kind;
      const mesh = new THREE.Mesh(createGeometry(geomKind), mat);
      mesh.castShadow = overrides.castShadow !== false;
      mesh.receiveShadow = overrides.receiveShadow !== false;
      mesh.name = overrides.name || `${kind.charAt(0).toUpperCase() + kind.slice(1)}_${objectCounter++}`;
      if (kind === 'jumppad') mesh.scale.set(1.3, 0.18, 1.3);
      else if (kind === 'coin') mesh.scale.set(0.45, 0.45, 0.45);
      else if (kind === 'movingPlatform') mesh.scale.set(2.2, 0.24, 1.6);
      else if (kind === 'crate') mesh.scale.set(0.85, 0.85, 0.85);
      obj = mesh;
    }

    if (overrides.scale) obj.scale.set(...overrides.scale);
    if (overrides.pos) {
      obj.position.set(...overrides.pos);
    } else {
      const yPos =
        kind === 'plane' ? -0.15
          : (kind === 'deck' || kind === 'firepit' || kind === 'chair') ? 0
            : kind === 'bouncyBall' ? 3.5
              : kind === 'domino' ? 1.15
                : kind === 'ramp' ? 1.1
                  : 1.0;
      obj.position.set(0, yPos, 0);
    }
    if (overrides.rot) obj.rotation.set(...overrides.rot);
    else if (defaultRot) obj.rotation.set(...defaultRot);

    obj.userData = {
      kind,
      role,
      originalMaterial: mat,
      textureId: matOpts.texture,
      uvRepeat: matOpts.uvRepeat,
      mass: overrides.mass ?? defaultMass,
      restitution: overrides.restitution ?? defaultRest,
      friction: overrides.friction ?? defaultFric,
      damping: overrides.damping ?? defaultDamp,
      lockRotation: !!overrides.lockRotation,
      colliderShape: overrides.colliderShape || 'auto',
      jumpForce: overrides.jumpForce ?? 17.5,
      moveAxis: overrides.moveAxis || 'x',
      moveDistance: overrides.moveDistance ?? 4,
      moveSpeed: overrides.moveSpeed ?? 1.4,
      spinSpeed: overrides.spinSpeed ?? 0,
      keyframes: overrides.keyframes || [],
      script: overrides.script || '',
      scriptLang
    };
    applyMaterialProps(obj, matOpts);
    applyShadingToObj(obj);
  }

  scene.add(obj);
  sceneObjects.push(obj);
  renderOptimizer.markShadowsDirty();
  if (recordUndo) pushUndoState();
  refreshExplorer();
  updateStatusBar();
  return obj;
}

async function handleModelImport(fileList) {
  try {
    showToast('Importing 3D model...');
    const entries = await importModelFiles(fileList);
    let lastAdded = null;
    for (const entry of entries) {
      const obj = addObject('imported', {
        importId: entry.importId,
        sourceFile: entry.sourceFile,
        format: entry.format,
        name: entry.baseName,
        pos: [0, 0, 0]
      }, true);
      lastAdded = obj;
      const animNote = entry.animations.length ? `, ${entry.animations.length} anim(s)` : '';
      logOutput(`Imported ${entry.sourceFile} (${entry.format}, ${entry.meshCount} mesh, ${entry.triCount.toLocaleString()} tris${animNote}).`);
    }
    if (lastAdded) {
      selectNode(lastAdded);
      focusOnObject(lastAdded);
      populateAssetsShelf();
      refreshFilesList();
      hapticImpact('medium');
      showToast(`Imported ${lastAdded.name}`);
    }
  } catch (err) {
    logOutput(`Import failed: ${err.message}`);
    showToast(`Import failed: ${err.message}`);
  }
}

function triggerModelFilePicker() {
  closePopovers();
  document.getElementById('model-import-input').click();
}

// ==================== SHOWCASE SCENES ====================
function buildPhysicsPlayground() {
  clearScene();
  applyWorldPreset('goldenHour');
  worldGravity = -12.5;
  renderer.toneMappingExposure = 1.08;
  volumetricEnabled = true;
  syncPostProcessFlags();

  // Wide Prototype Floor
  addObject('plane', {
    name: 'Ground',
    pos: [0, -0.15, 0],
    scale: [1.6, 1, 1.6],
    castShadow: false,
    friction: 0.55,
    restitution: 0.25,
    material: { color: '#94a3b8', metalness: 0.08, roughness: 0.72, texture: 'grid', uvRepeat: 6 }
  }, false);

  // Stackable 6-Crate Pyramid (center)
  const pyramidCoords = [
    [-1.25, 0.65, -1.5], [0, 0.65, -1.5], [1.25, 0.65, -1.5],
    [-0.62, 1.88, -1.5], [0.62, 1.88, -1.5],
    [0, 3.12, -1.5]
  ];
  pyramidCoords.forEach(([x, y, z], idx) => {
    addObject('crate', {
      name: `Crate_${idx + 1}`,
      pos: [x, y, z],
      role: 'dynamic',
      mass: 2.2,
      restitution: 0.2,
      friction: 0.55
    }, false);
  });

  // Explosive Red Barrel right in front of the crate pyramid!
  addObject('barrel', {
    name: 'ExplosionBarrel',
    pos: [0, 0.72, 1.6],
    role: 'dynamic',
    mass: 3.5,
    scriptLang: 'lfs',
    script: `# Touch to trigger a real 3D physics blast!
on update
    pulse = 0.5 + sin(time * 6.0) * 0.45
    glow pulse, "#ef4444"
end

on touch
    explode 16, 22
    play_sound "explosion"
    burst "#f97316", 28
    add_score 50
    say "BOOM! Crates launched!"
    hide
end`
  }, false);

  // Tilted Ramp + Rolling Chrome/Gold Physics Spheres on the right
  addObject('ramp', {
    name: 'MarbleRamp',
    pos: [5.6, 1.25, -2.5],
    rot: [0.34, 0, 0],
    role: 'static',
    friction: 0.12
  }, false);

  addObject('bouncyBall', {
    name: 'ChromeBall',
    pos: [5.0, 3.6, -4.5],
    mass: 2.8,
    restitution: 0.78,
    material: { color: '#e2e8f0', metalness: 1.0, roughness: 0.08, clearcoat: 0.8 }
  }, false);

  addObject('bouncyBall', {
    name: 'GoldBall',
    pos: [6.2, 4.1, -5.0],
    mass: 3.2,
    restitution: 0.85,
    material: { color: '#fbbf24', metalness: 0.95, roughness: 0.16, clearcoat: 0.5 }
  }, false);

  // 6-Piece Domino Chain on the left
  for (let i = 0; i < 6; i++) {
    addObject('domino', {
      name: `Domino_${i + 1}`,
      pos: [-4.8, 1.12, 3.2 - i * 1.28],
      role: 'dynamic',
      mass: 1.6,
      friction: 0.45,
      material: { color: i % 2 === 0 ? '#f8fafc' : '#38bdf8', roughness: 0.35, clearcoat: 0.35 }
    }, false);
  }

  // Bouncy Neon Balls near spawn to kick around
  addObject('bouncyBall', {
    name: 'BouncyOrb_1',
    pos: [-1.8, 2.8, 4.2],
    mass: 1.2,
    restitution: 0.9,
    material: { color: '#22d3ee', emissive: '#06b6d4', emissiveIntensity: 0.4, roughness: 0.18, clearcoat: 0.9 }
  }, false);

  addObject('bouncyBall', {
    name: 'BouncyOrb_2',
    pos: [2.0, 3.4, 4.5],
    mass: 1.2,
    restitution: 0.9,
    material: { color: '#f472b6', emissive: '#ec4899', emissiveIntensity: 0.4, roughness: 0.18, clearcoat: 0.9 }
  }, false);

  // Interactive Zero-Gravity Switch Pillar
  addObject('capsule', {
    name: 'ZeroG_Switch',
    pos: [4.6, 1.25, 4.2],
    role: 'trigger',
    material: { color: '#a855f7', emissive: '#9333ea', emissiveIntensity: 1.3, roughness: 0.25 },
    scriptLang: 'lfs',
    script: `# Toggles Zero Gravity on touch!
on start
    zero_g = false
end

on update
    spin 1.4
    float 0.25, 2.2
end

on touch
    zero_g = not zero_g
    if zero_g
        set_gravity 0
        explode 20, 6
        play_sound "chime"
        say "ZERO GRAVITY ON!"
    else
        set_gravity -12.5
        play_sound "click"
        say "NORMAL GRAVITY RESTORED!"
    end
end`
  }, false);

  camera.position.set(10.5, 7.6, 13.5);
  orbit.target.set(0, 1.4, -0.5);
  orbit.update();

  renderOptimizer.markShadowsDirty();
  pushUndoState();
  selectNode(null);
  showToast('Loaded Physics Playground — tap ▶ Play to test!');
  logOutput('Loaded Physics Playground (stackable crates, domino chain, ramp, bouncy balls, ExplosionBarrel & Zero-G switch).');
}

function buildModernFoyerShowcase() {
  clearScene();
  applyWorldPreset('warmInterior');
  renderer.toneMappingExposure = 1.12;
  envIntensity = 0.65;
  volumetricEnabled = true;
  syncPostProcessFlags();

  addObject('foyer', { name: 'modern_house_foyer', pos: [0, 0, 0] }, false);

  addObject('spotLight', {
    name: 'ChandelierSpot',
    pos: [-0.5, 3.0, -0.5],
    color: '#ffddb0',
    intensity: 34,
    distance: 15,
    angle: Math.PI / 2.2,
    penumbra: 0.78,
    decay: 1.5,
    castShadow: true,
    volumetricIntensity: 1.35
  }, false);

  addObject('pointLight', {
    name: 'ConsoleLampLight',
    pos: [-3.4, 1.65, 2.35],
    color: '#ffcf91',
    intensity: 13,
    distance: 9,
    decay: 1.8,
    castShadow: false,
    volumetricIntensity: 1.1
  }, false);

  addObject('pointLight', {
    name: 'LivingRoomLamp',
    pos: [4.0, 1.5, -3.2],
    color: '#ffd49b',
    intensity: 16,
    distance: 11,
    decay: 1.7,
    castShadow: false,
    volumetricIntensity: 1.15
  }, false);

  addObject('pointLight', {
    name: 'CeilingBounceFill',
    pos: [-0.4, 3.1, 1.8],
    color: '#ffebd0',
    intensity: 8,
    distance: 14,
    decay: 1.5,
    castShadow: false,
    volumetricIntensity: 0.45
  }, false);

  camera.position.set(0.15, 1.78, 5.1);
  orbit.target.set(-0.35, 1.65, -2.5);
  orbit.update();

  renderOptimizer.markShadowsDirty();
  pushUndoState();
  selectNode(null);
  showToast('Loaded Modern House Foyer + Volumetric Light Rays');
  logOutput('Loaded Modern House Foyer with Volumetric Fog, Chandelier SpotLight Shafts & Static Shadow Caching.');
}

function buildBackyardShowcase() {
  clearScene();
  applyWorldPreset('studioDaylight');
  worldGravity = -12.5;
  renderer.toneMappingExposure = 1.05;
  volumetricEnabled = true;
  syncPostProcessFlags();

  addObject('plane', {
    name: 'Ground',
    pos: [0, -0.15, 0],
    scale: [1.6, 1, 1.6],
    castShadow: false,
    material: { color: '#adb3bc', metalness: 0.0, roughness: 0.94 }
  }, false);

  addObject('deck', {
    name: 'american_backyard_deck',
    pos: [-1.2, 0, -2.0],
    rot: [0, 0.12, 0],
    material: { color: '#9ea5af', metalness: 0.05, roughness: 0.78 }
  }, false);

  addObject('firepit', {
    name: 'stone_fire_pit',
    pos: [2.2, 0, 3.8],
    material: { color: '#989fa9', metalness: 0.04, roughness: 0.85 },
    scriptLang: 'lfs',
    script: `# Starter LFS Script — flares CampfireFX, chimes & awards score on approach!
on start
    lit = false
end

on update
    if player_dist below 4.5
        ember = 0.55 + sin(time * 5.0) * 0.25
        glow ember, "#f97316"
        fx_rate "CampfireFX", 145
        if not lit
            lit = true
            play_sound "chime"
            add_score 25
            say "Campfire roaring! +25 score (Total: {score})"
            burst "#f97316", 14
        end
    else
        glow 0.0
        fx_rate "CampfireFX", 65
        lit = false
    end
end`
  }, false);

  addObject('fxFire', {
    name: 'CampfireFX',
    pos: [2.2, 0.32, 3.8],
    emitter: { rate: 65, spread: 0.42, size: 1.1 }
  }, false);

  addObject('chair', {
    name: 'adirondack_chair_1',
    pos: [4.2, 0, 2.2],
    rot: [0, -0.78, 0],
    material: { color: '#a3aab4', metalness: 0.04, roughness: 0.78 }
  }, false);

  addObject('chair', {
    name: 'adirondack_chair_2',
    pos: [0.4, 0, 5.6],
    rot: [0, 2.32, 0],
    material: { color: '#a3aab4', metalness: 0.04, roughness: 0.78 }
  }, false);

  camera.position.set(11.8, 9.4, 13.6);
  orbit.target.set(0.6, 1.1, 0.8);
  orbit.update();

  renderOptimizer.markShadowsDirty();
  pushUndoState();
  selectNode(null);
  logOutput('Loaded Backyard Deck studio scene with Rigid-Body Physics, Volumetric Fog & Sunrays.');
}

function buildEmptyFloor() {
  clearScene();
  applyWorldPreset('studioDaylight');
  addObject('plane', {
    name: 'Ground',
    pos: [0, -0.15, 0],
    scale: [1.5, 1, 1.5],
    castShadow: false,
    material: { color: '#adb3bc', metalness: 0.0, roughness: 0.92 }
  }, false);
  addObject('box', { name: 'Cube', pos: [0, 0.7, 0] }, false);
  renderOptimizer.markShadowsDirty();
  pushUndoState();
  selectNode(sceneObjects[1]);
  logOutput('Created empty studio scene.');
}

// ==================== SELECTION, UNDO/REDO, SERIALIZATION ====================
function focusOnObject(obj) {
  if (obj && typeof obj !== 'string') {
    if (obj.userData.isEmitter || obj.isLight) {
      orbit.target.copy(obj.position);
      camera.position.copy(obj.position).add(new THREE.Vector3(4.5, 3.0, 4.5));
    } else {
      const box = new THREE.Box3().setFromObject(obj);
      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3()).length() || 3;
      orbit.target.copy(center);
      camera.position.copy(center).add(new THREE.Vector3(size * 0.9, size * 0.7, size * 0.9));
    }
  } else {
    orbit.target.set(0.6, 1.1, 0.8);
    camera.position.set(11.8, 9.4, 13.6);
  }
  orbit.update();
}

function updateSelectionBoxTarget(node) {
  if (!node || typeof node === 'string') {
    selectionBox.visible = false;
    return;
  }
  const target = node.userData.isEmitter && node.userData._emitterRuntime?.gizmoMesh
    ? node.userData._emitterRuntime.gizmoMesh
    : node.isLight && node.userData.bulbMesh
      ? node.userData.bulbMesh
      : node;
  selectionBox.setFromObject(target);
  selectionBox.visible = true;
}

function selectNode(node) {
  const multi = document.getElementById('chk-multi').checked;
  if (!node) {
    selectedNode = null;
    selectedSet.clear();
  } else if (typeof node === 'string') {
    selectedNode = node;
    selectedSet.clear();
  } else {
    if (multi) {
      if (selectedSet.has(node)) selectedSet.delete(node);
      else selectedSet.add(node);
      selectedNode = selectedSet.size ? Array.from(selectedSet).pop() : null;
    } else {
      selectedSet.clear();
      selectedSet.add(node);
      selectedNode = node;
    }
  }

  if (selectedNode && typeof selectedNode !== 'string' && !playController.active) {
    transformControls.attach(selectedNode);
    transformControls.visible = activeTool !== 'select';
    updateSelectionBoxTarget(selectedNode);
  } else {
    transformControls.detach();
    selectionBox.visible = false;
  }

  refreshExplorer();
  renderProperties();
  renderTimelineMarkers();
  if (activeWorkspaceMode === 'script') syncScriptWorkspace();
  updateStatusBar();
}

function deleteSelected() {
  if (activeWorkspaceMode === 'ui') {
    uiManager.deleteSelected();
    return;
  }
  const targets = selectedSet.size ? Array.from(selectedSet) : (selectedNode && typeof selectedNode !== 'string' ? [selectedNode] : []);
  if (!targets.length) return showToast('Select a node first');
  selectNode(null);
  for (const obj of targets) {
    animationMixers.delete(obj.uuid);
    if (obj.userData.isEmitter) disposeEmitter(obj);
    const idx = sceneObjects.indexOf(obj);
    if (idx >= 0) sceneObjects.splice(idx, 1);
    scene.remove(obj);
  }
  renderOptimizer.markShadowsDirty();
  pushUndoState();
  refreshExplorer();
  renderProperties();
  refreshFilesList();
  updateStatusBar();
  hapticImpact('light');
  logOutput(`Deleted ${targets.length} node(s).`);
}

function duplicateSelected() {
  if (activeWorkspaceMode === 'ui') {
    uiManager.duplicateSelected();
    return;
  }
  if (!selectedNode || typeof selectedNode === 'string') return showToast('Select a 3D node to duplicate');
  const data = serializeObject(selectedNode);
  data.name = `${data.name}_copy`;
  data.pos = [data.pos[0] + 1.6, data.pos[1], data.pos[2]];
  const copy = addObject(data.kind, data, true);
  selectNode(copy);
  hapticImpact('light');
  logOutput(`Duplicated ${copy.name}.`);
}

function serializeObject(obj) {
  const base = {
    name: obj.name,
    kind: obj.userData.kind || 'box',
    role: obj.userData.role || 'static',
    pos: obj.position.toArray(),
    rot: [obj.rotation.x, obj.rotation.y, obj.rotation.z],
    scale: obj.scale.toArray(),
    mass: obj.userData.mass,
    restitution: obj.userData.restitution,
    friction: obj.userData.friction,
    damping: obj.userData.damping,
    lockRotation: obj.userData.lockRotation,
    colliderShape: obj.userData.colliderShape,
    jumpForce: obj.userData.jumpForce,
    moveAxis: obj.userData.moveAxis,
    moveDistance: obj.userData.moveDistance,
    moveSpeed: obj.userData.moveSpeed,
    spinSpeed: obj.userData.spinSpeed,
    keyframes: JSON.parse(JSON.stringify(obj.userData.keyframes || [])),
    script: obj.userData.script || '',
    scriptLang: obj.userData.scriptLang || 'lfs'
  };
  if (obj.userData.isEmitter) {
    base.kind = 'emitter';
    base.emitter = JSON.parse(JSON.stringify(obj.userData.emitter));
  } else if (obj.userData.isImported) {
    base.importId = obj.userData.importId;
    base.sourceFile = obj.userData.sourceFile;
    base.format = obj.userData.format;
  } else if (obj.isPointLight) {
    base.color = `#${obj.color.getHexString()}`;
    base.intensity = obj.intensity;
    base.distance = obj.distance;
    base.decay = obj.decay;
    base.castShadow = obj.castShadow;
    base.volumetricIntensity = obj.userData.volumetricIntensity ?? 1.0;
  } else if (obj.isSpotLight) {
    base.color = `#${obj.color.getHexString()}`;
    base.intensity = obj.intensity;
    base.distance = obj.distance;
    base.angle = obj.angle;
    base.penumbra = obj.penumbra;
    base.decay = obj.decay;
    base.castShadow = obj.castShadow;
    base.volumetricIntensity = obj.userData.volumetricIntensity ?? 1.25;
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
      texture: obj.userData.textureId || 'none',
      uvRepeat: obj.userData.uvRepeat || 2
    };
  }
  return base;
}

function serializeScene() {
  return {
    version: 8,
    worldPreset: worldPresetKey,
    worldGravity,
    volumetric: {
      enabled: volumetricEnabled,
      qualityKey: volumetricPass.qualityKey,
      settings: { ...volumetricPass.settings }
    },
    ui: uiManager.serialize(),
    objects: sceneObjects.map(serializeObject)
  };
}

function clearScene() {
  selectNode(null);
  animationMixers.clear();
  while (sceneObjects.length) {
    const o = sceneObjects.pop();
    if (o.userData.isEmitter) disposeEmitter(o);
    scene.remove(o);
  }
  objectCounter = 1;
}

function loadSceneData(data, recordUndo = true) {
  clearScene();
  if (data.worldPreset) applyWorldPreset(data.worldPreset);
  if (data.worldGravity !== undefined) worldGravity = Number(data.worldGravity);
  if (data.volumetric) {
    volumetricEnabled = data.volumetric.enabled !== false;
    if (data.volumetric.qualityKey) volumetricPass.setQuality(data.volumetric.qualityKey);
    if (data.volumetric.settings) Object.assign(volumetricPass.settings, data.volumetric.settings);
    syncPostProcessFlags();
  }
  if (data.ui) uiManager.deserialize(data.ui);
  for (const item of data.objects || []) addObject(item.kind, item, false);
  renderOptimizer.markShadowsDirty();
  if (recordUndo) pushUndoState();
  refreshExplorer();
  refreshUILayersList();
  renderProperties();
  refreshFilesList();
  updateStatusBar();
}

function pushUndoState() {
  undoStack.push(JSON.stringify(serializeScene()));
  if (undoStack.length > 35) undoStack.shift();
  redoStack.length = 0;
}

function undo() {
  if (undoStack.length <= 1) return showToast('Nothing to undo');
  redoStack.push(undoStack.pop());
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

// ==================== BUILD STANDALONE HTML GAME MODAL ====================
function openBuildGameModal() {
  closePopovers();
  const modal = document.getElementById('build-game-modal');
  const scriptsCount = sceneObjects.filter((o) => o.userData.script && o.userData.script.trim()).length;
  const emittersCount = sceneObjects.filter((o) => o.userData.isEmitter).length;
  const hudCount = uiManager.elements.length;
  const modelsCount = getImportedAssetsList().length;
  const audioCount = audioEngine.getCustomSoundsList().length;

  document.getElementById('bg-summary').innerHTML = `
    <span>Package</span>
    <strong>${sceneObjects.length} nodes • ${scriptsCount} scripts • ${emittersCount} VFX • ${hudCount} HUD${modelsCount ? ` • ${modelsCount} 3D` : ''}${audioCount ? ` • ${audioCount} audio` : ''}</strong>
  `;
  modal.classList.remove('hidden');
}

async function runBuildExport(mode = 'download') {
  const title = document.getElementById('bg-title').value.trim() || 'Aether3D Game';
  const subtitle = document.getElementById('bg-subtitle').value.trim();
  const quality = document.getElementById('bg-quality').value || 'high';
  const showStartScreen = document.getElementById('bg-start-screen').checked;
  const includeImportedModels = document.getElementById('bg-inc-models').checked;
  const includeCustomAudio = document.getElementById('bg-inc-audio').checked;

  showToast('Packaging standalone game...');
  try {
    const res = await buildStandaloneGameHTML({
      title,
      subtitle,
      showStartScreen,
      includeImportedModels,
      includeCustomAudio,
      quality,
      sceneData: serializeScene(),
      worldSettings: {
        exposure: renderer.toneMappingExposure,
        fogDensity: scene.fog.density,
        bloomEnabled,
        bloomStrength: bloomPass.strength,
        bloomThreshold: bloomPass.threshold,
        sunColor: `#${sunLight.color.getHexString()}`,
        sunIntensity: sunLight.intensity,
        sunPos: sunLight.position.toArray()
      },
      audioEngine
    });

    for (const w of res.warnings) logOutput(`Build warning: ${w}`);
    const blob = new Blob([res.html], { type: 'text/html;charset=utf-8' });
    const kb = Math.round(blob.size / 1024);

    if (mode === 'preview') {
      const url = URL.createObjectURL(blob);
      const win = window.open(url, '_blank');
      if (!win) {
        downloadBlob(blob, res.filename);
        showToast('Popup blocked — downloaded .html instead');
      } else {
        showToast(`Opened preview (${kb} KB)`);
      }
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } else {
      downloadBlob(blob, res.filename);
      showToast(`Built ${res.filename} (${kb} KB)`);
    }

    logOutput(`Built standalone game "${res.filename}" (${kb} KB — ${res.stats.objects} nodes, ${res.stats.scripts} scripts, ${res.stats.emitters} emitters, ${res.stats.hudWidgets} HUD widgets).`);
    document.getElementById('build-game-modal').classList.add('hidden');
    hapticImpact('medium');
  } catch (err) {
    logOutput(`Build failed: ${err.message}`);
    showToast(`Build failed: ${err.message}`);
  }
}

// ==================== EXPLORER & FILES ====================
const SVG_GLOBE = `<svg class="ic sm" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><line x1="3" y1="12" x2="21" y2="12"/><path d="M12 3a14 14 0 010 18M12 3a14 14 0 000 18"/></svg>`;
const SVG_SUN = `<svg class="ic sm" viewBox="0 0 24 24" style="color:#f59e0b"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`;
const SVG_CUBE = `<svg class="ic sm" viewBox="0 0 24 24" style="color:#60a5fa"><path d="M12 2l9 5v10l-9 5-9-5V7l9-5z"/><polyline points="3 7 12 12 21 7"/><line x1="12" y1="12" x2="12" y2="22"/></svg>`;
const SVG_MODEL = `<svg class="ic sm" viewBox="0 0 24 24" style="color:#fbbf24"><polygon points="12 2 22 8.5 22 15.5 12 22 2 15.5 2 8.5 12 2"/><line x1="12" y1="22" x2="12" y2="15.5"/><polyline points="22 8.5 12 15.5 2 8.5"/></svg>`;
const SVG_AUDIO = `<svg class="ic sm" viewBox="0 0 24 24" style="color:#c084fc"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>`;
const SVG_FX = `<svg class="ic sm" viewBox="0 0 24 24" style="color:#fb923c"><path d="M12 2l2.2 5.8L20 10l-5.8 2.2L12 18l-2.2-5.8L4 10l5.8-2.2L12 2z"/><circle cx="19" cy="19" r="1.5"/><circle cx="5" cy="19" r="1.2"/></svg>`;

function refreshExplorer() {
  const tree = document.getElementById('explorer-tree');
  const q = (document.getElementById('explorer-search').value || '').toLowerCase();
  tree.innerHTML = '';

  if (!q || 'environment'.includes(q) || 'sunlight'.includes(q)) {
    const envRow = document.createElement('div');
    envRow.className = `tree-row${selectedNode === 'environment' ? ' selected' : ''}`;
    envRow.innerHTML = `
      <div class="tree-left">
        <span style="opacity:0.6;font-size:10px">${envExpanded ? '▾' : '▸'}</span>
        ${SVG_GLOBE}
        <span class="tree-name">Environment</span>
      </div>
    `;
    envRow.addEventListener('click', () => {
      if (selectedNode === 'environment') envExpanded = !envExpanded;
      selectNode('environment');
    });
    tree.appendChild(envRow);

    if (envExpanded) {
      const sunRow = document.createElement('div');
      sunRow.className = `tree-row child${selectedNode === 'sunlight' ? ' selected' : ''}`;
      sunRow.innerHTML = `<div class="tree-left">${SVG_SUN}<span class="tree-name">SunLight</span></div>`;
      sunRow.addEventListener('click', () => selectNode('sunlight'));
      tree.appendChild(sunRow);
    }
  }

  for (const obj of sceneObjects) {
    if (q && !obj.name.toLowerCase().includes(q)) continue;
    const row = document.createElement('div');
    const isSel = selectedSet.has(obj) || selectedNode === obj;
    const icon = (obj.isPointLight || obj.isSpotLight)
      ? SVG_SUN
      : obj.userData.isEmitter
        ? SVG_FX
        : obj.userData.isImported
          ? SVG_MODEL
          : SVG_CUBE;
    const hasScript = obj.userData.script && obj.userData.script.trim();
    const isDyn = obj.userData.role === 'dynamic';
    const badges = [
      isDyn ? `<span class="lfs-mini-badge" style="background:rgba(34,197,94,0.16);color:#86efac">PHY</span>` : '',
      hasScript ? `<span class="lfs-mini-badge">${(obj.userData.scriptLang || 'lfs').toUpperCase()}</span>` : ''
    ].join('');
    row.className = `tree-row child${isSel ? ' selected' : ''}`;
    row.innerHTML = `
      <div class="tree-left">
        ${icon}
        <span class="tree-name">${obj.name}</span>
      </div>
      <div class="tree-right">
        ${badges}
        <button class="tree-vis" title="Toggle Visibility">${obj.visible ? '●' : '○'}</button>
      </div>
    `;
    row.addEventListener('click', (e) => {
      if (e.target.classList.contains('tree-vis')) {
        obj.visible = !obj.visible;
        renderOptimizer.markShadowsDirty();
        refreshExplorer();
      } else {
        selectNode(obj);
      }
    });
    tree.appendChild(row);
  }
}

function refreshFilesList() {
  const list = document.getElementById('files-list');
  const scriptFiles = sceneObjects
    .filter((o) => o.userData.script && o.userData.script.trim())
    .map((o) => ({
      name: `${o.name}.${(o.userData.scriptLang || 'lfs') === 'js' ? 'js' : 'lfs'}`,
      note: (o.userData.scriptLang || 'lfs').toUpperCase(),
      scriptObj: o
    }));
  const importedFiles = getImportedAssetsList().map((a) => ({
    name: a.sourceFile,
    note: a.format,
    importId: a.importId
  }));
  const audioFiles = audioEngine.getCustomSoundsList().map((a) => ({
    name: a.filename,
    note: `${a.duration.toFixed(1)}s`,
    audioName: a.name
  }));
  const files = [
    { name: 'build.html', note: 'Export Game', isBuild: true },
    ...scriptFiles,
    { name: 'hud.ui', note: `${uiManager.elements.length} widgets`, isHud: true },
    { name: 'scene.json', note: `${sceneObjects.length} nodes` },
    { name: 'lighting.env', note: SKY_PRESETS[worldPresetKey].name },
    { name: 'export.glb', note: 'GLTF 2.0' },
    ...importedFiles,
    ...audioFiles
  ];
  list.innerHTML = '';
  for (const f of files) {
    const row = document.createElement('div');
    row.className = 'tree-row';
    const iconColor = f.isBuild ? 'color:#22c55e' : f.scriptObj ? 'color:#60a5fa' : f.isHud ? 'color:#4ade80' : '';
    const iconSvg = f.importId
      ? SVG_MODEL
      : f.audioName
        ? SVG_AUDIO
        : `<svg class="ic sm" viewBox="0 0 24 24" style="${iconColor}"><path d="M13 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V9z"/><polyline points="13 2 13 9 20 9"/></svg>`;
    row.innerHTML = `
      <div class="tree-left">
        ${iconSvg}
        <span class="tree-name">${f.name}</span>
      </div>
      <span style="font-size:10px;color:var(--dim)">${f.note}</span>
    `;
    row.addEventListener('click', () => {
      if (f.isBuild) {
        openBuildGameModal();
      } else if (f.scriptObj) {
        selectNode(f.scriptObj);
        setWorkspaceMode('script');
      } else if (f.isHud) {
        setWorkspaceMode('ui');
      } else if (f.audioName) {
        audioEngine.playSound(f.audioName, 0.9);
        showToast(`Playing "${f.audioName}"`);
      } else if (f.importId) {
        const obj = addObject('imported', { importId: f.importId, sourceFile: f.name, format: f.note }, true);
        selectNode(obj);
        focusOnObject(obj);
        showToast(`Spawned ${obj.name}`);
      } else if (f.name === 'scene.json') saveSceneJSON();
      else if (f.name === 'export.glb') exportGLB();
      else if (f.name === 'lighting.env') selectNode('environment');
    });
    list.appendChild(row);
  }
}

// ==================== UI WIDGET PROPERTIES PANEL ====================
function renderUIProperties(body, filter) {
  const el = uiManager.getSelected();
  if (!el) {
    body.innerHTML = `<div class="empty-hint">Select a 2D HUD widget on the canvas or add one from the toolbar.</div>`;
    return;
  }

  const show = (kw) => !filter || kw.includes(filter);
  const redraw = () => {
    uiManager.renderEditorCanvas();
    refreshUILayersList();
  };

  if (show('name layout position size align visible x y width height')) {
    const sec = document.createElement('div');
    sec.className = 'prop-section';
    sec.innerHTML = `
      <div class="prop-section-title">
        <span>HUD Widget (${el.type})</span>
        <label style="font-size:10px;display:inline-flex;align-items:center;gap:3px">
          <input id="u-vis" type="checkbox" ${el.visible ? 'checked' : ''} /> Show
        </label>
      </div>
      <input id="u-name" type="text" value="${el.name}" />
      <div class="vec2-grid">
        <label>Pos%</label>
        <input id="u-x" type="number" step="1" min="0" max="96" value="${el.x}" />
        <input id="u-y" type="number" step="1" min="0" max="94" value="${el.y}" />
      </div>
      <div class="vec2-grid">
        <label>Size</label>
        <input id="u-w" type="number" step="4" min="20" max="560" value="${el.width}" />
        <input id="u-h" type="number" step="4" min="18" max="260" value="${el.height}" />
      </div>
      <div class="align-grid">
        <button class="chip-btn" data-al="left">Left</button>
        <button class="chip-btn" data-al="centerX">Center</button>
        <button class="chip-btn" data-al="right">Right</button>
        <button class="chip-btn" data-al="top">Top</button>
        <button class="chip-btn" data-al="centerY">Middle</button>
        <button class="chip-btn" data-al="bottom">Bottom</button>
      </div>
    `;
    body.appendChild(sec);
    sec.querySelector('#u-vis').addEventListener('change', (e) => { el.visible = e.target.checked; redraw(); pushUndoState(); });
    sec.querySelector('#u-name').addEventListener('change', (e) => { el.name = e.target.value.trim() || el.name; redraw(); pushUndoState(); });
    sec.querySelector('#u-x').addEventListener('input', (e) => { el.x = Number(e.target.value) || 0; redraw(); });
    sec.querySelector('#u-y').addEventListener('input', (e) => { el.y = Number(e.target.value) || 0; redraw(); });
    sec.querySelector('#u-w').addEventListener('input', (e) => { el.width = Math.max(20, Number(e.target.value) || 20); redraw(); });
    sec.querySelector('#u-h').addEventListener('input', (e) => { el.height = Math.max(18, Number(e.target.value) || 18); redraw(); });
    sec.querySelectorAll('[data-al]').forEach((b) => {
      b.addEventListener('click', () => uiManager.alignSelected(b.dataset.al));
    });
  }

  if (el.type === 'bar' && show('health bar value max binding label fill progress')) {
    const sec = document.createElement('div');
    sec.className = 'prop-section';
    sec.innerHTML = `
      <div class="prop-section-title">Health / Progress Bar</div>
      <div class="prop-col">
        <label>Label Text</label>
        <input id="ub-lbl" type="text" value="${el.label || ''}" />
      </div>
      <div class="prop-col">
        <label>Data Binding</label>
        <select id="ub-bind">
          <option value="health" ${el.binding === 'health' ? 'selected' : ''}>Player Health (Live)</option>
          <option value="custom" ${el.binding !== 'health' ? 'selected' : ''}>Custom / LFS Controlled</option>
        </select>
      </div>
      <div class="vec2-grid">
        <label>Val</label>
        <input id="ub-val" type="number" value="${el.value}" title="Current Value" />
        <input id="ub-max" type="number" value="${el.max}" title="Max Value" />
      </div>
      <div class="prop-row">
        <label>Show Numbers</label>
        <input id="ub-show" type="checkbox" ${el.showValue ? 'checked' : ''} />
      </div>
      <div class="prop-row">
        <label>Fill Color</label>
        <input id="ub-fill" type="color" value="${el.fillColor || '#22c55e'}" />
      </div>
    `;
    body.appendChild(sec);
    sec.querySelector('#ub-lbl').addEventListener('input', (e) => { el.label = e.target.value; redraw(); });
    sec.querySelector('#ub-bind').addEventListener('change', (e) => { el.binding = e.target.value; redraw(); pushUndoState(); });
    sec.querySelector('#ub-val').addEventListener('input', (e) => { el.value = Number(e.target.value) || 0; redraw(); });
    sec.querySelector('#ub-max').addEventListener('input', (e) => { el.max = Math.max(1, Number(e.target.value) || 100); redraw(); });
    sec.querySelector('#ub-show').addEventListener('change', (e) => { el.showValue = e.target.checked; redraw(); });
    sec.querySelector('#ub-fill').addEventListener('input', (e) => { el.fillColor = e.target.value; redraw(); });
  }

  if (el.type === 'label' && show('label text score font tokens')) {
    const sec = document.createElement('div');
    sec.className = 'prop-section';
    sec.innerHTML = `
      <div class="prop-section-title">Score / Text Label</div>
      <div class="prop-col">
        <label>Text Content</label>
        <input id="ul-txt" type="text" value="${el.text || ''}" />
      </div>
      <div class="token-hint">Live tokens: {score}, {coins}, {coins_total}, {health}, {timer}</div>
      <div class="prop-col">
        <label><span>Font Size</span><span>${el.fontSize || 13}px</span></label>
        <input id="ul-fs" type="range" min="10" max="28" step="1" value="${el.fontSize || 13}" />
      </div>
    `;
    body.appendChild(sec);
    sec.querySelector('#ul-txt').addEventListener('input', (e) => { el.text = e.target.value; redraw(); });
    sec.querySelector('#ul-fs').addEventListener('input', (e) => {
      el.fontSize = Number(e.target.value);
      e.target.previousElementSibling.lastElementChild.textContent = `${el.fontSize}px`;
      redraw();
    });
  }

  if (el.type === 'button' && show('button text action click lfs script sound audio')) {
    const sec = document.createElement('div');
    sec.className = 'prop-section';
    const soundNames = audioEngine.getAllSoundNames();
    const chosenSnd = el.soundName || 'chime';
    const soundOpts = soundNames
      .map((s) => `<option value="${s}" ${s === chosenSnd ? 'selected' : ''}>${s}</option>`)
      .join('');
    sec.innerHTML = `
      <div class="prop-section-title">Interactive Button</div>
      <div class="prop-col">
        <label>Button Text</label>
        <input id="ubt-txt" type="text" value="${el.text || ''}" />
      </div>
      <div class="prop-col">
        <label>On Tap / Click Action</label>
        <select id="ubt-act">
          <option value="jump" ${el.action === 'jump' ? 'selected' : ''}>Super Jump Boost</option>
          <option value="add_score" ${el.action === 'add_score' ? 'selected' : ''}>Add +10 Score</option>
          <option value="heal" ${el.action === 'heal' ? 'selected' : ''}>Heal +20 HP</option>
          <option value="damage" ${el.action === 'damage' ? 'selected' : ''}>Take -20 HP (Test)</option>
          <option value="play_sound" ${el.action === 'play_sound' ? 'selected' : ''}>Play Sound Effect</option>
          <option value="toggle_camera" ${el.action === 'toggle_camera' ? 'selected' : ''}>Toggle 1st / 3rd Cam</option>
          <option value="respawn" ${el.action === 'respawn' ? 'selected' : ''}>Respawn Player</option>
          <option value="lfs" ${el.action === 'lfs' ? 'selected' : ''}>Run Custom LFS Code</option>
        </select>
      </div>
      ${el.action === 'play_sound' ? `
        <div class="prop-row">
          <select id="ubt-snd" style="flex:1">${soundOpts}</select>
          <button id="ubt-snd-test" class="chip-btn">▶ Test</button>
        </div>
      ` : ''}
      ${el.action === 'lfs' ? `
        <textarea id="ubt-lfs" class="script-ta" spellcheck="false" placeholder="# Runs when button is tapped\nexplode 14, 18\nplay_sound &quot;explosion&quot;">${el.lfsCode || ''}</textarea>
      ` : ''}
      <div class="prop-col">
        <label><span>Font Size</span><span>${el.fontSize || 13}px</span></label>
        <input id="ubt-fs" type="range" min="10" max="24" step="1" value="${el.fontSize || 13}" />
      </div>
    `;
    body.appendChild(sec);
    sec.querySelector('#ubt-txt').addEventListener('input', (e) => { el.text = e.target.value; redraw(); });
    sec.querySelector('#ubt-act').addEventListener('change', (e) => {
      el.action = e.target.value;
      if (el.action === 'play_sound' && !el.soundName) el.soundName = 'chime';
      renderProperties();
      pushUndoState();
    });
    const sndSel = sec.querySelector('#ubt-snd');
    if (sndSel) {
      sndSel.addEventListener('change', (e) => { el.soundName = e.target.value; pushUndoState(); });
      sec.querySelector('#ubt-snd-test').addEventListener('click', () => audioEngine.playSound(el.soundName || 'chime', 0.9));
    }
    const lfsEl = sec.querySelector('#ubt-lfs');
    if (lfsEl) {
      lfsEl.addEventListener('change', (e) => { el.lfsCode = e.target.value; pushUndoState(); });
    }
    sec.querySelector('#ubt-fs').addEventListener('input', (e) => {
      el.fontSize = Number(e.target.value);
      e.target.previousElementSibling.lastElementChild.textContent = `${el.fontSize}px`;
      redraw();
    });
  }

  if (el.type === 'crosshair' && show('crosshair reticle style dot ring')) {
    const sec = document.createElement('div');
    sec.className = 'prop-section';
    sec.innerHTML = `
      <div class="prop-section-title">Crosshair Style</div>
      <select id="uch-style">
        <option value="cross" ${el.style === 'cross' ? 'selected' : ''}>Classic Cross (+)</option>
        <option value="dot" ${el.style === 'dot' ? 'selected' : ''}>Center Dot (•)</option>
        <option value="ring" ${el.style === 'ring' ? 'selected' : ''}>Aim Ring (○)</option>
      </select>
    `;
    body.appendChild(sec);
    sec.querySelector('#uch-style').addEventListener('change', (e) => { el.style = e.target.value; redraw(); pushUndoState(); });
  }

  if (show('style color background text opacity radius appearance')) {
    const sec = document.createElement('div');
    sec.className = 'prop-section';
    sec.innerHTML = `
      <div class="prop-section-title">Appearance</div>
      ${el.bgColor !== undefined ? `<div class="prop-row"><label>Background</label><input id="us-bg" type="color" value="${el.bgColor}" /></div>` : ''}
      ${el.textColor !== undefined ? `<div class="prop-row"><label>${el.type === 'crosshair' ? 'Reticle Color' : 'Text Color'}</label><input id="us-tc" type="color" value="${el.textColor}" /></div>` : ''}
      ${el.borderRadius !== undefined ? `
        <div class="prop-col">
          <label><span>Corner Radius</span><span>${el.borderRadius}px</span></label>
          <input id="us-rad" type="range" min="0" max="40" step="1" value="${el.borderRadius}" />
        </div>
      ` : ''}
      <div class="prop-col">
        <label><span>Opacity</span><span>${Math.round((el.opacity ?? 1) * 100)}%</span></label>
        <input id="us-op" type="range" min="0.1" max="1" step="0.05" value="${el.opacity ?? 1}" />
      </div>
    `;
    body.appendChild(sec);
    const bg = sec.querySelector('#us-bg');
    if (bg) bg.addEventListener('input', (e) => { el.bgColor = e.target.value; redraw(); });
    const tc = sec.querySelector('#us-tc');
    if (tc) tc.addEventListener('input', (e) => { el.textColor = e.target.value; redraw(); });
    const rad = sec.querySelector('#us-rad');
    if (rad) {
      rad.addEventListener('input', (e) => {
        el.borderRadius = Number(e.target.value);
        e.target.previousElementSibling.lastElementChild.textContent = `${el.borderRadius}px`;
        redraw();
      });
    }
    sec.querySelector('#us-op').addEventListener('input', (e) => {
      el.opacity = Number(e.target.value);
      e.target.previousElementSibling.lastElementChild.textContent = `${Math.round(el.opacity * 100)}%`;
      redraw();
    });
  }
}

// ==================== PROPERTIES INSPECTOR ====================
function renderProperties() {
  const body = document.getElementById('props-body');
  const filter = (document.getElementById('props-filter').value || '').toLowerCase();
  body.innerHTML = '';

  if (activeWorkspaceMode === 'ui') {
    renderUIProperties(body, filter);
    return;
  }

  const showSection = (keywords) => !filter || keywords.includes(filter);

  if (!selectedNode) {
    body.innerHTML = `<div class="empty-hint">Select a node in Explorer.</div>`;
    return;
  }

  if (selectedNode === 'environment') {
    const presetOpts = Object.entries(SKY_PRESETS)
      .map(([k, v]) => `<option value="${k}" ${k === worldPresetKey ? 'selected' : ''}>${v.name}</option>`)
      .join('');
    const tmOpts = TONE_MAPPINGS
      .map((t) => `<option value="${t.id}" ${t.id === toneMappingKey ? 'selected' : ''}>${t.label}</option>`)
      .join('');
    const vqOpts = Object.entries(VOLUMETRIC_QUALITY)
      .map(([k, v]) => `<option value="${k}" ${k === volumetricPass.qualityKey ? 'selected' : ''}>${v.label}</option>`)
      .join('');
    const gravBtns = GRAVITY_PRESETS
      .map((g) => `<button class="chip-btn${Math.abs(worldGravity - g.value) < 0.2 ? ' accent-chip' : ''}" data-grav="${g.value}">${g.label}</button>`)
      .join('');
    const vs = volumetricPass.settings;

    body.innerHTML = `
      <div class="prop-section">
        <div class="prop-section-title">Environment &amp; Realism</div>
        <div class="prop-col">
          <label>Lighting Preset</label>
          <select id="p-env-preset">${presetOpts}</select>
        </div>
        <div class="prop-col">
          <label>Color Tone Mapping</label>
          <select id="p-env-tm">${tmOpts}</select>
        </div>
        <div class="prop-col">
          <label><span>Exposure</span><span>${renderer.toneMappingExposure.toFixed(2)}</span></label>
          <input id="p-env-exp" type="range" min="0.4" max="2.0" step="0.05" value="${renderer.toneMappingExposure}" />
        </div>
        <div class="prop-col">
          <label><span>IBL Reflections</span><span>${envIntensity.toFixed(2)}</span></label>
          <input id="p-env-ibl" type="range" min="0" max="1.8" step="0.05" value="${envIntensity}" />
        </div>
        <div class="prop-col">
          <label><span>Base Distance Fog</span><span>${scene.fog.density.toFixed(4)}</span></label>
          <input id="p-env-fog" type="range" min="0" max="0.025" step="0.0005" value="${scene.fog.density}" />
        </div>
        <div class="prop-row">
          <label>Selective Bloom</label>
          <input id="p-env-bloom" type="checkbox" ${bloomEnabled ? 'checked' : ''} />
        </div>
        <div class="prop-col">
          <label><span>Bloom Strength</span><span>${bloomPass.strength.toFixed(2)}</span></label>
          <input id="p-env-bstr" type="range" min="0" max="1.2" step="0.05" value="${bloomPass.strength}" />
        </div>
      </div>

      <div class="prop-section">
        <div class="prop-section-title">Physics World (3D Rigid Bodies)</div>
        <div class="preset-chips">${gravBtns}</div>
        <div class="prop-col">
          <label><span>World Gravity Y</span><span>${worldGravity.toFixed(2)} m/s²</span></label>
          <input id="p-phy-grav" type="range" min="-28" max="6" step="0.2" value="${worldGravity}" />
        </div>
        <div class="token-hint">Uses SAPBroadphase + body sleeping for locked 60 FPS mobile physics.</div>
      </div>

      <div class="prop-section">
        <div class="prop-section-title">
          <span>Volumetric Fog &amp; Rays</span>
          <label style="font-size:10px;display:inline-flex;align-items:center;gap:3px">
            <input id="p-vol-en" type="checkbox" ${volumetricEnabled ? 'checked' : ''} /> Active
          </label>
        </div>
        <div class="prop-col">
          <label>Raymarch Quality</label>
          <select id="p-vol-q">${vqOpts}</select>
        </div>
        <div class="prop-row">
          <label>Fog Tint</label>
          <input id="p-vol-col" type="color" value="${vs.fogColor}" />
        </div>
        <div class="prop-col">
          <label><span>Volumetric Density</span><span>${vs.fogDensity.toFixed(3)}</span></label>
          <input id="p-vol-dens" type="range" min="0" max="0.07" step="0.002" value="${vs.fogDensity}" />
        </div>
        <div class="prop-col">
          <label><span>Sunrays (God Rays)</span><span>${vs.sunRays.toFixed(2)}</span></label>
          <input id="p-vol-sun" type="range" min="0" max="2.5" step="0.05" value="${vs.sunRays}" />
        </div>
        <div class="prop-col">
          <label><span>Spot &amp; Point Light Rays</span><span>${vs.lightRays.toFixed(2)}</span></label>
          <input id="p-vol-lgt" type="range" min="0" max="2.5" step="0.05" value="${vs.lightRays}" />
        </div>
        <div class="prop-col">
          <label><span>Ray Focus (Scattering)</span><span>${vs.anisotropy.toFixed(2)}</span></label>
          <input id="p-vol-aniso" type="range" min="0.1" max="0.88" step="0.02" value="${vs.anisotropy}" />
        </div>
        <div class="prop-col">
          <label><span>Fog Height Ceiling</span><span>${vs.fogHeight.toFixed(1)}m</span></label>
          <input id="p-vol-h" type="range" min="0" max="8" step="0.2" value="${vs.fogHeight}" />
        </div>
        <div class="prop-col">
          <label><span>Height Falloff</span><span>${vs.fogFalloff.toFixed(2)}</span></label>
          <input id="p-vol-fall" type="range" min="0.04" max="0.6" step="0.02" value="${vs.fogFalloff}" />
        </div>
        <div class="prop-col">
          <label><span>Mist Drift Texture</span><span>${Math.round(vs.mistDrift * 100)}%</span></label>
          <input id="p-vol-drift" type="range" min="0" max="1" step="0.05" value="${vs.mistDrift}" />
        </div>
      </div>

      <div class="prop-section">
        <div class="prop-section-title">Zero-Lag Optimizer</div>
        <div class="prop-row">
          <label title="Bakes shadows once until objects move (huge FPS boost)">Static Shadow Caching</label>
          <input id="p-opt-cache" type="checkbox" ${renderOptimizer.shadowCaching ? 'checked' : ''} />
        </div>
        <div class="prop-row">
          <label title="Smoothly adjusts resolution if FPS dips below 45 on mobile">Adaptive 60 FPS Guard</label>
          <input id="p-opt-adapt" type="checkbox" ${renderOptimizer.adaptiveResolution ? 'checked' : ''} />
        </div>
        <button id="p-opt-rebake" class="chip-btn accent-chip">Re-Bake Shadows Now</button>
      </div>
    `;

    body.querySelector('#p-env-preset').addEventListener('change', (e) => {
      applyWorldPreset(e.target.value);
      refreshFilesList();
      renderProperties();
    });
    body.querySelector('#p-env-tm').addEventListener('change', (e) => {
      toneMappingKey = e.target.value;
      const found = TONE_MAPPINGS.find((t) => t.id === toneMappingKey);
      if (found) renderer.toneMapping = found.value;
      showToast(`Tone Mapping: ${found?.label || toneMappingKey}`);
    });
    body.querySelector('#p-env-exp').addEventListener('input', (e) => {
      renderer.toneMappingExposure = Number(e.target.value);
      e.target.previousElementSibling.lastElementChild.textContent = renderer.toneMappingExposure.toFixed(2);
    });
    body.querySelector('#p-env-ibl').addEventListener('input', (e) => {
      envIntensity = Number(e.target.value);
      e.target.previousElementSibling.lastElementChild.textContent = envIntensity.toFixed(2);
      syncEnvIntensityToScene();
    });
    body.querySelector('#p-env-fog').addEventListener('input', (e) => {
      scene.fog.density = Number(e.target.value);
      e.target.previousElementSibling.lastElementChild.textContent = scene.fog.density.toFixed(4);
    });
    body.querySelector('#p-env-bloom').addEventListener('change', (e) => {
      bloomEnabled = e.target.checked;
      syncPostProcessFlags();
    });
    body.querySelector('#p-env-bstr').addEventListener('input', (e) => {
      bloomPass.strength = Number(e.target.value);
      e.target.previousElementSibling.lastElementChild.textContent = bloomPass.strength.toFixed(2);
    });

    // Physics world gravity listeners
    body.querySelectorAll('[data-grav]').forEach((b) => {
      b.addEventListener('click', () => {
        worldGravity = Number(b.dataset.grav);
        renderProperties();
        showToast(`Gravity set to ${worldGravity} m/s²`);
      });
    });
    body.querySelector('#p-phy-grav').addEventListener('input', (e) => {
      worldGravity = Number(e.target.value);
      e.target.previousElementSibling.lastElementChild.textContent = `${worldGravity.toFixed(2)} m/s²`;
    });

    // Volumetric Fog & Light Rays listeners
    body.querySelector('#p-vol-en').addEventListener('change', (e) => {
      volumetricEnabled = e.target.checked;
      syncPostProcessFlags();
      showToast(volumetricEnabled ? 'Volumetric Fog & Rays ON' : 'Volumetric Fog & Rays OFF');
    });
    body.querySelector('#p-vol-q').addEventListener('change', (e) => {
      volumetricPass.setQuality(e.target.value);
      showToast(`Volumetric: ${VOLUMETRIC_QUALITY[e.target.value]?.label || e.target.value}`);
    });
    body.querySelector('#p-vol-col').addEventListener('input', (e) => {
      vs.fogColor = e.target.value;
    });
    const bindVol = (sel, key, fmt) => {
      body.querySelector(sel).addEventListener('input', (e) => {
        vs[key] = Number(e.target.value);
        e.target.previousElementSibling.lastElementChild.textContent = fmt(vs[key]);
      });
    };
    bindVol('#p-vol-dens', 'fogDensity', (v) => v.toFixed(3));
    bindVol('#p-vol-sun', 'sunRays', (v) => v.toFixed(2));
    bindVol('#p-vol-lgt', 'lightRays', (v) => v.toFixed(2));
    bindVol('#p-vol-aniso', 'anisotropy', (v) => v.toFixed(2));
    bindVol('#p-vol-h', 'fogHeight', (v) => `${v.toFixed(1)}m`);
    bindVol('#p-vol-fall', 'fogFalloff', (v) => v.toFixed(2));
    bindVol('#p-vol-drift', 'mistDrift', (v) => `${Math.round(v * 100)}%`);

    body.querySelector('#p-opt-cache').addEventListener('change', (e) => {
      renderOptimizer.setShadowCaching(e.target.checked);
      showToast(e.target.checked ? 'Static Shadow Caching ON (Fast)' : 'Live Per-Frame Shadows');
    });
    body.querySelector('#p-opt-adapt').addEventListener('change', (e) => {
      renderOptimizer.setAdaptiveResolution(e.target.checked);
      showToast(e.target.checked ? 'Adaptive 60 FPS Guard ON' : 'Fixed Native Resolution');
    });
    body.querySelector('#p-opt-rebake').addEventListener('click', () => {
      renderOptimizer.markShadowsDirty();
      showToast('Shadow maps refreshed');
    });
    return;
  }

  if (selectedNode === 'sunlight') {
    body.innerHTML = `
      <div class="prop-section">
        <div class="prop-section-title">SunLight (Directional)</div>
        <div class="prop-row">
          <label>Color</label>
          <input id="p-sun-col" type="color" value="#${sunLight.color.getHexString()}" />
        </div>
        <div class="prop-col">
          <label><span>Intensity</span><span>${sunLight.intensity.toFixed(2)}</span></label>
          <input id="p-sun-int" type="range" min="0" max="5" step="0.05" value="${sunLight.intensity}" />
        </div>
        <div class="prop-col">
          <label><span>Sun X Angle</span><span>${sunLight.position.x.toFixed(0)}</span></label>
          <input id="p-sun-x" type="range" min="-45" max="45" step="1" value="${sunLight.position.x}" />
        </div>
        <div class="prop-col">
          <label><span>Sun Height Y</span><span>${sunLight.position.y.toFixed(0)}</span></label>
          <input id="p-sun-y" type="range" min="6" max="55" step="1" value="${sunLight.position.y}" />
        </div>
        <div class="prop-col">
          <label><span>Sun Z Angle</span><span>${sunLight.position.z.toFixed(0)}</span></label>
          <input id="p-sun-z" type="range" min="-45" max="45" step="1" value="${sunLight.position.z}" />
        </div>
        <div class="prop-col">
          <label><span>Sunrays Intensity</span><span>${volumetricPass.settings.sunRays.toFixed(2)}</span></label>
          <input id="p-sun-rays" type="range" min="0" max="2.5" step="0.05" value="${volumetricPass.settings.sunRays}" />
        </div>
      </div>
    `;
    body.querySelector('#p-sun-col').addEventListener('input', (e) => sunLight.color.set(e.target.value));
    body.querySelector('#p-sun-int').addEventListener('input', (e) => {
      sunLight.intensity = Number(e.target.value);
      e.target.previousElementSibling.lastElementChild.textContent = sunLight.intensity.toFixed(2);
    });
    const syncSunDir = () => {
      sky.skyMat.uniforms.uSunDir.value.copy(sunLight.position).normalize();
      renderOptimizer.markShadowsDirty();
    };
    for (const axis of ['x', 'y', 'z']) {
      body.querySelector(`#p-sun-${axis}`).addEventListener('input', (e) => {
        sunLight.position[axis] = Number(e.target.value);
        e.target.previousElementSibling.lastElementChild.textContent = sunLight.position[axis].toFixed(0);
        syncSunDir();
      });
    }
    body.querySelector('#p-sun-rays').addEventListener('input', (e) => {
      volumetricPass.settings.sunRays = Number(e.target.value);
      e.target.previousElementSibling.lastElementChild.textContent = volumetricPass.settings.sunRays.toFixed(2);
    });
    return;
  }

  const obj = selectedNode;
  const deg = (r) => ((r * 180) / Math.PI).toFixed(1);

  if (obj.userData.isImported && showSection('import model glb gltf obj mesh animation clip')) {
    const animState = animationMixers.get(obj.uuid);
    const clips = obj.userData.clips || [];
    const sec = document.createElement('div');
    sec.className = 'prop-section';
    const clipOptions = clips.map((c, idx) =>
      `<option value="${idx}" ${animState && animState.clipIdx === idx ? 'selected' : ''}>${c.name || `Animation ${idx + 1}`}</option>`
    ).join('');
    sec.innerHTML = `
      <div class="prop-section-title">Imported 3D Model (${obj.userData.format || '3D'})</div>
      <div class="meta-badge"><span>File</span><strong>${obj.userData.sourceFile || 'Model'}</strong></div>
      <div class="meta-badge"><span>Geometry</span><strong>${obj.userData.meshCount || 1} mesh • ${(obj.userData.triCount || 0).toLocaleString()} tris</strong></div>
      ${clips.length ? `
        <div class="prop-col">
          <label>Animation Clip</label>
          <select id="imp-clip">${clipOptions}</select>
        </div>
        <button id="imp-anim-toggle" class="chip-btn">${animState?.playing ? 'Pause Animation' : 'Play Animation'}</button>
      ` : ''}
      <button id="imp-reset-mat" class="chip-btn">Restore Original Materials</button>
    `;
    body.appendChild(sec);
    sec.querySelector('#imp-reset-mat').addEventListener('click', () => {
      restoreImportedMaterials(obj);
      showToast('Restored original model materials');
    });
    if (clips.length && animState) {
      sec.querySelector('#imp-clip').addEventListener('change', (e) => {
        const idx = Number(e.target.value);
        animState.action.stop();
        animState.clipIdx = idx;
        animState.action = animState.mixer.clipAction(clips[idx]);
        if (animState.playing) animState.action.play();
      });
      sec.querySelector('#imp-anim-toggle').addEventListener('click', (e) => {
        animState.playing = !animState.playing;
        animState.action.paused = !animState.playing;
        if (animState.playing && !animState.action.isRunning()) animState.action.play();
        e.currentTarget.textContent = animState.playing ? 'Pause Animation' : 'Play Animation';
      });
    }
  }

  if (showSection('name identity transform position rotation scale')) {
    const sec = document.createElement('div');
    sec.className = 'prop-section';
    sec.innerHTML = `
      <div class="prop-section-title">Transform</div>
      <input id="p-name" type="text" value="${obj.name}" />
      <div class="vec3-grid">
        <label>Pos</label>
        <input id="px" type="number" step="0.1" value="${obj.position.x.toFixed(2)}" />
        <input id="py" type="number" step="0.1" value="${obj.position.y.toFixed(2)}" />
        <input id="pz" type="number" step="0.1" value="${obj.position.z.toFixed(2)}" />
      </div>
      <div class="vec3-grid">
        <label>Rot</label>
        <input id="rx" type="number" step="5" value="${deg(obj.rotation.x)}" />
        <input id="ry" type="number" step="5" value="${deg(obj.rotation.y)}" />
        <input id="rz" type="number" step="5" value="${deg(obj.rotation.z)}" />
      </div>
      <div class="vec3-grid">
        <label>Scl</label>
        <input id="sx" type="number" step="0.1" value="${obj.scale.x.toFixed(2)}" />
        <input id="sy" type="number" step="0.1" value="${obj.scale.y.toFixed(2)}" />
        <input id="sz" type="number" step="0.1" value="${obj.scale.z.toFixed(2)}" />
      </div>
    `;
    body.appendChild(sec);
    sec.querySelector('#p-name').addEventListener('change', (e) => {
      obj.name = e.target.value.trim() || obj.name;
      refreshExplorer();
      refreshFilesList();
    });
    const bindN = (id, fn) => sec.querySelector(id).addEventListener('change', (e) => {
      fn(Number(e.target.value) || 0);
      renderOptimizer.markShadowsDirty();
      pushUndoState();
    });
    bindN('#px', (v) => { obj.position.x = v; });
    bindN('#py', (v) => { obj.position.y = v; });
    bindN('#pz', (v) => { obj.position.z = v; });
    bindN('#rx', (v) => { obj.rotation.x = (v * Math.PI) / 180; });
    bindN('#ry', (v) => { obj.rotation.y = (v * Math.PI) / 180; });
    bindN('#rz', (v) => { obj.rotation.z = (v * Math.PI) / 180; });
    bindN('#sx', (v) => { obj.scale.x = Math.max(0.05, v); });
    bindN('#sy', (v) => { obj.scale.y = Math.max(0.05, v); });
    bindN('#sz', (v) => { obj.scale.z = Math.max(0.05, v); });
  }

  // POINT LIGHT & SPOT LIGHT INSPECTOR
  if ((obj.isPointLight || obj.isSpotLight) && showSection('light color intensity distance decay shadow spot cone angle penumbra volumetric rays')) {
    const isSpot = !!obj.isSpotLight;
    const volMul = obj.userData.volumetricIntensity ?? (isSpot ? 1.25 : 1.0);
    const sec = document.createElement('div');
    sec.className = 'prop-section';
    sec.innerHTML = `
      <div class="prop-section-title">${isSpot ? 'Spot Light' : 'Point Light'}</div>
      <div class="prop-row"><label>Color</label><input id="l-col" type="color" value="#${obj.color.getHexString()}" /></div>
      <div class="prop-col"><label><span>Intensity</span><span>${obj.intensity.toFixed(1)}</span></label><input id="l-int" type="range" min="0" max="80" step="0.5" value="${obj.intensity}" /></div>
      <div class="prop-col"><label><span>Volumetric Rays</span><span>${volMul.toFixed(2)}x</span></label><input id="l-vol" type="range" min="0" max="2.5" step="0.05" value="${volMul}" /></div>
      <div class="prop-col"><label><span>Range Distance</span><span>${obj.distance.toFixed(1)}</span></label><input id="l-dist" type="range" min="2" max="50" step="0.5" value="${obj.distance || 18}" /></div>
      <div class="prop-col"><label><span>Falloff Decay</span><span>${obj.decay.toFixed(1)}</span></label><input id="l-dec" type="range" min="0.5" max="3" step="0.1" value="${obj.decay}" /></div>
      ${isSpot ? `
        <div class="prop-col"><label><span>Cone Angle</span><span>${Math.round((obj.angle * 180) / Math.PI)}°</span></label><input id="l-ang" type="range" min="10" max="85" step="1" value="${Math.round((obj.angle * 180) / Math.PI)}" /></div>
        <div class="prop-col"><label><span>Edge Softness</span><span>${obj.penumbra.toFixed(2)}</span></label><input id="l-pen" type="range" min="0" max="1" step="0.05" value="${obj.penumbra}" /></div>
      ` : ''}
      <div class="prop-row">
        <label>Cast Shadows (Cached)</label>
        <input id="l-shd" type="checkbox" ${obj.castShadow ? 'checked' : ''} />
      </div>
      <div class="token-hint">SpotLights with shadows enabled cast true shadow-cut volumetric beams!</div>
    `;
    body.appendChild(sec);
    sec.querySelector('#l-col').addEventListener('input', (e) => {
      obj.color.set(e.target.value);
      if (obj.userData.bulbMesh?.material?.color) obj.userData.bulbMesh.material.color.set(e.target.value);
    });
    sec.querySelector('#l-int').addEventListener('input', (e) => {
      obj.intensity = Number(e.target.value);
      e.target.previousElementSibling.lastElementChild.textContent = obj.intensity.toFixed(1);
    });
    sec.querySelector('#l-vol').addEventListener('input', (e) => {
      obj.userData.volumetricIntensity = Number(e.target.value);
      e.target.previousElementSibling.lastElementChild.textContent = `${obj.userData.volumetricIntensity.toFixed(2)}x`;
    });
    sec.querySelector('#l-dist').addEventListener('input', (e) => {
      obj.distance = Number(e.target.value);
      e.target.previousElementSibling.lastElementChild.textContent = obj.distance.toFixed(1);
      renderOptimizer.markShadowsDirty();
    });
    sec.querySelector('#l-dec').addEventListener('input', (e) => {
      obj.decay = Number(e.target.value);
      e.target.previousElementSibling.lastElementChild.textContent = obj.decay.toFixed(1);
    });
    if (isSpot) {
      sec.querySelector('#l-ang').addEventListener('input', (e) => {
        const degVal = Number(e.target.value);
        obj.angle = (degVal * Math.PI) / 180;
        e.target.previousElementSibling.lastElementChild.textContent = `${degVal}°`;
        renderOptimizer.markShadowsDirty();
      });
      sec.querySelector('#l-pen').addEventListener('input', (e) => {
        obj.penumbra = Number(e.target.value);
        e.target.previousElementSibling.lastElementChild.textContent = obj.penumbra.toFixed(2);
      });
    }
    sec.querySelector('#l-shd').addEventListener('change', (e) => {
      obj.castShadow = e.target.checked;
      renderOptimizer.markShadowsDirty();
      pushUndoState();
    });
  }

  if (obj.userData.isEmitter && showSection('particle emitter vfx fx fire smoke sparks rain snow portal rate size speed spread gravity color opacity')) {
    const cfg = obj.userData.emitter;
    const sec = document.createElement('div');
    sec.className = 'prop-section';
    const presetButtons = Object.entries(PARTICLE_PRESETS)
      .map(([k, p]) => `<button class="chip-btn${cfg.preset === k ? ' accent-chip' : ''}" data-fxp="${k}">${p.label}</button>`)
      .join('');
    sec.innerHTML = `
      <div class="prop-section-title">
        <span>Particle Emitter</span>
        <label style="font-size:10px;display:inline-flex;align-items:center;gap:3px">
          <input id="fx-en" type="checkbox" ${cfg.enabled !== false ? 'checked' : ''} /> Active
        </label>
      </div>
      <div class="preset-chips">${presetButtons}</div>
      <div class="prop-col"><label><span>Emit Rate</span><span>${Math.round(cfg.rate)}/s</span></label><input id="fx-rate" type="range" min="0" max="240" step="5" value="${cfg.rate}" /></div>
      <div class="prop-col"><label><span>Particle Size</span><span>${Number(cfg.size).toFixed(2)}</span></label><input id="fx-size" type="range" min="0.1" max="3.0" step="0.05" value="${cfg.size}" /></div>
      <div class="prop-col"><label><span>Speed</span><span>${Number(cfg.speed).toFixed(1)}</span></label><input id="fx-spd" type="range" min="0.2" max="14" step="0.2" value="${cfg.speed}" /></div>
      <div class="prop-col"><label><span>Spread Radius</span><span>${Number(cfg.spread).toFixed(2)}</span></label><input id="fx-spr" type="range" min="0.05" max="12" step="0.1" value="${cfg.spread}" /></div>
      <div class="prop-col"><label><span>Lifetime</span><span>${Number(cfg.lifetime).toFixed(2)}s</span></label><input id="fx-life" type="range" min="0.3" max="5.0" step="0.1" value="${cfg.lifetime}" /></div>
      <div class="prop-col"><label><span>Gravity</span><span>${Number(cfg.gravity).toFixed(1)}</span></label><input id="fx-grav" type="range" min="-14" max="6" step="0.2" value="${cfg.gravity}" /></div>
      <div class="prop-col"><label><span>Opacity</span><span>${Math.round((cfg.opacity ?? 0.9) * 100)}%</span></label><input id="fx-op" type="range" min="0.1" max="1" step="0.05" value="${cfg.opacity ?? 0.9}" /></div>
      <div class="prop-row"><label>Start Color</label><input id="fx-c1" type="color" value="${cfg.colorStart}" /></div>
      <div class="prop-row"><label>End Color</label><input id="fx-c2" type="color" value="${cfg.colorEnd}" /></div>
      <div class="prop-col">
        <label>Blend Mode</label>
        <select id="fx-blend">
          <option value="additive" ${cfg.blending !== 'normal' ? 'selected' : ''}>Additive Glow</option>
          <option value="normal" ${cfg.blending === 'normal' ? 'selected' : ''}>Normal Alpha</option>
        </select>
      </div>
      <div class="preset-chips">
        <button id="fx-clear" class="chip-btn">Clear Particles</button>
        <button id="fx-reset" class="chip-btn">Reset Preset</button>
      </div>
      <div class="token-hint">LFS hooks: fx_on, fx_off, fx_preset "portal", fx_rate 140</div>
    `;
    body.appendChild(sec);

    sec.querySelector('#fx-en').addEventListener('change', (e) => {
      cfg.enabled = e.target.checked;
      pushUndoState();
    });
    sec.querySelectorAll('[data-fxp]').forEach((b) => {
      b.addEventListener('click', () => {
        applyEmitterPreset(obj, b.dataset.fxp);
        pushUndoState();
        renderProperties();
        showToast(`Preset: ${PARTICLE_PRESETS[b.dataset.fxp].label}`);
      });
    });

    const bindFxRange = (sel, key, fmt) => {
      sec.querySelector(sel).addEventListener('input', (e) => {
        cfg[key] = Number(e.target.value);
        e.target.previousElementSibling.lastElementChild.textContent = fmt(cfg[key]);
        if (key === 'opacity') syncEmitterVisuals(obj);
      });
    };
    bindFxRange('#fx-rate', 'rate', (v) => `${Math.round(v)}/s`);
    bindFxRange('#fx-size', 'size', (v) => v.toFixed(2));
    bindFxRange('#fx-spd', 'speed', (v) => v.toFixed(1));
    bindFxRange('#fx-spr', 'spread', (v) => v.toFixed(2));
    bindFxRange('#fx-life', 'lifetime', (v) => `${v.toFixed(2)}s`);
    bindFxRange('#fx-grav', 'gravity', (v) => v.toFixed(1));
    bindFxRange('#fx-op', 'opacity', (v) => `${Math.round(v * 100)}%`);

    sec.querySelector('#fx-c1').addEventListener('input', (e) => {
      cfg.colorStart = e.target.value;
      syncEmitterVisuals(obj);
    });
    sec.querySelector('#fx-c2').addEventListener('input', (e) => {
      cfg.colorEnd = e.target.value;
      syncEmitterVisuals(obj);
    });
    sec.querySelector('#fx-blend').addEventListener('change', (e) => {
      cfg.blending = e.target.value;
      syncEmitterVisuals(obj);
      pushUndoState();
    });
    sec.querySelector('#fx-clear').addEventListener('click', () => clearEmitterParticles(obj));
    sec.querySelector('#fx-reset').addEventListener('click', () => {
      applyEmitterPreset(obj, cfg.preset || 'fire');
      renderProperties();
    });
  }

  if (!obj.userData.isEmitter && !obj.userData.isMultiMaterialPrefab && (obj.userData.originalMaterial || obj.userData.isImported) && showSection('material pbr color metalness roughness clearcoat texture preset emissive glass')) {
    const m = obj.userData.originalMaterial || {
      color: new THREE.Color('#ffffff'),
      emissive: new THREE.Color('#000000'),
      emissiveIntensity: 0,
      metalness: 0.1,
      roughness: 0.65,
      clearcoat: 0
    };
    const sec = document.createElement('div');
    sec.className = 'prop-section';
    const texOpts = getAllTextureOptions()
      .map((t) => `<option value="${t.id}" ${t.id === (obj.userData.textureId || 'none') ? 'selected' : ''}>${t.label}</option>`)
      .join('');
    const presetsHtml = MATERIAL_PRESETS.map((p) => `<button class="chip-btn" data-mp="${p.id}">${p.label}</button>`).join('');
    sec.innerHTML = `
      <div class="prop-section-title">${obj.userData.isImported ? 'Material Override (PBR)' : 'Material (PBR)'}</div>
      <div class="preset-chips">${presetsHtml}</div>
      <div class="prop-row"><label>Color Tint</label><input id="m-col" type="color" value="#${m.color.getHexString()}" /></div>
      <div class="prop-row"><label>Emissive</label><input id="m-emi" type="color" value="#${m.emissive.getHexString()}" /></div>
      <div class="prop-col"><label><span>Emissive Power</span><span>${m.emissiveIntensity.toFixed(2)}</span></label><input id="m-emii" type="range" min="0" max="4" step="0.1" value="${m.emissiveIntensity}" /></div>
      <div class="prop-col"><label><span>Metalness</span><span>${m.metalness.toFixed(2)}</span></label><input id="m-met" type="range" min="0" max="1" step="0.02" value="${m.metalness}" /></div>
      <div class="prop-col"><label><span>Roughness</span><span>${m.roughness.toFixed(2)}</span></label><input id="m-rgh" type="range" min="0.04" max="1" step="0.02" value="${m.roughness}" /></div>
      <div class="prop-col"><label><span>Clearcoat Gloss</span><span>${(m.clearcoat || 0).toFixed(2)}</span></label><input id="m-cc" type="range" min="0" max="1" step="0.05" value="${m.clearcoat || 0}" /></div>
      ${obj.userData.isImported ? '' : `
        <div class="prop-col"><label><span>PBR Texture</span></label><select id="m-tex">${texOpts}</select></div>
        <div class="prop-col"><label><span>Texture Tile Repeat</span><span>${obj.userData.uvRepeat || 2}x</span></label><input id="m-rep" type="range" min="1" max="10" step="1" value="${obj.userData.uvRepeat || 2}" /></div>
        <button id="m-upload-tex" class="chip-btn accent-chip">⬆ Import Custom Image Texture</button>
      `}
    `;
    body.appendChild(sec);
    sec.querySelectorAll('[data-mp]').forEach((b) => {
      b.addEventListener('click', () => {
        const preset = MATERIAL_PRESETS.find((x) => x.id === b.dataset.mp);
        if (preset) { applyMaterialProps(obj, preset); pushUndoState(); renderProperties(); }
      });
    });
    const bindM = (sel, key, isRange = false, suffix = '') => {
      const el = sec.querySelector(sel);
      if (!el) return;
      el.addEventListener('input', (e) => {
        const val = isRange ? Number(e.target.value) : e.target.value;
        applyMaterialProps(obj, { [key]: val });
        if (isRange) e.target.previousElementSibling.lastElementChild.textContent = suffix ? `${val}${suffix}` : val.toFixed(2);
      });
    };
    bindM('#m-col', 'color');
    bindM('#m-emi', 'emissive');
    bindM('#m-emii', 'emissiveIntensity', true);
    bindM('#m-met', 'metalness', true);
    bindM('#m-rgh', 'roughness', true);
    bindM('#m-cc', 'clearcoat', true);
    bindM('#m-tex', 'texture');
    bindM('#m-rep', 'uvRepeat', true, 'x');

    const upTexBtn = sec.querySelector('#m-upload-tex');
    if (upTexBtn) {
      upTexBtn.addEventListener('click', () => {
        pendingTexTargetObj = obj;
        document.getElementById('tex-import-input').click();
      });
    }
  }

  // FULL 3D RIGID-BODY PHYSICS & GAME PROPERTIES
  if (!obj.userData.isEmitter && !obj.isLight && showSection('physics rigid body mass bounce restitution friction damping collider shape game role behavior spin jump')) {
    const role = obj.userData.role || 'static';
    const isDyn = role === 'dynamic';
    const mass = obj.userData.mass ?? 2.5;
    const rest = obj.userData.restitution ?? 0.22;
    const fric = obj.userData.friction ?? 0.48;
    const damp = obj.userData.damping ?? 0.06;
    const shape = obj.userData.colliderShape || 'auto';

    const sec = document.createElement('div');
    sec.className = 'prop-section';
    sec.innerHTML = `
      <div class="prop-section-title">Physics &amp; Rigid Body</div>
      <div class="prop-col">
        <label>Body Type / Role</label>
        <select id="g-role">
          <option value="static" ${role === 'static' ? 'selected' : ''}>Static Solid</option>
          <option value="dynamic" ${role === 'dynamic' ? 'selected' : ''}>Dynamic RigidBody (Gravity)</option>
          <option value="jumppad" ${role === 'jumppad' ? 'selected' : ''}>Jump Pad</option>
          <option value="coin" ${role === 'coin' ? 'selected' : ''}>Collectible Coin</option>
          <option value="moving" ${role === 'moving' ? 'selected' : ''}>Moving Platform (Kinematic)</option>
          <option value="hazard" ${role === 'hazard' ? 'selected' : ''}>Hazard</option>
          <option value="trigger" ${role === 'trigger' ? 'selected' : ''}>Non-Solid Trigger</option>
        </select>
      </div>
      <div class="prop-col">
        <label>Collider Shape</label>
        <select id="g-shape">
          <option value="auto" ${shape === 'auto' ? 'selected' : ''}>Auto Fit</option>
          <option value="box" ${shape === 'box' ? 'selected' : ''}>Box</option>
          <option value="sphere" ${shape === 'sphere' ? 'selected' : ''}>Sphere (Rolling)</option>
          <option value="cylinder" ${shape === 'cylinder' ? 'selected' : ''}>Cylinder</option>
        </select>
      </div>
      ${isDyn ? `
        <div class="prop-col">
          <label><span>Mass</span><span>${Number(mass).toFixed(1)} kg</span></label>
          <input id="g-mass" type="range" min="0.2" max="30" step="0.2" value="${mass}" />
        </div>
        <div class="prop-col">
          <label><span>Air Damping</span><span>${Number(damp).toFixed(2)}</span></label>
          <input id="g-damp" type="range" min="0" max="0.85" step="0.02" value="${damp}" />
        </div>
        <div class="prop-row">
          <label>Lock Rotation (Stay Upright)</label>
          <input id="g-lockrot" type="checkbox" ${obj.userData.lockRotation ? 'checked' : ''} />
        </div>
      ` : ''}
      <div class="prop-col">
        <label><span>Bounciness</span><span>${Number(rest).toFixed(2)}</span></label>
        <input id="g-rest" type="range" min="0" max="1" step="0.05" value="${rest}" />
      </div>
      <div class="prop-col">
        <label><span>Friction</span><span>${Number(fric).toFixed(2)}</span></label>
        <input id="g-fric" type="range" min="0" max="1" step="0.05" value="${fric}" />
      </div>
      ${!isDyn ? `
        <div class="prop-col">
          <label><span>Spin Speed</span><span>${(obj.userData.spinSpeed || 0).toFixed(1)}</span></label>
          <input id="g-spin" type="range" min="-4" max="4" step="0.1" value="${obj.userData.spinSpeed || 0}" />
        </div>
      ` : ''}
    `;
    body.appendChild(sec);

    sec.querySelector('#g-role').addEventListener('change', (e) => {
      obj.userData.role = e.target.value;
      refreshExplorer();
      renderProperties();
      pushUndoState();
    });
    sec.querySelector('#g-shape').addEventListener('change', (e) => {
      obj.userData.colliderShape = e.target.value;
      pushUndoState();
    });
    const bindP = (sel, key, fmt) => {
      const el = sec.querySelector(sel);
      if (!el) return;
      el.addEventListener('input', (e) => {
        obj.userData[key] = Number(e.target.value);
        e.target.previousElementSibling.lastElementChild.textContent = fmt(obj.userData[key]);
      });
    };
    bindP('#g-mass', 'mass', (v) => `${v.toFixed(1)} kg`);
    bindP('#g-damp', 'damping', (v) => v.toFixed(2));
    bindP('#g-rest', 'restitution', (v) => v.toFixed(2));
    bindP('#g-fric', 'friction', (v) => v.toFixed(2));
    bindP('#g-spin', 'spinSpeed', (v) => v.toFixed(1));
    const lockRot = sec.querySelector('#g-lockrot');
    if (lockRot) {
      lockRot.addEventListener('change', (e) => {
        obj.userData.lockRotation = e.target.checked;
        pushUndoState();
      });
    }
  }

  if (showSection('script lfs code javascript behavior programming sound fx')) {
    const lang = obj.userData.scriptLang || 'lfs';
    const sec = document.createElement('div');
    sec.className = 'prop-section';
    const quickBtns = LFS_TEMPLATES.slice(0, 4)
      .map((t) => `<button class="chip-btn" data-ltpl="${t.id}">${t.label}</button>`)
      .join('');
    sec.innerHTML = `
      <div class="prop-section-title">
        <span>Script (${lang === 'js' ? 'JS' : 'LFS'})</span>
        <select id="p-script-lang" style="font-size:10px;padding:1px 4px">
          <option value="lfs" ${lang === 'lfs' ? 'selected' : ''}>LFS</option>
          <option value="js" ${lang === 'js' ? 'selected' : ''}>JS</option>
        </select>
      </div>
      ${lang === 'lfs' ? `<div class="preset-chips">${quickBtns}</div>` : ''}
      <textarea id="p-script" class="script-ta" spellcheck="false" placeholder="${lang === 'lfs' ? '# LFS Script\nspin 1.4\nfloat 0.3, 2.0' : '// obj, dt, time, api'}">${obj.userData.script || ''}</textarea>
      <div id="p-script-err" class="inline-err hidden"></div>
      <div class="preset-chips">
        <button id="p-save-script" class="chip-btn accent-chip">Apply ${lang.toUpperCase()}</button>
        <button id="p-open-studio" class="chip-btn">Open Script Studio</button>
      </div>
    `;
    body.appendChild(sec);

    sec.querySelector('#p-script-lang').addEventListener('change', (e) => {
      obj.userData.scriptLang = e.target.value;
      renderProperties();
      refreshExplorer();
      refreshFilesList();
    });

    sec.querySelectorAll('[data-ltpl]').forEach((b) => {
      b.addEventListener('click', () => {
        const tpl = LFS_TEMPLATES.find((x) => x.id === b.dataset.ltpl);
        if (!tpl) return;
        obj.userData.scriptLang = 'lfs';
        obj.userData.script = tpl.code;
        sec.querySelector('#p-script').value = tpl.code;
        sec.querySelector('#p-script-err').classList.add('hidden');
        document.getElementById('sb-script-status').textContent = 'main.lfs OK';
        refreshExplorer();
        refreshFilesList();
        showToast(`Applied LFS: ${tpl.label}`);
      });
    });

    sec.querySelector('#p-save-script').addEventListener('click', () => {
      const code = sec.querySelector('#p-script').value;
      const curLang = obj.userData.scriptLang || 'lfs';
      const errEl = sec.querySelector('#p-script-err');
      const res = validateScriptCode(code, curLang);
      if (!res.ok) {
        errEl.textContent = res.error;
        errEl.classList.remove('hidden');
        document.getElementById('sb-script-status').textContent = `${curLang.toUpperCase()} ERR`;
        logOutput(`${curLang.toUpperCase()} error on ${obj.name}: ${res.error}`);
        showToast('Check script error in Properties');
        return;
      }
      errEl.classList.add('hidden');
      obj.userData.script = code;
      document.getElementById('sb-script-status').textContent = 'main.lfs OK';
      pushUndoState();
      refreshExplorer();
      refreshFilesList();
      logOutput(`${curLang.toUpperCase()} script applied to ${obj.name}.`);
      showToast(`${curLang.toUpperCase()} script applied`);
    });

    sec.querySelector('#p-open-studio').addEventListener('click', () => {
      setWorkspaceMode('script');
    });
  }
}

// ==================== ASSETS SHELF & DRAWERS ====================
function populateAssetsShelf() {
  const wrap = document.getElementById('drawer-assets');
  wrap.innerHTML = '';

  const importBtn = document.createElement('button');
  importBtn.className = 'asset-card import-card';
  importBtn.textContent = '⬆ Import .GLB / .GLTF / .OBJ';
  importBtn.addEventListener('click', triggerModelFilePicker);
  wrap.appendChild(importBtn);

  for (const entry of getImportedAssetsList()) {
    const btn = document.createElement('button');
    btn.className = 'asset-card imported-item';
    btn.textContent = `+ ${entry.baseName} (${entry.format})`;
    btn.addEventListener('click', () => {
      const obj = addObject('imported', {
        importId: entry.importId,
        sourceFile: entry.sourceFile,
        format: entry.format,
        name: `${entry.baseName}_${objectCounter++}`
      }, true);
      selectNode(obj);
      focusOnObject(obj);
      hapticImpact('light');
    });
    wrap.appendChild(btn);
  }

  const prefabs = [
    ['bouncyBall', '⚽ Bouncy Ball'],
    ['crate', '📦 Physics Crate'],
    ['barrel', '🛢 Physics Barrel'],
    ['domino', '🧱 Domino Slab'],
    ['ramp', '📐 Tilted Ramp'],
    ['foyer', '🏠 Modern House Foyer'],
    ['spotLight', '🔦 Spot Light'],
    ['pointLight', '💡 Point Light'],
    ['fxFire', '🔥 Fire VFX'],
    ['fxSmoke', '💨 Smoke VFX'],
    ['fxSparks', '✨ Sparks VFX'],
    ['fxRain', '🌧 Rain VFX'],
    ['fxSnow', '❄ Snow VFX'],
    ['fxPortal', '🌀 Magic Portal'],
    ['deck', 'Pergola Deck'],
    ['firepit', 'Stone Fire Pit'],
    ['chair', 'Adirondack Chair'],
    ['box', 'Cube'],
    ['sphere', 'Sphere'],
    ['cylinder', 'Cylinder'],
    ['cone', 'Cone'],
    ['torus', 'Torus'],
    ['capsule', 'Capsule'],
    ['jumppad', 'Jump Pad'],
    ['coin', 'Coin'],
    ['movingPlatform', 'Moving Platform']
  ];
  for (const [kind, label] of prefabs) {
    const btn = document.createElement('button');
    btn.className = 'asset-card';
    btn.textContent = `+ ${label}`;
    btn.addEventListener('click', () => {
      const obj = addObject(kind);
      selectNode(obj);
      logOutput(`Spawned ${obj.name}`);
      hapticImpact('light');
    });
    wrap.appendChild(btn);
  }
}

function setDrawer(name) {
  const drawer = document.getElementById('bottom-drawer');
  if (activeDrawer === name) {
    activeDrawer = null;
    drawer.classList.add('hidden');
  } else {
    activeDrawer = name;
    drawer.classList.remove('hidden');
    const titles = {
      output: 'Output Console',
      assets: 'Asset Library',
      audio: 'Audio & Synth SFX Library',
      timeline: 'Keyframe Timeline'
    };
    document.getElementById('drawer-title').textContent = titles[name] || 'Output';
    document.getElementById('drawer-output').classList.toggle('hidden', name !== 'output');
    document.getElementById('drawer-assets').classList.toggle('hidden', name !== 'assets');
    document.getElementById('drawer-audio').classList.toggle('hidden', name !== 'audio');
    document.getElementById('drawer-timeline').classList.toggle('hidden', name !== 'timeline');
    if (name === 'audio') populateAudioDrawer();
  }
  document.getElementById('sb-btn-output').classList.toggle('active', activeDrawer === 'output');
  document.getElementById('sb-btn-assets').classList.toggle('active', activeDrawer === 'assets');
  document.getElementById('sb-btn-audio').classList.toggle('active', activeDrawer === 'audio');
  document.getElementById('sb-btn-timeline').classList.toggle('active', activeDrawer === 'timeline');
  setTimeout(handleResize, 30);
}

function renderTimelineMarkers() {
  const wrap = document.getElementById('tl-markers');
  wrap.innerHTML = '';
  if (!selectedNode || typeof selectedNode === 'string' || !selectedNode.userData.keyframes) return;
  for (const kf of selectedNode.userData.keyframes) {
    const el = document.createElement('div');
    el.className = 'kf-diamond';
    el.style.left = `${(kf.time / TL_DURATION) * 100}%`;
    wrap.appendChild(el);
  }
}

function addKeyframe() {
  if (!selectedNode || typeof selectedNode === 'string') return showToast('Select a 3D node to keyframe');
  const kfs = selectedNode.userData.keyframes || [];
  const t = Number(tlTime.toFixed(2));
  const entry = {
    time: t,
    pos: selectedNode.position.toArray(),
    rot: [selectedNode.rotation.x, selectedNode.rotation.y, selectedNode.rotation.z],
    scale: selectedNode.scale.toArray()
  };
  const i = kfs.findIndex((k) => Math.abs(k.time - t) < 0.08);
  if (i >= 0) kfs[i] = entry; else kfs.push(entry);
  kfs.sort((a, b) => a.time - b.time);
  selectedNode.userData.keyframes = kfs;
  renderTimelineMarkers();
  showToast(`Keyframe @ ${t.toFixed(2)}s`);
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
        const s = u * u * (3 - 2 * u);
        obj.position.set(
          THREE.MathUtils.lerp(a.pos[0], b.pos[0], s),
          THREE.MathUtils.lerp(a.pos[1], b.pos[1], s),
          THREE.MathUtils.lerp(a.pos[2], b.pos[2], s)
        );
        obj.rotation.set(
          THREE.MathUtils.lerp(a.rot[0], b.rot[0], s),
          THREE.MathUtils.lerp(a.rot[1], b.rot[1], s),
          THREE.MathUtils.lerp(a.rot[2], b.rot[2], s)
        );
        obj.scale.set(
          THREE.MathUtils.lerp(a.scale[0], b.scale[0], s),
          THREE.MathUtils.lerp(a.scale[1], b.scale[1], s),
          THREE.MathUtils.lerp(a.scale[2], b.scale[2], s)
        );
        break;
      }
    }
  }
}

// ==================== STATUS BAR & TRIANGLE COUNT ====================
function countSceneTriangles() {
  let tris = 0;
  for (const obj of sceneObjects) {
    if (!obj.visible || obj.userData.isEmitter) continue;
    obj.traverse((c) => {
      if (c.isMesh && c.geometry) {
        const g = c.geometry;
        tris += g.index ? g.index.count / 3 : (g.attributes.position ? g.attributes.position.count / 3 : 0);
      }
    });
  }
  return Math.round(tris);
}

function updateStatusBar() {
  const toolLabel = activeTool === 'translate' ? 'Move tool' : activeTool === 'rotate' ? 'Rotate tool' : activeTool === 'scale' ? 'Scale tool' : 'Select tool';
  document.getElementById('sb-tool').textContent = toolLabel;
  const selCount = selectedSet.size || (selectedNode ? 1 : 0);
  document.getElementById('sb-selected').textContent = `${selCount} selected`;
  document.getElementById('sb-nodes').textContent = `${sceneObjects.length + 2} nodes`;
  document.getElementById('sb-tris').textContent = `${countSceneTriangles().toLocaleString()} tris`;
}

// ==================== RAYCAST SELECTION & DRAG-AND-DROP ====================
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let downPos = { x: 0, y: 0 };

transformControls.addEventListener('dragging-changed', (e) => {
  orbit.enabled = !e.value && !playController.active;
  renderOptimizer.markShadowsDirty();
  if (!e.value) {
    pushUndoState();
    renderProperties();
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
      selectNode(target);
      hapticImpact('light');
    }
  } else {
    selectNode(null);
  }
});

const dropOverlay = document.getElementById('drop-overlay');
let dragDepth = 0;

viewportFrame.addEventListener('dragenter', (e) => {
  e.preventDefault();
  dragDepth++;
  dropOverlay.classList.remove('hidden');
});
viewportFrame.addEventListener('dragover', (e) => e.preventDefault());
viewportFrame.addEventListener('dragleave', (e) => {
  e.preventDefault();
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) dropOverlay.classList.add('hidden');
});
viewportFrame.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  dropOverlay.classList.add('hidden');
  const files = Array.from(e.dataTransfer?.files || []);
  if (!files.length) return;
  const audioExts = new Set(['mp3', 'wav', 'ogg', 'm4a', 'aac']);
  const audioDropped = files.filter((f) => audioExts.has(f.name.split('.').pop()?.toLowerCase() || ''));
  const otherDropped = files.filter((f) => !audioExts.has(f.name.split('.').pop()?.toLowerCase() || ''));
  if (audioDropped.length) handleAudioImport(audioDropped);
  if (otherDropped.length) handleModelImport(otherDropped);
});

// ==================== SAVE / EXPORT ====================
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function saveSceneJSON() {
  downloadBlob(new Blob([JSON.stringify(serializeScene(), null, 2)], { type: 'application/json' }), 'aether3d-project.json');
  showToast('Saved aether3d-project.json');
  logOutput('Project saved to aether3d-project.json.');
}

function exportGLB() {
  const exporter = new GLTFExporter();
  const prevShade = shadingMode;
  if (prevShade !== 'rendered') {
    shadingMode = 'rendered';
    for (const o of sceneObjects) applyShadingToObj(o);
  }
  const group = new THREE.Group();
  for (const o of sceneObjects) {
    if (!o.isLight && !o.userData.isEmitter) group.add(o.clone(true));
  }
  exporter.parse(
    group,
    (res) => {
      downloadBlob(new Blob([res], { type: 'model/gltf-binary' }), 'aether3d-scene.glb');
      showToast('Exported aether3d-scene.glb');
      logOutput('Exported binary GLB mesh.');
      if (prevShade !== 'rendered') {
        shadingMode = prevShade;
        for (const o of sceneObjects) applyShadingToObj(o);
      }
    },
    (err) => showToast(`Export error: ${err.message}`),
    { binary: true }
  );
}

// ==================== UI EVENT WIRING ====================
function closePopovers() {
  document.getElementById('main-menu-dd').classList.add('hidden');
  document.getElementById('quick-add-menu').classList.add('hidden');
}
window.addEventListener('click', closePopovers);

document.getElementById('btn-mute').addEventListener('click', () => {
  const muted = audioEngine.toggleMute();
  syncMuteButton();
  showToast(muted ? 'Audio Muted' : 'Audio Unmuted');
});

document.getElementById('btn-main-menu').addEventListener('click', (e) => {
  e.stopPropagation();
  const dd = document.getElementById('main-menu-dd');
  const open = dd.classList.contains('hidden');
  closePopovers();
  if (open) dd.classList.remove('hidden');
});

document.getElementById('btn-project').addEventListener('click', (e) => {
  e.stopPropagation();
  document.getElementById('main-menu-dd').classList.toggle('hidden');
});

document.getElementById('btn-quick-add').addEventListener('click', (e) => {
  e.stopPropagation();
  const pop = document.getElementById('quick-add-menu');
  const open = pop.classList.contains('hidden');
  closePopovers();
  if (open) pop.classList.remove('hidden');
});

document.getElementById('btn-exp-add').addEventListener('click', (e) => {
  e.stopPropagation();
  document.getElementById('quick-add-menu').classList.toggle('hidden');
});

// Build Game Modal events
document.getElementById('menu-build-game').addEventListener('click', openBuildGameModal);
document.getElementById('bg-close').addEventListener('click', () => {
  document.getElementById('build-game-modal').classList.add('hidden');
});
document.getElementById('build-game-modal').addEventListener('click', (e) => {
  if (e.target.id === 'build-game-modal') e.target.classList.add('hidden');
});
document.getElementById('bg-download').addEventListener('click', () => runBuildExport('download'));
document.getElementById('bg-preview').addEventListener('click', () => runBuildExport('preview'));

// Model, Audio, Texture & LFS import triggers
document.getElementById('menu-import-model').addEventListener('click', triggerModelFilePicker);
document.getElementById('btn-pop-import-model').addEventListener('click', triggerModelFilePicker);
document.getElementById('btn-exp-import').addEventListener('click', triggerModelFilePicker);
document.getElementById('btn-files-import').addEventListener('click', triggerModelFilePicker);
document.getElementById('menu-import-audio').addEventListener('click', triggerAudioFilePicker);
document.getElementById('menu-import-lfs').addEventListener('click', () => {
  closePopovers();
  document.getElementById('lfs-import-input').click();
});

document.getElementById('model-import-input').addEventListener('change', (e) => {
  if (e.target.files?.length) handleModelImport(e.target.files);
  e.target.value = '';
});

document.getElementById('audio-import-input').addEventListener('change', (e) => {
  if (e.target.files?.length) handleAudioImport(e.target.files);
  e.target.value = '';
});

document.getElementById('tex-import-input').addEventListener('change', async (e) => {
  const f = e.target.files?.[0];
  if (!f || !pendingTexTargetObj) return;
  try {
    const imported = await importCustomTextureFile(f);
    applyMaterialProps(pendingTexTargetObj, { texture: imported.id, color: '#ffffff' });
    pushUndoState();
    renderProperties();
    showToast(`Applied texture: ${imported.label}`);
    logOutput(`Applied custom PBR image texture "${imported.label}" to ${pendingTexTargetObj.name}.`);
  } catch (err) {
    showToast(`Texture failed: ${err.message}`);
  }
  pendingTexTargetObj = null;
  e.target.value = '';
});

document.getElementById('lfs-import-input').addEventListener('change', async (e) => {
  const f = e.target.files?.[0];
  if (!f) return;
  const target = getScriptTargetObject();
  if (!target) return showToast('Select a 3D node first');
  const code = await f.text();
  const res = validateScriptCode(code, 'lfs');
  target.userData.scriptLang = 'lfs';
  target.userData.script = code;
  selectNode(target);
  setWorkspaceMode('script');
  if (!res.ok) {
    scriptEditor.setError(res.error);
  } else {
    showToast(`Imported ${f.name} onto ${target.name}`);
  }
  refreshExplorer();
  refreshFilesList();
  e.target.value = '';
});

document.querySelectorAll('#quick-add-menu [data-add]').forEach((b) => {
  b.addEventListener('click', () => {
    const obj = addObject(b.dataset.add);
    selectNode(obj);
    closePopovers();
    hapticImpact('light');
    logOutput(`Added ${obj.name}`);
  });
});

// Top bar actions
document.getElementById('btn-undo').addEventListener('click', undo);
document.getElementById('btn-redo').addEventListener('click', redo);
document.getElementById('btn-save-quick').addEventListener('click', saveSceneJSON);
document.getElementById('btn-play').addEventListener('click', startPlayMode);
document.getElementById('btn-pause').addEventListener('click', pausePlayMode);
document.getElementById('btn-stop').addEventListener('click', stopPlayMode);
document.getElementById('btn-stop-play').addEventListener('click', stopPlayMode);

document.querySelectorAll('#workspace-modes button').forEach((b) => {
  b.addEventListener('click', () => setWorkspaceMode(b.dataset.mode));
});

// Main menu items
document.getElementById('menu-physics-playground').addEventListener('click', buildPhysicsPlayground);
document.getElementById('menu-interior-foyer').addEventListener('click', buildModernFoyerShowcase);
document.getElementById('menu-showcase').addEventListener('click', buildBackyardShowcase);
document.getElementById('menu-empty').addEventListener('click', buildEmptyFloor);
document.getElementById('menu-save-json').addEventListener('click', saveSceneJSON);
document.getElementById('menu-load-json').addEventListener('click', () => document.getElementById('file-import-input').click());
document.getElementById('menu-export-glb').addEventListener('click', exportGLB);
document.querySelectorAll('[data-quality]').forEach((b) => {
  b.addEventListener('click', () => applyQualityLevel(Number(b.dataset.quality)));
});
document.getElementById('file-import-input').addEventListener('change', async (e) => {
  const f = e.target.files?.[0];
  if (!f) return;
  try {
    loadSceneData(JSON.parse(await f.text()));
    showToast(`Opened ${f.name}`);
  } catch {
    showToast('Invalid JSON project');
  }
  e.target.value = '';
});

// Left panel tabs & close
function setLeftTab(tab) {
  document.getElementById('left-panel').classList.remove('closed');
  document.querySelectorAll('[data-left-tab]').forEach((b) => b.classList.toggle('active', b.dataset.leftTab === tab));
  document.getElementById('view-explorer').classList.toggle('hidden', tab !== 'explorer');
  document.getElementById('view-files').classList.toggle('hidden', tab !== 'files');
  document.getElementById('sb-btn-explorer').classList.toggle('active', tab === 'explorer');
  document.getElementById('sb-btn-files').classList.toggle('active', tab === 'files');
  if (tab === 'files') refreshFilesList();
  setTimeout(handleResize, 30);
}

document.querySelectorAll('[data-left-tab]').forEach((b) => b.addEventListener('click', () => setLeftTab(b.dataset.leftTab)));
document.getElementById('btn-close-left').addEventListener('click', () => {
  document.getElementById('left-panel').classList.add('closed');
  document.getElementById('sb-btn-explorer').classList.remove('active');
  document.getElementById('sb-btn-files').classList.remove('active');
  setTimeout(handleResize, 30);
});
document.getElementById('btn-close-right').addEventListener('click', () => {
  document.getElementById('right-panel').classList.add('closed');
  document.getElementById('sb-btn-properties').classList.remove('active');
  setTimeout(handleResize, 30);
});

document.getElementById('btn-exp-focus-search').addEventListener('click', () => document.getElementById('explorer-search').focus());
document.getElementById('explorer-search').addEventListener('input', refreshExplorer);
document.getElementById('props-filter').addEventListener('input', renderProperties);

// Bottom status bar toggles
document.getElementById('sb-btn-explorer').addEventListener('click', () => {
  const lp = document.getElementById('left-panel');
  if (!lp.classList.contains('closed') && !document.getElementById('view-explorer').classList.contains('hidden')) {
    lp.classList.add('closed');
    document.getElementById('sb-btn-explorer').classList.remove('active');
    setTimeout(handleResize, 30);
  } else {
    setLeftTab('explorer');
  }
});
document.getElementById('sb-btn-files').addEventListener('click', () => {
  const lp = document.getElementById('left-panel');
  if (!lp.classList.contains('closed') && !document.getElementById('view-files').classList.contains('hidden')) {
    lp.classList.add('closed');
    document.getElementById('sb-btn-files').classList.remove('active');
    setTimeout(handleResize, 30);
  } else {
    setLeftTab('files');
  }
});
document.getElementById('sb-btn-properties').addEventListener('click', () => {
  const rp = document.getElementById('right-panel');
  const closed = rp.classList.toggle('closed');
  document.getElementById('sb-btn-properties').classList.toggle('active', !closed);
  setTimeout(handleResize, 30);
});
document.getElementById('sb-btn-output').addEventListener('click', () => setDrawer('output'));
document.getElementById('sb-btn-assets').addEventListener('click', () => setDrawer('assets'));
document.getElementById('sb-btn-audio').addEventListener('click', () => setDrawer('audio'));
document.getElementById('sb-btn-timeline').addEventListener('click', () => setDrawer('timeline'));
document.getElementById('btn-close-drawer').addEventListener('click', () => setDrawer(activeDrawer));

// Viewport floating pills
function setTool(tool) {
  activeTool = tool;
  document.querySelectorAll('#left-gizmo-pill [data-tool]').forEach((b) => b.classList.toggle('active', b.dataset.tool === tool));
  if (tool === 'select') {
    transformControls.enabled = false;
    transformControls.visible = false;
  } else {
    transformControls.enabled = true;
    transformControls.visible = !!selectedNode && typeof selectedNode !== 'string';
    transformControls.setMode(tool);
  }
  updateStatusBar();
}
document.querySelectorAll('#left-gizmo-pill [data-tool]').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));

document.getElementById('btn-snap').addEventListener('click', (e) => {
  snapEnabled = !snapEnabled;
  transformControls.setTranslationSnap(snapEnabled ? 0.5 : null);
  transformControls.setRotationSnap(snapEnabled ? THREE.MathUtils.degToRad(15) : null);
  e.currentTarget.classList.toggle('active', snapEnabled);
});
document.getElementById('btn-space').addEventListener('click', (e) => {
  const next = transformControls.space === 'world' ? 'local' : 'world';
  transformControls.setSpace(next);
  e.currentTarget.classList.toggle('active', next === 'local');
  showToast(`Space: ${next.toUpperCase()}`);
});

document.getElementById('btn-focus').addEventListener('click', () => focusOnObject(selectedNode));

document.getElementById('btn-toggle-volumetric').addEventListener('click', () => {
  volumetricEnabled = !volumetricEnabled;
  syncPostProcessFlags();
  if (selectedNode === 'environment') renderProperties();
  showToast(`Volumetric Fog & Rays: ${volumetricEnabled ? 'ON' : 'OFF'}`);
});

document.getElementById('btn-toggle-bloom').addEventListener('click', () => {
  bloomEnabled = !bloomEnabled;
  syncPostProcessFlags();
  if (selectedNode === 'environment') renderProperties();
  showToast(`Bloom: ${bloomEnabled ? 'ON' : 'OFF'}`);
});

document.getElementById('btn-toggle-grid').addEventListener('click', (e) => {
  gridHelper.visible = !gridHelper.visible;
  e.currentTarget.classList.toggle('active-soft', gridHelper.visible);
});

document.getElementById('btn-cycle-shade').addEventListener('click', () => {
  const nextIdx = (SHADING_ORDER.indexOf(shadingMode) + 1) % SHADING_ORDER.length;
  shadingMode = SHADING_ORDER[nextIdx];
  for (const o of sceneObjects) applyShadingToObj(o);
  showToast(`Shading: ${shadingMode.toUpperCase()}`);
});

document.getElementById('btn-cam-persp').addEventListener('click', (e) => {
  camViewIdx = (camViewIdx + 1) % CAM_VIEWS.length;
  const label = CAM_VIEWS[camViewIdx];
  e.currentTarget.textContent = label;
  const t = orbit.target.clone();
  if (label === 'Top') camera.position.set(t.x, t.y + 22, t.z + 0.01);
  else if (label === 'Front') camera.position.set(t.x, t.y + 2.5, t.z + 17);
  else if (label === 'Side') camera.position.set(t.x + 17, t.y + 2.5, t.z);
  else camera.position.set(t.x + 11.2, t.y + 8.3, t.z + 12.8);
  orbit.update();
});

document.getElementById('btn-del').addEventListener('click', deleteSelected);
document.getElementById('btn-dup').addEventListener('click', duplicateSelected);

// Timeline events
const scrubber = document.getElementById('tl-scrubber');
scrubber.addEventListener('input', (e) => {
  tlTime = Number(e.target.value);
  evaluateKeyframesAt(tlTime);
  renderOptimizer.markShadowsDirty();
  document.getElementById('tl-time-label').textContent = `${tlTime.toFixed(2)}s / ${TL_DURATION.toFixed(2)}s`;
});
document.getElementById('tl-play').addEventListener('click', (e) => {
  tlPlaying = !tlPlaying;
  e.currentTarget.textContent = tlPlaying ? '❚❚ Pause' : '▶ Play';
});
document.getElementById('tl-stop').addEventListener('click', () => {
  tlPlaying = false;
  tlTime = 0;
  document.getElementById('tl-play').textContent = '▶ Play';
  evaluateKeyframesAt(0);
  renderOptimizer.markShadowsDirty();
  scrubber.value = '0';
  document.getElementById('tl-time-label').textContent = `0.00s / ${TL_DURATION.toFixed(2)}s`;
});
document.getElementById('tl-keyframe').addEventListener('click', addKeyframe);
document.getElementById('tl-clear').addEventListener('click', () => {
  if (selectedNode && typeof selectedNode !== 'string') {
    selectedNode.userData.keyframes = [];
    renderTimelineMarkers();
  }
});

// Keyboard shortcuts
window.addEventListener('keydown', (e) => {
  if (playController.active) return;
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
  else if (e.shiftKey && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicateSelected(); }
  else if (e.key === 'Delete' || e.key === 'Backspace') deleteSelected();
  else if (activeWorkspaceMode !== 'ui' && activeWorkspaceMode !== 'script') {
    if (e.key.toLowerCase() === 'q') setTool('select');
    else if (e.key.toLowerCase() === 'w') setTool('translate');
    else if (e.key.toLowerCase() === 'e') setTool('rotate');
    else if (e.key.toLowerCase() === 's') setTool('scale');
    else if (e.key.toLowerCase() === 'f') focusOnObject(selectedNode);
    else if (e.key.toLowerCase() === 'i') addKeyframe();
  }
});

// ==================== RESIZE & BOOT ====================
function handleResize() {
  if (activeWorkspaceMode === 'script' || activeWorkspaceMode === 'ui') return;
  const w = Math.max(1, viewportFrame.clientWidth);
  const h = Math.max(1, viewportFrame.clientHeight);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  bloomPass.setSize(w, h);
  volumetricPass.setSize(Math.floor(w * renderer.getPixelRatio()), Math.floor(h * renderer.getPixelRatio()));
}
window.addEventListener('resize', handleResize);
new ResizeObserver(handleResize).observe(viewportFrame);

syncMuteButton();
initUIStudioControls();
initScriptStudioUI();
populateAssetsShelf();
populateAudioDrawer();
applyQualityLevel(2);
buildBackyardShowcase();
refreshUILayersList();
refreshFilesList();
handleResize();

if (window.innerWidth < 640) {
  document.getElementById('left-panel').classList.add('closed');
  document.getElementById('right-panel').classList.add('closed');
  document.getElementById('sb-btn-explorer').classList.remove('active');
  document.getElementById('sb-btn-properties').classList.remove('active');
}

// ==================== RENDER LOOP ====================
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
    document.getElementById('top-fps').textContent = `${fps} fps`;
    const callsEl = document.getElementById('sb-calls');
    if (callsEl) callsEl.textContent = `${renderer.info.render.calls} calls`;
    fpsFrames = 0;
    fpsAccum = 0;
  }

  if (!playController.paused) {
    for (const anim of animationMixers.values()) {
      if (anim.playing) anim.mixer.update(dt);
    }
    for (const obj of sceneObjects) {
      if (obj.userData.isEmitter) updateParticleEmitter(obj, dt);
    }
  }

  const viewportVisible = activeWorkspaceMode !== 'script' && activeWorkspaceMode !== 'ui';

  if (playController.active) {
    playController.update(dt);
  } else if (viewportVisible) {
    orbit.update();
    if (tlPlaying) {
      tlTime += dt;
      if (tlTime >= TL_DURATION) {
        if (document.getElementById('tl-loop').checked) tlTime %= TL_DURATION;
        else { tlTime = TL_DURATION; tlPlaying = false; document.getElementById('tl-play').textContent = '▶ Play'; }
      }
      evaluateKeyframesAt(tlTime);
      scrubber.value = String(tlTime);
      document.getElementById('tl-time-label').textContent = `${tlTime.toFixed(2)}s / ${TL_DURATION.toFixed(2)}s`;
    }
    if (selectedNode && typeof selectedNode !== 'string' && selectionBox.visible) {
      updateSelectionBoxTarget(selectedNode);
    }
  }

  if (viewportVisible) {
    renderOptimizer.tick(dt, {
      isPlaying: playController.active && !playController.paused,
      isTimelinePlaying: tlPlaying,
      isDragging: transformControls.dragging
    });

    const useComposer = shadingMode === 'rendered' && (volumetricPass.enabled || bloomPass.enabled);
    if (useComposer) {
      composer.render(dt);
    } else {
      renderer.render(scene, camera);
    }

    if (!playController.active) {
      viewCube.update();
    }
  }
}

animate();
