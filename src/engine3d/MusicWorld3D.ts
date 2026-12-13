import * as THREE from 'three';
import { buildChromaticKeyboard, type PianoKeySpec } from '../domain/musicStudioLogic';
import type { ParticlePool } from './ParticlePool';
import type { PhysicsWorld } from './PhysicsWorld';

export const MUSIC_WORLD_CENTER = { x: 640, z: 0 } as const;

interface PianoKey3D {
  spec: PianoKeySpec;
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  restY: number;
  pressTimer: number;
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
  private readonly particles: ParticlePool;
  private readonly ownedGeos: THREE.BufferGeometry[] = [];
  private readonly ownedMats: THREE.Material[] = [];

  private readonly keys3D: PianoKey3D[] = [];
  private readonly eqBars: { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial; level: number }[] = [];
  private danceRing!: THREE.Mesh;
  private danceSpotRing!: THREE.Mesh;

  private lastSteppedMidi: number | null = null;
  danceEnergy = 0.25;
  dancePhase = 0;

  constructor(
    scene: THREE.Scene,
    physics: PhysicsWorld,
    particles: ParticlePool,
  ) {
    this.particles = particles;
    scene.add(this.group);
    this.buildStage(physics);
    this.buildGiantPianoFloor(4);
  }

  getPlayerSpawn(): { x: number; z: number } {
    return { x: MUSIC_WORLD_CENTER.x - 4.5, z: -2.2 };
  }

  getCompanionPosition(): { x: number; z: number } {
    return { x: MUSIC_WORLD_CENTER.x + 5.2, z: -4.8 };
  }

  private buildStage(physics: PhysicsWorld): void {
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
    podium.position.set(comp.x, 0.17, comp.z);
    podium.receiveShadow = true;
    this.group.add(podium);

    const danceRingGeo = new THREE.TorusGeometry(2.65, 0.1, 8, 32);
    const danceRingMat = new THREE.MeshBasicMaterial({ color: 0xf472b6 });
    this.ownedGeos.push(danceRingGeo);
    this.ownedMats.push(danceRingMat);
    this.danceRing = new THREE.Mesh(danceRingGeo, danceRingMat);
    this.danceRing.rotation.x = Math.PI / 2;
    this.danceRing.position.set(comp.x, 0.36, comp.z);
    this.group.add(this.danceRing);

    const spotGeo = new THREE.RingGeometry(1.5, 2.3, 24);
    const spotMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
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
    const eqGeo = new THREE.BoxGeometry(1.3, 1.0, 1.3);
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
      bar.position.set(ex, 1.5, ez);
      bar.scale.y = 3.0;
      bar.castShadow = true;
      this.group.add(bar);
      this.eqBars.push({ mesh: bar, mat, level: 0.3 });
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

    const whiteGeo = new THREE.BoxGeometry(whiteWidth - 0.08, 0.18, whiteDepth);
    const blackGeo = new THREE.BoxGeometry(blackWidth, 0.28, blackDepth);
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
          pressTimer: 0,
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
          pressTimer: 0,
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

  triggerNoteVisual(midi: number): void {
    this.danceEnergy = 1.0;
    const idx = this.keys3D.findIndex((k) => k.spec.midi === midi);
    const colHex = KEY_COLORS[((midi % 12) + 12) % KEY_COLORS.length];

    if (idx >= 0) {
      const k = this.keys3D[idx];
      k.pressTimer = 0.28;
      k.mat.emissive.setHex(colHex);
      k.mat.emissiveIntensity = 1.6;
      this.particles.emitBurst(k.wx, 0.45, k.wz, colHex, 8, 3.8, 3.2, 0.7, 1.0);
    }

    const comp = this.getCompanionPosition();
    this.particles.emitBurst(comp.x, 2.2, comp.z, colHex, 5, 2.6, 2.5, 0.75, 0.9);

    const eqIdx = Math.abs(midi) % this.eqBars.length;
    this.eqBars[eqIdx].level = 1.0;
    this.eqBars[(eqIdx + 1) % this.eqBars.length].level = Math.max(
      this.eqBars[(eqIdx + 1) % this.eqBars.length].level,
      0.7,
    );
  }

  pulseBeat(step: number): void {
    this.danceEnergy = Math.max(this.danceEnergy, step % 2 === 0 ? 0.85 : 0.58);
    for (let i = 0; i < this.eqBars.length; i++) {
      if ((i + step) % 3 === 0) {
        this.eqBars[i].level = Math.max(this.eqBars[i].level, 0.78);
      }
    }
  }

  update(
    dt: number,
    timeSec: number,
    playerX: number,
    playerZ: number,
    onStepMidi: (midi: number) => void,
  ): void {
    this.danceEnergy = Math.max(0.2, this.danceEnergy - dt * 0.55);
    this.dancePhase += dt * (4.2 + this.danceEnergy * 3.8);

    // Rotate & pulse companion dance podium spotlight
    this.danceRing.rotation.z = timeSec * 1.4;
    this.danceSpotRing.scale.setScalar(0.92 + Math.sin(this.dancePhase * 2) * 0.1 * this.danceEnergy);

    // Update 3D key depressions and glow decay
    let steppedKey: PianoKey3D | null = null;
    for (const k of this.keys3D) {
      if (k.pressTimer > 0) {
        k.pressTimer = Math.max(0, k.pressTimer - dt);
        const t = k.pressTimer / 0.28;
        k.mesh.position.y = k.restY - t * 0.085;
        k.mat.emissiveIntensity = (k.spec.isBlack ? 0.14 : 0.08) + t * 1.45;
      } else {
        k.mesh.position.y = k.restY;
        k.mat.emissive.setHex(k.spec.isBlack ? 0xa855f7 : 0x0ea5e9);
        k.mat.emissiveIntensity = k.spec.isBlack ? 0.14 : 0.08;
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
      b.level = Math.max(0.18 + Math.sin(timeSec * 2.5 + i) * 0.08, b.level - dt * 2.2);
      const h = 1.6 + b.level * 5.8;
      b.mesh.scale.y = h;
      b.mesh.position.y = h * 0.5;
      b.mat.emissiveIntensity = 0.45 + b.level * 0.9;
    }
  }

  dispose(): void {
    this.group.parent?.remove(this.group);
    for (const geo of this.ownedGeos) geo.dispose();
    for (const mat of this.ownedMats) mat.dispose();
    this.ownedGeos.length = 0;
    this.ownedMats.length = 0;
  }
}
