/**
 * The package's side of ADR 0031's downstream contract: the seam it reads is on the core's root,
 * and its sources read no underscore-prefixed IR field (those are outside the core's promise).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as core from "@chanmeng666/archlang";
import { describe, expect, it } from "vitest";
import type { Dormered, RoofValleys, Surface } from "../src/scene3d/roof-valleys.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, "../src");

/** The core values the package calls. A rename or removal in the core turns this red first. */
const REQUIRED_VALUES = [
  "resolvePlan",
  "joinWallSet",
  "loopsToPolygons",
  "doorSwing",
  "doorLeaves",
  "landingDoorSlot",
  "landingDoorThreshold",
  "hatchKey",
  "hatchOf",
  "makeVirtualWorld",
  // A handed piece's reflection (`mirror`), cards V5/V6: read from Plan JSON, never `_mirror`.
  "planToJson",
  // A stair's flights (card X3): a straight stair's entry edge, never `_tail`, and the tread
  // divisions the plan draws (ADR 0031, amendment 2026-11-06). `treadCount` is feature-detected
  // (`scene3d/build.ts`): on a core without it no stair is built, ledgered `stair-no-flights`.
  "entryEdges",
  "treadCount",
  // A winder landing's tapered treads (card RM1.2g): cut on the lines the plan's glyph draws across
  // it, the core's own `winderTreads` (pure, bounded, per stair), never re-derived. Feature-detected
  // too: on a core without it such a landing is built level, ledgered `stair-winders-not-read`.
  "winderTreads",
  // A storey's `level … slab` (card RM6.1b): read from `describe().heights.slab`, never `_ceiling`,
  // and asked for only when the plan's `level` blocks write one (`levelBlocks`, `adapter/adapt.ts`).
  // `describe` is also what the replay's metrics strip reads (`replay/facts.ts`).
  "describe",
  "levelBlocks",
  // The page of a section or an elevation (card DS13): the core's own paper table.
  "paperMm",
  // A roof that rises past the floor of a storey above (card RM9.77): which storey it covers, the core's own
  // reading (`carriedRoofs`, card RM9.199), never a plane worked out here. Feature-detected
  // (`adapter/adapt.ts`): on a core without it the roof is ledgered `roof-over-storey-above-not-read`.
  "carriedRoofs",
  // Where a wing's roof meets the main one (card RM9.314): both roofs' planes as the core ends them at the valleys,
  // never an intersection worked out here. Feature-detected: on a core without it each roof is as declared.
  "roofValleys",
  // A roof as its wall dormers leave it (card RM9.430). Feature-detected: without it no dormer is built.
  "dormeredSurfaces",
];

const walk = (d: string): string[] =>
  readdirSync(d).flatMap((f) => {
    const p = join(d, f);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith(".ts") ? [p] : [];
  });

/** `true` only when each type fits the other; `tsc` refuses the constant below otherwise. */
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
/** The package's own spelling of a type the peer floor lacks is the core's (`scene3d/roof-valleys.ts`). */
const ROOF_VALLEYS_IS_THE_CORES: Same<RoofValleys, core.RoofValleys> = true;
/** A field one of them may leave out is missed by the rest of these: each type still fits the other. */
const SURFACE_IS_THE_CORES: Same<Required<Surface>, Required<core.RRoofSurface>> = true;
const DORMERED_IS_THE_CORES: Same<Dormered, typeof core.dormeredSurfaces> = true;

describe("the downstream contract (ADR 0031)", () => {
  it("finds every core value the package needs on the root", () => {
    const missing = REQUIRED_VALUES.filter((n) => typeof (core as Record<string, unknown>)[n] !== "function");
    expect(missing).toEqual([]);
    // Walk clearance under landings (RM9.484). An older core missing the field keeps them solid.
    expect(core.DEFAULT_RULESET).toMatchObject({ stairHeadroomMm: expect.any(Number) });
    // The scale ladder and the sheet's pens, read as data (card DS13).
    expect(core.AUTO_SCALE_DENOMINATORS.length).toBeGreaterThan(0);
    expect(core.SHEET_MM).toMatchObject({ heavy: expect.any(Number), thin: expect.any(Number) });
  });

  it("spells the core's `RoofValleys` and `dormeredSurfaces` as the core does (checked by tsc)", () => {
    expect(ROOF_VALLEYS_IS_THE_CORES).toBe(true);
    expect(DORMERED_IS_THE_CORES).toBe(true);
    expect(SURFACE_IS_THE_CORES).toBe(true);
  });

  it("reads no underscore-prefixed field", () => {
    const files = walk(SRC);
    expect(files.length).toBeGreaterThan(5);
    const hits = files.flatMap((f) =>
      readFileSync(f, "utf8")
        .split("\n")
        .flatMap((line, i) => (/\.\s*_[A-Za-z]/.test(line) && !/^\s*(\*|\/\/)/.test(line) ? [`${f}:${i + 1}`] : [])),
    );
    expect(hits).toEqual([]);
  });

  it("imports the core only by its package name, never a relative src/ path", () => {
    const hits = walk(SRC).filter((f) => /from\s+["'](\.\.\/)+(\.\.\/)?src\//.test(readFileSync(f, "utf8")));
    expect(hits).toEqual([]);
  });
});
