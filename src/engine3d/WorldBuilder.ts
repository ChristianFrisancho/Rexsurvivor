import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GAME_CONFIG } from '../config/gameConfig';
import { logicalSizeToMeters } from '../domain/worldCoordinates';
import type { AssetRegistry } from './AssetRegistry';
import type { PhysicsWorld } from './PhysicsWorld';
import { FoliageMotion } from './FoliageMotion';
import { SkyDomeBuilder, type RealmId } from './SkyDomeBuilder';

export interface WorldEnvironmentHandles {
  foliage: FoliageMotion;
  updateCoreLight: (charge: number, time: number) => void;
  dirLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  skyDome: SkyDomeBuilder;
  overworldGroup: THREE.Group;
  pmremTarget: THREE.WebGLRenderTarget | null;
  updateLightsTarget: (x: number, z: number) => void;
  setRealmAtmosphere: (realm: RealmId) => void;
  setMeteorUrgency: (urgency01: number) => void;
  updateAtmosphere: (timeSec: number, camX: number, camZ: number) => void;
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
    const skyDome = new SkyDomeBuilder(scene);

    let pmremTarget: THREE.WebGLRenderTarget | null = null;
    if (useEnvironmentIbl) {
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      pmremTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
      scene.environment = pmremTarget.texture;
      scene.environmentIntensity = 0.38;
      pmremGenerator.dispose();
    } else {
      scene.environment = null;
    }

    const hemiLight = new THREE.HemisphereLight(
      0xfff3d6,
      0x3b4252,
      useEnvironmentIbl ? 1.25 : 1.55,
    );
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xfff0cc, 2.3);
    dirLight.position.set(18, 30, 18);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(shadowMapSize, shadowMapSize);
    dirLight.shadow.camera.near = 4;
    dirLight.shadow.camera.far = 90;
    dirLight.shadow.camera.left = -28;
    dirLight.shadow.camera.right = 28;
    dirLight.shadow.camera.top = 28;
    dirLight.shadow.camera.bottom = -28;
    dirLight.shadow.bias = -0.0005;
    dirLight.shadow.normalBias = 0.03;
    scene.add(dirLight);
    scene.add(dirLight.target);

    const coreLight = new THREE.PointLight(0x38bdf8, 1.1, 8, 2);
    coreLight.position.set(0, 2.8, 0);

    skyDome.setRealmAtmosphere('OVERWORLD', scene, hemiLight, dirLight);

    const overworldGroup = new THREE.Group();
    scene.add(overworldGroup);
    overworldGroup.add(coreLight);

    WorldBuilder.buildOpenWorldFloors(overworldGroup, assets);
    WorldBuilder.buildKitchenWallsAndGarlands(overworldGroup, assets, physics);
    WorldBuilder.buildWestVolcanicRiverAndBridges(overworldGroup, assets, physics);
    WorldBuilder.buildNorthCrystalStreamAndBridge(overworldGroup, assets, physics);
    WorldBuilder.buildSouthFossilCanyonArches(overworldGroup, assets);
    WorldBuilder.buildEastTempleRuinsProps(overworldGroup, assets);
    const foliage = WorldBuilder.buildTreesAndFoliage(overworldGroup);
    WorldBuilder.buildHorizonLandmarks(overworldGroup, assets);

    const updateLightsTarget = (tx: number, tz: number) => {
      dirLight.position.set(tx + 18, 30, tz + 18);
      dirLight.target.position.set(tx, 0, tz);
      dirLight.target.updateMatrixWorld();
    };

    const setRealmAtmosphere = (realm: RealmId) => {
      skyDome.setRealmAtmosphere(realm, scene, hemiLight, dirLight);
    };

    const setMeteorUrgency = (urgency01: number) => {
      skyDome.setMeteorUrgency(urgency01, scene, hemiLight, dirLight);
    };

    const updateAtmosphere = (timeSec: number, camX: number, camZ: number) => {
      skyDome.update(timeSec, camX, camZ);
    };

    return {
      foliage,
      updateCoreLight(charge, time) {
        coreLight.intensity = 1.1 + charge * 0.012 + Math.sin(time * 4) * 0.08;
      },
      dirLight,
      hemiLight,
      skyDome,
      overworldGroup,
      pmremTarget,
      updateLightsTarget,
      setRealmAtmosphere,
      setMeteorUrgency,
      updateAtmosphere,
      dispose: () => {
        foliage.dispose();
        skyDome.dispose();
        pmremTarget?.dispose();
      },
    };
  }

  private static buildOpenWorldFloors(group: THREE.Group, assets: AssetRegistry): void {
    const { halfWidth: hw, halfDepth: hd } = GAME_CONFIG.openWorld; // 68m x 54m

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
      if (texKey === 'kitchen_tile') {
        mat.color.setHex(0xd6c8b5);
        mat.roughness = 0.96;
      }
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(cx, 0, cz);
      mesh.receiveShadow = true;
      group.add(mesh);
    };

    // Exact non-overlapping 5-region floor mosaic across 136m x 108m valley (ZERO Z-fighting!)
    // Center Taquería: 24m x 20m (-12..12, -10..10)
    addFloor(0, 0, 24, 20, 'kitchen_tile', 0xe6be83, 8, 7);
    // West Volcanic Caldera: x -68..-12 (w 56m), z -54..54 (d 108m)
    addFloor(-(12 + hw) / 2, 0, hw - 12, hd * 2, 'volcanic', 0x4b2e2b, 18, 34);
    // East Pyramid Ruins: x 12..68 (w 56m), z -54..54 (d 108m)
    addFloor((12 + hw) / 2, 0, hw - 12, hd * 2, 'ruins', 0x5c6473, 18, 34);
    // North Crystal Jungle: x -12..12 (w 24m), z -54..-10 (d 44m)
    addFloor(0, -(10 + hd) / 2, 24, hd - 10, 'forest', 0x2b3a2e, 8, 14);
    // South Fossil Canyon: x -12..12 (w 24m), z 10..54 (d 44m)
    addFloor(0, (10 + hd) / 2, 24, hd - 10, 'canyon', 0x9a4e36, 8, 14);

    // Stone walkways connecting all 4 gates deep into outer valley
    const pathMat = assets.getPbrMaterial('walkway_ruins', {
      key: 'ruins',
      color: 0x64748b,
      hasAlbedo: true,
      hasNormal: true,
      hasRoughness: true,
      repeatX: 6,
      repeatY: 1,
    });
    const sandstonePath = assets.getPbrMaterial('walkway_sandstone', {
      key: 'sandstone',
      color: 0xb45309,
      hasAlbedo: true,
      hasNormal: true,
      hasRoughness: true,
      repeatX: 5,
      repeatY: 1,
    });

    const addPath = (cx: number, cz: number, w: number, d: number, mat = pathMat) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.03, d), mat);
      m.position.set(cx, 0.015, cz);
      m.receiveShadow = true;
      group.add(m);
    };

    // West volcanic stone road + branch toward West Portal (-48, -12)
    addPath(-23, 0, 22, 3.6);
    addPath(-44, 0, 12, 3.6);
    addPath(-44, -12, 12, 3.6);
    // East sandstone road + branch to East Portal (48, -12)
    addPath(30, 0, 36, 3.6, sandstonePath);
    addPath(45, -6, 4.2, 14, sandstonePath);
    // North forest path to North Portal (0, -40)
    addPath(0, -25, 4.2, 30);
    // South canyon trail
    addPath(0, 29, 4.4, 38, sandstonePath);
  }

  private static buildKitchenWallsAndGarlands(
    group: THREE.Group,
    assets: AssetRegistry,
    physics: PhysicsWorld,
  ): void {
    const { tileSize } = GAME_CONFIG.world;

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
    group.add(instancedWalls);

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
      new THREE.BoxGeometry(0.95, 2.6, 0.95),
      wallMat,
      gateOffsets.length,
    );
    instPillars.castShadow = true;
    instPillars.receiveShadow = true;
    gateOffsets.forEach(([px, pz], idx) => {
      dummy.position.set(px, 1.3, pz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      instPillars.setMatrixAt(idx, dummy.matrix);
      physics.addStaticBox(px, pz, 0.48, 0.48, 2.6);
    });
    instPillars.instanceMatrix.needsUpdate = true;
    group.add(instPillars);

    const lintelMat = assets.getPbrMaterial('gate_lintel', {
      key: 'sandstone',
      color: 0xb45309,
      roughness: 0.78,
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
      new THREE.BoxGeometry(8.2, 0.44, 1.08),
      lintelMat,
      lintelDefs.length,
    );
    instLintels.castShadow = true;
    instLintels.receiveShadow = true;
    lintelDefs.forEach(([lx, lz, rotY], idx) => {
      dummy.position.set(lx, 2.82, lz);
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      instLintels.setMatrixAt(idx, dummy.matrix);
    });
    instLintels.instanceMatrix.needsUpdate = true;
    group.add(instLintels);

    // Gate braziers & warm torches + festive Papel Picado fiesta bunting across each arch
    const brazierMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.42,
      roughness: 0.45,
    });
    const instBraziers = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.28, 0.18, 0.18, 10),
      brazierMat,
      gateOffsets.length,
    );
    gateOffsets.forEach(([bx, bz], idx) => {
      dummy.position.set(bx, 3.12, bz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      instBraziers.setMatrixAt(idx, dummy.matrix);
    });
    instBraziers.instanceMatrix.needsUpdate = true;
    group.add(instBraziers);

    const torchMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xea580c,
      emissiveIntensity: 1.9,
      roughness: 0.25,
    });
    const instTorches = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.26, 10, 8),
      torchMat,
      gateOffsets.length,
    );
    gateOffsets.forEach(([gx, gz], idx) => {
      dummy.position.set(gx, 3.28, gz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      instTorches.setMatrixAt(idx, dummy.matrix);
    });
    instTorches.instanceMatrix.needsUpdate = true;
    group.add(instTorches);

    // Colorful Papel Picado pennants hung below each gate lintel (y = 2.48m, clear of dinos!)
    const fiestaPalette = [0xf43f5e, 0xfacc15, 0x22d3ee, 0x4ade80, 0xf97316];
    const flagGeo = new THREE.ConeGeometry(0.24, 0.34, 3);
    const flagMats = fiestaPalette.map(
      (hex) =>
        new THREE.MeshStandardMaterial({
          color: hex,
          emissive: hex,
          emissiveIntensity: 0.22,
          roughness: 0.55,
        }),
    );
    for (const [lx, lz, rotY] of lintelDefs) {
      const arch = new THREE.Group();
      arch.position.set(lx, 2.48, lz);
      arch.rotation.y = rotY;
      for (let i = -4; i <= 4; i++) {
        const sag = (1 - (i * i) / 20) * -0.14;
        const flag = new THREE.Mesh(flagGeo, flagMats[Math.abs(i) % flagMats.length]);
        flag.rotation.x = Math.PI;
        flag.position.set(i * 0.66, sag, 0);
        arch.add(flag);
      }
      group.add(arch);
    }
  }

  private static buildWestVolcanicRiverAndBridges(
    group: THREE.Group,
    assets: AssetRegistry,
    physics: PhysicsWorld,
  ): void {
    // Glowing lava river at x = -36 (spans z = -54..54), crossed by bridges at z = 0 & z = -12
    const lavaMat = assets.getPbrMaterial('west_lava_river', {
      key: 'lava',
      color: 0xf97316,
      emissive: 0xea580c,
      emissiveIntensity: 1.05,
      roughness: 0.45,
      hasAlbedo: true,
      hasNormal: true,
      repeatX: 2,
      repeatY: 16,
    });
    const river = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.06, 106), lavaMat);
    river.position.set(-36, 0.03, 0);
    group.add(river);

    const bridgeMat = assets.getPbrMaterial('bridge_stone', {
      key: 'stone_wall',
      color: 0x64748b,
      hasAlbedo: true,
      hasNormal: true,
      hasRoughness: true,
      repeatX: 2,
      repeatY: 2,
    });
    // Two sturdy walkable stone bridges at z = 0 and z = -12
    for (const bz of [0, -12]) {
      const deck = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.14, 5.4), bridgeMat);
      deck.position.set(-36, 0.07, bz);
      deck.castShadow = true;
      deck.receiveShadow = true;
      group.add(deck);

      for (const side of [-1, 1] as const) {
        const curb = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.36, 0.36), bridgeMat);
        curb.position.set(-36, 0.24, bz + side * 2.55);
        curb.castShadow = true;
        group.add(curb);
      }
    }

    // Physics barriers ONLY along open lava water segments (keep both bridge corridors wide open!)
    // Open spans: z = -54..-15 (c -34.5, h 19.5), z = -9..-3 (c -6, h 3), z = 3..54 (c 28.5, h 25.5)
    physics.addStaticBox(-36, -34.5, 1.9, 19.3, 2.5);
    physics.addStaticBox(-36, -6.0, 1.9, 2.8, 2.5);
    physics.addStaticBox(-36, 28.5, 1.9, 25.3, 2.5);
  }

  private static buildNorthCrystalStreamAndBridge(
    group: THREE.Group,
    assets: AssetRegistry,
    physics: PhysicsWorld,
  ): void {
    const waterMat = assets.getPbrMaterial('north_stream_ice', {
      key: 'ice',
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.42,
      roughness: 0.18,
      hasAlbedo: true,
      hasNormal: true,
      repeatX: 5,
      repeatY: 1,
    });
    const stream = new THREE.Mesh(new THREE.BoxGeometry(24, 0.05, 3.6), waterMat);
    stream.position.set(0, 0.025, -24);
    group.add(stream);

    const woodMat = assets.getPbrMaterial('wood', {
      key: 'wood',
      color: 0xa16207,
      hasAlbedo: true,
      hasNormal: true,
      hasRoughness: true,
    });
    // Wide timber plank bridge centered at x = 0 (-3.2..3.2)
    for (let i = -3; i <= 3; i++) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.12, 0.52), woodMat);
      plank.position.set(0, 0.08, -24 + i * 0.62);
      plank.castShadow = true;
      plank.receiveShadow = true;
      group.add(plank);
    }
    for (const side of [-1, 1] as const) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.36, 4.8), woodMat);
      rail.position.set(side * 2.75, 0.24, -24);
      group.add(rail);
    }

    // Stream physics barriers strictly flanking the bridge sides
    physics.addStaticBox(-7.8, -24, 4.4, 1.5, 2.5);
    physics.addStaticBox(7.8, -24, 4.4, 1.5, 2.5);
  }

  private static buildSouthFossilCanyonArches(
    group: THREE.Group,
    assets: AssetRegistry,
  ): void {
    const boneMat = new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      roughness: 0.52,
    });
    const sandstoneMat = assets.getPbrMaterial('canyon_pillars', {
      key: 'sandstone',
      color: 0xc2410c,
      roughness: 0.76,
      hasAlbedo: true,
      hasNormal: true,
      hasRoughness: true,
    });

    // Walkable Giant Dinosaur Ribcage Arches spanning overhead across South Canyon road
    for (const az of [22, 36]) {
      for (const side of [-1, 1] as const) {
        const rib = new THREE.Mesh(
          new THREE.TorusGeometry(5.4, 0.34, 8, 18, Math.PI * 0.45),
          boneMat,
        );
        rib.position.set(side * 0.2, 0.2, az);
        rib.rotation.y = side === 1 ? 0 : Math.PI;
        rib.castShadow = true;
        group.add(rib);
      }
      const vertebra = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.1, 8), boneMat);
      vertebra.position.set(0, 5.55, az);
      vertebra.rotation.x = Math.PI / 2;
      group.add(vertebra);
    }

    // Canyon mesa hoodoo spires along eastern/western margins of South Canyon
    const hoodoos: [number, number, number][] = [
      [-10.2, 18, 3.2],
      [10.2, 24, 3.8],
      [-10.4, 38, 4.4],
      [10.4, 45, 3.6],
    ];
    for (const [hx, hz, hh] of hoodoos) {
      const mesa = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.7, hh, 7), sandstoneMat);
      mesa.position.set(hx, hh / 2, hz);
      mesa.castShadow = true;
      mesa.receiveShadow = true;
      group.add(mesa);
    }
  }

  private static buildEastTempleRuinsProps(
    group: THREE.Group,
    assets: AssetRegistry,
  ): void {
    const sandstoneMat = assets.getPbrMaterial('east_columns', {
      key: 'sandstone',
      color: 0xd97706,
      roughness: 0.72,
      hasAlbedo: true,
      hasNormal: true,
      hasRoughness: true,
    });
    const colPositions: [number, number, number][] = [
      [38, -24, 4.2],
      [56, -24, 5.2],
      [58, 18, 4.8],
      [38, 28, 3.6],
      [60, -2, 5.4],
    ];
    for (const [cx, cz, ch] of colPositions) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.75, ch, 10), sandstoneMat);
      col.position.set(cx, ch / 2, cz);
      col.castShadow = true;
      col.receiveShadow = true;
      group.add(col);
    }

    // glowing cyan crystal spire cluster in North Crystal Jungle edges
    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.75,
      roughness: 0.15,
    });
    const crystalSpots: [number, number, number][] = [
      [-9.5, -34, 1.4],
      [9.5, -32, 1.6],
      [-9.2, -46, 1.9],
      [9.6, -48, 1.7],
    ];
    for (const [kx, kz, sc] of crystalSpots) {
      const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.75 * sc, 0), crystalMat);
      shard.scale.set(0.75, 1.85, 0.75);
      shard.position.set(kx, sc * 1.1, kz);
      shard.rotation.z = kx < 0 ? -0.18 : 0.18;
      shard.castShadow = true;
      group.add(shard);
    }
  }

  private static buildTreesAndFoliage(group: THREE.Group): FoliageMotion {
    const palmSpots: [number, number][] = [
      [-20, -22],
      [-28, -36],
      [-50, -34],
      [-58, -18],
      [-56, 18],
      [-48, 36],
      [-26, 26],
      [-22, 42],
      [20, -24],
      [34, -36],
      [54, -38],
      [62, -22],
      [60, 22],
      [48, 36],
      [22, 34],
      [34, 42],
      [-9, -18],
      [9, -18],
      [-9, -30],
      [9, -30],
      [-60, 2],
      [62, 6],
      [-52, -44],
      [50, -44],
    ];

    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.65 });

    const trunks = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.18, 0.34, 3.2, 8),
      trunkMat,
      palmSpots.length,
    );
    trunks.castShadow = true;
    const crowns = new THREE.InstancedMesh(
      new THREE.ConeGeometry(1.55, 1.25, 7),
      leafMat,
      palmSpots.length,
    );
    crowns.castShadow = true;

    const dummy = new THREE.Object3D();
    palmSpots.forEach(([px, pz], idx) => {
      const hScale = 0.85 + (idx % 4) * 0.18;
      dummy.position.set(px, 1.6 * hScale, pz);
      dummy.rotation.set(0, idx * 0.7, (idx % 2 === 0 ? 1 : -1) * 0.06);
      dummy.scale.set(1, hScale, 1);
      dummy.updateMatrix();
      trunks.setMatrixAt(idx, dummy.matrix);
    });
    trunks.instanceMatrix.needsUpdate = true;
    group.add(trunks, crowns);
    return new FoliageMotion(crowns, palmSpots);
  }

  private static buildHorizonLandmarks(group: THREE.Group, assets: AssetRegistry): void {
    const volcanicMat = assets.getPbrMaterial('horizon_volcanic', {
      key: 'volcanic',
      color: 0x44403c,
      hasAlbedo: true,
      hasNormal: true,
      repeatX: 6,
      repeatY: 6,
    });
    const sandstoneMat = assets.getPbrMaterial('horizon_sandstone', {
      key: 'sandstone',
      color: 0xd97706,
      hasAlbedo: true,
      hasNormal: true,
      repeatX: 6,
      repeatY: 4,
    });

    // 1. NW Towering Erupting Volcano (x = -96, z = -72)
    const volcanoGroup = new THREE.Group();
    volcanoGroup.position.set(-96, 0, -72);
    const vCone = new THREE.Mesh(new THREE.ConeGeometry(38, 40, 14, 1, true), volcanicMat);
    vCone.position.y = 20;
    const vCaldera = new THREE.Mesh(
      new THREE.CylinderGeometry(8.5, 11, 4, 14),
      new THREE.MeshStandardMaterial({
        color: 0xf97316,
        emissive: 0xea580c,
        emissiveIntensity: 1.6,
        roughness: 0.4,
      }),
    );
    vCaldera.position.y = 38.2;
    const vGlow = new THREE.Mesh(
      new THREE.ConeGeometry(12, 22, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.25,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    vGlow.position.y = 48;
    volcanoGroup.add(vCone, vCaldera, vGlow);
    group.add(volcanoGroup);

    // 2. East Monumental Stepped Mayan Sun Pyramid (x = 104, z = -12)
    const pyramidGroup = new THREE.Group();
    pyramidGroup.position.set(104, 0, -12);
    const stepWidths = [36, 29, 22, 16, 10];
    stepWidths.forEach((w, idx) => {
      const h = 4.5;
      const tier = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), sandstoneMat);
      tier.position.y = idx * h + h / 2;
      tier.castShadow = true;
      tier.receiveShadow = true;
      pyramidGroup.add(tier);
    });
    // Sun temple shrine atop pyramid
    const shrine = new THREE.Mesh(
      new THREE.BoxGeometry(6.5, 4.2, 6.5),
      new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: 0xd97706,
        emissiveIntensity: 0.45,
        metalness: 0.65,
        roughness: 0.28,
      }),
    );
    shrine.position.y = stepWidths.length * 4.5 + 2.1;
    pyramidGroup.add(shrine);
    group.add(pyramidGroup);

    // 3. North Giant Crystal Spires & Waterfall Cliff (x = 0, z = -88)
    const cliff = new THREE.Mesh(new THREE.BoxGeometry(40, 14, 14), volcanicMat);
    cliff.position.set(0, 7, -92);
    const waterfall = new THREE.Mesh(
      new THREE.PlaneGeometry(8.5, 14),
      new THREE.MeshBasicMaterial({
        color: 0x67e8f9,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
      }),
    );
    waterfall.position.set(0, 7, -84.8);
    group.add(cliff, waterfall);

    const bigCrystalMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x0891b2,
      emissiveIntensity: 0.8,
      roughness: 0.14,
    });
    for (const [cx, cz, ch] of [
      [-14, -82, 12],
      [15, -82, 14],
      [-26, -78, 10],
      [28, -76, 11],
    ]) {
      const spire = new THREE.Mesh(new THREE.ConeGeometry(4.2, ch, 6), bigCrystalMat);
      spire.position.set(cx, ch / 2, cz);
      spire.rotation.z = cx < 0 ? -0.14 : 0.14;
      group.add(spire);
    }

    // 4. Full 360-degree distant mountain ridge silhouettes (zero void horizon!)
    const ridgeCount = 32;
    const mountainGeo = new THREE.ConeGeometry(20, 17, 6);
    const mountainInst = new THREE.InstancedMesh(mountainGeo, volcanicMat, ridgeCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < ridgeCount; i++) {
      const a = (i / ridgeCount) * Math.PI * 2;
      const r = 118 + (i % 3) * 14;
      const sx = 0.8 + (i % 4) * 0.25;
      const sy = 0.7 + ((i * 7) % 5) * 0.24;
      dummy.position.set(Math.cos(a) * r, 8.5 * sy, Math.sin(a) * r);
      dummy.rotation.set(0, a, 0);
      dummy.scale.set(sx, sy, sx);
      dummy.updateMatrix();
      mountainInst.setMatrixAt(i, dummy.matrix);
    }
    mountainInst.instanceMatrix.needsUpdate = true;
    group.add(mountainInst);

    // Scenic outer-border boulder trim around playable 136m x 108m boundary
    const { halfWidth: hw, halfDepth: hd } = GAME_CONFIG.openWorld;
    const rockCount = 36;
    const instRocks = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(1.4, 0),
      volcanicMat,
      rockCount,
    );
    for (let i = 0; i < rockCount; i++) {
      const a = (i / rockCount) * Math.PI * 2;
      const rx = Math.cos(a) * (hw + 1.4);
      const rz = Math.sin(a) * (hd + 1.4);
      const s = 1.2 + (i % 4) * 0.5;
      dummy.position.set(rx, s * 0.6, rz);
      dummy.rotation.set(i * 0.5, i * 1.1, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      instRocks.setMatrixAt(i, dummy.matrix);
    }
    instRocks.instanceMatrix.needsUpdate = true;
    group.add(instRocks);
  }
}
