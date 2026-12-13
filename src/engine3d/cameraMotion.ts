import type { CameraPreset } from '../types/gameTypes';
import { response } from './locomotion';

const standard = {
  ADVENTURE: { h: 9.8, back: 13.6, lookY: 1.65, fov: 48 },
  CLOSE: { h: 5.4, back: 8.8, lookY: 1.75, fov: 50 },
  TACTICAL: { h: 15.6, back: 13, lookY: 0.9, fov: 46 },
};

const stage = {
  ADVENTURE: { h: 10.6, back: 16.5 },
  CLOSE: { h: 7.4, back: 12.2 },
  TACTICAL: { h: 15, back: 18 },
};

// Only interpolate the framing. The tracked point has its own follow response.
export class CameraMotion {
  h = standard.ADVENTURE.h;
  back = standard.ADVENTURE.back;
  fov = standard.ADVENTURE.fov;

  reset(music: boolean): void {
    const initial = music ? stage.ADVENTURE : standard.ADVENTURE;
    this.h = initial.h;
    this.back = initial.back;
    this.fov = standard.ADVENTURE.fov;
  }

  update(mode: CameraPreset, music: boolean, dt: number): void {
    const target = music ? stage[mode] : standard[mode];
    const blend = response(9, dt);
    this.h += (target.h - this.h) * blend;
    this.back += (target.back - this.back) * blend;
    this.fov += (standard[mode].fov - this.fov) * blend;
  }

  lookHeight(mode: CameraPreset): number {
    return standard[mode].lookY;
  }
}

// Continuous, zero-mean shake rather than a new random displacement per frame.
export function tremor(time: number, phase: number): number {
  return 0.32 * Math.sin(time * 37 + phase) + 0.18 * Math.sin(time * 59 - phase);
}
