/** Furniture overlap on the drawn footprint (RM9.959). */
import { describe, expect, it } from "vitest";
import { compile, lint, makeVirtualWorld, repair, resolvePlan } from "../src/index.js";
import { withStepMeter } from "../src/expr.js";
import { polygonsOverlapCost } from "../src/geometry/polygon-extra.js";
import { polygonsOverlap } from "../src/geometry/polygon.js";
import { buildLintContext } from "../src/lint/context.js";
import { MAX_LINT_PLAN_STEPS } from "../src/lint/plan-steps.js";
import { furnClearance, furnitureOverlap } from "../src/lint/rules/furniture.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";
import { lintStoreys } from "../src/lint/storeys.js";
import { interiorsMeet } from "./helpers/interiors-meet.js";

const plan = (body: string) => `plan "Kitchen" {\n${body}\n}`;
const placed = (body: string, frame: number) =>
  plan(
    `component kit() {\n${body}\n}\nplace kit() as u at (5000,5000) rotate ${(frame % 4) * 90}${frame >= 4 ? " mirror x" : ""}`,
  );
const outline = (corners: string, reverse: boolean) =>
  `polygon ${reverse ? corners.split(" ").reverse().join(" ") : corners}`;
function overlaps(src: string) {
  expect(compile(src).errors).toEqual([]);
  return lint(src).filter((d) => d.code === "W_FURNITURE_OVERLAP");
}

describe("islands sharing a worktop and touching at their returns", () => {
  const left = "(0,0) (1800,0) (1800,600) (600,600) (600,1200) (0,1200)";
  const right = "(600,0) (1800,0) (1800,600) (1200,600) (1200,1200) (600,1200)";
  const islands = (a: boolean, b: boolean) =>
    `furniture island id=a ${outline(left, a)}\nfurniture island id=b ${outline(right, b)}`;
  const tiled = `furniture island at (0,0) size 1800x600
furniture island at (0,600) size 600x600
furniture island at (600,0) size 1200x600
furniture island at (600,600) size 600x600`;

  it("reports one overlap and keeps both fixed outlines in repair", () => {
    const src = plan(islands(false, false));
    expect(overlaps(plan(tiled))).toHaveLength(1);
    expect(overlaps(src)).toHaveLength(1);
    const result = repair(src);
    expect(result.changes).toEqual([]);
    expect(result.unresolved.map((u) => u.id).sort()).toEqual(["a", "b"]);
  });

  it("also warns for the same floors, including a retraced boundary", () => {
    for (const a of [left, left.replace("(1800,600)", "(1800,600) (1800,1000) (1800,600)")]) {
      const src = plan(`room id=a polygon ${a}\nroom id=b polygon ${right}`);
      const result = compile(src);
      expect(result.errors).toEqual([]);
      expect(result.diagnostics.filter((d) => d.code === "W_ROOM_OVERLAP")).toHaveLength(1);
    }
  });

  it("also reports an outdoor area over the common floor", () => {
    const src = plan(`room id=a polygon ${left}\noutdoor id=b lawn polygon ${right}`);
    expect(compile(src).errors).toEqual([]);
    expect(lint(src).filter((d) => d.code === "W_OUTDOOR_OVERLAPS_ROOM")).toHaveLength(1);
  });

  it("agrees with the pieces in every frame and either winding", () => {
    for (let frame = 0; frame < 8; frame++) {
      expect(overlaps(placed(tiled, frame))).toHaveLength(1);
      for (const a of [false, true])
        for (const b of [false, true]) expect(overlaps(placed(islands(a, b), frame))).toHaveLength(1);
    }
  });

  it("finds the common interior off the grid, including a split edge", () => {
    const ring = (xy: number[][]) => xy.map(([x, y]) => ({ x: 0.75 + 4 * x! - 3 * y!, y: -0.5 + 3 * x! + 4 * y! }));
    const a = ring([
      [0, 0],
      [360, 0],
      [360, 120],
      [120, 120],
      [120, 240],
      [0, 240],
    ]);
    const b = ring([
      [120, 0],
      [180, 0],
      [360, 0],
      [360, 120],
      [240, 120],
      [240, 240],
      [120, 240],
    ]);
    const notch = ring([
      [120, 120],
      [360, 120],
      [360, 240],
      [120, 240],
    ]);
    for (const other of [b, notch]) {
      const expected = interiorsMeet(a, other);
      expect(expected).toBe(other === b);
      for (const eps of [0, 1e-6, 1]) {
        const run = withStepMeter(0, () => polygonsOverlap(a, other, eps));
        expect(run.used).toBe(polygonsOverlapCost(a, other, eps));
        expect(run).toMatchObject({ value: expected });
        expect(polygonsOverlap([...other].reverse(), a, eps)).toBe(expected);
      }
    }
  });
});

describe("a TV above a console", () => {
  const unit = "furniture tv_unit id=i ";
  const corners = "(0,0) (1000,0) (1000,600) (0,600)";
  const symbol = unit + "at (0,0) size 1000x600";
  const tv = "furniture tv at (100,100) size 600x300";

  it("offers a move for a plain outline and keeps the duplicate hint for the fitted symbol", () => {
    const host = unit + outline(corners, false);
    expect(compile(plan(host)).scene?.nodes.map((n) => n.prim.t)).toEqual(["polygon"]);
    expect(compile(plan(symbol)).scene?.nodes.some((n) => n.prim.t !== "polygon")).toBe(true);
    for (let frame = 0; frame < 8; frame++) {
      const body = (piece: string) => placed(frame % 2 ? `${tv}\n${piece}` : `${piece}\n${tv}`, frame);
      expect(overlaps(body(symbol))[0]?.hints?.[0]).toContain("already draws");
      for (const reverse of [true, false]) {
        const found = overlaps(body(unit + outline(corners, reverse)));
        expect(found).toHaveLength(1);
        expect(found[0]?.hints).toEqual([
          "Move or resize one piece so they don't intersect; leave a walkway between them.",
        ]);
      }
    }
  });

  it("clears the warning when the TV moves and when a sideboard is used under it", () => {
    for (const x of [1400, 1800])
      expect(overlaps(plan(`${unit}${outline(corners, false)}\nfurniture tv at (${x},100) size 600x300`))).toEqual([]);
    expect(overlaps(plan(`${symbol.replace("tv_unit", "sideboard")}\n${tv}`))).toEqual([]);
  });
});

describe("penetration at the return of an outline", () => {
  const corners = "(0,0) (2000,0) (2000,400) (400,400) (400,2000) (0,2000)";
  const island = (reverse: boolean) => `furniture island id=i ${outline(corners, reverse)}`;
  const pieces = "furniture island at (0,0) size 400x2000\nfurniture island at (400,0) size 1600x400";
  const bench = (x: number) => `furniture bench at (${x},800) size 500x500`;
  const post = (x: number) => `column at (${x},800) size 500x500`;

  it.each([post, bench])("agrees with the tiled island below, at and above the boundary for %s", (piece) => {
    for (const x of [400, 399.5, 399.001, 399, 398.999, 350]) {
      const want = (piece === post ? x <= 399 : x < 399) ? 1 : 0;
      const body = (host: string) => plan(`${host}\n${piece(x)}`);
      expect(overlaps(body(pieces))).toHaveLength(want);
      expect(overlaps(body(island(false)))).toHaveLength(want);
      expect(overlaps(body(island(true)))).toHaveLength(want);
    }
  });

  it("preserves the two thresholds and the measured dimensions in every frame", () => {
    for (let frame = 0; frame < 8; frame++) {
      const body = (host: string, other: string) => placed(`${host}\n${other}`, frame);
      for (const host of [pieces, island(frame % 2 === 0)]) {
        expect(overlaps(body(host, post(399.5)))).toEqual([]);
        expect(overlaps(body(host, bench(399)))).toEqual([]);
        expect(overlaps(body(host, post(399)))[0]?.message).toContain(frame % 2 ? "500x1 mm" : "1x500 mm");
      }
    }
  });

  it("measures two concave pieces where their arms meet in either order", () => {
    for (const x of [399.5, 399, 398.999]) {
      const other = `furniture bench polygon (${x},800) (900,800) (900,1400) (700,1400) (700,1100) (${x},1100)`;
      const tiled = `furniture bench at (${x},800) size ${900 - x}x300\nfurniture bench at (700,1100) size 200x300`;
      const want = x < 399 ? 1 : 0;
      expect(overlaps(plan(`${pieces}\n${tiled}`))).toHaveLength(want);
      for (const [a, b] of [
        [island(false), other],
        [other, island(true)],
      ])
        expect(overlaps(plan(`${a}\n${b}`))).toHaveLength(want);
    }
  });

  it("keeps separate contacts separate, including the dimensions of the one that warns", () => {
    const u = `furniture island polygon (0,0) (2000,0) (2000,2000) (1600,2000)
        (1600,400) (400,400) (400,2000) (0,2000)`;
    for (const piece of ["column", "furniture bench"]) {
      const src = (x: number) => plan(`${u}\n${piece} at (${x},800) size ${1600.5 - x}x500`);
      expect(overlaps(src(399.5))).toEqual([]);
      expect(overlaps(src(380))).toHaveLength(1);
      if (piece === "column") expect(overlaps(src(380))[0]?.message).toContain("20x500 mm");
    }
  });
});

describe("shared bands around an inside corner", () => {
  const shape = "furniture island polygon (0,0) (2000,0) (2000,400) (400,400) (400,2000) (0,2000)";
  const tiles = "furniture island at (0,0) size 400x2000\nfurniture island at (400,0) size 1600x400";

  it("does not combine shallow contact on perpendicular arms", () => {
    for (const frame of [0, 1, 6, 7]) {
      for (const piece of ["furniture bench at (399,399)", "column at (399.5,399.5)"]) {
        for (const host of [tiles, shape])
          expect(overlaps(placed(`${host}\n${piece} size 500x500`, frame))).toEqual([]);
      }
    }
  });

  it("keeps the same contact when either piece has a bevel elsewhere", () => {
    const bevel = shape.replace("(0,0)", "(0,50) (50,0)");
    const other = "furniture bench polygon (399,399) (899,399) (899,899) (399,899)";
    const cut = other.replace("(899,899)", "(899,800) (800,899)");
    for (const frame of [0, 1, 6, 7])
      for (const body of [`${bevel}\n${other}`, `${cut}\n${shape}`, `${shape}\n${cut}`])
        expect(overlaps(placed(body, frame))).toEqual([]);
  });

  it("joins the common span across a change in depth", () => {
    const step = "furniture bench polygon (398.5,800) (399.25,800) (399.25,900) (800,900) (800,1200) (398.5,1200)";
    for (const frame of [0, 1, 6, 7]) {
      expect(overlaps(placed(`${shape}\n${step}`, frame))).toHaveLength(1);
    }
  });
});

describe("outline overlap across lint consumers", () => {
  it("retains the separate front warning until the two pieces actually collide", () => {
    const codes = (y: number) => {
      const src = plan(`furniture fridge polygon (0,0) (200,0) (200,${y}) (2000,${y}) (2000,2000) (0,2000)
        furniture basin at (400,800) size 500x500`);
      expect(compile(src).errors).toEqual([]);
      return lint(src)
        .map((d) => d.code)
        .filter((c) => c === "W_FURN_CLEARANCE" || c === "W_FURNITURE_OVERLAP");
    };
    expect(codes(1299)).toEqual(["W_FURN_CLEARANCE"]);
    expect(codes(1298)).toEqual(["W_FURNITURE_OVERLAP"]);
  });

  it("measures a sloped crossing between vertices in both directions", () => {
    const triangle = "furniture island polygon (0,0) (2000,0) (0,2000)";
    for (const x of [999.5, 999, 998.5]) {
      const wedge = `furniture bench polygon (${x},1000) (2000,1000) (${x},2000)`;
      const column = `column at (${x},1000) size 500x500`;
      for (const frame of [0, 1, 4, 5]) {
        expect(overlaps(placed(`${triangle}\n${wedge}`, frame))).toHaveLength(x < 999 ? 1 : 0);
        expect(overlaps(placed(`${column}\n${triangle}`, frame))).toHaveLength(x <= 999 ? 1 : 0);
      }
    }
  });

  it("keeps an imported component's cases separate across two floors", () => {
    const world = makeVirtualWorld({
      "kit.arch": plan(`component kit(x) {
      furniture island polygon (0,0) (2000,0) (2000,400) (400,400) (400,2000) (0,2000) label ""
      furniture bench at (x,800) size 500x500 label "凳子"
    }`),
    });
    const src = plan(`import "kit.arch": kit
      level 0 { place kit(399) as lower at (0,0) }
      level 1 { place kit(398) as upper at (0,0) }`);
    expect(compile(src, { world }).errors).toEqual([]);
    const found = lint(src, { world }).filter((d) => d.code === "W_FURNITURE_OVERLAP");
    expect(found.map((d) => d.message)).toEqual(['Furniture "凳子" overlaps "island".']);
  });

  it("charges the overlap check before using a partial measurement", () => {
    const body = Array.from(
      { length: 12 },
      (_, i) => `furniture bench polygon (0,0) (500,${i}) (500,500) (0,500)`,
    ).join("\n");
    const { ir, levels } = resolvePlan(plan(body));
    expect(ir).toBeDefined();
    const read = (left: number) => {
      const [s] = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm, { planSteps: { left } });
      const skipped: string[] = [];
      const ctx = buildLintContext(s!.ir, DEFAULT_RULESET, [], s!.building, (reason) => skipped.push(reason));
      return { warnings: furnitureOverlap.check(ctx).length, skipped };
    };
    expect(read(10000)).toEqual({ warnings: 66, skipped: [] });
    const limited = read(0);
    expect(limited.skipped).toEqual(["plan-budget"]);
    expect(limited.warnings).toBeGreaterThan(0);
    expect(limited.warnings).toBeLessThan(66);
  });
});

describe("contacts in every placement frame", () => {
  const island = "furniture island polygon (0,0) (2000,0) (2000,400) (400,400) (400,2000) (0,2000)";
  const bevel = "(399,399) (899,399) (899,899) (449,899) (399,849)";
  const outer = "(399,399) (899,399) (899,849) (849,899) (399,899)";

  it("keeps each arm shallow with a bevel inside or outside the contact and an unrelated cut", () => {
    const split = island.replace("(0,0)", "(0,0) (399.5,-10)");
    for (let frame = 0; frame < 8; frame++)
      for (const host of [island, split])
        for (const corners of [bevel, outer]) {
          const bench = `furniture bench ${outline(corners, frame >= 4)}`;
          for (const body of [`${host}\n${bench}`, `${bench}\n${host}`])
            expect(overlaps(placed(body, frame)), `${frame} ${body}`).toEqual([]);
        }
  });

  it("uses both axis extents of a thin diagonal strip, even across extra cuts", () => {
    for (let frame = 0; frame < 8; frame++) {
      const strip = "furniture bench polygon (0,0) (4,4) (4,4.2) (0,0.2)";
      const cover = "furniture island polygon (-1,-1) (1,-2) (2,-1) (3,-2) (5,-1) (5,5) (-1,5)";
      expect(overlaps(placed(`${strip}\n${cover}`, frame))).toHaveLength(1);
    }
  });

  it("includes all exposed parts of one column in the same measurement as the matching rectangle", () => {
    const column = "wall partition thickness 98 { (0,1150) (3000,1150) }\ncolumn at (1000,1000) size 400x400";
    const sides = ["at (900,900) size 600x600", "polygon (900,900) (1500,900) (1500,1500) (900,1500)"];
    for (let frame = 0; frame < 8; frame++)
      for (const side of sides) {
        const found = overlaps(placed(`${column}\nfurniture sideboard ${side}`, frame));
        expect(found).toHaveLength(1);
        expect(found[0]!.message).toContain("400x400 mm");
      }
  });

  it("keeps the exposed contact when a notch clears one part of a column", () => {
    const body = `wall partition thickness 98 { (0,1150) (3000,1150) }
      column at (1000,1000) size 400x400
      furniture sideboard polygon (900,900) (999,900) (999,1150) (1500,1150) (1500,1500) (900,1500)`;
    for (let frame = 0; frame < 8; frame++) {
      const found = overlaps(placed(body, frame));
      expect(found).toHaveLength(1);
      expect(found[0]!.message).toContain(frame % 2 ? "200x400 mm" : "400x200 mm");
    }
  });

  it.each([100, 100.1])("prefers the broader of two equal-area contacts with a %s mm return", (width) => {
    const x = 1000 - 2 * width;
    const u = `furniture island polygon (0,0) (1000,0) (1000,700) (${x},700) (${x},300) (${width},300) (${width},900) (0,900)`;
    for (let frame = 0; frame < 8; frame++) {
      const rows = overlaps(placed(`${u}\ncolumn at (0,500) size 1000x400`, frame));
      expect(rows.map((row) => row.message)).toEqual(['Furniture "island" overlaps a column by 200x200 mm.']);
    }
  });
});

describe("bounded work for furniture contacts", () => {
  function context(body: string, left: number) {
    const { ir, levels, diagnostics } = resolvePlan(plan(body));
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(ir).toBeTruthy();
    const [s] = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm, { planSteps: { left } });
    const skipped: string[] = [];
    const ctx = buildLintContext(s!.ir, DEFAULT_RULESET, [], s!.building, (reason) => skipped.push(reason));
    return { ctx, skipped };
  }

  it.each([12, 24])("retains the proven basin clearance with %i other fixtures", (copies) => {
    const body = [
      "furniture basin at (400,800) size 500x500",
      "furniture chair at (400,1400) size 500x500",
      ...Array.from({ length: copies }, () => "furniture fridge polygon (400,1200) (900,1200) (900,1800) (400,1800)"),
    ].join("\n");
    const { ctx, skipped } = context(body, 128);
    const found = furnClearance.check(ctx);
    expect(skipped).toContain("plan-budget");
    expect(found.map((d) => d.code)).toEqual(["W_FURN_CLEARANCE"]);
    expect(found[0]!.message).toContain('"chair" leaves 100 mm');
    expect(found[0]!.hints?.join(" ")).not.toContain("shrink");
  });

  it("checks every round stool in staggered rows", () => {
    const corners = Array.from({ length: 48 }, (_, i) => {
      const a = (i * Math.PI) / 24;
      return `(${Math.round(5000 * Math.cos(a)) / 10},${Math.round(5000 * Math.sin(a)) / 10})`;
    });
    // Each interior stool has six neighbours whose boxes overlap it, all more than a diameter away.
    const side = 16;
    const rows = Array.from({ length: side * side }, (_, i) => {
      const x = i % side;
      const y = Math.floor(i / side);
      return `place stool() as p${i} at (${x * 976 + y * 262},${x * 262 + y * 976})`;
    });
    const { ctx, skipped } = context(
      `component stool() { furniture stool polygon ${corners.join(" ")} }\n${rows.join("\n")}`,
      MAX_LINT_PLAN_STEPS,
    );
    expect(ctx.furniture).toHaveLength(side * side);
    expect(ctx.furniture[0]!.poly).toHaveLength(48);
    expect(furnitureOverlap.check(ctx)).toEqual([]);
    expect(skipped).toEqual([]);
  });
});
