import Phaser from 'phaser';
import { GAME_CONFIG } from '../config/gameConfig';
import { ChefHat } from '../entities/ChefHat';
import { Dinosaur } from '../entities/Dinosaur';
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
  }

  create(): void {
    const { width, height } = GAME_CONFIG.world;
    this.physics.world.setBounds(0, 0, width, height);

    this.buildWorldMap();
    this.buildKitchenWalls();
    this.setupKitchen();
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

    this.handleInputs(deltaSec);
    this.kitchen.update(deltaSec);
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
      const partner = this.activeDino === this.dino1 ? this.dino2 : this.dino1;
      partner.applyMove(0, 0, deltaSec);

      if (
        Phaser.Input.Keyboard.JustDown(this.keys.e) ||
        Phaser.Input.Keyboard.JustDown(this.keys.space)
      ) {
        this.kitchen.interact(this.activeDino);
      } else if (this.keys.e.isDown || this.keys.space.isDown) {
        this.kitchen.processContinuousChop(this.activeDino, deltaSec);
      }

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

    if (Phaser.Input.Keyboard.JustDown(this.keys.e)) {
      this.kitchen.interact(this.dino1);
    } else if (this.keys.e.isDown) {
      this.kitchen.processContinuousChop(this.dino1, deltaSec);
    }

    if (Phaser.Input.Keyboard.JustDown(this.keys.enter)) {
      this.kitchen.interact(this.dino2);
    } else if (this.keys.enter.isDown) {
      this.kitchen.processContinuousChop(this.dino2, deltaSec);
    }
  }

  private throwHat(): void {
    const fromDino = this.activeDino;
    const toDino = fromDino === this.dino1 ? this.dino2 : this.dino1;
    this.chefHat.throwTo(fromDino, toDino, () => {
      fromDino.hasHat = false;
      toDino.hasHat = true;
      this.activeDino = toDino;
      this.cameras.main.startFollow(this.activeDino.sprite, true, 0.08, 0.08);
    });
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
      miniDinoRemaining: 0,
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
