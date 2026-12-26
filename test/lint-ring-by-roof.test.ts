/**
 * `W_EXTERIOR_RING_OPEN` under the roof of a storey below (`src/lint/ring-by-roof.ts`): the line where that roof
 * meets the attic's floor closes the ring between two gables. The design's table row by row
 * (`docs/plans/product-roadmap/design/roof-across-storeys.md`, § "The ring closed by the roof"), each row in all
 * eight frames, then plans with a real opening that must keep a warning (`test/tables/ring-by-roof-plans.ts`).
 *
 * Proved able to fail, once each, by what it takes out of the module: the question whether a room is left out
 * (step 3) turns nine rows red, the missing gables, the hole, the uncut rooms and the mono-pitch among them; the
 * question whether another roof stands at the line, the two dormers and the two roofs that disagree; the question
 * whether open-air ground lies over it, the balcony and the terrace with no wall round them; the question
 * whose ceiling the roof is, the lantern.
 */
import { resolvePlan } from "../src/resolve-full.js";
import { describe as suite, expect, it } from "vitest";
import { openShells } from "../src/analyze/open-shell.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import { compile, describe, lint, lintWithCoverage, parse } from "../src/index.js";
import { type BuildingContext, buildLintContext } from "../src/lint/context.js";
import { MEETS_ROOF_MM, ringByRoof } from "../src/lint/ring-by-roof.js";
import { exteriorRingOpen } from "../src/lint/rules/enclosure.js";
import { LINT_RULES } from "../src/lint/rules/index.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";
import { roofsAbove } from "../src/lint/roofs-above.js";
import { lintStoreys } from "../src/lint/storeys.js";
import { makeVirtualWorld } from "../src/world.js";
import {
  ALSO_CLOSED,
  atticOf,
  cornerTerrace,
  divided,
  eastGable,
  eastWall,
  GABLES,
  gable,
  LEAN_TO,
  OPEN_END,
  placed,
  RETURNS_ALONE,
  RING_TABLE,
  roofless,
  STILL_OPEN,
  TWO_ROOFS,
} from "./tables/ring-by-roof-plans.js";
import { RING_GAPS } from "./tables/ring-by-roof-gaps.js";
import { edited } from "./tables/room-past-roof-plans.js";
import { settleWorkerRpc, yieldToEventLoop } from "./helpers/event-loop.js";

const CODE = "W_EXTERIOR_RING_OPEN";
const ROOM = 'room id=a at (0,1552) size 9000x3896 label "A" uses storage';
const ROWS = [...RING_TABLE, ...ALSO_CLOSED, ...STILL_OPEN];
const rowOf = (name: string): string => ROWS.find((r) => r.name === name)!.src;

/** The rule's findings on a plan that compiles. */
function of(src: string, modules?: Record<string, string>) {
  const opts = modules ? { world: makeVirtualWorld(modules) } : {};
  expect(compile(src, { ...opts, noCache: true }).errors).toEqual([]);
  return lint(src, opts).filter((d) => d.code === CODE);
}

/** The ends each message names, as `x,y` or `x,y x,y`. */
const endsOf = (found: readonly { message: string }[]): string[] =>
  found.map(({ message }) => {
    const line = /apart on the line ([xy]) (-?\d+), [xy] (-?\d+)–(-?\d+),/.exec(message);
    if (line) return [line[3], line[4]].map((v) => (line[1] === "x" ? `${line[2]},${v}` : `${v},${line[2]}`)).join(" ");
    const two = /apart from \((.*?)\) to \((.*?)\)/.exec(message);
    const at = two ? [two[1]!, two[2]!] : [/stops at \((.*?)\)/.exec(message)![1]!];
    return at.map((p) => p.replace(", ", ",")).join(" ");
  });
const NONE = { open: [], bare: [] };

/** How far each end named in the messages stops inside its line. */
const stops = (src: string, modules?: Record<string, string>): string[] =>
  of(src, modules)
    .flatMap((d) => d.message.match(/stops [\d.]+ mm inside it/g) ?? [])
    .sort();

/** The attic's lint context, with `building` over what the storeys give. */
function atticContext(src: string, skips: string[] = [], building: Partial<BuildingContext> = {}) {
  const { ir, levels, plan } = resolvePlan(src);
  const st = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm, { plan, roofs: roofsAbove })[1]!;
  return buildLintContext(st.ir, DEFAULT_RULESET, LINT_RULES, { ...st.building!, ...building }, (why, _room, cap) =>
    skips.push(cap ? `${why}: ${cap}` : why),
  );
}

// probe-ring-by-roof, seed 20007, trial 459. The shallower roof ends well before
// the steeper one's floor line, so looking for another roof only at that line misses it.
it("keeps the gap when two mono-pitches on the same ring give different floor lines", () => {
  const src = `plan "F" {
  units mm
  level 1 "Lower" height 2570 slab 250 {
    wall id=main exterior thickness 200 { (0,0) (7500,0) (7500,8500) (0,8500) close }
    room id=z at (0,0) size 7500x8500
    roof overhang 400 wall main rise up pitch 37 eaves 1250
    roof overhang 400 wall main rise up pitch 30 eaves 1250
  }
  level 2 "Attic" height 2100 {
    wall exterior thickness 400 { (0,1) (0,6701) }
    wall exterior thickness 400 { (0,7601) (0,8500) }
    wall exterior thickness 400 { (7000,0) (7000,6800) }
    wall exterior thickness 400 { (0,0) (7500,0) }
    room id=a at (0,0) size 7000x6848 label "a" uses storage
  }
}`;
  expect(of(src)).toHaveLength(1);
  expect(of(src.replace("height 2570 slab", "slab"))).toHaveLength(1);
  // At 8° the second plane never rises to this floor. Both declaration orders still conflict.
  expect(of(src.replace("pitch 30", "pitch 8"))).toHaveLength(1);
  expect(of(src.replace("pitch 37", "pitch 8").replace("pitch 30", "pitch 37"))).toHaveLength(1);
  expect(of(src.replace("    roof overhang 400 wall main rise up pitch 30 eaves 1250", ""))).toEqual([]);
  expect(of(src.replace("pitch 37", "pitch 29").replace("pitch 30", "pitch 37"))).toHaveLength(1);
  for (const turn of [90, 180, 270] as const) {
    const frame = placed(src, turn, true);
    expect(of(frame.src, frame.modules)).toHaveLength(1);
  }
});

suite("the ring closed by the roof", () => {
  it.each(ROWS.map((r) => [r.name, r] as const))("%s", (name, { src, open, bare }) => {
    const gaps = RING_GAPS[name] ?? NONE;
    expect(of(src)).toHaveLength(open);
    expect(endsOf(of(src))).toEqual(gaps.open);
    // Without the roof the same walls leave every gap the roof closes.
    const without = exteriorRingOpen.check(atticContext(src, [], { roofs: () => undefined }));
    expect(without).toHaveLength(bare);
    expect(endsOf(without)).toEqual(gaps.bare);
    expect(open <= bare).toBe(true);
  });

  it("under a room that stands on roofs of a storey between, alone or together, the roof further down closes nothing", () => {
    const on = (roofs: string) =>
      edited(
        atticOf(gable(0, 1552, 5448), gable(9000, 1552, 5448), ROOM),
        ["height 2570 slab 250", "height 2170 slab 250"],
        [
          "  level 3 ",
          `  level 3 "Mid" height 400 slab 200 {\n    room id=mid at (0,3000) size 9000x1000\n${roofs}  }\n  level 4 `,
        ],
      );
    // 172.2 at the most, under the 400 of its storey.
    const deck = (x0: number, x1: number) =>
      `    roof polygon (${x0},0) (${x1},0) (${x1},7000) (${x0},7000) rise down pitch 1 eaves 50\n`;
    expect(of(on(""))).toEqual([]);
    expect(of(on(deck(0, 4500)))).toEqual([]);
    const whole = of(on(deck(0, 9000)));
    expect(whole.length).toBeGreaterThan(0);
    expect(of(on(deck(0, 4500) + deck(4500, 9000))).map((d) => d.message)).toEqual(whole.map((d) => d.message));
  });

  const FRAMES = [0, 90, 180, 270].flatMap((r) => [false, true].map((m) => [r as 0 | 90 | 180 | 270, m] as const));
  it.each(FRAMES)(
    "every row placed at rotate %d, mirror %s: the same gaps, at the same distances",
    (rotate, mirror) => {
      for (const { name, src, open } of ROWS) {
        const { src: turned, modules } = placed(src, rotate, mirror);
        expect(of(turned, modules), name).toHaveLength(open);
        expect(stops(turned, modules), name).toEqual(stops(src));
      }
    },
    60_000,
  );

  it("reports only the holes a gable leaves between the two eaves, with the exact walls that close them", () => {
    for (const to of [3900, 4100]) {
      const src = atticOf(gable(0, 1552, 3000), gable(0, to, 5448), gable(9000, 1552, 5448), ROOM);
      const found = of(src);
      expect(endsOf(found)).toEqual([`0,3000 0,${to}`]);
      const wall = /`(wall exterior [^`]+)`/.exec(found[0]!.hints!.join(" "))![1]!;
      expect(of(edited(src, ["    room id=a ", `    ${wall}\n    room id=a `]))).toEqual([]);
    }
  });

  it("names the missing east gable's free end on the same gap that turns the corner, with and without a roof", () => {
    const src = cornerTerrace({ east: "" });
    for (const s of [src, roofless(src)]) {
      const found = of(s);
      expect(endsOf(found)).toEqual(["0,1552 4500,1552", "0,5448 4500,5448", "4500,3600 4500,4500"]);
      expect(found[1]!.message).toContain("along the room outline to the wall end at (9000, 3000)");
      expect(found[1]!.hints!.join(" ")).not.toContain("wall exterior thickness");
    }
    expect(of(cornerTerrace({ west: "" }))[0]!.message).toContain("wall end at (4500, 1552)");
    expect(of(cornerTerrace())).toEqual([]);
  });

  const threeRooms = `plan "T" {
  units mm
  wall exterior thickness 200 { (0,0) (0,1500) }
  wall exterior thickness 200 { (0,2400) (0,4000) }
  wall exterior thickness 200 { (4500,0) (4500,4000) }
  wall exterior thickness 200 { (7000,40) (7000,3960) }
  room id=a at (0,0) size 4500x4000
  room id=b at (4500,0) size 2500x4000
  room id=c at (7000,0) size 2000x4000
}`;

  it("attaches each end to the adjacent pair on a run with two gaps", () => {
    const found = of(
      edited(threeRooms, ["(0,0) (0,1500)", "(0,600) (0,1500)"], ["(0,2400) (0,4000)", "(0,2400) (0,3200)"]),
    );
    expect(endsOf(found)).toEqual(["0,1500 0,2400", "4500,0 7000,40", "4500,4000 7000,3960"]);
    expect(found[1]!.message).toContain("wall end at (0, 600)");
    expect(found[2]!.message).toContain("wall end at (0, 3200)");
  });

  const outline = (edge: string) =>
    edited(threeRooms, ["at (0,0) size 4500x4000", `polygon (0,0) (4500,0) (4500,4000) ${edge}`]);
  for (const [shape, src] of [
    ["a straight side", threeRooms],
    ["a 1 mm kink", outline("(2000,4001) (0,4000)")],
    ["a curve", outline("arc (0,4000) radius 20000")],
  ] as const) {
    it.each([false, true])(`names adjacent ends along the outline with ${shape} (mirror %s)`, (mirror) => {
      const found = mirror
        ? of(
            'plan "Mirror" {\n  units mm\n  import "t.arch" as t\n  level 1 {\n    place t() as g at (0,0) mirror x\n  }\n}',
            { "t.arch": src },
          )
        : of(src);
      expect(endsOf(found)).toEqual([
        "0,1500 0,2400",
        mirror ? "-7000,40 -4500,0" : "4500,0 7000,40",
        mirror ? "-7000,3960 -4500,4000" : "4500,4000 7000,3960",
      ]);
      for (const d of found) expect([d.message, ...d.hints!].join(" ")).not.toContain("corner");
      expect(found[0]!.message).not.toContain("continues");
      for (const [i, y] of [
        [1, 0],
        [2, 4000],
      ] as const) {
        expect(found[i]!.message).toContain(
          `The same gap continues along the room outline to the wall end at (0, ${y}).`,
        );
        expect(found[i]!.hints).toContain("Close the gap along the room outline, up to that free end.");
      }
    });
  }

  it("keeps the eaves closed when another free end lies along their straight outline", () => {
    const src = atticOf(
      gable(0, 1552, 3000, 200),
      gable(0, 3900, 5448, 200),
      gable(4500, 1552, 5448, 200),
      gable(7000, 1592, 5408, 200),
      'room id=a at (0,1552) size 4500x3896 label "A" uses storage',
      'room id=b at (4500,1552) size 2500x3896 label "B" uses storage',
    );
    expect(endsOf(of(src))).toEqual(["0,3000 0,3900"]);
    const bare = of(roofless(src));
    expect(endsOf(bare)).toEqual(["0,3000 0,3900", "4500,1552 7000,1592", "4500,5448 7000,5408"]);
    expect(bare[1]!.message).toContain("wall end at (0, 1552)");
    expect(bare[2]!.message).toContain("wall end at (0, 5448)");
  });

  it("names both free ends when the same gap turns at both ends", () => {
    const found = of(`plan "Two corners" {
  units mm
  wall exterior thickness 200 { (0,0) (9000,0) }
  wall exterior thickness 200 { (3500,0) (3500,4000) }
  wall exterior thickness 200 { (5500,0) (5500,4000) }
  room id=a at (0,0) size 3500x4000
  room id=b at (3500,0) size 2000x4000
  room id=c at (5500,0) size 3500x4000
}`);
    expect(endsOf(found)).toEqual(["3500,4000 5500,4000"]);
    expect(found[0]!.message).toContain("wall ends at (0, 0) and (9000, 0)");
    expect(found[0]!.hints).toContain("Close the gap along the room outline, up to those free ends.");
  });

  it("keeps both eaves beside a slit or a second break that the rooms do not see", () => {
    const west = [gable(0, 1552, 3000), gable(0, 3900, 5448)];
    const slit = atticOf(gable(0, 1552, 3000), gable(0, 3500, 5448), gable(9000, 1552, 5448), ROOM);
    expect(endsOf(of(slit))).toEqual(["0,1552 9000,1552", "0,5448 9000,5448"]);
    expect(lint(slit).filter((d) => d.code === "W_WALL_END_SHORT")).toHaveLength(1);
    // Probe 30007/1320 and 20007/1296 reduced. Only one of the two centreline breaks has a warning.
    const capped = atticOf(...west, gable(9000, 1552, 3050), gable(9000, 3350, 5448), ROOM);
    const inset = atticOf(
      ...west,
      gable(9000, 1552, 5200),
      gable(9000, 6100, 7000),
      edited(ROOM, ["(0,1552) size 9000x3896", "(0,1952) size 9000x3096"]),
    );
    expect(endsOf(of(capped))).toEqual(["0,1552 9000,1552", "0,3000 0,3900", "0,5448 9000,5448"]);
    expect(endsOf(of(inset))).toEqual(["0,1552 9000,1552", "0,3000 0,3900", "0,5448 9000,5200"]);
  });

  it("does not bridge the open high side of a mono-pitch between returns (probe 10007/888)", () => {
    const src = edited(
      atticOf(
        "wall exterior thickness 100 { (600,1352) (0,1352) (0,7000) (600,7000) }",
        "wall exterior thickness 100 { (8400,0) (9000,0) (9000,7000) (8400,7000) }",
        edited(ROOM, ["3896", "5448"]),
      ),
      ["ridge x pitch 37 eaves 1250 ceiling 1150 flat 2240", "rise down pitch 37 eaves 1250"],
    );
    expect(endsOf(of(src))).toEqual(["600,1352 8400,0", "600,7000 8400,7000"]);
  });

  it("keeps each hole and requires the roof and the repaired walls to enclose the whole storey", () => {
    const src = rowOf("a hole in one gable");
    const east = (wall: string) => edited(src, [gable(9000, 1552, 5448), wall]);
    const gap = "0,3000 0,3900";
    const both = east(`${gable(9000, 1552, 2800)}\n    ${gable(9000, 3650, 5448)}`);
    expect(endsOf(of(both))).toEqual([gap, "9000,2800 9000,3650"]);
    const two = edited(src, [gable(0, 3900, 5448), `${gable(0, 3900, 4400)}\n    ${gable(0, 4950, 5448)}`]);
    expect(endsOf(of(two))).toEqual([gap, "0,4400 0,4950"]);
    for (const cw of ["", " cw"]) {
      const arc = east(`wall exterior thickness 400 { (9000,1552) arc (9000,5448) radius 20000${cw} }`);
      expect(endsOf(of(arc))).toEqual([gap]);
    }
    // At 1851 the drawn cap is within the existing 100 mm. At 1852 it misses.
    expect(endsOf(of(east(gable(9000, 1851, 5448))))).toEqual([gap]);
    expect(endsOf(of(east(gable(9000, 1852, 5448))))).toEqual(["0,1552 9000,1852", gap, "0,5448 9000,5448"]);
    for (const open of [
      roofless(src),
      edited(src, ["ridge x", "rise up"]),
      edited(src, ["at (0,1552) size 9000x3896", "at (0,0) size 9000x7000"]),
      edited(src, [ROOM, `${ROOM}\n    outdoor deck at (3000,1552) size 3000x1448`]),
    ])
      expect(endsOf(of(open))).toEqual(["0,1552 9000,1552", gap, "0,5448 9000,5448"]);
  }, 30_000);

  it("keeps both gable findings in every frame", () => {
    for (const [turn, mirror] of FRAMES) {
      const move = (s: string) => {
        const { src, modules } = placed(s, turn, mirror);
        return of(src, modules);
      };
      const hole = move(rowOf("a hole in one gable"));
      expect(hole).toHaveLength(1);
      expect(hole[0]!.message).toContain("900 mm apart");
      let [x, y] = [mirror ? -9000 : 9000, 3000];
      for (let r = 0; r < turn; r += 90) [x, y] = [-y, x];
      const corner = move(cornerTerrace({ east: "" }));
      expect(corner).toHaveLength(3);
      expect(corner.filter((d) => d.message.includes(`(${x + 1300}, ${y - 700})`))).toHaveLength(1);
    }
  }, 30_000);

  it("a gap between two rooms with open-air ground over it stays open, in every frame", () => {
    // The roof line is whole and every gable meets it: the gap alone is left. Without the deck it is inside.
    for (const deck of ["(4000,2900) size 1000x1100", "(4400,3300) size 200x300"]) {
      const src = divided(true, `outdoor deck at ${deck}`);
      for (const [rotate, mirror] of FRAMES) {
        const { src: turned, modules } = placed(src, rotate, mirror);
        const found = of(turned, modules);
        expect(found).toHaveLength(1);
        expect(found[0]!.message).toContain("900 mm apart");
      }
    }
    expect(of(divided(true))).toEqual([]);
  }, 60_000);

  it("a deck in the gap, over no room, or up to the wall's face, keeps the warning in every frame", () => {
    const cross = [gable(0, 1552, 5448), gable(4500, 1552, 3000), gable(4500, 3900, 5448), gable(9000, 1552, 5448)];
    const a = 'room id=a at (0,1552) size 4500x3896 label "A" uses storage';
    const [a1, a2] = ["a1 at (0,1552) size 4500x1748", "a2 at (0,3600) size 4500x1848"].map(
      (r) => `room id=${r} uses storage`,
    );
    const right = ["b1 at (4500,1552) size 4500x1748", "b2 at (4500,3600) size 4500x1848"].map(
      (r) => `room id=${r} uses storage`,
    );
    const plans = [
      [...cross, a1!, a2!, ...right, "outdoor deck at (0,3300) size 9000x300"],
      [...cross, a, ...right, "outdoor deck at (4700,3300) size 4300x300"],
    ];
    for (const lines of plans)
      for (const [rotate, mirror] of FRAMES) {
        const { src: turned, modules } = placed(atticOf(...lines), rotate, mirror);
        expect(of(turned, modules).some((d) => d.message.includes("900 mm apart"))).toBe(true);
      }
  }, 60_000);

  it("changes only this warning: the summary still says no exterior ring closes, and gives no area", () => {
    const src = rowOf("gables on the line");
    expect(of(src)).toEqual([]);
    const bare = edited(src, ["height 2570 slab 250", "slab 250"]);
    const attic = (s: string) => JSON.stringify(describe(s).levels!.find((l) => l.level === 3)!.totals);
    expect(attic(src)).toContain('"gross_internal_area_omitted":"no-closed-exterior-ring"');
    expect(attic(src)).toBe(attic(bare));
  });

  it("the 100 mm are this rule's own: `wallGapMm` moves nothing", () => {
    expect(MEETS_ROOF_MM).toBe(100);
    for (const name of ["100 mm gables ending 140 mm inside the line", "100 mm gables ending 151 mm inside the line"])
      for (const wallGapMm of [null, 10, 400])
        expect(lint(rowOf(name), { ruleset: { wallGapMm } }).filter((d) => d.code === CODE)).toHaveLength(
          of(rowOf(name)).length,
        );
  });

  it("the parsed plan is not touched, and a second run says the same", () => {
    for (const { src } of ROWS) {
      const before = JSON.stringify(parse(src).plan);
      const first = lint(src);
      expect(lint(src)).toEqual(first);
      expect(JSON.stringify(parse(src).plan)).toBe(before);
    }
  }, 30_000);
});

suite("a whole gable missing: no warning, and no evidence that the storey is closed", () => {
  const shells = (src: string, storey: number) => {
    const { levels, ir } = resolvePlan(src);
    const ctx = buildLintContext(levels[storey]?.ir ?? ir!, DEFAULT_RULESET, LINT_RULES);
    const read = openShells({ walls: ctx.ir.walls, segs: ctx.wallSegs, rooms: ctx.rooms, rects: ctx.roomRects });
    if ("refused" in read) throw new Error(read.refused);
    return read;
  };

  it.each(GABLES.map((r) => [r.name, r] as const))("%s", (name, { src, ends, bare, open }) => {
    // The candidates come from the walls, the same with the roof and without it; the roof only takes away.
    expect([shells(src, 1).ends.length, shells(roofless(src), 1).ends.length]).toEqual([ends, ends]);
    expect(of(roofless(src))).toHaveLength(bare);
    expect(of(src)).toHaveLength(open);
    const gaps = RING_GAPS[name] ?? NONE;
    expect([endsOf(of(src)), endsOf(of(roofless(src)))]).toEqual([gaps.open, gaps.bare]);
    // Neither count says a ring closes: `describe()` counts written walls alone and says none does.
    for (const s of [src, roofless(src)]) {
      const attic = describe(s).levels!.find((l) => l.level === 3)!;
      expect(JSON.stringify(attic.totals)).toContain('"gross_internal_area_omitted":"no-closed-exterior-ring"');
    }
  });

  it("the same in every frame", () => {
    for (const { name, src, bare, open } of GABLES)
      for (const [rotate, mirror] of [0, 90, 180, 270].flatMap((r) =>
        [false, true].map((m) => [r as 0 | 90 | 180 | 270, m] as const),
      ))
        for (const [s, n] of [
          [src, open],
          [roofless(src), bare],
        ] as const) {
          const { src: turned, modules } = placed(s, rotate, mirror);
          expect(of(turned, modules), name).toHaveLength(n);
        }
  }, 60_000);

  it("one straight exterior wall alone is no shell, the rest left out by mistake or on purpose", () => {
    const missing = GABLES.find((r) => r.bare === 0)!.src;
    for (const [src, storey] of [
      [missing, 1],
      [OPEN_END, 1],
      [LEAN_TO, 0],
    ] as const) {
      const { levels, ir } = resolvePlan(src);
      const walls = (levels[storey]?.ir ?? ir!).walls.filter((w) => w.category === "exterior");
      expect(walls.map((w) => w.points.length)).toEqual([2]);
      const { runs, ends } = shells(src, storey);
      expect([runs, ends]).toEqual([[], []]);
      expect(of(src)).toEqual([]);
    }
  });

  it("a gable alone that writes short returns is not one straight line: it warns", () => {
    for (const src of [RETURNS_ALONE, roofless(RETURNS_ALONE)]) expect(of(src).length).toBeGreaterThan(0);
  });

  it("beside an exterior cross wall it warns, but for one along no room's edge and one the roof closes with", () => {
    const [west, cross] = [gable(0, 1552, 5448), gable(4500, 1552, 5448)];
    const half = (id: string, x: number) => `room id=${id} at (${x},1552) size 4500x3896 label "${id}" uses storage`;
    expect(of(atticOf(west, cross, half("a", 0), half("b", 4500)))).toHaveLength(2);
    // One room runs through under the cross wall.
    expect(of(atticOf(west, cross, ROOM))).toEqual([]);
    // The only room ends at it, and the roof closes the two gaps.
    const closed = atticOf(west, cross, half("a", 0));
    expect(of(closed)).toEqual([]);
    expect(of(roofless(closed))).toHaveLength(2);
  });

  it("the end 1000 mm shorter is too far inside the line for its distance to be given", () => {
    // The line is y 5941.70 and the end at y 7200: 1258.3 mm inside, 1048.3 mm as drawn (half of 420 mm further).
    const shorter = GABLES.find((r) => r.name === "the east gable 1000 mm shorter at one end")!.src;
    const said = of(shorter).map((d) => d.message);
    expect(said[0]).toBe(
      "The exterior walls do not close: their ends stop 11543 mm apart from (0, 6200) to (11500, 7200), centreline to " +
        "centreline on level 3. No wall joins them, so the shell encloses no floor and counts in no gross internal area.",
    );
    for (const m of said) expect(m).not.toContain("inside it");
    // Drawn to within 1000 mm of the line it is given, a millimetre further in it is not.
    const at = (y: number) => stops(eastGable(gable(11500, y, 10140, 420)));
    expect(at(7151)).toEqual(["stops 1209.3 mm inside it"]);
    expect(at(7152)).toEqual([]);
  });
});

suite("what the warning says", () => {
  it("an end that stops short of the line: how far, and where the line is", () => {
    const [d, ...more] = of(rowOf("gables 1 m short of the line"));
    expect(more).toHaveLength(1);
    // 2552 − 1551.70.
    expect(d!.message).toBe(
      "The exterior walls do not close: their ends stop 9000 mm apart on the line y 2552, x 0–9000, centreline to " +
        "centreline on level 3. No wall joins them, so the shell encloses no floor and counts in no gross internal area. " +
        "The roof of level 2 meets this floor on the line y 1551.7, and the end at (0, 2552) stops 1000.3 mm inside it " +
        "and the end at (9000, 2552) stops 1000.3 mm inside it.",
    );
    expect(d!.hints![0]).toBe(
      "Carry the wall on to the line y 1551.7, where the roof comes down to the floor and closes the storey. A wall " +
        "that ends within 100 mm plus half its own thickness of the line, or past it, counts as meeting the roof.",
    );
    expect(d!.fixes).toBeUndefined();
    // Following the hint is quiet: 1652 is 100.3 mm inside, and half of the 400 mm wall's thickness is allowed for.
    expect(of(atticOf(gable(0, 1652, 5348), gable(9000, 1652, 5348), ROOM))).toEqual([]);
    // The hint's own limit, 100 mm plus half of 400: 299.3 mm inside is quiet, 300.3 mm is not.
    expect(of(atticOf(gable(0, 1851, 5149), gable(9000, 1851, 5149), ROOM))).toEqual([]);
    expect(of(atticOf(gable(0, 1852, 5148), gable(9000, 1852, 5148), ROOM))).not.toEqual([]);
  });

  it("ends on the line and a room past it: which room keeps the ring open", () => {
    for (const d of of(rowOf("gables on the line, the room still written 7000 deep"))) {
      expect(d.message).not.toContain("inside it");
      expect(d.hints![0]).toMatch(
        /^The roof of level 2 meets this floor on the line y (1551\.7|5448\.3) and would close the gap there, but .* leave floor of "A" outside: end the room at the line/,
      );
    }
  });

  it("a missing gable: the roof is not said to close a gap that runs from one line to the other", () => {
    const found = of(rowOf("both gables missing, eaves walls only"));
    expect(found).toHaveLength(2);
    for (const d of found) expect(`${d.message} ${d.hints!.join(" ")}`).not.toContain("roof");
  });

  it("under two roofs, an end is measured against its nearest line", () => {
    // 9052 − 8551.70; the same ends are 3603.7 past the other roof's line.
    const said = of(TWO_ROOFS).map((d) => d.message);
    expect(said).toHaveLength(2);
    expect(said[0]).toContain(
      "on the line y 8551.7, and the end at (0, 9052) stops 500.3 mm inside it and the end at (9000, 9052) stops 500.3 mm inside it.",
    );
  });

  it("the edges of a hole do not point at the line, and nothing is said of it there", () => {
    const src = atticOf(gable(0, 1552, 2000), gable(0, 2900, 5448), gable(9000, 1552, 5448), ROOM);
    const said = of(src).map((d) => d.message);
    expect(said).not.toEqual([]);
    expect(said.join(" ")).not.toContain("inside it");
  });

  it("a plan no roof is carried over reads as it did", () => {
    for (const d of of(rowOf("a lower storey with no written height"))) {
      expect(`${d.message} ${d.hints!.join(" ")}`).not.toContain("roof");
    }
  });
});

suite("an end alone on the eaves, its gap running to a wall's face", () => {
  it("is closed by the roof only as far as the roof goes", () => {
    // The roof's line ends over the ring's gable at x 9000, and the storey stays open to the south.
    const src = (x: number) =>
      atticOf(
        gable(0, 1552, 5448, 200),
        `wall exterior thickness 200 { (${x},1000) (${x + 2000},1000) (${x + 2000},6000) (${x},6000) close }`,
        `wall exterior thickness 200 { (${x},5448) (6000,5448) }`,
        `room id=a at (0,1552) size ${x}x3896 label "A" uses storage`,
        `room id=b at (${x},1000) size 2000x5000 label "B" uses storage`,
      );
    for (const x of [9000, 9150]) expect(endsOf(of(src(x))), String(x)).toEqual(["0,5448 6000,5448"]);
    for (const x of [9300, 12000]) expect(endsOf(of(src(x))), String(x)).toEqual(["0,1552", "0,5448 6000,5448"]);
  });
});

suite("where a gable that runs past the line crosses it", () => {
  it("a crossing past the roof's own length does not carry the line there", () => {
    // The wall's end stands at x = 9000, over the wall below. It crosses the line at `x`, and the roof's line ends
    // at 9200, half a wall past the ring. From 9200 on nothing closes the storey between the end and the line.
    const round = (x: number) => eastWall(`(9000,500) (${x},500) (${x},5448) (9000,5448)`, x);
    const gaps = ["0,1552 9000,500", "0,5448 9000,5448"];
    for (const [x, open] of [
      [9150, []],
      [9300, gaps],
      [10000, gaps],
    ] as const)
      expect(endsOf(of(round(x))), String(x)).toEqual(open);
  });

  it("a crossing on an arc is not read: the line stops at the wall's end, and the warning stays", () => {
    const wall = (way: string) => eastWall(`(8000,500) ${way} (9000,5448)`, 8200);
    expect(of(wall("(9000,3500)"))).toEqual([]);
    expect(of(wall("arc (9000,3500) radius 20000"))).toHaveLength(1);
    expect(of(wall("arc (9000,3500) radius 20000 cw"))).toHaveLength(1);
  });
});

suite("past a budget: a coverage skip, and every warning stays", () => {
  const src = rowOf("gables on the line");
  const openOf = (ctx: ReturnType<typeof atticContext>) => {
    const open = openShells({ walls: ctx.ir.walls, segs: ctx.wallSegs, rooms: ctx.rooms, rects: ctx.roomRects });
    if ("refused" in open) throw new Error(open.refused);
    return open;
  };

  it("the roofs' own", () => {
    const skips: string[] = [];
    expect(exteriorRingOpen.check(atticContext(src, skips))).toEqual([]);
    expect(skips).toEqual([]);
    expect(exteriorRingOpen.check(atticContext(src, skips, { roofs: () => "budget" }))).toHaveLength(2);
    expect(skips).toEqual(["roof-line-budget"]);
  });

  it("the ends' against the lines: charged before it is read", () => {
    const ctx = atticContext(src);
    const open = openOf(ctx);
    expect(ringByRoof(ctx, open)).toMatchObject({ closed: true, left: [] });
    expect(ringByRoof(ctx, open, MAX_EVAL_STEPS - 1)).toBe("budget");
  });

  /** The steps `src` takes: the fewest left on the meter that are enough. */
  const cost = (src: string): number => {
    const ctx = atticContext(src);
    const open = openOf(ctx);
    let [lo, hi] = [0, 100_000];
    expect(typeof ringByRoof(ctx, open, MAX_EVAL_STEPS - hi)).toBe("object");
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (ringByRoof(ctx, open, MAX_EVAL_STEPS - mid) === "budget") lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };

  it("each corner past the line, each piece of open-air ground and each of its corners costs steps", () => {
    // A gable that runs on past the line for `n` corners: the walk back to the line takes one step a corner.
    const past = (n: number) => {
      const pts = Array.from({ length: n }, (_, i) => `(${9000 - (i % 2)},${1000 - (n - i) * 500})`);
      return eastWall(`${pts.join(" ")} (9000,5448)`, 9000);
    };
    expect(cost(past(21)) - cost(past(1))).toBeGreaterThanOrEqual(20);
    // Decks beside the house: each is read against both lines and against both ends of the gap between the rooms,
    // four readings of three steps.
    const decks = (n: number) =>
      divided(true, ...Array.from({ length: n }, (_, i) => `outdoor deck at (${20000 + i * 1000},0) size 900x900`));
    expect(cost(decks(100)) - cost(decks(0))).toBeGreaterThanOrEqual(1200);
    // One deck whose edge crosses the strip along the line at every corner.
    const teeth = (n: number) => {
      const edge = Array.from({ length: n }, (_, i) => `(${3000 + i * 10},${i % 2 ? 1500 : 1600})`);
      const deck = `outdoor deck polygon (3000,600) ${edge.join(" ")} (6900,600)`;
      return eastWall("(9000,1552) (9000,5448)", 9000, deck);
    };
    expect(cost(teeth(102)) - cost(teeth(2))).toBeGreaterThanOrEqual(200);
  }, 30_000);

  it("reading a gap whole, past ground on its wall's line, costs steps for each room again", () => {
    // Each room beside the house is read once for the end's own cap and, with the terrace on the line, once more for
    // the whole gap.
    const plan = (n: number) =>
      cornerTerrace({
        air: [
          "outdoor deck at (4500,1552) size 4500x1448",
          ...Array.from(
            { length: n },
            (_, i) => `room id=x${i} at (${30000 + i * 4000},0) size 3000x3000 uses storage`,
          ),
        ].join("\n    "),
      });
    const without = (n: number) => plan(n).replace("outdoor deck at (4500,1552) size 4500x1448", "");
    const grows = (of: (n: number) => string) => cost(of(41)) - cost(of(1));
    expect(grows(plan)).toBeGreaterThan(grows(without));
  }, 30_000);

  it("with ground on the wall's line, the end a gap faces is looked for, and the ground read again over the gap", () => {
    const deck = "outdoor deck at (4500,1552) size 4500x1448";
    /** What the terrace on the line adds to the growth of the cost from `few` to `many`. */
    const adds = (few: string, many: string) => {
      const grows = (air: string) =>
        cost(cornerTerrace({ air: `${air}${many}` })) - cost(cornerTerrace({ air: `${air}${few}` }));
      return grows(deck) - grows("");
    };
    // 280 more free ends beside a shed: each end of the gap reads them all once, at 14 reads a step.
    const ends = Array.from(
      { length: 140 },
      (_, i) => `wall exterior thickness 1 { (${40000 + i * 1000},0) (${40700 + i * 1000},0) }`,
    );
    const shed = "\n    room id=shed at (40000,0) size 140000x3000 uses storage";
    expect(adds(shed, `${shed}\n    ${ends.join("\n    ")}`)).toBeGreaterThanOrEqual(38);
    // 100 decks beside the house: each end of the gap clips them all once more, three steps a deck.
    const decks = Array.from({ length: 100 }, (_, i) => `outdoor deck at (${20000 + i * 1000},9000) size 900x900`);
    expect(adds("", `\n    ${decks.join("\n    ")}`)).toBeGreaterThanOrEqual(600);
  }, 30_000);

  it("the second reading's: the walls and the roof's pieces run under the caps of the first", () => {
    const ctx = atticContext(src);
    const open = openOf(ctx);
    const many = Array.from({ length: 2000 }, (_, i) => ({
      ...ctx.ir.walls[0]!,
      id: `m${i}`,
      points: [
        { x: 1000 * i, y: 90000 },
        { x: 1000 * i, y: 90500 },
      ],
    }));
    const crowded = { ...ctx, ir: { ...ctx.ir, walls: [...ctx.ir.walls, ...many] } };
    expect(ringByRoof(crowded, open)).toEqual({ refused: "too-much-work" });
  });

  it("the plan that reaches it in full: the skip names the cap, and the warnings stay", async () => {
    // Four runs of `lint`, 57 s together under coverage on the nightly runner (2026-12-25).
    await settleWorkerRpc();
    // A closed wall of `n` corners beside the house spends the joinery's contacts, one per corner; the walls alone
    // fit, and with the pieces of the roof they do not.
    const beside = (n: number): string => {
      const pts = Array.from({ length: n }, (_, i) => {
        const a = (2 * Math.PI * i) / n;
        return `(${Math.round(400000 + 300000 * Math.cos(a))},${Math.round(300000 * Math.sin(a))})`;
      });
      return edited(src, [
        "    room id=a ",
        `    wall exterior thickness 100 { ${pts.join(" ")} close }\n    room id=a `,
      ]);
    };
    const skipped = (s: string) =>
      lintWithCoverage(s)
        .coverage!.families.find((f) => f.family === "enclosure")!
        .skipped?.filter((k) => k.reason === "enclosure-budget")
        .map((k) => k.cap) ?? [];
    expect(of(beside(1590))).toEqual([]);
    await yieldToEventLoop();
    expect(skipped(beside(1590))).toEqual([]);
    await yieldToEventLoop();
    expect(of(beside(1598))).toHaveLength(2);
    await yieldToEventLoop();
    expect(skipped(beside(1598))).toEqual(["regions"]);
  }, 120_000);
});
