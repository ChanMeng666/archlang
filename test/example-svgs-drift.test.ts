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

import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs module without declarations
import { codeMask } from "../docs-site/link-rewrite.mjs";
import { compile } from "../src/index.js";
import { planPictures } from "./helpers/readme-plan-cells.js";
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
const pages = (): string => `${readFileSync("README.md", "utf8")}\n${readFileSync("docs/overview.md", "utf8")}`;

/**
 * An embed of a curated SVG: an HTML `src=` or `href=` value (either quote, or none) or a Markdown
 * target `](…)` that is `examples/<name>.svg` or `examples/showcase/<name>.svg`, or the same with
 * `.drawing.svg` (the drawing-only picture, card SR4c.6), written with `./`, `../` or no prefix, and
 * ending there (`x.svgz` and `x.svg.bak` are other files). A path in prose (`examples/x.svg`) is a
 * mention, not an embed (card SR4c.12); so is a longer path (`docs/examples/…`, a URL). It is matched
 * against the page with its code blanked (`svgReferences`), so a `src=` or `](…)` shown as code is a
 * mention too. Group 1 is
 * the path from `examples/`, 2 the plan name, 3 `.drawing` when it is the drawing-only picture. The
 * `./` is optional because the README cell guard (`PLAN_SRC`, `test/helpers/readme-plan-cells.ts`)
 * takes a `src` with or without it: a picture that guard reads, this gate must read too.
 */
const SVG_REF =
  /(?:(?<![\w-])(?:[Ss][Rr][Cc]|[Hh][Rr][Ee][Ff])\s*=\s*["']?|\]\(\s*<?)(?:\.\.?\/)?(examples\/(?:showcase\/)?([A-Za-z0-9_-]+)(\.drawing)?\.svg)(?![\w./-])/g;

/** `text` with its fenced, indented and inline code blanked in place (the docs' one reader of code). */
const shown = (text: string): string => codeMask(text);

/**
 * Every curated SVG `text` references as an image or a link outside code: by default the README and
 * the overview (the rest of the curated set is embedded by `docs/overview.md`, as `../examples/<name>.svg`).
 */
function svgReferences(text = pages()): { name: string; drawing: boolean }[] {
  const out: { name: string; drawing: boolean }[] = [];
  // A showcase plan's SVG sits beside its source, in examples/showcase/ (card SR4).
  for (const m of shown(text).matchAll(SVG_REF)) out.push({ name: m[2]!, drawing: m[3] !== undefined });
  return out;
}

/** The plan names referenced, by their sheet SVG or their drawing-only picture, sorted. */
const readmeSvgReferences = (text = pages()): string[] => [...new Set(svgReferences(text).map((r) => r.name))].sort();

/** The plan names referenced by their drawing-only picture, sorted. */
const drawingReferences = (text = pages()): string[] =>
  [
    ...new Set(
      svgReferences(text)
        .filter((r) => r.drawing)
        .map((r) => r.name),
    ),
  ].sort();

/**
 * What is wrong between the drawing-only pictures `text` embeds and the ones the generator writes:
 * an embedded one it does not write (the file is missing, or would rot unwatched) and a written one
 * nothing embeds. Empty when they agree.
 */
function drawingProblems(text = pages()): string[] {
  const embedded = drawingReferences(text);
  const generated: readonly string[] = DRAWING_SVGS;
  return [
    ...embedded.filter((n) => !generated.includes(n)).map((n) => `${drawingSvgPath(n)} is embedded but not generated`),
    ...generated.filter((n) => !embedded.includes(n)).map((n) => `${drawingSvgPath(n)} is generated but not embedded`),
  ];
}

describe("the committed example SVGs are in sync with the compiler", () => {
  for (const name of README_SVGS) {
    it(`${svgPath(name)} has no drift`, () => {
      const committed = readFileSync(svgPath(name), "utf8").replace(/\r\n/g, "\n");
      expect(renderExampleSvg(name, readExampleSource(name))).toBe(committed);
    });
  }
  for (const name of DRAWING_SVGS) {
    it(`${drawingSvgPath(name)} has no drift`, () => {
      const committed = readFileSync(drawingSvgPath(name), "utf8").replace(/\r\n/g, "\n");
      expect(renderExampleSvg(name, readExampleSource(name), undefined, true)).toBe(committed);
    });
  }

  // Card SR4c.6: the drawing-only picture is a second file, never a change to the plan's own SVG,
  // which stays exactly what `arch compile` writes (no option), while the picture differs from it.
  it("each drawing-only picture is its plan's compile with drawingOnly; the sheet SVG is the plain compile", () => {
    expect(DRAWING_SVGS.length).toBeGreaterThan(0);
    for (const name of DRAWING_SVGS) {
      const source = readExampleSource(name);
      const sheet = readFileSync(svgPath(name), "utf8").replace(/\r\n/g, "\n");
      const drawing = readFileSync(drawingSvgPath(name), "utf8").replace(/\r\n/g, "\n");
      expect(compile(source, { noCache: true }).svg, `${svgPath(name)} is arch compile's output`).toBe(sheet);
      expect(compile(source, { noCache: true, drawingOnly: true }).svg, drawingSvgPath(name)).toBe(drawing);
      expect(drawing === sheet, `${drawingSvgPath(name)} differs from the sheet`).toBe(false);
    }
  });
});

describe("the curated list and the README agree in both directions", () => {
  it("every SVG the README embeds is generated (so it cannot rot)", () => {
    const referenced = readmeSvgReferences();
    // A reference with no generator entry is exactly the state this whole gate exists to
    // prevent: a hand-committed drawing that drifts from the compiler with nothing watching.
    expect(referenced.filter((n) => !(README_SVGS as readonly string[]).includes(n))).toEqual([]);
    // Non-vacuity: the README does embed drawings, so the check above has something to say.
    expect(referenced.length).toBeGreaterThan(0);
  });

  // A showcase plan the README embeds by its drawing-only picture counts as embedded: its sheet SVG
  // is still generated beside it, as what `arch compile` writes for the same plan, and ships in the
  // npm package's examples/ (card SR4c.6). No page embeds that sheet itself.
  it("every generated sheet SVG is embedded by the README or the overview, itself or by its plan's drawing-only picture", () => {
    const referenced = new Set(readmeSvgReferences());
    expect(README_SVGS.filter((n) => !referenced.has(n))).toEqual([]);
  });

  it("the drawing-only pictures the pages embed are exactly the generated ones, in both directions", () => {
    expect(drawingProblems()).toEqual([]);
    expect(drawingReferences()).toEqual([...DRAWING_SVGS].sort());
  });

  // The README cell guard and this gate read the same pictures: every `src` form the cell guard
  // takes as a plan picture, this gate reads as a reference to the same plan, `./` written or not.
  it("every picture the README cell guard reads, this gate reads as the same plan", () => {
    const plan = DRAWING_SVGS[0];
    const srcs = [svgPath(plan), drawingSvgPath(plan), svgPath("studio")].flatMap((p) => [`./${p}`, p]);
    for (const src of srcs) {
      const html = `<a href="https://playground.archlang.uk/#z=x"><img src="${src}" /></a>`;
      const md = `[![plan](${src})](https://playground.archlang.uk/#z=x)`;
      for (const cell of [html, md]) {
        const guard = planPictures(cell).map((p) => ({ name: p.name, drawing: p.src.endsWith(".drawing.svg") }));
        expect(guard, `the cell guard reads ${cell}`).toHaveLength(1);
        expect(svgReferences(cell), `this gate reads ${cell} as the cell guard does`).toEqual(guard);
      }
    }
    // A longer path that only ends in examples/… is a reference of neither.
    for (const cell of ['<img src="docs/examples/studio.svg" />', '<img src="https://x.test/examples/studio.svg" />']) {
      expect(planPictures(cell), cell).toEqual([]);
      expect(svgReferences(cell), cell).toEqual([]);
    }
  });

  // The gap this closes: a `.drawing.svg` written without `./` passed the README cell guard (which
  // takes either form) while this gate, reading only `./examples/…`, never saw it, so a README cell
  // could embed a drawing-only picture no generator writes and nothing failed.
  it("a README cell embedding a missing examples/showcase/<plan>.drawing.svg without ./ fails the gate", () => {
    const plan = "cafe-bakery";
    const src = drawingSvgPath(plan);
    expect(src).toBe("examples/showcase/cafe-bakery.drawing.svg");
    expect(existsSync(archPath(plan)), `${archPath(plan)} is a showcase plan`).toBe(true);
    expect(existsSync(src), `${src} is missing`).toBe(false);
    const cell = `<a href="https://playground.archlang.uk/#z=x"><img src="${src}" /></a>`;
    expect(planPictures(cell).map((p) => p.name)).toEqual([plan]);
    const page = `${pages()}\n${cell}\n`;
    expect(drawingProblems(page)).toEqual([`${src} is embedded but not generated`]);
    expect(readmeSvgReferences(page).filter((n) => !(README_SVGS as readonly string[]).includes(n))).toEqual([plan]);
  });

  // Card SR4c.12: a path written in prose or code embeds nothing, so it may neither fail the gate nor
  // stand in for a missing embed, and a longer file name is another file.
  it("a prose or code mention of an example SVG is no embed (no false red)", () => {
    const mentions =
      "See `examples/house.svg`, or examples/house.svg in prose.\n\n```\narch compile x -o examples/house.svg\n```";
    expect(svgReferences(mentions)).toEqual([]);
    expect(readmeSvgReferences(`${pages()}\n${mentions}\n`)).toEqual(readmeSvgReferences());
  });

  it("a backticked .drawing.svg mention does not count as its embed (no false green)", () => {
    const plan = DRAWING_SVGS[0]!;
    const mention = `The drawing \`./${drawingSvgPath(plan)}\` is generated.`;
    expect(drawingReferences(mention)).toEqual([]);
    expect(drawingProblems(mention)).toContain(`${drawingSvgPath(plan)} is generated but not embedded`);
    // The same path as an image is the embed.
    expect(drawingReferences(`<img src="./${drawingSvgPath(plan)}" />`)).toEqual([plan]);
    expect(drawingReferences(`![d](./${drawingSvgPath(plan)})`)).toEqual([plan]);
  });

  it("an embed shown as code is no embed", () => {
    for (const code of [
      '```html\n<img src="./examples/studio.svg">\n```',
      '> ```html\n> <img src="./examples/studio.svg">\n> ```',
      "Write `![a](./examples/studio.svg)` to embed it.",
      'Or ``<img src="examples/studio.drawing.svg">``.',
      'Indented:\n\n    <img src="./examples/studio.svg">',
    ])
      expect(svgReferences(code), code).toEqual([]);
    // Beside an embed, only the embed counts.
    expect(svgReferences('`<img src="./examples/house.svg">` <img src="./examples/studio.svg">')).toEqual([
      { name: "studio", drawing: false },
    ]);
  });

  it("a reference ends at .svg: a longer file name is another file", () => {
    for (const cell of ['<img src="./examples/studio.svgz">', "![x](./examples/studio.svg.bak)"])
      expect(svgReferences(cell), cell).toEqual([]);
    for (const cell of [
      "<img src='examples/studio.svg'>",
      '<a href="../examples/studio.svg#x">',
      "![x](<./examples/studio.svg>)",
    ])
      expect(svgReferences(cell), cell).toEqual([{ name: "studio", drawing: false }]);
  });

  it("every reference names the file the generator writes (a showcase plan's is in examples/showcase/)", () => {
    for (const m of shown(pages()).matchAll(SVG_REF)) {
      const want = m[3] === undefined ? svgPath(m[2]!) : drawingSvgPath(m[2]!);
      expect(m[1], `${m[0]} is not where gen:example-svgs writes ${m[2]}`).toBe(want);
    }
  });

  it("every listed name is a real example source", () => {
    for (const name of README_SVGS) {
      expect(() => readFileSync(archPath(name), "utf8")).not.toThrow();
    }
  });
});
