import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GAME_CONFIG } from '../config/gameConfig';
import {
  logicalSizeToMeters,
  WORLD_DEPTH_METERS,
  WORLD_WIDTH_METERS,
} from '../domain/worldCoordinates';
import type { AssetRegistry } from './AssetRegistry';
import type { PhysicsWorld } from './PhysicsWorld';

export interface WorldEnvironmentHandles {
  coreLight: THREE.PointLight;
  dirLight: THREE.DirectionalLight;
  pmremTarget: THREE.WebGLRenderTarget | null;
  updateLightsTarget: (x: number, z: number) => void;
  dispose: () => void;
}

export class WorldBuilder {
  static build(
    scene: THREE.Scene,
    renderer: THREE.WebGLRenderer,
    assets: AssetRegistry,
    physics: PhysicsWorld,
    shadowMapSize = 1024,
    useEnvironmentIbl = true,
  ): WorldEnvironmentHandles {
    scene.background = new THREE.Color(0x130e22);
    scene.fog = new THREE.FogExp2(0x161224, 0.009);

    let pmremTarget: THREE.WebGLRenderTarget | null = null;
    if (useEnvironmentIbl) {
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      pmremTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
      scene.environment = pmremTarget.texture;
      scene.environmentIntensity = 0.82;
      pmremGenerator.dispose();
    } else {
      scene.environment = null;
    }

    // Lighting
    const hemi = new THREE.HemisphereLight(
      0xfff4e0,
      0x2f3450,
      useEnvironmentIbl ? 1.15 : 1.55,
    );
    scene.add(hemi);

    const dirLight = new THREE.DirectionalLight(0xfff1d6, 2.25);
    dirLight.position.set(16, 26, 16);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(shadowMapSize, shadowMapSize);
    dirLight.shadow.camera.near = 4;
    dirLight.shadow.camera.far = 72;
    dirLight.shadow.camera.left = -22;
    dirLight.shadow.camera.right = 22;
    dirLight.shadow.camera.top = 22;
    dirLight.shadow.camera.bottom = -22;
    dirLight.shadow.bias = -0.0005;
    dirLight.shadow.normalBias = 0.03;
    scene.add(dirLight);
    scene.add(dirLight.target);

    const coreLight = new THREE.PointLight(0x38bdf8, 3.2, 20, 1.4);
    coreLight.position.set(0, 2.8, 0);
    scene.add(coreLight);

    // Non-overlapping 4-quadrant floor tiles at y = 0 (ZERO Z-fighting!)
    // Center kitchen: logical x 700..1300 (-12..12m), y 500..1000 (-10..10m)
    const addFloor = (
      cx: number,
      cz: number,
      w: number,
      d: number,
      texKey: string,
      fallbackColor: number,
      repX: number,
      repY: number,
    ) => {
      const mat = assets.getPbrMaterial(`floor_${texKey}`, {
        key: texKey,
        color: fallbackColor,
        hasAlbedo: true,
        hasNormal: true,
        hasRoughness: true,
        repeatX: repX,
        repeatY: repY,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(cx, 0, cz);
      mesh.receiveShadow = true;
      scene.add(mesh);
    };

    // Kitchen center: 24m x 20m
    addFloor(0, 0, 24, 20, 'kitchen_tile', 0xe6be83, 8, 7);
    // West Volcanic Garden: x -40..-12 (width 28m), z -30..30 (depth 60m)
    addFloor(-26, 0, 28, WORLD_DEPTH_METERS, 'volcanic', 0x4b2e2b, 10, 20);
    // East Ruins: x 12..40 (width 28m), z -30..30 (depth 60m)
    addFloor(26, 0, 28, WORLD_DEPTH_METERS, 'ruins', 0x5c6473, 10, 20);
    // North Danger Zone: x -12..12 (width 24m), z -30..-10 (depth 20m)
    addFloor(0, -20, 24, 20, 'forest', 0x2b3a2e, 8, 7);
    // South Danger Zone: x -12..12 (width 24m), z 10..30 (depth 20m)
    addFloor(0, 20, 24, 20, 'forest', 0x2b3a2e, 8, 7);

    // Stone walkways extending from the 4 wide kitchen gates
    const pathMat = assets.getPbrMaterial('walkway_ruins', {
      key: 'ruins',
      color: 0x64748b,
      hasAlbedo: true,
      hasNormal: true,
      hasRoughness: true,
      repeatX: 4,
      repeatY: 1,
    });
    const addPath = (cx: number, cz: number, w: number, d: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.03, d), pathMat);
      m.position.set(cx, 0.015, cz);
      m.receiveShadow = true;
      scene.add(m);
    };
    addPath(-23, 0, 22, 3.6);
    addPath(23, 0, 22, 3.6);
    addPath(0, -19.5, 4.2, 19);
    addPath(0, 19.5, 4.2, 19);

    // InstancedMesh kitchen stone walls with 4 wide open gates + exact Rapier colliders
    WorldBuilder.buildKitchenWalls(scene, assets, physics);
    WorldBuilder.buildScenicPerimeter(scene, assets);

    const updateLightsTarget = (tx: number, tz: number) => {
      dirLight.position.set(tx + 16, 28, tz + 18);
      dirLight.target.position.set(tx, 0, tz);
      dirLight.target.updateMatrixWorld();
    };

    return {
      coreLight,
      dirLight,
      pmremTarget,
      updateLightsTarget,
      dispose: () => {
        pmremTarget?.dispose();
      },
    };
  }

  private static buildKitchenWalls(
    scene: THREE.Scene,
    assets: AssetRegistry,
    physics: PhysicsWorld,
  ): void {
    const { kitchenBounds, tileSize } = GAME_CONFIG.world;
    void kitchenBounds;

    const wallCoords: { x: number; z: number }[] = [];
    const nsX = [4.16, 6.08, 8.0, 9.92, 11.84];
    for (const ax of nsX) {
      wallCoords.push({ x: ax, z: -9.92 }, { x: -ax, z: -9.92 });
      wallCoords.push({ x: ax, z: 9.92 }, { x: -ax, z: 9.92 });
    }
    const weZ = [4.16, 6.08, 8.0];
    for (const az of weZ) {
      wallCoords.push({ x: -11.84, z: az }, { x: -11.84, z: -az });
      wallCoords.push({ x: 11.84, z: az }, { x: 11.84, z: -az });
    }

    const blockSize = logicalSizeToMeters(tileSize); // 1.92m
    const wallHeight = 1.65;
    const wallMat = assets.getPbrMaterial('kitchen_wall', {
      key: 'stone_wall',
      color: 0x6b7280,
      hasAlbedo: true,
      hasNormal: true,
      hasRoughness: true,
    });
    const instancedWalls = new THREE.InstancedMesh(
      new THREE.BoxGeometry(blockSize, wallHeight, blockSize),
      wallMat,
      wallCoords.length,
    );
    instancedWalls.castShadow = true;
    instancedWalls.receiveShadow = true;

    const dummy = new THREE.Object3D();
    wallCoords.forEach((wc, idx) => {
      dummy.position.set(wc.x, wallHeight / 2, wc.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      instancedWalls.setMatrixAt(idx, dummy.matrix);
      physics.addStaticBox(wc.x, wc.z, blockSize / 2, blockSize / 2, wallHeight + 0.6);
    });
    instancedWalls.instanceMatrix.needsUpdate = true;
    scene.add(instancedWalls);

    // Gate pillars, lintels, braziers, and warm torch lanterns flanking the 4 symmetric gates
    const gateOffsets: [number, number][] = [
      [-3.6, -9.92],
      [3.6, -9.92],
      [-3.6, 9.92],
      [3.6, 9.92],
      [-11.84, -3.6],
      [-11.84, 3.6],
      [11.84, -3.6],
      [11.84, 3.6],
    ];

    const instPillars = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.95, 2.5, 0.95),
      wallMat,
      gateOffsets.length,
    );
    instPillars.castShadow = true;
    instPillars.receiveShadow = true;
    gateOffsets.forEach(([px, pz], idx) => {
      dummy.position.set(px, 1.25, pz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      instPillars.setMatrixAt(idx, dummy.matrix);
      physics.addStaticBox(px, pz, 0.48, 0.48, 2.5);
    });
    instPillars.instanceMatrix.needsUpdate = true;
    scene.add(instPillars);

    const lintelMat = assets.getPbrMaterial('gate_lintel', {
      key: 'stone_wall',
      color: 0x78716c,
      roughness: 0.85,
      hasAlbedo: true,
      hasNormal: true,
      hasRoughness: true,
    });
    const lintelDefs: [number, number, number][] = [
      [0, -9.92, 0],
      [0, 9.92, 0],
      [-11.84, 0, Math.PI / 2],
      [11.84, 0, Math.PI / 2],
    ];
    const instLintels = new THREE.InstancedMesh(
      new THREE.BoxGeometry(8.2, 0.42, 1.05),
      lintelMat,
      lintelDefs.length,
    );
    instLintels.castShadow = true;
    instLintels.receiveShadow = true;
    lintelDefs.forEach(([lx, lz, rotY], idx) => {
      dummy.position.set(lx, 2.71, lz);
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      instLintels.setMatrixAt(idx, dummy.matrix);
    });
    instLintels.instanceMatrix.needsUpdate = true;
    scene.add(instLintels);

    const brazierMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.35,
      roughness: 0.45,
    });
    const instBraziers = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.26, 0.18, 0.16, 10),
      brazierMat,
      gateOffsets.length,
    );
    gateOffsets.forEach(([bx, bz], idx) => {
      dummy.position.set(bx, 2.98, bz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      instBraziers.setMatrixAt(idx, dummy.matrix);
    });
    instBraziers.instanceMatrix.needsUpdate = true;
    scene.add(instBraziers);

    const torchMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xea580c,
      emissiveIntensity: 1.8,
      roughness: 0.3,
    });
    const instTorches = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.24, 10, 8),
      torchMat,
      gateOffsets.length,
    );
    gateOffsets.forEach(([gx, gz], idx) => {
      dummy.position.set(gx, 3.12, gz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      instTorches.setMatrixAt(idx, dummy.matrix);
    });
    instTorches.instanceMatrix.needsUpdate = true;
    scene.add(instTorches);
  }

  private static buildScenicPerimeter(
    scene: THREE.Scene,
    assets: AssetRegistry,
  ): void {
    const hw = WORLD_WIDTH_METERS / 2 - 2;
    const hd = WORLD_DEPTH_METERS / 2 - 2;
    const rockMat = assets.getPbrMaterial('scenic_rock', {
      key: 'volcanic',
      color: 0x57534e,
      hasAlbedo: true,
      hasNormal: true,
      hasRoughness: true,
    });

    const perimeterCoords: [number, number, number][] = [];
    for (let i = 0; i < 24; i++) {
      const angle = (i / 24) * Math.PI * 2;
      const rx = Math.cos(angle) * (hw - 1.5);
      const rz = Math.sin(angle) * (hd - 1.5);
      const scale = 1.1 + (i % 4) * 0.45;
      perimeterCoords.push([rx, rz, scale]);
    }

    const instRocks = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(1.1, 0),
      rockMat,
      perimeterCoords.length,
    );
    instRocks.castShadow = true;
    instRocks.receiveShadow = true;

    const dummy = new THREE.Object3D();
    perimeterCoords.forEach(([x, z, s], idx) => {
      dummy.position.set(x, s * 0.55, z);
      dummy.rotation.set(idx * 0.5, idx * 1.1, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      instRocks.setMatrixAt(idx, dummy.matrix);
    });
    instRocks.instanceMatrix.needsUpdate = true;
    scene.add(instRocks);
  }
}
