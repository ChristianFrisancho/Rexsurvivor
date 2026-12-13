import { Scene } from 'three';
import { expect, it } from 'vitest';
import { CameraMotion } from '../../src/engine3d/cameraMotion';
import { BranchSpring } from '../../src/engine3d/FoliageMotion';
import { ParticlePool } from '../../src/engine3d/ParticlePool';

it.each([24, 60, 120])('blends camera presets without jumps at %i fps', (fps) => {
  const camera = new CameraMotion();
  const dt = 1 / fps;
  for (let i = 0; i < fps / 4; i++) {
    const previous = camera.h;
    camera.update('CLOSE', false, dt);
    expect(camera.h).toBeLessThan(previous);
    expect(camera.h).toBeGreaterThan(5.4);
  }
  expect(camera.h).toBeCloseTo(5.4 + 4.4 * Math.exp(-2.25), 8);
  expect(camera.fov).toBeCloseTo(50 - 2 * Math.exp(-2.25), 8);
  camera.reset(true);
  expect(camera.back).toBe(16.5);
  camera.update('TACTICAL', true, dt);
  expect(camera.back).toBeGreaterThan(16.5);
  expect(camera.back).toBeLessThan(18);
});

it('keeps wind response independent of the frame interval', () => {
  const walkers = [{ x: -1, z: 0.4 }];
  const reference = new BranchSpring(0, 0);
  reference.update(0.25, walkers);
  reference.update(0.25, []);
  for (const fps of [24, 60, 120]) {
    const spring = new BranchSpring(0, 0);
    for (let i = 0; i < fps / 2; i++) {
      spring.update(1 / fps, i < fps / 4 ? walkers : []);
    }
    expect(spring.x).toBeCloseTo(reference.x, 8);
    expect(spring.z).toBeCloseTo(reference.z, 8);
  }
});

it('draws only live particles, including after the pool wraps', () => {
  const pool = new ParticlePool(new Scene(), 4);
  expect(pool.mesh.count).toBe(0);
  pool.emitBurst(0, 1, 0, 0xff0000, 3, 1, -1, 0.1);
  pool.emitBurst(0, 1, 0, 0x00ff00, 2, 1, -1, 1);
  pool.update(0.01);
  expect(pool.mesh.count).toBe(4);
  pool.update(0.2);
  expect(pool.mesh.count).toBe(2);
  pool.update(1);
  expect(pool.mesh.count).toBe(0);
  pool.dispose();
});
