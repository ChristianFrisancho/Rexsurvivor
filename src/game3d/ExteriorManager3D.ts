import * as THREE from 'three';
import { GAME_CONFIG } from '../config/gameConfig';
import { computeNavigationTarget } from '../domain/dinobotBrain';
import {
  createInitialPuzzleState,
  evaluatePressurePuzzle,
  type PuzzleState,
} from '../domain/puzzleLogic';
import {
  logicalToWorld,
  WORLD_UNITS_PER_METER,
  worldToLogical,
} from '../domain/worldCoordinates';
import type { DinoRig, MeshFactory } from '../engine3d/MeshFactory';
import type { ParticlePool } from '../engine3d/ParticlePool';
import type { PhysicsWorld } from '../engine3d/PhysicsWorld';
import { audioSystem } from '../systems/AudioSystem';
import type { CarriedItem } from '../types/gameTypes';
import type { DinoController3D } from './DinoController3D';
import type { KitchenManager3D, ProjectedLabel } from './KitchenManager3D';

export interface ResourceNode3D {
  id: string;
  kind: 'CHILI' | 'MEAT';
  lx: number;
  ly: number;
  wx: number;
  wz: number;
  ready: boolean;
  regenElapsed: number;
  root: THREE.Group;
  fruitOrMeatGroup: THREE.Group;
}

interface MiniDino3D {
  rig: DinoRig;
  wx: number;
  wz: number;
  remainingSeconds: number;
  carriedItem: CarriedItem | null;
  carriedMesh: THREE.Group | null;
  targetComalId: string | null;
  targetAssemblyId: string | null;
  walkPhase: number;
}

export class ExteriorManager3D {
  private readonly scene: THREE.Scene;
  private readonly factory: MeshFactory;
  private readonly physics: PhysicsWorld;
  private readonly particles: ParticlePool;

  readonly resourceNodes: ResourceNode3D[] = [];
  readonly totemPos = logicalToWorld(1540, 480);
  private totemCrystal!: THREE.Mesh;

  readonly plateAPos = logicalToWorld(1500, 880);
  readonly plateBPos = logicalToWorld(1740, 880);
  private plateA!: { root: THREE.Group; padMesh: THREE.Mesh; padMat: THREE.MeshStandardMaterial };
  private plateB!: { root: THREE.Group; padMesh: THREE.Mesh; padMat: THREE.MeshStandardMaterial };
  private plateAActive = false;
  private plateBActive = false;

  private boulderMesh!: THREE.Mesh;
  private cage!: { root: THREE.Group; barsGroup: THREE.Group };
  private cageOpenAnim = false;
  private chest!: { root: THREE.Group; lidGroup: THREE.Group };
  private chestOpenAnim = false;
  private puzzleState: PuzzleState = createInitialPuzzleState();

  readonly miniDinos: MiniDino3D[] = [];

  constructor(
    scene: THREE.Scene,
    factory: MeshFactory,
    physics: PhysicsWorld,
    particles: ParticlePool,
  ) {
    this.scene = scene;
    this.factory = factory;
    this.physics = physics;
    this.particles = particles;

    this.buildWestNodes();
    this.buildEastRuins();
  }

  private buildWestNodes(): void {
    const chilis = [
      { id: 'chili_1', lx: 230, ly: 420 },
      { id: 'chili_2', lx: 455, ly: 470 },
      { id: 'chili_3', lx: 245, ly: 950 },
      { id: 'chili_4', lx: 475, ly: 1030 },
    ];
    for (const c of chilis) {
      const { x: wx, z: wz } = logicalToWorld(c.lx, c.ly);
      const { root, fruitsGroup } = this.factory.createChiliBushMesh();
      root.position.set(wx, 0, wz);
      this.scene.add(root);
      this.resourceNodes.push({
        id: c.id,
        kind: 'CHILI',
        lx: c.lx,
        ly: c.ly,
        wx,
        wz,
        ready: true,
        regenElapsed: 0,
        root,
        fruitOrMeatGroup: fruitsGroup,
      });
    }

    const meats = [
      { id: 'meat_1', lx: 215, ly: 615 },
      { id: 'meat_2', lx: 430, ly: 895 },
      { id: 'meat_3', lx: 330, ly: 1140 },
    ];
    for (const m of meats) {
      const { x: wx, z: wz } = logicalToWorld(m.lx, m.ly);
      const { root, meatGroup } = this.factory.createMeatNestMesh();
      root.position.set(wx, 0, wz);
      this.scene.add(root);
      this.resourceNodes.push({
        id: m.id,
        kind: 'MEAT',
        lx: m.lx,
        ly: m.ly,
        wx,
        wz,
        ready: true,
        regenElapsed: 0,
        root,
        fruitOrMeatGroup: meatGroup,
      });
    }
  }

  private buildEastRuins(): void {
    const { root: totemRoot, crystal } = this.factory.createMutationTotem();
    totemRoot.position.set(this.totemPos.x, 0, this.totemPos.z);
    this.scene.add(totemRoot);
    this.physics.addStaticBox(this.totemPos.x, this.totemPos.z, 0.72, 0.72, 2.8);
    this.totemCrystal = crystal;

    this.plateA = this.factory.createPressurePlate();
    this.plateA.root.position.set(this.plateAPos.x, 0, this.plateAPos.z);
    this.scene.add(this.plateA.root);

    this.plateB = this.factory.createPressurePlate();
    this.plateB.root.position.set(this.plateBPos.x, 0, this.plateBPos.z);
    this.scene.add(this.plateB.root);

    const boulderStart = logicalToWorld(1620, 725);
    this.boulderMesh = this.factory.createBoulderMesh(0.85);
    this.boulderMesh.position.set(boulderStart.x, 0.85, boulderStart.z);
    this.scene.add(this.boulderMesh);
    this.physics.createDynamicBoulder(boulderStart.x, boulderStart.z, 0.85);

    const cagePos = logicalToWorld(1560, 1025);
    this.cage = this.factory.createCageMesh();
    this.cage.root.position.set(cagePos.x, 0, cagePos.z);
    this.scene.add(this.cage.root);

    const chestPos = logicalToWorld(1700, 1025);
    this.chest = this.factory.createGoldenChest();
    this.chest.root.position.set(chestPos.x, 0, chestPos.z);
    this.scene.add(this.chest.root);
  }

  consumeNode(node: ResourceNode3D): CarriedItem | null {
    if (!node.ready) return null;
    node.ready = false;
    node.regenElapsed = 0;
    node.fruitOrMeatGroup.visible = false;
    return { type: node.kind, state: 'RAW' };
  }

  findNearestReadyNode(wx: number, wz: number, maxMeters: number): ResourceNode3D | null {
    let best: ResourceNode3D | null = null;
    let bestD = maxMeters;
    for (const n of this.resourceNodes) {
      if (!n.ready) continue;
      const d = Math.hypot(n.wx - wx, n.wz - wz);
      if (d <= bestD) {
        bestD = d;
        best = n;
      }
    }
    return best;
  }

  getBoulderPosition(): { x: number; z: number } {
    const t = this.physics.getBoulderTransform();
    return t ? { x: t.x, z: t.z } : { x: 24.8, z: -1 };
  }

  getMaxMiniDinoRemaining(): number {
    return this.miniDinos.reduce((m, d) => Math.max(m, d.remainingSeconds), 0);
  }

  update(
    deltaSec: number,
    timeSec: number,
    dinos: DinoController3D[],
    kitchen: KitchenManager3D,
    onFloatingText: (wx: number, wy: number, wz: number, text: string, color: string) => void,
  ): void {
    // Animate totem crystal & resource regeneration
    this.totemCrystal.rotation.y += deltaSec * 2.0;
    this.totemCrystal.position.y = 3.05 + Math.sin(timeSec * 2.6) * 0.16;

    for (const n of this.resourceNodes) {
      if (!n.ready) {
        n.regenElapsed += deltaSec;
        if (n.regenElapsed >= GAME_CONFIG.timers.nodeRegenSeconds) {
          n.ready = true;
          n.regenElapsed = 0;
          n.fruitOrMeatGroup.visible = true;
        }
      }
    }

    // Sync rolling boulder from Rapier3D physics
    const bT = this.physics.getBoulderTransform();
    if (bT) {
      this.boulderMesh.position.set(bT.x, bT.y, bT.z);
      this.boulderMesh.quaternion.set(bT.qx, bT.qy, bT.qz, bT.qw);
    }

    // Check pressure plates
    const isPressed = (px: number, pz: number): boolean => {
      const r = 1.9;
      if (bT && Math.hypot(bT.x - px, bT.z - pz) <= r) return true;
      return dinos.some((d) => Math.hypot(d.x - px, d.z - pz) <= r);
    };
    const pA = isPressed(this.plateAPos.x, this.plateAPos.z);
    const pB = isPressed(this.plateBPos.x, this.plateBPos.z);
    this.plateAActive = pA;
    this.plateBActive = pB;

    this.plateA.padMat.color.setHex(pA ? 0x4ade80 : 0x94a3b8);
    this.plateA.padMat.emissive.setHex(pA ? 0x22c55e : 0x000000);
    this.plateA.padMesh.position.y = pA ? 0.08 : 0.14;

    this.plateB.padMat.color.setHex(pB ? 0x4ade80 : 0x94a3b8);
    this.plateB.padMat.emissive.setHex(pB ? 0x22c55e : 0x000000);
    this.plateB.padMesh.position.y = pB ? 0.08 : 0.14;

    const evalRes = evaluatePressurePuzzle(this.puzzleState, deltaSec, pA, pB);
    this.puzzleState = evalRes.nextState;

    if (evalRes.reward === 'MINI_DINO') {
      audioSystem.playPuzzleUnlock();
      this.cageOpenAnim = true;
      const cagePos = logicalToWorld(1560, 1025);
      this.particles.emitBurst(cagePos.x, 1.5, cagePos.z, 0x5eead4, 20, 5.0);
      onFloatingText(cagePos.x, 2.4, cagePos.z, '¡MINI-DINO LIBERADO!', '#5eead4');
      this.spawnMiniDino(cagePos.x, cagePos.z);
      for (const d of dinos) d.dinobotHoldingPlate = false;
    } else if (evalRes.reward === 'GOLDEN_CHILI') {
      audioSystem.playPuzzleUnlock();
      this.chestOpenAnim = true;
      const chestPos = logicalToWorld(1700, 1025);
      this.particles.emitBurst(chestPos.x, 1.5, chestPos.z, 0xfacc15, 22, 5.5);
      onFloatingText(chestPos.x, 2.4, chestPos.z, '¡CHILE DORADO +35%!', '#facc15');
      kitchen.spawnGroundItem(chestPos.x, chestPos.z + 1.6, {
        type: 'GOLDEN_CHILI',
        state: 'READY',
      });
      for (const d of dinos) d.dinobotHoldingPlate = false;
    }

    if (this.cageOpenAnim) {
      this.cage.barsGroup.position.y = THREE.MathUtils.lerp(
        this.cage.barsGroup.position.y,
        2.8,
        deltaSec * 5,
      );
    }
    if (this.chestOpenAnim) {
      this.chest.lidGroup.rotation.x = THREE.MathUtils.lerp(
        this.chest.lidGroup.rotation.x,
        -1.35,
        deltaSec * 6,
      );
    }

    this.updateMiniDinos(deltaSec, timeSec, kitchen, onFloatingText);
  }

  private spawnMiniDino(wx: number, wz: number): void {
    const rig = this.factory.createMiniDinoRig();
    rig.root.position.set(wx, 0, wz);
    this.scene.add(rig.root);
    this.miniDinos.push({
      rig,
      wx,
      wz,
      remainingSeconds: GAME_CONFIG.timers.miniDinoDurationSeconds,
      carriedItem: null,
      carriedMesh: null,
      targetComalId: null,
      targetAssemblyId: null,
      walkPhase: 0,
    });
  }

  private updateMiniDinos(
    deltaSec: number,
    timeSec: number,
    kitchen: KitchenManager3D,
    onFloatingText: (wx: number, wy: number, wz: number, text: string, color: string) => void,
  ): void {
    for (let i = this.miniDinos.length - 1; i >= 0; i--) {
      const m = this.miniDinos[i];
      m.remainingSeconds = Math.max(0, m.remainingSeconds - deltaSec);
      if (m.remainingSeconds <= 0) {
        this.particles.emitBurst(m.wx, 0.8, m.wz, 0x5eead4, 16, 4.0);
        this.scene.remove(m.rig.root);
        this.miniDinos.splice(i, 1);
        continue;
      }

      let destL = { x: 1000, y: 840 };
      if (!m.carriedItem) {
        const comal = kitchen.getCookedComalForMiniDino();
        if (comal) {
          m.targetComalId = comal.id;
          destL = { x: comal.lx, y: comal.ly };
          if (Math.hypot(m.wx - comal.wx, m.wz - comal.wz) <= 2.4 && m.targetComalId) {
            const picked = kitchen.takeCookedMeatFromComal(m.targetComalId);
            if (picked) {
              m.carriedItem = picked;
              m.carriedMesh = this.factory.createItemMesh(picked);
              m.rig.carryAnchor.add(m.carriedMesh);
              m.targetComalId = null;
            }
          }
        }
      } else {
        const assembly = kitchen.getAssemblyNeedingMeat();
        if (assembly) {
          m.targetAssemblyId = assembly.id;
          destL = { x: assembly.lx, y: assembly.ly };
          if (
            Math.hypot(m.wx - assembly.wx, m.wz - assembly.wz) <= 2.5 &&
            m.targetAssemblyId
          ) {
            const ok = kitchen.placeCookedMeatOnAssembly(
              m.targetAssemblyId,
              m.carriedItem,
            );
            if (ok) {
              m.carriedItem = null;
              if (m.carriedMesh) {
                m.rig.carryAnchor.remove(m.carriedMesh);
                m.carriedMesh = null;
              }
              m.targetAssemblyId = null;
              this.particles.emitBurst(assembly.wx, 1.4, assembly.wz, 0x5eead4, 10, 3.0);
              onFloatingText(assembly.wx, 2.2, assembly.wz, '¡CARNE EN MESA!', '#5eead4');
            }
          }
        } else {
          destL = { x: 1120, y: 750 };
        }
      }

      const curL = worldToLogical(m.wx, m.wz);
      const wpL = computeNavigationTarget(curL, destL);
      const wpW = logicalToWorld(wpL.x, wpL.y);
      const dx = wpW.x - m.wx;
      const dz = wpW.z - m.wz;
      const dist = Math.hypot(dx, dz);

      if (dist > 0.25) {
        const speed = 235 / WORLD_UNITS_PER_METER;
        m.wx += (dx / dist) * speed * deltaSec;
        m.wz += (dz / dist) * speed * deltaSec;
        m.rig.root.rotation.y = Math.atan2(dx, dz);
        m.walkPhase += deltaSec * 16;
        const s = Math.sin(m.walkPhase);
        m.rig.legL.rotation.x = s * 0.72;
        m.rig.kneeL.rotation.x = Math.max(0.05, -s * 0.48 + 0.16);
        m.rig.legR.rotation.x = -s * 0.72;
        m.rig.kneeR.rotation.x = Math.max(0.05, s * 0.48 + 0.16);
        m.rig.pelvisGroup.position.y = m.rig.pelvisRestY + Math.abs(s) * 0.09;
        m.rig.tail1.rotation.y = Math.sin(m.walkPhase * 0.8) * 0.22;
      } else {
        m.rig.legL.rotation.x = THREE.MathUtils.lerp(m.rig.legL.rotation.x, 0, 0.2);
        m.rig.legR.rotation.x = THREE.MathUtils.lerp(m.rig.legR.rotation.x, 0, 0.2);
        m.rig.pelvisGroup.position.y = m.rig.pelvisRestY + Math.sin(timeSec * 4) * 0.03;
        m.rig.tail1.rotation.y = Math.sin(timeSec * 2.5) * 0.16;
      }
      m.rig.root.position.set(m.wx, 0, m.wz);
    }
  }

  getProjectedLabels(): ProjectedLabel[] {
    const out: ProjectedLabel[] = [];
    out.push({
      id: 'totem',
      wx: this.totemPos.x,
      wy: 3.8,
      wz: this.totemPos.z,
      text: 'TÓTEM MUTACIÓN (E 2.5s)',
      color: '#ddd6fe',
    });
    const activeCount = (this.plateAActive ? 1 : 0) + (this.plateBActive ? 1 : 0);
    out.push({
      id: 'puzzle',
      wx: 24.8,
      wy: 1.8,
      wz: 5.2,
      text: this.puzzleState.currentlySolved
        ? '¡PUZLE ACTIVO!'
        : `PUZLE PLACAS (${activeCount}/2)`,
      color: '#bbf7d0',
    });

    for (const n of this.resourceNodes) {
      out.push({
        id: n.id,
        wx: n.wx,
        wy: 1.7,
        wz: n.wz,
        text: n.ready ? (n.kind === 'CHILI' ? 'CHILE' : 'CARNE') : 'REGEN...',
        color: n.kind === 'CHILI' ? '#bef264' : '#fecaca',
        progress: n.ready
          ? undefined
          : Math.min(1, n.regenElapsed / GAME_CONFIG.timers.nodeRegenSeconds),
        progressColor: '#facc15',
      });
    }

    this.miniDinos.forEach((m, idx) => {
      out.push({
        id: `minidino_${idx}`,
        wx: m.wx,
        wy: 1.6,
        wz: m.wz,
        text: `MINI-DINO ${Math.ceil(m.remainingSeconds)}s`,
        color: '#5eead4',
      });
    });

    return out;
  }
}
