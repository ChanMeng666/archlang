/**
 * Wall dormers on a gable (`roof overhang … ridge x|y … dormer <side> <from> <to> eaves <mm> pitch <deg>
 * [ceiling <mm>]`, card RM9.430; the design is § 6 of `docs/plans/product-roadmap/design/rm9.78-combined-roofs.md`):
 * a front standing on the outer wall under a shed roof of its own, between two coordinates along that eave.
 *
 * Everything is one-dimensional. `u` is the way in from the bearing wall's outer face; the main plane is
 * `E + S·u`, the dormer's `e + s·u`, and they meet at `u = (e − E) / (S − s)`. {@link resolveDormers} works that
 * out once, beside the declared planes, as {@link RRoofDormer}. `RRoof.surfaces` keeps the planes as declared;
 * `dormered` gives them as the dormers leave them, for the readers that need that (`roof-valleys.ts` joins
 * it to the wings).
 *
 * The lining. Both roofs' linings start at the wall's inner face, the dormer's parallel to its own roof and under
 * the main roof's `flat` collar, if it has one. Between the cheeks the ceiling is the higher of the two: the
 * dormer's, up to where the main one reaches it. A dormer with no `ceiling` leaves the floor under its roof with no
 * lining at all, for the main roof is not there; one on a roof with no `ceiling` is read up to that roof's plane.
 *
 * Step meter: {@link resolveDormers} charges two steps per dormer and one per wall point, then one per dormer compared with its
 * neighbours, before each.
 */

import type { RoofSupport } from "../roof-ring.js";
import type { Point, RoofDormer, RoofNode } from "../ast.js";
import {
  type Axis,
  halfWidths,
  heightRangeDiagnostic,
  isDrawableHeight,
  NOISE,
  on,
  reachOf,
} from "../roof-dormer-tools.js";
import type { Span } from "../diagnostics.js";
import { evaluateIn } from "../evaluator.js";
import { isClause } from "../clause-order.js";
import { chargeSteps, type Expr } from "../expr.js";
import type { RRoof, RRoofDormer, RRoofSurface } from "../ir.js";
import { atDblDig, fmtMessage } from "../num-format.js";
import type { ParseCtx, ResolveCtx } from "../registry.js";
import { maxOf, minOf } from "../many.js";

/**
 * `dormer <side> <from> <to> eaves <mm> pitch <deg> [ceiling <mm>]`…, after the planes. `rise` and `edges` read it
 * too, so that `resolve` can say why they take none (`E_ROOF_DORMER`). Contextual lookahead, as for the side words.
 */
export function readDormers(ctx: ParseCtx, node: RoofNode, sides: readonly string[]): void {
  const onLine = () => ctx.peek().line === ctx.peek(-1).line;
  do {
    const start = ctx.next().start;
    if (!onLine() || !sides.includes(ctx.peek().value))
      ctx.fail(
        "`dormer` takes the side its eave is on, `up`, `down`, `left` or `right`, on the roof's line",
        ctx.peek(),
      );
    const side = ctx.eatIdent().value as RoofDormer["side"];
    const span = ctx.spanFrom(start);
    const at = ctx.peek().start;
    const both = (): void => {
      if (!onLine() || isClause(ctx, "eaves") || isClause(ctx, "pitch"))
        ctx.fail(
          `\`dormer ${side}\` takes the two coordinates its sides stand at, then \`eaves <mm> pitch <degrees>\`; put a negative second one in brackets, \`-3000 (-1000)\``,
          ctx.peek(),
        );
    };
    both();
    const from = ctx.parseExpr();
    both();
    const to = ctx.parseExpr();
    const rangeSpan = ctx.spanFrom(at);
    const clause = (w: "eaves" | "pitch" | "ceiling"): [Expr, Span] | undefined => {
      if (!isClause(ctx, w)) return undefined;
      const s = ctx.next().start;
      const e = ctx.parseExpr();
      return [e, ctx.spanFrom(s)];
    };
    const eaves = clause("eaves");
    const pitch = eaves && clause("pitch");
    if (!pitch)
      ctx.fail(
        "a `dormer`'s two coordinates are followed by `eaves <mm>`, `pitch <degrees>` and, for its lining, `ceiling <mm>`, in that order, on the roof's line",
        ctx.peek(),
      );
    const ceiling = clause("ceiling");
    node.dormers ??= [];
    node.dormers.push({
      side,
      span,
      from,
      to,
      rangeSpan,
      eaves: eaves![0],
      eavesSpan: eaves![1],
      pitch: pitch![0],
      pitchSpan: pitch![1],
      ...(ceiling ? { ceiling: ceiling[0], ceilingSpan: ceiling[1] } : {}),
    });
  } while (ctx.peek().value === "dormer" && isClause(ctx, "dormer"));
  const t = ctx.peek();
  if (
    node.dormers &&
    [...sides, "eaves", "pitch", "ceiling", "slope", "flat"].includes(t.value) &&
    isClause(ctx, t.value)
  )
    ctx.fail(
      "a `dormer` takes `eaves`, `pitch` and `ceiling` once each, in that order; the roof's own values and its side words come before the first `dormer`",
      t,
    );
}

/** Why a roof can carry no dormer at all, or undefined. */
function hostRefusal(n: RoofNode): string | undefined {
  if (n.polygon) return "has a `dormer` and no wall for its front to stand on: use `roof overhang … ridge x|y`";
  if (n.edges || !(n.slope?.dir === "x" || n.slope?.dir === "y"))
    return `has a \`dormer\`, which stands on a roof with \`ridge x|y\`, not one with \`${n.edges ? "edges" : "rise"}\``;
  return undefined;
}

/** Report why a dormer is left out, as `E_ROOF_DORMER` unless another code owns the value. */
type Refuse = (why: string, span: Span | undefined, code?: "E_ROOF_PITCH" | "E_ROOF_CEILING") => undefined;

/** `r`'s dormers, each refused one left out after its diagnostic. `r` carries its declared planes. */
export function resolveDormers(n: RoofNode, id: string, ctx: ResolveCtx, r: RRoof, wall?: RoofSupport): RRoofDormer[] {
  const written = n.dormers!;
  const refuse: Refuse = (why, span, code) => {
    const d = {
      severity: "error" as const,
      message: `Roof "${id}" ${why}`,
      code: "E_ROOF_DORMER",
      span: span ?? n.span,
    };
    ctx.diag(code ? { ...d, code } : d);
    return undefined;
  };
  const no = hostRefusal(n);
  if (no !== undefined || !wall) {
    refuse(no!, written[0]!.span);
    return [];
  }
  chargeSteps(2 * written.length + wall.points.length);
  const held: { i: number; d: RoofDormer; from: number; to: number; r: RRoofDormer }[] = [];
  for (const d of written) {
    const one = resolveOne(d, n, ctx, r, wall, refuse);
    if (one) held.push({ i: held.length, d, ...one });
  }
  // Side by side on one eave they must stand apart: no wall between two of them is drawn or known.
  const kept = new Set(held);
  const byStart = [...held].sort((a, b) => a.from - b.from);
  chargeSteps(held.length);
  const last = new Map<string, (typeof held)[number]>();
  for (const h of byStart) {
    const p = last.get(h.d.side);
    if (p && h.from <= p.to + NOISE) {
      const later = h.i > p.i ? h : p;
      refuse(
        `has two dormers on its \`${h.d.side}\` side that overlap or touch, from ${fmtMessage(p.from)} to ${fmtMessage(p.to)} and from ${fmtMessage(h.from)} to ${fmtMessage(h.to)}: leave roof between them, or write one`,
        later.d.rangeSpan,
      );
      kept.delete(later);
    }
    if (!p || h.to > p.to) last.set(h.d.side, h);
  }
  return held.filter((h) => kept.has(h)).map((h) => h.r);
}

function resolveOne(
  d: RoofDormer,
  n: RoofNode,
  ctx: ResolveCtx,
  r: RRoof,
  wall: RoofSupport,
  refuse: Refuse,
): { from: number; to: number; r: RRoofDormer } | undefined {
  const dir = n.slope!.dir as Axis;
  const sides = dir === "x" ? ["up", "down"] : ["left", "right"];
  const which = sides.indexOf(d.side);
  if (which < 0)
    return refuse(
      `has no eave on its \`${d.side}\` side for a dormer: with \`ridge ${dir}\` its eaves are \`${sides[0]}\` and \`${sides[1]}\``,
      d.span,
    );
  // `c` runs across the ridge, `b` along it; `way` is +1 where the way in is toward the larger `c`.
  const [c, b, way]: [Axis, Axis, number] = [dir === "x" ? "y" : "x", dir, which === 0 ? 1 : -1];
  const at = (cc: number, bb: number): Point => (c === "y" ? { x: bb, y: cc } : { x: cc, y: bb });
  const [from, to] = [ctx.snap(evaluateIn(ctx, d.from)), ctx.snap(evaluateIn(ctx, d.to))];
  const [eaves, pitch] = [evaluateIn(ctx, d.eaves), evaluateIn(ctx, d.pitch)];
  const ceiling = d.ceiling && evaluateIn(ctx, d.ceiling);
  if (!(from < to))
    return refuse(
      `has a dormer from ${fmtMessage(from)} to ${fmtMessage(to)}: write its smaller ${b} first, then the larger`,
      d.rangeSpan,
    );
  if ("segments" in wall) chargeSteps(wall.points.length);
  const halves = halfWidths(wall);
  const cross = b === "x" ? 0 : 1;
  const thickness = 2 * halves[1 - cross + 2 * which]!;
  const ends = wall.points.map((p) => p[b]);
  const [least, most] = [minOf(ends), maxOf(ends)];
  if (from < least - NOISE || to > most + NOISE)
    return refuse(
      `has a dormer from ${fmtMessage(from)} to ${fmtMessage(to)}, past the wall it stands on, whose ${b} runs from ${fmtMessage(least)} to ${fmtMessage(most)}`,
      d.rangeSpan,
    );
  if (!(pitch > 0 && pitch < 90))
    return refuse(
      `has a dormer with a \`pitch\` of ${fmtMessage(pitch)} degrees: it must lie between 0 and 90`,
      d.pitchSpan,
      "E_ROOF_PITCH",
    );
  for (const [w, h, span] of [
    ["eaves", eaves, d.eavesSpan],
    ["ceiling", ceiling, d.ceilingSpan],
  ] as const)
    if (h !== undefined && !isDrawableHeight(h)) {
      ctx.diag({ ...heightRangeDiagnostic(`Roof "${r.id}"`, w, h), span });
      return undefined;
    }

  // The main plane on this side, as declared: its two patches stand in the order of the sides.
  const main = r.surfaces!.filter((s) => s.kind === "roof")[which]!;
  const plane = reachOf(main, c);
  const face = main.datum.line![0]![c];
  const E = main.datum.z;
  const S = Math.abs((plane.z1 - plane.z0) / (plane.c1 - plane.c0));
  const s = atDblDig(Math.tan((pitch * Math.PI) / 180));
  const [edge, ridge] = way > 0 ? [plane.c0, plane.c1] : [plane.c1, plane.c0];
  const roofAt = (cc: number): number => eaves + s * way * (cc - face);
  if (!(eaves > E + NOISE))
    return refuse(
      `has a dormer whose \`eaves\` of ${fmtMessage(eaves)} are not above the roof's own there, ${fmtMessage(E)}, so it has no front`,
      d.eavesSpan,
    );
  if (!(s < S - 1e-9))
    return refuse(
      "has a dormer as steep as the roof it stands on, or steeper, so the two never meet: give it a smaller `pitch`",
      d.pitchSpan,
    );
  const deep = (eaves - E) / (S - s);
  if (!(deep < Math.abs(ridge - face) - NOISE))
    return refuse(
      `has a dormer that would meet the roof ${fmtMessage(Math.round(deep))} mm in from the wall's outer face, at or past the ridge, ${fmtMessage(Math.round(Math.abs(ridge - face)))} mm in: lower its \`eaves\` or its \`pitch\``,
      d.eavesSpan,
    );
  if (!(deep > thickness + NOISE))
    return refuse(
      `has a dormer that meets the roof ${fmtMessage(Math.round(deep))} mm in from the wall's outer face, inside the ${fmtMessage(thickness)} mm wall: raise its \`eaves\``,
      d.eavesSpan,
    );
  const foot = atDblDig(face + way * deep);
  const top = atDblDig(roofAt(foot));

  const sheet = (
    kind: RRoofSurface["kind"],
    c0: number,
    c1: number,
    [z0, z1]: readonly [number, number],
    b0: number,
    b1: number,
    more: Pick<RRoofSurface, "datum" | "source">,
  ): RRoofSurface => {
    const [lo, hi, zl, zh] = c0 < c1 ? [c0, c1, z0, z1] : [c1, c0, z1, z0];
    return {
      kind,
      ring:
        c === "y" ? [at(lo, b0), at(lo, b1), at(hi, b1), at(hi, b0)] : [at(lo, b0), at(hi, b0), at(hi, b1), at(lo, b1)],
      z: c === "y" ? [zl, zl, zh, zh] : [zl, zh, zh, zl],
      ...more,
    };
  };
  const surfaces = [
    sheet("roof", edge, foot, [roofAt(edge), top], from, to, {
      datum: { z: eaves, line: [at(face, from), at(face, to)] },
      source: "wall-face",
    }),
  ];

  // The linings, in the same frame: the main one's patches, and the inner faces both start from.
  const lined = r.surfaces!.filter((q) => q.kind === "ceiling");
  const reaches = lined.map((q) => reachOf(q, c));
  const inner = lined.length
    ? way > 0
      ? minOf(reaches.map((q) => q.c0))
      : maxOf(reaches.map((q) => q.c1))
    : face + way * thickness;
  const across = lined.length
    ? [lined[0]!.ring[0]![b], lined[0]!.ring[2]![b]]
    : [least + halves[cross], most - halves[cross + 2]!];
  const [b0, b1] = [Math.max(from, across[0]!), Math.min(to, across[1]!)];
  const mainAt = (cc: number): number => maxOf(reaches.filter((q) => q.c0 <= cc && cc <= q.c1).map((q) => on(q, cc)));
  /** How far in the dormer changes the lining; undefined where it leaves it as it is. */
  let end: number | undefined;
  if (ceiling !== undefined) {
    if (ceiling > roofAt(inner) + NOISE)
      return refuse(
        "has a dormer with a `ceiling` above the dormer's own roof at the wall's inner face",
        d.ceilingSpan,
        "E_ROOF_CEILING",
      );
    const lineAt = (cc: number): number => ceiling + s * way * (cc - inner);
    const flat = lined.find((q) => q.source === "flat");
    // What the dormer's lining runs up to: the main lining's slope on this side, or the roof itself with no lining.
    const slope = lined.find((q) => q.source !== "flat" && q.datum.line![0]![c] === inner);
    const start = !lined.length ? E + S * way * (inner - face) : slope ? slope.datum.z : flat!.z[0]!;
    if (ceiling < start - NOISE || (!lined.length && !(ceiling > start + NOISE)))
      return refuse(
        `has a dormer whose \`ceiling\` of ${fmtMessage(ceiling)} is ${lined.length ? "below the main one at that wall" : "no higher than the main roof at the wall's inner face"}, ${fmtMessage(lined.length ? start : Math.ceil(start))}`,
        d.ceilingSpan,
        "E_ROOF_CEILING",
      );
    if (flat && ceiling > flat.z[0]! + NOISE)
      return refuse(
        `has a dormer with a \`ceiling\` above the roof's \`flat\` collar at ${fmtMessage(flat.z[0]!)}`,
        d.ceilingSpan,
        "E_ROOF_CEILING",
      );
    const run = slope && reachOf(slope, c);
    const rise = run ? Math.abs((run.z1 - run.z0) / (run.c1 - run.c0)) : S;
    // From the main one's own height it is the higher one only where it rises faster (a main `slope` below its pitch).
    if (!lined.length || (slope && (ceiling > start + NOISE || s > rise + 1e-9))) {
      // Where the slope it runs up to ends: the collar, or the lining's ridge.
      const stop = run ? (way > 0 ? run.c1 : run.c0) : ridge;
      const meet = rise > s + 1e-9 ? inner + (way * (ceiling - start)) / (rise - s) : Number.NaN;
      const reachesIt = way * (stop - meet) > NOISE;
      if (!reachesIt && !flat)
        return refuse(
          s > rise + 1e-9
            ? "has a dormer whose lining rises faster than the main one, so the two never meet: lower the dormer's `pitch`, or give the roof a steeper `slope` or a `flat`"
            : "has a dormer whose lining does not meet the main one before its ridge: lower the dormer's `ceiling` or its `pitch`",
          d.ceilingSpan,
          "E_ROOF_CEILING",
        );
      end = reachesIt ? atDblDig(meet) : stop;
      const datum = { z: ceiling, line: [at(inner, from), at(inner, to)] as [Point, Point] };
      const patch = (p: number, q: number, z: readonly [number, number], level: boolean): void => {
        if (Math.abs(q - p) > NOISE && b1 - b0 > NOISE)
          surfaces.push(
            sheet(
              "ceiling",
              p,
              q,
              z,
              b0,
              b1,
              level ? { datum: { z: z[0] }, source: "flat" } : { datum, source: "inner-face" },
            ),
          );
      };
      if (reachesIt) patch(inner, end, [ceiling, atDblDig(slope ? mainAt(end) : lineAt(end))], false);
      else {
        // Under the collar: its own slope up to the collar's height, if it gets there before the main lining does.
        const f = flat!.z[0]!;
        const knee = atDblDig(inner + (way * (f - ceiling)) / s);
        patch(inner, knee, [ceiling, f], false);
        patch(knee, end, [f, f], true);
      }
    }
  } else if (lined.length) end = foot;
  const gone =
    end !== undefined && lined.length && b1 - b0 > NOISE
      ? {
          ring: sheet("ceiling", inner, end, [0, 0], b0, b1, { datum: { z: 0 }, source: "flat" }).ring,
          top: maxOf(
            reaches.flatMap((q) => {
              const [p0, p1] = [Math.max(q.c0, Math.min(inner, end!)), Math.min(q.c1, Math.max(inner, end!))];
              return p0 <= p1 ? [on(q, p0), on(q, p1)] : [];
            }),
          ),
        }
      : undefined;
  const cheek = (bb: number): RRoofDormer["cheeks"][number] => ({
    line: [at(face, bb), at(foot, bb)],
    dormer: [eaves, top],
    main: [E, top],
  });
  return {
    from,
    to,
    r: {
      surfaces,
      cheeks: [cheek(from), cheek(to)],
      valley: [at(foot, from), at(foot, to)],
      ...(gone ? { lining: gone } : {}),
    },
  };
}

/** `d` under a frame: `point` carries a point, `surface` a surface back into its canonical order. */
export function transformDormer(
  d: RRoofDormer,
  point: (p: Point) => Point,
  surface: (s: RRoofSurface) => RRoofSurface,
): RRoofDormer {
  const pair = ([p, q]: readonly [Point, Point]): [Point, Point] => [point(p), point(q)];
  // A mirror or a turn swaps the cheeks: the one at the lesser coordinate comes first again.
  const cheeks = d.cheeks.map((k) => ({ ...k, line: pair(k.line) })) as RRoofDormer["cheeks"];
  const [a, b] = cheeks.map((k) => k.line[0]) as [Point, Point];
  if (b.x < a.x || (b.x === a.x && b.y < a.y)) cheeks.reverse();
  return {
    surfaces: d.surfaces.map(surface),
    cheeks,
    valley: [cheeks[0].line[1], cheeks[1].line[1]],
    ...(d.lining
      ? {
          lining: {
            ...d.lining,
            ring: surface({ kind: "ceiling", ring: d.lining.ring, z: [0, 0, 0, 0], datum: { z: 0 }, source: "flat" })
              .ring,
          },
        }
      : {}),
  };
}
