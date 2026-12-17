/**
 * Aether3D Web Audio Synthesized Sound Engine & Custom Audio Importer
 * Zero dependencies — works 100% offline on Android, iOS, and Web.
 */

export const BUILTIN_SOUNDS = [
  { id: 'jump', label: 'Jump', desc: 'Crisp upward leap sweep' },
  { id: 'bounce', label: 'Bounce', desc: 'Springy jump pad boing' },
  { id: 'coin', label: 'Coin', desc: 'Bright 2-note pickup chime' },
  { id: 'heal', label: 'Heal', desc: 'Warm rising harmonic shimmer' },
  { id: 'hit', label: 'Hit', desc: 'Impact thud & damage burst' },
  { id: 'explosion', label: 'Explosion', desc: 'Deep rumble & noise blast' },
  { id: 'laser', label: 'Laser', desc: 'Sci-fi zap sweep' },
  { id: 'chime', label: 'Chime', desc: 'Crystalline bell tone' },
  { id: 'click', label: 'Click', desc: 'Tactile UI button tap' },
  { id: 'win', label: 'Win', desc: 'Upbeat 4-note victory fanfare' }
];

const SOUND_ALIASES = {
  damage: 'hit',
  hurt: 'hit',
  boom: 'explosion',
  blast: 'explosion',
  pickup: 'coin',
  powerup: 'heal',
  boing: 'bounce',
  zap: 'laser',
  bell: 'chime',
  tap: 'click',
  victory: 'win',
  fanfare: 'win'
};

function sanitizeSoundName(filename = 'sound') {
  return filename
    .replace(/\.[^/.]+$/, '')
    .replace(/[^a-zA-Z0-9_\- ]+/g, '_')
    .trim() || 'custom_sound';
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

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.muted = false;
    this.masterVolume = 0.8;
    this.noiseBuffer = null;

    // key (lowercase base name) -> { id, name, filename, mimeType, duration, buffer, base64 }
    this.customSounds = new Map();
    this.activeSources = new Set();

    const unlock = () => {
      this.ensureContext();
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : this.masterVolume;
        this.masterGain.connect(this.ctx.destination);
      } catch {
        return null;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  getNoiseBuffer(ctx) {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = ctx.sampleRate * 1.2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  isMuted() {
    return this.muted;
  }

  setMuted(flag) {
    this.muted = !!flag;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.masterVolume, this.ctx.currentTime, 0.015);
    }
    return this.muted;
  }

  toggleMute() {
    return this.setMuted(!this.muted);
  }

  setMasterVolume(vol) {
    this.masterVolume = Math.max(0, Math.min(1, Number(vol) || 0));
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.015);
    }
  }

  getMasterVolume() {
    return this.masterVolume;
  }

  getCustomSoundsList() {
    return Array.from(this.customSounds.values());
  }

  exportCustomAudioData() {
    return this.getCustomSoundsList()
      .filter((s) => s.base64)
      .map((s) => ({
        id: s.id,
        name: s.name,
        filename: s.filename,
        mimeType: s.mimeType || 'audio/mpeg',
        base64: s.base64
      }));
  }

  getAllSoundNames() {
    return [
      ...BUILTIN_SOUNDS.map((s) => s.id),
      ...this.getCustomSoundsList().map((s) => s.name)
    ];
  }

  removeCustomSound(name) {
    const key = String(name || '').trim().toLowerCase();
    this.stopSound(key);
    return this.customSounds.delete(key);
  }

  async importAudioFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return [];

    const ctx = this.ensureContext();
    if (!ctx) throw new Error('Web Audio API is unavailable on this device.');

    const imported = [];
    for (const file of files) {
      const arrayBuf = await file.arrayBuffer();
      const base64 = arrayBufferToBase64(arrayBuf);
      const audioBuffer = await ctx.decodeAudioData(arrayBuf.slice(0));
      const cleanName = sanitizeSoundName(file.name);
      const key = cleanName.toLowerCase();
      const entry = {
        id: key,
        name: cleanName,
        filename: file.name,
        mimeType: file.type || 'audio/mpeg',
        duration: audioBuffer.duration,
        buffer: audioBuffer,
        base64
      };
      this.customSounds.set(key, entry);
      imported.push(entry);
    }
    return imported;
  }

  stopSound(name) {
    const key = name ? String(name).trim().toLowerCase().replace(/\.[^/.]+$/, '') : null;
    for (const item of Array.from(this.activeSources)) {
      if (!key || item.key === key) {
        try { item.src.stop(); } catch { /* already ended */ }
        this.activeSources.delete(item);
      }
    }
  }

  stopAll() {
    this.stopSound(null);
  }

  playSound(name = 'chime', volume = 0.85, loop = false) {
    if (this.muted) return false;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return false;

    const raw = String(name || 'chime').trim().toLowerCase();
    const stem = raw.replace(/\.[^/.]+$/, '');
    const vol = Math.max(0, Math.min(1.5, Number(volume ?? 0.85)));

    const custom = this.customSounds.get(raw) || this.customSounds.get(stem);
    if (custom) {
      const src = ctx.createBufferSource();
      src.buffer = custom.buffer;
      src.loop = !!loop;

      const gain = ctx.createGain();
      gain.gain.value = vol;
      src.connect(gain);
      gain.connect(this.masterGain);

      const handle = { key: custom.id, src };
      this.activeSources.add(handle);
      src.onended = () => this.activeSources.delete(handle);
      src.start(0);
      return true;
    }

    const preset = SOUND_ALIASES[stem] || stem;
    return this.playSynthPreset(ctx, preset, vol);
  }

  playSynthPreset(ctx, preset, vol) {
    const now = ctx.currentTime;
    const out = ctx.createGain();
    out.gain.value = vol;
    out.connect(this.masterGain);

    const tone = (type, freqStart, freqEnd, dur, startOffset = 0, peak = 0.35) => {
      const t0 = now + startOffset;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, t0);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + dur);
      }
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(peak, t0 + Math.min(0.015, dur * 0.2));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g);
      g.connect(out);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    };

    const noise = (dur, filterStart, filterEnd, peak = 0.35, startOffset = 0) => {
      const t0 = now + startOffset;
      const src = ctx.createBufferSource();
      src.buffer = this.getNoiseBuffer(ctx);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(filterStart, t0);
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, filterEnd), t0 + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(peak, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(filter);
      filter.connect(g);
      g.connect(out);
      src.start(t0);
      src.stop(t0 + dur + 0.02);
    };

    switch (preset) {
      case 'jump':
        tone('triangle', 220, 560, 0.16, 0, 0.32);
        tone('sine', 330, 720, 0.12, 0.02, 0.14);
        return true;

      case 'bounce':
        tone('sine', 160, 760, 0.26, 0, 0.42);
        tone('triangle', 240, 920, 0.22, 0.03, 0.22);
        return true;

      case 'coin':
        tone('sine', 987.77, 987.77, 0.08, 0, 0.3);
        tone('triangle', 1318.51, 1318.51, 0.24, 0.075, 0.34);
        return true;

      case 'heal':
        tone('sine', 523.25, 523.25, 0.18, 0, 0.22);
        tone('sine', 659.25, 659.25, 0.2, 0.07, 0.24);
        tone('sine', 783.99, 783.99, 0.24, 0.14, 0.25);
        tone('triangle', 1046.5, 1046.5, 0.34, 0.21, 0.22);
        return true;

      case 'hit':
        tone('sawtooth', 165, 48, 0.18, 0, 0.38);
        noise(0.14, 1400, 180, 0.35, 0);
        return true;

      case 'explosion':
        tone('sine', 120, 28, 0.52, 0, 0.55);
        tone('sawtooth', 85, 24, 0.42, 0, 0.25);
        noise(0.62, 1800, 95, 0.52, 0);
        return true;

      case 'laser':
        tone('sawtooth', 1180, 180, 0.18, 0, 0.26);
        tone('square', 880, 140, 0.15, 0.01, 0.12);
        return true;

      case 'chime':
        tone('sine', 880, 880, 0.38, 0, 0.28);
        tone('triangle', 1760, 1760, 0.26, 0.015, 0.12);
        return true;

      case 'click':
        tone('triangle', 680, 320, 0.045, 0, 0.24);
        return true;

      case 'win':
        tone('triangle', 523.25, 523.25, 0.14, 0, 0.28);
        tone('triangle', 659.25, 659.25, 0.14, 0.11, 0.28);
        tone('triangle', 783.99, 783.99, 0.14, 0.22, 0.3);
        tone('sine', 1046.5, 1046.5, 0.48, 0.33, 0.36);
        tone('triangle', 523.25, 523.25, 0.45, 0.33, 0.16);
        return true;

      default:
        tone('sine', 620, 480, 0.12, 0, 0.2);
        return false;
    }
  }
}
