/**
 * RM2.2: `arch diff <a.arch> <b.arch>`, and the two `diffPlans` repairs it stands on (PS0.22 is in
 * `test/diff-fabric.test.ts`; PS0.23 here). The verb is a view of `impact`'s comparison
 * (`src/diff-report.ts`), so the law below is that its rows are `impact`'s rows.
 *
 * The edits are the card's counter-examples (RM-D195), each one change to `examples/studio.arch`,
 * read off the resolved elements and the checks, never off SVG bytes.
 */
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe as suite, expect, it } from "vitest";
import { DIFF_GROUPS, diffReport, type DiffRow } from "../src/diff-report.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { diffPlans, impact, makeVirtualWorld } from "../src/index.js";
import { runArch } from "./helpers/cli.js";
import { exampleNames } from "./helpers/corpus.js";

const root = join(__dirname, "..");
const studio = readFileSync(join(root, "examples/studio.arch"), "utf8");
/** One edit of the studio; an edit that changes nothing is a broken test, not a pass. */
const edit = (from: string, to: string, src = studio): string => {
  expect(src.includes(from), `the studio no longer has ${from}`).toBe(true);
  return src.replace(from, to);
};
const P3 = "  wall partition thickness 100 { (4000,3000) (7000,3000) }\n";
const P4 = "  wall partition thickness 100 { (4000,4400) (7000,4400) }\n";
const swapped = edit(P3 + P4, P4 + P3);
const DOOR = "door    id=d_main   at (3000,6000) width 1000 wall exterior  hinge left  swing in";

const rowsOf = (r: ReturnType<typeof diffReport>): DiffRow[] => DIFF_GROUPS.flatMap((g) => r[g].changed);
const lines = (r: ReturnType<typeof diffReport>): string[] =>
  rowsOf(r).map((c) => `${c.derived ? c.name : `${c.kind} ${c.name}`} ${c.detail}`);

suite("two anonymous partitions written in the other order (PS0.23)", () => {
  it("is a change of numbers, not two walls moved 1400 mm or two doors on other walls", () => {
    const d = diffPlans(studio, swapped);
    expect(d.walls).toEqual([]);
    expect(d.openings).toEqual([]);
    const r = diffReport(studio, swapped);
    expect(rowsOf(r)).toEqual([]);
    expect(r.id_deltas).toEqual([
      { level: null, kind: "wall", before: "partition_3", status: "matched", after: "partition_4", reused: true },
      { level: null, kind: "wall", before: "partition_4", status: "matched", after: "partition_3", reused: true },
    ]);
    expect(r.walls.unchanged).toBe(4);
  });
  it("still reports another wall that really moved, and only that one", () => {
    const moved = edit("{ (4000,0) (4000,6000) }", "{ (4050,0) (4050,6000) }", swapped);
    expect(diffPlans(studio, moved).walls.map((w) => [w.id, w.change, w.offset])).toEqual([
      ["partition_2", "moved", { dx: 50, dy: 0 }],
    ]);
    expect(diffPlans(studio, moved).openings).toEqual([]);
    // The cased opening hosted on that partition is resolved onto it, so it rides along (as `impact` reports
    // an opening's resolved position since RM9.575); no other wall and no door has a row.
    expect(lines(diffReport(studio, moved))).toEqual([
      "opening o_living moved 50 mm right",
      "wall partition_2 moved 50 mm right",
    ]);
    // The other direction pairs the same walls.
    expect(diffPlans(moved, studio).walls.map((w) => [w.id, w.change, w.offset])).toEqual([
      ["partition_2", "moved", { dx: -50, dy: 0 }],
    ]);
  });
  it("pairs two exchanged walls by number when one of them also moved (the stated limit)", () => {
    // The y = 3000 partition, now written second, also goes 100 mm down: no wall stands where it
    // stood, so the two are not an exchange and each number reads as its own wall. The language
    // reference states this condition; the rows are pinned so a change of the rule shows here.
    const both = edit("{ (4000,3000) (7000,3000) }", "{ (4000,3100) (7000,3100) }", swapped);
    expect(diffPlans(studio, both).walls.map((w) => [w.id, w.change, w.offset])).toEqual([
      ["partition_3", "moved", { dx: 0, dy: 1400 }],
      ["partition_4", "moved", { dx: 0, dy: -1300 }],
    ]);
  });
  it("keeps pairing a row by number when it moved by its own pitch", () => {
    const row = (x0: number) =>
      `plan "R" {\n  units mm\n  room id=g at (0,0) size 12000x5000\n${[0, 1, 2]
        .map((i) => `  wall partition thickness 100 { (${x0 + i * 1000},0) (${x0 + i * 1000},5000) }\n`)
        .join("")}}\n`;
    const d = diffPlans(row(1000), row(2000));
    expect(d.walls.map((w) => [w.id, w.change, w.offset?.dx])).toEqual([
      ["partition_1", "moved", 1000],
      ["partition_2", "moved", 1000],
      ["partition_3", "moved", 1000],
    ]);
  });
});

suite("two courtyards (PS0.23)", () => {
  const lawn = (x: number) => `outdoor lawn at (${x},2000) size 3000x3000`;
  const plan = (thickness: number, first = lawn(2000), second = lawn(6000)) => `plan "C" {
  units mm
  room id=n at (0,0) size 11000x2000
  room id=w at (0,2000) size 2000x3000
  room id=m at (5000,2000) size 1000x3000
  room id=e at (9000,2000) size 2000x3000
  room id=s at (0,5000) size 11000x2000
  ${first}
  ${second}
  walls from rooms exterior ${thickness} partition 100
  door id=d at (7000,5000) width 900 wall exterior
}
`;
  const rings = (a: string, b: string) => {
    const d = diffPlans(a, b);
    expect(d.ok).toBe(true);
    return d.walls.filter((w) => w.name.includes("courtyard")).map((w) => [w.name, w.change]);
  };
  it("names each ring apart, so two rows are two walls", () => {
    expect(rings(plan(200), plan(300))).toEqual([
      ["the courtyard wall derived from the rooms (courtyard 1)", "rethickened"],
      ["the courtyard wall derived from the rooms (courtyard 2)", "rethickened"],
    ]);
  });
  it("leaves a plan with one courtyard its name", () => {
    const filled = "room id=x at (2000,2000) size 3000x3000";
    expect(rings(plan(200, filled), plan(300, filled))).toEqual([
      ["the courtyard wall derived from the rooms", "rethickened"],
    ]);
  });
  it("one courtyard is built over: the other did not move, and the door in it has its wall", () => {
    const filled = plan(200, "room id=x at (2000,2000) size 3000x3000");
    for (const [a, b, change] of [
      [plan(200), filled, "removed"],
      [filled, plan(200), "added"],
    ] as const) {
      expect(rings(a, b)).toEqual([["the courtyard wall derived from the rooms (courtyard 1)", change]]);
      expect(diffPlans(a, b).openings).toEqual([]);
      const r = impact(a, b);
      const walls = r.changed.filter((c) => c.kind === "wall" && c.name.includes("courtyard"));
      expect(walls.map((c) => [c.name, c.change])).toEqual([
        ["the courtyard wall derived from the rooms (courtyard 1)", change],
      ]);
      expect(r.changed.filter((c) => c.name === "d")).toEqual([]);
    }
  });
  it("one courtyard is built over and the walls thickened: the one that went is removed, not rethickened", () => {
    const after = plan(300, "room id=x at (2000,2000) size 3000x3000");
    const want = [
      ["the courtyard wall derived from the rooms (courtyard 1)", "removed"],
      ["the courtyard wall derived from the rooms", "rethickened"],
    ].sort();
    expect(rings(plan(200), after).sort()).toEqual(want);
    const r = impact(plan(200), after);
    const named = r.changed.filter((c) => c.kind === "wall" && c.name.includes("courtyard"));
    expect(named.map((c) => [c.name, c.change]).sort()).toEqual(want);
    // The removed ring is no after-side wall, so it takes nothing from the count: 12 walls stand after
    // (two rings, ten partitions), six of them with a row (two rethickened, four added).
    const walls = diffReport(plan(200), after).walls;
    expect(walls.changed.filter((c) => c.change !== "removed")).toHaveLength(6);
    expect(walls.unchanged).toBe(6);
  });
  it("numbers the courtyards of two instances of one component apart", () => {
    const twice = (t: number) => `plan "C" {
  units mm
  component yard() {
    room id=n at (0,0) size 5000x1000
    room id=w at (0,1000) size 1000x3000
    room id=e at (4000,1000) size 1000x3000
    room id=s at (0,4000) size 5000x1000
    outdoor lawn at (1000,1000) size 3000x3000
    walls from rooms exterior ${t} partition 100
  }
  place yard() as p at (0,0)
  place yard() as q at (8000,0)
}
`;
    expect(rings(twice(200), twice(300))).toEqual([
      ["the courtyard wall derived from the rooms (courtyard 1)", "rethickened"],
      ["the courtyard wall derived from the rooms (courtyard 2)", "rethickened"],
    ]);
  });
});

suite("two placed units moved by their own pitch (RM2.2 review 2)", () => {
  const units = (first: string, second: string) => `plan "U" {
  units mm
  component unit() {
    room id=r at (0,0) size 4000x3000
    walls from rooms exterior 200 partition 100
    door id=d at (2000,0) width 900 wall exterior
  }
  ${first}
  ${second}
}
`;
  const at = (name: string, x: number) => `place unit() as ${name} at (${x},0)`;
  const rows = (a: string, b: string) => {
    const d = diffPlans(a, b);
    expect(d.ok).toBe(true);
    return { walls: d.walls.map((w) => [w.change, w.offset]), openings: d.openings.map((o) => [o.id, o.change]) };
  };
  it("each ring moved with its own instance: none removed or added, no door on another wall", () => {
    expect(rows(units(at("p", 0), at("q", 8000)), units(at("p", 8000), at("q", 16000)))).toEqual({
      walls: [
        ["moved", { dx: 8000, dy: 0 }],
        ["moved", { dx: 8000, dy: 0 }],
      ],
      openings: [],
    });
  });
  it("the same with the two placed in the other order", () => {
    expect(rows(units(at("p", 0), at("q", 8000)), units(at("q", 16000), at("p", 8000)))).toEqual({
      walls: [
        ["moved", { dx: 8000, dy: 0 }],
        ["moved", { dx: 8000, dy: 0 }],
      ],
      openings: [],
    });
  });
});

suite("what the report did not compare (RM2.2 review)", () => {
  const storeys = (...levels: string[]) => `plan "L" {\n  units mm\n${levels.join("")}}\n`;
  const level = (n: number, id: string, more = "") => `  level ${n}${more} { room id=${id} at (0,0) size 3000x3000 }\n`;
  const one = storeys(level(1, "a"));
  const two = storeys(level(1, "a"), level(2, "b"));
  it("a storey only one plan has is named first, in the text and the data", () => {
    const added = diffReport(one, two);
    expect(added.storeys_only).toEqual([{ level: 2, side: "after" }]);
    expect(added.summary.slice(0, 2)).toEqual([
      "Level 2 only in the after plan: not compared",
      "No differences in what is compared",
    ]);
    const removed = diffReport(two, one);
    expect(removed.storeys_only).toEqual([{ level: 2, side: "before" }]);
    expect(removed.summary[0]).toBe("Level 2 only in the before plan: not compared");
    for (const r of [added, removed]) expect(r.summary).not.toContain("No differences");
  });
  it("a storey given another number is said to be compared with it, never 'No differences'", () => {
    const r = diffReport(one, storeys(level(2, "a")));
    expect(r.storeys_only).toEqual([
      { level: 1, side: "before" },
      { level: 2, side: "after" },
    ]);
    expect(r.summary.slice(0, 3)).toEqual([
      "Level 1 only in the before plan: compared with level 2 of the after plan, the lowest of each",
      "Level 2 only in the after plan: compared with level 1 of the before plan, the lowest of each",
      "No differences in what is compared",
    ]);
  });
  it("the lowest storey taken away, or one added under it, is named too", () => {
    const upper = storeys(level(2, "b"));
    const gone = diffReport(two, upper);
    expect(gone.storeys_only).toEqual([{ level: 1, side: "before" }]);
    expect(gone.summary[0]).toBe(
      "Level 1 only in the before plan: compared with level 2 of the after plan, the lowest of each",
    );
    const under = diffReport(upper, two);
    expect(under.storeys_only).toEqual([{ level: 1, side: "after" }]);
    expect(under.summary[0]).toBe(
      "Level 1 only in the after plan: compared with level 2 of the before plan, the lowest of each",
    );
    for (const r of [gone, under]) expect(r.summary.some((l) => l.startsWith("No differences"))).toBe(false);
  });
  it("equal sources that import different libraries are not 'No differences'", () => {
    const lib = (material: string) =>
      makeVirtualWorld({
        "lib/u.arch": `plan "l" {\n  component u() { wall id=w exterior thickness 200 ${material}{ (0,0) (4000,0) } }\n}\n`,
      });
    const src = `plan "I" {\n  units mm\n  import "lib/u.arch": u\n  u()\n}\n`;
    const r = diffReport(src, src, { beforeWorld: lib(""), world: lib("material brick ") });
    expect(rowsOf(r)).toEqual([]);
    expect(r.summary[0]).toBe("No differences in what is compared");
    expect(diffReport(src, src, { beforeWorld: lib(""), world: lib("") }).summary[0]).toBe("No differences");
  });
  it("an edit with no row (a storey height) says what is not read", () => {
    const r = diffReport(one, storeys(level(1, "a", " height 3000")));
    expect(rowsOf(r)).toEqual([]);
    expect(r.summary[0]).toBe("No differences in what is compared");
    const unread = r.summary.find((l) => l.startsWith("Not read, so an edit of only these has no row:"));
    for (const what of [
      "level.height",
      "level.clear",
      "level.slab",
      "plan.settings",
      "element.zone",
      "keep",
      "wall.material",
    ])
      expect(unread).toContain(what);
  });
  it("says 'No differences' of a plan against itself", () => {
    expect(diffReport(two, two).summary[0]).toBe("No differences");
  });
});

suite("one ring written another way (PS0.22)", () => {
  const room = (ring: string) => `plan "L" {\n  units mm\n  room id=a polygon ${ring} label "A"\n}\n`;
  const L = "(0,0) (3000,0) (3000,1000) (1000,1000) (1000,3000) (0,3000)";
  it.each([
    ["from another vertex", "(3000,0) (3000,1000) (1000,1000) (1000,3000) (0,3000) (0,0)"],
    ["the other way round", "(0,3000) (1000,3000) (1000,1000) (3000,1000) (3000,0) (0,0)"],
    ["with a point on an edge", "(0,0) (1500,0) (3000,0) (3000,1000) (1000,1000) (1000,3000) (0,3000)"],
    ["with a vertex written twice", "(0,0) (3000,0) (3000,1000) (1000,1000) (1000,1000) (1000,3000) (0,3000)"],
  ])("%s has no row in diff or impact, breaks no lock, and a new label is only a new label", (_, ring) => {
    expect(rowsOf(diffReport(room(L), room(ring)))).toEqual([]);
    expect(impact(room(L), room(ring)).changed).toEqual([]);
    expect(diffPlans(room(L), room(ring)).rooms).toEqual([]);
    expect(impact(room(L), room(ring), { lock: ["a"] }).lock).toMatchObject({ ok: true, violations: [] });
    const relabeled = room(ring).replace('label "A"', 'label "B"');
    expect(impact(room(L), relabeled).changed.map((c) => c.detail)).toEqual(['relabeled "B"']);
  });
  it("a curved room with a point more on a straight edge is the same room in impact and under a lock", () => {
    const curved = (more = "") => room(`(0,0) ${more}(4000,0) arc (4000,4000) radius 2500 cw (0,4000)`);
    const r = impact(curved(), curved("(2000,0) "), { lock: ["a"] });
    expect(r.ok).toBe(true);
    expect(r.changed).toEqual([]);
    expect(r.lock).toMatchObject({ ok: true, violations: [] });
    // Another radius is a change, and the lock says so.
    const other = impact(curved(), curved().replace("radius 2500", "radius 3000"), { lock: ["a"] });
    expect(other.lock?.ok).toBe(false);
  });
  it("moved and written another way is moved", () => {
    const moved = "(3500,0) (3500,1000) (1500,1000) (1500,3000) (500,3000) (500,0)";
    expect(diffPlans(room(L), room(moved)).rooms.map((r) => [r.change, r.offset])).toEqual([
      ["moved", { dx: 500, dy: 0 }],
    ]);
  });
});

suite("arch diff: the card's single edits of the studio", () => {
  it("a door that only changes its hinge side is a changed door, with no direction guessed", () => {
    const r = diffReport(studio, edit(DOOR, DOOR.replace("hinge left ", "hinge right")));
    expect(rowsOf(r)).toEqual([{ name: "d_main", id: "d_main", kind: "door", change: "changed", detail: "changed" }]);
    expect(r.openings.unchanged).toBe(6);
    expect(r.summary).toContain("  door d_main changed");
    expect(r.summary).not.toContain("No differences");
  });
  it("a door moved along its wall moved 300 mm left; impact adds the check that broke", () => {
    const after = edit("at (3000,6000) width 1000", "at (2700,6000) width 1000");
    expect(lines(diffReport(studio, after))).toEqual(["door d_main moved 300 mm left"]);
    const i = impact(studio, after);
    expect(i.diagnostics.broke.map((d) => d.code)).toEqual(["W_EXIT_APPROACH_BLOCKED"]);
  });
  it("a position the grid snaps back is no move; impact keeps the snap warning", () => {
    const after = edit("at (3000,6000) width 1000", "at (3005,6000) width 1000");
    const r = diffReport(studio, after);
    expect(rowsOf(r)).toEqual([]);
    expect(r.summary[0]).toBe("No differences in what is compared");
    expect(impact(studio, after).diagnostics.broke.map((d) => d.code)).toEqual(["W_GRID_SNAPPED"]);
  });
  it("a wall's material alone moves nothing", () => {
    const after = edit("wall exterior  thickness 200 {", "wall exterior  thickness 200 material brick {");
    const r = diffReport(studio, after);
    expect(rowsOf(r).filter((c) => c.change === "moved" || c.change === "resized")).toEqual([]);
    expect(r.coverage.elements.not_read).toContain("wall.material");
  });
  it("a resized room is in the rooms group with its areas, and the rest is counted unchanged", () => {
    const after = edit("size 3000x1400", "size 3000x1300");
    const r = diffReport(studio, after);
    expect(r.rooms.changed.map((c) => [c.name, c.change, c.area_m2])).toEqual([
      ["r_hall", "resized", { before: 4.2, after: 3.9, delta: -0.3 }],
    ]);
    expect(r.rooms.unchanged).toBe(3);
  });
});

suite("arch diff says what impact says", () => {
  const examples = exampleNames();
  const world = makeNodeWorld(join(root, "examples"));
  const strip = (r: ReturnType<typeof impact>): DiffRow[] =>
    r.changed.map(({ why: _w, root: _r, truncated: _t, omitted: _o, why_omitted: _y, unread: _u, ...row }) => row);

  it("diff(a, a) is empty for every example", () => {
    for (const f of examples) {
      const src = readFileSync(join(root, "examples", f), "utf8");
      const r = diffReport(src, src, { world });
      if (!r.ok) continue; // an example that needs a plugin resolves nowhere here
      expect(rowsOf(r), f).toEqual([]);
      expect(r.other_storeys, f).toBeUndefined();
      expect(r.id_deltas, f).toBeUndefined();
      expect(r.roofs ?? [], f).toEqual([]);
      expect(r.summary[0], f).toBe("No differences");
    }
  }, 120_000);

  it("its rows are impact's changed rows, in order, for each example against the next", () => {
    const sources = examples.map((f) => readFileSync(join(root, "examples", f), "utf8"));
    let compared = 0;
    for (let k = 0; k + 1 < sources.length; k += 4) {
      const [a, b] = [sources[k]!, sources[k + 1]!];
      const r = diffReport(a, b, { world });
      const i = impact(a, b, { world });
      expect(r.ok).toBe(i.ok);
      if (!r.ok) continue;
      compared++;
      // Grouping keeps the order within a group.
      for (const g of DIFF_GROUPS) {
        const kinds = (c: DiffRow) =>
          g === "rooms"
            ? c.kind === "room"
            : g === "openings"
              ? ["door", "window", "opening"].includes(c.kind)
              : g === "furniture"
                ? c.kind === "furniture"
                : g === "walls"
                  ? c.kind === "wall"
                  : !["room", "door", "window", "opening", "furniture", "wall"].includes(c.kind);
        expect(r[g].changed, `${examples[k]} ${g}`).toEqual(strip(i).filter(kinds));
      }
      expect(r.totals).toEqual(i.totals);
      expect(r.id_deltas).toEqual(i.id_deltas);
      expect((r.other_storeys ?? []).map((s) => s.level)).toEqual(
        (i.other_storeys ?? []).filter((s) => s.changed.length > 0).map((s) => s.level),
      );
    }
    expect(compared).toBeGreaterThan(3);
  }, 120_000);

  it("groups an upper storey's rows under its level", () => {
    const two = readFileSync(join(root, "examples/two-storey.arch"), "utf8");
    const k = two.indexOf('level 2 "First floor"');
    const m = /size (\d+)x(\d+)/.exec(two.slice(k))!;
    const after = two.slice(0, k) + two.slice(k).replace(m[0], `size ${Number(m[1]) - 500}x${m[2]}`);
    const r = diffReport(two, after, { world });
    const i = impact(two, after, { world });
    expect(r.ok).toBe(true);
    const upper = r.other_storeys?.find((s) => s.level === 2);
    expect(upper, "level 2 has a row").toBeDefined();
    expect(upper!.rooms.changed.length).toBeGreaterThan(0);
    expect(DIFF_GROUPS.flatMap((g) => upper![g].changed)).toHaveLength(
      i.other_storeys!.find((s) => s.level === 2)!.changed.length,
    );
    expect(upper!.rooms.unchanged).toBeGreaterThanOrEqual(0);
    expect(r.summary).toContain("Level 2:");
  });
});

suite("arch diff: the command", () => {
  const write = (name: string, text: string): string => {
    const file = join(mkdtempSync(join(tmpdir(), "arch-diff-")), name);
    writeFileSync(file, text);
    return file;
  };
  it("prints the groups and exits 0, the same or not", async () => {
    const [a, b] = [
      write("a.arch", studio),
      write("b.arch", edit("at (3000,6000) width 1000", "at (2700,6000) width 1000")),
    ];
    const same = await runArch(["diff", a, a]);
    expect(same.status).toBe(0);
    expect(same.stdout).toContain("No differences\nRooms (0 changed, 4 unchanged)");
    const run = await runArch(["diff", a, b]);
    expect(run.status).toBe(0);
    expect(run.stdout).toContain(
      "Doors, windows and openings (1 changed, 6 unchanged):\n  door d_main moved 300 mm left",
    );
    const json = JSON.parse((await runArch(["diff", a, b, "--json"])).stdout);
    expect(json.ok).toBe(true);
    expect(json.openings.changed[0]).toMatchObject({ id: "d_main", change: "moved", detail: "moved 300 mm left" });
    expect(json.openings.changed[0].why).toBeUndefined();
    const quiet = await runArch(["diff", a, b, "--quiet"]);
    expect([quiet.status, quiet.stdout]).toEqual([0, ""]);
  });
  it("--import-root lets both sides import a library outside the working directory", async () => {
    const top = mkdtempSync(join(tmpdir(), "arch-diff-root-"));
    mkdirSync(join(top, "plans"));
    mkdirSync(join(top, "lib"));
    writeFileSync(
      join(top, "lib", "box.arch"),
      'plan "lib" {\n  component box(x, y) { room at (x, y) size 1000x1000 }\n}\n',
    );
    const using = (x: number) => `plan "P" {\n  units mm\n  import "../lib/box.arch": box\n  box(${x}, 0)\n}\n`;
    writeFileSync(join(top, "plans", "a.arch"), using(0));
    writeFileSync(join(top, "plans", "b.arch"), using(500));
    const cwd = join(top, "plans");
    const refused = await runArch(["diff", "a.arch", "b.arch", "--json"], { cwd });
    expect(refused.status).toBe(2);
    expect(refused.stdout).toContain("E_IMPORT_OUTSIDE_ROOT");
    const widened = await runArch(["diff", "a.arch", "b.arch", "--json", "--import-root", ".."], { cwd });
    expect(widened.status, widened.stdout + widened.stderr).toBe(0);
    expect(JSON.parse(widened.stdout).rooms.changed.map((c: DiffRow) => c.detail)).toEqual(["moved 500 mm right"]);
  });
  it("needs two plans (exit 3), and a side that does not parse is exit 2", async () => {
    const a = write("a.arch", studio);
    expect((await runArch(["diff", a])).status).toBe(3);
    const broken = write("broken.arch", "plan {");
    const run = await runArch(["diff", a, broken, "--json"]);
    expect(run.status).toBe(2);
    const out = JSON.parse(run.stdout);
    expect([out.ok, out.side]).toEqual([false, "after"]);
    expect(new Set(out.diagnostics.map((d: { side: string }) => d.side))).toEqual(new Set(["after"]));
    // Both broken: each file is named, and each diagnostic says which side it is from.
    const other = write("other.arch", 'plan "x" { room }');
    const both = JSON.parse((await runArch(["diff", broken, other, "--json"])).stdout);
    expect(both.side).toBe("both");
    expect(new Set(both.diagnostics.map((d: { side: string }) => d.side))).toEqual(new Set(["before", "after"]));
    const text = await runArch(["diff", broken, other]);
    expect(text.status).toBe(2);
    expect(text.stderr).toContain("broken.arch (the before plan) does not resolve:");
    expect(text.stderr).toContain("other.arch (the after plan) does not resolve:");
    expect((await runArch(["diff", a, join(a, "missing.arch")])).status).toBe(1);
  });
});
