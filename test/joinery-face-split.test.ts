/**
 * Card RM9.570: `joinWalls` chains a split's fills face by face, and with one face a wall (the 3D preview's
 * ownership, `packages/archlang-3d/src/walls/ownership.ts`) it read every edge once a wall. Each face's pass is now
 * handed only the edges with that face on a side. This law holds what the split gives over the shipped examples and
 * the 3D package's stress plans: the digest was taken with `faceSplitDigests` before the change and is the same after.
 */
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { sha256 } from "./helpers/digest.js";
import { faceSplitDigests } from "./helpers/face-split-digest.js";

describe("a split with one face a wall (card RM9.570)", () => {
  it("gives the outline, fills and faces it gave before each face read its own edges alone", () => {
    const rows = faceSplitDigests(resolve(__dirname, ".."));
    // Not an empty sweep: nearly every plan has walls to join.
    expect(rows.filter(([, levels]) => levels > 0).length).toBeGreaterThan(60);
    // RM9.630: parallel jambs on curved doorways (was cd908759).
    // RM9.347: both bedroom windows moved (was cd908759).
    expect(sha256(JSON.stringify(rows))).toBe("614e56859972b9635aa84f7e035229e644dfb87bdc89049c1819a1cdb9f4b7fa"); // split-level-house joins the corpus (#2693). RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 3ee8b15e). RM9.510: a free wall end stops on its last point (was 842cd25d).
  }, 60_000);
});
