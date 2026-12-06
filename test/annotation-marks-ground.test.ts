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
const overlaps = (src: string) => lint(src).filter((d) => d.code === OVERLAP);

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

/** A 250 mm strip of deck under the west chain, too narrow for the label placer to clear its name. */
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

suite("a chain number over a section mark", () => {
  const ds = overlaps(SECTION(-700));

  it("reports the number its cut stroke crosses and the one under its name, naming the mark", () => {
    expect(ds.map((d) => d.message)).toEqual([
      "The figure 3000 of a `dims auto all` chain is printed over the mark of section A, so the two overprint each other on the drawing.",
      "The figure 3200 of a `dims auto all` chain is printed over the mark of section A, so the two overprint each other on the drawing.",
    ]);
    for (const d of ds)
      expect(d.hints).toEqual([
        "A chain number sits outside the building's outer faces. Lengthen section A so that its ends, where its strokes and name are drawn, stand clear of it.",
      ]);
  });

  it("says so as data: the chain figure over the mark, by the id describe() lists", () => {
    expect(ds.map(diagnosticOverprint)).toEqual([
      { subject: { kind: "dim-chain", text: "3000" }, over: [{ kind: "section-mark", id: "A" }] },
      { subject: { kind: "dim-chain", text: "3200" }, over: [{ kind: "section-mark", id: "A" }] },
    ] satisfies DiagnosticOverprintJson[]);
    expect(describe(SECTION(-700)).sections?.map((s) => s.id)).toEqual(["A"]);
  });

  it("the twin whose section runs past the chains reports nothing", () => {
    expect(overlaps(SECTION(-1600))).toEqual([]);
  });

  it("with no `dims auto` there is no number to report", () => {
    expect(overlaps(SECTION(-700).replace("  dims auto all\n", ""))).toEqual([]);
  });
});

suite("a chain number over a ground surface's label", () => {
  it("reports the number on the deck's name, which the placer could not clear", () => {
    const ds = overlaps(DECK(-500, 250));
    expect(ds.map((d) => d.message)).toEqual([
      'The figure 350 of a `dims auto all` chain is printed over the name "Deck" of the deck, so the two overprint each other on the drawing.',
    ]);
    expect(ds[0]!.hints).toEqual([
      'A chain number sits outside the building\'s outer faces. Give the deck "Deck" clear ground beside the chain for its label (the label placer moves it there when it can) or shorten that label.',
    ]);
    expect(diagnosticOverprint(ds[0]!)).toEqual({
      subject: { kind: "dim-chain", text: "350" },
      over: [{ kind: "outdoor-label", id: "g", text: "Deck", parts: ["name"] }],
    } satisfies DiagnosticOverprintJson);
    expect(describe(DECK(-500, 250)).outdoor?.map((o) => o.id)).toEqual(["g"]);
  });

  it("the twin whose deck has clear ground reports nothing: the placer moves the label off the chain", () => {
    expect(overlaps(DECK(-1500, 1250))).toEqual([]);
  });
});
