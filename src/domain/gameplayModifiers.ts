import type {
  CompassTargetSnapshot,
  DifficultyLevel,
  IngredientType,
  MasteryRank,
} from '../types/gameTypes';

export interface DifficultyConfig {
  level: DifficultyLevel;
  label: string;
  timerSeconds: number;
  hazardCadenceScale: number;
  fireSpreadScale: number;
  color: string;
}

const DIFFICULTY_PRESETS: Record<DifficultyLevel, DifficultyConfig> = {
  NORMAL: {
    level: 'NORMAL',
    label: 'Normal',
    timerSeconds: 240,
    hazardCadenceScale: 1.0,
    fireSpreadScale: 1.0,
    color: '#4ade80',
  },
  VOLCANIC: {
    level: 'VOLCANIC',
    label: 'Volcánico',
    timerSeconds: 195,
    hazardCadenceScale: 0.78,
    fireSpreadScale: 0.82,
    color: '#f97316',
  },
  EXTINCTION: {
    level: 'EXTINCTION',
    label: 'Extinción',
    timerSeconds: 150,
    hazardCadenceScale: 0.62,
    fireSpreadScale: 0.68,
    color: '#ef4444',
  },
};

export function getDifficultyConfig(level: DifficultyLevel): DifficultyConfig {
  return DIFFICULTY_PRESETS[level];
}

export const COMBO_WINDOW_SECONDS = 22;

export interface ComboState {
  streak: number;
  timerRemaining: number;
  maxStreak: number;
}

export interface SpecialOrderState {
  requiredType: 'TACO_CLASSIC' | 'TACO_SPICY';
  label: string;
  timeRemaining: number;
  totalDuration: number;
  bonusCharge: number;
  orderIndex: number;
}

export function createInitialComboState(): ComboState {
  return {
    streak: 0,
    timerRemaining: 0,
    maxStreak: 0,
  };
}

export function tickComboState(state: ComboState, dt: number): ComboState {
  if (state.streak === 0 || state.timerRemaining <= 0) {
    return state;
  }
  const nextTimer = Math.max(0, state.timerRemaining - dt);
  if (nextTimer === 0) {
    return {
      streak: 0,
      timerRemaining: 0,
      maxStreak: state.maxStreak,
    };
  }
  return {
    streak: state.streak,
    timerRemaining: nextTimer,
    maxStreak: state.maxStreak,
  };
}

export function createSpecialOrder(orderIndex: number): SpecialOrderState {
  const isSpicy = orderIndex % 2 === 0;
  return {
    requiredType: isSpicy ? 'TACO_SPICY' : 'TACO_CLASSIC',
    label: isSpicy
      ? 'Pedido Especial: Taco Súper Picante'
      : 'Pedido Especial: Taco Clásico',
    timeRemaining: 38,
    totalDuration: 38,
    bonusCharge: 8,
    orderIndex,
  };
}

export function tickSpecialOrder(
  order: SpecialOrderState,
  dt: number,
): SpecialOrderState {
  const nextTime = order.timeRemaining - dt;
  if (nextTime <= 0) {
    return createSpecialOrder(order.orderIndex + 1);
  }
  return {
    ...order,
    timeRemaining: nextTime,
  };
}

export interface DeliveryBonusResult {
  nextCombo: ComboState;
  nextOrder: SpecialOrderState;
  comboBonusCharge: number;
  orderFulfilled: boolean;
  orderBonusCharge: number;
  totalBonusCharge: number;
}

export function evaluateTacoDeliveryBonus(
  combo: ComboState,
  order: SpecialOrderState,
  deliveredType: IngredientType,
): DeliveryBonusResult {
  if (deliveredType !== 'TACO_CLASSIC' && deliveredType !== 'TACO_SPICY') {
    return {
      nextCombo: combo,
      nextOrder: order,
      comboBonusCharge: 0,
      orderFulfilled: false,
      orderBonusCharge: 0,
      totalBonusCharge: 0,
    };
  }

  const nextStreak = combo.timerRemaining > 0 ? combo.streak + 1 : 1;
  const nextCombo: ComboState = {
    streak: nextStreak,
    timerRemaining: COMBO_WINDOW_SECONDS,
    maxStreak: Math.max(combo.maxStreak, nextStreak),
  };

  const comboBonusCharge =
    nextStreak >= 4 ? 10 : nextStreak === 3 ? 6 : nextStreak === 2 ? 3 : 0;

  const orderFulfilled = deliveredType === order.requiredType;
  const orderBonusCharge = orderFulfilled ? order.bonusCharge : 0;
  const nextOrder = orderFulfilled ? createSpecialOrder(order.orderIndex + 1) : order;

  return {
    nextCombo,
    nextOrder,
    comboBonusCharge,
    orderFulfilled,
    orderBonusCharge,
    totalBonusCharge: comboBonusCharge + orderBonusCharge,
  };
}

export interface MatchSummaryInput {
  victory: boolean;
  difficulty: DifficultyLevel;
  timeRemaining: number;
  initialTimerSeconds: number;
  tacosDelivered: number;
  maxComboStreak: number;
  activeFiresAtEnd: number;
  relicsCollected: number;
  worldsConquered: number;
}

export interface MatchSummaryResult {
  rank: MasteryRank;
  medals: string[];
}

export function computeMatchSummary(input: MatchSummaryInput): MatchSummaryResult {
  const medals: string[] = [];
  if (input.activeFiresAtEnd === 0) {
    medals.push('🔥 Cocina Sin Incendios');
  }
  if (input.maxComboStreak >= 3) {
    medals.push('🌶️ Racha Maestra x3+');
  }
  if (input.worldsConquered >= 3) {
    medals.push('🌍 Conquistador Dimensional');
  }
  if (input.relicsCollected >= 4) {
    medals.push('🦴 Cazador de Reliquias');
  }

  const timeRatio =
    input.initialTimerSeconds > 0
      ? Math.max(0, Math.min(1, input.timeRemaining / input.initialTimerSeconds))
      : 0;

  if (input.victory && timeRatio >= 0.35) {
    medals.push('⚡ Salvación Relámpago');
  }
  if (input.victory && input.difficulty === 'EXTINCTION') {
    medals.push('☄️ Superviviente Extinción');
  }

  let points = 0;
  if (input.victory) {
    points += 45;
    points += Math.round(timeRatio * 30);
    if (input.difficulty === 'VOLCANIC') points += 8;
    if (input.difficulty === 'EXTINCTION') points += 15;
  } else {
    points += Math.min(24, input.tacosDelivered * 4);
  }

  points += input.worldsConquered * 8;
  points += input.relicsCollected * 2;
  points += Math.min(12, input.maxComboStreak * 3);
  if (input.activeFiresAtEnd === 0) {
    points += 6;
  }

  let rank: MasteryRank;
  if (!input.victory) {
    rank = input.worldsConquered >= 2 || input.relicsCollected >= 4 ? 'B' : 'C';
  } else if (points >= 82) {
    rank = 'S';
  } else if (points >= 64) {
    rank = 'A';
  } else if (points >= 48) {
    rank = 'B';
  } else {
    rank = 'C';
  }

  return { rank, medals };
}

export interface CompassTargetInput {
  x: number;
  z: number;
  label: string;
  color: string;
}

// -Z is North (↑), +X is East (→), +Z is South (↓), -X is West (←)
const COMPASS_ARROWS = ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'];

export function computeNearestObjectiveCompass(
  playerX: number,
  playerZ: number,
  targets: CompassTargetInput[],
): CompassTargetSnapshot | null {
  if (targets.length === 0) return null;

  let best: CompassTargetInput = targets[0];
  let bestDist = Math.hypot(best.x - playerX, best.z - playerZ);
  for (let i = 1; i < targets.length; i++) {
    const t = targets[i];
    const d = Math.hypot(t.x - playerX, t.z - playerZ);
    if (d < bestDist) {
      bestDist = d;
      best = t;
    }
  }

  const dx = best.x - playerX;
  const dz = best.z - playerZ;
  if (bestDist < 1.5) {
    return {
      arrow: '★',
      distanceMeters: Math.round(bestDist),
      label: best.label,
      color: best.color,
    };
  }

  const angleRad = Math.atan2(dz, dx); // 0 = +X (East), +PI/2 = +Z (South), -PI/2 = -Z (North)
  const sector = Math.round(angleRad / (Math.PI / 4));
  const idx = ((sector % 8) + 8) % 8;

  return {
    arrow: COMPASS_ARROWS[idx],
    distanceMeters: Math.round(bestDist),
    label: best.label,
    color: best.color,
  };
}
