/**
 * Two ways a stair went unjudged (product roadmap RM9.533): drawn `dir down` on the storey it climbs from
 * (`W_STAIR_DIR_MISMATCH`), and arriving under a roof written on its own storey, which is read as one below is.
 */
import { describe as suite, expect, it } from "vitest";
import { compile, type Diagnostic, describe, lint, lintWithCoverage } from "../src/index.js";

const DIR = "W_STAIR_DIR_MISMATCH";
const LOW = "W_STAIR_HEADROOM_LOW";
const of = (src: string, code: string): Diagnostic[] => lint(src).filter((d) => d.code === code);
const RUN = "at (2500,2500) size 1000x1500";
/** Storeys, lowest first, each with the given statement in it. */
const storeys = (...runs: string[]): string =>
  `plan "D" {\n  units mm\n  height 2700\n${runs
    .map(
      (run, i) => `  level ${i + 1} {
    wall id=s exterior thickness 300 { (0,0) (6000,0) (6000,8000) (0,8000) close }
    room id=hall at (0,0) size 6000x8000 label "Hall" uses hall
    ${i === 0 ? "door on hall.left at 7000 from start width 1000 swing into hall\n    " : ""}${run}
  }
`,
    )
    .join("")}}\n`;

suite(DIR, () => {
  it("reports the lower stop, and the climb's own checks run once it is corrected", () => {
    const wrong = storeys(`stair id=st ${RUN} dir down`, `stair id=st ${RUN} dir down`);
    expect(of(wrong, DIR).map((d) => d.level)).toEqual([1]);
    expect(of(wrong, "W_STAIR_TOO_STEEP")).toEqual([]);
    const right = storeys(`stair id=st ${RUN} dir up`, `stair id=st ${RUN} dir down`);
    expect(of(right, DIR)).toEqual([]);
    expect(of(right, "W_STAIR_TOO_STEEP")).toHaveLength(1);
    expect(of(right, "W_STAIR_NO_VOID")).toHaveLength(1);
  });

  it("reports a middle storey whose stair goes on up, past a storey that does not draw it too", () => {
    const [up, down] = [`stair id=st ${RUN} dir up`, `stair id=st ${RUN} dir down`];
    expect(of(storeys(up, down, down), DIR).map((d) => d.level)).toEqual([2]);
    expect(of(storeys(up, up, down), DIR)).toEqual([]);
    expect(of(storeys(down, "", down), DIR)[0]!.message).toContain("on level 3");
    // The two drawn the wrong way round: the upper one goes `up` to no storey (RM9.568).
    expect(of(storeys(down, up), DIR).map((d) => d.level)).toEqual([1, 2]);
  });

  it("leaves escalators, lifts, lone runs and one-storey plans alone", () => {
    const esc = "escalator id=st at (2500,500) size 1000x6000 dir down";
    expect(of(storeys(esc, esc), DIR)).toEqual([]);
    const lift = "elevator id=st at (2500,2500) size 1500x1500";
    expect(of(storeys(lift, lift), DIR)).toEqual([]);
    expect(of(storeys(`stair id=st ${RUN} dir down`, ""), DIR)).toEqual([]);
    expect(of(storeys(`stair id=st ${RUN} dir down`), DIR)).toEqual([]);
  });

  it("reads a turning stair by the same rule", () => {
    const block = (dir: string): string =>
      `stair id=st dir ${dir} width 1000 {\n      flight at (1000,4000) size 1000x2000\n      landing at (1000,3000) size 1000x1000\n      flight at (2000,3000) size 2000x1000\n    }`;
    const src = storeys(block("down"), block("down"));
    expect(compile(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(of(src, DIR).map((d) => d.level)).toEqual([1]);
  });
});

/** A house with its roof written on the ground floor or on the attic floor, the stair's head at `y`. */
const attic = (
  on: 1 | 2,
  roof: (lift: number) => string,
  y = 1150,
  extra = "",
  x = 4000,
  stair = "1000x3300",
): string => {
  const at = `at (${x},${y}) size ${stair}`;
  const shell = "wall id=shell exterior thickness 300 { (0,0) (9000,0) (9000,8000) (0,8000) close }";
  return `plan "A" {
  units mm
  level 1 "Ground" height 2700 {
    ${shell}
    room id=hall at (0,0) size 9000x8000 label "Hall" uses hall
    door on hall.left at 7000 from start width 1000 swing into hall
    stair id=st ${at} dir up
    ${on === 1 ? roof(2700) : ""}
  }
  level 2 "Attic" height 2700 {
    ${shell}
    room id=land at (0,0) size 9000x8000 label "Studio" uses living
    window on land.left at center width 1500
    stair id=st ${at} dir down
    void ${at}
    ${on === 2 ? roof(0) : ""}
    ${extra}
  }
}
`;
};
const gable =
  (eaves: number, ceiling: number | null, pitch = 40, ridge = "ridge x"): ((up: number) => string) =>
  (up) =>
    `roof overhang 500 ${ridge} pitch ${pitch} eaves ${eaves + up}${ceiling === null ? "" : ` ceiling ${ceiling + up}`}`;
/** What the plan says of the stair's headroom: the fact, and the warning's figure. */
const reading = (src: string): { fact: unknown; said: string[] } => {
  expect(compile(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  const fact = (describe(src, { facts: ["stairs"] }).levels![1]!.stairs![0] as { under_roof?: Record<string, unknown> })
    .under_roof;
  const { roof_level: _, ...rest } = fact ?? {};
  return { fact: rest, said: of(src, LOW).map((d) => d.message.replace(/of level \d/, "of level N")) };
};

suite("a stair under its own storey's roof (RM9.533)", () => {
  it("has the figure the same roof gives written on the storey below", { timeout: 60_000 }, () => {
    const rows: [string, (up: number) => string, number?][] = [
      ["the card's", gable(900, 700)],
      ["flush lining", gable(900, 899)],
      ["lower walls", gable(400, 200)],
      ["shallow", gable(900, 700, 20)],
      ["single pitch", gable(900, 700, 25, "rise down")],
      ["no lining", gable(900, null)],
      ["high enough", gable(1900, 1700)],
      ["the ridge the other way", gable(900, 700, 40, "ridge y")],
      ["the head by the ridge", gable(900, 700), 3500],
    ];
    const said: number[] = [];
    for (const [name, roof, y] of rows) {
      const [below, own] = [reading(attic(1, roof, y)), reading(attic(2, roof, y))];
      expect(own, name).toEqual(below);
      expect(Object.keys(own.fact as object).length, name).toBeGreaterThan(0);
      said.push(own.said.length);
    }
    // Both answers are among them.
    expect(new Set(said)).toEqual(new Set([0, 1]));
    expect(reading(attic(2, gable(900, 700))).said[0]).toContain("with 1539.09 mm of headroom");
  });

  it("is not told to give the storey the roof it has, and clears once the stair is moved as told", () => {
    const own = of(attic(2, gable(900, 700)), LOW)[0]!;
    expect(own.hints!.join(" ")).not.toContain("its own `roof`");
    expect(of(attic(1, gable(900, 700)), LOW)[0]!.hints!.join(" ")).toContain("its own `roof`");
    expect(of(attic(2, gable(900, 700), 3500), LOW)).toEqual([]);
  });

  it("reads the storey's own roof before one below it", () => {
    const src = attic(1, gable(900, 700), 1150, gable(2400, 2300)(0));
    expect(of(src, LOW)).toEqual([]);
    expect(describe(src, { facts: ["stairs"] }).levels![1]!.stairs![0]!.under_roof).toMatchObject({ roof_level: 2 });
  });

  it("says where two roofs of the storey stand over the stair", () => {
    const src = attic(2, (up) => `${gable(900, 700)(up)}\n    ${gable(900, 700)(up)}`);
    expect(of(src, LOW)).toEqual([]);
    const stairs = lintWithCoverage(src).coverage!.families.find((f) => f.family === "stairs")!;
    expect((stairs.skipped ?? []).map((s) => s.reason)).toContain("stair-roof-unclear");
  });

  it("leaves a storey with no roof over the stair, and the lowest storey, as they were", () => {
    expect(reading(attic(2, () => "")).fact).toEqual({});
    const src = attic(2, gable(900, 700));
    expect(describe(src, { facts: ["stairs"] }).levels![0]!.stairs![0]!.under_roof).toBeUndefined();
  });
});
