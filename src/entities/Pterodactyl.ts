import Phaser from 'phaser';
import { GAME_CONFIG } from '../config/gameConfig';
import { getItemTextureKey } from './itemVisuals';
import type { KitchenSystem } from '../systems/KitchenSystem';
import type { CarriedItem, OffscreenAlert, Point2D } from '../types/gameTypes';

type PteroState = 'APPROACHING' | 'SWOOPING' | 'ESCAPING' | 'FLEEING';

export interface PteroTarget {
  kind: 'ASSEMBLY_TACO' | 'GROUND_ITEM' | 'CRATE';
  id: string;
  x: number;
  y: number;
}

export class Pterodactyl {
  private readonly scene: Phaser.Scene;
  private readonly sprite: Phaser.GameObjects.Sprite;
  private readonly shadow: Phaser.GameObjects.Image;
  private readonly lootSprite: Phaser.GameObjects.Image;

  readonly id: string;
  private state: PteroState = 'APPROACHING';
  private target: PteroTarget | null = null;
  private stolenItem: CarriedItem | null = null;
  private swoopTimer = 0;
  private escapeTarget: Point2D;
  finished = false;

  constructor(
    scene: Phaser.Scene,
    id: string,
    spawnPos: Point2D,
    initialTarget: PteroTarget | null,
  ) {
    this.scene = scene;
    this.id = id;
    this.target = initialTarget;
    this.escapeTarget = this.pickEscapeEdge(spawnPos.x, spawnPos.y);

    this.shadow = scene.add
      .image(spawnPos.x + 10, spawnPos.y + 40, 'pterodactyl_shadow')
      .setDepth(20);

    this.sprite = scene.add
      .sprite(spawnPos.x, spawnPos.y, 'pterodactyl_0')
      .setDepth(26);
    this.sprite.play('fly_pterodactyl');

    this.lootSprite = scene.add
      .image(spawnPos.x, spawnPos.y + 18, 'item_taco_classic')
      .setDepth(25)
      .setVisible(false);
  }

  get x(): number {
    return this.sprite.x;
  }

  get y(): number {
    return this.sprite.y;
  }

  getAlert(): OffscreenAlert {
    return {
      id: this.id,
      kind: 'PTERODACTYL',
      worldX: this.sprite.x,
      worldY: this.sprite.y,
      label: '🦅 PTERODÁCTILO',
    };
  }

  update(
    deltaSec: number,
    kitchen: KitchenSystem,
    onSteal: (x: number, y: number) => void,
  ): void {
    if (this.finished) {
      return;
    }

    if (this.state === 'APPROACHING') {
      if (!this.target) {
        this.target = kitchen.findPterodactylLootTarget();
      }
      if (!this.target) {
        this.state = 'ESCAPING';
        return;
      }

      const dist = Phaser.Math.Distance.Between(
        this.sprite.x,
        this.sprite.y,
        this.target.x,
        this.target.y - 16,
      );
      if (dist <= 36) {
        this.state = 'SWOOPING';
        this.swoopTimer = 0.32;
        return;
      }
      this.moveToward(
        this.target.x,
        this.target.y - 16,
        GAME_CONFIG.hazards.pterodactylSpeed,
        deltaSec,
      );
      return;
    }

    if (this.state === 'SWOOPING') {
      this.swoopTimer -= deltaSec;
      this.shadow.setScale(0.75);
      if (this.swoopTimer <= 0) {
        if (this.target) {
          const item = kitchen.stealLootAtTarget(this.target);
          if (item) {
            this.stolenItem = item;
            const tex = getItemTextureKey(item);
            if (tex) {
              this.lootSprite.setTexture(tex).setVisible(true);
            }
            onSteal(this.sprite.x, this.sprite.y);
          }
        }
        this.escapeTarget = this.pickEscapeEdge(this.sprite.x, this.sprite.y);
        this.state = 'ESCAPING';
        this.shadow.setScale(1);
      }
      return;
    }

    const speed =
      this.state === 'FLEEING'
        ? GAME_CONFIG.hazards.pterodactylFleeSpeed
        : GAME_CONFIG.hazards.pterodactylSpeed;
    this.moveToward(this.escapeTarget.x, this.escapeTarget.y, speed, deltaSec);

    if (
      this.sprite.x < -70 ||
      this.sprite.x > GAME_CONFIG.world.width + 70 ||
      this.sprite.y < -70 ||
      this.sprite.y > GAME_CONFIG.world.height + 70
    ) {
      this.finished = true;
      this.destroy();
    }
  }

  repelIfNear(
    x: number,
    y: number,
    rangePx: number,
    onDropLoot: (dropX: number, dropY: number, item: CarriedItem | null) => void,
  ): boolean {
    if (this.state === 'FLEEING' || this.finished) {
      return false;
    }
    const dist = Phaser.Math.Distance.Between(x, y, this.sprite.x, this.sprite.y);
    if (dist > rangePx) {
      return false;
    }

    const dropped = this.stolenItem;
    this.stolenItem = null;
    this.lootSprite.setVisible(false);

    const dropX = Phaser.Math.Clamp(this.sprite.x, 120, GAME_CONFIG.world.width - 120);
    const dropY = Phaser.Math.Clamp(this.sprite.y + 18, 120, GAME_CONFIG.world.height - 120);
    onDropLoot(dropX, dropY, dropped);

    const stars = this.scene.add.particles(this.sprite.x, this.sprite.y, 'particle_star', {
      speed: { min: 70, max: 180 },
      scale: { start: 1.2, end: 0 },
      lifespan: 450,
      quantity: 14,
      emitting: false,
    });
    stars.setDepth(27);
    stars.explode(14);
    this.scene.time.delayedCall(520, () => stars.destroy());

    this.escapeTarget = this.pickEscapeEdge(this.sprite.x, this.sprite.y);
    this.state = 'FLEEING';
    return true;
  }

  private moveToward(tx: number, ty: number, speed: number, deltaSec: number): void {
    const dx = tx - this.sprite.x;
    const dy = ty - this.sprite.y;
    const len = Math.hypot(dx, dy);
    if (len > 1) {
      this.sprite.x += (dx / len) * speed * deltaSec;
      this.sprite.y += (dy / len) * speed * deltaSec;
      this.sprite.setFlipX(dx < 0);
    }
    this.shadow.setPosition(this.sprite.x + 8, this.sprite.y + 42);
    this.lootSprite.setPosition(this.sprite.x, this.sprite.y + 20);
  }

  private pickEscapeEdge(fromX: number, fromY: number): Point2D {
    const w = GAME_CONFIG.world.width;
    const h = GAME_CONFIG.world.height;
    const edges: Point2D[] = [
      { x: -90, y: fromY },
      { x: w + 90, y: fromY },
      { x: fromX, y: -90 },
      { x: fromX, y: h + 90 },
    ];
    let best = edges[0];
    let bestDist = Infinity;
    for (const e of edges) {
      const d = Math.hypot(e.x - fromX, e.y - fromY);
      if (d < bestDist) {
        bestDist = d;
        best = e;
      }
    }
    return best;
  }

  destroy(): void {
    this.sprite.destroy();
    this.shadow.destroy();
    this.lootSprite.destroy();
  }
}
