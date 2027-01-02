/**
 * The helpers every error-catalogue family module writes its entries with. A family is one
 * `defineEntries({ E_X: e(message, cause, fix, example, fixed?), … })`: the code is written once, as
 * the key, and `defineEntries` copies it into the entry. `src/error-catalog.ts` merges the families
 * into `ERROR_CATALOG`.
 *
 * All three helpers build a value and touch nothing else, and are marked `@__NO_SIDE_EFFECTS__` to
 * say so: a bundler that cannot tell keeps every family's text for the calls alone in a bundle
 * that never reads the catalogue (card RM0.7: the playground's compiler chunk, which needs only the
 * fix column in `src/error-catalog-fixes.ts`). They are arrows because esbuild re-emits the mark on
 * a function declaration as a line comment, which the playground's bundler does not read.
 */

import type { CatalogEntry, CatalogValueField } from "../error-catalog.js";

/** A catalogue entry before its code is filled in from its key. */
export type EntryBody = Omit<CatalogEntry, "code">;

/** An `E_*` entry. `fixed`, when given, is `example` corrected (card AF5). */
export const e = /* @__NO_SIDE_EFFECTS__ */ (
  message: string,
  cause: string,
  fix: string,
  example: string,
  fixed?: string,
): EntryBody => ({
  severity: "error",
  message,
  cause,
  fix,
  example,
  ...(fixed === undefined ? {} : { fixed }),
});

/** A `W_*` entry. `fixed`, when given, is `example` corrected (card AF5); `values`, the fields it carries (card AF125). */
export const w = /* @__NO_SIDE_EFFECTS__ */ (
  message: string,
  cause: string,
  fix: string,
  example: string,
  fixed?: string,
  values?: CatalogEntry["values"],
): EntryBody => ({
  severity: "warning",
  message,
  cause,
  fix,
  example,
  ...(fixed === undefined ? {} : { fixed }),
  ...(values === undefined ? {} : { values }),
});

/** A length in mm, for an entry's `values`. */
export const mmField = /* @__NO_SIDE_EFFECTS__ */ (meaning: string): CatalogValueField => ({ type: "mm", meaning });
/** An element, for an entry's `values`. */
export const elementField = /* @__NO_SIDE_EFFECTS__ */ (meaning: string): CatalogValueField => ({
  type: "element",
  meaning,
});
/** Which side was measured, for an entry's `values`. */
export const sideField = /* @__NO_SIDE_EFFECTS__ */ (meaning: string): CatalogValueField => ({ type: "side", meaning });
/** `field`, absent from some of the code's diagnostics. */
export const sometimes = /* @__NO_SIDE_EFFECTS__ */ (field: CatalogValueField): CatalogValueField => ({
  ...field,
  optional: true,
});
/** The `readings` list and its `readings_omitted` count, with each entry's `fields`. */
export const readingFields = /* @__NO_SIDE_EFFECTS__ */ (
  meaning: string,
  fields: Record<string, CatalogValueField>,
  optional: boolean,
): Record<string, CatalogValueField> => ({
  readings: {
    type: "list",
    meaning: `${meaning}, in the order of the sentence, at most 16`,
    ...(optional ? { optional } : {}),
  },
  ...Object.fromEntries(Object.entries(fields).map(([k, f]) => [`readings[].${k}`, f])),
  readings_omitted: { type: "count", meaning: "how many entries `readings` leaves out", optional: true },
});

/**
 * A family's entries, keyed by code, each with `code` filled in from its key (first, so an entry
 * keeps the property order `code, severity, message, cause, fix, example`, then `fixed` and `values` when it
 * has them). The keys stay literal in the type, which is what `CatalogCode` is built from.
 */
export const defineEntries = /* @__NO_SIDE_EFFECTS__ */ <T extends Record<string, EntryBody>>(
  bodies: T,
): { readonly [K in keyof T]: CatalogEntry } => {
  const out: Record<string, CatalogEntry> = {};
  for (const [code, body] of Object.entries(bodies)) out[code] = { code, ...body };
  return out as { readonly [K in keyof T]: CatalogEntry };
};
