import { describe, expect, it } from 'vitest';
import { PhysicsWorld } from '../../src/engine3d/PhysicsWorld';

describe('MAGMA orb pushing', () => {
  it('scales with elapsed time, normalizes aim and gives charging a higher limit', async () => {
    const physics = await PhysicsWorld.create();
    try {
      const a = physics.createNamedDynamicBoulder('magma_orb_a', 215, -8.5);
      const b = physics.createNamedDynamicBoulder('magma_orb_b', 226.5, -7.2);
      physics.pushMagmaOrb('magma_orb_a', 0, -5, false, 1 / 30);
      for (let i = 0; i < 2; i++) physics.pushMagmaOrb('magma_orb_b', 0, -1, false, 1 / 60);
      expect(a.body.linvel().z).toBeCloseTo(b.body.linvel().z, 5);
      expect(a.body.linvel().z).toBeLessThan(0);
      expect(a.body.linvel().y).toBe(0);
      for (let i = 0; i < 120; i++) {
        physics.pushMagmaOrb('magma_orb_a', 0, -1, false, 1 / 60);
        physics.pushMagmaOrb('magma_orb_b', 0, -1, true, 1 / 60);
      }
      expect(-b.body.linvel().z).toBeGreaterThan(-a.body.linvel().z);
      expect(-b.body.linvel().z).toBeLessThan(4);
    } finally {
      physics.dispose();
    }
  });

  it('limits real dino contact and coasts to rest inside pad B after release', async () => {
    const physics = await PhysicsWorld.create();
    try {
      const orb = physics.createNamedDynamicBoulder('magma_orb_b', 226.5, -7.2);
      physics.createDinoController(1, 226.5, -5.7);
      const dt = 1 / 60;
      for (let i = 0; i < 180 && orb.body.translation().z > -12.5; i++) {
        physics.moveDino(1, 0, -8 * dt);
        physics.step(dt);
        const v = orb.body.linvel();
        expect(Math.hypot(v.x, v.z)).toBeLessThan(2.5);
        expect(orb.body.translation().y).toBeLessThan(0.9);
        physics.pushMagmaOrb('magma_orb_b', 0, -1, false, dt);
      }
      expect(orb.body.translation().z).toBeLessThanOrEqual(-12.5);
      for (let i = 0; i < 240; i++) physics.step(dt);
      const pos = orb.body.translation();
      expect(Math.hypot(pos.x - 226.5, pos.z + 13.5)).toBeLessThan(1.95);
      expect(Math.abs(orb.body.linvel().z)).toBeLessThan(0.05);
    } finally {
      physics.dispose();
    }
  });

  it('ignores airborne orbs, invalid pushes and other realms', async () => {
    const physics = await PhysicsWorld.create();
    try {
      const orb = physics.createNamedDynamicBoulder('magma_orb_a', 215, -8.5);
      const testBoulder = physics.createNamedDynamicBoulder('test_boulder', 360, -16);
      physics.pushMagmaOrb('magma_orb_a', 0, 0, true, 1 / 60);
      physics.pushMagmaOrb('magma_orb_a', 1, 0, true, 0);
      expect(orb.body.linvel().x).toBe(0);
      orb.body.setTranslation({ x: 215, y: 2, z: -8.5 }, true);
      physics.pushMagmaOrb('magma_orb_a', 1, 0, true, 1 / 60);
      expect(orb.body.linvel().x).toBe(0);
      physics.shoveNamedBoulder('test_boulder', 1, 0);
      physics.pushRealmOrb('test_boulder', -1, 0, true, 1 / 60);
      physics.step(1 / 60);
      expect(testBoulder.body.linvel().x).toBeGreaterThan(10);
    } finally {
      physics.dispose();
    }
  });
});
