/**
 * A pair of door leaves written by hand is one doorway (RM1.3c, ruling RM-D137): two hinged `door`s
 * on one straight run of wall, each hinged on its outer jamb, whose leaves close onto one shared
 * latch jamb. A person passes through it as through a `door … double`, so the access graph gives it
 * ONE edge ({@link pairLeaves}) and every reader of that edge measures the pair's own span
 * ({@link edgeConnector}). The two `door`s stay two elements everywhere else: what is drawn, and
 * the rules about one leaf (its swing, its width), do not read this module.
 *
 * The pair is the one `isDoubleDoorPair` (`src/geometry/swing-overlap.ts`) names, read here off the
 * doors' positions along their run: that module is kept out of the compile path, which this one is
 * on (the caption counts the entrances). `test/door-leaf-pairs.test.ts` holds the two together.
 */
import type { Point } from "../ast.js";
import type { AccessEdge } from "../analyze.js";
import { VERTEX_EPS } from "../geometry/polygon.js";
import type { RDoor } from "../ir.js";

/** The ids of the door, opening or leaves an edge stands for: both leaves of a pair, in source order. */
export const edgeIds = (e: Pick<AccessEdge, "doorId" | "leaves">): readonly string[] => e.leaves ?? [e.doorId];

/** {@link edgeIds} as a hint names them, each written by `quote` (bare by default). */
export const edgeNames = (
  e: Pick<AccessEdge, "doorId" | "leaves">,
  quote: (id: string) => string = (id) => id,
): string => edgeIds(e).map(quote).join(" and ");

/**
 * The connector an edge is measured at: the element itself, or, for a pair of leaves, its first leaf
 * standing on the pair's whole span (its centre and both widths). `undefined` when `byId` has none.
 */
export function edgeConnector<C extends { at: Point; width: number }>(
  e: Pick<AccessEdge, "doorId" | "leaves">,
  byId: { get(id: string): C | undefined },
): C | undefined {
  const a = byId.get(e.doorId);
  const b = e.leaves && byId.get(e.leaves[1]);
  if (!a || !b) return a;
  // The leaves meet end to end, so their centres are half of each width apart; the span's centre
  // lies off their midpoint by a quarter of the difference, toward the wider leaf.
  const width = a.width + b.width;
  const k = 0.5 + (b.width - a.width) / (2 * width);
  return { ...a, at: { x: a.at.x + (b.at.x - a.at.x) * k, y: a.at.y + (b.at.y - a.at.y) * k }, width };
}

/** A hinged leaf on a straight run: where its latch jamb is along the run, and which side of it it is. */
interface Leaf {
  i: number;
  latch: number;
  before: boolean;
}

/**
 * `edges` with the two leaves of each pair joined into one edge, at the first leaf's place and with
 * its id: `leaves` names both, `nominalWidth` is the whole doorway, and `estimatedClearWidth` is the
 * wider leaf's (one active leaf, as a `double` door is read). `edges[i]` is `doors[i]`'s edge for
 * every door, whatever follows. A pair is joined only where its leaves join the same two spaces, and
 * neither is ambiguous, straddles two rooms or stands on a stair landing.
 *
 * Doors are grouped by run and each group sorted along it, so a storey of D doors costs D log D and
 * never compares every pair. The same array when there is no pair.
 */
export function pairLeaves(edges: AccessEdge[], doors: readonly RDoor[]): AccessEdge[] {
  const runs = new Map<string, Leaf[]>();
  doors.forEach((d, i) => {
    const h = d.host;
    if (!h || h.arc || d.on || (d.doorKind !== undefined && d.doorKind !== "hinged")) return;
    const len = Math.hypot(h.b.x - h.a.x, h.b.y - h.a.y);
    if (!(len > 0)) return;
    const t = ((d.at.x - h.a.x) * (h.b.x - h.a.x) + (d.at.y - h.a.y) * (h.b.y - h.a.y)) / len;
    // Hinged on the jamb nearer the run's start, the leaf ends at its far one, and the reverse.
    const before = d.hinge === "left";
    const key = `${h.wallId}|${h.a.x},${h.a.y}|${h.b.x},${h.b.y}`;
    const leaf = { i, latch: before ? t + d.width / 2 : t - d.width / 2, before };
    const run = runs.get(key);
    if (run) run.push(leaf);
    else runs.set(key, [leaf]);
  });
  const joined = new Map<number, AccessEdge>();
  const dropped = new Set<number>();
  for (const run of runs.values()) {
    if (run.length < 2) continue;
    run.sort((p, q) => p.latch - q.latch || p.i - q.i);
    for (let k = 0; k + 1 < run.length; k++) {
      const p = run[k]!;
      const q = run[k + 1]!;
      if (p.before === q.before || Math.abs(p.latch - q.latch) > VERTEX_EPS) continue;
      const [i, j] = p.i < q.i ? [p.i, q.i] : [q.i, p.i];
      const a = edges[i]!;
      const b = edges[j]!;
      if (!sameWay(a, b)) continue;
      joined.set(i, {
        ...a,
        leaves: [a.doorId, b.doorId],
        nominalWidth: a.nominalWidth + b.nominalWidth,
        estimatedClearWidth: Math.max(a.estimatedClearWidth, b.estimatedClearWidth),
      });
      dropped.add(j);
      k++;
    }
  }
  return joined.size === 0 ? edges : edges.map((e, i) => joined.get(i) ?? e).filter((_, i) => !dropped.has(i));
}

/** Do two leaves join the same two spaces, with nothing about either left open? */
const sameWay = (a: AccessEdge, b: AccessEdge): boolean =>
  !a.ambiguous &&
  !b.ambiguous &&
  !a.straddles &&
  !b.straddles &&
  a.onto === b.onto &&
  a.between.every((n) => b.between.includes(n)) &&
  b.between.every((n) => a.between.includes(n));
