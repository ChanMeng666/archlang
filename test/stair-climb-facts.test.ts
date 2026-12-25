/**
 * Five small faults in what is said of a stair or a lift (product roadmap RM9.568): two stops that disagree on which
 * end is up, `dir up` where no storey is above, a stair with three left turns read as a right one, the riser of a
 * stair that passes a storey, and the gap round a lift car in its shaft.
 */
import { describe as suite, expect, it } from "vitest";
import { compile, type Diagnostic, describe, lint } from "../src/index.js";

const of = (src: string, code: string): Diagnostic[] => lint(src).filter((d) => d.code === code);
const sound = (src: string): string => {
  expect(compile(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return src;
};
const SHAFT = "W_SHAFT_FOOTPRINT_MISMATCH";
const DIR = "W_STAIR_DIR_MISMATCH";
const STEEP = "W_STAIR_TOO_STEEP";
const HIGH = "W_STAIR_RISER_TOO_HIGH";
const FLOOR = "W_FLOOR_UNASSIGNED";

/** Storeys, lowest first, each `[height, statements]`, numbered from `first`. */
const house = (storeys: Array<[number, string]>, head = "", first = 1): string =>
  sound(`plan "H" {
  units mm
${head}
${storeys
  .map(
    ([h, body], i) => `  level ${first + i} height ${h} {
    wall id=shell exterior thickness 200 { (0,0) (9000,0) (9000,8000) (0,8000) close }
    room id=r at (0,0) size 9000x8000 label "Hall" uses hall
    ${i === 0 ? "door id=f on shell at 18500 width 1000" : ""}
    ${body}
  }`,
  )
  .join("\n")}
}`);

const VOID = "void id=v at (3000,2000) size 1000x3400";
const AT = "at (3000,2000) size 1000x3400";

suite("two stops that put the top step at opposite ends", () => {
  const parts = (size: string, kind = "stair"): string =>
    `  component st() { ${kind} id=s at (0,0) size ${size} dir up }\n  component sd() { ${kind} id=s at (0,0) size ${size} dir down }`;
  const two = (lower: string, upper: string, size = "1000x3400", kind = "stair"): string =>
    house(
      [
        [2800, `place st() as a at ${lower}`],
        [2800, `place sd() as a at ${upper}\n    ${VOID}`],
      ],
      parts(size, kind),
    );

  it("is reported on the upper stop, whichever of the two is mirrored or turned", () => {
    for (const src of [
      two("(3000,5400) mirror y", "(3000,2000)"),
      two("(3000,2000)", "(3000,5400) mirror y"),
      two("(4000,5400) rotate 180", "(3000,2000)"),
      two("(3000,5400) mirror y", "(3000,2000)", "1000x3400", "escalator"),
    ]) {
      const found = of(src, SHAFT);
      expect(found.map((d) => d.level)).toEqual([2]);
      expect(found[0]!.message).toContain("climbs the other way");
      expect(found[0]!.hints![0]).toContain("the same `mirror` and `rotate`");
    }
  });

  it("is cleared by the hint, and by a frame that keeps the ends", () => {
    for (const src of [
      two("(3000,2000)", "(3000,2000)"),
      two("(3000,5400) mirror y", "(3000,5400) mirror y"),
      two("(3000,2000)", "(4000,2000) mirror x"),
      // A run across the page.
      two("(3000,2000)", "(3000,3000) mirror y", "3400x1000"),
    ])
      expect(of(src, SHAFT)).toEqual([]);
    expect(of(two("(3000,2000)", "(6400,2000) mirror x", "3400x1000"), SHAFT)).toHaveLength(1);
  });

  it("leaves a middle storey alone, whose own flight may climb back the other way", () => {
    const src = house(
      [
        [2800, "place st() as a at (3000,2000)"],
        [2800, `place st() as a at (3000,5400) mirror y\n    ${VOID}`],
        [2800, `place sd() as a at (3000,5400) mirror y\n    ${VOID}`],
      ],
      parts("1000x3400"),
    );
    expect(of(src, SHAFT)).toEqual([]);
  });
});

suite("a stair drawn `dir up` on its last stop", () => {
  const up = `stair id=a ${AT} dir up`;
  const down = `stair id=a ${AT} dir down\n    ${VOID}`;

  it("asks whether it is `dir down`, and judges no climb there", () => {
    const src = house([
      [2800, up],
      [3600, `${up}\n    ${VOID}`],
    ]);
    const [d, ...more] = of(src, DIR);
    expect(more).toEqual([]);
    expect(d!.level).toBe(2);
    expect(d!.message).toContain("there is no storey above");
    expect(d!.hints![0]).toContain("Is it `dir down`");
    expect([...of(src, STEEP), ...of(src, HIGH)]).toEqual([]);
    const facts = describe(src, { facts: ["stairs", "clearances"] });
    expect(facts.levels![1]!.stairs![0]).toMatchObject({ riser_omitted: "no-stop-above" });
    expect(facts.levels![1]!.stairs![0]).not.toHaveProperty("riser_mm");
    expect(facts.levels![1]!.clearances!.stairs![0]).not.toHaveProperty("min_run_mm");
    expect(facts.levels![0]!.stairs![0]).toMatchObject({ riser_mm: 215.385 });
    // Written as the hint says, nothing of the stair's is left to report.
    const fixed = lint(
      house([
        [2800, up],
        [3600, down],
      ]),
    );
    expect(fixed.filter((x) => /STAIR|SHAFT/.test(x.code!))).toEqual([]);
    // Or it goes on, as the second hint says: the climb is judged again.
    const on = house([
      [2800, up],
      [3600, `${up}\n    ${VOID}`],
      [2800, down],
    ]);
    expect(of(on, DIR)).toEqual([]);
    expect(of(on, STEEP).map((x) => x.level)).toEqual([2]);
  });

  it("says so of a storey with others above that do not draw it", () => {
    const src = house([
      [2800, up],
      [2800, `${up}\n    ${VOID}`],
      [2800, ""],
    ]);
    expect(of(src, DIR).map((d) => [d.level, d.message.includes("no storey above draws it")])).toEqual([[2, true]]);
  });

  it("says that a component shared by the storeys cannot be edited for one of them", () => {
    const shared = (dir: string): string =>
      house(
        [
          [2800, "st()"],
          [2800, `st()\n    ${VOID}`],
          [2800, `st()\n    ${VOID}`],
        ],
        `  component st() { stair id=a ${AT} dir ${dir} }`,
      );
    const [d, ...more] = of(shared("up"), DIR);
    expect(more).toEqual([]);
    expect(d!.level).toBe(3);
    expect(d!.hints!.join()).toContain("One statement draws this stair on several storeys");
    // Editing that statement moves the report to the storeys below, which say the same.
    const flipped = of(shared("down"), DIR);
    expect(flipped.map((x) => x.level)).toEqual([1, 2]);
    for (const x of flipped) expect(x.hints!.join()).toContain("One statement draws");
    // Written on each storey, as the hint says.
    const apart = house([
      [2800, up],
      [2800, `${up}\n    ${VOID}`],
      [2800, down],
    ]);
    expect(lint(apart).filter((x) => /STAIR|SHAFT/.test(x.code!))).toEqual([]);
    // The two lower storeys share a component and the top one has a statement of its own: nothing to take out.
    const own = house(
      [
        [2800, "st()"],
        [2800, `st()\n    ${VOID}`],
        [2800, `${up}\n    ${VOID}`],
      ],
      `  component st() { stair id=a ${AT} dir up }`,
    );
    expect(of(own, DIR).map((x) => [x.level, x.hints!.join().includes("One statement")])).toEqual([[3, false]]);
    // The storey between has its own: the top one still shares its statement with the lowest.
    const outer = house(
      [
        [2800, "st()"],
        [2800, `${up}\n    ${VOID}`],
        [2800, `st()\n    ${VOID}`],
      ],
      `  component st() { stair id=a ${AT} dir up }`,
    );
    expect(of(outer, DIR).map((x) => [x.level, x.hints!.join().includes("One statement")])).toEqual([[3, true]]);
  });

  it("reads storeys below the ground the same way", () => {
    const src = house(
      [
        [2800, up],
        [2800, `${up}\n    ${VOID}`],
      ],
      "",
      -1,
    );
    const [d, ...more] = of(src, DIR);
    expect(more).toEqual([]);
    expect([d!.level, d!.message.includes("it comes up from level -1")]).toEqual([0, true]);
    // A single run past level 0.
    const skip = house(
      [
        [2800, up],
        [2800, ""],
        [2800, down],
      ],
      "",
      -1,
    );
    const [s] = of(skip, STEEP);
    expect(s!.level).toBe(-1);
    expect(s!.message).toContain("the 5600 mm from level -1 to level 1");
    expect(s!.hints![0]).toContain("is not drawn on level 0.");
  });

  it("still judges a stair with one stop, and one on a one-storey plan", () => {
    const lone = house([
      [2800, ""],
      [3600, up],
    ]);
    expect(of(lone, DIR)).toEqual([]);
    expect(of(lone, STEEP)).toHaveLength(1);
    expect(of(house([[3600, up]]), STEEP)).toHaveLength(1);
  });

  it("leaves an up escalator alone", () => {
    const esc = "escalator id=a at (3000,1000) size 1000x6000 dir up";
    expect(
      of(
        house([
          [2800, esc],
          [2800, esc],
        ]),
        DIR,
      ),
    ).toEqual([]);
  });
});

suite("the whole turn of a stair", () => {
  // Flights and landings round a square well, turning left at each corner; a mirror turns them right.
  const well = (n: number, dir = "up", place = "at (0,0)"): string => {
    const pieces = [
      "flight at (3000,3000) size 1000x1120",
      "landing at (3000,2000) size 1000x1000",
      "flight at (1880,2000) size 1120x1000",
      "landing at (880,2000) size 1000x1000",
      "flight at (880,3000) size 1000x1120",
      "landing at (880,4120) size 1000x1000",
      "flight at (1880,4120) size 1100x1000",
    ].slice(0, 2 * n + 1);
    return sound(
      `plan "W" {\n  units mm\n  height 2800\n  component c() { stair id=s dir ${dir} width 1000 { ${pieces.join("; ")} } }\n  room id=r at (-9000,-9000) size 18000x18000 label "Hall" uses hall\n  place c() as p ${place}\n}`.replaceAll(
        "; ",
        "\n",
      ),
    );
  };
  const turn = (src: string): string | undefined => describe(src).verticals![0]!.turn;

  it("is the side it turned to, not the side its last flight lies on", () => {
    expect([1, 2, 3].map((n) => turn(well(n)))).toEqual(["left", "half", "left"]);
    expect([1, 2, 3].map((n) => turn(well(n, "up", "at (5000,0) mirror x")))).toEqual(["right", "half", "right"]);
    for (const r of [90, 180, 270]) expect(turn(well(3, "up", `at (0,0) rotate ${r}`))).toBe("left");
    // The same fact on the stop that comes down.
    expect(turn(well(3, "down"))).toBe("left");
  });

  it("takes a half-turn landing to the side the flight returns on", () => {
    // North, back south on the left over one landing, then a quarter left: three quarters to the left.
    const src = (dir: string, place: string): string =>
      sound(
        `plan "U" {\n  units mm\n  height 2800\n  component c() { stair id=s dir ${dir} width 1000 {\n flight at (3000,3000) size 1000x1400\n landing at (1800,2000) size 2200x1000\n flight at (1800,3000) size 1000x1400\n landing at (1800,4400) size 1000x1000\n flight at (2800,4400) size 1100x1000\n } }\n  room id=r at (-9000,-9000) size 18000x18000 label "Hall" uses hall\n  place c() as p ${place}\n}`,
      );
    for (const dir of ["up", "down"]) {
      expect(turn(src(dir, "at (0,0)"))).toBe("left");
      expect(turn(src(dir, "at (5000,0) mirror x"))).toBe("right");
    }
  });
});

suite("a stair that passes a storey", () => {
  const up = `stair id=a ${AT} dir up`;
  const down = `stair id=a ${AT} dir down\n    ${VOID}`;
  const skip = house([
    [2800, up],
    [3000, ""],
    [2800, down],
  ]);

  it("climbs to its next stop, in the fact, the clearances and the rules alike", () => {
    const facts = describe(skip, { facts: ["stairs", "clearances"] });
    expect(facts.levels![0]!.stairs![0]!.riser_mm).toBe(446.154); // 5800 / 13
    expect(facts.levels![0]!.clearances!.stairs![0]!.min_run_mm).toBe(5720); // 27 risers, 26 goings of 220
    const [d, ...more] = of(skip, STEEP);
    expect(more).toEqual([]);
    expect(d!.message).toContain("the 5800 mm from level 1 to level 3");
    expect(d!.hints![0]).toContain("`a` is not drawn on level 2.");
    expect(of(skip, HIGH)).toEqual([]);
  });

  it("is cleared by drawing it on the storey it passes, as the hint says", () => {
    const src = house([
      [2800, up],
      [2800, `${up}\n    ${VOID}`],
      [2800, down],
    ]);
    expect(lint(src).filter((d) => /STAIR|SHAFT/.test(d.code!))).toEqual([]);
  });

  it("is quiet where the run is long enough for the whole climb", () => {
    const at = "at (3000,500) size 1000x7300";
    const src = house([
      [2800, `stair id=a ${at} dir up`],
      [2800, ""],
      [2800, `stair id=a ${at} dir down\n    void id=v ${at}`],
    ]);
    expect([...of(src, STEEP), ...of(src, HIGH)]).toEqual([]);
  });

  it("gives a landing no level, and says why", () => {
    const block = (dir: string): string =>
      `stair id=a dir ${dir} width 1000 {\n flight at (3000,4000) size 1000x2000\n landing at (3000,3000) size 1000x1000\n flight at (4000,3000) size 2000x1000\n }`;
    const facts = (between: string): unknown =>
      describe(
        house([
          [2800, block("up")],
          [2800, between],
          [2800, block("down")],
        ]),
        { facts: ["stairs"] },
      ).levels![0]!.stairs![0]!.landings[0];
    expect(facts("")).toMatchObject({ level_omitted: "skips-storey" });
    expect(facts(block("up"))).toMatchObject({ level_mm: 1400 });
  });
});

suite("the gap round a lift car in its shaft", () => {
  const shaft = (lift: string, core = "(2000,0) (2000,2200) (0,2200)", hall = "(2000,2200)"): string => {
    const [w, h] = hall.slice(1, -1).split(",");
    return sound(`plan "L" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
  wall id=core interior thickness 200 { ${core} }
  room id=hall polygon (${w},0) (8000,0) (8000,6000) (0,6000) (0,${h}) (${w},${h}) label "Hall" uses hall
  door id=front on shell at 16000 width 1000
  door id=ld sliding on core at ${Number(h) + 1000} width 900
  ${lift}
}`);
  };

  it("is no floor in no room, whatever the car leaves short of a place to stand", () => {
    for (const lift of [
      "elevator id=lift at (200,250) size 1600x1700",
      "elevator id=lift at (100,100) size 1500x1500",
      // Two cars side by side.
      "elevator id=a at (150,200) size 800x1700\n  elevator id=b at (1050,200) size 800x1700",
    ])
      expect(of(shaft(lift), FLOOR)).toEqual([]);
  });

  it("is still reported with no lift, with a stair, and where a person could stand beside the car", () => {
    expect(of(shaft(""), FLOOR)[0]!.hints!.join()).toContain("draw its stair or lift");
    expect(of(shaft("stair id=st at (200,150) size 900x1900 dir up"), FLOOR)).toHaveLength(1);
    const wide = (size: string): string =>
      shaft(`elevator id=lift at (100,100) size ${size}`, "(3500,0) (3500,2500) (0,2500)", "(3500,2500)");
    const [d] = of(wide("1600x1700"), FLOOR);
    expect(d!.hints!.join()).toContain("make the lift fill it");
    expect(d!.hints!.join()).not.toContain("draw its stair or lift");
    expect(of(wide("3300x2300"), FLOOR)).toEqual([]);
  });

  it("asks for the lift to be drawn as wide on every storey, and following that raises nothing", () => {
    // A shaft wider than the car on level 1; on level 2 the same car stands in the open hall.
    const lifts = (one: string, two: string): string => {
      const at = (size: string): string => `elevator id=lift at (100,100) size ${size}`;
      const shell = "wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }";
      return sound(`plan "L" {
  units mm
  level 1 {
    ${shell}
    wall id=core interior thickness 200 { (3500,0) (3500,2500) (0,2500) }
    room id=hall polygon (3500,0) (8000,0) (8000,6000) (0,6000) (0,2500) (3500,2500) label "Hall" uses hall
    door id=front on shell at 16000 width 1000
    door id=ld sliding on core at 3500 width 900
    ${at(one)}
  }
  level 2 {
    ${shell}
    room id=up at (0,0) size 8000x6000 label "Hall" uses hall
    ${at(two)}
  }
}`);
    };
    const [d] = of(lifts("1600x1700", "1600x1700"), FLOOR);
    expect(d!.hints!.join()).toContain("on every storey that draws the lift");
    // On level 1 alone the shaft is no longer plumb.
    expect(of(lifts("3300x2300", "1600x1700"), SHAFT)).toHaveLength(1);
    const both = lifts("3300x2300", "3300x2300");
    expect([...of(both, SHAFT), ...of(both, FLOOR)]).toEqual([]);
  });
});
