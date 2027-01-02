/**
 * EGRESS FACTS: `describe(src, { facts: ["egress"] })`. Opt-in (card RM1.2b, backlog M.16).
 *
 * For every room of the building: what a person must pass to get outside by the drawn doors, and
 * whether two routes share no connector with each other. These are facts about the
 * drawn door graph. They are measured against no code and say nothing of compliance.
 *
 * **The graph.** Its places are the rooms of every storey, each `outdoor balcony` or roof deck and
 * each enclosed courtyard (places to stand and to cross to another door, never the outside), and
 * one node for the outside. Its links are the connectors `describe().access.edges` reports on each
 * storey (doors, pairs of leaves, cased openings, the openings a demolished wall leaves), read as
 * `egressWalk` (`egress-walk.ts`) reads them, and one link per pair of adjacent stops of every
 * stair and escalator (`verticalConnections`), from the room a person boards it in to the room
 * they step off in. An escalator that carries one way is walked that way only.
 *
 * **What leads outside** is `egressWalk`'s to say: not a balcony, a roof deck or a courtyard the
 * storey's walls close in (`wallFaces`); on an upper storey, only a door with ground drawn outside
 * it. An upper storey is one a shaft joins to a lower storey that has a door in an outer wall, or
 * that is an upper storey itself (the closure, worked out here: two stairs with two ids climb as
 * one does). Where a doubt remains the fact says less: a connector is left out, never taken for a
 * way out, and a storey past `wallFaces`' caps omits the fact (`omitted: "enclosure"`).
 *
 * **What is not read.** Furniture, clear widths, voids and anything inside a room: a room is one
 * place, crossed from any of its doors to any other. A room's side with no wall joins nothing. A window is never a way out. `hops` counts
 * connectors, not distance. Two rooms with no door or opening between them are not joined.
 *
 * **What is not walked** is listed in {@link EgressFacts.not_walked}: a lift (a room that only a
 * lift lets out of has {@link EgressRoom.no_route} `"lift-only"`), a shaft drawn on one storey
 * only, a connector that joins nothing or leads nowhere, and the stop of a stair that stands in no
 * room (the stair is walked between its stops; the stop is joined to nothing it stands on, so a
 * stair outside is no route here).
 *
 * **Must pass** ({@link EgressRoom.next_must_pass}). Follow immediate dominators toward the outside
 * in the reversed graph rooted there. A connector is a node like a room, including each flight
 * separately. The two independent spanning trees share exactly the dominators on their paths
 * from a given room. Thus the pair shares no connector iff the chain holds no connector. Even
 * then the two routes may cross the same hall. A third tree gives every reachable room a
 * shortest route, even when neither route of the pair is shortest. Each tree supplies at most
 * one step per place, shared by every room that takes the same way from there.
 *
 * **Bounded by the step meter**, including graph walks, path compression and printed items.
 * Charge names and space for keys and indices before allocation. Past the budget the fact is
 * `omitted: "budget"`, also used when demolished walls exceed the `access.open_runs_omitted` limit.
 * Pure and deterministic: places in storey then source order, links in edge order then shaft
 * order, every search visiting them in that order. No coordinate is compared with the page here,
 * so the fact does not change when the plan is turned or mirrored.
 */

import type { AccessEdge } from "../analyze.js";
import { roomUses } from "./room-uses.js";
import { type EgressEnd, egressWalk } from "./egress-walk.js";
import type { UseKind } from "../ast.js";
import { chargeSteps } from "../expr.js";
import { storeyGroundOf } from "./ground-walk.js";
import { wallFaces } from "./wall-faces.js";
import type { ResolvedPlan, RRoom } from "../ir.js";
import { isVertical, type RVertical, verticalsOf } from "../vertical.js";
import { escalatorTravel, roomToward, verticalConnections } from "../vertical-links.js";

/** What a link of the egress graph is. */
export type EgressLinkKind = "door" | "opening" | "stair" | "escalator";
/**
 * What a place of the egress graph is: a room; a `balcony` or `deck` (a group of slabs that touch
 * is one place, named and typed by its first slab in source order, which need not be the slab a
 * given door opens onto); a `courtyard` (open air inside a closed `exterior` wall ring, named by the
 * surface or first connector into it); or `no-room` (its id the shaft's), the stop of a stair or escalator that
 * stands in no room, which a route passes only between two of its flights.
 */
export type EgressPlaceKind = "room" | "balcony" | "deck" | "courtyard" | "no-room";

/** One thing on a route: a place or a link. `level` (a place, a door, an opening) and `levels` (a
 *  flight: the two storeys it joins) are present only on a plan that declares levels. */
export interface EgressNode {
  kind: EgressPlaceKind | EgressLinkKind;
  id: string;
  level?: number;
  levels?: [number, number];
  /** Index in `nodes` of the next compulsory node, or null when only the outside remains. */
  next_must_pass: number | null;
}

/** A shared route suffix. Indices are zero-based within this building's fact. */
export interface EgressStep {
  /** Connector or flight in `nodes`. */
  via: number;
  /** Destination place in `nodes`, or null for outside. */
  to: number | null;
  /** Remaining route in `steps`, or null at the exit. */
  next: number | null;
}

/** One room's egress facts. */
export interface EgressRoom {
  id: string;
  level?: number;
  /** As `roomUses` reads the room: its authored `uses`, else what its label says. */
  uses: UseKind[];
  /** Connectors and flights on the shortest route outside, a count and no distance; `null` when there is none. */
  hops: number | null;
  /** Head in `steps` of a route of length `hops`, or null if unreachable. */
  shortest_route: number | null;
  /** Index in `nodes` of the first compulsory node, or null with none or no route. */
  next_must_pass: number | null;
  /** Do two routes share no connector or flight with each other? `shortest_route` may share one with each. */
  second_route: boolean;
  /** Heads in `steps`: two connector-disjoint routes, else the shortest route, else none. */
  routes: number[];
  /** Why there is no route: nothing drawn leads outside, or only a lift does. */
  no_route?: "no-way-out" | "lift-only";
}

/** A way out: a connector that joins a place to the outside. */
export interface EgressExit {
  door: string;
  kind: "door" | "opening";
  /** A door's kind (`hinged` when it writes none); absent on an opening. */
  door_kind?: string;
  level?: number;
  /** The room it opens from, or the courtyard a gate lets out of. */
  room: string;
}

/** Something the egress graph does not walk, and why. */
export interface EgressNotWalked {
  kind: "door" | "opening" | "stair" | "escalator" | "elevator";
  id: string;
  level?: number;
  reason:
    | "lift"
    | "on-one-storey"
    | "ambiguous"
    | "onto-unwalkable-ground"
    | "onto-roof"
    | "no-ground-drawn"
    | "enclosure-not-read"
    | "joins-nothing"
    | "stop-in-no-room";
}

/** `describe().egress`. */
export interface EgressFacts {
  /** Every list is empty: the step budget ran out, or a storey has more walls than its walled
   *  regions are read for (`wallFaces`' caps), so what is outside cannot be told. */
  omitted?: "budget" | "enclosure";
  exits: EgressExit[];
  rooms: EgressRoom[];
  /** Places and links used by the reported routes, excluding outside itself. */
  nodes: EgressNode[];
  /** Routes shared across rooms, with each suffix written once. */
  steps: EgressStep[];
  /** Present only when something is not walked. */
  not_walked?: EgressNotWalked[];
}

/** One storey as the egress graph reads it. */
export interface EgressStorey {
  /** Absent on a plan that declares no levels. */
  level?: number;
  ir: ResolvedPlan;
  /** The storey's `describe().access.edges`. */
  edges: readonly AccessEdge[];
  /** The tolerance those edges were read with. */
  tol: number;
  /** The storey's doors that are no way in (`buildingGround().notWayIn`). */
  notWayIn?: Pick<ReadonlySet<string>, "has" | "size">;
}

interface Place {
  kind: EgressPlaceKind | "outside";
  id: string;
  storey: number;
}

interface Link {
  kind: EgressLinkKind | "elevator";
  id: string;
  doorKind?: string;
  a: number;
  b: number;
  /** May a person go a → b, and b → a? */
  ab: boolean;
  ba: boolean;
  /** The storey of a connector, or the two storeys of a flight. */
  storey: number;
  upper?: number;
}

const OUT = 0;
// Space for fixed keys, numbers, references and punctuation, in addition to the names.
const ITEM_CHARS = 128;
/** Charge an item of a printed list before it is made: its names, and the keys around them. */
const chargeItem = (...names: Array<string | undefined>): void => {
  let n = ITEM_CHARS;
  for (const s of names) n += s?.length ?? 0;
  chargeSteps(n);
};

/** The egress facts of a building: `storeys` lowest first, one entry for a plan with no levels. */
export function egressFacts(storeys: readonly EgressStorey[]): EgressFacts {
  const places: Place[] = [{ kind: "outside", id: "", storey: -1 }];
  const links: Link[] = [];
  const notWalked: EgressNotWalked[] = [];
  const skip = (kind: EgressNotWalked["kind"], id: string, reason: EgressNotWalked["reason"], si?: number): void => {
    chargeItem(id, reason);
    notWalked.push({ kind, id, ...(si === undefined ? {} : levelOf(si)), reason });
  };
  const byKey = new Map<string, number>();
  const placeOf = (storey: number, key: string, make: () => Omit<Place, "storey">): number => {
    const k = `${storey}\u0000${key}`;
    let i = byKey.get(k);
    if (i === undefined) {
      i = places.length;
      places.push({ ...make(), storey });
      byKey.set(k, i);
    }
    return i;
  };
  const levelOf = (storey: number): { level?: number } => {
    const level = storeys[storey]?.level;
    return level === undefined ? {} : { level };
  };

  // Places: every room, storey by storey in source order, so a room's row is found by index.
  const roomRows: Array<{ place: number; room: RRoom }> = [];
  storeys.forEach((s, si) => {
    chargeSteps(s.ir.elements.length + s.edges.length);
    for (const e of s.ir.elements) {
      if (e.kind !== "room") continue;
      const room = e as RRoom;
      const key = `room\u0000${room.id}`;
      if (byKey.has(`${si}\u0000${key}`)) continue;
      roomRows.push({ place: placeOf(si, key, () => ({ kind: "room", id: room.id })), room });
    }
  });

  // The shafts: every stair, lift and escalator drawn on two storeys or more.
  const connections =
    storeys.length > 1 ? verticalConnections(storeys.map((s) => ({ level: s.level ?? 0, ir: s.ir }))) : [];
  // A storey is entered from below when a shaft joins it to a lower storey that has a door to the
  // outside of its own, or is itself entered from below: the closure over every shaft, whatever its
  // kind or the way it carries, so two stairs with two ids climb as one does. A garage door counts,
  // and so does a door that is then read as leading nowhere: a doubt makes a storey an upper one.
  const levelIndex = new Map(storeys.map((s, si) => [s.level, si]));
  const below: number[][] = storeys.map(() => []);
  for (const c of connections) {
    chargeSteps(c.levels.length * c.levels.length);
    const on = c.levels.map((l) => levelIndex.get(l)!).sort((x, y) => x - y);
    for (const [k, si] of on.entries()) for (let j = 0; j < k; j++) below[si]!.push(on[j]!);
  }
  // So does a door onto a court of the storey's own walls, which `access` calls no way in (RM9.613).
  const inCourt = (s: (typeof storeys)[number], e: AccessEdge): boolean =>
    e.closedGround !== undefined && (storeyGroundOf(s.ir).courts || storeyGroundOf(s.ir).wetCourt(e.closedGround));
  const fromBelow: boolean[] = [];
  storeys.forEach((_, si) => {
    fromBelow[si] = below[si]!.some(
      (lo) => fromBelow[lo] || storeys[lo]!.edges.some((e) => e.exterior || inCourt(storeys[lo]!, e)),
    );
  });

  // Links: each storey's connectors, as they are walked toward the outside.
  let unread = false;
  storeys.forEach((s, si) => {
    if (unread) return;
    const end = (e: EgressEnd): number => {
      if (e.to === "outside") return OUT;
      if (e.to === "room") return byKey.get(`${si}\u0000room\u0000${e.id}`)!;
      if (e.to === "courtyard") return placeOf(si, `court\u0000${e.face}`, () => ({ kind: "courtyard", id: e.id }));
      return placeOf(si, `slab\u0000${e.id}`, () => ({ kind: e.surface, id: e.id }));
    };
    // The regions the storey's walls close in: counted and capped by `wallFaces` before it joins them.
    chargeSteps(8 * s.ir.walls.reduce((n, w) => n + w.points.length, 0) + 1);
    const faces = wallFaces(s.ir.walls);
    if (faces !== null && "refused" in faces) {
      unread = true;
      return;
    }
    const walk = egressWalk(s.edges, s.ir, { tol: s.tol, notWayIn: s.notWayIn, fromBelow: fromBelow[si]!, faces });
    for (const x of walk.skipped) skip(x.kind, x.id, x.why, si);
    for (const l of walk.links)
      links.push({
        kind: l.kind,
        id: l.id,
        ...(l.doorKind !== undefined ? { doorKind: l.doorKind } : {}),
        a: end(l.a),
        b: end(l.b),
        ab: true,
        ba: true,
        storey: si,
      });
  });

  // What is outside cannot be told on a storey whose walls are past `wallFaces`' caps: no row is given.
  if (unread) return { omitted: "enclosure", exits: [], rooms: [], nodes: [], steps: [] };

  // Links: one per pair of adjacent stops of every shaft. A shaft drawn on one storey joins nothing.
  const joined = new Set(connections.map((c) => c.id));
  storeys.forEach((s, si) => {
    for (const v of verticalsOf(s.ir)) if (!joined.has(v.id)) skip(v.kind, v.id, "on-one-storey", si);
  });
  if (connections.length > 0) {
    const indexOf = new Map(storeys.map((s, si) => [s.level, si]));
    const runOn = (si: number, id: string): RVertical | undefined =>
      storeys[si]!.ir.elements.find((e): e is RVertical => isVertical(e) && e.id === id);
    for (const c of connections) {
      chargeSteps(c.stops.length);
      if (c.kind === "elevator") skip("elevator", c.id, "lift");
      const kind = c.kind;
      const standing = (stop: (typeof c.stops)[number], toward: "below" | "above"): number => {
        const si = indexOf.get(stop.level)!;
        const room = roomToward(stop, toward);
        const known = room === null ? undefined : byKey.get(`${si}\u0000room\u0000${room}`);
        if (known !== undefined) return known;
        const key = `shaft\u0000${c.id}`;
        if (kind !== "elevator" && !byKey.has(`${si}\u0000${key}`)) skip(kind, c.id, "stop-in-no-room", si);
        return placeOf(si, key, () => ({ kind: "no-room", id: c.id }));
      };
      c.stops.forEach((stop, i) => {
        const next = c.stops[i + 1];
        if (!next) return;
        const [lo, hi] = [indexOf.get(stop.level)!, indexOf.get(next.level)!];
        const lower = runOn(lo, c.id);
        const travel = lower ? escalatorTravel(lower, lower, runOn(hi, c.id)) : "both";
        const a = standing(stop, "above");
        const b = standing(next, "below");
        if (a === b) return;
        links.push({ kind, id: c.id, a, b, ab: travel !== "down", ba: travel !== "up", storey: lo, upper: hi });
      });
    }
  }

  const P = places.length;
  chargeSteps(4 * P + 3 * links.length);
  const walk = links.map((l) => l.kind !== "elevator");
  // Per place, the links at it, in link order.
  const at: number[][] = places.map(() => []);
  links.forEach((l, i) => {
    at[l.a]!.push(i);
    at[l.b]!.push(i);
  });
  /** May a person standing in `p` go through link `i`? */
  const leaves = (i: number, p: number): boolean => (links[i]!.a === p ? links[i]!.ab : links[i]!.ba);
  const other = (i: number, p: number): number => (links[i]!.a === p ? links[i]!.b : links[i]!.a);

  /** Per place, its distance from the outside in links and the link to take first; -1 when none. */
  const towardOut = (use: (i: number) => boolean): { dist: Int32Array; next: Int32Array } => {
    const dist = new Int32Array(P).fill(-1);
    const next = new Int32Array(P).fill(-1);
    dist[OUT] = 0;
    const queue = [OUT];
    for (let h = 0; h < queue.length; h++) {
      const q = queue[h]!;
      chargeSteps(at[q]!.length + 1);
      for (const i of at[q]!) {
        if (!use(i)) continue;
        const p = other(i, q);
        if (dist[p] !== -1 || !leaves(i, p)) continue;
        dist[p] = dist[q]! + 1;
        next[p] = i;
        queue.push(p);
      }
    }
    return { dist, next };
  };
  const shortest = towardOut((i) => walk[i]!);
  const withLifts = links.some((l) => l.kind === "elevator") ? towardOut(() => true) : shortest;

  const { idom, blue, red, blocked } = routeTrees(P, links, walk, at);
  // Take a place's own two exits when it has them. Truncating the two paths here
  // preserves independence: each new exit can only be used from this place. BFS
  // picked the first exit in link order. Scan backwards to keep the second.
  const outside = at[OUT]!;
  chargeSteps(outside.length);
  for (let k = outside.length - 1; k >= 0; k--) {
    const i = outside[k]!;
    const p = other(i, OUT);
    const first = shortest.next[p]!;
    if (i === first) continue;
    red[p] = P + first;
    blue[p] = P + i;
  }

  // Emit only nodes on reported routes. A dead-end courtyard can reach the street by going
  // back through its only door, but no route from a room needs to enter it. We write routes
  // from the exit back, so each mandatory successor is already in the table when we need it.
  chargeSteps(P + links.length);
  const index = new Int32Array(P + links.length).fill(-1);
  const nodes: EgressNode[] = [];
  const emit = (n: number): number => {
    if (index[n] !== -1) return index[n]!;
    const item = n < P ? places[n]! : links[n - P]!;
    chargeItem(item.id);
    const d = idom[n]!;
    const next_must_pass = d === OUT ? null : index[d]!;
    index[n] = nodes.length;
    const kind = item.kind as EgressNode["kind"];
    if ("upper" in item && item.upper !== undefined) {
      const levels: [number, number] = [storeys[item.storey]!.level!, storeys[item.upper]!.level!];
      nodes.push({ kind, id: item.id, levels, next_must_pass });
    } else {
      nodes.push({ kind, id: item.id, ...levelOf(item.storey), next_must_pass });
    }
    return index[n]!;
  };

  const steps: EgressStep[] = [];
  const lengths: number[] = [];
  const suffix = new Map<string, number>();
  // Each tree walks only as far as its first known suffix, then fills in the missing heads
  // backwards. Intern across trees too: a single-route room may join either of a hall's routes.
  const route = (first: (p: number) => number) => {
    chargeSteps(P);
    const head = new Int32Array(P).fill(-1);
    return (src: number): number => {
      const pending: number[] = [];
      let to = src;
      while (to !== OUT && head[to] === -1) {
        chargeSteps(1);
        pending.push(to);
        to = other(first(to), to);
      }
      while (pending.length) {
        chargeSteps(1);
        const p = pending.pop()!;
        const via = emit(P + first(p));
        emit(p);
        const next = to === OUT ? null : head[to]!;
        const key = `${via}:${to}:${next}`;
        let h = suffix.get(key);
        if (h === undefined) {
          chargeItem();
          h = steps.length;
          steps.push({ via, to: to === OUT ? null : index[to]!, next });
          lengths.push(next === null ? 1 : lengths[next]! + 1);
          suffix.set(key, h);
        }
        head[p] = h;
        to = p;
      }
      return head[src]!;
    };
  };
  const shortestRoute = route((p) => shortest.next[p]!);
  const blueRoute = route((p) => blue[p]! - P);
  const redRoute = route((p) => red[p]! - P);

  const rooms = roomRows.map(({ place, room }): EgressRoom => {
    chargeItem(room.id);
    const uses = roomUses(room);
    chargeSteps(ITEM_CHARS + 24 * uses.size);
    const base = { id: room.id, ...levelOf(places[place]!.storey), uses: [...uses] };
    const hops = shortest.dist[place]!;
    if (hops === -1) {
      return {
        ...base,
        hops: null,
        shortest_route: null,
        next_must_pass: null,
        second_route: false,
        routes: [],
        no_route: withLifts.dist[place] === -1 ? "no-way-out" : "lift-only",
      };
    }
    const second = !blocked[place];
    chargeSteps(second ? 36 : 24);
    const shortest_route = shortestRoute(place);
    let routes: number[];
    if (second) {
      const a = blueRoute(place);
      const b = redRoute(place);
      // Shorter first. Break ties by the shortest-route head, then by first connector in link order.
      const diff =
        lengths[a]! - lengths[b]! ||
        (a === shortest_route ? -1 : b === shortest_route ? 1 : blue[place]! - red[place]!);
      routes = diff <= 0 ? [a, b] : [b, a];
    } else {
      routes = [shortest_route];
    }
    const next_must_pass = nodes[index[place]!]!.next_must_pass;
    return { ...base, hops, shortest_route, next_must_pass, second_route: second, routes };
  });

  const exits: EgressExit[] = [];
  for (const l of links) {
    if ((l.a !== OUT && l.b !== OUT) || (l.kind !== "door" && l.kind !== "opening")) continue;
    const from = places[l.a === OUT ? l.b : l.a]!;
    chargeItem(l.id, from.id, l.doorKind);
    exits.push({
      door: l.id,
      kind: l.kind,
      ...(l.doorKind !== undefined ? { door_kind: l.doorKind } : {}),
      ...levelOf(l.storey),
      room: from.id,
    });
  }
  return {
    exits,
    rooms,
    nodes,
    steps,
    ...(notWalked.length > 0 ? { not_walked: notWalked } : {}),
  };
}

/**
 * Root the reversed graph at the outside. Nodes 0..P-1 are places, P+i is link i, so even
 * the two directions through a door encounter the same node. Return immediate dominators
 * and two trees whose routes share only compulsory nodes.
 */
function routeTrees(P: number, links: readonly Link[], walk: readonly boolean[], at: readonly number[][]) {
  const N = P + links.length;
  chargeSteps(16 * N);
  /** The nodes a person can be in just before `n`, walking outward: `n`'s successors from the root. */
  const before = (n: number): number[] => {
    chargeSteps(n < P ? at[n]!.length + 1 : 2);
    if (n < P)
      return at[n]!.filter((i) => walk[i] && (links[i]!.a === n ? links[i]!.ba : links[i]!.ab)).map((i) => P + i);
    const l = links[n - P]!;
    return [...(l.ab ? [l.a] : []), ...(l.ba ? [l.b] : [])];
  };
  /** The nodes a person can be in just after `n`: its predecessors from the root. */
  const after = (n: number): number[] => {
    chargeSteps(n < P ? at[n]!.length + 1 : 2);
    if (n < P)
      return at[n]!.filter((i) => walk[i] && (links[i]!.a === n ? links[i]!.ab : links[i]!.ba)).map((i) => P + i);
    const l = links[n - P]!;
    return [...(l.ab ? [l.b] : []), ...(l.ba ? [l.a] : [])];
  };
  // DFS preorder in the reversed graph. A node visited from OUT has a way out.
  const order = [OUT];
  const pre = new Int32Array(N).fill(-1);
  const parent = new Int32Array(N);
  const stack = [{ n: OUT, next: before(OUT), k: 0 }];
  pre[OUT] = 0;
  while (stack.length) {
    chargeSteps(1);
    const top = stack[stack.length - 1]!;
    if (top.k === top.next.length) {
      stack.pop();
      continue;
    }
    const n = top.next[top.k++]!;
    if (pre[n] !== -1) continue;
    parent[n] = top.n;
    pre[n] = order.length;
    order.push(n);
    stack.push({ n, next: before(n), k: 0 });
  }

  // Lengauer–Tarjan. A semidominator of v is the earliest vertex that reaches v through
  // vertices numbered later than v. Save the last edge of such a path as well as its start.
  const semi = new Int32Array(N);
  const last = new Int32Array(N);
  const relative = new Int32Array(N);
  const bucket: number[][] = Array.from({ length: N }, () => []);
  const ancestor = new Int32Array(N).fill(-1);
  const label = new Int32Array(N);
  const path: number[] = [];
  const earlier = (x: number, y: number): boolean => pre[x]! < pre[y]!;
  // Among linked vertices from v up to (excluding) the unlinked root, find one with
  // earliest semi. Compress the path iteratively, keeping that minimum on each shortcut.
  const best = (v: number): number => {
    let x = v;
    while (ancestor[ancestor[x]!] !== -1) {
      chargeSteps(1);
      path.push(x);
      x = ancestor[x]!;
    }
    while (path.length) {
      chargeSteps(1);
      x = path.pop()!;
      const a = ancestor[x]!;
      if (earlier(semi[label[a]!]!, semi[label[x]!]!)) label[x] = label[a]!;
      ancestor[x] = ancestor[a]!;
    }
    return label[v]!;
  };
  for (let k = order.length - 1; k >= 0; k--) {
    const v = order[k]!;
    // All proper descendants of v are linked now. Resolve the minima on (semi[w], w].
    chargeSteps(1 + bucket[v]!.length);
    for (const w of bucket[v]!) relative[w] = best(w);
    if (v === OUT) break;
    semi[v] = parent[v]!;
    last[v] = parent[v]!;
    for (const u of after(v)) {
      if (pre[u] === -1) continue;
      const s = earlier(u, v) ? u : semi[best(u)]!;
      if (earlier(s, semi[v]!)) {
        semi[v] = s;
        last[v] = u;
      }
    }
    bucket[semi[v]!]!.push(v);
    label[v] = v;
    ancestor[v] = parent[v]!;
  }

  // Georgiadis–Tarjan, independent spanning trees from semidominators. One parent is the
  // DFS parent and the other the last edge above. When the relative dominator has a lower
  // semi, inherit its immediate dominator and give the last edge the opposite colour.
  // The paths to v then meet exactly at its dominators, even with one-way escalators.
  const idom = new Int32Array(N);
  const blue = new Int32Array(N);
  const red = new Int32Array(N);
  const lastBlue = new Uint8Array(N);
  const blocked = new Uint8Array(P);
  for (let k = 1; k < order.length; k++) {
    chargeSteps(1);
    const v = order[k]!;
    const r = relative[v]!;
    const direct = semi[r] === semi[v];
    const d = direct ? semi[v]! : idom[r]!;
    idom[v] = d;
    lastBlue[v] = direct || !lastBlue[r] ? 1 : 0;
    blue[v] = lastBlue[v] ? last[v]! : parent[v]!;
    red[v] = lastBlue[v] ? parent[v]! : last[v]!;
    // A mandatory place may itself have a mandatory door further out.
    if (v < P) blocked[v] = d >= P ? 1 : blocked[d]!;
  }
  return { idom, blue, red, blocked };
}
