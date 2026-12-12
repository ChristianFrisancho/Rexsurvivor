import Phaser from 'phaser';
import { GAME_CONFIG } from '../config/gameConfig';
import type { GameMode } from '../types/gameTypes';

export class MenuScene extends Phaser.Scene {
  constructor() {
    super('MenuScene');
  }

  create(): void {
    const cx = GAME_CONFIG.viewport.width / 2;
    const cy = GAME_CONFIG.viewport.height / 2;

    this.add
      .rectangle(cx, cy, GAME_CONFIG.viewport.width, GAME_CONFIG.viewport.height, 0x161224)
      .setDepth(0);

    this.add
      .text(cx, 130, 'REXSURVIVOR', {
        fontSize: '64px',
        color: '#facc15',
        fontStyle: 'bold',
        stroke: '#7c2d12',
        strokeThickness: 8,
      })
      .setOrigin(0.5);

    this.add
      .text(cx, 200, 'Cocina Tacos · Alimenta el Láser · Destruye el Meteorito', {
        fontSize: '20px',
        color: '#e2e8f0',
      })
      .setOrigin(0.5);

    this.createModeButton(cx, 330, '1 Jugador (Modo Sombrero + Dinobot)', 0x16a34a, '1P');
    this.createModeButton(cx, 420, '2 Jugadores Local', 0x2563eb, '2P');

    this.add
      .text(
        cx,
        560,
        '1P: WASD/Flechas Mover · E/Espacio Interactuar · Q/Shift Sombrero · F Habilidad\n2P: J1 (WASD + E + Q) · J2 (Flechas + Enter + Shift)',
        {
          fontSize: '15px',
          color: '#cbd5e1',
          align: 'center',
          lineSpacing: 8,
        },
      )
      .setOrigin(0.5);
  }

  private createModeButton(
    x: number,
    y: number,
    label: string,
    color: number,
    mode: GameMode,
  ): void {
    const bg = this.add
      .rectangle(x, y, 470, 62, color, 0.95)
      .setInteractive({ useHandCursor: true })
      .setStrokeStyle(3, 0xfef08a);

    const text = this.add
      .text(x, y, label, {
        fontSize: '22px',
        color: '#ffffff',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);

    bg.on('pointerover', () => {
      bg.setScale(1.03);
      text.setScale(1.03);
    });
    bg.on('pointerout', () => {
      bg.setScale(1);
      text.setScale(1);
    });
    bg.on('pointerdown', () => {
      this.scene.start('GameScene', { mode });
    });
  }
}
