import * as THREE from 'three';

const cache = new Map();
const customTextureRegistry = new Map();
let customTexCounter = 1;

function makeCanvas(size = 512) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return { c, ctx: c.getContext('2d'), size };
}

function finalizeTexture(canvas, isColor = true, repeat = 2) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = 8;
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export const TEXTURE_NAMES = [
  { id: 'none', label: 'None (Solid PBR)' },
  { id: 'hardwood', label: 'Glossy Hardwood Planks' },
  { id: 'plaster', label: 'Warm Matte Plaster' },
  { id: 'rug', label: 'Patterned Woven Rug' },
  { id: 'fabric', label: 'Woven Linen Fabric' },
  { id: 'wood', label: 'Timber Wood' },
  { id: 'marble', label: 'Veined Marble' },
  { id: 'brick', label: 'Stone Masonry' },
  { id: 'metal', label: 'Brushed Metal' },
  { id: 'carbon', label: 'Carbon Fiber' },
  { id: 'grid', label: 'Prototype Grid' },
  { id: 'hex', label: 'Cyber Hex Panel' }
];

export function getAllTextureOptions() {
  const customOpts = Array.from(customTextureRegistry.values()).map((entry) => ({
    id: entry.id,
    label: `Custom: ${entry.label}`
  }));
  return [...TEXTURE_NAMES, ...customOpts];
}

export function importCustomTextureFile(file) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error('No image file selected.'));
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const id = `custom_tex_${customTexCounter++}`;
        const label = file.name.replace(/\.[^/.]+$/, '').slice(0, 24) || id;
        const { c, ctx } = makeCanvas(512);
        ctx.drawImage(img, 0, 0, 512, 512);

        // Generate grayscale micro-bump map from luminance
        const { c: bc, ctx: bctx } = makeCanvas(512);
        bctx.drawImage(img, 0, 0, 512, 512);
        const imgData = bctx.getImageData(0, 0, 512, 512);
        const d = imgData.data;
        for (let i = 0; i < d.length; i += 4) {
          const lum = Math.round(d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114);
          d[i] = d[i + 1] = d[i + 2] = lum;
        }
        bctx.putImageData(imgData, 0, 0);

        customTextureRegistry.set(id, { id, label, colorCanvas: c, bumpCanvas: bc });
        resolve({ id, label });
      };
      img.onerror = () => reject(new Error('Failed to decode image texture.'));
      img.src = reader.result;
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Generates high-detail PBR texture sets (Albedo + Bump + Roughness maps)
 * cached by id + repeat so mobile GPU memory stays tiny.
 */
export function getProceduralTextureSet(id, repeat = 2) {
  if (!id || id === 'none') return null;
  const key = `${id}:${repeat}`;
  if (cache.has(key)) return cache.get(key);

  if (customTextureRegistry.has(id)) {
    const custom = customTextureRegistry.get(id);
    const result = {
      map: finalizeTexture(custom.colorCanvas, true, repeat),
      bumpMap: finalizeTexture(custom.bumpCanvas, false, repeat),
      roughnessMap: null
    };
    cache.set(key, result);
    return result;
  }

  const { c, ctx, size } = makeCanvas(512);
  const { c: bc, ctx: bctx } = makeCanvas(512);
  const { c: rc, ctx: rctx } = makeCanvas(512);
  let hasRoughnessMap = false;

  if (id === 'hardwood') {
    hasRoughnessMap = true;
    ctx.fillStyle = '#4e2d18';
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#888888';
    bctx.fillRect(0, 0, size, size);
    // Low roughness (dark = glossy varnished wood) with high roughness (bright) in plank seams
    rctx.fillStyle = '#4a4a4a';
    rctx.fillRect(0, 0, size, size);

    const plankH = 64;
    for (let row = 0; row < size / plankH; row++) {
      const y = row * plankH;
      const jointX = ((row * 197 + 90) % 380) + 64;
      const toneShift = ((row * 17) % 24) - 12;
      const baseR = 104 + toneShift;
      const baseG = 58 + Math.round(toneShift * 0.65);
      const baseB = 30 + Math.round(toneShift * 0.4);

      const drawPlank = (x0, w, extraShift) => {
        ctx.fillStyle = `rgb(${baseR + extraShift}, ${baseG + Math.round(extraShift * 0.6)}, ${baseB + Math.round(extraShift * 0.35)})`;
        ctx.fillRect(x0, y + 1, w, plankH - 2);

        const roughVal = 52 + ((row * 13 + extraShift + 30) % 26);
        rctx.fillStyle = `rgb(${roughVal}, ${roughVal}, ${roughVal})`;
        rctx.fillRect(x0, y + 1, w, plankH - 2);

        // Realistic flowing wood grain fibers
        for (let g = 0; g < 48; g++) {
          const gy = y + 3 + ((g * 37 + row * 19) % (plankH - 6));
          const dark = g % 3 === 0;
          ctx.fillStyle = dark ? 'rgba(28, 12, 4, 0.24)' : 'rgba(165, 108, 62, 0.14)';
          ctx.fillRect(x0, gy, w, dark ? 1.4 : 1.0);
          bctx.fillStyle = dark ? 'rgba(70,70,70,0.28)' : 'rgba(185,185,185,0.22)';
          bctx.fillRect(x0, gy, w, 1.2);
          rctx.fillStyle = dark ? 'rgba(110,110,110,0.25)' : 'rgba(35,35,35,0.22)';
          rctx.fillRect(x0, gy, w, 1.4);
        }
      };

      drawPlank(0, jointX - 2, 0);
      drawPlank(jointX + 1, size - jointX - 1, 9);

      // Matte recessed seams between planks
      ctx.fillStyle = '#241208';
      ctx.fillRect(0, y + plankH - 2, size, 2);
      ctx.fillRect(jointX - 2, y, 3, plankH);

      bctx.fillStyle = '#121212';
      bctx.fillRect(0, y + plankH - 2, size, 3);
      bctx.fillRect(jointX - 2, y, 3, plankH);

      rctx.fillStyle = '#e5e5e5';
      rctx.fillRect(0, y + plankH - 2, size, 3);
      rctx.fillRect(jointX - 2, y, 3, plankH);
    }
  } else if (id === 'plaster') {
    hasRoughnessMap = true;
    ctx.fillStyle = '#dfd0b5';
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, size, size);
    rctx.fillStyle = '#dcdcdc';
    rctx.fillRect(0, 0, size, size);

    // Subtle micro-stipple plaster variation
    for (let i = 0; i < 4200; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const r = 1 + Math.random() * 2.8;
      const warm = i % 2 === 0;
      ctx.fillStyle = warm ? 'rgba(255,248,234,0.06)' : 'rgba(140,120,92,0.05)';
      ctx.fillRect(x, y, r, r);
      bctx.fillStyle = warm ? 'rgba(160,160,160,0.18)' : 'rgba(95,95,95,0.18)';
      bctx.fillRect(x, y, r, r);
      rctx.fillStyle = warm ? 'rgba(235,235,235,0.2)' : 'rgba(205,205,205,0.2)';
      rctx.fillRect(x, y, r, r);
    }
  } else if (id === 'rug') {
    hasRoughnessMap = true;
    // Rich dark espresso & warm gold woven runner rug
    ctx.fillStyle = '#2b211a';
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#707070';
    bctx.fillRect(0, 0, size, size);
    rctx.fillStyle = '#e8e8e8';
    rctx.fillRect(0, 0, size, size);

    // Outer & inner decorative borders
    ctx.strokeStyle = '#9c7e54';
    ctx.lineWidth = 14;
    ctx.strokeRect(20, 20, size - 40, size - 40);
    ctx.strokeStyle = '#5c4632';
    ctx.lineWidth = 6;
    ctx.strokeRect(42, 42, size - 84, size - 84);
    ctx.strokeStyle = '#b69567';
    ctx.lineWidth = 3;
    ctx.strokeRect(54, 54, size - 108, size - 108);

    // Woven diamond medallion lattice
    for (let y = 78; y <= size - 78; y += 44) {
      for (let x = 78; x <= size - 78; x += 44) {
        ctx.strokeStyle = '#a9895b';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(x, y - 14);
        ctx.lineTo(x + 12, y);
        ctx.lineTo(x, y + 14);
        ctx.lineTo(x - 12, y);
        ctx.closePath();
        ctx.stroke();

        ctx.fillStyle = '#6d4c33';
        ctx.beginPath();
        ctx.arc(x, y, 4.5, 0, Math.PI * 2);
        ctx.fill();

        bctx.fillStyle = '#b4b4b4';
        bctx.fillRect(x - 10, y - 10, 20, 20);
      }
    }

    // Fine woven fiber threads
    for (let y = 0; y < size; y += 4) {
      ctx.fillStyle = y % 8 === 0 ? 'rgba(255,235,205,0.045)' : 'rgba(0,0,0,0.07)';
      ctx.fillRect(0, y, size, 2);
      bctx.fillStyle = y % 8 === 0 ? 'rgba(200,200,200,0.16)' : 'rgba(40,40,40,0.16)';
      bctx.fillRect(0, y, size, 2);
    }
  } else if (id === 'fabric') {
    hasRoughnessMap = true;
    ctx.fillStyle = '#c8baa4';
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, size, size);
    rctx.fillStyle = '#ebebeb';
    rctx.fillRect(0, 0, size, size);

    for (let i = 0; i < size; i += 4) {
      ctx.fillStyle = i % 8 === 0 ? 'rgba(255,250,240,0.12)' : 'rgba(90,78,62,0.09)';
      ctx.fillRect(0, i, size, 2);
      ctx.fillRect(i, 0, 2, size);
      bctx.fillStyle = i % 8 === 0 ? 'rgba(185,185,185,0.22)' : 'rgba(70,70,70,0.22)';
      bctx.fillRect(0, i, size, 2);
      bctx.fillRect(i, 0, 2, size);
    }
  } else if (id === 'grid') {
    ctx.fillStyle = '#202634';
    ctx.fillRect(0, 0, size, size);
    const step = 64;
    for (let y = 0; y < size; y += step) {
      for (let x = 0; x < size; x += step) {
        const dark = ((x / step) + (y / step)) % 2 === 0;
        ctx.fillStyle = dark ? '#252d3e' : '#1b202e';
        ctx.fillRect(x, y, step, step);
      }
    }
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= size; i += step) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, size); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(size, i); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, size - 4, size - 4);

    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, size, size);
    bctx.strokeStyle = '#303030';
    bctx.lineWidth = 3;
    for (let i = 0; i <= size; i += step) {
      bctx.beginPath(); bctx.moveTo(i, 0); bctx.lineTo(i, size); bctx.stroke();
      bctx.beginPath(); bctx.moveTo(0, i); bctx.lineTo(size, i); bctx.stroke();
    }
  } else if (id === 'hex') {
    ctx.fillStyle = '#111827';
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#404040';
    bctx.fillRect(0, 0, size, size);
    const r = 34;
    const dx = r * 1.5;
    const dy = r * Math.sqrt(3);
    for (let row = -1; row < size / dy + 2; row++) {
      for (let col = -1; col < size / dx + 2; col++) {
        const cx = col * dx;
        const cy = row * dy + (col % 2 ? dy / 2 : 0);
        const drawHex = (context, radius, fill, stroke, lw) => {
          context.beginPath();
          for (let i = 0; i < 6; i++) {
            const a = (Math.PI / 3) * i;
            const px = cx + Math.cos(a) * radius;
            const py = cy + Math.sin(a) * radius;
            if (i === 0) context.moveTo(px, py); else context.lineTo(px, py);
          }
          context.closePath();
          context.fillStyle = fill;
          context.fill();
          context.strokeStyle = stroke;
          context.lineWidth = lw;
          context.stroke();
        };
        drawHex(ctx, r - 2, '#1f293d', '#38bdf8', 2.2);
        drawHex(bctx, r - 2, '#d4d4d4', '#181818', 4);
      }
    }
  } else if (id === 'metal') {
    hasRoughnessMap = true;
    ctx.fillStyle = '#9aa3b2';
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, size, size);
    rctx.fillStyle = '#525252';
    rctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 2400; i++) {
      const y = Math.random() * size;
      const v = 125 + Math.floor(Math.random() * 65);
      ctx.fillStyle = `rgba(${v},${v + 4},${v + 12},0.28)`;
      ctx.fillRect(0, y, size, 1 + Math.random() * 1.5);
      bctx.fillStyle = `rgba(${v},${v},${v},0.35)`;
      bctx.fillRect(0, y, size, 1);
      const rv = 55 + Math.floor(Math.random() * 60);
      rctx.fillStyle = `rgba(${rv},${rv},${rv},0.3)`;
      rctx.fillRect(0, y, size, 1.2);
    }
  } else if (id === 'carbon') {
    hasRoughnessMap = true;
    ctx.fillStyle = '#14171f';
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#505050';
    bctx.fillRect(0, 0, size, size);
    rctx.fillStyle = '#585858';
    rctx.fillRect(0, 0, size, size);
    const cell = 16;
    for (let y = 0; y < size; y += cell) {
      for (let x = 0; x < size; x += cell) {
        const shift = ((x / cell) + (y / cell)) % 2 === 0;
        const grad = ctx.createLinearGradient(x, y, x + cell, y + cell);
        if (shift) {
          grad.addColorStop(0, '#2a3140');
          grad.addColorStop(1, '#10131a');
        } else {
          grad.addColorStop(0, '#10131a');
          grad.addColorStop(1, '#262d3b');
        }
        ctx.fillStyle = grad;
        ctx.fillRect(x + 1, y + 1, cell - 2, cell - 2);
        bctx.fillStyle = shift ? '#d0d0d0' : '#707070';
        bctx.fillRect(x + 1, y + 1, cell - 2, cell - 2);
        rctx.fillStyle = shift ? '#444444' : '#7a7a7a';
        rctx.fillRect(x + 1, y + 1, cell - 2, cell - 2);
      }
    }
  } else if (id === 'brick') {
    hasRoughnessMap = true;
    ctx.fillStyle = '#3c3e45';
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#181818';
    bctx.fillRect(0, 0, size, size);
    rctx.fillStyle = '#e6e6e6';
    rctx.fillRect(0, 0, size, size);
    const bw = 128;
    const bh = 64;
    for (let row = 0; row < size / bh; row++) {
      const offset = (row % 2) * (bw / 2);
      for (let col = -1; col <= size / bw; col++) {
        const x = col * bw + offset;
        const y = row * bh;
        const shade = 115 + ((row * 31 + col * 17) % 35);
        ctx.fillStyle = `rgb(${shade + 25}, ${shade - 10}, ${shade - 25})`;
        ctx.fillRect(x + 4, y + 4, bw - 8, bh - 8);
        bctx.fillStyle = '#d8d8d8';
        bctx.fillRect(x + 4, y + 4, bw - 8, bh - 8);
        rctx.fillStyle = '#b8b8b8';
        rctx.fillRect(x + 4, y + 4, bw - 8, bh - 8);
      }
    }
  } else if (id === 'wood') {
    hasRoughnessMap = true;
    ctx.fillStyle = '#7c4e2d';
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, size, size);
    rctx.fillStyle = '#9e9e9e';
    rctx.fillRect(0, 0, size, size);
    const plankH = 64;
    for (let y = 0; y < size; y += plankH) {
      const tone = ((y / plankH) % 3) * 10 - 10;
      ctx.fillStyle = `rgb(${124 + tone}, ${78 + tone}, ${45 + tone})`;
      ctx.fillRect(0, y, size, plankH - 2);
      for (let g = 0; g < 60; g++) {
        const gy = y + Math.random() * (plankH - 3);
        ctx.fillStyle = 'rgba(40, 20, 8, 0.22)';
        ctx.fillRect(0, gy, size, 1.5);
        bctx.fillStyle = 'rgba(190,190,190,0.22)';
        bctx.fillRect(0, gy, size, 1.5);
      }
      ctx.fillStyle = '#2d1a0d';
      ctx.fillRect(0, y + plankH - 2, size, 2);
      bctx.fillStyle = '#181818';
      bctx.fillRect(0, y + plankH - 2, size, 3);
      rctx.fillStyle = '#e8e8e8';
      rctx.fillRect(0, y + plankH - 2, size, 3);
    }
  } else if (id === 'marble') {
    hasRoughnessMap = true;
    ctx.fillStyle = '#e5e7eb';
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#a0a0a0';
    bctx.fillRect(0, 0, size, size);
    rctx.fillStyle = '#323232';
    rctx.fillRect(0, 0, size, size);
    for (let v = 0; v < 22; v++) {
      ctx.beginPath();
      bctx.beginPath();
      rctx.beginPath();
      let x = Math.random() * size;
      let y = 0;
      ctx.moveTo(x, y);
      bctx.moveTo(x, y);
      rctx.moveTo(x, y);
      while (y < size) {
        y += 16;
        x += (Math.sin(y * 0.03 + v) * 18) + (Math.random() - 0.5) * 14;
        ctx.lineTo(x, y);
        bctx.lineTo(x, y);
        rctx.lineTo(x, y);
      }
      ctx.strokeStyle = v % 3 === 0 ? 'rgba(56, 189, 248, 0.16)' : 'rgba(71, 85, 105, 0.24)';
      ctx.lineWidth = 1 + Math.random() * 3.5;
      ctx.stroke();
      bctx.strokeStyle = 'rgba(50,50,50,0.25)';
      bctx.lineWidth = 2;
      bctx.stroke();
      rctx.strokeStyle = 'rgba(130,130,130,0.45)';
      rctx.lineWidth = 2.2;
      rctx.stroke();
    }
  }

  const result = {
    map: finalizeTexture(c, true, repeat),
    bumpMap: finalizeTexture(bc, false, repeat),
    roughnessMap: hasRoughnessMap ? finalizeTexture(rc, false, repeat) : null
  };
  cache.set(key, result);
  return result;
}
