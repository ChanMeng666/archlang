/**
 * The embed page's load of what measures a plan's keeps (keep-measures-core.ts, card RM9.627), the first time a
 * source writes one or needs the sheet or ground renderer in the same chunk. The main page has both with
 * its compiler and does not use this module.
 */
import { OPENING_FAILED } from "./opening-reader.js";
import { mentionsJamb } from "./openings-page.js";
import { lex, unreadKeeps } from "./compiler.js";
import { siteKeepsNow } from "./site-keeps.js";

type Tools = typeof import("./keep-measures-core.js");
/** What this page draws with. It shows no suggestion, so what finds one may be absent. */
type KeepMeasures = Omit<Tools["KEEP_MEASURES"], "near"> & Partial<Pick<Tools["KEEP_MEASURES"], "near">>;

/**
 * Whether `source` may hold a keep: the word, anywhere, a number written against it or not (`50keep` is a number
 * and a word). Every such statement has it. One in a bundled library
 * module's component would not show here; none of them writes one (playground/test/keep-measures.test.ts). A
 * source with the word in a comment loads the chunk for nothing and draws the same.
 */
export const writesKeep = (source: string): boolean => /(?:\b|\d)keep\b/.test(source);

// These three plan settings alone create tables. A setting can touch a number.
// A word in a string or comment can only start the load early.
// Ground layers also include fences and retaining bands. An imported component
// may draw any of them without spelling its keywords in the importing plan.
export const needsSheetRenderers = (source: string): boolean =>
  /(?:schedule|legend|notes|outdoor|fence|retaining|import)\b/.test(source) || mentionsJamb(source);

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
  annotateScene: unavailable,
  annotateSvg: unavailable,
  accessibleSvg: unavailable,
  openingTagNodes: unavailable,
  openingRows: unavailable,
  sceneLegend: unavailable,
};
export const sheetRenderersNow = (): Tools["SHEET_RENDERERS"] => loaded?.SHEET_RENDERERS ?? pending;

/**
 * Load the shared chunk for keeps, measured openings, tables and outdoor layers.
 * Return undefined for other sources or after loading. A failed load is forgotten, so the next call asks again: the caller compiles without
 * them meanwhile, and the core reports each `hard` keep as not checked, never as holding.
 */
export function keepMeasuresFor(source: string): Promise<KeepMeasures> | undefined {
  if (loaded || !(writesKeep(source) || needsSheetRenderers(source))) return undefined;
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
