/**
 * The headroom of a stair arriving under a roof with hips, a `roof polygon`, or the roof of a plan's lowest or only
 * storey (card RM9.572): a figure where the declared faces cover the stair and its void, a reason where not.
 *
 * The house is 9000 x 8000 mm on its centrelines with 300 mm walls. By hand, under a 40 degree eave whose lining starts
 * 700 mm above the attic floor at the inner face (y 150), the lining over a head at y 1150 is 700 + 1000 tan 40° = 1539.10.
 */
import { describe as suite, expect, it } from "vitest";
import { stairUnderRoofFacts } from "../src/analyze/stair-headroom.js";
import { countAnalysisSteps } from "../src/analysis-steps.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import { compile, describe, lint, lintWithCoverage, resolvePlan } from "../src/index.js";
import { stairUnderRoofLawRows } from "./helpers/stair-under-roof-law.js";

const LOW = "W_STAIR_HEADROOM_LOW";
const PAST = "W_STAIR_PAST_ROOF";
const SHELL = "wall id=shell exterior thickness 300 { (0,0) (9000,0) (9000,8000) (0,8000) close }";
const HIPS = "edges eave eave eave eave";
/** A roof whose eaves and lining stand `eaves` and `ceiling` above the attic floor, `up` more where it is written. */
const roofed =
  (form = HIPS, eaves = 900, ceiling: number | null = 700, pitch = 40) =>
  (up: number) =>
    `roof overhang 500 wall shell ${form} pitch ${pitch} eaves ${eaves + up}${ceiling === null ? "" : ` ceiling ${ceiling + up}`}`;
const OUTLINE = "(-500,-500) (9500,-500) (9500,8500) (-500,8500)";
const poly =
  (form = HIPS, eaves = 900, ring = OUTLINE) =>
  (up: number) =>
    `roof polygon ${ring} ${form} pitch 40 eaves ${eaves + up}`;
type Roof = (up: number) => string;
interface Opts {
  y?: number;
  x?: number;
  size?: string;
  height?: string;
  hole?: string;
  extra?: string;
}
/** The stair climbs from storey 1 to the attic, storey 2; the roof is written on `on`. */
const attic = (on: 1 | 2, roof: Roof, o: Opts = {}): string => {
  const at = `at (${o.x ?? 4000},${o.y ?? 1150}) size ${o.size ?? "1000x3300"}`;
  return `plan "A" {
  units mm
  level 1 "Ground" ${o.height ?? "height 2700"} {
    ${SHELL}
    stair id=s ${at} dir up
    ${on === 1 ? roof(2700) : ""}
  }
  level 2 "Attic" height 2700 {
    ${SHELL}
    ${o.hole ?? `void ${at}`}
    stair id=s ${at} dir down
    ${on === 2 ? roof(0) : ""}
    ${o.extra ?? ""}
  }
}`;
};
/** The attic drawn alone, with or without a `level`. */
const lone = (roof: Roof, dir = "down", level = false): string => {
  const body = `${SHELL}\n  stair id=s at (4000,1150) size 1000x3300 dir ${dir}\n  ${roof(0)}`;
  return `plan "A" {\n  units mm\n  ${level ? `level 2 "Attic" { ${body} }` : body}\n}`;
};
const said = (src: string) => lint(src).filter((d) => d.code === LOW || d.code === PAST);
const codes = (src: string) => said(src).map((d) => d.code);
/** The fact of the last storey's stair. */
const fact = (src: string) => {
  expect(compile(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  const d = describe(src, { facts: ["stairs"] });
  const s = (d.levels?.at(-1) ?? d).stairs![0]!;
  return s.under_roof_omitted ?? s.under_roof;
};
const skips = (src: string) =>
  (lintWithCoverage(src).coverage!.families.find((f) => f.family === "stairs")!.skipped ?? []).map((s) => s.reason);
const lined = (roof_level: number, mm: number) => ({ roof_level, head_mm: mm, flight_mm: mm });
/** The outer plane over a head at y 1150 is measured from the outer wall face, y −150. */
const OUTER = Math.round((900 + 1300 * Math.tan((40 * Math.PI) / 180)) * 1000) / 1000;

suite("a stair under a roof with hips or a polygon", () => {
  it("reads as under the gable that gives the same slope, wherever the roof is written", () => {
    for (const on of [1, 2] as const) {
      expect(fact(attic(on, roofed("ridge x")))).toEqual(lined(on, 1539.1));
      expect(fact(attic(on, roofed()))).toEqual(lined(on, 1539.1));
      expect(codes(attic(on, roofed()))).toEqual([LOW]);
    }
  });

  it("moves with each number of the plan, and is silent where there is height", () => {
    const at = (r: Roof, o?: Opts) => (fact(attic(1, r, o)) as { head_mm: number }).head_mm;
    expect(at(roofed(HIPS, 900, 600))).toBeCloseTo(1439.1, 3);
    expect(at(roofed(HIPS, 900, 700, 20))).toBeCloseTo(700 + 1000 * Math.tan(Math.PI / 9), 3);
    expect(at(roofed(), { y: 1160 })).toBeCloseTo(700 + 1010 * Math.tan((40 * Math.PI) / 180), 3);
    // Beside the west hip the west eave's face is the lower.
    expect(at(roofed(), { x: 650 })).toBeCloseTo(700 + 500 * Math.tan((40 * Math.PI) / 180), 3);
    expect(codes(attic(1, roofed(), { y: 2200 }))).toEqual([]);
    expect(codes(attic(1, roofed(HIPS, 1900, 1700)))).toEqual([]);
  });

  it("reads the outer planes as an upper limit where no lining rises above the floor", () => {
    const unlined = { roof_level: 1, unlined: true, head_at_most_mm: OUTER, flight_at_most_mm: OUTER };
    expect(fact(attic(1, roofed(HIPS, 900, null)))).toEqual(unlined);
    // The polygon's own eave stands at y −500.
    const high = Math.round((600 + 1650 * Math.tan((40 * Math.PI) / 180)) * 1000) / 1000;
    for (const form of [HIPS, "ridge x"])
      for (const on of [1, 2] as const)
        expect(fact(attic(on, poly(form, 600)))).toEqual({
          roof_level: on,
          unlined: true,
          head_at_most_mm: high,
          flight_at_most_mm: high,
        });
    expect(said(attic(1, poly(HIPS, 500)))[0]!.message).toContain("arrives under the roof of level 1 with at most");
  });

  it("checks the highest point inside a semicircular wall, in both directions (RM9.814)", () => {
    for (const path of ["(0,0) (8000,0) arc (0,0) radius 4000 cw", "(8000,0) (0,0) arc (8000,0) radius 4000 ccw"]) {
      const src = (pitch: number) => `plan "P" {
  wall id=w exterior thickness 200 { ${path} close }
  stair id=s at (3500,200) size 1000x3300 dir down
  roof polygon ${OUTLINE} ridge x pitch ${pitch} eaves 400
}`;
      // The inner arc reaches y = 3900, 4400 from the eave. The ridge is beyond it.
      expect(compile(src(15)).diagnostics).toEqual([]);
      expect(said(src(15))[0]?.message).toContain("1578.98 mm at its highest there");
      expect(said(src(25))[0]?.hints?.[0]).toContain("Move `s`");
    }
  });

  it("warns of a stair or a void where the roof is below the floor", () => {
    const low = attic(1, roofed(HIPS, -1500, null));
    expect(codes(low)).toEqual([PAST]);
    expect(fact(low)).toMatchObject({ head_at_most_mm: 0, past_line: true });
  });

  it("clears once the stair is moved, or the lining raised, as the hint says", () => {
    const [d] = said(attic(2, roofed()));
    expect(d!.hints!.join(" ")).not.toContain("its own `roof`");
    expect(said(attic(1, roofed()))[0]!.hints!.join(" ")).toContain("its own `roof`");
    expect(codes(attic(2, roofed(), { y: 2300 }))).toEqual([]);
    expect(codes(attic(2, roofed(HIPS, 1700, 1500)))).toEqual([]);
    const nowhere = said(attic(2, roofed(HIPS, 300, 100, 10)))[0]!;
    expect(nowhere.message).toContain("less than 2000 mm above this floor everywhere");
    expect(nowhere.hints![0]).toContain("does not help");
  });

  it("holds under a turn, a mirror and a void cut in pieces", () => {
    // Turned a quarter, the stair climbs from x 4550 to its head at x 1150.
    const turned = attic(1, roofed(), { x: 1150, y: 3500, size: "3300x1000" });
    expect(fact(turned)).toEqual(lined(1, 1539.1));
    const west = fact(attic(1, roofed(), { x: 650 }));
    expect(fact(attic(1, roofed(), { x: 7350 }))).toEqual(west);
    const hole = "void polygon (4000,1150) (5000,1150) (5000,3000) (4600,3000) (4600,4450) (4000,4450)";
    expect(fact(attic(1, roofed(), { hole }))).toEqual(lined(1, 1539.1));
  });

  it("takes a stair flush with the lining's edge, and gives the reason one millimetre past it", () => {
    expect(fact(attic(1, roofed(), { y: 150 }))).toEqual(lined(1, 700));
    for (const y of [149, 50]) {
      const src = attic(1, roofed(), { y });
      expect(fact(src)).toEqual({ omitted: "partly-uncovered" });
      expect([codes(src), skips(src)]).toEqual([[], ["stair-roof-unclear"]]);
    }
  });

  it("names why there is no figure", () => {
    const noHeight = attic(1, roofed(), { height: "" });
    expect([fact(noHeight), skips(noHeight)]).toEqual(["roof-not-carried", ["stair-roof-height"]]);
    const two = attic(2, (up) => `${poly()(up)}\n    ${poly()(up)}`);
    expect([fact(two), skips(two)]).toEqual([{ omitted: "overlapping-ceilings" }, ["stair-roof-unclear"]]);
    const outlined = attic(1, roofed(), { extra: "roof overhang 500 wall shell" });
    expect([fact(outlined), skips(outlined)]).toEqual(["roof-outline", ["roof-outline"]]);
    const half = attic(1, poly(HIPS, 900, "(-500,-500) (4500,-500) (4500,8500) (-500,8500)"));
    expect([fact(half), skips(half)]).toEqual([{ omitted: "partly-uncovered" }, ["stair-roof-unclear"]]);
  });

  it("says nothing of a roof the stair stands on, a demolished one, or none", () => {
    const flat = attic(1, () => `roof overhang 500 wall shell ${HIPS} pitch 5 eaves 1000`);
    const gone = attic(2, (up) => `${roofed()(up)} status demolish`);
    for (const src of [flat, gone, attic(1, () => "")]) {
      expect([fact(src), codes(src)]).toEqual([undefined, []]);
      expect(skips(src)).not.toContain("stair-roof-height");
    }
  });

  it("stops at the step budget with a reason", () => {
    const storeys = resolvePlan(attic(1, roofed())).levels.map((l) => l.ir);
    const { steps } = countAnalysisSteps(() => stairUnderRoofFacts(storeys));
    const last = (used: number) => [...stairUnderRoofFacts(storeys, used)[1]!.values()];
    expect(last(MAX_EVAL_STEPS - steps)).toEqual([{ under_roof: lined(1, 1539.1) }]);
    expect(last(MAX_EVAL_STEPS - steps + 1)).toEqual([{ under_roof: { omitted: "budget" } }]);
  });
});

suite("a stair on the lowest or only storey", () => {
  it("drawn `dir down` is read under that storey's roof", () => {
    for (const form of [HIPS, "ridge x"]) {
      expect(fact(lone(roofed(form)))).toEqual(lined(0, 1539.1));
      expect(fact(lone(roofed(form), "down", true))).toEqual(lined(2, 1539.1));
      expect(codes(lone(roofed(form), "down", true))).toEqual([LOW]);
      const [d] = said(lone(roofed(form)));
      expect(d!.message).toContain("arrives under the roof's lining with 1539.09 mm of headroom");
      expect(codes(lone(roofed(form, 1900, 1700)))).toEqual([]);
    }
  });

  it("drawn `dir up`, or drawn again above, is not", () => {
    expect([fact(lone(roofed(), "up")), codes(lone(roofed(), "up"))]).toEqual([undefined, []]);
    const both = attic(1, roofed()).replace("dir up", "dir down");
    const d = describe(both, { facts: ["stairs"] }).levels![0]!.stairs![0]!;
    expect([d.under_roof, d.under_roof_omitted]).toEqual([undefined, undefined]);
  });
});

const WING = "wall id=wing exterior thickness 300 { (2000,-4000) (7000,-4000) (7000,0) (2000,0) close }";
/** `main` with a wing that runs off its north eave; the wing's figures are above the attic floor too. */
const winged =
  (main: Roof, form = "ridge y", eaves = 1000, ceiling: number | null = 700, pitch = 40, wall = WING): Roof =>
  (up) =>
    `${wall}\n    ${main(up)}\n    roof overhang 500 wall wing ${form} pitch ${pitch} eaves ${eaves + up}${ceiling === null ? "" : ` ceiling ${ceiling + up}`}`;
const mm = (n: number) => Math.round(n * 1000) / 1000;
/** The wing's lining over the stair's east edge, x 5000: 1850 mm in from its inner face, x 6850. */
const WING_LINING = mm(700 + 1850 * Math.tan((40 * Math.PI) / 180));

suite("a wing's roof run into one with hips", () => {
  it("is read where it is the higher, as under the ridge, wherever the roofs are written", () => {
    for (const on of [1, 2] as const)
      for (const form of [HIPS, "ridge x"]) {
        const src = attic(on, winged(roofed(form)));
        expect(fact(src)).toEqual(lined(on, WING_LINING));
        expect([codes(src), skips(src)]).toEqual([[], []]);
        // West of the wing's reach the main lining is still what stands there.
        expect(fact(attic(on, winged(roofed(form)), { x: 2000 }))).toEqual(lined(on, 1539.1));
        // Two roofs with no lining join by their outer planes.
        const outer = mm(1000 + 2150 * Math.tan((40 * Math.PI) / 180));
        expect(fact(attic(on, winged(roofed(form, 900, null), "ridge y", 1000, null)))).toEqual({
          roof_level: on,
          unlined: true,
          head_at_most_mm: outer,
          flight_at_most_mm: outer,
        });
      }
  });

  it("runs into nothing where its end is hipped", () => {
    expect(fact(attic(2, winged(roofed(), HIPS)))).toEqual(lined(2, 1539.1));
  });

  it("gives the reason where it may stand higher and is not run in", () => {
    const wide = WING.replaceAll("2000", "500").replaceAll("7000", "8500");
    for (const on of [1, 2] as const)
      for (const roof of [
        winged(roofed(), "ridge y", 500, 300),
        winged(roofed(), "ridge y", 1000, 700, 40, wide),
        winged(roofed(), "ridge y", 2500, 2300),
      ]) {
        const src = attic(on, roof);
        expect([fact(src), codes(src), skips(src)]).toEqual([
          { omitted: "partly-uncovered" },
          [],
          ["stair-roof-unclear"],
        ]);
      }
  });

  it("does not put a stair past the eaves the wing stands against", () => {
    for (const form of [HIPS, "ridge x"]) {
      const low = roofed(form, -300, -500);
      expect(codes(attic(1, low, { y: 200 }))).toEqual([PAST]);
      const src = attic(1, winged(low), { y: 200 });
      expect([fact(src), codes(src), skips(src)]).toEqual([
        { omitted: "partly-uncovered" },
        [],
        ["stair-roof-unclear"],
      ]);
      // Beside the wing the eaves are the main roof's own.
      expect(codes(attic(1, winged(low), { x: 7200, y: 200 }))).toEqual([PAST]);
    }
  });
});

suite("what the sentence says of the rest of the roof", () => {
  it("uses the room for the roof maximum when a two-point wall says close", () => {
    const src = `plan "A" {
      wall id=w exterior thickness 200 { (0,0) (9000,0) close }
      room id=r at (0,150) size 9000x3700
      stair id=s at (3000,400) size 3000x900 dir down
      roof polygon (0,-500) (9000,-500) (9000,4500) (0,4500) rise up pitch 10 eaves 1200
    }`;
    // At the room's edge, y = 150, the upper limit is 1200 + 4350 tan 10°, rounded up.
    expect(compile(src).diagnostics).toEqual([]);
    expect(said(src)[0]?.message).toContain("1967.03 mm at its highest there");
  });

  it("leaves the overhang out of the highest place", () => {
    const src = (eaves: number) => `plan "A" {
  units mm
  wall id=shell exterior thickness 300 { (0,0) (9000,0) (9000,4000) (0,4000) close }
  stair id=s at (3000,400) size 3000x900 dir down
  roof polygon (0,-500) (9000,-500) (9000,4500) (0,4500) rise up pitch 10 eaves ${eaves}
}`;
    // The outer edge, y −500, is 1200 + 5000 tan 10° = 2081.63; the wall's inner face, y 150, 1967.022, rounded up as a limit.
    const [d] = said(src(1200));
    expect(d!.message).toContain("everywhere inside the walls, at most 1967.03 mm at its highest there");
    expect(d!.hints![0]).toContain("no part of it inside the walls is high enough");
    // 40 mm more and there is a place inside.
    expect(said(src(1240))[0]!.message).not.toContain("everywhere");
  });
});

suite("other stairs, other places", () => {
  const plan = (body: string) => `plan "A" {\n  units mm\n  ${SHELL}\n  ${body}\n  ${roofed()(0)}\n}`;
  const all = (src: string) => describe(src, { facts: ["stairs"] }).stairs!.map((s) => s.under_roof);

  it("reads a component's stair where it is placed, mirrored and turned", () => {
    const src = plan(`component c() { stair at (0,0) size 1000x3300 dir down }
  place c() as p at (650,1150)
  place c() as q at (8350,1150) mirror x
  place c() as r at (1150,5650) rotate 270`);
    // 500 mm in from the west and the east hip's inner face; the turned one's head is 1000 mm in.
    const west = lined(0, mm(700 + 500 * Math.tan((40 * Math.PI) / 180)));
    expect(all(src)).toEqual([west, west, lined(0, 1539.1)]);
  });

  it("reads a turning stair by its flights and landings", () => {
    const u =
      "stair id=s dir down width 1000 { flight at (3000,1150) size 1000x2000 landing at (3000,3150) size 2000x1000 flight at (4000,1150) size 1000x2000 }";
    expect(all(plan(u))).toEqual([lined(0, 1539.1)]);
  });

  it("reads the roof two storeys down", () => {
    const at = "at (4000,1150) size 1000x3300";
    const src = (high: number) => `plan "A" {
  units mm
  level 1 "G" height 2700 { ${SHELL} ${roofed()(5400 + high)} }
  level 2 "M" height 2700 { ${SHELL} stair id=s ${at} dir up }
  level 3 "T" { ${SHELL} stair id=s ${at} dir down void ${at} }
}`;
    expect([fact(src(0)), codes(src(0))]).toEqual([lined(1, 1539.1), [LOW]]);
    expect([fact(src(500)), codes(src(500))]).toEqual([lined(1, 2039.1), []]);
  });
});

it("no example's stair is under such a roof, so none gains a figure, a finding or a reason", () => {
  for (const { src, name, dir } of stairUnderRoofLawRows()) {
    const opts = dir ? { world: makeNodeWorld(dir) } : {};
    const d = describe(src, { ...opts, facts: ["stairs"] });
    const stairs = (d.levels ?? [d]).flatMap((l) => l.stairs ?? []);
    const { diagnostics, coverage } = lintWithCoverage(src, opts);
    const reasons = (coverage!.families.find((f) => f.family === "stairs")!.skipped ?? []).map((s) => s.reason);
    expect(
      [
        ...diagnostics.filter((x) => x.code === PAST || x.code === LOW),
        ...stairs.filter((s) => s.under_roof !== undefined || s.under_roof_omitted !== undefined),
        ...reasons.filter((r) => r === "stair-roof-height" || r === "stair-roof-unclear" || r === "roof-outline"),
      ],
      name,
    ).toEqual([]);
  }
}, 30_000);
