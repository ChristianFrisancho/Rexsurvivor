import { describe, expect, it } from 'vitest';
import { PhysicsWorld } from '../../src/engine3d/PhysicsWorld';

describe('PhysicsWorld (Rapier3D)', () => {
  it('blocks character controller from clipping through static kitchen walls', async () => {
    const physics = await PhysicsWorld.create();
    // Place a solid wall box right in front of the dino at (0, -3)
    physics.addStaticBox(0, -3, 2, 1, 2);
    physics.createDinoController(1, 0, 0);

    // Attempt to walk straight north (-Z) past the wall
    for (let i = 0; i < 25; i++) {
      physics.moveDino(1, 0, -0.3);
      physics.step(1 / 60);
    }

    const pos = physics.getDinoPosition(1);
    // Dino radius is 0.48 + wall halfD 1.0 around z = -3 -> must stop before z = -2.0
    expect(pos.z).toBeGreaterThan(-2.0);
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
