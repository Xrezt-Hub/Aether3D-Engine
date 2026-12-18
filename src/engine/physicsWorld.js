import * as THREE from 'three';
import * as CANNON from 'cannon-es';

/**
 * Mobile-Optimized 3D Rigid-Body Physics Engine for Aether3D (powered by cannon-es)
 * Features:
 * - SAPBroadphase + body sleeping (resting stacks cost ~0ms CPU on mobile)
 * - Automatic unrotated local-bounds shape fitting (Box, Sphere, Cylinder)
 * - Per-object Mass, Bounciness (Restitution), Friction, Damping & Rotation Lock
 * - Kinematic syncing for moving platforms & player interaction
 * - Radial explosions, directional impulses, angular kicks & runtime gravity changes
 */

export const GRAVITY_PRESETS = [
  { id: 'earth', label: 'Earth (-9.81)', value: -9.81 },
  { id: 'arcade', label: 'Arcade (-16.0)', value: -16.0 },
  { id: 'moon', label: 'Moon (-1.62)', value: -1.62 },
  { id: 'zero', label: 'Zero-G (0.0)', value: 0.0 }
];

export class PhysicsWorld {
  constructor({ gravity = -12.5, onImpact } = {}) {
    this.gravityY = gravity;
    this.onImpact = onImpact || (() => {});

    this.world = new CANNON.World();
    this.world.gravity.set(0, this.gravityY, 0);
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    this.world.allowSleep = true;
    this.world.solver.iterations = 8;
    this.world.defaultContactMaterial.friction = 0.45;
    this.world.defaultContactMaterial.restitution = 0.2;

    this.materials = new Map();
    this.bodies = new Map(); // obj.uuid -> { obj, body, kind, offset }
    this.playerBody = null;
    this.lastImpactTime = 0;
    this.elapsed = 0;

    this.tmpBox = new THREE.Box3();
    this.tmpSize = new THREE.Vector3();
    this.tmpCenter = new THREE.Vector3();
    this.tmpVec = new THREE.Vector3();
  }

  getMaterial(friction = 0.45, restitution = 0.25) {
    const f = Math.round(Math.max(0, Math.min(1, Number(friction) || 0)) * 10) / 10;
    const r = Math.round(Math.max(0, Math.min(1, Number(restitution) || 0)) * 10) / 10;
    const key = `${f.toFixed(1)}:${r.toFixed(1)}`;
    if (this.materials.has(key)) return this.materials.get(key).mat;

    const mat = new CANNON.Material(key);
    const entry = { mat, f, r };

    // Pair with itself and all existing quantized materials
    for (const other of [...this.materials.values(), entry]) {
      const cm = new CANNON.ContactMaterial(mat, other.mat, {
        friction: Math.sqrt(f * other.f),
        restitution: Math.max(r, other.r),
        contactEquationStiffness: 1e7,
        contactEquationRelaxation: 3
      });
      this.world.addContactMaterial(cm);
    }

    this.materials.set(key, entry);
    return mat;
  }

  setGravity(g) {
    this.gravityY = Number(g);
    if (Number.isNaN(this.gravityY)) this.gravityY = -12.5;
    this.world.gravity.set(0, this.gravityY, 0);
    // Wake all dynamic bodies so they react immediately to gravity changes (e.g. Zero-G!)
    for (const { body } of this.bodies.values()) {
      if (body.type === CANNON.Body.DYNAMIC) {
        body.wakeUp();
      }
    }
  }

  computeLocalBounds(obj) {
    const savedPos = obj.position.clone();
    const savedQuat = obj.quaternion.clone();
    obj.position.set(0, 0, 0);
    obj.quaternion.identity();
    obj.updateMatrixWorld(true);

    this.tmpBox.setFromObject(obj);
    const empty = this.tmpBox.isEmpty();
    if (!empty) {
      this.tmpBox.getSize(this.tmpSize);
      this.tmpBox.getCenter(this.tmpCenter);
    } else {
      this.tmpSize.set(1, 1, 1);
      this.tmpCenter.set(0, 0, 0);
    }

    obj.position.copy(savedPos);
    obj.quaternion.copy(savedQuat);
    obj.updateMatrixWorld(true);

    return {
      size: this.tmpSize.clone(),
      center: this.tmpCenter.clone()
    };
  }

  createShapeForObject(obj, size) {
    const requested = obj.userData.colliderShape || 'auto';
    const kind = obj.userData.kind || 'box';
    const sx = Math.max(0.06, size.x);
    const sy = Math.max(0.06, size.y);
    const sz = Math.max(0.06, size.z);

    let shapeType = requested;
    if (shapeType === 'auto') {
      if (kind === 'sphere' || kind === 'bouncyBall') shapeType = 'sphere';
      else if (kind === 'cylinder' || kind === 'barrel' || kind === 'jumppad') shapeType = 'cylinder';
      else shapeType = 'box';
    }

    if (shapeType === 'sphere') {
      const radius = Math.max(sx, sy, sz) * 0.5;
      return new CANNON.Sphere(Math.max(0.08, radius));
    }

    if (shapeType === 'cylinder') {
      const radius = Math.max(sx, sz) * 0.5;
      return new CANNON.Cylinder(Math.max(0.06, radius), Math.max(0.06, radius), Math.max(0.08, sy), 14);
    }

    return new CANNON.Box(new CANNON.Vec3(sx * 0.5, sy * 0.5, sz * 0.5));
  }

  addObject(obj) {
    if (!obj || !obj.visible || obj.isLight || obj.userData.isEmitter) return null;
    const role = obj.userData.role || 'static';
    if (role === 'trigger' || role === 'coin' || role === 'hazard') return null;

    const { size, center } = this.computeLocalBounds(obj);
    const shape = this.createShapeForObject(obj, size);

    const isDynamic = role === 'dynamic';
    const isKinematic = role === 'moving';
    const mass = isDynamic ? Math.max(0.1, Number(obj.userData.mass ?? 2.5)) : 0;
    const friction = obj.userData.friction ?? (isDynamic ? 0.45 : 0.55);
    const restitution = obj.userData.restitution ?? (obj.userData.kind === 'bouncyBall' ? 0.85 : 0.2);
    const damping = Math.max(0, Math.min(0.95, Number(obj.userData.damping ?? 0.08)));

    const body = new CANNON.Body({
      mass,
      type: isDynamic ? CANNON.Body.DYNAMIC : isKinematic ? CANNON.Body.KINEMATIC : CANNON.Body.STATIC,
      material: this.getMaterial(friction, restitution),
      linearDamping: isDynamic ? damping : 0,
      angularDamping: isDynamic ? Math.min(0.95, damping + 0.06) : 0,
      fixedRotation: isDynamic && !!obj.userData.lockRotation
    });

    body.position.set(obj.position.x, obj.position.y, obj.position.z);
    body.quaternion.set(obj.quaternion.x, obj.quaternion.y, obj.quaternion.z, obj.quaternion.w);
    body.addShape(shape, new CANNON.Vec3(center.x, center.y, center.z));

    if (isDynamic) {
      body.allowSleep = true;
      body.sleepSpeedLimit = 0.16;
      body.sleepTimeLimit = 0.65;
      body.addEventListener('collide', (ev) => {
        const impactVel = Math.abs(ev.contact.getImpactVelocityAlongNormal());
        if (impactVel > 3.2 && this.elapsed - this.lastImpactTime > 0.11) {
          this.lastImpactTime = this.elapsed;
          this.onImpact(obj, impactVel);
        }
      });
    }

    this.world.addBody(body);
    const entry = { obj, body, isDynamic, isKinematic, offset: center };
    this.bodies.set(obj.uuid, entry);
    return entry;
  }

  initPlayerProxy(pos) {
    if (this.playerBody) {
      this.world.removeBody(this.playerBody);
    }
    this.playerBody = new CANNON.Body({
      mass: 0,
      type: CANNON.Body.KINEMATIC,
      material: this.getMaterial(0.2, 0.25),
      collisionResponse: true
    });
    // Capsule-like dual-sphere collider matching player bounds
    this.playerBody.addShape(new CANNON.Sphere(0.42), new CANNON.Vec3(0, 0.45, 0));
    this.playerBody.addShape(new CANNON.Sphere(0.42), new CANNON.Vec3(0, 1.25, 0));
    this.playerBody.position.set(pos.x, pos.y, pos.z);
    this.world.addBody(this.playerBody);
  }

  updatePlayerProxy(pos, vel) {
    if (!this.playerBody) return;
    this.playerBody.position.set(pos.x, pos.y, pos.z);
    this.playerBody.velocity.set(vel.x, vel.y, vel.z);
  }

  syncKinematicObject(obj) {
    const entry = this.bodies.get(obj.uuid);
    if (!entry || entry.isDynamic) return;
    entry.body.position.set(obj.position.x, obj.position.y, obj.position.z);
    entry.body.quaternion.set(obj.quaternion.x, obj.quaternion.y, obj.quaternion.z, obj.quaternion.w);
  }

  nudgeDynamicByPlayer(obj, playerVel, playerPos) {
    const entry = this.bodies.get(obj.uuid);
    if (!entry || !entry.isDynamic) return;
    const { body } = entry;
    body.wakeUp();
    const dir = this.tmpVec.subVectors(obj.position, playerPos);
    dir.y = 0;
    if (dir.lengthSq() > 0.0001) dir.normalize();
    const speed = Math.hypot(playerVel.x, playerVel.z);
    const pushStrength = Math.max(1.2, speed * 0.65) * Math.min(4.5, body.mass);
    body.applyImpulse(
      new CANNON.Vec3(
        (dir.x * 0.55 + playerVel.x * 0.12) * pushStrength * 0.28,
        Math.min(1.6, speed * 0.08) * body.mass * 0.25,
        (dir.z * 0.55 + playerVel.z * 0.12) * pushStrength * 0.28
      )
    );
  }

  applyImpulse(obj, ix = 0, iy = 0, iz = 0) {
    const entry = this.bodies.get(obj?.uuid);
    if (!entry || !entry.isDynamic) return false;
    entry.body.wakeUp();
    entry.body.applyImpulse(new CANNON.Vec3(Number(ix) || 0, Number(iy) || 0, Number(iz) || 0));
    return true;
  }

  applySpinImpulse(obj, rx = 0, ry = 0, rz = 0) {
    const entry = this.bodies.get(obj?.uuid);
    if (!entry || !entry.isDynamic) return false;
    entry.body.wakeUp();
    entry.body.angularVelocity.vadd(
      new CANNON.Vec3(Number(rx) || 0, Number(ry) || 0, Number(rz) || 0),
      entry.body.angularVelocity
    );
    return true;
  }

  setVelocity(obj, vx = 0, vy = 0, vz = 0) {
    const entry = this.bodies.get(obj?.uuid);
    if (!entry || !entry.isDynamic) return false;
    entry.body.wakeUp();
    entry.body.velocity.set(Number(vx) || 0, Number(vy) || 0, Number(vz) || 0);
    return true;
  }

  /**
   * Radial physics explosion — blasts all dynamic rigid bodies within radius outward & upward!
   */
  explode(origin, radius = 12, force = 16) {
    const r = Math.max(1, Number(radius) || 12);
    const f = Number(force) || 16;
    let affected = 0;

    for (const { obj, body, isDynamic } of this.bodies.values()) {
      if (!isDynamic || !obj.visible) continue;
      const dx = body.position.x - origin.x;
      const dy = body.position.y - origin.y;
      const dz = body.position.z - origin.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > r) continue;

      const falloff = 1 - dist / r;
      const inv = 1 / Math.max(0.25, dist);
      const strength = f * falloff * Math.min(3.5, Math.sqrt(body.mass));
      body.wakeUp();
      body.applyImpulse(
        new CANNON.Vec3(
          dx * inv * strength,
          Math.max(0.35, dy * inv + 0.55) * strength,
          dz * inv * strength
        )
      );
      body.angularVelocity.set(
        (Math.random() - 0.5) * 8 * falloff,
        (Math.random() - 0.5) * 8 * falloff,
        (Math.random() - 0.5) * 8 * falloff
      );
      affected++;
    }
    return affected;
  }

  step(dt) {
    const clamped = Math.min(dt, 0.05);
    this.elapsed += clamped;
    this.world.step(1 / 60, clamped, 3);

    for (const { obj, body, isDynamic } of this.bodies.values()) {
      if (!isDynamic) continue;
      if (!obj.visible) {
        body.sleep();
        continue;
      }
      obj.position.set(body.position.x, body.position.y, body.position.z);
      obj.quaternion.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w);
    }
  }

  clear() {
    for (const { body } of this.bodies.values()) {
      this.world.removeBody(body);
    }
    this.bodies.clear();
    if (this.playerBody) {
      this.world.removeBody(this.playerBody);
      this.playerBody = null;
    }
    this.elapsed = 0;
    this.lastImpactTime = 0;
  }
}
