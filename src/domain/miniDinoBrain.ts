import { GAME_CONFIG } from '../config/gameConfig';
import type { AssemblySlots, CarriedItem, StationType } from '../types/gameTypes';
import type { GrillState } from './recipeLogic';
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
}

export interface HelperJob {
  target: Station;
  action: 'WATCH' | 'RESCUE' | 'TORTILLA' | 'DELIVER';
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

  const meat = helper.carriedItem ? helper.carriedItem.type === 'MEAT' : !!grill;
  const slot = meat ? 'meat:' : 'tortilla:';
  let table: Station | undefined;
  let best = -Infinity;
  for (const s of stations) {
    if (s.type !== 'ASSEMBLY' || claims.has(slot + s.id)) continue;
    const a = s.assembly;
    if (meat ? a.hasCookedMeat : a.hasTortilla) continue;
    const score = 20 * (Number(meat ? a.hasTortilla : a.hasCookedMeat) +
      Number(a.choppedChilies > 0)) - distance(s);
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
  return table && tortillas ? { target: tortillas, action: 'TORTILLA' } : null;
}
