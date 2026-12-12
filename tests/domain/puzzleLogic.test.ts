import { describe, expect, it } from 'vitest';
import {
  createInitialPuzzleState,
  evaluatePressurePuzzle,
  getNextDinoClass,
} from '../../src/domain/puzzleLogic';

describe('puzzleLogic', () => {
  it('cycles dinosaur classes cleanly for Mutation Totem', () => {
    expect(getNextDinoClass('VELOCIRAPTOR')).toBe('TRICERATOPS');
    expect(getNextDinoClass('TRICERATOPS')).toBe('PYRORAPTOR');
    expect(getNextDinoClass('PYRORAPTOR')).toBe('VELOCIRAPTOR');
  });

  it('unlocks Mini-Dino first and Golden Chili second when both plates are pressed', () => {
    let state = createInitialPuzzleState();

    // Only one plate pressed -> nothing
    let res = evaluatePressurePuzzle(state, 0.1, true, false);
    expect(res.reward).toBeNull();
    state = res.nextState;

    // Both plates pressed -> Mini-Dino!
    res = evaluatePressurePuzzle(state, 0.1, true, true);
    expect(res.reward).toBe('MINI_DINO');
    state = res.nextState;

    // Holding plates still active does not re-trigger immediately
    res = evaluatePressurePuzzle(state, 1.0, true, true);
    expect(res.reward).toBeNull();
    state = res.nextState;

    // Release plates and wait cooldown
    res = evaluatePressurePuzzle(state, 4.5, false, false);
    state = res.nextState;

    // Second solve -> Golden Chili!
    res = evaluatePressurePuzzle(state, 0.1, true, true);
    expect(res.reward).toBe('GOLDEN_CHILI');
  });
});
