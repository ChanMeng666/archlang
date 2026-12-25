/**
 * A column, or a wall, in front of a fixture (cards RM9.377 and RM9.470 (1)): `W_FURN_CLEARANCE`,
 * `W_FURN_CLEAR_FRONT|SIDES`, `describe().furniture[].clear` and the suggested positions read a `column`
 * as an obstacle, and an appliance behind a partition blocks nothing.
 */

import { resolvePlan } from "../src/resolve-full.js";
import { describe, expect, it } from "vitest";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import { clearWorldOf, measureClear } from "../src/furniture-relation.js";
import type { RFurniture } from "../src/ir.js";
import { compile, describe as describePlan, finish, lint, lintWithCoverage, type ElementDef } from "../src/index.js";
import { furnitureSummaries } from "../src/describe/furniture.js";
import { buildLintContext, type LintRule } from "../src/lint/context.js";
import {
  MAX_SCREEN_WALLS,
  blocksFrontAt,
  frontBlockers,
  pasteFixture,
  placementClear,
} from "../src/lint/fixture-paste.js";
import { MAX_LINT_PLAN_STEPS } from "../src/lint/plan-steps.js";
import { storeyAllowance } from "../src/lint/storey-allowance.js";
import { LINT_RULES } from "../src/lint/rules/index.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";
import { lintStoreys } from "../src/lint/storeys.js";
import { registerElement } from "../src/registry-register.js";

const plan = (body: string) => `plan "Front" { units mm
  grid 1
  ${body}
}`;
/** The design's room: 6000 × 5000, the fixture's back on the top wall. */
const room = (body: string) =>
  plan(`wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,5000) (0,5000) close }
  room id=r at (0,0) size 6000x5000 label "Studio"
  ${body}`);

// The sink's face is x 2000..2800 at y 700 (550 mm wanted); the WC's x 2000..2400 at y 800 (450 mm).
const sink = "furniture id=f kitchen_sink at (2000,100) size 800x600";
const wc = "furniture id=f wc at (2000,100) size 400x700";
const sinkCol = (gap: number, x = 2250, w = 300, id = "c") => `column id=${id} at (${x},${700 + gap}) size ${w}x300`;
const wcCol = (gap: number, x = 2050, w = 300) => `column id=c at (${x},${800 + gap}) size ${w}x300`;

const FRONT = ["W_FURN_CLEARANCE", "W_FURN_CLEAR_FRONT", "W_FURN_CLEAR_SIDES"];
const front = (src: string, ruleset = {}) => {
  expect(
    compile(src).diagnostics.filter((d) => d.severity === "error"),
    src,
  ).toEqual([]);
  return lint(src, { ruleset }).filter((d) => FRONT.includes(d.code ?? ""));
};
const measured = (src: string, id = "f") => describePlan(src).furniture.find((f) => f.id === id)!.clear;
const clearance = (name: string, need: number, left: number, by = "a column") => ({
  code: "W_FURN_CLEARANCE",
  message: `Fixture "${name}" needs ${need} mm of clear space in front but ${by} leaves ${left} mm (${need - left} mm short).`,
});

describe("a column in front of a fixture (design § 1, row by row)", () => {
  it("no `clear` written: warns below a body's depth, across the middle", () => {
    expect(front(room(`${sink}\n${sinkCol(300)}`))).toMatchObject([clearance("kitchen_sink", 550, 300)]);
    expect(front(room(`${wc}\n${wcCol(250)}`))).toMatchObject([clearance("wc", 450, 250)]);
    expect(front(room(`${sink}\n${sinkCol(549)}`))).toEqual([]);
    expect(front(room(`${sink}\n${sinkCol(329)}`))).toMatchObject([clearance("kitchen_sink", 550, 329)]);
    expect(front(room(`${sink}\n${sinkCol(330)}`))).toEqual([]);
    expect(front(room(`${sink}\n${sinkCol(0)}`))).toMatchObject([clearance("kitchen_sink", 550, 0)]);
    // Off to one side: half the sink's front is free.
    expect(front(room(`${sink}\n${sinkCol(200, 2000, 200)}`))).toEqual([]);
    // An edge on the pan's centreline (x 2200), then 1 mm short of it.
    expect(front(room(`${wc}\n${wcCol(250, 1900)}`))).toHaveLength(1);
    expect(front(room(`${wc}\n${wcCol(250, 1899)}`))).toEqual([]);
  });

  it("`clear front` written: lint and describe() read the same depth, to the millimetre", () => {
    const rows: [string, number, number][] = [
      [`${sink} clear front 550\n${sinkCol(300)}`, 550, 300],
      [`${wc} clear front 450\n${wcCol(250)}`, 450, 250],
      [`${sink} clear front 550\n${sinkCol(549)}`, 550, 549],
      [`${sink} clear front 550\n${sinkCol(550)}`, 550, 550], // touches the far edge
      [`${sink} clear front 550\n${sinkCol(200, 1700)}`, 550, 550], // touches the side
      [`${sink} clear front 550\n${sinkCol(200, 1701)}`, 550, 200], // 1 mm over the side
      [`${sink} clear front 550\n${sinkCol(300)}\n${sinkCol(200, 2300, 100, "d")}`, 550, 200],
      [`${sink} clear front 550\n${sinkCol(200, 2300, 100, "d")}\n${sinkCol(300)}`, 550, 200],
    ];
    for (const [body, declared, left] of rows) {
      const src = room(body);
      expect(measured(src)?.front, body).toEqual({ declared, measured: left });
      const short = declared - left;
      expect(front(src), body).toMatchObject(
        short === 0
          ? []
          : [
              {
                code: "W_FURN_CLEAR_FRONT",
                message: expect.stringContaining(`but a column leaves ${left} mm (${short} mm short)`),
              },
            ],
      );
    }
  });

  it("a shallower `clear front` replaces nothing, as with a piece", () => {
    const src = room(`${sink} clear front 100\n${sinkCol(300)}`);
    expect(measured(src)?.front).toEqual({ declared: 100, measured: 100 });
    expect(front(src)).toMatchObject([clearance("kitchen_sink", 550, 300)]);
  });

  it("`clear sides` reads a column too", () => {
    const src = room(`furniture id=f double_bed at (2000,100) size 1500x2000 clear sides 600
      column id=c at (3700,600) size 300x300`);
    expect(measured(src)?.sides).toEqual({ declared: 600, measured: 200 });
    expect(front(src)).toMatchObject([
      { code: "W_FURN_CLEAR_SIDES", message: expect.stringContaining("a column leaves 200 mm") },
    ]);
  });

  it("keeps storeys apart", () => {
    const one = `wall exterior thickness 200 { (0,0) (6000,0) (6000,5000) (0,5000) close }`;
    const other = plan(`level 1 { ${one}\n${sink} clear front 550 }\n level 2 { ${one}\n${sinkCol(300)} }`);
    expect(front(other)).toEqual([]);
    const both = plan(`level 1 { ${one} }\n level 2 { ${one}\n${sink} clear front 550\n${sinkCol(300)} }`);
    expect(front(both)).toMatchObject([{ code: "W_FURN_CLEAR_FRONT", level: 2 }]);
  });

  it("names the nearest of a chair and a column, whichever is written first", () => {
    const chair = (gap: number) => `furniture chair at (2200,${700 + gap}) size 400x400`;
    for (const declared of ["", " clear front 550"]) {
      const says = (a: string, b: string) => front(room([sink + declared, a, b].join("\n")))[0]!.message;
      for (const swap of [false, true]) {
        const pair = (a: string, b: string) => (swap ? says(b, a) : says(a, b));
        expect(pair(chair(100), sinkCol(200, 2650, 100))).toMatch(/chair"? leaves 100 mm/);
        expect(pair(sinkCol(100, 2300, 200), chair(301))).toContain("a column leaves 100 mm");
      }
    }
  });

  it("reads a counter and a column that meet at the middle as one", () => {
    const counter = "furniture counter at (1800,900) size 600x600 rotate 180";
    expect(front(room(`${sink}\n${counter}`))).toEqual([]);
    expect(front(room(`${sink}\n${sinkCol(200, 2400)}`))).toEqual([]);
    // At equal depths the piece is named, as it was before columns counted.
    expect(front(room(`${sink}\n${counter}\n${sinkCol(200, 2400)}`))).toMatchObject([
      clearance("kitchen_sink", 550, 200, '"counter"'),
    ]);
    expect(front(room(`${sink}\n${counter}\n${sinkCol(200, 2402)}`))).toEqual([]);
  });

  it("offers to move the piece where it and a column close the front only together", () => {
    const counter = (y: number) => `furniture counter at (1800,${y}) size 600x600 rotate 180`;
    const col = sinkCol(150, 2400);
    const [d] = front(room(`${sink}\n${counter(950)}\n${col}`));
    expect(d).toMatchObject(clearance("kitchen_sink", 550, 150));
    expect(d!.hints![0]).toContain('Move "counter" 80 mm further from the front of "kitchen_sink"');
    expect(front(room(`${sink}\n${counter(1030)}\n${col}`))).toEqual([]);
    // Not where the column closes it alone, nor where another piece would still close it with the column.
    for (const more of [sinkCol(100, 2300, 300, "d"), "furniture bidet at (2000,980) size 400x400"]) {
      const hints = front(room([sink, counter(950), col, more].join("\n")))[0]!.hints!.join("\n");
      expect(hints, more).not.toContain('Move "counter"');
    }
  });

  it("keeps the old name at equal depths: a piece on one side, a column on the other", () => {
    const bed = "furniture id=f double_bed at (2000,100) size 1500x2000 clear sides 600";
    const left = "column id=c at (1500,600) size 300x300";
    const right = "furniture chair at (3700,600) size 400x400";
    const says = (...body: string[]) => front(room([bed, ...body].join("\n")))[0]!.message;
    expect(says(right)).toContain("chair leaves 200 mm");
    expect(says(left, right)).toBe(says(right));
    // Mirrored, and on one side.
    expect(says("column at (3700,600) size 300x300", "furniture chair at (1400,600) size 400x400")).toBe(says(right));
    expect(says(right, "column at (3700,1200) size 300x300")).toBe(says(right));
    const ahead = "furniture chair at (2000,900) size 300x300";
    expect(front(room(`${sink} clear front 550\n${ahead}\n${sinkCol(200, 2400)}`))[0]!.message).toContain(
      "chair leaves",
    );
  });

  it("counts a column flush round the end of a partition that runs toward the sink", () => {
    // The partition's end and the column's face are both 200 mm from the sink; the wall is 100 mm wide.
    const end = "wall id=w partition thickness 100 { (2400,900) (2400,3000) }";
    expect(front(room(`${sink}\n${end}`))).toEqual([]);
    expect(front(room(`${sink}\n${end}\n${sinkCol(200)}`))).toMatchObject([clearance("kitchen_sink", 550, 200)]);
    // Covered over its whole width, it is not.
    expect(front(room(`${sink}\n${end.replace("thickness 100", "thickness 300")}\n${sinkCol(200)}`))).toEqual([]);
  });

  it("gives the same warning whatever order many columns are written in", () => {
    const seen = new Set<number>();
    let seed = 7;
    const next = (n: number) => {
      seed = (seed * 48271) % 2147483647;
      return seed % n;
    };
    for (let t = 0; t < 60; t++) {
      const cols = Array.from({ length: 5 }, (_, i) =>
        sinkCol(100 + 20 * next(12), 1900 + next(900), 40 + next(300), `c${i}`),
      );
      const says = (body: string[]) => front(room([sink, ...body].join("\n"))).map((d) => d.message);
      const one = says(cols);
      expect(says([...cols].reverse()), cols.join("\n")).toEqual(one);
      expect(says([cols[2]!, cols[4]!, cols[0]!, cols[3]!, cols[1]!]), cols.join("\n")).toEqual(one);
      seen.add(one.length);
    }
    expect([...seen].sort()).toEqual([0, 1]);
  }, 60_000);

  it("does not look through a partition, nor count a column flush inside the wall ahead", () => {
    const wall = "wall id=w partition thickness 100 { (1000,850) (4000,850) }";
    expect(front(room(`${sink}\n${wall}\n${sinkCol(250)}`))).toEqual([]);
    expect(front(room(`${sink}\n${wall}\ncolumn at (2300,800) size 200x100`))).toEqual([]);
    // Standing 20 mm proud of that wall, it is what is nearest.
    expect(front(room(`${sink}\n${wall}\ncolumn at (2300,780) size 200x120`))).toMatchObject([
      clearance("kitchen_sink", 550, 80),
    ]);
    // Behind a curved wall it is not judged, and the coverage says so.
    const curved = room(
      `${sink}\nwall partition thickness 100 { (1900,850) arc (2900,850) radius 3000 }\n${sinkCol(320)}`,
    );
    expect(front(curved)).toEqual([]);
    expect(JSON.stringify(lintWithCoverage(curved).coverage)).toContain('"curved-front-wall"');
  });

  it("reads the same in all 12 placements", () => {
    for (const turn of [0, 90, 180, 270])
      for (const mirror of ["", " mirror x", " mirror y"]) {
        const placed = (f: string, c: string) =>
          plan(`component pair() {\n${f}\n${c}\n}\nplace pair() as p at (9000,9000) rotate ${turn}${mirror}`);
        const label = `${turn}${mirror}`;
        for (const [gap, n] of [
          [549, 1],
          [550, 0],
        ] as const) {
          const src = placed(`${sink} clear front 550`, sinkCol(gap));
          expect(front(src), label).toHaveLength(n);
          expect(measured(src, "p.f")?.front?.measured, label).toBe(gap);
        }
        expect(front(placed(sink, sinkCol(329))), label).toHaveLength(1);
        expect(front(placed(sink, sinkCol(330))), label).toEqual([]);
        // Off-centre: the shape is read, not a box round it.
        expect(front(placed(wc, wcCol(250, 1900))), label).toHaveLength(1);
        expect(front(placed(wc, wcCol(250, 1899))), label).toEqual([]);
      }
  });

  it("is left alone where RM9.438 leaves a fixed piece alone", () => {
    expect(front(room(`furniture stove at (2000,100) size 600x600\n${sinkCol(200, 2100)}`))).toEqual([]);
    expect(front(room(`${sink}\n${sinkCol(100)}`), { frontBodyDepthMm: null })).toEqual([]);
    // A basin turned the wrong way at its wall: which way its front is meant to face is not known.
    const basin = (turn: string) =>
      room(`furniture basin at (100,1200) size 450x600${turn}\ncolumn at (150,1900) size 300x300`);
    expect(front(basin(""))).toEqual([]);
    expect(lint(basin("")).map((d) => d.code)).toContain("W_FIXTURE_BACK_TO_ROOM");
  });

  it("offers only the fixture to move or turn, and is quiet once a hint is followed", () => {
    for (const declared of ["", " clear front 550"]) {
      const [d] = front(room(`${sink}${declared}\n${sinkCol(300)}`));
      const hints = d!.hints!.join("\n");
      expect(hints).toContain('column "c"');
      expect(hints).not.toMatch(/(Move|[Ss]hrink) (column|"c")|load/);
    }
    // "a wall run with 550 mm of free floor in front of it", then "turn it".
    expect(front(room(`${sink.replace("2000", "3500")}\n${sinkCol(300)}`))).toEqual([]);
    expect(front(room(`furniture kitchen_sink at (2000,100) size 800x600 rotate 270\n${sinkCol(300)}`))).toEqual([]);
    // "250 mm further from column", for a piece that states its own zone.
    expect(front(room(`${sink.replace("(2000,100)", "(2000,1000)")} clear front 550\n${sinkCol(1450)}`))).toEqual([]);
  });

  it("passes over a plugin's column with no size, and says it was not measured", () => {
    const round = registerElement({
      kind: "column",
      keyword: "column",
      idPrefix: () => "column",
      parse(ctx: any) {
        const kw = ctx.eatKeyword("column");
        ctx.eatKeyword("at");
        const at = ctx.parsePoint();
        ctx.eatKeyword("r");
        return { kind: "column", id: "", at, r: ctx.parseExpr(), line: kw.line };
      },
      resolve: (n: any, ctx: any) => ({ kind: "column", id: ctx.id, at: ctx.evalPt(n.at), r: ctx.evaluate(n.r) }),
      bounds: (e: any) => [e.at],
      render: () => [],
    } as unknown as ElementDef);
    const opts = { plugins: [round] };
    const reasons = (src: string) => JSON.stringify(lintWithCoverage(src, opts).coverage);
    for (const f of [sink, `${sink} clear front 550`]) {
      const src = room(`${f}\ncolumn at (2400,1000) r 200`);
      expect(compile(src, opts).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      expect(lint(src, opts).filter((d) => FRONT.includes(d.code ?? ""))).toEqual([]);
      expect(reasons(src)).toContain('"unsized-column"');
      expect(() => describePlan(src, opts)).not.toThrow();
    }
    expect(reasons(room("furniture sofa at (2000,100)\ncolumn at (2400,1000) r 200"))).not.toContain("unsized-column");
    expect(JSON.stringify(lintWithCoverage(room(`${sink}\n${sinkCol(300)}`)).coverage)).not.toContain("unsized-column");
  });
});

describe("suggested positions and columns", () => {
  const ctxOf = (body: string) => buildLintContext(resolvePlan(plan(body)).ir!, DEFAULT_RULESET, []);

  it("refuses a place on a column, and one whose front a column blocks", () => {
    const at = (gap: number) => ctxOf(sinkCol(gap));
    const place = { x: 2000, y: 100, w: 800, h: 600 };
    expect(placementClear(at(330), place, "kitchen_sink", 0)).toBe(true);
    expect(placementClear(at(329), place, "kitchen_sink", 0)).toBe(false);
    expect(placementClear(at(0), place, "sofa", 0)).toBe(true); // contact
    expect(placementClear(at(-1), place, "sofa", 0)).toBe(false); // 1 mm in, as `W_FURNITURE_OVERLAP` warns
    // A worktop that closes a front together with the column standing there.
    const worktop = { x: 1800, y: 900, w: 600, h: 600 };
    expect(placementClear(ctxOf(sink), worktop, "counter", 180)).toBe(true);
    expect(placementClear(ctxOf(`${sink}\n${sinkCol(200, 2400)}`), worktop, "counter", 180)).toBe(false);
  });

  it("quotes no bath on the column in an empty bathroom, and what it quotes stays quiet", () => {
    const bath = (body: string) =>
      plan(`wall id=shell exterior thickness 200 { (0,0) (2400,0) (2400,2000) (0,2000) close }
      room id=b at (0,0) size 2400x2000 label "Bathroom" uses bath
      door id=d on shell at 5900 width 700
      ${body}`);
    const src = bath("column id=c at (1000,100) size 400x400");
    const hints = lint(src).flatMap((d) => (d.code === "W_ROOM_NO_FIXTURE" ? (d.hints ?? []) : []));
    expect(hints.length).toBeGreaterThan(0);
    const quoted = [...hints.join("\n").matchAll(/`(furniture [^`]+)`/g)].map((m) => m[1]!);
    for (const q of quoted) {
      const ctx = buildLintContext(
        resolvePlan(bath(`column id=c at (1000,100) size 400x400\n${q}`)).ir!,
        DEFAULT_RULESET,
        [],
      );
      const f = ctx.furniture[0]!;
      const over = Math.min(f.at.x + f.size.w, 1400) - Math.max(f.at.x, 1000);
      expect(over <= 1 || f.at.y >= 499, q).toBe(true);
    }
    // The control: with no column, the first place quoted is the top wall's middle.
    expect(
      lint(bath(""))
        .flatMap((d) => d.hints ?? [])
        .join("\n"),
    ).toContain("anchor top flush");
    expect(quoted.join("\n")).not.toContain("anchor top flush");
    // `finish()` furnishes the room and leaves nothing for the check to report.
    const { source } = finish(src, { only: "furnish" });
    expect(source).toContain("furniture wc ");
    expect(front(source)).toEqual([]);
  });

  it("judges a proposed piece as the finished plan would", () => {
    const seen = { clear: 0, refused: 0 };
    for (const y of [900, 1029, 1030])
      for (const cx of [2398, 2399, 2400, 2401, 2402, 2500])
        for (const px of [-2, -1, 0, 1, 2]) {
          const ctx = ctxOf(`${sink}\n${sinkCol(y - 700, cx)}
            furniture counter at (${1800 + px},900) size 600x600 rotate 180`);
          const [f, self] = ctx.furniture;
          const blocks = frontBlockers(ctx, f!, 550, [self!]).includes(self!);
          expect(blocksFrontAt(ctx, f!, 550, self!, self!), JSON.stringify({ y, cx, px })).toBe(blocks);
          seen[blocks ? "refused" : "clear"]++;
        }
    expect(Math.min(seen.clear, seen.refused)).toBeGreaterThan(10);
  });

  it("measures a standing front's columns once, however many positions are tried", () => {
    const reads = (columns: number, tries: number): number => {
      const ctx = ctxOf(
        [sink, ...Array.from({ length: columns }, (_, i) => sinkCol(200, 2500, 100, `c${i}`))].join("\n"),
      );
      let count = 0;
      for (const c of ctx.columns) {
        const { at } = c;
        Object.defineProperty(c, "at", {
          get: () => {
            count++;
            return at;
          },
        });
      }
      for (let i = 0; i < tries; i++)
        expect(placementClear(ctx, { x: 1900, y: 850, w: 200 + i, h: 40 }, "shower", 180)).toBe(true);
      return count;
    };
    // Each further try costs one overlap test a column, not another reading of the front.
    const more = (columns: number) => reads(columns, 20) - reads(columns, 10);
    expect(reads(40, 30) - reads(40, 20)).toBe(more(40));
    expect(more(80)).toBe(2 * more(40));
  });
});

describe("a wall between a fixture and an appliance (RM9.470 (1))", () => {
  // The fridge's face is 350 mm from the sink's; the partition fills 100..200 mm of that.
  const fridge = "furniture fridge at (2000,1050) size 700x700 rotate 180";
  const wall = (x0: number, x1: number, y = 850) => `wall id=w partition thickness 100 { (${x0},${y}) (${x1},${y}) }`;
  const at350 = [clearance("kitchen_sink", 550, 350, '"fridge"')];

  it("no longer reports the fridge of the next room, and still does without the partition", () => {
    expect(front(room(`${sink}\n${wall(0, 6000)}\n${fridge}`))).toEqual([]);
    expect(front(room(`${sink}\n${fridge}`))).toMatchObject(at350);
    for (const [kind, other] of [
      ["wc", "washer"],
      ["basin", "stove"],
      ["kitchen_sink", "dishwasher"],
    ] as const) {
      const pair = (between: string) =>
        front(
          room(
            `furniture ${kind} at (2000,100) size 400x600\n${between}\nfurniture ${other} at (2000,1050) size 600x600`,
          ),
        );
      expect(pair(wall(0, 6000))).toEqual([]);
      expect(pair("")).toHaveLength(1);
    }
    // Two rooms with a derived partition, the plan as an author writes it.
    const flat = (walls: string) =>
      plan(`room id=k at (0,0) size 4000x850 label "Kitchen"
      room id=u at (0,850) size 4000x2000 label "Utility"
      ${walls}
      ${sink}\n${fridge}`);
    expect(front(flat("walls from rooms exterior 200 partition 100"))).toEqual([]);
    expect(front(flat("walls from rooms exterior 200 partition 100 {\n open between k and u\n}"))).toMatchObject(at350);
  });

  it("counts a wall only over the stretch it covers", () => {
    // The fridge covers x 2000..2700 of the front.
    const left = (between: string) => front(room(`${sink}\n${between}\n${fridge}`));
    expect(left(wall(2000, 2700))).toEqual([]);
    expect(left(wall(2000, 2699))).toEqual([]); // a 1 mm seam
    expect(left(wall(2000, 2698))).toMatchObject(at350);
    expect(left(wall(2300, 2500))).toMatchObject(at350); // a stub across the middle
    expect(left(`${wall(2000, 2350)}\nwall id=v partition thickness 100 { (2350,900) (2700,900) }`)).toEqual([]);
    expect(left(`${wall(2000, 2350)}\nwall id=v partition thickness 100 { (2360,900) (2700,900) }`)).toMatchObject(
      at350,
    );
    // Behind the fridge, or beside it, a wall is not between the two.
    expect(left(wall(0, 6000, 1850))).toMatchObject(at350);
    expect(left("wall id=w partition thickness 100 { (2800,700) (2800,2500) }")).toMatchObject(at350);
    // A sloping one, wholly nearer than the fridge, then one that passes behind its right end.
    expect(left("wall id=w partition thickness 50 { (1800,800) (2900,980) }")).toEqual([]);
    expect(left("wall id=w partition thickness 50 { (1800,800) (2900,1400) }")).toMatchObject(at350);
    // A fridge that reaches 50 mm into the strip is hidden by the wall in front of those 50 mm alone.
    const aside = "furniture fridge at (2750,1050) size 700x700 rotate 180";
    expect(front(room(`${sink}\n${wall(2740, 4000)}\n${aside}`))).toEqual([]);
    expect(front(room(`${sink}\n${aside}`))).toMatchObject(at350);
  });

  it("reads a doorway or a cased opening as a gap, and a demolished wall as none", () => {
    const door = (at: number) => `${wall(0, 6000)}\ndoor id=d on w at ${at} width 800`;
    expect(front(room(`${sink}\n${door(2400)}\n${fridge}`))).toMatchObject(at350);
    expect(front(room(`${sink}\n${door(4500)}\n${fridge}`))).toEqual([]);
    expect(front(room(`${sink}\n${wall(0, 6000)}\nopening on w at 2400 width 300\n${fridge}`))).toMatchObject(at350);
    // A window leaves the wall under its sill.
    expect(front(room(`${sink}\n${wall(0, 6000)}\nwindow on w at 2400 width 300\n${fridge}`))).toEqual([]);
    const gone = wall(0, 6000).replace("thickness 100", "thickness 100 status demolish");
    expect(front(room(`${sink}\n${gone}\n${fridge}`))).toMatchObject(at350);
  });

  it("does not guess behind a curved wall: no warning, no suggested place, and the coverage says so", () => {
    const arc = "wall id=w partition thickness 100 { (1900,850) arc (2900,850) radius 3000 }";
    const src = room(`${sink}\n${arc}\n${fridge}`);
    expect(front(src)).toEqual([]);
    expect(JSON.stringify(lintWithCoverage(src).coverage)).toContain('"curved-front-wall"');
    const ctx = buildLintContext(resolvePlan(room(`${arc}\n${fridge}`)).ir!, DEFAULT_RULESET, []);
    expect(placementClear(ctx, { x: 2000, y: 100, w: 800, h: 600 }, "kitchen_sink", 0)).toBe(false);
    // Clipping one edge of the stretch (10 mm of 700), it could not hide the fridge: still reported.
    const clip = (b: string) => room(`${sink}\nwall partition thickness 100 { ${b} }\n${fridge}`);
    expect(front(clip("(1200,900) arc (2010,900) radius 3000"))).toMatchObject(at350);
    expect(front(clip("(2690,900) arc (3500,900) radius 3000"))).toMatchObject(at350);
    // With a straight wall over the rest, the two could.
    const rest = `${wall(1990, 2700)}\nwall partition thickness 100 { (1200,900) arc (2010,900) radius 3000 }`;
    expect(front(room(`${sink}\n${rest}\n${fridge}`))).toEqual([]);
    const split = rest.replace("(1990,850)", "(2005,850)");
    const both = room(`${sink}\n${split}\n${fridge}`);
    expect(front(both)).toEqual([]);
    expect(JSON.stringify(lintWithCoverage(both).coverage)).toContain('"curved-front-wall"');
    // A doorway or a cased opening in a curved wall is a gap, as in a straight one.
    const host = "wall id=w partition thickness 100 { (0,900) arc (6000,900) radius 40000 }";
    const holed = (hole: string) => room(`${sink}\n${host}\n${hole}\n${fridge}`);
    expect(front(holed(""))).toEqual([]);
    expect(front(holed("door on w at 2400 width 800"))).toMatchObject(at350);
    expect(front(holed("opening on w at 2350 width 300"))).toMatchObject(at350);
    expect(front(holed("door on w at 4500 width 800"))).toEqual([]);
    expect(front(holed("window on w at 2400 width 800"))).toEqual([]);
    // An arch over the fridge, its legs at each side, stands between nothing.
    expect(front(clip("(1800,1000) arc (2900,1000) radius 560"))).toMatchObject(at350);
    // A curved wall clear of the stretch between the two changes nothing.
    const far = room(`${sink}\nwall partition thickness 100 { (1900,2500) arc (2900,2500) radius 3000 }\n${fridge}`);
    expect(front(far)).toMatchObject(at350);
  });

  it("reads the same in all 12 placements", () => {
    for (const turn of [0, 90, 180, 270])
      for (const mirror of ["", " mirror x", " mirror y"]) {
        const placed = (between: string) =>
          plan(`component pair() {\n${sink}\n${between}\n${fridge}\n}
          place pair() as p at (9000,9000) rotate ${turn}${mirror}`);
        const label = `${turn}${mirror}`;
        expect(front(placed(wall(2000, 2700))), label).toEqual([]);
        expect(front(placed(wall(2000, 2698))), label).toHaveLength(1);
        expect(front(placed("")), label).toHaveLength(1);
      }
  });

  it("lets a sink be suggested back to back with the next room's fridge", () => {
    const clear = (between: string) => {
      const ctx = buildLintContext(resolvePlan(room(`${between}\n${fridge}`)).ir!, DEFAULT_RULESET, []);
      return placementClear(ctx, { x: 2000, y: 100, w: 800, h: 600 }, "kitchen_sink", 0);
    };
    expect(clear(wall(0, 6000))).toBe(true);
    expect(clear("")).toBe(false);
  });

  it("compares a counted number of walls, and past it reports as if there were none", () => {
    const slats = (n: number) =>
      Array.from({ length: n }, (_, i) => `wall partition thickness 4 { (0,${710 + i * 8}) (6000,${710 + i * 8}) }`);
    const src = (n: number) => room([sink, ...slats(n), fridge].join("\n"));
    expect(front(src(MAX_SCREEN_WALLS))).toEqual([]);
    expect(front(src(MAX_SCREEN_WALLS + 1))).toMatchObject(at350);
  });
});

describe("the work, as counts", () => {
  const rule = (code: string): LintRule => LINT_RULES.find((r) => r.codes?.includes(code))!;
  const furnClearance = rule("W_FURN_CLEARANCE");
  const furnClearDeclared = rule("W_FURN_CLEAR_FRONT");
  const wcRule = rule("W_WC_SIDE_CLEARANCE");
  const times = (n: number, f: (i: number) => string) => Array.from({ length: n }, (_, i) => f(i)).join("\n");
  const storeys = (n: number, body: string) => plan(times(n, (k) => `level ${k} {\n${body}\n}`));

  /** Run `rules` over every storey, the plan's total at `left`: the steps, the column reads, what each filed. */
  function work(src: string, rules: LintRule[], left = MAX_LINT_PLAN_STEPS) {
    const { ir, levels } = resolvePlan(src);
    const read = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm);
    const total = read[0]!.building!.planSteps!;
    total.left = left;
    let reads = 0;
    const found: number[] = [];
    const skips: string[][] = [];
    for (const s of read) {
      const filed = new Set<string>();
      const ctx = buildLintContext(s.ir, DEFAULT_RULESET, [], s.building, (reason) => filed.add(reason));
      for (const c of ctx.columns) {
        const { at } = c;
        Object.defineProperty(c, "at", {
          get: () => {
            reads++;
            return at;
          },
        });
      }
      found.push(rules.flatMap((r) => r.check(ctx)).length);
      skips.push([...filed]);
    }
    return { spent: left - total.left, reads, found, skips };
  }

  it("charges the columns of every zone and front to the total of all storeys", () => {
    const rows = [
      [furnClearDeclared, " clear front 550"],
      [furnClearance, ""],
    ] as const;
    for (const [judge, declared] of rows) {
      const src = (levels: number, fronts: number, columns: number) =>
        storeys(
          levels,
          `${times(fronts, () => sink.replace("id=f ", "") + declared)}\n${times(columns, () => sinkCol(200).replace("id=c ", ""))}`,
        );
      const one = work(src(2, 20, 140), [judge]);
      expect(one.found).toEqual([20, 20]);
      expect(one.spent).toBeGreaterThanOrEqual(2 * 20 * 10);
      expect(work(src(6, 20, 140), [judge]).spent).toBe(3 * one.spent);
      // Never more than a few reads of a column for the 14 a step stands for.
      expect(one.reads).toBeLessThanOrEqual(5 * 14 * one.spent);
      expect(work(src(2, 20, 280), [judge]).spent).toBeLessThanOrEqual(2 * one.spent);
      // With one storey's steps left, the others read no column, and say so.
      const short = work(src(3, 20, 140), [judge], one.spent / 2);
      expect(short.found).toEqual([20, 0, 0]);
      expect(short.skips).toEqual([[], ["plan-budget"], ["plan-budget"]]);
      expect(short.spent).toBe(one.spent / 2);
    }
  });

  it("describe() holds the same total, and says where it read no column", () => {
    const { ir } = resolvePlan(
      room(`${sink} clear front 550 clear sides 100\n${times(28, () => sinkCol(200).replace("id=c ", ""))}`),
    );
    const of = <T>(kind: string) => ir!.elements.filter((e) => e.kind === kind) as T[];
    const facts = (left: number) => {
      const total = { left };
      return furnitureSummaries(of("furniture"), ir!.walls, [], of("column"), total)[0]!.clear!;
    };
    const sides = { declared: 100, measured: 100 };
    expect(facts(6)).toEqual({ front: { declared: 550, measured: 200 }, sides });
    expect(facts(5)).toEqual({
      front: { declared: 550, measured: 200 },
      sides: { ...sides, columns_omitted: "plan-budget" },
    });
    expect(facts(1).front).toEqual({ declared: 550, measured: 550, columns_omitted: "plan-budget" });
    // The storey's own allowance spent is the other reason.
    const allowance = storeyAllowance(undefined);
    allowance.take(MAX_EVAL_STEPS);
    const world = clearWorldOf(of("furniture"), ir!.walls, [], of("column"));
    const [f] = of<RFurniture>("furniture");
    expect(measureClear(f!, "front", 550, world, allowance)).toMatchObject({ measured: 550, columnsOmitted: "budget" });
    // A plan inside the total carries no new key, on any storey.
    const two = storeys(2, `${sink} clear front 550\n${sinkCol(300)}`);
    const { levels, furniture } = describePlan(two);
    for (const rows of [furniture, ...levels!.map((l) => l.furniture)])
      expect(rows[0]!.clear).toEqual({ front: { declared: 550, measured: 300 } });
    // The top level repeats the lowest storey in rows of its own.
    expect(furniture).toEqual(levels![0]!.furniture);
    furniture[0]!.clear!.front!.measured = 1;
    furniture.pop();
    expect(levels![0]!.furniture[0]!.clear!.front!.measured).toBe(300);
  });

  it("charges the walls read for a front, once, and each wall an appliance is compared with", () => {
    const src = (n: number, fridges: number, walls: number, levels = 2) =>
      storeys(
        levels,
        `${times(n, () => "furniture kitchen_sink at (2000,100) size 800x600")}
        ${times(walls, (i) => `wall partition thickness 4 { (0,${710 + i * 8}) (6000,${710 + i * 8}) }`)}
        ${times(140, (i) => `wall partition thickness 4 { (0,${9000 + i * 8}) (6000,${9000 + i * 8}) }`)}
        ${times(fridges, () => "furniture fridge at (2000,1050) size 700x700 rotate 180")}`,
      );
    const spent = (...a: Parameters<typeof src>) => work(src(...a), [furnClearance]).spent;
    // One more fridge: one more comparison with each of the four walls, for each sink of each storey.
    expect(spent(5, 9, 4) - spent(5, 8, 4)).toBe(2 * 5 * 4);
    // One more sink: the storey's walls once (288 reads, 14 to a step), its four walls, eight comparisons.
    expect(spent(6, 8, 4) - spent(5, 8, 4)).toBe(2 * (Math.ceil(288 / 14) + 4 + 8 * 4));
    expect(spent(5, 8, 4, 6)).toBe(3 * spent(5, 8, 4));
    const short = work(src(5, 8, 4), [furnClearance], 10);
    expect(short.found).toEqual([5, 5]);
    expect(short.skips).toEqual([["plan-budget"], ["plan-budget"]]);
  });

  it("holds one storey to its own budget: past it an appliance is reported as if no wall hid it", () => {
    const n = 830; // 830 × 830 pairs × 8 walls > MAX_EVAL_STEPS
    const src = room(
      `${times(n, () => "furniture kitchen_sink at (2000,100) size 800x600")}
      ${times(8, (i) => `wall partition thickness 4 { (0,${710 + i * 8}) (6000,${710 + i * 8}) }`)}
      ${times(n, () => "furniture fridge at (2000,1050) size 700x700 rotate 180")}`,
    );
    const filed = new Set<string>();
    const ctx = buildLintContext(resolvePlan(src).ir!, DEFAULT_RULESET, [], undefined, (r) => filed.add(r));
    const { length } = furnClearance.check(ctx);
    expect(length).toBeGreaterThan(0);
    expect(length).toBeLessThan(n / 2);
    expect([...filed]).toEqual(["front-budget"]);
  }, 60_000);

  it("leaves the wall cut paid for by whichever rule asks first", () => {
    const src = storeys(
      2,
      `wall id=w partition thickness 100 { (0,850) (6000,850) }\ndoor on w at 4500 width 800\n${sink}
      furniture fridge at (2000,1050) size 700x700 rotate 180\nfurniture wc at (5000,100) size 400x700`,
    );
    const a = work(src, [furnClearance, wcRule]);
    expect(a.spent).toBeGreaterThan(0);
    expect(work(src, [wcRule, furnClearance]).spent).toBe(a.spent);
    expect(work(src, [furnClearance]).spent + work(src, [wcRule]).spent).toBeGreaterThan(a.spent);
  });

  it("asks for no more walls once the allowance has refused", () => {
    const { ir } = resolvePlan(
      room(`${sink}\nwall partition thickness 100 { (0,850) (6000,850) }
        ${times(50, () => "furniture fridge at (2000,1050) size 700x700 rotate 180")}`),
    );
    const ctx = buildLintContext(ir!, DEFAULT_RULESET, []);
    let asked = 0;
    const refused = new Set<"budget">();
    const take = () => {
      asked++;
      refused.add("budget");
      return false;
    };
    const [f, ...fridges] = ctx.furniture;
    expect(frontBlockers({ ...ctx, frontAllowance: { take, refused } }, f!, 550, fridges)).toHaveLength(50);
    expect(asked).toBe(1);
  });

  it("says a place was not checked, never that there is no room, once the budget is spent", () => {
    const bath = storeys(
      2,
      `wall exterior thickness 200 { (0,0) (2400,0) (2400,2000) (0,2000) close }
      room id=b at (0,0) size 2400x2000 label "Bathroom" uses bath
      column at (1000,100) size 400x400`,
    );
    const { ir, levels } = resolvePlan(bath);
    const noFixture = rule("W_ROOM_NO_FIXTURE");
    const at = (left: number) => {
      const [s] = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm);
      s!.building!.planSteps!.left = left;
      const filed = new Set<string>();
      const ctx = buildLintContext(s!.ir, DEFAULT_RULESET, [], s!.building, (r) => filed.add(r));
      const paste = pasteFixture(ctx, ctx.rooms[0]!, "wc", 400, 700);
      const hints = noFixture.check(ctx).flatMap((d) => (d.code === "W_ROOM_NO_FIXTURE" ? d.hints! : []));
      return { paste, hints: hints.join("\n"), filed: [...filed] };
    };
    const whole = at(MAX_LINT_PLAN_STEPS);
    expect(whole.paste).toHaveProperty("stmt");
    expect(whole.filed).not.toContain("hint-budget");
    for (const left of [0, 1]) {
      const spent = at(left);
      expect(spent.paste).toEqual({ failure: "unverified" });
      expect(spent.filed).toContain("hint-budget");
      expect(spent.hints).toContain("`hint-budget` in the coverage report");
      expect(spent.hints).not.toContain("make room first");
    }
  });

  it("refuses a suggested place once the columns could not be read", () => {
    const { ir, levels } = resolvePlan(storeys(2, sinkCol(400)));
    const [s] = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm);
    const place = (left: number) => {
      s!.building!.planSteps!.left = left;
      const filed: string[] = [];
      const ctx = buildLintContext(s!.ir, DEFAULT_RULESET, [], s!.building, (r) => filed.push(r));
      return { ok: placementClear(ctx, { x: 2000, y: 100, w: 800, h: 600 }, "kitchen_sink", 0), filed };
    };
    expect(place(2)).toEqual({ ok: true, filed: [] });
    expect(place(1)).toEqual({ ok: false, filed: ["hint-budget"] });
    expect(place(0)).toEqual({ ok: false, filed: ["hint-budget"] });
  });
});
