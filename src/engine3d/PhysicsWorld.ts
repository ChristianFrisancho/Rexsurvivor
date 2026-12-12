import RAPIER from '@dimforge/rapier3d-compat';
import { WORLD_DEPTH_METERS, WORLD_WIDTH_METERS } from '../domain/worldCoordinates';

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
    const hw = WORLD_WIDTH_METERS / 2; // 40m
    const hd = WORLD_DEPTH_METERS / 2; // 30m

    // Ground slab top surface at y = 0
    const groundBody = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.5, 0),
    );
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(hw + 4, 0.5, hd + 4).setFriction(0.85),
      groundBody,
    );

    // Outer perimeter invisible barriers keeping dinos & boulders inside 80m x 60m valley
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
    this.world.free();
  }
}
