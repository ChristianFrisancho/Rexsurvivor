import { GAME_CONFIG } from '../config/gameConfig';
import type { CarriedItem, DinobotState, Point2D } from '../types/gameTypes';

export interface ReadyResourceSummary {
  id: string;
  kind: 'CHILI' | 'MEAT';
  x: number;
  y: number;
}

export interface DinobotDecisionInput {
  pos: Point2D;
  carriedItem: CarriedItem | null;
  meatStock: number;
  meatMax: number;
  chiliStock: number;
  chiliMax: number;
  holdingPlate: boolean;
  readyNodes: ReadyResourceSummary[];
}

export interface DinobotDecision {
  state: DinobotState;
  targetKind: 'CHILI' | 'MEAT' | null;
  targetNodeId: string | null;
  destination: Point2D | null;
}

export function isInsideKitchen(pos: Point2D, padding = 10): boolean {
  const b = GAME_CONFIG.world.kitchenBounds;
  return (
    pos.x >= b.minX - padding &&
    pos.x <= b.maxX + padding &&
    pos.y >= b.minY - padding &&
    pos.y <= b.maxY + padding
  );
}

export function computeNavigationTarget(from: Point2D, to: Point2D): Point2D {
  const fromIn = isInsideKitchen(from, 8);
  const toIn = isInsideKitchen(to, 8);
  const gates = GAME_CONFIG.world.gates;

  if (fromIn && !toIn) {
    // Pick gate closest to destination
    const gateList = [gates.west, gates.east, gates.north, gates.south];
    return pickClosestPoint(to, gateList);
  }

  if (!fromIn && toIn) {
    // Pick gate closest to Dinobot current exterior position
    const gateList = [gates.west, gates.east, gates.north, gates.south];
    const entryGate = pickClosestPoint(from, gateList);
    const distToGate = Math.hypot(entryGate.x - from.x, entryGate.y - from.y);
    if (distToGate > 44) {
      return entryGate;
    }
  }

  // Inside kitchen: steer around central Laser Core if crossing straight through (1000, 750)
  if (fromIn && toIn) {
    const core = GAME_CONFIG.world.laserCorePos;
    const distFromCore = Math.hypot(from.x - core.x, from.y - core.y);
    const crossesCoreLine =
      Math.min(from.x, to.x) < core.x + 48 &&
      Math.max(from.x, to.x) > core.x - 48 &&
      Math.min(from.y, to.y) < core.y + 48 &&
      Math.max(from.y, to.y) > core.y - 48;
    if (crossesCoreLine && distFromCore < 150) {
      const bypassY = from.y <= core.y ? core.y - 82 : core.y + 82;
      if (Math.abs(from.y - bypassY) > 18) {
        return { x: from.x, y: bypassY };
      }
    }
  }

  return to;
}

function pickClosestPoint(ref: Point2D, points: Point2D[]): Point2D {
  let best = points[0];
  let bestDist = Infinity;
  for (const p of points) {
    const d = Math.hypot(p.x - ref.x, p.y - ref.y);
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return best;
}

export function decideDinobotAction(
  input: DinobotDecisionInput,
): DinobotDecision {
  if (input.holdingPlate) {
    return {
      state: 'HOLDING_PLATE',
      targetKind: null,
      targetNodeId: null,
      destination: null,
    };
  }

  if (input.carriedItem) {
    if (input.carriedItem.type === 'CHILI' && input.carriedItem.state === 'RAW') {
      return {
        state: 'RETURNING_TO_CRATE',
        targetKind: 'CHILI',
        targetNodeId: null,
        destination: null,
      };
    }
    if (input.carriedItem.type === 'MEAT' && input.carriedItem.state === 'RAW') {
      return {
        state: 'RETURNING_TO_CRATE',
        targetKind: 'MEAT',
        targetNodeId: null,
        destination: null,
      };
    }
    // Carrying non-forageable item (e.g., player handed off mid-task): hold steady
    return {
      state: 'IDLE',
      targetKind: null,
      targetNodeId: null,
      destination: null,
    };
  }

  const chiliNeeded = input.chiliStock < Math.min(input.chiliMax, 6);
  const meatNeeded = input.meatStock < Math.min(input.meatMax, 7);

  if (!chiliNeeded && !meatNeeded) {
    return {
      state: 'IDLE',
      targetKind: null,
      targetNodeId: null,
      destination: null,
    };
  }

  const chiliRatio = input.chiliStock / Math.max(1, input.chiliMax);
  const meatRatio = input.meatStock / Math.max(1, input.meatMax);
  const primaryKind: 'CHILI' | 'MEAT' =
    chiliNeeded && (!meatNeeded || chiliRatio <= meatRatio) ? 'CHILI' : 'MEAT';
  const secondaryKind: 'CHILI' | 'MEAT' = primaryKind === 'CHILI' ? 'MEAT' : 'CHILI';

  const pickNode = (kind: 'CHILI' | 'MEAT') => {
    const candidates = input.readyNodes.filter((n) => n.kind === kind);
    if (candidates.length === 0) return null;
    let best = candidates[0];
    let bestDist = Infinity;
    for (const c of candidates) {
      const d = Math.hypot(c.x - input.pos.x, c.y - input.pos.y);
      if (d < bestDist) {
        bestDist = d;
        best = c;
      }
    }
    return best;
  };

  let chosen = pickNode(primaryKind);
  if (!chosen && ((secondaryKind === 'CHILI' && chiliNeeded) || (secondaryKind === 'MEAT' && meatNeeded))) {
    chosen = pickNode(secondaryKind);
  }

  if (!chosen) {
    return {
      state: 'IDLE',
      targetKind: null,
      targetNodeId: null,
      destination: null,
    };
  }

  return {
    state: 'MOVING_TO_RESOURCE',
    targetKind: chosen.kind,
    targetNodeId: chosen.id,
    destination: { x: chosen.x, y: chosen.y },
  };
}
