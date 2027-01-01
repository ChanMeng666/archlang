/** Polygon furniture geometry, round trips, diagnostics and existing-plan byte identity. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { computeRoomClearances } from "../src/analyze/occupancy.js";
import { furnitureSummaries } from "../src/describe/furniture.js";
import * as core from "../src/index.js";
import { buildLintContext } from "../src/lint/context.js";
import { swingObstructed } from "../src/lint/rules/doors.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";
import { lintStoreys } from "../src/lint/storeys.js";
import { resolvedToJson } from "../src/plan-json/to-json.js";
import { allStoreysDigestWith, sha256 } from "./helpers/byte-identity-digest.js";
import { exampleNames } from "./helpers/corpus.js";

const plan = (body: string): string => `plan "Polygon furniture" {
  units mm
  ${body}
}`;

const island = `let depth = 1422
  furniture island id=kitchen_island polygon
    (0,483)
    (0,0)
    (2007,0)
    (2007,depth)
    (940,depth)
    label "Island"`;

const counter =
  "furniture counter polygon (0,0) (2000,0) (2000,400) (300,400) (300,1500) (2000,1500) (2000,1900) (0,1900)";

describe("polygonal furniture", () => {
  it("draws the authored footprint without a built-in fitting and round-trips through Plan JSON", () => {
    const src = plan(island);
    const { svg, errors } = core.compile(src);
    expect(errors).toEqual([]);
    expect(svg.match(/<g id="A-FURN"[^>]*>([\s\S]*?)<\/g>/)?.[1]?.match(/<polygon\b/g)).toHaveLength(1);
    expect(svg).toContain('points="0,483 0,0 2007,0 2007,1422 940,1422"');
    const { json } = core.planToJson(src);
    expect(json?.furniture[0]?.polygon).toHaveLength(5);
    const roundTrip = core.planJsonToArch(json);
    expect(roundTrip.diagnostics).toEqual([]);
    expect(core.compile(roundTrip.source!).svg).toBe(svg);
    expect(core.compile(core.format(src)).svg).toBe(svg);
  });

  it("finds actual overlaps without blocking the empty corner of the bounding box", () => {
    const src = plan(`${island}
  furniture bin id=outside at (50,1050) size 200x200 label "Outside"
  furniture bin id=inside at (1550,1050) size 200x200 label "Inside"`);
    const overlaps = core.lint(src).filter((d) => d.code === "W_FURNITURE_OVERLAP");
    expect(overlaps.map((d) => d.message)).toEqual(['Furniture "Inside" overlaps "Island".']);
  });

  it("keeps the declared room through placement, rotation and reflection", () => {
    const src = plan(`component kitchen() {
      room id=k at (0,0) size 3000x3000
      furniture island id=i polygon (300,400) (1400,400) (1400,1800) in k
    }
    place kitchen() as west at (2000,3000) rotate 90 mirror x`);
    expect(core.compile(src).errors).toEqual([]);
    expect(core.describe(src).furniture?.[0]).toMatchObject({ id: "west.i", room: "west.k" });
    expect(core.lint(src).some((d) => d.code === "W_FIXTURE_WRONG_ROOM")).toBe(false);
  });

  it("leaves furniture in the empty corner in place when repairing a clean plan", () => {
    const src = plan(`${island}
      furniture bin id=outside at (50,1050) size 200x200`);
    expect(core.repair(src)).toMatchObject({ source: src, changes: [], unresolved: [] });
    const overlap = core.repair(src.replace("(50,1050)", "(1550,1050)"));
    expect(overlap.changes.map(({ id }) => id)).toEqual(["outside"]);
  });

  it("measures 800 mm of declared and catalogue clearance in a concave footprint", () => {
    const declared = plan(`${counter}
      furniture stool at (500,500) size 200x200 clear front 1000`);
    expect(core.describe(declared).furniture?.[1]?.clear?.front?.measured).toBe(800);
    expect(core.lint(declared).find((d) => d.code === "W_FURN_CLEAR_FRONT")?.message).toContain("800 mm");

    const catalogued = plan(`${counter}
      furniture basin at (500,650) size 600x600`);
    expect(core.lint(catalogued).find((d) => d.code === "W_FURN_CLEARANCE")?.message).toContain("250 mm");
  });

  it.each([
    ["W_FURNITURE_ON_VOID", "void id=v at (600,550) size 400x300", "(600,1450)"],
    ["W_FURNITURE_ON_STAIR", "stair id=s at (600,550) size 300x550 dir up", "(600,1100)"],
  ])("tests the furniture shape against the floor for %s", (code, feature, overlap) => {
    const src = plan(`${counter}\n${feature}`);
    expect(core.compile(src).errors).toEqual([]);
    expect(core.lint(src).some((d) => d.code === code)).toBe(false);
    expect(core.lint(src.replace("(600,550)", overlap)).some((d) => d.code === code)).toBe(true);
  });

  it("checks declared room containment using the outline and its edges", () => {
    const src = plan(`room id=k polygon (0,0) (2000,0) (2000,800) (800,800) (800,2000) (0,2000)
      furniture island polygon (100,100) (1800,100) (1800,500) (500,500) (500,1800) (100,1800) in k`);
    expect(core.lint(src).some((d) => d.code === "W_FIXTURE_WRONG_ROOM")).toBe(false);
    expect(core.lint(src.replace("(500,500) ", "")).some((d) => d.code === "W_FIXTURE_WRONG_ROOM")).toBe(true);
  });

  it("does not name a second obstruction when its outline leaves the approach empty", () => {
    const src = plan(`${counter}
      wall id=w interior thickness 100 { (1000,575) (1000,1325) }
      door on w at 50% width 600
      furniture bin at (1100,800) size 200x200 label "Bin"`);
    const warning = core.lint(src).find((d) => d.code === "W_DOORWAY_BLOCKED");
    expect(warning?.message).toContain("Bin");
    expect(warning?.hints?.join(" ")).not.toContain("counter");
    expect(warning?.hints?.join(" ")).not.toContain("every piece");
  });

  it("skips symbol-specific facing, bed head and WC side rules for outlines", () => {
    const rules = [
      "W_FIXTURE_BACK_TO_ROOM",
      "W_BED_HEAD_AT_WINDOW",
      "W_WC_SIDE_CLEARANCE",
      "W_ACCESSIBLE_WC_SIDE_WALL",
    ];
    const src = plan(`room id=r at (0,0) size 6000x4000 label "Accessible WC"
      wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
      window on w at 1500 width 1000 sill 500
      furniture bed at (1000,100) size 1000x1800
      furniture wc at (100,2500) size 450x700
      furniture wc at (3500,2500) size 450x700`);
    expect(
      core
        .lint(src)
        .filter((d) => rules.includes(d.code ?? ""))
        .map((d) => d.code),
    ).toEqual(expect.arrayContaining(rules));
    const polygons = src
      .replace("at (1000,100) size 1000x1800", "polygon (1000,100) (2000,100) (2000,1900) (1000,1900)")
      .replace("at (100,2500) size 450x700", "polygon (100,2500) (550,2500) (550,3200) (100,3200)")
      .replace("at (3500,2500) size 450x700", "polygon (3500,2500) (3950,2500) (3950,3200) (3500,3200)");
    expect(core.compile(polygons).errors).toEqual([]);
    expect(core.lint(polygons).filter((d) => rules.includes(d.code ?? ""))).toEqual([]);
  });

  it("renames variable references in every vertex", () => {
    const src = plan(island.replace("(0,483)", "(0,depth - 939)"));
    const edits = core.rename(src, src.indexOf("depth"), "reach");
    expect(edits?.map(({ span }) => span.start).sort((a, b) => a - b)).toEqual(
      [...src.matchAll(/depth/g)].map(({ index }) => index),
    );
  });

  it("counts polygon swing tests against the plan's allowance", () => {
    const src = plan(`wall id=w interior thickness 100 { (0,0) (4000,0) }
      door on w at 50% width 900
      furniture island polygon (1550,-300) (2450,-300) (2450,300) (1550,300)`);
    const { ir, levels } = core.resolvePlan(src);
    expect(ir).toBeDefined();
    const run = (left: number) => {
      const [storey] = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm, { planSteps: { left } });
      const skipped: string[] = [];
      const ctx = buildLintContext(storey!.ir, DEFAULT_RULESET, [], storey!.building, (reason) => skipped.push(reason));
      return { warnings: swingObstructed.check(ctx), skipped };
    };
    expect(run(10_000).warnings).toHaveLength(1);
    expect(run(0)).toEqual({ warnings: [], skipped: ["plan-budget"] });
  });

  it.each(["size 1000x1000", "rotate 90", "arc (0,1000) radius 2000"])(
    "points at the unsupported clause %s",
    (clause) => {
      const src = plan(`furniture island polygon (0,0) (1000,0) (1000,1000) ${clause}`);
      const [d] = core.compile(src).diagnostics;
      expect(d?.span?.start).toBe(src.indexOf(clause));
      expect(d?.message).toContain(clause.startsWith("arc") ? "straight edges" : "only label and in");
    },
  );

  it("copies the footprint points in summaries and Plan JSON", () => {
    const { ir } = core.resolvePlan(plan(island));
    const f = ir!.elements.find((e) => e.kind === "furniture")!;
    if (f.kind !== "furniture") throw new Error("expected furniture");
    const summary = furnitureSummaries([f], [], [], [])[0]?.polygon;
    const json = resolvedToJson(ir!).furniture[0]?.polygon;
    for (const ring of [summary, json]) {
      expect(ring).toEqual(f.poly);
      expect(ring).not.toBe(f.poly);
      expect(ring?.[0]).not.toBe(f.poly?.[0]);
    }
  });

  it("uses the ring when measuring a declared clearance", () => {
    const src = plan(`${island}
  furniture custom id=upper at (50,600) size 200x200 clear front 800
  furniture custom id=lower at (1550,1600) size 200x200 rotate 180 clear front 400`);
    const pieces = core.describe(src).furniture!;
    expect(pieces.find((f) => f.id === "upper")?.clear?.front?.measured).toBe(800);
    expect(pieces.find((f) => f.id === "lower")?.clear?.front?.measured).toBe(178);
  });

  it("uses the ring for wall collisions and clear floor", () => {
    const src = plan(`${island}
  room id=k at (-500,-500) size 3000x2500
  wall id=outside interior thickness 100 { (50,1050) (250,1050) }
  wall id=entry exterior thickness 100 { (-500,-500) (2500,-500) }
  door on entry at 50% width 900`);
    expect(core.lint(src).some((d) => d.code === "W_FURNITURE_WALL_COLLISION")).toBe(false);
    expect(
      core
        .lint(src.replace("(50,1050) (250,1050)", "(1550,1050) (1750,1050)"))
        .some((d) => d.code === "W_FURNITURE_WALL_COLLISION"),
    ).toBe(true);
    const { ir } = core.resolvePlan(src);
    const room = ir!.elements.find((e) => e.kind === "room")!;
    const piece = ir!.elements.find((e) => e.kind === "furniture")!;
    if (room.kind !== "room" || piece.kind !== "furniture") throw new Error("expected a room and a piece");
    const [floor] = computeRoomClearances(
      [room],
      [piece],
      ir!.elements.filter((e) => e.kind === "door"),
      [],
      ir!.walls,
      200,
    );
    expect(floor!.totalClearAreaM2).toBeGreaterThan(5);
  });

  it.each(["(0,0) (1000,0) (2000,0)", "(0,0) (1000,1000) (1000,0) (0,1000)"])(
    "reports invalid footprints with a source span: %s",
    (points) => {
      const { diagnostics } = core.compile(plan(`furniture island polygon ${points}`));
      expect(diagnostics).toEqual([expect.objectContaining({ code: "E_FURN_POLYGON", span: expect.any(Object) })]);
    },
  );

  // Measured on f62f98624, before polygon furniture. Use small batches so the corpus
  // law stays within the local gate's per-test time limit.
  it.each([
    [0, "f826f5784402128691c7011e7c25b2f979c727a6258d5d7b978c12a94c465155"],
    [6, "67df19712f2911f535dae11c3e73d719741be00a304e8906a012eae70096fa65"],
    [12, "5ec4372035cbaa3cd95a2ad01f511507b6d0cf22e4f60bdbd899eb30719ade11"],
    [18, "c4d4112c15fa49ff6f2f594d1cc7f05e0644eb2782791cdf5e1ca52a7e83e3c1"],
    [24, "bc90edc6c10ecda0cbd484fcc3a657672d0a46b1a6d466e9b1f6a78fce42030d"],
    [30, "c4d2c3cf0db55ba5024d0c2c5364cfc4a2b89834d81e0c751a6f94d9d38464c1"],
    [36, "ce4e4d1c6d44964651b9e232ec5ec65ab0f5bdfd189aa56d1b70b706f66d66ea"],
  ] as const)(
    "holds the SVG, describe and lint bytes of the shipped examples from index %i",
    { timeout: 60_000 },
    (first, digest) => {
      const files = exampleNames();
      expect(files).toHaveLength(38);
      const rows = files
        .slice(first, first + 6)
        .map((name) => [name, allStoreysDigestWith(core, readFileSync(`examples/${name}`, "utf8"))]);
      expect(sha256(JSON.stringify(rows))).toBe(digest);
    },
  );
});
