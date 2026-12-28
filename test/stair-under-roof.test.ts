/**
 * A stair that arrives under the roof of a storey below (card RM9.298, issue #1878): `W_STAIR_PAST_ROOF`,
 * `W_STAIR_HEADROOM_LOW` and the `under_roof` of `describe --facts stairs`, on the issue's own plan
 * (`test/tables/stair-under-roof-plans.ts`).
 *
 * Held here: the 0.00 m lines and the heights over each stair worked by hand and compared with the fact and
 * the messages; `a` reports nothing, `b` the headroom warning, `c` the warning past the line, one finding for a
 * stair and its void; the same verdicts and figures in all eight orientations; a roof that declares no lining
 * gives an upper limit in its keys and its words and never more than that; two roofs over a stair are a
 * coverage skip and an omitted fact, and so is a stair partly out from under the roof; the limit is the
 * ruleset's; the roof is judged, not the storey's clear height under a storey above; a storey no stair arrives
 * on is never read, skipped or charged. The byte-identity law of the plans with no stair under a carried roof is
 * `test/stair-under-roof-byte-identity.test.ts`.
 */

import { describe as suite, expect, it } from "vitest";
import {
  compile,
  type Diagnostic,
  describe,
  lint,
  lintWithCoverage,
  makeVirtualWorld,
  resolvePlan,
  type StairUnderRoofFact,
} from "../src/index.js";
import { countAnalysisSteps } from "../src/analysis-steps.js";
import { carrier } from "../src/analyze/carried-roof.js";
import { stairArrivalsByStorey, stairsUnderRoof, stairUnderRoofFacts } from "../src/analyze/stair-headroom.js";
import { ERROR_CATALOG } from "../src/error-catalog.js";
import { MAX_EVAL_STEPS, withStepMeter } from "../src/expr.js";
import { buildLintContext } from "../src/lint/context.js";
import type { LintSkipReason } from "../src/lint/coverage.js";
import { diagnosticRule } from "../src/lint/provenance.js";
import { roofsAbove } from "../src/lint/roofs-above.js";
import { LINT_RULES } from "../src/lint/rules/index.js";
import { heightWords, stairUnderRoof } from "../src/lint/rules/stair-under-roof.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";
import { lintStoreys } from "../src/lint/storeys.js";
import { diagnosticToJson } from "../src/diagnostic-json.js";
import { settleWorkerRpc } from "./helpers/event-loop.js";
import { GABLE_ATTIC } from "./tables/roof-storeys-plans.js";
import {
  CAPPED,
  edited,
  HALVES_BETWEEN,
  LINED,
  LINED_CAPPED,
  LOW_ATTIC_STAIR,
  LOWER_FILE,
  MONO,
  NO_OUTLINE_BETWEEN,
  only,
  OUTLINE_ALONE,
  OUTLINED,
  OUTLINED_BETWEEN,
  OWN_ROOF,
  PARTLY_OUT,
  PARTLY_OUTLINED,
  placed,
  roofed,
  SELF_RUN,
  THREE_STAIRS,
  TWO_ROOFS,
  UPPER_FILE,
  VOID_A_PAST,
  VOID_BOTH_LINES,
  VOID_FARTHER,
  WITHOUT_VOID_C,
} from "./tables/stair-under-roof-plans.js";

const PAST = "W_STAIR_PAST_ROOF";
const LOW = "W_STAIR_HEADROOM_LOW";
const r2 = (v: number): number => Math.round(v * 100) / 100;
const r3 = (v: number): number => Math.round(v * 1000) / 1000;

/** The two codes, each as `code@stair` (the stair as its first hint names it), in the order raised. */
function findings(src: string, opts: Parameters<typeof lint>[1] = {}): string[] {
  expect(compile(src, { ...opts, noCache: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return lint(src, opts)
    .filter((d) => d.code === PAST || d.code === LOW)
    .map((d) => `${d.code}@${/`([^`]+)`/.exec(d.hints![0]!)![1]}`);
}

const ofCodes = (src: string, opts: Parameters<typeof lint>[1] = {}): Diagnostic[] =>
  lint(src, opts).filter((d) => d.code === PAST || d.code === LOW);

/** Each stair of a storey with its `under_roof`, as `describe --facts stairs` gives it. */
function underRoof(src: string, level: number, opts: Parameters<typeof describe>[1] = {}) {
  const l = describe(src, { ...opts, facts: ["stairs"] }).levels!.find((x) => x.level === level)!;
  return Object.fromEntries(l.stairs!.map((s) => [s.id, s.under_roof]));
}

// The roof by hand: the 400 mm ring's outer face is at y −200 and y 7200; the roof is 1250 mm up there and
// climbs tan 50° a millimetre; the attic floor is 2570 mm up.
const TAN = Math.tan((50 * Math.PI) / 180);
const IN = (2570 - 1250) / TAN;
const NEAR = -200 + IN;
const FAR = 7200 - IN;
/** The roof's height above the attic floor at `y`, by hand. */
const above = (y: number): number => (Math.min(y - NEAR, FAR - y) * TAN > 0 ? Math.min(y - NEAR, FAR - y) * TAN : 0);

suite("the issue's plan, by hand", () => {
  it("the roof meets the attic floor at y 907.61 and 6092.39, the line the clear-height fact and the warning give", () => {
    expect(r2(TAN)).toBe(1.19);
    expect([r2(IN), r2(NEAR), r2(FAR)]).toEqual([1107.61, 907.61, 6092.39]);
    const room = describe(THREE_STAIRS, { facts: ["headroom"] }).levels!.find((l) => l.level === 3)!.headroom!
      .rooms[0]!;
    const zero = room.lines!.filter((l) => l.threshold_mm === 0).map((l) => l.from.y);
    expect([...new Set(zero)].sort((a, b) => a - b)).toEqual([907.61, 6092.39]);
    const [past] = ofCodes(only("c"));
    expect(past!.message).toContain("on the line y 907.61 (x 0 to 9000)");
  });

  it("the heights over each stair: a 2.55 to 3.09 m, b 0.23 to 1.30 m, c nothing for 408 mm then up to 0.59 m", () => {
    // a: y 3050 to 3950 about the ridge at 3500; b: y 5000 to 5900; c: y 500 to 1400.
    expect([r2(above(3050)), r2(above(3500))]).toEqual([2553.2, 3089.49]);
    expect([r2(above(5900)), r2(above(5000))]).toEqual([229.28, 1301.86]);
    expect([r2(NEAR - 500), above(500), r2(above(1400))]).toEqual([407.61, 0, 586.81]);
    // The fact gives the least: each stair runs along x, so its head edge spans its whole width, y and all,
    // and the least at the head is the least over the flight.
    expect(underRoof(THREE_STAIRS, 3)).toEqual({
      a: { roof_level: 2, unlined: true, head_at_most_mm: 2553.199, flight_at_most_mm: 2553.199 },
      b: { roof_level: 2, unlined: true, head_at_most_mm: 229.28, flight_at_most_mm: 229.28 },
      c: { roof_level: 2, unlined: true, head_at_most_mm: 0, flight_at_most_mm: 0, past_line: true, past_mm: 407.612 },
    });
    expect(r2(above(3050))).toBe(r2(2553.199));
  });

  it("a reports nothing, b the headroom warning, c the warning past the line", () => {
    expect(findings(only("a"))).toEqual([]);
    expect(findings(only("b"))).toEqual([`${LOW}@b`]);
    expect(findings(only("c"))).toEqual([`${PAST}@c`]);
    expect(findings(THREE_STAIRS)).toEqual([`${LOW}@b`, `${PAST}@c`]);
  });

  it("the warnings, verbatim", () => {
    const [low] = ofCodes(only("b"));
    expect(low!.message).toBe(
      'The stair in "Attic" on level 3 arrives under the roof of level 2 with at most 229.28 mm of headroom at its head, where its top step meets this floor: less than 2000 mm.',
    );
    expect(low!.hints).toEqual([
      "Move `b` on every storey it is drawn on so its head arrives where the roof is higher, or give this `level` its own `roof` over the stair; the limit is the ruleset's `stairHeadroomMm` (by default 2000 mm: Approved Document K (2013) 1.11 and Diagram 1.3).",
      "In a loft conversion of a dwelling with no room for that, Approved Document K (2013) 1.13 and Diagram 1.4 accept less, measured at the centre and at the side of the stair's width: set `stairHeadroomMm` to the figure that applies, or to `null` to turn this check off. Only a library call sets another figure, `lint(source, { ruleset: { stairHeadroomMm: 1800 } })`; the command line takes only the one its `--profile` gives.",
      "That roof declares no ceiling lining above this floor, so the height is read to its outer surface: the clear height is less by the roof's build-up.",
    ]);
    const [past] = ofCodes(only("c"));
    expect(past!.message).toBe(
      'The stair in "Attic" on level 3 and the void over it run past the roof: the roof of level 2 meets this floor on the line y 907.61 (x 0 to 9000), and both go 407.61 mm past that line, where there is no headroom at all.',
    );
    expect(past!.hints).toEqual([
      "Move `c` and its void on every storey it is drawn on to where the roof is above this floor, or give this `level` its own `roof` over the stair: a storey's own roof is read first.",
      "That roof declares no ceiling lining above this floor, so the line is its outer surface's; a finished lining meets the floor further in.",
    ]);
    expect(past!.fixes).toBeUndefined();
  });

  it("is read on the storey the stair arrives on, never the one it climbs from", () => {
    expect(
      lint(THREE_STAIRS)
        .filter((d) => d.code === PAST || d.code === LOW)
        .map((d) => d.level),
    ).toEqual([3, 3]);
    expect(Object.values(underRoof(THREE_STAIRS, 2))).toEqual([undefined, undefined, undefined]);
    const { levels } = resolvePlan(THREE_STAIRS);
    const storeys = levels.map((l) => l.ir);
    const [ground, attic] = stairArrivalsByStorey(storeys);
    expect(ground).toEqual([]);
    expect(
      attic!.map((a) => [a.v.id, a.v.dir, a.run.dir, a.run === levels[0]!.ir.elements.find((e) => e.id === a.v.id)]),
    ).toEqual([
      ["a", "down", "up", true],
      ["b", "down", "up", true],
      ["c", "down", "up", true],
    ]);
  });
});

suite("a stair and its void", () => {
  it("checks the whole overlapping opening, independent of a cell cut level with the stair", () => {
    const src = (hole: string) => `plan "Roof" {
  level -1 height 2500 {
    wall exterior thickness 200 { (0,0) (8000,0) (8000,8000) (0,8000) close }
    roof overhang 300 ridge x pitch 45 eaves 1400
    stair id=s at (1000,2000) size 3000x1000 dir up
  }
  level 1 {
    stair id=s at (1000,2000) size 3000x1000 dir down
    ${hole}
  }
}`;
    // At 45 degrees the roof meets the floor at y = -100 + (2500 - 1400) = 1000.
    // Both openings reach y = 500. Only the second has a cut at y = 2000.
    const rectangle = "void at (1000,500) size 3000x2500";
    const widened = "void polygon (1000,500) (4000,500) (4000,2000) (4500,2000) (4500,3000) (1000,3000)";
    const height = { roof_level: -1, unlined: true, head_at_most_mm: 1000, flight_at_most_mm: 1000 };
    for (const hole of [rectangle, widened]) {
      expect(findings(src(hole))).toEqual([`${PAST}@s`]);
      expect(underRoof(src(hole), 1).s).toEqual({ ...height, past_line: true, past_mm: 500 });
    }
    // A second roof covers just the far end of the void past the line, clear of the stair.
    const corner = src(`void polygon (1000,500) (6000,500) (6000,1500) (4000,1500) (4000,3000) (1000,3000)
    roof polygon (5000,300) (6500,300) (6500,1200) (5000,1200) rise down pitch 10 eaves 2000`);
    expect(findings(corner)).toEqual([`${PAST}@s`]);
    expect(underRoof(corner, 1).s).toEqual({ ...height, past_line: true, past_mm: 500 });
    const warning = lint(corner).find((d) => d.code === PAST)!;
    expect(warning.message).toContain("the void goes 500 mm past that line, where this roof gives no headroom.");
    expect(warning.message).not.toContain("no headroom at all");

    // A stair redraw hands over the same opening as separate cells.
    const storeys = resolvePlan(src(widened)).levels.map((l) => l.ir);
    const upper = storeys[1]!;
    const cells = buildLintContext(upper, DEFAULT_RULESET, LINT_RULES).voids;
    expect(cells).toHaveLength(3);
    const arriving = stairArrivalsByStorey(storeys)[1]!;
    const read = stairsUnderRoof(upper, carrier(storeys)(1), arriving, undefined, storeys, cells);
    expect(read.get(arriving[0]!.v)).toMatchObject({ pastBy: "void", byVoid: [{ mm: 500 }] });

    // Only the distant arm runs outside the roof. The cell over the stair is covered.
    const arm = "void polygon (1000,2000) (9000,2000) (9000,4000) (5000,4000) (5000,3000) (1000,3000)";
    expect(findings(src(arm))).toEqual([`${LOW}@s`]);
    expect(underRoof(src(arm), 1).s).toEqual(height);
    // The cell that overlaps the stair itself runs outside the roof in this version.
    const partial = "void at (1000,2000) size 8000x1000";
    expect(underRoof(src(partial), 1).s).toEqual({ omitted: "partly-uncovered" });
    expect(findings(src(partial))).toEqual([]);

    // A separate low opening, and an L whose box overlaps but whose cells only touch.
    for (const hole of [
      "void at (1000,2000) size 3000x1000\n    void at (1000,500) size 3000x1400",
      "void polygon (1000,500) (4500,500) (4500,3000) (4000,3000) (4000,2000) (1000,2000)",
    ]) {
      expect(findings(src(hole))).toEqual([`${LOW}@s`]);
      expect(underRoof(src(hole), 1).s).toEqual(height);
    }
  });

  it("are one finding, whichever of them goes past the line, and the message names only what does", () => {
    const LINE = "the roof of level 2 meets this floor on the line y 907.61 (x 0 to 9000)";
    const STAIR = 'the stair in "Attic" on level 3';
    const messages = (src: string) => ofCodes(src).map((d) => d.message);
    expect(messages(only("c"))).toEqual([
      `The stair in "Attic" on level 3 and the void over it run past the roof: ${LINE}, and both go 407.61 mm past that line, where there is no headroom at all.`,
    ]);
    expect(messages(WITHOUT_VOID_C).slice(-1)).toEqual([
      `The stair in "Attic" on level 3 runs past the roof: ${LINE}, and the stair goes 407.61 mm past that line, where there is no headroom at all.`,
    ]);
    // The stair itself arrives under 2553.20 mm of roof: only its void is past the line, and the opening says so.
    expect(messages(VOID_A_PAST)).toEqual([
      `The void over ${STAIR} runs past the roof: ${LINE}, and the void goes 407.61 mm past that line, where there is no headroom at all.`,
    ]);
    // The void past the line does not lower the heights over the stair: the fact says so with `past_line`.
    expect(underRoof(VOID_A_PAST, 3).a).toEqual({
      roof_level: 2,
      unlined: true,
      head_at_most_mm: 2553.199,
      flight_at_most_mm: 2553.199,
      past_line: true,
      past_mm: 407.612,
    });
  });

  it("a stair and its void past different lines are each named with their own", () => {
    // c (y 500 to 1400) passes y 907.61 only; its void, y 500 to 6500, passes both lines.
    expect(ofCodes(VOID_BOTH_LINES).map((d) => d.message)).toEqual([
      'The stair in "Attic" on level 3 and the void over it run past the roof: the roof of level 2 meets this floor on the lines y 907.61 (x 0 to 9000) and y 6092.39 (x 0 to 9000), and the stair goes 407.61 mm past the line y 907.61 and the void over it 407.61 mm past the line y 907.61 and 407.61 mm past the line y 6092.39, where there is no headroom at all.',
    ]);
  });

  it("past the line, the headroom warning is not given as well", () => {
    expect(lint(only("c")).filter((d) => d.code === LOW)).toEqual([]);
  });
});

suite("eight orientations", () => {
  const world = makeVirtualWorld({ "lower.arch": LOWER_FILE, "upper.arch": UPPER_FILE });
  it("the same findings on the same stairs, and the same figures, turned and mirrored", () => {
    // The fourth stair, `d`, climbs across the slope toward the ridge: at its head (y 2600) the roof stands
    // 2016.91 mm over the floor, at its foot (y 5700) 467.63 mm. Read at the wrong end it would be reported.
    expect([r2(above(2600)), r2(above(5700))]).toEqual([2016.91, 467.63]);
    const want = {
      "p.a": { roof_level: 2, unlined: true, head_at_most_mm: 2553.199, flight_at_most_mm: 2553.199 },
      "p.b": { roof_level: 2, unlined: true, head_at_most_mm: 229.28, flight_at_most_mm: 229.28 },
      "p.c": {
        roof_level: 2,
        unlined: true,
        head_at_most_mm: 0,
        flight_at_most_mm: 0,
        past_line: true,
        past_mm: 407.612,
      },
      "p.d": { roof_level: 2, unlined: true, head_at_most_mm: 2016.91, flight_at_most_mm: 467.63 },
    } satisfies Record<string, StairUnderRoofFact>;
    for (const rotate of [0, 90, 180, 270] as const)
      for (const mirror of [undefined, "x"] as const) {
        const extra = `${rotate ? ` rotate ${rotate}` : ""}${mirror ? ` mirror ${mirror}` : ""}`;
        const src = placed(extra);
        expect(findings(src, { world }), extra).toEqual([`${LOW}@p.b`, `${PAST}@p.c`]);
        expect(underRoof(src, 3, { world }), extra).toEqual(want);
      }
  });
});

suite("no lining: an upper limit, said in the keys and the words, and nothing above the limit", () => {
  it("the keys say `at_most`, the flag says `unlined`, and the message says `at most`", () => {
    const b = underRoof(only("b"), 3).b!;
    expect(Object.keys(b)).toEqual(["roof_level", "unlined", "head_at_most_mm", "flight_at_most_mm"]);
    expect(b).not.toHaveProperty("head_mm");
    expect(ofCodes(only("b"))[0]!.message).toContain("with at most 229.28 mm of headroom");
  });

  it("above the limit no finding is given and no message says there is enough", () => {
    for (const src of [only("a"), THREE_STAIRS])
      for (const d of lint(src)) expect(d.message + (d.hints ?? []).join(" ")).not.toMatch(/\benough\b/i);
    expect(findings(only("a"))).toEqual([]);
  });

  it("a declared lining is measured to: 3000 − 2570 = 430 mm at a's head, the line further in, and no `at most`", () => {
    // The lining rises from 1100 mm at the kneewall (the ring's inner face, y 200) parallel to the roof, flat at
    // 3000 mm: it meets the attic floor (1470 mm above the kneewall) 1233.48 mm in, at y 1433.48 and 5566.52.
    expect([r2(200 + (2570 - 1100) / TAN), r2(6800 - (2570 - 1100) / TAN)]).toEqual([1433.48, 5566.52]);
    const LINED_IN = (2570 - 1100) / TAN;
    expect(underRoof(LINED, 3)).toEqual({
      a: { roof_level: 2, head_mm: 430, flight_mm: 430 },
      b: { roof_level: 2, head_mm: 0, flight_mm: 0, past_line: true, past_mm: r3(5900 - (6800 - LINED_IN)) },
      c: { roof_level: 2, head_mm: 0, flight_mm: 0, past_line: true, past_mm: r3(200 + LINED_IN - 500) },
    });
    expect(findings(LINED)).toEqual([`${LOW}@a`, `${PAST}@b`, `${PAST}@c`]);
    const [low] = ofCodes(LINED);
    expect(low!.message).toBe(
      'The stair in "Attic" on level 3 arrives under the roof\'s lining of level 2 with 430 mm of headroom at its head, where its top step meets this floor: less than 2000 mm. That lining is less than 2000 mm above this floor everywhere inside the wall centrelines, 430 mm at its highest there.',
    );
    expect(low!.hints).toHaveLength(2);
  });
});

suite("how far past the line", () => {
  it("a stair and its void going differently far are each given their own distance; the fact gives the greater", () => {
    // The line is y 907.61: c starts at y 500, its void at y 300.
    expect([r2(NEAR - 500), r2(NEAR - 300)]).toEqual([407.61, 607.61]);
    expect(ofCodes(VOID_FARTHER)[0]!.message).toContain(
      "and the stair goes 407.61 mm past the line y 907.61 and the void over it 607.61 mm past the line y 907.61, where",
    );
    expect(underRoof(VOID_FARTHER, 3).c).toMatchObject({ past_line: true, past_mm: r3(NEAR - 300) });
  });

  it("moving the stair and its void by the distance given clears the warning; 2 mm less does not", () => {
    const at = (y: number) => only("c").replaceAll("at (4700,500)", `at (4700,${y})`);
    expect(findings(at(500 + 408))).toEqual([`${LOW}@c`]);
    expect(findings(at(500 + 406))).toEqual([`${PAST}@c`]);
  });
});

suite("a roof below the limit everywhere", () => {
  // The 35° roof reaches (3500 + 200) mm in from the eaves face at the ridge: 1250 + 3700 tan 35° − 2570.
  const TOP = 1250 + 3700 * Math.tan((35 * Math.PI) / 180) - 2570;

  it("the message gives its greatest height, and the hint no longer asks to move the stair under it", () => {
    expect(r2(TOP)).toBe(1270.77);
    const [low] = ofCodes(LOW_ATTIC_STAIR);
    expect(low!.code).toBe(LOW);
    expect(low!.message).toMatch(
      /: less than 2000 mm\. That roof is less than 2000 mm above this floor everywhere inside the wall centrelines, at most 1270\.77 mm at its highest there\.$/,
    );
    expect(low!.hints![0]).toMatch(
      /^Moving `a` under this roof does not help, as no place inside the wall centrelines is high enough: raise the roof \(its `pitch` or `eaves`\), or give/,
    );
    expect(low!.hints!.join(" ")).not.toContain("where the roof is higher");
  });

  it("turns on the roof's greatest height against the limit in force, a millimetre either side", () => {
    // The head is 900 mm across the slope, so moved under the ridge it is 450 tan 35° lower than that.
    const WIDE = TOP - 450 * Math.tan((35 * Math.PI) / 180);
    expect(r2(WIDE)).toBe(955.67);
    // 1000 mm off the ridge, where a move does help.
    const off = LOW_ATTIC_STAIR.replaceAll("at (2950,3050)", "at (2950,4050)");
    const hint = (src: string, stairHeadroomMm: number) =>
      /^Mov(e|ing `a` under this roof does not help( as it is drawn|, as no place))/.exec(
        ofCodes(src, { ruleset: { stairHeadroomMm } })[0]!.hints![0]!,
      )![0];
    expect(hint(off, 955)).toBe("Move");
    for (const src of [off, LOW_ATTIC_STAIR])
      for (const [limit, said] of [
        [957, "as it is drawn"],
        [1270, "as it is drawn"],
        [1272, ", as no place"],
      ] as const)
        expect(hint(src, limit)).toContain(said);
  });

  it("a lining is named, without `at most`; a limit no hundredth fits under leaves the height out", () => {
    // LINED is flat at 3000 mm, 430 mm above the attic floor.
    const [lined] = ofCodes(LINED);
    expect(lined!.message).toContain(
      "less than 2000 mm. That lining is less than 2000 mm above this floor everywhere inside the wall centrelines, 430 mm at its highest there.",
    );
    const tight = ofCodes(LOW_ATTIC_STAIR, { ruleset: { stairHeadroomMm: TOP + 1e-4 } })[0]!.message;
    expect(tight).toMatch(/above this floor everywhere inside the wall centrelines\.$/);
  });
});

suite("a head too wide for the ridge (card RM9.435)", () => {
  const tan43 = Math.tan((43 * Math.PI) / 180);
  /** Stair `a` as 3100 × 900 up the page's x, its middle on the ridge at y 3500, under a 43° gable. */
  const centred = edited(only("a"), ["pitch 50", "pitch 43"]);

  it("under the ridge already: no move is asked for, and raising the roof clears it", () => {
    // 1250 + 3700 tan 43° − 2570 = 2130.32 at the ridge, 450 tan 43° less at the head's two ends.
    expect([r2(3700 * tan43 - 1320), r2(3250 * tan43 - 1320)]).toEqual([2130.31, 1710.67]);
    const [d] = ofCodes(centred);
    expect(d!.message).toContain("at most 1710.68 mm");
    expect(d!.message).not.toContain("everywhere");
    expect(d!.hints![0]).toMatch(
      /^Moving `a` under this roof does not help as it is drawn: its head runs 900 mm across the slope, and no place is 2000 mm high over all of that\. Turned to run along the slope it would go out past the roof before its head is high enough: raise the roof/,
    );
    expect(d!.hints![0]).toContain("raise the roof (its `pitch` or `eaves`)");
    expect(d!.hints![0]).not.toContain("Turn it");
    expect(ofCodes(centred.replace("pitch 43", "pitch 50"))).toEqual([]);
  });

  /** The same with `a` turned to climb up the page from `y + len` to its top step at `y`. */
  const turned = (len: number, y: number, src = centred) =>
    src.replaceAll("at (2950,3050) size 3100x900", `at (2950,${y}) size 900x${len}`);

  it("a turn must fit between wall faces, including at the high end of a mono-pitch", () => {
    const hint = (src: string) => ofCodes(src)[0]!.hints![0]!;
    // At the high centreline y 0 there are 2037 mm, at the inner face y 200 only 1944.
    const mono = roofed("rise up pitch 25 eaves 1250");
    expect(hint(mono)).not.toContain("Turn it");
    expect(hint(mono)).toContain("wall");
    expect(hint(mono)).toContain("raise the roof");
    expect(ofCodes(turned(3100, 200, mono))).toHaveLength(1);
    // At 26° the face is high enough, but the 900 mm landing past the top step would be in the wall (card RM9.450).
    const near = mono.replace("pitch 25", "pitch 26");
    expect(ofCodes(turned(3100, 200, near))).toEqual([]);
    expect(hint(near)).not.toContain("Turn it");
    expect(hint(near)).toContain("there is no room for the 900 mm landing at each end of the stair");

    // With a 30° gable the head must reach y 3437.31. The foot has to stop at 5900,
    // 900 mm short of the wall's face at 6800 for its landing.
    const gable = roofed("ridge x pitch 30 eaves 2470");
    const wide = (len: number) => gable.replaceAll("3100x900", `${len}x900`);
    expect(hint(wide(2463))).not.toContain("Turn it");
    expect(hint(wide(2462))).toContain("Turn it");
    expect(ofCodes(turned(2462, 3438, gable))).toEqual([]);
    // The extra 1 mm belongs to the opening. It can be trimmed for the same turn.
    const longer = wide(2462).replace("void id=va at (2950,3050) size 2462", "void id=va at (2950,3050) size 2463");
    expect(hint(longer)).toContain("Turn it on every storey");
    expect(hint(longer)).toContain("you may need to move or resize the void");
  });

  it("a stair can move inside a larger void, even one drawn to the wall centrelines", () => {
    const gallery = only("b").replace(
      "void id=vb at (1200,5000) size 3100x900",
      "void id=vb at (1200,1500) size 3100x4400",
    );
    const wallToWall = gallery.replace("(1200,1500) size 3100x4400", "(0,1500) size 9000x4400");
    const moved = (src: string) => src.replaceAll("stair id=b at (1200,5000)", "stair id=b at (1200,3050)");
    for (const src of [gallery, wallToWall]) {
      expect(findings(src)).toEqual([`${LOW}@b`]);
      const hint = ofCodes(src)[0]!.hints![0]!;
      expect(hint).toMatch(/^Move `b` on every storey/);
      expect(hint).toContain("you may need to move or resize the void");
      expect(findings(moved(src))).toEqual([]);
    }
    // Only the wall-to-wall opening cuts through the landing after the move.
    const warnings = (src: string) =>
      lint(moved(src))
        .filter((d) => d.code?.startsWith("W_STAIR_"))
        .map((d) => d.code);
    expect(warnings(gallery)).toEqual([]);
    expect(warnings(wallToWall)).toEqual(["W_STAIR_HEAD_VOID"]);
  });

  it("a move needs room for the lower flight of an L even when the void can change", () => {
    // The 50° roof gives 2 m from y 2585.81. The far floor line is y 6092.39.
    const bend = (len: number, y = 1200) =>
      only("a")
        .replace(
          /stair id=a .*?dir (up|down)/g,
          `stair id=a dir $1 width 900 {
      flight at (4000,${y + 900}) size 900x${len}
      landing at (4000,${y}) size 900x900
      flight at (2000,${y}) size 2000x900
    }`,
        )
        .replace(/ {4}void id=va .*\n/, "");
    const hint = (src: string) => ofCodes(src)[0]!.hints![0]!;
    // A 3200 mm lower flight puts its foot at y 6700 after the move, still inside the wall.
    expect(hint(bend(3200))).not.toMatch(/^Move /);
    expect(hint(bend(3200))).toContain("Turn it");
    expect(hint(bend(3200))).toContain("raise the roof");
    expect(findings(bend(3200, 2600))).toEqual([`${PAST}@a`]);
    const turnedL = bend(3200)
      .replaceAll("(4000,2100) size 900x3200", "(2900,4600) size 3200x900")
      .replaceAll("(4000,1200)", "(2000,4600)")
      .replaceAll("(2000,1200) size 2000x900", "(2000,2600) size 900x2000")
      .replace("room id=attic", "void at (2000,2600) size 900x2000\n    room id=attic");
    expect(findings(turnedL)).toEqual([]);
    expect(lint(turnedL).filter((d) => d.code?.startsWith("W_STAIR_"))).toEqual([]);
    expect(hint(bend(2400))).toMatch(/^Move /);
    expect(findings(bend(2400, 2600))).toEqual([]);
    const extra = "void at (4100,3400) size 600x2000";
    const withVoid = (y: number) => bend(2400, y).replace("room id=attic", `${extra}\n    room id=attic`);
    expect(hint(withVoid(1200))).toMatch(/^Move `a` on every storey/);
    expect(hint(withVoid(1200))).toContain("you may need to move or resize the void");
    expect(findings(withVoid(2600))).toEqual([]);
  });

  it("a turn is offered only where the run fits under the roof at its own length", () => {
    // 2000 mm is reached from y 3360.25 on, and the roof meets the floor at y 5784.47: 2424.22 between them.
    const far = 7000 - 1215.53 - (3500 - 130.32 / tan43);
    expect(far).toBeCloseTo(2424.2, 0);
    const wide = (len: number) => centred.replaceAll("size 3100x900", `size ${len}x900`);
    const hint = (src: string) => ofCodes(src)[0]!.hints![0]!;
    expect(hint(wide(2424))).toContain("Turn it on every storey it is drawn on");
    expect(hint(wide(2426))).toContain("it would go out past the roof");
    // Followed, it clears.
    expect(ofCodes(turned(2424, 3360.3))).toEqual([]);
    // At 3100, no place does: the head too low, or the run past the line.
    for (let y = 1300; y <= 3800; y += 100) expect(ofCodes(turned(3100, y)), `y ${y}`).toHaveLength(1);
  });

  it("turned already, with no place for it, it is not told to move", () => {
    const [d] = ofCodes(turned(3100, 2600));
    expect(d!.code).toBe(LOW);
    expect(d!.hints![0]).toMatch(
      /^Moving `a` under this roof does not help the way it climbs, as it would go out past the roof .* raise the roof/,
    );
    const [e] = ofCodes(turned(2200, 3000));
    expect(e!.hints![0]).toMatch(/^Move `a` on every storey/);
    expect(ofCodes(turned(2200, 3500))).toEqual([]);
  });

  it("under a mono-pitch the turn is offered only where the turned stair climbs toward the high side", () => {
    const under = (rise: string, pitch = 26) => edited(only("a"), ["ridge x pitch 50", `rise ${rise} pitch ${pitch}`]);
    const hint = (src: string) => ofCodes(src)[0]!.hints![0]!;
    // Turned, a stair climbs up the page: away from the high side of `rise down`, toward that of `rise up`.
    expect(hint(under("down"))).toContain("Turned to run along the slope it would go out past the roof");
    // Below y 3900 its foot is out past the wall, and it is not judged.
    for (let y = 200; y <= 3800; y += 200) expect(ofCodes(turned(3100, y, under("down"))).length, `y ${y}`).toBe(1);
    expect(hint(turned(3100, 3700, under("down")))).toMatch(
      /^Moving `a` under this roof does not help the way it climbs/,
    );
    // From 29° on the head is high enough 900 mm in from the wall's inside face (y 1100), where its landing fits.
    expect(hint(under("up"))).toContain("there is no room for the 900 mm landing");
    expect(hint(turned(3100, 1400, under("up", 29)))).toMatch(/^Move `a` on every storey/);
    expect(ofCodes(turned(3100, 1100, under("up", 29)))).toEqual([]);
  });

  /**
   * `src` with stair `a` turned to climb up the page to `y`, the attic's floor drawn out to the inside wall faces, as
   * the hint asks where it stops short, and the walls carried up: every stair warning there.
   */
  const followed = (src: string, y: number) => {
    const attic = [
      "    room id=attic at (0,908) size 9000x5184",
      "    wall id=gu exterior thickness 400 { (0,0) (9000,0) }\n    wall id=gd exterior thickness 400 { (0,7000) (9000,7000) }\n    room id=attic at (0,0) size 9000x7000",
    ] as const;
    return lint(turned(3100, y, edited(src, attic))).filter((d) => d.code?.startsWith("W_STAIR_"));
  };
  const clears = (src: string): boolean => {
    for (let y = 200; y <= 3700; y += 20) if (followed(src, y).length === 0) return true;
    return false;
  };

  it("under a mono-pitch no place is offered whose landing would be in the wall (card RM9.450)", () => {
    // From the eaves face at y 7200 the roof is 2 m over the attic floor 3320 / tan p in; the landing needs y 1100.
    expect(r2((Math.atan(3320 / 6100) * 180) / Math.PI)).toBe(28.56);
    for (const pitch of [26, 28, 28.5, 28.6, 31]) {
      const src = roofed(`rise up pitch ${pitch} eaves 1250`);
      const fits = pitch > 28.56;
      const said = ofCodes(src)[0]!.hints![0]!;
      expect(said.includes("there is no room for the 900 mm landing at each end of the stair"), `${pitch}`).toBe(!fits);
      expect(clears(src), `${pitch}`).toBe(fits);
    }
  }, 60_000);

  it("under a gable whose sides differ, a turn that is offered clears every stair warning, the landing's too", () => {
    let turns = 0;
    for (const up of [45, 50, 60])
      for (const [down, eaves] of [
        [30, 2000],
        [35, 1600],
      ]) {
        const src = roofed(`ridge x pitch ${down} eaves ${eaves} up pitch ${up}`);
        const said = ofCodes(src)[0]?.hints?.[0] ?? "";
        if (!said.includes("Turn it")) continue;
        turns++;
        expect(said).toContain("with 900 mm of floor clear past each end of the stair for its landings");
        expect(clears(src), `${up} ${down}`).toBe(true);
      }
    expect(turns).toBeGreaterThan(2);
    // The head and its landing fit under this one, and the landing at the foot is what the lower storey's wall stops:
    // a stair 300 mm shorter leaves it room.
    const src = roofed("ridge x pitch 35 eaves 2000 up pitch 40");
    expect(ofCodes(src)[0]!.hints![0]).toContain("there is no room for the 900 mm landing at each end of the stair");
    expect(clears(src)).toBe(false);
    expect(ofCodes(src.replaceAll("3100x900", "2800x900"))[0]!.hints![0]).toContain("Turn it on every storey");
  }, 60_000);

  it("a stair that climbs along the slope already is told to move only where its landing fits too", () => {
    const at = (pitch: number, y: number) => turned(3100, y, roofed(`rise up pitch ${pitch} eaves 1250`));
    const hint = (src: string) => ofCodes(src)[0]!.hints![0]!;
    expect(hint(at(28, 1200))).toMatch(
      /^Moving `a` under this roof does not help the way it climbs, as where the roof is high enough there is no room for the 900 mm landing at each end of the stair: raise the roof/,
    );
    expect(hint(at(29, 1300))).toMatch(
      /^Move `a` .* with 900 mm of floor clear past each end of the stair for its landings/,
    );
    // A move across the slope takes the landing with it: nothing is said of it.
    expect(hint(only("b"))).not.toContain("landing");
  });

  it("an L-shaped stair whose lower flight runs along the slope is told to move only where both landings fit", () => {
    // The run is `len` + 900 deep under its head's flight, which stands across the slope 1200 to 2100 as drawn.
    const ell = (len: number, eaves: number, dy = 0) => {
      const run = `flight at (4000,${2100 + dy}) size 900x${len} landing at (4000,${1200 + dy}) size 900x900 flight at (2000,${1200 + dy}) size 2000x900`;
      return `plan "L" {
  units mm
  level 2 "Upper floor" height 2570 slab 250 {
    wall id=main exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }
    room id=living at (0,0) size 9000x7000 label "Living" uses living
    door id=d on main at 30500 width 900
    stair id=a dir up width 900 { ${run} }
    roof overhang 400 wall main ridge x pitch 50 eaves ${eaves}
  }
  level 3 "Attic" height 2400 slab 220 {
    wall id=gn exterior thickness 400 { (0,0) (9000,0) }
    wall id=gs exterior thickness 400 { (0,7000) (9000,7000) }
    room id=attic at (0,0) size 9000x7000 label "Attic" uses storage
    stair id=a dir down width 900 { ${run} }
  }
}`;
    };
    const stairs = (src: string) =>
      lint(src).filter((d) => ["W_STAIR_HEADROOM_LOW", "W_STAIR_PAST_ROOF", "W_STAIR_NO_LANDING"].includes(d.code!));
    /** Does it clear anywhere from the north wall's face to 900 mm short of the south one's, a landing past its foot? */
    const somewhere = (len: number, eaves: number) => {
      for (let dy = -1000; dy <= 6800 - 2100 - len; dy += 20) if (stairs(ell(len, eaves, dy)).length === 0) return true;
      return false;
    };
    const said = (len: number, eaves: number) => ofCodes(ell(len, eaves))[0]!.hints![0]!;
    // Moved 1300 mm the head's low side is at y 2500, 1250 + 2700 tan 50° - 2570 = 1897.74 mm; at 1400 it clears and
    // 800 mm is left at the foot.
    expect(ofCodes(ell(2500, 1250, 1300))[0]!.message).toContain("1897.74 mm");
    expect(stairs(ell(2500, 1250, 1400)).map((d) => d.code)).toEqual(["W_STAIR_NO_LANDING"]);
    expect(said(2500, 1250)).toMatch(
      /^Moving `a` under this roof does not help as it is drawn: where the roof is high enough there is no room for the 900 mm landing at each end of the stair\./,
    );
    expect(somewhere(2500, 1250)).toBe(false);
    for (const [len, eaves] of [
      [2000, 1250],
      [2500, 1600],
    ] as const) {
      expect(said(len, eaves)).toMatch(/^Move `a` .* with 900 mm of floor clear past each end of the stair/);
      expect(somewhere(len, eaves)).toBe(true);
    }
  }, 60_000);

  it("a building other than a dwelling asks 1200 mm of landing", () => {
    // 2 m high up to y 1210 at 29° and y 1449 at 30°; the landing needs y 1400.
    const office = (pitch: number) =>
      edited(only("a"), ["ridge x pitch 50", `rise up pitch ${pitch}`], ["uses living", "uses office"]);
    const hint = (pitch: number) => ofCodes(turned(3100, 1700, office(pitch)))[0]!.hints![0]!;
    expect(hint(29)).toContain("no room for the 1200 mm landing at each end of the stair");
    expect(hint(30)).toContain("with 1200 mm of floor clear past each end");
  });

  it.each(["", " rotate 90", " rotate 180", " rotate 270", " mirror x", " mirror y", " rotate 90 mirror x"])(
    "the same in a `place`%s: the landing is measured the way the stair climbs there",
    (extra) => {
      const hint = (pitch: number) => {
        // Stair `d` climbs up the page, along the slope, from y 4500 to 1400.
        const at = (file: string) => file.replaceAll("(6500,2600)", "(6500,1400)");
        const lower = at(LOWER_FILE).replace(/ridge x pitch \d+/, `rise up pitch ${pitch}`);
        const world = makeVirtualWorld({
          "lower.arch": lower,
          "upper.arch": at(UPPER_FILE),
        });
        return ofCodes(placed(extra), { world }).find((d) => /`p\.d`/.test(d.hints![0]!))!.hints![0]!;
      };
      expect(hint(28)).toContain("there is no room for the 900 mm landing");
      expect(hint(29)).toMatch(
        /^Move `p\.d` .* with 900 mm of floor clear past each end of the stair for its landings/,
      );
    },
  );

  it("in a `place`, which may mirror it, the turn says which way it must climb", () => {
    const mono = (src: string) =>
      src.replace(/ridge x pitch 50 eaves 1250/, "ridge x pitch 30 eaves 2000 down pitch 45");
    const world = makeVirtualWorld({ "lower.arch": mono(LOWER_FILE), "upper.arch": UPPER_FILE });
    const hints = (extra: string) => ofCodes(placed(extra), { world }).map((d) => d.hints![0]!);
    expect(hints("").join(" ")).toContain("level lines, climbing down the page, near where");
    expect(hints(" mirror y").join(" ")).toContain("level lines, climbing up the page, near where");
  });

  it("off the ridge, where a move is enough, it still asks for the move", () => {
    const off = edited(only("a")).replaceAll("at (2950,3050)", "at (2950,3900)");
    expect(ofCodes(off)[0]!.hints![0]).toMatch(/^Move `a` on every storey/);
    expect(ofCodes(only("a"))).toEqual([]);
  });

  it("an unlike pair of sides: the best place is where the two ends are level, not at the ridge", () => {
    // Up 43°, down 60° from eaves 1250: read against a scan of every whole millimetre.
    const [c] = [roofed("ridge x pitch 43 eaves 1250 down pitch 60")];
    const at = (y: number) =>
      ofCodes(c.replaceAll("at (2950,3050)", `at (2950,${y})`), { ruleset: { stairHeadroomMm: 9999 } });
    const height = (y: number) => {
      const d = at(y).find((x) => x.code === LOW);
      return d ? Number(/at most ([\d.]+) mm of headroom/.exec(d.message)![1]) : 0;
    };
    let best = 0;
    for (let y = 2900; y <= 4600; y += 10) best = Math.max(best, height(y));
    const said = (limit: number) =>
      ofCodes(c, { ruleset: { stairHeadroomMm: limit } })[0]!.hints![0]!.startsWith("Move ");
    // The ridge leans to the steeper side; `a` at y 3050 is below the best place.
    expect(height(3050)).toBeLessThan(best - 100);
    expect(said(Math.floor(best))).toBe(true);
    expect(said(Math.ceil(best) + 10)).toBe(false);
  }, 30_000);

  it("the catalogue says when a lining below the floor is read", () => {
    const { cause, fix } = ERROR_CATALOG[LOW]!;
    expect(cause).toContain("is read instead of the outer surface once it is raised above it");
    expect(fix).toContain("A lining below the floor is read only once it is raised above it");
  });
});

suite("a gable whose sides differ (RM9.207)", () => {
  const tan = (deg: number): number => Math.tan((deg * Math.PI) / 180);
  // 45° from 3400 at one eaves face, 10° from 2200 at the other: they meet 89.11 mm in from the steep side's face,
  // outside its wall's centreline (200 mm in). Inside it the roof is the shallow plane alone, highest on that line.
  it.each(["up", "down"])(
    "a ridge outside the `%s` wall's centreline: the greatest height is the one on that line",
    (side) => {
      expect(r2((2200 + 7400 * tan(10) - 3400) / (1 + tan(10)))).toBe(89.11);
      // 899.554 mm; an upper limit is printed rounded up.
      const top = Math.ceil((2200 + 7200 * tan(10) - 2570) * 100) / 100;
      expect(top).toBe(899.56);
      const other = side === "up" ? "down" : "up";
      const [d] = ofCodes(roofed(`ridge x pitch 10 eaves 2200 ${side} pitch 45 eaves 3400`));
      expect(d!.message).toContain(`at most ${top} mm at its highest there.`);
      // The same roof written from the other side.
      expect(ofCodes(roofed(`ridge x pitch 45 eaves 3400 ${other} pitch 10 eaves 2200`))[0]!.message).toBe(d!.message);
    },
  );
});

suite("the hint for a roof too low everywhere names the clauses that shape the surface read", () => {
  const CLAUSES = ["pitch", "eaves", "ceiling", "slope", "flat"] as const;
  /** The roof's clauses the hint asks to raise; the roof's `pitch` only where it writes no `slope`. */
  const named = (d: Diagnostic, roof: string): string[] => {
    const raise = /: raise (.*), or give this/.exec(d.hints![0]!)![1]!;
    const own = "its `slope` (the roof's `pitch` where it writes none)";
    const read = raise.replace(own, / slope /.test(roof) ? "`slope`" : "`pitch`");
    return CLAUSES.filter((c) => read.includes(`\`${c}\``));
  };
  const highest = (d: Diagnostic): number => Number(/([\d.]+) mm at its highest there\.$/.exec(d.message)![1]);
  const low = (roof: string): Diagnostic => {
    expect(findings(roofed(roof)), roof).toEqual([`${LOW}@a`]);
    return ofCodes(roofed(roof))[0]!;
  };

  /** A roof too low everywhere, the clauses that shape it, those that move its greatest height alone, each written
   *  clause raised to a value the check still finds too low, and the roof with the hint followed. */
  interface Form {
    name: string;
    roof: string;
    shape: readonly string[];
    moves: readonly string[];
    higher: Readonly<Record<string, string>>;
    followed: string;
  }
  const FORMS: readonly Form[] = [
    {
      name: "no lining",
      roof: "ridge x pitch 35 eaves 1250",
      shape: ["pitch", "eaves"],
      moves: ["pitch", "eaves"],
      higher: { pitch: "38", eaves: "1500" },
      followed: "ridge x pitch 50 eaves 1250",
    },
    {
      name: "no lining, a mono-pitch",
      roof: "rise up pitch 23 eaves 1250",
      shape: ["pitch", "eaves"],
      moves: ["pitch", "eaves"],
      higher: { pitch: "24", eaves: "1300" },
      followed: "rise up pitch 46 eaves 1250",
    },
    {
      name: "a lining with a flat",
      roof: "ridge x pitch 50 eaves 1250 ceiling 1100 flat 3000",
      shape: ["pitch", "ceiling", "flat"],
      moves: ["flat"],
      higher: { pitch: "60", eaves: "5000", ceiling: "1300", flat: "3500" },
      followed: "ridge x pitch 55 eaves 1250 ceiling 1200 flat 4700",
    },
    {
      name: "a lining with a slope of its own and a flat",
      roof: "ridge x pitch 50 eaves 1250 ceiling 1100 slope 11/10 flat 3000",
      shape: ["ceiling", "slope", "flat"],
      moves: ["flat"],
      higher: { pitch: "60", eaves: "1500", ceiling: "1300", slope: "23/20", flat: "3500" },
      followed: "ridge x pitch 50 eaves 1250 ceiling 1300 slope 23/20 flat 4600",
    },
    {
      name: "a lining parallel to the roof",
      roof: "ridge x pitch 35 eaves 1250 ceiling 1100",
      shape: ["pitch", "ceiling"],
      moves: ["pitch", "ceiling"],
      higher: { pitch: "38", eaves: "1500", ceiling: "1300" },
      followed: "ridge x pitch 52 eaves 1250 ceiling 1200",
    },
    {
      name: "a lining with a slope of its own",
      roof: "ridge x pitch 50 eaves 1250 ceiling 1100 slope 7/10",
      shape: ["ceiling", "slope"],
      moves: ["ceiling", "slope"],
      higher: { pitch: "60", eaves: "1500", ceiling: "1300", slope: "3/4" },
      followed: "ridge x pitch 50 eaves 1250 ceiling 1300 slope 23/20",
    },
    {
      // Its outer planes have to rise with it, as the hint says.
      name: "a lining whose own slope is the roof's",
      roof: "ridge x pitch 45 eaves 1250 ceiling 1100 slope 1/1",
      shape: ["ceiling", "slope"],
      moves: ["ceiling", "slope"],
      higher: { pitch: "60", eaves: "1500", ceiling: "1200", slope: "101/100" },
      followed: "ridge x pitch 50 eaves 1250 ceiling 1300 slope 23/20",
    },
  ];
  it.each(FORMS.map((f) => [f.name, f] as const))("%s", (_name, { roof, shape, moves, higher, followed }) => {
    const before = low(roof);
    expect(named(before, roof)).toEqual(shape);
    for (const [clause, to] of Object.entries(higher)) {
      const raised = roof.replace(new RegExp(`\\b${clause} \\S+`), `${clause} ${to}`);
      expect(raised).not.toBe(roof);
      const [was, is] = [highest(before), highest(low(raised))];
      if (moves.includes(clause)) expect(is, raised).toBeGreaterThan(was);
      else expect(is, raised).toBe(was);
    }
    expect(findings(roofed(followed)), followed).toEqual([]);
  });

  it("the lining's flat, the 900 mm stair where it is: no `flat` alone clears it, the clauses named together do", () => {
    const LINING = "pitch 50 eaves 1250 ceiling 1100 flat 3000";
    expect(LINED).toContain(LINING);
    const at = (lining: string) => LINED.replace(LINING, lining);
    const others = [`${PAST}@b`, `${PAST}@c`];
    const [d] = ofCodes(LINED);
    expect(d!.hints![0]).toMatch(
      /^Moving `a` under this lining does not help, as no place inside the wall centrelines is high enough: raise the lining by what shapes it, its `ceiling`, its `slope` \(the roof's `pitch` where it writes none\) and its `flat` \(one of them alone may not be enough, and the lining must stay under the roof's outer planes\), or give/,
    );
    // The roof's `eaves` or `pitch` alone leave the figure where it was.
    for (const lining of ["pitch 60 eaves 1250 ceiling 1100 flat 3000", "pitch 50 eaves 5000 ceiling 1100 flat 3000"]) {
      expect(findings(at(lining))[0]).toBe(`${LOW}@a`);
      expect(ofCodes(at(lining))[0]!.message).toContain("with 430 mm of headroom");
    }
    // The lining peaks at 1100 + 3300 tan 50° = 5032.79 mm, so 5032 is the highest `flat` it takes. The slope is
    // 1100 + 2850 tan 50° − 2570 = 1926.50 mm over the edges of `a`, y 3050 and 3950, and no `flat` lifts that.
    expect([r2(1100 + 3300 * TAN), r2(1100 + 2850 * TAN - 2570)]).toEqual([5032.79, 1926.5]);
    for (const flat of [4600, 4700, 5032]) {
      const src = at(`pitch 50 eaves 1250 ceiling 1100 flat ${flat}`);
      expect(findings(src), String(flat)).toEqual([`${LOW}@a`, ...others]);
      expect(ofCodes(src)[0]!.message).toContain("with 1926.49 mm of headroom");
    }
    expect(findings(at("pitch 55 eaves 1250 ceiling 1100 flat 4700"))).toEqual(others);
  });

  it("a flat under a peak that is too low as well: the `flat` alone is refused, a clause named beside it raised too clears", () => {
    // The lining peaks at 1100 + 3300 tan 40° = 3869 mm, 1299 mm above the attic floor; with `slope 4/5`, at 3740.
    for (const [roof, beside, also] of [
      ["ridge x pitch 40 eaves 1250 ceiling 1100 flat 3000", ["pitch", "ceiling", "flat"], ["pitch 40", "pitch 55"]],
      [
        "ridge x pitch 55 eaves 1250 ceiling 1100 slope 4/5 flat 3000",
        ["ceiling", "slope", "flat"],
        ["slope 4/5", "slope 13/10"],
      ],
    ] as const) {
      expect(named(low(roof), roof)).toEqual(beside);
      const flat = roof.replace("flat 3000", "flat 4600");
      expect(compile(roofed(flat), { noCache: true }).diagnostics.map((d) => d.code)).toContain("E_ROOF_CEILING");
      expect(findings(roofed(flat.replace(also[0], also[1])))).toEqual([]);
    }
  });

  it("a gable whose sides differ: the hint sends a side with values of its own to those", () => {
    const own = "a side's own where it writes one";
    for (const roof of [
      "ridge x pitch 35 eaves 1250 up pitch 30",
      "ridge x pitch 35 eaves 1250 down eaves 1500",
      "ridge x pitch 35 eaves 1250 ceiling 1100 up ceiling 1000",
      // The side that starts at the collar has no sloped lining.
      "ridge x pitch 50 eaves 4000 ceiling 1100 flat 3000 up ceiling 3000",
    ])
      expect(low(roof).hints![0], roof).toContain(own);
    expect(low("ridge x pitch 35 eaves 1250 up pitch 35").hints![0]).not.toContain(own);
    // Only the surface read counts: the outer planes under a lining below the floor, then the lining.
    for (const roof of [
      "ridge x pitch 35 eaves 1250 ceiling 1100 flat 2240 up ceiling 1000",
      "ridge x pitch 35 eaves 1250 ceiling 1100 down eaves 1500",
    ])
      expect(low(roof).hints![0], roof).not.toContain(own);
    // Here the common `pitch` moves nothing, and a side's own does.
    const sides = "ridge x pitch 35 eaves 1250 up pitch 34 down pitch 33";
    const before = highest(low(sides));
    expect(highest(low(sides.replace("pitch 35", "pitch 60")))).toBe(before);
    expect(highest(low(sides.replace("pitch 34", "pitch 36")))).toBeGreaterThan(before);
  });

  it("a gable whose ridge lies over the wall: its greatest height is read inside the centrelines", () => {
    // The up side starts at 4300 on the wall's outer face, y -200, and the two sides meet 100 mm further in, short of
    // the centreline, so inside it the down side alone is the roof: 1250 + 7200 tan 23.14° − 2570 over y 0.
    const top = r2(1250 + 7200 * Math.tan((23.14 * Math.PI) / 180) - 2570);
    expect(top).toBe(1757);
    expect(highest(low("ridge x pitch 35 eaves 4300 down pitch 23.14 eaves 1250"))).toBeCloseTo(top, 1);
    expect(highest(low("ridge x pitch 35 eaves 4300 up pitch 23.14 eaves 1250"))).toBeCloseTo(top, 1);
  });

  it("a lining wholly below the attic floor: the outer planes are read, and the hint says when the lining is", () => {
    // `flat 2240` is under the floor at 2570; without it the lining peaks at 500 + 3300 tan 28° = 2254.64.
    for (const roof of [
      "ridge x pitch 28 eaves 1250 ceiling 500 flat 2240",
      "ridge x pitch 28 eaves 1250 ceiling 500",
    ]) {
      const d = low(roof);
      expect(d.message).toContain("That roof is less than 2000 mm above this floor everywhere");
      expect(d.hints![0]).toContain(
        "raise the roof (its `pitch` or `eaves`; its lining does not reach above this floor, and is read instead once it does), or give",
      );
    }
    // The first lining stays below, so the outer planes alone clear it; the second rises past the floor and is read.
    expect(findings(roofed("ridge x pitch 50 eaves 1250 ceiling 500 flat 2240"))).toEqual([]);
    expect(low("ridge x pitch 50 eaves 1250 ceiling 500").message).toContain("arrives under the roof's lining");
    expect(low("ridge x pitch 35 eaves 1250").hints![0]).toContain("(its `pitch` or `eaves`), or give");
  });

  it("speaks of the floor inside the wall centrelines: a mono-pitch stands over the limit further out", () => {
    const T = Math.tan((24 * Math.PI) / 180);
    const over = (y: number) => 1250 + (7200 - y) * T - 2570;
    expect([r2(over(0)), r2(over(-200)), r2(over(-600))]).toEqual([1885.65, 1974.69, 2152.78]);
    expect(ofCodes(MONO)[0]!.message).toMatch(
      /less than 2000 mm above this floor everywhere inside the wall centrelines, at most 1885\.65 mm at its highest there\.$/,
    );
  });
});

suite("an eaves outline over the stair", () => {
  it("is named in the fact and the coverage, as the headroom fact names it for the room", () => {
    expect(findings(OUTLINED)).toEqual([]);
    const omitted = { omitted: "roof-outline" };
    const stairFacts = describe(OUTLINED, { facts: ["stairs"] }).levels!.find((l) => l.level === 3)!.stairs!;
    expect(stairFacts.map((s) => [s.id, s.under_roof_omitted, "under_roof" in s])).toEqual([
      ["a", "roof-outline", false],
      ["b", "roof-outline", false],
      ["c", "roof-outline", false],
    ]);
    const level = describe(OUTLINED, { facts: ["headroom"] }).levels!.find((l) => l.level === 3)!;
    expect(level.headroom!.rooms[0]).toMatchObject(omitted);
    const stairs = lintWithCoverage(OUTLINED).coverage!.families.find((f) => f.family === "stairs")!;
    expect(stairs.status).toBe("partial");
    expect(stairs.skipped?.map((s) => [s.reason, s.levels])).toEqual([["roof-outline", [3]]]);
  });

  it("on a storey between, it keeps the roof below from the stair on the storey above it too", () => {
    expect(underRoof(NO_OUTLINE_BETWEEN, 4).a).toMatchObject({ roof_level: 2, unlined: true });
    expect(findings(NO_OUTLINE_BETWEEN)).toEqual([`${LOW}@a`]);
    for (const src of [OUTLINED_BETWEEN, HALVES_BETWEEN]) {
      expect(findings(src)).toEqual([]);
      const [a] = describe(src, { facts: ["stairs"] }).levels!.find((l) => l.level === 4)!.stairs!;
      expect([a!.id, a!.under_roof, a!.under_roof_omitted]).toEqual(["a", undefined, "roof-outline"]);
    }
    const stairs = lintWithCoverage(OUTLINED_BETWEEN).coverage!.families.find((f) => f.family === "stairs")!;
    expect(stairs.skipped?.filter((s) => s.reason === "roof-outline").map((s) => s.levels)).toEqual([[3, 4]]);
  });

  it("over part of the stair only, it settles nothing: the stair is partly uncovered, not under the outline", () => {
    expect(findings(PARTLY_OUTLINED)).toEqual([]);
    const [a] = describe(PARTLY_OUTLINED, { facts: ["stairs"] }).levels!.find((l) => l.level === 3)!.stairs!;
    expect([a!.id, a!.under_roof, a!.under_roof_omitted]).toEqual(["a", { omitted: "partly-uncovered" }, undefined]);
    const stairs = lintWithCoverage(PARTLY_OUTLINED).coverage!.families.find((f) => f.family === "stairs")!;
    expect(stairs.skipped?.map((s) => [s.reason, s.levels])).toEqual([["stair-roof-unclear", [3]]]);
  });

  it("with no roof below for it to hide, it is no reason: nothing is said", () => {
    const [b] = describe(OUTLINE_ALONE, { facts: ["stairs"] }).levels!.find((l) => l.level === 3)!.stairs!;
    expect([b!.id, b!.under_roof, b!.under_roof_omitted]).toEqual(["b", undefined, undefined]);
    expect(lintWithCoverage(OUTLINE_ALONE).coverage!.families.find((f) => f.family === "stairs")!.status).toBe("ran");
  });
});

suite("two roofs over one stair", () => {
  it("are a coverage skip and an omitted fact, never a guess", () => {
    expect(findings(TWO_ROOFS)).toEqual([]);
    const stairs = lintWithCoverage(TWO_ROOFS).coverage!.families.find((f) => f.family === "stairs")!;
    expect(stairs.skipped?.filter((s) => s.reason === "stair-roof-unclear").map((s) => s.levels)).toEqual([[2]]);
    expect(underRoof(TWO_ROOFS, 2)).toEqual({ s: { omitted: "overlapping-ceilings" } });
  });
});

suite("the limit is the ruleset's", () => {
  it("`null` turns the warning off and leaves the one past the line; a caller's limit is read", () => {
    expect(findings(THREE_STAIRS, { ruleset: { stairHeadroomMm: null } })).toEqual([`${PAST}@c`]);
    expect(findings(THREE_STAIRS, { ruleset: { stairHeadroomMm: 200 } })).toEqual([`${PAST}@c`]);
    expect(findings(THREE_STAIRS, { ruleset: { stairHeadroomMm: 2600 } })).toEqual([
      `${LOW}@a`,
      `${LOW}@b`,
      `${PAST}@c`,
    ]);
    expect(ofCodes(only("b"), { ruleset: { stairHeadroomMm: 1800 } })[0]!.message).toContain("less than 1800 mm.");
  });

  it("cites `stairHeadroomMm`, 2000 by default and the IRC's 2032 under `us-residential-advisory`", () => {
    const rule = (opts: Parameters<typeof lint>[1]) => {
      const d = ofCodes(only("b"), opts)[0]!;
      return diagnosticToJson(only("b"), d, { rule: diagnosticRule }).rule;
    };
    expect(rule({})).toMatchObject({ key: "stairHeadroomMm", value: 2000 });
    expect(rule({ profile: "us-residential-advisory" })).toMatchObject({ key: "stairHeadroomMm", value: 2032 });
    expect(ofCodes(only("b"), { profile: "us-residential-advisory" })[0]!.message).toContain("less than 2032 mm.");
  });
});

suite("the paths the issue's plan does not take", () => {
  it("a stair partly out from under the roof is a coverage skip and an omitted fact", () => {
    // `a` moved to x 7000 to 10100 runs past the ring's east wall (centreline x 9000): no roof covers its end.
    expect(findings(PARTLY_OUT)).toEqual([]);
    const stairs = lintWithCoverage(PARTLY_OUT).coverage!.families.find((f) => f.family === "stairs")!;
    expect(stairs.skipped?.map((s) => [s.reason, s.levels])).toEqual([["stair-roof-unclear", [3]]]);
    expect(underRoof(PARTLY_OUT, 3)).toEqual({ a: { omitted: "partly-uncovered" } });
  });

  it("a stop drawn `dir down` with no stop below arrives on its own, and reads as the climbing run would", () => {
    const { levels } = resolvePlan(SELF_RUN);
    const [arrival] = stairArrivalsByStorey(levels.map((l) => l.ir))[1]!;
    expect(arrival!.run).toBe(arrival!.v);
    expect(findings(SELF_RUN)).toEqual([`${LOW}@b`]);
    expect(underRoof(SELF_RUN, 3)).toEqual(underRoof(only("b"), 3));
  });

  it("a storey's own roof over the stair is read first (RM9.533): a height, and no finding", () => {
    expect(findings(OWN_ROOF)).toEqual([]);
    expect(underRoof(OWN_ROOF, 3)).toEqual({
      b: { roof_level: 3, unlined: true, head_at_most_mm: 3400, flight_at_most_mm: 3400 },
    });
    expect(lintWithCoverage(OWN_ROOF).coverage!.families.find((f) => f.family === "stairs")!.status).toBe("ran");
  });

  it("the fact is capped at the storey's clear height; the rule judges the roof, which is not what binds there", () => {
    // Under a storey above, the attic's clear height is 2100 − 220 = 1880 mm, below a's 2553.20 mm of roof.
    expect(underRoof(CAPPED, 3)).toEqual({
      a: { roof_level: 2, unlined: true, head_at_most_mm: 1880, flight_at_most_mm: 1880 },
    });
    expect(findings(CAPPED)).toEqual([]);
  });

  it("limits a carried roof at the written height only below another floor, unless clear is known", () => {
    const src = CAPPED.replace("height 2000 slab 220", "height 2000");
    const capped = (height: number) => ({
      a: { roof_level: 2, unlined: true, head_at_most_mm: height, flight_at_most_mm: height },
    });
    expect(underRoof(src, 3)).toEqual(capped(2100));
    expect(underRoof(src.replace("height 2100 slab 220", "height 2100 slab 220 clear 1900"), 3)).toEqual(capped(1900));
    expect(underRoof(only("a"), 3)).toEqual(capped(r3(above(3050))));
    expect(findings(src.replace("height 2100", "height 1900"))).toEqual([]);

    const thick = CAPPED.replace("height 2000 slab 220", "height 2000 slab 2100");
    const stairs = describe(thick, { facts: ["stairs"] }).levels!.find((l) => l.level === 3)!.stairs!;
    expect(stairs.map((s) => [s.id, s.clear_height_omitted, "under_roof" in s])).toEqual([
      ["a", "slab-above-too-thick", false],
    ]);
    expect(underRoof(thick.replace("height 2100 slab 220", "height 2100 slab 220 clear 950"), 3)).toEqual(capped(950));
  });

  it("limits a stair under its own gable or hip roof, without assuming the default height", () => {
    const src = OWN_ROOF.replace("height 2400 slab 220", "height 1800 slab 220").replace(
      "  }\n}\n",
      "  }\n  level 4 height 3000 { room id=l at (0,0) size 5000x4500 }\n}\n",
    );
    for (const plan of [src, src.replace("ridge x pitch 45", "edges eave eave eave eave pitch 45")]) {
      expect(underRoof(plan, 3)).toEqual({
        b: { roof_level: 3, unlined: true, head_at_most_mm: 1800, flight_at_most_mm: 1800 },
      });
      expect(underRoof(plan.replace("height 1800 ", ""), 3)).toEqual({
        b: { roof_level: 3, unlined: true, head_at_most_mm: 3400, flight_at_most_mm: 3400 },
      });
      expect(findings(plan)).toEqual([]);
    }
  });

  it("prints the written cap for a low roof but still judges the roof when a slab precludes measurement", () => {
    const src = LINED_CAPPED.replace("height 620", "height 400").replace("height 2000 slab 220", "height 2000");
    expect(underRoof(src, 3)).toEqual({ a: { roof_level: 2, head_mm: 400, flight_mm: 400 } });
    expect(ofCodes(src)).toMatchObject([{ code: LOW, message: expect.stringContaining("400 mm of headroom") }]);
    const thick = src.replace("height 2000", "height 2000 slab 401");
    const stairs = describe(thick, { facts: ["stairs"] }).levels!.find((l) => l.level === 3)!.stairs!;
    expect(stairs.map((s) => [s.id, s.clear_height_omitted, "under_roof" in s])).toEqual([
      ["a", "slab-above-too-thick", false],
    ]);
    expect(ofCodes(thick)).toMatchObject([{ code: LOW, message: expect.stringContaining("430 mm of headroom") }]);
  });

  it("where the roof is below the limit and the cap lower still, the warning prints the capped headroom, as the fact", () => {
    // The lining is 430 mm over a's head; the attic's clear height under the loft's slab is 620 − 220 = 400 mm.
    expect(underRoof(LINED_CAPPED, 3)).toEqual({ a: { roof_level: 2, head_mm: 400, flight_mm: 400 } });
    expect(ofCodes(LINED_CAPPED).map((d) => d.message)).toEqual([
      'The stair in "Attic" on level 3 arrives under the roof\'s lining of level 2 with 400 mm of headroom at its head, where its top step meets this floor: less than 2000 mm. That lining is less than 2000 mm above this floor everywhere inside the wall centrelines, 430 mm at its highest there.',
    ]);
  });

  it("past the step budget, describe reads `budget` for every stair that arrives on the storey", () => {
    const storeys = resolvePlan(THREE_STAIRS).levels.map((l) => l.ir);
    const facts = stairUnderRoofFacts(storeys, MAX_EVAL_STEPS - 1);
    expect(facts.map((m) => [...m].map(([v, f]) => [v.id, f.under_roof]))).toEqual([
      [],
      [
        ["a", { omitted: "budget" }],
        ["b", { omitted: "budget" }],
        ["c", { omitted: "budget" }],
      ],
    ]);
  });
});

/** The stair rule run alone on each storey of `src`, the roofs reader handed `stairs` as given. */
function ruleAlone(src: string, stairs?: "budget", roofs?: "budget"): { level: number; skips: LintSkipReason[] }[] {
  const { ir, levels, plan } = resolvePlan(src);
  const reader: typeof roofsAbove = (ls) => {
    const real = roofsAbove(ls);
    return (i) => {
      if (roofs) return roofs;
      const r = real(i);
      return r && typeof r !== "string" && stairs ? { ...r, stairs: () => stairs } : r;
    };
  };
  return lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm, { plan, roofs: reader }).map((st) => {
    const skips: LintSkipReason[] = [];
    const ctx = buildLintContext(st.ir, DEFAULT_RULESET, LINT_RULES, st.building, (reason) => skips.push(reason));
    stairUnderRoof.check(ctx);
    return { level: st.level!, skips };
  });
}

suite("a storey no stair arrives on", () => {
  it("files no skip when the roofs or the stairs pass the step budget; one a stair arrives on does", () => {
    for (const roofs of ["budget", undefined] as const) {
      expect(ruleAlone(GABLE_ATTIC, "budget", roofs).flatMap((s) => s.skips)).toEqual([]);
      expect(ruleAlone(THREE_STAIRS, "budget", roofs)).toEqual([
        { level: 2, skips: [] },
        { level: 3, skips: ["roof-line-budget"] },
      ]);
    }
  });

  it("is never read: the stair reader is not asked, so lint notes no step for it", () => {
    let asked = 0;
    const { ir, levels, plan } = resolvePlan(GABLE_ATTIC);
    const reader: typeof roofsAbove = (ls) => {
      const real = roofsAbove(ls);
      return (i) => {
        const r = real(i);
        return r && typeof r !== "string"
          ? {
              ...r,
              stairs: (arriving) => {
                asked++;
                return r.stairs(arriving);
              },
            }
          : r;
      };
    };
    for (const st of lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm, { plan, roofs: reader }))
      stairUnderRoof.check(buildLintContext(st.ir, DEFAULT_RULESET, LINT_RULES, st.building, () => {}));
    expect(asked).toBe(0);
  });

  it("reads the stair family's coverage `partial` where every older stair rule skipped it (`skipped` before this rule), pinned", async () => {
    // One storey, no storey height, a thousand `dir up` stairs past `MAX_STAIR_WORK` (as test/lint-stairs.test.ts
    // builds it) and a void: the seven older stair rules each file a plan-level skip (five `stair-budget`, two
    // `no-storey-height`), so on `main` before this rule the family read `skipped`. This rule has no storey
    // below to read here and files nothing, and the coverage counts a family `skipped` only when every one of
    // its rules filed a skip on every storey: it now reads `partial`. No existing reason is true of this rule
    // here, the coverage has no notion of a rule that cannot apply to a storey, and filing `single-storey`
    // would move every one-storey plan with a stair from `ran` to `partial`. Pinned so a change is a decision.
    await settleWorkerRpc();
    const place = (i: number) => [500 + (i % 40) * 3000, 500 + Math.floor(i / 40) * 3000];
    const stairs = Array.from({ length: 1000 }, (_, i) => {
      const [x, y] = place(i);
      return `  stair id=s${i} at (${x},${y}) size 1000x3000 dir up`;
    }).join("\n");
    const zigzag = Array.from({ length: 1998 }, (_, i) => `(${i * 50},${-1000 - (i % 2) * 100})`).join(" ");
    const ground = Array.from({ length: 2 }, (_, i) => `  outdoor paving at (${i * 2000},90000) size 1000x1000`).join(
      "\n",
    );
    const src = `plan "P" {\n  units mm\n  room id=r at (0,0) size 120000x80000\n  wall id=w exterior thickness 10 { ${zigzag} }\n${stairs}\n  void id=v0 at (500,500) size 1000x3000\n${ground}\n}\n`;
    expect(lintWithCoverage(src).coverage!.families.find((f) => f.family === "stairs")).toEqual({
      family: "stairs",
      status: "partial",
      skipped: [
        { reason: "stair-budget", why: "too many stairs, doors and walls on the storey to measure" },
        { reason: "no-storey-height", why: "the plan states no storey height" },
      ],
    });
  }, 60_000);
});

suite("which stairs arrive", () => {
  /** `n` storeys, each a room and the stop of one stair `s` climbing on, with no storey height or roof. */
  const tower = (n: number): string => {
    let s = 'plan "Tower" {\n  units mm\n';
    for (let i = 1; i <= n; i++)
      s += `  level ${i} "L${i}" {\n    room id=r${i} at (0,0) size 6000x6000\n    stair id=s at (1000,1000) size 1000x3000 dir up\n  }\n`;
    return `${s}}\n`;
  };

  it("is read in one pass over each storey's elements: the passes grow with the storeys, not their square", () => {
    // A count of the reads of each storey's `elements` while describe's reader runs, never a time. Building each
    // storey's table again for every storey above it read 54, 209, 819 and 3239 times here.
    const reads = [10, 20, 40, 80].map((n) => {
      const { levels } = resolvePlan(tower(n));
      let count = 0;
      const storeys = levels.map(
        (l) =>
          new Proxy(l.ir, {
            get: (t, k, r) => {
              if (k === "elements") count++;
              return Reflect.get(t, k, r);
            },
          }),
      );
      const facts = stairUnderRoofFacts(storeys);
      const passes = count;
      expect(facts.every((m) => m.size === 0)).toBe(true);
      expect(stairArrivalsByStorey(storeys).map((a) => a.length)).toEqual([0, ...Array<number>(n - 1).fill(1)]);
      return passes;
    });
    // One read of each storey's elements: n for n storeys.
    expect(reads).toEqual([10, 20, 40, 80]);
  });
});

suite("the printed height", () => {
  it("bounds the reading on both sides of a hundredth and the former thousandth rounding steps", () => {
    for (const edge of [1.1, 1.13, 229.27, 1999.98]) {
      for (const delta of [Number.EPSILON * edge, 0.00049, 0.0005, 0.00051, 0.00499, 0.005, 0.00501]) {
        for (const h of [edge - delta, edge, edge + delta]) {
          const low = Number(heightWords(h, false, 2000));
          const high = Number(heightWords(h, true, 2000));
          // Within 1e-6 mm of a hundredth the rest is float noise.
          expect(low).toBeLessThanOrEqual(h + 1e-6);
          expect(high).toBeGreaterThanOrEqual(h - 1e-6);
          expect(h - low).toBeLessThan(0.01);
          expect(high - h).toBeLessThan(0.01);
        }
      }
    }
  });

  it("rounds the outer surface up even a fraction of a thousandth above a hundredth", () => {
    const src = only("b").replaceAll("1200,5000", "1200,4994");
    expect(above(5894)).toBeGreaterThan(236.43);
    expect(above(5894)).toBeLessThan(236.4305);
    expect(ofCodes(src)[0]!.message).toContain("with at most 236.44 mm of headroom");
  });

  it("uses the strict limit when no hundredth can give a safe upper bound below it", () => {
    for (const stairHeadroomMm of [229.2797, 229.28]) {
      const [low] = ofCodes(only("b"), { ruleset: { stairHeadroomMm } });
      expect(low!.message).toContain(`with less than ${stairHeadroomMm} mm of headroom`);
      expect(low!.message).not.toContain("at most");
    }
    const [low] = ofCodes(only("b"), { ruleset: { stairHeadroomMm: 229.281 } });
    expect(low!.message).toContain("with at most 229.28 mm of headroom");
    expect(low!.message).toContain("less than 229.281 mm.");
  });

  it("is never at or above the limit it is compared with, and float noise does not move its last digit", () => {
    expect(heightWords(229.2796703724725, true, 2000)).toBe("229.28");
    expect(heightWords(229.2716, false, 2000)).toBe("229.27");
    // Rounded up, an upper limit this close would print 2000: it is rounded down instead.
    expect(heightWords(1999.996, true, 2000)).toBe("1999.99");
    expect(heightWords(1999.9996, false, 2000)).toBe("1999.99");
    expect(heightWords(1999.9996, true, 2000)).toBe("1999.99");
    // 1.1 × 100 and 1.13 × 100 are 110.00000000000001 and 112.99999999999999 in floats.
    expect(heightWords(1.1, true, 2000)).toBe("1.1");
    expect(heightWords(1.13, false, 2000)).toBe("1.13");
    // What a product and a difference leave in the last digits of a height.
    expect(heightWords(1306.0000000000002, true, 2000)).toBe("1306");
    expect(heightWords(3000.1 - 2570, false, 2000)).toBe("430.1");
    // More than that noise is a height of its own, and an upper limit is rounded up.
    expect(heightWords(1306.00001, true, 2000)).toBe("1306.01");
    // A hair under the limit is still under it.
    expect(heightWords(2000 - 1e-9, false, 2000)).toBe("1999.99");
    expect(heightWords(2000 - 1e-9, true, 2000)).toBe("1999.99");
  });

  it("drops the float noise of a whole plan's height and of a computed limit from the sentence", () => {
    const plan = (cy: number) => `plan "P" {
  units mm
  level 1 "Upper" height 2600 {
    wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    stair id=s at (3000,${cy}) size 3000x900 dir up
    roof overhang 500 wall w ridge x pitch 45 eaves 1600
  }
  level 2 "Attic" {
    stair id=s at (3000,${cy}) size 3000x900 dir down
    void at (3000,${cy}) size 3000x900
  }
}`;
    // 45°, so every height is a whole number; at this place the reading is 1306.0000000000002.
    expect(ofCodes(plan(2206))[0]!.message).toContain("with at most 1306 mm of headroom");
    const [low] = ofCodes(plan(2206), { ruleset: { stairHeadroomMm: 78 * 25.4 } });
    expect(low!.message).toContain("less than 1981.2 mm.");
  });
});

suite("the step meter", () => {
  it("reuses only the last arrivals table on this storey in this reading", () => {
    const { levels } = resolvePlan(THREE_STAIRS);
    const arriving = stairArrivalsByStorey(levels.map((l) => l.ir))[1]!;
    const a = arriving.slice(0, 1);
    const b = arriving.slice(1, 2);
    const reader = () => {
      const roofs = roofsAbove(levels)(1);
      if (!roofs || typeof roofs === "string") throw new Error("expected the attic roof");
      return (table: typeof arriving) => {
        const { value, steps } = countAnalysisSteps(() => roofs.stairs(table));
        if (typeof value === "string") throw new Error("expected a stair reading");
        return { ids: [...value.keys()].map((v) => v.id), steps };
      };
    };
    const read = reader();
    const first = read(a);
    expect(first.ids).toEqual(["a"]);
    expect(first.steps).toBeGreaterThan(0);
    expect(read(a)).toEqual({ ids: ["a"], steps: 0 });
    const second = read(b);
    expect(second.ids).toEqual(["b"]);
    expect(second.steps).toBeGreaterThan(0);
    expect(read(b)).toEqual({ ids: ["b"], steps: 0 });
    expect(read(a)).toEqual(first);
    expect(reader()(a)).toEqual(first);
    expect(read([]).ids).toEqual([]);
  });

  it("a reading that ran out of steps is kept too: the same table is not read again", () => {
    const { levels } = resolvePlan(THREE_STAIRS);
    const [one] = stairArrivalsByStorey(levels.map((l) => l.ir))[1]!;
    const roofs = roofsAbove(levels)(1);
    if (!roofs || typeof roofs === "string") throw new Error("expected the attic roof");
    const each = countAnalysisSteps(() => roofs.stairs([one!])).steps;
    const many = Array.from({ length: Math.ceil((2 * MAX_EVAL_STEPS) / each) }, () => one!);
    expect(countAnalysisSteps(() => roofs.stairs(many))).toEqual({ value: "budget", steps: MAX_EVAL_STEPS });
    expect(countAnalysisSteps(() => roofs.stairs(many))).toEqual({ value: "budget", steps: 0 });
  }, 30_000);

  it("every reading is charged before it runs: a meter one step from its end stops it", () => {
    const { levels } = resolvePlan(THREE_STAIRS);
    const storeys = levels.map((l) => l.ir);
    const layers = carrier(storeys)(1)!;
    const arriving = stairArrivalsByStorey(storeys)[1]!;
    const free = withStepMeter(0, () => stairsUnderRoof(storeys[1]!, layers, arriving));
    expect("value" in free && free.value.size).toBe(3);
    expect(free.used).toBeGreaterThan(1);
    expect(withStepMeter(MAX_EVAL_STEPS - 1, () => stairsUnderRoof(storeys[1]!, layers, arriving))).toHaveProperty(
      "signal",
    );
  });
});

suite("headroom on either slope at the exact limit (RM9.645)", () => {
  it.each([false, true])("uses unrounded millimetres, far eave %s", (far) => {
    for (const delta of [-0.001, 0, 0.001]) {
      // At 45° the rise from y = -100 or 8100 to the nearer corner is 2750 + delta.
      const near = 2650 + delta;
      const y = far ? 8000 - near - 500 : near;
      const run = `stair id=s at (1000,${y}) size 3000x500 dir`;
      const src = `plan "Limit" {
  level -1 height 2500 {
    wall exterior thickness 200 { (0,0) (8000,0) (8000,8000) (0,8000) close }
    roof overhang 300 ridge x pitch 45 eaves 1750
    ${run} up
  }
  level 1 { ${run} down }
}`;
      expect(compile(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      expect(underRoof(src, 1).s).toMatchObject({ head_at_most_mm: 2000 + delta });
      expect(ofCodes(src).map((d) => d.code)).toEqual(delta < 0 ? [LOW] : []);
    }
  });
});

suite("the headroom needed for a move or turn (RM9.645)", () => {
  // 1750 + 4100 - 2500 = 3350 mm at the ridge, 3100 across a centred 500 mm head.
  const plan = (y: number, size: string) => `plan "Move" {
  level 0 height 2500 {
    wall exterior thickness 200 { (0,0) (8000,0) (8000,8000) (0,8000) close }
    roof overhang 300 ridge x pitch 45 eaves 1750
    stair id=s at (1000,${y}) size ${size} dir up
  }
  level 1 { stair id=s at (1000,${y}) size ${size} dir down }
}`;

  it.each([
    ["3000x500", 3100, "Move `s`", 3750, "3000x500"],
    ["3000x500", 3350, "Turn it", 4000, "500x3000"],
    ["500x3000", 3350, "Move `s`", 4000, "500x3000"],
  ] as const)("reaches the limit for %s at %i mm", (size, limit, action, y, turned) => {
    const src = plan(2650, size);
    const fixed = plan(y, turned);
    for (const s of [src, fixed]) expect(compile(s).diagnostics).toEqual([]);
    // The same dust must count the same way in the advice and after following it.
    const opts = { ruleset: { stairHeadroomMm: limit + 1e-9 } };
    const ds = lint(src, opts);
    expect(ds.map((d) => d.code)).toEqual([LOW]);
    expect(ds[0]!.hints![0]).toContain(action);
    expect(lint(fixed, opts)).toEqual([]);
    const higher = { ruleset: { stairHeadroomMm: limit + 0.001 } };
    expect(ofCodes(src, higher)[0]!.hints![0]).not.toContain(action);
    expect(findings(fixed, higher)).toEqual([`${LOW}@s`]);
  });
});
