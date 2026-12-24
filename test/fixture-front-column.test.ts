/**
 * A column, or a wall, in front of a fixture (cards RM9.377 and RM9.470 (1)): `W_FURN_CLEARANCE`,
 * `W_FURN_CLEAR_FRONT|SIDES`, `describe().furniture[].clear` and the suggested positions read a `column`
 * as an obstacle, and an appliance behind a partition blocks nothing.
 */

import { describe, expect, it } from "vitest";
import { resolvePlan } from "../src/analyze.js";
import { compile, describe as describePlan, finish, lint, lintWithCoverage, type ElementDef } from "../src/index.js";
import { buildLintContext } from "../src/lint/context.js";
import { MAX_SCREEN_WALLS, blocksFrontAt, frontBlockers, placementClear } from "../src/lint/fixture-paste.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";
import { registerElement } from "../src/registry.js";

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
    expect(front(room(`${sink}\n${counter}\n${sinkCol(200, 2400)}`))).toMatchObject([
      clearance("kitchen_sink", 550, 200),
    ]);
    expect(front(room(`${sink}\n${counter}\n${sinkCol(200, 2402)}`))).toEqual([]);
  });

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
    expect(placementClear(at(-1), place, "sofa", 0)).toBe(true); // 1 mm, as pieces may touch
    expect(placementClear(at(-2), place, "sofa", 0)).toBe(false);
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
