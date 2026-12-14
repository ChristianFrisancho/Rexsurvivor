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
