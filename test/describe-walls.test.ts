/**
 * `describe --facts walls` (RM7.2): every wall as drawn, one row a wall.
 *
 * What is pinned here, over every shipped example and each of its storeys:
 *
 *  - the rows are `drawnView(ir).walls`, in order, so their ids are `heights.walls[]`'s ids where
 *    that block is open;
 *  - the derived rows are the `walls from rooms` statements' own pieces (`_derivedWalls`): the same
 *    points, so their union is the derived wall core the drawing draws, read and never recomputed;
 *  - an authored wall's row and its row in `planToJson().walls` agree on every field both carry
 *    (a second reading of the same wall, by other code);
 *  - each derived row's `spec` is a `derived_walls[].name` of its storey;
 *  - by category, the standing rows (no `status demolish`) count and measure what
 *    `describe --facts quantities` reports for the category;
 *
 * and, on small plans, each field's own condition. The default summary staying byte-identical when
 * the fact is not asked for is `test/describe-facts.test.ts`'s law, which runs over the same corpus.
 */

import { describe as suite, expect, it } from "vitest";
import { haus, inside, survey } from "./helpers/wall-survey.js";
import { describe, impact, planJsonToArch, planToJson, type SceneSummary, type WallFact } from "../src/index.js";
import { resolvePlan } from "../src/resolve-full.js";
import { wallCentrelineLength } from "../src/analyze/quantities.js";
import { drawnView, type ResolvedPlan, type RWall, type RWallsFromRooms } from "../src/ir.js";
import { runArch } from "./helpers/cli.js";
import { EXAMPLE_FILES, EXAMPLES_WORLD } from "./helpers/d4-oracle.js";

type Storey = Pick<SceneSummary, "walls" | "heights" | "derived_walls" | "quantities">;

const plan = (body: string): string => `plan "W" {\n  units mm\n${body}\n}\n`;
const wallsOf = (src: string): WallFact[] => {
  const s = describe(src, { facts: ["walls"] });
  expect(s.ok, JSON.stringify(s.diagnostics)).toBe(true);
  return s.walls!;
};

/** Each storey's summary beside the storey it was read from. */
function storeys(src: string): Array<{ facts: Storey; ir: ResolvedPlan }> {
  const s = describe(src, { world: EXAMPLES_WORLD, facts: ["walls", "quantities"] });
  const r = resolvePlan(src, { world: EXAMPLES_WORLD });
  if (!s.ok || !r.ir) return [];
  if (!s.levels) return [{ facts: s, ir: r.ir }];
  expect(s.levels.length).toBe(r.levels.length);
  return s.levels.map((l, i) => ({ facts: l, ir: r.levels[i]!.ir }));
}

const xy = (pts: readonly { x: number; y: number }[]): string => pts.map((p) => `${p.x},${p.y}`).join(" ");

it("matches the seven-wall survey and its explicit rooms against independent axes", () => {
  const tape = haus(survey(true) + inside(true));
  const axis = haus(survey(false) + inside(false));
  expect(wallsOf(tape)).toEqual(wallsOf(axis));
  expect(describe(tape).rooms).toEqual(describe(axis).rooms);
});

it("keeps four authored hosts, measures from the resolved start and imports ordinary axes", () => {
  const src = haus(
    survey(true) + "\nwindow on w_aussenflur at 50% width 700\ndoor on w_aussenterasse at 2000 width 800",
  );
  const walls = wallsOf(src);
  expect(walls).toHaveLength(4);
  expect(walls.every((w) => w.source === "authored")).toBe(true);
  expect(walls.map((w) => w.points)).toEqual([
    [
      { x: 360, y: 360 },
      { x: 7190, y: 360 },
    ],
    [
      { x: 7190, y: 360 },
      { x: 7190, y: 7640 },
    ],
    [
      { x: 360, y: 7640 },
      { x: 7190, y: 7640 },
    ],
    [
      { x: 360, y: 360 },
      { x: 360, y: 7640 },
    ],
  ]);
  const again = planJsonToArch(planToJson(src).json!).source!;
  expect(again).not.toContain("face ");
  expect(again).toContain("at (3775,360)");
  expect(again).toContain("at (360,2360)");
  expect(wallsOf(again)).toEqual(walls);
  const lock = impact(src, src.replace("660", "620"), { lock: ["w_aussenflur"] }).lock;
  expect(lock).toMatchObject({ ok: false, violations: [{ id: "w_aussenflur", change: "resized" }] });
});

suite("describe --facts walls over the examples", () => {
  let derivedSeen = 0;
  let heightsSeen = 0;
  let authoredSeen = 0;
  it.each(Object.keys(EXAMPLE_FILES))(
    "%s",
    (rel) => {
      const src = EXAMPLE_FILES[rel]!;
      const all = storeys(src);
      // The top level repeats the lowest storey.
      const top = describe(src, { world: EXAMPLES_WORLD, facts: ["walls"] });
      if (top.ok && top.levels) expect(top.walls).toEqual(top.levels[0]!.walls);
      for (const { facts, ir } of all) {
        const rows = facts.walls!;
        const drawn = drawnView(ir);
        expect(rows.map((w) => w.id)).toEqual(drawn.walls.map((w) => w.id));
        if (facts.heights) {
          heightsSeen++;
          expect(rows.map((w) => w.id)).toEqual(facts.heights.walls.map((w) => w.id));
          if (ir._heightsAuthored) expect(rows.map((w) => w.height)).toEqual(facts.heights.walls.map((w) => w.height));
        }
        if (!ir._heightsAuthored) for (const w of rows) expect("height" in w).toBe(false);

        // The derived rows are the statements' own pieces, point for point.
        const pieces: RWall[] = drawn.elements.flatMap((e) =>
          e.kind === "walls" ? (e as RWallsFromRooms)._derivedWalls : [],
        );
        const derived = rows.filter((w) => w.source === "rooms");
        derivedSeen += derived.length;
        expect(derived.map((w) => `${w.id}|${w.closed}|${w.thickness}|${xy(w.points)}`)).toEqual(
          pieces.map((w) => `${w.id}|${w.closed}|${w.thickness}|${xy(w.points)}`),
        );
        const specs = new Set((facts.derived_walls ?? []).filter((r) => r.from === "rooms").map((r) => r.name));
        for (const w of derived) {
          expect(w.spec, w.id).toBeDefined();
          if (w.status !== "demolish") expect(specs.has(w.spec!), `${w.id} → ${w.spec}`).toBe(true);
        }
        for (const w of rows) if (w.source !== "rooms") expect("spec" in w, w.id).toBe(false);

        // An authored wall, read a second time by Plan JSON: every field both carry is equal.
        if (all.length === 1) {
          const exported = planToJson(src, { world: EXAMPLES_WORLD }).json?.walls ?? [];
          const authored = rows.filter((w) => w.source !== "rooms");
          expect(authored.map((w) => w.id)).toEqual(exported.map((w) => w.id));
          authored.forEach((w, i) => {
            const x = exported[i]!;
            authoredSeen++;
            expect(
              {
                category: w.category,
                points: w.points,
                thickness: w.thickness,
                height: w.height,
                status: w.status,
                closed: w.closed,
                material: w.material,
              },
              w.id,
            ).toEqual({
              category: x.category,
              points: x.points,
              thickness: x.thickness,
              height: x.height,
              status: x.status,
              closed: x.closed,
              material: x.material,
            });
          });
        }

        // By category, the standing rows are what the quantities count and measure.
        const byId = new Map(drawn.walls.map((w) => [w.id, w]));
        const cats = new Map<string, { count: number; centre: number }>();
        for (const w of rows) {
          if (w.status === "demolish") continue;
          const c = cats.get(w.category) ?? { count: 0, centre: 0 };
          c.count++;
          c.centre += wallCentrelineLength(byId.get(w.id)!);
          cats.set(w.category, c);
        }
        const q = new Map<string, { count: number; centre: number }>();
        for (const row of facts.quantities!.walls) {
          if ((row as { status?: string }).status === "demolish") continue;
          const c = q.get(row.category) ?? { count: 0, centre: 0 };
          c.count += row.count;
          c.centre += row.length_centreline_mm;
          q.set(row.category, c);
        }
        expect([...cats.keys()].sort()).toEqual([...q.keys()].sort());
        for (const [cat, c] of cats) {
          expect(c.count, cat).toBe(q.get(cat)!.count);
          // Each quantities row is rounded to whole mm; so many rows, so many halves.
          expect(Math.abs(c.centre - q.get(cat)!.centre), cat).toBeLessThanOrEqual(3);
        }
      }
    },
    30_000,
  );

  it("the corpus exercises derived pieces and the heights block", () => {
    expect(derivedSeen).toBeGreaterThan(0);
    expect(heightsSeen).toBeGreaterThan(0);
    expect(authoredSeen).toBeGreaterThan(0);
  });
});

const TILING = `  room id=a at (0,0) size 4000x3000 uses living
  room id=b at (4000,0) size 3000x3000 uses bedroom
`;

suite("describe --facts walls: the fields", () => {
  it("is absent unless asked for, and an empty list on a plan with no wall", () => {
    const src = plan("  room id=a at (0,0) size 4000x3000 uses living");
    expect("walls" in describe(src)).toBe(false);
    expect(describe(src, { facts: ["walls"] }).walls).toEqual([]);
  });

  it("an authored wall: its id, points and thickness, and no derivation key", () => {
    const rows = wallsOf(plan("  wall id=w exterior thickness 200 { (0,0) (4000,0) (4000,3000) }"));
    expect(rows).toEqual([
      {
        id: "w",
        source: "authored",
        category: "exterior",
        thickness: 200,
        points: [
          { x: 0, y: 0 },
          { x: 4000, y: 0 },
          { x: 4000, y: 3000 },
        ],
        closed: false,
      },
    ]);
  });

  it("an arc stands on the point its edge arrives at, as in Plan JSON", () => {
    const rows = wallsOf(plan("  wall id=w exterior thickness 200 { (0,0) arc (2000,0) radius 1000 cw (4000,0) }"));
    expect(rows[0]!.points).toEqual([
      { x: 0, y: 0 },
      { x: 2000, y: 0, arc: { radius: 1000, dir: "cw" } },
      { x: 4000, y: 0 },
    ]);
  });

  it("an arc past half a turn says `major`; a mirrored `place` turns the arc the other way", () => {
    const major = wallsOf(
      plan("  wall id=w exterior thickness 200 { (0,0) arc (2000,0) radius 1200 cw major (4000,0) }"),
    );
    expect(major[0]!.points[1]).toEqual({ x: 2000, y: 0, arc: { radius: 1200, dir: "cw", major: true } });
    const placed = wallsOf(
      plan(
        "  component c() {\n    wall id=w exterior thickness 200 { (0,0) arc (2000,0) radius 1000 cw (4000,0) }\n  }\n  place c() as p at (0,0)\n  place c() as q at (10000,0) mirror x",
      ),
    );
    expect(placed.map((w) => [w.id, w.instance, w.component, w.points[1]])).toEqual([
      ["p.w", "p", "c", { x: 2000, y: 0, arc: { radius: 1000, dir: "cw" } }],
      ["q.w", "q", "c", { x: 8000, y: 0, arc: { radius: 1000, dir: "ccw" } }],
    ]);
  });

  it("a material is named only when it is not the default; height only when the plan authors heights", () => {
    const body = "  wall id=w exterior thickness 200 material brick { (0,0) (4000,0) }";
    expect(wallsOf(plan(body))[0]).toMatchObject({ material: "brick" });
    expect("height" in wallsOf(plan(body))[0]!).toBe(false);
    const tall = wallsOf(
      plan(`  height 2700\n${body}\n  wall id=v exterior thickness 200 height 2100 { (0,500) (4000,500) }`),
    );
    expect(tall.map((w) => w.height)).toEqual([2700, 2100]);
    expect("material" in tall[1]!).toBe(false);
  });

  it("`load_bearing` is the word as written: on that wall's row alone, `true`, and only when asked (RM9.1037)", () => {
    const body = (word: string) => `  component c() {
    wall id=w partition thickness 200${word} { (0,0) arc (2000,0) radius 1000 cw (4000,0) }
  }
  level 1 {
    ${TILING}
    wall id=mid partition thickness 100${word} between a and b
    wall id=old partition thickness 100 status demolish${word} { (1000,0) (1000,3000) }
    wall id=plain partition thickness 100 { (2000,0) (2000,3000) }
    door id=d at (4000,1000) width 800 wall mid
    walls from rooms exterior 200 partition 100
  }
  level 2 {
    place c() as p at (0,0) mirror x
    place c() as q at (10000,0) rotate 90
  }`;
    const read = (word: string) => {
      const s = describe(plan(body(word)), { facts: ["walls"] });
      expect(s.ok, JSON.stringify(s.diagnostics)).toBe(true);
      return s;
    };
    const marked = read(" load_bearing");
    const bare = read("");
    const ids = (s: SceneSummary) =>
      s.levels!.map((l) => l.walls!.filter((w) => "load_bearing" in w).map((w) => [w.id, w.load_bearing]));
    expect(ids(marked)).toEqual([
      [
        ["mid", true],
        ["old", true],
      ],
      [
        ["p.w", true],
        ["q.w", true],
      ],
    ]);
    expect(ids(bare)).toEqual([[], []]);
    // The word adds the key and moves nothing else in the summary.
    expect(JSON.stringify(marked).replaceAll(',"load_bearing":true', "")).toBe(JSON.stringify(bare));
    expect(JSON.stringify(describe(plan(body(" load_bearing"))))).not.toContain("load_bearing");
  });

  it("derived pieces: the ring, the partition's rooms, and the spec each is a piece of", () => {
    const rows = wallsOf(plan(`${TILING}  walls from rooms exterior 200 partition 100`));
    expect(rows.map((w) => [w.id, w.source, w.spec, w.ring, w.between, w.closed, w.thickness])).toEqual([
      ["exterior", "rooms", "exterior", "outer", undefined, true, 200],
      ["a|b", "rooms", "a|b", undefined, ["a", "b"], false, 100],
    ]);
  });

  it("an authored wall on the middle of a derived run splits it: two pieces, one spec", () => {
    const src = plan(
      `${TILING}  wall id=mid partition thickness 100 { (4000,1000) (4000,2000) }\n  walls from rooms exterior 200 partition 100`,
    );
    const s = describe(src, { facts: ["walls"] });
    expect(s.walls!.map((w) => [w.id, w.source, w.spec, w.points])).toEqual([
      [
        "mid",
        "authored",
        undefined,
        [
          { x: 4000, y: 1000 },
          { x: 4000, y: 2000 },
        ],
      ],
      [
        "exterior",
        "rooms",
        "exterior",
        [
          { x: 0, y: 0 },
          { x: 7000, y: 0 },
          { x: 7000, y: 3000 },
          { x: 0, y: 3000 },
        ],
      ],
      [
        "a|b",
        "rooms",
        "a|b",
        [
          { x: 4000, y: 0 },
          { x: 4000, y: 1000 },
        ],
      ],
      [
        "a|b~2",
        "rooms",
        "a|b",
        [
          { x: 4000, y: 2000 },
          { x: 4000, y: 3000 },
        ],
      ],
    ]);
    expect(s.derived_walls!.find((r) => r.name === "a|b")!.dropped).toEqual([
      { x1: 4000, y1: 1000, x2: 4000, y2: 2000, by: "mid" },
    ]);
  });

  it("an authored wall over a whole derived run leaves its spec with no piece", () => {
    const s = describe(
      plan(
        `${TILING}  wall id=all partition thickness 100 between a and b\n  walls from rooms exterior 200 partition 100`,
      ),
      { facts: ["walls"] },
    );
    expect(s.ok, JSON.stringify(s.diagnostics)).toBe(true);
    expect(s.derived_walls!.map((r) => r.name)).toContain("a|b");
    expect(s.walls!.map((w) => [w.id, w.source, w.spec])).toEqual([
      ["all", "between", undefined],
      ["exterior", "rooms", "exterior"],
    ]);
  });

  it("a `status demolish` statement's pieces are listed with the status, though `derived_walls` drops them", () => {
    const s = describe(plan(`${TILING}  walls from rooms exterior 200 partition 100 status demolish`), {
      facts: ["walls"],
    });
    expect(s.ok).toBe(true);
    expect(s.derived_walls).toBeUndefined();
    expect(s.walls!.map((w) => [w.id, w.status, w.spec])).toEqual([
      ["exterior", "demolish", "exterior"],
      ["a|b", "demolish", "a|b"],
    ]);
  });

  it("an `open between` run says so; an authored `between` wall names its rooms", () => {
    const open = wallsOf(plan(`${TILING}  walls from rooms exterior 200 partition 100 { open between a and b }`));
    expect(open.find((w) => w.id === "a|b")!.open).toEqual({ whole: true });
    // A `width` narrower than the span voids only part of the run: the key is there, `whole` is not.
    const part = wallsOf(
      plan(`${TILING}  walls from rooms exterior 200 partition 100 { open between a and b width 1200 }`),
    );
    expect(part.find((w) => w.id === "a|b")!.open).toEqual({});
    expect("open" in part.find((w) => w.id === "exterior")!).toBe(false);
    const between = wallsOf(plan(`${TILING}  wall id=p partition thickness 100 between a and b`));
    expect(between).toMatchObject([{ id: "p", source: "between", between: ["a", "b"] }]);
    expect("spec" in between[0]!).toBe(false);
    expect("around" in between[0]!).toBe(false);
  });

  it("an authored `around` wall names its rooms and is a closed ring", () => {
    expect(wallsOf(plan(`${TILING}  wall id=e exterior thickness 200 around [a b]`))).toEqual([
      {
        id: "e",
        source: "around",
        category: "exterior",
        thickness: 200,
        points: [
          { x: 0, y: 0 },
          { x: 7000, y: 0 },
          { x: 7000, y: 3000 },
          { x: 0, y: 3000 },
        ],
        closed: true,
        around: ["a", "b"],
      },
    ]);
  });

  const AROUND_HOLE = (hole: string, right: string): string =>
    plan(
      `  room id=t at (0,0) size 6000x1000 uses hall\n  room id=b at (0,4000) size 6000x1000 uses hall\n  room id=l at (0,1000) size 2000x3000 uses hall\n${right}\n${hole}\n  walls from rooms exterior 200 partition 100`,
    );
  const RIGHT = "  room id=r at (4000,1000) size 2000x3000 uses living";

  it("a courtyard's ring is `inner`, counter-clockwise, with a spec of its own", () => {
    const rows = wallsOf(AROUND_HOLE("  outdoor paving at (2000,1000) size 2000x3000", RIGHT));
    expect(rows.map((w) => [w.id, w.spec, w.ring, w.closed])).toEqual([
      ["exterior", "exterior", "outer", true],
      ["exterior#2", "exterior#2", "inner", true],
      ["t|l", "t|l", undefined, false],
      ["t|r", "t|r", undefined, false],
      ["b|l", "b|l", undefined, false],
      ["b|r", "b|r", undefined, false],
    ]);
    expect(rows[1]!.points).toEqual([
      { x: 2000, y: 1000 },
      { x: 2000, y: 4000 },
      { x: 4000, y: 4000 },
      { x: 4000, y: 1000 },
    ]);
  });

  // CRF1's question for this fact: a `void polygon` is cut into the cells of its own corner grid
  // (`src/elements/void.ts`), and a small jog in its ring multiplies them. The derivation reads the
  // void's ring as a hole cover and never its cells, so no derived row is cut, added or renamed.
  it("a void's cells cut no derived wall: a rectangle void, a ring, and a ring with a 40 mm jog give the same rows", () => {
    const rect = wallsOf(AROUND_HOLE("  void id=w at (2000,1000) size 2000x3000", RIGHT));
    const ring = wallsOf(AROUND_HOLE("  void id=w polygon (2000,1000) (4000,1000) (4000,4000) (2000,4000)", RIGHT));
    const jog = wallsOf(
      AROUND_HOLE(
        "  void id=w polygon (2000,1000) (4000,1000) (4000,2500) (3960,2500) (3960,2540) (4000,2540) (4000,4000) (2000,4000)",
        "  room id=r polygon (4000,1000) (6000,1000) (6000,4000) (4000,4000) (4000,2540) (3960,2540) (3960,2500) (4000,2500) uses living",
      ),
    );
    expect(rect.map((w) => w.id)).toEqual(["exterior", "t|l", "t|r", "b|l", "b|r"]);
    expect(ring).toEqual(rect);
    expect(jog).toEqual(rect);
    // The jog is real: the void it is written on has more cells than the plain ring's one.
    const cells = (src: string): number =>
      (resolvePlan(src).ir!.elements.find((e) => e.kind === "void") as { parts?: unknown[] }).parts?.length ?? 1;
    expect(
      cells(
        AROUND_HOLE(
          "  void id=w polygon (2000,1000) (4000,1000) (4000,2500) (3960,2500) (3960,2540) (4000,2540) (4000,4000) (2000,4000)",
          "  room id=r polygon (4000,1000) (6000,1000) (6000,4000) (4000,4000) (4000,2540) (3960,2540) (3960,2500) (4000,2500) uses living",
        ),
      ),
    ).toBeGreaterThan(cells(AROUND_HOLE("  void id=w polygon (2000,1000) (4000,1000) (4000,4000) (2000,4000)", RIGHT)));
  });

  it("a plan with an error has no `walls` key", () => {
    const bad = describe('plan "X" { room at (0,0) size', { facts: ["walls"] });
    expect(bad.ok).toBe(false);
    expect("walls" in bad).toBe(false);
  });

  it("inside a `place`, a piece and its spec carry the instance's name", () => {
    const src = plan(
      `  component flat() {\n  ${TILING.replace(/\n {2}/g, "\n    ")}  walls from rooms exterior 200 partition 100\n  }\n  place flat() as west at (0,0)\n  place flat() as east at (20000,0) rotate 90`,
    );
    const s = describe(src, { facts: ["walls"] });
    expect(s.ok, JSON.stringify(s.diagnostics)).toBe(true);
    expect(s.walls!.map((w) => [w.id, w.spec])).toEqual([
      ["west.exterior", "west.exterior"],
      ["west.a|b", "west.a|b"],
      ["east.exterior", "east.exterior"],
      ["east.a|b", "east.a|b"],
    ]);
    expect(s.walls!.map((w) => w.spec)).toEqual(s.derived_walls!.map((r) => r.name));
    expect(s.walls!.map((w) => [w.instance, w.component])).toEqual([
      ["west", "flat"],
      ["west", "flat"],
      ["east", "flat"],
      ["east", "flat"],
    ]);
  });

  it("each storey carries its own rows", () => {
    const src = `plan "W" {\n  units mm\n  level 0 {\n${TILING}  walls from rooms exterior 200 partition 100\n  }\n  level 1 {\n  wall id=up exterior thickness 200 { (0,0) (4000,0) }\n  }\n}\n`;
    const s = describe(src, { facts: ["walls"] });
    expect(s.ok, JSON.stringify(s.diagnostics)).toBe(true);
    expect(s.levels!.map((l) => l.walls!.map((w) => w.id))).toEqual([["exterior", "a|b"], ["up"]]);
    expect(s.walls).toEqual(s.levels![0]!.walls);
  });
});

suite("archlang describe --facts walls", () => {
  it("--json --select walls gives the rows; the plain output one line", async () => {
    const json = await runArch([
      "describe",
      "examples/two-bed.arch",
      "--facts",
      "walls",
      "--json",
      "--select",
      "walls",
    ]);
    expect(json.status).toBe(0);
    const o = JSON.parse(json.stdout);
    expect(Object.keys(o).sort()).toEqual(["diagnostics", "ok", "plan", "units", "walls"]);
    expect(o.walls.length).toBe(8);
    const text = await runArch(["describe", "examples/two-bed.arch", "--facts", "walls"]);
    expect(text.stdout).toContain(
      "walls: 8 wall(s) as drawn, 8 derived by `walls from rooms`, 1 of them open over the whole clear span (`open between`: no wall built there) (--json for the rows)",
    );
  }, 30_000);

  it("a plan with no `walls from rooms` says none is derived", async () => {
    const text = await runArch(["describe", "examples/studio.arch", "--facts", "walls"]);
    expect(text.status).toBe(0);
    expect(text.stdout).toMatch(/walls: \d+ wall\(s\) as drawn, none derived by `walls from rooms`/);
  }, 30_000);

  it("--level narrows to that storey's rows", async () => {
    const src = "examples/garden-house.arch";
    const all = JSON.parse((await runArch(["describe", src, "--facts", "walls", "--json"])).stdout);
    expect(all.levels.length).toBeGreaterThan(1);
    const lvl = all.levels[all.levels.length - 1];
    const one = JSON.parse(
      (await runArch(["describe", src, "--facts", "walls", "--json", "--level", String(lvl.level)])).stdout,
    );
    expect(one.walls).toEqual(lvl.walls);
    expect(one.walls).not.toEqual(all.walls);
  }, 30_000);
});
