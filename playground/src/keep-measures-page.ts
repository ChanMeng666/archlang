/**
 * The embed page's load of what measures a plan's keeps (keep-measures-core.ts, card RM9.627), the first time a
 * source writes one. A keep moves nothing, so a plan without one draws the same with or without it, and the page
 * loads nothing for it. The main page has it with its compiler and does not use this module.
 */
import { lex } from "./compiler.js";
import { siteKeepsNow } from "./site-keeps.js";

type KeepMeasures = typeof import("./keep-measures-core.js").KEEP_MEASURES;

/**
 * Whether `source` may hold a keep: the word, anywhere, a number written against it or not (`50keep` is a number
 * and a word). Every such statement has it. One in a bundled library
 * module's component would not show here; none of them writes one (playground/test/keep-measures.test.ts). A
 * source with the word in a comment loads the chunk for nothing and draws the same.
 */
export const writesKeep = (source: string): boolean => /(?:\b|\d)keep\b/.test(source);

let loaded: KeepMeasures | undefined;
let loading: Promise<KeepMeasures> | undefined;

/** The measures, once a source that writes a keep has loaded them. */
export const keepMeasuresNow = (): KeepMeasures | undefined => loaded;

/**
 * A promise of the measures for a source that writes a keep, until they have loaded; undefined for any other
 * source, and from then on. A failed load is forgotten, so the next call asks again: the caller compiles without
 * them meanwhile, and the core reports each `hard` keep as not checked, never as holding.
 */
export function keepMeasuresFor(source: string): Promise<KeepMeasures> | undefined {
  // The same module measures a room from its walls. The phrase must
  // stay on one line, but comments between tokens may be trivia.
  if (
    loaded ||
    (!writesKeep(source) && !(source.includes("from") && source.includes("walls") && source.includes("room")))
  )
    return undefined;
  loading ??= import("./keep-measures-core.js").then(
    (m) => (loaded = m.KEEP_MEASURES),
    (err: unknown) => {
      loading = undefined;
      throw err;
    },
  );
  return loading;
}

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
