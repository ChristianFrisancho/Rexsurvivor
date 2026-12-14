import { MeshStandardMaterial } from 'three';
import { expect, it, vi } from 'vitest';
import type { InstrumentId } from '../../src/domain/musicStudioLogic';
import { AssetRegistry } from '../../src/engine3d/AssetRegistry';
import { DinoAnimator3D, type DinoAnimStateInput } from '../../src/engine3d/DinoAnimator3D';
import { DinoRigBuilder } from '../../src/engine3d/DinoRigBuilder';
import { InteractionMotion } from '../../src/engine3d/InteractionMotion';

it('gives each instrument a signature pose and yields to locomotion', () => {
  const assets = new AssetRegistry();
  vi.spyOn(assets, 'getPbrMaterial').mockReturnValue(new MeshStandardMaterial());
  const rig = new DinoRigBuilder(assets).build('VELOCIRAPTOR');
  const animator = new DinoAnimator3D(rig);
  const input: DinoAnimStateInput = {
    interaction: new InteractionMotion(),
    deltaSec: 1 / 60,
    timeSec: 0,
    dinoClass: 'VELOCIRAPTOR',
    strideSpeed: 0,
    isBursting: false,
    isCharging: false,
    isCarrying: false,
    isChanneling: false,
    harvestProgress: null,
    hatFlick: 0,
    hatLift: 0,
    yawVelocity: 0,
    worldX: 0,
    worldZ: 0,
    danceEnergy: 1,
    dancePhase: 0,
  };
  function settle(instrument: InstrumentId, phase: number): void {
    for (let i = 0; i < 30; i++) {
      animator.update({ ...input, danceInstrument: instrument, dancePhase: phase });
    }
  }

  settle('PIANO', 0);
  const pianoHeight = rig.pelvisGroup.position.y;
  expect(rig.armL.rotation.x).toBeCloseTo(rig.armR.rotation.x);
  settle('MARIMBA', 0);
  expect(rig.pelvisGroup.position.y).toBeGreaterThan(pianoHeight + 0.15);
  expect(rig.armL.rotation.x).toBeGreaterThan(rig.armR.rotation.x);
  settle('MARIMBA', Math.PI);
  expect(rig.armL.rotation.x).toBeLessThan(rig.armR.rotation.x);
  settle('GUITAR', 0);
  const fretArm = rig.armL.rotation.x;
  const strumArm = rig.armR.rotation.x;
  settle('GUITAR', Math.PI / 4);
  expect(rig.armL.rotation.x).toBeCloseTo(fretArm);
  expect(rig.armR.rotation.x).toBeGreaterThan(strumArm + 0.3);
  settle('SYNTH', Math.PI * 2);
  expect(rig.armL.rotation.x).toBeLessThan(rig.armR.rotation.x - 1.4);

  settle('PIANO', 0);
  const restingArm = rig.armL.rotation.x;
  animator.cueRhythm(true, 0);
  for (let i = 0; i < 4; i++) animator.update({ ...input, danceInstrument: 'PIANO' });
  expect(rig.armL.rotation.x).toBeLessThan(restingArm - 0.25);
  expect(rig.armR.rotation.x).toBeCloseTo(restingArm);

  input.heldLane = 0;
  settle('PIANO', 0);
  expect(rig.armL.rotation.x).toBeLessThan(restingArm - 0.4);
  expect(rig.armR.rotation.x).toBeCloseTo(restingArm);
  delete input.heldLane;
  settle('PIANO', 0);
  expect(rig.armL.rotation.x).toBeCloseTo(restingArm);

  animator.cueRhythm(false, 3);
  for (let i = 0; i < 12; i++) animator.update({ ...input, danceInstrument: 'PIANO' });
  expect(rig.pelvisGroup.position.y).toBeLessThan(pianoHeight - 0.13);
  settle('PIANO', 0);
  expect(rig.pelvisGroup.position.y).toBeCloseTo(pianoHeight, 2);

  input.strideSpeed = 1;
  settle('SYNTH', Math.PI * 2);
  expect(rig.armL.rotation.z).toBeCloseTo(0.08);
  expect(rig.armR.rotation.z).toBeCloseTo(-0.08);
});
