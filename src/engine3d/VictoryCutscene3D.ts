import * as THREE from 'three';
import { tremor } from './cameraMotion';
import {
  evaluateVictoryCutscene,
  VICTORY_CUTSCENE_TIMINGS,
  type VictoryCutsceneState,
} from '../domain/victoryCutsceneLogic';
import { audioSystem } from '../systems/AudioSystem';
import type { MeshFactory } from './MeshFactory';
import type { ParticlePool } from './ParticlePool';

interface MeteorDebrisChunk {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  bounced: boolean;
}

interface FallingTaco {
  mesh: THREE.Group;
  scale: number;
  vx: number;
  vy: number;
  vz: number;
  spinX: number;
  spinY: number;
  spinZ: number;
  bounces: number;
  restTimer: number;
}

export interface VictoryCutsceneUpdateResult {
  state: VictoryCutsceneState;
  shakePulse: number;
  camPos: THREE.Vector3;
  camLookAt: THREE.Vector3;
}

const CORE_ORIGIN = new THREE.Vector3(0, 1.9, 0);
const METEOR_ANCHOR = new THREE.Vector3(0, 23.0, -3.0);
const TACO_RAIN_COUNT = 45;
const DEBRIS_COUNT = 18;

export class VictoryCutscene3D {
  private readonly scene: THREE.Scene;
  private readonly factory: MeshFactory;
  private readonly particles: ParticlePool;
  private readonly meteorMesh: THREE.Group;
  private readonly root = new THREE.Group();

  private readonly ownedGeos: THREE.BufferGeometry[] = [];
  private readonly ownedMats: THREE.Material[] = [];

  private readonly chargeGroup = new THREE.Group();
  private readonly chargeRings: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>[] = [];
  private readonly coreFlare: THREE.Mesh;

  private readonly beamGroup = new THREE.Group();
  private readonly beamInnerMat: THREE.MeshBasicMaterial;
  private readonly beamMidMat: THREE.MeshBasicMaterial;
  private readonly beamOuterMat: THREE.MeshBasicMaterial;
  private readonly beamPulseRings: { mesh: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>; t: number }[] = [];
  private readonly beamLength: number;

  private readonly shockSphere: THREE.Mesh;
  private readonly shockSphereMat: THREE.MeshBasicMaterial;
  private readonly shockRings: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }[] = [];
  private readonly debris: MeteorDebrisChunk[] = [];
  private readonly fallingTacos: FallingTaco[] = [];

  private meteorStdMat: THREE.MeshStandardMaterial | null = null;
  private meteorBaseEmissive = 0.85;

  private beamTriggered = false;
  private explosionTriggered = false;
  private tacosSpawned = false;
  private impactSparkAccum = 0;

  private readonly camPosOut = new THREE.Vector3();
  private readonly camLookOut = new THREE.Vector3();

  constructor(
    scene: THREE.Scene,
    factory: MeshFactory,
    particles: ParticlePool,
    meteorMesh: THREE.Group,
  ) {
    this.scene = scene;
    this.factory = factory;
    this.particles = particles;
    this.meteorMesh = meteorMesh;
    this.scene.add(this.root);

    // Position meteor dramatically for laser lock-on
    this.meteorMesh.visible = true;
    this.meteorMesh.position.copy(METEOR_ANCHOR);
    this.meteorMesh.scale.setScalar(1.85);
    const firstChild = this.meteorMesh.children[0];
    if (
      firstChild instanceof THREE.Mesh &&
      firstChild.material instanceof THREE.MeshStandardMaterial
    ) {
      this.meteorStdMat = firstChild.material;
      this.meteorBaseEmissive = firstChild.material.emissiveIntensity;
    }

    // Stage 1: Converging charge rings & glowing core flare at Laser Core
    this.chargeGroup.position.copy(CORE_ORIGIN);
    this.root.add(this.chargeGroup);

    const flareGeo = new THREE.SphereGeometry(0.95, 16, 12);
    const flareMat = new THREE.MeshBasicMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.ownedGeos.push(flareGeo);
    this.ownedMats.push(flareMat);
    this.coreFlare = new THREE.Mesh(flareGeo, flareMat);
    this.chargeGroup.add(this.coreFlare);

    const chargeRingGeo = new THREE.TorusGeometry(2.6, 0.12, 8, 28);
    this.ownedGeos.push(chargeRingGeo);
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0x38bdf8 : 0xfacc15,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.ownedMats.push(mat);
      const ring = new THREE.Mesh(chargeRingGeo, mat);
      ring.rotation.x = Math.PI / 2 + (i - 1.5) * 0.22;
      ring.rotation.y = i * 0.4;
      this.chargeRings.push(ring);
      this.chargeGroup.add(ring);
    }

    // Stage 2: Multi-layer Giant Laser Beam aimed cleanly from CORE_ORIGIN to METEOR_ANCHOR
    const dirVec = new THREE.Vector3().subVectors(METEOR_ANCHOR, CORE_ORIGIN);
    this.beamLength = dirVec.length();
    const beamDir = dirVec.clone().normalize();
    const midPoint = new THREE.Vector3().addVectors(CORE_ORIGIN, METEOR_ANCHOR).multiplyScalar(0.5);

    this.beamGroup.position.copy(midPoint);
    this.beamGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), beamDir);
    this.beamGroup.visible = false;
    this.root.add(this.beamGroup);

    const innerGeo = new THREE.CylinderGeometry(0.42, 0.52, this.beamLength, 16);
    const midGeo = new THREE.CylinderGeometry(0.95, 1.15, this.beamLength, 16);
    const outerGeo = new THREE.CylinderGeometry(1.75, 2.05, this.beamLength, 16);
    this.beamInnerMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.96,
    });
    this.beamMidMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.84,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.beamOuterMat = new THREE.MeshBasicMaterial({
      color: 0x0284c7,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.ownedGeos.push(innerGeo, midGeo, outerGeo);
    this.ownedMats.push(this.beamInnerMat, this.beamMidMat, this.beamOuterMat);

    this.beamGroup.add(
      new THREE.Mesh(innerGeo, this.beamInnerMat),
      new THREE.Mesh(midGeo, this.beamMidMat),
      new THREE.Mesh(outerGeo, this.beamOuterMat),
    );

    const pulseRingGeo = new THREE.TorusGeometry(1.45, 0.16, 8, 24);
    this.ownedGeos.push(pulseRingGeo);
    for (let i = 0; i < 5; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xfef08a : 0x67e8f9,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.ownedMats.push(mat);
      const ring = new THREE.Mesh(pulseRingGeo, mat);
      ring.rotation.x = Math.PI / 2;
      this.beamPulseRings.push({ mesh: ring, t: i / 5 });
      this.beamGroup.add(ring);
    }

    // Stage 3: Incandescent Explosion Shockwave Sphere & Dual Rings + Debris Chunks
    const shockGeo = new THREE.SphereGeometry(1.2, 20, 16);
    this.shockSphereMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.ownedGeos.push(shockGeo);
    this.ownedMats.push(this.shockSphereMat);
    this.shockSphere = new THREE.Mesh(shockGeo, this.shockSphereMat);
    this.shockSphere.position.copy(METEOR_ANCHOR);
    this.shockSphere.visible = false;
    this.root.add(this.shockSphere);

    const shockRingGeo = new THREE.TorusGeometry(1.5, 0.24, 10, 32);
    this.ownedGeos.push(shockRingGeo);
    for (let i = 0; i < 2; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i === 0 ? 0xf97316 : 0x38bdf8,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.ownedMats.push(mat);
      const ring = new THREE.Mesh(shockRingGeo, mat);
      ring.position.copy(METEOR_ANCHOR);
      ring.rotation.set(i === 0 ? 0.55 : -0.68, i * 0.9, 0.2);
      ring.visible = false;
      this.shockRings.push({ mesh: ring, mat });
      this.root.add(ring);
    }

    audioSystem.playLaserChargeUp();
    this.particles.emitBurst(CORE_ORIGIN.x, CORE_ORIGIN.y, CORE_ORIGIN.z, 0x38bdf8, 28, 7.0);
  }

  update(dt: number, elapsedSec: number): VictoryCutsceneUpdateResult {
    const state = evaluateVictoryCutscene(elapsedSec);
    let shakePulse = 0;

    // Stage 1: Charge aura converging into Core
    if (state.phase === 'CHARGE') {
      this.chargeGroup.visible = true;
      const p = state.chargeProgress;
      this.coreFlare.scale.setScalar(0.55 + p * 1.45);
      this.chargeRings.forEach((ring, idx) => {
        const cycle = (p * 2.2 + idx * 0.25) % 1;
        ring.scale.setScalar(1.65 - cycle * 1.25);
        ring.material.opacity = 0.85 * Math.sin(Math.PI * cycle) ** 2;
        ring.rotation.z += dt * (2.5 + idx);
      });
    } else {
      const fadeCharge = Math.max(0, 1 - (elapsedSec - VICTORY_CUTSCENE_TIMINGS.chargeEndSec) * 2.5);
      this.chargeGroup.visible = fadeCharge > 0.02;
      for (const ring of this.chargeRings) {
        ring.material.opacity = Math.min(ring.material.opacity, 0.85 * fadeCharge);
      }
      this.coreFlare.scale.setScalar(1.9 * Math.max(0.1, fadeCharge));
    }

    // Stage 2: Giant Laser Beam firing & hammering the Meteor
    if (state.beamScale > 0.01) {
      if (!this.beamTriggered) {
        this.beamTriggered = true;
        audioSystem.playLaserBlast();
        shakePulse = Math.max(shakePulse, 0.55);
      }
      this.beamGroup.visible = true;
      this.beamGroup.scale.set(state.beamScale, 1, state.beamScale);
      const opacityFactor = Math.min(1, state.beamScale);
      this.beamInnerMat.opacity = 0.96 * opacityFactor;
      this.beamMidMat.opacity = 0.84 * opacityFactor;
      this.beamOuterMat.opacity = 0.34 * opacityFactor;

      for (const ring of this.beamPulseRings) {
        ring.t = (ring.t + dt * 2.6) % 1;
        ring.mesh.position.y = (ring.t - 0.5) * this.beamLength;
        ring.mesh.material.opacity = 0.9 * Math.sin(ring.t * Math.PI) ** 2 * opacityFactor;
        ring.mesh.scale.setScalar(0.95 + Math.sin(ring.t * Math.PI) * 0.35);
      }

      if (state.phase === 'BEAM_STRIKE') {
        shakePulse = Math.max(shakePulse, 0.24);
      }
    } else {
      this.beamGroup.visible = false;
    }

    // Meteor trembling, swelling & incandescent overload prior to detonation
    this.meteorMesh.visible = state.meteorVisible;
    if (state.meteorVisible) {
      this.meteorMesh.scale.setScalar(state.meteorScale);
      const jitter = state.meteorJitter;
      this.meteorMesh.position.set(
        METEOR_ANCHOR.x + tremor(elapsedSec, 0) * jitter * 1.6,
        METEOR_ANCHOR.y + tremor(elapsedSec, 1.7) * jitter * 1.3,
        METEOR_ANCHOR.z + tremor(elapsedSec, 3.6) * jitter * 1.6,
      );
      if (this.meteorStdMat) {
        this.meteorStdMat.emissiveIntensity =
          this.meteorBaseEmissive + (state.phase === 'BEAM_STRIKE' ? 1.85 : 0.45);
      }
      if (state.phase === 'BEAM_STRIKE') {
        this.impactSparkAccum += dt;
        if (this.impactSparkAccum >= 0.06) {
          this.impactSparkAccum -= 0.06;
          this.particles.emitBurst(
            METEOR_ANCHOR.x,
            METEOR_ANCHOR.y - 1.5,
            METEOR_ANCHOR.z,
            0x38bdf8,
            8,
            11.0,
            2.0,
            0.75,
            1.6,
          );
          this.particles.emitBurst(
            METEOR_ANCHOR.x,
            METEOR_ANCHOR.y,
            METEOR_ANCHOR.z,
            0xf97316,
            8,
            13.0,
            2.5,
            0.75,
            1.8,
          );
        }
      }
    } else if (this.meteorStdMat) {
      this.meteorStdMat.emissiveIntensity = this.meteorBaseEmissive;
    }

    // Stage 3: Detonation & Shattered Molten Meteor Chunks
    if (elapsedSec >= VICTORY_CUTSCENE_TIMINGS.beamEndSec && !this.explosionTriggered) {
      this.explosionTriggered = true;
      audioSystem.playDefeatExplosion();
      audioSystem.playVictoryFanfare();
      shakePulse = Math.max(shakePulse, 1.0);

      this.particles.emitBurst(METEOR_ANCHOR.x, METEOR_ANCHOR.y, METEOR_ANCHOR.z, 0xffffff, 48, 22, -4, 1.2, 2.8);
      this.particles.emitBurst(METEOR_ANCHOR.x, METEOR_ANCHOR.y, METEOR_ANCHOR.z, 0xfacc15, 76, 18, -5, 1.5, 2.7);
      this.particles.emitBurst(METEOR_ANCHOR.x, METEOR_ANCHOR.y, METEOR_ANCHOR.z, 0xf97316, 72, 16, -5, 1.5, 2.5);
      this.particles.emitBurst(METEOR_ANCHOR.x, METEOR_ANCHOR.y, METEOR_ANCHOR.z, 0x38bdf8, 56, 15, -3, 1.4, 2.2);
      this.spawnMeteorDebris();
    }

    if (state.explosionProgress > 0 && state.explosionProgress < 1) {
      const p = state.explosionProgress;
      this.shockSphere.visible = true;
      this.shockSphere.scale.setScalar(1 + p * 18);
      this.shockSphereMat.opacity = (1 - p) * 0.85;

      this.shockRings.forEach((ring, idx) => {
        ring.mesh.visible = true;
        ring.mesh.scale.setScalar(1 + p * (20 + idx * 4));
        ring.mat.opacity = (1 - p) * 0.9;
      });
    } else {
      this.shockSphere.visible = false;
      this.shockRings.forEach((ring) => {
        ring.mesh.visible = false;
      });
    }

    this.updateMeteorDebris(dt);

    // Stage 4: Endless 3D Taco Rain!
    if (state.tacoRainActive) {
      if (!this.tacosSpawned) {
        this.tacosSpawned = true;
        this.spawnTacoRain();
      }
      this.updateTacoRain(dt);
    }

    this.computeCameraTargets(elapsedSec);
    return {
      state,
      shakePulse,
      camPos: this.camPosOut,
      camLookAt: this.camLookOut,
    };
  }

  getActiveTacoCount(): number {
    return this.fallingTacos.length;
  }

  private spawnMeteorDebris(): void {
    const chunkGeo = new THREE.DodecahedronGeometry(1, 1);
    const chunkMat = new THREE.MeshStandardMaterial({
      color: 0x7c2d12,
      emissive: 0xf97316,
      emissiveIntensity: 1.4,
      roughness: 0.65,
    });
    this.ownedGeos.push(chunkGeo);
    this.ownedMats.push(chunkMat);

    for (let i = 0; i < DEBRIS_COUNT; i++) {
      const mesh = new THREE.Mesh(chunkGeo, chunkMat);
      const sc = 0.65 + (i % 5) * 0.2;
      mesh.scale.setScalar(sc);
      mesh.position.copy(METEOR_ANCHOR);
      this.root.add(mesh);

      const angle = (i / DEBRIS_COUNT) * Math.PI * 2 + Math.random() * 0.35;
      const horizSpeed = 10 + Math.random() * 14;
      const vy = 4 + (Math.random() - 0.35) * 14;
      this.debris.push({
        mesh,
        vx: Math.cos(angle) * horizSpeed,
        vy,
        vz: Math.sin(angle) * horizSpeed,
        rx: (Math.random() - 0.5) * 7,
        ry: (Math.random() - 0.5) * 7,
        rz: (Math.random() - 0.5) * 7,
        bounced: false,
      });
    }
  }

  private updateMeteorDebris(dt: number): void {
    for (const d of this.debris) {
      d.mesh.position.x += d.vx * dt;
      d.mesh.position.y += (d.vy - 7 * dt) * dt;
      d.vy -= 14 * dt;
      d.mesh.position.z += d.vz * dt;
      d.mesh.rotation.x += d.rx * dt;
      d.mesh.rotation.y += d.ry * dt;
      d.mesh.rotation.z += d.rz * dt;
      if (d.mesh.position.y <= 0.6) {
        d.mesh.position.y = 0.6;
        if (!d.bounced) {
          d.bounced = true;
          d.vy = Math.abs(d.vy) * 0.36;
          d.vx *= 0.65;
          d.vz *= 0.65;
        } else {
          d.vy = 0;
          const drag = Math.exp(-3 * dt);
          d.vx *= drag;
          d.vz *= drag;
          d.rx *= drag;
          d.ry *= drag;
          d.rz *= drag;
        }
      }
    }
  }

  private spawnTacoRain(): void {
    for (let i = 0; i < TACO_RAIN_COUNT; i++) {
      const mesh = this.factory.createItemMesh({
        type: i % 2 === 0 ? 'TACO_CLASSIC' : 'TACO_SPICY',
        state: 'READY',
      });
      if (mesh.children.length > 1) {
        mesh.remove(mesh.children[0]);
      }
      const scale = 1.65 + (i % 4) * 0.22;
      mesh.scale.setScalar(scale);
      mesh.position.set(
        (Math.random() - 0.5) * 36,
        24 + Math.random() * 24,
        -10 + Math.random() * 28,
      );
      this.root.add(mesh);

      this.fallingTacos.push({
        mesh,
        scale,
        vx: (Math.random() - 0.5) * 3.0,
        vy: -(4 + Math.random() * 6),
        vz: (Math.random() - 0.5) * 3.0,
        spinX: (Math.random() - 0.5) * 4.5,
        spinY: (Math.random() - 0.5) * 5.0,
        spinZ: (Math.random() - 0.5) * 4.0,
        bounces: 0,
        restTimer: 0,
      });
    }
  }

  private updateTacoRain(dt: number): void {
    for (let i = 0; i < this.fallingTacos.length; i++) {
      const t = this.fallingTacos[i];
      if (t.bounces >= 2) {
        t.restTimer += dt;
        const fade = THREE.MathUtils.smoothstep(t.restTimer, 0.8, 1.2);
        t.mesh.scale.setScalar(t.scale * (1 - fade));
        if (t.restTimer >= 1.2) {
          t.restTimer = 0;
          t.bounces = 0;
          t.mesh.scale.setScalar(t.scale);
          t.mesh.position.set(
            (Math.random() - 0.5) * 36,
            28 + Math.random() * 14,
            -10 + Math.random() * 28,
          );
          t.vx = (Math.random() - 0.5) * 2.8;
          t.vy = -(3 + Math.random() * 4.5);
          t.vz = (Math.random() - 0.5) * 2.8;
        }
        continue;
      }

      t.mesh.position.x += t.vx * dt;
      t.mesh.position.y += (t.vy - 6.75 * dt) * dt;
      t.vy -= 13.5 * dt;
      t.mesh.position.z += t.vz * dt;
      t.mesh.rotation.x += t.spinX * dt;
      t.mesh.rotation.y += t.spinY * dt;
      t.mesh.rotation.z += t.spinZ * dt;

      if (t.mesh.position.y <= 0.45) {
        t.mesh.position.y = 0.45;
        t.bounces += 1;
        t.vy = Math.abs(t.vy) * 0.46;
        t.vx *= 0.68;
        t.vz *= 0.68;
        if (t.bounces === 1 && i % 3 === 0) {
          this.particles.emitBurst(
            t.mesh.position.x,
            0.55,
            t.mesh.position.z,
            0xfacc15,
            4,
            2.8,
            -2,
            0.65,
            0.9,
          );
        }
      }
    }
  }

  private computeCameraTargets(elapsedSec: number): void {
    const t = Math.max(0, elapsedSec);
    if (t < VICTORY_CUTSCENE_TIMINGS.chargeEndSec) {
      this.camPosOut.set(12, 7.2, 22);
      this.camLookOut.set(0, 10.5, -1.5);
    } else if (t < VICTORY_CUTSCENE_TIMINGS.beamEndSec) {
      this.camPosOut.set(15, 11.5, 29);
      this.camLookOut.set(0, 13.5, -2.0);
    } else if (t < VICTORY_CUTSCENE_TIMINGS.modalRevealSec) {
      const drift = (t - VICTORY_CUTSCENE_TIMINGS.beamEndSec) * 0.25;
      this.camPosOut.set(14 * Math.cos(drift), 10.2, 25);
      this.camLookOut.set(0, 8.2, 0);
    } else {
      const orbit = (t - VICTORY_CUTSCENE_TIMINGS.modalRevealSec) * 0.22;
      this.camPosOut.set(Math.sin(orbit) * 19, 9.4, Math.cos(orbit) * 19);
      this.camLookOut.set(0, 5.2, 0);
    }
  }

  dispose(): void {
    if (this.meteorStdMat) {
      this.meteorStdMat.emissiveIntensity = this.meteorBaseEmissive;
    }
    this.scene.remove(this.root);
    for (const geo of this.ownedGeos) {
      geo.dispose();
    }
    for (const mat of this.ownedMats) {
      mat.dispose();
    }
    this.ownedGeos.length = 0;
    this.ownedMats.length = 0;
  }
}
