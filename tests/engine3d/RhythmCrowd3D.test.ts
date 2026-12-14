import { InstancedMesh, Matrix4, Scene, Vector3 } from 'three';
import { expect, it, vi } from 'vitest';
import { RhythmCrowd3D } from '../../src/engine3d/RhythmCrowd3D';

const CENTER_X = 640.8;
const CENTER_Z = -5.25;

function batch(crowd: RhythmCrowd3D, name: string): InstancedMesh {
  const mesh = crowd.group.getObjectByName(name);
  if (!(mesh instanceof InstancedMesh)) throw new Error(`Missing crowd batch: ${name}`);
  return mesh;
}

function seatMatrix(mesh: InstancedMesh, index = 0): Matrix4 {
  const matrix = new Matrix4();
  mesh.getMatrixAt(index, matrix);
  return matrix;
}

it('places three ascending 3D stands behind the concert and releases their resources', () => {
  const scene = new Scene();
  const crowd = new RhythmCrowd3D(CENTER_X, CENTER_Z);
  scene.add(crowd.group);
  scene.updateMatrixWorld(true);

  const bodies = batch(crowd, 'Spectator bodies');
  const disposeMesh = vi.fn();
  const disposeGeometry = vi.fn();
  bodies.addEventListener('dispose', disposeMesh);
  bodies.geometry.addEventListener('dispose', disposeGeometry);
  expect(bodies.count).toBe(28);
  expect(bodies.geometry.getAttribute('position').count).toBeGreaterThan(100);
  const firstInRow = [0, 9, 19].map((seat) => new Vector3()
    .setFromMatrixPosition(seatMatrix(bodies, seat)).applyMatrix4(crowd.group.matrixWorld));
  expect(firstInRow[0].z).toBeCloseTo(-9.35);
  expect(firstInRow[2].z).toBeLessThan(-12);
  expect(firstInRow[2].y).toBeGreaterThan(firstInRow[1].y);
  expect(firstInRow[1].y).toBeGreaterThan(firstInRow[0].y);

  crowd.dispose();
  crowd.dispose();
  expect(scene.children).not.toContain(crowd.group);
  expect(disposeMesh).toHaveBeenCalledTimes(1);
  expect(disposeGeometry).toHaveBeenCalledTimes(1);
});

it('jumps and waves on cheers and opens mouths again after a repeated gasp', () => {
  const crowd = new RhythmCrowd3D(CENTER_X, CENTER_Z);
  const bodies = batch(crowd, 'Spectator bodies');
  const arms = batch(crowd, 'Spectator arms');
  const mouths = batch(crowd, 'Spectator mouths');
  const rest = seatMatrix(bodies);
  const time = Math.PI / 26;

  try {
    crowd.update(0, time);
    const idleHeight = new Vector3().setFromMatrixPosition(seatMatrix(bodies)).y;
    const idleArm = seatMatrix(arms);
    const mouthHeight = () => new Vector3().setFromMatrixScale(seatMatrix(mouths)).y;
    const idleMouth = mouthHeight();

    crowd.react('cheer');
    crowd.update(0.1, time);
    expect(new Vector3().setFromMatrixPosition(seatMatrix(bodies)).y).toBeGreaterThan(idleHeight + 0.25);
    expect(seatMatrix(arms).equals(idleArm)).toBe(false);

    crowd.react('gasp');
    crowd.update(0.15, time + 0.15);
    expect(new Vector3().setFromMatrixPosition(seatMatrix(bodies)).z).toBeLessThan(-4.2);
    expect(mouthHeight()).toBeGreaterThan(idleMouth + 0.1);
    crowd.update(0.4, time + 0.55);
    const closingMouth = mouthHeight();
    crowd.react('gasp');
    crowd.update(0.08, time + 0.63);
    expect(mouthHeight()).toBeGreaterThan(closingMouth + 0.1);

    crowd.reset();
    expect(seatMatrix(bodies).equals(rest)).toBe(true);
    expect(mouthHeight()).toBeCloseTo(idleMouth);
  } finally {
    crowd.dispose();
  }
});
