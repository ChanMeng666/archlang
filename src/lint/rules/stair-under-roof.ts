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
 * The rule judges the roof's own height at the head. A low storey cap alone never triggers it.
 * The warning prints the capped headroom from `under_roof` when available. If the slab leaves no clear
 * height, the stair carries `clear_height_omitted: "slab-above-too-thick"` in place of `under_roof`.
 * The warning still prints the uncapped height to the roof surface.
 * The warning uses hundredths of a millimetre ({@link heightWords}) or omits the
 * number when rounding would hide the shortfall. The fact rounds to the nearest 0.001 mm.
 *
 * Under a roof with hips or a `roof polygon` (`src/analyze/stair-plain-roof.ts`, RM9.572) the same two findings are given in
 * words of their own: there is no one line to name, and where the stair would fit is not worked out, so no hint says it does.
 *
 * The headroom of the flight on the storey it climbs from is not read here.
 */

import type { Diagnostic } from "../../diagnostics.js";
import { arrivalsOn, type PastLine, type StairArrival, type StairUnderRoof } from "../../analyze/stair-headroom.js";
import type { CarriedRoof, FloorLine } from "../../analyze/carried-roof.js";
import type { StairUnderPlainRoof } from "../../analyze/stair-plain-roof.js";
import { planeOf } from "../../geometry/roof-plane.js";
import type { RRoof, RStair } from "../../ir.js";
import { capFirst } from "../../naming.js";
import { atDblDig, fmt2, plainDigits } from "../../num-format.js";
import type { LintContext, LintRule, StairRoofs } from "../context.js";
import { cite } from "../rule-ref.js";
import { landingDepth } from "../stair-facts.js";
import { stairName } from "./stairs.js";
import { maxOf, minOf, pushAll } from "../../many.js";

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

/** Compare the interpolated height before any display rounding. */
const belowLimit = (height: number, limit: number): boolean => height < limit - 1e-6;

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

function pastRoof(ctx: LintContext, v: RStair, r: StairUnderRoof, level: string): Diagnostic {
  const unlined = r.roof.dormerLining ? r.past.some((line) => !line.lined) : r.roof.unlined;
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
      `${opening}: the ${unlined ? "roof" : "roof's lining"}${level} ` +
      `meets this floor on ${several ? "the lines" : "the line"} ${listOf(r.past.map(lineWords))}, and ${which}, ` +
      (r.remoteVoid ? "where this roof gives no headroom." : "where there is no headroom at all."),
    hints: [
      `Move \`${v.id}\` and its void on every storey it is drawn on to where the roof is above this floor${r.roof.from === r.roof.onto ? "." : ", or give this `level` its own `roof` over the stair: a storey's own roof is read first."}`,
      ...(unlined
        ? [
            r.roof.dormerLining
              ? "Where the bare main roof meets the floor, a finished lining would meet it further in."
              : "That roof declares no ceiling lining above this floor, so the line is its outer surface's; a finished lining meets the floor further in.",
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
export function raiseWords({
  roof,
  unlined,
  dormerLining,
}: Pick<CarriedRoof, "roof" | "unlined" | "dormerLining">): string {
  if (dormerLining && !unlined) return "raise the dormer's `ceiling` where its roof allows";
  const lining = (roof.surfaces ?? []).filter((s) => s.kind === "ceiling");
  const own = sidesDiffer(roof, unlined ? "roof" : "ceiling") ? ", a side's own where it writes one" : "";
  if (unlined)
    return `raise the roof (its \`pitch\` or \`eaves\`${own}${lining.length > 0 ? "; its lining does not reach above this floor, and is read instead once it does" : ""})`;
  const shape = ["its `ceiling`", "its `slope` (the roof's `pitch` where it writes none)"];
  if (lining.some((s) => s.source === "flat")) shape.push("its `flat`");
  return `raise the lining by what shapes it, ${listOf(shape)}${own} (one of them alone may not be enough, and the lining must stay under the roof's outer planes)`;
}

/** The headroom at the head, in words: a figure under the limit, or less than the limit where none is true. */
function readingWords(headroom: number, unlined: boolean, limit: number): string {
  const height = heightWords(headroom, unlined, limit);
  const below = `less than ${plainDigits(limit)} mm`;
  const head = "of headroom at its head, where its top step meets this floor";
  return unlined && Number(height) < settled(headroom)
    ? `${below} ${head}.`
    : `${unlined ? "at most " : ""}${height} mm ${head}: ${below}.`;
}

const LIMIT_IS =
  "the limit is the ruleset's `stairHeadroomMm` (by default 2000 mm: Approved Document K (2013) 1.11 and Diagram 1.3)";
const LOFT =
  "In a loft conversion of a dwelling with no room for that, Approved Document K (2013) 1.13 and Diagram 1.4 accept less, measured at the centre and at the side of the stair's width: set `stairHeadroomMm` to the figure that applies, or to `null` to turn this check off. Only a library call sets another figure, `lint(source, { ruleset: { stairHeadroomMm: 1800 } })`; the command line takes only the one its `--profile` gives.";

/** The finding under a roof with hips or a `roof polygon`, if it has one. */
function underPlainRoof(
  ctx: LintContext,
  v: RStair,
  r: StairUnderPlainRoof,
  level: string,
  ruleLimit: number | null,
): Diagnostic[] {
  const { unlined } = r.roof;
  const stair = capFirst(stairName(v, ctx));
  const orOwn = r.roof.from === r.roof.onto ? "" : ", or give this `level` its own `roof` over the stair";
  const surface = unlined ? "roof" : "roof's lining";
  if (r.below) {
    const what =
      r.below === "void"
        ? `The void over ${stairName(v, ctx)} runs`
        : r.below === "both"
          ? `${stair} and the void over it run`
          : `${stair} runs`;
    return [
      {
        severity: "warning",
        code: "W_STAIR_PAST_ROOF",
        ...ctx.at(v),
        message: `${what} past the roof: over some of ${r.below === "both" ? "them" : "it"} the ${surface}${level} is below this floor, where there is no headroom at all.`,
        hints: [
          `Move \`${v.id}\` and its void on every storey it is drawn on to where the roof is above this floor${orOwn}.`,
          ...(unlined
            ? [
                "That roof declares no ceiling lining above this floor, so it is read to its outer surface; a finished lining meets the floor further in.",
              ]
            : []),
        ],
      },
    ];
  }
  if (ruleLimit === null || !belowLimit(r.headUnderRoof, ruleLimit)) return [];
  const limit = atDblDig(ruleLimit);
  const nowhere = belowLimit(r.highest, ruleLimit);
  const it = unlined ? "roof" : "lining";
  const top = heightWords(r.highest, unlined, limit);
  const everywhere = nowhere
    ? ` That ${it} is less than ${plainDigits(limit)} mm above this floor everywhere${r.inside ? " inside the walls" : ""}${unlined && Number(top) < settled(r.highest) ? "" : `, ${unlined ? "at most " : ""}${top} mm at its highest there`}.`
    : "";
  return [
    cite(ctx.rules, "stairHeadroomMm", {
      severity: "warning",
      code: "W_STAIR_HEADROOM_LOW",
      ...ctx.at(v),
      message: `${stair} arrives under the ${surface}${level} with ${readingWords(r.head, unlined, limit)}${everywhere}`,
      hints: [
        nowhere
          ? `Moving \`${v.id}\` under this ${it} does not help, as no part of it${r.inside ? " inside the walls" : ""} is high enough: ${raiseWords(r.roof)}${orOwn}; ${LIMIT_IS}.`
          : `Move \`${v.id}\` on every storey it is drawn on so its head arrives where the ${it} is higher, if its flights and landings fit there, or ${raiseWords(r.roof)}${orOwn}; ${LIMIT_IS}.`,
        LOFT,
        ...(unlined ? [r.wingLined ? UNLINED_BUT_WING : UNLINED] : []),
      ],
    }),
  ];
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
  level: string,
  ruleLimit: number,
  /** How deep a landing it needs at each end, mm. */
  landing: number,
): Diagnostic {
  const unlined = r.roof.unlined;
  /** The way out a storey under a lower storey's roof has, and one under its own does not. */
  const orOwn = r.roof.from === r.roof.onto ? "" : ", or give this `level` its own `roof` over the stair";
  const limit = atDblDig(ruleLimit);
  const below = `less than ${plainDigits(limit)} mm`;
  const reading = readingWords(r.head, unlined, limit);
  // The roof is below the limit everywhere: moving the stair under it cannot answer the warning.
  const nowhere = belowLimit(r.highest, ruleLimit);
  // All flights and landings must fit. The void can stay in place or be adjusted separately.
  const opening = r.voidExtends ? " (you may need to move or resize the void)" : "";
  const needsTurn = !nowhere && r.across > 0 && belowLimit(r.reach, ruleLimit);
  const ways = r.level.filter((w) => !belowLimit(w.height, ruleLimit));
  const fits = ways.length > 0;
  const climbing = ways.length < r.level.length ? `, climbing ${CLIMBS[ways[0]?.climbs ?? "up"]}` : "";
  // Its edge along the level lines already, but the run goes out past the roof before it is where the roof is high enough.
  const runsOut = !nowhere && r.across === 0 && !fits;
  // Said of the main roof alone. A dormer of it, or a wing's roof that runs into it, may be wide enough for the stair,
  // which is not worked out.
  const underDormer =
    (needsTurn || runsOut) &&
    r.dormer !== undefined &&
    (!belowLimit(r.dormer.moved, ruleLimit) || (!fits && !belowLimit(r.dormer.turned, ruleLimit)));
  const roof = unlined ? "roof" : "lining";
  // High enough only so near the walls or the roof's edge that nobody could step on or off.
  const cramped = !fits && r.level.some((w) => !belowLimit(w.bare, ruleLimit));
  const noLanding = `where the ${roof} is high enough there is no room for the ${plainDigits(landing)} mm landing at each end of the stair`;
  // Where the climb goes along the slope, the place it is told to go to must have floor at both ends.
  const floor = `, with ${plainDigits(landing)} mm of floor clear past each end of the stair for its landings (extend the floor there if it stops short)`;
  const obstacle = r.wallBound ? `past the ${roof} or into a wall` : `past the ${roof}`;
  const reason =
    needsTurn && !belowLimit(r.bareReach, ruleLimit)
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
  return cite(ctx.rules, "stairHeadroomMm", {
    severity: "warning",
    code: "W_STAIR_HEADROOM_LOW",
    ...ctx.at(v),
    message: `${capFirst(stairName(v, ctx))} arrives under the ${unlined ? "roof" : "roof's lining"}${level} with ${reading}${everywhere}`,
    hints: [
      nowhere
        ? `Moving \`${v.id}\` under this ${roof} does not help, as no place inside the wall centrelines is high enough: ${raiseWords(r.roof)}${orOwn}; ${LIMIT_IS}.`
        : underDormer
          ? `Only ${SPOT[r.dormer!.under]} may be high enough for \`${v.id}\`: move it on every storey it is drawn on so its head arrives there, if its flights and landings fit ${r.dormer!.under === "dormer" ? "between the dormer's sides" : "in it"}${opening}, or ${raiseWords(r.roof)}${orOwn}; ${LIMIT_IS}.`
          : needsTurn
            ? `Moving \`${v.id}\` under this ${roof} does not help as it is drawn: ${reason}. ${fits ? `Turn it on every storey it is drawn on, so that its top step runs along the slope's level lines${climbing}, near where the ${roof} is highest${floor}${opening}; or ${raiseWords(r.roof)}` : `Turned to run along the slope ${cramped ? `it does not fit, as ${noLanding}` : `it would go out ${obstacle} before its head is high enough`}: ${raiseWords(r.roof)}`}${orOwn}; ${LIMIT_IS}.`
            : runsOut
              ? `Moving \`${v.id}\` under this ${roof} does not help the way it climbs, as ${cramped ? noLanding : `it would go out ${obstacle} before its head is where that is ${plainDigits(limit)} mm high`}: ${raiseWords(r.roof)}${orOwn}; ${LIMIT_IS}.`
              : `Move \`${v.id}\` on every storey it is drawn on so its head arrives where the roof is higher${r.across === 0 || r.landsAlong ? floor : ""}${opening}${orOwn}; ${LIMIT_IS}.`,
      LOFT,
      ...(unlined
        ? [
            r.roof.dormerLining
              ? "Only the outer roof gives an upper limit. Where a dormer's lining rises above this floor, the height is to that lining."
              : r.wingLined
                ? UNLINED_BUT_WING
                : UNLINED,
          ]
        : []),
    ],
  });
}

/** The stairs that arrive on the storey (`arrivalsOn`), read off the shaft's stops the context holds, uncharged; each with the
 *  landing it needs at each end. */
function arrivals(ctx: LintContext): StairArrival[] {
  const limit = ctx.rules.stairHeadroomMm;
  const stops = ctx.building.shaftNeighbours;
  const lowest = !stops || ctx.building.lowestStorey === true;
  return arrivalsOn(ctx.verticals, (id) => stops?.get(id)?.below?.run)
    .filter((a) => !lowest || !stops?.get(a.v.id)?.above)
    .map((a) => ({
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
      ctx.skip(
        r.omitted === "roof-outline"
          ? "roof-outline"
          : r.omitted === "roof-not-carried"
            ? "stair-roof-height"
            : "stair-roof-unclear",
      );
      continue;
    }
    // A plan with no `level` has one roofed storey and nothing to tell it from.
    const level = ctx.building.multiStorey ? ` of level ${roofs.levelOf(r.roof)}` : "";
    if (!("past" in r)) pushAll(out, underPlainRoof(ctx, v, r, level, limit));
    else if (r.past.length > 0) out.push(pastRoof(ctx, v, r, level));
    else if (limit !== null && belowLimit(r.headUnderRoof, limit))
      out.push(headroomLow(ctx, v, r, level, limit, landings.get(v)!));
  }
  return out;
}

export const stairUnderRoof: LintRule = {
  name: "stair-under-roof",
  family: "stairs",
  layer: "validity",
  category: "suspicious",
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
