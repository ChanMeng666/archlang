/**
 * A crowd of openings on one wall among many rooms (card RM9.521): what an opening serves is read off the
 * rooms once per opening and per place, never once per pair, and two swings are compared only for a pair
 * `W_LEAF_ACROSS_DOORWAY` would otherwise report. Counts, not times.
 */
import { resolvePlan } from "../src/resolve-full.js";
import { describe, expect, it, vi } from "vitest";
import * as connectors from "../src/analyze/connectors.js";
import * as swings from "../src/geometry/swing-overlap.js";
import { lint } from "../src/index.js";
import { buildLintContext } from "../src/lint/context.js";
import { leafAcrossDoorway } from "../src/lint/rules/doors.js";
import { openingOverlap } from "../src/lint/rules/openings.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";

/** 12 x 4 rooms and a run of `n` doors, `step` mm apart, on the wall between the middle rows. */
const crowd = (n: number, step: number): string => `plan "Crowd" {
  units mm
  for i in 0..12 { for j in 0..4 { room at (i * 3000, j * 3000) size 3000x3000 label "Room {i * 4 + j}" } }
  wall id=w interior thickness 100 { (0,6000) (36000,6000) }
  for k in 0..${n} { door on w at 13500 + k * ${step} width 900 }
}`;

const idOf = (el: object): string => (el as { id: string }).id;

describe("lint over a crowd of openings", () => {
  it.each([0, 7])("reads the rooms once per opening and place, not once per pair (doors %i mm apart)", (step) => {
    const n = 24;
    const ctx = buildLintContext(resolvePlan(crowd(n, step)).ir!, DEFAULT_RULESET, [openingOverlap]);
    const read = vi.spyOn(connectors, "connectorConnection");
    try {
      const pairs = openingOverlap.check(ctx).length;
      expect(pairs).toBe((n * (n - 1)) / 2);
      // Its name and the rooms it serves now, then each place a move was checked at.
      const moved = new Set(read.mock.calls.map(([el]) => `${idOf(el)} ${el.at.x},${el.at.y}`)).size - n;
      expect(moved).toBeGreaterThan(0);
      expect(read.mock.calls.length).toBeLessThanOrEqual(2 * n + moved);
      expect(read.mock.calls.length).toBeLessThan(pairs);
    } finally {
      read.mockRestore();
    }
  });

  it("asks for a clash of two swings only of a pair the leaf rule would report", () => {
    // Doors jamb to jamb: each leaf reaches the next one's approach and covers none of it.
    const ctx = buildLintContext(resolvePlan(crowd(6, 900)).ir!, DEFAULT_RULESET, [leafAcrossDoorway]);
    const clash = vi.spyOn(swings, "swingsCollide");
    try {
      expect(leafAcrossDoorway.check(ctx)).toEqual([]);
      expect(ctx.work.leafDoorPairs).toBe(5);
      expect(clash).not.toHaveBeenCalled();
    } finally {
      clash.mockRestore();
    }
  });

  it("names every pair of the crowd, each door by the rooms it joins", () => {
    const said = lint(crowd(6, 0)).filter((d) => d.code === "W_OPENING_OVERLAP");
    expect(said).toHaveLength(15);
    for (const d of said) expect(d.message).toContain('"Room 17"');
  });
});
