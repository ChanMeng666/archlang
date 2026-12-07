/**
 * Card SR7.71: `W_ANNOTATION_OVERLAP` reports a `dims auto` number printed over a section mark (a
 * stroke crosses its box, or it is over the mark's name) or over an `outdoor` surface's label.
 *
 * Since `dims auto` hugs the building (card SR7.1), a chain can land where a section mark's end
 * stands, and the rule read neither: `examples/showcase/riverside-house.arch` switched to
 * `dims auto all` drew section B's cut stroke through the left chain's 1400 and lint was silent.
 * Each firing plan has a clean twin that differs only in the fix (the section lengthened past the
 * chains; the deck widened so its label has clear ground), and every id an overprint names is one
 * `describe()` lists (a section mark by its name).
 */

import { describe as suite, expect, it } from "vitest";
import { type DiagnosticOverprintJson, describe, diagnosticOverprint, lint } from "../src/index.js";

const OVERLAP = "W_ANNOTATION_OVERLAP";
const all = (src: string) => lint(src).filter((d) => d.code === OVERLAP);
/** The reports about a figure; a chain span's line has its own (card SR7.74, `annotation-dim-lines.test.ts`). */
const overlaps = (src: string) => all(src).filter((d) => diagnosticOverprint(d)?.subject.kind !== "dim-line");

/** A section whose west end stops 600 mm off the outer wall face (x -700; the face is at -100): its cut stroke crosses the room
 *  chain's 3000 and its name stands on the overall span's 3200. */
const SECTION = (west: number): string => `plan "Section over a chain" {
  units mm
  paper A4 landscape
  scale 1:50
  dims auto all
  room id=a at (0,0) size 4000x3000 label "Room"
  walls from rooms exterior 200 partition 100
  door id=d on a.top at 1000 from start width 900
  section A (${west},1500)->(4700,1500) look north
}`;

/** A 250 mm strip of deck under the west chain, too narrow for the label placer to clear its name
 *  (`h` 1000), or, 800 mm deep, its area figure. */
const DECK = (x: number, w: number, h = 1000): string => `plan "Deck under a chain" {
  units mm
  dims auto all
  room id=a at (0,0) size 4000x1600 label "Room"
  walls from rooms exterior 200 partition 100
  door id=d on a.top at 1000 from start width 900
  window on a.left at 450 from start width 400
  window on a.left at 1150 from start width 400
  outdoor id=g deck at (${x},0) size ${w}x${h} label "Deck"
}`;

suite("a chain number over a section mark", () => {
  const ds = overlaps(SECTION(-700));

  it("reports the number its cut stroke crosses and the one under its name, naming the mark", () => {
    expect(ds.map((d) => d.message)).toEqual([
      "The figure 3000 of a `dims auto all` chain is printed over the mark of section A, so the two overprint each other on the drawing.",
      "The figure 3200 of a `dims auto all` chain is printed over the mark of section A, so the two overprint each other on the drawing.",
    ]);
    for (const d of ds)
      expect(d.hints).toEqual([
        "A chain number sits outside the building's outer faces. Lengthen section A so that its ends, where its strokes and name are drawn, stand beyond the chains.",
      ]);
  });

  it("says so as data: the chain figure over the mark, by the id describe() lists", () => {
    expect(ds.map(diagnosticOverprint)).toEqual([
      { subject: { kind: "dim-chain", text: "3000" }, over: [{ kind: "section-mark", id: "A" }] },
      { subject: { kind: "dim-chain", text: "3200" }, over: [{ kind: "section-mark", id: "A" }] },
    ] satisfies DiagnosticOverprintJson[]);
    expect(describe(SECTION(-700)).sections?.map((s) => s.id)).toEqual(["A"]);
  });

  it("each chain's line the mark crosses has its own report (SR7.74)", () => {
    // The cut stroke crosses the room chain's line; the overall chain's line runs through the
    // name "A" as it draws (a single wide letter, which draws wider than its estimate).
    const lines = all(SECTION(-700)).filter((d) => diagnosticOverprint(d)?.subject.kind === "dim-line");
    expect(lines.map(diagnosticOverprint)).toEqual([
      { subject: { kind: "dim-line", text: "3000" }, over: [{ kind: "section-mark", id: "A" }] },
      { subject: { kind: "dim-line", text: "3200" }, over: [{ kind: "section-mark", id: "A" }] },
    ] satisfies DiagnosticOverprintJson[]);
  });

  it("the twin whose section runs past the chains reports nothing", () => {
    expect(all(SECTION(-1600))).toEqual([]);
  });

  it("with no `dims auto` there is no number to report", () => {
    expect(all(SECTION(-700).replace("  dims auto all\n", ""))).toEqual([]);
  });
});

suite("a chain number over a ground surface's label", () => {
  it("reports the number on the deck's name, which the placer could not clear", () => {
    const ds = overlaps(DECK(-500, 250));
    expect(ds.map((d) => d.message)).toEqual([
      'The figure 350 of a `dims auto all` chain is printed over the name "Deck" of the deck, so the two overprint each other on the drawing.',
    ]);
    expect(ds[0]!.hints).toEqual([
      'A chain number sits outside the building\'s outer faces. Shorten the name of the deck "Deck", or move or resize it so that it has clear ground beside the chain for its label (the label placer moves it there when it can).',
    ]);
    expect(diagnosticOverprint(ds[0]!)).toEqual({
      subject: { kind: "dim-chain", text: "350" },
      over: [{ kind: "outdoor-label", id: "g", text: "Deck", parts: ["name"] }],
    } satisfies DiagnosticOverprintJson);
    expect(describe(DECK(-500, 250)).outdoor?.map((o) => o.id)).toEqual(["g"]);
  });

  it("reports the number on the deck's area figure, naming that part (card SR7.71b)", () => {
    const ds = overlaps(DECK(-500, 250, 800));
    expect(ds.map((d) => d.message)).toEqual([
      'The figure 400 of a `dims auto all` chain is printed over the area figure (0.2 m²) of the deck "Deck", so the two overprint each other on the drawing.',
    ]);
    expect(diagnosticOverprint(ds[0]!)).toEqual({
      subject: { kind: "dim-chain", text: "400" },
      over: [{ kind: "outdoor-label", id: "g", text: "Deck", parts: ["area"] }],
    } satisfies DiagnosticOverprintJson);
  });

  it("over the area figure, the hint does not offer a shorter name, which leaves the figure as wide (card SR7.71c)", () => {
    const hint =
      'A chain number sits outside the building\'s outer faces. Move or resize the deck "Deck" so that it has clear ground beside the chain for its label (the label placer moves it there when it can; a shorter name leaves its area figure as wide).';
    expect(overlaps(DECK(-500, 250, 800)).map((d) => d.hints)).toEqual([[hint]]);
    // A one-letter name: the same number is still printed over the same area figure.
    const short = overlaps(DECK(-500, 250, 800).replace('label "Deck"', 'label "D"'));
    expect(short.map(diagnosticOverprint)).toEqual([
      {
        subject: { kind: "dim-chain", text: "400" },
        over: [{ kind: "outdoor-label", id: "g", text: "D", parts: ["area"] }],
      },
    ] satisfies DiagnosticOverprintJson[]);
    expect(short[0]!.hints).toEqual([hint.replace('"Deck"', '"D"')]);
  });

  it("over the name and the area figure together, the hint offers the shorter name, which clears it here (card SR7.71c)", () => {
    const src = DECK(-700, 600).replace('label "Deck"', 'label "Front terrace deck"');
    const ds = overlaps(src);
    expect(ds.map(diagnosticOverprint)).toEqual([
      {
        subject: { kind: "dim-chain", text: "350" },
        over: [{ kind: "outdoor-label", id: "g", text: "Front terrace deck", parts: ["name", "area"] }],
      },
    ] satisfies DiagnosticOverprintJson[]);
    expect(ds[0]!.hints).toEqual([
      'A chain number sits outside the building\'s outer faces. Shorten the name of the deck "Front terrace deck", or move or resize it so that it has clear ground beside the chain for its label (the label placer moves it there when it can).',
    ]);
    // Renamed "D", the label placer finds the figure clear ground and no number is printed over it.
    expect(overlaps(src.replace('"Front terrace deck"', '"D"'))).toEqual([]);
  });

  it("the twin whose deck has clear ground reports nothing: the placer moves the label off the chain", () => {
    expect(all(DECK(-1500, 1250))).toEqual([]);
  });
});
