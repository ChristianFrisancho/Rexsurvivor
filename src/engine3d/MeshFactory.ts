import * as THREE from 'three';
import type { CarriedItem, DinoClass, StationType } from '../types/gameTypes';
import type { AssetRegistry } from './AssetRegistry';
import { DinoRigBuilder, type DinoRig } from './DinoRigBuilder';

export type { DinoRig };

export interface PterodactylRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  wingL: THREE.Group;
  wingR: THREE.Group;
  lootAnchor: THREE.Group;
  shadowMesh: THREE.Mesh;
}

export class MeshFactory {
  private readonly assets: AssetRegistry;
  private readonly solidMats = new Map<string, THREE.MeshStandardMaterial>();
  private readonly dinoRigBuilder: DinoRigBuilder;

  constructor(assets: AssetRegistry) {
    this.assets = assets;
    this.dinoRigBuilder = new DinoRigBuilder(assets);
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
      roughness: 0.6,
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
    const metalMat = this.getSharedMat(
      'station_metal',
      () =>
        new THREE.MeshStandardMaterial({
          color: 0x94a3b8,
          metalness: 0.35,
          roughness: 0.42,
        }),
    );

    let dynamicPart: THREE.Object3D | undefined;

    if (type === 'LASER_CORE') {
      const baseMat = new THREE.MeshStandardMaterial({
        color: 0x334155,
        metalness: 0.32,
        roughness: 0.48,
        emissive: 0x0f172a,
        emissiveIntensity: 0.4,
      });
      const base = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 1.85, 0.65, 8), baseMat);
      base.position.y = 0.325;
      base.castShadow = true;
      base.receiveShadow = true;
      group.add(base);

      const collar = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.35, 0.45, 8), metalMat);
      collar.position.y = 0.85;
      collar.castShadow = true;
      group.add(collar);

      // Vertical emitter prongs
      for (let i = 0; i < 4; i++) {
        const angle = (i * Math.PI) / 2 + Math.PI / 4;
        const prong = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.85, 0.22), metalMat);
        prong.position.set(Math.cos(angle) * 0.95, 1.32, Math.sin(angle) * 0.95);
        prong.castShadow = true;
        group.add(prong);
      }

      const crystalMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0ea5e9,
        emissiveIntensity: 1.4,
        roughness: 0.15,
        metalness: 0.2,
      });
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.56, 0), crystalMat);
      crystal.position.y = 1.68;
      group.add(crystal);

      const chargeRingMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.8,
      });
      const chargeRing = new THREE.Mesh(new THREE.TorusGeometry(1.92, 0.1, 10, 36), chargeRingMat);
      chargeRing.rotation.x = Math.PI / 2;
      chargeRing.position.y = 0.12;
      group.add(chargeRing);
      dynamicPart = crystal;
    } else if (type === 'TRASH') {
      const bin = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.46, 0.95, 14), metalMat);
      bin.position.y = 0.475;
      bin.castShadow = true;
      bin.receiveShadow = true;
      const hole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 0.45, 0.06, 14),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.9 }),
      );
      hole.position.y = 0.94;
      group.add(bin, hole);
    } else if (type === 'EXTINGUISHER_STAND') {
      const stand = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, 0.18, 1.1),
        new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.5 }),
      );
      stand.position.y = 0.09;
      stand.receiveShadow = true;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.25, 10), metalMat);
      post.position.set(0, 0.68, -0.32);
      post.castShadow = true;
      const extMesh = this.createItemMesh({ type: 'EXTINGUISHER', state: 'READY' });
      extMesh.position.set(0, 0.42, 0.06);
      extMesh.scale.setScalar(1.35);
      dynamicPart = extMesh;
      group.add(stand, post, extMesh);
    } else {
      // Standard counter base
      const base = new THREE.Mesh(
        new THREE.BoxGeometry(1.62, 0.92, 1.62),
        type === 'COMAL' || type === 'ASSEMBLY' ? stoneMat : woodMat,
      );
      base.position.y = 0.46;
      base.castShadow = true;
      base.receiveShadow = true;
      group.add(base);

      if (type === 'CRATE_TORTILLA') {
        const rim = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.14, 1.7), woodMat);
        rim.position.y = 0.92;
        group.add(rim);
        const tortMat = new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.7 });
        for (let i = 0; i < 4; i++) {
          const t = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 16), tortMat);
          t.position.set(0, 0.96 + i * 0.06, 0);
          group.add(t);
        }
      } else if (type === 'CRATE_MEAT') {
        const steakMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.55 });
        for (let i = -1; i <= 1; i += 2) {
          const steak = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.16, 0.8), steakMat);
          steak.position.set(i * 0.34, 1.0, 0);
          group.add(steak);
        }
      } else if (type === 'CRATE_CHILI') {
        const chiliMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35 });
        for (let i = -1; i <= 1; i++) {
          const ch = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.32, 4, 8), chiliMat);
          ch.rotation.z = Math.PI / 2;
          ch.rotation.y = i * 0.4;
          ch.position.set(i * 0.32, 1.0, (i % 2) * 0.2);
          group.add(ch);
        }
      } else if (type === 'CHOP_BOARD') {
        const board = new THREE.Mesh(
          new THREE.BoxGeometry(1.15, 0.1, 0.9),
          new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.55 }),
        );
        board.position.y = 0.97;
        const knife = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.55), metalMat);
        knife.position.set(0.45, 1.04, 0);
        knife.rotation.y = 0.25;
        group.add(board, knife);
      } else if (type === 'COMAL') {
        const ember = new THREE.Mesh(
          new THREE.TorusGeometry(0.56, 0.07, 8, 20),
          new THREE.MeshStandardMaterial({
            color: 0xf97316,
            emissive: 0xea580c,
            emissiveIntensity: 1.3,
          }),
        );
        ember.rotation.x = Math.PI / 2;
        ember.position.y = 0.95;
        const pan = new THREE.Mesh(
          new THREE.CylinderGeometry(0.64, 0.6, 0.08, 20),
          new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.35, roughness: 0.45 }),
        );
        pan.position.y = 0.99;
        group.add(ember, pan);
      } else if (type === 'ASSEMBLY') {
        const marble = new THREE.Mesh(
          new THREE.BoxGeometry(1.66, 0.08, 1.66),
          new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.28 }),
        );
        marble.position.y = 0.96;
        const plate = new THREE.Mesh(
          new THREE.CylinderGeometry(0.5, 0.44, 0.05, 20),
          new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 }),
        );
        plate.position.y = 1.02;
        group.add(marble, plate);
      }
    }

    const highlightRadius = type === 'LASER_CORE' ? 2.15 : 1.18;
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
    const g = new THREE.Group();
    if (item.type === 'TORTILLA') {
      const m = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.32, 0.06, 16),
        new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.7 }),
      );
      m.castShadow = true;
      g.add(m);
    } else if (item.type === 'MEAT') {
      const color =
        item.state === 'COOKED'
          ? 0x78350f
          : item.state === 'BURNED'
            ? 0x1f2937
            : item.state === 'CHOPPED'
              ? 0xf87171
              : 0xef4444;
      const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.5 });
      if (item.state === 'CHOPPED') {
        for (let i = -1; i <= 1; i++) {
          const bit = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.18), mat);
          bit.position.set(i * 0.18, 0.08, (i % 2) * 0.12);
          bit.castShadow = true;
          g.add(bit);
        }
      } else {
        const patty = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.16, 0.36), mat);
        patty.position.y = 0.09;
        patty.castShadow = true;
        g.add(patty);
      }
    } else if (item.type === 'CHILI') {
      const mat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35 });
      const stemMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.5 });
      if (item.state === 'CHOPPED') {
        for (let i = -1; i <= 1; i++) {
          const sl = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 10), mat);
          sl.position.set(i * 0.15, 0.06, (i % 2) * 0.12);
          g.add(sl);
        }
      } else {
        const pod = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.3, 6, 10), mat);
        pod.rotation.z = Math.PI / 2;
        pod.position.y = 0.12;
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.12, 6), stemMat);
        stem.position.set(0.22, 0.16, 0);
        stem.rotation.z = -0.4;
        g.add(pod, stem);
      }
    } else if (item.type === 'TACO_CLASSIC' || item.type === 'TACO_SPICY') {
      const spicy = item.type === 'TACO_SPICY';
      const shell = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.32, 0.52, 16, 1, false, 0, Math.PI),
        new THREE.MeshStandardMaterial({
          color: spicy ? 0xf97316 : 0xfacc15,
          emissive: spicy ? 0xea580c : 0x000000,
          emissiveIntensity: spicy ? 0.45 : 0,
          roughness: 0.6,
          side: THREE.DoubleSide,
        }),
      );
      shell.rotation.z = Math.PI / 2;
      shell.rotation.x = Math.PI / 2;
      shell.position.y = 0.16;
      shell.castShadow = true;

      const filling = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.16, 0.2),
        new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.65 }),
      );
      filling.position.y = 0.2;
      const salsa = new THREE.Mesh(
        new THREE.BoxGeometry(0.36, 0.1, 0.14),
        new THREE.MeshStandardMaterial({ color: spicy ? 0xdc2626 : 0x22c55e, roughness: 0.4 }),
      );
      salsa.position.y = 0.3;
      g.add(shell, filling, salsa);
    } else if (item.type === 'GOLDEN_CHILI') {
      const goldMat = new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: 0xeab308,
        emissiveIntensity: 0.7,
        metalness: 0.85,
        roughness: 0.2,
      });
      const pod = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.36, 6, 12), goldMat);
      pod.rotation.z = Math.PI / 2;
      pod.position.y = 0.16;
      g.add(pod);
    } else if (item.type === 'EXTINGUISHER') {
      const tank = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.14, 0.48, 12),
        new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35 }),
      );
      tank.position.y = 0.26;
      tank.castShadow = true;
      const nozzle = new THREE.Mesh(
        new THREE.ConeGeometry(0.08, 0.2, 8),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5 }),
      );
      nozzle.rotation.x = Math.PI / 2;
      nozzle.position.set(0, 0.45, 0.2);
      g.add(tank, nozzle);
    }
    return g;
  }

  createChiliBushMesh(): { root: THREE.Group; fruitsGroup: THREE.Group } {
    const root = new THREE.Group();
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.78 });
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.25, 0.5, 8),
      new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 }),
    );
    trunk.position.y = 0.25;
    root.add(trunk);

    const offsets: [number, number, number, number][] = [
      [0, 0.72, 0, 0.65],
      [-0.38, 0.58, 0.2, 0.48],
      [0.38, 0.58, -0.15, 0.48],
      [0.12, 0.62, 0.38, 0.46],
    ];
    const dummy = new THREE.Object3D();
    const foliageInst = new THREE.InstancedMesh(
      new THREE.SphereGeometry(1, 12, 10),
      leafMat,
      offsets.length,
    );
    foliageInst.castShadow = true;
    foliageInst.receiveShadow = true;
    offsets.forEach(([bx, by, bz, r], idx) => {
      dummy.position.set(bx, by, bz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(r);
      dummy.updateMatrix();
      foliageInst.setMatrixAt(idx, dummy.matrix);
    });
    foliageInst.instanceMatrix.needsUpdate = true;
    root.add(foliageInst);

    const fruitsGroup = new THREE.Group();
    const chiliMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0x991b1b,
      emissiveIntensity: 0.3,
      roughness: 0.3,
    });
    const fruitPos: [number, number, number][] = [
      [-0.45, 0.75, 0.45],
      [0.45, 0.85, 0.38],
      [0, 1.15, 0.4],
      [-0.2, 0.7, -0.45],
      [0.35, 0.7, -0.42],
    ];
    const fruitsInst = new THREE.InstancedMesh(
      new THREE.CapsuleGeometry(0.09, 0.2, 4, 8),
      chiliMat,
      fruitPos.length,
    );
    fruitPos.forEach(([fx, fy, fz], idx) => {
      dummy.position.set(fx, fy, fz);
      dummy.rotation.set(0, 0, 0.4);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      fruitsInst.setMatrixAt(idx, dummy.matrix);
    });
    fruitsInst.instanceMatrix.needsUpdate = true;
    fruitsGroup.add(fruitsInst);
    root.add(fruitsGroup);
    return { root, fruitsGroup };
  }

  createMeatNestMesh(): { root: THREE.Group; meatGroup: THREE.Group } {
    const root = new THREE.Group();
    const nest = new THREE.Mesh(
      new THREE.TorusGeometry(0.75, 0.2, 8, 18),
      new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 }),
    );
    nest.rotation.x = Math.PI / 2;
    nest.position.y = 0.16;
    nest.castShadow = true;
    nest.receiveShadow = true;
    root.add(nest);

    const meatGroup = new THREE.Group();
    const meat = new THREE.Mesh(
      new THREE.BoxGeometry(0.75, 0.34, 0.55),
      new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.45 }),
    );
    meat.position.y = 0.28;
    meat.castShadow = true;
    const bone = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 0.92, 8),
      new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.4 }),
    );
    bone.rotation.z = Math.PI / 2;
    bone.position.y = 0.28;
    meatGroup.add(meat, bone);
    root.add(meatGroup);
    return { root, meatGroup };
  }

  createMutationTotem(): { root: THREE.Group; crystal: THREE.Mesh } {
    const root = new THREE.Group();
    const stone = new THREE.MeshStandardMaterial({ color: 0x4c1d95, roughness: 0.65 });
    const gold = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      metalness: 0.7,
      roughness: 0.3,
    });
    const tier1 = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.9, 1.4), stone);
    tier1.position.y = 0.45;
    tier1.castShadow = true;
    const tier2 = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.9, 1.1), stone);
    tier2.position.y = 1.35;
    tier2.castShadow = true;
    const tier3 = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.7, 0.85), stone);
    tier3.position.y = 2.15;
    tier3.castShadow = true;

    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), gold);
    eyeL.position.set(-0.22, 1.45, 0.55);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.22;

    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.42, 0),
      new THREE.MeshStandardMaterial({
        color: 0xa855f7,
        emissive: 0x9333ea,
        emissiveIntensity: 1.3,
        roughness: 0.15,
      }),
    );
    crystal.position.y = 3.05;
    root.add(tier1, tier2, tier3, eyeL, eyeR, crystal);
    return { root, crystal };
  }

  createPressurePlate(): {
    root: THREE.Group;
    padMesh: THREE.Mesh;
    padMat: THREE.MeshStandardMaterial;
  } {
    const root = new THREE.Group();
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(2.1, 0.12, 2.1),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8 }),
    );
    frame.position.y = 0.06;
    frame.receiveShadow = true;

    const padMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      emissive: 0x000000,
      emissiveIntensity: 0.8,
      roughness: 0.45,
    });
    const padMesh = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.12, 1.65), padMat);
    padMesh.position.y = 0.14;
    root.add(frame, padMesh);
    return { root, padMesh, padMat };
  }

  createBoulderMesh(radius = 0.85): THREE.Mesh {
    const mat = this.assets.getPbrMaterial('boulder', {
      key: 'stone_wall',
      color: 0x78716c,
      roughness: 0.82,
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
    const wood = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.65 });
    const gold = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xca8a04,
      emissiveIntensity: 0.35,
      metalness: 0.85,
      roughness: 0.25,
    });
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.75, 1.05), wood);
    box.position.y = 0.375;
    box.castShadow = true;
    const band = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.14, 1.08), gold);
    band.position.y = 0.68;

    const lidGroup = new THREE.Group();
    lidGroup.position.set(0, 0.75, -0.5);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.28, 1.06), gold);
    lid.position.set(0, 0.14, 0.5);
    lid.castShadow = true;
    lidGroup.add(lid);

    root.add(box, band, lidGroup);
    return { root, lidGroup };
  }

  createPterodactylRig(): PterodactylRig {
    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x9333ea, roughness: 0.45 });
    const wingMat = new THREE.MeshStandardMaterial({
      color: 0x7e22ce,
      roughness: 0.5,
      side: THREE.DoubleSide,
    });
    const beakMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35 });

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.75, 6, 12), bodyMat);
    torso.rotation.x = Math.PI / 2;
    torso.castShadow = true;
    bodyGroup.add(torso);

    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.65, 8), beakMat);
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, 0.04, 0.82);
    beak.castShadow = true;
    bodyGroup.add(beak);

    const crest = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.52, 6), bodyMat);
    crest.rotation.x = -Math.PI * 0.45;
    crest.position.set(0, 0.2, -0.05);
    bodyGroup.add(crest);

    const makeWing = (side: -1 | 1): THREE.Group => {
      const w = new THREE.Group();
      w.position.set(side * 0.22, 0.08, 0.1);
      const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.06, 0.72), wingMat);
      wingBlade.position.set(side * 0.8, 0, -0.08);
      wingBlade.castShadow = true;
      w.add(wingBlade);
      return w;
    };
    const wingL = makeWing(-1);
    const wingR = makeWing(1);
    bodyGroup.add(wingL, wingR);

    const lootAnchor = new THREE.Group();
    lootAnchor.position.set(0, -0.45, 0.15);
    bodyGroup.add(lootAnchor);

    const shadowMesh = new THREE.Mesh(
      new THREE.CircleGeometry(0.9, 20),
      new THREE.MeshBasicMaterial({
        color: 0x000000,
        transparent: true,
        opacity: 0.36,
      }),
    );
    shadowMesh.rotation.x = -Math.PI / 2;
    shadowMesh.position.y = 0.03;

    return { root, bodyGroup, wingL, wingR, lootAnchor, shadowMesh };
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
      color: 0x7c2d12,
      roughness: 0.78,
      emissive: 0x9a3412,
      emissiveIntensity: 0.55,
      hasAlbedo: true,
      hasNormal: true,
      hasRoughness: true,
    });
    const sphere = new THREE.Mesh(new THREE.DodecahedronGeometry(3.2, 2), rockMat);
    sphere.castShadow = true;

    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(3.55, 20, 16),
      new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.25,
        side: THREE.BackSide,
      }),
    );
    group.add(sphere, halo);
    return group;
  }
}
