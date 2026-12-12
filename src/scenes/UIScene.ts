import Phaser from 'phaser';
import {
  GAME_CONFIG,
  getDinoAbilityLabel,
  getDinoSpanishLabel,
} from '../config/gameConfig';
import { getItemSpanishLabel } from '../entities/itemVisuals';
import { EventBus } from '../systems/EventBus';
import type {
  DinoHudSnapshot,
  HudBannerEvent,
  HudSnapshot,
  OffscreenAlert,
} from '../types/gameTypes';

interface DinoCardUI {
  panel: Phaser.GameObjects.Rectangle;
  titleText: Phaser.GameObjects.Text;
  roleText: Phaser.GameObjects.Text;
  itemText: Phaser.GameObjects.Text;
  abilityBg: Phaser.GameObjects.Rectangle;
  abilityFill: Phaser.GameObjects.Rectangle;
  abilityLabel: Phaser.GameObjects.Text;
}

export class UIScene extends Phaser.Scene {
  private laserBarBg!: Phaser.GameObjects.Rectangle;
  private laserBarFill!: Phaser.GameObjects.Rectangle;
  private laserText!: Phaser.GameObjects.Text;
  private lastLaserCharge = 0;

  private timerBg!: Phaser.GameObjects.Rectangle;
  private timerText!: Phaser.GameObjects.Text;

  private stockText!: Phaser.GameObjects.Text;
  private muteBtn!: Phaser.GameObjects.Text;
  private alertBanner!: Phaser.GameObjects.Text;
  private alertHideTimer?: Phaser.Time.TimerEvent;

  private dinoCards: [DinoCardUI, DinoCardUI] | null = null;
  private arrowGraphics!: Phaser.GameObjects.Graphics;
  private arrowTexts: Phaser.GameObjects.Text[] = [];

  constructor() {
    super('UIScene');
  }

  create(): void {
    const w = GAME_CONFIG.viewport.width;
    const h = GAME_CONFIG.viewport.height;

    // Top-left: Kitchen inventory & audio toggle
    this.add
      .rectangle(195, 36, 370, 52, 0x0f172a, 0.85)
      .setStrokeStyle(2, 0x334155);
    this.stockText = this.add
      .text(22, 24, 'Tortillas ∞ · Carne 5/10 · Chiles 3/8\nTacos: 0', {
        fontSize: '13px',
        color: '#f8fafc',
        lineSpacing: 4,
      });

    this.muteBtn = this.add
      .text(348, 22, '🔊', {
        fontSize: '20px',
        backgroundColor: '#1e293b',
        padding: { x: 6, y: 4 },
      })
      .setInteractive({ useHandCursor: true });
    this.muteBtn.on('pointerdown', () => EventBus.emitMuteToggle());

    // Top-center: Laser Charge Bar
    this.laserBarBg = this.add
      .rectangle(w / 2, 36, 380, 34, 0x0f172a, 0.9)
      .setStrokeStyle(3, 0x38bdf8);
    this.laserBarFill = this.add
      .rectangle(w / 2 - 184, 36, 0, 24, 0x38bdf8, 1)
      .setOrigin(0, 0.5);
    this.laserText = this.add
      .text(w / 2, 36, 'LÁSER GIGANTE: 0%', {
        fontSize: '16px',
        color: '#ffffff',
        fontStyle: 'bold',
        stroke: '#0f172a',
        strokeThickness: 3,
      })
      .setOrigin(0.5);

    // Top-right: Meteor Countdown
    this.timerBg = this.add
      .rectangle(w - 135, 36, 230, 52, 0x0f172a, 0.88)
      .setStrokeStyle(2, 0xf97316);
    this.timerText = this.add
      .text(w - 135, 36, '☄️ 04:00', {
        fontSize: '24px',
        color: '#fde047',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);

    // Alert banner
    this.alertBanner = this.add
      .text(w / 2, 86, '', {
        fontSize: '18px',
        color: '#fef08a',
        fontStyle: 'bold',
        backgroundColor: '#991b1bee',
        padding: { x: 16, y: 8 },
      })
      .setOrigin(0.5)
      .setVisible(false);

    // Bottom dino cards
    this.dinoCards = [
      this.createDinoCard(165, h - 56),
      this.createDinoCard(w - 165, h - 56),
    ];

    this.arrowGraphics = this.add.graphics().setDepth(30);

    EventBus.onHudUpdate(this.handleHudUpdate, this);
    EventBus.onHudAlert(this.handleAlert, this);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      EventBus.offHudUpdate(this.handleHudUpdate, this);
      EventBus.offHudAlert(this.handleAlert, this);
      this.clearArrowTexts();
    });
  }

  private createDinoCard(cx: number, cy: number): DinoCardUI {
    const panel = this.add
      .rectangle(cx, cy, 300, 92, 0x0f172a, 0.86)
      .setStrokeStyle(2, 0x475569);

    const titleText = this.add.text(cx - 136, cy - 36, 'Dino', {
      fontSize: '15px',
      color: '#f8fafc',
      fontStyle: 'bold',
    });

    const roleText = this.add
      .text(cx + 136, cy - 36, 'J1', {
        fontSize: '12px',
        color: '#facc15',
        fontStyle: 'bold',
      })
      .setOrigin(1, 0);

    const itemText = this.add.text(cx - 136, cy - 12, 'Ítem: Manos vacías', {
      fontSize: '13px',
      color: '#cbd5e1',
    });

    const abilityBg = this.add
      .rectangle(cx, cy + 24, 272, 16, 0x1e293b, 1)
      .setStrokeStyle(1, 0x475569);
    const abilityFill = this.add
      .rectangle(cx - 134, cy + 24, 268, 12, 0x22c55e, 1)
      .setOrigin(0, 0.5);
    const abilityLabel = this.add
      .text(cx, cy + 24, 'Habilidad lista', {
        fontSize: '11px',
        color: '#ffffff',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);

    return {
      panel,
      titleText,
      roleText,
      itemText,
      abilityBg,
      abilityFill,
      abilityLabel,
    };
  }

  private handleHudUpdate(snapshot: HudSnapshot): void {
    const laserPct = Math.round(snapshot.laserCharge);
    this.laserBarFill.width = 368 * Phaser.Math.Clamp(laserPct / 100, 0, 1);
    this.laserText.setText(`LÁSER GIGANTE: ${laserPct}%`);

    if (laserPct > this.lastLaserCharge) {
      this.tweens.add({
        targets: [this.laserBarBg, this.laserText],
        scale: 1.06,
        duration: 120,
        yoyo: true,
      });
    }
    this.lastLaserCharge = laserPct;

    // Meteor countdown
    const secs = Math.max(0, Math.ceil(snapshot.timeRemaining));
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    const formatted = `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
    const urgent = secs <= GAME_CONFIG.timers.meteorUrgentThresholdSeconds;
    const blinkOn = !urgent || Math.floor(this.time.now / 280) % 2 === 0;
    this.timerText.setText(`☄️ ${formatted}`);
    this.timerText.setColor(urgent ? (blinkOn ? '#ef4444' : '#fca5a5') : '#fde047');
    this.timerBg.setStrokeStyle(2, urgent ? 0xef4444 : 0xf97316);

    const miniText =
      snapshot.miniDinoRemaining > 0
        ? ` · Mini-Dino ${Math.ceil(snapshot.miniDinoRemaining)}s`
        : '';
    this.stockText.setText(
      `Tortillas ∞ · Carne ${snapshot.meatStock}/${snapshot.meatMax} · Chiles ${snapshot.chiliStock}/${snapshot.chiliMax}\nTacos: ${snapshot.tacosDelivered} · Fuegos: ${snapshot.activeFires}${miniText}`,
    );
    this.muteBtn.setText(snapshot.muted ? '🔇' : '🔊');

    if (this.dinoCards) {
      this.updateDinoCard(this.dinoCards[0], snapshot.dinos[0], snapshot.mode);
      this.updateDinoCard(this.dinoCards[1], snapshot.dinos[1], snapshot.mode);
    }

    this.drawOffscreenArrows(snapshot.alerts, snapshot.cameraView);
  }

  private updateDinoCard(
    card: DinoCardUI,
    dino: DinoHudSnapshot,
    mode: HudSnapshot['mode'],
  ): void {
    const className = getDinoSpanishLabel(dino.dinoClass);
    card.titleText.setText(`Dino ${dino.id}: ${className}`);

    if (mode === '1P') {
      card.roleText
        .setText(dino.hasHat ? '🎩 ACTIVO' : `🤖 DINOBOT`)
        .setColor(dino.hasHat ? '#facc15' : '#94a3b8');
      card.panel.setStrokeStyle(2, dino.hasHat ? 0xfacc15 : 0x475569);
    } else {
      const keyLabel = dino.id === 1 ? 'J1 [Q/F]' : 'J2 [SHIFT]';
      card.roleText.setText(keyLabel).setColor('#38bdf8');
      card.panel.setStrokeStyle(2, 0x38bdf8);
    }

    card.itemText.setText(`Ítem: ${getItemSpanishLabel(dino.carriedItem)}`);

    const total = Math.max(0.1, dino.abilityCooldownTotal);
    const readyRatio = 1 - Phaser.Math.Clamp(dino.abilityCooldownRemaining / total, 0, 1);
    card.abilityFill.width = 268 * readyRatio;
    card.abilityFill.fillColor = readyRatio >= 1 ? 0x22c55e : 0xf59e0b;
    const abilityName = getDinoAbilityLabel(dino.dinoClass);
    const keyHint = mode === '2P' && dino.id === 2 ? 'Shift' : 'F';
    card.abilityLabel.setText(
      readyRatio >= 1
        ? `${abilityName} (${keyHint}) LISTA`
        : `${abilityName}: ${dino.abilityCooldownRemaining.toFixed(1)}s`,
    );
  }

  private handleAlert(banner: HudBannerEvent): void {
    this.alertBanner
      .setText(banner.text)
      .setColor(banner.color)
      .setVisible(true);
    this.alertHideTimer?.remove();
    this.alertHideTimer = this.time.delayedCall(banner.durationMs ?? 3000, () => {
      this.alertBanner.setVisible(false);
    });
  }

  private drawOffscreenArrows(
    alerts: OffscreenAlert[],
    view: HudSnapshot['cameraView'],
  ): void {
    this.arrowGraphics.clear();
    this.clearArrowTexts();

    const w = GAME_CONFIG.viewport.width;
    const h = GAME_CONFIG.viewport.height;
    const pad = 42;
    const viewCenterX = view.x + view.width / 2;
    const viewCenterY = view.y + view.height / 2;

    for (const alert of alerts) {
      if (
        alert.worldX >= view.x &&
        alert.worldX <= view.x + view.width &&
        alert.worldY >= view.y &&
        alert.worldY <= view.y + view.height
      ) {
        continue;
      }

      const angle = Math.atan2(alert.worldY - viewCenterY, alert.worldX - viewCenterX);
      const halfW = w / 2 - pad;
      const halfH = h / 2 - pad - 40;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const scale = Math.min(
        Math.abs(cos) > 0.001 ? halfW / Math.abs(cos) : 9999,
        Math.abs(sin) > 0.001 ? halfH / Math.abs(sin) : 9999,
      );
      const ax = w / 2 + cos * scale;
      const ay = h / 2 + sin * scale;

      const color = alert.kind === 'PTERODACTYL' ? 0xc084fc : 0xf97316;
      const tipX = ax + cos * 14;
      const tipY = ay + sin * 14;
      const leftX = ax + Math.cos(angle + 2.4) * 14;
      const leftY = ay + Math.sin(angle + 2.4) * 14;
      const rightX = ax + Math.cos(angle - 2.4) * 14;
      const rightY = ay + Math.sin(angle - 2.4) * 14;

      this.arrowGraphics.fillStyle(color, 0.95);
      this.arrowGraphics.fillTriangle(tipX, tipY, leftX, leftY, rightX, rightY);
      this.arrowGraphics.lineStyle(2, 0xffffff, 0.9);
      this.arrowGraphics.strokeTriangle(tipX, tipY, leftX, leftY, rightX, rightY);

      const label = this.add
        .text(ax - cos * 22, ay - sin * 22, alert.label, {
          fontSize: '12px',
          color: '#ffffff',
          fontStyle: 'bold',
          backgroundColor: '#0f172acc',
          padding: { x: 4, y: 2 },
        })
        .setOrigin(0.5)
        .setDepth(31);
      this.arrowTexts.push(label);
    }
  }

  private clearArrowTexts(): void {
    for (const t of this.arrowTexts) {
      t.destroy();
    }
    this.arrowTexts = [];
  }
}
