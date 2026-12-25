/**
 * `describe --facts walls` (RM7.2): every wall as drawn, one row a wall.
 *
 * What is pinned here, over every shipped example and each of its storeys:
 *
 *  - the rows are `drawnView(ir).walls`, in order, so their ids are `heights.walls[]`'s ids where
 *    that block is open;
 *  - the derived rows are the `walls from rooms` statements' own pieces (`_derivedWalls`): the same
 *    points, so their union is the derived wall core the drawing draws, read and never recomputed;
 *  - each derived row's `spec` is a `derived_walls[].name` of its storey;
 *  - by category, the standing rows (no `status demolish`) count and measure what
 *    `describe --facts quantities` reports for the category;
 *
 * and, on small plans, each field's own condition. The default summary staying byte-identical when
 * the fact is not asked for is `test/describe-facts.test.ts`'s law, which runs over the same corpus.
 */

import { describe as suite, expect, it } from "vitest";
import { describe, type SceneSummary, type WallFact } from "../src/index.js";
import { resolvePlan } from "../src/analyze.js";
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

suite("describe --facts walls over the examples", () => {
  let derivedSeen = 0;
  let heightsSeen = 0;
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

  it("derived pieces: the ring, the partition's rooms, and the spec each is a piece of", () => {
    const rows = wallsOf(plan(`${TILING}  walls from rooms exterior 200 partition 100`));
    expect(rows.map((w) => [w.id, w.source, w.spec, w.ring, w.between, w.closed, w.thickness])).toEqual([
      ["exterior", "rooms", "exterior", "outer", undefined, true, 200],
      ["a|b", "rooms", "a|b", undefined, ["a", "b"], false, 100],
    ]);
  });

  it("an authored wall on a derived run splits it: every piece names the one spec", () => {
    const src = plan(
      `${TILING}  wall id=mine exterior thickness 200 { (1000,0) (2000,0) }\n  walls from rooms exterior 200 partition 100`,
    );
    const s = describe(src, { facts: ["walls"] });
    const ring = s.walls!.filter((w) => w.spec === "exterior");
    expect(ring.length).toBeGreaterThan(0);
    expect(ring.every((w) => w.id === "exterior" || /^exterior~\d+$/.test(w.id))).toBe(true);
    expect(ring.every((w) => !w.closed)).toBe(true);
    expect(s.derived_walls!.find((r) => r.name === "exterior")!.dropped!.map((d) => d.by)).toEqual(["mine"]);
    expect(s.walls!.find((w) => w.id === "mine")).toMatchObject({ source: "authored" });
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
    const between = wallsOf(plan(`${TILING}  wall id=p partition thickness 100 between a and b`));
    expect(between).toMatchObject([{ id: "p", source: "between", between: ["a", "b"] }]);
    expect("spec" in between[0]!).toBe(false);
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
    expect(text.stdout).toContain("walls: 8 wall(s) as drawn, 8 derived by `walls from rooms` (--json for the rows)");
  }, 30_000);

  it("a plan with no `walls from rooms` says none is derived", async () => {
    const text = await runArch(["describe", "examples/studio.arch", "--facts", "walls"]);
    expect(text.status).toBe(0);
    expect(text.stdout).toMatch(/walls: \d+ wall\(s\) as drawn, none derived by `walls from rooms`/);
  }, 30_000);

  it("--level narrows to that storey's rows", async () => {
    const src = "examples/townhouse.arch";
    const all = JSON.parse((await runArch(["describe", src, "--facts", "walls", "--json"])).stdout);
    if (!all.levels) return;
    const lvl = all.levels[all.levels.length - 1];
    const one = JSON.parse(
      (await runArch(["describe", src, "--facts", "walls", "--json", "--level", String(lvl.level)])).stdout,
    );
    expect(one.walls).toEqual(lvl.walls);
  }, 30_000);
});
