/**
 * `arc` edges inside a `room polygon` ring (card ARC2, `archlang-lab/plans/arc2-room-arcs.md` §4).
 *
 * ## The byte-identity law
 *
 * A plan with no `arc` in a room ring renders, describes, lints and diagnoses exactly as before the
 * form existed. Each digest is {@link allStoreysDigestWithDiagnostics} (every storey's SVG,
 * `describe()`, `lint()` and `compile().diagnostics`, since the form reaches the resolver),
 * **measured against `src/` at `ececc428`** (`refactor/arc2-room-ring-seam`, the tree this form is
 * built on; `main` at `64875946` is the same tree), extracted by `git archive` and its own copy of this digest body run against it. The set
 * is every plan of `examples/` and `test/fixtures/`: none writes an arc in a room ring, and none
 * moved. When measured, `examples/accessible.arch`'s row equalled the one
 * `wall-status-byte-identity.test.ts` held. Both laws read one row now (`test/corpus-digests/whole.ts`),
 * so that is history, not a check.
 *
 * Beyond these pins, the PR's corpus sweep (695 sources: these directories, `test/recovery-corpus`,
 * `eval/`, and every `arch` fence of `docs/`, `README.md` and `spec.llm.md`) hashed SVG, diagnostics,
 * DXF, ASCII, `describe()`, `lint()` under every profile, Plan JSON, the step count and the 3D
 * scene, warnings and mesh: 0 of 10,110 moved, and a planted change moved rows, so it can fail.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */

// Room labels now use net area. Restoring the previous stamps and sheet note recovers the preceding drawing pins.
import { resolveAll } from "../src/resolve-full.js";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import {
  applyFixes,
  compile,
  describe as describePlan,
  format,
  lint,
  type PlanJson,
  planFromJson,
  planToJson,
  resolvePlan,
  toDxf,
  validateIntent,
} from "../src/index.js";
import type { RRoom } from "../src/ir.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { link } from "../src/import.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { makeVirtualWorld } from "../src/world.js";
import { roomAreaMm2 } from "../src/geometry/room-ring.js";
import { polygonArea, polygonLabelPoint } from "../src/geometry/polygon.js";
import { ringWithArcs } from "../src/geometry/polygon-extra.js";
import { loopWinding } from "../src/geometry/band.js";
import { clearNetAreaMemo, memoRoomNetAreaMm2, withNetAreaBudget } from "../src/analyze/net-area-memo.js";
import { ROOM_ARC_FULL_STEP_RADIUS_MM, ROOM_ARC_MAX_SAG_MM } from "../src/elements/room.js";
import { ROOM_CONTAINMENT_SLACK_MM } from "../src/analyze/rooms.js";
import { type CompilerApi, allStoreysDigestWithDiagnostics, sha256 } from "./helpers/byte-identity-digest.js";
import { WHOLE } from "./corpus-digests/whole.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: CompilerApi = { compile, describe: describePlan, lint };

/**
 * SHA-256 of `test/floor-unassigned/bay-bungalow-arc-living.arch`'s Plan JSON and DXF, an arc room
 * through both, measured when the canonical ring landed (review round 1). A move is a finding.
 * The DXF was re-taken once, when the overall chain stopped ending at the living room's arc apex:
 * its vertical overall DIMENSION reads 12250 (outer face -125 to 12125) where it read 12858.81,
 * and nothing else in the file moved.
 * The Plan JSON was re-taken once, when the ring's quarter points became exact (card SR8.1): the
 * living room's bay apex, its arc's 270° point, reads `floor_polygon` x 3900 (the arc's centre x)
 * where it read 3899.9999999999995 (`Math.cos(3π/2)` is not 0). Putting the old x back into the
 * new payload reproduces the old pin `7a05624e…5b33`; nothing else moved, and the DXF did not.
 * The DXF was re-taken by card RM4.3: every `LAYER` record carries its lineweight (group 370);
 * without that pair it reproduces the old pin `074645f2…d00c`. Re-taken again for the HEADER's
 * `$LWDISPLAY` 1; without that pair it is the previous pin `93fcad61…`.
 * The DXF was re-taken by card RM4.3d, when it became a complete AutoCAD 2000 file: with its handles,
 * owners, subclass markers and the added tables, rows, sections and `$HANDSEED` removed (table counts
 * recounted), it reproduces the previous pin `73f3984a…4988`.
 * Re-taken by card RM4.3b: each pattern HATCH carries its definition lines, its own lineweight (370) and
 * the SVG's scale (41). With each HATCH's 370 removed, 41 set back to 1, 52 to 0 and 78 to 0 without its
 * lines (every hatch here is scale 1, angle 0), it reproduces the previous pin `326eeb6b…`.
 * Re-taken by card RM4.3f: the reserved blocks' BLOCK and ENDBLK moved from `A-WALL-EXTR` to layer `0`;
 * with that undone it reproduces the previous pin `90e952c9…` (`test/dxf-pin-projection.test.ts`).
 */
// RM9.775 (RM-D400): the exported plan now includes the explicit `north up` in the bay fixture.
// RM9.995, RM9.989, RM9.1024 (owner-approved re-pin, was 484789de on main at dc4a7fdfd): the export gained
// the optional keys `defaults`, `on` and `circle`. Proof against main's own export of this fixture: with
// those keys stripped the document is byte for byte main's.
const PLAN_JSON_PIN = "f9a8366465f8f76a4852e7e7bdb7364049fb19f74fa1d51c5a5f00322f7c82c5";
// RM9.45: net stamps and updated note (was 34709126); the Bay Bungalow sheet gained one area-basis note (was 6d9f136e; dxf-pin-projection.test.ts).
// RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was ac4d7047).
const DXF_PIN = "f1f6a9396c0b6a06cd83b7697dddb42d57bf6429b059abe1ccac509f9e95f916"; // RM9.641: omit window masks and retain ARC angles (was e00775b9). RM4.2 (J18): a cased opening is a block, at the point RM9.520 moves onto the wall's line; with its blocks taken off it is the previous digest (was 4b58f405). RM9.536: no line across a doorway; extents and view; with that undone it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 59907e7a). RM9.520: the opening on the bay moves 22 mm onto its arc (was 59907e7a). RM9.299: fridge redrawn (was b08eaba3). net room stamps and basis note (was 34709126)

/** An `arc` clause inside a `room … polygon` statement (one line, as every corpus room is written). */
const ARC_IN_RING = /\broom\b[^\n]*\bpolygon\b[^\n]*\barc\s*\(/;

/** Measured at `ececc428` (see the header). */
const BASELINE: [string, string][] = WHOLE.rows([
  "examples/accessible.arch",
  "examples/aquarium.arch",
  "examples/attached.arch",
  "examples/bungalow.arch",
  "examples/classroom-block.arch",
  "examples/clinic.arch",
  "examples/corner-cafe.arch",
  "examples/courtyard-family.arch",
  "examples/courtyard-house.arch",
  "examples/furnished-flat.arch",
  "examples/gallery-l.arch",
  "examples/garden-house.arch",
  "examples/garden-loft.arch",
  "examples/hexagon-pavilion.arch",
  "examples/hillside-villa.arch",
  ["examples/imports.arch", WHOLE.of("examples/imports.arch (no world)")],
  "examples/knob-flat.arch",
  "examples/laneway-house.arch",
  "examples/lib/doors.arch",
  "examples/lib/fixtures.arch",
  "examples/lib/furniture.arch",
  "examples/library.arch",
  "examples/materials.arch",
  "examples/museum-wing.arch",
  ["examples/museum-wings.arch", WHOLE.of("examples/museum-wings.arch (no world)")],
  "examples/museum.arch",
  "examples/one-room.arch",
  "examples/parametric.arch",
  "examples/practice-office.arch",
  "examples/relational.arch",
  "examples/remodel.arch",
  "examples/sheet-notes.arch",
  "examples/showcase/garden-courtyard.arch",
  "examples/studio.arch",
  "examples/terrace-row.arch",
  "examples/themed.arch",
  "examples/tiny-house.arch",
  "examples/townhouse.arch",
  "examples/transit-hall.arch",
  "examples/turning-stair.arch",
  "examples/two-bed.arch",
  "examples/two-storey.arch",
  "test/fixtures/axes-grid.arch",
  "test/fixtures/chain30.arch",
  "test/fixtures/corner-window/corner-window.arch",
  "test/fixtures/dense-bays.arch",
  "test/fixtures/dense-office.arch",
  "test/fixtures/diff-a.arch",
  "test/fixtures/diff-b.arch",
  "test/fixtures/diff-circ-a.arch",
  "test/fixtures/diff-circ-b.arch",
  "test/fixtures/gaps/gaps.arch",
  "test/fixtures/lock-before.arch",
  "test/fixtures/lock-partition-moved.arch",
  "test/fixtures/lock-window-moved.arch",
  "test/fixtures/off-path-bypass.arch",
  "test/fixtures/schedule-sheet.arch",
  "test/fixtures/section/marks.arch",
  "test/fixtures/shared-grid/shared-grid.arch",
  "test/fixtures/sheet-text/sheet-text.arch",
  "test/fixtures/slab-clear/levels.arch",
  "test/fixtures/slab-clear/single.arch",
  "test/fixtures/star30.arch",
  "test/fixtures/storeys-eaves-overflow.arch",
  "test/fixtures/wall-closure/annex-garage.arch",
  "test/fixtures/wall-closure/annex-porch.arch",
  "test/fixtures/wall-closure/not-boundary-wall.arch",
  "test/fixtures/wall-closure/not-fence.arch",
  "test/fixtures/wall-closure/not-free-standing.arch",
  "test/fixtures/wall-closure/not-garden-wall.arch",
  "test/fixtures/wall-closure/not-parapet.arch",
  "test/fixtures/wall-closure/not-roof-terrace.arch",
  "test/fixtures/wall-closure/open-ring.arch",
  "test/fixtures/window-kinds/window-kinds.arch",
  "test/fixtures/zones-levels.arch",
  "test/fixtures/zones-wings.arch",
]);

suite("arc edges in a room ring — the byte-identity law", () => {
  it.each(BASELINE)(
    "%s: the payload is the one measured before the form existed",
    (path, digest) => {
      const src = readFileSync(join(ROOT, path), "utf8");
      expect(ARC_IN_RING.test(src)).toBe(false);
      expect(allStoreysDigestWithDiagnostics(API, src)).toBe(digest);
    },
    30_000,
  );
});

const plan = (...body: string[]): string => ['plan "A" {', "  units mm", ...body, "}"].join("\n");
const roomOf = (src: string, id: string): RRoom => {
  const { ir, diagnostics } = resolvePlan(src);
  expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return ir!.elements.find((e): e is RRoom => e.kind === "room" && e.id === id)!;
};
const codes = (src: string): string[] => compile(src).diagnostics.map((d) => d.code ?? "");
const lintCodes = (src: string): string[] => lint(src).map((d) => d.code ?? "");

/** A semicircle on the chord (0,0)–(4000,0): the closing edge curved, the repeated vertex dropped. */
const SEMICIRCLE = plan('  room id=s polygon (0,0) (4000,0) arc (0,0) radius 2000 cw label "Apse"');
/** A 4000 square with a semicircle on its east side. */
const BOWED = plan('  room id=b polygon (0,0) (4000,0) arc (4000,4000) radius 2000 cw (0,4000) label "Bow"');

suite("the exact floor", () => {
  it("a semicircle's area is πR²/2 in closed form, not its tessellation's chordal figure", () => {
    const r = roomOf(SEMICIRCLE, "s");
    const exact = (Math.PI * 2000 * 2000) / 2;
    expect(Math.abs(roomAreaMm2(r) - exact) / exact).toBeLessThan(1e-9);
    expect(polygonArea(r.poly!)).toBeLessThan(exact - 1000);
    // The ring is closed by its arc: two vertices, two edges, no repeated first vertex.
    expect(r.edges!.map((e) => e.t)).toEqual(["line", "arc"]);
    const s = describePlan(SEMICIRCLE).rooms[0]!;
    expect(s.area_m2).toBe(6.28);
    expect(s.floor_polygon).toEqual([
      { x: 0, y: 0 },
      { x: 4000, y: 0 },
    ]);
    expect(s.floor_arcs).toEqual([
      { from: { x: 4000, y: 0 }, to: { x: 0, y: 0 }, center: { x: 2000, y: 0 }, r: 2000, sweep: Math.PI },
    ]);
    // The bulge is south of the chord (clockwise on the sheet, travelling west): the extent is exact.
    expect([r.at, r.size]).toEqual([
      { x: 0, y: 0 },
      { w: 4000, h: 2000 },
    ]);
    expect(compile(SEMICIRCLE).svg).toContain("6.3 m²");
  });

  it("a square bowed by a semicircle is its square plus πR²/2, and is drawn with a true arc", () => {
    const r = roomOf(BOWED, "b");
    const exact = 16_000_000 + (Math.PI * 2000 * 2000) / 2;
    expect(Math.abs(roomAreaMm2(r) - exact) / exact).toBeLessThan(1e-9);
    expect(describePlan(BOWED).rooms[0]!.area_m2).toBe(22.28);
    expect(compile(BOWED).svg).toMatch(/<path d="M 0,0 L 4000,0 A 2000 2000 0 0 1 [^"]*" fill=/);
    expect(r.size).toEqual({ w: 6000, h: 4000 });
  });

  it("charges the tessellation it builds to the step meter", () => {
    const steps = (src: string): number => {
      const world = makeVirtualWorld({});
      return evaluationSteps(
        resolveAll(link(parse(src, BUILTIN_REGISTRY).plan!, world, BUILTIN_REGISTRY).plan, BUILTIN_REGISTRY, world),
      );
    };
    const straight = plan("  room id=s polygon (0,0) (4000,0) (2000,-2000)");
    expect(Number.isFinite(steps(SEMICIRCLE))).toBe(true);
    expect(steps(SEMICIRCLE)).toBeGreaterThan(steps(straight));
  });

  it("re-emits the clause through `arch fmt`, a fixed point", () => {
    const once = format(BOWED);
    expect(once).toContain("arc (4000, 4000) radius 2000 cw");
    expect(format(once)).toBe(once);
    expect(compile(once).svg).toBe(compile(BOWED).svg);
  });
});

suite("turned and mirrored (D4)", () => {
  const placed = (xf: string): string =>
    plan(
      "  component apse() {",
      '    room id=s polygon (0,0) (4000,0) (4000,3000) arc (0,3000) radius 2000 cw label "Apse"',
      "  }",
      `  place apse() as g at (20000,20000)${xf}`,
    );
  const factsOf = (xf: string) => {
    const src = placed(xf);
    const s = describePlan(src).rooms[0]!;
    return {
      area: s.area_m2,
      net: s.net_area_m2,
      arcs: s.floor_arcs!.map((a) => ({ r: a.r, sweep: a.sweep })),
      diagnostics: compile(src).diagnostics.map((d) => d.code),
      lint: lintCodes(src),
    };
  };
  const base = factsOf("");
  for (const rot of [0, 90, 180, 270])
    for (const mirror of ["", " mirror x"]) {
      it(`rotate ${rot}${mirror}: the same area, arc, diagnostics and lint, its sweep flipped by a mirror only`, () => {
        const f = factsOf(`${rot ? ` rotate ${rot}` : ""}${mirror}`);
        expect(f.area).toBe(base.area);
        expect(f.net).toBe(base.net);
        expect(f.arcs.map((a) => a.r)).toEqual(base.arcs.map((a) => a.r));
        expect(f.arcs.map((a) => a.sweep)).toEqual(base.arcs.map((a) => (mirror ? -a.sweep : a.sweep)));
        expect(f.diagnostics).toEqual(base.diagnostics);
        expect(f.lint).toEqual(base.lint);
      });
    }
});

/** Two rooms either side of an R9000 curved partition (the plan the W_BOUNDARY_NO_WALL case reads). */
const PARTITION_BODY = (indent: string): string[] =>
  [
    "wall id=shell exterior thickness 200 { (0,0) (16000,0) (16000,12000) (0,12000) close }",
    "wall partition thickness 100 { (0,6000) arc (16000,6000) radius 9000 cw }",
    'room id=n polygon (0,0) (16000,0) (16000,6000) arc (0,6000) radius 9000 ccw label "Office" uses office',
    'room id=s polygon (0,6000) arc (16000,6000) radius 9000 cw (16000,12000) (0,12000) label "Bedroom" uses bedroom',
    "door on shell at 2000 width 900",
  ].map((l) => indent + l);

const adjacency = (src: string): Array<[string, string[]]> =>
  describePlan(src).rooms.map((r) => [r.id, [...r.adjacent].sort()]);

suite("rooms that share a curve share its vertices: no overlap, and adjacent (canonical ring)", () => {
  it("the R9000 partition's two rings hold the same vertices along it, bit for bit", () => {
    const src = plan(...PARTITION_BODY("  "));
    const n = roomOf(src, "n").poly!;
    const s = roomOf(src, "s").poly!;
    const key = (p: { x: number; y: number }): string => `${p.x}|${p.y}`;
    const shared = n.filter((p) => s.some((q) => key(q) === key(p)));
    // Both arc ends and every interior vertex (at k · 7.5° about the centre).
    expect(shared.length).toBe(roomOf(src, "n").poly!.length - 2);
    expect(compile(src).diagnostics).toEqual([]);
  });

  for (const at of ["(0,0)", "(20000,20000)", "(12345,6789)", "(-7000,300)"])
    for (const rot of ["", " rotate 90", " rotate 180", " rotate 270"])
      for (const mirror of ["", " mirror x"]) {
        it(`placed at ${at}${rot}${mirror}: no diagnostic, and the two rooms adjacent`, () => {
          const src = plan(
            "  component u() {",
            ...PARTITION_BODY("    "),
            "  }",
            `  place u() as g at ${at}${rot}${mirror}`,
          );
          expect(compile(src).diagnostics).toEqual([]);
          expect(adjacency(src)).toEqual([
            ["g.n", ["g.s"]],
            ["g.s", ["g.n"]],
          ]);
        });
      }

  it("one room against two on the other side of an R10000 curve, split on it at the apex", () => {
    const src = plan(
      "  wall id=shell exterior thickness 200 { (0,0) (16000,0) (16000,12000) (0,12000) close }",
      "  wall id=p partition thickness 100 { (0,6000) arc (16000,6000) radius 10000 cw }",
      "  wall id=q partition thickness 100 { (8000,0) (8000,2000) }",
      '  room id=nw polygon (0,0) (8000,0) (8000,2000) arc (0,6000) radius 10000 ccw label "Office" uses office',
      '  room id=ne polygon (8000,0) (16000,0) (16000,6000) arc (8000,2000) radius 10000 ccw label "Study" uses office',
      '  room id=s polygon (0,6000) arc (16000,6000) radius 10000 cw (16000,12000) (0,12000) label "Bedroom" uses bedroom',
      "  door on shell at 2000 width 900",
    );
    expect(codes(src)).not.toContain("W_ROOM_OVERLAP");
    expect(adjacency(src)).toEqual([
      ["nw", ["ne", "s"]],
      ["ne", ["nw", "s"]],
      ["s", ["ne", "nw"]],
    ]);
  });

  it("a curve one room splits in two arcs and the other writes as one is no overlap", () => {
    const src = plan(
      "  wall id=shell exterior thickness 200 { (0,0) (16000,0) (16000,12000) (0,12000) close }",
      "  wall id=p partition thickness 100 { (0,6000) arc (16000,6000) radius 10000 cw }",
      '  room id=n polygon (0,0) (16000,0) (16000,6000) arc (0,6000) radius 10000 ccw label "Office" uses office',
      '  room id=s polygon (0,6000) arc (2000,4000) radius 10000 cw arc (16000,6000) radius 10000 cw (16000,12000) (0,12000) label "Bedroom" uses bedroom',
      "  door on shell at 2000 width 900",
    );
    expect(codes(src)).not.toContain("W_ROOM_OVERLAP");
    expect(adjacency(src)).toEqual([
      ["n", ["s"]],
      ["s", ["n"]],
    ]);
  });

  it("a half-annulus sharing its inner arc with a `room circle`, and dims auto's two radii", () => {
    const src = plan(
      "  dims auto",
      "  wall exterior thickness 200 { (2000,5000) arc (8000,5000) radius 3000 cw arc (2000,5000) radius 3000 cw }",
      '  room id=drum circle at (5000,5000) radius 3000 label "Drum" uses living',
      '  room id=amb polygon (0,5000) arc (10000,5000) radius 5000 cw (8000,5000) arc (2000,5000) radius 3000 ccw label "Ambulatory" uses hall',
    );
    expect(compile(src).diagnostics).toEqual([]);
    expect(adjacency(src)).toEqual([
      ["drum", ["amb"]],
      ["amb", ["drum"]],
    ]);
    // One leader per (centre, radius): the wall's R3000 (the room's inner arc shares it), the room's R5000.
    const svg = compile(src).svg;
    expect(svg.match(/>R3000</g)).toHaveLength(1);
    expect(svg.match(/>R5000</g)).toHaveLength(1);
  });
});

suite("readers of the summary follow the curve", () => {
  /** A crescent: two arcs between two vertices, its box centre off its floor. */
  const CRESCENT = plan('  room id=c polygon (0,0) arc (4000,0) radius 2000 cw arc (0,0) radius 2100 ccw label "Moon"');

  it("the naming point of a two-vertex crescent is on its floor, never its box centre", () => {
    const s = describePlan(CRESCENT).rooms[0]!;
    const edges = roomOf(CRESCENT, "c").edges!;
    const pt = polygonLabelPoint(ringWithArcs(s.floor_polygon, s.floor_arcs));
    expect(loopWinding(edges, pt)).not.toBe(0);
    expect(loopWinding(edges, { x: s.bbox.x + s.bbox.w / 2, y: s.bbox.y + s.bbox.h / 2 })).toBe(0);
  });

  it("an intent's roomDimensions refuses an arc-edged room: no single width or depth", () => {
    const bath = plan(
      '  room id=bath polygon (0,0) arc (6000,0) radius 3000 cw (6000,3000) (0,3000) label "Bath" uses bath',
    );
    const r = validateIntent(bath, { roomDimensions: [{ room: "Bath", depthMm: { max: 3500, source: "x" } }] });
    expect(r.ok).toBe(false);
    expect(r.measures!.map((m) => [m.path, m.reason, m.pass])).toEqual([
      ["/roomDimensions/0/depthMm", "room-not-rectangular", false],
    ]);
  });
});

suite("bounded and pinned", () => {
  it("a bulge's centre past the modelling range is E_OUT_OF_RANGE, even with its vertices in range", () => {
    const d = compile(
      plan("  room id=f polygon (0,0) (1000,0) arc (1000,1000) radius 40000000 cw (0,1000)"),
    ).diagnostics;
    expect(d.map((x) => x.code)).toEqual(["E_OUT_OF_RANGE"]);
  });

  it("a label pinned in the bulge is on the floor; past the curve it is outside", () => {
    const at = (p: string) =>
      codes(plan(`  room id=b polygon (0,0) (4000,0) arc (4000,4000) radius 2000 cw (0,4000) label "Bow" at ${p}`));
    expect(at("(5500,2000)")).toEqual([]);
    expect(at("(6100,2000)")).toEqual(["W_ROOM_LABEL_OUTSIDE"]);
  });

  it("the net-area memo tells an arc ring from its own tessellation (the key holds the arcs)", () => {
    const bay = roomOf(BOWED, "b");
    clearNetAreaMemo();
    const [exact, chordal] = withNetAreaBudget(() => [
      memoRoomNetAreaMm2(bay, []),
      memoRoomNetAreaMm2({ ...bay, edges: undefined }, []),
    ]);
    expect(exact).toBe(roomAreaMm2(bay));
    expect(chordal).toBe(polygonArea(bay.poly!));
    expect(chordal).not.toBe(exact);
  });

  it("translating the plan moves no describe() fact but its coordinates (the nav grid's frame)", () => {
    const facts = (at: string) => {
      const d = describePlan(plan("  component u() {", ...PARTITION_BODY("    "), "  }", `  place u() as g at ${at}`));
      return { rooms: d.rooms.map((r) => [r.area_m2, r.net_area_m2, r.adjacent]), circulation: d.circulation };
    };
    expect(facts("(123450,67890)")).toEqual(facts("(0,0)"));
  });

  it("pins the Bay Bungalow's Plan JSON and DXF (an arc room through both)", () => {
    const fx = readFileSync(join(ROOT, "test/floor-unassigned/bay-bungalow-arc-living.arch"), "utf8");
    expect(sha256(JSON.stringify(planToJson(fx).json))).toBe(PLAN_JSON_PIN);
    expect(sha256(toDxf(compile(fx).scene!))).toBe(DXF_PIN);
  });
});

suite("Plan JSON", () => {
  const roundTrips = (src: string): string => {
    const { json, diagnostics } = planToJson(src);
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const { source, diagnostics: back } = planFromJson(json as PlanJson);
    expect(back.filter((d) => d.severity === "error")).toEqual([]);
    expect(compile(source!).svg).toBe(compile(src).svg);
    expect(JSON.stringify(describePlan(source!).rooms)).toBe(JSON.stringify(describePlan(src).rooms));
    return source!;
  };

  it("lists the written vertices and one `arcs` entry per edge (null where straight), and round-trips", () => {
    const room = planToJson(SEMICIRCLE).json!.rooms[0]!;
    expect(room.polygon).toEqual([
      { x: 0, y: 0 },
      { x: 4000, y: 0 },
    ]);
    // Edge 1 runs from the second vertex back to the first: the closing edge.
    expect(room.arcs).toEqual([null, { radius: 2000, dir: "cw" }]);
    // A straight ring carries no `arcs` key, as before.
    expect("arcs" in planToJson(plan("  room id=t polygon (0,0) (4000,0) (0,3000)")).json!.rooms[0]!).toBe(false);
    expect(roundTrips(SEMICIRCLE)).toContain("polygon (0,0) (4000,0) arc (0,0) radius 2000 cw");
    expect(roundTrips(BOWED)).toContain("polygon (0,0) (4000,0) arc (4000,4000) radius 2000 cw (0,4000)");
  });

  it("round-trips a bay room walled along its curve (the language reference's example)", () => {
    // Not the whole Bay Bungalow: its `room circle` snug is a known Plan JSON gap (`test/tables/plan-json-gaps.ts`).
    roundTrips(
      plan(
        "  wall id=shell exterior thickness 250 {",
        "    (0,0) (2400,0) arc (5400,0) radius 1900 cw (5800,0) (5800,6800) (0,6800) close",
        "  }",
        '  room id=living polygon (0,0) (2400,0) arc (5400,0) radius 1900 cw (5800,0) (5800,6800) (0,6800) label "Living" uses living',
        "  door on shell at 12000 width 900",
        "  window on shell at 4100 width 1600",
      ),
    );
  });
});

suite("refusals", () => {
  it("E_ROOM_ARC_RADIUS: a radius under half the chord, with the wall's fix, which clears it", () => {
    const src = plan("  room id=t polygon (0,0) (4000,0) arc (4000,4000) radius 1000 cw (0,4000)");
    const d = compile(src).diagnostics.filter((x) => x.code === "E_ROOM_ARC_RADIUS");
    expect(d).toHaveLength(1);
    expect(d[0]!.message).toContain("the minimum is 2000");
    expect(d[0]!.fixes![0]!.fixId).toBe("arc-radius-min");
    const fixed = applyFixes(src, d[0]!.fixes!).output;
    expect(fixed).toBe(src.replace("radius 1000", "radius 2000"));
    expect(codes(fixed)).not.toContain("E_ROOM_ARC_RADIUS");
    expect(compile(fixed).errors).toEqual([]);
  });

  it("E_ROOM_POLY_SELF_INTERSECT: an arc that bulges across another edge", () => {
    expect(codes(plan("  room id=t polygon (0,0) (1000,0) arc (1000,3000) radius 1500 ccw (0,3000)"))).toContain(
      "E_ROOM_POLY_SELF_INTERSECT",
    );
    // The same arc bulging outward is a simple ring.
    expect(compile(plan("  room id=t polygon (0,0) (1000,0) arc (1000,3000) radius 1500 cw (0,3000)")).errors).toEqual(
      [],
    );
  });

  it("E_ROOM_ARC_SAG: a chord more than the containment slack off its curve", () => {
    expect(ROOM_ARC_MAX_SAG_MM).toBe(ROOM_CONTAINMENT_SLACK_MM);
    expect(ROOM_ARC_FULL_STEP_RADIUS_MM).toBe(46705);
    const big = plan("  room id=t polygon (0,0) arc (100000,0) radius 60000 cw (100000,50000) (0,50000)");
    const d = compile(big).diagnostics.find((x) => x.code === "E_ROOM_ARC_SAG");
    // 60000 · (1 − cos 3.75°): its chords are 7.5° apart.
    expect(d?.message).toContain("stands up to 128.465 mm off the curve");
    expect(d?.hints?.[0]).toContain("46705");
    // An arc under 7.5° is one chord, standing r(1 − cos(θ/2)) off: 31 mm at R100000 on a 5000 mm chord.
    expect(codes(plan("  room id=t polygon (0,0) arc (5000,0) radius 100000 cw (5000,5000) (0,5000)"))).not.toContain(
      "E_ROOM_ARC_SAG",
    );
  });

  it("an `arc` cannot lead the ring", () => {
    expect(compile(plan("  room id=t polygon arc (1000,0) radius 800 (0,1000)")).errors[0]!.message).toContain(
      "needs a preceding point",
    );
  });

  const BAY = (...rest: string[]) =>
    plan("  room id=b polygon (0,0) (4000,0) arc (4000,3000) radius 2000 cw (0,3000)", ...rest);
  it("refuses like a slanted polygon: datums, relational placement, anchors, walls from rooms", () => {
    expect(codes(BAY("  wall interior thickness 100 { (b.left, 0) (b.left, 3000) }"))).toContain(
      "E_ROOM_NOT_RECTANGLE",
    );
    const rel = compile(BAY("  room id=c right-of b size 2000x2000")).diagnostics.find(
      (d) => d.code === "E_PLACE_POLY",
    );
    expect(rel?.message).toContain("a polygon room with an arc edge");
    const anchored = compile(BAY("  furniture sofa in b anchor left size 2000x900")).diagnostics.find(
      (d) => d.code === "E_PLACE_POLY",
    );
    expect(anchored?.message).toContain("a polygon room with an arc edge");
    const derived = compile(BAY("  walls from rooms exterior 200 partition 100")).diagnostics.find(
      (d) => d.code === "E_ROOM_NOT_RECTANGLE",
    );
    expect(derived?.message).toContain("arc edge");
  });
});

suite("the walls that back an arc edge are read by the arc (W_ROOM_NOT_ENCLOSED, W_BOUNDARY_NO_WALL)", () => {
  it("a bath walled on its R3000 curve is enclosed; open on the curve, it is not", () => {
    const bath = (wall: string) =>
      plan(
        wall,
        '  room id=bath polygon (0,0) arc (6000,0) radius 3000 cw (6000,3000) (0,3000) label "Bath" uses bath',
      );
    const walled = bath(
      "  wall exterior thickness 200 { (0,0) arc (6000,0) radius 3000 cw (6000,3000) (0,3000) close }",
    );
    expect(lintCodes(walled)).not.toContain("W_ROOM_NOT_ENCLOSED");
    const open = bath("  wall exterior thickness 200 { (6000,0) (6000,3000) (0,3000) (0,0) }");
    expect(lint(open).find((d) => d.code === "W_ROOM_NOT_ENCLOSED")?.message).toContain("~9425 mm");
  });

  it("two rooms either side of an R9000 curved partition share no run a straight wall must back", () => {
    const src = plan(
      "  wall id=shell exterior thickness 200 { (0,0) (16000,0) (16000,12000) (0,12000) close }",
      "  wall partition thickness 100 { (0,6000) arc (16000,6000) radius 9000 cw }",
      '  room id=n polygon (0,0) (16000,0) (16000,6000) arc (0,6000) radius 9000 ccw label "Office" uses office',
      '  room id=s polygon (0,6000) arc (16000,6000) radius 9000 cw (16000,12000) (0,12000) label "Bedroom" uses bedroom',
      "  door on shell at 2000 width 900",
    );
    expect(lintCodes(src)).not.toContain("W_BOUNDARY_NO_WALL");
    // The two floors tile the 16 × 12 m shell exactly: one curve, two exact areas.
    const [n, s] = describePlan(src).rooms.map((r) => r.area_m2);
    expect(n! + s!).toBeCloseTo(192, 1);
  });
});

suite("the motivating plan: ArchCanvas's Bay Bungalow, its living room written with the bay's arc", () => {
  const bay = readFileSync(join(ROOT, "test/floor-unassigned/bay-bungalow-arc-living.arch"), "utf8");
  const original = readFileSync(join(ROOT, "test/floor-unassigned/bay-bungalow.arch"), "utf8");

  it("covers the bay: W_FLOOR_UNASSIGNED reports no bay, the area includes the segment exactly", () => {
    const bayReport = (src: string) =>
      lint(src).filter((d) => d.code === "W_FLOOR_UNASSIGNED" && d.message.includes('"Living"'));
    expect(bayReport(original)).toHaveLength(1);
    expect(bayReport(bay)).toEqual([]);
    const living = describePlan(bay).rooms.find((r) => r.id === "r_living")!;
    // 5800 × 6800 plus the segment (R²/2)(θ − sin θ), θ = 2·asin(1500/1900).
    const theta = 2 * Math.asin(1500 / 1900);
    const exact = 5800 * 6800 + ((1900 * 1900) / 2) * (theta - Math.sin(theta));
    expect(Math.abs(roomAreaMm2(roomOf(bay, "r_living")) - exact)).toBeLessThan(1e-6);
    expect(living.area_m2).toBe(40.98);
    // The net area is the whole face the walls enclose there: nothing is left over.
    expect(living.net_area_m2).toBe(38.74);
  });

  it("fills the bay with a true arc, and dimensions the curve once (the wall's R1900)", () => {
    const svg = compile(bay).svg;
    expect(svg).toContain('<path d="M 0,0 L 2400,0 A 1900 1900 0 0 1 5400,0 L 5800,0');
    expect(svg.match(/>R1900</g)).toHaveLength(1);
  });
});
