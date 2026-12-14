import * as THREE from 'three';
import { response } from '../engine3d/locomotion';
import { oval, softBox, teardrop } from '../engine3d/organicGeometry';
import { ARENAS, buildArena, floorRing, solidBlock } from '../engine3d/realmTerrain';
import { advanceSolarGate, occupiesSolarGate, solarGatePassable, SOLAR_GATE, SOLAR_ORB_RADIUS } from '../engine3d/sunTempleMotion';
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
const SUN_CENTER = { x: ARENAS.sun.center, z: 0 };
const CRYSTAL_CENTER = { x: ARENAS.crystal.center, z: 0 };

const ORB_A_COLOR = 0xffb545;
const ORB_B_COLOR = 0x6dcfff;
const SWITCH_COLOR = 0xe79bff;
const PAD_RADIUS = 1.95;
const SWITCH_RADIUS = 1.9;
const MAGMA_RESET = { x: MAGMA_CENTER.x - 11, z: -6.5, ids: ['magma_orb_a', 'magma_orb_b'] };
const SUN_RESET = { x: SUN_CENTER.x + 10, z: -6.5, ids: ['sun_sphere'] };

export class RealmManager3D {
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
  private sunPillars: { wx: number; wz: number; rotator: THREE.Group; beam: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial> }[] = [];
  private sunBridgeMesh!: THREE.Mesh;
  private sunGongPos = { x: SUN_CENTER.x - 4.6, z: -11 };
  private sunGongDisc!: THREE.Mesh;
  private sunPortcullisMesh!: THREE.Mesh;
  private sunPortcullisOpen = false;
  private sunBridgeReady = false;
  private sunBridgeProgress = 0;
  private sunBridgeSeal!: THREE.Mesh;
  private sunGongWave = 0;
  private readonly sunClouds: THREE.Mesh[] = [];
  private sunSphereMesh!: THREE.Mesh;
  private sunAltarPos = { x: SUN_CENTER.x - 5.5, z: -9.5 };
  private sunSwitchPos = { x: SUN_CENTER.x + 5.5, z: -9.5 };
  private sunSwitchMat!: THREE.MeshStandardMaterial;
  private sunAltarMat!: THREE.MeshStandardMaterial;
  private sunReturnPos = { x: SUN_CENTER.x - 9, z: 14 };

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
    assets: AssetRegistry,
    physics: PhysicsWorld,
    particles: ParticlePool,
    callbacks: RealmCallbacks,
  ) {
    this.assets = assets;
    this.physics = physics;
    this.particles = particles;
    this.callbacks = callbacks;

    this.buildOverworldPortals(overworldGroup);
    this.buildMagmaSanctuary();
    this.buildSunTemple();
    this.buildCrystalCavern();
    floorRing(this.magmaGroup, MAGMA_RESET.x, MAGMA_RESET.z, 1.2, 0xfb7185);
    floorRing(this.sunGroup, SUN_RESET.x, SUN_RESET.z, 1.2, 0xfb7185);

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

  getCompanionSwitch(): { x: number; z: number } | null {
    if (this.activeRealm === 'MAGMA_SANCTUARY' && this.magmaState.stage1Complete &&
        !this.magmaChuteGateOpen && !this.magmaState.vaultOpen) return this.magmaSwitchPos;
    return this.activeRealm === 'SUN_TEMPLE' && this.sunBridgeReady &&
      this.sunState.sphereOnAltar && !this.sunState.vaultOpen ? this.sunSwitchPos : null;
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

    const floorMat = this.assets.getPbrMaterial('sun_arena_floor', {
      key: 'sandstone',
      color: 0xf59e0b,
      hasAlbedo: true,
      hasNormal: true,
      hasRoughness: true,
      repeatX: 6,
      repeatY: 4,
    });
    floorMat.color.setHex(0xffe2ba);
    floorMat.normalScale.setScalar(0.38);
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xeab657, emissive: 0xa05420, emissiveIntensity: 0.16, metalness: 0.45, roughness: 0.4,
    });
    const stone = new THREE.MeshStandardMaterial({ color: 0xc79866, roughness: 0.72 });
    const jade = new THREE.MeshStandardMaterial({ color: 0x28776f, roughness: 0.55 });
    const sky = new THREE.MeshBasicMaterial({ color: 0xa6d9ed });
    this.sunBridgeMesh = buildArena('sun', this.sunGroup, this.physics, floorMat, goldMat, sky);
    const roof = new THREE.Mesh(softBox(9.2, 0.62, 2.2, 0.26), stone);
    roof.position.set(cx, 5.12, SOLAR_GATE.z);
    this.sunGroup.add(roof);
    const crest = new THREE.Mesh(oval(2.5, 2.5, 0.45, 24), goldMat);
    crest.position.set(cx, 5.82, SOLAR_GATE.z + 1);
    this.sunGroup.add(crest);
    const columnGeo = new THREE.CylinderGeometry(0.42, 0.58, 4.3, 20);
    for (const sign of [-1, 1]) {
      for (const z of [-19.5, -8, 4.8]) {
        const column = new THREE.Mesh(columnGeo, stone);
        column.position.set(cx + sign * 12.7, 2.15, z);
        column.castShadow = true;
        this.sunGroup.add(column);
        this.physics.addStaticCylinder(column.position.x, z, 0.58, 4.3);
        const cap = new THREE.Mesh(oval(1.35, 0.53, 1.35), goldMat);
        cap.position.set(column.position.x, 4.35, z);
        this.sunGroup.add(cap);
      }
    }
    this.sunBridgeMesh.position.y = -2.8;

    // Floating soft sky clouds surrounding temple island
    const cloudMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.9 });
    const cloud = oval(10, 2.1, 6, 14);
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const cl = new THREE.Mesh(cloud, cloudMat);
      cl.scale.setScalar(0.8 + (i % 3) * 0.2);
      cl.position.set(cx + Math.cos(a) * 23, -3.4, Math.sin(a) * 24);
      this.sunGroup.add(cl);
      this.sunClouds.push(cl);
    }

    // Bridge gap until 3 sun pillars align
    this.sunBridgeSeal = solidBlock(this.sunGroup, this.physics,
      new THREE.MeshBasicMaterial({ color: 0xffcf83, transparent: true, opacity: 0.48, depthWrite: false }),
      cx, 0, ARENAS.sun.bridge, 2.4, 0.36, 'sun_bridge_block');
    this.sunBridgeSeal.castShadow = false;

    // Stage 1 Target Rune Mural & 3 Rotatable Sun Pillars
    const targets = this.sunState.targetAngles;
    const makeRune = (material: THREE.Material) => {
      const rune = new THREE.Group();
      const stem = new THREE.Mesh(softBox(0.16, 0.1, 0.76), material);
      stem.position.z = 0.06;
      rune.add(stem);
      for (const sign of [-1, 1]) {
        const tip = new THREE.Mesh(softBox(0.13, 0.1, 0.48), material);
        tip.position.set(sign * 0.14, 0, 0.34);
        tip.rotation.y = -sign * Math.PI / 4;
        rune.add(tip);
      }
      return rune;
    };

    for (let i = 0; i < 3; i++) {
      const px = cx + (i - 1) * 6.5;
      const pz = 7.2;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.85, 1.8, 16), floorMat);
      col.position.set(px, 0.9, pz);
      col.castShadow = true;

      const rotator = new THREE.Group();
      rotator.position.set(px, 1.9, pz);
      const pointer = makeRune(goldMat);
      rotator.add(pointer);
      rotator.rotation.y = this.sunState.pillarAngles[i] * (Math.PI / 2);
      const guide = makeRune(jade);
      guide.position.set(px, 0.055, pz + 2.3);
      guide.rotation.y = targets[i] * Math.PI / 2;
      this.sunGroup.add(guide);
      floorRing(this.sunGroup, px, pz + 2.3, 0.86, 0x54a99a);
      floorRing(this.sunGroup, px, pz, 0.68, 0xffcd76, 1.81);

      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.12, 0.12, 4.2, 8),
        new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0, depthWrite: false }),
      );
      beam.rotation.x = Math.PI / 2;
      beam.position.set(0, 0.1, 2.55);
      rotator.add(beam);

      this.sunGroup.add(col, rotator);
      this.physics.addStaticCylinder(px, pz, 0.85, 2);
      this.sunPillars.push({ wx: px, wz: pz, rotator, beam });
    }

    // Stage 2: Golden Gong + Timed Portcullis + Solar Sphere + Altar + Inner Switch
    solidBlock(this.sunGroup, this.physics, stone, this.sunGongPos.x, this.sunGongPos.z, 1.9, 2.25, 0.7);
    this.sunGongDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.14, 32), goldMat);
    this.sunGongDisc.rotation.x = Math.PI / 2;
    this.sunGongDisc.position.set(this.sunGongPos.x, 1.35, this.sunGongPos.z + 0.4);
    this.sunGroup.add(this.sunGongDisc);

    // Sandstone chamber flank walls sealing sides of Solar Portcullis
    const flankWidth = ARENAS.sun.halfWidth - SOLAR_GATE.halfWidth;
    for (const sign of [-1, 1]) {
      const sideX = cx + sign * (SOLAR_GATE.halfWidth + flankWidth / 2);
      solidBlock(this.sunGroup, this.physics, stone, sideX, SOLAR_GATE.z, flankWidth, 2.8, 0.7);
      const band = new THREE.Mesh(softBox(flankWidth - 0.25, 0.18, 0.08), jade);
      band.position.set(sideX, 2.43, SOLAR_GATE.z + 0.35);
      this.sunGroup.add(band);
      for (const offset of [-3, 0, 3]) {
        const medallion = new THREE.Mesh(oval(0.62, 0.62, 0.12, 16), goldMat);
        medallion.position.set(sideX + offset, 1.52, SOLAR_GATE.z + 0.35);
        this.sunGroup.add(medallion);
      }
      solidBlock(this.sunGroup, this.physics, jade, cx + sign * (SOLAR_GATE.halfWidth + 0.27),
        SOLAR_GATE.z, 0.54, 4.85, 0.94);
    }

    // Solar Portcullis guarding the Solar Sphere at z = -13.5
    this.sunPortcullisMesh = solidBlock(this.sunGroup, this.physics, goldMat, cx, SOLAR_GATE.z,
      SOLAR_GATE.halfWidth * 2, SOLAR_GATE.height, SOLAR_GATE.halfDepth * 2, 'sun_portcullis');
    for (const x of [-2.5, -1.25, 0, 1.25, 2.5]) {
      const trim = new THREE.Mesh(softBox(0.14, 2.5, 0.09), jade);
      trim.position.set(x, 0, 0.36);
      this.sunPortcullisMesh.add(trim);
    }

    this.sunAltarMat = new THREE.MeshStandardMaterial({ color: 0xb17436, roughness: 0.4 });
    const altar = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.4, 0.14, 32), this.sunAltarMat);
    altar.position.set(this.sunAltarPos.x, 0.07, this.sunAltarPos.z);

    this.sunSwitchMat = new THREE.MeshStandardMaterial({ color: 0x28776f, roughness: 0.4 });
    const innerSw = new THREE.Mesh(softBox(1.9, 0.14, 1.9), this.sunSwitchMat);
    innerSw.position.set(this.sunSwitchPos.x, 0.07, this.sunSwitchPos.z);
    this.sunGroup.add(altar, innerSw);
    floorRing(this.sunGroup, this.sunAltarPos.x, this.sunAltarPos.z, 2.05, 0xb36a35);
    floorRing(this.sunGroup, this.sunSwitchPos.x, this.sunSwitchPos.z, 1.9, 0x67dbc5);

    this.sunSphereMesh = new THREE.Mesh(new THREE.SphereGeometry(SOLAR_ORB_RADIUS, 24, 16), goldMat);
    this.sunSphereMesh.castShadow = true;
    this.sunSphereMesh.position.set(cx, 0.85, -16.2);
    this.sunGroup.add(this.sunSphereMesh);
    this.physics.createNamedDynamicBoulder('sun_sphere', cx, -16.2, SOLAR_ORB_RADIUS);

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

  private getOrbReset() {
    if (this.activeRealm === 'MAGMA_SANCTUARY' && this.magmaState.stage1Complete && !this.magmaState.vaultOpen) {
      return MAGMA_RESET;
    }
    if (this.activeRealm === 'SUN_TEMPLE' && this.sunBridgeReady && !this.sunState.vaultOpen) return SUN_RESET;
    return null;
  }

  interact(dino: DinoController3D): boolean {
    const reset = this.getOrbReset();
    if (reset && Math.hypot(dino.x - reset.x, dino.z - reset.z) <= 1.9) {
      if (this.physics.resetRealmOrbs(reset.ids)) {
        dino.gestureAt('press', reset.x, reset.z);
        audioSystem.playCrystalChime(1.1);
        this.callbacks.onFloatingText(reset.x, 2, reset.z, '✓ POSICIÓN RESTAURADA', '#5eead4');
      } else {
        this.callbacks.onFloatingText(reset.x, 2, reset.z, 'DESPEJA EL PUNTO DE INICIO', '#fda4af');
      }
      return true;
    }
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
        !this.magmaState.stage1Complete && !dino.carriedItem &&
        Math.hypot(dino.x - this.magmaForgePos.x, dino.z - this.magmaForgePos.z) <= 3.1
      ) {
        dino.setCarriedItem({ type: 'MAGMA_EMBER', state: 'READY' });
        dino.collectFrom(this.magmaForgePos.x, 1.2, this.magmaForgePos.z);
        this.particles.emitBurst(this.magmaForgePos.x, 1.2, this.magmaForgePos.z, 0xf97316, 12, 4.0);
        return true;
      }
      for (let i = 0; i < 3; i++) {
        const b = this.magmaBraziers[i];
        if (this.magmaState.braziersLit[i]) continue;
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
        if (this.sunState.bridgeExtended) break;
        if (Math.hypot(dino.x - p.wx, dino.z - p.wz) <= 3.0) {
          const res = rotateSunPillar(this.sunState, i as 0 | 1 | 2);
          this.sunState = res.nextState;
          dino.gestureAt('twist', p.wx, p.wz);
          audioSystem.playCrystalChime(this.sunState.pillarAngles[i] === this.sunState.targetAngles[i] ? 1.35 : 0.9);
          this.particles.emitBurst(p.wx, 2.1, p.wz, 0xfacc15, 10, 3.5);
          if (res.bridgeJustExtended) {
            audioSystem.playPuzzleUnlock();
            this.callbacks.onScreenShake(0.28);
            this.callbacks.onFloatingText(SUN_CENTER.x, 2.5, 0, '¡PUENTE SOLAR ACTIVADO!', '#facc15');
          }
          return true;
        }
      }
      const inside = dino.z < SOLAR_GATE.z && !this.sunState.vaultOpen && this.sunState.gongTimer <= 0;
      if (inside || Math.hypot(dino.x - this.sunGongPos.x, dino.z - this.sunGongPos.z) <= 3.0) {
        this.sunState = ringSunGong(this.sunState);
        this.sunGongWave = 0.8;
        if (inside) dino.triggerRoarAnim();
        else dino.gestureAt('strike', this.sunGongPos.x, this.sunGongPos.z);
        audioSystem.playPuzzleUnlock();
        this.callbacks.onScreenShake(0.32);
        this.callbacks.onFloatingText(dino.x, 2.6, dino.z, '¡REJA ABIERTA (6s)!', '#facc15');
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
      } else {
        this.callbacks.onFloatingText(cm.position.x, 2.6, cm.position.z, 'BLOQUEADO · CAMBIA DE LADO', '#fda4af');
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
      this.sunClouds.forEach((cloud, i) => {
        const a = (i / this.sunClouds.length) * Math.PI * 2;
        cloud.position.x = SUN_CENTER.x + Math.cos(a) * 23 + Math.sin(timeSec * 0.24 + i) * 0.7;
        cloud.position.y = -3.4 + Math.sin(timeSec * 0.62 + i) * 0.22;
      });
      this.sunGongWave = Math.max(0, this.sunGongWave - deltaSec);
      this.sunGongDisc.rotation.y = Math.sin(this.sunGongWave * 31) * this.sunGongWave ** 2 * 0.22;
      for (const [i, pillar] of this.sunPillars.entries()) {
        const target = this.sunState.pillarAngles[i] * Math.PI / 2;
        const diff = target - pillar.rotator.rotation.y;
        pillar.rotator.rotation.y += Math.atan2(Math.sin(diff), Math.cos(diff)) * turn;
        const aligned = this.sunState.pillarAngles[i] === this.sunState.targetAngles[i];
        pillar.beam.material.opacity += ((aligned ? 0.72 : 0) - pillar.beam.material.opacity) * turn;
      }
      if (this.sunState.bridgeExtended && !this.sunBridgeReady) {
        this.sunBridgeProgress = Math.min(1, this.sunBridgeProgress + deltaSec / 0.8);
        const travel = THREE.MathUtils.smoothstep(this.sunBridgeProgress, 0, 1);
        this.sunBridgeMesh.position.y = THREE.MathUtils.lerp(-2.8, -0.4, travel);
        if (this.sunBridgeProgress === 1) {
          this.sunBridgeReady = true;
          this.sunBridgeSeal.visible = false;
          this.physics.removeStaticCollider('sun_bridge_block');
        }
      }

      const sphereT = this.physics.getNamedBoulderTransform('sun_sphere');
      if (sphereT) {
        this.sunSphereMesh.position.set(sphereT.x, sphereT.y, sphereT.z);
        this.sunSphereMesh.quaternion.set(sphereT.qx, sphereT.qy, sphereT.qz, sphereT.qw);
        for (const d of dinos) {
          const dist = Math.hypot(sphereT.x - d.x, sphereT.z - d.z);
          if (!d.isMoving || dist > 1.55 || dist < 0.01) continue;
          const nx = (sphereT.x - d.x) / dist;
          const nz = (sphereT.z - d.z) / dist;
          if (nx * d.facingX + nz * d.facingZ >= 0.45) {
            this.physics.pushRealmOrb('sun_sphere', nx, nz, d.isCharging, deltaSec);
          }
        }
      }

      const onAltar =
        !!sphereT &&
        Math.hypot(sphereT.x - this.sunAltarPos.x, sphereT.z - this.sunAltarPos.z) <= 2.05;
      const innerHeld = dinos.some(
        (d) => Math.hypot(d.x - this.sunSwitchPos.x, d.z - this.sunSwitchPos.z) <= 1.9,
      );
      this.sunAltarMat.color.setHex(onAltar ? 0x4ade80 : 0xb17436);
      this.sunSwitchMat.color.setHex(innerHeld ? 0x4ade80 : 0x28776f);

      const tickRes = tickSunTemple(this.sunState, deltaSec, onAltar, innerHeld);
      this.sunState = tickRes.nextState;

      const cx = SUN_CENTER.x;
      const occupied = dinos.some((dino) => occupiesSolarGate(cx, dino, 0.66)) ||
        (sphereT !== null && occupiesSolarGate(cx, sphereT, SOLAR_ORB_RADIUS + 0.12));
      const height = SOLAR_GATE.height;
      // Only release the passage when it is visibly tall enough, and never close on an occupant.
      const clearance = advanceSolarGate(
        this.sunPortcullisMesh.position.y - height / 2,
        this.sunState.gongTimer > 0 || this.sunState.vaultOpen,
        occupied, deltaSec,
      );
      this.sunPortcullisMesh.position.y = height / 2 + clearance;
      if (solarGatePassable(clearance) && !this.sunPortcullisOpen) {
        this.sunPortcullisOpen = true;
        this.physics.removeStaticCollider('sun_portcullis');
      } else if (!solarGatePassable(clearance) && !occupied && this.sunPortcullisOpen) {
        this.sunPortcullisOpen = false;
        this.physics.addRemovableStaticBox('sun_portcullis', cx, SOLAR_GATE.z,
          SOLAR_GATE.halfWidth, SOLAR_GATE.halfDepth, height);
      }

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
          { label: `Orbes en su color (${Number(this.magmaState.orbAOnPad) + Number(this.magmaState.orbBOnPad)}/2)`, done: this.magmaState.vaultOpen },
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
          { label: `Iguala las flechas del suelo (${aligned}/3)`, done: this.sunBridgeReady },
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
          { label: `Cian → Oro → Verde (${this.crystalState.enteredSequence.length}/3)`, done: this.crystalState.iceWallShattered },
          { label: `Cubos en aros (${this.frostCubeMeshes.filter(m => this.onFrostGoal(m)).length}/2)`, done: this.crystalState.vaultOpen },
        ],
      };
    }
    return null;
  }

  private onFrostGoal(mesh: THREE.Mesh): boolean {
    return FROST_GRID_GOALS.some(cell => {
      const goal = frostTarget(cell);
      return goal.x === mesh.position.x && goal.z === mesh.position.z;
    });
  }

  getProjectedLabels(): ProjectedLabel[] {
    const out: ProjectedLabel[] = [];
    const reset = this.getOrbReset();
    if (reset) {
      out.push({ id: 'orb_reset', wx: reset.x, wy: 1.2, wz: reset.z,
        text: reset === SUN_RESET ? 'REINICIAR ESFERA (E)' : 'REINICIAR ORBES (E)', color: '#fda4af' });
    }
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
      if (!this.magmaState.stage1Complete) {
        out.push({ id: 'm_forge', wx: this.magmaForgePos.x, wy: 1.9, wz: this.magmaForgePos.z, text: 'BRASA MAGMA (E)', color: '#fb923c' });
      }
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
      if (this.magmaState.stage1Complete && !this.magmaState.vaultOpen) {
        if (!this.magmaChuteGateOpen) out.push({ id: 'm_sw', wx: this.magmaSwitchPos.x, wy: 1.4, wz: this.magmaSwitchPos.z, text: 'PISA PARA ABRIR', color: '#a5f3fc' });
        for (const [pad, done, name, color] of [
          [this.magmaPadA, this.magmaState.orbAOnPad, 'ÁMBAR', '#ffb545'],
          [this.magmaPadB, this.magmaState.orbBOnPad, 'AZUL', '#6dcfff'],
        ] as const) {
          out.push({ id: name, wx: pad.x, wy: 1.8, wz: pad.z, text: done ? '✓ ' + name : name, color: done ? '#4ade80' : color });
        }
      }
    } else if (this.activeRealm === 'SUN_TEMPLE') {
      out.push({ id: 's_ret', wx: this.sunReturnPos.x, wy: 3.6, wz: this.sunReturnPos.z, text: 'VOLVER AL VALLE (E)', color: '#fef08a' });
      this.sunPillars.forEach((p, i) => {
        const ok = this.sunState.pillarAngles[i] === this.sunState.targetAngles[i];
        const arrow = ['↓', '→', '↑', '←'][this.sunState.targetAngles[i]];
        out.push({
          id: `s_pil_${i}`,
          wx: p.wx,
          wy: 2.7,
          wz: p.wz,
          text: ok ? '✓ ALINEADO' : `OBJETIVO ${arrow} · ROTAR (E)`,
          color: ok ? '#4ade80' : '#fef08a',
        });
      });
      if (!this.sunState.vaultOpen && this.sunState.gongTimer <= 0) {
        out.push({ id: 's_exit', wx: SUN_CENTER.x, wy: 2.8, wz: SOLAR_GATE.z - 2, text: 'DESDE DENTRO · RUGE (E)', color: '#facc15' });
      }
      out.push({ id: 's_gong', wx: this.sunGongPos.x, wy: 2.8, wz: this.sunGongPos.z, text: 'GONG SOLAR (E)', color: '#facc15' });
      out.push({ id: 's_alt', wx: this.sunAltarPos.x, wy: 1.5, wz: this.sunAltarPos.z, text: 'ALTAR ESFERA', color: '#fdba74' });
      out.push({ id: 's_sw', wx: this.sunSwitchPos.x, wy: 1.5, wz: this.sunSwitchPos.z, text: 'PLACA EQUIPO', color: '#a5f3fc' });
    } else if (this.activeRealm === 'CRYSTAL_CAVERN') {
      out.push({ id: 'c_ret', wx: this.crystalReturnPos.x, wy: 3.6, wz: this.crystalReturnPos.z, text: 'VOLVER AL VALLE (E)', color: '#67e8f9' });
      const names = ['CIAN (E)', 'VERDE (E)', 'DORADO (E)', 'VIOLETA (E)'];
      if (!this.crystalState.iceWallShattered) {
        const next = this.crystalState.targetSequence[this.crystalState.enteredSequence.length];
        for (const n of this.crystalNodes) {
          const active = n.idx === next;
          out.push({ id: `c_n_${n.idx}`, wx: n.wx, wy: 2.9, wz: n.wz, text: (active ? '♪ ' : '') + names[n.idx], color: active ? '#fef08a' : '#e0f2fe' });
        }
        return out;
      }
      if (this.crystalState.vaultOpen) return out;
      out.push({ id: 'c_rst', wx: this.frostResetPos.x, wy: 2.3, wz: this.frostResetPos.z, text: 'REINICIAR CUBOS (E)', color: '#fda4af' });
      this.frostCubeMeshes.forEach((m, i) => {
        const onGoal = this.onFrostGoal(m);
        out.push({
          id: `c_cube_${i}`,
          wx: m.position.x,
          wy: 2.4,
          wz: m.position.z,
          text: onGoal ? '✓ EN EL ARO' : 'EMPUJA DESDE UN LADO (E)',
          color: onGoal ? '#4ade80' : '#67e8f9',
        });
      });
    }
    return out;
  }
}
