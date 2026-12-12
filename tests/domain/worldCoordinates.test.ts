import { describe, expect, it } from 'vitest';
import {
  logicalSizeToMeters,
  logicalToWorld,
  WORLD_DEPTH_METERS,
  WORLD_WIDTH_METERS,
  worldToLogical,
} from '../../src/domain/worldCoordinates';

describe('worldCoordinates', () => {
  it('maps the Laser Core center (1000, 750) to 3D origin (0, 0)', () => {
    expect(logicalToWorld(1000, 750)).toEqual({ x: 0, z: 0 });
    expect(worldToLogical(0, 0)).toEqual({ x: 1000, y: 750 });
  });

  it('converts outer world boundaries cleanly to 80m x 60m space', () => {
    expect(WORLD_WIDTH_METERS).toBe(80);
    expect(WORLD_DEPTH_METERS).toBe(60);
    expect(logicalToWorld(0, 0)).toEqual({ x: -40, z: -30 });
    expect(logicalToWorld(2000, 1500)).toEqual({ x: 40, z: 30 });
    expect(logicalSizeToMeters(100)).toBe(4);
  });
});
