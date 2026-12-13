import { GAME_CONFIG } from '../config/gameConfig';
import type { IngredientType } from '../types/gameTypes';

export interface LaserOverheatState {
  spicyHeatLevel: number;
  isCriticalOverheat: boolean;
  meltdownRemaining: number;
}

export function createInitialLaserOverheatState(): LaserOverheatState {
  return {
    spicyHeatLevel: 0,
    isCriticalOverheat: false,
    meltdownRemaining: 0,
  };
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
