import * as THREE from 'three';

/**
 * Pure 2D-Canvas projected 3D ViewCube gizmo.
 * Uses ZERO extra WebGL contexts (100% reliable on Android & iOS WebViews)
 * while staying synced to the main 3D camera with clickable face snapping.
 */
export class ViewCubeController {
  constructor(canvas, mainCamera, orbitControls) {
    this.canvas = canvas;
    this.ctx = canvas ? canvas.getContext('2d') : null;
    this.mainCamera = mainCamera;
    this.orbit = orbitControls;

    this.invQuat = new THREE.Quaternion();
    this.tmpVec = new THREE.Vector3();

    this.verts = [
      new THREE.Vector3(-1, -1, -1),
      new THREE.Vector3(1, -1, -1),
      new THREE.Vector3(1, 1, -1),
      new THREE.Vector3(-1, 1, -1),
      new THREE.Vector3(-1, -1, 1),
      new THREE.Vector3(1, -1, 1),
      new THREE.Vector3(1, 1, 1),
      new THREE.Vector3(-1, 1, 1)
    ];

    this.faces = [
      { idx: [1, 5, 6, 2], normal: new THREE.Vector3(1, 0, 0), label: 'RIGHT', fill: '#2c3340', snap: [1, 0.14, 0] },
      { idx: [4, 0, 3, 7], normal: new THREE.Vector3(-1, 0, 0), label: 'LEFT', fill: '#222833', snap: [-1, 0.14, 0] },
      { idx: [3, 2, 6, 7], normal: new THREE.Vector3(0, 1, 0), label: 'TOP', fill: '#353e4e', snap: [0, 1, 0.01] },
      { idx: [4, 5, 1, 0], normal: new THREE.Vector3(0, -1, 0), label: 'BTM', fill: '#1b2029', snap: [0, -1, 0.01] },
      { idx: [4, 7, 6, 5], normal: new THREE.Vector3(0, 0, 1), label: 'FRONT', fill: '#2b3240', snap: [0, 0.14, 1] },
      { idx: [0, 1, 2, 3], normal: new THREE.Vector3(0, 0, -1), label: 'BACK', fill: '#202631', snap: [0, 0.14, -1] }
    ];

    this.axes = [
      { pos: new THREE.Vector3(1.52, 0, 0), color: '#ef4444', label: 'X', snap: [1, 0.12, 0] },
      { pos: new THREE.Vector3(0, 1.52, 0), color: '#22c55e', label: 'Y', snap: [0, 1, 0.01] },
      { pos: new THREE.Vector3(0, 0, 1.52), color: '#3b82f6', label: 'Z', snap: [0, 0.12, 1] }
    ];

    this.renderedPolys = [];
    this.renderedPips = [];

    if (this.canvas) {
      this.canvas.addEventListener('click', (e) => this.handleClick(e));
    }
  }

  project(vec, size) {
    const v = this.tmpVec.copy(vec).applyQuaternion(this.invQuat);
    const fov = 3.8;
    const scale = (size * 0.27) * (fov / (fov - v.z * 0.65));
    return {
      x: size * 0.5 + v.x * scale,
      y: size * 0.5 - v.y * scale,
      z: v.z
    };
  }

  pointInPoly(px, py, pts) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i].x;
      const yi = pts[i].y;
      const xj = pts[j].x;
      const yj = pts[j].y;
      const intersect = ((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / ((yj - yi) || 0.0001) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  snapTo(dirArr) {
    const dir = new THREE.Vector3(...dirArr).normalize();
    const dist = this.mainCamera.position.distanceTo(this.orbit.target) || 16;
    this.mainCamera.position.copy(this.orbit.target).addScaledVector(dir, dist);
    this.orbit.update();
  }

  handleClick(e) {
    if (!this.canvas) return;
    const rect = this.canvas.getBoundingClientRect();
    const sx = this.canvas.width / Math.max(1, rect.width);
    const sy = this.canvas.height / Math.max(1, rect.height);
    const px = (e.clientX - rect.left) * sx;
    const py = (e.clientY - rect.top) * sy;

    for (let i = this.renderedPips.length - 1; i >= 0; i--) {
      const pip = this.renderedPips[i];
      if (Math.hypot(px - pip.x, py - pip.y) <= pip.r + 4) {
        this.snapTo(pip.snap);
        return;
      }
    }
    for (let i = this.renderedPolys.length - 1; i >= 0; i--) {
      const poly = this.renderedPolys[i];
      if (this.pointInPoly(px, py, poly.pts)) {
        this.snapTo(poly.snap);
        return;
      }
    }
  }

  update() {
    if (!this.ctx || !this.canvas) return;
    const ctx = this.ctx;
    const size = this.canvas.width;
    ctx.clearRect(0, 0, size, size);

    this.invQuat.copy(this.mainCamera.quaternion).invert();

    const projectedVerts = this.verts.map((v) => this.project(v, size));

    const drawFaces = [];
    for (const f of this.faces) {
      const n = this.tmpVec.copy(f.normal).applyQuaternion(this.invQuat);
      if (n.z <= -0.05) continue;
      const pts = f.idx.map((i) => projectedVerts[i]);
      const avgZ = pts.reduce((a, p) => a + p.z, 0) / 4;
      drawFaces.push({ face: f, pts, avgZ });
    }
    drawFaces.sort((a, b) => a.avgZ - b.avgZ);

    this.renderedPolys = [];
    for (const item of drawFaces) {
      const { face, pts } = item;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
      ctx.fillStyle = face.fill;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.52)';
      ctx.lineWidth = 2.2;
      ctx.lineJoin = 'round';
      ctx.stroke();

      const cx = (pts[0].x + pts[1].x + pts[2].x + pts[3].x) * 0.25;
      const cy = (pts[0].y + pts[1].y + pts[2].y + pts[3].y) * 0.25;
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 13px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(face.label, cx, cy);

      this.renderedPolys.push({ pts, snap: face.snap });
    }

    const drawAxes = this.axes.map((a) => ({
      ...a,
      proj: this.project(a.pos, size)
    }));
    drawAxes.sort((a, b) => a.proj.z - b.proj.z);

    this.renderedPips = [];
    for (const ax of drawAxes) {
      const r = 10;
      ctx.beginPath();
      ctx.arc(ax.proj.x, ax.proj.y, r, 0, Math.PI * 2);
      ctx.fillStyle = ax.color;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 12px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ax.label, ax.proj.x, ax.proj.y + 0.5);

      this.renderedPips.push({ x: ax.proj.x, y: ax.proj.y, r, snap: ax.snap });
    }
  }
}
