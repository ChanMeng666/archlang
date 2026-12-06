/**
 * Drift guard for the committed `examples/*.svg` drawings the README embeds.
 *
 * `scripts/gen-example-svgs.ts` renders them from their `.arch` sources. This test
 * re-renders in-memory and byte-compares — the CI equivalent of
 * `npm run gen:example-svgs && git diff --exit-code`. If it fails, run
 * `npm run gen:example-svgs` and commit (after LOOKING at the new drawing).
 *
 * The reason it exists is the reason it is worth more than a reproducibility check:
 * before this gate, `studio.svg`, `two-bed.svg` and `attached.svg` were hand-committed
 * and never regenerated, so the README showed drawings that predated the opening-void
 * fix, the fixture-orientation fix, the miter-limit cap and the label-placement pass —
 * silently, for months, because nothing compared a picture to the compiler.
 *
 * The README↔list checks below close the other half: a curated list only stays honest
 * if it is pinned to what the README actually embeds, in BOTH directions.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compile } from "../src/index.js";
import {
  archPath,
  DRAWING_SVGS,
  drawingSvgPath,
  README_SVGS,
  readExampleSource,
  renderExampleSvg,
  svgPath,
} from "../scripts/gen-example-svgs.js";

/** The README and the overview: the two pages that embed the curated drawings. */
const pages = (): string =>
  `${readFileSync("README.md", "utf8")}\n${readFileSync("docs/overview.md", "utf8")}`;

/**
 * Every `examples/<name>.svg` or `examples/<name>.drawing.svg` (the drawing-only picture, card
 * SR4c.6) the README or the overview references as an image or a link. The rest of the curated set
 * is embedded by `docs/overview.md` (as `../examples/<name>.svg`, which the pattern also matches).
 */
function svgReferences(): { name: string; drawing: boolean }[] {
  const out: { name: string; drawing: boolean }[] = [];
  // A showcase plan's SVG sits beside its source, in examples/showcase/ (card SR4).
  for (const m of pages().matchAll(
    /\.\/examples\/(?:showcase\/)?([A-Za-z0-9_-]+)(\.drawing)?\.svg/g,
  ))
    out.push({ name: m[1]!, drawing: m[2] !== undefined });
  return out;
}

/** The plan names referenced, by their sheet SVG or their drawing-only picture, sorted. */
const readmeSvgReferences = (): string[] =>
  [...new Set(svgReferences().map((r) => r.name))].sort();

/** The plan names referenced by their drawing-only picture, sorted. */
const drawingReferences = (): string[] =>
  [
    ...new Set(
      svgReferences()
        .filter((r) => r.drawing)
        .map((r) => r.name),
    ),
  ].sort();

describe("the committed example SVGs are in sync with the compiler", () => {
  for (const name of README_SVGS) {
    it(`${svgPath(name)} has no drift`, () => {
      const committed = readFileSync(svgPath(name), "utf8").replace(
        /\r\n/g,
        "\n",
      );
      expect(renderExampleSvg(name, readExampleSource(name))).toBe(committed);
    });
  }
  for (const name of DRAWING_SVGS) {
    it(`${drawingSvgPath(name)} has no drift`, () => {
      const committed = readFileSync(drawingSvgPath(name), "utf8").replace(
        /\r\n/g,
        "\n",
      );
      expect(
        renderExampleSvg(name, readExampleSource(name), undefined, true),
      ).toBe(committed);
    });
  }

  // Card SR4c.6: the drawing-only picture is a second file, never a change to the plan's own SVG,
  // which stays exactly what `arch compile` writes (no option), while the picture differs from it.
  it("each drawing-only picture is its plan's compile with drawingOnly; the sheet SVG is the plain compile", () => {
    expect(DRAWING_SVGS.length).toBeGreaterThan(0);
    for (const name of DRAWING_SVGS) {
      const source = readExampleSource(name);
      const sheet = readFileSync(svgPath(name), "utf8").replace(/\r\n/g, "\n");
      const drawing = readFileSync(drawingSvgPath(name), "utf8").replace(
        /\r\n/g,
        "\n",
      );
      expect(
        compile(source, { noCache: true }).svg,
        `${svgPath(name)} is arch compile's output`,
      ).toBe(sheet);
      expect(
        compile(source, { noCache: true, drawingOnly: true }).svg,
        drawingSvgPath(name),
      ).toBe(drawing);
      expect(
        drawing === sheet,
        `${drawingSvgPath(name)} differs from the sheet`,
      ).toBe(false);
    }
  });
});

describe("the curated list and the README agree in both directions", () => {
  it("every SVG the README embeds is generated (so it cannot rot)", () => {
    const referenced = readmeSvgReferences();
    // A reference with no generator entry is exactly the state this whole gate exists to
    // prevent: a hand-committed drawing that drifts from the compiler with nothing watching.
    expect(
      referenced.filter((n) => !(README_SVGS as readonly string[]).includes(n)),
    ).toEqual([]);
    // Non-vacuity: the README does embed drawings, so the check above has something to say.
    expect(referenced.length).toBeGreaterThan(0);
  });

  // A plan embedded by its drawing-only picture counts as embedded: its sheet SVG stays generated
  // beside it as `arch compile`'s output of the same plan (card SR4c.6).
  it("every generated SVG is embedded by the README (so the list stays curated)", () => {
    const referenced = new Set(readmeSvgReferences());
    expect(README_SVGS.filter((n) => !referenced.has(n))).toEqual([]);
  });

  it("the drawing-only pictures the pages embed are exactly the generated ones, in both directions", () => {
    expect(drawingReferences()).toEqual([...DRAWING_SVGS].sort());
  });

  it("every reference names the file the generator writes (a showcase plan's is in examples/showcase/)", () => {
    for (const m of pages().matchAll(
      /\.\/(examples\/(?:showcase\/)?([A-Za-z0-9_-]+)(\.drawing)?\.svg)/g,
    )) {
      const want = m[3] === undefined ? svgPath(m[2]!) : drawingSvgPath(m[2]!);
      expect(m[1], `${m[0]} is not where gen:example-svgs writes ${m[2]}`).toBe(
        want,
      );
    }
  });

  it("every listed name is a real example source", () => {
    for (const name of README_SVGS) {
      expect(() => readFileSync(archPath(name), "utf8")).not.toThrow();
    }
  });
});
