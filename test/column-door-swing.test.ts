/**
 * A `column` and a door's swing (card RM9.469). RM9.377 (`test/fixture-front-column.test.ts`) read columns in front of a fixture.
 */

import { resolvePlan } from "../src/resolve-full.js";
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
import { buildLintContext } from "../src/lint/context.js";
import { MAX_LINT_PLAN_STEPS } from "../src/lint/plan-steps.js";
import { LINT_RULES } from "../src/lint/rules/index.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";
import { lintStoreys } from "../src/lint/storeys.js";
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
    // A 1200 mm leaf that meets the column whichever jamb it hangs on, and clears it once narrower.
    const wide = door("column id=c at (1350,1000) size 200x200").replace("width 900", "width 1200");
    const narrow = /Narrow the door to (\d+) mm/.exec(hints(wide, SWING).join("\n"));
    expect(narrow).not.toBeNull();
    const width = Number(narrow![1]);
    expect(messages(wide.replace("width 1200", `width ${width}`), SWING)).toEqual([]);
    expect(messages(wide.replace("width 1200", `width ${width + 1}`), SWING)).toHaveLength(1);
  });

  it("offers no slid door whose new doorway a column stands in", () => {
    // Without the column the door slides to `at 1950`: its doorway is then x 1500 to 2400.
    const at = (column: string) =>
      lint(
        plan(`wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
        room id=r at (0,0) size 6000x4000
        door id=d on s at 2450 width 900 hinge left swing in
        ${column}
        furniture cabinet at (2400,200) size 1400x500`),
      )
        .filter((d) => d.code === "W_DOORWAY_BLOCKED")
        .flatMap((d) => d.fixes ?? [])
        .flatMap((f) => f.edits.map((e) => e.newText));
    expect(at("")).toEqual(["at 1950"]);
    expect(at("column at (1700,-100) size 200x200")).toEqual([]); // buried in the wall today
    expect(at("column at (1300,-100) size 200x200")).toEqual(["at 1950"]); // flush with the new jamb
    expect(at("column at (1301,-100) size 200x200")).toEqual([]);
    expect(at("column at (1600,500) size 200x200")).toEqual([]); // in the way of the moved leaf
    expect(at("column at (5000,2000) size 200x200")).toEqual(["at 1950"]);
  });

  it("sees a column in the doorway when the wall has a vertex beside the jamb", () => {
    const at = (points: string, column = "") =>
      messages(
        plan(`wall id=s exterior thickness 200 { ${points} (6000,0) (6000,4000) (0,4000) close }
        room id=r at (0,0) size 6000x4000
        door id=d on s at 2100 width 900 hinge left swing in
        ${column}`),
        SWING,
      );
    const post = "column at (1700,-100) size 200x200";
    const straight = at("(0,0)", post);
    expect(straight).toHaveLength(1);
    expect(at("(0,0) (2000,0)", post)).toEqual(straight);
    expect(at("(0,0) (2000,0)")).toEqual([]);
    expect(at("(0,0) (2000,0)", "column at (1450,-100) size 200x200")).toEqual([]); // flush with the jamb
  });

  it("names a piece and a column in one message, and keeps the hint for the piece", () => {
    const src = door("column id=c at (1000,700) size 150x150\nfurniture armchair at (1500,500) size 300x300");
    const [said, ...rest] = messages(src, SWING);
    expect(rest).toEqual([]);
    expect(said).toMatch(/but "armchair" is \d+ mm .* and a column is 700 mm \(200 mm short\)\.$/);
    expect(hints(src, SWING).join("\n")).toContain("or the obstruction");
  });

  it("reads both leaves of a double door, with one warning and no other jamb offered", () => {
    const double = (x: number) => door(`column at (${x},500) size 100x100`).replace("door id=d", "door double id=d");
    const wide = (x: number) => double(x).replace("width 900", "width 1600").replace("hinge left ", "");
    for (const x of [700, 2100]) {
      expect(messages(wide(x), SWING), String(x)).toHaveLength(1);
      expect(hints(wide(x), SWING).join("\n")).not.toContain("other jamb");
    }
    expect(messages(wide(1400), SWING)).toEqual([]); // between the two leaves' arcs
  });

  it("compares a door on a stair landing with a column too", () => {
    const at = (column: string) =>
      messages(
        plan(`height 2350
        wall id=n exterior thickness 300 { (3850,150) (11000,150) }
        wall id=o exterior thickness 300 { (11000,0) (11000,8000) }
        wall id=s exterior thickness 300 { (11150,8000) (3850,8000) }
        wall id=w exterior thickness 300 { (4000,8000) (4000,0) }
        room id=hall at (4150,300) size 6700x7550
        stair id=st dir up width 1000 {
          flight at (8300,2000) size 1000x1300
          landing at (8300,300) size 2260x1700
          flight at (9560,2000) size 1000x1560
        }
        door id=front at (9430,150) width 1010 wall n on st.landing
        ${column}`),
        SWING,
      );
    expect(at("furniture shelf at (9300,500) size 300x300")).toEqual([]); // the landing is above the floor
    expect(at("")).toEqual([]);
    expect(at("column at (9300,500) size 300x300")).toHaveLength(1);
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
    const doors = (c: typeof coverage) => JSON.stringify(c!.families.find((f) => f.family === "doors"));
    expect(doors(coverage)).toContain("unsized-column");
    const leafless = src.replace("door id=d at", "opening id=d at");
    // A cased opening has no leaf, but its approach reads columns too (RM9.491).
    expect(doors(lintWithCoverage(leafless, opts).coverage)).toContain("unsized-column");
    expect(diagnostics.filter((d) => [SWING].includes(d.code ?? ""))).toEqual([]);
    expect(() => describePlan(src, opts)).not.toThrow();
  });

  it("files `column-budget` or `plan-budget` once the counts are spent, and keeps what it found", () => {
    // 40 leaves over 500 columns that stand in one place: every remedy reads them all.
    const src = plan(`level 1 { room at (0,0) size 3000x3000 }
    level 0 { wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
    for i in 0..40 { door at (1450,0) width 900 wall s }
    for i in 0..500 { column at (1300,400) size 300x300 } }`);
    const { ir, levels } = resolvePlan(src);
    const rule = LINT_RULES.find((r) => r.name === "swing-obstructed")!;
    const run = (left: number) => {
      const storeyRead = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm).find((r) =>
        r.ir.elements.some((e) => e.kind === "column"),
      );
      storeyRead!.building!.planSteps!.left = left;
      const filed = new Set<string>();
      const ctx = buildLintContext(storeyRead!.ir, DEFAULT_RULESET, [], storeyRead!.building, (r) => filed.add(r));
      return { found: rule.check(ctx).length, filed: [...filed] };
    };
    const whole = run(MAX_LINT_PLAN_STEPS);
    expect(whole.filed).toEqual(["column-budget"]);
    expect(whole.found).toBeGreaterThan(0);
    const part = run(1_000_000);
    expect(part.filed).toEqual(["plan-budget"]);
    expect(part.found).toBeGreaterThan(0);
    expect(run(0).filed).toEqual(["plan-budget"]);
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
