import { describe, expect, it } from 'vitest';
import { isInsidePlayableValley } from '../../src/domain/worldShape';
import { PhysicsWorld } from '../../src/engine3d/PhysicsWorld';

describe('PhysicsWorld (Rapier3D)', () => {
  it('tracks straight input on a flat floor after a warp without lateral drift', async () => {
    const physics = await PhysicsWorld.create();
    try {
      physics.createDinoController(1, 0, 0);
      for (const center of [0, 220, 360, 500]) {
        physics.teleportDino(1, center, 0);
        for (let step = 0; step < 40; step++) {
          physics.moveDino(1, -0.16, 0);
          physics.step(1 / 60);
        }
        const pos = physics.getDinoPosition(1);
        expect(pos.x).toBeCloseTo(center - 6.4, 2);
        expect(pos.z).toBeCloseTo(0, 4);
      }
    } finally {
      physics.dispose();
    }
  });

  it.each([24, 60, 120])('slides past an oncoming partner at %i FPS without overlap', async (fps) => {
    const physics = await PhysicsWorld.create();
    const first = physics.createDinoController(1, -2, 0);
    const second = physics.createDinoController(2, 2, 0);
    const radius = first.collider.radius() + second.collider.radius();
    let closest = Infinity;
    for (let i = 0; i < fps; i++) {
      const a = physics.moveDino(1, 7 / fps, 0);
      const b = physics.moveDino(2, -7 / fps, 0);
      physics.step(1 / fps);
      closest = Math.min(closest, Math.hypot(a.x - b.x, a.z - b.z));
    }
    expect(closest).toBeCloseTo(radius, 4);
    expect(physics.getDinoPosition(1).x).toBeGreaterThan(2);
    expect(physics.getDinoPosition(2).x).toBeLessThan(-2);
    physics.dispose();
  });

  it.each([[1, 0], [0, 1], [0.6, -0.8]])(
    'allows contact, rest, and immediate escape on axis (%s, %s)', async (nx, nz) => {
      const physics = await PhysicsWorld.create();
      try {
        const a = physics.createDinoController(1, 0, 0);
        const b = physics.createDinoController(2, 0, 0);
        const radius = a.collider.radius() + b.collider.radius();
        physics.teleportDino(2, nx * (radius + 0.08), nz * (radius + 0.08));
        const contact = physics.moveDino(1, nx * 0.16, nz * 0.16);
        physics.step(1 / 60);
        expect(contact.x).toBeCloseTo(nx * 0.08, 5);
        expect(contact.z).toBeCloseTo(nz * 0.08, 5);
        for (let i = 0; i < 60; i++) {
          physics.moveDino(2, 0, 0);
          physics.moveDino(1, 0, 0);
          physics.step(1 / 60);
        }
        expect(physics.getDinoPosition(1).x).toBeCloseTo(contact.x, 5);
        expect(physics.getDinoPosition(1).z).toBeCloseTo(contact.z, 5);
        const retreat = physics.moveDino(1, -nx * 0.15, -nz * 0.15);
        const lateral = physics.moveDino(2, -nz * 0.15, nx * 0.15);
        expect(retreat.x).toBeCloseTo(contact.x - nx * 0.15, 5);
        expect(retreat.z).toBeCloseTo(contact.z - nz * 0.15, 5);
        expect(lateral.x).toBeCloseTo(nx * (radius + 0.08) - nz * 0.15, 5);
        expect(lateral.z).toBeCloseTo(nz * (radius + 0.08) + nx * 0.15, 5);
      } finally {
        physics.dispose();
      }
    },
  );

  it('avoids a stationary partner against a wall even during a dash', async () => {
    const physics = await PhysicsWorld.create();
    physics.addStaticBox(0, -1.1, 8, 0.5);
    const first = physics.createDinoController(1, -2, 0);
    const second = physics.createDinoController(2, 0, 0);
    const radius = first.collider.radius() + second.collider.radius();
    for (let i = 0; i < 5; i++) {
      const a = physics.moveDino(1, 1.6, 0);
      physics.step(1 / 24);
      expect(a.z).toBeGreaterThan(-0.06);
      expect(Math.hypot(a.x, a.z)).toBeGreaterThanOrEqual(radius - 1e-5);
    }
    expect(physics.getDinoPosition(1).x).toBeGreaterThan(1);
    expect(physics.getDinoPosition(2)).toEqual({ x: 0, z: 0 });
    physics.dispose();
  });

  it('recovers from coincident spawns and allows immediate retreat', async () => {
    const physics = await PhysicsWorld.create();
    const first = physics.createDinoController(1, 0, 0);
    const second = physics.createDinoController(2, 0, 0);
    for (let i = 0; i < 12; i++) {
      physics.moveDino(2, 0, 0);
      physics.moveDino(1, 0, 0);
      physics.step(1 / 60);
    }
    const a = physics.getDinoPosition(1);
    const b = physics.getDinoPosition(2);
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeCloseTo(first.collider.radius() + second.collider.radius(), 4);
    expect(physics.moveDino(1, -0.15, 0).x).toBeCloseTo(a.x - 0.15);
    physics.dispose();
  });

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
