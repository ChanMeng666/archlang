/**
 * Card SR7.74: `W_ANNOTATION_OVERLAP` reads a `dims auto` chain span's dimension line, and the tick
 * at each end of it, as well as its figure.
 *
 * Since `dims auto` hugs the building (card SR7.1), a chain's line runs across whatever stands on
 * the ground beside it, and the rule read only the figure: `examples/garden-house.arch` drew its
 * overall chain through the terrace's outdoor table and umbrella with lint silent. Each firing plan
 * has a clean twin that differs only in the fix, and each exclusion is shown to be a real crossing
 * the rule leaves alone on purpose (its premise is measured on the drawn strokes, from the code that
 * draws them):
 *
 *  - a witness (extension) line: it starts on the facade point it measures, so it crosses whatever
 *    stands against the facade there by construction;
 *  - a zero-offset call-out's line (`R`, `φ`, a wall thickness) against a symbol: it lies across the
 *    curve or on the wall it measures, by convention, and only its figure is read there; a curve
 *    call-out's line IS read against a room's name and area figure (card SR7.74c);
 *  - a ground surface's label is read at the width its text draws, not the 0.62 em estimate: a line
 *    that passes the estimate's slack beside the text is clear of its ink;
 *  - a line that only runs along a piece's edge, or touches it at a point (card SR7.74e): "runs
 *    through" is exact, some stretch of a stroke strictly inside, not read at sampled points.
 *
 * It also pins a report an end tick alone causes, and the lines' own work count (cards SR7.74f, SR7.74g).
 */

import { resolvePlan } from "../src/resolve-full.js";
import { readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import type { Point } from "../src/ast.js";
import { dimStrokes, dimTextPrim } from "../src/elements/dim.js";
import { type DiagnosticOverprintJson, describe, diagnosticOverprint, lint, lintWithCoverage } from "../src/index.js";
import type { ResolvedElement } from "../src/ir.js";
import { segmentEntersRing, segmentRunsInto, shapesOf } from "../src/label-fit.js";
import { readChainLines } from "../src/lint/rules/annotations.js";
import { drawnAutoDims } from "../src/scene-drawn.js";
import { memoScene } from "../src/scene-memo-read.js";
import { inkExtent, textBox } from "../src/text-layout.js";
import { fmt2 } from "../src/num-format.js";

const OVERLAP = "W_ANNOTATION_OVERLAP";
const overlaps = (src: string) => lint(src).filter((d) => d.code === OVERLAP);
/** The reports about a chain span's line. */
const lineReports = (src: string) => overlaps(src).filter((d) => diagnosticOverprint(d)?.subject.kind === "dim-line");

/** A terrace beside a one-room house: an outdoor table at `tableY`, and a chair against the west
 *  corner that the overall chain's witness line crosses (and its line does not). */
const TERRACE = (tableY: number): string => `plan "Terrace under a chain" {
  units mm
  dims auto overall
  room id=a at (0,0) size 4000x3000 label "Room"
  walls from rooms exterior 200 partition 100
  door id=d on a.top at 1000 from start width 900
  furniture id=t outdoor_table at (2900,${tableY}) size 1000x600
  furniture id=c outdoor_chair at (-400,3150) size 400x400
}`;

/** The drawn strokes of each `dims auto` dimension of a single-storey plan, by role. */
function strokesOf(src: string) {
  const { ir } = resolvePlan(src);
  const scene = memoScene(ir!, { annotate: true });
  return drawnAutoDims(scene)!.dims.map((dm) => ({
    figure: dimTextPrim(dm, scene.sizes, fmt2).value,
    ...dimStrokes(dm, scene.sizes),
  }));
}

/** The drawn shapes of the element `id` in a single-storey plan's annotated Scene. */
function shapesOfElement(src: string, id: string): Point[][] {
  const { ir } = resolvePlan(src);
  return memoScene(ir!, { annotate: true }).nodes.flatMap((n) => (n.elementId === id ? shapesOf(n.prim) : []));
}

/** A stroke runs into one of the rings, by the exact test the rule reads a chain's line by (card SR7.74e). */
const enters = (st: { a: Point; b: Point }, rings: Point[][]): boolean =>
  rings.some((r) => segmentRunsInto(st.a, st.b, r));

suite("a chain's line through a piece", () => {
  const ds = lineReports(TERRACE(3400));

  it("reports the overall chain's line through the table, naming the piece and its id", () => {
    expect(ds.map((d) => d.message)).toEqual([
      "The dimension line of the figure 4200 of a `dims auto overall` chain runs through the outdoor table, so they overprint each other on the drawing.",
    ]);
    expect(ds[0]!.hints).toEqual([
      "A chain's dimension line runs outside the building's outer faces, the whole length of its span. Move the outdoor table (`t`) clear of that line.",
    ]);
    expect(diagnosticOverprint(ds[0]!)).toEqual({
      subject: { kind: "dim-line", text: "4200" },
      over: [{ kind: "symbol", id: "t" }],
    } satisfies DiagnosticOverprintJson);
    // The figure itself stands clear of the table: this is the line's report alone.
    expect(overlaps(TERRACE(3400))).toHaveLength(1);
  });

  it("the twin whose table stands past the line reports nothing", () => {
    expect(overlaps(TERRACE(3800))).toEqual([]);
  });

  it("a witness line through the chair is not reported, though it crosses it as drawn", () => {
    const chair = shapesOfElement(TERRACE(3800), "c");
    const chain = strokesOf(TERRACE(3800)).find((s) => s.figure === "4200")!;
    expect(chain.witnesses.some((w) => enters(w, chair))).toBe(true);
    expect([chain.line, ...chain.ticks].some((st) => enters(st, chair))).toBe(false);
  });
});

suite("a zero-offset call-out's line is not read against a symbol", () => {
  const src = readFileSync("test/defect-corpus/annotation-collisions/radius-over-piece.arch", "utf8");

  it("the R3000 call-out runs through the table, and only its figure is reported", () => {
    const table = shapesOfElement(src, describe(src).furniture[0]!.id);
    const callout = strokesOf(src).find((s) => s.figure === "R3000")!;
    expect(callout.witnesses).toEqual([]);
    expect(enters(callout.line, table)).toBe(true);
    expect(overlaps(src).map((d) => diagnosticOverprint(d)?.subject.kind)).toEqual(["dim-radius"]);
  });
});

suite("a curve call-out's line through a room's label (card SR7.74c)", () => {
  const DIR = "test/defect-corpus/annotation-collisions";
  const pinned = readFileSync(`${DIR}/radius-over-label.arch`, "utf8");
  const clean = readFileSync(`${DIR}/radius-over-label.clean.arch`, "utf8");
  // The same pavilion with its label left to the placer: it moves the name off the φ figure at the
  // centre, onto the φ line across the circle.
  const unpinned = pinned.replace(' label "Pavilion" at (3000,1500) uses', ' label "Pavilion" uses');
  /** The reports about a curve call-out's line: a `dim-line` subject carrying an `R` or `φ` figure. */
  const calloutReports = (src: string) =>
    lineReports(src).filter((d) => /^[Rφ]/.test(diagnosticOverprint(d)!.subject.text));
  /** The room's name and area figure as drawn, boxed at the width they draw. */
  const labelInks = (src: string) => {
    const { ir } = resolvePlan(src);
    const scene = memoScene(ir!, { annotate: true });
    return scene.nodes.flatMap((n) =>
      n.elementKind === "room" && n.prim.t === "text"
        ? [{ value: n.prim.value, rect: textBox(n.prim, inkExtent(n.prim).w).rect }]
        : [],
    );
  };

  it("the premise: the R3000 leader runs through the pinned name and area figure as drawn", () => {
    const r = strokesOf(pinned).find((s) => s.figure === "R3000")!;
    expect(r.witnesses).toEqual([]);
    expect(labelInks(pinned).map((t) => enters(r.line, [t.rect]))).toEqual([true, true]);
  });

  it("reports the R leader through the pinned label, beside the figure's own report, naming both texts", () => {
    const ds = calloutReports(pinned);
    expect(ds.map((d) => d.message)).toEqual([
      'The line of the radius call-out R3000 that `dims auto overall` draws from the arc\'s centre runs through the name "Pavilion" and the area figure (26.4 m²) of "Pavilion", so they overprint each other on the drawing.',
    ]);
    expect(ds[0]!.hints).toEqual([
      "The `R` call-out's line runs from the arc's centre to the arc's midpoint. Move the `label \"Pavilion\" at (x,y)` point of room `r_pav` clear of it.",
    ]);
    expect(diagnosticOverprint(ds[0]!)).toEqual({
      subject: { kind: "dim-line", text: "R3000" },
      over: [{ kind: "room-label", room: "r_pav", text: "Pavilion", parts: ["name", "area"] }],
    } satisfies DiagnosticOverprintJson);
    // The figure's own report stands as before.
    expect(overlaps(pinned).map((d) => diagnosticOverprint(d)?.subject.kind)).toEqual(["dim-radius", "dim-line"]);
  });

  it("reports the φ line through a label the placer moved off the φ figure and onto its line", () => {
    const phi = strokesOf(unpinned).find((s) => s.figure === "φ6000")!;
    const [name] = labelInks(unpinned);
    expect(enters(phi.line, [name!.rect])).toBe(true);
    expect(calloutReports(unpinned).map((d) => d.message)).toEqual([
      'The line of the diameter call-out φ6000 that `dims auto overall` draws across the circle runs through the name "Pavilion", so they overprint each other on the drawing.',
    ]);
    expect(calloutReports(unpinned)[0]!.hints).toEqual([
      'The `φ` call-out\'s line runs across the circle through its centre. Give the label of room `r_pav` a clear point with `label "…" at (x,y)`.',
    ]);
  });

  it("the clean twin, its label pinned below the centre line, reports nothing", () => {
    const callouts = strokesOf(clean).filter((s) => /^[Rφ]/.test(s.figure));
    expect(callouts.map((s) => s.figure).sort()).toEqual(["R3000", "φ6000"]);
    for (const c of callouts) for (const t of labelInks(clean)) expect(enters(c.line, [t.rect])).toBe(false);
    expect(overlaps(clean)).toEqual([]);
  });
});

/** A deck under the west chains, its label where the label placer leaves it. */
const DECK = (x: number, w: number): string => `plan "Deck under a chain" {
  units mm
  dims auto all
  room id=a at (0,0) size 4000x1600 label "Room"
  walls from rooms exterior 200 partition 100
  door id=d on a.top at 1000 from start width 900
  window on a.left at 450 from start width 400
  window on a.left at 1150 from start width 400
  outdoor id=g deck at (${x},0) size ${w}x1000 label "Deck"
}`;

suite("a chain's line through a ground surface's label", () => {
  it("reports the line through the deck's name and area figure, read at the width they draw", () => {
    const ds = lineReports(DECK(-500, 250));
    expect(ds.map((d) => d.message)).toEqual([
      'The dimension line of the figure 1600 of a `dims auto all` chain runs through the name "Deck" of the deck and the area figure (0.3 m²) of the deck "Deck", so they overprint each other on the drawing.',
    ]);
    expect(ds[0]!.hints).toEqual([
      "A chain's dimension line runs outside the building's outer faces, the whole length of its span. Move or resize the deck \"Deck\" so that its label stands clear of that line.",
    ]);
    expect(diagnosticOverprint(ds[0]!)).toEqual({
      subject: { kind: "dim-line", text: "1600" },
      over: [{ kind: "outdoor-label", id: "g", text: "Deck", parts: ["name", "area"] }],
    } satisfies DiagnosticOverprintJson);
  });

  it("a line in the estimate's slack beside the area figure, clear of its ink, is not reported", () => {
    const src = DECK(-1500, 1250);
    const { ir } = resolvePlan(src);
    const area = memoScene(ir!, { annotate: true }).nodes.find(
      (n) => n.elementId === "g" && n.prim.t === "text" && n.prim.value.endsWith("m²"),
    )!.prim as Parameters<typeof textBox>[0];
    const chain = strokesOf(src).find((s) => s.figure === "1800")!;
    // The premise: the 1800 chain's line enters the area figure's estimated box, not its ink.
    expect([chain.line, ...chain.ticks].some((st) => enters(st, [textBox(area).rect]))).toBe(true);
    expect([chain.line, ...chain.ticks].some((st) => enters(st, [textBox(area, inkExtent(area).w).rect]))).toBe(false);
    expect(overlaps(src)).toEqual([]);
  });
});

/**
 * A balcony beside a one-room house under `dims auto all` (card SR7.74b): `chains` false draws the
 * same plan with no dimensions, so its label stands where `outdoor.render` puts it, unmoved.
 */
const BALCONY = (at: string, size: string, chains = true): string => `plan "Balcony under the chains" {
  units mm
${chains ? "  dims auto all\n" : ""}  room id=a at (0,0) size 6000x4000 label "Living"
  walls from rooms exterior 200 partition 100
  door id=d on a.bottom at 1000 from start width 900
  window on a.top at 1200 from start width 1200
  window on a.top at 3000 from start width 1200
  outdoor id=b balcony at ${at} size ${size} label "Balcony"
}`;

type TextPrim = Parameters<typeof textBox>[0];

/** The texts the element `id` draws in a single-storey plan, in drawing order. */
function textsOf(src: string, id: string): TextPrim[] {
  const { ir } = resolvePlan(src);
  return memoScene(ir!, { annotate: true }).nodes.flatMap((n) =>
    n.elementId === id && n.prim.t === "text" ? [n.prim] : [],
  );
}

/** How many chain spans (`offset` not 0: those with witness lines) run their line or a tick through
 *  each text's ink box, read here from the strokes the drawing draws, not through the placer's helper. */
function crossings(src: string, texts: readonly TextPrim[]): number[] {
  const chains = strokesOf(src).filter((s) => s.witnesses.length > 0);
  return texts.map(
    (t) =>
      chains.filter((c) => [c.line, ...c.ticks].some((st) => enters(st, [textBox(t, inkExtent(t).w).rect]))).length,
  );
}

/** How many chain spans run their line or a tick through any of the texts. */
function spansThrough(src: string, texts: readonly TextPrim[]): number {
  const chains = strokesOf(src).filter((s) => s.witnesses.length > 0);
  return chains.filter((c) =>
    texts.some((t) => [c.line, ...c.ticks].some((st) => enters(st, [textBox(t, inkExtent(t).w).rect]))),
  ).length;
}

suite("the label placer keeps a ground surface's label off the chains' lines (card SR7.74b)", () => {
  it("a 1200-deep balcony's label, where the surface centres it, moves into a gap between the north chains", () => {
    const src = BALCONY("(400,-1200)", "4800x1200");
    const unmoved = textsOf(BALCONY("(400,-1200)", "4800x1200", false), "b");
    const drawn = textsOf(src, "b");
    // Premise: the two plans letter the label alike, and centred on the balcony a chain's line runs
    // through it (what `W_ANNOTATION_OVERLAP` reported before).
    expect(drawn.map((t) => [t.value, t.size])).toEqual(unmoved.map((t) => [t.value, t.size]));
    expect(crossings(src, unmoved).some((n) => n > 0)).toBe(true);
    // The placer moved the name and the area figure together, to where no chain runs through either.
    const dx = drawn[0]!.at.x - unmoved[0]!.at.x;
    const dy = drawn[0]!.at.y - unmoved[0]!.at.y;
    expect(dx !== 0 || dy !== 0).toBe(true);
    expect(drawn.map((t) => [t.at.x, t.at.y])).toEqual(unmoved.map((t) => [t.at.x + dx, t.at.y + dy]));
    expect(crossings(src, drawn)).toEqual([0, 0]);
    expect(lineReports(src)).toEqual([]);
  });

  it("a label wider than the chains' pitch crosses no more of them than unmoved, and each one left is reported", () => {
    // The agent-UX plan's 1400-deep balcony across three east chains: its name is wider than the
    // gap between two of them, so no place on it is clear.
    const src = readFileSync("test/finish-fixtures/agent-ux-prefinish.arch", "utf8");
    const bare = src.replace("  dims auto all\n", "");
    expect(bare).not.toBe(src);
    const unmoved = textsOf(bare, "o_balc");
    const drawn = textsOf(src, "o_balc");
    expect(drawn.map((t) => [t.value, t.size])).toEqual(unmoved.map((t) => [t.value, t.size]));
    const before = crossings(src, unmoved).reduce((a, b) => a + b, 0);
    const after = crossings(src, drawn).reduce((a, b) => a + b, 0);
    expect(after).toBeGreaterThan(0);
    expect(after).toBeLessThanOrEqual(before);
    // One report per chain span through the label where it is drawn.
    expect(lineReports(src).length).toBe(spansThrough(src, drawn));
  });
});

/**
 * A table beside the overall chain of a one-room house (card SR7.74e). The sheet and the scale are
 * fixed, so the chain's line stands at y 4500 from x -100 to x 4100 wherever the table is, and its
 * end ticks cross that height at x -100 and x 4100.
 */
const BESIDE = (piece: string): string => `plan "A table beside a chain" {
  units mm
  paper A3 landscape
  scale 1:100
  dims auto overall
  room id=a at (0,0) size 4000x3000 label "Room"
  walls from rooms exterior 200 partition 100
  door id=d on a.top at 1000 from start width 900
  furniture id=t ${piece}
}`;

/** The overall chain's strokes in a {@link BESIDE} plan. */
const overall = (piece: string) => strokesOf(BESIDE(piece)).find((s) => s.figure === "4200")!;

suite("a chain's line that only runs along a piece's edge (card SR7.74e)", () => {
  it("the premise: the line stands at y 4500, and the table's outline is drawn on its own rectangle", () => {
    const { line } = overall("table at (2500,3900) size 1000x600");
    expect([line.a, line.b]).toEqual([
      { x: -100, y: 4500 },
      { x: 4100, y: 4500 },
    ]);
    const outline = shapesOfElement(BESIDE("table at (2500,3900) size 1000x600"), "t")[0]!;
    const xs = outline.map((p) => p.x);
    const ys = outline.map((p) => p.y);
    expect([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]).toEqual([2500, 3500, 3900, 4500]);
  });

  it("is not reported wherever the table stands along it, where the sampled test it replaces depended on the quarter points", () => {
    // The two positions the review probed: at 2500 the line's three-quarter point (x 3050) lies on the
    // table's edge, at 2020 none of its quarter points (950, 2000, 3050) does.
    for (const [x, sampled] of [
      [2500, true],
      [2020, false],
    ] as const) {
      const piece = `table at (${x},3900) size 1000x600`;
      const { line } = overall(piece);
      const outline = shapesOfElement(BESIDE(piece), "t");
      expect(outline.some((r) => segmentEntersRing(line.a, line.b, r))).toBe(sampled);
      expect(enters(line, outline)).toBe(false);
      expect(lineReports(BESIDE(piece))).toEqual([]);
    }
    // Along the table's other long edge, the same.
    expect(lineReports(BESIDE("table at (2500,4500) size 1000x600"))).toEqual([]);
  });

  it("a millimetre across the edge, the line runs through the table and is reported at both positions", () => {
    for (const piece of ["table at (2500,3901) size 1000x600", "table at (2020,3901) size 1000x600"])
      expect(lineReports(BESIDE(piece)).map(diagnosticOverprint)).toEqual([
        { subject: { kind: "dim-line", text: "4200" }, over: [{ kind: "symbol", id: "t" }] },
      ] satisfies DiagnosticOverprintJson[]);
  });

  it("the exact test: touching is not entering, crossing is, and where the segment starts does not decide it", () => {
    const sq = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ];
    const runs = (ax: number, ay: number, bx: number, by: number): boolean =>
      segmentRunsInto({ x: ax, y: ay }, { x: bx, y: by }, sq);
    expect(runs(-5, 0, 15, 0)).toBe(false); // along an edge, past both corners
    expect(runs(2, 10, 8, 10)).toBe(false); // along an edge, inside its length
    expect(runs(-5, 5, 5, -5)).toBe(false); // through a corner only
    expect(runs(10, 5, 20, 5)).toBe(false); // starting on an edge, going out
    expect(runs(-5, 5, 15, 5)).toBe(true); // across
    expect(runs(2, 2, 8, 8)).toBe(true); // wholly inside
    expect(runs(5, 5, 20, 5)).toBe(true); // starting inside
    expect(runs(-5, -5, 15, 15)).toBe(true); // corner to corner, through the inside
    // An L: along the notch's edge it only touches; along the same line further, or a unit inside, it runs in.
    const ell = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 4 },
      { x: 4, y: 4 },
      { x: 4, y: 10 },
      { x: 0, y: 10 },
    ];
    expect(segmentRunsInto({ x: 4, y: -5 }, { x: 4, y: 15 }, ell)).toBe(true);
    expect(segmentRunsInto({ x: 4, y: 4 }, { x: 4, y: 15 }, ell)).toBe(false);
    expect(segmentRunsInto({ x: 3, y: 4 }, { x: 3, y: 15 }, ell)).toBe(true);
  });

  it("holds at a corner on coordinates no lattice makes exact (review of SR7.74e)", () => {
    // A tick from outside through a rectangle's corner, ending 20 mm past it inside: rounding put
    // the crossing just off both edges at that corner, and a cut only at edge crossings lost it.
    const rect = (x: number, y: number, w: number, h: number): Point[] => [
      { x, y },
      { x: x + w, y },
      { x: x + w, y: y + h },
      { x, y: y + h },
    ];
    expect(segmentRunsInto({ x: 5799.7, y: 147.6 }, { x: 5919.7, y: 267.6 }, rect(5899.7, 247.6, 500, 500))).toBe(true);
    // The same 45° tick against corners on a 0.1 mm lattice, a thousand of them.
    let missed = 0;
    for (let k = 0; k < 1000; k++) {
      const x0 = 100 + k * 37.3;
      const y0 = 50 + ((k * 7919) % 10000) / 10;
      if (!segmentRunsInto({ x: x0 - 100, y: y0 - 100 }, { x: x0 + 20, y: y0 + 20 }, rect(x0, y0, 600, 400))) missed++;
    }
    expect(missed).toBe(0);
    // The L scaled by 250.1 and moved to (1650.3, 4499.7): each diagonal through its reflex corner
    // still runs in, as it does on the unit L, and a line along a scaled edge still only touches it.
    const L = [
      { x: 0, y: 0 },
      { x: 6, y: 0 },
      { x: 6, y: 2 },
      { x: 2, y: 2 },
      { x: 2, y: 6 },
      { x: 0, y: 6 },
    ];
    const tr = (p: Point): Point => ({ x: p.x * 250.1 + 1650.3, y: p.y * 250.1 + 4499.7 });
    const diagonals: [Point, Point][] = [
      [
        { x: -1, y: -1 },
        { x: 4, y: 4 },
      ],
      [
        { x: -1, y: -1 },
        { x: 5, y: 5 },
      ],
      [
        { x: 5, y: -1 },
        { x: 0, y: 4 },
      ],
    ];
    for (const [a, b] of diagonals) {
      expect(segmentRunsInto(a, b, L)).toBe(true);
      expect(segmentRunsInto(tr(a), tr(b), L.map(tr))).toBe(true);
    }
    expect(segmentRunsInto(tr({ x: 2, y: 2 }), tr({ x: 2, y: 9 }), L.map(tr))).toBe(false);
  });
});

suite("a report caused only by an end tick (card SR7.74f)", () => {
  it("a small table beyond the line's end, crossed by the end tick alone, is reported as the line's", () => {
    const piece = "table at (4110,4440) size 200x150";
    const chain = overall(piece);
    const outline = shapesOfElement(BESIDE(piece), "t");
    // The premise, read from the drawn strokes: the line stops at x 4100, short of the table, and
    // the tick at that end runs into it.
    expect(enters(chain.line, outline)).toBe(false);
    expect(chain.ticks.map((t) => enters(t, outline))).toEqual([false, true]);
    expect(overlaps(BESIDE(piece)).map(diagnosticOverprint)).toEqual([
      { subject: { kind: "dim-line", text: "4200" }, over: [{ kind: "symbol", id: "t" }] },
    ] satisfies DiagnosticOverprintJson[]);
  });

  it("the twin whose table stands past the tick reports nothing", () => {
    const piece = "table at (4200,4440) size 200x150";
    expect(overall(piece).ticks.some((t) => enters(t, shapesOfElement(BESIDE(piece), "t")))).toBe(false);
    expect(overlaps(BESIDE(piece))).toEqual([]);
  });
});

suite("the chains' lines on a count of their own (cards SR7.74f, SR7.74g)", () => {
  const square = (x: number, y: number, s: number): Point[] => [
    { x, y },
    { x: x + s, y },
    { x: x + s, y: y + s },
    { x, y: y + s },
  ];
  const boxOf = (ring: readonly Point[]) => ({
    minX: Math.min(...ring.map((p) => p.x)),
    minY: Math.min(...ring.map((p) => p.y)),
    maxX: Math.max(...ring.map((p) => p.x)),
    maxY: Math.max(...ring.map((p) => p.y)),
  });
  const sym = (id: string, ring: Point[]) => ({
    el: { kind: "furniture", id } as unknown as ResolvedElement,
    shapes: [ring],
    box: boxOf(ring),
  });
  const span = (name: string, a: Point, b: Point) => ({ nb: name, strokes: [{ a, b }], box: boxOf([a, b]) });

  it("starts at `spans × (symbols + mark parts)`, and past the count it stops with nothing reported", () => {
    // Two spans, three symbols far from both: no shape is read, so the count is the term alone.
    const lines = [span("a", { x: 0, y: 0 }, { x: 100, y: 0 }), span("b", { x: 0, y: 50 }, { x: 100, y: 50 })];
    const syms = [sym("s1", square(500, 500, 10)), sym("s2", square(600, 500, 10)), sym("s3", square(700, 500, 10))];
    expect(readChainLines(lines, syms, [], [], 6)).toEqual({ perLine: [], spent: false, work: 6 });
    expect(readChainLines(lines, syms, [], [], 5)).toEqual({ perLine: [], spent: true, work: 6 });
  });

  it("charges each pass over a shape a line's extent meets, before it is made", () => {
    // One span across one square: four vertices to cut the stroke, then the three pieces it is cut
    // into, each read with one pass of four: 1 + 4 + 12 = 17.
    const lines = [span("a", { x: 0, y: 5 }, { x: 100, y: 5 })];
    const syms = [sym("s", square(40, 0, 10))];
    const read = readChainLines(lines, syms, [], []);
    expect(read.work).toBe(17);
    expect(read.spent).toBe(false);
    expect(read.perLine.map((l) => [l.nb, l.hits.map((h) => h.id)])).toEqual([["a", ["s"]]]);
    expect(readChainLines(lines, syms, [], [], 16)).toEqual({ perLine: [], spent: true, work: 17 });
  });

  /** A terrace of `k` rooms under `dims auto all`, a window on each facade and `f` chairs in each room. */
  const terrace = (k: number, f: number): string => {
    const out = ['plan "Terrace" {', "  units mm", "  dims auto all"];
    for (let i = 0; i < k; i++) out.push(`  room id=r${i} at (${i * 3000},0) size 3000x4000 label "Room ${i}"`);
    out.push("  walls from rooms exterior 200 partition 100");
    for (let i = 0; i < k; i++) {
      out.push(
        `  window on r${i}.top at 1000 from start width 900`,
        `  window on r${i}.bottom at 1000 from start width 900`,
      );
      for (let j = 0; j < f; j++)
        out.push(
          `  furniture chair at (${i * 3000 + 200 + (j % 5) * 500},${300 + Math.floor(j / 5) * 500}) size 400x400`,
        );
    }
    out.push("}");
    return out.join("\n");
  };

  it("a storey whose other reports fit the count keeps them, however much the lines read", () => {
    // 60 rooms, 900 chairs, 366 chain spans. With the lines on the shared count (before SR7.74g) this
    // storey was skipped whole, with an `annotation-budget` note and none of these reports.
    const { diagnostics, coverage } = lintWithCoverage(terrace(60, 15));
    const reports = diagnostics.filter((d) => d.code === OVERLAP);
    expect(reports.length).toBeGreaterThan(0);
    expect(new Set(reports.map((d) => diagnosticOverprint(d)?.subject.kind))).toEqual(
      new Set(["room-label", "dim-chain"]),
    );
    expect(JSON.stringify(coverage)).not.toContain("annotation-budget");
  }, 60_000);

  /**
   * A 30 m hall on A1 at 1:100 under `dims auto overall`, whose bottom chain's line runs at y 5500
   * from x -100 to x 30100. `n` L-shaped sofas (660 vertices each) stand in a row between the facade
   * and that line, 5 mm short of it: each one's extent meets the span's, so every stroke reads it,
   * and none runs into it. One more sofa stands across the line, and the hall's pinned name stands
   * on a bed.
   */
  const sofas = (n: number): string => {
    const row = Array.from({ length: n }, (_, k) => `  furniture sofa_l at (${1000 + 80 * k},5420) size 300x75`);
    return [
      'plan "Sofas along a chain" {',
      "  units mm",
      "  paper A1 landscape",
      "  scale 1:100",
      "  dims auto overall",
      '  room id=a at (0,0) size 30000x4000 label "Hall" at (15000,2000)',
      "  walls from rooms exterior 200 partition 100",
      "  door id=d on a.top at 1000 from start width 900",
      "  furniture id=bed bed at (14000,1500) size 2000x1000",
      "  furniture id=across sofa_l at (300,5450) size 300x100",
      ...row,
      "}",
    ].join("\n");
  };
  const skipsOf = (coverage: unknown): string[] =>
    ((coverage as { families?: { skipped?: { reason: string }[] }[] } | null)?.families ?? []).flatMap((f) =>
      (f.skipped ?? []).map((s) => s.reason),
    );
  const kinds = (src: ReturnType<typeof lintWithCoverage>) =>
    src.diagnostics.filter((d) => d.code === OVERLAP).map((d) => diagnosticOverprint(d)?.subject.kind);

  it("past the lines' own count only the lines' reports are left out, with a note of their own", () => {
    // The premise: the bottom chain's line is where the row was set beside it.
    const bottom = strokesOf(sofas(0)).find((s) => s.figure === "30200")!;
    expect([bottom.line.a, bottom.line.b]).toEqual([
      { x: -100, y: 5500 },
      { x: 30100, y: 5500 },
    ]);
    // Within the count (60 sofas): the line through the sofa across it is reported, and so is the name.
    const within = lintWithCoverage(sofas(60));
    expect(kinds(within)).toEqual(["room-label", "dim-line"]);
    expect(skipsOf(within.coverage)).not.toContain("chain-line-budget");
    // Past it (347 sofas, each read by three strokes: over a million vertex reads): the line's report
    // goes, with a `chain-line-budget` note, and the name's report stands.
    const past = lintWithCoverage(sofas(347));
    expect(kinds(past)).toEqual(["room-label"]);
    expect(skipsOf(past.coverage)).toContain("chain-line-budget");
    expect(skipsOf(past.coverage)).not.toContain("annotation-budget");
  }, 60_000);
});
