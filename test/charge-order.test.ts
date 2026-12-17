/**
 * Charged before the work, not only charged (card RM9.150): the costed overlap index (its fill, its walk
 * and its priced fallback), `W_BOUNDARY_NO_WALL`'s boundary reads and the room-label relocation's
 * `BoxSums` each pay for a piece of work before it starts, and the check fails when a charge is placed
 * after its work.
 *
 * A prefix or truncation test (`test/grid-index.test.ts`, `test/analysis-meter-byte-identity.test.ts`,
 * `test/drawing-meter.test.ts`) proves the work let through was charged; charged after the work, it
 * passes too. Here each run is recorded as one ledger of charges and pieces of work, each piece observed as
 * it starts (`test/helpers/charge-order.ts`), and no piece may start without the credit to cover it.
 *
 * The plant: each claimed kind of work, at its first site, with the charge right before it moved to right
 * after it, must turn the ledger red. A site where the credit already carried covers the work cannot show
 * a late charge, which is why only the first site is claimed where later ones carry credit: `BoxSums`
 * pays for a box count after it reads the boxes, so a query's first sum carries that credit and the claims
 * start after it; `W_BOUNDARY_NO_WALL` charges a pair before it builds the candidates, which carries over
 * their first read and their extents' sort. With the charge moved after its work in `src/` itself (the
 * index's fill, its walk, its fallback's column; the pair, the warning's words; a box pushed, a sum's walk,
 * the hits' sort), a scenario here went red at that work each time; the candidates' first read moved
 * after it passed, as that credit says it must.
 */

import { describe, expect, it } from "vitest";
import {
  boundaryEntries,
  boxSumsEntries,
  chargedAfter,
  type Entry,
  firstSitesRed,
  firstUnpaid,
  overlapIndexEntries,
  plantSites,
} from "./helpers/charge-order.js";

const red = (kinds: readonly string[]): Record<string, string> => Object.fromEntries(kinds.map((k) => [k, "red"]));

describe("the ledger", () => {
  // The oracle on a hand-made run: a charge, then the work it pays for; the same with the charge after.
  it("passes a charge before its work and fails the same charge after it", () => {
    const before: Entry[] = [{ pay: 10 }, { work: "w", cost: 5 }, { pay: 4 }, { work: "v", cost: 3 }];
    expect(firstUnpaid(before)).toBeUndefined();
    expect(plantSites(before)).toEqual([1, 3]);
    expect(chargedAfter(before, 1)).toEqual([{ work: "w", cost: 5 }, { pay: 10 }, { pay: 4 }, { work: "v", cost: 3 }]);
    expect(firstUnpaid(chargedAfter(before, 1))).toBe("entry 0: w costs 5 with 0 paid ahead");
    // Credit carried from an earlier charge covers a later piece, so a late charge there cannot show; a
    // fence ends the credit.
    expect(firstUnpaid(chargedAfter(before, 3))).toBeUndefined();
    expect(
      firstUnpaid([{ pay: 20 }, { work: "w", cost: 10 }, { fence: true }, { work: "v", cost: 3 }, { pay: 3 }]),
    ).toBe("entry 3: v costs 3 with 0 paid ahead");
  });
});

describe("costedOverlapIndex charges each piece of work before it starts (RM9.147, RM9.148)", () => {
  it("a query off the fallback: the extents' sort, each insert's cells and the walk", () => {
    const entries = overlapIndexEntries({ minX: 0, minY: 0, maxX: 450, maxY: 50 });
    expect(entries.filter((e) => "work" in e).map((e) => (e as { work: string }).work)).toEqual([
      "extent sort",
      "insert",
      "insert",
      "insert",
      "walk",
      "match sort",
    ]);
    expect(firstUnpaid(entries)).toBeUndefined();
    const kinds = ["extent sort", "insert", "walk"];
    expect(firstSitesRed(entries, kinds)).toEqual(red(kinds));
  });

  it("a query on the fallback: the column keys, their sort, each column and each column's rows, priced", () => {
    const entries = overlapIndexEntries({ minX: 0, minY: 0, maxX: 10_000, maxY: 50 });
    const work = entries.filter((e) => "work" in e).map((e) => (e as { work: string }).work);
    expect(work.filter((w) => w === "column")).toHaveLength(4);
    expect(firstUnpaid(entries)).toBeUndefined();
    const kinds = ["column keys", "column sort", "column", "rows"];
    expect(firstSitesRed(entries, kinds)).toEqual(red(kinds));
    // Here every site carries no credit: each column and each column's rows, planted, goes red.
    for (const k of ["column", "rows"]) {
      const sites = plantSites(entries).filter((s) => (entries[s] as { work: string }).work === k);
      expect(sites).toHaveLength(4);
      for (const s of sites) expect(firstUnpaid(chargedAfter(entries, s)), `${k} at ${s}`).toBeDefined();
    }
  });
});

describe("W_BOUNDARY_NO_WALL charges its boundary reads before it makes them", () => {
  // Tiny walls far off set a small cell, so each run's query walks many cells; a long wall declared
  // first fills many; four rooms meet along five runs with no wall on them, five warnings.
  const src = `plan "p" {
  units mm
  wall partition thickness 10 { (0, -8000) (3000, -8000) }
  for i in 0..40 { wall partition thickness 10 { (i * 100, -5000) (i * 100 + 1, -5000) } }
  room at (0, 0) size 3000x3000
  room at (3000, 0) size 3000x3000
  room at (6000, 0) size 3000x3000
  room at (0, 3000) size 9000x2000
}
`;
  it("the index's inserts and walks, each pair's shared runs and each warning's words", () => {
    const { entries, warnings } = boundaryEntries(src);
    expect(warnings).toBe(5);
    const work = entries.filter((e) => "work" in e).map((e) => (e as { work: string }).work);
    expect(work.filter((w) => w === "shared runs")).toHaveLength(5);
    expect(work.filter((w) => w === "walk")).toHaveLength(5);
    expect(firstUnpaid(entries)).toBeUndefined();
    // The candidates' first read is not claimed: the first pair's charge, taken before the candidates
    // are built, covers it, so the same read charged after it would pass.
    const kinds = ["insert", "shared runs", "walk", "naming"];
    expect(firstSitesRed(entries, kinds)).toEqual(red(kinds));
  });
});

describe("BoxSums charges the room-label relocation's reads before it makes them (RM9.152)", () => {
  it("each box pushed and indexed, a query's walk, its hits' sort and the fallback's keys and columns", () => {
    const entries = boxSumsEntries();
    expect(firstUnpaid(entries)).toBeUndefined();
    expect(firstSitesRed(entries, ["push", "insert"])).toEqual(red(["push", "insert"]));
    const kinds = ["walk", "hit sort", "column keys", "column"];
    expect(
      firstSitesRed(
        entries,
        kinds,
        entries.findIndex((e) => "fence" in e),
      ),
    ).toEqual(red(kinds));
  });
});
