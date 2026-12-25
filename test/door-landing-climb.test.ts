/**
 * A door on a landing of a stair that climbs past a storey (card RM9.576).
 *
 * Who says how far a stair climbs: `climbRise` over `shaftNeighbours` (`src/lint/shaft-neighbours.ts`), the
 * nearest storey above that draws the stair's id. `lint()` judges the risers and the landings on it,
 * `describe --facts stairs` gives its riser, and the door's threshold is read from it here
 * (`landingsOnClimb`, `src/elements/door-landing.ts`). The 3D preview's half is
 * `packages/archlang-3d/test/stair-climb.test.ts`.
 *
 * The law for plans without such a stair: `test/door-landing-byte-identity.test.ts` and the corpus pins.
 */

import { describe as suite, expect, it } from "vitest";
import { resolvePlan } from "../src/resolve-full.js";
import { compile, describe, lint, type RDoor, type RStair } from "../src/index.js";
import { climbRise, shaftNeighbours } from "../src/lint/shaft-neighbours.js";
import { stairClimbs } from "../src/lint/shaft-climbs.js";
import { facesOf } from "../src/view/extrude.js";
import { drawnRisers, landingRise, risersBelow } from "../src/stair-rise.js";

const STAIR = (dir: string): string => `stair id=st dir ${dir} width 1000 {
      flight at (8300,2000) size 1000x1300
      landing at (8300,300) size 2260x1700
      flight at (9560,2000) size 1000x1300
    }`;
const SHELL = "wall id=n exterior thickness 300 { (7000,150) (11000,150) }\n    room id=r at (7000,300) size 4000x6000";
const DOOR = "door id=front at (9430,150) width 1010 wall n on st.landing swing inward";
const VOID = "void id=v at (8300,300) size 2260x3000";

/** Storeys from `levels[0]` up, each `[level, height]`; the stair is drawn on the first, on the last, and on
 *  those of `drawn` between. `wrap` writes one storey's body, so a component can turn or mirror it. */
function building(
  levels: ReadonlyArray<readonly [number, number]>,
  drawn: readonly number[] = [],
  wrap: (body: string, i: number) => { head?: string; body: string } = (body) => ({ body }),
  door = DOOR,
  shell = SHELL,
): string {
  const parts = levels.map(([level], i) => {
    const stop = i === 0 || i === levels.length - 1 || drawn.includes(level);
    const body = [shell, stop ? STAIR(i === levels.length - 1 ? "down" : "up") : VOID, i === 0 ? door : ""];
    return wrap(body.filter(Boolean).join("\n    "), i);
  });
  const heads = parts.map((p) => p.head ?? "").join("");
  const storeys = levels.map(
    ([level, height], i) => `  level ${level} height ${height} {\n    ${parts[i]!.body}\n  }\n`,
  );
  return `plan "P" {\n  units mm\n${heads}${storeys.join("")}}\n`;
}

const errorsOf = (src: string) => compile(src, { noCache: true }).diagnostics.filter((d) => d.severity === "error");

/** The door's threshold, and the landing of its stair as the one reading of the climb gives it. */
function read(src: string): { sill: number; head: number; cut: number; landing: number; rise: number } {
  const res = resolvePlan(src);
  const levels = res.levels.map((l) => ({ level: l.level, ir: l.ir }));
  const { ir } = levels[0]!;
  const door = ir.elements.find((e): e is RDoor => e.kind === "door")!;
  const v = ir.elements.find((e): e is RStair => e.kind === "stair")!;
  const rise = climbRise(v, ir, shaftNeighbours(levels)[0]!.get(v.id));
  const cut = ir.walls.flatMap((w) => w.openings).find((o) => o.ownerId === door.id)!;
  return {
    sill: door.sill!,
    head: door.head,
    cut: cut.sill ?? Number.NaN,
    landing: landingRise(risersBelow(v)[door.on!.landing - 1]!, rise, drawnRisers(v)),
    rise,
  };
}

suite("a door on a landing of a stair that climbs past a storey (card RM9.576)", () => {
  it("stands on the whole climb's landing: 2800 + 2800 with a landing half way is 2800, not 1400", () => {
    const src = building([
      [0, 2800],
      [1, 2800],
      [2, 2800],
    ]);
    expect(errorsOf(src)).toEqual([]);
    expect(read(src)).toEqual({ sill: 2800, head: 4900, cut: 2800, landing: 2800, rise: 5600 });
    expect(describe(src).doors![0]).toMatchObject({ on: { stair: "st", landing: 1 }, sill: 2800, head: 4900 });
    // The riser `describe --facts stairs` gives is of the same climb: six of them reach the landing.
    const fact = describe(src, { facts: ["stairs"] }).levels![0]!.stairs![0]!;
    expect(fact.riser_mm! * fact.landings[0]!.after_riser).toBeCloseTo(2800, 2);
  });

  it.each([
    [
      "past one storey",
      [
        [0, 2800],
        [1, 2800],
        [2, 2800],
      ],
      5600,
    ],
    [
      "past two",
      [
        [0, 2800],
        [1, 2800],
        [2, 2800],
        [3, 2800],
      ],
      8400,
    ],
    [
      "past storeys of other heights",
      [
        [0, 2600],
        [1, 3100],
        [2, 2800],
      ],
      5700,
    ],
    [
      "from a basement, below the datum storey",
      [
        [-2, 2350],
        [-1, 2500],
        [0, 2800],
      ],
      4850,
    ],
  ] as const)("reads the climb %s", (_name, levels, rise) => {
    const src = building(levels);
    expect(errorsOf(src)).toEqual([]);
    const got = read(src);
    expect(got.rise).toBe(rise);
    expect(got.sill).toBe(got.landing);
    expect(got.sill).toBe((6 * rise) / 12);
    expect(got.cut).toBe(got.sill);
    expect(got.head).toBe(got.sill + 2100);
  });

  it("keeps the storey's landing where the storey between draws the stair", () => {
    const levels = [
      [0, 2800],
      [1, 2800],
      [2, 2800],
    ] as const;
    const src = building(levels, [1]);
    expect(errorsOf(src)).toEqual([]);
    expect(read(src)).toEqual({ sill: 1400, head: 3500, cut: 1400, landing: 1400, rise: 2800 });
    // And where nothing above draws it at all: a stair on one storey climbs that storey.
    const alone = src.replaceAll("dir down", "dir up").replaceAll(STAIR("up"), "§").replace("§", STAIR("up"));
    expect(read(alone.replaceAll("§", VOID.replace("id=v", "id=v2")))).toMatchObject({ sill: 1400, rise: 2800 });
  });

  it("is the same under a turn and a mirror image of every storey", () => {
    const levels = [
      [0, 2800],
      [1, 2800],
      [2, 2800],
    ] as const;
    const plain = read(building(levels));
    for (const how of ["rotate 90", "rotate 180", "mirror x", "mirror y"]) {
      const src = building(levels, [], (body, i) => ({
        head: `  component k${i}() {\n    ${body}\n  }\n`,
        body: `place k${i}() as a at (20000,20000) ${how}`,
      }));
      expect(errorsOf(src), how).toEqual([]);
      const res = resolvePlan(src);
      const door = res.levels[0]!.ir.elements.find((e): e is RDoor => e.kind === "door")!;
      expect([door.sill, door.head], how).toEqual([plain.sill, plain.head]);
    }
  });

  it("draws the same plan as the door on the floor, on every page", () => {
    const src = building([
      [0, 2800],
      [1, 2800],
      [2, 2800],
    ]);
    const pages = (s: string) => compile(s, { noCache: true }).pages!.map((p) => p.svg);
    expect(pages(src)).toEqual(pages(src.replace(" on st.landing", "")));
  });

  it("gives the same answer when asked again, and to `lint`", () => {
    const src = building([
      [0, 2800],
      [1, 2800],
      [2, 2800],
    ]);
    const first = JSON.stringify(describe(src));
    expect(JSON.stringify(describe(src))).toBe(first);
    expect(JSON.stringify(lint(src))).toBe(JSON.stringify(lint(src)));
    expect(read(src).sill).toBe(2800);
  });

  it("refuses a doorway that the whole climb lifts past a wall's own `height`, each time it is asked", () => {
    const low = SHELL.replace("thickness 300", "thickness 300 height 2600");
    const short = `${DOOR} head 1000`;
    const levels = [
      [0, 2800],
      [1, 2800],
      [2, 2800],
    ] as const;
    // On the storey's own landing (1400) the head is at 2400, under the wall's 2600.
    expect(errorsOf(building(levels, [1], undefined, short, low))).toEqual([]);
    const src = building(levels, [], undefined, short, low);
    for (let k = 0; k < 2; k++) {
      const errs = errorsOf(src);
      expect(errs.map((d) => [d.code, d.level, d.message])).toEqual([
        [
          "E_OPENING_ABOVE_WALL",
          0,
          'Door "front" on "st.landing": its head is at 3800 mm but its host wall is only 2600 mm tall',
        ],
      ]);
      expect(errs[0]!.hints).toEqual(["Raise the host wall's own `height`."]);
      // At the clause, as the same refusal on the storey's own landing is (review m1).
      expect(src.slice(errs[0]!.span!.start, errs[0]!.span!.end)).toBe("on st.landing");
      expect([errs[0]!.instance, errs[0]!.component, errs[0]!.file]).toEqual([undefined, undefined, undefined]);
    }
  });

  it("names the instance and the component the door was placed from (review m1)", () => {
    const low = SHELL.replace("thickness 300", "thickness 300 height 2600");
    const placed = (body: string, i: number) => ({
      head: `  component k${i}() {\n    ${body}\n  }\n`,
      body: `place k${i}() as wing at (20000,20000)`,
    });
    const src = building(
      [
        [0, 2800],
        [1, 2800],
        [2, 2800],
      ],
      [],
      placed,
      `${DOOR} head 1000`,
      low,
    );
    const [err, ...more] = errorsOf(src);
    expect(more).toEqual([]);
    expect([err!.code, err!.level, err!.instance, err!.component]).toEqual(["E_OPENING_ABOVE_WALL", 0, "wing", "k0"]);
    expect(src.slice(err!.span!.start, err!.span!.end)).toBe("on st.landing");
  });
});

suite("the late refusal, where it is written and how often (review round 2)", () => {
  const three = [
    [0, 2800],
    [1, 2800],
    [2, 2800],
  ] as const;
  const low = SHELL.replace("thickness 300", "thickness 300 height 2600");

  it("names the file an imported component's door is written in (13)", () => {
    const bodies = [
      [low, STAIR("up"), `${DOOR} head 1000`],
      [SHELL, VOID],
      [SHELL, STAIR("down")],
    ];
    const lib = `plan "lib" {\n  units mm\n${bodies.map((x, i) => `  component k${i}() {\n    ${x.join("\n    ")}\n  }\n`).join("")}}\n`;
    const storeys = bodies.map((_, i) => `  level ${i} height 2800 {\n    place k${i}() as wing at (0,0)\n  }\n`);
    const src = `plan "P" {\n  units mm\n  import "lib/ground.arch": k0, k1, k2\n${storeys.join("")}}\n`;
    const world = { read: (p: string) => (p.endsWith("ground.arch") ? lib : null) };
    const errs = compile(src, { world, noCache: true }).diagnostics.filter((d) => d.severity === "error");
    expect(errs.map((d) => [d.code, d.file, d.instance, d.component])).toEqual([
      ["E_OPENING_ABOVE_WALL", "lib/ground.arch", "wing", "k0"],
    ]);
    // The span is measured in that file.
    expect(lib.slice(errs[0]!.span!.start, errs[0]!.span!.end)).toBe("on st.landing");
  });

  it("is the only report where the storey's own landing was already too high for the wall (12)", () => {
    // On its own storey's landing (1400) the head is at 3500, over the wall's 2600: that was reported first, and
    // again at the whole climb's landing once its hint was followed. One report, with the heights the door has.
    const src = building(three, [], undefined, DOOR, low);
    const errs = errorsOf(src);
    expect(errs.map((d) => d.message)).toEqual([
      'Door "front" on "st.landing": its head is at 4900 mm but its host wall is only 2600 mm tall',
    ]);
    expect(errs[0]!.hints).toEqual(["Raise the host wall's own `height`."]);
    expect(src.slice(errs[0]!.span!.start, errs[0]!.span!.end)).toBe("on st.landing");
    // Each time it is asked.
    expect(errorsOf(src).map((d) => d.message)).toEqual(errs.map((d) => d.message));
    // The stair stopping on the storey between is the storey's own landing: the first report, as it always was.
    expect(errorsOf(building(three, [1], undefined, DOOR, low)).map((d) => d.message)).toEqual([
      'Door "front" on "st.landing": its head is at 3500 mm but its host wall is only 2600 mm tall',
    ]);
  });
});

suite("the climb the core gives a reader outside it (stairClimbs, review m2)", () => {
  const three = [
    [0, 2800],
    [1, 2800],
    [2, 3000],
  ] as const;
  const climbs = (src: string) =>
    stairClimbs(resolvePlan(src).levels.map((l) => ({ level: l.level, ir: l.ir }))).map((m) => [...m]);

  it("is climbRise, storey by storey: the storey arrived on and the height to its floor", () => {
    expect(climbs(building(three))).toEqual([[["st", { to: 2, rise: 5600 }]], [], []]);
    expect(climbs(building(three, [1]))).toEqual([
      [["st", { to: 1, rise: 2800 }]],
      [["st", { to: 2, rise: 2800 }]],
      [],
    ]);
    expect(read(building(three)).rise).toBe(5600);
  });

  it("stops at a lift of the same id: the stair has no climb, and its door stands on its own storey's landing", () => {
    const src = building(three).replace(VOID, "elevator id=st at (8300,300) size 2260x3000");
    expect(climbs(src)).toEqual([[], [], []]);
    expect(read(src).sill).toBe(1400);
  });
});

suite("--view under a door over its own storey (review m6)", () => {
  it("draws the wall under the doorway no higher than the wall", () => {
    const src = building([
      [0, 2800],
      [1, 2800],
      [2, 2800],
      [3, 2800],
    ]);
    expect(read(src).sill).toBe(4200);
    const [ground] = resolvePlan(src).levels;
    const top = Math.max(
      ...facesOf([{ ir: ground!.ir, index: 0 }]).flatMap((f) => f.loops.flatMap((l) => l.map((p) => p.z))),
    );
    expect(top).toBe(2800);
  });
});
