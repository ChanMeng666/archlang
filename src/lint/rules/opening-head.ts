/**
 * An opening's head against the declared slopes over it (`RRoof.surfaces`, the sloped-ceilings design
 * `docs/plans/product-roadmap/design/sloped-ceilings.md`):
 *
 *  - `W_OPENING_ABOVE_LINING` — the head stands above the room-side lining somewhere in the width.
 *  - `W_OPENING_ABOVE_ROOF` — the head stands above the outer roof plane somewhere in the width.
 *  - no finding, a coverage skip — part of the width no declared plane settles.
 *
 * The three are told apart and never folded: one opening can raise both warnings, and file a skip for
 * the part of its width neither could be read on.
 *
 * **Which plane governs.** The LINING is read on the room side: at each face of the host wall, the
 * ceiling patch standing over the floor just off that face (a lining stops at the bearing walls' inner
 * faces, so an exterior wall has one on its inner face only, a partition one on each). The ROOF is read
 * over the wall itself: the exterior plane above the wall's body at each face, the lower of the two
 * governing, because the opening is cut through the whole thickness. Heights are mm above this storey's
 * finished floor, as the head is.
 *
 * **Which head.** The one the statement WRITES (`_head`), before the host wall's height clamps it. A
 * default head is a drafting convention, not a known height, so an opening that writes none is silent.
 *
 * **Across the whole width.** A plane is straight along a straight wall, so the width is cut at both jambs,
 * at every patch edge, and wherever two heights cross; between two cuts nothing changes sides. Nothing is
 * sampled.
 *
 * **Whose plane it is.** Where two roofs stand over one place (a dormer on a main roof), nothing says which
 * owns it: a conflict is reported only when every one of them agrees, a drawn roof with no planes agreeing
 * with none. An opening between two rooms in the wall a roof bears on, or on the edge of its outline, leads
 * into a wing whose junction with that roof is not declared, so that roof alone proves nothing there. Both
 * are coverage skips, never a guess.
 *
 * No fix is machine-applicable: lowering the head, moving the opening and raising the roof are all the
 * author's, and the first can leave a door too low to use. The hint quotes the highest whole head that clears
 * the warning.
 *
 * Work is charged to a step meter of the storey's own, before it runs.
 */

import { noteAnalysisSteps } from "../../analysis-steps.js";
import { pointInRoomBox } from "../../analyze.js";
import type { Point } from "../../ast.js";
import type { Diagnostic } from "../../diagnostics.js";
import { chargeSteps, MAX_EVAL_STEPS, withStepMeter } from "../../expr.js";
import { pointInPolygon, RING_READS_PER_STEP, VERTEX_EPS } from "../../geometry/polygon.js";
import type { RRoof } from "../../ir.js";
import type { LintContext, LintRule } from "../context.js";
import type { LintSkipReason } from "../coverage.js";
import { type Hosted, openingName } from "../element-phrases.js";
import { deficitMm, mm } from "../measure.js";

/** A stretch `u0..u1` of the width (mm from the first jamb) under one patch, with the height at each end. */
interface Run {
  u0: number;
  u1: number;
  z0: number;
  z1: number;
}

/** One roof over one face of the wall: over the wall's body, and over the floor just off the face. */
interface Over {
  body: Run[];
  off: Run[];
  lining: Run[];
}

/** One roof of the storey; `planes` is empty on an outline drawn without any. */
interface Cover {
  roof: RRoof;
  planes: { ring: Point[]; z: number[] }[];
  linings: { ring: Point[]; z: number[] }[];
}

const charge = (reads: number): void => chargeSteps(Math.ceil(reads / RING_READS_PER_STEP));

/**
 * The stretches of the line from `p` along `d`, `w` long, that `ring` covers just off it on the `m` side.
 * A vertex ON the line counts as off the ring's side, so an edge lying along the wall's face covers the side
 * the ring is on and not the other. A height is read on the ring's own edges, never off a fitted plane.
 */
function runsOver(ring: readonly Point[], z: readonly number[], p: Point, d: Point, m: Point, w: number): Run[] {
  const off = ring.map((q) => {
    const s = (q.x - p.x) * m.x + (q.y - p.y) * m.y;
    return Math.abs(s) <= VERTEX_EPS ? 0 : s;
  });
  const along = ring.map((q) => (q.x - p.x) * d.x + (q.y - p.y) * d.y);
  const hits: { u: number; z: number }[] = [];
  for (let i = 0; i < ring.length; i++) {
    const j = (i + 1) % ring.length;
    if (off[i]! > 0 === off[j]! > 0) continue;
    const k = off[i]! / (off[i]! - off[j]!);
    hits.push({ u: along[i]! + k * (along[j]! - along[i]!), z: z[i]! + k * (z[j]! - z[i]!) });
  }
  hits.sort((a, b) => a.u - b.u);
  const out: Run[] = [];
  for (let i = 0; i + 1 < hits.length; i += 2) {
    const [a, b] = [hits[i]!, hits[i + 1]!];
    const u0 = Math.max(0, a.u);
    const u1 = Math.min(w, b.u);
    if (u1 - u0 <= VERTEX_EPS) continue;
    const at = (u: number): number => (a.z === b.z ? a.z : a.z + ((b.z - a.z) * (u - a.u)) / (b.u - a.u));
    out.push({ u0, u1, z0: at(u0), z1: at(u1) });
  }
  return out;
}

const heightIn = (r: Run, u: number): number =>
  r.z0 === r.z1 ? r.z0 : r.z0 + ((r.z1 - r.z0) * (u - r.u0)) / (r.u1 - r.u0);

/** Where the conflict with one kind of plane is, over the whole width. */
interface Conflict {
  /** The lowest governing height under the head, and where along the width it is. */
  z: number;
  u: number;
  /** How much of the width stands under a plane lower than the head. */
  width: number;
}

/** What one opening's comparison found. */
interface Reading {
  lining: Conflict | null;
  roof: Conflict | null;
  /** Some of the width stands under no declared plane. */
  bare: boolean;
  /** Some of the width stands under a plane lower than the head that another roof does not bear out. */
  unsure: boolean;
}

/**
 * `el`'s written `head` against every roof in `covers`. `p` is the first jamb on the host's centreline, `d` the
 * wall's direction, `n` its normal and `half` half its thickness. `joins` says a roof's own edge is where a wing meets it.
 */
function readHead(
  covers: readonly Cover[],
  vertices: number,
  joins: (c: Cover) => boolean,
  g: { p: Point; d: Point; n: Point; half: number; w: number; head: number },
): Reading {
  const { p, d, n, half, w, head } = g;
  // Both faces: the outlines over the body and off the face, and the lining off it.
  charge(6 * vertices);
  const faces = [1, -1].map((side) => {
    const m = { x: n.x * side, y: n.y * side };
    const inward = { x: -m.x, y: -m.y };
    const q = { x: p.x + m.x * half, y: p.y + m.y * half };
    return covers.map((c): Over => {
      // An outline with no planes is there, at no height.
      const outline = c.planes.length > 0 ? c.planes : [{ ring: c.roof.ring, z: c.roof.ring.map(() => Number.NaN) }];
      return {
        body: outline.flatMap((s) => runsOver(s.ring, s.z, q, d, inward, w)),
        off: outline.flatMap((s) => runsOver(s.ring, s.z, q, d, m, w)),
        lining: c.linings.flatMap((s) => runsOver(s.ring, s.z, q, d, m, w)),
      };
    });
  });
  const runs = faces.flatMap((f) => f.flatMap((o) => [...o.body, ...o.off, ...o.lining]));
  // The cuts: every end, and every place two heights, or a height and the head, cross. At most one cut per
  // pair and each cut reads every run, charged before either list is built.
  const most = 2 + 2 * runs.length + (runs.length * (runs.length + 1)) / 2;
  charge(most * (runs.length + Math.ceil(Math.log2(most + 1))));
  const cuts = [0, w, ...runs.flatMap((r) => [r.u0, r.u1])];
  const level: Run = { u0: 0, u1: w, z0: head, z1: head };
  runs.forEach((a, i) => {
    for (const b of [level, ...runs.slice(i + 1)]) {
      const [lo, hi] = [Math.max(a.u0, b.u0), Math.min(a.u1, b.u1)];
      if (hi - lo <= VERTEX_EPS) continue;
      const [l, h] = [heightIn(a, lo) - heightIn(b, lo), heightIn(a, hi) - heightIn(b, hi)];
      if (l < 0 !== h < 0 && l !== h) cuts.push(lo + ((hi - lo) * l) / (l - h));
    }
  });
  cuts.sort((a, b) => a - b);

  const out: Reading = { lining: null, roof: null, bare: false, unsure: false };
  const wing = covers.map(joins);
  const over = (rs: readonly Run[], u: number): Run | undefined => rs.find((r) => r.u0 < u && u < r.u1);
  /**
   * One stretch judged against one kind of plane: `owners` are the roofs there, each with the planes of this
   * kind it declares there. Adds to `into`, or marks the reading unsure.
   */
  const judge = (
    lo: number,
    hi: number,
    owners: { wing: boolean; planes: Run[] }[],
    into: Conflict | null,
  ): Conflict | null => {
    const u = (lo + hi) / 2;
    const under = (o: { planes: Run[] }, v: number): number => Math.min(...o.planes.map((r) => heightIn(r, v)));
    const breaks = owners.filter((o) => head - under(o, u) > VERTEX_EPS);
    if (breaks.length === 0) return into;
    if (breaks.length < owners.length || owners.some((o) => o.wing)) {
      out.unsure = true;
      return into;
    }
    // Every roof there is lower than the head; the highest of them is what must still be cleared.
    const at = (v: number): number => Math.max(...owners.map((o) => under(o, v)));
    const [zl, zh] = [at(lo), at(hi)];
    const low = zl <= zh ? { z: zl, u: lo } : { z: zh, u: hi };
    const width = (into?.width ?? 0) + hi - lo;
    return into && into.z <= low.z ? { ...into, width } : { ...low, width };
  };
  const known = (rs: Run[]): Run[] => rs.filter((r) => !Number.isNaN(r.z0));
  const linings: (Conflict | null)[] = [null, null];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const [lo, hi] = [cuts[i]!, cuts[i + 1]!];
    if (hi - lo <= VERTEX_EPS) continue;
    const u = (lo + hi) / 2;
    const here = faces.map((f) =>
      f.map((o) => ({ body: over(o.body, u), off: over(o.off, u), lining: over(o.lining, u) })),
    );
    const lined = here.map((f) => f.some((o) => o.lining));
    here.forEach((f, side) => {
      if (!lined[side]) return;
      const owners = f.flatMap((o, c) =>
        o.off || o.lining ? [{ wing: wing[c]!, planes: o.lining ? [o.lining] : [] }] : [],
      );
      linings[side] = judge(lo, hi, owners, linings[side]!);
    });
    // Over the wall's body, or over the room beside it.
    const owners = covers.flatMap((_, c) => {
      const bodies = here.flatMap((f) => f[c]!.body ?? []);
      return bodies.length > 0 || here.some((f, side) => lined[side] && f[c]!.off)
        ? [{ wing: wing[c]!, planes: known(bodies) }]
        : [];
    });
    out.roof = judge(lo, hi, owners, out.roof);
    if (!lined.includes(true) && owners.every((o) => o.planes.length === 0)) out.bare = true;
  }
  const [a, b] = linings as [Conflict | null, Conflict | null];
  out.lining = a && b ? (b.z < a.z ? b : a) : (a ?? b);
  return out;
}

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** The storey's openings, each written head compared, warnings onto `out` as they are found. */
function compareHeads(ctx: LintContext, out: Diagnostic[]): void {
  const { elements } = ctx.ir;
  charge(elements.length);
  const covers = elements.flatMap((e): Cover[] => {
    if (e.kind !== "roof" || (e as RRoof).ring.length < 3) return [];
    const roof = e as RRoof;
    const of = (kind: "roof" | "ceiling") => (roof.surfaces ?? []).filter((s) => s.kind === kind);
    return [{ roof, planes: of("roof"), linings: of("ceiling") }];
  });
  const vertices = covers.reduce(
    (t, c) => t + c.roof.ring.length + [...c.planes, ...c.linings].reduce((k, s) => k + s.ring.length, 0),
    0,
  );
  for (const e of elements) {
    if (e.kind !== "door" && e.kind !== "window" && e.kind !== "opening") continue;
    const el = e as Hosted;
    const { host, width: w, _head: head } = el;
    if (head === undefined || !host || !(w > 0)) continue;
    // The rooms on its two faces: whom a skip is about, and whether it joins two of them.
    charge(2 * ctx.rooms.length);
    const len = Math.hypot(host.b.x - host.a.x, host.b.y - host.a.y);
    if (len === 0) continue;
    const d = { x: (host.b.x - host.a.x) / len, y: (host.b.y - host.a.y) / len };
    const n = { x: -d.y, y: d.x };
    const along = (el.at.x - host.a.x) * d.x + (el.at.y - host.a.y) * d.y;
    const centre = host.arc ? el.at : { x: host.a.x + d.x * along, y: host.a.y + d.y * along };
    const half = host.thickness / 2;
    const probes = [1, -1].map((s) => ({ x: centre.x + n.x * 3 * half * s, y: centre.y + n.y * 3 * half * s }));
    const rooms = probes.flatMap((q) => ctx.rooms.find((r) => pointInRoomBox(q, ctx.roomRects.get(r.id)!)) ?? []);
    const skip = (reason: LintSkipReason): void => {
      if (rooms.length === 0) ctx.skip(reason);
      for (const r of rooms) ctx.skip(reason, r);
    };
    if (host.arc) {
      skip("curved-opening-host");
      continue;
    }
    const joins = (c: Cover): boolean => {
      if (rooms.length < 2) return false;
      const [a, b] = probes.map((q) => pointInPolygon(q.x, q.y, c.roof.ring));
      return c.roof._follows === host.wallId || a !== b;
    };
    charge(2 * vertices);
    const p = { x: centre.x - (d.x * w) / 2, y: centre.y - (d.y * w) / 2 };
    const r = readHead(covers, vertices, joins, { p, d, n, half, w, head });
    if (r.lining) out.push(report(ctx, el, head, r.lining, "lining", p, d));
    if (r.roof) out.push(report(ctx, el, head, r.roof, "roof", p, d));
    if (r.bare) skip("no-roof-plane");
    if (r.unsure) skip("roof-junction");
  }
}

function report(
  ctx: LintContext,
  el: Hosted,
  head: number,
  c: Conflict,
  kind: "lining" | "roof",
  p: Point,
  d: Point,
): Diagnostic {
  const m = deficitMm(head, c.z);
  const part =
    el.width - c.width <= VERTEX_EPS
      ? `its whole ${mm(el.width)} mm width`
      : `${mm(Math.max(1, c.width))} mm of its ${mm(el.width)} mm width`;
  const where = `(${mm(p.x + d.x * c.u)}, ${mm(p.y + d.y * c.u)})`;
  const lining = kind === "lining";
  // The highest whole head under every plane it conflicts with, quoted only where it leaves an opening.
  const clears = Math.floor(c.z + VERTEX_EPS);
  const sill = el.kind === "window" ? el.sill : 0;
  return {
    severity: "warning",
    code: lining ? "W_OPENING_ABOVE_LINING" : "W_OPENING_ABOVE_ROOF",
    ...ctx.at(el),
    message:
      `${cap(openingName(ctx, el))} has its head above ${lining ? "the sloped ceiling" : "the roof"}: the head is at ${m.required} mm, ` +
      `and over ${part} the ${lining ? "ceiling lining" : "roof plane"} is lower, down to ${m.available} mm at ${where} (${m.short} mm too high).`,
    hints: [
      ...(clears > sill ? [`Write \`head ${clears}\` or less on \`${el.id}\`, which clears this warning.`] : []),
      `${clears > sill ? "Or move" : "Move"} \`${el.id}\` to where the ${lining ? "ceiling" : "roof"} is higher, or raise the roof's \`${lining ? "ceiling" : "eaves"}\`. If a dormer or a wing covers it, draw that part as its own \`roof\`.`,
    ],
  };
}

export const openingHeadSlope: LintRule = {
  name: "opening-head-slope",
  family: "openings",
  layer: "validity",
  stage: "openings",
  codes: ["W_OPENING_ABOVE_LINING", "W_OPENING_ABOVE_ROOF"],
  check: (ctx: LintContext): Diagnostic[] => openingHeadMetered(ctx, 0),
};

/** {@link openingHeadSlope}'s check, the storey's meter starting at `used` steps.
 *
 *  @internal Exported for the skip-reason test, which starts it near the limit. */
export function openingHeadMetered(ctx: LintContext, used: number): Diagnostic[] {
  // A storey that declares no plane has nothing to compare with, and spends nothing.
  if (!ctx.ir.elements.some((e) => e.kind === "roof" && (e as RRoof).surfaces)) return [];
  // Past the budget the openings not yet compared are not judged; the warnings already found stand.
  const out: Diagnostic[] = [];
  const run = withStepMeter(used, () => compareHeads(ctx, out));
  noteAnalysisSteps(Math.min(run.used, MAX_EVAL_STEPS) - used);
  if ("signal" in run) ctx.skip("slope-budget");
  return out;
}
