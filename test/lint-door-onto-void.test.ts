/**
 * `W_DOOR_ONTO_VOID` (product roadmap RM9.534): a door or cased opening whose floor in front, as wide as the opening and
 * 300 mm deep, lies on a `void` of its own storey.
 */
import { describe as suite, expect, it } from "vitest";
import { type Diagnostic, lint } from "../src/index.js";
import type { LintContext } from "../src/lint/context.js";
import { doorOntoVoid, MAX_DOOR_VOID_PAIRS } from "../src/lint/rules/door-onto-void.js";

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

  it("is silent for a hole 300 mm off, and for one beside the doorway, to the millimetre", () => {
    expect(of(plan(hole(4350)))).toEqual([]);
    expect(of(plan(hole(4349)))).toEqual([]);
    expect(of(plan(hole(4348)))).toHaveLength(1);
    // The doorway is y 2050 to 2950.
    expect(of(plan(hole(4050, 2949, 1000)))).toEqual([]);
    expect(of(plan(hole(4050, 2948, 1000)))).toHaveLength(1);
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
    // The face is 50 mm off the line and the strip ends 350 mm off it; the near corners are 212 and 382 mm off.
    expect(of(slant("void at (2150,1650) size 200x200"))).toHaveLength(1);
    expect(of(slant("void at (2270,1530) size 200x200"))).toEqual([]);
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

  it("says so in the coverage report past its counted pairs", () => {
    // The lengths are read before any door or void is.
    const read = (voids: number): { found: Diagnostic[]; skipped: string[] } => {
      const skipped: string[] = [];
      const ctx = {
        connectors: new Array(1000),
        voids: new Array(voids),
        verticals: [],
        ir: { elements: [] },
        skip: (why: string) => skipped.push(why),
      } as unknown as LintContext;
      return { found: doorOntoVoid.check({ ...ctx, connectors: ctx.connectors.fill({} as never) }), skipped };
    };
    const most = MAX_DOOR_VOID_PAIRS / 2000;
    expect(read(most)).toEqual({ found: [], skipped: [] });
    expect(read(most + 1)).toEqual({ found: [], skipped: ["door-void-budget"] });
  });
});
