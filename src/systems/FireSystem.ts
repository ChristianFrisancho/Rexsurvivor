import Phaser from 'phaser';
import { GAME_CONFIG } from '../config/gameConfig';
import type { Dinosaur } from '../entities/Dinosaur';
import type { OffscreenAlert } from '../types/gameTypes';

export interface FireCallbacks {
  onFloatingText: (x: number, y: number, text: string, color: string) => void;
  onScreenShake: (durationMs?: number, intensity?: number) => void;
  onWildfireReward: (x: number, y: number) => void;
  onExtinguishSound?: () => void;
}

interface FireInstance {
  id: string;
  x: number;
  y: number;
  sprite: Phaser.GameObjects.Sprite;
  healthBar: Phaser.GameObjects.Graphics;
  health: number;
  maxHealth: number;
  spreadTimer: number;
  isWildfire: boolean;
}

export class FireSystem {
  private readonly scene: Phaser.Scene;
  private readonly callbacks: FireCallbacks;
  private readonly fires: FireInstance[] = [];
  private fireCounter = 0;
  private foamCooldown = 0;

  constructor(scene: Phaser.Scene, callbacks: FireCallbacks) {
    this.scene = scene;
    this.callbacks = callbacks;
  }

  getActiveCount(): number {
    return this.fires.length;
  }

  getAlerts(): OffscreenAlert[] {
    return this.fires.map((f) => ({
      id: f.id,
      kind: 'FIRE',
      worldX: f.x,
      worldY: f.y,
      label: '🔥 FUEGO',
    }));
  }

  spawnFire(x: number, y: number, isWildfire: boolean): boolean {
    if (this.fires.length >= GAME_CONFIG.hazards.maxActiveFires) {
      return false;
    }

    const clampedX = Phaser.Math.Clamp(x, 90, GAME_CONFIG.world.width - 90);
    const clampedY = Phaser.Math.Clamp(y, 90, GAME_CONFIG.world.height - 90);

    const tooClose = this.fires.some(
      (f) => Phaser.Math.Distance.Between(f.x, f.y, clampedX, clampedY) < 42,
    );
    if (tooClose) {
      return false;
    }

    const id = `fire_${++this.fireCounter}`;
    const sprite = this.scene.add
      .sprite(clampedX, clampedY, 'fire_0')
      .setDepth(12);
    sprite.play('burn_fire');

    const healthBar = this.scene.add.graphics().setDepth(17);
    const maxHealth = GAME_CONFIG.timers.extinguishSeconds;

    this.fires.push({
      id,
      x: clampedX,
      y: clampedY,
      sprite,
      healthBar,
      health: maxHealth,
      maxHealth,
      spreadTimer: 0,
      isWildfire,
    });
    return true;
  }

  update(deltaSec: number, dinos: Dinosaur[]): void {
    this.foamCooldown = Math.max(0, this.foamCooldown - deltaSec);

    for (let i = 0; i < this.fires.length; i++) {
      const fire = this.fires[i];
      fire.spreadTimer += deltaSec;

      if (fire.spreadTimer >= GAME_CONFIG.timers.fireSpreadSeconds) {
        fire.spreadTimer = 0;
        const angle = Phaser.Math.FloatBetween(0, Math.PI * 2);
        const nx = fire.x + Math.cos(angle) * 62;
        const ny = fire.y + Math.sin(angle) * 62;
        this.spawnFire(nx, ny, fire.isWildfire);
      }

      // Block / slow non-Pyroraptor dinos near flames
      for (const dino of dinos) {
        if (dino.dinoClass === 'PYRORAPTOR') {
          continue;
        }
        const dx = dino.x - fire.x;
        const dy = dino.y - fire.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 42 && dist > 0.1) {
          dino.slowTimer = 0.45;
          const push = (42 - dist) * 0.45;
          dino.sprite.x += (dx / dist) * push;
          dino.sprite.y += (dy / dist) * push;
        }
      }

      this.drawFireHealthBar(fire);
    }
  }

  sprayFoam(dino: Dinosaur, deltaSec: number): boolean {
    if (dino.carriedItem?.type !== 'EXTINGUISHER') {
      return false;
    }

    if (this.foamCooldown <= 0) {
      this.foamCooldown = 0.08;
      const angleDeg = Phaser.Math.RadToDeg(
        Math.atan2(dino.facingY, dino.facingX),
      );
      const foam = this.scene.add.particles(
        dino.x + dino.facingX * 22,
        dino.y + dino.facingY * 22,
        'particle_foam',
        {
          angle: { min: angleDeg - 22, max: angleDeg + 22 },
          speed: { min: 130, max: 240 },
          scale: { start: 1.1, end: 0.3 },
          lifespan: 340,
          quantity: 5,
          emitting: false,
        },
      );
      foam.setDepth(21);
      foam.explode(5);
      this.scene.time.delayedCall(400, () => foam.destroy());
    }

    let hitAny = false;
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const fire = this.fires[i];
      const dx = fire.x - dino.x;
      const dy = fire.y - dino.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= GAME_CONFIG.hazards.extinguishRangePx) {
        const dot = dist > 0 ? (dx / dist) * dino.facingX + (dy / dist) * dino.facingY : 1;
        if (dot >= 0.15 || dist <= 56) {
          hitAny = true;
          fire.health -= deltaSec;
          if (fire.health <= 0) {
            this.removeFireAt(i);
          }
        }
      }
    }
    return hitAny;
  }

  private removeFireAt(index: number): void {
    const [fire] = this.fires.splice(index, 1);
    fire.sprite.destroy();
    fire.healthBar.destroy();

    this.callbacks.onExtinguishSound?.();
    this.callbacks.onScreenShake(120, 0.004);
    this.callbacks.onFloatingText(
      fire.x,
      fire.y - 26,
      '¡FUEGO APAGADO!',
      '#e0f2fe',
    );

    if (fire.isWildfire) {
      this.callbacks.onWildfireReward(fire.x, fire.y);
    }
  }

  private drawFireHealthBar(fire: FireInstance): void {
    fire.healthBar.clear();
    if (fire.health >= fire.maxHealth) {
      return;
    }
    const ratio = Phaser.Math.Clamp(fire.health / fire.maxHealth, 0, 1);
    fire.healthBar.fillStyle(0x0f172a, 0.85);
    fire.healthBar.fillRoundedRect(fire.x - 18, fire.y - 32, 36, 6, 2);
    fire.healthBar.fillStyle(0x38bdf8, 1);
    fire.healthBar.fillRoundedRect(fire.x - 17, fire.y - 31, 34 * ratio, 4, 2);
  }
}
