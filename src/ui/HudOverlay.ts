import {
  GAME_CONFIG,
  getDinoAbilityLabel,
  getDinoSpanishLabel,
} from '../config/gameConfig';
import {
  computeNextAtmosphereOverlayState,
  isExtinctionWindowActive,
} from '../domain/atmosphereAndAudioLogic';
import {
  getNorthCrystalStreamZ,
  getValleyBoundaryPolygon,
  getWestLavaRiverX,
} from '../domain/worldShape';
import {
  buildChromaticKeyboard,
  midiToFrequency,
  type InstrumentId,
  type PianoKeySpec,
} from '../domain/musicStudioLogic';
import { GUIDED_SONGS } from '../domain/musicSongs';
import { GAME_OST_SONGS } from '../domain/meteorSongs';
import { MUSIC_GROOVES, type MusicGroove } from '../domain/musicGrooves';
import { validateScoreSubmission } from '../domain/leaderboardValidation';
import type { ProjectedLabel } from '../game3d/KitchenManager3D';
import { getItemSpanishLabel } from '../game3d/itemLabels';
import {
  CONTROL_ACTION_META,
  formatKeyCodeLabel,
  loadKeyBindings,
  rebindControlAction,
  resetKeyBindings,
  type ControlAction,
  type KeyBindings,
} from '../services/controlsConfig';
import {
  fetchBedrockMatchCoach,
  fetchLeaderboard,
  fetchPrehistoricRecipe,
  submitScore,
} from '../services/awsService';
import { audioSystem } from '../systems/AudioSystem';
import type {
  CameraPreset,
  DifficultyLevel,
  DinoHudSnapshot,
  GameEndPayload,
  GameMode,
  HudSnapshot,
  LeaderboardResponse,
  MiniMapSnapshot,
  OffscreenAlert,
  PlayStyle,
} from '../types/gameTypes';

export interface HudCallbacks {
  onStartGame: (mode: GameMode, playStyle: PlayStyle, difficulty: DifficultyLevel) => void;
  onReturnMenu: () => void;
  onToggleMute: () => void;
  onCycleCamera: () => void;
  onTogglePause: () => void;
  onRestartMatch: () => void;
  onWarpHome: () => void;
  onResetOpenWorldSave: () => void;
  onSetSfxVolume: (vol: number) => void;
  onSetMusicVolume: (vol: number) => void;
  onToggleBloom: (enabled: boolean) => void;
  onPlayMusicNote?: (midi: number, instrument: InstrumentId, token: string) => void;
  onReleaseMusicNote?: (token: string) => void;
  onChangeMusicOctave?: (octave: number) => void;
  onToggleGroove?: (enabled: boolean) => void;
  onSelectGuidedSong?: (songId: string | null) => void;
  onToggleSongDemo?: (playing: boolean) => void;
  onStartMeteorRhythm?: () => void;
  onSelectMusicGroove?: (groove: MusicGroove) => void;
  onSwitchPlayStyle?: (style: PlayStyle) => void;
  onKeyBindingsChanged?: (bindings: KeyBindings) => void;
}

interface PooledTagEl {
  root: HTMLDivElement;
  text: HTMLSpanElement;
  iconsRow: HTMLDivElement;
  bar: HTMLDivElement;
  fill: HTMLDivElement;
  lastText: string;
  lastColor: string;
  lastSx: number;
  lastSy: number;
  lastProg: string;
  lastProgColor: string;
  lastIconsKey: string;
  lastFlagsKey: string;
}

export class HudOverlay {
  private readonly container: HTMLElement;
  private readonly callbacks: HudCallbacks;
  private readonly root: HTMLDivElement;
  private warpOverlay!: HTMLDivElement;

  private menuLayer!: HTMLDivElement;
  private playLayer!: HTMLDivElement;
  private pauseLayer!: HTMLDivElement;
  private endLayer!: HTMLDivElement;
  private controlsLayer!: HTMLDivElement;
  private cutsceneCaptionEl!: HTMLDivElement;

  // Custom keybindings modal & menu guide
  private keyBindings: KeyBindings = loadKeyBindings();
  private capturingAction: ControlAction | null = null;
  private readonly controlsKeyBtns = new Map<ControlAction, HTMLButtonElement>();
  private controlsStatusEl!: HTMLDivElement;
  private menuCtrlLines!: HTMLDivElement;

  // Menu & Bedrock Showcase
  private bedrockSourceBadgeEl!: HTMLSpanElement;
  private bedrockRefreshBtn!: HTMLButtonElement;
  private bedrockRecipeNameEl!: HTMLDivElement;
  private bedrockTaglineEl!: HTMLDivElement;
  private recipeAiFooterEl!: HTMLDivElement;
  private recipeRequestSeq = 0;
  private selectedDifficulty: DifficultyLevel = 'NORMAL';
  private readonly diffBtns = new Map<DifficultyLevel, HTMLButtonElement>();

  // Playing HUD elements
  private atmosphereOverlay!: HTMLDivElement;
  private atmosphereAlpha = 0;
  private worldLayer!: HTMLDivElement;
  private floatingLayer!: HTMLDivElement;
  private arrowsLayer!: HTMLDivElement;
  private recipesCard!: HTMLDivElement;
  private recipeClassicRow!: HTMLDivElement;
  private recipeSpicyRow!: HTMLDivElement;
  private classicChips: HTMLSpanElement[] = [];
  private spicyChips: HTMLSpanElement[] = [];
  private recipesCollapsed = false;
  private stockText!: HTMLSpanElement;
  private quickNavMenuBtn!: HTMLButtonElement;
  private quickNavMusicBtn!: HTMLButtonElement;
  private quickNavMissionBtn!: HTMLButtonElement;
  private quickNavFreeBtn!: HTMLButtonElement;
  private quickNavControlsBtn!: HTMLButtonElement;
  private progressText!: HTMLSpanElement;
  private camBtn!: HTMLButtonElement;
  private muteBtn!: HTMLButtonElement;
  private pauseBtn!: HTMLButtonElement;
  private laserWrap!: HTMLDivElement;
  private laserFill!: HTMLDivElement;
  private laserText!: HTMLDivElement;
  private overheatAlert!: HTMLDivElement;
  private timerEl!: HTMLDivElement;
  private orderBar!: HTMLDivElement;
  private orderLabelEl!: HTMLSpanElement;
  private orderFillEl!: HTMLDivElement;
  private comboBadgeEl!: HTMLSpanElement;
  private minimapBox!: HTMLDivElement;
  private minimapCanvas!: HTMLCanvasElement;
  private minimapCtx!: CanvasRenderingContext2D | null;
  private compassEl!: HTMLDivElement;
  private realmCard!: HTMLDivElement;
  private realmTitleEl!: HTMLDivElement;
  private realmStepsEl!: HTMLDivElement;
  private readonly valleyOutline = getValleyBoundaryPolygon(48, 0);
  private alertEl!: HTMLDivElement;
  private alertTimeout?: number;
  private lastLaser = 0;

  // Pause modal controls
  private pauseWarpBtn!: HTMLButtonElement;
  private pauseResetSaveBtn!: HTMLButtonElement;
  private pauseSwitchMusicBtn!: HTMLButtonElement;
  private pauseSwitchMissionBtn!: HTMLButtonElement;
  private pauseSwitchFreeBtn!: HTMLButtonElement;
  private sfxSlider!: HTMLInputElement;
  private sfxValLabel!: HTMLSpanElement;
  private musicSlider!: HTMLInputElement;
  private musicValLabel!: HTMLSpanElement;
  private bloomRow!: HTMLLabelElement;
  private bloomCheckbox!: HTMLInputElement;

  private dinoCards: {
    card: HTMLDivElement;
    title: HTMLSpanElement;
    role: HTMLSpanElement;
    hatRingSvg: SVGSVGElement;
    hatRingProgress: SVGCircleElement;
    item: HTMLDivElement;
    fill: HTMLDivElement;
    abilityText: HTMLSpanElement;
  }[] = [];

  private readonly tagPool: PooledTagEl[] = [];

  // Music Studio Dock
  private musicDock!: HTMLDivElement;
  private musicKeysWrap!: HTMLDivElement;
  private musicNoteBadge!: HTMLSpanElement;
  private musicOctaveLabel!: HTMLSpanElement;
  private musicBeatBtn!: HTMLButtonElement;
  private musicGrooveSelect!: HTMLSelectElement;
  private musicInstrument: InstrumentId = 'PIANO';
  private musicOctave = 4;
  private musicBeatOn = false;
  private readonly musicPointers = new Set<number>();
  private readonly musicInstrumentBtns = new Map<InstrumentId, HTMLButtonElement>();
  private readonly musicKeyEls = new Map<number, HTMLButtonElement>();
  private readonly heldMusicKeys = new Map<string, number>();
  private readonly musicKeyTimeouts = new Map<number, number>();
  private readonly musicSongBtns = new Map<string, HTMLButtonElement>();
  private originalSoundBtn!: HTMLButtonElement;
  private useOriginalSound = false;
  private musicDemoBtn!: HTMLButtonElement;
  private meteorRhythmBtn!: HTMLButtonElement;
  private musicGuidePromptEl!: HTMLSpanElement;
  private musicDemoOn = false;
  private activeSongId: string | null = null;
  private activeGuideMidi: number | null = null;
  private bottomBarEl!: HTMLDivElement;

  // End screen
  private endTitle!: HTMLDivElement;
  private endRankRow!: HTMLDivElement;
  private endStats!: HTMLDivElement;
  private endReasonEl!: HTMLDivElement;
  private coachSourceEl!: HTMLSpanElement;
  private coachFocusEl!: HTMLSpanElement;
  private coachTextEl!: HTMLDivElement;
  private coachRequestSeq = 0;
  private endSource!: HTMLSpanElement;
  private endRows!: HTMLDivElement;
  private endFormWrap!: HTMLDivElement;
  private teamInput!: HTMLInputElement;
  private saveBtn!: HTMLButtonElement;
  private formError!: HTMLDivElement;
  private endMode: GameMode = '1P';
  private endPlayStyle: PlayStyle = 'MISSION';
  private endDifficulty: DifficultyLevel = 'NORMAL';
  private lastEndPayload: GameEndPayload | null = null;

  constructor(container: HTMLElement, callbacks: HudCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.root = document.createElement('div');
    this.root.className = 'rex-hud-root';
    this.container.appendChild(this.root);

    this.warpOverlay = document.createElement('div');
    this.warpOverlay.className = 'rex-warp-overlay';
    this.root.appendChild(this.warpOverlay);

    this.buildMenuLayer();
    this.buildPlayLayer();
    this.buildPauseLayer();
    this.buildEndLayer();
    this.buildControlsModal();

    window.addEventListener(
      'keydown',
      (ev) => {
        if (this.capturingAction !== null) {
          ev.preventDefault();
          ev.stopImmediatePropagation();
          if (ev.code === 'Escape') {
            this.capturingAction = null;
            this.refreshControlsModal('Asignación cancelada.');
            return;
          }
          const action = this.capturingAction;
          this.keyBindings = rebindControlAction(this.keyBindings, action, ev.code);
          this.capturingAction = null;
          audioSystem.playUiClick();
          this.refreshControlsModal(
            `Tecla guardada: ${formatKeyCodeLabel(this.keyBindings[action])}`,
          );
          this.refreshControlsGuide();
          this.callbacks.onKeyBindingsChanged?.(this.keyBindings);
          return;
        }
        if (this.controlsLayer.style.display === 'flex' && ev.code === 'Escape') {
          ev.preventDefault();
          ev.stopImmediatePropagation();
          this.closeControlsModal();
        }
      },
      { capture: true },
    );

    this.cutsceneCaptionEl = document.createElement('div');
    this.cutsceneCaptionEl.className = 'rex-cutscene-caption';
    this.cutsceneCaptionEl.style.display = 'none';
    this.root.appendChild(this.cutsceneCaptionEl);

    this.showMenu();
  }

  getKeyBindings(): KeyBindings {
    return this.keyBindings;
  }

  isCapturingKeybind(): boolean {
    return this.capturingAction !== null || this.controlsLayer.style.display === 'flex';
  }

  openControlsModal(): void {
    this.capturingAction = null;
    this.refreshControlsModal(
      'Haz clic en una tecla y presiona la nueva. Esc cancela la captura.',
    );
    this.controlsLayer.style.display = 'flex';
  }

  closeControlsModal(): void {
    this.capturingAction = null;
    if (this.controlsLayer) {
      this.controlsLayer.style.display = 'none';
    }
  }

  isTypingInInput(): boolean {
    return (
      this.isCapturingKeybind() ||
      document.activeElement === this.teamInput ||
      document.activeElement === this.musicGrooveSelect
    );
  }

  triggerWarpFlash(colorCss = 'rgba(56, 189, 248, 0.85)'): void {
    this.warpOverlay.style.background = `radial-gradient(circle at center, rgba(255,255,255,0.92), ${colorCss})`;
    this.warpOverlay.classList.add('active');
    window.setTimeout(() => {
      this.warpOverlay.classList.remove('active');
    }, 180);
  }

  showMenu(): void {
    this.menuLayer.style.display = 'flex';
    this.playLayer.style.display = 'none';
    this.pauseLayer.style.display = 'none';
    this.endLayer.style.display = 'none';
    this.endLayer.classList.remove('victory-rain');
    this.setCutsceneCaption(null);
    this.resetAtmosphereOverlay();
    this.clearProjectedTags();
  }

  private async loadBedrockRecipe(isManualRefresh = false): Promise<void> {
    const seq = ++this.recipeRequestSeq;
    if (this.bedrockRefreshBtn) {
      this.bedrockRefreshBtn.disabled = true;
      this.bedrockRefreshBtn.textContent = '⏳ Generando...';
    }
    if (isManualRefresh && this.bedrockSourceBadgeEl) {
      this.bedrockSourceBadgeEl.textContent = 'CONSULTANDO...';
      this.bedrockSourceBadgeEl.className = 'rex-bedrock-pill local';
    }

    const res = await fetchPrehistoricRecipe();
    if (seq !== this.recipeRequestSeq) return;

    if (this.bedrockRecipeNameEl) {
      this.bedrockRecipeNameEl.textContent = `🌮 ${res.recipeName}`;
    }
    if (this.bedrockTaglineEl) {
      this.bedrockTaglineEl.textContent = res.tagline;
    }
    if (this.recipeAiFooterEl) {
      this.recipeAiFooterEl.textContent = `Bedrock: ${res.recipeName}`;
    }
    if (this.bedrockSourceBadgeEl) {
      if (res.source === 'bedrock') {
        this.bedrockSourceBadgeEl.textContent = 'EN VIVO';
        this.bedrockSourceBadgeEl.className = 'rex-bedrock-pill live';
      } else if (res.source === 'fallback') {
        this.bedrockSourceBadgeEl.textContent = 'API FALLBACK';
        this.bedrockSourceBadgeEl.className = 'rex-bedrock-pill fallback';
      } else {
        this.bedrockSourceBadgeEl.textContent = 'LOCAL';
        this.bedrockSourceBadgeEl.className = 'rex-bedrock-pill local';
      }
    }
    if (this.bedrockRefreshBtn) {
      this.bedrockRefreshBtn.disabled = false;
      this.bedrockRefreshBtn.textContent = '🎲 Nueva Receta';
    }
  }

  showPlaying(): void {
    this.menuLayer.style.display = 'none';
    this.playLayer.style.display = 'block';
    this.pauseLayer.style.display = 'none';
    this.endLayer.style.display = 'none';
    this.endLayer.classList.remove('victory-rain');
    this.setCutsceneCaption(null);
    this.lastLaser = 0;
    this.resetAtmosphereOverlay();
  }

  hidePlayingForCutscene(caption?: string): void {
    this.menuLayer.style.display = 'none';
    this.playLayer.style.display = 'none';
    this.pauseLayer.style.display = 'none';
    this.endLayer.style.display = 'none';
    this.endLayer.classList.remove('victory-rain');
    this.resetAtmosphereOverlay();
    this.clearProjectedTags();
    this.setCutsceneCaption(caption ?? null);
  }

  setCutsceneCaption(caption: string | null): void {
    if (!caption) {
      this.cutsceneCaptionEl.style.display = 'none';
      this.cutsceneCaptionEl.textContent = '';
      return;
    }
    this.cutsceneCaptionEl.textContent = caption;
    this.cutsceneCaptionEl.style.display = 'block';
  }

  getMusicInstrument(): InstrumentId {
    return this.musicInstrument;
  }

  setMeteorRhythmActive(active: boolean, restoreFocus = false): void {
    if (active) this.releaseAllMusicKeys();
    this.playLayer.inert = active;
    this.playLayer.style.visibility = active ? 'hidden' : '';
    if (!active && restoreFocus) this.meteorRhythmBtn.focus();
  }

  getMusicOctave(): number {
    return this.musicOctave;
  }

  resetMusicWorldState(): void {
    this.releaseAllMusicKeys();
    this.musicGrooveSelect.selectedIndex = 0;
    this.musicBeatOn = false;
    this.musicDemoOn = false;
    this.activeSongId = null;
    this.originalSoundBtn.style.display = 'none';
    this.setOriginalSound(false);
    this.activeGuideMidi = null;
    if (this.musicBeatBtn) {
      this.musicBeatBtn.classList.remove('active');
      this.musicBeatBtn.textContent = 'Activar ritmo';
    }
    if (this.musicDemoBtn) {
      this.musicDemoBtn.style.display = 'none';
      this.musicDemoBtn.classList.remove('active');
      this.musicDemoBtn.textContent = 'Escuchar';
    }
    for (const [id, btn] of this.musicSongBtns.entries()) {
      btn.classList.toggle('active', id === 'FREE');
    }
    if (this.musicGuidePromptEl) {
      this.musicGuidePromptEl.style.display = 'none';
      this.musicGuidePromptEl.textContent = '';
    }
    if (this.musicNoteBadge) {
      this.musicNoteBadge.textContent = 'Toca el piano o camina sobre las teclas 3D';
    }
    this.refreshGuideKeyHighlight();
  }

  isOriginalSound(): boolean {
    return this.useOriginalSound;
  }

  private setOriginalSound(enabled: boolean): void {
    this.useOriginalSound = enabled;
    this.originalSoundBtn.classList.toggle('active', enabled);
    this.originalSoundBtn.setAttribute('aria-pressed', String(enabled));
    for (const [id, button] of this.musicInstrumentBtns) {
      button.classList.toggle('active', (!enabled || this.originalSoundBtn.disabled) && id === this.musicInstrument);
    }
  }

  private changeTimbre(original: boolean): void {
    if (this.musicDemoOn) {
      this.setSongDemoPlaying(false);
      this.callbacks.onToggleSongDemo?.(false);
    }
    this.setOriginalSound(original);
  }

  setMusicInstrument(inst: InstrumentId): void {
    this.musicInstrument = inst;
    for (const [id, btn] of this.musicInstrumentBtns.entries()) {
      btn.classList.toggle('active', id === inst);
    }
  }

  setMusicOctave(octave: number): void {
    const clamped = Math.max(3, Math.min(5, octave));
    if (this.musicOctave !== clamped) {
      this.musicOctave = clamped;
      this.renderMusicKeys();
    }
  }

  setSongDemoPlaying(playing: boolean): void {
    this.musicDemoOn = playing;
    if (this.musicDemoBtn) {
      this.musicDemoBtn.classList.toggle('active', playing);
      this.musicDemoBtn.textContent = playing ? 'Detener' : 'Escuchar';
    }
  }

  setMusicGuideState(targetMidi: number | null, promptText: string | null): void {
    this.activeGuideMidi = targetMidi;
    this.refreshGuideKeyHighlight();
    if (this.musicGuidePromptEl) {
      if (promptText) {
        this.musicGuidePromptEl.textContent = promptText;
        this.musicGuidePromptEl.style.display = 'inline-block';
      } else {
        this.musicGuidePromptEl.style.display = 'none';
        this.musicGuidePromptEl.textContent = '';
      }
    }
  }

  private refreshGuideKeyHighlight(): void {
    for (const [midi, el] of this.musicKeyEls.entries()) {
      el.classList.toggle('guide-next', this.activeGuideMidi === midi);
    }
  }

  releaseMusicKey(token: string): void {
    const midi = this.heldMusicKeys.get(token);
    if (midi === undefined) return;
    this.heldMusicKeys.delete(token);
    if (![...this.heldMusicKeys.values()].includes(midi)) {
      this.musicKeyEls.get(midi)?.classList.remove('pressed');
    }
    this.callbacks.onReleaseMusicNote?.(token);
  }

  private releaseAllMusicKeys(): void {
    this.musicPointers.clear();
    for (const token of this.heldMusicKeys.keys()) this.releaseMusicKey(token);
  }

  highlightMusicKey(midi: number, spec?: PianoKeySpec, token?: string): void {
    if (token) this.heldMusicKeys.set(token, midi);
    const el = this.musicKeyEls.get(midi);
    if (el) {
      el.classList.add('pressed');
      const prev = this.musicKeyTimeouts.get(midi);
      if (prev) window.clearTimeout(prev);
      if (!token) {
        this.musicKeyTimeouts.set(midi, window.setTimeout(() => {
          if (![...this.heldMusicKeys.values()].includes(midi)) el.classList.remove('pressed');
        }, 150));
      }
    }
    if (this.musicNoteBadge) {
      const resolved =
        spec ?? buildChromaticKeyboard(this.musicOctave).find((k) => k.midi === midi);
      if (resolved) {
        const hz = midiToFrequency(resolved.midi).toFixed(1);
        this.musicNoteBadge.textContent = `${resolved.spanishName} (${resolved.noteName}) · ${hz} Hz`;
      }
    }
  }

  resetAtmosphereOverlay(): void {
    this.atmosphereAlpha = 0;
    if (this.atmosphereOverlay) {
      this.atmosphereOverlay.style.opacity = '0';
    }
  }

  updateAtmosphereOverlay(
    dt: number,
    totalTimeSec: number,
    opts: { isPterodactylDanger: boolean; isExtinction: boolean },
  ): void {
    if (!this.atmosphereOverlay) return;
    const next = computeNextAtmosphereOverlayState(
      this.atmosphereAlpha,
      dt,
      totalTimeSec,
      opts,
    );
    this.atmosphereAlpha = next.alpha;
    if (next.alpha <= 0.001) {
      this.atmosphereOverlay.style.opacity = '0';
      return;
    }
    this.atmosphereOverlay.style.backgroundColor = next.colorHex;
    this.atmosphereOverlay.style.opacity = String(next.alpha);
  }

  showPause(opts: {
    playStyle: PlayStyle;
    sfxVol: number;
    musicVol: number;
    bloomSupported: boolean;
    bloomEnabled: boolean;
  }): void {
    this.releaseAllMusicKeys();
    this.pauseLayer.style.display = 'flex';
    this.pauseWarpBtn.style.display = opts.playStyle === 'MUSIC_WORLD' ? 'none' : 'inline-block';
    this.pauseResetSaveBtn.style.display =
      opts.playStyle === 'FREE_ROAM' ? 'inline-block' : 'none';
    this.pauseSwitchMusicBtn.style.display = opts.playStyle === 'MUSIC_WORLD' ? 'none' : 'inline-flex';
    this.pauseSwitchMissionBtn.style.display = opts.playStyle === 'MISSION' ? 'none' : 'inline-flex';
    this.pauseSwitchFreeBtn.style.display = opts.playStyle === 'FREE_ROAM' ? 'none' : 'inline-flex';
    const sfxPct = Math.round(opts.sfxVol * 100);
    const musPct = Math.round(opts.musicVol * 100);
    this.sfxSlider.value = String(sfxPct);
    this.sfxValLabel.textContent = `${sfxPct}%`;
    this.musicSlider.value = String(musPct);
    this.musicValLabel.textContent = `${musPct}%`;
    this.bloomRow.style.display = opts.bloomSupported ? 'flex' : 'none';
    this.bloomCheckbox.checked = opts.bloomEnabled;
  }

  hidePause(): void {
    this.pauseLayer.style.display = 'none';
  }

  showEnd(payload: GameEndPayload): void {
    this.lastEndPayload = payload;
    this.endMode = payload.mode;
    this.endPlayStyle = payload.playStyle ?? 'MISSION';
    this.endDifficulty = payload.difficulty ?? 'NORMAL';
    this.menuLayer.style.display = 'none';
    this.playLayer.style.display = 'none';
    this.pauseLayer.style.display = 'none';
    this.setCutsceneCaption(null);
    this.endLayer.classList.toggle('victory-rain', payload.victory);
    this.endLayer.style.display = 'flex';
    this.resetAtmosphereOverlay();
    this.clearProjectedTags();

    this.endTitle.textContent = payload.victory
      ? '¡METEORITO DESTRUIDO!'
      : payload.defeatReason
        ? '¡NÚCLEO LÁSER EXPLOTÓ!'
        : '¡IMPACTO DEL METEORITO!';
    this.endTitle.style.color = payload.victory ? '#4ade80' : '#ef4444';

    this.endRankRow.innerHTML = '';
    this.endReasonEl.textContent = payload.defeatReason ?? '';
    this.endReasonEl.style.display = payload.defeatReason ? 'block' : 'none';
    if (payload.rank) {
      const badge = document.createElement('span');
      badge.className = 'rex-rank-badge';
      badge.textContent = `RANGO ${payload.rank}`;
      this.endRankRow.appendChild(badge);
    }
    for (const m of payload.medals ?? []) {
      const chip = document.createElement('span');
      chip.className = 'rex-medal-chip';
      chip.textContent = m;
      this.endRankRow.appendChild(chip);
    }

    const mins = Math.floor(Math.max(0, Math.ceil(payload.timeRemaining)) / 60);
    const secs = Math.max(0, Math.ceil(payload.timeRemaining)) % 60;
    const formatted = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

    const modeDesc =
      this.endPlayStyle === 'FREE_ROAM'
        ? 'Exploración libre'
        : payload.mode === '1P'
          ? 'Misión con Dinobot'
          : 'Cooperativo local';
    const diffLabel =
      this.endDifficulty === 'EXTINCTION'
        ? 'Extinción'
        : this.endDifficulty === 'VOLCANIC'
          ? 'Volcánico'
          : 'Normal';
    const comboStr =
      (payload.maxComboStreak ?? 0) >= 2 ? ` · Racha Máx: x${payload.maxComboStreak}` : '';
    this.endStats.textContent = `Modo: ${modeDesc} (${diffLabel}) · Tiempo: ${formatted} · Tacos: ${payload.tacosDelivered}${comboStr} · Láser: ${Math.round(payload.laserCharge)}%`;

    this.endFormWrap.style.display =
      payload.victory && this.endPlayStyle !== 'FREE_ROAM' ? 'flex' : 'none';
    this.formError.textContent = '';
    this.teamInput.value = '';
    this.saveBtn.disabled = false;
    this.saveBtn.textContent = 'GUARDAR PUNTAJE';

    this.endSource.textContent = 'CARGANDO...';
    this.endRows.textContent = 'Cargando puntajes...';
    void fetchLeaderboard().then((res) => this.renderLeaderboard(res));

    const coachSeq = ++this.coachRequestSeq;
    this.coachSourceEl.textContent = 'ANALIZANDO...';
    this.coachSourceEl.className = 'rex-bedrock-pill local';
    this.coachFocusEl.textContent = 'Evaluando trabajo en equipo...';
    this.coachTextEl.textContent =
      'Amazon Bedrock está analizando comunicación, roles y desempeño bajo presión...';
    void fetchBedrockMatchCoach(payload).then((coach) => {
      if (coachSeq !== this.coachRequestSeq) return;
      this.coachFocusEl.textContent = `${coach.focusSkill}`;
      this.coachTextEl.textContent = coach.feedback;
      if (coach.source === 'bedrock') {
        this.coachSourceEl.textContent = 'AMAZON BEDROCK';
        this.coachSourceEl.className = 'rex-bedrock-pill live';
      } else if (coach.source === 'fallback') {
        this.coachSourceEl.textContent = 'COACH API';
        this.coachSourceEl.className = 'rex-bedrock-pill fallback';
      } else {
        this.coachSourceEl.textContent = 'COACH LOCAL';
        this.coachSourceEl.className = 'rex-bedrock-pill local';
      }
    });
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
    this.laserText.textContent = [
      `LÁSER GIGANTE: ${pct}%`,
      `PICANTE ${snapshot.spicyHeatLevel}/${GAME_CONFIG.laser.maxSpicyOverheat}`,
    ].join(' · ');
    this.laserWrap.classList.toggle('critical', snapshot.isCriticalOverheat);
    this.overheatAlert.style.display = snapshot.isCriticalOverheat ? 'block' : 'none';
    this.overheatAlert.textContent = snapshot.isCriticalOverheat
      ? `¡LÁSER CRÍTICO! ENCUENTRA EL BUCKET S3 REAL: ${Math.ceil(snapshot.meltdownRemaining)}s`
      : '';
    if (pct > this.lastLaser) {
      this.laserWrap.classList.add('pulse');
      window.setTimeout(() => this.laserWrap.classList.remove('pulse'), 160);
    }
    this.lastLaser = pct;

    const isMusicWorld = snapshot.playStyle === 'MUSIC_WORLD';
    this.quickNavMusicBtn.style.display = isMusicWorld ? 'none' : 'inline-flex';
    this.quickNavMissionBtn.style.display =
      snapshot.playStyle === 'MISSION' ? 'none' : 'inline-flex';
    this.quickNavFreeBtn.style.display =
      snapshot.playStyle === 'FREE_ROAM' ? 'none' : 'inline-flex';
    this.musicDock.style.display = isMusicWorld ? 'flex' : 'none';
    this.bottomBarEl.style.display = isMusicWorld ? 'none' : 'flex';
    this.laserWrap.style.display = isMusicWorld ? 'none' : 'block';

    if (isMusicWorld) {
      this.overheatAlert.style.display = 'none';
      this.recipesCard.style.display = 'none';
      this.orderBar.style.display = 'none';
      this.minimapBox.style.display = 'none';
      this.realmCard.style.display = 'none';
      this.compassEl.style.display = 'none';
      this.timerEl.textContent = 'MUNDO MUSICAL';
      this.timerEl.classList.remove('urgent', 'extinction');
      this.timerEl.classList.add('free-roam');
      this.stockText.textContent = `Piano libre · 2 octavas · ${Math.round(fps)} FPS`;
      this.muteBtn.textContent = snapshot.muted ? '🔇' : '🔊';
      this.progressText.textContent = 'Espacio · Rugido';
      this.camBtn.textContent = `${this.getCameraSpanishName(snapshot.cameraMode)} [C]`;
      return;
    }

    if (snapshot.playStyle === 'FREE_ROAM') {
      this.timerEl.textContent = '∞ EXPLORACIÓN LIBRE';
      this.timerEl.classList.remove('urgent', 'extinction');
      this.timerEl.classList.add('free-roam');
    } else {
      const secs = Math.max(0, Math.ceil(snapshot.timeRemaining));
      const mins = Math.floor(secs / 60);
      const rem = secs % 60;
      this.timerEl.textContent = `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
      this.timerEl.classList.remove('free-roam');
      const isExtinction = isExtinctionWindowActive(snapshot.playStyle, snapshot.timeRemaining);
      this.timerEl.classList.toggle('extinction', isExtinction);
      this.timerEl.classList.toggle(
        'urgent',
        !isExtinction && secs <= GAME_CONFIG.timers.meteorUrgentThresholdSeconds,
      );
    }

    const mini =
      snapshot.miniDinoRemaining > 0
        ? ` · Mini-Dino ${Math.ceil(snapshot.miniDinoRemaining)}s`
        : '';
    const padTag = snapshot.gamepadConnected ? ' · Mando' : '';
    this.stockText.textContent = `Tortillas ∞ · Carne ${snapshot.meatStock}/${snapshot.meatMax} · Chiles ${snapshot.chiliStock}/${snapshot.chiliMax} | Tacos: ${snapshot.tacosDelivered} · Fuegos: ${snapshot.activeFires}${mini}${padTag} · ${Math.round(fps)} FPS`;
    this.muteBtn.textContent = snapshot.muted ? '🔇' : '🔊';

    this.progressText.textContent = `Reinos ${snapshot.worldsConquered}/${snapshot.worldsTotal} · Reliquias ${snapshot.relicsCollected}/${snapshot.relicsTotal}`;
    this.camBtn.textContent = `${this.getCameraSpanishName(snapshot.cameraMode)} [C]`;

    // Special Order + Combo Bar + Recipe Highlight + Real-Time Ingredient Assistance
    const activeOrderType = snapshot.specialOrder?.requiredType ?? null;
    this.recipeClassicRow.classList.toggle('active-order', activeOrderType === 'TACO_CLASSIC');
    this.recipeSpicyRow.classList.toggle('active-order', activeOrderType === 'TACO_SPICY');
    this.recipesCard.style.display = snapshot.activeRealm === 'OVERWORLD' ? 'block' : 'none';
    this.updateRecipeAssistance(snapshot);

    if (snapshot.specialOrder || snapshot.comboStreak >= 2) {
      this.orderBar.style.display = 'flex';
      if (snapshot.specialOrder) {
        const ord = snapshot.specialOrder;
        this.orderLabelEl.textContent = `${ord.label} (+${ord.bonusCharge}%)`;
        const pctOrd = Math.round(
          (Math.max(0, ord.timeRemaining) / Math.max(1, ord.totalDuration)) * 100,
        );
        this.orderFillEl.style.width = `${pctOrd}%`;
      }
      if (snapshot.comboStreak >= 2) {
        this.comboBadgeEl.style.display = 'inline-block';
        this.comboBadgeEl.textContent = `RACHA x${snapshot.comboStreak}`;
      } else {
        this.comboBadgeEl.style.display = 'none';
      }
    } else {
      this.orderBar.style.display = 'none';
    }

    // Exploration Compass
    if (snapshot.activeRealm === 'OVERWORLD' && snapshot.compass) {
      const c = snapshot.compass;
      this.compassEl.style.display = 'block';
      this.compassEl.textContent = `${c.arrow} ${c.distanceMeters}m · ${c.label}`;
      this.compassEl.style.color = c.color;
    } else {
      this.compassEl.style.display = 'none';
    }

    this.updateDinoCard(0, snapshot.dinos[0], snapshot.mode);
    this.updateDinoCard(1, snapshot.dinos[1], snapshot.mode);
    this.renderMiniMapOrRealm(snapshot.minimapData);
  }

  private getCameraSpanishName(cam: CameraPreset): string {
    switch (cam) {
      case 'ADVENTURE':
        return 'Aventura';
      case 'CLOSE':
        return 'Cerca';
      case 'TACTICAL':
        return 'Táctica';
    }
  }

  private renderMiniMapOrRealm(data: MiniMapSnapshot): void {
    if (data.realm !== 'OVERWORLD' && data.realmObjectives) {
      this.minimapBox.style.display = 'none';
      this.realmCard.style.display = 'block';
      const { title, steps } = data.realmObjectives;
      if (this.realmTitleEl.textContent !== title) this.realmTitleEl.textContent = title;
      while (this.realmStepsEl.childElementCount > steps.length) this.realmStepsEl.lastElementChild!.remove();
      steps.forEach((step, i) => {
        const row = this.realmStepsEl.children[i] ?? this.realmStepsEl.appendChild(document.createElement('div'));
        const label = `${step.done ? '✓' : '○'} ${step.label}`;
        if (row.textContent === label) return;
        row.className = step.done ? 'rex-realm-step done' : 'rex-realm-step';
        row.textContent = label;
      });
      return;
    }

    this.minimapBox.style.display = 'block';
    this.realmCard.style.display = 'none';

    const ctx = this.minimapCtx;
    if (!ctx) return;
    const w = this.minimapCanvas.width;
    const h = this.minimapCanvas.height;
    const hw = GAME_CONFIG.openWorld.halfWidth;
    const hd = GAME_CONFIG.openWorld.halfDepth;
    const spanX = hw * 2.24;
    const spanZ = hd * 2.24;

    const toPx = (wx: number, wz: number): [number, number] => [
      (wx / spanX + 0.5) * w,
      (wz / spanZ + 0.5) * h,
    ];

    ctx.clearRect(0, 0, w, h);

    // Non-square organic oval valley outline
    const poly = this.valleyOutline;
    const traceValley = () => {
      ctx.beginPath();
      poly.forEach((pt, idx) => {
        const [px, py] = toPx(pt.x, pt.z);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
    };

    ctx.save();
    traceValley();
    ctx.clip();

    // Base valley earth
    ctx.fillStyle = '#3b2d28';
    ctx.fillRect(0, 0, w, h);

    // Organic overlapping biome washes (zero square quadrants!)
    const drawBiomePatch = (wx: number, wz: number, rxM: number, rzM: number, color: string) => {
      const [px, py] = toPx(wx, wz);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(px, py, (rxM / spanX) * w, (rzM / spanZ) * h, 0, 0, Math.PI * 2);
      ctx.fill();
    };
    drawBiomePatch(-40, 0, 34, 44, '#4b2e2b'); // West volcanic cauldron
    drawBiomePatch(42, 0, 34, 44, '#334155'); // East sun ruins
    drawBiomePatch(0, -34, 28, 25, '#1e3a29'); // North crystal oasis
    drawBiomePatch(0, 34, 28, 25, '#6e3422'); // South fossil canyon

    // Curved West lava river + curved North crystal stream
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = '#ea580c';
    ctx.beginPath();
    for (let z = -45; z <= 45; z += 5) {
      const [rx, ry] = toPx(getWestLavaRiverX(z), z);
      if (z === -45) ctx.moveTo(rx, ry);
      else ctx.lineTo(rx, ry);
    }
    ctx.stroke();

    ctx.strokeStyle = '#38bdf8';
    ctx.beginPath();
    for (let x = -16; x <= 16; x += 4) {
      const [sx, sy] = toPx(x, getNorthCrystalStreamZ(x));
      if (x === -16) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.stroke();

    // Softened chamfered Taquería hub
    const chamferCorners: [number, number][] = [
      [-9, -10],
      [9, -10],
      [12, -7],
      [12, 7],
      [9, 10],
      [-9, 10],
      [-12, 7],
      [-12, -7],
    ];
    ctx.fillStyle = '#c28b59';
    ctx.beginPath();
    chamferCorners.forEach(([kx, kz], idx) => {
      const [px, py] = toPx(kx, kz);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.fill();

    // Relics (gold stars)
    ctx.fillStyle = '#facc15';
    for (const r of data.relics) {
      const [rx, ry] = toPx(r.x, r.z);
      ctx.beginPath();
      ctx.arc(rx, ry, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Active Fires (bright orange dots)
    ctx.fillStyle = '#f97316';
    for (const f of data.fires) {
      const [fx, fy] = toPx(f.x, f.z);
      ctx.beginPath();
      ctx.arc(fx, fy, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Active Cryo S3 Bucket candidate markers (pulsing cyan rings + diamond cores)
    const cryoPulse = 1 + Math.sin(performance.now() * 0.01) * 0.25;
    for (const cm of data.cryoMarkers ?? []) {
      const [cx, cy] = toPx(cm.x, cm.z);
      ctx.strokeStyle = '#67e8f9';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(cx, cy, 5.2 * cryoPulse, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.moveTo(cx, cy - 3.6);
      ctx.lineTo(cx + 3.6, cy);
      ctx.lineTo(cx, cy + 3.6);
      ctx.lineTo(cx - 3.6, cy);
      ctx.closePath();
      ctx.fill();
    }

    // 3 Portals
    for (const p of data.portals) {
      const [px, py] = toPx(p.x, p.z);
      ctx.fillStyle = p.conquered ? '#4ade80' : p.color;
      ctx.beginPath();
      ctx.arc(px, py, 4.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Dinos
    for (const d of data.dinos) {
      const [dx, dy] = toPx(d.x, d.z);
      ctx.fillStyle = d.hasHat ? '#facc15' : '#38bdf8';
      ctx.beginPath();
      ctx.arc(dx, dy, d.hasHat ? 3.8 : 3.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    ctx.restore();

    // Organic canyon rim border stroke
    traceValley();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.72)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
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
        el.root.style.setProperty('--tx', `${rx}px`);
        el.root.style.setProperty('--ty', `${ry}px`);
        el.root.style.transform = `translate3d(${rx}px, ${ry}px, 0) translate(-50%, -100%)`;
      }
      const flagsKey = `${item.isGoldReady ? '1' : '0'}:${item.isThreatened ? '1' : '0'}:${item.isCryoMarker ? '1' : '0'}`;
      if (flagsKey !== el.lastFlagsKey) {
        el.lastFlagsKey = flagsKey;
        el.root.classList.toggle('gold-ready', Boolean(item.isGoldReady));
        el.root.classList.toggle('threatened', Boolean(item.isThreatened));
        el.root.classList.toggle('cryo-marker', Boolean(item.isCryoMarker));
      }
      if (item.text !== el.lastText) {
        el.lastText = item.text;
        el.text.textContent = item.text;
      }
      if (item.color !== el.lastColor) {
        el.lastColor = item.color;
        el.text.style.color = item.color;
      }

      if (item.assemblyBadges && item.assemblyBadges.length > 0) {
        const iconsKey = item.assemblyBadges
          .map((b) => `${b.icon}${b.filled ? '1' : '0'}`)
          .join('|');
        if (el.iconsRow.style.display !== 'flex') {
          el.iconsRow.style.display = 'flex';
        }
        if (iconsKey !== el.lastIconsKey) {
          el.lastIconsKey = iconsKey;
          el.iconsRow.innerHTML = item.assemblyBadges
            .map(
              (b) =>
                `<span class="rex-tag-slot ${b.filled ? 'filled' : ''}">${b.icon}${b.filled ? '✓' : ''}</span>`,
            )
            .join('');
        }
      } else if (el.iconsRow.style.display !== 'none') {
        el.iconsRow.style.display = 'none';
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
    const padX = 78;
    const padY = 96;

    // Aggregate offscreen FIRE alerts into 4 clean directional sectors (eliminates duplicate overlapping fire pills!)
    type Sector = 'LEFT' | 'RIGHT' | 'TOP' | 'BOTTOM';
    const fireBuckets = new Map<Sector, { count: number; ax: number; ay: number }>();
    const pteroAlerts: { id: string; label: string; ax: number; ay: number }[] = [];
    const cryoAlerts: { id: string; label: string; ax: number; ay: number }[] = [];

    const projectEdge = (sx: number, sy: number) => {
      const angle = Math.atan2(sy - cy, sx - cx);
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const halfW = cx - padX;
      const halfH = cy - padY;
      const scale = Math.min(
        Math.abs(cos) > 0.001 ? halfW / Math.abs(cos) : 9999,
        Math.abs(sin) > 0.001 ? halfH / Math.abs(sin) : 9999,
      );
      return {
        ax: Math.round(cx + cos * scale),
        ay: Math.round(cy + sin * scale),
        sector: (Math.abs(cos) >= Math.abs(sin)
          ? cos >= 0
            ? 'RIGHT'
            : 'LEFT'
          : sin >= 0
            ? 'BOTTOM'
            : 'TOP') as Sector,
      };
    };

    for (const a of offscreen) {
      const e = projectEdge(a.sx, a.sy);
      if (a.kind === 'FIRE') {
        const cur = fireBuckets.get(e.sector);
        if (!cur) {
          fireBuckets.set(e.sector, { count: 1, ax: e.ax, ay: e.ay });
        } else {
          cur.count += 1;
        }
      } else if (a.kind === 'CRYO') {
        cryoAlerts.push({ id: a.id, label: a.label, ax: e.ax, ay: e.ay });
      } else {
        pteroAlerts.push({ id: a.id, label: a.label, ax: e.ax, ay: e.ay });
      }
    }

    const renderList: {
      kind: 'FIRE' | 'PTERODACTYL' | 'CRYO';
      label: string;
      ax: number;
      ay: number;
    }[] = [];
    for (const b of fireBuckets.values()) {
      renderList.push({
        kind: 'FIRE',
        label: b.count > 1 ? `FUEGO x${b.count}` : 'FUEGO',
        ax: b.ax,
        ay: b.ay,
      });
    }
    for (const p of pteroAlerts) {
      renderList.push({ kind: 'PTERODACTYL', label: p.label, ax: p.ax, ay: p.ay });
    }
    for (const c of cryoAlerts) {
      renderList.push({ kind: 'CRYO', label: c.label, ax: c.ax, ay: c.ay });
    }

    const key = renderList.map((r) => `${r.kind}:${r.label}:${r.ax}:${r.ay}`).join('|');
    if (key === this.lastArrowsKey) {
      return;
    }
    this.lastArrowsKey = key;
    this.arrowsLayer.innerHTML = '';

    for (const item of renderList) {
      const el = document.createElement('div');
      const extraClass =
        item.kind === 'PTERODACTYL' ? 'ptero' : item.kind === 'CRYO' ? 'cryo' : '';
      el.className = `rex-edge-arrow ${extraClass}`.trim();
      el.style.left = `${item.ax}px`;
      el.style.top = `${item.ay}px`;
      el.textContent = item.label;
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
    const iconsRow = document.createElement('div');
    iconsRow.className = 'rex-tag-icons';
    iconsRow.style.display = 'none';
    const bar = document.createElement('div');
    bar.className = 'rex-tag-bar';
    const fill = document.createElement('div');
    fill.className = 'rex-tag-bar-fill';
    bar.appendChild(fill);
    root.append(text, iconsRow, bar);
    this.worldLayer.appendChild(root);
    const entry: PooledTagEl = {
      root,
      text,
      iconsRow,
      bar,
      fill,
      lastText: '',
      lastColor: '',
      lastSx: -9999,
      lastSy: -9999,
      lastProg: '',
      lastProgColor: '',
      lastIconsKey: '',
      lastFlagsKey: '',
    };
    this.tagPool.push(entry);
    return entry;
  }

  private updateRecipeAssistance(snapshot: HudSnapshot): void {
    const activeDino =
      snapshot.mode === '1P'
        ? snapshot.dinos.find((d) => d.hasHat) ?? snapshot.dinos[0]
        : snapshot.dinos[0];
    const carried = activeDino?.carriedItem ?? null;
    const asm = snapshot.nearestAssembly;

    const hasTortilla = Boolean(asm?.hasTortilla || carried?.type === 'TORTILLA');
    const hasCookedMeat = Boolean(
      asm?.hasCookedMeat || (carried?.type === 'MEAT' && carried.state === 'COOKED'),
    );
    const holdingChoppedChili =
      carried?.type === 'CHILI' && carried.state === 'CHOPPED';
    const chiliesCount = (asm?.choppedChilies ?? 0) + (holdingChoppedChili ? 1 : 0);

    const applyRowState = (
      chips: HTMLSpanElement[],
      labels: [string, string, string],
      readyFlags: [boolean, boolean, boolean],
    ) => {
      let nextMarked = false;
      for (let i = 0; i < 3; i++) {
        const chip = chips[i];
        if (!chip) continue;
        const ready = readyFlags[i];
        const isNext = !ready && !nextMarked;
        if (isNext) nextMarked = true;
        chip.classList.toggle('ready', ready);
        chip.classList.toggle('next-step', isNext);
        chip.textContent = ready ? `${labels[i]}✓` : labels[i];
      }
    };

    applyRowState(
      this.classicChips,
      ['Tortilla', 'Carne', '1 chile'],
      [hasTortilla, hasCookedMeat, chiliesCount >= 1],
    );
    applyRowState(
      this.spicyChips,
      ['Tortilla', 'Carne', '2 chiles'],
      [hasTortilla, hasCookedMeat, chiliesCount >= 2],
    );
  }

  private updateDinoCard(idx: number, dino: DinoHudSnapshot, mode: GameMode): void {
    const c = this.dinoCards[idx];
    if (!c) return;

    c.title.textContent = `Dino ${dino.id}: ${getDinoSpanishLabel(dino.dinoClass)}`;
    if (mode === '1P') {
      c.role.textContent = dino.hasHat ? 'ACTIVO' : 'DINOBOT';
      c.role.style.color = dino.hasHat ? '#facc15' : '#94a3b8';
      c.card.classList.toggle('active-hat', dino.hasHat);
      c.card.classList.remove('coop');

      if (dino.hasHat) {
        c.hatRingSvg.style.display = 'block';
        const cdRatio = Math.min(
          1,
          Math.max(0, dino.hatCooldownRemaining / Math.max(0.1, dino.hatCooldownTotal)),
        );
        const circ = 62.83;
        c.hatRingProgress.style.strokeDashoffset = `${circ * cdRatio}`;
        c.hatRingProgress.style.stroke = cdRatio > 0.02 ? '#f97316' : '#4ade80';
      } else {
        c.hatRingSvg.style.display = 'none';
      }
    } else {
      c.role.textContent = dino.id === 1 ? 'J1 [Q/F]' : 'J2 [SHIFT]';
      c.role.style.color = '#38bdf8';
      c.card.classList.remove('active-hat');
      c.card.classList.add('coop');
      c.hatRingSvg.style.display = 'none';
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
    this.endSource.textContent = res.source === 'aws' ? 'AWS LIVE' : 'LOCAL FALLBACK';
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
    sub.textContent = 'Cocina, explora y defiende el valle';

    const bedrockCard = document.createElement('div');
    bedrockCard.className = 'rex-bedrock-card';

    const bedrockHead = document.createElement('div');
    bedrockHead.className = 'rex-bedrock-head';

    const bedrockLabelGroup = document.createElement('div');
    bedrockLabelGroup.className = 'rex-bedrock-label-group';
    const bedrockTitle = document.createElement('span');
    bedrockTitle.className = 'rex-bedrock-title';
    bedrockTitle.textContent = '✨ AMAZON BEDROCK AI';
    this.bedrockSourceBadgeEl = document.createElement('span');
    this.bedrockSourceBadgeEl.className = 'rex-bedrock-pill local';
    this.bedrockSourceBadgeEl.textContent = 'LISTO';
    bedrockLabelGroup.append(bedrockTitle, this.bedrockSourceBadgeEl);

    this.bedrockRefreshBtn = document.createElement('button');
    this.bedrockRefreshBtn.type = 'button';
    this.bedrockRefreshBtn.className = 'rex-bedrock-refresh';
    this.bedrockRefreshBtn.textContent = '🎲 Nueva Receta';
    this.bedrockRefreshBtn.title = 'Generar un nuevo especial jurásico con Amazon Bedrock';
    this.bedrockRefreshBtn.onclick = () => {
      audioSystem.unlock();
      audioSystem.playUiClick();
      void this.loadBedrockRecipe(true);
    };

    bedrockHead.append(bedrockLabelGroup, this.bedrockRefreshBtn);

    this.bedrockRecipeNameEl = document.createElement('div');
    this.bedrockRecipeNameEl.className = 'rex-bedrock-name';
    this.bedrockRecipeNameEl.textContent = '🌮 Especial Jurásico de Hoy';

    this.bedrockTaglineEl = document.createElement('div');
    this.bedrockTaglineEl.className = 'rex-bedrock-tagline';
    this.bedrockTaglineEl.textContent =
      'Pulsa «Nueva Receta» para que Amazon Bedrock invente un especial.';

    bedrockCard.append(bedrockHead, this.bedrockRecipeNameEl, this.bedrockTaglineEl);

    // Difficulty Strip
    const diffStrip = document.createElement('div');
    diffStrip.className = 'rex-diff-strip';
    const diffOpts: { level: DifficultyLevel; label: string }[] = [
      { level: 'NORMAL', label: '🌿 Normal · 4:00' },
      { level: 'VOLCANIC', label: '🔥 Volcánico · 3:15' },
      { level: 'EXTINCTION', label: '☄️ Extinción · 2:30' },
    ];
    for (const opt of diffOpts) {
      const db = document.createElement('button');
      db.className = `rex-diff-btn ${opt.level === this.selectedDifficulty ? 'active' : ''}`;
      db.textContent = opt.label;
      db.onclick = () => {
        audioSystem.unlock();
        audioSystem.playUiClick();
        this.selectedDifficulty = opt.level;
        for (const [lvl, btnEl] of this.diffBtns.entries()) {
          btnEl.classList.toggle('active', lvl === opt.level);
        }
      };
      this.diffBtns.set(opt.level, db);
      diffStrip.appendChild(db);
    }

    const btns = document.createElement('div');
    btns.className = 'rex-btn-stack';

    const btn1p = document.createElement('button');
    btn1p.className = 'rex-btn rex-btn-1p';
    btn1p.textContent = '🦖 Misión meteorito · 1 jugador con Dinobot';
    btn1p.onclick = () => {
      audioSystem.unlock();
      audioSystem.playUiClick();
      this.callbacks.onStartGame('1P', 'MISSION', this.selectedDifficulty);
    };

    const btn2p = document.createElement('button');
    btn2p.className = 'rex-btn rex-btn-2p';
    btn2p.textContent = '🎮 Misión cooperativa · 2 jugadores locales';
    btn2p.onclick = () => {
      audioSystem.unlock();
      audioSystem.playUiClick();
      this.callbacks.onStartGame('2P', 'MISSION', this.selectedDifficulty);
    };

    const btnFreeRoam = document.createElement('button');
    btnFreeRoam.className = 'rex-btn rex-btn-freeroam';
    btnFreeRoam.textContent = 'Exploración libre · Guardado automático';
    btnFreeRoam.onclick = () => {
      audioSystem.unlock();
      audioSystem.playUiClick();
      this.callbacks.onStartGame('1P', 'FREE_ROAM', this.selectedDifficulty);
    };

    const btnMusicWorld = document.createElement('button');
    btnMusicWorld.className = 'rex-btn rex-btn-music';
    btnMusicWorld.textContent = 'Mundo Musical';
    btnMusicWorld.onclick = () => {
      audioSystem.unlock();
      audioSystem.playUiClick();
      this.callbacks.onStartGame('1P', 'MUSIC_WORLD', 'NORMAL');
    };

    btns.append(btn1p, btn2p, btnFreeRoam, btnMusicWorld);

    const ctrlBox = document.createElement('div');
    ctrlBox.className = 'rex-controls-box';
    const ctrlHead = document.createElement('div');
    ctrlHead.className = 'rex-controls-head';
    const ctrlTitle = document.createElement('div');
    ctrlTitle.className = 'rex-controls-title';
    ctrlTitle.textContent = 'GUÍA RÁPIDA DE CONTROLES';
    const customizeBtn = document.createElement('button');
    customizeBtn.type = 'button';
    customizeBtn.className = 'rex-btn rex-btn-secondary rex-open-controls-btn';
    customizeBtn.textContent = 'Configurar teclas';
    customizeBtn.onclick = () => {
      audioSystem.playUiClick();
      this.openControlsModal();
    };
    ctrlHead.append(ctrlTitle, customizeBtn);

    this.menuCtrlLines = document.createElement('div');
    this.refreshControlsGuide();
    ctrlBox.append(ctrlHead, this.menuCtrlLines);

    card.append(title, sub, bedrockCard, diffStrip, btns, ctrlBox);
    this.menuLayer.appendChild(card);
    this.root.appendChild(this.menuLayer);
  }

  private buildPlayLayer(): void {
    this.playLayer = document.createElement('div');
    this.playLayer.className = 'rex-hud-root';

    this.atmosphereOverlay = document.createElement('div');
    this.atmosphereOverlay.className = 'rex-atmosphere-overlay';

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

    const navWrap = document.createElement('div');
    navWrap.className = 'rex-nav-group';

    const makeNavBtn = (
      label: string,
      title: string,
      onClick: () => void,
    ): HTMLButtonElement => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rex-nav-btn';
      btn.textContent = label;
      btn.title = title;
      btn.onclick = () => {
        audioSystem.playUiClick();
        onClick();
      };
      return btn;
    };

    this.quickNavMenuBtn = makeNavBtn('Menú', 'Volver al Menú Principal', () =>
      this.callbacks.onReturnMenu(),
    );
    this.quickNavMusicBtn = makeNavBtn('Mundo Musical', 'Ir al Mundo Musical', () =>
      this.callbacks.onSwitchPlayStyle?.('MUSIC_WORLD'),
    );
    this.quickNavMissionBtn = makeNavBtn('Misión', 'Ir a la misión', () =>
      this.callbacks.onSwitchPlayStyle?.('MISSION'),
    );
    this.quickNavFreeBtn = makeNavBtn('Explorar', 'Ir a Exploración libre', () =>
      this.callbacks.onSwitchPlayStyle?.('FREE_ROAM'),
    );
    this.quickNavControlsBtn = makeNavBtn('Teclas', 'Configurar teclas', () =>
      this.openControlsModal(),
    );

    navWrap.append(
      this.quickNavMenuBtn,
      this.quickNavMusicBtn,
      this.quickNavMissionBtn,
      this.quickNavFreeBtn,
      this.quickNavControlsBtn,
    );

    this.muteBtn = document.createElement('button');
    this.muteBtn.className = 'rex-mute-btn';
    this.muteBtn.textContent = '🔊';
    this.muteBtn.title = 'Silenciar [M]';
    this.muteBtn.onclick = () => this.callbacks.onToggleMute();

    this.pauseBtn = document.createElement('button');
    this.pauseBtn.className = 'rex-mute-btn';
    this.pauseBtn.textContent = '⏸';
    this.pauseBtn.title = 'Pausa [Esc]';
    this.pauseBtn.onclick = () => this.callbacks.onTogglePause();

    stockPill.append(this.stockText, navWrap, this.muteBtn, this.pauseBtn);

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
    this.overheatAlert = document.createElement('div');
    this.overheatAlert.className = 'rex-overheat-alert';
    this.overheatAlert.style.display = 'none';
    this.playLayer.appendChild(this.overheatAlert);

    const progressCamPill = document.createElement('div');
    progressCamPill.className = 'rex-glass-pill rex-progress-cam-pill';
    this.progressText = document.createElement('span');
    this.progressText.textContent = 'Reinos 0/3 · Reliquias 0/6';
    this.camBtn = document.createElement('button');
    this.camBtn.className = 'rex-cam-btn';
    this.camBtn.textContent = 'Aventura [C]';
    this.camBtn.onclick = () => this.callbacks.onCycleCamera();
    progressCamPill.append(this.progressText, this.camBtn);

    this.timerEl = document.createElement('div');
    this.timerEl.className = 'rex-glass-pill rex-timer-pill';
    this.timerEl.textContent = '04:00';

    topbar.append(stockPill, this.laserWrap, progressCamPill, this.timerEl);

    // Special Order + Combo Pill centered below laser bar
    this.orderBar = document.createElement('div');
    this.orderBar.className = 'rex-order-bar';
    this.orderBar.style.display = 'none';
    this.orderLabelEl = document.createElement('span');
    const orderTrack = document.createElement('div');
    orderTrack.className = 'rex-order-track';
    this.orderFillEl = document.createElement('div');
    this.orderFillEl.className = 'rex-order-fill';
    orderTrack.appendChild(this.orderFillEl);
    this.comboBadgeEl = document.createElement('span');
    this.comboBadgeEl.className = 'rex-combo-badge';
    this.comboBadgeEl.style.display = 'none';
    this.orderBar.append(this.orderLabelEl, orderTrack, this.comboBadgeEl);

    // Top-right Radar Mini-Map, Compass & Dimensional Realm Objectives panel
    this.minimapBox = document.createElement('div');
    this.minimapBox.className = 'rex-minimap-box';
    this.minimapCanvas = document.createElement('canvas');
    this.minimapCanvas.className = 'rex-minimap-canvas';
    this.minimapCanvas.title = 'Clic o [H]: Volver a La Taquería';
    this.minimapCanvas.width = 138;
    this.minimapCanvas.height = 108;
    this.minimapCanvas.onclick = () => this.callbacks.onWarpHome();
    this.minimapCtx = this.minimapCanvas.getContext('2d');
    this.minimapBox.appendChild(this.minimapCanvas);

    this.compassEl = document.createElement('div');
    this.compassEl.className = 'rex-compass-pill';
    this.compassEl.style.display = 'none';

    this.realmCard = document.createElement('div');
    this.realmCard.className = 'rex-realm-card';
    this.realmCard.style.display = 'none';
    this.realmTitleEl = document.createElement('div');
    this.realmTitleEl.className = 'rex-realm-title';
    this.realmStepsEl = document.createElement('div');
    this.realmCard.append(this.realmTitleEl, this.realmStepsEl);

    this.alertEl = document.createElement('div');
    this.alertEl.className = 'rex-alert-banner';

    // Top-left Recipe Quick-Reference Card
    this.recipesCard = document.createElement('div');
    this.recipesCard.className = 'rex-recipes-card';

    const recHead = document.createElement('div');
    recHead.className = 'rex-recipes-header';
    const recTitle = document.createElement('span');
    recTitle.textContent = 'RECETAS LÁSER';
    const recToggle = document.createElement('button');
    recToggle.className = 'rex-recipes-toggle';
    recToggle.textContent = '▾';
    recToggle.title = 'Mostrar u ocultar recetas';
    recToggle.onclick = () => {
      audioSystem.playUiClick();
      this.recipesCollapsed = !this.recipesCollapsed;
      this.recipesCard.classList.toggle('collapsed', this.recipesCollapsed);
      recToggle.textContent = this.recipesCollapsed ? '▸' : '▾';
    };
    recHead.append(recTitle, recToggle);

    const recBody = document.createElement('div');
    recBody.className = 'rex-recipes-body';

    const makeRecipeRow = (
      name: string,
      charge: number,
      chipLabels: string[],
    ): { row: HTMLDivElement; chips: HTMLSpanElement[] } => {
      const row = document.createElement('div');
      row.className = 'rex-recipe-row';
      const top = document.createElement('div');
      top.className = 'rex-recipe-top';
      const nameSpan = document.createElement('span');
      nameSpan.textContent = name;
      const chargeSpan = document.createElement('span');
      chargeSpan.className = 'rex-recipe-charge';
      chargeSpan.textContent = `+${charge}%`;
      top.append(nameSpan, chargeSpan);

      const stepsDiv = document.createElement('div');
      stepsDiv.className = 'rex-recipe-steps';
      const chips: HTMLSpanElement[] = [];
      chipLabels.forEach((lbl, idx) => {
        if (idx > 0) {
          const plus = document.createElement('span');
          plus.textContent = '+';
          stepsDiv.appendChild(plus);
        }
        const chip = document.createElement('span');
        chip.className = 'rex-ing-chip';
        chip.textContent = lbl;
        chips.push(chip);
        stepsDiv.appendChild(chip);
      });
      row.append(top, stepsDiv);
      return { row, chips };
    };

    const classicBuilt = makeRecipeRow(
      'Taco Clásico',
      GAME_CONFIG.laser.tacoClassicCharge,
      ['Tortilla', 'Carne', '1 chile'],
    );
    this.recipeClassicRow = classicBuilt.row;
    this.classicChips = classicBuilt.chips;

    const spicyBuilt = makeRecipeRow(
      'Taco Súper Picante',
      GAME_CONFIG.laser.tacoSpicyCharge,
      ['Tortilla', 'Carne', '2 chiles'],
    );
    this.recipeSpicyRow = spicyBuilt.row;
    this.spicyChips = spicyBuilt.chips;

    this.recipeAiFooterEl = document.createElement('div');
    this.recipeAiFooterEl.className = 'rex-recipes-ai-footer';
    this.recipeAiFooterEl.textContent = 'Bedrock: Taco Meteoro al Pastor Jurásico';

    recBody.append(this.recipeClassicRow, this.recipeSpicyRow, this.recipeAiFooterEl);
    this.recipesCard.append(recHead, recBody);

    const bottomBar = document.createElement('div');
    bottomBar.className = 'rex-bottom-bar';
    for (let i = 0; i < 2; i++) {
      const card = document.createElement('div');
      card.className = 'rex-dino-card';
      const head = document.createElement('div');
      head.className = 'rex-card-head';
      const title = document.createElement('span');

      const roleWrap = document.createElement('div');
      roleWrap.className = 'rex-role-wrap';
      const role = document.createElement('span');

      const svgNS = 'http://www.w3.org/2000/svg';
      const hatRingSvg = document.createElementNS(svgNS, 'svg');
      hatRingSvg.setAttribute('viewBox', '0 0 28 28');
      hatRingSvg.setAttribute('class', 'rex-hat-ring');

      const bgCircle = document.createElementNS(svgNS, 'circle');
      bgCircle.setAttribute('cx', '14');
      bgCircle.setAttribute('cy', '14');
      bgCircle.setAttribute('r', '10');
      bgCircle.setAttribute('fill', 'none');
      bgCircle.setAttribute('stroke', '#334155');
      bgCircle.setAttribute('stroke-width', '3.2');

      const hatRingProgress = document.createElementNS(svgNS, 'circle');
      hatRingProgress.setAttribute('cx', '14');
      hatRingProgress.setAttribute('cy', '14');
      hatRingProgress.setAttribute('r', '10');
      hatRingProgress.setAttribute('fill', 'none');
      hatRingProgress.setAttribute('stroke', '#4ade80');
      hatRingProgress.setAttribute('stroke-width', '3.2');
      hatRingProgress.setAttribute('stroke-dasharray', '62.83');
      hatRingProgress.setAttribute('stroke-dashoffset', '0');

      hatRingSvg.append(bgCircle, hatRingProgress);
      roleWrap.append(role, hatRingSvg);
      head.append(title, roleWrap);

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
      this.dinoCards.push({
        card,
        title,
        role,
        hatRingSvg,
        hatRingProgress,
        item,
        fill,
        abilityText,
      });
    }

    this.bottomBarEl = bottomBar;
    this.buildMusicDock();

    this.playLayer.append(
      this.atmosphereOverlay,
      this.worldLayer,
      this.floatingLayer,
      this.arrowsLayer,
      topbar,
      this.orderBar,
      this.recipesCard,
      this.minimapBox,
      this.compassEl,
      this.realmCard,
      this.alertEl,
      bottomBar,
      this.musicDock,
    );
    this.root.appendChild(this.playLayer);
  }

  private buildMusicDock(): void {
    this.musicDock = document.createElement('div');
    this.musicDock.className = 'rex-music-dock';
    this.musicDock.style.display = 'none';

    const toolbar = document.createElement('div');
    toolbar.className = 'rex-music-toolbar';

    const instGroup = document.createElement('div');
    instGroup.className = 'rex-music-group';
    const instOpts: { id: InstrumentId; label: string }[] = [
      { id: 'PIANO', label: 'Piano' },
      { id: 'MARIMBA', label: 'Marimba' },
      { id: 'GUITAR', label: 'Guitarra' },
      { id: 'SYNTH', label: 'Piano eléctrico' },
    ];
    for (const opt of instOpts) {
      const b = document.createElement('button');
      b.className = `rex-music-pill ${opt.id === this.musicInstrument ? 'active' : ''}`;
      b.textContent = opt.label;
      b.onclick = () => {
        audioSystem.unlock();
        audioSystem.playUiClick();
        this.musicInstrument = opt.id;
        this.changeTimbre(false);
      };
      this.musicInstrumentBtns.set(opt.id, b);
      instGroup.appendChild(b);
    }

    this.originalSoundBtn = document.createElement('button');
    this.originalSoundBtn.className = 'rex-music-pill';
    this.originalSoundBtn.style.display = 'none';
    this.originalSoundBtn.title = 'Cada acierto reproduce esa parte de la melodía grabada';
    this.originalSoundBtn.onclick = () => this.changeTimbre(true);
    instGroup.appendChild(this.originalSoundBtn);

    const octGroup = document.createElement('div');
    octGroup.className = 'rex-music-group';
    const octDown = document.createElement('button');
    octDown.className = 'rex-music-pill';
    octDown.textContent = 'Oct -';
    octDown.onclick = () => {
      audioSystem.unlock();
      audioSystem.playUiClick();
      this.musicOctave = Math.max(3, this.musicOctave - 1);
      this.renderMusicKeys();
      this.callbacks.onChangeMusicOctave?.(this.musicOctave);
    };

    this.musicOctaveLabel = document.createElement('span');
    this.musicOctaveLabel.className = 'rex-music-oct-label';
    this.musicOctaveLabel.textContent = `Oct ${this.musicOctave}`;

    const octUp = document.createElement('button');
    octUp.className = 'rex-music-pill';
    octUp.textContent = 'Oct +';
    octUp.onclick = () => {
      audioSystem.unlock();
      audioSystem.playUiClick();
      this.musicOctave = Math.min(5, this.musicOctave + 1);
      this.renderMusicKeys();
      this.callbacks.onChangeMusicOctave?.(this.musicOctave);
    };

    this.musicBeatBtn = document.createElement('button');
    this.musicBeatBtn.className = 'rex-music-pill';
    this.musicBeatBtn.textContent = 'Activar ritmo';
    this.musicBeatBtn.onclick = () => {
      audioSystem.unlock();
      audioSystem.playUiClick();
      this.musicBeatOn = !this.musicBeatOn;
      this.musicBeatBtn.classList.toggle('active', this.musicBeatOn);
      this.musicBeatBtn.textContent = this.musicBeatOn
        ? 'Pausar ritmo'
        : 'Activar ritmo';
      this.callbacks.onToggleGroove?.(this.musicBeatOn);
    };

    this.musicGrooveSelect = document.createElement('select');
    this.musicGrooveSelect.className = 'rex-music-pill';
    this.musicGrooveSelect.setAttribute('aria-label', 'Ritmo de acompañamiento');
    for (const groove of MUSIC_GROOVES) {
      const option = document.createElement('option');
      option.textContent = `${groove.label} · ${groove.bpm} BPM`;
      this.musicGrooveSelect.append(option);
    }
    this.musicGrooveSelect.onchange = () => {
      const groove = MUSIC_GROOVES[this.musicGrooveSelect.selectedIndex];
      if (groove) this.callbacks.onSelectMusicGroove?.(groove);
    };
    octGroup.append(octDown, this.musicOctaveLabel, octUp, this.musicGrooveSelect, this.musicBeatBtn);

    this.musicNoteBadge = document.createElement('span');
    this.musicNoteBadge.className = 'rex-music-note-badge';
    this.musicNoteBadge.textContent = 'Toca el piano o camina sobre las teclas 3D';

    const hintSpan = document.createElement('span');
    hintSpan.className = 'rex-music-hint';
    hintSpan.textContent = 'Flechas: Mover Dino · Shift: Cambiar Dino';

    toolbar.append(instGroup, octGroup, this.musicNoteBadge, hintSpan);

    this.musicKeysWrap = document.createElement('div');
    this.musicKeysWrap.className = 'rex-piano-wrap';
    const release = (ev: PointerEvent) => {
      if (this.musicPointers.delete(ev.pointerId)) {
        this.releaseMusicKey('pointer-' + ev.pointerId);
      }
    };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    window.addEventListener('blur', () => this.releaseAllMusicKeys());

    const guideBar = document.createElement('div');
    guideBar.className = 'rex-music-guide-bar';

    const songGroup = document.createElement('div');
    songGroup.className = 'rex-music-group';

    const addSongBtn = (id: string, label: string, title?: string) => {
      const btn = document.createElement('button');
      btn.className = `rex-music-pill ${id === 'FREE' ? 'active' : ''}`;
      btn.textContent = label;
      if (title) btn.title = title;
      btn.onclick = () => {
        audioSystem.unlock();
        audioSystem.playUiClick();
        this.activeSongId = id === 'FREE' ? null : id;
        for (const [sid, sbtn] of this.musicSongBtns.entries()) {
          sbtn.classList.toggle('active', sid === id);
        }
        this.musicDemoBtn.style.display = this.activeSongId ? 'inline-block' : 'none';
        this.setSongDemoPlaying(false);
        this.callbacks.onSelectGuidedSong?.(this.activeSongId);
        const parts = GAME_OST_SONGS.find(song => song.id === id)?.audioSegments;
        this.originalSoundBtn.style.display = parts ? 'inline-block' : 'none';
        this.originalSoundBtn.disabled = !!parts;
        this.setOriginalSound(!!parts);
        if (parts) {
          this.originalSoundBtn.textContent = 'Cargando melodía…';
          void audioSystem.prepareGuide(parts).then(ready => {
            if (this.activeSongId !== id) return;
            this.originalSoundBtn.textContent = ready ? 'Sonido original' : 'Grabación no disponible';
            this.originalSoundBtn.disabled = !ready;
            this.setOriginalSound(ready && this.useOriginalSound);
          });
        }
      };
      this.musicSongBtns.set(id, btn);
      songGroup.appendChild(btn);
    };

    addSongBtn('FREE', 'Piano libre');
    for (const s of GAME_OST_SONGS) {
      addSongBtn(s.id, s.title, s.originNote);
    }
    for (const s of GUIDED_SONGS) {
      addSongBtn(s.id, `${s.title} (Guía)`, s.originNote);
    }

    this.musicDemoBtn = document.createElement('button');
    this.musicDemoBtn.className = 'rex-music-pill';
    this.musicDemoBtn.textContent = 'Escuchar';
    this.musicDemoBtn.style.display = 'none';
    this.musicDemoBtn.onclick = () => {
      audioSystem.unlock();
      audioSystem.playUiClick();
      this.setSongDemoPlaying(!this.musicDemoOn);
      this.callbacks.onToggleSongDemo?.(this.musicDemoOn);
    };
    this.meteorRhythmBtn = document.createElement('button');
    this.meteorRhythmBtn.className = 'rex-music-pill';
    this.meteorRhythmBtn.textContent = 'Concierto de meteoritos';
    this.meteorRhythmBtn.title = 'Toca al ritmo de la canción para proteger el escenario';
    this.meteorRhythmBtn.onclick = () => this.callbacks.onStartMeteorRhythm?.();
    songGroup.append(this.musicDemoBtn, this.meteorRhythmBtn);

    this.musicGuidePromptEl = document.createElement('span');
    this.musicGuidePromptEl.className = 'rex-music-guide-prompt';
    this.musicGuidePromptEl.style.display = 'none';

    guideBar.append(songGroup, this.musicGuidePromptEl);

    this.renderMusicKeys();
    this.musicDock.append(toolbar, guideBar, this.musicKeysWrap);
  }

  private renderMusicKeys(): void {
    this.releaseAllMusicKeys();
    this.musicKeysWrap.innerHTML = '';
    this.musicKeyEls.clear();
    if (this.musicOctaveLabel) {
      this.musicOctaveLabel.textContent = `Oct ${this.musicOctave}`;
    }

    const keys = buildChromaticKeyboard(this.musicOctave);
    const whiteCount = 15;

    for (const spec of keys) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = spec.isBlack ? 'rex-piano-key black' : 'rex-piano-key white';
      if (spec.isBlack) {
        const leftPct = ((spec.whiteIndex + 0.68) / whiteCount) * 100;
        btn.style.left = `${leftPct}%`;
      }

      const noteLbl = document.createElement('span');
      noteLbl.className = 'rex-key-note';
      noteLbl.textContent = spec.spanishName;

      const hintLbl = document.createElement('span');
      hintLbl.className = 'rex-key-hint';
      hintLbl.textContent = spec.keyHint;

      btn.append(noteLbl, hintLbl);

      const trigger = (ev: PointerEvent) => {
        this.callbacks.onPlayMusicNote?.(spec.midi, this.musicInstrument, 'pointer-' + ev.pointerId);
      };

      btn.addEventListener('pointerdown', ev => {
        ev.preventDefault();
        this.musicPointers.add(ev.pointerId);
        if (btn.hasPointerCapture(ev.pointerId)) btn.releasePointerCapture(ev.pointerId);
        trigger(ev);
      });
      btn.addEventListener('pointerenter', ev => {
        if (this.musicPointers.has(ev.pointerId)) trigger(ev);
      });
      btn.addEventListener('pointerleave', ev => {
        if (this.musicPointers.has(ev.pointerId)) this.releaseMusicKey('pointer-' + ev.pointerId);
      });

      this.musicKeyEls.set(spec.midi, btn);
      this.musicKeysWrap.appendChild(btn);
    }
    this.refreshGuideKeyHighlight();
  }

  private buildPauseLayer(): void {
    this.pauseLayer = document.createElement('div');
    this.pauseLayer.className = 'rex-modal-backdrop rex-pause-backdrop';
    this.pauseLayer.style.display = 'none';

    const card = document.createElement('div');
    card.className = 'rex-pause-card';

    const title = document.createElement('div');
    title.className = 'rex-pause-title';
    title.textContent = 'PAUSA';

    const btns = document.createElement('div');
    btns.className = 'rex-btn-stack';

    const resumeBtn = document.createElement('button');
    resumeBtn.className = 'rex-btn rex-btn-1p';
    resumeBtn.textContent = 'Reanudar [Esc]';
    resumeBtn.onclick = () => {
      audioSystem.playUiClick();
      this.callbacks.onTogglePause();
    };

    this.pauseWarpBtn = document.createElement('button');
    this.pauseWarpBtn.className = 'rex-btn rex-btn-2p';
    this.pauseWarpBtn.textContent = 'Volver a La Taquería [H]';
    this.pauseWarpBtn.onclick = () => {
      audioSystem.playUiClick();
      this.callbacks.onTogglePause();
      this.callbacks.onWarpHome();
    };

    const restartBtn = document.createElement('button');
    restartBtn.className = 'rex-btn rex-btn-freeroam';
    restartBtn.textContent = 'Reiniciar Partida';
    restartBtn.onclick = () => {
      audioSystem.playUiClick();
      this.callbacks.onRestartMatch();
    };

    const navRow = document.createElement('div');
    navRow.className = 'rex-pause-nav-row';
    const makePauseSwitch = (
      label: string,
      style: PlayStyle,
    ): HTMLButtonElement => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rex-btn rex-btn-secondary rex-pause-switch-btn';
      btn.textContent = label;
      btn.onclick = () => {
        audioSystem.playUiClick();
        this.callbacks.onSwitchPlayStyle?.(style);
      };
      return btn;
    };
    this.pauseSwitchMusicBtn = makePauseSwitch('Mundo Musical', 'MUSIC_WORLD');
    this.pauseSwitchMissionBtn = makePauseSwitch('Misión meteorito', 'MISSION');
    this.pauseSwitchFreeBtn = makePauseSwitch('Exploración libre', 'FREE_ROAM');
    navRow.append(
      this.pauseSwitchMusicBtn,
      this.pauseSwitchMissionBtn,
      this.pauseSwitchFreeBtn,
    );

    const pauseControlsBtn = document.createElement('button');
    pauseControlsBtn.className = 'rex-btn rex-btn-secondary';
    pauseControlsBtn.style.width = '100%';
    pauseControlsBtn.textContent = 'Configurar teclas';
    pauseControlsBtn.onclick = () => {
      audioSystem.playUiClick();
      this.openControlsModal();
    };

    const menuBtn = document.createElement('button');
    menuBtn.className = 'rex-btn rex-btn-secondary';
    menuBtn.style.width = '100%';
    menuBtn.textContent = 'Volver al Menú Principal';
    menuBtn.onclick = () => {
      audioSystem.playUiClick();
      this.callbacks.onReturnMenu();
    };

    this.pauseResetSaveBtn = document.createElement('button');
    this.pauseResetSaveBtn.className = 'rex-btn rex-btn-secondary';
    this.pauseResetSaveBtn.style.width = '100%';
    this.pauseResetSaveBtn.style.borderColor = '#ef4444';
    this.pauseResetSaveBtn.textContent = 'Borrar progreso de exploración';
    this.pauseResetSaveBtn.onclick = () => {
      audioSystem.playUiClick();
      this.callbacks.onResetOpenWorldSave();
    };

    btns.append(
      resumeBtn,
      this.pauseWarpBtn,
      restartBtn,
      navRow,
      pauseControlsBtn,
      menuBtn,
      this.pauseResetSaveBtn,
    );

    const sliderBox = document.createElement('div');
    sliderBox.className = 'rex-slider-box';

    const sfxRow = document.createElement('label');
    sfxRow.className = 'rex-slider-row';
    const sfxName = document.createElement('span');
    sfxName.textContent = 'Efectos de sonido';
    this.sfxSlider = document.createElement('input');
    this.sfxSlider.type = 'range';
    this.sfxSlider.min = '0';
    this.sfxSlider.max = '100';
    this.sfxValLabel = document.createElement('span');
    this.sfxSlider.oninput = () => {
      const val = Number(this.sfxSlider.value) / 100;
      this.sfxValLabel.textContent = `${this.sfxSlider.value}%`;
      this.callbacks.onSetSfxVolume(val);
    };
    sfxRow.append(sfxName, this.sfxSlider, this.sfxValLabel);

    const musicRow = document.createElement('label');
    musicRow.className = 'rex-slider-row';
    const musicName = document.createElement('span');
    musicName.textContent = 'Música Dinámica';
    this.musicSlider = document.createElement('input');
    this.musicSlider.type = 'range';
    this.musicSlider.min = '0';
    this.musicSlider.max = '100';
    this.musicValLabel = document.createElement('span');
    this.musicSlider.oninput = () => {
      const val = Number(this.musicSlider.value) / 100;
      this.musicValLabel.textContent = `${this.musicSlider.value}%`;
      this.callbacks.onSetMusicVolume(val);
    };
    musicRow.append(musicName, this.musicSlider, this.musicValLabel);

    this.bloomRow = document.createElement('label');
    this.bloomRow.className = 'rex-slider-row';
    const bloomName = document.createElement('span');
    bloomName.textContent = 'Brillo 3D (Bloom Hardware)';
    this.bloomCheckbox = document.createElement('input');
    this.bloomCheckbox.type = 'checkbox';
    this.bloomCheckbox.onchange = () => {
      this.callbacks.onToggleBloom(this.bloomCheckbox.checked);
    };
    this.bloomRow.append(bloomName, this.bloomCheckbox);

    sliderBox.append(sfxRow, musicRow, this.bloomRow);

    card.append(title, btns, sliderBox);
    this.pauseLayer.appendChild(card);
    this.root.appendChild(this.pauseLayer);
  }

  private buildEndLayer(): void {
    this.endLayer = document.createElement('div');
    this.endLayer.className = 'rex-modal-backdrop';

    const card = document.createElement('div');
    card.className = 'rex-end-card';

    this.endTitle = document.createElement('div');
    this.endTitle.className = 'rex-end-title';

    this.endRankRow = document.createElement('div');
    this.endRankRow.className = 'rex-rank-row';

    this.endStats = document.createElement('div');
    this.endStats.className = 'rex-end-stats';
    this.endReasonEl = document.createElement('div');
    this.endReasonEl.className = 'rex-end-reason';
    this.endReasonEl.style.display = 'none';

    const coachBox = document.createElement('div');
    coachBox.className = 'rex-coach-box';
    const coachHeader = document.createElement('div');
    coachHeader.className = 'rex-coach-header';
    const coachTitle = document.createElement('span');
    coachTitle.className = 'rex-coach-title';
    coachTitle.textContent = 'ANÁLISIS DEL EQUIPO';
    const coachMeta = document.createElement('div');
    coachMeta.className = 'rex-coach-meta';
    this.coachFocusEl = document.createElement('span');
    this.coachFocusEl.className = 'rex-coach-skill';
    this.coachFocusEl.textContent = 'Coordinación Bajo Presión';
    this.coachSourceEl = document.createElement('span');
    this.coachSourceEl.className = 'rex-bedrock-pill local';
    this.coachSourceEl.textContent = 'ANALIZANDO...';
    coachMeta.append(this.coachFocusEl, this.coachSourceEl);
    coachHeader.append(coachTitle, coachMeta);

    this.coachTextEl = document.createElement('div');
    this.coachTextEl.className = 'rex-coach-text';
    this.coachTextEl.textContent =
      'Evaluando coordinación, roles y manejo de crisis con Amazon Bedrock...';
    coachBox.append(coachHeader, this.coachTextEl);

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
      this.callbacks.onStartGame(this.endMode, this.endPlayStyle, this.endDifficulty);
    };

    const musicBtn = document.createElement('button');
    musicBtn.className = 'rex-btn rex-btn-music';
    musicBtn.style.width = 'auto';
    musicBtn.style.padding = '10px 18px';
    musicBtn.textContent = 'MUNDO MUSICAL';
    musicBtn.onclick = () => {
      audioSystem.playUiClick();
      this.callbacks.onStartGame('1P', 'MUSIC_WORLD', 'NORMAL');
    };

    const menuBtn = document.createElement('button');
    menuBtn.className = 'rex-btn rex-btn-secondary';
    menuBtn.textContent = 'MENÚ PRINCIPAL';
    menuBtn.onclick = () => {
      audioSystem.playUiClick();
      this.callbacks.onReturnMenu();
    };

    actions.append(replayBtn, musicBtn, menuBtn);
    card.append(
      this.endTitle,
      this.endRankRow,
      this.endStats,
      this.endReasonEl,
      coachBox,
      lbBox,
      this.endFormWrap,
      actions,
    );
    this.endLayer.appendChild(card);
    this.root.appendChild(this.endLayer);
  }

  private refreshControlsGuide(): void {
    if (!this.menuCtrlLines) return;
    const b = this.keyBindings;
    const f = formatKeyCodeLabel;
    this.menuCtrlLines.innerHTML =
      `<div><strong>1P / Mando:</strong> Mover [${f(b.p1Up)}${f(b.p1Left)}${f(b.p1Down)}${f(b.p1Right)} / Flechas] · Acción [${f(b.p1Interact)} / Espacio] · Sombrero [${f(b.p1Hat)}] · Habilidad [${f(b.p1Ability)}]</div>` +
      `<div><strong>2P:</strong> J1 [${f(b.p1Up)}${f(b.p1Left)}${f(b.p1Down)}${f(b.p1Right)} + ${f(b.p1Interact)} + ${f(b.p1Ability)}] &nbsp;|&nbsp; J2 [${f(b.p2Up)}/${f(b.p2Down)}/${f(b.p2Left)}/${f(b.p2Right)} + ${f(b.p2Interact)} + ${f(b.p2Ability)}]</div>` +
      `<div><strong>Concierto y atajos:</strong> Carriles [${f(b.rhythmLane0)}·${f(b.rhythmLane1)}·${f(b.rhythmLane2)}·${f(b.rhythmLane3)}·${f(b.rhythmLane4)}] · Cámara [${f(b.camera)}] · Taquería [${f(b.warpHome)}] · Audio [${f(b.mute)}]</div>`;
  }

  private refreshControlsModal(statusMessage?: string): void {
    if (statusMessage !== undefined && this.controlsStatusEl) {
      this.controlsStatusEl.textContent = statusMessage;
    }
    for (const [action, btn] of this.controlsKeyBtns.entries()) {
      const capturing = this.capturingAction === action;
      btn.classList.toggle('is-capturing', capturing);
      btn.textContent = capturing
        ? 'Presiona una tecla...'
        : formatKeyCodeLabel(this.keyBindings[action]);
    }
  }

  private buildControlsModal(): void {
    this.controlsLayer = document.createElement('div');
    this.controlsLayer.className = 'rex-controls-overlay';
    this.controlsLayer.style.display = 'none';
    this.controlsLayer.onclick = (ev) => {
      if (ev.target === this.controlsLayer) {
        this.closeControlsModal();
      }
    };

    const card = document.createElement('div');
    card.className = 'rex-controls-card';

    const title = document.createElement('div');
    title.className = 'rex-pause-title';
    title.style.marginBottom = '4px';
    title.textContent = 'PERSONALIZAR CONTROLES';

    this.controlsStatusEl = document.createElement('div');
    this.controlsStatusEl.className = 'rex-controls-status';
    this.controlsStatusEl.textContent =
      'Haz clic en una tecla y presiona la nueva. Esc cancela la captura.';

    const grid = document.createElement('div');
    grid.className = 'rex-controls-grid';

    const groups: readonly { scope: 'P1' | 'P2' | 'RHYTHM' | 'UTIL'; heading: string }[] = [
      { scope: 'P1', heading: 'Jugador 1' },
      { scope: 'P2', heading: 'Jugador 2 (Local)' },
      { scope: 'RHYTHM', heading: 'Concierto · 5 carriles' },
      { scope: 'UTIL', heading: 'Utilidades' },
    ];

    for (const grp of groups) {
      const box = document.createElement('div');
      box.className = 'rex-controls-group';
      const h = document.createElement('div');
      h.className = 'rex-controls-group-title';
      h.textContent = grp.heading;
      box.appendChild(h);

      for (const meta of CONTROL_ACTION_META) {
        if (meta.group !== grp.scope) continue;
        const row = document.createElement('div');
        row.className = 'rex-keybind-row';

        const lbl = document.createElement('span');
        lbl.className = 'rex-keybind-label';
        lbl.textContent = meta.label;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'rex-keybind-btn';
        btn.dataset.action = meta.action;
        btn.onclick = () => {
          audioSystem.playUiClick();
          this.capturingAction = meta.action;
          this.refreshControlsModal(
            `Presiona la nueva tecla para "${meta.label}" (Esc cancela)...`,
          );
        };

        this.controlsKeyBtns.set(meta.action, btn);
        row.append(lbl, btn);
        box.appendChild(row);
      }
      grid.appendChild(box);
    }

    const footer = document.createElement('div');
    footer.className = 'rex-controls-footer';

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'rex-btn rex-btn-secondary';
    resetBtn.textContent = '↺ Restaurar Predeterminados';
    resetBtn.onclick = () => {
      audioSystem.playUiClick();
      this.capturingAction = null;
      this.keyBindings = resetKeyBindings();
      this.refreshControlsModal('Controles restaurados a predeterminados.');
      this.refreshControlsGuide();
      this.callbacks.onKeyBindingsChanged?.(this.keyBindings);
    };

    const doneBtn = document.createElement('button');
    doneBtn.type = 'button';
    doneBtn.className = 'rex-btn rex-btn-1p';
    doneBtn.style.width = 'auto';
    doneBtn.style.padding = '9px 22px';
    doneBtn.textContent = '✓ Listo';
    doneBtn.onclick = () => {
      audioSystem.playUiClick();
      this.closeControlsModal();
    };

    footer.append(resetBtn, doneBtn);
    card.append(title, this.controlsStatusEl, grid, footer);
    this.controlsLayer.appendChild(card);
    this.root.appendChild(this.controlsLayer);
    this.refreshControlsModal();
  }
}
