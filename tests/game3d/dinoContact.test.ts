import { Box3, MeshStandardMaterial, Scene, Vector3 } from 'three';
import { expect, it, vi } from 'vitest';
import { AssetRegistry } from '../../src/engine3d/AssetRegistry';
import { MeshFactory } from '../../src/engine3d/MeshFactory';
import { PhysicsWorld } from '../../src/engine3d/PhysicsWorld';
import { DinoController3D } from '../../src/game3d/DinoController3D';
import { DinobotNavigator } from '../../src/game3d/DinobotNavigator';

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
      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(1.85);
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

it('has the solo partner step aside without blocking the player against a wall', async () => {
  const { physics, a, b } = await pair();
  const nav = new DinobotNavigator();
  physics.addStaticBox(0, 3.1, 15, 0.5);
  try {
    for (let i = 0; i < 60; i++) {
      a.applyMove(-1, 0, 1 / 60);
      const step = nav.yieldDirection(physics, b, a);
      b.applyMove(step?.x ?? 0, step?.z ?? 0, 1 / 60);
      physics.step(1 / 60);
      expect(a.z).toBeGreaterThan(4.12);
      expect(b.z).toBeGreaterThan(4.12);
      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(1.85);
    }
    expect(b.z).toBeGreaterThan(5.5);
    expect(a.x).toBeLessThan(-4);
  } finally {
    physics.dispose();
  }
});
