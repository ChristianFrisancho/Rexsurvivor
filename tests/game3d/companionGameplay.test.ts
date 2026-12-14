import { Group, MeshStandardMaterial, Scene } from 'three';
import { expect, it, vi } from 'vitest';
import { AssetRegistry } from '../../src/engine3d/AssetRegistry';
import { MeshFactory } from '../../src/engine3d/MeshFactory';
import { ParticlePool } from '../../src/engine3d/ParticlePool';
import { PhysicsWorld } from '../../src/engine3d/PhysicsWorld';
import { DinoController3D } from '../../src/game3d/DinoController3D';
import { ExteriorManager3D } from '../../src/game3d/ExteriorManager3D';
import { KitchenManager3D } from '../../src/game3d/KitchenManager3D';
import { RealmManager3D } from '../../src/game3d/RealmManager3D';

async function setup() {
  const scene = new Scene();
  const assets = new AssetRegistry();
  vi.spyOn(assets, 'getPbrMaterial').mockImplementation(() => new MeshStandardMaterial());
  const factory = new MeshFactory(assets);
  const physics = await PhysicsWorld.create();
  const particles = new ParticlePool(scene, 100);
  const player = new DinoController3D(scene, factory, physics, 1, -6.7, -2.8, 'VELOCIRAPTOR', true);
  return { scene, assets, factory, physics, particles, player };
}

it('rescues cooked meat, navigates around the core and supplies tortillas during kitchen time', async () => {
  const { scene, factory, physics, particles, player } = await setup();
  const kitchen = new KitchenManager3D(scene, factory, physics, particles, {
    onFloatingText: vi.fn(), onScreenShake: vi.fn(), onBurnFire: vi.fn(),
    onLaserReachedMax: vi.fn(), onLaserMeltdown: vi.fn(),
  });
  const exterior = new ExteriorManager3D(scene, factory, physics, particles);
  const dt = 1 / 30;
  try {
    player.setCarriedItem({ type: 'MEAT', state: 'RAW' });
    expect(kitchen.interact(player)).toBe(true);
    physics.teleportDino(1, 1, 5);
    player.setWorldPosition(1, 5);
    exterior.spawnMiniDinoAtKitchen();
    const mini = exterior.miniDinos[0];
    const duration = mini.remainingSeconds;
    exterior.update(dt, 0, [player], kitchen, vi.fn(), false);
    expect(mini.remainingSeconds).toBe(duration);
    const feedback = vi.fn();
    let closest = Infinity;
    for (let i = 0; i < 480; i++) {
      physics.step(dt);
      kitchen.update(dt, i * dt, [player]);
      exterior.update(dt, i * dt, [player], kitchen, feedback);
      closest = Math.min(closest, Math.hypot(mini.wx, mini.wz));
    }
    expect(closest).toBeGreaterThan(2.38);
    const tables = [-2.8, 2.8].map(z => kitchen.getNearestAssemblySlots(8.4, z)!);
    expect(tables.filter(t => t.hasCookedMeat)).toHaveLength(1);
    expect(tables.every(t => t.hasTortilla)).toBe(true);
    const drop = vi.spyOn(kitchen, 'spawnGroundItem');
    mini.carriedItem = { type: 'TORTILLA', state: 'RAW' };
    exterior.update(dt, 16, [player], kitchen, feedback);
    expect(mini.carriedItem).toBeNull();
    expect(drop).toHaveBeenCalledWith(expect.any(Number), expect.any(Number), { type: 'TORTILLA', state: 'RAW' });
    mini.carriedItem = { type: 'MEAT', state: 'COOKED' };
    mini.remainingSeconds = dt;
    exterior.update(dt, 17, [player], kitchen, feedback);
    expect(drop).toHaveBeenCalledWith(mini.wx, mini.wz, mini.carriedItem);
    expect(exterior.miniDinos).toHaveLength(0);
  } finally {
    physics.dispose();
    particles.dispose();
  }
});

it('opens the magma shortcut only after the braziers and allows escape from the solar vault', async () => {
  const { scene, assets, physics, particles, player } = await setup();
  const realms = new RealmManager3D(scene, new Group(), assets, physics, particles, {
    onWarpToRealm: vi.fn(), onExitToOverworld: vi.fn(), onFloatingText: vi.fn(),
    onAlertBanner: vi.fn(), onScreenShake: vi.fn(), onGrantRelicItem: vi.fn(),
    onRescueMiniDino: vi.fn(), onGrantSunBlessing: vi.fn(), onCrystalExtinguishAllFires: vi.fn(),
  });
  try {
    realms.setActiveRealm('MAGMA_SANCTUARY');
    expect(realms.getCompanionSwitch()).toBeNull();
    for (const [x, z] of [[213.5, 7], [226.5, 7], [220, 4.5]]) {
      player.setWorldPosition(x, z);
      player.setCarriedItem({ type: 'MAGMA_EMBER', state: 'READY' });
      expect(realms.interact(player)).toBe(true);
    }
    expect(realms.getCompanionSwitch()).toEqual({ x: 220, z: -9.5 });
    player.setWorldPosition(209, -6.5);
    expect(realms.interact(player)).toBe(true);
    expect(realms.magmaState.stage1Complete).toBe(true);
    player.setWorldPosition(220, -9.5);
    realms.update(1 / 60, 1, [player]);
    expect(realms.getCompanionSwitch()).toBeNull();
    realms.setActiveRealm('SUN_TEMPLE');
    player.setWorldPosition(362, -18);
    expect(realms.interact(player)).toBe(true);
    expect(realms.sunState.gongTimer).toBe(6);
    expect(realms.sunState.vaultOpen).toBe(false);
    expect(realms.interact(player)).toBe(false);
  } finally {
    physics.dispose();
    particles.dispose();
  }
});
