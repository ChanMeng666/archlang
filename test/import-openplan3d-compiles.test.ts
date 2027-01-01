/** RM9.929: an OpenPlan3D import that succeeds compiles, and says what it cut, renamed or left out to get there. */

import { describe as group, expect, it } from "vitest";
import { compile, openPlan3dToArch, planToJson } from "../src/index.js";
import { runArch } from "./helpers/cli.js";
import { EIGHT, edgeProject, interchangeOf, openPlan3dProject, slantedProject } from "./helpers/openplan3d-projects.js";

type XY = readonly [number, number];
type Extra = Record<string, unknown>;
const at = ([x, y]: XY) => ({ x, y });
const wall = (id: string, a: XY, b: XY, more: Extra = {}) => ({
  id,
  start: at(a),
  end: at(b),
  thickness: 20,
  height: 270,
  ...more,
});
const project = (floor: Extra) => ({
  id: "p",
  name: "P",
  floors: [{ id: "f", name: "G", level: 0, elevation: 0, ...floor }],
});
const door = (wallId: string, more: Extra = {}) => ({
  id: "d",
  wallId,
  position: 0.25,
  width: 90,
  height: 210,
  type: "single",
  ...more,
});
const win = (wallId: string, more: Extra = {}) => ({
  id: "v",
  wallId,
  position: 0.25,
  width: 90,
  height: 120,
  sillHeight: 90,
  type: "standard",
  ...more,
});
/** An 8 x 5 m room round (0,0), its walls named by `ids`. */
const ring = (ids: readonly string[] = ["n", "e", "s", "w"], more: Extra = {}) => [
  wall(ids[0]!, [0, 0], [800, 0], more),
  wall(ids[1]!, [800, 0], [800, 500], more),
  wall(ids[2]!, [800, 500], [0, 500], more),
  wall(ids[3]!, [0, 500], [0, 0], more),
];

const errorsOf = (source: string) => compile(source).diagnostics.filter((d) => d.severity === "error");
/** The import, which must say ok and compile, with every entity counted. */
function imported(doc: unknown) {
  const r = openPlan3dToArch(doc);
  expect(r.ok, JSON.stringify(r.diagnostics)).toBe(true);
  expect(errorsOf(r.source!).map((d) => d.message)).toEqual([]);
  for (const c of Object.values(r.report!.counts)) expect(c.mapped + c.dropped).toBe(c.in);
  const line = (id: string) => r.source!.split("\n").find((l) => l.includes(` id=${id} `));
  const field = (name: string) => r.report!.fields.filter((f) => f.field.endsWith(name)).map((f) => f.reason);
  return { source: r.source!, report: r.report!, line, field, warnings: r.diagnostics.map((d) => d.message) };
}

const CUT = "an opening taller than its wall: its head is kept at the top of the wall";

group("an opening and the height of its wall", () => {
  it("stops a door, a cased opening and a window at the top of a lower wall, and says so", () => {
    const low = ring(undefined, { height: 200 });
    const r = imported(
      project({ walls: low, doors: [door("n"), door("s", { id: "o", type: "opening" })], windows: [win("e")] }),
    );
    expect(r.line("d")).toContain("head 2000");
    expect(r.line("o")).toContain("head 2000");
    expect(r.line("v")).toContain("sill 900 head 2000");
    expect(r.field("doors[].height")).toEqual([CUT]);
    expect(r.report.fields.find((f) => f.field.endsWith("doors[].height"))!.count).toBe(2);
    expect(r.field("windows[].sillHeight/height")).toEqual([CUT]);
    expect(r.warnings.some((m) => m.includes(CUT))).toBe(true);
  });

  it("says nothing when the wall is just tall enough", () => {
    const r = imported(project({ walls: ring(undefined, { height: 210 }), doors: [door("n")], windows: [win("e")] }));
    expect(r.line("d")).toContain("head 2100");
    expect(r.line("v")).toContain("sill 900 head 2100");
    expect(r.field("height")).toEqual([]);
  });

  it("leaves out a window that starts above its wall", () => {
    const r = imported(project({ walls: ring(undefined, { height: 90 }), windows: [win("e")] }));
    expect(r.line("v")).toBeUndefined();
    expect(r.report.dropped.map((d) => [d.id, d.reason])).toEqual([
      ["v", "its sill is at or above the top of its wall"],
    ]);
  });

  it("measures a wall with no height of its own by its storey", () => {
    const floors = [0, 1].map((level) => ({
      id: `f${level}`,
      name: `F${level}`,
      level,
      elevation: level * 180,
      walls: ring(undefined, { height: 0 }),
      doors: [door("n")],
      windows: [win("e")],
    }));
    const r = imported({ id: "p", name: "P", floors });
    expect(r.source.match(/head \d+/g)).toEqual(["head 1800", "head 1800", "head 2100", "head 2100"]);
  });

  it("holds under every turn and mirror, and for a wall drawn either way", () => {
    for (const m of [
      ([x, y]: XY): XY => [x, y],
      ([x, y]: XY): XY => [-y, x],
      ([x, y]: XY): XY => [-x, -y],
      ([x, y]: XY): XY => [y, -x],
      ([x, y]: XY): XY => [-x, y],
      ([x, y]: XY): XY => [x, -y],
      ([x, y]: XY): XY => [y, x],
      ([x, y]: XY): XY => [-y, -x],
    ] as const)
      for (const back of [false, true]) {
        const walls = ring(undefined, { height: 150 }).map((w) => {
          const [a, b] = [m([w.start.x, w.start.y]), m([w.end.x, w.end.y])];
          return back ? wall(w.id, b, a, { height: 150 }) : wall(w.id, a, b, { height: 150 });
        });
        const r = imported(project({ walls, doors: [door("n", { position: back ? 0.75 : 0.25 })] }));
        expect(r.line("d")).toContain("head 1500");
        const [x, y] = m([2000, 0]);
        expect(planToJson(r.source).json!.openings[0]).toMatchObject({ x: x + 0, y: y + 0 });
      }
  });
});

group("a wall named as a wall category", () => {
  for (const name of ["exterior", "partition"])
    it(`renames \`${name}\` and keeps the opening on that wall`, () => {
      const walls = [...ring(), wall(name, [400, 0], [400, 500]), wall("q", [400, 250], [800, 250])];
      const r = imported(project({ walls, doors: [door(name), door("q", { id: "d2" })] }));
      expect(r.report.ids).toEqual([{ kind: "walls", from: name, to: `w_${name}` }]);
      expect(r.line("d")).toContain(` on w_${name} at 1250 `);
      expect(planToJson(r.source).json!.openings.find((o) => o.id === "d")).toMatchObject({ x: 4000, y: 1250 });
    });

  it("leaves the word alone on anything else, and steps aside for a wall that has the new name", () => {
    const walls = [...ring(["w_exterior", "e", "s", "w"]), wall("exterior", [400, 0], [400, 500])];
    const r = imported(project({ walls, doors: [door("exterior", { id: "partition" })] }));
    expect(r.line("partition")).toContain(" on w_exterior_2 at 1250 ");
  });
});

group("a size that rounds to 0 mm", () => {
  const TINY = 0.00004;
  const stair = { id: "st", position: at([300, 250]), rotation: 0, width: 90, depth: 260, riserCount: 14 };
  const column = { id: "c", position: at([300, 250]), rotation: 0, shape: "square", diameter: TINY, height: 270 };
  for (const [what, floor, id, reason] of [
    [
      "a wall's thickness",
      { walls: [...ring(), wall("t", [400, 0], [400, 500], { thickness: TINY })] },
      "t",
      "its thickness rounds to 0 mm",
    ],
    ["a door's width", { walls: ring(), doors: [door("n", { width: TINY })] }, "d", "its width rounds to 0 mm"],
    [
      "an opening's width",
      { walls: ring(), doors: [door("n", { width: TINY, type: "opening" })] },
      "d",
      "its width rounds to 0 mm",
    ],
    ["a window's width", { walls: ring(), windows: [win("n", { width: TINY })] }, "v", "its width rounds to 0 mm"],
    ["a stair's width", { walls: ring(), stairs: [{ ...stair, width: TINY }] }, "st", "its width rounds to 0 mm"],
    ["a column's side", { walls: ring(), columns: [column] }, "c", "its side rounds to 0 mm"],
  ] as const)
    it(`leaves out ${what}, with the reason`, () => {
      const r = imported(project(floor));
      expect(r.report.dropped.map((d) => [d.id, d.reason])).toEqual([[id, reason]]);
    });

  it("keeps the smallest size that does not", () => {
    const r = imported(
      project({ walls: ring(undefined, { thickness: 0.00005 }), doors: [door("n", { width: 0.00005 })] }),
    );
    expect(r.report.dropped).toEqual([]);
    expect(r.line("d")).toContain("width 0.001");
  });

  it("does not round an opening's centre past the end of its wall", () => {
    const end: XY = [300.12, 337.07];
    const r = imported(project({ walls: [wall("a", [0, 0], end)], windows: [win("a", { position: 1, width: 0.01 })] }));
    const length = Math.hypot(end[0], end[1]) * 10;
    const centre = Number(/ at ([\d.]+) /.exec(r.line("v")!)![1]);
    expect(centre).toBeLessThanOrEqual(length);
    expect(length - centre).toBeLessThan(0.001);
  });

  it("keeps a door on the end of a slanted wall inside the length the compiler measures", () => {
    // `Math.hypot(750, 1800)` can be 1949.9999999999998, and the square root of the squares is 1950.
    for (const turn of EIGHT)
      for (const back of [false, true]) {
        const far = turn(75, 180);
        const ends: [XY, XY] = [
          [0, 0],
          [far.x, far.y],
        ];
        if (back) ends.reverse();
        const r = imported(project({ walls: [wall("a", ...ends)], doors: [door("a", { position: 1, width: 5 })] }));
        const centre = Number(/ at ([\d.]+) /.exec(r.line("d")!)![1]);
        expect(Math.abs(centre - 1950)).toBeLessThanOrEqual(0.001);
      }
  });
});

group("fields that were lost without a word", () => {
  const over = "the wall's two end heights stand in its place, in OpenPlan3D too";
  it("lists a wall's `height` when its two end heights win over it", () => {
    const heights = (more: Extra) => imported(project({ walls: ring(undefined, more) })).field("walls[].height");
    expect(heights({ height: 300, startHeight: 250, endHeight: 250 })).toEqual([over]);
    expect(heights({ height: 250, startHeight: 250, endHeight: 250 })).toEqual([]);
    expect(heights({ height: 300, startHeight: 250 })).toEqual([]);
  });

  it("lists a room type that is not text", () => {
    const type = (roomType: unknown) =>
      imported(
        project({ walls: ring(), rooms: [{ id: "r", name: "", walls: ["n", "e", "s", "w"], details: { roomType } }] }),
      ).field("details.roomType");
    expect(type(7)).toEqual(["a room type that is not text"]);
    expect(type("bedroom")).toEqual([]);
  });
});

group("an import that succeeds compiles", () => {
  const failures = (docs: Iterable<readonly [string, unknown]>, least: number): void => {
    const bad: string[] = [];
    let ok = 0;
    for (const [name, doc] of docs) {
      const r = openPlan3dToArch(doc);
      if (!r.ok) continue;
      ok++;
      for (const d of errorsOf(r.source!)) bad.push(`${name}: ${d.code} ${d.message}`);
      for (const [kind, c] of Object.entries(r.report!.counts))
        if (c.in !== c.mapped + c.dropped) bad.push(`${name}: ${kind} ${JSON.stringify(c)}`);
    }
    expect(bad.slice(0, 5)).toEqual([]);
    expect(ok).toBeGreaterThanOrEqual(least);
  };

  // 800 projects, in eighths.
  for (let part = 0; part < 8; part++)
    it(`random projects ${part * 50} to ${part * 50 + 49}, with ordinary walls and with low ones`, {
      timeout: 60_000,
    }, () => {
      const docs = function* () {
        for (let i = part * 50; i < part * 50 + 50; i++)
          for (const ordinary of [true, false]) yield [`${i} ${ordinary}`, openPlan3dProject(i, ordinary)] as const;
      };
      failures(docs(), 100);
    });

  it("300 projects of slanted walls, each with an opening on its very end", { timeout: 60_000 }, () => {
    const docs = function* () {
      for (let i = 0; i < 300; i++) yield [`slanted ${i}`, slantedProject(i)] as const;
    };
    failures(docs(), 300);
  });

  for (let part = 0; part < 4; part++)
    it(`projects at the edges of the format ${part * 100} to ${part * 100 + 99}, web and interchange`, {
      timeout: 60_000,
    }, () => {
      const docs = function* () {
        for (let i = part * 100; i < part * 100 + 100; i++) {
          const p = edgeProject(i);
          yield [`web ${i}`, p] as const;
          yield [`interchange ${i}`, interchangeOf(p)] as const;
        }
      };
      failures(docs(), 150);
    });
});

it("a hole in an interchange file's `stories` or `sections` is refused, not thrown", () => {
  for (const key of ["stories", "sections"]) {
    const doc = { ...interchangeOf(openPlan3dProject(1, true)), [key]: new Array(1) };
    const r = openPlan3dToArch(doc);
    expect(r.ok).toBe(false);
    expect(r.diagnostics.map((d) => d.code)).toEqual(["E_IMPORT_FORMAT"]);
    expect(r.diagnostics[0]!.message).toContain(`${key}[0]`);
  }
});

group("the command without --json", () => {
  const run = (doc: unknown, ...more: string[]) =>
    runArch(["import", "--from", "openplan3d", "-", ...more], { input: JSON.stringify(doc) });
  const notes = (err: string) => err.split("\n").filter((l) => l.startsWith("note: "));

  it("says which walls were renamed, the ones called as a category first", async () => {
    const one = await run(project({ walls: [...ring(), wall("partition", [400, 0], [400, 500])] }));
    expect(one.status).toBe(0);
    expect(notes(one.stderr)).toEqual(['note: 1 wall renamed: "partition" is w_partition']);

    const dashed = ["a-1", "a-2", "a-3", "a-4"];
    const many = await run(
      project({ walls: [...ring(dashed), wall("a-5", [400, 0], [400, 500]), wall("exterior", [0, 250], [400, 250])] }),
    );
    expect(notes(many.stderr)).toEqual([
      'note: 6 walls renamed: "exterior" is w_exterior, "a-1" is a_1, "a-2" is a_2, "a-3" is a_3, "a-4" is a_4, and 1 more (--json lists them under ids)',
    ]);
  });

  it("says nothing when no wall was, or with --quiet", async () => {
    expect(notes((await run(project({ walls: ring(), doors: [door("n", { id: "d-1" })] }))).stderr)).toEqual([]);
    const renamed = project({ walls: ring(["a-1", "e", "s", "w"]) });
    expect((await run(renamed, "--quiet")).stderr).toBe("");
  });
});
