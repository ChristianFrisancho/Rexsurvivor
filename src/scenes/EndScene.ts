import Phaser from 'phaser';
import { GAME_CONFIG } from '../config/gameConfig';
import { validateScoreSubmission } from '../domain/leaderboardValidation';
import { fetchLeaderboard, submitScore } from '../services/awsService';
import { audioSystem } from '../systems/AudioSystem';
import type { GameEndPayload, LeaderboardResponse } from '../types/gameTypes';

export class EndScene extends Phaser.Scene {
  private payload: GameEndPayload = {
    victory: false,
    timeRemaining: 0,
    tacosDelivered: 0,
    mode: '1P',
    laserCharge: 0,
  };

  private boardText!: Phaser.GameObjects.Text;
  private sourceText!: Phaser.GameObjects.Text;
  private formContainer: HTMLDivElement | null = null;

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
      audioSystem.playLaserBlast();
      this.playVictorySequence(cx, h);
    } else {
      audioSystem.playDefeatExplosion();
      this.playDefeatSequence(cx, h);
    }

    const title = this.payload.victory
      ? '¡METEORITO DESTRUIDO!'
      : '¡IMPACTO DEL METEORITO!';
    const titleColor = this.payload.victory ? '#4ade80' : '#ef4444';

    this.add
      .text(cx, 60, title, {
        fontSize: '44px',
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
        308,
        `Modo: ${this.payload.mode === '1P' ? '1 Jugador + Dinobot' : '2 Jugadores Local'}   ·   Tiempo Restante: ${timeFormatted}   ·   Tacos: ${this.payload.tacosDelivered}   ·   Láser: ${Math.round(this.payload.laserCharge)}%`,
        {
          fontSize: '16px',
          color: '#e2e8f0',
          backgroundColor: '#0f172acc',
          padding: { x: 16, y: 8 },
        },
      )
      .setOrigin(0.5)
      .setDepth(10);

    // Leaderboard panel
    this.add
      .rectangle(cx, 480, 680, 198, 0x0f172a, 0.92)
      .setStrokeStyle(2, 0x38bdf8)
      .setDepth(9);

    this.add
      .text(cx - 315, 394, 'TABLA DE CLASIFICACIÓN (TOP 5)', {
        fontSize: '15px',
        color: '#facc15',
        fontStyle: 'bold',
      })
      .setDepth(10);

    this.sourceText = this.add
      .text(cx + 315, 394, 'CARGANDO...', {
        fontSize: '12px',
        color: '#94a3b8',
        fontStyle: 'bold',
      })
      .setOrigin(1, 0)
      .setDepth(10);

    this.boardText = this.add
      .text(cx - 315, 422, 'Cargando puntajes...', {
        fontSize: '15px',
        color: '#f8fafc',
        fontFamily: 'monospace',
        lineSpacing: 8,
      })
      .setDepth(10);

    void this.loadAndRenderLeaderboard();

    if (this.payload.victory) {
      this.mountScoreForm();
    }

    this.createActionButton(cx - 140, 648, 'JUGAR DE NUEVO', 0x16a34a, () => {
      audioSystem.playUiClick();
      this.cleanupDom();
      this.scene.start('GameScene', { mode: this.payload.mode });
    });
    this.createActionButton(cx + 140, 648, 'MENÚ PRINCIPAL', 0x334155, () => {
      audioSystem.playUiClick();
      this.cleanupDom();
      this.scene.start('MenuScene');
    });

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.cleanupDom();
    });
  }

  private async loadAndRenderLeaderboard(): Promise<void> {
    const data = await fetchLeaderboard();
    if (this.scene.isActive('EndScene')) {
      this.renderLeaderboard(data);
    }
  }

  private renderLeaderboard(data: LeaderboardResponse): void {
    this.sourceText
      .setText(data.source === 'aws' ? '☁️ AWS LIVE' : '💾 LOCAL FALLBACK')
      .setColor(data.source === 'aws' ? '#4ade80' : '#fbbf24');

    if (data.entries.length === 0) {
      this.boardText.setText('Aún no hay puntajes registrados.');
      return;
    }

    const lines = data.entries.map((entry, idx) => {
      const rank = `${idx + 1}.`;
      const name = entry.teamName.padEnd(11, ' ');
      const time = `${entry.timeRemaining.toFixed(1)}s`.padStart(7, ' ');
      const tacos = `${entry.tacosDelivered} tacos`.padStart(9, ' ');
      return `${rank} ${name} ${time}   ${tacos}   [${entry.mode}]`;
    });
    this.boardText.setText(lines.join('\n'));
  }

  private mountScoreForm(): void {
    const parent = document.getElementById('game-container');
    if (!parent) return;

    // Prevent Phaser from capturing WASD / Space while typing team name
    if (this.input.keyboard) {
      this.input.keyboard.clearCaptures();
      this.input.keyboard.enabled = false;
    }

    const div = document.createElement('div');
    div.style.cssText =
      'position:absolute;bottom:92px;left:50%;transform:translateX(-50%);display:flex;gap:8px;align-items:center;background:rgba(15,23,42,0.95);padding:8px 14px;border:2px solid #facc15;border-radius:8px;z-index:50;';

    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 10;
    input.placeholder = 'EQUIPO (3-10)';
    input.style.cssText =
      'width:155px;padding:6px 10px;border-radius:5px;border:1px solid #475569;background:#1e293b;color:#f8fafc;font-weight:bold;text-transform:uppercase;outline:none;';

    const btn = document.createElement('button');
    btn.textContent = 'GUARDAR PUNTAJE';
    btn.style.cssText =
      'padding:7px 14px;border-radius:5px;border:none;background:#16a34a;color:#fff;font-weight:bold;cursor:pointer;';

    const status = document.createElement('span');
    status.style.cssText = 'font-size:12px;color:#fca5a5;margin-left:4px;';

    btn.onclick = async () => {
      const validation = validateScoreSubmission({
        teamName: input.value,
        timeRemaining: this.payload.timeRemaining,
        tacosDelivered: this.payload.tacosDelivered,
        mode: this.payload.mode,
      });
      if (!validation.valid) {
        status.textContent = validation.error;
        return;
      }

      btn.disabled = true;
      btn.textContent = 'GUARDANDO...';
      status.textContent = '';

      try {
        const updated = await submitScore(validation.data);
        this.renderLeaderboard(updated);
        audioSystem.playTacoDeliver();
        this.cleanupDom();
      } catch (err) {
        btn.disabled = false;
        btn.textContent = 'GUARDAR PUNTAJE';
        status.textContent =
          err instanceof Error ? err.message : 'Error al guardar.';
      }
    };

    div.appendChild(input);
    div.appendChild(btn);
    div.appendChild(status);
    parent.appendChild(div);
    this.formContainer = div;
  }

  private cleanupDom(): void {
    if (this.formContainer) {
      this.formContainer.remove();
      this.formContainer = null;
    }
    if (this.input.keyboard) {
      this.input.keyboard.enabled = true;
    }
  }

  private drawStarfield(w: number, h: number): void {
    const stars = this.add.graphics().setDepth(1);
    for (let i = 0; i < 80; i++) {
      stars.fillStyle(0xffffff, 0.4 + (i % 4) * 0.15);
      stars.fillCircle((i * 197) % w, (i * 131) % h, (i % 2) + 1);
    }
  }

  private playVictorySequence(cx: number, h: number): void {
    this.add.rectangle(cx, h - 18, 1280, 50, 0x14532d).setDepth(2);
    this.add.image(cx, 248, 'station_laser_core').setScale(0.75).setDepth(3);

    const meteor = this.add.image(cx, 152, 'meteor_sprite').setScale(0.95).setDepth(4);
    const beam = this.add
      .rectangle(cx, 242, 16, 0, 0x38bdf8, 0.95)
      .setOrigin(0.5, 1)
      .setDepth(5);
    const innerBeam = this.add
      .rectangle(cx, 242, 6, 0, 0xffffff, 1)
      .setOrigin(0.5, 1)
      .setDepth(6);

    this.tweens.add({
      targets: [beam, innerBeam],
      height: 110,
      duration: 420,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        const blast = this.add.particles(cx, 152, 'particle_star', {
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
    this.add.rectangle(cx, h - 18, 1280, 50, 0x450a0a).setDepth(2);
    const meteor = this.add.image(cx - 120, 110, 'meteor_sprite').setScale(1.1).setDepth(4);
    this.tweens.add({
      targets: meteor,
      x: cx,
      y: 215,
      scale: 1.45,
      duration: 650,
      ease: 'Quad.easeIn',
      onComplete: () => {
        const boom = this.add.particles(cx, 220, 'particle_fire', {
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
      .rectangle(x, y, 240, 48, color, 0.95)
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
