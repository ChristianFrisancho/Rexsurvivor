import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { GAME_CONFIG, getDinoSpanishLabel } from '../config/gameConfig';
import {
  computeExtinctionShakeIntensity,
  isExtinctionWindowActive,
} from '../domain/atmosphereAndAudioLogic';
import { decideDinobotAction } from '../domain/dinobotBrain';
import {
  COMBO_WINDOW_SECONDS,
  computeMatchSummary,
  computeNearestObjectiveCompass,
  createInitialComboState,
  createSpecialOrder,
  evaluateTacoDeliveryBonus,
  getDifficultyConfig,
  tickComboState,
  tickSpecialOrder,
  type ComboState,
  type SpecialOrderState,
} from '../domain/gameplayModifiers';
import {
  buildChromaticKeyboard,
  findKeyByCode,
  DUET_PARTNER,
  type InstrumentId,
  type PianoKeySpec,
} from '../domain/musicStudioLogic';
import {
  evaluateGuidedStep,
  songPulse,
  getSongAudioSegments,
  type GuidedSong,
} from '../domain/musicSongs';
import { buildMeteorChart, MeteorRhythm, RHYTHM_INTRO } from '../domain/meteorRhythm';
import { STUDIO_SONGS, METEOR_SONGS } from '../domain/meteorSongs';
import { MUSIC_GROOVES, type MusicGroove } from '../domain/musicGrooves';
import { selectCryoHuntSpots } from '../domain/laserOverheatLogic';
import { getNextDinoClass } from '../domain/puzzleLogic';
import {
  evaluateVictoryCutscene,
  VICTORY_CUTSCENE_TIMINGS,
} from '../domain/victoryCutsceneLogic';
import {
  logicalToWorld,
  WORLD_UNITS_PER_METER,
  worldToLogical,
} from '../domain/worldCoordinates';
import { AssetRegistry } from '../engine3d/AssetRegistry';
import { MeshFactory } from '../engine3d/MeshFactory';
import { MusicWorld3D, MUSIC_WORLD_CENTER, RHYTHM_STAGE_CENTER, CONCERT_CENTER_X, CONCERT_SPOTS, stageHeight } from '../engine3d/MusicWorld3D';
import { ParticlePool } from '../engine3d/ParticlePool';
import { PhysicsWorld } from '../engine3d/PhysicsWorld';
import type { RealmId } from '../engine3d/SkyDomeBuilder';
import { VictoryCutscene3D } from '../engine3d/VictoryCutscene3D';
import {
  WorldBuilder,
  type WorldEnvironmentHandles,
} from '../engine3d/WorldBuilder';
import {
  clearOpenWorldSave,
  loadOpenWorldSave,
  saveOpenWorldSave,
} from '../services/openWorldSave';
import {
  getRhythmLaneKeys,
  getRhythmLaneLabels,
  loadKeyBindings,
  type KeyBindings,
} from '../services/controlsConfig';
import { audioSystem } from '../systems/AudioSystem';
import { HudOverlay } from '../ui/HudOverlay';
import { RhythmStage } from '../ui/RhythmStage';
import type {
  CameraPreset,
  DifficultyLevel,
  DinoHudSnapshot,
  GameEndPayload,
  GameMode,
  HudSnapshot,
  PlayStyle,
} from '../types/gameTypes';
import { DinoController3D } from './DinoController3D';
import { DinobotNavigator } from './DinobotNavigator';
import { ChefHat3D } from './ChefHat3D';
import { response } from '../engine3d/locomotion';
import { CameraMotion, tremor } from '../engine3d/cameraMotion';
import { ExteriorManager3D } from './ExteriorManager3D';
import { GamepadInput } from './GamepadInput';
import { HazardsManager3D } from './HazardsManager3D';
import { KitchenManager3D, type ProjectedLabel } from './KitchenManager3D';
import { RealmManager3D } from './RealmManager3D';

type AppState = 'MENU' | 'PLAYING' | 'END';

declare global {
  interface Window {
    __REX_DEBUG__?: {
      fps: number;
      drawCalls: number;
      triangles: number;
      state: AppState;
      mode: GameMode;
      playStyle: PlayStyle;
      activeRealm: RealmId;
      cameraMode: CameraPreset;
      hatPhase: string;
      relicsCollected: number;
      worldsConquered: number;
      activeFires: number;
      laserCharge: number;
      timeRemaining: number;
      physicsBodies: number;
      cutscenePhase?: string;
      tacoRainCount?: number;
      dino1: { x: number; z: number; class: string; hasHat: boolean };
      dino2: { x: number; z: number; class: string; hasHat: boolean };
      boulder: { x: number; z: number };
    };
    __REX_SET_PAUSED__?: (paused: boolean) => void;
    __REX_DEV_TRIGGER_VICTORY__?: () => void;
  }
}

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl =
      (probeCanvas.getContext('webgl2') as WebGLRenderingContext | null) ??
      (probeCanvas.getContext('webgl') as WebGLRenderingContext | null);
    if (!gl) return true;
    const dbgInfo = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = dbgInfo
      ? String(gl.getParameter(dbgInfo.UNMASKED_RENDERER_WEBGL) ?? '')
      : '';
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /swiftshader|llvmpipe|software|mesa/i.test(rendererStr);
  } catch {
    return true;
  }
}

export class GameApp3D {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomEnabled = false;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly assets: AssetRegistry;
  private readonly factory: MeshFactory;
  private readonly particles: ParticlePool;
  private readonly hud: HudOverlay;
  private readonly gamepad = new GamepadInput();
  private gamepadConnected = false;

  private physics!: PhysicsWorld;
  private worldEnv!: WorldEnvironmentHandles;
  private kitchen!: KitchenManager3D;
  private hazards!: HazardsManager3D;
  private exterior!: ExteriorManager3D;
  private realmManager!: RealmManager3D;
  private dino1!: DinoController3D;
  private dino2!: DinoController3D;
  private activeDino!: DinoController3D;
  private readonly dinobotNavigator = new DinobotNavigator();
  private readonly blockedDinobotTasks = new Map<string, number>();
  private dinobotFollowing = false;
  private plateWait = 0;
  private chefHat!: ChefHat3D;
  private secondHatMesh?: THREE.Group;

  private meteorMesh!: THREE.Group;
  private victoryCutscene: VictoryCutscene3D | null = null;
  private pendingEndPayload: GameEndPayload | null = null;
  private musicWorld: MusicWorld3D | null = null;
  private meteorRhythm: MeteorRhythm | null = null;
  private rhythmStage: RhythmStage | null = null;
  private rhythmStartMs = 0;
  private rhythmSuspendedAt: number | null = null;
  private rhythmLastBeat = -Infinity;
  private rhythmFeedbackId = 0;
  private rhythmCrowdCueId = 0;
  private rhythmCrashEventId = 0;
  private rhythmTrackStarted = false;
  private rhythmOutcomeSfxPlayed = false;
  private nextBackingStep = 0;
  private nextBackingNote = 0;
  private readonly rhythmHeldLanes = new Set<number>();
  private rhythmPreviousPositions: { x: number; z: number; facingX: number; facingZ: number }[] = [];
  private studioBeatEnabled = false;
  private studioGroove: MusicGroove = MUSIC_GROOVES[0];
  private studioBeatTimer = 0;
  private studioBeatStep = 0;
  private activeGuidedSong: GuidedSong | null = null;
  private guidedNoteIdx = 0;
  private songDemoPlaying = false;
  private songDemoPausedAt: number | null = null;
  private songDemoIdx = 0;
  private songDemoStart = 0;
  private songDemoQueued = 0;
  private songDemoBackingQueued = 0;
  private songDemoEndSec = 0;
  private lastDemoBassMidi: number | null = null;
  private lastDemoBassAt = -Infinity;
  private songDemoChart: ReturnType<typeof buildMeteorChart> = [];
  private keyBindings: KeyBindings = loadKeyBindings();
  private endDefeatReason: string | null = null;

  private appState: AppState = 'MENU';
  private mode: GameMode = '1P';
  private playStyle: PlayStyle = 'MISSION';
  private difficulty: DifficultyLevel = 'NORMAL';
  private initialTimerSeconds: number = GAME_CONFIG.timers.meteorSeconds;
  private cameraMode: CameraPreset = 'ADVENTURE';
  private manualZoomOffset = 0;

  private timeRemaining: number = GAME_CONFIG.timers.meteorSeconds;
  private shakeIntensity = 0;
  private readonly framing = new CameraMotion();
  private readonly hatFocus = new THREE.Vector3();
  private readonly endCamera = new THREE.Vector3();
  private readonly shakeOffset = new THREE.Vector3();
  private cutsceneVictory = false;
  private cutsceneTimer = 0;
  private comboState: ComboState = createInitialComboState();
  private specialOrder: SpecialOrderState = createSpecialOrder(0);
  private volcanoEruptTimer = 4.0;
  private meteorTrailTimer = 0.4;
  private ambientVocalTimer = 9.0;
  private ashEmberTimer = 0;
  private extinctionBannerShown = false;

  private readonly keysDown = new Set<string>();
  private readonly keysJustPressed = new Set<string>();
  private readonly channelMap = new Map<
    1 | 2,
    { kind: 'HARVEST' | 'TOTEM'; targetId: string; elapsed: number }
  >();

  private lastTimeMs = performance.now();
  private smoothedFps = 60;
  private totalTimeSec = 0;
  private rafId = 0;
  private readonly projVec = new THREE.Vector3();

  private readonly isSoftwareRenderer: boolean;
  private isRebuilding = false;
  private paused = false;
  private userPaused = false;
  private lastHudSyncMs = 0;
  private lastTelemetryMs = 0;
  private lastTelemetryState: AppState | '' = '';
  private lastLaserSent = -1;
  private lastTacosSent = -1;
  private lastShadowUpdateMs = 0;
  private readonly camTarget = new THREE.Vector3(0, 1.5, 0);
  private camZoom = 0;
  private readonly setPausedHook = (paused: boolean): void => {
    this.paused = paused;
    this.syncRhythmVisibility();
  };

  private constructor(container: HTMLElement) {
    this.container = container;
    this.isSoftwareRenderer = detectSoftwareWebGL();
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareRenderer,
      powerPreference: 'high-performance',
    });

    const w = container.clientWidth || 1280;
    const h = container.clientHeight || 720;
    const maxDpr = this.isSoftwareRenderer
      ? 0.72
      : Math.min(window.devicePixelRatio || 1, 1.75);
    this.renderer.setPixelRatio(maxDpr);
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = this.isSoftwareRenderer
      ? THREE.BasicShadowMap
      : THREE.PCFShadowMap;
    if (this.isSoftwareRenderer) {
      this.renderer.shadowMap.autoUpdate = false;
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(48, w / h, 0.5, 560);

    if (!this.isSoftwareRenderer) {
      try {
        const composer = new EffectComposer(this.renderer);
        composer.addPass(new RenderPass(this.scene, this.camera));
        composer.addPass(
          new UnrealBloomPass(new THREE.Vector2(w, h), 0.10, 0.18, 1.45),
        );
        composer.addPass(new OutputPass());
        this.composer = composer;
        this.bloomEnabled = true;
      } catch {
        this.composer = null;
        this.bloomEnabled = false;
      }
    }

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.assets = new AssetRegistry(Math.min(8, maxAniso));
    this.factory = new MeshFactory(this.assets);
    this.particles = new ParticlePool(this.scene, 480);

    this.hud = new HudOverlay(container, {
      onStartGame: (mode, style, diff) => this.startMatch(mode, style, diff),
      onReturnMenu: () => this.enterMenu(),
      onToggleMute: () => {
        audioSystem.toggleMute();
      },
      onCycleCamera: () => this.cycleCameraPreset(),
      onTogglePause: () => this.toggleUserPause(),
      onRestartMatch: () => this.startMatch(this.mode, this.playStyle, this.difficulty),
      onWarpHome: () => this.warpHomeToKitchen(),
      onResetOpenWorldSave: () => this.resetOpenWorldProgress(),
      onSetSfxVolume: (v) => audioSystem.setSfxVolume(v),
      onSetMusicVolume: (v) => audioSystem.setMusicVolume(v),
      onToggleBloom: (enabled) => {
        this.bloomEnabled = enabled && this.composer !== null;
      },
      onPlayMusicNote: (midi, instrument, token) => {
        this.triggerMusicNote(midi, undefined, instrument, token);
      },
      onReleaseMusicNote: token => audioSystem.releaseMusicNote(token),
      onChangeMusicOctave: (octave) => {
        this.musicWorld?.rebuildKeyboardOctave(octave);
      },
      onToggleGroove: (enabled) => {
        this.studioBeatEnabled = enabled;
        this.studioBeatTimer = 0;
        this.studioBeatStep = 0;
      },
      onSelectMusicGroove: (groove) => {
        this.studioGroove = groove;
        this.studioBeatTimer = 0;
        this.studioBeatStep = 0;
      },
      onSelectGuidedSong: (songId) => {
        audioSystem.stopConcertTrack();
        audioSystem.setConcertPerformanceGain(1);
        this.songDemoPlaying = false;
        this.songDemoPausedAt = null;
        this.songDemoIdx = 0;
        this.songDemoQueued = 0;
        this.songDemoBackingQueued = 0;
        this.songDemoEndSec = 0;
        this.songDemoChart = [];
        this.lastDemoBassMidi = null;
        this.lastDemoBassAt = -Infinity;
        this.activeGuidedSong = STUDIO_SONGS.find(song => song.id === songId) ?? null;
        this.guidedNoteIdx = 0;
        if (this.activeGuidedSong) {
          this.hud.setMusicOctave(4);
          this.musicWorld?.rebuildKeyboardOctave(4);
          this.hud.setMusicInstrument(this.activeGuidedSong.instrument);
          this.syncGuidedPrompt();
        } else {
          this.hud.setMusicGuideState(null, null);
        }
      },
      onToggleSongDemo: (playing) => {
        if (!playing) {
          if (this.songDemoPlaying) {
            this.songDemoPausedAt = Math.max(0, audioSystem.getStudioTime() - this.songDemoStart);
          }
          audioSystem.stopConcertTrack();
          audioSystem.setConcertPerformanceGain(1);
          this.songDemoPlaying = false;
          return;
        }
        audioSystem.stopConcertTrack();
        audioSystem.setConcertPerformanceGain(1);
        this.songDemoPlaying = this.activeGuidedSong !== null;
        if (this.songDemoPlaying && this.activeGuidedSong) {
          this.songDemoChart = buildMeteorChart(this.activeGuidedSong);
          const backing = this.activeGuidedSong.pianoBacking ?? [];
          const lastLeadEnd = this.songDemoChart.at(-1)?.endTime ?? 0;
          const lastBackingEnd = backing.reduce(
            (mx, b) => Math.max(mx, b.atSec + b.durationSec),
            0,
          );
          this.songDemoEndSec = Math.max(lastLeadEnd, lastBackingEnd);
          const lastEnd = this.songDemoEndSec + 0.4;
          const firstAt = Math.min(
            this.songDemoChart[0]?.time ?? Infinity,
            backing[0]?.atSec ?? Infinity,
          );
          const startPos =
            this.songDemoPausedAt !== null && this.songDemoPausedAt < lastEnd - 0.1
              ? this.songDemoPausedAt
              : (Number.isFinite(firstAt) ? firstAt : 0) - 0.06;
          this.songDemoPausedAt = null;
          let idx = 0;
          while (idx < this.songDemoChart.length && this.songDemoChart[idx].time < startPos - 0.02) {
            idx++;
          }
          let bIdx = 0;
          while (bIdx < backing.length && backing[bIdx].atSec < startPos - 0.02) {
            bIdx++;
          }
          this.songDemoIdx = idx;
          this.songDemoQueued = idx;
          this.songDemoBackingQueued = bIdx;
          this.lastDemoBassMidi = null;
          this.lastDemoBassAt = -Infinity;
          this.songDemoStart = audioSystem.getStudioTime() - startPos;
          this.queueGuideNotes(startPos, this.hud.getMusicInstrument());
        }
      },
      onStartMeteorRhythm: () => {
        if (this.musicWorld) this.openMeteorRhythmPicker();
      },
      onSwitchPlayStyle: (style) => {
        this.userPaused = false;
        this.hud.hidePause();
        this.startMatch(
          style === 'MUSIC_WORLD' ? '1P' : this.mode,
          style,
          this.difficulty,
        );
      },
      onKeyBindingsChanged: (bindings) => {
        this.keyBindings = bindings;
        this.rhythmStage?.setLaneLabels(getRhythmLaneLabels(bindings));
      },
    });

    this.bindInputEvents();
  }

  static async create(
    container: HTMLElement,
    onProgress?: (pct: number, text: string) => void,
  ): Promise<GameApp3D> {
    onProgress?.(25, 'Inicializando motor Rapier3D WASM...');
    const app = new GameApp3D(container);
    onProgress?.(60, 'Generando mundo 3D y texturas PBR...');
    await app.rebuildWorld('1P', 'MISSION');
    onProgress?.(92, 'Preparando La Taquería...');
    audioSystem.setMusicContext('MENU');
    app.appState = 'MENU';
    app.hud.showMenu();
    audioSystem.unlock();
    app.loop(performance.now());
    return app;
  }

  private async rebuildWorld(mode: GameMode, playStyle: PlayStyle): Promise<void> {
    this.isRebuilding = true;
    try {
      const nextPhysics = await PhysicsWorld.create();
      this.swapWorld(mode, playStyle, nextPhysics);
    } finally {
      this.isRebuilding = false;
    }
  }

  private rebuildWorldSync(mode: GameMode, playStyle: PlayStyle): void {
    this.isRebuilding = true;
    try {
      const nextPhysics = PhysicsWorld.createSync();
      this.swapWorld(mode, playStyle, nextPhysics);
    } finally {
      this.isRebuilding = false;
    }
  }

  private swapWorld(
    mode: GameMode,
    playStyle: PlayStyle,
    nextPhysics: PhysicsWorld,
  ): void {
    this.disposeSessionEntities();
    this.resetDinobotNavigation();
    this.mode = mode;
    this.playStyle = playStyle;
    this.timeRemaining = GAME_CONFIG.timers.meteorSeconds;
    this.shakeIntensity = 0;
    this.channelMap.clear();
    this.cameraMode = 'ADVENTURE';
    this.manualZoomOffset = 0;
    this.applyCameraFov(48);

    const keepMesh = this.particles.mesh;
    while (this.scene.children.length > 0) {
      this.scene.remove(this.scene.children[0]);
    }
    this.scene.add(keepMesh);

    this.physics = nextPhysics;
    this.worldEnv = WorldBuilder.build(
      this.scene,
      this.renderer,
      this.assets,
      this.physics,
      this.isSoftwareRenderer ? 512 : 2048,
      !this.isSoftwareRenderer,
    );

    this.hazards = new HazardsManager3D(
      this.scene,
      this.factory,
      this.particles,
      {
        onFloatingText: (wx, wy, wz, text, color) =>
          this.spawnWorldFloatingText(wx, wy, wz, text, color),
        onAlertBanner: (text, color) => this.hud.showAlertBanner(text, color),
        onScreenShake: (intensity = 0.25) => {
          this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
        },
        onWildfireReward: (wx, wz) => {
          const kind = Math.random() < 0.5 ? 'CHILI' : 'MEAT';
          this.kitchen.spawnGroundItem(wx, wz, { type: kind, state: 'RAW' });
          this.spawnWorldFloatingText(wx, 2.2, wz, '+RECURSO RESCATADO', '#4ade80');
        },
      },
      this.worldEnv.overworldGroup,
    );
    this.hazards.setFreeRoam(playStyle === 'FREE_ROAM');

    this.kitchen = new KitchenManager3D(
      this.scene,
      this.factory,
      this.physics,
      this.particles,
      {
        onFloatingText: (wx, wy, wz, text, color) =>
          this.spawnWorldFloatingText(wx, wy, wz, text, color),
        onScreenShake: (intensity = 0.25) => {
          this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
        },
        onBurnFire: (wx, wz) => {
          this.hazards.spawnFire(wx, wz, false);
          this.hud.showAlertBanner('¡INCENDIO EN LA COCINA!', '#fca5a5');
        },
        onLaserReachedMax: () => {
          this.finishMatch(true);
        },
        onLaserMeltdown: () => {
          this.finishMatch(false, '¡El Núcleo Láser explotó por sobrecalentamiento picante!');
        },
        onLaserOverheatStarted: () => {
          this.spawnCryoOverheatHunt();
        },
        onLaserCooled: () => {
          this.hud.showAlertBanner('¡LÁSER ENFRIADO CON BUCKET AWS S3!', '#67e8f9');
        },
        onTacoDelivered: (itemType) => {
          if (this.playStyle === 'FREE_ROAM') {
            this.persistOpenWorldProgress();
          }
          if (itemType !== 'TACO_CLASSIC' && itemType !== 'TACO_SPICY') {
            return null;
          }
          const res = evaluateTacoDeliveryBonus(
            this.comboState,
            this.specialOrder,
            itemType,
          );
          this.comboState = res.nextCombo;
          this.specialOrder = res.nextOrder;
          if (res.totalBonusCharge <= 0) return null;
          const parts: string[] = [];
          if (res.orderFulfilled) parts.push(`¡PEDIDO +${res.orderBonusCharge}%!`);
          if (res.comboBonusCharge > 0) {
            parts.push(`RACHA x${res.nextCombo.streak} +${res.comboBonusCharge}%`);
          }
          return {
            bonusCharge: res.totalBonusCharge,
            label: parts.join(' · '),
            color: '#facc15',
          };
        },
      },
      this.worldEnv.overworldGroup,
    );
    this.kitchen.setSpicyOverheatEnabled(playStyle === 'MISSION');

    this.exterior = new ExteriorManager3D(
      this.scene,
      this.factory,
      this.physics,
      this.particles,
      this.worldEnv.overworldGroup,
    );
    this.exterior.setOnProgressChanged(() => this.persistOpenWorldProgress());

    this.realmManager = new RealmManager3D(
      this.scene,
      this.worldEnv.overworldGroup,
      this.assets,
      this.physics,
      this.particles,
      {
        onWarpToRealm: (realm) => this.warpToRealm(realm),
        onExitToOverworld: (sx, sz) => this.warpToOverworld(sx, sz),
        onFloatingText: (wx, wy, wz, text, color) =>
          this.spawnWorldFloatingText(wx, wy, wz, text, color),
        onAlertBanner: (text, color) => this.hud.showAlertBanner(text, color),
        onScreenShake: (intensity = 0.28) => {
          this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
        },
        onGrantRelicItem: (item, targetDino, wx, wz) => {
          if (!targetDino.carriedItem) {
            targetDino.setCarriedItem(item);
            targetDino.collectFrom(targetDino.x, 2.3, targetDino.z);
            this.spawnWorldFloatingText(wx, 2.5, wz, '¡RELIQUIA OBTENIDA!', '#facc15');
          } else {
            this.kitchen.addBonusLaserCharge(35);
            this.spawnWorldFloatingText(wx, 2.5, wz, '+35% LÁSER DIRECTO', '#facc15');
          }
        },
        onRescueMiniDino: () => {
          if (this.realmManager.activeRealm === 'OVERWORLD') {
            this.exterior.spawnMiniDinoAtKitchen();
          } else {
            this.exterior.spawnMiniDinoAtKitchen(
              this.activeDino.x + 1.5,
              this.activeDino.z + 1.5,
              this.scene,
            );
          }
        },
        onGrantSunBlessing: () => {
          this.kitchen.cookSpeedMultiplier = 1.25;
        },
        onCrystalExtinguishAllFires: () => {
          this.hazards.clearAllFires();
        },
        onRealmConquered: () => {
          this.persistOpenWorldProgress();
        },
      },
    );

    const start1 = logicalToWorld(920, 750);
    const start2 = logicalToWorld(1080, 750);
    this.dino1 = new DinoController3D(
      this.scene,
      this.factory,
      this.physics,
      1,
      start1.x,
      start1.z,
      'VELOCIRAPTOR',
      true,
      this.particles,
    );
    this.dino2 = new DinoController3D(
      this.scene,
      this.factory,
      this.physics,
      2,
      start2.x,
      start2.z,
      'TRICERATOPS',
      mode === '2P',
      this.particles,
    );
    this.activeDino = this.dino1;
    this.chefHat = new ChefHat3D(this.scene, this.factory, this.dino1, this.particles);

    if (mode === '2P') {
      this.secondHatMesh = this.factory.createChefHatMesh();
      this.dino2.rig.hatAnchor.add(this.secondHatMesh);
    } else {
      this.secondHatMesh = undefined;
    }

    this.meteorMesh = this.factory.createMeteorMesh();
    this.meteorMesh.position.set(0, 34, -26);
    this.scene.add(this.meteorMesh);

    if (this.isSoftwareRenderer) {
      this.renderer.shadowMap.needsUpdate = true;
      this.lastShadowUpdateMs = performance.now();
    }
  }

  private placeTeam(cx: number, z: number, offset = 1.4): void {
    for (const dino of [this.dino1, this.dino2]) {
      const x = cx + (dino.id === 1 ? -offset : offset);
      this.physics.teleportDino(dino.id, x, z);
      dino.setWorldPosition(x, z);
    }
  }

  private warpToRealm(realm: Exclude<RealmId, 'OVERWORLD'>): void {
    this.resetDinobotAfterWarp();
    const colorCss =
      realm === 'MAGMA_SANCTUARY'
        ? 'rgba(249, 115, 22, 0.85)'
        : realm === 'SUN_TEMPLE'
          ? 'rgba(250, 204, 21, 0.85)'
          : 'rgba(34, 211, 238, 0.85)';
    this.hud.triggerWarpFlash(colorCss);

    this.clearChannel(this.dino1);
    this.clearChannel(this.dino2);
    this.dino1.burstTimer = 0;
    this.dino1.isCharging = false;
    this.dino2.burstTimer = 0;
    this.dino2.isCharging = false;

    this.realmManager.setActiveRealm(realm);
    this.worldEnv.overworldGroup.visible = false;
    this.meteorMesh.visible = false;
    this.worldEnv.setRealmAtmosphere(realm);

    const sp = this.realmManager.getSpawnPointForRealm(realm);
    this.placeTeam(sp.x, sp.z);
    this.exterior.moveMiniDinoTo(this.scene, sp.x + 1.5, sp.z + 1.5);

    this.camTarget.set(this.activeDino.x, 1.5, this.activeDino.z);
    if (this.isSoftwareRenderer) {
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  private warpToOverworld(sx: number, sz: number): void {
    this.resetDinobotAfterWarp();
    this.hud.triggerWarpFlash('rgba(74, 222, 128, 0.8)');

    this.clearChannel(this.dino1);
    this.clearChannel(this.dino2);
    this.realmManager.setActiveRealm('OVERWORLD');
    this.worldEnv.overworldGroup.visible = true;
    this.meteorMesh.visible = true;
    this.worldEnv.setRealmAtmosphere('OVERWORLD');

    this.placeTeam(sx, sz, 1.2);
    this.exterior.moveMiniDinoTo(this.worldEnv.overworldGroup, sx + 1.5, sz + 1.5);

    this.camTarget.set(this.activeDino.x, 1.5, this.activeDino.z);
    if (this.isSoftwareRenderer) {
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  private cycleCameraPreset(): void {
    const order: CameraPreset[] = ['ADVENTURE', 'CLOSE', 'TACTICAL'];
    const nextIdx = (order.indexOf(this.cameraMode) + 1) % order.length;
    this.cameraMode = order[nextIdx];
  }

  private applyCameraFov(fov: number): void {
    if (Math.abs(this.camera.fov - fov) > 0.001) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }

  private persistOpenWorldProgress(): void {
    if (this.playStyle !== 'FREE_ROAM') return;
    saveOpenWorldSave({
      collectedRelicIds: this.exterior.getCollectedRelicIds(),
      brokenBoulderIds: this.exterior.getBrokenBoulderIds(),
      conqueredRealms: this.realmManager.getConqueredRealms(),
      totalTacosCooked: this.kitchen.tacosDelivered,
    });
  }

  private resetOpenWorldProgress(): void {
    clearOpenWorldSave();
    this.startMatch(this.mode, 'FREE_ROAM', this.difficulty);
    this.hud.showAlertBanner('PROGRESO DE EXPLORACIÓN REINICIADO', '#fef08a');
  }

  private toggleUserPause(): void {
    if (this.appState !== 'PLAYING') return;
    if (this.rhythmStage) {
      this.stopMeteorRhythm(true);
      return;
    }
    this.userPaused = !this.userPaused;
    if (this.userPaused) {
      if (this.playStyle === 'MUSIC_WORLD') {
        audioSystem.stopConcertTrack();
        this.songDemoPlaying = false;
        this.songDemoPausedAt = null;
        this.hud.setSongDemoPlaying(false);
      }
      audioSystem.stopExtinctionAlarm();
      this.hud.showPause({
        playStyle: this.playStyle,
        sfxVol: audioSystem.getSfxVolume(),
        musicVol: audioSystem.getMusicVolume(),
        bloomSupported: this.composer !== null,
        bloomEnabled: this.bloomEnabled,
      });
    } else {
      this.hud.hidePause();
    }
  }

  private warpHomeToKitchen(): void {
    if (this.appState !== 'PLAYING') return;
    if (this.realmManager.activeRealm !== 'OVERWORLD') {
      this.warpToOverworld(0, 4.2);
    } else {
      this.resetDinobotAfterWarp();
      this.hud.triggerWarpFlash('rgba(74, 222, 128, 0.72)');
      this.placeTeam(0, 4.2);
    }
    audioSystem.playPortalWarp();
    this.spawnWorldFloatingText(0, 2.8, 4.2, 'DE VUELTA A LA TAQUERÍA', '#86efac');
  }

  private startMatch(
    mode: GameMode,
    playStyle: PlayStyle = 'MISSION',
    difficulty: DifficultyLevel = 'NORMAL',
  ): void {
    this.stopMeteorRhythm(false);
    this.hud.closeControlsModal();
    this.difficulty = difficulty;
    const diffCfg = getDifficultyConfig(difficulty);
    this.initialTimerSeconds = diffCfg.timerSeconds;
    this.userPaused = false;
    this.comboState = createInitialComboState();
    this.specialOrder = createSpecialOrder(0);
    this.volcanoEruptTimer = 4.0;
    this.meteorTrailTimer = 0.4;
    this.ambientVocalTimer = this.nextAmbientVocalDelay();
    this.ashEmberTimer = 0;
    this.extinctionBannerShown = false;
    this.endDefeatReason = null;
    audioSystem.stopConcertTrack();
    audioSystem.setConcertPerformanceGain(1);
    audioSystem.stopExtinctionAlarm();
    audioSystem.resetVocalizationCooldowns();
    this.hud.resetAtmosphereOverlay();

    this.rebuildWorldSync(mode, playStyle);
    this.timeRemaining = diffCfg.timerSeconds;
    this.hazards.setDifficultyScale(diffCfg.hazardCadenceScale, diffCfg.fireSpreadScale);
    this.studioBeatEnabled = false;
    this.studioGroove = MUSIC_GROOVES[0];
    this.studioBeatTimer = 0;
    this.studioBeatStep = 0;
    this.activeGuidedSong = null;
    this.guidedNoteIdx = 0;
    this.songDemoPlaying = false;
    this.songDemoPausedAt = null;
    this.songDemoIdx = 0;
    this.songDemoQueued = 0;
    this.songDemoBackingQueued = 0;
    this.songDemoEndSec = 0;
    this.songDemoChart = [];
    this.lastDemoBassMidi = null;
    this.lastDemoBassAt = -Infinity;
    this.hud.resetMusicWorldState();

    if (playStyle === 'FREE_ROAM') {
      const save = loadOpenWorldSave();
      this.exterior.restoreProgress(save.collectedRelicIds, save.brokenBoulderIds);
      this.realmManager.restoreConqueredRealms(save.conqueredRealms);
    }

    if (playStyle === 'MUSIC_WORLD') {
      audioSystem.prepareStudio();
      this.musicWorld = new MusicWorld3D(this.scene, this.physics, this.particles);
      this.worldEnv.overworldGroup.visible = false;
      this.meteorMesh.visible = false;
      this.worldEnv.setRealmAtmosphere('MUSIC_WORLD');

      const sp = this.musicWorld.getPlayerSpawn();
      const comp = this.musicWorld.getCompanionPosition();
      this.physics.teleportDino(1, sp.x, sp.z);
      this.physics.teleportDino(2, comp.x, comp.z);
      this.dino1.setWorldPosition(sp.x, sp.z);
      this.dino2.setWorldPosition(comp.x, comp.z);

      audioSystem.setMusicPaused(true);
      this.appState = 'PLAYING';
      this.hud.showPlaying();
      this.camTarget.set(MUSIC_WORLD_CENTER.x, 1.4, -0.5);
      this.framing.reset(true);
      this.camZoom = 0;
      this.camera.position.set(MUSIC_WORLD_CENTER.x, 10.6, 16.5);
      this.camera.lookAt(MUSIC_WORLD_CENTER.x, 1.4, -0.5);
      this.camera.updateMatrixWorld(true);
      this.worldEnv.updateAtmosphere(this.totalTimeSec, this.camera.position.x, this.camera.position.z);
      return;
    }

    audioSystem.setMusicPaused(false);
    audioSystem.setMusicContext('OVERWORLD');

    this.appState = 'PLAYING';
    this.hud.showPlaying();
    this.camTarget.set(0, 1.65, 0);
    this.framing.reset(false);
    this.camZoom = 0;
    this.camera.position.set(0, 9.8, 13.6);
    this.camera.lookAt(0, 1.65, 0);
    this.camera.updateMatrixWorld(true);
    this.worldEnv.updateAtmosphere(this.totalTimeSec, this.camera.position.x, this.camera.position.z);
  }

  private enterMenu(): void {
    this.stopMeteorRhythm(false);
    this.hud.closeControlsModal();
    this.userPaused = false;
    this.songDemoPlaying = false;
    this.songDemoPausedAt = null;
    audioSystem.stopConcertTrack();
    audioSystem.setConcertPerformanceGain(1);
    audioSystem.stopExtinctionAlarm();
    audioSystem.setMusicPaused(false);
    audioSystem.setMusicContext('OVERWORLD');
    this.hud.resetAtmosphereOverlay();
    this.rebuildWorldSync('1P', 'MISSION');
    this.appState = 'MENU';
    this.hud.showMenu();
  }

  private finishMatch(victory: boolean, defeatReason?: string): void {
    if (this.appState !== 'PLAYING') return;
    if (this.realmManager.activeRealm !== 'OVERWORLD') {
      this.warpToOverworld(0, 3.6);
    }
    this.userPaused = false;
    this.hud.hidePause();
    this.hud.resetAtmosphereOverlay();
    audioSystem.stopExtinctionAlarm();
    audioSystem.setMusicPaused(false);
    audioSystem.setMusicContext(victory ? 'OVERWORLD' : 'DANGER');

    this.appState = 'END';
    this.cutsceneVictory = victory;
    this.cutsceneTimer = 0;
    this.endDefeatReason = defeatReason ?? null;

    const summary = computeMatchSummary({
      victory,
      difficulty: this.difficulty,
      timeRemaining: this.timeRemaining,
      initialTimerSeconds: this.initialTimerSeconds,
      tacosDelivered: this.kitchen.tacosDelivered,
      maxComboStreak: this.comboState.maxStreak,
      activeFiresAtEnd: this.hazards.getActiveFireCount(),
      relicsCollected: this.exterior.relicsCollected,
      worldsConquered: this.realmManager.getConqueredCount(),
    });

    const payload: GameEndPayload = {
      victory,
      timeRemaining: this.timeRemaining,
      tacosDelivered: this.kitchen.tacosDelivered,
      mode: this.mode,
      playStyle: this.playStyle,
      difficulty: this.difficulty,
      rank: summary.rank,
      medals: summary.medals,
      maxComboStreak: this.comboState.maxStreak,
      worldsConquered: this.realmManager.getConqueredCount(),
      relicsCollected: this.exterior.relicsCollected,
      laserCharge: this.kitchen.laserCharge,
      defeatReason,
    };

    if (victory) {
      this.victoryCutscene?.dispose();
      this.victoryCutscene = new VictoryCutscene3D(
        this.scene,
        this.factory,
        this.particles,
        this.meteorMesh,
      );
      this.pendingEndPayload = payload;
      this.hud.hidePlayingForCutscene('¡LÁSER GIGANTE AL 100% — CARGANDO DISPARO!');
      this.shakeIntensity = 0.25;
      return;
    }

    if (defeatReason) {
      audioSystem.playDefeatExplosion();
      this.particles.emitBurst(0, 1.8, 0, 0xef4444, 100, 14, -4, 1.3, 1.6);
      this.particles.emitBurst(0, 2.0, 0, 0x475569, 70, 7, -1.5, 1.8, 1.7);
      this.particles.emitBurst(0, 2.0, 0, 0xfacc15, 42, 10, -5, 0.9, 1.1);
      this.meteorMesh.visible = false;
      this.shakeIntensity = 1.0;
    } else {
      audioSystem.playDefeatExplosion();
      this.meteorMesh.position.set(0, 18, -6);
      this.shakeIntensity = 0.7;
    }
    this.hud.showEnd(payload);
  }

  private renderScene(): void {
    // Keep shake out of the next frame's follow and cutscene interpolation.
    this.camera.position.add(this.shakeOffset);
    if (this.composer && this.bloomEnabled) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    this.camera.position.sub(this.shakeOffset);
    this.shakeOffset.set(0, 0, 0);
  }

  private loop = (nowMs: number): void => {
    this.rafId = window.requestAnimationFrame(this.loop);
    if (this.isRebuilding) {
      return;
    }
    const pads = this.gamepad.poll();
    this.gamepadConnected = pads[0].connected || pads[1].connected;

    if (
      this.appState === 'PLAYING' &&
      !this.paused &&
      !this.hud.isTypingInInput() &&
      (this.consumeJustPressed('Escape') ||
        this.consumeJustPressed('KeyP') ||
        pads[0].justPause)
    ) {
      this.toggleUserPause();
    }

    if (this.paused || this.userPaused) {
      this.lastTimeMs = nowMs;
      if (this.userPaused) {
        this.renderScene();
      }
      this.keysJustPressed.clear();
      return;
    }

    const safeElapsedMs = Math.max(1, nowMs - this.lastTimeMs);
    this.lastTimeMs = nowMs;

    const instantFps = Math.min(120, 1000 / safeElapsedMs);
    this.smoothedFps = this.smoothedFps * 0.85 + instantFps * 0.15;

    const dt = Math.max(0.001, Math.min(safeElapsedMs / 1000, 0.05));
    this.totalTimeSec += dt;

    if (this.isSoftwareRenderer && nowMs - this.lastShadowUpdateMs >= 250) {
      this.lastShadowUpdateMs = nowMs;
      this.renderer.shadowMap.needsUpdate = true;
    }

    this.updateFrame(dt, pads);
    this.renderScene();
    this.keysJustPressed.clear();
  };

  private updateFrame(
    dt: number,
    pads: [ReturnType<GamepadInput['poll']>[0], ReturnType<GamepadInput['poll']>[1]],
  ): void {
    this.particles.update(dt);
    this.meteorMesh.rotation.y += dt * 0.45;
    this.meteorMesh.rotation.x += dt * 0.2;

    if (this.appState === 'MENU') {
      const orbitAngle = this.totalTimeSec * 0.18;
      const rightX = Math.cos(orbitAngle);
      const rightZ = -Math.sin(orbitAngle);
      this.camera.position.set(
        Math.sin(orbitAngle) * 16.0,
        5.8,
        Math.cos(orbitAngle) * 16.0,
      );
      this.camera.lookAt(-rightX * 3.8, 2.75, -rightZ * 3.8);
      this.dino1.animate(dt, this.totalTimeSec, true, 0);
      this.dino2.animate(dt, this.totalTimeSec, false, 0);
      this.kitchen.update(dt, this.totalTimeSec, []);
      this.worldEnv.foliage.update(dt, this.totalTimeSec, []);
      this.worldEnv.updateLightsTarget(0, 0);
      this.worldEnv.updateAtmosphere(
        this.totalTimeSec,
        this.camera.position.x,
        this.camera.position.z,
      );
      this.updateDebugState();
      return;
    }

    if (this.appState === 'END') {
      this.cutsceneTimer += dt;
      if (this.cutsceneVictory && this.victoryCutscene) {
        const res = this.victoryCutscene.update(dt, this.cutsceneTimer);
        if (res.shakePulse > 0) {
          this.shakeIntensity = Math.max(this.shakeIntensity, res.shakePulse);
        }
        this.camera.position.lerp(res.camPos, response(3, dt));
        this.camTarget.lerp(res.camLookAt, response(5, dt));
        this.camera.lookAt(this.camTarget);

        this.kitchen.update(dt, this.totalTimeSec, []);
        this.worldEnv.foliage.update(dt, this.totalTimeSec, []);
        this.worldEnv.updateCoreLight(100, this.totalTimeSec);
        this.worldEnv.updateLightsTarget(0, 0);
        this.dino1.animate(dt, this.totalTimeSec, true, 0);
        this.dino2.animate(dt, this.totalTimeSec, false, 0);
        if (res.state.phase === 'EXPLOSION' || res.state.phase === 'TACO_RAIN') {
          const elapsed = Math.max(0, this.cutsceneTimer - VICTORY_CUTSCENE_TIMINGS.beamEndSec);
          this.dino1.rig.root.position.y = Math.sin(elapsed * 6.5) ** 2 * 0.65;
          this.dino2.rig.root.position.y = Math.sin(Math.max(0, elapsed - 0.18) * 6.5) ** 2 * 0.65;
        }

        if (this.pendingEndPayload) {
          this.hud.setCutsceneCaption(res.state.captionText);
          const skipPressed =
            this.cutsceneTimer >= VICTORY_CUTSCENE_TIMINGS.skipAllowedSec &&
            (this.consumeJustPressed('Space') || this.consumeJustPressed('Enter'));
          if (res.state.shouldRevealEndModal || skipPressed) {
            const payload = this.pendingEndPayload;
            this.pendingEndPayload = null;
            this.hud.showEnd(payload);
          }
        }
      } else if (this.endDefeatReason) {
        this.camera.position.lerp(this.endCamera.set(11, 8, 13), response(2, dt));
        this.camTarget.lerp(this.endCamera.set(0, 1.8, 0), response(5, dt));
        this.camera.lookAt(this.camTarget);
      } else {
        if (this.cutsceneTimer - dt < 0.75) {
          const t = Math.min(1, this.cutsceneTimer / 0.75);
          this.meteorMesh.position.set(0, THREE.MathUtils.lerp(18, 2.5, t * t), -6 + 2 * t);
          if (t === 1 && this.meteorMesh.visible) {
            this.particles.emitBurst(0, 2.5, -4, 0xf97316, 65, 13, -6, 1.3, 2.6);
          }
        }
        this.camera.position.lerp(this.endCamera.set(0, 13, 20), response(3, dt));
        this.camTarget.lerp(this.endCamera.set(0, 2, -2), response(5, dt));
        this.camera.lookAt(this.camTarget);
      }
      this.applyCameraShake(dt);
      this.worldEnv.updateAtmosphere(
        this.totalTimeSec,
        this.camera.position.x,
        this.camera.position.z,
      );
      this.updateDebugState();
      return;
    }

    // PLAYING state
    if (this.playStyle === 'MUSIC_WORLD' && this.musicWorld) {
      this.updateMusicWorldFrame(dt, pads);
      return;
    }

    if (this.playStyle === 'MISSION') {
      this.timeRemaining = Math.max(0, this.timeRemaining - dt);
    }

    this.kitchen.updateLaserOverheat(dt, this.totalTimeSec);
    if (this.appState !== 'PLAYING') return;

    if (this.playStyle === 'MISSION' && this.timeRemaining <= 0) {
      this.finishMatch(false);
      return;
    }

    const isOverworld = this.realmManager.activeRealm === 'OVERWORLD';
    if (isOverworld) {
      this.comboState = tickComboState(this.comboState, dt);
      this.specialOrder = tickSpecialOrder(this.specialOrder, dt);
    }

    // Dynamic meteor descent, urgency sky crimson shift, and horizon volcano eruptions
    const progress =
      this.playStyle === 'MISSION'
        ? 1 - this.timeRemaining / Math.max(1, this.initialTimerSeconds)
        : 0.15;
    this.meteorMesh.position.set(
      Math.sin(this.totalTimeSec * 0.25) * 4,
      34 - progress * 14,
      -26 + progress * 8,
    );
    this.meteorMesh.scale.setScalar(1.0 + progress * 0.65);

    if (isOverworld) {
      const isExtinction = isExtinctionWindowActive(this.playStyle, this.timeRemaining);
      const urgency = isExtinction
        ? 1
        : this.playStyle === 'MISSION'
          ? THREE.MathUtils.clamp((90 - this.timeRemaining) / 75, 0, 1)
          : 0;
      this.worldEnv.setMeteorUrgency(urgency);

      this.meteorTrailTimer -= dt;
      if (this.meteorTrailTimer <= 0 && urgency > 0.2) {
        this.meteorTrailTimer = isExtinction ? 0.12 : 0.24;
        this.particles.emitBurst(
          this.meteorMesh.position.x,
          this.meteorMesh.position.y,
          this.meteorMesh.position.z,
          0xf97316,
          isExtinction ? 6 : 4,
          3.2,
          2.0,
          0.9,
          1.4,
        );
      }

      this.volcanoEruptTimer -= dt;
      if (this.volcanoEruptTimer <= 0) {
        this.volcanoEruptTimer = 5.5;
        this.particles.emitBurst(-108, 70, -82, 0xf97316, 22, 16.0, 24.0, 2.8, 3.4);
      }
    }

    const isExtinction = isExtinctionWindowActive(this.playStyle, this.timeRemaining);
    const isPterodactylDanger = isOverworld && this.hazards.hasActivePterodactyl();

    if (isExtinction) {
      audioSystem.setMusicContext('EXTINCTION');
      audioSystem.startExtinctionAlarm();
      if (!this.extinctionBannerShown) {
        this.extinctionBannerShown = true;
        this.hud.showAlertBanner('¡EXTINCIÓN INMINENTE! ¡30 SEGUNDOS!', '#fecaca');
      }
      this.shakeIntensity = Math.max(
        this.shakeIntensity,
        computeExtinctionShakeIntensity(this.timeRemaining),
      );
      this.ashEmberTimer -= dt;
      if (this.ashEmberTimer <= 0) {
        this.ashEmberTimer = 0.09;
        for (let i = 0; i < 3; i++) {
          const ax = this.camTarget.x + (Math.random() - 0.5) * 26;
          const az = this.camTarget.z + (Math.random() - 0.5) * 20;
          const ay = 10.5 + Math.random() * 4.0;
          const col = i === 0 ? 0xf97316 : 0x451a03;
          this.particles.emitBurst(ax, ay, az, col, 1, 1.8, -5.5, 0.75, 1.45);
        }
      }
    } else {
      audioSystem.stopExtinctionAlarm();
      this.ashEmberTimer = 0;
      this.extinctionBannerShown = false;
      if (isOverworld) {
        if (isPterodactylDanger) {
          audioSystem.setMusicContext('DANGER');
        } else if (
          this.playStyle === 'MISSION' &&
          this.timeRemaining <= GAME_CONFIG.timers.meteorUrgentThresholdSeconds
        ) {
          audioSystem.setMusicContext('URGENT');
        } else {
          audioSystem.setMusicContext('OVERWORLD');
        }
      } else if (this.realmManager.activeRealm !== 'OVERWORLD') {
        audioSystem.setMusicContext(this.realmManager.activeRealm);
      }
    }

    this.hud.updateAtmosphereOverlay(dt, this.totalTimeSec, {
      isPterodactylDanger,
      isExtinction,
    });

    this.ambientVocalTimer -= dt;
    if (this.ambientVocalTimer <= 0) {
      this.ambientVocalTimer = this.nextAmbientVocalDelay();
      const speaker =
        this.mode === '2P'
          ? Math.random() < 0.5
            ? this.dino1
            : this.dino2
          : this.activeDino;
      audioSystem.playDinoVocalization(speaker.dinoClass, `dino_${speaker.id}`);
    }

    this.handlePlayingInputs(dt, pads);
    if (this.chefHat.inFlight) {
      this.chefHat.prepareCatch(dt);
    } else if (this.mode === '1P') {
      const bot = this.activeDino === this.dino1 ? this.dino2 : this.dino1;
      if (this.realmManager.activeRealm === 'OVERWORLD') {
        this.updateDinobot(bot, dt);
      } else {
        this.updateRealmCompanion(bot, dt);
      }
    }

    this.physics.step(dt);

    const activeList =
      this.mode === '2P' ? [this.dino1, this.dino2] : [this.activeDino];
    if (isOverworld) {
      this.worldEnv.foliage.update(dt, this.totalTimeSec, [this.dino1, this.dino2]);
      this.kitchen.update(dt, this.totalTimeSec, activeList);
    }
    this.hazards.update(dt, this.totalTimeSec, [this.dino1, this.dino2], this.kitchen, isOverworld);
    this.exterior.update(
      dt,
      this.totalTimeSec,
      [this.dino1, this.dino2],
      this.kitchen,
      (wx, wy, wz, txt, col) => this.spawnWorldFloatingText(wx, wy, wz, txt, col),
      isOverworld,
    );
    this.realmManager.update(dt, this.totalTimeSec, [this.dino1, this.dino2]);
    if (isOverworld) {
      this.checkChargeBoulderShove();
    }

    const hatCdRatio = this.chefHat.getCooldownRatio();
    this.dino1.animate(
      dt,
      this.totalTimeSec,
      this.mode === '2P' || this.activeDino === this.dino1,
      this.mode === '1P' ? hatCdRatio : 0,
    );
    this.dino2.animate(
      dt,
      this.totalTimeSec,
      this.mode === '2P' || this.activeDino === this.dino2,
      this.mode === '1P' ? hatCdRatio : 0,
    );

    // Sample the foot and head only after both skeletons have their current pose.
    this.chefHat.update(dt);
    this.worldEnv.updateCoreLight(this.kitchen.laserCharge, this.totalTimeSec);

    this.updatePlayingCamera(dt);
    this.applyCameraShake(dt);
    this.camera.updateMatrixWorld(true);
    this.worldEnv.updateAtmosphere(
      this.totalTimeSec,
      this.camera.position.x,
      this.camera.position.z,
    );
    this.syncHudAndProjections();
    this.updateDebugState();
  }

  private handlePlayingInputs(
    dt: number,
    pads: [ReturnType<GamepadInput['poll']>[0], ReturnType<GamepadInput['poll']>[1]],
  ): void {
    if (this.hud.isTypingInInput()) return;

    const kb = this.keyBindings;
    if (this.consumeJustPressed(kb.mute)) {
      audioSystem.toggleMute();
    }
    if (this.consumeJustPressed(kb.camera) || pads[0].justCamera) {
      this.cycleCameraPreset();
    }
    if (this.consumeJustPressed(kb.warpHome)) {
      this.warpHomeToKitchen();
    }

    const axis = (posKey: string, negKey: string): number =>
      (this.keysDown.has(posKey) ? 1 : 0) - (this.keysDown.has(negKey) ? 1 : 0);

    if (this.mode === '1P') {
      const kx =
        (this.keysDown.has(kb.p1Right) || this.keysDown.has('ArrowRight') ? 1 : 0) -
        (this.keysDown.has(kb.p1Left) || this.keysDown.has('ArrowLeft') ? 1 : 0);
      const kz =
        (this.keysDown.has(kb.p1Down) || this.keysDown.has('ArrowDown') ? 1 : 0) -
        (this.keysDown.has(kb.p1Up) || this.keysDown.has('ArrowUp') ? 1 : 0);

      const vx = THREE.MathUtils.clamp(kx + pads[0].moveX, -1, 1);
      const vz = THREE.MathUtils.clamp(kz + pads[0].moveZ, -1, 1);
      this.activeDino.applyMove(vx, vz, dt);

      const justInteract =
        this.consumeJustPressed(kb.p1Interact) ||
        this.consumeJustPressed('Space') ||
        pads[0].justInteract;
      const holdInteract =
        this.keysDown.has(kb.p1Interact) ||
        this.keysDown.has('Space') ||
        pads[0].holdInteract;
      this.handleDinoInteract(this.activeDino, justInteract, holdInteract, dt);

      if (this.consumeJustPressed(kb.p1Ability) || pads[0].justAbility) {
        this.activateAbility(this.activeDino);
      }

      if (
        this.consumeJustPressed(kb.p1Hat) ||
        this.consumeJustPressed('ShiftLeft') ||
        this.consumeJustPressed('ShiftRight') ||
        pads[0].justHat
      ) {
        this.throwHat();
      }
      return;
    }

    // 2P Local mode (supports mixed keyboard + 2 gamepads)
    const p1x = THREE.MathUtils.clamp(axis(kb.p1Right, kb.p1Left) + pads[0].moveX, -1, 1);
    const p1z = THREE.MathUtils.clamp(axis(kb.p1Down, kb.p1Up) + pads[0].moveZ, -1, 1);
    const p2x = THREE.MathUtils.clamp(axis(kb.p2Right, kb.p2Left) + pads[1].moveX, -1, 1);
    const p2z = THREE.MathUtils.clamp(axis(kb.p2Down, kb.p2Up) + pads[1].moveZ, -1, 1);

    this.dino1.applyMove(p1x, p1z, dt);
    this.dino2.applyMove(p2x, p2z, dt);

    this.handleDinoInteract(
      this.dino1,
      this.consumeJustPressed(kb.p1Interact) || pads[0].justInteract,
      this.keysDown.has(kb.p1Interact) || pads[0].holdInteract,
      dt,
    );
    this.handleDinoInteract(
      this.dino2,
      this.consumeJustPressed(kb.p2Interact) || pads[1].justInteract,
      this.keysDown.has(kb.p2Interact) || pads[1].holdInteract,
      dt,
    );

    if (
      this.consumeJustPressed(kb.p1Hat) ||
      this.consumeJustPressed(kb.p1Ability) ||
      pads[0].justAbility ||
      pads[0].justHat
    ) {
      this.activateAbility(this.dino1);
    }
    if (
      this.consumeJustPressed(kb.p2Ability) ||
      this.consumeJustPressed('ShiftLeft') ||
      pads[1].justAbility ||
      pads[1].justHat
    ) {
      this.activateAbility(this.dino2);
    }
  }

  private handleDinoInteract(
    dino: DinoController3D,
    justPressed: boolean,
    isHeld: boolean,
    dt: number,
  ): void {
    if (justPressed && this.realmManager.interact(dino)) {
      this.clearChannel(dino);
      return;
    }

    if (this.realmManager.activeRealm !== 'OVERWORLD') {
      this.clearChannel(dino);
      return;
    }

    if (dino.carriedItem?.type === 'EXTINGUISHER') {
      if (justPressed && this.kitchen.interact(dino)) {
        this.clearChannel(dino);
        return;
      }
      if (isHeld) {
        this.hazards.sprayFoam(dino, dt);
        return;
      }
    }

    if (justPressed && this.kitchen.interact(dino)) {
      this.clearChannel(dino);
      return;
    }

    if (isHeld) {
      this.kitchen.processContinuousChop(dino, dt);

      const distTotem = Math.hypot(
        dino.x - this.exterior.totemPos.x,
        dino.z - this.exterior.totemPos.z,
      );
      if (distTotem <= 3.6) {
        const entry = this.channelMap.get(dino.id);
        const elapsed = entry?.kind === 'TOTEM' ? entry.elapsed + dt : dt;
        this.channelMap.set(dino.id, { kind: 'TOTEM', targetId: 'totem', elapsed });
        const total = GAME_CONFIG.timers.totemChannelSeconds;
        dino.setChannelProgress(true, elapsed / total);
        if (elapsed >= total) {
          this.clearChannel(dino);
          const nextClass = getNextDinoClass(dino.dinoClass);
          dino.setDinoClass(nextClass);
          audioSystem.playMutate();
          audioSystem.playDinoVocalization(nextClass, `dino_${dino.id}`, true);
          this.particles.emitBurst(dino.x, 1.5, dino.z, 0xc4b5fd, 20, 5.2);
          this.spawnWorldFloatingText(
            dino.x,
            2.6,
            dino.z,
            `¡MUTACIÓN: ${getDinoSpanishLabel(nextClass).toUpperCase()}!`,
            '#c4b5fd',
          );
        }
        return;
      }

      if (!dino.carriedItem) {
        const node = this.exterior.findNearestReadyNode(dino.x, dino.z, 3.3);
        if (node) {
          const entry = this.channelMap.get(dino.id);
          const elapsed =
            entry?.kind === 'HARVEST' && entry.targetId === node.id
              ? entry.elapsed + dt
              : dt;
          this.channelMap.set(dino.id, {
            kind: 'HARVEST',
            targetId: node.id,
            elapsed,
          });
          const total = GAME_CONFIG.timers.playerHarvestSeconds;
          dino.facePoint(node.wx, node.wz);
          dino.setChannelProgress(true, elapsed / total, true);
          if (elapsed >= total) {
            const item = this.exterior.consumeNode(node);
            this.clearChannel(dino);
            if (item) {
              dino.setCarriedItem(item);
              dino.collectFrom(node.wx, node.kind === 'CHILI' ? 1 : 0.35, node.wz);
              this.particles.emitBurst(node.wx, 1.0, node.wz, 0x4ade80, 12, 3.8);
            }
          }
          return;
        }
      }
    }

    this.clearChannel(dino);
  }

  private clearChannel(dino: DinoController3D): void {
    this.channelMap.delete(dino.id);
    dino.setChannelProgress(false, 0);
  }

  private activateAbility(dino: DinoController3D): void {
    if (dino.dinoClass === 'VELOCIRAPTOR') {
      if (
        !dino.triggerDashOrCharge(
          GAME_CONFIG.dinos.dashDurationSeconds,
          GAME_CONFIG.dinos.dashSpeedMultiplier,
          false,
        )
      ) {
        return;
      }
      audioSystem.playDash();
      audioSystem.playDinoVocalization(dino.dinoClass, `dino_${dino.id}`);
      this.particles.emitBurst(dino.x, 0.9, dino.z, 0x4ade80, 14, 4.5);
      this.hazards.repelPterodactylsNear(dino.x, dino.z, this.kitchen);
      return;
    }

    if (dino.dinoClass === 'TRICERATOPS') {
      if (
        !dino.triggerDashOrCharge(
          GAME_CONFIG.dinos.chargeDurationSeconds,
          GAME_CONFIG.dinos.chargeSpeedMultiplier,
          true,
        )
      ) {
        return;
      }
      audioSystem.playCharge();
      audioSystem.playDinoVocalization(dino.dinoClass, `dino_${dino.id}`);
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.25);
      this.particles.emitBurst(dino.x, 0.9, dino.z, 0xfacc15, 16, 5.0);
      if (this.realmManager.activeRealm === 'OVERWORLD') {
        const b = this.exterior.getBoulderPosition();
        if (Math.hypot(dino.x - b.x, dino.z - b.z) <= 3.8) {
          this.physics.shoveBoulder(dino.facingX, dino.facingZ, 210);
        }
        this.hazards.repelPterodactylsNear(dino.x, dino.z, this.kitchen);
      }
      return;
    }

    if (!dino.triggerCooldownOnly()) return;
    dino.triggerFlameAnim();
    audioSystem.playFlame();
    audioSystem.playDinoVocalization(dino.dinoClass, `dino_${dino.id}`);
    const mouth = dino.getMouthWorldPos(new THREE.Vector3());
    this.particles.emitDirectional(
      mouth.x + dino.facingX * 0.2,
      Math.max(0.8, mouth.y),
      mouth.z + dino.facingZ * 0.2,
      dino.facingX,
      dino.facingZ,
      0xf97316,
      26,
      0.45,
      10.5,
      -1.8,
      0.42,
      1.35,
    );

    if (this.realmManager.activeRealm !== 'OVERWORLD') {
      this.realmManager.onFlameUsedInRealm(dino);
      return;
    }

    const hitComal = this.kitchen.instantCookComalesInCone(
      dino.x,
      dino.z,
      dino.facingX,
      dino.facingZ,
      GAME_CONFIG.dinos.flameRangePx / WORLD_UNITS_PER_METER,
    );
    const flameHitMeatCarriers = this.kitchen.applyFlameToFoodInCone(
      dino,
      [this.dino1, this.dino2],
      GAME_CONFIG.dinos.flameRangePx / WORLD_UNITS_PER_METER,
    );
    if (this.mode === '1P') {
      const bot = this.activeDino === this.dino1 ? this.dino2 : this.dino1;
      const carriedMeat = bot.carriedItem;
      if (flameHitMeatCarriers.includes(bot) && carriedMeat?.type === 'MEAT') {
        this.kitchen.spawnGroundItem(bot.x, bot.z, carriedMeat);
        bot.setCarriedItem(null);
        bot.dinobotState = 'IDLE';
        bot.dinobotHarvestTimer = 0;
        bot.dinobotTargetNodeId = null;
        this.dinobotNavigator.reset();
        this.dinobotFollowing = false;
      }
    }
    if (!hitComal) {
      this.hazards.spawnFire(
        dino.x + dino.facingX * 2.8,
        dino.z + dino.facingZ * 2.8,
        false,
      );
    }
    this.hazards.repelPterodactylsNear(dino.x, dino.z, this.kitchen);
  }

  private checkChargeBoulderShove(): void {
    const b = this.exterior.getBoulderPosition();
    for (const d of [this.dino1, this.dino2]) {
      const dx = b.x - d.x;
      const dz = b.z - d.z;
      const dist = Math.hypot(dx, dz);
      if (d.isCharging && dist <= 2.6) {
        this.physics.shoveBoulder(d.facingX, d.facingZ, 195);
      } else if (d.isMoving && dist <= 1.65 && dist > 0.01) {
        const nx = dx / dist;
        const nz = dz / dist;
        if (nx * d.facingX + nz * d.facingZ > 0.3) {
          this.physics.shoveBoulder(nx, nz, 48);
        }
      }
    }
  }

  private spawnCryoOverheatHunt(): void {
    this.kitchen.clearCryoHuntItems();
    const candidates = [
      { id: 'cryo_w_north', wx: -19, wz: -15 },
      { id: 'cryo_w_south', wx: -28, wz: 12 },
      { id: 'cryo_w_far', wx: -45, wz: 3 },
      { id: 'cryo_w_nw', wx: -43, wz: -17 },
      { id: 'cryo_sw_outer', wx: -50, wz: 24 },
      { id: 'cryo_e_north', wx: 22, wz: -16 },
      { id: 'cryo_e_south', wx: 35, wz: 14 },
      { id: 'cryo_e_far', wx: 43, wz: -4 },
      { id: 'cryo_ne_outer', wx: 54, wz: -24 },
      { id: 'cryo_n_glade', wx: -5, wz: -32 },
      { id: 'cryo_s_mid', wx: 4, wz: 28 },
      { id: 'cryo_s_deep', wx: -2, wz: 40 },
    ];
    const chosen = selectCryoHuntSpots(candidates, GAME_CONFIG.laser.cryoMarkerCount);
    for (const spot of chosen) {
      this.kitchen.spawnCryoBucket(spot.wx, spot.wz, !spot.isReal);
      this.particles.emitBurst(spot.wx, 1.0, spot.wz, 0x67e8f9, 22, 5.2);
      this.spawnWorldFloatingText(spot.wx, 2.3, spot.wz, 'SEÑAL S3', '#67e8f9');
    }
    audioSystem.playCrystalChime(1.25);
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.3);
    this.hud.showAlertBanner(
      `¡LÁSER CRÍTICO (${GAME_CONFIG.laser.meltdownDurationSeconds}s)! 3 BUCKETS S3 EN EL MAPA — ¡SOLO 1 ES REAL!`,
      '#67e8f9',
    );
  }

  private throwHat(): void {
    const fromDino = this.activeDino;
    const toDino = fromDino === this.dino1 ? this.dino2 : this.dino1;

    this.chefHat.throwTo(fromDino, toDino, () => {
      fromDino.dinobotHoldingPlate =
        this.realmManager.activeRealm === 'OVERWORLD' &&
        [this.exterior.plateAPos, this.exterior.plateBPos].some(
          (plate) => Math.hypot(fromDino.x - plate.x, fromDino.z - plate.z) <= 1.9,
        );
      fromDino.dinobotHarvestTimer = 0;
      fromDino.dinobotTargetNodeId = null;
      fromDino.burstTimer = 0;
      fromDino.isCharging = false;

      toDino.dinobotState = 'IDLE';
      toDino.dinobotHarvestTimer = 0;
      toDino.dinobotTargetNodeId = null;
      toDino.dinobotHoldingPlate = false;
      this.clearChannel(fromDino);
      this.resetDinobotNavigation();

      this.activeDino = toDino;
      audioSystem.playDinoVocalization(toDino.dinoClass, `dino_${toDino.id}`);
    });
  }

  private resetDinobotNavigation(): void {
    this.plateWait = 0;
    this.dinobotNavigator.reset();
    this.blockedDinobotTasks.clear();
    this.dinobotFollowing = false;
  }

  private resetDinobotAfterWarp(): void {
    this.resetDinobotNavigation();
    for (const dino of [this.dino1, this.dino2]) {
      dino.dinobotState = 'IDLE';
      dino.dinobotHarvestTimer = 0;
      dino.dinobotTargetNodeId = null;
      dino.dinobotHoldingPlate = false;
    }
  }

  private updateDinobot(bot: DinoController3D, dt: number): void {
    const now = this.totalTimeSec;
    const isBlocked = (task: string) => (this.blockedDinobotTasks.get(task) ?? 0) > now;

    // A brief pause distinguishes an intentional request from crossing the pad.
    const plate = this.exterior.getPartnerPlate(this.activeDino);
    this.plateWait = plate ? this.plateWait + dt : 0;
    if (plate && this.plateWait >= 0.5 && !bot.dinobotHoldingPlate && !isBlocked('partner-plate')) {
      if (bot.dinobotState !== 'HOLDING_PLATE') {
        this.spawnWorldFloatingText(plate.x, 2, plate.z, '¡VOY A LA OTRA PLACA!', '#38bdf8');
      }
      bot.dinobotState = 'HOLDING_PLATE';
      bot.dinobotHarvestTimer = 0;
      this.moveDinobot(bot, 'partner-plate', plate, 1.25, dt, 1);
      return;
    }

    const readySummaries = bot.carriedItem || bot.dinobotHoldingPlate ? [] : this.exterior.resourceNodes
      .filter((n) => n.ready && !isBlocked(n.id))
      .map((n) => ({ id: n.id, kind: n.kind, x: n.lx, y: n.ly }));

    const decision = decideDinobotAction({
      pos: worldToLogical(bot.x, bot.z),
      carriedItem: bot.carriedItem,
      meatStock: this.kitchen.getMeatStock(),
      meatMax: GAME_CONFIG.stocks.meatMax,
      chiliStock: this.kitchen.getChiliStock(),
      chiliMax: GAME_CONFIG.stocks.chiliMax,
      holdingPlate: bot.dinobotHoldingPlate,
      readyNodes: readySummaries,
      targetNodeId: bot.dinobotTargetNodeId,
    });
    const targetChanged = bot.dinobotTargetNodeId !== decision.targetNodeId;
    if (targetChanged) {
      bot.dinobotTargetNodeId = decision.targetNodeId;
      bot.dinobotHarvestTimer = 0;
    }

    if (decision.state === 'HOLDING_PLATE') {
      bot.dinobotState = 'HOLDING_PLATE';
      this.dinobotFollowing = false;
      this.dinobotNavigator.reset();
      bot.applyMove(0, 0, dt);
      return;
    }

    const crateTask = `crate:${decision.targetKind}`;
    if (decision.state === 'RETURNING_TO_CRATE' && decision.targetKind && !isBlocked(crateTask)) {
      bot.dinobotState = 'RETURNING_TO_CRATE';
      this.dinobotFollowing = false;
      const crateL = this.kitchen.getCrateLogicalPosition(decision.targetKind);
      const crateW = logicalToWorld(crateL.x, crateL.y);
      if (Math.hypot(bot.x - crateW.x, bot.z - crateW.z) <= 2.4) {
        this.dinobotNavigator.reset();
        if (this.kitchen.depositToCrate(decision.targetKind)) {
          bot.gestureAt('place', crateW.x, crateW.z);
          bot.setCarriedItem(null);
          bot.dinobotState = 'IDLE';
          this.spawnWorldFloatingText(
            crateW.x,
            2.3,
            crateW.z,
            `+${decision.targetKind === 'CHILI' ? 'CHILE' : 'CARNE'}`,
            '#4ade80',
          );
        }
        bot.applyMove(0, 0, dt);
        return;
      }
      this.moveDinobot(bot, crateTask, crateW, 2.4, dt, 5);
      return;
    }

    const node = this.exterior.resourceNodes.find((n) => n.id === decision.targetNodeId);
    if (node) {
      this.dinobotFollowing = false;
      if (targetChanged) {
        this.spawnWorldFloatingText(
          bot.x,
          2.4,
          bot.z,
          '¡DINOBOT RECOLECTANDO!',
          '#38bdf8',
        );
      }

      if (Math.hypot(bot.x - node.wx, bot.z - node.wz) <= 2.7) {
        bot.dinobotState = 'HARVESTING';
        this.dinobotNavigator.reset();
        bot.facePoint(node.wx, node.wz);
        bot.applyMove(0, 0, dt);
        bot.dinobotHarvestTimer += dt;
        if (bot.dinobotHarvestTimer >= GAME_CONFIG.timers.dinobotHarvestSeconds) {
          const harvested = this.exterior.consumeNode(node);
          bot.dinobotHarvestTimer = 0;
          bot.dinobotTargetNodeId = null;
          if (harvested) {
            bot.setCarriedItem(harvested);
            bot.collectFrom(node.wx, node.kind === 'CHILI' ? 1 : 0.35, node.wz);
            bot.dinobotState = 'RETURNING_TO_CRATE';
          } else {
            bot.dinobotState = 'IDLE';
          }
        }
        return;
      }

      bot.dinobotState = 'MOVING_TO_RESOURCE';
      bot.dinobotHarvestTimer = 0;
      this.moveDinobot(bot, node.id, { x: node.wx, z: node.wz }, 2.7, dt, 5);
      return;
    }

    bot.dinobotState = 'IDLE';
    const gap = Math.hypot(bot.x - this.activeDino.x, bot.z - this.activeDino.z);
    this.dinobotFollowing = gap > (this.dinobotFollowing ? 3.5 : 5.5);
    if (this.dinobotFollowing) {
      this.moveDinobot(bot, 'follow', this.activeDino, 3.5, dt, 0.8);
    } else {
      this.dinobotNavigator.reset();
      bot.applyMove(0, 0, dt);
    }
  }

  private updateRealmCompanion(bot: DinoController3D, dt: number): void {
    const target = this.realmManager.getCompanionSwitch();
    if (target) {
      this.moveDinobot(bot, 'realm-switch', target, 1.25, dt, 0.8);
    } else {
      this.dinobotNavigator.reset();
      bot.applyMove(0, 0, dt);
    }
  }

  private moveDinobot(
    bot: DinoController3D,
    task: string,
    target: { x: number; z: number },
    stopRadius: number,
    dt: number,
    retrySeconds: number,
  ): void {
    const now = this.totalTimeSec;
    if ((this.blockedDinobotTasks.get(task) ?? 0) > now) {
      bot.applyMove(0, 0, dt);
      return;
    }
    const waypoint = this.dinobotNavigator.nextWaypoint(
      this.physics, task, bot, target, stopRadius, dt,
    );
    if (!waypoint) {
      if (waypoint === false) {
        this.blockedDinobotTasks.set(task, now + retrySeconds);
        this.dinobotNavigator.reset();
      }
      bot.applyMove(0, 0, dt);
      return;
    }
    const dx = waypoint.x - bot.x;
    const dz = waypoint.z - bot.z;
    bot.applyMove(dx, dz, dt, Math.hypot(dx, dz));
  }

  private updatePlayingCamera(dt: number): void {
    const smooth = response(7.6, dt);
    const presetSpec = this.framing;
    presetSpec.update(this.cameraMode, false, dt);
    this.applyCameraFov(presetSpec.fov);
    const lookY = presetSpec.lookHeight(this.cameraMode);

    if (this.mode === '1P') {
      const hatFocus = this.hatFocus;
      const hasHatFocus = this.chefHat.getCameraFocusPoint(hatFocus);
      const goalX = hasHatFocus ? hatFocus.x : this.activeDino.x;
      const goalZ = hasHatFocus ? hatFocus.z : this.activeDino.z;
      const goalLookY = hasHatFocus ? hatFocus.y : lookY;
      this.camTarget.x = THREE.MathUtils.lerp(this.camTarget.x, goalX, smooth);
      this.camTarget.y = THREE.MathUtils.lerp(this.camTarget.y, goalLookY, smooth);
      this.camTarget.z = THREE.MathUtils.lerp(this.camTarget.z, goalZ, smooth);
      this.camZoom = THREE.MathUtils.lerp(this.camZoom, this.manualZoomOffset, smooth);
      this.camera.position.set(
        this.camTarget.x,
        Math.max(4.0, presetSpec.h + this.camZoom * 0.72),
        this.camTarget.z + Math.max(6.2, presetSpec.back + this.camZoom * 0.85),
      );
      this.camera.lookAt(this.camTarget.x, this.camTarget.y, this.camTarget.z);
      this.worldEnv.updateLightsTarget(this.camTarget.x, this.camTarget.z);
      return;
    }

    const midX = (this.dino1.x + this.dino2.x) / 2;
    const midZ = (this.dino1.z + this.dino2.z) / 2;
    const sep = Math.hypot(this.dino1.x - this.dino2.x, this.dino1.z - this.dino2.z);
    const desiredZoom = THREE.MathUtils.clamp(sep * 0.45 + this.manualZoomOffset, -2.0, 14);
    this.camTarget.x = THREE.MathUtils.lerp(this.camTarget.x, midX, smooth);
    this.camTarget.y = THREE.MathUtils.lerp(this.camTarget.y, lookY, smooth);
    this.camTarget.z = THREE.MathUtils.lerp(this.camTarget.z, midZ, smooth);
    this.camZoom = THREE.MathUtils.lerp(this.camZoom, desiredZoom, smooth);
    this.camera.position.set(
      this.camTarget.x,
      Math.max(4.5, presetSpec.h + this.camZoom * 0.75),
      this.camTarget.z + Math.max(7.0, presetSpec.back + this.camZoom * 0.82),
    );
    this.camera.lookAt(this.camTarget.x, this.camTarget.y, this.camTarget.z);
    this.worldEnv.updateLightsTarget(this.camTarget.x, this.camTarget.z);
  }

  private updateMusicWorldFrame(
    dt: number,
    pads: [ReturnType<GamepadInput['poll']>[0], ReturnType<GamepadInput['poll']>[1]],
  ): void {
    const mw = this.musicWorld;
    if (!mw) return;
    const rhythm = this.meteorRhythm;
    const inConcert = this.rhythmStage !== null;
    const rhythmTime = rhythm ? this.rhythmTime() : undefined;
    const rhythmFrame = rhythm ? this.updateMeteorRhythm(rhythmTime, dt) : undefined;
    const song = rhythm?.song ?? this.activeGuidedSong;
    const instrument = rhythm?.song.instrument ?? this.hud.getMusicInstrument();
    const playhead = rhythmTime ?? (this.songDemoPlaying
      ? audioSystem.getConcertTrackTime() ?? (audioSystem.getStudioTime() - this.songDemoStart) : null);
    const pulse = song && playhead != null ? songPulse(song, playhead) : undefined;
    const bpm = pulse?.bpm ?? rhythmFrame?.activeBpm ?? (this.songDemoPlaying ? song?.bpm : undefined) ??
      (this.studioBeatEnabled ? this.studioGroove.bpm : song?.bpm) ?? MUSIC_GROOVES[0].bpm;
    mw.setPerformance(instrument, bpm);
    const lead = inConcert ? this.dino1 : this.activeDino;
    const backing = lead === this.dino1 ? this.dino2 : this.dino1;
    mw.equipInstrument(lead.id, lead.rig.carryAnchor, instrument, [lead.rig.elbowL, lead.rig.elbowR]);
    mw.equipInstrument(backing.id, backing.rig.carryAnchor, DUET_PARTNER[instrument],
      [backing.rig.elbowL, backing.rig.elbowR]);

    const kb = this.keyBindings;
    if (this.consumeJustPressed(kb.camera) || pads[0].justCamera) {
      this.cycleCameraPreset();
    }

    // Custom/Arrow keys + gamepad move the active dino around the Music Stage & Giant 3D Piano Floor
    const kx =
      (this.keysDown.has('ArrowRight') || this.keysDown.has(kb.p1Right) ? 1 : 0) -
      (this.keysDown.has('ArrowLeft') || this.keysDown.has(kb.p1Left) ? 1 : 0);
    const kz =
      (this.keysDown.has('ArrowDown') || this.keysDown.has(kb.p1Down) ? 1 : 0) -
      (this.keysDown.has('ArrowUp') || this.keysDown.has(kb.p1Up) ? 1 : 0);
    const vx = THREE.MathUtils.clamp(kx + pads[0].moveX, -1, 1);
    const vz = THREE.MathUtils.clamp(kz + pads[0].moveZ, -1, 1);
    this.activeDino.applyMove(inConcert ? 0 : vx, inConcert ? 0 : vz, dt);

    const companion = this.activeDino === this.dino1 ? this.dino2 : this.dino1;
    companion.applyMove(0, 0, dt);
    for (const dino of [lead, backing]) {
      dino.rig.root.position.y = stageHeight(dino.x, dino.z);
    }

    if (!inConcert && (this.consumeJustPressed('ShiftLeft') || this.consumeJustPressed('ShiftRight'))) {
      this.throwHat();
    }
    if (!inConcert && this.consumeJustPressed('Space')) {
      companion.triggerRoar();
      mw.danceEnergy = 1.0;
      audioSystem.playDinoVocalization(companion.dinoClass, `dino_${companion.id}`, true);
    }

    if (!inConcert && this.studioBeatEnabled && !audioSystem.isConcertPlaying()) {
      this.studioBeatTimer -= dt;
      if (this.studioBeatTimer <= 0) {
        this.studioBeatTimer += 30 / bpm;
        audioSystem.playGrooveStep(this.studioBeatStep, this.studioGroove);
        mw.pulseBeat(this.studioBeatStep);
        if (!this.songDemoPlaying && this.studioGroove.accents.includes(this.studioBeatStep)) {
          const pitch = this.studioBeatStep === 0 ? 48 : 55;
          audioSystem.playMusicalNote(pitch, DUET_PARTNER[instrument], 0.36);
          backing.cueRhythm(true, this.studioBeatStep % 2);
          mw.triggerNoteVisual(pitch, backing);
        }
        this.studioBeatStep = (this.studioBeatStep + 1) % 8;
      }
    }

    if (!inConcert && this.songDemoPlaying && playhead !== null) {
      // Demonstrate only the playable line, at the same times as the concert.
      const notes = this.songDemoChart;
      this.queueGuideNotes(playhead, instrument);
      const previous = this.songDemoIdx;
      while (this.songDemoIdx < notes.length && notes[this.songDemoIdx].time <= playhead) this.songDemoIdx++;
      if (previous !== this.songDemoIdx) {
        const note = notes[this.songDemoIdx - 1];
        const performer = note.lane < 2 ? lead : backing;
        performer.cueRhythm(true, note.lane);
        mw.triggerNoteVisual(note.midi, performer);
        this.hud.highlightMusicKey(note.midi);
      }
      if (!notes.length || playhead >= (this.songDemoEndSec || notes[notes.length - 1].endTime) + 0.8) {
        audioSystem.stopConcertTrack();
        this.songDemoPlaying = false;
        this.songDemoPausedAt = null;
        this.hud.setSongDemoPlaying(false);
      }
    }

    if (this.chefHat.inFlight) {
      this.chefHat.prepareCatch(dt);
    }
    this.physics.step(dt);

    mw.update(dt, this.totalTimeSec, this.activeDino.x, this.activeDino.z,
      (midi) => { if (!inConcert) this.triggerMusicNote(midi); }, pulse?.beat);

    const compEnergy =
      rhythm || this.studioBeatEnabled || this.songDemoPlaying
        ? Math.max(0.68, mw.danceEnergy)
        : mw.danceEnergy;
    const playerEnergy = inConcert ? Math.max(rhythm ? 0.68 : 0.28, mw.danceEnergy) : mw.danceEnergy * 0.65;
    const hatCdRatio = this.chefHat.getCooldownRatio();

    this.dino1.animate(
      dt,
      this.totalTimeSec,
      this.activeDino === this.dino1,
      hatCdRatio,
      this.activeDino === this.dino1 ? playerEnergy : compEnergy,
      mw.dancePhase,
      this.dino1 === lead ? instrument : DUET_PARTNER[instrument],
      rhythmFrame?.activeHoldLanes.find(lane => lane < 2),
    );
    this.dino2.animate(
      dt,
      this.totalTimeSec,
      this.activeDino === this.dino2,
      hatCdRatio,
      this.activeDino === this.dino2 ? playerEnergy : compEnergy,
      mw.dancePhase,
      this.dino2 === lead ? instrument : DUET_PARTNER[instrument],
      rhythmFrame?.activeHoldLanes.find(lane => lane >= 2),
    );
    this.chefHat.update(dt);

    // Smooth concert framing showing player, 3D piano floor, equalizer bars & dancing companion
    const smooth = response(6.3, dt);
    const goalX = THREE.MathUtils.lerp(MUSIC_WORLD_CENTER.x, this.activeDino.x, 0.35);
    const goalZ = THREE.MathUtils.lerp(-0.5, this.activeDino.z, 0.3);
    this.camTarget.x = THREE.MathUtils.lerp(this.camTarget.x, goalX, smooth);
    this.camTarget.y = THREE.MathUtils.lerp(this.camTarget.y, 1.4, smooth);
    this.camTarget.z = THREE.MathUtils.lerp(this.camTarget.z, goalZ, smooth);

    const presetOffset = this.framing;
    presetOffset.update(this.cameraMode, true, dt);
    this.applyCameraFov(presetOffset.fov);

    this.camZoom = THREE.MathUtils.lerp(this.camZoom, this.manualZoomOffset, smooth);
    this.camera.position.set(
      this.camTarget.x,
      Math.max(5.5, presetOffset.h + this.camZoom * 0.72),
      this.camTarget.z + Math.max(8.5, presetOffset.back + this.camZoom * 0.85),
    );
    if (inConcert) {
      const desktop = this.container.clientWidth >= 880 && this.camera.aspect >= 1.25;
      const compactLandscape = !desktop && this.container.clientHeight <= 480 && this.camera.aspect >= 1.25;
      // Frame the full podium in the portion left uncovered by the song panel.
      const sideBySide = desktop || compactLandscape;
      const panel = sideBySide ? this.rhythmStage!.panelFraction() : 0;
      const widthPerMeter = 2 * Math.tan(THREE.MathUtils.degToRad(21)) * this.camera.aspect;
      const distance = sideBySide
        ? Math.max(13.6, 11.8 / (widthPerMeter * (1 - panel)))
        : Math.max(13.2, 8.8 / this.camera.aspect);
      const horizontalOffset = sideBySide ? panel * widthPerMeter * distance / 2 + 0.7 : 0;
      const x = CONCERT_CENTER_X + horizontalOffset;
      this.applyCameraFov(42);
      this.camera.position.set(
        x,
        desktop ? 5.95 : 5.35,
        RHYTHM_STAGE_CENTER.z + distance,
      );
      this.camera.lookAt(
        x,
        desktop ? 2.35 : sideBySide ? 1.48 : -0.9 - (distance - 13.2) * 0.24,
        RHYTHM_STAGE_CENTER.z + (sideBySide ? 0 : 2.6),
      );
    } else {
      this.camera.lookAt(this.camTarget.x, this.camTarget.y, this.camTarget.z);
    }
    this.worldEnv.updateLightsTarget(this.camTarget.x, this.camTarget.z);
    this.applyCameraShake(dt);
    this.camera.updateMatrixWorld(true);
    this.worldEnv.updateAtmosphere(
      this.totalTimeSec,
      this.camera.position.x,
      this.camera.position.z,
    );
    this.syncHudAndProjections();
    this.updateDebugState();
  }

  private ensureRhythmStageCreated(): void {
    if (this.rhythmStage) return;
    this.rhythmPreviousPositions = [this.dino1, this.dino2].map(({ x, z, facingX, facingZ }) =>
      ({ x, z, facingX, facingZ }));
    for (const [index, performer] of [this.dino1, this.dino2].entries()) {
      const { x, z } = CONCERT_SPOTS[index];
      this.physics.teleportDino(performer.id, x, z);
      performer.setWorldPosition(x, z);
      performer.facePoint(x + (index === 0 ? 1 : -1), z + 1.5);
    }
    this.hud.setMeteorRhythmActive(true);
    this.rhythmStage = new RhythmStage(
      this.container,
      (lane) => this.strikeMeteor(lane),
      (lane) => this.releaseMeteor(lane),
      () => {
        if (this.meteorRhythm) this.startMeteorRhythm(this.meteorRhythm.song);
      },
      () => this.stopMeteorRhythm(true),
      METEOR_SONGS,
      (track) => this.startMeteorRhythm(track),
      () => this.returnToMeteorPicker(),
      () => this.hud.openControlsModal(),
      () => this.enterMenu(),
      getRhythmLaneLabels(this.keyBindings),
    );
  }

  private openMeteorRhythmPicker(): void {
    if (this.chefHat.inFlight) {
      this.hud.showAlertBanner('Esperá a que aterrice el sombrero', '#fde047');
      return;
    }
    audioSystem.unlock();
    audioSystem.stopConcertTrack();
    this.songDemoPlaying = false;
    this.songDemoPausedAt = null;
    this.hud.setSongDemoPlaying(false);
    this.keysDown.clear();
    this.keysJustPressed.clear();
    this.rhythmHeldLanes.clear();
    this.meteorRhythm = null;
    this.rhythmSuspendedAt = null;
    this.musicWorld?.setRhythmConcert(true, true);
    this.musicWorld?.setHoldCannonLanes([]);
    this.musicWorld?.syncRhythmMeteors([], 0, this.totalTimeSec);
    this.ensureRhythmStageCreated();
    this.rhythmStage?.showPicker(this.activeGuidedSong?.id ?? 'ost_taqueria_frenetica');
  }

  private returnToMeteorPicker(): void {
    const currentSongId =
      this.meteorRhythm?.song.id ?? this.activeGuidedSong?.id ?? 'ost_taqueria_frenetica';
    audioSystem.stopConcertTrack();
    this.rhythmHeldLanes.clear();
    this.meteorRhythm = null;
    this.rhythmSuspendedAt = null;
    this.musicWorld?.setHoldCannonLanes([]);
    this.musicWorld?.syncRhythmMeteors([], 0, this.totalTimeSec);
    this.musicWorld?.setRhythmConcert(true, true);
    this.rhythmStage?.showPicker(currentSongId);
  }

  private startMeteorRhythm(song: GuidedSong): void {
    if (this.chefHat.inFlight) {
      this.hud.showAlertBanner('Esperá a que aterrice el sombrero', '#fde047');
      return;
    }
    audioSystem.unlock();
    audioSystem.stopConcertTrack();
    audioSystem.setConcertPerformanceGain(1);
    this.songDemoPlaying = false;
    this.songDemoPausedAt = null;
    this.hud.setSongDemoPlaying(false);
    this.keysDown.clear();
    this.keysJustPressed.clear();
    this.rhythmHeldLanes.clear();
    this.rhythmStartMs = performance.now() + RHYTHM_INTRO * 1000;
    this.rhythmSuspendedAt = document.hidden ? performance.now() : null;
    this.rhythmLastBeat = -Infinity;
    this.rhythmFeedbackId = 0;
    this.rhythmCrowdCueId = 0;
    this.rhythmCrashEventId = 0;
    this.rhythmTrackStarted = false;
    this.rhythmOutcomeSfxPlayed = false;
    this.nextBackingStep = 0;
    this.nextBackingNote = 0;
    const segments = getSongAudioSegments(song);
    if (segments.length > 0) {
      audioSystem.prepareConcertPlaylist(segments);
    }
    this.meteorRhythm = new MeteorRhythm(song);
    this.musicWorld?.setRhythmConcert(true);
    this.musicWorld?.setShieldHealth(9, 9);
    this.ensureRhythmStageCreated();
    this.rhythmStage!.showGameplay(song);
    const initialFrame = this.meteorRhythm.frame();
    this.rhythmStage!.update(initialFrame);
    this.musicWorld?.syncRhythmMeteors(initialFrame.tiles, 0, this.totalTimeSec);
  }

  private stopMeteorRhythm(restoreFocus: boolean): void {
    audioSystem.stopConcertTrack();
    audioSystem.setConcertPerformanceGain(1);
    this.rhythmHeldLanes.clear();
    this.musicWorld?.setHoldCannonLanes([]);
    this.musicWorld?.syncRhythmMeteors([], 0, this.totalTimeSec);
    if (!this.rhythmStage) return;
    this.rhythmStage.dispose();
    this.rhythmStage = null;
    this.meteorRhythm = null;
    this.musicWorld?.setRhythmConcert(false);
    this.rhythmSuspendedAt = null;
    if (restoreFocus) {
      for (const [index, performer] of [this.dino1, this.dino2].entries()) {
        const previous = this.rhythmPreviousPositions[index];
        if (!previous) continue;
        this.physics.teleportDino(performer.id, previous.x, previous.z);
        performer.setWorldPosition(previous.x, previous.z);
        performer.facePoint(previous.x + previous.facingX, previous.z + previous.facingZ);
      }
    }
    this.rhythmPreviousPositions = [];
    this.hud.setMeteorRhythmActive(false, restoreFocus);
  }

  private rhythmTime(): number {
    const now = this.rhythmSuspendedAt ?? performance.now();
    const media = this.rhythmTrackStarted ? audioSystem.getConcertTrackTime() : null;
    if (media !== null) {
      // Keep the fallback aligned for the short tail after the last file ends.
      this.rhythmStartMs = now - media * 1000;
      return media;
    }
    return (now - this.rhythmStartMs) / 1000;
  }

  private updateMeteorRhythm(time = this.rhythmTime(), dt = 1 / 60) {
    const rhythm = this.meteorRhythm;
    if (!rhythm || this.rhythmSuspendedAt !== null) return;
    const segments = getSongAudioSegments(rhythm.song);
    if (segments.length && time >= 0 && !this.rhythmTrackStarted) {
      this.rhythmTrackStarted = true;
      audioSystem.startConcertPlaylist(segments);
      audioSystem.playConcertHit(0, rhythm.chart[0]?.time ?? 0);
      this.rhythmStartMs = performance.now();
      time = 0;
    }
    rhythm.advance(time);
    const frame = rhythm.frame();
    this.musicWorld?.syncRhythmMeteors(frame.tiles, dt, this.totalTimeSec);
    this.musicWorld?.setShieldHealth(frame.health, frame.maxHealth);
    audioSystem.setConcertPerformanceGain(frame.musicGainScale);

    const { beat } = songPulse(rhythm.song, time);
    const step = Math.floor(beat * 2);
    if (!frame.finished && step >= 0 && step !== this.rhythmLastBeat) {
      this.rhythmLastBeat = step;
      this.musicWorld?.pulseBeat(step % 8);
    }
    // Queue short original arrangements on Web Audio's clock. Skip stale beats
    // after a frame stall instead of replaying them in a burst.
    if (!segments.length && !frame.finished) {
      const backing = rhythm.song.accompaniment ?? [];
      while (this.nextBackingNote < backing.length && backing[this.nextBackingNote].atSec <= time + 0.12) {
        const note = backing[this.nextBackingNote++];
        if (note.atSec < time - 0.08) continue;
        audioSystem.playMusicalNote(note.midi, rhythm.song.instrument, 0.68,
          Math.max(0, note.atSec - time), undefined, note.beats * 52 / frame.activeBpm);
      }
      const eighth = 30 / frame.activeBpm;
      this.nextBackingStep = Math.max(this.nextBackingStep, step);
      while (this.nextBackingStep * eighth <= time + 0.12) {
        const tick = this.nextBackingStep++;
        const at = tick * eighth;
        const bass = tick % 4 === 0 ? rhythm.chart.find(note => note.time >= at - 0.001)?.midi : undefined;
        audioSystem.playGrooveStep(tick, undefined, Math.max(0, at - time), bass);
      }
    }
    this.musicWorld?.setHoldCannonLanes(frame.activeHoldLanes);

    // A crash can also emit miss feedback. Cut the sound once per mistake.
    const crashed = frame.crashEventId !== this.rhythmCrashEventId;
    if (crashed) {
      this.rhythmCrashEventId = frame.crashEventId;
      const severity = frame.lastCrashSeverity ?? (frame.defeated ? 'fatal' : 'impact');
      this.musicWorld?.triggerShieldImpact(frame.lastCrashLane ?? 2, severity);
      audioSystem.interruptConcert();
      this.shakeIntensity = Math.max(
        this.shakeIntensity,
        severity === 'fatal'
          ? 0.72
          : severity === 'break'
            ? 0.48
            : severity === 'graze'
              ? 0.12
              : 0.28,
      );
      this.dino1.cueRhythm(false, 0);
      this.dino2.cueRhythm(false, 4);
    }

    if (frame.feedbackId !== this.rhythmFeedbackId) {
      this.rhythmFeedbackId = frame.feedbackId;
      if (frame.feedback === 'miss') {
        if (!crashed) audioSystem.interruptConcert();
        this.dino1.cueRhythm(false, 0);
        this.dino2.cueRhythm(false, 4);
      }
    }

    if (frame.crowdCue && frame.crowdCueId !== this.rhythmCrowdCueId) {
      this.rhythmCrowdCueId = frame.crowdCueId;
      this.musicWorld?.reactCrowd(frame.crowdCue);
    }

    if (frame.finished && !this.rhythmOutcomeSfxPlayed) {
      this.rhythmOutcomeSfxPlayed = true;
      this.rhythmHeldLanes.clear();
      for (let i = 0; i < 5; i++) {
        this.rhythmStage?.setLanePressed(i, false);
      }
      this.musicWorld?.setHoldCannonLanes([]);
      if (frame.defeated) {
        audioSystem.stopConcertTrack();
        audioSystem.playDefeatExplosion();
      } else {
        audioSystem.setConcertPerformanceGain(1);
        audioSystem.playVictoryFanfare();
      }
    }

    this.rhythmStage?.update(frame);
    return frame;
  }

  private strikeMeteor(lane: number): void {
    const rhythm = this.meteorRhythm;
    if (!rhythm || this.paused || this.userPaused || this.rhythmSuspendedAt !== null) return;
    this.rhythmHeldLanes.add(lane);
    this.rhythmStage?.setLanePressed(lane, true);

    const time = this.rhythmTime();
    rhythm.advance(time);
    const hit = rhythm.strike(lane);
    if (hit) this.musicWorld?.fireDualCannon(lane, hit.perfect, hit.isHold, hit.meteorId);
    // Resolve an expired earlier note before opening the new one.
    this.updateMeteorRhythm(time);
    if (hit !== null) {
      const performer = lane < 2 ? this.dino1 : this.dino2;
      const delay = Math.max(0, hit.time - time);
      const next = rhythm.chart[hit.meteorId + 1];
      const length = Math.max(0.08, (next?.time ?? hit.time + 1) - Math.max(time, hit.time));
      audioSystem.playConcertHit(delay, length);
      if (getSongAudioSegments(rhythm.song).length === 0) {
        audioSystem.playMusicalNote(hit.midi, rhythm.song.instrument, 0.9, delay, undefined,
          Math.min(length, rhythm.song.notes[hit.meteorId].beats * 60 / rhythm.song.bpm) * 0.88);
      } else {
        audioSystem.playMusicalNote(
          hit.midi,
          rhythm.song.instrument,
          hit.perfect ? 0.50 : 0.38,
          delay,
          undefined,
          Math.max(0.14, Math.min(length, 0.55)) * 0.9,
        );
      }
      performer.cueRhythm(true, lane);
      this.musicWorld?.triggerNoteVisual(hit.midi, performer);
    }
  }

  private releaseMeteor(lane: number): void {
    this.rhythmHeldLanes.delete(lane);
    this.rhythmStage?.setLanePressed(lane, false);
    const rhythm = this.meteorRhythm;
    if (!rhythm || this.rhythmSuspendedAt !== null) return;
    const time = this.rhythmTime();
    rhythm.advance(time);
    rhythm.release(lane);
    this.updateMeteorRhythm(time);
  }

  private getBackingInstrumentMidi(midi: number, instrument: InstrumentId): number {
    if (instrument === 'GUITAR') {
      let m = midi;
      while (m < 42) m += 12;
      while (m > 81) m -= 12;
      return m;
    }
    if (instrument === 'MARIMBA') {
      let m = midi;
      while (m < 41) m += 12;
      return m;
    }
    return midi;
  }

  private queueGuideNotes(playhead: number, instrument: InstrumentId): void {
    // Prime a full second on the audio clock, including before the first render.
    const notes = this.songDemoChart;
    const song = this.activeGuidedSong;
    const backing = song?.pianoBacking;
    while (this.songDemoQueued < notes.length && notes[this.songDemoQueued].time <= playhead + 1) {
      const note = notes[this.songDemoQueued++];
      if (note.time < playhead - 0.1) continue;
      const rawNote = song?.notes[note.id];
      const gap = (notes[this.songDemoQueued]?.time ?? note.time + 0.8) - note.time;
      const length = rawNote?.playDurationSec ?? (note.holdDuration || Math.min(0.75, gap * 0.87));
      const velocity = (rawNote?.velocity ?? 0.90) * 0.72;
      const delay = Math.max(0, note.time - playhead);
      audioSystem.playMusicalNote(note.midi, instrument, velocity, delay, undefined, length);
      if (!backing) {
        const bassMidi = rawNote?.bassMidi;
        if (
          bassMidi !== undefined &&
          (bassMidi !== this.lastDemoBassMidi || note.time - this.lastDemoBassAt >= 0.45)
        ) {
          this.lastDemoBassMidi = bassMidi;
          this.lastDemoBassAt = note.time;
          audioSystem.playMusicalNote(
            this.getBackingInstrumentMidi(bassMidi, instrument),
            instrument,
            0.44,
            delay,
            undefined,
            Math.max(0.32, Math.min(0.95, gap * 0.95)),
          );
        }
      }
    }
    if (backing) {
      while (
        this.songDemoBackingQueued < backing.length &&
        backing[this.songDemoBackingQueued].atSec <= playhead + 1
      ) {
        const b = backing[this.songDemoBackingQueued++];
        if (b.atSec < playhead - 0.1) continue;
        const delay = Math.max(0, b.atSec - playhead);
        audioSystem.playMusicalNote(
          this.getBackingInstrumentMidi(b.midi, instrument),
          instrument,
          b.velocity * 0.72,
          delay,
          undefined,
          b.durationSec,
        );
      }
    }
  }

  private triggerMusicNote(
    midi: number,
    spec?: PianoKeySpec,
    instrumentOverride?: InstrumentId,
    token?: string,
  ): void {
    const performer = this.activeDino;
    if (this.songDemoPlaying || this.songDemoPausedAt !== null) {
      audioSystem.stopConcertTrack();
      this.songDemoPlaying = false;
      this.songDemoPausedAt = null;
      this.hud.setSongDemoPlaying(false);
    }
    const lane = midi % 2;
    const inst = instrumentOverride ?? this.hud.getMusicInstrument();
    audioSystem.playMusicalNote(midi, inst, 0.90, 0, token, token ? undefined : 0.48);
    this.hud.highlightMusicKey(midi, spec, token);
    performer.cueRhythm(true, lane);
    this.musicWorld?.triggerNoteVisual(midi, performer);

    if (this.activeGuidedSong) {
      const matchedIdx = Math.max(
        0,
        Math.min(this.activeGuidedSong.notes.length - 1, this.guidedNoteIdx),
      );
      const outcome = evaluateGuidedStep(
        this.activeGuidedSong,
        this.guidedNoteIdx,
        midi,
      );
      if (outcome.matched) {
        const matchedNote = this.activeGuidedSong.notes[matchedIdx];
        if (matchedNote?.harmonyMidis?.length) {
          matchedNote.harmonyMidis.forEach((hMidi, hIdx) => {
            const vel = hIdx === 0 ? 0.36 : 0.25;
            const dur = hIdx === 0 ? 0.58 : 0.42;
            audioSystem.playMusicalNote(
              this.getBackingInstrumentMidi(hMidi, inst),
              inst,
              vel,
              hIdx * 0.014,
              undefined,
              dur,
            );
          });
        } else if (
          matchedNote?.bassMidi !== undefined &&
          (matchedIdx === 0 ||
            matchedNote.bassMidi !== this.activeGuidedSong.notes[matchedIdx - 1]?.bassMidi ||
            matchedIdx % 2 === 0)
        ) {
          audioSystem.playMusicalNote(
            this.getBackingInstrumentMidi(matchedNote.bassMidi, inst),
            inst,
            0.36,
            0,
            undefined,
            0.55,
          );
        }
        this.guidedNoteIdx = outcome.nextIndex;
        if (outcome.completed) {
          const companion = this.activeDino === this.dino1 ? this.dino2 : this.dino1;
          companion.triggerRoar();
          this.hud.showAlertBanner(
            `¡COMPLETASTE "${this.activeGuidedSong.title}"!`,
            '#fde047',
          );
        }
        this.syncGuidedPrompt();
      }
    }
  }

  private syncGuidedPrompt(): void {
    if (!this.activeGuidedSong) {
      this.hud.setMusicGuideState(null, null);
      return;
    }
    const targetMidi = this.activeGuidedSong.notes[this.guidedNoteIdx]?.midi ?? null;
    if (targetMidi === null) {
      this.hud.setMusicGuideState(null, null);
      return;
    }
    const keySpec = buildChromaticKeyboard(4).find((k) => k.midi === targetMidi);
    const label = keySpec
      ? `Toca: [${keySpec.keyHint}] ${keySpec.spanishName} (${this.guidedNoteIdx + 1}/${this.activeGuidedSong.notes.length})`
      : `Paso ${this.guidedNoteIdx + 1}/${this.activeGuidedSong.notes.length}`;
    this.hud.setMusicGuideState(targetMidi, label);
  }

  private applyCameraShake(dt: number): void {
    if (this.shakeIntensity <= 0.002) {
      this.shakeIntensity = 0;
      return;
    }
    this.shakeOffset.set(
      tremor(this.totalTimeSec, 0) * this.shakeIntensity,
      tremor(this.totalTimeSec, 1.7) * this.shakeIntensity,
      0,
    );
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 1.4);
  }

  private projectWorldPoint(wx: number, wy: number, wz: number): {
    sx: number;
    sy: number;
    visible: boolean;
  } {
    const w = this.container.clientWidth || 1280;
    const h = this.container.clientHeight || 720;
    this.projVec.set(wx, wy, wz).project(this.camera);
    const visible =
      this.projVec.z >= -1 &&
      this.projVec.z <= 1 &&
      this.projVec.x >= -1.05 &&
      this.projVec.x <= 1.05 &&
      this.projVec.y >= -1.05 &&
      this.projVec.y <= 1.05;
    return {
      sx: (this.projVec.x * 0.5 + 0.5) * w,
      sy: (-this.projVec.y * 0.5 + 0.5) * h,
      visible,
    };
  }

  private spawnWorldFloatingText(
    wx: number,
    wy: number,
    wz: number,
    text: string,
    color: string,
  ): void {
    const p = this.projectWorldPoint(wx, wy, wz);
    this.hud.spawnProjectedFloatingText(p.sx, p.sy, text, color);
  }

  private syncHudSnapshot(
    w: number, h: number, isOverworld: boolean,
    cryoMarkers: ReturnType<KitchenManager3D['getCryoMarkerPositions']>,
    alerts: HudSnapshot['alerts'],
  ): void {
    const nowMs = performance.now();
    const roundedLaser = Math.round(this.kitchen.laserCharge);
    if (roundedLaser === this.lastLaserSent && this.kitchen.tacosDelivered === this.lastTacosSent &&
        nowMs - this.lastHudSyncMs < 100) return;
    this.lastHudSyncMs = nowMs;
    this.lastLaserSent = roundedLaser;
    this.lastTacosSent = this.kitchen.tacosDelivered;
    const hatCd = this.chefHat.cooldownRemaining;

    const toDinoHud = (d: DinoController3D): DinoHudSnapshot => ({
      id: d.id,
      dinoClass: d.dinoClass,
      hasHat: d.hasHat,
      isDinobot: this.mode === '1P' && !d.hasHat,
      dinobotState: d.dinobotState,
      carriedItem: d.carriedItem,
      abilityCooldownRemaining: d.abilityCooldownRemaining,
      abilityCooldownTotal: d.abilityCooldownTotal,
      hatCooldownRemaining: d.hasHat ? hatCd : 0,
      hatCooldownTotal: GAME_CONFIG.timers.hatCooldownSeconds,
    });

    const conqueredMap = this.realmManager.getConqueredMap();
    const holdingCryo = [this.dino1, this.dino2].some(
      (d) => d.carriedItem?.type === 'CRYO_S3_CUBE',
    );
    const compassTargets = isOverworld
      ? holdingCryo
        ? [{ x: 0, z: 0, label: '¡ENFRIAR LÁSER!', color: '#67e8f9' }]
        : this.kitchen.isCriticalOverheat && cryoMarkers.length > 0
          ? cryoMarkers.map((m) => ({
              x: m.wx,
              z: m.wz,
              label: 'Bucket S3?',
              color: '#67e8f9',
            }))
          : [
              ...this.realmManager.portals
                .filter((p) => !conqueredMap[p.realm])
                .map((p) => ({
                  x: p.wx,
                  z: p.wz,
                  label:
                    p.realm === 'MAGMA_SANCTUARY'
                      ? 'Portal Magma'
                      : p.realm === 'SUN_TEMPLE'
                        ? 'Portal Sol'
                        : 'Portal Cristales',
                  color:
                    p.realm === 'MAGMA_SANCTUARY'
                      ? '#fdba74'
                      : p.realm === 'SUN_TEMPLE'
                        ? '#fef08a'
                        : '#67e8f9',
                })),
              ...this.exterior.relics
                .filter((r) => !r.collected)
                .map((r) => ({
                  x: r.wx,
                  z: r.wz,
                  label: 'Reliquia',
                  color: '#facc15',
                })),
            ]
      : [];
    const compass = computeNearestObjectiveCompass(
      this.activeDino.x,
      this.activeDino.z,
      compassTargets,
    );

    const snapshot: HudSnapshot = {
      mode: this.mode,
      playStyle: this.playStyle,
      difficulty: this.difficulty,
      activeRealm: this.realmManager.activeRealm,
      cameraMode: this.cameraMode,
      relicsCollected: this.exterior.relicsCollected,
      relicsTotal: this.exterior.totalRelics,
      worldsConquered: this.realmManager.getConqueredCount(),
      worldsTotal: 3,
      laserCharge: this.kitchen.laserCharge,
      spicyHeatLevel: this.kitchen.spicyHeatLevel,
      isCriticalOverheat: this.kitchen.isCriticalOverheat,
      meltdownRemaining: this.kitchen.meltdownRemaining,
      timeRemaining: this.timeRemaining,
      tacosDelivered: this.kitchen.tacosDelivered,
      comboStreak: this.comboState.streak,
      comboTimerRatio:
        this.comboState.streak > 0
          ? this.comboState.timerRemaining / COMBO_WINDOW_SECONDS
          : 0,
      specialOrder: isOverworld
        ? {
            label: this.specialOrder.label,
            requiredType: this.specialOrder.requiredType,
            timeRemaining: this.specialOrder.timeRemaining,
            totalDuration: this.specialOrder.totalDuration,
            bonusCharge: this.specialOrder.bonusCharge,
          }
        : null,
      nearestAssembly: isOverworld
        ? this.kitchen.getNearestAssemblySlots(this.activeDino.x, this.activeDino.z)
        : null,
      compass,
      gamepadConnected: this.gamepadConnected,
      meatStock: this.kitchen.getMeatStock(),
      meatMax: GAME_CONFIG.stocks.meatMax,
      chiliStock: this.kitchen.getChiliStock(),
      chiliMax: GAME_CONFIG.stocks.chiliMax,
      activeFires: this.hazards.getActiveFireCount(),
      miniDinoRemaining: this.exterior.getMaxMiniDinoRemaining(),
      muted: audioSystem.isMuted(),
      dinos: [toDinoHud(this.dino1), toDinoHud(this.dino2)],
      alerts,
      minimapData: {
        realm: this.realmManager.activeRealm,
        dinos: [
          { x: this.dino1.x, z: this.dino1.z, id: 1, hasHat: this.dino1.hasHat },
          { x: this.dino2.x, z: this.dino2.z, id: 2, hasHat: this.dino2.hasHat },
        ],
        portals: this.realmManager.portals.map((p) => ({
          x: p.wx,
          z: p.wz,
          color:
            p.realm === 'MAGMA_SANCTUARY'
              ? '#f97316'
              : p.realm === 'SUN_TEMPLE'
                ? '#facc15'
                : '#22d3ee',
          conquered: conqueredMap[p.realm],
        })),
        relics: this.exterior.relics
          .filter((r) => !r.collected)
          .map((r) => ({ x: r.wx, z: r.wz })),
        fires: this.hazards.getFirePositions(),
        cryoMarkers: cryoMarkers.map((m) => ({ x: m.wx, z: m.wz })),
        realmObjectives: this.realmManager.getRealmObjectives(),
      },
      cameraView: { x: 0, y: 0, width: w, height: h },
    };

    this.hud.updateHud(snapshot, this.smoothedFps);
  }

  private syncHudAndProjections(): void {
    const w = this.container.clientWidth || 1280;
    const h = this.container.clientHeight || 720;
    const isOverworld = this.realmManager.activeRealm === 'OVERWORLD';
    const cryoMarkers = isOverworld ? this.kitchen.getCryoMarkerPositions() : [];
    const alerts = isOverworld ? [...this.hazards.getAlerts()] : [];
    for (const m of cryoMarkers) {
      alerts.push({ id: m.id, kind: 'CRYO', worldX: m.wx, worldY: m.wz, label: 'BUCKET S3?' });
    }
    this.syncHudSnapshot(w, h, isOverworld, cryoMarkers, alerts);

    const dinoTags: ProjectedLabel[] = [this.dino1, this.dino2].map((d) => {
      const isBot = this.mode === '1P' && !d.hasHat && isOverworld;
      const progress = d.isChanneling
        ? d.channelProgress
        : isBot && d.dinobotState === 'HARVESTING'
          ? Math.min(1, d.dinobotHarvestTimer / GAME_CONFIG.timers.dinobotHarvestSeconds)
          : undefined;
      return {
        id: `dino_${d.id}`,
        wx: d.x,
        wy: 2.35,
        wz: d.z,
        text: this.mode === '1P' ? (d.hasHat ? 'TÚ' : isOverworld ? 'DINOBOT' : 'COMPAÑERO') : `J${d.id}`,
        color: d.hasHat ? '#facc15' : '#94a3b8',
        progress,
        progressColor: isBot ? '#38bdf8' : '#4ade80',
      };
    });

    let allLabels: ProjectedLabel[];
    if (isOverworld) {
      const threatenedIds = this.hazards.getThreatenedTargetIds();
      const raw = [
        ...this.kitchen.getProjectedLabels(),
        ...this.exterior.getProjectedLabels(),
        ...this.hazards.getProjectedLabels(),
        ...this.realmManager.getProjectedLabels(),
      ]
        .map((lbl) =>
          threatenedIds.has(lbl.id) ? { ...lbl, isThreatened: true } : lbl,
        )
        .filter((lbl) => {
          if (
            lbl.progress !== undefined ||
            lbl.isThreatened ||
            lbl.isGoldReady ||
            lbl.isCryoMarker
          ) {
            return true;
          }
          const maxRange = lbl.id.startsWith('portal_') ? 28 : 14.5;
          const d1 = Math.hypot(lbl.wx - this.dino1.x, lbl.wz - this.dino1.z);
          const d2 = Math.hypot(lbl.wx - this.dino2.x, lbl.wz - this.dino2.z);
          return Math.min(d1, d2) <= maxRange;
        });
      const rawIds = new Set(raw.map((l) => l.id));
      const groundThreats = this.hazards
        .getThreatProjectedLabels()
        .filter((t) => !rawIds.has(t.id.replace(/^threat_/, '')));
      allLabels = [...raw, ...groundThreats, ...dinoTags];
    } else {
      allLabels = [...this.realmManager.getProjectedLabels(), ...dinoTags];
    }

    const projectedLabels = allLabels.map((lbl) => {
      const p = this.projectWorldPoint(lbl.wx, lbl.wy, lbl.wz);
      return { ...lbl, ...p };
    });
    this.hud.updateProjectedLabels(projectedLabels, w, h);

    const projectedAlerts = alerts.map((a) => {
      const p = this.projectWorldPoint(a.worldX, 1.4, a.worldY);
      const inView = p.visible && p.sx >= 40 && p.sx <= w - 40 && p.sy >= 75 && p.sy <= h - 95;
      return { ...a, sx: p.sx, sy: p.sy, inView };
    });
    this.hud.updateOffscreenArrows(projectedAlerts, w, h);
  }

  private updateDebugState(): void {
    const b = this.exterior.getBoulderPosition();
    const dbg = {
      fps: Math.round(this.smoothedFps),
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      state: this.appState,
      mode: this.mode,
      playStyle: this.playStyle,
      activeRealm: this.realmManager.activeRealm,
      cameraMode: this.cameraMode,
      hatPhase: this.chefHat.getPhase(),
      relicsCollected: this.exterior.relicsCollected,
      worldsConquered: this.realmManager.getConqueredCount(),
      activeFires: this.hazards.getActiveFireCount(),
      laserCharge: this.kitchen.laserCharge,
      timeRemaining: Number(this.timeRemaining.toFixed(1)),
      physicsBodies: this.physics.getBodyCount(),
      dino1: {
        x: Number(this.dino1.x.toFixed(2)),
        z: Number(this.dino1.z.toFixed(2)),
        class: this.dino1.dinoClass,
        hasHat: this.dino1.hasHat,
      },
      dino2: {
        x: Number(this.dino2.x.toFixed(2)),
        z: Number(this.dino2.z.toFixed(2)),
        class: this.dino2.dinoClass,
        hasHat: this.dino2.hasHat,
      },
      boulder: {
        x: Number(b.x.toFixed(2)),
        z: Number(b.z.toFixed(2)),
      },
      cutscenePhase:
        this.appState === 'END' && this.cutsceneVictory && this.victoryCutscene
          ? evaluateVictoryCutscene(this.cutsceneTimer).phase
          : undefined,
      tacoRainCount: this.victoryCutscene?.getActiveTacoCount(),
    };
    window.__REX_DEBUG__ = dbg;
    window.__REX_SET_PAUSED__ = this.setPausedHook;
    if (import.meta.env.DEV) {
      window.__REX_DEV_TRIGGER_VICTORY__ = () => {
        if (this.appState === 'PLAYING') {
          this.kitchen.addBonusLaserCharge(100);
          this.finishMatch(true);
        }
      };
    }
    const nowMs = performance.now();
    if (
      this.appState === this.lastTelemetryState &&
      nowMs - this.lastTelemetryMs < 250
    ) {
      return;
    }
    this.lastTelemetryMs = nowMs;
    this.lastTelemetryState = this.appState;
    this.hud.updateTelemetry({
      fps: dbg.fps,
      'draw-calls': dbg.drawCalls,
      triangles: dbg.triangles,
      state: dbg.state,
      mode: dbg.mode,
      'play-style': dbg.playStyle,
      'active-realm': dbg.activeRealm,
      'camera-mode': dbg.cameraMode,
      'hat-phase': dbg.hatPhase,
      'relics-collected': dbg.relicsCollected,
      'worlds-conquered': dbg.worldsConquered,
      'active-fires': dbg.activeFires,
      'laser-charge': dbg.laserCharge,
      'physics-bodies': dbg.physicsBodies,
      'dino1-x': dbg.dino1.x,
      'dino1-z': dbg.dino1.z,
      'dino1-hat': dbg.dino1.hasHat,
      'dino2-x': dbg.dino2.x,
      'dino2-z': dbg.dino2.z,
      'dino2-hat': dbg.dino2.hasHat,
      'boulder-x': dbg.boulder.x,
      'boulder-z': dbg.boulder.z,
    });
  }

  private nextAmbientVocalDelay(): number {
    const { ambientIntervalMinSeconds, ambientIntervalMaxSeconds } =
      GAME_CONFIG.audio.dinoVocalizations;
    return (
      ambientIntervalMinSeconds +
      Math.random() * (ambientIntervalMaxSeconds - ambientIntervalMinSeconds)
    );
  }

  private consumeJustPressed(code: string): boolean {
    if (this.keysJustPressed.has(code)) {
      this.keysJustPressed.delete(code);
      return true;
    }
    return false;
  }

  private bindInputEvents(): void {
    window.addEventListener('pointerdown', () => {
      if (this.appState === 'MENU') audioSystem.unlock();
    });

    window.addEventListener('keydown', (ev) => {
      if (this.appState === 'MENU') audioSystem.unlock();
      if (this.hud.isTypingInInput()) return;
      const muteKey = this.keyBindings.mute;
      if (this.rhythmStage) {
        if (ev.target instanceof HTMLSelectElement && ev.code !== 'Escape') return;
        if (this.meteorRhythm) {
          const lane = getRhythmLaneKeys(this.keyBindings).findIndex((key) => key === ev.code);
          if (lane >= 0 || ev.code === 'Escape' || ev.code === muteKey) {
            ev.preventDefault();
            if (ev.repeat) return;
            if (lane >= 0) this.strikeMeteor(lane);
            else if (ev.code === 'Escape') this.stopMeteorRhythm(true);
            else audioSystem.toggleMute();
          }
        } else if (ev.code === 'Escape' || ev.code === muteKey) {
          ev.preventDefault();
          if (ev.repeat) return;
          if (ev.code === 'Escape') this.stopMeteorRhythm(true);
          else audioSystem.toggleMute();
        }
        return;
      }
      if (import.meta.env.DEV && ev.code === 'F9') {
        window.__REX_DEV_TRIGGER_VICTORY__?.();
        return;
      }
      if (
        this.appState === 'PLAYING' &&
        this.playStyle === 'MUSIC_WORLD' &&
        !this.userPaused &&
        !this.paused
      ) {
        const pianoKey = findKeyByCode(
          buildChromaticKeyboard(this.hud.getMusicOctave()),
          ev.code,
        );
        if (pianoKey) {
          // A black key such as D must not also walk onto a second piano key.
          ev.preventDefault();
          if (!ev.repeat) this.triggerMusicNote(pianoKey.midi, pianoKey, undefined, ev.code);
          return;
        }
      }
      if (!this.keysDown.has(ev.code)) {
        this.keysJustPressed.add(ev.code);
      }
      this.keysDown.add(ev.code);
      if (
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(
          ev.code,
        ) &&
        this.appState === 'PLAYING'
      ) {
        ev.preventDefault();
      }
    });

    window.addEventListener('keyup', (ev) => {
      if (this.playStyle === 'MUSIC_WORLD') this.hud.releaseMusicKey(ev.code);
      this.keysDown.delete(ev.code);
      if (this.hud.isTypingInInput()) return;
      if (this.meteorRhythm) {
        const lane = getRhythmLaneKeys(this.keyBindings).findIndex((key) => key === ev.code);
        if (lane >= 0) this.releaseMeteor(lane);
      }
    });

    window.addEventListener('blur', () => {
      if (this.playStyle === 'MUSIC_WORLD' && !this.rhythmStage && !this.songDemoPlaying) {
        audioSystem.stopConcertTrack();
      }
      this.keysDown.clear();
      this.keysJustPressed.clear();
      if (this.meteorRhythm) {
        for (const lane of Array.from(this.rhythmHeldLanes)) {
          this.releaseMeteor(lane);
        }
      }
    });

    document.addEventListener('visibilitychange', this.syncRhythmVisibility);

    this.renderer.domElement.addEventListener(
      'wheel',
      (ev) => {
        if (this.appState !== 'PLAYING') return;
        this.manualZoomOffset = THREE.MathUtils.clamp(
          this.manualZoomOffset + Math.sign(ev.deltaY) * 0.9,
          -2.5,
          5.0,
        );
      },
      { passive: true },
    );

    window.addEventListener('resize', () => {
      const w = this.container.clientWidth || 1280;
      const h = this.container.clientHeight || 720;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      this.composer?.setSize(w, h);
    });

    window.addEventListener(
      'pagehide',
      () => {
        this.dispose();
      },
      { once: true },
    );
  }

  private readonly syncRhythmVisibility = (): void => {
    if (!this.meteorRhythm) return;
    const now = performance.now();
    if (document.hidden || this.paused) {
      this.rhythmSuspendedAt ??= now;
      audioSystem.pauseConcertTrack();
    } else if (this.rhythmSuspendedAt !== null) {
      this.rhythmStartMs += now - this.rhythmSuspendedAt;
      this.rhythmSuspendedAt = null;
      audioSystem.resumeConcertTrack();
    }
  };

  private disposeSessionEntities(): void {
    this.stopMeteorRhythm(false);
    this.victoryCutscene?.dispose();
    this.victoryCutscene = null;
    this.pendingEndPayload = null;
    this.musicWorld?.dispose();
    this.musicWorld = null;
    this.chefHat?.dispose();
    if (this.physics) {
      this.physics.dispose();
    }
    if (this.worldEnv) {
      this.worldEnv.dispose();
    }
  }

  dispose(): void {
    document.removeEventListener('visibilitychange', this.syncRhythmVisibility);
    audioSystem.stopExtinctionAlarm();
    if (this.rafId) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    this.disposeSessionEntities();
    this.particles.dispose();
    this.assets.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
  }
}
