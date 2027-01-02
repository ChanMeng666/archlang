/**
 * The field filter over a `describe()` summary: which top-level keys a reader may ask for, and the
 * summary cut to them. It computes no fact.
 */
import { closest } from "../expr.js";

/**
 * The `describe --json` keys that are ALWAYS emitted, whatever `--select` names: an
 * agent must never lose the pass/fail envelope by narrowing the payload.
 */
const DESCRIBE_ENVELOPE: readonly string[] = ["ok", "plan", "units", "diagnostics"];

/** The key that an option of its own asks for (`sources: true`, `--sources`): a summary that has it was asked for it, so
 *  {@link describeKeys} keeps it whatever is named. */
export const SOURCES_KEY = "sources";

/**
 * Every top-level key of a {@link SceneSummary} (envelope + selectable). `--select`
 * validates against this; `test/cli-narrow.test.ts` pins it to the real key set of a
 * `describe()` result, so a new summary field cannot silently become unselectable.
 */
export const DESCRIBE_KEYS: readonly string[] = [
  ...DESCRIBE_ENVELOPE,
  "caption",
  "accTitle",
  "accDescr",
  "scale",
  "sheet",
  "bbox",
  "bbox_outer",
  "axes",
  "site",
  // The lot of a `site` with no `street` (RM-D144), which has no `site` key.
  "lot",
  "instances",
  "rooms",
  "doors",
  "windows",
  "openings",
  "furniture",
  "verticals",
  "voids",
  // `walls from rooms` (ADR 0028 §6): present only on a storey that derived a wall.
  "derived_walls",
  // The walls' remodel status (B3a): present only on a storey whose wall writes `status`.
  "wall_status",
  // `wall … retaining left|right` (BW15.4): present only on a storey whose wall writes it.
  "retaining",
  // The ground surfaces and fences (RM3.1): present only on a storey that writes one.
  "outdoor",
  "fences",
  // The routes (RM9.79): present only on a storey that writes one.
  "routes",
  // The roof windows (RM9.146): present only on a storey that draws one.
  "roof_windows",
  // The plan's section marks (RM6.1): present only on a plan that marks one.
  "sections",
  // The vertical datum. Conditional like `voids` — present only when the plan
  // authored a height clause — and therefore exactly the shape that let `voids` ship
  // UNSELECTABLE with the drift test green, so the set-equality fixture below now writes a
  // `height` (see `test/cli-narrow.test.ts`).
  //
  // It is NOT in `PER_STOREY_OPTIONAL_KEYS`: the gate is whole-PLAN, so when the block
  // exists it exists on every storey and a `--level N` spread always overwrites it with
  // that storey's own numbers. There is never a stale one left standing.
  "heights",
  "access",
  "circulation",
  "totals",
  "input_graph",
  "freedom",
  "schedule",
  // `schedule outdoor` (RM9.80): present only on a plan that selects it.
  "schedule_outdoor",
  "schedule_outdoor_totals",
  "schedule_fixtures",
  "zones",
  "levels",
  "vertical",
  // The plan's keeps, measured (ADR 0033): present only on a plan that declares one.
  "keeps",
  // Opt-in: present only under `--facts`, so selectable only alongside it.
  "symmetry",
  "syntax",
  "depends",
  "clearances",
  "quantities",
  "stairs",
  "headroom",
  "woflv",
  "walls",
  "provenance",
  "egress",
  // Opt-in by its own option (RM9.1033): present only under `--sources`.
  SOURCES_KEY,
];

/** `describe --select k1,k2` and the MCP `describe` tool's `select` — keep the envelope, the element sources when
 *  the summary has them, and the named keys, in the summary's own key order (so a selected object is a strict subset of the full one, never a reshuffle). */
export function describeKeys(obj: Record<string, unknown>, keys: readonly string[]): Record<string, unknown> {
  const want = new Set([...DESCRIBE_ENVELOPE, SOURCES_KEY, ...keys]);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) if (want.has(k)) out[k] = v;
  return out;
}

/** The first of `keys` that no summary has, the name it was probably meant to be, and every real name;
 *  `undefined` when all are real. */
export function unknownDescribeKey(
  keys: readonly string[],
): { key: string; suggestion?: string; available: readonly string[] } | undefined {
  const key = keys.find((k) => !DESCRIBE_KEYS.includes(k));
  if (key === undefined) return undefined;
  const suggestion = closest(key, [...DESCRIBE_KEYS]);
  return { key, ...(suggestion === null ? {} : { suggestion }), available: DESCRIBE_KEYS };
}
