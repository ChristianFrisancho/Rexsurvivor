import { GAME_CONFIG } from '../config/gameConfig';

export const VALLEY_BOUNDARY_SEGMENTS = 48;

export interface ValleyPoint {
  x: number;
  z: number;
}

/**
 * Computes a smooth, multi-lobed organic oval perimeter point for the
 * open world valley so neither the rendered terrain nor Rapier physics
 * boundary feels like a boxy rectangle.
 */
export function getValleyBoundaryPoint(angleRad: number, inset = 0): ValleyPoint {
  const wobble =
    1 +
    0.048 * Math.cos(2 * angleRad - 0.3) +
    0.042 * Math.sin(3 * angleRad + 0.55) +
    0.026 * Math.cos(5 * angleRad - 0.7);
  const rx = Math.max(8, GAME_CONFIG.openWorld.halfWidth * wobble - inset);
  const rz = Math.max(8, GAME_CONFIG.openWorld.halfDepth * wobble - inset);
  return {
    x: Math.cos(angleRad) * rx,
    z: Math.sin(angleRad) * rz,
  };
}

export function getValleyBoundaryPolygon(
  segments = VALLEY_BOUNDARY_SEGMENTS,
  inset = 0,
): ValleyPoint[] {
  const pts: ValleyPoint[] = [];
  for (let i = 0; i < segments; i++) {
    const angle = (i / segments) * Math.PI * 2;
    pts.push(getValleyBoundaryPoint(angle, inset));
  }
  return pts;
}

export function isInsidePlayableValley(wx: number, wz: number, margin = 0): boolean {
  const dist = Math.hypot(wx, wz);
  if (dist < 0.0001) return true;
  const angle = Math.atan2(wz, wx);
  const boundary = getValleyBoundaryPoint(angle, margin);
  return dist <= Math.hypot(boundary.x, boundary.z);
}

export function clampToPlayableValley(
  wx: number,
  wz: number,
  margin = 2.5,
): ValleyPoint {
  const dist = Math.hypot(wx, wz);
  if (dist < 0.0001) {
    return { x: 0, z: 0 };
  }
  const angle = Math.atan2(wz, wx);
  const boundary = getValleyBoundaryPoint(angle, margin);
  const maxDist = Math.hypot(boundary.x, boundary.z);
  if (dist <= maxDist) {
    return { x: wx, z: wz };
  }
  const scale = maxDist / dist;
  return {
    x: wx * scale,
    z: wz * scale,
  };
}

/**
 * Gentle organic S-curve for the West volcanic lava river that passes
 * cleanly through x = -36 at all three bridges (wz = -12, wz = 0, and wz = 24).
 */
export function getWestLavaRiverX(wz: number): number {
  return -36 + Math.sin((wz * Math.PI) / 12) * 1.85;
}

/**
 * Gentle organic curve for the North crystal stream that passes cleanly
 * through z = -24 at the wooden bridge (wx = 0).
 */
export function getNorthCrystalStreamZ(wx: number): number {
  return -24 + Math.sin((wx * Math.PI) / 18) * 1.05;
}
