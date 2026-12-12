import { MathUtils, Vector3, type Object3D } from 'three';
import type { IngredientType, StationType } from '../types/gameTypes';

const durations = {
  scoop: 0.38,
  lift: 0.32,
  place: 0.3,
  toss: 0.4,
  press: 0.34,
  twist: 0.42,
  strike: 0.32,
  spray: 0.18,
} as const;

export type Gesture = keyof typeof durations;

export function stationGesture(type: StationType): Gesture {
  switch (type) {
    case 'LASER_CORE':
    case 'TRASH':
      return 'toss';
    case 'ASSEMBLY':
      return 'press';
    default:
      return 'place';
  }
}

export class InteractionMotion {
  private gesture: Gesture = 'lift';
  private elapsed = Infinity;
  private readonly origin = new Vector3();
  private pickupTime = Infinity;
  private pickupDuration = 0.32;
  private weight = 1;
  reach = 0;
  lean = 0;
  crouch = 0;
  twist = 0;
  recoil = 0;

  start(gesture: Gesture): void {
    if (gesture === 'spray' && this.gesture === gesture && this.elapsed < durations.spray) return;
    this.gesture = gesture;
    this.elapsed = 0;
  }

  collect(type: IngredientType, x: number, y: number, z: number): void {
    const gesture = y < 0.6 ? 'scoop' : 'lift';
    this.start(gesture);
    this.weight = type === 'EXTINGUISHER' ? 1.5 : type === 'MEAT' ? 1.2 : 0.85;
    this.origin.set(x, y, z);
    this.pickupDuration = durations[gesture] * this.weight;
    this.pickupTime = 0;
  }

  update(dt: number): void {
    this.elapsed += dt;
    this.pickupTime += dt;
    const duration = this.gesture === 'scoop' || this.gesture === 'lift'
      ? this.pickupDuration : durations[this.gesture];
    const t = Math.min(1, this.elapsed / duration);
    this.reach = this.lean = this.crouch = this.twist = this.recoil = 0;
    if (t >= 1) return;
    const pulse = Math.sin(Math.PI * t);
    const swing = Math.sin(2 * Math.PI * t);
    this.reach = pulse;
    switch (this.gesture) {
      case 'scoop':
      case 'lift':
        this.crouch = (this.gesture === 'scoop' ? 0.24 : 0.09) * pulse * this.weight;
        this.lean = (this.gesture === 'scoop' ? 0.46 : 0.22) * pulse + swing * 0.14;
        break;
      case 'place':
      case 'press':
        this.lean = pulse * 0.32;
        this.crouch = this.gesture === 'press' ? pulse ** 4 * 0.15 : 0;
        break;
      case 'toss':
        this.lean = swing * 0.32;
        this.reach = pulse - swing * 0.65;
        break;
      case 'twist':
        this.twist = swing * 0.52;
        break;
      case 'strike':
        this.twist = -swing * 0.35;
        this.lean = pulse * 0.22 - swing * 0.26;
        break;
      case 'spray':
        this.recoil = pulse * 0.13;
        this.lean = -this.recoil;
        break;
    }
  }

  // The animated carry socket is the destination, even while walking or turning.
  positionItem(mesh: Object3D, anchor: Object3D): void {
    const t = Math.min(1, this.pickupTime / this.pickupDuration);
    const arc = 4 * t * (1 - t);
    if (t < 1) {
      mesh.position.copy(this.origin);
      anchor.worldToLocal(mesh.position);
      mesh.position.multiplyScalar(1 - MathUtils.smoothstep(t, 0, 1));
      mesh.position.y += arc * 0.42 / this.weight;
    } else {
      mesh.position.set(0, 0, 0);
    }
    mesh.position.z -= this.recoil;
    mesh.rotation.z = Math.sin(2 * Math.PI * t) * 0.32 / this.weight;
    mesh.rotation.x = -this.recoil;
    mesh.scale.setScalar(1 + arc * 0.18);
  }
}
