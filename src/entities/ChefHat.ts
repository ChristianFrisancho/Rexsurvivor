import Phaser from 'phaser';
import { GAME_CONFIG } from '../config/gameConfig';
import type { Dinosaur } from './Dinosaur';

export class ChefHat {
  private readonly scene: Phaser.Scene;
  private readonly hatSprite: Phaser.GameObjects.Image;
  private readonly shadowSprite: Phaser.GameObjects.Image;
  private readonly cooldownRing: Phaser.GameObjects.Graphics;

  private isInFlight = false;
  private cooldownRemaining = 0;

  constructor(scene: Phaser.Scene, initialOwner: Dinosaur) {
    this.scene = scene;
    this.shadowSprite = scene.add
      .image(initialOwner.x, initialOwner.y + 18, 'hat_shadow')
      .setDepth(19)
      .setVisible(false);

    this.hatSprite = scene.add
      .image(initialOwner.x, initialOwner.y - 26, 'chef_hat')
      .setDepth(25);

    this.cooldownRing = scene.add.graphics().setDepth(24);
  }

  get inFlight(): boolean {
    return this.isInFlight;
  }

  getCooldownRemaining(): number {
    return this.cooldownRemaining;
  }

  getCooldownRatio(): number {
    return Phaser.Math.Clamp(
      this.cooldownRemaining / GAME_CONFIG.timers.hatCooldownSeconds,
      0,
      1,
    );
  }

  update(deltaSec: number, owner: Dinosaur, timeMs: number): void {
    this.cooldownRemaining = Math.max(0, this.cooldownRemaining - deltaSec);
    this.cooldownRing.clear();

    if (this.isInFlight) {
      return;
    }

    const bob = Math.sin(timeMs * 0.01) * 1.5;
    this.hatSprite.setPosition(owner.x, owner.y - 27 + bob);
    this.hatSprite.setAngle(owner.sprite.flipX ? -4 : 4);
    this.shadowSprite.setVisible(false);

    if (this.cooldownRemaining > 0) {
      const ratio = 1 - this.getCooldownRatio();
      this.cooldownRing.lineStyle(2.5, 0xfacc15, 0.9);
      this.cooldownRing.beginPath();
      this.cooldownRing.arc(
        owner.x,
        owner.y - 27,
        20,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * ratio,
        false,
      );
      this.cooldownRing.strokePath();
    }
  }

  throwTo(fromDino: Dinosaur, toDino: Dinosaur, onLand: () => void): boolean {
    if (this.isInFlight || this.cooldownRemaining > 0) {
      return false;
    }

    this.isInFlight = true;
    this.cooldownRemaining = GAME_CONFIG.timers.hatCooldownSeconds;

    const startX = fromDino.x;
    const startY = fromDino.y - 27;
    const shadowStartY = fromDino.y + 18;

    this.shadowSprite.setVisible(true).setPosition(startX, shadowStartY).setScale(0.9);
    this.hatSprite.setPosition(startX, startY);

    const progressObj = { t: 0 };
    const flightMs = GAME_CONFIG.timers.hatFlightSeconds * 1000;
    const bounceMs = GAME_CONFIG.timers.hatBounceSeconds * 1000;

    this.scene.tweens.add({
      targets: progressObj,
      t: 1,
      duration: flightMs,
      ease: 'Sine.easeInOut',
      onUpdate: () => {
        const t = progressObj.t;
        const footX = toDino.x;
        const footY = toDino.y + 14;
        const groundX = Phaser.Math.Linear(startX, footX, t);
        const groundY = Phaser.Math.Linear(shadowStartY, footY, t);
        const arcLift = Math.sin(Math.PI * t) * 96;
        const baseY = Phaser.Math.Linear(startY, footY, t);

        this.hatSprite.setPosition(groundX, baseY - arcLift);
        this.hatSprite.setAngle(t * 360);
        this.shadowSprite.setPosition(groundX, groundY);
        this.shadowSprite.setScale(1 - Math.sin(Math.PI * t) * 0.45);
      },
      onComplete: () => {
        // Foot-kick bounce from dino paw up onto dino head
        this.shadowSprite.setVisible(false);
        this.scene.tweens.add({
          targets: this.hatSprite,
          x: toDino.x,
          y: toDino.y - 27,
          angle: 0,
          duration: bounceMs,
          ease: 'Back.easeOut',
          onUpdate: () => {
            this.hatSprite.x = toDino.x;
          },
          onComplete: () => {
            this.isInFlight = false;
            onLand();
          },
        });
      },
    });

    return true;
  }

  destroy(): void {
    this.hatSprite.destroy();
    this.shadowSprite.destroy();
    this.cooldownRing.destroy();
  }
}
