/**
 * A `column` beside a WC, in the way of a walk and under a piece of furniture (card RM9.469). A door's
 * swing is in `test/column-door-swing.test.ts`, a fixture's front in `test/fixture-front-column.test.ts`.
 */

import { resolvePlan } from "../src/resolve-full.js";
import { describe, expect, it } from "vitest";
import { walkSolids } from "../src/analyze/column-parts.js";
import {
  compile,
  describe as describePlan,
  type ElementDef,
  finish,
  lint,
  lintWithCoverage,
  registerElement,
  repair,
} from "../src/index.js";
import type { RColumn, RDoor, RFurniture, ROpening, RRoom } from "../src/ir.js";
import { buildLintContext } from "../src/lint/context.js";
import { pasteSet } from "../src/lint/defining.js";
import { MAX_LINT_PLAN_STEPS } from "../src/lint/plan-steps.js";
import { DEFAULT_RULESET, LINT_RULES } from "../src/lint.js";
import { lintStoreys } from "../src/lint/storeys.js";

const WC = "W_WC_SIDE_CLEARANCE";
const PATH = "W_PATH_TOO_NARROW";
const OVERLAP = "W_FURNITURE_OVERLAP";
const plan = (body: string) => `plan "Columns" { units mm
  grid 1
  ${body}
}`;
const messages = (src: string, code: string) =>
  lint(src)
    .filter((d) => d.code === code)
    .map((d) => d.message);
const hints = (src: string, code: string) =>
  lint(src)
    .filter((d) => d.code === code)
    .flatMap((d) => d.hints ?? []);

const storey = (src: string) => {
  const { ir } = resolvePlan(src);
  const of = <T>(kind: string) => ir!.elements.filter((e) => e.kind === kind) as unknown as T[];
  return {
    walls: ir!.walls,
    rooms: of<RRoom>("room"),
    doors: of<RDoor>("door"),
    openings: of<ROpening>("opening"),
    columns: of<RColumn>("column"),
    furniture: of<RFurniture>("furniture"),
  };
};

describe("W_WC_SIDE_CLEARANCE and a column", () => {
  // The pan is x 2000..2400, its centreline 2200; the figure is read off a wall that is too near.
  const wc = (body: string) =>
    plan(`wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
    room id=r at (0,0) size 6000x4000 label "WC"
    furniture id=f wc at (2000,100) size 400x700
    ${body}`);
  const need = Number(/needs (\d+) mm/.exec(messages(wc("column at (2450,100) size 300x700"), WC)[0]!)![1]);

  it("is quiet at the figure and warns 1 mm nearer, on either side", () => {
    expect(messages(wc(`column at (${2200 + need},100) size 300x700`), WC)).toEqual([]);
    expect(messages(wc(`column at (${2200 + need - 1},100) size 300x700`), WC)).toEqual([
      `The WC in WC has its centreline ${need - 1} mm from a column beside it; a WC needs ${need} mm to each side (1 mm short).`,
    ]);
    expect(messages(wc(`column at (${2200 - need - 300},100) size 300x700`), WC)).toEqual([]);
    expect(messages(wc(`column at (${2200 - need - 299},100) size 300x700`), WC)).toHaveLength(1);
  });

  it("offers to slide the pan by the shortfall, which clears it, and not to move the column", () => {
    const src = wc(`column id=c at (${2200 + need - 60},100) size 300x700`);
    const [hint] = hints(src, WC);
    expect(hint).toContain('column "c"');
    expect(hint).toContain("slide it 60 mm");
    expect(hint).not.toContain("or move");
    expect(messages(src.replace("wc at (2000,100)", "wc at (1940,100)"), WC)).toEqual([]);
  });

  it("reads a turned pan, a mirrored one and another profile's figure", () => {
    // The pan's back is on the left wall, its centreline y 2200: the column stands below it on the page.
    const turned = (d: number) =>
      wc(`column at (100,${2200 + d}) size 700x300`).replace(
        "at (2000,100) size 400x700",
        "at (100,2000) size 700x400 rotate 270",
      );
    expect(messages(turned(need), WC)).toEqual([]);
    expect(messages(turned(need - 1), WC)).toHaveLength(1);
    const placed = (d: number, how: string) =>
      plan(`component bath() {
        wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
        room id=r at (0,0) size 6000x4000 label "WC"
        furniture id=f wc at (1000,100) size 400x700
        column at (${1200 + d},100) size 300x700
      }
      place bath() as b at (6000,0)${how}`);
    for (const how of ["", " mirror x", " rotate 90"]) {
      expect(messages(placed(need, how), WC)).toEqual([]);
      expect(messages(placed(need - 1, how), WC)).toHaveLength(1);
    }
    const us = (d: number) =>
      lint(wc(`column at (${2200 + d},100) size 300x700`), { profile: "us-residential-advisory" }).filter(
        (x) => x.code === WC,
      );
    expect(us(381)).toEqual([]);
    expect(us(380)).toHaveLength(1);
    expect(need).not.toBe(381);
  });

  it("holds the pan `furnish` places too", () => {
    const bath = (column: string) =>
      plan(`wall id=s exterior thickness 200 { (0,0) (2600,0) (2600,2400) (0,2400) close }
      room id=b at (0,0) size 2600x2400 label "Bathroom" uses bath
      door id=d at (1300,2400) width 800 wall s
      ${column}`);
    const src = bath("column id=c at (1500,100) size 200x500");
    const { source } = finish(src, { only: "furnish" });
    expect(source).toContain("furniture wc");
    // Where it puts the pan with no column there, the column would stand too near it.
    const blind = finish(bath(""), { only: "furnish" }).source;
    expect(messages(blind.replace(/\}\s*$/, "column id=c at (1500,100) size 200x500\n}"), WC).length).toBe(1);
    for (const code of [WC, OVERLAP]) expect(messages(source, code)).toEqual([]);
  });

  it("measures to a wall that stands before the column, and past a column in front of the pan", () => {
    const wall = "wall id=p partition thickness 100 { (2500,0) (2500,2000) }";
    const behind = messages(wc(`${wall}\ncolumn at (2560,100) size 300x700`), WC);
    expect(behind).toEqual(messages(wc(wall), WC));
    expect(messages(wc("column at (2450,1300) size 300x300"), WC)).toEqual([]);
  });

  it("keeps every warning of a storey with thousands of columns", () => {
    const many = wc(`column at (${2200 + need - 1},100) size 300x700
    for i in 0..2000 { column at (3000, 3000) size 300x300 }
    for i in 0..1000 { furniture wc at (300,3000) size 400x700 }`);
    const { diagnostics, coverage } = lintWithCoverage(many);
    expect(diagnostics.filter((d) => d.code === "E_STEP_LIMIT")).toEqual([]);
    expect(diagnostics.filter((d) => d.code === WC).length).toBeGreaterThan(0);
    expect(JSON.stringify(coverage)).not.toContain("front-budget");
  }, 30_000);

  it("is what `describe --facts clearances` reports", () => {
    const facts = describePlan(wc(`column id=c at (${2200 + need - 60},100) size 300x700`), { facts: ["clearances"] });
    expect(JSON.stringify(facts.clearances)).toContain(
      `{"centreline_mm":${need - 60},"by":{"kind":"column","id":"c"}}`,
    );
  });
});

describe("the walk and a column", () => {
  // A 1500 mm passage from the front room to the back one. `gap` is what a column leaves of it.
  const passage = (body: string) =>
    plan(`wall id=s exterior thickness 200 { (0,0) (3000,0) (3000,9000) (0,9000) close }
    room id=a at (0,0) size 3000x9000 label "Hall" uses hall
    room id=b at (3000,0) size 3000x3000 label "Study" uses office
    wall id=t exterior thickness 200 { (3000,0) (6000,0) (6000,3000) (3000,3000) }
    door id=front at (1500,9000) width 1000 wall s
    door id=in at (3000,1500) width 900 wall s
    ${body}`);

  it("goes round a column that leaves room and reports a row that leaves too little", () => {
    expect(messages(passage(""), PATH)).toEqual([]);
    expect(messages(passage("column at (1350,5000) size 300x300"), PATH)).toEqual([]);
    const row = "column at (100,5000) size 1150x300\ncolumn at (1750,5000) size 1150x300";
    expect(messages(passage(row), PATH).join()).toMatch(/squeezes to \d+ mm and stops there/);
    expect(describePlan(passage(row)).circulation!.blocked).toHaveLength(1);
  });

  it("says columns when there is no furniture, and offers no move for one", () => {
    const shut = passage("column at (100,5000) size 2800x300");
    expect(messages(shut, PATH).join()).toContain("is blocked: columns and their clearances leave no gap at all");
    expect(hints(shut, PATH).join()).toContain(
      "Lead the route clear of the columns so 700 mm of clear width survives.",
    );
    // RM9.553: every door on the way is wide enough, so widening one is not the remedy.
    expect(hints(shut, PATH).join()).not.toContain("Widen");
    expect(hints(shut, PATH).join()).not.toContain("furniture");
    const both = `${shut.slice(0, -1)} furniture sofa at (200,300) size 900x900 }`;
    expect(messages(both, PATH).join()).toContain("furniture or columns, with their clearances, leave no gap at all");
  });

  it("measures a column as it measures a piece of furniture of its size", () => {
    const at = "at (1000,5000) size 1150x300";
    const walk = (body: string) => describePlan(passage(body)).circulation;
    expect(walk(`column ${at}`)).toEqual(walk(`furniture cabinet ${at}`));
    expect(walk(`column ${at}`)).not.toEqual(walk(""));
  });

  it("is not narrowed by columns inside the walls, where the walls do not narrow it", () => {
    const flush =
      "column at (-100,5000) size 200x400\ncolumn at (2900,1950) size 200x300\ncolumn at (2900,750) size 200x300";
    expect(describePlan(passage(flush)).circulation).toEqual(describePlan(passage("")).circulation);
  });

  it("reads each storey's own columns", () => {
    const storeyOf = (n: number, body: string) => `level ${n} {
      wall id=s${n} exterior thickness 200 { (0,0) (3000,0) (3000,9000) (0,9000) close }
      room id=a${n} at (0,0) size 3000x9000 label "Hall" uses hall
      ${n === 0 ? "door id=front at (1500,9000) width 1000 wall s0" : ""}
      stair id=st at (100,5000) size 1000x3500 dir up
      ${body} }`;
    const both = (up: string, down: string) => describePlan(plan(`${storeyOf(0, down)}\n${storeyOf(1, up)}`)).levels!;
    const col = "column at (1200,4200) size 700x700"; // over the room's centre, where its walk ends
    const none = both("", "");
    const over = both(col, "");
    expect(over[0]!.circulation).toEqual(none[0]!.circulation);
    expect(over[1]!.circulation).not.toEqual(none[1]!.circulation);
    const under = both("", col);
    expect(under[0]!.circulation).not.toEqual(none[0]!.circulation);
    expect(under[1]!.circulation).toEqual(none[1]!.circulation);
  });

  it("sees a suggested piece that narrows the walk past a column", () => {
    // Between the wall faces 1800 mm; the column leaves 1100 at the left, a piece 600 deep there 500.
    const hall = (column: string) => {
      const src = plan(`wall id=s exterior thickness 200 { (0,0) (2000,0) (2000,8000) (0,8000) close }
      room id=k at (0,0) size 2000x8000 label "Hall"
      wall id=t exterior thickness 200 { (0,0) (0,-3000) (2000,-3000) (2000,0) }
      room id=e at (0,-3000) size 2000x3000 label "Study" uses office
      door id=front at (1000,8000) width 900 wall s
      door id=in at (1000,0) width 900 wall s
      ${column}`);
      const ctx = buildLintContext(resolvePlan(src).ir!, DEFAULT_RULESET, LINT_RULES);
      const room = ctx.rooms.find((r) => r.id === "k")!;
      return pasteSet(ctx, room, [{ category: "wardrobe", required: true, place: "wall" }]);
    };
    expect(hall("")).toHaveProperty("stmts", ["furniture wardrobe in k anchor left flush size 600x1800"]);
    expect(hall("column at (1200,3000) size 400x400")).toHaveProperty("failure", "squeeze");
  });

  it("draws the overlay on the same floor", () => {
    const svg = (body: string) =>
      compile(passage(body), { overlays: ["circulation"] }).svg!.length - compile(passage(body)).svg!.length;
    expect(svg("column at (100,5000) size 2800x300")).toBeLessThan(svg(""));
  });

  it("hands back the furniture list itself when no column stands on the floor", () => {
    const s = storey(passage("furniture chair at (500,500) size 500x500\ncolumn at (-100,5000) size 200x400"));
    expect(walkSolids(s.furniture, s.columns, s).solids).toBe(s.furniture);
    expect(walkSolids(s.furniture, [], s).solids).toBe(s.furniture);
  });
});

describe("a piece drawn into a column", () => {
  const room = (body: string) =>
    plan(`wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
    room id=r at (0,0) size 6000x4000 label "Office"
    column id=c at (2000,1000) size 400x400\n${body}`);

  it("is quiet at contact and warns 1 mm in, on each side", () => {
    for (const [x, y, dx, dy] of [
      [1200, 1000, 1, 0],
      [2400, 1000, -1, 0],
      [2000, 200, 0, 1],
      [2000, 1400, 0, -1],
    ] as const) {
      const at = (k: number) => room(`furniture desk at (${x + dx * k},${y + dy * k}) size 800x800`);
      expect(messages(at(0), OVERLAP)).toEqual([]);
      expect(messages(at(1), OVERLAP)).toHaveLength(1);
    }
  });

  it("says by how much, and the move it names clears it", () => {
    const src = room("furniture desk at (1250,1000) size 800x800");
    expect(messages(src, OVERLAP)).toEqual(['Furniture "desk" overlaps a column by 50x400 mm.']);
    expect(hints(src, OVERLAP)).toEqual([
      'Move it 50 mm left off column "c", or make it smaller: whether a column can move is not in the plan.',
    ]);
    expect(messages(src.replace("(1250,1000)", "(1200,1000)"), OVERLAP)).toEqual([]);
  });

  it("names a move that clears a column standing inside the piece", () => {
    const src = room("furniture table at (1500,900) size 1600x900");
    expect(hints(src, OVERLAP)[0]).toContain("Move it 500 mm down the page off");
    expect(messages(src.replace("(1500,900)", "(1500,1400)"), OVERLAP)).toEqual([]);
  });

  it("lets a rug lie round a column and nothing else, whatever height it hangs at", () => {
    expect(messages(room("furniture rug at (1500,500) size 2000x1400"), OVERLAP)).toEqual([]);
    expect(messages(room("furniture wall_cabinet at (1900,900) size 800x400"), OVERLAP)).toHaveLength(1);
  });

  it("names no distance to a place that is not clear", () => {
    // 450 mm left would put the desk through the wall; right of the column the floor is free.
    const wall = room("furniture desk at (150,2000) size 800x800").replace(
      "at (2000,1000) size 400x400",
      "at (500,2000) size 400x800",
    );
    expect(hints(wall, OVERLAP)[0]).toContain("Move it 750 mm right off");
    expect(messages(wall.replace("(150,2000)", "(900,2000)"), OVERLAP)).toEqual([]);
    // Left of one column is onto the other; the way up clears both.
    const two = room("column id=e at (5000,1000) size 200x800\nfurniture desk at (2300,1000) size 2800x800");
    expect(hints(two, OVERLAP).every((h) => h.startsWith("Move it 800 mm up the page off"))).toBe(true);
    expect(messages(two.replace("(2300,1000)", "(2300,200)"), OVERLAP)).toEqual([]);
    // Nowhere to go: no number at all.
    const full = room("furniture table at (100,100) size 5800x3800");
    expect(hints(full, OVERLAP)).toEqual([
      'Move it clear of column "c", or make it smaller: whether a column can move is not in the plan.',
    ]);
    // A basin keeps its back on the wall: down the page is shorter than along it, and leaves the wall.
    const basin = room("furniture basin at (4050,100) size 600x450\ncolumn id=e at (4200,100) size 300x250");
    expect(hints(basin, OVERLAP)[0]).toMatch(/^Move it \d+ mm (left|right) off/);
  });

  it("reads the part of a column that stands clear of the walls, in a suggested position too", () => {
    const side = (y: number) =>
      room(`column id=w at (4000,-100) size 200x${y + 100}\nfurniture sideboard at (3500,90) size 1200x400`);
    expect(messages(side(100), OVERLAP)).toEqual([]); // inside the wall
    expect(messages(side(101), OVERLAP)).toEqual([]); // flush with it
    // It says how far into that part, not into the whole column.
    expect(messages(side(102), OVERLAP)).toEqual(['Furniture "sideboard" overlaps a column by 200x1 mm.']);
    // One warning for a column a partition cuts in two.
    const cut = room(`wall id=p partition thickness 100 { (4000,1500) (4000,4000) }
      column id=w at (3800,2000) size 400x400\nfurniture table at (3700,1900) size 600x600`);
    expect(messages(cut, OVERLAP)).toHaveLength(1);
  });

  it("sends no piece off its back wall, nor onto a void, a shaft or a stair", () => {
    const store = (body: string) =>
      plan(`wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
      room id=r at (0,0) size 6000x4000 label "Store" uses storage
      door id=d at (5000,4000) width 900 wall s
      ${body}`);
    const desk = "column id=c at (2250,1000) size 400x400\nfurniture desk at (1500,1000) size 800x800";
    for (const [body, move, from, to] of [
      // 300 mm right is as short, and leaves the wall behind the washer for the one beside it.
      [
        "column id=c at (100,100) size 300x300\nfurniture washer at (100,100) size 600x600 rotate 270",
        "300 mm down the page",
        "washer at (100,100)",
        "washer at (100,400)",
      ],
      [
        "column id=c at (2400,100) size 400x400\nfurniture tv at (2000,100) size 1200x80",
        "800 mm left",
        "tv at (2000,100)",
        "tv at (1200,100)",
      ],
      // 50 mm left would do, over the hole.
      ...["void id=v at (200,1000) size 1300x1600", "elevator id=v at (100,1000) size 1400x1600"].map(
        (hole) => [`${hole}\n${desk}`, "400 mm down the page", "desk at (1500,1000)", "desk at (1500,1400)"] as const,
      ),
      [
        `stair id=v at (300,600) size 1200x3000 dir up\n${desk}`,
        "400 mm down the page",
        "desk at (1500,1000)",
        "desk at (1500,1400)",
      ],
    ] as const) {
      const src = store(body);
      expect(hints(src, OVERLAP)[0]).toContain(`Move it ${move} off column "c"`);
      const codes = (s: string) => lint(s).map((d) => d.code);
      // The warning goes and none comes.
      expect(codes(src.replace(from, to))).toEqual(codes(src).filter((c) => c !== OVERLAP));
    }
  });

  it("says once that a basin stands in a column", () => {
    const basin = room("furniture basin at (4000,100) size 600x450\ncolumn id=e at (4200,300) size 200x400");
    expect(messages(basin, OVERLAP)).toHaveLength(1);
    expect(messages(basin, "W_FURN_CLEARANCE")).toEqual([]);
    const before = basin.replace("(4200,300)", "(4200,600)");
    expect(messages(before, OVERLAP)).toEqual([]);
    expect(messages(before, "W_FURN_CLEARANCE")).toHaveLength(1);
  });

  it("is never made by repair", () => {
    // The sofa overlaps the desk; the short way off it leads into the column.
    const src = room("furniture desk at (500,1000) size 800x400\nfurniture sofa at (1200,1000) size 790x400");
    const after = repair(src);
    expect(messages(after.source, OVERLAP).filter((m) => m.includes("column"))).toEqual([]);
  });
});

describe("what is not read is said", () => {
  const round = registerElement({
    kind: "column",
    keyword: "column",
    idPrefix: () => "column",
    parse(ctx: any) {
      const kw = ctx.eatKeyword("column");
      ctx.eatKeyword("at");
      return { kind: "column", id: "", at: ctx.parsePoint(), line: kw.line };
    },
    resolve: (n: any, ctx: any) => ({ kind: "column", id: ctx.id, at: ctx.evalPt(n.at), r: 200 }),
    bounds: (e: any) => [e.at],
    render: () => [],
  } as unknown as ElementDef);

  it("files `unsized-column` for each of the three checks", () => {
    const opts = { plugins: [round] };
    const src = (body: string) =>
      plan(`wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
      room id=r at (0,0) size 6000x4000 label "Room"
      ${body}
      column at (2200,300)`);
    const of = (body: string, family: string) =>
      JSON.stringify(lintWithCoverage(src(body), opts).coverage!.families.find((f) => f.family === family));
    expect(of("furniture sofa at (2000,100) size 1000x800", "furniture")).toContain("unsized-column");
    expect(of("", "furniture")).not.toContain("unsized-column");
    expect(of("door at (3000,4000) width 900 wall s", "circulation")).toContain("unsized-column");
    const pan = src("furniture wc at (2000,100) size 400x700");
    const filed = new Set<string>();
    const ctx = buildLintContext(resolvePlan(pan, opts).ir!, DEFAULT_RULESET, LINT_RULES, undefined, (r) =>
      filed.add(r),
    );
    const found = LINT_RULES.find((r) => r.codes.includes(WC))!.check(ctx);
    expect([...filed]).toContain("unsized-column");
    expect(found.filter((d) => d.code === WC)).toEqual([]);
  });

  // Columns that each cover the whole storey: the grid cells under them are what runs out.
  const huge = (n: number, count: number) => `level ${n} {
    wall id=s${n} exterior thickness 200 { (0,0) (30000,0) (30000,20000) (0,20000) close }
    room id=r${n} at (0,0) size 30000x20000 label "Hall" uses hall
    door at (15000,20000) width 1000 wall s${n}
    for i in 0..${count} { column at (500,500) size 29000x19000 } }`;

  it("gives `circulation.columns_omitted`, only when the columns went unread", () => {
    const walk = (count: number) => describePlan(plan(huge(0, count))).circulation as { columns_omitted?: string };
    expect(walk(4900).columns_omitted).toBe("budget");
    expect(walk(1)).not.toHaveProperty("columns_omitted");
  }, 30_000);

  it("files `column-budget`, or `plan-budget` for the plan's total, for the walk and for a piece", () => {
    const src = (count: number) =>
      plan(
        `${huge(0, count)}\nlevel 1 { room at (0,0) size 3000x3000\nfurniture desk at (100,100) size 1200x600 }`,
      ).replace("for i in", "furniture desk at (1000,1000) size 1200x600\nfor i in");
    const run = (rule: string, count: number, left: number) => {
      const { ir, levels } = resolvePlan(src(count));
      const read = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm).find((r) => r.level === 0)!;
      read.building!.planSteps!.left = left;
      const filed = new Set<string>();
      const ctx = buildLintContext(read.ir, DEFAULT_RULESET, LINT_RULES, read.building, (r) => filed.add(r));
      LINT_RULES.find((r) => r.name === rule)!.check(ctx);
      return [...filed];
    };
    expect(run("path-too-narrow", 4900, MAX_LINT_PLAN_STEPS)).toEqual(["column-budget"]);
    expect(run("path-too-narrow", 500, 0)).toEqual(["plan-budget"]);
    expect(run("path-too-narrow", 1, MAX_LINT_PLAN_STEPS)).toEqual([]);
    expect(run("furniture-overlap", 500, 0)).toContain("plan-budget");
    expect(run("furniture-overlap", 1, MAX_LINT_PLAN_STEPS)).toEqual([]);
  }, 30_000);
});
