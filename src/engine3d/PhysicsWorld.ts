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
const DINO_RADIUS = 0.54;
const CLEARANCE = 0.06;
const CAPSULE_HALF_SEGMENT = 0.42;
// Horizontal sweeps must start outside the floor's contact margin. The rig
// remains grounded at y=0 independently of this invisible physics offset.
const CAPSULE_Y = CAPSULE_HALF_SEGMENT + DINO_RADIUS + CLEARANCE + 0.01;
// Rapier stores positions as f32, including in realms hundreds of metres from the origin.
const POSITION_EPSILON = 0.00005;

// Upright player capsules share a height. Sweep their horizontal circles in
// relative coordinates, using the same first contact for movement and routing.
export function contactFraction(
  x: number, z: number, dx: number, dz: number, radius: number,
): number {
  const approach = -(x * dx + z * dz);
  if (approach <= 0) return 1;
  const gap = x * x + z * z - radius * radius;
  if (gap <= 0) return 0;
  const discriminant = approach * approach - (dx * dx + dz * dz) * gap;
  if (discriminant <= 0) return 1;
  return Math.min(1, gap / (approach + Math.sqrt(discriminant)));
}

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
  private readonly namedBoulders = new Map<string, BoulderPhysicsHandle & { spawn: RAPIER.Vector }>();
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
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, CAPSULE_Y, z),
    );
    // Keep the existing clearance for kitchen aisles and sliding cubes.
    const collider = this.world.createCollider(
      RAPIER.ColliderDesc.capsule(CAPSULE_HALF_SEGMENT, DINO_RADIUS),
      body,
    );

    const controller = this.world.createCharacterController(CLEARANCE);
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
    handle.body.setTranslation({ x, y: CAPSULE_Y, z }, true);
    handle.body.setNextKinematicTranslation({ x, y: CAPSULE_Y, z });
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

    const cur = handle.body.translation();
    // The first mover has already reserved its endpoint when the second one runs.
    const partner = this.getPendingPartner(id);
    if (!totalDist && (!partner ||
      Math.hypot(cur.x - partner.x, cur.z - partner.z) >= partner.radius - POSITION_EPSILON)) {
      return { x: cur.x, z: cur.z };
    }
    let curX = cur.x;
    let curZ = cur.z;

    for (let i = 0; i < substeps; i++) {
      const move = partner
        ? this.slidePastPartner(handle, curX - partner.x, curZ - partner.z, stepDx, stepDz, partner.radius)
        : this.sweepDino(handle, stepDx, stepDz);
      curX += move.x;
      curZ += move.z;
      if (i < substeps - 1) {
        handle.body.setTranslation({ x: curX, y: CAPSULE_Y, z: curZ }, true);
        this.world.propagateModifiedBodyPositionsToColliders();
      }
    }

    handle.body.setNextKinematicTranslation({
      x: curX,
      y: CAPSULE_Y,
      z: curZ,
    });
    return { x: curX, z: curZ };
  }

  private slidePastPartner(
    handle: DinoPhysicsHandle, x: number, z: number, dx: number, dz: number, radius: number,
  ): { x: number; z: number } {
    const distance = Math.hypot(x, z);
    if (distance < radius - POSITION_EPSILON) {
      // Repair only actual penetration (e.g. a shared spawn). Keep any
      // requested outward motion, and let scenery constrain the correction.
      const nx = distance ? x / distance : handle.id === 1 ? -1 : 1;
      const nz = distance ? z / distance : 0;
      const correction = Math.max(0, radius - distance - (dx * nx + dz * nz));
      return this.sweepDino(handle, dx + correction * nx, dz + correction * nz);
    }
    const sweep = (moveX: number, moveZ: number) => {
      const step = this.sweepDino(handle, moveX, moveZ);
      // A wall can redirect Rapier's slide into the other player.
      if (Math.hypot(x + step.x, z + step.z) >= radius - POSITION_EPSILON) return step;
      const allowed = contactFraction(x, z, step.x, step.z, radius);
      return { x: step.x * allowed, z: step.z * allowed };
    };
    const hit = contactFraction(x, z, dx, dz, radius);
    if (hit === 1) return sweep(dx, dz);

    // Reproject near-contact f32 positions so rounding cannot accumulate.
    const scale = hit === 0 ? radius / distance : 1;
    const touchX = (x + dx * hit) * scale;
    const touchZ = (z + dz * hit) * scale;
    const tangent = (dz * touchX - dx * touchZ) / radius;
    // Stop at the first direct touch. Under continued pressure, use the
    // remaining stride as arc length. Opposing players turn to their own right.
    const direct = Math.abs(tangent) <= POSITION_EPSILON;
    const arc = direct && distance > radius + POSITION_EPSILON
      ? 0 : (1 - hit) * Math.hypot(dx, dz) / radius;
    const cos = Math.cos(arc);
    const sin = Math.sin(arc) * (direct || tangent > 0 ? 1 : -1);
    const slide = (side: number) => sweep(
      touchX * cos - touchZ * side - x,
      touchZ * cos + touchX * side - z,
    );
    const move = slide(sin);
    if (sin && Math.abs(move.z * touchX - move.x * touchZ) / radius <= POSITION_EPSILON) {
      const alternate = slide(-sin);
      if (Math.hypot(alternate.x, alternate.z) > Math.hypot(move.x, move.z)) return alternate;
    }
    return move;
  }

  private sweepDino(handle: DinoPhysicsHandle, x: number, z: number): RAPIER.Vector {
    // Only the two players are kinematic. Rapier still handles scenery and dynamic puzzle bodies.
    handle.controller.computeColliderMovement(
      handle.collider, { x, y: 0, z }, RAPIER.QueryFilterFlags.EXCLUDE_KINEMATIC,
    );
    return handle.controller.computedMovement();
  }

  getPendingPartner(id: 1 | 2): { x: number; z: number; radius: number } | undefined {
    const self = this.dinos.get(id);
    const other = this.dinos.get(id === 1 ? 2 : 1);
    if (!self || !other) return undefined;
    const { x, z } = other.body.nextTranslation();
    return { x, z, radius: self.collider.radius() + other.collider.radius() };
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
    const handle = { body, collider, radius, spawn: { x, y: radius + 0.02, z } };
    this.namedBoulders.set(id, handle);
    return handle;
  }

  resetRealmOrbs(ids: readonly string[]): boolean {
    // Validate every spawn before moving either orb. Include pending player movement.
    for (const id of ids) {
      const orb = this.namedBoulders.get(id);
      if (!orb || !GUIDED_ORBS.includes(id)) return false;
      for (const { body } of this.dinos.values()) {
        const p = body.nextTranslation();
        if (Math.hypot(p.x - orb.spawn.x, p.z - orb.spawn.z) < orb.radius + DINO_RADIUS + CLEARANCE) {
          return false;
        }
      }
    }
    for (const id of ids) {
      const { body, spawn } = this.namedBoulders.get(id)!;
      body.setTranslation(spawn, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      this.chargingOrbs.delete(id);
    }
    this.world.propagateModifiedBodyPositionsToColliders();
    this.dirtyBroadphase = true;
    return true;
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
