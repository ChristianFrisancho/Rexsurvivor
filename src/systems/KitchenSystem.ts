import Phaser from 'phaser';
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
import type { Dinosaur } from '../entities/Dinosaur';
import { getItemTextureKey } from '../entities/itemVisuals';
import type {
  AssemblySlots,
  CarriedItem,
  Point2D,
  StationType,
} from '../types/gameTypes';

export interface KitchenCallbacks {
  onFloatingText: (x: number, y: number, text: string, color: string) => void;
  onScreenShake: (durationMs?: number, intensity?: number) => void;
  onBurnFire: (x: number, y: number) => void;
  onLaserReachedMax: () => void;
  onChopSound?: () => void;
  onSizzleSound?: () => void;
  onTacoDeliverSound?: () => void;
}

interface StationObject {
  id: string;
  type: StationType;
  x: number;
  y: number;
  sprite: Phaser.Physics.Arcade.Sprite;
  labelText: Phaser.GameObjects.Text;
  itemSprite: Phaser.GameObjects.Image;
  progressGraphics: Phaser.GameObjects.Graphics;
  stock: number;
  maxStock: number;
  boardItem: CarriedItem | null;
  chopElapsed: number;
  chopDuration: number;
  grill: GrillState;
  assembly: AssemblySlots;
  hasExtinguisher: boolean;
}

export interface GroundItem {
  id: string;
  x: number;
  y: number;
  item: CarriedItem;
  sprite: Phaser.GameObjects.Image;
}

export class KitchenSystem {
  private readonly scene: Phaser.Scene;
  private readonly callbacks: KitchenCallbacks;
  private readonly stations: StationObject[] = [];
  private readonly stationPhysicsGroup: Phaser.Physics.Arcade.StaticGroup;
  private readonly laserRingGraphics: Phaser.GameObjects.Graphics;
  private readonly groundItems: GroundItem[] = [];
  private groundItemCounter = 0;

  laserCharge = 0;
  tacosDelivered = 0;

  constructor(scene: Phaser.Scene, callbacks: KitchenCallbacks) {
    this.scene = scene;
    this.callbacks = callbacks;
    this.stationPhysicsGroup = scene.physics.add.staticGroup();
    this.laserRingGraphics = scene.add.graphics().setDepth(7);

    this.createStations();
    this.drawLaserRing();
  }

  getColliderGroup(): Phaser.Physics.Arcade.StaticGroup {
    return this.stationPhysicsGroup;
  }

  getMeatStock(): number {
    return this.getStationByType('CRATE_MEAT')?.stock ?? 0;
  }

  getChiliStock(): number {
    return this.getStationByType('CRATE_CHILI')?.stock ?? 0;
  }

  getCratePosition(type: 'MEAT' | 'CHILI'): Point2D {
    const station = this.getStationByType(
      type === 'MEAT' ? 'CRATE_MEAT' : 'CRATE_CHILI',
    );
    return station ? { x: station.x, y: station.y + 52 } : { x: 935, y: 635 };
  }

  depositToCrate(type: 'MEAT' | 'CHILI'): boolean {
    const station = this.getStationByType(
      type === 'MEAT' ? 'CRATE_MEAT' : 'CRATE_CHILI',
    );
    if (!station || station.stock >= station.maxStock) {
      return false;
    }
    station.stock += 1;
    this.refreshStationVisual(station);
    return true;
  }

  getCookedComalForMiniDino(): { id: string; x: number; y: number } | null {
    const comal = this.stations.find(
      (s) => s.type === 'COMAL' && s.grill.phase === 'COOKED',
    );
    return comal ? { id: comal.id, x: comal.x, y: comal.y } : null;
  }

  getAssemblyNeedingMeat(): { id: string; x: number; y: number } | null {
    const table = this.stations.find(
      (s) => s.type === 'ASSEMBLY' && !s.assembly.hasCookedMeat,
    );
    return table ? { id: table.id, x: table.x, y: table.y } : null;
  }

  takeCookedMeatFromComal(stationId: string): CarriedItem | null {
    const comal = this.stations.find(
      (s) => s.id === stationId && s.type === 'COMAL' && s.grill.phase === 'COOKED',
    );
    if (!comal || !comal.grill.item) {
      return null;
    }
    const taken = { ...comal.grill.item };
    comal.grill = createEmptyGrillState();
    this.refreshStationVisual(comal);
    return taken;
  }

  placeCookedMeatOnAssembly(stationId: string, item: CarriedItem): boolean {
    const table = this.stations.find(
      (s) => s.id === stationId && s.type === 'ASSEMBLY',
    );
    if (!table || !canAcceptAssemblyItem(table.assembly, item)) {
      return false;
    }
    const nextSlots = applyAssemblyItem(table.assembly, item);
    if (!nextSlots) {
      return false;
    }
    table.assembly = nextSlots;
    this.refreshStationVisual(table);
    return true;
  }

  instantCookComalesInCone(
    originX: number,
    originY: number,
    dirX: number,
    dirY: number,
    rangePx: number,
  ): boolean {
    let hitComal = false;
    for (const station of this.stations) {
      if (station.type !== 'COMAL') {
        continue;
      }
      const dx = station.x - originX;
      const dy = station.y - originY;
      const dist = Math.hypot(dx, dy);
      if (dist <= rangePx) {
        const dot = dist > 0 ? (dx / dist) * dirX + (dy / dist) * dirY : 1;
        if (dot >= 0.35) {
          hitComal = true;
          if (station.grill.phase === 'COOKING') {
            station.grill = instantCookGrill(station.grill);
            this.refreshStationVisual(station);
            this.callbacks.onSizzleSound?.();
            this.callbacks.onFloatingText(
              station.x,
              station.y - 36,
              '¡COCCIÓN INSTANTÁNEA!',
              '#facc15',
            );
          }
        }
      }
    }
    return hitComal;
  }

  findPterodactylLootTarget(): {
    kind: 'ASSEMBLY_TACO' | 'GROUND_ITEM' | 'CRATE';
    id: string;
    x: number;
    y: number;
  } | null {
    // Prefer finished tacos on assembly tables
    for (const s of this.stations) {
      if (s.type === 'ASSEMBLY' && getAssemblyResult(s.assembly)) {
        return { kind: 'ASSEMBLY_TACO', id: s.id, x: s.x, y: s.y };
      }
    }
    // Otherwise target any food item lying on the ground
    const groundFood = this.groundItems.find(
      (g) => g.item.type !== 'EXTINGUISHER',
    );
    if (groundFood) {
      return {
        kind: 'GROUND_ITEM',
        id: groundFood.id,
        x: groundFood.x,
        y: groundFood.y,
      };
    }
    // Fallback: raid meat or chili crate
    const meatCrate = this.getStationByType('CRATE_MEAT');
    if (meatCrate && meatCrate.stock > 0) {
      return { kind: 'CRATE', id: meatCrate.id, x: meatCrate.x, y: meatCrate.y };
    }
    const chiliCrate = this.getStationByType('CRATE_CHILI');
    if (chiliCrate && chiliCrate.stock > 0) {
      return { kind: 'CRATE', id: chiliCrate.id, x: chiliCrate.x, y: chiliCrate.y };
    }
    return null;
  }

  stealLootAtTarget(target: {
    kind: 'ASSEMBLY_TACO' | 'GROUND_ITEM' | 'CRATE';
    id: string;
  }): CarriedItem | null {
    if (target.kind === 'ASSEMBLY_TACO') {
      const table = this.stations.find((s) => s.id === target.id);
      if (!table) return null;
      const result = getAssemblyResult(table.assembly);
      if (!result) return null;
      table.assembly = createEmptyAssemblySlots();
      this.refreshStationVisual(table);
      return { type: result, state: 'READY' };
    }
    if (target.kind === 'GROUND_ITEM') {
      const idx = this.groundItems.findIndex((g) => g.id === target.id);
      if (idx === -1) return null;
      const [removed] = this.groundItems.splice(idx, 1);
      removed.sprite.destroy();
      return removed.item;
    }
    const crate = this.stations.find((s) => s.id === target.id);
    if (!crate || crate.stock <= 0) return null;
    crate.stock -= 1;
    this.refreshStationVisual(crate);
    return {
      type: crate.type === 'CRATE_MEAT' ? 'MEAT' : 'CHILI',
      state: 'RAW',
    };
  }

  spawnGroundItem(x: number, y: number, item: CarriedItem): GroundItem {
    const tex = getItemTextureKey(item) ?? 'item_tortilla';
    const id = `ground_${++this.groundItemCounter}`;
    const sprite = this.scene.add.image(x, y, tex).setDepth(8);
    this.scene.tweens.add({
      targets: sprite,
      y: y - 4,
      duration: 600,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
    const entry: GroundItem = { id, x, y, item, sprite };
    this.groundItems.push(entry);
    return entry;
  }

  update(deltaSec: number): void {
    for (const station of this.stations) {
      if (station.type === 'COMAL' && station.grill.phase !== 'EMPTY') {
        const res = advanceGrillState(station.grill, deltaSec);
        station.grill = res.nextState;
        if (res.justCooked) {
          this.callbacks.onSizzleSound?.();
        }
        if (res.shouldIgniteFire) {
          this.callbacks.onBurnFire(station.x, station.y + 34);
          this.callbacks.onFloatingText(
            station.x,
            station.y - 38,
            '¡COMIDA QUEMADA!',
            '#ef4444',
          );
        }
        this.refreshStationVisual(station);
      } else if (station.type === 'CHOP_BOARD' && station.boardItem) {
        this.refreshStationVisual(station);
      }
    }
  }

  processContinuousChop(dino: Dinosaur, deltaSec: number): void {
    if (dino.carriedItem !== null) {
      return;
    }
    const board = this.findNearestStation(dino.x, dino.y, 92, 'CHOP_BOARD');
    if (!board || !board.boardItem || board.boardItem.state !== 'RAW') {
      return;
    }
    const duration = getChopDuration(board.boardItem, dino.dinoClass);
    if (!duration) {
      return;
    }
    board.chopDuration = duration;
    board.chopElapsed += deltaSec;
    if (board.chopElapsed >= board.chopDuration) {
      board.boardItem = { type: board.boardItem.type, state: 'CHOPPED' };
      board.chopElapsed = 0;
      this.callbacks.onChopSound?.();
      this.callbacks.onFloatingText(board.x, board.y - 34, '¡LISTO!', '#4ade80');
    }
    this.refreshStationVisual(board);
  }

  interact(dino: Dinosaur): boolean {
    // 1. Pick up ground item if empty-handed and close
    if (!dino.carriedItem) {
      const groundIdx = this.groundItems.findIndex(
        (g) => Phaser.Math.Distance.Between(dino.x, dino.y, g.x, g.y) <= 64,
      );
      if (groundIdx !== -1) {
        const [picked] = this.groundItems.splice(groundIdx, 1);
        picked.sprite.destroy();
        dino.setCarriedItem(picked.item);
        return true;
      }
    }

    // 2. Find nearest station within interaction range
    const station = this.findNearestStation(dino.x, dino.y, 96);
    if (!station) {
      // Allow dropping held non-extinguisher item on floor when far from stations
      if (dino.carriedItem && dino.carriedItem.type !== 'EXTINGUISHER') {
        this.spawnGroundItem(
          dino.x + dino.facingX * 24,
          dino.y + dino.facingY * 24,
          dino.carriedItem,
        );
        dino.setCarriedItem(null);
        return true;
      }
      return false;
    }

    return this.interactWithStation(dino, station);
  }

  private interactWithStation(dino: Dinosaur, station: StationObject): boolean {
    switch (station.type) {
      case 'CRATE_TORTILLA': {
        if (!dino.carriedItem) {
          dino.setCarriedItem({ type: 'TORTILLA', state: 'RAW' });
          return true;
        }
        return false;
      }

      case 'CRATE_MEAT': {
        if (dino.carriedItem?.type === 'MEAT' && dino.carriedItem.state === 'RAW') {
          if (station.stock < station.maxStock) {
            station.stock += 1;
            dino.setCarriedItem(null);
            this.refreshStationVisual(station);
            return true;
          }
          return false;
        }
        if (!dino.carriedItem) {
          if (station.stock > 0) {
            station.stock -= 1;
            dino.setCarriedItem({ type: 'MEAT', state: 'RAW' });
            this.refreshStationVisual(station);
            return true;
          }
          this.callbacks.onFloatingText(
            station.x,
            station.y - 36,
            '¡CARNE AGOTADA!',
            '#f87171',
          );
          return false;
        }
        return false;
      }

      case 'CRATE_CHILI': {
        if (dino.carriedItem?.type === 'CHILI' && dino.carriedItem.state === 'RAW') {
          if (station.stock < station.maxStock) {
            station.stock += 1;
            dino.setCarriedItem(null);
            this.refreshStationVisual(station);
            return true;
          }
          return false;
        }
        if (!dino.carriedItem) {
          if (station.stock > 0) {
            station.stock -= 1;
            dino.setCarriedItem({ type: 'CHILI', state: 'RAW' });
            this.refreshStationVisual(station);
            return true;
          }
          this.callbacks.onFloatingText(
            station.x,
            station.y - 36,
            '¡CHILE AGOTADO!',
            '#f87171',
          );
          return false;
        }
        return false;
      }

      case 'CHOP_BOARD': {
        if (!station.boardItem && dino.carriedItem) {
          const duration = getChopDuration(dino.carriedItem, dino.dinoClass);
          if (duration !== null) {
            station.boardItem = dino.carriedItem;
            station.chopElapsed = 0;
            station.chopDuration = duration;
            dino.setCarriedItem(null);
            this.callbacks.onChopSound?.();
            this.refreshStationVisual(station);
            return true;
          }
          return false;
        }

        if (station.boardItem && !dino.carriedItem) {
          if (station.boardItem.state === 'CHOPPED') {
            dino.setCarriedItem(station.boardItem);
            station.boardItem = null;
            station.chopElapsed = 0;
            this.refreshStationVisual(station);
            return true;
          }
          // Tap-to-chop boost for snappy manual play
          const duration = getChopDuration(station.boardItem, dino.dinoClass);
          if (duration) {
            station.chopDuration = duration;
            station.chopElapsed += 0.36;
            this.callbacks.onChopSound?.();
            if (station.chopElapsed >= station.chopDuration) {
              station.boardItem = { type: station.boardItem.type, state: 'CHOPPED' };
              station.chopElapsed = 0;
              this.callbacks.onFloatingText(station.x, station.y - 34, '¡LISTO!', '#4ade80');
            }
            this.refreshStationVisual(station);
            return true;
          }
        }
        return false;
      }

      case 'COMAL': {
        if (station.grill.phase === 'EMPTY' && dino.carriedItem) {
          const nextGrill = startGrillCooking(dino.carriedItem);
          if (nextGrill) {
            station.grill = nextGrill;
            dino.setCarriedItem(null);
            this.callbacks.onSizzleSound?.();
            this.refreshStationVisual(station);
            return true;
          }
          return false;
        }
        if (
          (station.grill.phase === 'COOKED' || station.grill.phase === 'BURNED') &&
          !dino.carriedItem &&
          station.grill.item
        ) {
          dino.setCarriedItem(station.grill.item);
          station.grill = createEmptyGrillState();
          this.refreshStationVisual(station);
          return true;
        }
        return false;
      }

      case 'ASSEMBLY': {
        if (dino.carriedItem && canAcceptAssemblyItem(station.assembly, dino.carriedItem)) {
          const updated = applyAssemblyItem(station.assembly, dino.carriedItem);
          if (updated) {
            station.assembly = updated;
            dino.setCarriedItem(null);
            this.refreshStationVisual(station);
            return true;
          }
        }
        if (!dino.carriedItem) {
          const tacoType = getAssemblyResult(station.assembly);
          if (tacoType) {
            dino.setCarriedItem({ type: tacoType, state: 'READY' });
            station.assembly = createEmptyAssemblySlots();
            this.refreshStationVisual(station);
            return true;
          }
        }
        return false;
      }

      case 'TRASH': {
        if (dino.carriedItem && dino.carriedItem.type !== 'EXTINGUISHER') {
          dino.setCarriedItem(null);
          this.callbacks.onFloatingText(station.x, station.y - 30, 'DESECHADO', '#cbd5e1');
          return true;
        }
        return false;
      }

      case 'EXTINGUISHER_STAND': {
        if (!dino.carriedItem && station.hasExtinguisher) {
          station.hasExtinguisher = false;
          dino.setCarriedItem({ type: 'EXTINGUISHER', state: 'READY' });
          this.refreshStationVisual(station);
          return true;
        }
        if (dino.carriedItem?.type === 'EXTINGUISHER' && !station.hasExtinguisher) {
          station.hasExtinguisher = true;
          dino.setCarriedItem(null);
          this.refreshStationVisual(station);
          return true;
        }
        return false;
      }

      case 'LASER_CORE': {
        const gain = getLaserChargeForItem(dino.carriedItem);
        if (gain <= 0) {
          return false;
        }
        const deliveredType = dino.carriedItem!.type;
        dino.setCarriedItem(null);
        this.laserCharge = Math.min(100, this.laserCharge + gain);
        if (deliveredType === 'TACO_CLASSIC' || deliveredType === 'TACO_SPICY') {
          this.tacosDelivered += 1;
        }
        this.drawLaserRing();
        this.spawnLaserBurst(station.x, station.y);
        this.callbacks.onTacoDeliverSound?.();
        this.callbacks.onScreenShake(160, 0.005);
        this.callbacks.onFloatingText(
          station.x,
          station.y - 52,
          `+${gain}% LÁSER`,
          deliveredType === 'GOLDEN_CHILI'
            ? '#facc15'
            : deliveredType === 'TACO_SPICY'
              ? '#fb923c'
              : '#38bdf8',
        );
        this.refreshStationVisual(station);
        if (this.laserCharge >= 100) {
          this.callbacks.onLaserReachedMax();
        }
        return true;
      }
    }
  }

  private createStations(): void {
    const addStation = (
      id: string,
      type: StationType,
      x: number,
      y: number,
      texture: string,
      options?: { stock?: number; maxStock?: number; colliderSize?: number },
    ) => {
      const sprite = this.stationPhysicsGroup
        .create(x, y, texture)
        .setDepth(6) as Phaser.Physics.Arcade.Sprite;

      const size = options?.colliderSize ?? 36;
      const body = sprite.body as Phaser.Physics.Arcade.StaticBody;
      body.setSize(size, size);
      body.setOffset((sprite.width - size) / 2, (sprite.height - size) / 2);
      sprite.refreshBody();

      const labelText = this.scene.add
        .text(x, y - 34, '', {
          fontSize: '12px',
          color: '#f8fafc',
          fontStyle: 'bold',
          stroke: '#0f172a',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(15);

      const itemSprite = this.scene.add
        .image(x, y - 4, 'item_tortilla')
        .setDepth(13)
        .setVisible(false);

      const progressGraphics = this.scene.add.graphics().setDepth(14);

      const station: StationObject = {
        id,
        type,
        x,
        y,
        sprite,
        labelText,
        itemSprite,
        progressGraphics,
        stock: options?.stock ?? 0,
        maxStock: options?.maxStock ?? 0,
        boardItem: null,
        chopElapsed: 0,
        chopDuration: GAME_CONFIG.timers.chopBaseSeconds,
        grill: createEmptyGrillState(),
        assembly: createEmptyAssemblySlots(),
        hasExtinguisher: type === 'EXTINGUISHER_STAND',
      };

      this.stations.push(station);
      this.refreshStationVisual(station);
    };

    // Top prep & crates row (y = 585)
    addStation('crate_tortilla', 'CRATE_TORTILLA', 800, 585, 'station_tortilla');
    addStation('crate_meat', 'CRATE_MEAT', 895, 585, 'station_meat', {
      stock: GAME_CONFIG.stocks.meatInitial,
      maxStock: GAME_CONFIG.stocks.meatMax,
    });
    addStation('crate_chili', 'CRATE_CHILI', 990, 585, 'station_chili', {
      stock: GAME_CONFIG.stocks.chiliInitial,
      maxStock: GAME_CONFIG.stocks.chiliMax,
    });
    addStation('chop_1', 'CHOP_BOARD', 1090, 585, 'station_chop');
    addStation('chop_2', 'CHOP_BOARD', 1185, 585, 'station_chop');

    // West flank cooking grills (x = 790)
    addStation('comal_1', 'COMAL', 790, 680, 'station_comal');
    addStation('comal_2', 'COMAL', 790, 820, 'station_comal');

    // East flank assembly tables (x = 1210)
    addStation('assembly_1', 'ASSEMBLY', 1210, 680, 'station_assembly');
    addStation('assembly_2', 'ASSEMBLY', 1210, 820, 'station_assembly');

    // Bottom utility row (y = 915)
    addStation('extinguisher_stand', 'EXTINGUISHER_STAND', 835, 915, 'station_extinguisher');
    addStation('trash', 'TRASH', 1165, 915, 'station_trash');

    // Central Laser Core (1000, 750)
    addStation(
      'laser_core',
      'LASER_CORE',
      GAME_CONFIG.world.laserCorePos.x,
      GAME_CONFIG.world.laserCorePos.y,
      'station_laser_core',
      { colliderSize: 58 },
    );
  }

  private refreshStationVisual(s: StationObject): void {
    s.progressGraphics.clear();

    switch (s.type) {
      case 'CRATE_TORTILLA':
        s.labelText.setText('TORTILLAS ∞').setColor('#fef08a');
        break;
      case 'CRATE_MEAT':
        s.labelText
          .setText(`CARNE ${s.stock}/${s.maxStock}`)
          .setColor(s.stock === 0 ? '#ef4444' : '#fecaca');
        break;
      case 'CRATE_CHILI':
        s.labelText
          .setText(`CHILE ${s.stock}/${s.maxStock}`)
          .setColor(s.stock === 0 ? '#ef4444' : '#bef264');
        break;
      case 'CHOP_BOARD': {
        s.labelText.setText('PICAR');
        const tex = getItemTextureKey(s.boardItem);
        if (tex) {
          s.itemSprite.setTexture(tex).setVisible(true);
        } else {
          s.itemSprite.setVisible(false);
        }
        if (s.boardItem?.state === 'RAW' && s.chopElapsed > 0) {
          const ratio = Phaser.Math.Clamp(s.chopElapsed / s.chopDuration, 0, 1);
          this.drawStationBar(s.progressGraphics, s.x, s.y + 28, ratio, 0x22c55e);
        }
        break;
      }
      case 'COMAL': {
        s.labelText.setText(s.grill.phase === 'COOKED' ? '¡LISTO!' : 'COMAL');
        s.labelText.setColor(s.grill.phase === 'COOKED' ? '#4ade80' : '#fdba74');
        const tex = getItemTextureKey(s.grill.item);
        if (tex) {
          s.itemSprite.setTexture(tex).setVisible(true);
        } else {
          s.itemSprite.setVisible(false);
        }
        if (s.grill.phase === 'COOKING') {
          const ratio = Phaser.Math.Clamp(
            s.grill.cookElapsed / Math.max(0.1, s.grill.cookDuration),
            0,
            1,
          );
          this.drawStationBar(s.progressGraphics, s.x, s.y + 28, ratio, 0xf97316);
        } else if (s.grill.phase === 'COOKED') {
          const burnRatio = Phaser.Math.Clamp(
            s.grill.burnGraceElapsed / GAME_CONFIG.timers.burnGraceSeconds,
            0,
            1,
          );
          this.drawStationBar(s.progressGraphics, s.x, s.y + 28, burnRatio, 0xef4444);
        }
        break;
      }
      case 'ASSEMBLY': {
        const result = getAssemblyResult(s.assembly);
        if (result) {
          const key = result === 'TACO_SPICY' ? 'item_taco_spicy' : 'item_taco_classic';
          s.itemSprite.setTexture(key).setVisible(true);
          s.labelText
            .setText(result === 'TACO_SPICY' ? 'PICANTE +25%' : 'TACO +15%')
            .setColor('#facc15');
        } else {
          const parts: string[] = [];
          parts.push(s.assembly.hasTortilla ? '[T✓]' : '[T]');
          parts.push(s.assembly.hasCookedMeat ? '[C✓]' : '[C]');
          parts.push(`[🌶${s.assembly.choppedChilies}/2]`);
          s.labelText.setText(parts.join(' ')).setColor('#e2e8f0');
          if (s.assembly.hasCookedMeat) {
            s.itemSprite.setTexture('item_meat_cooked').setVisible(true);
          } else if (s.assembly.hasTortilla) {
            s.itemSprite.setTexture('item_tortilla').setVisible(true);
          } else if (s.assembly.choppedChilies > 0) {
            s.itemSprite.setTexture('item_chili_chopped').setVisible(true);
          } else {
            s.itemSprite.setVisible(false);
          }
        }
        break;
      }
      case 'TRASH':
        s.labelText.setText('BASURA').setColor('#94a3b8');
        break;
      case 'EXTINGUISHER_STAND':
        s.labelText.setText('EXTINTOR').setColor('#fca5a5');
        s.itemSprite
          .setTexture('item_extinguisher')
          .setVisible(s.hasExtinguisher);
        break;
      case 'LASER_CORE':
        s.labelText
          .setPosition(s.x, s.y - 54)
          .setText(`NÚCLEO LÁSER ${this.laserCharge}%`)
          .setColor('#38bdf8');
        break;
    }
  }

  private drawStationBar(
    g: Phaser.GameObjects.Graphics,
    cx: number,
    cy: number,
    ratio: number,
    color: number,
  ): void {
    const w = 44;
    const h = 7;
    g.fillStyle(0x0f172a, 0.9);
    g.fillRoundedRect(cx - w / 2 - 1, cy - 1, w + 2, h + 2, 3);
    g.fillStyle(color, 1);
    g.fillRoundedRect(cx - w / 2, cy, w * ratio, h, 2);
  }

  private drawLaserRing(): void {
    const { x, y } = GAME_CONFIG.world.laserCorePos;
    this.laserRingGraphics.clear();
    this.laserRingGraphics.lineStyle(6, 0x1e293b, 0.9);
    this.laserRingGraphics.strokeCircle(x, y, 47);

    if (this.laserCharge > 0) {
      const ratio = Phaser.Math.Clamp(this.laserCharge / 100, 0, 1);
      this.laserRingGraphics.lineStyle(6, 0x38bdf8, 1);
      this.laserRingGraphics.beginPath();
      this.laserRingGraphics.arc(
        x,
        y,
        47,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * ratio,
        false,
      );
      this.laserRingGraphics.strokePath();
    }
  }

  private spawnLaserBurst(x: number, y: number): void {
    const emitter = this.scene.add.particles(x, y, 'particle_spark', {
      speed: { min: 70, max: 190 },
      scale: { start: 1.2, end: 0 },
      lifespan: 480,
      quantity: 18,
      emitting: false,
    });
    emitter.setDepth(22);
    emitter.explode(18);
    this.scene.time.delayedCall(600, () => emitter.destroy());
  }

  private findNearestStation(
    x: number,
    y: number,
    maxRange: number,
    filterType?: StationType,
  ): StationObject | null {
    let best: StationObject | null = null;
    let bestDist = maxRange;
    for (const s of this.stations) {
      if (filterType && s.type !== filterType) {
        continue;
      }
      const d = Phaser.Math.Distance.Between(x, y, s.x, s.y);
      if (d <= bestDist) {
        bestDist = d;
        best = s;
      }
    }
    return best;
  }

  private getStationByType(type: StationType): StationObject | undefined {
    return this.stations.find((s) => s.type === type);
  }
}
