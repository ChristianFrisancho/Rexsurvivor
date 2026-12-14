import RAPIER from '@dimforge/rapier3d-compat';
import { PARTNER_PASS_DISTANCE, type PhysicsWorld } from '../engine3d/PhysicsWorld';

interface Position {
  x: number;
  z: number;
}

interface RouteNode extends Position {
  column: number;
  row: number;
  cost: number;
  estimate: number;
  parent: RouteNode | null;
}

const STEP = 1.5;
const NEIGHBORS = [
  [1, 0], [0, 1], [-1, 0], [0, -1],
  [1, 1], [-1, 1], [-1, -1], [1, -1],
];
const WAYPOINT_RADIUS = 0.24;
const MAX_SEARCH_NODES = 1600;
const SEARCH_NODES_PER_FRAME = 24;
const MIN_PROGRESS = 0.3;
const STUCK_SECONDS = 0.65;

const distance = (a: Position, b: Position) => Math.hypot(a.x - b.x, a.z - b.z);

export class DinobotNavigator {
  // A horizontal sweep with the character's radius plus its controller clearance.
  private readonly probe: RAPIER.Ball;
  private partner?: Position;

  constructor(radius = 0.6, private readonly avoidAllPlayers = false) {
    this.probe = new RAPIER.Ball(radius);
  }
  private route: Position[] = [];
  private goal: Position | null = null;
  private task = '';
  private search: Generator<void, Position[] | null> | null = null;
  private progressDistance = Infinity;
  private stalledSeconds = 0;
  private reroutes = 0;

  reset(): void {
    this.task = '';
    this.goal = null;
    this.clearRoute();
    this.reroutes = 0;
  }

  // Give a moving player the lane before physical contact. Pick the nearer
  // shoulder of the lane and try the other side if a prop blocks the step.
  yieldDirection(
    physics: PhysicsWorld, from: Position,
    player: Position & { facingX: number; facingZ: number; isMoving: boolean },
  ): Position | null {
    if (!player.isMoving) return null;
    const dx = from.x - player.x;
    const dz = from.z - player.z;
    const ahead = dx * player.facingX + dz * player.facingZ;
    const offset = dz * player.facingX - dx * player.facingZ;
    if (ahead <= 0 || ahead > 4.8 || Math.abs(offset) >= PARTNER_PASS_DISTANCE) return null;
    this.partner = player;
    const side = offset < 0 ? -1 : 1;
    for (const sign of [side, -side]) {
      const x = -player.facingZ * sign;
      const z = player.facingX * sign;
      if (this.isClear(physics, from, { x: from.x + x, z: from.z + z })) return { x, z };
    }
    return null;
  }

  // A null waypoint means wait (including while searching); false means the task is blocked.
  nextWaypoint(
    physics: PhysicsWorld,
    task: string,
    from: Position & { id?: 1 | 2 },
    target: Position,
    stopRadius: number,
    dt: number,
  ): Position | null | false {
    this.partner = from.id ? physics.getPendingPartner(from.id) : undefined;
    if (this.task !== task) {
      this.reset();
      this.task = task;
    }
    if (distance(from, target) <= stopRadius) {
      this.clearRoute();
      this.reroutes = 0;
      return null;
    }
    if (this.goal && distance(this.goal, target) > 3 && !this.search) {
      this.clearRoute();
      this.reroutes = 0;
    }

    if (this.route.length && distance(from, this.route[0]) <= WAYPOINT_RADIUS) {
      this.route.shift();
      this.progressDistance = Infinity;
      // Take the next visible shortcut without cutting the corner of a collider.
      while (this.route.length > 1 && this.isClear(physics, from, this.route[1])) {
        this.route.shift();
      }
    }

    if (this.route.length) {
      const remaining = distance(from, this.route[0]);
      if (remaining < this.progressDistance - MIN_PROGRESS) {
        this.progressDistance = remaining;
        this.stalledSeconds = 0;
      } else {
        this.stalledSeconds += dt;
      }
      const ahead = Math.min(1, 1 / (remaining || 1));
      const waypoint = this.route[0];
      const lookahead = {
        x: from.x + (waypoint.x - from.x) * ahead,
        z: from.z + (waypoint.z - from.z) * ahead,
      };
      if (this.stalledSeconds < STUCK_SECONDS && this.isClear(physics, from, lookahead)) {
        return waypoint;
      }

      this.clearRoute();
      if (++this.reroutes > 2) return false;
    }

    if (!this.search) {
      this.goal = { x: target.x, z: target.z };
      this.search = this.findRoute(physics, { x: from.x, z: from.z }, this.goal, stopRadius);
    }

    for (let i = 0; i < SEARCH_NODES_PER_FRAME; i++) {
      const result = this.search.next();
      if (!result.done) continue;
      this.search = null;
      if (!result.value) return false;
      this.route = result.value;
      return this.route[0];
    }
    return null;
  }

  private clearRoute(): void {
    this.route = [];
    this.search = null;
    this.progressDistance = Infinity;
    this.stalledSeconds = 0;
  }

  private isClear(physics: PhysicsWorld, from: Position, to: Position): boolean {
    // Test the whole segment against the player's reserved position. Allow
    // an outward escape when the player just moved inside the planning margin.
    if (this.partner) {
      const x = from.x - this.partner.x;
      const z = from.z - this.partner.z;
      const dx = to.x - from.x;
      const dz = to.z - from.z;
      const dot = x * dx + z * dz;
      if (dot < 0) {
        const t = Math.min(1, -dot / (dx * dx + dz * dz));
        if ((x + t * dx) ** 2 + (z + t * dz) ** 2 < PARTNER_PASS_DISTANCE ** 2) return false;
      }
    }
    return !physics.world.castShape(
      { x: from.x, y: 0.85, z: from.z },
      { x: 0, y: 0, z: 0, w: 1 },
      { x: to.x - from.x, y: 0, z: to.z - from.z },
      this.probe,
      0,
      1,
      false,
      RAPIER.QueryFilterFlags.EXCLUDE_SENSORS |
        (this.avoidAllPlayers ? 0 : RAPIER.QueryFilterFlags.EXCLUDE_KINEMATIC),
    );
  }

  private *findRoute(
    physics: PhysicsWorld,
    start: Position,
    target: Position,
    stopRadius: number,
  ): Generator<void, Position[] | null> {
    const arrivalRadius = Math.max(0, stopRadius - 0.4);
    const startNode: RouteNode = {
      ...start, column: 0, row: 0, cost: 0, estimate: 0, parent: null,
    };
    const open = [startNode];
    const bestCost = new Map<string, number>([['0,0', 0]]);

    // Search the real collider layout in small slices, so blocked routes do not stall a frame.
    for (let expanded = 0; open.length && expanded < MAX_SEARCH_NODES; expanded++) {
      let best = 0;
      for (let i = 1; i < open.length; i++) {
        if (open[i].estimate < open[best].estimate) best = i;
      }
      const [node] = open.splice(best, 1);
      if (node.cost > (bestCost.get(`${node.column},${node.row}`) ?? Infinity)) continue;

      const remaining = distance(node, target);
      const fraction = remaining === 0 ? 0 : Math.max(0, 1 - arrivalRadius / remaining);
      const approach = {
        x: node.x + (target.x - node.x) * fraction,
        z: node.z + (target.z - node.z) * fraction,
      };
      if (fraction === 0 || this.isClear(physics, node, approach)) {
        const route: Position[] = fraction === 0 ? [] : [approach];
        for (let next: RouteNode | null = node; next.parent; next = next.parent) {
          route.push(next);
        }
        return route.reverse();
      }

      for (const [dc, dr] of NEIGHBORS) {
        const column = node.column + dc;
        const row = node.row + dr;
        const key = `${column},${row}`;
        const cost = node.cost + Math.hypot(dc, dr) * STEP;
        if (cost >= (bestCost.get(key) ?? Infinity)) continue;
        const next = { x: start.x + column * STEP, z: start.z + row * STEP };
        if (!this.isClear(physics, node, next)) continue;
        bestCost.set(key, cost);
        const estimate = cost + Math.max(0, distance(next, target) - arrivalRadius) * 1.2;
        open.push({ ...next, column, row, cost, estimate, parent: node });
      }
      yield;
    }
    return null;
  }
}
