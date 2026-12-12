import Phaser from 'phaser';
import { GAME_CONFIG, getDinoSpanishLabel } from '../config/gameConfig';
import {
  computeNavigationTarget,
  decideDinobotAction,
} from '../domain/dinobotBrain';
import {
  createInitialPuzzleState,
  evaluatePressurePuzzle,
  getNextDinoClass,
  type PuzzleState,
} from '../domain/puzzleLogic';
import { ChefHat } from '../entities/ChefHat';
import { Dinosaur } from '../entities/Dinosaur';
import { MiniDino } from '../entities/MiniDino';
import { PushableRock } from '../entities/PushableRock';
import { ResourceNode } from '../entities/ResourceNode';
import { EventBus } from '../systems/EventBus';
import { KitchenSystem } from '../systems/KitchenSystem';
import type {
  DinoHudSnapshot,
  GameEndPayload,
  GameMode,
  HudSnapshot,
} from '../types/gameTypes';

interface GameSceneInitData {
  mode?: GameMode;
}

export class GameScene extends Phaser.Scene {
  private mode: GameMode = '1P';
  private wallGroup!: Phaser.Physics.Arcade.StaticGroup;
  private dino1!: Dinosaur;
  private dino2!: Dinosaur;
  private activeDino!: Dinosaur;
  private chefHat!: ChefHat;
  private kitchen!: KitchenSystem;

  private resourceNodes: ResourceNode[] = [];
  private totemPos = { x: 1540, y: 480 };
  private channelMap = new Map<
    1 | 2,
    { kind: 'HARVEST' | 'TOTEM'; targetId: string; elapsed: number }
  >();

  private plateASprite!: Phaser.GameObjects.Image;
  private plateBSprite!: Phaser.GameObjects.Image;
  private readonly plateAPos = { x: 1500, y: 880 };
  private readonly plateBPos = { x: 1740, y: 880 };
  private pushableRock!: PushableRock;
  private cageSprite!: Phaser.GameObjects.Image;
  private chestSprite!: Phaser.GameObjects.Image;
  private puzzleState: PuzzleState = createInitialPuzzleState();
  private miniDinos: MiniDino[] = [];

  private timeRemaining: number = GAME_CONFIG.timers.meteorSeconds;
  private gameEnded = false;
  private muted = false;

  private keys!: {
    w: Phaser.Input.Keyboard.Key;
    a: Phaser.Input.Keyboard.Key;
    s: Phaser.Input.Keyboard.Key;
    d: Phaser.Input.Keyboard.Key;
    q: Phaser.Input.Keyboard.Key;
    e: Phaser.Input.Keyboard.Key;
    f: Phaser.Input.Keyboard.Key;
    space: Phaser.Input.Keyboard.Key;
    shift: Phaser.Input.Keyboard.Key;
    enter: Phaser.Input.Keyboard.Key;
    up: Phaser.Input.Keyboard.Key;
    down: Phaser.Input.Keyboard.Key;
    left: Phaser.Input.Keyboard.Key;
    right: Phaser.Input.Keyboard.Key;
  };

  constructor() {
    super('GameScene');
  }

  init(data?: GameSceneInitData): void {
    this.mode = data?.mode ?? '1P';
    this.timeRemaining = GAME_CONFIG.timers.meteorSeconds;
    this.gameEnded = false;
    this.resourceNodes = [];
    this.miniDinos = [];
    this.channelMap.clear();
    this.puzzleState = createInitialPuzzleState();
  }

  create(): void {
    const { width, height } = GAME_CONFIG.world;
    this.physics.world.setBounds(0, 0, width, height);

    this.buildWorldMap();
    this.buildKitchenWalls();
    this.setupKitchen();
    this.buildExteriorPois();
    this.spawnDinosaurs();
    this.setupCamera();
    this.setupInputs();

    this.scene.launch('UIScene');
    EventBus.onMuteToggle(this.handleMuteToggle, this);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      EventBus.offMuteToggle(this.handleMuteToggle, this);
    });
  }

  update(_time: number, delta: number): void {
    if (this.gameEnded) {
      return;
    }

    const deltaSec = Math.min(delta / 1000, 0.05);

    this.timeRemaining = Math.max(0, this.timeRemaining - deltaSec);
    if (this.timeRemaining <= 0) {
      this.finishGame(false);
      return;
    }

    for (const node of this.resourceNodes) {
      node.update(deltaSec);
    }

    this.handleInputs(deltaSec);
    if (this.mode === '1P') {
      this.updateDinobot(deltaSec);
    }

    this.kitchen.update(deltaSec);
    this.updateEastPuzzle(deltaSec);
    this.updateMiniDinos(deltaSec);
    this.chefHat.update(deltaSec, this.activeDino, this.time.now);

    const hatCooldownRatio = this.chefHat.getCooldownRatio();
    this.dino1.syncVisuals(
      this.mode === '2P' || this.activeDino === this.dino1,
      this.mode === '1P' && !this.dino1.hasHat,
      hatCooldownRatio,
      this.mode === '1P',
    );
    this.dino2.syncVisuals(
      this.mode === '2P' || this.activeDino === this.dino2,
      this.mode === '1P' && !this.dino2.hasHat,
      hatCooldownRatio,
      this.mode === '1P',
    );

    this.emitHudSnapshot();
  }

  private setupKitchen(): void {
    this.kitchen = new KitchenSystem(this, {
      onFloatingText: (x, y, text, color) => this.spawnFloatingText(x, y, text, color),
      onScreenShake: (duration = 140, intensity = 0.005) => {
        this.cameras.main.shake(duration, intensity);
      },
      onBurnFire: (x, y) => {
        this.spawnFloatingText(x, y - 24, '¡FUEGO EN COMAL!', '#ef4444');
      },
      onLaserReachedMax: () => {
        this.finishGame(true);
      },
    });
  }

  private buildWorldMap(): void {
    const { width, height, kitchenBounds } = GAME_CONFIG.world;

    this.add
      .tileSprite(width / 2, height / 2, width, height, 'tile_danger')
      .setDepth(0);
    this.add
      .tileSprite(350, height / 2, 700, height, 'tile_volcanic')
      .setDepth(0.2);
    this.add
      .tileSprite(1650, height / 2, 700, height, 'tile_ruins')
      .setDepth(0.2);

    const kw = kitchenBounds.maxX - kitchenBounds.minX;
    const kh = kitchenBounds.maxY - kitchenBounds.minY;
    this.add
      .tileSprite(
        kitchenBounds.minX + kw / 2,
        kitchenBounds.minY + kh / 2,
        kw,
        kh,
        'tile_kitchen',
      )
      .setDepth(0.4);

    this.add.rectangle(420, 750, 560, 90, 0x57534e, 0.35).setDepth(0.5);
    this.add.rectangle(1580, 750, 560, 90, 0x64748b, 0.35).setDepth(0.5);
    this.add.rectangle(1000, 260, 110, 480, 0x4b5563, 0.3).setDepth(0.5);
    this.add.rectangle(1000, 1240, 110, 480, 0x4b5563, 0.3).setDepth(0.5);

    const labelStyle: Phaser.Types.GameObjects.Text.TextStyle = {
      fontSize: '15px',
      color: '#f8fafc',
      fontStyle: 'bold',
      backgroundColor: '#0f172a88',
      padding: { x: 8, y: 4 },
    };
    this.add.text(1000, 535, 'LA TAQUERÍA & NÚCLEO LÁSER', labelStyle).setOrigin(0.5).setDepth(1);
    this.add.text(350, 220, 'HUERTO VOLCÁNICO', labelStyle).setOrigin(0.5).setDepth(1);
    this.add.text(1650, 220, 'RUINAS DEL TÓTEM', labelStyle).setOrigin(0.5).setDepth(1);
    this.add.text(1000, 90, 'ZONA DE PELIGRO NORTE', labelStyle).setOrigin(0.5).setDepth(1);
    this.add.text(1000, 1410, 'ZONA DE PELIGRO SUR', labelStyle).setOrigin(0.5).setDepth(1);
  }

  private buildKitchenWalls(): void {
    this.wallGroup = this.physics.add.staticGroup();
    const { kitchenBounds, tileSize } = GAME_CONFIG.world;
    const minX = kitchenBounds.minX;
    const maxX = kitchenBounds.maxX;
    const minY = kitchenBounds.minY;
    const maxY = kitchenBounds.maxY;
    const midX = (minX + maxX) / 2;
    const midY = (minY + maxY) / 2;
    const doorHalf = 84;

    const placeWall = (x: number, y: number) => {
      const wall = this.wallGroup.create(x, y, 'wall_stone') as Phaser.Physics.Arcade.Sprite;
      wall.setDepth(4).refreshBody();
    };

    for (let x = minX; x <= maxX; x += tileSize) {
      if (Math.abs(x - midX) > doorHalf) {
        placeWall(x, minY);
        placeWall(x, maxY);
      }
    }

    for (let y = minY + tileSize; y <= maxY - tileSize; y += tileSize) {
      if (Math.abs(y - midY) > doorHalf) {
        placeWall(minX, y);
        placeWall(maxX, y);
      }
    }
  }

  private buildExteriorPois(): void {
    // West Quadrant: 4 Chili bushes & 3 Meat nests
    const chiliCoords = [
      { id: 'chili_1', x: 230, y: 420 },
      { id: 'chili_2', x: 455, y: 470 },
      { id: 'chili_3', x: 245, y: 950 },
      { id: 'chili_4', x: 475, y: 1030 },
    ];
    for (const c of chiliCoords) {
      this.resourceNodes.push(new ResourceNode(this, c.id, 'CHILI', c.x, c.y));
    }

    const meatCoords = [
      { id: 'meat_1', x: 210, y: 690 },
      { id: 'meat_2', x: 425, y: 745 },
      { id: 'meat_3', x: 330, y: 1140 },
    ];
    for (const m of meatCoords) {
      this.resourceNodes.push(new ResourceNode(this, m.id, 'MEAT', m.x, m.y));
    }

    // East Quadrant: Mutation Totem
    this.add
      .image(this.totemPos.x, this.totemPos.y, 'totem_mutation')
      .setDepth(6);
    this.add
      .text(this.totemPos.x, this.totemPos.y - 46, 'TÓTEM DE MUTACIÓN (E 2.5s)', {
        fontSize: '12px',
        color: '#ddd6fe',
        fontStyle: 'bold',
        stroke: '#0f172a',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(15);

    // East Quadrant: 2-Plate Pressure Puzzle + Pushable Rock + Cage + Golden Chest
    this.plateASprite = this.add
      .image(this.plateAPos.x, this.plateAPos.y, 'plate_off')
      .setDepth(3);
    this.plateBSprite = this.add
      .image(this.plateBPos.x, this.plateBPos.y, 'plate_off')
      .setDepth(3);
    this.add
      .text(1620, 825, 'PUZLE DE PLACAS (2 ACTIVAS)', {
        fontSize: '12px',
        color: '#bbf7d0',
        fontStyle: 'bold',
        stroke: '#0f172a',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(15);

    this.pushableRock = new PushableRock(this, 1620, 725);
    this.physics.add.collider(this.pushableRock.sprite, this.wallGroup);

    this.cageSprite = this.add.image(1560, 1025, 'cage_closed').setDepth(6);
    this.add
      .text(1560, 980, 'JAULA MINI-DINO', {
        fontSize: '11px',
        color: '#5eead4',
        fontStyle: 'bold',
        stroke: '#0f172a',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(15);

    this.chestSprite = this.add
      .image(1700, 1025, 'chest_golden_closed')
      .setDepth(6);
    this.add
      .text(1700, 980, 'COFRE CHILE DORADO', {
        fontSize: '11px',
        color: '#fde047',
        fontStyle: 'bold',
        stroke: '#0f172a',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(15);
  }

  private spawnDinosaurs(): void {
    this.dino1 = new Dinosaur(this, 1, 920, 750, 'VELOCIRAPTOR', true);
    this.dino2 = new Dinosaur(this, 2, 1080, 750, 'TRICERATOPS', this.mode === '2P');
    this.activeDino = this.dino1;
    this.chefHat = new ChefHat(this, this.dino1);

    this.physics.add.collider(this.dino1.sprite, this.wallGroup);
    this.physics.add.collider(this.dino2.sprite, this.wallGroup);
    this.physics.add.collider(this.dino1.sprite, this.kitchen.getColliderGroup());
    this.physics.add.collider(this.dino2.sprite, this.kitchen.getColliderGroup());
    this.physics.add.collider(this.dino1.sprite, this.dino2.sprite);
    this.physics.add.collider(this.dino1.sprite, this.pushableRock.sprite);
    this.physics.add.collider(this.dino2.sprite, this.pushableRock.sprite);
  }

  private setupCamera(): void {
    const cam = this.cameras.main;
    cam.setBounds(0, 0, GAME_CONFIG.world.width, GAME_CONFIG.world.height);
    cam.startFollow(this.activeDino.sprite, true, 0.08, 0.08);
  }

  private setupInputs(): void {
    const kb = this.input.keyboard;
    if (!kb) {
      return;
    }
    this.keys = {
      w: kb.addKey(Phaser.Input.Keyboard.KeyCodes.W),
      a: kb.addKey(Phaser.Input.Keyboard.KeyCodes.A),
      s: kb.addKey(Phaser.Input.Keyboard.KeyCodes.S),
      d: kb.addKey(Phaser.Input.Keyboard.KeyCodes.D),
      q: kb.addKey(Phaser.Input.Keyboard.KeyCodes.Q),
      e: kb.addKey(Phaser.Input.Keyboard.KeyCodes.E),
      f: kb.addKey(Phaser.Input.Keyboard.KeyCodes.F),
      space: kb.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE),
      shift: kb.addKey(Phaser.Input.Keyboard.KeyCodes.SHIFT),
      enter: kb.addKey(Phaser.Input.Keyboard.KeyCodes.ENTER),
      up: kb.addKey(Phaser.Input.Keyboard.KeyCodes.UP),
      down: kb.addKey(Phaser.Input.Keyboard.KeyCodes.DOWN),
      left: kb.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT),
      right: kb.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT),
    };
  }

  private handleInputs(deltaSec: number): void {
    if (!this.keys) {
      return;
    }

    if (this.mode === '1P') {
      const vx =
        (this.keys.d.isDown || this.keys.right.isDown ? 1 : 0) -
        (this.keys.a.isDown || this.keys.left.isDown ? 1 : 0);
      const vy =
        (this.keys.s.isDown || this.keys.down.isDown ? 1 : 0) -
        (this.keys.w.isDown || this.keys.up.isDown ? 1 : 0);

      this.activeDino.applyMove(vx, vy, deltaSec);

      const justInteract =
        Phaser.Input.Keyboard.JustDown(this.keys.e) ||
        Phaser.Input.Keyboard.JustDown(this.keys.space);
      const holdInteract = this.keys.e.isDown || this.keys.space.isDown;
      this.handleDinoInteract(this.activeDino, justInteract, holdInteract, deltaSec);

      if (
        Phaser.Input.Keyboard.JustDown(this.keys.q) ||
        Phaser.Input.Keyboard.JustDown(this.keys.shift)
      ) {
        this.throwHat();
      }
      return;
    }

    // 2P mode
    const p1x = (this.keys.d.isDown ? 1 : 0) - (this.keys.a.isDown ? 1 : 0);
    const p1y = (this.keys.s.isDown ? 1 : 0) - (this.keys.w.isDown ? 1 : 0);
    const p2x = (this.keys.right.isDown ? 1 : 0) - (this.keys.left.isDown ? 1 : 0);
    const p2y = (this.keys.down.isDown ? 1 : 0) - (this.keys.up.isDown ? 1 : 0);

    this.dino1.applyMove(p1x, p1y, deltaSec);
    this.dino2.applyMove(p2x, p2y, deltaSec);

    this.handleDinoInteract(
      this.dino1,
      Phaser.Input.Keyboard.JustDown(this.keys.e),
      this.keys.e.isDown,
      deltaSec,
    );
    this.handleDinoInteract(
      this.dino2,
      Phaser.Input.Keyboard.JustDown(this.keys.enter),
      this.keys.enter.isDown,
      deltaSec,
    );
  }

  private handleDinoInteract(
    dino: Dinosaur,
    justPressed: boolean,
    isHeld: boolean,
    deltaSec: number,
  ): void {
    if (justPressed) {
      if (this.kitchen.interact(dino)) {
        this.clearChannel(dino);
        return;
      }
    }

    if (isHeld) {
      this.kitchen.processContinuousChop(dino, deltaSec);

      // Exterior channeling: Mutation Totem (2.5s) or Resource Node (1.2s)
      const distTotem = Phaser.Math.Distance.Between(
        dino.x,
        dino.y,
        this.totemPos.x,
        this.totemPos.y,
      );
      if (distTotem <= 90) {
        const entry = this.channelMap.get(dino.id);
        const nextElapsed =
          entry && entry.kind === 'TOTEM' ? entry.elapsed + deltaSec : deltaSec;
        this.channelMap.set(dino.id, {
          kind: 'TOTEM',
          targetId: 'totem',
          elapsed: nextElapsed,
        });
        const total = GAME_CONFIG.timers.totemChannelSeconds;
        dino.setChannelProgress(true, nextElapsed / total);
        if (nextElapsed >= total) {
          this.clearChannel(dino);
          const nextClass = getNextDinoClass(dino.dinoClass);
          dino.setDinoClass(nextClass);
          this.spawnSparkles(this.totemPos.x, this.totemPos.y, 'particle_star');
          this.spawnFloatingText(
            dino.x,
            dino.y - 44,
            `¡MUTACIÓN: ${getDinoSpanishLabel(nextClass).toUpperCase()}!`,
            '#c4b5fd',
          );
        }
        return;
      }

      if (!dino.carriedItem) {
        const readyNode = this.findNearestReadyNode(dino.x, dino.y, 82);
        if (readyNode) {
          const entry = this.channelMap.get(dino.id);
          const nextElapsed =
            entry && entry.kind === 'HARVEST' && entry.targetId === readyNode.id
              ? entry.elapsed + deltaSec
              : deltaSec;
          this.channelMap.set(dino.id, {
            kind: 'HARVEST',
            targetId: readyNode.id,
            elapsed: nextElapsed,
          });
          const total = GAME_CONFIG.timers.playerHarvestSeconds;
          dino.setChannelProgress(true, nextElapsed / total);
          if (nextElapsed >= total) {
            const harvested = readyNode.consume();
            this.clearChannel(dino);
            if (harvested) {
              dino.setCarriedItem(harvested);
              this.spawnSparkles(readyNode.x, readyNode.y, 'particle_leaf');
            }
          }
          return;
        }
      }
    }

    this.clearChannel(dino);
  }

  private clearChannel(dino: Dinosaur): void {
    this.channelMap.delete(dino.id);
    dino.setChannelProgress(false, 0);
  }

  private updateDinobot(deltaSec: number): void {
    const bot = this.activeDino === this.dino1 ? this.dino2 : this.dino1;
    if (bot.hasHat) {
      return;
    }

    const prevState = bot.dinobotState;
    const readySummaries = this.resourceNodes
      .filter((n) => n.ready)
      .map((n) => ({ id: n.id, kind: n.kind, x: n.x, y: n.y }));

    const decision = decideDinobotAction({
      pos: { x: bot.x, y: bot.y },
      carriedItem: bot.carriedItem,
      meatStock: this.kitchen.getMeatStock(),
      meatMax: GAME_CONFIG.stocks.meatMax,
      chiliStock: this.kitchen.getChiliStock(),
      chiliMax: GAME_CONFIG.stocks.chiliMax,
      holdingPlate: bot.dinobotHoldingPlate,
      readyNodes: readySummaries,
    });

    if (decision.state === 'HOLDING_PLATE') {
      bot.dinobotState = 'HOLDING_PLATE';
      bot.applyMove(0, 0, deltaSec);
      return;
    }

    if (decision.state === 'RETURNING_TO_CRATE' && decision.targetKind) {
      bot.dinobotState = 'RETURNING_TO_CRATE';
      bot.dinobotHarvestTimer = 0;
      const cratePos = this.kitchen.getCratePosition(decision.targetKind);
      const dist = Phaser.Math.Distance.Between(bot.x, bot.y, cratePos.x, cratePos.y);
      if (dist <= 62) {
        const deposited = this.kitchen.depositToCrate(decision.targetKind);
        if (deposited) {
          bot.setCarriedItem(null);
          bot.dinobotState = 'IDLE';
          this.spawnFloatingText(
            cratePos.x,
            cratePos.y - 44,
            `+${decision.targetKind === 'CHILI' ? 'CHILE' : 'CARNE'}`,
            '#4ade80',
          );
        }
        bot.applyMove(0, 0, deltaSec);
        return;
      }
      const waypoint = computeNavigationTarget({ x: bot.x, y: bot.y }, cratePos);
      this.steerDinoToward(bot, waypoint.x, waypoint.y, deltaSec, 0.85);
      return;
    }

    if (decision.state === 'MOVING_TO_RESOURCE' && decision.targetNodeId) {
      const node = this.resourceNodes.find(
        (n) => n.id === decision.targetNodeId && n.ready,
      );
      if (!node) {
        bot.dinobotState = 'IDLE';
        bot.dinobotHarvestTimer = 0;
        bot.applyMove(0, 0, deltaSec);
        return;
      }

      if (prevState === 'IDLE') {
        this.spawnFloatingText(bot.x, bot.y - 36, '¡DINOBOT RECOLECTANDO!', '#38bdf8');
      }

      const dist = Phaser.Math.Distance.Between(bot.x, bot.y, node.x, node.y);
      if (dist <= 68) {
        bot.dinobotState = 'HARVESTING';
        bot.dinobotTargetNodeId = node.id;
        bot.applyMove(0, 0, deltaSec);
        bot.dinobotHarvestTimer += deltaSec;
        if (bot.dinobotHarvestTimer >= GAME_CONFIG.timers.dinobotHarvestSeconds) {
          const item = node.consume();
          bot.dinobotHarvestTimer = 0;
          bot.dinobotTargetNodeId = null;
          if (item) {
            bot.setCarriedItem(item);
            bot.dinobotState = 'RETURNING_TO_CRATE';
          } else {
            bot.dinobotState = 'IDLE';
          }
        }
        return;
      }

      bot.dinobotState = 'MOVING_TO_RESOURCE';
      bot.dinobotHarvestTimer = 0;
      const waypoint = computeNavigationTarget(
        { x: bot.x, y: bot.y },
        { x: node.x, y: node.y },
      );
      this.steerDinoToward(bot, waypoint.x, waypoint.y, deltaSec, 0.85);
      return;
    }

    bot.dinobotState = 'IDLE';
    bot.dinobotHarvestTimer = 0;
    bot.applyMove(0, 0, deltaSec);
  }

  private steerDinoToward(
    dino: Dinosaur,
    tx: number,
    ty: number,
    deltaSec: number,
    speedScale = 1,
  ): void {
    const dx = tx - dino.x;
    const dy = ty - dino.y;
    const len = Math.hypot(dx, dy);
    if (len < 6) {
      dino.applyMove(0, 0, deltaSec);
      return;
    }
    dino.applyMove((dx / len) * speedScale, (dy / len) * speedScale, deltaSec);
  }

  private updateEastPuzzle(deltaSec: number): void {
    const isPressed = (px: number, py: number): boolean => {
      const r = 46;
      return (
        Phaser.Math.Distance.Between(this.dino1.x, this.dino1.y, px, py) <= r ||
        Phaser.Math.Distance.Between(this.dino2.x, this.dino2.y, px, py) <= r ||
        Phaser.Math.Distance.Between(
          this.pushableRock.x,
          this.pushableRock.y,
          px,
          py,
        ) <= r
      );
    };

    const plateA = isPressed(this.plateAPos.x, this.plateAPos.y);
    const plateB = isPressed(this.plateBPos.x, this.plateBPos.y);

    this.plateASprite.setTexture(plateA ? 'plate_on' : 'plate_off');
    this.plateBSprite.setTexture(plateB ? 'plate_on' : 'plate_off');

    const evalRes = evaluatePressurePuzzle(
      this.puzzleState,
      deltaSec,
      plateA,
      plateB,
    );
    this.puzzleState = evalRes.nextState;

    if (evalRes.reward === 'MINI_DINO') {
      this.cageSprite.setTexture('cage_open');
      this.spawnSparkles(1560, 1025, 'particle_star');
      this.spawnFloatingText(1560, 960, '¡MINI-DINO LIBERADO!', '#5eead4');
      this.miniDinos.push(new MiniDino(this, 1560, 1015));
      this.dino1.dinobotHoldingPlate = false;
      this.dino2.dinobotHoldingPlate = false;
    } else if (evalRes.reward === 'GOLDEN_CHILI') {
      this.chestSprite.setTexture('chest_golden_open');
      this.spawnSparkles(1700, 1025, 'particle_star');
      this.spawnFloatingText(1700, 960, '¡CHILE DORADO +35%!', '#facc15');
      this.kitchen.spawnGroundItem(1700, 1060, {
        type: 'GOLDEN_CHILI',
        state: 'READY',
      });
      this.dino1.dinobotHoldingPlate = false;
      this.dino2.dinobotHoldingPlate = false;
    }
  }

  private updateMiniDinos(deltaSec: number): void {
    for (let i = this.miniDinos.length - 1; i >= 0; i--) {
      const m = this.miniDinos[i];
      m.update(deltaSec, this.kitchen, (x, y) => {
        this.spawnFloatingText(x, y, '¡CARNE EN MESA!', '#5eead4');
      });
      if (m.isExpired) {
        this.miniDinos.splice(i, 1);
      }
    }
  }

  private throwHat(): void {
    const fromDino = this.activeDino;
    const toDino = fromDino === this.dino1 ? this.dino2 : this.dino1;

    // Check if leaving fromDino standing on a pressure plate
    const onPlateA =
      Phaser.Math.Distance.Between(
        fromDino.x,
        fromDino.y,
        this.plateAPos.x,
        this.plateAPos.y,
      ) <= 46;
    const onPlateB =
      Phaser.Math.Distance.Between(
        fromDino.x,
        fromDino.y,
        this.plateBPos.x,
        this.plateBPos.y,
      ) <= 46;

    this.chefHat.throwTo(fromDino, toDino, () => {
      fromDino.hasHat = false;
      fromDino.dinobotHoldingPlate = onPlateA || onPlateB;
      fromDino.dinobotHarvestTimer = 0;

      // Interrupt target Dinobot AI cleanly on hat catch
      toDino.hasHat = true;
      toDino.dinobotState = 'IDLE';
      toDino.dinobotHarvestTimer = 0;
      toDino.dinobotTargetNodeId = null;
      toDino.dinobotHoldingPlate = false;
      this.clearChannel(fromDino);

      this.activeDino = toDino;
      this.cameras.main.startFollow(this.activeDino.sprite, true, 0.08, 0.08);
    });
  }

  private findNearestReadyNode(
    x: number,
    y: number,
    maxRange: number,
  ): ResourceNode | null {
    let best: ResourceNode | null = null;
    let bestDist = maxRange;
    for (const n of this.resourceNodes) {
      if (!n.ready) continue;
      const d = Phaser.Math.Distance.Between(x, y, n.x, n.y);
      if (d <= bestDist) {
        bestDist = d;
        best = n;
      }
    }
    return best;
  }

  private spawnSparkles(x: number, y: number, textureKey: string): void {
    const p = this.add.particles(x, y, textureKey, {
      speed: { min: 50, max: 140 },
      scale: { start: 1.1, end: 0 },
      lifespan: 480,
      quantity: 14,
      emitting: false,
    });
    p.setDepth(24);
    p.explode(14);
    this.time.delayedCall(550, () => p.destroy());
  }

  private spawnFloatingText(x: number, y: number, text: string, color: string): void {
    const txt = this.add
      .text(x, y, text, {
        fontSize: '16px',
        color,
        fontStyle: 'bold',
        stroke: '#0f172a',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(28);

    this.tweens.add({
      targets: txt,
      y: y - 44,
      alpha: 0,
      duration: 1100,
      ease: 'Cubic.easeOut',
      onComplete: () => txt.destroy(),
    });
  }

  private emitHudSnapshot(): void {
    const cam = this.cameras.main.worldView;
    const hatCd = this.chefHat.getCooldownRemaining();
    const toHud = (dino: Dinosaur): DinoHudSnapshot => ({
      id: dino.id,
      dinoClass: dino.dinoClass,
      hasHat: dino.hasHat,
      isDinobot: this.mode === '1P' && !dino.hasHat,
      dinobotState: dino.dinobotState,
      carriedItem: dino.carriedItem,
      abilityCooldownRemaining: dino.abilityCooldownRemaining,
      abilityCooldownTotal: dino.abilityCooldownTotal,
      hatCooldownRemaining: dino.hasHat ? hatCd : 0,
      hatCooldownTotal: GAME_CONFIG.timers.hatCooldownSeconds,
    });

    const miniRemaining = this.miniDinos.reduce(
      (max, m) => Math.max(max, m.remainingSeconds),
      0,
    );

    const snapshot: HudSnapshot = {
      mode: this.mode,
      laserCharge: this.kitchen.laserCharge,
      timeRemaining: this.timeRemaining,
      tacosDelivered: this.kitchen.tacosDelivered,
      meatStock: this.kitchen.getMeatStock(),
      meatMax: GAME_CONFIG.stocks.meatMax,
      chiliStock: this.kitchen.getChiliStock(),
      chiliMax: GAME_CONFIG.stocks.chiliMax,
      activeFires: 0,
      miniDinoRemaining: miniRemaining,
      muted: this.muted,
      dinos: [toHud(this.dino1), toHud(this.dino2)],
      alerts: [],
      cameraView: {
        x: cam.x,
        y: cam.y,
        width: cam.width,
        height: cam.height,
      },
    };
    EventBus.emitHudUpdate(snapshot);
  }

  private handleMuteToggle(): void {
    this.muted = !this.muted;
  }

  private finishGame(victory: boolean): void {
    if (this.gameEnded) {
      return;
    }
    this.gameEnded = true;

    const payload: GameEndPayload = {
      victory,
      timeRemaining: this.timeRemaining,
      tacosDelivered: this.kitchen.tacosDelivered,
      mode: this.mode,
      laserCharge: this.kitchen.laserCharge,
    };

    this.scene.stop('UIScene');
    this.scene.start('EndScene', payload);
  }
}
