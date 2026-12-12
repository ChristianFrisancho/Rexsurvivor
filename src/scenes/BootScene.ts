import Phaser from 'phaser';
import { GAME_CONFIG } from '../config/gameConfig';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene');
  }

  create(): void {
    this.generateDinoTextures();
    this.generateHatTextures();
    this.generateTerrainTextures();
    this.generateStationTextures();
    this.generateItemTextures();
    this.generateExteriorPoiTextures();
    this.generateCreatureAndHazardTextures();
    this.generateParticleAndMeteorTextures();
    this.registerAnimations();

    this.scene.start('MenuScene');
  }

  private createTexture(key: string, width: number, height: number, draw: (g: Phaser.GameObjects.Graphics) => void): void {
    if (this.textures.exists(key)) {
      return;
    }
    const g = this.add.graphics();
    g.setVisible(false);
    draw(g);
    g.generateTexture(key, width, height);
    g.destroy();
  }

  private generateDinoTextures(): void {
    const drawVelociraptor = (legOffset: number) => (g: Phaser.GameObjects.Graphics) => {
      // Tail
      g.fillStyle(0x2b8a00, 1);
      g.fillTriangle(4, 34, 22, 28, 18, 42);
      // Legs
      g.fillStyle(0x257300, 1);
      g.fillRoundedRect(18, 42 + legOffset, 7, 10, 3);
      g.fillRoundedRect(31, 42 - legOffset, 7, 10, 3);
      // Body
      g.fillStyle(GAME_CONFIG.colors.velociraptor, 1);
      g.fillEllipse(28, 34, 26, 22);
      // Stripes
      g.fillStyle(0x70e000, 1);
      g.fillRoundedRect(19, 27, 5, 11, 2);
      g.fillRoundedRect(26, 25, 5, 10, 2);
      // Head & Snout
      g.fillStyle(GAME_CONFIG.colors.velociraptor, 1);
      g.fillEllipse(35, 19, 24, 17);
      // Head crest
      g.fillStyle(0x9ef01a, 1);
      g.fillTriangle(24, 12, 31, 6, 34, 13);
      // Expressive Eye
      g.fillStyle(0xffffff, 1);
      g.fillCircle(39, 17, 4.2);
      g.fillStyle(0x0f172a, 1);
      g.fillCircle(40.5, 17, 2.2);
      // Tiny claw arms
      g.fillStyle(0x70e000, 1);
      g.fillRoundedRect(37, 29, 7, 4, 2);
    };

    this.createTexture('dino_velociraptor_0', 56, 56, drawVelociraptor(2));
    this.createTexture('dino_velociraptor_1', 56, 56, drawVelociraptor(-2));

    const drawTriceratops = (legOffset: number) => (g: Phaser.GameObjects.Graphics) => {
      // Tail
      g.fillStyle(0x1d4ed8, 1);
      g.fillTriangle(5, 36, 18, 30, 16, 42);
      // Legs
      g.fillStyle(0x1e40af, 1);
      g.fillRoundedRect(16, 42 + legOffset, 8, 10, 3);
      g.fillRoundedRect(32, 42 - legOffset, 8, 10, 3);
      // Sturdy body
      g.fillStyle(GAME_CONFIG.colors.triceratops, 1);
      g.fillEllipse(27, 34, 30, 24);
      // Frill
      g.fillStyle(0x1d4ed8, 1);
      g.fillCircle(31, 18, 13);
      g.fillStyle(0x93c5fd, 1);
      g.fillCircle(24, 12, 2.2);
      g.fillCircle(31, 9, 2.2);
      g.fillCircle(38, 12, 2.2);
      // Head
      g.fillStyle(0x3b82f6, 1);
      g.fillEllipse(37, 22, 22, 16);
      // Three horns
      g.fillStyle(0xfef3c7, 1);
      g.fillTriangle(35, 13, 45, 7, 39, 17);
      g.fillTriangle(45, 19, 53, 16, 45, 23);
      // Eye
      g.fillStyle(0xffffff, 1);
      g.fillCircle(39, 20, 4);
      g.fillStyle(0x0f172a, 1);
      g.fillCircle(40, 20, 2);
    };

    this.createTexture('dino_triceratops_0', 56, 56, drawTriceratops(2));
    this.createTexture('dino_triceratops_1', 56, 56, drawTriceratops(-2));

    const drawPyroraptor = (legOffset: number) => (g: Phaser.GameObjects.Graphics) => {
      // Flame tail feathers
      g.fillStyle(0xf97316, 1);
      g.fillTriangle(2, 28, 19, 30, 11, 41);
      g.fillStyle(0xfacc15, 1);
      g.fillTriangle(4, 34, 18, 35, 13, 44);
      // Legs
      g.fillStyle(0xb91c1c, 1);
      g.fillRoundedRect(18, 42 + legOffset, 7, 10, 3);
      g.fillRoundedRect(31, 42 - legOffset, 7, 10, 3);
      // Body
      g.fillStyle(GAME_CONFIG.colors.pyroraptor, 1);
      g.fillEllipse(28, 34, 26, 22);
      // Belly
      g.fillStyle(0xfca5a5, 1);
      g.fillEllipse(30, 37, 14, 12);
      // Head
      g.fillStyle(GAME_CONFIG.colors.pyroraptor, 1);
      g.fillEllipse(35, 19, 23, 17);
      // Fiery plume crest
      g.fillStyle(0xf97316, 1);
      g.fillTriangle(22, 13, 29, 4, 34, 13);
      g.fillStyle(0xfacc15, 1);
      g.fillTriangle(27, 11, 33, 5, 37, 12);
      // Eye
      g.fillStyle(0xfef08a, 1);
      g.fillCircle(39, 17, 4.2);
      g.fillStyle(0x111827, 1);
      g.fillCircle(40.5, 17, 2.2);
    };

    this.createTexture('dino_pyroraptor_0', 56, 56, drawPyroraptor(2));
    this.createTexture('dino_pyroraptor_1', 56, 56, drawPyroraptor(-2));
  }

  private generateHatTextures(): void {
    this.createTexture('chef_hat', 36, 32, (g) => {
      // Fluffy white toque puffs
      g.fillStyle(0xe2e8f0, 1);
      g.fillCircle(10, 12, 8);
      g.fillCircle(26, 12, 8);
      g.fillCircle(18, 9, 10);
      g.fillStyle(0xffffff, 1);
      g.fillCircle(11, 11, 7);
      g.fillCircle(25, 11, 7);
      g.fillCircle(18, 8, 9);
      // Hat band
      g.fillStyle(0xf8fafc, 1);
      g.fillRoundedRect(8, 16, 20, 11, 3);
      g.lineStyle(1.5, 0xcbd5e1, 1);
      g.strokeRoundedRect(8, 16, 20, 11, 3);
      g.lineBetween(14, 16, 14, 26);
      g.lineBetween(22, 16, 22, 26);
    });

    this.createTexture('hat_shadow', 32, 14, (g) => {
      g.fillStyle(0x000000, 0.45);
      g.fillEllipse(16, 7, 28, 11);
    });
  }

  private generateTerrainTextures(): void {
    const s = GAME_CONFIG.world.tileSize;

    this.createTexture('tile_kitchen', s, s, (g) => {
      const half = s / 2;
      g.fillStyle(GAME_CONFIG.colors.kitchenFloorA, 1);
      g.fillRect(0, 0, half, half);
      g.fillRect(half, half, half, half);
      g.fillStyle(GAME_CONFIG.colors.kitchenFloorB, 1);
      g.fillRect(half, 0, half, half);
      g.fillRect(0, half, half, half);
      g.lineStyle(1, 0xd4a36a, 0.55);
      g.strokeRect(0, 0, s, s);
    });

    this.createTexture('tile_volcanic', s, s, (g) => {
      g.fillStyle(GAME_CONFIG.colors.volcanicFloor, 1);
      g.fillRect(0, 0, s, s);
      g.fillStyle(0x6d3b32, 0.7);
      g.fillCircle(12, 16, 5);
      g.fillCircle(35, 34, 6);
      g.fillStyle(0xea580c, 0.28);
      g.fillCircle(30, 12, 2.5);
      g.fillCircle(14, 38, 2);
    });

    this.createTexture('tile_ruins', s, s, (g) => {
      g.fillStyle(GAME_CONFIG.colors.ruinsFloor, 1);
      g.fillRect(0, 0, s, s);
      g.lineStyle(1.5, 0x475569, 0.7);
      g.strokeRect(2, 2, s - 4, s - 4);
      g.fillStyle(0x64748b, 0.5);
      g.fillRect(8, 8, 12, 8);
      g.fillStyle(0x4d7c0f, 0.35);
      g.fillCircle(36, 36, 5);
    });

    this.createTexture('tile_danger', s, s, (g) => {
      g.fillStyle(GAME_CONFIG.colors.dangerFloor, 1);
      g.fillRect(0, 0, s, s);
      g.fillStyle(0x3f6212, 0.55);
      g.fillTriangle(10, 20, 14, 10, 18, 20);
      g.fillTriangle(32, 38, 36, 28, 40, 38);
      g.fillStyle(0x1f2937, 0.35);
      g.fillCircle(26, 16, 4);
    });

    this.createTexture('wall_stone', s, s, (g) => {
      g.fillStyle(0x374151, 1);
      g.fillRect(0, 0, s, s);
      g.fillStyle(GAME_CONFIG.colors.stoneWall, 1);
      g.fillRoundedRect(3, 3, s - 6, s - 8, 6);
      g.fillStyle(0x9ca3af, 0.55);
      g.fillRoundedRect(6, 5, s - 12, 8, 3);
      g.lineStyle(2, 0x1f2937, 0.85);
      g.strokeRoundedRect(2, 2, s - 4, s - 4, 6);
    });
  }

  private generateStationTextures(): void {
    const drawBaseCrate = (g: Phaser.GameObjects.Graphics, accent: number) => {
      g.fillStyle(0x78350f, 1);
      g.fillRoundedRect(2, 2, 48, 48, 8);
      g.fillStyle(0xb45309, 1);
      g.fillRoundedRect(6, 6, 40, 40, 6);
      g.fillStyle(accent, 1);
      g.fillRoundedRect(12, 12, 28, 28, 5);
      g.lineStyle(2, 0x451a03, 1);
      g.strokeRoundedRect(2, 2, 48, 48, 8);
    };

    this.createTexture('station_tortilla', 52, 52, (g) => {
      drawBaseCrate(g, 0xfef08a);
      g.fillStyle(0xfde047, 1);
      g.fillCircle(26, 26, 10);
      g.lineStyle(1.5, 0xca8a04, 1);
      g.strokeCircle(26, 26, 10);
    });

    this.createTexture('station_meat', 52, 52, (g) => {
      drawBaseCrate(g, 0xfca5a5);
      g.fillStyle(0xef4444, 1);
      g.fillEllipse(26, 26, 18, 12);
      g.fillStyle(0xffffff, 1);
      g.fillCircle(31, 25, 3);
    });

    this.createTexture('station_chili', 52, 52, (g) => {
      drawBaseCrate(g, 0xbef264);
      g.fillStyle(0xdc2626, 1);
      g.fillEllipse(26, 28, 16, 8);
      g.fillStyle(0x16a34a, 1);
      g.fillRect(24, 18, 4, 6);
    });

    this.createTexture('station_chop', 52, 52, (g) => {
      g.fillStyle(0x475569, 1);
      g.fillRoundedRect(2, 2, 48, 48, 8);
      g.fillStyle(0xd97706, 1);
      g.fillRoundedRect(7, 8, 38, 34, 5);
      g.fillStyle(0xe2e8f0, 1);
      g.fillRoundedRect(32, 12, 6, 20, 2);
      g.fillStyle(0x1e293b, 1);
      g.fillRect(33, 30, 4, 8);
    });

    this.createTexture('station_comal', 52, 52, (g) => {
      g.fillStyle(0x334155, 1);
      g.fillRoundedRect(2, 2, 48, 48, 8);
      g.fillStyle(0x1e293b, 1);
      g.fillCircle(26, 26, 18);
      g.lineStyle(2, 0xf97316, 0.85);
      g.strokeCircle(26, 26, 14);
      g.fillStyle(0xf97316, 0.45);
      g.fillCircle(26, 26, 7);
    });

    this.createTexture('station_assembly', 52, 52, (g) => {
      g.fillStyle(0x64748b, 1);
      g.fillRoundedRect(2, 2, 48, 48, 8);
      g.fillStyle(0xf1f5f9, 1);
      g.fillRoundedRect(6, 6, 40, 40, 6);
      g.lineStyle(2, 0x38bdf8, 0.8);
      g.strokeCircle(26, 26, 13);
    });

    this.createTexture('station_trash', 52, 52, (g) => {
      g.fillStyle(0x1f2937, 1);
      g.fillRoundedRect(6, 6, 40, 40, 8);
      g.fillStyle(0x4b5563, 1);
      g.fillCircle(26, 26, 14);
      g.lineStyle(2, 0x9ca3af, 1);
      g.lineBetween(18, 20, 18, 32);
      g.lineBetween(26, 20, 26, 32);
      g.lineBetween(34, 20, 34, 32);
    });

    this.createTexture('station_extinguisher', 52, 52, (g) => {
      g.fillStyle(0x334155, 1);
      g.fillRoundedRect(4, 4, 44, 44, 8);
      g.lineStyle(2, 0xef4444, 1);
      g.strokeRoundedRect(6, 6, 40, 40, 6);
      g.fillStyle(0xdc2626, 0.35);
      g.fillCircle(26, 26, 13);
    });

    this.createTexture('station_laser_core', 88, 88, (g) => {
      g.fillStyle(0x0f172a, 1);
      g.fillCircle(44, 44, 40);
      g.lineStyle(4, 0x38bdf8, 1);
      g.strokeCircle(44, 44, 36);
      g.fillStyle(0x1e293b, 1);
      g.fillCircle(44, 44, 26);
      g.fillStyle(0x0ea5e9, 0.75);
      g.fillCircle(44, 44, 14);
      g.fillStyle(0xe0f2fe, 1);
      g.fillCircle(44, 44, 6);
    });
  }

  private generateItemTextures(): void {
    this.createTexture('item_tortilla', 28, 28, (g) => {
      g.fillStyle(0xfef08a, 1);
      g.fillCircle(14, 14, 11);
      g.fillStyle(0xfde047, 1);
      g.fillCircle(12, 12, 3);
      g.fillCircle(17, 16, 2);
    });

    this.createTexture('item_meat_raw', 28, 28, (g) => {
      g.fillStyle(0xef4444, 1);
      g.fillEllipse(14, 14, 20, 14);
      g.fillStyle(0xfecaca, 1);
      g.fillCircle(18, 13, 3.5);
    });

    this.createTexture('item_meat_chopped', 28, 28, (g) => {
      g.fillStyle(0xf87171, 1);
      g.fillCircle(10, 11, 5);
      g.fillCircle(18, 12, 5);
      g.fillCircle(14, 18, 5);
    });

    this.createTexture('item_meat_cooked', 28, 28, (g) => {
      g.fillStyle(0x92400e, 1);
      g.fillEllipse(14, 14, 20, 14);
      g.lineStyle(2, 0x451a03, 1);
      g.lineBetween(9, 10, 12, 18);
      g.lineBetween(15, 10, 18, 18);
    });

    this.createTexture('item_meat_burned', 28, 28, (g) => {
      g.fillStyle(0x1f2937, 1);
      g.fillEllipse(14, 14, 20, 14);
      g.fillStyle(0x4b5563, 1);
      g.fillCircle(11, 12, 3);
      g.fillCircle(17, 16, 3);
    });

    this.createTexture('item_chili_raw', 28, 28, (g) => {
      g.fillStyle(0xdc2626, 1);
      g.fillEllipse(14, 16, 18, 9);
      g.fillStyle(0x16a34a, 1);
      g.fillRect(12, 6, 4, 6);
    });

    this.createTexture('item_chili_chopped', 28, 28, (g) => {
      g.fillStyle(0xdc2626, 1);
      g.fillCircle(9, 13, 4);
      g.fillCircle(19, 13, 4);
      g.fillCircle(14, 19, 4);
      g.fillStyle(0x22c55e, 1);
      g.fillCircle(14, 10, 2.5);
    });

    this.createTexture('item_taco_classic', 28, 28, (g) => {
      // Meat + Chili filling
      g.fillStyle(0x78350f, 1);
      g.fillRoundedRect(5, 8, 18, 10, 4);
      g.fillStyle(0x22c55e, 1);
      g.fillCircle(11, 10, 3);
      g.fillStyle(0xef4444, 1);
      g.fillCircle(17, 10, 3);
      // Shell
      g.fillStyle(0xfacc15, 1);
      g.fillEllipse(14, 17, 22, 13);
    });

    this.createTexture('item_taco_spicy', 28, 28, (g) => {
      g.fillStyle(0xf97316, 1);
      g.fillCircle(14, 14, 13);
      g.fillStyle(0x78350f, 1);
      g.fillRoundedRect(5, 8, 18, 10, 4);
      g.fillStyle(0xdc2626, 1);
      g.fillCircle(10, 9, 3.2);
      g.fillCircle(18, 9, 3.2);
      g.fillStyle(0xfef08a, 1);
      g.fillEllipse(14, 17, 22, 13);
    });

    this.createTexture('item_golden_chili', 28, 28, (g) => {
      g.fillStyle(0xfacc15, 1);
      g.fillEllipse(14, 16, 20, 10);
      g.fillStyle(0xfef08a, 1);
      g.fillCircle(11, 15, 3);
      g.fillStyle(0x22c55e, 1);
      g.fillRect(12, 5, 4, 6);
    });

    this.createTexture('item_extinguisher', 28, 28, (g) => {
      g.fillStyle(0xdc2626, 1);
      g.fillRoundedRect(9, 8, 11, 16, 4);
      g.fillStyle(0x1f2937, 1);
      g.fillRect(12, 4, 5, 4);
      g.fillRect(19, 7, 5, 3);
      g.fillStyle(0xf8fafc, 1);
      g.fillRect(11, 13, 7, 5);
    });
  }

  private generateExteriorPoiTextures(): void {
    this.createTexture('bush_chili_full', 52, 52, (g) => {
      g.fillStyle(0x15803d, 1);
      g.fillCircle(20, 28, 14);
      g.fillCircle(32, 28, 14);
      g.fillCircle(26, 20, 15);
      g.fillStyle(0xdc2626, 1);
      g.fillCircle(18, 24, 4);
      g.fillCircle(30, 20, 4);
      g.fillCircle(28, 32, 4);
    });

    this.createTexture('bush_chili_empty', 52, 52, (g) => {
      g.fillStyle(0x3f6212, 0.8);
      g.fillCircle(20, 28, 13);
      g.fillCircle(32, 28, 13);
      g.fillCircle(26, 21, 13);
    });

    this.createTexture('nest_meat_full', 52, 52, (g) => {
      g.fillStyle(0x78350f, 1);
      g.fillCircle(26, 28, 20);
      g.fillStyle(0x92400e, 1);
      g.fillCircle(26, 26, 15);
      g.fillStyle(0xef4444, 1);
      g.fillEllipse(26, 26, 18, 12);
      g.fillStyle(0xfef2f2, 1);
      g.fillCircle(31, 25, 3);
    });

    this.createTexture('nest_meat_empty', 52, 52, (g) => {
      g.fillStyle(0x57534e, 1);
      g.fillCircle(26, 28, 19);
      g.fillStyle(0x44403c, 1);
      g.fillCircle(26, 26, 13);
    });

    this.createTexture('totem_mutation', 60, 68, (g) => {
      g.fillStyle(0x4c1d95, 1);
      g.fillRoundedRect(12, 8, 36, 54, 8);
      g.fillStyle(0x7c3aed, 1);
      g.fillRoundedRect(16, 12, 28, 14, 4);
      g.fillStyle(0x38bdf8, 1);
      g.fillCircle(24, 19, 3);
      g.fillCircle(36, 19, 3);
      g.fillStyle(0xa78bfa, 1);
      g.fillRoundedRect(16, 30, 28, 14, 4);
      g.fillStyle(0xfacc15, 1);
      g.fillCircle(30, 37, 4);
      g.fillStyle(0xc4b5fd, 1);
      g.fillRoundedRect(18, 48, 24, 10, 3);
    });

    this.createTexture('plate_off', 56, 56, (g) => {
      g.fillStyle(0x475569, 1);
      g.fillRoundedRect(4, 4, 48, 48, 8);
      g.fillStyle(0x94a3b8, 1);
      g.fillRoundedRect(10, 10, 36, 36, 5);
    });

    this.createTexture('plate_on', 56, 56, (g) => {
      g.fillStyle(0x166534, 1);
      g.fillRoundedRect(4, 4, 48, 48, 8);
      g.fillStyle(0x4ade80, 1);
      g.fillRoundedRect(10, 10, 36, 36, 5);
    });

    this.createTexture('pushable_rock', 48, 48, (g) => {
      g.fillStyle(0x57534e, 1);
      g.fillCircle(24, 24, 21);
      g.fillStyle(0x78716c, 1);
      g.fillCircle(22, 20, 16);
      g.fillStyle(0xa8a29e, 0.7);
      g.fillCircle(17, 15, 6);
    });

    this.createTexture('cage_closed', 60, 60, (g) => {
      g.fillStyle(0x334155, 1);
      g.fillRoundedRect(4, 4, 52, 52, 6);
      g.lineStyle(4, 0x94a3b8, 1);
      g.strokeRoundedRect(6, 6, 48, 48, 6);
      g.lineBetween(18, 6, 18, 54);
      g.lineBetween(30, 6, 30, 54);
      g.lineBetween(42, 6, 42, 54);
    });

    this.createTexture('cage_open', 60, 60, (g) => {
      g.lineStyle(3, 0x64748b, 0.5);
      g.strokeRoundedRect(6, 6, 48, 48, 6);
    });

    this.createTexture('chest_golden_closed', 52, 48, (g) => {
      g.fillStyle(0x92400e, 1);
      g.fillRoundedRect(4, 8, 44, 34, 6);
      g.fillStyle(0xfacc15, 1);
      g.fillRect(4, 19, 44, 6);
      g.fillRect(22, 16, 8, 12);
    });

    this.createTexture('chest_golden_open', 52, 48, (g) => {
      g.fillStyle(0x78350f, 1);
      g.fillRoundedRect(4, 16, 44, 26, 6);
      g.fillStyle(0xfef08a, 0.65);
      g.fillEllipse(26, 16, 30, 12);
    });
  }

  private generateCreatureAndHazardTextures(): void {
    const drawPtero = (wingUp: boolean) => (g: Phaser.GameObjects.Graphics) => {
      const wy = wingUp ? 8 : 34;
      g.fillStyle(0x7e22ce, 1);
      g.fillTriangle(4, wy, 28, 22, 24, 30);
      g.fillTriangle(60, wy, 36, 22, 40, 30);
      // Body
      g.fillStyle(0x9333ea, 1);
      g.fillEllipse(32, 26, 16, 24);
      // Beak & crest
      g.fillStyle(0xf59e0b, 1);
      g.fillTriangle(29, 36, 35, 36, 32, 50);
      g.fillStyle(0xc084fc, 1);
      g.fillTriangle(30, 14, 34, 14, 32, 4);
      // Eyes
      g.fillStyle(0xfef08a, 1);
      g.fillCircle(29, 22, 2);
      g.fillCircle(35, 22, 2);
    };

    this.createTexture('pterodactyl_0', 64, 54, drawPtero(true));
    this.createTexture('pterodactyl_1', 64, 54, drawPtero(false));

    this.createTexture('pterodactyl_shadow', 54, 24, (g) => {
      g.fillStyle(0x000000, 0.35);
      g.fillEllipse(27, 12, 48, 18);
    });

    const drawMiniDino = (legOffset: number) => (g: Phaser.GameObjects.Graphics) => {
      g.fillStyle(0x2dd4bf, 1);
      g.fillEllipse(18, 22, 16, 14);
      g.fillEllipse(22, 13, 14, 11);
      g.fillStyle(0x0f766e, 1);
      g.fillRect(13, 27 + legOffset, 4, 6);
      g.fillRect(20, 27 - legOffset, 4, 6);
      g.fillStyle(0xffffff, 1);
      g.fillCircle(24, 12, 2.8);
      g.fillStyle(0x0f172a, 1);
      g.fillCircle(25, 12, 1.5);
    };

    this.createTexture('mini_dino_0', 36, 36, drawMiniDino(1.5));
    this.createTexture('mini_dino_1', 36, 36, drawMiniDino(-1.5));

    const drawFire = (shift: number) => (g: Phaser.GameObjects.Graphics) => {
      g.fillStyle(0xef4444, 0.9);
      g.fillTriangle(8, 42, 24 + shift, 4, 40, 42);
      g.fillStyle(0xf97316, 0.95);
      g.fillTriangle(12, 42, 24 - shift, 12, 36, 42);
      g.fillStyle(0xfacc15, 1);
      g.fillTriangle(17, 42, 24 + shift * 0.5, 22, 31, 42);
    };

    this.createTexture('fire_0', 48, 48, drawFire(3));
    this.createTexture('fire_1', 48, 48, drawFire(-3));
  }

  private generateParticleAndMeteorTextures(): void {
    this.createTexture('particle_spark', 10, 10, (g) => {
      g.fillStyle(0x38bdf8, 1);
      g.fillCircle(5, 5, 4);
      g.fillStyle(0xffffff, 1);
      g.fillCircle(5, 5, 2);
    });

    this.createTexture('particle_fire', 12, 12, (g) => {
      g.fillStyle(0xf97316, 1);
      g.fillCircle(6, 6, 5);
      g.fillStyle(0xfef08a, 1);
      g.fillCircle(6, 6, 2.5);
    });

    this.createTexture('particle_foam', 12, 12, (g) => {
      g.fillStyle(0xffffff, 0.95);
      g.fillCircle(6, 6, 5);
    });

    this.createTexture('particle_leaf', 10, 10, (g) => {
      g.fillStyle(0x4ade80, 1);
      g.fillEllipse(5, 5, 8, 5);
    });

    this.createTexture('particle_star', 14, 14, (g) => {
      g.fillStyle(0xfacc15, 1);
      g.fillCircle(7, 7, 5);
      g.fillStyle(0xffffff, 1);
      g.fillRect(6, 1, 2, 12);
      g.fillRect(1, 6, 12, 2);
    });

    this.createTexture('meteor_sprite', 96, 96, (g) => {
      g.fillStyle(0x9a3412, 1);
      g.fillCircle(48, 48, 40);
      g.fillStyle(0x57534e, 1);
      g.fillCircle(46, 46, 34);
      g.fillStyle(0x44403c, 1);
      g.fillCircle(35, 36, 9);
      g.fillCircle(58, 55, 11);
      g.fillCircle(56, 32, 6);
      g.lineStyle(4, 0xf97316, 0.85);
      g.strokeCircle(48, 48, 41);
    });
  }

  private registerAnimations(): void {
    const ensureAnim = (key: string, frames: string[], frameRate: number) => {
      if (this.anims.exists(key)) {
        return;
      }
      this.anims.create({
        key,
        frames: frames.map((f) => ({ key: f })),
        frameRate,
        repeat: -1,
      });
    };

    ensureAnim('walk_velociraptor', ['dino_velociraptor_0', 'dino_velociraptor_1'], 8);
    ensureAnim('walk_triceratops', ['dino_triceratops_0', 'dino_triceratops_1'], 7);
    ensureAnim('walk_pyroraptor', ['dino_pyroraptor_0', 'dino_pyroraptor_1'], 8);
    ensureAnim('fly_pterodactyl', ['pterodactyl_0', 'pterodactyl_1'], 8);
    ensureAnim('walk_minidino', ['mini_dino_0', 'mini_dino_1'], 8);
    ensureAnim('burn_fire', ['fire_0', 'fire_1'], 8);
  }
}
