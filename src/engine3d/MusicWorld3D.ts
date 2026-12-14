import * as THREE from 'three';
import { softBox } from './organicGeometry';
import { buildChromaticKeyboard, type InstrumentId, type PianoKeySpec } from '../domain/musicStudioLogic';
import type { ParticlePool } from './ParticlePool';
import type { PhysicsWorld } from './PhysicsWorld';
import { INSTRUMENT_ACCENTS } from './stageInstruments';
import { DuoInstruments3D } from './DuoInstruments3D';
import { RhythmCrowd3D } from './RhythmCrowd3D';

export const MUSIC_WORLD_CENTER = { x: 640, z: 0 } as const;
export const RHYTHM_STAGE_CENTER = { x: MUSIC_WORLD_CENTER.x + 0.8, z: -5.25 } as const;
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
  private cannonTurret!: THREE.Group;
  private cannonPitch!: THREE.Group;
  private barrelL!: THREE.Mesh;
  private barrelR!: THREE.Mesh;
  private muzzleL!: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  private muzzleR!: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  private beamL!: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>;
  private beamR!: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>;
  private cannonShockRing!: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private crashShockRing!: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private cannonYaw = 0;
  private cannonTargetYaw = 0;
  private cannonPitchAngle = 0.72;
  private cannonTargetPitch = 0.72;
  private cannonRecoil = 0;
  private cannonBeamFlash = 0;
  private cannonShockLife = 0;
  private crashShockLife = 0;
  private holdCannonLanes: readonly number[] = [];
  private holdSparkCooldown = 0;
  private activeBeamColor = 0x38bdf8;
  private readonly beamStartVec = new THREE.Vector3();
  private readonly beamEndVec = new THREE.Vector3();
  private readonly beamMidVec = new THREE.Vector3();
  private readonly beamDirVec = new THREE.Vector3();
  private readonly upAxis = new THREE.Vector3(0, 1, 0);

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

  setRhythmConcert(enabled: boolean): void {
    this.crowd.reset();
    this.crowd.group.visible = enabled;
    this.cannonGroup.visible = enabled;
    this.holdCannonLanes = [];
    this.cannonBeamFlash = 0;
    this.cannonShockLife = 0;
    this.crashShockLife = 0;
    this.beamL.visible = false;
    this.beamR.visible = false;
    this.cannonShockRing.visible = false;
    this.crashShockRing.visible = false;
    for (const bar of this.eqBars) bar.mesh.visible = !enabled;
  }

  reactCrowd(reaction: 'cheer' | 'gasp'): void {
    this.crowd.react(reaction);
  }

  getPlayerSpawn(): { x: number; z: number } {
    return { x: MUSIC_WORLD_CENTER.x - 4.5, z: -2.2 };
  }

  getCompanionPosition(): { x: number; z: number } {
    return { x: MUSIC_WORLD_CENTER.x + 5.2, z: -4.8 };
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
    const podGeo = new THREE.CylinderGeometry(2.5, 2.8, 0.35, 24);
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
    podium.position.set(comp.x, 0.17, comp.z);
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
    const baseRing = new THREE.Mesh(baseRingGeo, baseRingMat);
    baseRing.rotation.x = Math.PI / 2;
    baseRing.position.y = 0.28;
    this.cannonGroup.add(baseMesh, baseRing);

    this.cannonTurret = new THREE.Group();
    this.cannonTurret.position.y = 0.42;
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
    this.ownedGeos.push(housingGeo, coreGlowGeo, barrelGeo, muzzleGeo);
    this.ownedMats.push(housingMat, coreGlowMat, barrelMat, muzzleMatL, muzzleMatR);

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

    this.cannonPitch.add(housing, coreGlow, this.barrelL, this.barrelR, this.muzzleL, this.muzzleR);
    this.group.add(this.cannonGroup);

    // Twin world-space laser beams & impact shockwave rings
    const beamGeo = new THREE.CylinderGeometry(0.085, 0.11, 1, 10);
    const beamMatL = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const beamMatR = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const shockGeo = new THREE.RingGeometry(0.28, 0.56, 28);
    const cannonShockMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const crashShockMat = new THREE.MeshBasicMaterial({
      color: 0xff3b30,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.ownedGeos.push(beamGeo, shockGeo);
    this.ownedMats.push(beamMatL, beamMatR, cannonShockMat, crashShockMat);

    this.beamL = new THREE.Mesh(beamGeo, beamMatL);
    this.beamR = new THREE.Mesh(beamGeo, beamMatR);
    this.beamL.visible = false;
    this.beamR.visible = false;

    this.cannonShockRing = new THREE.Mesh(shockGeo, cannonShockMat);
    this.cannonShockRing.visible = false;
    this.crashShockRing = new THREE.Mesh(shockGeo, crashShockMat);
    this.crashShockRing.rotation.x = -Math.PI / 2;
    this.crashShockRing.visible = false;

    this.group.add(this.beamL, this.beamR, this.cannonShockRing, this.crashShockRing);
  }

  private laneSkyTarget(lane: number, out: THREE.Vector3): THREE.Vector3 {
    const safeLane = Math.max(0, Math.min(4, lane));
    return out.set(
      RHYTHM_STAGE_CENTER.x + (safeLane - 2) * 1.95,
      5.5,
      RHYTHM_STAGE_CENTER.z - 2.6,
    );
  }

  private aimTwinBeamsAtTarget(target: THREE.Vector3): void {
    this.cannonTurret.rotation.y = this.cannonTargetYaw;
    this.cannonPitch.rotation.x = this.cannonTargetPitch;
    this.cannonGroup.updateMatrixWorld(true);

    const pairs: [THREE.Mesh, THREE.Mesh][] = [
      [this.muzzleL, this.beamL],
      [this.muzzleR, this.beamR],
    ];
    for (const [muzzle, beam] of pairs) {
      muzzle.getWorldPosition(this.beamStartVec);
      this.beamMidVec.addVectors(this.beamStartVec, target).multiplyScalar(0.5);
      this.beamDirVec.subVectors(target, this.beamStartVec);
      const len = Math.max(0.1, this.beamDirVec.length());
      this.beamDirVec.normalize();
      beam.position.copy(this.beamMidVec);
      beam.scale.set(1, len, 1);
      beam.quaternion.setFromUnitVectors(this.upAxis, this.beamDirVec);
      beam.visible = true;
    }
  }

  fireDualCannon(lane: number, perfect: boolean, isHold = false): void {
    const safeLane = Math.max(0, Math.min(4, lane));
    const colHex = LANE_CANNON_COLORS[safeLane];
    this.activeBeamColor = colHex;
    const target = this.laneSkyTarget(safeLane, this.beamEndVec);
    if (perfect) target.y += 0.4;

    const dx = target.x - this.cannonGroup.position.x;
    const dz = target.z - this.cannonGroup.position.z;
    const dy = target.y - (this.cannonGroup.position.y + 0.42);
    const horiz = Math.max(0.1, Math.hypot(dx, dz));
    this.cannonTargetYaw = Math.atan2(-dx, -dz);
    this.cannonTargetPitch = Math.atan2(dy, horiz);
    this.cannonYaw = this.cannonTargetYaw;
    this.cannonPitchAngle = this.cannonTargetPitch;
    this.cannonRecoil = 0.28;
    this.cannonBeamFlash = isHold ? 0.24 : 0.18;

    this.beamL.material.color.setHex(colHex);
    this.beamR.material.color.setHex(0xffffff);
    this.muzzleL.material.color.setHex(colHex);
    this.muzzleR.material.color.setHex(colHex);
    this.aimTwinBeamsAtTarget(target);

    this.cannonShockRing.position.copy(target);
    this.cannonShockRing.lookAt(this.cannonGroup.position);
    this.cannonShockRing.scale.setScalar(0.6);
    this.cannonShockRing.material.color.setHex(colHex);
    this.cannonShockRing.material.opacity = 0.95;
    this.cannonShockRing.visible = true;
    this.cannonShockLife = 0.34;

    this.particles.emitBurst(target.x, target.y, target.z, colHex, perfect ? 20 : 12, 6.2, 3.0, 0.85, 1.35);
    this.particles.emitBurst(target.x, target.y, target.z, 0xffffff, 7, 3.5, 1.6, 0.5, 0.95);
    this.stagePulse.trigger(perfect ? 1 : 0.72);
  }

  setHoldCannonLanes(lanes: readonly number[]): void {
    this.holdCannonLanes = lanes;
    if (lanes.length > 0) {
      const activeLane = Math.max(0, Math.min(4, lanes[lanes.length - 1]));
      this.activeBeamColor = LANE_CANNON_COLORS[activeLane];
      const target = this.laneSkyTarget(activeLane, this.beamEndVec);
      const dx = target.x - this.cannonGroup.position.x;
      const dz = target.z - this.cannonGroup.position.z;
      const dy = target.y - (this.cannonGroup.position.y + 0.42);
      this.cannonTargetYaw = Math.atan2(-dx, -dz);
      this.cannonTargetPitch = Math.atan2(dy, Math.max(0.1, Math.hypot(dx, dz)));
    }
  }

  triggerMeteorCrash(lane: number, fatal: boolean): void {
    const safeLane = Math.max(0, Math.min(4, lane));
    const impactX = RHYTHM_STAGE_CENTER.x + (safeLane - 2) * 1.35;
    const impactZ = RHYTHM_STAGE_CENTER.z + 1.55;
    this.crashShockRing.position.set(impactX, 0.25, impactZ);
    this.crashShockRing.scale.setScalar(fatal ? 1.8 : 0.8);
    this.crashShockRing.material.opacity = 0.95;
    this.crashShockRing.visible = true;
    this.crashShockLife = fatal ? 0.65 : 0.4;

    this.particles.emitBurst(impactX, 0.75, impactZ, 0xff3b30, fatal ? 36 : 16, 7.5, 6.0, 1.15, 1.65);
    this.particles.emitBurst(impactX, 0.95, impactZ, 0xfacc15, fatal ? 20 : 8, 5.2, 4.5, 0.9, 1.35);
    if (fatal) {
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
  }

  private updateDualCannon(dt: number, timeSec: number): void {
    if (!this.cannonGroup.visible) return;

    const rotBlend = 1 - Math.exp(-dt * 22);
    this.cannonYaw += (this.cannonTargetYaw - this.cannonYaw) * rotBlend;
    this.cannonPitchAngle += (this.cannonTargetPitch - this.cannonPitchAngle) * rotBlend;
    this.cannonTurret.rotation.y = this.cannonYaw;
    this.cannonPitch.rotation.x = this.cannonPitchAngle;

    this.cannonRecoil = Math.max(0, this.cannonRecoil - dt * 2.1);
    this.barrelL.position.z = -0.58 + this.cannonRecoil;
    this.barrelR.position.z = -0.58 + this.cannonRecoil;
    this.muzzleL.position.z = -1.25 + this.cannonRecoil;
    this.muzzleR.position.z = -1.25 + this.cannonRecoil;

    const holding = this.holdCannonLanes.length > 0;
    if (holding) {
      const activeLane = Math.max(0, Math.min(4, this.holdCannonLanes[this.holdCannonLanes.length - 1]));
      const target = this.laneSkyTarget(activeLane, this.beamEndVec);
      const pulse = 1.15 + 0.35 * Math.sin(timeSec * 36);
      this.beamL.material.color.setHex(this.activeBeamColor);
      this.beamR.material.color.setHex(0xffffff);
      this.beamL.material.opacity = 0.94;
      this.beamR.material.opacity = 0.94;
      this.aimTwinBeamsAtTarget(target);
      this.beamL.scale.x = pulse;
      this.beamL.scale.z = pulse;
      this.beamR.scale.x = pulse * 0.9;
      this.beamR.scale.z = pulse * 0.9;
      this.muzzleL.scale.setScalar(1.35);
      this.muzzleR.scale.setScalar(1.35);

      this.holdSparkCooldown -= dt;
      if (this.holdSparkCooldown <= 0) {
        this.holdSparkCooldown = 0.085;
        this.particles.emitBurst(target.x, target.y, target.z, this.activeBeamColor, 5, 4.2, 2.0, 0.65, 1.0);
      }
    } else if (this.cannonBeamFlash > 0) {
      this.cannonBeamFlash = Math.max(0, this.cannonBeamFlash - dt);
      const alpha = Math.min(1, this.cannonBeamFlash / 0.18);
      this.beamL.material.opacity = alpha;
      this.beamR.material.opacity = alpha;
      this.muzzleL.scale.setScalar(1 + alpha * 0.65);
      this.muzzleR.scale.setScalar(1 + alpha * 0.65);
      this.beamL.visible = alpha > 0.02;
      this.beamR.visible = alpha > 0.02;
    } else {
      this.beamL.visible = false;
      this.beamR.visible = false;
      this.muzzleL.scale.setScalar(1);
      this.muzzleR.scale.setScalar(1);
    }

    if (this.cannonShockLife > 0) {
      this.cannonShockLife = Math.max(0, this.cannonShockLife - dt);
      const ratio = 1 - this.cannonShockLife / 0.34;
      this.cannonShockRing.scale.setScalar(0.6 + ratio * 3.4);
      this.cannonShockRing.material.opacity = Math.max(0, 1 - ratio);
      this.cannonShockRing.visible = this.cannonShockLife > 0;
    }

    if (this.crashShockLife > 0) {
      this.crashShockLife = Math.max(0, this.crashShockLife - dt);
      const ratio = 1 - this.crashShockLife / 0.4;
      this.crashShockRing.scale.setScalar(0.8 + ratio * 4.5);
      this.crashShockRing.material.opacity = Math.max(0, 1 - ratio);
      this.crashShockRing.visible = this.crashShockLife > 0;
    }
  }

  update(
    dt: number,
    timeSec: number,
    playerX: number,
    playerZ: number,
    onStepMidi: (midi: number) => void,
    songTime?: number,
  ): void {
    this.energyTarget = Math.max(0.2, this.energyTarget - dt * 0.55);
    this.danceEnergy += (this.energyTarget - this.danceEnergy) * (1 - Math.exp(-dt * 24));
    const radiansPerSecond = (this.bpm / 60) * Math.PI * 2;
    this.dancePhase = songTime === undefined
      ? this.dancePhase + dt * radiansPerSecond
      : songTime * radiansPerSecond;

    const accent = this.stagePulse.advance(dt, 0.065, 0.32);
    const sway = Math.sin(this.dancePhase) * this.danceEnergy;
    const lift = 0.035 * accent + 0.012 * sway;
    this.duet.update(dt);
    if (this.crowd.group.visible) this.crowd.update(dt, timeSec);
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
      const idle = 0.18 + Math.sin(timeSec * 2.5 + i) * 0.08;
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
