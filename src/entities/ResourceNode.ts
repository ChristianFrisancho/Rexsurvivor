import Phaser from 'phaser';
import { GAME_CONFIG } from '../config/gameConfig';
import type { CarriedItem } from '../types/gameTypes';

export class ResourceNode {
  readonly id: string;
  readonly kind: 'CHILI' | 'MEAT';
  readonly x: number;
  readonly y: number;
  readonly sprite: Phaser.GameObjects.Image;
  private readonly regenGraphics: Phaser.GameObjects.Graphics;
  private readonly labelText: Phaser.GameObjects.Text;

  ready = true;
  private regenElapsed = 0;

  constructor(
    scene: Phaser.Scene,
    id: string,
    kind: 'CHILI' | 'MEAT',
    x: number,
    y: number,
  ) {
    this.id = id;
    this.kind = kind;
    this.x = x;
    this.y = y;

    const fullTex = kind === 'CHILI' ? 'bush_chili_full' : 'nest_meat_full';
    this.sprite = scene.add.image(x, y, fullTex).setDepth(6);
    this.regenGraphics = scene.add.graphics().setDepth(14);
    this.labelText = scene.add
      .text(x, y - 34, kind === 'CHILI' ? 'CHILE' : 'CARNE', {
        fontSize: '11px',
        color: kind === 'CHILI' ? '#bef264' : '#fecaca',
        fontStyle: 'bold',
        stroke: '#0f172a',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(15);
  }

  update(deltaSec: number): void {
    this.regenGraphics.clear();
    if (this.ready) {
      return;
    }

    this.regenElapsed += deltaSec;
    const total = GAME_CONFIG.timers.nodeRegenSeconds;
    if (this.regenElapsed >= total) {
      this.ready = true;
      this.regenElapsed = 0;
      this.sprite.setTexture(
        this.kind === 'CHILI' ? 'bush_chili_full' : 'nest_meat_full',
      );
      this.labelText.setText(this.kind === 'CHILI' ? 'CHILE' : 'CARNE');
      return;
    }

    const ratio = Phaser.Math.Clamp(this.regenElapsed / total, 0, 1);
    const w = 40;
    const h = 6;
    this.regenGraphics.fillStyle(0x0f172a, 0.85);
    this.regenGraphics.fillRoundedRect(
      this.x - w / 2 - 1,
      this.y + 27,
      w + 2,
      h + 2,
      3,
    );
    this.regenGraphics.fillStyle(0xfacc15, 1);
    this.regenGraphics.fillRoundedRect(this.x - w / 2, this.y + 28, w * ratio, h, 2);
  }

  consume(): CarriedItem | null {
    if (!this.ready) {
      return null;
    }
    this.ready = false;
    this.regenElapsed = 0;
    this.sprite.setTexture(
      this.kind === 'CHILI' ? 'bush_chili_empty' : 'nest_meat_empty',
    );
    this.labelText.setText('REGENERANDO...');
    return {
      type: this.kind,
      state: 'RAW',
    };
  }
}
