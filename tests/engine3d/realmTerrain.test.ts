import { Group, MeshBasicMaterial } from 'three';
import { expect, it } from 'vitest';
import { PhysicsWorld } from '../../src/engine3d/PhysicsWorld';
import { ARENAS, buildArena, solidBlock } from '../../src/engine3d/realmTerrain';
import { frostTarget, nextCubePosition, occupiedByDino } from '../../src/engine3d/frostBoard';

it.each(['magma', 'crystal', 'sun'] as const)('matches the %s bridge, gate and walkable edges to actual collisions', async (kind) => {
  const physics = await PhysicsWorld.create();
  const group = new Group();
  const material = new MeshBasicMaterial();
  const { center, gapStart, gapEnd, bridge, halfWidth } = ARENAS[kind];
  const walk = (dx: number, dz: number, steps: number) => {
    for (let i = 0; i < steps; i++) {
      physics.moveDino(1, dx, dz);
      physics.step(1 / 60);
    }
    return physics.getDinoPosition(1);
  };
  try {
    buildArena(kind, group, physics, material, material, material);
    solidBlock(group, physics, material, center, gapEnd, bridge, 2.4, 0.6, 'test_gate');
    physics.createDinoController(1, center, gapEnd + 3);
    const blocked = walk(0, -0.1, 50);
    expect(blocked.z - gapEnd).toBeCloseTo(0.9, 1);
    physics.removeStaticCollider('test_gate');
    expect(walk(0, -0.1, 70).z).toBeLessThan(gapStart);

    for (const sign of [-1, 1]) {
      physics.teleportDino(1, center, (gapStart + gapEnd) / 2);
      const rail = walk(sign * 0.1, 0, 80);
      expect(Math.abs(rail.x - center)).toBeCloseTo(bridge / 2 - 0.6, 1);
      physics.teleportDino(1, center + sign * 9, gapEnd + 3);
      expect(walk(0, -0.1, 45).z).toBeCloseTo(gapEnd + 0.6, 1);
      physics.teleportDino(1, center + sign * 9, gapStart - 3);
      expect(walk(0, 0.1, 45).z).toBeCloseTo(gapStart - 0.6, 1);
      physics.teleportDino(1, center + sign * 10, 8);
      expect(Math.abs(walk(sign * 0.1, 0, 60).x - center)).toBeCloseTo(halfWidth - 0.6, 1);
    }
  } finally {
    physics.dispose();
  }
});

it.each([24, 60, 120])('stops a sliding cube before a player and resumes to the exact socket at %i fps', (fps) => {
  const goal = { col: 3, row: 2 };
  const player = frostTarget({ col: 2, row: 2 });
  let cube = frostTarget({ col: 1, row: 2 });
  for (let i = 0; i < fps; i++) cube = nextCubePosition(cube, goal, 1 / fps, [player]);
  expect(cube.x).toBeLessThan(player.x);
  expect(occupiedByDino(cube.x, cube.z, [player])).toBe(false);
  for (let i = 0; i < fps; i++) cube = nextCubePosition(cube, goal, 1 / fps, []);
  expect(cube).toEqual(frostTarget(goal));
});
