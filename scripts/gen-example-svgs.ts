/**
 * Generate the committed `examples/*.svg` drawings the README embeds as `<img>` targets.
 *
 * WHY THIS EXISTS. Three example SVGs (`studio`, `two-bed`, `attached`) had been
 * committed by hand and then left alone. Nothing regenerated them and nothing compared
 * them to the compiler, so they quietly ROTTED for months: the README's hero image and
 * gallery were showing drawings several releases of rendering work out of date, and the
 * only way to notice was to look at the picture. Every other artifact in this repo that
 * is derived from `src/` has a generator and a drift gate; these did not, purely because
 * they are binary-ish blobs nobody thought of as generated. They are. This script is the
 * generator, `test/example-svgs-drift.test.ts` is the gate, and `check:drift` runs it
 * with the rest.
 *
 * WHY THE LIST IS CURATED. {@link README_SVGS} is not "every example" — committing an SVG
 * per `.arch` would add ~27 large blobs to every diff for no reader. It is exactly the set
 * the README or `docs/overview.md` links as an `<img src="./examples/<name>.svg">`, and
 * {@link DRAWING_SVGS} is exactly the set of showcase plans they link as a drawing-only
 * `<name>.drawing.svg`. The gate compares FILES, both ways: a file written here that no page
 * embeds is dead weight (an embed of a plan's `.drawing.svg` does not stand in for its
 * `<name>.svg`), and an embed of a file not written here is ungenerated (and would rot again).
 * So a drawing the README or the overview embeds has to be added here. What the gate does not
 * see is a committed SVG that is on neither side: in neither list and embedded by neither page.
 * `examples/clinic.svg` is one today, with no generator (card RM7.4).
 *
 * {@link renderExampleSvg} is pure with respect to the repo (it takes the source text, not
 * a path) so the drift test can render in-memory and byte-compare. Like every other
 * generator here it imports `../src/index.js` — NOT `dist/` — because CI's `check:drift`
 * job runs before any build.
 *
 * Run `npm run gen:example-svgs` (or `npm run gen:all`) after any change to the rendering
 * pipeline or to one of the listed examples; CI asserts no drift.
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { compile } from "../src/index.js";
import type { ViewName } from "../src/index.js";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const ROOT = resolve(HERE, "..");

/**
 * The examples whose rendered SVG, what `arch compile` writes, is committed because the README or
 * the overview embeds it. A showcase plan the README pictures by its drawing only
 * ({@link DRAWING_SVGS}) is not here: no page embeds its full sheet, so that SVG is not committed.
 *
 * Curated on purpose — see the header. Keep it in step with the README's `<img>` tags;
 * `test/example-svgs-drift.test.ts` fails in BOTH directions if they diverge.
 */
export const README_SVGS = [
  "laneway-house",
  "hillside-villa",
  "garden-house",
  "studio",
  "two-bed",
  "attached",
  "courtyard-house",
  "library",
  "transit-hall",
  "hexagon-pavilion",
  "terrace-row",
  "townhouse",
  "two-storey",
  "tiny-house",
  "aquarium",
  "bungalow",
  "gallery-l",
  "museum",
  "materials",
  "furnished-flat",
] as const;

export type ReadmeSvgName = (typeof README_SVGS)[number];

/**
 * The showcase plans whose README picture is the DRAWING ONLY (card SR4c.6): the same compile with
 * `drawingOnly: true` (SR-D6), so the README cell shows only the plan: its sheet's title block, room
 * schedule and paper margins are left out (four sheets are A3, `row-houses`' is A2). Each is written to
 * {@link drawingSvgPath}, beside its plan's source. Only that picture is committed: no page embeds the
 * plan's full sheet, so the plan is not in {@link README_SVGS} and its `<name>.svg` is not committed
 * (card SR4c.11); `arch compile examples/showcase/<name>.arch -o <file>` writes it, one file per
 * storey, the first of them being `compile()`'s `.svg`. The README embeds the
 * `.drawing.svg`, and `test/example-svgs-drift.test.ts` holds this list to those references in both
 * directions.
 */
export const DRAWING_SVGS = [
  "riverside-house",
  "city-apartment",
  "courtyard-home",
  "garden-cottage",
  "row-houses",
] as const;

/**
 * The committed AXONOMETRIC renders `docs/axonometric.md` embeds (v1.35).
 *
 * They exist for the same reason {@link README_SVGS} does, and they are the same hazard:
 * a hand-committed drawing that nothing compares to the compiler rots, and the only way
 * to notice is to look at the picture. These are pictures of a feature whose whole point
 * is what it draws, so a stale one would illustrate a camera the code no longer has.
 *
 * They live under the docs site's `public/` rather than in `examples/`, because they are
 * page assets and not the drawing of an example — `examples/<name>.svg` means "the plan",
 * unqualified, in twenty places.
 */
export const VIEW_SVGS: ReadonlyArray<{ name: string; view: ViewName; dest: string }> = [
  { name: "studio", view: "iso", dest: "docs-site/public/view/studio-iso.svg" },
  { name: "two-storey", view: "axon", dest: "docs-site/public/view/two-storey-axon.svg" },
];

/**
 * The directory an example name lives in: `examples/showcase` for a plan of the showcase set,
 * else `examples`. A basename is never in both (playground/scripts/example-rows.mjs
 * `showcaseNames` refuses a clash), so the name alone decides.
 */
function exampleDir(name: string): string {
  return existsSync(resolve(ROOT, "examples", "showcase", `${name}.arch`)) ? "examples/showcase" : "examples";
}

/** Repo-relative path of the generated SVG for an example name, beside its source. */
export function svgPath(name: string): string {
  return `${exampleDir(name)}/${name}.svg`;
}

/** Repo-relative path of the generated drawing-only SVG ({@link DRAWING_SVGS}) for an example name, beside its source. */
export function drawingSvgPath(name: string): string {
  return `${exampleDir(name)}/${name}.drawing.svg`;
}

/** Repo-relative path of the `.arch` source for an example name. */
export function archPath(name: string): string {
  return `${exampleDir(name)}/${name}.arch`;
}

/**
 * Render one example's source to the SVG bytes committed at {@link svgPath}.
 *
 * No World is passed — every listed example is import-free by construction, so this
 * cannot reach the filesystem. For a multi-storey plan `compile()` already returns the
 * GROUND floor in `.svg` (the storeys are in `pages[]`), which is the page the README
 * shows; a caller wanting another storey should read `pages[]` itself. `drawingOnly` renders the
 * drawing without its sheet ({@link DRAWING_SVGS}); unset, the bytes are `arch compile`'s.
 *
 * @throws if the plan raises any error diagnostic — a broken example must never be
 * silently committed as a red error card.
 */
export function renderExampleSvg(name: string, source: string, view?: ViewName, drawingOnly = false): string {
  const result = compile(source, {
    noCache: true,
    ...(view ? { view } : {}),
    ...(drawingOnly ? { drawingOnly } : {}),
  });
  if (result.errors.length > 0) {
    // `errors` is the message/line/col projection; the catalogued `E_*` code lives on the
    // parallel `diagnostics` entries, so report from those and fall back to `errors`.
    const detail = result.diagnostics
      .filter((d) => d.severity === "error")
      .map((d) => `${d.code}: ${d.message}`)
      .join("; ");
    throw new Error(
      `${archPath(name)} does not compile cleanly: ${detail || result.errors.map((e) => e.message).join("; ")}`,
    );
  }
  return result.svg;
}

/** Read an example's source from disk, normalised to LF so Windows checkouts agree. */
export function readExampleSource(name: string): string {
  return readFileSync(resolve(ROOT, archPath(name)), "utf8").replace(/\r\n/g, "\n");
}

/** Write every curated SVG — the README plans, their drawing-only pictures, then the docs page's two views (CLI entry). */
export function main(): void {
  for (const name of README_SVGS) {
    writeFileSync(resolve(ROOT, svgPath(name)), renderExampleSvg(name, readExampleSource(name)));
  }
  for (const name of DRAWING_SVGS) {
    writeFileSync(
      resolve(ROOT, drawingSvgPath(name)),
      renderExampleSvg(name, readExampleSource(name), undefined, true),
    );
  }
  for (const v of VIEW_SVGS) {
    writeFileSync(resolve(ROOT, v.dest), renderExampleSvg(v.name, readExampleSource(v.name), v.view));
  }
  process.stdout.write(
    `✓ generated ${README_SVGS.length} example SVGs in examples/ + ${DRAWING_SVGS.length} drawing-only + ${VIEW_SVGS.length} axonometric renders\n`,
  );
}

// Run only when invoked directly (not when imported by the drift test / check-drift).
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) main();
