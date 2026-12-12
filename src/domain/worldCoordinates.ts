import type { Point2D } from '../types/gameTypes';

/**
 * Conversion scale between logical map coordinates (2000 x 1500)
 * and 3D world meters (80m x 60m) centered on the Laser Core (0, 0).
 */
export const WORLD_UNITS_PER_METER = 25;
export const LOGICAL_CENTER_X = 1000;
export const LOGICAL_CENTER_Y = 750;
export const WORLD_WIDTH_METERS = 2000 / WORLD_UNITS_PER_METER; // 80m
export const WORLD_DEPTH_METERS = 1500 / WORLD_UNITS_PER_METER; // 60m

export interface WorldPos3D {
  x: number;
  z: number;
}

export function logicalToWorld(logicalX: number, logicalY: number): WorldPos3D {
  return {
    x: (logicalX - LOGICAL_CENTER_X) / WORLD_UNITS_PER_METER,
    z: (logicalY - LOGICAL_CENTER_Y) / WORLD_UNITS_PER_METER,
  };
}

export function worldToLogical(worldX: number, worldZ: number): Point2D {
  return {
    x: worldX * WORLD_UNITS_PER_METER + LOGICAL_CENTER_X,
    y: worldZ * WORLD_UNITS_PER_METER + LOGICAL_CENTER_Y,
  };
}

export function logicalSizeToMeters(px: number): number {
  return px / WORLD_UNITS_PER_METER;
}
