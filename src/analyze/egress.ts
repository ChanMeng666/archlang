/**
 * EGRESS FACTS: `describe(src, { facts: ["egress"] })`. Opt-in (card RM1.2b, backlog M.16).
 *
 * For every room of the building: what a person must pass to get outside by the drawn doors, and
 * whether a second route exists that shares no door with the first. These are facts about the
 * drawn door graph. They are measured against no code and say nothing of compliance.
 *
 * **The graph.** Its places are the rooms of every storey, each `outdoor balcony` or roof deck and
 * each enclosed courtyard (places to stand and to cross to another door, never the outside), and
 * one node for the outside. Its links are the connectors `describe().access.edges` reports on each
 * storey (doors, pairs of leaves, cased openings, the openings a demolished wall leaves), read as
 * `egressWalk` (`src/analyze.ts`) reads them, and one link per pair of adjacent stops of every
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
 * **Must pass** ({@link EgressRoom.must_pass}). The places, connectors and flights on EVERY route
 * from the room to the outside, nearest first: the room's dominators in the graph with the arcs
 * reversed and the outside as root (Cooper, Harvey and Kennedy, "A Simple, Fast Dominance
 * Algorithm", 2001), with a connector a node like a room, so a door is named as a room is.
 *
 * **A second route** ({@link EgressRoom.second_route}). Two routes that share no connector exist
 * exactly when no connector is in `must_pass` (Menger's theorem with each connector of capacity
 * one and each place unbounded). They may share a room, so two doors into one hall are two
 * routes; they share no place exactly when `must_pass` is empty. `routes` shows the pair, found as
 * two augmenting paths of a unit flow; otherwise the one shortest route.
 *
 * **Bounded by the step meter**, the output included: building the graph, each arc a search looks
 * along and each step of the dominator intersection is charged, and every item of `must_pass`,
 * `routes`, `exits` and `not_walked` is charged one step per character JSON prints of it BEFORE it
 * is made (a chain of n rooms lists n²/2 items). Past the budget the fact is `omitted: "budget"`,
 * as it is where a storey's demolished walls were too many to read (`access.open_runs_omitted`).
 * Pure and deterministic: places in storey then source order, links in edge order then shaft
 * order, every search visiting them in that order. No coordinate is compared with the page here,
 * so the fact does not change when the plan is turned or mirrored.
 */

import type { AccessEdge } from "../analyze.js";
import { roomUses } from "./room-uses.js";
import { type EgressEnd, egressWalk } from "./egress-walk.js";
import type { UseKind } from "../ast.js";
import { chargeSteps } from "../expr.js";
import { wallFaces } from "./wall-faces.js";
import type { ResolvedPlan, RRoom } from "../ir.js";
import { isVertical, type RVertical, verticalsOf } from "../vertical.js";
import { escalatorTravel, roomToward, verticalConnections } from "../vertical-links.js";

/** What a link of the egress graph is. */
export type EgressLinkKind = "door" | "opening" | "stair" | "escalator";
/**
 * What a place of the egress graph is: a room; a `balcony` or `deck` (a group of slabs that touch
 * is one place, named and typed by its first slab in source order, which need not be the slab a
 * given door opens onto); a `courtyard` (open air inside a closed `exterior` wall ring, its id the
 * innermost such ring's); or `no-room` (its id the shaft's), the stop of a stair or escalator that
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
}

/** One step of a route: through `via`, into `to` (absent when `to_kind` is `"outside"`). */
export interface EgressStep {
  via: string;
  kind: EgressLinkKind;
  to_kind: EgressPlaceKind | "outside";
  to?: string;
  /** The storey of `to`, on a plan that declares levels. */
  level?: number;
}

/** One room's egress facts. */
export interface EgressRoom {
  id: string;
  level?: number;
  /** As `roomUses` reads the room: its authored `uses`, else what its label says. */
  uses: UseKind[];
  /** Connectors and flights on the shortest route outside, a count and no distance; `null` when there is none. */
  hops: number | null;
  /** Everything on every route outside, nearest first. Empty with no route. */
  must_pass: EgressNode[];
  /** Is there a second route that shares no connector or flight with the first? */
  second_route: boolean;
  /** Two routes sharing no connector when `second_route`, else the shortest route, else none. */
  routes: EgressStep[][];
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
const LINK_KINDS: ReadonlySet<string> = new Set<EgressLinkKind>(["door", "opening", "stair", "escalator"]);
/** The most characters JSON prints of a number-valued key and its punctuation, per item of a list. */
const ITEM_CHARS = 96;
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
  const skip = (row: EgressNotWalked): void => {
    chargeItem(row.id, row.reason);
    notWalked.push(row);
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
  const fromBelow: boolean[] = [];
  storeys.forEach((_, si) => {
    fromBelow[si] = below[si]!.some((lo) => fromBelow[lo] || storeys[lo]!.edges.some((e) => e.exterior));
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
    for (const x of walk.skipped) skip({ kind: x.kind, id: x.id, ...levelOf(si), reason: x.why });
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
  if (unread) return { omitted: "enclosure", exits: [], rooms: [] };

  // Links: one per pair of adjacent stops of every shaft. A shaft drawn on one storey joins nothing.
  const joined = new Set(connections.map((c) => c.id));
  storeys.forEach((s, si) => {
    for (const v of verticalsOf(s.ir))
      if (!joined.has(v.id)) skip({ kind: v.kind, id: v.id, ...levelOf(si), reason: "on-one-storey" });
  });
  if (connections.length > 0) {
    const indexOf = new Map(storeys.map((s, si) => [s.level, si]));
    const runOn = (si: number, id: string): RVertical | undefined =>
      storeys[si]!.ir.elements.find((e): e is RVertical => isVertical(e) && e.id === id);
    for (const c of connections) {
      chargeSteps(c.stops.length);
      if (c.kind === "elevator") skip({ kind: "elevator", id: c.id, reason: "lift" });
      const kind = c.kind;
      const standing = (stop: (typeof c.stops)[number], toward: "below" | "above"): number => {
        const si = indexOf.get(stop.level)!;
        const room = roomToward(stop, toward);
        const known = room === null ? undefined : byKey.get(`${si}\u0000room\u0000${room}`);
        if (known !== undefined) return known;
        const key = `shaft\u0000${c.id}`;
        if (kind !== "elevator" && !byKey.has(`${si}\u0000${key}`))
          skip({ kind, id: c.id, ...levelOf(si), reason: "stop-in-no-room" });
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

  const idom = dominators(P, links, walk, at, shortest.dist);
  /** A row of `must_pass`, charged by what it prints before it is made. */
  const nodeOf = (n: number): EgressNode => {
    chargeItem(n < P ? places[n]!.id : links[n - P]!.id);
    if (n < P) {
      const p = places[n]!;
      return {
        kind: p.kind as EgressPlaceKind,
        id: p.id,
        ...levelOf(p.storey),
      };
    }
    const l = links[n - P]!;
    if (l.upper === undefined) return { kind: l.kind as EgressLinkKind, id: l.id, ...levelOf(l.storey) };
    const [lo, hi] = [storeys[l.storey]!.level, storeys[l.upper]!.level];
    return {
      kind: l.kind as EgressLinkKind,
      id: l.id,
      ...(lo !== undefined && hi !== undefined ? { levels: [lo, hi] as [number, number] } : {}),
    };
  };
  /** A step of a route, charged by what it prints before it is made. */
  const step = (i: number, to: number): EgressStep => {
    const l = links[i]!;
    const p = places[to]!;
    chargeItem(l.id, p.id);
    return {
      via: l.id,
      kind: l.kind as EgressLinkKind,
      ...(to === OUT
        ? { to_kind: "outside" as const }
        : {
            to_kind: p.kind as EgressPlaceKind,
            to: p.id,
            ...levelOf(p.storey),
          }),
    };
  };

  // The unit flow two routes are read from, cleared after each room: 1 is a → b, -1 is b → a.
  const flow = new Int8Array(links.length);
  /** Push one more unit from `src` to the outside along a shortest residual path; false when none. */
  // One search's marks, told from the last search's by its number, so none is cleared or made again.
  const via = new Int32Array(P);
  const mark = new Int32Array(P);
  const queue = new Int32Array(P);
  let search = 0;
  const augment = (src: number): boolean => {
    search++;
    mark[src] = search;
    queue[0] = src;
    let filled = 1;
    for (let h = 0; h < filled && mark[OUT] !== search; h++) {
      const p = queue[h]!;
      chargeSteps(at[p]!.length + 1);
      for (const i of at[p]!) {
        if (!walk[i]) continue;
        const l = links[i]!;
        const forward = l.a === p;
        const f = flow[i]!;
        // Along the link where it is free and carries that way, or back along a unit already pushed.
        const open = forward ? f === -1 || (f === 0 && l.ab) : f === 1 || (f === 0 && l.ba);
        const q = forward ? l.b : l.a;
        if (!open || mark[q] === search) continue;
        mark[q] = search;
        via[q] = i;
        queue[filled++] = q;
      }
    }
    if (mark[OUT] !== search) return false;
    for (let q = OUT; q !== src; ) {
      const i = via[q]!;
      const l = links[i]!;
      const forward = l.b === q;
      flow[i] = (flow[i]! + (forward ? 1 : -1)) as -1 | 0 | 1;
      q = forward ? l.a : l.b;
    }
    return true;
  };
  /** One route of the flow from `src`, its units taken out; a room passed twice is passed once. */
  const peel = (src: number): EgressStep[] => {
    // The links taken and the places stood in, in order; `stoodAt` is a place's index among them.
    const taken: number[] = [];
    const stood: number[] = [src];
    stoodAt[src] = 0;
    for (let p = src; p !== OUT; ) {
      chargeSteps(at[p]!.length + 1);
      const i = at[p]!.find((k) => (links[k]!.a === p ? flow[k] === 1 : flow[k] === -1))!;
      flow[i] = 0;
      p = other(i, p);
      const again = stoodAt[p]!;
      if (again !== -1) {
        // Back in a place already stood in: the loop is cut out.
        chargeSteps(stood.length - again);
        for (let k = again + 1; k < stood.length; k++) stoodAt[stood[k]!] = -1;
        taken.length = again;
        stood.length = again + 1;
        continue;
      }
      stoodAt[p] = stood.length;
      taken.push(i);
      stood.push(p);
    }
    for (const q of stood) stoodAt[q] = -1;
    return taken.map((i, k) => step(i, stood[k + 1]!));
  };
  const stoodAt = new Int32Array(P).fill(-1);

  const rooms: EgressRoom[] = roomRows.map(({ place, room }) => {
    const uses = roomUses(room);
    chargeItem(room.id);
    chargeSteps(ITEM_CHARS + 16 * uses.size);
    const base = { id: room.id, ...levelOf(places[place]!.storey), uses: [...uses] };
    if (shortest.dist[place] === -1) {
      return {
        ...base,
        hops: null,
        must_pass: [],
        second_route: false,
        routes: [],
        no_route: withLifts.dist[place] === -1 ? ("no-way-out" as const) : ("lift-only" as const),
      };
    }
    const mustPass: EgressNode[] = [];
    for (let n = idom[place]!; n !== OUT && n !== -1; n = idom[n]!) mustPass.push(nodeOf(n));
    const second = !mustPass.some((n) => LINK_KINDS.has(n.kind));
    let routes: EgressStep[][];
    if (second && augment(place) && augment(place)) {
      const [r1, r2] = [peel(place), peel(place)];
      routes = r2.length < r1.length ? [r2, r1] : [r1, r2];
    } else {
      routes = [[]];
      for (let p = place; p !== OUT; ) {
        const i = shortest.next[p]!;
        p = other(i, p);
        routes[0]!.push(step(i, p));
      }
    }
    flow.fill(0);
    return {
      ...base,
      hops: shortest.dist[place]!,
      must_pass: mustPass,
      second_route: routes.length === 2,
      routes,
    };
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
    ...(notWalked.length > 0 ? { not_walked: notWalked } : {}),
  };
}

/**
 * The immediate dominator of every node that reaches the outside, in the graph with its arcs
 * reversed and the outside as root; -1 for the root and for a node that does not reach it. Nodes are
 * the places `0..P-1` then the links `P..`: a person in place `p` enters link `i` where it carries
 * from `p`, and leaves it into its other end.
 */
function dominators(
  P: number,
  links: readonly Link[],
  walk: readonly boolean[],
  at: readonly number[][],
  dist: Int32Array,
): Int32Array {
  const N = P + links.length;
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
  // Postorder of a depth-first walk from the root, without recursion.
  const order: number[] = [];
  const post = new Int32Array(N).fill(-1);
  const seen = new Uint8Array(N);
  const stack: Array<{ n: number; next: number[]; k: number }> = [{ n: OUT, next: before(OUT), k: 0 }];
  seen[OUT] = 1;
  while (stack.length > 0) {
    const top = stack[stack.length - 1]!;
    chargeSteps(1);
    if (top.k < top.next.length) {
      const m = top.next[top.k++]!;
      // A place that does not reach the outside is never entered from it.
      if (seen[m] || (m < P && dist[m] === -1)) continue;
      seen[m] = 1;
      stack.push({ n: m, next: before(m), k: 0 });
    } else {
      post[top.n] = order.length;
      order.push(top.n);
      stack.pop();
    }
  }
  const idom = new Int32Array(N).fill(-1);
  idom[OUT] = OUT;
  const meet = (x: number, y: number): number => {
    while (x !== y) {
      chargeSteps(1);
      while (post[x]! < post[y]!) {
        chargeSteps(1);
        x = idom[x]!;
      }
      while (post[y]! < post[x]!) {
        chargeSteps(1);
        y = idom[y]!;
      }
    }
    return x;
  };
  for (let changed = true; changed; ) {
    changed = false;
    for (let k = order.length - 2; k >= 0; k--) {
      const n = order[k]!;
      let best = -1;
      for (const m of after(n)) {
        chargeSteps(1);
        if (post[m] === -1 || idom[m] === -1) continue;
        best = best === -1 ? m : meet(m, best);
      }
      if (best !== -1 && idom[n] !== best) {
        idom[n] = best;
        changed = true;
      }
    }
  }
  idom[OUT] = -1;
  return idom;
}
