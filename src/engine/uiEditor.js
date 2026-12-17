import { hapticImpact } from './mobileBridge.js';

let uidCounter = 1;

export const UI_PRESETS = {
  actionRpg: [
    {
      id: 'ui_hp_panel',
      name: 'StatusPanel',
      type: 'panel',
      x: 3,
      y: 4,
      width: 224,
      height: 62,
      bgColor: '#0f131a',
      borderColor: '#ffffff',
      borderRadius: 12,
      opacity: 0.78,
      visible: true
    },
    {
      id: 'ui_hp_bar',
      name: 'HealthBar',
      type: 'bar',
      label: 'HP',
      binding: 'health',
      value: 100,
      max: 100,
      showValue: true,
      x: 4.5,
      y: 7,
      width: 196,
      height: 26,
      fillColor: '#22c55e',
      bgColor: '#1f2633',
      textColor: '#f8fafc',
      borderRadius: 8,
      opacity: 1,
      visible: true
    },
    {
      id: 'ui_score_lbl',
      name: 'ScoreLabel',
      type: 'label',
      text: 'SCORE: {score}  •  COINS: {coins}/{coins_total}',
      x: 68,
      y: 4.5,
      width: 240,
      height: 36,
      fontSize: 13,
      fontWeight: 700,
      textColor: '#f8fafc',
      bgColor: '#0f131a',
      borderRadius: 99,
      opacity: 0.84,
      visible: true
    },
    {
      id: 'ui_boost_btn',
      name: 'BoostButton',
      type: 'button',
      text: '⚡ BOOST',
      action: 'jump',
      lfsCode: 'jump_player 19\nsay "HUD Boost triggered!"',
      x: 82,
      y: 78,
      width: 112,
      height: 40,
      fontSize: 13,
      bgColor: '#2563eb',
      textColor: '#ffffff',
      borderRadius: 10,
      opacity: 0.95,
      visible: true
    }
  ],
  fpsHud: [
    {
      id: 'ui_fps_reticle',
      name: 'Crosshair',
      type: 'crosshair',
      style: 'cross',
      x: 50,
      y: 50,
      width: 28,
      height: 28,
      textColor: '#f8fafc',
      opacity: 0.9,
      visible: true
    },
    {
      id: 'ui_fps_hp',
      name: 'HealthBar',
      type: 'bar',
      label: 'ARMOR / HP',
      binding: 'health',
      value: 100,
      max: 100,
      showValue: true,
      x: 3,
      y: 84,
      width: 210,
      height: 28,
      fillColor: '#38bdf8',
      bgColor: '#141923',
      textColor: '#f8fafc',
      borderRadius: 6,
      opacity: 0.95,
      visible: true
    },
    {
      id: 'ui_fps_time',
      name: 'MatchTimer',
      type: 'label',
      text: 'TIME {timer}',
      x: 42,
      y: 3.5,
      width: 130,
      height: 30,
      fontSize: 13,
      fontWeight: 700,
      textColor: '#f8fafc',
      bgColor: '#0f131a',
      borderRadius: 8,
      opacity: 0.82,
      visible: true
    }
  ],
  minimal: [
    {
      id: 'ui_min_score',
      name: 'ScoreLabel',
      type: 'label',
      text: 'Score {score}',
      x: 4,
      y: 4,
      width: 132,
      height: 34,
      fontSize: 14,
      fontWeight: 700,
      textColor: '#f8fafc',
      bgColor: '#11151d',
      borderRadius: 10,
      opacity: 0.86,
      visible: true
    },
    {
      id: 'ui_min_heal',
      name: 'HealBtn',
      type: 'button',
      text: '+10 Score',
      action: 'add_score',
      lfsCode: '',
      x: 82,
      y: 4,
      width: 112,
      height: 34,
      fontSize: 12,
      bgColor: '#272d38',
      textColor: '#f8fafc',
      borderRadius: 8,
      opacity: 0.92,
      visible: true
    }
  ]
};

export function createDefaultUIElement(type, index = 1) {
  const id = `ui_${Date.now().toString(36)}_${uidCounter++}`;
  if (type === 'bar') {
    return {
      id,
      name: `HealthBar_${index}`,
      type: 'bar',
      label: 'HP',
      binding: 'health',
      value: 100,
      max: 100,
      showValue: true,
      x: 6,
      y: 12,
      width: 196,
      height: 26,
      fillColor: '#22c55e',
      bgColor: '#1f2633',
      textColor: '#f8fafc',
      borderRadius: 8,
      opacity: 1,
      visible: true
    };
  }
  if (type === 'label') {
    return {
      id,
      name: `ScoreLabel_${index}`,
      type: 'label',
      text: 'Score: {score}',
      x: 40,
      y: 12,
      width: 165,
      height: 34,
      fontSize: 13,
      fontWeight: 700,
      textColor: '#f8fafc',
      bgColor: '#12161f',
      borderRadius: 8,
      opacity: 0.88,
      visible: true
    };
  }
  if (type === 'button') {
    return {
      id,
      name: `Button_${index}`,
      type: 'button',
      text: 'Action',
      action: 'jump',
      lfsCode: '',
      x: 42,
      y: 72,
      width: 124,
      height: 40,
      fontSize: 13,
      bgColor: '#2563eb',
      textColor: '#ffffff',
      borderRadius: 10,
      opacity: 0.96,
      visible: true
    };
  }
  if (type === 'panel') {
    return {
      id,
      name: `Panel_${index}`,
      type: 'panel',
      x: 10,
      y: 10,
      width: 220,
      height: 96,
      bgColor: '#0f131a',
      borderColor: '#ffffff',
      borderRadius: 12,
      opacity: 0.72,
      visible: true
    };
  }
  return {
    id,
    name: `Crosshair_${index}`,
    type: 'crosshair',
    style: 'cross',
    x: 50,
    y: 50,
    width: 28,
    height: 28,
    textColor: '#f8fafc',
    opacity: 0.9,
    visible: true
  };
}

function interpolateText(template, state) {
  return String(template ?? '')
    .replace(/\{coins\}/gi, String(state.coins ?? 0))
    .replace(/\{coins_total\}/gi, String(state.coinsTotal ?? 0))
    .replace(/\{score\}/gi, String(state.score ?? 0))
    .replace(/\{health\}/gi, String(Math.round(state.health ?? 100)))
    .replace(/\{max_health\}/gi, String(Math.round(state.maxHealth ?? 100)))
    .replace(/\{timer\}/gi, String(state.timer ?? '00:00'));
}

function buildWidgetInnerHTML(el, state) {
  if (el.type === 'bar') {
    const rawVal = el.binding === 'health' && state ? state.health : el.value;
    const rawMax = el.binding === 'health' && state ? state.maxHealth : el.max;
    const max = Math.max(1, Number(rawMax) || 100);
    const val = Math.max(0, Math.min(max, Number(rawVal) || 0));
    const pct = (val / max) * 100;
    const labelText = el.label ? `${el.label}` : '';
    const valText = el.showValue ? `${Math.round(val)} / ${Math.round(max)}` : '';
    return `
      <div class="hud-bar-track" style="background:${el.bgColor};border-radius:${el.borderRadius}px;">
        <div class="hud-bar-fill" style="width:${pct.toFixed(1)}%;background:${el.fillColor};border-radius:${Math.max(0, el.borderRadius - 1)}px;"></div>
        <div class="hud-bar-text" style="color:${el.textColor};">
          <span>${labelText}</span>
          <span>${valText}</span>
        </div>
      </div>
    `;
  }

  if (el.type === 'label') {
    const rendered = state ? interpolateText(el.text, state) : el.text;
    return `
      <div class="hud-label-box" style="background:${el.bgColor};color:${el.textColor};font-size:${el.fontSize}px;font-weight:${el.fontWeight || 600};border-radius:${el.borderRadius}px;">
        ${rendered}
      </div>
    `;
  }

  if (el.type === 'button') {
    const rendered = state ? interpolateText(el.text, state) : el.text;
    return `
      <div class="hud-button-box" style="background:${el.bgColor};color:${el.textColor};font-size:${el.fontSize}px;border-radius:${el.borderRadius}px;">
        ${rendered}
      </div>
    `;
  }

  if (el.type === 'panel') {
    return `
      <div class="hud-panel-box" style="background:${el.bgColor};border:1px solid ${el.borderColor || '#ffffff'}33;border-radius:${el.borderRadius}px;"></div>
    `;
  }

  const col = el.textColor || '#f8fafc';
  if (el.style === 'dot') {
    return `<div class="hud-crosshair"><span style="width:6px;height:6px;border-radius:50%;background:${col};box-shadow:0 0 6px #000;"></span></div>`;
  }
  if (el.style === 'ring') {
    return `<div class="hud-crosshair"><span style="width:70%;height:70%;border-radius:50%;border:2px solid ${col};box-shadow:0 0 4px #000;"></span></div>`;
  }
  return `
    <div class="hud-crosshair">
      <span class="ch-h" style="background:${col};"></span>
      <span class="ch-v" style="background:${col};"></span>
    </div>
  `;
}

export class UIOverlayManager {
  constructor({ onSelect, onChange, onAction, onToast, onLog }) {
    // Initialize default Action RPG HUD silently (never invoke callbacks inside constructor to avoid TDZ crashes)
    this.elements = JSON.parse(JSON.stringify(UI_PRESETS.actionRpg));
    this.selectedId = this.elements[1]?.id || this.elements[0]?.id || null;
    this.snapGrid = true;
    this.showInPlayMode = true;

    this.onSelect = onSelect || (() => {});
    this.onChange = onChange || (() => {});
    this.onAction = onAction || (() => {});
    this.onToast = onToast || (() => {});
    this.onLog = onLog || (() => {});

    this.stageEl = document.getElementById('ui-canvas-stage');
    this.runtimeLayer = document.getElementById('custom-hud-layer');
    this.runtimeNodes = new Map();

    this.dragState = null;
    this.bindStageEvents();
    this.renderEditorCanvas();
  }

  getSelected() {
    return this.elements.find((e) => e.id === this.selectedId) || null;
  }

  select(id) {
    this.selectedId = id;
    this.renderEditorCanvas();
    this.onSelect(this.getSelected());
  }

  addElement(type) {
    const el = createDefaultUIElement(type, this.elements.length + 1);
    this.elements.push(el);
    this.selectedId = el.id;
    this.renderEditorCanvas();
    this.onSelect(el);
    this.onChange();
    hapticImpact('light');
    this.onLog(`Added HUD ${type}: ${el.name}`);
    return el;
  }

  duplicateSelected() {
    const cur = this.getSelected();
    if (!cur) return this.onToast('Select a UI widget first');
    const copy = JSON.parse(JSON.stringify(cur));
    copy.id = `ui_${Date.now().toString(36)}_${uidCounter++}`;
    copy.name = `${cur.name}_copy`;
    copy.x = Math.min(92, Number(cur.x) + 3);
    copy.y = Math.min(92, Number(cur.y) + 4);
    this.elements.push(copy);
    this.selectedId = copy.id;
    this.renderEditorCanvas();
    this.onSelect(copy);
    this.onChange();
    hapticImpact('light');
  }

  deleteSelected() {
    if (!this.selectedId) return this.onToast('Select a UI widget first');
    const idx = this.elements.findIndex((e) => e.id === this.selectedId);
    if (idx < 0) return;
    const removed = this.elements.splice(idx, 1)[0];
    this.selectedId = this.elements[0]?.id || null;
    this.renderEditorCanvas();
    this.onSelect(this.getSelected());
    this.onChange();
    hapticImpact('light');
    this.onLog(`Removed HUD widget: ${removed.name}`);
  }

  loadPreset(key, notify = true) {
    if (key === 'clear') {
      this.elements = [];
      this.selectedId = null;
    } else {
      const src = UI_PRESETS[key] || UI_PRESETS.actionRpg;
      this.elements = JSON.parse(JSON.stringify(src));
      this.selectedId = this.elements[1]?.id || this.elements[0]?.id || null;
    }
    this.renderEditorCanvas();
    this.onSelect(this.getSelected());
    if (notify) {
      this.onChange();
      this.onToast(key === 'clear' ? 'Cleared HUD canvas' : `Loaded HUD preset: ${key}`);
    }
  }

  serialize() {
    return {
      showInPlayMode: this.showInPlayMode,
      elements: JSON.parse(JSON.stringify(this.elements))
    };
  }

  deserialize(data) {
    if (!data) return;
    this.showInPlayMode = data.showInPlayMode !== false;
    this.elements = Array.isArray(data.elements) ? JSON.parse(JSON.stringify(data.elements)) : [];
    this.selectedId = this.elements[0]?.id || null;
    this.renderEditorCanvas();
    this.onSelect(this.getSelected());
  }

  alignSelected(dir) {
    const el = this.getSelected();
    if (!el || !this.stageEl) return;
    const sw = this.stageEl.clientWidth || 640;
    const sh = this.stageEl.clientHeight || 360;
    const wPct = (el.width / sw) * 100;
    const hPct = (el.height / sh) * 100;

    if (dir === 'left') el.x = 3;
    else if (dir === 'centerX') el.x = el.type === 'crosshair' ? 50 : Math.max(0, Number(((100 - wPct) / 2).toFixed(1)));
    else if (dir === 'right') el.x = Math.max(0, Number((97 - wPct).toFixed(1)));
    else if (dir === 'top') el.y = 4;
    else if (dir === 'centerY') el.y = el.type === 'crosshair' ? 50 : Math.max(0, Number(((100 - hPct) / 2).toFixed(1)));
    else if (dir === 'bottom') el.y = Math.max(0, Number((95 - hPct).toFixed(1)));

    this.renderEditorCanvas();
    this.onSelect(el);
    this.onChange();
  }

  bindStageEvents() {
    if (!this.stageEl) return;

    this.stageEl.addEventListener('pointerdown', (e) => {
      if (e.target === this.stageEl) {
        this.select(null);
      }
    });

    window.addEventListener('pointermove', (e) => {
      if (!this.dragState) return;
      const { mode, el, startX, startY, origX, origY, origW, origH, stageRect } = this.dragState;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;

      if (mode === 'move') {
        let nx = origX + (dx / stageRect.width) * 100;
        let ny = origY + (dy / stageRect.height) * 100;
        if (this.snapGrid) {
          nx = Math.round(nx / 2) * 2;
          ny = Math.round(ny / 2) * 2;
        }
        el.x = Math.max(0, Math.min(96, Number(nx.toFixed(1))));
        el.y = Math.max(0, Math.min(94, Number(ny.toFixed(1))));
      } else if (mode === 'resize') {
        let nw = origW + dx;
        let nh = origH + dy;
        if (this.snapGrid) {
          nw = Math.round(nw / 4) * 4;
          nh = Math.round(nh / 4) * 4;
        }
        el.width = Math.max(20, Math.min(560, Math.round(nw)));
        el.height = Math.max(18, Math.min(260, Math.round(nh)));
      }
      this.renderEditorCanvas();
    });

    window.addEventListener('pointerup', () => {
      if (!this.dragState) return;
      const movedEl = this.dragState.el;
      this.dragState = null;
      this.onSelect(movedEl);
      this.onChange();
    });
  }

  renderEditorCanvas() {
    if (!this.stageEl) return;
    this.stageEl.innerHTML = '';
    this.stageEl.classList.toggle('grid-on', this.snapGrid);

    const previewState = { coins: 3, coinsTotal: 5, score: 120, health: 85, maxHealth: 100, timer: '01:24' };

    for (const el of this.elements) {
      const node = document.createElement('div');
      node.className = `ui-widget-node${el.id === this.selectedId ? ' selected' : ''}${!el.visible ? ' hidden-node' : ''}`;
      node.style.left = `${el.x}%`;
      node.style.top = `${el.y}%`;
      node.style.width = `${el.width}px`;
      node.style.height = `${el.height}px`;
      node.style.opacity = String(el.opacity ?? 1);
      if (el.type === 'crosshair') {
        node.style.transform = 'translate(-50%, -50%)';
      }

      node.innerHTML = buildWidgetInnerHTML(el, previewState);

      if (el.id === this.selectedId) {
        const tag = document.createElement('div');
        tag.className = 'ui-sel-tag';
        tag.textContent = el.name;
        node.appendChild(tag);

        const handle = document.createElement('div');
        handle.className = 'ui-resize-handle';
        handle.title = 'Drag to resize';
        handle.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
          e.preventDefault();
          this.dragState = {
            mode: 'resize',
            el,
            startX: e.clientX,
            startY: e.clientY,
            origW: el.width,
            origH: el.height,
            stageRect: this.stageEl.getBoundingClientRect()
          };
        });
        node.appendChild(handle);
      }

      node.addEventListener('pointerdown', (e) => {
        if (e.target.classList.contains('ui-resize-handle')) return;
        e.stopPropagation();
        e.preventDefault();
        this.select(el.id);
        this.dragState = {
          mode: 'move',
          el,
          startX: e.clientX,
          startY: e.clientY,
          origX: Number(el.x) || 0,
          origY: Number(el.y) || 0,
          stageRect: this.stageEl.getBoundingClientRect()
        };
      });

      this.stageEl.appendChild(node);
    }
  }

  mountRuntime(initialState) {
    if (!this.runtimeLayer) return;
    this.runtimeLayer.innerHTML = '';
    this.runtimeNodes.clear();

    if (!this.showInPlayMode || !this.elements.length) {
      this.runtimeLayer.classList.add('hidden');
      return;
    }

    this.runtimeLayer.classList.remove('hidden');

    for (const el of this.elements) {
      const runtimeCopy = JSON.parse(JSON.stringify(el));
      const node = document.createElement('div');
      node.className = `hud-runtime-node${runtimeCopy.type === 'button' ? ' interactive' : ''}`;
      node.style.left = `${runtimeCopy.x}%`;
      node.style.top = `${runtimeCopy.y}%`;
      node.style.width = `${runtimeCopy.width}px`;
      node.style.height = `${runtimeCopy.height}px`;
      node.style.opacity = String(runtimeCopy.opacity ?? 1);
      if (!runtimeCopy.visible) node.style.display = 'none';
      if (runtimeCopy.type === 'crosshair') {
        node.style.transform = 'translate(-50%, -50%)';
      }

      node.innerHTML = buildWidgetInnerHTML(runtimeCopy, initialState);

      if (runtimeCopy.type === 'button') {
        node.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
          e.preventDefault();
          node.classList.add('pressed');
          hapticImpact('light');
          this.onAction(runtimeCopy);
        });
        const release = () => node.classList.remove('pressed');
        node.addEventListener('pointerup', release);
        node.addEventListener('pointercancel', release);
        node.addEventListener('pointerleave', release);
      }

      this.runtimeLayer.appendChild(node);
      this.runtimeNodes.set(runtimeCopy.name.toLowerCase(), { data: runtimeCopy, node });
    }
  }

  updateRuntime(state) {
    if (!this.runtimeLayer || this.runtimeLayer.classList.contains('hidden')) return;
    for (const { data, node } of this.runtimeNodes.values()) {
      if (!data.visible) {
        node.style.display = 'none';
        continue;
      }
      node.style.display = '';
      if (data.type === 'bar' || data.type === 'label' || data.type === 'button') {
        node.innerHTML = buildWidgetInnerHTML(data, state);
      }
    }
  }

  setRuntimeWidgetValue(targetName, value) {
    const key = String(targetName || '').trim().toLowerCase();
    const entry = this.runtimeNodes.get(key);
    if (!entry) return false;
    const { data } = entry;
    if (data.type === 'bar') {
      data.binding = 'custom';
      data.value = Number(value) || 0;
    } else if (data.type === 'label' || data.type === 'button') {
      data.text = String(value ?? '');
    } else if (typeof value === 'boolean') {
      data.visible = value;
    }
    return true;
  }

  unmountRuntime() {
    if (!this.runtimeLayer) return;
    this.runtimeLayer.innerHTML = '';
    this.runtimeLayer.classList.add('hidden');
    this.runtimeNodes.clear();
  }
}
