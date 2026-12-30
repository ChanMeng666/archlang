/**
 * `door garage … lift standard|high <mm>|vertical` (card RM9.340, design
 * `docs/plans/product-roadmap/design/sectional-door-lift.md`, owner ruling RM-D397): what is read, what is refused,
 * the one rectangle drawn, and the depths `describe()` reports (the headroom has `test/door-lift-headroom.test.ts`). Every expected number is worked out by hand
 * from the plan beside it, never read back from the compiler.
 */

import { describe as suite, expect, it } from "vitest";
import { MAX_CLEAR_DEPTH_READS } from "../src/describe/lift-depth.js";
import type { ParseCtx, ResolveCtx } from "../src/index.js";
import { compile, describe as describePlan, format, planFromJson, planToJson, registerElement } from "../src/index.js";
import { DOOR_LIFT_NAMES } from "./tables/door-lift-plans.js";

/** 5550 x 9000 outside, walls 240: the inner faces are at y = 240 and y = 8760. The door is x 1025 to 4525. */
const HALL = `  wall id=shell exterior thickness 240 { (120,120) (5430,120) (5430,8880) (120,8880) close }
  room id=g at (120,120) size 5310x8760 label "Hall"`;
const plan = (body: string): string => `plan "Lift" {\n  units mm\n  height 5000\n${body}\n}\n`;
const door = (clauses: string): string =>
  plan(`${HALL}\n  door garage id=gate at (2775,120) width 3500 wall shell ${clauses}`);

/** The dashed rectangle's corners as the SVG prints them, smallest x and y first and largest last; `null` when none. */
function panel(src: string): [number, number, number, number] | null {
  const r = compile(src, { noCache: true });
  expect(r.errors).toEqual([]);
  const found = [...r.svg.matchAll(/<polygon points="([^"]+)" fill="none"[^>]*stroke-dasharray/g)];
  expect(found.length).toBeLessThanOrEqual(1);
  if (!found[0]) return null;
  const pts = found[0][1]!.split(" ").map((p) => p.split(",").map(Number) as [number, number]);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
const lifts = (src: string) => describePlan(src).doors.map((d) => d.lift);
const failed = (src: string) => compile(src, { noCache: true }).diagnostics.filter((d) => d.severity === "error");
/** Each error with the source its span covers. */
const errors = (src: string): [string | undefined, string][] =>
  failed(src).map((e) => [e.code, src.slice(e.span?.start, e.span?.end)]);

suite("rule 4: `lift` stays a name", () => {
  it.each(Object.entries(DOOR_LIFT_NAMES))("%s", (_name, src) => {
    expect(compile(src, { noCache: true }).errors).toEqual([]);
    expect(lifts(src).every((l) => l === undefined)).toBe(true);
  });

  it("a parse error offers `lift` where a garage door is read, and not beside a kind that refuses it", () => {
    const offered = (kind: string): string[] | undefined =>
      compile(plan(`${HALL}\n  door ${kind} at (2775,120) width 900 zzq`), { noCache: true }).diagnostics[0]?.expected;
    expect(offered("garage")).toContain("lift");
    for (const kind of ["hinged", "sliding", "barn"]) {
      expect(offered(kind), kind).toContain("head");
      expect(offered(kind), kind).not.toContain("lift");
    }
  });

  it("a plugin's element `lift` after a door on one line keeps its statement", () => {
    const seen: string[] = [];
    const lift = registerElement({
      kind: "lift",
      keyword: "lift",
      parse(ctx: ParseCtx) {
        const kw = ctx.eatKeyword("lift");
        seen.push(ctx.eatIdent().value);
        return { kind: "lift", id: "", line: kw.line } as any;
      },
      idPrefix: () => "lift",
      resolve: (_node: any, ctx: ResolveCtx) => ({ kind: "lift", id: ctx.id }) as any,
      bounds: () => [],
      render: () => [],
    });
    for (const kind of ["garage", "hinged"]) {
      seen.length = 0;
      const src = plan(`${HALL}\n  for i in 0..1 { door ${kind} at (2775,120) width 900 head 3000 lift standard }`);
      expect(compile(src, { plugins: [lift], noCache: true }).errors, kind).toEqual([]);
      expect(seen, kind).toEqual(["standard"]);
    }
  });

  it("a component `lift` called after the clause, and a binding `lift` set after it", () => {
    const called = plan(
      `  component lift(n) { column id=c at (n,4000) size 300x300 }\n${HALL}\n  door garage id=gate at (2775,120) width 3500 wall shell lift standard head 3500\n  lift(2000)`,
    );
    expect(panel(called)).toEqual([1025, 240, 4525, 3740]);
    expect(compile(called).svg).not.toBe(compile(called.replace("\n  lift(2000)", "")).svg);
    const set = plan(
      `  let lift = 1200\n${HALL}\n  door garage id=gate at (2775,120) width 3500 wall shell head 3500 lift high lift\n  lift = 5`,
    );
    expect(panel(set)).toEqual([1025, 240, 4525, 2540]);
  });
});

suite("the drawing", () => {
  it.each<[string, [number, number, number, number] | null]>([
    ["head 3500", [1025, 240, 4525, 1440]],
    ["head 3500 lift standard", [1025, 240, 4525, 3740]],
    ["lift high 1200 head 3500", [1025, 240, 4525, 2540]],
    ["head 3500 lift vertical", null],
    ["lift vertical", null],
  ])("%s", (clauses, expected) => {
    expect(panel(door(clauses))).toEqual(expected);
  });

  it("`vertical` keeps the closed panel and the two ticks, and prints no figure", () => {
    const nodes = (c: string): number => compile(door(c), { noCache: true }).svg.split("\n").join("").split("<").length;
    // One element fewer than the door without the clause: the dashed rectangle.
    expect(nodes("head 3500") - nodes("head 3500 lift vertical")).toBe(1);
    expect(nodes("head 3500 lift standard")).toBe(nodes("head 3500"));
    expect(compile(door("lift high 1234 head 3500"), { noCache: true }).svg).not.toContain("1234");
  });

  it("a room too shallow for the panel: drawn whole across the wall, and the page grows to hold it", () => {
    const shallow = (c: string): string =>
      plan(
        `  wall id=shell exterior thickness 240 { (120,120) (5430,120) (5430,3000) (120,3000) close }\n  room id=g at (120,120) size 5310x2880 label "Hall"\n  door garage id=gate at (2775,120) width 3500 wall shell ${c}`,
      );
    expect(panel(shallow("lift standard head 4400"))).toEqual([1025, 240, 4525, 4640]);
    const height = (src: string): number => Number(/viewBox="\S+ \S+ \S+ (\S+)"/.exec(compile(src).svg)![1]);
    // The walls end at y = 3120 and the panel at 4640.
    expect(height(shallow("lift standard head 4400"))).toBeGreaterThan(height(shallow("head 4400")) + 1000);
    // 2880 is the far wall's near face less 240, whatever the panel does.
    expect(lifts(shallow("lift standard head 4400"))).toEqual([
      {
        kind: "standard",
        rises_mm: 0,
        overhead_depth_mm: 4400,
        clear_depth_mm: 2640,
        headroom_mm: 600,
        headroom_to: "wall",
      },
    ]);
  });

  /** Local: walls 200 on (0,0)-(6000,5000), door x 800 to 3200 on the top wall, panel y 100 to 2100. */
  const placed = (how: string): string =>
    plan(`  component hall() {
    wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,5000) (0,5000) close }
    room id=r at (0,0) size 6000x5000 label "Hall"
    door garage id=d at (2000,0) width 2400 wall w head 3000 lift high 1000
  }
  place hall() as a at (20000,10000)${how}`);

  it.each<[string, [number, number, number, number]]>([
    ["", [20800, 10100, 23200, 12100]],
    // (x,y) goes to (-x,y): the panel stays below the wall.
    [" mirror x", [16800, 10100, 19200, 12100]],
    // (x,y) goes to (x,-y): the panel goes up.
    [" mirror y", [20800, 7900, 23200, 9900]],
    // A clockwise quarter-turn on the page: (x,y) goes to (-y,x).
    [" rotate 90", [17900, 10800, 19900, 13200]],
    [" rotate 180", [16800, 7900, 19200, 9900]],
  ])("placed%s: the panel stays on the room's side and the figures stay", (how, expected) => {
    expect(panel(placed(how))).toEqual(expected);
    expect(lifts(placed(how))).toEqual([
      {
        kind: "high",
        rises_mm: 1000,
        overhead_depth_mm: 2000,
        clear_depth_mm: 4800,
        headroom_mm: 2000,
        headroom_to: "wall",
      },
    ]);
  });

  it("gains no hand: a hall with its door in the middle keeps its mirror line, and only that one", () => {
    // Door centred on the top wall: the drawing maps onto itself left to right, and top to bottom does not.
    const full = (c: string) => describePlan(door(c), { facts: ["symmetry"] }).symmetry?.layers.full;
    for (const c of ["head 3500 lift high 1000", "lift vertical", "head 3500 lift standard"]) {
      expect(full(c)?.group, c).toBe("D1");
      expect(full(c)?.elements, c).toEqual([{ rotate: 0 }, { rotate: 0, mirror: "x" }]);
    }
  });

  it("two doors facing each other are alike only when their panels are drawn alike", () => {
    const pair = (a: string, b: string) =>
      describePlan(
        plan(
          `${HALL}\n  door garage at (2775,120) width 3000 wall shell ${a}\n  door garage at (2775,8880) width 3000 wall shell ${b}`,
        ),
        { facts: ["symmetry"] },
      ).symmetry?.layers.full?.group;
    expect(pair("head 3500 lift standard", "head 3500 lift standard")).toBe("D2");
    expect(pair("head 3500 lift standard", "head 3500 lift high 900")).toBe("D1");
    expect(pair("head 3500 lift vertical", "lift vertical")).toBe("D2");
    expect(pair("head 3500", "lift vertical")).toBe("D1");
  });

  it("a room on neither face or on both: the side falls back as it does without the clause", () => {
    const wall = `  wall id=w exterior thickness 200 { (0,0) (6000,0) }\n`;
    const d = `  door garage id=d on w at 3000 width 2000 head 2500`;
    const above = `  room id=a at (0,-3000) size 6000x3000 label "A"\n`;
    const below = `  room id=b at (0,0) size 6000x3000 label "B"\n`;
    for (const rooms of ["", above + below]) {
      const [, y0, , y1] = panel(plan(`${wall}${rooms}${d}`))!;
      // Without the clause the depth is half the width; the near edge stays and the far one moves to 2500.
      const down = y0 === 100;
      expect([y0, y1]).toEqual(down ? [100, 1100] : [-1100, -100]);
      expect(panel(plan(`${wall}${rooms}${d} lift standard`))).toEqual(
        down ? [2000, 100, 4000, 2600] : [2000, -2600, 4000, -100],
      );
    }
    expect(panel(plan(`${wall}${above}${d} lift standard`))).toEqual([2000, -2600, 4000, -100]);
  });
});

suite("what is refused", () => {
  it.each<[string, string, string, string]>([
    ["lift standard", "E_DOOR_LIFT", "lift standard", "Write `head <mm>` or `lift vertical`."],
    ["lift high 900", "E_DOOR_LIFT", "lift high 900", "Write `head <mm>` or `lift vertical`."],
    ["head 3500 lift high 3500", "E_DOOR_LIFT", "lift high 3500", "`lift vertical`"],
    ["head 3500 lift high 3501", "E_DOOR_LIFT", "lift high 3501", "`lift vertical`"],
    ["head 3500 lift high 0", "E_DOOR_LIFT", "lift high 0", "`lift standard`"],
    ["head 3500 lift high 0-5", "E_DOOR_LIFT", "lift high 0-5", "`lift standard`"],
  ])("%s: one %s at the clause", (clauses, code, at, hint) => {
    const src = door(clauses);
    expect(errors(src)).toEqual([[code, at]]);
    expect(failed(src)[0]!.hints?.join(" ")).toContain(hint);
  });

  it("just below the head is accepted", () => {
    expect(panel(door("head 3500 lift high 3499"))).toEqual([1025, 240, 4525, 241]);
  });

  it("`lift high` with no length is a syntax error, at the end of the line and before another clause", () => {
    for (const c of ["lift high", "lift high head 3500", "head 3500 lift high"])
      expect(
        errors(door(c)).map(([code]) => code),
        c,
      ).toEqual(["E_PARSE"]);
  });

  it("a value that is none of the three is a syntax error, and so is the clause written twice", () => {
    expect(errors(door("head 3500 lift low"))[0]![0]).toBe("E_PARSE");
    expect(errors(door("head 3500 lift standard lift standard"))).toHaveLength(1);
  });

  it.each(["hinged", "sliding", "barn", "bifold", "pocket", "double", "glazed_sliding"])(
    "a %s door does not take it, and the fix deletes the clause",
    (kind) => {
      const src = (tail: string): string =>
        plan(`${HALL}\n  door ${kind} id=d at (2775,120) width 900 wall shell${tail}\n`);
      for (const clause of ["lift standard", "lift high 500", "lift vertical"]) {
        const [d, ...rest] = failed(src(` ${clause}`));
        expect([d?.code, rest.length], clause).toEqual(["E_DOOR_KIND_CLAUSE", 0]);
        const [edit] = d!.fixes![0]!.edits;
        const s = src(` ${clause}`);
        const fixed = s.slice(0, edit!.span.start) + edit!.newText + s.slice(edit!.span.end);
        expect(fixed).not.toContain("lift");
        expect(compile(fixed, { noCache: true }).errors).toEqual([]);
        expect(compile(fixed).svg).toBe(compile(src("")).svg);
      }
    },
  );

  it("a refused `head` gives its own error and no second one", () => {
    expect(errors(door("head 9000 lift standard")).map(([c]) => c)).not.toContain("E_DOOR_LIFT");
    expect(errors(door("head 9000 lift standard"))).toHaveLength(1);
  });

  it("the panel is held to the modelling range from the wall's line, where the door is put, not from its written point", () => {
    // Wall centreline y = 33550000 and half of 240: a panel 4500 deep ends at 33554620, past 2^25 = 33554432, and one
    // 4312 deep ends on it. The door is written 300 above the line, so from there both would seem to fit.
    const far = (at: string, depth: number): string =>
      plan(
        `  wall id=w exterior thickness 240 { (0,33550000) (6000,33550000) }\n  room id=r at (0,33550000) size 6000x2000 label "R"\n  door garage ${at} width 3000 lift standard head ${depth}`,
      );
    for (const at of ["at (3000,33549700)", "at (3000,33550000)", "on w at 3000"]) {
      expect(
        errors(far(at, 4500)).map(([c]) => c),
        at,
      ).toEqual(["E_OUT_OF_RANGE"]);
      expect(panel(far(at, 4312)), at).toEqual([1500, 33550120, 4500, 33554432]);
      expect(
        errors(far(at, 4313)).map(([c]) => c),
        at,
      ).toEqual(["E_OUT_OF_RANGE"]);
    }
  });

  it("and on a slanted wall and inside a `place`", () => {
    // The wall runs along (3,4)/5 through (33550000,0), so its normal is (4,-3)/5 and the panel's furthest corner
    // lies at 33550000 + 1500·3/5 + (120 + depth)·4/5: 33554431.2 at 4294 deep, 33554432.8 at 4296. The door is
    // written 300 off the line, on the side away from the room: from there both would seem to fit.
    const slanted = (depth: number): string =>
      plan(
        `  wall id=w exterior thickness 240 { (33548200,-2400) (33551800,2400) }\n  room id=r polygon (33548200,-2400) (33551800,2400) (33553400,1200) (33549800,-3600) label "R"\n  door garage at (33549760,180) width 3000 lift standard head ${depth}`,
      );
    expect(errors(slanted(4294))).toEqual([]);
    expect(errors(slanted(4296)).map(([c]) => c)).toEqual(["E_OUT_OF_RANGE"]);
    // 33550000 + 120 + 4312 = 2^25, down the page and, turned a quarter, to the left.
    const at = (where: string, depth: number): string =>
      plan(
        `  component c() {\n    wall id=w exterior thickness 240 { (0,0) (6000,0) }\n    room id=r at (0,0) size 6000x2000 label "R"\n    door garage at (3000,-300) width 3000 lift standard head ${depth}\n  }\n  place c() as p at ${where}`,
      );
    for (const where of ["(0,33550000)", "(-33550000,0) rotate 90"]) {
      expect(errors(at(where, 4312)), where).toEqual([]);
      expect(
        errors(at(where, 4313)).map(([c]) => c),
        where,
      ).toEqual(["E_OUT_OF_RANGE"]);
    }
  });

  it("a Plan JSON payload with `lift` and no `head` is read, and refused where the panel needs one", () => {
    for (const lift of ["standard", "high", "vertical"] as const) {
      const payload = planToJson(door("lift vertical")).json!;
      const o = payload.openings![0]! as { lift?: string; lift_high?: number };
      o.lift = lift;
      if (lift === "high") o.lift_high = 900;
      const { source } = planFromJson(payload);
      expect(source, lift).toContain(`lift ${lift}`);
      expect(
        errors(source!).map(([c]) => c),
        lift,
      ).toEqual(lift === "vertical" ? [] : ["E_DOOR_LIFT"]);
    }
  });

  it("a length past the model's range is refused, not drawn", () => {
    expect(errors(door("head 3500 lift high 1000000000000")).map(([c]) => c)).toEqual(["E_DOOR_LIFT"]);
  });
});

suite("clear_depth_mm: to the nearest wall face opposite", () => {
  const host = `  wall id=w exterior thickness 200 { (0,0) (6000,0) }\n  room id=r at (0,0) size 6000x2000 label "R"\n`;
  const clear = (other: string): number | undefined =>
    lifts(plan(`${host}${other}\n  door garage id=d on w at 3000 width 2000 lift standard head 2500`))[0]!
      .clear_depth_mm;

  it.each<[string, string, number | undefined]>([
    ["no wall opposite", "", undefined],
    // y = 6000 - x/2; the near face is 100·√1.25 = 111.803 up, and lowest at the jamb x = 4000: 4000 - 111.803 - 100.
    ["a slanted wall", `wall id=b exterior thickness 200 { (0,6000) (6000,3000) }`, 3788.197],
    // Centre (3000,0), inner radius 4900, at x = 4000: √(4900² - 1000²) = 4796.874, less 100.
    ["a wall curving away", `wall id=b exterior thickness 200 { (0,4000) arc (6000,4000) radius 5000 }`, 4696.874],
    // Centre (3000,8000), outer radius 5100: 8000 - 5100 - 100 at its middle, between the jambs.
    ["a wall curving in", `wall id=b exterior thickness 200 { (0,4000) arc (6000,4000) radius 5000 cw }`, 2800],
    ["the end of a pier", `wall id=b partition thickness 100 { (3000,2000) (3000,3000) }`, 1900],
    ["a side wall flush with the jamb", `wall id=b partition thickness 100 { (4050,0) (4050,3000) }`, undefined],
    ["a wall that meets the door's own", `wall id=b partition thickness 100 { (3000,0) (3000,3000) }`, 0],
    ["a second skin against it", `wall id=b partition thickness 100 { (0,150) (6000,150) }`, 0],
    ["a second skin 5 mm off", `wall id=b partition thickness 100 { (0,155) (6000,155) }`, 5],
    [
      "a demolished wall in front of one that stays",
      `wall id=b partition thickness 100 status demolish { (0,3000) (6000,3000) }\n  wall id=c partition thickness 100 { (0,4000) (6000,4000) }`,
      3850,
    ],
  ])("%s", (_name, other, expected) => {
    expect(clear(other)).toBe(expected);
  });

  it("is the same whichever way the wall is drawn", () => {
    const back = `  wall id=w exterior thickness 200 { (6000,0) (0,0) }\n  room id=r at (0,0) size 6000x2000 label "R"\n  wall id=b exterior thickness 200 { (0,6000) (6000,3000) }\n  door garage id=d on w at 3000 width 2000 lift standard head 2500`;
    expect(lifts(plan(back))[0]!.clear_depth_mm).toBe(3788.197);
  });

  it("the total is one for the plan, and the top level repeats the lowest storey", () => {
    const storey = (k: number, walls: number): string =>
      `  level ${k} {\n    wall id=w${k} exterior thickness 200 { (0,0) (400000,0) }\n    for i in 0..100 { door garage on w${k} at 2000+i*3900 width 2000 lift standard head 2500 }\n    for i in 0..${walls - 1} { wall partition thickness 100 { (0,4000+i*200) (400000,4000+i*200) } }\n  }`;
    // 100 doors x 1500 walls x 4 edges = 600,000 reads each, so the second storey finds 400,000 left; the third needs 40,000.
    const s = describePlan(plan([storey(1, 1499), storey(2, 1499), storey(3, 99)].join("\n")));
    const at = (k: number) => s.levels![k]!.doors[99]!.lift;
    expect([at(0)?.clear_depth_mm, at(1)?.clear_depth_omitted, at(2)?.clear_depth_mm]).toEqual([3850, "budget", 3850]);
    expect(s.doors).toEqual(s.levels![0]!.doors);
  }, 30_000);

  it("past the plan's bound every door says so, and one read below it is measured", () => {
    // Each wall is one straight band of 4 edges, and each door reads every band.
    const doors = 100;
    const walls = MAX_CLEAR_DEPTH_READS / (4 * doors);
    const src = (n: number): string =>
      plan(
        `  wall id=w exterior thickness 200 { (0,0) (400000,0) }\n  for i in 0..${doors} { door garage on w at 2000+i*3900 width 2000 lift standard head 2500 }\n  for i in 0..${n - 1} { wall partition thickness 100 { (0,4000+i*200) (400000,4000+i*200) } }`,
      );
    const under = lifts(src(walls));
    expect(under).toHaveLength(doors);
    expect(new Set(under.map((l) => l!.clear_depth_mm))).toEqual(new Set([3850]));
    const over = lifts(src(walls + 1));
    expect(over).toHaveLength(doors);
    for (const l of over) expect([l!.clear_depth_mm, l!.clear_depth_omitted]).toEqual([undefined, "budget"]);
  }, 30_000);
});

suite("describe(), fmt and Plan JSON", () => {
  it("reports the clause, and nothing on a door without it", () => {
    expect(lifts(door("head 3500"))).toEqual([undefined]);
    // The walls are 5000 high: 1500 above the head.
    expect(lifts(door("head 3500 lift standard"))).toEqual([
      {
        kind: "standard",
        rises_mm: 0,
        overhead_depth_mm: 3500,
        clear_depth_mm: 8520,
        headroom_mm: 1500,
        headroom_to: "wall",
      },
    ]);
    expect(lifts(door("head 3500 lift high 1200"))).toEqual([
      {
        kind: "high",
        rises_mm: 1200,
        overhead_depth_mm: 2300,
        clear_depth_mm: 8520,
        headroom_mm: 1500,
        headroom_to: "wall",
      },
    ]);
    expect(lifts(door("head 3500 lift vertical"))).toEqual([
      {
        kind: "vertical",
        rises_mm: 3500,
        overhead_depth_mm: 0,
        clear_depth_mm: 8520,
        headroom_mm: 1500,
        headroom_to: "wall",
      },
    ]);
    // The default head is an assumption, so it is no figure of the door's.
    expect(lifts(door("lift vertical"))).toEqual([
      { kind: "vertical", overhead_depth_mm: 0, clear_depth_mm: 8520, headroom_omitted: "no-height" },
    ]);
  });

  it("fmt writes the clause before `head`, once, and changes no byte of the drawing", () => {
    for (const c of ["lift standard head 3500", "head 3500 lift high 600+600", "lift vertical"]) {
      const src = door(c);
      const once = format(src);
      expect(format(once)).toBe(once);
      expect(compile(once).svg).toBe(compile(src).svg);
    }
    expect(format(door("head 3500 lift high 600+600"))).toMatch(/wall shell lift high 600 ?\+ ?600 head 3500\n/);
  });

  it("round-trips through Plan JSON", () => {
    for (const c of ["head 3500 lift standard", "head 3500 lift high 1200", "head 3500 lift vertical"]) {
      const { json } = planToJson(door(c));
      const back = planFromJson(json!);
      expect(back.diagnostics, c).toEqual([]);
      expect(compile(back.source!, { noCache: true }).errors, c).toEqual([]);
      expect(lifts(back.source!), c).toEqual(lifts(door(c)));
      expect(panel(back.source!), c).toEqual(panel(door(c)));
    }
    // A door that writes no `head` has none in the payload either, so the default does not come home as the author's.
    const payload = planToJson(door("lift vertical")).json!;
    expect(payload.openings![0]).not.toHaveProperty("head");
    const bare = planFromJson(payload);
    expect(bare.diagnostics).toEqual([]);
    expect(bare.source).toMatch(/lift vertical\n/);
    expect(lifts(bare.source!)).toEqual([
      { kind: "vertical", overhead_depth_mm: 0, clear_depth_mm: 8520, headroom_omitted: "no-height" },
    ]);
    expect(planToJson(door("")).json!.openings![0]!.head).toBe(2100);
    const o = planToJson(door("head 3500 lift high 1200")).json!.openings![0]!;
    expect([o.lift, o.lift_high, o.head]).toEqual(["high", 1200, 3500]);
  });

  it("Plan JSON refuses a word that is none of the three, a length without `high`, and `high` without one", () => {
    const bad = (extra: object): string[] => {
      const { json } = planToJson(door("head 3500"));
      const doc = JSON.parse(JSON.stringify(json));
      Object.assign(doc.openings[0], extra);
      return planFromJson(doc).diagnostics.map((d) => d.message);
    };
    expect(bad({ lift: "low" })[0]).toContain("/openings/0/lift: expected ");
    expect(bad({ lift: "standard", lift_high: 5 })[0]).toContain("/openings/0/lift_high");
    expect(bad({ lift_high: 5 })[0]).toContain("/openings/0/lift_high");
    expect(bad({ lift: "high" })[0]).toContain("/openings/0/lift_high");
    expect(bad({ lift: "high", lift_high: 900 })).toEqual([]);
  });
});
