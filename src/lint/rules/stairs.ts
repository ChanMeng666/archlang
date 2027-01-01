/**
 * Stair safety (plan-soundness PS2.11e, the stair bullets, and PS2.34): a door swinging over a
 * flight or its landing, a flight with no landing at its foot or head, a doorway onto a flight's
 * side, a void where a flight arrives, a flight too short to climb its storey, and (issue #364)
 * furniture standing on a flight or its landing.
 *
 * Every rule reads facts the plan states: the stair's footprint (`at`, `size`), its flight width
 * (`width`, else the footprint's cross extent) and its `dir`, which fix the flight's axis and the
 * end it is entered from (`tailEdge`, `src/vertical.ts`); the same id on the storey below
 * ({@link import("../context.js").BuildingContext.shaftNeighbours}); door swings (`doorLeaves`, the
 * quarter-disc of each leaf the renderer draws); wall bodies; `void` footprints; and the storey height,
 * read only where the plan authors one (`describe().heights`).
 *
 * **Which end is which.** On a storey where a flight is `dir up` it is entered at its FOOT; where
 * it is `dir down`, at its HEAD (the floor you step off onto from the flight below). A storey
 * whose run continues upward from a flight arriving from below (`townhouse`'s middle storey) owes
 * both: the foot it is boarded at and the head the flight below arrives at, read off that run's
 * own tail as `arrivalRuns` reads it.
 *
 * **The landing** is the square beyond an end as wide as the flight and as deep as it is wide:
 * Approved Document K (2013) 1.20, "At the top and bottom of every flight, provide landings the
 * width and length at least as great as the smallest width of the flight" [V]; 1.21b, kept clear
 * of permanent obstructions [V]. In a building other than a dwelling it is at least 1200 mm long
 * (1.23a) [V]. The flight band is centred in the footprint (`stairGlyph`).
 *
 * **A block stair** (flights and landings, issue #362) is read piece by piece, never as its
 * bounding box, whose notch is floor. Its foot is the first flight's and its head the last's, and
 * its other pieces stand in those landings as they stand in the walking grid. The run is the sum of
 * the flights against a {@link minimumRun} that takes one going off per landing, so a stair too
 * short is reported once, for the whole stair, and so is a sum that passes on flights that cannot
 * hold the goings whole ({@link flightsShort}). The head a flight from below arrives at is the head
 * of the lower stop's last flight, read on that flight's footprint.
 *
 * **A landing between its flights** is read leg by leg (`turnLegs`, `../stair-facts.ts`): along the flight that
 * reaches it and along the flight that leaves it, each as far as the landing runs. The length of the
 * walking line is no measure: it passes a half-turn landing 2200 × 500 at 1700 mm, with 500 mm to
 * step off onto. `E_STAIR_PIECES` asks each flight to meet its landing whole, so at a corner, where
 * the legs lie on two axes, each is at least `width` already; what can cut one short there is a wall,
 * or the longer landing of a building other than a dwelling. In line and at a half-turn both legs lie
 * on one axis, and nothing else holds the length.
 *
 * The rise of a block spreads over its flights, its landings level ({@link lowParts}): over their run, or,
 * for furniture or where a flight writes its `risers`, over the risers each one climbs.
 *
 * That head is read only between stops of one stair. Where a block stair's stops do not match, the
 * mismatch is the report (`W_SHAFT_FOOTPRINT_MISMATCH`), and a head measured against pieces it does
 * not end in would only say what is not so. Each stop is then read as what it says: one that comes
 * down is a stairwell by its own `dir`; one that rises stands as any stair rising from its floor,
 * a block whole and a straight flight by its low end, because nothing arriving was read to make it
 * a stairwell.
 *
 * Each rule files the `block-stair` coverage skip where its own reading is only part of the answer:
 * a head from below was not read ({@link StairFacts.headUnread}), or a caller's ruleset leaves more
 * riser counts to try than are tried ({@link MAX_RISER_TRIES}). A rule with nothing to compare files
 * nothing.
 */

import { an } from "../../article.js";
import type { Point } from "../../ast.js";
import { onFootprint } from "../../analyze/storey-walk.js";
import { oppositeSide, type Side } from "../../algebra/d4.js";
import { actOnSide } from "../../algebra/d4-letters.js";
import { det } from "../../algebra/d4-ops.js";
import type { Diagnostic } from "../../diagnostics.js";
import { MAX_FLIGHT_RISERS, runFrame, TREAD_GOING_MM, treadCount } from "../../elements/vertical-glyphs.js";
import { cutPlaneLayer } from "../../fixtures-catalog-facts.js";
import { edgesOf, pairReads, sideCover, slabBreaks, type SlabEdge } from "../../geometry/slab-intervals.js";
import { doorLeaves, type DoorSwing, hasClosingSegment } from "../../geometry.js";
import { sectorIntersectsRect } from "../../geometry/swing-overlap.js";
import { rectRing, VERTEX_EPS } from "../../geometry/polygon.js";
import { clippedFootprintBounds } from "../../furniture-relation.js";
import { type BBox, rectOverlapAmounts, rectsOverlap } from "../../geometry/rect.js";
import { MAX_STEP_RISERS } from "../../elements/outdoor-steps.js";
import { overlapsArea } from "../../elements/stair.js";
import { echoName } from "../../element-name.js";
import type { RDoor, REscalator, ROpening, ROutdoor, RStair } from "../../ir.js";
import { risersBelow } from "../../stair-rise.js";
import { stepsHeight } from "../../steps-height.js";
import {
  boardedFlight,
  flightEnd,
  flightsOf,
  isBlockStair,
  piecesOf,
  type RBlockStair,
  type RVertical,
  runAxis,
  tailEdge,
  verticalRect,
} from "../../vertical.js";
import { escalatorTravel, roomOfVertical } from "../../vertical-links.js";
import { flightRun } from "../../vertical-reach.js";
import { writesRisers } from "../run-standing.js";
import { barriersOf } from "../../wall-band.js";
import { openingClauseOf, wallRef } from "../../wall-ref.js";
import { judgesAsDwelling, type LintContext, type LintRule } from "../context.js";
import { openingName, wallPhrase, withStorey } from "../element-phrases.js";
import { deficitMm, mm, pasted } from "../measure.js";
import { climbRise, climbsTo } from "../shaft-neighbours.js";
import { endsHere } from "../shaft-climbs.js";
import { surfaceNames } from "./outdoor.js";
import { cite } from "../rule-ref.js";
import { fmt0, fmt2, MODEL_RANGE_MM } from "../../num-format.js";
import {
  beyond,
  climbLength,
  drawnRisers,
  drawnTreads,
  flightsShort,
  type Landing,
  landingDepth,
  landingGoings,
  landingRisers,
  MAX_RISER_TRIES,
  MAX_STAIR_WORK,
  minimumRun,
  ownLandingClear,
  pastEdge,
  rectOf,
  runLength,
  type StairFacts,
  type StairLimits,
  stairLimitsValid,
  type StoreyStairs,
  storeyStairs,
  type TightFlight,
  steepFlights,
  tightFlights,
  winderRisers,
} from "../stair-facts.js";
import { maxOf } from "../../many.js";
import {
  answersOf,
  hasLandingDoor,
  type PieceAt,
  type PieceMove,
  redrawReader,
  stairsOf,
  type VoidMove,
} from "../stair-redraw.js";
import { pieceName } from "../../element-name.js";

/** The clear depth a door's swing must leave at the foot of a flight in a dwelling: Approved
 *  Document K (2013) 1.24 and Diagram 1.8, "at least 400mm" across the flight's width [V]. */
export const FOOT_DOOR_CLEAR_MM = 400;

/** A rectangle shrunk by `by` on every side: a touch is not an overlap. */
const inset = (r: BBox, by: number): BBox => ({ x: r.x + by, y: r.y + by, w: r.w - 2 * by, h: r.h - 2 * by });

/** The clear headroom over a flight and its landings: Approved Document K (2013) 1.11 and
 *  Diagram 1.3, "at least 2m" [V]. What a person walking beside a rising flight passes under. */
export const STAIR_HEADROOM_MM = 2000;

/** How a message names a stair: by the room it stands in, else where it stands; the storey on a
 *  plan of several. Never its id (the id is in the hint). */
export function stairName(v: RStair, ctx: LintContext): string {
  const roomId = roomOfVertical(v, ctx.rooms, barriersOf(ctx.ir));
  const room = roomId === null ? undefined : ctx.rooms.find((r) => r.id === roomId);
  const f = boardedFlight(v);
  const where = room ? `in ${ctx.nameOf(room)}` : ctx.placeAt({ x: f.at.x + f.size.w / 2, y: f.at.y + f.size.h / 2 });
  return `the stair ${withStorey(where, ctx)}`;
}

/** How a HINT names a door or opening an author can edit: its id when written (`` `d1` ``), the
 *  `open between` clause that derived it, else the phrase its message uses. */
export function connectorRef(ctx: LintContext, c: RDoor | ROpening): string {
  const clause = openingClauseOf(c);
  if (clause !== undefined) return clause;
  if (c.kind === "door" && c._idAuthored !== true) return openingName(ctx, c);
  return `\`${c.id}\``;
}

/** How far up `v` climbs from this storey, mm ({@link climbRise}). */
const riseOf = (v: RStair, ctx: LintContext): number => climbRise(v, ctx.ir, ctx.building.shaftNeighbours?.get(v.id));

/** The storey's stairs that climb from it: each drawn `dir up`, but not one that ends here ({@link endsHere}),
 *  whose climb no storey draws (`W_STAIR_DIR_MISMATCH` reports it). */
const climbing = (ctx: LintContext): RStair[] =>
  ctx.verticals.filter(
    (v): v is RStair => v.kind === "stair" && v.dir === "up" && !endsHere(v, ctx.building.shaftNeighbours?.get(v.id)),
  );

/** What a climb of `rise` goes up, as a message says it: the storey, or the way past the storeys it skips. */
function climbWords(v: RStair, ctx: LintContext, rise: number): string {
  const to = climbsTo(v, ctx.building.shaftNeighbours?.get(v.id));
  return to?.skips ? `${mm(rise)} mm from level ${ctx.ir.level} to level ${to.level}` : `${mm(rise)} mm storey`;
}

/** The hint of a climb that passes storeys which do not draw the stair: it may only be missing there. */
function skipHint(v: RStair, ctx: LintContext): string[] {
  const skips = climbsTo(v, ctx.building.shaftNeighbours?.get(v.id))?.skips;
  if (!skips) return [];
  const one = skips.first === skips.last;
  return [
    `\`${v.id}\` is not drawn on level${one ? ` ${skips.first}` : `s ${skips.first} to ${skips.last}`}. If it stops there, draw it there too, \`dir up\` with the same pieces and a \`void\` over the flight that arrives: each climb is then one storey.`,
  ];
}

/** Where a measure beyond landing `l` starts, as a message says it. */
function stepPhrase(l: Landing): string {
  if (l.turn !== undefined) {
    return l.turn.flight === "arrives"
      ? "past the top step of the flight that reaches it"
      : "behind the bottom step of the flight that leaves it";
  }
  return `past the ${l.end === "foot" ? "bottom step" : "top step"}`;
}

/** The rectangles the storey's stairs stand on: one per stair, unless one is a block stair. */
const pieceCount = (f: StoreyStairs): number => f.stairs.reduce((n, sf) => n + piecesOf(sf.v).length, 0);

/**
 * Take `n` units of the storey's pairwise work, or report that it is spent. Charged before the
 * pairs are compared, so a rule either judges every pair or none.
 */
function charge(f: Pick<StoreyStairs, "left">, n: number): boolean {
  if (n > f.left) return false;
  f.left -= n;
  return true;
}

/** Shared entry of the rules: the storey's stair facts, filing the skip that explains a `null`. */
function factsFor(ctx: LintContext): StoreyStairs | null {
  if (!ctx.verticals.some((v) => v.kind === "stair")) return null;
  const f = storeyStairs(ctx);
  if (f === null) ctx.skip("stair-budget");
  return f;
}

/**
 * The parts of a stair's footprint that stand in the way at floor level of something `height` tall,
 * one entry per piece in climbing order ({@link piecesOf}), `null` for a piece that stands wholly
 * above it. A stairwell (`well`) is a hole: all of it. Where the flight rises from this floor, only
 * its low end: the treads climb the storey height over the run, so a door leaf `height` tall swings,
 * and a person walks, under the part of the flight higher than that (the pitch line, Diagram 1.3).
 * The storey height is `ir.storeyHeight`: the authored `height`, else 3000 mm (`STOREY_HEIGHT`), a
 * default that can only narrow what is judged. A stair that passes a storey climbs more than one ({@link riseOf}).
 *
 * A block's reach is counted in drawn risers ({@link lowByRisers}), whoever asks (RM9.503): a flight is cut
 * where the reach runs out, and a landing under it stands in the way whole, at the height `describe --facts
 * stairs` gives it. That is how a landing at half a storey, with under 2 m beneath it, is all in the way, and the
 * last flight's high end is passed under.
 */
export function lowParts(f: StairFacts, height: number, ctx: LintContext): Array<BBox | null> {
  const v = f.v;
  if (f.well) return piecesOf(v);
  const rise = riseOf(v, ctx);
  if (isBlockStair(v)) return lowByRisers(v, (height * drawnRisers(v)) / rise);
  const len = climbLength(v);
  return [lowEnd(rectOf(v), tailEdge(v), Math.min(len, (len * height) / rise))];
}

/** {@link lowParts} of a rising block stair in risers: each flight climbs its own number of them evenly over
 *  its run, and the first `reach` risers of the climb stand in the way, with the landings below that height. */
function lowByRisers(v: RBlockStair, reach: number): Array<BBox | null> {
  const pieces = piecesOf(v);
  const treads = drawnTreads(v);
  const after = risersBelow(v);
  const over = landingRisers(v);
  return flightsOf(v).flatMap((flight, i) => {
    const run = flightRun(flight);
    const foot = i === 0 ? 0 : after[i - 1]! + over[i - 1]!;
    const deep = Math.min(run, (run * (reach - foot)) / (treads[i]! + 1));
    const low = deep > VERTEX_EPS ? lowEnd(rectOf(flight), tailEdge(flight), deep) : null;
    if (i === v.landings.length) return [low];
    return [low, reach - after[i]! > VERTEX_EPS ? pieces[i * 2 + 1]! : null];
  });
}

/** The `reach` of `r` nearest edge `tail`, the end a flight rises from. */
function lowEnd(r: BBox, tail: Side, reach: number): BBox {
  switch (tail) {
    case "bottom":
      return { x: r.x, y: r.y + r.h - reach, w: r.w, h: reach };
    case "top":
      return { x: r.x, y: r.y, w: r.w, h: reach };
    case "right":
      return { x: r.x + r.w - reach, y: r.y, w: reach, h: r.h };
    case "left":
      return { x: r.x, y: r.y, w: reach, h: r.h };
  }
}

// ── W_SWING_OVER_STAIR ──────────────────────────────────────────────────────

/** Where a swing meets a stair, worst first. `mid`: a landing between a block stair's flights; `end`:
 *  the winders it ends on. */
type SwingHit = "flight" | "mid" | "end" | "head" | "foot";

/** Is piece `i` of `v`, in climbing order, the winder landing it ends on? */
const endsOn = (v: RStair, i: number): boolean => isBlockStair(v) && i === v.flights.length * 2 - 1;

/**
 * The first place swing `s` sweeps over a stair or the floor it owes, or null. A touch is not an
 * overlap: the rectangles are taken in by 1 mm. A landing is read only as deep as its floor stands
 * clear (the shared `landingBlock`): a door on the far side of the wall that cuts a landing
 * short is behind that wall, and the short landing is `W_STAIR_NO_LANDING`'s report. A landing a
 * curved wall stands near is not judged.
 */
function swingHit(s: DoorSwing, head: number, f: StairFacts, ctx: LintContext): SwingHit | null {
  const low = lowParts(f, head, ctx);
  // In climbing order, so a flight is every other piece from the first.
  const swept = (landing: boolean): number =>
    low.findIndex((r, i) => r !== null && (i % 2 === 1) === landing && sectorIntersectsRect(s, inset(r, 1), 0));
  if (swept(false) >= 0) return "flight";
  const at = swept(true);
  if (at >= 0) return endsOn(f.v, at) ? "end" : "mid";
  const dwelling = judgesAsDwelling(ctx);
  const sweeps = (i: number, depth: number): boolean => {
    const l = f.landings[i]!;
    const b = f.blocks[i]!;
    if (b === "curved") return false;
    const clear = Math.min(depth, b?.depth ?? f.needs[i]!);
    return clear > 1 && sectorIntersectsRect(s, inset(beyond(l.rect, l.edge, clear, l.width), 1), 0);
  };
  for (let i = 0; i < f.landings.length; i++)
    if (f.landings[i]!.end === "head" && sweeps(i, f.needs[i]!)) return "head";
  // A dwelling's door may swing across the foot landing if it leaves 400 mm clear (AD K 1.24);
  // elsewhere no door swings across a landing (1.23b).
  for (let i = 0; i < f.landings.length; i++)
    if (f.landings[i]!.end === "foot" && sweeps(i, dwelling ? FOOT_DOOR_CLEAR_MM : f.needs[i]!)) return "foot";
  return null;
}

/**
 * Does the swing of a door on landing `n` of block stair `v` sweep a flight that meets the landing? The one
 * that arrives lies below the leaf and is a hole, all of it. The one that leaves climbs from the landing's
 * edge, and within a leaf's reach of that edge it is lower than the door's head. The landing is what the
 * door stands on, and the stair's other pieces are not read.
 */
const landingHit = (s: DoorSwing, v: RStair, n: number): SwingHit | null =>
  flightsOf(v)
    .slice(n - 1, n + 1)
    .some((fl) => sectorIntersectsRect(s, inset(rectOf(fl), 1), 0))
    ? "flight"
    : null;

/** How many rectangles {@link leavesSweepStair} reads for one leaf: each stair's pieces and landings. */
export function stairReads(ctx: LintContext): number {
  const f = storeyStairs(ctx);
  return f === null ? 0 : f.stairs.reduce((n, sf) => n + piecesOf(sf.v).length + sf.landings.length, 0);
}

/** Would {@link swingOverStair} report door `d` hung with `leaves` over a stair that `old`, its leaves today, stay
 *  off? For a hint of another rule, which charges {@link stairReads} first. False where the storey's stairs were
 *  not read. */
export function leavesSweepStair(
  ctx: LintContext,
  d: RDoor,
  leaves: readonly DoorSwing[],
  old: readonly DoorSwing[],
): boolean {
  const { on } = d;
  return (storeyStairs(ctx)?.stairs ?? []).some((sf) => {
    if (on && sf.v.id !== on.stair) return false;
    const over = (s: DoorSwing): boolean =>
      (on ? landingHit(s, sf.v, on.landing) : swingHit(s, d.head, sf, ctx)) !== null;
    return leaves.some(over) && !old.some(over);
  });
}

/**
 * `W_SWING_OVER_STAIR`: a hinged leaf's quarter-disc over the flight, the head landing, or the foot's
 * 400 mm strip (a dwelling) or whole foot landing (elsewhere). On a storey the flight RISES from, only
 * the part of it lower than the door is tall counts ({@link lowParts}), read against the height the stair
 * climbs to its next stop ({@link riseOf}). A storey is 3000 mm (`STOREY_HEIGHT`) when the plan authors no
 * height: a default used only to decide which treads a leaf passes under, so it can only make this rule
 * quieter, never louder.
 *
 * A door on a landing of a stair stands that high above the floor, so it is read against the two flights
 * that meet its landing ({@link landingHit}) and no other part of the storey's stairs; another stair is a
 * `landing-door` skip.
 */
export const swingOverStair: LintRule = {
  name: "swing-over-stair",
  family: "stairs",
  layer: "validity",
  category: "suspicious",
  stage: "openings",
  codes: ["W_SWING_OVER_STAIR"],
  check(ctx: LintContext): Diagnostic[] {
    const f = factsFor(ctx);
    if (f === null) return [];
    // One entry per door, with every leaf it swings (`doorLeaves`: a hinged door's one, a `double`
    // door's two), so a pair over a flight is read leaf by leaf and reported once.
    const swings = ctx.doors.flatMap((d) => {
      const leaves = doorLeaves(d);
      return leaves.length > 0 ? [{ d, leaves }] : [];
    });
    const leafCount = swings.reduce((n, x) => n + x.leaves.length, 0);
    // Each leaf is compared up to three times (the swing and its two alternatives).
    if (!charge(f, leafCount * pieceCount(f) * 3)) {
      ctx.skip("stair-budget");
      return [];
    }
    if (swings.length > 0 && f.stairs.some((sf) => sf.headUnread)) ctx.skip("block-stair");
    const out: Diagnostic[] = [];
    const dwelling = judgesAsDwelling(ctx);
    for (const { d, leaves } of swings) {
      const double = d.doorKind === "double";
      const { on } = d;
      const hitOf = (s: DoorSwing, sf: StairFacts): SwingHit | null =>
        on ? landingHit(s, sf.v, on.landing) : swingHit(s, d.head, sf, ctx);
      if (on && f.stairs.length > 1) ctx.skip("landing-door");
      for (const sf of f.stairs) {
        const v = sf.v;
        if (on && v.id !== on.stair) continue;
        // The first leaf that sweeps the stair names where: one warning per door.
        let hit: SwingHit | null = null;
        for (const s of leaves) {
          hit = hitOf(s, sf);
          if (hit !== null) break;
        }
        if (hit === null) continue;
        const headNeed = sf.needs[sf.landings.findIndex((l) => l.end === "head")] ?? sf.needs[0]!;
        const where =
          hit === "flight"
            ? "its open leaf sweeps the flight itself"
            : hit === "mid" || hit === "end"
              ? `its open leaf sweeps ${sf.well ? "the stairwell" : hit === "mid" ? "a landing between the flights" : "the winders it ends on"}`
              : hit === "head"
                ? `its open leaf sweeps the landing at the head of the flight, the ${mm(headNeed)} mm a person steps off onto`
                : dwelling
                  ? `its open leaf comes within ${mm(FOOT_DOOR_CLEAR_MM)} mm of the bottom step, the clear space a door at the foot of a flight must leave across its width`
                  : "its open leaf sweeps the landing at the foot of the flight, which no door of a building other than a dwelling may swing across";
        const clears = (alt: RDoor): boolean => {
          const sws = doorLeaves(alt);
          return sws.length > 0 && sws.every((sw) => hitOf(sw, sf) === null);
        };
        // A `double` door has a leaf on each jamb, so it has no other jamb to hang one on.
        const hingeClears = !double && clears({ ...d, hinge: d.hinge === "left" ? "right" : "left" });
        const sideClears = clears({ ...d, swing: d.swing === "in" ? "out" : "in" });
        // The swing as WRITTEN: `door.transform` flips `swing` under a reflecting frame.
        const g = ctx.frameOf(d);
        const written = g !== null && det(g) < 0 ? (d.swing === "in" ? "out" : "in") : d.swing;
        const ref = connectorRef(ctx, d);
        out.push({
          severity: "warning",
          code: "W_SWING_OVER_STAIR",
          ...ctx.at(d),
          message: `${capitalise(openingName(ctx, d))} swings over ${stairName(v, ctx)}: ${where}.`,
          hints: [
            double
              ? `Open ${ref} to the other side of its wall — \`swing ${written === "in" ? "out" : "in"}\`${sideClears ? " (this clears the stair)" : ""}.`
              : `Open ${ref} to the other side of its wall — \`swing ${written === "in" ? "out" : "in"}\`${sideClears ? " (this clears the stair)" : ""} — or hang it on the other jamb (the other \`hinge\`)${hingeClears ? " (this clears the stair)" : ""}.`,
            `Or move ${ref} along its wall, or the stair \`${v.id}\`, so the swing stays off ${on ? "the flights that meet its landing" : "the flight and its landings"}; a \`sliding\` or \`pocket\` door sweeps nothing.`,
          ],
        });
      }
    }
    return out;
  },
};

// ── W_STAIR_NO_LANDING ──────────────────────────────────────────────────────

export const stairNoLanding: LintRule = {
  name: "stair-no-landing",
  family: "stairs",
  layer: "validity",
  category: "suspicious",
  stage: "walls",
  codes: ["W_STAIR_NO_LANDING"],
  check(ctx: LintContext): Diagnostic[] {
    const f = factsFor(ctx);
    if (f === null) return [];
    const out: Diagnostic[] = [];
    for (const sf of f.stairs) {
      const v = sf.v;
      // Not a head from below, where the stops do not match.
      if (sf.headUnread) ctx.skip("block-stair");
      sf.landings.forEach((l, i) => {
        const b = sf.blocks[i]!;
        if (b === "curved") {
          ctx.skip("curved-landing-wall");
          return;
        }
        if (b === null) return;
        const need = sf.needs[i]!;
        const m = deficitMm(need, b.depth);
        const step = stepPhrase(l);
        const what =
          "noFloor" in b.what
            ? m.available === "0"
              ? "there is no floor"
              : `the floor ends ${m.available} mm ${step}`
            : "void" in b.what
              ? `a void opens ${m.available} mm ${step}`
              : "ownPiece" in b.what
                ? `another part of the stair stands ${m.available} mm ${step}`
                : "landingEnds" in b.what
                  ? `it runs ${m.available} mm ${step}`
                  : `${wallPhrase(b.what.wall)} stands ${m.available} mm ${step}`;
        const blocker =
          "wall" in b.what
            ? ` or ${wallRef(ctx.ir.walls, b.what.wall)}`
            : "void" in b.what
              ? ` or the void \`${b.what.void.id}\``
              : "";
        if (l.end === "turn") {
          const asks =
            need > l.width
              ? "a landing in a building other than a dwelling"
              : "a landing as long as the flight is wide";
          const wall = "wall" in b.what ? wallRef(ctx.ir.walls, b.what.wall) : null;
          out.push({
            severity: "warning",
            code: "W_STAIR_NO_LANDING",
            ...ctx.at(v),
            message: `${capitalise(stairName(v, ctx))} has too short a landing between its flights: ${what}, where ${asks} needs ${m.required} mm (${m.short} mm short).`,
            hints: [
              wall === null
                ? `Lengthen the landing between the flights of \`${v.id}\` so it runs at least ${m.required} mm along each flight it joins (its \`size\`, with the flights moved so they still touch it), on every storey it is drawn on.`
                : `Move ${wall} clear of the landing between the flights of \`${v.id}\`, or move the stair, so ${m.required} mm, ${mm(l.width)} mm wide, stands clear along each flight the landing joins.`,
            ],
          });
          return;
        }
        // Off the winders a stair ends on, the way is square to the last flight: a shorter flight leaves it as it is.
        out.push({
          severity: "warning",
          code: "W_STAIR_NO_LANDING",
          ...ctx.at(v),
          message: `${capitalise(stairName(v, ctx))} has no landing at its ${l.end}: ${what}, where a landing as long as the flight is wide needs ${m.required} mm (${m.short} mm short).`,
          hints: [
            "noFloor" in b.what && b.what.ground === "soft"
              ? `Draw \`paving\`, a \`deck\` or another firm surface beyond the ${l.end} of \`${v.id}\` (water, a planting bed and a lawn in the air are no landing), or move the stair, so ${m.required} mm of it, ${mm(l.width)} mm wide, stands clear beyond its ${l.end}; a flight is stepped off straight ahead, not into a wall or a turn.`
              : "noFloor" in b.what && b.what.ground
                ? `Extend the ground beyond the ${l.end} of \`${v.id}\`, or move the stair, so ${m.required} mm of it, ${mm(l.width)} mm wide, stands clear beyond its ${l.end}; a flight is stepped off straight ahead, not into a wall or a turn.`
                : `${l.end === "head" && isBlockStair(v) && v.landings.at(-1)?.exit ? "Move" : "Move or shorten"} \`${v.id}\`${blocker} so ${m.required} mm of floor, ${mm(l.width)} mm wide, stands clear beyond its ${l.end}; a flight is stepped off straight ahead, not into a wall or a turn.`,
          ],
        });
      });
    }
    return out;
  },
};

// ── W_STAIR_SIDE_ENTRY ──────────────────────────────────────────────────────

/**
 * `W_STAIR_SIDE_ENTRY`: a doorway beside the part of a flight a person cannot pass under, with less
 * than a doorway's width of it past either end, nearer than `minPathClearWidthMm`. On a storey the
 * flight rises from, that part is the run up to 2 m of rise ({@link STAIR_HEADROOM_MM}), read
 * against the height the stair climbs ({@link riseOf}), a storey being 3000 mm (`STOREY_HEIGHT`) when the
 * plan authors no height: a default that only narrows what is judged, never widens it. A door on a stair landing is entered from the
 * landing, so it is not judged; another stair on the storey is a `landing-door` skip.
 */
export const stairSideEntry: LintRule = {
  name: "stair-side-entry",
  family: "stairs",
  layer: "validity",
  category: "suspicious",
  stage: "openings",
  codes: ["W_STAIR_SIDE_ENTRY"],
  check(ctx: LintContext): Diagnostic[] {
    const f = factsFor(ctx);
    if (f === null) return [];
    if (!charge(f, ctx.connectors.length * pieceCount(f))) {
      ctx.skip("stair-budget");
      return [];
    }
    if (ctx.connectors.length > 0 && f.stairs.some((sf) => sf.headUnread)) ctx.skip("block-stair");
    const out: Diagnostic[] = [];
    const min = ctx.rules.minPathClearWidthMm;
    for (const c of ctx.connectors) {
      if (c.kind === "door" && c.on) {
        if (f.stairs.length > 1) ctx.skip("landing-door");
        continue;
      }
      const host = c.host;
      if (!host || host.arc) continue;
      const vertical = host.a.x === host.b.x && host.a.y !== host.b.y;
      const horizontal = host.a.y === host.b.y && host.a.x !== host.b.x;
      if (!vertical && !horizontal) continue;
      for (const sf of f.stairs) {
        const v = sf.v;
        // The parts a person stepping through cannot pass under, a flight every other piece.
        const low = lowParts(sf, STAIR_HEADROOM_MM, ctx);
        // One warning per doorway and stair, at the first flight it opens beside; a landing has
        // no side to enter by, so a block stair's are not read.
        for (const [i, flight] of flightsOf(v).entries()) {
          const axis = runAxis(flight);
          // A wall along the flight: vertical for a flight up the page, horizontal across it.
          if ((axis === "y") !== vertical) continue;
          const r = low[i * 2];
          if (!r) continue;
          const [lo, hi, mid] = axis === "y" ? [r.y, r.y + r.h, c.at.y] : [r.x, r.x + r.w, c.at.x];
          const c0 = mid - c.width / 2;
          const c1 = mid + c.width / 2;
          // Beside the flight at all, and is a usable doorway left past either end of it?
          if (Math.min(c1, hi) - Math.max(c0, lo) <= VERTEX_EPS) continue;
          const past = Math.max(0, Math.min(c1, lo) - c0, c1 - Math.max(c0, hi));
          // Read once: the width limb here, and which key the warning names below.
          const minDoor = ctx.rules.minDoorWidthMm;
          if (past + VERTEX_EPS >= Math.min(minDoor, c.width)) continue;
          const [flo, fhi, line] = axis === "y" ? [r.x, r.x + r.w, host.a.x] : [r.y, r.y + r.h, host.a.y];
          const half = host.thickness / 2;
          let gap: number;
          if (line >= fhi) gap = line - half - fhi;
          else if (line <= flo) gap = flo - (line + half);
          else continue; // a wall through the footprint is another defect
          gap = Math.max(0, gap);
          if (gap + VERTEX_EPS >= min) continue;
          const m = deficitMm(min, gap);
          const kind = c.kind === "door" ? "door" : "opening";
          const ref = connectorRef(ctx, c);
          const diag: Diagnostic = {
            severity: "warning",
            code: "W_STAIR_SIDE_ENTRY",
            ...ctx.at(c),
            message: `${capitalise(openingName(ctx, c))} opens onto the side of ${stairName(v, ctx)}, ${m.available} mm from the flight: less than the ${m.required} mm a person needs to step through and turn, and a flight is entered at its foot or head, from a landing.`,
            hints: [
              `Move ${ref.startsWith("`") ? `the ${kind} ${ref}` : ref} along its wall past the end of \`${v.id}\`, or move the stair so at least ${m.required} mm stand between the doorway and the flight.`,
            ],
          };
          // RM1.6b: the warning needs BOTH too little doorway past the flight's ends (under the
          // smaller of `minDoorWidthMm` and the doorway's own width) and a gap to the flight under
          // `minPathClearWidthMm`. A doorway narrower than `minDoorWidthMm` is held only to its own
          // width there, so the gap's number is the one that decided it, and is cited; otherwise
          // two ruleset numbers held it at once, and none is cited.
          out.push(c.width < minDoor ? cite(ctx.rules, "minPathClearWidthMm", diag) : diag);
          break;
        }
      }
    }
    return out;
  },
};

// ── W_STAIR_HEAD_VOID ───────────────────────────────────────────────────────

export const stairHeadVoid: LintRule = {
  name: "stair-head-void",
  family: "stairs",
  layer: "validity",
  category: "suspicious",
  stage: "rooms",
  codes: ["W_STAIR_HEAD_VOID"],
  check(ctx: LintContext): Diagnostic[] {
    if (ctx.voids.length === 0) return [];
    const f = factsFor(ctx);
    if (f === null) return [];
    if (f.stairs.some((sf) => sf.headUnread)) ctx.skip("block-stair");
    const out: Diagnostic[] = [];
    for (const sf of f.stairs) {
      const v = sf.v;
      sf.landings.forEach((l) => {
        if (l.end !== "head" && l.arrivalWidth === undefined) return;
        const width = l.arrivalWidth ?? l.width;
        const need = landingDepth(width, ctx);
        const zone = beyond(l.rect, l.edge, need, width);
        // One prepaid read per landing and void piece (storeyStairs). Keep only the two
        // nearest distinct ids, even when a polygon meets this strip in several pieces.
        let first: string | undefined;
        let second: string | undefined;
        let gap = Number.POSITIVE_INFINITY;
        let next = gap;
        let more = false;
        for (const vd of ctx.voids) {
          const box = rectOf(vd);
          if (!rectsOverlap(box, zone)) continue;
          const { id } = vd;
          const d = Math.max(
            0,
            Math.min(pastEdge(l.rect, l.edge, box), pastEdge(l.rect, l.edge, { x: box.x + box.w, y: box.y + box.h })),
          );
          if (id === first) {
            gap = Math.min(gap, d);
            continue;
          }
          if (second !== undefined && second !== id) more = true;
          if (first === undefined || d < gap || (d === gap && id < first)) {
            second = first;
            next = gap;
            first = id;
            gap = d;
          } else if (second === undefined || d < next || (d === next && id < second)) {
            second = id;
            next = d;
          }
        }
        if (first === undefined) return;
        const holes =
          second === undefined
            ? `the void \`${first}\``
            : more
              ? `every void on that landing, including \`${first}\` and \`${second}\`,`
              : `both voids \`${first}\` and \`${second}\``;
        const m = deficitMm(need, gap);
        out.push({
          severity: "warning",
          code: "W_STAIR_HEAD_VOID",
          ...ctx.at(v),
          message: `A void opens on the landing at the head of ${stairName(v, ctx)}: the floor ends ${m.available} mm past the top step, where a person stepping off the flight needs ${m.required} mm (${m.short} mm short).`,
          hints: [
            `Move ${holes} clear of the ${m.required} × ${mm(width)} mm landing beyond the head of \`${v.id}\` (beside the stairwell, or drawn as the stairwell itself), or shrink ${second === undefined ? "it" : "them"}.`,
          ],
        });
      });
    }
    return out;
  },
};

// ── W_STAIR_NO_VOID ─────────────────────────────────────────────────────────

/** A line across a flight, from `a` to `b` at `line`: `across` where it runs along x. */
interface Band {
  across: boolean;
  line: number;
  a: number;
  b: number;
  /** A machine can include its landings. Credit openings wherever along its run the incline can meet the floor. */
  along?: [number, number];
}

/**
 * The horizontal run per mm of rise on the steepest escalator, 35° (1 / tan 35°). GB 16899-2011 and EN 115-1
 * allow 30°, and 35° up to a 6 m rise at 0.5 m/s [S, search quotes of the GB text and of Techniques de l'ingénieur
 * C3726]; California Title 8 § 3089 stops at 30° [S]. The steepest gives the shortest incline any of them allows.
 */
const ESCALATOR_RUN = 1 / Math.tan((35 * Math.PI) / 180);

/**
 * With the floor `at` mm up a known `rise`, an escalator meets it no nearer either end than the steepest incline
 * does: the rest of the run may be landing, at either end. The low bound is read 1 mm early, as a stair's line is, so a
 * floor that starts on it is no cover. A run with no room for a landing crosses at the floor's share of its length.
 */
function headBand(run: RStair | REscalator, at?: number, rise = 0): Band {
  const { flight, edge } = flightEnd(run, true);
  const r = rectOf(flight);
  const across = edge === "top" || edge === "bottom";
  const mid = across ? r.x + r.w / 2 : r.y + r.h / 2;
  const line = edge === "top" ? r.y + 1 : edge === "bottom" ? r.y + r.h - 1 : edge === "left" ? r.x + 1 : r.x + r.w - 1;
  const width = run.kind === "stair" ? run.width : across ? r.w : r.h;
  const band: Band = { across, line, a: mid - width / 2, b: mid + width / 2 };
  if (run.kind === "escalator") {
    const lo = across ? r.y : r.x;
    const length = across ? r.h : r.w;
    const back = edge === "top" || edge === "left";
    if (at === undefined) band.along = [lo, lo + length];
    else if (length > rise * ESCALATOR_RUN + 1) {
      const from = Math.max(0, at * ESCALATOR_RUN - 1);
      const to = length - (rise - at) * ESCALATOR_RUN;
      band.along = back ? [lo + length - to, lo + length - from] : [lo + from, lo + to];
    } else band.line = lo + length * (back ? 1 - at / rise : at / rise);
  }
  return band;
}

/**
 * Whether the storey's floor lies in `band`: some of it that no void piece covers stands on the storey's footprint
 * (`onFootprint`). `undefined` where `pay` refuses a footprint read; the tests of the voids are the caller's to charge.
 */
function floorIn(band: Band, ctx: LintContext, pay: (n: number) => boolean): boolean | undefined {
  const { across, line, a, b } = band;
  const spans: Array<[number, number]> = [];
  // piecesOfRing cuts at every corner on both axes, in page order. A cell ending at the
  // line precedes the one starting there, with exactly the same cross-axis interval.
  // Match in the one paid visit per piece, within one void only. An outside edge has no mate.
  const ending = new Map<string, Map<number, number>>();
  for (const vd of ctx.voids) {
    ctx.work.stairVoidTests++;
    const [lo, hi, s0, s1] = across
      ? [vd.at.y, vd.at.y + vd.size.h, vd.at.x, vd.at.x + vd.size.w]
      : [vd.at.x, vd.at.x + vd.size.w, vd.at.y, vd.at.y + vd.size.h];
    const start = Math.max(s0, a);
    const end = Math.min(s1, b);
    if (end <= start) continue;
    if (band.along) {
      if (Math.min(hi, band.along[1]) - Math.max(lo, band.along[0]) > VERTEX_EPS) spans.push([start, end]);
    } else if (lo + VERTEX_EPS < line && line < hi - VERTEX_EPS) spans.push([start, end]);
    else if (Math.abs(hi - line) <= VERTEX_EPS) {
      const cells = ending.get(vd.id) ?? new Map<number, number>();
      cells.set(s0, end);
      ending.set(vd.id, cells);
    } else if (Math.abs(lo - line) <= VERTEX_EPS) {
      const other = ending.get(vd.id)?.get(s0);
      if (other !== undefined) spans.push([start, Math.min(end, other)]);
    }
  }
  // The stretches of the band no void piece covers, each longer than 1 mm.
  spans.sort((p, q) => p[0] - q[0]);
  const open: Array<[number, number]> = [];
  let at = a;
  for (const [s0, s1] of spans) {
    if (s0 - at > 1 + VERTEX_EPS) open.push([at, s0]);
    at = Math.max(at, s1);
  }
  if (b - at > 1 + VERTEX_EPS) open.push([at, b]);
  const spend = (n: number): boolean => {
    if (!pay(n)) return false;
    ctx.work.stairVoidTests += n;
    return true;
  };
  for (const [s0, s1] of open) {
    const under = band.along
      ? floorThroughout(ctx, across, s0, s1, band.along, spend)
      : visitFloor(ctx, across, line, spend, (lo, hi) => Math.min(hi, s1) - Math.max(lo, s0) > 1 + VERTEX_EPS);
    if (under !== false) return under;
  }
  return false;
}

/** Read floor intervals until a visitor accepts one. The same footprint serves a cross section or a lengthwise strip. */
function visitFloor(
  ctx: LintContext,
  across: boolean,
  line: number,
  spend: (n: number) => boolean,
  visit: (lo: number, hi: number) => boolean,
  rooms = ctx.rooms,
): boolean | undefined {
  if (!spend(ctx.ir.elements.length + ctx.ir.walls.length)) return undefined;
  // Read the closed ring on both sides: a side lying along the line counts as floor.
  // Merge the two lists before taking parity across exterior rings (courtyards).
  const sections = (ring: readonly Point[]): [number, number][] => {
    const edges = edgesOf(ring, [], across);
    const spans = sideCover(edges, 1, line, -1).concat(sideCover(edges, 1, line, 1));
    spans.sort((p, q) => p[0] - q[0]);
    const merged: [number, number][] = [];
    for (const span of spans) {
      const last = merged.at(-1);
      if (last && span[0] <= last[1]) last[1] = Math.max(last[1], span[1]);
      else merged.push(span);
    }
    return merged;
  };
  for (const r of rooms) {
    if (r.poly) {
      if (!spend(2 * r.poly.length)) return undefined;
      if (sections(r.poly).some(([lo, hi]) => visit(lo, hi))) return true;
    } else {
      const { x, y } = r.at;
      const { w, h } = r.size;
      if (across ? y <= line && line <= y + h && visit(x, x + w) : x <= line && line <= x + w && visit(y, y + h))
        return true;
    }
  }
  const ends: number[] = [];
  for (const w of ctx.ir.walls) {
    if (w.category !== "exterior" || !hasClosingSegment(w)) continue;
    if (!spend(2 * w.points.length)) return undefined;
    if (w.arcs?.some((arc) => arc !== undefined)) continue;
    for (const [lo, hi] of sections(w.points)) ends.push(lo, hi);
  }
  ends.sort((a, b) => a - b);
  for (let i = 0; i < ends.length; i += 2) if (visit(ends[i]!, ends[i + 1]!)) return true;
  return false;
}

/**
 * Without a known crossing, only a strip covered from end to end is evidence of a missing opening.
 * Cut across the width at every change of edge order, including where an edge crosses either end.
 * Between cuts the floor intervals along the run join in the same order everywhere, so one section
 * decides the strip. Adjacent rooms may supply different parts of it.
 */
function floorThroughout(
  ctx: LintContext,
  across: boolean,
  a: number,
  b: number,
  [lo, hi]: [number, number],
  spend: (n: number) => boolean,
): boolean | undefined {
  if (!spend(ctx.ir.elements.length + ctx.ir.walls.length)) return undefined;
  const edges: SlabEdge[] = [];
  const rooms: LintContext["rooms"] = [];
  for (const r of ctx.rooms) {
    const box = rectOf(r);
    const { x, y, w, h } = box;
    const [s, t, u, v] = across ? [x, x + w, y, y + h] : [y, y + h, x, x + w];
    if (t <= a || b <= s || v <= lo || hi <= u) continue;
    if (!r.poly && u <= lo && hi <= v && Math.min(t, b) - Math.max(s, a) > 1 + VERTEX_EPS) return true;
    if (!spend(r.poly?.length ?? 4)) return undefined;
    rooms.push(r);
    for (const e of edgesOf(r.poly ?? rectRing(box), [], !across)) edges.push(e);
  }
  for (const w of ctx.ir.walls) {
    if (w.category !== "exterior" || !hasClosingSegment(w)) continue;
    if (!spend(w.points.length)) return undefined;
    if (w.arcs?.some((arc) => arc !== undefined)) continue;
    for (const e of edgesOf(w.points, [], !across)) edges.push(e);
  }
  if (!edges.length) return false;
  // For orthogonal rings every crossing shares a vertex coordinate.
  const diagonal = edges.some((e) => e.ax !== e.bx && e.ay !== e.by);
  if (!spend(diagonal ? pairReads(edges.length + 2) : edges.length)) return undefined;
  if (diagonal) edges.push({ ax: a, bx: b, ay: lo, by: lo, g: 0 }, { ax: a, bx: b, ay: hi, by: hi, g: 0 });
  const cuts = diagonal
    ? slabBreaks(edges, a, b, [])
    : slabBreaks(
        [],
        a,
        b,
        edges.map((e) => e.ax),
      );
  let start = a;
  for (let i = 1; i < cuts.length; i++) {
    const end = cuts[i]!;
    const floor: [number, number][] = [];
    const found = visitFloor(
      ctx,
      !across,
      (cuts[i - 1]! + end) / 2,
      spend,
      (s, t) => {
        if (s <= lo && hi <= t) return true;
        if (t > lo && s < hi) floor.push([s, t]);
        return false;
      },
      rooms,
    );
    if (found === undefined) return undefined;
    if (!found) {
      let at = lo;
      for (const [s, t] of floor.sort((p, q) => p[0] - q[0])) {
        if (s > at + VERTEX_EPS) break;
        at = Math.max(at, t);
      }
      if (at < hi - VERTEX_EPS) start = end;
    }
    if (end - start > 1 + VERTEX_EPS) return true;
  }
  return false;
}

/**
 * Where a climb of `v` crosses a floor `at` mm up its `rise` (card RM9.608), on the equal risers the plan draws it with
 * ({@link drawnRisers}): the line across the flight 1 mm before the riser that reaches the floor, as the head band
 * is 1 mm before the last. Where that riser is one of a winder landing's, which stand across it at an angle, that landing.
 */
function crossing(v: RStair, at: number, rise: number): Band | BBox {
  const total = drawnRisers(v);
  // The first riser whose top is no lower than the floor.
  let k = Math.max(1, Math.min(total, Math.ceil((at * total) / rise - 1e-6)));
  const turns = landingRisers(v);
  const flights = flightsOf(v);
  for (const [i, f] of flights.entries()) {
    const { treads, length } = runFrame(f, 0);
    if (k <= treads + 1) {
      // The boarding edge has no stair behind it. On each later flight, 1 mm before
      // its first riser is still on the landing the person is leaving.
      const before = ((k - 1) * length) / treads - 1;
      const from = i === 0 ? Math.max(1, before) : before;
      const across = runAxis(f) === "y";
      const r = rectOf(f);
      const mid = across ? r.x + r.w / 2 : r.y + r.h / 2;
      // The run is boarded at its tail: `v` is drawn `dir up`.
      const { x, y } = runFrame(f, 0).at(from, 0);
      return { across, line: across ? y : x, a: mid - v.width / 2, b: mid + v.width / 2 };
    }
    k -= treads + 1;
    if (k <= turns[i]!) return piecesOf(v)[2 * i + 1]!;
    k -= turns[i]!;
  }
  return piecesOf(v).at(-1)!;
}

/**
 * A one-way leg uses its boarding run. When both arrows point away from the leg, neither stop
 * identifies the incline. Only report a covered floor if both possible runs are covered.
 * The caller already charged the first candidate. Charge the other before testing it.
 */
function coveredEscalator(
  ctx: LintContext,
  lower: REscalator,
  upper: RVertical,
  pay: (n: number) => boolean,
  at?: number,
  rise?: number,
): REscalator | false | undefined {
  if (upper.kind !== "escalator") return false;
  const under = (run: REscalator) => (pay(ctx.voids.length) ? floorIn(headBand(run, at, rise), ctx, pay) : undefined);
  const flight = escalatorTravel(lower, lower, upper) === "down" ? upper : lower;
  const covered = under(flight);
  if (!covered) return covered;
  if (lower.dir === "down" && upper.dir === "up") {
    if (!pay(1)) return undefined;
    const other = under(upper);
    if (!other) return other;
  }
  return flight;
}

/** The climbs that pass `ctx`'s storey under its floor, which draws no stop of theirs: see {@link stairNoVoid}. */
function passedUnderFloor(ctx: LintContext): Diagnostic[] {
  const { passing } = ctx.building;
  const level = ctx.ir.level;
  if (!passing || level === undefined) return [];
  let stopped = false;
  const pay = (n: number): boolean => {
    if (n > passing.left) stopped = true;
    else passing.left -= n;
    return !stopped;
  };
  const out: Diagnostic[] = [];
  const read = ctx.ir.elements.length + ctx.ir.walls.length;
  /** Whether nothing of `pieces` is open and every one stands on the floor: where in them the climb crosses is not known. */
  const covered = (pieces: readonly BBox[]): boolean =>
    pay(pieces.length * ctx.voids.length) &&
    !ctx.voids.some((vd) =>
      pieces.some((r) => {
        ctx.work.stairVoidTests++;
        return rectsOverlap(rectOf(vd), r);
      }),
    ) &&
    pieces.every((r) => {
      if (!pay(read)) return false;
      ctx.work.stairVoidTests += read;
      return onFootprint({ x: r.x + r.w / 2, y: r.y + r.h / 2 }, ctx.ir);
    });
  if (pay(passing.climbs.length))
    for (const { run, from, elevation, to, riseWritten } of passing.climbs) {
      if (from >= level) break;
      if (to.skips.last < level) continue;
      if (run.kind === "escalator") {
        const at = riseWritten && to.rise > 0 ? ctx.ir.elevation - elevation : undefined;
        const flight = coveredEscalator(ctx, run, to.run, pay, at, to.rise);
        if (stopped) break;
        if (flight) out.push(escalatorOpening(ctx, run, flight, from, to.level));
        continue;
      }
      const at = ctx.ir._heightsAuthored ? crossing(run, ctx.ir.elevation - elevation, to.rise) : undefined;
      const under = !at
        ? covered(piecesOf(run))
        : "line" in at
          ? pay(ctx.voids.length) && floorIn(at, ctx, pay)
          : covered([at]);
      if (stopped) break;
      if (!under) continue;
      out.push({
        severity: "warning",
        code: "W_STAIR_NO_VOID",
        ...ctx.at(run, from),
        message: `No void opens on level ${level} over the flight that climbs past it from level ${from} to level ${to.level}: this storey's floor covers the flight where it goes through, so a person climbing it meets the floor.`,
        hints: [
          `Draw a \`void\` on level ${level} over \`${run.id}\` as level ${from} draws it, across its whole width where it goes through the floor (over all its pieces, never the box round a turning stair).`,
        ],
      });
    }
  if (stopped) ctx.skip("stair-budget");
  return out;
}

/**
 * `W_STAIR_NO_VOID` (product roadmap RM9.6, coverage class CV14): a flight climbs from the storey
 * below to this one, and this storey's floor covers it at its head, so a person climbing it meets the
 * floor. The flight is the one the climb ends on (`flightEnd`, the same head `W_STAIR_HEAD_VOID`
 * reads), on its own footprint, never a block stair's box. Its head band is the line 1 mm inside its
 * head edge, across the flight's whole width (centred, as the flight is drawn): the void pieces that
 * cross that line must cover all of it, so a sliver at a corner or a strip down one side does not
 * clear it (coordinator ruling on #1004; no figure is read). Where they leave some of it open, it is
 * reported only if the floor stands there: the storey's drawn footprint (`onFootprint`: a room's
 * shape, or inside a closed exterior ring: the footprint W_EXTERIOR_DOOR_ONTO_ROOF reads), read at
 * every open interval. Each void piece, element and wall, and both sides of every ring edge,
 * are charged to the stair work before it runs and counted (`stairVoidTests`).
 *
 * An escalator can include level landings (examples/showcase/ferry-terminal.arch). Without their
 * lengths the incline's end is unknown. Project openings and missing floor along the run. On a
 * storey it passes with a known elevation, do so only where the incline can meet the floor ({@link headBand}).
 *
 * A storey the climb passes, which draws no stop of it, is read the same way where the climb goes through its floor
 * ({@link crossing}; card RM9.608), and reported on that storey at the stair below. In a winder landing, or over the whole
 * stair where the plan writes no height, it is reported only where no void opens on any of it. That work has one count
 * for the whole plan (`MAX_PASSING_WORK`).
 */
export const stairNoVoid: LintRule = {
  name: "stair-no-void",
  family: "stairs",
  layer: "validity",
  category: "suspicious",
  stage: "rooms",
  codes: ["W_STAIR_NO_VOID"],
  check(ctx: LintContext): Diagnostic[] {
    return [...arrivesUnderFloor(ctx), ...passedUnderFloor(ctx)];
  },
};

/** Give the footprint in plan coordinates, so the void goes on the level outside any shared component. */
function escalatorOpening(
  ctx: LintContext,
  owner: REscalator,
  flight: REscalator,
  from: number,
  to: number,
): Diagnostic {
  const r = rectOf(flight);
  const opening = `void at (${pasted(r.x)},${pasted(r.y)}) size ${pasted(r.w)}x${pasted(r.h)}`;
  return {
    severity: "warning",
    code: "W_STAIR_NO_VOID",
    ...ctx.at(owner, ctx.ir.level === to ? undefined : from),
    message: `The floor on level ${ctx.ir.level} covers the escalator between levels ${from} and ${to}. No opening spans its full width${ctx.ir.level === to ? "" : " where it passes through this floor"}.`,
    hints: [
      `On level ${ctx.ir.level}, draw \`${opening}\` over \`${echoName(owner.id)}\` outside any \`component\`, or extend the existing void across the incline. Leave floor beyond the ends to step onto.`,
    ],
  };
}

/** The flights that arrive on this storey under its floor: see {@link stairNoVoid}. */
function arrivesUnderFloor(ctx: LintContext): Diagnostic[] {
  if (!ctx.building.shaftNeighbours) return [];
  const f = ctx.verticals.some((v) => v.kind === "stair") ? storeyStairs(ctx) : { left: MAX_STAIR_WORK };
  if (!f) {
    ctx.skip("stair-budget");
    return [];
  }
  const out: Diagnostic[] = [];
  for (const v of ctx.verticals) {
    if (v.kind === "elevator") continue;
    const below = ctx.building.shaftNeighbours.get(v.id)?.below;
    if (!below) continue;
    const { run, level } = below;
    const pay = (n: number) => charge(f, n);
    if (v.kind === "escalator" && run.kind === "escalator") {
      const flight = pay(1) ? coveredEscalator(ctx, run, v, pay) : undefined;
      if (flight === undefined) {
        ctx.skip("stair-budget");
        return [];
      }
      if (flight) out.push(escalatorOpening(ctx, v, flight, level, ctx.ir.level!));
      continue;
    }
    if (v.kind !== "stair" || run.kind !== "stair" || run.dir !== "up") continue;
    const under = pay(ctx.voids.length) ? floorIn(headBand(run), ctx, pay) : undefined;
    if (under === undefined) {
      ctx.skip("stair-budget");
      return [];
    }
    if (!under) continue;
    out.push({
      severity: "warning",
      code: "W_STAIR_NO_VOID",
      ...ctx.at(v),
      message: `No void opens across the head of the flight that climbs from level ${level} to ${stairName(v, ctx)}: this storey's floor covers it there, so a person climbing it meets the floor.`,
      hints: [
        `Draw a \`void\` on this storey over the flight of \`${v.id}\` that climbs from level ${level}, across its whole width at its head (over its pieces, never the box round a turning stair), clear of the landing beyond its head.`,
      ],
    });
  }
  return out;
}

// ── W_STAIR_TOO_STEEP ───────────────────────────────────────────────────────

/** A length limit as prose: whole mm as is; a quarter inch exactly (an IRC figure) as
 *  `197 mm (7¾ in)`; anything else as `about 197 mm`. */
function limitMm(x: number): string {
  if (Number.isInteger(x)) return `${mm(x)} mm`;
  const quarters = (x / 25.4) * 4;
  if (x >= 25.4 && Math.abs(quarters - Math.round(quarters)) < 1e-9) {
    const q = Math.round(quarters);
    const whole = Math.floor(q / 4);
    const frac = ["", "¼", "½", "¾"][q % 4]!;
    return `${mm(x)} mm (${whole > 0 ? whole : ""}${frac} in)`;
  }
  return `about ${mm(x)} mm`;
}

export const stairTooSteep: LintRule = {
  name: "stair-too-steep",
  family: "stairs",
  layer: "validity",
  category: "suspicious",
  stage: "rooms",
  codes: ["W_STAIR_TOO_STEEP"],
  check(ctx: LintContext): Diagnostic[] {
    // Judged on the storey a flight climbs FROM (`dir up`), against the height up to its next stop: the
    // `dir down` stop above is the same flight.
    const ups = climbing(ctx);
    if (ups.length === 0) return [];
    if (!ctx.ir._heightsAuthored) {
      ctx.skip("no-storey-height");
      return [];
    }
    const out: Diagnostic[] = [];
    for (const v of ups) {
      const rise = riseOf(v, ctx);
      const climb = climbWords(v, ctx, rise);
      const skipped = skipHint(v, ctx);
      const need = minimumRun(rise, ctx.rules, landingGoings(v, ctx.rules.stairMinGoingMm));
      if (need === null) continue;
      const tight = tightFlights(v, ctx.rules);
      if (tight.length > 0) {
        out.push(tooTight(v, tight, ctx, rise));
        continue;
      }
      const run = runLength(v);
      const short = flightsShort(v, rise, ctx.rules, need);
      if (short === "undecided") ctx.skip("block-stair");
      if (short === "undecided") continue;
      if (short === null && run + VERTEX_EPS >= need.run) {
        const steep = steepFlights(v, rise, ctx.rules);
        if (steep.length > 0) out.push(tooTight(v, steep, ctx, rise));
        continue;
      }
      const limits =
        ctx.rules.stairMaxPitchRatio === null ? "riser and going limits come" : "riser, going and pitch limits come";
      const going = mm(Math.ceil(need.going - VERTEX_EPS));
      const joint = steepRedraw(v, ctx, rise);
      const atMost = `at ${limitMm(ctx.rules.stairMaxRiseMm)} a riser at most that is`;
      if (short !== null) {
        // The goings held, on the flights and on the landings (a level one is one going, winders what
        // they earn), and the riser off the last: the sum `need` is judged on.
        const risers = short.held.reduce((n, x) => n + x, landingGoings(v, ctx.rules.stairMinGoingMm) + 1);
        const owed = short.lengthen.length;
        const each = short.lengthen.map((l) => {
          const d = deficitMm(onGrid(l.to, ctx.ir.grid), l.from);
          return `from ${d.available} mm to at least ${d.required} mm`;
        });
        out.push({
          severity: "warning",
          code: "W_STAIR_TOO_STEEP",
          ...ctx.at(v),
          message: `${capitalise(stairName(v, ctx))} is too steep: its flights' ${mm(run)} mm run must climb the ${climb}, and ${atMost} ${need.risers} risers, ${need.goings} goings and ${landingWords(v, ctx.rules.stairMinGoingMm)}, each ${winding(v)}going at least ${going} mm, but the flights hold only ${short.held.join(" + ")} whole goings, which makes ${risers} risers of ${limitMm(rise / risers)} (${owed === 1 ? "1 going" : `${owed} goings`} short).`,
          hints: [
            ...skipped,
            joint !== null
              ? `${joint.text}, or correct the storey \`height\` if it is wrong; the ${limits} from the lint profile (\`--profile\`).`
              : `Lengthen ${owed === 1 ? `one flight of \`${v.id}\` ${each[0]}` : `${owed} flights of \`${v.id}\`, ${each.join(" and ")}`} on every storey it is drawn on (each flight's \`size\`), or correct the storey \`height\` if it is wrong; the ${limits} from the lint profile (\`--profile\`).`,
          ],
        });
        continue;
      }
      const m = deficitMm(need.run, run);
      // The hint's length is one the plan's grid keeps, and so the one whose room was read.
      const long = deficitMm(onGrid(need.run, ctx.ir.grid), run).required;
      out.push({
        severity: "warning",
        code: "W_STAIR_TOO_STEEP",
        ...ctx.at(v),
        message: isBlockStair(v)
          ? `${capitalise(stairName(v, ctx))} is too steep: its flights' ${mm(run)} mm run must climb the ${climb}, and ${atMost} ${need.risers} risers, ${need.goings} goings and ${landingWords(v, ctx.rules.stairMinGoingMm)}, each ${winding(v)}going at least ${going} mm, so ${m.required} mm of flights (${m.short} mm short).`
          : `${capitalise(stairName(v, ctx))} is too steep: its ${mm(run)} mm run must climb the ${climb}, and ${atMost} ${need.risers} risers and ${need.goings} goings of at least ${going} mm, ${an(`${m.required}`)} mm run (${m.short} mm short).`,
        hints: [
          ...skipped,
          isBlockStair(v)
            ? `${joint?.text ?? `Lengthen the flights of \`${v.id}\` to at least ${long} mm between them on every storey it is drawn on (each flight's \`size\`)`}, or correct the storey \`height\` if it is wrong; the ${limits} from the lint profile (\`--profile\`).`
            : `${joint?.text ?? `Lengthen \`${v.id}\` along its flight to at least ${long} mm on every storey it is drawn on (its \`size\`)`}, or correct the storey \`height\` if it is wrong, or draw it as one block stair, \`stair dir up width … { flight … landing … flight … }\`, where a landing replaces one going; flights drawn as separate stairs are still each judged against the whole storey; the ${limits} from the lint profile (\`--profile\`).`,
        ],
      });
    }
    return out;
  },
};

/** `W_STAIR_TOO_STEEP` on flights whose treads are shallower than the least going, or than their riser asks. */
function tooTight(v: RStair, tight: readonly TightFlight[], ctx: LintContext, rise: number): Diagnostic {
  const going = maxOf(tight.map((t) => t.going));
  const capped = going > ctx.rules.stairMinGoingMm;
  const least = `${limitMm(going)}${capped ? `, under the pitch limit at risers of ${limitMm(rise / drawnRisers(v))},` : ""}`;
  const each = tight.map((t) => {
    const n = t.risers - 1;
    return `flight ${t.flight} ${t.unwritten ? "draws" : "climbs"} ${t.risers} risers on its ${mm(t.run)} mm run, ${n === 1 ? "one tread" : `${n} treads`} of ${fmt2(t.run / n)} mm`;
  });
  const grid = ctx.ir.grid;
  const owed = tight.map((t) => ({ ...t, to: onGrid(t.need, grid) }));
  const longer = owed.map((t) => {
    const d = deficitMm(t.to, t.run);
    return `flight ${t.flight} of \`${v.id}\` from ${d.available} mm to at least ${d.required} mm`;
  });
  const lengthen = `${longer.join(" and ")} on every storey it is drawn on (its \`size\`), with the pieces beyond moved so each still touches the next${upperCounts(v, ctx, tight)}`;
  const joint = steepRedraw(v, ctx, rise);
  // The length that keeps the written count is an answer only where that count climbs the storey.
  const risers = drawnRisers(v);
  const need = risersOwed(rise, ctx.rules);
  const few = risers < need;
  const climbs = `the ${risers} risers drawn climb the ${climbWords(v, ctx, rise)} at ${limitMm(rise / risers)} each, and it takes at least ${need}`;
  // Under a pitch cap the storey can ask a longer run than the least going does.
  const flights = flightsOf(v);
  const pieces = flights.map((f, i): PieceAt => {
    const t = owed.find((o) => o.flight === i + 1);
    if (t === undefined) return { at: f.at, size: f.size };
    return { at: f.at, size: runAxis(f) === "y" ? { w: f.size.w, h: t.to } : { w: t.to, h: f.size.h } };
  });
  const more = !few && reportedTooSteep(withFlights(v, pieces, []), rise, ctx.rules);
  const keep = few
    ? joint === null
      ? `Lengthen ${lengthen}, and write more \`risers\` as well: ${climbs}.`
      : `A longer run alone is not enough: ${climbs}.`
    : `${joint === null ? "Lengthen" : "Or, if the risers were counted on the stair, lengthen"} ${lengthen}${more ? "; the storey's own limits then ask for a longer run still" : ""}.`;
  // These alternatives have not been read with a moved door. Preserve them on stairs without one.
  const doors = isBlockStair(v) && hasLandingDoor(ctx, v);
  // A flight too short for the two treads any flight draws may have been meant as one: say how to write that, where
  // the climb still passes on the steps left.
  const short = tight.filter((t) => t.unwritten);
  const one = short.length > 0 && short.every((t) => t.run + VERTEX_EPS >= ctx.rules.stairMinGoingMm);
  const single = withFlights(
    v,
    flights.map((f) => ({ at: f.at, size: f.size })),
    flights.map((_, i) => (short.some((t) => t.flight === i + 1) ? 2 : undefined)),
  );
  const max = ctx.rules.stairDrawnMaxRiseMm;
  const passes =
    one &&
    !reportedTooSteep(single, rise, ctx.rules) &&
    !(max !== null && max > 0 && drawsTooFewRisers(single, rise, max));
  return {
    severity: "warning",
    code: "W_STAIR_TOO_STEEP",
    ...ctx.at(v),
    message: `${capitalise(stairName(v, ctx))} is too steep: ${each.join(", and ")}, where a going of at least ${least} is needed.`,
    hints: [
      ...skipHint(v, ctx),
      ...(joint === null
        ? []
        : [
            `${joint.text}, or correct the storey \`height\` if it is wrong; the limits come from the lint profile (\`--profile\`).`,
          ]),
      ...(!doors || joint === null ? [keep] : []),
      ...(passes && !doors
        ? [
            `Or, if it is a single tread, write \`risers 2\` on ${short.map((t) => `flight ${t.flight}`).join(" and ")} of \`${v.id}\`, on every storey that draws this climb.`,
          ]
        : []),
    ],
  };
}

// ── W_STAIR_RISER_TOO_HIGH ──────────────────────────────────────────────────

/** Where {@link DEFAULT_RULESET}'s `stairDrawnMaxRiseMm` comes from, as the hint names it. The
 *  provenance table (`src/lint/provenance.ts`) is not on the compile path, so the words are held
 *  here and `test/lint-stair-riser-too-high.test.ts` holds them to that table's row. */
export const DRAWN_RISE_SOURCE = "Approved Document K (2013) Table 1.1, a private stair's rise";

const RISE_LIMIT = `the ruleset's \`stairDrawnMaxRiseMm\` (by default 220 mm: ${DRAWN_RISE_SOURCE})`;

/** Does `W_STAIR_TOO_STEEP` report `v` under `rules`? Its own reporting test, with no skip
 *  recorded: a stair it reports is not reported a second time here. */
function reportedTooSteep(v: RStair, rise: number, rules: StairLimits): boolean {
  const need = minimumRun(rise, rules, landingGoings(v, rules.stairMinGoingMm));
  if (need === null) return false;
  if (tightFlights(v, rules).length > 0) return true;
  const short = flightsShort(v, rise, rules, need);
  if (short === "undecided") return false;
  return short !== null || runLength(v) + VERTEX_EPS < need.run || steepFlights(v, rise, rules).length > 0;
}

/**
 * The fewest risers no higher than `max` that climb `rise`: one `ceil` and the float-dust
 * correction {@link minimumRun} makes. The rule's one predicate: a stair is reported when it draws
 * fewer risers than this, and the hint lengthens it to this many, so the two can never disagree.
 */
export function fewestRisers(rise: number, max: number): number {
  let n = Math.max(1, Math.ceil(rise / max));
  if (n > 1 && (n - 1) * max >= rise) n -= 1;
  else if (n * max < rise) n += 1;
  return n;
}

/** The fewest risers that climb `rise` under both rules' limits: `stairMaxRiseMm`, and `stairDrawnMaxRiseMm`
 *  where it is on. */
const risersOwed = (rise: number, rules: StairLimits & { stairDrawnMaxRiseMm: number | null }): number => {
  const max = rules.stairDrawnMaxRiseMm;
  return Math.max(max !== null && max > 0 ? fewestRisers(rise, max) : 0, fewestRisers(rise, rules.stairMaxRiseMm));
};

/** Does `v` draw too few risers for `rise` at `max` a riser? ({@link fewestRisers}) */
export const drawsTooFewRisers = (v: RStair, rise: number, max: number): boolean =>
  drawnRisers(v) < fewestRisers(rise, max);

/** The shortest run (mm) on which a flight draws `t` treads, as the plan resolves it: (t − ½)
 *  goings (where {@link treadCount} rounds up to `t`), rounded up to the plan's `grid`, so the
 *  resolver's snap to the grid keeps it. */
function runForTreads(t: number, grid: number): number {
  const run = (t - 0.5) * TREAD_GOING_MM;
  return grid > 0 ? Math.ceil(run / grid) * grid : run;
}

/** A length the resolver's snap to the plan's `grid` keeps: `run`, or the next grid line past it. */
const onGrid = (run: number, grid: number): number => (grid > 0 ? Math.ceil((run - VERTEX_EPS) / grid) * grid : run);

/** One flight to redraw: `flight` counts from 1 in climbing order (always 1 on a straight stair). */
export interface Redrawn extends PieceMove {
  flight: number;
  /** The flight's run before and after (mm). */
  run: { from: number; to: number };
}

/**
 * The end of flight `i` of `v` that is free to grow: a flight is lengthened away from the landing
 * it meets, so it keeps meeting it. On a block stair's last flight that is
 * its head, unless the stair ends on winders after it; on a first flight, its foot. A flight with a landing at each end cannot grow without
 * moving the stair's other pieces, so it is not offered (`null`). A straight stair grows at its
 * bottom or right edge, so only its `size` changes, as the earlier hint asked. `end` keeps the growth to one
 * end of the stair ({@link GrowEnd}).
 */
function freeEdge(v: RStair, flights: readonly RStair[], i: number, end?: GrowEnd): Side | null {
  const foot = tailEdge(flights[i]!);
  if (!isBlockStair(v)) {
    if (end === undefined) return runAxis(v) === "y" ? "bottom" : "right";
    return end === "tail" ? foot : oppositeSide(foot);
  }
  if (i === v.landings.length) return end === "tail" ? null : oppositeSide(foot);
  return i === 0 && end !== "far" ? foot : null;
}

/** The end of a stair that grows: the end it is entered from on this storey, or the other. */
type GrowEnd = "tail" | "far";

/** `p` lengthened by `d` mm along its run, at edge `e`: the far edge stays where it is. */
function grown(p: PieceAt, axis: "x" | "y", e: Side, d: number): PieceAt {
  const size = axis === "y" ? { w: p.size.w, h: p.size.h + d } : { w: p.size.w + d, h: p.size.h };
  const at = e === "top" ? { x: p.at.x, y: p.at.y - d } : e === "left" ? { x: p.at.x - d, y: p.at.y } : p.at;
  return { at, size };
}

/** `v` with its flights drawn at `pieces`, in climbing order, each with the `risers` it then writes: what
 *  the stair would be once redrawn. */
function withFlights(v: RStair, pieces: readonly PieceAt[], written: ReadonlyArray<number | undefined>): RStair {
  if (!isBlockStair(v)) return { ...v, at: pieces[0]!.at, size: pieces[0]!.size };
  return {
    ...v,
    flights: v.flights.map((f, i) => ({
      ...f,
      at: pieces[i]!.at,
      size: pieces[i]!.size,
      ...(written[i] === undefined ? {} : { risers: written[i]! }),
    })),
  };
}

/**
 * How to redraw `v` so it draws at least `risers` risers and, when `steep` is given, so
 * `W_STAIR_TOO_STEEP` passes it too. A straight stair takes the larger of the two lengths directly.
 * A block grows one tread at a time, each to the free flight
 * ({@link freeEdge}) whose next tread costs the least run, the first on a tie, every flight
 * lengthened away from its landing, and none onto another piece of its own stair, which would refuse the
 * redrawn stair (`E_STAIR_PIECES`), nor into the `landing` mm of floor its own stair is stepped off onto at its
 * foot and head (`W_STAIR_NO_LANDING`): the next tread then goes to another flight. `null` when no flight can grow, when more passes are asked than
 * {@link MAX_RISER_TRIES} allows (a caller's ruleset with next to no riser), or when a length would
 * leave the modelling range: the hint then names no length.
 *
 * A flight that writes its `risers` draws no more treads for being longer: its next riser is written, and
 * costs run only where its treads would fall under `steep`'s least going, so one between two landings can
 * take it too. Where more are written than its run holds, they are first cut to what it holds.
 */
export function redrawFor(
  v: RStair,
  risers: number,
  grid: number,
  landing: number,
  steep?: { rise: number; rules: StairLimits },
  end?: GrowEnd,
  avoid?: Redrawing,
): Redrawing | null {
  const flights = flightsOf(v);
  const from: PieceAt[] = flights.map((f) => ({ at: f.at, size: f.size }));
  const pieces = [...from];
  const runs = flights.map(flightRun);
  const treads = drawnTreads(v);
  const edges = flights.map((_, i) => freeEdge(v, flights, i, end));
  const wrote = flights.map((f) => f._risers);
  const written = [...wrote];
  const now = (): RStair => withFlights(v, pieces, written);
  const least = steep && stairLimitsValid(steep.rules) ? steep.rules.stairMinGoingMm : 0;
  /** The run flight `i` needs for `t` treads. */
  const runFor = (i: number, t: number): number =>
    written[i] === undefined
      ? runForTreads(t, grid)
      : Math.max(runs[i]!, grid > 0 ? Math.ceil((t * least - VERTEX_EPS) / grid) * grid : t * least);
  const landings: readonly PieceAt[] = isBlockStair(v) ? v.landings : [];
  /** Flight `i` drawn `to` mm long, grown at its `end`. */
  const at = (i: number, to: number, end: Side): PieceAt =>
    grown(from[i]!, runAxis(flights[i]!), end, to - flightRun(flights[i]!));
  const clear = ownLandingClear(v, landing);
  /** Would flight `i`, grown at its `end` to `to` mm, stand on another piece of its stair, or cut short the floor
   *  the stair is stepped off onto at its foot or head? One already cut short may stay so, no shorter. */
  const collides = (i: number, to: number, end: Side): boolean => {
    if (to === runs[i]) return false;
    const next = at(i, to, end);
    const r = verticalRect(next);
    const on = (p: PieceAt): boolean => overlapsArea(r, verticalRect(p));
    if (landings.some(on) || pieces.some((p, j) => j !== i && on(p))) return true;
    const drawn = withFlights(
      v,
      pieces.map((p, j) => (j === i ? next : p)),
      written,
    );
    return ownLandingClear(drawn, landing).some((d, k) => d + VERTEX_EPS < clear[k]!);
  };
  const set = (i: number, to: number, t: number): void => {
    if (to !== runs[i]) pieces[i] = at(i, to, edges[i]!);
    runs[i] = to;
    if (written[i] === undefined) treads[i] = treadCount(to);
    else [treads[i], written[i]] = [t, t + 1];
  };
  for (const [i, run] of runs.entries()) {
    if (written[i] === undefined || run + VERTEX_EPS >= treads[i]! * least) continue;
    const t = Math.max(1, Math.floor((run + VERTEX_EPS) / least));
    const to = runFor(i, t);
    const end = edges[i] ?? null;
    if (to !== run && (end === null || collides(i, to, end))) return null;
    set(i, to, t);
  }
  let count = 0;
  const done = (): boolean => {
    const stair = now();
    count = drawnRisers(stair);
    return count >= risers && (steep === undefined || !reportedTooSteep(stair, steep.rise, steep.rules));
  };
  if (!isBlockStair(v) && !done()) {
    // No allocation between flights to search. A tall storey can need more than
    // MAX_RISER_TRIES extra treads, even under the default limits.
    const need = steep && minimumRun(steep.rise, steep.rules);
    if (need === null) return null;
    const to = Math.max(runForTreads(risers - 1, grid), onGrid(Math.ceil((need?.run ?? 0) - VERTEX_EPS), grid));
    if (!(to <= MODEL_RANGE_MM) || treadCount(to) >= MAX_FLIGHT_RISERS) return null;
    set(0, to, treadCount(to));
    if (!done()) return null;
  }
  // A fixed end or a middle flight can still take a written riser for no extra run.
  // Skip only the last such increment that would reproduce the first plan exactly.
  // On a block stair each flight can grow in only one direction, so runs and counts suffice.
  const repeated = (plan: Redrawing): number => {
    let next = 0;
    let match = -1;
    for (let i = 0; i < runs.length; i++) {
      const change = plan.redrawn[next]?.flight === i + 1 ? plan.redrawn[next++] : undefined;
      if (runs[i] !== (change?.run.to ?? flightRun(flights[i]!))) return -1;
      const to = change?.risers?.to ?? wrote[i];
      if (written[i] === to) continue;
      if (match !== -1 || written[i] === undefined || written[i]! + 1 !== to) return -1;
      match = i;
    }
    return match;
  };
  for (let k = 0; !done(); k++) {
    if (k >= MAX_RISER_TRIES) return null;
    let best = -1;
    const skip = avoid && count + 1 === avoid.risers ? repeated(avoid) : -1;
    const cost = (i: number): number => runFor(i, treads[i]! + 1) - runs[i]!;
    const fits = (i: number): boolean => {
      const edge = edges[i] ?? null;
      if (i === skip && cost(i) === 0) return false;
      return edge === null ? cost(i) === 0 : !collides(i, runFor(i, treads[i]! + 1), edge);
    };
    for (let i = 0; i < runs.length; i++)
      if ((written[i] ?? 0) < MAX_FLIGHT_RISERS && (best < 0 || cost(i) < cost(best)) && fits(i)) best = i;
    if (best < 0) return null;
    const to = runFor(best, treads[best]! + 1);
    if (!(to <= MODEL_RANGE_MM)) return null;
    set(best, to, treads[best]! + 1);
  }
  const redrawn = pieces.flatMap((to, i) =>
    runs[i] === flightRun(flights[i]!) && written[i] === wrote[i]
      ? []
      : [
          {
            flight: i + 1,
            from: from[i]!,
            to,
            run: { from: flightRun(flights[i]!), to: runs[i]! },
            ...(wrote[i] === undefined
              ? { impliedRisers: treads[i]! + 1 }
              : { risers: { from: wrote[i]!, to: written[i]! } }),
          },
        ],
  );
  return { redrawn, treads: treads.reduce((n, t) => n + t, 0), risers: drawnRisers(now()) };
}

/** What {@link redrawFor} answers. */
interface Redrawing {
  redrawn: Redrawn[];
  treads: number;
  risers: number;
}

/** A redrawing and whether the plan has room for it: `"unread"` when that was not worked out. */
interface Fitted extends Redrawing {
  room: boolean | "unread";
  /** The voids to lengthen with it. */
  voids: VoidMove[];
  /** It is the redrawing {@link redrawFor} gives first, and no void moves with it. */
  asIs: boolean;
  /** How many stairs the statement draws, all of which an edit to it lengthens. */
  many: number;
  /** It grows at the end its `at` stands for, not at the one its `size` alone moves. */
  back: boolean;
  /** A way beside its new length is left narrower than the walking minimum. */
  tight?: true;
  /** No room, and a void over the stair is one the reader never lengthens. */
  leavesVoid?: true;
  /** A landing door failed its check or could not be checked. */
  door?: true;
}

/** The end a longer `size` alone moves: on a straight stair, the bottom or right edge of the frame it is written
 *  in, which a turned or mirrored component carries to another side of the page. */
function sizeEnd(v: RStair, ctx: LintContext): GrowEnd | undefined {
  if (isBlockStair(v)) return undefined;
  const g = ctx.frameOf(v);
  const along: Side[] = runAxis(v) === "y" ? ["top", "bottom"] : ["left", "right"];
  const to = (["bottom", "right"] as const).map((s) => (g ? actOnSide(g, s) : s)).find((s) => along.includes(s));
  return to === tailEdge(v) ? "tail" : "far";
}

/**
 * {@link redrawFor}, at an end that has room for it (RM9.553): the end `size` alone moves ({@link sizeEnd}; on a
 * block stair, the flights that lengthen least), then growth at one end only, then the same with the voids of the
 * storeys above lengthened over the new head. The first of them that sets off no other rule
 * ({@link redrawReader}) is given; where none does, the first with `room: false`.
 */
function fittedRedraw(
  v: RStair,
  ctx: LintContext,
  risers: number,
  steep?: { rise: number; rules: StairLimits },
): Fitted | null {
  return fitted(v, ctx, (s, end, avoid) =>
    redrawFor(s, risers, ctx.ir.grid, landingDepth(s.width, ctx), steep, end, avoid),
  );
}

/** {@link fittedRedraw} for any redrawing `planAt` one end of a stair. An edit to a statement that draws several
 *  stairs lengthens them all, so there each must have room, at the end that grows in its own frame. */
function fitted(
  v: RStair,
  ctx: LintContext,
  planAt: (s: RStair, end?: GrowEnd, avoid?: Redrawing) => Redrawing | null,
): Fitted | null {
  const at = sizeEnd(v, ctx);
  const first = planAt(v, at);
  if (first === null || first.redrawn.length === 0) return null;
  const all = stairsOf(ctx, v);
  const base = { voids: [], asIs: true, many: all.length, back: false };
  // The run each flight is drawn at names the answer: the stairs of one statement share it.
  const key = first.redrawn.map((r) => `${r.flight} ${r.run.from} ${r.run.to} ${r.risers?.to}`).join();
  const kept = answersOf(ctx, all) as Map<string, Fitted> | undefined;
  const known = kept?.get(key);
  if (known) return known;
  const keep = (plan: Fitted): Fitted => {
    kept?.set(key, plan);
    return plan;
  };
  const unread = (): Fitted =>
    keep({ ...first, ...base, room: "unread", ...(hasLandingDoor(ctx, v) ? { door: true } : {}) });
  const runs = (s: RStair): string =>
    flightsOf(s)
      .map((f) => `${flightRun(f)} ${f._risers}`)
      .join();
  // With varying lengths give each instance its own length, marked unchecked.
  if (all.some((m) => runs(m.v) !== runs(v))) return unread();
  const avoid = isBlockStair(v) && writesRisers(v) ? first : undefined;
  const plans = [{ plan: first, end: at }];
  for (const end of ["tail", "far"] as const) {
    if (end === at) continue;
    const plan = planAt(v, end, avoid);
    if (plan !== null && plan.redrawn.length > 0 && !plans.some((q) => samePlan(q.plan, plan)))
      plans.push({ plan, end });
  }
  const moves = plans.map(({ plan, end }) =>
    all.map((m, i) => {
      if (i === 0) return plan.redrawn;
      const own = sizeEnd(m.v, m.ctx);
      const other = own === "tail" ? "far" : "tail";
      return planAt(m.v, at === undefined ? end : end === at ? own : other, end === at ? undefined : avoid)?.redrawn;
    }),
  );
  const reader = redrawReader(ctx, all);
  let door = false;
  let tight: { plan: Fitted; moves: PieceMove[][] } | undefined;
  for (const withVoid of [false, true])
    for (const [i, { plan: p, end }] of plans.entries()) {
      const each = moves[i]!;
      if (!each.every((m) => m !== undefined)) continue;
      const room = reader.read(each, withVoid);
      if (room === "unread") {
        if (tight) break;
        ctx.skip("hint-budget");
        return unread();
      }
      if (room === "door") {
        door = true;
        continue;
      }
      if (room === null) continue;
      const plan: Fitted = {
        ...p,
        room: true,
        voids: room.voids,
        asIs: i === 0 && room.voids.length === 0,
        many: all.length,
        back: at !== undefined && end !== at,
      };
      if (room.tight) plan.tight = true;
      // A straight stair may still grow at its other end, where no way is narrowed.
      if (room.tight && !isBlockStair(v)) {
        tight ??= { plan, moves: each };
        continue;
      }
      reader.quote(each);
      return keep(plan);
    }
  if (tight) {
    reader.quote(tight.moves);
    return keep(tight.plan);
  }
  const leavesVoid = plans.some((p) => reader.leavesVoid(p.plan.redrawn));
  return keep({ ...first, ...base, room: false, ...(leavesVoid ? { leavesVoid } : {}), ...(door ? { door } : {}) });
}

/** A straight stair drawn `run` mm long, or on the next grid line past it: the least length that answers
 *  `W_STAIR_TOO_STEEP` where the riser the drawing implies asks for no more. */
function fittedRun(v: RStair, ctx: LintContext, run: number): Fitted | null {
  const { grid } = ctx.ir;
  const now = flightRun(v);
  const to = onGrid(run, grid);
  if (!(to > now) || !(to <= MODEL_RANGE_MM) || treadCount(to) >= MAX_FLIGHT_RISERS) return null;
  return fitted(v, ctx, (s, end) => {
    const from: PieceAt = { at: s.at, size: s.size };
    const piece = grown(from, runAxis(s), freeEdge(s, [s], 0, end)!, to - now);
    const then: RStair = { ...s, ...piece };
    return {
      redrawn: [{ flight: 1, from, to: piece, run: { from: now, to } }],
      treads: treadCount(to),
      risers: drawnRisers(then),
    };
  });
}

/** Do two redrawings draw the same pieces? Their texts can agree where they do not: a component's stair is told no place. */
const samePlan = (a: Redrawing, b: Redrawing): boolean =>
  a.redrawn.length === b.redrawn.length &&
  a.redrawn.every((r, i) => {
    const q = b.redrawn[i]!;
    return r.flight === q.flight && pieceText(r.to) === pieceText(q.to) && r.risers?.to === q.risers?.to;
  });

/** The end a stair in a component, or one of several of a statement, grows at, where it is not the end its `size`
 *  alone moves; and the voids to lengthen with it. */
function withVoids(v: RStair, { redrawn, voids, asIs, many, back: atEnd }: Fitted): string {
  const parts: string[] = [];
  if (many > 1) {
    const { from, to } = redrawn[0]!.run;
    if (atEnd) parts.push(`, with its \`at\` ${pasted(to - from)} mm less along the flight`);
    const levels = [...new Set(voids.map((o) => o.level))];
    if (levels.length > 0)
      parts.push(`, and every \`void\` over them on level ${levels.map(fmt0).join(" and ")} to cover its new length`);
    return parts.join("");
  }
  if (!asIs && v._instance !== undefined && !isBlockStair(v)) {
    const { from, to } = redrawn[0]!;
    const back = to.at.x !== from.at.x || to.at.y !== from.at.y;
    const side = runAxis(v) === "y" ? (back ? "top" : "bottom") : back ? "left" : "right";
    parts.push(` at its end toward the ${side} of the page`);
  }
  for (const o of voids)
    parts.push(
      o.instance === undefined
        ? `, and the \`void\` over it on level ${fmt0(o.level)} from \`${pieceText(o.from)}\` to \`${pieceText(o.to)}\``
        : `, and the \`void\` over it on level ${fmt0(o.level)} to cover its new length`,
    );
  return parts.join("");
}

/** Only an actual landing door needs a checked redraw even when the room budget runs out. */
const withhold = (plan: Fitted): boolean => plan.room === false || plan.door === true;

/** What a hint opens on where no end of `v` has room for the run it needs. */
function noRoom(v: RStair, { redrawn, leavesVoid, many, door, room }: Fitted): string {
  if (door)
    return `Replan the flights of \`${v.id}\` so the landings stay clear and each landing door fits its wall and clears the roof and ceiling${room === "unread" ? UNREAD : ""}`;
  const need = isBlockStair(v)
    ? redrawn.map((r) => `${mm(r.run.to)} mm on flight ${r.flight}`).join(" and ")
    : `${an(mm(redrawn[0]!.run.to))} mm run`;
  if (many > 1)
    return `Make room for all ${many} stairs the statement of \`${v.id}\` draws first: each needs ${need}, and longer at either end one of them would take a landing or the way past it, or meet a wall, a door's swing, the floor above or a roof`;
  return `Make room for \`${v.id}\` first: it needs ${need}, and longer at either end it would take a landing or the way past it, or meet a wall, a door's swing, the floor above or a roof. Move it, or what stands past one of its ends${leavesVoid ? ", or extend the `void` above over its new length" : ""}`;
}

/** Said after a redrawing whose room was not worked out. */
const UNREAD = " (whether a landing stays clear past the end that grows was not checked)";

/** What a hint adds on a redrawing whose room was not worked out, or that narrows a way beside the stair. */
const caveat = (ctx: LintContext, { room, tight }: Fitted): string =>
  room === "unread"
    ? UNREAD
    : tight
      ? ` (the way beside its new length is left narrower than ${mm(ctx.rules.minPathClearWidthMm)} mm: check that nobody has to pass there)`
      : "";

const sizeText = (p: PieceAt): string => `size ${pasted(p.size.w)}x${pasted(p.size.h)}`;

const pieceText = (p: PieceAt): string => `at (${pasted(p.at.x)},${pasted(p.at.y)}) ${sizeText(p)}`;

/** The redrawing as the hint quotes it: every statement to change, as it is and as it becomes, so
 *  pasting it is the whole fix (a flight lengthened toward the floor it stands on moves its `at`).
 *  A stair inside a `place` is written in its component's frame, not the plan's, so its statements
 *  cannot be quoted from the resolved plan: the hint names each flight's run instead. So it does for a
 *  statement that draws several, which one quoted `at` would pile up. */
function redrawText(v: RStair, ctx: LintContext, { redrawn, many }: Pick<Fitted, "redrawn" | "many">): string {
  const statement = many > 1 ? `in the one statement that draws ${many} such stairs` : "";
  const shared =
    ctx.building.shaftNeighbours?.get(v.id)?.shared && redrawn.some((r) => r.risers && r.risers.from !== r.risers.to);
  const inside = v._instance !== undefined;
  const where = [...(inside ? [`in the component placed as \`${v._instance}\``] : []), statement]
    .filter(Boolean)
    .join(", ");
  if (where && redrawn.some((r) => r.risers)) {
    const each = redrawn.map((r) => {
      const grow = r.run.to === r.run.from ? "" : `lengthen it from ${pasted(r.run.from)} mm to ${pasted(r.run.to)} mm`;
      if (!r.risers || r.risers.from === r.risers.to) return `on flight ${r.flight} of \`${v.id}\` ${grow}`;
      return `on flight ${r.flight} of \`${v.id}\` write \`risers ${r.risers.to}\` for \`risers ${r.risers.from}\`${grow && ` and ${grow}`}`;
    });
    if (shared)
      return `First take the stair out of the shared \`component\` and write it separately on each \`level\`, keeping the same id and each stop's direction. Then ${each.join(", and ")} (each flight away from its landing)`;
    return `${capitalise(each.join(", and "))} (each flight away from its landing, ${where})`;
  }
  if (where) {
    const runs = redrawn.map((r) => `from ${pasted(r.run.from)} mm to ${pasted(r.run.to)} mm`);
    return isBlockStair(v)
      ? `Lengthen ${redrawn.map((r, i) => `flight ${r.flight} of \`${v.id}\` ${runs[i]}`).join(" and ")} (each away from its landing, ${where})`
      : `Lengthen \`${v.id}\` along its flight ${runs[0]} (its \`size\`, ${where})`;
  }
  if (!isBlockStair(v)) {
    const r = redrawn[0]!;
    const moved = r.to.at.x !== r.from.at.x || r.to.at.y !== r.from.at.y;
    return `Redraw \`${v.id}\` from \`${moved ? pieceText(r.from) : sizeText(r.from)}\` to \`${moved ? pieceText(r.to) : sizeText(r.to)}\``;
  }
  return `Redraw ${redrawn.map((r) => `flight ${r.flight} of \`${v.id}\` from \`flight ${pieceText(r.from)}${r.risers ? ` risers ${r.risers.from}` : ""}\` to \`flight ${pieceText(r.to)}${r.risers ? ` risers ${r.risers.to}` : ""}\``).join(", and ")}`;
}

/** If only the arrival specifies a count, changing a run can still change that count. */
function upperCounts(v: RStair, ctx: LintContext, lengthened?: readonly TightFlight[]): string {
  if (!isBlockStair(v)) return "";
  const above = climbsTo(v, ctx.building.shaftNeighbours?.get(v.id));
  if (above?.run.kind !== "stair" || above.run.dir !== "down" || !isBlockStair(above.run)) return "";
  const upper = above.run.flights;
  const match = lengthened
    ? lengthened.some((t) => t.unwritten && upper[t.flight - 1]?.risers !== undefined)
    : upper.some((f, i) => f.risers !== undefined && v.flights[i]?.risers === undefined);
  return match
    ? `, and on level ${above.level} update each written \`risers\` to match the new count for that flight on level ${ctx.ir.level}`
    : "";
}

/** The storeys a redrawing of `v` is for. The stops of a shaft share their rectangles, but a written count is
 *  one climb's: where the stair climbs on past this one, the other climb keeps its own. */
function redrawnOn(v: RStair, ctx: LintContext): string {
  const near = ctx.building.shaftNeighbours?.get(v.id);
  if (!writesRisers(v)) return "on every storey it is drawn on";
  if (near?.above?.run.kind === "stair" && near.above.run.dir === "up")
    return `on every storey it is drawn on, the \`risers\` only on level ${ctx.ir.level} where this climb starts`;
  return near?.below?.run.kind === "stair" && near.below.run.dir === "up"
    ? "on every storey it is drawn on, the `risers` only on the two storeys this climb joins"
    : "on every storey it is drawn on";
}

/** One climb can have two spellings: one stop writes a count the other draws from the run.
 * Quote the counted statement first, since the uncounted one is its prefix. Where the same
 * rectangle would still match both copies, name the edits by flight and level instead. */
function redrawAdvice(v: RStair, ctx: LintContext, plan: Fitted): string {
  const near = ctx.building.shaftNeighbours?.get(v.id);
  const above = near?.above;
  const upper = above?.run;
  const { redrawn } = plan;
  if (above && upper?.kind === "stair" && upper.dir === "down" && isBlockStair(upper) && isBlockStair(v)) {
    const written = (r: Redrawn) => upper.flights[r.flight - 1]?.risers;
    if (redrawn.some((r) => written(r) !== r.risers?.from)) {
      const bottom = ctx.ir.level;
      const top = above.level;
      const placed = v._instance !== undefined || upper._instance !== undefined || plan.many > 1;
      const edits = redrawn.map((r) => {
        const count = r.risers?.to ?? r.impliedRisers!;
        const name = `flight ${r.flight} of \`${v.id}\``;
        if (placed || r.run.from === r.run.to || near?.below) {
          const grow =
            r.run.from === r.run.to
              ? ""
              : `lengthen it away from its landing to ${pasted(r.run.to)} mm on every storey and `;
          return `on ${name}, ${grow}write \`risers ${count}\` on levels ${bottom} and ${top} only`;
        }
        const clause = (n?: number) => (n === undefined ? "" : ` risers ${n}`);
        const edit = (level: string, from: number | undefined, to: number | undefined) =>
          `on ${level} from \`flight ${pieceText(r.from)}${clause(from)}\` to \`flight ${pieceText(r.to)}${clause(to)}\``;
        if (written(r) === r.risers?.from)
          return `redraw ${name} ${edit(`levels ${bottom} and ${top}`, r.risers?.from, r.risers?.to)}`;
        const low = edit(`level ${bottom}`, r.risers?.from, r.risers?.to);
        const high = edit(`level ${top}`, written(r), written(r) === undefined ? r.risers?.to : count);
        return `redraw ${name} ${written(r) === undefined ? low + " and " + high : high + " and " + low}`;
      });
      return capitalise(edits.join(", and ")) + withVoids(v, plan);
    }
  }
  return `${redrawText(v, ctx, plan)}${withVoids(v, plan)} ${redrawnOn(v, ctx)}`;
}

/** Where the riser limit's run comes from, in the words both rules' hints use. */
const NOMINAL_GOING = `the drawing draws one tread for every ${TREAD_GOING_MM} mm of a flight's run (its nominal going, whatever the storey)`;

/** Where `v`'s own tread count comes from: {@link NOMINAL_GOING}, or the `risers` its flights write. */
const countSource = (v: RStair): string => {
  if (!writesRisers(v)) return NOMINAL_GOING;
  return flightsOf(v).every((f) => f._risers !== undefined)
    ? "the count written on each flight"
    : `the count written on a flight; a flight that writes none draws one tread for every ${TREAD_GOING_MM} mm of its run`;
};

/**
 * How `W_STAIR_TOO_STEEP`'s hint opens on a stair whose drawing also draws too few risers
 * ({@link drawsTooFewRisers}): one redrawing long enough for both rules, so pasting it never raises
 * the other with a longer ask (ruled on PR #736); the hint's own alternatives follow it. `null`
 * when the hint's own words stand: no redrawing is found, or the riser rule is off or does not bind and either
 * the stair is a block one or its `size` alone, made that much longer, has room. Where the readings ran out before
 * the room was worked out, the text ends on {@link UNREAD}.
 * A stair that writes `risers` always opens with one: its steps are counted, so a longer run alone would
 * not say how many to write.
 */
export function steepRedraw(v: RStair, ctx: LintContext, rise: number): { text: string; room: boolean } | null {
  const max = ctx.rules.stairDrawnMaxRiseMm;
  const limits = { rise, rules: ctx.rules };
  const written = writesRisers(v);
  const match = upperCounts(v, ctx);
  const noLength = { text: `Replan \`${v.id}\` to meet both the going and riser limits${match}`, room: false };
  // A count on the arrival needs an exact redraw even if the drawn-rise limit
  // alone would allow the lower stop to keep its current number of treads.
  if (written || match) {
    const need = risersOwed(rise, ctx.rules);
    const plan = fittedRedraw(v, ctx, need, limits);
    // When the lower stop already gives enough risers, a longer run can keep them.
    if (plan === null) return !written || drawnRisers(v) < need || hasLandingDoor(ctx, v) ? noLength : null;
    if (withhold(plan)) return { text: noRoom(v, plan) + match, room: false };
    return {
      text: `${redrawAdvice(v, ctx, plan)}, so it climbs on ${plan.risers} risers of ${limitMm(rise / plan.risers)}${caveat(ctx, plan)}`,
      room: true,
    };
  }
  if (max === null || !(max > 0) || !drawsTooFewRisers(v, rise, max)) {
    // The rule's own length is enough. An end is named only where the one that `size` alone moves has no room.
    // A block stair's flights share the length as the author likes, so its hint names none, and none is read.
    if (isBlockStair(v)) return null;
    const need = minimumRun(rise, ctx.rules, 0);
    if (need === null) return null;
    // The least whole millimetre, and then the grid's next line: the length that is read is the one quoted.
    const plan = fittedRun(v, ctx, Number(deficitMm(need.run, flightRun(v)).required));
    if (plan === null) return noLength;
    if (plan.asIs && plan.room !== false) {
      const said = caveat(ctx, plan);
      const to = pasted(plan.redrawn[0]!.run.to);
      return said
        ? {
            text: `Lengthen \`${v.id}\` along its flight to at least ${to} mm on every storey it is drawn on (its \`size\`)${said}`,
            room: true,
          }
        : null;
    }
    if (!plan.room) return { text: noRoom(v, plan), room: false };
    return {
      text: `${redrawText(v, ctx, plan)}${withVoids(v, plan)} on every storey it is drawn on${caveat(ctx, plan)}`,
      room: true,
    };
  }
  const plan = fittedRedraw(v, ctx, fewestRisers(rise, max), limits);
  if (plan === null) return noLength;
  if (withhold(plan)) return { text: noRoom(v, plan), room: false };
  return {
    text: `${redrawAdvice(v, ctx, plan)}, so it draws ${plan.treads} treads and climbs on ${plan.risers} risers of ${limitMm(rise / plan.risers)}: long enough for the going limit and for the riser the drawing implies (${NOMINAL_GOING}; the ruleset's \`stairDrawnMaxRiseMm\` is ${limitMm(max)})${caveat(ctx, plan)}`,
    room: true,
  };
}

/**
 * The same limit on the `steps` of an `outdoor` surface (card RM9.432), where their height is known ({@link stepsHeight}):
 * that height over the risers the clause writes, by the one predicate {@link fewestRisers}.
 */
function stepsTooHigh(ctx: LintContext, max: number): Diagnostic[] {
  const hits = ctx.ir.elements.flatMap((e) => {
    const o = e as ROutdoor;
    const h = e.kind === "outdoor" && o.steps ? stepsHeight(ctx.ir, o, o.steps) : "no-height";
    if (typeof h === "string") return [];
    const need = fewestRisers(h.drop, max);
    return o.steps!.risers < need ? [{ o, s: o.steps!, h, need }] : [];
  });
  // Named by place (reach -1), which reads no room.
  const names = surfaceNames(
    ctx,
    hits.map((x) => x.o),
    -1,
  );
  return hits.map(({ o, s, h, need }) => {
    const ground = h.from === "ground";
    const wrong = ground ? "the site's `ground`" : "`drop`";
    const fix =
      need <= MAX_STEP_RISERS
        ? `Write \`risers ${need}\` in the \`steps\` of \`${o.id}\`: each riser of ${limitMm(h.drop / need)}, and one more tread for each riser added`
        : `One flight takes at most ${MAX_STEP_RISERS} risers: give \`${o.id}\` a lower landing with \`steps\` of its own, and write \`drop\` on both, each its part of the height (a landing's own level is not worked out)`;
    const datum = ground ? ctx.building.datumLevelMissing : undefined;
    return cite(ctx.rules, "stairDrawnMaxRiseMm", {
      severity: "warning",
      code: "W_STAIR_RISER_TOO_HIGH",
      ...ctx.at(o),
      message: `The steps of ${names.get(o)!} go ${s.dir} ${mm(h.drop)} mm${ground ? ", from this storey's floor to the site's `ground`," : ""} on ${s.risers} risers of ${limitMm(h.drop / s.risers)}, above ${limitMm(max)}: at ${limitMm(max)} a riser that height takes ${need} risers.`,
      hints: [
        ...(datum !== undefined
          ? [
              `Write \`datum level ${fmt0(datum)}\` beside the \`level\` blocks if the \`ground\` is measured from that storey's floor: without it, it is measured from the lowest storey's.`,
            ]
          : []),
        ...(ground
          ? [
              `Write \`drop <mm>\` in the \`steps\` of \`${o.id}\`, their own height, if they end on a lower deck or landing and not on the ground.`,
            ]
          : []),
        `${fix}; or correct ${wrong} if it is wrong; the limit is ${RISE_LIMIT}.`,
      ],
    });
  });
}

/**
 * The riser a stair's drawing implies, against its storey (product roadmap RM1.2a, backlog ST.1).
 * The plan draws each flight with {@link treadCount} treads, a nominal {@link TREAD_GOING_MM} mm
 * going whatever the storey, or one fewer than the `risers` the flight writes, and the 3D preview climbs the storey on those treads, so the drawing
 * itself states a riser: the storey height over {@link drawnRisers}, winder lines counted. Fewer
 * risers than {@link fewestRisers} at `stairDrawnMaxRiseMm` is reported. `W_STAIR_TOO_STEEP` judges
 * the run against the shortest run that climbs the storey, never the treads a run draws, so a run it
 * passes can still draw too few treads (`examples/two-storey` drew 10 on its 2900 mm flight: 11
 * risers of 245 mm). A stair `W_STAIR_TOO_STEEP` reports is left to it, and its hint then quotes
 * the redrawing that answers both ({@link steepRedraw}): one stair gets one warning.
 *
 * Judged as `W_STAIR_TOO_STEEP` is judged: a `dir up` flight, on the storey it climbs from, where
 * the plan authors a height (otherwise the coverage report says the stair checks skipped it). The
 * tread count is the stair's model, not a sheet mark: the drawing and the 3D both read it, so a
 * change to {@link treadCount} changes every stair and moves this rule.
 */
export const stairRiserTooHigh: LintRule = {
  name: "stair-riser-too-high",
  family: "stairs",
  layer: "validity",
  category: "suspicious",
  stage: "rooms",
  codes: ["W_STAIR_RISER_TOO_HIGH"],
  check(ctx: LintContext): Diagnostic[] {
    const max = ctx.rules.stairDrawnMaxRiseMm;
    if (max === null || !(max > 0)) return [];
    const out = stepsTooHigh(ctx, max);
    const ups = climbing(ctx);
    if (ups.length === 0) return out;
    if (!ctx.ir._heightsAuthored) {
      ctx.skip("no-storey-height");
      return out;
    }
    for (const v of ups) {
      const rise = riseOf(v, ctx);
      if (!(rise > 0)) continue;
      const climb = climbWords(v, ctx, rise);
      if (!drawsTooFewRisers(v, rise, max)) continue;
      if (stairLimitsValid(ctx.rules) && reportedTooSteep(v, rise, ctx.rules)) continue;
      const treads = drawnTreads(v);
      const risers = drawnRisers(v);
      const winders = winderRisers(v);
      const drawn = treads.reduce((n, t) => n + t, 0);
      const need = fewestRisers(rise, max);
      const run = runLength(v);
      const block = isBlockStair(v);
      const counted = block
        ? winders > 0
          ? `one per tread, one at each flight's head and ${winders} across its winders${v.landings.at(-1)?.exit === undefined ? "" : ", the last onto the floor above"}`
          : "one per tread and one at each flight's head"
        : "one per tread and one at the flight's head";
      const what = block
        ? `draws ${treads.join(" + ")} treads on its flights' ${mm(run)} mm run, so it climbs the ${climb} on ${risers} risers (${counted})`
        : `draws ${drawn} treads on its ${mm(run)} mm run, so it climbs the ${climb} on ${risers} risers (${counted})`;
      const why = `${countSource(v)}, and at ${limitMm(max)} a riser ${climbsTo(v, ctx.building.shaftNeighbours?.get(v.id))?.skips ? "that climb" : "the storey"} takes ${need} risers`;
      const plan = fittedRedraw(v, ctx, need, writesRisers(v) ? { rise, rules: ctx.rules } : undefined);
      const fix =
        plan === null
          ? writesRisers(v)
            ? `Write more \`risers\` on the flights of \`${v.id}\`, each long enough for its treads, on every storey that draws this climb, or correct the storey \`height\` if it is wrong`
            : `Lengthen ${block ? `the flights of \`${v.id}\`` : `\`${v.id}\` along its flight`} on every storey it is drawn on (every ${TREAD_GOING_MM} mm of a flight's run draws one more tread)${upperCounts(v, ctx)}, or correct the storey \`height\` if it is wrong`
          : withhold(plan)
            ? `${noRoom(v, plan)}${upperCounts(v, ctx)}${block ? "" : ", or draw it as one block stair turned at a landing"}, or correct the storey \`height\` if it is wrong`
            : `${redrawAdvice(v, ctx, plan)}, so it draws ${plan.treads} treads and climbs on ${plan.risers} risers of ${limitMm(rise / plan.risers)}${caveat(ctx, plan)}, or correct the storey \`height\` if it is wrong`;
      out.push(
        cite(ctx.rules, "stairDrawnMaxRiseMm", {
          severity: "warning",
          code: "W_STAIR_RISER_TOO_HIGH",
          ...ctx.at(v),
          message: `${capitalise(stairName(v, ctx))} ${what} of ${limitMm(rise / risers)}, above ${limitMm(max)}: ${why}.`,
          hints: [...skipHint(v, ctx), `${fix}; the limit is ${RISE_LIMIT}.`],
        }),
      );
    }
    return out;
  },
};

/** The landings between a stair's flights: none on a straight stair. */
export const landingCount = (v: RStair): number => (isBlockStair(v) ? v.landings.length : 0);

/** A stair's landings as the message counts them: the winders with the goings they stand in for on
 *  the walking line, since a winder's own tread is never held to the going minimum. */
const landingWords = (v: RStair, going: number): string => {
  if (!isBlockStair(v)) return "0 landings";
  const level = v.landings.filter((l) => l.winders === undefined).length;
  const winders = v.landings.reduce((n, l) => n + (l.winders ?? 0), 0);
  const credit = landingGoings(v, going) - level;
  const levelWords = level === 1 ? "a landing" : `${level} landings`;
  if (winders === 0) return levelWords;
  const winderWords = `${winders} winders, which stand in for ${credit === 1 ? "1 going" : `${credit} goings`} on the walking line`;
  return level === 0 ? winderWords : `${levelWords} and ${winderWords}`;
};

/** `"flight "` on a stair with winders, so the going minimum the message states reads as the
 *  flights' own and never as a winder's: a winder tapers to nothing at its inner corner. */
const winding = (v: RStair): string =>
  isBlockStair(v) && v.landings.some((l) => l.winders !== undefined) ? "flight " : "";

// ── W_FURNITURE_ON_STAIR ────────────────────────────────────────────────────

/** Floor a flight claims: its whole footprint, a landing between a block stair's flights (`mid`),
 *  or one of the landings it owes. */
export interface StairZone {
  sf: StairFacts;
  where: "flight" | "mid" | "foot" | "head";
  rect: BBox;
  /** The landing's index in `sf.landings`; absent for a piece of the stair itself. */
  landing?: number;
  /** The piece's index in climbing order; absent for a landing the stair owes. */
  piece?: number;
}

/**
 * The floor `f`'s stairs claim, one stair after another, each flight before its head landing and
 * that before its foot. A landing is read only as deep as its floor stands clear
 * (`landingBlock`, as {@link swingHit} reads it): what stands behind the wall that cuts a
 * landing short is not on it. A landing a curved wall stands near is not judged.
 *
 * `finish`'s furnish stage keeps off all of it. {@link furnitureOnStair} reads the same zones with
 * the flight bounded by headroom, so the stage never proposes a position the rule would report.
 */
export function stairZones(f: StoreyStairs): StairZone[] {
  return f.stairs.flatMap((sf) => {
    // In climbing order, so a flight is every other piece from the first.
    const flights = piecesOf(sf.v).map(
      (rect, i): StairZone => ({ sf, where: i % 2 === 0 ? "flight" : "mid", rect, piece: i }),
    );
    const landing = (end: "foot" | "head"): StairZone[] =>
      sf.landings.flatMap((l, i): StairZone[] => {
        const b = sf.blocks[i]!;
        if (l.end !== end || b === "curved") return [];
        const clear = Math.min(sf.needs[i]!, b?.depth ?? sf.needs[i]!);
        return clear > 1 ? [{ sf, where: end, landing: i, rect: beyond(l.rect, l.edge, clear, l.width) }] : [];
      });
    return [...flights, ...landing("head"), ...landing("foot")];
  });
}

/**
 * The floor {@link furnitureOnStair} reads on `ctx`'s storey: {@link stairZones}, each flight cut to
 * the part with less than {@link STAIR_HEADROOM_MM} over the floor ({@link lowParts}). `null` when the
 * storey has no stair or its stair facts are over budget (`factsFor` files the skip). Shared with
 * `repair`, which moves a piece off exactly the floor the rule reports it on (RM9.11).
 */
export function onStairZones(ctx: LintContext): StairFloor | null {
  let kept = STAIR_FLOOR.get(ctx.verticals);
  if (kept === undefined) {
    kept = readStairFloor(ctx);
    STAIR_FLOOR.set(ctx.verticals, kept);
  } else if (kept === null && ctx.verticals.some((v) => v.kind === "stair")) ctx.skip("stair-budget");
  return kept;
}

interface StairFloor {
  f: StoreyStairs;
  zones: StairZone[];
}

/** {@link onStairZones} per storey, by its runs: a hint asks on a context of its own, and pays for no second read. */
const STAIR_FLOOR = new WeakMap<LintContext["verticals"], StairFloor | null>();

function readStairFloor(ctx: LintContext): StairFloor | null {
  const f = factsFor(ctx);
  if (f === null) return null;
  const low = new Map<StairFacts, Array<BBox | null>>();
  for (const sf of f.stairs) {
    const { v, well } = sf;
    // The total, the count below each turn and the individual counts each read the pieces.
    if (!well && isBlockStair(v) && !charge(f, 3 * (v.flights.length + v.landings.length))) {
      ctx.skip("stair-budget");
      return null;
    }
    low.set(sf, lowParts(sf, STAIR_HEADROOM_MM, ctx));
  }
  const zones = stairZones(f).flatMap((z): StairZone[] => {
    if (z.piece === undefined) return [z];
    const rect = low.get(z.sf)![z.piece];
    return rect ? [{ ...z, rect }] : [];
  });
  return { f, zones };
}

/** Does zone `z` read a piece of `category`? A flight or a hole is read whatever stands on it; a
 *  landing, only a piece at the cut plane's body layer (a rug on it is walked on). */
export function zoneReads(z: StairZone, category: string): boolean {
  return z.where === "flight" || (z.where === "mid" && z.sf.well) || cutPlaneLayer(category) === "body";
}

/**
 * `W_FURNITURE_ON_STAIR` (issue #364): a piece standing on a flight's footprint or on a landing the
 * flight owes (Approved Document K 1.21b: landings are kept clear of permanent obstructions [V]).
 *
 * On a storey the flight rises from, only the part with less than {@link STAIR_HEADROOM_MM} over
 * the floor is read. On a rising block, {@link lowParts} counts drawn risers. The
 * height is the one the stair climbs ({@link riseOf}), a storey being 3000 mm (`STOREY_HEIGHT`) when the plan
 * authors none, a default that can only narrow what is judged. A stairwell (a flight coming down, or arriving from below) is a
 * hole, so all of its footprint is read. Any landing, between the flights or at either end, reads
 * only a piece at the cut plane's body layer: a rug on it is walked on, a wall cabinet beside it
 * hangs above it. A stairwell has no landing to walk on. One warning per piece and
 * stair, at the first zone it stands on. Past the storey's `MAX_STAIR_WORK` it declines, as
 * the stair rules do.
 */
export const furnitureOnStair: LintRule = {
  name: "furniture-on-stair",
  // The furniture family, not `stairs`: `validate`'s `next` yields a fixtures-stage finding to a
  // stair-safety code (`STAIR_SAFETY_CODES`, PS7.10), and this is one: a stair with no landing is
  // fixed before the sofa on it. The rule lives here for the facts it shares.
  family: "furniture",
  layer: "validity",
  category: "suspicious",
  stage: "fixtures",
  codes: ["W_FURNITURE_ON_STAIR"],
  check(ctx: LintContext): Diagnostic[] {
    if (ctx.furniture.length === 0) return [];
    const read = onStairZones(ctx);
    if (read === null) return [];
    const { f, zones } = read;
    if (!charge(f, ctx.furniture.length * zones.length)) {
      ctx.skip("stair-budget");
      return [];
    }
    if (f.stairs.some((sf) => sf.headUnread)) ctx.skip("block-stair");
    const out: Diagnostic[] = [];
    pieces: for (const piece of ctx.furniture) {
      const foot = rectOf(piece);
      for (const sf of f.stairs) {
        let footprint: BBox = foot;
        let hit: StairZone | undefined;
        for (const z of zones) {
          if (z.sf !== sf || !zoneReads(z, piece.category) || !rectsOverlap(foot, z.rect)) continue;
          if (piece.poly) {
            if (!charge(f, 8 * piece.poly.length)) {
              ctx.skip("stair-budget");
              break pieces;
            }
            const bounds = clippedFootprintBounds(piece.poly, z.rect);
            if (!bounds || !rectsOverlap(bounds, z.rect)) continue;
            footprint = bounds;
          }
          hit = z;
          break;
        }
        if (hit === undefined) continue;
        const name = pieceName(piece);
        const r = hit.rect;
        const span = `x ${mm(r.x)}–${mm(r.x + r.w)}, y ${mm(r.y)}–${mm(r.y + r.h)}`;
        const stair = stairName(sf.v, ctx);
        const { ox, oy } = rectOverlapAmounts(footprint, r);
        const covered = `Furniture "${name}" stands on ${stair}: it covers ${mm(ox)} × ${mm(oy)} mm of`;
        out.push({
          severity: "warning",
          code: "W_FURNITURE_ON_STAIR",
          ...ctx.at(piece),
          message:
            hit.where === "flight"
              ? `${covered} ${sf.well ? "the stairwell" : `the flight, where less than ${mm(STAIR_HEADROOM_MM)} mm of headroom is left`}.`
              : hit.where === "mid"
                ? `${covered} ${sf.well ? "the stairwell" : endsOn(sf.v, hit.piece!) ? "the winders it ends on" : "a landing between the flights"}.`
                : `Furniture "${name}" stands on the landing at the ${hit.where} of ${stair}: a landing as long as the flight is wide, ${mm(sf.needs[hit.landing!]!)} mm, stays clear of furniture.`,
          hints: [
            hit.where === "flight"
              ? `Move or resize it so it clears ${sf.well ? `the stairwell of \`${sf.v.id}\`` : `the part of \`${sf.v.id}\` with too little headroom to stand under`} (${span}), or move the stair.`
              : hit.where === "mid"
                ? `Move or resize it so it clears ${sf.well ? "the stairwell" : endsOn(sf.v, hit.piece!) ? "the winders" : "the landing"} of \`${sf.v.id}\` (${span}), or move the stair.`
                : `Move or resize it so it clears the floor beyond the ${hit.where} of \`${sf.v.id}\` (${span}), or move the stair.`,
          ],
        });
      }
    }
    return out;
  },
};

const capitalise = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
