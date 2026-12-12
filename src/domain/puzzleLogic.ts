import { GAME_CONFIG } from '../config/gameConfig';
import type { DinoClass } from '../types/gameTypes';

export type PuzzleReward = 'MINI_DINO' | 'GOLDEN_CHILI';

export interface PuzzleState {
  solvedCount: number;
  currentlySolved: boolean;
  cooldownRemaining: number;
}

export interface PuzzleEvaluation {
  nextState: PuzzleState;
  reward: PuzzleReward | null;
}

export function createInitialPuzzleState(): PuzzleState {
  return {
    solvedCount: 0,
    currentlySolved: false,
    cooldownRemaining: 0,
  };
}

export function getNextDinoClass(current: DinoClass): DinoClass {
  switch (current) {
    case 'VELOCIRAPTOR':
      return 'TRICERATOPS';
    case 'TRICERATOPS':
      return 'PYRORAPTOR';
    case 'PYRORAPTOR':
      return 'VELOCIRAPTOR';
  }
}

export function evaluatePressurePuzzle(
  state: PuzzleState,
  deltaSec: number,
  plateAActive: boolean,
  plateBActive: boolean,
): PuzzleEvaluation {
  const cooldown = Math.max(0, state.cooldownRemaining - deltaSec);
  const bothActive = plateAActive && plateBActive;

  if (!bothActive && state.currentlySolved) {
    return {
      nextState: {
        ...state,
        currentlySolved: false,
        cooldownRemaining: cooldown,
      },
      reward: null,
    };
  }

  if (bothActive && !state.currentlySolved && cooldown <= 0) {
    const nextCount = state.solvedCount + 1;
    const reward: PuzzleReward = nextCount % 2 === 1 ? 'MINI_DINO' : 'GOLDEN_CHILI';
    return {
      nextState: {
        solvedCount: nextCount,
        currentlySolved: true,
        cooldownRemaining: GAME_CONFIG.timers.puzzleResetCooldownSeconds,
      },
      reward,
    };
  }

  return {
    nextState: {
      ...state,
      cooldownRemaining: cooldown,
    },
    reward: null,
  };
}
