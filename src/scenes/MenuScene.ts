import Phaser from 'phaser';
import { GAME_CONFIG } from '../config/gameConfig';
import { fetchPrehistoricRecipeName } from '../services/awsService';
import { audioSystem } from '../systems/AudioSystem';
import type { GameMode } from '../types/gameTypes';

export class MenuScene extends Phaser.Scene {
  private recipeText!: Phaser.GameObjects.Text;
  private meteor!: Phaser.GameObjects.Image;

  constructor() {
    super('MenuScene');
  }

  create(): void {
    const w = GAME_CONFIG.viewport.width;
    const h = GAME_CONFIG.viewport.height;
    const cx = w / 2;

    // Deep starry prehistoric sky backdrop
    this.add.rectangle(cx, h / 2, w, h, 0x120e1e).setDepth(0);
    const stars = this.add.graphics().setDepth(1);
    for (let i = 0; i < 70; i++) {
      stars.fillStyle(0xffffff, 0.35 + (i % 4) * 0.15);
      stars.fillCircle((i * 173) % w, (i * 97) % (h - 140), (i % 2) + 1);
    }

    // Volcanic horizon & kitchen floor strip
    this.add.rectangle(cx, h - 50, w, 100, 0x2d1d1a).setDepth(2);
    this.add.rectangle(cx, h - 98, w, 6, 0xf97316, 0.65).setDepth(2);

    // Drifting meteor & laser preview
    this.meteor = this.add.image(w - 130, 120, 'meteor_sprite').setScale(0.9).setDepth(3);
    this.tweens.add({
      targets: this.meteor,
      y: 136,
      angle: 8,
      duration: 2400,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    // Animated dino parade
    const dino1 = this.add.sprite(190, h - 108, 'dino_velociraptor_0').setScale(1.3).setDepth(4);
    dino1.play('walk_velociraptor');
    const hat = this.add.image(190, h - 144, 'chef_hat').setScale(1.15).setDepth(5);
    this.tweens.add({
      targets: hat,
      y: h - 149,
      duration: 420,
      yoyo: true,
      repeat: -1,
    });

    const dino2 = this.add.sprite(w - 250, h - 108, 'dino_triceratops_0').setScale(1.3).setFlipX(true).setDepth(4);
    dino2.play('walk_triceratops');

    const dino3 = this.add.sprite(w - 150, h - 108, 'dino_pyroraptor_0').setScale(1.25).setFlipX(true).setDepth(4);
    dino3.play('walk_pyroraptor');

    // Title & subtitle
    this.add
      .text(cx, 92, 'REXSURVIVOR', {
        fontSize: '72px',
        color: '#facc15',
        fontStyle: 'bold',
        stroke: '#7c2d12',
        strokeThickness: 10,
      })
      .setOrigin(0.5)
      .setDepth(6);

    this.add
      .text(cx, 158, 'Cocina Tacos · Alimenta el Láser Gigante · Salva la Tierra', {
        fontSize: '20px',
        color: '#e2e8f0',
      })
      .setOrigin(0.5)
      .setDepth(6);

    // Prehistoric recipe of the day banner
    this.add
      .rectangle(cx, 206, 560, 36, 0x1e293b, 0.9)
      .setStrokeStyle(1.5, 0x38bdf8)
      .setDepth(6);
    this.recipeText = this.add
      .text(cx, 206, '🌮 Especial Jurásico de Hoy: Cargando...', {
        fontSize: '15px',
        color: '#38bdf8',
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setDepth(7);

    void fetchPrehistoricRecipeName().then((name) => {
      if (this.scene.isActive('MenuScene')) {
        this.recipeText.setText(`🌮 Especial Jurásico de Hoy: ${name}`);
      }
    });

    // Mode buttons
    this.createModeButton(cx, 290, '1 Jugador (Modo Sombrero + Dinobot)', 0x16a34a, '1P');
    this.createModeButton(cx, 372, '2 Jugadores Local', 0x2563eb, '2P');

    // Controls quick guide panel
    this.add
      .rectangle(cx, 505, 940, 148, 0x0f172a, 0.88)
      .setStrokeStyle(2, 0x475569)
      .setDepth(6);

    this.add
      .text(
        cx,
        450,
        'GUÍA RÁPIDA DE CONTROLES',
        {
          fontSize: '15px',
          color: '#facc15',
          fontStyle: 'bold',
        },
      )
      .setOrigin(0.5)
      .setDepth(7);

    this.add
      .text(
        cx,
        514,
        '1P: Mover [WASD / Flechas] · Interactuar / Picar / Extintor [E / Espacio] · Sombrero [Q / Shift] · Habilidad [F]\n2P: Jugador 1 [WASD + E + Q/F]   |   Jugador 2 [Flechas + Enter + Shift]\nAudio: Silenciar [M]   ·   Meta: Carga el Núcleo Láser al 100% antes de 04:00',
        {
          fontSize: '13.5px',
          color: '#cbd5e1',
          align: 'center',
          lineSpacing: 10,
          wordWrap: { width: 900 },
        },
      )
      .setOrigin(0.5)
      .setDepth(7);
  }

  private createModeButton(
    x: number,
    y: number,
    label: string,
    color: number,
    mode: GameMode,
  ): void {
    const bg = this.add
      .rectangle(x, y, 500, 60, color, 0.96)
      .setInteractive({ useHandCursor: true })
      .setStrokeStyle(3, 0xfef08a)
      .setDepth(6);

    const text = this.add
      .text(x, y, label, {
        fontSize: '21px',
        color: '#ffffff',
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setDepth(7);

    bg.on('pointerover', () => {
      bg.setScale(1.03);
      text.setScale(1.03);
    });
    bg.on('pointerout', () => {
      bg.setScale(1);
      text.setScale(1);
    });
    bg.on('pointerdown', () => {
      audioSystem.unlock();
      audioSystem.playUiClick();
      this.scene.start('GameScene', { mode });
    });
  }
}
