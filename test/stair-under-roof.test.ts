/**
 * A stair that arrives under the roof of a storey below (card RM9.298, issue #1878): `W_STAIR_PAST_ROOF`,
 * `W_STAIR_HEADROOM_LOW` and the `under_roof` of `describe --facts stairs`, on the issue's own plan
 * (`test/tables/stair-under-roof-plans.ts`).
 *
 * Held here: the 0.00 m lines and the heights over each stair worked by hand and compared with the fact and
 * the messages; `a` reports nothing, `b` the headroom warning, `c` the warning past the line, one finding for a
 * stair and its void; the same verdicts and figures in all eight orientations; a roof that declares no lining
 * gives an upper limit in its keys and its words and never more than that; two roofs over a stair are a
 * coverage skip and an omitted fact; the limit is the ruleset's. The byte-identity law of the plans with no
 * stair under a carried roof is `test/stair-under-roof-byte-identity.test.ts`.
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
import { carrier } from "../src/analyze/carried-roof.js";
import { stairArrivals, stairsUnderRoof } from "../src/analyze/stair-headroom.js";
import { MAX_EVAL_STEPS, withStepMeter } from "../src/expr.js";
import { diagnosticRule } from "../src/lint/provenance.js";
import { diagnosticToJson } from "../src/diagnostic-json.js";
import {
  LINED,
  LOWER_FILE,
  only,
  placed,
  THREE_STAIRS,
  TWO_ROOFS,
  UPPER_FILE,
  VOID_A_PAST,
  WITHOUT_VOID_C,
} from "./tables/stair-under-roof-plans.js";

const PAST = "W_STAIR_PAST_ROOF";
const LOW = "W_STAIR_HEADROOM_LOW";
const r2 = (v: number): number => Math.round(v * 100) / 100;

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
      c: { roof_level: 2, unlined: true, head_at_most_mm: 0, flight_at_most_mm: 0, past_line: true },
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
      "In a loft conversion of a dwelling with no room for that, Approved Document K (2013) 1.13 and Diagram 1.4 accept less, measured at the centre and at the side of the stair's width: set `stairHeadroomMm` to the figure that applies.",
      "That roof declares no ceiling lining above this floor, so the height is read to its outer surface: the clear height is less by the roof's build-up.",
    ]);
    const [past] = ofCodes(only("c"));
    expect(past!.message).toBe(
      'The stair in "Attic" on level 3 arrives past the roof: the roof of level 2 meets this floor on the line y 907.61 (x 0 to 9000), and the stair and the void over it go past that line, where there is no headroom at all.',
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
    expect(stairArrivals(storeys, 0)).toEqual([]);
    expect(
      stairArrivals(storeys, 1).map((a) => [
        a.v.id,
        a.v.dir,
        a.run.dir,
        a.run === levels[0]!.ir.elements.find((e) => e.id === a.v.id),
      ]),
    ).toEqual([
      ["a", "down", "up", true],
      ["b", "down", "up", true],
      ["c", "down", "up", true],
    ]);
  });
});

suite("a stair and its void", () => {
  it("are one finding, whichever of them goes past the line", () => {
    const words = (src: string) => ofCodes(src).map((d) => /and (the [^,]+) past that line/.exec(d.message)?.[1]);
    expect(words(only("c"))).toEqual(["the stair and the void over it go"]);
    expect(words(WITHOUT_VOID_C).slice(-1)).toEqual(["the stair goes"]);
    expect(words(VOID_A_PAST)).toEqual(["the void over the stair goes"]);
    // The void past the line does not lower the heights over the stair: the fact says so with `past_line`.
    expect(underRoof(VOID_A_PAST, 3).a).toEqual({
      roof_level: 2,
      unlined: true,
      head_at_most_mm: 2553.199,
      flight_at_most_mm: 2553.199,
      past_line: true,
    });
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
      "p.c": { roof_level: 2, unlined: true, head_at_most_mm: 0, flight_at_most_mm: 0, past_line: true },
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
    expect(underRoof(LINED, 3)).toEqual({
      a: { roof_level: 2, head_mm: 430, flight_mm: 430 },
      b: { roof_level: 2, head_mm: 0, flight_mm: 0, past_line: true },
      c: { roof_level: 2, head_mm: 0, flight_mm: 0, past_line: true },
    });
    expect(findings(LINED)).toEqual([`${LOW}@a`, `${PAST}@b`, `${PAST}@c`]);
    const [low] = ofCodes(LINED);
    expect(low!.message).toBe(
      'The stair in "Attic" on level 3 arrives under the roof\'s lining of level 2 with 430 mm of headroom at its head, where its top step meets this floor: less than 2000 mm.',
    );
    expect(low!.hints).toHaveLength(2);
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

suite("the step meter", () => {
  it("every reading is charged before it runs: a meter one step from its end stops it", () => {
    const { levels } = resolvePlan(THREE_STAIRS);
    const storeys = levels.map((l) => l.ir);
    const layers = carrier(storeys)(1)!;
    const free = withStepMeter(0, () => stairsUnderRoof(storeys, 1, layers));
    expect("value" in free && free.value.size).toBe(3);
    expect(free.used).toBeGreaterThan(1);
    expect(withStepMeter(MAX_EVAL_STEPS - 1, () => stairsUnderRoof(storeys, 1, layers))).toHaveProperty("signal");
  });
});
