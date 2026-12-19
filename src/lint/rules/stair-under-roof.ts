/**
 * A stair that arrives under the roof of a storey below (product roadmap RM9.298, issue #1878): one finding
 * per stair, read on the storey where it arrives.
 *
 *  - `W_STAIR_PAST_ROOF`: the stair, or the void over it, goes more than 1 mm past a line where that roof meets
 *    this floor, the line `W_ROOM_PAST_ROOF` and `describe --facts headroom` name: there is no headroom there
 *    at all. A stair and its void are one finding, and no fix is offered (where a stair goes is the author's).
 *  - `W_STAIR_HEADROOM_LOW`: otherwise, the clear height at its head, where the top step meets this floor, is
 *    below the ruleset's `stairHeadroomMm`. Under a roof that declares no lining the height is read to its
 *    outer surface, an upper limit, so a figure under the limit is under it for certain; a figure over it says
 *    nothing, and nothing is said.
 *
 * **What is read.** The stairs the building context's roofs reader read (`RoofsAbove.stairs`,
 * `src/analyze/stair-headroom.ts`, the reading `describe --facts stairs` prints as `under_roof`). A stair two
 * roofs stand over, or one some of which no single roof covers, is a coverage skip (`stair-roof-unclear`), never
 * a guess; past the step budget, `roof-line-budget`. A storey no stair arrives on (read off the shaft's stops,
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
import { arrivalsOn, type StairArrival, type StairUnderRoof } from "../../analyze/stair-headroom.js";
import type { FloorLine } from "../../analyze/carried-roof.js";
import type { RStair } from "../../ir.js";
import { capFirst } from "../../naming.js";
import { fmt2 } from "../../num-format.js";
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

/** Lines named short, as the message has already given their stretches: `the lines y 907.61 and y 6092.39`. */
const lineNames = (ls: readonly FloorLine[]): string =>
  `${ls.length > 1 ? "the lines" : "the line"} ${listOf(ls.map(({ axis, at }) => `${axis} ${fmt2(at)}`))}`;

/**
 * A height `h` below `limit` in mm to 0.01 mm, never printed at or above the limit, so the sentence that gives
 * both cannot contradict itself. An upper limit (`upper`) is rounded up, so "at most" stays true, unless that
 * reaches the limit; a measured height, and an upper limit that would, is rounded down. Read at 0.001 mm first,
 * so float noise (1.1 read as 1.1000000000000001) does not move the last digit.
 */
export function heightWords(h: number, upper: boolean, limit: number): string {
  const hundredths = Math.round(h * 1000) / 10;
  const up = Math.ceil(hundredths) / 100;
  if (upper && up < limit) return fmt2(up);
  const down = Math.floor(hundredths) / 100;
  // Read at 0.001 mm, a height a hair under the limit reaches it: it is then the last 0.01 under the limit.
  return fmt2(down < limit ? down : Math.min(Math.floor(h * 100), Math.round(limit * 100) - 1) / 100);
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
  // When the stair and its void pass different lines, each is named with its own; otherwise one phrase does.
  const same = r.byStair.length === r.byVoid.length && r.byStair.every((l) => r.byVoid.includes(l));
  const which =
    r.pastBy === "both" && !same
      ? `the stair goes past ${lineNames(r.byStair)} and the void over it past ${lineNames(r.byVoid)}`
      : `${r.pastBy === "void" ? "the void goes" : r.pastBy === "both" ? "both go" : "the stair goes"} past ${several ? "those lines" : "that line"}`;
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

function headroomLow(ctx: LintContext, v: RStair, r: StairUnderRoof, level: number, limit: number): Diagnostic {
  const unlined = r.roof.unlined;
  return cite(ctx.rules, "stairHeadroomMm", {
    severity: "warning",
    code: "W_STAIR_HEADROOM_LOW",
    ...ctx.at(v),
    message:
      `${capFirst(stairName(v, ctx))} arrives under the ${unlined ? "roof" : "roof's lining"} of level ${level} with ` +
      `${unlined ? "at most " : ""}${heightWords(r.head, unlined, limit)} mm of headroom at its head, where its top step meets this floor: ` +
      `less than ${fmt2(limit)} mm.`,
    hints: [
      `Move \`${v.id}\` on every storey it is drawn on so its head arrives where the roof is higher, or give this \`level\` its own \`roof\` over the stair; the limit is the ruleset's \`stairHeadroomMm\` (by default 2000 mm: Approved Document K (2013) 1.11 and Diagram 1.3).`,
      "In a loft conversion of a dwelling with no room for that, Approved Document K (2013) 1.13 and Diagram 1.4 accept less, measured at the centre and at the side of the stair's width: set `stairHeadroomMm` to the figure that applies.",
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
      ctx.skip("stair-roof-unclear");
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
