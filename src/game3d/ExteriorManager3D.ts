import * as THREE from 'three';
import { GAME_CONFIG } from '../config/gameConfig';
import { MINI_REACH, MINI_SPEED, type HelperJob } from '../domain/miniDinoBrain';
import { DinobotNavigator } from './DinobotNavigator';
import {
  createInitialPuzzleState,
  evaluatePressurePuzzle,
  type PuzzleState,
} from '../domain/puzzleLogic';
import {
  logicalToWorld,
  worldToLogical,
} from '../domain/worldCoordinates';
import type { DinoRig, MeshFactory } from '../engine3d/MeshFactory';
import { BranchSpring } from '../engine3d/FoliageMotion';
import { MiniDinoMotion } from '../engine3d/creatureMotion';
import { response, turnToward } from '../engine3d/locomotion';
import { oval } from '../engine3d/organicGeometry';
import type { ParticlePool } from '../engine3d/ParticlePool';
import type { PhysicsWorld } from '../engine3d/PhysicsWorld';
import { audioSystem } from '../systems/AudioSystem';
import type { CarriedItem } from '../types/gameTypes';
import type { DinoController3D } from './DinoController3D';
import type { KitchenManager3D, ProjectedLabel } from './KitchenManager3D';

export interface ResourceNode3D {
  sway?: BranchSpring;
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

export interface GoldenRelic3D {
  id: string;
  wx: number;
  wz: number;
  collected: boolean;
  mesh: THREE.Group;
}

interface BreakableBoulder3D {
  id: string;
  wx: number;
  wz: number;
  broken: boolean;
  mesh: THREE.Mesh;
  stashMesh: THREE.Group;
}

interface SteamGeyser3D {
  id: string;
  wx: number;
  wz: number;
  mesh: THREE.Group;
  cooldown: number;
  emitTimer: number;
}

interface MiniDino3D {
  rig: DinoRig;
  wx: number;
  wz: number;
  remainingSeconds: number;
  carriedItem: CarriedItem | null;
  carriedMesh: THREE.Group | null;
  job: HelperJob | null;
  navigator: DinobotNavigator;
  retry: number;
  motion: MiniDinoMotion;
}

export class ExteriorManager3D {
  private readonly scene: THREE.Object3D;
  private readonly factory: MeshFactory;
  private readonly physics: PhysicsWorld;
  private readonly particles: ParticlePool;

  readonly resourceNodes: ResourceNode3D[] = [];
  readonly relics: GoldenRelic3D[] = [];
  readonly breakables: BreakableBoulder3D[] = [];
  readonly geysers: SteamGeyser3D[] = [];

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

  relicsCollected = 0;
  readonly totalRelics = 6;
  readonly miniDinos: MiniDino3D[] = [];
  private readonly helperClaims = new Set<string>();

  constructor(
    scene: THREE.Scene,
    factory: MeshFactory,
    physics: PhysicsWorld,
    particles: ParticlePool,
    parentGroup?: THREE.Object3D,
  ) {
    this.scene = parentGroup ?? scene;
    this.factory = factory;
    this.physics = physics;
    this.particles = particles;

    this.buildWestNodes();
    this.buildEastRuins();
    this.buildOpenWorldFeatures();
  }

  private buildWestNodes(): void {
    const chilis = [
      { id: 'chili_1', lx: 230, ly: 420 },
      { id: 'chili_2', lx: 455, ly: 470 },
      { id: 'chili_3', lx: 245, ly: 950 },
      { id: 'chili_4', lx: 475, ly: 1030 },
    ];
    for (const c of chilis) {
      this.addResourceNode(c.id, 'CHILI', c.lx, c.ly);
    }

    const meats = [
      { id: 'meat_1', lx: 215, ly: 615 },
      { id: 'meat_2', lx: 430, ly: 895 },
      { id: 'meat_3', lx: 330, ly: 1140 },
    ];
    for (const m of meats) {
      this.addResourceNode(m.id, 'MEAT', m.lx, m.ly);
    }

    // 4 Bonus Outer Open-World Resource Nodes (beyond river bridge & in south canyon)
    const outerChili5 = worldToLogical(-45, 10);
    const outerChili6 = worldToLogical(-46, -21);
    const outerMeat4 = worldToLogical(-7, 30);
    const outerMeat5 = worldToLogical(7, 38);
    this.addResourceNode('chili_5', 'CHILI', outerChili5.x, outerChili5.y);
    this.addResourceNode('chili_6', 'CHILI', outerChili6.x, outerChili6.y);
    this.addResourceNode('meat_4', 'MEAT', outerMeat4.x, outerMeat4.y);
    this.addResourceNode('meat_5', 'MEAT', outerMeat5.x, outerMeat5.y);
  }

  private addResourceNode(id: string, kind: 'CHILI' | 'MEAT', lx: number, ly: number): void {
    const { x: wx, z: wz } = logicalToWorld(lx, ly);
    if (kind === 'CHILI') {
      const { root, fruitsGroup } = this.factory.createChiliBushMesh();
      root.position.set(wx, 0, wz);
      this.scene.add(root);
      this.physics.addStaticCylinder(wx, wz, 0.74, 2.0);
      this.resourceNodes.push({
        id,
        kind,
        lx,
        ly,
        wx,
        wz,
        ready: true,
        regenElapsed: 0,
        root,
        sway: new BranchSpring(wx, wz),
        fruitOrMeatGroup: fruitsGroup,
      });
    } else {
      const { root, meatGroup } = this.factory.createMeatNestMesh();
      root.position.set(wx, 0, wz);
      this.scene.add(root);
      this.physics.addStaticCylinder(wx, wz, 0.9, 1.8);
      this.resourceNodes.push({
        id,
        kind,
        lx,
        ly,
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
    this.physics.addStaticBox(this.totemPos.x, this.totemPos.z, 0.98, 0.98, 3.2);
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
    this.physics.addRemovableStaticBox('east_cage', cagePos.x, cagePos.z, 1.12, 1.12, 2.4);

    const chestPos = logicalToWorld(1700, 1025);
    this.chest = this.factory.createGoldenChest();
    this.chest.root.position.set(chestPos.x, 0, chestPos.z);
    this.scene.add(this.chest.root);
    this.physics.addStaticBox(chestPos.x, chestPos.z, 0.82, 0.65, 1.8);
  }

  private buildOpenWorldFeatures(): void {
    // 6 Golden Fossil Relics hidden inside the organic open-world oval
    const relicSpots: [string, number, number][] = [
      ['relic_nw', -58, -32],
      ['relic_sw', -56, 30],
      ['relic_se', 58, 28],
      ['relic_ne', 58, -32],
      ['relic_north', 10, -54],
      ['relic_south', 0, 56],
    ];
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xd97706,
      emissiveIntensity: 0.72,
      metalness: 0.85,
      roughness: 0.18,
    });
    for (const [id, wx, wz] of relicSpots) {
      const g = new THREE.Group();
      const ammonite = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.15, 10, 20), goldMat);
      ammonite.position.y = 1.05;
      ammonite.castShadow = true;
      const coreGem = new THREE.Mesh(
        oval(0.42, 0.54, 0.42),
        new THREE.MeshBasicMaterial({ color: 0xfef08a }),
      );
      coreGem.position.y = 1.05;
      const halo = new THREE.Mesh(
        new THREE.RingGeometry(0.7, 0.84, 24),
        new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide }),
      );
      halo.rotation.x = -Math.PI / 2;
      halo.position.y = 0.04;
      g.add(ammonite, coreGem, halo);
      g.position.set(wx, 0, wz);
      this.scene.add(g);
      this.relics.push({ id, wx, wz, collected: false, mesh: g });
    }

    // 3 Cracked Breakable Obsidian/Sandstone Boulders (Triceratops Charge shatters them!)
    const breakSpots: [string, number, number][] = [
      ['break_nw', -30, -38],
      ['break_se', 50, 26],
      ['break_south', -8, 48],
    ];
    const crackedMat = new THREE.MeshStandardMaterial({
      color: 0xb45309,
      emissive: 0xf97316,
      emissiveIntensity: 0.35,
      roughness: 0.72,
    });
    for (const [id, wx, wz] of breakSpots) {
      const mesh = new THREE.Mesh(new THREE.DodecahedronGeometry(1.15, 1), crackedMat);
      mesh.position.set(wx, 1.0, wz);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      this.physics.addRemovableStaticCylinder(id, wx, wz, 1.15, 2.4);

      const stashMesh = this.factory.createItemMesh({ type: 'GOLDEN_CHILI', state: 'READY' });
      stashMesh.position.set(wx, 0.3, wz);
      stashMesh.visible = false;
      this.scene.add(stashMesh);

      this.breakables.push({ id, wx, wz, broken: false, mesh, stashMesh });
    }

    // 3 Pressurized Steam Geysers granting speed boosts across biomes
    const geyserSpots: [string, number, number][] = [
      ['geyser_west', -24, 0],
      ['geyser_east', 25, -3],
      ['geyser_south', 0, 17],
    ];
    const ventMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.78,
    });
    const steamRingMat = new THREE.MeshBasicMaterial({
      color: 0x67e8f9,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    });
    for (const [id, wx, wz] of geyserSpots) {
      const g = new THREE.Group();
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.18, 8, 18), ventMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.08;
      const core = new THREE.Mesh(new THREE.CircleGeometry(0.72, 16), steamRingMat);
      core.rotation.x = -Math.PI / 2;
      core.position.y = 0.05;
      g.add(rim, core);
      g.position.set(wx, 0, wz);
      this.scene.add(g);
      this.geysers.push({ id, wx, wz, mesh: g, cooldown: 0, emitTimer: 0 });
    }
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

  getPartnerPlate(player: DinoController3D): { x: number; z: number } | null {
    if (this.puzzleState.currentlySolved || this.puzzleState.cooldownRemaining > 0) return null;
    if (Math.hypot(player.x - this.plateAPos.x, player.z - this.plateAPos.z) <= 1.9) return this.plateBPos;
    if (Math.hypot(player.x - this.plateBPos.x, player.z - this.plateBPos.z) <= 1.9) return this.plateAPos;
    return null;
  }

  getMaxMiniDinoRemaining(): number {
    return this.miniDinos.reduce((m, d) => Math.max(m, d.remainingSeconds), 0);
  }

  spawnMiniDinoAtKitchen(wx = 0, wz = 3.6, parent: THREE.Object3D = this.scene): void {
    if (this.miniDinos.length > 0) return;
    this.spawnMiniDino(wx, wz, parent);
  }

  moveMiniDinoTo(parent: THREE.Object3D, wx: number, wz: number): void {
    const miniDino = this.miniDinos[0];
    if (!miniDino) return;
    parent.add(miniDino.rig.root);
    miniDino.wx = wx;
    miniDino.wz = wz;
    miniDino.rig.root.position.set(wx, 0, wz);
    miniDino.navigator.reset();
  }

  setOnProgressChanged(cb: () => void): void {
    this.onProgressChanged = cb;
  }

  private onProgressChanged?: () => void;

  getCollectedRelicIds(): string[] {
    return this.relics.filter((r) => r.collected).map((r) => r.id);
  }

  getBrokenBoulderIds(): string[] {
    return this.breakables.filter((b) => b.broken).map((b) => b.id);
  }

  restoreProgress(collectedRelicIds: string[], brokenBoulderIds: string[]): void {
    const relicSet = new Set(collectedRelicIds);
    let count = 0;
    for (const r of this.relics) {
      if (relicSet.has(r.id)) {
        r.collected = true;
        r.mesh.visible = false;
        count += 1;
      }
    }
    this.relicsCollected = count;

    const boulderSet = new Set(brokenBoulderIds);
    for (const b of this.breakables) {
      if (boulderSet.has(b.id) && !b.broken) {
        b.broken = true;
        b.mesh.visible = false;
        this.physics.removeStaticCollider(b.id);
      }
    }
  }

  update(
    deltaSec: number,
    timeSec: number,
    dinos: DinoController3D[],
    kitchen: KitchenManager3D,
    onFloatingText: (wx: number, wy: number, wz: number, text: string, color: string) => void,
    isOverworldActive = true,
  ): void {
    // Animate totem crystal & resource regeneration
    this.totemCrystal.rotation.y += deltaSec * 2.0;
    this.totemCrystal.position.y = 3.35 + Math.sin(timeSec * 2.6) * 0.16;

    for (const n of this.resourceNodes) {
      if (isOverworldActive && n.sway) {
        n.sway.update(deltaSec, dinos);
        const rustle = n.ready ? 0 : Math.exp(-6 * n.regenElapsed) * Math.sin(n.regenElapsed * 28);
        n.root.rotation.z = Math.sin(timeSec * 2 + n.wx) * 0.04 - n.sway.x * 0.26 + rustle * 0.32;
        n.root.rotation.x = n.sway.z * 0.26;
      }
      if (!n.ready) {
        n.regenElapsed += deltaSec;
        if (n.regenElapsed >= GAME_CONFIG.timers.nodeRegenSeconds) {
          n.ready = true;
          n.regenElapsed = 0;
          n.fruitOrMeatGroup.visible = true;
        }
      }
    }

    if (isOverworldActive) {
      // Relics collection & spinning animation
      for (const r of this.relics) {
        if (r.collected) continue;
        r.mesh.rotation.y += deltaSec * 2.4;
        r.mesh.children[0].position.y = 1.05 + Math.sin(timeSec * 3.4 + r.wx) * 0.18;
        r.mesh.children[1].position.y = r.mesh.children[0].position.y;
        for (const d of dinos) {
          if (Math.hypot(d.x - r.wx, d.z - r.wz) <= 2.15) {
            r.collected = true;
            d.gestureAt('scoop', r.wx, r.wz);
            r.mesh.visible = false;
            this.relicsCollected += 1;
            audioSystem.playRelicPickup();
            this.particles.emitBurst(r.wx, 1.2, r.wz, 0xfacc15, 22, 5.5);
            onFloatingText(r.wx, 2.4, r.wz, '+RELIQUIA +8% LÁSER', '#facc15');
            kitchen.addBonusLaserCharge(8);
            this.onProgressChanged?.();
            break;
          }
        }
      }

      // Breakable Obsidian Boulders broken by Triceratops Charge (F)
      for (const b of this.breakables) {
        if (b.broken) continue;
        for (const d of dinos) {
          if (d.isCharging && Math.hypot(d.x - b.wx, d.z - b.wz) <= 2.9) {
            b.broken = true;
            b.mesh.visible = false;
            this.physics.removeStaticCollider(b.id);
            audioSystem.playBoulderSmash();
            this.particles.emitBurst(b.wx, 1.2, b.wz, 0xf97316, 26, 7.0);
            onFloatingText(b.wx, 2.5, b.wz, '¡ROCA DESTROZADA!', '#fb923c');
            kitchen.spawnGroundItem(b.wx, b.wz, { type: 'GOLDEN_CHILI', state: 'READY' });
            this.onProgressChanged?.();
            break;
          }
        }
      }

      // Steam Geyser speed boost pads
      for (const g of this.geysers) {
        g.cooldown = Math.max(0, g.cooldown - deltaSec);
        g.emitTimer -= deltaSec;
        if (g.emitTimer <= 0) {
          g.emitTimer = 0.25;
          this.particles.emitBurst(g.wx, 0.2, g.wz, 0xa5f3fc, 2, 1.8, 3.2, 0.45, 0.75);
        }
        if (g.cooldown <= 0) {
          for (const d of dinos) {
            if (Math.hypot(d.x - g.wx, d.z - g.wz) <= 1.75) {
              g.cooldown = 4.0;
              d.boostTimer = 3.2;
              audioSystem.playGeyserBoost();
              this.particles.emitBurst(g.wx, 0.8, g.wz, 0x67e8f9, 16, 6.0, 2.5, 0.55, 1.0);
              onFloatingText(d.x, 2.4, d.z, '¡GEYSER TURBO!', '#67e8f9');
              break;
            }
          }
        }
      }
    }

    // Sync rolling boulder from Rapier3D physics
    const bT = this.physics.getBoulderTransform();
    if (bT) {
      this.boulderMesh.position.set(bT.x, bT.y, bT.z);
      this.boulderMesh.quaternion.set(bT.qx, bT.qy, bT.qz, bT.qw);
    }

    // Check courtyard pressure plates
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
    const press = response(20, deltaSec);
    this.plateA.padMesh.position.y = THREE.MathUtils.lerp(this.plateA.padMesh.position.y, pA ? 0.08 : 0.14, press);

    this.plateB.padMat.color.setHex(pB ? 0x4ade80 : 0x94a3b8);
    this.plateB.padMat.emissive.setHex(pB ? 0x22c55e : 0x000000);
    this.plateB.padMesh.position.y = THREE.MathUtils.lerp(this.plateB.padMesh.position.y, pB ? 0.08 : 0.14, press);

    const evalRes = evaluatePressurePuzzle(this.puzzleState, deltaSec, pA, pB);
    this.puzzleState = evalRes.nextState;

    if (evalRes.reward === 'MINI_DINO') {
      audioSystem.playPuzzleUnlock();
      this.cageOpenAnim = true;
      this.physics.removeStaticCollider('east_cage');
      const cagePos = logicalToWorld(1560, 1025);
      this.particles.emitBurst(cagePos.x, 1.5, cagePos.z, 0x5eead4, 20, 5.0);
      onFloatingText(cagePos.x, 2.4, cagePos.z, '¡MINI-DINO LIBERADO!', '#5eead4');
      this.spawnMiniDino(cagePos.x, cagePos.z + 1.65, this.scene);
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
        response(5, deltaSec),
      );
    }
    if (this.chestOpenAnim) {
      this.chest.lidGroup.rotation.x = THREE.MathUtils.lerp(
        this.chest.lidGroup.rotation.x,
        -1.35,
        response(6, deltaSec),
      );
    }

    if (this.miniDinos.length) {
      this.updateMiniDinos(deltaSec, timeSec, kitchen, onFloatingText, isOverworldActive);
    }
  }

  private spawnMiniDino(wx: number, wz: number, parent: THREE.Object3D): void {
    const rig = this.factory.createMiniDinoRig();
    rig.root.position.set(wx, 0, wz);
    parent.add(rig.root);
    audioSystem.playDinoVocalization('MINI_DINO', 'mini_dino');
    this.miniDinos.push({
      rig,
      wx,
      wz,
      remainingSeconds: GAME_CONFIG.timers.miniDinoDurationSeconds,
      carriedItem: null,
      carriedMesh: null,
      job: null,
      navigator: new DinobotNavigator(0.4, true),
      retry: 0,
      motion: new MiniDinoMotion(),
    });
  }

  private updateMiniDinos(
    deltaSec: number,
    timeSec: number,
    kitchen: KitchenManager3D,
    onFloatingText: (wx: number, wy: number, wz: number, text: string, color: string) => void,
    isOverworldActive: boolean,
  ): void {
    this.helperClaims.clear();
    for (let i = this.miniDinos.length - 1; i >= 0; i--) {
      const m = this.miniDinos[i];
      if (isOverworldActive) m.remainingSeconds -= deltaSec;
      if (m.remainingSeconds <= 0) {
        if (isOverworldActive && m.carriedItem) {
          kitchen.spawnGroundItem(m.wx, m.wz, m.carriedItem);
        }
        this.particles.emitBurst(m.wx, 0.8, m.wz, 0x5eead4, 16, 4.0);
        m.rig.root.removeFromParent();
        this.miniDinos.splice(i, 1);
        continue;
      }
      if (!isOverworldActive) continue;
      m.retry = Math.max(0, m.retry - deltaSec);
      m.job = m.carriedItem && !m.retry ? kitchen.getHelperJob(m, this.helperClaims) : null;
      // A player may fill the last compatible assembly slot during the trip.
      // Drop the ingredient for pickup instead of leaving the helper stuck.
      if (
        !m.retry &&
        !m.job &&
        (m.carriedItem?.type === 'TORTILLA' ||
          (m.carriedItem?.type === 'CHILI' && m.carriedItem.state === 'CHOPPED'))
      ) {
        kitchen.spawnGroundItem(m.wx, m.wz, m.carriedItem);
        if (m.carriedMesh) m.rig.carryAnchor.remove(m.carriedMesh);
        m.carriedMesh = null;
        m.carriedItem = null;
        m.motion.reach();
      }
    }
    for (const [i, m] of this.miniDinos.entries()) {
      if (!m.carriedItem && !m.retry) m.job = kitchen.getHelperJob(m, this.helperClaims);
      const job = m.job;
      const target = job?.target;
      const goal = target ? { x: target.wx, z: target.wz } : {
        x: m.carriedItem ? 5 : -5, z: (i % 3 - 1) * 1.5,
      };
      const radius = target ? MINI_REACH : 0.8;
      let stride = 0;
      let dx = goal.x - m.wx;
      let dz = goal.z - m.wz;
      if (Math.hypot(dx, dz) <= radius) {
        m.navigator.reset();
        if (job && target && job.action !== 'WATCH') {
          if (m.carriedItem) {
            if (kitchen.placeHelperIngredient(target.id, m.carriedItem)) {
              if (m.carriedMesh) m.rig.carryAnchor.remove(m.carriedMesh);
              const name = m.carriedItem.type === 'MEAT'
                ? 'CARNE'
                : m.carriedItem.type === 'CHILI'
                  ? 'CHILE PICADO'
                  : 'TORTILLA';
              m.carriedItem = null;
              m.carriedMesh = null;
              this.particles.emitBurst(goal.x, 1.4, goal.z, 0x5eead4, 10, 3.0);
              onFloatingText(goal.x, 2.2, goal.z, '¡' + name + ' EN MESA!', '#5eead4');
              m.motion.reach();
            }
          } else {
            const picked: CarriedItem | null = job.action === 'TORTILLA'
              ? { type: 'TORTILLA', state: 'RAW' }
              : job.action === 'CHOPPED_CHILI'
                ? kitchen.takeChoppedChiliFromBoard(target.id)
                : kitchen.takeCookedMeatFromComal(target.id);
            if (picked) {
              m.carriedItem = picked;
              m.carriedMesh = this.factory.createItemMesh(picked);
              m.rig.carryAnchor.add(m.carriedMesh);
              m.motion.reach();
            }
          }
        }
      } else if (!m.retry) {
        const waypoint = m.navigator.nextWaypoint(this.physics, target?.id ?? 'standby',
          { x: m.wx, z: m.wz }, goal, radius, deltaSec);
        if (waypoint === false) {
          m.retry = 0.5;
          m.navigator.reset();
        } else if (waypoint) {
          dx = waypoint.x - m.wx;
          dz = waypoint.z - m.wz;
          const distance = Math.hypot(dx, dz);
          const step = Math.min(distance, MINI_SPEED * deltaSec);
          stride = step / Math.max(0.001, MINI_SPEED * deltaSec);
          m.wx += dx * step / (distance || 1);
          m.wz += dz * step / (distance || 1);
        }
      }
      if (stride || target) {
        m.rig.root.rotation.y = turnToward(m.rig.root.rotation.y, Math.atan2(dx, dz), deltaSec);
      }
      m.motion.update(m.rig, deltaSec, timeSec, stride, !!m.carriedItem);
      m.rig.root.position.set(m.wx, 0, m.wz);
    }
  }

  getProjectedLabels(): ProjectedLabel[] {
    const out: ProjectedLabel[] = [];
    out.push({
      id: 'totem',
      wx: this.totemPos.x,
      wy: 4.1,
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
        ? '✓ SUELTA UNA PLACA'
        : this.puzzleState.cooldownRemaining > 0
          ? `PLACAS · ${Math.ceil(this.puzzleState.cooldownRemaining)}s`
          : `PLACAS ${activeCount}/2 · ${this.puzzleState.solvedCount % 2 ? 'CHILE DORADO' : 'MINI-DINO'}`,
      color: '#bbf7d0',
    });

    for (const r of this.relics) {
      if (!r.collected) {
        out.push({
          id: r.id,
          wx: r.wx,
          wy: 2.2,
          wz: r.wz,
          text: 'RELIQUIA +8%',
          color: '#fef08a',
        });
      }
    }

    for (const b of this.breakables) {
      if (!b.broken) {
        out.push({
          id: b.id,
          wx: b.wx,
          wy: 2.5,
          wz: b.wz,
          text: 'ROCA FRÁGIL (Embestida F)',
          color: '#fdba74',
        });
      }
    }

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
      const carryingChoppedChili =
        m.carriedItem?.type === 'CHILI' && m.carriedItem.state === 'CHOPPED';
      const jobLabel = carryingChoppedChili
        ? m.job
          ? 'CHILE PICADO → MESA'
          : 'CHILE PICADO · ESPERANDO MESA'
        : m.job
          ? {
              WATCH: 'VIGILANDO',
              RESCUE: 'AL COMAL',
              TORTILLA: 'TORTILLA',
              CHOPPED_CHILI: 'RECOGIENDO CHILE PICADO',
              DELIVER: 'A LA MESA',
            }[m.job.action]
          : m.carriedItem
            ? 'ESPERANDO MESA'
            : 'DISPONIBLE';
      out.push({
        id: `minidino_${idx}`,
        wx: m.wx,
        wy: 1.6,
        wz: m.wz,
        text: `MINI ${Math.ceil(m.remainingSeconds)}s · ${jobLabel}`,
        color: '#5eead4',
      });
    });

    return out;
  }
}
