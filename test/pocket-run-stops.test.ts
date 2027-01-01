/**
 * What stops a pocket panel on its wall's straight run, besides the run's end (RM9.924, RM9.704 spans):
 * a thicker wall across the line stops it at that wall's near face, and a stretch of the run lower than
 * the door's head stops it where the low stretch begins. Read by `W_POCKET_RUN`, by the hints that name a
 * `pocket` door, and by the resolver's keep-outs (`src/host-spot.ts`).
 *
 * The plan: partition `a` (100 mm) from (4000,0) to (4000,2600), partition `b` carrying the line on to
 * (4000,5000), a door at (4000,2000), 800 mm wide, so its far jamb is at y 2400 and its panel needs 850 mm.
 */
import { describe as suite, expect, it } from "vitest";
import { applyFixes, compile, lint } from "../src/index.js";

type P = readonly [number, number];
const FRAMES = (
  [
    ["as drawn", 1, 0, 0, 1],
    ["turned 90", 0, -1, 1, 0],
    ["turned 180", -1, 0, 0, -1],
    ["turned 270", 0, 1, -1, 0],
    ["mirrored in x", -1, 0, 0, 1],
    ["mirrored in y", 1, 0, 0, -1],
    ["mirrored in the diagonal", 0, 1, 1, 0],
    ["mirrored in the other diagonal", 0, -1, -1, 0],
  ] as const
).flatMap(([name, a, b, c, d]) =>
  (
    [
      [0, 0],
      [7.7, 3.3],
    ] as const
  ).map(([dx, dy]) => ({
    name: `${name}, moved (${dx}, ${dy})`,
    at: ([x, y]: P) => `(${Number((a * x + b * y + dx).toFixed(4))},${Number((c * x + d * y + dy).toFixed(4))})`,
  })),
);
type Frame = (typeof FRAMES)[number];

interface Wall {
  id: string;
  from: P;
  to: P;
  thickness?: number;
  clauses?: string;
}
const A: Wall = { id: "a", from: [4000, 0], to: [4000, 2600] };
const B: Wall = { id: "b", from: [4000, 2600], to: [4000, 5000] };
const across = (thickness: number, clauses = ""): Wall => ({
  id: "x",
  from: [0, 2600],
  to: [8000, 2600],
  thickness,
  clauses,
});

/** The plan in a frame, each wall drawn from its first point or, `reversed`, from its last. The door
 *  always slides towards `b`: a slide side is read along the host as it is drawn. */
function plan(f: Frame, walls: readonly Wall[], reversed: boolean): string {
  const lines = walls.map((w) => {
    const [p, q] = reversed ? [w.to, w.from] : [w.from, w.to];
    return `  wall id=${w.id} ${w.id === "x" ? "exterior" : "partition"} thickness ${w.thickness ?? 100} ${w.clauses ?? ""} { ${f.at(p)} ${f.at(q)} }`;
  });
  return `plan "P" {
${lines.join("\n")}
  door id=k pocket at ${f.at([4000, 2000])} width 800 wall a slide ${reversed ? "left" : "right"}
}`;
}

/** The run each reading finds, or null where nothing is reported, over every frame and both writings. */
function expectRun(walls: readonly Wall[], available: number | null): void {
  for (const f of FRAMES)
    for (const reversed of [false, true]) {
      const src = plan(f, walls, reversed);
      const where = `${f.name}${reversed ? ", written backwards" : ""}\n${src}`;
      expect(
        compile(src).diagnostics.filter((d) => d.severity === "error"),
        where,
      ).toEqual([]);
      const found = lint(src).filter((d) => d.code === "W_POCKET_RUN");
      expect(
        found.map((d) => /only (\d+) mm is available/.exec(d.message)?.[1]),
        where,
      ).toEqual(available === null ? [] : [String(available)]);
    }
}

suite("what stops a pocket panel on a straight run", () => {
  it("control: same thickness, same height, nothing across or a thinner wall across", () => {
    expectRun([A, B], null);
    expectRun([A, B, across(100)], null);
  });

  it("a thicker wall across the joint, at its near face", () => {
    // The outer wall's near face is at y 2500, 100 mm past the jamb.
    expectRun([A, B, across(200)], 100);
  });

  it("the same wall across a partition written in one piece", () => {
    expectRun([{ ...A, to: [4000, 5000] }, across(200)], 100);
  });

  // Owner decision: the partition itself runs on unbroken past a wall that only ends on it.
  it.each([
    ["left", 0],
    ["right", 8000],
  ])("a thicker wall that only ends on the partition, from the %s, does not stop it", (_side, x) => {
    const butting: Wall = { id: "x", from: [x, 2600], to: [4000, 2600], thickness: 200 };
    expectRun([A, B, butting], null);
    expectRun([{ ...A, to: [4000, 5000] }, butting], null);
  });

  it("two thicker walls that end on it from both sides are one across it", () => {
    const half = (id: string, x: number): Wall => ({ id, from: [x, 2600], to: [4000, 2600], thickness: 200 });
    expectRun([A, B, half("x", 0), half("y", 8000)], 100);
  });

  it("the run's own end at a thicker wall across it, at that wall's near face", () => {
    expectRun([A, across(200)], 100);
    // At a wall of its own thickness the run still ends where it is drawn to.
    expectRun([A, across(100)], 200);
  });

  it("a wall lower than the door's head, where it begins", () => {
    expectRun([A, { ...B, clauses: "height 1000" }], 200);
    // As high as the head, and no lower, it takes the panel.
    expectRun([A, { ...B, clauses: "height 2100" }], null);
  });

  it("the thicker wall and the low one together: whichever comes first", () => {
    expectRun([A, { ...B, clauses: "height 1000" }, across(200)], 100);
  });
});

suite("the same stops in the resolver's keep-outs and in hints", () => {
  const rooms = (extra: string) => `plan "P" {
  room id=a at (0,0) size 4000x1100
  room id=b at (4000,0) size 4000x1100
  wall id=m partition thickness 100 { (4000,0) (4000,1100) }
  wall id=s exterior thickness 200 { (0,0) (8000,0) }
  ${extra}
  door id=k pocket between a and b at center width 1000 slide right
}`;
  const answer = (extra: string) => {
    const [d, ...rest] = compile(rooms(extra)).diagnostics.filter((x) => x.severity === "error");
    expect(rest).toEqual([]);
    expect(d!.code).toBe("E_OPENING_NIB");
    return d!.fixes?.[0]?.edits[0]?.newText;
  };
  it("the width a refused door is told to take", () => {
    expect(
      answer(
        "wall id=n partition thickness 100 { (4000,1100) (4000,4000) }\n  wall id=x partition thickness 100 { (0,1100) (8000,1100) }",
      ),
    ).toMatch(/^width \d+$/);
    expect(
      answer(
        "wall id=n partition thickness 100 { (4000,1100) (4000,4000) }\n  wall id=x exterior thickness 200 { (0,1100) (8000,1100) }",
      ),
    ).toBeUndefined();
    expect(
      answer(
        "wall id=n partition thickness 100 height 1000 { (4000,1100) (4000,4000) }\n  wall id=x partition thickness 100 { (0,1100) (8000,1100) }",
      ),
    ).toBeUndefined();
  });

  it("a hint offers `pocket` only where the panel has wall", () => {
    const swing = (b: string, x: string) => `plan "P" {
  wall id=a partition thickness 100 { (4000,1400) (4000,2600) }
  wall id=b partition thickness 100 ${b} { (4000,2600) (4000,5000) }
  ${x}
  door id=k at (4000,2000) width 800 wall a hinge left swing in
  furniture chest at (3300,1500) size 400x400
  furniture chest at (4300,1500) size 400x400
}`;
    const hints = (src: string) => {
      const d = lint(src).find((y) => y.code === "W_SWING_OBSTRUCTED");
      expect(d, src).toBeDefined();
      return d!.hints!.join("\n");
    };
    // 200 mm stands the other way, so only the run past the joint can take the panel.
    expect(hints(swing("", ""))).toMatch(/`door pocket[^`]* slide right[^`]*`|`slide right`/);
    expect(hints(swing("height 1000", ""))).not.toContain("pocket");
    expect(hints(swing("", "wall id=x exterior thickness 200 { (0,2600) (8000,2600) }"))).not.toContain("pocket");
  });

  it("every position offered for a pocket door, past an end or off the wall, leaves the panel its run", () => {
    const ways: Record<string, (f: Frame) => string> = {
      across: (f) => `wall id=x exterior thickness 200 { ${f.at([0, 2600])} ${f.at([8000, 2600])} }`,
      // It passes the line part-way along its arc, about 500 mm past the joint whichever way it bows.
      curved: (f) =>
        `wall id=x exterior thickness 200 { ${f.at([2500, 3100])} arc ${f.at([5500, 3100])} radius 20000 }`,
      low: () => "",
    };
    let offered = 0;
    for (const f of FRAMES)
      for (const [way, wall] of Object.entries(ways))
        for (const at of ["on a at 9000", `at ${f.at([3700, 2000])}`])
          for (const slide of ["left", "right"]) {
            const src = `plan "P" {
  wall id=a partition thickness 100 { ${f.at([4000, 0])} ${f.at([4000, 2600])} }
  wall id=b partition thickness 100 ${way === "low" ? "height 1000" : ""} { ${f.at([4000, 2600])} ${f.at([4000, 5000])} }
  ${wall(f)}
  door id=k pocket ${at} width 800 slide ${slide}
}`;
            const where = `${way}, ${f.name}\n${src}`;
            const fixes = compile(src).diagnostics.flatMap((d) => d.fixes ?? []);
            // Off the wall at y 2000 there is no room for a panel that slides towards the joint.
            if (!at.startsWith("on") && slide === "right") {
              expect(
                fixes.filter((x) => x.fixId === "door-off-wall"),
                where,
              ).toEqual([]);
              continue;
            }
            expect(fixes, where).toHaveLength(1);
            const fixed = applyFixes(src, fixes, { maxApplicability: "maybe-incorrect" }).output;
            expect(
              compile(fixed).diagnostics.filter((d) => d.severity === "error"),
              where,
            ).toEqual([]);
            expect(
              lint(fixed).filter((d) => d.code === "W_POCKET_RUN"),
              where,
            ).toEqual([]);
            offered++;
          }
    expect(offered).toBe(FRAMES.length * 3 * 3);
  });

  it("more wall is not suggested where a wall stands in the way", () => {
    const hints = (walls: readonly Wall[]) =>
      lint(plan(FRAMES[0]!, walls, false))
        .find((d) => d.code === "W_POCKET_RUN")!
        .hints!.join("\n");
    expect(hints([A])).toContain("lengthen the wall");
    expect(hints([A, B, across(200)])).not.toContain("lengthen the wall");
    expect(hints([A, { ...B, clauses: "height 1000" }])).not.toContain("lengthen the wall");
  });
});
