/**
 * Charged before the work, not only charged (card RM9.150): the costed overlap index (its fill, its walk
 * and its priced fallback), `W_BOUNDARY_NO_WALL`'s boundary reads and the room-label relocation's
 * `BoxSums`, groups, walls, extents and stroke index (card RM9.184) each pay for a piece of work before it
 * starts, and the check fails when a charge is placed after its work.
 *
 * A prefix or truncation test (`test/grid-index.test.ts`, `test/analysis-meter-byte-identity.test.ts`,
 * `test/drawing-meter.test.ts`) proves the work let through was charged; charged after the work, it
 * passes too. Here each run is recorded as one ledger of charges and pieces of work, each piece observed as
 * it starts (`test/helpers/charge-order.ts`), and no piece may start without the credit to cover it.
 *
 * The plant: each claimed kind of work, at its first site, with the charge right before it moved to right
 * after it, must turn the ledger red. A site where the credit already carried covers the work cannot show
 * a late charge, which is why only the first site is claimed where later ones carry credit, and why
 * `BoxSums`' query claims start after its first sum, whose own credit carries. `W_BOUNDARY_NO_WALL`
 * charges a pair before it builds the candidates inside the pair's work; the ledger holds that credit while they are built, so they pay for themselves.
 */

import { describe, expect, it } from "vitest";
import { outlinePoint } from "../src/geometry/outline-point.js";
import {
  boundaryEntries,
  boxSumsEntries,
  chargedAfter,
  type Entry,
  firstSitesRed,
  firstUnpaid,
  labelPointEntries,
  meanExtentEntries,
  OVERLAP_BOXES,
  overlapIndexEntries,
  plantSites,
  relocationGroupEntries,
  strokeIndexEntries,
  unpricedFallbackEntries,
  wallBandsEntries,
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
  // A fourth box on the first two: a query over both pairs of columns and rows visits 16 entries (4 cells
  // of 3, 4 of 1), one batch the index pays ahead, so the matches' sort carries no credit of the batch.
  it("a query off the fallback: the extents' sort, each insert's cells, the walk and the matches' sort", () => {
    const boxes = [...OVERLAP_BOXES, OVERLAP_BOXES[0]!];
    const entries = overlapIndexEntries({ minX: 0, minY: 0, maxX: 1150, maxY: 150 }, boxes);
    const work = entries.filter((e) => "work" in e).map((e) => (e as { work: string }).work);
    expect(work).toEqual([
      "extent sort",
      ...Array(4).fill("insert"),
      "walk",
      ...Array(16).fill("entry, visited"),
      "match sort",
    ]);
    expect(firstUnpaid(entries)).toBeUndefined();
    const kinds = ["extent sort", "insert", "walk", "match sort"];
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
  it("the candidates, the index's extents, inserts and walks, each pair's shared runs and each warning's words", () => {
    const { entries, warnings } = boundaryEntries(src);
    expect(warnings).toBe(5);
    const work = entries.filter((e) => "work" in e).map((e) => (e as { work: string }).work);
    expect(work.filter((w) => w === "shared runs")).toHaveLength(5);
    expect(work.filter((w) => w === "walk")).toHaveLength(5);
    expect(firstUnpaid(entries)).toBeUndefined();
    const kinds = ["candidates", "extent sort", "insert", "shared runs", "walk", "naming"];
    expect(firstSitesRed(entries, kinds)).toEqual(red(kinds));
  });
});

describe("BoxSums charges the room-label relocation's reads before it makes them (RM9.152)", () => {
  it("each box pushed and indexed, a query's walk, its hits' sort and the fallback's keys and columns", () => {
    const entries = boxSumsEntries();
    expect(firstUnpaid(entries)).toBeUndefined();
    expect(firstSitesRed(entries, ["push", "box count", "insert"])).toEqual(red(["push", "box count", "insert"]));
    const kinds = ["walk", "hit sort", "column keys", "column"];
    expect(
      firstSitesRed(
        entries,
        kinds,
        entries.findIndex((e) => "fence" in e),
      ),
    ).toEqual(red(kinds));
    // The last query takes the fallback, priced (card RM9.183): 20 column keys at 3 reads, their sort
    // (20·5 comparisons at 3), then a column (120 and its row key) and its row (40), and so on.
    const last = entries.slice(entries.map((e) => "fence" in e).lastIndexOf(true));
    expect(last.flatMap((e) => ("pay" in e ? [e.pay] : [])).slice(0, 4)).toEqual([60, 300, 123, 40]);
  });
});

describe("the joinery split's fallback charges its keys before it reads them, and reads them once (RM9.183)", () => {
  it("the column keys and each column's rows on the first query, and no key work on the second", () => {
    const entries = unpricedFallbackEntries();
    expect(firstUnpaid(entries)).toBeUndefined();
    const start = entries.findIndex((e) => "fence" in e);
    expect(firstSitesRed(entries, ["column keys", "column"], start)).toEqual(red(["column keys", "column"]));
    const second = entries.slice(entries.findIndex((e, i) => i > start && "fence" in e));
    expect(second.flatMap((e) => ("work" in e ? [e.work] : []))).toEqual(Array(12).fill("entry, visited"));
    // Paid as the first was: 4 columns, their 12 rows and the 12 entries.
    expect(second.reduce((n, e) => n + ("pay" in e ? e.pay : 0), 0)).toBe(28);
  });
});

describe("the room-label relocation charges its setup before it does it (RM9.184)", () => {
  it("relocateLabels' first loop over its groups, off the drawing's meter", () => {
    const entries = relocationGroupEntries();
    expect(firstUnpaid(entries)).toBeUndefined();
    expect(firstSitesRed(entries, ["groups"])).toEqual(red(["groups"]));
  });

  it("wallBands: each wall's points, and each segment's pieces, straight or curved", () => {
    const entries = wallBandsEntries();
    const kinds = ["wall points", "band piece", "curved band pieces"];
    expect(entries.flatMap((e) => ("work" in e ? [e.work] : []))).toEqual([kinds[0], kinds[1], kinds[0], kinds[2]]);
    expect(firstUnpaid(entries)).toBeUndefined();
    expect(firstSitesRed(entries, kinds)).toEqual(red(kinds));
  });

  it("meanExtent: the boxes, before any is read", () => {
    const entries = meanExtentEntries();
    expect(entries).toEqual([{ pay: 40 }, { work: "extents", cost: 40 }]);
    expect(firstSitesRed(entries, ["extents"])).toEqual(red(["extents"]));
  });

  it("the index of a surface's own lines: built on the first read, its strokes and each insert paid ahead", () => {
    const { entries, eager } = strokeIndexEntries();
    expect(eager).toBe(0);
    expect(entries.flatMap((e) => ("work" in e ? [e.work] : [])).slice(0, 4)).toEqual([
      "strokes",
      "insert",
      "insert",
      "insert",
    ]);
    expect(firstUnpaid(entries)).toBeUndefined();
    expect(firstSitesRed(entries, ["strokes", "insert"])).toEqual(red(["strokes", "insert"]));
  });

  it("the search for a label's point on a polygon: the ring, each run of edges and each containment test", () => {
    const entries = labelPointEntries();
    const work = entries.flatMap((e) => ("work" in e ? [e.work] : []));
    expect(work[0]).toBe("ring");
    expect(work).not.toContain("unpaid");
    expect(work.filter((w) => w === "edges").length).toBeGreaterThan(100);
    expect(firstUnpaid(entries)).toBeUndefined();
    expect(firstSitesRed(entries, ["ring"])).toEqual(red(["ring"]));
  });

  it("a piece's own point: nothing is read before the first charge, and a charge moves no point", () => {
    let reads = 0;
    const at = [
      [0, 0],
      [9000, 0],
      [9000, 900],
      [900, 900],
      [900, 7000],
      [0, 7000],
    ] as const;
    const ring = at.map(([x, y]) => ({
      get x() {
        reads++;
        return x;
      },
      y,
    }));
    const before: number[] = [];
    const paid = outlinePoint(ring, () => before.push(reads));
    expect(before[0]).toBe(0);
    // The ring's own facts, its centred copy, seven turned lists, four mirror lines and the search.
    expect(before.length).toBeGreaterThan(1 + 1 + 7 + 4);
    // The copy is the last read of the ring itself, and is paid for before it is made.
    expect(before[1]).toBeLessThan(reads);
    expect(before[2]).toBe(reads);
    expect(paid).toEqual(outlinePoint(ring));
  });
});
