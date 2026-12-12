import Phaser from 'phaser';
import { GAME_CONFIG } from '../config/gameConfig';
import type { GameEndPayload } from '../types/gameTypes';

export class EndScene extends Phaser.Scene {
  private payload: GameEndPayload = {
    victory: false,
    timeRemaining: 0,
    tacosDelivered: 0,
    mode: '1P',
    laserCharge: 0,
  };

  constructor() {
    super('EndScene');
  }

  init(data?: GameEndPayload): void {
    if (data) {
      this.payload = data;
    }
  }

  create(): void {
    const w = GAME_CONFIG.viewport.width;
    const h = GAME_CONFIG.viewport.height;
    const cx = w / 2;

    this.add.rectangle(cx, h / 2, w, h, 0x090d16).setDepth(0);
    this.drawStarfield(w, h);

    if (this.payload.victory) {
      this.playVictorySequence(cx, h);
    } else {
      this.playDefeatSequence(cx, h);
    }

    const title = this.payload.victory
      ? '¡METEORITO DESTRUIDO!'
      : '¡IMPACTO DEL METEORITO!';
    const titleColor = this.payload.victory ? '#4ade80' : '#ef4444';

    this.add
      .text(cx, 88, title, {
        fontSize: '48px',
        color: titleColor,
        fontStyle: 'bold',
        stroke: '#020617',
        strokeThickness: 8,
      })
      .setOrigin(0.5)
      .setDepth(10);

    const mins = Math.floor(Math.max(0, Math.ceil(this.payload.timeRemaining)) / 60);
    const secs = Math.max(0, Math.ceil(this.payload.timeRemaining)) % 60;
    const timeFormatted = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

    this.add
      .text(
        cx,
        395,
        `Modo: ${this.payload.mode === '1P' ? '1 Jugador + Dinobot' : '2 Jugadores Local'}   ·   Tiempo Restante: ${timeFormatted}\nTacos Entregados: ${this.payload.tacosDelivered}   ·   Láser: ${Math.round(this.payload.laserCharge)}%`,
        {
          fontSize: '18px',
          color: '#e2e8f0',
          align: 'center',
          lineSpacing: 8,
          backgroundColor: '#0f172acc',
          padding: { x: 20, y: 12 },
        },
      )
      .setOrigin(0.5)
      .setDepth(10);

    this.createActionButton(cx - 140, 625, 'JUGAR DE NUEVO', 0x16a34a, () => {
      this.scene.start('GameScene', { mode: this.payload.mode });
    });
    this.createActionButton(cx + 140, 625, 'MENÚ PRINCIPAL', 0x334155, () => {
      this.scene.start('MenuScene');
    });
  }

  private drawStarfield(w: number, h: number): void {
    const stars = this.add.graphics().setDepth(1);
    for (let i = 0; i < 80; i++) {
      const sx = ((i * 197) % w);
      const sy = ((i * 131) % h);
      stars.fillStyle(0xffffff, 0.4 + (i % 4) * 0.15);
      stars.fillCircle(sx, sy, (i % 2) + 1);
    }
  }

  private playVictorySequence(cx: number, h: number): void {
    // Ground silhouette & laser emitter
    this.add.rectangle(cx, h - 20, 1280, 60, 0x14532d).setDepth(2);
    this.add.image(cx, 330, 'station_laser_core').setScale(0.9).setDepth(3);

    const meteor = this.add.image(cx, 200, 'meteor_sprite').setScale(1.15).setDepth(4);
    const beam = this.add
      .rectangle(cx, 325, 16, 0, 0x38bdf8, 0.95)
      .setOrigin(0.5, 1)
      .setDepth(5);
    const innerBeam = this.add
      .rectangle(cx, 325, 6, 0, 0xffffff, 1)
      .setOrigin(0.5, 1)
      .setDepth(6);

    this.tweens.add({
      targets: [beam, innerBeam],
      height: 150,
      duration: 420,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        const blast = this.add.particles(cx, 200, 'particle_star', {
          speed: { min: 80, max: 260 },
          scale: { start: 1.5, end: 0 },
          lifespan: 900,
          quantity: 32,
          emitting: false,
        });
        blast.setDepth(8);
        blast.explode(32);
        meteor.setVisible(false);
        this.tweens.add({
          targets: [beam, innerBeam],
          alpha: 0,
          duration: 450,
        });
      },
    });
  }

  private playDefeatSequence(cx: number, h: number): void {
    this.add.rectangle(cx, h - 20, 1280, 60, 0x450a0a).setDepth(2);
    const meteor = this.add.image(cx - 120, 130, 'meteor_sprite').setScale(1.3).setDepth(4);
    this.tweens.add({
      targets: meteor,
      x: cx,
      y: 265,
      scale: 1.7,
      duration: 650,
      ease: 'Quad.easeIn',
      onComplete: () => {
        const boom = this.add.particles(cx, 270, 'particle_fire', {
          speed: { min: 90, max: 280 },
          scale: { start: 2, end: 0 },
          lifespan: 850,
          quantity: 36,
          emitting: false,
        });
        boom.setDepth(8);
        boom.explode(36);
        this.cameras.main.shake(260, 0.012);
      },
    });
  }

  private createActionButton(
    x: number,
    y: number,
    label: string,
    color: number,
    onClick: () => void,
  ): void {
    const bg = this.add
      .rectangle(x, y, 240, 50, color, 0.95)
      .setInteractive({ useHandCursor: true })
      .setStrokeStyle(2, 0xfef08a)
      .setDepth(10);
    this.add
      .text(x, y, label, {
        fontSize: '18px',
        color: '#ffffff',
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setDepth(11);

    bg.on('pointerover', () => bg.setScale(1.04));
    bg.on('pointerout', () => bg.setScale(1));
    bg.on('pointerdown', onClick);
  }
}
