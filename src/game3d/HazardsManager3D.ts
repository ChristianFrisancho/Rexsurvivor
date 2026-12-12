import * as THREE from 'three';
import { GAME_CONFIG } from '../config/gameConfig';
import {
  WORLD_DEPTH_METERS,
  WORLD_UNITS_PER_METER,
  WORLD_WIDTH_METERS,
} from '../domain/worldCoordinates';
import type { MeshFactory, PterodactylRig } from '../engine3d/MeshFactory';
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
  coreMesh: THREE.Mesh;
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
  flapPhase: number;
}

export class HazardsManager3D {
  private readonly scene: THREE.Scene;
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
  private wildfireTimer = 24;
  private wildfireNorthNext = true;

  private readonly fireCoreMat = new THREE.MeshBasicMaterial({
    color: 0xf97316,
    transparent: true,
    opacity: 0.85,
  });

  constructor(
    scene: THREE.Scene,
    factory: MeshFactory,
    particles: ParticlePool,
    callbacks: HazardsCallbacks,
  ) {
    this.scene = scene;
    this.factory = factory;
    this.particles = particles;
    this.callbacks = callbacks;
  }

  getActiveFireCount(): number {
    return this.fires.length;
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
    if (this.fires.length >= GAME_CONFIG.hazards.maxActiveFires) {
      return false;
    }
    const hw = WORLD_WIDTH_METERS / 2 - 3;
    const hd = WORLD_DEPTH_METERS / 2 - 3;
    const cx = THREE.MathUtils.clamp(wx, -hw, hw);
    const cz = THREE.MathUtils.clamp(wz, -hd, hd);

    if (this.fires.some((f) => Math.hypot(f.wx - cx, f.wz - cz) < 1.8)) {
      return false;
    }

    const coreMesh = new THREE.Mesh(
      new THREE.ConeGeometry(0.55, 1.35, 8),
      this.fireCoreMat,
    );
    coreMesh.position.set(cx, 0.68, cz);
    this.scene.add(coreMesh);

    const maxHealth = GAME_CONFIG.timers.extinguishSeconds;
    this.fires.push({
      id: `fire_${++this.fireCounter}`,
      wx: cx,
      wz: cz,
      coreMesh,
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
        const clampedX = THREE.MathUtils.clamp(p.wx, -36, 36);
        const clampedZ = THREE.MathUtils.clamp(p.wz, -26, 26);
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
  ): void {
    this.updateFires(deltaSec, timeSec, dinos);
    this.updateWildfires(deltaSec);
    this.updatePterodactyls(deltaSec, kitchen);
  }

  private updateFires(deltaSec: number, timeSec: number, dinos: DinoController3D[]): void {
    for (let i = 0; i < this.fires.length; i++) {
      const f = this.fires[i];
      f.spreadTimer += deltaSec;
      f.particleTimer -= deltaSec;
      f.coreMesh.scale.y = 0.88 + Math.sin(timeSec * 16 + i) * 0.2;
      f.coreMesh.rotation.y += deltaSec * 2.5;

      if (f.particleTimer <= 0) {
        f.particleTimer = 0.14;
        this.particles.emitBurst(f.wx, 0.85, f.wz, 0xfacc15, 2, 2.2, 3.5, 0.45, 0.9);
      }

      if (f.spreadTimer >= GAME_CONFIG.timers.fireSpreadSeconds) {
        f.spreadTimer = 0;
        const a = Math.random() * Math.PI * 2;
        this.spawnFire(f.wx + Math.cos(a) * 2.5, f.wz + Math.sin(a) * 2.5, f.isWildfire);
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
      this.wildfireTimer = GAME_CONFIG.timers.wildfireIntervalSeconds;
      const fx = (Math.random() - 0.5) * 8.0;
      const fz = this.wildfireNorthNext ? -19.5 : 19.5;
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
        this.pteroTimer = 4;
      } else {
        this.pteroTimer -= deltaSec;
        if (this.pteroTimer <= 0) {
          this.pteroTimer = GAME_CONFIG.timers.pterodactylIntervalSeconds;
          this.spawnPterodactyl(kitchen);
        }
      }
    }

    const normalSpeed = GAME_CONFIG.hazards.pterodactylSpeed / WORLD_UNITS_PER_METER;
    const fleeSpeed = GAME_CONFIG.hazards.pterodactylFleeSpeed / WORLD_UNITS_PER_METER;

    for (let i = this.pterodactyls.length - 1; i >= 0; i--) {
      const p = this.pterodactyls[i];
      p.flapPhase += deltaSec * 14;
      const flap = Math.sin(p.flapPhase) * 0.55;
      p.rig.wingL.rotation.z = flap;
      p.rig.wingR.rotation.z = -flap;

      if (p.state === 'APPROACHING') {
        if (!p.target) {
          p.target = kitchen.findPterodactylLootTarget();
        }
        if (!p.target) {
          p.state = 'ESCAPING';
        } else {
          const dist = Math.hypot(p.target.wx - p.wx, p.target.wz - p.wz);
          p.wy = THREE.MathUtils.lerp(p.wy, 3.3, deltaSec * 4);
          if (dist <= 1.4) {
            p.state = 'SWOOPING';
            p.swoopTimer = 0.35;
          } else {
            this.movePteroToward(p, p.target.wx, p.target.wz, normalSpeed, deltaSec);
          }
        }
      } else if (p.state === 'SWOOPING') {
        p.swoopTimer -= deltaSec;
        p.wy = THREE.MathUtils.lerp(p.wy, 1.35, deltaSec * 12);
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
        p.wy = THREE.MathUtils.lerp(p.wy, 4.2, deltaSec * 4);
        const spd = p.state === 'FLEEING' ? fleeSpeed : normalSpeed;
        this.movePteroToward(p, p.escapeX, p.escapeZ, spd, deltaSec);
        if (Math.abs(p.wx) > 45 || Math.abs(p.wz) > 35) {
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
      p.rig.root.rotation.y = Math.atan2(dx, dz);
    }
  }

  private spawnPterodactyl(kitchen: KitchenManager3D): void {
    const edge = Math.floor(Math.random() * 4);
    const sx = edge === 0 ? -42 : edge === 1 ? 42 : (Math.random() - 0.5) * 60;
    const sz = edge === 2 ? -32 : edge === 3 ? 32 : (Math.random() - 0.5) * 44;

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
      flapPhase: 0,
    });

    audioSystem.playPterodactylAlert();
    this.callbacks.onAlertBanner('¡AVISTAMIENTO DE PTERODÁCTILO!', '#f3e8ff');
  }

  private pickEscapeEdge(wx: number, wz: number): { x: number; z: number } {
    const candidates = [
      { x: -46, z: wz },
      { x: 46, z: wz },
      { x: wx, z: -36 },
      { x: wx, z: 36 },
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
    this.scene.remove(fire.coreMesh);
    audioSystem.playExtinguish();
    this.particles.emitBurst(fire.wx, 0.8, fire.wz, 0xf8fafc, 16, 4.5);
    this.callbacks.onScreenShake(0.2);
    this.callbacks.onFloatingText(fire.wx, 1.8, fire.wz, '¡FUEGO APAGADO!', '#e0f2fe');
    if (fire.isWildfire) {
      this.callbacks.onWildfireReward(fire.wx, fire.wz);
    }
  }
}
