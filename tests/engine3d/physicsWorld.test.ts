import { describe, expect, it } from 'vitest';
import { isInsidePlayableValley } from '../../src/domain/worldShape';
import { PhysicsWorld } from '../../src/engine3d/PhysicsWorld';

describe('PhysicsWorld (Rapier3D)', () => {
  it('blocks character controller from clipping through static kitchen walls', async () => {
    const physics = await PhysicsWorld.create();
    physics.addStaticBox(0, -3, 2, 1, 2);
    physics.createDinoController(1, 0, 0);

    for (let i = 0; i < 25; i++) {
      physics.moveDino(1, 0, -0.3);
      physics.step(1 / 60);
    }

    const pos = physics.getDinoPosition(1);
    expect(pos.z).toBeGreaterThan(-2.0);
    physics.dispose();
  });

  it('blocks dinos against static cylinders such as trees, bushes, columns, and Laser Core', async () => {
    const physics = await PhysicsWorld.create();
    physics.addStaticCylinder(0, 0, 1.5, 2.5);
    physics.createDinoController(1, 0, 4);

    for (let i = 0; i < 30; i++) {
      physics.moveDino(1, 0, -0.25);
      physics.step(1 / 60);
    }

    const pos = physics.getDinoPosition(1);
    // Dino radius 0.54 + cylinder radius 1.5 -> must stay >= ~2.04m away from center
    expect(Math.hypot(pos.x, pos.z)).toBeGreaterThan(1.95);
    physics.dispose();
  });

  it('enforces the non-square organic oval perimeter along diagonal corners', async () => {
    const physics = await PhysicsWorld.create();
    physics.createDinoController(1, 52, 40);

    // Try walking straight toward the excluded outer box corner (82, 65)
    for (let i = 0; i < 100; i++) {
      physics.moveDino(1, 0.35, 0.28);
      physics.step(1 / 60);
    }

    const pos = physics.getDinoPosition(1);
    // Must stay blocked well inside the organic cliff boundary (rectangular corner is outside!)
    expect(isInsidePlayableValley(pos.x, pos.z, -1.5)).toBe(true);
    expect(pos.x).toBeLessThan(78);
    physics.dispose();
  });

  it('prevents high-speed dash tunneling through thin solid walls', async () => {
    const physics = await PhysicsWorld.create();
    physics.addStaticBox(5, 0, 0.3, 4, 2.5); // 0.6m thick wall at x = 5
    physics.createDinoController(1, 3.2, 0);

    // Huge single-step dash delta that would skip over a 0.6m wall without substepping
    for (let i = 0; i < 6; i++) {
      physics.moveDino(1, 1.8, 0);
      physics.step(1 / 60);
    }

    const pos = physics.getDinoPosition(1);
    expect(pos.x).toBeLessThan(4.6);
    physics.dispose();
  });

  it('updates removable static collider position for sliding frost cubes', async () => {
    const physics = await PhysicsWorld.create();
    physics.addRemovableStaticBox('frost_cube_0', 0, 0, 0.86, 0.86, 1.8);
    physics.moveRemovableStaticBox('frost_cube_0', 0, -4, 1.8);
    physics.createDinoController(1, 0, 0);

    for (let i = 0; i < 30; i++) {
      physics.moveDino(1, 0, -0.25);
      physics.step(1 / 60);
    }

    const pos = physics.getDinoPosition(1);
    expect(pos.z).toBeGreaterThan(-3.0);
    physics.dispose();
  });

  it('applies physical impulse and rolls the dynamic boulder', async () => {
    const physics = await PhysicsWorld.create();
    physics.createDynamicBoulder(5, 5, 0.85);

    const before = physics.getBoulderTransform()!;
    expect(before.x).toBeCloseTo(5, 2);

    physics.shoveBoulder(1, 0, 220);
    for (let i = 0; i < 20; i++) {
      physics.step(1 / 60);
    }

    const after = physics.getBoulderTransform()!;
    expect(after.x).toBeGreaterThan(before.x + 1.0);
    physics.dispose();
  });
});
