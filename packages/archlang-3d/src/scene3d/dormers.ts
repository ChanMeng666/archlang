/**
 * Whether the wall dormers of a roof (card RM9.430) are built, and the ledger's rows for them.
 *
 * Every dormer adds a plane, a notch in the main plane and up to {@link LINES} lines that the walls under the roof
 * are cut along, on each storey that reads the roof. {@link dormerWork} counts that before any of it is done: an upper
 * bound on the corners read, from the numbers of corners, dormers and pieces of plan alone. One decision for a whole
 * roof, taken once here, so the mesh, the sections and the roof plan always read the same planes. All the roofs of a
 * building share one {@link MAX_DORMER_WORK}: one that would pass what is left of it is as declared, with no dormer,
 * and the ledger says why.
 */
import type { RRoof, RRoofDormer } from "@chanmeng666/archlang";
import { um, umPoint } from "../units.js";
import type { Dormered } from "./roof-valleys.js";
import type { Assumption, Level, Polygon, Pt, Roof } from "./types.js";

/** Up to so many corner reads the dormers of a building may add. About twenty-five on one eave of a house of twenty walls. */
export const MAX_DORMER_WORK = 200_000_000;

/** The edges that come with one dormer: its own four, two cheeks and the two free sides past them. */
const LINES = 8;
/** The pieces of an opening's trim that ask for the wall's top over them: the cut itself, the whole reach, two legs and a head, two horns each for a sill and two boards. */
const TRIM_READS = 11;

/** How far (µm) a casing may reach past its cut: its greatest width and its proud face, rounded up. */
export const CASING_REACH_UM = 110_000;

const cornersOf = (p: Polygon): number => (p.holes ?? []).reduce((n, h) => n + h.length, p.outer.length);

type Box = [number, number, number, number];
function boxOf(ring: readonly Pt[]): Box {
  const b: Box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of ring) {
    b[0] = Math.min(b[0], x);
    b[1] = Math.min(b[1], y);
    b[2] = Math.max(b[2], x);
    b[3] = Math.max(b[3], y);
  }
  return b;
}
const meets = (a: Box, b: Box): boolean => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];

/**
 * The corner reads that `roof` with its dormers costs on `storeys`, which stand under it (its own first, then those it
 * is carried onto), and on those it rises `past` without being carried onto them, whose footprints are asked where they
 * meet it. Every region is counted that the mesh, the joints between walls or the trim read the roof over: walls as
 * built and as demolished, openings with the {@link TRIM_READS} pieces round them, posts, and the slab of a storey the
 * roof comes up through. A region is gone over a fixed few times, which is not counted. For a region of
 * `v` corners with `d` of the dormers over its box, the planes' `c` corners are triangulated and overlapped with it,
 * `(v + c)²`. What follows the roof and is not clear of it is then cut: `LINES · d` lines across and, along the eaves, three for each
 * dormer (its valley, and where its underside passes the region's foot and its cap) and for each main plane, into at
 * most `cells` pieces, each read by every line and against every plane. Counting stops once past `left`: every region
 * adds more than it costs to count.
 */
export function dormerWork(
  roof: Roof,
  storeys: readonly Level[],
  past: readonly Level[] = [],
  left = Infinity,
): number {
  const planes = roof.planes ?? [];
  const c = planes.reduce((n, p) => n + p.ring.length, 0);
  const boxes = planes.flatMap((p) => (p.dormer ? [boxOf(p.ring)] : []));
  const whole = boxOf(planes.flatMap((p) => p.ring));
  let work = c * c;
  const read = (p: Polygon, follows: boolean, times = 1, past = 0): void => {
    if (work > left) return;
    const v = cornersOf(p);
    work += times * (v + c) ** 2;
    if (!follows) return;
    const [x0, y0, x1, y1] = boxOf(p.outer);
    const own: Box = [x0 - past, y0 - past, x1 + past, y1 + past];
    if (!meets(own, whole)) return;
    const d = boxes.reduce((n, b) => n + (meets(own, b) ? 1 : 0), 0);
    const cells = (v + 2 * LINES * (d + 1)) * 3 * (d + 2);
    work += times * cells * (c + LINES * (d + 1));
  };
  storeys.forEach((lv, i) => {
    if (work > left) return;
    for (const w of lv.walls) for (const p of [...w.footprint, ...w.body]) read(p, true);
    for (const w of lv.demolished ?? []) for (const p of w.body) read(p, true);
    // The trim is under a dormer the cut itself is only beside.
    for (const o of lv.openings) read({ outer: o.cut }, true, 1 + TRIM_READS, CASING_REACH_UM);
    for (const { at, size } of lv.columns)
      read(
        {
          outer: [
            [at[0], at[1]],
            [at[0] + size.w, at[1]],
            [at[0] + size.w, at[1] + size.h],
            [at[0], at[1] + size.h],
          ],
        },
        true,
      );
    for (const f of lv.floors) read(f.polygon, false);
    for (const outer of lv.footprint) read({ outer }, i > 0);
  });
  for (const lv of past) for (const outer of lv.footprint) read({ outer }, true);
  return work;
}

/** The lines of one dormer that say what an edge is: its valley, two cheeks and two sides. */
const SEAMS = 5;
/** What holding an edge against one of them costs, in corner reads. */
const SEAM_READS = 8;
/** What telling a roof's planes from its dormers costs, once: every edge of a plane against every such line. */
const readWork = (r: RRoof): number => {
  const d = r.dormers?.length ?? 0;
  return SEAM_READS * SEAMS * d * (r.ring.length + LINES * d);
};

const PAST = "exceeds the geometry budget";
/** Why no dormer is built when the core in use has no `dormeredSurfaces`, or gives nothing for the roof. */
export const NO_PLANES = "the core gives no planes for them";

/** What the dormers of one building may still cost, and the roofs whose dormers were past it. */
export class DormerAllowance {
  private left = MAX_DORMER_WORK;
  private readonly refused = new Set<RRoof>();
  /** Of each roof the core gave planes for, the dormers with one: a wing's roof may hide another whole. */
  private readonly shown = new Map<RRoof, readonly RRoofDormer[]>();
  private readonly dormered: Dormered;

  constructor(dormered: Dormered) {
    this.dormered = dormered;
  }

  /** The core's planes of `r`, while there is work left to read them with. */
  readonly surfaces: Dormered = (r, surfaces) => {
    if (!r.dormers) return this.dormered(r, surfaces);
    if (!this.take(r, readWork(r))) return undefined;
    const planes = this.dormered(r, surfaces);
    if (planes) {
      const datums = new Set(planes.map((s) => s.datum));
      this.shown.set(
        r,
        r.dormers.filter((d) => datums.has((d.surfaces[0] as RRoofDormer["surfaces"][number]).datum)),
      );
    }
    return planes;
  };

  /** One row for each dormer built. */
  readonly rows = (r: RRoof): Assumption[] => dormerRows(r, this.shown.get(r) ?? []);

  /** Why the dormers of `r`, built as `roof`, are left out, or undefined: then their work is taken. */
  refusal(r: RRoof, roof: Roof, level: Level, over: readonly Level[], past: readonly Level[] = []): string | undefined {
    if (this.refused.has(r)) return PAST;
    // A wing's roof may hide every one: then none is missing.
    if (this.shown.get(r)?.length === 0) return undefined;
    if (!roof.planes?.some((p) => p.dormer)) return NO_PLANES;
    // A storey the roof is carried onto may read its planes once more (`planesUnder`).
    const again = readWork(r) * over.length;
    return this.take(r, again + dormerWork(roof, [level, ...over], past, this.left - again)) ? undefined : PAST;
  }

  private take(r: RRoof, work: number): boolean {
    if (work > this.left) {
      this.refused.add(r);
      return false;
    }
    this.left -= work;
    return true;
  }
}

/** One row for each dormer in `shown`: the line where its roof meets the main one, and the height there. */
function dormerRows(r: RRoof, shown: readonly RRoofDormer[]): Assumption[] {
  return (r.dormers ?? []).flatMap((d, k): Assumption[] =>
    shown.includes(d)
      ? [
          {
            kind: "roof",
            id: r.id,
            field: `dormer_${k + 1}`,
            value: { valley_um: d.valley.map(umPoint), z_um: um(d.cheeks[0].dormer[1]) },
            provenance: "derived",
            rule: "roof-dormer-from-planes",
          },
        ]
      : [],
  );
}

/** The one row of a roof whose dormers are left out. */
export const dormersOmitted = (r: RRoof, reason: string): Assumption => ({
  kind: "roof",
  id: r.id,
  field: "dormers",
  value: { omitted: r.dormers?.length ?? 0, reason },
  provenance: "derived",
  rule: "roof-dormer-not-drawn",
});
