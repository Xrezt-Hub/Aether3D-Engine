import * as THREE from 'three';
import { hapticImpact } from './mobileBridge.js';

export class PlayModeController {
  constructor({ scene, camera, getObjects, onToast, onStop }) {
    this.scene = scene;
    this.camera = camera;
    this.getObjects = getObjects;
    this.onToast = onToast;
    this.onStop = onStop;

    this.active = false;
    this.firstPerson = false;
    this.playerGroup = null;
    this.limbs = {};

    this.pos = new THREE.Vector3(0, 2.2, 6);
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
    this.particleGeo = new THREE.SphereGeometry(0.11, 6, 6);
    this.compiledScripts = new Map();

    this.tempBox = new THREE.Box3();
    this.playerHalf = new THREE.Vector3(0.42, 0.92, 0.42);

    this.bindInputs();
  }

  bindInputs() {
    window.addEventListener('keydown', (e) => {
      if (!this.active) return;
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

    // Touch Joystick
    const joyZone = document.getElementById('joystick-zone');
    const joyKnob = document.getElementById('joystick-knob');
    const maxDist = 40;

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
      if (!this.active) return;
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

    // Right-Side Look Zone (Touch + Mouse drag in Play Mode)
    const lookZone = document.getElementById('touch-look-zone');
    lookZone.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
      this.lookPointerId = e.pointerId;
      lookZone.setPointerCapture(e.pointerId);
      this.lookLast.x = e.clientX;
      this.lookLast.y = e.clientY;
    });
    lookZone.addEventListener('pointermove', (e) => {
      if (!this.active || e.pointerId !== this.lookPointerId) return;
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

    // Touch Jump & Sprint buttons
    const jumpBtn = document.getElementById('btn-touch-jump');
    jumpBtn.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
      e.preventDefault();
      jumpBtn.classList.add('pressed');
      this.tryJump();
    });
    jumpBtn.addEventListener('pointerup', () => jumpBtn.classList.remove('pressed'));
    jumpBtn.addEventListener('pointercancel', () => jumpBtn.classList.remove('pressed'));

    const sprintBtn = document.getElementById('btn-touch-sprint');
    sprintBtn.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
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

    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: 0xe2e8f0,
      metalness: 0.45,
      roughness: 0.25,
      clearcoat: 0.8
    });
    const darkMat = new THREE.MeshPhysicalMaterial({
      color: 0x1e293b,
      metalness: 0.6,
      roughness: 0.35
    });
    const visorMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 2.6,
      roughness: 0.1
    });

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.72, 0.36), bodyMat);
    torso.position.y = 1.05;
    torso.castShadow = true;
    group.add(torso);

    const core = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.4), visorMat);
    core.position.set(0, 1.1, 0.02);
    group.add(core);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.42, 0.44), bodyMat);
    head.position.y = 1.66;
    head.castShadow = true;
    group.add(head);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.08), visorMat);
    visor.position.set(0, 1.68, -0.2);
    group.add(visor);

    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.48, 0.2), darkMat);
    pack.position.set(0, 1.08, 0.26);
    pack.castShadow = true;
    group.add(pack);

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
      armL: makeLimb(0.18, 0.62, 0.18, -0.44, 1.36),
      armR: makeLimb(0.18, 0.62, 0.18, 0.44, 1.36),
      legL: makeLimb(0.22, 0.68, 0.22, -0.17, 0.68),
      legR: makeLimb(0.22, 0.68, 0.22, 0.17, 0.68)
    };

    return group;
  }

  start() {
    this.active = true;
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
      if (obj.userData.role === 'dynamic') {
        this.dynamicVels.set(obj.uuid, new THREE.Vector3());
      }
      if (obj.userData.script && obj.userData.script.trim()) {
        try {
          const fn = new Function('obj', 'dt', 'time', 'api', obj.userData.script);
          this.compiledScripts.set(obj.uuid, fn);
        } catch (err) {
          this.onToast(`Script error on ${obj.name}: ${err.message}`);
        }
      }
    }

    this.pos.set(0, 2.5, 7.5);
    this.vel.set(0, 0, 0);
    this.yaw = 0;
    this.pitch = 0.26;
    this.grounded = false;
    this.jumpsLeft = 2;

    if (!this.playerGroup) {
      this.playerGroup = this.buildPlayerMesh();
    }
    this.playerGroup.visible = !this.firstPerson;
    this.playerGroup.position.copy(this.pos);
    this.scene.add(this.playerGroup);

    this.updateHud();
    hapticImpact('medium');
    this.onToast('Play Mode Active! Collect coins & test jump pads.');
  }

  stop() {
    if (!this.active) return;
    this.active = false;
    this.keys.clear();
    this.joyInput.x = 0;
    this.joyInput.y = 0;
    this.touchSprint = false;

    if (this.playerGroup) {
      this.scene.remove(this.playerGroup);
    }

    for (const p of this.particles) {
      this.scene.remove(p.mesh);
      p.mesh.material.dispose();
    }
    this.particles = [];

    // Restore scene snapshot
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
  }

  toggleCameraMode() {
    this.firstPerson = !this.firstPerson;
    if (this.playerGroup) this.playerGroup.visible = !this.firstPerson;
    document.getElementById('btn-cam-mode').textContent = this.firstPerson ? '1ST PERSON' : '3RD PERSON';
    hapticImpact('light');
  }

  tryJump() {
    if (this.grounded || this.coyoteTime > 0) {
      this.vel.y = 10.6;
      this.grounded = false;
      this.coyoteTime = 0;
      this.jumpsLeft = 1;
      this.spawnBurst(this.pos, 0x38bdf8, 8);
      hapticImpact('light');
    } else if (this.jumpsLeft > 0) {
      this.vel.y = 9.4;
      this.jumpsLeft--;
      this.spawnBurst(this.pos, 0x818cf8, 12);
      hapticImpact('light');
    }
  }

  spawnBurst(origin, colorHex = 0x38bdf8, count = 12) {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 1 });
      const mesh = new THREE.Mesh(this.particleGeo, mat);
      mesh.position.copy(origin);
      const speed = 2.5 + Math.random() * 5.5;
      const a = Math.random() * Math.PI * 2;
      const v = new THREE.Vector3(Math.cos(a) * speed, 2 + Math.random() * 5, Math.sin(a) * speed);
      this.scene.add(mesh);
      this.particles.push({ mesh, vel: v, life: 0.55 + Math.random() * 0.35, maxLife: 0.9 });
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
    if (!this.active) return;
    const step = Math.min(dt, 0.05);
    this.elapsed += step;

    const objects = this.getObjects();
    const platformDeltas = new Map();

    // 1. Update animated game objects & user scripts
    const api = {
      THREE,
      scene: this.scene,
      player: this.playerGroup,
      playerPos: this.pos,
      objects,
      spawnBurst: (p, col, n) => this.spawnBurst(p, col, n)
    };

    for (const obj of objects) {
      if (!obj.visible) continue;
      const role = obj.userData.role || 'static';
      const spin = obj.userData.spinSpeed || 0;
      if (spin !== 0) obj.rotation.y += spin * step;

      if (role === 'coin') {
        obj.rotation.y += 2.4 * step;
        if (obj.userData._basePos) {
          obj.position.y = obj.userData._basePos.y + Math.sin(this.elapsed * 3.2 + obj.id) * 0.22;
        }
      } else if (role === 'moving' && obj.userData._basePos) {
        const prev = obj.position.clone();
        const axis = obj.userData.moveAxis || 'x';
        const dist = obj.userData.moveDistance ?? 4;
        const speed = obj.userData.moveSpeed ?? 1.4;
        const offset = Math.sin(this.elapsed * speed) * dist;
        obj.position.copy(obj.userData._basePos);
        obj.position[axis] += offset;
        platformDeltas.set(obj.uuid, obj.position.clone().sub(prev));
      }

      const fn = this.compiledScripts.get(obj.uuid);
      if (fn) {
        try {
          fn(obj, step, this.elapsed, api);
        } catch {
          // Avoid flooding console in render loop
        }
      }
    }

    // 2. Gather Player Input (Keyboard + Touch Joystick)
    let moveX = this.joyInput.x;
    let moveZ = this.joyInput.y;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveZ -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveZ += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveX += 1;

    const inputLen = Math.hypot(moveX, moveZ);
    if (inputLen > 1) {
      moveX /= inputLen;
      moveZ /= inputLen;
    }

    const sprinting = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchSprint;
    const speed = sprinting ? 11.2 : 6.8;

    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const wishDir = new THREE.Vector3()
      .addScaledVector(right, moveX)
      .addScaledVector(forward, -moveZ);

    const accel = this.grounded ? 14 : 5.5;
    this.vel.x = THREE.MathUtils.lerp(this.vel.x, wishDir.x * speed, Math.min(1, accel * step));
    this.vel.z = THREE.MathUtils.lerp(this.vel.z, wishDir.z * speed, Math.min(1, accel * step));
    this.vel.y -= 26.0 * step; // gravity

    this.pos.addScaledVector(this.vel, step);
    const wasGrounded = this.grounded;
    this.grounded = false;

    // 3. Collision Resolution
    for (const obj of objects) {
      if (!obj.visible || obj.isLight) continue;
      const role = obj.userData.role || 'static';
      this.tempBox.setFromObject(obj);
      if (this.tempBox.isEmpty()) continue;

      // Coin pickup
      if (role === 'coin' && !obj.userData._collected) {
        const center = this.tempBox.getCenter(new THREE.Vector3());
        if (center.distanceTo(this.pos) < 1.55) {
          obj.userData._collected = true;
          obj.visible = false;
          this.coinsCollected++;
          this.spawnBurst(center, 0xfbbf24, 18);
          hapticImpact('medium');
          if (this.coinsCollected === this.totalCoins && this.totalCoins > 0) {
            this.onToast('🏆 All coins collected! Awesome run!');
            hapticImpact('heavy');
          }
        }
        continue;
      }

      if (role === 'trigger') continue;

      const pMinX = this.pos.x - this.playerHalf.x;
      const pMaxX = this.pos.x + this.playerHalf.x;
      const pMinY = this.pos.y;
      const pMaxY = this.pos.y + this.playerHalf.y * 2;
      const pMinZ = this.pos.z - this.playerHalf.z;
      const pMaxZ = this.pos.z + this.playerHalf.z;

      const overlapX = Math.min(pMaxX, this.tempBox.max.x) - Math.max(pMinX, this.tempBox.min.x);
      const overlapY = Math.min(pMaxY, this.tempBox.max.y) - Math.max(pMinY, this.tempBox.min.y);
      const overlapZ = Math.min(pMaxZ, this.tempBox.max.z) - Math.max(pMinZ, this.tempBox.min.z);

      if (overlapX > 0 && overlapY > 0 && overlapZ > 0) {
        if (role === 'hazard') {
          this.spawnBurst(this.pos, 0xef4444, 22);
          this.pos.set(0, 3.0, 7.5);
          this.vel.set(0, 0, 0);
          hapticImpact('heavy');
          this.onToast('🔥 Hit hazard — respawned!');
          break;
        }

        if (role === 'dynamic') {
          const dv = this.dynamicVels.get(obj.uuid);
          if (dv) {
            dv.x += this.vel.x * 0.45;
            dv.z += this.vel.z * 0.45;
          }
        }

        if (overlapY <= overlapX && overlapY <= overlapZ) {
          const centerY = (this.tempBox.min.y + this.tempBox.max.y) * 0.5;
          if (this.pos.y + this.playerHalf.y >= centerY) {
            this.pos.y = this.tempBox.max.y;
            if (role === 'jumppad') {
              const force = obj.userData.jumpForce ?? 18.5;
              this.vel.y = force;
              this.grounded = false;
              this.jumpsLeft = 1;
              this.spawnBurst(this.pos, 0x22d3ee, 20);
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
        } else if (overlapX < overlapZ) {
          const cx = (this.tempBox.min.x + this.tempBox.max.x) * 0.5;
          this.pos.x += this.pos.x < cx ? -overlapX : overlapX;
          this.vel.x = 0;
        } else {
          const cz = (this.tempBox.min.z + this.tempBox.max.z) * 0.5;
          this.pos.z += this.pos.z < cz ? -overlapZ : overlapZ;
          this.vel.z = 0;
        }
      }
    }

    // Dynamic pushable crates simple physics
    for (const [uuid, dv] of this.dynamicVels.entries()) {
      const obj = objects.find((o) => o.uuid === uuid);
      if (!obj) continue;
      obj.position.x += dv.x * step;
      obj.position.z += dv.z * step;
      dv.multiplyScalar(Math.max(0, 1 - 6.5 * step));
    }

    if (wasGrounded && !this.grounded) this.coyoteTime = 0.14;
    else if (this.coyoteTime > 0) this.coyoteTime -= step;

    // Void respawn
    if (this.pos.y < -18) {
      this.pos.set(0, 3.2, 7.5);
      this.vel.set(0, 0, 0);
      this.onToast('Fell into the void — respawned!');
    }

    // 4. Character Mesh & Limb Animation
    if (this.playerGroup) {
      this.playerGroup.position.copy(this.pos);
      const horizSpeed = Math.hypot(this.vel.x, this.vel.z);
      if (horizSpeed > 0.35) {
        const targetYaw = Math.atan2(-this.vel.x, -this.vel.z);
        let diff = targetYaw - this.playerGroup.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.playerGroup.rotation.y += diff * Math.min(1, 12 * step);
        this.walkCycle += horizSpeed * step * 1.9;
      } else {
        this.walkCycle = THREE.MathUtils.lerp(this.walkCycle, 0, 8 * step);
      }
      const swing = Math.sin(this.walkCycle) * Math.min(1, horizSpeed / 6) * 0.7;
      this.limbs.legL.rotation.x = swing;
      this.limbs.legR.rotation.x = -swing;
      this.limbs.armL.rotation.x = -swing * 0.85;
      this.limbs.armR.rotation.x = swing * 0.85;
    }

    // 5. Camera Follow (3rd Person / 1st Person)
    if (this.firstPerson) {
      const eye = new THREE.Vector3(this.pos.x, this.pos.y + 1.65, this.pos.z);
      this.camera.position.copy(eye);
      const lookDir = new THREE.Vector3(
        -Math.sin(this.yaw) * Math.cos(this.pitch),
        -Math.sin(this.pitch),
        -Math.cos(this.yaw) * Math.cos(this.pitch)
      );
      this.camera.lookAt(eye.clone().add(lookDir));
    } else {
      const camDist = 7.4;
      const target = new THREE.Vector3(this.pos.x, this.pos.y + 1.5, this.pos.z);
      const offset = new THREE.Vector3(
        Math.sin(this.yaw) * Math.cos(this.pitch) * camDist,
        Math.sin(this.pitch) * camDist + 1.1,
        Math.cos(this.yaw) * Math.cos(this.pitch) * camDist
      );
      const desired = target.clone().add(offset);
      this.camera.position.lerp(desired, Math.min(1, 12 * step));
      this.camera.lookAt(target);
    }

    // 6. Update Burst Particles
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
        p.mesh.scale.setScalar(Math.max(0.1, p.life / p.maxLife));
      }
    }

    this.updateHud();
  }
}
