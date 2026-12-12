import * as THREE from 'three';
import { GAME_CONFIG } from '../config/gameConfig';
import type { MeshFactory } from '../engine3d/MeshFactory';
import type { ParticlePool } from '../engine3d/ParticlePool';
import { audioSystem } from '../systems/AudioSystem';
import type { DinoController3D } from './DinoController3D';

const timers = GAME_CONFIG.timers;
const release = timers.hatWindupSeconds;
const contact = release + timers.hatFlightSeconds;
const kick = contact + timers.hatCatchSeconds;
const landing = kick + timers.hatBounceSeconds;
const smooth = THREE.MathUtils.smoothstep;

const Phase = {
  attached: 'ATTACHED',
  launch: 'LAUNCH',
  flying: 'FLYING',
  catching: 'CATCHING',
  bouncing: 'BOUNCING',
} as const;

export class ChefHat3D {
  readonly mesh: THREE.Group;
  private readonly shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.4, 20),
    new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.32 }),
  );
  private readonly origin = new THREE.Vector3();
  private readonly target = new THREE.Vector3();
  private readonly rotation = new THREE.Quaternion();
  private readonly upright = new THREE.Quaternion();
  private phase: (typeof Phase)[keyof typeof Phase] = Phase.attached;
  private elapsed = 0;
  private settle = 0;
  private trail = 0;
  private receiver: DinoController3D;
  private onLand?: () => void;
  cooldownRemaining = 0;

  constructor(
    private readonly scene: THREE.Scene,
    factory: MeshFactory,
    private owner: DinoController3D,
    private readonly particles?: ParticlePool,
  ) {
    this.receiver = owner;
    this.mesh = factory.createChefHatMesh();
    owner.rig.hatAnchor.add(this.mesh);
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.visible = false;
    scene.add(this.shadow);
  }

  get inFlight(): boolean {
    return this.phase !== Phase.attached;
  }

  getPhase(): string {
    return this.phase;
  }

  getCooldownRatio(): number {
    return this.cooldownRemaining / timers.hatCooldownSeconds;
  }

  getCameraFocusPoint(out: THREE.Vector3): boolean {
    if (!this.inFlight) return false;
    const t = smooth(this.elapsed, release, contact);
    out.set(
      THREE.MathUtils.lerp(this.owner.x, this.receiver.x, t),
      1.3,
      THREE.MathUtils.lerp(this.owner.z, this.receiver.z, t),
    );
    return true;
  }

  throwTo(from: DinoController3D, to: DinoController3D, onLand: () => void): boolean {
    if (from !== this.owner || from === to || this.inFlight || this.cooldownRemaining > 0) {
      return false;
    }
    this.receiver = to;
    this.onLand = onLand;
    this.elapsed = this.trail = 0;
    this.cooldownRemaining = timers.hatCooldownSeconds;
    this.phase = Phase.launch;
    return true;
  }

  // Both poses and the prop use the same clock, including across dropped frames.
  prepareCatch(dt: number): void {
    this.elapsed += dt;
    const t = this.elapsed;
    if (t <= release && !this.owner.isMoving) {
      this.owner.facePoint(this.receiver.x, this.receiver.z);
    }
    this.receiver.facePoint(this.owner.x, this.owner.z);
    this.receiver.applyMove(0, 0, dt);
    this.owner.hatFlick = smooth(t, 0, release * 0.45)
      - 2 * smooth(t, release * 0.45, release)
      + smooth(t, release, release + 0.18);
    this.receiver.hatLift = 0.58 * smooth(t, contact - 0.22, contact)
      + 0.42 * smooth(t, contact, kick)
      - smooth(t, kick, landing);
  }

  update(dt: number): void {
    this.cooldownRemaining = Math.max(0, this.cooldownRemaining - dt);
    if (!this.inFlight) {
      if (this.settle > 0) {
        this.settle = Math.max(0, this.settle - dt);
        const squash = 0.12 * Math.sin(Math.PI * this.settle / 0.18);
        this.mesh.scale.set(1 + squash, 1 - squash, 1 + squash);
      }
      return;
    }
    if (this.elapsed < release) return;
    if (this.phase === Phase.launch) {
      this.mesh.getWorldPosition(this.origin);
      this.mesh.getWorldQuaternion(this.rotation);
      this.scene.add(this.mesh);
      this.phase = Phase.flying;
      this.shadow.visible = true;
      audioSystem.playHatThrow();
    }
    if (this.elapsed < contact) {
      this.fly(dt);
      return;
    }
    if (this.phase === Phase.flying) {
      this.phase = Phase.catching;
      this.shadow.visible = false;
    }
    if (this.phase === Phase.catching) {
      this.receiver.rig.footCatchAnchor.getWorldPosition(this.mesh.position);
      this.mesh.quaternion.identity();
      if (this.elapsed < kick) return;
      this.origin.copy(this.mesh.position);
      this.phase = Phase.bouncing;
      audioSystem.playHatKick();
      const { x, y, z } = this.origin;
      this.particles?.emitBurst(x, y, z, 0xfacc15, 6, 2.4);
    }
    this.liftToHead();
  }

  private fly(dt: number): void {
    const t = (this.elapsed - release) / timers.hatFlightSeconds;
    this.receiver.rig.footCatchAnchor.getWorldPosition(this.target);
    const height = Math.min(4.5, 1.65 + this.origin.distanceTo(this.target) * 0.12);
    const arc = 4 * t * (1 - t);
    this.mesh.position.lerpVectors(this.origin, this.target, t);
    this.mesh.position.y += height * arc;
    this.mesh.quaternion.copy(this.rotation).slerp(this.upright, t);
    this.mesh.rotateY(2 * Math.PI * smooth(t, 0, 1));
    this.mesh.rotateZ(0.2 * arc);
    const { x, y, z } = this.mesh.position;
    this.shadow.position.set(x, 0.04, z);
    this.shadow.scale.setScalar(1 - arc * 0.48);
    this.trail -= dt;
    if (this.trail <= 0) {
      this.trail += 0.045;
      this.particles?.emitBurst(x, y, z, 0xfef08a, 1, 1.2, -1.5, 0.25, 0.5);
    }
  }

  private liftToHead(): void {
    const anchor = this.receiver.rig.hatAnchor;
    const t = Math.min(1, (this.elapsed - kick) / timers.hatBounceSeconds);
    anchor.getWorldPosition(this.target);
    anchor.getWorldQuaternion(this.rotation);
    this.mesh.position.lerpVectors(this.origin, this.target, smooth(t, 0, 1));
    this.mesh.position.y += 4 * t * (1 - t) * 1.25;
    this.mesh.quaternion.identity().slerp(this.rotation, smooth(t, 0, 1));
    if (this.elapsed < landing) return;

    anchor.add(this.mesh);
    this.mesh.position.set(0, 0, 0);
    this.mesh.quaternion.identity();
    this.phase = Phase.attached;
    this.settle = 0.18;
    this.owner.hasHat = false;
    this.owner = this.receiver;
    this.owner.hasHat = true;
    this.onLand?.();
    this.onLand = undefined;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.shadow.removeFromParent();
    this.shadow.geometry.dispose();
    this.shadow.material.dispose();
  }
}
