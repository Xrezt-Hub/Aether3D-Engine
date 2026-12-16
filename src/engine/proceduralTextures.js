import * as THREE from 'three';

const cache = new Map();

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
  { id: 'grid', label: 'Prototype Grid' },
  { id: 'hex', label: 'Cyber Hex Panel' },
  { id: 'metal', label: 'Brushed Metal' },
  { id: 'carbon', label: 'Carbon Fiber' },
  { id: 'brick', label: 'Stone Masonry' },
  { id: 'wood', label: 'Wood Planks' },
  { id: 'marble', label: 'Veined Marble' }
];

export function getProceduralTextureSet(id, repeat = 2) {
  if (!id || id === 'none') return null;
  const key = `${id}:${repeat}`;
  if (cache.has(key)) return cache.get(key);

  const { c, ctx, size } = makeCanvas(512);
  const { c: bc, ctx: bctx } = makeCanvas(512);

  if (id === 'grid') {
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
    ctx.fillStyle = '#9aa3b2';
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 2400; i++) {
      const y = Math.random() * size;
      const v = 125 + Math.floor(Math.random() * 65);
      ctx.fillStyle = `rgba(${v},${v + 4},${v + 12},0.28)`;
      ctx.fillRect(0, y, size, 1 + Math.random() * 1.5);
      bctx.fillStyle = `rgba(${v},${v},${v},0.35)`;
      bctx.fillRect(0, y, size, 1);
    }
  } else if (id === 'carbon') {
    ctx.fillStyle = '#14171f';
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#505050';
    bctx.fillRect(0, 0, size, size);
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
      }
    }
  } else if (id === 'brick') {
    ctx.fillStyle = '#3c3e45';
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#181818';
    bctx.fillRect(0, 0, size, size);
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
      }
    }
  } else if (id === 'wood') {
    ctx.fillStyle = '#7c4e2d';
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, size, size);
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
    }
  } else if (id === 'marble') {
    ctx.fillStyle = '#e5e7eb';
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#a0a0a0';
    bctx.fillRect(0, 0, size, size);
    for (let v = 0; v < 22; v++) {
      ctx.beginPath();
      bctx.beginPath();
      let x = Math.random() * size;
      let y = 0;
      ctx.moveTo(x, y);
      bctx.moveTo(x, y);
      while (y < size) {
        y += 16;
        x += (Math.sin(y * 0.03 + v) * 18) + (Math.random() - 0.5) * 14;
        ctx.lineTo(x, y);
        bctx.lineTo(x, y);
      }
      ctx.strokeStyle = v % 3 === 0 ? 'rgba(56, 189, 248, 0.22)' : 'rgba(71, 85, 105, 0.24)';
      ctx.lineWidth = 1 + Math.random() * 3.5;
      ctx.stroke();
      bctx.strokeStyle = 'rgba(50,50,50,0.25)';
      bctx.lineWidth = 2;
      bctx.stroke();
    }
  }

  const result = {
    map: finalizeTexture(c, true, repeat),
    bumpMap: finalizeTexture(bc, false, repeat)
  };
  cache.set(key, result);
  return result;
}
