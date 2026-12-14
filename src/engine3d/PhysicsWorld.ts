import RAPIER from '@dimforge/rapier3d-compat';
import { GAME_CONFIG } from '../config/gameConfig';
import {
  getValleyBoundaryPolygon,
  VALLEY_BOUNDARY_SEGMENTS,
} from '../domain/worldShape';

let rapierReadyPromise: Promise<void> | null = null;

const GUIDED_ORBS = ['magma_orb_a', 'magma_orb_b', 'sun_sphere'];
const MAGMA_PUSH_SPEED = 2.4;
const MAGMA_CHARGE_SPEED = 3.6;

export async function ensureRapierInitialized(): Promise<void> {
  if (!rapierReadyPromise) {
    rapierReadyPromise = RAPIER.init();
  }
  await rapierReadyPromise;
}

export interface DinoPhysicsHandle {
  id: 1 | 2;
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  controller: RAPIER.KinematicCharacterController;
}

export interface BoulderPhysicsHandle {
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  radius: number;
}

export class PhysicsWorld {
  readonly world: RAPIER.World;
  private readonly dinos = new Map<1 | 2, DinoPhysicsHandle>();
  private boulder: BoulderPhysicsHandle | null = null;
  private readonly namedBoulders = new Map<string, BoulderPhysicsHandle>();
  private readonly chargingOrbs = new Set<string>();
  private readonly removableStaticBodies = new Map<string, RAPIER.RigidBody>();
  private readonly fixedDt = 1 / 60;
  private dirtyBroadphase = true;

  private constructor() {
    this.world = new RAPIER.World({ x: 0, y: -18.0, z: 0 });
    this.buildWorldBoundaries();
  }

  private flushBroadphaseIfDirty(): void {
    if (!this.dirtyBroadphase) return;
    const prevDt = this.world.timestep;
    this.world.timestep = 0;
    this.world.step();
    this.world.timestep = prevDt;
    this.dirtyBroadphase = false;
  }

  static async create(): Promise<PhysicsWorld> {
    await ensureRapierInitialized();
    return new PhysicsWorld();
  }

  static createSync(): PhysicsWorld {
    return new PhysicsWorld();
  }

  private buildWorldBoundaries(): void {
    const hw = GAME_CONFIG.openWorld.halfWidth; // 68m base ellipse rx
    const hd = GAME_CONFIG.openWorld.halfDepth; // 54m base ellipse rz

    // Overworld valley ground slab (top at y = 0, oversized to cover organic lobes)
    const groundBody = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.5, 0),
    );
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(hw + 16, 0.5, hd + 16).setFriction(0.85),
      groundBody,
    );

    // Isolated Dimensional World + Music World floor slabs at x = 220, 360, 500, 640
    for (const realmCenterX of [220, 360, 500, 640]) {
      const rFloor = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(realmCenterX, -0.5, 0),
      );
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(32, 0.5, 32).setFriction(0.85),
        rFloor,
      );
    }

    // Organic curved 48-segment cliff perimeter matching the non-square oval valley
    const poly = getValleyBoundaryPolygon(VALLEY_BOUNDARY_SEGMENTS, 0);
    const halfThick = 1.1;
    for (let i = 0; i < poly.length; i++) {
      const p0 = poly[i];
      const p1 = poly[(i + 1) % poly.length];
      const dx = p1.x - p0.x;
      const dz = p1.z - p0.z;
      const len = Math.hypot(dx, dz);
      if (len < 0.01) continue;
      const tx = dx / len;
      const tz = dz / len;
      const mx = (p0.x + p1.x) * 0.5;
      const mz = (p0.z + p1.z) * 0.5;
      // Pick outward normal (positive dot product with midpoint radial vector)
      const sign = -tz * mx + tx * mz >= 0 ? 1 : -1;
      const nx = -tz * sign;
      const nz = tx * sign;
      const yawRad = Math.atan2(-tz, tx);
      this.addStaticOrientedBox(
        mx + nx * halfThick,
        mz + nz * halfThick,
        len * 0.5 + 0.45,
        halfThick,
        7.0,
        yawRad,
      );
    }
  }

  addStaticBox(
    cx: number,
    cz: number,
    halfW: number,
    halfD: number,
    height = 2.0,
  ): RAPIER.Collider {
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(cx, height / 2, cz),
    );
    this.dirtyBroadphase = true;
    return this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(halfW, height / 2, halfD).setFriction(0.5),
      body,
    );
  }

  addStaticOrientedBox(
    cx: number,
    cz: number,
    halfW: number,
    halfD: number,
    height = 2.0,
    yawRad = 0,
  ): RAPIER.Collider {
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed()
        .setTranslation(cx, height / 2, cz)
        .setRotation({
          x: 0,
          y: Math.sin(yawRad * 0.5),
          z: 0,
          w: Math.cos(yawRad * 0.5),
        }),
    );
    this.dirtyBroadphase = true;
    return this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(halfW, height / 2, halfD).setFriction(0.5),
      body,
    );
  }

  addRemovableStaticBox(
    id: string,
    cx: number,
    cz: number,
    halfW: number,
    halfD: number,
    height = 2.0,
  ): void {
    this.removeStaticCollider(id);
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(cx, height / 2, cz),
    );
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(halfW, height / 2, halfD).setFriction(0.5),
      body,
    );
    this.removableStaticBodies.set(id, body);
    this.dirtyBroadphase = true;
  }

  addRemovableStaticCylinder(
    id: string,
    cx: number,
    cz: number,
    radius: number,
    height = 2.0,
  ): void {
    this.removeStaticCollider(id);
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(cx, height / 2, cz),
    );
    this.world.createCollider(
      RAPIER.ColliderDesc.cylinder(height / 2, radius).setFriction(0.5),
      body,
    );
    this.removableStaticBodies.set(id, body);
    this.dirtyBroadphase = true;
  }

  moveRemovableStaticBox(
    id: string,
    cx: number,
    cz: number,
    height = 2.0,
  ): void {
    const body = this.removableStaticBodies.get(id);
    if (!body) return;
    body.setTranslation({ x: cx, y: height / 2, z: cz }, true);
    this.world.propagateModifiedBodyPositionsToColliders();
    this.dirtyBroadphase = true;
  }

  removeStaticCollider(id: string): boolean {
    const body = this.removableStaticBodies.get(id);
    if (!body) return false;
    this.world.removeRigidBody(body);
    this.removableStaticBodies.delete(id);
    this.dirtyBroadphase = true;
    return true;
  }

  addStaticCylinder(
    cx: number,
    cz: number,
    radius: number,
    height = 2.0,
  ): RAPIER.Collider {
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(cx, height / 2, cz),
    );
    this.dirtyBroadphase = true;
    return this.world.createCollider(
      RAPIER.ColliderDesc.cylinder(height / 2, radius).setFriction(0.5),
      body,
    );
  }

  createDinoController(
    id: 1 | 2,
    x: number,
    z: number,
  ): DinoPhysicsHandle {
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, 0.96, z),
    );
    // Capsule total height ~ 1.92m, radius 0.54m so dino snout/shoulders never clip into solid props
    const collider = this.world.createCollider(
      RAPIER.ColliderDesc.capsule(0.42, 0.54),
      body,
    );

    const controller = this.world.createCharacterController(0.06);
    controller.setSlideEnabled(true);
    controller.setApplyImpulsesToDynamicBodies(true);
    controller.setCharacterMass(65);
    controller.setMaxSlopeClimbAngle((45 * Math.PI) / 180);

    const handle: DinoPhysicsHandle = { id, body, collider, controller };
    this.dinos.set(id, handle);
    this.dirtyBroadphase = true;
    return handle;
  }

  teleportDino(id: 1 | 2, x: number, z: number): void {
    const handle = this.dinos.get(id);
    if (!handle) return;
    handle.body.setTranslation({ x, y: 0.96, z }, true);
    handle.body.setNextKinematicTranslation({ x, y: 0.96, z });
    this.world.propagateModifiedBodyPositionsToColliders();
  }

  moveDino(id: 1 | 2, desiredDx: number, desiredDz: number): { x: number; z: number } {
    const handle = this.dinos.get(id);
    if (!handle) {
      return { x: 0, z: 0 };
    }
    this.flushBroadphaseIfDirty();

    const totalDist = Math.hypot(desiredDx, desiredDz);
    const substeps = totalDist > 0.30 ? Math.min(8, Math.ceil(totalDist / 0.25)) : 1;
    const stepDx = desiredDx / substeps;
    const stepDz = desiredDz / substeps;

    let cur = handle.body.translation();
    let curX = cur.x;
    let curZ = cur.z;

    for (let i = 0; i < substeps; i++) {
      handle.controller.computeColliderMovement(handle.collider, {
        x: stepDx,
        y: 0,
        z: stepDz,
      });
      const corrected = handle.controller.computedMovement();
      curX += corrected.x;
      curZ += corrected.z;
      if (i < substeps - 1) {
        handle.body.setTranslation({ x: curX, y: 0.96, z: curZ }, true);
        this.world.propagateModifiedBodyPositionsToColliders();
      }
    }

    handle.body.setNextKinematicTranslation({
      x: curX,
      y: 0.96,
      z: curZ,
    });
    return { x: curX, z: curZ };
  }

  getDinoPosition(id: 1 | 2): { x: number; z: number } {
    const t = this.dinos.get(id)?.body.translation();
    return t ? { x: t.x, z: t.z } : { x: 0, z: 0 };
  }

  createDynamicBoulder(x: number, z: number, radius = 0.85): BoulderPhysicsHandle {
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(x, radius + 0.02, z)
        .setLinearDamping(1.85)
        .setAngularDamping(1.5)
        .setCcdEnabled(true),
    );
    const collider = this.world.createCollider(
      RAPIER.ColliderDesc.ball(radius)
        .setMass(14)
        .setFriction(0.75)
        .setRestitution(0.25),
      body,
    );
    this.boulder = { body, collider, radius };
    return this.boulder;
  }

  shoveBoulder(dirX: number, dirZ: number, impulse = 180): void {
    if (!this.boulder) return;
    const len = Math.hypot(dirX, dirZ) || 1;
    this.boulder.body.wakeUp();
    this.boulder.body.applyImpulse(
      { x: (dirX / len) * impulse, y: 18, z: (dirZ / len) * impulse },
      true,
    );
  }

  getBoulderTransform(): {
    x: number;
    y: number;
    z: number;
    qx: number;
    qy: number;
    qz: number;
    qw: number;
  } | null {
    if (!this.boulder) return null;
    const t = this.boulder.body.translation();
    const r = this.boulder.body.rotation();
    return {
      x: t.x,
      y: t.y,
      z: t.z,
      qx: r.x,
      qy: r.y,
      qz: r.z,
      qw: r.w,
    };
  }

  createNamedDynamicBoulder(id: string, x: number, z: number, radius = 0.85): BoulderPhysicsHandle {
    const existing = this.namedBoulders.get(id);
    if (existing) {
      this.world.removeRigidBody(existing.body);
      this.namedBoulders.delete(id);
    }
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(x, radius + 0.02, z)
        .setLinearDamping(1.9)
        .setAngularDamping(1.55)
        .setCcdEnabled(true),
    );
    const collider = this.world.createCollider(
      RAPIER.ColliderDesc.ball(radius)
        .setMass(12)
        .setFriction(0.72)
        .setRestitution(0.22),
      body,
    );
    const handle: BoulderPhysicsHandle = { body, collider, radius };
    this.namedBoulders.set(id, handle);
    return handle;
  }

  shoveNamedBoulder(id: string, dirX: number, dirZ: number, impulse = 160): void {
    const b = this.namedBoulders.get(id);
    if (!b) return;
    const len = Math.hypot(dirX, dirZ) || 1;
    b.body.wakeUp();
    b.body.applyImpulse({ x: (dirX / len) * impulse, y: 12, z: (dirZ / len) * impulse }, true);
  }

  pushMagmaOrb(id: string, dx: number, dz: number, charging: boolean, dt: number): void {
    this.pushRealmOrb(id, dx, dz, charging, dt);
  }

  pushRealmOrb(id: string, dx: number, dz: number, charging: boolean, dt: number): void {
    const orb = this.namedBoulders.get(id);
    if (!orb || !GUIDED_ORBS.includes(id) || !Number.isFinite(dt) || dt <= 0) return;
    const length = Math.hypot(dx, dz);
    if (!Number.isFinite(length) || length < 1e-6) return;
    if (orb.body.translation().y > orb.radius + 0.05) return;

    // Steer from the actual contact velocity, without stacking impulses or adding lift.
    const v = orb.body.linvel();
    if (charging) this.chargingOrbs.add(id);
    const speed = charging ? MAGMA_CHARGE_SPEED : MAGMA_PUSH_SPEED;
    const scale = speed / Math.max(speed, Math.hypot(v.x, v.z));
    const blend = 1 - Math.exp(-10 * Math.min(dt, this.fixedDt * 4));
    orb.body.setLinvel({
      x: v.x * scale * (1 - blend) + (dx / length) * speed * blend,
      y: v.y,
      z: v.z * scale * (1 - blend) + (dz / length) * speed * blend,
    }, true);
  }

  getNamedBoulderTransform(id: string): {
    x: number;
    y: number;
    z: number;
    qx: number;
    qy: number;
    qz: number;
    qw: number;
  } | null {
    const b = this.namedBoulders.get(id);
    if (!b) return null;
    const t = b.body.translation();
    const r = b.body.rotation();
    return { x: t.x, y: t.y, z: t.z, qx: r.x, qy: r.y, qz: r.z, qw: r.w };
  }

  step(deltaSec: number): void {
    const clamped = Math.max(0, Math.min(deltaSec, this.fixedDt * 4));
    if (clamped <= 0) return;
    // The character controller applies impulses before step, ahead of realm updates.
    for (const id of GUIDED_ORBS) {
      const orb = this.namedBoulders.get(id);
      if (!orb) continue;
      const v = orb.body.linvel();
      const speed = Math.hypot(v.x, v.z);
      const limit = this.chargingOrbs.has(id) ? MAGMA_CHARGE_SPEED : MAGMA_PUSH_SPEED;
      if (speed > limit) {
        const scale = limit / speed;
        orb.body.setLinvel({ x: v.x * scale, y: v.y, z: v.z * scale }, true);
      }
    }
    this.chargingOrbs.clear();
    const substeps = Math.max(1, Math.ceil(clamped / this.fixedDt));
    this.world.timestep = clamped / substeps;
    for (let i = 0; i < substeps; i++) {
      this.world.step();
    }
    this.dirtyBroadphase = false;
  }

  getBodyCount(): number {
    return this.world.bodies.len();
  }

  dispose(): void {
    this.dinos.clear();
    this.boulder = null;
    this.namedBoulders.clear();
    this.removableStaticBodies.clear();
    this.world.free();
  }
}
