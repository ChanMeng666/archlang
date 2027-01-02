/**
 * Whether what a caller asks lint to run with can be run: a resolved ruleset holds only values the
 * rules can measure with ({@link validateRuleset}, `E_RULESET_VALUE`), and a named profile is a
 * built-in one ({@link validateProfile}, `E_UNKNOWN_PROFILE`), and what it skips are lint codes
 * ({@link validateSkip}, `E_UNKNOWN_LINT_CODE`). `lint()` runs all three before any rule
 * (`../lint.ts`).
 *
 * Kept apart from `./ruleset.ts`: `describe()` reaches the defaults there
 * (`./clearance-facts.ts`), so that file is on the compile path, and a bundle of the compile path
 * that takes it whole (the playground's compiler chunk) takes none of this one.
 */

import type { UseKind } from "../ast.js";
import type { Diagnostic } from "../diagnostics.js";
import { diag } from "../diag.js";
import { closest } from "../expr.js";
import { frontClearanceMm } from "../fixtures-catalog-facts.js";
import { CATALOG_CATEGORIES } from "../fixtures-catalog.js";
import { fmt3, MODEL_RANGE_MM } from "../num-format.js";
import { clusterCut } from "../text-metrics.js";
import { DEFAULT_RULESET, LINT_PROFILE_NAMES, type LintRuleset, type TableKey } from "./ruleset.js";

/** The ruleset keys typed `number | null`: `null` turns their rule off. */
type NullableKey = { [K in keyof LintRuleset]: null extends LintRuleset[K] ? K : never }[keyof LintRuleset];

/**
 * Which numeric ruleset fields accept `null`. Typed as a mapped type over {@link NullableKey}, so
 * `tsc` refuses this literal when a `number | null` field is missing from it or a key here is not
 * one: the interface is the source of truth, since a field's default (`914`, `null`) cannot say.
 */
const NULLABLE: { readonly [K in NullableKey]: true } = {
  seatTableReachMm: true,
  seatPlaceWidthMm: true,
  frontBodyDepthMm: true,
  minDoubleBedroomAreaM2: true,
  minDoubleBedroomShortSideMm: true,
  minMainDoubleBedroomShortSideMm: true,
  minEntryPassageWidthMm: true,
  wcSideClearanceMm: true,
  wcAccessibleSideWallMaxMm: true,
  stairMaxPitchRatio: true,
  stairDrawnMaxRiseMm: true,
  stairHeadroomMm: true,
  hobLandingMm: true,
  hobLandingLongMm: true,
  maxHingedLeafMm: true,
  garageDepthMm: true,
  exitApproachMm: true,
  exitApproachPullMm: true,
  bedMinLengthMm: true,
  bedMinWidthMm: true,
  bedHeadSillMm: true,
  wallGapMm: true,
};

/** The one table keyed by furniture category. Its names are checked too: a category with no clearance
 *  in the catalogue has no check to set, so an entry for one would pass unread. */
const FRONTS = "frontClearanceByCategoryMm";

/**
 * The numeric ruleset fields that must also be above zero: a size a rule measures a shape against,
 * where zero or less is no size at all (`minStandableMm`: a circle of no diameter fits anywhere).
 * Every entry of a table named here must be.
 */
const POSITIVE: ReadonlySet<string> = new Set(["minStandableMm", FRONTS]);

/** Whether each table's entries accept `null` (an exempt use), checked by `tsc` against
 *  the table's entry type, as {@link NULLABLE} is. */
const NULLABLE_ENTRIES: {
  readonly [K in TableKey]: LintRuleset[K] extends Readonly<Partial<Record<UseKind, infer V>>>
    ? null extends V
      ? true
      : false
    : never;
} = {
  minRoomAreaByUseM2: true,
  minRoomShortSideByUseMm: false,
  minPathClearWidthByUseMm: false,
  frontClearanceByCategoryMm: false,
};

/**
 * What is wrong with a ruleset value, for the message: a classification, never the value itself,
 * because no message prints a non-finite or exponent-formatted number (`test/lint-stairs.test.ts`
 * holds every lint message to that) and an object or a string the caller passed is not ours to
 * echo. `NaN` is "not a number", `±Infinity` "not finite", a finite number past the range "beyond
 * the modelling range"; anything else is named by its `typeof` (`null` and `undefined` by name).
 */
function whatItIs(v: unknown): string {
  if (typeof v === "number")
    return Number.isNaN(v)
      ? "not a number"
      : !Number.isFinite(v)
        ? "not finite"
        : Math.abs(v) > MODEL_RANGE_MM
          ? "beyond the modelling range"
          : "zero or less";
  if (v === null) return "null";
  if (v === undefined) return "undefined";
  const t = typeof v;
  return t === "object" ? "an object" : `a ${t}`;
}

/** Is `v` a table as the ruleset takes one: a plain object or an imported module, whose entries a spread
 *  copies? A number, a string, an array, a `Map` or `null` is not: a spread would drop it, or read its
 *  positions as names, and the caller's figures would go unread. */
const isTable = (v: unknown): boolean => /^\[object (Object|Module)\]$/.test(Object.prototype.toString.call(v));

/** Code-unit order (never `localeCompare`, whose collation is host data). */
const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** The error of a name in {@link FRONTS} that is no category the catalogue lists a clearance for. */
function notAFront(name: string): Diagnostic {
  const near = nearestTo(
    name,
    CATALOG_CATEGORIES.filter((c) => frontClearanceMm(c) > 0),
  );
  return diag(
    "E_RULESET_VALUE",
    `The lint ruleset's \`${FRONTS}\` takes only a category the catalogue lists a front clearance for; ${namedAs(name)} is not one, so no rule ran`,
    { start: 0, end: 0 },
    near === null ? {} : { hints: [`Did you mean "${near}"?`] },
  );
}

/**
 * The `E_RULESET_VALUE` errors of a resolved ruleset ({@link resolveRuleset}). A field whose
 * {@link DEFAULT_RULESET} value is a number or `null` must hold a finite number within
 * ±{@link MODEL_RANGE_MM}, whatever its unit (and above 0 for a {@link POSITIVE} field), or `null` where its type allows it
 * ({@link NULLABLE}); anything else (`undefined`, which a caller's `{ key: undefined }` spreads
 * over the default, a string, an object, a boolean, `NaN`, `Infinity`, a value past the range) is
 * one error. A per-use table (a field whose default is an object) is read entry by entry under a
 * dotted key (`minRoomAreaByUseM2.bedroom`), each entry a number in range, or `null` in a table
 * that exempts uses ({@link NULLABLE_ENTRIES}); an `undefined` entry is read as no entry, as the
 * rules read it (`src/lint/rules/per-room.ts`), and passes. `given` is the caller's own layer, before
 * the merge: a table there that is no plain object ({@link isTable}) is one error, since the merge has dropped it. The table by category ({@link FRONTS}) is
 * read the same way, and an entry whose name has no clearance to set is an error too. The non-numeric fields and keys the
 * defaults do not have are not read. Gated by the DEFAULT's type, never the value's, so a field
 * added later is held without being listed here. The errors are in code-unit order of their
 * dotted keys, so the caller's key order never moves them, each at source offset 0 (`{ start: 0, end: 0 }`):
 * the fault is the caller's option, not the source. Empty when every value is valid. Pure.
 */
export function validateRuleset(rules: LintRuleset, given: Partial<LintRuleset> = {}): Diagnostic[] {
  const bad: [key: string, error: Diagnostic][] = [];
  const ok = (v: unknown, nullable: boolean): boolean =>
    (v === null && nullable) || (typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= MODEL_RANGE_MM);
  const refuse = (key: string, v: unknown, nullable: boolean, positive: boolean): void => {
    bad.push([
      key,
      diag(
        "E_RULESET_VALUE",
        `The lint ruleset's \`${key}\` must be a finite number ${positive ? "above 0 and " : ""}within ±${fmt3(MODEL_RANGE_MM)} ` +
          `(the modelling range, in the field's own unit)${nullable ? " or null" : ""}; it is ${whatItIs(v)}, ` +
          "so no rule ran",
        { start: 0, end: 0 },
      ),
    ]);
  };
  const defaults = DEFAULT_RULESET as unknown as Readonly<Record<string, unknown>>;
  const resolved = rules as unknown as Readonly<Record<string, unknown>>;
  for (const key of Object.keys(resolved)) {
    const d = defaults[key];
    const v = resolved[key];
    const positive = POSITIVE.has(key);
    if (typeof d === "number" || d === null) {
      const nullable = Object.hasOwn(NULLABLE, key);
      if (!ok(v, nullable) || (positive && typeof v === "number" && !(v > 0))) refuse(key, v, nullable, positive);
    } else if (typeof d === "object") {
      const nullable = (NULLABLE_ENTRIES as Readonly<Record<string, boolean>>)[key] === true;
      const own = given[key as TableKey];
      if (!isTable(own === undefined ? v : own)) {
        const by = key === FRONTS ? "category" : "use";
        const message = `The lint ruleset's \`${key}\` must be a plain object with a number for each ${by} it sets; it is not one, so no rule ran`;
        bad.push([key, diag("E_RULESET_VALUE", message, { start: 0, end: 0 })]);
        continue;
      }
      const table = v as Readonly<Record<string, unknown>>;
      for (const use of Object.keys(table)) {
        const e = table[use];
        if (e === undefined) continue;
        const at = `${key}.${use}`;
        if (key === FRONTS && !(frontClearanceMm(use) > 0)) bad.push([at, notAFront(use)]);
        else if (!ok(e, nullable) || (positive && !((e as number) > 0))) refuse(at, e, nullable, positive);
      }
    }
  }
  return bad.sort((a, b) => byCodeUnit(a[0], b[0])).map(([, error]) => error);
}

/** The longest profile name a message echoes whole and a did-you-mean is searched for: the name is
 *  the caller's text, of any length, and an edit distance costs its length times each candidate's. */
const PROFILE_ECHO_CHARS = 64;

/** What a message calls an option's value that should have been a name: the text, cut, or its type. */
const namedAs = (v: unknown): string =>
  typeof v !== "string"
    ? `(${typeof v === "number" ? "a number" : whatItIs(v)}, not a name)`
    : v.length > PROFILE_ECHO_CHARS
      ? `${JSON.stringify(v.slice(0, clusterCut(v, PROFILE_ECHO_CHARS)))}…`
      : JSON.stringify(v);

/** The known name a misspelt one is nearest to, or `null`. */
const nearestTo = (v: unknown, names: readonly string[]): string | null =>
  typeof v === "string" && v.length <= PROFILE_ECHO_CHARS ? closest(v, [...names]) : null;

/**
 * The `E_UNKNOWN_PROFILE` error of a `profile` option that names no built-in profile
 * ({@link LINT_PROFILE_NAMES}), at source offset 0, since the fault is the caller's option and not the
 * source; empty for a built-in name, and for no profile (`undefined`, `null` or `""`, the
 * playground's "Default"). Asked of the list of names, never of the profile object's keys, so
 * `"constructor"` is unknown too. A value that is not a string is named by its type, and a plain
 * object (thresholds passed in the wrong option) gets a hint that names `ruleset`; an array, more
 * likely names than numbers, gets none. Pure.
 */
export function validateProfile(profile: unknown): Diagnostic[] {
  if (profile === undefined || profile === null || profile === "") return [];
  if (typeof profile === "string" && LINT_PROFILE_NAMES.includes(profile)) return [];
  const near = nearestTo(profile, LINT_PROFILE_NAMES);
  const hint =
    near !== null
      ? `Did you mean "${near}"?`
      : typeof profile === "object" && !Array.isArray(profile)
        ? "Pass numbers of your own as `ruleset`; `profile` takes a built-in name."
        : null;
  return [
    diag(
      "E_UNKNOWN_PROFILE",
      `Unknown lint profile ${namedAs(profile)}, so no rule ran (available: ${LINT_PROFILE_NAMES.join(", ")})`,
      { start: 0, end: 0 },
      hint === null ? {} : { hints: [hint] },
    ),
  ];
}

/**
 * The `E_UNKNOWN_LINT_CODE` error of a `skip` option that holds anything but lint codes (`codes`, every
 * code a rule declares), at source offset 0 like {@link validateProfile}'s. One error, for the first
 * such entry, with how many others there are. A compile warning's code is unknown here: lint
 * does not decide it. No list (`undefined`, `null`) skips nothing. Pure.
 */
export function validateSkip(skip: unknown, codes: readonly string[]): Diagnostic[] {
  if (skip === undefined || skip === null) return [];
  const known = new Set<unknown>(codes);
  const bad = Array.isArray(skip) ? [...new Set<unknown>(skip)].filter((c) => !known.has(c)) : [skip];
  if (bad.length === 0) return [];
  const near = nearestTo(bad[0], codes);
  return [
    diag(
      "E_UNKNOWN_LINT_CODE",
      Array.isArray(skip)
        ? `Unknown lint code ${namedAs(bad[0])} in \`skip\`${bad.length > 1 ? ` (and ${bad.length - 1} more)` : ""}, so no rule ran`
        : "The lint option `skip` must be a list of lint codes, so no rule ran",
      { start: 0, end: 0 },
      near === null ? {} : { hints: [`Did you mean "${near}"?`] },
    ),
  ];
}
