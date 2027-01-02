/**
 * Doors, windows and openings on a curved wall are drawn on the curve, and on a straight wall
 * exactly as before (card ARC-W1).
 *
 * The bug: a window on an `arc` segment was drawn as straight lines along the tangent at its centre,
 * so its jambs stood off the curve by about `hw² / 2R` (170 mm for a 1600 mm window on a 1900 mm
 * bay, more than half the 250 mm wall) and a door's leaf hung off the jamb by the same. Now every
 * line along the wall is a concentric arc, every window jamb radial and on the joinery's own cut
 * (`arcOpeningSpan`, the span `openingCut` severs), and a door's leaf is DRAWN hinged on a jamb of the
 * cut. Card ARC1b moved the model onto the same jambs: the swing lint, the symmetry facts, `repair()`
 * and the 3D package read (`doorSwing`/`doorLeaves`) IS the drawn leaf. The annotation passes still
 * read main's footprint of a curved opening (`annotationFootprint`: the tangent drawing, and
 * `tangentDoorLeaves` for the label marks), so no label, tag or leader moves (card ARC1c).
 *
 * The straight-host rows are {@link arcOpeningsLawDigest} (`test/helpers/arc-openings-law.ts`),
 * **measured against `src/` at `a0f85ebf`** (`main` before the change), that tree extracted by
 * `git archive`, the body and the rows imported from this branch and handed that tree's compiler; a
 * planted change to a straight window's glazing gap moved all four, so the law can fail.
 */

// Room labels now use net area. Restoring the previous stamps and sheet note recovers the preceding drawing pins.
import { noLine } from "./helpers/thickness-line.js";
import { resolveAll } from "../src/resolve-full.js";
import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { beforeWindowCovers } from "./helpers/dxf-projection.js";
import { describe as suite, expect, it } from "vitest";
import {
  applyFixes,
  compile,
  describe,
  doorLeaves,
  doorSwing,
  lint,
  renderAscii,
  resolvePlan,
  toDxf,
} from "../src/index.js";
import { clearResolveCache, type RDoor, type ROpening, type RWall, type RWindow } from "../src/ir.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { link } from "../src/import.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { NULL_WORLD } from "../src/world.js";
import { segmentDirAt } from "../src/geometry.js";
import { openingCut, PointInterner } from "../src/geometry/band.js";
import { type Arc, arcExtremes } from "../src/geometry/arc.js";
import { arcFromPrimitive } from "../src/geometry/arc-primitive.js";
import { windowEl } from "../src/elements/window.js";
import { WINDOW_KINDS } from "../src/grammar/tokens.js";
import type { Point } from "../src/ast.js";
import type { SceneNode } from "../src/scene.js";
import { type ArcOpeningsLawApi, arcOpeningsLawDigest } from "./helpers/arc-openings-law.js";
import { BAY, drum, STRAIGHT_ROWS } from "./tables/arc-openings-plans.js";
import { worldFor } from "./helpers/world.js";
import { sha256 } from "./helpers/digest.js";

const API: ArcOpeningsLawApi = {
  compile,
  describe,
  lint,
  stepsOf(src) {
    clearResolveCache();
    const { plan: ast } = parse(src, BUILTIN_REGISTRY);
    if (!ast) return 0;
    return evaluationSteps(resolveAll(link(ast, NULL_WORLD, BUILTIN_REGISTRY).plan, BUILTIN_REGISTRY, NULL_WORLD));
  },
  toDxf,
  renderAscii,
};

// RM9.641: pin the actual DXF separately. The original combined pins below
// still check every byte of the other surfaces and the reconstructed old DXF.
const WRITER_DXF = new Map<string, string>([
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 9b49c41c).
  ["inline:every-window-kind-straight", "8778fccaa6385b2879568b6ce19c5d18f57edcd2411c31b1b83f6466c7d5eb36"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 3e16f359).
  ["inline:oblique-wall", "3d3fd47a2cde959ada2db394fb2e8e7fc546ccf44c1b07ad6a5481f2b5f93370"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was d8a8523a).
  ["inline:corner-window", "e4322b8be249fd3d1fada0a2aa7ccdbc7338cd01d38515aae7ac1870046070e2"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 5d4cefa4).
  ["inline:straight-runs-of-a-curved-wall", "c3d67a6e64515b608cf0c09f3ddde21ffb6dddf85d20b41eac142579cd91cb62"],
]);

// Digest first: a row keyed by a path is the shape the secret scanner reads as a credential.
// Re-taken by card RM4.3: `arcOpeningsLawDigest` hashes `toDxf()`, and every DXF `LAYER` record now
// carries its lineweight (group 370). With that one pair removed the four old pins reproduce
// (2fddce09…, 62951efa…, 76a967c9…, 3aa65a73…); SVG, describe(), lint(), diagnostics and scene are unchanged.
// Re-taken again when the HEADER gained `$LWDISPLAY` 1 (the RM4.3 follow-up): without that one pair they
// are the previous pins (ee1cd82b…, b82abf6b…, 57bcd710…, 9f0b51f1…).
// Re-taken by card RM4.3d: the DXF became a complete AutoCAD 2000 file (handles, owners, subclass markers,
// the VPORT/VIEW/UCS/APPID tables, layer `0`, the ByBlock/ByLayer linetypes, the `Standard` dimension
// style, the reserved blocks, CLASSES and OBJECTS, `$HANDSEED`). With exactly those removed from the new
// file (and the table counts recounted), all four previous pins reproduce (9a37bf40…, 04964b3c…,
// e50d10a3…, fb443df3…); SVG, describe(), lint(), diagnostics, scene and ASCII are unchanged.
// Re-taken by card RM4.3b: each pattern HATCH carries its definition lines (78 and 53/43/44/45/46/79/49), its
// own lineweight (370) and the SVG's scale (41; 52 turns the SVG's way). With each HATCH's 370 removed, 41 set
// back to 1, 52 to 0 and 78 to 0 without its lines (every hatch here is scale 1, angle 0), all four previous
// pins reproduce (d8c41e14…, 6d159eb2…, 178cc595…, 45c1e588…); SVG, describe(), lint(), diagnostics, scene
// and ASCII are unchanged.
// Re-taken by card RM4.3f: the reserved blocks' BLOCK and ENDBLK moved from `A-WALL-EXTR` to layer `0`. With that
// undone all four previous pins reproduce (416e2ecf…, 464d18af…, d28a2228…, bf0c0532…; `test/dxf-pin-projection.test.ts`).
// dxf-pin-projection.test.ts strips the sheet note to reproduce each pre-RM9.45 digest.
const PINS: ReadonlyArray<readonly [string, string]> = [
  // RM9.45: net stamps and updated note (was 2738c0e8); one DXF room-area note (was 7eea3c86).
  // RM9.526: the text plan writes a name where the drawing does; RM9.536: DXF covers, extents and view (was fe66f4b2).
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was ee51e3e5)
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 605f8bd9).
  // RM9.923 F2: two rooms' `walkDistanceMm` 1800 -> 1700 and 7800 -> 7700. RM-D488: the second's `detourRatio` 1.35 -> 1.34 (was 4a54cb42).
  ["8c42f58b13f1120430bc8c2fafe07b44b2e9e14f5b45b5232a8bc9de1b7d80d3", "inline:every-window-kind-straight"], // RM1.5b: a printed negative half rounds away from zero (was 8e1fcdba). net room stamps and basis note (was 2738c0e8)
  // RM9.45: net stamps and updated note (was a20604d7); one DXF room-area note (was dd3c62b2).
  // RM8.8d: three openings off their slanted walls' lines now cut them right through (was ee2f9b15; with the cut back at the opening's own point it returns).
  // RM9.526: the text plan writes a name where the drawing does; RM9.536: DXF covers, extents and view (was ffc68175).
  // RM4.2 (J18): a cased opening is a block, at the point RM9.520 moves onto the wall's line; with its blocks taken off it is the previous digest (was c1cef25f).
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was e7c7263b).
  // RM9.923 F2: `walkDistanceMm` 3700 -> 3500, `detourRatio` 1.31 -> 1.3. RM-D488: 1.3 -> 1.29 (was 5636d32d).
  ["4e2ef1e821557333e5a62e87f74f9d8a43ee90407b5f6afa99f523522b21da62", "inline:oblique-wall"], // RM9.820: overall size rounded to 0.01 mm (was 5636d32d). RM9.520: three openings on slanted walls move up to 24 mm onto their lines (was ffc68175). net room stamps and basis note (was a20604d7)
  // RM9.45: net stamps and updated note (was 6d7adf50); one DXF room-area note (was d5065369).
  // RM9.526: the text plan writes a name where the drawing does; RM9.536: DXF covers, extents and view (was f99c1f28).
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was ed57002b).
  ["b902a91416a00160ad7fd9b9e8872efb58d655895147da9caf1bd2fcf90c0682", "inline:corner-window"], // net room stamps and basis note (was 6d7adf50)
  // Re-taken by card ARC3 (#1020): this plan's living room is a rectangle on the chord of the shell's
  // `arc … radius 1900 cw`, so the 1.13 m² bay is standable floor in no room and `lint()` now carries one
  // W_FLOOR_UNASSIGNED for it. Its SVG, describe(), diagnostics and scene are unchanged; was 3129dce9….
  // RM9.45: net stamps and updated note (was 3d5461ed); one DXF room-area note (was 3ed1c9ef).
  // RM9.526: the text plan writes a name where the drawing does; RM9.536: DXF covers, extents and view (was 422cb988).
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was c8a7c428)
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was eee91eb4).
  // RM9.923 F2: the first room's `walkDistanceMm` 2800 -> 2700 (was cb450ff3).
  ["ddf06d35a9fc58c2b95a22d4cae7a0f1fc334d2dc5e4cc1119984e323b0cf3ac", "inline:straight-runs-of-a-curved-wall"], // RM9.820: overall size rounded to 0.01 mm (was cb450ff3). net room stamps and basis note (was 3d5461ed)
];

type Hosted = RDoor | RWindow | ROpening;
const openingsOf = (src: string): Hosted[] =>
  (resolvePlan(src).ir?.elements ?? []).filter(
    (e): e is Hosted => e.kind === "door" || e.kind === "window" || e.kind === "opening",
  );

suite("a straight host draws exactly as before", () => {
  it("premise: every row draws, every opening stands on a straight run, and the rows reach every fork", () => {
    expect(PINS.map(([, name]) => name)).toEqual(STRAIGHT_ROWS.map((r) => r.name));
    const all = STRAIGHT_ROWS.flatMap((r) => {
      const out = compile(r.src, { noCache: true });
      expect(
        out.diagnostics.filter((d) => d.severity === "error"),
        r.name,
      ).toEqual([]);
      return openingsOf(r.src);
    });
    for (const o of all) {
      expect(o.host, o.id).not.toBeNull();
      expect(o.host!.arc, o.id).toBeUndefined();
    }
    const windows = all.filter((o): o is RWindow => o.kind === "window");
    for (const k of WINDOW_KINDS)
      expect(
        windows.some((w) => w.windowKind === k),
        k,
      ).toBe(true);
    expect(windows.some((w) => w._corner !== undefined)).toBe(true);
    expect(all.some((o) => o.kind === "door" && o.doorKind === "double")).toBe(true);
    expect(all.some((o) => o.kind === "opening")).toBe(true);
    // The straight runs of a wall that has an arc: the fork is per segment.
    expect(all.filter((o) => o.host!.arcWall === true).length).toBeGreaterThanOrEqual(3);
  });

  for (const [pin, name] of PINS) {
    it(name, () => {
      const row = STRAIGHT_ROWS.find((r) => r.name === name)!;
      const pages: string[] = [];
      const api: ArcOpeningsLawApi = {
        ...API,
        toDxf(scene) {
          pages.push(toDxf(scene));
          return beforeWindowCovers(scene, toDxf);
        },
      };
      expect(arcOpeningsLawDigest(api, row.src)).toBe(pin);
      expect(sha256(pages.join("\n\u0000\n"))).toBe(WRITER_DXF.get(name));
    });
  }
});

const EPS = 1e-6;
const dist = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

/** The one window of `src`, its host wall, its arc, the joinery's cut for it and its drawn nodes. */
function windowCase(src: string): { w: RWindow; arc: Arc; cut: ReturnType<typeof openingCut>; nodes: SceneNode[] } {
  const els = resolvePlan(src).ir!.elements;
  const ws = els.filter((e): e is RWindow => e.kind === "window");
  expect(ws).toHaveLength(1);
  const w = ws[0]!;
  const wall = els.find((e): e is RWall => e.kind === "wall" && e.id === w.host!.wallId)!;
  const cut = openingCut(wall, { at: w.at, width: w.width }, new PointInterner());
  const out = compile(src, { noCache: true });
  expect(out.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return { w, arc: w.host!.arc!, cut, nodes: out.scene!.nodes.filter((n) => n.layer === "windows") };
}

/** Every arc a node draws: an `arc` primitive, or the arc edges of a `path`'s loops. */
function arcsOf(n: SceneNode): Arc[] {
  if (n.prim.t === "arc") return [arcFromPrimitive(n.prim)];
  if (n.prim.t !== "path") return [];
  return n.prim.loops.flatMap((lp) => {
    let from = lp.start;
    return lp.edges.flatMap((e) => {
      const a =
        e.t === "arc" ? [arcFromPrimitive({ center: e.center, r: e.r, start: from, end: e.to, sweep: e.sweep })] : [];
      from = e.to;
      return a;
    });
  });
}

/** Every point a node draws to (vertices, ends, and each arc's extremes, so a bulge counts). */
function inkOf(n: SceneNode): Point[] {
  const p = n.prim;
  const arcs = arcsOf(n).flatMap((a) => arcExtremes(a));
  if (p.t === "line") return [p.a, p.b];
  if (p.t === "polygon") return p.pts;
  if (p.t === "circle")
    return [p.center, { x: p.center.x - p.r, y: p.center.y - p.r }, { x: p.center.x + p.r, y: p.center.y + p.r }];
  if (p.t === "path") return [...p.loops.flatMap((lp) => [lp.start, ...lp.edges.map((e) => e.to)]), ...arcs];
  return arcs;
}

const WINDOW_CASES: ReadonlyArray<readonly [string, string]> = [
  ["the card's bay (R1900, 1600 wide, cw)", BAY],
  ["a casement on a ccw drum", drum("  window id=w casement on drum at 9% width 1400 hinge left")],
  ["a sliding window on a cw drum", drum("  window id=w sliding on drum at 22% width 1600", " cw")],
  ["a tilt_turn window", drum("  window id=w tilt_turn on drum at 43% width 1200")],
  ["a fixed window", drum("  window id=w fixed on drum at 58% width 1000")],
  ["a window over 120° of arc (two pieces a line)", drum("  window id=w on drum at 80% width 7000")],
];

suite("a window on a curve stands on the arc", () => {
  for (const [name, src] of WINDOW_CASES) {
    it(`${name}: its jambs are the cut's, on the faces R ± t/2`, () => {
      const { w, arc, cut, nodes } = windowCase(src);
      const h = w.host!.thickness / 2;
      expect(cut).not.toBeNull();
      const jambEnds = cut!.flatMap((e) => (e.t === "line" ? [e.a, e.b] : []));
      expect(jambEnds).toHaveLength(4);
      // The two face arcs, whatever their pieces: every arc drawn at R ± h.
      const faces = nodes.flatMap(arcsOf).filter((a) => Math.abs(Math.abs(a.r - arc.r) - h) < EPS);
      expect(faces.length).toBeGreaterThanOrEqual(2);
      const faceEnds = faces.flatMap((a) => [a.a, a.b]);
      for (const p of faceEnds) expect(Math.abs(Math.abs(dist(p, arc.center) - arc.r) - h)).toBeLessThan(EPS);
      // Each corner of the cut is the end of a drawn face: the drawing's jambs are the cut's.
      for (const j of jambEnds) expect(Math.min(...faceEnds.map((p) => dist(p, j)))).toBeLessThan(EPS);
    });

    it(`${name}: every curve it draws is concentric with the wall, and the cover's jambs radial`, () => {
      const { arc, nodes } = windowCase(src);
      const curves = nodes.flatMap(arcsOf);
      expect(curves.length).toBeGreaterThan(0);
      for (const a of curves) expect(dist(a.center, arc.center)).toBeLessThan(1e-9);
      // No line along the wall is left: a straight `line` node is only a kind's chevron arm.
      const cover = nodes[0]!;
      expect(cover.prim.t).toBe("path");
      if (cover.prim.t !== "path") return;
      const lp = cover.prim.loops[0]!;
      let from = lp.start;
      let radial = 0;
      for (const e of lp.edges) {
        if (e.t === "line") {
          const u = { x: e.to.x - from.x, y: e.to.y - from.y };
          const v = { x: from.x - arc.center.x, y: from.y - arc.center.y };
          expect(Math.abs(u.x * v.y - u.y * v.x) / (Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y))).toBeLessThan(1e-9);
          radial++;
        }
        from = e.to;
      }
      expect(radial).toBe(2);
      expect(dist(from, lp.start)).toBe(0);
    });

    it(`${name}: drawCost bounds what it draws and measures() every drawn point`, () => {
      const { w, nodes } = windowCase(src);
      expect(nodes.length).toBeLessThanOrEqual(windowEl.drawCost!(w));
      const m = windowEl.measures!(w);
      const [minX, maxX, minY, maxY] = m.slice(-4) as [number, number, number, number];
      // The cover overhangs the faces by a pen (held by `checkDrawnSizes`), so it is left out.
      for (const p of nodes.slice(1).flatMap(inkOf)) {
        expect(p.x).toBeGreaterThanOrEqual(minX - EPS);
        expect(p.x).toBeLessThanOrEqual(maxX + EPS);
        expect(p.y).toBeGreaterThanOrEqual(minY - EPS);
        expect(p.y).toBeLessThanOrEqual(maxY + EPS);
      }
    });
  }

  it("a window over 120° of arc draws each line along the wall in pieces, and is charged for them", () => {
    const { w, nodes } = windowCase(WINDOW_CASES[5]![1]);
    expect(nodes.filter((n) => n.prim.t === "arc").length).toBe(8);
    expect(windowEl.drawCost!(w)).toBe(10);
  });

  it("the sill stands on the exterior face, along the arc: one path of true arcs", () => {
    const { w, arc, nodes } = windowCase(WINDOW_CASES[1]![1]);
    const t = w.host!.thickness;
    const sill = nodes.find((n) => n.prim.t === "path" && n.paint.fill === "none");
    expect(sill).toBeDefined();
    // The room is inside the drum, so the sill is outside: from the outer face outward.
    const radii = arcsOf(sill!).map((a) => a.r);
    expect(Math.min(...radii)).toBeCloseTo(arc.r + t / 2, 9);
    expect(Math.max(...radii)).toBeCloseTo(arc.r + t / 2 + 0.2 * t, 9);
  });
});

suite("the annotation passes read main's footprint of a curved opening (card ARC-W1)", () => {
  // Each pinned value is `main`'s (`a0f85ebf`), measured with these very plans: the label, tag and
  // north-arrow passes read the tangent drawing and the tangent leaves (`annotationFootprint`, `tangentDoorLeaves`), so
  // what they place does not move when the opening is drawn on the curve. The review of the second
  // round found these two moved: the tag by 400 mm, the room's name by 270 mm.
  const texts = (src: string) =>
    compile(src, { noCache: true })
      .scene!.nodes.filter((n) => n.prim.t === "text")
      .slice(0, 3)
      .map((n) => (n.prim.t === "text" ? [n.prim.value, n.prim.at.x, n.prim.at.y] : []));

  it("a window's opening tag stands where main put it", () => {
    expect(texts(drum("  schedule openings\n  window id=w on drum at 3% width 800"))).toEqual([
      ["Drum", 3000, 2962.5],
      ["26.0 m²", 3000, 3168.75],
      // RM9.520: read off the window's own point on the drum, 0.8 mm over (was 5210.8825, 2587.8016).
      ["W01", 5210.063401197164, 2587.9542811327324],
    ]);
  });

  it("the room's name stands where main put it beside a door on a small drum", () => {
    expect(texts(drum("  door id=d on drum at 24% width 1100 hinge right swing out", "", 200, 900))).toEqual([
      ["Drum", 900, 1158],
      ["2.0 m²", 900, 1224],
    ]);
  });

  it("the drawing itself is the curve: the footprint is put back after the passes", () => {
    const nodes = compile(drum("  window id=w on drum at 3% width 800"), { noCache: true }).scene!.nodes;
    expect(nodes.some((n) => n.layer === "windows" && n.prim.t === "arc")).toBe(true);
    expect(nodes.some((n) => n.layer === "floor" && n.prim.t === "polygon" && n.prim.pts.length === 0)).toBe(false);
  });
});

suite("a door on a curve hangs on the cut's jambs, drawn and measured alike (cards ARC-W1, ARC1b)", () => {
  for (const [kind, radius, thickness, width, station, leaves] of [
    ["door", 2900, 300, 900, 2000, 1],
    ["door", 5000, 100, 900, 2000, 1],
    ["door double", 2100, 300, 1400, 2000, 2],
    ["door", 2900, 300, 900, 500, 1],
    ["opening", 3000, 1200, 1400, 2000, 0],
    ["opening", 4500, 300, 1500, 2000, 0],
  ] as const) {
    it(`${kind} R${radius} at ${station} has the written width on both faces and across its leaves`, () => {
      const src = drum(`  ${kind} on drum at ${station} width ${width}`, "", thickness, radius);
      const ir = resolvePlan(src).ir!;
      const wall = ir.walls[0]!;
      const cut = openingCut(wall, wall.openings[0]!, new PointInterner())!;
      const faces = cut.flatMap((e) => (e.t === "arc" ? [e.arc] : []));
      expect(faces).toHaveLength(2);
      for (const face of faces) expect(dist(face.a, face.b)).toBeCloseTo(width, 5);
      const swings = ir.elements.flatMap((e) => (e.kind === "door" ? doorLeaves(e) : []));
      expect(swings).toHaveLength(leaves);
      for (const leaf of swings) expect(leaf.radius).toBeCloseTo(width / leaves, 6);
    });
  }

  it("retains the single-arc window SVG and DXF bytes from c46b0d14a", () => {
    const out = compile(
      'plan "P" { units mm grid 0 wall id=w exterior thickness 300 { (-2900,0) arc (0,-2900) radius 2900 cw }  window id=g on w at 2000 width 1200 }',
    );
    expect(out.errors).toEqual([]);
    // RM9.641 omits the window mask and keeps precise ARC angles. Check the
    // live writer against INT-3 (69f8900c3) as well as the historical pair.
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 7d4fbb69).
    expect(sha256(toDxf(out.scene!))).toBe("54b975822efb38a2e08083f28268de592cd784c618d366e49836ce7ee2e66a3a");
    expect(sha256(out.svg + beforeWindowCovers(out.scene!, toDxf))).toBe(
      // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was d9603748).
      "80532c37a00f651ba668725bec19bf45ba73185d8bffd2b49cdfea62b538e6dd",
    );
  });

  it("uses the standing wall for both the jambs and the width limit", () => {
    const bow = "(-2900,0) arc (0,-2900) radius 2900 cw";
    const line = "(-2900,2000) (-2900,-2000)";
    const replaced = (old: string, now: string, width: number) => `plan "t" { units mm grid 0
wall id=old exterior thickness 300 status demolish { ${old} }
wall id=now exterior thickness 400 status new { ${now} }
door id=d at (-2900,0) width ${width} }`;
    for (const [old, now, width] of [
      [line, bow, 900],
      [bow, bow, 900],
      [bow, line, 5600],
    ] as const) {
      const ir = resolvePlan(replaced(old, now, width)).ir!;
      const door = ir.elements.find((e) => e.kind === "door") as RDoor;
      if (width === 5600) {
        const oldWall = ir.drawn!.walls.find((w) => w.id === "old")!;
        expect(oldWall.openings[0]!.jambs).toBe("radial");
        expect(openingCut(oldWall, oldWall.openings[0]!, new PointInterner())).not.toBeNull();
      }
      expect(door.host?.wallId).toBe("now");
      expect(door.jambs).toBe(now === bow ? "parallel" : undefined);
      expect(ir.walls[0]!.openings).toHaveLength(1);
      expect(ir.walls[0]!.openings[0]!.jambs).toBe(door.jambs);
    }
    for (const [now, w] of [
      [bow, 5450],
      ["(-2900,0) arc (-1900,-1000) radius 1000 cw", 1700],
    ] as const) {
      const d = compile(replaced(bow, now, w)).diagnostics.find((d) => d.code === "E_ARC_DOORWAY_WIDTH");
      expect(d?.message).toContain('"d"');
      expect(d?.span).toBeDefined();
    }
  });

  it("offers no nearer station for a chord wider than the inner diameter", () => {
    const src =
      'plan "P" { units mm grid 0 wall id=w exterior thickness 200 { (0,1000) arc (1000,0) radius 1000 cw major } opening id=o on w at 120% width 1900 }';
    const range = compile(src).diagnostics.find((d) => d.code === "E_ATTACH_POS_RANGE")!;
    expect(range.fixes ?? []).toEqual([]);
    const valid = src.replace("1900", "1600");
    const fix = compile(valid).diagnostics.find((d) => d.code === range.code)!.fixes!;
    expect(compile(applyFixes(valid, fix).output).errors).toEqual([]);
  });

  it("offers a pair only when its new chord fits the inner radius and the run", () => {
    const plan = (r: number, t: number, at: string) =>
      `plan "P" { units mm grid 0 wall id=w exterior thickness ${t} { (0,0) arc (${2 * r},0) radius ${r} cw } door on w at ${at} width 1300 }`;
    const hint = (s: string) =>
      lint(s)
        .find((d) => d.code === "W_LEAF_TOO_WIDE")!
        .hints!.join(" ");
    for (const s of [plan(800, 200, "50%"), plan(1000, 300, "1050")]) {
      const h = hint(s);
      expect(h).not.toMatch(/double|sliding|bifold/);
      const narrower = s.replace("1300", h.match(/to (\d+) mm or less/)![1]!);
      expect(compile(narrower).errors).toEqual([]);
      expect(lint(narrower).map((d) => d.code)).not.toContain("W_LEAF_TOO_WIDE");
    }
    const s = plan(1000, 300, "50%");
    const width = hint(s).match(/door double … width (\d+)/)![1]!;
    expect(width).toBe("1520");
    const fixed = s.replace("door on", "door double on").replace("1300", width);
    expect(compile(fixed).errors).toEqual([]);
    expect(lint(fixed).map((d) => d.code)).not.toContain("W_LEAF_TOO_WIDE");
  });

  it("finds a 93 mm pier at the narrow face and rechecks each suggested station", () => {
    const s =
      'plan "P" { units mm grid 0 wall id=w exterior thickness 300 { (-1000,0) arc (1000,0) radius 1000 cw } door id=a on w at 900 width 600 door id=b on w at 1731 width 600 }';
    const d = lint(s).find((d) => d.code === "W_OPENING_OVERLAP")!;
    expect(d.message).toContain("93 mm pier");
    expect(d.message).toContain("wall centreline");
    const moves = d.hints!.filter((h) => h.includes("on w at "));
    expect(moves.length).toBeGreaterThan(0);
    for (const hint of moves) {
      const fixed = s.replace(
        hint.startsWith("Move this") ? "on w at 1731" : "on w at 900",
        hint.match(/on w at [0-9.]+/)![0],
      );
      expect(compile(fixed).errors).toEqual([]);
      expect(lint(fixed).map((d) => d.code)).not.toContain(d.code);
    }
  });

  it("the suggested attachment clears the corner and the suggested width clears the end", () => {
    const body =
      'plan "P" { units mm grid 0 wall id=w exterior thickness 300 { (-2900,0) arc (0,-2900) radius 2900 cw } ';
    const bad = body + "wall partition thickness 100 { (0,-2900) (0,0) } door id=d on w at 120% width 900 }";
    const d = compile(bad).diagnostics.find((d) => d.code === "E_ATTACH_POS_RANGE")!;
    const fixed = applyFixes(bad, d.fixes!).output;
    expect(compile(fixed).errors).toEqual([]);
    expect(lint(fixed).map((d) => d.code)).not.toContain("W_DOOR_NEAR_CORNER");
    const free = body + "door id=d on w at 400 width 900 }";
    const warn = lint(free).find((d) => d.code === "W_OPENING_PAST_WALL_END")!;
    const width = warn.hints!.join(" ").match(/use width ([0-9.]+)/)![1]!;
    const narrower = free.replace("width 900", `width ${width}`);
    expect(compile(narrower).errors).toEqual([]);
    expect(lint(narrower).map((d) => d.code)).not.toContain(warn.code);
  });

  it("measures the corner and the meeting partition at the inner face", () => {
    const codes = (kind: string, at: number) =>
      lint(`plan "Corner" {
  units mm
  grid 0
  wall id=w exterior thickness 300 { (-2900,0) arc (0,-2900) radius 2900 cw }
  wall partition thickness 100 { (-2900,0) (0,0) }
  ${kind} on w at ${at} width 900
}`);
    const corner = codes("door", 750).find((d) => d.code === "W_DOOR_NEAR_CORNER");
    expect(corner?.message).toContain("259 mm");
    expect(corner?.hints?.[0]).toContain("44 mm");
    expect(codes("door", 794).some((d) => d.code === "W_DOOR_NEAR_CORNER")).toBe(false);
    expect(codes("opening", 660).some((d) => d.code === "W_OPENING_AT_JUNCTION")).toBe(true);
    expect(codes("opening", 660).find((d) => d.code === "W_OPENING_AT_JUNCTION")?.hints?.[0]).toContain("on w at 688");
    expect(codes("opening", 688).some((d) => d.code === "W_OPENING_AT_JUNCTION")).toBe(false);
  });

  it("a partition stopping in the outer half can leave a short nib without entering the opening", () => {
    const s =
      'plan "P" { units mm grid 0 wall id=w exterior thickness 300 { (-2900,0) arc (0,-2900) radius 2900 cw } wall id=p partition thickness 100 { (-3000,0) (-4200,0) } opening id=d on w at 520 width 900 }';
    expect(compile(s).errors).toEqual([]);
    const warning = (src: string) => lint(src).find((d) => d.code === "W_OPENING_AT_JUNCTION")?.message;
    expect(warning(s)).toContain("27 mm from the face");
    expect(warning(s.replace("at 520", "at 480"))).toContain("stands inside its span");
  });

  it("detects overlap on the narrow face and clears it after increasing separation", () => {
    const overlaps = (gap: number) =>
      lint(
        drum(`  door on drum at 1000 width 900\n  door on drum at ${1000 + gap} width 900`, "", 300, 2900).replace(
          "grid 50",
          "grid 0",
        ),
      ).filter((d) => d.code === "W_OPENING_OVERLAP");
    expect(overlaps(930)[0]?.message).toContain("22 mm");
    expect(overlaps(1500)).toEqual([]);
  });

  it("DXF rebuilds two parallel jambs from the serialized scene walls", () => {
    const src =
      'plan "P" {\n units mm\n grid 0\n wall id=w exterior thickness 200 { (-1000,0) arc (1000,0) radius 1000 cw }\n door on w at 50% width 900\n}';
    const scene = compile(src).scene!;
    expect(scene.walls![0]!.openings![0]!.jambs).toBe("parallel");
    const dxf = toDxf(JSON.parse(JSON.stringify(scene)));
    for (const x of [-450, 450])
      expect(dxf).toMatch(new RegExp(`A-WALL-EXTR\n100\nAcDbLine\n10\n${x}\n20\n[^\n]+\n11\n${x}\n`));
  });

  const cutJambs = (src: string, id: string): { door: RDoor; mids: Point[]; arc: Arc } => {
    const els = resolvePlan(src).ir!.elements;
    const door = els.find((e): e is RDoor => e.kind === "door" && e.id === id)!;
    const wall = els.find((e): e is RWall => e.kind === "wall" && e.id === door.host!.wallId)!;
    const cut = openingCut(wall, door, new PointInterner())!;
    const arc = door.host!.arc!;
    const mids = cut.flatMap((e) => {
      if (e.t !== "line") return [];
      // Intersect the jamb segment with the centreline independently of the door drawing.
      const dx = e.b.x - e.a.x,
        dy = e.b.y - e.a.y;
      const len = Math.hypot(dx, dy);
      const x = e.a.x - arc.center.x,
        y = e.a.y - arc.center.y;
      const foot = -(dx * x + dy * y) / len;
      const delta = Math.sqrt(arc.r ** 2 - ((dx * y - dy * x) / len) ** 2);
      const u = [foot - delta, foot + delta].find((v) => v >= 0 && v <= len)! / len;
      return [{ x: e.a.x + u * dx, y: e.a.y + u * dy }];
    });
    return { door, mids, arc: door.host!.arc! };
  };
  /** The drawn swings: each `arc` on the doors layer, centred on its hinge, from the leaf's tip to the far jamb. */
  const drawnSwings = (src: string) =>
    compile(src, { noCache: true })
      .scene!.nodes.filter((n) => n.layer === "doors" && n.prim.t === "arc")
      .map((n) => n.prim as Extract<SceneNode["prim"], { t: "arc" }>);
  const CASES: ReadonlyArray<readonly [string, string]> = [
    ["d1", drum("  door id=d1 on drum at 10% width 1000 swing in")],
    ["d2", drum("  door id=d2 on drum at 35% width 900 hinge right swing out")],
  ];

  for (const [id, src] of CASES) {
    it(`hinged ${id}: the drawn hinge is a jamb of the cut, on the centreline R`, () => {
      const { mids, arc } = cutJambs(src, id);
      const [swing] = drawnSwings(src);
      expect(Math.abs(dist(swing!.center, arc.center) - arc.r)).toBeLessThan(EPS);
      expect(Math.abs(dist(swing!.end, arc.center) - arc.r)).toBeLessThan(EPS);
      expect(Math.min(...mids.map((m) => dist(m, swing!.center)))).toBeLessThan(EPS);
      expect(Math.min(...mids.map((m) => dist(m, swing!.end)))).toBeLessThan(EPS);
      // A leaf is straight: it closes along the chord, so it is as long as the chord.
      expect(swing!.r).toBeCloseTo(dist(swing!.center, swing!.end), 9);
    });

    it(`hinged ${id}: the model's swing (lint, symmetry, repair, 3D) IS the drawn one (card ARC1b)`, () => {
      // Until ARC1b the model kept the tangent construction: its hinge stood `w/2` along the tangent
      // at the doorway, off the drawn leaf by about `w²/8R` across. Now the two are one construction.
      const { door, mids } = cutJambs(src, id);
      const [leaf] = doorLeaves(door);
      const [swing] = drawnSwings(src);
      expect(leaf!.hinge).toEqual(swing!.center);
      expect(leaf!.farJamb).toEqual(swing!.end);
      expect(leaf!.leafEnd).toEqual(swing!.start);
      expect(leaf!.radius).toBe(swing!.r);
      expect(leaf!.sweep).toBe(swing!.sweep);
      expect(doorSwing(door)).toEqual(leaf);
      // The hinge is a jamb of the cut, not the tangent's point `w/2` from the doorway.
      expect(Math.min(...mids.map((m) => dist(m, leaf!.hinge)))).toBeLessThan(EPS);
      const d = segmentDirAt(door.host!, door.at);
      const s = door.hinge === "left" ? -1 : 1;
      const tangentHinge = { x: door.at.x + d.x * s * (door.width / 2), y: door.at.y + d.y * s * (door.width / 2) };
      expect(dist(leaf!.hinge, tangentHinge)).toBeGreaterThan(1);
      expect(leaf!.radius).toBeCloseTo(door.width, 8);
    });
  }

  it("double: each drawn leaf hinges on its own jamb and the pair closes on one line", () => {
    const src = drum("  door id=d3 double on drum at 70% width 1600");
    const { mids } = cutJambs(src, "d3");
    const [a, b] = drawnSwings(src);
    for (const sw of [a!, b!]) expect(Math.min(...mids.map((m) => dist(m, sw.center)))).toBeLessThan(EPS);
    expect(a!.end).toEqual(b!.end);
    // Measured as drawn (card ARC1b): the model's two leaves are the drawn two.
    const leaves = doorLeaves(cutJambs(src, "d3").door);
    expect(leaves.map((l) => [l.hinge, l.farJamb, l.leafEnd, l.radius, l.sweep])).toEqual(
      [a!, b!].map((s) => [s.center, s.end, s.start, s.r, s.sweep]),
    );
    // The two hinges and the shared far jamb are collinear (the chord between the jambs).
    const u = { x: a!.end.x - a!.center.x, y: a!.end.y - a!.center.y };
    const v = { x: b!.center.x - a!.center.x, y: b!.center.y - a!.center.y };
    expect(Math.abs(u.x * v.y - u.y * v.x) / Math.hypot(u.x, u.y)).toBeLessThan(EPS);
  });

  for (const kind of ["door", "opening"]) {
    it(`${kind} keeps width separate when the literal touches the keyword`, () => {
      const src = drum(`  ${kind} on drum at 20% width(1800)head 2000`, "", 200, 1000).replace("grid 50", "grid 0");
      const ds = compile(src, { noCache: true }).diagnostics;
      expect(ds.map((d) => d.code)).toEqual(["E_ARC_DOORWAY_WIDTH"]);
      const fixed = applyFixes(src, ds[0]!.fixes!).output;
      expect(fixed).toBe(src.replace("width(1800)", "width 1799"));
      expect(compile(fixed, { noCache: true }).diagnostics).toEqual([]);
    });

    it(`${kind} must cross the inner circle, even at the last millimetre`, () => {
      const plan = (w: number) =>
        drum(`  ${kind} on drum at 20% width ${w}`, "", 200, 1000).replace("grid 50", "grid 0");
      for (const width of [1800, 1801]) {
        const d = compile(plan(width)).diagnostics.find((d) => d.code === "E_ARC_DOORWAY_WIDTH");
        expect(d?.span).toBeDefined();
        expect(d?.message).toContain("width 1799");
        const fixed = applyFixes(plan(width), d!.fixes!).output;
        expect(fixed).toBe(plan(1799));
        expect(compile(fixed).errors).toEqual([]);
      }
      expect(compile(plan(1799)).errors).toEqual([]);
    });
  }

  it("the door's and the cased opening's covers are the cut's sector, concentric", () => {
    const src = drum("  door id=d1 on drum at 10% width 1000\n  opening id=o1 on drum at 40% width 1200");
    const nodes = compile(src, { noCache: true }).scene!.nodes.filter(
      (n) => n.layer === "doors" || n.layer === "openings",
    );
    const covers = nodes.filter((n) => n.prim.t === "path" && n.paint.stroke === undefined);
    expect(covers).toHaveLength(2);
    for (const c of covers) {
      const radii = arcsOf(c)
        .map((a) => a.r)
        .sort((x, y) => x - y);
      expect(radii[0]).toBeCloseTo(3000 - 125, 9);
      expect(radii[radii.length - 1]).toBeCloseTo(3000 + 125, 9);
      for (const a of arcsOf(c)) expect(dist(a.center, { x: 3000, y: 3000 })).toBeLessThan(1e-6);
    }
  });
});

suite("the symmetry fact on the plans ARC1b corrects: the groups hold, exactness may flip", () => {
  // Every group below is `main`'s (96623350, before card ARC1b), measured with these very plans, and so
  // is each `exact` noted `true` there: a tangent jamb `at ± d·w/2` at a curve's axis-aligned station
  // is on the half-millimetre lattice, a jamb of the cut (`cos`/`sin` of the span's ends) is not, so the
  // layer is now compared at `fmt4` precision (ruling RM-D89, ADR 0023's amendment). Numbers may move (the
  // centre, below); the group, axis, elements and every `hand` must not.
  const groups = (src: string, dir?: string) => {
    const s = describe(src, { ...(dir ? { world: worldFor(dir) } : {}), facts: ["symmetry"] }).symmetry!;
    return {
      groups: [s.layers.shell!.group, s.layers.rooms!.group, s.layers.full!.group],
      exact: s.layers.full!.exact,
    };
  };
  const PLANS: ReadonlyArray<readonly [string, string, string, string]> = [
    // `full.exact` was true on main for all six.
    ["examples/hillside-villa.arch", "C1", "C1", "C1"],
    ["examples/library.arch", "C1", "C1", "C1"],
    ["test/defect-corpus/annotation-collisions/radius-over-label.arch", "D2", "D4", "C1"],
    ["test/defect-corpus/annotation-collisions/radius-over-label.clean.arch", "D2", "D4", "C1"],
    ["test/defect-corpus/annotation-collisions/radius-over-piece.arch", "D2", "D4", "C1"],
    ["test/defect-corpus/annotation-collisions/radius-over-piece.clean.arch", "D2", "D4", "C1"],
  ];
  for (const [path, shell, rooms, full] of PLANS) {
    it(path, () => {
      expect(groups(readFileSync(path, "utf8"), dirname(path))).toEqual({ groups: [shell, rooms, full], exact: false });
    });
  }

  // Mirrored pairs on the drum, so the full layer has an axis to keep: `[body, full group, main's exact]`.
  const PAIRS: ReadonlyArray<readonly [string, string, boolean]> = [
    ["  window id=w1 on drum at 12.5% width 1600\n  window id=w2 on drum at 37.5% width 1600", "D1", false],
    ["  opening id=o1 on drum at 10% width 1200\n  opening id=o2 on drum at 40% width 1200", "D1", false],
    ["  door id=d1 double on drum at 0% width 1600\n  door id=d2 double on drum at 50% width 1600", "D2", true],
    [
      "  door id=d1 on drum at 12.5% width 900 hinge left swing in\n  door id=d2 on drum at 37.5% width 900 hinge right swing in",
      "D1",
      false,
    ],
    ["  window id=w1 on drum at 25% width 1600", "D1", true],
  ];
  for (const [body, full, wasExact] of PAIRS) {
    it(`a mirrored pair keeps its axis: ${body.trim().split("\n")[0]} (main's exact: ${wasExact})`, () => {
      expect(groups(drum(body))).toEqual({ groups: ["D2", "D4", full], exact: false });
    });
  }
});

suite("ARC1b moves a symmetry fact's numbers, never its group, axis or elements (ruling RM-D89)", () => {
  // Mirrored pairs on a drum (review round 1 of #1027). Every `group`, `axis` and `elements` below is
  // `main`'s (96623350), and so is `wasCentre`; `centre` is the value now. The centre is measured off
  // the layer's points (the box midpoint the verified elements share), and on main a tangent jamb or
  // a leaf hung off it stood outside the drum and pulled it off the drum's true centre (1300, 1300).
  const pavilion = (R: number, t: number, body: string): string =>
    `plan "g" {\n  units mm\n  grid 50\n  wall id=drum exterior thickness ${t} {\n    (${2 * R},${R})\n    arc (0,${R}) radius ${R}\n    arc (${2 * R},${R}) radius ${R}\n  }\n  room id=r circle at (${R},${R}) radius ${R} label "Pavilion" uses living\n${body}\n}`;
  const ROT = [{ rotate: 0 }, { rotate: 180, mirror: "x" }];
  const MIR = [{ rotate: 0 }, { rotate: 0, mirror: "x" }];
  const CASES: ReadonlyArray<{
    R: number;
    body: string;
    group: string;
    axis: string;
    elements: unknown[];
    wasCentre: { x: number; y: number };
    centre: { x: number; y: number };
  }> = [
    {
      R: 1300,
      body: "  door id=d1 on drum at 5% width 800 hinge left swing out\n  door id=d2 on drum at 95% width 800 hinge right swing out",
      group: "D1",
      axis: "y",
      elements: ROT,
      wasCentre: { x: 1335.9551, y: 1300 },
      centre: { x: 1300, y: 1300 },
    },
    {
      R: 1300,
      body: "  door id=d1 on drum at 20% width 800 hinge left swing in\n  door id=d2 on drum at 30% width 800 hinge right swing in",
      group: "D1",
      axis: "x",
      elements: MIR,
      wasCentre: { x: 1300, y: 1004.9855 },
      centre: { x: 1300, y: 1040.9437 },
    },
    {
      R: 1300,
      body: "  window id=w1 casement on drum at 20% width 800 hinge left\n  window id=w2 casement on drum at 30% width 800 hinge right",
      group: "D1",
      axis: "x",
      elements: MIR,
      wasCentre: { x: 1300, y: 1264.0449 },
      centre: { x: 1300, y: 1300 },
    },
    {
      R: 3000,
      body: "  door id=d1 on drum at 5% width 1700 hinge left swing out\n  door id=d2 on drum at 95% width 1700 hinge right swing out",
      group: "D1",
      axis: "y",
      elements: ROT,
      wasCentre: { x: 3059.3968, y: 3000 },
      centre: { x: 3000, y: 3000 },
    },
  ];
  for (const c of CASES) {
    it(`${c.body.trim().split("\n")[0]} on R${c.R}: centre (${c.wasCentre.x}, ${c.wasCentre.y}) → (${c.centre.x}, ${c.centre.y})`, () => {
      const full = describe(pavilion(c.R, 200, c.body), { facts: ["symmetry"] }).symmetry!.layers.full!;
      expect(full).toEqual({ group: c.group, axis: c.axis, centre: c.centre, elements: c.elements, exact: false });
    });
  }
});

suite("Ruling B: the thickness figures read the tangent leaves too (review round 1 of #1027)", () => {
  // A room overrunning a shell with a bay, `dims auto all`, a door on the bay. The thickness figure
  // "250" is re-stationed off every door's swing. With the door's point beside the arc (before RM9.520)
  // reading the cut's leaves moved it from x 1283.85 to 1291.25 (13 of 4,032 such variants moved, by up
  // to 40 mm). On the arc the door at 9200 reaches it by neither reading; the one at 9350, below,
  // does by both. The north window gives the north facade an openings chain, so the figure stays on
  // the floor side of the north wall, where the swing can move it (card SR7.38 writes a figure outside a wall whose facade carries no chain; the
  // plan without the window would pin that instead). The digest is this plan's SVG on `main`
  // (`d8931dec`), re-taken by RM9.520.
  const CE1 = `plan "ce" {
  units mm
  grid 50
  paper A3 landscape
  scale 1:100
  dims auto all
  wall id=c exterior thickness 250 { (0,0) (6000,0) arc (6000,6000) radius 3000 ccw (0,6000) (0,0) close }
  room id=r at (0,0) size 6000x6000 label "Hall" at (3000,300) uses living
  door id=d1 on c at 9200 width 1200 swing in
  window id=wt at (4500,0) width 600 wall c
}
`;
  it("its SVG is the pinned one, byte for byte", () => {
    expect(sha256(compile(CE1, { noCache: true }).svg)).toBe(
      // RM9.630: parallel jambs on curved doorways (was 15d02725).
      "f028ca3f1e04073fefe3da9ba91a0b4e0d7ef8ab01260abc44dea91d4cfb642d", // RM9.621: the wall-thickness figures leave the floor for one line of words (was ef5dd608). RM9.520: the door on the bay moves onto its arc, and the "250" figure with it (was ed30c818). net room stamps and basis note (was 601e400c); SR7.38 review M1 (was 94d5368d, the plan without its north window): main's SVG of this plan
    );
  });

  it("the door's swing moves the figure along the north wall's floor side", () => {
    const figure = (src: string) => {
      // Where the line of words (card RM9.621) has no place, so the figure is drawn.
      const n = compile(noLine(src), { noCache: true }).scene!.nodes.find(
        (x) => x.layer === "dims" && x.prim.t === "text" && x.prim.value === "250",
      );
      return n?.prim.t === "text" ? n.prim.at : undefined;
    };
    // RM9.520: with the door on its arc the swing at 9200 no longer reaches the figure (it was 1283.85
    // against 1291.25 without a door), so this one stands where it does. Read off the cut's leaves in
    // place of the tangent ones, the figure would be at 1272.14, so this value tells those two apart too.
    const withDoor = figure(CE1.replace("door id=d1 on c at 9200", "door id=d1 on c at 9350"))!;
    const without = figure(CE1.replace("  door id=d1 on c at 9200 width 1200 swing in\n", ""))!;
    expect(withDoor.x).toBeCloseTo(1242.08, 2);
    expect(without.x).toBe(1291.25);
    // Both inside the room, below the north wall's inner face (y 125).
    for (const p of [withDoor, without]) expect(p.y).toBeGreaterThan(125);
  });
});
