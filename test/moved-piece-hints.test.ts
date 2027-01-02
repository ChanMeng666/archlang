/**
 * A hint that gives a distance to move a piece holds when it is followed: the warning goes and no other comes
 * (cards RM9.1009 and RM9.1022). Each hint is followed by writing the piece where it says and reading the plan again.
 */
import { describe as suite, expect, it } from "vitest";
import { compile, type Diagnostic, lint, lintWithCoverage, repair, resolvePlan } from "../src/index.js";
import { buildLintContext } from "../src/lint/context.js";
import { takeOutline } from "../src/lint/outline-steps.js";
import { keepsExits } from "../src/lint/rules/doors.js";
import { furnClearDeclared } from "../src/lint/rules/furniture-relations.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";
import { lintStoreys } from "../src/lint/storeys.js";

type Pt = readonly [number, number];
const plan = (...body: string[]): string => `plan "Moves" {\n  units mm\n  ${body.join("\n  ")}\n}\n`;
const ring = (pts: readonly Pt[]): string => pts.map(([x, y]) => `(${x},${y})`).join(" ");
const shift = (pts: readonly Pt[], x: number, y: number): Pt[] => pts.map(([px, py]) => [px + x, py + y]);

function found(src: string): Diagnostic[] {
  expect(compile(src, { noCache: true }).errors, src).toEqual([]);
  return lint(src);
}
/** The warnings of `after` that `before` has not, each by its code and the piece or door it stands at. */
function gained(before: string, after: string): string[] {
  const read = (src: string): string[] =>
    found(src).map((d) => {
      if (!d.span) return d.code!;
      const line = src.slice(src.lastIndexOf("\n", d.span.start) + 1).split("\n")[0]!;
      return `${d.code} ${/id=(\w+)/.exec(line)?.[1]}`;
    });
  const had = new Set(read(before));
  return read(after).filter((d) => !had.has(d));
}
const skips = (src: string): string[] =>
  lintWithCoverage(src).coverage!.families.flatMap((f) => (f.skipped ?? []).map((s) => s.reason));
/** A wall of radius 1500 round (0,0), with its inner face at 1400: 1400 up from there at the middle of the 1200 mm
 *  doorway, 1265 at its jambs. So what it asks for ends 135 mm further down at a jamb, and is not measured between. */
const CURVE = [
  "wall id=w exterior thickness 200 { (1200,-900) arc (-1200,-900) radius 1500 ccw }",
  "door id=d1 at (0,-1500) width 1200 wall w swing in",
];
function random(seed: number) {
  let at = seed;
  const next = (): number => {
    at = (at * 48271) % 2147483647;
    return at / 2147483647;
  };
  return {
    pick: (lo: number, hi: number): number => lo + 50 * Math.floor(next() * ((hi - lo) / 50 + 1)),
    one: <T>(of: readonly T[]): T => of[Math.floor(next() * of.length)]!,
  };
}

suite("a piece past its `within` moves back only where that brings no warning (RM9.1009)", () => {
  const BED = "furniture bed id=b at (2000,2000) size 1400x1600 clear sides 750 allow side_table within 400";
  /** Beside the bed, 300 mm too far along it: it has to go 300 mm up the page. */
  const SHAPES: Record<string, Pt[]> = {
    rectangle: [
      [3450, 2300],
      [3850, 2300],
      [3850, 2700],
      [3450, 2700],
    ],
    outline: [
      [3450, 2300],
      [3850, 2300],
      [3850, 2700],
      [3650, 2700],
      [3650, 2500],
      [3450, 2500],
    ],
  };
  const table = (name: string, up = 0): string => {
    const pts = shift(SHAPES[name]!, 0, -up);
    return name === "outline"
      ? `furniture side_table id=t polygon ${ring(pts)}`
      : `furniture side_table id=t at (${pts[0]!.join()}) size 400x400`;
  };
  const back = (src: string): string | undefined =>
    found(src)
      .find((d) => d.code === "W_FURN_CLEAR_SIDES" && d.message.includes("reaches past"))!
      .hints!.find((h) => / back [\d.]+ mm/.test(h));

  // Each thing ends `to` up the page from y 2000, where the moved table's top edge is.
  const NEXT: [string, (to: number) => string, string][] = [
    ["a bench's front", (to) => `furniture bench id=o at (3400,${to - 900}) size 600x400 clear front 500`, "FRONT"],
    [
      "a bench's own right",
      (to) => `furniture bench id=o at (3400,${to - 900}) size 400x600 rotate 90 clear right 300`,
      "SIDES",
    ],
    [
      "a bench's corner",
      (to) => `furniture bench id=o at (2900,${to - 900}) size 400x400 clear front 500 clear right 600 clear corners`,
      "SIDES",
    ],
    [
      "the floor behind an island's stools",
      (to) =>
        `furniture island id=o at (3400,${to - 1900}) size 1800x700 seating bottom stools 3 overhang 300 clear behind 800`,
      "FRONT",
    ],
  ];
  for (const shape of Object.keys(SHAPES))
    it.each(NEXT)(`not into %s: ${shape}`, (_, next, code) => {
      const src = (to: number, up = 0): string => plan(BED, table(shape, up), next(to));
      expect(back(src(2000))).toBe('Move "t" back 300 mm toward the back of "b".');
      expect(gained(src(2000), src(2000, 300))).toEqual([]);
      expect(found(src(2000, 300)).map((d) => d.code)).not.toContain("W_FURN_CLEAR_SIDES");
      // 50 mm further in, and the move would bring the warning the hint now avoids.
      expect(gained(src(2050), src(2050, 300))).toContain(`W_FURN_CLEAR_${code} o`);
      expect(back(src(2050))).toBeUndefined();
      // What does not depend on the move is still offered.
      expect(found(src(2050)).find((d) => d.message.includes("reaches past"))!.hints![0]).toContain(
        "`allow side_table within 700`",
      );
    });

  const KITCHEN = [
    "wall id=e exterior thickness 100 { (0,0) (7000,0) (7000,5000) (0,5000) close }",
    'room id=r at (0,0) size 7000x5000 label "Kitchen"',
  ];

  it("not onto the floor inside an exit", () => {
    // The 914 mm inside the door end at 964: the table's top edge comes to 1000, or to 950.
    const src = (y: number, up = 0): string =>
      plan(
        ...KITCHEN,
        "door id=d at (3900,0) width 900 wall e",
        `furniture bed id=b at (2000,${y}) size 1400x1600 clear sides 750 allow side_table within 400`,
        `furniture side_table id=t at (3450,${y + 300 - up}) size 400x400`,
      );
    expect(back(src(1000))).toContain('"t" back 300 mm');
    expect(gained(src(1000), src(1000, 300))).toEqual([]);
    expect(gained(src(950), src(950, 300))).toEqual(["W_EXIT_APPROACH_BLOCKED d"]);
    expect(back(src(950))).toBeUndefined();
  });

  it("not onto the floor of an exit in a tight curve that is not measured", () => {
    // 914 mm inside the door end at -486 in the middle and at -351 by a jamb.
    const src = (to: number, up: number, more = ""): string =>
      plan(
        ...CURVE,
        'room id=r at (-1200,-1500) size 2400x2400 label "Hall"',
        `furniture bed id=b at (-1600,${to}) size 1000x1600 clear sides 750 allow side_table within 400`,
        `furniture side_table id=t at (-550,${to + 300 - up}) size 200x400`,
        more,
      );
    expect(back(src(-340, 0))).toContain('"t" back 300 mm');
    expect(skips(src(-340, 300))).not.toContain("curved-approach");
    expect(skips(src(-480, 0))).not.toContain("curved-approach");
    expect(gained(src(-480, 0), src(-480, 300))).toEqual([]);
    expect(skips(src(-480, 300))).toContain("curved-approach");
    expect(back(src(-480, 0))).toBeUndefined();
    // Not measured already, for the pot by the other jamb: the move takes nothing from that.
    const pot = "furniture plant id=p at (400,-480) size 190x50";
    expect(skips(src(-480, 0, pot))).toContain("curved-approach");
    expect(back(src(-480, 0, pot))).toContain('"t" back 300 mm');
  });

  it("says so where the pieces inside an exit could not be read", () => {
    const at = (x: number): string =>
      `furniture table id=t polygon (${x},400) (${x + 600},400) (${x + 600},800) (${x},800)`;
    const { ir, levels } = resolvePlan(plan(...KITCHEN, "door id=d at (3000,0) width 900 wall e", at(5000)));
    const read = (spent: boolean) => {
      const [storey] = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm);
      const skipped: string[] = [];
      const ctx = buildLintContext(storey!.ir, DEFAULT_RULESET, [], storey!.building, (reason) => skipped.push(reason));
      if (spent) takeOutline({ ...ctx, skip: () => {} })(1e9);
      const [piece] = ctx.furniture;
      const there = {
        ...piece!,
        at: { ...piece!.at, x: 200 },
        poly: piece!.poly!.map((p) => ({ ...p, x: p.x - 4800 })),
      };
      const near = { ...there, at: { ...there.at, x: 2700 }, poly: there.poly.map((p) => ({ ...p, x: p.x + 2500 })) };
      return {
        away: keepsExits(ctx, [piece!], [there]),
        before: [...skipped],
        near: keepsExits(ctx, [piece!], [near]),
        skipped,
      };
    };
    expect(read(false)).toEqual({ away: true, before: [], near: false, skipped: [] });
    expect(read(true)).toEqual({ away: true, before: [], near: false, skipped: ["hint-budget"] });
  });

  it("not where it leaves a hob without its worktop, or a fixture without its wall", () => {
    const src = (piece: string, up: number, ...more: string[]): string =>
      plan(
        ...KITCHEN,
        `furniture bed id=b at (2000,2000) size 1400x1600 clear sides 750 allow ${piece} within 400`,
        `furniture ${piece} id=t at (3450,${2300 - up}) size 500x600`,
        ...more,
      );
    const hob = [
      "furniture stove id=s at (3950,2500) size 600x600",
      "furniture counter id=c at (4550,2500) size 500x600",
    ];
    expect(back(src("counter", 0))).toContain('"t" back');
    const at = (up: number): string => src("counter", up, ...hob);
    expect(gained(at(0), at(500))).toContain("W_HOB_NO_LANDING s");
    expect(back(at(0))).toBeUndefined();
    const wall = "wall id=n interior thickness 100 { (3450,2950) (4500,2950) }";
    expect(gained(src("stove", 0, wall), src("stove", 500, wall))).toContain("W_FIXTURE_FLOATING t");
    expect(back(src("stove", 0, wall))).toBeUndefined();
  });

  it("files `hint-budget` where the move out of a corner was not checked", () => {
    const src = plan(
      "furniture bed id=b at (2000,2000) size 1400x1600 clear front 600 clear sides 600 clear corners",
      "furniture bench id=t at (3700,3900) size 400x400",
    );
    const { ir, levels } = resolvePlan(src);
    const read = (left: number) => {
      const [storey] = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm, { planSteps: { left } });
      const skipped: string[] = [];
      const ctx = buildLintContext(storey!.ir, DEFAULT_RULESET, [], storey!.building, (reason) => skipped.push(reason));
      return { hint: furnClearDeclared.check(ctx)[0]?.hints?.[0], skipped };
    };
    const all = read(1e6);
    expect(all.hint).toMatch(/^Move "t" \d+ mm/);
    expect(all.skipped).toEqual([]);
    let unchecked = 0;
    for (let left = 1; left < 400; left++) {
      const { hint, skipped } = read(left);
      if (hint === undefined || hint === all.hint) continue;
      unchecked++;
      expect(skipped, `${left}`).toContain("hint-budget");
    }
    expect(unchecked).toBeGreaterThan(0);
  });

  it("not where its statement draws another piece, or another piece faces it", () => {
    const body = `${BED}\n${table("rectangle")}`;
    expect(back(plan(`component c() {\n${body}\n}`, "place c() as u at (0,0)"))).toContain('"u.t" back 300 mm');
    expect(
      back(plan(`component c() {\n${body}\n}`, "place c() as u at (0,0)", "place c() as v at (9000,0)")),
    ).toBeUndefined();
    expect(back(plan(body, "furniture armchair at (5000,2100) size 700x700 facing t"))).toBeUndefined();
  });

  it("holds among random pieces", () => {
    const { pick, one } = random(11);
    const tally = { given: 0, held: 0 };
    for (let n = 0; n < 120; n++) {
      const shape = one(Object.keys(SHAPES));
      const more = Array.from({ length: 3 }, (_, i) =>
        one([0, 1, 2]) === 0
          ? `furniture island id=o${i} at (${pick(1500, 4500)},${pick(0, 1000)}) size 1800x700 seating ${one(["top", "bottom"])} stools 2 overhang 300 clear behind ${pick(300, 900)}`
          : `furniture bench id=o${i} at (${pick(2500, 4500)},${pick(0, 3200)}) size ${pick(300, 900)}x400 rotate ${one([0, 180])} ${one(["clear front 600", "clear sides 500", "clear front 500 clear sides 500 clear corners"])}`,
      );
      const src = (up: number): string => plan(BED, table(shape, up), ...more);
      const d = found(src(0)).find((w) => w.hints?.some((h) => h.startsWith('Move "t" back')));
      if (!d) {
        tally.held++;
        continue;
      }
      tally.given++;
      expect(d.hints![0]).toContain(" back 300 mm ");
      expect(gained(src(0), src(300)), src(0)).toEqual([]);
    }
    expect(Math.min(tally.given, tally.held)).toBeGreaterThan(15);
  });
});

suite("an outline in a doorway moves only where that brings no warning (RM9.1022)", () => {
  const WALL = "wall id=w interior thickness 100 { (0,0) (6000,0) }";
  const DOOR = "door id=d1 on w at 3000 width 900";
  /** Set 20 mm into the wall: nothing is left of the approach, and 300 mm would not clear it. */
  const TABLE: Pt[] = [
    [2600, 30],
    [3400, 30],
    [3400, 600],
    [2600, 600],
  ];
  const WAYS: Record<string, Pt> = { right: [1, 0], left: [-1, 0], "down the page": [0, 1], "up the page": [0, -1] };
  const src = (pts: readonly Pt[], ...more: string[]): string =>
    plan(WALL, DOOR, `furniture table id=t polygon ${ring(pts)}`, ...more);
  const hint = (of: string): string => found(of).find((d) => d.code === "W_DOORWAY_BLOCKED")!.hints![0]!;
  const told = (of: string): Pt | undefined => {
    const m = / ([\d.]+) mm (right|left|down the page|up the page)/.exec(of);
    return m ? [Number(m[1]) * WAYS[m[2]!]![0], Number(m[1]) * WAYS[m[2]!]![1]] : undefined;
  };

  it("takes the next move where the shortest meets another piece, and gives none where each does", () => {
    expect(hint(src(TABLE))).toBe('Move "table" 320 mm down the page, clear of the opening.');
    for (const next of [
      "furniture sofa id=o at (2400,800) size 1200x900",
      "furniture bench id=o at (2600,1400) size 800x400 rotate 180 clear front 490",
      "furniture island id=o at (2000,2000) size 2000x700 seating top stools 3 overhang 300 clear behind 700",
    ]) {
      const first = src(TABLE, next);
      expect(gained(first, src(shift(TABLE, 0, 320), next))).not.toEqual([]);
      expect(hint(first)).not.toContain("320 mm");
      const by = told(hint(first))!;
      expect(gained(first, src(shift(TABLE, ...by), next))).toEqual([]);
    }
    // Sofas on both sides of the wall, as long as it is: no way is free.
    const shut = [-2100, 800].map((y, i) => `furniture sofa id=o${i} at (-3000,${y}) size 12000x2000`);
    expect(
      hint(
        src(
          TABLE,
          ...shut,
          "furniture sofa id=p at (200,100) size 2300x600",
          "furniture sofa id=q at (3500,100) size 2300x600",
        ),
      ),
    ).toBe('Move "table" until it is clear of the opening.');
  });

  const ROOM = [
    "wall id=e exterior thickness 100 { (0,0) (6000,0) (6000,4000) (0,4000) close }",
    'room id=r at (0,0) size 6000x4000 label "Kitchen"',
    "door id=d1 at (3000,0) width 900 wall e",
  ];

  it("keeps out of the floor inside an exit", () => {
    const at = (by: Pt): string => plan(...ROOM, `furniture table id=t polygon ${ring(shift(TABLE, ...by))}`);
    expect(gained(at([0, 0]), at([0, 320]))).toEqual(["W_EXIT_APPROACH_BLOCKED d1"]);
    expect(hint(at([0, 0]))).toBe('Move "table" 850 mm right along the wall, clear of the opening.');
    expect(gained(at([0, 0]), at([850, 0]))).toEqual([]);
  });

  it("slides along a tight curve, where the floor past the approach is not measured", () => {
    const at = (x: number, w: number, y = -1200, room = ""): string =>
      plan(
        ...CURVE,
        room,
        `furniture table id=t polygon ${ring(
          shift(
            [
              [0, 0],
              [w, 0],
              [w, 300],
              [0, 300],
            ],
            x,
            y,
          ),
        )}`,
      );
    // 100 mm down the page ends the warning, and leaves the piece where nothing is known of it.
    expect(gained(at(400, 150), at(400, 150, -1100))).toEqual([]);
    expect(skips(at(400, 150, -1100))).toContain("curved-approach");
    expect(hint(at(400, 150))).toBe('Move "table" 200 mm right along the wall, clear of the opening.');
    expect(found(at(600, 150)).map((d) => d.code)).not.toContain("W_DOORWAY_BLOCKED");
    expect(skips(at(600, 150))).not.toContain("curved-approach");
    // Too wide to stand beside the doorway: it would be in the wall.
    const hall = 'room id=r at (-1200,-1500) size 2400x2400 label "Hall"';
    expect(hint(at(-250, 500, -1200, hall))).toBe('Move "table" until it is clear of the opening.');
  });

  it("leaves a hob its worktop", () => {
    // It ends 100 mm into the doorway: to the right it clears that, and the hob beside it has no landing there.
    const at = (by: number, ...hob: string[]): string => {
      const top: Pt[] = [
        [2000, 50],
        [2650, 50],
        [2650, 650],
        [2000, 650],
      ];
      return plan(...ROOM, `furniture counter id=t polygon ${ring(shift(top, by, 0))}`, ...hob);
    };
    const hob = ["furniture stove id=s at (1400,50) size 600x600", "furniture counter id=c at (900,50) size 500x600"];
    expect(hint(at(0, hob[1]!))).toContain("left along the wall");
    const wall = "furniture fridge id=c at (1400,50) size 600x600";
    expect(hint(at(0, wall))).toBe('Move "counter" 1450 mm right along the wall, clear of the opening.');
    expect(gained(at(0, ...hob), at(1450, ...hob))).toEqual(["W_HOB_NO_LANDING s"]);
    expect(hint(at(0, ...hob))).toBe('Move "counter" until it is clear of the opening.');
  });

  it("does not say `repair` moves an outline out of a door's swing", () => {
    const swing = (shape: string): string => plan(WALL, DOOR, `furniture table id=t ${shape}`);
    const line = (of: string): string =>
      found(of)
        .find((d) => d.code === "W_SWING_OBSTRUCTED")!
        .hints!.find((h) => h.startsWith("Move the door"))!;
    const outline = swing("polygon (2600,400) (3400,400) (3400,900) (2600,900)");
    expect(repair(outline).source).toBe(outline);
    expect(line(outline)).toBe("Move the door along its wall (`on <wall> at <pos>`), or the obstruction.");
    const box = swing("at (2600,400) size 800x500");
    expect(repair(box).source).not.toBe(box);
    expect(line(box)).toContain("repair");
  });

  it("holds among random pieces", () => {
    const { pick, one } = random(5);
    const tally = { given: 0, none: 0 };
    for (let n = 0; n < 120; n++) {
      const pts = shift(TABLE, pick(-500, 500), 0);
      const more = Array.from({ length: 5 }, (_, i) =>
        one([0, 1, 2]) === 0
          ? `furniture sofa id=o${i} at (${pick(0, 4500)},${pick(-2400, 2000)}) size ${pick(800, 2000)}x900`
          : `furniture bench id=o${i} at (${pick(0, 5500)},${pick(-2000, 2000)}) size ${pick(300, 900)}x400 rotate ${one([0, 180])} ${one(["clear front 600", "clear sides 500"])}`,
      );
      const first = src(pts, ...more);
      const blocked = found(first).find(
        (d) => d.code === "W_DOORWAY_BLOCKED" && d.hints![0]!.startsWith('Move "table"'),
      );
      if (!blocked) continue;
      const by = told(blocked.hints![0]!);
      if (!by) {
        expect(blocked.hints![0]).toBe('Move "table" until it is clear of the opening.');
        tally.none++;
        continue;
      }
      tally.given++;
      expect(gained(first, src(shift(pts, ...by), ...more)), first).toEqual([]);
    }
    expect(tally.given).toBeGreaterThan(15);
    expect(tally.none).toBeGreaterThan(3);
  });
});
