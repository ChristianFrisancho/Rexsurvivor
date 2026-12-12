import * as THREE from 'three';
import type { DinoClass } from '../types/gameTypes';
import type { AssetRegistry } from './AssetRegistry';

export interface DinoRig {
  root: THREE.Group;
  pelvisGroup: THREE.Group;
  torsoGroup: THREE.Group;
  chestGroup: THREE.Group;
  neckGroup: THREE.Group;
  headGroup: THREE.Group;
  jawGroup: THREE.Group;
  eyelidL: THREE.Mesh;
  eyelidR: THREE.Mesh;
  tail1: THREE.Group;
  tail2: THREE.Group;
  tail3: THREE.Group;
  legL: THREE.Group;
  kneeL: THREE.Group;
  ankleL: THREE.Group;
  legR: THREE.Group;
  kneeR: THREE.Group;
  ankleR: THREE.Group;
  armL: THREE.Group;
  elbowL: THREE.Group;
  armR: THREE.Group;
  elbowR: THREE.Group;
  carryAnchor: THREE.Group;
  hatAnchor: THREE.Group;
  footCatchAnchor: THREE.Group;
  mouthAnchor: THREE.Group;
  ringMesh: THREE.Mesh;
  cooldownRingMesh: THREE.Mesh;
  bodyMat: THREE.MeshStandardMaterial;
  pelvisRestY: number;
  // Backward-compatible aliases
  bodyGroup: THREE.Group;
  tailGroup: THREE.Group;
}

interface LimbSpec {
  hipSpreadX: number;
  thighH: number;
  shinH: number;
  footH: number;
  zKnee: number;
  zAnkle: number;
  limbRadius: number;
}

function addBoneSegment(
  parent: THREE.Group,
  from: THREE.Vector3,
  to: THREE.Vector3,
  rTop: number,
  rBot: number,
  mat: THREE.Material,
): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(to, from);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(rTop, rBot, Math.max(0.04, len), 10);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(from).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

export class DinoRigBuilder {
  private readonly assets: AssetRegistry;
  private readonly sharedMats = new Map<string, THREE.MeshStandardMaterial>();

  constructor(assets: AssetRegistry) {
    this.assets = assets;
  }

  private getMat(key: string, factory: () => THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
    let mat = this.sharedMats.get(key);
    if (!mat) {
      mat = factory();
      this.sharedMats.set(key, mat);
    }
    return mat;
  }

  build(dinoClass: DinoClass): DinoRig {
    const root = new THREE.Group();
    const isTri = dinoClass === 'TRICERATOPS';
    const isPyro = dinoClass === 'PYRORAPTOR';

    const palette: Record<
      DinoClass,
      { main: number; belly: number; accent: number; stripe: number; eye: number; emissive: number }
    > = {
      VELOCIRAPTOR: {
        main: 0x22c55e,
        belly: 0xd9f99d,
        accent: 0x84cc16,
        stripe: 0x14532d,
        eye: 0xfacc15,
        emissive: 0x000000,
      },
      TRICERATOPS: {
        main: 0x2563eb,
        belly: 0xbfdbfe,
        accent: 0xfef3c7,
        stripe: 0x1e3a8a,
        eye: 0xfde047,
        emissive: 0x000000,
      },
      PYRORAPTOR: {
        main: 0xe11d48,
        belly: 0xfed7aa,
        accent: 0xf97316,
        stripe: 0x7f1d1d,
        eye: 0xfef08a,
        emissive: 0x9a3412,
      },
    };
    const pal = palette[dinoClass];

    const bodyMat = this.assets
      .getPbrMaterial(`dino_rig_${dinoClass}`, {
        key: 'scales',
        color: pal.main,
        roughness: 0.42,
        metalness: 0.08,
        hasNormal: true,
        hasRoughness: true,
        repeatX: 3,
        repeatY: 3,
      })
      .clone();
    bodyMat.color.setHex(pal.main);

    const bellyMat = this.getMat(
      `rig_belly_${dinoClass}`,
      () => new THREE.MeshStandardMaterial({ color: pal.belly, roughness: 0.56 }),
    );
    const stripeMat = this.getMat(
      `rig_stripe_${dinoClass}`,
      () => new THREE.MeshStandardMaterial({ color: pal.stripe, roughness: 0.5 }),
    );
    const accentMat = this.getMat(`rig_accent_${dinoClass}`, () =>
      new THREE.MeshStandardMaterial({
        color: pal.accent,
        roughness: 0.36,
        emissive: pal.emissive,
        emissiveIntensity: isPyro ? 0.55 : 0,
      }),
    );
    const hornMat = this.getMat(
      'rig_ivory_horn',
      () => new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.25, metalness: 0.08 }),
    );
    const clawMat = this.getMat(
      'rig_claw_dark',
      () => new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.28 }),
    );
    const scleraMat = this.getMat(
      'rig_eye_sclera',
      () => new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.18 }),
    );
    const irisMat = this.getMat(
      `rig_iris_${dinoClass}`,
      () =>
        new THREE.MeshStandardMaterial({
          color: pal.eye,
          emissive: pal.eye,
          emissiveIntensity: 0.2,
          roughness: 0.15,
        }),
    );
    const pupilMat = this.getMat(
      'rig_pupil',
      () => new THREE.MeshStandardMaterial({ color: 0x090d16, roughness: 0.08 }),
    );

    const limb: LimbSpec = isTri
      ? { hipSpreadX: 0.32, thighH: 0.29, shinH: 0.23, footH: 0.09, zKnee: 0.08, zAnkle: -0.06, limbRadius: 0.14 }
      : { hipSpreadX: 0.25, thighH: 0.34, shinH: 0.28, footH: 0.08, zKnee: 0.12, zAnkle: -0.09, limbRadius: 0.11 };

    const pelvisRestY = limb.thighH + limb.shinH + limb.footH;

    // Pelvis root
    const pelvisGroup = new THREE.Group();
    pelvisGroup.position.set(0, pelvisRestY, 0);
    root.add(pelvisGroup);

    const pelvisMesh = new THREE.Mesh(
      new THREE.SphereGeometry(isTri ? 0.43 : 0.34, 14, 12),
      bodyMat,
    );
    pelvisMesh.scale.set(isTri ? 1.08 : 0.96, 0.88, 1.05);
    pelvisMesh.castShadow = true;
    pelvisMesh.receiveShadow = true;
    pelvisGroup.add(pelvisMesh);

    // Legs (Hip -> Knee -> Ankle)
    const buildLeg = (side: -1 | 1) => {
      const hip = new THREE.Group();
      hip.position.set(side * limb.hipSpreadX, 0, -0.02);

      const hipSocket = new THREE.Mesh(
        new THREE.SphereGeometry(limb.limbRadius * 1.18, 10, 8),
        bodyMat,
      );
      hipSocket.castShadow = true;
      hip.add(hipSocket);

      const kneeLocal = new THREE.Vector3(0, -limb.thighH, limb.zKnee);
      addBoneSegment(
        hip,
        new THREE.Vector3(0, 0, 0),
        kneeLocal,
        limb.limbRadius * 1.12,
        limb.limbRadius * 0.82,
        bodyMat,
      );

      const knee = new THREE.Group();
      knee.position.copy(kneeLocal);
      const kneeJoint = new THREE.Mesh(
        new THREE.SphereGeometry(limb.limbRadius * 0.85, 8, 8),
        bodyMat,
      );
      knee.add(kneeJoint);

      const ankleLocal = new THREE.Vector3(0, -limb.shinH, limb.zAnkle);
      addBoneSegment(
        knee,
        new THREE.Vector3(0, 0, 0),
        ankleLocal,
        limb.limbRadius * 0.78,
        limb.limbRadius * 0.56,
        bodyMat,
      );

      const ankle = new THREE.Group();
      ankle.position.copy(ankleLocal);

      // Sculpted foot sitting with sole flush at y = -limb.footH -> world y = 0.00!
      const footPad = new THREE.Mesh(
        new THREE.BoxGeometry(isTri ? 0.28 : 0.22, limb.footH, isTri ? 0.36 : 0.34),
        bodyMat,
      );
      footPad.position.set(0, -limb.footH * 0.5, 0.09);
      footPad.castShadow = true;
      footPad.receiveShadow = true;
      ankle.add(footPad);

      // Three sculpted toes + claws on front of foot
      for (let t = -1; t <= 1; t++) {
        const toe = new THREE.Mesh(
          new THREE.CapsuleGeometry(0.036, 0.11, 4, 6),
          isTri ? hornMat : bodyMat,
        );
        toe.rotation.x = Math.PI / 2;
        toe.position.set(t * 0.068, -limb.footH * 0.62, 0.24);
        ankle.add(toe);

        if (!isTri) {
          const claw = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.09, 6), clawMat);
          claw.rotation.x = Math.PI * 0.48;
          claw.position.set(t * 0.068, -limb.footH * 0.66, 0.32);
          ankle.add(claw);
        }
      }

      // Iconic curved sickle talon on inner foot for raptors
      if (!isTri) {
        const sickle = new THREE.Mesh(
          new THREE.TorusGeometry(0.065, 0.02, 6, 10, Math.PI * 0.85),
          clawMat,
        );
        sickle.rotation.y = Math.PI / 2;
        sickle.rotation.z = -0.35;
        sickle.position.set(-side * 0.095, -limb.footH * 0.15, 0.21);
        ankle.add(sickle);
      }

      knee.add(ankle);
      hip.add(knee);
      pelvisGroup.add(hip);
      return { hip, knee, ankle };
    };

    const leftLeg = buildLeg(-1);
    const rightLeg = buildLeg(1);

    // Foot catch target atop right foot so hat bounce looks physical & unmistakable
    const footCatchAnchor = new THREE.Group();
    footCatchAnchor.position.set(0, 0.08, 0.24);
    rightLeg.ankle.add(footCatchAnchor);

    // Torso -> Chest
    const torsoGroup = new THREE.Group();
    torsoGroup.position.set(0, 0.14, 0.04);
    pelvisGroup.add(torsoGroup);

    const lowerTorso = new THREE.Mesh(
      new THREE.CapsuleGeometry(isTri ? 0.38 : 0.30, isTri ? 0.28 : 0.24, 8, 14),
      bodyMat,
    );
    lowerTorso.position.set(0, 0.18, 0.08);
    lowerTorso.rotation.x = isTri ? 0.34 : 0.42;
    lowerTorso.castShadow = true;
    lowerTorso.receiveShadow = true;
    torsoGroup.add(lowerTorso);

    const chestGroup = new THREE.Group();
    chestGroup.position.set(0, isTri ? 0.34 : 0.32, isTri ? 0.18 : 0.16);
    torsoGroup.add(chestGroup);

    const ribcage = new THREE.Mesh(
      new THREE.SphereGeometry(isTri ? 0.42 : 0.32, 14, 12),
      bodyMat,
    );
    ribcage.scale.set(isTri ? 1.08 : 0.94, 0.96, 1.12);
    ribcage.castShadow = true;
    ribcage.receiveShadow = true;
    chestGroup.add(ribcage);

    const bellyPlate = new THREE.Mesh(
      new THREE.SphereGeometry(isTri ? 0.34 : 0.26, 12, 10),
      bellyMat,
    );
    bellyPlate.position.set(0, -0.06, 0.14);
    bellyPlate.scale.set(0.88, 1.05, 0.78);
    chestGroup.add(bellyPlate);

    // Dorsal ridge armor plates / stripes
    for (let i = 0; i < 4; i++) {
      const scute = new THREE.Mesh(
        new THREE.ConeGeometry(isTri ? 0.085 : 0.065, isTri ? 0.16 : 0.14, 6),
        isPyro ? accentMat : stripeMat,
      );
      scute.position.set(0, 0.24 - i * 0.08, -0.18 - i * 0.09);
      scute.rotation.x = -0.7;
      chestGroup.add(scute);
    }

    // Arms (Shoulder -> Elbow) attached to chestGroup
    const buildArm = (side: -1 | 1) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * (isTri ? 0.42 : 0.33), 0.06, 0.18);

      const sJoint = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), bodyMat);
      shoulder.add(sJoint);

      const upperLen = isTri ? 0.24 : 0.22;
      const elbowPos = new THREE.Vector3(0, -upperLen * 0.75, upperLen * 0.65);
      addBoneSegment(shoulder, new THREE.Vector3(0, 0, 0), elbowPos, 0.078, 0.06, bodyMat);

      const elbow = new THREE.Group();
      elbow.position.copy(elbowPos);

      const forePos = new THREE.Vector3(-side * 0.05, -0.05, 0.24);
      addBoneSegment(elbow, new THREE.Vector3(0, 0, 0), forePos, 0.06, 0.048, bodyMat);

      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), accentMat);
      hand.position.copy(forePos);
      elbow.add(hand);

      // Tiny forearm fingers / claws
      for (let f = -1; f <= 1; f += 2) {
        const finger = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.08, 5), clawMat);
        finger.rotation.x = Math.PI * 0.45;
        finger.position.set(forePos.x + f * 0.025, forePos.y - 0.01, forePos.z + 0.06);
        elbow.add(finger);
      }

      // Wing feathers on Velociraptor & glowing flame feathers on Pyroraptor
      if (!isTri) {
        for (let f = 0; f < 3; f++) {
          const feather = new THREE.Mesh(
            new THREE.ConeGeometry(0.045, 0.22, 5),
            isPyro ? accentMat : bellyMat,
          );
          feather.rotation.x = -Math.PI * 0.42;
          feather.position.set(side * 0.04, -0.05, 0.05 + f * 0.07);
          elbow.add(feather);
        }
      }

      shoulder.add(elbow);
      chestGroup.add(shoulder);
      return { shoulder, elbow };
    };

    const leftArm = buildArm(-1);
    const rightArm = buildArm(1);

    // Carried item anchor centered in front of outstretched hands (zero torso clip)
    const carryAnchor = new THREE.Group();
    carryAnchor.position.set(0, -0.02, isTri ? 0.92 : 0.86);
    chestGroup.add(carryAnchor);

    // Neck -> Head -> Articulated Jaw
    const neckGroup = new THREE.Group();
    neckGroup.position.set(0, isTri ? 0.24 : 0.26, isTri ? 0.2 : 0.18);
    chestGroup.add(neckGroup);

    const neckLen = isTri ? 0.2 : 0.26;
    addBoneSegment(
      neckGroup,
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, neckLen, 0.08),
      isTri ? 0.21 : 0.15,
      isTri ? 0.27 : 0.19,
      bodyMat,
    );

    const headGroup = new THREE.Group();
    headGroup.position.set(0, neckLen + 0.06, 0.1);
    neckGroup.add(headGroup);

    // Sculpted cranium + brow ridge + upper muzzle
    const cranium = new THREE.Mesh(
      new THREE.SphereGeometry(isTri ? 0.34 : 0.27, 16, 14),
      bodyMat,
    );
    cranium.scale.set(isTri ? 1.06 : 0.94, 0.92, 1.14);
    cranium.castShadow = true;
    headGroup.add(cranium);

    const upperJaw = new THREE.Mesh(
      new THREE.CapsuleGeometry(isTri ? 0.17 : 0.145, isTri ? 0.28 : 0.34, 8, 12),
      bodyMat,
    );
    upperJaw.rotation.x = Math.PI * 0.48;
    upperJaw.scale.set(1.05, 1.0, 0.82);
    upperJaw.position.set(0, 0.01, isTri ? 0.32 : 0.34);
    upperJaw.castShadow = true;
    headGroup.add(upperJaw);

    // Brow ridges & nostrils
    for (const side of [-1, 1] as const) {
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.065, 0.19), stripeMat);
      brow.position.set(side * (isTri ? 0.2 : 0.16), 0.16, 0.17);
      brow.rotation.z = -side * 0.18;
      headGroup.add(brow);

      const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 6), clawMat);
      nostril.position.set(side * 0.07, 0.07, isTri ? 0.5 : 0.52);
      headGroup.add(nostril);
    }

    // Expressive Layered Eyes + Blinking Eyelids
    const makeEye = (side: -1 | 1): THREE.Mesh => {
      const ex = side * (isTri ? 0.24 : 0.195);
      const ey = 0.095;
      const ez = 0.19;

      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.084, 12, 10), scleraMat);
      sclera.position.set(ex, ey, ez);

      const iris = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 10), irisMat);
      iris.position.set(ex + side * 0.025, ey, ez + 0.036);

      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 8), pupilMat);
      pupil.scale.set(0.62, 1.15, 0.85);
      pupil.position.set(ex + side * 0.035, ey, ez + 0.062);

      const lid = new THREE.Mesh(
        new THREE.SphereGeometry(0.09, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.52),
        bodyMat,
      );
      lid.position.set(ex, ey + 0.005, ez);
      lid.scale.set(1, 0.15, 1); // scales up vertically on blink
      headGroup.add(sclera, iris, pupil, lid);
      return lid;
    };
    const eyelidL = makeEye(-1);
    const eyelidR = makeEye(1);

    // Hinged Lower Jaw + Teeth
    const jawGroup = new THREE.Group();
    jawGroup.position.set(0, -0.07, 0.1);
    const lowerJaw = new THREE.Mesh(
      new THREE.CapsuleGeometry(isTri ? 0.13 : 0.105, isTri ? 0.24 : 0.3, 6, 10),
      bellyMat,
    );
    lowerJaw.rotation.x = Math.PI * 0.5;
    lowerJaw.scale.set(0.95, 1.0, 0.65);
    lowerJaw.position.set(0, -0.03, isTri ? 0.18 : 0.2);
    jawGroup.add(lowerJaw);

    if (!isTri) {
      // Predatory little ivory teeth
      for (const side of [-1, 1] as const) {
        for (let t = 0; t < 4; t++) {
          const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.048, 4), scleraMat);
          tooth.rotation.x = Math.PI;
          tooth.position.set(side * 0.085, -0.065, 0.22 + t * 0.08);
          headGroup.add(tooth);
        }
      }
    } else {
      // Ceratopsian parrot beak tip
      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.2, 8), hornMat);
      beak.rotation.x = Math.PI * 0.58;
      beak.position.set(0, -0.04, 0.54);
      headGroup.add(beak);
    }
    headGroup.add(jawGroup);

    // Mouth anchor (flame breath emission point!)
    const mouthAnchor = new THREE.Group();
    mouthAnchor.position.set(0, -0.03, 0.55);
    headGroup.add(mouthAnchor);

    // Species Crown / Horns / Frill + Clean Non-Clipping Hat Anchor
    const hatAnchor = new THREE.Group();
    if (dinoClass === 'VELOCIRAPTOR') {
      for (let i = 0; i < 3; i++) {
        const crest = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.22, 6), accentMat);
        crest.position.set((i - 1) * 0.055, 0.21, -0.14 - Math.abs(i - 1) * 0.04);
        crest.rotation.x = -0.68;
        headGroup.add(crest);
      }
      hatAnchor.position.set(0, 0.27, 0.06);
    } else if (dinoClass === 'TRICERATOPS') {
      // Wide scalloped shield frill angled cleanly behind hatAnchor
      const frill = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.46, 0.11, 18), bodyMat);
      frill.rotation.x = Math.PI * 0.34;
      frill.position.set(0, 0.16, -0.27);
      frill.castShadow = true;
      headGroup.add(frill);

      const innerShield = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.36, 0.125, 16), stripeMat);
      innerShield.rotation.x = Math.PI * 0.34;
      innerShield.position.set(0, 0.165, -0.26);
      headGroup.add(innerShield);

      // Ornate ivory epoccipital border studs around frill rim
      for (let s = -3; s <= 3; s++) {
        const angle = s * 0.34;
        const stud = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.13, 6), hornMat);
        stud.position.set(
          Math.sin(angle) * 0.5,
          0.32 + Math.cos(angle) * 0.24,
          -0.41 + Math.abs(s) * 0.04,
        );
        stud.rotation.x = -0.4;
        stud.rotation.z = -angle * 0.5;
        headGroup.add(stud);
      }

      // Nose horn + Twin forward-swept brow horns (positioned cleanly ahead of hatAnchor)
      const noseHorn = new THREE.Mesh(new THREE.ConeGeometry(0.062, 0.24, 10), hornMat);
      noseHorn.rotation.x = Math.PI * 0.42;
      noseHorn.position.set(0, 0.13, 0.49);
      headGroup.add(noseHorn);

      for (const side of [-1, 1] as const) {
        const browHorn = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.44, 10), hornMat);
        browHorn.rotation.x = Math.PI * 0.38;
        browHorn.rotation.z = -side * 0.18;
        browHorn.position.set(side * 0.23, 0.23, 0.36);
        browHorn.castShadow = true;
        headGroup.add(browHorn);
      }
      hatAnchor.position.set(0, 0.33, 0.07);
    } else {
      // Pyroraptor fiery feathered crown placed behind hatAnchor
      for (let i = 0; i < 4; i++) {
        const plume = new THREE.Mesh(
          new THREE.ConeGeometry(0.065, 0.28, 6),
          i % 2 === 0 ? accentMat : bellyMat,
        );
        plume.position.set((i - 1.5) * 0.045, 0.21, -0.15 - i * 0.03);
        plume.rotation.x = -0.72;
        headGroup.add(plume);
      }
      hatAnchor.position.set(0, 0.27, 0.07);
    }
    headGroup.add(hatAnchor);

    // 3-Segment Articulated S-Curve Tail
    const tail1 = new THREE.Group();
    tail1.position.set(0, 0.04, -0.26);
    pelvisGroup.add(tail1);

    const t1Seg = new THREE.Mesh(new THREE.ConeGeometry(isTri ? 0.24 : 0.19, 0.44, 10), bodyMat);
    t1Seg.rotation.x = -Math.PI * 0.48;
    t1Seg.position.set(0, 0.02, -0.2);
    t1Seg.castShadow = true;
    tail1.add(t1Seg);

    const tail2 = new THREE.Group();
    tail2.position.set(0, 0.03, -0.38);
    tail1.add(tail2);

    const t2Seg = new THREE.Mesh(new THREE.ConeGeometry(isTri ? 0.16 : 0.13, 0.4, 10), bodyMat);
    t2Seg.rotation.x = -Math.PI * 0.48;
    t2Seg.position.set(0, 0.01, -0.18);
    t2Seg.castShadow = true;
    tail2.add(t2Seg);

    const tail3 = new THREE.Group();
    tail3.position.set(0, 0.02, -0.34);
    tail2.add(tail3);

    const t3Seg = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.34, 8), bodyMat);
    t3Seg.rotation.x = -Math.PI * 0.48;
    t3Seg.position.set(0, 0.01, -0.16);
    tail3.add(t3Seg);

    if (isPyro) {
      for (const side of [-1, 0, 1]) {
        const fan = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.36, 6), accentMat);
        fan.rotation.x = -Math.PI * 0.48;
        fan.rotation.z = side * 0.28;
        fan.position.set(side * 0.06, 0.02, -0.26);
        tail3.add(fan);
      }
    }

    // Ground selection ring + radial Hat Cooldown indicator ring
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide });
    const ringMesh = new THREE.Mesh(new THREE.RingGeometry(0.58, 0.72, 32), ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.y = 0.03;
    root.add(ringMesh);

    const cdMat = new THREE.MeshBasicMaterial({
      color: 0xf43f5e,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
    });
    const cooldownRingMesh = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.86, 32), cdMat);
    cooldownRingMesh.rotation.x = -Math.PI / 2;
    cooldownRingMesh.position.y = 0.035;
    cooldownRingMesh.visible = false;
    root.add(cooldownRingMesh);

    return {
      root,
      pelvisGroup,
      torsoGroup,
      chestGroup,
      neckGroup,
      headGroup,
      jawGroup,
      eyelidL,
      eyelidR,
      tail1,
      tail2,
      tail3,
      legL: leftLeg.hip,
      kneeL: leftLeg.knee,
      ankleL: leftLeg.ankle,
      legR: rightLeg.hip,
      kneeR: rightLeg.knee,
      ankleR: rightLeg.ankle,
      armL: leftArm.shoulder,
      elbowL: leftArm.elbow,
      armR: rightArm.shoulder,
      elbowR: rightArm.elbow,
      carryAnchor,
      hatAnchor,
      footCatchAnchor,
      mouthAnchor,
      ringMesh,
      cooldownRingMesh,
      bodyMat,
      pelvisRestY,
      bodyGroup: pelvisGroup,
      tailGroup: tail1,
    };
  }
}
