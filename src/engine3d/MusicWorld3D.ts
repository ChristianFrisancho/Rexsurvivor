import * as THREE from 'three';
import { softBox } from './organicGeometry';
import type { RhythmTile } from '../domain/meteorRhythm';
import { buildChromaticKeyboard, type InstrumentId, type PianoKeySpec } from '../domain/musicStudioLogic';
import type { ParticlePool } from './ParticlePool';
import type { PhysicsWorld } from './PhysicsWorld';
import { INSTRUMENT_ACCENTS } from './stageInstruments';
import { DuoInstruments3D } from './DuoInstruments3D';
import { RhythmCrowd3D } from './RhythmCrowd3D';

export const MUSIC_WORLD_CENTER = { x: 640, z: 0 } as const;
export const RHYTHM_STAGE_CENTER = { x: MUSIC_WORLD_CENTER.x + 0.8, z: -5.25 } as const;
const PODIUM = { x: MUSIC_WORLD_CENTER.x + 5.2, z: -4.8, height: 0.35, radius: 2.5 };
export const CONCERT_SPOTS = [
  { x: RHYTHM_STAGE_CENTER.x - 2.5, z: RHYTHM_STAGE_CENTER.z - 0.35 },
  PODIUM,
] as const;
export const CONCERT_CENTER_X = (CONCERT_SPOTS[0].x + PODIUM.x) / 2;

export function stageHeight(x: number, z: number): number {
  const distance = Math.hypot(x - PODIUM.x, z - PODIUM.z);
  return PODIUM.height * (1 - THREE.MathUtils.smoothstep(distance, PODIUM.radius, PODIUM.radius + 0.3));
}

const DEFAULT_BPM = 96;

type StagePhysics = Pick<PhysicsWorld, 'addStaticCylinder' | 'addStaticOrientedBox'>;

// Sample from elapsed seconds so short attacks also work at low frame rates.
class Pulse {
  level = 0;
  private start = 0;
  private peak = 0;
  private elapsed = 0;

  trigger(peak = 1): void {
    if (peak < this.level || peak <= this.peak) return;
    this.start = this.level;
    this.peak = peak;
    this.elapsed = 0;
  }

  advance(dt: number, attack: number, release: number): number {
    if (!this.peak && !this.level) return 0;
    this.elapsed += dt;
    if (this.elapsed < attack) {
      const t = this.elapsed / attack;
      this.level = this.start + (this.peak - this.start) * t * t * (3 - 2 * t);
    } else {
      if (this.peak) {
        this.start = this.peak;
        this.peak = 0;
      }
      const t = Math.min(1, (this.elapsed - attack) / release);
      this.level = this.start * (1 - t) * (1 - t) * (1 + 2 * t);
    }
    return this.level;
  }
}

interface EqualizerBar {
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  pulse: Pulse;
}

interface PianoKey3D {
  spec: PianoKeySpec;
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  restY: number;
  pulse: Pulse;
  noteColor: THREE.Color;
  restColor: THREE.Color;
  wx: number;
  wz: number;
  halfW: number;
  halfD: number;
}

interface Meteor3DSlot {
  group: THREE.Group;
  rock: THREE.Mesh<THREE.DodecahedronGeometry, THREE.MeshStandardMaterial>;
  halo: THREE.Mesh<THREE.IcosahedronGeometry, THREE.MeshBasicMaterial>;
  tailOuter: THREE.Mesh<THREE.ConeGeometry, THREE.MeshBasicMaterial>;
  tailInner: THREE.Mesh<THREE.ConeGeometry, THREE.MeshBasicMaterial>;
  holdRing: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>;
  targetLockRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  tileId: number;
  lane: number;
  rotSpeed: number;
}

interface ShatterDebrisSlot {
  mesh: THREE.Mesh<THREE.TetrahedronGeometry, THREE.MeshStandardMaterial>;
  velocity: THREE.Vector3;
  spin: THREE.Vector3;
  life: number;
  maxLife: number;
}

const KEY_COLORS = [
  0x38bdf8,
  0x22d3ee,
  0x4ade80,
  0xfacc15,
  0xf97316,
  0xf43f5e,
  0xc084fc,
];

const LANE_CANNON_COLORS = [0x38bdf8, 0xa855f7, 0xf43f5e, 0xfacc15, 0x22c55e] as const;
const SHIELD_RADIUS = PODIUM.x - CONCERT_CENTER_X + 1.35;
const SHIELD_CENTER_OFFSET = { x: CONCERT_CENTER_X - RHYTHM_STAGE_CENTER.x, y: 0.06, z: 0.65 } as const;

export type ShieldImpactSeverity = 'graze' | 'impact' | 'break' | 'fatal';

interface ShieldShatterShard {
  mesh: THREE.Mesh<THREE.OctahedronGeometry, THREE.MeshBasicMaterial>;
  velocity: THREE.Vector3;
  spin: THREE.Vector3;
  life: number;
  maxLife: number;
}

export class MusicWorld3D {
  readonly group = new THREE.Group();
  private readonly particles: Pick<ParticlePool, 'emitBurst'>;
  private readonly ownedGeos: THREE.BufferGeometry[] = [];
  private readonly ownedMats: THREE.Material[] = [];

  private readonly keys3D: PianoKey3D[] = [];
  private readonly eqBars: EqualizerBar[] = [];
  private readonly stagePulse = new Pulse();
  private readonly duet: DuoInstruments3D;
  private readonly crowd: RhythmCrowd3D;
  private instrument: InstrumentId = 'PIANO';
  private bpm = DEFAULT_BPM;
  private energyTarget = 0.25;
  private podium!: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshStandardMaterial>;
  private danceRing!: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>;
  private danceSpotRing!: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;

  // Dual Laser Cannon Turret & Meteor Impact 3D FX (visible in Rhythm Concert)
  private readonly cannonGroup = new THREE.Group();
  private cannonBaseRing!: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>;
  private cannonTurret!: THREE.Group;
  private cannonPitch!: THREE.Group;
  private cannonFlashLight!: THREE.PointLight;
  private barrelL!: THREE.Mesh;
  private barrelR!: THREE.Mesh;
  private muzzleL!: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  private muzzleR!: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  private muzzleFlashL!: THREE.Mesh<THREE.OctahedronGeometry, THREE.MeshBasicMaterial>;
  private muzzleFlashR!: THREE.Mesh<THREE.OctahedronGeometry, THREE.MeshBasicMaterial>;
  private beamL!: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>;
  private beamR!: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>;
  private beamAuraL!: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>;
  private beamAuraR!: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>;
  private readonly beamPulseRings: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>[] = [];
  private readonly beamPulsePhases: number[] = [];
  private readonly beamPulseOrigin = new THREE.Vector3();
  private readonly beamPulseTarget = new THREE.Vector3();
  private cannonShockRing!: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private cannonShockRing2!: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private crashShockRing!: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private impactFireball!: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  private readonly shieldDomeGroup = new THREE.Group();
  private shieldArcMesh!: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  private shieldGridLines!: THREE.LineSegments<THREE.WireframeGeometry, THREE.LineBasicMaterial>;
  private shieldRimRing!: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>;
  private shieldImpactRipple!: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private readonly shieldShatterShards: ShieldShatterShard[] = [];
  private fatalCrashMeteor!: THREE.Mesh<THREE.DodecahedronGeometry, THREE.MeshStandardMaterial>;
  private fatalCrashActive = false;
  private fatalCrashElapsed = 0;
  private fatalCrashDuration = 0.28;
  private readonly fatalCrashStart = new THREE.Vector3();
  private readonly fatalCrashEnd = new THREE.Vector3();
  private readonly shieldCenterWorld = new THREE.Vector3(
    RHYTHM_STAGE_CENTER.x + SHIELD_CENTER_OFFSET.x,
    SHIELD_CENTER_OFFSET.y,
    RHYTHM_STAGE_CENTER.z + SHIELD_CENTER_OFFSET.z,
  );
  private shieldHealthRatio = 1;
  private shieldCollapsed = false;
  private shieldBaseColor = 0x38bdf8;
  private shieldWireBaseColor = 0x7dd3fc;
  private shieldRippleLife = 0;
  private cannonYaw = 0;
  private cannonTargetYaw = 0;
  private cannonPitchAngle = 0.72;
  private cannonTargetPitch = 0.72;
  private cannonRecoil = 0;
  private cannonBeamFlash = 0;
  private cannonShockLife = 0;
  private crashShockLife = 0;
  private fireballLife = 0;
  private shieldPulseLife = 0;
  private holdCannonLanes: readonly number[] = [];
  private holdSparkCooldown = 0;
  private activeBeamColor = 0x38bdf8;
  private readonly meteorPool: Meteor3DSlot[] = [];
  private readonly activeMeteorPos = new Map<number, THREE.Vector3>();
  private readonly lastLaneMeteorPos: THREE.Vector3[] = Array.from(
    { length: 5 },
    () => new THREE.Vector3(),
  );
  private readonly lastLaneMeteorValid: boolean[] = [false, false, false, false, false];
  private meteorEmberCooldown = 0;
  private readonly shatterDebrisPool: ShatterDebrisSlot[] = [];
  private readonly beamStartVec = new THREE.Vector3();
  private readonly beamEndVec = new THREE.Vector3();
  private readonly beamMidVec = new THREE.Vector3();
  private readonly beamDirVec = new THREE.Vector3();
  private readonly shieldHitNormal = new THREE.Vector3();
  private readonly shieldHitPoint = new THREE.Vector3();
  private readonly upAxis = new THREE.Vector3(0, 1, 0);
  private readonly forwardAxis = new THREE.Vector3(0, 0, 1);

  private lastSteppedMidi: number | null = null;
  danceEnergy = 0.25;
  dancePhase = 0;

  constructor(
    scene: THREE.Scene,
    physics: StagePhysics,
    particles: Pick<ParticlePool, 'emitBurst'>,
  ) {
    this.particles = particles;
    scene.add(this.group);
    this.buildStage(physics);
    this.buildGiantPianoFloor(4);
    this.buildDualLaserCannon();
    this.buildRhythmDefensePool();
    this.duet = new DuoInstruments3D(this.ownedGeos, this.ownedMats);
    this.crowd = new RhythmCrowd3D(RHYTHM_STAGE_CENTER.x, RHYTHM_STAGE_CENTER.z);
    this.crowd.group.visible = false;
    this.group.add(this.crowd.group);
  }

  setPerformance(instrument: InstrumentId, bpm: number): void {
    if (Number.isFinite(bpm) && bpm > 0) this.bpm = bpm;
    if (instrument === this.instrument) return;
    this.instrument = instrument;
    const accent = INSTRUMENT_ACCENTS[instrument];
    this.danceRing.material.color.setHex(accent);
    this.danceSpotRing.material.color.setHex(accent);
  }

  equipInstrument(
    id: 1 | 2,
    anchor: THREE.Object3D,
    instrument: InstrumentId,
    arms?: readonly [THREE.Object3D, THREE.Object3D],
  ): void {
    this.duet.equip(id, anchor, instrument, arms);
  }

  setRhythmConcert(enabled: boolean, preview = false): void {
    this.crowd.reset();
    this.crowd.group.visible = enabled;
    this.cannonGroup.visible = enabled;
    this.shieldDomeGroup.visible = enabled && !preview;
    this.shieldCollapsed = false;
    this.shieldHealthRatio = 1;
    this.shieldBaseColor = 0x38bdf8;
    this.shieldWireBaseColor = 0x7dd3fc;
    this.shieldArcMesh.visible = enabled;
    this.shieldGridLines.visible = enabled;
    this.shieldRimRing.visible = enabled;
    this.shieldArcMesh.material.color.setHex(this.shieldBaseColor);
    this.shieldGridLines.material.color.setHex(this.shieldWireBaseColor);
    this.shieldRimRing.material.color.setHex(this.shieldBaseColor);
    this.shieldImpactRipple.visible = false;
    this.shieldRippleLife = 0;
    this.fatalCrashActive = false;
    this.fatalCrashMeteor.visible = false;
    for (const shard of this.shieldShatterShards) {
      shard.life = 0;
      shard.mesh.visible = false;
    }
    this.holdCannonLanes = [];
    this.cannonBeamFlash = 0;
    this.cannonShockLife = 0;
    this.crashShockLife = 0;
    this.fireballLife = 0;
    this.shieldPulseLife = 0;
    this.cannonFlashLight.intensity = 0;
    this.beamL.visible = false;
    this.beamR.visible = false;
    this.beamAuraL.visible = false;
    this.beamAuraR.visible = false;
    this.muzzleFlashL.visible = false;
    this.muzzleFlashR.visible = false;
    this.cannonShockRing.visible = false;
    this.cannonShockRing2.visible = false;
    this.crashShockRing.visible = false;
    this.impactFireball.visible = false;
    for (const ring of this.beamPulseRings) ring.visible = false;
    this.activeMeteorPos.clear();
    this.lastLaneMeteorValid.fill(false);
    for (const slot of this.meteorPool) {
      slot.group.visible = false;
      slot.tileId = -1;
    }
    for (const shard of this.shatterDebrisPool) {
      shard.life = 0;
      shard.mesh.visible = false;
    }
    for (const bar of this.eqBars) bar.mesh.visible = !enabled;
  }

  setShieldHealth(health: number, maxHealth: number): void {
    const ratio = THREE.MathUtils.clamp(health / Math.max(0.01, maxHealth), 0, 1);
    this.shieldHealthRatio = ratio;
    if (health <= 0.001) {
      this.shieldCollapsed = true;
      this.shieldArcMesh.visible = false;
      this.shieldGridLines.visible = false;
      this.shieldRimRing.visible = false;
      return;
    }
    this.shieldCollapsed = false;
    this.shieldArcMesh.visible = true;
    this.shieldGridLines.visible = true;
    this.shieldRimRing.visible = true;
    if (ratio > 0.55) {
      this.shieldBaseColor = 0x38bdf8;
      this.shieldWireBaseColor = 0x7dd3fc;
    } else if (ratio > 0.25) {
      this.shieldBaseColor = 0xf59e0b;
      this.shieldWireBaseColor = 0xfde047;
    } else {
      this.shieldBaseColor = 0xf43f5e;
      this.shieldWireBaseColor = 0xfca5a5;
    }
    if (this.shieldPulseLife <= 0) {
      this.shieldArcMesh.material.color.setHex(this.shieldBaseColor);
      this.shieldGridLines.material.color.setHex(this.shieldWireBaseColor);
      this.shieldRimRing.material.color.setHex(this.shieldBaseColor);
    }
  }

  reactCrowd(reaction: 'cheer' | 'gasp'): void {
    this.crowd.react(reaction);
  }

  getPlayerSpawn(): { x: number; z: number } {
    return { x: MUSIC_WORLD_CENTER.x - 4.5, z: -2.2 };
  }

  getCompanionPosition(): { x: number; z: number } {
    return PODIUM;
  }

  private buildStage(physics: StagePhysics): void {
    const cx = MUSIC_WORLD_CENTER.x;
    const cz = MUSIC_WORLD_CENTER.z;

    // 1. Main circular neon amphitheater floor (r = 22m)
    const floorGeo = new THREE.CylinderGeometry(22, 22, 0.3, 40);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x1e1b4b,
      roughness: 0.42,
      metalness: 0.25,
    });
    this.ownedGeos.push(floorGeo);
    this.ownedMats.push(floorMat);
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.position.set(cx, -0.15, cz);
    floor.receiveShadow = true;
    this.group.add(floor);

    // Glowing outer stage ring
    const ringGeo = new THREE.RingGeometry(20.6, 21.6, 48);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xc084fc,
      side: THREE.DoubleSide,
    });
    this.ownedGeos.push(ringGeo);
    this.ownedMats.push(ringMat);
    const outerRing = new THREE.Mesh(ringGeo, ringMat);
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.set(cx, 0.02, cz);
    this.group.add(outerRing);

    // 2. Companion Dino Dance Podium (elevated turntable disc at cx + 5.2, -4.8)
    const comp = this.getCompanionPosition();
    const podGeo = new THREE.CylinderGeometry(PODIUM.radius, PODIUM.radius + 0.3, PODIUM.height, 24);
    const podMat = new THREE.MeshStandardMaterial({
      color: 0x312e81,
      emissive: 0x4f46e5,
      emissiveIntensity: 0.4,
      roughness: 0.3,
      metalness: 0.5,
    });
    this.ownedGeos.push(podGeo);
    this.ownedMats.push(podMat);
    const podium = new THREE.Mesh(podGeo, podMat);
    this.podium = podium;
    podium.position.set(comp.x, PODIUM.height / 2, comp.z);
    podium.receiveShadow = true;
    this.group.add(podium);

    const danceRingGeo = new THREE.TorusGeometry(2.65, 0.1, 8, 64);
    const danceRingMat = new THREE.MeshBasicMaterial({ color: INSTRUMENT_ACCENTS[this.instrument] });
    this.ownedGeos.push(danceRingGeo);
    this.ownedMats.push(danceRingMat);
    this.danceRing = new THREE.Mesh(danceRingGeo, danceRingMat);
    this.danceRing.rotation.x = Math.PI / 2;
    this.danceRing.position.set(comp.x, 0.36, comp.z);
    this.group.add(this.danceRing);

    const spotGeo = new THREE.RingGeometry(1.5, 2.3, 64);
    const spotMat = new THREE.MeshBasicMaterial({
      color: INSTRUMENT_ACCENTS[this.instrument],
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
      side: THREE.DoubleSide,
    });
    this.ownedGeos.push(spotGeo);
    this.ownedMats.push(spotMat);
    this.danceSpotRing = new THREE.Mesh(spotGeo, spotMat);
    this.danceSpotRing.rotation.x = -Math.PI / 2;
    this.danceSpotRing.position.set(comp.x, 0.37, comp.z);
    this.group.add(this.danceSpotRing);

    // 3. 12 Equalizer Pillars arranged in a grand arc behind the stage
    const eqGeo = softBox(1.3, 1, 1.3, 0.08);
    this.ownedGeos.push(eqGeo);
    for (let i = 0; i < 12; i++) {
      const a = -Math.PI * 0.85 + (i / 11) * (Math.PI * 0.7);
      const r = 16.5;
      const ex = cx + Math.cos(a) * r;
      const ez = cz + Math.sin(a) * r;
      const colHex = KEY_COLORS[i % KEY_COLORS.length];
      const mat = new THREE.MeshStandardMaterial({
        color: colHex,
        emissive: colHex,
        emissiveIntensity: 0.65,
        roughness: 0.25,
      });
      this.ownedMats.push(mat);
      const bar = new THREE.Mesh(eqGeo, mat);
      const idle = 0.18 + Math.sin(i) * 0.08;
      bar.scale.y = 1.6 + idle * 5.8;
      bar.position.set(ex, bar.scale.y * 0.5, ez);
      mat.emissiveIntensity = 0.45 + idle * 0.9;
      bar.castShadow = true;
      this.group.add(bar);
      this.eqBars.push({ mesh: bar, mat, pulse: new Pulse() });
      physics.addStaticCylinder(ex, ez, 0.95, 6.0);
    }

    // 4. Perimeter containment walls around the 22m stage
    const wallSegs = 24;
    for (let i = 0; i < wallSegs; i++) {
      const a0 = (i / wallSegs) * Math.PI * 2;
      const a1 = ((i + 1) / wallSegs) * Math.PI * 2;
      const x0 = cx + Math.cos(a0) * 21.5;
      const z0 = cz + Math.sin(a0) * 21.5;
      const x1 = cx + Math.cos(a1) * 21.5;
      const z1 = cz + Math.sin(a1) * 21.5;
      const dx = x1 - x0;
      const dz = z1 - z0;
      const len = Math.hypot(dx, dz);
      physics.addStaticOrientedBox(
        (x0 + x1) * 0.5,
        (z0 + z1) * 0.5,
        len * 0.5 + 0.2,
        0.8,
        4.0,
        Math.atan2(-dz, dx),
      );
    }
  }

  private buildGiantPianoFloor(baseOctave: number): void {
    const keys = buildChromaticKeyboard(baseOctave);
    const whiteWidth = 1.45;
    const whiteDepth = 4.6;
    const blackWidth = 0.88;
    const blackDepth = 2.75;
    const totalWhiteSpan = 15 * whiteWidth;
    const startX = MUSIC_WORLD_CENTER.x - totalWhiteSpan * 0.5 + whiteWidth * 0.5;
    const centerZ = MUSIC_WORLD_CENTER.z + 3.4;

    const whiteGeo = softBox(whiteWidth - 0.08, 0.18, whiteDepth, 0.045);
    const blackGeo = softBox(blackWidth, 0.28, blackDepth, 0.06);
    this.ownedGeos.push(whiteGeo, blackGeo);

    for (const spec of keys) {
      if (!spec.isBlack) {
        const wx = startX + spec.whiteIndex * whiteWidth;
        const wz = centerZ;
        const mat = new THREE.MeshStandardMaterial({
          color: 0xf8fafc,
          emissive: 0x0ea5e9,
          emissiveIntensity: 0.08,
          roughness: 0.28,
        });
        this.ownedMats.push(mat);
        const mesh = new THREE.Mesh(whiteGeo, mat);
        mesh.position.set(wx, 0.09, wz);
        mesh.receiveShadow = true;
        this.group.add(mesh);
        this.keys3D.push({
          spec,
          mesh,
          mat,
          restY: 0.09,
          pulse: new Pulse(),
          noteColor: new THREE.Color(),
          restColor: mat.emissive.clone(),
          wx,
          wz,
          halfW: whiteWidth * 0.46,
          halfD: whiteDepth * 0.48,
        });
      } else {
        const wx = startX + (spec.whiteIndex + 0.5) * whiteWidth;
        const wz = centerZ - (whiteDepth - blackDepth) * 0.5;
        const mat = new THREE.MeshStandardMaterial({
          color: 0x0f172a,
          emissive: 0xa855f7,
          emissiveIntensity: 0.14,
          roughness: 0.22,
        });
        this.ownedMats.push(mat);
        const mesh = new THREE.Mesh(blackGeo, mat);
        mesh.position.set(wx, 0.22, wz);
        mesh.castShadow = true;
        this.group.add(mesh);
        this.keys3D.push({
          spec,
          mesh,
          mat,
          restY: 0.22,
          pulse: new Pulse(),
          noteColor: new THREE.Color(),
          restColor: mat.emissive.clone(),
          wx,
          wz,
          halfW: blackWidth * 0.5,
          halfD: blackDepth * 0.5,
        });
      }
    }
  }

  rebuildKeyboardOctave(baseOctave: number): void {
    const fresh = buildChromaticKeyboard(baseOctave);
    for (let i = 0; i < this.keys3D.length && i < fresh.length; i++) {
      this.keys3D[i].spec = fresh[i];
    }
  }

  triggerNoteVisual(midi: number, performer?: { id: 1 | 2; x: number; z: number }): void {
    this.energyTarget = 1;
    this.stagePulse.trigger();
    const idx = this.keys3D.findIndex((k) => k.spec.midi === midi);
    const colHex = KEY_COLORS[((midi % 12) + 12) % KEY_COLORS.length];

    if (idx >= 0) {
      const k = this.keys3D[idx];
      k.pulse.trigger();
      k.noteColor.setHex(colHex);
      this.particles.emitBurst(k.wx, 0.45, k.wz, colHex, 8, 3.8, 3.2, 0.7, 1.0);
    }

    if (performer) {
      this.duet.strike(performer.id);
      this.particles.emitBurst(performer.x, 1.65, performer.z + 0.75, colHex, 5, 2.6, 2.5, 0.75, 0.9);
    }

    const eqIdx = Math.abs(midi) % this.eqBars.length;
    this.eqBars[eqIdx].pulse.trigger();
    this.eqBars[(eqIdx + 1) % this.eqBars.length].pulse.trigger(0.7);
  }

  pulseBeat(step: number): void {
    const accent = step % 2 === 0 ? 0.85 : 0.58;
    this.energyTarget = Math.max(this.energyTarget, accent);
    this.stagePulse.trigger(accent);
    for (let i = 0; i < this.eqBars.length; i++) {
      if ((i + step) % 3 === 0) {
        this.eqBars[i].pulse.trigger(0.78);
      }
    }
  }

  private laneWorldX(lane: number): number {
    const safeLane = Math.max(0, Math.min(4, lane));
    return RHYTHM_STAGE_CENTER.x - 0.4 + (safeLane - 2) * 1.22;
  }

  private laneSkyTarget(lane: number, out: THREE.Vector3): THREE.Vector3 {
    const safeLane = Math.max(0, Math.min(4, lane));
    return out.set(
      this.laneWorldX(safeLane),
      4.15,
      RHYTHM_STAGE_CENTER.z - 1.35,
    );
  }

  private buildDualLaserCannon(): void {
    const cx = RHYTHM_STAGE_CENTER.x;
    const cz = RHYTHM_STAGE_CENTER.z + 2.35;
    this.cannonGroup.position.set(cx, 0.05, cz);
    this.cannonGroup.visible = false;

    const baseGeo = new THREE.CylinderGeometry(0.95, 1.18, 0.28, 24);
    const baseMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.35,
      metalness: 0.72,
    });
    const baseRingGeo = new THREE.TorusGeometry(1.06, 0.06, 8, 32);
    const baseRingMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    this.ownedGeos.push(baseGeo, baseRingGeo);
    this.ownedMats.push(baseMat, baseRingMat);

    const baseMesh = new THREE.Mesh(baseGeo, baseMat);
    baseMesh.position.y = 0.14;
    baseMesh.receiveShadow = true;
    this.cannonBaseRing = new THREE.Mesh(baseRingGeo, baseRingMat);
    this.cannonBaseRing.rotation.x = Math.PI / 2;
    this.cannonBaseRing.position.y = 0.28;
    this.cannonGroup.add(baseMesh, this.cannonBaseRing);

    this.cannonTurret = new THREE.Group();
    this.cannonTurret.position.y = 0.42;
    this.cannonFlashLight = new THREE.PointLight(0x38bdf8, 0, 14);
    this.cannonFlashLight.position.set(0, 1.2, -0.6);
    this.cannonTurret.add(this.cannonFlashLight);
    this.cannonGroup.add(this.cannonTurret);

    this.cannonPitch = new THREE.Group();
    this.cannonPitch.rotation.x = this.cannonPitchAngle;
    this.cannonTurret.add(this.cannonPitch);

    const housingGeo = softBox(1.08, 0.42, 0.68, 0.06);
    const housingMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.32,
      metalness: 0.65,
    });
    const coreGlowGeo = softBox(0.42, 0.16, 0.56, 0.04);
    const coreGlowMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
    const barrelGeo = new THREE.CylinderGeometry(0.095, 0.135, 1.32, 12);
    barrelGeo.rotateX(Math.PI / 2);
    const barrelMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.28,
      metalness: 0.78,
    });
    const muzzleGeo = new THREE.SphereGeometry(0.14, 12, 12);
    const muzzleMatL = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const muzzleMatR = new THREE.MeshBasicMaterial({ color: 0xf43f5e });
    const flashStarGeo = new THREE.OctahedronGeometry(0.32, 0);
    const flashMatL = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const flashMatR = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.ownedGeos.push(housingGeo, coreGlowGeo, barrelGeo, muzzleGeo, flashStarGeo);
    this.ownedMats.push(
      housingMat,
      coreGlowMat,
      barrelMat,
      muzzleMatL,
      muzzleMatR,
      flashMatL,
      flashMatR,
    );

    const housing = new THREE.Mesh(housingGeo, housingMat);
    const coreGlow = new THREE.Mesh(coreGlowGeo, coreGlowMat);
    coreGlow.position.set(0, 0.22, -0.04);

    this.barrelL = new THREE.Mesh(barrelGeo, barrelMat);
    this.barrelL.position.set(-0.34, 0.06, -0.58);
    this.barrelR = new THREE.Mesh(barrelGeo, barrelMat);
    this.barrelR.position.set(0.34, 0.06, -0.58);

    this.muzzleL = new THREE.Mesh(muzzleGeo, muzzleMatL);
    this.muzzleL.position.set(-0.34, 0.06, -1.25);
    this.muzzleR = new THREE.Mesh(muzzleGeo, muzzleMatR);
    this.muzzleR.position.set(0.34, 0.06, -1.25);

    this.muzzleFlashL = new THREE.Mesh(flashStarGeo, flashMatL);
    this.muzzleFlashL.position.copy(this.muzzleL.position);
    this.muzzleFlashL.visible = false;
    this.muzzleFlashR = new THREE.Mesh(flashStarGeo, flashMatR);
    this.muzzleFlashR.position.copy(this.muzzleR.position);
    this.muzzleFlashR.visible = false;

    this.cannonPitch.add(
      housing,
      coreGlow,
      this.barrelL,
      this.barrelR,
      this.muzzleL,
      this.muzzleR,
      this.muzzleFlashL,
      this.muzzleFlashR,
    );
    this.group.add(this.cannonGroup);

    // Twin world-space laser core beams + outer colored plasma sheaths + pulse rings + explosion shockwaves
    const beamGeo = new THREE.CylinderGeometry(0.065, 0.085, 1, 10);
    const beamAuraGeo = new THREE.CylinderGeometry(0.18, 0.24, 1, 12);
    const beamMatL = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const beamMatR = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const auraMatL = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const auraMatR = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const shockGeo = new THREE.RingGeometry(0.28, 0.58, 28);
    const cannonShockMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const cannonShockMat2 = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const crashShockMat = new THREE.MeshBasicMaterial({
      color: 0xff3b30,
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const fireballGeo = new THREE.SphereGeometry(0.52, 14, 14);
    const fireballMat = new THREE.MeshBasicMaterial({
      color: 0xfb923c,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const pulseRingGeo = new THREE.TorusGeometry(0.24, 0.045, 8, 18);
    const shieldSphereGeo = new THREE.SphereGeometry(
      SHIELD_RADIUS,
      36,
      20,
      0,
      Math.PI * 2,
      0,
      Math.PI * 0.5,
    );
    const shieldWireSphereGeo = new THREE.SphereGeometry(
      SHIELD_RADIUS + 0.018,
      16,
      9,
      0,
      Math.PI * 2,
      0,
      Math.PI * 0.5,
    );
    const shieldWireGeo = new THREE.WireframeGeometry(shieldWireSphereGeo);
    const shieldRimGeo = new THREE.TorusGeometry(SHIELD_RADIUS, 0.075, 10, 64);
    const shieldRippleGeo = new THREE.RingGeometry(0.18, 0.62, 24);
    const shieldShardGeo = new THREE.OctahedronGeometry(0.24, 0);
    const shieldMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const shieldWireMat = new THREE.LineBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.36,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const shieldRimMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const shieldRippleMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.ownedGeos.push(
      beamGeo,
      beamAuraGeo,
      shockGeo,
      fireballGeo,
      pulseRingGeo,
      shieldSphereGeo,
      shieldWireSphereGeo,
      shieldWireGeo,
      shieldRimGeo,
      shieldRippleGeo,
      shieldShardGeo,
    );
    this.ownedMats.push(
      beamMatL,
      beamMatR,
      auraMatL,
      auraMatR,
      cannonShockMat,
      cannonShockMat2,
      crashShockMat,
      fireballMat,
      shieldMat,
      shieldWireMat,
      shieldRimMat,
      shieldRippleMat,
    );

    this.beamL = new THREE.Mesh(beamGeo, beamMatL);
    this.beamR = new THREE.Mesh(beamGeo, beamMatR);
    this.beamAuraL = new THREE.Mesh(beamAuraGeo, auraMatL);
    this.beamAuraR = new THREE.Mesh(beamAuraGeo, auraMatR);
    this.beamL.visible = false;
    this.beamR.visible = false;
    this.beamAuraL.visible = false;
    this.beamAuraR.visible = false;

    this.cannonShockRing = new THREE.Mesh(shockGeo, cannonShockMat);
    this.cannonShockRing.visible = false;
    this.cannonShockRing2 = new THREE.Mesh(shockGeo, cannonShockMat2);
    this.cannonShockRing2.visible = false;
    this.crashShockRing = new THREE.Mesh(shockGeo, crashShockMat);
    this.crashShockRing.rotation.x = -Math.PI / 2;
    this.crashShockRing.visible = false;
    this.impactFireball = new THREE.Mesh(fireballGeo, fireballMat);
    this.impactFireball.visible = false;

    this.shieldDomeGroup.position.copy(this.shieldCenterWorld);
    this.shieldDomeGroup.visible = false;

    this.shieldArcMesh = new THREE.Mesh(shieldSphereGeo, shieldMat);
    this.shieldGridLines = new THREE.LineSegments(shieldWireGeo, shieldWireMat);
    this.shieldRimRing = new THREE.Mesh(shieldRimGeo, shieldRimMat);
    this.shieldRimRing.rotation.x = Math.PI / 2;
    this.shieldRimRing.position.y = 0.02;
    this.shieldImpactRipple = new THREE.Mesh(shieldRippleGeo, shieldRippleMat);
    this.shieldImpactRipple.visible = false;

    this.shieldDomeGroup.add(
      this.shieldArcMesh,
      this.shieldGridLines,
      this.shieldRimRing,
      this.shieldImpactRipple,
    );

    for (let i = 0; i < 16; i++) {
      const shardMat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0x38bdf8 : 0xf43f5e,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.ownedMats.push(shardMat);
      const shardMesh = new THREE.Mesh(shieldShardGeo, shardMat);
      shardMesh.scale.set(1.25, 0.16, 0.9);
      shardMesh.visible = false;
      this.shieldDomeGroup.add(shardMesh);
      this.shieldShatterShards.push({
        mesh: shardMesh,
        velocity: new THREE.Vector3(),
        spin: new THREE.Vector3(),
        life: 0,
        maxLife: 0.8,
      });
    }

    this.group.add(
      this.beamL,
      this.beamR,
      this.beamAuraL,
      this.beamAuraR,
      this.cannonShockRing,
      this.cannonShockRing2,
      this.crashShockRing,
      this.impactFireball,
      this.shieldDomeGroup,
    );

    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.ownedMats.push(mat);
      const ring = new THREE.Mesh(pulseRingGeo, mat);
      ring.visible = false;
      this.beamPulseRings.push(ring);
      this.beamPulsePhases.push(0);
      this.group.add(ring);
    }
  }

  private buildRhythmDefensePool(): void {
    // 1. Sculpted craggy asteroid geometry (deterministic organic displacements)
    const asteroidGeo = new THREE.DodecahedronGeometry(0.36, 1);
    const pos = asteroidGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const factor = 0.82 + 0.36 * (0.5 + 0.5 * Math.sin(vx * 7.3 + vy * 11.1 + vz * 5.7));
      pos.setXYZ(i, vx * factor, vy * factor, vz * factor);
    }
    asteroidGeo.computeVertexNormals();

    const haloGeo = new THREE.IcosahedronGeometry(0.45, 1);
    const tailOuterGeo = new THREE.ConeGeometry(0.34, 1.95, 10, 1, true);
    tailOuterGeo.translate(0, 0.975, 0);
    const tailInnerGeo = new THREE.ConeGeometry(0.17, 1.35, 8, 1, true);
    tailInnerGeo.translate(0, 0.675, 0);
    const holdRingGeo = new THREE.TorusGeometry(0.62, 0.065, 8, 24);
    const targetRingGeo = new THREE.RingGeometry(0.54, 0.66, 24);
    const debrisGeo = new THREE.TetrahedronGeometry(0.16, 0);
    const fatalMeteorMat = new THREE.MeshStandardMaterial({
      color: 0x7c2d12,
      emissive: 0xff3b30,
      emissiveIntensity: 1.4,
      roughness: 0.62,
      metalness: 0.2,
    });

    this.ownedGeos.push(
      asteroidGeo,
      haloGeo,
      tailOuterGeo,
      tailInnerGeo,
      holdRingGeo,
      targetRingGeo,
      debrisGeo,
    );
    this.ownedMats.push(fatalMeteorMat);

    this.fatalCrashMeteor = new THREE.Mesh(asteroidGeo, fatalMeteorMat);
    this.fatalCrashMeteor.scale.setScalar(1.55);
    this.fatalCrashMeteor.visible = false;
    this.group.add(this.fatalCrashMeteor);

    // Orient tails backwards along incoming sky descent trajectory (-dx, -dy, -dz)
    const trailDir = new THREE.Vector3(-0.45, 2.65, -2.95).normalize();

    for (let i = 0; i < 22; i++) {
      const group = new THREE.Group();
      group.visible = false;

      const rockMat = new THREE.MeshStandardMaterial({
        color: 0x572613,
        emissive: 0xea580c,
        emissiveIntensity: 0.72,
        roughness: 0.75,
        metalness: 0.15,
      });
      const haloMat = new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.32,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const tailOuterMat = new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.62,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const tailInnerMat = new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.86,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const holdRingMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.9,
      });
      const targetLockMat = new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.ownedMats.push(rockMat, haloMat, tailOuterMat, tailInnerMat, holdRingMat, targetLockMat);

      const rock = new THREE.Mesh(asteroidGeo, rockMat);
      const halo = new THREE.Mesh(haloGeo, haloMat);
      const tailOuter = new THREE.Mesh(tailOuterGeo, tailOuterMat);
      tailOuter.quaternion.setFromUnitVectors(this.upAxis, trailDir);
      const tailInner = new THREE.Mesh(tailInnerGeo, tailInnerMat);
      tailInner.quaternion.setFromUnitVectors(this.upAxis, trailDir);
      const holdRing = new THREE.Mesh(holdRingGeo, holdRingMat);
      holdRing.rotation.x = Math.PI * 0.32;
      holdRing.visible = false;
      const targetLockRing = new THREE.Mesh(targetRingGeo, targetLockMat);
      targetLockRing.visible = false;

      group.add(rock, halo, tailOuter, tailInner, holdRing, targetLockRing);
      this.group.add(group);
      this.meteorPool.push({
        group,
        rock,
        halo,
        tailOuter,
        tailInner,
        holdRing,
        targetLockRing,
        tileId: -1,
        lane: 0,
        rotSpeed: 2.2 + (i % 4) * 0.55,
      });
    }

    for (let i = 0; i < 28; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x7c2d12,
        emissive: 0xf97316,
        emissiveIntensity: 0.9,
        roughness: 0.55,
        metalness: 0.2,
      });
      this.ownedMats.push(mat);
      const mesh = new THREE.Mesh(debrisGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.shatterDebrisPool.push({
        mesh,
        velocity: new THREE.Vector3(),
        spin: new THREE.Vector3(),
        life: 0,
        maxLife: 0.7,
      });
    }
  }

  syncRhythmMeteors(tiles: readonly RhythmTile[], dt: number, timeSec: number): void {
    if (!this.cannonGroup.visible || tiles.length === 0) {
      this.activeMeteorPos.clear();
      this.lastLaneMeteorValid.fill(false);
      for (const slot of this.meteorPool) {
        slot.group.visible = false;
        slot.tileId = -1;
      }
      return;
    }

    const tileById = new Map<number, RhythmTile>();
    for (const tile of tiles) {
      tileById.set(tile.id, tile);
    }

    // Release slots whose tile is gone
    const assignedIds = new Set<number>();
    for (const slot of this.meteorPool) {
      if (slot.tileId !== -1 && tileById.has(slot.tileId)) {
        assignedIds.add(slot.tileId);
      } else {
        slot.group.visible = false;
        slot.tileId = -1;
      }
    }

    // Assign unassigned visible tiles into free slots
    for (const tile of tiles) {
      if (assignedIds.has(tile.id)) continue;
      const freeSlot = this.meteorPool.find((s) => s.tileId === -1);
      if (!freeSlot) break;
      freeSlot.tileId = tile.id;
      freeSlot.lane = tile.lane;
      assignedIds.add(tile.id);
    }

    this.activeMeteorPos.clear();
    this.lastLaneMeteorValid.fill(false);
    this.meteorEmberCooldown -= dt;
    const emitEmbers = this.meteorEmberCooldown <= 0;
    if (emitEmbers) this.meteorEmberCooldown = 0.095;

    for (const slot of this.meteorPool) {
      if (slot.tileId === -1) continue;
      const tile = tileById.get(slot.tileId);
      if (!tile) {
        slot.group.visible = false;
        slot.tileId = -1;
        continue;
      }

      const safeLane = Math.max(0, Math.min(4, tile.lane));
      const colHex = LANE_CANNON_COLORS[safeLane];
      const p = tile.holding ? 0.94 : THREE.MathUtils.clamp(tile.progress, 0, 1.18);
      const jitter = tile.holding ? 0.14 : 0;
      const jx = jitter ? Math.sin(timeSec * 52 + tile.id) * jitter : 0;
      const jy = jitter ? Math.cos(timeSec * 47 + tile.id * 2) * jitter * 0.7 : 0;

      const targetY = this.shieldCollapsed ? 2.95 : 4.15;
      const targetZ = this.shieldCollapsed
        ? RHYTHM_STAGE_CENTER.z - 0.25
        : RHYTHM_STAGE_CENTER.z - 1.35;
      const x = this.laneWorldX(safeLane) + (1 - p) * -0.45 + jx;
      const y = THREE.MathUtils.lerp(6.8, targetY, p) + jy;
      const z = THREE.MathUtils.lerp(RHYTHM_STAGE_CENTER.z - 4.3, targetZ, p);

      slot.group.visible = true;
      slot.group.position.set(x, y, z);

      const megaPulse = tile.holding ? 1 + 0.16 * Math.sin(timeSec * 28) : 1;
      const scale = (tile.isHold ? 1.24 : 0.92) * megaPulse;
      slot.group.scale.setScalar(scale);

      slot.rock.rotation.x += dt * slot.rotSpeed;
      slot.rock.rotation.y += dt * slot.rotSpeed * 1.25;
      slot.rock.material.emissiveIntensity = tile.holding
        ? 1.1 + tile.holdRatio * 1.3
        : 0.75 + p * 0.45;
      slot.halo.material.color.setHex(tile.holding ? colHex : 0xf97316);
      slot.halo.material.opacity = tile.holding ? 0.54 : 0.32;

      const flameFlicker = 0.86 + 0.24 * Math.sin(timeSec * 26 + slot.tileId * 1.7);
      slot.tailOuter.scale.set(flameFlicker, 0.9 + 0.25 * flameFlicker, flameFlicker);
      slot.tailInner.scale.set(flameFlicker, flameFlicker * 1.05, flameFlicker);

      slot.holdRing.visible = tile.isHold;
      if (tile.isHold) {
        slot.holdRing.material.color.setHex(colHex);
        slot.holdRing.rotation.z += dt * (tile.holding ? 7.5 : 2.6);
        slot.holdRing.scale.setScalar(tile.holding ? 1.1 + 0.14 * Math.sin(timeSec * 30) : 1);
      }

      const showLock = p >= 0.65 && !tile.holding;
      slot.targetLockRing.visible = showLock;
      if (showLock) {
        slot.targetLockRing.material.color.setHex(colHex);
        slot.targetLockRing.rotation.z += dt * 3.8;
        const lockPulse = 0.92 + 0.12 * Math.sin(timeSec * 16);
        slot.targetLockRing.scale.setScalar(lockPulse);
      }

      this.activeMeteorPos.set(tile.id, slot.group.position.clone());
      this.lastLaneMeteorPos[safeLane].copy(slot.group.position);
      this.lastLaneMeteorValid[safeLane] = true;

      if (emitEmbers) {
        this.particles.emitBurst(x, y, z, 0xf97316, 2, 1.4, 1.0, 0.3, 0.55);
      }
    }
  }

  private computeDomeSurfaceImpact(lane: number): {
    point: THREE.Vector3;
    normal: THREE.Vector3;
  } {
    const safeLane = Math.max(0, Math.min(4, lane));
    this.laneSkyTarget(safeLane, this.beamEndVec);
    this.shieldHitNormal.subVectors(this.beamEndVec, this.shieldCenterWorld);
    if (this.shieldHitNormal.lengthSq() < 0.01) {
      this.shieldHitNormal.set(0, 1, -0.2);
    } else {
      this.shieldHitNormal.normalize();
    }
    this.shieldHitNormal.y = Math.max(0.38, this.shieldHitNormal.y);
    this.shieldHitNormal.normalize();
    this.shieldHitPoint
      .copy(this.shieldCenterWorld)
      .addScaledVector(this.shieldHitNormal, SHIELD_RADIUS + 0.08);
    return {
      point: this.shieldHitPoint,
      normal: this.shieldHitNormal,
    };
  }

  private spawnOutwardDebris(
    origin: THREE.Vector3,
    normal: THREE.Vector3,
    colHex: number,
    count: number,
    speed: number,
  ): void {
    let spawned = 0;
    for (const shard of this.shatterDebrisPool) {
      if (shard.life > 0) continue;
      shard.life = 0.55 + (spawned % 4) * 0.11;
      shard.maxLife = shard.life;
      shard.mesh.visible = true;
      shard.mesh.position.copy(origin);
      shard.mesh.scale.setScalar(0.85 + (spawned % 3) * 0.32);
      shard.mesh.material.emissive.setHex(colHex);
      const theta = (spawned / Math.max(1, count)) * Math.PI * 2 + Math.sin(spawned * 2.1) * 0.4;
      const horiz = speed * (0.55 + (spawned % 5) * 0.14);
      const outward = speed * (0.45 + (spawned % 3) * 0.2);
      shard.velocity.set(
        normal.x * outward + Math.cos(theta) * horiz,
        Math.max(speed * 0.35, normal.y * outward + speed * 0.3),
        normal.z * outward + Math.sin(theta) * horiz,
      );
      shard.spin.set(5 + spawned * 0.9, 7 + spawned * 0.7, 4 + spawned * 1.1);
      spawned++;
      if (spawned >= count) break;
    }
  }

  private spawnShatterDebris(
    origin: THREE.Vector3,
    colHex: number,
    count: number,
    speed: number,
  ): void {
    this.spawnOutwardDebris(origin, this.upAxis, colHex, count, speed);
  }

  private aimTwinBeamsAtTarget(target: THREE.Vector3): void {
    this.cannonTurret.rotation.y = this.cannonTargetYaw;
    this.cannonPitch.rotation.x = this.cannonTargetPitch;
    this.cannonGroup.updateMatrixWorld(true);

    const pairs: [THREE.Mesh, THREE.Mesh, THREE.Mesh][] = [
      [this.muzzleL, this.beamL, this.beamAuraL],
      [this.muzzleR, this.beamR, this.beamAuraR],
    ];
    for (const [muzzle, beam, aura] of pairs) {
      muzzle.getWorldPosition(this.beamStartVec);
      this.beamMidVec.addVectors(this.beamStartVec, target).multiplyScalar(0.5);
      this.beamDirVec.subVectors(target, this.beamStartVec);
      const len = Math.max(0.1, this.beamDirVec.length());
      this.beamDirVec.normalize();
      for (const cyl of [beam, aura]) {
        cyl.position.copy(this.beamMidVec);
        cyl.scale.set(1, len, 1);
        cyl.quaternion.setFromUnitVectors(this.upAxis, this.beamDirVec);
        cyl.visible = true;
      }
    }

    this.muzzleL.getWorldPosition(this.beamStartVec);
    this.muzzleR.getWorldPosition(this.beamPulseOrigin);
    this.beamPulseOrigin.add(this.beamStartVec).multiplyScalar(0.5);
    this.beamPulseTarget.copy(target);
  }

  fireDualCannon(lane: number, perfect: boolean, isHold = false, meteorId?: number): void {
    const safeLane = Math.max(0, Math.min(4, lane));
    const colHex = LANE_CANNON_COLORS[safeLane];
    this.activeBeamColor = colHex;

    const livePos = meteorId !== undefined ? this.activeMeteorPos.get(meteorId) : undefined;
    if (livePos) {
      this.beamEndVec.copy(livePos);
    } else if (this.lastLaneMeteorValid[safeLane]) {
      this.beamEndVec.copy(this.lastLaneMeteorPos[safeLane]);
    } else {
      this.laneSkyTarget(safeLane, this.beamEndVec);
    }
    const target = this.beamEndVec;

    const dx = target.x - this.cannonGroup.position.x;
    const dz = target.z - this.cannonGroup.position.z;
    const dy = target.y - (this.cannonGroup.position.y + 0.42);
    const horiz = Math.max(0.1, Math.hypot(dx, dz));
    this.cannonTargetYaw = Math.atan2(-dx, -dz);
    this.cannonTargetPitch = Math.atan2(dy, horiz);
    this.cannonYaw = this.cannonTargetYaw;
    this.cannonPitchAngle = this.cannonTargetPitch;
    this.cannonRecoil = 0.34;
    this.cannonBeamFlash = isHold ? 0.28 : 0.22;

    this.beamL.material.color.setHex(0xffffff);
    this.beamR.material.color.setHex(0xffffff);
    this.beamAuraL.material.color.setHex(colHex);
    this.beamAuraR.material.color.setHex(colHex);
    this.beamAuraL.material.opacity = 0.54;
    this.beamAuraR.material.opacity = 0.54;
    this.muzzleL.material.color.setHex(colHex);
    this.muzzleR.material.color.setHex(colHex);
    this.muzzleFlashL.visible = true;
    this.muzzleFlashR.visible = true;
    this.muzzleFlashR.material.color.setHex(colHex);
    this.aimTwinBeamsAtTarget(target);

    for (let i = 0; i < this.beamPulseRings.length; i++) {
      this.beamPulsePhases[i] = -(i * 0.16);
      this.beamPulseRings[i].material.color.setHex(i % 2 === 0 ? 0xffffff : colHex);
      this.beamPulseRings[i].visible = true;
    }

    this.cannonFlashLight.color.setHex(colHex);
    this.cannonFlashLight.intensity = perfect ? 6.5 : 4.8;

    this.impactFireball.position.copy(target);
    this.impactFireball.scale.setScalar(perfect ? 0.9 : 0.68);
    this.impactFireball.material.color.setHex(perfect ? 0xfef08a : colHex);
    this.impactFireball.material.opacity = 0.94;
    this.impactFireball.visible = true;
    this.fireballLife = 0.28;

    this.cannonShockRing.position.copy(target);
    this.cannonShockRing.lookAt(this.cannonGroup.position);
    this.cannonShockRing.scale.setScalar(0.65);
    this.cannonShockRing.material.color.setHex(colHex);
    this.cannonShockRing.material.opacity = 0.96;
    this.cannonShockRing.visible = true;

    this.cannonShockRing2.position.copy(target);
    this.cannonShockRing2.rotation.set(Math.PI * 0.48, 0.35, 0);
    this.cannonShockRing2.scale.setScalar(0.5);
    this.cannonShockRing2.material.opacity = 0.88;
    this.cannonShockRing2.visible = true;
    this.cannonShockLife = 0.36;

    this.shieldArcMesh.material.color.setHex(colHex);
    this.shieldGridLines.material.color.setHex(0xffffff);
    this.shieldRimRing.material.color.setHex(colHex);
    this.shieldPulseLife = 0.25;

    this.spawnShatterDebris(target, colHex, perfect ? 12 : 9, perfect ? 6.8 : 5.4);
    this.particles.emitBurst(target.x, target.y, target.z, colHex, perfect ? 24 : 15, 7.2, 3.4, 0.9, 1.4);
    this.particles.emitBurst(target.x, target.y, target.z, 0xffffff, 9, 4.2, 2.0, 0.55, 1.0);
    this.stagePulse.trigger(perfect ? 1 : 0.78);
  }

  setHoldCannonLanes(lanes: readonly number[]): void {
    this.holdCannonLanes = lanes;
    if (lanes.length > 0) {
      const activeLane = Math.max(0, Math.min(4, lanes[lanes.length - 1]));
      this.activeBeamColor = LANE_CANNON_COLORS[activeLane];
      const target = this.lastLaneMeteorValid[activeLane]
        ? this.lastLaneMeteorPos[activeLane]
        : this.laneSkyTarget(activeLane, this.beamEndVec);
      const dx = target.x - this.cannonGroup.position.x;
      const dz = target.z - this.cannonGroup.position.z;
      const dy = target.y - (this.cannonGroup.position.y + 0.42);
      this.cannonTargetYaw = Math.atan2(-dx, -dz);
      this.cannonTargetPitch = Math.atan2(dy, Math.max(0.1, Math.hypot(dx, dz)));
    }
  }

  triggerShieldImpact(lane: number, severity: ShieldImpactSeverity): void {
    const safeLane = Math.max(0, Math.min(4, lane));
    const { point, normal } = this.computeDomeSurfaceImpact(safeLane);
    const impactX = this.laneWorldX(safeLane);
    const impactZ = RHYTHM_STAGE_CENTER.z + 1.15;

    if (severity === 'graze') {
      this.shieldImpactRipple.position.copy(normal).multiplyScalar(SHIELD_RADIUS + 0.06);
      this.shieldImpactRipple.quaternion.setFromUnitVectors(this.forwardAxis, normal);
      this.shieldImpactRipple.scale.setScalar(0.55);
      this.shieldImpactRipple.material.color.setHex(0xfbbf24);
      this.shieldImpactRipple.material.opacity = 0.88;
      this.shieldImpactRipple.visible = true;
      this.shieldRippleLife = 0.32;

      this.shieldArcMesh.material.color.setHex(0xfbbf24);
      this.shieldGridLines.material.color.setHex(0xfef08a);
      this.shieldRimRing.material.color.setHex(0xfbbf24);
      this.shieldPulseLife = 0.28;
      this.cannonFlashLight.color.setHex(0xfbbf24);
      this.cannonFlashLight.intensity = 3.2;

      this.spawnOutwardDebris(point, normal, 0xfbbf24, 7, 5.2);
      this.particles.emitBurst(point.x, point.y, point.z, 0xfbbf24, 12, 4.8, 2.6, 0.55, 0.9);
      return;
    }

    if (severity === 'impact') {
      this.shieldImpactRipple.position.copy(normal).multiplyScalar(SHIELD_RADIUS + 0.08);
      this.shieldImpactRipple.quaternion.setFromUnitVectors(this.forwardAxis, normal);
      this.shieldImpactRipple.scale.setScalar(0.85);
      this.shieldImpactRipple.material.color.setHex(0xf97316);
      this.shieldImpactRipple.material.opacity = 0.96;
      this.shieldImpactRipple.visible = true;
      this.shieldRippleLife = 0.46;

      this.impactFireball.position.copy(point);
      this.impactFireball.scale.setScalar(0.85);
      this.impactFireball.material.color.setHex(0xf97316);
      this.impactFireball.material.opacity = 0.94;
      this.impactFireball.visible = true;
      this.fireballLife = 0.28;

      this.shieldArcMesh.material.color.setHex(0xef4444);
      this.shieldGridLines.material.color.setHex(0xfef08a);
      this.shieldRimRing.material.color.setHex(0xef4444);
      this.shieldPulseLife = 0.45;
      this.cannonFlashLight.color.setHex(0xff6b35);
      this.cannonFlashLight.intensity = 5.6;

      this.spawnOutwardDebris(point, normal, 0xf97316, 16, 7.4);
      this.particles.emitBurst(point.x, point.y, point.z, 0xf97316, 22, 6.4, 4.2, 0.85, 1.25);
      this.particles.emitBurst(point.x, point.y, point.z, 0xfacc15, 10, 4.8, 3.2, 0.65, 1.0);
      return;
    }

    if (severity === 'break') {
      // Shield absorbs the final blow and shatters; meteor breaks on the dying barrier and does NOT enter
      this.shieldCollapsed = true;
      this.shieldArcMesh.visible = false;
      this.shieldGridLines.visible = false;
      this.shieldRimRing.visible = false;
      this.shieldImpactRipple.visible = false;
      this.shieldRippleLife = 0;
      this.fatalCrashActive = false;
      this.fatalCrashMeteor.visible = false;
      this.crashShockRing.visible = false;

      this.impactFireball.position.copy(point);
      this.impactFireball.scale.setScalar(1.1);
      this.impactFireball.material.color.setHex(0x38bdf8);
      this.impactFireball.material.opacity = 0.96;
      this.impactFireball.visible = true;
      this.fireballLife = 0.32;

      for (let i = 0; i < this.shieldShatterShards.length; i++) {
        const shard = this.shieldShatterShards[i];
        const phi = 0.2 + ((i % 4) / 4) * 1.1;
        const theta = (i / this.shieldShatterShards.length) * Math.PI * 2;
        const nx = Math.cos(phi) * Math.cos(theta);
        const ny = Math.sin(phi);
        const nz = Math.cos(phi) * Math.sin(theta);
        shard.life = 0.72 + (i % 3) * 0.14;
        shard.maxLife = shard.life;
        shard.mesh.visible = true;
        shard.mesh.position.set(nx * SHIELD_RADIUS, ny * SHIELD_RADIUS, nz * SHIELD_RADIUS);
        shard.mesh.scale.set(1.3, 0.18, 0.95);
        shard.velocity.set(nx * 6.8, ny * 5.2 + 2.0, nz * 6.8);
        shard.spin.set(4 + i * 0.6, 5 + i * 0.4, 3 + i * 0.7);
      }

      this.cannonFlashLight.color.setHex(0x38bdf8);
      this.cannonFlashLight.intensity = 7.0;

      this.spawnOutwardDebris(point, normal, 0xf97316, 18, 7.8);
      this.particles.emitBurst(point.x, point.y, point.z, 0xf97316, 26, 7.0, 4.8, 0.95, 1.35);
      this.particles.emitBurst(point.x, point.y, point.z, 0x38bdf8, 22, 6.8, 4.4, 0.9, 1.3);
      return;
    }

    // Fatal meteor entry while unshielded: plunges from sky straight onto the exposed stage floor
    this.shieldCollapsed = true;
    this.shieldArcMesh.visible = false;
    this.shieldGridLines.visible = false;
    this.shieldRimRing.visible = false;
    this.shieldImpactRipple.visible = false;
    this.shieldRippleLife = 0;

    this.laneSkyTarget(safeLane, this.fatalCrashStart);
    this.fatalCrashStart.y = 5.4;
    this.fatalCrashEnd.set(impactX, 0.4, impactZ);
    this.fatalCrashElapsed = 0;
    this.fatalCrashDuration = 0.34;
    this.fatalCrashActive = true;
    this.fatalCrashMeteor.position.copy(this.fatalCrashStart);
    this.fatalCrashMeteor.visible = true;

    this.crashShockRing.position.set(impactX, 0.28, impactZ);
    this.crashShockRing.scale.setScalar(1.9);
    this.crashShockRing.material.opacity = 0.96;
    this.crashShockRing.visible = true;
    this.crashShockLife = 0.68;

    this.cannonFlashLight.color.setHex(0xff3b30);
    this.cannonFlashLight.intensity = 8.0;

    this.spawnOutwardDebris(
      new THREE.Vector3(impactX, 0.75, impactZ),
      this.upAxis,
      0xf97316,
      22,
      8.5,
    );

    this.particles.emitBurst(impactX, 0.75, impactZ, 0xff3b30, 36, 7.5, 6.0, 1.15, 1.65);
    this.particles.emitBurst(impactX, 0.95, impactZ, 0xfacc15, 20, 5.2, 4.5, 0.9, 1.35);
    this.particles.emitBurst(
      RHYTHM_STAGE_CENTER.x,
      1.2,
      RHYTHM_STAGE_CENTER.z + 1.4,
      0xff4500,
      32,
      9.0,
      7.5,
      1.4,
      1.9,
    );
  }

  triggerMeteorCrash(lane: number, fatal: boolean): void {
    this.triggerShieldImpact(lane, fatal ? 'fatal' : 'impact');
  }

  private updateDualCannon(dt: number, timeSec: number): void {
    if (!this.cannonGroup.visible) return;

    const rotBlend = 1 - Math.exp(-dt * 22);
    this.cannonYaw += (this.cannonTargetYaw - this.cannonYaw) * rotBlend;
    this.cannonPitchAngle += (this.cannonTargetPitch - this.cannonPitchAngle) * rotBlend;
    this.cannonTurret.rotation.y = this.cannonYaw;
    this.cannonPitch.rotation.x = this.cannonPitchAngle;

    const holding = this.holdCannonLanes.length > 0;
    this.cannonBaseRing.rotation.z += dt * (holding ? 6.5 : 1.8);
    this.cannonFlashLight.intensity = Math.max(0, this.cannonFlashLight.intensity - dt * 19);

    this.cannonRecoil = Math.max(0, this.cannonRecoil - dt * 2.1);
    this.barrelL.position.z = -0.58 + this.cannonRecoil;
    this.barrelR.position.z = -0.58 + this.cannonRecoil;
    this.muzzleL.position.z = -1.25 + this.cannonRecoil;
    this.muzzleR.position.z = -1.25 + this.cannonRecoil;
    this.muzzleFlashL.position.z = -1.28 + this.cannonRecoil;
    this.muzzleFlashR.position.z = -1.28 + this.cannonRecoil;

    if (holding) {
      const activeLane = Math.max(0, Math.min(4, this.holdCannonLanes[this.holdCannonLanes.length - 1]));
      const target = this.lastLaneMeteorValid[activeLane]
        ? this.lastLaneMeteorPos[activeLane]
        : this.laneSkyTarget(activeLane, this.beamEndVec);
      const pulse = 1.2 + 0.38 * Math.sin(timeSec * 36);
      this.beamL.material.color.setHex(0xffffff);
      this.beamR.material.color.setHex(0xffffff);
      this.beamAuraL.material.color.setHex(this.activeBeamColor);
      this.beamAuraR.material.color.setHex(this.activeBeamColor);
      this.beamL.material.opacity = 0.96;
      this.beamR.material.opacity = 0.96;
      this.beamAuraL.material.opacity = 0.52;
      this.beamAuraR.material.opacity = 0.52;
      this.aimTwinBeamsAtTarget(target);
      this.beamL.scale.x = pulse;
      this.beamL.scale.z = pulse;
      this.beamR.scale.x = pulse * 0.92;
      this.beamR.scale.z = pulse * 0.92;
      this.beamAuraL.scale.x = pulse * 1.28;
      this.beamAuraL.scale.z = pulse * 1.28;
      this.beamAuraR.scale.x = pulse * 1.28;
      this.beamAuraR.scale.z = pulse * 1.28;
      this.muzzleL.scale.setScalar(1.42);
      this.muzzleR.scale.setScalar(1.42);
      this.muzzleFlashL.visible = true;
      this.muzzleFlashR.visible = true;
      this.muzzleFlashL.rotation.z += dt * 18;
      this.muzzleFlashR.rotation.z -= dt * 18;
      this.muzzleFlashL.scale.setScalar(0.85 + 0.35 * Math.sin(timeSec * 38));
      this.muzzleFlashR.scale.setScalar(0.85 + 0.35 * Math.cos(timeSec * 38));
      this.cannonFlashLight.color.setHex(this.activeBeamColor);
      this.cannonFlashLight.intensity = Math.max(this.cannonFlashLight.intensity, 3.4);

      this.holdSparkCooldown -= dt;
      if (this.holdSparkCooldown <= 0) {
        this.holdSparkCooldown = 0.085;
        this.particles.emitBurst(target.x, target.y, target.z, this.activeBeamColor, 5, 4.4, 2.2, 0.7, 1.05);
      }
    } else if (this.cannonBeamFlash > 0) {
      this.cannonBeamFlash = Math.max(0, this.cannonBeamFlash - dt);
      const alpha = Math.min(1, this.cannonBeamFlash / 0.22);
      this.beamL.material.opacity = alpha;
      this.beamR.material.opacity = alpha;
      this.beamAuraL.material.opacity = alpha * 0.54;
      this.beamAuraR.material.opacity = alpha * 0.54;
      this.muzzleL.scale.setScalar(1 + alpha * 0.7);
      this.muzzleR.scale.setScalar(1 + alpha * 0.7);
      this.muzzleFlashL.scale.setScalar(0.4 + alpha * 0.95);
      this.muzzleFlashR.scale.setScalar(0.4 + alpha * 0.95);
      this.muzzleFlashL.rotation.z += dt * 22;
      this.muzzleFlashR.rotation.z -= dt * 22;
      const vis = alpha > 0.02;
      this.beamL.visible = vis;
      this.beamR.visible = vis;
      this.beamAuraL.visible = vis;
      this.beamAuraR.visible = vis;
      this.muzzleFlashL.visible = vis;
      this.muzzleFlashR.visible = vis;
    } else {
      this.beamL.visible = false;
      this.beamR.visible = false;
      this.beamAuraL.visible = false;
      this.beamAuraR.visible = false;
      this.muzzleFlashL.visible = false;
      this.muzzleFlashR.visible = false;
      this.muzzleL.scale.setScalar(1);
      this.muzzleR.scale.setScalar(1);
    }

    // Stream energy rings down the dual laser trajectory
    const beamsActive = holding || this.cannonBeamFlash > 0.02;
    this.beamDirVec.subVectors(this.beamPulseTarget, this.beamPulseOrigin);
    if (this.beamDirVec.lengthSq() > 0.01) this.beamDirVec.normalize();
    for (let i = 0; i < this.beamPulseRings.length; i++) {
      const ring = this.beamPulseRings[i];
      if (!beamsActive) {
        ring.visible = false;
        continue;
      }
      this.beamPulsePhases[i] += dt * 4.4;
      if (holding && this.beamPulsePhases[i] > 1) {
        this.beamPulsePhases[i] -= 1.1;
      }
      const t = this.beamPulsePhases[i];
      if (t >= 0 && t <= 1) {
        ring.visible = true;
        ring.position.lerpVectors(this.beamPulseOrigin, this.beamPulseTarget, t);
        ring.lookAt(this.beamPulseTarget);
        const s = 0.8 + t * 0.65;
        ring.scale.setScalar(s);
        ring.material.opacity = Math.max(0, 1 - t * 0.55);
      } else {
        ring.visible = false;
      }
    }

    if (this.fireballLife > 0) {
      this.fireballLife = Math.max(0, this.fireballLife - dt);
      const ratio = 1 - this.fireballLife / 0.28;
      this.impactFireball.scale.setScalar(0.6 + ratio * 1.45);
      this.impactFireball.material.opacity = Math.max(0, (1 - ratio) * 0.92);
      this.impactFireball.visible = this.fireballLife > 0;
    }

    if (this.cannonShockLife > 0) {
      this.cannonShockLife = Math.max(0, this.cannonShockLife - dt);
      const ratio = 1 - this.cannonShockLife / 0.36;
      this.cannonShockRing.scale.setScalar(0.65 + ratio * 3.8);
      this.cannonShockRing.material.opacity = Math.max(0, 1 - ratio);
      this.cannonShockRing.visible = this.cannonShockLife > 0;

      this.cannonShockRing2.scale.setScalar(0.5 + ratio * 4.4);
      this.cannonShockRing2.material.opacity = Math.max(0, (1 - ratio) * 0.85);
      this.cannonShockRing2.visible = this.cannonShockLife > 0;
    }

    if (this.crashShockLife > 0) {
      this.crashShockLife = Math.max(0, this.crashShockLife - dt);
      const ratio = 1 - this.crashShockLife / 0.42;
      this.crashShockRing.scale.setScalar(0.85 + ratio * 4.8);
      this.crashShockRing.material.opacity = Math.max(0, 1 - ratio);
      this.crashShockRing.visible = this.crashShockLife > 0;
    }

    if (!this.shieldCollapsed) {
      const lowShieldFlicker =
        this.shieldHealthRatio <= 0.35
          ? 0.05 * Math.sin(timeSec * 22)
          : 0.035 * Math.sin(timeSec * 3.2);
      if (this.shieldPulseLife > 0) {
        this.shieldPulseLife = Math.max(0, this.shieldPulseLife - dt);
        const ratio = this.shieldPulseLife / 0.45;
        this.shieldArcMesh.material.opacity = 0.22 + Math.min(0.62, ratio * 0.55);
        this.shieldGridLines.material.opacity = 0.4 + Math.min(0.55, ratio * 0.52);
        this.shieldRimRing.material.opacity = 0.92;
        if (this.shieldPulseLife === 0) {
          this.shieldArcMesh.material.color.setHex(this.shieldBaseColor);
          this.shieldGridLines.material.color.setHex(this.shieldWireBaseColor);
          this.shieldRimRing.material.color.setHex(this.shieldBaseColor);
        }
      } else {
        this.shieldArcMesh.material.opacity = Math.max(0.12, 0.22 + lowShieldFlicker);
        this.shieldGridLines.material.opacity = Math.max(0.24, 0.36 + lowShieldFlicker * 1.4);
        this.shieldRimRing.material.opacity = Math.max(0.55, 0.85 + lowShieldFlicker);
      }
    }

    if (this.shieldRippleLife > 0) {
      this.shieldRippleLife = Math.max(0, this.shieldRippleLife - dt);
      const ratio = 1 - this.shieldRippleLife / 0.46;
      this.shieldImpactRipple.scale.setScalar(0.58 + ratio * 2.55);
      this.shieldImpactRipple.material.opacity = Math.max(0, (1 - ratio) * 0.92);
      this.shieldImpactRipple.visible = this.shieldRippleLife > 0;
    }

    for (const shard of this.shieldShatterShards) {
      if (shard.life <= 0) continue;
      shard.life = Math.max(0, shard.life - dt);
      if (shard.life === 0) {
        shard.mesh.visible = false;
        continue;
      }
      shard.velocity.y -= 12 * dt;
      shard.mesh.position.addScaledVector(shard.velocity, dt);
      shard.mesh.rotation.x += shard.spin.x * dt;
      shard.mesh.rotation.y += shard.spin.y * dt;
      shard.mesh.rotation.z += shard.spin.z * dt;
      const ratio = shard.life / shard.maxLife;
      shard.mesh.material.opacity = Math.max(0, ratio * 0.92);
    }

    if (this.fatalCrashActive) {
      this.fatalCrashElapsed += dt;
      const t = Math.min(1, this.fatalCrashElapsed / Math.max(0.01, this.fatalCrashDuration));
      const eased = t * t;
      this.fatalCrashMeteor.position.lerpVectors(this.fatalCrashStart, this.fatalCrashEnd, eased);
      this.fatalCrashMeteor.rotation.x += dt * 11;
      this.fatalCrashMeteor.rotation.y += dt * 14;
      if (t >= 1) {
        this.fatalCrashActive = false;
      }
    }

    // Update flying rock shatter debris
    for (const shard of this.shatterDebrisPool) {
      if (shard.life <= 0) continue;
      shard.life = Math.max(0, shard.life - dt);
      if (shard.life === 0) {
        shard.mesh.visible = false;
        continue;
      }
      shard.velocity.y -= 16 * dt;
      shard.mesh.position.addScaledVector(shard.velocity, dt);
      shard.mesh.rotation.x += shard.spin.x * dt;
      shard.mesh.rotation.y += shard.spin.y * dt;
      shard.mesh.rotation.z += shard.spin.z * dt;
      const ratio = shard.life / shard.maxLife;
      shard.mesh.scale.setScalar(Math.max(0.05, ratio * 1.1));
    }
  }

  update(
    dt: number,
    timeSec: number,
    playerX: number,
    playerZ: number,
    onStepMidi: (midi: number) => void,
    songBeat?: number,
  ): void {
    this.energyTarget = Math.max(0.2, this.energyTarget - dt * 0.55);
    this.danceEnergy += (this.energyTarget - this.danceEnergy) * (1 - Math.exp(-dt * 24));
    const radiansPerSecond = (this.bpm / 60) * Math.PI * 2;
    this.dancePhase = songBeat === undefined
      ? this.dancePhase + dt * radiansPerSecond
      : songBeat * Math.PI * 2;

    const accent = this.stagePulse.advance(dt, 0.065, 0.32);
    const sway = Math.sin(this.dancePhase) * this.danceEnergy;
    const lift = 0.035 * accent + 0.012 * sway;
    this.duet.update(dt);
    if (this.crowd.group.visible) this.crowd.update(dt, timeSec, this.dancePhase);
    this.updateDualCannon(dt, timeSec);
    this.podium.material.emissiveIntensity = 0.4 + 0.65 * accent + 0.1 * sway;
    this.podium.scale.set(1 + lift, 1, 1 + lift);
    this.danceRing.rotation.z = this.dancePhase * 0.24;
    this.danceRing.scale.setScalar(1 + lift * 1.5);
    this.danceRing.position.y = 0.36 + lift * 2;
    this.danceSpotRing.scale.setScalar(0.92 + 0.1 * accent + 0.04 * sway);
    this.danceSpotRing.material.opacity = 0.48 + 0.34 * accent + 0.08 * sway;

    // Update 3D key depressions and glow decay
    let steppedKey: PianoKey3D | null = null;
    for (const k of this.keys3D) {
      const previous = k.pulse.level;
      const stroke = k.pulse.advance(dt, 0.05, 0.23);
      if (previous || stroke) {
        // Tip the front edge down while keeping the rear close to its hinge.
        const travel = stroke * (k.spec.isBlack ? 0.055 : 0.07);
        k.mesh.position.y = k.restY - travel;
        k.mesh.rotation.x = travel / k.halfD;
        k.mat.emissive.lerpColors(k.restColor, k.noteColor, stroke);
        k.mat.emissiveIntensity = (k.spec.isBlack ? 0.14 : 0.08) + stroke * 1.45;
      }

      // Black keys sit on top, check them with priority if overlapping
      if (
        Math.abs(playerX - k.wx) <= k.halfW &&
        Math.abs(playerZ - k.wz) <= k.halfD
      ) {
        if (!steppedKey || k.spec.isBlack) {
          steppedKey = k;
        }
      }
    }

    if (steppedKey) {
      if (steppedKey.spec.midi !== this.lastSteppedMidi) {
        this.lastSteppedMidi = steppedKey.spec.midi;
        onStepMidi(steppedKey.spec.midi);
      }
    } else {
      this.lastSteppedMidi = null;
    }

    // Equalizer bar bounce
    for (let i = 0; i < this.eqBars.length; i++) {
      const b = this.eqBars[i];
      const idle = 0.18 + Math.sin(this.dancePhase * 0.5 + i) * 0.08;
      const level = idle + (1 - idle) * b.pulse.advance(dt, 0.06, 0.42);
      const h = 1.6 + level * 5.8;
      b.mesh.scale.y = h;
      b.mesh.position.y = h * 0.5;
      b.mat.emissiveIntensity = 0.45 + level * 0.9;
    }
  }

  dispose(): void {
    this.duet.dispose();
    this.crowd.dispose();
    this.group.parent?.remove(this.group);
    for (const geo of this.ownedGeos) geo.dispose();
    for (const mat of this.ownedMats) mat.dispose();
    this.ownedGeos.length = 0;
    this.ownedMats.length = 0;
  }
}
