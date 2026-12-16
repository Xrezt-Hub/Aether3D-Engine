import * as THREE from 'three';

export class ViewCubeController {
  constructor(canvas, mainCamera, orbitControls) {
    this.canvas = canvas;
    this.mainCamera = mainCamera;
    this.orbit = orbitControls;

    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(canvas.clientWidth || 68, canvas.clientHeight || 68, false);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 20);
    this.camera.position.set(0, 0, 4.1);

    const ambient = new THREE.AmbientLight(0xffffff, 1.35);
    this.scene.add(ambient);

    const faces = [
      { label: 'RIGHT', bg: '#272d38', accent: '#ef4444' },
      { label: 'LEFT', bg: '#212630', accent: '#ef4444' },
      { label: 'TOP', bg: '#2e3542', accent: '#22c55e' },
      { label: 'BTM', bg: '#1b2029', accent: '#22c55e' },
      { label: 'FRONT', bg: '#272d38', accent: '#3b82f6' },
      { label: 'BACK', bg: '#1e232c', accent: '#3b82f6' }
    ];

    const materials = faces.map((f) => {
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 128;
      const ctx = c.getContext('2d');
      ctx.fillStyle = f.bg;
      ctx.fillRect(0, 0, 128, 128);
      ctx.strokeStyle = 'rgba(255,255,255,0.42)';
      ctx.lineWidth = 6;
      ctx.strokeRect(4, 4, 120, 120);
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 26px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(f.label, 64, 66);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      return new THREE.MeshBasicMaterial({ map: tex });
    });

    this.root = new THREE.Group();
    this.cube = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.5, 1.5), materials);
    this.root.add(this.cube);

    // Axis badges (X red, Y green, Z blue)
    const addPip = (pos, color, letter) => {
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 64;
      const ctx = c.getContext('2d');
      ctx.beginPath();
      ctx.arc(32, 32, 26, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 34px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(letter, 32, 34);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
      sprite.position.set(...pos);
      sprite.scale.set(0.54, 0.54, 1);
      this.root.add(sprite);
    };

    addPip([1.05, 0, 0], '#ef4444', 'X');
    addPip([0, 1.05, 0], '#22c55e', 'Y');
    addPip([0, 0, 1.05], '#3b82f6', 'Z');

    this.scene.add(this.root);

    this.raycaster = new THREE.Raycaster();
    this.canvas.addEventListener('click', (e) => this.handleClick(e));
  }

  handleClick(e) {
    const rect = this.canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera({ x, y }, this.camera);
    const hits = this.raycaster.intersectObject(this.cube);
    if (!hits.length) return;

    const faceIdx = hits[0].face.materialIndex;
    const dirs = [
      new THREE.Vector3(1, 0.15, 0),
      new THREE.Vector3(-1, 0.15, 0),
      new THREE.Vector3(0, 1, 0.01),
      new THREE.Vector3(0, -1, 0.01),
      new THREE.Vector3(0, 0.15, 1),
      new THREE.Vector3(0, 0.15, -1)
    ];
    const dir = dirs[faceIdx]?.normalize();
    if (!dir) return;

    const dist = this.mainCamera.position.distanceTo(this.orbit.target) || 16;
    this.mainCamera.position.copy(this.orbit.target).addScaledVector(dir, dist);
    this.orbit.update();
  }

  update() {
    this.root.quaternion.copy(this.mainCamera.quaternion).invert();
    this.renderer.render(this.scene, this.camera);
  }
}
