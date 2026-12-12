import * as THREE from 'three';
import type { DinoClass } from '../types/gameTypes';
import type { DinoRig } from './DinoRigBuilder';

export interface DinoAnimStateInput {
  deltaSec: number;
  timeSec: number;
  dinoClass: DinoClass;
  isMoving: boolean;
  isBursting: boolean;
  isCharging: boolean;
  isCarrying: boolean;
  isChanneling: boolean;
  yawVelocity: number;
  worldX: number;
  worldZ: number;
  onFootstep?: (x: number, z: number, heavy: boolean) => void;
}

type OneShotKind = 'NONE' | 'CHOP' | 'FLAME' | 'ROAR' | 'HAT_THROW' | 'HAT_KICK';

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

  constructor(rig: DinoRig, idSeed = 1) {
    this.rig = rig;
    this.idSeed = idSeed;
    this.blinkTimer = 1.8 + (idSeed % 3) * 0.7;
  }

  triggerChop(duration = 0.28): void {
    this.oneShot = 'CHOP';
    this.oneShotElapsed = 0;
    this.oneShotDuration = duration;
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

  triggerHatThrow(duration = 0.3): void {
    this.oneShot = 'HAT_THROW';
    this.oneShotElapsed = 0;
    this.oneShotDuration = duration;
  }

  triggerHatFootCatch(duration = 0.52): void {
    this.oneShot = 'HAT_KICK';
    this.oneShotElapsed = 0;
    this.oneShotDuration = duration;
  }

  update(input: DinoAnimStateInput): void {
    const dt = Math.min(0.05, Math.max(0.001, input.deltaSec));
    const lerpFast = Math.min(1, dt * 16);
    const lerpMed = Math.min(1, dt * 10);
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

      if (input.isChanneling) {
        chestPitch = -0.14;
        headPitch = -0.22;
        armLX = -0.85 + Math.sin(t * 9.0) * 0.12;
        armRX = -0.85 - Math.sin(t * 9.0) * 0.12;
      }
    }

    // Banking into turns
    const targetBank = THREE.MathUtils.clamp(-input.yawVelocity * 0.032, -0.26, 0.26);
    this.bankAngle = THREE.MathUtils.lerp(this.bankAngle, targetBank, lerpMed);
    this.rig.pelvisGroup.rotation.z = pelvisRoll + this.bankAngle;

    // 4. Layered dramatic one-shot overrides
    if (this.oneShot === 'HAT_KICK') {
      const p = THREE.MathUtils.clamp(this.oneShotElapsed / Math.max(0.01, this.oneShotDuration), 0, 1);
      // 0..0.38: plant left leg & cock right knee; 0.38..0.68: snap high juggle kick + look up; 0.68..1.0: celebratory settle!
      const kickPeak = Math.sin(Math.min(1, p / 0.72) * Math.PI);
      const snapKick = p < 0.38 ? p / 0.38 : Math.max(0, 1 - (p - 0.38) / 0.45);
      pelvisY = this.rig.pelvisRestY + kickPeak * 0.18;
      torsoPitch = -0.28 * kickPeak;
      pelvisRoll = -0.16 * kickPeak; // lean slightly left for balance

      // Planted left leg steady, right leg executes crisp soccer juggle kick!
      legLX = 0.16 * kickPeak;
      kneeLX = 0.24 * kickPeak;
      legRX = -1.25 * kickPeak; // swings thigh sharply forward (+Z)
      kneeRX = p < 0.35 ? 0.65 * (p / 0.35) : THREE.MathUtils.lerp(0.65, 0.04, Math.min(1, (p - 0.35) / 0.25)) * snapKick;
      ankleRX = -0.45 * kickPeak; // flick toes upward at hat!

      // Balance arms spread outward + head looks skyward tracking the bounced hat
      armLX = -0.45;
      armLZ = -0.55 * kickPeak;
      armRX = -0.45;
      armRZ = 0.55 * kickPeak;
      headPitch = -0.52 * kickPeak;
      jawOpen = 0.28 * kickPeak;
    } else if (this.oneShot === 'HAT_THROW') {
      const p = THREE.MathUtils.clamp(this.oneShotElapsed / Math.max(0.01, this.oneShotDuration), 0, 1);
      const flick = Math.sin(p * Math.PI);
      torsoPitch = -0.2 * flick;
      headPitch = -0.35 * flick;
      armRX = -1.15 * flick;
      armRZ = 0.22 * flick;
    } else if (this.oneShot === 'CHOP') {
      const p = THREE.MathUtils.clamp(this.oneShotElapsed / Math.max(0.01, this.oneShotDuration), 0, 1);
      const strike = Math.sin(p * Math.PI * 2);
      torsoPitch += 0.22;
      armRX = -0.75 + strike * 0.55;
      elbowRX = -0.45 + strike * 0.3;
      armLX = -0.68 - strike * 0.42;
      headPitch = 0.16;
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
