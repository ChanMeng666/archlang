/**
 * `outdoor [id=] <kind> (at (x,y) size WxH | polygon (x,y) …) [label "…"] [rail <edges>] [steps …]`
 * — a ground surface OUTSIDE the building: lawn, planting, paving, deck, gravel, water,
 * driveway, patio, balcony, sand, soil.
 *
 * ## What it is, and what it deliberately is NOT
 *
 * It is a **drawn and measured area that is not a room**, and every one of those words is
 * load-bearing:
 *
 *  - **Not a room.** It never enters `describe().rooms`, `totals.floor_area_m2`, the
 *    drawn `schedule rooms` table, the door access graph, or Plan JSON's `rooms[]` (Plan
 *    JSON carries it in a key of its own, `outdoor[]`, RM3.1). A terrace is not
 *    floor area, and a summary that quietly added 40 m² of lawn to a dwelling's floor
 *    figure would be wrong in the one number every downstream consumer trusts. Its own
 *    area is reported separately, in `describe().outdoor[]` and `totals.outdoor_area_m2`,
 *    and never mixed in.
 *  - **Not a wall or an obstacle.** It obstructs nothing. It contributes nothing to the
 *    nav grid or to the circulation flood fill. It is floor to one clearance measure: a stair
 *    landing off every room stands on firm walkable ground as deep as that ground covers it
 *    (`groundDepth`, `src/lint/stair-facts.ts`, read by `W_STAIR_NO_LANDING` and the rules and
 *    passes that share its landing facts). What it also decides
 *    is whether a door to the outside leads anywhere (backlog 4.5): the kind says whether
 *    the ground can be walked on (`groundWalkable`, every kind but `water`), and a door whose
 *    outside lies on water with no walkable surface drawn over it (a `deck` bridge, paving
 *    stepping stones) is no way in or out, so its access edge joins nothing
 *    (`unwalkableGroundAt`, `src/analyze.ts`); and ground that walls, fences or water shut off from
 *    the street or path the storey draws ({@link groundRoute}) is no way in through a door onto it
 *    (`src/analyze/ground-walk.ts`, card RM1.3e). The garden itself is not walked: the nav grid
 *    models the inside of the building only.
 *  - **It IS part of the drawing.** It joins {@link ElementDef.bounds}, so a plan's page
 *    grows to contain the ground. On a `paper` plan the auto-fit scale is still chosen on
 *    the building alone (`chooseScaleDenominator` measures the outer wall faces,
 *    `src/sheet.ts`), and `W_DRAWING_OVERFLOW` reports when the ground then does not fit
 *    the sheet (`ResolvedSheet.drawingFits` says why the ground stays out of the fit). That
 *    is exactly what a `roof` already does, and the consequence is the same and is pinned
 *    by test: a plan with NO `paper` sizes every stroke from its own extent, so putting a
 *    garden round a house rescales the line weights. A site plan wants a `paper` declaration.
 *
 * ## Two spellings, one element
 *
 * `at (x,y) size WxH` for the rectangle most terraces are; `polygon (x,y) …` for the ring
 * most garden edges are, taken verbatim and implicitly closed. Never both — the parser
 * takes whichever word follows the kind, the `room` precedent exactly.
 *
 * **A derived position comes from the SHAPE, never from the bounding box.** The resolved
 * element carries `at`/`size` even on the polygon spelling (a great deal of shared code
 * indexes by box), but the area is the exact shoelace, the label point is
 * `polygonLabelPoint` — the pole of inaccessibility, which returns the centroid whenever
 * the centroid is legal — and containment is `pointInPolygon` — a derived position comes from the
 * shape, never its bounding box.
 *
 * ## Tint UNDER hatch
 *
 * A surface draws as TWO nodes on the `floor` pass: a flat tint polygon, then the
 * material hatch over it. The hatch patterns for ground materials paint no background
 * (see `src/hatches.ts`), so the tint shows through and one pattern serves every theme.
 * The alternative — a per-kind pattern background — would have needed a pattern set per
 * theme and a second copy of the palette. `balcony` takes no hatch at all: it is a
 * structural slab, not a ground surface, and reads as a plain tint with a railing.
 *
 * ## The railing
 *
 * `balcony` rails every edge that has no wall behind it, and the probe is one wall
 * thickness off the edge's own MIDPOINT — the shape, not the box (they coincide for a
 * rectangle, which is what `balcony` is restricted to, but stating the rule here is what
 * keeps it right when the polygon balcony that is deferred by name arrives). `rail
 * <edges>` overrides the derivation outright; on any other kind it is `E_OUTDOOR_RAIL`,
 * refused rather than ignored, the `E_DOOR_KIND_CLAUSE` precedent.
 *
 * ## The steps
 *
 * `steps down|up <side> …` leads outside steps off one side of a rectangle: `./outdoor-steps.ts`. They are
 * drawn past the surface, so `bounds()`, `measures()` and `drawCost()` add theirs; the area stays the surface's.
 */

import type { ExprPoint, OutdoorKind, OutdoorNode, Point, RailEdge, RailSide } from "../ast.js";
import { OUTDOOR_KINDS, RAIL_EDGES, RAIL_SIDES } from "../ast.js";
import { evaluateIn } from "../evaluator.js";
import type { ElementDef, ParseCtx, RenderCtx, ResolveCtx, TransformCtx } from "../registry.js";
import { failExpected, idAfterKind, missingClause, parseIdWithSpan, readClauses } from "../clause-order.js";
import { PLAIN_SHEET_TEXT } from "../sheet-text.js";
import type { SceneNode } from "../scene.js";
import { weightWidth } from "../scene.js";
import type { ROutdoor, RWall } from "../ir.js";
import { gridOfWalls } from "../ir/side-tables.js";
import type { Theme } from "../theme.js";
import { distPointToWallSegment, rectCorners, segmentsOfWall } from "../geometry.js";
import {
  effectiveVertices,
  polygonArea,
  polygonBounds,
  polygonLabelPoint,
  polygonSelfIntersects,
  rectRing,
} from "../geometry/polygon.js";
import { closest, standingWalls } from "../expr.js";
import { patternId } from "../hatches.js";
import { SIDE_NORMAL } from "../algebra/d4.js";
import { MAX_RAIL_POSTS, railRun } from "./glyph-lib.js";
import { resolveSteps, stepsClause, stepsDrawCost, stepsMeasures, stepsNodes, stepsRing } from "./outdoor-steps.js";
import { pushAll } from "../many.js";

/**
 * CAD layers. Three, not one, because a CAD user freezes by trade: planting is the
 * landscape architect's layer (`L-PLNT`), hard landscape is the site layer (`L-SITE`),
 * and a balcony is part of the building's floor plate (`A-FLOR-BALC`) rather than of the
 * site at all.
 *
 * Exported because `src/label-placement.ts` must skip them all, for the same reason it
 * skips `A-ROOF`: a ground surface is drawn on a pass the label-relocation post-pass
 * treats as an obstacle, and a lawn that encloses the whole building would otherwise bury
 * every room label in the plan and shove all of them at once. Ground is BELOW everything;
 * text sits on it perfectly well.
 */
export const PLANTING_LAYER = "L-PLNT";
export const SITE_LAYER = "L-SITE";
export const BALCONY_LAYER = "A-FLOR-BALC";

/** Every layer an `outdoor` surface may land on — the set `label-placement.ts` skips. */
export const OUTDOOR_LAYERS: readonly string[] = [PLANTING_LAYER, SITE_LAYER, BALCONY_LAYER];

/**
 * Where a surface's name and area are drawn: the pole of inaccessibility for a ring, the
 * centre for a rectangle — the SHAPE, never the bounding box, so a concave terrace's name
 * lands on the terrace.
 *
 * It has one caller inside {@link outdoor}`.render` and one in `scene-build.ts`, which
 * hands it to the label-relocation post-pass as that group's incumbent anchor. Those two
 * MUST agree: the pass shifts the text by `best − anchor`, so an anchor computed a second
 * way — even one that is merely equal today — is a second place for the two to drift
 * apart and move a label by the difference.
 */
export function outdoorLabelAnchor(o: ROutdoor): Point {
  return o.poly ? polygonLabelPoint(o.poly) : { x: o.at.x + o.size.w / 2, y: o.at.y + o.size.h / 2 };
}

/** The ring an `outdoor` label must stay inside — its own polygon, or its rectangle. */
export function outdoorRing(o: ROutdoor): Point[] {
  return o.poly ?? rectRing({ x: o.at.x, y: o.at.y, w: o.size.w, h: o.size.h });
}

/**
 * Per-kind data: which hatch material fills it, which theme tint sits under that, which CAD
 * layer it lands on, and whether a person can walk on it.
 *
 * One table, so nothing anywhere else switches on a kind. `material: null` means "no
 * hatch" — `balcony` only. `walkable: false` is `water` alone (backlog 4.5): a lawn, a planting
 * bed, gravel and every paved or decked surface can be stepped on. It is read ({@link groundWalkable})
 * by the access graph, for what a door opens onto, and by the stair landing measure, which also takes out a
 * planting bed and a lawn in the air (`softGround`, `src/lint/stair-facts.ts`); it draws nothing.
 */
interface GroundSpec {
  material: string | null;
  tint: "lawn" | "water" | "paving";
  layer: string;
  walkable: boolean;
  /**
   * It is what a street, a drive or a path is drawn with, so ground no route reaches may be closed
   * off from the street ({@link groundRoute}, card RM1.3e). A `patio` or a `deck` is a place to sit.
   */
  route: boolean;
  /**
   * The legend swatch shows the tint under its pattern: the swatch's frame takes it as its fill
   * ({@link groundTintUnder}, card RM8.7b). Only the two kinds card RM8.7 added: an older kind's
   * swatch has no tint under its pattern. The PDF draws every kind's pattern, on the plan over its
   * tint and in the swatch ({@link isGroundSurfacePattern}, card RM9.114 (2)).
   */
  keepsTint?: true;
}

const GROUND: Readonly<Record<OutdoorKind, GroundSpec>> = {
  lawn: { material: "grass", tint: "lawn", layer: PLANTING_LAYER, walkable: true, route: false },
  planting: { material: "planting", tint: "lawn", layer: PLANTING_LAYER, walkable: true, route: false },
  paving: { material: "paving", tint: "paving", layer: SITE_LAYER, walkable: true, route: true },
  deck: { material: "deck", tint: "paving", layer: SITE_LAYER, walkable: true, route: false },
  gravel: { material: "gravel", tint: "paving", layer: SITE_LAYER, walkable: true, route: true },
  water: { material: "water", tint: "water", layer: SITE_LAYER, walkable: false, route: false },
  driveway: { material: "tarmac", tint: "paving", layer: SITE_LAYER, walkable: true, route: true },
  // A patio IS paved — same surface, a different word for where it sits — so it shares
  // the pattern rather than getting a near-duplicate of it. One legend row covers both,
  // which is correct: the legend names materials, not places.
  patio: { material: "paving", tint: "paving", layer: SITE_LAYER, walkable: true, route: false },
  balcony: { material: null, tint: "paving", layer: BALCONY_LAYER, walkable: true, route: false },
  // Card RM8.7. Sand is a hard-landscape surface (a beach, a play area), so it sits on the site
  // layer; bare soil is a bed not yet planted, so it sits with the planting. Both take the warm
  // grey `paving` tint: bare earth is not the green of `lawn`. Both are walked on.
  sand: { material: "sand", tint: "paving", layer: SITE_LAYER, walkable: true, route: false, keepsTint: true },
  soil: { material: "soil", tint: "paving", layer: PLANTING_LAYER, walkable: true, route: false, keepsTint: true },
};

/** The hatch material a kind fills with, or null when it takes none. */
export function groundMaterial(kind: OutdoorKind): string | null {
  return GROUND[kind].material;
}

/**
 * The tint under the ground pattern `material` (card RM8.7b): a legend swatch's frame and a soil
 * band's outline take it as their fill. The PDF draws the pattern itself (card RM9.114 (2)) and shows
 * this tint bare, as a flat stand-in, only where its pattern reader declines a hatch (markup it
 * refuses, an id the Scene lacks, an ink pdfkit cannot write). Read off {@link GROUND}: `theme[tint]`,
 * the colour `render` paints under the pattern, of the kinds that fill with it, when every one of them keeps it
 * ({@link GroundSpec.keepsTint}); `undefined` when no kind fills with it, one does not keep it, or two
 * disagree on the tint. `render` paints that tint under every theme, so this holds under every theme.
 */
export function groundTintUnder(theme: Theme, material: string): string | undefined {
  let tint: GroundSpec["tint"] | undefined;
  for (const kind of OUTDOOR_KINDS) {
    const spec = GROUND[kind];
    if (spec.material !== material) continue;
    if (spec.keepsTint !== true || (tint !== undefined && tint !== spec.tint)) return undefined;
    tint = spec.tint;
  }
  return tint === undefined ? undefined : theme[tint];
}

/**
 * Is `node` an `outdoor` surface's own pattern on the plan? The built-in `render` always draws that
 * hatch over the surface's tint (see "Tint UNDER hatch" above), on the `floor` pass and the kind's
 * CAD layer, so the PDF draws it as the SVG's pattern over that tint, and where it cannot (an ink or
 * markup it cannot read) leaves its fill out and the tint shows, rather than covering it with a
 * flat poché base. Read off the node's shape, not its author: an
 * extension element that draws a ground material on a ground layer on the `floor` pass is taken for
 * one too, so it must paint its own tint under it. A legend swatch is not one (the `annotations`
 * pass), nor a room's `floor paving` (no ground CAD layer).
 */
export function isGroundSurfacePattern(node: SceneNode): boolean {
  const { prim } = node;
  if (node.layer !== "floor" || prim.t !== "hatch") return false;
  return OUTDOOR_KINDS.some((k) => GROUND[k].material === prim.material && GROUND[k].layer === node.layerName);
}

/** Can a person walk on this kind of ground? Only `water` says no (backlog 4.5). */
export function groundWalkable(kind: OutdoorKind): boolean {
  return GROUND[kind].walkable;
}

/** Is this kind what a street, a drive or a path is drawn with: `paving`, `driveway` or `gravel`
 *  (card RM1.3e, ruling RM-D438)? No kind is named a street, so the material says it. */
export function groundRoute(kind: OutdoorKind): boolean {
  return GROUND[kind].route;
}

/**
 * A ground surface's own area in mm²: the exact shoelace of its ring, or `w x h` for a rectangle, never
 * its bounding box. `describe().outdoor[].area_m2` and the `schedule outdoor` rows both read it, so the
 * table and the JSON quote one figure.
 */
export const outdoorAreaMm2 = (o: ROutdoor): number => (o.poly ? polygonArea(o.poly) : o.size.w * o.size.h);

/**
 * The distinct ground materials a set of surfaces uses, in first-appearance order.
 *
 * `scene-build.ts` feeds this to `hatchesUsed`, which is what puts a ground pattern in
 * the SVG `<defs>` and a row in the legend. Without it every ground fill would be a
 * DANGLING `url(#…)` — the reference present, the pattern never emitted — and the surface
 * would render as nothing at all in every viewer.
 */
export function groundMaterialsUsed(outdoors: readonly ROutdoor[]): string[] {
  const out: string[] = [];
  for (const o of outdoors) {
    const m = GROUND[o.surface].material;
    if (m !== null && !out.includes(m)) out.push(m);
  }
  return out;
}

/** The MIDPOINT of one rectangle edge — the probe origin. Derived from the four corners,
 *  so the same expression serves a polygon balcony the day one is allowed. */
function edgeMidpoint(at: Point, size: { w: number; h: number }, side: RailSide): Point {
  const cx = at.x + size.w / 2;
  const cy = at.y + size.h / 2;
  switch (side) {
    case "top":
      return { x: cx, y: at.y };
    case "bottom":
      return { x: cx, y: at.y + size.h };
    case "left":
      return { x: at.x, y: cy };
    case "right":
      return { x: at.x + size.w, y: cy };
  }
}

/**
 * Which edges of a balcony carry a railing, DERIVED: every edge with no wall along it.
 *
 * The question is asked at the edge's own MIDPOINT — the shape, never the bounding box —
 * and it is asked as *proximity*, not as an outward probe: an edge is against a wall when
 * its midpoint lies within half that wall's thickness of the wall's centreline, i.e. when
 * the edge is inside the wall band. A balcony hung off a facade has one such edge and
 * three in the air; a free-standing one has four in the air.
 *
 * ## Why proximity and not an outward probe
 *
 * The first implementation pushed the midpoint one full wall thickness along the edge's
 * outward normal and asked whether the probe point was covered. That is wrong twice over,
 * and the test caught it immediately: a wall band reaches only HALF a thickness either
 * side of its centreline, so a full-thickness probe always lands past the far face and
 * every edge reads as free — and the answer also depended on whether the author had
 * written the balcony against the wall's centreline or against its outer face, two
 * spellings of the same building.
 *
 * Proximity has neither problem. It is orientation-free (no normal, so no sign to get
 * wrong), it accepts both authoring conventions — a balcony drawn to the centreline is at
 * distance 0, one drawn to the outer face is at exactly `t/2` — and it says the thing the
 * rule actually means: *is there a wall along this edge?*
 *
 * A millimetre of slack keeps the outer face, which lands exactly on the boundary, from being
 * decided by a floating-point comparison. An edge that a straight wall runs ALONG (parallel to it,
 * with the foot of the midpoint on the wall's length) gets more: half a `grid` step, what rounding
 * can move the balcony by, and never more than the wall's own half thickness, so an edge drawn clear
 * of a wall on a coarse grid is not read as against it (RM9.138, RM-D438). An edge that meets the
 * wall square on, or whose middle is past the wall's end, has open air along it and gets none.
 */
function deriveRail(
  at: Point,
  size: { w: number; h: number },
  walls: readonly RWall[],
  grid: number | undefined,
): RailSide[] {
  const step = (grid ?? 0) / 2;
  const segs = walls.flatMap((w) => segmentsOfWall(w).map((s) => ({ s, t: w.thickness })));
  const out: RailSide[] = [];
  for (const side of RAIL_SIDES) {
    const m = edgeMidpoint(at, size, side);
    const against = segs.some(
      ({ s, t }) =>
        distPointToWallSegment(m, s) <= t / 2 + (runsAlong(s, side, m) ? Math.max(1, Math.min(step, t / 2)) : 1),
    );
    if (!against) out.push(side);
  }
  return out;
}

/** Does the straight wall run `s` lie along the balcony edge `side`: parallel to it, the edge's middle `m` abreast of it? */
function runsAlong(s: { a: Point; b: Point; arc?: unknown }, side: RailSide, m: Point): boolean {
  if (s.arc) return false;
  const [u, v] = side === "top" || side === "bottom" ? (["x", "y"] as const) : (["y", "x"] as const);
  const run = Math.abs(s.b[u] - s.a[u]);
  // A wall turned to the edge's direction may miss it by a rounding of the last digits.
  if (Math.abs(s.b[v] - s.a[v]) > run * 1e-6) return false;
  return m[u] >= Math.min(s.a[u], s.b[u]) && m[u] <= Math.max(s.a[u], s.b[u]);
}

/** Expand an authored `rail` word list to the concrete side set it means (a `void`'s too). */
export function railSides(words: readonly RailEdge[]): RailSide[] {
  if (words.includes("none")) return [];
  if (words.includes("all")) return [...RAIL_SIDES];
  // Canonical order, not source order, so `rail right top` and `rail top right` produce
  // one drawing and one `describe()` row.
  return RAIL_SIDES.filter((s) => (words as readonly string[]).includes(s));
}

export const outdoor: ElementDef = {
  kind: "outdoor",
  keyword: "outdoor",
  // `set` applies no bare word to this kind: its resolver reads nothing from `ctx.defaults`.
  setWords: {},

  parse(ctx: ParseCtx): OutdoorNode {
    const kw = ctx.eatKeyword("outdoor");
    const lead = parseIdWithSpan(ctx);
    const kindTok = ctx.eatIdent();
    if (!(OUTDOOR_KINDS as readonly string[]).includes(kindTok.value)) {
      const hint = closest(kindTok.value, [...OUTDOOR_KINDS]);
      failExpected(
        ctx,
        `Unknown outdoor kind "${kindTok.value}"${hint ? ` — did you mean "${hint}"?` : ""} ` +
          `(available: ${OUTDOOR_KINDS.join(", ")})`,
        OUTDOOR_KINDS,
        { t: kindTok },
      );
    }
    const surface = kindTok.value as OutdoorKind;
    // An `id=` may follow the kind word too (`outdoor deck id=d1 …`).
    const id = idAfterKind(ctx, "outdoor", lead.id, lead.idSpan);

    const node: OutdoorNode = { kind: "outdoor", id, surface, line: kw.line };
    // The word after the kind picks the spelling, exactly as it does after `room`.
    const sized = !ctx.isKeyword("polygon");
    if (!sized) {
      ctx.eatKeyword("polygon");
      const polygon: ExprPoint[] = [];
      while (ctx.isType("lparen")) polygon.push(ctx.parsePoint());
      if (polygon.length < 3) {
        ctx.fail("An `outdoor … polygon` needs at least 3 points — `polygon (x,y) (x,y) (x,y) …`", ctx.peek());
      }
      node.polygon = polygon;
    } else {
      ctx.eatKeyword("at");
      node.at = ctx.parsePoint();
    }

    // The clauses after the placement, in any order, each once (`src/clause-order.ts`), laid
    // out after in the old order (`size`, `label`, `rail`, `steps`), so a surface written in that order
    // keeps its tree.
    let size: OutdoorNode["size"];
    const label: Pick<OutdoorNode, "label"> = {};
    const rail: Pick<OutdoorNode, "rail" | "railSpan"> = {};
    const steps: Pick<OutdoorNode, "steps"> = {};
    readClauses(ctx, "outdoor", [
      ...(sized
        ? [
            {
              word: "size",
              rank: 1,
              required: true,
              read(keep: boolean) {
                ctx.next();
                const v = ctx.parseDimensions();
                if (keep) size = v;
              },
            },
          ]
        : []),
      {
        word: "label",
        rank: 2,
        read(keep) {
          ctx.next();
          const v = ctx.parseStringExpr();
          if (keep) label.label = v;
        },
      },
      {
        word: "rail",
        rank: 3,
        read(keep) {
          const railKw = ctx.next();
          const words: RailEdge[] = [];
          // Repeatable and comma-separated alike: `rail top left`, `rail top, left`. Both
          // spellings read naturally and neither is ambiguous, so refusing one would be a
          // rule with no reader behind it.
          for (;;) {
            const t = ctx.peek();
            if (t.type !== "ident" || !(RAIL_EDGES as readonly string[]).includes(t.value)) break;
            ctx.next();
            words.push(t.value as RailEdge);
            if (ctx.isType("comma")) ctx.next();
          }
          if (words.length === 0) {
            const msg = `A \`rail\` clause needs at least one edge (${RAIL_EDGES.join("|")})`;
            if (ctx.peek().line !== railKw.line) ctx.failAt(msg, { start: railKw.start, end: railKw.end });
            failExpected(ctx, msg, RAIL_EDGES);
          }
          if (!keep) return;
          rail.rail = words;
          rail.railSpan = { start: railKw.start, end: ctx.peek(-1).end };
        },
      },
      stepsClause(ctx, 4, (s) => {
        steps.steps = s;
      }),
    ]);
    if (sized) {
      if (size === undefined) missingClause(ctx, { what: "outdoor", id, start: kw.start }, "size", "size <W>x<H>");
      node.size = size;
    }
    Object.assign(node, label, rail, steps);
    return node;
  },

  idPrefix: (node) => (node as OutdoorNode).surface,

  resolve(node, ctx: ResolveCtx): ROutdoor {
    const n = node as OutdoorNode;
    const id = ctx.id;
    const label = n.label !== undefined ? ctx.evalStr(n.label) : undefined;

    const base = (extra: Partial<ROutdoor>): ROutdoor => ({
      kind: "outdoor",
      id,
      surface: n.surface,
      at: { x: 0, y: 0 },
      size: { w: 0, h: 0 },
      ...(label !== undefined ? { label } : {}),
      span: n.span,
      ...extra,
    });

    // `rail` is balcony-only and rectangle-only, and it REFUSES rather than being
    // ignored: a clause with no meaning for the kind it was written on is an error, not a
    // silently dropped word (the `E_DOOR_KIND_CLAUSE` rule, one element over).
    if (n.rail && n.surface !== "balcony") {
      ctx.diag({
        severity: "error",
        message:
          `Outdoor surface "${id}" is a \`${n.surface}\`, which has no railing — \`rail\` applies to ` +
          `\`balcony\` only. Delete the clause, or make this an \`outdoor balcony\`.`,
        code: "E_OUTDOOR_RAIL",
        span: n.railSpan ?? n.span,
      });
    }

    // Refused on a surface that cannot carry them, whatever else is wrong with it.
    const steps = resolveSteps(n, id, ctx);

    if (n.polygon) {
      const ring = n.polygon.map((p) => ctx.snapPt(ctx.evalPt(p)));
      const effective = effectiveVertices(ring);
      if (effective.length < 3) {
        ctx.diag({
          severity: "error",
          message:
            `Outdoor surface "${id}" is a degenerate ring — ${effective.length} effective vertices after ` +
            `removing duplicate and collinear points (3 are needed)`,
          code: "E_OUTDOOR_POLY_DEGENERATE",
          span: n.span,
        });
        return base({});
      }
      if (polygonSelfIntersects(effective)) {
        ctx.diag({
          severity: "error",
          message: `Outdoor surface "${id}" has a self-intersecting ring — its edges cross, so it encloses no single area`,
          code: "E_OUTDOOR_POLY_SELF_INTERSECT",
          span: n.span,
        });
        return base({});
      }
      // A balcony is rectangle-only in v1 (the rail derivation and the frame transform are
      // both written on four named edges), so the ring spelling is refused rather than
      // silently railed wrong.
      if (n.surface === "balcony") {
        ctx.diag({
          severity: "error",
          message:
            `Outdoor surface "${id}" is a \`balcony\`, which is rectangle-only — a railing is derived per ` +
            `EDGE (top/bottom/left/right) and a ring has no such edges. Use \`at (x,y) size WxH\`.`,
          code: "E_OUTDOOR_POLY_DEGENERATE",
          span: n.span,
        });
        return base({});
      }
      const b = polygonBounds(ring);
      return base({ at: { x: b.x, y: b.y }, size: { w: b.w, h: b.h }, poly: ring });
    }

    const at = ctx.snapPt(ctx.evalPt(n.at!));
    const size = { w: ctx.snap(evaluateIn(ctx, n.size!.w)), h: ctx.snap(evaluateIn(ctx, n.size!.h)) };
    if (size.w <= 0 || size.h <= 0) {
      ctx.diag({
        severity: "error",
        message: `Outdoor surface "${id}" must have a positive size`,
        code: "E_OUTDOOR_SIZE",
        span: n.span,
      });
      return base({ at, size });
    }

    if (n.surface !== "balcony") return base({ at, size, ...(steps ? { steps } : {}) });

    // Rail: the authored clause wins outright; otherwise derive from the walls. An
    // authored `rail none` is a real answer (an in-ground terrace, a Juliet slab drawn
    // without its balustrade), so the empty list is a value and not a fall-through.
    if (n.rail) {
      const words = n.rail;
      const bad = words.filter((w) => !(RAIL_EDGES as readonly string[]).includes(w));
      if (bad.length > 0) {
        ctx.diag({
          severity: "error",
          message: `Outdoor surface "${id}" names unknown rail edge(s) ${bad.map((w) => `"${w}"`).join(", ")} (available: ${RAIL_EDGES.join(", ")})`,
          code: "E_OUTDOOR_RAIL",
          span: n.railSpan ?? n.span,
        });
      }
      return base({ at, size, rail: railSides(words) });
    }
    return base({ at, size, rail: deriveRail(at, size, standingWalls(ctx.walls), ctx.grid), railDerived: true });
  },

  /**
   * In a group that derives its walls (`walls from rooms`), an `outdoor` resolves before the
   * walls (it is a hole cover the derivation reads), so a balcony's DERIVED rail is taken
   * again here, against the final wall set: exactly the rail it would have read resolving
   * after every wall. An authored rail is the author's and is left alone.
   */
  rewall(resolved, walls): void {
    const o = resolved as ROutdoor;
    if (o.railDerived && o.rail) o.rail = deriveRail(o.at, o.size, standingWalls(walls), gridOfWalls.get(walls));
  },

  bounds(resolved): Point[] {
    const o = resolved as ROutdoor;
    if (o.poly) return o.poly.map((p) => ({ ...p }));
    if (o.size.w <= 0 || o.size.h <= 0) return [];
    return [...rectCorners(o.at.x, o.at.y, o.size.w, o.size.h), ...stepsRing(o)];
  },

  /** The steps' lengths: a surface's own are the differences of its corners. */
  measures(resolved): number[] {
    return stepsMeasures(resolved as ROutdoor);
  },

  /** At most five primitives (tint, hatch, edge, name, area) and, per railed side, its two
   *  rails and at most `MAX_RAIL_POSTS + 1` post ticks (`railNodes`), and its steps, for the drawing budget. */
  drawCost(resolved): number {
    const o = resolved as ROutdoor;
    return 5 + (2 + MAX_RAIL_POSTS + 1) * (o.rail?.length ?? 0) + stepsDrawCost(o);
  },

  render(resolved, ctx: RenderCtx): SceneNode[] {
    const o = resolved as ROutdoor;
    const { theme, sizes } = ctx;
    const spec = GROUND[o.surface];
    const ring = o.poly ?? (o.size.w > 0 && o.size.h > 0 ? rectCorners(o.at.x, o.at.y, o.size.w, o.size.h) : null);
    if (!ring) return [];

    const nodes: SceneNode[] = [];
    const on = (n: Omit<SceneNode, "layer" | "layerName">): SceneNode => ({
      layer: "floor",
      layerName: spec.layer,
      ...n,
    });

    // 1. The flat tint. Under everything, including the hatch drawn over it.
    nodes.push(on({ prim: { t: "polygon", pts: ring.map((p) => ({ ...p })) }, paint: { fill: theme[spec.tint] } }));

    // 2. The material hatch, over the tint (ground patterns paint no background of their
    //    own — see `src/hatches.ts`). Emitted as the same `hatch` primitive the wall poché
    //    uses, so all four backends draw it from code that already exists: the SVG one
    //    references the `<pattern>`, the DXF one emits a real HATCH entity.
    if (spec.material !== null) {
      nodes.push(
        on({
          prim: {
            t: "hatch",
            region: [ring.map((p) => ({ ...p }))],
            material: spec.material,
            scale: 1,
            angle: 0,
          },
          // The `hatch` primitive does NOT paint itself from `prim.material`: the
          // pattern REFERENCE lives in the paint, exactly as `wall-lowering.ts` sets it,
          // and the SVG serializer only writes out what the paint says. A node that
          // named the material and left `fill: "none"` renders a completely invisible
          // surface with a perfectly valid pattern sitting unused in the defs.
          paint: { fill: `url(#${patternId(spec.material)})`, fillRule: "nonzero" },
        }),
      );
    }

    // 3. The edge. Thin and muted: a ground boundary is site information and must not
    //    compete with the wall lines.
    nodes.push(
      on({
        prim: { t: "polygon", pts: ring.map((p) => ({ ...p })) },
        lineWeight: "extraThin",
        paint: { fill: "none", stroke: theme.outdoorStroke, width: weightWidth("extraThin", sizes) },
      }),
    );

    // 4. The railing, on the derived or authored edges.
    for (const side of o.rail ?? []) pushAll(nodes, railNodes(o, side, ctx, spec.layer));

    // 4b. The steps, past the surface's own edge.
    pushAll(nodes, stepsNodes(o, ctx, spec.layer));

    // 5. Label + area, at {@link outdoorLabelAnchor} — the SHAPE, never the bounding box.
    //    Both on the `labels` pass, and `scene-build.ts` registers a label
    //    GROUP for a labelled surface, so this pair really is moved off a fixture, a door
    //    swing or a `dims auto` number drawn over the ground, exactly as a room's is. The
    //    anchor above is the group's candidate zero, which is why it has one owner.
    const c = outdoorLabelAnchor(o);
    // The rectangle keeps its own `(w/1000)*(h/1000)` and the ring its own shoelace, for
    // exactly the reason `room` does: an `area/1e6` rewrite differs by an ulp, and an ulp
    // at a `.x5` boundary flips `toFixed(1)`.
    const areaM2 = o.poly
      ? (polygonArea(o.poly) / 1_000_000).toFixed(1)
      : ((o.size.w / 1000) * (o.size.h / 1000)).toFixed(1);
    if (o.label !== undefined) {
      nodes.push({
        layer: "labels",
        layerName: spec.layer,
        prim: {
          t: "text",
          at: { x: c.x, y: c.y - sizes.furnFont * 0.2 },
          value: o.label,
          size: sizes.furnFont,
          anchor: "middle",
          baseline: "central",
          weight: 600,
        },
        paint: { fill: theme.outdoorStroke },
      });
      // The area rides WITH the label and only with it. An unlabelled lawn is background,
      // and stamping a number on every patch of ground would bury a small site plan in
      // figures nobody asked for — whereas a room, which is always the subject of its own
      // drawing, always shows one.
      nodes.push({
        layer: "labels",
        layerName: spec.layer,
        prim: {
          t: "text",
          at: { x: c.x, y: c.y + sizes.furnFont * 0.9 },
          value: `${(ctx.text ?? PLAIN_SHEET_TEXT).num(areaM2)} m²`,
          size: sizes.furnFont * 0.85,
          anchor: "middle",
          baseline: "central",
        },
        paint: { fill: theme.outdoorStroke },
      });
    }
    return nodes;
  },
  /** The frame's action on a ground surface (`frame.ts`'s `transformElement` calls this). */
  transform(resolved, t: TransformCtx): ROutdoor {
    // A ground surface is a rectangle-plus-optional-ring, exactly like a polygon `room`:
    // the box re-corners and swaps extents, the ring rides through vertex by vertex, and
    // an integer isometry preserves the area exactly. `outdoor` and `fence` ARE allowed
    // inside a component — a placed wing may legitimately carry its own terrace and its
    // own boundary — which is why these two arms exist rather than a parse refusal.
    const el = resolved as ROutdoor;
    const { id } = t;
    const r = t.rect(el.at, el.size);
    const out: ROutdoor = { ...el, id, at: r.at, size: r.size };
    if (el.poly) out.poly = el.poly.map((p) => t.point(p));
    // A rail EDGE is a handed rule: `top` names the smaller-y side of the PAGE, and a
    // frame turns the page. So the four names are carried across by their outward
    // NORMALS through the frame's linear part — the same treatment a fixture's
    // quarter-turn and a door's swing get, and the reason `transformElement` exists at
    // all rather than pre-rotating the resolver's inputs. A reflection is covered for
    // free: the matrix already carries it, so no `det < 0` branch is needed here.
    if (el.rail) out.rail = el.rail.map((s) => t.side(s));
    if (el.steps) out.steps = { ...el.steps, side: t.side(el.steps.side) };
    return out;
  },
};

/**
 * A railing on one side of the balcony: {@link railRun}, the balustrade just INSIDE the slab
 * edge, which is where a railing is built.
 */
function railNodes(o: ROutdoor, side: RailSide, ctx: RenderCtx, layer: string): SceneNode[] {
  const { theme, sizes } = ctx;
  const [a, b] = edgeEndpoints(o.at, o.size, side);
  const n = SIDE_NORMAL[side];
  const depth = railDepth(o, side, sizes.thin);
  // Where the next side round a corner is railed too, the inner rail stops on THAT rail's line
  // rather than running on to the slab edge, so two railed sides meet in a clean corner instead
  // of crossing in a small square. (Its own `depth` is the neighbour's offset: the corner is
  // where the two inner lines intersect.)
  const [before, after] = RAIL_NEIGHBOURS[side];
  const rails = o.rail ?? [];
  const from = rails.includes(before) ? railDepth(o, before, sizes.thin) : 0;
  const to = rails.includes(after) ? railDepth(o, after, sizes.thin) : 0;
  const width = weightWidth("extraThin", sizes);
  const line = (p: [Point, Point]): SceneNode => ({
    layer: "furniture",
    layerName: layer,
    prim: { t: "line", a: p[0], b: p[1] },
    lineWeight: "extraThin",
    paint: { fill: "none", stroke: theme.outdoorStroke, width },
  });
  return railRun(a, b, n, depth, from, to, line);
}

/** How far inside the slab edge a side's inner rail runs: an eighth of the side, at most six pens. */
function railDepth(o: ROutdoor, side: RailSide, thin: number): number {
  const len = side === "top" || side === "bottom" ? o.size.w : o.size.h;
  return Math.min(len / 8, thin * 6);
}

/**
 * The sides a rail meets at its START and its END corner, in {@link edgeEndpoints}'s page order
 * (a horizontal side runs left to right, a vertical one top to bottom).
 */
const RAIL_NEIGHBOURS: Readonly<Record<RailSide, readonly [RailSide, RailSide]>> = {
  top: ["left", "right"],
  bottom: ["left", "right"],
  left: ["top", "bottom"],
  right: ["top", "bottom"],
};

/** The two endpoints of one rectangle edge, in page order (smaller coordinate first). */
function edgeEndpoints(at: Point, size: { w: number; h: number }, side: RailSide): [Point, Point] {
  const x0 = at.x;
  const y0 = at.y;
  const x1 = at.x + size.w;
  const y1 = at.y + size.h;
  switch (side) {
    case "top":
      return [
        { x: x0, y: y0 },
        { x: x1, y: y0 },
      ];
    case "bottom":
      return [
        { x: x0, y: y1 },
        { x: x1, y: y1 },
      ];
    case "left":
      return [
        { x: x0, y: y0 },
        { x: x0, y: y1 },
      ];
    case "right":
      return [
        { x: x1, y: y0 },
        { x: x1, y: y1 },
      ];
  }
}
