import { describe, expect, it } from 'vitest';
import { Gait, turnToward } from '../../src/engine3d/locomotion';
import { oval, ridgeGeometry, softBox, taperedSegment, teardrop } from '../../src/engine3d/organicGeometry';

describe('Creature motion', () => {
  for (const fps of [24, 60, 120]) {
    it(`tracks distance and settles without extra footsteps at ${fps} FPS`, () => {
      const gait = new Gait();
      let steps = 0;
      for (let i = 0; i < fps; i++) {
        if (gait.advance(1 / fps, 0.55, 14.5)) steps++;
      }
      expect(steps).toBe(2);
      expect(gait.phase).toBeCloseTo(7.975, 8);
      expect(gait.weight).toBeCloseTo(0.55, 6);
      const phase = gait.phase;
      for (let i = 0; i < fps; i++) {
        expect(gait.advance(1 / fps, 0.001, 14.5)).toBe(false);
      }
      expect(gait.phase).toBe(phase);
      expect(gait.weight).toBeLessThan(0.00001);
    });

    it(`turns across the angle boundary by the short arc at ${fps} FPS`, () => {
      let yaw = Math.PI - 0.1;
      for (let i = 0; i < fps / 6; i++) {
        yaw = turnToward(yaw, -Math.PI + 0.1, 1 / fps);
      }
      const expected = Math.PI + 0.1 - 0.2 * Math.exp(-16 / 6);
      expect(yaw).toBeCloseTo(expected, 8);
    });
  }
});

describe('Organic meshes', () => {
  it('keeps tail joints overlapping and all surfaces finite', () => {
    const tail = taperedSegment(0.3, 0.1, 1);
    const positions = tail.getAttribute('position');
    expect(positions.getY(0)).toBeLessThan(-0.5);
    expect(positions.getY(positions.count - 1)).toBeGreaterThan(0.5);
    for (const mesh of [tail, oval(1, 2, 3), ridgeGeometry(3, 5), teardrop(1, 3), softBox(2, 0.1, 2)]) {
      for (const name of ['position', 'normal']) {
        expect(mesh.getAttribute(name).array.every(Number.isFinite)).toBe(true);
      }
      mesh.dispose();
    }
  });
});
