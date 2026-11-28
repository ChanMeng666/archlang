/**
 * The taste equivariance law (ADR 0032; design §4): `taste()` is INVARIANT under a pure
 * translation and under every proper D4 rotation applied with `north` carried along; under a D4
 * frame with `north` FIXED, every criterion is invariant but the compass readers. R12 (dwelling
 * aspect) reads the compass: it counts the compass facings of the habitable windows and, with
 * `site`, names the pole side, so a turn or a mirror under a fixed north relabels its facings (and,
 * with `site`, may move its score). R3 (intimacy gradient), and the `zoning` subscore it feeds, read
 * it too where the street chooses the main entrance (`mainEntrance.basis === "street"`, PS0.10
 * step 2): R3 measures door depth from that entrance, and a turn under a fixed north can put another
 * door on the street side, or none. R38 (the entrance room, RM9.20), and the `circulation` subscore
 * it feeds, read the room that entrance opens into, so they are set aside with R3 there: on
 * `bungalow`, `courtyard-family` and `laneway-house` a turn under a fixed north names another front
 * door, or none. The frames are the equivariance oracle's own (`test/helpers/d4-oracle.ts`):
 * P₀ is the example placed whole by `place … as g`, gP the same placement turned or mirrored, so
 * every id is `g.<id>` on both sides and the reports compare byte for byte.
 *
 * - north carried: the whole report (mirrors, whose compass a turn of `north` cannot carry, only
 *   on a plan with no `site`, comparing R12's score and count but not its facing letters);
 * - north fixed (PS5.1b): the report with R12 and what it feeds (the `light` subscore, the total,
 *   the coverage weight) set aside, on every example and every turn and mirror; the validity
 *   verdict (and so the cap) is set aside too, because lint reads the compass on a `site` plan;
 *   and R3 with the `zoning` subscore, and R38 with the `circulation` subscore, wherever either
 *   side's main entrance is chosen by the street.
 *
 * One part of the report is compared under the translation only: `validity.drafting`, the
 * drafting-layer lint findings. `W_ANNOTATION_OVERLAP` (PS2.12) reads the drawn sheet, whose text
 * stays upright when the building turns or flips, so where a label lands relative to a symbol is
 * a fact about the page (the d4 oracle's `sheet` class). It never caps and never scores, so the
 * score, the criteria and the validity verdict are still compared under every frame.
 */

import { describe, expect, it } from "vitest";
import { describe as describePlan, taste, type TasteReport } from "../src/index.js";
import {
  astOf,
  corpusElements,
  D4_TEST_ELEMENTS,
  ELIGIBLE_EXAMPLES,
  EXAMPLES_WORLD,
  rotateNorth,
  wrapperSource,
} from "./helpers/d4-oracle.js";

const reports = new Map<string, TasteReport>();
const report = (src: string): TasteReport => {
  const hit = reports.get(src);
  if (hit) return hit;
  const r = taste(src, { world: EXAMPLES_WORLD });
  reports.set(src, r);
  return r;
};

/** Is this placement's main entrance the street's choice (PS0.10 step 2, `src/analyze/entrance.ts`)? */
const streetChosen = (src: string): boolean =>
  describePlan(src, { world: EXAMPLES_WORLD }).access.mainEntrance?.basis === "street";

/** How a report is compared: `sheet` false leaves out its sheet-reading part (see above); `r12`
 *  says how much of R12 is compared ("all", "count": its score and count but not its words, or
 *  "none": R12 and what it feeds set aside). */
function view(r: TasteReport, sheet: boolean, r12: "all" | "count" | "none"): string {
  const validity = sheet ? r.validity : { ...r.validity, drafting: "compared under translation only" };
  if (r12 === "all") return JSON.stringify({ ...r, validity });
  if (r12 === "count")
    return JSON.stringify({
      ...r,
      validity,
      criteria: r.criteria.map((c) => (c.id === "R12" ? { ...c, message: "", evidence: [] } : c)),
    });
  return JSON.stringify({
    ...r,
    // The validity verdict is lint's, and lint has its own compass reader on a plan with `site`
    // (W_ROOM_NOT_EQUATOR_FACING), so under a fixed north the cap is set aside with the total.
    validity: null,
    capped: null,
    score: null,
    uncapped: null,
    subscores: { ...r.subscores, light: null },
    coverage: { ...r.coverage, weight: null, skipped: r.coverage.skipped.filter((s) => s.criterion !== "R12") },
    criteria: r.criteria.filter((c) => c.id !== "R12"),
  });
}

describe("taste() is invariant under translation and D4 (north carried)", () => {
  it("covers the oracle's corpus", () => {
    expect(ELIGIBLE_EXAMPLES.length).toBeGreaterThan(20);
  });

  for (const rel of ELIGIBLE_EXAMPLES) {
    it(rel, () => {
      const ast = astOf(rel);
      const p0 = report(wrapperSource(rel, null));
      expect(p0.ok, `${rel} resolves when placed`).toBe(true);
      const site = ast.site !== undefined;
      const moved: string[] = [];
      // Proper rotations with north carried along, and the translation: the whole report.
      for (const g of D4_TEST_ELEMENTS.filter((x) => x.name !== "e" && !x.mirror)) {
        const north = g.translate ? ast.north : rotateNorth(ast.north, g.rotate / 90);
        const sheet = g.translate === true;
        if (view(report(wrapperSource(rel, g, { north })), sheet, "all") !== view(p0, sheet, "all")) moved.push(g.name);
      }
      // Mirrors (whose compass a turn of `north` cannot carry) on a plan with no site: every
      // criterion, and R12's score and count (a mirror relabels E and W, never their number).
      if (!site)
        for (const g of corpusElements(rel).filter((x) => x.mirror))
          if (view(report(wrapperSource(rel, g, { north: ast.north })), false, "count") !== view(p0, false, "count"))
            moved.push(g.name);
      expect(moved).toEqual([]);
    }, 120_000);
  }
});

/** A report with the main entrance's readers set aside where the street chooses it: R3 and the
 *  `zoning` subscore it feeds, and R38 (RM9.20: the room the main entrance opens into) with its
 *  skips and the `circulation` subscore it feeds. R14's and R16's own entries are still compared. */
const withoutR3 = (r: TasteReport): TasteReport => ({
  ...r,
  coverage: { ...r.coverage, skipped: r.coverage.skipped.filter((s) => s.criterion !== "R38") },
  subscores: { ...r.subscores, zoning: null, circulation: null },
  criteria: r.criteria.filter((c) => c.id !== "R3" && c.id !== "R38"),
});

/** The turns and mirrors, north fixed. */
const FIXED_NORTH_FRAMES = D4_TEST_ELEMENTS.filter((x) => x.name !== "e" && !x.translate);

describe("with north fixed, every criterion but the compass readers (R12; R3 and R38 where the street chooses the entrance) is invariant under D4", () => {
  for (const rel of ELIGIBLE_EXAMPLES) {
    it(rel, () => {
      const ast = astOf(rel);
      const src0 = wrapperSource(rel, null);
      const street0 = ast.site !== undefined && streetChosen(src0);
      const moved: string[] = [];
      for (const g of FIXED_NORTH_FRAMES) {
        const src = wrapperSource(rel, g, { north: ast.north });
        // R3 is set aside for this pair when either side's entrance is the street's choice.
        const aside = street0 || (ast.site !== undefined && streetChosen(src));
        const set = (r: TasteReport): TasteReport => (aside ? withoutR3(r) : r);
        if (view(set(report(src)), false, "none") !== view(set(report(src0)), false, "none")) moved.push(g.name);
      }
      expect(moved).toEqual([]);
    }, 120_000);
  }

  /** The street-chosen plans on which `part` (the report with the OTHER entrance reader set aside)
   *  moves under some turn or mirror: each exemption is pinned on its own, so it fails when unneeded. */
  const moversOf = (part: (r: TasteReport) => TasteReport): string[] =>
    ELIGIBLE_EXAMPLES.filter((rel) => astOf(rel).site !== undefined && streetChosen(wrapperSource(rel, null))).filter(
      (rel) => {
        const ast = astOf(rel);
        const p0 = view(part(report(wrapperSource(rel, null))), false, "none");
        return FIXED_NORTH_FRAMES.some(
          (g) => view(part(report(wrapperSource(rel, g, { north: ast.north }))), false, "none") !== p0,
        );
      },
    );

  it("the street-chosen exemption is not vacuous for R3: with R38 set aside, R3 really moves", () => {
    const withoutR38 = (r: TasteReport): TasteReport => ({
      ...r,
      coverage: { ...r.coverage, skipped: r.coverage.skipped.filter((s) => s.criterion !== "R38") },
      subscores: { ...r.subscores, circulation: null },
      criteria: r.criteria.filter((c) => c.id !== "R38"),
    });
    expect(moversOf(withoutR38).length, "no street-chosen plan moves R3: its exemption guards nothing").toBeGreaterThan(
      0,
    );
  }, 120_000);

  it("the street-chosen exemption is not vacuous for R38: with R3 set aside, R38 really moves", () => {
    const withoutR3Only = (r: TasteReport): TasteReport => ({
      ...r,
      subscores: { ...r.subscores, zoning: null },
      criteria: r.criteria.filter((c) => c.id !== "R3"),
    });
    expect(
      moversOf(withoutR3Only).length,
      "no street-chosen plan moves R38: its exemption guards nothing",
    ).toBeGreaterThan(0);
  }, 120_000);
});

/**
 * R20 (wet-room stacking) on storeys the oracle's frames never reach (it places only single-storey
 * examples): its overlap verdict is decided on the 0.001 mm lattice, so a plan written off the grid
 * reads the same moved as at the origin. A WC 2048.3 mm wide under a bath from x = 2047.3 overlaps it
 * by exactly 1 mm, which is not stacked (the margin is more than 1 mm) at either offset; a float test
 * of the same floors read 2 of 2 at the origin and 0 of 2 moved 1000 mm (red team of #1007, S1).
 */
describe("R20 is invariant under translation, off the grid", () => {
  /** The WC at `wcX`, `wcW` wide; the bath at `bathX`, as an author would write the decimals. */
  const plan = (wcX: string, wcW: string, bathX: string): string =>
    [
      'plan "Stack" {',
      "  units mm",
      `  level 1 "Ground" { room id=w at (${wcX},0) size ${wcW}x2000 label "WC" uses wc }`,
      `  level 2 "First" { room id=b at (${bathX},0) size 2000x2000 label "Bath" uses bath }`,
      "}",
    ].join("\n");
  const r20 = (src: string) => taste(src).criteria.find((c) => c.id === "R20")!.measured;

  it("an overlap of exactly 1 mm is not stacked, at the origin or moved 1000 mm", () => {
    expect(r20(plan("0", "2048.3", "2047.3"))).toEqual({ num: 0, den: 2 });
    expect(r20(plan("1000", "2048.3", "3047.3"))).toEqual({ num: 0, den: 2 });
  });

  it("an overlap of 1.1 mm is stacked at both", () => {
    expect(r20(plan("0", "2048.4", "2047.3"))).toEqual({ num: 2, den: 2 });
    expect(r20(plan("1000", "2048.4", "3047.3"))).toEqual({ num: 2, den: 2 });
  });
});
