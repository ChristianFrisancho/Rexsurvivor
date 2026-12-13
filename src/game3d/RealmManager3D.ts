import * as THREE from 'three';
import { response } from '../engine3d/locomotion';
import { oval, softBox, teardrop } from '../engine3d/organicGeometry';
import { ARENAS, buildArena, floorRing, solidBlock } from '../engine3d/realmTerrain';
import {
  FROST_CELL_SIZE, FROST_ORIGIN_X, FROST_ORIGIN_Z, FROST_HALF_SIZE, FROST_HEIGHT,
  frostTarget, nextCubePosition, occupiedByDino,
} from '../engine3d/frostBoard';
import {
  activateHarmonicCrystal,
  createInitialCrystalCavernState,
  createInitialMagmaState,
  createInitialSunTempleState,
  evaluateMagmaStage2,
  FROST_GRID_BUMPERS,
  FROST_GRID_COLS,
  FROST_GRID_GOALS,
  FROST_GRID_ROWS,
  lightMagmaBrazier,
  resetFrostCubes,
  ringSunGong,
  rotateSunPillar,
  slideFrostCube,
  tickSunTemple,
  type CrystalCavernRealmState,
  type MagmaRealmState,
  type SunTempleRealmState,
} from '../domain/realmPuzzleLogic';
import type { AssetRegistry } from '../engine3d/AssetRegistry';
import type { MeshFactory } from '../engine3d/MeshFactory';
import type { ParticlePool } from '../engine3d/ParticlePool';
import type { PhysicsWorld } from '../engine3d/PhysicsWorld';
import type { RealmId } from '../engine3d/SkyDomeBuilder';
import { audioSystem } from '../systems/AudioSystem';
import type { CarriedItem } from '../types/gameTypes';
import type { DinoController3D } from './DinoController3D';
import type { ProjectedLabel } from './KitchenManager3D';

export interface RealmCallbacks {
  onWarpToRealm: (realm: Exclude<RealmId, 'OVERWORLD'>, returnPos: { x: number; z: number }) => void;
  onExitToOverworld: (spawnX: number, spawnZ: number) => void;
  onFloatingText: (wx: number, wy: number, wz: number, text: string, color: string) => void;
  onAlertBanner: (text: string, color: string) => void;
  onScreenShake: (intensity?: number) => void;
  onGrantRelicItem: (item: CarriedItem, targetDino: DinoController3D, wx: number, wz: number) => void;
  onRescueMiniDino: () => void;
  onGrantSunBlessing: () => void;
  onCrystalExtinguishAllFires: () => void;
  onRealmConquered?: (realm: Exclude<RealmId, 'OVERWORLD'>) => void;
}

interface OverworldPortal {
  realm: Exclude<RealmId, 'OVERWORLD'>;
  wx: number;
  wz: number;
  exitX: number;
  exitZ: number;
  title: string;
  vortexMesh: THREE.Mesh;
  crownGem: THREE.Mesh;
}

const MAGMA_CENTER = { x: ARENAS.magma.center, z: 0 };
const SUN_CENTER = { x: 360, z: 0 };
const CRYSTAL_CENTER = { x: ARENAS.crystal.center, z: 0 };

const ORB_A_COLOR = 0xffb545;
const ORB_B_COLOR = 0x6dcfff;
const SWITCH_COLOR = 0xe79bff;
const PAD_RADIUS = 1.95;
const SWITCH_RADIUS = 1.9;

export class RealmManager3D {
  private readonly factory: MeshFactory;
  private readonly assets: AssetRegistry;
  private readonly physics: PhysicsWorld;
  private readonly particles: ParticlePool;
  private readonly callbacks: RealmCallbacks;

  readonly portals: OverworldPortal[] = [];
  readonly magmaGroup = new THREE.Group();
  readonly sunGroup = new THREE.Group();
  readonly crystalGroup = new THREE.Group();

  activeRealm: RealmId = 'OVERWORLD';
  private returnOverworldPos = { x: 0, z: 0 };

  // State machines
  magmaState: MagmaRealmState = createInitialMagmaState();
  sunState: SunTempleRealmState = createInitialSunTempleState();
  crystalState: CrystalCavernRealmState = createInitialCrystalCavernState();

  // Magma refs
  private magmaBraziers: { wx: number; wz: number; flame: THREE.Mesh }[] = [];
  private magmaForgePos = { x: MAGMA_CENTER.x, z: 8.2 };
  private magmaBarrierMesh!: THREE.Mesh;
  private magmaOrbAMesh!: THREE.Mesh;
  private magmaOrbBMesh!: THREE.Mesh;
  private magmaPadA = { x: MAGMA_CENTER.x - 6.5, z: -13.5 };
  private magmaPadB = { x: MAGMA_CENTER.x + 6.5, z: -13.5 };
  private magmaPadAMat!: THREE.MeshStandardMaterial;
  private magmaPadBMat!: THREE.MeshStandardMaterial;
  private magmaSwitchPos = { x: MAGMA_CENTER.x, z: -9.5 };
  private magmaSwitchMat!: THREE.MeshStandardMaterial;
  private magmaChuteGateMesh!: THREE.Mesh;
  private magmaChuteGateOpen = false;
  private magmaReturnPos = { x: MAGMA_CENTER.x - 9, z: 14 };

  // Sun Temple refs
  private sunPillars: { wx: number; wz: number; rotator: THREE.Group; beam: THREE.Mesh }[] = [];
  private sunBridgeMesh!: THREE.Mesh;
  private sunGongPos = { x: SUN_CENTER.x - 7.5, z: -8.5 };
  private sunGongDisc!: THREE.Mesh;
  private sunPortcullisMesh!: THREE.Mesh;
  private sunPortcullisOpen = false;
  private sunSphereMesh!: THREE.Mesh;
  private sunAltarPos = { x: SUN_CENTER.x - 5.5, z: -9.5 };
  private sunSwitchPos = { x: SUN_CENTER.x + 5.5, z: -9.5 };
  private sunSwitchMat!: THREE.MeshStandardMaterial;
  private sunAltarMat!: THREE.MeshStandardMaterial;
  private sunReturnPos = { x: SUN_CENTER.x, z: 14.5 };

  // Crystal Cavern refs
  private crystalMaestroGem!: THREE.Mesh;
  private crystalNodes: { idx: number; wx: number; wz: number; mesh: THREE.Mesh; colorHex: number }[] = [];
  private crystalIceWallMesh!: THREE.Mesh;
  private frostCubeMeshes: [THREE.Mesh, THREE.Mesh] = [new THREE.Mesh(), new THREE.Mesh()];
  private frostPlayers: readonly DinoController3D[] = [];
  private frostRewardRecipient?: DinoController3D;
  private frostResetPos = { x: CRYSTAL_CENTER.x - 11, z: -4.5 };
  private crystalReturnPos = { x: CRYSTAL_CENTER.x - 10, z: 15 };

  constructor(
    scene: THREE.Scene,
    overworldGroup: THREE.Group,
    factory: MeshFactory,
    assets: AssetRegistry,
    physics: PhysicsWorld,
    particles: ParticlePool,
    callbacks: RealmCallbacks,
  ) {
    this.factory = factory;
    this.assets = assets;
    this.physics = physics;
    this.particles = particles;
    this.callbacks = callbacks;

    this.buildOverworldPortals(overworldGroup);
    this.buildMagmaSanctuary();
    this.buildSunTemple();
    this.buildCrystalCavern();

    this.magmaGroup.visible = false;
    this.sunGroup.visible = false;
    this.crystalGroup.visible = false;
    scene.add(this.magmaGroup, this.sunGroup, this.crystalGroup);
  }

  setActiveRealm(realm: RealmId): void {
    this.activeRealm = realm;
    this.magmaGroup.visible = realm === 'MAGMA_SANCTUARY';
    this.sunGroup.visible = realm === 'SUN_TEMPLE';
    this.crystalGroup.visible = realm === 'CRYSTAL_CAVERN';
  }

  getConqueredCount(): number {
    return (
      (this.magmaState.conquered ? 1 : 0) +
      (this.sunState.conquered ? 1 : 0) +
      (this.crystalState.conquered ? 1 : 0)
    );
  }

  getConqueredMap(): Record<Exclude<RealmId, 'OVERWORLD'>, boolean> {
    return {
      MAGMA_SANCTUARY: this.magmaState.conquered,
      SUN_TEMPLE: this.sunState.conquered,
      CRYSTAL_CAVERN: this.crystalState.conquered,
    };
  }

  getConqueredRealms(): Exclude<RealmId, 'OVERWORLD'>[] {
    const list: Exclude<RealmId, 'OVERWORLD'>[] = [];
    if (this.magmaState.conquered) list.push('MAGMA_SANCTUARY');
    if (this.sunState.conquered) list.push('SUN_TEMPLE');
    if (this.crystalState.conquered) list.push('CRYSTAL_CAVERN');
    return list;
  }

  restoreConqueredRealms(realms: Exclude<RealmId, 'OVERWORLD'>[]): void {
    const set = new Set(realms);
    if (set.has('MAGMA_SANCTUARY')) this.magmaState.conquered = true;
    if (set.has('SUN_TEMPLE')) this.sunState.conquered = true;
    if (set.has('CRYSTAL_CAVERN')) this.crystalState.conquered = true;
    for (const p of this.portals) {
      if (set.has(p.realm)) {
        const mat = p.crownGem.material as THREE.MeshStandardMaterial;
        mat.color.setHex(0x4ade80);
        mat.emissive.setHex(0x16a34a);
      }
    }
  }

  getSpawnPointForRealm(realm: Exclude<RealmId, 'OVERWORLD'>): { x: number; z: number } {
    switch (realm) {
      case 'MAGMA_SANCTUARY':
        return { x: MAGMA_CENTER.x, z: 12.0 };
      case 'SUN_TEMPLE':
        return { x: SUN_CENTER.x, z: 12.0 };
      case 'CRYSTAL_CAVERN':
        return { x: CRYSTAL_CENTER.x, z: 12.5 };
    }
  }

  private buildOverworldPortals(overworldGroup: THREE.Group): void {
    const defs: {
      realm: Exclude<RealmId, 'OVERWORLD'>;
      wx: number;
      wz: number;
      exitX: number;
      exitZ: number;
      title: string;
      color: number;
      rotY: number;
    }[] = [
      {
        realm: 'MAGMA_SANCTUARY',
        wx: -48,
        wz: -12,
        exitX: -44.2,
        exitZ: -12,
        title: 'PORTAL: SANTUARIO MAGMA (E)',
        color: 0xf97316,
        rotY: Math.PI / 2,
      },
      {
        realm: 'SUN_TEMPLE',
        wx: 48,
        wz: -12,
        exitX: 44.2,
        exitZ: -12,
        title: 'PORTAL: TEMPLO DEL SOL (E)',
        color: 0xfacc15,
        rotY: -Math.PI / 2,
      },
      {
        realm: 'CRYSTAL_CAVERN',
        wx: 0,
        wz: -40,
        exitX: 0,
        exitZ: -36.2,
        title: 'PORTAL: CAVERNA CRISTALES (E)',
        color: 0x22d3ee,
        rotY: 0,
      },
    ];

    const pillarGeometry = softBox(0.68, 3.6, 0.68, 0.14);
    const lintelGeometry = softBox(4.2, 0.62, 0.85, 0.16);
    const archMat = this.assets.getPbrMaterial('portal_arch', {
      key: 'sandstone',
      color: 0x475569,
      roughness: 0.65,
      hasAlbedo: true,
      hasNormal: true,
      hasRoughness: true,
    });

    for (const d of defs) {
      const g = new THREE.Group();
      g.position.set(d.wx, 0, d.wz);
      g.rotation.y = d.rotY;

      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.55, 0.24, 16), archMat);
      plinth.position.y = 0.12;
      plinth.receiveShadow = true;

      for (const side of [-1, 1] as const) {
        const pillar = new THREE.Mesh(pillarGeometry, archMat);
        pillar.position.set(side * 1.65, 1.8, 0);
        pillar.castShadow = true;
        g.add(pillar);
        const px = d.wx + Math.cos(d.rotY) * side * 1.65;
        const pz = d.wz - Math.sin(d.rotY) * side * 1.65;
        this.physics.addStaticBox(px, pz, 0.4, 0.4, 3.8);
      }
      const lintel = new THREE.Mesh(lintelGeometry, archMat);
      lintel.position.y = 3.72;
      lintel.castShadow = true;

      const vortexMesh = new THREE.Mesh(
        new THREE.TorusGeometry(1.22, 0.22, 10, 28),
        new THREE.MeshBasicMaterial({ color: d.color }),
      );
      vortexMesh.position.y = 1.95;

      const innerDisc = new THREE.Mesh(
        new THREE.CircleGeometry(1.12, 24),
        new THREE.MeshBasicMaterial({
          color: d.color,
          transparent: true,
          opacity: 0.42,
          side: THREE.DoubleSide,
        }),
      );
      innerDisc.position.y = 1.95;

      const crownGem = new THREE.Mesh(
        oval(0.78, 1.02, 0.78),
        new THREE.MeshStandardMaterial({
          color: 0x4ade80,
          emissive: 0x22c55e,
          emissiveIntensity: 1.5,
        }),
      );
      crownGem.position.y = 4.6;
      crownGem.visible = false;

      g.add(plinth, lintel, vortexMesh, innerDisc, crownGem);
      overworldGroup.add(g);

      this.portals.push({
        realm: d.realm,
        wx: d.wx,
        wz: d.wz,
        exitX: d.exitX,
        exitZ: d.exitZ,
        title: d.title,
        vortexMesh,
        crownGem,
      });
    }
  }

  private createExitPortalArch(wx: number, wz: number, color: number, targetGroup: THREE.Group): THREE.Mesh {
    const stone = this.assets.getPbrMaterial('exit_portal_stone', {
      key: 'stone_wall',
      color: 0x64748b,
      hasAlbedo: true,
      hasNormal: true,
    });
    const g = new THREE.Group();
    g.position.set(wx, 0, wz);
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.1, 0.2, 14), stone);
    pad.position.y = 0.1;
    for (const s of [-1, 1] as const) {
      const p = new THREE.Mesh(softBox(0.55, 3, 0.55, 0.12), stone);
      p.position.set(s * 1.35, 1.5, 0);
      g.add(p);
      this.physics.addStaticBox(wx + s * 1.35, wz, 0.275, 0.275, 3);
    }
    const top = new THREE.Mesh(softBox(3.5, 0.5, 0.7, 0.14), stone);
    top.position.y = 3.1;
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(1.05, 20),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, side: THREE.DoubleSide }),
    );
    disc.position.y = 1.65;
    g.add(pad, top, disc);
    targetGroup.add(g);
    return disc;
  }

  private buildRealmBorderWalls(cx: number): void {
    // Invisible containment walls around [-12.5..12.5] x [-20.5..16.5]
    this.physics.addStaticBox(cx, -20.5, 13.0, 0.6, 3.5);
    this.physics.addStaticBox(cx, 16.5, 13.0, 0.6, 3.5);
    this.physics.addStaticBox(cx - 12.5, -2.0, 0.6, 19.0, 3.5);
    this.physics.addStaticBox(cx + 12.5, -2.0, 0.6, 19.0, 3.5);
  }

  /* ---------------- 1. MAGMA SANCTUARY ---------------- */

  private buildMagmaSanctuary(): void {
    const cx = MAGMA_CENTER.x;

    const floorMat = this.assets.getPbrMaterial('magma_arena_floor', {
      key: 'volcanic',
      color: 0x451a03,
      hasAlbedo: true,
      hasNormal: true,
      hasRoughness: true,
      repeatX: 6,
      repeatY: 4,
    });
    const lavaMat = this.assets.getPbrMaterial('magma_arena_sea', {
      key: 'lava',
      color: 0xf97316,
      emissive: 0xea580c,
      emissiveIntensity: 0.48,
      hasAlbedo: true,
      hasNormal: true,
      repeatX: 12,
      repeatY: 12,
    });
    const stoneMat = this.assets.getPbrMaterial('magma_stone', {
      key: 'stone_wall',
      color: 0x334155,
      hasAlbedo: true,
      hasNormal: true,
    });

    floorMat.color.setHex(0xd4becb);
    stoneMat.color.setHex(0xb79993);
    buildArena('magma', this.magmaGroup, this.physics, floorMat, stoneMat, lavaMat);

    // Stage 1 Central Barrier blocking bridge until all 3 braziers are lit
    this.magmaBarrierMesh = solidBlock(
      this.magmaGroup, this.physics,
      new THREE.MeshBasicMaterial({ color: 0xff7136, transparent: true, opacity: 0.58 }),
      cx, ARENAS.magma.gapEnd, ARENAS.magma.bridge, 2.4, 0.6, 'magma_stage1_barrier',
    );

    // Forge Ember Cauldron
    const forge = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.35, 0.9, 32), stoneMat);
    forge.position.set(this.magmaForgePos.x, 0.45, this.magmaForgePos.z);
    forge.castShadow = true;
    const molten = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.12, 32), lavaMat);
    molten.position.set(this.magmaForgePos.x, 0.9, this.magmaForgePos.z);
    this.magmaGroup.add(forge, molten);
    this.physics.addStaticCylinder(this.magmaForgePos.x, this.magmaForgePos.z, 1.35, 0.96);
    floorRing(this.magmaGroup, cx, this.magmaForgePos.z, 1.05, 0xffbf63, 0.91);

    // 3 Tall Obsidian Braziers
    const flameGeometry = teardrop(0.42, 1.15);
    const bSpots: [number, number][] = [
      [cx - 6.5, 5.5],
      [cx, 3.0],
      [cx + 6.5, 5.5],
    ];
    for (const [bx, bz] of bSpots) {
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.8, 1.35, 16), stoneMat);
      ped.position.set(bx, 0.68, bz);
      ped.castShadow = true;
      const flame = new THREE.Mesh(
        flameGeometry,
        new THREE.MeshBasicMaterial({ color: 0xf97316 }),
      );
      flame.position.set(bx, 1.85, bz);
      flame.visible = false;
      this.magmaGroup.add(ped, flame);
      floorRing(this.magmaGroup, bx, bz, 0.63, 0xffbd64, 1.36);
      this.physics.addStaticCylinder(bx, bz, 0.8, 1.36);
      this.magmaBraziers.push({ wx: bx, wz: bz, flame });
    }

    // Stage 2 Twin Pads + Counterweight Switch + Orb B Chute Gate
    const makePad = (px: number, pz: number, color: number, radius: number) => {
      const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.45 });
      const m = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.35, 0.14, 32), mat);
      m.position.set(px, 0.07, pz);
      this.magmaGroup.add(m);
      floorRing(this.magmaGroup, px, pz, radius, color);
      return mat;
    };
    this.magmaPadAMat = makePad(this.magmaPadA.x, this.magmaPadA.z, ORB_A_COLOR, PAD_RADIUS);
    this.magmaPadBMat = makePad(this.magmaPadB.x, this.magmaPadB.z, ORB_B_COLOR, PAD_RADIUS);

    this.magmaSwitchMat = makePad(this.magmaSwitchPos.x, this.magmaSwitchPos.z, SWITCH_COLOR, SWITCH_RADIUS);
    // Stone divider flanking Orb B's southeast alcove so only the Counterweight Gate opens the path
    const dividerX = cx + ARENAS.magma.bridge / 2;
    const gateZ = -10.5;
    const gateWidth = ARENAS.magma.halfWidth - ARENAS.magma.bridge / 2 - 0.7;
    solidBlock(this.magmaGroup, this.physics, stoneMat, dividerX + 0.35,
      (ARENAS.magma.gapStart + gateZ) / 2, 0.7, 2.1, ARENAS.magma.gapStart - gateZ);
    this.magmaChuteGateMesh = solidBlock(
      this.magmaGroup, this.physics,
      new THREE.MeshStandardMaterial({ color: 0xa64785, metalness: 0.32, roughness: 0.42 }),
      dividerX + 0.7 + gateWidth / 2, gateZ, gateWidth, 2, 0.6, 'magma_chute_gate',
    );

    const sphere = new THREE.SphereGeometry(0.85, 24, 16);
    const makeOrb = (id: string, x: number, z: number, color: number) => {
      const orb = new THREE.Mesh(sphere, new THREE.MeshStandardMaterial({ color, roughness: 0.42 }));
      orb.castShadow = true;
      orb.position.set(x, 0.85, z);
      this.magmaGroup.add(orb);
      this.physics.createNamedDynamicBoulder(id, x, z, 0.85);
      return orb;
    };
    this.magmaOrbAMesh = makeOrb('magma_orb_a', this.magmaPadA.x, -8.5, ORB_A_COLOR);
    this.magmaOrbBMesh = makeOrb('magma_orb_b', this.magmaPadB.x, -7.2, ORB_B_COLOR);

    this.createExitPortalArch(this.magmaReturnPos.x, this.magmaReturnPos.z, 0xf97316, this.magmaGroup);
  }

  /* ---------------- 2. SUN TEMPLE ---------------- */

  private buildSunTemple(): void {
    const cx = SUN_CENTER.x;
    this.buildRealmBorderWalls(cx);

    const floorMat = this.assets.getPbrMaterial('sun_arena_floor', {
      key: 'sandstone',
      color: 0xf59e0b,
      hasAlbedo: true,
      hasNormal: true,
      hasRoughness: true,
      repeatX: 6,
      repeatY: 4,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xd97706,
      emissiveIntensity: 0.45,
      metalness: 0.78,
      roughness: 0.24,
    });

    const southPlaza = new THREE.Mesh(new THREE.BoxGeometry(24, 0.6, 16), floorMat);
    southPlaza.position.set(cx, -0.3, 8);
    southPlaza.receiveShadow = true;
    const northPlaza = new THREE.Mesh(new THREE.BoxGeometry(24, 0.6, 16), floorMat);
    northPlaza.position.set(cx, -0.3, -12);
    northPlaza.receiveShadow = true;
    this.sunGroup.add(southPlaza, northPlaza);

    // Floating soft sky clouds surrounding temple island
    const cloudMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.9 });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const cl = new THREE.Mesh(new THREE.SphereGeometry(3.8, 10, 8), cloudMat);
      cl.scale.set(1.6, 0.45, 1.2);
      cl.position.set(cx + Math.cos(a) * 22, -2.5, Math.sin(a) * 22);
      this.sunGroup.add(cl);
    }

    // Bridge gap until 3 sun pillars align
    this.sunBridgeMesh = new THREE.Mesh(softBox(5.6, 0.56, 6, 0.14), goldMat);
    this.sunBridgeMesh.position.set(cx, -2.4, -2);
    this.sunGroup.add(this.sunBridgeMesh);
    this.physics.addStaticBox(cx - 7.5, -2, 4.8, 2.0, 3);
    this.physics.addStaticBox(cx + 7.5, -2, 4.8, 2.0, 3);
    this.physics.addRemovableStaticBox('sun_bridge_block', cx, 0, 2.7, 0.4, 3);

    // Stage 1 Target Rune Mural & 3 Rotatable Sun Pillars
    const mural = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.4, 0.6), floorMat);
    mural.position.set(cx, 0.7, 2.8);
    this.sunGroup.add(mural);
    this.physics.addStaticBox(cx, 2.8, 3.6, 0.4, 2.2);

    const targets = this.sunState.targetAngles;
    targets.forEach((angIdx, i) => {
      const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.72, 4), goldMat);
      arrow.position.set(cx + (i - 1) * 2.1, 1.75, 2.8);
      arrow.rotation.x = Math.PI / 2;
      arrow.rotation.z = -angIdx * (Math.PI / 2);
      this.sunGroup.add(arrow);
    });

    for (let i = 0; i < 3; i++) {
      const px = cx + (i - 1) * 6.5;
      const pz = 7.2;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.85, 1.8, 16), floorMat);
      col.position.set(px, 0.9, pz);
      col.castShadow = true;

      const rotator = new THREE.Group();
      rotator.position.set(px, 1.9, pz);
      const pointer = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.9, 4), goldMat);
      pointer.rotation.x = -Math.PI / 2;
      pointer.position.set(0, 0.1, 0.35);
      rotator.add(pointer);
      rotator.rotation.y = this.sunState.pillarAngles[i] * (Math.PI / 2);

      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.12, 0.12, 4.2, 8),
        new THREE.MeshBasicMaterial({ color: 0xfef08a }),
      );
      beam.rotation.x = Math.PI / 2;
      beam.position.set(0, 0.1, -2.1);
      beam.visible = this.sunState.pillarAngles[i] === targets[i];
      rotator.add(beam);

      this.sunGroup.add(col, rotator);
      this.physics.addStaticCylinder(px, pz, 0.88, 2.6);
      this.sunPillars.push({ wx: px, wz: pz, rotator, beam });
    }

    // Stage 2: Golden Gong + Timed Portcullis + Solar Sphere + Altar + Inner Switch
    const gongFrame = new THREE.Mesh(softBox(1.9, 2.2, 0.35, 0.14), floorMat);
    gongFrame.position.set(this.sunGongPos.x, 1.1, this.sunGongPos.z);
    this.sunGongDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.14, 18), goldMat);
    this.sunGongDisc.rotation.x = Math.PI / 2;
    this.sunGongDisc.position.set(this.sunGongPos.x, 1.35, this.sunGongPos.z);
    this.sunGroup.add(gongFrame, this.sunGongDisc);
    this.physics.addStaticBox(this.sunGongPos.x, this.sunGongPos.z, 0.95, 0.45, 2.4);

    // Sandstone chamber flank walls sealing sides of Solar Portcullis
    for (const sideX of [cx - 7.9, cx + 7.9]) {
      const flank = new THREE.Mesh(new THREE.BoxGeometry(9.0, 2.3, 0.65), floorMat);
      flank.position.set(sideX, 1.15, -13.5);
      flank.castShadow = true;
      this.sunGroup.add(flank);
      this.physics.addStaticBox(sideX, -13.5, 4.5, 0.4, 2.6);
    }

    // Solar Portcullis guarding the Solar Sphere at z = -13.5
    this.sunPortcullisMesh = new THREE.Mesh(
      softBox(6.8, 2.2, 0.4, 0.14),
      new THREE.MeshStandardMaterial({ color: 0xca8a04, metalness: 0.72, roughness: 0.3 }),
    );
    this.sunPortcullisMesh.position.set(cx, 1.1, -13.5);
    this.sunGroup.add(this.sunPortcullisMesh);
    this.physics.addRemovableStaticBox('sun_portcullis', cx, -13.5, 3.4, 0.35, 2.5);

    this.sunAltarMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.4 });
    const altar = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.4, 0.14, 12), this.sunAltarMat);
    altar.position.set(this.sunAltarPos.x, 0.07, this.sunAltarPos.z);

    this.sunSwitchMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.4 });
    const innerSw = new THREE.Mesh(softBox(1.9, 0.14, 1.9), this.sunSwitchMat);
    innerSw.position.set(this.sunSwitchPos.x, 0.07, this.sunSwitchPos.z);
    this.sunGroup.add(altar, innerSw);

    this.sunSphereMesh = this.factory.createBoulderMesh(0.85);
    this.sunSphereMesh.material = goldMat;
    this.sunSphereMesh.position.set(cx, 0.85, -16.2);
    this.sunGroup.add(this.sunSphereMesh);
    this.physics.createNamedDynamicBoulder('sun_sphere', cx, -16.2, 0.85);

    this.createExitPortalArch(this.sunReturnPos.x, this.sunReturnPos.z, 0xfacc15, this.sunGroup);
  }

  /* ---------------- 3. CRYSTAL CAVERN ---------------- */

  private buildCrystalCavern(): void {
    const cx = CRYSTAL_CENTER.x;

    const floorMat = this.assets.getPbrMaterial('crystal_arena_floor', {
      key: 'ice',
      color: 0x67e8f9,
      roughness: 0.56,
      hasAlbedo: true,
      hasNormal: true,
      hasRoughness: true,
      repeatX: 6,
      repeatY: 4,
    });
    floorMat.color.setHex(0x98b2da);
    const ice = new THREE.MeshStandardMaterial({ color: 0x5273ab, roughness: 0.64 });
    const abyss = new THREE.MeshBasicMaterial({ color: 0x292450 });
    buildArena('crystal', this.crystalGroup, this.physics, floorMat, ice, abyss);

    // Giant Ice Wall across z = 1.0 until harmonic melody [0, 2, 1] is played
    this.crystalIceWallMesh = solidBlock(
      this.crystalGroup, this.physics,
      new THREE.MeshStandardMaterial({
        color: 0x67e8f9,
        emissive: 0x0891b2,
        emissiveIntensity: 0.34,
        transparent: true,
        opacity: 0.72,
        roughness: 0.1,
      }),
      cx, ARENAS.crystal.gapEnd, ARENAS.crystal.bridge, 3, 0.85, 'crystal_ice_wall',
    );

    // Maestro Singing Gem pulsing the melody hint [Cyan -> Gold -> Emerald]
    const plinth = new THREE.MeshStandardMaterial({ color: 0x343261, roughness: 0.48 });
    const maestroPed = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, 1, 24), plinth);
    maestroPed.position.set(cx, 0.5, 5.2);
    this.crystalMaestroGem = new THREE.Mesh(
      oval(1.08, 1.48, 1.08),
      new THREE.MeshStandardMaterial({
        color: 0x22d3ee,
        emissive: 0x22d3ee,
        emissiveIntensity: 0.58,
      }),
    );
    this.crystalMaestroGem.position.set(cx, 1.8, 5.2);
    this.crystalGroup.add(maestroPed, this.crystalMaestroGem);
    this.physics.addStaticCylinder(cx, 5.2, 1.1, 2.54);
    floorRing(this.crystalGroup, cx, 5.2, 0.9, 0xc4b5fd, 1.01);

    // 4 Giant Harmonic Singing Crystals
    const nodeDefs: [number, number, number, number][] = [
      [0, cx - 7.5, 8.2, 0x22d3ee], // 0 Cyan
      [1, cx - 3.2, 10.2, 0x4ade80], // 1 Emerald
      [2, cx + 3.2, 10.2, 0xfacc15], // 2 Gold
      [3, cx + 7.5, 8.2, 0xc084fc], // 3 Violet
    ];
    const nodeBase = new THREE.CylinderGeometry(0.8, 0.92, 0.32, 24);
    const singingGem = teardrop(0.72, 2.44, 12);
    for (const [idx, nx, nz, colorHex] of nodeDefs) {
      const base = new THREE.Mesh(nodeBase, plinth);
      base.position.set(nx, 0.16, nz);
      this.crystalGroup.add(base);
      floorRing(this.crystalGroup, nx, nz, 0.8, colorHex, 0.33);
      const m = new THREE.Mesh(
        singingGem,
        new THREE.MeshStandardMaterial({
          color: colorHex,
          emissive: colorHex,
          emissiveIntensity: 0.42,
          roughness: 0.14,
        }),
      );
      m.position.set(nx, 1.54, nz);
      m.castShadow = true;
      this.crystalGroup.add(m);
      this.physics.addStaticCylinder(nx, nz, 0.92, 2.8);
      this.crystalNodes.push({ idx, wx: nx, wz: nz, mesh: m, colorHex });
    }

    // Stage 2: 7x5 Glacial Ice Floor Bumpers & Resonance Goal Sockets & Frost Cubes
    const tile = softBox(FROST_CELL_SIZE - 0.06, 0.08, FROST_CELL_SIZE - 0.06);
    const board = new THREE.InstancedMesh(tile, ice, FROST_GRID_COLS * FROST_GRID_ROWS);
    const matrix = new THREE.Matrix4();
    for (let row = 0; row < FROST_GRID_ROWS; row++) {
      for (let col = 0; col < FROST_GRID_COLS; col++) {
        matrix.makeTranslation(FROST_ORIGIN_X + col * FROST_CELL_SIZE, -0.02, FROST_ORIGIN_Z + row * FROST_CELL_SIZE);
        board.setMatrixAt(row * FROST_GRID_COLS + col, matrix);
      }
    }
    board.receiveShadow = true;
    this.crystalGroup.add(board);
    const bumperMat = new THREE.MeshStandardMaterial({ color: 0x392c69, roughness: 0.65 });
    const bumperGeometry = softBox(1.9, 1.6, 1.9, 0.19);
    for (const b of FROST_GRID_BUMPERS) {
      const wx = FROST_ORIGIN_X + b.col * FROST_CELL_SIZE;
      const wz = FROST_ORIGIN_Z + b.row * FROST_CELL_SIZE;
      const pillar = new THREE.Mesh(bumperGeometry, bumperMat);
      pillar.position.set(wx, 0.8, wz);
      pillar.castShadow = true;
      this.crystalGroup.add(pillar);
      this.physics.addStaticBox(wx, wz, 0.95, 0.95, 1.6);
    }

    for (const gPos of FROST_GRID_GOALS) {
      const gx = FROST_ORIGIN_X + gPos.col * FROST_CELL_SIZE;
      const gz = FROST_ORIGIN_Z + gPos.row * FROST_CELL_SIZE;
      floorRing(this.crystalGroup, gx, gz, 1.12, 0xffcc4e, 0.045);
      floorRing(this.crystalGroup, gx, gz, 0.74, 0xffcc4e, 0.045);
    }

    const cubeMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.32,
      roughness: 0.12,
      metalness: 0.2,
    });
    const cubeGeometry = softBox(FROST_HALF_SIZE * 2, FROST_HEIGHT - 0.02, FROST_HALF_SIZE * 2, 0.17);
    for (let i = 0; i < 2; i++) {
      const cPos = this.crystalState.cubes[i];
      const wx = FROST_ORIGIN_X + cPos.col * FROST_CELL_SIZE;
      const wz = FROST_ORIGIN_Z + cPos.row * FROST_CELL_SIZE;
      const mesh = new THREE.Mesh(cubeGeometry, cubeMat);
      mesh.position.set(wx, 0.845, wz);
      mesh.castShadow = true;
      this.crystalGroup.add(mesh);
      this.frostCubeMeshes[i] = mesh;
      this.physics.addRemovableStaticBox(`frost_cube_${i}`, wx, wz, FROST_HALF_SIZE, FROST_HALF_SIZE, FROST_HEIGHT);
    }

    // Reset Crystal Stand
    const resetGem = new THREE.Mesh(
      oval(0.9, 1.24, 0.9),
      new THREE.MeshStandardMaterial({ color: 0xf43f5e, emissive: 0xe11d48, emissiveIntensity: 0.9 }),
    );
    resetGem.position.set(this.frostResetPos.x, 1.15, this.frostResetPos.z);
    const resetPed = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.68, 0.56, 24), plinth);
    resetPed.position.set(this.frostResetPos.x, 0.28, this.frostResetPos.z);
    this.crystalGroup.add(resetGem, resetPed);
    this.physics.addStaticCylinder(this.frostResetPos.x, this.frostResetPos.z, 0.68, 2.2);

    this.createExitPortalArch(this.crystalReturnPos.x, this.crystalReturnPos.z, 0x22d3ee, this.crystalGroup);
  }

  interact(dino: DinoController3D): boolean {
    if (this.activeRealm === 'OVERWORLD') {
      for (const p of this.portals) {
        if (Math.hypot(dino.x - p.wx, dino.z - p.wz) <= 3.4) {
          this.returnOverworldPos = { x: p.exitX, z: p.exitZ };
          audioSystem.playPortalWarp();
          this.callbacks.onWarpToRealm(p.realm, this.returnOverworldPos);
          return true;
        }
      }
      return false;
    }

    if (this.activeRealm === 'MAGMA_SANCTUARY') {
      if (Math.hypot(dino.x - this.magmaReturnPos.x, dino.z - this.magmaReturnPos.z) <= 3.2) {
        audioSystem.playPortalWarp();
        this.callbacks.onExitToOverworld(this.returnOverworldPos.x, this.returnOverworldPos.z);
        return true;
      }
      if (
        !dino.carriedItem &&
        Math.hypot(dino.x - this.magmaForgePos.x, dino.z - this.magmaForgePos.z) <= 3.1
      ) {
        dino.setCarriedItem({ type: 'MAGMA_EMBER', state: 'READY' });
        dino.collectFrom(this.magmaForgePos.x, 1.2, this.magmaForgePos.z);
        this.particles.emitBurst(this.magmaForgePos.x, 1.2, this.magmaForgePos.z, 0xf97316, 12, 4.0);
        return true;
      }
      for (let i = 0; i < 3; i++) {
        const b = this.magmaBraziers[i];
        if (Math.hypot(dino.x - b.wx, dino.z - b.wz) <= 3.0) {
          if (dino.carriedItem?.type === 'MAGMA_EMBER' || dino.dinoClass === 'PYRORAPTOR') {
            if (dino.carriedItem?.type === 'MAGMA_EMBER') dino.setCarriedItem(null);
            dino.gestureAt('place', b.wx, b.wz);
            this.igniteBrazier(i as 0 | 1 | 2);
            return true;
          }
        }
      }
      return false;
    }

    if (this.activeRealm === 'SUN_TEMPLE') {
      if (Math.hypot(dino.x - this.sunReturnPos.x, dino.z - this.sunReturnPos.z) <= 3.2) {
        audioSystem.playPortalWarp();
        this.callbacks.onExitToOverworld(this.returnOverworldPos.x, this.returnOverworldPos.z);
        return true;
      }
      for (let i = 0; i < 3; i++) {
        const p = this.sunPillars[i];
        if (Math.hypot(dino.x - p.wx, dino.z - p.wz) <= 3.0) {
          const res = rotateSunPillar(this.sunState, i as 0 | 1 | 2);
          this.sunState = res.nextState;
          dino.gestureAt('twist', p.wx, p.wz);
          p.beam.visible = this.sunState.pillarAngles[i] === this.sunState.targetAngles[i];
          audioSystem.playCrystalChime(p.beam.visible ? 1.35 : 0.9);
          this.particles.emitBurst(p.wx, 2.1, p.wz, 0xfacc15, 10, 3.5);
          if (res.bridgeJustExtended) {
            audioSystem.playPuzzleUnlock();
            this.physics.removeStaticCollider('sun_bridge_block');
            this.callbacks.onScreenShake(0.28);
            this.callbacks.onFloatingText(SUN_CENTER.x, 2.5, 0, '¡PUENTE SOLAR ACTIVADO!', '#facc15');
          }
          return true;
        }
      }
      if (Math.hypot(dino.x - this.sunGongPos.x, dino.z - this.sunGongPos.z) <= 3.0) {
        this.sunState = ringSunGong(this.sunState);
        dino.gestureAt('strike', this.sunGongPos.x, this.sunGongPos.z);
        audioSystem.playPuzzleUnlock();
        this.callbacks.onScreenShake(0.32);
        this.callbacks.onFloatingText(this.sunGongPos.x, 2.6, this.sunGongPos.z, '¡GONG! REJA ABIERTA (6s)', '#facc15');
        return true;
      }
      return false;
    }

    if (this.activeRealm === 'CRYSTAL_CAVERN') {
      if (Math.hypot(dino.x - this.crystalReturnPos.x, dino.z - this.crystalReturnPos.z) <= 3.2) {
        audioSystem.playPortalWarp();
        this.callbacks.onExitToOverworld(this.returnOverworldPos.x, this.returnOverworldPos.z);
        return true;
      }
      if (!this.crystalState.iceWallShattered) {
        for (const node of this.crystalNodes) {
          if (Math.hypot(dino.x - node.wx, dino.z - node.wz) <= 2.9) {
            const res = activateHarmonicCrystal(this.crystalState, node.idx);
            dino.gestureAt('strike', node.wx, node.wz);
            this.crystalState = res.nextState;
            audioSystem.playCrystalChime(0.85 + node.idx * 0.18);
            this.particles.emitBurst(node.wx, 1.8, node.wz, node.colorHex, 14, 4.5);
            if (res.status === 'WRONG') {
              this.callbacks.onFloatingText(node.wx, 2.6, node.wz, 'SECUENCIA REINICIADA', '#f87171');
            } else if (res.status === 'UNLOCKED') {
              this.physics.removeStaticCollider('crystal_ice_wall');
              this.crystalIceWallMesh.visible = false;
              audioSystem.playBoulderSmash();
              this.callbacks.onScreenShake(0.32);
              this.particles.emitBurst(CRYSTAL_CENTER.x, 1.8, 1.0, 0x67e8f9, 34, 8.0);
              this.callbacks.onFloatingText(CRYSTAL_CENTER.x, 2.8, 1.0, '¡MURO DE HIELO DESTROZADO!', '#67e8f9');
            } else if (res.status === 'PROGRESS') {
              this.callbacks.onFloatingText(
                node.wx,
                2.6,
                node.wz,
                `NOTA ${this.crystalState.enteredSequence.length}/3`,
                '#a5f3fc',
              );
            }
            return true;
          }
        }
      }
      if (!this.crystalState.iceWallShattered || this.crystalState.vaultOpen) return false;
      if (Math.hypot(dino.x - this.frostResetPos.x, dino.z - this.frostResetPos.z) <= 2.9) {
        const reset = resetFrostCubes(this.crystalState);
        const targets = reset.cubes.map(frostTarget);
        if (targets.some(({ x, z }) => occupiedByDino(x, z, this.frostPlayers))) {
          this.callbacks.onFloatingText(dino.x, 2.2, dino.z, 'Despeja las casillas iniciales', '#fda4af');
          return true;
        }
        this.crystalState = reset;
        this.frostRewardRecipient = undefined;
        targets.forEach(({ x, z }, i) => this.placeFrostCube(i, x, z));
        dino.gestureAt('press', this.frostResetPos.x, this.frostResetPos.z);
        audioSystem.playUiClick();
        this.callbacks.onFloatingText(this.frostResetPos.x, 2.2, this.frostResetPos.z, 'CUBOS REINICIADOS', '#fda4af');
        return true;
      }
      if (this.frostCubesMoving()) return true;
      const distance = (mesh: THREE.Mesh) => Math.hypot(dino.x - mesh.position.x, dino.z - mesh.position.z);
      const i = distance(this.frostCubeMeshes[0]) <= distance(this.frostCubeMeshes[1]) ? 0 : 1;
      const cm = this.frostCubeMeshes[i];
      if (distance(cm) > 2.8) return false;
      const dx = cm.position.x - dino.x;
      const dz = cm.position.z - dino.z;
      const horizontal = Math.abs(dx) >= Math.abs(dz);
      const slide = slideFrostCube(this.crystalState, i,
        horizontal ? (dx >= 0 ? 1 : -1) : 0, horizontal ? 0 : (dz >= 0 ? 1 : -1));
      if (slide.moved) {
        // Only publish completion once the visible cube and its collider arrive.
        this.crystalState = { ...this.crystalState, cubes: slide.nextState.cubes };
        if (slide.vaultJustOpened) this.frostRewardRecipient = dino;
        dino.gestureAt('press', cm.position.x, cm.position.z);
        audioSystem.playCrystalChime(1.1);
        this.particles.emitBurst(cm.position.x, 0.9, cm.position.z, 0xa5f3fc, 10, 3.2);
      }
      return true;
    }
    return false;
  }

  private frostCubesMoving(): boolean {
    return this.frostCubeMeshes.some(({ position }, i) => {
      const target = frostTarget(this.crystalState.cubes[i]);
      return position.x !== target.x || position.z !== target.z;
    });
  }

  private placeFrostCube(index: number, x: number, z: number): void {
    const position = this.frostCubeMeshes[index].position;
    if (position.x === x && position.z === z) return;
    position.x = x;
    position.z = z;
    this.physics.moveRemovableStaticBox(`frost_cube_${index}`, x, z, FROST_HEIGHT);
  }

  onFlameUsedInRealm(dino: DinoController3D): void {
    if (this.activeRealm !== 'MAGMA_SANCTUARY') return;
    for (let i = 0; i < 3; i++) {
      const b = this.magmaBraziers[i];
      if (Math.hypot(dino.x - b.wx, dino.z - b.wz) <= 4.2) {
        this.igniteBrazier(i as 0 | 1 | 2);
      }
    }
  }

  private igniteBrazier(idx: 0 | 1 | 2): void {
    const res = lightMagmaBrazier(this.magmaState, idx);
    this.magmaState = res.nextState;
    if (res.newlyLit) {
      const b = this.magmaBraziers[idx];
      b.flame.visible = true;
      audioSystem.playFlame();
      this.particles.emitBurst(b.wx, 2.0, b.wz, 0xf97316, 16, 4.5);
    }
    if (res.stage1JustCompleted) {
      this.magmaBarrierMesh.visible = false;
      this.physics.removeStaticCollider('magma_stage1_barrier');
      audioSystem.playPuzzleUnlock();
      this.callbacks.onScreenShake(0.3);
      this.callbacks.onFloatingText(MAGMA_CENTER.x, 2.6, 0, '¡PUENTE DESBLOQUEADO!', '#fdba74');
    }
  }

  update(deltaSec: number, timeSec: number, dinos: DinoController3D[]): void {
    if (this.activeRealm === 'OVERWORLD') {
      const conquered = this.getConqueredMap();
      for (let i = 0; i < this.portals.length; i++) {
        const p = this.portals[i];
        const pulse = Math.sin(timeSec * 2.4 + i * 2);
        p.vortexMesh.rotation.z += deltaSec * 1.4;
        p.vortexMesh.scale.setScalar(1 + pulse * 0.035);
        p.crownGem.visible = conquered[p.realm];
        p.crownGem.rotation.y += deltaSec * 2.2;
        p.crownGem.position.y = 4.6 + pulse * 0.09;
      }
      return;
    }

    if (this.activeRealm === 'MAGMA_SANCTUARY') {
      for (const { flame, wx } of this.magmaBraziers) {
        if (!flame.visible) continue;
        const flicker = 0.1 * Math.sin(timeSec * 8 + wx) + 0.05 * Math.sin(timeSec * 13 + wx);
        const width = 1 - flicker * 0.5;
        flame.scale.set(width, 1 + flicker, width);
        flame.position.y = 1.85 + 0.575 * flicker;
        flame.rotation.z = 0.12 * Math.sin(timeSec * 5 + wx);
      }
      const orbA = this.physics.getNamedBoulderTransform('magma_orb_a');
      const orbB = this.physics.getNamedBoulderTransform('magma_orb_b');
      if (orbA) {
        this.magmaOrbAMesh.position.set(orbA.x, orbA.y, orbA.z);
        this.magmaOrbAMesh.quaternion.set(orbA.qx, orbA.qy, orbA.qz, orbA.qw);
      }
      if (orbB) {
        this.magmaOrbBMesh.position.set(orbB.x, orbB.y, orbB.z);
        this.magmaOrbBMesh.quaternion.set(orbB.qx, orbB.qy, orbB.qz, orbB.qw);
      }

      // Shove orbs when dinos move/charge into them
      for (const d of dinos) {
        for (const [id, tr] of [
          ['magma_orb_a', orbA],
          ['magma_orb_b', orbB],
        ] as const) {
          if (!tr) continue;
          const dist = Math.hypot(tr.x - d.x, tr.z - d.z);
          if (!d.isMoving || dist > 1.55 || dist < 0.01) continue;
          const nx = (tr.x - d.x) / dist;
          const nz = (tr.z - d.z) / dist;
          if (nx * d.facingX + nz * d.facingZ < 0.45) continue;
          this.physics.pushMagmaOrb(id, nx, nz, d.isCharging, deltaSec);
        }
      }

      const swHeld = dinos.some(
        (d) => Math.hypot(d.x - this.magmaSwitchPos.x, d.z - this.magmaSwitchPos.z) <= SWITCH_RADIUS,
      );
      if (swHeld && !this.magmaChuteGateOpen) {
        this.magmaChuteGateOpen = true;
        audioSystem.playPuzzleUnlock();
        this.callbacks.onFloatingText(this.magmaSwitchPos.x, 2.4, this.magmaSwitchPos.z, '¡COMPUERTA ABIERTA!', '#4ade80');
      }
      if (this.magmaChuteGateOpen && this.magmaChuteGateMesh.visible) {
        const gate = this.magmaChuteGateMesh;
        gate.position.y = THREE.MathUtils.lerp(gate.position.y, -1.5, response(5, deltaSec));
        if (gate.position.y <= -1) {
          gate.visible = false;
          this.physics.removeStaticCollider('magma_chute_gate');
        }
      }
      this.magmaSwitchMat.color.setHex(this.magmaChuteGateOpen ? 0x4ade80 : SWITCH_COLOR);

      const onA =
        !!orbA && Math.hypot(orbA.x - this.magmaPadA.x, orbA.z - this.magmaPadA.z) <= PAD_RADIUS;
      const onB =
        !!orbB && Math.hypot(orbB.x - this.magmaPadB.x, orbB.z - this.magmaPadB.z) <= PAD_RADIUS;
      this.magmaPadAMat.color.setHex(onA ? 0x4ade80 : ORB_A_COLOR);
      this.magmaPadBMat.color.setHex(onB ? 0x4ade80 : ORB_B_COLOR);

      const eval2 = evaluateMagmaStage2(this.magmaState, onA, onB, swHeld);
      this.magmaState = eval2.nextState;
      if (eval2.vaultJustOpened) {
        audioSystem.playPuzzleUnlock();
        this.callbacks.onScreenShake(0.35);
        this.callbacks.onAlertBanner('¡SANTUARIO DE MAGMA CONQUISTADO!', '#fdba74');
        this.callbacks.onRescueMiniDino();
        this.callbacks.onGrantRelicItem(
          { type: 'MAGMA_CHILI', state: 'READY' },
          dinos[0],
          MAGMA_CENTER.x,
          -15.5,
        );
        this.markPortalConquered('MAGMA_SANCTUARY');
        this.callbacks.onRealmConquered?.('MAGMA_SANCTUARY');
      }
      return;
    }

    if (this.activeRealm === 'SUN_TEMPLE') {
      const turn = response(14, deltaSec);
      for (const [i, pillar] of this.sunPillars.entries()) {
        const target = this.sunState.pillarAngles[i] * Math.PI / 2;
        const diff = target - pillar.rotator.rotation.y;
        pillar.rotator.rotation.y += Math.atan2(Math.sin(diff), Math.cos(diff)) * turn;
      }
      if (this.sunState.bridgeExtended) {
        this.sunBridgeMesh.position.y = THREE.MathUtils.lerp(this.sunBridgeMesh.position.y, -0.28, response(5, deltaSec));
      }

      const sphereT = this.physics.getNamedBoulderTransform('sun_sphere');
      if (sphereT) {
        this.sunSphereMesh.position.set(sphereT.x, sphereT.y, sphereT.z);
        this.sunSphereMesh.quaternion.set(sphereT.qx, sphereT.qy, sphereT.qz, sphereT.qw);
        for (const d of dinos) {
          const dist = Math.hypot(sphereT.x - d.x, sphereT.z - d.z);
          if ((d.isCharging && dist <= 2.6) || (d.isMoving && dist <= 1.65)) {
            const nx = (sphereT.x - d.x) / Math.max(0.01, dist);
            const nz = (sphereT.z - d.z) / Math.max(0.01, dist);
            this.physics.shoveNamedBoulder('sun_sphere', nx, nz, d.isCharging ? 190 : 48);
          }
        }
      }

      const onAltar =
        !!sphereT &&
        Math.hypot(sphereT.x - this.sunAltarPos.x, sphereT.z - this.sunAltarPos.z) <= 2.05;
      const innerHeld = dinos.some(
        (d) => Math.hypot(d.x - this.sunSwitchPos.x, d.z - this.sunSwitchPos.z) <= 1.9,
      );
      this.sunAltarMat.color.setHex(onAltar ? 0x4ade80 : 0x64748b);
      this.sunSwitchMat.color.setHex(innerHeld ? 0x4ade80 : 0x64748b);

      const tickRes = tickSunTemple(this.sunState, deltaSec, onAltar, innerHeld);
      this.sunState = tickRes.nextState;

      // Sync Solar Portcullis collider strictly on state edges
      const shouldBeOpen = this.sunState.gongTimer > 0 || this.sunState.vaultOpen;
      if (shouldBeOpen && !this.sunPortcullisOpen) {
        this.sunPortcullisOpen = true;
        this.physics.removeStaticCollider('sun_portcullis');
      } else if (!shouldBeOpen && this.sunPortcullisOpen) {
        this.sunPortcullisOpen = false;
        this.physics.addRemovableStaticBox('sun_portcullis', SUN_CENTER.x, -13.5, 3.4, 0.35, 2.5);
      }
      this.sunPortcullisMesh.position.y = THREE.MathUtils.lerp(
        this.sunPortcullisMesh.position.y,
        this.sunPortcullisOpen ? 3.5 : 1.1,
        response(8, deltaSec),
      );

      if (tickRes.vaultJustOpened) {
        audioSystem.playPuzzleUnlock();
        this.callbacks.onScreenShake(0.35);
        this.callbacks.onAlertBanner('¡TEMPLO SOLAR CONQUISTADO! (+25% COCCIÓN)', '#fef08a');
        this.callbacks.onGrantSunBlessing();
        this.callbacks.onRescueMiniDino();
        this.callbacks.onGrantRelicItem(
          { type: 'SUN_TACO_RELIC', state: 'READY' },
          dinos[0],
          SUN_CENTER.x,
          -11.5,
        );
        this.markPortalConquered('SUN_TEMPLE');
        this.callbacks.onRealmConquered?.('SUN_TEMPLE');
      }
      return;
    }

    if (this.activeRealm === 'CRYSTAL_CAVERN') {
      // Maestro crystal pulses the 3 target colors cleanly [Cyan -> Gold -> Emerald]
      const cycle = Math.floor((timeSec * 0.9) % 4);
      const hintColor = cycle === 0 ? 0x22d3ee : cycle === 1 ? 0xfacc15 : cycle === 2 ? 0x4ade80 : 0x0f172a;
      const mat = this.crystalMaestroGem.material as THREE.MeshStandardMaterial;
      mat.color.setHex(hintColor);
      mat.emissive.setHex(hintColor);
      this.crystalMaestroGem.rotation.y += deltaSec * 1.8;
      this.crystalMaestroGem.position.y = 1.8 + 0.09 * Math.sin(timeSec * 2.8);

      this.frostPlayers = dinos;
      for (let i = 0; i < 2; i++) {
        const { x, z } = nextCubePosition(this.frostCubeMeshes[i].position, this.crystalState.cubes[i], deltaSec, dinos);
        this.placeFrostCube(i, x, z);
      }
      if (this.frostRewardRecipient && !this.frostCubesMoving()) {
        this.crystalState = { ...this.crystalState, vaultOpen: true, conquered: true };
        this.onConquerCrystalCavern(this.frostRewardRecipient);
        this.frostRewardRecipient = undefined;
      }
    }
  }

  private markPortalConquered(realm: Exclude<RealmId, 'OVERWORLD'>): void {
    for (const p of this.portals) {
      if (p.realm === realm) {
        const mat = p.crownGem.material as THREE.MeshStandardMaterial;
        mat.color.setHex(0x4ade80);
        mat.emissive.setHex(0x16a34a);
      }
    }
  }

  private onConquerCrystalCavern(dino: DinoController3D): void {
    audioSystem.playPuzzleUnlock();
    this.callbacks.onScreenShake(0.35);
    this.callbacks.onAlertBanner('¡CAVERNA CONQUISTADA! FUEGOS EXTINGUIDOS', '#67e8f9');
    this.callbacks.onCrystalExtinguishAllFires();
    this.callbacks.onRescueMiniDino();
    this.callbacks.onGrantRelicItem(
      { type: 'CRYO_CRYSTAL', state: 'READY' },
      dino,
      CRYSTAL_CENTER.x,
      -15.5,
    );
    this.markPortalConquered('CRYSTAL_CAVERN');
    this.callbacks.onRealmConquered?.('CRYSTAL_CAVERN');
  }

  getRealmObjectives(): { title: string; steps: { label: string; done: boolean }[] } | null {
    if (this.activeRealm === 'MAGMA_SANCTUARY') {
      return {
        title: '🔥 Santuario de Magma',
        steps: [
          {
            label: `Enciende 3 braseros (${this.magmaState.braziersLit.filter(Boolean).length}/3)`,
            done: this.magmaState.stage1Complete,
          },
          { label: 'Abre compuerta (placa)', done: this.magmaChuteGateOpen },
          { label: 'Coloca los 2 Orbes en altares', done: this.magmaState.vaultOpen },
        ],
      };
    }
    if (this.activeRealm === 'SUN_TEMPLE') {
      const aligned = this.sunState.pillarAngles.filter(
        (a, i) => a === this.sunState.targetAngles[i],
      ).length;
      return {
        title: '☀️ Templo del Sol',
        steps: [
          { label: `Alinea Pilares (${aligned}/3) ▼►◄`, done: this.sunState.bridgeExtended },
          {
            label:
              this.sunState.gongTimer > 0
                ? `Reja Gong: ${this.sunState.gongTimer.toFixed(1)}s`
                : 'Toca Gong (E) y saca Esfera',
            done: this.sunState.sphereOnAltar,
          },
          { label: 'Esfera en altar + Dino en placa', done: this.sunState.vaultOpen },
        ],
      };
    }
    if (this.activeRealm === 'CRYSTAL_CAVERN') {
      return {
        title: '❄️ Caverna de Cristales',
        steps: [
          { label: 'Melodía: Cian → Oro → Verde', done: this.crystalState.iceWallShattered },
          { label: 'Desliza Cubos de Hielo (E)', done: this.crystalState.vaultOpen },
        ],
      };
    }
    return null;
  }

  getProjectedLabels(): ProjectedLabel[] {
    const out: ProjectedLabel[] = [];
    if (this.activeRealm === 'OVERWORLD') {
      for (const p of this.portals) {
        const done = this.getConqueredMap()[p.realm];
        out.push({
          id: `portal_${p.realm}`,
          wx: p.wx,
          wy: 4.3,
          wz: p.wz,
          text: done ? `✓ ${p.title}` : p.title,
          color: done ? '#4ade80' : '#fef08a',
        });
      }
      return out;
    }

    if (this.activeRealm === 'MAGMA_SANCTUARY') {
      out.push({ id: 'm_ret', wx: this.magmaReturnPos.x, wy: 3.6, wz: this.magmaReturnPos.z, text: 'VOLVER AL VALLE (E)', color: '#fdba74' });
      out.push({ id: 'm_forge', wx: this.magmaForgePos.x, wy: 1.9, wz: this.magmaForgePos.z, text: 'BRASA MAGMA (E)', color: '#fb923c' });
      this.magmaBraziers.forEach((b, i) => {
        out.push({
          id: `m_b_${i}`,
          wx: b.wx,
          wy: 2.3,
          wz: b.wz,
          text: this.magmaState.braziersLit[i] ? '🔥 ENCENDIDO' : 'BRASERO (E/F)',
          color: this.magmaState.braziersLit[i] ? '#4ade80' : '#fef08a',
        });
      });
      out.push({ id: 'm_sw', wx: this.magmaSwitchPos.x, wy: 1.4, wz: this.magmaSwitchPos.z, text: 'COMPUERTA ORBE B', color: '#a5f3fc' });
    } else if (this.activeRealm === 'SUN_TEMPLE') {
      out.push({ id: 's_ret', wx: this.sunReturnPos.x, wy: 3.6, wz: this.sunReturnPos.z, text: 'VOLVER AL VALLE (E)', color: '#fef08a' });
      this.sunPillars.forEach((p, i) => {
        const ok = this.sunState.pillarAngles[i] === this.sunState.targetAngles[i];
        out.push({
          id: `s_pil_${i}`,
          wx: p.wx,
          wy: 2.7,
          wz: p.wz,
          text: ok ? '✓ ALINEADO' : 'ROTAR PILAR (E)',
          color: ok ? '#4ade80' : '#fef08a',
        });
      });
      out.push({ id: 's_gong', wx: this.sunGongPos.x, wy: 2.8, wz: this.sunGongPos.z, text: 'GONG SOLAR (E)', color: '#facc15' });
      out.push({ id: 's_alt', wx: this.sunAltarPos.x, wy: 1.5, wz: this.sunAltarPos.z, text: 'ALTAR ESFERA', color: '#fdba74' });
      out.push({ id: 's_sw', wx: this.sunSwitchPos.x, wy: 1.5, wz: this.sunSwitchPos.z, text: 'PLACA EQUIPO', color: '#a5f3fc' });
    } else if (this.activeRealm === 'CRYSTAL_CAVERN') {
      out.push({ id: 'c_ret', wx: this.crystalReturnPos.x, wy: 3.6, wz: this.crystalReturnPos.z, text: 'VOLVER AL VALLE (E)', color: '#67e8f9' });
      const names = ['CIAN (E)', 'VERDE (E)', 'DORADO (E)', 'VIOLETA (E)'];
      this.crystalNodes.forEach((n) => {
        out.push({ id: `c_n_${n.idx}`, wx: n.wx, wy: 2.9, wz: n.wz, text: names[n.idx], color: '#e0f2fe' });
      });
      out.push({ id: 'c_rst', wx: this.frostResetPos.x, wy: 2.3, wz: this.frostResetPos.z, text: 'REINICIAR CUBOS (E)', color: '#fda4af' });
      this.frostCubeMeshes.forEach((m, i) => {
        out.push({
          id: `c_cube_${i}`,
          wx: m.position.x,
          wy: 2.4,
          wz: m.position.z,
          text: 'DESLIZAR CUBO (E)',
          color: '#67e8f9',
        });
      });
    }
    return out;
  }
}
