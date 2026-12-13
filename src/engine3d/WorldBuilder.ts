import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GAME_CONFIG } from '../config/gameConfig';
import { logicalSizeToMeters } from '../domain/worldCoordinates';
import {
  getNorthCrystalStreamZ,
  getValleyBoundaryPoint,
  getValleyBoundaryPolygon,
  getWestLavaRiverX,
} from '../domain/worldShape';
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

function scaleShapeGeometryUVs(geo: THREE.BufferGeometry, tileMeters: number): void {
  const uv = geo.attributes.uv;
  if (!uv) return;
  const inv = 1 / tileMeters;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * inv, uv.getY(i) * inv);
  }
  uv.needsUpdate = true;
}

function createPolygonFloorGeometry(
  points: readonly { x: number; z: number }[],
  tileMeters: number,
): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(points[0].x, -points[0].z);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i].x, -points[i].z);
  }
  shape.closePath();
  const geo = new THREE.ShapeGeometry(shape);
  scaleShapeGeometryUVs(geo, tileMeters);
  return geo;
}

function createSplineBiomeGeometry(
  controlPts: readonly [number, number][],
  tileMeters: number,
  segments = 64,
): THREE.ShapeGeometry {
  const curve = new THREE.CatmullRomCurve3(
    controlPts.map(([wx, wz]) => new THREE.Vector3(wx, 0, wz)),
    true,
    'catmullrom',
    0.55,
  );
  const sampled = curve.getPoints(segments).map((v) => ({ x: v.x, z: v.z }));
  return createPolygonFloorGeometry(sampled, tileMeters);
}

function createChamferedRectPoints(
  halfW: number,
  halfD: number,
  chamfer: number,
): { x: number; z: number }[] {
  const c = Math.min(chamfer, halfW * 0.45, halfD * 0.45);
  return [
    { x: -halfW + c, z: -halfD },
    { x: halfW - c, z: -halfD },
    { x: halfW, z: -halfD + c },
    { x: halfW, z: halfD - c },
    { x: halfW - c, z: halfD },
    { x: -halfW + c, z: halfD },
    { x: -halfW, z: halfD - c },
    { x: -halfW, z: -halfD + c },
  ];
}

function createRibbonGeometry(
  points: readonly THREE.Vector3[],
  width: number,
  yHeight = 0.026,
  uvRepeatLength = 4.0,
): THREE.BufferGeometry {
  const count = points.length;
  const positions = new Float32Array(count * 2 * 3);
  const uvs = new Float32Array(count * 2 * 2);
  const indices: number[] = [];

  let accumDist = 0;
  for (let i = 0; i < count; i++) {
    const p = points[i];
    if (i > 0) {
      accumDist += p.distanceTo(points[i - 1]);
    }
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(count - 1, i + 1)];
    const tx = next.x - prev.x;
    const tz = next.z - prev.z;
    const len = Math.hypot(tx, tz) || 1;
    const nx = -tz / len;
    const nz = tx / len;
    const half = width * 0.5;

    const vi = i * 6;
    positions[vi] = p.x + nx * half;
    positions[vi + 1] = yHeight;
    positions[vi + 2] = p.z + nz * half;
    positions[vi + 3] = p.x - nx * half;
    positions[vi + 4] = yHeight;
    positions[vi + 5] = p.z - nz * half;

    const uvi = i * 4;
    const vCoord = accumDist / uvRepeatLength;
    uvs[uvi] = 0;
    uvs[uvi + 1] = vCoord;
    uvs[uvi + 2] = 1;
    uvs[uvi + 3] = vCoord;

    if (i < count - 1) {
      const a = i * 2;
      const b = i * 2 + 1;
      const c = (i + 1) * 2;
      const d = (i + 1) * 2 + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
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
    WorldBuilder.buildSouthFossilCanyonArches(overworldGroup, assets, physics);
    WorldBuilder.buildEastTempleRuinsProps(overworldGroup, assets, physics);
    const foliage = WorldBuilder.buildTreesAndFoliage(overworldGroup, physics);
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
    const getMat = (id: string, key: string, color: number, roughness = 0.85) => {
      const mat = assets.getPbrMaterial(id, {
        key,
        color,
        roughness,
        hasAlbedo: true,
        hasNormal: true,
        hasRoughness: true,
        repeatX: 1,
        repeatY: 1,
      });
      return mat;
    };

    // 1. Base organic earth valley extending slightly beneath perimeter cliffs
    const basePoly = getValleyBoundaryPolygon(64, -14);
    const baseGeo = createPolygonFloorGeometry(basePoly, 4.6);
    const baseMat = getMat('floor_organic_base', 'volcanic', 0x3b2d28, 0.92);
    baseMat.color.setHex(0xb8a398);
    const baseMesh = new THREE.Mesh(baseGeo, baseMat);
    baseMesh.rotation.x = -Math.PI / 2;
    baseMesh.position.y = 0;
    baseMesh.receiveShadow = true;
    group.add(baseMesh);

    // 2. Four overlapping organic curved biome islands (staggered y heights prevent Z-fighting)
    const addBiomeLobe = (
      id: string,
      key: string,
      color: number,
      controlPts: [number, number][],
      yLevel: number,
      tileMeters: number,
    ) => {
      const mat = getMat(id, key, color, 0.88);
      if (key === 'kitchen_tile') {
        mat.color.setHex(0xd6c8b5);
        mat.roughness = 0.95;
      }
      const mesh = new THREE.Mesh(createSplineBiomeGeometry(controlPts, tileMeters), mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = yLevel;
      mesh.receiveShadow = true;
      group.add(mesh);
    };

    // West Volcanic Caldera (curved organic western basin)
    addBiomeLobe(
      'floor_volcanic',
      'volcanic',
      0x4b2e2b,
      [
        [-11, -18],
        [-22, -39],
        [-48, -42],
        [-68, -22],
        [-71, 2],
        [-64, 28],
        [-43, 44],
        [-20, 39],
        [-11, 16],
      ],
      0.008,
      4.2,
    );

    // East Sun Ruins Terrace (sweeping sandstone & ancient stone plateau)
    addBiomeLobe(
      'floor_ruins',
      'ruins',
      0x5c6473,
      [
        [11, -17],
        [24, -40],
        [52, -39],
        [69, -18],
        [72, 4],
        [65, 29],
        [44, 43],
        [21, 38],
        [11, 17],
      ],
      0.011,
      4.2,
    );

    // North Crystal Emerald Oasis
    addBiomeLobe(
      'floor_forest',
      'forest',
      0x2b3a2e,
      [
        [-24, -12],
        [-27, -33],
        [-15, -52],
        [0, -58],
        [16, -52],
        [26, -34],
        [23, -12],
        [0, -9],
      ],
      0.014,
      3.8,
    );

    // South Fossil Badlands Canyon
    addBiomeLobe(
      'floor_canyon',
      'canyon',
      0x9a4e36,
      [
        [-25, 13],
        [-26, 35],
        [-14, 52],
        [0, 57],
        [15, 52],
        [27, 36],
        [24, 13],
        [0, 9],
      ],
      0.017,
      4.0,
    );

    // 3. Softened chamfered Taquería terrace + courtyard
    const skirtMat = getMat('kitchen_skirt_sandstone', 'sandstone', 0xb45309, 0.82);
    const skirtMesh = new THREE.Mesh(
      createPolygonFloorGeometry(createChamferedRectPoints(13.4, 11.4, 3.6), 3.6),
      skirtMat,
    );
    skirtMesh.rotation.x = -Math.PI / 2;
    skirtMesh.position.y = 0.020;
    skirtMesh.receiveShadow = true;
    group.add(skirtMesh);

    const tileMat = getMat('floor_kitchen_tile', 'kitchen_tile', 0xe6be83, 0.95);
    tileMat.color.setHex(0xd6c8b5);
    const kitchenMesh = new THREE.Mesh(
      createPolygonFloorGeometry(createChamferedRectPoints(12.2, 10.2, 3.1), 3.0),
      tileMat,
    );
    kitchenMesh.rotation.x = -Math.PI / 2;
    kitchenMesh.position.y = 0.023;
    kitchenMesh.receiveShadow = true;
    group.add(kitchenMesh);

    // 4. Organic winding Catmull-Rom walkways radiating from the 4 Taquería gates
    const pathMat = getMat('walkway_ruins', 'ruins', 0x64748b, 0.82);
    const sandstonePath = getMat('walkway_sandstone', 'sandstone', 0xb45309, 0.8);

    const addCurvedPath = (
      waypoints: [number, number][],
      width: number,
      mat: THREE.Material,
    ) => {
      const curve = new THREE.CatmullRomCurve3(
        waypoints.map(([wx, wz]) => new THREE.Vector3(wx, 0, wz)),
        false,
        'catmullrom',
        0.5,
      );
      const pts = curve.getPoints(32);
      const ribbon = new THREE.Mesh(createRibbonGeometry(pts, width, 0.027, 3.6), mat);
      ribbon.receiveShadow = true;
      group.add(ribbon);
    };

    // West trail -> south lava bridge -> Magma Portal (-48, -12)
    addCurvedPath(
      [
        [-11.8, 0],
        [-21, 1.8],
        [-31, 0.6],
        [-36, 0],
        [-43, -4.5],
        [-48, -12],
      ],
      3.4,
      pathMat,
    );
    // West North-bridge shortcut (-36, -12)
    addCurvedPath(
      [
        [-26, -8],
        [-36, -12],
        [-48, -12],
      ],
      3.0,
      pathMat,
    );
    // East sandstone trail -> Sun Portal (48, -12)
    addCurvedPath(
      [
        [11.8, 0],
        [23, -1.6],
        [35, -4.2],
        [43.5, -8.5],
        [48, -12],
      ],
      3.5,
      sandstonePath,
    );
    // East southern ruins branch to puzzle plaza
    addCurvedPath(
      [
        [18, -0.8],
        [24.5, 4.0],
        [26, 9.5],
      ],
      3.0,
      sandstonePath,
    );
    // North crystal trail -> wooden bridge -> Crystal Portal (0, -40)
    addCurvedPath(
      [
        [0, -9.9],
        [-1.4, -17],
        [0, -24],
        [1.4, -32],
        [0, -40],
      ],
      3.6,
      pathMat,
    );
    // South fossil canyon trail -> ribcage arches -> south relic clearing
    addCurvedPath(
      [
        [0, 9.9],
        [1.5, 16],
        [0, 22],
        [-1.3, 29],
        [0, 36],
        [0, 44],
      ],
      3.8,
      sandstonePath,
    );
  }

  private static buildKitchenWallsAndGarlands(
    group: THREE.Group,
    assets: AssetRegistry,
    physics: PhysicsWorld,
  ): void {
    const { tileSize } = GAME_CONFIG.world;

    // Exclude the 4 extreme corners so we can sculpt round stone watchtowers instead of harsh square corners
    const wallCoords: { x: number; z: number }[] = [];
    const nsX = [4.16, 6.08, 8.0, 9.92];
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

    // 4 Cylindrical Stone Corner Watchtowers with terracotta caps (softens Taquería silhouette!)
    const lintelMat = assets.getPbrMaterial('gate_lintel', {
      key: 'sandstone',
      color: 0xb45309,
      roughness: 0.78,
      hasAlbedo: true,
      hasNormal: true,
      hasRoughness: true,
    });
    const corners: [number, number][] = [
      [-11.84, -9.92],
      [11.84, -9.92],
      [-11.84, 9.92],
      [11.84, 9.92],
    ];
    for (const [cx, cz] of corners) {
      const tower = new THREE.Mesh(
        new THREE.CylinderGeometry(1.24, 1.42, 2.2, 12),
        wallMat,
      );
      tower.position.set(cx, 1.1, cz);
      tower.castShadow = true;
      tower.receiveShadow = true;
      const cap = new THREE.Mesh(new THREE.ConeGeometry(1.48, 0.72, 12), lintelMat);
      cap.position.set(cx, 2.55, cz);
      cap.castShadow = true;
      group.add(tower, cap);
      physics.addStaticCylinder(cx, cz, 1.38, 2.8);
    }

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
      new THREE.CylinderGeometry(0.46, 0.54, 2.6, 10),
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
      physics.addStaticCylinder(px, pz, 0.54, 2.6);
    });
    instPillars.instanceMatrix.needsUpdate = true;
    group.add(instPillars);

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

    // Gate braziers & warm torches + colorful Papel Picado fiesta bunting across each arch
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
    // Organic S-curve lava river along getWestLavaRiverX(z), exact at bridges z = 0 and z = -12
    const lavaMat = assets.getPbrMaterial('west_lava_river', {
      key: 'lava',
      color: 0xf97316,
      emissive: 0xea580c,
      emissiveIntensity: 1.05,
      roughness: 0.45,
      hasAlbedo: true,
      hasNormal: true,
      repeatX: 1,
      repeatY: 1,
    });
    const riverPts: THREE.Vector3[] = [];
    for (let z = -45; z <= 45; z += 1.5) {
      riverPts.push(new THREE.Vector3(getWestLavaRiverX(z), 0, z));
    }
    const river = new THREE.Mesh(createRibbonGeometry(riverPts, 4.4, 0.035, 3.6), lavaMat);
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
    // Two sturdy walkable stone bridges at z = 0 and z = -12 (exact x = -36)
    for (const bz of [0, -12]) {
      const deck = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.14, 5.4), bridgeMat);
      deck.position.set(-36, 0.07, bz);
      deck.castShadow = true;
      deck.receiveShadow = true;
      group.add(deck);

      for (const side of [-1, 1] as const) {
        const curbZ = bz + side * 2.55;
        const curb = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.36, 0.36), bridgeMat);
        curb.position.set(-36, 0.24, curbZ);
        curb.castShadow = true;
        group.add(curb);
        // Solid bridge curb collider so dinos walk over bridges cleanly without sliding off sides
        physics.addStaticBox(-36, curbZ, 3.4, 0.22, 1.8);
      }
    }

    // Oriented river barrier segments following the S-curve, leaving both bridge corridors open
    const spans: [number, number][] = [
      [-45, -15.0],
      [-9.0, -3.0],
      [3.0, 45],
    ];
    for (const [zStart, zEnd] of spans) {
      const segs = Math.max(2, Math.ceil((zEnd - zStart) / 3.2));
      const step = (zEnd - zStart) / segs;
      for (let i = 0; i < segs; i++) {
        const z0 = zStart + i * step;
        const z1 = zStart + (i + 1) * step;
        const x0 = getWestLavaRiverX(z0);
        const x1 = getWestLavaRiverX(z1);
        const dx = x1 - x0;
        const dz = z1 - z0;
        const len = Math.hypot(dx, dz);
        const yawRad = Math.atan2(-dz, dx);
        physics.addStaticOrientedBox((x0 + x1) * 0.5, (z0 + z1) * 0.5, len * 0.5 + 0.2, 2.0, 2.5, yawRad);
      }
    }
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
      repeatX: 1,
      repeatY: 1,
    });
    const streamPts: THREE.Vector3[] = [];
    for (let x = -16; x <= 16; x += 1.0) {
      streamPts.push(new THREE.Vector3(x, 0, getNorthCrystalStreamZ(x)));
    }
    const stream = new THREE.Mesh(createRibbonGeometry(streamPts, 3.6, 0.032, 3.2), waterMat);
    group.add(stream);

    // Crystal spring boulder outcrops capping both ends of the North stream
    const springMat = assets.getPbrMaterial('stream_spring_rock', {
      key: 'stone_wall',
      color: 0x475569,
      hasAlbedo: true,
      hasNormal: true,
    });
    for (const endX of [-16.6, 16.6]) {
      const endZ = getNorthCrystalStreamZ(endX);
      const outcrop = new THREE.Mesh(new THREE.DodecahedronGeometry(1.35, 0), springMat);
      outcrop.position.set(endX, 0.85, endZ);
      outcrop.castShadow = true;
      group.add(outcrop);
      physics.addStaticCylinder(endX, endZ, 1.35, 2.6);
    }

    const woodMat = assets.getPbrMaterial('wood', {
      key: 'wood',
      color: 0xa16207,
      hasAlbedo: true,
      hasNormal: true,
      hasRoughness: true,
    });
    for (let i = -3; i <= 3; i++) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.12, 0.52), woodMat);
      plank.position.set(0, 0.08, -24 + i * 0.62);
      plank.castShadow = true;
      plank.receiveShadow = true;
      group.add(plank);
    }
    for (const side of [-1, 1] as const) {
      const railX = side * 2.75;
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.36, 4.8), woodMat);
      rail.position.set(railX, 0.24, -24);
      group.add(rail);
      physics.addStaticBox(railX, -24, 0.22, 2.4, 1.8);
    }

    // Oriented stream barriers flanking the wooden bridge
    const streamSpans: [number, number][] = [
      [-16.0, -3.1],
      [3.1, 16.0],
    ];
    for (const [xStart, xEnd] of streamSpans) {
      const segs = 4;
      const step = (xEnd - xStart) / segs;
      for (let i = 0; i < segs; i++) {
        const x0 = xStart + i * step;
        const x1 = xStart + (i + 1) * step;
        const z0 = getNorthCrystalStreamZ(x0);
        const z1 = getNorthCrystalStreamZ(x1);
        const dx = x1 - x0;
        const dz = z1 - z0;
        const len = Math.hypot(dx, dz);
        const yawRad = Math.atan2(-dz, dx);
        physics.addStaticOrientedBox((x0 + x1) * 0.5, (z0 + z1) * 0.5, len * 0.5 + 0.2, 1.65, 2.5, yawRad);
      }
    }
  }

  private static buildSouthFossilCanyonArches(
    group: THREE.Group,
    assets: AssetRegistry,
    physics: PhysicsWorld,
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

    // Walkable Giant Dinosaur Ribcage Arches (rib base pedestals are solid; center canyon road is wide open!)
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
        physics.addStaticCylinder(side * 5.6, az, 0.56, 2.6);
      }
      const vertebra = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.1, 8), boneMat);
      vertebra.position.set(0, 5.55, az);
      vertebra.rotation.x = Math.PI / 2;
      group.add(vertebra);
    }

    // Solid Canyon mesa hoodoo spires along South Canyon flanks
    const hoodoos: [number, number, number][] = [
      [-10.2, 18, 3.2],
      [10.2, 24, 3.8],
      [-10.4, 38, 4.4],
      [10.4, 42, 3.6],
    ];
    for (const [hx, hz, hh] of hoodoos) {
      const mesa = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.7, hh, 7), sandstoneMat);
      mesa.position.set(hx, hh / 2, hz);
      mesa.castShadow = true;
      mesa.receiveShadow = true;
      group.add(mesa);
      physics.addStaticCylinder(hx, hz, 1.58, hh);
    }
  }

  private static buildEastTempleRuinsProps(
    group: THREE.Group,
    assets: AssetRegistry,
    physics: PhysicsWorld,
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
      [52, -19, 5.2],
      [51, 16, 4.8],
      [38, 26, 3.6],
      [55, -2, 5.4],
    ];
    for (const [cx, cz, ch] of colPositions) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.75, ch, 10), sandstoneMat);
      col.position.set(cx, ch / 2, cz);
      col.castShadow = true;
      col.receiveShadow = true;
      group.add(col);
      physics.addStaticCylinder(cx, cz, 0.8, ch);
    }

    // Solid glowing cyan crystal spires flanking North Crystal Jungle
    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.75,
      roughness: 0.15,
    });
    const crystalSpots: [number, number, number][] = [
      [-9.5, -34, 1.4],
      [9.5, -32, 1.6],
      [-9.2, -43, 1.9],
      [9.6, -42, 1.7],
    ];
    for (const [kx, kz, sc] of crystalSpots) {
      const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.75 * sc, 0), crystalMat);
      shard.scale.set(0.75, 1.85, 0.75);
      shard.position.set(kx, sc * 1.1, kz);
      shard.rotation.z = kx < 0 ? -0.18 : 0.18;
      shard.castShadow = true;
      group.add(shard);
      physics.addStaticCylinder(kx, kz, 0.62 * sc, sc * 2.4);
    }
  }

  private static buildTreesAndFoliage(
    group: THREE.Group,
    physics: PhysicsWorld,
  ): FoliageMotion {
    // Organic grove clusters strictly inside the oval valley & clear of paths/nodes/portals
    const palmSpots: [number, number][] = [
      [-20, -22],
      [-28, -32],
      [-43, -29],
      [-54, -18],
      [-54, 14],
      [-45, 31],
      [-26, 26],
      [-22, 38],
      [20, -24],
      [34, -32],
      [48, -28],
      [55, -18],
      [54, 16],
      [44, 30],
      [22, 34],
      [34, 37],
      [-9, -17],
      [9, -17],
      [-9, -30],
      [9, -30],
      [-56, 2],
      [56, 4],
      [-39, -34],
      [38, -34],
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
      physics.addStaticCylinder(px, pz, 0.44, 3.2 * hScale);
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
    const canyonMat = assets.getPbrMaterial('horizon_canyon', {
      key: 'canyon',
      color: 0x9a4e36,
      hasAlbedo: true,
      hasNormal: true,
      repeatX: 4,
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

    // 4. Full 360-degree distant mountain ridge silhouettes (zero void horizon)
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

    // 5. Continuous 72-rock organic canyon cliff rim hugging the oval physics perimeter
    const rockCount = 72;
    const volcanicRocks: [number, number, number, number][] = [];
    const canyonRocks: [number, number, number, number][] = [];
    for (let i = 0; i < rockCount; i++) {
      const a = (i / rockCount) * Math.PI * 2;
      const bp = getValleyBoundaryPoint(a, -2.0);
      const sx = 2.0 + (i % 4) * 0.55;
      const sy = 1.6 + ((i * 3) % 5) * 0.65;
      const entry: [number, number, number, number] = [bp.x, bp.z, sx, sy];
      if (bp.x > 8 || bp.z > 14) {
        canyonRocks.push(entry);
      } else {
        volcanicRocks.push(entry);
      }
    }

    const addCliffBatch = (items: [number, number, number, number][], mat: THREE.Material) => {
      if (items.length === 0) return;
      const inst = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1.5, 0), mat, items.length);
      inst.castShadow = true;
      inst.receiveShadow = true;
      items.forEach(([rx, rz, sx, sy], idx) => {
        dummy.position.set(rx, sy * 0.68, rz);
        dummy.rotation.set(idx * 0.45, idx * 1.15, (idx % 3) * 0.2);
        dummy.scale.set(sx, sy, sx);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
      group.add(inst);
    };

    addCliffBatch(volcanicRocks, volcanicMat);
    addCliffBatch(canyonRocks, canyonMat);
  }
}
