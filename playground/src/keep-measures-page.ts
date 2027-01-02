/**
 * The embed page's load of what measures a plan's keeps (keep-measures-core.ts, card RM9.627), the first time a
 * source writes one or needs the sheet or ground renderer in the same chunk. The main page
 * does the same with tools-page.ts.
 */
import { OPENING_FAILED } from "./opening-reader.js";
import { needsSheetRenderers as needsTools } from "./opening-preflight.js";
import { lex, unreadKeeps } from "./compiler.js";
import { siteKeepsNow, soon } from "./site-keeps.js";

type Tools = typeof import("./keep-measures-core.js");
/** What this page draws with. It shows no suggestion, so what finds one may be absent. */
type KeepMeasures = Omit<Tools["KEEP_MEASURES"], "near"> & Partial<Pick<Tools["KEEP_MEASURES"], "near">>;

// The words that ask for the chunk are the main page's, and `dims`: `dims auto` numbers are cleared off one
// another by code the main page always has (RM9.713), and this page only with the chunk.
export const needsSheetRenderers = (source: string): boolean => needsTools(source) || /dims\b/.test(source);

/**
 * Whether `source` may hold a keep: the word, anywhere, or a name ending in it. A number may touch it. Every such statement has it. One in a bundled library
 * module's component would not show here; none of them writes one (playground/test/keep-measures.test.ts). A
 * source with the word in a comment loads the chunk for nothing and draws the same.
 */
export const writesKeep = (source: string): boolean => /keep\b/.test(source);

let loaded: Tools | undefined;
let loading: Promise<KeepMeasures> | undefined;

/** The measures, once the shared chunk has loaded. */
export const keepMeasuresNow = (): KeepMeasures | undefined => loaded?.KEEP_MEASURES;

// A timeout can leave a keep unchecked, but must never produce a partial drawing.
// Same notice, distinct identity: only an opening miss can request that reader.
export const DRAWING_PENDING = new Error(OPENING_FAILED.message);
function unavailable(): never {
  throw DRAWING_PENDING;
}
const pending = {
  sheetTableNodes: unavailable,
  startGroundOrder: unavailable,
  paintOrder: unavailable,
  annotateScene: unavailable,
  annotateSvg: unavailable,
  accessibleSvg: unavailable,
  openingTagNodes: unavailable,
  place: unavailable,
  openingRows: unavailable,
  keepOnPage: unavailable,
  sceneLegend: unavailable,
};
// A page as it is first laid out is whole but for a text its edge cuts (src/sheet-edge.ts, RM9.950) and a part that
// stands over one in a later layer, which that one hides (src/backends/paint-order.ts, RM9.1069).
const asLaid: Tools["SHEET_RENDERERS"] = {
  ...pending,
  keepOnPage: ({ first }) => ({ laid: first, texts: [] }),
  paintOrder: () => undefined,
};
/** What draws with the chunk, or stops for want of it; with `cut`, a long text may instead stay cut by the page's edge and a part hidden by another. */
export const sheetRenderersNow = (cut = false): Tools["SHEET_RENDERERS"] =>
  loaded?.SHEET_RENDERERS ?? (cut ? asLaid : pending);

/** The strip's words over a drawing with such a text or part. */
export const TEXT_CUT = "A long text may be cut off, or a part hidden: some code has not loaded.";

/**
 * Draw once `load` has come, or, when that takes longer than `soon` waits or fails, at once with the text cut,
 * and again when it comes after all. `draw` is told whether the text is still cut and whether it draws again.
 */
export function drawWhenLoaded(
  load: Promise<unknown>,
  draw: (cut: boolean, again: boolean) => void,
  ms?: number,
): void {
  let early = false;
  void soon(load, ms).then((ready) => {
    early = !ready;
    draw(early, false);
  });
  load.then(
    () => early && draw(false, true),
    () => {},
  );
}

/**
 * Load the shared chunk for keeps, measured openings, tables and outdoor layers.
 * Return undefined for other sources, unless `force`d, or after loading. A failed load is forgotten, so the next call asks again: the caller compiles without
 * them meanwhile, and the core reports each `hard` keep as not checked, never as holding.
 */
export function keepMeasuresFor(source: string, force = false): Promise<KeepMeasures> | undefined {
  if (loaded || !(force || needsSheetRenderers(source))) return undefined;
  loading ??= import("./keep-measures-core.js").then(
    (m) => {
      loaded = m;
      return m.KEEP_MEASURES;
    },
    (err: unknown) => {
      loading = undefined;
      throw err;
    },
  );
  return loading;
}

// Without the shared chunk a missing measurement must stop the drawing
// at the point of use. Other keeps retain their usual unchecked result.
export const pendingMeasures: KeepMeasures = {
  measureOpening: unavailable,
  evaluateKeeps: unreadKeeps,
  evaluateStacked: unreadKeeps,
};
export const drawingPending = (error: unknown): error is Error => error === DRAWING_PENDING || error === OPENING_FAILED;

/** The strip's words over a drawing whose keeps were not all checked. */
export const KEEPS_NOT_CHECKED = "This plan's keeps were not checked.";

/**
 * Whether a compile of `source` now leaves a keep unchecked, for want of the measures or, for a `keep site …`, of
 * its reader (site-keeps.ts). Read off the words, since the core reports an unchecked keep only when it is `hard`:
 * the word `keep` before another word, outside a comment or a string.
 */
export function keepsUnchecked(source: string): boolean {
  if (!writesKeep(source)) return false;
  const { tokens } = lex(source);
  return tokens.some((t, i) => {
    const form = tokens[i + 1];
    if (t.type !== "ident" || t.value !== "keep" || form?.type !== "ident") return false;
    return form.value === "site" ? !siteKeepsNow() : !loaded;
  });
}
