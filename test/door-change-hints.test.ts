/**
 * What `W_SWING_OBSTRUCTED` and `W_LEAF_ACROSS_DOORWAY` offer instead of a door (card RM9.552): another hinge,
 * another swing or a door with no swinging leaf is named only when the door so changed raises nothing new about a
 * door. Each hint is written into its plan and the plan linted again.
 */
import { describe, expect, it } from "vitest";
import { applyFixes, compile, type Diagnostic, lint, lintWithCoverage } from "../src/index.js";

const SWING = "W_SWING_OBSTRUCTED";
const LEAF = "W_LEAF_ACROSS_DOORWAY";
const DOOR_FAMILY = /^W_(SWING_|LEAF_|POCKET_|DOOR_|DOORWAY_|OPENING_|EXIT_)/;

const about = (src: string, profile?: string): string[] =>
  lint(src, { profile })
    .map((d) => d.code ?? "")
    .filter((c) => DOOR_FAMILY.test(c));
const only = (src: string, code: string, profile?: string): Diagnostic => {
  const found = lint(src, { profile }).filter((d) => d.code === code);
  expect(found).toHaveLength(1);
  return found[0]!;
};
const errors = (src: string) => compile(src, { noCache: true }).diagnostics.filter((d) => d.severity === "error");
const swap = (src: string, from: string, to: string): string => {
  expect(src.split(from)).toHaveLength(2);
  return src.replace(from, to);
};

/** Three rooms in a row; the hall's front door stands between two side doors. */
const flat = (doors: string, furniture = ""): string => `plan "T" {
  units mm
  room id=liv at (0,0) size 4000x5500 uses living
  room id=hall right-of liv size 1500x5500 uses hall
  room id=bed right-of hall size 3500x5500 uses bedroom
  walls from rooms exterior 200 partition 100
  ${doors}
  ${furniture}
}`;
const FRONT = "door id=fd on hall.bottom at center width 900";

describe("what two doors are offered goes together (RM9.581)", () => {
  type P = [number, number];
  /** Two doors at one corner of a hall, each with a post in its leaf's way. Each clears on its other jamb, and the
   *  two leaves so hung would meet. `both` also stands a post where dr would open the other way. */
  const corner = (map: (p: P) => P, mirrored: boolean, both = false, first = "db"): string => {
    const at = (x: number, y: number): string => `(${map([x, y]).join(",")})`;
    const poly = (...ps: P[]): string => ps.map(([x, y]) => at(x, y)).join(" ");
    const box = (x: number, y: number, w: number, h: number): string => {
      const [a, b] = [map([x, y]), map([x + w, y + h])];
      const size = `${Math.abs(a[0] - b[0])}x${Math.abs(a[1] - b[1])}`;
      return `  furniture box at (${Math.min(a[0], b[0])},${Math.min(a[1], b[1])}) size ${size}`;
    };
    const wall = (id: string, ...ps: P[]): string => `  wall id=${id} partition thickness 100 { ${poly(...ps)} }`;
    // A mirror turns a jamb and a side over; both are written the other way round to draw the same doors.
    const swing = (s: "in" | "out"): string => (mirrored ? (s === "in" ? "out" : "in") : s);
    const doors = [
      `  door id=db at ${at(1000, 1850)} width 900 wall south hinge left swing ${swing("out")}`,
      `  door id=dr at ${at(2150, 800)} width 800 wall east hinge left swing ${swing("in")}`,
    ];
    return `plan "T" {
  units mm
  wall id=shell exterior thickness 200 { ${poly([0, 0], [5150, 0], [5150, 1850], [5150, 4850], [0, 4850])} close }
${wall("south", [0, 1850], [2150, 1850])}
${wall("east", [2150, 0], [2150, 1850])}
${wall("rest", [2150, 1850], [5150, 1850])}
  room id=a polygon ${poly([0, 0], [2150, 0], [2150, 1850], [0, 1850])} uses hall
  room id=b polygon ${poly([0, 1850], [5150, 1850], [5150, 4850], [0, 4850])} uses bedroom
  room id=r polygon ${poly([2150, 0], [5150, 0], [5150, 1850], [2150, 1850])} uses bedroom
${(first === "db" ? doors : doors.reverse()).join("\n")}
${box(560, 1230, 40, 40)}
${box(1530, 410, 40, 40)}
${both ? box(2700, 300, 40, 900) : ""}
}`;
  };
  const FRAMES: [string, (p: P) => P, boolean][] = [
    ["as drawn", (p) => p, false],
    ["turned a quarter", ([x, y]) => [-y, x], false],
    ["turned a half", ([x, y]) => [-x, -y], false],
    ["mirrored", ([x, y]) => [-x, y], true],
  ];
  const obstructed = (src: string): Map<string, Diagnostic> =>
    new Map(
      lint(src)
        .filter((d) => d.code === SWING)
        .map((d) => [/door id=(\w+)/.exec(src.slice(d.span!.start, d.span!.end))![1]!, d] as const),
    );
  const flip = (src: string, id: string): string => {
    const line = new RegExp(`(door id=${id} .*) hinge left`);
    expect(src).toMatch(line);
    return src.replace(line, "$1 hinge right");
  };

  it.each(FRAMES)(
    "the second door is not offered a jamb that meets the first one's new leaf, %s",
    (_n, map, mirrored) => {
      for (const [first, second] of [
        ["db", "dr"],
        ["dr", "db"],
      ] as const) {
        const src = corner(map, mirrored, false, first);
        expect(errors(src)).toEqual([]);
        const found = obstructed(src);
        expect([...found.keys()].sort()).toEqual(["db", "dr"]);
        // Each other jamb is clean alone, and the two are not together.
        expect([...obstructed(flip(src, "db")).keys()]).toEqual(["dr"]);
        expect([...obstructed(flip(src, "dr")).keys()]).toEqual(["db"]);
        expect(obstructed(flip(flip(src, "db"), "dr")).size).toBeGreaterThan(0);
        expect(found.get(first)!.hints!.join("\n")).toContain("Hang the leaf on the other jamb — `hinge right`");
        expect(found.get(second)!.hints!.join("\n")).not.toContain("other jamb");
        expect(found.get(second)!.fixes).toBeUndefined();
        // Every fix at once ends the first door's finding and brings none; the other side of the wall ends the second's.
        const fixed = applyFixes(
          src,
          [...found.values()].flatMap((d) => d.fixes ?? []),
        ).output;
        expect([...obstructed(fixed).keys()]).toEqual([second]);
        const swing = /Open it to the other side of the wall — `(swing \w+)`/.exec(
          found.get(second)!.hints!.join("\n"),
        )![1];
        const line = new RegExp(`(door id=${second} .*) swing \\w+`);
        expect(obstructed(fixed.replace(line, `$1 ${swing}`)).size).toBe(0);
      }
    },
  );

  it("where nothing else is left it says which door the change does not go with, not that none was found", () => {
    const said = obstructed(corner((p) => p, false, true))
      .get("dr")!
      .hints!.join("\n");
    expect(said).toContain(
      "Another `hinge` or `swing` clears this for the door, but not together with the change offered for the door between the hall and the bedroom",
    );
    expect(said).toContain("change one of the two, then check the plan again.");
    expect(said).not.toContain("was found");
  });

  it("a finding the two doors have already takes no remedy away, in either order", () => {
    // ha's leaf parks across hb's doorway today, and still does once narrowed. That is nothing hb's flip brings.
    const shell = corner((p) => p, false)
      .split("\n")
      .filter((l) => !/^ {2}(door|furniture)/.test(l) && l !== "}");
    const ha = "  door id=ha at (2150,1300) width 800 wall east hinge right swing in";
    const hb = "  door id=hb at (1500,1850) width 800 wall south hinge left swing in";
    for (const doors of [
      [ha, hb],
      [hb, ha],
    ]) {
      const boxes = ["  furniture box at (1290,840) size 300x300", "  furniture box at (1150,2550) size 40x40"];
      const src = [...shell, ...doors, ...boxes, "}"].join("\n");
      expect(errors(src)).toEqual([]);
      const found = obstructed(src);
      expect([...found.keys()].sort()).toEqual(["ha", "hb"]);
      expect(found.get("ha")!.hints!.join("\n")).toContain("Narrow the door to 787 mm or less");
      expect(found.get("hb")!.hints![0]).toBe("Hang the leaf on the other jamb — `hinge right` (this clears it).");
      const fixed = applyFixes(src, found.get("hb")!.fixes!).output;
      expect(about(fixed)).toEqual([SWING, LEAF]);
      expect([...obstructed(fixed).keys()]).toEqual(["ha"]);
      expect(about(swap(fixed, "(2150,1300) width 800", "(2150,1300) width 787"))).toEqual([LEAF]);
    }
  });

  it("W_LEAF_TOO_WIDE says which door a pair of leaves does not go with", () => {
    const src = (post: string) => `plan "T" {
  units mm
  room id=hall at (0,0) size 3400x1500 uses hall
  room id=up at (0,-3000) size 3400x3000 uses living
  room id=down at (0,1500) size 3400x3000 uses bedroom
  walls from rooms exterior 200 partition 100
  door id=b at (1150,1500) width 800 hinge left swing out
  door id=t at (2150,0) width 1250 hinge right swing in
  ${post}
}`;
    const wide = (s: string) => only(s, "W_LEAF_TOO_WIDE").hints!;
    const said = wide(src("furniture box at (750,850) size 40x40"));
    expect(said[0]).toMatch(/^Narrow door "t" to 1219 mm or less/);
    expect(said[1]).toBe(
      'A pair of leaves would do for door "t" alone, but not together with the change offered for the door between the hall and the bedroom: change one of the two, then check the plan again.',
    );
    // With nothing offered for the other door, the pair is.
    expect(wide(src(""))).toEqual([expect.stringMatching(/^Make door "t" a pair of leaves/)]);
  });

  it("alone, either door is offered its other jamb", () => {
    const src = corner((p) => p, false);
    for (const [gone, kept] of [
      ["db", "dr"],
      ["dr", "db"],
    ] as const) {
      const one = src.replace(new RegExp(` {2}door id=${gone} .*\\n`), "");
      expect(obstructed(one).get(kept)!.hints!.join("\n")).toContain("other jamb — `hinge right`");
      expect(obstructed(applyFixes(one, obstructed(one).get(kept)!.fixes!).output).size).toBe(0);
    }
  });

  it("a row of 600 doors, each a neighbour's in reach, keeps every remedy it had", () => {
    const n = 600;
    const w = n * 1000 + 1000;
    const row = Array.from(
      { length: n },
      (_, i) =>
        `  door on w at ${1000 + i * 1000} width 900 hinge left swing in\n  column at (${550 + i * 1000},650) size 100x100`,
    );
    const { diagnostics } = lintWithCoverage(`plan "T" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (${w},0) (${w},4000) (0,4000) close }
  room id=r at (0,0) size ${w}x4000
${row.join("\n")}
}`);
    const said = diagnostics.filter((d) => d.code === SWING);
    expect(said).toHaveLength(n);
    expect(said.filter((d) => d.fixes !== undefined)).toHaveLength(n);
  }, 30_000);
});

describe("the two rules agree on another hinge", () => {
  // The leaf meets dl's swing on the right jamb and parks across db's doorway on the left one.
  const right = flat(`${FRONT} hinge right swing into hall
  door id=dl between liv and hall at 4350 from start width 800 hinge left swing into hall
  door id=db between hall and bed at 4650 from start width 800 hinge left swing into bed`);
  // The same doorway from the other side: the leaf parks across db's, and the flip meets dl's swing.
  const left = swap(right, "hinge right swing into hall", "hinge left swing into hall");

  it("W_SWING_OBSTRUCTED does not name a hinge that parks the leaf across a doorway, and offers no fix", () => {
    const d = only(right, SWING);
    expect(about(left)).toEqual([LEAF]);
    expect(d.hints!.join("\n")).not.toContain("other jamb");
    expect(d.fixes).toBeUndefined();
    expect(d.hints![0]).toMatch(/^Open it to the other side of the wall — `swing (in|out)`\.$/);
    const swing = /`(swing \w+)`/.exec(d.hints![0]!)![1]!;
    expect(about(swap(right, "hinge right swing into hall", `hinge right ${swing}`))).toEqual([]);
  });

  it("W_LEAF_ACROSS_DOORWAY does not name a hinge whose leaf meets another swing", () => {
    const d = only(left, LEAF);
    expect(about(right)).toEqual([SWING]);
    expect(d.hints!.join("\n")).not.toContain("other jamb");
    expect(d.hints![0]).toBe('Open door "fd" to the other side of its wall (flip its `swing`).');
  });

  it("both name it where it is clean, and the fix then leaves nothing", () => {
    const noBed = right.replace(/ {2}door id=db.*\n/, "\n");
    const d = only(noBed, SWING);
    expect(d.hints![0]).toBe("Hang the leaf on the other jamb — `hinge left` (this clears it).");
    expect(about(applyFixes(noBed, d.fixes!).output)).toEqual([]);
    const noLiv = left.replace(/ {2}door id=dl.*\n/, "\n");
    expect(only(noLiv, LEAF).hints![0]).toBe(
      'Hang door "fd" on its other jamb (flip its `hinge`), which parks the leaf clear of this doorway, or open it to the other side of its wall (flip its `swing`).',
    );
    expect(about(swap(noLiv, "hinge left swing into hall", "hinge right swing into hall"))).toEqual([]);
    expect(about(swap(noLiv, "hinge left swing into hall", "hinge left swing out"))).toEqual([]);
  });

  it("names both together only when neither alone is clean", () => {
    // A column inside at each jamb and one outside at the hinge's: only the outer leaf on the other jamb misses all.
    const src = flat(
      `${FRONT} hinge left swing into hall`,
      "column at (4350,4700) size 100x100\n  column at (5050,4700) size 100x100\n  column at (5050,6200) size 100x100",
    );
    const d = only(src, SWING);
    const both = /`(hinge right swing \w+)`/.exec(d.hints![0]!);
    expect(both, d.hints![0]).not.toBeNull();
    expect(d.fixes).toBeUndefined();
    expect(about(swap(src, "hinge left swing into hall", both![1]!))).toEqual([]);
  });
});

describe("a door with no swinging leaf", () => {
  const statement = (d: Diagnostic): string => /`(door (?:pocket|sliding) [^`]+)`/.exec(d.hints!.join("\n"))![1]!;
  const beside = (at: number, width = 800): string =>
    flat(
      `door id=dl between liv and hall at ${at} from start width ${width} hinge left swing in`,
      `furniture cabinet at (3300,${at - 300}) size 600x600\n  furniture cabinet at (4100,${at - 300}) size 400x600`,
    );
  const line = (at: number) => `door id=dl between liv and hall at ${at} from start width 800 hinge left swing in`;

  it("a cupboard on both sides leaves no hinge or swing, and the hint says so", () => {
    const d = only(beside(2700), SWING);
    expect(d.hints!.slice(0, 2)).toEqual([
      "Hang no swinging leaf at all — a `pocket` door sweeps nothing, and the wall has room for its panel (`door pocket id=dl between liv and hall at 2700 from start width 800`).",
      "No other `hinge` or `swing` for the door was found that clears this without a new warning.",
    ]);
    expect(d.fixes).toBeUndefined();
  });

  it.each([
    [2700, "door pocket id=dl between liv and hall at 2700 from start width 800"],
    [800, "door pocket id=dl between liv and hall at 800 from start width 800 slide right"],
  ])("at %i the panel has room on the side the statement names", (at, want) => {
    const src = beside(at);
    const got = statement(only(src, SWING));
    expect(got).toBe(want);
    const next = swap(src, line(at), got);
    expect(errors(next)).toEqual([]);
    expect(about(next).filter((c) => c === SWING || c === "W_POCKET_RUN")).toEqual([]);
  });

  it("offers no `sliding` where one of its two panels is too narrow to pass, 400 mm here (RM9.949)", () => {
    const src = beside(2700).replace(
      line(2700),
      `${line(2700)}\n  opening between liv and hall at 1500 from start width 700\n  opening between liv and hall at 3900 from start width 700`,
    );
    const hints = only(src, SWING).hints!.join("\n");
    expect(hints).not.toContain("door sliding");
    expect(hints).not.toContain("door pocket");
    const got = "door sliding id=dl between liv and hall at 2700 from start width 800";
    const next = swap(src, line(2700), got);
    expect(errors(next)).toEqual([]);
    expect(about(next)).not.toContain(SWING);
    expect(about(next)).toContain("W_DOOR_CLEARANCE");
    // The pocket door it does not name either has no room.
    expect(about(swap(src, line(2700), got.replace("sliding", "pocket")))).toContain("W_POCKET_RUN");
  });

  it("keeps a written head, and writes no id the author did not", () => {
    const src = swap(beside(2700), "door id=dl between liv and hall", "door between liv and hall");
    const tall = swap(src, "hinge left swing in", "hinge left swing in head 2300");
    expect(statement(only(tall, SWING))).toBe(
      "door pocket between liv and hall at 2700 from start width 800 head 2300",
    );
  });

  it("is not named on a curved wall, where the kinds that slide are refused", () => {
    const src = `plan "T" {
  units mm
  wall id=c exterior thickness 200 { (0,0) arc (6000,0) radius 5000 cw }
  door id=d on c at 50% width 900 hinge left swing in
  furniture cabinet at (2400,-1900) size 1200x700
  furniture cabinet at (2400,-700) size 1200x700
}`;
    const [d] = lint(src).filter((x) => x.code === SWING);
    expect(d, "the leaf meets the cabinet").toBeDefined();
    expect(d!.hints!.join("\n")).not.toMatch(/`door (sliding|pocket)/);
    // None was tried, so the hint claims nothing about one.
    expect(d!.hints!.join("\n")).toContain(
      "No other `hinge` or `swing` for the door was found that clears this without a new warning.",
    );
  });

  it("says no `sliding` door clears it where the doorway is wide enough to try one", () => {
    // 1600 mm: one panel passes a person, but dl's open leaf would stand across the doorway; the windows leave no
    // wall for a pocket.
    const src = `plan "T" {
  units mm
  room id=liv at (0,0) size 4000x5500 uses living
  room id=hall right-of liv size 2000x5500 uses hall
  room id=bed right-of hall size 3500x5500 uses bedroom
  walls from rooms exterior 200 partition 100
  door id=fd on hall.bottom at center width 1600 hinge left swing into hall
  door id=dl between liv and hall at 4650 from start width 1200 hinge right swing into hall
  window on liv.bottom at 3300 from start width 800
  window on bed.bottom at 700 from start width 800
  furniture box at (4900,6400) size 200x200
}`;
    const d = lint(src).find((x) => x.code === SWING)!;
    expect(d.hints!.join("\n")).toContain("nor a `sliding` door,");
  });

  it("names none when taking the leaf away uncovers another leaf across the doorway", () => {
    // fd's leaf and dl's collide, so only the clash is reported; dl's open leaf stands before fd.
    const src = flat(`${FRONT} hinge left swing into hall
  door id=dl between liv and hall at 4800 from start width 900 hinge right swing into hall`);
    const d = lint(src).find((x) => x.code === SWING)!;
    const bare = swap(
      src,
      `${FRONT} hinge left swing into hall`,
      "door sliding id=fd on hall.bottom at center width 900",
    );
    expect(about(bare)).toContain(LEAF);
    expect(d.hints!.join("\n")).not.toMatch(/`door (sliding|pocket)/);
    // 900 mm is too narrow for a sliding door, so none was tried and the hint claims nothing about one (RM9.949).
    expect(d.hints!.join("\n")).toContain("No other `hinge` or `swing` for the door was found that clears this");
    expect(d.hints!.join("\n")).not.toContain("`sliding`");
  });
});

describe("what one statement draws is tried together", () => {
  const cell = (from: number, furniture: string) => `plan "T" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (12000,0) (12000,4000) (0,4000) close }
  room id=r at (0,0) size 12000x4000 label "Room"
  for i in ${from}..3 { door on w at 2000 + i * 3000 width 900 hinge left swing in }
  ${furniture}
}`;
  // Three doors along the top wall; one piece in the first leaf's swing, another where the third's would flip to.
  const first = "furniture box at (1560,400) size 40x300";
  const third = "furniture box at (8400,400) size 40x300";

  it("a flip that suits one door of a loop is not offered when it sends another into a piece", () => {
    const alone = lint(cell(0, first)).filter((d) => d.code === SWING);
    expect(alone).toHaveLength(1);
    expect(alone[0]!.hints![0]).toBe("Hang the leaf on the other jamb — `hinge right` (this clears it).");
    // The piece stands in the way out, whichever way the door is hung.
    expect(about(swap(cell(0, first), "hinge left", "hinge right"))).toEqual(["W_EXIT_APPROACH_BLOCKED"]);
    const two = lint(cell(0, `${first}\n  ${third}`)).filter((d) => d.code === SWING);
    expect(two).toHaveLength(1);
    expect(two[0]!.fixes).toBeUndefined();
    expect(two[0]!.hints!.join("\n")).not.toContain("other jamb");
  });

  it.each(["", " mirror x", " mirror y", " rotate 90"])("holds in a placed component (`place`%s)", (clauses) => {
    const body = flat(`${FRONT} hinge right swing into hall
  door id=dl between liv and hall at 4350 from start width 800 hinge left swing into hall
  door id=db between hall and bed at 4650 from start width 800 hinge left swing into bed`);
    const inner = body.split("\n").slice(2, -1).join("\n");
    const src = `plan "T" {\n  units mm\n  component c() {\n${inner}\n  }\n  place c() as a at (0,0)${clauses}\n}`;
    const d = only(src, SWING);
    expect(d.hints!.join("\n")).not.toContain("other jamb");
    const swing = /`(swing \w+)`/.exec(d.hints!.join("\n"))![1]!;
    expect(about(swap(src, "hinge right swing into hall", `hinge right ${swing}`))).toEqual([]);
  });
});

describe("what else a changed leaf can meet", () => {
  it("a stair", () => {
    const src = flat(
      `${FRONT} hinge left swing out`,
      "furniture cabinet at (4300,5800) size 400x400\n  stair id=st at (4300,2300) size 900x2600 dir up",
    );
    const d = only(src, SWING);
    const inward = swap(src, "hinge left swing out", "hinge left swing in");
    expect(lint(inward).map((x) => x.code)).toContain("W_SWING_OVER_STAIR");
    expect(d.hints!.join("\n")).not.toContain("`swing in`");
  });

  it("the deeper clear floor an inward exit owes under `accessibility-advisory`", () => {
    const src = `plan "T" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,5000) (0,5000) close }
  room id=r at (0,0) size 6000x5000 label "Room"
  door id=d on w at 3000 width 1000 hinge left swing out
  column at (2600,-850) size 200x200
  furniture sofa at (2000,1470) size 2000x800
}`;
    const profile = "accessibility-advisory";
    const d = only(src, SWING, profile);
    const inward = swap(src, "swing out", "swing in");
    expect(about(src, profile)).toEqual([SWING]);
    expect(about(inward, profile)).toEqual(["W_EXIT_APPROACH_BLOCKED"]);
    expect(d.hints!.join("\n")).not.toContain("`swing in`");
  });
});

describe("what the plan already has is not a new warning", () => {
  it("a stair the leaf sweeps either way", () => {
    const src = flat(
      `${FRONT} hinge right swing into hall`,
      "stair id=st at (4300,2300) size 900x2600 dir up\n  furniture box at (4310,4920) size 40x40\n  furniture cabinet at (4300,5800) size 400x400",
    );
    const d = only(src, SWING);
    const before = about(src);
    expect(before).toContain("W_SWING_OVER_STAIR");
    expect(d.hints![0]).toBe("Hang the leaf on the other jamb — `hinge left` (this clears it).");
    expect(about(applyFixes(src, d.fixes!).output)).toEqual(before.filter((c) => c !== SWING));
  });

  // fd's leaf parks across db's doorway on the left jamb; `piece` stands in its swing.
  const parked = (piece: string) =>
    flat(
      `${FRONT} hinge left swing into hall
  door id=db between hall and bed at 4650 from start width 800 hinge left swing into bed`,
      piece,
    );

  it("a piece that meets the leaf on either jamb", () => {
    const src = parked("furniture box at (4300,4800) size 900x100");
    expect(about(src)).toEqual(expect.arrayContaining([SWING, LEAF]));
    // The flip clears the doorway and leaves the box where it was; W_SWING_OBSTRUCTED does not name it.
    expect(only(src, LEAF).hints![0]).toMatch(/^Hang door "fd" on its other jamb/);
    expect(only(src, SWING).hints!.join("\n")).not.toContain("other jamb");
    const flipped = about(swap(src, "hinge left swing into hall", "hinge right swing into hall"));
    expect(flipped).toContain(SWING);
    expect(flipped).not.toContain(LEAF);
  });

  it("the leaf that parks across a doorway at a narrower width too", () => {
    // Nearer the side wall, so that the narrowed leaf still stands within the doorway's approach.
    const src = swap(parked("furniture box at (5290,4720) size 40x40"), "at center", "at 900 from start");
    const width = /^Narrow the door to (\d+) mm/m.exec(only(src, SWING).hints!.join("\n"))![1]!;
    const narrower = about(swap(src, "start width 900", `start width ${width}`));
    expect(narrower).toContain(LEAF);
    expect(narrower).not.toContain(SWING);
    expect(narrower.filter((c) => !about(src).includes(c))).toEqual([]);
  });

  it("a door of a loop that stays blocked does not take the remedy from one it clears", () => {
    const src = `plan "T" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=r at (0,0) size 6000x4000
  for i in 0..2 { door on w at 1500 + i * 3000 width 900 hinge left swing in }
  furniture box at (1090,780) size 40x40
  furniture box at (4090,780) size 40x40
  furniture box at (4870,780) size 40x40
}`;
    const [first, second] = lint(src).filter((d) => d.code === SWING);
    expect(first!.hints![0]).toBe("Hang the leaf on the other jamb — `hinge right` (this clears it).");
    expect(second!.hints!.join("\n")).not.toContain("other jamb");
    const next = lint(swap(src, "hinge left", "hinge right")).filter((d) => d.code === SWING);
    expect(next).toHaveLength(1);
    // The door that is left asks for nothing that would block the first again.
    expect(next[0]!.hints!.join("\n")).not.toContain("other jamb");
  });
});

describe("a piece that asks for clear space", () => {
  const room = (more: string) => `plan "T" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=r at (0,0) size 6000x4000
  door id=d on w at 3000 width 900 hinge left swing in
  furniture box at (2590,780) size 40x40
  furniture sofa at (3500,840) size 900x500 clear sides 600
  ${more}
}`;
  const SIDES = "W_FURN_CLEAR_SIDES";
  const codes = (src: string) => lint(src).map((d) => d.code);

  it("a hinge whose leaf would stand in it is not named", () => {
    const src = room("");
    const d = only(src, SWING);
    expect(codes(src)).not.toContain(SIDES);
    expect(codes(swap(src, "hinge left", "hinge right"))).toContain(SIDES);
    expect(d.fixes).toBeUndefined();
    expect(d.hints![0]).toBe("Open it to the other side of the wall — `swing out`.");
    expect(codes(swap(src, "swing in", "swing out"))).not.toContain(SIDES);
  });

  it("a piece the zone allows leaves it free, so the hint still minds it", () => {
    const table = "furniture side_table at (4500,1000) size 100x100";
    const src = swap(room(table), "clear sides 600", "clear sides 600 allow side_table");
    expect(codes(src)).not.toContain(SIDES);
    expect(only(src, SWING).fixes).toBeUndefined();
    expect(only(room(table), SWING).hints![0]).toContain("hinge right");
  });

  it("a zone on one side minds a leaf on that side only", () => {
    const on = (side: string) => swap(room(""), "clear sides 600", `clear ${side} 600`);
    // The other hinge puts the leaf on the sofa's own left.
    expect(only(on("left"), SWING).hints![0]).not.toContain("hinge right");
    expect(only(on("right"), SWING).hints![0]).toContain("hinge right");
  });

  it("one that is short already takes nothing from the hint", () => {
    const src = room("furniture box at (4500,1000) size 100x100");
    const d = only(src, SWING);
    expect(codes(src)).toContain(SIDES);
    expect(d.hints![0]).toBe("Hang the leaf on the other jamb — `hinge right` (this clears it).");
    expect(about(applyFixes(src, d.fixes!).output)).not.toContain(SWING);
  });
});

describe("two leaves written by hand that close onto one jamb", () => {
  const room = (walls: string, b: string) => `plan "T" {
  units mm
  ${walls}
  room id=r at (0,0) size 6000x4000
  door id=a on w1 at 2550 width 900 hinge left swing in
  door id=b on ${b} width 900 hinge right swing in
  furniture box at (2140,780) size 40x40
}`;
  it.each([
    [
      "on one wall",
      room("wall id=w1 exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }", "w1 at 3450"),
    ],
    [
      "on two walls in line",
      room(
        "wall id=w1 exterior thickness 200 { (0,0) (3000,0) }\n  wall id=w2 exterior thickness 200 { (3000,0) (6000,0) (6000,4000) (0,4000) (0,0) }",
        "w2 at 450",
      ),
    ],
  ])("%s: the swing that keeps them a pair is named, and nothing that parts them", (_name, src) => {
    const d = only(src, SWING);
    // The box stands in the way out, whichever way the door is hung: that finding is there throughout.
    const EXIT = "W_EXIT_APPROACH_BLOCKED";
    const beside = (plan: string) => {
      expect(about(plan)).toContain(EXIT);
      return about(plan).filter((c) => c !== EXIT);
    };
    expect(beside(src)).toEqual([SWING]);
    const a = "at 2550 width 900 hinge left swing in";
    // Each of these clears the box and leaves two doors with no pier between them.
    expect(beside(swap(src, a, "at 2550 width 900 hinge right swing in"))).toEqual(["W_OPENING_OVERLAP"]);
    const pocket = swap(swap(src, a, "at 2550 width 900"), "door id=a", "door pocket id=a");
    expect(beside(pocket)).toEqual(["W_OPENING_OVERLAP"]);
    expect(beside(swap(src, a, "at 2550 width 779 hinge left swing in"))).toEqual(["W_OPENING_OVERLAP"]);
    expect(d.fixes).toBeUndefined();
    expect(d.hints![0]).toBe("Open it to the other side of the wall — `swing out`.");
    expect(d.hints!.join("\n")).not.toMatch(/other jamb|sweeps nothing|Narrow the door to/);
    expect(beside(swap(src, a, "at 2550 width 900 hinge left swing out"))).toEqual([]);
  });
});

describe("a statement that draws a door on two storeys", () => {
  // The leaf is blocked on level 1 as hung, and would be on level 2 on the other jamb.
  const src = (draw: string) => `plan "T" {
  units mm
  component flat() {
    wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
    room id=r at (0,0) size 6000x4000
    door id=d on w at 3000 width 900 hinge left swing in
  }
  level 1 {
    ${draw.replace("NAME", "a")}
    furniture box at (2590,780) size 40x40
  }
  level 2 {
    ${draw.replace("NAME", "b")}
    furniture box at (3370,780) size 40x40
  }
}`;
  it.each(["flat()", "place flat() as NAME at (0,0)"])("%s: names only a change clean on both", (draw) => {
    for (const [from, to] of [
      ["left", "right"],
      ["right", "left"],
    ] as const) {
      const plan = swap(src(draw), "hinge left", `hinge ${from}`);
      const found = lint(plan).filter((d) => d.code === SWING);
      expect(found).toHaveLength(1);
      expect(found[0]!.fixes).toBeUndefined();
      const said = found[0]!.hints!.join("\n");
      // The other jamb is clear here and meets the box on the other storey.
      expect(said).not.toMatch(/this clears it|other jamb/);
      expect(lint(swap(plan, `hinge ${from}`, `hinge ${to}`)).filter((d) => d.code === SWING)).toHaveLength(1);
      expect(said).toContain("Open it to the other side of the wall — `swing out`.");
      expect(lint(swap(plan, "swing in", "swing out")).filter((d) => d.code === SWING)).toEqual([]);
    }
  });

  it.each(["flat()", "place flat() as NAME at (0,0)"])(
    "%s: the flip both storeys found clean is offered, once",
    (draw) => {
      // The post by the hinge stands on both storeys; nothing is by the other jamb on either.
      const both = swap(src(draw), "at (3370,780)", "at (2590,780)");
      const found = lint(both).filter((d) => d.code === SWING);
      expect(found).toHaveLength(2);
      for (const d of found) {
        expect(d.hints![0]).toContain("`hinge right` (this clears it).");
      }
      const edits = found.flatMap((d) => d.fixes ?? []).flatMap((f) => f.edits);
      expect(edits).toHaveLength(1);
      const { start, end } = edits[0]!.span;
      expect(lint(both.slice(0, start) + edits[0]!.newText + both.slice(end)).filter((d) => d.code === SWING)).toEqual(
        [],
      );
      // On level 2 the flipped leaf meets a post too: the flip is named on neither storey, and is no fix.
      const second = "at (2590,780) size 40x40\n  }\n}";
      expect(both).toContain(second);
      const oneBad = both.replace(
        second,
        "at (2590,780) size 40x40\n    furniture box at (3370,780) size 40x40\n  }\n}",
      );
      const kept = lint(oneBad).filter((d) => d.code === SWING);
      expect(kept).toHaveLength(2);
      for (const d of kept) {
        expect(d.fixes).toBeUndefined();
        expect(d.hints).toContain("Open it to the other side of the wall — `swing out`.");
        expect(d.hints!.join("\n")).not.toContain("other jamb");
      }
      expect(lint(swap(oneBad, "swing in", "swing out")).filter((d) => d.code === SWING)).toEqual([]);
    },
  );

  it.each(["flat()", "place flat() as NAME at (0,0)"])(
    "%s: the flip is a fix where one storey alone is blocked, and nothing says it is not",
    (draw) => {
      // Level 2 stands empty, so only level 1 raises the finding; the flip was tried on both.
      const one = src(draw).replace("\n    furniture box at (3370,780) size 40x40", "");
      // The second plan has the blocked storey above the empty one.
      for (const plan of [one, one.replace("level 1 {", "level 3 {")]) {
        const found = lint(plan).filter((d) => d.code === SWING);
        expect(found).toHaveLength(1);
        expect(found[0]!.hints![0]).toBe("Hang the leaf on the other jamb — `hinge right` (this clears it).");
        expect(found[0]!.hints!.join("\n")).not.toMatch(/no fix is offered|cannot be right for all/);
        expect(found[0]!.fixes).toHaveLength(1);
        expect(lint(applyFixes(plan, found[0]!.fixes!).output).filter((d) => d.code === SWING)).toEqual([]);
      }
    },
  );

  it("says where a change clears one storey only, when none clears them all", () => {
    // By the hinge on both storeys, and on level 2 on every other hanging's way too: level 1 alone can be cleared.
    const other = "furniture box at (3370,780) size 40x40";
    const all = ["(2590,780)", "(3370,780)", "(2590,-820)", "(3370,-820)"]
      .map((at) => `furniture box at ${at} size 40x40`)
      .join("\n    ");
    const plan = src("flat()").replace(other, all);
    const [one, two] = lint(plan).filter((d) => d.code === SWING);
    expect(one!.hints![0]).toBe(
      "Hang the leaf on the other jamb — `hinge right` (this clears it on this storey only).",
    );
    expect(one!.hints).toContain(
      "Open it to the other side of the wall — `swing out` (this clears it on this storey only).",
    );
    expect(two!.hints!.join("\n")).not.toMatch(/other jamb|other side of the wall/);
    for (const d of [one!, two!]) expect(d.fixes).toBeUndefined();
    const after = lint(swap(plan, "hinge left", "hinge right")).filter((d) => d.code === SWING);
    expect(after).toHaveLength(1);
  });

  it("says that no other hanging was found on any storey, where each is clean on one alone", () => {
    const blocked = src("flat()")
      .replace("at (2590,780) size 40x40", "at (2590,780) size 40x40\n    furniture box at (3370,-820) size 40x40")
      .replace("at (3370,780) size 40x40", "at (3370,780) size 40x40\n    furniture box at (2590,-820) size 40x40");
    const [d] = lint(blocked).filter((x) => x.code === SWING);
    const said = d!.hints!.join("\n");
    expect(said).toContain(
      "No other `hinge` or `swing` for the door was found that clears this without a new warning on any storey its statement draws a door on.",
    );
    expect(d!.fixes).toBeUndefined();
  });

  it.each(["flat()", "place flat() as NAME at (0,0)"])("%s: W_LEAF_ACROSS_DOORWAY too", (draw) => {
    const body = flat(`${FRONT} hinge left swing into hall
  door id=db between hall and bed at 4650 from start width 800 hinge left swing into bed`)
      .split("\n")
      .slice(2, -1)
      .join("\n");
    // On level 2 a piece stands where the front door's leaf would park on its other jamb.
    const two = (extra: string): string => `plan "T" {
  units mm
  component flat() {
${body}
  }
  level 1 { ${draw.replace("NAME", "a")} }
  level 2 { ${draw.replace("NAME", "b")}
${extra} }
}`;
    const found = lint(two("")).filter((d) => d.code === LEAF);
    expect(found).toHaveLength(2);
    const [one] = lint(
      flat(`${FRONT} hinge left swing into hall
  door id=db between hall and bed at 4650 from start width 800 hinge left swing into bed`),
    ).filter((d) => d.code === LEAF);
    // The two storeys are alike, so each says what the flat by itself does.
    expect(found[0]!.hints![0]!.replaceAll('"a.', '"')).toBe(one!.hints![0]);
    expect(found[0]!.hints!.join("\n")).not.toContain("was checked for");
    // Unlike: a piece by the other jamb on level 2. The flip that clears each doorway brings a warning there.
    const unlike = two("furniture box at (4400,4700) size 40x40");
    const both = lint(unlike).filter((d) => d.code === LEAF);
    expect(both).toHaveLength(2);
    expect(lint(unlike).filter((d) => d.code === SWING)).toEqual([]);
    const flipped = swap(unlike, "width 900 hinge left", "width 900 hinge right");
    expect(lint(flipped).filter((d) => d.code === SWING)).toHaveLength(1);
    for (const d of both) {
      expect(d.hints!.join("\n")).not.toContain("on its other jamb");
      expect(d.hints![0]).toMatch(/^Open .* to the other side of its wall \(flip its `swing`\)\.$/);
    }
  });

  it("a door drawn on one storey of the same plan keeps its hint and its fix", () => {
    const own = src("flat()")
      .replace(/flat\(\)\n(\s+furniture box at \(3370)/, "$1")
      .replace(
        "level 2 {",
        "level 2 {\n    wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }",
      );
    const found = lint(own).filter((d) => d.code === SWING);
    expect(found).toHaveLength(1);
    expect(found[0]!.hints![0]).toContain("(this clears it)");
    expect(found[0]!.fixes).toHaveLength(1);
  });
});

describe("how the statement is written", () => {
  it("a length keeps its fraction of a millimetre", () => {
    const src = `plan "T" {
  units mm
  room id=a at (0,0) size 4000x4000
  room id=b right-of a size 3000x4000
  walls from rooms exterior 200 partition 100
  door id=d between a and b at 2000 from start width 812.8 hinge left swing in head 2032.5
  furniture box at (3500,1700) size 200x200
}`;
    const said = only(src, SWING).hints!.join("\n");
    expect(said).toContain("`door pocket id=d between a and b at 2000 from start width 812.8 head 2032.5`");
  });

  it("W_LEAF_ACROSS_DOORWAY says the kind it names takes no `hinge` or `swing`", () => {
    const src = flat(`${FRONT} hinge left swing into hall
  door id=db between hall and bed at 4650 from start width 800 hinge left swing into bed`);
    const said = only(src, LEAF).hints!.join("\n");
    expect(said).toMatch(/a `pocket` door \((with `slide right`, )?without `hinge` or `swing`\)/);
  });
});

describe("the count", () => {
  it("trying changes takes no column warning from a later door", () => {
    // A hundred columns beside every leaf: checking the changes costs many times what finding the warnings does.
    const n = 300;
    const doors = Array.from({ length: n }, (_, i) => `  door on w at ${20000 + i} width 900 hinge left swing in`);
    const columns = Array.from(
      { length: 100 },
      (_, i) => `  column at (${19600 + (i % 10) * 90},${200 + Math.floor(i / 10) * 60}) size 20x20`,
    );
    const src = `plan "T" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (40000,0) (40000,4000) (0,4000) close }
  room id=r at (0,0) size 40000x4000 label "Room"
${doors.join("\n")}
${columns.join("\n")}
}`;
    const { diagnostics, coverage } = lintWithCoverage(src);
    const byDoor = new Map<number, string>();
    for (const d of diagnostics)
      if (d.code === SWING && !byDoor.has(d.span!.start)) byDoor.set(d.span!.start, d.message);
    expect(byDoor.size).toBe(n);
    for (const said of byDoor.values()) expect(said).toContain("column");
    expect(coverage!.families.flatMap((f) => f.skipped ?? []).map((s) => s.reason)).toContain("column-budget");
  }, 30_000);

  it("past its steps no change is named, and the run says so", () => {
    // Every statement its own, each leaf in a cabinet, all doors of a stack within reach of one another.
    const n = 420;
    const doors = Array.from({ length: n }, (_, i) => `  door on w at ${20000 + i} width 900 hinge left swing in`);
    const src = `plan "T" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (40000,0) (40000,4000) (0,4000) close }
  room id=r at (0,0) size 40000x4000 label "Room"
${doors.join("\n")}
  furniture box at (19000,300) size 3000x300
}`;
    const { diagnostics, coverage } = lintWithCoverage(src);
    const said = diagnostics.filter((d) => d.code === SWING);
    expect(said).toHaveLength(n);
    const last = said[n - 1]!.hints!.join("\n");
    expect(last).toContain(
      "Not every other `hinge`, `swing` or kind of door was checked for the door: the check ran out of steps (see the lint coverage report).",
    );
    expect(last).not.toContain("was found");
    expect(last).not.toMatch(/other jamb|other side of the wall|sweeps nothing/);
    // The first one's changes were all tried.
    expect(said[0]!.hints!.join("\n")).toContain("No other `hinge` or `swing` for the door");
    expect(coverage!.families.flatMap((f) => f.skipped ?? []).map((s) => s.reason)).toContain("hint-budget");
  }, 30_000);

  it("says so when only the kinds of door went unchecked", () => {
    // One statement, `n` doors. The first is blocked as hung; the last is clear, and each other way of hanging it
    // meets a box, so three whole changes are read before a kind is tried.
    const n = 1430;
    const last = n * 2000 - 500;
    const src = `plan "T" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (${n * 2000 + 2000},0) (${n * 2000 + 2000},4000) (0,4000) close }
  room id=r at (0,0) size ${n * 2000 + 2000}x4000 label "Room"
  for i in 0..${n} { door on w at 1500 + i * 2000 width 900 hinge left swing in }
  furniture box at (1090,780) size 40x40
  furniture box at (${last + 380},780) size 40x40
  furniture box at (${last + 380},-820) size 40x40
  furniture box at (${last - 410},-820) size 40x40
}`;
    const { diagnostics, coverage } = lintWithCoverage(src);
    const [d, ...more] = diagnostics.filter((x) => x.code === SWING);
    expect(more).toEqual([]);
    expect(d!.hints!.join("\n")).toContain(
      "No other `hinge` or `swing` for the door was found that clears this without a new warning. A `pocket` door was not checked: the check ran out of steps (see the lint coverage report).",
    );
    expect(coverage!.families.flatMap((f) => f.skipped ?? []).map((s) => s.reason)).toContain("hint-budget");
  }, 30_000);
});
