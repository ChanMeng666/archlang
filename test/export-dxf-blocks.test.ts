/** the Scene is the Scene it was; a Scene with no parts is the flat file; over the corpus; a block; a dimension; the drawing budget; the wiring. */

import { noLine, thicknessLine } from "./helpers/thickness-line.js";
import { expectedPage } from "../scripts/dxf-expectations.js";
import { partition, source as partitionSource } from "../scripts/dxf-receiver/example.js";
import { readTags, reconcile, sha256 } from "../scripts/dxf-receiver/receiver.js";
import { corpusFiles, exampleNames } from "./helpers/corpus.js";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe as suite, expect, it } from "vitest";
import { compile, describe, resolvePlan, type Scene, toDxf } from "../src/index.js";
import { carryDrawnAutoDims } from "../src/scene-build.js";
import { drawnAutoDims } from "../src/scene-drawn.js";
import { drawUnits, MAX_DRAW_UNITS } from "../src/draw-budget.js";
import { chargeSteps, withStepMeter } from "../src/expr.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { makeNodeWorld } from "../src/cli/io.js";
import type { World } from "../src/world.js";
import { CATALOG_CATEGORIES } from "../src/fixtures-catalog.js";
import { DOOR_KINDS, WINDOW_KINDS } from "../src/grammar/tokens.js";
import { everyWord } from "./tables/sheet-text-plans.js";
import { MAX_RUN_TREADS, TREAD_GOING_MM } from "../src/elements/vertical-glyphs.js";
import {
  type DxfPair,
  type DxfRecord,
  dxfEntities,
  dxfPairs,
  dxfRecords,
  dxfSection,
  dxfTableRows,
  groupOf,
} from "./helpers/dxf.js";

/**
 * Backlog U.13: doors, windows and catalogued furniture are a `BLOCK` with one `INSERT` each, and
 * dimensions are `DIMENSION` entities. The drawing does not change: a Scene's `parts` say which of
 * its nodes belong together, and exploding the file gives the flat file back. `npm run check:dxf`
 * proves the same through ezdxf; this file proves it with a small reader of its own, so it runs
 * everywhere, and holds what the file must look like.
 */

/** An entity of a section: its handle and owner left out (`test/helpers/dxf.ts`), so a block's
 *  entities and the flat file's compare by what they draw. */
interface Ent {
  type: string;
  layer: string;
  pairs: DxfPair[];
}
interface Block {
  name: string;
  flags: number;
  layer: string;
  ents: Ent[];
}

const entities = (dxf: string, section: string): Ent[] =>
  dxfEntities(dxf, section).map(({ type, layer, body }) => ({ type, layer, pairs: body }));

/** The rows of a table, by their names (group 2). */
const rowNames = (dxf: string, table: string): string[] => dxfTableRows(dxf, table).map((r) => groupOf(r, 2)!);

/** The two blocks every AutoCAD 2000 file defines, which hold nothing. */
const RESERVED_BLOCKS = ["*Model_Space", "*Paper_Space"];

/**
 * A file that groups nothing: its BLOCKS section and BLOCK_RECORD table hold only the two reserved
 * blocks (empty), its DIMSTYLE table only the format's `Standard`, and no entity is an INSERT or a
 * DIMENSION.
 */
function expectNothingGrouped(dxf: string): void {
  expect([...blocks(dxf).keys()]).toEqual(RESERVED_BLOCKS);
  for (const b of blocks(dxf).values()) expect(b.ents).toEqual([]);
  expect(rowNames(dxf, "BLOCK_RECORD")).toEqual(RESERVED_BLOCKS);
  expect(rowNames(dxf, "DIMSTYLE")).toEqual(["Standard"]);
  expect(ents(dxf).filter((e) => e.type === "INSERT" || e.type === "DIMENSION")).toEqual([]);
  for (const word of ["$DIMSTYLE", "$DIMTXT"]) expect(dxf).not.toContain(word);
}

function blocks(dxf: string): Map<string, Block> {
  const out = new Map<string, Block>();
  let cur: Block | undefined;
  for (const e of entities(dxf, "BLOCKS")) {
    if (e.type === "BLOCK") {
      const name = e.pairs.find(([c]) => c === 2)![1];
      const flags = Number(e.pairs.find(([c]) => c === 70)![1]);
      cur = { name, flags, layer: e.layer, ents: [] };
      out.set(name, cur);
    } else if (e.type === "ENDBLK") cur = undefined;
    else cur?.ents.push(e);
  }
  return out;
}

const ents = (dxf: string): Ent[] => entities(dxf, "ENTITIES");
const num = (e: Ent, code: number): number => Number(e.pairs.find(([c]) => c === code)?.[1] ?? 0);
const str = (e: Ent, code: number): string | undefined => e.pairs.find(([c]) => c === code)?.[1];
const round = (n: number): number => Math.round(n * 100) / 100 + 0;

/** Turn `(x,y)` by a quarter-turn, counter-clockwise, and stand it at `(ox,oy)`. */
function place(x: number, y: number, turn: number, ox: number, oy: number): [number, number] {
  const [a, b] = turn === 90 ? [-y, x] : turn === 180 ? [-x, -y] : turn === 270 ? [y, -x] : [x, y];
  return [a + ox, b + oy];
}

/** An entity's pairs in plan coordinates, as a comparable string. */
function exploded(e: Ent, turn: number, ox: number, oy: number): string {
  const keep = e.pairs.filter(([c]) => c !== 6);
  const out: string[] = [e.type, e.layer];
  for (let i = 0; i < keep.length; i++) {
    const [c, v] = keep[i]!;
    const next = keep[i + 1];
    if ([10, 11].includes(c) && next?.[0] === c + 10) {
      const [x, y] = place(Number(v), Number(next[1]), turn, ox, oy);
      out.push(`${c}:${round(x)},${round(y)}`);
      i++;
    } else if ((e.type === "ARC" && (c === 50 || c === 51)) || (e.type === "TEXT" && c === 50)) {
      out.push(`${c}:${round((((Number(v) + turn) % 360) + 360) % 360)}`);
    } else if (c === 40) out.push(`${c}:${round(Number(v))}`);
    else out.push(`${c}:${v}`);
  }
  return out.join(" ");
}

/** Every entity of a file in plan coordinates, blocks and dimensions exploded, sorted. */
function explode(dxf: string): string[] {
  const defs = blocks(dxf);
  const out: string[] = [];
  for (const e of ents(dxf)) {
    if (e.type === "INSERT") {
      const b = defs.get(str(e, 2)!)!;
      for (const x of b.ents) out.push(exploded(x, num(e, 50), num(e, 10), num(e, 20)));
    } else if (e.type === "DIMENSION") {
      for (const x of defs.get(str(e, 2)!)!.ents) out.push(exploded(x, 0, 0, 0));
    } else out.push(exploded(e, 0, 0, 0));
  }
  return out.sort();
}

/** A copy of a Scene: `parts` is not a part of the data, so it is left behind. */
const flat = (scene: Scene): Scene => ({ ...scene });

const plan = (body: string): string => `plan "p" {\n  units mm\n  ${body}\n}\n`;
const sceneOf = (src: string): Scene => {
  const c = compile(src, { noCache: true });
  expect(c.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return c.scene!;
};
const dxfOf = (src: string): string => toDxf(sceneOf(src));
const inserts = (dxf: string): Ent[] => ents(dxf).filter((e) => e.type === "INSERT");
const dims = (dxf: string): Ent[] => ents(dxf).filter((e) => e.type === "DIMENSION");
const atStations = (d: Ent, x1: number, y1: number, x2: number, y2: number): boolean =>
  num(d, 13) === x1 && num(d, 23) === y1 && num(d, 14) === x2 && num(d, 24) === y2;

const BOX = "wall id=e exterior thickness 200 { (0,0) (6000,0) (6000,6000) (0,6000) close }";

suite("the Scene is the Scene it was", () => {
  const src = readFileSync("examples/studio.arch", "utf8");

  it("`parts` is not data: JSON, keys and a copy do not hold it", () => {
    const scene = sceneOf(src);
    expect(scene.parts?.length).toBeGreaterThan(0);
    expect(Object.keys(scene)).not.toContain("parts");
    expect(JSON.stringify(scene)).not.toContain('"parts"');
    expect(flat(scene).parts).toBeUndefined();
  });

  it("the SVG cannot see it", () => {
    const a = compile(src, { noCache: true });
    const before = a.svg;
    void a.scene?.parts;
    expect(compile(src, { noCache: true }).svg).toBe(before);
  });

  it("parts run in node order, never overlap, and point at what they name", () => {
    const scene = sceneOf(src);
    let end = 0;
    for (const p of scene.parts!) {
      expect(p.from).toBeGreaterThanOrEqual(end);
      expect(p.to).toBeGreaterThan(p.from);
      end = p.to;
    }
    expect(end).toBeLessThanOrEqual(scene.nodes.length);
  });

  it("toDxf is a pure function of the Scene", () => {
    const scene = sceneOf(src);
    expect(toDxf(scene)).toBe(toDxf(scene));
  });

  it("an annotated compile writes the same file", () => {
    const annotated = compile(src, { noCache: true, annotate: true }).scene!;
    expect(toDxf(annotated)).toBe(toDxf(sceneOf(src)));
  });
});

suite("a Scene with no parts is the flat file", () => {
  it("no block of ours, no INSERT, no DIMENSION, no ARCHLANG style", () => {
    const dxf = toDxf(flat(sceneOf(readFileSync("examples/studio.arch", "utf8"))));
    expectNothingGrouped(dxf);
    for (const word of ["INSERT", "DIMENSION"]) expect(dxf).not.toContain(word);
  });

  it("nor has a plan with nothing to group any of it", () => {
    const dxf = dxfOf(plan(BOX));
    expect(dxf).toBe(toDxf(flat(sceneOf(plan(BOX)))));
    expectNothingGrouped(dxf);
  });

  it("the axonometric view has no parts and stays flat", () => {
    const c = compile(readFileSync("examples/studio.arch", "utf8"), { noCache: true, view: "iso" });
    expect(c.scene?.parts).toBeUndefined();
    expectNothingGrouped(toDxf(c.scene!));
  });
});

suite("over the corpus", () => {
  const world = makeNodeWorld("examples");
  const NAMES = exampleNames().sort();

  type Counted = Pick<ReturnType<typeof describe>, "doors" | "windows" | "openings" | "furniture">;
  const pagesOf = (src: string): Array<{ scene: Scene; facts: Counted }> => {
    const c = compile(src, { noCache: true, world });
    const facts = describe(src, { world });
    return c.pages
      ? c.pages.map((p, i) => ({ scene: p.scene, facts: facts.levels![i]! }))
      : [{ scene: c.scene!, facts }];
  };

  it.each(NAMES)("%s: exploding the file gives the flat file back", { timeout: 60_000 }, (name) => {
    for (const { scene } of pagesOf(readFileSync(join("examples", name), "utf8"))) {
      expect(explode(toDxf(scene))).toEqual(explode(toDxf(flat(scene))));
    }
  });

  it.each(NAMES)(
    "%s: one INSERT per door, window, cased opening and catalogued fixture, and one DIMENSION per dimension",
    (name) => {
      for (const { scene, facts } of pagesOf(readFileSync(join("examples", name), "utf8"))) {
        const dxf = toDxf(scene);
        const pieces = facts.furniture.filter((f) => CATALOG_CATEGORIES.includes(f.category)).length;
        expect(inserts(dxf)).toHaveLength(facts.doors.length + facts.windows.length + facts.openings.length + pieces);
        expect(dims(dxf)).toHaveLength(scene.parts!.filter((p) => p.t === "dimension").length);
      }
    },
    60_000,
  );

  it("the corpus really reaches every kind of part", () => {
    const seen = new Set<string>();
    for (const name of NAMES) {
      for (const { scene } of pagesOf(readFileSync(join("examples", name), "utf8"))) {
        for (const e of inserts(toDxf(scene))) seen.add(str(e, 2)!.split("-")[0]!);
        if (dims(toDxf(scene)).length > 0) seen.add("DIMENSION");
      }
    }
    expect([...seen].sort()).toEqual(["DIMENSION", "DOOR", "FURN", "OPENING", "WINDOW"]);
  }, 30_000);

  // Every shipped plan, `examples/showcase/` included: a layer only a showcase plan draws on
  // (`A-FLOR-HRAL`, a void's railing) went undeclared while this read the top level alone.
  const showcaseWorld = makeNodeWorld(join("examples", "showcase"));
  const EVERY_PLAN: Array<[string, World]> = [
    ...NAMES.map((n): [string, World] => [join("examples", n), world]),
    ...corpusFiles({ dirs: ["examples/showcase"] })
      .filter((p) => !p.includes("/lib/"))
      .map((p): [string, World] => [p, showcaseWorld]),
  ];
  // One test per plan, so a failure names every plan it is in, not only the first.
  for (const [path, w] of EVERY_PLAN) {
    it(`${path}: every layer the file names is declared, and no entity left its AIA layer`, () => {
      const c = compile(readFileSync(path, "utf8"), { noCache: true, world: w });
      expect(c.errors, path).toEqual([]);
      for (const scene of c.pages ? c.pages.map((p) => p.scene) : [c.scene!]) {
        const dxf = toDxf(scene);
        const table = rowNames(dxf, "LAYER");
        const named = [...blocks(dxf).values()].flatMap((b) => [b.layer, ...b.ents.map((e) => e.layer)]);
        for (const l of [...named, ...ents(dxf).map((e) => e.layer)]) expect(table).toContain(l);
      }
    });
  }
});

suite("a block", () => {
  it("a door and a window of each kind are blocks, `glazed_sliding` among them", () => {
    const rows = [...DOOR_KINDS.map((k) => `door ${k}`), ...WINDOW_KINDS.map((k) => `window ${k}`)];
    const body = rows.flatMap((row, i) => {
      const [word, kind] = row.split(" ");
      return [
        `wall id=w${i} exterior thickness 200 { (0,${3000 * i}) (4000,${3000 * i}) }`,
        `${word} id=o${i} ${kind} on w${i} at center width 900`,
      ];
    });
    const dxf = dxfOf(plan(body.join("\n  ")));
    const names = inserts(dxf).map((e) => str(e, 2)!);
    expect(names).toHaveLength(rows.length);
    for (const k of DOOR_KINDS) expect(names).toContain(`DOOR-${k.toUpperCase()}-900`);
    for (const k of WINDOW_KINDS) expect(names).toContain(`WINDOW-${k.toUpperCase()}-900`);
    expect(names).toContain("DOOR-GLAZED_SLIDING-900");
  });

  it("every catalogued fixture is a block, and an uncatalogued word stays flat", () => {
    const body = CATALOG_CATEGORIES.map((c, i) => `furniture id=f${i} ${c} at (${3000 * i},0) size 1000x1000`);
    // A label is drawn only where it fits its piece (card AL4), and this plan of every catalogued
    // fixture side by side letters its furniture about 10 m high: the hammock is sized to hold its "H".
    const dxf = dxfOf(plan(`${body.join("\n  ")}\n  furniture id=odd hammock at (0,3000) size 12000x12000 label "H"`));
    expect(inserts(dxf)).toHaveLength(CATALOG_CATEGORIES.length);
    expect(
      ents(dxf)
        .filter((e) => e.type === "TEXT")
        .map((e) => str(e, 1)),
    ).toContain("H");
  });

  it("a cased opening is a block that holds nothing: its jambs are the walls' own ends", () => {
    const src = plan(`${BOX}\n  opening id=o on e at 2000 width 900\n  opening id=p on e at 8000 width 900`);
    const dxf = dxfOf(src);
    const found = inserts(dxf);
    expect(found.map((e) => str(e, 2))).toEqual(["OPENING-900", "OPENING-900"]);
    // One definition for both, turned onto each wall, and standing at the passage's centre.
    expect([...blocks(dxf).keys()]).toEqual([...RESERVED_BLOCKS, "OPENING-900"]);
    expect(blocks(dxf).get("OPENING-900")!.ents).toEqual([]);
    expect(found.map((e) => [num(e, 10), num(e, 20), num(e, 50)])).toEqual([
      [2000, 0, 0],
      [6000, -2000, 270],
    ]);
    // Exploding gives the flat drawing: the walls severed at the gap and nothing drawn across it.
    const scene = sceneOf(src);
    expect(explode(toDxf(scene))).toEqual(explode(toDxf(flat(scene))));
    // Without the block the file is the one before it: nothing else moved.
    expect(inserts(dxfOf(plan(BOX)))).toEqual([]);
  });

  it("a cased opening on a wall at another angle keeps turn 0", () => {
    const dxf = dxfOf(
      plan("wall id=w exterior thickness 200 { (0,0) (3000,1700) }\n  opening id=o on w at center width 900"),
    );
    const [only] = inserts(dxf);
    expect(str(only!, 2)).toBe("OPENING-900");
    expect(str(only!, 50)).toBeUndefined();
  });

  it("the same door on all four sides of a room is one block, turned", () => {
    const doors = [1000, 7000, 13000, 19000].map(
      (at, i) => `door id=d${i} on e at ${at} width 900 hinge left swing in`,
    );
    const dxf = dxfOf(plan(`${BOX}\n  room id=r at (0,0) size 6000x6000\n  ${doors.join("\n  ")}`));
    expect(inserts(dxf).map((e) => str(e, 2))).toEqual(Array(4).fill("DOOR-HINGED-900"));
    expect(
      inserts(dxf)
        .map((e) => num(e, 50))
        .sort((a, b) => a - b),
    ).toEqual([0, 90, 180, 270]);
    expect([...blocks(dxf).keys()].filter((n) => n.startsWith("DOOR"))).toEqual(["DOOR-HINGED-900"]);
  });

  it("a different drawing under one name is a second block, never a wrong one", () => {
    const doors = ["hinge left", "hinge right"].map(
      (h, i) => `door id=d${i} on e at ${1000 + 2000 * i} width 900 ${h} swing in`,
    );
    const dxf = dxfOf(plan(`${BOX}\n  room id=r at (0,0) size 6000x6000\n  ${doors.join("\n  ")}`));
    expect(inserts(dxf).map((e) => str(e, 2))).toEqual(["DOOR-HINGED-900", "DOOR-HINGED-900-2"]);
  });

  it("a wall at another angle keeps turn 0, and explodes to the flat drawing", () => {
    const src = plan("wall id=w exterior thickness 200 { (0,0) (3000,1700) }\n  door id=d on w at center width 900");
    const dxf = dxfOf(src);
    expect(num(inserts(dxf)[0]!, 50)).toBe(0);
    expect(explode(dxf)).toEqual(explode(toDxf(flat(sceneOf(src)))));
  });

  it("so does a door on a curve", () => {
    const src = plan(
      "wall id=w exterior thickness 200 { (0,0) arc (4000,0) radius 3000 cw }\n  door id=d on w at center width 900",
    );
    expect(num(inserts(dxfOf(src))[0]!, 50)).toBe(0);
    expect(explode(dxfOf(src))).toEqual(explode(toDxf(flat(sceneOf(src)))));
  });

  it("a width that is not whole keeps its block name a plain one", () => {
    const dxf = dxfOf(plan(`${BOX}\n  door id=d on e at 2000 width 912.5`));
    expect(str(inserts(dxf)[0]!, 2)).toBe("DOOR-HINGED-912P5");
  });

  it("a turned fixture stands at the middle of its footprint, and shares its block", () => {
    const body = [0, 90, 180, 270].map(
      (r, i) => `furniture id=b${i} bed at (${4000 * i},0) size 2000x2000 rotate ${r}`,
    );
    const src = plan(body.join("\n  "));
    const dxf = dxfOf(src);
    expect(inserts(dxf).map((e) => [num(e, 10), num(e, 20), num(e, 50)])).toEqual([
      [1000, -1000, 0],
      [5000, -1000, 270],
      [9000, -1000, 180],
      [13000, -1000, 90],
    ]);
    expect([...blocks(dxf).keys()].filter((n) => n.startsWith("FURN"))).toEqual(["FURN-BED-2000X2000"]);
    expect(explode(dxf)).toEqual(explode(toDxf(flat(sceneOf(src)))));
  });

  it("a mirrored `place` draws another shape, and says so with its own block", () => {
    const src = plan(`component c() { furniture id=s sofa_l at (0,0) size 2000x2000 }
  place c() as a at (0,0)
  place c() as b at (9000,0) mirror x`);
    const dxf = dxfOf(src);
    expect(new Set(inserts(dxf).map((e) => str(e, 2))).size).toBe(2);
    expect(explode(dxf)).toEqual(explode(toDxf(flat(sceneOf(src)))));
  });

  it("the entities keep their AIA layer, and the INSERT stands on the element's", () => {
    const dxf = dxfOf(plan(`${BOX}\n  door id=d on e at 2000 width 900\n  window id=v on e at 8000 width 900`));
    const by = (n: string) => inserts(dxf).find((e) => str(e, 2)!.startsWith(n))!;
    expect(by("DOOR").layer).toBe("A-DOOR");
    expect(by("WINDOW").layer).toBe("A-GLAZ");
    expect(
      new Set(
        blocks(dxf)
          .get("DOOR-HINGED-900")!
          .ents.map((e) => e.layer),
      ),
    ).toEqual(new Set(["A-DOOR"]));
  });

  it("a block holds no block, and the file holds the blocks it uses", () => {
    const dxf = dxfOf(readFileSync("examples/studio.arch", "utf8"));
    const defs = blocks(dxf);
    for (const b of defs.values()) expect(b.ents.map((e) => e.type)).not.toContain("INSERT");
    const used = new Set(ents(dxf).flatMap((e) => (e.type === "INSERT" || e.type === "DIMENSION" ? [str(e, 2)!] : [])));
    expect(new Set([...defs.keys()].filter((n) => !n.endsWith("_Space")))).toEqual(used);
    expect(rowNames(dxf, "BLOCK_RECORD")).toEqual([...defs.keys()]);
  });
});

suite("a dimension", () => {
  const W = "wall id=w exterior thickness 200 { (0,0) (4000,0) }";

  it("detects the same automatic dimension lost from both the layout and CAD parts", () => {
    // With no place for the line of wall thicknesses, so their two figures are dimensions too.
    const source = noLine(partitionSource);
    const scene = compile(source, { annotate: true, noCache: true }).scene!;
    const ir = resolvePlan(source).ir!;
    const { rooms } = describe(source);
    expect(expectedPage(scene, ir, rooms).dimensions).toHaveLength(18);
    const lost = scene.parts!.find((part) => part.t === "dimension")!;
    const damaged = { ...scene, parts: scene.parts!.filter((part) => part !== lost) };
    carryDrawnAutoDims(scene, damaged, (layout) => ({ ...layout, dims: layout.dims.slice(1) }));
    expect(dims(toDxf(damaged))).toHaveLength(17);
    expect(() => expectedPage(damaged, ir, rooms)).toThrow("Automatic dimension layout disagrees");
  });

  it("checks automatic ink against the line before expecting a live dimension", () => {
    const source = plan(`${W}
      dims auto walls
      dim (0,1000)->(200,1000) offset 100 text "200"`);
    const { scene, errors } = compile(source, { annotate: true, noCache: true });
    expect(errors).toEqual([]);
    const ir = resolvePlan(source).ir!;
    const read = () => expectedPage(scene!, ir, []).dimensions;
    const figures = read().filter((d) => d.mm === 200);
    expect(figures.map((d) => d.override)).toEqual(["200", ""]);
    const automatic = scene!.nodes.find(
      (n) => n.layer === "dims" && n.elementKind === undefined && n.prim.t === "text" && n.prim.value === "200",
    );
    if (automatic?.prim.t !== "text") throw new Error("Missing thickness figure");
    automatic.prim = { ...automatic.prim, value: "201" };
    expect(read).toThrow("Automatic dimension prints 201 on a 200 mm line");
  });

  it("keeps repeated spans at the drawing budget's dimension and node bounds", () => {
    // Stress the reader alone. Repeat one real chain span up to the dimension bound,
    // then pad with unrelated ink up to the node bound. No source needs to hit both.
    const src = plan(`dims auto overall\n  ${BOX}`);
    const scene = compile(src, { annotate: true, noCache: true }).scene!;
    const ir = resolvePlan(src).ir!;
    const span = drawnAutoDims(scene)!.dims[0]!;
    const count = Math.floor(MAX_DRAW_UNITS / drawUnits(span, BUILTIN_REGISTRY));
    const part = scene.parts!.find((p) => p.t === "dimension")!;
    const ink = scene.nodes.slice(part.from, part.to);
    const padding = scene.nodes.find((n) => n.layer !== "dims")!;
    const fixture = withStepMeter(0, () => {
      chargeSteps(MAX_DRAW_UNITS + count);
      const nodes = Array.from({ length: MAX_DRAW_UNITS }, (_, i) =>
        i < ink.length * count ? ink[i % ink.length]! : padding,
      );
      const full = { ...scene, nodes };
      carryDrawnAutoDims(scene, full, (layout) => ({ ...layout, dims: Array(count).fill(span) }));
      return full;
    });
    if ("signal" in fixture) throw new Error("Reader fixture exceeded the step budget");
    const start = performance.now();
    const expected = expectedPage(fixture.value, ir, []);
    console.info(`DXF reader: ${MAX_DRAW_UNITS} nodes, ${count} spans in ${(performance.now() - start).toFixed(1)} ms`);
    expect(expected.dimensions).toHaveLength(count);
  }, 30_000);

  it("is a rotated DIMENSION on its layer, measured by its two points", () => {
    const dxf = dxfOf(plan(`${W}\n  dim (0,0)->(4000,0) offset -600`));
    const [d] = dims(dxf);
    expect(d?.layer).toBe("A-ANNO-DIMS");
    expect(num(d!, 70)).toBe(160);
    expect([num(d!, 13), num(d!, 23), num(d!, 14), num(d!, 24)]).toEqual([0, 0, 4000, 0]);
    expect([num(d!, 10), num(d!, 20)]).toEqual([4000, 600]);
    expect(str(d!, 3)).toBe("ARCHLANG");
    expect(str(d!, 1)).toBeUndefined();
  });

  it("its angle reads as the sheet does, in all four directions", () => {
    const angle = (a: string, b: string): number => num(dims(dxfOf(plan(`${W}\n  dim ${a}->${b}`)))[0]!, 50);
    expect(angle("(0,0)", "(4000,0)")).toBe(0);
    expect(angle("(4000,0)", "(0,0)")).toBe(180);
    expect(angle("(0,0)", "(0,4000)")).toBe(270);
    expect(angle("(0,4000)", "(0,0)")).toBe(90);
  });

  it("its anonymous block holds what the drawing drew, in plan coordinates", () => {
    const src = plan(`${W}\n  dim (0,0)->(4000,0) offset -600`);
    const dxf = dxfOf(src);
    const name = str(dims(dxf)[0]!, 2)!;
    expect(name).toBe("*D1");
    expect(blocks(dxf).get(name)?.flags).toBe(1);
    expect(
      blocks(dxf)
        .get(name)
        ?.ents.map((e) => e.type),
    ).toEqual(["LINE", "LINE", "LINE", "LINE", "LINE", "TEXT"]);
    expect(explode(dxf)).toEqual(explode(toDxf(flat(sceneOf(src)))));
  });

  it("written text is its override, cleaned as a TEXT is", () => {
    const d = dims(dxfOf(plan(`${W}\n  dim (0,0)->(4000,0) text "4 m Ñ"`)))[0]!;
    expect(str(d, 1)).toBe("4 m \\U+00D1");
  });

  it("a text with a line break cannot break the file", () => {
    const dxf = dxfOf(plan(`${W}\n  dim (0,0)->(4000,0) text "a\\nb"`));
    expect(str(dims(dxf)[0]!, 1)).toBe("a b");
    expect(dxf.split("\n").length % 2).toBe(1);
  });

  it("a figure that is not whole is written out, since the style redraws whole millimetres", () => {
    const fractional = dims(dxfOf(plan(`${W}\n  dim (0,0)->(12345.68,0)`)))[0]!;
    expect(str(fractional, 1)).toBe("12345.68");
    expect(
      blocks(dxfOf(plan(`${W}\n  dim (0,0)->(12345.68,0)`)))
        .get("*D1")
        ?.ents.at(-1)?.pairs,
    ).toContainEqual([1, "12345.68"]);
    // A whole figure stays the reader's own measure, so it follows a stretch in CAD.
    expect(str(dims(dxfOf(plan(`${W}\n  dim (0,0)->(12345,0)`)))[0]!, 1)).toBeUndefined();
  });

  it("a decimal comma stands in text, and never in a number the file carries", () => {
    const pages = compile(everyWord('  sheet text { decimal "," }'), { noCache: true }).pages!;
    let written = 0;
    for (const { scene } of pages) {
      const dxf = toDxf(scene);
      for (const d of dims(dxf)) if (str(d, 1)?.includes(",")) written++;
      // Every section the drawing writes numbers into; OBJECTS holds only the format's constants.
      for (const name of ["HEADER", "CLASSES", "TABLES", "BLOCKS", "ENTITIES"]) {
        for (const [code, value] of dxfSection(dxf, name)) {
          // Group 1 is text, 2, 3, 6, 7, 8 and 9 are names, 100 a subclass and 0 an entity type;
          // 5 and 105 are handles, 330, 340 and 390 handles of other objects, all hexadecimal.
          if ([0, 1, 2, 3, 4, 6, 7, 8, 9, 100, 5, 105, 330, 340, 390].includes(code)) continue;
          expect(value, `group ${code}`).toMatch(/^-?\d+(\.\d+)?$/);
        }
      }
    }
    expect(written).toBeGreaterThan(0);
    // And the same plan with a point writes the same geometry: only the text differs.
    const plain = compile(everyWord('  sheet text { decimal "." }'), { noCache: true }).pages!;
    expect(dims(toDxf(plain[0]!.scene)).length).toBe(dims(toDxf(pages[0]!.scene)).length);
  });

  it('an empty text is no number: "" in the file would mean the measure', () => {
    expect(str(dims(dxfOf(plan(`${W}\n  dim (0,0)->(4000,0) text ""`)))[0]!, 1)).toBe(" ");
  });

  it("`dim radius` and `dim diameter` carry their `R` and `φ`", () => {
    const dxf = dxfOf(
      plan(`wall id=w exterior thickness 200 { (0,0) (4000,0) arc (4000,4000) radius 2000 }
  room id=c circle at (9000,2000) radius 1000
  dim radius w
  dim diameter c`),
    );
    expect(dims(dxf).map((d) => str(d, 1))).toEqual(["R2000", "\\U+03C62000"]);
  });

  it("measures the arc and the circle in each placed frame, even with identical readings", () => {
    const dxf = dxfOf(
      plan(`component bay() {
    wall id=w partition thickness 200 { (0,0) arc (4000,0) radius 2000 }
    room id=c circle at (8000,0) radius 1000 label ""
    dim radius w
    dim diameter c
  }
  place bay() as a at (12000,3000) mirror x
  place bay() as b at (20000,1000) rotate 90
  dim (1000,1000)->(3000,1000) offset 0 text "R2000"`),
    );
    // In local plan coordinates the radius runs from (2000,0) to (2000,2000)
    // and the diameter from (7000,0) to (9000,0). DXF y points up.
    const figures = dims(dxf);
    // The last R2000 is a straight span with a text override. Its prefix cannot decide the type.
    expect(str(figures[4]!, 70)).toBe("160");
    const readings = figures.map((d) => [str(d, 1), num(d, 13), num(d, 23), num(d, 14), num(d, 24), num(d, 50)]);
    expect(readings).toEqual([
      ["R2000", 10000, -3000, 10000, -5000, 270],
      ["\\U+03C62000", 5000, -3000, 3000, -3000, 180],
      ["R2000", 20000, -3000, 18000, -3000, 180],
      ["\\U+03C62000", 20000, -8000, 20000, -10000, 270],
      ["R2000", 1000, -1000, 3000, -1000, 0],
    ]);
  });

  it("keeps the townhouse thickness text clear of the stair in both the dimension and its block", () => {
    const src = noLine(readFileSync("examples/townhouse.arch", "utf8"));
    // The blind east wall reads outside. Give it a window and its chain takes that
    // side, so the inside reading must move along the wall, above the stair at y=2600.
    const windowed = src.replaceAll("stair id=st", "window at (5200,9500) width 1000 wall shell\n    stair id=st");
    const cases = [
      [src, 5528.75, -3550],
      [windowed, 4871.25, -1375],
    ] as const;
    for (const [source, x, y] of cases) {
      const { errors, pages } = compile(source);
      expect(errors).toEqual([]);
      expect(pages).toHaveLength(3);
      for (const { scene } of pages!) {
        const dxf = toDxf(scene);
        const figures = dims(dxf).filter((d) => atStations(d, 5050, y, 5350, y));
        expect(figures).toHaveLength(1);
        const dim = figures[0]!;
        expect(str(dim, 1)).toBeUndefined();
        expect([num(dim, 11), num(dim, 21)]).toEqual([x, y]);
        const text = blocks(dxf)
          .get(str(dim, 2)!)!
          .ents.filter((e) => e.type === "TEXT");
        expect(text.map((e) => [str(e, 1), num(e, 11), num(e, 21)])).toEqual([["300", x, y]]);
      }
    }
  });

  it("`dims auto` chains are dimensions too, and a stepped facade measures along the baseline", () => {
    const src = plan(`room id=a at (0,0) size 4000x3000
  room id=b at (4000,500) size 3000x2500
  walls from rooms exterior 200 partition 100
  dims auto all`);
    const dxf = dxfOf(src);
    expect(dims(dxf).length).toBeGreaterThan(4);
    expect(new Set(dims(dxf).map((d) => [0, 90, 180, 270].includes(num(d, 50))))).toEqual(new Set([true]));
    expect(explode(dxf)).toEqual(explode(toDxf(flat(sceneOf(src)))));
  });

  it("a dimension of nothing has no direction, and stays flat", () => {
    const dxf = dxfOf(plan(`${W}\n  dim (100,0)->(100,0)`));
    expect(dims(dxf)).toEqual([]);
  });

  it("the style row and the header agree, sized from the drawing", () => {
    const src = plan(`${W}\n  dim (0,0)->(4000,0)`);
    const scene = sceneOf(src);
    const dxf = toDxf(scene);
    // The format's `Standard` first, then ours.
    expect(rowNames(dxf, "DIMSTYLE")).toEqual(["Standard", "ARCHLANG"]);
    const row = { ...dxfTableRows(dxf, "DIMSTYLE")[1]!, layer: "" };
    expect(num(row, 142)).toBeCloseTo(scene.sizes.refDim * 0.012, 3);
    const p = dxfPairs(dxf);
    const header = (name: string): string => p[p.findIndex(([c, v]) => c === 9 && v === name) + 1]![1];
    expect(header("$DIMSTYLE")).toBe("ARCHLANG");
    expect(Number(header("$DIMTXT"))).toBe(num(row, 140));
    expect(Number(header("$DIMTSZ"))).toBe(num(row, 142));
    expect(header("$DIMDEC")).toBe("0");
  });

  it("a plan with no dimension declares no style", () => {
    const dxf = dxfOf(plan(`${BOX}\n  door id=d on e at 2000 width 900`));
    expect([...blocks(dxf).keys()]).toContain("DOOR-HINGED-900");
    // Only the format's own `Standard`, which every file declares.
    expect(rowNames(dxf, "DIMSTYLE")).toEqual(["Standard"]);
    expect(dxf).not.toContain("$DIMSTYLE");
    expect(dxf).not.toContain("$DIMTXT");
  });
});

suite("the drawing budget", () => {
  /** A hostile plan of its size: every piece its own shape, so no block is shared. */
  const many = (n: number): string =>
    plan(
      Array.from(
        { length: n },
        (_, i) => `furniture id=f${i} bed at (${3000 * (i % 200)},${3000 * Math.floor(i / 200)}) size ${1000 + i}x2000`,
      ).join("\n  "),
    );

  it("a block costs a constant number of records beyond what it drew", () => {
    const scene = sceneOf(many(500));
    const file = toDxf(scene);
    const parts = scene.parts!.length;
    const inBlocks = [...blocks(file).values()].reduce((s, b) => s + b.ents.length, 0);
    const flatCount = ents(toDxf(flat(scene))).length;
    // Exploded, it is the flat file, entity for entity: nothing multiplies.
    expect(inBlocks + ents(file).length - parts).toBe(flatCount);
    expect(file.length).toBeLessThan(toDxf(flat(scene)).length * 2);
  });

  it("no INSERT is an array and none is scaled: exploding it cannot multiply", () => {
    for (const e of inserts(dxfOf(many(50)))) {
      expect(e.pairs.map(([c]) => c).filter((c) => [41, 42, 43, 44, 45, 70, 71].includes(c))).toEqual([]);
    }
  });

  it("a plan past the budget has no Scene, so it has no file", () => {
    // The plan `test/drawing-budget.test.ts` opens with: a step of a long escalator is a primitive.
    const run = MAX_RUN_TREADS * TREAD_GOING_MM;
    const c = compile(plan(`for i in 0..500 { escalator at (0, 10000 + i * 2000) size ${run}x1200 dir up }`), {
      noCache: true,
    });
    expect(c.diagnostics.map((d) => d.code)).toContain("E_DRAWING_LIMIT");
    expect(c.scene).toBeUndefined();
  });
});

suite("the wiring", () => {
  const ci = readFileSync(".github/workflows/ci.yml", "utf8");

  it("the reader check runs in a gating job, from a pinned reader", () => {
    // `windows-tests` is the job right after `builds`, so the slice is `builds` alone.
    const builds = ci.slice(ci.indexOf("  builds:\n"), ci.indexOf("  windows-tests:\n"));
    expect(builds).toContain("npm run check:dxf");
    expect(builds).toContain("e2e/requirements.txt");
    const pins = readFileSync("e2e/requirements.txt", "utf8")
      .split("\n")
      .filter((l) => l !== "" && !l.startsWith("#"));
    expect(pins.map((l) => l.split("==")[0])).toContain("ezdxf");
    for (const pin of pins) expect(pin).toMatch(/^[\w-]+==\d+(\.\d+)+$/);
  });

  it("the core takes no dependency on it", () => {
    const pkg = JSON.parse(readFileSync("package.json", "utf8")) as { dependencies?: object };
    expect(Object.keys(pkg.dependencies ?? {})).toEqual([]);
  });
});

suite("the offline DXF receiver", () => {
  const { files, reference, expected } = partition();
  const receive = (dxf: string) => reconcile(reference, reference, expected, dxf);
  const counts = (dxf: string) => receive(dxf).classes.map((c) => c.received);

  it("limits the editing claim to ezdxf and says what a CAD user still needs to check", () => {
    const page = readFileSync("docs-site/text-to-dxf-floor-plan.md", "utf8");
    const paragraph = page
      .split("\n\n")
      .find((p) => p.includes("/scripts/dxf-receiver"))
      ?.replaceAll("\n", " ");
    expect(paragraph).toMatch(/ezdxf can (edit|change)/);
    expect(paragraph).toContain("does not test saving edits in a CAD program");
  });

  it("shows how to select the reader and save the sender report in both shells", () => {
    const readme = readFileSync("scripts/dxf-receiver/README.md", "utf8");
    expect(readme).toContain("export ARCHLANG_DXF_PYTHON=");
    expect(readme).toContain('set "ARCHLANG_DXF_PYTHON=');
    expect(readme).toContain("cmd.exe");
    expect(readme).toContain("node --import tsx scripts/dxf-receiver/example.ts > report.json");
  });

  // CI installs the pinned reader in the builds job, where check:dxf requires this same suite.
  const python = process.env.ARCHLANG_DXF_PYTHON ?? (process.platform === "win32" ? "python" : "python3");
  const hasReader = spawnSync(python, ["-I", "-c", "import ezdxf"]).status === 0;
  it.skipIf(!hasReader && !process.env.ARCHLANG_DXF_PYTHON)(
    "checks saved edits and actual file deliveries with ezdxf",
    () => {
      const result = spawnSync(python, ["-I", "scripts/dxf-receiver/test_readback.py"], {
        input: files.original,
        encoding: "utf8",
      });
      expect(result.status, result.stderr).toBe(0);
    },
    60_000,
  );

  /** Plant faults in model space alone. In particular, leave anonymous dimension blocks intact. */
  function change(edit: (entity: DxfRecord) => DxfRecord | null): string {
    const records = dxfRecords(dxfPairs(files.original));
    let model = false;
    const lines: (number | string)[] = [];
    for (const record of records) {
      if (record.type === "ENDSEC") model = false;
      const row = model ? edit(record) : record;
      if (row) lines.push(0, row.type, ...row.pairs.flat());
      if (record.type === "SECTION" && groupOf(record, 2) === "ENTITIES") model = true;
    }
    return lines.join("\n") + "\n";
  }

  function asLine(r: DxfRecord): DxfRecord {
    return {
      type: "LINE",
      pairs: [
        ...r.pairs.slice(0, 4),
        [100, "AcDbLine"],
        [10, groupOf(r, 13)!],
        [20, groupOf(r, 23)!],
        [11, groupOf(r, 14)!],
        [21, groupOf(r, 24)!],
      ],
    };
  }

  it("accounts for the original, spread, structured clone and JSON, allowing a transfer to regain each class", () => {
    const original = receive(files.original);
    expect(original.mismatches).toEqual([]);
    expect(original.units.status).toBe("mm");
    expect(original.classes.every((c) => c.status === "match")).toBe(true);
    expect(counts(files.original)).toEqual([16, 2, 2, 2, 1, 4]);
    // The two that are not dimensions are the wall thicknesses, which the line of words gives
    // (card RM9.621); where it has no place they are.
    const drawn = compile(partitionSource, { noCache: true }).scene!;
    expect(thicknessLine(drawn)).toEqual(["Wall thickness: exterior 200 · interior 100"]);
    const now = dims(toDxf(drawn));
    const stayed = toDxf(compile(noLine(partitionSource), { noCache: true }).scene!);
    const withFigures = dims(stayed);
    expect(withFigures).toHaveLength(now.length + 2);
    for (const [x1, y1, x2, y2, value, x, y] of [
      [4450, -1850, 4550, -1850, "100", 4907.5, -1850],
      [10325, -100, 10325, 100, "200", 10325, -457.5],
    ] as const) {
      const here = (d: Ent) => atStations(d, x1, y1, x2, y2);
      expect(now.filter(here)).toEqual([]);
      const matching = withFigures.filter(here);
      expect(matching).toHaveLength(1);
      const dim = matching[0]!;
      expect(str(dim, 1)).toBeUndefined();
      expect([num(dim, 11), num(dim, 21)]).toEqual([x, y]);
      const text = blocks(stayed)
        .get(str(dim, 2)!)!
        .ents.filter((e) => e.type === "TEXT");
      expect(text.map((e) => [str(e, 1), num(e, 11), num(e, 21)])).toEqual([[value, x, y]]);
    }
    expect(readTags(files.original).items.loops).toEqual([
      ["A-AREA", "left", "Living", true, 36],
      ["A-AREA", "right", "Study", true, 60],
    ]);
    for (const [copy, keepNote] of [
      [files.spread, true],
      [files.structuredClone, false],
      [files.json, false],
    ] as const) {
      // Keep the loss controls even if a future Scene copy carries more data.
      const damaged = change((r) => {
        if (r.type === "DIMENSION") return asLine(r);
        if (r.type === "LWPOLYLINE" || r.type === "INSERT") return null;
        if (!keepNote && groupOf(r, 1)?.startsWith("Room areas ")) return null;
        return r;
      });
      expect(counts(damaged)).toEqual([0, 0, 0, 0, Number(keepNote), 4]);
      const lost = receive(damaged).classes;
      expect(lost.map((c) => c.missing?.length)).toEqual([16, 2, 2, 2, keepNote ? 0 : 1, 0]);
      for (const [i, row] of receive(copy).classes.entries()) {
        expect([lost[i], original.classes[i]]).toContainEqual(row);
      }
    }
  });

  it("separates a missing loop, a wrong CAD layer and a wrong model unit from stale delivery metadata", () => {
    const missing = change((r) => (groupOf(r, 1000) === '["left","Living"]' ? null : r));
    expect(receive(missing).classes).toContainEqual(
      expect.objectContaining({ kind: "loops", status: "missing", missing: [["A-AREA", "left", "Living", true, 36]] }),
    );
    const moved = change((r) => {
      if (r.type === "LWPOLYLINE") r.pairs.find(([c]) => c === 8)![1] = "A-FLOR";
      return r;
    });
    expect(receive(moved).classes).toContainEqual(
      expect.objectContaining({ kind: "loops", status: "wrong layer", received: 2 }),
    );
    const inches = files.original.replace("$INSUNITS\n70\n4\n", "$INSUNITS\n70\n1\n");
    expect(receive(inches).units).toEqual({ status: "wrong units", expected: 4, received: 1 });
    expect(receive(inches).mismatches).toEqual(["dxfSha256"]);
    for (const [key, value] of Object.entries({
      level: 1,
      sourceSha256: sha256("old source"),
      dependencies: { "old.arch": sha256("other") },
      options: { ...reference.options, roomAreas: false },
      units: "in",
      dxfSha256: sha256("old DXF"),
    })) {
      const stale = reconcile(reference, { ...reference, [key]: value }, expected, files.original);
      expect(stale.mismatches).toEqual([key]);
    }
  });

  it("refuses LINE substitutes, a different dimension type and a misplaced window with unchanged counts", () => {
    const lines = change((r) => (r.type === "DIMENSION" ? asLine(r) : r));
    expect(ents(lines).filter((e) => e.type === "LINE" && e.layer === "A-ANNO-DIMS").length).toBeGreaterThanOrEqual(16);
    expect(receive(lines).classes).toContainEqual(
      expect.objectContaining({ kind: "dimensions", status: "missing", received: 0 }),
    );
    const wrong = change((r) => {
      if (r.type === "DIMENSION") r.pairs.find(([c]) => c === 70)![1] = "161";
      if (r.type === "INSERT" && groupOf(r, 8) === "A-GLAZ") r.pairs.find(([c]) => c === 10)![1] = "2000";
      return r;
    });
    expect(counts(wrong)).toEqual(counts(files.original));
    const missing = receive(wrong).classes.filter((c) => c.status === "missing");
    expect(missing.map((c) => c.kind)).toEqual(["dimensions", "windows"]);
  });

  it("keeps unrequested loops and omitted sheet furniture independent", () => {
    for (const [roomAreas, drawingOnly, omitted] of [
      [false, false, ["loops"]],
      [true, true, ["note"]],
      [false, true, ["loops", "note"]],
    ] as const) {
      const bare = partition({ roomAreas, drawingOnly });
      const report = reconcile(bare.reference, bare.reference, bare.expected, bare.files.original);
      expect(report.classes.filter((c) => c.status === "not requested").map((c) => c.kind)).toEqual(omitted);
      expect(report.classes.some((c) => c.status === "missing")).toBe(false);
    }
  });

  it("distinguishes checked zeros in a wall-only drawing from unknown expectations", () => {
    const walls = toDxf(sceneOf(plan(BOX)), { roomAreas: true });
    const order = { dimensions: [], doors: [], windows: [], loops: [], note: [], labels: [] };
    const onlyWalls = { ...reference, sourceSha256: sha256(plan(BOX)), dxfSha256: sha256(walls) };
    const zero = reconcile(onlyWalls, onlyWalls, order, walls);
    expect(zero.classes.every((c) => c.status === "match" && c.received === 0)).toBe(true);
    expect(reconcile(onlyWalls, onlyWalls, {}, walls).classes.every((c) => c.status === "unchecked")).toBe(true);
  });
});
