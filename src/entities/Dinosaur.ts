import Phaser from 'phaser';
import {
  GAME_CONFIG,
  getDinoAbilityCooldown,
  getDinoSpeed,
} from '../config/gameConfig';
import type { CarriedItem, DinoClass, DinobotState } from '../types/gameTypes';
import {
  getDinoIdleTextureKey,
  getDinoWalkAnimKey,
  getItemTextureKey,
} from './itemVisuals';

export class Dinosaur {
  readonly id: 1 | 2;
  readonly sprite: Phaser.Physics.Arcade.Sprite;
  private readonly ringGraphics: Phaser.GameObjects.Graphics;
  private readonly progressGraphics: Phaser.GameObjects.Graphics;
  private readonly heldItemSprite: Phaser.GameObjects.Image;
  private readonly tagText: Phaser.GameObjects.Text;

  dinoClass: DinoClass;
  hasHat: boolean;
  carriedItem: CarriedItem | null = null;
  facingX = 1;
  facingY = 0;

  abilityCooldownRemaining = 0;
  abilityCooldownTotal: number;
  burstTimer = 0;
  burstMultiplier = 1;
  burstDirX = 1;
  burstDirY = 0;
  isCharging = false;

  slowTimer = 0;
  isChanneling = false;
  channelProgress = 0;

  // Dinobot autonomous state fields (driven by GameScene in 1P mode)
  dinobotState: DinobotState = 'IDLE';
  dinobotTargetNodeId: string | null = null;
  dinobotHarvestTimer = 0;
  dinobotHoldingPlate = false;

  constructor(
    scene: Phaser.Scene,
    id: 1 | 2,
    x: number,
    y: number,
    dinoClass: DinoClass,
    hasHat: boolean,
  ) {
    this.id = id;
    this.dinoClass = dinoClass;
    this.hasHat = hasHat;
    this.abilityCooldownTotal = getDinoAbilityCooldown(dinoClass);

    this.ringGraphics = scene.add.graphics().setDepth(5);
    this.sprite = scene.physics.add
      .sprite(x, y, getDinoIdleTextureKey(dinoClass))
      .setDepth(10);

    const body = this.sprite.body as Phaser.Physics.Arcade.Body;
    body.setSize(30, 28);
    body.setOffset(13, 20);
    body.setCollideWorldBounds(true);

    this.heldItemSprite = scene.add
      .image(x, y, 'item_tortilla')
      .setDepth(14)
      .setVisible(false);

    this.progressGraphics = scene.add.graphics().setDepth(18);
    this.tagText = scene.add
      .text(x, y + 32, '', {
        fontSize: '11px',
        color: '#f8fafc',
        fontStyle: 'bold',
        stroke: '#0f172a',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(16);
  }

  get x(): number {
    return this.sprite.x;
  }

  get y(): number {
    return this.sprite.y;
  }

  setCarriedItem(item: CarriedItem | null): void {
    this.carriedItem = item;
    const key = getItemTextureKey(item);
    if (key) {
      this.heldItemSprite.setTexture(key).setVisible(true);
    } else {
      this.heldItemSprite.setVisible(false);
    }
  }

  setDinoClass(newClass: DinoClass): void {
    this.dinoClass = newClass;
    this.abilityCooldownTotal = getDinoAbilityCooldown(newClass);
    this.abilityCooldownRemaining = 0;
    this.sprite.stop();
    this.sprite.setTexture(getDinoIdleTextureKey(newClass));
  }

  setChannelProgress(active: boolean, progress = 0): void {
    this.isChanneling = active;
    this.channelProgress = Phaser.Math.Clamp(progress, 0, 1);
  }

  applyMove(vxDir: number, vyDir: number, deltaSec: number): void {
    this.abilityCooldownRemaining = Math.max(0, this.abilityCooldownRemaining - deltaSec);
    this.slowTimer = Math.max(0, this.slowTimer - deltaSec);

    if (this.burstTimer > 0) {
      this.burstTimer = Math.max(0, this.burstTimer - deltaSec);
      const speed = getDinoSpeed(this.dinoClass) * this.burstMultiplier;
      this.sprite.setVelocity(this.burstDirX * speed, this.burstDirY * speed);
      this.facingX = this.burstDirX;
      this.facingY = this.burstDirY;
      this.sprite.setFlipX(this.facingX < 0);
      this.playWalkAnim();
      if (this.burstTimer === 0) {
        this.isCharging = false;
      }
      return;
    }

    if (this.isChanneling) {
      this.sprite.setVelocity(0, 0);
      this.stopWalkAnim();
      return;
    }

    const len = Math.hypot(vxDir, vyDir);
    if (len > 0.05) {
      const nx = vxDir / len;
      const ny = vyDir / len;
      this.facingX = nx;
      this.facingY = ny;
      const slowFactor = this.slowTimer > 0 ? 0.55 : 1;
      const speed = getDinoSpeed(this.dinoClass) * slowFactor;
      this.sprite.setVelocity(nx * speed, ny * speed);
      this.sprite.setFlipX(nx < -0.05 ? true : nx > 0.05 ? false : this.sprite.flipX);
      this.playWalkAnim();
    } else {
      this.sprite.setVelocity(0, 0);
      this.stopWalkAnim();
    }
  }

  triggerDashOrCharge(
    durationSec: number,
    multiplier: number,
    isCharge: boolean,
  ): boolean {
    if (this.abilityCooldownRemaining > 0) {
      return false;
    }
    this.abilityCooldownRemaining = this.abilityCooldownTotal;
    this.burstTimer = durationSec;
    this.burstMultiplier = multiplier;
    this.isCharging = isCharge;
    const len = Math.hypot(this.facingX, this.facingY) || 1;
    this.burstDirX = this.facingX / len;
    this.burstDirY = this.facingY / len;
    return true;
  }

  triggerCooldownOnly(): boolean {
    if (this.abilityCooldownRemaining > 0) {
      return false;
    }
    this.abilityCooldownRemaining = this.abilityCooldownTotal;
    return true;
  }

  syncVisuals(
    isPlayerControlled: boolean,
    isDinobot: boolean,
    hatCooldownRatio: number,
    is1PMode: boolean,
  ): void {
    const x = this.sprite.x;
    const y = this.sprite.y;

    this.ringGraphics.clear();
    const ringColor = isPlayerControlled
      ? this.id === 1
        ? GAME_CONFIG.colors.gold
        : GAME_CONFIG.colors.laserCyan
      : 0x94a3b8;
    const ringAlpha = isPlayerControlled ? 0.9 : 0.45;
    this.ringGraphics.lineStyle(isPlayerControlled ? 3 : 2, ringColor, ringAlpha);
    this.ringGraphics.strokeCircle(x, y + 18, 22);

    // Hat throw cooldown circular indicator on active player in 1P mode
    if (is1PMode && this.hasHat && hatCooldownRatio > 0) {
      this.ringGraphics.lineStyle(3, 0xffffff, 0.9);
      this.ringGraphics.beginPath();
      this.ringGraphics.arc(
        x,
        y + 18,
        26,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * (1 - hatCooldownRatio),
        false,
      );
      this.ringGraphics.strokePath();
    }

    // Held item icon in front of dino
    if (this.carriedItem) {
      this.heldItemSprite.setPosition(
        x + this.facingX * 18,
        y + 4 + this.facingY * 12,
      );
    }

    // Channeling / harvesting progress bar above head
    this.progressGraphics.clear();
    if (this.isChanneling || (isDinobot && this.dinobotState === 'HARVESTING')) {
      const ratio = this.isChanneling
        ? this.channelProgress
        : Phaser.Math.Clamp(
            this.dinobotHarvestTimer / GAME_CONFIG.timers.dinobotHarvestSeconds,
            0,
            1,
          );
      const barW = 42;
      const barH = 7;
      const bx = x - barW / 2;
      const by = y - 44;
      this.progressGraphics.fillStyle(0x0f172a, 0.85);
      this.progressGraphics.fillRoundedRect(bx - 1, by - 1, barW + 2, barH + 2, 3);
      this.progressGraphics.fillStyle(isDinobot ? 0x38bdf8 : 0x4ade80, 1);
      this.progressGraphics.fillRoundedRect(bx, by, barW * ratio, barH, 2);
    }

    // Label below ring
    let tag = `J${this.id}`;
    if (is1PMode) {
      tag = this.hasHat ? 'TÚ' : 'DINOBOT';
    }
    this.tagText.setPosition(x, y + 36).setText(tag);
  }

  private playWalkAnim(): void {
    const animKey = getDinoWalkAnimKey(this.dinoClass);
    if (this.sprite.anims.currentAnim?.key !== animKey || !this.sprite.anims.isPlaying) {
      this.sprite.play(animKey, true);
    }
  }

  private stopWalkAnim(): void {
    if (this.sprite.anims.isPlaying) {
      this.sprite.stop();
      this.sprite.setTexture(getDinoIdleTextureKey(this.dinoClass));
    }
  }

  destroy(): void {
    this.ringGraphics.destroy();
    this.progressGraphics.destroy();
    this.heldItemSprite.destroy();
    this.tagText.destroy();
    this.sprite.destroy();
  }
}
