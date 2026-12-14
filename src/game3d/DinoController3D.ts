import * as THREE from 'three';
import {
  getDinoAbilityCooldown,
  getDinoSpeed,
} from '../config/gameConfig';
import type { InstrumentId } from '../domain/musicStudioLogic';
import { WORLD_UNITS_PER_METER } from '../domain/worldCoordinates';
import { DinoAnimator3D } from '../engine3d/DinoAnimator3D';
import { response, turnToward } from '../engine3d/locomotion';
import { InteractionMotion, type Gesture } from '../engine3d/InteractionMotion';
import type { DinoRig, MeshFactory } from '../engine3d/MeshFactory';
import type { ParticlePool } from '../engine3d/ParticlePool';
import type { PhysicsWorld } from '../engine3d/PhysicsWorld';
import type { CarriedItem, DinoClass, DinobotState } from '../types/gameTypes';

export class DinoController3D {
  readonly id: 1 | 2;
  private readonly scene: THREE.Scene;
  private readonly factory: MeshFactory;
  private readonly physics: PhysicsWorld;
  private readonly particles?: ParticlePool;

  rig: DinoRig;
  private animator: DinoAnimator3D;
  private readonly interaction = new InteractionMotion();
  dinoClass: DinoClass;
  hasHat: boolean;
  hatFlick = 0;
  hatLift = 0;
  carriedItem: CarriedItem | null = null;
  private carriedMesh: THREE.Group | null = null;

  x: number;
  z: number;
  facingX = 0;
  facingZ = 1;
  private yaw = 0;
  private readonly muzzle = new THREE.Vector3();
  private turnOffset = 0;
  private yawVelocity = 0;
  private strideSpeed = 0;
  isMoving = false;

  abilityCooldownRemaining = 0;
  abilityCooldownTotal: number;
  burstTimer = 0;
  burstMultiplier = 1;
  burstDirX = 0;
  burstDirZ = 1;
  isCharging = false;

  slowTimer = 0;
  boostTimer = 0;
  isChanneling = false;
  private harvesting = false;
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
    particles?: ParticlePool,
  ) {
    this.id = id;
    this.scene = scene;
    this.factory = factory;
    this.physics = physics;
    this.particles = particles;
    this.x = startX;
    this.z = startZ;
    this.dinoClass = dinoClass;
    this.hasHat = hasHat;
    this.abilityCooldownTotal = getDinoAbilityCooldown(dinoClass);

    this.rig = this.factory.createDinoRig(dinoClass);
    this.rig.root.position.set(startX, 0, startZ);
    this.scene.add(this.rig.root);
    this.animator = new DinoAnimator3D(this.rig, id);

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
    this.animator = new DinoAnimator3D(this.rig, this.id);
    for (const child of prevHat) {
      this.rig.hatAnchor.add(child);
    }
    if (this.carriedMesh) this.rig.carryAnchor.add(this.carriedMesh);
    this.animator.triggerRoar(0.6);
    this.scene.add(this.rig.root);
  }

  setWorldPosition(wx: number, wz: number): void {
    this.turnOffset = 0;
    this.isMoving = false;
    this.burstTimer = 0;
    this.isCharging = false;
    this.strideSpeed = 0;
    this.yawVelocity = 0;
    this.x = wx;
    this.z = wz;
    this.rig.root.position.set(wx, 0, wz);
    this.rig.root.updateMatrixWorld(true);
  }

  triggerRoar(duration = 0.65): void {
    this.animator.triggerRoar(duration);
  }

  cueRhythm(hit: boolean, lane: number): void {
    this.animator.cueRhythm(hit, lane);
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

  collectFrom(x: number, y: number, z: number): void {
    if (!this.carriedItem) return;
    this.facePoint(x, z);
    this.interaction.collect(this.carriedItem.type, x, y, z);
  }

  gestureAt(gesture: Gesture, x: number, z: number): void {
    this.facePoint(x, z);
    this.interaction.start(gesture);
  }

  setChannelProgress(active: boolean, progress = 0, harvesting = false): void {
    this.isChanneling = active;
    this.harvesting = harvesting;
    this.channelProgress = Math.max(0, Math.min(1, progress));
  }

  triggerChopAnim(item: CarriedItem, x: number, z: number): void {
    this.facePoint(x, z);
    this.animator.triggerChop(item.type);
  }

  triggerFlameAnim(): void {
    this.animator.triggerFlame(0.55);
  }

  triggerRoarAnim(): void {
    this.animator.triggerRoar(0.6);
  }

  facePoint(x: number, z: number): void {
    const distance = Math.hypot(x - this.x, z - this.z);
    if (distance < 0.001) return;
    this.facingX = (x - this.x) / distance;
    this.facingZ = (z - this.z) / distance;
  }

  getMouthWorldPos(out: THREE.Vector3): THREE.Vector3 {
    this.rig.root.updateMatrixWorld(true);
    return this.rig.mouthAnchor.getWorldPosition(out);
  }

  applyMove(vxDir: number, vzDir: number, deltaSec: number, maxDistance = Infinity): void {
    this.abilityCooldownRemaining = Math.max(0, this.abilityCooldownRemaining - deltaSec);
    this.slowTimer = Math.max(0, this.slowTimer - deltaSec);
    this.boostTimer = Math.max(0, this.boostTimer - deltaSec);

    let desiredDx = 0;
    let desiredDz = 0;
    const speedMeters = getDinoSpeed(this.dinoClass) / WORLD_UNITS_PER_METER;

    if (this.burstTimer > 0) {
      const burstStep = Math.min(this.burstTimer, deltaSec);
      this.burstTimer -= burstStep;
      const spd = speedMeters * this.burstMultiplier;
      desiredDx = this.burstDirX * spd * burstStep;
      desiredDz = this.burstDirZ * spd * burstStep;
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
        const boostFactor = this.boostTimer > 0 ? 1.55 : 1;
        const travel = Math.min(maxDistance, speedMeters * slowFactor * boostFactor * deltaSec);
        desiredDx = nx * travel;
        desiredDz = nz * travel;
        this.isMoving = true;
      } else {
        this.isMoving = false;
      }
    }

    const aimYaw = Math.atan2(this.facingX, this.facingZ);
    const expectedYaw = turnToward(this.yaw, aimYaw, deltaSec);
    const next = this.physics.moveDino(this.id, desiredDx, desiredDz);
    const dx = next.x - this.x;
    const dz = next.z - this.z;
    const distance = Math.hypot(dx, dz);
    this.strideSpeed = distance / Math.max(0.001, speedMeters * deltaSec);
    this.x = next.x;
    this.z = next.z;
    this.rig.root.position.set(this.x, 0, this.z);

    // Follow the actual slide visually while keeping the player's aim for interactions.
    const nextYaw = this.isMoving && this.strideSpeed > 0.12 && !this.isCharging &&
      dx * this.facingX + dz * this.facingZ >= 0
      ? turnToward(this.yaw, Math.atan2(dx, dz), deltaSec)
      : expectedYaw;
    const deltaYaw = nextYaw - this.yaw;
    this.yawVelocity = deltaSec > 0.0005 ? deltaYaw / deltaSec : 0;
    this.yaw = nextYaw;
    this.rig.root.rotation.y = this.yaw;
  }

  // Turn the visible pose sideways as the snout reaches the shared space.
  // This never moves either capsule or changes the player's interaction aim.
  private poseForContact(dt: number): void {
    const other = this.physics.getPendingPartner(this.id);
    if (!other) return;
    const dx = other.x - this.x;
    const dz = other.z - this.z;
    const gap = Math.max(0, Math.hypot(dx, dz) - other.radius);
    this.rig.mouthAnchor.getWorldPosition(this.muzzle);
    const reach = Math.hypot(this.muzzle.x - this.x, this.muzzle.z - this.z);
    this.turnOffset = turnToward(this.turnOffset, 0, dt);
    if (gap < 2 * reach) {
      const turn = Math.acos(gap / (2 * reach));
      const angle = this.yaw - Math.atan2(dx, dz);
      const relative = Math.atan2(Math.sin(angle), Math.cos(angle));
      if (Math.abs(relative) < turn) {
        // Keep the side the rendered pose is already on. Prefer the slide
        // direction for a head-on tie, even with a tiny residual yaw.
        const side = relative + this.turnOffset;
        this.turnOffset = (side < -0.001 ? -turn : turn) - relative;
      }
    }
    this.rig.root.rotation.y = this.yaw + this.turnOffset;
  }

  animate(
    deltaSec: number,
    timeSec: number,
    isHighlighted: boolean,
    hatCooldownRatio = 0,
    danceEnergy = 0,
    dancePhase = 0,
    danceInstrument?: InstrumentId,
    heldLane?: number,
  ): void {
    const ringMat = this.rig.ringMesh.material as THREE.MeshBasicMaterial;
    ringMat.color.setHex(
      isHighlighted ? (this.id === 1 ? 0xfacc15 : 0x38bdf8) : 0x64748b,
    );
    ringMat.opacity += ((isHighlighted ? 0.92 : 0.4) - ringMat.opacity) * response(14, deltaSec);

    if (hatCooldownRatio > 0.02 && this.hasHat) {
      this.rig.cooldownRingMesh.visible = true;
      const scale = 0.85 + (1 - hatCooldownRatio) * 0.22;
      this.rig.cooldownRingMesh.scale.setScalar(scale);
      (this.rig.cooldownRingMesh.material as THREE.MeshBasicMaterial).opacity =
        0.35 + hatCooldownRatio * 0.55;
    } else {
      this.rig.cooldownRingMesh.visible = false;
    }

    this.interaction.update(deltaSec);
    this.animator.update({
      interaction: this.interaction,
      deltaSec,
      timeSec,
      dinoClass: this.dinoClass,
      strideSpeed: this.strideSpeed,
      isBursting: this.burstTimer > 0 || this.boostTimer > 0,
      isCharging: this.isCharging,
      isCarrying: this.carriedItem !== null,
      isChanneling: this.isChanneling,
      harvestProgress: this.harvesting
        ? this.channelProgress
        : this.dinobotState === 'HARVESTING' ? this.dinobotHarvestTimer % 1 : null,
      hatFlick: this.hatFlick,
      hatLift: this.hatLift,
      yawVelocity: this.yawVelocity,
      worldX: this.x,
      worldZ: this.z,
      danceEnergy,
      dancePhase,
      danceInstrument,
      heldLane,
      onFootstep: (fx, fz, heavy) => {
        if (!this.particles) return;
        this.particles.emitBurst(
          fx,
          0.08,
          fz,
          heavy ? 0xd6d3d1 : 0xe7e5e4,
          heavy ? 3 : 2,
          1.4,
          -2.5,
          0.26,
          heavy ? 0.65 : 0.45,
        );
      },
    });
    this.poseForContact(deltaSec);
    this.strideSpeed = 0;
    this.yawVelocity = 0;
    if (this.carriedMesh) {
      this.interaction.positionItem(this.carriedMesh, this.rig.carryAnchor);
      const snowflake = this.carriedMesh.userData?.snowflakeGroup as
        | THREE.Object3D
        | undefined;
      if (snowflake) {
        snowflake.rotation.y += deltaSec * 3.6;
        snowflake.position.y = 0.8 + Math.sin(timeSec * 5.2) * 0.04;
      }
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
    if (isCharge) {
      this.animator.triggerRoar(durationSec + 0.15);
    }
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
