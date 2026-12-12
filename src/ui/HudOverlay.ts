import {
  GAME_CONFIG,
  getDinoAbilityLabel,
  getDinoSpanishLabel,
} from '../config/gameConfig';
import { validateScoreSubmission } from '../domain/leaderboardValidation';
import type { ProjectedLabel } from '../game3d/KitchenManager3D';
import { getItemSpanishLabel } from '../game3d/itemLabels';
import {
  fetchLeaderboard,
  fetchPrehistoricRecipeName,
  submitScore,
} from '../services/awsService';
import { audioSystem } from '../systems/AudioSystem';
import type {
  DinoHudSnapshot,
  GameEndPayload,
  GameMode,
  HudSnapshot,
  LeaderboardResponse,
  OffscreenAlert,
} from '../types/gameTypes';

export interface HudCallbacks {
  onStartGame: (mode: GameMode) => void;
  onReturnMenu: () => void;
  onToggleMute: () => void;
}

interface PooledTagEl {
  root: HTMLDivElement;
  text: HTMLSpanElement;
  bar: HTMLDivElement;
  fill: HTMLDivElement;
  lastText: string;
  lastColor: string;
  lastSx: number;
  lastSy: number;
  lastProg: string;
  lastProgColor: string;
}

export class HudOverlay {
  private readonly container: HTMLElement;
  private readonly callbacks: HudCallbacks;
  private readonly root: HTMLDivElement;

  private menuLayer!: HTMLDivElement;
  private playLayer!: HTMLDivElement;
  private endLayer!: HTMLDivElement;

  // Menu
  private recipeEl!: HTMLDivElement;

  // Playing HUD elements
  private worldLayer!: HTMLDivElement;
  private floatingLayer!: HTMLDivElement;
  private arrowsLayer!: HTMLDivElement;
  private stockText!: HTMLSpanElement;
  private muteBtn!: HTMLButtonElement;
  private laserWrap!: HTMLDivElement;
  private laserFill!: HTMLDivElement;
  private laserText!: HTMLDivElement;
  private timerEl!: HTMLDivElement;
  private alertEl!: HTMLDivElement;
  private alertTimeout?: number;
  private lastLaser = 0;

  private dinoCards: {
    card: HTMLDivElement;
    title: HTMLSpanElement;
    role: HTMLSpanElement;
    item: HTMLDivElement;
    fill: HTMLDivElement;
    abilityText: HTMLSpanElement;
  }[] = [];

  private readonly tagPool: PooledTagEl[] = [];

  // End screen
  private endTitle!: HTMLDivElement;
  private endStats!: HTMLDivElement;
  private endSource!: HTMLSpanElement;
  private endRows!: HTMLDivElement;
  private endFormWrap!: HTMLDivElement;
  private teamInput!: HTMLInputElement;
  private saveBtn!: HTMLButtonElement;
  private formError!: HTMLDivElement;
  private endMode: GameMode = '1P';
  private lastEndPayload: GameEndPayload | null = null;

  constructor(container: HTMLElement, callbacks: HudCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.root = document.createElement('div');
    this.root.className = 'rex-hud-root';
    this.container.appendChild(this.root);

    this.buildMenuLayer();
    this.buildPlayLayer();
    this.buildEndLayer();
    this.showMenu();
  }

  isTypingInInput(): boolean {
    return document.activeElement === this.teamInput;
  }

  showMenu(): void {
    this.menuLayer.style.display = 'flex';
    this.playLayer.style.display = 'none';
    this.endLayer.style.display = 'none';
    this.clearProjectedTags();

    void fetchPrehistoricRecipeName().then((name) => {
      this.recipeEl.textContent = `🌮 Especial Jurásico de Hoy: ${name}`;
    });
  }

  showPlaying(): void {
    this.menuLayer.style.display = 'none';
    this.playLayer.style.display = 'block';
    this.endLayer.style.display = 'none';
    this.lastLaser = 0;
  }

  showEnd(payload: GameEndPayload): void {
    this.lastEndPayload = payload;
    this.endMode = payload.mode;
    this.menuLayer.style.display = 'none';
    this.playLayer.style.display = 'none';
    this.endLayer.style.display = 'flex';
    this.clearProjectedTags();

    this.endTitle.textContent = payload.victory
      ? '¡METEORITO DESTRUIDO!'
      : '¡IMPACTO DEL METEORITO!';
    this.endTitle.style.color = payload.victory ? '#4ade80' : '#ef4444';

    const mins = Math.floor(Math.max(0, Math.ceil(payload.timeRemaining)) / 60);
    const secs = Math.max(0, Math.ceil(payload.timeRemaining)) % 60;
    const formatted = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

    this.endStats.textContent = `Modo: ${payload.mode === '1P' ? '1 Jugador + Dinobot' : '2 Jugadores Local'} · Tiempo Restante: ${formatted} · Tacos: ${payload.tacosDelivered} · Láser: ${Math.round(payload.laserCharge)}%`;

    this.endFormWrap.style.display = payload.victory ? 'flex' : 'none';
    this.formError.textContent = '';
    this.teamInput.value = '';
    this.saveBtn.disabled = false;
    this.saveBtn.textContent = 'GUARDAR PUNTAJE';

    this.endSource.textContent = 'CARGANDO...';
    this.endRows.textContent = 'Cargando puntajes...';
    void fetchLeaderboard().then((res) => this.renderLeaderboard(res));
  }

  showAlertBanner(text: string, color: string): void {
    this.alertEl.textContent = text;
    this.alertEl.style.color = color;
    this.alertEl.classList.add('visible');
    if (this.alertTimeout) {
      window.clearTimeout(this.alertTimeout);
    }
    this.alertTimeout = window.setTimeout(() => {
      this.alertEl.classList.remove('visible');
    }, 3000);
  }

  spawnProjectedFloatingText(sx: number, sy: number, text: string, color: string): void {
    const el = document.createElement('div');
    el.className = 'rex-floating-text';
    el.textContent = text;
    el.style.color = color;
    el.style.left = `${sx}px`;
    el.style.top = `${sy}px`;
    this.floatingLayer.appendChild(el);
    window.setTimeout(() => el.remove(), 1080);
  }

  updateHud(snapshot: HudSnapshot, fps: number): void {
    const pct = Math.round(snapshot.laserCharge);
    this.laserFill.style.width = `${Math.min(100, Math.max(0, pct))}%`;
    this.laserText.textContent = `LÁSER GIGANTE: ${pct}%`;
    if (pct > this.lastLaser) {
      this.laserWrap.classList.add('pulse');
      window.setTimeout(() => this.laserWrap.classList.remove('pulse'), 160);
    }
    this.lastLaser = pct;

    const secs = Math.max(0, Math.ceil(snapshot.timeRemaining));
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    this.timerEl.textContent = `☄️ ${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
    const urgent = secs <= GAME_CONFIG.timers.meteorUrgentThresholdSeconds;
    this.timerEl.classList.toggle('urgent', urgent);

    const mini =
      snapshot.miniDinoRemaining > 0
        ? ` · Mini-Dino ${Math.ceil(snapshot.miniDinoRemaining)}s`
        : '';
    this.stockText.textContent = `Tortillas ∞ · Carne ${snapshot.meatStock}/${snapshot.meatMax} · Chiles ${snapshot.chiliStock}/${snapshot.chiliMax} | Tacos: ${snapshot.tacosDelivered} · Fuegos: ${snapshot.activeFires}${mini} · ${Math.round(fps)} FPS`;
    this.muteBtn.textContent = snapshot.muted ? '🔇' : '🔊';

    this.updateDinoCard(0, snapshot.dinos[0], snapshot.mode);
    this.updateDinoCard(1, snapshot.dinos[1], snapshot.mode);
  }

  private lastArrowsKey = '';
  private telemetryEl!: HTMLDivElement;

  updateProjectedLabels(
    items: (ProjectedLabel & { sx: number; sy: number; visible: boolean })[],
    viewW: number,
    viewH: number,
  ): void {
    let used = 0;
    for (const item of items) {
      if (
        !item.visible ||
        item.sx < 70 ||
        item.sx > viewW - 70 ||
        item.sy < 82 ||
        item.sy > viewH - 115
      ) {
        continue;
      }

      const el = this.getOrCreateTag(used++);
      const rx = Math.round(item.sx);
      const ry = Math.round(item.sy);
      if (el.root.style.display !== 'flex') {
        el.root.style.display = 'flex';
      }
      if (rx !== el.lastSx || ry !== el.lastSy) {
        el.lastSx = rx;
        el.lastSy = ry;
        el.root.style.transform = `translate3d(${rx}px, ${ry}px, 0) translate(-50%, -100%)`;
      }
      if (item.text !== el.lastText) {
        el.lastText = item.text;
        el.text.textContent = item.text;
      }
      if (item.color !== el.lastColor) {
        el.lastColor = item.color;
        el.text.style.color = item.color;
      }

      if (item.progress !== undefined) {
        const pct = `${Math.round(item.progress * 100)}%`;
        const pCol = item.progressColor ?? '#22c55e';
        if (el.bar.style.display !== 'block') el.bar.style.display = 'block';
        if (pct !== el.lastProg) {
          el.lastProg = pct;
          el.fill.style.width = pct;
        }
        if (pCol !== el.lastProgColor) {
          el.lastProgColor = pCol;
          el.fill.style.backgroundColor = pCol;
        }
      } else if (el.bar.style.display !== 'none') {
        el.bar.style.display = 'none';
      }
    }

    for (let i = used; i < this.tagPool.length; i++) {
      if (this.tagPool[i].root.style.display !== 'none') {
        this.tagPool[i].root.style.display = 'none';
      }
    }
  }

  updateOffscreenArrows(
    alerts: (OffscreenAlert & { sx: number; sy: number; inView: boolean })[],
    viewW: number,
    viewH: number,
  ): void {
    const offscreen = alerts.filter((a) => !a.inView);
    if (offscreen.length === 0) {
      if (this.lastArrowsKey !== '') {
        this.lastArrowsKey = '';
        this.arrowsLayer.innerHTML = '';
      }
      return;
    }

    const cx = viewW / 2;
    const cy = viewH / 2;
    const padX = 72;
    const padY = 92;
    const key = offscreen.map((a) => `${a.id}:${Math.round(a.sx)}:${Math.round(a.sy)}`).join('|');
    if (key === this.lastArrowsKey) {
      return;
    }
    this.lastArrowsKey = key;
    this.arrowsLayer.innerHTML = '';

    for (const a of offscreen) {
      const angle = Math.atan2(a.sy - cy, a.sx - cx);
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const halfW = cx - padX;
      const halfH = cy - padY;
      const scale = Math.min(
        Math.abs(cos) > 0.001 ? halfW / Math.abs(cos) : 9999,
        Math.abs(sin) > 0.001 ? halfH / Math.abs(sin) : 9999,
      );
      const ax = cx + cos * scale;
      const ay = cy + sin * scale;

      const el = document.createElement('div');
      el.className = `rex-edge-arrow ${a.kind === 'PTERODACTYL' ? 'ptero' : ''}`;
      el.style.left = `${Math.round(ax)}px`;
      el.style.top = `${Math.round(ay)}px`;
      el.textContent = a.label;
      this.arrowsLayer.appendChild(el);
    }
  }

  updateTelemetry(data: Record<string, string | number | boolean>): void {
    if (!this.telemetryEl) {
      this.telemetryEl = document.createElement('div');
      this.telemetryEl.id = 'rex-telemetry';
      this.telemetryEl.style.display = 'none';
      this.root.appendChild(this.telemetryEl);
    }
    for (const [k, v] of Object.entries(data)) {
      this.telemetryEl.setAttribute(`data-${k}`, String(v));
    }
  }

  private clearProjectedTags(): void {
    for (const t of this.tagPool) {
      t.root.style.display = 'none';
    }
    this.lastArrowsKey = '';
    this.arrowsLayer.innerHTML = '';
    this.floatingLayer.innerHTML = '';
  }

  private getOrCreateTag(index: number): PooledTagEl {
    if (this.tagPool[index]) {
      return this.tagPool[index];
    }
    const root = document.createElement('div');
    root.className = 'rex-world-tag';
    const text = document.createElement('span');
    const bar = document.createElement('div');
    bar.className = 'rex-tag-bar';
    const fill = document.createElement('div');
    fill.className = 'rex-tag-bar-fill';
    bar.appendChild(fill);
    root.appendChild(text);
    root.appendChild(bar);
    this.worldLayer.appendChild(root);
    const entry: PooledTagEl = {
      root,
      text,
      bar,
      fill,
      lastText: '',
      lastColor: '',
      lastSx: -9999,
      lastSy: -9999,
      lastProg: '',
      lastProgColor: '',
    };
    this.tagPool.push(entry);
    return entry;
  }

  private updateDinoCard(idx: number, dino: DinoHudSnapshot, mode: GameMode): void {
    const c = this.dinoCards[idx];
    if (!c) return;

    c.title.textContent = `Dino ${dino.id}: ${getDinoSpanishLabel(dino.dinoClass)}`;
    if (mode === '1P') {
      c.role.textContent = dino.hasHat ? '🎩 ACTIVO' : '🤖 DINOBOT';
      c.role.style.color = dino.hasHat ? '#facc15' : '#94a3b8';
      c.card.classList.toggle('active-hat', dino.hasHat);
      c.card.classList.remove('coop');
    } else {
      c.role.textContent = dino.id === 1 ? 'J1 [Q/F]' : 'J2 [SHIFT]';
      c.role.style.color = '#38bdf8';
      c.card.classList.remove('active-hat');
      c.card.classList.add('coop');
    }

    c.item.textContent = `Ítem: ${getItemSpanishLabel(dino.carriedItem)}`;

    const total = Math.max(0.1, dino.abilityCooldownTotal);
    const readyRatio =
      1 - Math.min(1, Math.max(0, dino.abilityCooldownRemaining / total));
    c.fill.style.width = `${Math.round(readyRatio * 100)}%`;
    c.fill.style.backgroundColor = readyRatio >= 1 ? '#22c55e' : '#f59e0b';
    const abilityName = getDinoAbilityLabel(dino.dinoClass);
    const hint = mode === '2P' && dino.id === 2 ? 'Shift' : 'F';
    c.abilityText.textContent =
      readyRatio >= 1
        ? `${abilityName} (${hint}) LISTA`
        : `${abilityName}: ${dino.abilityCooldownRemaining.toFixed(1)}s`;
  }

  private renderLeaderboard(res: LeaderboardResponse): void {
    this.endSource.textContent = res.source === 'aws' ? '☁️ AWS LIVE' : '💾 LOCAL FALLBACK';
    this.endSource.style.color = res.source === 'aws' ? '#4ade80' : '#fbbf24';

    if (res.entries.length === 0) {
      this.endRows.textContent = 'Aún no hay puntajes registrados.';
      return;
    }

    this.endRows.textContent = res.entries
      .map((e, idx) => {
        const rank = `${idx + 1}.`;
        const name = e.teamName.padEnd(11, ' ');
        const time = `${e.timeRemaining.toFixed(1)}s`.padStart(7, ' ');
        const tacos = `${e.tacosDelivered} tacos`.padStart(9, ' ');
        return `${rank} ${name} ${time}   ${tacos}   [${e.mode}]`;
      })
      .join('\n');
  }

  private buildMenuLayer(): void {
    this.menuLayer = document.createElement('div');
    this.menuLayer.className = 'rex-modal-backdrop rex-menu-backdrop';

    const card = document.createElement('div');
    card.className = 'rex-menu-card';

    const title = document.createElement('div');
    title.className = 'rex-title';
    title.textContent = 'REXSURVIVOR';

    const sub = document.createElement('div');
    sub.className = 'rex-subtitle';
    sub.textContent = 'Cocina 3D · Física Real · Salva la Tierra del Meteorito';

    this.recipeEl = document.createElement('div');
    this.recipeEl.className = 'rex-recipe-banner';
    this.recipeEl.textContent = '🌮 Especial Jurásico de Hoy: Cargando...';

    const btns = document.createElement('div');
    btns.className = 'rex-btn-stack';

    const btn1p = document.createElement('button');
    btn1p.className = 'rex-btn rex-btn-1p';
    btn1p.textContent = '1 Jugador (Modo Sombrero + Dinobot)';
    btn1p.onclick = () => {
      audioSystem.unlock();
      audioSystem.playUiClick();
      this.callbacks.onStartGame('1P');
    };

    const btn2p = document.createElement('button');
    btn2p.className = 'rex-btn rex-btn-2p';
    btn2p.textContent = '2 Jugadores Local';
    btn2p.onclick = () => {
      audioSystem.unlock();
      audioSystem.playUiClick();
      this.callbacks.onStartGame('2P');
    };

    btns.append(btn1p, btn2p);

    const ctrlBox = document.createElement('div');
    ctrlBox.className = 'rex-controls-box';
    const ctrlTitle = document.createElement('div');
    ctrlTitle.className = 'rex-controls-title';
    ctrlTitle.textContent = 'GUÍA RÁPIDA DE CONTROLES';
    const ctrlLines = document.createElement('div');
    ctrlLines.innerHTML =
      '<div><strong>1P:</strong> Mover [WASD / Flechas] · Interactuar / Picar / Extintor [E / Espacio] · Sombrero [Q / Shift] · Habilidad [F]</div>' +
      '<div><strong>2P:</strong> Jugador 1 [WASD + E + Q/F] &nbsp;|&nbsp; Jugador 2 [Flechas + Enter + Shift]</div>' +
      '<div><strong>Audio:</strong> Silenciar [M] &nbsp;·&nbsp; <strong>Meta:</strong> Carga el Núcleo Láser al 100% antes de 04:00</div>';
    ctrlBox.append(ctrlTitle, ctrlLines);

    card.append(title, sub, this.recipeEl, btns, ctrlBox);
    this.menuLayer.appendChild(card);
    this.root.appendChild(this.menuLayer);
  }

  private buildPlayLayer(): void {
    this.playLayer = document.createElement('div');
    this.playLayer.className = 'rex-hud-root';

    this.worldLayer = document.createElement('div');
    this.worldLayer.className = 'rex-world-layer';
    this.floatingLayer = document.createElement('div');
    this.floatingLayer.className = 'rex-world-layer';
    this.arrowsLayer = document.createElement('div');
    this.arrowsLayer.className = 'rex-world-layer';

    const topbar = document.createElement('div');
    topbar.className = 'rex-topbar';

    const stockPill = document.createElement('div');
    stockPill.className = 'rex-glass-pill rex-stock-pill';
    this.stockText = document.createElement('span');
    this.muteBtn = document.createElement('button');
    this.muteBtn.className = 'rex-mute-btn';
    this.muteBtn.textContent = '🔊';
    this.muteBtn.onclick = () => this.callbacks.onToggleMute();
    stockPill.append(this.stockText, this.muteBtn);

    this.laserWrap = document.createElement('div');
    this.laserWrap.className = 'rex-laser-wrap';
    const track = document.createElement('div');
    track.className = 'rex-laser-track';
    this.laserFill = document.createElement('div');
    this.laserFill.className = 'rex-laser-fill';
    this.laserText = document.createElement('div');
    this.laserText.className = 'rex-laser-label';
    this.laserText.textContent = 'LÁSER GIGANTE: 0%';
    track.append(this.laserFill, this.laserText);
    this.laserWrap.appendChild(track);

    this.timerEl = document.createElement('div');
    this.timerEl.className = 'rex-glass-pill rex-timer-pill';
    this.timerEl.textContent = '☄️ 04:00';

    topbar.append(stockPill, this.laserWrap, this.timerEl);

    this.alertEl = document.createElement('div');
    this.alertEl.className = 'rex-alert-banner';

    const bottomBar = document.createElement('div');
    bottomBar.className = 'rex-bottom-bar';
    for (let i = 0; i < 2; i++) {
      const card = document.createElement('div');
      card.className = 'rex-dino-card';
      const head = document.createElement('div');
      head.className = 'rex-card-head';
      const title = document.createElement('span');
      const role = document.createElement('span');
      head.append(title, role);

      const item = document.createElement('div');
      item.className = 'rex-card-item';

      const bar = document.createElement('div');
      bar.className = 'rex-ability-bar';
      const fill = document.createElement('div');
      fill.className = 'rex-ability-fill';
      const abilityText = document.createElement('span');
      abilityText.className = 'rex-ability-text';
      bar.append(fill, abilityText);

      card.append(head, item, bar);
      bottomBar.appendChild(card);
      this.dinoCards.push({ card, title, role, item, fill, abilityText });
    }

    this.playLayer.append(
      this.worldLayer,
      this.floatingLayer,
      this.arrowsLayer,
      topbar,
      this.alertEl,
      bottomBar,
    );
    this.root.appendChild(this.playLayer);
  }

  private buildEndLayer(): void {
    this.endLayer = document.createElement('div');
    this.endLayer.className = 'rex-modal-backdrop';

    const card = document.createElement('div');
    card.className = 'rex-end-card';

    this.endTitle = document.createElement('div');
    this.endTitle.className = 'rex-end-title';

    this.endStats = document.createElement('div');
    this.endStats.className = 'rex-end-stats';

    const lbBox = document.createElement('div');
    lbBox.className = 'rex-leaderboard-box';
    const lbHeader = document.createElement('div');
    lbHeader.className = 'rex-lb-header';
    const lbTitle = document.createElement('span');
    lbTitle.textContent = 'TABLA DE CLASIFICACIÓN (TOP 5)';
    this.endSource = document.createElement('span');
    lbHeader.append(lbTitle, this.endSource);
    this.endRows = document.createElement('div');
    this.endRows.className = 'rex-lb-rows';
    lbBox.append(lbHeader, this.endRows);

    this.endFormWrap = document.createElement('div');
    this.endFormWrap.className = 'rex-score-form';
    this.teamInput = document.createElement('input');
    this.teamInput.className = 'rex-score-input';
    this.teamInput.maxLength = 10;
    this.teamInput.placeholder = 'EQUIPO (3-10)';

    this.saveBtn = document.createElement('button');
    this.saveBtn.className = 'rex-btn rex-btn-1p';
    this.saveBtn.style.width = 'auto';
    this.saveBtn.style.padding = '8px 18px';
    this.saveBtn.style.fontSize = '15px';
    this.saveBtn.textContent = 'GUARDAR PUNTAJE';

    this.formError = document.createElement('div');
    this.formError.className = 'rex-form-error';

    this.saveBtn.onclick = async () => {
      if (!this.lastEndPayload) return;
      const check = validateScoreSubmission({
        teamName: this.teamInput.value,
        timeRemaining: this.lastEndPayload.timeRemaining,
        tacosDelivered: this.lastEndPayload.tacosDelivered,
        mode: this.lastEndPayload.mode,
      });
      if (!check.valid) {
        this.formError.textContent = check.error;
        return;
      }
      this.saveBtn.disabled = true;
      this.saveBtn.textContent = 'GUARDANDO...';
      this.formError.textContent = '';
      try {
        const updated = await submitScore(check.data);
        this.renderLeaderboard(updated);
        audioSystem.playTacoDeliver();
        this.endFormWrap.style.display = 'none';
      } catch (err) {
        this.saveBtn.disabled = false;
        this.saveBtn.textContent = 'GUARDAR PUNTAJE';
        this.formError.textContent =
          err instanceof Error ? err.message : 'Error al guardar.';
      }
    };

    this.endFormWrap.append(this.teamInput, this.saveBtn, this.formError);

    const actions = document.createElement('div');
    actions.className = 'rex-end-actions';
    const replayBtn = document.createElement('button');
    replayBtn.className = 'rex-btn rex-btn-1p';
    replayBtn.style.width = 'auto';
    replayBtn.style.padding = '10px 22px';
    replayBtn.style.fontSize = '16px';
    replayBtn.textContent = 'JUGAR DE NUEVO';
    replayBtn.onclick = () => {
      audioSystem.playUiClick();
      this.callbacks.onStartGame(this.endMode);
    };

    const menuBtn = document.createElement('button');
    menuBtn.className = 'rex-btn rex-btn-secondary';
    menuBtn.textContent = 'MENÚ PRINCIPAL';
    menuBtn.onclick = () => {
      audioSystem.playUiClick();
      this.callbacks.onReturnMenu();
    };

    actions.append(replayBtn, menuBtn);
    card.append(
      this.endTitle,
      this.endStats,
      lbBox,
      this.endFormWrap,
      actions,
    );
    this.endLayer.appendChild(card);
    this.root.appendChild(this.endLayer);
  }
}
