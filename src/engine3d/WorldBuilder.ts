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
import { SkyDomeBuilder, type SkyPaletteId } from './SkyDomeBuilder';

export interface WorldEnvironmentHandles {
  foliage: FoliageMotion;
  updateCoreLight: (charge: number, time: number) => void;
  dirLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  skyDome: SkyDomeBuilder;
  overworldGroup: THREE.Group;
  pmremTarget: THREE.WebGLRenderTarget | null;
  updateLightsTarget: (x: number, z: number) => void;
  setRealmAtmosphere: (realm: SkyPaletteId) => void;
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

function createCrystalWaterMaterial(isWaterfall = false): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIsWaterfall: { value: isWaterfall ? 1.0 : 0.0 },
    },
    side: isWaterfall ? THREE.DoubleSide : THREE.FrontSide,
    transparent: isWaterfall,
    depthWrite: !isWaterfall,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIsWaterfall;
      varying vec2 vUv;

      void main() {
        vec2 uv = vUv;
        float speed = uIsWaterfall > 0.5 ? 1.55 : 0.68;
        float flow = uv.y + uTime * speed;

        float waveA = sin(flow * 4.5 + sin(uv.x * 8.4) * 1.6);
        float waveB = cos(flow * 8.2 - uv.x * 11.0 + uTime * 1.4);
        float caustic = smoothstep(0.32, 0.95, waveA * 0.52 + waveB * 0.48);

        vec3 deepWater = vec3(0.01, 0.40, 0.68);
        vec3 midTurquoise = vec3(0.05, 0.70, 0.94);
        vec3 brightCyan = vec3(0.56, 0.93, 0.99);

        vec3 col = mix(deepWater, midTurquoise, clamp(0.45 + waveA * 0.35, 0.0, 1.0));
        col = mix(col, brightCyan, caustic * 0.62);

        if (uIsWaterfall < 0.5) {
          float bankDist = min(uv.x, 1.0 - uv.x);
          float bankRipple = sin(uv.y * 9.0 + uTime * 2.1) * 0.025;
          float foamMask = 1.0 - smoothstep(0.04, 0.16 + bankRipple, bankDist);
          col = mix(col, vec3(0.86, 0.98, 1.0), foamMask * 0.74);
          float centerStreak = smoothstep(0.74, 0.99, sin(flow * 12.0 + sin(uv.x * 16.0) * 1.3));
          col += vec3(0.18, 0.34, 0.42) * centerStreak * 0.45;
        } else {
          float mistSplash = 1.0 - smoothstep(0.0, 0.24, uv.y);
          float cascadeStreaks = smoothstep(0.25, 0.95, sin(uv.x * 24.0 + sin(flow * 4.0) * 0.8));
          col = mix(col, vec3(0.88, 0.98, 1.0), clamp(mistSplash * 0.76 + cascadeStreaks * 0.24, 0.0, 0.92));
        }

        float alpha = uIsWaterfall > 0.5 ? 0.9 : 1.0;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

function createCrystalPoolMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        float angle = atan(p.y, p.x);

        float ripple = sin(r * 18.0 - uTime * 2.8 + sin(angle * 4.0) * 0.45);
        float glint = smoothstep(0.55, 0.98, ripple);

        vec3 deepCenter = vec3(0.01, 0.36, 0.65);
        vec3 outerTurquoise = vec3(0.07, 0.73, 0.95);
        vec3 col = mix(deepCenter, outerTurquoise, smoothstep(0.1, 0.85, r));
        col = mix(col, vec3(0.66, 0.95, 1.0), glint * 0.44);

        float edgeFoam = smoothstep(0.82, 0.98, r);
        col = mix(col, vec3(0.86, 0.98, 1.0), edgeFoam * 0.7);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

function createMoltenLavaMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;

      void main() {
        float flow = vUv.y - uTime * 0.52;
        float swirl = sin(vUv.x * 10.0 + sin(flow * 4.0) * 1.8) * cos(flow * 6.5 - vUv.x * 7.0);
        float heat = smoothstep(-0.35, 0.75, swirl);

        vec3 crust = vec3(0.32, 0.08, 0.03);
        vec3 moltenOrange = vec3(0.98, 0.44, 0.06);
        vec3 hotYellow = vec3(1.0, 0.88, 0.25);

        vec3 col = mix(crust, moltenOrange, heat);
        col = mix(col, hotYellow, smoothstep(0.55, 0.98, swirl) * 0.82);

        float edgeDist = min(vUv.x, 1.0 - vUv.x);
        float bankGlow = smoothstep(0.05, 0.22, edgeDist);
        col = mix(vec3(0.24, 0.05, 0.02), col, 0.35 + bankGlow * 0.65);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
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
    const animatedShaders: THREE.ShaderMaterial[] = [];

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
    WorldBuilder.buildWestVolcanicRiverAndBridges(
      overworldGroup,
      assets,
      physics,
      animatedShaders,
    );
    WorldBuilder.buildNorthCrystalStreamAndBridge(
      overworldGroup,
      assets,
      physics,
      animatedShaders,
    );
    WorldBuilder.buildSouthFossilCanyonArches(overworldGroup, assets, physics);
    WorldBuilder.buildEastTempleRuinsProps(overworldGroup, assets, physics);
    const foliage = WorldBuilder.buildTreesAndFoliage(overworldGroup, physics);
    WorldBuilder.buildHorizonLandmarks(overworldGroup, assets, animatedShaders);

    const updateLightsTarget = (tx: number, tz: number) => {
      dirLight.position.set(tx + 18, 30, tz + 18);
      dirLight.target.position.set(tx, 0, tz);
      dirLight.target.updateMatrixWorld();
    };

    const setRealmAtmosphere = (realm: SkyPaletteId) => {
      skyDome.setRealmAtmosphere(realm, scene, hemiLight, dirLight);
    };

    const setMeteorUrgency = (urgency01: number) => {
      skyDome.setMeteorUrgency(urgency01, scene, hemiLight, dirLight);
    };

    const updateAtmosphere = (timeSec: number, camX: number, camZ: number) => {
      skyDome.update(timeSec, camX, camZ);
      for (const shaderMat of animatedShaders) {
        shaderMat.uniforms.uTime.value = timeSec;
      }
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
        for (const shaderMat of animatedShaders) {
          shaderMat.dispose();
        }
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
    const basePoly = getValleyBoundaryPolygon(64, -18);
    const baseGeo = createPolygonFloorGeometry(basePoly, 4.8);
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

    // West Volcanic Caldera (expanded curved western basin)
    addBiomeLobe(
      'floor_volcanic',
      'volcanic',
      0x4b2e2b,
      [
        [-11, -20],
        [-26, -48],
        [-58, -52],
        [-86, -28],
        [-90, 2],
        [-82, 36],
        [-54, 54],
        [-24, 48],
        [-11, 18],
      ],
      0.008,
      4.4,
    );

    // East Sun Ruins Terrace (expanded sweeping sandstone & ancient stone plateau)
    addBiomeLobe(
      'floor_ruins',
      'ruins',
      0x5c6473,
      [
        [11, -20],
        [28, -50],
        [62, -48],
        [87, -24],
        [90, 4],
        [83, 36],
        [56, 54],
        [24, 48],
        [11, 18],
      ],
      0.011,
      4.4,
    );

    // North Crystal Emerald Oasis
    addBiomeLobe(
      'floor_forest',
      'forest',
      0x2b3a2e,
      [
        [-28, -12],
        [-34, -42],
        [-20, -65],
        [0, -72],
        [20, -65],
        [34, -42],
        [28, -12],
        [0, -9],
      ],
      0.014,
      3.9,
    );

    // South Fossil Badlands Canyon
    addBiomeLobe(
      'floor_canyon',
      'canyon',
      0x9a4e36,
      [
        [-28, 13],
        [-32, 44],
        [-18, 64],
        [0, 72],
        [18, 64],
        [32, 44],
        [28, 13],
        [0, 9],
      ],
      0.017,
      4.1,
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
    // West SW Volcanic trail across the 3rd lava bridge at z = +24
    addCurvedPath(
      [
        [-11.8, 4],
        [-22, 14],
        [-30, 21],
        [-36, 24],
        [-48, 27],
        [-56, 30],
      ],
      3.2,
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
        [-1.3, 30],
        [0, 38],
        [0, 56],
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
    animatedShaders: THREE.ShaderMaterial[],
  ): void {
    // Organic S-curve molten lava river along getWestLavaRiverX(z), exact at bridges z = -12, 0, and +24
    const lavaMat = createMoltenLavaMaterial();
    animatedShaders.push(lavaMat);
    const riverPts: THREE.Vector3[] = [];
    for (let z = -56; z <= 56; z += 1.5) {
      riverPts.push(new THREE.Vector3(getWestLavaRiverX(z), 0, z));
    }
    const river = new THREE.Mesh(createRibbonGeometry(riverPts, 4.6, 0.036, 4.2), lavaMat);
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
    // Three sturdy walkable stone bridges at z = -12, 0, and +24 (exact x = -36)
    for (const bz of [-12, 0, 24]) {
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

    // Oriented river barrier segments following the S-curve, leaving all three bridge corridors open
    const spans: [number, number][] = [
      [-56, -15.0],
      [-9.0, -3.0],
      [3.0, 21.0],
      [27.0, 56],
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
        physics.addStaticOrientedBox((x0 + x1) * 0.5, (z0 + z1) * 0.5, len * 0.5 + 0.2, 2.05, 2.5, yawRad);
      }
    }
  }

  private static buildNorthCrystalStreamAndBridge(
    group: THREE.Group,
    assets: AssetRegistry,
    physics: PhysicsWorld,
    animatedShaders: THREE.ShaderMaterial[],
  ): void {
    const waterMat = createCrystalWaterMaterial(false);
    animatedShaders.push(waterMat);
    const streamPts: THREE.Vector3[] = [];
    for (let x = -21; x <= 21; x += 1.0) {
      streamPts.push(new THREE.Vector3(x, 0, getNorthCrystalStreamZ(x)));
    }
    const stream = new THREE.Mesh(createRibbonGeometry(streamPts, 4.0, 0.036, 3.5), waterMat);
    group.add(stream);

    // Natural mossy riverbank stones & emerald water reeds flanking both sides of the turquoise river
    const mossyStoneMat = new THREE.MeshStandardMaterial({
      color: 0x576b63,
      roughness: 0.82,
    });
    const reedMat = new THREE.MeshStandardMaterial({
      color: 0x16a34a,
      roughness: 0.62,
    });
    const springCrystalMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.78,
      roughness: 0.16,
    });
    const stoneGeo = new THREE.DodecahedronGeometry(0.55, 1);
    const reedGeo = new THREE.ConeGeometry(0.11, 0.92, 5);

    for (const bx of [-17.5, -13.0, -8.5, -4.8, 4.8, 8.5, 13.0, 17.5]) {
      const cz = getNorthCrystalStreamZ(bx);
      for (const side of [-1, 1] as const) {
        const bankZ = cz + side * 2.18;
        const pebble = new THREE.Mesh(stoneGeo, mossyStoneMat);
        const sc = 0.72 + ((Math.abs(Math.round(bx)) + (side > 0 ? 1 : 0)) % 3) * 0.22;
        pebble.scale.set(sc * 1.15, sc * 0.48, sc);
        pebble.position.set(bx, 0.16 * sc, bankZ);
        pebble.rotation.y = bx * 0.6 + side;
        pebble.receiveShadow = true;
        pebble.castShadow = true;
        group.add(pebble);

        // Two slender green reed blades beside every alternate bank stone
        if (Math.round(Math.abs(bx)) % 2 === 1) {
          for (let r = 0; r < 2; r++) {
            const reed = new THREE.Mesh(reedGeo, reedMat);
            reed.position.set(bx + (r - 0.5) * 0.34, 0.44, bankZ + side * 0.18);
            reed.rotation.z = (r - 0.5) * 0.16;
            reed.rotation.x = side * 0.12;
            group.add(reed);
          }
        }
      }
    }

    // Lush sculpted Crystal Oasis Spring Pools at both ends (x = ±21.5) instead of bare grey rocks
    const poolMat = createCrystalPoolMaterial();
    animatedShaders.push(poolMat);
    const poolGeo = new THREE.CircleGeometry(3.4, 28);

    for (const endX of [-21.5, 21.5]) {
      const endZ = getNorthCrystalStreamZ(endX);
      const dirSign = Math.sign(endX);

      const poolDisc = new THREE.Mesh(poolGeo, poolMat);
      poolDisc.rotation.x = -Math.PI / 2;
      poolDisc.position.set(endX, 0.039, endZ);
      group.add(poolDisc);

      // Ring the outer shoreline (away from the incoming stream) with mossy rocks, reeds & crystals
      for (let i = 0; i < 6; i++) {
        const baseAngle = dirSign > 0 ? 0 : Math.PI;
        const a = baseAngle + ((i - 2.5) / 2.5) * (Math.PI * 0.62);
        const rx = endX + Math.cos(a) * 3.45;
        const rz = endZ + Math.sin(a) * 3.45;

        const boulder = new THREE.Mesh(stoneGeo, mossyStoneMat);
        const bScale = 1.1 + (i % 3) * 0.32;
        boulder.scale.set(bScale * 1.15, bScale * 0.58, bScale);
        boulder.position.set(rx, 0.25 * bScale, rz);
        boulder.rotation.set(i * 0.3, a, 0.15);
        boulder.castShadow = true;
        boulder.receiveShadow = true;
        group.add(boulder);

        for (let t = 0; t < 3; t++) {
          const reed = new THREE.Mesh(reedGeo, reedMat);
          reed.position.set(rx + (t - 1) * 0.25, 0.52, rz + (t % 2 === 0 ? 0.22 : -0.18));
          reed.scale.set(1.1, 1.15 + (t % 2) * 0.25, 1.1);
          reed.rotation.z = (t - 1) * 0.14;
          group.add(reed);
        }
      }

      // Twin glowing cyan spring crystals crowning the outer bank of each oasis pool
      for (const offsetAng of [-0.42, 0.42]) {
        const ang = (dirSign > 0 ? 0 : Math.PI) + offsetAng;
        const kx = endX + Math.cos(ang) * 3.65;
        const kz = endZ + Math.sin(ang) * 3.65;
        const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.68, 0), springCrystalMat);
        crystal.scale.set(0.72, 1.85, 0.72);
        crystal.position.set(kx, 1.05, kz);
        crystal.rotation.z = dirSign * -0.18;
        crystal.castShadow = true;
        group.add(crystal);
      }

      physics.addStaticCylinder(endX, endZ, 3.2, 2.5);
    }

    const woodMat = assets.getPbrMaterial('wood', {
      key: 'wood',
      color: 0xa16207,
      hasAlbedo: true,
      hasNormal: true,
      hasRoughness: true,
    });
    for (let i = -3; i <= 3; i++) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.12, 0.56), woodMat);
      plank.position.set(0, 0.085, -24 + i * 0.68);
      plank.castShadow = true;
      plank.receiveShadow = true;
      group.add(plank);
    }
    for (const side of [-1, 1] as const) {
      const railX = side * 2.75;
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.36, 5.2), woodMat);
      rail.position.set(railX, 0.24, -24);
      group.add(rail);
      physics.addStaticBox(railX, -24, 0.22, 2.6, 1.8);
    }

    // Oriented stream barriers flanking the wooden bridge cleanly
    const streamSpans: [number, number][] = [
      [-20.5, -3.1],
      [3.1, 20.5],
    ];
    for (const [xStart, xEnd] of streamSpans) {
      const segs = 5;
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
        physics.addStaticOrientedBox((x0 + x1) * 0.5, (z0 + z1) * 0.5, len * 0.5 + 0.2, 1.85, 2.5, yawRad);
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

    // Walkable Giant Dinosaur Ribcage Arches spanning South Canyon Road
    for (const az of [22, 36, 50]) {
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
      [-12.5, 52, 4.6],
      [12.5, 54, 4.2],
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
      [66, -14, 5.8],
      [64, 18, 5.2],
      [50, 38, 4.4],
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
      [-14.0, -52, 2.2],
      [14.0, -52, 2.1],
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
    // 32 organic grove palms spread across the expanded 86x68m valley (clear of trails, portals, bridges & springs)
    const palmSpots: [number, number][] = [
      [-10, -17],
      [10, -17],
      [-13, -33],
      [13, -33],
      [-29, -32],
      [29, -32],
      [-18, -48],
      [20, -47],
      [-6, -56],
      [22, -55],
      [-22, -29],
      [-44, -33],
      [-64, -22],
      [-68, -6],
      [-67, 16],
      [-46, 38],
      [-25, 29],
      [-24, 45],
      [18, -28],
      [40, -38],
      [62, -20],
      [69, -4],
      [67, 14],
      [46, 39],
      [26, 38],
      [36, 46],
      [-16, 22],
      [16, 22],
      [-18, 40],
      [18, 40],
      [-34, 48],
      [34, 48],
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

  private static buildHorizonLandmarks(
    group: THREE.Group,
    assets: AssetRegistry,
    animatedShaders: THREE.ShaderMaterial[],
  ): void {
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
    const horizonLavaMat = createMoltenLavaMaterial();
    animatedShaders.push(horizonLavaMat);

    // 1. NW Colossal Erupting Volcano (x = -108, z = -82, open caldera crater)
    const volcanoGroup = new THREE.Group();
    volcanoGroup.position.set(-108, 0, -82);
    const vCone = new THREE.Mesh(
      new THREE.CylinderGeometry(13.5, 54, 68, 16, 1, true),
      volcanicMat,
    );
    vCone.position.y = 34;

    const vCaldera = new THREE.Mesh(
      new THREE.CircleGeometry(13.2, 16),
      new THREE.MeshStandardMaterial({
        color: 0xf97316,
        emissive: 0xea580c,
        emissiveIntensity: 2.0,
        roughness: 0.35,
      }),
    );
    vCaldera.rotation.x = -Math.PI / 2;
    vCaldera.position.y = 66.8;

    const vRim = new THREE.Mesh(new THREE.TorusGeometry(13.5, 1.85, 6, 16), volcanicMat);
    vRim.rotation.x = Math.PI / 2;
    vRim.position.y = 68.0;

    const vGlow = new THREE.Mesh(
      new THREE.CylinderGeometry(20, 12.2, 24, 14, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.2,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    vGlow.position.y = 79.5;
    volcanoGroup.add(vCone, vCaldera, vRim, vGlow);

    // Glowing molten lava river veins streaming down SE flanks facing the valley
    const upVec = new THREE.Vector3(0, 1, 0);
    for (const theta of [0.48, 0.84, 1.2]) {
      const cos = Math.cos(theta);
      const sin = Math.sin(theta);
      const topPt = new THREE.Vector3(cos * 13.5, 66.2, sin * 13.5);
      const botPt = new THREE.Vector3(cos * 50, 4, sin * 50);
      const slopeVec = new THREE.Vector3().subVectors(topPt, botPt);
      const veinLen = slopeVec.length();
      const vein = new THREE.Mesh(new THREE.BoxGeometry(3.2, veinLen, 1.4), horizonLavaMat);
      vein.position.addVectors(topPt, botPt).multiplyScalar(0.5);
      vein.position.x += cos * 0.9;
      vein.position.z += sin * 0.9;
      vein.quaternion.setFromUnitVectors(upVec, slopeVec.clone().normalize());
      volcanoGroup.add(vein);
    }
    group.add(volcanoGroup);

    // 2. East Monumental 7-Tier Mayan Sun Pyramid & Twin Obelisks (x = 118, z = -10)
    const pyramidGroup = new THREE.Group();
    pyramidGroup.position.set(118, 0, -10);
    const stepWidths = [54, 46, 38, 30, 23, 17, 11];
    const stepHeight = 5.6;
    stepWidths.forEach((w, idx) => {
      const tier = new THREE.Mesh(new THREE.BoxGeometry(w, stepHeight, w), sandstoneMat);
      tier.position.y = idx * stepHeight + stepHeight / 2;
      tier.castShadow = true;
      tier.receiveShadow = true;
      pyramidGroup.add(tier);
    });
    const pyramidTopY = stepWidths.length * stepHeight;
    const shrine = new THREE.Mesh(
      new THREE.BoxGeometry(9.5, 7.5, 9.5),
      new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: 0xd97706,
        emissiveIntensity: 0.65,
        metalness: 0.65,
        roughness: 0.25,
      }),
    );
    shrine.position.y = pyramidTopY + 3.75;
    const sunbeam = new THREE.Mesh(
      new THREE.CylinderGeometry(2.2, 5.2, 64, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    sunbeam.position.y = pyramidTopY + 39.5;
    for (const obZ of [-26, 26]) {
      const obelisk = new THREE.Mesh(new THREE.ConeGeometry(3.2, 28, 4), sandstoneMat);
      obelisk.position.set(-16, 14, obZ);
      obelisk.rotation.y = Math.PI / 4;
      pyramidGroup.add(obelisk);
    }
    pyramidGroup.add(shrine, sunbeam);
    group.add(pyramidGroup);

    // 3. North Giant Crystal Waterfall Mountain Range & Spires (cliff massif backing waterfall)
    const northPeaks: [number, number, number, number][] = [
      [0, -106, 28, 46],
      [-22, -98, 22, 38],
      [22, -98, 22, 38],
      [-40, -92, 19, 30],
      [40, -92, 19, 32],
    ];
    for (const [px, pz, pr, ph] of northPeaks) {
      const peak = new THREE.Mesh(new THREE.ConeGeometry(pr, ph, 7), volcanicMat);
      peak.position.set(px, ph * 0.5, pz);
      peak.rotation.y = px * 0.05;
      group.add(peak);
    }

    const waterfallMat = createCrystalWaterMaterial(true);
    animatedShaders.push(waterfallMat);
    const waterfall = new THREE.Mesh(new THREE.PlaneGeometry(14, 32), waterfallMat);
    waterfall.position.set(0, 14.0, -85.4);
    waterfall.rotation.x = -0.54;
    group.add(waterfall);

    const horizonPoolMat = createCrystalPoolMaterial();
    animatedShaders.push(horizonPoolMat);
    const plungeLagoon = new THREE.Mesh(new THREE.CircleGeometry(15, 24), horizonPoolMat);
    plungeLagoon.rotation.x = -Math.PI / 2;
    plungeLagoon.position.set(0, 0.14, -81);
    group.add(plungeLagoon);

    const bigCrystalMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x0891b2,
      emissiveIntensity: 0.85,
      roughness: 0.14,
    });
    for (const [cx, cz, ch] of [
      [-20, -86, 26],
      [21, -86, 29],
      [-34, -80, 22],
      [35, -80, 24],
      [-11, -88, 20],
      [12, -88, 21],
    ]) {
      const spire = new THREE.Mesh(new THREE.ConeGeometry(4.8, ch, 6), bigCrystalMat);
      spire.position.set(cx, ch * 0.48, cz);
      spire.rotation.z = cx < 0 ? -0.15 : 0.15;
      group.add(spire);
    }

    // 4. South Monument-Valley Stepped Terracotta Mesas (z = +88..+98)
    const southMesas: [number, number, number, number][] = [
      [0, 98, 26, 36],
      [-50, 88, 20, 28],
      [50, 88, 20, 30],
    ];
    for (const [mx, mz, mr, mh] of southMesas) {
      const lowerTier = new THREE.Mesh(
        new THREE.CylinderGeometry(mr * 0.72, mr, mh * 0.56, 8),
        canyonMat,
      );
      lowerTier.position.set(mx, mh * 0.28, mz);
      const upperTier = new THREE.Mesh(
        new THREE.CylinderGeometry(mr * 0.45, mr * 0.62, mh * 0.44, 8),
        sandstoneMat,
      );
      upperTier.position.set(mx, mh * 0.56 + mh * 0.22, mz);
      group.add(lowerTier, upperTier);
    }

    // 5. Full 360-degree double-ring distant mountain silhouettes (vivid sunset parallax horizon)
    const dummy = new THREE.Object3D();
    const innerRidgeCount = 40;
    const innerGeo = new THREE.ConeGeometry(26, 32, 6);
    const innerInst = new THREE.InstancedMesh(innerGeo, volcanicMat, innerRidgeCount);
    for (let i = 0; i < innerRidgeCount; i++) {
      const a = (i / innerRidgeCount) * Math.PI * 2;
      const r = 128 + (i % 4) * 7.5;
      const sx = 0.85 + (i % 4) * 0.16;
      const sy = 0.8 + ((i * 7) % 5) * 0.15;
      dummy.position.set(Math.cos(a) * r, 16 * sy - 1, Math.sin(a) * r);
      dummy.rotation.set(0, a, 0);
      dummy.scale.set(sx, sy, sx);
      dummy.updateMatrix();
      innerInst.setMatrixAt(i, dummy.matrix);
    }
    innerInst.instanceMatrix.needsUpdate = true;
    group.add(innerInst);

    const outerPeakMat = new THREE.MeshStandardMaterial({
      color: 0x5b4668,
      roughness: 0.95,
    });
    const outerRidgeCount = 32;
    const outerGeo = new THREE.ConeGeometry(38, 54, 6);
    const outerInst = new THREE.InstancedMesh(outerGeo, outerPeakMat, outerRidgeCount);
    for (let i = 0; i < outerRidgeCount; i++) {
      const a = ((i + 0.5) / outerRidgeCount) * Math.PI * 2;
      const r = 160 + (i % 3) * 11;
      const sx = 0.85 + (i % 3) * 0.18;
      const sy = 0.82 + ((i * 5) % 5) * 0.12;
      dummy.position.set(Math.cos(a) * r, 27 * sy - 2, Math.sin(a) * r);
      dummy.rotation.set(0, a + 0.4, 0);
      dummy.scale.set(sx, sy, sx);
      dummy.updateMatrix();
      outerInst.setMatrixAt(i, dummy.matrix);
    }
    outerInst.instanceMatrix.needsUpdate = true;
    group.add(outerInst);

    // 6. Continuous 84-rock organic canyon cliff rim hugging the expanded oval perimeter
    const rockCount = 84;
    const volcanicRocks: [number, number, number, number][] = [];
    const canyonRocks: [number, number, number, number][] = [];
    for (let i = 0; i < rockCount; i++) {
      const a = (i / rockCount) * Math.PI * 2;
      const bp = getValleyBoundaryPoint(a, -2.2);
      const sx = 2.1 + (i % 4) * 0.58;
      const sy = 1.7 + ((i * 3) % 5) * 0.68;
      const entry: [number, number, number, number] = [bp.x, bp.z, sx, sy];
      if (bp.x > 10 || bp.z > 16) {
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
