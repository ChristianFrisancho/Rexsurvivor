import * as THREE from 'three';
import type { CarriedItem, DinoClass, StationType } from '../types/gameTypes';
import type { AssetRegistry } from './AssetRegistry';
import { DinoRigBuilder, type DinoRig } from './DinoRigBuilder';
import { FoodMeshBuilder } from './FoodMeshBuilder';

export type { DinoRig };

export interface PterodactylRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  wingL: THREE.Group;
  wingR: THREE.Group;
  outerWingL?: THREE.Group;
  outerWingR?: THREE.Group;
  jawGroup?: THREE.Group;
  lootAnchor: THREE.Group;
  shadowMesh: THREE.Mesh;
}

export class MeshFactory {
  private readonly assets: AssetRegistry;
  private readonly solidMats = new Map<string, THREE.MeshStandardMaterial>();
  private readonly dinoRigBuilder: DinoRigBuilder;
  private readonly foodMeshBuilder: FoodMeshBuilder;

  constructor(assets: AssetRegistry) {
    this.assets = assets;
    this.dinoRigBuilder = new DinoRigBuilder(assets);
    this.foodMeshBuilder = new FoodMeshBuilder(assets);
  }

  private getSharedMat(
    key: string,
    factory: () => THREE.MeshStandardMaterial,
  ): THREE.MeshStandardMaterial {
    let mat = this.solidMats.get(key);
    if (!mat) {
      mat = factory();
      this.solidMats.set(key, mat);
    }
    return mat;
  }

  createDinoRig(dinoClass: DinoClass): DinoRig {
    return this.dinoRigBuilder.build(dinoClass);
  }

  createChefHatMesh(): THREE.Group {
    const hat = new THREE.Group();
    const whiteMat = this.getSharedMat(
      'chef_hat_white',
      () =>
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          roughness: 0.48,
          emissive: 0x334155,
          emissiveIntensity: 0.22,
        }),
    );
    const trimMat = this.getSharedMat(
      'chef_hat_gold_trim',
      () =>
        new THREE.MeshStandardMaterial({
          color: 0xfacc15,
          metalness: 0.65,
          roughness: 0.28,
          emissive: 0xca8a04,
          emissiveIntensity: 0.25,
        }),
    );
    const badgeMat = this.getSharedMat(
      'chef_hat_chili_badge',
      () =>
        new THREE.MeshStandardMaterial({
          color: 0xef4444,
          emissive: 0xdc2626,
          emissiveIntensity: 0.3,
          roughness: 0.35,
        }),
    );

    // Lower headband with golden chef ribbon & tiny red chili crest
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.255, 0.238, 0.16, 18), whiteMat);
    band.position.y = 0.08;
    band.castShadow = true;
    hat.add(band);

    const ribbon = new THREE.Mesh(new THREE.TorusGeometry(0.246, 0.02, 8, 22), trimMat);
    ribbon.rotation.x = Math.PI / 2;
    ribbon.position.y = 0.035;
    hat.add(ribbon);

    const badge = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), badgeMat);
    badge.scale.set(1.2, 0.75, 0.7);
    badge.position.set(0, 0.09, 0.25);
    hat.add(badge);

    // Vertical pleated flutes forming the toque column
    const pleatCount = 10;
    for (let i = 0; i < pleatCount; i++) {
      const a = (i / pleatCount) * Math.PI * 2;
      const flute = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.048, 0.22, 8), whiteMat);
      flute.position.set(Math.cos(a) * 0.205, 0.23, Math.sin(a) * 0.205);
      flute.rotation.z = -Math.cos(a) * 0.18;
      flute.rotation.x = Math.sin(a) * 0.18;
      flute.castShadow = true;
      hat.add(flute);
    }

    // Layered billowy crown puffs
    const puffPositions: [number, number, number, number][] = [
      [0, 0.39, 0, 0.26],
      [-0.16, 0.35, 0.09, 0.18],
      [0.16, 0.35, 0.09, 0.18],
      [-0.14, 0.35, -0.11, 0.17],
      [0.14, 0.35, -0.11, 0.17],
      [0, 0.36, 0.17, 0.17],
      [0, 0.36, -0.17, 0.17],
    ];
    for (const [px, py, pz, r] of puffPositions) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), whiteMat);
      puff.position.set(px, py, pz);
      puff.castShadow = true;
      hat.add(puff);
    }
    return hat;
  }

  createStationVisual(type: StationType): {
    group: THREE.Group;
    dynamicPart?: THREE.Object3D;
    ringHighlight: THREE.Mesh;
  } {
    const group = new THREE.Group();
    const woodMat = this.assets.getPbrMaterial('wood', {
      key: 'wood',
      color: 0xa16207,
      roughness: 0.58,
      hasAlbedo: true,
      hasNormal: true,
      hasRoughness: true,
    });
    const stoneMat = this.assets.getPbrMaterial('station_stone', {
      key: 'stone_wall',
      color: 0x475569,
      roughness: 0.72,
      hasAlbedo: true,
      hasNormal: true,
      hasRoughness: true,
    });
    const sandstoneMat = this.assets.getPbrMaterial('station_sandstone', {
      key: 'sandstone',
      color: 0xd97706,
      roughness: 0.68,
      hasAlbedo: true,
      hasNormal: true,
      hasRoughness: true,
    });
    const metalMat = this.getSharedMat(
      'station_metal',
      () =>
        new THREE.MeshStandardMaterial({
          color: 0x94a3b8,
          metalness: 0.45,
          roughness: 0.35,
        }),
    );
    const brassMat = this.getSharedMat(
      'station_brass',
      () =>
        new THREE.MeshStandardMaterial({
          color: 0xf59e0b,
          metalness: 0.72,
          roughness: 0.28,
        }),
    );

    let dynamicPart: THREE.Object3D | undefined;

    if (type === 'LASER_CORE') {
      const baseMat = new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        metalness: 0.42,
        roughness: 0.38,
        emissive: 0x0f172a,
        emissiveIntensity: 0.45,
      });
      const base = new THREE.Mesh(new THREE.CylinderGeometry(1.78, 2.02, 0.55, 8), sandstoneMat);
      base.position.y = 0.275;
      base.castShadow = true;
      base.receiveShadow = true;
      group.add(base);

      const tier = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.62, 0.36, 8), baseMat);
      tier.position.y = 0.72;
      tier.castShadow = true;
      group.add(tier);

      const brassTrim = new THREE.Mesh(new THREE.TorusGeometry(1.48, 0.06, 8, 24), brassMat);
      brassTrim.rotation.x = Math.PI / 2;
      brassTrim.position.y = 0.88;
      group.add(brassTrim);

      // 4 angled energy focusing pylons
      for (let i = 0; i < 4; i++) {
        const angle = (i * Math.PI) / 2 + Math.PI / 4;
        const prong = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.05, 0.24), metalMat);
        prong.position.set(Math.cos(angle) * 1.02, 1.32, Math.sin(angle) * 1.02);
        prong.rotation.z = Math.cos(angle) * 0.22;
        prong.rotation.x = -Math.sin(angle) * 0.22;
        prong.castShadow = true;
        const tipGlow = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.14, 0),
          new THREE.MeshStandardMaterial({
            color: 0x7dd3fc,
            emissive: 0x0ea5e9,
            emissiveIntensity: 0.65,
          }),
        );
        tipGlow.position.set(Math.cos(angle) * 0.88, 1.85, Math.sin(angle) * 0.88);
        group.add(prong, tipGlow);
      }

      const coreGroup = new THREE.Group();
      coreGroup.position.y = 1.72;

      const crystalMat = new THREE.MeshStandardMaterial({
        color: 0x67e8f9,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.72,
        roughness: 0.32,
        metalness: 0.25,
      });
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.54, 0), crystalMat);
      coreGroup.add(crystal);

      const gyroMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.9,
        metalness: 0.5,
        roughness: 0.2,
      });
      const gyroA = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.045, 8, 28), gyroMat);
      gyroA.rotation.x = Math.PI * 0.32;
      const gyroB = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.04, 8, 28), brassMat);
      gyroB.rotation.y = Math.PI * 0.38;
      gyroB.rotation.x = -Math.PI * 0.28;
      coreGroup.add(gyroA, gyroB);
      group.add(coreGroup);

      // Subtle glowing vertical beam emitter column above reactor
      const beamCol = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.34, 2.8, 12, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.22,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      beamCol.position.y = 3.1;
      group.add(beamCol);

      const chargeRing = new THREE.Mesh(
        new THREE.TorusGeometry(1.98, 0.09, 10, 36),
        new THREE.MeshStandardMaterial({
          color: 0x38bdf8,
          emissive: 0x38bdf8,
          emissiveIntensity: 0.9,
        }),
      );
      chargeRing.rotation.x = Math.PI / 2;
      chargeRing.position.y = 0.12;
      group.add(chargeRing);
      dynamicPart = coreGroup;
    } else if (type === 'TRASH') {
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.68, 0.14, 16), stoneMat);
      ped.position.y = 0.07;
      const bin = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.45, 0.88, 16), metalMat);
      bin.position.y = 0.54;
      bin.castShadow = true;
      bin.receiveShadow = true;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.055, 8, 18), brassMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.98;
      const hole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.46, 0.46, 0.06, 16),
        new THREE.MeshStandardMaterial({ color: 0x090d16, roughness: 0.92 }),
      );
      hole.position.y = 0.96;
      group.add(ped, bin, rim, hole);
    } else if (type === 'EXTINGUISHER_STAND') {
      const stand = new THREE.Mesh(
        new THREE.BoxGeometry(1.16, 0.18, 1.16),
        new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.48 }),
      );
      stand.position.y = 0.09;
      stand.receiveShadow = true;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.28, 10), metalMat);
      post.position.set(0, 0.72, -0.34);
      post.castShadow = true;
      const bracket = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.035, 6, 14), brassMat);
      bracket.rotation.x = Math.PI / 2;
      bracket.position.set(0, 0.72, -0.06);
      const extMesh = this.createItemMesh({ type: 'EXTINGUISHER', state: 'READY' });
      extMesh.position.set(0, 0.36, 0.06);
      extMesh.scale.setScalar(1.38);
      dynamicPart = extMesh;
      group.add(stand, post, bracket, extMesh);
    } else {
      // Upgraded wooden / stone counter frame with overhanging bevel top & corner posts
      const bodyMat = type === 'COMAL' || type === 'ASSEMBLY' ? stoneMat : woodMat;
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.84, 1.56), bodyMat);
      base.position.y = 0.42;
      base.castShadow = true;
      base.receiveShadow = true;
      group.add(base);

      const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.1, 1.68), stoneMat);
      plinth.position.y = 0.05;
      plinth.receiveShadow = true;
      const topSlab = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.12, 1.7), woodMat);
      topSlab.position.y = 0.89;
      topSlab.castShadow = true;
      topSlab.receiveShadow = true;
      group.add(plinth, topSlab);

      if (type === 'CRATE_TORTILLA') {
        const basketMat = this.getSharedMat(
          'tortillero_basket',
          () => new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.78 }),
        );
        const clothMat = this.getSharedMat(
          'tortillero_cloth',
          () => new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.65 }),
        );
        const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.38, 0.24, 18), basketMat);
        basket.position.y = 1.04;
        basket.castShadow = true;
        const cloth = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.055, 8, 18), clothMat);
        cloth.rotation.x = Math.PI / 2;
        cloth.position.y = 1.13;
        group.add(basket, cloth);

        const tortillaMat = this.assets.getPbrMaterial('food_tortilla', {
          key: 'tortilla',
          color: 0xfde047,
          roughness: 0.62,
          hasAlbedo: true,
          hasNormal: true,
          hasRoughness: true,
        });
        for (let i = 0; i < 6; i++) {
          const t = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.37, 0.045, 18), tortillaMat);
          t.position.set((i % 2 === 0 ? 1 : -1) * 0.015, 0.99 + i * 0.045, 0);
          t.rotation.y = i * 0.5;
          group.add(t);
        }
      } else if (type === 'CRATE_MEAT') {
        const iceTray = new THREE.Mesh(
          new THREE.BoxGeometry(1.42, 0.08, 1.42),
          new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.2, metalness: 0.1 }),
        );
        iceTray.position.y = 0.97;
        group.add(iceTray);
        for (let i = -1; i <= 1; i += 2) {
          const steak = this.foodMeshBuilder.build({ type: 'MEAT', state: 'RAW' });
          steak.position.set(i * 0.34, 0.98, i * 0.08);
          steak.rotation.y = i * 0.28;
          steak.scale.setScalar(1.02);
          group.add(steak);
        }
      } else if (type === 'CRATE_CHILI') {
        const railPositions: [number, number, number, number][] = [
          [0, 1.06, 0.74, 0],
          [0, 1.06, -0.74, 0],
          [-0.74, 1.06, 0, Math.PI / 2],
          [0.74, 1.06, 0, Math.PI / 2],
        ];
        for (const [rx, ry, rz, rot] of railPositions) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.22, 0.1), woodMat);
          rail.position.set(rx, ry, rz);
          rail.rotation.y = rot;
          group.add(rail);
        }
        const slots: [number, number, number, number][] = [
          [-0.36, 1.02, -0.25, 0.4],
          [0.24, 1.02, -0.32, -0.7],
          [-0.22, 1.04, 0.28, 1.2],
          [0.34, 1.03, 0.24, -1.8],
          [0.02, 1.12, -0.02, 2.3],
        ];
        for (const [cx, cy, cz, ry] of slots) {
          const chili = this.foodMeshBuilder.build({ type: 'CHILI', state: 'RAW' });
          chili.position.set(cx, cy, cz);
          chili.rotation.y = ry;
          chili.scale.setScalar(1.08);
          group.add(chili);
        }
      } else if (type === 'CHOP_BOARD') {
        const board = new THREE.Mesh(
          new THREE.BoxGeometry(1.22, 0.08, 0.94),
          new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.48 }),
        );
        board.position.y = 0.98;
        board.receiveShadow = true;
        // Pivot at the grip so blade and handle always move together.
        const cleaver = new THREE.Group();
        cleaver.position.set(0.45, 1.07, 0.29);
        cleaver.rotation.y = -0.2;
        const cleaverBlade = new THREE.Mesh(
          new THREE.BoxGeometry(0.28, 0.045, 0.62),
          new THREE.MeshStandardMaterial({ color: 0xdbeafe, metalness: 0.36, roughness: 0.4 }),
        );
        cleaverBlade.position.set(0, 0, -0.47);
        cleaverBlade.castShadow = true;
        const cleaverHandle = new THREE.Mesh(
          new THREE.CylinderGeometry(0.055, 0.065, 0.36, 8),
          new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.65 }),
        );
        cleaverHandle.rotation.x = Math.PI / 2;
        cleaver.add(cleaverBlade, cleaverHandle);
        dynamicPart = cleaver;
        group.add(board, cleaver);
      } else if (type === 'COMAL') {
        const emberMat = this.assets.getPbrMaterial('comal_lava', {
          key: 'lava',
          color: 0xf97316,
          emissive: 0xea580c,
          emissiveIntensity: 1.25,
          roughness: 0.5,
          hasAlbedo: true,
        });
        const emberBed = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.56, 0.08, 20), emberMat);
        emberBed.position.y = 0.95;
        const copperRim = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.055, 8, 24), brassMat);
        copperRim.rotation.x = Math.PI / 2;
        copperRim.position.y = 0.99;
        const pan = new THREE.Mesh(
          new THREE.CylinderGeometry(0.68, 0.64, 0.075, 22),
          new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.52, roughness: 0.36 }),
        );
        pan.position.y = 1.01;
        pan.receiveShadow = true;
        group.add(emberBed, copperRim, pan);
      } else if (type === 'ASSEMBLY') {
        const marble = new THREE.Mesh(
          new THREE.BoxGeometry(1.72, 0.09, 1.72),
          new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.24 }),
        );
        marble.position.y = 0.97;
        marble.receiveShadow = true;
        const plate = new THREE.Mesh(
          new THREE.CylinderGeometry(0.5, 0.42, 0.045, 20),
          new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.18 }),
        );
        plate.position.set(-0.08, 1.03, 0.06);
        // Sculpted stone molcajete guacamole bowl
        const molca = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.14, 0.16, 12), stoneMat);
        molca.position.set(0.48, 1.08, -0.44);
        const guacFill = new THREE.Mesh(
          new THREE.SphereGeometry(0.16, 10, 8),
          new THREE.MeshStandardMaterial({ color: 0x84cc16, roughness: 0.35 }),
        );
        guacFill.scale.set(1, 0.45, 1);
        guacFill.position.set(0.48, 1.15, -0.44);
        const salsaCup = new THREE.Mesh(
          new THREE.CylinderGeometry(0.13, 0.1, 0.1, 10),
          new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.25 }),
        );
        salsaCup.position.set(-0.5, 1.06, -0.48);
        group.add(marble, plate, molca, guacFill, salsaCup);
      }
    }

    const highlightRadius = type === 'LASER_CORE' ? 2.25 : 1.22;
    const ringHighlight = new THREE.Mesh(
      new THREE.RingGeometry(highlightRadius - 0.12, highlightRadius, 28),
      new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
      }),
    );
    ringHighlight.rotation.x = -Math.PI / 2;
    ringHighlight.position.y = 0.05;
    ringHighlight.visible = false;
    group.add(ringHighlight);

    return { group, dynamicPart, ringHighlight };
  }

  createItemMesh(item: CarriedItem): THREE.Group {
    return this.foodMeshBuilder.build(item);
  }

  createChiliBushMesh(): { root: THREE.Group; fruitsGroup: THREE.Group } {
    const root = new THREE.Group();
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.72 });
    const leafLightMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.65 });
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.28, 0.56, 8),
      new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 }),
    );
    trunk.position.y = 0.28;
    trunk.castShadow = true;
    root.add(trunk);

    const offsets: [number, number, number, number][] = [
      [0, 0.78, 0, 0.68],
      [-0.42, 0.62, 0.24, 0.5],
      [0.42, 0.62, -0.18, 0.5],
      [0.14, 0.66, 0.42, 0.48],
      [-0.24, 0.68, -0.36, 0.46],
      [0, 1.05, 0, 0.48],
    ];
    const dummy = new THREE.Object3D();
    const foliageInst = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(1, 1),
      leafMat,
      offsets.length,
    );
    foliageInst.castShadow = true;
    foliageInst.receiveShadow = true;
    offsets.forEach(([bx, by, bz, r], idx) => {
      dummy.position.set(bx, by, bz);
      dummy.rotation.set(idx * 0.4, idx * 0.9, 0);
      dummy.scale.set(r * 1.1, r * 0.92, r * 1.1);
      dummy.updateMatrix();
      foliageInst.setMatrixAt(idx, dummy.matrix);
    });
    foliageInst.instanceMatrix.needsUpdate = true;
    root.add(foliageInst);

    // Leaf fronds crowning the chili bush
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      const frond = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.48, 5), leafLightMat);
      frond.position.set(Math.cos(a) * 0.48, 0.95, Math.sin(a) * 0.48);
      frond.rotation.z = -Math.cos(a) * 0.8;
      frond.rotation.x = Math.sin(a) * 0.8;
      root.add(frond);
    }

    const fruitsGroup = new THREE.Group();
    const fruitPos: [number, number, number, number][] = [
      [-0.5, 0.78, 0.48, 0.3],
      [0.5, 0.88, 0.42, -0.4],
      [0.05, 1.24, 0.38, 0.2],
      [-0.25, 0.74, -0.48, -0.3],
      [0.4, 0.74, -0.45, 0.5],
      [0.18, 0.76, 0.52, -0.2],
    ];
    for (const [fx, fy, fz, ry] of fruitPos) {
      const pod = this.foodMeshBuilder.build({ type: 'CHILI', state: 'RAW' });
      pod.position.set(fx, fy, fz);
      pod.rotation.set(0.35, ry, Math.PI * 0.42);
      pod.scale.setScalar(0.88);
      fruitsGroup.add(pod);
    }
    root.add(fruitsGroup);
    return { root, fruitsGroup };
  }

  createMeatNestMesh(): { root: THREE.Group; meatGroup: THREE.Group } {
    const root = new THREE.Group();
    const nest = new THREE.Mesh(
      new THREE.TorusGeometry(0.82, 0.22, 8, 20),
      new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.88 }),
    );
    nest.rotation.x = Math.PI / 2;
    nest.position.y = 0.16;
    nest.castShadow = true;
    nest.receiveShadow = true;

    const hayBed = new THREE.Mesh(
      new THREE.CylinderGeometry(0.75, 0.8, 0.12, 16),
      new THREE.MeshStandardMaterial({ color: 0xa16207, roughness: 0.92 }),
    );
    hayBed.position.y = 0.08;
    root.add(nest, hayBed);

    const meatGroup = new THREE.Group();
    const primeSteak = this.foodMeshBuilder.build({ type: 'MEAT', state: 'RAW' });
    primeSteak.position.set(-0.08, 0.2, 0);
    primeSteak.scale.setScalar(1.45);
    primeSteak.rotation.y = 0.3;

    const secondSteak = this.foodMeshBuilder.build({ type: 'MEAT', state: 'RAW' });
    secondSteak.position.set(0.14, 0.35, 0.1);
    secondSteak.scale.setScalar(1.25);
    secondSteak.rotation.set(0.15, -0.5, 0.12);
    meatGroup.add(primeSteak, secondSteak);
    root.add(meatGroup);
    return { root, meatGroup };
  }

  createMutationTotem(): { root: THREE.Group; crystal: THREE.Mesh } {
    const root = new THREE.Group();
    const sandstoneMat = this.assets.getPbrMaterial('totem_sandstone', {
      key: 'sandstone',
      color: 0xb45309,
      roughness: 0.68,
      hasAlbedo: true,
      hasNormal: true,
      hasRoughness: true,
    });
    const obsidianMat = this.getSharedMat(
      'totem_obsidian',
      () => new THREE.MeshStandardMaterial({ color: 0x312e81, roughness: 0.42, metalness: 0.2 }),
    );
    const gold = this.getSharedMat(
      'totem_gold',
      () =>
        new THREE.MeshStandardMaterial({
          color: 0xfacc15,
          metalness: 0.78,
          roughness: 0.24,
        }),
    );

    // Stepped pyramid base
    const step1 = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.45, 1.9), sandstoneMat);
    step1.position.y = 0.225;
    step1.castShadow = true;
    step1.receiveShadow = true;
    const step2 = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.55, 1.45), sandstoneMat);
    step2.position.y = 0.72;
    step2.castShadow = true;
    root.add(step1, step2);

    // Central carved obsidian serpent column with flanking wings
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.54, 1.25, 8), obsidianMat);
    col.position.y = 1.62;
    col.castShadow = true;
    root.add(col);

    for (const side of [-1, 1] as const) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.92, 0.18), gold);
      wing.position.set(side * 0.62, 1.72, 0);
      wing.rotation.z = -side * 0.28;
      wing.castShadow = true;
      root.add(wing);
    }

    // Carved Ancient T-Rex Stone Head Idol atop pillar
    const idolHead = new THREE.Group();
    idolHead.position.set(0, 2.38, 0.08);
    const cranium = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.62, 0.88), obsidianMat);
    cranium.castShadow = true;
    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.42, 0.54), sandstoneMat);
    snout.position.set(0, -0.02, 0.52);
    const browCrown = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.14, 0.94), gold);
    browCrown.position.y = 0.34;
    idolHead.add(cranium, snout, browCrown);

    for (const side of [-1, 1] as const) {
      const eye = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 8, 8),
        new THREE.MeshStandardMaterial({
          color: 0xe879f9,
          emissive: 0xc026d3,
          emissiveIntensity: 1.5,
        }),
      );
      eye.position.set(side * 0.28, 0.1, 0.42);
      idolHead.add(eye);
    }
    root.add(idolHead);

    // Floating Amethyst Crystal with attached orbiting holographic rune rings
    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.44, 0),
      new THREE.MeshStandardMaterial({
        color: 0xc084fc,
        emissive: 0x9333ea,
        emissiveIntensity: 1.4,
        roughness: 0.14,
      }),
    );
    crystal.position.y = 3.35;

    const ringA = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.04, 8, 28), gold);
    ringA.rotation.x = Math.PI * 0.36;
    const ringB = new THREE.Mesh(
      new THREE.TorusGeometry(0.62, 0.035, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0xe879f9 }),
    );
    ringB.rotation.y = Math.PI * 0.4;
    ringB.rotation.x = -Math.PI * 0.25;
    crystal.add(ringA, ringB);

    root.add(crystal);
    return { root, crystal };
  }

  createPressurePlate(): {
    root: THREE.Group;
    padMesh: THREE.Mesh;
    padMat: THREE.MeshStandardMaterial;
  } {
    const root = new THREE.Group();
    const frameMat = this.assets.getPbrMaterial('plate_frame', {
      key: 'sandstone',
      color: 0x64748b,
      roughness: 0.72,
      hasAlbedo: true,
      hasNormal: true,
      hasRoughness: true,
    });
    const frame = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.14, 2.2), frameMat);
    frame.position.y = 0.07;
    frame.receiveShadow = true;

    const padMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      emissive: 0x000000,
      emissiveIntensity: 0.9,
      roughness: 0.4,
    });
    const padMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.96, 0.14, 8), padMat);
    padMesh.position.y = 0.15;
    root.add(frame, padMesh);
    return { root, padMesh, padMat };
  }

  createBoulderMesh(radius = 0.85): THREE.Mesh {
    const mat = this.assets.getPbrMaterial('boulder', {
      key: 'stone_wall',
      color: 0x78716c,
      roughness: 0.8,
      hasAlbedo: true,
      hasNormal: true,
      hasRoughness: true,
    });
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(radius, 1), mat);
    rock.castShadow = true;
    rock.receiveShadow = true;
    return rock;
  }

  createCageMesh(): { root: THREE.Group; barsGroup: THREE.Group } {
    const root = new THREE.Group();
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 0.16, 2.2),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 }),
    );
    base.position.y = 0.08;
    base.receiveShadow = true;
    root.add(base);

    const barsGroup = new THREE.Group();
    const ironMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.8,
      roughness: 0.3,
    });
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.14, 2.1), ironMat);
    roof.position.y = 1.95;
    roof.castShadow = true;
    barsGroup.add(roof);

    const barPositions: [number, number, number][] = [];
    for (let i = -2; i <= 2; i++) {
      const p = i * 0.42;
      barPositions.push([p, 1.0, 0.96]);
      barPositions.push([p, 1.0, -0.96]);
      barPositions.push([-0.96, 1.0, p]);
      barPositions.push([0.96, 1.0, p]);
    }
    const barsInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.05, 0.05, 1.85, 8),
      ironMat,
      barPositions.length,
    );
    const dummy = new THREE.Object3D();
    barPositions.forEach(([bx, by, bz], idx) => {
      dummy.position.set(bx, by, bz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      barsInst.setMatrixAt(idx, dummy.matrix);
    });
    barsInst.instanceMatrix.needsUpdate = true;
    barsGroup.add(barsInst);
    root.add(barsGroup);
    return { root, barsGroup };
  }

  createGoldenChest(): { root: THREE.Group; lidGroup: THREE.Group } {
    const root = new THREE.Group();
    const wood = this.assets.getPbrMaterial('wood', {
      key: 'wood',
      color: 0x78350f,
      roughness: 0.6,
      hasAlbedo: true,
      hasNormal: true,
    });
    const gold = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xca8a04,
      emissiveIntensity: 0.45,
      metalness: 0.85,
      roughness: 0.22,
    });
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.75, 1.05), wood);
    box.position.y = 0.375;
    box.castShadow = true;
    const band = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.14, 1.08), gold);
    band.position.y = 0.68;

    const lidGroup = new THREE.Group();
    lidGroup.position.set(0, 0.75, -0.5);
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.54, 1.5, 12, 1, false, 0, Math.PI), gold);
    lid.rotation.z = Math.PI / 2;
    lid.position.set(0, 0.04, 0.5);
    lid.castShadow = true;
    lidGroup.add(lid);

    root.add(box, band, lidGroup);
    return { root, lidGroup };
  }

  createPterodactylRig(): PterodactylRig {
    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    const bodyMat = this.assets
      .getPbrMaterial('ptero_body', {
        key: 'scales',
        color: 0x9333ea,
        roughness: 0.42,
        hasNormal: true,
        hasRoughness: true,
      })
      .clone();
    bodyMat.color.setHex(0x9333ea);

    const wingMat = new THREE.MeshStandardMaterial({
      color: 0xa855f7,
      roughness: 0.48,
      side: THREE.DoubleSide,
    });
    const crestMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.32 });
    const beakMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.3 });

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.27, 0.68, 6, 12), bodyMat);
    torso.rotation.x = Math.PI / 2;
    torso.castShadow = true;
    bodyGroup.add(torso);

    // Sculpted head + crested skull + upper beak + articulated snapping lower jaw
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 0.45, 8), bodyMat);
    neck.rotation.x = Math.PI * 0.38;
    neck.position.set(0, 0.16, 0.48);
    bodyGroup.add(neck);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), bodyMat);
    head.position.set(0, 0.3, 0.66);
    const upperBeak = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.72, 8), beakMat);
    upperBeak.rotation.x = Math.PI / 2;
    upperBeak.position.set(0, 0.28, 1.12);
    upperBeak.castShadow = true;

    const crest = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.68, 6), crestMat);
    crest.rotation.x = -Math.PI * 0.42;
    crest.position.set(0, 0.42, 0.38);

    const jawGroup = new THREE.Group();
    jawGroup.position.set(0, 0.22, 0.72);
    const lowerBeak = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.56, 6), beakMat);
    lowerBeak.rotation.x = Math.PI / 2;
    lowerBeak.position.set(0, -0.02, 0.28);
    jawGroup.add(lowerBeak);

    for (const side of [-1, 1] as const) {
      const eye = new THREE.Mesh(
        new THREE.SphereGeometry(0.055, 6, 6),
        new THREE.MeshBasicMaterial({ color: 0xfef08a }),
      );
      eye.position.set(side * 0.16, 0.34, 0.74);
      bodyGroup.add(eye);
    }

    bodyGroup.add(head, upperBeak, crest, jawGroup);

    // Diamond tail rudder
    const tailRudder = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.55, 4), crestMat);
    tailRudder.rotation.x = -Math.PI / 2;
    tailRudder.position.set(0, 0.05, -0.68);
    bodyGroup.add(tailRudder);

    // Two-joint articulated swept leather wings
    const makeWing = (side: -1 | 1) => {
      const inner = new THREE.Group();
      inner.position.set(side * 0.22, 0.1, 0.12);

      const innerShape = new THREE.Shape();
      innerShape.moveTo(0, 0.35);
      innerShape.lineTo(side * 0.95, 0.28);
      innerShape.lineTo(side * 0.9, -0.35);
      innerShape.lineTo(0, -0.32);
      innerShape.closePath();

      const innerBlade = new THREE.Mesh(
        new THREE.ExtrudeGeometry(innerShape, { depth: 0.04, bevelEnabled: false }),
        wingMat,
      );
      innerBlade.rotation.x = Math.PI / 2;
      innerBlade.castShadow = true;
      inner.add(innerBlade);

      const outer = new THREE.Group();
      outer.position.set(side * 0.95, 0, 0);

      const outerShape = new THREE.Shape();
      outerShape.moveTo(0, 0.28);
      outerShape.lineTo(side * 1.15, -0.08);
      outerShape.lineTo(side * 0.85, -0.32);
      outerShape.lineTo(0, -0.35);
      outerShape.closePath();

      const outerBlade = new THREE.Mesh(
        new THREE.ExtrudeGeometry(outerShape, { depth: 0.035, bevelEnabled: false }),
        wingMat,
      );
      outerBlade.rotation.x = Math.PI / 2;
      outerBlade.castShadow = true;
      outer.add(outerBlade);

      inner.add(outer);
      return { inner, outer };
    };
    const wL = makeWing(-1);
    const wR = makeWing(1);
    bodyGroup.add(wL.inner, wR.inner);

    const lootAnchor = new THREE.Group();
    lootAnchor.position.set(0, -0.45, 0.15);
    bodyGroup.add(lootAnchor);

    const shadowMesh = new THREE.Mesh(
      new THREE.CircleGeometry(1.1, 20),
      new THREE.MeshBasicMaterial({
        color: 0x000000,
        transparent: true,
        opacity: 0.38,
      }),
    );
    shadowMesh.rotation.x = -Math.PI / 2;
    shadowMesh.position.y = 0.03;

    return {
      root,
      bodyGroup,
      wingL: wL.inner,
      wingR: wR.inner,
      outerWingL: wL.outer,
      outerWingR: wR.outer,
      jawGroup,
      lootAnchor,
      shadowMesh,
    };
  }

  createMiniDinoRig(): DinoRig {
    const rig = this.createDinoRig('VELOCIRAPTOR');
    rig.bodyMat.color.setHex(0x2dd4bf);
    rig.root.scale.setScalar(0.62);
    return rig;
  }

  createMeteorMesh(): THREE.Group {
    const group = new THREE.Group();
    const rockMat = this.assets.getPbrMaterial('meteor', {
      key: 'meteor',
      color: 0x9a3412,
      roughness: 0.72,
      emissive: 0xea580c,
      emissiveIntensity: 0.85,
      hasAlbedo: true,
      hasNormal: true,
      hasRoughness: true,
    });
    const sphere = new THREE.Mesh(new THREE.DodecahedronGeometry(3.8, 2), rockMat);
    sphere.castShadow = true;

    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(4.45, 22, 18),
      new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.32,
        side: THREE.BackSide,
      }),
    );

    // Sculpted blazing atmospheric entry plasma tail streaming behind
    const tailOuter = new THREE.Mesh(
      new THREE.ConeGeometry(4.3, 18.0, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    tailOuter.rotation.x = -Math.PI * 0.35;
    tailOuter.rotation.z = 0.24;
    tailOuter.position.set(-2.0, 7.6, -5.0);

    const tailInner = new THREE.Mesh(
      new THREE.ConeGeometry(2.6, 13.5, 14, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    tailInner.rotation.x = -Math.PI * 0.35;
    tailInner.rotation.z = 0.24;
    tailInner.position.set(-1.4, 5.6, -3.7);

    group.add(sphere, halo, tailOuter, tailInner);
    return group;
  }
}

