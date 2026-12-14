import { response } from './locomotion';

export const SOLAR_GATE = { z: -13.5, halfWidth: 3.6, halfDepth: 0.35, height: 2.8 } as const;
export const SOLAR_ORB_RADIUS = 0.85;

interface Position {
  x: number;
  z: number;
}

export function occupiesSolarGate(center: number, position: Position, radius: number): boolean {
  const dx = Math.max(0, Math.abs(position.x - center) - SOLAR_GATE.halfWidth);
  const dz = Math.max(0, Math.abs(position.z - SOLAR_GATE.z) - SOLAR_GATE.halfDepth);
  return dx * dx + dz * dz <= radius * radius;
}

export function advanceSolarGate(clearance: number, requested: boolean, occupied: boolean, dt: number): number {
  const target = requested || occupied ? 2.65 : 0;
  return clearance + (target - clearance) * response(9, dt);
}

export function solarGatePassable(clearance: number): boolean {
  return clearance >= 2.05;
}
