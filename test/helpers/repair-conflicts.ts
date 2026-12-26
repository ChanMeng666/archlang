/**
 * The hard-conflict census `test/repair-no-worse.test.ts` holds `repair()` to — an oracle
 * written from the LINT side, not from repair's own guard.
 *
 * A hard conflict is one instance of a furniture/door fault that `repair()` itself is
 * meant to clear, keyed by the identities involved so that "new" means a pair the input
 * did not have rather than a count that happens to match:
 *
 *   | key                         | lint code                     | repair's mover            |
 *   | --------------------------- | ----------------------------- | ------------------------- |
 *   | `overlap|L|a|b` (a < b)     | `W_FURNITURE_OVERLAP`         | `computeOverlapPush`      |
 *   | `column|L|column|piece`     | `W_FURNITURE_OVERLAP`         | none: refused, not moved  |
 *   | `wall|L|piece`              | `W_FURNITURE_WALL_COLLISION`  | `computeWallPush`         |
 *   | `doorway|L|door|piece`      | `W_DOORWAY_BLOCKED`           | `computeDoorwayPush`      |
 *   | `swing|L|door|piece`        | `W_SWING_OBSTRUCTED`          | `computeSwingPush`        |
 *   | `stair|L|stair|piece`       | `W_FURNITURE_ON_STAIR`        | `computeZonesPush`        |
 *
 * Each row is decided by the predicate the lint rule itself calls (`rectsOverlap` on a pair
 * `collidesInPlan` says can collide, `wallIntrusionDepth` past the 30 mm slack with the wall openings
 * subtracted, `doorLandingRect` ∩ the piece (but for what a reach-in closet holds, `storedBehind`), `sectorIntersectsRect` with the ruleset's
 * swing clearance, the stair rule's own floor `onStairZones` ∩ the piece where `zoneReads` reads
 * it, on the storey's lint context). The lint diagnostic for a code is a function of these pairs
 * (one per overlapping pair, one per colliding piece, one per door with any blocker, one per piece
 * and stair), so a census that gains no key cannot gain a diagnostic — the test also checks that
 * directly.
 *
 * Not in the set, on purpose: `W_FIXTURE_WRONG_ROOM`, `W_FIXTURE_FLOATING` and
 * `W_FIXTURE_BACK_TO_ROOM`. repair clears those too, but they are a piece's relation to
 * its own room or wall, not a collision with anything else; see the backlog entry.
 */
import { resolvePlan } from "../../src/resolve-full.js";
import { isServiceCounter } from "../../src/lint/clearance-measure.js";
import { isUnderlay } from "../../src/fixtures-catalog.js";
import { collidesInPlan } from "../../src/fixtures-catalog-facts.js";
import { doorLeaves, segmentsOfWall } from "../../src/geometry.js";
import { sectorIntersectsRect } from "../../src/geometry/swing-overlap.js";
import { rectsOverlap } from "../../src/geometry/rect.js";
import { doorLandingRect, openingBlock } from "../../src/geometry/door-rects.js";
import { wallIntrusionDepth } from "../../src/geometry/wall-intrusion.js";
import type { RDoor, RFurniture, ROpening, ResolvedPlan } from "../../src/ir.js";
import { DEFAULT_RULESET, LINT_RULES } from "../../src/lint.js";
import { type BuildingContext, buildLintContext } from "../../src/lint/context.js";
import { storedBehind } from "../../src/lint/reach-in-closet.js";
import { onStairZones, zoneReads } from "../../src/lint/rules/stairs.js";
import { lintStoreys } from "../../src/lint/storeys.js";

const rectOf = (f: RFurniture) => ({ x: f.at.x, y: f.at.y, w: f.size.w, h: f.size.h });

function storeyConflicts(
  ir: ResolvedPlan,
  level: number | undefined,
  out: Set<string>,
  building: BuildingContext | undefined,
): void {
  const L = level ?? "";
  const furniture = ir.elements.filter((e): e is RFurniture => e.kind === "furniture");
  const doors = ir.elements.filter((e): e is RDoor => e.kind === "door");
  const segs = ir.walls.flatMap((w) => segmentsOfWall(w));
  const openings = ir.walls.flatMap((w) => w.openings);
  for (let i = 0; i < furniture.length; i++)
    for (let j = i + 1; j < furniture.length; j++) {
      const a = furniture[i]!,
        b = furniture[j]!;
      if (!collidesInPlan(a.category, b.category)) continue;
      if (!rectsOverlap(rectOf(a), rectOf(b))) continue;
      const [p, q] = [a.id, b.id].sort();
      out.add(`overlap|${L}|${p}|${q}`);
    }
  for (const c of ir.elements)
    if (c.kind === "column")
      for (const f of furniture) {
        const w = Math.min(f.at.x + f.size.w, c.at.x + c.size.w) - Math.max(f.at.x, c.at.x);
        const h = Math.min(f.at.y + f.size.h, c.at.y + c.size.h) - Math.max(f.at.y, c.at.y);
        if (!isUnderlay(f.category) && Math.min(w, h) >= 1) out.add(`column|${L}|${c.id}|${f.id}`);
      }
  for (const f of furniture)
    if (segs.some((s) => wallIntrusionDepth(rectOf(f), s, openings) > 30)) out.add(`wall|${L}|${f.id}`);
  // A cased opening keeps the same landing a door does (`W_DOORWAY_BLOCKED`, PS2.11e); it has no
  // swing. One wider than a doorway is a conflict only while `openingBlock` reads it blocked.
  const cased = ir.elements.filter((e): e is ROpening => e.kind === "opening");
  const ctx = buildLintContext(ir, DEFAULT_RULESET, LINT_RULES, building);
  for (const d of [...doors, ...cased]) {
    // A `garage` door's approach is not read (PS2.65): the car in front of it is what it is for.
    const landing =
      d.kind === "door" && d.doorKind === "garage" ? null : doorLandingRect(d, DEFAULT_RULESET.doorwayLandingMm);
    const leaves = d.kind === "door" ? doorLeaves(d) : [];
    // What a reach-in closet holds does not block the doorway it is reached through (RM9.35).
    const inWay = furniture.filter((f) => !storedBehind(ctx, d, rectOf(f)));
    const counted = inWay.filter((f) => !isServiceCounter(f.category)).map(rectOf);
    const clear = d.kind === "opening" && openingBlock(d, DEFAULT_RULESET.doorwayLandingMm, counted)?.blocked === false;
    for (const f of furniture) {
      if (
        landing &&
        inWay.includes(f) &&
        !clear &&
        !(d.kind === "opening" && isServiceCounter(f.category)) &&
        rectsOverlap(landing, rectOf(f))
      )
        out.add(`doorway|${L}|${d.id}|${f.id}`);
      if (leaves.some((swing) => sectorIntersectsRect(swing, rectOf(f), DEFAULT_RULESET.swingClearanceMm)))
        out.add(`swing|${L}|${d.id}|${f.id}`);
    }
  }
  // The floor `W_FURNITURE_ON_STAIR` reads, from the rule's own context: one key per piece and stair.
  const zones = onStairZones(ctx)?.zones ?? [];
  for (const f of furniture)
    for (const z of zones)
      if (zoneReads(z, f.category) && rectsOverlap(rectOf(f), z.rect)) out.add(`stair|${L}|${z.sf.v.id}|${f.id}`);
}

/** Every hard-conflict key in `source` (empty when it does not resolve). */
export function hardConflicts(source: string): Set<string> {
  const out = new Set<string>();
  const { ir, levels } = resolvePlan(source);
  if (!ir) return out;
  // Each storey read in the building `lint()` reads it in, so a flight arriving from below counts.
  for (const st of lintStoreys(ir, levels, DEFAULT_RULESET.tolMm)) storeyConflicts(st.ir, st.level, out, st.building);
  return out;
}

/** The keys `after` has that `before` did not — what a repair made worse. */
export function newConflicts(before: string, after: string): string[] {
  const b = hardConflicts(before);
  return [...hardConflicts(after)].filter((k) => !b.has(k)).sort();
}

/** The lint codes the census covers. */
export const HARD_CODES = [
  "W_FURNITURE_OVERLAP",
  "W_FURNITURE_WALL_COLLISION",
  "W_DOORWAY_BLOCKED",
  "W_SWING_OBSTRUCTED",
  "W_FURNITURE_ON_STAIR",
] as const;
