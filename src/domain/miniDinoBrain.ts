import { GAME_CONFIG } from '../config/gameConfig';
import type { AssemblySlots, CarriedItem, StationType } from '../types/gameTypes';
import { canAcceptAssemblyItem, type GrillState } from './recipeLogic';
import { WORLD_UNITS_PER_METER } from './worldCoordinates';

export const MINI_SPEED = 235 / WORLD_UNITS_PER_METER;
export const MINI_REACH = 2.1;

interface Station {
  id: string;
  type: StationType;
  wx: number;
  wz: number;
  grill: GrillState;
  assembly: AssemblySlots;
  boardItem: CarriedItem | null;
}

export interface HelperJob {
  target: Station;
  action: 'WATCH' | 'RESCUE' | 'TORTILLA' | 'CHOPPED_CHILI' | 'DELIVER';
}

// Process loaded helpers first. Claims last one frame so player actions always win.
export function chooseHelperJob(
  stations: readonly Station[],
  helper: { wx: number; wz: number; carriedItem: CarriedItem | null },
  claims: Set<string>,
  cookSpeed: number,
): HelperJob | null {
  const distance = (s: Station) => Math.hypot(s.wx - helper.wx, s.wz - helper.wz);
  let grill: Station | undefined;
  let deadline = Infinity;
  let tortillas: Station | undefined;
  if (!helper.carriedItem) {
    for (const s of stations) {
      if (s.type === 'CRATE_TORTILLA') tortillas = s;
      if (s.type !== 'COMAL' || claims.has(s.id)) continue;
      const g = s.grill;
      if (g.phase !== 'COOKED' && g.phase !== 'COOKING') continue;
      const remaining = (g.cookDuration - g.cookElapsed +
        GAME_CONFIG.timers.burnGraceSeconds - g.burnGraceElapsed) / cookSpeed;
      // Skip unreachable deadlines so a second batch can still be saved.
      if (distance(s) > MINI_REACH + remaining * MINI_SPEED) continue;
      if (remaining < deadline || (remaining === deadline && grill && distance(s) < distance(grill))) {
        grill = s;
        deadline = remaining;
      }
    }
  }

  const carryingChoppedChili =
    helper.carriedItem?.type === 'CHILI' && helper.carriedItem.state === 'CHOPPED';
  const meat = helper.carriedItem ? helper.carriedItem.type === 'MEAT' : !!grill;
  const slot = carryingChoppedChili ? 'chili:' : meat ? 'meat:' : 'tortilla:';
  let table: Station | undefined;
  let best = -Infinity;
  for (const s of stations) {
    if (s.type !== 'ASSEMBLY' || claims.has(slot + s.id)) continue;
    const a = s.assembly;
    if (helper.carriedItem) {
      if (!canAcceptAssemblyItem(a, helper.carriedItem)) continue;
    } else if (meat ? a.hasCookedMeat : a.hasTortilla) {
      continue;
    }
    const progress = carryingChoppedChili
      ? Number(a.hasTortilla || a.hasCookedMeat) + Number(a.choppedChilies > 0)
      : Number(meat ? a.hasTortilla : a.hasCookedMeat) + Number(a.choppedChilies > 0);
    const score = 20 * progress - distance(s);
    if (score > best) {
      best = score;
      table = s;
    }
  }
  if (table) claims.add(slot + table.id);
  if (helper.carriedItem) return table ? { target: table, action: 'DELIVER' } : null;
  // Rescue cooked food even if both tables are full.
  if (grill) {
    claims.add(grill.id);
    return { target: grill, action: grill.grill.phase === 'COOKED' ? 'RESCUE' : 'WATCH' };
  }

  const choppedChili = { type: 'CHILI', state: 'CHOPPED' } as const;
  let chiliTable: Station | undefined;
  best = -Infinity;
  for (const s of stations) {
    if (
      s.type !== 'ASSEMBLY' ||
      claims.has('chili:' + s.id) ||
      !canAcceptAssemblyItem(s.assembly, choppedChili)
    ) {
      continue;
    }
    const progress =
      Number(s.assembly.hasTortilla || s.assembly.hasCookedMeat) +
      Number(s.assembly.choppedChilies > 0);
    const score = 20 * progress - distance(s);
    if (score > best) {
      best = score;
      chiliTable = s;
    }
  }

  let chiliBoard: Station | undefined;
  best = Infinity;
  for (const s of stations) {
    if (
      s.type !== 'CHOP_BOARD' ||
      claims.has('chili-source:' + s.id) ||
      s.boardItem?.type !== 'CHILI' ||
      s.boardItem.state !== 'CHOPPED'
    ) {
      continue;
    }
    const score = distance(s);
    if (score < best) {
      best = score;
      chiliBoard = s;
    }
  }
  if (chiliTable && chiliBoard) {
    claims.add('chili:' + chiliTable.id);
    claims.add('chili-source:' + chiliBoard.id);
    return { target: chiliBoard, action: 'CHOPPED_CHILI' };
  }

  return table && tortillas ? { target: tortillas, action: 'TORTILLA' } : null;
}
