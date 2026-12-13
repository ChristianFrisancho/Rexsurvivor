import { GAME_CONFIG } from '../config/gameConfig';
import type { IngredientType } from '../types/gameTypes';

export interface LaserOverheatState {
  spicyHeatLevel: number;
  isCriticalOverheat: boolean;
  meltdownRemaining: number;
}

export interface CryoHuntCandidate {
  id: string;
  wx: number;
  wz: number;
}

export interface CryoHuntSpot extends CryoHuntCandidate {
  isReal: boolean;
}

export function createInitialLaserOverheatState(): LaserOverheatState {
  return {
    spicyHeatLevel: 0,
    isCriticalOverheat: false,
    meltdownRemaining: 0,
  };
}

export function coolLaserOverheat(): LaserOverheatState {
  return createInitialLaserOverheatState();
}

export function recordLaserTacoDelivery(
  state: LaserOverheatState,
  itemType: IngredientType,
): LaserOverheatState {
  if (itemType !== 'TACO_SPICY' || state.isCriticalOverheat) {
    return state;
  }

  const spicyHeatLevel = Math.min(
    GAME_CONFIG.laser.maxSpicyOverheat,
    state.spicyHeatLevel + 1,
  );
  if (spicyHeatLevel < GAME_CONFIG.laser.maxSpicyOverheat) {
    return { ...state, spicyHeatLevel };
  }

  return {
    spicyHeatLevel,
    isCriticalOverheat: true,
    meltdownRemaining: GAME_CONFIG.laser.meltdownDurationSeconds,
  };
}

export function tickLaserMeltdown(
  state: LaserOverheatState,
  deltaSeconds: number,
): { state: LaserOverheatState; exploded: boolean } {
  if (!state.isCriticalOverheat || state.meltdownRemaining <= 0) {
    return { state, exploded: false };
  }

  const meltdownRemaining = Math.max(0, state.meltdownRemaining - deltaSeconds);
  return {
    state: { ...state, meltdownRemaining },
    exploded: meltdownRemaining === 0,
  };
}

/**
 * Selects `count` well-dispersed exterior locations for the Cryo S3 overheat hunt,
 * marking strictly one location as the real AWS S3 bucket and the rest as icy decoys.
 */
export function selectCryoHuntSpots(
  candidates: readonly CryoHuntCandidate[],
  count: number = GAME_CONFIG.laser.cryoMarkerCount,
  rng: () => number = Math.random,
): CryoHuntSpot[] {
  if (candidates.length === 0 || count <= 0) return [];
  const targetCount = Math.min(count, candidates.length);
  const pool = [...candidates];
  const chosen: CryoHuntCandidate[] = [];

  const firstIdx = Math.min(pool.length - 1, Math.floor(rng() * pool.length));
  chosen.push(pool.splice(firstIdx, 1)[0]);

  while (chosen.length < targetCount && pool.length > 0) {
    let bestIdx = 0;
    let bestScore = -1;
    for (let i = 0; i < pool.length; i++) {
      const cand = pool[i];
      let minDist = Infinity;
      for (const picked of chosen) {
        const d = Math.hypot(cand.wx - picked.wx, cand.wz - picked.wz);
        if (d < minDist) minDist = d;
      }
      // Small jitter preserves variety while strongly separating markers across biomes
      const score = minDist * (0.85 + rng() * 0.3);
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    chosen.push(pool.splice(bestIdx, 1)[0]);
  }

  const realIdx = Math.min(chosen.length - 1, Math.floor(rng() * chosen.length));
  return chosen.map((c, idx) => ({
    ...c,
    isReal: idx === realIdx,
  }));
}
