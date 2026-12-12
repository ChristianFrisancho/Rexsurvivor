import { MeshStandardMaterial, Scene, Vector3 } from 'three';
import { expect, it, vi } from 'vitest';
import { AssetRegistry } from '../../src/engine3d/AssetRegistry';
import { MeshFactory } from '../../src/engine3d/MeshFactory';
import { PhysicsWorld } from '../../src/engine3d/PhysicsWorld';
import { ChefHat3D } from '../../src/game3d/ChefHat3D';
import { DinoController3D } from '../../src/game3d/DinoController3D';

it.each([24, 60, 120])('passes the hat via the animated foot at %i fps', async (fps) => {
  const scene = new Scene();
  const assets = new AssetRegistry();
  vi.spyOn(assets, 'getPbrMaterial').mockReturnValue(new MeshStandardMaterial());
  const factory = new MeshFactory(assets);
  const physics = await PhysicsWorld.create();
  const a = new DinoController3D(scene, factory, physics, 1, -3, 0, 'VELOCIRAPTOR', true);
  const b = new DinoController3D(scene, factory, physics, 2, 3, 0, 'TRICERATOPS', false);
  const hat = new ChefHat3D(scene, factory, a);
  const landed = vi.fn();
  const phases = new Set<string>();
  const dt = 1 / fps;
  try {
    expect(hat.throwTo(a, b, landed)).toBe(true);
    expect(hat.throwTo(a, b, landed)).toBe(false);
    for (let i = 0; i < fps * 1.3; i++) {
      a.applyMove(0, 0, dt);
      if (hat.inFlight) hat.prepareCatch(dt);
      physics.step(dt);
      a.animate(dt, i * dt, true);
      b.animate(dt, i * dt, false);
      hat.update(dt);
      phases.add(hat.getPhase());
      if (hat.inFlight) expect(landed).not.toHaveBeenCalled();
      if (hat.getPhase() === 'LAUNCH') expect(hat.mesh.parent).toBe(a.rig.hatAnchor);
      if (hat.getPhase() === 'CATCHING') {
        const foot = b.rig.footCatchAnchor.getWorldPosition(new Vector3());
        expect(hat.mesh.position.distanceTo(foot)).toBeLessThan(0.001);
        expect(foot.y).toBeGreaterThan(0.25);
      }
    }
    expect([...phases]).toEqual(['LAUNCH', 'FLYING', 'CATCHING', 'BOUNCING', 'ATTACHED']);
    expect(hat.mesh.parent).toBe(b.rig.hatAnchor);
    expect([a.hasHat, b.hasHat]).toEqual([false, true]);
    expect(landed).toHaveBeenCalledTimes(1);
    expect(hat.throwTo(b, a, landed)).toBe(false);
    hat.update(0.25);
    expect(hat.throwTo(b, a, landed)).toBe(true);
  } finally {
    hat.dispose();
    physics.dispose();
  }
});
