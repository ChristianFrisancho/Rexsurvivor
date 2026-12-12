import * as THREE from 'three';
import {
  GAME_CONFIG,
  getDinoAbilityCooldown,
  getDinoSpeed,
} from '../config/gameConfig';
import { WORLD_UNITS_PER_METER } from '../domain/worldCoordinates';
import { DinoAnimator3D } from '../engine3d/DinoAnimator3D';
import type { DinoRig, MeshFactory } from '../engine3d/MeshFactory';
import type { ParticlePool } from '../engine3d/ParticlePool';
import type { PhysicsWorld } from '../engine3d/PhysicsWorld';
import { audioSystem } from '../systems/AudioSystem';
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
  private readonly particles?: ParticlePool;

  rig: DinoRig;
  private animator: DinoAnimator3D;
  dinoClass: DinoClass;
  hasHat: boolean;
  carriedItem: CarriedItem | null = null;
  private carriedMesh: THREE.Group | null = null;

  x: number;
  z: number;
  facingX = 0;
  facingZ = 1;
  private yaw = 0;
  private yawVelocity = 0;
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
    if (this.carriedItem) {
      this.setCarriedItem(this.carriedItem);
    }
    this.animator.triggerRoar(0.6);
    this.scene.add(this.rig.root);
  }

  setWorldPosition(wx: number, wz: number): void {
    this.x = wx;
    this.z = wz;
    this.rig.root.position.set(wx, 0, wz);
    this.rig.root.updateMatrixWorld(true);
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

  triggerChopAnim(): void {
    this.animator.triggerChop(0.28);
  }

  triggerFlameAnim(): void {
    this.animator.triggerFlame(0.55);
  }

  triggerRoarAnim(): void {
    this.animator.triggerRoar(0.6);
  }

  triggerHatThrowAnim(): void {
    this.animator.triggerHatThrow(0.3);
  }

  triggerHatFootCatchAnim(duration = 0.52): void {
    this.animator.triggerHatFootCatch(duration);
  }

  getMouthWorldPos(out: THREE.Vector3): THREE.Vector3 {
    this.rig.root.updateMatrixWorld(true);
    return this.rig.mouthAnchor.getWorldPosition(out);
  }

  applyMove(vxDir: number, vzDir: number, deltaSec: number): void {
    this.abilityCooldownRemaining = Math.max(0, this.abilityCooldownRemaining - deltaSec);
    this.slowTimer = Math.max(0, this.slowTimer - deltaSec);
    this.boostTimer = Math.max(0, this.boostTimer - deltaSec);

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
        const boostFactor = this.boostTimer > 0 ? 1.55 : 1;
        const effSpeed = speedMeters * slowFactor * boostFactor;
        desiredDx = nx * effSpeed * deltaSec;
        desiredDz = nz * effSpeed * deltaSec;
        this.isMoving = true;
      } else {
        this.isMoving = false;
      }
    }

    const next = this.physics.moveDino(this.id, desiredDx, desiredDz);
    this.x = next.x;
    this.z = next.z;
    this.rig.root.position.set(this.x, 0, this.z);

    // Smooth yaw toward facing vector and track turn angular speed for banking
    const targetYaw = Math.atan2(this.facingX, this.facingZ);
    const nextYaw = lerpAngle(this.yaw, targetYaw, Math.min(1, deltaSec * 14));
    let deltaYaw = nextYaw - this.yaw;
    if (deltaYaw > Math.PI) deltaYaw -= Math.PI * 2;
    if (deltaYaw < -Math.PI) deltaYaw += Math.PI * 2;
    this.yawVelocity = deltaSec > 0.0005 ? deltaYaw / deltaSec : 0;
    this.yaw = nextYaw;
    this.rig.root.rotation.y = this.yaw;
  }

  animate(
    deltaSec: number,
    timeSec: number,
    isHighlighted: boolean,
    hatCooldownRatio = 0,
  ): void {
    const ringMat = this.rig.ringMesh.material as THREE.MeshBasicMaterial;
    ringMat.color.setHex(
      isHighlighted ? (this.id === 1 ? 0xfacc15 : 0x38bdf8) : 0x64748b,
    );
    ringMat.opacity = isHighlighted ? 0.92 : 0.4;

    if (hatCooldownRatio > 0.02 && this.hasHat) {
      this.rig.cooldownRingMesh.visible = true;
      const scale = 0.85 + (1 - hatCooldownRatio) * 0.22;
      this.rig.cooldownRingMesh.scale.setScalar(scale);
      (this.rig.cooldownRingMesh.material as THREE.MeshBasicMaterial).opacity =
        0.35 + hatCooldownRatio * 0.55;
    } else {
      this.rig.cooldownRingMesh.visible = false;
    }

    this.animator.update({
      deltaSec,
      timeSec,
      dinoClass: this.dinoClass,
      isMoving: this.isMoving,
      isBursting: this.burstTimer > 0 || this.boostTimer > 0,
      isCharging: this.isCharging,
      isCarrying: this.carriedItem !== null,
      isChanneling: this.isChanneling,
      yawVelocity: this.yawVelocity,
      worldX: this.x,
      worldZ: this.z,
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

export class ChefHat3D {
  private readonly scene: THREE.Scene;
  private readonly particles?: ParticlePool;
  readonly mesh: THREE.Group;
  private readonly shadowMesh: THREE.Mesh;

  private isInFlight = false;
  private launchElapsed = 0;
  private flightElapsed = 0;
  private bounceElapsed = 0;
  private settleElapsed = 0;
  private trailTimer = 0;
  private kickAnimTriggered = false;
  private phase: 'ATTACHED' | 'LAUNCH' | 'FLYING' | 'BOUNCING' = 'ATTACHED';
  private startPos = new THREE.Vector3();
  private kickImpactPos = new THREE.Vector3();
  private fromDino!: DinoController3D;
  private toDino!: DinoController3D;
  private onLandCallback?: () => void;
  cooldownRemaining = 0;

  constructor(
    scene: THREE.Scene,
    factory: MeshFactory,
    owner: DinoController3D,
    particles?: ParticlePool,
  ) {
    this.scene = scene;
    this.particles = particles;
    this.mesh = factory.createChefHatMesh();
    owner.rig.hatAnchor.add(this.mesh);
    this.fromDino = owner;
    this.toDino = owner;

    this.shadowMesh = new THREE.Mesh(
      new THREE.CircleGeometry(0.46, 20),
      new THREE.MeshBasicMaterial({
        color: 0x000000,
        transparent: true,
        opacity: 0.42,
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

  getPhase(): string {
    return this.phase;
  }

  getCooldownRatio(): number {
    return Math.min(
      1,
      Math.max(0, this.cooldownRemaining / GAME_CONFIG.timers.hatCooldownSeconds),
    );
  }

  getCameraFocusPoint(out: THREE.Vector3): boolean {
    if (!this.isInFlight) return false;
    if (this.phase === 'LAUNCH') {
      out.set(this.fromDino.x, 1.4, this.fromDino.z);
      return true;
    }
    if (this.phase === 'FLYING') {
      const t = THREE.MathUtils.clamp(
        this.flightElapsed / Math.max(0.05, GAME_CONFIG.timers.hatFlightSeconds),
        0,
        1,
      );
      const smooth = t * t * (3 - 2 * t);
      out.set(
        THREE.MathUtils.lerp(this.fromDino.x, this.toDino.x, smooth),
        1.1,
        THREE.MathUtils.lerp(this.fromDino.z, this.toDino.z, smooth),
      );
      return true;
    }
    out.set(this.toDino.x, 1.3, this.toDino.z);
    return true;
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
    this.launchElapsed = 0;
    this.flightElapsed = 0;
    this.bounceElapsed = 0;
    this.trailTimer = 0;
    this.kickAnimTriggered = false;
    this.phase = 'LAUNCH';

    fromDino.triggerHatThrowAnim();
    fromDino.rig.root.updateMatrixWorld(true);
    fromDino.rig.hatAnchor.getWorldPosition(this.startPos);
    fromDino.rig.hatAnchor.remove(this.mesh);
    this.scene.add(this.mesh);
    this.mesh.position.copy(this.startPos);
    this.mesh.rotation.set(0, 0, 0);
    this.mesh.scale.setScalar(1.08);
    this.shadowMesh.visible = true;
    this.particles?.emitBurst(this.startPos.x, this.startPos.y, this.startPos.z, 0xfef08a, 10, 3.6, -4, 0.35, 0.8);
    return true;
  }

  update(deltaSec: number): void {
    this.cooldownRemaining = Math.max(0, this.cooldownRemaining - deltaSec);

    if (this.phase === 'ATTACHED') {
      if (this.settleElapsed > 0) {
        this.settleElapsed = Math.max(0, this.settleElapsed - deltaSec);
        const s = Math.sin((this.settleElapsed / 0.22) * Math.PI);
        this.mesh.scale.set(1 + s * 0.28, 1 - s * 0.24, 1 + s * 0.28);
      } else {
        this.mesh.scale.setScalar(1);
      }
      return;
    }

    if (this.phase === 'LAUNCH') {
      this.launchElapsed += deltaSec;
      const p = Math.min(1, this.launchElapsed / 0.07);
      this.mesh.position.set(this.startPos.x, this.startPos.y + p * 0.55, this.startPos.z);
      this.mesh.rotation.x = -p * 0.35;
      this.shadowMesh.position.set(this.startPos.x, 0.04, this.startPos.z);
      if (p >= 1) {
        this.startPos.copy(this.mesh.position);
        this.phase = 'FLYING';
      }
      return;
    }

    if (this.phase === 'FLYING') {
      const dur = GAME_CONFIG.timers.hatFlightSeconds;
      this.flightElapsed += deltaSec;
      const t = Math.min(1, this.flightElapsed / dur);

      if (t >= 0.55 && !this.kickAnimTriggered) {
        this.kickAnimTriggered = true;
        this.toDino.triggerHatFootCatchAnim(0.55);
      }

      const footWorld = new THREE.Vector3();
      this.toDino.rig.root.updateMatrixWorld(true);
      this.toDino.rig.footCatchAnchor.getWorldPosition(footWorld);

      const gx = THREE.MathUtils.lerp(this.startPos.x, footWorld.x, t);
      const gz = THREE.MathUtils.lerp(this.startPos.z, footWorld.z, t);
      const baseY = THREE.MathUtils.lerp(this.startPos.y, Math.max(0.28, footWorld.y), t);
      const travelDist = Math.hypot(footWorld.x - this.startPos.x, footWorld.z - this.startPos.z);
      const peakLift = Math.min(6.4, 3.2 + travelDist * 0.14);
      const arcLift = Math.sin(Math.PI * t) * peakLift;

      this.mesh.position.set(gx, baseY + arcLift, gz);
      this.mesh.rotation.y = t * Math.PI * 5;
      this.mesh.rotation.z = Math.sin(t * Math.PI * 2) * 0.25;
      this.shadowMesh.position.set(gx, 0.04, gz);
      this.shadowMesh.scale.setScalar(Math.max(0.42, 1.05 - Math.sin(Math.PI * t) * 0.52));

      this.trailTimer -= deltaSec;
      if (this.trailTimer <= 0 && this.particles) {
        this.trailTimer = 0.028;
        this.particles.emitBurst(gx, baseY + arcLift, gz, 0xfef08a, 2, 1.2, -1.5, 0.28, 0.65);
      }

      if (t >= 1) {
        this.kickImpactPos.copy(footWorld);
        this.phase = 'BOUNCING';
        this.bounceElapsed = 0;
        this.shadowMesh.visible = false;
        audioSystem.playHatKick();
        this.particles?.emitBurst(
          footWorld.x,
          Math.max(0.3, footWorld.y),
          footWorld.z,
          0xfacc15,
          14,
          4.2,
          -6.0,
          0.36,
          0.85,
        );
      }
      return;
    }

    // BOUNCING from kicked paw up onto target head anchor
    const bDur = GAME_CONFIG.timers.hatBounceSeconds;
    this.bounceElapsed += deltaSec;
    const bt = Math.min(1, this.bounceElapsed / bDur);

    const headWorld = new THREE.Vector3();
    this.toDino.rig.root.updateMatrixWorld(true);
    this.toDino.rig.hatAnchor.getWorldPosition(headWorld);

    this.mesh.position.set(
      THREE.MathUtils.lerp(this.kickImpactPos.x, headWorld.x, bt),
      THREE.MathUtils.lerp(Math.max(0.28, this.kickImpactPos.y), headWorld.y, bt) +
        Math.sin(Math.PI * bt) * 1.18,
      THREE.MathUtils.lerp(this.kickImpactPos.z, headWorld.z, bt),
    );
    this.mesh.rotation.y = THREE.MathUtils.lerp(this.mesh.rotation.y, 0, bt);
    this.mesh.rotation.z = Math.sin(bt * Math.PI) * 0.2;
    this.mesh.rotation.x = 0;

    if (bt >= 1) {
      this.scene.remove(this.mesh);
      this.mesh.position.set(0, 0, 0);
      this.mesh.rotation.set(0, 0, 0);
      this.mesh.scale.setScalar(1);
      this.toDino.rig.hatAnchor.add(this.mesh);
      this.phase = 'ATTACHED';
      this.isInFlight = false;
      this.settleElapsed = 0.22;
      this.fromDino.hasHat = false;
      this.toDino.hasHat = true;
      this.particles?.emitBurst(headWorld.x, headWorld.y + 0.25, headWorld.z, 0xffffff, 10, 3.2, -3.5, 0.3, 0.7);
      this.onLandCallback?.();
      this.onLandCallback = undefined;
    }
  }

  dispose(): void {
    this.scene.remove(this.shadowMesh);
    this.scene.remove(this.mesh);
  }
}
