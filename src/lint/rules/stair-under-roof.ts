/**
 * A stair that arrives under the roof of a storey below (product roadmap RM9.298) or under its own storey's (RM9.533):
 * one finding per stair, read on the storey where it arrives.
 *
 *  - `W_STAIR_PAST_ROOF`: the stair, or the void over it, goes more than 1 mm past a line where that roof meets
 *    this floor, the line `describe --facts headroom` names (and `W_ROOM_PAST_ROOF`), a wing's roof that
 *    runs into that one included: there is no headroom there at all. The message says how far past. A stair and its void are one finding, and no fix is offered (where a stair goes is the author's).
 *  - `W_STAIR_HEADROOM_LOW`: otherwise, the roof's own height at its head, where the top step meets this floor,
 *    is below the ruleset's `stairHeadroomMm`. Under a roof that declares no lining the height is read to its
 *    outer surface, an upper limit, so a figure under the limit is under it for certain; a figure over it says
 *    nothing, and nothing is said. Where that roof is below the limit everywhere inside its wall centrelines (as
 *    far as it is carried; a mono-pitch is higher at its outer edge), no move under it helps, so the message and
 *    the first hint say so and name the clauses that shape the surface read ({@link raiseWords}).
 *
 * **What is read.** The stairs the building context's roofs reader read (`BuildingContext.stairRoofs`,
 * `src/analyze/stair-headroom.ts`, the reading `describe --facts stairs` prints as `under_roof`). A stair two
 * roofs stand over, or one some of which no single roof covers, is a coverage skip (`stair-roof-unclear`), never
 * a guess; one a roof with no planes (an eaves outline) keeps the roof below from is `roof-outline`, the reason
 * the `headroom` fact gives a room there; past the step budget, `roof-line-budget`. A storey no stair arrives on (read off the shaft's stops,
 * `shaftNeighbours`, which the context already holds) is left before the roofs are asked for: it reads, skips and
 * costs nothing, so its coverage and the steps `lint()` notes are what they were without this rule.
 *
 * The height judged is the roof's own at the head: where only the storey's clear height under a storey above is
 * below the limit (the cap `under_roof` applies), that is not the roof's doing and not this rule's to report.
 * The headroom the warning prints is the capped one, `under_roof`'s: the true headroom there, which is lower
 * than the roof's height when the cap binds, and so below the limit too. It is given in hundredths of a
 * millimetre ({@link heightWords}), or left out where no hundredth under the limit is true, so it can differ from
 * the fact, which is rounded to the nearest 0.001 mm.
 *
 * The headroom of the flight on the storey it climbs from is not read here.
 */

import type { Diagnostic } from "../../diagnostics.js";
import { arrivalsOn, type PastLine, type StairArrival, type StairUnderRoof } from "../../analyze/stair-headroom.js";
import type { CarriedRoof, FloorLine } from "../../analyze/carried-roof.js";
import { planeOf } from "../../geometry/roof-plane.js";
import type { RRoof, RStair } from "../../ir.js";
import { capFirst } from "../../naming.js";
import { atDblDig, fmt2, plainDigits } from "../../num-format.js";
import type { LintContext, LintRule, StairRoofs } from "../context.js";
import { cite } from "../rule-ref.js";
import { landingDepth } from "../stair-facts.js";
import { stairName } from "./stairs.js";
import { maxOf, minOf } from "../../many.js";

const listOf = (xs: readonly string[]): string =>
  xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;

/** A line as a message gives it: `y 907.61 (x 200 to 4700 and 7800 to 8800)`. */
function lineWords({ axis, at, runs }: FloorLine): string {
  const along = listOf(runs.map(([u, v]) => `${fmt2(u)} to ${fmt2(v)}`));
  return `${axis} ${fmt2(at)} (${axis === "y" ? "x" : "y"} ${along})`;
}

/** How far past each line, the lines named short: `407.61 mm past the line y 907.61`. */
const pastWords = (ps: readonly PastLine[]): string =>
  listOf(ps.map(({ line: { axis, at }, mm }) => `${fmt2(mm)} mm past the line ${axis} ${fmt2(at)}`));

/** A height within 1e-6 mm of a hundredth is that hundredth: the rest is float noise (1306.0000000000002). */
const settled = (h: number): number => {
  const nearest = Math.round(h * 100) / 100;
  return Math.abs(nearest - h) < 1e-6 ? nearest : h;
};

/**
 * Give a hundredth below the limit. Prefer the upper endpoint for an unlined roof. If only the lower
 * endpoint fits, the caller must use the strict limit itself for the upper bound.
 */
export function heightWords(head: number, upper: boolean, limit: number): string {
  // Compare in mm: even an exact hundredth like 1.1 can land just above an integer when scaled.
  const h = settled(head);
  const n = Math.round(h * 100);
  const nearest = n / 100;
  const up = nearest < h ? (n + 1) / 100 : nearest;
  if (upper && up < limit) return fmt2(up);
  return fmt2(nearest > h || nearest >= limit ? (n - 1) / 100 : nearest);
}

const UNLINED =
  "That roof declares no ceiling lining above this floor, so the height is read to its outer surface: the clear height is less by the roof's build-up.";
/** The same where a wing run into that roof is read by a lining of its own. */
const UNLINED_BUT_WING =
  "That roof declares no ceiling lining above this floor, so its own height is read to its outer surface: the clear height under it is less by the roof's build-up. Where a wing's roof with a lining runs into it, the height is to that finished lining, with nothing to take off.";

function pastRoof(ctx: LintContext, v: RStair, r: StairUnderRoof, level: number): Diagnostic {
  const several = r.past.length > 1;
  const stair = stairName(v, ctx);
  // Each opening names what goes past, and only that: a stair whose void alone runs past the line arrives
  // under the roof.
  const opening =
    r.pastBy === "void"
      ? `The void over ${stair} runs past the roof`
      : r.pastBy === "both"
        ? `${capFirst(stair)} and the void over it run past the roof`
        : `${capFirst(stair)} runs past the roof`;
  // When the stair and its void pass different lines, or go differently far, each is named with its own;
  // otherwise one phrase does.
  const [far, farVoid] = [pastWords(r.byStair), pastWords(r.byVoid)];
  const which =
    r.pastBy === "both" && far !== farVoid
      ? `the stair goes ${far} and the void over it ${farVoid}`
      : `${r.pastBy === "void" ? "the void goes" : r.pastBy === "both" ? "both go" : "the stair goes"} ${
          several ? far || farVoid : `${fmt2((r.byStair[0] ?? r.byVoid[0])!.mm)} mm past that line`
        }`;
  return {
    severity: "warning",
    code: "W_STAIR_PAST_ROOF",
    ...ctx.at(v),
    message:
      `${opening}: the ${r.roof.unlined ? "roof" : "roof's lining"} of level ${level} ` +
      `meets this floor on ${several ? "the lines" : "the line"} ${listOf(r.past.map(lineWords))}, and ${which}, where there is no headroom at all.`,
    hints: [
      `Move \`${v.id}\` and its void on every storey it is drawn on to where the roof is above this floor${r.roof.from === r.roof.onto ? "." : ", or give this `level` its own `roof` over the stair: a storey's own roof is read first."}`,
      ...(r.roof.unlined
        ? [
            "That roof declares no ceiling lining above this floor, so the line is its outer surface's; a finished lining meets the floor further in.",
          ]
        : []),
    ],
  };
}

/**
 * Whether a gable's two sides differ in the surface read (its outer planes or its lining), so that one of them writes
 * a value of its own (`up pitch 30`) that the common clause does not change. A side whose lining starts at the collar
 * has no sloped lining at all.
 */
function sidesDiffer({ surfaces = [] }: RRoof, read: "roof" | "ceiling"): boolean {
  const differ = (xs: number[]): boolean => maxOf(xs) - minOf(xs) > 1e-6;
  const sloped = (kind: "roof" | "ceiling") => surfaces.filter((s) => s.kind === kind && s.source !== "flat");
  const of = sloped(read);
  if (read === "ceiling" && of.length === 1) return sloped("roof").length === 2;
  return (
    of.length === 2 &&
    (differ(of.map((s) => s.datum.z)) || differ(of.map((s) => planeOf(s)).map((p) => (p ? Math.hypot(p.gx, p.gy) : 0))))
  );
}

/**
 * How to raise the surface read. A lining is shaped by all it writes, and which of those is enough turns on where the
 * head's edge falls under it, so each is named and none is said to be enough alone. The roof's `eaves` never move it.
 */
export function raiseWords({ roof, unlined }: CarriedRoof): string {
  const lining = (roof.surfaces ?? []).filter((s) => s.kind === "ceiling");
  const own = sidesDiffer(roof, unlined ? "roof" : "ceiling") ? ", a side's own where it writes one" : "";
  if (unlined)
    return `raise the roof (its \`pitch\` or \`eaves\`${own}${lining.length > 0 ? "; its lining does not reach above this floor, and is read instead once it does" : ""})`;
  const shape = ["its `ceiling`", "its `slope` (the roof's `pitch` where it writes none)"];
  if (lining.some((s) => s.source === "flat")) shape.push("its `flat`");
  return `raise the lining by what shapes it, ${listOf(shape)}${own} (one of them alone may not be enough, and the lining must stay under the roof's outer planes)`;
}

/** Where beside the main roof's own surface a stair may find the height. */
const SPOT = {
  dormer: "a dormer of that roof",
  wing: "the part of that roof a wing's roof runs into",
  both: "a dormer of that roof, or the part of it a wing's roof runs into,",
} as const;

const CLIMBS = { up: "up the page", down: "down the page", left: "to the left", right: "to the right" } as const;

function headroomLow(
  ctx: LintContext,
  v: RStair,
  r: StairUnderRoof,
  level: number,
  ruleLimit: number,
  /** How deep a landing it needs at each end, mm. */
  landing: number,
): Diagnostic {
  const unlined = r.roof.unlined;
  /** The way out a storey under a lower storey's roof has, and one under its own does not. */
  const orOwn = r.roof.from === r.roof.onto ? "" : ", or give this `level` its own `roof` over the stair";
  const limit = atDblDig(ruleLimit);
  const height = heightWords(r.head, unlined, limit);
  const below = `less than ${plainDigits(limit)} mm`;
  const head = "of headroom at its head, where its top step meets this floor";
  const reading =
    unlined && Number(height) < settled(r.head)
      ? `${below} ${head}.`
      : `${unlined ? "at most " : ""}${height} mm ${head}: ${below}.`;
  // The roof is below the limit everywhere: moving the stair under it cannot answer the warning.
  const nowhere = r.highest < ruleLimit;
  // All flights and landings must fit. The void can stay in place or be adjusted separately.
  const opening = r.voidExtends ? " (you may need to move or resize the void)" : "";
  const needsTurn = !nowhere && r.across > 0 && r.reach < ruleLimit;
  const ways = r.level.filter((w) => w.height >= ruleLimit);
  const fits = ways.length > 0;
  const climbing = ways.length < r.level.length ? `, climbing ${CLIMBS[ways[0]?.climbs ?? "up"]}` : "";
  // Its edge along the level lines already, but the run goes out past the roof before it is where the roof is high enough.
  const runsOut = !nowhere && r.across === 0 && !fits;
  // Said of the main roof alone. A dormer of it, or a wing's roof that runs into it, may be wide enough for the stair,
  // which is not worked out.
  const underDormer =
    (needsTurn || runsOut) &&
    r.dormer !== undefined &&
    (r.dormer.moved >= ruleLimit || (!fits && r.dormer.turned >= ruleLimit));
  const roof = unlined ? "roof" : "lining";
  // High enough only so near the walls or the roof's edge that nobody could step on or off.
  const cramped = !fits && r.level.some((w) => w.bare >= ruleLimit);
  const noLanding = `where the ${roof} is high enough there is no room for the ${plainDigits(landing)} mm landing at each end of the stair`;
  // Where the climb goes along the slope, the place it is told to go to must have floor at both ends.
  const floor = `, with ${plainDigits(landing)} mm of floor clear past each end of the stair for its landings (extend the floor there if it stops short)`;
  const obstacle = r.wallBound ? `past the ${roof} or into a wall` : `past the ${roof}`;
  const reason =
    needsTurn && r.bareReach >= ruleLimit
      ? noLanding
      : r.wider || r.wallBound
        ? `the flights and landings cannot fit between the inside wall faces under the ${roof} with ${plainDigits(limit)} mm over the head`
        : `its head runs ${fmt2(r.across)} mm across the slope, and no place is ${plainDigits(limit)} mm high over all of that`;
  const top = heightWords(r.highest, unlined, limit);
  const highest =
    unlined && Number(top) < settled(r.highest) ? "" : `, ${unlined ? "at most " : ""}${top} mm at its highest there`;
  const everywhere = nowhere
    ? ` That ${roof} is ${below} above this floor everywhere inside the wall centrelines${highest}.`
    : "";
  const limitIs =
    "the limit is the ruleset's `stairHeadroomMm` (by default 2000 mm: Approved Document K (2013) 1.11 and Diagram 1.3)";
  return cite(ctx.rules, "stairHeadroomMm", {
    severity: "warning",
    code: "W_STAIR_HEADROOM_LOW",
    ...ctx.at(v),
    message: `${capFirst(stairName(v, ctx))} arrives under the ${unlined ? "roof" : "roof's lining"} of level ${level} with ${reading}${everywhere}`,
    hints: [
      nowhere
        ? `Moving \`${v.id}\` under this ${roof} does not help, as no place inside the wall centrelines is high enough: ${raiseWords(r.roof)}${orOwn}; ${limitIs}.`
        : underDormer
          ? `Only ${SPOT[r.dormer!.under]} may be high enough for \`${v.id}\`: move it on every storey it is drawn on so its head arrives there, if its flights and landings fit ${r.dormer!.under === "dormer" ? "between the dormer's sides" : "in it"}${opening}, or ${raiseWords(r.roof)}${orOwn}; ${limitIs}.`
          : needsTurn
            ? `Moving \`${v.id}\` under this ${roof} does not help as it is drawn: ${reason}. ${fits ? `Turn it on every storey it is drawn on, so that its top step runs along the slope's level lines${climbing}, near where the ${roof} is highest${floor}${opening}; or ${raiseWords(r.roof)}` : `Turned to run along the slope ${cramped ? `it does not fit, as ${noLanding}` : `it would go out ${obstacle} before its head is high enough`}: ${raiseWords(r.roof)}`}${orOwn}; ${limitIs}.`
            : runsOut
              ? `Moving \`${v.id}\` under this ${roof} does not help the way it climbs, as ${cramped ? noLanding : `it would go out ${obstacle} before its head is where that is ${plainDigits(limit)} mm high`}: ${raiseWords(r.roof)}${orOwn}; ${limitIs}.`
              : `Move \`${v.id}\` on every storey it is drawn on so its head arrives where the roof is higher${r.across === 0 || r.landsAlong ? floor : ""}${opening}${orOwn}; ${limitIs}.`,
      "In a loft conversion of a dwelling with no room for that, Approved Document K (2013) 1.13 and Diagram 1.4 accept less, measured at the centre and at the side of the stair's width: set `stairHeadroomMm` to the figure that applies, or to `null` to turn this check off. Only a library call sets another figure, `lint(source, { ruleset: { stairHeadroomMm: 1800 } })`; the command line takes only the one its `--profile` gives.",
      ...(unlined ? [r.wingLined ? UNLINED_BUT_WING : UNLINED] : []),
    ],
  });
}

/** The stairs that arrive on the storey (`arrivalsOn`), read off the shaft's stops the context holds, uncharged; each with the
 *  landing it needs at each end. */
function arrivals(ctx: LintContext): StairArrival[] {
  const limit = ctx.rules.stairHeadroomMm;
  const stops = ctx.building.shaftNeighbours;
  if (!stops) return [];
  return arrivalsOn(ctx.verticals, (id) => stops.get(id)?.below?.run).map((a) => ({
    ...a,
    ...(limit === null ? {} : { landing: { depth: landingDepth(a.run.width, ctx), below: limit } }),
  }));
}

/** Of `arriving`, the stairs under a carried roof, a finding for each that has one. */
function readStairs(ctx: LintContext, roofs: StairRoofs, arriving: readonly StairArrival[]): Diagnostic[] {
  const read = roofs.stairs(arriving);
  if (typeof read === "string") {
    ctx.skip(read === "budget" ? "roof-line-budget" : read);
    return [];
  }
  const out: Diagnostic[] = [];
  const limit = ctx.rules.stairHeadroomMm;
  const landings = new Map(arriving.map((a) => [a.v, a.landing?.depth ?? 0]));
  for (const [v, r] of read) {
    if ("omitted" in r) {
      ctx.skip(r.omitted === "roof-outline" ? "roof-outline" : "stair-roof-unclear");
      continue;
    }
    const level = roofs.levelOf(r.roof);
    if (r.past.length > 0) out.push(pastRoof(ctx, v, r, level));
    else if (limit !== null && r.headUnderRoof < limit)
      out.push(headroomLow(ctx, v, r, level, limit, landings.get(v)!));
  }
  return out;
}

export const stairUnderRoof: LintRule = {
  name: "stair-under-roof",
  family: "stairs",
  layer: "validity",
  stage: "rooms",
  codes: ["W_STAIR_PAST_ROOF", "W_STAIR_HEADROOM_LOW"],
  check: (ctx: LintContext): Diagnostic[] => {
    const arriving = arrivals(ctx);
    if (arriving.length === 0) return [];
    const roofs = ctx.building.stairRoofs?.();
    if (!roofs) return [];
    if (typeof roofs === "string") {
      // `room-past-roof` files the skip for the roofs; the stairs on them are not read either.
      ctx.skip(roofs === "budget" ? "roof-line-budget" : roofs);
      return [];
    }
    return readStairs(ctx, roofs, arriving);
  },
};
