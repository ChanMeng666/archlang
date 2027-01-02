/**
 * The ArchLang diagnostic catalog: every `E_*` / `W_*` code with its cause, fix,
 * and a tiny example. One source for `arch explain <CODE>` and the generated
 * `docs/error-codes.md` (see `scripts/gen-error-codes.ts`). The codes themselves
 * are raised across `src/` (validate/resolve/import/builtins/elements); this file
 * documents them.
 *
 * The entries live by family in `src/error-catalog/<family>.ts` (one `defineEntries({...})`
 * each, the code written once as its key); this file merges the families into one frozen
 * object. Key order reaches no output: `ERROR_CODES` is sorted, and every reader indexes by code.
 *
 * Where a NEW code goes: a lint rule's code goes in the family file whose header names its
 * `LintRule.family` (`test/error-catalog-families.test.ts` enforces it). Any other code goes in
 * the family whose prefix or subject it shares (`E_IMPORT_*` → `import.ts`, `E_*_LIMIT` →
 * `limits.ts`, storey/`level` codes → `vertical.ts`, parse/grammar → `language.ts`); when unsure,
 * the file an agent would open first. A new family file is imported and passed to `mergeFamilies` below.
 */

import { CIRCULATION_ENTRIES } from "./error-catalog/circulation.js";
import { DRAFTING_ENTRIES } from "./error-catalog/drafting.js";
import { FURNITURE_ENTRIES } from "./error-catalog/furniture.js";
import { FURNITURE_CHECKS_ENTRIES } from "./error-catalog/furniture-checks.js";
import { IMPORT_ENTRIES } from "./error-catalog/import.js";
import { INTENT_ENTRIES } from "./error-catalog/intent.js";
import { INTERCHANGE_ENTRIES } from "./error-catalog/interchange.js";
import { LANGUAGE_ENTRIES } from "./error-catalog/language.js";
import { LAYOUT_ENTRIES } from "./error-catalog/layout.js";
import { LIMITS_ENTRIES } from "./error-catalog/limits.js";
import { OPENINGS_ENTRIES } from "./error-catalog/openings.js";
import { ROOMS_ENTRIES } from "./error-catalog/rooms.js";
import { SITE_ENTRIES } from "./error-catalog/site.js";
import { VERTICAL_ENTRIES } from "./error-catalog/vertical.js";
import { WALLS_ENTRIES } from "./error-catalog/walls.js";

export interface CatalogEntry {
  code: string;
  severity: "error" | "warning";
  /** One-line summary. */
  message: string;
  /** Why the compiler raises it. */
  cause: string;
  /** How to resolve it. */
  fix: string;
  /** A minimal snippet illustrating the cause (or the fix). */
  example: string;
  /**
   * `example` corrected, the "use instead" half of the pair (card AF5): it compiles with no error
   * and without this code (`test/error-catalog-examples.test.ts` runs both halves). Absent where
   * no snippet can show the fix honestly, every code whose example is excused from running there
   * among them.
   */
  fixed?: string;
  /**
   * The fields of a diagnostic's `values` (`diagnosticValues`, card AF125) this code may carry, by
   * name; `readings[].x` is field `x` of an entry of the `readings` list. Names and types are a public
   * surface that only grows (`scripts/compat-check.mjs`). Absent for a code that carries none.
   */
  values?: Readonly<Record<string, CatalogValueField>>;
}

/** One field a code's `values` may carry. */
export interface CatalogValueField {
  /** `mm`: a number of millimetres. `count`: a whole number. `element`: a `DiagnosticObjectJson`. `side`: one of a reading's `side` words. `list`: an array of readings. */
  type: "mm" | "count" | "element" | "side" | "list";
  /** What the field holds for this code. */
  meaning: string;
  /** Absent from some of the code's diagnostics: the sentence then does not state it. */
  optional?: true;
}

/** Every key of every family in a union of family types (`keyof (A | B)` would keep only the shared ones). */
type FamilyKeys<F> = F extends unknown ? keyof F : never;

/**
 * The families merged into one frozen object, in argument order (a later family's entry would win,
 * as a spread's does). A function marked `@__NO_SIDE_EFFECTS__`, not a spread written here: a
 * bundler treats spreading an object as a possible getter call and keeps the merge, and with it
 * every family's text, in a bundle that never reads the catalogue (card RM0.7: the playground's
 * compiler chunk needs only `src/error-catalog-fixes.ts`). An arrow, because esbuild re-emits the
 * mark on a function declaration as a line comment, which that bundler does not read.
 */
const mergeFamilies = /* @__NO_SIDE_EFFECTS__ */ <F extends readonly Readonly<Record<string, CatalogEntry>>[]>(
  ...families: F
): { readonly [K in FamilyKeys<F[number]>]: CatalogEntry } => Object.freeze(Object.assign({}, ...families));

/**
 * Every family, merged. A code two families both define would be silently overwritten by the
 * merge, so `test/error-catalog-families.test.ts` pins the families disjoint.
 */
const CATALOG = mergeFamilies(
  LANGUAGE_ENTRIES,
  WALLS_ENTRIES,
  LIMITS_ENTRIES,
  OPENINGS_ENTRIES,
  FURNITURE_ENTRIES,
  LAYOUT_ENTRIES,
  INTERCHANGE_ENTRIES,
  DRAFTING_ENTRIES,
  ROOMS_ENTRIES,
  SITE_ENTRIES,
  VERTICAL_ENTRIES,
  IMPORT_ENTRIES,
  INTENT_ENTRIES,
  CIRCULATION_ENTRIES,
  FURNITURE_CHECKS_ENTRIES,
);

/** A code the catalogue defines: the key type of the merged families, for new `diag()` call sites. */
export type CatalogCode = keyof typeof CATALOG;

/** The catalog, keyed by code. Frozen so it cannot be mutated at runtime. */
export const ERROR_CATALOG: Readonly<Record<string, CatalogEntry>> = CATALOG;

/** All catalog codes, sorted (errors then warnings, by UTF-16 code unit within — never
 *  `localeCompare`, whose ICU collation is host data and puts `_` before letters).
 *  `@__PURE__`: the sort has no effect outside this value, and a bundler that cannot tell keeps the
 *  whole catalogue for it in a bundle that never reads a code (card RM0.7). */
export const ERROR_CODES: readonly string[] = /* @__PURE__ */ Object.keys(ERROR_CATALOG).sort((a, b) => {
  const sev = (c: string): number => (ERROR_CATALOG[c]!.severity === "error" ? 0 : 1);
  return sev(a) - sev(b) || (a < b ? -1 : a > b ? 1 : 0);
});

/** Render a catalog entry as a plain-text block for `arch explain`, or null. */
export function explain(code: string): string | null {
  if (!Object.hasOwn(ERROR_CATALOG, code)) return null;
  const e = ERROR_CATALOG[code]!;
  return [
    `${e.code}  (${e.severity})`,
    `  ${e.message}`,
    "",
    "Cause:",
    `  ${e.cause}`,
    "",
    "Fix:",
    `  ${e.fix}`,
    "",
    "Example:",
    ...e.example.split("\n").map((l) => `  ${l}`),
    ...(e.fixed === undefined ? [] : ["", "Fixed:", ...e.fixed.split("\n").map((l) => `  ${l}`)]),
  ].join("\n");
}
