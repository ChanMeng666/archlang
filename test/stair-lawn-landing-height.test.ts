/**
 * What `W_STAIR_NO_LANDING` can and cannot say about a lawn at the head of a stair (cards RM9.803, RM9.947): it reads
 * whether a lower storey's rooms or closed exterior walls lie under the landing's middle, and the written heights of
 * the flat roofs there.
 *
 * Each row of {@link ROWS} writes by hand what stands under the landing and how high its top is, checks that
 * height against the elevations `describe()` prints, and records the verdict of today beside it.
 *
 * A row with a `knownGap` records a verdict that is wrong, or right only by luck. It is not endorsed: a later card
 * that closes the gap changes that row, and a red row here is then the repair showing, not a break. The gaps are
 * ground that is there and reported missing (`site`, `terrain`), a landing judged by its one middle point
 * (`middle-only`), and a storey with no room, whose floor is never asked about (`no-room`).
 *
 * The judgement table in words is `docs/plans/product-roadmap/design/lawn-landing-height.md`.
 */

import { describe as suite, expect, it } from "vitest";
import { onFootprint } from "../src/analyze/storey-walk.js";
import { compile, type Diagnostic, describe as describePlan, lint, lintCoverage } from "../src/index.js";
import { roofsAbove } from "../src/lint/roofs-above.js";
import { buildLintContext } from "../src/lint/context.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";
import { groundWork, MAX_STAIR_WORK, storeyStairs } from "../src/lint/stair-facts.js";
import { lintStoreys } from "../src/lint/storeys.js";
import { resolvePlan } from "../src/resolve-full.js";

type Box = readonly [x: number, y: number, w: number, h: number];

const ring = ([x, y, w, h]: Box): string => `(${x},${y}) (${x + w},${y}) (${x + w},${y + h}) (${x},${y + h})`;
const room = (id: string, [x, y, w, h]: Box): string =>
  `    room id=${id} at (${x},${y}) size ${w}x${h} label "Hall" uses hall\n`;
const roof = (box: Box, clauses: string): string => `    roof polygon ${ring(box)} ${clauses}\n`;
const shell = (id: string, box: Box): string => `    wall id=${id} exterior thickness 200 { ${ring(box)} close }\n`;

/** The hall beside the stair, clear of the landing (x 0 to 1000, y 0 to 1000). */
const ASIDE: Box = [2000, 0, 3000, 4000];
/** The same hall moved under the landing. */
const UNDER: Box = [0, 0, 3000, 4000];
/** A hall under the landing that leaves the flight's own foot outdoors. */
const NORTH: Box = [0, 0, 3000, 1000];

interface Building {
  /** The statements of the lowest storey. */
  low?: string;
  /** The rooms and roofs of the middle storey, where the stair starts. */
  mid?: string;
  /** The rooms of the top storey. */
  top?: string;
  /** What the top storey draws beyond the stair's head. */
  ground?: string;
  /** What the plan says before its storeys. */
  head?: string;
  /** The three storeys' numbers. */
  numbers?: readonly [number, number, number];
  /** The three storeys' heights, or `null` for a plan that writes none. */
  heights?: readonly [number, number, number] | null;
}

const LAWN = "lawn at (0,0) size 1000x1000";

const building = (b: Building): string => {
  const [n0, n1, n2] = b.numbers ?? [0, 1, 2];
  const heights = b.heights === undefined ? ([3000, 2400, 3000] as const) : b.heights;
  const height = (i: 0 | 1 | 2): string => (heights ? ` height ${heights[i]}` : "");
  return `plan "P" {
  units mm
${b.head ?? (heights ? "  datum level 0\n" : "")}  level ${n0} "L${n0}"${height(0)} {
${b.low ?? room("wide", ASIDE)}  }
  level ${n1} "L${n1}"${height(1)} {
${b.mid ?? room("r", ASIDE)}    outdoor paving at (0,3800) size 1000x1500
    stair id=s at (0,1000) size 1000x2800 dir up
  }
  level ${n2} "L${n2}"${height(2)} {
${b.top ?? room("r", ASIDE)}    outdoor ${b.ground ?? LAWN}
    stair id=s at (0,1000) size 1000x2800 dir down
  }
}`;
};

const landings = (src: string): Diagnostic[] => lint(src).filter((d) => d.code === "W_STAIR_NO_LANDING");
const errors = (src: string): Diagnostic[] => compile(src).diagnostics.filter((d) => d.severity === "error");
const stairs = (src: string) => lintCoverage(src)!.families.find((f) => f.family === "stairs")!;
const skips = (src: string): string[] => (stairs(src).skipped ?? []).map((s) => s.reason);

const NO_FLOOR = "there is no floor, where a landing as long as the flight is wide needs 1000 mm (1000 mm short).";
const ENDS_600 =
  "the floor ends 600 mm past the top step, where a landing as long as the flight is wide needs 1000 mm (400 mm short).";

interface Row {
  name: string;
  plan: Building;
  /** Whether anything `onFootprint` reads (a room, a closed exterior ring) lies under the landing's middle. */
  projection: boolean;
  /** The written top of the flat roof under the landing: the storey it is drawn on and its `eaves`. */
  top?: { level: number; eaves: number };
  /** The lawn's level less that top, in mm, by hand. */
  gap?: number;
  /** What the written heights settle. `unread`: the source says nothing that fixes one height under the landing. */
  height: "level" | "apart" | "unread" | "nothing-under";
  /** Today's verdict at the head: `null` for silence. */
  verdict: string | null;
  /** Why today's verdict is not to be relied on (the header). */
  knownGap?: "site" | "terrain" | "middle-only" | "no-room";
  skips?: string[];
}

const ROWS: readonly Row[] = [
  {
    name: "A: a flat roof two storeys down, 2400 mm under the lawn",
    plan: { low: room("wide", UNDER) + roof(UNDER, "eaves 3000") },
    projection: true,
    top: { level: 0, eaves: 3000 },
    gap: 2400,
    height: "apart",
    verdict:
      "there is no floor (over the floor of level 0 the lawn is at 5400 mm and the flat roof under it at 3000 mm, 2400 mm lower), where a landing as long as the flight is wide needs 1000 mm (1000 mm short).",
  },
  {
    name: "B: that hall and roof moved 2000 mm right, nothing under the landing",
    plan: { low: room("wide", ASIDE) + roof(ASIDE, "eaves 3000") },
    projection: false,
    height: "nothing-under",
    verdict: NO_FLOOR,
  },
  {
    name: "C: B with the hall directly below drawn under the landing, its roof unwritten",
    plan: { low: room("wide", ASIDE) + roof(ASIDE, "eaves 3000"), mid: room("r", NORTH) },
    projection: true,
    height: "unread",
    verdict: null,
  },
  {
    name: "level: the storey directly below writes a flat roof at the lawn's level",
    plan: { mid: room("r", NORTH) + roof(NORTH, "eaves 2400") },
    projection: true,
    top: { level: 1, eaves: 2400 },
    gap: 0,
    height: "level",
    verdict: null,
  },
  {
    name: "level: a hall two storeys high carries the roof up to the lawn",
    plan: { low: room("wide", UNDER) + roof(UNDER, "eaves 5400") },
    projection: true,
    top: { level: 0, eaves: 5400 },
    gap: 0,
    height: "level",
    verdict: null,
  },
  {
    name: "apart: the storey directly below writes its flat roof 400 mm too low",
    plan: { mid: room("r", NORTH) + roof(NORTH, "eaves 2000") },
    projection: true,
    top: { level: 1, eaves: 2000 },
    gap: 400,
    height: "apart",
    verdict:
      "there is no floor (over the floor of level 1 the lawn is at 2400 mm and the flat roof under it at 2000 mm, 400 mm lower), where a landing as long as the flight is wide needs 1000 mm (1000 mm short).",
  },
  {
    name: "a flat roof at the lawn's level with no room or closed wall under it holds the lawn up",
    plan: { low: room("wide", ASIDE) + roof(UNDER, "eaves 5400") },
    projection: false,
    top: { level: 0, eaves: 5400 },
    gap: 0,
    height: "level",
    verdict: null,
  },
  {
    name: "no heights, a hall two storeys down under the landing",
    plan: { low: room("wide", UNDER), heights: null },
    projection: true,
    height: "unread",
    verdict: null,
    skips: ["no-storey-height"],
  },
  {
    name: "no heights, nothing under the landing",
    plan: { heights: null },
    projection: false,
    height: "nothing-under",
    verdict: NO_FLOOR,
    skips: ["no-storey-height"],
  },
  {
    name: "a pitched roof directly under the landing has no one height",
    plan: { mid: room("r", NORTH) + roof(NORTH, "ridge x pitch 30 eaves 2000") },
    projection: true,
    height: "unread",
    verdict: null,
  },
  {
    name: "the ground round the building is not read: a site whose `ground` is at the lawn's level",
    plan: { head: "  datum level 0\n  site { street south ground 5400 }\n" },
    projection: false,
    height: "level",
    verdict: NO_FLOOR,
    knownGap: "site",
  },
  {
    name: "sloping ground is not read: a terrain that passes the lawn's level under the landing's middle",
    plan: {
      head: "  datum level 0\n  site { street south terrain { tri (-9000,-9000,4450) (20000,-9000,4450) (-9000,20000,7350) } }\n",
    },
    projection: false,
    height: "unread",
    verdict: NO_FLOOR,
    knownGap: "terrain",
  },
  {
    name: "a garden on storey 0 is the ground, whatever lies under it",
    plan: { numbers: [-2, -1, 0] },
    projection: false,
    height: "nothing-under",
    verdict: null,
  },
  {
    name: "apart: a lawn on storey 1 over the basement alone, 2400 mm over the basement's flat roof",
    plan: { numbers: [-1, 0, 1], low: room("wide", UNDER) + roof(UNDER, "eaves 3000") },
    projection: true,
    top: { level: -1, eaves: 3000 },
    gap: 2400,
    height: "apart",
    verdict:
      "there is no floor (over the floor of level -1 the lawn is at 5400 mm and the flat roof under it at 3000 mm, 2400 mm lower), where a landing as long as the flight is wide needs 1000 mm (1000 mm short).",
  },
  {
    name: "a hall under half of the landing, its edge on the middle",
    plan: { low: room("wide", [0, 0, 500, 4000]) },
    projection: true,
    height: "unread",
    verdict: null,
    knownGap: "middle-only",
  },
  {
    name: "the same hall 1 mm short of the middle",
    plan: { low: room("wide", [0, 0, 499, 4000]) },
    projection: false,
    height: "unread",
    verdict: NO_FLOOR,
    knownGap: "middle-only",
  },
  {
    name: "several faces: a strip 20 mm wide under the middle speaks for the whole landing",
    plan: { low: room("wide", [490, 0, 20, 4000]) },
    projection: true,
    height: "unread",
    verdict: null,
    knownGap: "middle-only",
  },
  {
    name: "several faces: two halls under all but 20 mm of the landing, the middle between them",
    plan: { low: room("w1", [0, 0, 490, 4000]) + room("w2", [510, 0, 490, 4000]) },
    projection: false,
    height: "unread",
    verdict: NO_FLOOR,
    knownGap: "middle-only",
  },
  {
    name: "several faces: two storeys share the landing at two heights",
    plan: {
      low: room("wide", [0, 0, 500, 4000]) + roof([0, 0, 500, 4000], "eaves 3000"),
      mid: room("r", [500, 0, 3000, 1000]) + roof([500, 0, 3000, 1000], "eaves 2400"),
    },
    projection: true,
    height: "unread",
    verdict: null,
    knownGap: "middle-only",
  },
  {
    name: "a closed exterior wall under the landing counts as a hall does",
    plan: { low: room("wide", ASIDE) + shell("o", [-3000, -3000, 9000, 9000]) },
    projection: true,
    height: "unread",
    verdict: null,
  },
  {
    name: "a courtyard of the storey below is a hole",
    plan: {
      low: room("wide", ASIDE) + shell("o", [-3000, -3000, 9000, 9000]) + shell("i", [-500, -500, 2000, 5000]),
    },
    projection: false,
    height: "nothing-under",
    verdict: NO_FLOOR,
  },
  {
    name: "the lawn itself is measured: 600 mm of it on a roof is 400 mm short",
    plan: { low: room("wide", UNDER), ground: "lawn at (0,400) size 1000x600" },
    projection: true,
    height: "unread",
    verdict: ENDS_600,
  },
  {
    name: "level: a roof with no room under it on the storey directly below, over a hall roofed 2400 mm lower",
    plan: {
      low: room("wide", UNDER) + roof(UNDER, "eaves 3000"),
      mid: room("r", ASIDE) + roof(NORTH, "eaves 2400"),
    },
    projection: true,
    top: { level: 1, eaves: 2400 },
    gap: 0,
    height: "level",
    verdict: null,
  },
  {
    name: "B with no room on the lawn's storey: nothing is under the landing and nothing is said",
    plan: { low: room("wide", ASIDE) + roof(ASIDE, "eaves 3000"), top: "" },
    projection: false,
    height: "nothing-under",
    verdict: null,
    knownGap: "no-room",
  },
];

/** The lawn's storey of `src` as `lint()` reads it, and how often measuring its stairs asks what is under the lawn. */
const lawnReads = (src: string): number => {
  const { ir, levels, plan } = resolvePlan(src);
  const top = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm, { plan, roofs: roofsAbove }).at(-1)!;
  const { lawnInAir, ...rest } = top.building!;
  let asked = 0;
  storeyStairs(
    buildLintContext(top.ir, DEFAULT_RULESET, [], {
      ...rest,
      lawnInAir: (p, spend) => {
        asked++;
        return lawnInAir!(p, spend);
      },
    }),
  );
  return asked;
};

/** The levels `describe()` prints, by storey number: `heights.elevation`, absent when no height is written. */
const elevations = (src: string): Map<number, number | undefined> =>
  new Map(describePlan(src).levels!.map((l) => [l.level, l.heights?.elevation]));

suite("a lawn at a stair's head: what is under it, and what today's check says (RM9.803)", () => {
  it.each(ROWS.map((r) => [r.name, r] as const))("%s", (_name, row) => {
    const src = building(row.plan);
    expect(errors(src)).toEqual([]);

    // The height, from the source's own numbers and the elevations describe() prints.
    const at = elevations(src);
    const lawn = Math.max(...at.keys());
    expect(row.gap === undefined).toBe(row.top === undefined);
    if (row.top) {
      expect(at.get(lawn)! - (at.get(row.top.level)! + row.top.eaves)).toBe(row.gap);
      expect(row.height).toBe(row.gap === 0 ? "level" : "apart");
    }
    // What the row says is under the middle is what the lower storeys draw there.
    const lower = resolvePlan(src).levels.slice(0, -1);
    expect(lower.some((l) => onFootprint({ x: 500, y: 500 }, l.ir))).toBe(row.projection);
    // A verdict the written heights contradict is always marked as a gap.
    if (row.height === (row.verdict === null ? "apart" : "level")) expect(row.knownGap).toBeDefined();
    if (row.plan.heights === null) expect([...at.values()]).toEqual([undefined, undefined, undefined]);

    // The verdict, at the head of the one stair, on the lawn's storey.
    const found = landings(src);
    expect(found.map((d) => [d.level, d.message])).toEqual(
      row.verdict === null
        ? []
        : [[lawn, `The stair in the middle of the plan on level ${lawn} has no landing at its head: ${row.verdict}`]],
    );
    // The check ran: silence above is a verdict, not a check left out.
    expect(skips(src)).toEqual(row.skips ?? []);
    expect(stairs(src).status).toBe(row.skips ? "partial" : "ran");
  });

  it("with no room on the lawn's storey the ground is never asked about, and the check still says it ran", () => {
    const b = ROWS[1]!.plan;
    expect(lawnReads(building(b))).toBe(1);
    const bare = building({ ...b, top: "" });
    expect(lawnReads(bare)).toBe(0);
    expect(landings(bare)).toEqual([]);
    expect(stairs(bare)).toMatchObject({ status: "ran" });
    // Not the lawn alone: with no ground drawn at all beyond the head, that storey is as silent.
    const none = bare.replace(`    outdoor ${LAWN}\n`, "");
    expect(none).not.toBe(bare);
    expect(landings(none)).toEqual([]);
  });

  it("the three storeys of A, B and C stand at 0, 3000 and 5400 mm", () => {
    for (const row of ROWS.slice(0, 3))
      expect([...elevations(building(row.plan)).entries()], row.name).toEqual([
        [0, 0],
        [1, 3000],
        [2, 5400],
      ]);
  });

  it("the other warnings of A, B and C are the same six: no door is drawn", () => {
    for (const row of ROWS.slice(0, 3))
      expect(
        lint(building(row.plan))
          .filter((d) => d.code !== "W_STAIR_NO_LANDING")
          .map((d) => `${d.level} ${d.code}`)
          .sort(),
        row.name,
      ).toEqual([0, 1, 2].flatMap((n) => [`${n} W_NO_ENTRANCE`, `${n} W_ROOM_DISCONNECTED`]));
  });

  it("over a footprint the roof's written height decides; with nothing under the landing none does", () => {
    let read = 0;
    // The lawn is at 3000 + storey: 5100, 5400, 6000 and 9000. The roof is lower at 2400 and 3000, level at
    // 3000 + storey, and level or higher at 9000.
    for (const [low, counts] of [
      [UNDER, [1, 1, 0, 0]],
      [ASIDE, [1, 1, 1, 1]],
    ] as const)
      for (const storey of [2100, 2400, 3000, 6000])
        for (const [i, eaves] of [2400, 3000, 3000 + storey, 9000].entries()) {
          const src = building({
            low: room("wide", low) + roof(low, `eaves ${eaves}`),
            heights: [3000, storey, 3000],
          });
          expect(errors(src)).toEqual([]);
          expect(landings(src), `${low} ${storey} ${eaves}`).toHaveLength(counts[i]!);
          read++;
        }
    expect(read).toBe(32);
  });
});

const TURNS = [
  "",
  " rotate 90",
  " rotate 180",
  " rotate 270",
  " mirror x",
  " mirror y",
  " rotate 90 mirror x",
  " rotate 90 mirror y",
];

suite("the same verdicts turned, mirrored and written backwards, and the hint pasted back", () => {
  /** A, B or C with each storey in a component, all three placed by `turn`; `back` writes the rings backwards.
   *  Without the roof, which no component may hold. */
  const placed = (
    low: Box,
    mid: Box,
    turn: string,
    back: boolean,
    ground = "lawn",
    moved = false,
    well = moved,
  ): string => {
    const x = moved ? 3000 : 0;
    const pts = (b: Box): string => (back ? ring(b).split(" ").reverse().join(" ") : ring(b));
    return `plan "P" {
  units mm
  datum level 0
  component low() {
    room id=wide polygon ${pts(low)} label "Hall" uses hall
  }
  component mid() {
    room id=r polygon ${pts(mid)} label "Hall" uses hall
    outdoor paving polygon ${pts([x, moved ? 4000 : 3800, 1000, 1500])}
    stair id=s at (${x},1000) size 1000x2800 dir up
  }
  component top() {
    room id=r polygon ${pts(ASIDE)} label "Hall" uses hall
    outdoor ${ground} polygon ${pts([0, 0, 1000, 1000])}
    stair id=s at (${x},1000) size 1000x2800 dir down
${well ? "    void id=g at (3000,1000) size 1000x2800\n" : ""}  }
  level 0 height 3000 { place low() as g at (0,0)${turn} }
  level 1 height 2400 { place mid() as g at (0,0)${turn} }
  level 2 height 3000 { place top() as g at (0,0)${turn} }
}`;
  };
  const frames = TURNS.flatMap((turn) => [false, true].map((back) => [turn, back] as const));

  it.each(frames)("place%s, rings backwards: %s", (turn, back) => {
    const read = (src: string): number => {
      expect(errors(src)).toEqual([]);
      return landings(src).length;
    };
    expect(read(placed(UNDER, ASIDE, turn, back))).toBe(0);
    expect(read(placed(ASIDE, NORTH, turn, back))).toBe(0);
    const bad = placed(ASIDE, ASIDE, turn, back);
    expect(read(bad)).toBe(1);
    expect(landings(bad)[0]!.message).toContain(NO_FLOOR);

    // Each remedy the hint names, pasted in: the landing warning goes, and no other code comes.
    const [hint, ...more] = landings(bad)[0]!.hints!;
    expect(more).toEqual([]);
    expect(hint).toMatch(/^Draw `paving`, a `deck` or another firm surface beyond the head of `g\.s` /);
    expect(hint).toContain(", or move the stair, so 1000 mm of it, 1000 mm wide, stands clear beyond its head;");
    const codes = new Set(lint(bad).map((d) => d.code));
    const remedies = [
      placed(ASIDE, ASIDE, turn, back, "paving"),
      placed(ASIDE, ASIDE, turn, back, "deck"),
      placed(ASIDE, ASIDE, turn, back, "patio"),
      // The stair moved into the halls, its head stepped off onto their floor, with the stairwell it then needs.
      placed(ASIDE, ASIDE, turn, back, "lawn", true),
    ];
    for (const [i, src] of remedies.entries()) {
      expect(read(src), `remedy ${i}`).toBe(0);
      expect(
        lint(src)
          .map((d) => d.code)
          .filter((c) => !codes.has(c)),
        `remedy ${i}`,
      ).toEqual([]);
    }
    // Moved into the halls without that stairwell, it is owed one, and the hint does not say so.
    const noWell = lint(placed(ASIDE, ASIDE, turn, back, "lawn", true, false)).map((d) => d.code);
    expect(noWell).toContain("W_STAIR_NO_VOID");
    expect(noWell).not.toContain("W_STAIR_NO_LANDING");
    expect(hint).not.toMatch(/void|stairwell/);
  });
});

suite("the counted work of reading what is under a lawn", () => {
  const WALLS = 40;
  /** `n` stairs in a row whose heads meet one lawn over nothing, and {@link WALLS} walls of `pad` points in all to
   *  read on storey 0. */
  const row = (n: number, pad: number): string => {
    const flights = (dir: string): string =>
      Array.from({ length: n }, (_, i) => `    stair id=s${i} at (${i * 1100},1000) size 1000x2800 dir ${dir}`).join(
        "\n",
      );
    const walls = Array.from({ length: WALLS }, (_, k) => {
      const points = Math.floor((pad + k) / WALLS);
      const at = Array.from({ length: points }, (_, i) => `(${i * 400},${50_000 + k * 2000 + (i % 2) * 300})`);
      return `    wall id=w${k} partition thickness 100 { ${at.join(" ")} }`;
    }).join("\n");
    return `plan "P" {
  units mm
  level 0 height 3000 {
${walls}
  }
  level 1 height 2400 {
    outdoor paving at (0,3800) size ${n * 1100}x1500
${flights("up")}
  }
  level 2 height 3000 {
    room id=q at (0,9000) size 3000x3000 label "Hall" uses hall
    outdoor lawn at (0,0) size ${n * 1100}x1000
${flights("down")}
  }
}`;
  };

  it("past the budget the storey is skipped by name, never passed", { timeout: 30_000 }, () => {
    const n = 100;
    // Each landing owes: its own read (the room, the lawn, 1), the lawn's 4 edges and the measure of the two that
    // cross the band's depths, and the two storeys below: 1, each element, and each point of a wall.
    const fixed = 3 + 4 + groundWork(0, 2, 1) + (1 + WALLS) + (1 + n + 1);
    const pad = MAX_STAIR_WORK / n - fixed;
    expect(pad).toBe(19_832);

    const fits = row(n, pad);
    expect(errors(fits)).toEqual([]);
    expect(landings(fits)).toHaveLength(n);
    // Nothing is left there for the rules that compare stairs with each other. Well inside the budget nothing is skipped.
    const small = row(n, WALLS * 2);
    expect(landings(small)).toHaveLength(n);
    expect(skips(small)).toEqual([]);

    // One more point: every one of those landings still hangs over nothing, and none is reported. The skip
    // is what tells that silence from a pass.
    const over = row(n, pad + 1);
    expect(landings(over)).toEqual([]);
    expect(stairs(over)).toMatchObject({ status: "partial" });
    expect(stairs(over).skipped!.find((s) => s.reason === "stair-budget")).toMatchObject({ levels: [2] });
  });

  it("each lower storey is charged before it is read, and a refusal stops the search", () => {
    const { ir, levels, plan } = resolvePlan(building(ROWS[1]!.plan));
    const storeys = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm, { plan, roofs: roofsAbove });
    const ask = (p: { x: number; y: number }, allow: number): [boolean, number[]] => {
      const asked: number[] = [];
      const inAir = storeys[2]!.building!.lawnInAir!(p, (n) => asked.push(n) <= allow);
      return [inAir, asked];
    };
    // Storey 0: 1 and its room and roof. Storey 1: 1 and its room, paving and stair.
    expect(ask({ x: 500, y: 500 }, 2)).toEqual([true, [3, 4]]);
    // Refused, it answers "not in the air", which is why the caller must decline the whole storey, as above.
    expect(ask({ x: 500, y: 500 }, 1)).toEqual([false, [3, 4]]);
    expect(ask({ x: 500, y: 500 }, 0)).toEqual([false, [3]]);
    // Under the hall on the lowest storey: its flat roof's 4 corners, then the storey above it, refused here.
    expect(ask({ x: 2500, y: 500 }, 2)).toEqual([false, [3, 4, 4]]);
    expect(storeys[0]!.building!.lawnInAir).toBeUndefined();
  });
});
