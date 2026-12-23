/**
 * Which storeys each part of an `impact` report compared (card RM9.381). Rooms, walls,
 * openings and furniture are compared on the lowest storey only, so `Changed (0): none` on a plan
 * of several storeys says nothing about the others. The report states that here instead of leaving
 * a reader to know it: compared and the same (`compared`, the storey listed, no row for it), not
 * compared (`not_compared`), and not resolved (`unresolved`) are three different answers.
 *
 * Says what was read, never whether an uncompared storey changed. Pure; linear in the storeys.
 */

/** A `level` number, or null for a plan without `level` blocks (as in `id_deltas`). */
export type ImpactStorey = number | null;

/** Storeys of each side, lowest first. */
export interface ImpactStoreys {
  before: ImpactStorey[];
  after: ImpactStorey[];
}

/** What one part of the report read. */
export interface ImpactCoveragePart {
  /** `compared`: the storeys in `before` and `after` were; one with no row there is unchanged as
   *  that part reads it (`not_read`). `not_compared`: none were (`reason`). `unresolved`: a side does not resolve. */
  status: "compared" | "not_compared" | "unresolved";
  /** `budget`: the comparison exceeded its steps or found a cyclic or too deeply nested plugin value.
   *  `no_common_storey`: it pairs storeys by their number, and no number is on both sides. */
  reason?: "budget" | "no_common_storey";
  before: ImpactStorey[];
  after: ImpactStorey[];
  /** The storeys it did not read, present when there is one: nothing is known of them. */
  not_compared?: ImpactStoreys;
  /** What it does not read on a storey it compared, as `<element>.<what>`: an edit of only these has
   *  no row there. The words are listed in `docs/analysis.md`. */
  not_read?: string[];
}

/** `ImpactReport.coverage`. */
export interface ImpactCoverage {
  /** Every storey each side has, or null for a side that does not resolve. */
  storeys: { before: ImpactStorey[] | null; after: ImpactStorey[] | null };
  /** `changed`, `held`, `unknown` and `lock`. A roof or roof window has its own part. */
  elements: ImpactCoveragePart;
  /** `roofs` and `roof_windows`. On a lowest storey with one number on both sides, `changed` shows
   *  most of what these do not read, so `not_read` is longer when a side has another storey. */
  roofs: ImpactCoveragePart;
  totals: ImpactCoveragePart;
  /** Unresolved: `broke` or `healed` still lists the errors only one side has, but a missing
   *  diagnostic proves nothing. */
  diagnostics: ImpactCoveragePart;
  keeps: ImpactCoveragePart;
  /** It translates ids storey by storey, so a storey only one side has is not compared. */
  id_deltas: ImpactCoveragePart;
}

/** What the wall comparison leaves out: it reads a standing wall's line, closure and thickness. */
const WALLS_NOT_READ = ["category", "demolished", "height", "material", "retaining", "status", "within_tolerance"].map(
  (k) => `wall.${k}`,
);
/** What the roof comparison leaves out (`src/diff-roofs.ts`, "What is compared"), of a roof window
 *  too, where `changed` does not show it either. */
const ROOFS_NOT_READ = ["ceiling", "demolished", "edges", "status", "within_tolerance"].map((k) => `roof.${k}`);
/** What neither shows on a common lowest storey. */
const LOWEST_ROOFS_NOT_READ = ["roof.demolished_one_side"];

/** What {@link coverageOf} reads of one side; `lowest` is the storey its top-level facts describe. */
interface CoverageSide {
  storeys: ImpactStorey[];
  lowest: ImpactStorey;
}

/** @internal The coverage of a report; a side is null when it does not resolve. */
export function coverageOf(
  a: CoverageSide | null,
  b: CoverageSide | null,
  exhausted: { roofs: boolean; ids: boolean; elements?: boolean; keeps?: boolean },
): ImpactCoverage {
  const part = (before: ImpactStorey[], after: ImpactStorey[], budget = false): ImpactCoveragePart => {
    if (!a || !b) return { status: "unresolved", before: [], after: [] };
    const reason = budget ? "budget" : before.length + after.length === 0 ? "no_common_storey" : undefined;
    const read = budget ? { before: [], after: [] } : { before, after };
    const left = {
      before: a.storeys.filter((s) => !read.before.includes(s)),
      after: b.storeys.filter((s) => !read.after.includes(s)),
    };
    return {
      status: reason ? "not_compared" : "compared",
      ...(reason ? { reason } : {}),
      ...read,
      ...(left.before.length + left.after.length > 0 ? { not_compared: left } : {}),
    };
  };
  const [sa, sb] = [a?.storeys ?? [], b?.storeys ?? []];
  const lowest = (): ImpactCoveragePart => part(a ? [a.lowest] : [], b ? [b.lowest] : []);
  const every = (budget = false): ImpactCoveragePart => part([...sa], [...sb], budget);
  const elements = exhausted.elements ? part([], [], true) : lowest();
  if (elements.status === "compared") elements.not_read = [...WALLS_NOT_READ];
  const roofs = every(exhausted.roofs);
  if (roofs.status === "compared") {
    const lowestOnly = !exhausted.elements && sa.length === 1 && sb.length === 1 && a!.lowest === b!.lowest;
    roofs.not_read = [...(lowestOnly ? LOWEST_ROOFS_NOT_READ : ROOFS_NOT_READ)];
  }
  const common = sa.filter((s) => sb.includes(s));
  return {
    storeys: { before: a ? [...sa] : null, after: b ? [...sb] : null },
    elements,
    roofs,
    totals: lowest(),
    diagnostics: every(),
    keeps: every(exhausted.keeps),
    id_deltas: part([...common], [...common], exhausted.ids),
  };
}

/** `level 1`, `levels 1, 2`, `the whole plan` (no `level` blocks), `no storey`. */
const storeysPhrase = (s: readonly ImpactStorey[]): string =>
  s.length === 0 ? "no storey" : s[0] === null ? "the whole plan" : `level${s.length === 1 ? "" : "s"} ${s.join(", ")}`;

/** Both sides' storeys, said once when they are the same. */
const sidesPhrase = (s: ImpactStoreys): string =>
  String(s.before) === String(s.after) && s.before[0] === s.after[0]
    ? storeysPhrase(s.before)
    : `${storeysPhrase(s.before)} before, ${storeysPhrase(s.after)} after`;

/** The summary's section title. Its lines follow, indented. */
export const COVERAGE_HEAD = "Storeys compared:";

/**
 * @internal The coverage as summary lines, parts that read the same storeys on one line. None when
 * a side does not resolve (the summary opens with that), nor when each side is the same one storey
 * and every part read it.
 */
export function coverageLines(c: ImpactCoverage): string[] {
  const { before, after } = c.storeys;
  if (!before || !after) return [];
  const parts: Array<[string, ImpactCoveragePart]> = [
    [
      "rooms, walls (line and thickness of those not demolished), openings, furniture and all other elements but roofs, held, locks",
      c.elements,
    ],
    ["floor area totals", c.totals],
    ["roofs and roof windows (outline, planes, place and size of those not demolished)", c.roofs],
    ["diagnostics", c.diagnostics],
    ["keeps", c.keeps],
    ["automatic ids", c.id_deltas],
  ];
  if (before.length === 1 && after.length === 1 && before[0] === after[0] && parts.every(([, p]) => !p.not_compared))
    return [];
  const lines = new Map<string, string[]>();
  for (const [name, p] of parts) {
    const left = p.not_compared ? sidesPhrase(p.not_compared) : "";
    const says =
      p.status === "compared"
        ? `${sidesPhrase(p)}${left ? ` (NOT ${left})` : ""}`
        : `none, ${p.reason === "budget" ? "comparison budget exhausted" : "no storey number on both sides"} (NOT ${left})`;
    lines.set(says, [...(lines.get(says) ?? []), name]);
  }
  return [COVERAGE_HEAD, ...[...lines].map(([says, names]) => `  ${says}: ${names.join(", ")}`)];
}
