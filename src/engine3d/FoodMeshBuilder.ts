import * as THREE from 'three';
import type { CarriedItem } from '../types/gameTypes';
import type { AssetRegistry } from './AssetRegistry';
import { oval } from './organicGeometry';

// Project a small sphere onto a rounded cube, keeping the cuts broad and soft.
function buildDicedFoodGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 8, 6);
  const pos = geo.attributes.position;
  const normal = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const radius = 0.5 / (x ** 4 + y ** 4 + z ** 4) ** 0.25;
    pos.setXYZ(i, x * radius, y * radius, z * radius);
    normal.set(x ** 3, y ** 3, z ** 3).normalize();
    geo.attributes.normal.setXYZ(i, normal.x, normal.y, normal.z);
  }
  return geo;
}

function buildCurvedChiliGeometry(lengthScale = 1.0, radiusScale = 1.0): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.18 * lengthScale, 0.08, 0),
    new THREE.Vector3(-0.04 * lengthScale, 0.03, 0.02),
    new THREE.Vector3(0.11 * lengthScale, 0.04, 0.01),
    new THREE.Vector3(0.24 * lengthScale, 0.13, -0.02),
  ]);
  const radialSegs = 10;
  const tubularSegs = 18;
  const geo = new THREE.TubeGeometry(curve, tubularSegs, 0.11 * radiusScale, radialSegs, false);

  // Taper radius smoothly from shoulder down to crisp chili tip
  const pos = geo.attributes.position;
  const ringVerts = radialSegs + 1;
  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    const center = curve.getPointAt(t);
    const shoulder = THREE.MathUtils.smoothstep(t, 0, 0.22);
    const profile = (0.72 + shoulder * 0.35) * Math.sqrt(1 - t * t) * (1 - t ** 3);
    for (let j = 0; j < ringVerts; j++) {
      const idx = i * ringVerts + j;
      if (idx >= pos.count) continue;
      const vx = pos.getX(idx) - center.x;
      const vy = pos.getY(idx) - center.y;
      const vz = pos.getZ(idx) - center.z;
      pos.setXYZ(
        idx,
        center.x + vx * profile,
        center.y + vy * profile,
        center.z + vz * profile,
      );
    }
  }
  geo.computeVertexNormals();
  return geo;
}

function buildSteakShape(scale = 1.0): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.24 * scale, -0.14 * scale);
  s.bezierCurveTo(-0.28 * scale, 0.06 * scale, -0.14 * scale, 0.22 * scale, 0.08 * scale, 0.19 * scale);
  s.bezierCurveTo(0.26 * scale, 0.16 * scale, 0.3 * scale, 0.0, 0.24 * scale, -0.14 * scale);
  s.bezierCurveTo(0.12 * scale, -0.22 * scale, -0.14 * scale, -0.21 * scale, -0.24 * scale, -0.14 * scale);

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.095 * scale,
    bevelEnabled: true,
    bevelThickness: 0.035 * scale,
    bevelSize: 0.03 * scale,
    bevelSegments: 3,
    curveSegments: 16,
  });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

function buildFoldedTacoShellGeometry(): THREE.ExtrudeGeometry {
  // Keep the base on the plate and flare the two lips around the filling.
  const shape = new THREE.Shape();
  shape.moveTo(-0.22, 0.22);
  shape.lineTo(-0.19, 0.22);
  shape.bezierCurveTo(-0.15, -0.025, 0.15, -0.025, 0.19, 0.22);
  shape.lineTo(0.22, 0.22);
  shape.bezierCurveTo(0.18, -0.07, -0.18, -0.07, -0.22, 0.22);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.56,
    steps: 6,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.01,
    bevelSegments: 2,
    curveSegments: 10,
  });
  geo.translate(0, 0, -0.28);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const end = pos.getZ(i) / 0.295;
    pos.setY(i, pos.getY(i) * (1 - 0.32 * end ** 2));
  }
  geo.computeVertexNormals();
  return geo;
}

export class FoodMeshBuilder {
  private readonly assets: AssetRegistry;
  private readonly sharedMats = new Map<string, THREE.MeshStandardMaterial>();
  private sharedChiliGeo?: THREE.BufferGeometry;
  private sharedSteakGeo?: THREE.ExtrudeGeometry;
  private sharedTacoShellGeo?: THREE.ExtrudeGeometry;
  private readonly diced = buildDicedFoodGeometry();
  private readonly leaf = oval(0.16, 0.04, 0.1, 8);
  private readonly chiliSlice = new THREE.TorusGeometry(0.085, 0.028, 8, 12);
  private readonly seed = oval(0.052, 0.024, 0.038, 6);

  constructor(assets: AssetRegistry) {
    this.assets = assets;
  }

  private getMat(key: string, factory: () => THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
    let m = this.sharedMats.get(key);
    if (!m) {
      m = factory();
      this.sharedMats.set(key, m);
    }
    return m;
  }

  private getChiliGeo(): THREE.BufferGeometry {
    if (!this.sharedChiliGeo) {
      this.sharedChiliGeo = buildCurvedChiliGeometry(1.0, 1.0);
    }
    return this.sharedChiliGeo;
  }

  private getSteakGeo(): THREE.ExtrudeGeometry {
    if (!this.sharedSteakGeo) {
      this.sharedSteakGeo = buildSteakShape(1.0);
    }
    return this.sharedSteakGeo;
  }

  private getTacoShellGeo(): THREE.ExtrudeGeometry {
    if (!this.sharedTacoShellGeo) {
      this.sharedTacoShellGeo = buildFoldedTacoShellGeometry();
    }
    return this.sharedTacoShellGeo;
  }

  build(item: CarriedItem): THREE.Group {
    const g = new THREE.Group();

    const tortillaMat = this.assets.getPbrMaterial('food_tortilla', {
      key: 'tortilla',
      color: 0xfde047,
      roughness: 0.62,
      hasAlbedo: true,
      hasNormal: true,
      hasRoughness: true,
    });
    const rawMeatMat = this.assets.getPbrMaterial('food_meat_raw', {
      key: 'meat_raw',
      color: 0xef4444,
      roughness: 0.34,
      hasAlbedo: true,
      hasNormal: true,
      hasRoughness: true,
    });
    const cookedMeatMat = this.assets.getPbrMaterial('food_meat_cooked', {
      key: 'meat_cooked',
      color: 0x92400e,
      roughness: 0.38,
      hasAlbedo: true,
      hasNormal: true,
      hasRoughness: true,
    });

    if (item.type === 'TORTILLA') {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.34, 0.048, 22), tortillaMat);
      m.position.y = 0.04;
      m.castShadow = true;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.022, 8, 22), tortillaMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.055;
      g.add(m, rim);
      return g;
    }

    if (item.type === 'MEAT') {
      if (item.state === 'CHOPPED') {
        const trayMat = this.getMat(
          'food_prep_tray',
          () => new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.6 }),
        );
        const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.32, 0.05, 16), trayMat);
        tray.position.y = 0.025;
        g.add(tray);

        const cubeOffsets: [number, number, number, number][] = [
          [-0.14, 0.1, -0.08, 0.3],
          [0.02, 0.1, -0.12, 1.1],
          [0.16, 0.1, -0.04, 0.6],
          [-0.1, 0.1, 0.12, 0.9],
          [0.08, 0.1, 0.12, 0.2],
          [-0.02, 0.18, 0.0, 0.7],
          [0.12, 0.16, 0.04, 1.4],
          [-0.14, 0.16, 0.02, 0.4],
        ];
        for (const [cx, cy, cz, rot] of cubeOffsets) {
          const cube = new THREE.Mesh(this.diced, rawMeatMat);
          cube.scale.set(0.13, 0.1, 0.13);
          cube.position.set(cx, cy, cz);
          cube.rotation.set(rot * 0.2, rot, 0.1);
          cube.castShadow = true;
          g.add(cube);
        }
        return g;
      }

      if (item.state === 'BURNED') {
        const charMat = this.getMat(
          'food_meat_burned',
          () =>
            new THREE.MeshStandardMaterial({
              color: 0x111827,
              emissive: 0x9a3412,
              emissiveIntensity: 0.45,
              roughness: 0.92,
            }),
        );
        const charred = new THREE.Mesh(this.getSteakGeo(), charMat);
        charred.position.y = 0.05;
        charred.castShadow = true;
        g.add(charred);
        return g;
      }

      const mat = item.state === 'COOKED' ? cookedMeatMat : rawMeatMat;
      const steak = new THREE.Mesh(this.getSteakGeo(), mat);
      steak.position.y = 0.06;
      steak.castShadow = true;
      g.add(steak);

      // Ivory T-bone protrusion for raw steaks; herb-butter pat on cooked carne asada
      if (item.state === 'RAW') {
        const boneMat = this.getMat(
          'food_bone',
          () => new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.35 }),
        );
        const bone = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.22, 8), boneMat);
        bone.rotation.z = Math.PI / 2;
        bone.position.set(0.24, 0.11, -0.06);
        const knob = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), boneMat);
        knob.position.set(0.35, 0.11, -0.06);
        g.add(bone, knob);
      } else {
        const butterMat = this.getMat(
          'food_butter',
          () => new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.28 }),
        );
        const butter = new THREE.Mesh(this.diced, butterMat);
        butter.scale.set(0.14, 0.045, 0.14);
        butter.position.set(0, 0.2, 0);
        butter.rotation.y = 0.45;
        g.add(butter);
      }
      return g;
    }

    if (item.type === 'CHILI') {
      const chiliMat = this.getMat(
        'food_chili_red',
        () => new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.22, metalness: 0.04 }),
      );
      const stemMat = this.getMat(
        'food_chili_stem',
        () => new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.48 }),
      );

      if (item.state === 'CHOPPED') {
        const dishMat = this.getMat(
          'food_terracotta_dish',
          () => new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.55 }),
        );
        const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.26, 0.06, 16), dishMat);
        dish.position.y = 0.03;
        g.add(dish);

        const seedMat = this.getMat(
          'food_chili_seed',
          () => new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.4 }),
        );
        const ringPositions: [number, number, number, number][] = [
          [-0.12, 0.08, -0.08, 0.2],
          [0.12, 0.08, -0.06, -0.2],
          [0, 0.09, 0.1, 0.15],
          [-0.08, 0.14, 0.04, -0.35],
          [0.09, 0.14, 0.02, 0.3],
          [0, 0.18, -0.02, 0.1],
        ];
        for (const [rx, ry, rz, tilt] of ringPositions) {
          const ring = new THREE.Mesh(this.chiliSlice, chiliMat);
          ring.rotation.x = Math.PI / 2 + tilt;
          ring.position.set(rx, ry, rz);
          ring.castShadow = true;
          const seed = new THREE.Mesh(this.seed, seedMat);
          seed.position.set(rx, ry + 0.01, rz);
          g.add(ring, seed);
        }
        return g;
      }

      const pod = new THREE.Mesh(this.getChiliGeo(), chiliMat);
      pod.position.y = 0.1;
      pod.castShadow = true;
      const calyx = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.09, 5), stemMat);
      calyx.rotation.z = -Math.PI * 0.58;
      calyx.position.set(-0.2, 0.19, 0);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.034, 0.14, 6), stemMat);
      stem.rotation.z = 0.55;
      stem.position.set(-0.26, 0.24, 0);
      g.add(pod, calyx, stem);
      return g;
    }

    if (item.type === 'TACO_CLASSIC' || item.type === 'TACO_SPICY') {
      const spicy = item.type === 'TACO_SPICY';

      // Ceramic fiesta taco plate
      const plateMat = this.getMat(
        'food_taco_plate',
        () => new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.22 }),
      );
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.34, 0.04, 22), plateMat);
      plate.position.y = 0.02;
      plate.receiveShadow = true;
      g.add(plate);

      if (item.state === 'BURNED') {
        const charMat = this.getMat(
          'food_meat_burned',
          () =>
            new THREE.MeshStandardMaterial({
              color: 0x111827,
              emissive: 0x9a3412,
              emissiveIntensity: 0.45,
              roughness: 0.92,
            }),
        );
        const charredShell = new THREE.Mesh(this.getTacoShellGeo(), charMat);
        charredShell.position.y = 0.05;
        charredShell.castShadow = true;
        g.add(charredShell);
        for (let i = 0; i < 5; i++) {
          const charredFilling = new THREE.Mesh(this.diced, charMat);
          charredFilling.scale.set(0.16, 0.12, 0.14);
          charredFilling.position.set(((i % 3) - 1) * 0.055, 0.21, -0.12 + i * 0.06);
          charredFilling.castShadow = true;
          g.add(charredFilling);
        }
        return g;
      }

      // Folded U-shaped golden corn tortilla shell
      const shellMat = spicy
        ? this.getMat(
            'food_spicy_tortilla',
            () =>
              new THREE.MeshStandardMaterial({
                map: tortillaMat.map,
                normalMap: tortillaMat.normalMap,
                roughnessMap: tortillaMat.roughnessMap,
                color: 0xfb923c,
                emissive: 0xea580c,
                emissiveIntensity: 0.22,
                roughness: 0.52,
              }),
          )
        : tortillaMat;
      const shell = new THREE.Mesh(this.getTacoShellGeo(), shellMat);
      shell.position.y = 0.05;
      shell.castShadow = true;
      g.add(shell);

      // Seared carne asada chunks tucked inside the taco trough
      for (let i = 0; i < 9; i++) {
        const z = -0.21 + i * 0.052;
        const xOff = ((i % 3) - 1) * 0.055;
        const meatBit = new THREE.Mesh(this.diced, cookedMeatMat);
        meatBit.scale.set(0.16, 0.12, 0.14);
        meatBit.position.set(xOff, 0.21 + (i % 2) * 0.03, z);
        meatBit.rotation.set(i * 0.7, i * 1.1, 0.3);
        meatBit.castShadow = true;
        g.add(meatBit);
      }

      // Crispy emerald shredded lettuce ribbons peeking out both sides
      const lettuceMat = this.getMat(
        'food_lettuce',
        () => new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.45 }),
      );
      for (let i = 0; i < 8; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const z = -0.2 + i * 0.058;
        const leaf = new THREE.Mesh(this.leaf, lettuceMat);
        leaf.position.set(side * 0.13, 0.25, z);
        leaf.rotation.set(0.2 * side, i * 0.6, side * 0.42);
        g.add(leaf);
      }

      // Fresh diced ruby tomatoes + white onion cubes
      const tomatoMat = this.getMat(
        'food_tomato',
        () => new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.2 }),
      );
      const onionMat = this.getMat(
        'food_onion',
        () => new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 }),
      );
      for (let i = 0; i < 6; i++) {
        const z = -0.18 + i * 0.072;
        const tom = new THREE.Mesh(this.diced, tomatoMat);
        tom.scale.set(0.065, 0.055, 0.065);
        tom.position.set(((i % 2) - 0.5) * 0.09, 0.3, z);
        tom.rotation.y = i * 0.8;
        g.add(tom);

        if (i % 2 === 0) {
          const oni = new THREE.Mesh(this.diced, onionMat);
          oni.scale.set(0.05, 0.045, 0.05);
          oni.position.set(-((i % 2) - 0.5) * 0.08, 0.31, z + 0.02);
          g.add(oni);
        }
      }

      // Creamy avocado guacamole scoops along crest
      const guacMat = this.getMat(
        'food_guac',
        () => new THREE.MeshStandardMaterial({ color: 0x84cc16, roughness: 0.35 }),
      );
      for (const gz of [-0.14, 0.0, 0.14]) {
        const scoop = new THREE.Mesh(new THREE.SphereGeometry(0.068, 8, 8), guacMat);
        scoop.scale.set(1.1, 0.72, 1.1);
        scoop.position.set(0, 0.34, gz);
        g.add(scoop);
      }

      // Spicy topping: habanero chili rings + fiery salsa drizzle!
      if (spicy) {
        const chiliRingMat = this.getMat(
          'food_chili_red',
          () => new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.22 }),
        );
        const cheeseMat = this.getMat(
          'food_cheese',
          () =>
            new THREE.MeshStandardMaterial({
              color: 0xfacc15,
              emissive: 0xea580c,
              emissiveIntensity: 0.3,
              roughness: 0.3,
            }),
        );
        for (let r = 0; r < 4; r++) {
          const ring = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.02, 6, 10), chiliRingMat);
          ring.rotation.x = Math.PI * 0.35;
          ring.rotation.z = (r % 2 === 0 ? 1 : -1) * 0.3;
          ring.position.set((r % 2 === 0 ? -1 : 1) * 0.04, 0.38, -0.15 + r * 0.1);
          g.add(ring);
        }
        const salsaRibbon = new THREE.Mesh(
          new THREE.TubeGeometry(
            new THREE.CatmullRomCurve3([
              new THREE.Vector3(-0.04, 0.37, -0.22),
              new THREE.Vector3(0.05, 0.38, -0.07),
              new THREE.Vector3(-0.05, 0.38, 0.08),
              new THREE.Vector3(0.04, 0.37, 0.22),
            ]),
            12,
            0.022,
            6,
            false,
          ),
          cheeseMat,
        );
        g.add(salsaRibbon);
      }

      // Fresh cut green lime wedge tucked beside taco on plate
      const limeMat = this.getMat(
        'food_lime',
        () => new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.35 }),
      );
      const lime = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.11, 0.05, 10, 1, false, 0, Math.PI),
        limeMat,
      );
      lime.rotation.z = Math.PI / 2;
      lime.position.set(0.3, 0.09, 0.12);
      g.add(lime);
      return g;
    }

    if (item.type === 'GOLDEN_CHILI' || item.type === 'MAGMA_CHILI') {
      const isMagma = item.type === 'MAGMA_CHILI';
      const goldMat = new THREE.MeshStandardMaterial({
        color: isMagma ? 0xf97316 : 0xfacc15,
        emissive: isMagma ? 0xea580c : 0xca8a04,
        emissiveIntensity: 0.7,
        metalness: isMagma ? 0.55 : 0.88,
        roughness: 0.18,
      });
      const pod = new THREE.Mesh(this.getChiliGeo(), goldMat);
      pod.scale.setScalar(1.2);
      pod.position.y = 0.14;
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(0.36, 0.025, 8, 22),
        new THREE.MeshBasicMaterial({ color: isMagma ? 0xfb923c : 0xfef08a }),
      );
      halo.rotation.x = Math.PI * 0.38;
      halo.position.y = 0.2;
      g.add(pod, halo);
      return g;
    }

    if (item.type === 'SUN_TACO_RELIC') {
      const sunGoldMat = new THREE.MeshStandardMaterial({
        color: 0xfde047,
        emissive: 0xd97706,
        emissiveIntensity: 0.65,
        metalness: 0.85,
        roughness: 0.16,
      });
      const relicShell = new THREE.Mesh(this.getTacoShellGeo(), sunGoldMat);
      relicShell.position.y = 0.06;
      const gem = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.16, 0),
        new THREE.MeshStandardMaterial({
          color: 0x38bdf8,
          emissive: 0x0ea5e9,
          emissiveIntensity: 0.9,
          roughness: 0.1,
        }),
      );
      gem.position.y = 0.28;
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(0.42, 0.028, 8, 24),
        new THREE.MeshBasicMaterial({ color: 0xfef08a }),
      );
      halo.rotation.x = Math.PI * 0.42;
      halo.position.y = 0.24;
      g.add(relicShell, gem, halo);
      return g;
    }

    if (item.type === 'CRYO_S3_CUBE') {
      const bucketMat = this.getMat(
        'cryo_s3_bucket_body',
        () =>
          new THREE.MeshStandardMaterial({
            color: 0x3f8624, // Iconic AWS S3 emerald bucket with icy glow
            emissive: 0x0e7490,
            emissiveIntensity: 0.28,
            roughness: 0.26,
            metalness: 0.16,
          }),
      );
      const chromeIceMat = this.getMat(
        'cryo_s3_chrome_rim',
        () =>
          new THREE.MeshStandardMaterial({
            color: 0xe0f7fa,
            emissive: 0x38bdf8,
            emissiveIntensity: 0.35,
            metalness: 0.68,
            roughness: 0.16,
          }),
      );
      const iceCubeMat = this.getMat(
        'cryo_s3_ice_cube',
        () =>
          new THREE.MeshStandardMaterial({
            color: 0xa5f3fc,
            emissive: 0x22d3ee,
            emissiveIntensity: 0.65,
            roughness: 0.08,
            metalness: 0.1,
            transparent: true,
            opacity: 0.86,
          }),
      );
      const snowflakeMat = this.getMat(
        'cryo_s3_snowflake',
        () =>
          new THREE.MeshStandardMaterial({
            color: 0xf0f9ff,
            emissive: 0x67e8f9,
            emissiveIntensity: 1.35,
            roughness: 0.08,
            metalness: 0.12,
          }),
      );

      // Tapered AWS S3 bucket body + frosted rims
      const bucketBody = new THREE.Mesh(
        new THREE.CylinderGeometry(0.36, 0.25, 0.5, 20),
        bucketMat,
      );
      bucketBody.position.y = 0.27;
      bucketBody.castShadow = true;

      const topRim = new THREE.Mesh(
        new THREE.TorusGeometry(0.36, 0.036, 10, 24),
        chromeIceMat,
      );
      topRim.rotation.x = Math.PI / 2;
      topRim.position.y = 0.52;

      const bottomRim = new THREE.Mesh(
        new THREE.TorusGeometry(0.25, 0.026, 8, 22),
        chromeIceMat,
      );
      bottomRim.rotation.x = Math.PI / 2;
      bottomRim.position.y = 0.03;

      // Arched bucket bail handle + side hinge lugs
      const bail = new THREE.Mesh(
        new THREE.TorusGeometry(0.35, 0.024, 8, 22, Math.PI),
        chromeIceMat,
      );
      bail.position.y = 0.52;
      for (const side of [-1, 1] as const) {
        const lug = new THREE.Mesh(
          new THREE.CylinderGeometry(0.04, 0.04, 0.06, 8),
          chromeIceMat,
        );
        lug.rotation.z = Math.PI / 2;
        lug.position.set(side * 0.36, 0.52, 0);
        g.add(lug);
      }

      // 360-degree procedural AWS S3 emblem sleeve with signature orange smile arrow
      const wrapMat = this.getMat('cryo_s3_label_wrap', () => {
        if (typeof document === 'undefined') {
          return new THREE.MeshStandardMaterial({
            color: 0xffffff,
            emissive: 0x38bdf8,
            emissiveIntensity: 0.4,
            transparent: true,
            side: THREE.DoubleSide,
          });
        }
        const canvas = document.createElement('canvas');
        canvas.width = 512;
        canvas.height = 128;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, 512, 128);
          for (const cx of [128, 384]) {
            ctx.fillStyle = 'rgba(15, 23, 42, 0.56)';
            ctx.fillRect(cx - 98, 18, 196, 92);
            ctx.strokeStyle = '#a5f3fc';
            ctx.lineWidth = 4;
            ctx.strokeRect(cx - 98, 18, 196, 92);
            ctx.fillStyle = '#ffffff';
            ctx.font = 'bold 34px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('AWS S3', cx, 50);
            ctx.strokeStyle = '#ff9900';
            ctx.lineWidth = 6;
            ctx.beginPath();
            ctx.arc(cx, 54, 48, 0.25 * Math.PI, 0.75 * Math.PI);
            ctx.stroke();
            ctx.fillStyle = '#67e8f9';
            ctx.font = 'bold 20px sans-serif';
            ctx.fillText('* CRYO *', cx, 94);
          }
        }
        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        return new THREE.MeshStandardMaterial({
          map: tex,
          emissive: 0xffffff,
          emissiveMap: tex,
          emissiveIntensity: 0.45,
          roughness: 0.35,
          transparent: true,
          side: THREE.DoubleSide,
        });
      });

      const labelSleeve = new THREE.Mesh(
        new THREE.CylinderGeometry(0.342, 0.284, 0.24, 20, 1, true),
        wrapMat,
      );
      labelSleeve.position.y = 0.27;

      // Packed translucent ice cubes peeking over top rim
      const iceSurface = new THREE.Mesh(
        new THREE.CircleGeometry(0.33, 18),
        iceCubeMat,
      );
      iceSurface.rotation.x = -Math.PI / 2;
      iceSurface.position.y = 0.46;

      const cubeGeo = new THREE.BoxGeometry(0.145, 0.145, 0.145);
      const cubeLayout: [number, number, number, number, number][] = [
        [-0.12, 0.53, 0.08, 0.32, 0.4],
        [0.12, 0.54, 0.07, -0.25, -0.35],
        [0.01, 0.55, -0.11, 0.42, 0.18],
        [-0.08, 0.52, -0.09, -0.38, 0.28],
        [0.08, 0.52, 0.14, 0.18, -0.45],
      ];
      for (const [ix, iy, iz, rx, rz] of cubeLayout) {
        const iceCube = new THREE.Mesh(cubeGeo, iceCubeMat);
        iceCube.position.set(ix, iy, iz);
        iceCube.rotation.set(rx, rx * 1.4, rz);
        g.add(iceCube);
      }

      // Sculpted 3D 6-point Crystal Snowflake hovering above the bucket
      const snowflakeGroup = new THREE.Group();
      snowflakeGroup.position.set(0, 0.8, 0);
      const hub = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), snowflakeMat);
      snowflakeGroup.add(hub);

      const armGeo = new THREE.BoxGeometry(0.46, 0.04, 0.04);
      const prongGeo = new THREE.BoxGeometry(0.13, 0.032, 0.032);
      for (let i = 0; i < 3; i++) {
        const angle = (i * Math.PI) / 3;
        const arm = new THREE.Mesh(armGeo, snowflakeMat);
        arm.rotation.y = angle;
        snowflakeGroup.add(arm);

        for (const end of [-1, 1] as const) {
          for (const wing of [-1, 1] as const) {
            const p = new THREE.Mesh(prongGeo, snowflakeMat);
            const dist = 0.16 * end;
            p.position.set(Math.cos(angle) * dist, 0, -Math.sin(angle) * dist);
            p.rotation.y = angle + wing * (Math.PI / 4);
            snowflakeGroup.add(p);
          }
        }
      }

      g.userData.snowflakeGroup = snowflakeGroup;
      g.add(bucketBody, topRim, bottomRim, bail, labelSleeve, iceSurface, snowflakeGroup);
      return g;
    }

    if (item.type === 'CRYO_CRYSTAL') {
      const cryoMat = new THREE.MeshStandardMaterial({
        color: 0x67e8f9,
        emissive: 0x0891b2,
        emissiveIntensity: 0.65,
        roughness: 0.12,
        metalness: 0.15,
      });
      for (const [cx, cy, cz, sc, rz] of [
        [0, 0.22, 0, 1.0, 0],
        [-0.14, 0.14, 0.08, 0.65, 0.45],
        [0.14, 0.14, -0.06, 0.7, -0.4],
      ] as [number, number, number, number, number][]) {
        const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.18 * sc, 0), cryoMat);
        shard.scale.set(0.75, 1.75, 0.75);
        shard.position.set(cx, cy, cz);
        shard.rotation.z = rz;
        g.add(shard);
      }
      return g;
    }

    if (item.type === 'MAGMA_EMBER') {
      const lavaMat = this.assets.getPbrMaterial('food_magma_ember', {
        key: 'lava',
        color: 0xf97316,
        roughness: 0.4,
        emissive: 0xea580c,
        emissiveIntensity: 0.9,
        hasAlbedo: true,
        hasNormal: true,
        hasRoughness: true,
      });
      const coal = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 1), lavaMat);
      coal.position.y = 0.22;
      g.add(coal);
      return g;
    }

    if (item.type === 'EXTINGUISHER') {
      const redMat = this.getMat(
        'ext_red',
        () => new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.28, metalness: 0.15 }),
      );
      const brassMat = this.getMat(
        'ext_brass',
        () => new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.78, roughness: 0.25 }),
      );
      const hoseMat = this.getMat(
        'ext_hose',
        () => new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.55 }),
      );
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.48, 14), redMat);
      tank.position.y = 0.26;
      tank.castShadow = true;
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.145, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), redMat);
      dome.position.y = 0.5;
      const valve = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.1, 10), brassMat);
      valve.position.y = 0.66;
      const gauge = new THREE.Mesh(
        new THREE.CylinderGeometry(0.045, 0.045, 0.025, 10),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.2 }),
      );
      gauge.rotation.x = Math.PI / 2;
      gauge.position.set(0, 0.66, 0.06);
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.04, 0.16), hoseMat);
      handle.position.set(0, 0.73, -0.04);
      const hose = new THREE.Mesh(
        new THREE.TubeGeometry(
          new THREE.CatmullRomCurve3([
            new THREE.Vector3(0.05, 0.65, 0.02),
            new THREE.Vector3(0.16, 0.52, 0.16),
            new THREE.Vector3(0.12, 0.38, 0.26),
          ]),
          10,
          0.024,
          6,
          false,
        ),
        hoseMat,
      );
      const nozzle = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.16, 10), hoseMat);
      nozzle.rotation.x = Math.PI * 0.52;
      nozzle.position.set(0.11, 0.36, 0.33);
      g.add(tank, dome, valve, gauge, handle, hose, nozzle);
      return g;
    }

    return g;
  }
}
