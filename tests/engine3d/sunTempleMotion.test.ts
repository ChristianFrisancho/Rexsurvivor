import { expect, it } from 'vitest';
import { ARENAS } from '../../src/engine3d/realmTerrain';
import {
  advanceSolarGate, occupiesSolarGate, solarGatePassable, SOLAR_GATE, SOLAR_ORB_RADIUS,
} from '../../src/engine3d/sunTempleMotion';
import { PhysicsWorld } from '../../src/engine3d/PhysicsWorld';

it('keeps the timed gate open until a dinosaur or orb has cleared it', () => {
  const { center } = ARENAS.sun;
  const { z } = SOLAR_GATE;
  expect(occupiesSolarGate(center, { x: center + 3.85, z: z + 0.65 }, 0.66)).toBe(true);
  expect(occupiesSolarGate(center, { x: center, z: z + 1.1 }, SOLAR_ORB_RADIUS)).toBe(true);
  expect(occupiesSolarGate(center, { x: center, z: z + 1.4 }, SOLAR_ORB_RADIUS)).toBe(false);
  for (const fps of [24, 60, 120]) {
    const dt = 1 / fps;
    let y = advanceSolarGate(0, true, false, dt);
    expect(solarGatePassable(y)).toBe(false);
    for (let i = 0; i < fps; i++) y = advanceSolarGate(y, true, false, dt);
    for (let i = 0; i < fps; i++) y = advanceSolarGate(y, false, true, dt);
    expect(solarGatePassable(y)).toBe(true);
    for (let i = 0; i < fps; i++) y = advanceSolarGate(y, false, false, dt);
    expect(solarGatePassable(y)).toBe(false);
  }
});

it('lets the solar orb roll out with horizontal contact without an upward kick', async () => {
  const physics = await PhysicsWorld.create();
  try {
    const { center } = ARENAS.sun;
    const orb = physics.createNamedDynamicBoulder('sun_sphere', center, -16.2, SOLAR_ORB_RADIUS);
    const dt = 1 / 60;
    for (let i = 0; i < 180; i++) {
      physics.pushRealmOrb('sun_sphere', 0, 1, false, dt);
      physics.step(dt);
    }
    expect(orb.body.translation().z).toBeGreaterThan(SOLAR_GATE.z);
    expect(orb.body.translation().y).toBeCloseTo(SOLAR_ORB_RADIUS, 2);
  } finally {
    physics.dispose();
  }
});
