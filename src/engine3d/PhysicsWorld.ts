import RAPIER from '@dimforge/rapier3d-compat';
import { GAME_CONFIG } from '../config/gameConfig';

let rapierReadyPromise: Promise<void> | null = null;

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
  private readonly removableStaticBodies = new Map<string, RAPIER.RigidBody>();
  private accumulator = 0;
  private readonly fixedDt = 1 / 60;

  private constructor() {
    this.world = new RAPIER.World({ x: 0, y: -18.0, z: 0 });
    this.buildWorldBoundaries();
  }

  static async create(): Promise<PhysicsWorld> {
    await ensureRapierInitialized();
    return new PhysicsWorld();
  }

  static createSync(): PhysicsWorld {
    return new PhysicsWorld();
  }

  private buildWorldBoundaries(): void {
    const hw = GAME_CONFIG.openWorld.halfWidth; // 68m -> 136m playable width
    const hd = GAME_CONFIG.openWorld.halfDepth; // 54m -> 108m playable depth

    // Overworld valley ground slab (top at y = 0)
    const groundBody = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.5, 0),
    );
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(hw + 6, 0.5, hd + 6).setFriction(0.85),
      groundBody,
    );

    // Three isolated Dimensional World floor slabs + boundaries at x = 220, 360, 500
    for (const realmCenterX of [220, 360, 500]) {
      const rFloor = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(realmCenterX, -0.5, 0),
      );
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(32, 0.5, 32).setFriction(0.85),
        rFloor,
      );
    }

    // Outer Overworld perimeter invisible barriers
    this.addStaticBox(0, -hd - 0.5, hw + 2, 0.5, 6);
    this.addStaticBox(0, hd + 0.5, hw + 2, 0.5, 6);
    this.addStaticBox(-hw - 0.5, 0, 0.5, hd + 2, 6);
    this.addStaticBox(hw + 0.5, 0, 0.5, hd + 2, 6);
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
  }

  removeStaticCollider(id: string): boolean {
    const body = this.removableStaticBodies.get(id);
    if (!body) return false;
    this.world.removeRigidBody(body);
    this.removableStaticBodies.delete(id);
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
    // Capsule total height ~ 1.86m, bottom at ~0.03m above floor
    const collider = this.world.createCollider(
      RAPIER.ColliderDesc.capsule(0.45, 0.48),
      body,
    );

    const controller = this.world.createCharacterController(0.05);
    controller.setSlideEnabled(true);
    controller.setApplyImpulsesToDynamicBodies(true);
    controller.setCharacterMass(65);
    controller.setMaxSlopeClimbAngle((45 * Math.PI) / 180);

    const handle: DinoPhysicsHandle = { id, body, collider, controller };
    this.dinos.set(id, handle);
    return handle;
  }

  teleportDino(id: 1 | 2, x: number, z: number): void {
    const handle = this.dinos.get(id);
    if (!handle) return;
    handle.body.setTranslation({ x, y: 0.96, z }, true);
    handle.body.setNextKinematicTranslation({ x, y: 0.96, z });
  }

  moveDino(id: 1 | 2, desiredDx: number, desiredDz: number): { x: number; z: number } {
    const handle = this.dinos.get(id);
    if (!handle) {
      return { x: 0, z: 0 };
    }

    handle.controller.computeColliderMovement(handle.collider, {
      x: desiredDx,
      y: 0,
      z: desiredDz,
    });
    const corrected = handle.controller.computedMovement();
    const current = handle.body.translation();
    const nextX = current.x + corrected.x;
    const nextZ = current.z + corrected.z;
    handle.body.setNextKinematicTranslation({
      x: nextX,
      y: 0.96,
      z: nextZ,
    });
    return { x: nextX, z: nextZ };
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
    this.accumulator = Math.min(this.accumulator + deltaSec, this.fixedDt * 4);
    while (this.accumulator >= this.fixedDt) {
      this.world.step();
      this.accumulator -= this.fixedDt;
    }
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
