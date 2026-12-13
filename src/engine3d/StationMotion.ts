import { MathUtils, type Object3D } from 'three';
import type { IngredientType, StationType } from '../types/gameTypes';
import { chopStroke, sampleChop } from './chopMotion';

export class StationMotion {
  private pulse = 0;
  private ingredient: IngredientType | null = null;
  private progress = 0;
  private grip = 0;
  private direction = 0;

  constructor(
    private readonly type: StationType,
    private readonly group: Object3D,
    private readonly part?: Object3D,
  ) {}

  react(): void {
    this.pulse = 1;
  }

  get cutting(): boolean {
    return this.ingredient !== null;
  }

  chop(type: IngredientType, x: number, z: number): void {
    this.ingredient = type;
    this.direction = Math.atan2(x - this.group.position.x, z - this.group.position.z);
    this.progress = 0;
  }

  // Return a single impact event, even when a frame skips over the contact pose.
  update(dt: number, preview?: Object3D): boolean {
    if (this.pulse > 0) {
      this.pulse = Math.max(0, this.pulse - dt / 0.36);
      const t = 1 - this.pulse;
      const pop = Math.sin(MathUtils.smoothstep(t, 0, 1) * Math.PI * 2) * this.pulse;
      if (this.type === 'LASER_CORE' && this.part) {
        this.part.scale.setScalar(1 + pop * 0.42);
      } else if (this.type === 'ASSEMBLY' || this.type === 'COMAL') {
        if (preview) {
          const lift = Math.sin(Math.PI * t);
          preview.position.y = lift * lift * (this.type === 'COMAL' ? 0.26 : 0.16);
          preview.rotation.z = pop * (this.type === 'COMAL' ? 0.55 : 0.18);
        }
      } else if (this.type !== 'CHOP_BOARD') {
        this.group.scale.set(1 + pop * 0.06, 1 - pop * 0.12, 1 + pop * 0.06);
        this.group.rotation.z = pop * (this.type === 'TRASH' ? 0.18 : 0.055);
      }
    }
    if (!this.part || this.type !== 'CHOP_BOARD' || (!this.cutting && !this.grip)) return false;

    const type = this.ingredient;
    const previous = this.progress;
    if (type) this.progress = Math.min(1, previous + dt / chopStroke(type).seconds);
    this.grip = MathUtils.clamp(this.grip + (type ? dt / 0.09 : -dt / 0.16), 0, 1);
    const weight = MathUtils.smoothstep(this.grip, 0, 1);
    const stroke = type ? sampleChop(type, this.progress) : null;
    const sweep = stroke?.sweep ?? 0;
    const swing = stroke?.swing ?? 0;
    const impact = stroke?.impact ?? 0;
    const angle = this.direction + sweep * 0.45;
    this.part.position.set(
      MathUtils.lerp(0.45, Math.sin(angle) * 0.48, weight),
      1.07 + weight * (0.48 - swing * 0.34 + (type === 'CHILI' ? -0.14 * impact : 0)),
      MathUtils.lerp(0.29, Math.cos(angle) * 0.48, weight),
    );
    this.part.rotation.set(
      -swing * 0.12 * weight, MathUtils.lerp(-0.2, angle, weight),
      weight * (1.35 + sweep), 'YXZ',
    );
    if (preview) {
      preview.scale.setScalar(1.2 + impact * 0.12);
      preview.scale.y = 1.2 - impact * 0.35;
      preview.rotation.z = sweep * 0.65;
    }
    if (this.progress >= 1) this.ingredient = null;
    return !!type && previous < 0.7 && this.progress >= 0.7;
  }
}
