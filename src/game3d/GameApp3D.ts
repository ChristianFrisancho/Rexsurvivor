import * as THREE from 'three';
import { GAME_CONFIG, getDinoSpanishLabel } from '../config/gameConfig';
import {
  computeNavigationTarget,
  decideDinobotAction,
} from '../domain/dinobotBrain';
import { getNextDinoClass } from '../domain/puzzleLogic';
import {
  logicalToWorld,
  WORLD_UNITS_PER_METER,
  worldToLogical,
} from '../domain/worldCoordinates';
import { AssetRegistry } from '../engine3d/AssetRegistry';
import { MeshFactory } from '../engine3d/MeshFactory';
import { ParticlePool } from '../engine3d/ParticlePool';
import { PhysicsWorld } from '../engine3d/PhysicsWorld';
import {
  WorldBuilder,
  type WorldEnvironmentHandles,
} from '../engine3d/WorldBuilder';
import { audioSystem } from '../systems/AudioSystem';
import { HudOverlay } from '../ui/HudOverlay';
import type {
  DinoHudSnapshot,
  GameEndPayload,
  GameMode,
  HudSnapshot,
} from '../types/gameTypes';
import { ChefHat3D, DinoController3D } from './DinoController3D';
import { ExteriorManager3D } from './ExteriorManager3D';
import { HazardsManager3D } from './HazardsManager3D';
import { KitchenManager3D, type ProjectedLabel } from './KitchenManager3D';

type AppState = 'MENU' | 'PLAYING' | 'END';

declare global {
  interface Window {
    __REX_DEBUG__?: {
      fps: number;
      drawCalls: number;
      triangles: number;
      state: AppState;
      mode: GameMode;
      laserCharge: number;
      timeRemaining: number;
      physicsBodies: number;
      dino1: { x: number; z: number; class: string; hasHat: boolean };
      dino2: { x: number; z: number; class: string; hasHat: boolean };
      boulder: { x: number; z: number };
    };
    __REX_SET_PAUSED__?: (paused: boolean) => void;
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
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly assets: AssetRegistry;
  private readonly factory: MeshFactory;
  private readonly particles: ParticlePool;
  private readonly hud: HudOverlay;

  private physics!: PhysicsWorld;
  private worldEnv!: WorldEnvironmentHandles;
  private kitchen!: KitchenManager3D;
  private hazards!: HazardsManager3D;
  private exterior!: ExteriorManager3D;
  private dino1!: DinoController3D;
  private dino2!: DinoController3D;
  private activeDino!: DinoController3D;
  private chefHat!: ChefHat3D;
  private secondHatMesh?: THREE.Group;

  private meteorMesh!: THREE.Group;
  private laserBeamMesh?: THREE.Mesh;

  private appState: AppState = 'MENU';
  private mode: GameMode = '1P';
  private timeRemaining: number = GAME_CONFIG.timers.meteorSeconds;
  private shakeIntensity = 0;
  private cutsceneVictory = false;
  private cutsceneTimer = 0;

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
  private lastHudSyncMs = 0;
  private lastTelemetryMs = 0;
  private lastTelemetryState: AppState | '' = '';
  private lastLaserSent = -1;
  private lastTacosSent = -1;
  private lastShadowUpdateMs = 0;
  private readonly camTarget = new THREE.Vector3(0, 0.9, 0);
  private camZoom = 0;
  private readonly setPausedHook = (paused: boolean): void => {
    this.paused = paused;
  };

  private constructor(container: HTMLElement) {
    this.container = container;
    this.isSoftwareRenderer = detectSoftwareWebGL();
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareRenderer,
      powerPreference: 'high-performance',
    });

    const maxDpr = this.isSoftwareRenderer
      ? 0.7
      : Math.min(window.devicePixelRatio || 1, 1.75);
    this.renderer.setPixelRatio(maxDpr);
    this.renderer.setSize(container.clientWidth || 1280, container.clientHeight || 720);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = this.isSoftwareRenderer
      ? THREE.BasicShadowMap
      : THREE.PCFShadowMap;
    if (this.isSoftwareRenderer) {
      this.renderer.shadowMap.autoUpdate = false;
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      46,
      (container.clientWidth || 1280) / (container.clientHeight || 720),
      0.5,
      180,
    );

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.assets = new AssetRegistry(Math.min(8, maxAniso));
    this.factory = new MeshFactory(this.assets);
    this.particles = new ParticlePool(this.scene, 480);

    this.hud = new HudOverlay(container, {
      onStartGame: (mode) => this.startMatch(mode),
      onReturnMenu: () => this.enterMenu(),
      onToggleMute: () => {
        audioSystem.toggleMute();
      },
    });

    this.bindInputEvents();
  }

  static async create(container: HTMLElement): Promise<GameApp3D> {
    const app = new GameApp3D(container);
    await app.rebuildWorld('1P');
    app.appState = 'MENU';
    app.hud.showMenu();
    app.loop(performance.now());
    return app;
  }

  private async rebuildWorld(mode: GameMode): Promise<void> {
    this.isRebuilding = true;
    try {
      const nextPhysics = await PhysicsWorld.create();
      this.swapWorld(mode, nextPhysics);
    } finally {
      this.isRebuilding = false;
    }
  }

  private rebuildWorldSync(mode: GameMode): void {
    this.isRebuilding = true;
    try {
      const nextPhysics = PhysicsWorld.createSync();
      this.swapWorld(mode, nextPhysics);
    } finally {
      this.isRebuilding = false;
    }
  }

  private swapWorld(mode: GameMode, nextPhysics: PhysicsWorld): void {
    this.disposeSessionEntities();
    this.mode = mode;
    this.timeRemaining = GAME_CONFIG.timers.meteorSeconds;
    this.shakeIntensity = 0;
    this.channelMap.clear();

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
    );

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
      },
      this.worldEnv.overworldGroup,
    );

    this.exterior = new ExteriorManager3D(
      this.scene,
      this.factory,
      this.physics,
      this.particles,
      this.worldEnv.overworldGroup,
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
    this.meteorMesh.position.set(0, 26, -16);
    this.scene.add(this.meteorMesh);

    this.laserBeamMesh = undefined;
    if (this.isSoftwareRenderer) {
      this.renderer.shadowMap.needsUpdate = true;
      this.lastShadowUpdateMs = performance.now();
    }
  }

  private startMatch(mode: GameMode): void {
    this.rebuildWorldSync(mode);
    this.appState = 'PLAYING';
    this.hud.showPlaying();
    this.camTarget.set(0, 0.9, 0);
    this.camZoom = 0;
    this.camera.position.set(0, 16.0, 14.2);
    this.camera.lookAt(0, 0.9, 0);
    this.camera.updateMatrixWorld(true);
  }

  private enterMenu(): void {
    this.rebuildWorldSync('1P');
    this.appState = 'MENU';
    this.hud.showMenu();
  }

  private finishMatch(victory: boolean): void {
    if (this.appState !== 'PLAYING') return;
    this.appState = 'END';
    this.cutsceneVictory = victory;
    this.cutsceneTimer = 0;

    if (victory) {
      audioSystem.playLaserBlast();
      const beamGeo = new THREE.CylinderGeometry(0.45, 0.72, 34, 16);
      const beamMat = new THREE.MeshBasicMaterial({
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0.92,
      });
      this.laserBeamMesh = new THREE.Mesh(beamGeo, beamMat);
      this.laserBeamMesh.position.set(0, 17, 0);
      this.scene.add(this.laserBeamMesh);

      this.meteorMesh.position.set(0, 22, 0);
      this.particles.emitBurst(0, 22, 0, 0xfacc15, 70, 14, -5, 1.4, 2.5);
      this.particles.emitBurst(0, 22, 0, 0x38bdf8, 50, 12, -3, 1.3, 2.2);
      this.meteorMesh.visible = false;
      this.shakeIntensity = 0.5;
    } else {
      audioSystem.playDefeatExplosion();
      this.meteorMesh.position.set(0, 16, -6);
      this.shakeIntensity = 0.7;
    }

    const payload: GameEndPayload = {
      victory,
      timeRemaining: this.timeRemaining,
      tacosDelivered: this.kitchen.tacosDelivered,
      mode: this.mode,
      laserCharge: this.kitchen.laserCharge,
    };
    this.hud.showEnd(payload);
  }

  private loop = (nowMs: number): void => {
    this.rafId = window.requestAnimationFrame(this.loop);
    if (this.isRebuilding) {
      return;
    }
    if (this.paused) {
      this.lastTimeMs = nowMs;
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

    this.updateFrame(dt);
    this.renderer.render(this.scene, this.camera);
    this.keysJustPressed.clear();
  };

  private updateFrame(dt: number): void {
    this.particles.update(dt);
    this.meteorMesh.rotation.y += dt * 0.45;
    this.meteorMesh.rotation.x += dt * 0.2;

    if (this.appState === 'MENU') {
      const orbitAngle = this.totalTimeSec * 0.18;
      const rightX = Math.cos(orbitAngle);
      const rightZ = -Math.sin(orbitAngle);
      this.camera.position.set(
        Math.sin(orbitAngle) * 15.0,
        9.5,
        Math.cos(orbitAngle) * 15.0,
      );
      this.camera.lookAt(-rightX * 3.8, 1.3, -rightZ * 3.8);
      this.dino1.animate(dt, this.totalTimeSec, true);
      this.dino2.animate(dt, this.totalTimeSec, false);
      this.kitchen.update(dt, this.totalTimeSec, []);
      this.worldEnv.updateLightsTarget(0, 0);
      this.updateDebugState();
      return;
    }

    if (this.appState === 'END') {
      this.cutsceneTimer += dt;
      if (this.cutsceneVictory) {
        this.camera.position.lerp(new THREE.Vector3(0, 11, 24), dt * 2.5);
        this.camera.lookAt(0, 12, 0);
        if (this.laserBeamMesh) {
          const fade = Math.max(0, 1 - this.cutsceneTimer * 0.75);
          (this.laserBeamMesh.material as THREE.MeshBasicMaterial).opacity = fade;
          if (fade <= 0.01) {
            this.laserBeamMesh.visible = false;
          }
        }
      } else {
        if (this.cutsceneTimer < 0.75) {
          const t = this.cutsceneTimer / 0.75;
          this.meteorMesh.position.set(0, THREE.MathUtils.lerp(18, 2.5, t * t), -4);
          if (t > 0.92 && this.meteorMesh.visible) {
            this.particles.emitBurst(0, 2.5, -4, 0xf97316, 65, 13, -6, 1.3, 2.6);
          }
        }
        this.camera.position.lerp(new THREE.Vector3(0, 13, 20), dt * 3);
        this.camera.lookAt(0, 2, -2);
      }
      this.applyCameraShake(dt);
      this.updateDebugState();
      return;
    }

    // PLAYING state
    this.timeRemaining = Math.max(0, this.timeRemaining - dt);
    if (this.timeRemaining <= 0) {
      this.finishMatch(false);
      return;
    }

    // Lower meteor subtly in northern sky as countdown progresses
    const progress = 1 - this.timeRemaining / GAME_CONFIG.timers.meteorSeconds;
    this.meteorMesh.position.set(
      Math.sin(this.totalTimeSec * 0.25) * 4,
      28 - progress * 12,
      -18 + progress * 6,
    );

    this.handlePlayingInputs(dt);
    if (this.mode === '1P') {
      this.updateDinobot(dt);
    }

    this.physics.step(dt);
    this.chefHat.update(dt);

    const activeList =
      this.mode === '2P' ? [this.dino1, this.dino2] : [this.activeDino];
    this.kitchen.update(dt, this.totalTimeSec, activeList);
    this.hazards.update(dt, this.totalTimeSec, [this.dino1, this.dino2], this.kitchen);
    this.exterior.update(
      dt,
      this.totalTimeSec,
      [this.dino1, this.dino2],
      this.kitchen,
      (wx, wy, wz, txt, col) => this.spawnWorldFloatingText(wx, wy, wz, txt, col),
    );
    this.checkChargeBoulderShove();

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

    // Update Laser Core PointLight intensity
    this.worldEnv.coreLight.intensity = 2.8 + (this.kitchen.laserCharge / 100) * 5.0;

    this.updatePlayingCamera(dt);
    this.applyCameraShake(dt);
    this.camera.updateMatrixWorld(true);
    this.syncHudAndProjections();
    this.updateDebugState();
  }

  private handlePlayingInputs(dt: number): void {
    if (this.hud.isTypingInInput()) return;

    if (this.consumeJustPressed('KeyM')) {
      audioSystem.toggleMute();
    }

    const axis = (posKey: string, negKey: string): number =>
      (this.keysDown.has(posKey) ? 1 : 0) - (this.keysDown.has(negKey) ? 1 : 0);

    if (this.mode === '1P') {
      const vx =
        (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight') ? 1 : 0) -
        (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft') ? 1 : 0);
      const vz =
        (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown') ? 1 : 0) -
        (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp') ? 1 : 0);

      this.activeDino.applyMove(vx, vz, dt);

      const justInteract =
        this.consumeJustPressed('KeyE') || this.consumeJustPressed('Space');
      const holdInteract = this.keysDown.has('KeyE') || this.keysDown.has('Space');
      this.handleDinoInteract(this.activeDino, justInteract, holdInteract, dt);

      if (this.consumeJustPressed('KeyF')) {
        this.activateAbility(this.activeDino);
      }

      if (
        this.consumeJustPressed('KeyQ') ||
        this.consumeJustPressed('ShiftLeft') ||
        this.consumeJustPressed('ShiftRight')
      ) {
        this.throwHat();
      }
      return;
    }

    // 2P Local mode
    const p1x = axis('KeyD', 'KeyA');
    const p1z = axis('KeyS', 'KeyW');
    const p2x = axis('ArrowRight', 'ArrowLeft');
    const p2z = axis('ArrowDown', 'ArrowUp');

    this.dino1.applyMove(p1x, p1z, dt);
    this.dino2.applyMove(p2x, p2z, dt);

    this.handleDinoInteract(
      this.dino1,
      this.consumeJustPressed('KeyE'),
      this.keysDown.has('KeyE'),
      dt,
    );
    this.handleDinoInteract(
      this.dino2,
      this.consumeJustPressed('Enter'),
      this.keysDown.has('Enter'),
      dt,
    );

    if (this.consumeJustPressed('KeyQ') || this.consumeJustPressed('KeyF')) {
      this.activateAbility(this.dino1);
    }
    if (
      this.consumeJustPressed('ShiftLeft') ||
      this.consumeJustPressed('ShiftRight')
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
          dino.setChannelProgress(true, elapsed / total);
          if (elapsed >= total) {
            const item = this.exterior.consumeNode(node);
            this.clearChannel(dino);
            if (item) {
              dino.setCarriedItem(item);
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
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.25);
      this.particles.emitBurst(dino.x, 0.9, dino.z, 0xfacc15, 16, 5.0);
      const b = this.exterior.getBoulderPosition();
      if (Math.hypot(dino.x - b.x, dino.z - b.z) <= 3.8) {
        this.physics.shoveBoulder(dino.facingX, dino.facingZ, 210);
      }
      this.hazards.repelPterodactylsNear(dino.x, dino.z, this.kitchen);
      return;
    }

    if (!dino.triggerCooldownOnly()) return;
    dino.triggerFlameAnim();
    audioSystem.playFlame();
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

    const hitComal = this.kitchen.instantCookComalesInCone(
      dino.x,
      dino.z,
      dino.facingX,
      dino.facingZ,
      GAME_CONFIG.dinos.flameRangePx / WORLD_UNITS_PER_METER,
    );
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

  private throwHat(): void {
    const fromDino = this.activeDino;
    const toDino = fromDino === this.dino1 ? this.dino2 : this.dino1;

    const onA =
      Math.hypot(
        fromDino.x - this.exterior.plateAPos.x,
        fromDino.z - this.exterior.plateAPos.z,
      ) <= 1.9;
    const onB =
      Math.hypot(
        fromDino.x - this.exterior.plateBPos.x,
        fromDino.z - this.exterior.plateBPos.z,
      ) <= 1.9;

    const started = this.chefHat.throwTo(fromDino, toDino, () => {
      fromDino.dinobotHoldingPlate = onA || onB;
      fromDino.dinobotHarvestTimer = 0;

      toDino.dinobotState = 'IDLE';
      toDino.dinobotHarvestTimer = 0;
      toDino.dinobotTargetNodeId = null;
      toDino.dinobotHoldingPlate = false;
      this.clearChannel(fromDino);

      this.activeDino = toDino;
    });
    if (started) {
      audioSystem.playHatThrow();
    }
  }

  private updateDinobot(dt: number): void {
    const bot = this.activeDino === this.dino1 ? this.dino2 : this.dino1;
    if (bot.hasHat) return;

    const prevState = bot.dinobotState;
    const botLogical = worldToLogical(bot.x, bot.z);
    const readySummaries = this.exterior.resourceNodes
      .filter((n) => n.ready)
      .map((n) => ({ id: n.id, kind: n.kind, x: n.lx, y: n.ly }));

    const decision = decideDinobotAction({
      pos: botLogical,
      carriedItem: bot.carriedItem,
      meatStock: this.kitchen.getMeatStock(),
      meatMax: GAME_CONFIG.stocks.meatMax,
      chiliStock: this.kitchen.getChiliStock(),
      chiliMax: GAME_CONFIG.stocks.chiliMax,
      holdingPlate: bot.dinobotHoldingPlate,
      readyNodes: readySummaries,
    });

    if (decision.state === 'HOLDING_PLATE') {
      bot.dinobotState = 'HOLDING_PLATE';
      bot.applyMove(0, 0, dt);
      return;
    }

    if (decision.state === 'RETURNING_TO_CRATE' && decision.targetKind) {
      bot.dinobotState = 'RETURNING_TO_CRATE';
      bot.dinobotHarvestTimer = 0;
      const crateL = this.kitchen.getCrateLogicalPosition(decision.targetKind);
      const crateW = logicalToWorld(crateL.x, crateL.y);
      if (Math.hypot(bot.x - crateW.x, bot.z - crateW.z) <= 2.4) {
        if (this.kitchen.depositToCrate(decision.targetKind)) {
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
      const wpL = computeNavigationTarget(botLogical, crateL);
      const wpW = logicalToWorld(wpL.x, wpL.y);
      this.steerBotToward(bot, wpW.x, wpW.z, dt, 0.85);
      return;
    }

    if (decision.state === 'MOVING_TO_RESOURCE' && decision.targetNodeId) {
      const node = this.exterior.resourceNodes.find(
        (n) => n.id === decision.targetNodeId && n.ready,
      );
      if (!node) {
        bot.dinobotState = 'IDLE';
        bot.dinobotHarvestTimer = 0;
        bot.applyMove(0, 0, dt);
        return;
      }

      if (prevState === 'IDLE') {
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
        bot.dinobotTargetNodeId = node.id;
        bot.applyMove(0, 0, dt);
        bot.dinobotHarvestTimer += dt;
        if (bot.dinobotHarvestTimer >= GAME_CONFIG.timers.dinobotHarvestSeconds) {
          const harvested = this.exterior.consumeNode(node);
          bot.dinobotHarvestTimer = 0;
          bot.dinobotTargetNodeId = null;
          if (harvested) {
            bot.setCarriedItem(harvested);
            bot.dinobotState = 'RETURNING_TO_CRATE';
          } else {
            bot.dinobotState = 'IDLE';
          }
        }
        return;
      }

      bot.dinobotState = 'MOVING_TO_RESOURCE';
      bot.dinobotHarvestTimer = 0;
      const wpL = computeNavigationTarget(botLogical, { x: node.lx, y: node.ly });
      const wpW = logicalToWorld(wpL.x, wpL.y);
      this.steerBotToward(bot, wpW.x, wpW.z, dt, 0.85);
      return;
    }

    bot.dinobotState = 'IDLE';
    bot.dinobotHarvestTimer = 0;
    bot.applyMove(0, 0, dt);
  }

  private steerBotToward(
    bot: DinoController3D,
    tx: number,
    tz: number,
    dt: number,
    scale: number,
  ): void {
    const dx = tx - bot.x;
    const dz = tz - bot.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.2) {
      bot.applyMove(0, 0, dt);
      return;
    }
    bot.applyMove((dx / len) * scale, (dz / len) * scale, dt);
  }

  private updatePlayingCamera(dt: number): void {
    const smooth = Math.min(1, dt * 6.5);
    if (this.mode === '1P') {
      const hatFocus = new THREE.Vector3();
      const hasHatFocus = this.chefHat.getCameraFocusPoint(hatFocus);
      const goalX = hasHatFocus ? hatFocus.x : this.activeDino.x;
      const goalZ = hasHatFocus ? hatFocus.z : this.activeDino.z;
      const goalLookY = hasHatFocus ? hatFocus.y : 0.9;
      this.camTarget.x = THREE.MathUtils.lerp(this.camTarget.x, goalX, smooth);
      this.camTarget.y = THREE.MathUtils.lerp(this.camTarget.y, goalLookY, smooth);
      this.camTarget.z = THREE.MathUtils.lerp(this.camTarget.z, goalZ, smooth);
      this.camZoom = THREE.MathUtils.lerp(this.camZoom, 0, smooth);
      this.camera.position.set(this.camTarget.x, 16.0, this.camTarget.z + 14.2);
      this.camera.lookAt(this.camTarget.x, this.camTarget.y, this.camTarget.z);
      this.worldEnv.updateLightsTarget(this.camTarget.x, this.camTarget.z);
      return;
    }

    const midX = (this.dino1.x + this.dino2.x) / 2;
    const midZ = (this.dino1.z + this.dino2.z) / 2;
    const sep = Math.hypot(this.dino1.x - this.dino2.x, this.dino1.z - this.dino2.z);
    const desiredZoom = THREE.MathUtils.clamp(sep * 0.52, 0, 12);
    this.camTarget.x = THREE.MathUtils.lerp(this.camTarget.x, midX, smooth);
    this.camTarget.z = THREE.MathUtils.lerp(this.camTarget.z, midZ, smooth);
    this.camZoom = THREE.MathUtils.lerp(this.camZoom, desiredZoom, smooth);
    this.camera.position.set(
      this.camTarget.x,
      16.2 + this.camZoom * 0.78,
      this.camTarget.z + 14.2 + this.camZoom * 0.68,
    );
    this.camera.lookAt(this.camTarget.x, 0.9, this.camTarget.z);
    this.worldEnv.updateLightsTarget(this.camTarget.x, this.camTarget.z);
  }

  private applyCameraShake(dt: number): void {
    if (this.shakeIntensity <= 0.002) {
      this.shakeIntensity = 0;
      return;
    }
    this.camera.position.x += (Math.random() - 0.5) * this.shakeIntensity;
    this.camera.position.y += (Math.random() - 0.5) * this.shakeIntensity;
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

  private syncHudAndProjections(): void {
    const w = this.container.clientWidth || 1280;
    const h = this.container.clientHeight || 720;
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

    const alerts = this.hazards.getAlerts();
    const snapshot: HudSnapshot = {
      mode: this.mode,
      laserCharge: this.kitchen.laserCharge,
      timeRemaining: this.timeRemaining,
      tacosDelivered: this.kitchen.tacosDelivered,
      meatStock: this.kitchen.getMeatStock(),
      meatMax: GAME_CONFIG.stocks.meatMax,
      chiliStock: this.kitchen.getChiliStock(),
      chiliMax: GAME_CONFIG.stocks.chiliMax,
      activeFires: this.hazards.getActiveFireCount(),
      miniDinoRemaining: this.exterior.getMaxMiniDinoRemaining(),
      muted: audioSystem.isMuted(),
      dinos: [toDinoHud(this.dino1), toDinoHud(this.dino2)],
      alerts,
      cameraView: { x: 0, y: 0, width: w, height: h },
    };
    const nowMs = performance.now();
    const roundedLaser = Math.round(snapshot.laserCharge);
    if (
      roundedLaser !== this.lastLaserSent ||
      snapshot.tacosDelivered !== this.lastTacosSent ||
      nowMs - this.lastHudSyncMs >= 100
    ) {
      this.lastHudSyncMs = nowMs;
      this.lastLaserSent = roundedLaser;
      this.lastTacosSent = snapshot.tacosDelivered;
      this.hud.updateHud(snapshot, this.smoothedFps);
    }

    // Projected world tags for stations, exterior POIs, fires, and dinos
    const dinoTags: ProjectedLabel[] = [this.dino1, this.dino2].map((d) => {
      const isBot = this.mode === '1P' && !d.hasHat;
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
        text: this.mode === '1P' ? (d.hasHat ? 'TÚ' : 'DINOBOT') : `J${d.id}`,
        color: d.hasHat ? '#facc15' : '#94a3b8',
        progress,
        progressColor: isBot ? '#38bdf8' : '#4ade80',
      };
    });

    const allLabels = [
      ...this.kitchen.getProjectedLabels(),
      ...this.exterior.getProjectedLabels(),
      ...this.hazards.getProjectedLabels(),
      ...dinoTags,
    ];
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
    };
    window.__REX_DEBUG__ = dbg;
    window.__REX_SET_PAUSED__ = this.setPausedHook;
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

  private consumeJustPressed(code: string): boolean {
    if (this.keysJustPressed.has(code)) {
      this.keysJustPressed.delete(code);
      return true;
    }
    return false;
  }

  private bindInputEvents(): void {
    window.addEventListener('keydown', (ev) => {
      if (this.hud.isTypingInInput()) return;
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
      this.keysDown.delete(ev.code);
    });

    window.addEventListener('blur', () => {
      this.keysDown.clear();
      this.keysJustPressed.clear();
    });

    window.addEventListener('resize', () => {
      const w = this.container.clientWidth || 1280;
      const h = this.container.clientHeight || 720;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    });

    window.addEventListener(
      'pagehide',
      () => {
        this.dispose();
      },
      { once: true },
    );
  }

  private disposeSessionEntities(): void {
    if (this.physics) {
      this.physics.dispose();
    }
    if (this.worldEnv) {
      this.worldEnv.dispose();
    }
  }

  dispose(): void {
    if (this.rafId) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    this.disposeSessionEntities();
    this.particles.dispose();
    this.assets.dispose();
    this.renderer.dispose();
  }
}
