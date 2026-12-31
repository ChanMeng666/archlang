/** Polygon furniture geometry, round trips, diagnostics and existing-plan byte identity. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { computeRoomClearances } from "../src/analyze/occupancy.js";
import * as core from "../src/index.js";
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
  ] as const)("holds the SVG, describe and lint bytes of the shipped examples from index %i", (first, digest) => {
    const files = exampleNames();
    expect(files).toHaveLength(38);
    const rows = files
      .slice(first, first + 6)
      .map((name) => [name, allStoreysDigestWith(core, readFileSync(`examples/${name}`, "utf8"))]);
    expect(sha256(JSON.stringify(rows))).toBe(digest);
  });
});
