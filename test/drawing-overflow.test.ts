/**
 * `sheet.drawing_fits` and `W_DRAWING_OVERFLOW`.
 *
 * ## The defect
 *
 * `resolveSheetSpec` → `fitsOnSheet` → `usablePlanMm` decided whether a drawing fits its
 * declared `paper` from **the building's outer-face extent**. A plan also draws a
 * `roof` eaves line, `outdoor` ground, a `fence` and a `site … boundary` —
 * none of it in that extent, so none of it could make the fit test say no. A 4 × 3 m
 * cottage with a 40 m yard reported `sheet.fits === true` and was issued on a page 46,600
 * plan mm tall against a paper height of 29,700 — 57% over, with **no diagnostic of any
 * kind**. That is the `tableRows` defect's shape (a band the layout draws and the
 * rule does not reserve) one layer out.
 *
 * ## What is reported, and what is deliberately NOT claimed
 *
 * `fits` stays the building-vs-paper claim it has always been — auto-fit chooses a
 * denominator against it and `W_SCALE_OVERFLOW` reports it — and the residual is reported
 * beside it rather than folded into it. Widening `fits` would move which denominator
 * auto-fit picks on every site plan and raise `W_SCALE_OVERFLOW` on drawings that are
 * perfectly issuable today, which is a false-positive generator. Reporting the residual is
 * the move `circulation.unmeasured[]` made for silently dropped rooms.
 *
 * **The signal is `drawingFits`, and it is NOT "the page grew".** That distinction is the
 * whole reason this file names what it names. The measured page fact needs a laid-out
 * Scene (`SceneSheet.grown`), and `describe()` never builds one — so the closed-form
 * residual is the same fit rule on a wider extent, measured against the drawing area the
 * layout will leave (since card SR7.1e, the margins it grows around the chains, axis bubbles,
 * title block and tables, rather than a margin plus each band). Where that model is exact a
 * warning and a grown page coincide, and the suites below pin that; where it is not (see
 * `ResolvedSheet.drawingFits`) they part, so nobody renames this to `grown`.
 */

import { worldFor } from "./helpers/world.js";
import { describe as suite, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve as resolvePath } from "node:path";
import { compile, describe as describePlan, finish } from "../src/index.js";
import type { World } from "../src/world.js";

const ROOT = resolvePath(__dirname, "..");

/** A Node-fs World for import resolution, mirroring the CLI's `makeNodeWorld`. */

/** The original reproduction, verbatim. */
const REPRO = `plan "g" { units mm paper A4 portrait scale 1:100
  wall id=s exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
  room id=r at (0,0) size 4000x3000 label "R" uses living
  outdoor id=y lawn at (0,3500) size 4000x40000 label "Yard"
}`;

/** The same plan with the yard cut back to something the sheet can hold. */
const REPRO_OK = REPRO.replace("size 4000x40000", "size 4000x4000");

const codesOf = (src: string, world?: World): string[] =>
  compile(src, { noCache: true, ...(world ? { world } : {}) }).diagnostics.map((d) => d.code ?? "");

suite("4.9 — the reproduction", () => {
  it("raises W_DRAWING_OVERFLOW where nothing was raised before", () => {
    const r = compile(REPRO, { noCache: true });
    expect(r.errors).toEqual([]);
    const w = r.diagnostics.filter((d) => d.code === "W_DRAWING_OVERFLOW");
    expect(w).toHaveLength(1);
    expect(w[0]!.severity).toBe("warning");
    // The building really does fit: this is the residual, not a re-statement of the fit test.
    expect(r.diagnostics.filter((d) => d.code === "W_SCALE_OVERFLOW")).toEqual([]);
    expect(r.scene!.sheet!.fits).toBe(true);
  });

  it("the page really is 46600 × the A4 it declares (the bytes, not the rule's say-so)", () => {
    const sheet = compile(REPRO, { noCache: true }).scene!.sheet!;
    expect(sheet.widthMm * sheet.denom).toBe(21_000);
    expect(sheet.heightMm * sheet.denom).toBe(29_700);
    expect(sheet.page.w).toBe(21_000);
    expect(sheet.page.h).toBe(46_600);
    // 46600 / 29700 - 1 = 0.5690…
    expect(sheet.page.h / (sheet.heightMm * sheet.denom) - 1).toBeCloseTo(0.569, 3);
  });

  it("states the paper, the drawing, and the overflow on each axis", () => {
    const m = compile(REPRO, { noCache: true }).diagnostics.find((d) => d.code === "W_DRAWING_OVERFLOW")!.message;
    expect(m).toContain("A4 portrait");
    expect(m).toContain("1:100");
    // The drawn extent: the shell's outer faces (-100 … 4100) unioned with the yard
    // (0 … 43500), i.e. 4200 × 43600. Measured from the source coordinates, not quoted
    // back from the implementation.
    expect(m).toContain("4200×43600");
    expect(m).toContain("of drawing area");
    expect(m).toMatch(/over by none across and \d+ mm down/);
  });

  it("points at the `paper` statement it is about", () => {
    const d = compile(REPRO, { noCache: true }).diagnostics.find((x) => x.code === "W_DRAWING_OVERFLOW")!;
    expect(REPRO.slice(d.span!.start, d.span!.end)).toBe("paper A4 portrait");
  });

  it("carries no machine-applicable fix — every remedy rewrites an authored decision", () => {
    const d = compile(REPRO, { noCache: true }).diagnostics.find((x) => x.code === "W_DRAWING_OVERFLOW")!;
    expect(d.fixes ?? []).toEqual([]);
  });

  it("stands down when the same plan's ground is small enough", () => {
    expect(codesOf(REPRO_OK)).toEqual([]);
    expect(describePlan(REPRO_OK).sheet!.fits).toBe(true);
    expect(describePlan(REPRO_OK).sheet).not.toHaveProperty("drawing_fits");
  });
});

/** The overflow message of `src`, which must raise exactly one `W_DRAWING_OVERFLOW`. */
const overflowMessage = (src: string): string => {
  const ds = compile(src, { noCache: true }).diagnostics.filter((d) => d.code === "W_DRAWING_OVERFLOW");
  expect(ds).toHaveLength(1);
  return ds[0]!.message;
};

suite("a plan with no building (card SR7.1k)", () => {
  // Only ground: no room and no wall, so the building's outer-face extent is 0 × 0 and the fit test
  // measures nothing. The message must not say a building fits or that the overrun lies beyond its faces.
  const GROUND = `plan "g" { units mm paper A4 portrait scale 1:100
  outdoor id=y lawn at (0,0) size 4000x40000 label "Yard"
}`;
  const STOREYS = `plan "g" { units mm paper A4 portrait scale 1:100
  level 1 "Ground" {
    outdoor id=y lawn at (0,0) size 4000x40000 label "Yard"
  }
  level 2 "Upper" {
    outdoor id=d paving at (0,0) size 3000x3000 label "Deck"
  }
}`;

  for (const [name, src] of [
    ["one storey", GROUND],
    ["two storeys", STOREYS],
  ] as const)
    it(`${name}: says the plan has no building to fit`, () => {
      const m = overflowMessage(src);
      expect(m).toMatch(/^The plan has no room and no wall that stays, and the DRAWING/);
      expect(m).not.toContain("BUILDING fits");
      expect(m).not.toContain("beyond the building");
      expect(m).toMatch(/over by none across and \d+ mm down/);
    });

  it("a plan with a building keeps the building's wording", () => {
    const m = overflowMessage(REPRO);
    expect(m).toMatch(/^The BUILDING fits A4 portrait at 1:100, but the whole DRAWING does not/);
    expect(m).toContain("what is drawn beyond the building's outer faces");
  });
});

suite("4.9 — describe().sheet.drawing_fits", () => {
  it("is present and false exactly when the whole drawing does not fit", () => {
    expect(describePlan(REPRO).sheet!.drawing_fits).toBe(false);
    expect(describePlan(REPRO_OK).sheet!.drawing_fits).toBeUndefined();
  });

  it("is CONDITIONAL, so a sheet whose drawing fits describes exactly as before the key existed", () => {
    // The byte-identity law for a new key: a plan that does not exercise it must describe
    // byte-for-byte as it did. An always-present boolean would have moved every payload of
    // every plan that declares `paper`.
    const keys = Object.keys(describePlan(REPRO_OK).sheet!);
    expect(keys).toEqual(["paper", "orientation", "scale_denominator", "scale_auto", "fits"]);
    expect(Object.keys(describePlan(REPRO).sheet!)).toEqual([...keys, "drawing_fits"]);
  });

  it("agrees with the diagnostic on every shipped example", () => {
    for (const [name, src, world] of shippedExamples()) {
      const d = describePlan(src, { world });
      if (!d.sheet) continue;
      const raised = codesOf(src, world).includes("W_DRAWING_OVERFLOW");
      const reported = d.sheet.drawing_fits === false;
      // Not equality: the warning stands down when `W_SCALE_OVERFLOW` already covers the
      // plan, so `raised` implies `reported` and not the reverse.
      expect(raised && !reported, `${name}: warned without reporting`).toBe(false);
    }
  }, 30_000);
});

suite("4.9 — the two warnings are mutually exclusive, and `fits` did not move", () => {
  /** A building far too big for its own sheet: the `W_SCALE_OVERFLOW` condition. */
  const TOO_BIG = `plan "g" { units mm paper A4 portrait scale 1:1
  wall id=s exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
  room id=r at (0,0) size 8000x6000 label "R" uses living
  outdoor id=y lawn at (0,7000) size 8000x40000 label "Yard"
}`;

  it("a building that overflows gets W_SCALE_OVERFLOW and NOT the new one", () => {
    const codes = codesOf(TOO_BIG);
    expect(codes.filter((c) => c === "W_SCALE_OVERFLOW")).toHaveLength(1);
    expect(codes.filter((c) => c === "W_DRAWING_OVERFLOW")).toHaveLength(0);
  });

  it("…but `drawing_fits` is still reported false there — the fact is not suppressed", () => {
    // The warning is suppressed to avoid repeating W_SCALE_OVERFLOW; the FACT is not, so a
    // consumer reading `describe --json` sees the same thing either way.
    expect(describePlan(TOO_BIG).sheet!.drawing_fits).toBe(false);
    expect(describePlan(TOO_BIG).sheet!.fits).toBe(false);
  });

  it("`fits === false` implies `drawing_fits === false`, over the whole shipped corpus", () => {
    // Not a coincidence: the drawn extent CONTAINS the building extent by construction,
    // measured by the same `fitsOnSheet` rule. This is what makes the suppression above
    // safe — there is no plan the building fails and the drawing passes.
    let checked = 0;
    for (const [name, src, world] of shippedExamples()) {
      const s = describePlan(src, { world }).sheet;
      if (!s) continue;
      checked++;
      if (s.fits === false) expect(s.drawing_fits, `${name}`).toBe(false);
    }
    expect(checked).toBeGreaterThan(10);
  }, 30_000);

  it("ground never moves the denominator auto-fit picks (this is option (b), not (a))", () => {
    // The reason the residual is reported rather than folded into `fits`: feeding ground
    // into the fit extent would re-scale every site plan. Same building, same sheet, a
    // yard added — the chosen denominator must not budge.
    const body = `plan "g" { units mm paper A3 landscape
  wall id=s exterior thickness 200 { (0,0) (12000,0) (12000,8000) (0,8000) close }
  room id=r at (0,0) size 12000x8000 label "R" uses living
`;
    const bare = `${body}}`;
    const withGround = `${body}  outdoor id=y lawn at (0,9000) size 12000x30000 label "Yard"
}`;
    const a = describePlan(bare).sheet!;
    const b = describePlan(withGround).sheet!;
    expect(a.scale_auto).toBe(true);
    expect(b.scale_auto).toBe(true);
    expect(b.scale_denominator).toBe(a.scale_denominator);
    expect(b.fits).toBe(a.fits);
    // …and the residual is what carries the new information instead.
    expect(a.drawing_fits).toBeUndefined();
    expect(b.drawing_fits).toBe(false);
  });
});

suite("4.9 — it is not named for the page, and the corpus shows where they agree", () => {
  /**
   * The pin that stops this being renamed `grown`: the fit decides without a Scene, so it can
   * disagree with the laid-out page (see `ResolvedSheet.drawingFits`).
   *
   * Since fix/examples-sound (2026-10-27) no shipped example overflows: each was refitted to its
   * sheet. These pins read each example AS IT WAS, its current source with the one sheet or
   * eaves line put back ({@link exampleAsWas}), so the overflow they measure is still a real plan's.
   *
   * `courtyard-house` raised the warning — its `roof overhang 600` put the eaves at
   * 17500 × 13000 against 35350 × 12910 mm of drawing area, 90 mm over — and its page came
   * out **exactly A3**. Since card SR7.1b it does not warn: its 600 mm of eaves lie inside the
   * 1825 mm `dims auto` band, which the drawing test had reserved a second time past the eaves.
   * `garden-house`, whose 22 × 22 m lot line overran by 4050 mm (400 mm after SR7.1b), was issued
   * 1.0% taller than its A2 while its `dims auto` chain stood past the garden's far edge; since card
   * SR7.1 the chain stands one slot off the house, inside the lot, and the page comes out exactly
   * A2. Since card SR7.1e it does not warn either: the sheet no longer reserves its margin under
   * the chains and the title block, which the layout stands in that margin.
   */
  it("courtyard-house no longer warns (SR7.1b: its eaves lie inside its `dims auto` band) and is paper-sized", () => {
    const [, src, world] = exampleAsWas("courtyard-house");
    expect(codesOf(src, world)).not.toContain("W_DRAWING_OVERFLOW");
    const sheet = compile(src, { world, noCache: true }).scene!.sheet!;
    expect(sheet.page.w).toBe(sheet.widthMm * sheet.denom);
    expect(sheet.page.h).toBe(sheet.heightMm * sheet.denom);
    expect(sheet.grown).toBe(false);
  });

  it("garden-house no longer warns (SR7.1e) and is issued exactly paper-sized (SR7.1)", () => {
    const [, src, world] = exampleAsWas("garden-house");
    expect(codesOf(src, world)).not.toContain("W_DRAWING_OVERFLOW");
    expect(describePlan(src, { world }).sheet).not.toHaveProperty("drawing_fits");
    for (const p of compile(src, { world, noCache: true }).pages!) {
      const sheet = p.scene.sheet!;
      // Until SR7.1 the overall chain stood past the south planting bed, and the page grew 1.0% to
      // hold it (`page.h / (heightMm × denom) − 1` ≈ 0.0101).
      expect(sheet.page.w).toBe(sheet.widthMm * sheet.denom);
      expect(sheet.page.h).toBe(sheet.heightMm * sheet.denom);
      expect(sheet.grown).toBe(false);
    }
  });

  it("exactly these shipped examples report the residual", () => {
    // A corpus gate, not a constant: re-measure it when an example's ground, eaves or
    // sheet changes, and say which and why.
    const reported: string[] = [];
    const warned: string[] = [];
    for (const [name, src, world] of shippedExamples()) {
      const s = describePlan(src, { world }).sheet;
      if (s?.drawing_fits === false) reported.push(name);
      if (codesOf(src, world).includes("W_DRAWING_OVERFLOW")) warned.push(name);
    }
    // Since fix/examples-sound (2026-10-27) every example fits its sheet; the four that
    // overflowed are measured as they were below.
    expect(reported.sort()).toEqual([]);
    expect(warned.sort()).toEqual([]);
  }, 30_000);

  it("of the four examples as they were before fix/examples-sound, one still overflows, and its page grows", () => {
    const reported: string[] = [];
    const warned: string[] = [];
    for (const name of Object.keys(AS_WAS)) {
      const [, src, world] = exampleAsWas(name);
      if (describePlan(src, { world }).sheet?.drawing_fits === false) reported.push(name);
      if (codesOf(src, world).includes("W_DRAWING_OVERFLOW")) warned.push(name);
    }
    // `courtyard-house` left both lists with card SR7.1b; `garden-house` and `materials` (which had
    // taken `W_SCALE_OVERFLOW`, its building on its old A3) with card SR7.1e, and `hillside-villa`'s
    // building now fits its old A2, so its drawing takes this warning rather than that one.
    expect(reported.sort()).toEqual(["hillside-villa"]);
    expect(warned.sort()).toEqual(["hillside-villa"]);
    const [, src, world] = exampleAsWas("hillside-villa");
    const [ground, upper] = compile(src, { world, noCache: true }).pages!.map((p) => p.scene.sheet!);
    expect(ground!.grown).toBe(true);
    expect(upper!.grown).toBe(false);
  });
});

suite("4.9 — a multi-storey plan is measured as one building", () => {
  const LEVELS = `plan "g" { units mm paper A4 portrait scale 1:100
  level 1 "G" {
    wall id=s1 exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
    room id=r1 at (0,0) size 4000x3000 label "R" uses living
  }
  level 2 "1" {
    wall id=s2 exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
    room id=r2 at (0,0) size 4000x3000 label "R" uses bedroom
    outdoor id=b balcony at (0,3500) size 4000x40000 label "Deck"
  }
}`;

  it("an UPPER storey's ground grows the shared sheet, and warns ONCE", () => {
    const r = compile(LEVELS, { noCache: true });
    expect(r.pages).toHaveLength(2);
    const w = r.diagnostics.filter((d) => d.code === "W_DRAWING_OVERFLOW");
    expect(w).toHaveLength(1);
    // Raised for the building, so it carries no `level` — exactly as W_SCALE_OVERFLOW does.
    expect(w[0]!.level).toBeUndefined();
    // Every page adopts the one sheet, so every page reports the residual.
    for (const p of r.pages!) expect(p.scene.sheet!.drawingFits).toBe(false);
  });

  /**
   * `test/fixtures/storeys-eaves-overflow.arch` (PS2.77): its building fits A4 landscape at 1:75,
   * and its first floor carries a `roof overhang 3000`. Its `dims auto all` chains stand 18.25 mm
   * × 75 = 1368.75 plan mm past each outer face, and the drawing area does not reserve them where
   * the eaves already reach that far (card SR7.1b), nor a margin on top of them (the layout keeps
   * the larger of the two), so eaves out to 2000 fit. At the 1000 the fixture first carried it had
   * raised the warning only because the band was reserved a second time past the eaves
   * (`… against 17288×8288 mm of drawing area, over by … 913 mm down`).
   */
  const FIXTURE = readFileSync(join(ROOT, "test", "fixtures", "storeys-eaves-overflow.arch"), "utf8");
  const ROOF = "    roof overhang 3000\n";

  it("UPPER-storey eaves past the band overflow: warned once, for the building, and every storey reports it", () => {
    const r = compile(FIXTURE, { noCache: true });
    expect(r.errors).toEqual([]);
    expect(r.diagnostics.map((d) => d.code)).toEqual(["W_DRAWING_OVERFLOW"]);
    expect(r.diagnostics[0]!.level).toBeUndefined();
    expect(FIXTURE.slice(r.diagnostics[0]!.span!.start, r.diagnostics[0]!.span!.end)).toBe("paper A4 landscape");
    // 7200 of shell + 2 × 3000 of eaves = 13200 down, against A4's 210 mm × 75 = 15750 less the
    // 15 mm top margin (the eaves hold the band) and the 33 mm of title block and tables below:
    // 15750 − 1125 − 2475 = 12150.
    expect(r.diagnostics[0]!.message).toContain("14200×13200 mm against 20025×12150 mm");
    expect(r.diagnostics[0]!.message).toContain("over by none across and 1050 mm down");
    expect(r.pages).toHaveLength(2);
    for (const p of r.pages!) expect(p.scene.sheet!.drawingFits).toBe(false);
    // The bytes agree: the ground floor is issued on its paper, the upper floor 1050 mm taller.
    const [g, up] = r.pages!.map((p) => p.scene.sheet!);
    expect([g!.page.w, g!.page.h]).toEqual([22_275, 15_750]);
    expect(up!.page.w).toBe(22_275);
    expect(up!.page.h - 15_750).toBeCloseTo(1050, 6);
    const d = describePlan(FIXTURE);
    expect(d.sheet!.fits).toBe(true);
    expect(d.sheet!.drawing_fits).toBe(false);
    expect(d.levels!.map((l) => l.sheet?.drawing_fits)).toEqual([false, false]);
  });

  it("eaves inside the band and its margin fit: at 2000 the drawing fits and the page is paper-sized", () => {
    expect(FIXTURE.split(ROOF)).toHaveLength(2);
    const inside = FIXTURE.replace(ROOF, "    roof overhang 2000\n");
    const r = compile(inside, { noCache: true });
    expect(r.diagnostics.map((d) => d.code)).toEqual([]);
    for (const p of r.pages!) {
      expect(p.scene.sheet!.drawingFits).toBe(true);
      expect(p.scene.sheet!.grown).toBe(false);
    }
    expect(describePlan(inside).sheet).not.toHaveProperty("drawing_fits");
  });

  it("…and its roof is the whole cause: without it the fixture is clean and every storey fits", () => {
    expect(FIXTURE.split(ROOF)).toHaveLength(2);
    const bare = FIXTURE.replace(ROOF, "");
    expect(codesOf(bare)).toEqual([]);
    const d = describePlan(bare);
    expect(d.sheet!.fits).toBe(true);
    expect(d.sheet).not.toHaveProperty("drawing_fits");
    expect(d.levels!.map((l) => l.sheet && "drawing_fits" in l.sheet)).toEqual([false, false]);
  });
});

suite("SR7.1b — the `dims auto` band is reserved once, not again beyond the ground", () => {
  /**
   * The chains stand off the building's outer faces (card SR7.1), so on a plan with ground
   * around the building the band lies ON the ground, inside the drawn extent. The drawing
   * test reserved it a second time beyond the ground. Measured from the source: the shell's
   * outer faces run -100 … 8100 × -100 … 10100; the band is 7.3 dimension fonts × 2.5 mm =
   * 18.25 mm of sheet, 1825 plan mm at 1:100; A4 portrait less 2 × 15 mm margins is 180 mm
   * across, 18000 plan mm, and 14350 once both bands are taken out.
   */
  const plan = (
    lawn: string,
    dims = "  dims auto overall\n",
  ): string => `plan "g" { units mm paper A4 portrait scale 1:100
${dims}  wall id=s exterior thickness 200 { (0,0) (8000,0) (8000,10000) (0,10000) close }
  room id=r at (0,0) size 8000x10000 label "R" uses living
  outdoor id=y lawn polygon ${lawn} label "Garden"
}`;
  // 3900 of ground past every face, more than the 1825 band: the band is wholly on the lawn.
  const RING = plan("(-4000,-4000) (12000,-4000) (12000,14000) (-4000,14000)");
  // 500 past the left face, less than the band: 500 of it is on the lawn, 1325 past it.
  const STRIP = plan("(-600,-4000) (14000,-4000) (14000,14000) (-600,14000)");
  // 5900 past every face: the lawn really is too wide, by (20000 - 2 × 1825) - 14350 = 2000.
  const WIDE = plan("(-6000,-6000) (14000,-6000) (14000,16000) (-6000,16000)");

  it("a lawn wider than the band around a `dims auto` building fits, and is issued paper-sized", () => {
    // Before the fix: `16000×18000 mm against 14350×21590 mm of drawing area, over by 1650 mm
    // across`. The band is given back on both sides: 14350 + 2 × 1825 = 18000 ≥ 16000.
    expect(codesOf(RING)).not.toContain("W_DRAWING_OVERFLOW");
    const s = describePlan(RING).sheet!;
    expect(s.fits).toBe(true);
    expect(s).not.toHaveProperty("drawing_fits");
    // The bytes agree: the laid-out page is exactly the paper.
    const sheet = compile(RING, { noCache: true }).scene!.sheet!;
    expect(sheet.grown).toBe(false);
    expect(sheet.page.w).toBe(sheet.widthMm * sheet.denom);
  });

  it("gives back only the part of the band the ground holds", () => {
    // Left: 500 on the lawn (1325 still reserved past it); right: the whole 1825. Before the
    // fix: `14600×18000 mm against 14350×21590`, over by 250.
    expect(codesOf(STRIP)).not.toContain("W_DRAWING_OVERFLOW");
    expect(describePlan(STRIP).sheet).not.toHaveProperty("drawing_fits");
  });

  it("still warns when the ground itself overruns, quoting the area the drawing is measured against", () => {
    const d = compile(WIDE, { noCache: true }).diagnostics.filter((x) => x.code === "W_DRAWING_OVERFLOW");
    expect(d).toHaveLength(1);
    // The lawn holds the band, so each side keeps its 15 mm margin: 210 − 2 × 15 = 180 mm, 18000
    // across; 297 − 15 at the top − 15 of title block below = 267 mm, 26700 down.
    expect(d[0]!.message).toContain("everything drawn measures 20000×22000 mm against 18000×26700 mm of drawing area");
    expect(d[0]!.message).toContain("over by 2000 mm across and none down");
    expect(describePlan(WIDE).sheet!.drawing_fits).toBe(false);
  });

  it("without `dims auto` nothing is given back: the same numbers as before the fix", () => {
    const d = compile(plan("(-6000,-6000) (14000,-6000) (14000,16000) (-6000,16000)", ""), {
      noCache: true,
    }).diagnostics.filter((x) => x.code === "W_DRAWING_OVERFLOW");
    // No band at all: 210 − 2 × 15 = 180 mm, 18000 across.
    expect(d[0]!.message).toContain("against 18000×");
    expect(d[0]!.message).toContain("over by 2000 mm across");
  });

  it("`fits` and the auto-fit denominator do not read the ground", () => {
    const auto = (src: string): string => src.replace(" scale 1:100", "");
    const bare = auto(plan("(0,0) (8000,0) (8000,10000) (0,10000)"));
    for (const src of [auto(RING), auto(WIDE)]) {
      expect(describePlan(src).sheet!.scale_denominator).toBe(describePlan(bare).sheet!.scale_denominator);
      expect(describePlan(src).sheet!.fits).toBe(describePlan(bare).sheet!.fits);
    }
  });

  it("a multi-storey plan gives each storey back the band its own ground holds", () => {
    // Ground on the ground floor only. A maximum over the storeys would pair the ground floor's
    // width with the upper floor's ground (none) and give nothing back.
    const LEVELS = `plan "g" { units mm paper A4 portrait scale 1:100
  dims auto overall
  level 1 "G" {
    wall id=s1 exterior thickness 200 { (0,0) (8000,0) (8000,10000) (0,10000) close }
    room id=r1 at (0,0) size 8000x10000 label "R" uses living
    outdoor id=y lawn polygon (-4000,-4000) (12000,-4000) (12000,14000) (-4000,14000) label "Garden"
  }
  level 2 "1" {
    wall id=s2 exterior thickness 200 { (0,0) (8000,0) (8000,10000) (0,10000) close }
    room id=r2 at (0,0) size 8000x10000 label "R" uses bedroom
  }
}`;
    expect(codesOf(LEVELS)).not.toContain("W_DRAWING_OVERFLOW");
    expect(describePlan(LEVELS).sheet).not.toHaveProperty("drawing_fits");
  });

  it("with no building there is no chain, so none of the band is reserved", () => {
    const GROUND_ONLY = `plan "g" { units mm paper A4 portrait scale 1:100
  dims auto all
  outdoor id=y lawn at (0,0) size 17000x27000 label "Yard"
}`;
    // Before the fix: `17000×27000 mm against 14350×21590 mm`, the band reserved for chains
    // that are never drawn. Now the area is the paper less its margins and chrome alone, and
    // the overrun is the page's growth.
    const r = compile(GROUND_ONLY, { noCache: true });
    expect(r.svg).not.toContain("NaN");
    const d = r.diagnostics.filter((x) => x.code === "W_DRAWING_OVERFLOW");
    expect(d).toHaveLength(1);
    expect(d[0]!.message).toContain("everything drawn measures 17000×27000 mm against 18000×26700 mm of drawing area");
    expect(d[0]!.message).toContain("over by none across and 300 mm down");
    expect(r.scene!.sheet!.page.h - 29_700).toBeCloseTo(300, 6);
    // 1000 shorter, it fits and is issued on its paper (until card SR7.1e the sheet reserved
    // its 15 mm bottom margin on top of the title block the layout stands in that margin).
    const fitting = compile(GROUND_ONLY.replace("17000x27000", "17000x26000"), { noCache: true });
    expect(fitting.diagnostics.map((x) => x.code)).toEqual([]);
    expect(fitting.scene!.sheet!.grown).toBe(false);
  });

  /**
   * A hand-written `dim`'s `bounds()` are its two measured points, but its offset line, ticks
   * and number are drawn past them and the page margin grows to hold them. The drawing fit
   * measures them, at the scale in force, the way the margin does (`reachPoints`). Here the
   * dim stands off the lawn's east edge: its line at x = 15500, its number 0.7 + 1 dimension
   * fonts (175 + 250) further out, so the drawing runs to x = 15925, 20925 wide, 2925 past the
   * lawn. That ink stands in the east margin, which the layout grows to the ink plus a gap
   * (2925 + 500), 1925 past the 1500 margin the sheet keeps there: the overrun the warning quotes
   * is the page's growth.
   */
  const handDim = (dims: string): string => `plan "g" { units mm paper A4 portrait scale 1:100
${dims}  wall id=s exterior thickness 200 { (0,0) (8000,0) (8000,10000) (0,10000) close }
  room id=r at (0,0) size 8000x10000 label "R" uses living
  outdoor id=y lawn polygon (-5000,-2000) (13000,-2000) (13000,12000) (-5000,12000) label "Garden"
  dim (13000,-2000)->(13000,12000) offset -2500
}`;

  it("a hand `dim` drawn past the ground is measured, so a page it grows is warned about", () => {
    for (const src of [handDim("  dims auto overall\n"), handDim("")]) {
      const r = compile(src, { noCache: true });
      const d = r.diagnostics.filter((x) => x.code === "W_DRAWING_OVERFLOW");
      // Before: with `dims auto`, `18000×14000 mm against 14350×21590 mm, over by 3650 mm across`
      // (the dim's line and number unmeasured); without it, no warning at all. The page grew
      // to 22925 wide either way.
      expect(d).toHaveLength(1);
      // With `dims auto` the ground holds the band on every side; without, there is none: each
      // side keeps its margin either way, 18000 × 26700, plus the ink that margin holds (1000
      // of the 2925 east: the layout grows that margin to the ink plus 500; 125 north).
      expect(d[0]!.message).toContain("everything drawn measures 20925×14170 mm against 19000×26825 mm");
      expect(d[0]!.message).toContain("over by 1925 mm across and none down");
      const sheet = r.scene!.sheet!;
      expect(sheet.page.w - sheet.widthMm * sheet.denom).toBeCloseTo(1925, 6);
      expect(sheet.page.h).toBe(sheet.heightMm * sheet.denom);
    }
  });

  it("a multi-storey message quotes, per axis, the storey that overruns the most", () => {
    // Level 1's lawn overruns across, level 2's deck down; each axis quotes its own storey,
    // and both pages grow on that axis.
    const MS = `plan "g" { units mm paper A4 portrait scale 1:100
  dims auto overall
  level 1 "G" {
    wall id=s1 exterior thickness 200 { (0,0) (8000,0) (8000,10000) (0,10000) close }
    room id=r1 at (0,0) size 8000x10000 label "R" uses living
    outdoor id=y lawn polygon (-6000,0) (14000,0) (14000,10000) (-6000,10000) label "Garden"
  }
  level 2 "1" {
    wall id=s2 exterior thickness 200 { (0,0) (8000,0) (8000,10000) (0,10000) close }
    room id=r2 at (0,0) size 8000x10000 label "R" uses bedroom
    outdoor id=t deck polygon (0,-8000) (8000,-8000) (8000,19000) (0,19000) label "Deck"
  }
}`;
    const r = compile(MS, { noCache: true });
    const d = r.diagnostics.filter((x) => x.code === "W_DRAWING_OVERFLOW");
    expect(d).toHaveLength(1);
    // Across: level 1, 20000 against 21000 less two 1500 margins (its lawn holds the band); down:
    // level 2, 27000 against 29700 less the 1500 top margin and the 1920 of title block below
    // (a storey's carries a LEVEL row), 26280; its deck holds the band on both faces.
    expect(d[0]!.message).toContain("everything drawn measures 20000×27000 mm against 18000×26280 mm");
    expect(d[0]!.message).toContain("over by 2000 mm across and 720 mm down");
    // Each page grows on its axis by exactly what the message quotes.
    const [l1, l2] = r.pages!.map((p) => p.scene.sheet!);
    expect(l1!.page.w - 21_000).toBeCloseTo(2000, 6);
    expect(l1!.page.h).toBe(29_700);
    expect(l2!.page.w).toBe(21_000);
    expect(l2!.page.h - 29_700).toBeCloseTo(720, 6);
  });
});

suite("SR7.1e — the fit reserves what the layout places, so a warning is a page that grows", () => {
  /**
   * The layout grows each page margin from 15 mm to what stands past the drawing plus a gap
   * (`layoutChrome`): the `dims auto` chains, the positioning-axis bubbles, and below the
   * drawing the title block and tables. Until this card the fit reserved the margin AND the
   * band (and the margin AND the title block), so a plan whose page came out paper-sized could
   * still warn. A4 portrait at 1:100 here: 21000 × 29700 plan mm of paper.
   */
  const box = (w: number, h: number, settings: string): string => `plan "g" { units mm paper A4 portrait scale 1:100
${settings}  wall id=s exterior thickness 200 { (0,0) (${w},0) (${w},${h}) (0,${h}) close }
  room id=r at (0,0) size ${w}x${h} label "R" uses living
}`;
  const page = (src: string): { w: number; h: number } => compile(src, { noCache: true }).scene!.sheet!.page;
  const fitCodes = (src: string): string[] =>
    codesOf(src).filter((c) => c === "W_SCALE_OVERFLOW" || c === "W_DRAWING_OVERFLOW");

  it("a chain stands in the margin: the band is reserved as the larger of the two, not on top of it", () => {
    // `dims auto overall` chains the bottom and the left, 1825 past the face; the page keeps
    // max(1500, 1825 + 500) = 2325 there and 1500 on the right: 21000 − 3825 = 17175 across.
    // Before the card: 21000 − 2 × (1500 + 1825) = 14350, so a 16200-wide building warned.
    const fits = box(16000, 10000, "  dims auto overall\n");
    expect(fitCodes(fits)).toEqual([]);
    expect(describePlan(fits).sheet!.fits).toBe(true);
    expect(page(fits)).toMatchObject({ w: 21_000, h: 29_700 });
    // At the limit: 17175 fits, 17200 overruns by 25 — and the page grows exactly 25.
    expect(fitCodes(box(16975, 10000, "  dims auto overall\n"))).toEqual([]);
    expect(page(box(16975, 10000, "  dims auto overall\n")).w).toBe(21_000);
    const over = box(17000, 10000, "  dims auto overall\n");
    expect(compile(over, { noCache: true }).diagnostics[0]!.message).toContain(
      "17200×10200 mm on its outer faces, against 17175×",
    );
    expect(page(over).w - 21_000).toBeCloseTo(25, 6);
  });

  it("auto-fit picks the finer scale the page really holds", () => {
    const auto = box(16000, 10000, "  dims auto overall\n").replace(" scale 1:100", "");
    const s = describePlan(auto).sheet!;
    expect(s.scale_auto).toBe(true);
    // Before the card: 1:200, the 1:100 sheet's band reserved past its margin.
    expect(s.scale_denominator).toBe(100);
    expect(s.fits).toBe(true);
    expect(compile(auto, { noCache: true }).scene!.sheet!.grown).toBe(false);
  });

  it("each `dims auto` mode reserves the chains it draws, on the sides it draws them", () => {
    // `walls`: one chain, in the innermost slot (725 + 500 < 1500), on every facade.
    expect(fitCodes(box(17800, 10000, "  dims auto walls\n"))).toEqual([]);
    expect(page(box(17800, 10000, "  dims auto walls\n")).w).toBe(21_000);
    expect(page(box(17850, 10000, "  dims auto walls\n")).w - 21_000).toBeCloseTo(50, 6);
    expect(fitCodes(box(17850, 10000, "  dims auto walls\n"))).toEqual(["W_SCALE_OVERFLOW"]);
    // `rooms`: the axis chain, the middle slot (1275 + 500), bottom and left: 21000 − 1775 − 1500.
    expect(fitCodes(box(17525, 10000, "  dims auto rooms\n"))).toEqual([]);
    expect(page(box(17525, 10000, "  dims auto rooms\n")).w).toBe(21_000);
    expect(page(box(17575, 10000, "  dims auto rooms\n")).w - 21_000).toBeCloseTo(50, 6);
    expect(fitCodes(box(17575, 10000, "  dims auto rooms\n"))).toEqual(["W_SCALE_OVERFLOW"]);
  });

  it("the positioning-axis bubbles below the chains are reserved too", () => {
    // `x` axes tag the bottom, past the chain; until this card the fit did not see them and the
    // page grew with no warning.
    const axes = "  dims auto overall\n  axes {\n    x at 0, 4000, 8000\n  }\n";
    expect(fitCodes(box(8000, 23875, axes))).toEqual([]);
    expect(page(box(8000, 23875, axes)).h).toBe(29_700);
    const over = box(8000, 23925, axes);
    expect(fitCodes(over)).toEqual(["W_SCALE_OVERFLOW"]);
    expect(compile(over, { noCache: true }).diagnostics[0]!.message).toContain(
      "8200×24125 mm on its outer faces, against 17175×24115",
    );
    expect(page(over).h - 29_700).toBeCloseTo(10, 6);
  });

  it("a curve's `R` call-out is drawn from the arc's centre, so it is measured too", () => {
    // A 30 m radius over a 10 m facade: the centre stands 25.6 m north of the building, and the
    // `dims auto` leader runs to it. The page grows to hold it; until this card nothing was raised.
    const ARC = `plan "g" { units mm paper A3 landscape scale 1:100
  dims auto all
  wall id=s exterior thickness 200 { (0,0) (10000,0) (10000,4000) arc (0,4000) radius 30000 cw close }
  room id=r at (0,0) size 10000x4000 label "R" uses living
}`;
    const r = compile(ARC, { noCache: true });
    expect(r.diagnostics.map((d) => d.code)).toEqual(["W_DRAWING_OVERFLOW"]);
    expect(r.diagnostics[0]!.message).toContain("everything drawn measures 10200×30185 mm");
    // It quotes more than the page grows (4270 against 3750): the band is reserved below the
    // bowed facade, which no chain runs along.
    expect(r.scene!.sheet!.page.h - 29_700).toBeGreaterThan(3000);
    // Without `dims auto` there is no call-out, and the sheet holds the plan.
    const bare = ARC.replace("  dims auto all\n", "");
    expect(fitCodes(bare)).toEqual([]);
    expect(page(bare).h).toBe(29_700);
  });
});

suite("SR7.1i — an axis set past the building is drawn there, so the warning sees it", () => {
  /**
   * An `x` axis draws its dash-dot line, bubble and label at its own `x`, wherever that is; the
   * page grows to hold them (`layoutChrome` reads the `axes` pass). The fit reserved the bubbles
   * and the line's lead around the drawing, but not an axis line standing beyond the building, so
   * until this card the page grew past the paper with no diagnostic. A4 portrait at 1:100 here:
   * 21000 × 29700 plan mm of paper; the building is 8200 × 10200 on its outer faces.
   */
  const box = (settings: string, sheet = "paper A4 portrait scale 1:100"): string => `plan "g" { units mm ${sheet}
${settings}  wall id=s exterior thickness 200 { (0,0) (8000,0) (8000,10000) (0,10000) close }
  room id=r at (0,0) size 8000x10000 label "R" uses living
}`;
  const axes = (row: string): string => `  axes {\n    ${row}\n  }\n`;
  const DIMS = "  dims auto overall\n";
  /** The fit warnings, and how far the page grew past the paper on each axis. */
  const run = (src: string): { codes: string[]; message: string; grew: { w: number; h: number } } => {
    const r = compile(src, { noCache: true });
    const s = r.scene!.sheet!;
    const fit = r.diagnostics.filter((d) => d.code === "W_SCALE_OVERFLOW" || d.code === "W_DRAWING_OVERFLOW");
    return {
      codes: fit.map((d) => d.code ?? ""),
      message: fit[0]?.message ?? "",
      grew: { w: s.page.w - s.widthMm * s.denom, h: s.page.h - s.heightMm * s.denom },
    };
  };

  it("the card's first case: `dims auto overall` and an axis at 20000 grow the page 2150, and it says so", () => {
    const r = run(box(DIMS + axes("x at 0, 8000, 20000")));
    expect(r.codes).toEqual(["W_DRAWING_OVERFLOW"]);
    // Each bubble and label stands at its axis ± 225 (the bubble's radius, 0.9 × the 250 mm
    // dimension font), so the drawing runs from −225 to 20225: 20450 across. The drawing area is
    // the paper less the left chain's 2325 (of which the axis at 0 already holds 125) and a 500 gap
    // past the axis at 20000: 21000 − 2200 − 500 = 18300.
    expect(r.message).toContain("everything drawn measures 20450×10200 mm against 18300×");
    expect(r.message).toContain("over by 2150 mm across and none down");
    expect(r.grew.w).toBeCloseTo(2150, 6);
    expect(r.grew.h).toBe(0);
  });

  it("the card's second case: no `dims auto` and an axis at 21000 grow the page 2325, and it says so", () => {
    const r = run(box(axes("x at 0, 8000, 21000")));
    expect(r.codes).toEqual(["W_DRAWING_OVERFLOW"]);
    expect(r.message).toContain("over by 2325 mm across and none down");
    expect(r.grew.w).toBeCloseTo(2325, 6);
  });

  it("a `y` axis below or above the building, and an `x` axis left of it, are measured the same way", () => {
    const down = run(box(axes("y at 0, 10000, 32000")));
    expect(down.codes).toEqual(["W_DRAWING_OVERFLOW"]);
    expect(down.message).toContain("over by none across and 5585 mm down");
    expect(down.grew.h).toBeCloseTo(5585, 6);
    const left = run(box(DIMS + axes("x at -12000, 0, 8000")));
    expect(left.codes).toEqual(["W_DRAWING_OVERFLOW"]);
    expect(left.message).toContain("over by 1325 mm across and none down");
    expect(left.grew.w).toBeCloseTo(1325, 6);
    // A `y` axis above it, at a negative position.
    const up = run(box(axes("y at -20000, 0, 10000")));
    expect(up.codes).toEqual(["W_DRAWING_OVERFLOW"]);
    expect(up.message).toContain("everything drawn measures 8200×30450 mm");
    expect(up.message).toContain("over by none across and 2710 mm down");
    expect(up.grew.h).toBeCloseTo(2710, 6);
  });

  it("axes on the building, or just past it within the margin, still fit the paper with no warning", () => {
    for (const row of ["x at 0, 4000, 8000", "x at 0, 8000, 9000", "y at 0, 5000, 10000"]) {
      const r = run(box(DIMS + axes(row)));
      expect(r.codes, row).toEqual([]);
      expect(r.grew, row).toEqual({ w: 0, h: 0 });
    }
  });

  it("auto-fit still measures the building alone (SR-D15): the far axis is reported, the scale is unmoved", () => {
    const near = box(DIMS + axes("x at 0, 4000, 8000"), "paper A4 portrait");
    const far = box(DIMS + axes("x at 0, 8000, 20000"), "paper A4 portrait");
    const [n, f] = [describePlan(near).sheet!, describePlan(far).sheet!];
    expect(f.scale_denominator).toBe(n.scale_denominator);
    expect(f.fits).toBe(true);
    expect(f.drawing_fits).toBe(false);
    const r = run(far);
    expect(r.codes).toEqual(["W_DRAWING_OVERFLOW"]);
    expect(r.message).toContain(`over by ${Math.round(r.grew.w)} mm across`);
  });

  it("a plan of two storeys measures each storey's axes on the sheet they share: both pages grow 4150, and it says so", () => {
    // The plan-level `axes` stand on every storey; the shared sheet is fitted to the largest
    // storey (`resolveLevelsImpl`), so the axis at 22000 has to be measured there too.
    const storey = `    wall id=s exterior thickness 200 { (0,0) (8000,0) (8000,10000) (0,10000) close }
    room id=r at (0,0) size 8000x10000 label "R" uses living`;
    const src = `plan "g" { units mm paper A4 portrait scale 1:100
${DIMS}${axes("x at 0, 8000, 22000")}  level 1 {
${storey}
  }
  level 2 {
${storey}
  }
}`;
    const r = compile(src, { noCache: true });
    const fit = r.diagnostics.filter((d) => d.code === "W_SCALE_OVERFLOW" || d.code === "W_DRAWING_OVERFLOW");
    expect(fit.map((d) => d.code)).toEqual(["W_DRAWING_OVERFLOW"]);
    expect(fit[0]!.message).toContain("over by 4150 mm across and none down");
    expect(r.pages!.map((p) => p.level)).toEqual([1, 2]);
    for (const p of r.pages!) {
      const s = p.scene.sheet!;
      expect(s.page.w - s.widthMm * s.denom, `level ${p.level}`).toBeCloseTo(4150, 6);
      expect(s.page.h - s.heightMm * s.denom, `level ${p.level}`).toBe(0);
    }
  });

  it("`finish` chooses the paper for everything drawn: an axis at 30000 past an 8 m building takes A1 landscape at 1:50", () => {
    // Its measure reads the axes as the warning does, so the sheet it writes holds them: the
    // drawing runs from −225 to 30225 across. Before card SR7.1i it wrote A3 landscape, measured
    // on what the warning then measured, and the page grew past that paper to hold the far axis.
    const src = `plan "f" { units mm
${axes("x at 0, 8000, 30000")}  wall id=s exterior thickness 200 { (0,0) (8000,0) (8000,10000) (0,10000) close }
  room id=r at (0,0) size 8000x10000 label "R" uses living
}
`;
    const out = finish(src, { only: "sheet" });
    const sheet = out.changes.filter((c) => c.statement === "paper" || c.statement === "scale");
    expect(sheet.map((c) => c.text)).toEqual(["paper A1 landscape", "scale 1:50"]);
    expect(sheet[0]!.reason).toContain("the drawing measures 30225×10200 mm");
    expect(run(out.source).codes).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// corpus helpers
// ---------------------------------------------------------------------------

type Example = [name: string, src: string, world: World];

function shippedExamples(): Example[] {
  const dir = join(ROOT, "examples");
  return readdirSync(dir)
    .filter((f) => f.endsWith(".arch"))
    .sort()
    .map((f) => {
      const abs = join(dir, f);
      return [f.replace(/\.arch$/, ""), readFileSync(abs, "utf8"), worldFor(dirname(abs))] as Example;
    });
}

/** The one line fix/examples-sound changed to fit each example to its sheet: [now, before]. */
const AS_WAS: Record<string, [string, string]> = {
  "courtyard-house": ["  roof overhang 500", "  roof overhang 600"],
  "garden-house": ["  paper A0 landscape", "  paper A2 landscape"],
  "hillside-villa": ["  paper A1 landscape", "  paper A2 landscape"],
  materials: ["  paper A2 landscape", "  paper A3 landscape"],
};

/**
 * A shipped example with its pre-fix sheet or eaves line put back (each found exactly once), and its
 * legend as it then drew: `legend all`, since a plain `legend` lists no fixture symbol (SR7.34) and
 * its shorter table let `garden-house` and `materials` fit the old sheets.
 */
function exampleAsWas(name: string): Example {
  const [n, src, world] = exampleNamed(name);
  const [now, before] = AS_WAS[name]!;
  if (src.split(now).length !== 2) throw new Error(`${name}: "${now}" is not found exactly once`);
  const legend = "\n  legend\n";
  if (src.split(legend).length !== 2) throw new Error(`${name}: its \`legend\` is not found exactly once`);
  return [n, src.replace(now, before).replace(legend, "\n  legend all\n"), world];
}

function exampleNamed(name: string): Example {
  const hit = shippedExamples().find((e) => e[0] === name);
  if (!hit) throw new Error(`no shipped example named ${name}`);
  return hit;
}
