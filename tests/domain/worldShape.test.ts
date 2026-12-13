import { describe, expect, it } from 'vitest';
import { GAME_CONFIG } from '../../src/config/gameConfig';
import { logicalToWorld } from '../../src/domain/worldCoordinates';
import {
  clampToPlayableValley,
  getNorthCrystalStreamZ,
  getValleyBoundaryPolygon,
  getWestLavaRiverX,
  isInsidePlayableValley,
} from '../../src/domain/worldShape';

describe('worldShape (organic non-square open world)', () => {
  it('keeps origin, gates, portals, and adjusted relics strictly inside the organic oval', () => {
    const gates = [
      logicalToWorld(GAME_CONFIG.world.gates.north.x, GAME_CONFIG.world.gates.north.y),
      logicalToWorld(GAME_CONFIG.world.gates.south.x, GAME_CONFIG.world.gates.south.y),
      logicalToWorld(GAME_CONFIG.world.gates.west.x, GAME_CONFIG.world.gates.west.y),
      logicalToWorld(GAME_CONFIG.world.gates.east.x, GAME_CONFIG.world.gates.east.y),
    ];

    const keyPoints: [number, number][] = [
      [0, 0],
      ...gates.map((g): [number, number] => [g.x, g.z]),
      [-48, -12], // Magma portal
      [48, -12], // Sun portal
      [0, -40], // Crystal portal
      [-58, -32], // relic_nw
      [-56, 30], // relic_sw
      [58, 28], // relic_se
      [58, -32], // relic_ne
      [10, -54], // relic_north
      [0, 56], // relic_south
      [-46, -21], // chili_6
    ];

    for (const [wx, wz] of keyPoints) {
      expect(isInsidePlayableValley(wx, wz, 3.0)).toBe(true);
    }
  });

  it('excludes sharp rectangular box corners to enforce an organic oval perimeter', () => {
    expect(isInsidePlayableValley(82, 65, 0)).toBe(false);
    expect(isInsidePlayableValley(-82, -65, 0)).toBe(false);
    expect(isInsidePlayableValley(82, -65, 0)).toBe(false);
    expect(isInsidePlayableValley(-82, 65, 0)).toBe(false);
  });

  it('clamps exterior points cleanly inside the valley with margin', () => {
    const poly = getValleyBoundaryPolygon();
    expect(poly).toHaveLength(48);

    const clamped = clampToPlayableValley(115, 95, 3.5);
    expect(isInsidePlayableValley(clamped.x, clamped.z, 3.4)).toBe(true);
    const inside = clampToPlayableValley(10, -10, 3.5);
    expect(inside).toEqual({ x: 10, z: -10 });
  });

  it('aligns curved river and stream splines exactly with their bridge centerlines', () => {
    expect(getWestLavaRiverX(0)).toBeCloseTo(-36, 5);
    expect(getWestLavaRiverX(-12)).toBeCloseTo(-36, 5);
    expect(getWestLavaRiverX(24)).toBeCloseTo(-36, 5);
    expect(getNorthCrystalStreamZ(0)).toBeCloseTo(-24, 5);
  });
});
