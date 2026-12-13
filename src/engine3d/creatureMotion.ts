import type { DinoRig, PterodactylRig } from './MeshFactory';
import { Gait, response } from './locomotion';

export class MiniDinoMotion {
  private readonly gait = new Gait();

  update(rig: DinoRig, dt: number, time: number, moving: boolean): void {
    this.gait.advance(dt, moving ? 1 : 0, 16);
    const { stride, lift, weight, phase } = this.gait;
    const idle = 1 - weight;
    rig.legL.rotation.x = stride * 0.72;
    rig.legR.rotation.x = -stride * 0.72;
    rig.kneeL.rotation.x = 0.08 + Math.max(0, -stride) * 0.5;
    rig.kneeR.rotation.x = 0.08 + Math.max(0, stride) * 0.5;
    rig.pelvisGroup.position.y = rig.pelvisRestY + lift * 0.09 + idle * Math.sin(time * 4) * 0.03;
    rig.headGroup.rotation.x = lift * 0.08 + idle * Math.sin(time * 2.8) * 0.05;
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
