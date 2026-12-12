import * as THREE from 'three';
import {
  GAME_CONFIG,
  getDinoAbilityCooldown,
  getDinoSpeed,
} from '../config/gameConfig';
import { WORLD_UNITS_PER_METER } from '../domain/worldCoordinates';
import type { DinoRig, MeshFactory } from '../engine3d/MeshFactory';
import type { PhysicsWorld } from '../engine3d/PhysicsWorld';
import type { CarriedItem, DinoClass, DinobotState } from '../types/gameTypes';

function lerpAngle(current: number, target: number, t: number): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * t;
}

export class DinoController3D {
  readonly id: 1 | 2;
  private readonly scene: THREE.Scene;
  private readonly factory: MeshFactory;
  private readonly physics: PhysicsWorld;

  rig: DinoRig;
  dinoClass: DinoClass;
  hasHat: boolean;
  carriedItem: CarriedItem | null = null;
  private carriedMesh: THREE.Group | null = null;

  x: number;
  z: number;
  facingX = 0;
  facingZ = 1;
  private yaw = 0;
  private walkPhase = 0;
  private isMoving = false;

  abilityCooldownRemaining = 0;
  abilityCooldownTotal: number;
  burstTimer = 0;
  burstMultiplier = 1;
  burstDirX = 0;
  burstDirZ = 1;
  isCharging = false;

  slowTimer = 0;
  isChanneling = false;
  channelProgress = 0;

  dinobotState: DinobotState = 'IDLE';
  dinobotTargetNodeId: string | null = null;
  dinobotHarvestTimer = 0;
  dinobotHoldingPlate = false;

  constructor(
    scene: THREE.Scene,
    factory: MeshFactory,
    physics: PhysicsWorld,
    id: 1 | 2,
    startX: number,
    startZ: number,
    dinoClass: DinoClass,
    hasHat: boolean,
  ) {
    this.id = id;
    this.scene = scene;
    this.factory = factory;
    this.physics = physics;
    this.x = startX;
    this.z = startZ;
    this.dinoClass = dinoClass;
    this.hasHat = hasHat;
    this.abilityCooldownTotal = getDinoAbilityCooldown(dinoClass);

    this.rig = this.factory.createDinoRig(dinoClass);
    this.rig.root.position.set(startX, 0, startZ);
    this.scene.add(this.rig.root);

    this.physics.createDinoController(id, startX, startZ);
  }

  setDinoClass(newClass: DinoClass): void {
    this.dinoClass = newClass;
    this.abilityCooldownTotal = getDinoAbilityCooldown(newClass);
    this.abilityCooldownRemaining = 0;

    const oldPos = this.rig.root.position.clone();
    const oldRot = this.rig.root.rotation.y;
    const prevHat = this.rig.hatAnchor.children.slice();
    this.scene.remove(this.rig.root);

    this.rig = this.factory.createDinoRig(newClass);
    this.rig.root.position.copy(oldPos);
    this.rig.root.rotation.y = oldRot;
    for (const child of prevHat) {
      this.rig.hatAnchor.add(child);
    }
    if (this.carriedItem) {
      this.setCarriedItem(this.carriedItem);
    }
    this.scene.add(this.rig.root);
  }

  setCarriedItem(item: CarriedItem | null): void {
    this.carriedItem = item;
    if (this.carriedMesh) {
      this.rig.carryAnchor.remove(this.carriedMesh);
      this.carriedMesh = null;
    }
    if (item) {
      this.carriedMesh = this.factory.createItemMesh(item);
      this.rig.carryAnchor.add(this.carriedMesh);
    }
  }

  setChannelProgress(active: boolean, progress = 0): void {
    this.isChanneling = active;
    this.channelProgress = Math.max(0, Math.min(1, progress));
  }

  applyMove(vxDir: number, vzDir: number, deltaSec: number): void {
    this.abilityCooldownRemaining = Math.max(0, this.abilityCooldownRemaining - deltaSec);
    this.slowTimer = Math.max(0, this.slowTimer - deltaSec);

    let desiredDx = 0;
    let desiredDz = 0;
    const speedMeters = getDinoSpeed(this.dinoClass) / WORLD_UNITS_PER_METER;

    if (this.burstTimer > 0) {
      this.burstTimer = Math.max(0, this.burstTimer - deltaSec);
      const spd = speedMeters * this.burstMultiplier;
      desiredDx = this.burstDirX * spd * deltaSec;
      desiredDz = this.burstDirZ * spd * deltaSec;
      this.facingX = this.burstDirX;
      this.facingZ = this.burstDirZ;
      this.isMoving = true;
      if (this.burstTimer === 0) {
        this.isCharging = false;
      }
    } else if (this.isChanneling) {
      this.isMoving = false;
    } else {
      const len = Math.hypot(vxDir, vzDir);
      if (len > 0.05) {
        const nx = vxDir / len;
        const nz = vzDir / len;
        this.facingX = nx;
        this.facingZ = nz;
        const slowFactor = this.slowTimer > 0 ? 0.55 : 1;
        desiredDx = nx * speedMeters * slowFactor * deltaSec;
        desiredDz = nz * speedMeters * slowFactor * deltaSec;
        this.isMoving = true;
      } else {
        this.isMoving = false;
      }
    }

    const next = this.physics.moveDino(this.id, desiredDx, desiredDz);
    this.x = next.x;
    this.z = next.z;
    this.rig.root.position.set(this.x, 0, this.z);

    // Smooth yaw toward facing vector
    const targetYaw = Math.atan2(this.facingX, this.facingZ);
    this.yaw = lerpAngle(this.yaw, targetYaw, Math.min(1, deltaSec * 14));
    this.rig.root.rotation.y = this.yaw;
  }

  animate(deltaSec: number, timeSec: number, isHighlighted: boolean): void {
    const ringMat = this.rig.ringMesh.material as THREE.MeshBasicMaterial;
    ringMat.color.setHex(
      isHighlighted ? (this.id === 1 ? 0xfacc15 : 0x38bdf8) : 0x64748b,
    );
    ringMat.opacity = isHighlighted ? 0.92 : 0.4;

    if (this.isMoving) {
      this.walkPhase += deltaSec * (this.burstTimer > 0 ? 24 : 13);
      const stride = Math.sin(this.walkPhase) * 0.65;
      this.rig.legL.rotation.x = stride;
      this.rig.legR.rotation.x = -stride;
      this.rig.armL.rotation.x = -stride * 0.45;
      this.rig.armR.rotation.x = stride * 0.45;
      this.rig.bodyGroup.position.y = Math.abs(Math.sin(this.walkPhase)) * 0.08;
      this.rig.tailGroup.rotation.y = Math.sin(this.walkPhase * 0.7) * 0.25;
      this.rig.headGroup.rotation.x = this.isCharging ? 0.28 : 0.04;
    } else {
      this.rig.legL.rotation.x = THREE.MathUtils.lerp(this.rig.legL.rotation.x, 0, 0.2);
      this.rig.legR.rotation.x = THREE.MathUtils.lerp(this.rig.legR.rotation.x, 0, 0.2);
      this.rig.bodyGroup.position.y = Math.sin(timeSec * 3.5 + this.id) * 0.025;
      this.rig.tailGroup.rotation.y = Math.sin(timeSec * 2.5 + this.id) * 0.14;
      this.rig.headGroup.rotation.x = Math.sin(timeSec * 2.2) * 0.04;
    }
  }

  triggerDashOrCharge(durationSec: number, multiplier: number, isCharge: boolean): boolean {
    if (this.abilityCooldownRemaining > 0) return false;
    this.abilityCooldownRemaining = this.abilityCooldownTotal;
    this.burstTimer = durationSec;
    this.burstMultiplier = multiplier;
    this.isCharging = isCharge;
    const len = Math.hypot(this.facingX, this.facingZ) || 1;
    this.burstDirX = this.facingX / len;
    this.burstDirZ = this.facingZ / len;
    return true;
  }

  triggerCooldownOnly(): boolean {
    if (this.abilityCooldownRemaining > 0) return false;
    this.abilityCooldownRemaining = this.abilityCooldownTotal;
    return true;
  }

  dispose(): void {
    this.scene.remove(this.rig.root);
  }
}

export class ChefHat3D {
  private readonly scene: THREE.Scene;
  readonly mesh: THREE.Group;
  private readonly shadowMesh: THREE.Mesh;

  private isInFlight = false;
  private flightElapsed = 0;
  private bounceElapsed = 0;
  private phase: 'ATTACHED' | 'FLYING' | 'BOUNCING' = 'ATTACHED';
  private startPos = new THREE.Vector3();
  private fromDino!: DinoController3D;
  private toDino!: DinoController3D;
  private onLandCallback?: () => void;
  cooldownRemaining = 0;

  constructor(scene: THREE.Scene, factory: MeshFactory, owner: DinoController3D) {
    this.scene = scene;
    this.mesh = factory.createChefHatMesh();
    owner.rig.hatAnchor.add(this.mesh);
    this.fromDino = owner;
    this.toDino = owner;

    this.shadowMesh = new THREE.Mesh(
      new THREE.CircleGeometry(0.42, 16),
      new THREE.MeshBasicMaterial({
        color: 0x000000,
        transparent: true,
        opacity: 0.4,
      }),
    );
    this.shadowMesh.rotation.x = -Math.PI / 2;
    this.shadowMesh.position.y = 0.04;
    this.shadowMesh.visible = false;
    this.scene.add(this.shadowMesh);
  }

  get inFlight(): boolean {
    return this.isInFlight;
  }

  getCooldownRatio(): number {
    return Math.min(
      1,
      Math.max(0, this.cooldownRemaining / GAME_CONFIG.timers.hatCooldownSeconds),
    );
  }

  throwTo(
    fromDino: DinoController3D,
    toDino: DinoController3D,
    onLand: () => void,
  ): boolean {
    if (this.isInFlight || this.cooldownRemaining > 0) {
      return false;
    }

    this.isInFlight = true;
    this.cooldownRemaining = GAME_CONFIG.timers.hatCooldownSeconds;
    this.fromDino = fromDino;
    this.toDino = toDino;
    this.onLandCallback = onLand;
    this.flightElapsed = 0;
    this.bounceElapsed = 0;
    this.phase = 'FLYING';

    // Detach into world space cleanly
    fromDino.rig.hatAnchor.getWorldPosition(this.startPos);
    fromDino.rig.hatAnchor.remove(this.mesh);
    this.scene.add(this.mesh);
    this.mesh.position.copy(this.startPos);
    this.shadowMesh.visible = true;
    return true;
  }

  update(deltaSec: number): void {
    this.cooldownRemaining = Math.max(0, this.cooldownRemaining - deltaSec);

    if (this.phase === 'ATTACHED') {
      return;
    }

    if (this.phase === 'FLYING') {
      const dur = GAME_CONFIG.timers.hatFlightSeconds;
      this.flightElapsed += deltaSec;
      const t = Math.min(1, this.flightElapsed / dur);

      const footX = this.toDino.x + this.toDino.facingX * 0.35;
      const footZ = this.toDino.z + this.toDino.facingZ * 0.35;
      const gx = THREE.MathUtils.lerp(this.startPos.x, footX, t);
      const gz = THREE.MathUtils.lerp(this.startPos.z, footZ, t);
      const baseY = THREE.MathUtils.lerp(this.startPos.y, 0.25, t);
      const arcLift = Math.sin(Math.PI * t) * 3.8;

      this.mesh.position.set(gx, baseY + arcLift, gz);
      this.mesh.rotation.y = t * Math.PI * 4;
      this.shadowMesh.position.set(gx, 0.04, gz);
      this.shadowMesh.scale.setScalar(1.0 - Math.sin(Math.PI * t) * 0.45);

      if (t >= 1) {
        this.phase = 'BOUNCING';
        this.bounceElapsed = 0;
        this.shadowMesh.visible = false;
      }
      return;
    }

    // BOUNCING from paw up onto target head
    const bDur = GAME_CONFIG.timers.hatBounceSeconds;
    this.bounceElapsed += deltaSec;
    const bt = Math.min(1, this.bounceElapsed / bDur);
    const headWorld = new THREE.Vector3();
    this.toDino.rig.hatAnchor.getWorldPosition(headWorld);

    const startPawX = this.toDino.x + this.toDino.facingX * 0.35;
    const startPawZ = this.toDino.z + this.toDino.facingZ * 0.35;
    this.mesh.position.set(
      THREE.MathUtils.lerp(startPawX, headWorld.x, bt),
      THREE.MathUtils.lerp(0.25, headWorld.y, bt) + Math.sin(Math.PI * bt) * 0.65,
      THREE.MathUtils.lerp(startPawZ, headWorld.z, bt),
    );
    this.mesh.rotation.y = THREE.MathUtils.lerp(this.mesh.rotation.y, 0, bt);

    if (bt >= 1) {
      this.scene.remove(this.mesh);
      this.mesh.position.set(0, 0, 0);
      this.mesh.rotation.set(0, 0, 0);
      this.toDino.rig.hatAnchor.add(this.mesh);
      this.phase = 'ATTACHED';
      this.isInFlight = false;
      this.fromDino.hasHat = false;
      this.toDino.hasHat = true;
      this.onLandCallback?.();
      this.onLandCallback = undefined;
    }
  }

  dispose(): void {
    this.scene.remove(this.shadowMesh);
    this.scene.remove(this.mesh);
  }
}
