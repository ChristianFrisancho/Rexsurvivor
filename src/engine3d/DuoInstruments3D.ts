import { CylinderGeometry, Group, Mesh, MeshStandardMaterial, SphereGeometry, type BufferGeometry, type Material, type Object3D } from 'three';
import type { InstrumentId } from '../domain/musicStudioLogic';
import { buildStageInstruments } from './stageInstruments';

const FIT = {
  PIANO: { size: 0.52, y: 0.04, z: -0.16, tilt: -0.15 },
  MARIMBA: { size: 0.52, y: -0.06, z: -0.10, tilt: -0.19 },
  GUITAR: { size: 0.52, y: 0.04, z: -0.15, tilt: 0 },
  SYNTH: { size: 0.53, y: 0.04, z: -0.13, tilt: -0.24 },
} as const;

interface InstrumentRig {
  mount: Group;
  models: Record<InstrumentId, Group>;
  mallets: readonly [Group, Group];
  current: InstrumentId;
  pulse: number;
}

export class DuoInstruments3D {
  private readonly rigs: readonly [InstrumentRig, InstrumentRig];

  constructor(geometries: BufferGeometry[], materials: Material[]) {
    const models = buildStageInstruments(geometries, materials);
    const second = {
      PIANO: models.PIANO.clone(),
      MARIMBA: models.MARIMBA.clone(),
      GUITAR: models.GUITAR.clone(),
      SYNTH: models.SYNTH.clone(),
    };
    this.rigs = [this.createRig(models, 'PIANO', 1), this.createRig(second, 'MARIMBA', 2)];
    const shaft = new CylinderGeometry(0.021, 0.021, 0.33, 8);
    const tip = new SphereGeometry(0.067, 10, 8);
    const wood = new MeshStandardMaterial({ color: 0xffe2a4 });
    const rubber = new MeshStandardMaterial({ color: 0x76fff0, emissive: 0x2d8c91, emissiveIntensity: 0.28 });
    geometries.push(shaft, tip);
    materials.push(wood, rubber);
    for (const rig of this.rigs) {
      for (const [index, mallet] of rig.mallets.entries()) {
        mallet.position.set(index === 0 ? 0.04 : -0.04, -0.045, 0.22);
        const stem = new Mesh(shaft, wood);
        stem.rotation.x = Math.PI / 2;
        stem.position.z = 0.12;
        const head = new Mesh(tip, rubber);
        head.position.z = 0.29;
        mallet.add(stem, head);
      }
    }
  }

  equip(id: 1 | 2, anchor: Object3D, instrument: InstrumentId, arms?: readonly [Object3D, Object3D]): void {
    const rig = this.rigs[id === 1 ? 0 : 1];
    if (rig.mount.parent !== anchor) anchor.add(rig.mount);
    if (arms) {
      for (const [index, mallet] of rig.mallets.entries()) {
        if (mallet.parent !== arms[index]) arms[index].add(mallet);
        mallet.visible = instrument === 'MARIMBA';
      }
    }
    if (rig.current === instrument) return;
    rig.models[rig.current].visible = false;
    rig.current = instrument;
    rig.models[instrument].visible = true;
    rig.pulse = 0;
  }

  strike(id: 1 | 2): void {
    this.rigs[id === 1 ? 0 : 1].pulse = 1;
  }

  update(dt: number): void {
    for (const rig of this.rigs) {
      const model = rig.models[rig.current];
      const fit = FIT[rig.current];
      model.rotation.x = fit.tilt - rig.pulse * 0.12;
      model.position.y = fit.y - rig.pulse * 0.045;
      rig.pulse *= Math.exp(-dt * 14);
    }
  }

  dispose(): void {
    for (const { mount, mallets } of this.rigs) {
      mount.removeFromParent();
      for (const mallet of mallets) mallet.removeFromParent();
    }
  }

  private createRig(models: Record<InstrumentId, Group>, current: InstrumentId, id: number): InstrumentRig {
    const mount = new Group();
    mount.name = `Dino ${id} instrument`;
    for (const key of Object.keys(models) as InstrumentId[]) {
      const fit = FIT[key];
      const model = models[key];
      model.name = key;
      model.visible = key === current;
      model.position.set(0, fit.y, fit.z);
      model.rotation.x = fit.tilt;
      model.scale.setScalar(fit.size);
      mount.add(model);
    }
    return { mount, models, mallets: [new Group(), new Group()], current, pulse: 0 };
  }
}
