/** DXF export; AIA CAD layers; DXF units and wall layers; DXF text placement and encoding. */

import { resolve } from "../src/resolve-full.js";
import { exampleNames } from "./helpers/corpus.js";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { sheetMarks } from "../src/export/dxf-sheet-marks.js";
import { describe, expect, it } from "vitest";
import { parse } from "../src/parser.js";
import { toScene } from "../src/scene-plain.js";
import { areaRooms } from "../src/scene-drawn.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import { DXF_LINEWEIGHTS, type LayerPen, dxfLineweight, layerPenMm, toDxf } from "../src/export/dxf.js";
import { boxesMeet, inkExtent, textBox } from "../src/text-layout.js";
import { inkWidth } from "../src/text-metrics.js";
import { SHEET_WORDS } from "../src/sheet-text.js";
import type { Scene } from "../src/scene.js";
import { compile, describe as summary } from "../src/index.js";
import { dxfPatternScale } from "../src/export/dxf-patterns.js";
import { fmt4 } from "../src/num-format.js";
import { LINE_WEIGHTS, RENDER_PASSES, aiaLayer, doorLeafPen, layerOf, weightWidth } from "../src/scene.js";
import type { World } from "../src/world.js";
import {
  DXF_LAYER_ZERO,
  type DxfEntity,
  dxfDeclaredLayers,
  dxfEntities,
  dxfPairs,
  dxfRecords,
  dxfSection,
  dxfStructureProblems,
  dxfTableRows,
  groupOf,
} from "./helpers/dxf.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
it("keeps each page's area basis when a structured clone has its nodes mapped and filtered", () => {
  const page = (note: string) =>
    compile(
      `plan "P" { sheet text { area_basis "${note}" } wall partition thickness 200 { (0,0) (900,0) } room at (0,0) size 3000x3000 }`,
    ).scene!;
  const a = page("Room outlines");
  const b = page("Measured area");
  for (const scene of [a, b]) {
    const copy = structuredClone(scene);
    copy.nodes = copy.nodes.map((n) => ({ ...n })).filter((n) => n.prim.t !== "text");
    expect(copy.nodes.length).toBeLessThan(scene.nodes.length);
    expect(JSON.stringify(copy)).toEqual(JSON.stringify({ ...scene, nodes: copy.nodes }));
    const note = scene === a ? "Room outlines" : "Measured area";
    expect(toDxf(copy).split(note)).toHaveLength(2);
  }
});

it("keeps a wall-free page's note after a lower level exhausted the stamp allowance", () => {
  const src = `plan "Stamps" {
  units mm
  sheet text { area_basis "Room outlines" }
  level 1 {
    room at (0,0) size 50000x3000
    for i in 0..220 {
      wall partition thickness 100 { (100 + i * 200,0) (100 + i * 200,3000) }
    }
  }
  level 2 {
    room at (0,0) size 3000x3000 label "Study"
  }
}`;
  const page = compile(src).pages!.find((p) => p.level === 2)!.scene;
  expect(page.walls).toBeUndefined();
  expect(toDxf(page).split("Room outlines")).toHaveLength(2);
  const copy = structuredClone(page);
  expect(JSON.stringify(copy)).toEqual(JSON.stringify(page));
  copy.nodes = copy.nodes.filter((n) => n.prim.t !== "text");
  expect(toDxf(copy).split("Room outlines")).toHaveLength(2);
}, 30_000);

const studio = readFileSync(join(__dirname, "..", "examples", "studio.arch"), "utf8");
const dxfSource = readFileSync(join(__dirname, "..", "src", "export", "dxf.ts"), "utf8");

function dxfOf(src: string): string {
  const { plan } = parse(src);
  return toDxf(toScene(resolve(plan!).ir));
}

/** Measure the issued TEXT from its DXF alignment point and cap height against the
 * page and the fitted scene labels (including dimensions subsequently put in blocks). */
function checkAreaNote(
  scene: Scene,
  dxf: string,
  value: string,
  page = scene.sheet?.page ?? {
    x: scene.bounds.minX - scene.chrome!.margin.left,
    y: scene.bounds.minY - scene.chrome!.margin.top,
    w: scene.width,
    h: scene.height,
  },
): void {
  const notes = dxfRecords(dxfSection(dxf, "ENTITIES")).filter((r) => r.type === "TEXT" && groupOf(r, 1) === value);
  expect(notes).toHaveLength(1);
  const get = (code: number) => Number(groupOf(notes[0]!, code));
  expect(get(72)).toBe(0);
  const fs = get(40) / 0.716;
  const box = { minX: get(11), minY: -get(21) - fs / 2, maxX: get(11) + inkWidth(value, fs), maxY: -get(21) + fs / 2 };
  // DXF coordinates and cap heights are printed to four decimal places.
  expect(box.minX).toBeGreaterThanOrEqual(page.x - 0.01);
  expect(box.minY).toBeGreaterThanOrEqual(page.y - 0.01);
  expect(box.maxX).toBeLessThanOrEqual(page.x + page.w + 0.01);
  expect(box.maxY).toBeLessThanOrEqual(page.y + page.h + 0.01);
  for (const { prim } of scene.nodes) {
    if (prim.t === "text") expect(boxesMeet(box, textBox(prim, inkExtent(prim).w).box), prim.value).toBe(false);
  }
}

describe("DXF export", () => {
  it("labels the room stamp, even when the room name looks like an area", () => {
    const room = 'room at (0,0) size 4500x8000 label "36.0 m²"';
    const shell = "wall exterior thickness 200 { (0,0) (4500,0) (4500,8000) (0,8000) close }";
    const texts = (settings: string) =>
      dxfEntities(dxfOf(`plan "P" { ${settings}\n${shell}\n${room} }`))
        .filter((e) => e.type === "TEXT" && e.layer === "A-ANNO-TEXT")
        .flatMap((e) => e.body.filter(([code]) => code === 1).map(([, value]) => value));
    const area = "36.0 m\\U+00B2";
    expect(texts("")).toEqual([area, "33.5 m\\U+00B2", SHEET_WORDS.area_basis]);
    expect(texts("schedule rooms net")).toEqual([area, "33.5 m\\U+00B2 net", SHEET_WORDS.area_basis]);
  });

  it("keeps one translated note inside the sheet and clear of fitted labels, dimensions and tables", () => {
    const note = "W".repeat(40);
    const plans = ["terrace-row", "classroom-block"].map((name) =>
      readFileSync(join(__dirname, "..", "examples", name + ".arch"), "utf8"),
    );
    plans.push(
      'plan "Small" { wall partition thickness 200 { (0,0) (900,0) } room at (0,0) size 900x900 label "Bath" }',
      'plan "Pinned" { wall partition thickness 200 { (0,0) (900,0) } room at (0,0) size 900x900 label "Bath" at (140,955) }',
    );
    for (const src of plans) {
      const translated = src.replace(/(plan "[^"]+" \{)/, `$1\n sheet text { area_basis "${note}" }\n`);
      const c = compile(translated);
      expect(c.errors).toEqual([]);
      for (const { scene } of c.pages ?? [c]) checkAreaNote(scene!, toDxf(scene!), note);
    }
  });

  it("reserves a footer inside the declared CAD extents when authored labels fill both margins", () => {
    const scene = compile(
      'plan "P" { wall partition thickness 200 { (0,0) (900,0) } room at (0,0) size 900x900 label "Room" }',
    ).scene!;
    const prim = scene.nodes.find((n) => n.prim.t === "text")!.prim;
    if (prim.t !== "text") throw new Error("missing room label");
    const crowded: Scene = {
      ...scene,
      nodes: [
        ...scene.nodes,
        {
          layer: "labels",
          prim: { ...prim, value: "Pinned", size: 4 * scene.height },
          paint: {},
        },
      ],
    };
    const dxf = toDxf(crowded);
    const header = dxfSection(dxf, "HEADER");
    const corner = (key: string) => {
      const at = header.findIndex(([code, value]) => code === 9 && value === key);
      expect(at).toBeGreaterThan(0);
      return { x: Number(header[at + 1]![1]), y: -Number(header[at + 2]![1]) };
    };
    const lower = corner("$EXTMIN"),
      upper = corner("$EXTMAX");
    checkAreaNote(crowded, dxf, SHEET_WORDS.area_basis, {
      x: lower.x,
      y: upper.y,
      w: upper.x - lower.x,
      h: lower.y - upper.y,
    });
  });

  it("a mixed sheet with explicit net stamps carries just one note", () => {
    const dxf = dxfOf(
      'plan "P" { schedule rooms net wall exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close } room at (0,0) size 4000x3000 room at (6000,0) size 900x900 }',
    );
    expect(dxf).toContain(" net\n");
    expect(dxf.split(SHEET_WORDS.area_basis)).toHaveLength(2);
    expect(dxfOf('plan "Empty" { }')).not.toContain(SHEET_WORDS.area_basis);
  });

  it("emits a well-formed ASCII DXF document", () => {
    const dxf = dxfOf(studio);
    expect(dxf.startsWith("0\nSECTION")).toBe(true);
    expect(dxf).toContain("HEADER");
    expect(dxf).toContain("$ACADVER");
    expect(dxf).toContain("ENTITIES");
    expect(dxf).toContain("ENDSEC");
    expect(dxf.trimEnd().endsWith("EOF")).toBe(true);
  });

  it("renders walls/rooms as LINEs, doors as ARCs, and labels as TEXT", () => {
    const dxf = dxfOf(studio);
    expect(dxf).toContain("\nLINE\n");
    expect(dxf).toContain("\nARC\n"); // door swing arcs
    expect(dxf).toContain("\nTEXT\n");
    expect(dxf).toContain("Bedroom"); // room label text
    expect(dxf).toContain("\nA-WALL-EXTR\n"); // AIA exterior wall layer
    expect(dxf).toContain("\nA-WALL-INTR\n"); // AIA interior wall layer
    expect(dxf).toContain("A-FLOR"); // AIA floor (room) layer
  });

  it("is deterministic (pure, byte-identical across calls)", () => {
    expect(dxfOf(studio)).toBe(dxfOf(studio));
  });

  it("flips Y so the plan is right-side-up in CAD (negated coordinates present)", () => {
    // studio has geometry at positive y; flipped DXF must contain negative y values.
    const dxf = dxfOf(studio);
    expect(/\n20\n-\d/.test(dxf)).toBe(true);
  });

  it("emits one door ARC per door", () => {
    const src = [
      'plan "D" {',
      "  wall exterior thickness 200 { (0,0) (4000,0) }",
      "  door id=d at (2000,0) width 900 wall exterior hinge left swing in",
      "}",
    ].join("\n");
    const dxf = dxfOf(src);
    expect((dxf.match(/\nARC\n/g) ?? []).length).toBe(1);
  });

  it("does not throw on an empty plan", () => {
    expect(() => dxfOf('plan "Empty" { }')).not.toThrow();
  });

  it("emits a real HATCH entity for wall poché (pattern name, scale, angle, boundary)", () => {
    const dxf = dxfOf(`plan "H" { wall w thickness 400 material brick scale 2 angle 30 { (0,0) (4000,0) } }`);
    // Version must support HATCH (post-R12).
    expect(dxf).toContain("AC1015");
    expect(dxf).toContain("\nHATCH\n");
    expect(dxf).toContain("AcDbHatch");
    expect(dxf).toContain("\nANSI32\n"); // predefined pattern name (group 2)
    // Pattern scale (41): the SVG tile's repeat (the drawing's hatch module x the brick's period x
    // the DSL `scale 2`) over ANSI32's own 9.525 mm, so the CAD hatch repeats where the SVG does.
    const { plan } = parse(`plan "H" { wall w thickness 400 material brick scale 2 angle 30 { (0,0) (4000,0) } }`);
    const gap = toScene(resolve(plan!).ir).sizes.hatchGap;
    expect(dxf).toContain(`\n41\n${fmt4(dxfPatternScale({ material: "brick", scale: 2 }, gap))}\n`);
    // Angle (52): the SVG's `rotate(30)` turns clockwise on screen, -30° in the file's y-up axes.
    expect(/\n52\n330\n/.test(dxf)).toBe(true);
    // And the definition lines (78): ANSI32's two, so a reader with no pattern library draws it.
    expect(/\n78\n2\n53\n/.test(dxf)).toBe(true);
    // A polyline boundary path (92=2) with vertices (93).
    expect(/\n92\n2\n/.test(dxf)).toBe(true);
    expect(/\n93\n\d/.test(dxf)).toBe(true);
  });

  it("emits one HATCH per wall hatch group", () => {
    const dxf = dxfOf(`plan "H" {
      wall a thickness 400 material brick { (0,0) (4000,0) }
      wall b thickness 400 material concrete { (0,2000) (4000,2000) }
    }`);
    expect((dxf.match(/\nHATCH\n/g) ?? []).length).toBe(2);
  });

  it("re-derives no element geometry (door swing math lives only in the element)", () => {
    // The backend is a pure Scene serializer: it must not recompute door swing,
    // hinges, leaves, panes, or arc trig — those come from the element primitives.
    for (const forbidden of [/\bhinge\b/, /\bswing\b/, /\bleaf/i, /jamb/i, /atan2/, /Math\.PI/]) {
      expect(dxfSource).not.toMatch(forbidden);
    }
    expect(dxfSource).not.toContain("emitDoor");
    expect(dxfSource).not.toContain("emitWindow");
    expect(dxfSource).not.toContain("emitDim");
  });

  it("a door's swing arc shares the element code path (same arc as SVG)", () => {
    const src = [
      'plan "D" {',
      "  wall exterior thickness 200 { (0,0) (4000,0) }",
      "  door id=d at (2000,0) width 900 wall exterior hinge left swing in",
      "}",
    ].join("\n");
    const { plan } = parse(src);
    const scene = toScene(resolve(plan!).ir);
    const arcs = scene.nodes.filter((n) => n.prim.t === "arc");
    expect(arcs).toHaveLength(1); // one arc primitive, consumed identically by SVG + DXF
  });
});

/*
 * AIA CAD layer naming — the mapping a CAD consumer keys its imports to.
 *
 * Two sources of truth, and these tests hold them closed against each other rather
 * than restating either: `aiaLayer()`/`RENDER_PASSES` (`src/scene.ts`) decide which
 * layer a pass lands on, and the DXF LAYER table (`AIA_LAYERS`, `src/export/dxf.ts`)
 * decides which layers exist. Nothing below retypes the table — the declared set is
 * read back out of real output, and the pass→name map is a reviewed snapshot
 * *generated* from `aiaLayer` (see the note on that test before you `-u` it).
 */

/** Layer names the TABLES→LAYER table declares, in table order, less the format's own `0`. */
const declaredLayers = (dxf: string): string[] => dxfDeclaredLayers(dxf);

/** Layer names entities actually reference (group code 8, inside ENTITIES). */
function entityLayers(dxf: string): Set<string> {
  const out = new Set<string>();
  for (const [c, v] of dxfSection(dxf, "ENTITIES")) if (c === 8) out.add(v);
  return out;
}

/**
 * One plan that puts a node on **every** `RenderPass` and exercises every per-node
 * `layerName` override. The first test below is its own guard: if a grammar change makes
 * this stop covering a pass, the layer assertions fail loudly instead of silently
 * narrowing.
 *
 * ## Why it now carries a roof, a void, ground and a fence
 *
 * Because a closure test is only as strong as its fixture, and this one proved it. The
 * assertions below have said "declares every layer an entity actually references" for
 * a long time — and `A-ROOF` still shipped without a row in `AIA_LAYERS`, so
 * `examples/bungalow.arch` exported a DXF referencing an undeclared layer for two
 * releases while this suite stayed green. Nothing was wrong with the assertion; the
 * fixture simply had no `roof` in it, so there was no entity to catch.
 *
 * The rule that follows, and the reason this comment exists: **an element that sets a
 * `layerName` must appear HERE, in this plan, on the same commit that introduces it.**
 * The pass-coverage guard cannot notice — `roof` rides `annotations`, which was already
 * covered — so nothing else will.
 */
const allPasses = `plan "Layers" {
  paper A3
  axes { x at 0, 4000, 8000 y at 0, 6000 }
  site {
    street south
    boundary (-4000,-4000) (14000,-4000) (14000,11000) (-4000,11000)
  }
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
  wall part thickness 100 { (4000,0) (4000,6000) }
  room id=r1 at (0,0) size 4000x6000 label "Hall"
  room id=r2 at (4000,0) size 4000x6000 label "Office"
  door at (2000,0) width 900 wall exterior
  opening at (4000,3000) width 800 wall part
  window at (6000,0) width 1200 wall exterior
  column at (500,500) size 300x300
  furniture desk at (1000,1000) size 600x600 label "Desk"
  stair id=s at (6500,4000) size 1200x2400 dir up
  elevator id=e at (500,4000) size 1600x1600
  roof overhang 600 wall shell
  void id=well at (2000,2000) size 1000x1000
  outdoor lawn at (-3000,-3000) size 5000x5000
  outdoor paving at (9000,0) size 3000x3000
  outdoor balcony at (0,6000) size 3000x1500
  fence post { (-4000,-4000) (14000,-4000) }
  route id=walk ped (-3500,-3500) (-3500,500) label "Path"
  route id=drive veh (13500,-3500) (13500,4000)
  route id=lane fire (-3500,10500) (13500,10500)
  route id=trench service (9000,7000) (13000,7000)
  show route ped
  show route veh
  show route fire
  show route service
  dims auto
  schedule rooms
  legend
}`;

describe("AIA CAD layers", () => {
  const scene = compile(allPasses, { noCache: true }).scene!;
  const dxf = toDxf(scene);

  it("the fixture compiles clean and covers every RenderPass", () => {
    expect(compile(allPasses, { noCache: true }).errors).toEqual([]);
    const covered = new Set(scene.nodes.map((n) => n.layer));
    expect(RENDER_PASSES.filter((p) => !covered.has(p))).toEqual([]);
  });

  it("pins the RenderPass → AIA layer map (generated from aiaLayer; re-bless, never -u)", () => {
    // Derived from the source of truth, not retyped: a rename on either side shows up
    // here as a reviewable diff. Update it only when the mapping change is the intent.
    expect(Object.fromEntries(RENDER_PASSES.map((p) => [p, aiaLayer(p)]))).toMatchInlineSnapshot(`
      {
        "annotations": "A-ANNO",
        "axes": "A-GRID",
        "dims": "A-ANNO-DIMS",
        "doors": "A-DOOR",
        "floor": "A-FLOR",
        "furniture": "A-FURN",
        "labels": "A-ANNO-TEXT",
        "openings": "A-DOOR",
        "wallFace": "A-WALL",
        "wallFill": "A-WALL",
        "windows": "A-GLAZ",
      }
    `);
  });

  it("declares every pass's AIA layer in the LAYER table (the wall passes as their two class layers)", () => {
    // The wall passes' default `A-WALL` is what the SVG's layer groups use; the DXF files
    // a compiled plan's wall nodes on `A-WALL-EXTR`/`A-WALL-INTR` instead (see the
    // "DXF units and wall layers" suite), so it is those two a CAD user must find.
    const declared = declaredLayers(dxf);
    for (const pass of RENDER_PASSES) {
      if (pass === "wallFill" || pass === "wallFace") continue;
      expect(declared).toContain(aiaLayer(pass));
    }
    expect(declared).toContain("A-WALL-EXTR");
    expect(declared).toContain("A-WALL-INTR");
    expect(declared).not.toContain("A-WALL");
  });

  it("declares every layer an entity actually references", () => {
    // The gap this closed: `stair`/`elevator` draw on the A-FLOR-* shaft sublayers via
    // `layerName`, and the LAYER table used to declare only the pass defaults.
    const declared = new Set(declaredLayers(dxf));
    expect([...entityLayers(dxf)].filter((l) => !declared.has(l))).toEqual([]);
  });

  it("declares no dead layer — every name is one a node can land on", () => {
    // A wall class layer is reachable when an entity of this fixture lands on it — the
    // fixture has an `exterior` shell and a `part` partition, so both must.
    const reachable = new Set<string>([
      ...RENDER_PASSES.map(aiaLayer),
      ...scene.nodes.map(layerOf),
      ...entityLayers(dxf),
    ]);
    expect(entityLayers(dxf)).toContain("A-WALL-EXTR");
    expect(entityLayers(dxf)).toContain("A-WALL-INTR");
    expect(declaredLayers(dxf).filter((l) => !reachable.has(l))).toEqual([]);
  });

  it("names every layer in the NCS form: a discipline letter + a 4-char major group [+ a 4-char minor]", () => {
    // The discipline prefix was hardcoded `A-` while architectural was the only one. The
    // ground layers use the other two standard disciplines and earn them: `L-` is
    // LANDSCAPE (a lawn, a planting bed, hard landscape) and `C-` is CIVIL (the property
    // line). A CAD user freezes by discipline, so forcing a lawn onto an `A-` layer to
    // satisfy a regex would have hidden it behind the wrong switch — the rule is widened
    // to the three disciplines this tree uses, not to "any letter".
    const names = [...new Set([...declaredLayers(dxf), ...RENDER_PASSES.map(aiaLayer)])];
    expect(names.filter((n) => !/^[ACL]-[A-Z]{4}(-[A-Z]{4})?$/.test(n))).toEqual([]);
  });

  it("declares each layer exactly once", () => {
    const declared = declaredLayers(dxf);
    expect(declared).toEqual([...new Set(declared)]);
  });

  it("declares the format's own layer `0` first, once, and draws nothing on it", () => {
    const rows = dxfTableRows(dxf, "LAYER");
    expect(rows.map((r) => groupOf(r, 2)).filter((n) => n === DXF_LAYER_ZERO)).toHaveLength(1);
    expect(groupOf(rows[0]!, 2)).toBe(DXF_LAYER_ZERO);
    expect(groupOf(rows[0]!, 370)).toBe("-3"); // the format's "default" lineweight
    expect(entityLayers(dxf)).not.toContain(DXF_LAYER_ZERO);
  });

  it("puts the reserved blocks on layer `0`, as AutoCAD writes them, and no block of its own there", () => {
    const blocks = dxfRecords(dxfSection(dxf, "BLOCKS"));
    const begins = blocks.filter((r) => r.type === "BLOCK");
    expect(begins.slice(0, 2).map((r) => groupOf(r, 2))).toEqual(["*Model_Space", "*Paper_Space"]);
    // Each reserved BLOCK and the ENDBLK after it, on layer 0; every other block on a layer of ours.
    let reserved = false;
    for (const r of blocks) {
      if (r.type === "BLOCK") reserved = ["*Model_Space", "*Paper_Space"].includes(groupOf(r, 2)!);
      if (r.type !== "BLOCK" && r.type !== "ENDBLK") continue;
      if (reserved) expect(groupOf(r, 8), `${r.type} ${groupOf(r, 2) ?? ""}`).toBe(DXF_LAYER_ZERO);
      else expect(groupOf(r, 8)).not.toBe(DXF_LAYER_ZERO);
    }
  });
});

/*
 * DXF units and wall layers.
 *
 * Units: the HEADER says millimetres (`$INSUNITS` 4) and metric (`$MEASUREMENT` 1), so a CAD
 * program inserts the plan at true size instead of "unitless".
 *
 * Walls: a compiled plan's wall nodes are RE-FILED, never redrawn — an `exterior` wall's
 * share of the joined outline and poché goes on `A-WALL-EXTR`, every other wall's on
 * `A-WALL-INTR`. The oracle for "never redrawn" is the plain export of the same Scene
 * without its `walls` (a hand-built Scene), which writes every wall node as itself on
 * `A-WALL`: the two must carry the same non-wall entities, the same face length, the same
 * hatched area, and every split face line must lie on a plain one.
 */

/** One entity: its type, its layer (group 8) and its remaining group pairs, less the handle and
 *  owner that say where it sits in the file (`test/helpers/dxf.ts`). */
type Ent = DxfEntity;

/** The HEADER section's `$VAR` → `[code, value]` pairs. */
function headerVars(dxf: string): Map<string, [number, string]> {
  const p = dxfSection(dxf, "HEADER");
  const out = new Map<string, [number, string]>();
  for (let i = 0; i + 1 < p.length; i++) {
    if (p[i]![0] === 9) out.set(p[i]![1], p[i + 1]!);
  }
  return out;
}

const groupNum = (e: Ent, code: number): number => Number(e.body.find(([c]) => c === code)![1]);
const isWallEnt = (e: Ent): boolean => e.layer.startsWith("A-WALL");
const faceLength = (es: readonly Ent[]): number =>
  es.reduce((s, e) => {
    if (e.type === "LINE") {
      return s + Math.hypot(groupNum(e, 11) - groupNum(e, 10), groupNum(e, 21) - groupNum(e, 20));
    }
    if (e.type === "ARC") {
      const sweep = (((groupNum(e, 51) - groupNum(e, 50)) % 360) + 360) % 360;
      return s + (groupNum(e, 40) * sweep * Math.PI) / 180;
    }
    return s;
  }, 0);

/**
 * Hatched area: per HATCH, the ABSOLUTE value of its boundaries' signed sum (the 10/20
 * vertices after each 93 count; holes run the other way and cancel inside one HATCH), summed
 * over the HATCHes. Absolute per entity, so an overlap between two HATCHes can never be
 * cancelled by a gap elsewhere.
 */
const hatchArea = (es: readonly Ent[]): number => {
  let total = 0;
  for (const e of es.filter((x) => x.type === "HATCH")) {
    let own = 0;
    let pts: [number, number][] = [];
    let left = 0;
    for (let i = 0; i < e.body.length; i++) {
      const [c, v] = e.body[i]!;
      if (c === 93) left = Number(v);
      else if (c === 10 && left > 0) {
        pts.push([Number(v), Number(e.body[i + 1]![1])]);
        if (--left === 0) {
          let a = 0;
          for (let k = 0; k < pts.length; k++) {
            const [x1, y1] = pts[k]!;
            const [x2, y2] = pts[(k + 1) % pts.length]!;
            a += x1 * y2 - x2 * y1;
          }
          own += a / 2;
          pts = [];
        }
      }
    }
    total += Math.abs(own);
  }
  return total;
};

type AnyScene = NonNullable<ReturnType<typeof compile>["scene"]>;

/** A World over `examples/`, so the two plans that `import` are covered, not skipped. */
const examplesWorld: World = {
  read: (p) => {
    try {
      return readFileSync(join(__dirname, "..", "examples", p), "utf8");
    } catch {
      return null;
    }
  },
  now: () => new Date(0),
};

/** Every page's Scene of a compiled example (one for a single-storey plan). */
function scenesOf(src: string): AnyScene[] {
  const r = compile(src, { noCache: true, world: examplesWorld });
  expect(r.errors).toEqual([]);
  return r.pages ? r.pages.map((p) => p.scene) : [r.scene!];
}

/**
 * The same Scene as a hand-built one would be: no `walls`, so every node exports as itself. Its
 * `parts` are kept: they are non-enumerable, a spread leaves them behind, and this file compares
 * walls, so the doors and furniture stay blocks on both sides.
 */
function plain(scene: AnyScene): AnyScene {
  const { walls: _walls, ...rest } = scene;
  return Object.defineProperty(rest, "parts", { value: scene.parts });
}

const EXAMPLES = exampleNames().sort();
const exampleSrc = (f: string): string => readFileSync(join(__dirname, "..", "examples", f), "utf8");

/**
 * The red-team repros of the two tie defects (the joinery breaks a thickness tie by the
 * wall's list index): `[name, first statement, second statement]`, as reported.
 *  - "C": an envelope and a same-material 200 mm wall whose category sorts before
 *    `exterior` — the envelope must keep the junction squares and its whole outer face.
 *  - "Tie": a brick partition stated before a concrete envelope, both 200 mm — the DXF fell
 *    back to A-WALL because it re-joined in a different order from the drawing.
 *  - "S": the same material at a different hatch SCALE is a different hatch, so the tie is
 *    the drawing's (statement order), not exterior-first — pinned so the docs stay exact.
 */
const TIE_REPROS: ReadonlyArray<readonly [string, string, string]> = [
  [
    "C",
    "wall id=shell exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }",
    "wall id=part core thickness 200 { (2500,0) (2500,4000) }",
  ],
  [
    "Tie",
    "wall id=part interior thickness 200 material brick { (2500,0) (2500,4000) }",
    "wall id=shell exterior thickness 200 material concrete { (0,0) (5000,0) (5000,4000) (0,4000) close }",
  ],
  [
    "S",
    "wall id=part interior thickness 200 material concrete scale 2 { (2500,0) (2500,4000) }",
    "wall id=shell exterior thickness 200 material concrete { (0,0) (5000,0) (5000,4000) (0,4000) close }",
  ],
];
const tieSource = (name: string, a: string, b: string): string => `plan "${name}" { units mm\n  ${a}\n  ${b} }`;

describe("DXF units and wall layers", () => {
  it("declares millimetres and metric in the HEADER, for the AC1015 the header declares", () => {
    for (const src of [studio, 'plan "Empty" { }']) {
      const vars = headerVars(dxfOf(src));
      expect(vars.get("$ACADVER")).toEqual([1, "AC1015"]);
      expect(vars.get("$INSUNITS")).toEqual([70, "4"]);
      expect(vars.get("$MEASUREMENT")).toEqual([70, "1"]);
      // Lineweights on screen, not only in a plot: on a plan with no dimension too.
      expect(vars.get("$LWDISPLAY")).toEqual([290, "1"]);
    }
  });

  it("files an `exterior` wall on A-WALL-EXTR and every other category on A-WALL-INTR", () => {
    const layersOf = (src: string) => [
      ...new Set(
        dxfEntities(dxfOf(src))
          .filter(isWallEnt)
          .map((e) => e.layer),
      ),
    ];
    const ring = "{ (0,0) (4000,0) (4000,3000) (0,3000) close }";
    expect(layersOf(`plan "E" { wall id=shell exterior thickness 200 ${ring} }`)).toEqual(["A-WALL-EXTR"]);
    expect(layersOf(`plan "P" { wall partition thickness 100 ${ring} }`)).toEqual(["A-WALL-INTR"]);
    // Any category the core does not read as `exterior` is interior — the rule the roof
    // ring, the door access graph and `dims auto` already use.
    expect(layersOf(`plan "O" { wall outer thickness 200 ${ring} }`)).toEqual(["A-WALL-INTR"]);
  });

  it("puts examples/studio.arch's walls on both layers, and nothing on A-WALL", () => {
    const walls = dxfEntities(dxfOf(studio)).filter(isWallEnt);
    expect(walls.filter((e) => e.layer === "A-WALL-EXTR").length).toBeGreaterThanOrEqual(1);
    expect(walls.filter((e) => e.layer === "A-WALL-INTR").length).toBeGreaterThanOrEqual(1);
    expect(walls.filter((e) => e.layer === "A-WALL-EXTR" && e.type === "HATCH")).toHaveLength(1);
    expect(walls.filter((e) => e.layer === "A-WALL-INTR" && e.type === "HATCH")).toHaveLength(1);
    expect(walls.filter((e) => e.layer === "A-WALL")).toEqual([]);
  });

  it("still exports a wall-less plan and a single-room plan", () => {
    const ring = "wall exterior thickness 200 { (0,0) (3000,0) (3000,3000) (0,3000) close }";
    for (const src of [
      'plan "Empty" { }',
      'plan "Room" { room at (0,0) size 3000x3000 label "Hall" }',
      `plan "One" { ${ring} room at (0,0) size 3000x3000 }`,
    ]) {
      const dxf = dxfOf(src);
      expect(dxf.trimEnd().endsWith("EOF")).toBe(true);
      const declared = declaredLayers(dxf);
      expect(declared).toContain("A-WALL-EXTR");
      expect(declared).toContain("A-WALL-INTR");
      expect(declared).not.toContain("A-WALL");
      expect(dxfEntities(dxf).filter((e) => e.layer === "A-WALL")).toEqual([]);
    }
    // The ring is all exterior: its 8 face LINEs and 1 HATCH, and an empty interior layer.
    const one = dxfEntities(dxfOf(`plan "One" { ${ring} }`));
    expect(one.filter((e) => e.layer === "A-WALL-EXTR").map((e) => e.type)).toEqual([
      "HATCH",
      ...Array<string>(8).fill("LINE"),
    ]);
    expect(one.filter((e) => e.layer === "A-WALL-INTR")).toEqual([]);
  });

  it("a Scene without `walls` (hand-built) exports its wall nodes as before, on A-WALL, declared once", () => {
    const scene = toScene(resolve(parse(studio).plan!).ir);
    expect(scene.walls?.length).toBeGreaterThan(0);
    const dxf = toDxf(plain(scene));
    expect(declaredLayers(dxf).filter((l) => l === "A-WALL")).toHaveLength(1);
    const walls = dxfEntities(dxf).filter(isWallEnt);
    expect(walls.length).toBeGreaterThan(0);
    expect(walls.every((e) => e.layer === "A-WALL")).toBe(true);
  });

  it("`Scene.walls` is lazy but writable: reassigning or clearing it works, and the export follows", () => {
    const scene = toScene(resolve(parse(studio).plan!).ir);
    const walls = scene.walls!;
    expect(walls.length).toBeGreaterThan(0);
    // Clearing it is the documented way to get the unsplit, hand-built export.
    expect(() => {
      scene.walls = undefined;
    }).not.toThrow();
    expect(scene.walls).toBeUndefined();
    expect(
      dxfEntities(toDxf(scene))
        .filter(isWallEnt)
        .every((e) => e.layer === "A-WALL"),
    ).toBe(true);
    // Putting the same list back restores the split, byte for byte.
    scene.walls = walls;
    expect(scene.walls).toBe(walls);
    expect(toDxf(scene)).toBe(dxfOf(studio));
    // And it stays an ordinary data property for every reader that copies a Scene.
    expect(Object.keys(scene)).toContain("walls");
    expect(JSON.parse(JSON.stringify(scene)).walls).toHaveLength(walls.length);
  });

  it("re-files only the nodes the walls drew: a wall-pass node added by hand stays itself, on A-WALL", () => {
    const scene = toScene(resolve(parse(studio).plan!).ir);
    const before = dxfEntities(toDxf(scene)).filter(isWallEnt);
    scene.nodes.push({
      layer: "wallFace",
      prim: { t: "line", a: { x: 0, y: 0 }, b: { x: 1000, y: 0 } },
      paint: { stroke: scene.theme.wallStroke, width: scene.sizes.wallStroke },
    });
    const dxf = toDxf(scene);
    const after = dxfEntities(dxf).filter(isWallEnt);
    expect(after.slice(0, before.length)).toEqual(before); // the drawn walls are still split
    expect(after.slice(before.length).map((e) => [e.type, e.layer])).toEqual([["LINE", "A-WALL"]]);
    expect(declaredLayers(dxf).filter((l) => l === "A-WALL")).toHaveLength(1);
  });

  it("C: in either statement order, the envelope's outer face and its whole poche are on A-WALL-EXTR", () => {
    const [name, a, b] = TIE_REPROS[0]!;
    for (const src of [tieSource(name, a, b), tieSource(name, b, a)]) {
      const walls = dxfEntities(dxfOf(src)).filter(isWallEnt);
      // DXF flips Y: the outer face lines are x = -100 / 5100 and y = 100 / -4100.
      const onOuter = (e: Ent): boolean =>
        ([10, 11] as const).every((c) => groupNum(e, c) === -100) ||
        ([10, 11] as const).every((c) => groupNum(e, c) === 5100) ||
        ([20, 21] as const).every((c) => groupNum(e, c) === 100) ||
        ([20, 21] as const).every((c) => groupNum(e, c) === -4100);
      const outer = walls.filter((e) => e.type === "LINE" && onOuter(e));
      expect(outer.length).toBeGreaterThanOrEqual(4);
      expect(outer.filter((e) => e.layer !== "A-WALL-EXTR")).toEqual([]);
      // The ring band (5200x4200 - 4800x3800) is EXTR, the 200 x 3800 between faces INTR.
      expect(hatchArea(walls.filter((e) => e.layer === "A-WALL-EXTR"))).toBeCloseTo(5200 * 4200 - 4800 * 3800, 3);
      expect(hatchArea(walls.filter((e) => e.layer === "A-WALL-INTR"))).toBeCloseTo(200 * 3800, 3);
    }
  });

  it("Tie: both statement orders split; they differ only by the junction squares the DRAWING gives differently", () => {
    const [name, a, b] = TIE_REPROS[1]!;
    const asReported = compile(tieSource(name, a, b), { noCache: true }).scene!;
    const swapped = compile(tieSource(name, b, a), { noCache: true }).scene!;
    const hatchesOf = (scene: AnyScene): { extr: number; intr: number } => {
      const dxf = toDxf(scene);
      expect(declaredLayers(dxf)).not.toContain("A-WALL");
      const walls = dxfEntities(dxf).filter(isWallEnt);
      expect(walls.filter((e) => e.layer === "A-WALL")).toEqual([]);
      return {
        extr: hatchArea(walls.filter((e) => e.layer === "A-WALL-EXTR")),
        intr: hatchArea(walls.filter((e) => e.layer === "A-WALL-INTR")),
      };
    };
    // Not byte-identical, and rightly: across MATERIALS the drawing itself breaks a thickness
    // tie by statement order (the earlier wall's hatch fills the two 200 x 200 junction
    // squares), and the DXF files exactly what is drawn. The scene's own fills show it:
    const drawnArea = (scene: AnyScene, material: string): number => {
      const node = scene.nodes.find(
        (n) => n.layer === "wallFill" && n.prim.t === "hatch" && n.prim.material === material,
      );
      if (node?.prim.t !== "hatch") throw new Error(`no ${material} fill`);
      return Math.abs(
        node.prim.region.reduce((acc, loop) => {
          let x = 0;
          for (let i = 0; i < loop.length; i++) {
            const p = loop[i]!;
            const q = loop[(i + 1) % loop.length]!;
            x += p.x * q.y - q.x * p.y;
          }
          return acc + x / 2;
        }, 0),
      );
    };
    const squares = 2 * 200 * 200;
    expect(drawnArea(asReported, "brick") - drawnArea(swapped, "brick")).toBeCloseTo(squares, 3);
    const r = hatchesOf(asReported);
    const s = hatchesOf(swapped);
    expect(r.intr - s.intr).toBeCloseTo(squares, 3);
    expect(s.extr - r.extr).toBeCloseTo(squares, 3);
    expect(r.extr + r.intr).toBeCloseTo(s.extr + s.intr, 3);
  });

  it("S: exterior-first is a SAME-HATCH rule — a different scale is a different hatch, so the drawing's order decides", () => {
    const [name, a, b] = TIE_REPROS[2]!;
    // DXF flips Y: the envelope's bottom outer face is y = 100.
    const bottomFace = (src: string): Ent[] =>
      dxfEntities(dxfOf(src)).filter(
        (e) => e.type === "LINE" && isWallEnt(e) && groupNum(e, 20) === 100 && groupNum(e, 21) === 100,
      );
    // As reported (the scale-2 partition stated first): the drawing gives the junction
    // squares to the partition's hatch, so the two 200 mm pieces of the envelope's outer face
    // in front of it are the partition's, on A-WALL-INTR, as the drawn hatch shows them.
    const reported = bottomFace(tieSource(name, a, b));
    const piece = (e: Ent): boolean => [2400, 2600].includes(groupNum(e, 10)) && [2400, 2600].includes(groupNum(e, 11));
    expect(reported.filter(piece).map((e) => e.layer)).toEqual(["A-WALL-INTR"]);
    // Swapped (envelope first): the envelope owns the squares and its whole bottom face.
    const swapped = bottomFace(tieSource(name, b, a));
    expect(swapped.length).toBeGreaterThan(0);
    expect(swapped.filter((e) => e.layer !== "A-WALL-EXTR")).toEqual([]);
  });

  it("a one-class plan's entities are the plain export's, byte for byte, with only the layer renamed", () => {
    const src = `plan "E" {
      wall id=a exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
      wall exterior thickness 200 { (3000,0) (3000,4000) }
      door at (1500,0) width 900 wall a
    }`;
    const scene = compile(src, { noCache: true }).scene!;
    // Byte for byte, handles included: the plain export declares `A-WALL` besides, and the layer
    // rows take the file's last handles, so a layer more renumbers no entity.
    const entities = (d: string): string => d.slice(d.indexOf("\nENTITIES\n"));
    expect(entities(toDxf(scene))).toBe(
      entities(toDxf(plain(scene))).replaceAll("\n8\nA-WALL\n", "\n8\nA-WALL-EXTR\n"),
    );
  });

  // The partition oracle, over every storey of every shipped example and the two tie repros
  // in both statement orders. It FAILS if any wall node falls back to A-WALL (the re-join did
  // not reproduce it), so a fallback is loud, never silent.
  const CASES: Array<[string, string]> = [
    ...EXAMPLES.map((f): [string, string] => [f, exampleSrc(f)]),
    ...TIE_REPROS.flatMap(
      ([name, a, b]): Array<[string, string]> => [
        [`${name} (as reported)`, tieSource(name, a, b)],
        [`${name} (statements swapped)`, tieSource(name, b, a)],
      ],
    ),
  ];
  for (const [f, src] of CASES) {
    it(`${f}: the wall split re-files the drawn walls and adds nothing`, () => {
      for (const scene of scenesOf(src)) {
        const split = dxfEntities(toDxf(scene));
        const base = dxfEntities(toDxf(plain(scene)));
        // Every wall entity is on exactly one of the wall layers: the two class layers, or a
        // remodel's status layer (`examples/remodel.arch`, B3b).
        for (const e of split.filter(isWallEnt)) {
          expect(["A-WALL-EXTR", "A-WALL-INTR", "A-WALL-NEWW", "A-WALL-DEMO"]).toContain(e.layer);
        }
        // Everything that is not a wall is untouched, in order.
        expect(split.filter((e) => !isWallEnt(e))).toEqual(base.filter((e) => !isWallEnt(e)));
        const sw = split.filter(isWallEnt);
        const bw = base.filter(isWallEnt);
        // The same face length and the same hatched area: a partition of the drawing. The
        // area is equal up to two honest approximations, hence a relative bound: each boundary
        // vertex is printed at 4 dp, and a HATCH boundary is a POLYGON, so a curved wall's arc
        // cut where the class changes is tessellated as two pieces rather than one. Measured
        // worst case: aquarium, 1.1e-6 of its hatched area; pinned at 2e-6. The exact tiling
        // (no overlap, no gap, arcs exact) is `test/joinery-split.test.ts`. The face entities
        // carry the arcs exactly, so their length is held tight.
        expect(faceLength(sw)).toBeCloseTo(faceLength(bw), 6);
        const area = hatchArea(bw);
        expect(Math.abs(hatchArea(sw) - area)).toBeLessThanOrEqual(area * 2e-6);
        // And every split face LINE lies on a drawn one — it can only be a piece of it.
        const seg = (e: Ent): [number, number, number, number] => [
          groupNum(e, 10),
          groupNum(e, 20),
          groupNum(e, 11),
          groupNum(e, 21),
        ];
        const on = (px: number, py: number, [ax, ay, bx, by]: [number, number, number, number]): boolean => {
          const dx = bx - ax;
          const dy = by - ay;
          const len = Math.hypot(dx, dy);
          const t = ((px - ax) * dx + (py - ay) * dy) / (len * len);
          return Math.abs((px - ax) * dy - (py - ay) * dx) / len < 1e-3 && t > -1e-9 && t < 1 + 1e-9;
        };
        const drawn = bw.filter((e) => e.type === "LINE").map(seg);
        for (const e of sw.filter((x) => x.type === "LINE")) {
          const [ax, ay, bx, by] = seg(e);
          expect(drawn.some((d) => on(ax, ay, d) && on(bx, by, d))).toBe(true);
        }
      }
    });
  }
});

describe("DXF text placement and encoding", () => {
  const src = `plan "Casa" {
  wall exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
  room id=r_bath at (0,0) size 4000x3000 label "Baño principal"
}`;

  /** Every TEXT entity as a group-code → value map. */
  function texts(dxf: string): Map<string, string>[] {
    const lines = dxf.split("\n");
    const out: Map<string, string>[] = [];
    for (let i = 0; i < lines.length - 1; i += 2) {
      if (lines[i] === "0" && lines[i + 1] === "TEXT") {
        const m = new Map<string, string>();
        for (let j = i + 2; j < lines.length - 1 && lines[j] !== "0"; j += 2) m.set(lines[j]!, lines[j + 1]!);
        out.push(m);
      }
    }
    return out;
  }

  it("is pure ASCII and escapes non-ASCII text as \\U+XXXX", () => {
    const dxf = dxfOf(src);
    expect([...dxf].every((c) => c.charCodeAt(0) < 0x80)).toBe(true);
    expect(dxf).toContain("Ba\\U+00F1o principal");
  });

  it("carries the Scene's justification: middle-centred on the alignment point", () => {
    const label = texts(dxfOf(src)).find((t) => t.get("1")?.startsWith("Ba"))!;
    expect(label.get("72")).toBe("1");
    expect(label.get("73")).toBe("2");
    expect(label.get("11")).toBe(label.get("10"));
    expect(label.get("21")).toBe(label.get("20"));
  });

  it("gives every TEXT a justification and an alignment point", () => {
    for (const t of texts(dxfOf(studio))) {
      expect(["0", "1", "2"]).toContain(t.get("72"));
      expect(t.get("73")).toBe("2");
      expect(t.has("11") && t.has("21")).toBe(true);
    }
  });

  it("declares the Standard text style on a TrueType sans, not the txt shape font", () => {
    const styles = dxfTableRows(dxfOf(studio), "STYLE");
    expect(styles.map((r) => groupOf(r, 2))).toEqual(["Standard"]);
    expect(groupOf(styles[0]!, 3)).toBe("arial.ttf");
  });

  it("writes a text's cap height, not its em size, as the DXF height", () => {
    const { scene } = compile(src, { noCache: true });
    const sizes = new Set<number>();
    // RM9.941: the words of the north arrow and the title block follow the same rule (was the nodes alone).
    for (const n of [...scene!.nodes, ...sheetMarks(scene!)]) if (n.prim.t === "text") sizes.add(n.prim.size);
    const heights = new Set(texts(toDxf(scene!)).map((t) => Number(t.get("40"))));
    for (const h of heights) expect([...sizes].some((s) => Math.abs(h - s * 0.716) < 0.001)).toBe(true);
  });

  it("keeps a dimension's text turned along its line", () => {
    const angles = texts(dxfOf(studio)).map((t) => t.get("50"));
    expect(angles.some((a) => a === "90" || a === "270")).toBe(true);
  });
});

/*
 * The file is a well-formed AutoCAD 2000 (AC1015) one: handles, owners, subclass markers, the
 * tables, blocks and objects the format requires (`dxfStructureProblems`, `test/helpers/dxf.ts`).
 * Over every storey of every shipped plan, as written and with no blocks, and an axonometric view.
 * There is no DXF golden: the law reads each file alone.
 */
describe("DXF: a well-formed AutoCAD 2000 file", () => {
  const showcaseDir = join(__dirname, "..", "examples", "showcase");
  const showcaseWorld: World = {
    read: (p) => {
      try {
        return readFileSync(join(showcaseDir, p), "utf8");
      } catch {
        return null;
      }
    },
    now: () => new Date(0),
  };
  const PLANS: Array<[string, string, World]> = [
    ...EXAMPLES.map((f): [string, string, World] => [f, exampleSrc(f), examplesWorld]),
    ...readdirSync(showcaseDir)
      .filter((f) => f.endsWith(".arch"))
      .sort()
      .map((f): [string, string, World] => [
        `showcase/${f}`,
        readFileSync(join(showcaseDir, f), "utf8"),
        showcaseWorld,
      ]),
    ["the every-layer fixture", allPasses, examplesWorld],
    ["an empty plan", 'plan "Empty" { }', examplesWorld],
  ];

  /** `dxf` with the `nth` (from 0) `code` of the first `type` record pointed at `handle`, line by line. */
  function repoint(dxf: string, type: string, code: number, handle: string, nth = 0): string {
    let left = nth;
    const lines = dxf.split("\n");
    const at = lines.findIndex((v, i) => i % 2 === 1 && v === type && lines[i - 1] === "0");
    for (let i = at + 1; i + 1 < lines.length && lines[i] !== "0"; i += 2) {
      if (lines[i] === String(code) && left-- === 0) {
        lines[i + 1] = handle;
        return lines.join("\n");
      }
    }
    throw new Error(`no ${type} with a ${code}`);
  }

  /** The handle of the first record of `type` (a TABLE by its name), read from the file. */
  function handleOf(dxf: string, type: string, name?: string): string {
    const recs = dxfRecords(dxfPairs(dxf));
    const r = recs.find((x) => x.type === type && (name === undefined || groupOf(x, 2) === name))!;
    return groupOf(r, 5)!;
  }

  it("the checker fails on a pointer to an object of the wrong type", () => {
    const dxf = dxfOf(studio);
    expect(dxfStructureProblems(dxf)).toEqual([]);
    const layerTable = handleOf(dxf, "TABLE", "LAYER");
    const plants: Array<[string, string, string]> = [
      ["an entity owned by a table", repoint(dxf, "LINE", 330, layerTable), "LINE 330: points at"],
      ["a block record's layout a table", repoint(dxf, "BLOCK_RECORD", 340, layerTable), "BLOCK_RECORD 340: points at"],
      ["a layer's plot style a table", repoint(dxf, "LAYER", 390, layerTable), "LAYER 390: points at"],
      [
        "a row owned by a block record",
        repoint(dxf, "LTYPE", 330, handleOf(dxf, "BLOCK_RECORD")),
        "LTYPE 330: points at",
      ],
      ["a dictionary owned by a table", repoint(dxf, "DICTIONARY", 330, layerTable), "DICTIONARY 330: points at"],
      [
        "a layout's block record a dictionary",
        repoint(dxf, "LAYOUT", 330, handleOf(dxf, "DICTIONARY"), 1),
        "LAYOUT 330: points at",
      ],
      [
        "model space's layout the paper layout",
        repoint(
          dxf,
          "BLOCK_RECORD",
          340,
          groupOf(dxfRecords(dxfPairs(dxf)).filter((r) => r.type === "LAYOUT")[1]!, 5)!,
        ),
        "340: its layout",
      ],
    ];
    for (const [name, text, where] of plants) {
      expect(text, name).not.toBe(dxf);
      expect(dxfStructureProblems(text), name).toContainEqual(expect.stringContaining(where));
    }
  });

  it("the checker fails on a broken file: a shared handle, a dangling owner, a lost marker, a low seed", () => {
    const dxf = dxfOf(studio);
    expect(dxfStructureProblems(dxf)).toEqual([]);
    const plants: Array<[string, string]> = [
      ["shared handle", dxf.replace(/\n0\nLINE\n5\n[0-9A-F]+\n/, "\n0\nLINE\n5\n1\n")],
      ["dangling owner", dxf.replace(/(\n0\nLINE\n5\n[0-9A-F]+\n330\n)[0-9A-F]+\n/, "$1FFFFF\n")],
      ["lost marker", dxf.replace(/\n100\nAcDbLine\n/, "\n")],
      ["low seed", dxf.replace(/\$HANDSEED\n5\n[0-9A-F]+\n/, "$HANDSEED\n5\n2\n")],
      ["wrong count", dxf.replace(/(\n2\nLAYER\n5\n[0-9A-F]+\n330\n0\n100\nAcDbSymbolTable\n70\n)\d+\n/, "$199\n")],
    ];
    for (const [name, text] of plants) {
      expect(text, name).not.toBe(dxf);
      expect(dxfStructureProblems(text), name).not.toEqual([]);
    }
  });

  for (const [name, src, world] of PLANS) {
    it(`${name}: every storey, with its blocks and without, is a well-formed AC1015 file`, () => {
      const r = compile(src, { noCache: true, world });
      expect(r.errors, name).toEqual([]);
      for (const scene of r.pages ? r.pages.map((p) => p.scene) : [r.scene!]) {
        expect(dxfStructureProblems(toDxf(scene)), name).toEqual([]);
        expect(dxfStructureProblems(toDxf({ ...scene })), `${name} (flat)`).toEqual([]);
      }
    });
  }

  it("an axonometric view is one too", () => {
    const scene = compile(studio, { noCache: true, view: "iso" }).scene!;
    expect(dxfStructureProblems(toDxf(scene))).toEqual([]);
  });

  it("handles are a pure function of the Scene: no count is carried from one file to the next", () => {
    const a = compile(studio, { noCache: true }).scene!;
    const b = compile(allPasses, { noCache: true }).scene!;
    const first = toDxf(a);
    toDxf(b);
    expect(toDxf(a)).toBe(first);
  });
});

describe("DXF layer lineweights (group 370)", () => {
  /** Every LAYER record of the LAYER table, as `name → { color, weight }`, less the format's own
   *  layer `0` (its 370 is the format's "default", -3; held by "declares the format's own layer"). */
  function layerTableRecords(dxf: string): Record<string, { color: number; weight: number }> {
    const out: Record<string, { color: number; weight: number }> = {};
    for (const r of dxfTableRows(dxf, "LAYER")) {
      const name = groupOf(r, 2) ?? "";
      if (!name || name === DXF_LAYER_ZERO) continue;
      out[name] = { color: Number(groupOf(r, 62) ?? Number.NaN), weight: Number(groupOf(r, 370) ?? Number.NaN) };
    }
    return out;
  }

  /** Every LAYER record carries a 370 the DXF enumeration allows. */
  function expectValidWeights(dxf: string): void {
    for (const [name, { weight }] of Object.entries(layerTableRecords(dxf))) {
      expect(DXF_LINEWEIGHTS, `${name} has lineweight ${weight}`).toContain(weight);
    }
  }

  it("snaps a pen width in mm to the nearest enumerated lineweight", () => {
    expect(LINE_WEIGHTS.map((w) => dxfLineweight(layerPenMm(w)))).toEqual([50, 30, 18, 13]);
    expect(dxfLineweight(layerPenMm("doorLeaf"))).toBe(25); // 0.234 mm
    for (const v of DXF_LINEWEIGHTS) expect(dxfLineweight(v / 100)).toBe(v);
    expect(dxfLineweight(0.225)).toBe(25); // 22.5 exactly: a tie goes to the heavier
    expect(dxfLineweight(0.565)).toBe(60); // 0.565 × 100 is 56.49999… in floats, still a tie
    expect(dxfLineweight(0.21)).toBe(20);
    expect(dxfLineweight(-1)).toBe(0);
    expect(dxfLineweight(9)).toBe(211);
  });

  it("writes an enumerated 370 on every layer, the conditional ones included", () => {
    const scene = compile(allPasses, { noCache: true }).scene!;
    expectValidWeights(toDxf(scene));
    const plainRecs = layerTableRecords(toDxf({ ...scene, walls: undefined }));
    expect(plainRecs["A-WALL"]).toEqual({ color: 7, weight: 50 });

    const remodel = `plan "Remodel" {
      wall exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
      wall part thickness 100 status demolish { (3000,0) (3000,4000) }
      wall part thickness 100 status new { (2000,0) (2000,4000) }
    }`;
    const remodelDxf = toDxf(compile(remodel, { noCache: true }).scene!);
    expectValidWeights(remodelDxf);
    expect(layerTableRecords(remodelDxf)["A-WALL-NEWW"]).toEqual({ color: 7, weight: 50 });
    expect(layerTableRecords(remodelDxf)["A-WALL-DEMO"]).toEqual({ color: 8, weight: 50 });

    const axon = `plan "Axon" {
      wall exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
      room id=r1 at (0,0) size 4000x3000 label "Room"
      window at (2000,0) width 1200 wall exterior
    }`;
    const viewDxf = toDxf(compile(axon, { noCache: true, view: "iso" }).scene!);
    expectValidWeights(viewDxf);
    const view = layerTableRecords(viewDxf);
    expect([view["V-3D-WALL"], view["V-3D-FLOR"], view["V-3D-GLAZ"]]).toEqual([
      { color: 7, weight: 30 },
      { color: 8, weight: 18 },
      { color: 5, weight: 18 },
    ]);
  });

  // The table against the drawing: over every shipped example (`examples/` and `examples/showcase/`,
  // as a plan and as the `iso` view), a layer's 370 is the lineweight of a pen the Scene strokes on
  // that layer. A wall's nodes sit on `A-WALL`; the DXF files them on the four wall layers. A width
  // that is no named pen (a dimension's 0.7 × thin tick) is not a pen a layer can take, and is left out.
  it("gives each layer the lineweight of a pen the drawing strokes on it, over the examples", () => {
    const PENS: readonly LayerPen[] = [...LINE_WEIGHTS, "doorLeaf"];
    const penAt = (p: LayerPen, sizes: AnyScene["sizes"]): number =>
      p === "doorLeaf" ? doorLeafPen(sizes) : weightWidth(p, sizes);
    const worldIn = (dir: string): World => ({
      read: (p) => {
        try {
          return readFileSync(join(dir, p), "utf8");
        } catch {
          return null;
        }
      },
      now: () => new Date(0),
    });
    const showcaseDir = join(__dirname, "..", "examples", "showcase");
    const plans: Array<[string, string, World]> = [
      ...EXAMPLES.map((f): [string, string, World] => [f, exampleSrc(f), examplesWorld]),
      ...readdirSync(showcaseDir)
        .filter((f) => f.endsWith(".arch"))
        .sort()
        .map((f): [string, string, World] => [
          `showcase/${f}`,
          readFileSync(join(showcaseDir, f), "utf8"),
          worldIn(showcaseDir),
        ]),
    ];
    const drawn = new Map<string, Set<number>>();
    const declared = new Map<string, number>();
    for (const [f, src, world] of plans) {
      for (const view of [undefined, "iso"] as const) {
        const r = compile(src, { noCache: true, world, ...(view ? { view } : {}) });
        expect(r.errors, f).toEqual([]);
        for (const scene of r.pages ? r.pages.map((p) => p.scene) : [r.scene!]) {
          const dxf = toDxf(scene);
          expectValidWeights(dxf);
          for (const [name, { weight }] of Object.entries(layerTableRecords(dxf))) {
            expect(declared.get(name) ?? weight, `${name} in ${f}`).toBe(weight);
            declared.set(name, weight);
          }
          for (const n of scene.nodes) {
            if (n.prim.t === "text" || !n.paint.stroke || n.paint.stroke === "none") continue;
            const w = n.lineWeight ? weightWidth(n.lineWeight, scene.sizes) : n.paint.width;
            if (!w) continue;
            const pen = PENS.find((p) => Math.abs(penAt(p, scene.sizes) - w) <= 1e-9 * w);
            if (!pen) continue;
            const layer = layerOf(n);
            const set = drawn.get(layer) ?? new Set<number>();
            set.add(dxfLineweight(layerPenMm(pen)));
            drawn.set(layer, set);
          }
        }
      }
    }
    const WALL_LAYERS = ["A-WALL-EXTR", "A-WALL-INTR", "A-WALL-NEWW", "A-WALL-DEMO"];
    const checked: string[] = [];
    for (const [name, weight] of declared) {
      const pens = drawn.get(WALL_LAYERS.includes(name) ? "A-WALL" : name);
      if (!pens) continue;
      expect([...pens], `${name}: 370 is ${weight}`).toContain(weight);
      checked.push(name);
    }
    // Every layer the examples stroke on is declared.
    for (const layer of drawn.keys()) if (layer !== "A-WALL") expect(declared.has(layer), layer).toBe(true);
    // Exactly these are checked. No example strokes A-ANNO-TEXT (text alone) or A-FLOR (the floor
    // is filled, not outlined), and the north arrow (A-ANNO-NRTH) and the title block (A-ANNO-TTLB)
    // are the sheet's, not nodes of the Scene read above; a layer dropping out of this list has lost
    // the examples that hold it to the drawing.
    // RM9.941: the DXF holds those two marks (was `["A-ANNO-TEXT", "A-FLOR"]`).
    const UNSTROKED = ["A-ANNO-NRTH", "A-ANNO-TEXT", "A-ANNO-TTLB", "A-FLOR"];
    expect([...declared.keys()].filter((n) => !checked.includes(n)).sort()).toEqual(UNSTROKED);
    expect(Object.fromEntries(declared)).toEqual({
      // RM9.941: the two marks' layers, at the thin pen (was no such rows).
      "A-ANNO-NRTH": 18,
      "A-ANNO-TTLB": 18,
      "A-WALL-EXTR": 50,
      "A-WALL-INTR": 50,
      "A-WALL-NEWW": 50,
      "A-WALL-DEMO": 50,
      "A-FLOR": 18,
      "A-FLOR-STRS": 18,
      "A-FLOR-EVTR": 18,
      "A-FLOR-OVHD": 18,
      "A-FLOR-BALC": 13,
      "A-FLOR-HRAL": 13,
      "A-GRID": 18,
      "A-FURN": 18,
      "A-COLS": 18,
      "A-DOOR": 25,
      "A-GLAZ": 18,
      "A-ROOF": 18,
      "A-ANNO-TEXT": 18,
      "A-ANNO-DIMS": 18,
      "A-ANNO": 18,
      "L-PLNT": 13,
      "L-SITE": 13,
      "C-PROP": 18,
      "V-3D-WALL": 30,
      "V-3D-FLOR": 18,
      "V-3D-GLAZ": 18,
    });
  }, 30_000);
});

describe("DXF centreline measurements (RM9.47)", () => {
  it("exports a whole set or none when the last room costs one step too many", () => {
    const src = `plan "Budget" {
      room id=a at (0,0) size 3000x4000
      room id=b at (3000,0) size 3000x4000
      dim (0,0)->(6000,0)
    }`;
    const scene = toScene(structuredClone(resolve(parse(src).plan!).ir));
    const plain = toDxf(scene);
    const complete = toDxf(scene, { roomAreas: true });
    expect(dxfEntities(complete).filter((e) => e.layer === "A-AREA")).toHaveLength(2);
    expect(dxfEntities(plain).filter((e) => e.type === "DIMENSION")).toHaveLength(1);
    expect(toDxf(scene, { roomAreas: false })).toBe(plain);
    // Two rooms prepaid, then four edges + one for a. The sparse ring must
    // be refused at its length, before any vertex can be read or allocated.
    areaRooms(scene)![1]!.poly = new Array(MAX_EVAL_STEPS - 7);
    expect(toDxf(scene, { roomAreas: true })).toBe(plain);
    expect(toDxf(compile(src, { noCache: true }).scene!, { roomAreas: true })).toBe(complete);
  }, 30_000);

  it("keeps a valid empty drawing free of room metadata", () => {
    const scene = compile('plan "Empty" { }').scene!;
    const file = toDxf(scene, { roomAreas: true });
    expect(file).toBe(toDxf(scene));
    expect(file).not.toContain("A-AREA");
    expect(file).not.toContain(SHEET_WORDS.area_basis);
    expect(dxfEntities(file).some((e) => e.type === "DIMENSION")).toBe(false);
  });

  it("adds a closed A-AREA entity per room while retaining every existing entity", () => {
    const src = `plan "Areas" {
      units mm
      room id=box at (0,0) size 3000x4000 label "厅"
      room id=bow polygon (4000,0) (8000,0) arc (8000,4000) radius 2000 cw (4000,4000)
      room id=round circle at (13000,3000) radius 1500
    }`;
    const scene = compile(src).scene!;
    const rooms = summary(src).rooms;
    const dxf = toDxf(scene, { roomAreas: true });
    expect(dxfStructureProblems(dxf)).toEqual([]);
    const old = dxfRecords(dxfSection(toDxf(scene), "ENTITIES"));
    expect(dxfRecords(dxfSection(dxf, "ENTITIES")).filter((r) => groupOf(r, 8) !== "A-AREA")).toEqual(old);
    const all = dxfEntities(dxf);
    const areas = all.filter((e) => e.layer === "A-AREA");
    expect(areas).toHaveLength(3);
    expect(all.filter((e) => e.layer !== "A-AREA")).toEqual(dxfEntities(toDxf(scene)));
    expect(all.some((e) => e.layer === "A-FLOR" && e.type === "LINE")).toBe(true);
    expect(dxfDeclaredLayers(dxf)).toContain("A-AREA");
    for (const [i, e] of areas.entries()) {
      expect(e.type).toBe("LWPOLYLINE");
      const values = (n: number) => e.body.filter(([code]) => code === n).map(([, v]) => v);
      expect(values(70)).toEqual(["1"]);
      expect(values(1001)).toEqual(["ARCHLANG"]);
      expect(JSON.parse(values(1000).join(""))).toEqual([rooms[i]!.id, rooms[i]!.label ?? ""]);
      const points: { x: number; y: number; bulge: number }[] = [];
      for (const [code, value] of e.body) {
        if (code === 10) points.push({ x: Number(value), y: 0, bulge: 0 });
        if (code === 20) points.at(-1)!.y = Number(value);
        if (code === 42) points.at(-1)!.bulge = Number(value);
      }
      expect(values(90)).toEqual([String(points.length)]);
      let area = 0;
      for (const [j, p] of points.entries()) {
        const q = points[(j + 1) % points.length]!;
        area += (p.x * q.y - p.y * q.x) / 2;
        if (p.bulge) {
          const sweep = 4 * Math.atan(p.bulge);
          const radius = Math.hypot(p.x - q.x, p.y - q.y) / (2 * Math.sin(sweep / 2));
          area += (radius ** 2 * (sweep - Math.sin(sweep))) / 2;
        }
      }
      expect(Math.abs(area) / 1e6).toBeCloseTo(rooms[i]!.area_m2, 2);
    }
  });
});

it("a long label's backslashes reach the file whole, and never as a DXF character code", () => {
  const label = String.raw`A\\U+0041 \\ ${"long ".repeat(60)}end`;
  const src = `plan "B" { room id=a at (0,0) size 3000x3000 label "${label}" }`;
  const dxf = toDxf(compile(src).scene!, { roomAreas: true });
  const area = dxfEntities(dxf).find((e) => e.layer === "A-AREA")!;
  const raw = area.body.filter(([c]) => c === 1000).map(([, v]) => v);
  expect(raw.length).toBeGreaterThan(1);
  expect(raw.join("")).not.toContain("\\U+");
  expect(JSON.parse(raw.join(""))).toEqual(["a", summary(src).rooms[0]!.label]);
  expect(summary(src).rooms[0]!.label).toContain("\\U+0041");
});

it("keeps room, layer and APPID handles ahead of the headroom and WoFlV overlays", () => {
  const source = readFileSync("test/fixtures/roof-planes/gable-room.arch", "utf8");
  const records = (overlays: ("headroom" | "woflv")[]) => {
    const dxf = toDxf(compile(source, { overlays }).scene!, { roomAreas: true });
    expect(dxfStructureProblems(dxf)).toEqual([]);
    const layer = dxfTableRows(dxf, "LAYER").find((r) => groupOf(r, 2) === "A-AREA")!;
    expect(groupOf(layer, 290)).toBe("0");
    const app = dxfTableRows(dxf, "APPID").find((r) => groupOf(r, 2) === "ARCHLANG")!;
    const entities = dxfRecords(dxfSection(dxf, "ENTITIES"));
    const rooms = entities.filter((r) => groupOf(r, 8) === "A-AREA");
    expect(rooms.length).toBeGreaterThan(0);
    for (const overlay of overlays) {
      const name = overlay === "headroom" ? "A-CLNG-HGHT" : "A-AREA-WOFL";
      const extra = entities.filter((r) => groupOf(r, 8) === name);
      expect(extra.length).toBeGreaterThan(0);
      expect(parseInt(groupOf(extra[0]!, 5)!, 16)).toBeGreaterThan(parseInt(groupOf(app, 5)!, 16));
    }
    return { rooms, layer, app };
  };
  const base = records([]);
  expect(records(["headroom"])).toEqual(base);
  expect(records(["woflv"])).toEqual(base);
  expect(records(["headroom", "woflv"])).toEqual(base);
}, 30_000);

/**
 * Card RM9.527: a room name or a dimension text holding what a CAD program reads as a code. The written
 * forms are the ones ezdxf 1.4.5 reads back as the source wrote them; `scripts/check-dxf.ts`
 * (`control-codes`) reads this same drawing back in CI.
 */
describe("dxf: text that looks like a CAD code (card RM9.527)", () => {
  /** Group 1 of the room's name, of the dimension, and of the figure its block draws. */
  const written = (text: string): { name?: string; dim?: string; figure?: string } => {
    const escaped = Array.from(text, (c) => ("\\{}".includes(c) ? `\\${c}` : c)).join("");
    const src = `plan "T" {
  room id=a at (0,0) size 20000x9000 label "${escaped}"
  dim (0,0)->(20000,0) offset 500 text "${escaped}"
}`;
    const { scene, errors } = compile(src, { noCache: true });
    expect(errors).toEqual([]);
    const dxf = toDxf(scene!);
    const one = (section: string, type: string) => {
      const record = dxfRecords(dxfSection(dxf, section)).find((r) => r.type === type);
      return record && groupOf(record, 1);
    };
    return { name: one("ENTITIES", "TEXT"), dim: one("ENTITIES", "DIMENSION"), figure: one("BLOCKS", "TEXT") };
  };
  it.each([
    // [the plan's text, group 1 of a TEXT, group 1 of the DIMENSION]
    ["20%%d", "20%%%%%%d", "20%%%%%%d"],
    ["%%%u", "%%%%%%%%%u", "%%%%%%%%%u"],
    ["%%065", "%%%%%%065", "%%%%%%065"],
    ["a^Jb", "a^ Jb", "a^ Jb"],
    ["a^", "a^ ", "a^ "],
    [String.raw`x\Py`, String.raw`x\Py`, String.raw`x\\Py`],
    [String.raw`a\S1/2;`, String.raw`a\S1/2;`, String.raw`a\\S1/2;`],
    ["{a}", "{a}", String.raw`\{a\}`],
    [String.raw`\U+0041`, String.raw`\U+005CU+0041`, String.raw`\U+005C\U+005CU+0041`],
    ["<> m", "<> m", "<{}> m"],
    ["[]", "[]", "[{}]"],
    ["é%%c", String.raw`\U+00E9%%%%%%c`, String.raw`\U+00E9%%%%%%c`],
  ])("%s is written so that it is read back as itself", (text, name, dim) => {
    expect(written(text)).toEqual({ name, dim, figure: name });
  });

  it.each(["60% glazed", "R+K <1> [2]", "U+0041", "Küche"])(
    "%s holds no code, and only the letters past ASCII are escaped",
    (text) => {
      const same = text.replace("ü", String.raw`\U+00FC`);
      expect(written(text)).toEqual({ name: same, dim: same, figure: same });
    },
  );
});

/** Card RM9.536: an unpainted cover drew four lines across every doorway, and the file opened on (0,0). */
describe("dxf: what the drawing does not show, and where the file opens (card RM9.536)", () => {
  const value = (r: ReturnType<typeof dxfRecords>[number], code: number) => Number(groupOf(r, code));
  /** `$EXTMIN` and `$EXTMAX`, or undefined where the file states none. */
  const extents = (dxf: string): number[] | undefined => {
    const header = dxfSection(dxf, "HEADER");
    const corner = (name: string) => {
      const at = header.findIndex(([code, v]) => code === 9 && v === name);
      return at < 0 ? [] : [Number(header[at + 1]![1]), Number(header[at + 2]![1])];
    };
    const box = [...corner("$EXTMIN"), ...corner("$EXTMAX")];
    return box.length === 0 ? undefined : box;
  };
  const view = (dxf: string) => {
    const row = dxfTableRows(dxf, "VPORT")[0]!;
    return { x: value(row, 12), y: value(row, 22), h: value(row, 40), w: value(row, 40) * value(row, 41) };
  };
  const walls = "wall exterior thickness 200 { (0,0) (9000,0) (9000,4000) (0,4000) close }";

  it.each([
    [0.02, "", 0],
    [50, "", 0],
    [4000, "", 900],
    [4000, "mirror x", 900],
    [50, "rotate 90", 0],
    [50, "rotate 270 mirror x", 0],
  ] as const)("joins both 30 km faces to every cap and jamb: %i mm %s, gap %i", (chord, turn, gap) => {
    const { scene, errors } = compile(`plan "P" {
      component bay() {
        wall id=w exterior thickness 200 { (0,0) arc (${chord},0) radius 30000000 cw }
        ${gap ? `door on w at center width ${gap}` : ""}
      }
      place bay() as one at (0,0) ${turn}
    }`);
    expect(errors).toEqual([]);
    const wall = dxfEntities(toDxf(scene!)).filter((e) => e.layer === "A-WALL-EXTR");
    const lines = wall.filter((e) => e.type === "LINE");
    const arcs = wall.filter((e) => e.type === "ARC");
    expect(lines).toHaveLength(gap ? 4 : 2);
    expect(arcs).toHaveLength(lines.length);
    const ends = lines.flatMap((e) => [10, 11].map((c) => [groupNum(e, c), groupNum(e, c + 10)] as const));
    for (const arc of arcs) {
      const a = groupNum(arc, 50);
      const b = groupNum(arc, 51);
      const sweep = (b - a + 360) % 360;
      expect(sweep).toBeGreaterThan(0);
      expect(sweep).toBeLessThan(0.01);
      if (turn === "rotate 90") expect(a < 0 && b > 0).toBe(true);
      for (const deg of [a, b]) {
        const rad = (deg * Math.PI) / 180;
        const x = groupNum(arc, 10) + groupNum(arc, 40) * Math.cos(rad);
        const y = groupNum(arc, 20) + groupNum(arc, 40) * Math.sin(rad);
        const i = ends.findIndex(([ex, ey]) => Math.hypot(x - ex, y - ey) < 0.001);
        expect(i).toBeGreaterThanOrEqual(0);
        ends.splice(i, 1);
      }
    }
    expect(ends).toEqual([]);
  });

  it.each([1, -1])("does not round a sub-nanodegree arc to zero at x sign %i", (sign) => {
    const { scene, errors } = compile('plan "P" { room at (0,0) size 4000x3000 }');
    expect(errors).toEqual([]);
    // A genuine positive sweep, smaller than the last decimal in the usual ARC format.
    const r = 30_000_000;
    const drawing: Scene = {
      ...scene!,
      nodes: [
        {
          layer: "wallFace",
          paint: { stroke: "#000" },
          prim: {
            t: "arc",
            center: { x: 0, y: 0 },
            r,
            start: { x: sign * r, y: sign === 1 ? 0 : -0.0001 },
            end: { x: sign * r, y: -sign * 0.0001 },
            sweep: 0,
          },
        },
      ],
    };
    const arcs = dxfEntities(toDxf(drawing)).filter((e) => e.type === "ARC");
    expect(arcs).toHaveLength(1);
    const a = groupNum(arcs[0]!, 50);
    const b = groupNum(arcs[0]!, 51);
    if (sign === 1) {
      expect(a).toBe(0);
      expect((b * Math.PI * r) / 180).toBeCloseTo(0.0001, 8);
    } else {
      expect(a).toBeLessThan(180);
      expect(b).toBeGreaterThan(-180);
      expect(((b + 360 - a) * Math.PI * r) / 180).toBeCloseTo(0.0002, 7);
    }
  });

  it.each([false, true])("omits the window mask from block geometry and both extents (curved = %s)", (arc) => {
    const run = arc ? "arc (4000,0) radius 2500 cw" : "(4000,0)";
    const { scene, errors } = compile(`plan "P" {
      wall id=w exterior thickness 200 { (0,0) ${run} }
      window on w at center width 1000
    }`);
    expect(errors).toEqual([]);
    const dxf = toDxf(scene!);
    const strokes = dxfEntities(dxf, "BLOCKS").filter(
      (e) => e.layer === "A-GLAZ" && e.type !== "BLOCK" && e.type !== "ENDBLK",
    );
    expect(strokes.map((e) => e.type)).toEqual(Array(4).fill(arc ? "ARC" : "LINE"));
    const readings = strokes.map((e) => groupNum(e, arc ? 40 : 20)).sort((a, b) => a - b);
    expect(readings).toEqual(arc ? [2400, 2475, 2525, 2600] : [-100, -25, 25, 100]);
    // RM9.941: the extents hold the north arrow (was 1100 curved, 100 straight).
    const expected = arc ? [-80, -60, 4080, 1816.768] : [0, -100, 4000, 789.2];
    expect(extents(dxf)).toEqual(expected);
    const model = dxfRecords(dxfSection(dxf, "OBJECTS")).find((r) => r.type === "LAYOUT" && groupOf(r, 70) !== "0")!;
    expect([14, 24, 15, 25].map((c) => value(model, c))).toEqual(expected);
  });

  it("keeps the real sill on both placements of a mirrored window", () => {
    const { scene, errors } = compile(`plan "P" {
      component bay() {
        wall id=w exterior thickness 200 { (0,0) (4000,0) }
        room at (0,0) size 4000x3000 label ""
        window on w at center width 1000
      }
      place bay() as a at (0,0)
      place bay() as b at (10000,0) mirror x
    }`);
    expect(errors).toEqual([]);
    const dxf = toDxf(scene!);
    expect(dxfEntities(dxf).filter((e) => e.layer === "A-GLAZ" && e.type === "INSERT")).toHaveLength(2);
    const lines = dxfEntities(dxf, "BLOCKS").filter((e) => e.layer === "A-GLAZ" && e.type === "LINE");
    expect(lines).toHaveLength(16);
    const noses = lines.filter((e) => Math.abs(groupNum(e, 20)) === 140 && groupNum(e, 20) === groupNum(e, 21));
    expect(noses.map((e) => groupNum(e, 20)).sort((a, b) => a - b)).toEqual([-140, 140]);
  });

  it.each(["walls", "all"])("lets CAD remeasure whole-mm automatic thicknesses in dims auto %s", (mode) => {
    const figures = (thickness: number) => {
      const { scene, errors } = compile(`plan "P" {
        wall id=w exterior thickness ${thickness} { (0,0) (4000,0) }
        dims auto ${mode}
      }`);
      expect(errors).toEqual([]);
      return dxfRecords(dxfSection(toDxf(scene!), "ENTITIES")).filter(
        (r) => r.type === "DIMENSION" && value(r, 13) === 2000 && value(r, 14) === 2000,
      );
    };
    const whole = figures(200);
    expect(whole).toHaveLength(1);
    expect([value(whole[0]!, 23), value(whole[0]!, 24)]).toEqual([-100, 100]);
    expect(groupOf(whole[0]!, 1)).toBeUndefined();
    expect(figures(200.5).map((r) => groupOf(r, 1))).toEqual(["200.5"]);
    const authored = dxfOf('plan "P" { dim (2000,100)->(2000,-100) offset 0 text "200" }');
    expect(
      dxfRecords(dxfSection(authored, "ENTITIES"))
        .filter((r) => r.type === "DIMENSION")
        .map((r) => groupOf(r, 1)),
    ).toEqual(["200"]);
  });

  it("writes nothing for a cased opening's cover: the walls' jambs are the doorway", () => {
    const { scene } = compile(`plan "P" { ${walls} opening id=o at (3000,0) width 1200 wall exterior }`);
    expect(scene!.nodes.filter((n) => n.layer === "openings")).toHaveLength(1);
    const lines = dxfEntities(toDxf(scene!));
    // On its layer the file holds the opening's block reference and nothing drawn (card RM4.2):
    // the block is empty, so no line crosses the doorway.
    expect(lines.filter((e) => e.layer === "A-DOOR").map((e) => e.type)).toEqual(["INSERT"]);
    expect(
      dxfRecords(dxfSection(toDxf(scene!), "BLOCKS")).filter((r) => r.type !== "BLOCK" && r.type !== "ENDBLK"),
    ).toEqual([]);
    const jamb = (x: number) =>
      lines.filter((e) => e.type === "LINE" && [10, 11].every((c) => e.body.find(([k]) => k === c)?.[1] === String(x)));
    expect([jamb(2400).length, jamb(3600).length]).toEqual([1, 1]);
  });

  it.each(["", "double", "sliding", "pocket", "bifold", "barn", "garage", "glazed_sliding"])(
    "a %s door's block holds what it paints and no cover",
    (kind) => {
      const { scene, errors } = compile(`plan "P" { ${walls} door ${kind} id=d at (3000,0) width 1200 wall exterior }`);
      expect(errors).toEqual([]);
      const count = (dxf: string) =>
        dxfRecords(dxfSection(dxf, "BLOCKS")).filter((r) => ["LINE", "ARC"].includes(r.type)).length;
      const cover = scene!.nodes.filter((n) => n.layer === "doors" && !n.paint.stroke?.startsWith("#"));
      expect(cover).toHaveLength(1);
      // The same drawing with its cover stroked is four lines more.
      const nodes = scene!.nodes.map((n) => (n === cover[0] ? { ...n, paint: { ...n.paint, stroke: "#000" } } : n));
      const stroked = { ...scene!, nodes };
      Object.defineProperty(stroked, "parts", { value: scene!.parts });
      expect(count(toDxf(stroked)) - count(toDxf(scene!))).toBe(4);
    },
  );

  it("writes no cover on a curved wall either, a door's or an opening's", () => {
    const { scene, errors } = compile(`plan "P" {
  wall id=w exterior thickness 300 { (0,0) (12000,0) arc (24000,12000) radius 12000 (24000,24000) }
  opening id=op at (15515,8485) width 900 wall w
  door id=d on w at 15000 width 900
}`);
    expect(errors).toEqual([]);
    // Each cover is the cut's annular sector, whose two faces are arcs of radius 12000 ± 150.
    const covers = scene!.nodes.filter((n) => ["doors", "openings"].includes(n.layer) && n.paint.stroke === undefined);
    expect(covers.map((n) => n.prim.t)).toEqual(["path", "path"]);
    const faces = (section: string) =>
      dxfRecords(dxfSection(toDxf(scene!), section)).filter(
        (r) => r.type === "ARC" && groupOf(r, 8) === "A-DOOR" && value(r, 40) > 11_000,
      );
    expect([...faces("ENTITIES"), ...faces("BLOCKS")]).toEqual([]);
  });

  it("keeps the room outlines on A-FLOR", () => {
    const dxf = toDxf(compile('plan "P" { room id=a at (0,0) size 3000x2000 label "A" }').scene!);
    expect(dxfEntities(dxf).filter((e) => e.type === "LINE" && e.layer === "A-FLOR")).toHaveLength(4);
  });

  it("states the drawing's extents, y up, wherever the plan stands", () => {
    // Only walls, so the box is the walls' outer faces.
    const at = (x: number, y: number) =>
      compile(
        `plan "P" { wall exterior thickness 200 { (${x},${y}) (${x + 9000},${y}) (${x + 9000},${y + 4000}) (${x},${y + 4000}) close } }`,
      ).scene!;
    for (const [x, y] of [
      [0, 0],
      [50_000, 20_000],
      [-30_000, -7000],
    ] as const) {
      const dxf = toDxf(at(x, y));
      const [minX, minY, maxX, maxY] = extents(dxf)!;
      // RM9.941: the extents hold the north arrow (was `-y + 100`).
      expect([minX, minY, maxX, maxY]).toEqual([x - 100, -y - 4100, x + 9100, -y + 1685.16]);
      // The Model layout says the same.
      const model = dxfRecords(dxfSection(dxf, "OBJECTS")).find((r) => r.type === "LAYOUT" && groupOf(r, 70) !== "0")!;
      expect([14, 24, 15, 25].map((c) => value(model, c))).toEqual([minX, minY, maxX, maxY]);
      const v = view(dxf);
      // RM9.941: the middle of those extents (was `-y - 2000`).
      expect([v.x, v.y]).toEqual([x + 4500, -y - 1207.42]);
      expect(v.w).toBeGreaterThan(9200);
      expect(v.h).toBeGreaterThan(4200);
    }
  });

  it("an arc counts as far as it bulges, not its ends or its whole circle", () => {
    const { scene } = compile(`plan "P" { wall partition thickness 100 { (0,0) arc (4000,0) radius 2500 } }`);
    const [minX, minY, maxX, maxY] = extents(toDxf(scene!))!;
    // Centre 1500 from the chord, so the axis bulges 1000 and the outer face 50 more; each end
    // stops on the radius, 50 mm along it either side of the axis: 40 mm in x and 30 in y.
    // RM9.941: the extents hold the north arrow (was 30).
    expect([minX, minY, maxX, maxY]).toEqual([-40, -1050, 4040, 732.984]);
  });

  it("an empty plan states no extents and opens as a new drawing does", () => {
    const dxf = toDxf(compile('plan "Empty" { }').scene!);
    expect(extents(dxf)).toBeUndefined();
    expect(view(dxf)).toMatchObject({ x: 0, y: 0, h: 1000 });
  });
});
