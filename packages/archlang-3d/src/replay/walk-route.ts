/** A bounded, resumable A* search over walkable floor samples and real stair flights. */
import type { WalkFloor, WalkPose } from "./walk.js";
import { pushAll } from "../many.js";

const STEP = 60;
const LIMIT = 60000;
type Point = Pick<WalkPose, "position">;
const distance = (a: Point, b: Point) =>
  Math.hypot(a.position[0] - b.position[0], a.position[1] - b.position[1], a.position[2] - b.position[2]);

// A straight edge cannot slide or switch floors. Reuse placement's disk, openings and support.
function clear(f: WalkFloor, a: WalkPose, b: WalkPose) {
  return f.clearPath(a.position, b.position);
}

// Sample the same continuous surface as manual walking. Reject a flight blocked by a
// wall, furniture, a missing slab cut, or a different stair sharing its footprint.
function trace(f: WalkFloor, start: WalkPose, points: { x: number; z: number }[], id: string, from: number) {
  const path = [start];
  for (const { x, z } of points) {
    const [sx, , sz] = path[path.length - 1]!.position;
    const count = Math.ceil(Math.hypot(x - sx, z - sz) / STEP);
    if (count + path.length > 4096) return;
    for (let i = 1; i <= count; i++) {
      const at = path[path.length - 1]!;
      const next = f.resume({
        ...at,
        position: [sx + ((x - sx) * i) / count, at.position[1], sz + ((z - sz) * i) / count],
      });
      if (!next || (next.stair && (next.stair.id !== id || next.stair.from !== from))) return;
      path.push(next);
    }
  }
  return path;
}

interface Node {
  pose: WalkPose;
  cost: number;
  parent?: Node;
  // Only stair edges need intermediate poses. Ordinary edges are straight.
  edge?: WalkPose[];
  done?: boolean;
  links?: { to: Node; path: WalkPose[] }[];
}
const node = (pose: WalkPose): Node => ({ pose, cost: Infinity });
type Entry = { item: Node; score: number };
function frontier() {
  const heap: Entry[] = [];
  return {
    push(item: Node, score: number) {
      let i = heap.length;
      while (i > 0) {
        const parent = (i - 1) >> 1;
        if (heap[parent]!.score <= score) break;
        heap[i] = heap[parent]!;
        i = parent;
      }
      heap[i] = { item, score };
    },
    pop() {
      const top = heap[0];
      const last = heap.pop();
      if (last && heap.length) {
        let i = 0;
        while (2 * i + 1 < heap.length) {
          let j = 2 * i + 1;
          if (j + 1 < heap.length && heap[j + 1]!.score < heap[j]!.score) j++;
          if (heap[j]!.score >= last.score) break;
          heap[i] = heap[j]!;
          i = j;
        }
        heap[i] = last;
      }
      return top?.item;
    },
  };
}

function pathOf(end: Node, floors: Map<number, WalkFloor>) {
  const chain: Node[] = [];
  for (let n: Node | undefined = end; n; n = n.parent) chain.push(n);
  chain.reverse();
  const points = [chain[0]!.pose];
  // String-pull on a single floor, never shortcut across a stairwell or through a corner.
  for (let i = 0; i < chain.length - 1; ) {
    const next = chain[i + 1]!;
    if (next.edge) {
      pushAll(points, next.edge.slice(1));
      i++;
      continue;
    }
    const a = chain[i]!.pose;
    let j = i + 1;
    while (
      j + 1 < chain.length &&
      !chain[j + 1]!.edge &&
      j - i < 48 &&
      clear(floors.get(a.level)!, a, chain[j + 1]!.pose)
    )
      j++;
    points.push(chain[j]!.pose);
    i = j;
  }
  return points;
}

/** Yields periodically so the host can repaint or cancel without a worker or a clock here.
 * The returned path includes both ends. No path means the host must stay at the start.
 * Only an explicit room request may settle for another reachable spot in the same room. */
export function* walkRoute(
  building: readonly WalkFloor[],
  start: WalkPose,
  goal: WalkPose,
  options?: { allowRoomFallback?: boolean },
): Generator<void, WalkPose[] | undefined> {
  const floors = new Map(building.map((f) => [f.level.level, f]));
  const first = floors.get(start.level);
  const target = floors.get(goal.level);
  if (!first?.resume(start) || !target) return;
  if (goal.stair ? !target.resume(goal)?.stair : !target.place(goal.position[0], goal.position[2], 0, 0)) return;
  if (!start.stair && !goal.stair && start.level === goal.level && clear(first, start, goal)) return [start, goal];
  // Large open galleries can exhaust the search budget before reaching a
  // distant opening. First span them on a coarser grid, still sweeping the
  // full body on every edge. Small plans can afford a finer retry for tight turns.
  const area = building.reduce((sum, f) => sum + f.extent.width * f.extent.depth, 0);
  if (area > 1_000_000_000) {
    const wide = yield* search(building, floors, start, goal, 480, LIMIT / 2);
    if (wide) return wide;
  }
  const room = options?.allowRoomFallback && !goal.stair ? target.roomAt(goal.position) : null;
  const refine = area <= 250_000_000;
  const route = yield* search(building, floors, start, goal, 160, LIMIT, refine ? null : room);
  if (route || !refine) return route;
  return yield* search(building, floors, start, goal, 80, LIMIT, room);
}

function* search(
  building: readonly WalkFloor[],
  floors: Map<number, WalkFloor>,
  start: WalkPose,
  goal: WalkPose,
  cell: number,
  limit: number,
  room?: string | null,
): Generator<void, WalkPose[] | undefined> {
  const root = node(start),
    end = node(goal);
  const anchors = new Map<number, Node[]>();
  function add(n: Node) {
    const level = n.pose.level;
    const list = anchors.get(level) ?? [];
    list.push(n);
    anchors.set(level, list);
  }
  if (!goal.stair) add(end);
  if (cell > 160) {
    // Do not depend on a coarse grid point landing inside a narrow doorway.
    for (const f of building)
      for (const o of f.level.openings) {
        if (o.kind === "window") continue;
        const pose = f.place(o.centre[0] / 1000, o.centre[1] / 1000, 0, 0);
        if (pose) add(node(pose));
      }
  }
  function link(a: Node, b: Node, path: WalkPose[]) {
    a.links ??= [];
    a.links.push({ to: b, path });
  }
  for (const f of building)
    for (const e of f.entrances) {
      const upper = floors.get(e.target);
      if (!upper || upper.level.elevation <= f.level.elevation) continue;
      const back = upper.entrances.find((q) => q.target === f.level.level && q.id === e.id);
      if (!back) continue;
      const turns = [...e.turns, { x: back.pose.position[0], z: back.pose.position[2] }];
      const path = trace(f, e.pose, turns, e.id, f.level.level);
      const last = path?.[path.length - 1];
      if (!path || !last || last.level !== e.target || last.stair) continue;
      const low = node(e.pose),
        high = node(back.pose);
      add(low);
      add(high);
      link(low, high, path);
      link(high, low, [...path].reverse());
      // A bookmark on a stair can only be reached along that flight. Never expose
      // it to the ordinary floor grid, even where two flights overlap in plan.
      const join = (pose: WalkPose) => {
        const stair = pose.stair;
        if (stair?.id !== e.id || stair.from !== f.level.level || stair.to !== e.target) return;
        // Join the nearest segment, not the nearest sample: otherwise the
        // camera can walk a few centimetres past its destination and back.
        const [px, py, pz] = pose.position;
        let best = Infinity,
          i = 0,
          x = 0,
          z = 0;
        for (let j = 1; j < path.length; j++) {
          const [u, v, w] = path[j - 1]!.position;
          const [a, b, c] = path[j]!.position;
          const dx = a - u,
            dy = b - v,
            dz = c - w;
          const d = dx * dx + dy * dy + dz * dz;
          const t = d ? Math.min(1, Math.max(0, ((px - u) * dx + (py - v) * dy + (pz - w) * dz) / d)) : 0;
          const gap = (px - u - t * dx) ** 2 + (py - v - t * dy) ** 2 + (pz - w - t * dz) ** 2;
          if (gap < best) {
            best = gap;
            i = j - 1 + t;
            x = u + t * dx;
            z = w + t * dz;
          }
        }
        const spur = trace(f, pose, [{ x, z }], e.id, f.level.level);
        if (spur) return { low: Math.ceil(i), high: Math.floor(i) + 1, spur };
      };
      const a = join(start),
        b = join(goal);
      if (a) {
        link(root, low, [...a.spur, ...path.slice(0, a.low).reverse()]);
        link(root, high, [...a.spur, ...path.slice(a.high)]);
      }
      if (b) {
        const arrival = b.spur.reverse();
        link(low, end, [...path.slice(0, b.low), ...arrival]);
        link(high, end, [...path.slice(b.high).reverse(), ...arrival]);
        if (a) {
          if (distance(start, goal) < 0.001) return [start, goal];
          const between = a.low < b.low ? path.slice(a.high, b.low) : path.slice(b.high, a.low).reverse();
          link(root, end, [...a.spur, ...between, ...arrival]);
        }
      }
    }
  const queue = frontier();
  root.cost = 0;
  queue.push(root, 0);
  const cells = new Map<string, Node | null>();
  for (let expanded = 0; expanded < limit; ) {
    const at = queue.pop();
    if (!at) break;
    if (at.done) continue;
    if (at === end) return pathOf(end, floors);
    at.done = true;
    if (++expanded % 96 === 0) yield;
    const here = at.pose;
    const floor = floors.get(here.level)!;
    const visit = (n: Node, edge?: WalkPose[]) => {
      if (n.done) return;
      let cost = at.cost;
      if (edge) for (let i = 1; i < edge.length; i++) cost += distance(edge[i - 1]!, edge[i]!);
      else cost += distance(here, n.pose);
      if (cost >= n.cost || (!edge && !clear(floor, here, n.pose))) return;
      n.cost = cost;
      n.parent = at;
      if (edge) n.edge = edge;
      else delete n.edge;
      queue.push(n, cost + distance(n.pose, goal));
    };
    for (const { to, path } of at.links ?? []) visit(to, path);
    if (here.stair) continue;
    for (const n of anchors.get(here.level) ?? []) if (distance(here, n.pose) <= cell * 2) visit(n);
    const cx = Math.round(here.position[0] / cell),
      cz = Math.round(here.position[2] / cell);
    for (let i = cx - 1; i <= cx + 1; i++)
      for (let j = cz - 1; j <= cz + 1; j++) {
        const key = here.level + "/" + i + "/" + j;
        let n = cells.get(key);
        if (n === undefined) {
          const pose = floor.place(i * cell, j * cell, 0, 0);
          n = pose ? node(pose) : null;
          cells.set(key, n);
        }
        if (n) visit(n);
      }
  }

  // A row of fixtures can divide a room. Pick a reached cell, favouring some
  // space around the visitor. Never fall back across a level or room boundary.
  if (!room) return;
  const floor = floors.get(goal.level)!;
  let closest: Node | undefined;
  let score = Infinity,
    checked = 0;
  for (const n of cells.values()) {
    if (++checked % 384 === 0) yield;
    if (!n?.done || n.pose.level !== goal.level) continue;
    const gap = distance(n.pose, goal);
    if (gap >= score || floor.roomAt(n.pose.position) !== room) continue;
    const cost = gap + (1 - floor.pace(n.pose)) * 1500;
    if (cost < score) {
      closest = n;
      score = cost;
    }
  }
  if (!closest) return;
  const path = pathOf(closest, floors);
  const [x, , z] = closest.pose.position;
  path[path.length - 1] = {
    ...closest.pose,
    yaw: Math.atan2(goal.position[0] - x, z - goal.position[2]),
    pitch: goal.pitch,
  };
  return path;
}
