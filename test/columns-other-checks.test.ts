/**
 * A `column` in two checks that did not read one (card RM9.469): a door's swing and a WC's sides. RM9.377 (`test/fixture-front-column.test.ts`) read columns in front of a fixture.
 */

import { describe, expect, it } from "vitest";
import { columnParts } from "../src/analyze/column-parts.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import {
  describe as describePlan,
  lint,
  lintWithCoverage,
  registerElement,
  type ElementDef,
  type LintRuleset,
} from "../src/index.js";
import { resolvePlan } from "../src/analyze.js";
import type { RColumn, RDoor, ROpening } from "../src/ir.js";

const plan = (body: string) => `plan "Columns" { units mm
  grid 1
  ${body}
}`;
const messages = (src: string, code: string, rules?: Partial<LintRuleset>) =>
  lint(src, { ruleset: rules })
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
    doors: of<RDoor>("door"),
    openings: of<ROpening>("opening"),
    columns: of<RColumn>("column"),
  };
};
const partsOf = (src: string) => {
  const s = storey(src);
  return columnParts(s.columns, s.walls, [...s.doors, ...s.openings], () => true)!.map((p) => p.rect);
};

const SWING = "W_SWING_OBSTRUCTED";
const WC = "W_WC_SIDE_CLEARANCE";

describe("where a column stands, less the walls", () => {
  const shell = (body: string) =>
    plan(`wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
    room id=r at (0,0) size 6000x4000\n${body}`);

  it("leaves nothing of a column inside a wall, at a corner or along it", () => {
    expect(partsOf(shell("column at (-100,-100) size 200x200\ncolumn at (3000,-100) size 400x200"))).toEqual([]);
  });

  it("leaves the part that stands out of the wall, on each side", () => {
    expect(partsOf(shell("column at (3000,-100) size 400x500"))).toEqual([{ x: 3000, y: 101, w: 400, h: 299 }]);
    expect(partsOf(shell("column at (3000,-200) size 400x400"))).toEqual([
      { x: 3000, y: -200, w: 400, h: 99 },
      { x: 3000, y: 101, w: 400, h: 99 },
    ]);
  });

  it("keeps a column in a doorway, and one clear of the walls whole", () => {
    expect(partsOf(shell("door id=d at (3000,0) width 900 wall s\ncolumn at (2900,-100) size 200x200"))).toEqual([
      { x: 2900, y: -100, w: 200, h: 200 },
    ]);
    expect(partsOf(shell("column at (3000,1000) size 300x300"))).toEqual([{ x: 3000, y: 1000, w: 300, h: 300 }]);
  });
});

describe("W_SWING_OBSTRUCTED and a column", () => {
  // The hinge is at (1000,0) or (1900,0); the leaf sweeps 900 mm down into the room.
  const door = (body: string, clause = "") =>
    plan(`wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
    room id=r at (0,0) size 6000x4000 label "Studio"
    door id=d at (1450,0) width 900 wall s hinge left swing in ${clause}
    ${body}`);

  it("is quiet when the leaf only touches the column and warns 1 mm in", () => {
    expect(messages(door("column id=c at (1300,900) size 300x300"), SWING)).toEqual([]); // past the arc
    const flush = (d: number) => door(`column id=c at (${700 + d},101) size 300x300`);
    const tip = (y: number) => door(`column id=c at (900,${y}) size 300x300`);
    const beside = messages(flush(0), SWING).length + messages(flush(1), SWING).length;
    expect(beside).toBe(1); // whichever jamb the hinge is on, only the 1 mm one warns
    expect(messages(tip(900), SWING)).toEqual([]);
    expect(messages(tip(899), SWING)).toHaveLength(1);
  });

  it("names the column, what the leaf needs and has, and never offers to move the column", () => {
    const src = door("column id=c at (1000,500) size 300x300");
    expect(messages(src, SWING)).toEqual([
      "Door swing is obstructed — the swing needs 900 mm of clear radius but a column is 500 mm from the hinge (400 mm short).",
    ]);
    const said = hints(src, SWING).join("\n");
    expect(said).toContain("The leaf meets column `c`: whether a column can move is not in the plan.");
    expect(said).not.toContain("repair");
    expect(said).not.toContain("the obstruction");
  });

  it("is not raised by a column built into the wall at the jamb, under a profile's clearance either", () => {
    for (const at of ["(700,-100) size 300x200", "(1900,-100) size 300x200"]) {
      expect(messages(door(`column at ${at}`), SWING)).toEqual([]);
      expect(messages(door(`column at ${at}`), SWING, { swingClearanceMm: 150 })).toEqual([]);
    }
  });

  it("proves the hinge flip and the narrower leaf against the column too", () => {
    // Clear of the column only when hung on the other jamb.
    const one = lint(door("column id=c at (1000,700) size 150x150")).find((d) => d.code === SWING)!;
    expect(one.hints!.join("\n")).toContain("(this clears it)");
    const both = lint(door("column id=c at (1000,700) size 150x150\ncolumn id=e at (1750,700) size 150x150")).find(
      (d) => d.code === SWING,
    )!;
    expect(both.hints!.join("\n")).not.toContain("(this clears it)");
    expect(both.fixes ?? []).toEqual([]);
    const quoted = /Narrow the door to (\d+) mm/.exec(both.hints!.join("\n"));
    if (quoted) {
      const src = door("column id=c at (1000,700) size 150x150\ncolumn id=e at (1750,700) size 150x150");
      expect(messages(src.replace("width 900", `width ${quoted[1]}`), SWING)).toEqual([]);
    }
  });

  it("reads the same when the plan is turned and mirrored", () => {
    const body = `component unit() {
      wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
      room id=r at (0,0) size 6000x4000 label "Studio"
      door id=d at (1450,0) width 900 wall s hinge left swing in
      column id=c at (1000,500) size 300x300
    }`;
    const placed = (how: string) => messages(plan(`${body}\nplace unit() as u at (0,0) ${how}`), SWING);
    const same = placed("");
    expect(same).toHaveLength(1);
    for (const how of ["rotate 90", "rotate 180", "rotate 270", "mirror x", "mirror y"])
      expect(placed(how), how).toEqual(same);
  });

  it("takes nothing off a column for an oblique wall, and reads a wall ring left open", () => {
    const open = (wall: string) =>
      plan(`wall id=s exterior thickness 200 { ${wall} }
      room id=r at (0,0) size 6000x4000 label "Studio"
      door id=d at (1450,0) width 900 wall s hinge left swing in`);
    const src = open("(0,0) (6000,0)");
    const post = (y: number) => src.replace(/\n}$/, () => `\n column id=c at (900,${y}) size 300x300 }`);
    expect(messages(post(900), SWING)).toEqual([]);
    expect(messages(post(899), SWING)).toHaveLength(1);
    const slanted = `wall id=t partition thickness 100 { (4000,1000) (5000,2000) }`;
    expect(partsOf(plan(`${slanted}\ncolumn at (4400,1400) size 200x200`))).toEqual([
      { x: 4400, y: 1400, w: 200, h: 200 },
    ]);
  });

  it("reads a column on the door's own storey only", () => {
    const two = (lower: string, upper: string) =>
      plan(`level 0 { wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
      room id=r at (0,0) size 6000x4000\n door id=d at (1450,0) width 900 wall s\n${lower} }
      level 1 { wall id=t exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
      room id=q at (0,0) size 6000x4000\n${upper} }`);
    const col = "column at (1300,400) size 300x300";
    expect(messages(two(col, ""), SWING)).toHaveLength(1);
    expect(messages(two("", col), SWING)).toEqual([]);
  });
});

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

describe("what is not read is said", () => {
  it("files `unsized-column` for a plugin's column with no size, and does not throw", () => {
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
    const opts = { plugins: [round] };
    const src = plan(`wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
    room id=r at (0,0) size 6000x4000 label "WC"
    door id=d at (1450,0) width 900 wall s
    furniture wc at (4000,100) size 400x700
    column at (1400,500)`);
    const { diagnostics, coverage } = lintWithCoverage(src, opts);
    for (const family of ["doors", "furniture"])
      expect(JSON.stringify(coverage!.families.find((f) => f.family === family)), family).toContain("unsized-column");
    expect(diagnostics.filter((d) => [SWING, WC].includes(d.code ?? ""))).toEqual([]);
    expect(() => describePlan(src, opts)).not.toThrow();
  });

  it("reads no column once the allowance is short, and builds nothing first", () => {
    const s = storey(
      plan(`wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
      room id=r at (0,0) size 6000x4000\ncolumn at (3000,2000) size 300x300`),
    );
    let spent = 0;
    const cap = (most: number) => (n: number) => {
      if (spent + n > most) return false;
      spent += n;
      return true;
    };
    const read = (most: number) => columnParts(s.columns, s.walls, [...s.doors, ...s.openings], cap(most));
    expect(read(MAX_EVAL_STEPS)).toHaveLength(1);
    const all = spent;
    for (let most = 0; most < all; most++) {
      spent = 0;
      expect(read(most)).toBeNull();
    }
  });
});
