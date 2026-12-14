import * as THREE from 'three';
import type { InstrumentId } from '../domain/musicStudioLogic';
import { oval, softBox } from './organicGeometry';

export const INSTRUMENT_ACCENTS: Record<InstrumentId, number> = {
  PIANO: 0xf5c470,
  MARIMBA: 0xfb923c,
  GUITAR: 0xf43f7e,
  SYNTH: 0x22d3ee,
};

export function buildStageInstruments(
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[],
): Record<InstrumentId, THREE.Group> {
  const box = softBox(1, 1, 1, 0.08);
  const rounded = oval(1, 1, 1, 24);
  const tube = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);
  geometries.push(box, rounded, tube);

  function material(color: number, glow = 0): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({
      color, roughness: 0.46, emissive: color, emissiveIntensity: glow,
    });
    materials.push(mat);
    return mat;
  }

  function part(
    group: THREE.Group,
    mat: THREE.Material,
    size: [number, number, number],
    position: [number, number, number],
    geo: THREE.BufferGeometry = box,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.scale.set(...size);
    mesh.position.set(...position);
    group.add(mesh);
    return mesh;
  }

  const dark = material(0x161625);
  const ivory = material(0xfff2d1, 0.13);
  const brass = material(INSTRUMENT_ACCENTS.PIANO, 0.13);
  const wood = material(0x623422);
  const tonewood = material(0xfa934a, 0.17);
  const rosewood = material(0xbe5729, 0.14);
  const red = material(INSTRUMENT_ACCENTS.GUITAR, 0.18);
  const purple = material(0x682dda, 0.25);
  const teal = material(INSTRUMENT_ACCENTS.SYNTH, 0.48);

  function keyboard(group: THREE.Group, count: number, y: number, z: number): void {
    const keySpacing = 0.22;
    for (let key = 0; key < count; key++) {
      const x = (key - (count - 1) / 2) * keySpacing;
      part(group, ivory, [0.202, 0.08, 0.51], [x, y, z]);
      if (key < count - 1 && key % 7 !== 2 && key % 7 !== 6) {
        part(group, dark, [0.12, 0.09, 0.29], [x + keySpacing * 0.5, y + 0.05, z - 0.1]);
      }
    }
  }

  const piano = new THREE.Group();
  part(piano, dark, [3.1, 0.36, 1.12], [0, -0.1, 0]);
  part(piano, brass, [2.96, 0.07, 0.08], [0, 0.02, -0.52]);
  part(piano, dark, [2.96, 0.08, 0.3], [0, 0.11, 0.38]);
  keyboard(piano, 13, 0.12, -0.13);

  const marimba = new THREE.Group();
  part(marimba, wood, [3.1, 0.18, 0.96], [0, -0.04, 0]);
  for (let i = 0; i < 12; i++) {
    const x = (i - 5.5) * 0.25;
    const length = 1.45 - i * 0.072;
    const resonatorHeight = 0.47 - i * 0.023;
    part(marimba, i % 2 === 0 ? tonewood : rosewood, [0.215, 0.14, length], [x, 0.1, 0]);
    part(marimba, brass, [0.155, resonatorHeight, 0.155], [x, -resonatorHeight / 2, 0.22], tube);
  }

  const guitar = new THREE.Group();
  const guitarBody = new THREE.Group();
  guitarBody.rotation.z = -0.53;
  guitarBody.rotation.x = -0.18;
  guitarBody.position.set(-0.61, -1.15, -0.02);
  guitar.add(guitarBody);
  part(guitarBody, red, [1.39, 1.38, 0.44], [0, 0.69, 0], rounded);
  part(guitarBody, red, [1.07, 0.97, 0.4], [0, 1.26, 0], rounded);
  part(guitarBody, dark, [0.44, 0.44, 0.085], [0, 1.19, 0.19], tube).rotation.x = Math.PI / 2;
  part(guitarBody, wood, [0.26, 1.62, 0.17], [0, 2.04, 0.07]);
  part(guitarBody, red, [0.43, 0.55, 0.22], [0, 2.99, 0.07]);
  part(guitarBody, dark, [0.54, 0.13, 0.11], [0, 0.68, 0.22]);
  for (let i = 0; i < 6; i++) {
    const x = (i - 2.5) * 0.034;
    part(guitarBody, ivory, [0.013, 2.5, 0.013], [x, 1.93, 0.26]);
    part(guitarBody, brass, [0.27, 0.028, 0.042], [0, 1.39 + i * 0.22, 0.163]);
    part(guitarBody, brass, [0.125, 0.075, 0.1], [Math.sign(x) * 0.24, 2.81 + (i % 3) * 0.16, 0.08]);
  }

  const synth = new THREE.Group();
  const synthPanel = new THREE.Group();
  synthPanel.rotation.y = Math.PI;
  synth.add(synthPanel);
  part(synthPanel, purple, [2.9, 0.32, 1.53], [0, 0, 0]);
  part(synthPanel, dark, [2.75, 0.06, 1.37], [0, 0.17, 0]);
  keyboard(synthPanel, 12, 0.23, 0.39);
  part(synthPanel, teal, [0.92, 0.06, 0.28], [0.71, 0.23, -0.35]);
  for (let i = 0; i < 8; i++) {
    const x = -1.03 + (i % 4) * 0.27;
    const z = -0.5 + Math.floor(i / 4) * 0.25;
    part(synthPanel, i % 2 === 0 ? teal : red, [0.19, 0.065, 0.18], [x, 0.229, z]);
  }

  return { PIANO: piano, MARIMBA: marimba, GUITAR: guitar, SYNTH: synth };
}
