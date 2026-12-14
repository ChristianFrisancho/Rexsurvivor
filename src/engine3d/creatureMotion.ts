import type { DinoRig, PterodactylRig } from './MeshFactory';
import { Gait, response } from './locomotion';

export class MiniDinoMotion {
  private readonly gait = new Gait();

  private reachTime = 0;
  private carry = 0;

  reach(): void {
    this.reachTime = 0.36;
  }

  update(rig: DinoRig, dt: number, time: number, speed: number, carrying: boolean): void {
    this.reachTime = Math.max(0, this.reachTime - dt);
    const reach = Math.sin(Math.PI * this.reachTime / 0.36);
    this.carry += (Number(carrying) - this.carry) * response(14, dt);
    this.gait.advance(dt, speed, 16);
    const { stride, lift, weight, phase } = this.gait;
    const idle = 1 - weight;
    rig.legL.rotation.x = stride * 0.72;
    rig.legR.rotation.x = -stride * 0.72;
    rig.kneeL.rotation.x = 0.08 + Math.max(0, -stride) * 0.5;
    rig.kneeR.rotation.x = 0.08 + Math.max(0, stride) * 0.5;
    rig.pelvisGroup.position.y = rig.pelvisRestY + lift * 0.09 + idle * Math.sin(time * 4) * 0.03;
    const swing = stride * 0.42 * (1 - this.carry);
    rig.armL.rotation.x = -this.carry * 0.65 - swing - reach * 0.6;
    rig.armR.rotation.x = -this.carry * 0.65 + swing - reach * 0.6;
    rig.elbowL.rotation.x = rig.elbowR.rotation.x = -this.carry * 0.35;
    rig.pelvisGroup.rotation.z = this.gait.sway * 0.055;
    rig.torsoGroup.rotation.x = 0.12 + weight * 0.1 + reach * 0.28;
    rig.headGroup.rotation.x = lift * 0.08 + idle * Math.sin(time * 2.8) * 0.05 + reach * 0.2;
    rig.tail1.rotation.y = stride * 0.22 + idle * Math.sin(time * 2.5) * 0.16;
    rig.tail2.rotation.y = Math.sin(phase - 0.75) * weight * 0.24;
    rig.tail3.rotation.y = Math.sin(phase - 1.5) * weight * 0.27;
  }
}

export class FlightMotion {
  private dive = 0;

  constructor(private phase: number) {}

  update(rig: PterodactylRig, dt: number, diving: boolean): void {
    this.dive += (Number(diving) - this.dive) * response(13, dt);
    this.phase += dt * (11 + 4 * this.dive);
    const beat = Math.sin(this.phase);
    const flap = beat * (0.52 - this.dive * 0.28);
    const tip = Math.sin(this.phase - 0.85) * 0.39 + this.dive * 0.26;
    rig.wingL.rotation.z = flap;
    rig.wingR.rotation.z = -flap;
    if (rig.outerWingL && rig.outerWingR) {
      rig.outerWingL.rotation.z = tip;
      rig.outerWingR.rotation.z = -tip;
    }
    rig.bodyGroup.position.y = Math.sin(this.phase - 1) * 0.075;
    rig.bodyGroup.rotation.x = this.dive * 0.44 + beat * 0.04;
    if (rig.jawGroup) rig.jawGroup.rotation.x = 0.08 + this.dive * 0.44;
  }
}
