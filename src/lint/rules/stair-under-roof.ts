/**
 * A stair that arrives under the roof of a storey below (product roadmap RM9.298): one finding per stair,
 * read on the storey where it arrives.
 *
 *  - `W_STAIR_PAST_ROOF`: the stair, or the void over it, goes more than 1 mm past a line where that roof meets
 *    this floor, the line `W_ROOM_PAST_ROOF` and `describe --facts headroom` name: there is no headroom there
 *    at all. The message says how far past. A stair and its void are one finding, and no fix is offered (where a stair goes is the author's).
 *  - `W_STAIR_HEADROOM_LOW`: otherwise, the roof's own height at its head, where the top step meets this floor,
 *    is below the ruleset's `stairHeadroomMm`. Under a roof that declares no lining the height is read to its
 *    outer surface, an upper limit, so a figure under the limit is under it for certain; a figure over it says
 *    nothing, and nothing is said. Where that roof is below the limit everywhere inside its wall centrelines (as
 *    far as it is carried; a mono-pitch is higher at its outer edge), no move under it helps, so the message and
 *    the first hint say so and name the clauses that shape the surface read ({@link raiseWords}).
 *
 * **What is read.** The stairs the building context's roofs reader read (`RoofsAbove.stairs`,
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
 * than the roof's height when the cap binds, and so below the limit too.
 *
 * The headroom of the flight on the storey it climbs from is not read here.
 */

import type { Diagnostic } from "../../diagnostics.js";
import { arrivalsOn, type PastLine, type StairArrival, type StairUnderRoof } from "../../analyze/stair-headroom.js";
import type { FloorLine, PlanBox } from "../../analyze/carried-roof.js";
import { planeOf, zAt } from "../../geometry/roof-plane.js";
import type { RRoofSurface, RStair } from "../../ir.js";
import { capFirst } from "../../naming.js";
import { atDblDig, fmt2, plainDigits } from "../../num-format.js";
import type { LintContext, LintRule, RoofsAbove } from "../context.js";
import { cite } from "../rule-ref.js";
import { stairName } from "./stairs.js";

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
      `Move \`${v.id}\` and its void on every storey it is drawn on to where the roof is above this floor, or give this \`level\` its own \`roof\` over the stair: a storey's own roof is read first.`,
      ...(r.roof.unlined
        ? [
            "That roof declares no ceiling lining above this floor, so the line is its outer surface's; a finished lining meets the floor further in.",
          ]
        : []),
    ],
  };
}

/** Two figures of one roof this close (mm, or mm a mm) were written as one. */
const WRITTEN_AS_ONE = 1e-6;

/** A sloped surface's steepness, mm a mm. */
const steepness = (s: RRoofSurface): number => {
  const p = planeOf(s);
  return p ? Math.hypot(p.gx, p.gy) : 0;
};

/**
 * Of `surfaces` (a gable's two planes, or its lining's faces), the one the least height over `head` is read from, each
 * carried on past its patch as the planes of a gable go: below the others over its own patch and above them past it.
 */
function overHead(surfaces: readonly RRoofSurface[], [x0, y0, x1, y1]: PlanBox): RRoofSurface | undefined {
  let [low, by] = [Number.POSITIVE_INFINITY, undefined as RRoofSurface | undefined];
  for (const s of surfaces) {
    const p = planeOf(s);
    if (!p) continue;
    const z = Math.min(...[x0, x1].flatMap((x) => [y0, y1].map((y) => zAt(p, { x, y }))));
    if (z < low) [low, by] = [z, s];
  }
  return by;
}

/** Whether a gable's two sides, or its lining's, were given figures of their own (`up pitch 25 eaves 2500`). */
function unlike(planes: readonly RRoofSurface[]): boolean {
  const [a, b] = planes;
  return (
    planes.length === 2 &&
    (Math.abs(a!.datum.z - b!.datum.z) > WRITTEN_AS_ONE || Math.abs(steepness(a!) - steepness(b!)) > WRITTEN_AS_ONE)
  );
}

/**
 * How to raise the surface read. Where a gable's sides differ, the one the head stands under is the one to raise, named
 * by its values: a side word would be wrong in a turned `place`. A lining is shaped by all it writes, and which of
 * those is enough turns on where the head's edge falls under it, so each is named and none is said to be enough alone.
 * The roof's `eaves` never move it.
 */
function raiseWords({ roof: { roof, unlined }, headBox }: StairUnderRoof): string {
  const of = (kind: RRoofSurface["kind"]) => (roof.surfaces ?? []).filter((s) => s.kind === kind);
  const [planes, lining] = [of("roof"), of("ceiling")];
  const side = unlined && unlike(planes) ? overHead(planes, headBox) : undefined;
  const pitch = side ? ` of ${fmt2((Math.atan(steepness(side)) * 180) / Math.PI)}°` : "";
  // Without an `eaves` a side starts at the storey's height, which is written nowhere in the roof.
  const eaves = side && side.source !== "storey" ? ` of ${fmt2(side.datum.z)} mm` : "";
  if (unlined)
    return `raise the roof ${side ? "on the side over the stair's head " : ""}(its \`pitch\`${pitch} or ${side ? "its " : ""}\`eaves\`${eaves}${lining.length > 0 ? "; its lining does not reach above this floor, and is read instead once it does" : ""})`;
  const sloped = lining.filter((s) => s.source !== "flat");
  const collar = sloped.length < lining.length;
  // A side whose `ceiling` is its `flat` is level: its lining is the collar's own face.
  const own = unlike(sloped) || (planes.length === 2 && sloped.length === 1 && collar);
  const face = own ? overHead(lining, headBox) : undefined;
  const under = face && face.source !== "flat" ? face : undefined;
  const shape = [
    `its \`ceiling\`${under ? ` of ${fmt2(under.datum.z)} mm` : own ? " (each side has its own)" : ""}`,
    `its \`slope\` (${under ? "that side's `pitch` where the roof writes none" : "the roof's `pitch` where it writes none"})`,
  ];
  if (collar) shape.push("its `flat`");
  return `raise the lining by what shapes it${under ? " on the side over the stair's head" : ""}, ${listOf(shape)} (one of them alone may not be enough, and the lining must stay under the roof's outer planes)`;
}

function headroomLow(ctx: LintContext, v: RStair, r: StairUnderRoof, level: number, ruleLimit: number): Diagnostic {
  const unlined = r.roof.unlined;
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
  const roof = unlined ? "roof" : "lining";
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
        ? `Moving \`${v.id}\` under this ${roof} does not help, as no place inside the wall centrelines is high enough: ${raiseWords(r)}, or give this \`level\` its own \`roof\` over the stair; ${limitIs}.`
        : `Move \`${v.id}\` on every storey it is drawn on so its head arrives where the roof is higher, or give this \`level\` its own \`roof\` over the stair; ${limitIs}.`,
      "In a loft conversion of a dwelling with no room for that, Approved Document K (2013) 1.13 and Diagram 1.4 accept less, measured at the centre and at the side of the stair's width: set `stairHeadroomMm` to the figure that applies, or to `null` to turn this check off. Only a library call sets another figure, `lint(source, { ruleset: { stairHeadroomMm: 1800 } })`; the command line takes only the one its `--profile` gives.",
      ...(unlined ? [UNLINED] : []),
    ],
  });
}

/** The stairs that arrive on the storey (`arrivalsOn`), read off the shaft's stops the context holds, uncharged. */
function arrivals(ctx: LintContext): StairArrival[] {
  const stops = ctx.building.shaftNeighbours;
  return stops ? arrivalsOn(ctx.verticals, (id) => stops.get(id)?.below?.run) : [];
}

/** Of `arriving`, the stairs under a carried roof, a finding for each that has one. */
function readStairs(ctx: LintContext, roofs: RoofsAbove, arriving: readonly StairArrival[]): Diagnostic[] {
  const read = roofs.stairs(arriving);
  if (read === "budget") {
    ctx.skip("roof-line-budget");
    return [];
  }
  const out: Diagnostic[] = [];
  const limit = ctx.rules.stairHeadroomMm;
  for (const [v, r] of read) {
    if ("omitted" in r) {
      ctx.skip(r.omitted === "roof-outline" ? "roof-outline" : "stair-roof-unclear");
      continue;
    }
    const level = roofs.levelOf(r.roof);
    if (r.past.length > 0) out.push(pastRoof(ctx, v, r, level));
    else if (limit !== null && r.headUnderRoof < limit) out.push(headroomLow(ctx, v, r, level, limit));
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
    const roofs = ctx.building.roofs?.();
    if (!roofs) return [];
    if (roofs === "budget") {
      // `room-past-roof` files the skip for the roofs; the stairs on them are not read either.
      ctx.skip("roof-line-budget");
      return [];
    }
    return readStairs(ctx, roofs, arriving);
  },
};
