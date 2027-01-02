/**
 * A hint that gives a distance to move a piece holds when it is followed: the warning goes and no other comes
 * (cards RM9.1009 and RM9.1022). Each hint is followed by writing the piece where it says and reading the plan again.
 */
import { describe as suite, expect, it } from "vitest";
import { compile, type Diagnostic, lint, repair } from "../src/index.js";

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
      const line = src.slice(src.lastIndexOf("\n", d.span!.start) + 1).split("\n")[0]!;
      return `${d.code} ${/id=(\w+)/.exec(line)?.[1]}`;
    });
  const had = new Set(read(before));
  return read(after).filter((d) => !had.has(d));
}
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
