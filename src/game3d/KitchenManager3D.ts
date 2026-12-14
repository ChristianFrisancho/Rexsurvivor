import * as THREE from 'three';
import { chooseHelperJob } from '../domain/miniDinoBrain';
import { GAME_CONFIG } from '../config/gameConfig';
import {
  advanceGrillState,
  applyAssemblyItem,
  canAcceptAssemblyItem,
  createEmptyAssemblySlots,
  createEmptyGrillState,
  getAssemblyResult,
  getChopDuration,
  getLaserChargeForItem,
  instantCookGrill,
  startGrillCooking,
  type GrillState,
} from '../domain/recipeLogic';
import {
  coolLaserOverheat,
  createInitialLaserOverheatState,
  recordLaserTacoDelivery,
  tickLaserMeltdown,
  type LaserOverheatState,
} from '../domain/laserOverheatLogic';
import { logicalToWorld, worldToLogical } from '../domain/worldCoordinates';
import type { MeshFactory } from '../engine3d/MeshFactory';
import { StationMotion } from '../engine3d/StationMotion';
import { stationGesture } from '../engine3d/InteractionMotion';
import type { ParticlePool } from '../engine3d/ParticlePool';
import type { PhysicsWorld } from '../engine3d/PhysicsWorld';
import { audioSystem } from '../systems/AudioSystem';
import type {
  AssemblySlots,
  CarriedItem,
  IngredientType,
  Point2D,
  StationType,
} from '../types/gameTypes';
import type { DinoController3D } from './DinoController3D';

export interface AssemblySlotBadge {
  icon: string;
  filled: boolean;
}

export interface ProjectedLabel {
  id: string;
  wx: number;
  wy: number;
  wz: number;
  text: string;
  color: string;
  progress?: number;
  progressColor?: string;
  isThreatened?: boolean;
  isGoldReady?: boolean;
  isCryoMarker?: boolean;
  assemblyBadges?: AssemblySlotBadge[];
}

export interface Kitchen3DCallbacks {
  onFloatingText: (wx: number, wy: number, wz: number, text: string, color: string) => void;
  onScreenShake: (intensity?: number) => void;
  onBurnFire: (wx: number, wz: number) => void;
  onLaserReachedMax: () => void;
  onLaserMeltdown: () => void;
  onLaserOverheatStarted?: () => void;
  onLaserCooled?: () => void;
  onTacoDelivered?: (
    itemType: IngredientType,
    wx: number,
    wz: number,
  ) => { bonusCharge: number; label?: string; color?: string } | null;
}

interface Station3D {
  id: string;
  type: StationType;
  wx: number;
  wz: number;
  group: THREE.Group;
  ringHighlight: THREE.Mesh;
  dynamicPart?: THREE.Object3D;
  itemAnchor: THREE.Group;
  itemPreview?: THREE.Group;
  stock: number;
  maxStock: number;
  boardItem: CarriedItem | null;
  chopElapsed: number;
  chopDuration: number;
  motion: StationMotion;
  grill: GrillState;
  assembly: AssemblySlots;
  hasExtinguisher: boolean;
}

export interface GroundItem3D {
  dropOrigin?: THREE.Vector3;
  dropProgress: number;
  id: string;
  wx: number;
  wz: number;
  item: CarriedItem;
  mesh: THREE.Group;
  isDecoy?: boolean;
  beaconGroup?: THREE.Group;
}

export class KitchenManager3D {
  private readonly scene: THREE.Object3D;
  private readonly factory: MeshFactory;
  private readonly particles: ParticlePool;
  private readonly callbacks: Kitchen3DCallbacks;

  private readonly stations: Station3D[] = [];
  private readonly groundItems: GroundItem3D[] = [];
  private groundCounter = 0;
  private readonly laserCoreMaterialStates: {
    material: THREE.MeshStandardMaterial;
    color: THREE.Color;
    emissive: THREE.Color;
    emissiveIntensity: number;
  }[] = [];
  private laserOverheatState: LaserOverheatState = createInitialLaserOverheatState();
  private spicyOverheatEnabled = false;
  private overheatEffectTimer = 0;

  laserCharge = 0;
  tacosDelivered = 0;
  cookSpeedMultiplier = 1.0;
  private steamTimer = 0;

  constructor(
    scene: THREE.Scene,
    factory: MeshFactory,
    physics: PhysicsWorld,
    particles: ParticlePool,
    callbacks: Kitchen3DCallbacks,
    parentGroup?: THREE.Object3D,
  ) {
    this.scene = parentGroup ?? scene;
    this.factory = factory;
    this.particles = particles;
    this.callbacks = callbacks;

    this.createStations(physics);
    this.captureLaserCoreMaterials();
  }

  get spicyHeatLevel(): number {
    return this.laserOverheatState.spicyHeatLevel;
  }

  get isCriticalOverheat(): boolean {
    return this.laserOverheatState.isCriticalOverheat;
  }

  get meltdownRemaining(): number {
    return this.laserOverheatState.meltdownRemaining;
  }

  setSpicyOverheatEnabled(enabled: boolean): void {
    this.spicyOverheatEnabled = enabled;
    if (!enabled) {
      this.laserOverheatState = createInitialLaserOverheatState();
      this.restoreLaserCoreMaterials();
    }
  }

  getMeatStock(): number {
    return this.getStationByType('CRATE_MEAT')?.stock ?? 0;
  }

  getChiliStock(): number {
    return this.getStationByType('CRATE_CHILI')?.stock ?? 0;
  }

  getCrateLogicalPosition(type: 'MEAT' | 'CHILI'): Point2D {
    const s = this.getStationByType(
      type === 'MEAT' ? 'CRATE_MEAT' : 'CRATE_CHILI',
    );
    if (!s) return { x: 940, y: 650 };
    const logical = worldToLogical(s.wx, s.wz + 2.1);
    return logical;
  }

  depositToCrate(type: 'MEAT' | 'CHILI'): boolean {
    const s = this.getStationByType(
      type === 'MEAT' ? 'CRATE_MEAT' : 'CRATE_CHILI',
    );
    if (!s || s.stock >= s.maxStock) return false;
    s.stock += 1;
    s.motion.react();
    return true;
  }

  addBonusLaserCharge(amount: number): void {
    this.laserCharge = Math.min(100, this.laserCharge + amount);
    if (this.laserCharge >= 100) {
      this.callbacks.onLaserReachedMax();
    }
  }

  getHelperJob(helper: { wx: number; wz: number; carriedItem: CarriedItem | null }, claims: Set<string>) {
    return chooseHelperJob(this.stations, helper, claims, this.cookSpeedMultiplier);
  }

  getNearestAssemblySlots(wx: number, wz: number): AssemblySlots | null {
    let best: Station3D | null = null;
    let bestDist = Infinity;
    for (const s of this.stations) {
      if (s.type !== 'ASSEMBLY') continue;
      const d = Math.hypot(s.wx - wx, s.wz - wz);
      if (d < bestDist) {
        bestDist = d;
        best = s;
      }
    }
    return best ? { ...best.assembly } : null;
  }

  takeCookedMeatFromComal(id: string): CarriedItem | null {
    const s = this.stations.find(
      (st) => st.id === id && st.type === 'COMAL' && st.grill.phase === 'COOKED',
    );
    if (!s || !s.grill.item) return null;
    const item = { ...s.grill.item };
    s.grill = createEmptyGrillState();
    s.motion.react();
    this.syncStationPreview(s);
    return item;
  }

  takeChoppedChiliFromBoard(id: string): CarriedItem | null {
    const s = this.stations.find(
      (st) =>
        st.id === id &&
        st.type === 'CHOP_BOARD' &&
        st.boardItem?.type === 'CHILI' &&
        st.boardItem.state === 'CHOPPED',
    );
    if (!s?.boardItem) return null;
    const item = { ...s.boardItem };
    s.boardItem = null;
    s.chopElapsed = 0;
    s.motion.react();
    this.syncStationPreview(s);
    return item;
  }

  placeHelperIngredient(id: string, item: CarriedItem): boolean {
    const s = this.stations.find((st) => st.id === id && st.type === 'ASSEMBLY');
    if (!s || !canAcceptAssemblyItem(s.assembly, item)) return false;
    const updated = applyAssemblyItem(s.assembly, item);
    if (!updated) return false;
    s.assembly = updated;
    s.motion.react();
    this.syncStationPreview(s);
    return true;
  }

  instantCookComalesInCone(
    wx: number,
    wz: number,
    dirX: number,
    dirZ: number,
    rangeMeters: number,
  ): boolean {
    let hit = false;
    for (const s of this.stations) {
      if (s.type !== 'COMAL') continue;
      const dx = s.wx - wx;
      const dz = s.wz - wz;
      const dist = Math.hypot(dx, dz);
      if (dist <= rangeMeters) {
        const dot = dist > 0 ? (dx / dist) * dirX + (dz / dist) * dirZ : 1;
        if (dot >= 0.35) {
          hit = true;
          if (s.grill.phase === 'COOKING') {
            s.grill = instantCookGrill(s.grill);
            this.syncStationPreview(s);
            audioSystem.playSizzle();
            this.particles.emitBurst(s.wx, 1.3, s.wz, 0xfacc15, 14, 3.5);
            this.callbacks.onFloatingText(
              s.wx,
              2.2,
              s.wz,
              '¡COCCIÓN INSTANTÁNEA!',
              '#facc15',
            );
          }
        }
      }
    }
    return hit;
  }

  applyFlameToFoodInCone(
    source: DinoController3D,
    dinos: DinoController3D[],
    rangeMeters: number,
  ): DinoController3D[] {
    const meatCarriers: DinoController3D[] = [];
    const isInCone = (wx: number, wz: number): boolean => {
      const dx = wx - source.x;
      const dz = wz - source.z;
      const dist = Math.hypot(dx, dz);
      if (dist > rangeMeters) return false;
      const dot =
        dist > 0 ? (dx / dist) * source.facingX + (dz / dist) * source.facingZ : 1;
      return dot >= 0.35;
    };

    for (const dino of dinos) {
      const item = dino.carriedItem;
      if (!item || (dino !== source && !isInCone(dino.x, dino.z))) continue;
      if (item.type === 'MEAT') {
        meatCarriers.push(dino);
        if (item.state === 'RAW' || item.state === 'CHOPPED') {
          dino.setCarriedItem({ ...item, state: 'COOKED' });
        }
      } else if (item.type === 'TACO_CLASSIC' || item.type === 'TACO_SPICY') {
        dino.setCarriedItem({ ...item, state: 'BURNED' });
      }
    }

    for (const item of this.groundItems) {
      if (!isInCone(item.wx, item.wz)) continue;
      if (
        item.item.type === 'MEAT' &&
        (item.item.state === 'RAW' || item.item.state === 'CHOPPED')
      ) {
        this.replaceGroundItem(item, { ...item.item, state: 'COOKED' });
      } else if (item.item.type === 'TACO_CLASSIC' || item.item.type === 'TACO_SPICY') {
        this.replaceGroundItem(item, { ...item.item, state: 'BURNED' });
      }
    }

    for (const station of this.stations) {
      if (!isInCone(station.wx, station.wz)) continue;
      if (
        station.type === 'CHOP_BOARD' &&
        station.boardItem?.type === 'MEAT' &&
        (station.boardItem.state === 'RAW' || station.boardItem.state === 'CHOPPED')
      ) {
        station.boardItem = { ...station.boardItem, state: 'COOKED' };
        station.chopElapsed = 0;
        this.syncStationPreview(station);
      } else if (
        station.type === 'ASSEMBLY' &&
        !station.assembly.isBurned &&
        (station.assembly.hasTortilla ||
          station.assembly.hasCookedMeat ||
          station.assembly.choppedChilies > 0)
      ) {
        station.assembly = { ...station.assembly, isBurned: true };
        this.syncStationPreview(station);
      }
    }
    return meatCarriers;
  }

  findPterodactylLootTarget(): {
    kind: 'ASSEMBLY_TACO' | 'GROUND_ITEM' | 'CRATE';
    id: string;
    wx: number;
    wz: number;
  } | null {
    for (const s of this.stations) {
      if (s.type === 'ASSEMBLY' && getAssemblyResult(s.assembly)) {
        return { kind: 'ASSEMBLY_TACO', id: s.id, wx: s.wx, wz: s.wz };
      }
    }
    const ground = this.groundItems.find(
      (g) => g.item.type !== 'EXTINGUISHER' && g.item.type !== 'CRYO_S3_CUBE',
    );
    if (ground) {
      return { kind: 'GROUND_ITEM', id: ground.id, wx: ground.wx, wz: ground.wz };
    }
    const meat = this.getStationByType('CRATE_MEAT');
    if (meat && meat.stock > 0) {
      return { kind: 'CRATE', id: meat.id, wx: meat.wx, wz: meat.wz };
    }
    const chili = this.getStationByType('CRATE_CHILI');
    if (chili && chili.stock > 0) {
      return { kind: 'CRATE', id: chili.id, wx: chili.wx, wz: chili.wz };
    }
    return null;
  }

  stealLootAtTarget(target: {
    kind: 'ASSEMBLY_TACO' | 'GROUND_ITEM' | 'CRATE';
    id: string;
  }): CarriedItem | null {
    if (target.kind === 'ASSEMBLY_TACO') {
      const s = this.stations.find((st) => st.id === target.id);
      if (!s) return null;
      const res = getAssemblyResult(s.assembly);
      if (!res) return null;
      s.assembly = createEmptyAssemblySlots();
      this.syncStationPreview(s);
      return { type: res, state: 'READY' };
    }
    if (target.kind === 'GROUND_ITEM') {
      const idx = this.groundItems.findIndex((g) => g.id === target.id);
      if (idx === -1) return null;
      const [removed] = this.groundItems.splice(idx, 1);
      this.scene.remove(removed.mesh);
      if (removed.beaconGroup) {
        this.scene.remove(removed.beaconGroup);
      }
      return removed.item;
    }
    const crate = this.stations.find((st) => st.id === target.id);
    if (!crate || crate.stock <= 0) return null;
    crate.stock -= 1;
    return {
      type: crate.type === 'CRATE_MEAT' ? 'MEAT' : 'CHILI',
      state: 'RAW',
    };
  }

  private createCryoBeaconMesh(): THREE.Group {
    const beacon = new THREE.Group();
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.78, 9.5, 14, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    beam.position.y = 4.75;

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.92, 1.32, 28),
      new THREE.MeshBasicMaterial({
        color: 0x67e8f9,
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.05;

    const orbitGroup = new THREE.Group();
    orbitGroup.position.y = 1.35;
    const shardMat = new THREE.MeshBasicMaterial({ color: 0xa5f3fc });
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), shardMat);
      shard.position.set(Math.cos(a) * 0.92, 0, Math.sin(a) * 0.92);
      orbitGroup.add(shard);
    }

    beacon.userData.ring = ring;
    beacon.userData.orbitGroup = orbitGroup;
    beacon.add(beam, ring, orbitGroup);
    return beacon;
  }

  spawnCryoBucket(wx: number, wz: number, isDecoy: boolean): GroundItem3D {
    const id = `ground_${++this.groundCounter}`;
    const item: CarriedItem = { type: 'CRYO_S3_CUBE', state: 'READY' };
    const mesh = this.factory.createItemMesh(item);
    mesh.position.set(wx, 0.36, wz);
    mesh.scale.setScalar(1.45);
    this.scene.add(mesh);

    const beaconGroup = this.createCryoBeaconMesh();
    beaconGroup.position.set(wx, 0, wz);
    this.scene.add(beaconGroup);

    const entry: GroundItem3D = {
      id,
      wx,
      wz,
      item,
      mesh,
      dropProgress: 0,
      isDecoy,
      beaconGroup,
    };
    this.groundItems.push(entry);
    return entry;
  }

  clearCryoDecoys(): void {
    for (let i = this.groundItems.length - 1; i >= 0; i--) {
      const g = this.groundItems[i];
      if (!g.isDecoy) continue;
      this.scene.remove(g.mesh);
      if (g.beaconGroup) {
        this.scene.remove(g.beaconGroup);
      }
      this.groundItems.splice(i, 1);
    }
  }

  clearCryoHuntItems(): void {
    for (let i = this.groundItems.length - 1; i >= 0; i--) {
      const g = this.groundItems[i];
      if (g.item.type !== 'CRYO_S3_CUBE') continue;
      this.scene.remove(g.mesh);
      if (g.beaconGroup) {
        this.scene.remove(g.beaconGroup);
      }
      this.groundItems.splice(i, 1);
    }
  }

  getCryoMarkerPositions(): { id: string; wx: number; wz: number }[] {
    return this.groundItems
      .filter((g) => g.item.type === 'CRYO_S3_CUBE')
      .map((g) => ({ id: g.id, wx: g.wx, wz: g.wz }));
  }

  spawnGroundItem(wx: number, wz: number, item: CarriedItem): GroundItem3D {
    const id = `ground_${++this.groundCounter}`;
    const mesh = this.factory.createItemMesh(item);
    mesh.position.set(wx, 0.32, wz);
    mesh.scale.setScalar(item.type === 'CRYO_S3_CUBE' ? 1.45 : 1.25);
    this.scene.add(mesh);

    let beaconGroup: THREE.Group | undefined;
    if (item.type === 'CRYO_S3_CUBE') {
      beaconGroup = this.createCryoBeaconMesh();
      beaconGroup.position.set(wx, 0, wz);
      this.scene.add(beaconGroup);
    }

    const entry: GroundItem3D = {
      id,
      wx,
      wz,
      item,
      mesh,
      dropProgress: 0,
      beaconGroup,
    };
    this.groundItems.push(entry);
    return entry;
  }

  update(deltaSec: number, timeSec: number, activeDinos: DinoController3D[]): void {
    const core = this.getStationByType('LASER_CORE');
    if (core?.dynamicPart) {
      core.dynamicPart.rotation.y += deltaSec * (1.2 + (this.laserCharge / 100) * 4.5);
      core.dynamicPart.position.y = 1.68 + Math.sin(timeSec * 3.0) * 0.14;
    }

    for (const g of this.groundItems) {
      const phase = timeSec * 3.2 + g.wx + g.wz * 0.7;
      const y = 0.28 + Math.sin(phase) * 0.08;
      g.mesh.position.set(g.wx, y, g.wz);
      g.mesh.rotation.z = Math.cos(phase) * 0.055;
      if (g.dropOrigin) {
        g.dropProgress = Math.min(1, g.dropProgress + deltaSec / 0.32);
        const t = g.dropProgress;
        const travel = t * t * (3 - 2 * t);
        g.mesh.position.lerp(g.dropOrigin, 1 - travel);
        const arc = Math.sin(Math.PI * t) ** 2;
        g.mesh.position.y += arc * 0.48;
        g.mesh.rotation.z = g.mesh.rotation.z * travel + arc * (1 - 2 * t) * 0.72;
        if (g.dropProgress === 1) g.dropOrigin = undefined;
      }
      g.mesh.rotation.y += deltaSec * (g.item.type === 'CRYO_S3_CUBE' ? 1.9 : 1.4);

      const snowflake = g.mesh.userData?.snowflakeGroup as THREE.Object3D | undefined;
      if (snowflake) {
        snowflake.rotation.y += deltaSec * 3.8;
        snowflake.position.y = 0.8 + Math.sin(timeSec * 5.0 + g.wx) * 0.045;
      }
      if (g.beaconGroup) {
        const orbit = g.beaconGroup.userData.orbitGroup as THREE.Object3D | undefined;
        const ring = g.beaconGroup.userData.ring as THREE.Mesh | undefined;
        if (orbit) orbit.rotation.y -= deltaSec * 2.4;
        if (ring) {
          const s = 0.92 + Math.sin(timeSec * 5.5 + g.wz) * 0.14;
          ring.scale.setScalar(s);
        }
      }
    }

    // Highlight nearest station per player dino
    const targetedIds = new Set<string>();
    for (const d of activeDinos) {
      const nearest = this.findNearestStation(d.x, d.z, 3.6);
      if (nearest) targetedIds.add(nearest.id);
    }
    for (const s of this.stations) {
      s.ringHighlight.visible = targetedIds.has(s.id);
      if (s.motion.update(deltaSec, s.itemPreview)) {
        audioSystem.playChop();
        const color = s.boardItem?.type === 'CHILI' ? 0x65a30d : 0xeb8062;
        this.particles.emitBurst(s.wx, 1.2, s.wz, color, 3, 1.8);
      }
    }

    // Tick comales + emit live grill steam / cryo frost sparkles
    this.steamTimer -= deltaSec;
    const emitSteam = this.steamTimer <= 0;
    if (emitSteam) {
      this.steamTimer = 0.24;
      for (const g of this.groundItems) {
        if (g.item.type === 'CRYO_S3_CUBE') {
          this.particles.emitBurst(g.wx, 0.95, g.wz, 0xa5f3fc, 2, 1.5, 2.6, 0.45, 0.65);
        }
      }
    }

    for (const s of this.stations) {
      if (s.type === 'COMAL' && s.grill.phase !== 'EMPTY') {
        const res = advanceGrillState(s.grill, deltaSec * this.cookSpeedMultiplier);
        s.grill = res.nextState;
        if (emitSteam) {
          if (s.grill.phase === 'COOKING') {
            this.particles.emitBurst(s.wx, 1.25, s.wz, 0xf8fafc, 1, 1.2, 1.8, 0.55, 0.75);
          } else if (s.grill.phase === 'COOKED') {
            this.particles.emitBurst(s.wx, 1.28, s.wz, 0xfef08a, 1, 1.6, 2.2, 0.5, 0.85);
          } else if (s.grill.phase === 'BURNED') {
            this.particles.emitBurst(s.wx, 1.28, s.wz, 0x334155, 2, 1.8, 2.6, 0.65, 1.0);
          }
        }
        if (res.justCooked) {
          audioSystem.playSizzle();
          this.particles.emitBurst(s.wx, 1.3, s.wz, 0x4ade80, 10, 2.5);
        }
        if (res.shouldIgniteFire) {
          this.callbacks.onBurnFire(s.wx, s.wz + 1.5);
          this.callbacks.onFloatingText(s.wx, 2.2, s.wz, '¡COMIDA QUEMADA!', '#ef4444');
        }
        if (res.justCooked || res.justBurned) this.syncStationPreview(s);
      }
    }
  }

  updateLaserOverheat(deltaSec: number, timeSec: number): void {
    if (!this.spicyOverheatEnabled || !this.isCriticalOverheat) {
      return;
    }

    const result = tickLaserMeltdown(this.laserOverheatState, deltaSec);
    this.laserOverheatState = result.state;
    this.pulseLaserCoreMaterials(timeSec);

    this.overheatEffectTimer -= deltaSec;
    if (this.overheatEffectTimer <= 0) {
      this.overheatEffectTimer = 0.16;
      this.particles.emitBurst(0, 2.0, 0, 0xef4444, 3, 2.6, 0.8, 0.42, 0.55);
      this.particles.emitBurst(0, 2.1, 0, 0x475569, 2, 1.2, 0.6, 0.7, 0.7);
    }

    if (result.exploded) {
      this.callbacks.onLaserMeltdown();
    }
  }

  private startStroke(board: Station3D, dino: DinoController3D): void {
    if (!board.boardItem) return;
    board.motion.chop(board.boardItem.type, dino.x, dino.z);
    dino.triggerChopAnim(board.boardItem, board.wx, board.wz);
  }

  processContinuousChop(dino: DinoController3D, deltaSec: number): void {
    if (dino.carriedItem !== null) return;
    const board = this.findNearestStation(dino.x, dino.z, 3.5, 'CHOP_BOARD');
    if (!board || !board.boardItem || board.boardItem.state !== 'RAW') return;

    const dur = getChopDuration(board.boardItem, dino.dinoClass);
    if (!dur) return;
    board.chopDuration = dur;
    board.chopElapsed += deltaSec;
    if (!board.motion.cutting) this.startStroke(board, dino);
    if (board.chopElapsed >= board.chopDuration) {
      board.boardItem = { type: board.boardItem.type, state: 'CHOPPED' };
      board.chopElapsed = 0;
      this.particles.emitBurst(board.wx, 1.3, board.wz, 0x4ade80, 10, 3.2);
      this.callbacks.onFloatingText(board.wx, 2.0, board.wz, '¡LISTO!', '#4ade80');
      this.syncStationPreview(board);
    }
  }

  interact(dino: DinoController3D): boolean {
    const decoyIdx = this.groundItems.findIndex(
      (g) => g.isDecoy && Math.hypot(dino.x - g.wx, dino.z - g.wz) <= 2.75,
    );
    if (decoyIdx !== -1) {
      const [decoy] = this.groundItems.splice(decoyIdx, 1);
      this.scene.remove(decoy.mesh);
      if (decoy.beaconGroup) {
        this.scene.remove(decoy.beaconGroup);
      }
      dino.gestureAt('scoop', decoy.wx, decoy.wz);
      audioSystem.playCrystalChime(0.62);
      this.particles.emitBurst(decoy.wx, 0.9, decoy.wz, 0x67e8f9, 26, 6.0);
      this.callbacks.onFloatingText(
        decoy.wx,
        2.4,
        decoy.wz,
        '❄️ ¡SEÑUELO FALSO! BUSCA OTRO BUCKET S3',
        '#fca5a5',
      );
      return true;
    }

    if (!dino.carriedItem) {
      const idx = this.groundItems.findIndex(
        (g) => !g.isDecoy && Math.hypot(dino.x - g.wx, dino.z - g.wz) <= 2.6,
      );
      if (idx !== -1) {
        const [picked] = this.groundItems.splice(idx, 1);
        this.scene.remove(picked.mesh);
        if (picked.beaconGroup) {
          this.scene.remove(picked.beaconGroup);
        }
        dino.setCarriedItem(picked.item);
        const { x, y, z } = picked.mesh.position;
        dino.collectFrom(x, y, z);
        if (picked.item.type === 'CRYO_S3_CUBE') {
          this.clearCryoDecoys();
          audioSystem.playRelicPickup();
          this.particles.emitBurst(picked.wx, 1.0, picked.wz, 0x67e8f9, 28, 6.2);
          this.callbacks.onFloatingText(
            picked.wx,
            2.6,
            picked.wz,
            '❄️ ¡BUCKET S3 REAL! ¡CORRE AL LÁSER!',
            '#67e8f9',
          );
        }
        return true;
      }
    }

    const station = this.findNearestStation(dino.x, dino.z, 3.6);
    if (!station) {
      if (dino.carriedItem && dino.carriedItem.type !== 'EXTINGUISHER') {
        const dropped = this.spawnGroundItem(
          dino.x + dino.facingX * 1.1,
          dino.z + dino.facingZ * 1.1,
          dino.carriedItem,
        );
        dropped.dropOrigin = dino.rig.carryAnchor.getWorldPosition(new THREE.Vector3());
        dino.gestureAt('toss', dropped.wx, dropped.wz);
        dino.setCarriedItem(null);
        return true;
      }
      return false;
    }

    if (!this.interactWithStation(dino, station)) return false;
    station.motion.react();
    if (dino.carriedItem) {
      dino.collectFrom(station.wx, station.itemAnchor.position.y, station.wz);
    } else if (station.type !== 'CHOP_BOARD') {
      dino.gestureAt(stationGesture(station.type), station.wx, station.wz);
    }
    return true;
  }

  private interactWithStation(dino: DinoController3D, s: Station3D): boolean {
    switch (s.type) {
      case 'CRATE_TORTILLA':
        if (!dino.carriedItem) {
          dino.setCarriedItem({ type: 'TORTILLA', state: 'RAW' });
          return true;
        }
        return false;

      case 'CRATE_MEAT':
        if (dino.carriedItem?.type === 'MEAT' && dino.carriedItem.state === 'RAW') {
          if (s.stock < s.maxStock) {
            s.stock += 1;
            dino.setCarriedItem(null);
            return true;
          }
          return false;
        }
        if (!dino.carriedItem) {
          if (s.stock > 0) {
            s.stock -= 1;
            dino.setCarriedItem({ type: 'MEAT', state: 'RAW' });
            return true;
          }
          this.callbacks.onFloatingText(s.wx, 2.2, s.wz, '¡CARNE AGOTADA!', '#f87171');
          return false;
        }
        return false;

      case 'CRATE_CHILI':
        if (dino.carriedItem?.type === 'CHILI' && dino.carriedItem.state === 'RAW') {
          if (s.stock < s.maxStock) {
            s.stock += 1;
            dino.setCarriedItem(null);
            return true;
          }
          return false;
        }
        if (!dino.carriedItem) {
          if (s.stock > 0) {
            s.stock -= 1;
            dino.setCarriedItem({ type: 'CHILI', state: 'RAW' });
            return true;
          }
          this.callbacks.onFloatingText(s.wx, 2.2, s.wz, '¡CHILE AGOTADO!', '#f87171');
          return false;
        }
        return false;

      case 'CHOP_BOARD':
        if (!s.boardItem && dino.carriedItem) {
          const dur = getChopDuration(dino.carriedItem, dino.dinoClass);
          if (dur !== null) {
            s.boardItem = dino.carriedItem;
            s.chopElapsed = 0;
            s.chopDuration = dur;
            dino.setCarriedItem(null);
            this.startStroke(s, dino);
            this.syncStationPreview(s);
            return true;
          }
          return false;
        }
        if (s.boardItem && !dino.carriedItem) {
          if (s.boardItem.state === 'CHOPPED' || s.boardItem.state === 'COOKED') {
            dino.setCarriedItem(s.boardItem);
            s.boardItem = null;
            s.chopElapsed = 0;
            this.syncStationPreview(s);
            return true;
          }
          const dur = getChopDuration(s.boardItem, dino.dinoClass);
          if (dur) {
            s.chopDuration = dur;
            s.chopElapsed += 0.4;
            this.startStroke(s, dino);
            if (s.chopElapsed >= s.chopDuration) {
              s.boardItem = { type: s.boardItem.type, state: 'CHOPPED' };
              s.chopElapsed = 0;
              this.callbacks.onFloatingText(s.wx, 2.0, s.wz, '¡LISTO!', '#4ade80');
            }
            this.syncStationPreview(s);
            return true;
          }
        }
        return false;

      case 'COMAL':
        if (s.grill.phase === 'EMPTY' && dino.carriedItem) {
          const next = startGrillCooking(dino.carriedItem);
          if (next) {
            s.grill = next;
            dino.setCarriedItem(null);
            audioSystem.playSizzle();
            this.syncStationPreview(s);
            return true;
          }
          return false;
        }
        if (
          (s.grill.phase === 'COOKED' || s.grill.phase === 'BURNED') &&
          !dino.carriedItem &&
          s.grill.item
        ) {
          dino.setCarriedItem(s.grill.item);
          s.grill = createEmptyGrillState();
          this.syncStationPreview(s);
          return true;
        }
        return false;

      case 'ASSEMBLY':
        if (s.assembly.isBurned) {
          if (!dino.carriedItem) {
            const taco = getAssemblyResult({ ...s.assembly, isBurned: false });
            dino.setCarriedItem({
              type: taco ?? 'TACO_CLASSIC',
              state: 'BURNED',
            });
            s.assembly = createEmptyAssemblySlots();
            this.syncStationPreview(s);
            return true;
          }
          return false;
        }
        if (dino.carriedItem && canAcceptAssemblyItem(s.assembly, dino.carriedItem)) {
          const updated = applyAssemblyItem(s.assembly, dino.carriedItem);
          if (updated) {
            s.assembly = updated;
            dino.setCarriedItem(null);
            this.syncStationPreview(s);
            return true;
          }
        }
        if (!dino.carriedItem) {
          const taco = getAssemblyResult(s.assembly);
          if (taco) {
            dino.setCarriedItem({ type: taco, state: 'READY' });
            s.assembly = createEmptyAssemblySlots();
            this.syncStationPreview(s);
            return true;
          }
        }
        return false;

      case 'TRASH':
        if (dino.carriedItem && dino.carriedItem.type !== 'EXTINGUISHER') {
          dino.setCarriedItem(null);
          this.callbacks.onFloatingText(s.wx, 1.9, s.wz, 'DESECHADO', '#cbd5e1');
          return true;
        }
        return false;

      case 'EXTINGUISHER_STAND':
        if (!dino.carriedItem && s.hasExtinguisher) {
          s.hasExtinguisher = false;
          if (s.dynamicPart) s.dynamicPart.visible = false;
          dino.setCarriedItem({ type: 'EXTINGUISHER', state: 'READY' });
          return true;
        }
        if (dino.carriedItem?.type === 'EXTINGUISHER' && !s.hasExtinguisher) {
          s.hasExtinguisher = true;
          if (s.dynamicPart) s.dynamicPart.visible = true;
          dino.setCarriedItem(null);
          return true;
        }
        return false;

      case 'LASER_CORE': {
        const carriedType = dino.carriedItem?.type;
        if (carriedType === 'CRYO_S3_CUBE') {
          dino.setCarriedItem(null);
          this.laserOverheatState = coolLaserOverheat();
          this.overheatEffectTimer = 0;
          this.restoreLaserCoreMaterials();
          this.clearCryoHuntItems();
          audioSystem.playCrystalChime(1.45);
          audioSystem.playTacoDeliver();
          this.particles.emitBurst(s.wx, 1.8, s.wz, 0x67e8f9, 44, 7.2);
          this.callbacks.onScreenShake(0.26);
          this.callbacks.onFloatingText(
            s.wx,
            3.0,
            s.wz,
            '❄️ ¡LÁSER ENFRIADO! (AWS S3)',
            '#67e8f9',
          );
          this.callbacks.onLaserCooled?.();
          return true;
        }

        if (
          this.isCriticalOverheat &&
          (carriedType === 'TACO_CLASSIC' || carriedType === 'TACO_SPICY')
        ) {
          this.callbacks.onFloatingText(s.wx, 2.6, s.wz, '¡ENFRÍA EL LÁSER PRIMERO!', '#f87171');
          return false;
        }

        const gain = getLaserChargeForItem(dino.carriedItem);
        if (gain <= 0) return false;
        const type = dino.carriedItem!.type;
        dino.setCarriedItem(null);
        const wasCritical = this.laserOverheatState.isCriticalOverheat;
        if (this.spicyOverheatEnabled) {
          this.laserOverheatState = recordLaserTacoDelivery(this.laserOverheatState, type);
        }
        const triggeredOverheat =
          !wasCritical && this.laserOverheatState.isCriticalOverheat;
        this.laserCharge = Math.min(100, this.laserCharge + gain);
        if (type === 'TACO_CLASSIC' || type === 'TACO_SPICY') {
          this.tacosDelivered += 1;
        }
        const extra = this.callbacks.onTacoDelivered?.(type, s.wx, s.wz);
        if (extra && extra.bonusCharge > 0) {
          this.laserCharge = Math.min(100, this.laserCharge + extra.bonusCharge);
          if (extra.label) {
            this.callbacks.onFloatingText(
              s.wx,
              3.75,
              s.wz,
              extra.label,
              extra.color ?? '#facc15',
            );
          }
        }
        audioSystem.playTacoDeliver();
        this.particles.emitBurst(s.wx, 1.8, s.wz, 0x38bdf8, 28, 6.5);
        this.callbacks.onScreenShake(0.28);
        this.callbacks.onFloatingText(
          s.wx,
          3.0,
          s.wz,
          `+${gain}% LÁSER`,
          type === 'GOLDEN_CHILI'
            ? '#facc15'
            : type === 'TACO_SPICY'
              ? '#fb923c'
              : '#38bdf8',
        );
        if (this.laserCharge >= 100) {
          this.callbacks.onLaserReachedMax();
        } else if (triggeredOverheat) {
          this.callbacks.onLaserOverheatStarted?.();
        }
        return true;
      }
    }
  }

  getProjectedLabels(): ProjectedLabel[] {
    const out: ProjectedLabel[] = [];
    for (const g of this.groundItems) {
      if (g.item.type === 'CRYO_S3_CUBE') {
        out.push({
          id: g.id,
          wx: g.wx,
          wy: 2.35,
          wz: g.wz,
          text: '❄️ BUCKET S3? (E)',
          color: '#67e8f9',
          isCryoMarker: true,
        });
      }
    }
    for (const s of this.stations) {
      if (s.type === 'CRATE_TORTILLA') {
        out.push({ id: s.id, wx: s.wx, wy: 1.9, wz: s.wz, text: 'TORTILLAS ∞', color: '#fef08a' });
      } else if (s.type === 'CRATE_MEAT') {
        out.push({
          id: s.id,
          wx: s.wx,
          wy: 1.9,
          wz: s.wz,
          text: `CARNE ${s.stock}/${s.maxStock}`,
          color: s.stock === 0 ? '#ef4444' : '#fecaca',
        });
      } else if (s.type === 'CRATE_CHILI') {
        out.push({
          id: s.id,
          wx: s.wx,
          wy: 1.9,
          wz: s.wz,
          text: `CHILE ${s.stock}/${s.maxStock}`,
          color: s.stock === 0 ? '#ef4444' : '#bef264',
        });
      } else if (s.type === 'CHOP_BOARD') {
        const progress =
          s.boardItem?.state === 'RAW' && s.chopElapsed > 0
            ? Math.min(1, s.chopElapsed / s.chopDuration)
            : undefined;
        out.push({
          id: s.id,
          wx: s.wx,
          wy: 1.9,
          wz: s.wz,
          text: s.boardItem?.state === 'CHOPPED' ? '¡PICADO!' : 'PICAR',
          color: s.boardItem?.state === 'CHOPPED' ? '#4ade80' : '#f8fafc',
          progress,
          progressColor: '#22c55e',
        });
      } else if (s.type === 'COMAL') {
        let progress: number | undefined;
        let progressColor = '#f97316';
        let text = 'COMAL';
        let color = '#fdba74';
        if (s.grill.phase === 'COOKING') {
          progress = s.grill.cookElapsed / Math.max(0.1, s.grill.cookDuration);
        } else if (s.grill.phase === 'COOKED') {
          progress = s.grill.burnGraceElapsed / GAME_CONFIG.timers.burnGraceSeconds;
          progressColor = '#ef4444';
          text = '¡SACA YA!';
          color = '#4ade80';
        } else if (s.grill.phase === 'BURNED') {
          text = 'QUEMADO';
          color = '#ef4444';
        }
        out.push({ id: s.id, wx: s.wx, wy: 1.9, wz: s.wz, text, color, progress, progressColor });
      } else if (s.type === 'ASSEMBLY') {
        const res = getAssemblyResult(s.assembly);
        const text = s.assembly.isBurned
          ? 'QUEMADO'
          : res
            ? res === 'TACO_SPICY'
              ? '🔥 +25% ¡LISTO!'
              : '🌮 +15% ¡LISTO!'
            : 'ENSAMBLE';
        out.push({
          id: s.id,
          wx: s.wx,
          wy: 1.95,
          wz: s.wz,
          text,
          color: s.assembly.isBurned ? '#ef4444' : res ? '#fef08a' : '#e2e8f0',
          isGoldReady: res !== null && !s.assembly.isBurned,
          assemblyBadges: [
            { icon: '🫓', filled: s.assembly.hasTortilla },
            { icon: '🥩', filled: s.assembly.hasCookedMeat },
            { icon: '🌶️', filled: s.assembly.choppedChilies >= 1 },
            { icon: '🌶️', filled: s.assembly.choppedChilies >= 2 },
          ],
        });
      } else if (s.type === 'EXTINGUISHER_STAND') {
        out.push({ id: s.id, wx: s.wx, wy: 1.9, wz: s.wz, text: 'EXTINTOR', color: '#fca5a5' });
      } else if (s.type === 'TRASH') {
        out.push({ id: s.id, wx: s.wx, wy: 1.9, wz: s.wz, text: 'BASURA', color: '#94a3b8' });
      } else if (s.type === 'LASER_CORE') {
        out.push({
          id: s.id,
          wx: s.wx,
          wy: 2.8,
          wz: s.wz,
          text: `NÚCLEO LÁSER ${Math.round(this.laserCharge)}%`,
          color: '#38bdf8',
        });
      }
    }
    return out;
  }

  private createStations(physics: PhysicsWorld): void {
    const addStation = (
      id: string,
      type: StationType,
      lx: number,
      ly: number,
      opts?: { stock?: number; maxStock?: number },
    ) => {
      const { x: wx, z: wz } = logicalToWorld(lx, ly);
      const { group, dynamicPart, ringHighlight } = this.factory.createStationVisual(type);
      group.position.set(wx, 0, wz);

      const itemAnchor = new THREE.Group();
      itemAnchor.position.set(0, 1.08, 0);
      group.add(itemAnchor);
      this.scene.add(group);

      if (type === 'LASER_CORE') {
        physics.addStaticCylinder(wx, wz, 2.05, 3.2);
      } else if (type === 'TRASH') {
        physics.addStaticCylinder(wx, wz, 0.72, 2.0);
      } else if (type === 'EXTINGUISHER_STAND') {
        physics.addStaticBox(wx, wz, 0.62, 0.62, 2.0);
      } else {
        physics.addStaticBox(wx, wz, 0.88, 0.88, 2.2);
      }

      this.stations.push({
        id,
        type,
        wx,
        wz,
        group,
        ringHighlight,
        dynamicPart,
        itemAnchor,
        stock: opts?.stock ?? 0,
        maxStock: opts?.maxStock ?? 0,
        boardItem: null,
        chopElapsed: 0,
        motion: new StationMotion(type, group, dynamicPart),
        chopDuration: GAME_CONFIG.timers.chopBaseSeconds,
        grill: createEmptyGrillState(),
        assembly: createEmptyAssemblySlots(),
        hasExtinguisher: type === 'EXTINGUISHER_STAND',
      });
    };

    // Top row (logical y = 585 -> z = -6.6m)
    addStation('crate_tortilla', 'CRATE_TORTILLA', 800, 585);
    addStation('crate_meat', 'CRATE_MEAT', 895, 585, {
      stock: GAME_CONFIG.stocks.meatInitial,
      maxStock: GAME_CONFIG.stocks.meatMax,
    });
    addStation('crate_chili', 'CRATE_CHILI', 990, 585, {
      stock: GAME_CONFIG.stocks.chiliInitial,
      maxStock: GAME_CONFIG.stocks.chiliMax,
    });
    addStation('chop_1', 'CHOP_BOARD', 1090, 585);
    addStation('chop_2', 'CHOP_BOARD', 1185, 585);

    // West cook flank (logical x = 790 -> x = -8.4m)
    addStation('comal_1', 'COMAL', 790, 680);
    addStation('comal_2', 'COMAL', 790, 820);

    // East assembly flank (logical x = 1210 -> x = +8.4m)
    addStation('assembly_1', 'ASSEMBLY', 1210, 680);
    addStation('assembly_2', 'ASSEMBLY', 1210, 820);

    // Bottom utility row (logical y = 915 -> z = +6.6m)
    addStation('extinguisher_stand', 'EXTINGUISHER_STAND', 835, 915);
    addStation('trash', 'TRASH', 1165, 915);

    // Central Laser Core (1000, 750 -> 0, 0)
    addStation('laser_core', 'LASER_CORE', 1000, 750);
  }

  private captureLaserCoreMaterials(): void {
    const core = this.getStationByType('LASER_CORE');
    core?.dynamicPart?.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        if (!(material instanceof THREE.MeshStandardMaterial)) continue;
        this.laserCoreMaterialStates.push({
          material,
          color: material.color.clone(),
          emissive: material.emissive.clone(),
          emissiveIntensity: material.emissiveIntensity,
        });
      }
    });
  }

  private pulseLaserCoreMaterials(timeSec: number): void {
    const pulse = 0.5 + (Math.sin(timeSec * 18) + 1) * 0.5;
    for (const state of this.laserCoreMaterialStates) {
      state.material.color.set(0xef4444);
      state.material.emissive.set(0xdc2626);
      state.material.emissiveIntensity = 0.8 + pulse * 1.8;
    }
  }

  private restoreLaserCoreMaterials(): void {
    for (const state of this.laserCoreMaterialStates) {
      state.material.color.copy(state.color);
      state.material.emissive.copy(state.emissive);
      state.material.emissiveIntensity = state.emissiveIntensity;
    }
  }

  private replaceGroundItem(groundItem: GroundItem3D, item: CarriedItem): void {
    const mesh = this.factory.createItemMesh(item);
    mesh.position.copy(groundItem.mesh.position);
    mesh.rotation.copy(groundItem.mesh.rotation);
    mesh.scale.copy(groundItem.mesh.scale);
    this.scene.remove(groundItem.mesh);
    this.scene.add(mesh);
    groundItem.item = item;
    groundItem.mesh = mesh;
  }

  private syncStationPreview(s: Station3D): void {
    if (s.itemPreview) {
      s.itemAnchor.remove(s.itemPreview);
      s.itemPreview = undefined;
    }

    if (s.type === 'ASSEMBLY') {
      if (s.assembly.isBurned) {
        const taco = getAssemblyResult({ ...s.assembly, isBurned: false });
        s.itemPreview = this.factory.createItemMesh({
          type: taco ?? 'TACO_CLASSIC',
          state: 'BURNED',
        });
        s.itemPreview.scale.setScalar(1.2);
        s.itemAnchor.add(s.itemPreview);
        return;
      }

      const res = getAssemblyResult(s.assembly);
      if (res) {
        s.itemPreview = this.factory.createItemMesh({ type: res, state: 'READY' });
        s.itemPreview.scale.setScalar(1.2);
        s.itemAnchor.add(s.itemPreview);
        return;
      }

      if (
        s.assembly.hasTortilla ||
        s.assembly.hasCookedMeat ||
        s.assembly.choppedChilies > 0
      ) {
        const stack = new THREE.Group();
        let nextY = 0;

        if (s.assembly.hasTortilla) {
          const tortilla = this.factory.createItemMesh({ type: 'TORTILLA', state: 'RAW' });
          tortilla.position.y = nextY;
          stack.add(tortilla);
          nextY += 0.08;
        }

        if (s.assembly.hasCookedMeat) {
          const meat = this.factory.createItemMesh({ type: 'MEAT', state: 'COOKED' });
          meat.position.y = nextY;
          stack.add(meat);
          nextY += 0.09;
        }

        if (s.assembly.choppedChilies > 0) {
          const chili1 = this.factory.createItemMesh({ type: 'CHILI', state: 'CHOPPED' });
          chili1.position.y = nextY;
          stack.add(chili1);

          if (s.assembly.choppedChilies >= 2) {
            const chili2 = this.factory.createItemMesh({ type: 'CHILI', state: 'CHOPPED' });
            chili2.position.set(0.11, nextY + 0.03, -0.06);
            chili2.rotation.y = 0.85;
            stack.add(chili2);
          }
        }

        stack.scale.setScalar(1.2);
        s.itemPreview = stack;
        s.itemAnchor.add(s.itemPreview);
      }
      return;
    }

    let previewItem: CarriedItem | null = null;
    if (s.type === 'CHOP_BOARD') {
      previewItem = s.boardItem;
    } else if (s.type === 'COMAL') {
      previewItem = s.grill.item;
    }

    if (previewItem) {
      s.itemPreview = this.factory.createItemMesh(previewItem);
      s.itemPreview.scale.setScalar(1.2);
      s.itemAnchor.add(s.itemPreview);
    }
  }

  private findNearestStation(
    wx: number,
    wz: number,
    maxRangeMeters: number,
    filter?: StationType,
  ): Station3D | null {
    let best: Station3D | null = null;
    let bestDist = maxRangeMeters;
    for (const s of this.stations) {
      if (filter && s.type !== filter) continue;
      const d = Math.hypot(wx - s.wx, wz - s.wz);
      if (d <= bestDist) {
        bestDist = d;
        best = s;
      }
    }
    return best;
  }

  private getStationByType(type: StationType): Station3D | undefined {
    return this.stations.find((s) => s.type === type);
  }
}
