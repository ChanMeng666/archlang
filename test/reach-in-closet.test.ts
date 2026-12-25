/**
 * A reach-in closet is reached into from the room its doors open off (card RM9.35, `src/lint/reach-in-closet.ts`):
 * what it holds blocks neither its doorway (`W_DOORWAY_BLOCKED`) nor a walk (`W_PATH_TOO_NARROW`). Everything that
 * is no such closet, or stands on the other side of the wall, keeps its warning.
 */
import { describe, expect, it } from "vitest";
import { resolvePlan } from "../src/resolve-full.js";
import { buildLintContext } from "../src/lint/context.js";
import { DEFAULT_RULESET, LINT_RULES } from "../src/lint.js";
import { compile, describe as describePlan, lint } from "../src/index.js";
import { repair } from "../src/repair.js";
import { hardConflicts } from "./helpers/repair-conflicts.js";
import { placed } from "./tables/ring-by-roof-plans.js";
import { makeVirtualWorld } from "../src/world.js";

const PIECE = "furniture wardrobe at (100,3550) size 3800x600 rotate 180 in clo";
const DOOR = "door id=dc double at (2000,3500) width 1600 wall part swing into bed";
const USES = "uses storage";

/** The card's plan: a 600 mm deep closet, clear, behind a bedroom, `edits` applied to it. */
function closet(...edits: Array<[string, string]>): string {
  const src = `plan "Closet" {
  units mm
  level 1 height 2700 {
    wall id=shell exterior thickness 200 { (0,0) (4000,0) (4000,4250) (0,4250) close }
    wall id=part partition thickness 100 { (0,3500) (4000,3500) }
    room id=bed at (0,0) size 4000x3500 label "Bedroom" uses bedroom
    room id=clo at (0,3500) size 4000x750 ${USES} label "Closet"
    door id=front at (1000,0) width 900 wall shell
    window at (0,1800) width 1200 wall shell
    ${DOOR}
    ${PIECE}
  }
}
`;
  return edits.reduce((s, [a, b]) => {
    if (!s.includes(a)) throw new Error(`no ${a}`);
    return s.replaceAll(a, () => b);
  }, src);
}
/** The closet `clear` mm deep between its walls, a wardrobe filling it. */
const deep = (clear: number): string =>
  closet(["4250", String(3650 + clear)], ["4000x750", `4000x${clear + 150}`], ["3800x600", `3800x${clear}`]);

const FRAMES = [0, 90, 180, 270].flatMap((r) => [false, true].map((m) => [r as 0 | 90 | 180 | 270, m] as const));

/** The two codes, each as often as it is raised, on a plan that compiles. */
function codes(src: string, opts: Parameters<typeof lint>[1] = {}): string[] {
  expect(compile(src, { ...opts, noCache: true }).errors).toEqual([]);
  return lint(src, opts)
    .map((d) => d.code)
    .filter((c) => c === "W_DOORWAY_BLOCKED" || c === "W_PATH_TOO_NARROW")
    .sort();
}
const [BLOCKED, NARROW] = ["W_DOORWAY_BLOCKED", "W_PATH_TOO_NARROW"];

const QUIET: Array<[string, string]> = [
  ["a wardrobe across the doorway", closet()],
  ["100 mm deep", deep(100)],
  ["700 mm deep, the most", deep(700)],
  ["a hinged door", closet([DOOR, "door id=dc at (2000,3500) width 900 wall part swing into bed"])],
  ["a sliding door", closet([DOOR, "door id=dc sliding at (2000,3500) width 1600 wall part"])],
  ["a bifold door", closet([DOOR, "door id=dc bifold at (2000,3500) width 1600 wall part"])],
  ["a narrow cased opening", closet([DOOR, "opening id=dc at (2000,3500) width 1000 wall part"])],
  ["a wide cased opening", closet([DOOR, "opening id=dc at (2000,3500) width 1600 wall part"])],
  [
    "two doors to the one room",
    closet([
      DOOR,
      `${DOOR.replace("2000", "1000").replace("1600", "1000")}\n    door at (3000,3500) width 900 wall part swing into bed`,
    ]),
  ],
  ["shelves against the back", closet([PIECE, "furniture shelf at (100,3850) size 3800x300 in clo"])],
  ["a wardrobe with no `in`", closet([" in clo", ""])],
  ["a wardrobe 30 mm into the partition", closet(["(100,3550)", "(100,3520)"])],
  ["named a closet, with no `uses`", closet([` ${USES}`, ""])],
  [
    "the partition in two pieces that meet",
    closet([
      "{ (0,3500) (4000,3500) }",
      "{ (0,3500) (3000,3500) }\n    wall partition thickness 100 { (3000,3500) (4000,3500) }",
    ]),
  ],
  ["the room drawn to the walls' faces", closet(["at (0,3500) size 4000x750", "at (100,3550) size 3800x600"])],
];

const EXT = `${PIECE}\n    door id=out at (4000,3850) width 400 wall shell`;
const STUDY = closet(
  ["(4000,4250) (0,4250) close", "(4000,8000) (0,8000) close"],
  [
    DOOR,
    `${DOOR}\n    wall id=back partition thickness 100 { (0,4250) (4000,4250) }
    room id=st at (0,4250) size 4000x3750 label "Study" uses office
    door id=ds at (2000,4250) width 900 wall back swing into st`,
  ],
);

/** Two doors or one wide opening along a bedroom that a bookcase shuts across, a study past it. */
const through = (doors: string) => `plan "Through" {
  units mm
  level 1 height 2700 {
    wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,4250) (0,4250) close }
    wall id=part partition thickness 100 { (0,3500) (6000,3500) }
    wall id=end partition thickness 100 { (6000,0) (6000,4250) }
    room id=bed at (0,0) size 6000x3500 label "Bedroom" uses bedroom
    room id=clo at (0,3500) size 6000x750 label "Closet" uses storage
    room id=st at (6000,0) size 2000x4250 label "Study" uses office
    door id=front at (1000,0) width 900 wall shell
    ${doors}
    door id=ds at (6000,1500) width 900 wall end swing into st
    furniture bookcase at (2800,100) size 400x3300 in bed
    furniture wardrobe at (100,3550) size 5800x600 in clo
  }
}
`;
/** The same with a second closet where the study was, its door off the far end of the bedroom. */
const offBed = (at: number) => `door id=c${at} at (${at},3500) width 900 wall part swing into bed`;
const TWO = through(`${offBed(1000)}\n    ${offBed(5000)}`)
  .replace("(8000,0) (8000,4250)", "(6750,0) (6750,4250)")
  .replace('size 2000x4250 label "Study" uses office', 'size 750x4250 label "Far closet" uses storage')
  .replace("swing into st", "swing into bed")
  .replace("size 5800x600 in clo", "size 5800x600 in clo\n    furniture wardrobe at (6050,100) size 600x4050 in st");
/** 650 mm deep from its door to the back, and only 475 mm wide: its door is in the narrow end. */
const SHORT_SIDE = `plan "End" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (4000,0) (4000,4300) (0,4300) close }
  wall id=part partition thickness 100 { (0,3500) (4000,3500) }
  wall id=side partition thickness 100 { (600,3500) (600,4300) }
  room id=bed at (0,0) size 4000x3500 label "Bedroom" uses bedroom
  room id=clo at (0,3500) size 600x800 label "Closet" uses storage
  room id=st at (600,3500) size 3400x800 label "Study" uses office
  door id=front at (1000,0) width 900 wall shell
  door id=ds at (2500,3500) width 900 wall part swing into st
  door id=dc at (325,3500) width 440 wall part swing into bed
  furniture shelf at (100,3550) size 450x650 in clo
}
`;
const SHARED = closet(
  [
    "room id=bed at (0,0) size 4000x3500",
    `wall id=mid partition thickness 100 { (2000,0) (2000,3500) }
    room id=two at (2000,0) size 2000x3500 label "Second" uses bedroom
    door id=dm at (2000,1500) width 900 wall mid
    room id=bed at (0,0) size 2000x3500`,
  ],
  [
    DOOR,
    "door id=dc at (1000,3500) width 900 wall part swing into bed\n    door id=dd at (3000,3500) width 900 wall part swing into two",
  ],
);

const WARNS: Array<[string, string, string[]]> = [
  ["701 mm deep", deep(701), [BLOCKED!, NARROW!]],
  ["1800 mm deep and filled up", deep(1800), [BLOCKED!, NARROW!]],
  ["a passage to a study behind it", STUDY, [BLOCKED!, BLOCKED!, NARROW!, NARROW!]],
  ["a room with no use", closet([` ${USES}`, ""], ['"Closet"', '"Zed"']), [BLOCKED!, NARROW!]],
  ["storage and something else", closet([USES, "uses storage utility"]), [BLOCKED!, NARROW!]],
  [
    "a bed 250 mm from the closet's doorway",
    closet([PIECE, `${PIECE}\n    furniture bed at (100,1700) size 3800x1500 in bed`]),
    [BLOCKED!, NARROW!],
  ],
  [
    "a bed further off, across the whole bedroom",
    closet([PIECE, `${PIECE}\n    furniture bed at (100,1500) size 3800x1500 in bed`]),
    [NARROW!],
  ],
  ["a column in the closet", closet([PIECE, `${PIECE}\n    column at (1900,3600) size 200x200`]), [BLOCKED!]],
  ["a column on the bedroom's side", closet([PIECE, `${PIECE}\n    column at (1900,3200) size 200x200`]), [BLOCKED!]],
  ["a wardrobe 40 mm into the partition", closet(["(100,3550)", "(100,3510)"]), [BLOCKED!, NARROW!]],
  [
    "a polygon",
    closet(["at (0,3500) size 4000x750", "polygon (0,3500) (4000,3500) (4000,4250) (0,4250)"]),
    [BLOCKED!, NARROW!],
  ],
  [
    "a closet with an end left open",
    closet(["(0,0) (4000,0) (4000,4250) (0,4250) close", "(4000,3500) (4000,0) (0,0) (0,4250) (4000,4250)"]),
    [BLOCKED!, NARROW!],
  ],
];

const inFrame = (src: string, rotate: 0 | 90 | 180 | 270, mirror: boolean): string[] => {
  const { src: turned, modules } = placed(src, rotate, mirror);
  return codes(turned, { world: makeVirtualWorld(modules) });
};

describe("a reach-in closet (RM9.35)", () => {
  it.each(QUIET)(
    "%s: neither warning, in every frame",
    (_name, src) => {
      for (const [r, m] of FRAMES) expect(inFrame(src, r, m), `${r} ${m}`).toEqual([]);
    },
    30_000,
  );

  it.each(WARNS)(
    "%s still warns, in every frame",
    (_name, src, want) => {
      for (const [r, m] of FRAMES) expect(inFrame(src, r, m), `${r} ${m}`).toEqual(want);
    },
    30_000,
  );

  it.each([
    [
      "two doors",
      "door id=c1 at (1000,3500) width 900 wall part swing into bed\n    door id=c2 at (5000,3500) width 900 wall part swing into bed",
    ],
    ["one wide opening", "opening id=c1 at (3000,3500) width 5000 wall part"],
  ])(
    "a filled closet with %s is no way past what shuts the bedroom: the study alone is still blocked",
    (_name, doors) => {
      for (const [r, m] of FRAMES) {
        const { src, modules } = placed(through(doors), r, m);
        const found = lint(src, { world: makeVirtualWorld(modules) }).filter((d) => d.code === NARROW);
        expect(
          found.map((d) => d.message.includes('"Study" is blocked')),
          `${r} ${m}`,
        ).toEqual([true]);
      }
    },
    30_000,
  );

  it("a filled closet is no way to another closet past what shuts the bedroom", () => {
    for (const [r, m] of FRAMES) {
      const { src, modules } = placed(TWO, r, m);
      const found = lint(src, { world: makeVirtualWorld(modules) }).filter((d) => d.code === NARROW);
      expect(
        found.map((d) => d.message.includes('"Far closet" is blocked')),
        `${r} ${m}`,
      ).toEqual([true]);
    }
    // With the bedroom open both closets are reached, each from the bedroom.
    expect(codes(TWO.replace(/\n.*bookcase.*/, ""))).toEqual([]);
  }, 30_000);

  it("`repair` shuts no closet off that only another closet would then lead to", () => {
    // Moved off the first table, the second would shut the way past the third.
    const src = TWO.replace("id=front at (1000,0)", "id=front at (0,2500)").replace(
      "furniture bookcase at (2800,100) size 400x3300 in bed",
      [
        "furniture table at (3050,900) size 400x2500 in bed",
        "furniture table at (400,100) size 1000x1000 in bed",
        "furniture table at (700,100) size 1400x900 in bed",
      ].join("\n    "),
    );
    expect(codes(src)).toEqual([]);
    const r = repair(src);
    expect(r.unresolved.map((u) => u.reason).join()).toContain('would pinch the walk to "Far closet"');
    expect(codes(r.source)).toEqual([]);
  });

  it("a door in the short side, or doors to two rooms, make no closet", () => {
    expect(codes(SHORT_SIDE)).toContain(BLOCKED);
    expect(codes(SHARED).filter((c) => c === BLOCKED)).toHaveLength(2);
  });

  it("a door that leads to no room makes no closet", () => {
    const nowhere = closet(
      ['    room id=bed at (0,0) size 4000x3500 label "Bedroom" uses bedroom\n', ""],
      [" swing into bed", ""],
    );
    expect(codes(nowhere)).toContain(BLOCKED);
  });

  it("at a coordinate that is no whole number, 700 mm deep is still 700", () => {
    const shifted = (clear: number) =>
      deep(clear).replaceAll(/\((\d+),(\d+)\)/g, (_all, x: string, y: string) => `(${x},${y}.1)`);
    expect(codes(shifted(700))).toEqual([]);
    expect(codes(shifted(701))).toEqual([BLOCKED, NARROW]);
  });

  it("the order the statements are written in does not matter", () => {
    const lines = closet().trimEnd().split("\n");
    const body = lines.slice(3, 11);
    expect(body[0]).toContain("wall id=shell");
    expect(body[7]).toContain("wardrobe");
    // A door names its wall and its room, so those stay before it.
    const turned = [...body.slice(0, 4).reverse(), ...body.slice(4).reverse()];
    expect(codes([...lines.slice(0, 3), ...turned, ...lines.slice(11)].join("\n"))).toEqual([]);
  });

  it("walls derived from the rooms close it as written ones do", () => {
    const src = `plan "Derived" {
  units mm
  room id=bed at (0,0) size 4000x3500 label "Bedroom" uses bedroom
  room id=clo at (0,3500) size 4000x750 label "Closet" uses storage
  walls from rooms exterior 200 partition 100
  door id=front at (1000,0) width 900
  window at (0,1800) width 1200
  door id=dc double at (2000,3500) width 1600 swing into bed
  furniture wardrobe at (100,3550) size 3800x600 rotate 180 in clo
}
`;
    expect(codes(src)).toEqual([]);
    expect(codes(src.replace("4000x750", "4000x1950").replace("3800x600", "3800x1800"))).toContain(BLOCKED);
  });

  it("past the step budget no room is a closet, the warnings stay, and the coverage says so", () => {
    const { ir } = resolvePlan(closet());
    const run = (left: number) => {
      const skips = new Set<string>();
      const building = { arrivalShafts: [], arrivalRooms: [], planSteps: { left } } as never;
      const ctx = {
        ...buildLintContext(ir!, DEFAULT_RULESET, LINT_RULES, building),
        skip: (w: string) => skips.add(w),
      };
      const rules = LINT_RULES.filter((r) => (r.codes as readonly string[]).includes(BLOCKED!));
      return { found: rules.flatMap((r) => r.check(ctx as never)).map((d) => d.code), skips: [...skips] };
    };
    expect(run(1_000_000)).toEqual({ found: [], skips: [] });
    const spent = run(1);
    expect(spent.found).toEqual([BLOCKED]);
    expect(spent.skips).toContain("plan-budget");
  });

  it("floor in a closet that no doorway leads to is still reported; a cabinet behind the solid wall is not judged", () => {
    const long = `plan "Long" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (9000,0) (9000,4350) (0,4350) close }
  wall id=part partition thickness 100 { (0,3500) (9000,3500) }
  room id=bed at (0,0) size 9000x3500 label "Bedroom" uses bedroom
  room id=clo at (100,3550) size 8800x700 label "Closet" uses storage
  door id=front at (1000,0) width 900 wall shell
  window at (0,1800) width 1200 wall shell
  door id=dc at (600,3500) width 900 wall part swing into bed
  furniture shelf at (1080,3550) size 400x700 in clo
}
`;
    const sealed = (s: string) => lint(s).filter((d) => d.code === "W_ROOM_NO_CLEAR_PATH").length;
    // A shelf the closet's whole depth, beside the door: nobody gets to the 7.4 m past it.
    expect(sealed(long)).toBe(1);
    // A cabinet all along the rest leaves no floor there, and that its far end is out of reach is not said.
    const cabinet = long.replace("400x700", "7820x700");
    expect(sealed(cabinet)).toBe(0);
    expect(codes(cabinet)).toEqual([]);
    // Filled from end to end.
    expect(sealed(long.replace("(1080,3550) size 400x700", "(100,3550) size 8800x700"))).toBe(0);
  });

  it("a closet with a door outside is no closet", () => {
    expect(codes(closet([PIECE, EXT]))).toContain(BLOCKED);
  });

  it("the depth is 700 mm whatever the ruleset, as `repair` reads it", () => {
    const at = (n: number) => ({ ruleset: { minPathClearWidthMm: n } });
    expect(codes(deep(701), at(1500))).toContain(BLOCKED);
    expect(codes(deep(1500), at(1500))).toContain(BLOCKED);
    expect(codes(deep(700), at(500))).toEqual([]);
    expect(codes(deep(700), at(1500))).not.toContain(BLOCKED);
  });

  it("a wall lower than a door closes no closet off", () => {
    const end = (height: string) =>
      closet(
        ["wall id=part", `wall id=end partition thickness 100 ${height}{ (3300,3500) (3300,4250) }\n    wall id=part`],
        ["at (0,3500) size 4000x750", "at (0,3500) size 3300x750"],
        ["3800x600", "3150x600"],
        [
          "door id=dc double at (2000",
          'room id=nook at (3300,3500) size 700x750 label "Nook" uses hall\n    door id=dc double at (2000',
        ],
      );
    expect(codes(end(""))).toEqual([]);
    expect(codes(end("height 2100 "))).toEqual([]);
    expect(codes(end("height 1000 "))).toContain(BLOCKED);
  });

  it("a flight of stairs in it makes it a way through", () => {
    const stair = "stair id=s at (200,3550) size 2600x600 dir up";
    const small = "furniture shelf at (1500,3550) size 1000x600 in clo";
    expect(codes(closet([PIECE, small]))).toEqual([]);
    expect(codes(closet([PIECE, `${small}\n    ${stair}`]))).toContain(BLOCKED);
  });

  it("each storey is read by itself", () => {
    const two = (upper: string) => {
      const body = (s: string) => s.slice(s.indexOf("  level 1"), s.lastIndexOf("}"));
      return `plan "Two" {\n  units mm\n${body(closet())}${body(upper).replace("level 1", "level 2")}}\n`;
    };
    const on = (s: string) => lint(s).filter((d) => d.code === BLOCKED).length;
    expect(on(two(closet()))).toBe(0);
    expect(on(two(deep(1800)))).toBe(1);
  });

  it("a door too narrow to walk through is still said to be, as with the closet empty", () => {
    const narrow = DOOR.replace("double ", "").replace("1600", "600");
    expect(codes(closet([DOOR, narrow], [PIECE, ""]))).toEqual([NARROW]);
    expect(codes(closet([DOOR, narrow]))).toEqual([NARROW]);
  });

  it("the clearance facts say the same: nothing blocks the approach, or the bed does", () => {
    const row = (src: string) =>
      describePlan(src, { facts: ["clearances"] } as never).levels![0]!.clearances!.doorways.find(
        (d) => d.id === "dc",
      )!;
    expect(row(closet()).approach).toEqual({ need_mm: 300, blocked_by: null });
    const bed = closet([PIECE, `${PIECE}\n    furniture bed id=b at (100,1700) size 3800x1500 in bed`]);
    expect(row(bed).approach!.blocked_by).toMatchObject({ clear_mm: 250 });
    const wide = row(closet([DOOR, "opening id=dc at (2000,3500) width 1600 wall part"]));
    expect(wide.stretch).toMatchObject({ clear_mm: 1600, pieces: [] });
  });

  it("`repair` moves no piece so that the walk to the closet becomes too narrow", () => {
    const src = closet(
      [DOOR, "door id=dc sliding at (2000,3500) width 1600 wall part"],
      [
        PIECE,
        `${PIECE}\n    furniture desk at (3600,1400) size 300x600 in bed\n    furniture bed at (600,1400) size 3200x1500 in bed`,
      ],
    );
    expect(codes(src)).toEqual([]);
    const r = repair(src);
    expect(r.unresolved.map((u) => u.reason).join()).toContain('would pinch the walk to "Closet"');
    expect(codes(r.source)).toEqual([]);
  });

  it("with the room drawn to the walls' faces, lint and `repair` read a piece a little into the wall alike", () => {
    const at = (y: number) =>
      closet(
        ["at (0,3500) size 4000x750", "at (100,3550) size 3800x600"],
        [PIECE, `furniture wardrobe at (100,${y}) size 3800x600 rotate 180`],
      );
    for (const y of [3520, 3540, 3560, 3580]) {
      expect(codes(at(y)), String(y)).toEqual([]);
      expect(repair(at(y)), String(y)).toMatchObject({ changed: false, unresolved: [] });
    }
    // Past the 30 mm a piece may stand into a wall it is stored no more, and `repair` has something to say of it.
    expect(codes(at(3590))).toContain(BLOCKED);
    const r = repair(at(3590));
    expect(r.changed || r.unresolved.length > 0).toBe(true);
  });

  it("`repair` leaves the wardrobe where it is and has nothing to say of it; a deeper closet's it reads as before", () => {
    const ok = repair(closet());
    expect(ok.changed).toBe(false);
    expect(ok.unresolved).toEqual([]);
    expect([...hardConflicts(closet())]).toEqual([]);
    const full = repair(deep(1800));
    expect(full.changed || full.unresolved.length > 0).toBe(true);
    expect([...hardConflicts(deep(1800))]).toHaveLength(1);
    // Written out, not read off the closet test: 40 mm into the partition the wardrobe stands in the doorway.
    expect([...hardConflicts(closet(["(100,3550)", "(100,3510)"]))].sort()).toEqual([
      "doorway|1|dc|wardrobe_1",
      "wall|1|wardrobe_1",
    ]);
  });

  it("an opening blocked by a bed is offered its move, past the shelf the closet holds", () => {
    const src = closet(
      [DOOR, "opening id=dc on part at 1000 width 900"],
      [
        PIECE,
        "furniture shelf at (100,3850) size 3800x300 in clo\n    furniture bed id=b at (300,1800) size 1500x1500 in bed",
      ],
    );
    const d = lint(src).find((x) => x.code === BLOCKED)!;
    expect(d.message).toContain("150 mm");
    expect(d.fixes?.length).toBeGreaterThan(0);
    expect(codes(src.replace("on part at 1000", "on part at 2500"))).toEqual([]);
  });
});
