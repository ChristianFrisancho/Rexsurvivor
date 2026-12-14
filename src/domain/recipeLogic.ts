import { GAME_CONFIG } from '../config/gameConfig';
import type {
  AssemblySlots,
  CarriedItem,
  DinoClass,
  IngredientType,
} from '../types/gameTypes';

export type GrillPhase = 'EMPTY' | 'COOKING' | 'COOKED' | 'BURNED';

export interface GrillState {
  phase: GrillPhase;
  item: CarriedItem | null;
  cookElapsed: number;
  cookDuration: number;
  burnGraceElapsed: number;
  fireTriggered: boolean;
}

export interface GrillTickResult {
  nextState: GrillState;
  justCooked: boolean;
  justBurned: boolean;
  shouldIgniteFire: boolean;
}

export function createEmptyGrillState(): GrillState {
  return {
    phase: 'EMPTY',
    item: null,
    cookElapsed: 0,
    cookDuration: 0,
    burnGraceElapsed: 0,
    fireTriggered: false,
  };
}

export function createEmptyAssemblySlots(): AssemblySlots {
  return {
    hasTortilla: false,
    hasCookedMeat: false,
    choppedChilies: 0,
    isBurned: false,
  };
}

export function getChopDuration(
  item: CarriedItem | null,
  dinoClass: DinoClass,
): number | null {
  if (!item || item.state !== 'RAW') {
    return null;
  }
  if (item.type !== 'CHILI' && item.type !== 'MEAT') {
    return null;
  }
  const multiplier =
    dinoClass === 'TRICERATOPS' ? GAME_CONFIG.dinos.triceratopsChopMultiplier : 1;
  return Number((GAME_CONFIG.timers.chopBaseSeconds / multiplier).toFixed(4));
}

export function getCookDuration(item: CarriedItem | null): number | null {
  if (!item || item.type !== 'MEAT') {
    return null;
  }
  if (item.state === 'RAW') {
    return GAME_CONFIG.timers.cookRawMeatSeconds;
  }
  if (item.state === 'CHOPPED') {
    return GAME_CONFIG.timers.cookChoppedMeatSeconds;
  }
  return null;
}

export function startGrillCooking(item: CarriedItem): GrillState | null {
  const duration = getCookDuration(item);
  if (duration === null) {
    return null;
  }
  return {
    phase: 'COOKING',
    item: { ...item },
    cookElapsed: 0,
    cookDuration: duration,
    burnGraceElapsed: 0,
    fireTriggered: false,
  };
}

export function instantCookGrill(state: GrillState): GrillState {
  if (state.phase === 'COOKING') {
    return {
      ...state,
      phase: 'COOKED',
      item: { type: 'MEAT', state: 'COOKED' },
      cookElapsed: state.cookDuration,
      burnGraceElapsed: 0,
    };
  }
  return state;
}

export function advanceGrillState(
  state: GrillState,
  deltaSec: number,
): GrillTickResult {
  if (state.phase === 'EMPTY' || state.phase === 'BURNED' || deltaSec <= 0) {
    return {
      nextState: state,
      justCooked: false,
      justBurned: false,
      shouldIgniteFire: false,
    };
  }

  if (state.phase === 'COOKING') {
    const nextElapsed = state.cookElapsed + deltaSec;
    if (nextElapsed >= state.cookDuration) {
      const overflow = nextElapsed - state.cookDuration;
      const nextState: GrillState = {
        phase: 'COOKED',
        item: { type: 'MEAT', state: 'COOKED' },
        cookElapsed: state.cookDuration,
        cookDuration: state.cookDuration,
        burnGraceElapsed: overflow,
        fireTriggered: false,
      };
      if (overflow >= GAME_CONFIG.timers.burnGraceSeconds) {
        return {
          nextState: {
            ...nextState,
            phase: 'BURNED',
            item: { type: 'MEAT', state: 'BURNED' },
            burnGraceElapsed: GAME_CONFIG.timers.burnGraceSeconds,
            fireTriggered: true,
          },
          justCooked: true,
          justBurned: true,
          shouldIgniteFire: true,
        };
      }
      return {
        nextState,
        justCooked: true,
        justBurned: false,
        shouldIgniteFire: false,
      };
    }

    return {
      nextState: {
        ...state,
        cookElapsed: nextElapsed,
      },
      justCooked: false,
      justBurned: false,
      shouldIgniteFire: false,
    };
  }

  // state.phase === 'COOKED'
  const nextGrace = state.burnGraceElapsed + deltaSec;
  if (nextGrace >= GAME_CONFIG.timers.burnGraceSeconds) {
    return {
      nextState: {
        ...state,
        phase: 'BURNED',
        item: { type: 'MEAT', state: 'BURNED' },
        burnGraceElapsed: GAME_CONFIG.timers.burnGraceSeconds,
        fireTriggered: true,
      },
      justCooked: false,
      justBurned: true,
      shouldIgniteFire: !state.fireTriggered,
    };
  }

  return {
    nextState: {
      ...state,
      burnGraceElapsed: nextGrace,
    },
    justCooked: false,
    justBurned: false,
    shouldIgniteFire: false,
  };
}

export function canAcceptAssemblyItem(
  slots: AssemblySlots,
  item: CarriedItem | null,
): boolean {
  if (!item || slots.isBurned) {
    return false;
  }
  if (item.type === 'TORTILLA') {
    return !slots.hasTortilla;
  }
  if (item.type === 'MEAT' && item.state === 'COOKED') {
    return !slots.hasCookedMeat;
  }
  if (item.type === 'CHILI' && item.state === 'CHOPPED') {
    return slots.choppedChilies < 2;
  }
  return false;
}

export function applyAssemblyItem(
  slots: AssemblySlots,
  item: CarriedItem,
): AssemblySlots | null {
  if (!canAcceptAssemblyItem(slots, item)) {
    return null;
  }
  if (item.type === 'TORTILLA') {
    return { ...slots, hasTortilla: true };
  }
  if (item.type === 'MEAT') {
    return { ...slots, hasCookedMeat: true };
  }
  return { ...slots, choppedChilies: slots.choppedChilies + 1 };
}

export function getAssemblyResult(slots: AssemblySlots): IngredientType | null {
  if (
    slots.isBurned ||
    !slots.hasTortilla ||
    !slots.hasCookedMeat ||
    slots.choppedChilies < 1
  ) {
    return null;
  }
  if (slots.choppedChilies >= 2) {
    return 'TACO_SPICY';
  }
  return 'TACO_CLASSIC';
}

export function getLaserChargeForItem(item: CarriedItem | null): number {
  if (!item) {
    return 0;
  }
  switch (item.type) {
    case 'TACO_CLASSIC':
      return GAME_CONFIG.laser.tacoClassicCharge;
    case 'TACO_SPICY':
      return GAME_CONFIG.laser.tacoSpicyCharge;
    case 'GOLDEN_CHILI':
    case 'MAGMA_CHILI':
    case 'SUN_TACO_RELIC':
    case 'CRYO_CRYSTAL':
      return GAME_CONFIG.laser.goldenChiliCharge;
    default:
      return 0;
  }
}
