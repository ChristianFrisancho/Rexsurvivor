import { Group, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { BranchSpring } from '../../src/engine3d/FoliageMotion';
import { InteractionMotion } from '../../src/engine3d/InteractionMotion';
import { StationMotion } from '../../src/engine3d/StationMotion';

it.each([24, 60, 120])('bends away from a passing dinosaur and settles at %i fps', (fps) => {
  const branch = new BranchSpring(0, 0);
  const walkers = [{ x: -1, z: 0 }, { x: 0, z: 5 }];
  for (let i = 0; i < fps / 3; i++) branch.update(1 / fps, walkers);
  expect(branch.x).toBeGreaterThan(0.5);
  expect(branch.z).toBe(0);
  for (let i = 0; i < fps * 2; i++) branch.update(1 / fps, []);
  expect(branch.x).toBeCloseTo(0, 2);
});

it('moves a pickup from its world position into a moving, rotated socket', () => {
  const socket = new Group();
  socket.position.set(-3, 1, 8);
  socket.rotation.y = Math.PI / 2;
  const item = new Group();
  socket.add(item);
  const motion = new InteractionMotion();
  motion.collect('MEAT', -2, 0.3, 7);
  motion.positionItem(item, socket);
  expect(item.getWorldPosition(new Vector3()).distanceTo(new Vector3(-2, 0.3, 7))).toBeLessThan(1e-6);
  motion.update(0.18);
  socket.position.x += 1;
  motion.positionItem(item, socket);
  expect(motion.crouch).toBeGreaterThan(0.1);
  expect(item.scale.x).toBeGreaterThan(1);
  motion.update(0.4);
  motion.positionItem(item, socket);
  expect(item.position.length()).toBe(0);
  expect(item.scale.x).toBe(1);
  expect(motion.crouch).toBe(0);
});

it.each(['CHILI', 'MEAT'] as const)('animates one %s impact and returns the blade to rest', (type) => {
  const tool = new Group();
  const food = new Group();
  const motion = new StationMotion('CHOP_BOARD', new Group(), tool);
  motion.chop(type, 1, 1);
  let contacts = 0;
  let high = 0;
  for (let frame = 0; frame < 24; frame++) {
    if (motion.update(1 / 24, food)) {
      contacts++;
      expect(food.scale.y).toBeLessThan(1.2);
    }
    high = Math.max(high, tool.position.y);
  }
  expect(contacts).toBe(1);
  expect(high).toBeGreaterThan(1.6);
  expect(tool.position.y).toBeCloseTo(1.07);
  expect(food.scale.y).toBeCloseTo(1.2);
  expect(motion.cutting).toBe(false);
});
