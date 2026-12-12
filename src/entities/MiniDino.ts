import Phaser from 'phaser';
import { GAME_CONFIG } from '../config/gameConfig';
import { computeNavigationTarget } from '../domain/dinobotBrain';
import type { KitchenSystem } from '../systems/KitchenSystem';
import type { CarriedItem, Point2D } from '../types/gameTypes';

export class MiniDino {
  private readonly scene: Phaser.Scene;
  private readonly sprite: Phaser.GameObjects.Sprite;
  private readonly itemSprite: Phaser.GameObjects.Image;
  private readonly timerBar: Phaser.GameObjects.Graphics;
  private readonly tagText: Phaser.GameObjects.Text;

  remainingSeconds: number = GAME_CONFIG.timers.miniDinoDurationSeconds;
  private carriedItem: CarriedItem | null = null;
  private targetComalId: string | null = null;
  private targetAssemblyId: string | null = null;
  private expired = false;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    this.scene = scene;
    this.sprite = scene.add.sprite(x, y, 'mini_dino_0').setDepth(11);
    this.sprite.play('walk_minidino');

    this.itemSprite = scene.add
      .image(x, y - 8, 'item_meat_cooked')
      .setScale(0.85)
      .setDepth(13)
      .setVisible(false);

    this.timerBar = scene.add.graphics().setDepth(16);
    this.tagText = scene.add
      .text(x, y + 22, 'MINI-DINO', {
        fontSize: '10px',
        color: '#5eead4',
        fontStyle: 'bold',
        stroke: '#0f172a',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(16);
  }

  get isExpired(): boolean {
    return this.expired;
  }

  update(
    deltaSec: number,
    kitchen: KitchenSystem,
    onDeliver: (x: number, y: number) => void,
  ): void {
    if (this.expired) {
      return;
    }

    this.remainingSeconds = Math.max(0, this.remainingSeconds - deltaSec);
    if (this.remainingSeconds <= 0) {
      this.expire();
      return;
    }

    let destination: Point2D = { x: 1000, y: 840 };

    if (!this.carriedItem) {
      const comal = kitchen.getCookedComalForMiniDino();
      if (comal) {
        this.targetComalId = comal.id;
        destination = { x: comal.x + 36, y: comal.y };
        const dist = Phaser.Math.Distance.Between(
          this.sprite.x,
          this.sprite.y,
          comal.x,
          comal.y,
        );
        if (dist <= 62 && this.targetComalId) {
          const picked = kitchen.takeCookedMeatFromComal(this.targetComalId);
          if (picked) {
            this.carriedItem = picked;
            this.itemSprite.setVisible(true);
            this.targetComalId = null;
          }
        }
      }
    } else {
      const assembly = kitchen.getAssemblyNeedingMeat();
      if (assembly) {
        this.targetAssemblyId = assembly.id;
        destination = { x: assembly.x - 36, y: assembly.y };
        const dist = Phaser.Math.Distance.Between(
          this.sprite.x,
          this.sprite.y,
          assembly.x,
          assembly.y,
        );
        if (dist <= 64 && this.targetAssemblyId) {
          const placed = kitchen.placeCookedMeatOnAssembly(
            this.targetAssemblyId,
            this.carriedItem,
          );
          if (placed) {
            this.carriedItem = null;
            this.itemSprite.setVisible(false);
            this.targetAssemblyId = null;
            onDeliver(assembly.x, assembly.y - 26);
          }
        }
      } else {
        destination = { x: 1120, y: 750 };
      }
    }

    const waypoint = computeNavigationTarget(
      { x: this.sprite.x, y: this.sprite.y },
      destination,
    );
    const dx = waypoint.x - this.sprite.x;
    const dy = waypoint.y - this.sprite.y;
    const len = Math.hypot(dx, dy);

    if (len > 8) {
      const speed = 235;
      this.sprite.x += (dx / len) * speed * deltaSec;
      this.sprite.y += (dy / len) * speed * deltaSec;
      this.sprite.setFlipX(dx < 0);
    }

    this.itemSprite.setPosition(
      this.sprite.x + (this.sprite.flipX ? -12 : 12),
      this.sprite.y,
    );
    this.tagText.setPosition(this.sprite.x, this.sprite.y + 22);

    this.timerBar.clear();
    const ratio = Phaser.Math.Clamp(
      this.remainingSeconds / GAME_CONFIG.timers.miniDinoDurationSeconds,
      0,
      1,
    );
    this.timerBar.fillStyle(0x0f172a, 0.85);
    this.timerBar.fillRoundedRect(this.sprite.x - 18, this.sprite.y - 26, 36, 5, 2);
    this.timerBar.fillStyle(0x2dd4bf, 1);
    this.timerBar.fillRoundedRect(
      this.sprite.x - 17,
      this.sprite.y - 25,
      34 * ratio,
      3,
      2,
    );
  }

  private expire(): void {
    this.expired = true;
    const poof = this.scene.add.particles(this.sprite.x, this.sprite.y, 'particle_star', {
      speed: { min: 40, max: 120 },
      scale: { start: 0.9, end: 0 },
      lifespan: 450,
      quantity: 12,
      emitting: false,
    });
    poof.setDepth(20);
    poof.explode(12);
    this.scene.time.delayedCall(550, () => poof.destroy());
    this.destroy();
  }

  destroy(): void {
    this.sprite.destroy();
    this.itemSprite.destroy();
    this.timerBar.destroy();
    this.tagText.destroy();
  }
}
