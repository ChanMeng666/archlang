/**
 * `keep site setback | coverage | far` (ADR 0038; RM-D5, RM1.2b item 3, RM9.9): the author's own
 * site numbers, checked against the lot and the buildings' real shapes and never solved.
 *
 * Each measure on hand-computed plans: the value exactly on the number and 1 mm (or one count)
 * past it, the three grades, an oblique lot edge, a concave building, two buildings, a storey
 * projecting past the one below, floor area over several storeys, and an arc wall. Then what is
 * said to be unknown rather than guessed, the refusals, the parser and printer, the whole-plan
 * turns and mirrors, and the strong byte-identity law (a plan with these keeps draws, lints and
 * describes as the same plan with them blanked). The weak law is `./keep-site-byte-identity.test.ts`.
 */
import { resolveAll } from "../src/resolve-full.js";
import { describe as suite, expect, it, vi } from "vitest";
import * as siteMetrics from "../src/analyze/site-metrics.js";
import { applyLetOverride, compile, describe, format, impact, lint } from "../src/index.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { link } from "../src/import.js";
import { MAX_KEEP_SITE_TESTS, MAX_SITE_SHELL_SEGMENTS, streetDirection } from "../src/keep-site.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { NULL_WORLD } from "../src/world.js";
import { blankKeeps } from "./helpers/keep-harness.js";

type Row = NonNullable<ReturnType<typeof describe>["keeps"]>[number];
const codes = (ds: readonly { code?: string }[]): (string | undefined)[] => ds.map((d) => d.code);
const keepsOf = (src: string): Row[] => describe(src).keeps ?? [];
const one = (src: string): Row => {
  const ks = keepsOf(src);
  expect(ks).toHaveLength(1);
  return ks[0]!;
};
const stepsOf = (src: string): number => {
  const { plan: ast } = parse(src, BUILTIN_REGISTRY);
  return evaluationSteps(resolveAll(link(ast!, NULL_WORLD, BUILTIN_REGISTRY).plan, BUILTIN_REGISTRY, NULL_WORLD));
};

/** A 20 × 30 m lot, the street at the bottom of the page (`north up`, `street south`). */
const LOT = "  site { street south boundary (0,0) (20000,0) (20000,30000) (0,30000) }";
/** A closed exterior ring on centrelines, 200 thick: its outer faces stand 100 outside them. */
const ring = (x0: number, y0: number, x1: number, y1: number, id = ""): string =>
  `  wall ${id ? `id=${id} ` : ""}exterior thickness 200 { (${x0},${y0}) (${x1},${y0}) (${x1},${y1}) (${x0},${y1}) close }`;
/** One building: centrelines (5000,8000)–(15000,20000), so outer faces 4900…15100 × 7900…20100. */
const HOUSE = ring(5000, 8000, 15000, 20000);
const plan = (...lines: string[]): string => `plan "S" {\n  units mm\n${lines.join("\n")}\n}\n`;

suite("keep site setback", () => {
  it("RM9.762 G: subtracts the unsnapped setback before rounding either sign of a half tick", () => {
    // The outer face is 1000 - 200/2 = 900 mm from the street, measured in 0.0001 mm below.
    const offsets = [-6, -5, -4, 0, 4, 5, 6];
    for (const grid of [0, 50]) {
      const src = decimalSite(
        grid > 0,
        grid > 0,
        grid,
        3200,
        3200,
        ...offsets.map((d) => `keep site setback front ${(9000000 + d) / 10000} hard`),
      );
      const result = describe(src);
      expect(result.ok, src).toBe(true);
      const expected = offsets.map((d) => {
        const residual_mm = Math.abs(d) < 5 ? 0 : d < 0 ? 0.001 : -0.001;
        return { holds: residual_mm >= 0, residual_mm, sides: [{ side: "front", measured_mm: 900, residual_mm }] };
      });
      expect(result.keeps).toMatchObject(expected);
      expect(codes(result.diagnostics)).toEqual(["W_KEEP_VIOLATED", "W_KEEP_VIOLATED"]);
    }
  });

  it("measures each side from the outer wall faces, and holds exactly on the number", () => {
    // Front: 30000 − 20100 = 9900. Sides: 4900 and 20000 − 15100 = 4900. Rear: 7900.
    const k = one(plan(LOT, HOUSE, "  keep site setback front 9900 side 4900 rear 7900"));
    expect(k).toMatchObject({
      form: "site setback",
      grade: "advisory",
      targets: ["site"],
      holds: true,
      residual_mm: 0,
      sides: [
        { side: "front", required_mm: 9900, measured_mm: 9900, residual_mm: 0, edges: 1 },
        { side: "side", required_mm: 4900, measured_mm: 4900, residual_mm: 0, edges: 2 },
        { side: "rear", required_mm: 7900, measured_mm: 7900, residual_mm: 0, edges: 1 },
      ],
    });
    expect(k.unknown).toBeUndefined();
  });

  it("is broken 1 mm past the number, on the side that is short", () => {
    for (const [text, side] of [
      ["front 9901 side 4900 rear 7900", "front"],
      ["front 9900 side 4901 rear 7900", "side"],
      ["front 9900 side 4900 rear 7901", "rear"],
    ] as const) {
      const k = one(plan(LOT, HOUSE, `  keep site setback ${text}`));
      expect(k.holds).toBe(false);
      expect(k.residual_mm).toBe(-1);
      expect(k.at).toEqual({ target: side });
    }
  });

  it("checks only the sides written", () => {
    const k = one(plan(LOT, HOUSE, "  keep site setback rear 3m"));
    expect(k.holds).toBe(true);
    expect(k.sides).toEqual([{ side: "rear", required_mm: 3000, measured_mm: 7900, residual_mm: 4900, edges: 1 }]);
  });

  it("follows the street and the plan's north", () => {
    // The street to the east: the right lot edge is the front (4900 away), the left the rear.
    const east = one(
      plan(
        "  site { street east boundary (0,0) (20000,0) (20000,30000) (0,30000) }",
        HOUSE,
        "  keep site setback front 4900 side 7900 rear 4900",
      ),
    );
    expect(east.holds).toBe(true);
    expect(east.sides!.map((s) => [s.side, s.measured_mm, s.edges])).toEqual([
      ["front", 4900, 1],
      ["side", 7900, 2],
      ["rear", 4900, 1],
    ]);
    // `north right`: compass north is the page's right, so compass south is the page's left.
    const turned = one(plan("  north right", LOT, HOUSE, "  keep site setback front 4900 rear 4900 side 7900"));
    expect(turned.holds).toBe(true);
    expect(streetDirection("south", "up")).toEqual({ x: 0, y: 1 });
    expect(streetDirection("south", "right")).toEqual({ x: -1, y: 0 });
    expect(streetDirection("north", "down")).toEqual({ x: 0, y: 1 });
    expect(streetDirection("west", "left")).toEqual({ x: 0, y: 1 });
    // A whole number of quarter turns is the exact page axis.
    expect(streetDirection("south", { deg: 90 })).toEqual({ x: -1, y: 0 });
    expect(streetDirection("south", { deg: 450 })).toEqual({ x: -1, y: 0 });
    // Any other bearing is the real direction. Until the second review round this snapped to the
    // nearest quarter ((-1, 0) at 80°), as a facing letter does; a lot edge then answered for the
    // street that does not face it (the `north 40` plan below held with 1.9 m to the street), so
    // the side test reads the bearing as written.
    const d = streetDirection("south", { deg: 80 });
    expect(d.x).toBeCloseTo(-Math.sin((80 * Math.PI) / 180), 12);
    expect(d.y).toBeCloseTo(Math.cos((80 * Math.PI) / 180), 12);
  });

  it("with a bearing, the front is the edge that really faces the street", () => {
    // A lot turned with the street: its edges run 40° and 130° off the page axes.
    const src = (deg: string, keep: string): string =>
      `plan "N" {\n  units mm\n  north ${deg}\n  site { street south boundary (0,0) (10000,12000) (-8000,27000) (-18000,15000) }\n  wall exterior thickness 200 { (-5800,11340) (-2600,15180) (-10040,21380) (-13240,17540) close }\n  ${keep}\n}\n`;
    const k = one(src("40", "keep site setback front 5m side 1500"));
    expect(k.holds).toBe(false);
    expect(k.at).toEqual({ target: "front" });
    expect(k.sides).toEqual([
      { side: "front", required_mm: 5000, measured_mm: 1930.665, residual_mm: -3069.335, edges: 1 },
      { side: "side", required_mm: 1500, measured_mm: 4898.56, residual_mm: 3398.56, edges: 2 },
    ]);
    expect(k.unknown).toBeUndefined();
  });

  it("with a bearing, an edge within the tolerance of 45° is on no side", () => {
    // An axis-aligned lot under `north 45.00001`: every edge is 0.00001° from the line between two
    // sides, inside the tolerance (about 0.00006°). One degree away each edge has its side.
    const src = (deg: string): string =>
      `plan "N" {\n  units mm\n  north ${deg}\n${LOT}\n${HOUSE}\n  keep site setback front 1m side 1m rear 1m\n}\n`;
    const near = one(src("45.00001"));
    expect(near.holds).toBe(false);
    expect(near.unknown).toContain("lot-edge-between-sides");
    expect(near.sides!.map((x) => x.edges)).toEqual([0, 0, 0]);
    const off = one(src("44"));
    expect(off).toMatchObject({ holds: true, residual_mm: 3900 });
    expect(off.sides!.map((x) => [x.side, x.measured_mm, x.edges])).toEqual([
      ["front", 9900, 1],
      ["side", 4900, 2],
      ["rear", 7900, 1],
    ]);
  });

  it("measures to an oblique lot edge square to it, not to its box", () => {
    // The right lot edge leans: from (20000,0) to (26000,30000). The house's nearest point to it
    // is its top-right outer corner (15100, 7900).
    const lot = "  site { street south boundary (0,0) (20000,0) (26000,30000) (0,30000) }";
    const k = one(plan(lot, HOUSE, "  keep site setback side 1m"));
    // Left side: 4900. Right: |30000·(15100−20000) − 6000·7900| / √(30000² + 6000²).
    const right = Math.abs(30000 * (15100 - 20000) - 6000 * 7900) / Math.hypot(30000, 6000);
    expect(k.sides![0]).toMatchObject({ side: "side", edges: 2, measured_mm: 4900 });
    expect(right).toBeGreaterThan(4900);
    const lean = "  site { street south boundary (0,0) (20000,0) (17000,30000) (0,30000) }";
    // Leaning inward: the nearest point is the bottom-right outer corner (15100, 20100).
    const inward = Math.abs(30000 * (15100 - 20000) + 3000 * 20100) / Math.hypot(30000, 3000);
    const got = one(plan(lean, HOUSE, "  keep site setback side 1m")).sides![0]!.measured_mm!;
    expect(got).toBeCloseTo(inward, 3);
    // Less than the level gap at that corner (the edge is at x = 17990 there), far more than the box's.
    expect(got).toBeLessThan(17990 - 15100);
    expect(got).toBeGreaterThan(17000 - 15100);
  });

  it("measures a concave building at the faces that are there, not across its notch", () => {
    // An L whose notch faces the street: the bottom-right quarter is open ground.
    const L =
      "  wall exterior thickness 200 { (5000,8000) (15000,8000) (15000,14000) (10000,14000) (10000,20000) (5000,20000) close }";
    const k = one(plan(LOT, L, "  keep site setback front 9900 side 4900"));
    expect(k.holds).toBe(true);
    // A lot that steps in at the notch: a side edge at x = 16000 only below y = 15000. The L's
    // box would put it 900 away; its real faces are (10100, y ≥ 14100…) and the corner (15100, 14100).
    const stepped =
      "  site { street south boundary (0,0) (20000,0) (20000,15000) (16000,15000) (16000,30000) (0,30000) }";
    const s = one(plan(stepped, L, "  keep site setback side 1m")).sides![0]!;
    expect(s.measured_mm).toBeCloseTo(Math.hypot(16000 - 15100, 15000 - 14100), 3);
    expect(s.measured_mm).toBeGreaterThan(900);
  });

  it("measures the nearest of several buildings", () => {
    const shed = ring(1000, 26000, 4000, 28000);
    const k = one(plan(LOT, HOUSE, shed, "  keep site setback front 5m side 1500 rear 3m"));
    // The shed: front 30000 − 28100 = 1900, side 900.
    expect(k.sides!.map((s) => s.measured_mm)).toEqual([1900, 900, 7900]);
    expect(k.holds).toBe(false);
    expect(k.at).toEqual({ target: "front" });
    expect(k.residual_mm).toBe(-3100);
  });

  it("measures a storey that projects past the one below", () => {
    const src = plan(
      LOT,
      "  keep site setback front 5m side 1500 rear 3m",
      '  level 1 "Ground" {',
      HOUSE,
      "  }",
      '  level 2 "First" {',
      ring(5000, 8000, 19000, 20000),
      "  }",
    );
    const k = one(src);
    // The upper storey's outer face is 20000 − 19100 = 900 from the right lot edge.
    expect(k.sides!.find((s) => s.side === "side")).toMatchObject({ measured_mm: 900, residual_mm: -600 });
    expect(k.holds).toBe(false);
    expect(k.level).toBeUndefined();
  });

  it("measures to an arc wall where it bulges", () => {
    // The street face is a half circle of radius 5000 bulging toward the street from y = 20000.
    const bow =
      "  wall exterior thickness 200 { (5000,8000) (15000,8000) (15000,20000) arc (5000,20000) radius 5000 cw close }";
    const a = one(plan(LOT, bow, "  keep site setback front 1m"));
    const b = one(plan(LOT, bow.replace(" cw ", " ccw "), "  keep site setback front 1m"));
    const fronts = [a.sides![0]!.measured_mm!, b.sides![0]!.measured_mm!].sort((x, y) => x - y);
    // One way round the arc bulges to y = 25000 (outer face 25100: 4900 from the street). The
    // other bows inward; the arc leaves the side walls along their own line, so the walls end at
    // y = 20000 with no corner past it.
    expect(fronts[0]).toBeCloseTo(4900, 3);
    expect(fronts[1]).toBeCloseTo(10000, 3);
  });

  it("says a building outside the lot is outside it", () => {
    const k = one(plan(LOT, ring(18000, 8000, 24000, 12000), "  keep site setback side 1m hard"));
    expect(k.holds).toBe(false);
    const d = compile(plan(LOT, ring(18000, 8000, 24000, 12000), "  keep site setback side 1m hard")).diagnostics;
    expect(codes(d)).toEqual(["W_KEEP_VIOLATED"]);
    expect(d[0]!.message).toMatch(/outside the lot boundary/);
    expect(k.outside_lot).toBe(true);
  });
});

// RM9.762: turn or reflect the site, street and shell together.
function decimalSite(turn: boolean, mirror: boolean, grid: number, width: number, height: number, ...keeps: string[]) {
  const p = (x: number, y: number) => {
    const u = mirror ? -x : x;
    return turn ? `(${-y},${u})` : `(${u},${y})`;
  };
  const box = (x: number, y: number, u: number, v: number) => [p(x, y), p(u, y), p(u, v), p(x, v)].join(" ");
  return plan(
    grid ? `grid ${grid}` : "",
    `site { street ${turn ? "east" : "north"} boundary ${box(0, 0, 10000, 10000)} }`,
    `wall exterior thickness 200 { ${box(1000, 1000, 800 + width, 800 + height)} close }`,
    ...keeps,
  );
}

it("RM9.762 F and G: a decimal origin keeps the same ratio and setback ties", () => {
  const ratios = ["keep site coverage max 6.2687% hard", "keep site far max 0.062687 hard"];
  for (const x of [0, 20000.9]) {
    const site = `site { street north boundary (${x},0) (${x + 10000},0) (${x + 10000},10000) (${x},10000) }`;
    const wall = ring(x + 1000, 1000, x + 3750, 2925);
    const over = { holds: false, measured: 0.062688, residual: -0.000001 };
    expect(keepsOf(plan(site, wall, ...ratios))).toMatchObject([over, over]);
    // Two 1950 mm outlines with 950 mm in common cover 2950 mm together.
    const levels = plan(
      site,
      "level 0 {",
      ring(x + 1000, 1000, x + 2750, 2925),
      "}",
      "level 1 {",
      ring(x + 2000, 1000, x + 3750, 2925),
      "}",
      ...ratios,
    );
    expect(keepsOf(levels)).toMatchObject([over, { holds: false, measured: 0.082875 }]);
  }
  const site = "site { street north boundary (0,20000.1) (10000,20000.1) (10000,30000.1) (0,30000.1) }";
  const wall = ring(1000, 21000.0995, 3750, 22925.1);
  const short = plan(site, wall, "keep site setback front 900 hard");
  expect(compile(short).diagnostics[0]?.message).toContain("stand 899.9995 mm from it, 0.001 mm short after rounding");
  expect(one(short)).toMatchObject({
    holds: false,
    residual_mm: -0.001,
  });
  expect(one(plan(site, wall, "keep site setback front 899.9995 hard"))).toMatchObject({ holds: true, residual_mm: 0 });
});

suite.each([0, 1, 2, 3])("RM9.762 F and G: translate 50 lots with their walls, quarter turn %i", (turn) => {
  let seed = 97625 + turn;
  const pick = (n: number) => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return Math.floor((seed / 2 ** 32) * n);
  };
  // Generate each turn's sequence once. Each batch can then run independently.
  const cases = Array.from({ length: 50 }, (_, i) => ({
    i,
    w: 1050 + 100 * pick(60),
    h: 1001 + 2 * pick(3000),
    shiftX: pick(60000000) - 30000000 + 0.9,
    shiftY: pick(60000000) - 30000000 + 0.1,
  }));
  it.each([0, 10, 20, 30, 40])("ten translated lots starting at case %i", (start) => {
    for (const { i, w, h, shiftX, shiftY } of cases.slice(start, start + 10)) {
      // A 100 m² lot gives one ratio tick per 100 mm². Width ends in
      // 50 and height is odd, so each product is exactly halfway.
      const q = (w * h + 50) / 100,
        max = q - (i % 2);
      const d = [-6, -5, -4, 0, 4, 5, 6][i % 7]!;
      const y = (10000000 + d) / 10000;
      const read = (dx: number, dy: number) => {
        const point = (x: number, y: number) => {
          let u = i % 3 ? -x : x,
            v = y;
          for (let r = 0; r < turn; r++) [u, v] = [-v, u];
          return `(${dx + u},${dy + v})`;
        };
        const box = (x: number, y: number, u: number, v: number) =>
          [point(x, y), point(u, y), point(u, v), point(x, v)].join(" ");
        const src = plan(
          i % 4 < 2 ? "grid 0.0001" : "",
          `site { street ${["north", "east", "south", "west"][turn]} boundary ${box(0, 0, 10000, 10000)} }`,
          `wall exterior thickness 200 { ${box(1000, y, w + 800, y + h - 200)} close }`,
          `keep site coverage max ${max / 1e4}% hard`,
          `keep site far max ${max / 1e6} hard`,
          "keep site setback front 900 hard",
        );
        const result = describe(src);
        expect(result.ok, src).toBe(true);
        const ratio = { holds: max === q, measured: q / 1e6, residual: (max - q) / 1e6 };
        const residual_mm = d < -4 ? -0.001 : d > 4 ? 0.001 : 0;
        expect(result.keeps, src).toMatchObject([ratio, ratio, { holds: residual_mm >= 0, residual_mm }]);
        expect(codes(result.diagnostics), src).toEqual(Array(2 * (q - max) + Number(d < -4)).fill("W_KEEP_VIOLATED"));
      };
      read(0, 0);
      read(shiftX, shiftY);
    }
  });
});

it("RM9.762: input checks for both ratio rows and their messages", () => {
  const src = plan(
    "site { boundary (0,0) (1,0) (1,1) (0,1) }",
    ring(0, 0, 100000, 100000),
    "keep site far max 1 hard",
    "keep site coverage max 50% hard",
  );
  const result = compile(src);
  expect(result.svg).toBeTruthy();
  const warnings = result.diagnostics.filter((d) => d.code === "W_KEEP_VIOLATED");
  const measured = 100200 * 100200;
  expect(warnings).toHaveLength(2);
  expect(warnings[0]!.message).toContain(`it is ${measured}, ${measured - 1} over`);
  expect(warnings[1]!.message).toContain(`they cover ${100 * measured}%, ${100 * measured - 50}%`);
  expect(keepsOf(src)).toMatchObject([
    { holds: false, measured, residual: 1 - measured },
    { holds: false, measured, residual: 0.5 - measured },
  ]);
});

it("RM9.762: report an unmeasured ratio when the lot collapses on the comparison grid", () => {
  const src = plan(
    "site { boundary (0,0) (20000,0) (10000,0.0000004) }",
    ring(0, 0, 1000, 1000),
    "keep site far max 1 hard",
  );
  const row = one(src);
  expect(row).toMatchObject({ holds: false, unknown: ["zero-lot-area"] });
  expect(row.measured).toBeUndefined();
  expect(row.residual).toBeUndefined();
});

suite("keep site coverage and far", () => {
  it("RM9.762 F: rounds both area ratios and both written limits once at a half millionth", () => {
    // Every 100 mm² on this lot is one millionth. The middle case is 62687.5.
    for (const width of [2949, 2950, 2951]) {
      const ticks = Math.floor((width * 2125 + 50) / 100);
      for (const grid of [0, 1]) {
        const limits = [62687, 62687.5, 62689, 1.5];
        const src = decimalSite(
          grid === 1,
          width !== 2949,
          grid,
          width,
          2125,
          ...limits.flatMap((q) => [`keep site coverage max ${q / 10000}% hard`, `keep site far max ${q / 1e6} hard`]),
        );
        const result = describe(src);
        expect(result.ok, src).toBe(true);
        const expected = limits.flatMap((q) => {
          const limit = Math.floor(q + 0.5);
          const row = {
            measured: ticks / 1e6,
            limit: limit / 1e6,
            residual: (limit - ticks) / 1e6,
            holds: ticks <= limit,
          };
          return [row, row];
        });
        expect(result.keeps).toMatchObject(expected);
        expect(result.keeps![3]!.keep).toBe("site far max 0.0626875");
        expect(result.keeps![6]!.keep).toBe("site coverage max 0.00015%");
        expect(codes(result.diagnostics)).toEqual(expected.filter((r) => !r.holds).map(() => "W_KEEP_VIOLATED"));
      }
    }
  });

  it("measures the lot once for coverage and FAR together, only when a ratio is measured", () => {
    const area = vi.spyOn(siteMetrics, "lotArea");
    try {
      const far = "  keep site far max 1";
      const coverage = "  keep site coverage max 40%";
      stepsOf(plan(LOT, HOUSE, "  keep site setback front 1m"));
      stepsOf(plan(LOT, far));
      expect(area).not.toHaveBeenCalled();
      stepsOf(plan(LOT, HOUSE, far, coverage, far, coverage));
      expect(area).toHaveBeenCalledTimes(1);
      stepsOf(plan(LOT, HOUSE, coverage, far));
      expect(area).toHaveBeenCalledTimes(2);
    } finally {
      area.mockRestore();
    }
  });

  // The house's outer faces: 10200 × 12200 = 124.44 m² on a 600 m² lot = 0.2074.
  it("reads the ground inside the outer faces over the lot, exactly on the number", () => {
    const k = one(plan(LOT, HOUSE, "  keep site coverage max 20.74%"));
    expect(k).toMatchObject({
      form: "site coverage",
      grade: "advisory",
      holds: true,
      measured: 0.2074,
      limit: 0.2074,
      residual: 0,
    });
    expect(k).toMatchObject({ unit: "ratio", residual_mm: 0 });
    const over = one(plan(LOT, HOUSE, "  keep site coverage max 20.7399%"));
    expect(over).toMatchObject({ holds: false, measured: 0.2074, limit: 0.207399, residual: -0.000001 });
  });

  it("reads the floor area ratio exactly on the number", () => {
    expect(one(plan(LOT, HOUSE, "  keep site far max 0.2074"))).toMatchObject({ holds: true, residual: 0 });
    expect(one(plan(LOT, HOUSE, "  keep site far max 0.207399"))).toMatchObject({ holds: false, residual: -0.000001 });
  });

  it("covers a projecting storey once where it projects, and counts every storey's floor", () => {
    const src = (keep: string): string =>
      plan(
        LOT,
        keep,
        '  level 1 "Ground" {',
        HOUSE,
        "  }",
        '  level 2 "First" {',
        ring(7000, 6000, 17000, 18000),
        "  }",
      );
    // Two 10200 × 12200 outlines sharing 8200 × 10200: the union is 165.24 m², the sum 248.88 m².
    expect(one(src("  keep site coverage max 27.54%"))).toMatchObject({ holds: true, measured: 0.2754, residual: 0 });
    expect(one(src("  keep site far max 0.4148"))).toMatchObject({ holds: true, measured: 0.4148, residual: 0 });
    expect(one(src("  keep site far max 0.4147"))).toMatchObject({ holds: false });
  });

  it("covers storeys with one outline once, and sums their floor", () => {
    const src = (keep: string): string =>
      plan(
        LOT,
        keep,
        '  level 1 "G" {',
        HOUSE,
        "  }",
        '  level 2 "F" {',
        HOUSE,
        "  }",
        '  level 3 "S" {',
        HOUSE,
        "  }",
      );
    expect(one(src("  keep site coverage max 20.74%"))).toMatchObject({ holds: true, measured: 0.2074 });
    expect(one(src("  keep site far max 0.6222"))).toMatchObject({ holds: true, measured: 0.6222, residual: 0 });
  });

  it("adds every building, and leaves a court out", () => {
    const shed = ring(1000, 26000, 4000, 28000);
    // The shed's outer faces: 3200 × 2200 = 7.04 m².
    expect(one(plan(LOT, HOUSE, shed, "  keep site coverage max 50%")).measured).toBe(
      Number(((124.44 + 7.04) / 600).toFixed(6)),
    );
    // A court ring inside the house, an open-air room in it: its inner faces bound open ground
    // 3800 × 3800, taken out and named.
    const court = ring(8000, 12000, 12000, 16000);
    const yard = '  room id=yard at (8000,12000) size 4000x4000 label "Courtyard"';
    const k = one(plan(LOT, HOUSE, court, yard, "  keep site coverage max 50%"));
    expect(k.measured).toBeCloseTo((124.44 - 3.8 * 3.8) / 600, 6);
    expect(k.holds).toBe(true);
    expect(k.courts_left_out).toEqual([{ rooms: ["yard"], area_m2: 14.44 }]);
  });

  it("reads an arc wall's own area, not its chord or its box", () => {
    const bow =
      "  wall exterior thickness 200 { (5000,8000) (15000,8000) (15000,20000) arc (5000,20000) radius 5000 cw close }";
    const out = one(plan(LOT, bow, "  keep site coverage max 50%")).measured!;
    const inn = one(plan(LOT, bow.replace(" cw ", " ccw "), "  keep site coverage max 50%")).measured!;
    // The straight part's outer faces are 10200 wide from y = 7900 to the chord at y = 20000; the
    // half circle's outer face has radius 5100 (bulging out) or 4900 (bowing in).
    const [lo, hi] = [out, inn].sort((a, b) => a - b);
    expect(hi).toBeCloseTo((10.2 * 12.1 + (Math.PI * 5.1 * 5.1) / 2) / 600, 5);
    expect(lo).toBeCloseTo((10.2 * 12.1 - (Math.PI * 4.9 * 4.9) / 2) / 600, 5);
  });

  it("measures an oblique lot by its own area", () => {
    const lot = "  site { street south boundary (0,0) (20000,0) (26000,30000) (0,30000) }";
    // The lot is 600 + 90 = 690 m².
    expect(one(plan(lot, HOUSE, "  keep site far max 1")).measured).toBe(Number((124.44 / 690).toFixed(6)));
  });

  it("leaves demolished walls out, and a door leaves the shell closed", () => {
    const shed = ring(1000, 26000, 4000, 28000, "shed").replace("thickness 200", "thickness 200 status demolish");
    expect(one(plan(LOT, HOUSE, shed, "  keep site coverage max 50%")).measured).toBe(0.2074);
    const door = "  door at (10000,20000) width 900";
    expect(one(plan(LOT, HOUSE, door, "  keep site coverage max 50%")).measured).toBe(0.2074);
  });
});

suite("keep site: grades", () => {
  const broken = (grade: string): string => plan(LOT, HOUSE, `  keep site far max 0.1${grade}`);
  it("is advisory unless a grade is written: reported, never a warning", () => {
    const r = compile(broken(""));
    expect(r.diagnostics).toEqual([]);
    expect(one(broken(""))).toMatchObject({ grade: "advisory", holds: false });
    expect(compile(broken(" advisory")).diagnostics).toEqual([]);
  });

  it("soft is reported and is no warning", () => {
    expect(compile(broken(" soft")).diagnostics).toEqual([]);
    expect(one(broken(" soft"))).toMatchObject({ grade: "soft", holds: false });
  });

  it("hard raises the existing W_KEEP_VIOLATED, with an id-free message and the numbers", () => {
    const d = compile(broken(" hard")).diagnostics;
    expect(codes(d)).toEqual(["W_KEEP_VIOLATED"]);
    expect(d[0]!.severity).toBe("warning");
    expect(d[0]!.message).toBe(
      "This keep holds the floor area ratio to at most 0.1; it is 0.2074, 0.1074 over. Nothing in the plan was moved.",
    );
    expect(d[0]!.hints![0]).toMatch(/^`keep site far max 0\.1`: floor area 124\.44 m² over a lot of 600 m²\./);
    const src = broken(" hard");
    expect(src.slice(d[0]!.span!.start, d[0]!.span!.end)).toBe("keep site far max 0.1 hard");
    const s = compile(plan(LOT, HOUSE, "  keep site setback front 12m hard")).diagnostics;
    expect(s[0]!.message).toBe(
      "This keep holds the buildings at least 12000 mm from the lot's front boundary; they stand 9900 mm from it, 2100 mm short. Nothing in the plan was moved.",
    );
    const c = compile(plan(LOT, HOUSE, "  keep site coverage max 20% hard")).diagnostics;
    expect(c[0]!.message).toBe(
      "This keep holds the buildings to at most 20% of the lot; they cover 20.74%, 0.74% of the lot over. Nothing in the plan was moved.",
    );
  });

  it("a hard keep that holds says nothing", () => {
    expect(
      compile(plan(LOT, HOUSE, "  keep site far max 1.2 hard", "  keep site setback front 5m side 1.5m rear 3m hard"))
        .diagnostics,
    ).toEqual([]);
  });

  it("no message says the plan meets or complies with anything", () => {
    const texts = [" hard", " soft", ""].flatMap((g) => {
      const srcs = [
        broken(g),
        plan(LOT, HOUSE, `  keep site setback front 12m${g}`),
        plan(HOUSE.replace("close", ""), LOT, `  keep site far max 1${g}`),
      ];
      return srcs.flatMap((s) => [
        ...compile(s).diagnostics.flatMap((d) => [d.message, ...(d.hints ?? [])]),
        JSON.stringify(describe(s).keeps),
      ]);
    });
    for (const t of texts) expect(t).not.toMatch(/compl|conform|meets|satisf|符合/i);
  });
});

suite("keep site: unknown is said, never guessed", () => {
  it("with no street, a setback has no front or rear", () => {
    const lot = "  site { boundary (0,0) (20000,0) (20000,30000) (0,30000) }";
    const k = one(plan(lot, HOUSE, "  keep site setback front 5m side 1.5m rear 3m"));
    expect(k.holds).toBe(false);
    expect(k.unknown).toEqual(["no-street"]);
    expect(k.sides!.every((s) => s.measured_mm === undefined)).toBe(true);
    // Coverage and FAR need no street.
    expect(one(plan(lot, HOUSE, "  keep site coverage max 40%")).holds).toBe(true);
    // Written hard, what cannot be checked is reported, and says why.
    const d = compile(plan(lot, HOUSE, "  keep site setback front 5m hard")).diagnostics;
    expect(codes(d)).toEqual(["W_KEEP_VIOLATED"]);
    expect(d[0]!.message).toBe(
      "This keep could not be checked: the `site` block writes no `street`, so the lot has no front, side or rear. Nothing in the plan was moved.",
    );
  });

  it("a lot edge exactly between two sides is on neither", () => {
    const lot = "  site { street south boundary (0,0) (20000,0) (20000,25000) (15000,30000) (0,30000) }";
    const k = one(plan(lot, HOUSE, "  keep site setback front 5m"));
    expect(k.unknown).toEqual(["lot-edge-between-sides"]);
    expect(k.holds).toBe(false);
    // What is measured is still reported, and a side that is already short is broken.
    expect(k.sides![0]).toMatchObject({ measured_mm: 9900, residual_mm: 4900 });
    const short = one(plan(lot, HOUSE, "  keep site setback front 12m hard"));
    expect(short.residual_mm).toBe(-2100);
    expect(compile(plan(lot, HOUSE, "  keep site setback front 12m hard")).diagnostics[0]!.message).toMatch(
      /2100 mm short/,
    );
  });

  it("a side with no lot edge is not measured", () => {
    // A triangle with its base on the street: two edges lean back, none faces away from it.
    const lot = "  site { street south boundary (0,30000) (20000,30000) (10000,26000) }";
    const k = one(plan(lot, "  keep site setback rear 1m"));
    expect(k.unknown).toContain("no-building");
    const tri = "  site { street south boundary (-20000,30000) (40000,30000) (39000,0) (-19000,0) }";
    expect(one(plan(tri, HOUSE, "  keep site setback rear 1m")).holds).toBe(true);
    const wedge = "  site { street south boundary (-30000,40000) (50000,40000) (10000,-200000) }";
    const w = one(plan(wedge, HOUSE, "  keep site setback rear 1m side 1m"));
    expect(w.unknown).toEqual(["no-lot-edge-on-side"]);
    expect(w.sides!.map((s) => [s.side, s.edges])).toEqual([
      ["rear", 0],
      ["side", 2],
    ]);
  });

  it("a plan whose exterior walls do not close has no building to read", () => {
    const open = "  wall exterior thickness 200 { (5000,8000) (15000,8000) (15000,20000) (5000,20000) }";
    for (const keep of ["setback front 5m", "coverage max 40%", "far max 1.2"]) {
      const k = one(plan(LOT, open, `  keep site ${keep}`));
      expect(k.holds).toBe(false);
      expect(k.unknown).toEqual(["no-building", "open-exterior-wall", "exterior-walls-enclose-nothing"]);
      expect(k.omitted).toEqual([{ reason: "no-closed-exterior-ring" }]);
    }
    // Rooms alone are no building either: the measure reads walls.
    const rooms = '  room id=a at (5000,8000) size 10000x12000 label "A"';
    expect(one(plan(LOT, rooms, "  keep site far max 1")).unknown).toEqual(["no-building"]);
  });

  it("a storey left out makes the keep unknown, unless what was measured already breaks it", () => {
    const open = "  wall exterior thickness 200 { (5000,8000) (15000,8000) (15000,20000) (5000,20000) }";
    const src = (keep: string): string =>
      plan(LOT, keep, '  level 1 "G" {', HOUSE, "  }", '  level 2 "F" {', open, "  }");
    const far = one(src("  keep site far max 1.2"));
    expect(far).toMatchObject({
      holds: false,
      measured: 0.2074,
      unknown: ["storey-omitted", "open-exterior-wall", "exterior-walls-enclose-nothing"],
    });
    expect(far.open_walls?.map((o) => o.level)).toEqual([2, 2]);
    expect(far.omitted).toEqual([{ level: 2, reason: "no-closed-exterior-ring" }]);
    const d = compile(src("  keep site far max 0.1 hard")).diagnostics;
    expect(d[0]!.message).toMatch(/it is 0\.2074, 0\.1074 over/);
    expect(d[0]!.hints!.join(" ")).toMatch(/Not everything could be measured/);
    const u = compile(src("  keep site far max 1.2 hard")).diagnostics;
    expect(u[0]!.message).toMatch(/^This keep could not be checked: a storey's exterior walls do not close/);
  });
});

suite("keep site: refusals", () => {
  it("needs a lot", () => {
    const d = compile(plan(HOUSE, "  keep site far max 1.2")).diagnostics;
    expect(codes(d)).toEqual(["E_KEEP_TARGET"]);
    expect(d[0]!.message).toBe("This keep reads the lot, and the plan declares no site boundary");
    expect(codes(compile(plan("  site { street south }", HOUSE, "  keep site setback front 1m")).diagnostics)).toEqual([
      "E_KEEP_TARGET",
    ]);
  });

  it("sits at the plan's root, never in a level or a component", () => {
    const inLevel = plan(
      LOT,
      '  level 1 "G" {',
      HOUSE,
      "  keep site far max 1.2",
      "  }",
      '  level 2 "F" {',
      HOUSE,
      "  }",
    );
    const d = compile(inLevel).diagnostics;
    expect(codes(d)).toEqual(["E_KEEP_PLACEMENT"]);
    expect(d[0]!.message).toMatch(/reads the whole lot/);
    const inComponent = `component c() {\n  keep site far max 1\n}\n${plan(LOT, HOUSE, "  c()")}`;
    expect(codes(compile(inComponent).diagnostics)).toContain("E_KEEP_PLACEMENT");
  });

  it("refuses numbers that are no setback, percentage or ratio", () => {
    for (const keep of [
      "setback front -1",
      "coverage max 0%",
      "coverage max 101%",
      "far max 0",
      "far max -2",
      "far max 1001",
    ]) {
      expect(codes(compile(plan(LOT, HOUSE, `  keep site ${keep}`)).diagnostics)).toEqual(["E_KEEP_VALUE"]);
    }
    expect(
      compile(plan(LOT, HOUSE, "  keep site setback front 0", "  keep site coverage max 100%")).diagnostics,
    ).toEqual([]);
  });

  it("the parser says what a site keep takes", () => {
    const msg = (keep: string): string => compile(plan(LOT, HOUSE, `  keep site ${keep}`)).diagnostics[0]!.message;
    expect(msg("height max 3")).toMatch(/`keep site` takes setback, coverage, far/);
    expect(msg("setback hard")).toMatch(/takes front, side, rear \(at least one\)/);
    expect(msg("setback front 1m front 2m")).toMatch(/names `front` twice/);
    expect(msg("coverage max 40")).toMatch(/write `%` after the number/);
    expect(msg("coverage 40%")).toMatch(/Expected "max"/);
  });

  it("names and bindings named like its words still parse", () => {
    const src = plan(
      "  let side = 1500",
      "  let max = 40",
      "  let far = 1.2",
      LOT,
      HOUSE,
      "  keep site setback side side front side * 2",
      "  keep site coverage max max%",
      "  keep site coverage max (max / 2 + 20)%",
      "  keep site far max far",
    );
    expect(compile(src).diagnostics).toEqual([]);
    const ks = keepsOf(src);
    expect(ks.map((k) => k.keep)).toEqual([
      "site setback side side front side * 2",
      "site coverage max max%",
      "site coverage max (max / 2 + 20)%",
      "site far max far",
    ]);
    expect(ks[0]!.sides!.map((s) => s.required_mm)).toEqual([1500, 3000]);
    expect(ks[2]!.limit).toBe(0.4);
    // A room or a binding called `site` is still what it was.
    expect(compile(plan("  let site = 3", `  room id=front at (0,0) size 4000x3000 label "F"`)).diagnostics).toEqual(
      [],
    );
  });
});

suite("keep site: printing, order and the rest of the plan", () => {
  const SRC = plan(
    LOT,
    HOUSE,
    '  room id=a at (5000,8000) size 10000x12000 label "A"',
    "  keep site setback front 5m side 1.5m rear 3m",
    "  keep fixed a.left at 5000",
    "  keep site coverage max 40%",
    "  keep site far max 1.2 soft",
  );

  it("`arch fmt` prints each form, and its print parses to the same keeps", () => {
    const out = format(SRC);
    expect(out).toContain("  keep site setback front 5000 side 1500 rear 3000\n");
    expect(out).toContain("  keep site coverage max 40%\n");
    expect(out).toContain("  keep site far max 1.2 soft\n");
    expect(format(out)).toBe(out);
    expect(keepsOf(out)).toEqual(keepsOf(SRC));
  });

  it("reports the plan's keeps in the order written", () => {
    expect(keepsOf(SRC).map((k) => k.form)).toEqual(["site setback", "fixed", "site coverage", "site far"]);
    const levels = plan(
      LOT,
      "  keep site far max 1.2",
      "  keep stacked a on levels 1 2",
      "  keep site coverage max 40%",
      '  level 1 "G" {',
      HOUSE,
      '  room id=a at (5000,8000) size 10000x12000 label "A"',
      "  }",
      '  level 2 "F" {',
      HOUSE,
      '  room id=a at (5000,8000) size 10000x12000 label "A"',
      "  }",
    );
    expect(compile(levels).diagnostics).toEqual([]);
    expect(keepsOf(levels).map((k) => k.form)).toEqual(["site far", "stacked", "site coverage"]);
  });

  it("strong law: the plan draws, lints and describes as it does with the keeps blanked", () => {
    for (const src of [SRC, SRC.replace("far max 1.2 soft", "far max 0.1 hard")]) {
      const blank = blankKeeps(src);
      expect(blank).not.toContain("keep");
      expect(blank.length).toBe(src.length);
      expect(compile(src).svg).toBe(compile(blank).svg);
      expect(lint(src)).toEqual(lint(blank));
      const strip = (d: ReturnType<typeof describe>): unknown => {
        const {
          keeps: _k,
          diagnostics,
          ...rest
        } = d as unknown as Record<string, unknown> & { diagnostics: { code?: string }[] };
        return { ...rest, diagnostics: diagnostics.filter((x) => x.code !== "W_KEEP_VIOLATED") };
      };
      expect(strip(describe(src))).toEqual(strip(describe(blank)));
      expect(compile(src).diagnostics.filter((d) => d.code !== "W_KEEP_VIOLATED")).toEqual(compile(blank).diagnostics);
    }
  });
});

suite("keep site: whole-plan turns and mirrors", () => {
  // An asymmetric plan: an L-shaped house with an arc, a shed, an oblique lot edge.
  type P = [number, number];
  const lot: P[] = [
    [0, 0],
    [20000, 0],
    [23000, 30000],
    [0, 28000],
  ];
  const house: P[] = [
    [5000, 8000],
    [15000, 8000],
    [15000, 14000],
    [10000, 14000],
    [10000, 20000],
    [5000, 20000],
  ];
  const shed: P[] = [
    [1000, 23000],
    [4000, 23000],
    [4000, 26000],
    [1000, 26000],
  ];
  const COMPASS = ["north", "east", "south", "west"];
  const build = (f: (p: P) => P, street: string): string => {
    const pts = (ps: P[]): string =>
      ps
        .map((p) => f(p))
        .map(([x, y]) => `(${x},${y})`)
        .join(" ");
    return plan(
      `  site { street ${street} boundary ${pts(lot)} }`,
      `  wall exterior thickness 200 { ${pts(house)} close }`,
      `  wall exterior thickness 200 { ${pts(shed)} close }`,
      "  keep site setback front 5m side 1500 rear 3m",
      "  keep site coverage max 40%",
      "  keep site far max 1.2",
    );
  };
  const facts = (src: string): unknown =>
    keepsOf(src).map((k) => ({
      holds: k.holds,
      sides: k.sides,
      measured: k.measured,
      residual: k.residual,
      residual_mm: k.residual_mm,
    }));

  it("gives the same residuals under each quarter turn and mirror, the street turned with the plan", () => {
    const base = facts(build((p) => p, "south"));
    expect((base as { sides?: unknown[] }[])[0]!.sides).toHaveLength(3);
    // A quarter turn clockwise on the page (y down): (x, y) → (−y, x); south (down) becomes west.
    const turn = ([x, y]: P): P => [-y, x];
    const mirror = ([x, y]: P): P => [-x, y];
    let f = (p: P): P => p;
    let street = COMPASS.indexOf("south");
    for (let q = 1; q <= 3; q++) {
      const prev = f;
      f = (p) => turn(prev(p));
      street = (street + 1) % 4;
      expect(facts(build(f, COMPASS[street]!))).toEqual(base);
    }
    // Mirrored left to right: south stays south.
    expect(facts(build(mirror, "south"))).toEqual(base);
    expect(facts(build((p) => turn(mirror(p)), "west"))).toEqual(base);
  });
});

suite("keep site: what a closed ring does not tell", () => {
  /** The house of {@link HOUSE} with its last side left open. */
  const OPEN = "  wall id=shell exterior thickness 200 { (5000,8000) (15000,8000) (15000,20000) (5000,20000) }";
  const SHED = ring(1000, 26000, 4000, 28000);

  it("an open shell beside a closed shed is unknown, never a figure that holds", () => {
    // The shed alone is 3.2 × 2.2 m over 600 m²: 1.17 %, under the 5 % written. The house would
    // add 124.44 m² once closed.
    const k = one(plan(LOT, OPEN, SHED, "  keep site coverage max 5% hard"));
    expect(k).toMatchObject({
      holds: false,
      measured: 0.011733,
      unknown: ["open-exterior-wall", "exterior-walls-enclose-nothing"],
    });
    expect(k.open_walls).toEqual([
      { wall: "shell", at: [5000, 8000] },
      { wall: "shell", at: [5000, 20000] },
    ]);
    const d = compile(plan(LOT, OPEN, SHED, "  keep site coverage max 5% hard")).diagnostics;
    expect(codes(d)).toEqual(["W_KEEP_VIOLATED"]);
    expect(d[0]!.message).toMatch(/could not be checked: an exterior wall ends on no exterior wall/);
    expect(d[0]!.hints!.join("\n")).toMatch(/`shell` at \(5000, 8000\)/);
    // Closed, it is (124.44 + 7.04) / 600.
    const closed = one(plan(LOT, HOUSE, SHED, "  keep site coverage max 5% hard"));
    expect(closed).toMatchObject({ holds: false, measured: 0.219133, residual: -0.169133 });
    expect(closed.unknown).toBeUndefined();
  });

  it("what was measured can already break it", () => {
    const k = one(plan(LOT, OPEN, SHED, "  keep site coverage max 1%"));
    expect(k).toMatchObject({
      holds: false,
      residual: -0.001733,
      unknown: ["open-exterior-wall", "exterior-walls-enclose-nothing"],
    });
  });

  it("a garden wall written exterior reads the same; under another category it is not read", () => {
    const wall = (category: string): string => `  wall id=g ${category} thickness 200 { (1000,1000) (1000,6000) }`;
    const k = one(plan(LOT, HOUSE, wall("exterior"), "  keep site far max 1"));
    expect(k).toMatchObject({
      holds: false,
      measured: 0.2074,
      unknown: ["open-exterior-wall", "exterior-walls-enclose-nothing"],
    });
    expect(k.open_walls!.map((o) => o.wall)).toEqual(["g", "g"]);
    const other = one(plan(LOT, HOUSE, wall("partition"), "  keep site far max 1"));
    expect(other.holds).toBe(true);
    expect(other.open_walls).toBeUndefined();
  });

  it("an open exterior wall whose ends meet walls is not open", () => {
    // Three sides in one wall, the fourth in another: every end stands on a wall.
    const a = "  wall exterior thickness 200 { (5000,20000) (5000,8000) (15000,8000) (15000,20000) }";
    const b = "  wall exterior thickness 200 { (5000,20000) (15000,20000) }";
    const k = one(plan(LOT, a, b, "  keep site far max 1"));
    expect(k).toMatchObject({ holds: true, measured: 0.2074 });
  });

  it("a building outside the lot is said on every form, and never holds", () => {
    // East of the lot: 1900 from its east edge, a margin of 900 on the number alone.
    const src = plan(LOT, ring(22000, 8000, 26000, 12000), "  keep site setback side 1m", "  keep site far max 1");
    const [setback, far] = keepsOf(src);
    expect(setback).toMatchObject({ holds: false, outside_lot: true, residual_mm: 900 });
    expect(far).toMatchObject({ holds: false, outside_lot: true, measured: 0.0294 });
    expect(compile(src.replace("side 1m", "side 1m hard")).diagnostics[0]!.message).toMatch(
      /^Part of a building stands outside the lot boundary/,
    );
    // Flush on the lot line is on the lot.
    const flush = "  site { street south boundary (4900,0) (20000,0) (20000,30000) (4900,30000) }";
    const on = one(plan(flush, HOUSE, "  keep site setback side 0"));
    expect(on).toMatchObject({ holds: true, residual_mm: 0 });
    expect(on.outside_lot).toBeUndefined();
  });

  it("a notch of the lot narrower than a wall face is seen, though every corner stands inside", () => {
    // A 200 mm slot from the street side up to y = 15000 crosses the house's front face.
    const notch =
      "  site { street south boundary (0,0) (20000,0) (20000,30000) (10100,30000) (10100,15000) (9900,15000) (9900,30000) (0,30000) }";
    const k = one(plan(notch, HOUSE, "  keep site far max 1"));
    expect(k).toMatchObject({ holds: false, outside_lot: true });
  });

  it("a boundary that was refused has its own error and no second one", () => {
    const bad = "  site { street south boundary (0,0) (20000,30000) (20000,0) (0,30000) }";
    expect(codes(compile(plan(bad, HOUSE, "  keep site far max 1")).diagnostics)).toEqual([
      "E_SITE_BOUNDARY_SELF_INTERSECT",
    ]);
  });

  it("a limit below what a ratio is read to is refused, and a row shows the limit it compares", () => {
    const d = compile(plan(LOT, HOUSE, "  keep site far max 0.0000001", "  keep site coverage max 0.00001%"));
    expect(codes(d.diagnostics)).toEqual(["E_KEEP_VALUE", "E_KEEP_VALUE"]);
    const k = one(plan(LOT, HOUSE, "  keep site far max 0.20745"));
    expect(k).toMatchObject({ keep: "site far max 0.20745", limit: 0.20745, residual: 0.00005, holds: true });
  });
});

suite("keep site: what the exterior walls alone say", () => {
  const SHED = ring(1000, 26000, 4000, 28000);

  it("a house closed by a wall of another category is not read as closed", () => {
    // Three sides `exterior`, the fourth a `party` wall. The exterior walls enclose nothing, so the
    // shed's 1.17 % is not the plan's coverage.
    const three = "  wall id=shell exterior thickness 200 { (5000,8000) (15000,8000) (15000,20000) (5000,20000) }";
    const party = "  wall party thickness 200 { (5000,8000) (5000,20000) }";
    const src = plan(LOT, three, party, SHED, "  keep site coverage max 5% hard");
    const k = one(src);
    expect(k).toMatchObject({
      holds: false,
      measured: 0.011733,
      unknown: ["open-exterior-wall", "exterior-walls-enclose-nothing"],
    });
    expect(k.open_walls).toEqual([
      { wall: "shell", at: [5000, 8000] },
      { wall: "shell", at: [5000, 20000] },
    ]);
    expect(codes(compile(src).diagnostics)).toEqual(["W_KEEP_VIOLATED"]);
  });

  it("an L-shaped addition closed by a partition is not read as closed", () => {
    const add = "  wall id=add exterior thickness 200 { (15000,12000) (18000,12000) (18000,20000) }";
    const part = "  wall partition thickness 100 { (18000,20000) (15000,20000) }";
    const k = one(plan(LOT, HOUSE, add, part, "  keep site coverage max 40%"));
    expect(k).toMatchObject({ holds: false, unknown: ["open-exterior-wall"] });
    expect(k.open_walls).toEqual([{ wall: "add", at: [18000, 20000] }]);
    // Closed in exterior wall it is read: the house and 3.1 × 8.2 m more, less nothing.
    const closed = add.replace("(18000,20000) }", "(18000,20000) (15000,20000) }");
    expect(one(plan(LOT, HOUSE, closed, "  keep site coverage max 40%"))).toMatchObject({
      holds: true,
      measured: 0.2484,
    });
  });

  it("an inner leaf with a room behind it is the building's floor, not a court", () => {
    // A cavity wall: two rings 100 thick, 200 apart, and the living room inside the inner one.
    // Outer faces 10100 × 12100 over 600 m²: 20.37 %. Taking the inner ring out gave 2.16 %.
    const outer = "  wall exterior thickness 100 { (5000,8000) (15000,8000) (15000,20000) (5000,20000) close }";
    const inner = "  wall exterior thickness 100 { (5200,8200) (14800,8200) (14800,19800) (5200,19800) close }";
    const living = '  room id=living at (5200,8200) size 9600x11600 label "Living"';
    const k = one(plan(LOT, outer, inner, living, "  keep site coverage max 5%"));
    expect(k).toMatchObject({ holds: false, measured: 0.203683, residual: -0.153683 });
    expect(k.unknown).toBeUndefined();
    expect(k.courts_left_out).toBeUndefined();
    // A stair shaft in exterior wall, its stair hall in it: the same.
    const shaft = ring(8000, 12000, 10000, 15000);
    const stair = '  room id=st at (8000,12000) size 2000x3000 label "Stair"';
    expect(one(plan(LOT, HOUSE, shaft, stair, "  keep site far max 1"))).toMatchObject({
      holds: true,
      measured: 0.2074,
    });
  });

  it("a ring inside a building with nothing in it is unknown, and left out of the figure", () => {
    const inner = ring(8000, 12000, 12000, 16000);
    const src = plan(LOT, HOUSE, inner, "  keep site far max 1", "  keep site far max 0.1 hard");
    const [soft, hard] = keepsOf(src);
    expect(soft).toMatchObject({ holds: false, measured: 0.183333, unknown: ["ring-inside-building-unread"] });
    expect(soft!.unread_rings).toEqual([{ area_m2: 14.44 }]);
    // What is measured is the least it can be, so it can already break the keep.
    expect(hard).toMatchObject({ holds: false, residual: -0.083333 });
    const d = compile(src).diagnostics;
    expect(codes(d)).toEqual(["W_KEEP_VIOLATED"]);
    expect(d[0]!.message).toMatch(/it is 0\.183333, 0\.083333 over/);
    expect(d[0]!.hints!.join("\n")).toMatch(/Rings inside a building with no room in them.*14\.44 m²/);
  });
});

suite("keep site: every keep pays for its own row", () => {
  /** `keeps` site keeps over `levels` storeys, each one exterior wall that does not close. */
  const many = (keeps: number, levels: number): string => {
    const l: string[] = [LOT];
    for (let i = 0; i < keeps; i++) l.push("  keep site far max 1");
    for (let n = 1; n <= levels; n++)
      l.push(`  level ${n} "L${n}" {\n    wall exterior thickness 200 { (5000,8000) (15000,8000) }\n  }`);
    return plan(...l);
  };

  it("charges each keep by the storeys and the entries its row lists, by count", () => {
    const bare = stepsOf(many(0, 20));
    const one1 = stepsOf(many(1, 20)) - bare;
    const ten = stepsOf(many(10, 20)) - bare;
    expect(one1).toBe(633);
    // Each further keep: its statement, its site, and 1 + 20 storeys + 20 omitted + 40 open ends.
    expect(ten - one1).toBe(9 * 93);
    const k = keepsOf(many(2, 20));
    expect(k[0]!.omitted).toHaveLength(20);
    expect(k[0]!.open_walls).toHaveLength(40);
  });

  it("1,000 keeps over 2,000 open storeys stop at the step limit", { timeout: 60_000 }, () => {
    // 1,000 rows of 2,000 + 2,000 + 4,000 entries would be eight million objects' worth of work.
    const d = compile(many(1000, 2000)).diagnostics;
    expect([...new Set(codes(d))]).toEqual(["E_STEP_LIMIT"]);
  });

  it("rows come in the order a `for` loop makes them", () => {
    const hall = '  room id=a at (5000,8000) size 10000x12000 label "Hall"';
    const src = plan(
      LOT,
      HOUSE,
      hall,
      "  for i in 1..3 {",
      "    keep min clear a 1000 * i",
      "    keep site far max i",
      "  }",
    );
    expect(keepsOf(src).map((k) => [k.form, k.limit])).toEqual([
      ["min clear", undefined],
      ["site far", 1],
      ["min clear", undefined],
      ["site far", 2],
    ]);
  });

  it("a row shows the limit it compares, whatever expression wrote it", () => {
    const [far, cover] = keepsOf(
      plan(LOT, HOUSE, "  keep site far max 0.20745 + 0", "  keep site coverage max (20.745 + 0)%"),
    );
    expect(far).toMatchObject({ keep: "site far max 0.20745 + 0", limit: 0.20745, residual: 0.00005 });
    expect(cover).toMatchObject({ keep: "site coverage max (20.745 + 0)%", limit: 0.20745 });
  });
});

suite("keep site setback: where the clause ends", () => {
  it("a side word that begins the next statement is not read as a side", () => {
    const assign = plan(LOT, HOUSE, "  let side = 1", "  keep site setback front 5m", "  side = 2");
    expect(codes(compile(assign).diagnostics)).toEqual(["W_REASSIGN_DEPRECATED"]);
    expect(one(assign).keep).toBe("site setback front 5000");
    const call = plan(
      "  component rear() { room id=r at (6000,9000) size 2000x2000 }",
      LOT,
      HOUSE,
      "  keep site setback front 5m",
      "  rear()",
    );
    expect(compile(call).diagnostics).toEqual([]);
    expect(one(call).keep).toBe("site setback front 5000");
  });

  it("on the keep's own line a parenthesised distance is the side's, and a side may stand on the next line", () => {
    expect(one(plan(LOT, HOUSE, "  keep site setback front 5m side (1000 + 500)")).sides![1]).toMatchObject({
      side: "side",
      required_mm: 1500,
    });
    expect(one(plan(LOT, HOUSE, "  keep site setback front 5m", "    side 1500")).sides).toHaveLength(2);
  });
});

suite("keep site: impact says what it could not read", () => {
  const lines = (r: ReturnType<typeof impact>): string[] => r.summary.filter((l) => l.startsWith("  keep "));

  it("keeps changes to setback, coverage and FAR limits visible when all margins stay zero", () => {
    // Moving the front wall by 1 m adds 10.2 m² on a 600 m² lot, from 32.47% to 34.17%.
    const src = plan(
      "  let f = 3000",
      "  let pct = 37.57 - f * 0.0017",
      LOT,
      "  wall exterior thickness 200 { (5000,8000) (15000,8000) (15000,29900-f) (5000,29900-f) close }",
      "  keep site setback front f hard",
      "  keep site setback side 4900 front f rear 7900",
      "  keep site coverage max pct%",
      "  keep site far max pct / 100",
    );
    const edit = applyLetOverride(src, "f", "2000");
    if (!edit.ok) throw new Error(JSON.stringify(edit.diagnostics));
    const r = impact(src, edit.source);
    const zero = { before: 0, after: 0 };
    const front = { before: 3000, after: 2000 };
    const ratio = { before: 0.3247, after: 0.3417 };
    expect(r.keeps).toMatchObject({
      held: [
        { keep: "site setback front f", residual_mm: zero, limit_mm: front },
        { residual_mm: zero, sides: [{ side: "side" }, { side: "front", limit_mm: front }, { side: "rear" }] },
        { keep: "site coverage max pct%", residual_mm: zero, unit: "ratio", limit_mm: ratio },
        { keep: "site far max pct / 100", residual_mm: zero, unit: "ratio", limit_mm: ratio },
      ],
      unchanged_count: 0,
    });
    expect(lines(r)).toContain("  keep site setback front f (hard): residual 0 → 0 mm at front; limit 3000 → 2000 mm");
  });

  it("shows changed ratio limits in ratio units and each changed setback on its own side", () => {
    const src = (v: number) =>
      plan(
        `  let v = ${v}`,
        LOT,
        HOUSE,
        "  keep site coverage max v%",
        "  keep site far max v / 100",
        "  keep site setback front v * 400",
        "  keep site setback front 9m side 1m rear v * 100",
      );
    const r = impact(src(20), src(25));
    // The building covers 20.74% of the lot. The front setback measures 9900 mm.
    expect(r.keeps!.healed).toMatchObject([
      { unit: "ratio", limit_mm: { before: 0.2, after: 0.25 } },
      { unit: "ratio", limit_mm: { before: 0.2, after: 0.25 } },
    ]);
    expect(r.keeps!.broke).toMatchObject([{ limit_mm: { before: 8000, after: 10000 } }]);
    expect(r.keeps!.held[0]!.sides!.map((s) => s.limit_mm)).toEqual([
      undefined,
      undefined,
      { before: 2000, after: 2500 },
    ]);
    expect(lines(r)).toEqual([
      "  keep site setback front v * 400 (advisory): residual 1900 → -100 mm at front; limit 8000 → 10000 mm",
      "  keep site setback front 9000 side 1000 rear v * 100 (advisory): residual 900 → 900 mm at front; rear 5900 → 5400 mm; rear limit 2000 → 2500 mm",
      "  keep site coverage max v% (advisory): residual -0.0074 → 0.0426; limit 0.2 → 0.25",
      "  keep site far max v / 100 (advisory): residual -0.0074 → 0.0426; limit 0.2 → 0.25",
    ]);
  });

  it("a side that measured nothing has no residual, and the line says why", () => {
    const a = plan(LOT, HOUSE, "  keep site far max 1.2", "  keep site setback front 5m side 1m");
    const r = impact(a, a.replace(" close }", " }"));
    expect(r.keeps!.broke.map((k) => [k.residual_mm, k.unknown])).toEqual([
      [{ before: 0.9926 }, { after: ["no-building", "open-exterior-wall", "exterior-walls-enclose-nothing"] }],
      [{ before: 3900 }, { after: ["no-building", "open-exterior-wall", "exterior-walls-enclose-nothing"] }],
    ]);
    expect(r.keeps!.broke[0]!.omitted).toEqual({ after: [{ reason: "no-closed-exterior-ring" }] });
    expect(lines(r)).toEqual([
      "  keep site far max 1.2 (advisory): residual 0.9926 → not measured (no-building, open-exterior-wall, exterior-walls-enclose-nothing)",
      "  keep site setback front 5000 side 1000 (advisory): residual 3900 mm → not measured (no-building, open-exterior-wall, exterior-walls-enclose-nothing)",
    ]);
  });

  it("a side that is not the least is seen to move", () => {
    // The rear wall moves 1 m toward the rear boundary: front stays the least.
    const keep = "  keep site setback front 9m side 1m rear 1m";
    const r = impact(plan(LOT, HOUSE, keep), plan(LOT, ring(5000, 7000, 15000, 20000), keep));
    expect(r.keeps!.held).toHaveLength(1);
    expect(r.keeps!.held[0]!.sides).toEqual([
      { side: "front", residual_mm: { before: 900, after: 900 } },
      { side: "side", residual_mm: { before: 3900, after: 3900 } },
      { side: "rear", residual_mm: { before: 6900, after: 5900 } },
    ]);
    expect(lines(r)).toEqual([
      "  keep site setback front 9000 side 1000 rear 1000 (advisory): residual 900 → 900 mm at front; rear 6900 → 5900 mm",
    ]);
  });

  it("a building moved off the lot is said", () => {
    const keep = "  keep site setback side 1m";
    const r = impact(plan(LOT, HOUSE, keep), plan(LOT, ring(12000, 8000, 22000, 20000), keep));
    expect(r.keeps!.broke[0]!.outside_lot).toEqual({ after: true });
    expect(lines(r)[0]).toMatch(/part of a building stands outside the lot$/);
  });
});

suite("keep site: budget", () => {
  it("costs a handful of steps on an ordinary plan", () => {
    const bare = plan(LOT, HOUSE);
    const kept = plan(
      LOT,
      HOUSE,
      "  keep site setback front 5m side 1.5m rear 3m",
      "  keep site coverage max 40%",
      "  keep site far max 1.2",
    );
    const extra = stepsOf(kept) - stepsOf(bare);
    expect(extra).toBeGreaterThan(0);
    expect(extra).toBeLessThan(400);
  });

  it("past the shell cap the storey is left out, and nothing is joined", () => {
    // One exterior polyline of 502 segments: past MAX_SITE_SHELL_SEGMENTS.
    const n = MAX_SITE_SHELL_SEGMENTS + 2;
    const pts: string[] = [];
    for (let i = 0; i < n / 2; i++) pts.push(`(${1000 + i * 40},${i % 2 ? 2000 : 2040})`);
    for (let i = n / 2 - 1; i >= 0; i--) pts.push(`(${1000 + i * 40},${i % 2 ? 12000 : 12040})`);
    const big = `  wall exterior thickness 20 { ${pts.join(" ")} close }`;
    const lot = "  site { street south boundary (0,0) (40000,0) (40000,30000) (0,30000) }";
    const bare = plan(lot, big);
    const src = plan(lot, big, "  keep site far max 1.2", "  keep site setback front 1m");
    const ks = keepsOf(src);
    expect(ks.map((k) => k.unknown)).toEqual([["too-much-work"], ["too-much-work"]]);
    expect(ks[0]!.omitted).toEqual([{ reason: "too-much-work" }]);
    expect(stepsOf(src) - stepsOf(bare)).toBeLessThan(200);
    expect(MAX_KEEP_SITE_TESTS).toBeLessThan(MAX_EVAL_STEPS / 10);
  });

  it("at the shell cap the work is charged before it runs and stays far inside the budget", { timeout: 30_000 }, () => {
    // 125 closed rings of 4 segments: 500 exterior segments, 250 outline loops.
    const rings: string[] = [];
    for (let i = 0; i < MAX_SITE_SHELL_SEGMENTS / 4; i++) {
      const x = 1000 + (i % 25) * 1500;
      const y = 1000 + Math.floor(i / 25) * 1500;
      rings.push(ring(x, y, x + 1000, y + 1000));
    }
    const lot = "  site { street south boundary (0,0) (40000,0) (40000,10000) (0,10000) }";
    const bare = plan(lot, ...rings);
    const src = plan(
      lot,
      ...rings,
      "  keep site setback front 500 side 500 rear 500",
      "  keep site coverage max 50%",
      "  keep site far max 1.2",
    );
    const ks = keepsOf(src);
    expect(ks.map((k) => k.holds)).toEqual([true, true, true]);
    // 125 × 1.2 × 1.2 m² over 400 m².
    expect(ks[1]!.measured).toBe(0.45);
    const extra = stepsOf(src) - stepsOf(bare);
    expect(extra).toBeGreaterThan((MAX_SITE_SHELL_SEGMENTS * (MAX_SITE_SHELL_SEGMENTS - 1)) / 2);
    expect(extra).toBeLessThan(MAX_EVAL_STEPS / 5);
  });
  /** An n × n grid of cells, every line an `exterior` wall: n² enclosed faces in one outline. */
  const grid = (n: number): string => {
    const w: string[] = [];
    for (let i = 0; i <= n; i++) {
      w.push(`  wall exterior thickness 100 { (1000,${1000 + i * 1000}) (${1000 + n * 1000},${1000 + i * 1000}) }`);
      w.push(`  wall exterior thickness 100 { (${1000 + i * 1000},1000) (${1000 + i * 1000},${1000 + n * 1000}) }`);
    }
    return w.join("\n");
  };
  const BIG = "  site { street south boundary (0,0) (40000,0) (40000,40000) (0,40000) }";

  // Check both budgets on the same straight-edged plans. Count the actual extra
  // outline visits, without changing the meter. A clipped union reads its pieces
  // in the existing pass, so those lines belong to the shared work.
  const sharedStepsOf = (src: string): number => {
    const union = vi.spyOn(siteMetrics, "unionArea");
    const lines = vi.spyOn(siteMetrics.SiteArea.prototype, "line");
    try {
      const total = stepsOf(src);
      const clipped = union.mock.calls.find(([regions]) => regions.length > 1)?.[3];
      return total - lines.mock.contexts.filter((grid) => grid !== clipped).length;
    } finally {
      lines.mockRestore();
      union.mockRestore();
    }
  };
  const budgets = [
    ["shared", sharedStepsOf],
    ["total", stepsOf],
  ] as const;

  it.each(budgets)("a grid of exterior walls pays for its nesting tests before they run, %s steps", (work, stepsOf) => {
    // 8 × 8: 18 walls, 65 loops. Counted, never timed.
    const bare = stepsOf(plan(BIG, grid(8)));
    const one1 = stepsOf(plan(BIG, grid(8), "  keep site coverage max 90%"));
    if (work === "shared") {
      expect(one1 - bare).toBe(23125 + 4); // One step per lot vertex, once.
    } else {
      // The lot and the single outer outline each pay four steps for the grid reading.
      expect(one1 - bare).toBe(23125 + 4 + 4);
    }
    expect(one(plan(BIG, grid(8), "  keep site coverage max 90%"))).toMatchObject({ holds: true, measured: 0.041006 });
    // Every further site keep reads the same outlines, outside-lot reading and union.
    const four = stepsOf(
      plan(
        BIG,
        grid(8),
        "  keep site coverage max 90%",
        "  keep site coverage max 80%",
        "  keep site far max 3",
        "  keep site setback front 1m",
      ),
    );
    if (work === "shared") {
      expect(four - one1).toBe(66);
    } else {
      // FAR pays four outline edges again. The lot and coverage are shared.
      expect(four - one1).toBe(66 + 4);
    }
  });

  it("a 32 × 32 grid is past the nesting cap: refused by count, with nothing nested", () => {
    // 66 walls join into 1 + 1024 loops of about 4100 edges: over 4 million tests, against a cap
    // of 400,000. What is charged is the free ends, the segment pairs and the contacts.
    const src = plan(BIG, grid(32), "  keep site coverage max 90%", "  keep site far max 3");
    const ks = keepsOf(src);
    expect(ks.map((k) => [k.holds, k.unknown, k.omitted])).toEqual([
      [false, ["too-much-work"], [{ reason: "too-much-work" }]],
      [false, ["too-much-work"], [{ reason: "too-much-work" }]],
    ]);
    const extra = stepsOf(src) - stepsOf(plan(BIG, grid(32)));
    expect(extra).toBeLessThan(MAX_KEEP_SITE_TESTS);
    expect(extra).toBe(82005);
  });

  it.each(budgets)("three large storeys: one union for every coverage keep, %s steps", (work, stepsOf) => {
    const storey = (n: number, dx: number): string => {
      const r: string[] = [];
      for (let i = 0; i < 36; i++) {
        const x = 1000 + (i % 25) * 1500 + dx;
        const y = 1000 + Math.floor(i / 25) * 1500;
        r.push(ring(x, y, x + 1000, y + 1000));
      }
      return `  level ${n} "L${n}" {\n${r.join("\n")}\n  }`;
    };
    const lot = "  site { street south boundary (0,0) (40000,0) (40000,10000) (0,10000) }";
    const levels = [storey(1, 0), storey(2, 100), storey(3, 200)];
    const bare = stepsOf(plan(lot, ...levels));
    const cover = stepsOf(plan(lot, "  keep site coverage max 90%", ...levels));
    const all = plan(
      lot,
      "  keep site setback front 500 side 500 rear 500",
      "  keep site coverage max 90%",
      "  keep site coverage max 80%",
      "  keep site far max 12",
      ...levels,
    );
    // The lot pays four edges. Clipped union pieces use the existing prepaid pass.
    expect(cover - bare).toBe(659578 + 4);
    // The setback's own pass, the far's edges and three more statements: no second union.
    if (work === "shared") {
      expect(stepsOf(all) - bare).toBe(661810 + 4);
    } else {
      expect(stepsOf(all) - bare).toBe(661810 + 4 + 3 * 36 * 4);
    }
    expect(keepsOf(all).map((k) => [k.holds, k.measured])).toEqual([
      [true, undefined],
      [true, 0.1512],
      [true, 0.1512],
      [true, 0.3888],
    ]);
  });
});
