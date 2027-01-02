/**
 * A pair of door leaves written by hand is one doorway (RM1.3c, ruling RM-D137): two hinged `door`s
 * on one straight run of wall, each hinged on its outer jamb, whose leaves close onto one shared
 * latch jamb. A person passes through it as through a `door … double`, so the access graph gives it
 * ONE edge ({@link pairLeaves}) and every reader of that edge measures the pair's own span
 * (`edgeConnector`, `./door-pair-spans.ts`). Its threshold is walked across its whole width (`pairSpan`): either
 * leaf is a way through when furniture stands before the other, as at a `double` door
 * (`doubleSpan`). The two `door`s stay two elements everywhere else: what is drawn, and
 * the rules about one leaf (its swing, its width), do not read this module.
 *
 * The pair is the one `isDoubleDoorPair` (`src/geometry/swing-pair.ts`) names, read here off the
 * doors' positions along their run. `test/door-leaf-pairs.test.ts` holds the two readings together.
 */
import type { Point } from "../ast.js";
import type { AccessEdge } from "../analyze.js";
import { VERTEX_EPS } from "../geometry/polygon.js";
import type { RDoor } from "../ir.js";
import { clearOf } from "./clear-width.js";

/** A hinged leaf on a straight run: its latch jamb, and the way from there to its hinge. */
interface Leaf {
  i: number;
  latch: Point;
  toHinge: Point;
}

/** Unpaired leaves kept at one latch jamb. A doorway has two; more are doors drawn over one another,
 *  and the count keeps a stack of them from being compared pair by pair. */
const MAX_LEAVES_AT_A_JAMB = 16;

/** The whole millimetres a coordinate rounds to, both of them within {@link VERTEX_EPS} of a half. */
const nearMm = (v: number): number[] => [...new Set([Math.round(v - VERTEX_EPS), Math.round(v + VERTEX_EPS)])];

/** Do two leaves close onto one point from opposite ways along one line (`isDoubleDoorPair`)? */
const closeOntoOne = (p: Leaf, q: Leaf): boolean =>
  Math.hypot(p.latch.x - q.latch.x, p.latch.y - q.latch.y) <= VERTEX_EPS &&
  p.toHinge.x * q.toHinge.x + p.toHinge.y * q.toHinge.y < 0 &&
  Math.abs(p.toHinge.x * q.toHinge.y - p.toHinge.y * q.toHinge.x) / Math.hypot(p.toHinge.x, p.toHinge.y) <= VERTEX_EPS;

/** The clear width of a pair: that of the leaf that leaves more, and what it was read from. */
const widerOf = (a: AccessEdge, b: AccessEdge): Pick<AccessEdge, "estimatedClearWidth" | "clearOpening"> => {
  const { estimatedClearWidth, clearOpening } = clearOf(b) > clearOf(a) ? b : a;
  return { estimatedClearWidth, ...(clearOpening !== undefined ? { clearOpening } : {}) };
};

/**
 * `edges` with the two leaves of each pair joined into one edge, at the first leaf's place and with
 * its id: `leaves` names both, `nominalWidth` is the whole doorway, and `estimatedClearWidth` is the
 * wider leaf's (one active leaf, as a `double` door is read). `edges[i]` is `doors[i]`'s edge for
 * every door, whatever follows. A pair is joined only where its leaves hang in one wall along one
 * straight line (a point of the wall where it does not turn may lie between them), join the same two
 * spaces, open onto the same balcony or none (`balconyOf`), and neither is ambiguous, straddles two
 * rooms or stands on a stair landing.
 *
 * A leaf is looked up by its wall and the millimetre its latch jamb stands in, so each door meets
 * only the unpaired leaves closing there. The same array when there is no pair.
 */
export function pairLeaves(
  edges: AccessEdge[],
  doors: readonly RDoor[],
  balconyOf: (d: RDoor) => unknown = () => undefined,
): AccessEdge[] {
  const waiting = new Map<string, Leaf[]>();
  const joined = new Map<number, AccessEdge>();
  const dropped = new Set<number>();
  doors.forEach((d, i) => {
    const h = d.host;
    if (!h || h.arc || d.on || (d.doorKind !== undefined && d.doorKind !== "hinged")) return;
    const len = Math.hypot(h.b.x - h.a.x, h.b.y - h.a.y);
    if (!(len > 0)) return;
    // Hinged `left`, the leaf hangs on the jamb nearer the run's start and closes onto the far one.
    const k = ((d.hinge === "left" ? 1 : -1) * d.width) / (2 * len);
    const half = { x: (h.b.x - h.a.x) * k, y: (h.b.y - h.a.y) * k };
    const leaf: Leaf = {
      i,
      latch: { x: d.at.x + half.x, y: d.at.y + half.y },
      toHinge: { x: -2 * half.x, y: -2 * half.y },
    };
    const keyAt = (x: number, y: number): string => `${h.wallId}|${x},${y}`;
    for (const x of nearMm(leaf.latch.x))
      for (const y of nearMm(leaf.latch.y)) {
        const there = waiting.get(keyAt(x, y));
        const at = there?.findIndex((p) => closeOntoOne(p, leaf) && sameWay(p.i, i)) ?? -1;
        if (at < 0) continue;
        const first = there!.splice(at, 1)[0]!.i;
        const a = edges[first]!;
        const b = edges[i]!;
        // The written figure, if any, is the one of the leaf read.
        const { clearOpening: _, ...rest } = a;
        joined.set(first, {
          ...rest,
          leaves: [a.doorId, b.doorId],
          nominalWidth: a.nominalWidth + b.nominalWidth,
          ...widerOf(a, b),
        });
        dropped.add(i);
        return;
      }
    const key = keyAt(Math.round(leaf.latch.x), Math.round(leaf.latch.y));
    const list = waiting.get(key);
    if (!list) waiting.set(key, [leaf]);
    else if (list.length < MAX_LEAVES_AT_A_JAMB) list.push(leaf);
  });
  return joined.size === 0 ? edges : edges.map((e, i) => joined.get(i) ?? e).filter((_, i) => !dropped.has(i));

  /** Do two leaves join the same two spaces, with nothing about either left open? */
  function sameWay(i: number, j: number): boolean {
    const a = edges[i]!;
    const b = edges[j]!;
    return (
      !a.ambiguous &&
      !b.ambiguous &&
      !a.straddles &&
      !b.straddles &&
      a.onto === b.onto &&
      a.closedGround === b.closedGround &&
      a.between.every((n) => b.between.includes(n)) &&
      b.between.every((n) => a.between.includes(n)) &&
      (!a.exterior || balconyOf(doors[i]!) === balconyOf(doors[j]!))
    );
  }
}
