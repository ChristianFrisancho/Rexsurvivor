import { Group, MeshBasicMaterial } from 'three';
import { expect, it } from 'vitest';
import { PhysicsWorld } from '../../src/engine3d/PhysicsWorld';
import { ARENAS, buildArena } from '../../src/engine3d/realmTerrain';
import { DinobotNavigator } from '../../src/game3d/DinobotNavigator';

const DT = 1 / 60;
const STRIDE = 0.12;

function walkBot(
  physics: PhysicsWorld,
  navigator: DinobotNavigator,
  task: string,
  target: { x: number; z: number },
  radius: number,
  frames: number,
  dt = DT,
) {
  let from = physics.getDinoPosition(1);
  for (let frame = 0; frame < frames; frame++) {
    const waypoint = navigator.nextWaypoint(physics, task, from, target, radius, dt);
    if (waypoint === false) return { arrived: false, blocked: true, from };
    if (waypoint) {
      const dx = waypoint.x - from.x;
      const dz = waypoint.z - from.z;
      const stride = Math.min(1, STRIDE * dt / DT / (Math.hypot(dx, dz) || 1));
      from = physics.moveDino(1, dx * stride, dz * stride);
    }
    physics.step(dt);
    if (Math.hypot(target.x - from.x, target.z - from.z) <= radius) {
      return { arrived: true, blocked: false, from };
    }
  }
  return { arrived: false, blocked: false, from };
}

it('routes around a parked partner while ignoring its own capsule', async () => {
  const physics = await PhysicsWorld.create();
  try {
    const bot = physics.createDinoController(1, -5, 0);
    const player = physics.createDinoController(2, 0, 0);
    const radius = bot.collider.radius() + player.collider.radius();
    // Room for a real pass, but not for an artificial buffer around the player.
    physics.addStaticBox(0, -3, 8, 0.5);
    physics.addStaticBox(0, 3, 8, 0.5);
    physics.step(DT);
    const nav = new DinobotNavigator();
    let from = { id: 1 as const, x: -5, z: 0 };
    let detour = 0;
    for (let i = 0; i < 140 && from.x < 4; i++) {
      const waypoint = nav.nextWaypoint(physics, 'plate', from, { x: 5, z: 0 }, 1, DT);
      if (!waypoint) continue;
      const dx = waypoint.x - from.x;
      const dz = waypoint.z - from.z;
      const scale = Math.min(1, STRIDE / Math.hypot(dx, dz));
      // Follow the route itself without relying on the collision solver for avoidance.
      from = { id: 1, x: from.x + dx * scale, z: from.z + dz * scale };
      physics.teleportDino(1, from.x, from.z);
      physics.step(DT);
      expect(Math.hypot(from.x, from.z)).toBeGreaterThanOrEqual(radius);
      detour = Math.max(detour, Math.abs(from.z));
    }
    expect(detour).toBeGreaterThanOrEqual(radius);
    expect(from.x).toBeGreaterThanOrEqual(4);
  } finally {
    physics.dispose();
  }
});

it('replans through the opening after a collider blocks its current route', async () => {
  const physics = await PhysicsWorld.create();
  try {
    physics.createDinoController(1, -8, 0);
    physics.step(DT);
    const navigator = new DinobotNavigator();
    const target = { x: 8, z: 0 };
    const direct = navigator.nextWaypoint(physics, 'return', physics.getDinoPosition(1), target, 1, DT);
    expect(direct).toEqual({ x: 7.4, z: 0 });

    physics.addStaticBox(0, -2, 0.6, 5, 2);
    physics.addStaticBox(0, 11, 0.6, 4, 2);
    physics.step(DT);
    expect(walkBot(physics, navigator, 'return', target, 1, 300).arrived).toBe(true);
  } finally {
    physics.dispose();
  }
});

it('bounds the retries when the controller makes no progress', async () => {
  const physics = await PhysicsWorld.create();
  try {
    const from = { x: -8, z: 0 };
    const target = { x: 8, z: 0 };
    const navigator = new DinobotNavigator();
    let blocked = false;
    for (let frame = 0; frame < 180 && !blocked; frame++) {
      blocked = navigator.nextWaypoint(physics, 'crate', from, target, 1, DT) === false;
    }
    expect(blocked).toBe(true);
    expect(navigator.nextWaypoint(physics, 'follow', from, target, 3.5, DT)).toBeTruthy();
  } finally {
    physics.dispose();
  }
});

it.each([20, 60])('reaches the Sun Temple switch without pushing the altar orb at %i fps', async (fps) => {
  const physics = await PhysicsWorld.create();
  const material = new MeshBasicMaterial();
  try {
    const { center } = ARENAS.sun;
    buildArena('sun', new Group(), physics, material, material, material);
    for (const offset of [-6.5, 0, 6.5]) {
      physics.addStaticCylinder(center + offset, 7.2, 0.85, 2);
    }
    const altar = { x: center - 5.5, z: -9.5 };
    physics.createNamedDynamicBoulder('sun_sphere', altar.x, altar.z);
    physics.createDinoController(1, center - 7, 11);
    physics.step(DT);
    const target = { x: center + 5.5, z: -9.5 };
    const navigator = new DinobotNavigator();
    expect(walkBot(physics, navigator, 'sun-switch', target, 1.25, 330, 1 / fps).arrived).toBe(true);

    // Also approach from the north plaza with the orb on the direct line to the switch.
    physics.teleportDino(1, center - 10, altar.z);
    navigator.reset();
    expect(walkBot(physics, navigator, 'sun-switch', target, 1.25, 220, 1 / fps).arrived).toBe(true);
    expect(physics.getNamedBoulderTransform('sun_sphere')).toMatchObject(altar);
  } finally {
    physics.dispose();
    material.dispose();
  }
});
