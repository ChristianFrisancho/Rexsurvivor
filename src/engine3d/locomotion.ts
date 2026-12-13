export function response(rate: number, dt: number): number {
  return 1 - Math.exp(-rate * dt);
}

export function turnToward(yaw: number, target: number, dt: number): number {
  const gap = target - yaw;
  return yaw + Math.atan2(Math.sin(gap), Math.cos(gap)) * response(16, dt);
}

export class Gait {
  phase = 0;
  weight = 0;
  stride = 0;
  lift = 0;
  sway = 0;

  // Speed is relative to normal walking speed, measured after collisions.
  advance(dt: number, speed: number, cadence: number): boolean {
    const moving = speed > 0.04;
    const target = moving ? Math.min(1, speed) : 0;
    this.weight += (target - this.weight) * response(moving ? 17 : 13, dt);
    const previous = Math.floor(this.phase / Math.PI);
    if (moving) this.phase += dt * cadence * Math.min(speed, 1.65);
    const sine = Math.sin(this.phase);
    this.stride = sine * this.weight;
    this.lift = sine * sine * this.weight;
    this.sway = Math.cos(this.phase) * this.weight;
    return moving && previous !== Math.floor(this.phase / Math.PI);
  }
}
