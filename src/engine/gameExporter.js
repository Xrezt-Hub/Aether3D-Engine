import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { transpileLFS } from './lfs.js';
import { SKY_PRESETS } from './scenePresets.js';
import { PARTICLE_PRESETS } from './particleEmitter.js';
import { getImportedAssetEntry } from './modelImporter.js';

/**
 * Aether3D Standalone Playable HTML Game Exporter
 * Packages the full 3D scene (including architectural prefabs, PBR materials, procedural textures,
 * imported GLB/OBJ models, keyframes), 3D Particle Emitters, pre-transpiled LFS/JS scripts,
 * 2D HUD overlays, and Web Audio Synth + Custom Audio into a single standalone .html game file.
 */

function escapeHtmlText(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function safeJsonForScript(obj) {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function exportTemplateToBase64GLB(templateObj, animations = []) {
  const exporter = new GLTFExporter();
  const glbBuffer = await new Promise((resolve, reject) => {
    exporter.parse(
      templateObj,
      (res) => resolve(res),
      (err) => reject(err),
      { binary: true, animations }
    );
  });
  return arrayBufferToBase64(glbBuffer);
}

export async function buildStandaloneGameHTML({
  title = 'Aether3D Game',
  subtitle = 'Built with Aether3D Engine & LFS',
  showStartScreen = true,
  includeImportedModels = true,
  includeCustomAudio = true,
  quality = 'high',
  sceneData,
  worldSettings,
  audioEngine
}) {
  const warnings = [];
  const data = JSON.parse(JSON.stringify(sceneData || { objects: [] }));

  // 1. Pre-transpile all LFS object scripts into fast executable JS
  for (const obj of data.objects || []) {
    if (obj.script && obj.script.trim() && (obj.scriptLang || 'lfs') === 'lfs') {
      try {
        obj.compiledLfsJs = transpileLFS(obj.script);
      } catch (err) {
        warnings.push(`Skipped broken LFS script on "${obj.name}": ${err.message}`);
        obj.compiledLfsJs = '';
      }
    }
  }

  // 2. Pre-transpile any custom LFS code on 2D HUD buttons
  if (data.ui && Array.isArray(data.ui.elements)) {
    for (const el of data.ui.elements) {
      if (el.type === 'button' && el.action === 'lfs' && el.lfsCode && el.lfsCode.trim()) {
        try {
          el.compiledLfsJs = transpileLFS(el.lfsCode);
        } catch (err) {
          warnings.push(`Skipped broken HUD button LFS on "${el.name}": ${err.message}`);
          el.compiledLfsJs = '';
        }
      }
    }
  }

  // 3. Optionally embed imported 3D models (.GLB/.GLTF/.OBJ) as base64 GLB payloads
  const importedGlbs = {};
  if (includeImportedModels) {
    const seenIds = new Set();
    for (const obj of data.objects || []) {
      if (obj.kind === 'imported' && obj.importId && !seenIds.has(obj.importId)) {
        seenIds.add(obj.importId);
        const entry = getImportedAssetEntry(obj.importId);
        if (entry && entry.template) {
          try {
            importedGlbs[obj.importId] = await exportTemplateToBase64GLB(
              entry.template,
              entry.animations || []
            );
          } catch (err) {
            warnings.push(`Could not embed 3D model "${entry.sourceFile}": ${err.message}`);
          }
        }
      }
    }
  }

  // 4. Optionally embed imported custom audio files as base64
  const customAudio = includeCustomAudio && audioEngine
    ? audioEngine.exportCustomAudioData()
    : [];

  const payload = {
    meta: {
      title: String(title || 'Aether3D Game').trim(),
      subtitle: String(subtitle || '').trim(),
      showStartScreen: !!showStartScreen,
      quality
    },
    world: {
      presetKey: data.worldPreset || 'studioDaylight',
      presets: SKY_PRESETS,
      exposure: worldSettings?.exposure ?? 1.05,
      fogDensity: worldSettings?.fogDensity ?? 0.0042,
      bloomEnabled: !!worldSettings?.bloomEnabled,
      bloomStrength: worldSettings?.bloomStrength ?? 0.2,
      bloomThreshold: worldSettings?.bloomThreshold ?? 0.95,
      sunColor: worldSettings?.sunColor || '#fff6ea',
      sunIntensity: worldSettings?.sunIntensity ?? 2.85,
      sunPos: worldSettings?.sunPos || [22, 34, 18]
    },
    particlePresets: PARTICLE_PRESETS,
    ui: data.ui || { showInPlayMode: true, elements: [] },
    objects: data.objects || [],
    importedGlbs,
    customAudio,
    masterVolume: audioEngine ? audioEngine.getMasterVolume() : 0.8
  };

  const safeTitle = escapeHtmlText(payload.meta.title);
  const safeSub = escapeHtmlText(payload.meta.subtitle);
  const embeddedJson = safeJsonForScript(payload);

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />
  <meta name="theme-color" content="#0b0d13" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <title>${safeTitle}</title>
  <style>
    * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; user-select: none; }
    html, body {
      margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden;
      background: #0b0d13; color: #f8fafc;
      font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif;
    }
    #game-canvas { width: 100%; height: 100%; display: block; touch-action: none; }
    .hidden { display: none !important; }

    /* START OVERLAY */
    #start-screen {
      position: fixed; inset: 0; z-index: 60;
      background: radial-gradient(circle at 50% 40%, rgba(20, 26, 38, 0.72), rgba(8, 10, 16, 0.94));
      backdrop-filter: blur(12px);
      display: flex; align-items: center; justify-content: center; padding: 20px;
    }
    .start-card {
      max-width: 440px; width: 100%;
      background: rgba(17, 21, 30, 0.92);
      border: 1px solid rgba(255,255,255,0.14);
      border-radius: 18px; padding: 28px 24px; text-align: center;
      box-shadow: 0 28px 70px rgba(0,0,0,0.65);
      display: flex; flex-direction: column; align-items: center; gap: 12px;
    }
    .start-badge {
      font-size: 10px; font-weight: 800; letter-spacing: 0.12em; text-transform: uppercase;
      padding: 4px 10px; border-radius: 99px;
      background: rgba(56,189,248,0.16); color: #7dd3fc; border: 1px solid rgba(56,189,248,0.35);
    }
    .start-card h1 { margin: 4px 0 0; font-size: 26px; font-weight: 800; letter-spacing: -0.02em; }
    .start-card p { margin: 0; color: #94a3b8; font-size: 13px; line-height: 1.45; }
    .start-controls {
      width: 100%; background: rgba(255,255,255,0.035); border: 1px solid rgba(255,255,255,0.08);
      border-radius: 10px; padding: 10px 12px; font-size: 11.5px; color: #cbd5e1; line-height: 1.55;
    }
    #btn-start-play {
      margin-top: 6px; width: 100%; height: 46px; border: none; border-radius: 12px;
      background: linear-gradient(135deg, #22c55e, #10b981); color: #03150a;
      font-size: 15px; font-weight: 800; letter-spacing: 0.04em; cursor: pointer;
      box-shadow: 0 10px 28px rgba(34,197,94,0.35);
    }
    #btn-start-play:active { transform: scale(0.98); }

    /* TOP MINI UTILITY BAR */
    #top-bar {
      position: fixed; top: calc(10px + env(safe-area-inset-top, 0px)); right: calc(12px + env(safe-area-inset-right, 0px));
      z-index: 40; display: flex; align-items: center; gap: 6px;
    }
    .mini-pill {
      height: 32px; padding: 0 11px; border-radius: 99px;
      background: rgba(15, 18, 25, 0.78); backdrop-filter: blur(10px);
      border: 1px solid rgba(255,255,255,0.14); color: #f8fafc;
      font-size: 11.5px; font-weight: 600; cursor: pointer;
      display: inline-flex; align-items: center; justify-content: center; gap: 5px;
    }
    .mini-pill:hover { background: rgba(30, 36, 48, 0.9); }

    /* CUSTOM 2D HUD LAYER */
    #custom-hud-layer {
      position: fixed; inset: 0; pointer-events: none; z-index: 25; overflow: hidden;
    }
    .hud-runtime-node { position: absolute; pointer-events: none; }
    .hud-runtime-node.interactive { pointer-events: auto; cursor: pointer; touch-action: none; }
    .hud-runtime-node.interactive.pressed { transform: scale(0.94); filter: brightness(1.18); }
    .hud-bar-track { position: relative; width: 100%; height: 100%; overflow: hidden; border: 1px solid rgba(255,255,255,0.16); }
    .hud-bar-fill { height: 100%; transition: width 0.14s ease; }
    .hud-bar-text {
      position: absolute; inset: 0; display: flex; align-items: center; justify-content: space-between;
      padding: 0 9px; font-size: 11px; font-weight: 700; text-shadow: 0 1px 3px rgba(0,0,0,0.75);
    }
    .hud-label-box {
      width: 100%; height: 100%; display: flex; align-items: center; justify-content: center;
      padding: 0 10px; border: 1px solid rgba(255,255,255,0.14);
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .hud-button-box {
      width: 100%; height: 100%; display: flex; align-items: center; justify-content: center;
      font-weight: 700; border: 1px solid rgba(255,255,255,0.22); box-shadow: 0 6px 18px rgba(0,0,0,0.35);
    }
    .hud-panel-box { width: 100%; height: 100%; backdrop-filter: blur(8px); }
    .hud-crosshair { width: 100%; height: 100%; position: relative; display: flex; align-items: center; justify-content: center; }
    .hud-crosshair .ch-h { position: absolute; width: 100%; height: 2px; box-shadow: 0 0 4px rgba(0,0,0,0.85); }
    .hud-crosshair .ch-v { position: absolute; height: 100%; width: 2px; box-shadow: 0 0 4px rgba(0,0,0,0.85); }

    /* SAY / TOAST FEED */
    #msg-feed {
      position: fixed; bottom: calc(20px + env(safe-area-inset-bottom, 0px)); left: 50%; transform: translateX(-50%);
      z-index: 45; display: flex; flex-direction: column; align-items: center; gap: 6px; pointer-events: none;
    }
    .msg-toast {
      background: rgba(15, 19, 27, 0.88); backdrop-filter: blur(10px);
      border: 1px solid rgba(255,255,255,0.16); color: #f8fafc;
      padding: 7px 14px; border-radius: 99px; font-size: 12px; font-weight: 600;
      box-shadow: 0 8px 24px rgba(0,0,0,0.45);
    }

    /* TOUCH CONTROLS */
    #touch-controls { position: fixed; inset: 0; pointer-events: none; z-index: 30; }
    #joystick-zone {
      position: absolute; left: calc(16px + env(safe-area-inset-left, 0px)); bottom: calc(18px + env(safe-area-inset-bottom, 0px));
      width: 124px; height: 124px; pointer-events: auto; touch-action: none;
      display: flex; align-items: center; justify-content: center;
    }
    #joystick-base {
      width: 102px; height: 102px; border-radius: 50%;
      background: rgba(15, 18, 24, 0.48); border: 1.5px solid rgba(255,255,255,0.34);
      display: flex; align-items: center; justify-content: center;
    }
    #joystick-knob { width: 42px; height: 42px; border-radius: 50%; background: rgba(248,250,252,0.9); }
    #touch-look-zone {
      position: fixed; top: 54px; right: 0; width: 55%; bottom: 110px;
      pointer-events: auto; touch-action: none;
    }
    #touch-action-btns {
      position: absolute; right: calc(18px + env(safe-area-inset-right, 0px)); bottom: calc(20px + env(safe-area-inset-bottom, 0px));
      display: flex; align-items: flex-end; gap: 10px; pointer-events: auto;
    }
    .touch-btn {
      border-radius: 50%; border: 1.5px solid rgba(255,255,255,0.32);
      background: rgba(15,18,24,0.62); color: #fff; font-weight: 700; cursor: pointer; touch-action: none;
    }
    .touch-btn.primary { width: 66px; height: 66px; font-size: 12px; }
    .touch-btn.secondary { width: 50px; height: 50px; font-size: 10.5px; }
    .touch-btn.pressed { background: #f8fafc; color: #0c0e12; }
    @media (hover: hover) and (pointer: fine) {
      #joystick-zone, #touch-action-btns { opacity: 0.35; }
      #joystick-zone:hover, #touch-action-btns:hover { opacity: 0.95; }
    }
  </style>
  <script type="importmap">
  {
    "imports": {
      "three": "https://cdn.jsdelivr.net/npm/three@0.160.1/build/three.module.js",
      "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.160.1/examples/jsm/"
    }
  }
  </script>
</head>
<body>
  <canvas id="game-canvas"></canvas>

  <div id="custom-hud-layer"></div>

  <div id="top-bar">
    <button id="btn-cam" class="mini-pill" title="Toggle Camera (V)">3rd Person</button>
    <button id="btn-mute" class="mini-pill" title="Toggle Mute (M)">🔊</button>
    <button id="btn-restart" class="mini-pill" title="Restart Game (R)">↻</button>
    <button id="btn-fs" class="mini-pill" title="Fullscreen">⛶</button>
  </div>

  <div id="touch-controls">
    <div id="joystick-zone"><div id="joystick-base"><div id="joystick-knob"></div></div></div>
    <div id="touch-look-zone"></div>
    <div id="touch-action-btns">
      <button id="btn-sprint" class="touch-btn secondary">RUN</button>
      <button id="btn-jump" class="touch-btn primary">JUMP</button>
    </div>
  </div>

  <div id="msg-feed"></div>

  <div id="start-screen" class="${payload.meta.showStartScreen ? '' : 'hidden'}">
    <div class="start-card">
      <span class="start-badge">Aether3D Engine</span>
      <h1>${safeTitle}</h1>
      <p>${safeSub || 'Playable 3D Game exported from Aether3D Studio'}</p>
      <div class="start-controls">
        <strong>Desktop:</strong> WASD / Arrows Move &bull; Space Jump (x2) &bull; Shift Sprint &bull; Drag Look &bull; V Camera<br/>
        <strong>Mobile:</strong> Left Joystick Move &bull; Right Drag Look &bull; JUMP / RUN Buttons
      </div>
      <button id="btn-start-play">▶ PLAY GAME</button>
    </div>
  </div>

  <script id="aether-game-data" type="application/json">${embeddedJson}</script>

  <script type="module">
    import * as THREE from 'three';
    import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
    import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
    import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
    import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
    import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
    import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
    import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

    const GAME_DATA = JSON.parse(document.getElementById('aether-game-data').textContent);

    function showMessage(text) {
      const feed = document.getElementById('msg-feed');
      const el = document.createElement('div');
      el.className = 'msg-toast';
      el.textContent = String(text ?? '');
      feed.appendChild(el);
      while (feed.children.length > 4) feed.firstElementChild.remove();
      setTimeout(() => el.remove(), 3200);
    }

    // ==================== WEB AUDIO SYNTH + CUSTOM AUDIO ====================
    const SOUND_ALIASES = {
      damage:'hit', hurt:'hit', boom:'explosion', blast:'explosion',
      pickup:'coin', powerup:'heal', boing:'bounce', zap:'laser',
      bell:'chime', tap:'click', victory:'win', fanfare:'win'
    };

    class StandaloneAudio {
      constructor(masterVol = 0.8) {
        this.ctx = null;
        this.masterGain = null;
        this.muted = false;
        this.masterVolume = masterVol;
        this.noiseBuffer = null;
        this.customBuffers = new Map();
        this.activeSources = new Set();
        this.decoded = false;
      }
      ensure() {
        if (!this.ctx) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return null;
          this.ctx = new AC();
          this.masterGain = this.ctx.createGain();
          this.masterGain.gain.value = this.muted ? 0 : this.masterVolume;
          this.masterGain.connect(this.ctx.destination);
        }
        if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        if (!this.decoded) {
          this.decoded = true;
          this.decodeEmbedded();
        }
        return this.ctx;
      }
      async decodeEmbedded() {
        if (!this.ctx || !GAME_DATA.customAudio?.length) return;
        for (const item of GAME_DATA.customAudio) {
          try {
            const bin = atob(item.base64);
            const arr = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
            const buf = await this.ctx.decodeAudioData(arr.buffer);
            this.customBuffers.set(item.id.toLowerCase(), buf);
            this.customBuffers.set(item.name.toLowerCase(), buf);
          } catch {}
        }
      }
      getNoise(ctx) {
        if (this.noiseBuffer) return this.noiseBuffer;
        const len = ctx.sampleRate * 1.1;
        const b = ctx.createBuffer(1, len, ctx.sampleRate);
        const d = b.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        this.noiseBuffer = b;
        return b;
      }
      toggleMute() {
        this.muted = !this.muted;
        if (this.masterGain && this.ctx) {
          this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.masterVolume, this.ctx.currentTime, 0.015);
        }
        return this.muted;
      }
      stop(name) {
        const key = name ? String(name).trim().toLowerCase().replace(/\\.[^/.]+$/, '') : null;
        for (const s of Array.from(this.activeSources)) {
          if (!key || s.key === key) {
            try { s.src.stop(); } catch {}
            this.activeSources.delete(s);
          }
        }
      }
      play(name = 'chime', volume = 0.85, loop = false) {
        if (this.muted) return;
        const ctx = this.ensure();
        if (!ctx || !this.masterGain) return;
        const raw = String(name || 'chime').trim().toLowerCase();
        const stem = raw.replace(/\\.[^/.]+$/, '');
        const vol = Math.max(0, Math.min(1.5, Number(volume ?? 0.85)));

        const customBuf = this.customBuffers.get(raw) || this.customBuffers.get(stem);
        if (customBuf) {
          const src = ctx.createBufferSource();
          src.buffer = customBuf;
          src.loop = !!loop;
          const g = ctx.createGain();
          g.gain.value = vol;
          src.connect(g);
          g.connect(this.masterGain);
          const h = { key: stem, src };
          this.activeSources.add(h);
          src.onended = () => this.activeSources.delete(h);
          src.start(0);
          return;
        }

        const preset = SOUND_ALIASES[stem] || stem;
        const now = ctx.currentTime;
        const out = ctx.createGain();
        out.gain.value = vol;
        out.connect(this.masterGain);
        const tone = (type, f0, f1, dur, off = 0, peak = 0.35) => {
          const t0 = now + off;
          const o = ctx.createOscillator();
          const g = ctx.createGain();
          o.type = type;
          o.frequency.setValueAtTime(f0, t0);
          if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.linearRampToValueAtTime(peak, t0 + Math.min(0.015, dur * 0.2));
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
          o.connect(g); g.connect(out);
          o.start(t0); o.stop(t0 + dur + 0.02);
        };
        const noise = (dur, f0, f1, peak = 0.35) => {
          const s = ctx.createBufferSource();
          s.buffer = this.getNoise(ctx);
          const flt = ctx.createBiquadFilter();
          flt.type = 'lowpass';
          flt.frequency.setValueAtTime(f0, now);
          flt.frequency.exponentialRampToValueAtTime(Math.max(40, f1), now + dur);
          const g = ctx.createGain();
          g.gain.setValueAtTime(peak, now);
          g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
          s.connect(flt); flt.connect(g); g.connect(out);
          s.start(now); s.stop(now + dur + 0.02);
        };

        if (preset === 'jump') { tone('triangle',220,560,0.16,0,0.32); tone('sine',330,720,0.12,0.02,0.14); }
        else if (preset === 'bounce') { tone('sine',160,760,0.26,0,0.42); tone('triangle',240,920,0.22,0.03,0.22); }
        else if (preset === 'coin') { tone('sine',987.77,987.77,0.08,0,0.3); tone('triangle',1318.51,1318.51,0.24,0.075,0.34); }
        else if (preset === 'heal') { tone('sine',523.25,523.25,0.18,0,0.22); tone('sine',659.25,659.25,0.2,0.07,0.24); tone('sine',783.99,783.99,0.24,0.14,0.25); tone('triangle',1046.5,1046.5,0.34,0.21,0.22); }
        else if (preset === 'hit') { tone('sawtooth',165,48,0.18,0,0.38); noise(0.14,1400,180,0.35); }
        else if (preset === 'explosion') { tone('sine',120,28,0.52,0,0.55); tone('sawtooth',85,24,0.42,0,0.25); noise(0.62,1800,95,0.52); }
        else if (preset === 'laser') { tone('sawtooth',1180,180,0.18,0,0.26); tone('square',880,140,0.15,0.01,0.12); }
        else if (preset === 'click') { tone('triangle',680,320,0.045,0,0.24); }
        else if (preset === 'win') { tone('triangle',523.25,523.25,0.14,0,0.28); tone('triangle',659.25,659.25,0.14,0.11,0.28); tone('triangle',783.99,783.99,0.14,0.22,0.3); tone('sine',1046.5,1046.5,0.48,0.33,0.36); }
        else { tone('sine',880,880,0.38,0,0.28); tone('triangle',1760,1760,0.26,0.015,0.12); }
      }
    }
    const audio = new StandaloneAudio(GAME_DATA.masterVolume ?? 0.8);

    // ==================== PROCEDURAL TEXTURES ====================
    const texCache = new Map();
    function getProceduralTexture(id, repeat = 2) {
      if (!id || id === 'none') return null;
      const key = id + ':' + repeat;
      if (texCache.has(key)) return texCache.get(key);
      const size = 512;
      const c = document.createElement('canvas'); c.width = size; c.height = size;
      const ctx = c.getContext('2d');
      if (id === 'grid') {
        ctx.fillStyle = '#202634'; ctx.fillRect(0,0,size,size);
        for (let y=0;y<size;y+=64) for (let x=0;x<size;x+=64) {
          ctx.fillStyle = ((x/64+y/64)%2===0) ? '#252d3e' : '#1b202e';
          ctx.fillRect(x,y,64,64);
        }
        ctx.strokeStyle = 'rgba(56,189,248,0.35)'; ctx.lineWidth = 2;
        for (let i=0;i<=size;i+=64) { ctx.beginPath(); ctx.moveTo(i,0); ctx.lineTo(i,size); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0,i); ctx.lineTo(size,i); ctx.stroke(); }
      } else if (id === 'wood') {
        ctx.fillStyle = '#7c4e2d'; ctx.fillRect(0,0,size,size);
        for (let y=0;y<size;y+=64) {
          const tone = ((y/64)%3)*10-10;
          ctx.fillStyle = \`rgb(\${124+tone},\${78+tone},\${45+tone})\`;
          ctx.fillRect(0,y,size,62);
          ctx.fillStyle = '#2d1a0d'; ctx.fillRect(0,y+62,size,2);
        }
      } else if (id === 'brick') {
        ctx.fillStyle = '#3c3e45'; ctx.fillRect(0,0,size,size);
        for (let r=0;r<8;r++) for (let col=-1;col<=4;col++) {
          const x = col*128 + (r%2)*64, y = r*64;
          const s = 115 + ((r*31+col*17)%35);
          ctx.fillStyle = \`rgb(\${s+25},\${s-10},\${s-25})\`;
          ctx.fillRect(x+4,y+4,120,56);
        }
      } else if (id === 'hex') {
        ctx.fillStyle = '#111827'; ctx.fillRect(0,0,size,size);
        const r = 34, dx = r*1.5, dy = r*Math.sqrt(3);
        for (let row=-1;row<size/dy+2;row++) for (let col=-1;col<size/dx+2;col++) {
          const cx = col*dx, cy = row*dy + (col%2?dy/2:0);
          ctx.beginPath();
          for (let i=0;i<6;i++) { const a=(Math.PI/3)*i; const px=cx+Math.cos(a)*(r-2), py=cy+Math.sin(a)*(r-2); i?ctx.lineTo(px,py):ctx.moveTo(px,py); }
          ctx.closePath(); ctx.fillStyle='#1f293d'; ctx.fill(); ctx.strokeStyle='#38bdf8'; ctx.lineWidth=2; ctx.stroke();
        }
      } else if (id === 'metal') {
        ctx.fillStyle = '#9aa3b2'; ctx.fillRect(0,0,size,size);
        for (let i=0;i<1600;i++) { const v=125+Math.floor(Math.random()*65); ctx.fillStyle=\`rgba(\${v},\${v+4},\${v+12},0.28)\`; ctx.fillRect(0,Math.random()*size,size,1.2); }
      } else if (id === 'carbon') {
        ctx.fillStyle = '#14171f'; ctx.fillRect(0,0,size,size);
        for (let y=0;y<size;y+=16) for (let x=0;x<size;x+=16) {
          ctx.fillStyle = ((x/16+y/16)%2===0) ? '#2a3140' : '#181e28';
          ctx.fillRect(x+1,y+1,14,14);
        }
      } else {
        ctx.fillStyle = '#e5e7eb'; ctx.fillRect(0,0,size,size);
      }
      const tex = new THREE.CanvasTexture(c);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeat, repeat);
      tex.colorSpace = THREE.SRGBColorSpace;
      texCache.set(key, tex);
      return tex;
    }

    // ==================== ARCHITECTURAL PREFABS ====================
    function addBox(parent, w, h, d, x, y, z, mat, rx=0, ry=0, rz=0) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w,h,d), mat);
      m.position.set(x,y,z); m.rotation.set(rx,ry,rz);
      m.castShadow = true; m.receiveShadow = true;
      parent.add(m);
    }
    function buildDeck(mat) {
      const g = new THREE.Group();
      addBox(g,7.2,0.36,5.2,0,0.18,0,mat);
      for (let i=-2.4;i<=2.4;i+=0.32) addBox(g,7.05,0.04,0.24,0,0.38,i,mat);
      addBox(g,0.55,0.12,1.8,3.85,0.06,0.6,mat); addBox(g,0.35,0.24,1.8,3.65,0.12,0.6,mat);
      for (const [px,pz] of [[-3.3,-2.3],[3.3,-2.3],[-3.3,2.3],[3.3,2.3]]) addBox(g,0.26,3.8,0.26,px,2.25,pz,mat);
      addBox(g,7.6,0.26,0.22,0,4.05,-2.3,mat); addBox(g,7.6,0.26,0.22,0,4.05,2.3,mat);
      addBox(g,0.22,0.24,5.4,-3.3,4.18,0,mat); addBox(g,0.22,0.24,5.4,3.3,4.18,0,mat);
      for (let x=-3.6;x<=3.61;x+=0.48) addBox(g,0.12,0.2,5.7,x,4.34,0,mat);
      for (let z=-2.5;z<=2.51;z+=1.0) addBox(g,7.6,0.08,0.08,0,4.46,z,mat);
      const rail = (x1,z1,x2,z2) => {
        const len=Math.hypot(x2-x1,z2-z1), ang=Math.atan2(x2-x1,z2-z1);
        addBox(g,0.1,0.1,len,(x1+x2)/2,1.38,(z1+z2)/2,mat,0,ang,0);
        addBox(g,0.08,0.08,len,(x1+x2)/2,0.54,(z1+z2)/2,mat,0,ang,0);
        const st=Math.max(2,Math.floor(len/0.28));
        for (let i=1;i<st;i++) addBox(g,0.055,0.82,0.055,x1+(x2-x1)*(i/st),0.96,z1+(z2-z1)*(i/st),mat);
      };
      rail(-3.3,-2.3,3.3,-2.3); rail(-3.3,-2.3,-3.3,2.3); rail(-3.3,2.3,1.6,2.3); rail(3.3,-2.3,3.3,-0.35);
      addBox(g,1.05,0.95,0.72,-2.5,0.86,0.9,mat); addBox(g,1.12,0.34,0.76,-2.5,1.48,0.9,mat);
      addBox(g,2.1,0.1,1.25,0.35,1.15,-0.25,mat);
      for (const [lx,lz] of [[-0.55,-0.75],[1.25,-0.75],[-0.55,0.25],[1.25,0.25]]) addBox(g,0.09,0.78,0.09,lx,0.76,lz,mat);
      return g;
    }
    function buildFirePit(mat) {
      const g = new THREE.Group();
      for (let row=0;row<3;row++) for (let i=0;i<14;i++) {
        const a=(i/14)*Math.PI*2+(row%2)*(Math.PI/14);
        addBox(g,0.58,0.2,0.38,Math.cos(a)*1.45,0.1+row*0.21,Math.sin(a)*1.45,mat,0,-a+Math.PI/2,0);
      }
      const logGeo = new THREE.CylinderGeometry(0.11,0.12,1.35,10);
      for (let i=0;i<4;i++) {
        const log = new THREE.Mesh(logGeo, mat); const a=(i/4)*Math.PI+0.35;
        log.position.set(Math.cos(a)*0.14,0.16+(i%2)*0.09,Math.sin(a)*0.14);
        log.rotation.set(Math.PI/2-0.16,a,0.1); log.castShadow=true; log.receiveShadow=true; g.add(log);
      }
      return g;
    }
    function buildChair(mat) {
      const g = new THREE.Group();
      for (let i=0;i<4;i++) addBox(g,0.86,0.055,0.17,0,0.46-i*0.03,0.34-i*0.2,mat,-0.18,0,0);
      for (let i=-2;i<=2;i++) addBox(g,0.14,1.05-Math.abs(i)*0.08,0.05,i*0.16,0.78,-0.45,mat,-0.34,0,i*-0.04);
      addBox(g,0.18,0.06,0.96,-0.46,0.68,0.04,mat); addBox(g,0.18,0.06,0.96,0.46,0.68,0.04,mat);
      addBox(g,0.08,0.68,0.09,-0.44,0.34,0.42,mat); addBox(g,0.08,0.68,0.09,0.44,0.34,0.42,mat);
      addBox(g,0.08,0.09,1.08,-0.44,0.24,-0.05,mat,0.34,0,0); addBox(g,0.08,0.09,1.08,0.44,0.24,-0.05,mat,0.34,0,0);
      return g;
    }

    // ==================== PARTICLE EMITTER RUNTIME ====================
    const MAX_POOL = 340;
    function createEmitterObj(item) {
      const presetKey = item.emitter?.preset || 'fire';
      const baseCfg = GAME_DATA.particlePresets[presetKey] || GAME_DATA.particlePresets.fire;
      const cfg = { preset: presetKey, ...baseCfg, ...(item.emitter || {}) };
      const group = new THREE.Group();
      const positions = new Float32Array(MAX_POOL*3), colors = new Float32Array(MAX_POOL*3);
      const sizes = new Float32Array(MAX_POOL), alphas = new Float32Array(MAX_POOL);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
      geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
      geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false,
        blending: cfg.blending === 'normal' ? THREE.NormalBlending : THREE.AdditiveBlending,
        uniforms: { uPixelRatio:{value:Math.min(window.devicePixelRatio||1,2)}, uOpacity:{value:cfg.opacity??0.9}, uSoftness:{value:cfg.softness??1.6} },
        vertexShader: \`attribute vec3 aColor; attribute float aSize; attribute float aAlpha; varying vec3 vColor; varying float vAlpha; uniform float uPixelRatio; void main(){ vColor=aColor; vAlpha=aAlpha; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=clamp(aSize*uPixelRatio*(260.0/max(0.6,-mv.z)),1.0,140.0); gl_Position=projectionMatrix*mv; }\`,
        fragmentShader: \`varying vec3 vColor; varying float vAlpha; uniform float uOpacity; uniform float uSoftness; void main(){ if(vAlpha<=0.004) discard; float d=length(gl_PointCoord-vec2(0.5))*2.0; if(d>1.0) discard; float a=pow(1.0-d,uSoftness)*vAlpha*uOpacity; if(a<=0.004) discard; gl_FragColor=vec4(vColor,a); }\`
      });
      const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; group.add(pts);
      const particles = Array.from({length:MAX_POOL},()=>({alive:false,age:0,maxAge:1,vx:0,vy:0,vz:0,angle:0,radius:0,seed:Math.random()*100}));
      group.userData = {
        isEmitter: true, emitter: cfg,
        rt: { geo, mat, particles, positions, colors, sizes, alphas, emitAccum:0, cursor:0, elapsed:0, cStart:new THREE.Color(cfg.colorStart), cEnd:new THREE.Color(cfg.colorEnd), tmpColor:new THREE.Color() }
      };
      for (let i=0;i<18;i++) updateEmitter(group, 0.04);
      return group;
    }
    function syncEmitter(obj) {
      const cfg = obj.userData.emitter, rt = obj.userData.rt;
      rt.cStart.set(cfg.colorStart||'#fff'); rt.cEnd.set(cfg.colorEnd||'#38bdf8');
      rt.mat.uniforms.uOpacity.value = cfg.opacity ?? 0.9;
      rt.mat.uniforms.uSoftness.value = cfg.softness ?? 1.6;
      rt.mat.blending = cfg.blending === 'normal' ? THREE.NormalBlending : THREE.AdditiveBlending;
      rt.mat.needsUpdate = true;
    }
    function updateEmitter(obj, dt) {
      if (!obj.visible) return;
      const cfg = obj.userData.emitter, rt = obj.userData.rt, step = Math.min(dt, 0.05);
      rt.elapsed += step;
      if (cfg.enabled !== false) {
        rt.emitAccum += Math.max(0, Math.min(260, Number(cfg.rate)||0)) * step;
        const n = Math.min(24, Math.floor(rt.emitAccum));
        rt.emitAccum -= n;
        for (let s=0;s<n;s++) {
          const idx = rt.cursor; rt.cursor = (rt.cursor+1)%MAX_POOL;
          const p = rt.particles[idx]; p.alive=true; p.age=0;
          p.maxAge = Math.max(0.15, (Number(cfg.lifetime)||1.2)*(0.72+Math.random()*0.55));
          p.seed = Math.random()*Math.PI*2;
          const sp = Math.max(0.02, Number(cfg.spread)||0.4), spd = Number(cfg.speed)||1.5, pr = cfg.preset||'fire';
          let px=0, py=0, pz=0;
          if (pr==='fire'||pr==='smoke') {
            const a=Math.random()*Math.PI*2, r=Math.sqrt(Math.random())*sp;
            px=Math.cos(a)*r; py=Math.random()*0.2; pz=Math.sin(a)*r;
            p.vx=(Math.random()-0.5)*0.55; p.vy=spd*(0.7+Math.random()*0.6); p.vz=(Math.random()-0.5)*0.55;
          } else if (pr==='sparks') {
            const th=Math.random()*Math.PI*2, ph=Math.random()*Math.PI*0.58, v=spd*(0.55+Math.random()*0.8);
            p.vx=Math.sin(ph)*Math.cos(th)*v; p.vy=Math.cos(ph)*v+0.8; p.vz=Math.sin(ph)*Math.sin(th)*v;
          } else if (pr==='rain'||pr==='snow') {
            px=(Math.random()-0.5)*sp*2; py=(Math.random()-0.2)*1.5; pz=(Math.random()-0.5)*sp*2;
            p.vx=pr==='rain'?-0.6:(Math.random()-0.5)*0.45; p.vy=-Math.abs(spd)*(0.7+Math.random()*0.4); p.vz=pr==='rain'?0.25:(Math.random()-0.5)*0.45;
          } else if (pr==='portal') {
            p.angle=Math.random()*Math.PI*2; p.radius=sp*(0.75+Math.random()*0.35);
            px=Math.cos(p.angle)*p.radius; py=(Math.random()-0.5)*0.45; pz=Math.sin(p.angle)*p.radius;
            p.vx=0; p.vy=spd*0.45*(0.6+Math.random()*0.8); p.vz=0;
          }
          rt.positions[idx*3]=px; rt.positions[idx*3+1]=py; rt.positions[idx*3+2]=pz;
        }
      }
      const pr = cfg.preset||'fire', grav = Number(cfg.gravity)||0, turb = Number(cfg.turbulence)||0;
      const baseSz = Math.max(0.08, Number(cfg.size)||0.8), endR = cfg.sizeEndRatio ?? (pr==='smoke'?2.1:0.25);
      for (let i=0;i<MAX_POOL;i++) {
        const p = rt.particles[i]; if (!p.alive) continue;
        p.age += step;
        if (p.age >= p.maxAge) { p.alive=false; rt.alphas[i]=0; rt.sizes[i]=0; continue; }
        const t = p.age/p.maxAge, i3 = i*3;
        if (pr==='portal') {
          p.angle += step*(2.4+(Number(cfg.speed)||1.5)*0.7);
          const r = p.radius*(1-t*0.62);
          rt.positions[i3]=Math.cos(p.angle)*r; rt.positions[i3+1]+=p.vy*step; rt.positions[i3+2]=Math.sin(p.angle)*r;
        } else {
          p.vy += grav*step;
          if (pr==='fire') { rt.positions[i3]*=Math.max(0.92,1-step*0.65); rt.positions[i3+2]*=Math.max(0.92,1-step*0.65); }
          const w1 = turb>0 ? Math.sin(rt.elapsed*3.4+p.seed+p.age*2.5)*turb*0.65 : 0;
          const w2 = turb>0 ? Math.cos(rt.elapsed*2.8+p.seed+p.age*2.1)*turb*0.65 : 0;
          rt.positions[i3]+=(p.vx+w1)*step; rt.positions[i3+1]+=p.vy*step; rt.positions[i3+2]+=(p.vz+w2)*step;
        }
        rt.alphas[i] = Math.min(1, t/0.14) * Math.pow(1-t, pr==='rain'?0.65:1.35);
        rt.sizes[i] = baseSz*(1+(endR-1)*t);
        rt.tmpColor.copy(rt.cStart).lerp(rt.cEnd, t);
        rt.colors[i3]=rt.tmpColor.r; rt.colors[i3+1]=rt.tmpColor.g; rt.colors[i3+2]=rt.tmpColor.b;
      }
      rt.geo.attributes.position.needsUpdate = true;
      rt.geo.attributes.aColor.needsUpdate = true;
      rt.geo.attributes.aSize.needsUpdate = true;
      rt.geo.attributes.aAlpha.needsUpdate = true;
    }

    // ==================== RENDERER, SKY & LIGHTING ====================
    const canvas = document.getElementById('game-canvas');
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    const dprCap = GAME_DATA.meta.quality === 'medium' ? 1.35 : 1.85;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = GAME_DATA.world.exposure ?? 1.05;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const scene = new THREE.Scene();
    const skyP = GAME_DATA.world.presets[GAME_DATA.world.presetKey] || GAME_DATA.world.presets.studioDaylight;
    scene.fog = new THREE.FogExp2(skyP.fogColor, GAME_DATA.world.fogDensity ?? skyP.fogDensity);

    const camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.1, 700);
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    } catch {}

    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), GAME_DATA.world.bloomStrength ?? 0.2, 0.4, GAME_DATA.world.bloomThreshold ?? 0.95);
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());

    // Sky dome
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: {
        uZenith: { value: new THREE.Color(skyP.zenith) },
        uHorizon: { value: new THREE.Color(skyP.horizon) },
        uGround: { value: new THREE.Color(skyP.ground) },
        uSunColor: { value: new THREE.Color(GAME_DATA.world.sunColor || skyP.sunColor) },
        uSunDir: { value: new THREE.Vector3(...(GAME_DATA.world.sunPos || skyP.sunDir)).normalize() }
      },
      vertexShader: 'varying vec3 vD; void main(){ vD=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 uZenith,uHorizon,uGround,uSunColor,uSunDir; varying vec3 vD; void main(){ vec3 d=normalize(vD); float h=d.y; vec3 c=h>=0.0?mix(uHorizon,uZenith,pow(clamp(h,0.0,1.0),0.6)):mix(uHorizon,uGround,pow(clamp(-h,0.0,1.0),0.5)); c+=uSunColor*pow(max(dot(d,normalize(uSunDir)),0.0),36.0)*0.25; gl_FragColor=vec4(c,1.0); }'
    });
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(360, 32, 20), skyMat));

    if (skyP.stars) {
      const pos = new Float32Array(600*3);
      for (let i=0;i<600;i++) {
        const th=Math.random()*Math.PI*2, ph=Math.acos(Math.random()*0.92+0.05);
        pos[i*3]=310*Math.sin(ph)*Math.cos(th); pos[i*3+1]=310*Math.cos(ph); pos[i*3+2]=310*Math.sin(ph)*Math.sin(th);
      }
      const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos,3));
      scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ color:0xe2e8f0, size:1.4, transparent:true, opacity:0.7 })));
    }

    scene.add(new THREE.HemisphereLight(skyP.hemiSky, skyP.hemiGround, skyP.hemiIntensity));
    const sun = new THREE.DirectionalLight(GAME_DATA.world.sunColor || skyP.sunColor, GAME_DATA.world.sunIntensity ?? skyP.sunIntensity);
    sun.position.set(...(GAME_DATA.world.sunPos || skyP.sunDir));
    sun.castShadow = true;
    const shSize = GAME_DATA.meta.quality === 'medium' ? 1024 : 2048;
    sun.shadow.mapSize.set(shSize, shSize);
    sun.shadow.camera.left = -26; sun.shadow.camera.right = 26;
    sun.shadow.camera.top = 26; sun.shadow.camera.bottom = -26;
    sun.shadow.bias = -0.00035; sun.shadow.normalBias = 0.02;
    scene.add(sun);

    // ==================== BUILD SCENE OBJECTS ====================
    const gltfLoader = new GLTFLoader();
    const parsedGlbs = new Map();
    async function loadEmbeddedGlbs() {
      for (const [id, b64] of Object.entries(GAME_DATA.importedGlbs || {})) {
        try {
          const bin = atob(b64);
          const arr = new Uint8Array(bin.length);
          for (let i=0;i<bin.length;i++) arr[i]=bin.charCodeAt(i);
          const gltf = await new Promise((res, rej) => gltfLoader.parse(arr.buffer, '', res, rej));
          parsedGlbs.set(id, { scene: gltf.scene, animations: gltf.animations || [] });
        } catch {}
      }
    }

    function makeGeo(k) {
      if (k==='sphere') return new THREE.SphereGeometry(0.85,36,24);
      if (k==='cylinder'||k==='jumppad') return new THREE.CylinderGeometry(0.75,0.75,1.5,32);
      if (k==='cone') return new THREE.ConeGeometry(0.8,1.6,32);
      if (k==='torus'||k==='coin') return new THREE.TorusGeometry(0.85,0.25,22,48);
      if (k==='capsule') return new THREE.CapsuleGeometry(0.5,0.75,12,24);
      if (k==='plane') return new THREE.BoxGeometry(28,0.3,28);
      return new THREE.BoxGeometry(1.4,1.4,1.4);
    }

    let sceneObjects = [];
    let mixers = [];
    let lfsInstances = new Map();
    let jsInstances = new Map();
    let dynamicVels = new Map();
    let touchCooldowns = new Map();
    let burstParticles = [];
    const burstGeo = new THREE.SphereGeometry(0.1, 6, 6);

    // Player & Game State
    const playerPos = new THREE.Vector3(0, 1.6, 8.2);
    const playerVel = new THREE.Vector3();
    let yaw = 0, pitch = 0.28, grounded = false, jumpsLeft = 2, coyoteTime = 0, walkCycle = 0;
    let firstPerson = false, elapsed = 0, coins = 0, coinsTotal = 0, score = 0, health = 100, maxHealth = 100;
    let gameRunning = !GAME_DATA.meta.showStartScreen;

    // Build Articulated Player Mesh
    const playerGroup = new THREE.Group();
    const pBodyMat = new THREE.MeshStandardMaterial({ color:0xdbe2ec, roughness:0.35, metalness:0.25 });
    const pDarkMat = new THREE.MeshStandardMaterial({ color:0x2a313d, roughness:0.55, metalness:0.3 });
    const pVisorMat = new THREE.MeshStandardMaterial({ color:0x60a5fa, emissive:0x3b82f6, emissiveIntensity:1.2 });
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.58,0.7,0.34), pBodyMat); torso.position.y=1.04; torso.castShadow=true; playerGroup.add(torso);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.42,0.4,0.42), pBodyMat); head.position.y=1.62; head.castShadow=true; playerGroup.add(head);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.34,0.12,0.06), pVisorMat); visor.position.set(0,1.64,-0.2); playerGroup.add(visor);
    const mkLimb = (w,h,d,x,y) => { const p=new THREE.Group(); p.position.set(x,y,0); const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),pDarkMat); m.position.y=-h/2; m.castShadow=true; p.add(m); playerGroup.add(p); return p; };
    const limbs = { armL:mkLimb(0.16,0.58,0.16,-0.4,1.34), armR:mkLimb(0.16,0.58,0.16,0.4,1.34), legL:mkLimb(0.2,0.66,0.2,-0.16,0.66), legR:mkLimb(0.2,0.66,0.2,0.16,0.66) };
    scene.add(playerGroup);

    function spawnBurst(origin, colorHex = 0x38bdf8, count = 12) {
      for (let i=0;i<count;i++) {
        const m = new THREE.Mesh(burstGeo, new THREE.MeshBasicMaterial({ color:colorHex, transparent:true, opacity:1 }));
        m.position.copy(origin);
        const spd = 2+Math.random()*4.5, a = Math.random()*Math.PI*2;
        scene.add(m);
        burstParticles.push({ mesh:m, vel:new THREE.Vector3(Math.cos(a)*spd, 2+Math.random()*4, Math.sin(a)*spd), life:0.5+Math.random()*0.3, maxLife:0.8 });
      }
    }

    // ==================== 2D HUD RUNTIME ====================
    const hudLayer = document.getElementById('custom-hud-layer');
    const hudNodes = new Map();
    function getHudState() {
      const m = Math.floor(elapsed/60), s = Math.floor(elapsed%60);
      return { coins, coinsTotal, score, health, maxHealth, timer:\`\${String(m).padStart(2,'0')}:\${String(s).padStart(2,'0')}\` };
    }
    function interpHud(tpl, st) {
      return String(tpl??'').replace(/\\{coins\\}/gi,st.coins).replace(/\\{coins_total\\}/gi,st.coinsTotal).replace(/\\{score\\}/gi,st.score).replace(/\\{health\\}/gi,Math.round(st.health)).replace(/\\{max_health\\}/gi,Math.round(st.maxHealth)).replace(/\\{timer\\}/gi,st.timer);
    }
    function hudInner(el, st) {
      if (el.type==='bar') {
        const val = el.binding==='health' ? st.health : el.value;
        const max = Math.max(1, el.binding==='health' ? st.maxHealth : (el.max||100));
        const pct = Math.max(0, Math.min(100, (val/max)*100));
        return \`<div class="hud-bar-track" style="background:\${el.bgColor};border-radius:\${el.borderRadius}px;"><div class="hud-bar-fill" style="width:\${pct.toFixed(1)}%;background:\${el.fillColor};border-radius:\${Math.max(0,el.borderRadius-1)}px;"></div><div class="hud-bar-text" style="color:\${el.textColor};"><span>\${el.label||''}</span><span>\${el.showValue?Math.round(val)+' / '+Math.round(max):''}</span></div></div>\`;
      }
      if (el.type==='label') return \`<div class="hud-label-box" style="background:\${el.bgColor};color:\${el.textColor};font-size:\${el.fontSize}px;font-weight:\${el.fontWeight||600};border-radius:\${el.borderRadius}px;">\${interpHud(el.text,st)}</div>\`;
      if (el.type==='button') return \`<div class="hud-button-box" style="background:\${el.bgColor};color:\${el.textColor};font-size:\${el.fontSize}px;border-radius:\${el.borderRadius}px;">\${interpHud(el.text,st)}</div>\`;
      if (el.type==='panel') return \`<div class="hud-panel-box" style="background:\${el.bgColor};border:1px solid \${el.borderColor||'#ffffff'}33;border-radius:\${el.borderRadius}px;"></div>\`;
      const col = el.textColor || '#f8fafc';
      if (el.style==='dot') return \`<div class="hud-crosshair"><span style="width:6px;height:6px;border-radius:50%;background:\${col};box-shadow:0 0 6px #000;"></span></div>\`;
      if (el.style==='ring') return \`<div class="hud-crosshair"><span style="width:70%;height:70%;border-radius:50%;border:2px solid \${col};"></span></div>\`;
      return \`<div class="hud-crosshair"><span class="ch-h" style="background:\${col};"></span><span class="ch-v" style="background:\${col};"></span></div>\`;
    }
    function mountHud() {
      hudLayer.innerHTML = ''; hudNodes.clear();
      if (GAME_DATA.ui?.showInPlayMode === false) return;
      const st = getHudState();
      for (const src of GAME_DATA.ui?.elements || []) {
        const el = JSON.parse(JSON.stringify(src));
        const node = document.createElement('div');
        node.className = 'hud-runtime-node' + (el.type==='button'?' interactive':'');
        node.style.left = el.x+'%'; node.style.top = el.y+'%';
        node.style.width = el.width+'px'; node.style.height = el.height+'px';
        node.style.opacity = String(el.opacity??1);
        if (!el.visible) node.style.display='none';
        if (el.type==='crosshair') node.style.transform='translate(-50%,-50%)';
        node.innerHTML = hudInner(el, st);
        if (el.type==='button') {
          node.addEventListener('pointerdown', (e) => {
            e.stopPropagation(); e.preventDefault();
            node.classList.add('pressed');
            handleHudButton(el);
          });
          const up = () => node.classList.remove('pressed');
          node.addEventListener('pointerup', up); node.addEventListener('pointercancel', up); node.addEventListener('pointerleave', up);
        }
        hudLayer.appendChild(node);
        hudNodes.set(el.name.toLowerCase(), { data:el, node });
      }
    }
    function updateHud() {
      const st = getHudState();
      for (const { data, node } of hudNodes.values()) {
        node.style.display = data.visible ? '' : 'none';
        if (data.visible && (data.type==='bar'||data.type==='label'||data.type==='button')) {
          node.innerHTML = hudInner(data, st);
        }
      }
    }

    // ==================== LFS RUNTIME BRIDGE ====================
    function fxControl(srcObj, targetName, op, payload) {
      let target = null;
      if (targetName) {
        const w = String(targetName).trim().toLowerCase();
        target = sceneObjects.find((o) => o.userData.isEmitter && o.name.toLowerCase() === w);
      } else if (srcObj?.userData?.isEmitter) target = srcObj;
      else target = sceneObjects.find((o) => o.userData.isEmitter) || null;
      if (!target) return;
      const cfg = target.userData.emitter;
      if (op==='on') cfg.enabled = true;
      else if (op==='off') cfg.enabled = false;
      else if (op==='preset') {
        const k = String(payload||'fire').trim().toLowerCase().replace(/\\s+/g,'');
        const pk = k==='magicportal'?'portal':k;
        const p = GAME_DATA.particlePresets[pk];
        if (p) { Object.assign(cfg, { preset:pk, ...p }); syncEmitter(target); }
      } else if (op==='rate') cfg.rate = Math.max(0, Math.min(260, Number(payload)||0));
      else if (op==='color' && payload) {
        if (payload.start) cfg.colorStart = payload.start;
        if (payload.end) cfg.colorEnd = payload.end;
        syncEmitter(target);
      }
    }

    function applyDamage(amt) {
      health = Math.max(0, health - Math.max(0, amt));
      spawnBurst(playerPos, 0xef4444, 12);
      audio.play('hit', 0.8);
      if (health <= 0) {
        showMessage('HP reached 0 — respawned!');
        playerPos.set(0, 2.0, 8.2); playerVel.set(0,0,0); health = maxHealth;
      }
      updateHud();
    }
    function applyHeal(amt) {
      health = Math.min(maxHealth, health + Math.max(0, amt));
      spawnBurst(playerPos, 0x22c55e, 12);
      audio.play('heal', 0.75);
      updateHud();
    }

    function createLfsRunner(compiledJs, obj) {
      const factory = new Function('__lfs', compiledJs);
      const basePos = obj ? obj.position.clone() : new THREE.Vector3();
      const state = { dt:0.016, time:0, lastSayTime:-999, lastSayMsg:'' };
      const setMats = (fn) => {
        if (!obj) return;
        obj.traverse((c) => {
          if (!c.isMesh || !c.material) return;
          (Array.isArray(c.material)?c.material:[c.material]).forEach(fn);
        });
      };
      const bridge = {
        get x(){return obj?obj.position.x:0;}, set x(v){if(obj) obj.position.x=Number(v)||0;},
        get y(){return obj?obj.position.y:0;}, set y(v){if(obj) obj.position.y=Number(v)||0;},
        get z(){return obj?obj.position.z:0;}, set z(v){if(obj) obj.position.z=Number(v)||0;},
        get rot_x(){return obj?obj.rotation.x:0;}, set rot_x(v){if(obj) obj.rotation.x=Number(v)||0;},
        get rot_y(){return obj?obj.rotation.y:0;}, set rot_y(v){if(obj) obj.rotation.y=Number(v)||0;},
        get rot_z(){return obj?obj.rotation.z:0;}, set rot_z(v){if(obj) obj.rotation.z=Number(v)||0;},
        get scale_x(){return obj?obj.scale.x:1;}, set scale_x(v){if(obj) obj.scale.x=Math.max(0.05,Number(v)||1);},
        get scale_y(){return obj?obj.scale.y:1;}, set scale_y(v){if(obj) obj.scale.y=Math.max(0.05,Number(v)||1);},
        get scale_z(){return obj?obj.scale.z:1;}, set scale_z(v){if(obj) obj.scale.z=Math.max(0.05,Number(v)||1);},
        get time(){return state.time;}, get dt(){return state.dt;}, get name(){return obj?obj.name:'HUD';},
        get player_x(){return playerPos.x;}, get player_y(){return playerPos.y;}, get player_z(){return playerPos.z;},
        get player_dist(){return obj?obj.position.distanceTo(playerPos):0;},
        get score(){return score;}, set score(v){score=Number(v)||0;},
        get health(){return health;}, set health(v){health=THREE.MathUtils.clamp(Number(v)||0,0,maxHealth);},
        say(msg){
          const t=String(msg??''); if(t===state.lastSayMsg && state.time-state.lastSayTime<0.85) return;
          state.lastSayMsg=t; state.lastSayTime=state.time; showMessage(t);
        },
        spin(a=1.2,b){ if(!obj)return; if(typeof a==='string'){ const s=Number(b??1.2); if(a==='x')obj.rotation.x+=s*state.dt; else if(a==='z')obj.rotation.z+=s*state.dt; else obj.rotation.y+=s*state.dt; } else obj.rotation.y+=(Number(a)||0)*state.dt; },
        move(dx=0,dy=0,dz=0){ if(!obj)return; obj.position.x+=(Number(dx)||0)*state.dt; obj.position.y+=(Number(dy)||0)*state.dt; obj.position.z+=(Number(dz)||0)*state.dt; },
        goto(nx=0,ny=0,nz=0){ if(obj) obj.position.set(Number(nx)||0,Number(ny)||0,Number(nz)||0); },
        float(h=0.35,s=2.4){ if(obj) obj.position.y=basePos.y+Math.sin(state.time*(Number(s)||2.4))*(Number(h)||0.35); },
        scale(sx=1,sy,sz){ if(!obj)return; const vx=Math.max(0.05,Number(sx)||1); obj.scale.set(vx,sy===undefined?vx:Math.max(0.05,Number(sy)||1),sz===undefined?vx:Math.max(0.05,Number(sz)||1)); },
        color(hex='#ffffff'){ if(!obj)return; const c=new THREE.Color(hex); if(obj.isLight&&obj.color){obj.color.copy(c);return;} setMats(m=>{if(m.color)m.color.copy(c);}); },
        glow(p=1.5,hex){ if(!obj)return; const pw=Math.max(0,Number(p)||0), c=hex?new THREE.Color(hex):null; setMats(m=>{if('emissiveIntensity' in m)m.emissiveIntensity=pw; if(c&&m.emissive)m.emissive.copy(c);}); },
        orbit(r=5,s=1){ if(!obj)return; obj.position.x=Math.cos(state.time*(Number(s)||1))*(Number(r)||5); obj.position.z=Math.sin(state.time*(Number(s)||1))*(Number(r)||5); },
        burst(hex='#38bdf8',n=14){ const col=new THREE.Color(hex).getHex(); spawnBurst(obj?obj.position.clone().add(new THREE.Vector3(0,0.6,0)):playerPos.clone(),col,Math.min(40,Number(n)||14)); },
        jumpPlayer(f=17.5){ playerVel.y=Number(f)||17.5; grounded=false; jumpsLeft=1; },
        playSound(n='chime',v=0.85,l=false){ audio.play(n,v,l); },
        stopSound(n){ audio.stop(n); },
        fxOn(t){ fxControl(obj,t,'on'); }, fxOff(t){ fxControl(obj,t,'off'); },
        fxPreset(a,b){ b!==undefined?fxControl(obj,a,'preset',b):fxControl(obj,null,'preset',a); },
        fxRate(a,b){ b!==undefined?fxControl(obj,a,'rate',Number(b)):fxControl(obj,null,'rate',Number(a)); },
        fxColor(a,b,c){ if(c!==undefined)fxControl(obj,a,'color',{start:b,end:c}); else if(b!==undefined&&typeof a==='string'&&!a.startsWith('#'))fxControl(obj,a,'color',{start:b}); else fxControl(obj,null,'color',{start:a,end:b}); },
        setUi(w,val){ const e=hudNodes.get(String(w||'').trim().toLowerCase()); if(!e)return; if(e.data.type==='bar'){e.data.binding='custom';e.data.value=Number(val)||0;} else if(e.data.type==='label'||e.data.type==='button'){e.data.text=String(val??'');} else if(typeof val==='boolean'){e.data.visible=val;} },
        addScore(p=10){ score+=Number(p)||0; }, setHealth(hp=100){ health=THREE.MathUtils.clamp(Number(hp)||0,0,maxHealth); },
        heal(a=20){ applyHeal(Number(a)||0); }, damage(a=15){ applyDamage(Number(a)||0); },
        hide(){ if(obj) obj.visible=false; }, show(){ if(obj) obj.visible=true; }
      };
      const hooks = factory(bridge);
      return {
        start(){ state.dt=0; state.time=0; if(hooks.onStart) hooks.onStart(); },
        update(dt,time){ state.dt=dt; state.time=time; if(hooks.onUpdate) hooks.onUpdate(); },
        touch(dt,time){ state.dt=dt; state.time=time; if(hooks.onTouch) hooks.onTouch(); }
      };
    }

    function handleHudButton(el) {
      if (!gameRunning) return;
      const act = el.action || 'jump';
      if (act==='jump') { playerVel.y=16.5; grounded=false; spawnBurst(playerPos,0x38bdf8,12); audio.play('bounce',0.78); }
      else if (act==='add_score') { score+=10; spawnBurst(playerPos,0xfbbf24,10); audio.play('coin',0.78); }
      else if (act==='heal') applyHeal(20);
      else if (act==='damage') applyDamage(20);
      else if (act==='respawn') { playerPos.set(0,2,8.2); playerVel.set(0,0,0); health=maxHealth; audio.play('click',0.75); }
      else if (act==='toggle_camera') toggleCamera();
      else if (act==='play_sound') audio.play(el.soundName||'chime',0.9);
      else if (act==='lfs' && el.compiledLfsJs) {
        try { const r = createLfsRunner(el.compiledLfsJs, null); r.start(); r.update(0.016, elapsed); } catch {}
      }
      updateHud();
    }

    function buildWorldFromData() {
      audio.stop(null);
      for (const o of sceneObjects) scene.remove(o);
      for (const p of burstParticles) scene.remove(p.mesh);
      sceneObjects = []; mixers = []; lfsInstances.clear(); jsInstances.clear(); dynamicVels.clear(); touchCooldowns.clear(); burstParticles = [];
      elapsed = 0; coins = 0; coinsTotal = 0; score = 0; health = 100;
      playerPos.set(0, 1.6, 8.2); playerVel.set(0,0,0); yaw = 0; pitch = 0.28; grounded = false; jumpsLeft = 2;

      for (const item of GAME_DATA.objects || []) {
        let obj = null;
        if (item.kind === 'emitter') {
          obj = createEmitterObj(item);
        } else if (item.kind === 'pointLight') {
          obj = new THREE.PointLight(item.color || '#fff6ea', item.intensity ?? 16, 24, 1.6);
        } else if (item.kind === 'imported' && parsedGlbs.has(item.importId)) {
          const entry = parsedGlbs.get(item.importId);
          obj = SkeletonUtils.clone(entry.scene);
          obj.traverse((c) => { if (c.isMesh) { c.castShadow=true; c.receiveShadow=true; } });
          if (entry.animations.length) {
            const mx = new THREE.AnimationMixer(obj);
            mx.clipAction(entry.animations[0]).play();
            mixers.push(mx);
          }
        } else {
          const m = item.material || {};
          const mat = new THREE.MeshPhysicalMaterial({
            color: m.color || '#9ca3af',
            metalness: m.metalness ?? 0.06,
            roughness: m.roughness ?? 0.76,
            clearcoat: m.clearcoat ?? 0,
            emissive: m.emissive || '#000000',
            emissiveIntensity: m.emissiveIntensity ?? 0,
            transmission: m.transmission ?? 0,
            transparent: (m.transmission ?? 0) > 0.01,
            envMapIntensity: 0.55
          });
          const tex = getProceduralTexture(m.texture, m.uvRepeat || 2);
          if (tex) mat.map = tex;
          if (item.kind === 'deck') obj = buildDeck(mat);
          else if (item.kind === 'firepit') obj = buildFirePit(mat);
          else if (item.kind === 'chair') obj = buildChair(mat);
          else {
            const mesh = new THREE.Mesh(makeGeo(item.kind), mat);
            mesh.castShadow = item.kind !== 'plane';
            mesh.receiveShadow = true;
            obj = mesh;
          }
        }
        if (!obj) continue;
        obj.name = item.name || 'Node';
        if (item.pos) obj.position.set(...item.pos);
        if (item.rot) obj.rotation.set(...item.rot);
        if (item.scale) obj.scale.set(...item.scale);
        obj.userData = { ...obj.userData, ...item, _basePos: obj.position.clone(), _collected: false };
        if (item.role === 'coin') coinsTotal++;
        if (item.role === 'dynamic') dynamicVels.set(obj.uuid, new THREE.Vector3());

        if (item.compiledLfsJs) {
          try { const r = createLfsRunner(item.compiledLfsJs, obj); r.start(); lfsInstances.set(obj.uuid, r); } catch {}
        } else if (item.script && item.scriptLang === 'js') {
          try { jsInstances.set(obj.uuid, new Function('obj','dt','time','api', item.script)); } catch {}
        }

        scene.add(obj);
        sceneObjects.push(obj);
      }
      mountHud();
      updateHud();
    }

    // ==================== INPUTS ====================
    const keys = new Set();
    const joy = { x:0, y:0 };
    let touchSprint = false, joyId = null, lookId = null, lookLast = { x:0, y:0 };

    function tryJump() {
      if (!gameRunning) return;
      if (grounded || coyoteTime > 0) {
        playerVel.y = 10.2; grounded = false; coyoteTime = 0; jumpsLeft = 1;
        spawnBurst(playerPos, 0xe2e8f0, 7); audio.play('jump', 0.6);
      } else if (jumpsLeft > 0) {
        playerVel.y = 9.0; jumpsLeft--;
        spawnBurst(playerPos, 0x93c5fd, 10); audio.play('jump', 0.72);
      }
    }
    function toggleCamera() {
      firstPerson = !firstPerson;
      playerGroup.visible = !firstPerson;
      document.getElementById('btn-cam').textContent = firstPerson ? '1st Person' : '3rd Person';
    }

    window.addEventListener('keydown', (e) => {
      if (!gameRunning) return;
      keys.add(e.code);
      if (e.code==='Space') { e.preventDefault(); tryJump(); }
      else if (e.code==='KeyV') toggleCamera();
      else if (e.code==='KeyM') document.getElementById('btn-mute').click();
      else if (e.code==='KeyR') buildWorldFromData();
    });
    window.addEventListener('keyup', (e) => keys.delete(e.code));

    const joyZone = document.getElementById('joystick-zone'), joyKnob = document.getElementById('joystick-knob');
    const updJoy = (cx, cy) => {
      const r = joyZone.getBoundingClientRect();
      let dx = cx - (r.left + r.width/2), dy = cy - (r.top + r.height/2);
      const d = Math.hypot(dx, dy); if (d > 36) { dx = dx/d*36; dy = dy/d*36; }
      joyKnob.style.transform = \`translate(\${dx}px,\${dy}px)\`;
      joy.x = dx/36; joy.y = dy/36;
    };
    joyZone.addEventListener('pointerdown', (e) => { e.preventDefault(); joyId=e.pointerId; joyZone.setPointerCapture(e.pointerId); updJoy(e.clientX,e.clientY); });
    joyZone.addEventListener('pointermove', (e) => { if (e.pointerId===joyId) updJoy(e.clientX,e.clientY); });
    const endJoy = (e) => { if (e.pointerId===joyId) { joyId=null; joy.x=0; joy.y=0; joyKnob.style.transform='translate(0,0)'; } };
    joyZone.addEventListener('pointerup', endJoy); joyZone.addEventListener('pointercancel', endJoy);

    const lookZone = document.getElementById('touch-look-zone');
    lookZone.addEventListener('pointerdown', (e) => { lookId=e.pointerId; lookZone.setPointerCapture(e.pointerId); lookLast.x=e.clientX; lookLast.y=e.clientY; });
    lookZone.addEventListener('pointermove', (e) => {
      if (e.pointerId!==lookId || !gameRunning) return;
      yaw -= (e.clientX - lookLast.x)*0.0065;
      pitch = THREE.MathUtils.clamp(pitch + (e.clientY - lookLast.y)*0.005, -0.55, 1.15);
      lookLast.x = e.clientX; lookLast.y = e.clientY;
    });
    const endLook = (e) => { if (e.pointerId===lookId) lookId=null; };
    lookZone.addEventListener('pointerup', endLook); lookZone.addEventListener('pointercancel', endLook);

    const jumpBtn = document.getElementById('btn-jump');
    jumpBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); jumpBtn.classList.add('pressed'); tryJump(); });
    jumpBtn.addEventListener('pointerup', () => jumpBtn.classList.remove('pressed'));
    jumpBtn.addEventListener('pointercancel', () => jumpBtn.classList.remove('pressed'));

    const sprintBtn = document.getElementById('btn-sprint');
    sprintBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); touchSprint=true; sprintBtn.classList.add('pressed'); });
    const endSp = () => { touchSprint=false; sprintBtn.classList.remove('pressed'); };
    sprintBtn.addEventListener('pointerup', endSp); sprintBtn.addEventListener('pointercancel', endSp);

    document.getElementById('btn-cam').addEventListener('click', toggleCamera);
    document.getElementById('btn-mute').addEventListener('click', (e) => {
      const m = audio.toggleMute(); e.currentTarget.textContent = m ? '🔇' : '🔊';
    });
    document.getElementById('btn-restart').addEventListener('click', () => {
      audio.ensure(); buildWorldFromData(); showMessage('Restarted!');
    });
    document.getElementById('btn-fs').addEventListener('click', () => {
      if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(()=>{});
      else document.exitFullscreen?.().catch(()=>{});
    });
    document.getElementById('btn-start-play').addEventListener('click', () => {
      audio.ensure();
      document.getElementById('start-screen').classList.add('hidden');
      gameRunning = true;
      audio.play('click', 0.7);
    });

    // ==================== MAIN GAME LOOP ====================
    const tempBox = new THREE.Box3();
    const pHalf = new THREE.Vector3(0.4, 0.9, 0.4);
    const clock = new THREE.Clock();

    function handleResize() {
      const w = window.innerWidth, h = window.innerHeight;
      camera.aspect = w / h; camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      composer.setSize(w, h); bloomPass.setSize(w, h);
    }
    window.addEventListener('resize', handleResize);
    handleResize();

    await loadEmbeddedGlbs();
    buildWorldFromData();

    function evalKeyframes(obj, t) {
      const kfs = obj.userData.keyframes;
      if (!kfs || kfs.length < 2) return;
      const lt = t % 10;
      if (lt <= kfs[0].time) { obj.position.fromArray(kfs[0].pos); obj.rotation.set(...kfs[0].rot); obj.scale.fromArray(kfs[0].scale); return; }
      const last = kfs[kfs.length-1];
      if (lt >= last.time) { obj.position.fromArray(last.pos); obj.rotation.set(...last.rot); obj.scale.fromArray(last.scale); return; }
      for (let i=0;i<kfs.length-1;i++) {
        const a=kfs[i], b=kfs[i+1];
        if (lt>=a.time && lt<=b.time) {
          const u=(lt-a.time)/Math.max(0.0001,b.time-a.time), s=u*u*(3-2*u);
          obj.position.set(THREE.MathUtils.lerp(a.pos[0],b.pos[0],s),THREE.MathUtils.lerp(a.pos[1],b.pos[1],s),THREE.MathUtils.lerp(a.pos[2],b.pos[2],s));
          obj.rotation.set(THREE.MathUtils.lerp(a.rot[0],b.rot[0],s),THREE.MathUtils.lerp(a.rot[1],b.rot[1],s),THREE.MathUtils.lerp(a.rot[2],b.rot[2],s));
          obj.scale.set(THREE.MathUtils.lerp(a.scale[0],b.scale[0],s),THREE.MathUtils.lerp(a.scale[1],b.scale[1],s),THREE.MathUtils.lerp(a.scale[2],b.scale[2],s));
          break;
        }
      }
    }

    function triggerTouch(obj, step) {
      const lfs = lfsInstances.get(obj.uuid);
      if (!lfs) return;
      const last = touchCooldowns.get(obj.uuid) ?? -999;
      if (elapsed - last < 0.35) return;
      touchCooldowns.set(obj.uuid, elapsed);
      try { lfs.touch(step, elapsed); } catch {}
    }

    function loop() {
      requestAnimationFrame(loop);
      const dt = Math.min(clock.getDelta(), 0.05);

      for (const mx of mixers) mx.update(dt);
      for (const obj of sceneObjects) {
        if (obj.userData.isEmitter) updateEmitter(obj, dt);
      }

      if (gameRunning) {
        elapsed += dt;
        const deltas = new Map();
        const jsApi = { THREE, scene, player:playerGroup, playerPos, objects:sceneObjects, playSound:(n,v,l)=>audio.play(n,v,l) };

        for (const obj of sceneObjects) {
          if (!obj.visible && !lfsInstances.has(obj.uuid)) continue;
          const prev = obj.position.clone();
          if (obj.userData.keyframes?.length >= 2) evalKeyframes(obj, elapsed);
          if (obj.userData.spinSpeed && obj.visible) obj.rotation.y += obj.userData.spinSpeed * dt;
          if (obj.userData.role === 'coin' && obj.visible) {
            obj.rotation.y += 2.2 * dt;
            obj.position.y = obj.userData._basePos.y + Math.sin(elapsed*3 + obj.id)*0.18;
          } else if (obj.userData.role === 'moving') {
            const ax = obj.userData.moveAxis || 'x';
            obj.position.copy(obj.userData._basePos);
            obj.position[ax] += Math.sin(elapsed * (obj.userData.moveSpeed ?? 1.4)) * (obj.userData.moveDistance ?? 4);
          }
          const lfs = lfsInstances.get(obj.uuid);
          if (lfs) { try { lfs.update(dt, elapsed); } catch { lfsInstances.delete(obj.uuid); } }
          const jsFn = jsInstances.get(obj.uuid);
          if (jsFn) { try { jsFn(obj, dt, elapsed, jsApi); } catch {} }
          const d = obj.position.clone().sub(prev);
          if (d.lengthSq() > 0.000001) deltas.set(obj.uuid, d);
        }

        let mx = joy.x, mz = joy.y;
        if (keys.has('KeyW')||keys.has('ArrowUp')) mz -= 1;
        if (keys.has('KeyS')||keys.has('ArrowDown')) mz += 1;
        if (keys.has('KeyA')||keys.has('ArrowLeft')) mx -= 1;
        if (keys.has('KeyD')||keys.has('ArrowRight')) mx += 1;
        const l = Math.hypot(mx, mz); if (l > 1) { mx/=l; mz/=l; }

        const spd = (keys.has('ShiftLeft')||keys.has('ShiftRight')||touchSprint) ? 10.6 : 6.4;
        const fwd = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
        const rgt = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
        const wish = new THREE.Vector3().addScaledVector(rgt, mx).addScaledVector(fwd, -mz);
        const acc = grounded ? 14 : 5.5;
        playerVel.x = THREE.MathUtils.lerp(playerVel.x, wish.x*spd, Math.min(1, acc*dt));
        playerVel.z = THREE.MathUtils.lerp(playerVel.z, wish.z*spd, Math.min(1, acc*dt));
        playerVel.y -= 25 * dt;
        playerPos.addScaledVector(playerVel, dt);
        const wasG = grounded; grounded = false;

        for (const obj of sceneObjects) {
          if (!obj.visible || obj.isLight) continue;
          if (obj.userData.isEmitter) {
            const rad = Math.max(1.3, Math.min(3.5, (obj.userData.emitter?.spread||0.8)+0.85));
            if (obj.position.distanceTo(playerPos) < rad) triggerTouch(obj, dt);
            continue;
          }
          tempBox.setFromObject(obj);
          if (tempBox.isEmpty()) continue;
          const role = obj.userData.role || 'static';
          if (role === 'coin' && !obj.userData._collected) {
            const c = tempBox.getCenter(new THREE.Vector3());
            if (c.distanceTo(playerPos) < 1.5) {
              obj.userData._collected = true; obj.visible = false; coins++; score += 10;
              spawnBurst(c, 0xfbbf24, 14); audio.play(coins===coinsTotal?'win':'coin', 0.85);
              triggerTouch(obj, dt);
            }
            continue;
          }
          const ox = Math.min(playerPos.x+pHalf.x, tempBox.max.x) - Math.max(playerPos.x-pHalf.x, tempBox.min.x);
          const oy = Math.min(playerPos.y+pHalf.y*2, tempBox.max.y) - Math.max(playerPos.y, tempBox.min.y);
          const oz = Math.min(playerPos.z+pHalf.z, tempBox.max.z) - Math.max(playerPos.z-pHalf.z, tempBox.min.z);
          if (ox>0 && oy>0 && oz>0) {
            triggerTouch(obj, dt);
            if (role === 'trigger') continue;
            if (role === 'hazard') { applyDamage(25); playerPos.set(0,2,8.2); playerVel.set(0,0,0); break; }
            if (role === 'dynamic') { const dv = dynamicVels.get(obj.uuid); if (dv) { dv.x+=playerVel.x*0.4; dv.z+=playerVel.z*0.4; } }
            if (oy<=ox && oy<=oz) {
              if (playerPos.y+pHalf.y >= (tempBox.min.y+tempBox.max.y)*0.5) {
                playerPos.y = tempBox.max.y;
                if (role === 'jumppad') {
                  playerVel.y = obj.userData.jumpForce ?? 17.5; grounded=false; jumpsLeft=1;
                  spawnBurst(playerPos, 0x60a5fa, 16); audio.play('bounce', 0.85);
                } else {
                  if (playerVel.y<0) playerVel.y=0; grounded=true; jumpsLeft=2;
                  const delta = deltas.get(obj.uuid); if (delta) playerPos.add(delta);
                }
              } else { playerPos.y = tempBox.min.y - pHalf.y*2; if (playerVel.y>0) playerVel.y=0; }
            } else if (ox < oz) {
              playerPos.x += playerPos.x < (tempBox.min.x+tempBox.max.x)*0.5 ? -ox : ox; playerVel.x = 0;
            } else {
              playerPos.z += playerPos.z < (tempBox.min.z+tempBox.max.z)*0.5 ? -oz : oz; playerVel.z = 0;
            }
          }
        }

        for (const [id, dv] of dynamicVels.entries()) {
          const obj = sceneObjects.find(o=>o.uuid===id);
          if (obj) { obj.position.x+=dv.x*dt; obj.position.z+=dv.z*dt; dv.multiplyScalar(Math.max(0,1-6.5*dt)); }
        }
        if (wasG && !grounded) coyoteTime = 0.14; else if (coyoteTime>0) coyoteTime -= dt;
        if (playerPos.y < -18) { playerPos.set(0,2,8.2); playerVel.set(0,0,0); }

        playerGroup.position.copy(playerPos);
        const hs = Math.hypot(playerVel.x, playerVel.z);
        if (hs > 0.3) {
          let diff = Math.atan2(-playerVel.x, -playerVel.z) - playerGroup.rotation.y;
          while (diff > Math.PI) diff -= Math.PI*2; while (diff < -Math.PI) diff += Math.PI*2;
          playerGroup.rotation.y += diff * Math.min(1, 12*dt);
          walkCycle += hs * dt * 1.9;
        }
        const sw = Math.sin(walkCycle)*Math.min(1,hs/6)*0.65;
        limbs.legL.rotation.x=sw; limbs.legR.rotation.x=-sw; limbs.armL.rotation.x=-sw*0.8; limbs.armR.rotation.x=sw*0.8;

        for (let i=burstParticles.length-1;i>=0;i--) {
          const p = burstParticles[i]; p.life -= dt;
          if (p.life <= 0) { scene.remove(p.mesh); p.mesh.material.dispose(); burstParticles.splice(i,1); }
          else { p.vel.y -= 14*dt; p.mesh.position.addScaledVector(p.vel, dt); p.mesh.material.opacity = Math.max(0, p.life/p.maxLife); }
        }
        updateHud();
      } else {
        // Gentle showcase orbit while start screen is displayed
        const a = performance.now() * 0.00018;
        camera.position.set(Math.sin(a)*14, 8.5, Math.cos(a)*14);
        camera.lookAt(0.5, 1.4, 0.8);
      }

      if (gameRunning) {
        if (firstPerson) {
          const eye = new THREE.Vector3(playerPos.x, playerPos.y+1.62, playerPos.z);
          camera.position.copy(eye);
          camera.lookAt(eye.clone().add(new THREE.Vector3(-Math.sin(yaw)*Math.cos(pitch), -Math.sin(pitch), -Math.cos(yaw)*Math.cos(pitch))));
        } else {
          const t = new THREE.Vector3(playerPos.x, playerPos.y+1.45, playerPos.z);
          const off = new THREE.Vector3(Math.sin(yaw)*Math.cos(pitch)*7.2, Math.sin(pitch)*7.2+1.0, Math.cos(yaw)*Math.cos(pitch)*7.2);
          camera.position.lerp(t.clone().add(off), Math.min(1, 12*dt));
          camera.lookAt(t);
        }
      }

      if (GAME_DATA.world.bloomEnabled) composer.render();
      else renderer.render(scene, camera);
    }

    loop();
  </script>
</body>
</html>`;

  const slug = (payload.meta.title || 'aether3d-game')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'aether3d-game';

  return {
    html,
    filename: `${slug}.html`,
    warnings,
    stats: {
      objects: payload.objects.length,
      scripts: payload.objects.filter((o) => o.compiledLfsJs || (o.script && o.scriptLang === 'js')).length,
      emitters: payload.objects.filter((o) => o.kind === 'emitter').length,
      hudWidgets: payload.ui?.elements?.length || 0,
      embeddedModels: Object.keys(importedGlbs).length,
      embeddedAudio: customAudio.length
    }
  };
}
