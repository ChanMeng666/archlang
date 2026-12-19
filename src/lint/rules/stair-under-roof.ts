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
 * `src/analyze/stair-headroom.ts`), which `describe --facts stairs` prints as `under_roof`: one reading, so the
 * fact and the finding agree. A stair two roofs stand over, or one some of which no single roof covers, is a
 * coverage skip (`stair-roof-unclear`), never a guess; past the step budget, `roof-line-budget`.
 *
 * The headroom of the flight on the storey it climbs from is not read here.
 */

import type { Diagnostic } from "../../diagnostics.js";
import type { StairUnderRoof } from "../../analyze/stair-headroom.js";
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

/** A height in mm to 0.01 mm, rounded up when it is an upper limit and down when it is measured, so the
 *  figure printed is never on the wrong side of what was read. */
const heightWords = (h: number, upper: boolean): string =>
  fmt2((upper ? Math.ceil(h * 100) : Math.floor(h * 100)) / 100);

const UNLINED =
  "That roof declares no ceiling lining above this floor, so the height is read to its outer surface: the clear height is less by the roof's build-up.";

function pastRoof(ctx: LintContext, v: RStair, r: StairUnderRoof, level: number): Diagnostic {
  const several = r.past.length > 1;
  const what =
    r.pastBy === "void"
      ? "the void over the stair goes"
      : r.pastBy === "both"
        ? "the stair and the void over it go"
        : "the stair goes";
  return {
    severity: "warning",
    code: "W_STAIR_PAST_ROOF",
    ...ctx.at(v),
    message:
      `${capFirst(stairName(v, ctx))} arrives past the roof: the ${r.roof.unlined ? "roof" : "roof's lining"} of level ${level} ` +
      `meets this floor on ${several ? "the lines" : "the line"} ${listOf(r.past.map(lineWords))}, and ${what} past ${several ? "those lines" : "that line"}, where there is no headroom at all.`,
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
      `${unlined ? "at most " : ""}${heightWords(r.head, unlined)} mm of headroom at its head, where its top step meets this floor: ` +
      `less than ${fmt2(limit)} mm.`,
    hints: [
      `Move \`${v.id}\` on every storey it is drawn on so its head arrives where the roof is higher, or give this \`level\` its own \`roof\` over the stair; the limit is the ruleset's \`stairHeadroomMm\` (by default 2000 mm: Approved Document K (2013) 1.11 and Diagram 1.3).`,
      "In a loft conversion of a dwelling with no room for that, Approved Document K (2013) 1.13 and Diagram 1.4 accept less, measured at the centre and at the side of the stair's width: set `stairHeadroomMm` to the figure that applies.",
      ...(unlined ? [UNLINED] : []),
    ],
  });
}

/** The stairs that arrive on the storey under a carried roof, a finding onto `out` for each that has one. */
function readStairs(ctx: LintContext, roofs: RoofsAbove): Diagnostic[] {
  const read = roofs.stairs();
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
    else if (limit !== null && r.head < limit) out.push(headroomLow(ctx, v, r, level, limit));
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
    const roofs = ctx.building.roofs?.();
    if (!roofs) return [];
    if (roofs === "budget") {
      // `room-past-roof` files the skip for the roofs; the stairs on them are not read either.
      ctx.skip("roof-line-budget");
      return [];
    }
    return readStairs(ctx, roofs);
  },
};
