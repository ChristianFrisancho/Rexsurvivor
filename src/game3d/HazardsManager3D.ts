import * as THREE from 'three';
import { GAME_CONFIG } from '../config/gameConfig';
import {
  WORLD_UNITS_PER_METER,
} from '../domain/worldCoordinates';
import { clampToPlayableValley } from '../domain/worldShape';
import type { MeshFactory, PterodactylRig } from '../engine3d/MeshFactory';
import { FlightMotion } from '../engine3d/creatureMotion';
import { teardrop } from '../engine3d/organicGeometry';
import { response, turnToward } from '../engine3d/locomotion';
import type { ParticlePool } from '../engine3d/ParticlePool';
import { audioSystem } from '../systems/AudioSystem';
import type { CarriedItem, OffscreenAlert } from '../types/gameTypes';
import type { DinoController3D } from './DinoController3D';
import type { KitchenManager3D, ProjectedLabel } from './KitchenManager3D';

export interface HazardsCallbacks {
  onFloatingText: (wx: number, wy: number, wz: number, text: string, color: string) => void;
  onAlertBanner: (text: string, color: string) => void;
  onScreenShake: (intensity?: number) => void;
  onWildfireReward: (wx: number, wz: number) => void;
}

interface Fire3D {
  id: string;
  wx: number;
  wz: number;
  fireGroup: THREE.Group;
  outerTongues: THREE.Mesh[];
  innerCore: THREE.Mesh;
  health: number;
  maxHealth: number;
  spreadTimer: number;
  particleTimer: number;
  isWildfire: boolean;
}

type PteroState = 'APPROACHING' | 'SWOOPING' | 'ESCAPING' | 'FLEEING';

interface PteroTarget {
  kind: 'ASSEMBLY_TACO' | 'GROUND_ITEM' | 'CRATE';
  id: string;
  wx: number;
  wz: number;
}

interface ActivePtero3D {
  id: string;
  rig: PterodactylRig;
  wx: number;
  wy: number;
  wz: number;
  state: PteroState;
  target: PteroTarget | null;
  stolenItem: CarriedItem | null;
  lootMesh?: THREE.Group;
  swoopTimer: number;
  escapeX: number;
  escapeZ: number;
  flight: FlightMotion;
}

export class HazardsManager3D {
  private readonly scene: THREE.Object3D;
  private readonly factory: MeshFactory;
  private readonly particles: ParticlePool;
  private readonly callbacks: HazardsCallbacks;

  private readonly fires: Fire3D[] = [];
  private readonly pterodactyls: ActivePtero3D[] = [];
  private fireCounter = 0;
  private pteroCounter = 0;
  private foamTimer = 0;

  private pteroArmed = false;
  private pteroTimer = 5;
  private freeRoamMode = false;
  private wildfireTimer = 28;
  private wildfireNorthNext = true;
  private cadenceScale = 1.0;
  private spreadScale = 1.0;

  private readonly fireOuterMat = new THREE.MeshBasicMaterial({
    color: 0xf97316,
    transparent: true,
    opacity: 0.88,
  });
  private readonly fireInnerMat = new THREE.MeshBasicMaterial({
    color: 0xfef08a,
    transparent: true,
    opacity: 0.92,
  });
  private readonly emberBedMat = new THREE.MeshBasicMaterial({
    color: 0x7c2d12,
  });

  constructor(
    scene: THREE.Scene,
    factory: MeshFactory,
    particles: ParticlePool,
    callbacks: HazardsCallbacks,
    parentGroup?: THREE.Object3D,
  ) {
    this.scene = parentGroup ?? scene;
    this.factory = factory;
    this.particles = particles;
    this.callbacks = callbacks;
  }

  setFreeRoam(freeRoam: boolean): void {
    this.freeRoamMode = freeRoam;
    if (freeRoam) {
      this.wildfireTimer = 90;
    }
  }

  setDifficultyScale(cadenceScale: number, spreadScale: number): void {
    this.cadenceScale = Math.max(0.4, Math.min(2.0, cadenceScale));
    this.spreadScale = Math.max(0.4, Math.min(2.0, spreadScale));
  }

  getActiveFireCount(): number {
    return this.fires.length;
  }

  hasActivePterodactyl(): boolean {
    return this.pterodactyls.some((p) => p.state !== 'FLEEING');
  }

  getThreatenedTargetIds(): Set<string> {
    const ids = new Set<string>();
    for (const p of this.pterodactyls) {
      if ((p.state === 'APPROACHING' || p.state === 'SWOOPING') && p.target) {
        ids.add(p.target.id);
      }
    }
    return ids;
  }

  getThreatProjectedLabels(): ProjectedLabel[] {
    const out: ProjectedLabel[] = [];
    const seen = new Set<string>();
    for (const p of this.pterodactyls) {
      if ((p.state === 'APPROACHING' || p.state === 'SWOOPING') && p.target) {
        if (seen.has(p.target.id)) continue;
        seen.add(p.target.id);
        out.push({
          id: `threat_${p.target.id}`,
          wx: p.target.wx,
          wy: 2.55,
          wz: p.target.wz,
          text: '⚠️ ¡OBJETIVO!',
          color: '#fecaca',
          isThreatened: true,
        });
      }
    }
    return out;
  }

  getFirePositions(): { x: number; z: number }[] {
    return this.fires.map((f) => ({ x: f.wx, z: f.wz }));
  }

  clearAllFires(): void {
    while (this.fires.length > 0) {
      const fire = this.fires.pop()!;
      this.scene.remove(fire.fireGroup);
      this.particles.emitBurst(fire.wx, 0.8, fire.wz, 0x67e8f9, 12, 4.0);
    }
  }

  getAlerts(): OffscreenAlert[] {
    const out: OffscreenAlert[] = [];
    for (const f of this.fires) {
      out.push({
        id: f.id,
        kind: 'FIRE',
        worldX: f.wx,
        worldY: f.wz,
        label: '🔥 FUEGO',
      });
    }
    for (const p of this.pterodactyls) {
      out.push({
        id: p.id,
        kind: 'PTERODACTYL',
        worldX: p.wx,
        worldY: p.wz,
        label: '🦅 PTERODÁCTILO',
      });
    }
    return out;
  }

  getProjectedLabels(): ProjectedLabel[] {
    const out: ProjectedLabel[] = [];
    for (const f of this.fires) {
      if (f.health < f.maxHealth) {
        out.push({
          id: f.id,
          wx: f.wx,
          wy: 1.5,
          wz: f.wz,
          text: 'APAGANDO',
          color: '#e0f2fe',
          progress: Math.max(0, f.health / f.maxHealth),
          progressColor: '#38bdf8',
        });
      }
    }
    return out;
  }

  spawnFire(wx: number, wz: number, isWildfire: boolean): boolean {
    const cap = this.freeRoamMode ? 3 : GAME_CONFIG.hazards.maxActiveFires;
    if (this.fires.length >= cap) {
      return false;
    }
    const clamped = clampToPlayableValley(wx, wz, 3.5);
    const cx = clamped.x;
    const cz = clamped.z;

    if (this.fires.some((f) => Math.hypot(f.wx - cx, f.wz - cz) < 2.0)) {
      return false;
    }

    const fireGroup = new THREE.Group();
    fireGroup.position.set(cx, 0, cz);

    const bed = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.7, 0.08, 10), this.emberBedMat);
    bed.position.y = 0.04;
    fireGroup.add(bed);

    const outerTongues: THREE.Mesh[] = [];
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const tongue = new THREE.Mesh(teardrop(0.38, 1.25), this.fireOuterMat);
      tongue.position.set(Math.cos(a) * 0.22, 0.62, Math.sin(a) * 0.22);
      tongue.rotation.z = -Math.cos(a) * 0.14;
      tongue.rotation.x = Math.sin(a) * 0.14;
      fireGroup.add(tongue);
      outerTongues.push(tongue);
    }

    const innerCore = new THREE.Mesh(teardrop(0.28, 0.92), this.fireInnerMat);
    innerCore.position.y = 0.52;
    fireGroup.add(innerCore);

    this.scene.add(fireGroup);

    const maxHealth = GAME_CONFIG.timers.extinguishSeconds;
    this.fires.push({
      id: `fire_${++this.fireCounter}`,
      wx: cx,
      wz: cz,
      fireGroup,
      outerTongues,
      innerCore,
      health: maxHealth,
      maxHealth,
      spreadTimer: 0,
      particleTimer: 0,
      isWildfire,
    });
    return true;
  }

  sprayFoam(dino: DinoController3D, deltaSec: number): boolean {
    if (dino.carriedItem?.type !== 'EXTINGUISHER') return false;
    dino.gestureAt('spray', dino.x + dino.facingX, dino.z + dino.facingZ);

    this.foamTimer -= deltaSec;
    if (this.foamTimer <= 0) {
      this.foamTimer = 0.07;
      this.particles.emitDirectional(
        dino.x + dino.facingX * 0.9,
        0.95,
        dino.z + dino.facingZ * 0.9,
        dino.facingX,
        dino.facingZ,
        0xf8fafc,
        6,
        0.35,
        9.5,
        -2.0,
        0.36,
        1.15,
      );
    }

    const rangeMeters = GAME_CONFIG.hazards.extinguishRangePx / WORLD_UNITS_PER_METER;
    let hitAny = false;
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i];
      const dx = f.wx - dino.x;
      const dz = f.wz - dino.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= rangeMeters) {
        const dot = dist > 0 ? (dx / dist) * dino.facingX + (dz / dist) * dino.facingZ : 1;
        if (dot >= 0.15 || dist <= 2.2) {
          hitAny = true;
          f.health -= deltaSec;
          if (f.health <= 0) {
            this.removeFireAt(i);
          }
        }
      }
    }
    return hitAny;
  }

  repelPterodactylsNear(
    wx: number,
    wz: number,
    kitchen: KitchenManager3D,
  ): void {
    const rangeMeters =
      GAME_CONFIG.hazards.pterodactylRepelRangePx / WORLD_UNITS_PER_METER;
    for (const p of this.pterodactyls) {
      if (p.state === 'FLEEING') continue;
      if (Math.hypot(wx - p.wx, wz - p.wz) > rangeMeters) continue;

      if (p.stolenItem) {
        const dropPos = clampToPlayableValley(p.wx, p.wz, 5.0);
        const clampedX = dropPos.x;
        const clampedZ = dropPos.z;
        kitchen.spawnGroundItem(clampedX, clampedZ, p.stolenItem);
        p.stolenItem = null;
        if (p.lootMesh) {
          p.rig.lootAnchor.remove(p.lootMesh);
          p.lootMesh = undefined;
        }
        this.callbacks.onFloatingText(clampedX, 2.4, clampedZ, '¡BOTÍN RECUPERADO!', '#facc15');
      } else {
        this.callbacks.onFloatingText(p.wx, 3.0, p.wz, '¡PTERODÁCTILO AHUYENTADO!', '#c084fc');
      }

      this.particles.emitBurst(p.wx, p.wy, p.wz, 0xfacc15, 16, 6.0);
      audioSystem.playDinoVocalization('PTERODACTYL', p.id, true);
      this.callbacks.onScreenShake(0.24);
      const edge = this.pickEscapeEdge(p.wx, p.wz);
      p.escapeX = edge.x;
      p.escapeZ = edge.z;
      p.state = 'FLEEING';
    }
  }

  update(
    deltaSec: number,
    timeSec: number,
    dinos: DinoController3D[],
    kitchen: KitchenManager3D,
    isOverworldActive = true,
  ): void {
    if (!isOverworldActive) {
      return;
    }
    this.updateFires(deltaSec, timeSec, dinos);
    this.updateWildfires(deltaSec);
    this.updatePterodactyls(deltaSec, kitchen);
  }

  private updateFires(deltaSec: number, timeSec: number, dinos: DinoController3D[]): void {
    for (let i = 0; i < this.fires.length; i++) {
      const f = this.fires[i];
      f.spreadTimer += deltaSec;
      f.particleTimer -= deltaSec;

      const phase = timeSec * 9 + f.wx * 1.7 + f.wz;
      f.outerTongues.forEach((t, ti) => {
        const wave = phase + ti * 2.1;
        const height = 0.94 + Math.sin(wave) * 0.18 + Math.sin(wave * 1.7) * 0.06;
        const width = 1 / Math.sqrt(height);
        t.scale.set(width, height, width);
        t.position.y = 0.625 * height;
        t.rotation.z = -t.position.x * 0.65 + Math.sin(wave * 0.68) * 0.15;
      });
      f.innerCore.scale.y = 0.98 + Math.cos(phase * 1.3) * 0.15;
      f.innerCore.position.y = 0.06 + 0.46 * f.innerCore.scale.y;

      if (f.particleTimer <= 0) {
        f.particleTimer = 0.22;
        this.particles.emitBurst(f.wx, 0.9, f.wz, 0xfacc15, 2, 1.8, 3.6, 0.48, 0.85);
      }

      if (
        !this.freeRoamMode &&
        f.spreadTimer >= GAME_CONFIG.timers.fireSpreadSeconds * this.spreadScale
      ) {
        f.spreadTimer = 0;
        const a = Math.random() * Math.PI * 2;
        this.spawnFire(f.wx + Math.cos(a) * 2.8, f.wz + Math.sin(a) * 2.8, f.isWildfire);
      }

      for (const dino of dinos) {
        if (dino.dinoClass === 'PYRORAPTOR') continue;
        const dx = dino.x - f.wx;
        const dz = dino.z - f.wz;
        const dist = Math.hypot(dx, dz);
        if (dist < 1.7 && dist > 0.05) {
          dino.slowTimer = 0.45;
          dino.applyMove((dx / dist) * 0.35, (dz / dist) * 0.35, deltaSec);
        }
      }
    }
  }

  private updateWildfires(deltaSec: number): void {
    this.wildfireTimer -= deltaSec;
    if (this.wildfireTimer <= 0) {
      this.wildfireTimer = this.freeRoamMode
        ? 90
        : GAME_CONFIG.timers.wildfireIntervalSeconds * this.cadenceScale;
      const fx = (Math.random() - 0.5) * 8.0;
      const fz = this.wildfireNorthNext ? -18.5 : 18.5;
      this.wildfireNorthNext = !this.wildfireNorthNext;
      if (this.spawnFire(fx, fz, true)) {
        this.callbacks.onAlertBanner('¡INCENDIO EN ZONA EXTERIOR!', '#fdba74');
      }
    }
  }

  private updatePterodactyls(deltaSec: number, kitchen: KitchenManager3D): void {
    if (kitchen.laserCharge > GAME_CONFIG.laser.pterodactylThreshold) {
      if (!this.pteroArmed) {
        this.pteroArmed = true;
        this.pteroTimer = 4 * this.cadenceScale;
      } else {
        this.pteroTimer -= deltaSec;
        if (this.pteroTimer <= 0) {
          this.pteroTimer =
            GAME_CONFIG.timers.pterodactylIntervalSeconds * this.cadenceScale;
          this.spawnPterodactylRaid(kitchen);
        }
      }
    }

    const normalSpeed = GAME_CONFIG.hazards.pterodactylSpeed / WORLD_UNITS_PER_METER;
    const fleeSpeed = GAME_CONFIG.hazards.pterodactylFleeSpeed / WORLD_UNITS_PER_METER;

    for (let i = this.pterodactyls.length - 1; i >= 0; i--) {
      const p = this.pterodactyls[i];
      p.flight.update(p.rig, deltaSec, p.state === 'SWOOPING');

      if (p.state === 'APPROACHING') {
        if (!p.target) {
          p.target = kitchen.findPterodactylLootTarget();
        }
        if (!p.target) {
          p.state = 'ESCAPING';
        } else {
          const dist = Math.hypot(p.target.wx - p.wx, p.target.wz - p.wz);
          p.wy = THREE.MathUtils.lerp(p.wy, 3.3, response(4, deltaSec));
          if (dist <= 1.4) {
            p.state = 'SWOOPING';
            p.swoopTimer = 0.35;
            audioSystem.playDinoVocalization('PTERODACTYL', p.id);
          } else {
            this.movePteroToward(p, p.target.wx, p.target.wz, normalSpeed, deltaSec);
          }
        }
      } else if (p.state === 'SWOOPING') {
        p.swoopTimer -= deltaSec;
        p.wy = THREE.MathUtils.lerp(p.wy, 1.35, response(12, deltaSec));
        if (p.swoopTimer <= 0) {
          if (p.target) {
            const stolen = kitchen.stealLootAtTarget(p.target);
            if (stolen) {
              p.stolenItem = stolen;
              p.lootMesh = this.factory.createItemMesh(stolen);
              p.rig.lootAnchor.add(p.lootMesh);
              this.callbacks.onFloatingText(p.wx, 2.2, p.wz, '¡BOTÍN ROBADO!', '#e9d5ff');
            }
          }
          const edge = this.pickEscapeEdge(p.wx, p.wz);
          p.escapeX = edge.x;
          p.escapeZ = edge.z;
          p.state = 'ESCAPING';
        }
      } else {
        p.wy = THREE.MathUtils.lerp(p.wy, 4.2, response(4, deltaSec));
        const spd = p.state === 'FLEEING' ? fleeSpeed : normalSpeed;
        this.movePteroToward(p, p.escapeX, p.escapeZ, spd, deltaSec);
        if (Math.abs(p.wx) > 62 || Math.abs(p.wz) > 48) {
          this.scene.remove(p.rig.root);
          this.scene.remove(p.rig.shadowMesh);
          this.pterodactyls.splice(i, 1);
          continue;
        }
      }

      p.rig.root.position.set(p.wx, p.wy, p.wz);
      p.rig.shadowMesh.position.set(p.wx, 0.04, p.wz);
      p.rig.shadowMesh.scale.setScalar(Math.max(0.5, 1.2 - p.wy * 0.12));
    }
  }

  private movePteroToward(
    p: ActivePtero3D,
    tx: number,
    tz: number,
    speed: number,
    dt: number,
  ): void {
    const dx = tx - p.wx;
    const dz = tz - p.wz;
    const len = Math.hypot(dx, dz);
    if (len > 0.05) {
      p.wx += (dx / len) * speed * dt;
      p.wz += (dz / len) * speed * dt;
      p.rig.root.rotation.y = turnToward(p.rig.root.rotation.y, Math.atan2(dx, dz), dt);
    }
  }

  private spawnPterodactylRaid(kitchen: KitchenManager3D): void {
    for (let i = 0; i < GAME_CONFIG.hazards.pterodactylsPerRaid; i++) {
      this.spawnPterodactyl(kitchen);
    }

    audioSystem.playPterodactylAlert();
    this.callbacks.onAlertBanner('¡AVISTAMIENTO DE PTERODÁCTILO!', '#f3e8ff');
  }

  private spawnPterodactyl(kitchen: KitchenManager3D): void {
    const edge = Math.floor(Math.random() * 4);
    const sx = edge === 0 ? -55 : edge === 1 ? 55 : (Math.random() - 0.5) * 70;
    const sz = edge === 2 ? -42 : edge === 3 ? 42 : (Math.random() - 0.5) * 54;

    const rig = this.factory.createPterodactylRig();
    rig.root.position.set(sx, 3.8, sz);
    rig.shadowMesh.position.set(sx, 0.04, sz);
    this.scene.add(rig.root);
    this.scene.add(rig.shadowMesh);

    const escape = this.pickEscapeEdge(sx, sz);
    this.pterodactyls.push({
      id: `ptero_${++this.pteroCounter}`,
      rig,
      wx: sx,
      wy: 3.8,
      wz: sz,
      state: 'APPROACHING',
      target: kitchen.findPterodactylLootTarget(),
      stolenItem: null,
      swoopTimer: 0,
      escapeX: escape.x,
      escapeZ: escape.z,
      flight: new FlightMotion(this.pteroCounter * 2.4),
    });
  }

  private pickEscapeEdge(wx: number, wz: number): { x: number; z: number } {
    const candidates = [
      { x: -64, z: wz },
      { x: 64, z: wz },
      { x: wx, z: -50 },
      { x: wx, z: 50 },
    ];
    let best = candidates[0];
    let bestD = Infinity;
    for (const c of candidates) {
      const d = Math.hypot(c.x - wx, c.z - wz);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    return best;
  }

  private removeFireAt(idx: number): void {
    const [fire] = this.fires.splice(idx, 1);
    this.scene.remove(fire.fireGroup);
    audioSystem.playExtinguish();
    this.particles.emitBurst(fire.wx, 0.8, fire.wz, 0xf8fafc, 16, 4.5);
    this.callbacks.onScreenShake(0.2);
    this.callbacks.onFloatingText(fire.wx, 1.8, fire.wz, '¡FUEGO APAGADO!', '#e0f2fe');
    if (fire.isWildfire) {
      this.callbacks.onWildfireReward(fire.wx, fire.wz);
    }
  }
}
