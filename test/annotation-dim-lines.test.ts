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
 *  - a zero-offset call-out's line (`R`, `φ`, a wall thickness): it lies across the curve or on the
 *    wall it measures, by convention, and only its figure is read;
 *  - a ground surface's label is read at the width its text draws, not the 0.62 em estimate: a line
 *    that passes the estimate's slack beside the text is clear of its ink.
 */

import { readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import type { Point } from "../src/ast.js";
import { resolvePlan } from "../src/analyze.js";
import { dimStrokes, dimTextPrim } from "../src/elements/dim.js";
import { type DiagnosticOverprintJson, describe, diagnosticOverprint, lint } from "../src/index.js";
import { segmentEntersRing, shapesOf } from "../src/label-fit.js";
import { drawnAutoDims } from "../src/scene-build.js";
import { memoScene } from "../src/scene-memo.js";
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

const enters = (st: { a: Point; b: Point }, rings: Point[][]): boolean =>
  rings.some((r) => segmentEntersRing(st.a, st.b, r));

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

suite("a zero-offset call-out's line is not read", () => {
  const src = readFileSync("test/defect-corpus/annotation-collisions/radius-over-piece.arch", "utf8");

  it("the R3000 call-out runs through the table, and only its figure is reported", () => {
    const table = shapesOfElement(src, describe(src).furniture[0]!.id);
    const callout = strokesOf(src).find((s) => s.figure === "R3000")!;
    expect(callout.witnesses).toEqual([]);
    expect(enters(callout.line, table)).toBe(true);
    expect(overlaps(src).map((d) => diagnosticOverprint(d)?.subject.kind)).toEqual(["dim-radius"]);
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
