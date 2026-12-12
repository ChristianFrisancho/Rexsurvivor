import Phaser from 'phaser';
import { GAME_CONFIG } from './config/gameConfig';

class BootstrapPlaceholderScene extends Phaser.Scene {
  constructor() {
    super('BootstrapPlaceholderScene');
  }

  create(): void {
    this.add
      .text(GAME_CONFIG.viewport.width / 2, GAME_CONFIG.viewport.height / 2, 'RexSurvivor', {
        fontSize: '40px',
        color: '#facc15',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);
  }
}

const phaserConfig: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'game-container',
  width: GAME_CONFIG.viewport.width,
  height: GAME_CONFIG.viewport.height,
  backgroundColor: '#120f1c',
  pixelArt: false,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  physics: {
    default: 'arcade',
    arcade: {
      gravity: { x: 0, y: 0 },
      debug: false,
    },
  },
  scene: [BootstrapPlaceholderScene],
};

export const game = new Phaser.Game(phaserConfig);
