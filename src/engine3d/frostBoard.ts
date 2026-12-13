import { FROST_GRID_COLS, FROST_GRID_ROWS, type GridPos } from '../domain/realmPuzzleLogic';
import { ARENAS } from './realmTerrain';

export const FROST_CELL_SIZE = 2.4;
export const FROST_ORIGIN_X = ARENAS.crystal.center - (FROST_GRID_COLS - 1) * FROST_CELL_SIZE / 2;
export const FROST_ORIGIN_Z = -11.5 - (FROST_GRID_ROWS - 1) * FROST_CELL_SIZE / 2;
export const FROST_HALF_SIZE = 0.875;
export const FROST_HEIGHT = 1.67;

interface Point {
  x: number;
  z: number;
}

export function frostTarget(cell: GridPos): Point {
  return { x: FROST_ORIGIN_X + cell.col * FROST_CELL_SIZE, z: FROST_ORIGIN_Z + cell.row * FROST_CELL_SIZE };
}

// Match the character capsule, including rounded corners rather than a square exclusion zone.
export function occupiedByDino(x: number, z: number, dinos: readonly Point[]): boolean {
  for (const dino of dinos) {
    const dx = Math.max(0, Math.abs(dino.x - x) - FROST_HALF_SIZE);
    const dz = Math.max(0, Math.abs(dino.z - z) - FROST_HALF_SIZE);
    if (dx * dx + dz * dz < 0.54 ** 2) return true;
  }
  return false;
}

export function nextCubePosition(current: Point, cell: GridPos, dt: number, dinos: readonly Point[]): Point {
  const goal = frostTarget(cell);
  const dx = goal.x - current.x;
  const dz = goal.z - current.z;
  const distance = Math.hypot(dx, dz);
  if (distance === 0) return current;
  // Bound travel even after a slow frame. Finish exactly on the cell center.
  const travel = Math.min(distance, 12 * dt, distance * (1 - Math.exp(-14 * dt)) + 1.5 * dt);
  const next = travel === distance ? goal : {
    x: current.x + dx * travel / distance,
    z: current.z + dz * travel / distance,
  };
  return occupiedByDino(next.x, next.z, dinos) ? current : next;
}
