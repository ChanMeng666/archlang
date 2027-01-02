/**
 * The way out of a storey (`describe({ facts: ["egress"] })`, card RM1.2b), and where a new door on a
 * room's edge would open onto closed ground. Neither a drawing nor the default summary reads either, so they stay
 * out of `analyze.ts`, which both load whole (`test/compile-path-off.test.ts`). Pure; charges the step meter.
 */
import type { StoreyGround } from "./ground-walk.js";
import { roomBox, wallReach } from "./rooms.js";
import type { Point } from "../ast.js";
import type { ResolvedPlan, RRoom, RDoor, ROpening, ROutdoor } from "../ir.js";
import { EXTERIOR_NODE, alongHost, onFace, thickHost } from "./connectors.js";
import { doorwaySides, outwardProbe } from "./outward-probe.js";
import { chargeSteps } from "../expr.js";
import { pointInPolygon } from "../geometry/polygon.js";
import { outdoorRing, groundWalkable } from "../elements/outdoor.js";
import { edgeIds } from "./edge-ids.js";
import { edgeConnector } from "./door-pair-spans.js";
import type { WallSegment } from "../geometry.js";
import type { AccessEdge } from "../analyze.js";
import { edgeNodes, outdoorsOf, openRunsOf } from "./access-graph.js";
import { type IdSet, storeyWalkEdges, NO_IDS, outdoorSlabs, roofDecks, unions } from "./storey-walk.js";

/**
 * The stretches of the edge `a`–`b` of a room a door could only open onto closed ground from
 * ({@link StoreyGround.closedAlong}), as distances from `a` with the ground's key: read one wall
 * thickness outside the edge. For a room on a thick wall's face, start at the wall's
 * centreline so the probe reaches the ground beyond the opposite face.
 */
export function closedAlongEdge(
  ground: StoreyGround,
  /** Whether the outward normal is (-dy, dx) for the directed edge a to b. */
  outsideOnPlus: boolean,
  a: Point,
  b: Point,
  host: WallSegment,
  tol: number,
  pay?: (n: number) => void,
  onUnread?: () => void,
): Array<{ from: number; to: number; key: string }> {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (!(len > 0) || !ground.mayClose(!!onUnread)) return [];
  const [ux, uy] = [(b.x - a.x) / len, (b.y - a.y) / len];
  const { thickness } = host;
  const off = (host.a.x - a.x) * -uy + (host.a.y - a.y) * ux;
  const shift =
    (outsideOnPlus ? thickness : -thickness) +
    (Math.abs(off) > tol && Math.abs(off) <= wallReach(thickness, tol) ? off : 0);
  const [nx, ny] = [-uy * shift, ux * shift];
  // A millimetre in from each end: a fence that runs off the building's corner stands on the end itself.
  const run = len - 2;
  if (!(run > 0)) return [];
  const spans = ground.closedAlong(
    { x: a.x + ux + nx, y: a.y + uy + ny },
    { x: b.x - ux + nx, y: b.y - uy + ny },
    pay,
    onUnread,
  );
  pay?.(spans.length);
  return spans.map(({ from, to, key }) => ({
    from: from > 0 ? 1 + from * run : 0,
    to: to < 1 ? 1 + to * run : len,
    key,
  }));
}

/** Where one end of a connector leads, walked toward the outside ({@link egressWalk}). */
export type EgressEnd =
  | { to: "outside" }
  | { to: "room"; id: string }
  /** An `outdoor balcony` or a roof deck: `id` is the first slab of the group that touch. */
  | { to: "slab"; id: string; surface: "balcony" | "deck" }
  /** Open air the storey's walls close in, on no room. `id` is the `outdoor` surface the first
   *  connector into it opens onto, when no other courtyard is named so, else `@<that connector>`. */
  | { to: "courtyard"; id: string; face: number };

/** Why {@link egressWalk} leaves a connector out. */
export type EgressSkip =
  "ambiguous" | "onto-unwalkable-ground" | "onto-roof" | "no-ground-drawn" | "enclosure-not-read" | "joins-nothing";

/** Is a point of a storey on a wall's body, and which region closed in by walls holds it (-1: none)? */
export interface EnclosureReader {
  solid(p: Point): boolean;
  faceAt(p: Point): number;
}

/** A storey's connectors as {@link egressWalk} reads them. */
export interface EgressWalk {
  links: Array<{ id: string; kind: "door" | "opening"; doorKind?: string; a: EgressEnd; b: EgressEnd }>;
  skipped: Array<{ id: string; kind: "door" | "opening"; why: EgressSkip }>;
}

/** How near two runs a demolished wall leaves open must end (mm) to be one opening. */
const RUN_TOUCH_MM = 0.5;

/**
 * A storey's connectors as they are walked toward the outside (the `egress` fact, card RM1.2b), from
 * the edges `describe().access` reports for it. It differs from the walk from the outside
 * ({@link storeyWalkEdges}) where that walk asks only "can a person start here":
 *
 * - a door or cased opening onto an `outdoor balcony` leads to that balcony on EVERY storey, one
 *   with a door from the ground included, unless the balcony is joined to the ground as a deck is
 *   ({@link roofDecks}: it, or a slab it touches in turn, touches ground, or a deck it touches writes `steps`) or, on
 *   a storey not entered from below, touches a deck (a deck there is ground);
 * - on a storey entered from below (`fromBelow`, `levelsEnteredFromBelow`), a door to the outside is a
 *   way out only where its own storey draws ground outside it: a walkable `outdoor` surface that is
 *   no planting bed, no balcony and no deck that nothing joins to the ground. Onto such a deck it
 *   leads to the deck; with nothing drawn it leads nowhere (`no-ground-drawn`). A door over the
 *   roof of a storey below (`notWayIn`) leads nowhere, or to its roof deck, as in every walk;
 * - open air the storey's walls close in (`o.faces`: a hole of the union of every wall's body,
 *   doors not cutting it), on no room, is a courtyard: a place to cross, never the outside. A
 *   connector with no room on either face (a gate) joins the two places its faces stand in, so a
 *   courtyard with a gate in its wall leads out. An inner wall's door with no room behind it
 *   leads into the courtyard its walls close, or nowhere. Where the probe stands on a wall's
 *   body, or a door's outward side cannot be told, the connector is left out
 *   (`enclosure-not-read`): never taken for a way out;
 * - the runs demolished walls leave open between the same two rooms, end to end, are one opening,
 *   whichever wall each run was ({@link openRunsOf} cuts a run at every room vertex, and one
 *   opening may be drawn as two walls). It is named by its first run's wall; a second opening of
 *   that wall further along is `<wall>#2`.
 *
 * A pair of leaves leads outside where either leaf does. Each probe, and each pair of runs
 * compared, is charged to the step meter.
 */
export function egressWalk(
  edges: readonly AccessEdge[],
  ir: ResolvedPlan,
  o: { tol: number; notWayIn?: IdSet; fromBelow?: boolean; faces: EnclosureReader | null },
): EgressWalk {
  // Ground closed off from the street or walled in ({@link AccessEdge.closedGround}) is read here from the faces.
  edges = edges.map((e) => {
    if (e.closedGround === undefined) {
      const between = edgeNodes(e);
      return between === e.between ? e : { ...e, between };
    }
    const [a, b] = e.between;
    return { ...e, exterior: true, between: a === "" ? [EXTERIOR_NODE, b] : [a, EXTERIOR_NODE] };
  });
  const walked = storeyWalkEdges(edges, ir, true, o.notWayIn ?? NO_IDS);
  const rooms = ir.elements.filter((e): e is RRoom => e.kind === "room");
  const roomIds = new Set(rooms.map((r) => r.id));
  const boxes = rooms.map(roomBox);
  const onRoom = (p: Point, exact: boolean): boolean => boxes.some((b) => onFace(p, b, exact));
  const ways = new Map<string, RDoor | ROpening>(
    ir.elements.filter((e): e is RDoor | ROpening => e.kind === "door" || e.kind === "opening").map((c) => [c.id, c]),
  );
  const outdoors = outdoorsOf(ir);
  const { groupOf } = outdoorSlabs(ir);
  // The slabs nothing drawn joins to the ground, a balcony on a storey with no deck included.
  const offGround = roofDecks(ir, true);
  const offSlab = (s: ROutdoor): boolean =>
    (s.surface === "balcony" || s.surface === "deck") && (offGround ? offGround.has(s) : s.surface === "balcony");
  // On a storey not entered from below a deck is ground, and so is a balcony that touches one.
  const deckGroups = new Set<ROutdoor | undefined>();
  for (const [slab, group] of offGround ?? []) if (slab.surface === "deck") deckGroups.add(group);
  const probeWork = rooms.length + outdoors.length + 1;
  /** Per walled region a connector opens into: the surface the first one stands on, and that connector. */
  const courts = new Map<number, { surface?: string; via: string }>();
  let reading = "";

  /** What open air at `p` is, on this storey: a slab, a courtyard, the outside, or nothing to stand on. */
  const openAir = (p: Point): EgressEnd | EgressSkip => {
    chargeSteps(probeWork);
    const here = outdoors.filter((s) => pointInPolygon(p.x, p.y, outdoorRing(s)));
    // A gate has no room for unwalkableGroundAt to probe from. Read the top surface
    // on each face in the same drawing order, before treating open air as an exit.
    const top = here.at(-1);
    if (top && !groundWalkable(top.surface)) return "onto-unwalkable-ground";
    // A balcony is off the ground unless the drawing joins it to it; so is a deck on a storey entered from below.
    const off = here.find((s) => offSlab(s) && (o.fromBelow || !deckGroups.has(offGround?.get(s))));
    if (off) {
      // Named and typed by the first slab of the group that touch.
      const id = groupOf.get(off.id) ?? off.id;
      const first = outdoors.find((s) => s.id === id) ?? off;
      return { to: "slab", id, surface: first.surface === "deck" ? "deck" : "balcony" };
    }
    if (o.fromBelow && !here.some((s) => groundWalkable(s.surface) && s.surface !== "planting"))
      return "no-ground-drawn";
    if (o.faces === null) return { to: "outside" };
    if (o.faces.solid(p)) return "enclosure-not-read";
    const face = o.faces.faceAt(p);
    if (face < 0) return { to: "outside" };
    if (!courts.has(face)) courts.set(face, { ...(here[0] ? { surface: here[0].id } : {}), via: reading });
    return { to: "courtyard", id: "", face };
  };
  /** Where the outside end of edge `e` leads: past either leaf of a pair is a way out. */
  const outside = (e: AccessEdge): EgressEnd | EgressSkip => {
    let first: EgressEnd | EgressSkip | undefined;
    for (const id of edgeIds(e)) {
      const c = ways.get(id);
      const p = c && outwardProbe(c, onRoom, o.tol)?.p;
      // The outward side cannot be told: never taken for a way out.
      const end: EgressEnd | EgressSkip = p ? openAir(p) : "enclosure-not-read";
      if (typeof end !== "string" && end.to === "outside") return end;
      first ??= end;
    }
    return first ?? { to: "outside" };
  };

  // The trailing edges are the runs of the demolished walls, in `openRunsOf`'s order.
  const runs = openRunsOf(ir, o.tol);
  const firstRun = edges.length - runs.length;
  const runEnds = (k: number): [Point, Point] => {
    const { host, at, width } = runs[k]!;
    return [alongHost(host!, at, -width / 2), alongHost(host!, at, width / 2)];
  };
  const touch = (p: Point, q: Point): boolean => Math.hypot(p.x - q.x, p.y - q.y) <= RUN_TOUCH_MM;
  // Runs between the same two rooms that meet end to end are one opening, whichever wall each was.
  const runPair = runs.map((_, k) => [...(walked[firstRun + k]?.between ?? [])].sort().join("\u0000"));
  const runEnd = runs.map((_, k) => runEnds(k));
  const { find, join } = unions(runs.length);
  chargeSteps(runs.length * runs.length);
  for (let i = 0; i < runs.length; i++)
    for (let j = i + 1; j < runs.length; j++)
      if (runPair[i] === runPair[j] && runEnd[i]!.some((p) => runEnd[j]!.some((q) => touch(p, q)))) join(i, j);
  /** Per run, the name of the opening it is the first run of; undefined for a run joined to an earlier one. */
  const openingName: Array<string | undefined> = [];
  const perWall = new Map<string, number>();
  const seenGroup = new Set<number>();
  runs.forEach((r, k) => {
    const g = find(k);
    if (seenGroup.has(g)) return;
    seenGroup.add(g);
    const n = (perWall.get(r.id) ?? 0) + 1;
    perWall.set(r.id, n);
    openingName[k] = n > 1 ? `${r.id}#${n}` : r.id;
  });

  const out: EgressWalk = { links: [], skipped: [] };
  const read = (e: AccessEdge, i: number): EgressSkip | null => {
    const kind = e.kind;
    chargeSteps(1);
    if (e.ambiguous) return "ambiguous";
    if (e.onto !== undefined) return "onto-unwalkable-ground";
    let id = e.doorId;
    const run = i - firstRun;
    if (run >= 0 && runs[run]?.id === e.doorId) {
      const name = openingName[run];
      if (name === undefined) return null;
      id = name;
    }
    reading = e.doorId;
    const to: EgressEnd[] = [];
    const [n0, n1] = e.between;
    if ((n0 === EXTERIOR_NODE && n1 === "") || (n0 === "" && n1 === EXTERIOR_NODE)) {
      // No room on either face: a gate joins what its two faces stand in.
      const c = edgeConnector(e, ways);
      if (!c?.host) return "joins-nothing";
      const { plus, minus, near, onPlus, onMinus } = doorwaySides(c, onRoom, o.tol);
      // A shallow floor at just one face rules out a freestanding gate.
      if (near || ((onPlus || onMinus) && thickHost(c, o.tol))) return "joins-nothing";
      for (const p of [plus, minus]) {
        const end = openAir(p);
        if (typeof end === "string") return end;
        to.push(end);
      }
    } else {
      for (const n of e.between) {
        if (roomIds.has(n)) to.push({ to: "room", id: n });
        else if (n === EXTERIOR_NODE) {
          const end = outside(e);
          if (typeof end === "string") return end;
          to.push(end);
        } else if (n === "" && e.between.some((m) => roomIds.has(m))) {
          // An inner wall's door with no room behind it: into a courtyard its walls close, or nowhere.
          const end = outside(e);
          if (typeof end === "string") return end;
          if (end.to !== "courtyard") return "joins-nothing";
          to.push(end);
        } else {
          // Rewired by the walk from the outside: a roof deck's node, or a door that leads nowhere.
          const slab = n.startsWith(`${EXTERIOR_NODE}#`) ? n.slice(EXTERIOR_NODE.length + 1) : "";
          if (slab === "" || slab.includes("#"))
            return n !== "" && edges[i]!.between.includes(EXTERIOR_NODE) ? "onto-roof" : "joins-nothing";
          to.push({
            to: "slab",
            id: slab,
            surface: outdoors.find((s) => s.id === slab)?.surface === "deck" ? "deck" : "balcony",
          });
        }
      }
    }
    const [a, b] = to as [EgressEnd, EgressEnd];
    const same =
      a.to === "courtyard" || b.to === "courtyard"
        ? a.to === "courtyard" && b.to === "courtyard" && a.face === b.face
        : a.to === b.to && (a.to === "outside" || a.id === (b as typeof a).id);
    if (same) return "joins-nothing";
    const c = kind === "door" ? ways.get(e.doorId) : undefined;
    out.links.push({
      id,
      kind,
      ...(c?.kind === "door" ? { doorKind: c.doorKind ?? "hinged" } : {}),
      a,
      b,
    });
    return null;
  };
  for (const [i, e] of walked.entries()) {
    const why = read(e, i);
    if (why !== null) out.skipped.push({ id: e.doorId, kind: e.kind, why });
  }
  // Name each courtyard: by the surface its first connector stands on where that names one courtyard only.
  const named = new Map<string, number>();
  for (const c of courts.values()) if (c.surface !== undefined) named.set(c.surface, (named.get(c.surface) ?? 0) + 1);
  for (const l of out.links)
    for (const end of [l.a, l.b]) {
      if (end.to !== "courtyard") continue;
      const c = courts.get(end.face)!;
      end.id = c.surface !== undefined && named.get(c.surface) === 1 ? c.surface : `@${c.via}`;
    }
  return out;
}
