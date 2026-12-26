/**
 * `taste()` and `arch score --taste` (ADR 0032, plan-soundness PS5.1a): the exact arithmetic,
 * the report's shape and key order, the advice table, the validity cap and its layers, the
 * counted budget, each criterion's acceptance line from the design (§3), and the CLI contract
 * (exit 0 on a measurement, 2 on compile errors, 3 on bad usage).
 *
 * The corpus-wide laws live beside this file: `taste-separation` (row 5's monotone separation),
 * `taste-digests` (the pinned report table), `taste-invisible` (describe/lint/compile untouched),
 * `taste-equivariance` (translation and D4) and `taste-budget` (the measured budget).
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ERROR_CATALOG } from "../src/error-catalog.js";
import { fmtPermyriad } from "../src/num-format-exact.js";
import { fmtRatio, meanPermyriad, ramp, roundHalfUp } from "../src/taste/arith.js";
import { TASTE_CRITERIA } from "../src/taste/criteria.js";
import {
  compile,
  describe as describePlan,
  LINT_CODE_LAYERS,
  lint,
  taste,
  TASTE_ADVICE,
  TASTE_PROFILE_NAMES,
  TASTE_SUBSCORES,
  type TasteReport,
} from "../src/index.js";
import { tasteWithBudget } from "../src/taste/index.js";
import { TASTE_SOURCES, TASTE_WORLD } from "./helpers/taste-sources.js";
import { runArch } from "./helpers/cli.js";

const read = (p: string): string => readFileSync(p, "utf8");
const CHAIN = "test/defect-corpus/circulation-privacy/two-bed-chain";
const crit = (r: TasteReport, id: string) => r.criteria.find((c) => c.id === id)!;

describe("exact arithmetic", () => {
  it("fmtPermyriad prints an integer permyriad from its digits", () => {
    expect(fmtPermyriad(0)).toBe("0");
    expect(fmtPermyriad(5)).toBe("0.0005");
    expect(fmtPermyriad(5000)).toBe("0.5");
    expect(fmtPermyriad(6125)).toBe("0.6125");
    expect(fmtPermyriad(6667)).toBe("0.6667");
    expect(fmtPermyriad(10000)).toBe("1");
    for (let p = 0; p <= 10000; p++) expect(JSON.stringify(Number(fmtPermyriad(p)))).toBe(fmtPermyriad(p));
    expect(() => fmtPermyriad(10001)).toThrow(RangeError);
    expect(() => fmtPermyriad(0.5)).toThrow(RangeError);
  });

  it("roundHalfUp decides ties upward in integers, negatives included", () => {
    expect(roundHalfUp(1n, 2n)).toBe(1n);
    expect(roundHalfUp(-1n, 2n)).toBe(0n);
    expect(roundHalfUp(2n, 3n)).toBe(1n);
    expect(roundHalfUp(-5n, 3n)).toBe(-2n);
  });

  it("ramp maps zero → 0 and one → 10000, clamps, and reads lower-is-better ramps", () => {
    const r = (n: bigint, d: bigint) => ({ num: n, den: d });
    expect(ramp(r(0n, 1n), r(0n, 1n), r(1n, 1n))).toBe(0);
    expect(ramp(r(1n, 2n), r(0n, 1n), r(1n, 1n))).toBe(5000);
    expect(ramp(r(2n, 3n), r(0n, 1n), r(1n, 1n))).toBe(6667);
    expect(ramp(r(3n, 1n), r(0n, 1n), r(1n, 1n))).toBe(10000);
    // R14: rank 3 of 5 on the ramp 5 → 2 reads 2/3.
    expect(ramp(r(3n, 1n), r(5n, 1n), r(2n, 1n))).toBe(6667);
    expect(ramp(r(6n, 1n), r(5n, 1n), r(2n, 1n))).toBe(0);
    // R7: 0.06 on 0 → 8/100 is 0.75.
    expect(ramp(r(6n, 100n), r(0n, 1n), r(8n, 100n))).toBe(7500);
  });

  it("means are weighted and rounded half up; an empty mean is null", () => {
    expect(meanPermyriad([])).toBeNull();
    expect(
      meanPermyriad([
        { p: 5000, w: 1 },
        { p: 6667, w: 1 },
        { p: 10000, w: 1 },
      ]),
    ).toBe(7222);
    expect(
      meanPermyriad([
        { p: 1, w: 1 },
        { p: 2, w: 1 },
      ]),
    ).toBe(2);
    expect(fmtRatio(144n, 1200n, 4)).toBe("0.12");
    expect(fmtRatio(1n, 3n, 2)).toBe("0.33");
  });
});

describe("the advice table (A_* codes are advice, not diagnostics)", () => {
  it("every criterion has one row with an A_ code, a source and the words it asks with", () => {
    expect(TASTE_ADVICE.map((r) => r.id)).toEqual(TASTE_CRITERIA.map((c) => c.id));
    const codes = TASTE_ADVICE.map((r) => r.code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const row of TASTE_ADVICE) {
      expect(row.code).toMatch(/^A_[A-Z_]+$/);
      expect(ERROR_CATALOG[row.code], `${row.code} must not be in the error catalogue`).toBeUndefined();
      expect(row.source.length).toBeGreaterThan(10);
      expect(["V", "S", "M"]).toContain(row.verified);
      // A remembered value is verified before it ships (ADR 0032): no criterion ships on [M].
      expect(row.verified, `${row.id} ships on a remembered source`).not.toBe("M");
      expect(row.asks.length).toBeGreaterThan(10);
      expect(TASTE_SUBSCORES).toContain(row.subscore);
    }
    // The criteria's doc comments carry the same marks: an [M] may stand only as "[M] not
    // shipped" (named for honesty, never in a shipped `source`).
    const marks = [...read("src/taste/criteria.ts").matchAll(/\[(V|S|M)\]( not shipped)?/g)];
    expect(marks.length).toBeGreaterThanOrEqual(10);
    expect(
      marks.filter((m) => m[1] === "M" && m[2] === undefined).map((m) => m[0]),
      "a criterion's doc comment cites a remembered [M] source as if shipped",
    ).toEqual([]);
  });
});

describe("the report", () => {
  const r = taste(read(`${CHAIN}.arch`));

  it("has the fixed key order of the design (§2.2)", () => {
    expect(Object.keys(r)).toEqual([
      "profile",
      "ok",
      "score",
      "uncapped",
      "capped",
      "validity",
      "advisory",
      "coverage",
      "subscores",
      "criteria",
    ]);
    expect(Object.keys(r.validity)).toEqual(["pass", "warnings", "codes", "drafting"]);
    expect(Object.keys(r.validity.drafting)).toEqual(["warnings", "codes"]);
    expect(Object.keys(r.coverage)).toEqual(["rooms", "classified", "unclassified", "weight", "skipped"]);
    expect(Object.keys(r.subscores)).toEqual([...TASTE_SUBSCORES]);
    expect(Object.keys(r.criteria[0]!)).toEqual([
      "id",
      "name",
      "subscore",
      "kind",
      "weight",
      "assessable",
      "measured",
      "score",
      "source",
      "verified",
      "advice",
      "message",
      "evidence",
    ]);
    expect(r.criteria.map((c) => c.id)).toEqual([
      "R3",
      "R6",
      "R7",
      "R9",
      "R11",
      "R12",
      "R14",
      "R15",
      "R16",
      "R17",
      "R18",
      "R20",
      "R38",
      "R39",
    ]);
  });

  it("caps at 0.5 while a validity warning stands, and says what it was before", () => {
    expect(r.validity.pass).toBe(false);
    expect(r.validity.codes).toContain("W_ROOM_VIA_PRIVATE");
    expect(r.capped).toBe(true);
    expect(r.score).toBe(0.5);
    // RM9.20 (was 0.6875): R38 reads the chain's front door into its hall as 1, in circulation.
    // RM9.21 (was 0.7431): R39 reads its "Master Bedroom" as larger than its other bedroom, 1, in
    // geometry.
    expect(r.uncapped).toBe(0.7483);
  });

  it("a drafting-layer warning is listed and never caps", () => {
    const src = `plan "Drafted" {
  units mm
  grid 100
  room id=r_living at (0,0) size 3200x4200 label "Living Room" uses living
  walls from rooms exterior 200 partition 100
  door id=d_front on r_living.bottom at center width 900 swing into r_living
  window id=w_n on r_living.top at center width 1200
  dim (500,1000)->(2500,1000)
}`;
    const t = taste(src);
    expect(t.validity.drafting.codes).toEqual(["W_DIM_INSIDE"]);
    expect(t.validity.drafting.warnings).toBe(1);
    expect(t.validity.pass).toBe(true);
    expect(t.capped).toBe(false);
    // Not capped: the score is the uncapped total (0.875: R12 reads the one window as single aspect).
    expect(t.score).toBe(t.uncapped);
    expect(t.score).toBe(0.875);
  });

  it("a compile-channel warning never caps", () => {
    const src = `plan "Overlap" {
  units mm
  room id=a at (0,0) size 3000x3000 label "Living Room" uses living
  room id=b at (2000,0) size 3000x3000 label "Store" uses storage
}`;
    // The plan really carries the compile-channel warning…
    expect(compile(src).diagnostics.some((d) => d.code === "W_ROOM_OVERLAP" && d.severity === "warning")).toBe(true);
    // …and the cap counts exactly default lint()'s validity-layer warnings, nothing from compile().
    const t = taste(src);
    const validity = lint(src).filter((d) => LINT_CODE_LAYERS[d.code ?? ""] === "validity");
    expect(t.validity.codes).not.toContain("W_ROOM_OVERLAP");
    expect(t.validity.warnings).toBe(validity.length);
    expect(t.validity.pass).toBe(validity.length === 0);
  });

  it("a plan that does not resolve is not scored, and the call does not throw", () => {
    const t = taste(`plan "x" { room id=a at (0,0) size 1x }`);
    expect(t.ok).toBe(false);
    expect(t.score).toBeNull();
    expect(t.capped).toBe(false);
    expect(t.criteria).toEqual([]);
  });

  it("an unknown profile is a caller error", () => {
    expect(TASTE_PROFILE_NAMES).toEqual([
      "generic",
      "cn-residential-advisory",
      "uk-residential-advisory",
      "us-residential-advisory",
    ]);
    expect(() => taste(read(`${CHAIN}.arch`), { profile: "uk" })).toThrow(/unknown taste profile "uk"/);
    // A name every object inherits is not a profile, as `lint()` has it.
    for (const profile of ["constructor", "toString", "hasOwnProperty", "__proto__", ""]) {
      expect(() => taste(read(`${CHAIN}.arch`), { profile })).toThrow(RangeError);
      expect(() => taste(read(`${CHAIN}.arch`), { profile })).toThrow(`unknown taste profile "${profile}"`);
      expect(lint(read(`${CHAIN}.arch`), { profile }).map((d) => d.code)).toContain("E_UNKNOWN_PROFILE");
    }
  });

  it("a budget too small for a criterion skips it as taste-budget, counted, never run", () => {
    const t = tasteWithBudget(read(`${CHAIN}.arch`), {}, 0);
    expect(t.score).toBeNull();
    expect(t.criteria.every((c) => !c.assessable && c.reason === "taste-budget")).toBe(true);
    // RM9.20 (was 12): one more criterion, R38. RM9.21 (was 13): one more, R39.
    expect(t.coverage.skipped.map((s) => s.reason)).toEqual(Array(14).fill("taste-budget"));
    expect(t.coverage.weight).toEqual({ assessable: 0, total: 14 });
  });
});

describe("each criterion's acceptance line (design §3)", () => {
  const bad = taste(read(`${CHAIN}.arch`));
  const good = taste(read(`${CHAIN}.clean.arch`));

  it("R3: two-bed-chain scores 1/2 and its twin 2/2; two-bed (living and bedrooms at depth 2) scores 1", () => {
    expect(crit(bad, "R3").measured).toEqual({ num: 1, den: 2 });
    expect(crit(bad, "R3").score).toBe(0.5);
    expect(crit(bad, "R3").advice).toBe("A_INTIMACY_INVERSION");
    expect(crit(bad, "R3").evidence).toEqual([{ ids: ["r_living", "r_master"], fact: "depth 4 > depth 3" }]);
    expect(crit(good, "R3").measured).toEqual({ num: 2, den: 2 });
    expect(crit(good, "R3").advice).toBeNull();
    expect(crit(taste(read("examples/two-bed.arch")), "R3").score).toBe(1);
  });

  it("R7: a 12 m² net living room with a 1200 mm window at default heights reads 0.12 → 1; 600 mm reads 0.75", () => {
    const wide = crit(taste(read("test/taste-corpus/r7-small-window.good.arch")), "R7");
    expect(wide.score).toBe(1);
    expect(wide.evidence[0]!.fact).toBe("glazing 1.44 m² / net floor 12 m² = 0.12 (target 0.08); heights default");
    const narrow = crit(taste(read("test/taste-corpus/r7-small-window.arch")), "R7");
    expect(narrow.score).toBe(0.75);
    expect(narrow.measured).toEqual({ num: 0, den: 1 });
  });

  it("R7 says `heights default` per room: only a room whose own windows stand at 900/2100", () => {
    const src = `plan "Two rooms" {
  units mm
  grid 100
  room id=r_a at (0,0) size 3200x4200 label "Living Room" uses living
  room id=r_b at (3200,0) size 3200x4200 label "Bedroom" uses bedroom
  walls from rooms exterior 200 partition 100
  door id=d_front on r_a.bottom at center width 900 swing into r_a
  door id=d_ab between r_a and r_b at center width 900 swing into r_b
  window id=w_a on r_a.top at center width 1200 sill 300 head 2400
  window id=w_b on r_b.top at center width 1200
}`;
    const facts = crit(taste(src), "R7").evidence.map((e) => e.fact);
    expect(facts[0]).not.toContain("heights default");
    expect(facts[0]).toContain("glazing 2.52 m²");
    expect(facts[1]).toContain("; heights default");
  });

  it("R7 files a habitable room whose area rounds to 0 m² as a `too-small` skip, never silently", () => {
    const src = `plan "Speck" {
  units mm
  room id=r_a at (0,0) size 4000x3000 label "Living Room" uses living
  room id=r_s at (4000,0) size 40x40 label "Bedroom" uses bedroom
  wall id=shell exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
  door id=d_front on shell at 60% width 900
  window id=w_n on shell at 10% width 1500
}`;
    const t = taste(src);
    expect(t.coverage.skipped).toContainEqual({ criterion: "R7", reason: "too-small", room: "r_s" });
    expect(crit(t, "R7").measured?.den).toBe(1);
  });

  it("R14: two-bed-chain ranks 3 of 5 (0.6667), its twin 1 of 5 (1)", () => {
    expect(crit(bad, "R14").measured).toEqual({ num: 3, den: 5 });
    expect(crit(bad, "R14").score).toBe(0.6667);
    expect(crit(good, "R14").measured).toEqual({ num: 1, den: 5 });
    expect(crit(good, "R14").score).toBe(1);
  });

  /**
   * A garden storey with a front door into the hall, a living room and a study behind it, and at the end a
   * room `end` only the stair from the floor above reaches, or a door too with `joined` (the shape of
   * `test/access-policy.test.ts`'s cellar).
   */
  const onlyByStair = (end: string, joined = ""): string => `plan "P" {
  units mm
  level -1 "Garden" height 2800 {
    wall id=shell exterior thickness 200 { (0,0) (12000,0) (12000,5000) (0,5000) close }
    wall id=a partition thickness 100 { (3000,0) (3000,5000) }
    wall id=b partition thickness 100 { (6000,0) (6000,5000) }
    wall id=c partition thickness 100 { (9000,0) (9000,5000) }
    room id=study at (0,0) size 3000x5000 uses office
    room id=hall at (3000,0) size 3000x5000 uses hall
    room id=liv at (6000,0) size 3000x5000 uses living
    room id=end at (9000,0) size 3000x5000 uses ${end}
    door id=front on hall.bottom at center width 1000
    door id=d1 on a at 1500 width 900
    door id=d2 on b at 1500 width 900
    ${joined}
    stair id=s at (10000,300) size 1000x3000 dir up
  }
  level 0 "Street" height 2800 {
    wall id=shell0 exterior thickness 200 { (0,0) (12000,0) (12000,5000) (0,5000) close }
    room id=shop at (0,0) size 12000x5000 uses office
    door id=street on shop.bottom at 1000 from start width 900
    void at (10000,300) size 1000x3000
    stair id=s at (10000,300) size 1000x3000 dir down
  }
}`;
  const endOf = (src: string) => describePlan(src).levels![0]!.access.rooms.find((r) => r.id === "end");

  it("R3: a bedroom only a stair reaches is not nearer the entrance than the living room", () => {
    const src = onlyByStair("bedroom");
    // Counted from the stair it is at 1, and the living room, from the front door, at 2.
    expect(endOf(src)).toMatchObject({ reachable: true, depthFromEntrance: 1, bottleneckClearWidth: null });
    expect(crit(taste(src), "R3").reason).toBe("too-few-items");
    // With a door of its own it is walked to, at 3, and compared.
    const joined = onlyByStair("bedroom", "door id=d3 on c at 4500 width 900");
    expect(endOf(joined)!.depthFromEntrance).toBe(3);
    expect(crit(taste(joined), "R3").measured).toEqual({ num: 1, den: 1 });
  });

  it("R14: a store only a stair reaches is not of the rooms ranked, let alone the heart of them", () => {
    const src = onlyByStair("storage");
    expect(endOf(src)).toMatchObject({ reachable: true, depthFromEntrance: 1 });
    // The hall, then the study and the living room level with each other.
    expect(crit(taste(src), "R14").measured).toEqual({ num: 2, den: 3 });
    const joined = onlyByStair("storage", "door id=d3 on c at 4500 width 900");
    expect(crit(taste(joined), "R14").measured!.den).toBe(4);
  });

  // ---- PS5.1b: the eight remaining criteria (design §3 acceptance lines) ----

  const corpus = (name: string): TasteReport => taste(read(`test/taste-corpus/${name}.arch`));
  /** A bare plan of rooms (no walls, no openings): what the geometry criteria read. */
  const roomsOnly = (rooms: string[], extra: string[] = []): string =>
    [
      'plan "Rooms" {',
      "  units mm",
      "  grid 10",
      ...rooms.map((r) => `  ${r}`),
      ...extra.map((e) => `  ${e}`),
      "}",
    ].join("\n");

  it("R6: a bed in a room typed `uses kitchen` is 1 mismatch of 3 judged pieces; in the bedroom, 0", () => {
    const bad = crit(corpus("r6-bed-in-kitchen"), "R6");
    expect(bad.measured).toEqual({ num: 2, den: 3 });
    expect(bad.score).toBe(0.6667);
    expect(bad.advice).toBe("A_FURNITURE_USE_MISMATCH");
    expect(bad.evidence).toHaveLength(1);
    expect(bad.evidence[0]!.ids[1]).toBe("r_kitchen");
    expect(bad.message).toContain('"Kitchen"');
    const good = crit(corpus("r6-bed-in-kitchen.good"), "R6");
    expect(good.measured).toEqual({ num: 3, den: 3 });
    expect(good.advice).toBeNull();
  });

  it("R6 judges a home only, and never a bare work surface", () => {
    // A clinic's consulting-room basins are not bath fittings out of place.
    expect(crit(taste(read("examples/clinic.arch")), "R6").reason).toBe("non-dwelling");
    // The bungalow's laundry counter is a bench, not a kitchen fitting: every judged piece fits.
    const b = crit(taste(read("examples/bungalow.arch"), { world: TASTE_WORLD }), "R6");
    expect(b.score).toBe(1);
  });

  it("R9: a 2000 × 5000 bedroom (aspect 2.5) scores 0.5; a squarer twin scores 1", () => {
    const bad = crit(corpus("r9-long-bedroom"), "R9");
    expect(bad.score).toBe(0.5);
    expect(bad.evidence[0]!.fact).toContain("aspect 2.5 of the minimum enclosing rectangle");
    expect(crit(corpus("r9-long-bedroom.good"), "R9").score).toBe(1);
  });

  it("R9 reads the minimum rectangle of the SHAPE, never the bounding box", () => {
    // A 45°-turned square: its bounding box and its shape both say 1.
    const square = roomsOnly([
      'room id=r_a polygon (0,3000) (3000,0) (6000,3000) (3000,6000) label "Bedroom" uses bedroom',
    ]);
    expect(crit(taste(square), "R9").score).toBe(1);
    // A 45°-turned 2828 × 7071 rectangle: the bounding box (7000 × 7000) would say 1; the shape says 2.5.
    const turned = roomsOnly([
      'room id=r_a polygon (0,2000) (2000,0) (7000,5000) (5000,7000) label "Bedroom" uses bedroom',
    ]);
    const r9 = crit(taste(turned), "R9");
    expect(r9.score).toBe(0.5);
    expect(r9.evidence[0]!.fact).toContain("aspect 2.5 ");
    // An L reads its convex hull's rectangle: 4000 × 6000 here, aspect 1.5.
    const l = roomsOnly([
      'room id=r_a polygon (0,0) (4000,0) (4000,1000) (1000,1000) (1000,6000) (0,6000) label "Bedroom" uses bedroom',
    ]);
    expect(crit(taste(l), "R9").evidence[0]!.fact).toContain("aspect 1.5 ");
  });

  it("R11: living-via-bedrooms 0/1, its twin 1/1; the corpus pair 0/1 → 1/1", () => {
    const lvb = "test/defect-corpus/circulation-privacy/living-via-bedrooms";
    expect(crit(taste(read(`${lvb}.arch`)), "R11").measured).toEqual({ num: 0, den: 1 });
    expect(crit(taste(read(`${lvb}.clean.arch`)), "R11").measured).toEqual({ num: 1, den: 1 });
    const bad = crit(corpus("r11-kitchen-off-hall"), "R11");
    expect(bad.score).toBe(0);
    expect(bad.advice).toBe("A_KITCHEN_APART");
    expect(crit(corpus("r11-kitchen-off-hall.good"), "R11").score).toBe(1);
  });

  it("R12: every habitable window on one side scores 0.5; with `site` and that side the pole side, 0", () => {
    const one = read("test/taste-corpus/r12-single-aspect.arch");
    expect(crit(taste(one), "R12").score).toBe(0.5);
    expect(crit(corpus("r12-single-aspect.good"), "R12").score).toBe(1);
    // Northern hemisphere: the equator side is S, so the pole side is N, which both windows face.
    const north = one.replace("  grid 100\n", "  grid 100\n  site { street south hemisphere north }\n");
    const r12 = crit(taste(north), "R12");
    expect(r12.score).toBe(0);
    expect(r12.evidence[0]!.fact).toBe("habitable windows face N; the pole side is N");
    // Southern hemisphere: N is the equator side, so the same plan is 0.5 again.
    const south = one.replace("  grid 100\n", "  grid 100\n  site { street south hemisphere south }\n");
    expect(crit(taste(south), "R12").score).toBe(0.5);
    expect(crit(taste(read("examples/clinic.arch")), "R12").reason).toBe("non-dwelling");
  });

  it("R14, R15: a back garden shut off from the street joins no two rooms (RM1.3e)", () => {
    // Three houses, each with a bedroom behind its living room and a door onto a garden of its own.
    const row = (fenced: boolean) => {
      const house = (i: number) => {
        const [x, X] = [i * 6000, i * 6000 + 5000];
        return `wall id=s${i} exterior thickness 200 { (${x},0) (${X},0) (${X},8000) (${x},8000) close }
  wall id=p${i} partition thickness 100 { (${x},4000) (${X},4000) }
  room id=liv${i} at (${x},0) size 5000x4000 uses living
  room id=bed${i} at (${x},4000) size 5000x4000 uses bedroom
  door id=f${i} on s${i} at 2500 width 1000
  door id=m${i} on p${i} at 2500 width 900
  door id=g${i} on s${i} at 15500 width 900
  outdoor id=y${i} lawn at (${x},8100) size 5000x3900
  ${fenced ? `fence { (${x},8000) (${x},12000) (${X},12000) (${X},8000) }` : ""}`;
      };
      return `plan "Row" {\n  units mm\n  outdoor paving at (0,-2000) size 17000x1900\n  ${[0, 1, 2].map(house).join("\n  ")}\n}`;
    };
    for (const fenced of [false, true]) expect(crit(taste(row(fenced)), "R15").reason).toBe("too-few-items");
    // A studio walked to only across the closed garden is not of the building R14 ranks: three rooms, not four.
    const studio = `plan "S" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (9000,0) (9000,4000) (0,4000) close }
  wall id=a partition thickness 100 { (3000,0) (3000,4000) }
  wall id=b partition thickness 100 { (6000,0) (6000,4000) }
  room id=hall at (0,0) size 3000x4000 uses hall
  room id=living at (3000,0) size 3000x4000 uses living
  room id=bed at (6000,0) size 3000x4000 uses bedroom
  door id=front on shell at 1500 width 1000
  door id=d1 on a at 2000 width 900
  door id=d2 on b at 2000 width 900
  door id=back on shell at 17500 width 900
  outdoor paving at (0,-2000) size 9000x1900
  outdoor id=yard lawn at (0,4100) size 9000x7900
  fence { (0,4000) (0,12000) (9000,12000) (9000,4000) }
  wall id=st exterior thickness 200 { (1000,7000) (4000,7000) (4000,10000) (1000,10000) close }
  room id=studio at (1000,7000) size 3000x3000 uses office
  door id=ds on st at 1500 width 900
}`;
    expect(crit(taste(studio), "R14").measured).toEqual({ num: 1, den: 3 });
  });

  it("R15: bedroom-via-bedroom scores 0 on both twins; two bedrooms off one hall score 1; terrace-row pairs no two houses", () => {
    const bvb = "test/defect-corpus/circulation-privacy/bedroom-via-bedroom";
    expect(crit(taste(read(`${bvb}.arch`)), "R15").measured).toEqual({ num: 0, den: 1 });
    expect(crit(taste(read(`${bvb}.clean.arch`)), "R15").measured).toEqual({ num: 0, den: 1 });
    expect(crit(corpus("r15-bedroom-off-living"), "R15").score).toBe(0);
    expect(crit(corpus("r15-bedroom-off-living.good"), "R15").measured).toEqual({ num: 1, den: 1 });
    // Each house's bedrooms are joined only through the street: no pair is judged.
    expect(crit(taste(read("examples/terrace-row.arch"), { world: TASTE_WORLD }), "R15").reason).toBe("too-few-items");
  });

  it("R16: a small bedroom's door 350 mm from its corner passes; centred on the 3000 mm edge (1050 mm) fails", () => {
    const bad = crit(corpus("r16-door-mid-wall"), "R16");
    expect(bad.measured).toEqual({ num: 0, den: 1 });
    expect(bad.evidence[0]!.fact).toContain("jamb 1050 mm");
    expect(bad.advice).toBe("A_DOOR_OFF_CORNER");
    const good = crit(corpus("r16-door-mid-wall.good"), "R16");
    expect(good.measured).toEqual({ num: 1, den: 1 });
    expect(good.evidence[0]!.fact).toContain("jamb 350 mm");
    // The hall side of the door is circulation and not judged: one item, the bedroom's.
    expect(good.evidence.map((e) => e.ids[1])).toEqual(["r_bed"]);
  });

  it("R16 skips a non-rectilinear room as `non-rectangular-room`", () => {
    const src = roomsOnly(
      [
        'room id=r_h at (0,0) size 2000x3000 label "Hall" uses hall',
        'room id=r_a polygon (2000,0) (5000,0) (4000,3000) (2000,3000) label "Bedroom" uses bedroom',
      ],
      ["wall id=w partition thickness 100 { (2000,0) (2000,3000) }", "door id=d on w at 1500 width 900"],
    );
    expect(taste(src).coverage.skipped).toContainEqual({
      criterion: "R16",
      reason: "non-rectangular-room",
      room: "r_a",
    });
  });

  it("R17: four rooms on 7 axes read 7/4 (0.75); a partition 40 mm off its neighbour clusters with it, 600 mm does not", () => {
    expect(crit(corpus("r17-staggered-partition.good"), "R17").measured).toEqual({ num: 7, den: 4 });
    expect(crit(corpus("r17-staggered-partition.good"), "R17").score).toBe(0.75);
    expect(crit(corpus("r17-staggered-partition"), "R17").measured).toEqual({ num: 8, den: 4 });
    const grid = (offset: number): string =>
      roomsOnly([
        'room id=a at (0,0) size 4000x3500 label "Living Room" uses living',
        'room id=b at (4000,0) size 3000x3500 label "Dining Room" uses dining',
        `room id=c at (0,3500) size ${4000 + offset}x3500 label "Bedroom 1" uses bedroom`,
        `room id=d at (${4000 + offset},3500) size ${3000 - offset}x3500 label "Bedroom 2" uses bedroom`,
      ]);
    expect(crit(taste(grid(40)), "R17").measured).toEqual({ num: 6, den: 4 });
    expect(crit(taste(grid(40)), "R17").score).toBe(1);
    expect(crit(taste(grid(600)), "R17").measured).toEqual({ num: 7, den: 4 });
  });

  it("R17 needs four counted rooms: below that no plan can reach 1.5 axes per room (design's 3-room strip)", () => {
    // The design's acceptance line reads a 3-room strip as 6/3; three rooms can never reach the
    // ramp's 1.5, so R17 does not judge them (R17_MIN_ROOMS).
    const strip = roomsOnly([
      'room id=a at (0,0) size 3000x4000 label "Bedroom 1" uses bedroom',
      'room id=b at (3000,0) size 3000x4000 label "Bedroom 2" uses bedroom',
      'room id=c at (6000,0) size 3000x4000 label "Living Room" uses living',
    ]);
    expect(crit(taste(strip), "R17").reason).toBe("too-few-items");
  });

  it("R18: a 3000 × 3000 room scores 1; an L at 0.75 of its hull rectangle scores 0; a circle is skipped", () => {
    const sq = roomsOnly(['room id=a at (0,0) size 3000x3000 label "Bedroom" uses bedroom']);
    expect(crit(taste(sq), "R18").score).toBe(1);
    const l = crit(corpus("r18-l-shaped-bedroom"), "R18");
    expect(l.score).toBe(0);
    expect(l.evidence[0]!.fact).toContain("= 0.75 ");
    expect(l.advice).toBe("A_ROOM_IRREGULAR");
    expect(crit(corpus("r18-l-shaped-bedroom.good"), "R18").score).toBe(1);
    const circle = roomsOnly(['room id=a circle at (3000,3000) radius 2000 label "Bedroom" uses bedroom']);
    const t = taste(circle);
    expect(t.coverage.skipped).toContainEqual({ criterion: "R18", reason: "curved-room", room: "a" });
    // R9 reads a circle as aspect 1.
    expect(crit(t, "R9").score).toBe(1);
  });

  it("R20: a bath over the cloakroom scores 1, one at the far end scores 0; one storey is not judged", () => {
    const off = crit(corpus("r20-bath-off-the-stack"), "R20");
    expect(off.measured).toEqual({ num: 0, den: 2 });
    expect(off.score).toBe(0);
    expect(off.advice).toBe("A_WET_UNSTACKED");
    expect(off.message).toBe(
      '"Cloakroom" on level 1 stands over or under no bath or WC on level 2: 0 of 2 baths and WCs are stacked.',
    );
    expect(off.evidence).toEqual([
      { ids: ["r_wc"], fact: "no bath's or WC's floor overlaps it on level 2", level: 1 },
      { ids: ["r_bath"], fact: "no bath's or WC's floor overlaps it on level 1", level: 2 },
    ]);
    const on = crit(corpus("r20-bath-off-the-stack.good"), "R20");
    expect(on.measured).toEqual({ num: 2, den: 2 });
    expect(on.advice).toBeNull();
    expect(on.message).toBe("The two baths or WCs stand one over the other.");
    expect(on.evidence[0]).toEqual({
      ids: ["r_wc", "r_bath"],
      fact: "its floor overlaps a bath's or WC's on level 2 (above)",
      level: 1,
    });
    // One storey: nothing to stack.
    const one = taste(roomsOnly(['room id=a at (0,0) size 2000x2000 label "Bath" uses bath']));
    expect(crit(one, "R20").reason).toBe("too-few-items");
    expect(one.coverage.skipped).toContainEqual({ criterion: "R20", reason: "too-few-items" });
    // Several baths and WCs on a storey are each judged: hillside-villa's three en-suites stand over
    // none below, and its powder room under none above. Its utility room is not read.
    const villa = crit(taste(read("examples/hillside-villa.arch"), { world: TASTE_WORLD }), "R20");
    expect(villa.measured).toEqual({ num: 0, den: 4 });
    // The townhouse stacks its cloakroom and both bathrooms on one footprint.
    const town = crit(taste(read("examples/townhouse.arch"), { world: TASTE_WORLD }), "R20");
    expect(town.measured).toEqual({ num: 3, den: 3 });
  });

  describe("R20 reads the floors' shapes exactly, on the lattice, never their boxes", () => {
    const L = "(0,0) (4000,0) (4000,2000) (2000,2000) (2000,4000) (0,4000)";
    const plan = (lower: string, upper: string, grid = "  grid 10"): string =>
      [
        'plan "Stack" {',
        "  units mm",
        ...(grid ? [grid] : []),
        `  level 1 "Ground" { ${lower} }`,
        `  level 2 "First" { ${upper} }`,
        "}",
      ].join("\n");
    const wcL = `room id=w polygon ${L} label "WC" uses wc`;
    const r20 = (lower: string, upper: string, grid?: string) => crit(taste(plan(lower, upper, grid)), "R20").measured;
    const both = { num: 2, den: 2 };
    const neither = { num: 0, den: 2 };

    it("an L over an L, a bath on either arm (flush with the L's walls) or inside one, a triangle in the L", () => {
      expect(r20(wcL, `room id=b polygon ${L} label "Bath" uses bath`)).toEqual(both);
      expect(r20(wcL, 'room id=b at (0,0) size 4000x2000 label "Bath" uses bath')).toEqual(both);
      expect(r20(wcL, 'room id=b at (0,0) size 2000x4000 label "Bath" uses bath')).toEqual(both);
      expect(r20(wcL, 'room id=b at (0,2500) size 1500x1500 label "Bath" uses bath')).toEqual(both);
      expect(r20(wcL, 'room id=b polygon (0,0) (2000,0) (0,2000) label "Bath" uses bath')).toEqual(both);
    });

    it("a bath in the L's notch (inside its box, outside its floor), or only touching, is not stacked", () => {
      expect(r20(wcL, 'room id=b at (2500,2500) size 1500x1500 label "Bath" uses bath')).toEqual(neither);
      const wc = 'room id=w at (0,0) size 2000x2000 label "WC" uses wc';
      expect(r20(wc, 'room id=b at (2000,0) size 2000x2000 label "Bath" uses bath')).toEqual(neither);
    });

    it("the 1 mm margin is decided in integers: 1 mm across is not stacked, 1.1 mm is", () => {
      const bath = 'room id=b at (2000,0) size 2000x2000 label "Bath" uses bath';
      expect(r20('room id=w at (0,0) size 2001x2000 label "WC" uses wc', bath, "")).toEqual(neither);
      expect(r20('room id=w at (0,0) size 2001.1x2000 label "WC" uses wc', bath, "")).toEqual(both);
    });

    it("a circle over a square stacks; one beside it does not", () => {
      const sq = 'room id=w at (0,0) size 4000x4000 label "WC" uses wc';
      expect(r20(sq, 'room id=b circle at (2000,2000) radius 1500 label "Bath" uses bath')).toEqual(both);
      expect(r20(sq, 'room id=b circle at (6000,2000) radius 1500 label "Bath" uses bath')).toEqual(neither);
    });

    it("a repeated vertex is one corner: a closed ring, a doubled point, a closed triangle, a jog the grid snaps", () => {
      // Each reads 2 of 2 under a bath that stands in it (red team of #1007, round 2: both copies of
      // a repeated vertex were read as a straight run and the corner dropped).
      const wc = (ring: string) => `room id=w polygon ${ring} label "WC" uses wc`;
      const bath = (x: number) => `room id=b at (${x},200) size 1500x1500 label "Bath" uses bath`;
      expect(r20(wc("(0,0) (4000,0) (4000,4000) (0,4000) (0,0)"), bath(200), "")).toEqual(both);
      expect(r20(wc("(0,0) (4000,0) (4000,0) (4000,4000) (0,4000)"), bath(2400), "")).toEqual(both);
      expect(r20(wc("(0,0) (4000,0) (0,4000) (0,0)"), bath(200), "")).toEqual(both);
      expect(r20(wc("(0,0) (4020,0) (4000,0) (4000,4000) (0,4000)"), bath(2400), "  grid 100")).toEqual(both);
    });

    it("the margin holds on a polygon: 1 mm into the L's arm is not stacked, 1.1 mm is, flush is not", () => {
      const at = (x: string) => `room id=b at (${x},2000) size 1500x1500 label "Bath" uses bath`;
      expect(r20(wcL, at("2000"), "")).toEqual(neither);
      expect(r20(wcL, at("1999"), "")).toEqual(neither);
      expect(r20(wcL, at("1998.9"), "")).toEqual(both);
    });

    it("the verdict does not depend on where the L's ring starts or which way it runs", () => {
      const pts = ["(0,0)", "(4000,0)", "(4000,2000)", "(2000,2000)", "(2000,4000)", "(0,4000)"];
      for (const xy of ["2000", "1999", "1998.9", "1999.2"]) {
        const seen = new Set<string>();
        for (let k = 0; k < pts.length; k++)
          for (const dir of [1, -1]) {
            const ring = pts.map((_, i) => pts[(k + dir * i + 2 * pts.length) % pts.length]).join(" ");
            const bath = `room id=b at (${xy},${xy}) size 1500x1500 label "Bath" uses bath`;
            seen.add(JSON.stringify(r20(`room id=w polygon ${ring} label "WC" uses wc`, bath, "")));
          }
        expect([...seen], `bath at (${xy},${xy})`).toHaveLength(1);
      }
    });

    it("a utility room is not a sanitary facility: a bath over one is not judged", () => {
      const util = 'room id=w at (0,0) size 2000x2000 label "Utility" uses utility';
      const t = taste(plan(util, 'room id=b at (0,0) size 2000x2000 label "Bath" uses bath'));
      expect(crit(t, "R20").reason).toBe("too-few-items");
    });
  });

  describe("R38: the room the main entrance opens into", () => {
    /** A one-bedroom flat: a hall beside the living room, the front door on `front`'s outside wall. */
    const flat = (living: string, front: string, bedroom = 'label "Bedroom" uses bedroom'): string =>
      [
        'plan "Flat" {',
        "  units mm",
        "  grid 100",
        '  room id=r_hall at (0,0) size 2000x4000 label "Hall" uses hall',
        `  room id=r_living at (2000,0) size 4000x4000 ${living}`,
        `  room id=r_bed at (2000,4000) size 4000x3000 ${bedroom}`,
        "  walls from rooms exterior 200 partition 100",
        `  door id=d_front on ${front}.top at center width 900`,
        "  door id=d_hall_living between r_hall and r_living at center width 900",
        "  door id=d_living_bed between r_living and r_bed at 750 from start width 900",
        "}",
      ].join("\n");

    it("a door straight into a living room or a kitchen scores 0; into a hall or a corridor, 1", () => {
      const living = crit(corpus("r38-door-into-living"), "R38");
      expect(living.measured).toEqual({ num: 0, den: 1 });
      expect(living.score).toBe(0);
      expect(living.advice).toBe("A_NO_ENTRANCE_ROOM");
      expect(living.subscore).toBe("circulation");
      expect(living.message).toBe(
        'The main entrance opens straight into "Living", with no hall, foyer or entry between the door and the living space.',
      );
      expect(living.evidence).toEqual([
        {
          ids: ["d_front", "r_living"],
          fact: "opens straight into a living, dining or kitchen room with no entry, hall or circulation use",
        },
      ]);
      const hall = crit(corpus("r38-door-into-living.good"), "R38");
      expect(hall.measured).toEqual({ num: 1, den: 1 });
      expect(hall.advice).toBeNull();
      expect(hall.message).toBe(
        'The main entrance opens into "Hall", not straight into a living, dining or kitchen room.',
      );
      expect(hall.evidence).toEqual([
        { ids: ["d_front", "r_hall"], fact: "opens into a room with an entry, hall or circulation use" },
      ]);
      expect(crit(corpus("r38-door-into-kitchen"), "R38").score).toBe(0);
      expect(crit(corpus("r38-door-into-kitchen.good"), "R38").score).toBe(1);
    });

    it("the author's intent is the plan's: a living room that is also the entry passes, and says so", () => {
      expect(crit(taste(flat('label "Living" uses living', "r_living")), "R38").score).toBe(0);
      const entry = crit(taste(flat('label "Living" uses living entry', "r_living")), "R38");
      expect(entry.score).toBe(1);
      expect(entry.message).toBe('The main entrance opens into "Living", which also serves as an entry.');
      expect(entry.evidence[0]!.fact).toBe(
        "opens into a living, dining or kitchen room that also has an entry, hall or circulation use",
      );
      const hall = crit(taste(flat('label "Living" uses living hall', "r_living")), "R38");
      expect(hall.message).toBe('The main entrance opens into "Living", which also serves as an entry.');
      // A label sets the uses only where none are written: "Living Hall" reads as both, while
      // "Entry/Living" with `uses living` is a living room, the author's word.
      expect(crit(taste(flat('label "Living Hall"', "r_living")), "R38").message).toBe(
        'The main entrance opens into "Living Hall", which also serves as an entry.',
      );
      expect(crit(taste(flat('label "Entry/Living" uses living', "r_living")), "R38").score).toBe(0);
    });

    it("a studio's one room is not judged; a one-bedroom whose door opens into the living room is", () => {
      // The landing room is the plan's only habitable room: there is no other room to screen.
      const studio = flat('label "Studio" uses living kitchen bedroom', "r_living", 'label "Bath" uses bath');
      expect(crit(taste(studio), "R38").reason).toBe("too-few-items");
      expect(crit(taste(read("examples/one-room.arch")), "R38").reason).toBe("too-few-items");
      const oneBed = crit(taste(read("examples/studio.arch"), { world: TASTE_WORLD }), "R38");
      expect(oneBed.score).toBe(0);
      expect(oneBed.message).toContain('"Living / Kitchen"');
    });

    it("no day room, an unclassified landing room, a non-residential plan: not judged", () => {
      // A storey with no living, dining or kitchen room: a pass would be vacuous.
      expect(crit(taste(flat('label "Study" uses office', "r_living")), "R38").reason).toBe("too-few-items");
      const kitchen = 'label "Kitchen" uses kitchen';
      expect(crit(taste(flat('label "Room"', "r_living", kitchen)), "R38").reason).toBe("no-uses");
      expect(crit(taste(read("examples/clinic.arch"), { world: TASTE_WORLD }), "R38").reason).toBe("non-dwelling");
    });

    it("a tie is read door by door: all into a day room 0, all into a hall 1, split not judged", () => {
      const row = crit(taste(read("examples/terrace-row.arch"), { world: TASTE_WORLD }), "R38");
      expect(row.score).toBe(0);
      expect(row.message).toBe(
        'Each of the 4 doors that could be the front door opens straight into "Living", with no hall, foyer or entry between the door and the living space.',
      );
      expect(row.evidence).toHaveLength(4);
      expect(crit(taste(read("examples/museum-wings.arch"), { world: TASTE_WORLD }), "R38").score).toBe(1);
      // townhouse: one candidate opens into its hall, the other into a day room.
      const town = taste(read("examples/townhouse.arch"), { world: TASTE_WORLD });
      expect(crit(town, "R38").reason).toBe("no-main-entrance");
      expect(town.coverage.skipped).toContainEqual({ criterion: "R38", reason: "no-main-entrance" });
    });

    it("a tie of many doors names three rooms and counts the rest", () => {
      const houses = Array.from({ length: 5 }, (_, i) => [
        `room id=l${i} at (${i * 4000},0) size 4000x5000 label "Living ${i + 1}" uses living`,
        `room id=b${i} at (${i * 4000},5000) size 4000x3000 label "Bedroom ${i + 1}" uses bedroom`,
        `door id=f${i} on l${i}.top at center width 900`,
        `door id=g${i} between l${i} and b${i} at 750 from start width 900`,
      ]).flat();
      const row = crit(taste(roomsOnly(houses, ["walls from rooms exterior 200 partition 100"])), "R38");
      expect(row.message).toBe(
        'Each of the 5 doors that could be the front door opens straight into "Living 1", "Living 2", "Living 3" and 2 more, with no hall, foyer or entry between the door and the living space.',
      );
    });

    /** Two storeys joined by a stair: `lower` and `upper` are each storey's rooms and doors. */
    const twoStorey = (lower: string[], upper: string[]): string =>
      [
        'plan "Two storeys" {',
        "  units mm",
        "  grid 100",
        '  level 1 "Lower" {',
        ...lower.map((l) => `    ${l}`),
        "    walls from rooms exterior 200 partition 100",
        "    stair id=st at (500,500) size 1000x2800 dir up",
        "  }",
        '  level 2 "Upper" {',
        ...upper.map((l) => `    ${l}`),
        "    walls from rooms exterior 200 partition 100",
        "    stair id=st at (500,500) size 1000x2800 dir down",
        "    void id=v at (500,500) size 1000x2800",
        "  }",
        "}",
      ].join("\n");
    const living2 = [
      'room id=r_living at (0,0) size 6000x4000 label "Living" uses living',
      'room id=r_bed at (6000,0) size 3000x4000 label "Bedroom" uses bedroom',
      "door id=d_front on r_living.bottom at 4500 from start width 900",
      "door id=d_bed between r_living and r_bed at center width 900",
    ];

    it("every storey is asked: the front door above a basement, or above a garage, is the one judged", () => {
      // A basement with no door from the ground (f1 of the review of #1076).
      const basement = [
        'room id=r_store at (0,0) size 6000x4000 label "Store" uses storage',
        'room id=r_util at (6000,0) size 3000x4000 label "Plant" uses utility',
        "door id=d_su between r_store and r_util at center width 900",
      ];
      const f1 = crit(taste(twoStorey(basement, living2)), "R38");
      expect(f1.score).toBe(0);
      expect(f1.evidence).toEqual([
        {
          ids: ["d_front", "r_living"],
          fact: "opens straight into a living, dining or kitchen room with no entry, hall or circulation use",
          level: 2,
        },
      ]);
      // A garage storey whose only door is a garage door (f3b): the storey above holds the front
      // door, and its bedroom's own door out is no candidate.
      const garage = [
        'room id=r_garage at (0,0) size 6000x4000 label "Garage" uses garage',
        'room id=r_stairhall at (6000,0) size 3000x4000 label "Stair Hall" uses hall',
        "door id=d_gar garage on r_garage.bottom at center width 4800",
        "door id=d_gs between r_garage and r_stairhall at center width 900",
      ];
      const bedOut = [...living2, "door id=d_bedout on r_bed.top at center width 900"];
      const f3b = crit(taste(twoStorey(garage, bedOut)), "R38");
      expect(f3b.score).toBe(0);
      expect(f3b.evidence.map((e) => e.level)).toEqual([2]);
    });

    /** A plan of two storeys written out in full: `head` after `units`/`grid`, then each storey's lines. */
    const storeys2 = (head: string[], ground: string[], upper: string[]): string =>
      [
        'plan "Storeys" {',
        "  units mm",
        "  grid 100",
        ...head.map((l) => `  ${l}`),
        '  level 1 "Ground" {',
        ...ground.map((l) => `    ${l}`),
        "  }",
        '  level 2 "Upper" {',
        ...upper.map((l) => `    ${l}`),
        "  }",
        "}",
      ].join("\n");
    const WALLS = "walls from rooms exterior 200 partition 100";
    const UP = ["stair id=st at (500,500) size 1000x2800 dir up"];
    const DOWN = ["stair id=st at (500,500) size 1000x2800 dir down", "void id=v at (500,500) size 1000x2800"];
    /** A ground storey of a living room and a kitchen, `depth` deep, with the front door `front`. */
    const livingKitchen = (front: string, depth = 4000) => [
      `room id=r_living at (0,0) size 6000x${depth} label "Living" uses living`,
      `room id=r_kitchen at (6000,0) size 3000x${depth} label "Kitchen" uses kitchen`,
      WALLS,
      front,
      "door id=d_lk between r_living and r_kitchen at center width 900",
      ...UP,
    ];
    /** An upper storey: a landing or a sitting room (`up`) and a second room, with a door out on `out`. */
    const upperWith = (up: string, other: string, out: string[], extra: string[] = []) => [
      `room id=r_up at (0,0) size 5000x4000 ${up}`,
      `room id=r_other at (5000,0) size 4000x4000 ${other}`,
      WALLS,
      ...extra,
      ...out,
      "door id=d_uo between r_up and r_other at center width 900",
      ...DOWN,
    ];
    const deck = 'outdoor id=terrace deck at (2000,-2500) size 6000x2500 label "Roof Terrace"';

    it("(a) the door describe() names, on the lowest storey that names one, alone (t1, t2 of round 2)", () => {
      const site = ["north up", "site { street north }"];
      const terraces = [
        "door id=d_t1 on r_up.top at 3500 from start width 900",
        "door id=d_t2 on r_other.top at 1500 from start width 900",
      ];
      // t2: the card's own case. The street door opens into the living room; the upper storey's two
      // roof-terrace doors (basis `upper-storey`) are not read.
      const t2 = storeys2(
        site,
        [
          ...livingKitchen("door id=d_front on r_living.top at 4500 from start width 900"),
          "door id=d_back on r_kitchen.bottom at center width 900",
        ],
        upperWith('label "Landing" uses hall', 'label "Study" uses office', terraces, [deck]),
      );
      const r2t = crit(taste(t2), "R38");
      expect(r2t.score).toBe(0);
      expect(r2t.evidence.map((e) => [e.ids, e.level])).toEqual([[["d_front", "r_living"], 1]]);
      // t1: the street door opens into a hall; the living room's garden door and the sitting room's
      // terrace door above are not read.
      const t1 = storeys2(
        site,
        [
          'room id=r_hall at (0,0) size 2000x4000 label "Hall" uses hall',
          'room id=r_living at (2000,0) size 4000x4000 label "Living" uses living',
          WALLS,
          "door id=d_front on r_hall.top at 1400 from start width 900",
          "door id=d_garden on r_living.bottom at 1000 from start width 900",
          "door id=d_hl between r_hall and r_living at 3000 from r_hall.top width 900",
          ...UP,
        ],
        upperWith('label "Sitting Room" uses living', 'label "Study" uses office', terraces, [deck]),
      );
      expect(crit(taste(t1), "R38").score).toBe(1);
    });

    it("(c) a door onto the roof below (notWayIn) and a door onto a balcony are never read (r2, s5b)", () => {
      // r2: the ground storey is deeper than the one above, and the landing's door opens onto its roof,
      // which is no way in.
      const r2 = storeys2(
        [],
        livingKitchen("door id=d_front on r_living.top at 4500 from start width 900", 6000),
        upperWith('label "Landing" uses hall', 'label "Bedroom" uses bedroom', [
          "door id=d_roof on r_up.bottom at 3500 from start width 900",
        ]),
      );
      expect(crit(taste(r2), "R38").score).toBe(0);
      // s5b: the landing's door opens onto a balcony, which is no way in.
      const s5b = storeys2(
        [],
        livingKitchen("door id=d_front on r_living.top at 4500 from start width 900"),
        upperWith(
          'label "Landing" uses hall',
          'label "Bedroom" uses bedroom',
          ["door id=d_balc on r_up.top at 3500 from start width 900"],
          ['outdoor id=balc balcony at (2000,-1500) size 3000x1500 label "Balcony"'],
        ),
      );
      expect(crit(taste(s5b), "R38").score).toBe(0);
    });

    it("(d) nothing to name is silent, never a false report (t6, s2)", () => {
      // t6: the ground storey is entered by a cased opening, which the choice never names; the sitting
      // room's terrace door above is not read in its place.
      const t6 = storeys2(
        [],
        [
          'room id=r_hall at (0,0) size 2000x4000 label "Hall" uses hall',
          'room id=r_living at (2000,0) size 4000x4000 label "Living" uses living',
          WALLS,
          "opening id=o_front on r_hall.top at 1400 from start width 900",
          "door id=d_hl between r_hall and r_living at 3000 from r_hall.top width 900",
          ...UP,
        ],
        upperWith(
          'label "Sitting Room" uses living',
          'label "Bedroom" uses bedroom',
          ["door id=d_terrace on r_up.top at 3500 from start width 900"],
          [deck],
        ),
      );
      expect(crit(taste(t6), "R38").reason).toBe("no-main-entrance");
      // s2: the front door opens into the living room, and the landing above has a terrace door. Both are
      // candidates and read differently: not judged, and so no report on the landing's door.
      const s2 = storeys2(
        [],
        livingKitchen("door id=d_front on r_living.top at 4500 from start width 900"),
        upperWith(
          'label "Landing" uses hall',
          'label "Bedroom" uses bedroom',
          ["door id=d_terrace on r_up.top at 3500 from start width 900"],
          [deck],
        ),
      );
      const s2r = crit(taste(s2), "R38");
      expect(s2r.reason).toBe("no-main-entrance");
      expect(s2r.advice).toBeNull();
    });

    it("rooms on different storeys are named with their storey; a mixed pass and a plural pass say so", () => {
      // s7: the living room below and a sitting room above, each with a door out: both day rooms.
      const s7 = storeys2(
        [],
        livingKitchen("door id=d_front on r_living.top at 4500 from start width 900"),
        upperWith(
          'label "Sitting Room" uses living',
          'label "Bedroom" uses bedroom',
          ["door id=d_terrace on r_up.top at 3500 from start width 900"],
          [deck],
        ),
      );
      expect(crit(taste(s7), "R38").message).toBe(
        'Each of the 2 doors that could be the front door opens straight into "Living" on level 1 and "Sitting Room" on level 2, with no hall, foyer or entry between the door and the living space.',
      );
      // A tie into a hall and into a living room that is also the entry: the mixed pass.
      const pair = (a: string, b: string) =>
        roomsOnly(
          [
            `room id=a at (0,0) size 4000x5000 ${a}`,
            `room id=b at (4000,0) size 4000x5000 ${b}`,
            'room id=c at (0,5000) size 8000x3000 label "Bedroom" uses bedroom',
          ],
          [
            "walls from rooms exterior 200 partition 100",
            "door id=fa on a.top at center width 900",
            "door id=fb on b.top at center width 900",
            "door id=ab between a and b at center width 900",
            "door id=ac between a and c at 750 from start width 900",
          ],
        );
      expect(crit(taste(pair('label "Hall" uses hall', 'label "Living" uses living entry')), "R38").message).toBe(
        'Each of the 2 doors that could be the front door opens into "Hall" and "Living": an entrance space, or a day room that also serves as an entry.',
      );
      expect(
        crit(taste(pair('label "Living" uses living entry', 'label "Dining" uses dining hall')), "R38").message,
      ).toBe(
        'Each of the 2 doors that could be the front door opens into "Living" and "Dining", which also serve as an entry.',
      );
    });

    it("ways in on two storeys are read together: a garden door below and a foyer door above split", () => {
      // f2: a walk-out lower ground's garden door into the family room, and a street-level front
      // door into a foyer on the storey above. Neither storey names a main entrance (each has one way
      // in), and both are candidates that read differently, so it is not judged.
      const lower = [
        'room id=r_family at (0,0) size 6000x4000 label "Family Room" uses living',
        'room id=r_guest at (6000,0) size 3000x4000 label "Guest Bedroom" uses bedroom',
        "door id=d_garden on r_family.bottom at 4500 from start width 900",
        "door id=d_guest between r_family and r_guest at center width 900",
      ];
      const foyer = [
        'room id=r_foyer at (0,0) size 2000x4000 label "Foyer" uses entry',
        'room id=r_living at (2000,0) size 4000x4000 label "Living" uses living',
        "door id=d_front on r_foyer.top at 1400 from start width 900",
        "door id=d_fl between r_foyer and r_living at center width 900",
      ];
      expect(crit(taste(twoStorey(lower, foyer)), "R38").reason).toBe("no-main-entrance");
      // With the garden door gone, the foyer's door is the one way in, and it passes.
      const noGarden = lower.filter((l) => !l.includes("d_garden"));
      expect(crit(taste(twoStorey(noGarden, foyer)), "R38").score).toBe(1);
    });

    it("the studio test counts every storey: one living room below and bedrooms above is no studio", () => {
      // p1: the front door opens into the ground floor's one habitable room; the bedrooms are above.
      const ground = [
        'room id=r_living at (0,0) size 6000x4000 label "Living / Kitchen" uses living kitchen',
        'room id=r_wc at (6000,0) size 3000x4000 label "WC" uses wc',
        "door id=d_front on r_living.bottom at 4500 from start width 900",
        "door id=d_wc between r_living and r_wc at center width 800",
      ];
      const first = [
        'room id=r_landing at (0,0) size 3000x4000 label "Landing" uses hall',
        'room id=r_bed1 at (3000,0) size 3000x4000 label "Bedroom 1" uses bedroom',
        'room id=r_bed2 at (6000,0) size 3000x4000 label "Bedroom 2" uses bedroom',
        "door id=d_b1 between r_landing and r_bed1 at center width 800",
        "door id=d_b2 between r_bed1 and r_bed2 at center width 800",
      ];
      expect(crit(taste(twoStorey(ground, first)), "R38").score).toBe(0);
    });
  });

  describe("R39: a home's largest bedroom against its others", () => {
    /** A flat: a kitchen-dining room and a corridor with the bedrooms off it, each `w x h`, stacked
     *  down the corridor; `extra` lines (keeps) before the closing brace. With `doors` false, none is
     *  drawn. */
    const flat = (beds: ReadonlyArray<readonly [number, number]>, extra: string[] = [], doors = true): string => {
      const total = beds.reduce((n, [, h]) => n + h, 0);
      const lines = [
        'plan "Flat" {',
        "  units mm",
        "  grid 100",
        '  room id=r_kd at (0,0) size 4000x6000 label "Kitchen / Dining" uses kitchen dining',
        `  room id=r_corr at (4000,0) size 1200x${total} label "Corridor" uses circulation`,
      ];
      let y = 0;
      beds.forEach(([w, h], i) => {
        lines.push(`  room id=r_bed${i + 1} at (5200,${y}) size ${w}x${h} label "Bedroom ${i + 1}" uses bedroom`);
        y += h;
      });
      lines.push("  walls from rooms exterior 200 partition 100");
      if (doors) {
        lines.push(
          "  door id=d_front on r_corr.top at center width 900",
          "  door id=d_kd between r_corr and r_kd at center width 900",
        );
        for (let i = 1; i <= beds.length; i++)
          lines.push(`  door id=d_bed${i} between r_corr and r_bed${i} at 750 from start width 900`);
      }
      return [...lines, ...extra.map((l) => `  ${l}`), "}"].join("\n");
    };

    it("two bedrooms the same size score 0; a larger one 1 (the corpus pair)", () => {
      const equal = crit(corpus("r39-equal-bedrooms"), "R39");
      expect(equal.measured).toEqual({ num: 0, den: 1 });
      expect(equal.score).toBe(0);
      expect(equal.advice).toBe("A_BEDROOMS_EQUAL_SIZE");
      expect(equal.subscore).toBe("geometry");
      expect(equal.message).toBe(
        '"Bedroom 1" and "Bedroom 2" are the same size (net 9.55 m²): the home has no bedroom larger than the other.',
      );
      expect(equal.evidence).toEqual([{ ids: ["r_bed1", "r_bed2"], fact: "same net floor area, 9.55 m²" }]);
      const ranked = crit(corpus("r39-equal-bedrooms.good"), "R39");
      expect(ranked.measured).toEqual({ num: 1, den: 1 });
      expect(ranked.advice).toBeNull();
      expect(ranked.message).toBe(
        'The largest bedroom, "Bedroom 1", is larger than the other bedroom of its home (net 11.56 m² against 7.54 m² for the next largest).',
      );
    });

    it("three bedrooms: the two largest alike score 0, the two smallest alike 1", () => {
      // Drawn alike, 3500 x 3300 each; the corner room's second outside wall makes the net areas differ.
      const top = crit(corpus("r39-two-largest-bedrooms-equal"), "R39");
      expect(top.score).toBe(0);
      expect(top.message).toBe(
        '"Bedroom 2" and "Bedroom 1" are the same size (drawn alike, 3300 x 3500 mm): the home has no bedroom larger than the others.',
      );
      expect(top.evidence).toEqual([
        {
          ids: ["r_bed2", "r_bed1"],
          fact: "drawn alike, 3300 x 3500 mm to the wall centrelines (net 10.72 and 10.55 m²)",
        },
      ]);
      const below = crit(corpus("r39-two-largest-bedrooms-equal.good"), "R39");
      expect(below.score).toBe(1);
      expect(below.message).toContain("is larger than the 2 other bedrooms of its home");
      // Three drawn alike: every one is named.
      const three: Array<[number, number]> = [
        [3500, 3000],
        [3500, 3000],
        [3500, 3000],
      ];
      expect(crit(taste(flat(three)), "R39").message).toBe(
        '"Bedroom 2", "Bedroom 1" and "Bedroom 3" are all the same size (drawn alike, 3000 x 3500 mm): the home has no bedroom larger than the others.',
      );
    });

    it("drawn alike means the same width and depth; an equal area of another shape is not", () => {
      // 3000 x 4000 and 2000 x 6000: both 12 m² to the wall centrelines, but not drawn alike, and
      // their net areas differ, so the larger net area is the main bedroom.
      const shapes = flat([
        [3000, 4000],
        [2000, 6000],
      ]);
      expect(crit(taste(shapes), "R39").score).toBe(1);
      // Turned a quarter: 3500 x 3000 and 3000 x 3500 are drawn alike.
      const turned = flat([
        [3500, 3000],
        [3000, 3500],
      ]);
      expect(crit(taste(turned), "R39").score).toBe(0);
    });

    it("bedrooms the plan keeps the same size, by keeps that hold, are not judged", () => {
      const same: Array<[number, number]> = [
        [3500, 3000],
        [3500, 3000],
      ];
      const keeps = ["keep equal width r_bed1 r_bed2", "keep equal depth r_bed1 r_bed2"];
      const kept = taste(flat(same, keeps));
      expect(crit(kept, "R39").reason).toBe("kept-equal");
      expect(crit(kept, "R39").message).toBe(
        "Not judged: the plan keeps its largest bedrooms the same size. The criterion asks for a home's largest bedroom larger than each of its other bedrooms.",
      );
      expect(kept.coverage.skipped).toContainEqual({ criterion: "R39", reason: "kept-equal", room: "r_bed1" });
      // One measure alone is an alignment, not a statement of equal size.
      expect(crit(taste(flat(same, [keeps[0]!])), "R39").score).toBe(0);
      expect(crit(taste(flat(same, [keeps[1]!])), "R39").score).toBe(0);
      // A chain of keeps holds the first and the last equal too.
      const three: Array<[number, number]> = [
        [3500, 3000],
        [3500, 3000],
        [3500, 3000],
      ];
      const chain = [
        "keep equal width r_bed1 r_bed2",
        "keep equal width r_bed2 r_bed3",
        "keep equal depth r_bed1 r_bed2",
        "keep equal depth r_bed3 r_bed2",
      ];
      expect(crit(taste(flat(three, chain)), "R39").reason).toBe("kept-equal");
      // A bedroom the keeps leave out is still read against the largest.
      expect(crit(taste(flat(three, keeps)), "R39").score).toBe(0);
      // A broken keep, of any grade, is no statement of the plan as drawn: 3000 x 4000 and 4000 x 3000
      // are drawn alike (turned), but their widths and depths differ, so both keeps break.
      const turned: Array<[number, number]> = [
        [3000, 4000],
        [4000, 3000],
      ];
      for (const grade of ["", " soft", " advisory"]) {
        const broken = taste(
          flat(turned, [`keep equal width r_bed1 r_bed2${grade}`, `keep equal depth r_bed1 r_bed2${grade}`]),
        );
        const r39 = crit(broken, "R39");
        expect(r39.score, grade || "hard").toBe(0);
        expect(r39.message).toContain("drawn alike, 3000 x 4000 mm");
      }
    });

    it("homes are read apart; a home whose rooms cannot be told apart from another's is not judged", () => {
      expect(crit(taste(read("examples/terrace-row.arch"), { world: TASTE_WORLD }), "R39").reason).toBe(
        "too-few-items",
      );
      // Two ranked flats side by side, each with its own front door: their largest bedrooms are alike.
      const flatAt = (p: string, x0: number, x1: number, x2: number, front: string): string[] => [
        `  room id=${p}_liv at (${x0},0) size 4000x6000 label "Living ${p}" uses living kitchen`,
        `  room id=${p}_hall at (${x1},0) size 1200x6000 label "Hall ${p}" uses hall`,
        `  room id=${p}_b1 at (${x2},0) size 3500x3600 label "Bedroom 1 ${p}" uses bedroom`,
        `  room id=${p}_b2 at (${x2},3600) size 3500x2400 label "Bedroom 2 ${p}" uses bedroom`,
        `  door id=${p}_front ${front} at center width 900`,
        `  door id=${p}_dl between ${p}_hall and ${p}_liv at center width 900`,
        `  door id=${p}_d1 between ${p}_hall and ${p}_b1 at center width 800`,
        `  door id=${p}_d2 between ${p}_hall and ${p}_b2 at center width 800`,
      ];
      const twoFlats = (common: boolean): string =>
        [
          'plan "Two flats" {',
          "  units mm",
          "  grid 100",
          ...(common ? ['  room id=common at (0,6000) size 17400x1500 label "Common Corridor" uses circulation'] : []),
          ...flatAt("A", 0, 4000, 5200, common ? "between common and A_hall" : "on A_hall.top"),
          ...flatAt("B", 13400, 12200, 8700, common ? "between common and B_hall" : "on B_hall.top"),
          ...(common ? ["  door id=street on common.left at center width 1000"] : []),
          "  walls from rooms exterior 200 partition 100",
          "}",
        ].join("\n");
      const apart = crit(taste(twoFlats(false)), "R39");
      expect(apart.measured).toEqual({ num: 2, den: 2 });
      expect(apart.message).toBe("In each of the 2 homes the largest bedroom is larger than every other bedroom.");
      // A common corridor drawn inside the building joins the flats: one "home" with two kitchens.
      const joined = crit(taste(twoFlats(true)), "R39");
      expect(joined.reason).toBe("home-unclear");
      // A bedroom wing entered from the veranda, with no living, dining or kitchen room of its own.
      const veranda = [
        'plan "Veranda" {',
        "  units mm",
        "  grid 100",
        '  room id=liv at (0,0) size 5000x5000 label "Living" uses living kitchen',
        '  room id=main at (5000,0) size 4500x5000 label "Main Bedroom" uses bedroom',
        '  room id=lobby at (9500,0) size 1500x5000 label "Lobby" uses hall',
        '  room id=k1 at (11000,0) size 3500x2500 label "Child 1" uses bedroom',
        '  room id=k2 at (11000,2500) size 3500x2500 label "Child 2" uses bedroom',
        "  walls from rooms exterior 200 partition 100",
        "  door id=d_liv on liv.bottom at center width 900",
        "  door id=d_main on main.bottom at center width 900",
        "  door id=d_lobby on lobby.bottom at center width 900",
        "  door id=d_k1 between lobby and k1 at center width 800",
        "  door id=d_k2 between lobby and k2 at center width 800",
        "}",
      ].join("\n");
      expect(crit(taste(veranda), "R39").reason).toBe("home-unclear");
    });

    it("a house's sleeping floor is read; two wings of bedrooms off two stairs are not", () => {
      const house = (first: string[]): string =>
        [
          'plan "House" {',
          "  units mm",
          "  grid 100",
          '  level 1 "Ground" {',
          '    room id=hall at (0,0) size 2400x6000 label "Hall" uses hall',
          '    room id=liv at (2400,0) size 9600x6000 label "Living" uses living kitchen',
          "    walls from rooms exterior 200 partition 100",
          "    door id=front on hall.top at center width 900",
          "    door id=d_liv between hall and liv at 5000 from start width 900",
          "    stair id=s1 at (200,1500) size 900x3000 dir up",
          "    stair id=s2 at (10800,1500) size 900x3000 dir up",
          "  }",
          '  level 2 "First" {',
          ...first.map((l) => `    ${l}`),
          "    walls from rooms exterior 200 partition 100",
          "    stair id=s1 at (200,1500) size 900x3000 dir down",
          "    stair id=s2 at (10800,1500) size 900x3000 dir down",
          "  }",
          "}",
        ].join("\n");
      // One landing: the bedrooms are one home, the sleeping floor of the house below.
      const one = house([
        'room id=land at (0,0) size 2400x6000 label "Landing" uses circulation',
        'room id=b1 at (2400,0) size 4800x3000 label "Bedroom 1" uses bedroom',
        'room id=b2 at (2400,3000) size 4800x3000 label "Bedroom 2" uses bedroom',
        'room id=study at (7200,0) size 4800x6000 label "Study" uses office',
        "door id=d1 between land and b1 at center width 800",
        "door id=d2 between land and b2 at center width 800",
        "door id=d3 between b1 and study at center width 800",
      ]);
      expect(crit(taste(one), "R39").score).toBe(0);
      // Two landings, each off its own stair: one house or two, the plan does not say.
      const wings = house([
        'room id=landw at (0,0) size 2400x6000 label "West Landing" uses circulation',
        'room id=main at (2400,0) size 3600x6000 label "Main Bedroom" uses bedroom',
        'room id=k1 at (6000,0) size 3600x3000 label "Child 1" uses bedroom',
        'room id=k2 at (6000,3000) size 3600x3000 label "Child 2" uses bedroom',
        'room id=lande at (9600,0) size 2400x6000 label "East Landing" uses circulation',
        "door id=dm between landw and main at center width 800",
        "door id=dk1 between lande and k1 at center width 800",
        "door id=dk2 between lande and k2 at center width 800",
      ]);
      expect(crit(taste(wings), "R39").reason).toBe("home-unclear");
    });

    /** A plan of storeys, each its room lines, `walls from rooms` added to each. */
    const storeys = (...levels: string[][]): string =>
      [
        'plan "Storeys" {',
        "  units mm",
        "  grid 100",
        ...levels.flatMap((lines, i) => [
          `  level ${i + 1} "Storey ${i + 1}" {`,
          ...lines.map((l) => `    ${l}`),
          "    walls from rooms exterior 200 partition 100",
          "  }",
        ]),
        "}",
      ].join("\n");
    const ground = (stair: boolean): string[] => [
      'room id=hall at (0,0) size 2400x6000 label "Hall" uses hall',
      'room id=liv at (2400,0) size 9600x6000 label "Living / Kitchen" uses living kitchen',
      "door id=front on hall.top at center width 900",
      "door id=d_liv between hall and liv at 5000 from start width 900",
      ...(stair ? ["stair id=s1 at (200,1500) size 900x3000 dir up"] : []),
    ];
    const beds = [
      'room id=land at (0,0) size 2400x6000 label "Landing" uses circulation',
      'room id=b1 at (2400,0) size 4800x3000 label "Bedroom 1" uses bedroom',
      'room id=b2 at (2400,3000) size 4800x3000 label "Bedroom 2" uses bedroom',
      "door id=d1 between land and b1 at center width 800",
      "door id=d2 between land and b2 at center width 800",
    ];
    const down = "stair id=s1 at (200,1500) size 900x3000 dir down";
    it("a sleeping floor needs a stair or lift stopping inside the bedrooms' home", () => {
      // b3: the stair from the hall arrives on the landing, a room of the bedrooms' home.
      expect(crit(taste(storeys(ground(true), [...beds, down])), "R39").score).toBe(0);
      // b2: no stair at all, the first floor entered by its own door: a duplex flat, or a house?
      const noStair = storeys(ground(false), [...beds, "door id=up_front on land.left at center width 900"]);
      expect(crit(taste(noStair), "R39").reason).toBe("home-unclear");
      // f2: the stair arrives on a landing with a study; the bedrooms are a lodgers' wing off their own
      // lobby and door, which the stair does not reach.
      const lodgers = storeys(ground(true), [
        'room id=land at (0,0) size 2400x6000 label "Landing" uses circulation',
        'room id=study at (2400,0) size 2400x6000 label "Study" uses office',
        'room id=b1 at (4800,0) size 4800x3000 label "Room 1" uses bedroom',
        'room id=b2 at (4800,3000) size 4800x3000 label "Room 2" uses bedroom',
        'room id=lobby at (9600,0) size 2400x6000 label "Lodgers Lobby" uses circulation',
        "door id=d_study between land and study at center width 800",
        "door id=d1 between lobby and b1 at center width 800",
        "door id=d2 between lobby and b2 at center width 800",
        "door id=lodgers on lobby.right at center width 900",
        down,
      ]);
      expect(crit(taste(lodgers), "R39").reason).toBe("home-unclear");
    });

    it("a sleeping floor needs at most one kitchen on the other storeys (the arm otherKitchens <= 1)", () => {
      // c3: two kitchens on the storeys below (two flats?): the arm `otherKitchens <= 1`.
      const twoBelow = storeys(
        ground(true),
        [
          'room id=land1 at (0,0) size 2400x6000 label "Landing" uses circulation',
          'room id=liv1 at (2400,0) size 9600x6000 label "Living / Kitchen" uses living kitchen',
          "door id=d_liv1 between land1 and liv1 at 5000 from start width 900",
          down,
          "stair id=s2 at (1300,1500) size 900x3000 dir up",
        ],
        [...beds, "stair id=s2 at (1300,1500) size 900x3000 dir down"],
      );
      expect(crit(taste(twoBelow), "R39").reason).toBe("home-unclear");
    });

    it("a sleeping floor needs a storey with no day room of its own (the arm one.dayRooms === 0)", () => {
      // m9: the storey has a day room of its own, a family room the bedrooms do not reach: the arm
      // `one.dayRooms === 0`.
      const family = storeys(ground(true), [
        ...beds,
        'room id=fam at (7200,0) size 4800x6000 label "Family Room" uses living',
        down,
      ]);
      expect(crit(taste(family), "R39").reason).toBe("home-unclear");
    });

    it("a suite that is a bedroom and a sitting room, as large as the largest bedroom, is not judged", () => {
      const suite = (w: number): string =>
        [
          'plan "Suite" {',
          "  units mm",
          "  grid 100",
          '  room id=k0 at (-3000,0) size 3000x6000 label "Kitchen / Dining" uses kitchen dining',
          '  room id=hall at (0,0) size 1500x6000 label "Hall" uses hall',
          '  room id=b1 at (1500,0) size 3500x3000 label "Bedroom 1" uses bedroom',
          '  room id=b2 at (1500,3000) size 3500x3000 label "Bedroom 2" uses bedroom',
          `  room id=suite at (5000,0) size ${w}x6000 label "Main Suite" uses bedroom living`,
          "  walls from rooms exterior 200 partition 100",
          "  door id=front on hall.top at center width 900",
          "  door id=dk0 between hall and k0 at center width 900",
          "  door id=d1 between hall and b1 at center width 800",
          "  door id=d2 between hall and b2 at center width 800",
          "  door id=d_suite between b1 and suite at center width 800",
          "}",
        ].join("\n");
      // m7: the suite (5000 x 6000) is larger than either bedroom: it may be the main bedroom.
      const big = taste(suite(5000));
      expect(crit(big, "R39").reason).toBe("mixed-bedroom");
      expect(big.coverage.skipped).toContainEqual({ criterion: "R39", reason: "mixed-bedroom", room: "suite" });
      // A suite smaller than the bedrooms leaves the two equal bedrooms to be read.
      expect(crit(taste(suite(1500)), "R39").score).toBe(0);
    });

    it("bedrooms on two storeys, a non-residential plan, a single bedroom, no doors: not judged", () => {
      expect(crit(taste(read("examples/townhouse.arch"), { world: TASTE_WORLD }), "R39").reason).toBe("no-dwelling");
      expect(crit(taste(read("examples/clinic.arch"), { world: TASTE_WORLD }), "R39").reason).toBe("non-dwelling");
      expect(crit(taste(read("examples/studio.arch"), { world: TASTE_WORLD }), "R39").reason).toBe("too-few-items");
      // Bedrooms with no door are in no home with a living, dining or kitchen room.
      const same: Array<[number, number]> = [
        [3500, 3000],
        [3500, 3000],
      ];
      expect(crit(taste(flat(same, [], false)), "R39").reason).toBe("home-unclear");
      expect(crit(taste(flat(same)), "R39").score).toBe(0);
    });

    it("the examples: a bungalow's two bedrooms drawn alike, a two-bed flat with a master bedroom", () => {
      const bungalow = crit(taste(read("examples/bungalow.arch"), { world: TASTE_WORLD }), "R39");
      expect(bungalow.score).toBe(0);
      expect(bungalow.evidence[0]!.fact).toBe(
        "drawn alike, 3000 x 4800 mm to the wall centrelines (net 13.49 and 13.25 m²)",
      );
      expect(crit(taste(read("examples/two-bed.arch"), { world: TASTE_WORLD }), "R39").score).toBe(1);
    });

    it("never names an area to make a bedroom", () => {
      for (const { name, src } of TASTE_SOURCES) {
        const c = crit(taste(src, { world: TASTE_WORLD }), "R39");
        expect(c.message, name).not.toMatch(/\b(reduce|shrink|enlarge|smaller than|at least|should|make)\b/i);
      }
    }, 60_000);
  });

  it("an upper storey is skipped for the depth readers, filed with its level", () => {
    const t = taste(read("examples/townhouse.arch"), { world: TASTE_WORLD });
    const upper = t.coverage.skipped.filter((s) => s.reason === "upper-storey");
    expect(upper.map((s) => `${s.criterion}@${s.level}`)).toEqual(["R3@2", "R3@3", "R14@2", "R14@3", "R15@2", "R15@3"]);
  });
});

describe("messages name rooms by label, never by id (the lint iron law, applied to taste)", () => {
  it("every room a message names is named by its label (an id only for a room with none)", () => {
    const bad: string[] = [];
    let quoted = 0;
    for (const { name, src } of TASTE_SOURCES) {
      const t = taste(src, { world: TASTE_WORLD });
      const s = describePlan(src, { world: TASTE_WORLD });
      const rooms = [...s.rooms, ...(s.levels ?? []).flatMap((l) => l.rooms)];
      // What a person would call each room: its label, or its id when it has no label.
      const names = new Set(rooms.map((r) => r.label ?? r.id));
      for (const c of t.criteria) {
        for (const m of c.message.matchAll(/"([^"]+)"/g)) {
          quoted++;
          if (!names.has(m[1]!)) bad.push(`${name} ${c.id}: ${m[1]} in ${c.message}`);
        }
      }
    }
    expect(quoted).toBeGreaterThan(50); // the check reached messages that name rooms
    expect(bad).toEqual([]);
  }, 300_000);
});

describe("arch score --taste (the CLI contract)", () => {
  const run = (args: string[], input?: string) => runArch(args, { input });

  it("--json prints taste()'s report and exits 0, capped or not", async () => {
    const r = await run(["score", `${CHAIN}.arch`, "--taste", "generic", "--json"]);
    expect(r.status).toBe(0);
    expect(JSON.parse(r.stdout)).toEqual(taste(read(`${CHAIN}.arch`)));
  }, 30000);

  it("prints a human summary line and exits 0", async () => {
    const r = await run(["score", `${CHAIN}.arch`, "--taste", "generic"]);
    expect(r.status).toBe(0);
    // RM9.20 (was "uncapped 0.6875 · judged 10/12"): R38 judges the chain's front door, which opens
    // into its hall, 1, lifting the circulation subscore, and its weight is added. RM9.21 (was
    // "uncapped 0.7431 · judged 11/13"): R39 judges the chain's two bedrooms, the "Master Bedroom"
    // the larger, 1, lifting the geometry subscore, and its weight is added.
    expect(r.stdout).toBe("taste generic: 0.5 (capped; uncapped 0.7483) · judged 12/14 of the weight\n");
    expect(r.stderr).toContain("A_INTIMACY_INVERSION");
  }, 30000);

  it("--taste with --brief is a usage error (exit 3)", async () => {
    const r = await run(["score", `${CHAIN}.arch`, "--taste", "generic", "--brief", "x.json"]);
    expect(r.status).toBe(3);
  }, 30000);

  it("an unknown profile exits 3 with a did-you-mean", async () => {
    const r = await run(["score", `${CHAIN}.arch`, "--taste", "generik"]);
    expect(r.status).toBe(3);
    expect(r.stderr).toContain('did you mean "generic"');
  }, 30000);

  it("a plan with compile errors exits 2 and prints them", async () => {
    const r = await run(["score", "-", "--taste", "generic", "--json"], `plan "x" { room id=a at (0,0) size 1x }`);
    expect(r.status).toBe(2);
    expect(JSON.parse(r.stdout).ok).toBe(false);
  }, 30000);
});
