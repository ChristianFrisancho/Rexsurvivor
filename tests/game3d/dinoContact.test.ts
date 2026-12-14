import { Box3, MeshStandardMaterial, Scene, Vector3 } from 'three';
import { expect, it, vi } from 'vitest';
import { AssetRegistry } from '../../src/engine3d/AssetRegistry';
import { MeshFactory } from '../../src/engine3d/MeshFactory';
import { PhysicsWorld } from '../../src/engine3d/PhysicsWorld';
import { DinoController3D } from '../../src/game3d/DinoController3D';

async function pair() {
  const scene = new Scene();
  const assets = new AssetRegistry();
  vi.spyOn(assets, 'getPbrMaterial').mockImplementation(() => new MeshStandardMaterial());
  const factory = new MeshFactory(assets);
  const physics = await PhysicsWorld.create();
  const a = new DinoController3D(scene, factory, physics, 1, 1.8, 4.2, 'VELOCIRAPTOR', true);
  const b = new DinoController3D(scene, factory, physics, 2, -1.8, 4.2, 'TRICERATOPS', false);
  return { physics, a, b };
}

it.each([24, 60, 120])('keeps animated heads apart through a head-on pass at %i fps', async fps => {
  const { physics, a, b } = await pair();
  const dt = 1 / fps;
  const headA = new Box3();
  const headB = new Box3();
  const chest = new Vector3();
  try {
    a.facePoint(b.x, b.z);
    b.facePoint(a.x, a.z);
    for (let i = -fps / 2; i < fps; i++) {
      a.applyMove(i < 0 ? 0 : -1, 0, dt);
      b.applyMove(i < 0 ? 0 : 1, 0, dt);
      physics.step(dt);
      a.animate(dt, 1 + i * dt, true);
      b.animate(dt, 1 + i * dt, false);
      if (Math.abs(a.x - b.x) > 4) continue;
      a.rig.root.updateMatrixWorld(true);
      b.rig.root.updateMatrixWorld(true);
      headA.setFromObject(a.rig.headGroup, true);
      headB.setFromObject(b.rig.headGroup, true);
      expect(headA.intersectsBox(headB), 'head contact at frame ' + i).toBe(false);
      expect(headB.distanceToPoint(a.rig.chestGroup.getWorldPosition(chest))).toBeGreaterThan(0.32);
      expect(headA.distanceToPoint(b.rig.chestGroup.getWorldPosition(chest))).toBeGreaterThan(0.42);
      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(physics.getPendingPartner(1)!.radius - 1e-5);
    }
    expect(a.x).toBeLessThan(-2);
    expect(b.x).toBeGreaterThan(2);
  } finally {
    physics.dispose();
  }
});

it('keeps a pursuing triceratops out of the raptor when both stop and turn', async () => {
  const { physics, a, b } = await pair();
  const dt = 1 / 60;
  try {
    a.facePoint(10, 4.2);
    b.facePoint(10, 4.2);
    for (let i = 0; i < 100; i++) {
      if (i === 35) a.facePoint(b.x, b.z);
      a.applyMove(0, 0, dt);
      b.applyMove(i >= 20 && i < 27 ? 1 : 0, 0, dt);
      physics.step(dt);
      a.animate(dt, i * dt, true);
      b.animate(dt, i * dt, false);
      a.rig.root.updateMatrixWorld(true);
      b.rig.root.updateMatrixWorld(true);
      const front = new Box3().setFromObject(b.rig.headGroup, true);
      expect(front.intersectsBox(new Box3().setFromObject(a.rig.headGroup, true))).toBe(false);
      expect(front.intersectsBox(new Box3().setFromObject(a.rig.tail1, true))).toBe(false);
    }
    const before = a.x;
    a.applyMove(1, 0, dt);
    expect(a.x).toBeGreaterThan(before + 0.19);
  } finally {
    physics.dispose();
  }
});

it('holds contact while both turn in place, then releases on the first input', async () => {
  const { physics, a, b } = await pair();
  const dt = 1 / 60;
  const radius = physics.getPendingPartner(1)!.radius;
  try {
    for (let i = 0; i < 30 && a.x - b.x > radius + 1e-5; i++) {
      a.applyMove(-1, 0, dt);
      b.applyMove(0, 0, dt);
      physics.step(dt);
      a.animate(dt, i * dt, true);
      b.animate(dt, i * dt, false);
    }
    const contactX = a.x;
    expect(a.x - b.x).toBeCloseTo(radius, 5);
    for (let i = 0; i < 120; i++) {
      const previous = [a.rig.root.rotation.y, b.rig.root.rotation.y];
      const direction = i < 60 ? 1 : -1;
      a.facePoint(a.x - direction, a.z);
      b.facePoint(b.x + direction, b.z);
      a.applyMove(0, 0, dt);
      b.applyMove(0, 0, dt);
      physics.step(dt);
      a.animate(dt, i * dt, true);
      b.animate(dt, i * dt, false);
      for (const [index, dino] of [a, b].entries()) {
        const turn = dino.rig.root.rotation.y - previous[index];
        expect(Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)))).toBeLessThan(Math.PI / 2);
      }
      expect(a.x).toBeCloseTo(contactX, 5);
      expect(a.x - b.x).toBeCloseTo(radius, 5);
      expect(a.z).toBeCloseTo(4.2, 5);
      expect(b.z).toBeCloseTo(4.2, 5);
    }
    a.applyMove(1, 0, dt);
    expect(a.x).toBeGreaterThan(contactX + 0.19);
  } finally {
    physics.dispose();
  }
});

it('can touch and pass a parked Dinobot beside a wall without moving it', async () => {
  const { physics, a, b } = await pair();
  const parked = { x: b.x, z: b.z };
  let closest = Infinity;
  physics.addStaticBox(0, 3.1, 15, 0.5);
  try {
    for (let i = 0; i < 60; i++) {
      a.applyMove(-1, 0, 1 / 60);
      b.applyMove(0, 0, 1 / 60);
      physics.step(1 / 60);
      expect(a.z).toBeGreaterThan(4.12);
      expect(b.z).toBeGreaterThan(4.12);
      closest = Math.min(closest, Math.hypot(a.x - b.x, a.z - b.z));
    }
    expect(closest).toBeCloseTo(physics.getPendingPartner(1)!.radius, 4);
    expect(b.x).toBeCloseTo(parked.x, 5);
    expect(b.z).toBeCloseTo(parked.z, 5);
    expect(a.x).toBeLessThan(-4);
  } finally {
    physics.dispose();
  }
});
