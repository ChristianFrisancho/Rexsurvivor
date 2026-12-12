export interface GridPos {
  col: number;
  row: number;
}

/* ---------------- REALM 1: MAGMA SANCTUARY ---------------- */

export interface MagmaRealmState {
  braziersLit: [boolean, boolean, boolean];
  stage1Complete: boolean;
  orbAOnPad: boolean;
  orbBOnPad: boolean;
  switchHeld: boolean;
  vaultOpen: boolean;
  conquered: boolean;
}

export function createInitialMagmaState(): MagmaRealmState {
  return {
    braziersLit: [false, false, false],
    stage1Complete: false,
    orbAOnPad: false,
    orbBOnPad: false,
    switchHeld: false,
    vaultOpen: false,
    conquered: false,
  };
}

export function lightMagmaBrazier(
  state: MagmaRealmState,
  brazierIndex: 0 | 1 | 2,
): { nextState: MagmaRealmState; newlyLit: boolean; stage1JustCompleted: boolean } {
  if (state.braziersLit[brazierIndex]) {
    return { nextState: state, newlyLit: false, stage1JustCompleted: false };
  }
  const nextBraziers: [boolean, boolean, boolean] = [...state.braziersLit] as [
    boolean,
    boolean,
    boolean,
  ];
  nextBraziers[brazierIndex] = true;
  const stage1Complete = nextBraziers.every(Boolean);
  const stage1JustCompleted = !state.stage1Complete && stage1Complete;
  return {
    nextState: {
      ...state,
      braziersLit: nextBraziers,
      stage1Complete,
    },
    newlyLit: true,
    stage1JustCompleted,
  };
}

export function evaluateMagmaStage2(
  state: MagmaRealmState,
  orbAOnPad: boolean,
  orbBOnPad: boolean,
  switchHeld: boolean,
): { nextState: MagmaRealmState; vaultJustOpened: boolean } {
  const shouldOpen = state.vaultOpen || (state.stage1Complete && orbAOnPad && orbBOnPad);
  const vaultJustOpened = !state.vaultOpen && shouldOpen;
  return {
    nextState: {
      ...state,
      orbAOnPad,
      orbBOnPad,
      switchHeld,
      vaultOpen: shouldOpen,
      conquered: state.conquered || shouldOpen,
    },
    vaultJustOpened,
  };
}

/* ---------------- REALM 2: SUN TEMPLE ---------------- */

export interface SunTempleRealmState {
  pillarAngles: [number, number, number];
  targetAngles: readonly [number, number, number];
  bridgeExtended: boolean;
  gongTimer: number;
  sphereOnAltar: boolean;
  innerSwitchHeld: boolean;
  vaultOpen: boolean;
  conquered: boolean;
}

export function createInitialSunTempleState(): SunTempleRealmState {
  return {
    pillarAngles: [0, 3, 1],
    targetAngles: [2, 1, 3],
    bridgeExtended: false,
    gongTimer: 0,
    sphereOnAltar: false,
    innerSwitchHeld: false,
    vaultOpen: false,
    conquered: false,
  };
}

export function rotateSunPillar(
  state: SunTempleRealmState,
  pillarIndex: 0 | 1 | 2,
): { nextState: SunTempleRealmState; bridgeJustExtended: boolean } {
  const nextAngles: [number, number, number] = [...state.pillarAngles] as [
    number,
    number,
    number,
  ];
  nextAngles[pillarIndex] = (nextAngles[pillarIndex] + 1) % 4;
  const aligned =
    nextAngles[0] === state.targetAngles[0] &&
    nextAngles[1] === state.targetAngles[1] &&
    nextAngles[2] === state.targetAngles[2];
  const bridgeExtended = state.bridgeExtended || aligned;
  const bridgeJustExtended = !state.bridgeExtended && bridgeExtended;
  return {
    nextState: {
      ...state,
      pillarAngles: nextAngles,
      bridgeExtended,
    },
    bridgeJustExtended,
  };
}

export function ringSunGong(state: SunTempleRealmState): SunTempleRealmState {
  return {
    ...state,
    gongTimer: 6.0,
  };
}

export function tickSunTemple(
  state: SunTempleRealmState,
  deltaSec: number,
  sphereOnAltar: boolean,
  innerSwitchHeld: boolean,
): { nextState: SunTempleRealmState; vaultJustOpened: boolean } {
  const nextTimer = Math.max(0, state.gongTimer - deltaSec);
  const shouldOpen =
    state.vaultOpen || (state.bridgeExtended && sphereOnAltar && innerSwitchHeld);
  const vaultJustOpened = !state.vaultOpen && shouldOpen;
  return {
    nextState: {
      ...state,
      gongTimer: nextTimer,
      sphereOnAltar,
      innerSwitchHeld,
      vaultOpen: shouldOpen,
      conquered: state.conquered || shouldOpen,
    },
    vaultJustOpened,
  };
}

/* ---------------- REALM 3: CRYSTAL CAVERN ---------------- */

export const FROST_GRID_COLS = 7;
export const FROST_GRID_ROWS = 5;
export const FROST_GRID_BUMPERS: readonly GridPos[] = [
  { col: 2, row: 1 },
  { col: 4, row: 2 },
  { col: 1, row: 3 },
  { col: 5, row: 4 },
  { col: 6, row: 0 },
];
export const FROST_GRID_GOALS: readonly [GridPos, GridPos] = [
  { col: 3, row: 2 },
  { col: 2, row: 3 },
];

export interface CrystalCavernRealmState {
  targetSequence: readonly [number, number, number];
  enteredSequence: number[];
  iceWallShattered: boolean;
  cubes: [GridPos, GridPos];
  vaultOpen: boolean;
  conquered: boolean;
}

export function createInitialCrystalCavernState(): CrystalCavernRealmState {
  return {
    targetSequence: [0, 2, 1],
    enteredSequence: [],
    iceWallShattered: false,
    cubes: [
      { col: 0, row: 1 },
      { col: 3, row: 0 },
    ],
    vaultOpen: false,
    conquered: false,
  };
}

export function activateHarmonicCrystal(
  state: CrystalCavernRealmState,
  crystalIdx: number,
): { nextState: CrystalCavernRealmState; status: 'PROGRESS' | 'WRONG' | 'UNLOCKED' | 'ALREADY_OPEN' } {
  if (state.iceWallShattered) {
    return { nextState: state, status: 'ALREADY_OPEN' };
  }
  const nextSeq = [...state.enteredSequence, crystalIdx];
  const stepIdx = nextSeq.length - 1;
  if (state.targetSequence[stepIdx] !== crystalIdx) {
    return {
      nextState: {
        ...state,
        enteredSequence: [],
      },
      status: 'WRONG',
    };
  }
  if (nextSeq.length === state.targetSequence.length) {
    return {
      nextState: {
        ...state,
        enteredSequence: nextSeq,
        iceWallShattered: true,
      },
      status: 'UNLOCKED',
    };
  }
  return {
    nextState: {
      ...state,
      enteredSequence: nextSeq,
    },
    status: 'PROGRESS',
  };
}

function isBumperOrOtherCube(
  col: number,
  row: number,
  otherCube: GridPos,
): boolean {
  if (col < 0 || col >= FROST_GRID_COLS || row < 0 || row >= FROST_GRID_ROWS) {
    return true;
  }
  if (otherCube.col === col && otherCube.row === row) {
    return true;
  }
  return FROST_GRID_BUMPERS.some((b) => b.col === col && b.row === row);
}

export function areFrostGoalsSolved(cubes: readonly [GridPos, GridPos]): boolean {
  return FROST_GRID_GOALS.every((goal) =>
    cubes.some((c) => c.col === goal.col && c.row === goal.row),
  );
}

export function slideFrostCube(
  state: CrystalCavernRealmState,
  cubeIndex: 0 | 1,
  dCol: -1 | 0 | 1,
  dRow: -1 | 0 | 1,
): { nextState: CrystalCavernRealmState; moved: boolean; vaultJustOpened: boolean } {
  if (!state.iceWallShattered || (dCol === 0 && dRow === 0)) {
    return { nextState: state, moved: false, vaultJustOpened: false };
  }
  const other = state.cubes[cubeIndex === 0 ? 1 : 0];
  let curCol = state.cubes[cubeIndex].col;
  let curRow = state.cubes[cubeIndex].row;
  let moved = false;

  while (!isBumperOrOtherCube(curCol + dCol, curRow + dRow, other)) {
    curCol += dCol;
    curRow += dRow;
    moved = true;
  }

  if (!moved) {
    return { nextState: state, moved: false, vaultJustOpened: false };
  }

  const nextCubes: [GridPos, GridPos] = [
    cubeIndex === 0 ? { col: curCol, row: curRow } : state.cubes[0],
    cubeIndex === 1 ? { col: curCol, row: curRow } : state.cubes[1],
  ];
  const solvedNow = state.vaultOpen || areFrostGoalsSolved(nextCubes);
  const vaultJustOpened = !state.vaultOpen && solvedNow;

  return {
    nextState: {
      ...state,
      cubes: nextCubes,
      vaultOpen: solvedNow,
      conquered: state.conquered || solvedNow,
    },
    moved: true,
    vaultJustOpened,
  };
}

export function resetFrostCubes(state: CrystalCavernRealmState): CrystalCavernRealmState {
  if (state.vaultOpen) return state;
  return {
    ...state,
    cubes: [
      { col: 0, row: 1 },
      { col: 3, row: 0 },
    ],
  };
}
