import * as THREE from 'three';
import { hapticImpact } from './mobileBridge.js';

export class PlayModeController {
  constructor({ scene, camera, getObjects, onToast, onStop, onLog }) {
    this.scene = scene;
    this.camera = camera;
    this.getObjects = getObjects;
    this.onToast = onToast;
    this.onStop = onStop;
    this.onLog = onLog || (() => {});

    this.active = false;
    this.paused = false;
    this.firstPerson = false;
    this.playerGroup = null;
    this.limbs = {};

    this.pos = new THREE.Vector3(0, 1.5, 9.5);
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0.28;
    this.grounded = false;
    this.jumpsLeft = 2;
    this.coyoteTime = 0;
    this.walkCycle = 0;
    this.elapsed = 0;
    this.coinsCollected = 0;
    this.totalCoins = 0;

    this.keys = new Set();
    this.joyInput = { x: 0, y: 0 };
    this.touchSprint = false;
    this.joyPointerId = null;
    this.lookPointerId = null;
    this.lookLast = { x: 0, y: 0 };

    this.snapshots = new Map();
    this.dynamicVels = new Map();
    this.particles = [];
    this.particleGeo = new THREE.SphereGeometry(0.1, 6, 6);
    this.compiledScripts = new Map();

    this.tempBox = new THREE.Box3();
    this.playerHalf = new THREE.Vector3(0.4, 0.9, 0.4);

    this.bindInputs();
  }

  bindInputs() {
    window.addEventListener('keydown', (e) => {
      if (!this.active || this.paused) return;
      const code = e.code;
      this.keys.add(code);
      if (code === 'Space') {
        e.preventDefault();
        this.tryJump();
      } else if (code === 'KeyV') {
        this.toggleCameraMode();
      } else if (code === 'Escape') {
        this.onStop();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    const joyZone = document.getElementById('joystick-zone');
    const joyKnob = document.getElementById('joystick-knob');
    const maxDist = 36;

    const updateJoy = (clientX, clientY) => {
      const rect = joyZone.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxDist) {
        dx = (dx / dist) * maxDist;
        dy = (dy / dist) * maxDist;
      }
      joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
      this.joyInput.x = dx / maxDist;
      this.joyInput.y = dy / maxDist;
    };

    const resetJoy = () => {
      this.joyPointerId = null;
      this.joyInput.x = 0;
      this.joyInput.y = 0;
      joyKnob.style.transform = 'translate(0px, 0px)';
    };

    joyZone.addEventListener('pointerdown', (e) => {
      if (!this.active || this.paused) return;
      e.preventDefault();
      this.joyPointerId = e.pointerId;
      joyZone.setPointerCapture(e.pointerId);
      updateJoy(e.clientX, e.clientY);
    });
    joyZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joyPointerId) return;
      updateJoy(e.clientX, e.clientY);
    });
    joyZone.addEventListener('pointerup', (e) => {
      if (e.pointerId === this.joyPointerId) resetJoy();
    });
    joyZone.addEventListener('pointercancel', (e) => {
      if (e.pointerId === this.joyPointerId) resetJoy();
    });

    const lookZone = document.getElementById('touch-look-zone');
    lookZone.addEventListener('pointerdown', (e) => {
      if (!this.active || this.paused) return;
      this.lookPointerId = e.pointerId;
      lookZone.setPointerCapture(e.pointerId);
      this.lookLast.x = e.clientX;
      this.lookLast.y = e.clientY;
    });
    lookZone.addEventListener('pointermove', (e) => {
      if (!this.active || this.paused || e.pointerId !== this.lookPointerId) return;
      const dx = e.clientX - this.lookLast.x;
      const dy = e.clientY - this.lookLast.y;
      this.lookLast.x = e.clientX;
      this.lookLast.y = e.clientY;
      this.yaw -= dx * 0.0065;
      this.pitch = THREE.MathUtils.clamp(this.pitch + dy * 0.005, -0.55, 1.15);
    });
    const endLook = (e) => {
      if (e.pointerId === this.lookPointerId) this.lookPointerId = null;
    };
    lookZone.addEventListener('pointerup', endLook);
    lookZone.addEventListener('pointercancel', endLook);

    const jumpBtn = document.getElementById('btn-touch-jump');
    jumpBtn.addEventListener('pointerdown', (e) => {
      if (!this.active || this.paused) return;
      e.preventDefault();
      jumpBtn.classList.add('pressed');
      this.tryJump();
    });
    jumpBtn.addEventListener('pointerup', () => jumpBtn.classList.remove('pressed'));
    jumpBtn.addEventListener('pointercancel', () => jumpBtn.classList.remove('pressed'));

    const sprintBtn = document.getElementById('btn-touch-sprint');
    sprintBtn.addEventListener('pointerdown', (e) => {
      if (!this.active || this.paused) return;
      e.preventDefault();
      this.touchSprint = true;
      sprintBtn.classList.add('pressed');
    });
    const endSprint = () => {
      this.touchSprint = false;
      sprintBtn.classList.remove('pressed');
    };
    sprintBtn.addEventListener('pointerup', endSprint);
    sprintBtn.addEventListener('pointercancel', endSprint);

    document.getElementById('btn-cam-mode').addEventListener('click', () => {
      if (this.active) this.toggleCameraMode();
    });
  }

  buildPlayerMesh() {
    const group = new THREE.Group();
    group.name = '__PlayerCharacter';

    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xdbe2ec, roughness: 0.35, metalness: 0.25 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x2a313d, roughness: 0.55, metalness: 0.3 });
    const visorMat = new THREE.MeshStandardMaterial({ color: 0x60a5fa, emissive: 0x3b82f6, emissiveIntensity: 1.2 });

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.7, 0.34), bodyMat);
    torso.position.y = 1.04;
    torso.castShadow = true;
    group.add(torso);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.4, 0.42), bodyMat);
    head.position.y = 1.62;
    head.castShadow = true;
    group.add(head);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.06), visorMat);
    visor.position.set(0, 1.64, -0.2);
    group.add(visor);

    const makeLimb = (w, h, d, x, y) => {
      const pivot = new THREE.Group();
      pivot.position.set(x, y, 0);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), darkMat);
      mesh.position.y = -h / 2;
      mesh.castShadow = true;
      pivot.add(mesh);
      group.add(pivot);
      return pivot;
    };

    this.limbs = {
      armL: makeLimb(0.16, 0.58, 0.16, -0.4, 1.34),
      armR: makeLimb(0.16, 0.58, 0.16, 0.4, 1.34),
      legL: makeLimb(0.2, 0.66, 0.2, -0.16, 0.66),
      legR: makeLimb(0.2, 0.66, 0.2, 0.16, 0.66)
    };

    return group;
  }

  start() {
    this.active = true;
    this.paused = false;
    this.elapsed = 0;
    this.coinsCollected = 0;
    this.totalCoins = 0;
    this.snapshots.clear();
    this.dynamicVels.clear();
    this.compiledScripts.clear();

    const objects = this.getObjects();
    for (const obj of objects) {
      this.snapshots.set(obj.uuid, {
        pos: obj.position.clone(),
        rot: obj.rotation.clone(),
        scale: obj.scale.clone(),
        visible: obj.visible
      });
      obj.userData._basePos = obj.position.clone();
      obj.userData._collected = false;
      if (obj.userData.role === 'coin') this.totalCoins++;
      if (obj.userData.role === 'dynamic') this.dynamicVels.set(obj.uuid, new THREE.Vector3());
      if (obj.userData.script && obj.userData.script.trim()) {
        try {
          const fn = new Function('obj', 'dt', 'time', 'api', obj.userData.script);
          this.compiledScripts.set(obj.uuid, fn);
        } catch (err) {
          this.onLog(`Script error (${obj.name}): ${err.message}`);
          this.onToast(`Script error on ${obj.name}`);
        }
      }
    }

    this.pos.set(0, 1.6, 8.2);
    this.vel.set(0, 0, 0);
    this.yaw = 0;
    this.pitch = 0.28;
    this.grounded = false;
    this.jumpsLeft = 2;

    if (!this.playerGroup) this.playerGroup = this.buildPlayerMesh();
    this.playerGroup.visible = !this.firstPerson;
    this.playerGroup.position.copy(this.pos);
    this.scene.add(this.playerGroup);

    this.updateHud();
    hapticImpact('medium');
    this.onLog('Simulation started.');
  }

  setPaused(p) {
    if (!this.active) return;
    this.paused = p;
    this.onLog(p ? 'Simulation paused.' : 'Simulation resumed.');
  }

  stop() {
    if (!this.active) return;
    this.active = false;
    this.paused = false;
    this.keys.clear();
    this.joyInput.x = 0;
    this.joyInput.y = 0;
    this.touchSprint = false;

    if (this.playerGroup) this.scene.remove(this.playerGroup);

    for (const p of this.particles) {
      this.scene.remove(p.mesh);
      p.mesh.material.dispose();
    }
    this.particles = [];

    for (const obj of this.getObjects()) {
      const snap = this.snapshots.get(obj.uuid);
      if (snap) {
        obj.position.copy(snap.pos);
        obj.rotation.copy(snap.rot);
        obj.scale.copy(snap.scale);
        obj.visible = snap.visible;
      }
      delete obj.userData._collected;
      delete obj.userData._basePos;
    }

    hapticImpact('light');
    this.onLog('Simulation stopped. Scene state restored.');
  }

  toggleCameraMode() {
    this.firstPerson = !this.firstPerson;
    if (this.playerGroup) this.playerGroup.visible = !this.firstPerson;
    document.getElementById('btn-cam-mode').textContent = this.firstPerson ? '1st Person' : '3rd Person';
    hapticImpact('light');
  }

  tryJump() {
    if (this.grounded || this.coyoteTime > 0) {
      this.vel.y = 10.2;
      this.grounded = false;
      this.coyoteTime = 0;
      this.jumpsLeft = 1;
      this.spawnBurst(this.pos, 0xe2e8f0, 7);
      hapticImpact('light');
    } else if (this.jumpsLeft > 0) {
      this.vel.y = 9.0;
      this.jumpsLeft--;
      this.spawnBurst(this.pos, 0x93c5fd, 10);
      hapticImpact('light');
    }
  }

  spawnBurst(origin, colorHex = 0xe2e8f0, count = 10) {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 1 });
      const mesh = new THREE.Mesh(this.particleGeo, mat);
      mesh.position.copy(origin);
      const speed = 2.0 + Math.random() * 4.5;
      const a = Math.random() * Math.PI * 2;
      const v = new THREE.Vector3(Math.cos(a) * speed, 2 + Math.random() * 4, Math.sin(a) * speed);
      this.scene.add(mesh);
      this.particles.push({ mesh, vel: v, life: 0.5 + Math.random() * 0.3, maxLife: 0.8 });
    }
  }

  updateHud() {
    document.getElementById('hud-coins').textContent = String(this.coinsCollected);
    document.getElementById('hud-coins-total').textContent = String(this.totalCoins);
    const mins = Math.floor(this.elapsed / 60);
    const secs = Math.floor(this.elapsed % 60);
    document.getElementById('hud-timer').textContent =
      `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  update(dt) {
    if (!this.active || this.paused) return;
    const step = Math.min(dt, 0.05);
    this.elapsed += step;

    const objects = this.getObjects();
    const platformDeltas = new Map();
    const api = { THREE, scene: this.scene, player: this.playerGroup, playerPos: this.pos, objects };

    for (const obj of objects) {
      if (!obj.visible) continue;
      const role = obj.userData.role || 'static';
      const spin = obj.userData.spinSpeed || 0;
      if (spin !== 0) obj.rotation.y += spin * step;

      if (role === 'coin') {
        obj.rotation.y += 2.2 * step;
        if (obj.userData._basePos) {
          obj.position.y = obj.userData._basePos.y + Math.sin(this.elapsed * 3.0 + obj.id) * 0.18;
        }
      } else if (role === 'moving' && obj.userData._basePos) {
        const prev = obj.position.clone();
        const axis = obj.userData.moveAxis || 'x';
        const dist = obj.userData.moveDistance ?? 4;
        const speed = obj.userData.moveSpeed ?? 1.4;
        obj.position.copy(obj.userData._basePos);
        obj.position[axis] += Math.sin(this.elapsed * speed) * dist;
        platformDeltas.set(obj.uuid, obj.position.clone().sub(prev));
      }

      const fn = this.compiledScripts.get(obj.uuid);
      if (fn) {
        try { fn(obj, step, this.elapsed, api); } catch { /* ignore per-frame */ }
      }
    }

    let moveX = this.joyInput.x;
    let moveZ = this.joyInput.y;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveZ -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveZ += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveX += 1;

    const len = Math.hypot(moveX, moveZ);
    if (len > 1) { moveX /= len; moveZ /= len; }

    const sprinting = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchSprint;
    const speed = sprinting ? 10.6 : 6.4;

    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const wishDir = new THREE.Vector3().addScaledVector(right, moveX).addScaledVector(forward, -moveZ);

    const accel = this.grounded ? 14 : 5.5;
    this.vel.x = THREE.MathUtils.lerp(this.vel.x, wishDir.x * speed, Math.min(1, accel * step));
    this.vel.z = THREE.MathUtils.lerp(this.vel.z, wishDir.z * speed, Math.min(1, accel * step));
    this.vel.y -= 25.0 * step;

    this.pos.addScaledVector(this.vel, step);
    const wasGrounded = this.grounded;
    this.grounded = false;

    for (const obj of objects) {
      if (!obj.visible || obj.isLight) continue;
      const role = obj.userData.role || 'static';
      if (role === 'trigger') continue;

      this.tempBox.setFromObject(obj);
      if (this.tempBox.isEmpty()) continue;

      if (role === 'coin' && !obj.userData._collected) {
        const center = this.tempBox.getCenter(new THREE.Vector3());
        if (center.distanceTo(this.pos) < 1.5) {
          obj.userData._collected = true;
          obj.visible = false;
          this.coinsCollected++;
          this.spawnBurst(center, 0xfbbf24, 14);
          hapticImpact('medium');
        }
        continue;
      }

      const pMinX = this.pos.x - this.playerHalf.x;
      const pMaxX = this.pos.x + this.playerHalf.x;
      const pMinY = this.pos.y;
      const pMaxY = this.pos.y + this.playerHalf.y * 2;
      const pMinZ = this.pos.z - this.playerHalf.z;
      const pMaxZ = this.pos.z + this.playerHalf.z;

      const ox = Math.min(pMaxX, this.tempBox.max.x) - Math.max(pMinX, this.tempBox.min.x);
      const oy = Math.min(pMaxY, this.tempBox.max.y) - Math.max(pMinY, this.tempBox.min.y);
      const oz = Math.min(pMaxZ, this.tempBox.max.z) - Math.max(pMinZ, this.tempBox.min.z);

      if (ox > 0 && oy > 0 && oz > 0) {
        if (role === 'hazard') {
          this.pos.set(0, 2.0, 8.2);
          this.vel.set(0, 0, 0);
          hapticImpact('heavy');
          this.onToast('Hit hazard — respawned');
          break;
        }
        if (role === 'dynamic') {
          const dv = this.dynamicVels.get(obj.uuid);
          if (dv) { dv.x += this.vel.x * 0.4; dv.z += this.vel.z * 0.4; }
        }
        if (oy <= ox && oy <= oz) {
          const cy = (this.tempBox.min.y + this.tempBox.max.y) * 0.5;
          if (this.pos.y + this.playerHalf.y >= cy) {
            this.pos.y = this.tempBox.max.y;
            if (role === 'jumppad') {
              this.vel.y = obj.userData.jumpForce ?? 17.5;
              this.grounded = false;
              this.jumpsLeft = 1;
              this.spawnBurst(this.pos, 0x60a5fa, 16);
              hapticImpact('heavy');
            } else {
              if (this.vel.y < 0) this.vel.y = 0;
              this.grounded = true;
              this.jumpsLeft = 2;
              const delta = platformDeltas.get(obj.uuid);
              if (delta) this.pos.add(delta);
            }
          } else {
            this.pos.y = this.tempBox.min.y - this.playerHalf.y * 2;
            if (this.vel.y > 0) this.vel.y = 0;
          }
        } else if (ox < oz) {
          const cx = (this.tempBox.min.x + this.tempBox.max.x) * 0.5;
          this.pos.x += this.pos.x < cx ? -ox : ox;
          this.vel.x = 0;
        } else {
          const cz = (this.tempBox.min.z + this.tempBox.max.z) * 0.5;
          this.pos.z += this.pos.z < cz ? -oz : oz;
          this.vel.z = 0;
        }
      }
    }

    for (const [uuid, dv] of this.dynamicVels.entries()) {
      const obj = objects.find((o) => o.uuid === uuid);
      if (!obj) continue;
      obj.position.x += dv.x * step;
      obj.position.z += dv.z * step;
      dv.multiplyScalar(Math.max(0, 1 - 6.5 * step));
    }

    if (wasGrounded && !this.grounded) this.coyoteTime = 0.14;
    else if (this.coyoteTime > 0) this.coyoteTime -= step;

    if (this.pos.y < -18) {
      this.pos.set(0, 2.0, 8.2);
      this.vel.set(0, 0, 0);
    }

    if (this.playerGroup) {
      this.playerGroup.position.copy(this.pos);
      const hs = Math.hypot(this.vel.x, this.vel.z);
      if (hs > 0.3) {
        const targetYaw = Math.atan2(-this.vel.x, -this.vel.z);
        let diff = targetYaw - this.playerGroup.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.playerGroup.rotation.y += diff * Math.min(1, 12 * step);
        this.walkCycle += hs * step * 1.9;
      }
      const swing = Math.sin(this.walkCycle) * Math.min(1, hs / 6) * 0.65;
      this.limbs.legL.rotation.x = swing;
      this.limbs.legR.rotation.x = -swing;
      this.limbs.armL.rotation.x = -swing * 0.8;
      this.limbs.armR.rotation.x = swing * 0.8;
    }

    if (this.firstPerson) {
      const eye = new THREE.Vector3(this.pos.x, this.pos.y + 1.62, this.pos.z);
      this.camera.position.copy(eye);
      const lookDir = new THREE.Vector3(
        -Math.sin(this.yaw) * Math.cos(this.pitch),
        -Math.sin(this.pitch),
        -Math.cos(this.yaw) * Math.cos(this.pitch)
      );
      this.camera.lookAt(eye.clone().add(lookDir));
    } else {
      const dist = 7.2;
      const target = new THREE.Vector3(this.pos.x, this.pos.y + 1.45, this.pos.z);
      const offset = new THREE.Vector3(
        Math.sin(this.yaw) * Math.cos(this.pitch) * dist,
        Math.sin(this.pitch) * dist + 1.0,
        Math.cos(this.yaw) * Math.cos(this.pitch) * dist
      );
      this.camera.position.lerp(target.clone().add(offset), Math.min(1, 12 * step));
      this.camera.lookAt(target);
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= step;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        p.mesh.material.dispose();
        this.particles.splice(i, 1);
      } else {
        p.vel.y -= 14 * step;
        p.mesh.position.addScaledVector(p.vel, step);
        p.mesh.material.opacity = Math.max(0, p.life / p.maxLife);
      }
    }

    this.updateHud();
  }
}
