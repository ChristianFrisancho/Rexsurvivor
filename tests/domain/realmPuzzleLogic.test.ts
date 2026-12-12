import { describe, expect, it } from 'vitest';
import {
  activateHarmonicCrystal,
  createInitialCrystalCavernState,
  createInitialMagmaState,
  createInitialSunTempleState,
  evaluateMagmaStage2,
  lightMagmaBrazier,
  resetFrostCubes,
  ringSunGong,
  rotateSunPillar,
  slideFrostCube,
  tickSunTemple,
} from '../../src/domain/realmPuzzleLogic';

describe('realmPuzzleLogic', () => {
  it('completes Magma Sanctuary only after all 3 braziers and twin obsidian orb pads', () => {
    let s = createInitialMagmaState();
    expect(s.stage1Complete).toBe(false);

    s = lightMagmaBrazier(s, 0).nextState;
    s = lightMagmaBrazier(s, 1).nextState;
    expect(s.stage1Complete).toBe(false);

    const lastBrazier = lightMagmaBrazier(s, 2);
    expect(lastBrazier.newlyLit).toBe(true);
    expect(lastBrazier.stage1JustCompleted).toBe(true);
    s = lastBrazier.nextState;
    expect(s.stage1Complete).toBe(true);

    // Only one orb -> vault remains closed
    let st2 = evaluateMagmaStage2(s, true, false, true);
    expect(st2.vaultJustOpened).toBe(false);
    s = st2.nextState;

    // Both orbs on pads -> vault opens!
    st2 = evaluateMagmaStage2(s, true, true, false);
    expect(st2.vaultJustOpened).toBe(true);
    expect(st2.nextState.vaultOpen).toBe(true);
    expect(st2.nextState.conquered).toBe(true);
  });

  it('unlocks Sun Temple bridge on target angles and opens vault with sphere + inner switch', () => {
    let s = createInitialSunTempleState();
    // Initial angles [0, 3, 1], target [2, 1, 3]
    s = rotateSunPillar(s, 0).nextState; // [1, 3, 1]
    s = rotateSunPillar(s, 0).nextState; // [2, 3, 1]
    s = rotateSunPillar(s, 1).nextState; // [2, 0, 1]
    s = rotateSunPillar(s, 1).nextState; // [2, 1, 1]
    s = rotateSunPillar(s, 2).nextState; // [2, 1, 2]
    const alignRes = rotateSunPillar(s, 2); // [2, 1, 3]
    expect(alignRes.bridgeJustExtended).toBe(true);
    s = alignRes.nextState;

    s = ringSunGong(s);
    expect(s.gongTimer).toBe(6.0);

    // Ticks down cleanly without opening until both sphereOnAltar and innerSwitchHeld
    s = tickSunTemple(s, 1.5, true, false).nextState;
    expect(s.gongTimer).toBeCloseTo(4.5, 2);
    expect(s.vaultOpen).toBe(false);

    const openRes = tickSunTemple(s, 0.2, true, true);
    expect(openRes.vaultJustOpened).toBe(true);
    expect(openRes.nextState.conquered).toBe(true);
  });

  it('enforces Crystal Cavern harmonic sequence and solves 7x5 sliding frost cubes in 6 moves', () => {
    let s = createInitialCrystalCavernState();

    // Wrong note resets enteredSequence cleanly
    const bad = activateHarmonicCrystal(s, 2);
    expect(bad.status).toBe('WRONG');
    expect(bad.nextState.enteredSequence).toEqual([]);
    s = bad.nextState;

    // Target sequence is [0, 2, 1]
    s = activateHarmonicCrystal(s, 0).nextState;
    s = activateHarmonicCrystal(s, 2).nextState;
    const unlock = activateHarmonicCrystal(s, 1);
    expect(unlock.status).toBe('UNLOCKED');
    s = unlock.nextState;
    expect(s.iceWallShattered).toBe(true);

    // 6-move sliding frost cube solution:
    s = slideFrostCube(s, 0, 1, 0).nextState; // Cube 0 -> (1, 1)
    expect(s.cubes[0]).toEqual({ col: 1, row: 1 });
    s = slideFrostCube(s, 0, 0, 1).nextState; // Cube 0 -> (1, 2)
    expect(s.cubes[0]).toEqual({ col: 1, row: 2 });
    s = slideFrostCube(s, 0, 1, 0).nextState; // Cube 0 -> (3, 2) [Goal 1]
    expect(s.cubes[0]).toEqual({ col: 3, row: 2 });

    s = slideFrostCube(s, 1, 1, 0).nextState; // Cube 1 -> (5, 0)
    expect(s.cubes[1]).toEqual({ col: 5, row: 0 });
    s = slideFrostCube(s, 1, 0, 1).nextState; // Cube 1 -> (5, 3)
    expect(s.cubes[1]).toEqual({ col: 5, row: 3 });

    const finalSlide = slideFrostCube(s, 1, -1, 0); // Cube 1 -> (2, 3) [Goal 2]
    expect(finalSlide.nextState.cubes[1]).toEqual({ col: 2, row: 3 });
    expect(finalSlide.vaultJustOpened).toBe(true);
    expect(finalSlide.nextState.conquered).toBe(true);

    // Reset works while unsolved
    const partial = slideFrostCube(unlock.nextState, 0, 1, 0).nextState;
    expect(partial.cubes[0]).toEqual({ col: 1, row: 1 });
    const reset = resetFrostCubes(partial);
    expect(reset.cubes[0]).toEqual({ col: 0, row: 1 });
  });
});
