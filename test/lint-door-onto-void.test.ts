/**
 * `W_DOOR_ONTO_VOID` (product roadmap RM9.534): a door or cased opening whose floor in front, as wide as the opening and
 * 300 mm deep, lies on a `void` of its own storey.
 */
import { describe as suite, expect, it } from "vitest";
import { compile, type Diagnostic, lint } from "../src/index.js";
import { readFileSync } from "node:fs";
import type { LintContext } from "../src/lint/context.js";
import { doorOntoVoid, MAX_DOOR_VOID_STEPS } from "../src/lint/rules/door-onto-void.js";

const CODE = "W_DOOR_ONTO_VOID";
const of = (src: string): Diagnostic[] => lint(src).filter((d) => d.code === CODE);
/** Two rooms 5 m deep with `door` on the wall between them, whose right face is at x 4050. */
const plan = (rest: string, door = "door id=d on p at 2500 width 900"): string => `plan "V" {
  units mm
  wall id=s exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }
  wall id=p partition thickness 100 { (4000,0) (4000,5000) }
  room id=a at (0,0) size 4000x5000 label "Study"
  room id=b at (4000,0) size 4000x5000 label "Gallery"
  door id=front on a.left at center width 900
  ${door}
  ${rest}
}
`;
const hole = (x: number, y = 1000, h = 3000): string => `void id=v at (${x},${y}) size 2000x${h}`;

suite(CODE, () => {
  it("fires where the whole width opens onto the hole, on either side of the wall", () => {
    for (const src of [plan(hole(4050)), plan("void id=v at (1950,1000) size 2000x3000")]) {
      const [d, ...rest] = of(src);
      expect(rest).toEqual([]);
      expect(d!.severity).toBe("warning");
      expect(d!.message).toContain("across its whole width");
      expect(src.slice(d!.span!.start, d!.span!.end)).toContain("door id=d");
    }
  });

  it("fires where half of it does, and says how much", () => {
    expect(of(plan(hole(4050, 2500)))[0]!.message).toContain("across 450 mm of its 900 mm width");
    // Two holes that share a stretch are counted once.
    expect(of(plan(`${hole(4050, 2500)}\n  void id=w at (4050,2400) size 200x300`))[0]!.message).toContain(
      "across 550 mm of its 900 mm width",
    );
  });

  it("is silent for a hole 300 mm off, and for one with under 50 mm in the strip, to the millimetre", () => {
    expect(of(plan(hole(4350)))).toEqual([]);
    expect(of(plan(hole(4301)))).toEqual([]);
    expect(of(plan(hole(4300)))).toHaveLength(1);
    // The doorway is y 2050 to 2950.
    expect(of(plan(hole(4050, 2901, 1000)))).toEqual([]);
    expect(of(plan(hole(4050, 2900, 1000)))).toHaveLength(1);
  });

  it("reads a cased opening, a polygon void by its shape and a slanted wall by its own face", () => {
    expect(of(plan(hole(4050), "opening id=d on p at 2500 width 1200"))[0]!.message).toContain("The opening");
    // The box of this void covers the strip; the void itself stands 950 mm off there.
    const bay = "void id=v polygon (4050,0) (7000,0) (7000,4500) (5000,4500) (5000,1500) (4050,1500)";
    expect(of(plan(bay))).toEqual([]);
    const slant = (v: string): string => `plan "S" {
  units mm
  wall id=p partition thickness 100 { (0,0) (4000,4000) }
  door id=d at (2000,2000) width 900 wall p
  ${v}
}
`;
    // The face is 50 mm off the line and the strip ends 350 mm off it; the near corners are 212, 300 and 304 mm off.
    expect(of(slant("void at (2150,1650) size 200x200"))).toHaveLength(1);
    expect(of(slant("void at (2212,1588) size 200x200"))).toHaveLength(1);
    expect(of(slant("void at (2215,1585) size 200x200"))).toEqual([]);
  });

  it("clears once the hole leaves a landing, as the hint says", () => {
    expect(of(plan(hole(4050)))[0]!.hints![0]).toContain("leaves a landing");
    expect(of(plan(hole(5200)))).toEqual([]);
  });

  it("leaves the stair's own void to the stair rules", () => {
    const st = "stair id=st at (4050,2000) size 1000x2800 dir down";
    expect(of(plan(`void id=v at (4050,2000) size 1000x2800\n  ${st}`))).toEqual([]);
    // A gap beside the flight, up to a step wide.
    const gap = "stair id=st at (4250,2000) size 1000x2800 dir down";
    expect(of(plan(`void id=v at (4050,2000) size 1300x2800\n  ${gap}`))).toEqual([]);
    // An elevator's shaft drawn as a void.
    expect(of(plan("void id=v at (4050,1800) size 1500x1500\n  elevator id=l at (4050,1800) size 1500x1500"))).toEqual(
      [],
    );
  });

  it("still reads a void far larger than the stair in it, and another void beside a stair", () => {
    const far = "stair id=st at (6000,2000) size 1000x2800 dir down";
    expect(of(plan(`void id=v at (4050,100) size 3000x4800\n  ${far}`))).toHaveLength(1);
    const beside = "stair id=st at (4050,3000) size 1000x1900 dir down";
    expect(of(plan(`void id=v at (4050,1500) size 1000x1000\n  ${beside}`))).toHaveLength(1);
  });

  it("reads the voids of its own storey alone", () => {
    const body = (v: string): string => plan(v).split("\n").slice(2, -2).join("\n");
    const storeys = (one: string, two: string): string =>
      `plan "L" {\n  units mm\n  level 1 {\n${body(one)}\n  }\n  level 2 {\n${body(two)}\n  }\n}\n`;
    expect(of(storeys(hole(4050), "")).map((d) => d.level)).toEqual([1]);
    expect(of(storeys("", hole(4050))).map((d) => d.level)).toEqual([2]);
  });

  it("reads a turning stair by its flights, not by the box round them", () => {
    // The hole is drawn over the whole box, the notch the stair turns round included; a wall at y 2690 has a door onto it.
    const src = readFileSync("examples/turning-stair.arch", "utf8").replaceAll("\r\n", "\n");
    const well = /void id=well polygon .*/;
    expect(src).toMatch(well);
    const notch = (x: number, w: number): string =>
      src.replace(
        well,
        `void id=well at (${x},100) size ${w}x2540\n    wall id=q partition thickness 100 { (1100,2690) (2630,2690) }\n    door id=d at (1650,2690) width 900 wall q`,
      );
    const [d, ...rest] = of(notch(1100, 2530));
    expect(rest).toEqual([]);
    expect(d!.message).toContain("across its whole width");
    // Mirrored about x 1865, stair and all.
    const flip = notch(1100, 2530)
      .replace(
        /at \((2630|1100),(1100|100)\) size (1000|1530)x/g,
        (_, x, y, w) => `at (${3730 - Number(x) - Number(w)},${y}) size ${w}x`,
      )
      .replace("at (1650,2690) width 900", "at (2080,2690) width 900");
    expect(flip).toContain("flight at (100,1100)");
    expect(of(flip.replace("void id=well at (1100,100)", "void id=well at (100,100)")).map((x) => x.message)).toEqual([
      d!.message,
    ]);
    // Below the first flight itself the stairwell is the stair's.
    const past = notch(1100, 2530)
      .replace("(1100,2690) (2630,2690)", "(2580,2690) (3600,2690)")
      .replace("at (1650,2690) width 900", "at (3100,2690) width 700");
    expect(compile(past).diagnostics.filter((x) => x.severity === "error")).toEqual([]);
    expect(of(past)).toEqual([]);
  });

  it("names the hole with more of the opening, and says there is no floor to stand on", () => {
    const two = "void id=small at (4050,2050) size 500x200\n  void id=big at (4050,2250) size 500x700";
    const [d] = of(plan(two));
    expect(d!.hints![0]).toContain("`big`");
    expect(d!.message).toMatch(/so there is no floor to stand on there\.$/);
  });

  it("says so in the coverage report past its counted work, stairs in the hole included", { timeout: 60_000 }, () => {
    type Box = { at: { x: number; y: number }; size: { w: number; h: number } };
    const read = (n: number, y = 50): { found: number; skipped: string[] } => {
      const skipped: string[] = [];
      const host = { a: { x: 0, y: 0 }, b: { x: 2_000_000, y: 0 }, thickness: 100, wallId: "w", index: 0 };
      const hole = { kind: "void", id: "v", at: { x: 0, y }, size: { w: 2_000_000, h: 3000 } };
      const box = (i: number): Box => ({ at: { x: i * 800, y: 100 }, size: { w: 100, h: 1000 } });
      const ctx = {
        connectors: Array.from({ length: n }, (_, i) => ({
          kind: "opening",
          id: `o${i}`,
          at: { x: i * 800 + 400, y: 0 },
          width: 700,
          host,
        })),
        voids: [hole],
        verticals: Array.from({ length: n }, (_, i) => ({ kind: "elevator", id: `e${i}`, ...box(i) })),
        ir: { elements: [hole] },
        at: () => ({}),
        nameOf: () => "",
        skip: (why: string) => skipped.push(why),
      } as unknown as LintContext;
      return { found: doorOntoVoid.check(ctx).length, skipped };
    };
    // One long wall, one long hole, 2 400 runs in it and 2 400 openings on it.
    expect(2400 * 2400).toBeGreaterThan(MAX_DOOR_VOID_STEPS);
    expect(read(2400)).toEqual({ found: 0, skipped: ["door-void-budget"] });
    // Moved off the wall, no strip meets it and there is nothing to cut.
    expect(read(1900, 400)).toEqual({ found: 0, skipped: [] });
  });
});
