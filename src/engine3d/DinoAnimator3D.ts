import * as THREE from 'three';
import type { DinoClass, IngredientType } from '../types/gameTypes';
import { chopStroke, sampleChop } from './chopMotion';
import type { InteractionMotion } from './InteractionMotion';
import type { DinoRig } from './DinoRigBuilder';

export interface DinoAnimStateInput {
  interaction: InteractionMotion;
  deltaSec: number;
  timeSec: number;
  dinoClass: DinoClass;
  isMoving: boolean;
  isBursting: boolean;
  isCharging: boolean;
  isCarrying: boolean;
  isChanneling: boolean;
  harvestProgress: number | null;
  hatFlick: number;
  hatLift: number;
  yawVelocity: number;
  worldX: number;
  worldZ: number;
  danceEnergy?: number;
  dancePhase?: number;
  onFootstep?: (x: number, z: number, heavy: boolean) => void;
}

type OneShotKind = 'NONE' | 'CHOP' | 'FLAME' | 'ROAR';

export class DinoAnimator3D {
  private readonly rig: DinoRig;
  private readonly idSeed: number;

  private walkPhase = 0;
  private lastStepSign = 1;
  private bankAngle = 0;

  private blinkTimer = 2.6;
  private blinkDur = 0;

  private oneShot: OneShotKind = 'NONE';
  private oneShotElapsed = 0;
  private oneShotDuration = 0;
  private chopType: IngredientType = 'CHILI';

  constructor(rig: DinoRig, idSeed = 1) {
    this.rig = rig;
    this.idSeed = idSeed;
    this.blinkTimer = 1.8 + (idSeed % 3) * 0.7;
  }

  triggerChop(type: IngredientType): void {
    this.chopType = type;
    this.oneShot = 'CHOP';
    this.oneShotElapsed = 0;
    this.oneShotDuration = chopStroke(type).seconds;
  }

  triggerFlame(duration = 0.55): void {
    this.oneShot = 'FLAME';
    this.oneShotElapsed = 0;
    this.oneShotDuration = duration;
  }

  triggerRoar(duration = 0.65): void {
    this.oneShot = 'ROAR';
    this.oneShotElapsed = 0;
    this.oneShotDuration = duration;
  }

  update(input: DinoAnimStateInput): void {
    const dt = Math.min(0.05, Math.max(0.001, input.deltaSec));
    const lerpFast = 1 - Math.exp(-20 * dt);
    const lerpMed = 1 - Math.exp(-11 * dt);
    const isTri = input.dinoClass === 'TRICERATOPS';

    // 1. Automatic eye blinking
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.blinkDur = 0.14;
      this.blinkTimer = 2.2 + Math.random() * 2.4;
    }
    let lidScaleY = 0.16;
    if (this.blinkDur > 0) {
      this.blinkDur = Math.max(0, this.blinkDur - dt);
      const bt = 1 - Math.abs((this.blinkDur / 0.14) * 2 - 1);
      lidScaleY = THREE.MathUtils.lerp(0.16, 1.15, bt);
    }
    this.rig.eyelidL.scale.y = lidScaleY;
    this.rig.eyelidR.scale.y = lidScaleY;

    // 2. Advance active one-shot layer
    if (this.oneShot !== 'NONE') {
      this.oneShotElapsed += dt;
      if (this.oneShotElapsed >= this.oneShotDuration) {
        this.oneShot = 'NONE';
      }
    }

    // Target pose accumulators
    let pelvisY = this.rig.pelvisRestY;
    let pelvisRoll = 0;
    let torsoPitch = isTri ? 0.08 : 0.14;
    let chestPitch = 0;
    let chestScaleY = 1.0 + Math.sin(input.timeSec * 3.1 + this.idSeed) * 0.025;
    let neckPitch = 0;
    let headPitch = 0;
    let headYaw = 0;
    let jawOpen = 0.04;

    let legLX = 0;
    let kneeLX = 0.08;
    let ankleLX = -0.05;
    let legRX = 0;
    let kneeRX = 0.08;
    let ankleRX = -0.05;

    let armLX = input.isCarrying ? -0.62 : 0.05;
    let armLZ = input.isCarrying ? -0.18 : 0.08;
    let elbowLX = input.isCarrying ? -0.35 : 0.0;
    let armRX = input.isCarrying ? -0.62 : 0.05;
    let armRZ = input.isCarrying ? 0.18 : -0.08;
    let elbowRX = input.isCarrying ? -0.35 : 0.0;

    let tail1Y = 0;
    let tail2Y = 0;
    let tail3Y = 0;
    let tail1X = 0;

    // 3. Locomotion vs Idle base pose
    if (input.isMoving) {
      const rate = input.isBursting ? (isTri ? 18 : 25) : isTri ? 11.5 : 14.5;
      this.walkPhase += dt * rate;
      const s = Math.sin(this.walkPhase);
      const c = Math.cos(this.walkPhase);

      // Footfall dust puff hook
      const curSign = s >= 0 ? 1 : -1;
      if (curSign !== this.lastStepSign) {
        this.lastStepSign = curSign;
        input.onFootstep?.(input.worldX, input.worldZ, isTri || input.isCharging);
      }

      const amp = input.isBursting ? 0.85 : isTri ? 0.56 : 0.72;
      // Three-joint leg stride (-X swings leg forward, +X bends knee back)
      legLX = s * amp;
      legRX = -s * amp;

      kneeLX = Math.max(0.05, -s * 0.52 + c * 0.25 + 0.18);
      kneeRX = Math.max(0.05, s * 0.52 - c * 0.25 + 0.18);

      ankleLX = THREE.MathUtils.clamp(s * 0.28 - 0.08, -0.4, 0.25);
      ankleRX = THREE.MathUtils.clamp(-s * 0.28 - 0.08, -0.4, 0.25);

      pelvisY = this.rig.pelvisRestY + Math.abs(s) * (isTri ? 0.065 : 0.105);
      pelvisRoll = c * 0.08;
      torsoPitch += input.isBursting ? 0.26 : 0.14;
      neckPitch -= input.isBursting ? 0.18 : 0.08;

      if (!input.isCarrying) {
        armLX = -s * 0.42 - 0.12;
        armRX = s * 0.42 - 0.12;
      }

      // S-curve tail counterbalance
      tail1Y = Math.sin(this.walkPhase * 0.9) * 0.22;
      tail2Y = Math.sin(this.walkPhase * 0.9 - 0.85) * 0.26;
      tail3Y = Math.sin(this.walkPhase * 0.9 - 1.7) * 0.3;

      if (input.isCharging) {
        headPitch = 0.44;
        neckPitch = 0.18;
        jawOpen = 0.38;
      }
    } else {
      const t = input.timeSec + this.idSeed * 1.1;
      pelvisY = this.rig.pelvisRestY + Math.sin(t * 2.8) * 0.022;
      headYaw = Math.sin(t * 1.1) * 0.12;
      headPitch = Math.sin(t * 2.1) * 0.045;
      tail1Y = Math.sin(t * 2.0) * 0.14;
      tail2Y = Math.sin(t * 2.0 - 0.8) * 0.18;
      tail3Y = Math.sin(t * 2.0 - 1.6) * 0.22;

      if (input.harvestProgress !== null) {
        const reach = Math.sin(Math.PI * input.harvestProgress);
        const pull = Math.sin(Math.PI * 4 * input.harvestProgress) * reach;
        pelvisY -= reach * 0.16;
        chestPitch = 0.32 * reach;
        headPitch = 0.24 * reach;
        armLX = -1.2 * reach + pull * 0.4;
        armRX = -1.2 * reach - pull * 0.4;
        tail1X = -0.24 * reach;
      } else if (input.isChanneling) {
        chestPitch = -0.14;
        headPitch = -0.22;
        armLX = -0.85 + Math.sin(t * 9.0) * 0.12;
        armRX = -0.85 - Math.sin(t * 9.0) * 0.12;
      } else if ((input.danceEnergy ?? 0) > 0.02) {
        const e = Math.min(1, input.danceEnergy ?? 0);
        const dp = (input.dancePhase ?? input.timeSec * 5.2) + this.idSeed * 0.85;
        const bounce = Math.abs(Math.sin(dp * 2.0));
        const sway = Math.sin(dp);
        pelvisY = this.rig.pelvisRestY + bounce * 0.16 * e;
        pelvisRoll = sway * 0.22 * e;
        torsoPitch += (-0.08 + Math.cos(dp * 2.0) * 0.14) * e;
        chestPitch = Math.sin(dp * 2.0) * 0.12 * e;
        headPitch = Math.sin(dp * 2.0 + 0.4) * 0.24 * e;
        headYaw = sway * 0.34 * e;
        jawOpen = 0.08 + bounce * 0.32 * e;
        armLX = -0.92 * e + Math.sin(dp * 2.0) * 0.55 * e;
        armRX = -0.92 * e - Math.sin(dp * 2.0) * 0.55 * e;
        armLZ = -0.45 * e * (0.5 + 0.5 * sway);
        armRZ = 0.45 * e * (0.5 - 0.5 * sway);
        elbowLX = -0.45 * e;
        elbowRX = -0.45 * e;
        kneeLX = 0.08 + bounce * 0.26 * e;
        kneeRX = 0.08 + (1 - bounce) * 0.26 * e;
        tail1Y = sway * 0.36 * e;
        tail2Y = Math.sin(dp - 0.7) * 0.44 * e;
        tail3Y = Math.sin(dp - 1.4) * 0.5 * e;
      }
    }

    // Additive reach layer; the hat and special moves take priority.
    const action = input.interaction;
    const free = this.oneShot === 'NONE' && !input.hatFlick && !input.hatLift;
    const twist = free ? action.twist : 0;
    if (free) {
      pelvisY -= action.crouch;
      torsoPitch += action.lean;
      headPitch += action.lean * 0.45;
      armLX -= action.reach * 0.7 + twist;
      armRX -= action.reach * 0.7 - twist;
      elbowLX += action.recoil;
      elbowRX += action.recoil;
      kneeLX += action.crouch * 1.8;
      kneeRX += action.crouch * 1.8;
      legLX -= action.crouch;
      legRX -= action.crouch;
      tail1X -= action.lean * 0.6;
    }
    this.rig.chestGroup.rotation.y = THREE.MathUtils.lerp(
      this.rig.chestGroup.rotation.y, twist, lerpFast,
    );

    // Banking into turns
    const targetBank = THREE.MathUtils.clamp(-input.yawVelocity * 0.032, -0.26, 0.26);
    this.bankAngle = THREE.MathUtils.lerp(this.bankAngle, targetBank, lerpMed);

    // 4. Layered dramatic one-shot overrides
    if (input.hatLift > 0) {
      const lift = input.hatLift;
      pelvisRoll -= 0.2 * lift;
      torsoPitch -= 0.28 * lift;
      legRX = -1.52 * lift;
      kneeRX = 0.55 * Math.sin(Math.PI * lift);
      ankleRX = 0.52 * lift;
      armLZ -= 0.52 * lift;
      armRZ += 0.52 * lift;
      headPitch = 0.34 * Math.sin(Math.PI * lift) - 0.42 * lift ** 3;
      tail1X = -0.22 * lift;
    } else if (input.hatFlick !== 0) {
      torsoPitch += 0.23 * input.hatFlick;
      neckPitch += 0.26 * input.hatFlick;
      headPitch += 0.48 * input.hatFlick;
      pelvisY -= 0.095 * input.hatFlick;
      tail1X -= 0.24 * input.hatFlick;
    } else if (this.oneShot === 'CHOP') {
      const p = THREE.MathUtils.clamp(this.oneShotElapsed / Math.max(0.01, this.oneShotDuration), 0, 1);
      const stroke = sampleChop(this.chopType, p);
      torsoPitch += 0.12 + stroke.swing * 0.26;
      pelvisY -= stroke.impact * 0.11;
      armRX = -1.02 + stroke.swing * 0.95;
      elbowRX = -0.48 + stroke.swing * 0.4;
      armRZ += stroke.sweep;
      armLX = -0.86 + stroke.support;
      headPitch = 0.20 + stroke.impact * 0.16;
      headYaw = -stroke.sweep * 0.55;
      tail1X = -stroke.swing * 0.2;
    } else if (this.oneShot === 'FLAME') {
      const p = THREE.MathUtils.clamp(this.oneShotElapsed / Math.max(0.01, this.oneShotDuration), 0, 1);
      if (p < 0.25) {
        const rear = p / 0.25;
        torsoPitch = -0.22 * rear;
        headPitch = -0.26 * rear;
        jawOpen = 0.18 * rear;
      } else {
        const blast = 1 - Math.max(0, (p - 0.7) / 0.3);
        torsoPitch = 0.34 * blast;
        neckPitch = -0.18 * blast;
        headPitch = -0.08 * blast;
        jawOpen = 0.72 * blast;
        armLZ = -0.4 * blast;
        armRZ = 0.4 * blast;
        tail1X = 0.18 * blast;
      }
    } else if (this.oneShot === 'ROAR') {
      const p = THREE.MathUtils.clamp(this.oneShotElapsed / Math.max(0.01, this.oneShotDuration), 0, 1);
      const surge = Math.sin(p * Math.PI);
      pelvisY = this.rig.pelvisRestY + surge * 0.26;
      torsoPitch = -0.24 * surge;
      headPitch = -0.46 * surge;
      jawOpen = 0.65 * surge;
      armLX = -0.6 * surge;
      armLZ = -0.65 * surge;
      armRX = -0.6 * surge;
      armRZ = 0.65 * surge;
    }

    // 5. Apply smooth damped transforms to skeletal joints
    this.rig.pelvisGroup.rotation.z = THREE.MathUtils.lerp(
      this.rig.pelvisGroup.rotation.z, pelvisRoll + this.bankAngle, lerpFast,
    );
    this.rig.pelvisGroup.position.y = THREE.MathUtils.lerp(this.rig.pelvisGroup.position.y, pelvisY, lerpFast);
    this.rig.torsoGroup.rotation.x = THREE.MathUtils.lerp(this.rig.torsoGroup.rotation.x, torsoPitch, lerpFast);
    this.rig.chestGroup.rotation.x = THREE.MathUtils.lerp(this.rig.chestGroup.rotation.x, chestPitch, lerpFast);
    this.rig.chestGroup.scale.y = chestScaleY;

    this.rig.neckGroup.rotation.x = THREE.MathUtils.lerp(this.rig.neckGroup.rotation.x, neckPitch, lerpFast);
    this.rig.headGroup.rotation.x = THREE.MathUtils.lerp(this.rig.headGroup.rotation.x, headPitch, lerpFast);
    this.rig.headGroup.rotation.y = THREE.MathUtils.lerp(this.rig.headGroup.rotation.y, headYaw, lerpMed);
    this.rig.jawGroup.rotation.x = THREE.MathUtils.lerp(this.rig.jawGroup.rotation.x, jawOpen, lerpFast);

    this.rig.legL.rotation.x = THREE.MathUtils.lerp(this.rig.legL.rotation.x, legLX, lerpFast);
    this.rig.kneeL.rotation.x = THREE.MathUtils.lerp(this.rig.kneeL.rotation.x, kneeLX, lerpFast);
    this.rig.ankleL.rotation.x = THREE.MathUtils.lerp(this.rig.ankleL.rotation.x, ankleLX, lerpFast);

    this.rig.legR.rotation.x = THREE.MathUtils.lerp(this.rig.legR.rotation.x, legRX, lerpFast);
    this.rig.kneeR.rotation.x = THREE.MathUtils.lerp(this.rig.kneeR.rotation.x, kneeRX, lerpFast);
    this.rig.ankleR.rotation.x = THREE.MathUtils.lerp(this.rig.ankleR.rotation.x, ankleRX, lerpFast);

    this.rig.armL.rotation.x = THREE.MathUtils.lerp(this.rig.armL.rotation.x, armLX, lerpFast);
    this.rig.armL.rotation.z = THREE.MathUtils.lerp(this.rig.armL.rotation.z, armLZ, lerpFast);
    this.rig.elbowL.rotation.x = THREE.MathUtils.lerp(this.rig.elbowL.rotation.x, elbowLX, lerpFast);

    this.rig.armR.rotation.x = THREE.MathUtils.lerp(this.rig.armR.rotation.x, armRX, lerpFast);
    this.rig.armR.rotation.z = THREE.MathUtils.lerp(this.rig.armR.rotation.z, armRZ, lerpFast);
    this.rig.elbowR.rotation.x = THREE.MathUtils.lerp(this.rig.elbowR.rotation.x, elbowRX, lerpFast);

    this.rig.tail1.rotation.y = THREE.MathUtils.lerp(this.rig.tail1.rotation.y, tail1Y, lerpMed);
    this.rig.tail1.rotation.x = THREE.MathUtils.lerp(this.rig.tail1.rotation.x, tail1X, lerpMed);
    this.rig.tail2.rotation.y = THREE.MathUtils.lerp(this.rig.tail2.rotation.y, tail2Y, lerpMed);
    this.rig.tail3.rotation.y = THREE.MathUtils.lerp(this.rig.tail3.rotation.y, tail3Y, lerpMed);
  }
}
