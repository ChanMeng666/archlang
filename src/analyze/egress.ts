/**
 * EGRESS FACTS: `describe(src, { facts: ["egress"] })`. Opt-in (card RM1.2b, backlog M.16).
 *
 * For every room of the building: what a person must pass to get outside, and whether a second
 * route exists that shares no door with the first. These are facts about the drawn graph. They are
 * measured against no code and say nothing of compliance.
 *
 * **The graph.** Its places are the rooms of every storey, each `outdoor balcony` and each roof
 * deck (a place to stand and to cross to another door, never the ground), and one node for the
 * outside. Its links are the connectors `describe().access.edges` already reports on each storey
 * (doors, pairs of leaves, cased openings, the runs a demolished wall leaves open), walked as
 * `egressWalkEdges` (`src/analyze.ts`) reads them, and one link per pair of adjacent stops of
 * every stair and escalator (`verticalConnections`), from the room a person boards it in to the
 * room they step off in. An escalator that carries one way is walked that way only.
 *
 * **What leads outside.** A door or cased opening to the outside is a way out unless it opens onto
 * a balcony or a roof deck (it then leads to that slab), opens over the roof of a storey below
 * while the storey has another arrival (`buildingGround().notWayIn`: it leads nowhere), or opens
 * onto ground no one walks on (water). This is the judgement every walk from the outside makes,
 * but for the balcony: a balcony door beside a front door is no way out here. An enclosed
 * courtyard is not told from the street: a door onto one is a way out.
 *
 * **What is not walked** is listed in {@link EgressFacts.not_walked}: a lift (a room that only a
 * lift lets out of has {@link EgressRoom.no_route} `"lift-only"`), a connector that joins nothing,
 * and the end of a stair that stands in no room (where it lets out is not drawn).
 *
 * **Must pass** ({@link EgressRoom.must_pass}). The rooms, slabs, connectors and flights on EVERY
 * route from the room to the outside, nearest first: the room's dominators in the graph with the
 * arcs reversed and the outside as root (Cooper, Harvey and Kennedy, "A Simple, Fast Dominance
 * Algorithm", 2001), with a connector a node like a room, so a door is named as a room is.
 *
 * **A second route** ({@link EgressRoom.second_route}). Two routes that share no connector exist
 * exactly when no connector is in `must_pass` (Menger's theorem with each connector of capacity
 * one and each room unbounded). They may share a room; they share none exactly when `must_pass`
 * is empty. `routes` shows the pair, found as two augmenting paths of a unit flow; otherwise the
 * one shortest route.
 *
 * Bounded by the step meter: building the graph, each arc a search looks along and each step of
 * the dominator intersection is charged, and past the budget the fact is `omitted: "budget"`.
 * Pure and deterministic: places in storey then source order, links in edge order then shaft
 * order, every search visiting them in that order. No coordinate is read here, so the fact does
 * not change when the plan is turned or mirrored.
 */

import { type AccessEdge, EXTERIOR_NODE, egressWalkEdges, roomUses, slabOfNode } from "../analyze.js";
import type { UseKind } from "../ast.js";
import { chargeSteps } from "../expr.js";
import type { ResolvedPlan, ROutdoor, RRoom } from "../ir.js";
import { escalatorTravel, isVertical, roomToward, type RVertical, verticalConnections } from "../vertical.js";

/** What a link of the egress graph is. */
export type EgressLinkKind = "door" | "opening" | "stair" | "escalator";
/** What a place of the egress graph is: a room, a slab, or (`no-room`, its id the shaft's) the stop of a
 *  stair or escalator that stands in no room, which a route passes only between two of its flights. */
export type EgressPlaceKind = "room" | "balcony" | "deck" | "no-room";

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
  /** Connectors and flights on the shortest route outside; `null` when there is none. */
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

/** A way out: a connector that joins a room to the outside. */
export interface EgressExit {
  door: string;
  kind: "door" | "opening";
  level?: number;
  room: string;
}

/** Something the egress graph does not walk, and why. */
export interface EgressNotWalked {
  kind: "door" | "opening" | "stair" | "escalator" | "elevator";
  id: string;
  level?: number;
  reason: "lift" | "ambiguous" | "onto-unwalkable-ground" | "onto-roof" | "joins-nothing" | "stop-in-no-room";
}

/** `describe().egress`. */
export interface EgressFacts {
  /** When the step budget runs out, every list is empty. */
  omitted?: "budget";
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

/** The egress facts of a building: `storeys` lowest first, one entry for a plan with no levels. */
export function egressFacts(storeys: readonly EgressStorey[]): EgressFacts {
  const places: Place[] = [{ kind: "outside", id: "", storey: -1 }];
  const links: Link[] = [];
  const notWalked: EgressNotWalked[] = [];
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
      roomRows.push({
        place: placeOf(si, key, () => ({ kind: "room", id: room.id })),
        room,
      });
    }
  });

  // Links: each storey's connectors, as they are walked toward the outside.
  storeys.forEach((s, si) => {
    const surfaces = new Map(
      s.ir.elements.filter((e): e is ROutdoor => e.kind === "outdoor").map((o) => [o.id, o.surface]),
    );
    const end = (node: string): number | null => {
      if (node === EXTERIOR_NODE) return OUT;
      const room = byKey.get(`${si}\u0000room\u0000${node}`);
      if (room !== undefined) return room;
      const slab = slabOfNode(node);
      if (slab === undefined) return null;
      return placeOf(si, `slab\u0000${slab}`, () => ({
        kind: surfaces.get(slab) === "deck" ? "deck" : "balcony",
        id: slab,
      }));
    };
    const walked = egressWalkEdges(s.edges, s.ir, s.notWayIn);
    for (const [i, e] of walked.entries()) {
      const drawn = s.edges[i]!;
      const [a, b] = [end(e.between[0]), end(e.between[1])];
      // A door over the roof of a storey below was rewired to a node of its own: it leads nowhere.
      const reason: EgressNotWalked["reason"] | null = e.ambiguous
        ? "ambiguous"
        : e.onto !== undefined
          ? "onto-unwalkable-ground"
          : a !== null && b !== null
            ? null
            : drawn.between.includes(EXTERIOR_NODE) && e.between[0] !== "" && e.between[1] !== ""
              ? "onto-roof"
              : "joins-nothing";
      if (reason !== null) notWalked.push({ kind: e.kind, id: e.doorId, ...levelOf(si), reason });
      else if (a !== b) links.push({ kind: e.kind, id: e.doorId, a: a!, b: b!, ab: true, ba: true, storey: si });
    }
  });

  // Links: one per pair of adjacent stops of every shaft.
  if (storeys.length > 1) {
    const indexOf = new Map(storeys.map((s, si) => [s.level, si]));
    const levels = storeys.map((s) => ({ level: s.level ?? 0, ir: s.ir }));
    const runOn = (si: number, id: string): RVertical | undefined =>
      storeys[si]!.ir.elements.find((e): e is RVertical => isVertical(e) && e.id === id);
    for (const c of verticalConnections(levels)) {
      chargeSteps(c.stops.length);
      if (c.kind === "elevator") notWalked.push({ kind: "elevator", id: c.id, reason: "lift" });
      const kind = c.kind;
      const standing = (stop: (typeof c.stops)[number], toward: "below" | "above"): number => {
        const si = indexOf.get(stop.level)!;
        const room = roomToward(stop, toward);
        const known = room === null ? undefined : byKey.get(`${si}\u0000room\u0000${room}`);
        if (known !== undefined) return known;
        const key = `shaft\u0000${c.id}`;
        if (kind !== "elevator" && !byKey.has(`${si}\u0000${key}`))
          notWalked.push({
            kind,
            id: c.id,
            ...levelOf(si),
            reason: "stop-in-no-room",
          });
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
        links.push({
          kind,
          id: c.id,
          a,
          b,
          ab: travel !== "down",
          ba: travel !== "up",
          storey: lo,
          upper: hi,
        });
      });
    }
  }

  const P = places.length;
  chargeSteps(P + links.length);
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
  const nodeOf = (n: number): EgressNode => {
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
  const step = (i: number, to: number): EgressStep => {
    const l = links[i]!;
    const p = places[to]!;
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
  const augment = (src: number): boolean => {
    const via = new Int32Array(P).fill(-1);
    const seen = new Uint8Array(P);
    seen[src] = 1;
    const queue = [src];
    for (let h = 0; h < queue.length && !seen[OUT]; h++) {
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
        if (!open || seen[q]) continue;
        seen[q] = 1;
        via[q] = i;
        queue.push(q);
      }
    }
    if (!seen[OUT]) return false;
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
    const steps: EgressStep[] = [];
    const stood: number[] = [src];
    for (let p = src; p !== OUT; ) {
      chargeSteps(at[p]!.length + 1);
      const i = at[p]!.find((k) => (links[k]!.a === p ? flow[k] === 1 : flow[k] === -1))!;
      flow[i] = 0;
      p = other(i, p);
      const again = stood.indexOf(p);
      if (again !== -1) {
        steps.length = again;
        stood.length = again + 1;
        continue;
      }
      steps.push(step(i, p));
      stood.push(p);
    }
    return steps;
  };

  const rooms: EgressRoom[] = roomRows.map(({ place, room }) => {
    const base = {
      id: room.id,
      ...levelOf(places[place]!.storey),
      uses: [...roomUses(room)],
    };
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
    for (let n = idom[place]!; n !== OUT && n !== -1; n = idom[n]!) {
      chargeSteps(1);
      mustPass.push(nodeOf(n));
    }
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

  const exits: EgressExit[] = links.flatMap((l) =>
    (l.a === OUT || l.b === OUT) && (l.kind === "door" || l.kind === "opening")
      ? [
          {
            door: l.id,
            kind: l.kind,
            ...levelOf(l.storey),
            room: places[l.a === OUT ? l.b : l.a]!.id,
          },
        ]
      : [],
  );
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
    if (n < P)
      return at[n]!.filter((i) => walk[i] && (links[i]!.a === n ? links[i]!.ba : links[i]!.ab)).map((i) => P + i);
    const l = links[n - P]!;
    return [...(l.ab ? [l.a] : []), ...(l.ba ? [l.b] : [])];
  };
  /** The nodes a person can be in just after `n`: its predecessors from the root. */
  const after = (n: number): number[] => {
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
      while (post[x]! < post[y]!) x = idom[x]!;
      while (post[y]! < post[x]!) y = idom[y]!;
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
