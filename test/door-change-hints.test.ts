/**
 * What `W_SWING_OBSTRUCTED` and `W_LEAF_ACROSS_DOORWAY` offer instead of a door (card RM9.552): another hinge,
 * another swing or a door with no swinging leaf is named only when the door so changed raises nothing about a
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

  it("names `sliding` where a window or a door takes the wall on both sides", () => {
    const src = beside(2700).replace(
      line(2700),
      `${line(2700)}\n  opening between liv and hall at 1500 from start width 700\n  opening between liv and hall at 3900 from start width 700`,
    );
    const got = statement(only(src, SWING));
    expect(got).toBe("door sliding id=dl between liv and hall at 2700 from start width 800");
    const next = swap(src, line(2700), got);
    expect(errors(next)).toEqual([]);
    expect(about(next)).not.toContain(SWING);
    // The pocket door it does not name has no room.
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
    expect(d.hints!.join("\n")).toContain("nor a `sliding` door,");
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
    expect(alone[0]!.fixes).toHaveLength(1);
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

describe("the count", () => {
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
    expect(last).toContain("No other `hinge` or `swing`");
    expect(coverage!.families.flatMap((f) => f.skipped ?? []).map((s) => s.reason)).toContain("hint-budget");
  }, 30_000);
});
