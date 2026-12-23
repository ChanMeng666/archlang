/**
 * Which storeys each part of an `impact` report compared (card RM9.381, #1909). Rooms, walls,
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
   *  that part reads it. `not_compared`: none were (`reason`). `unresolved`: a side does not resolve. */
  status: "compared" | "not_compared" | "unresolved";
  /** The comparison ran out of its step budget. */
  reason?: "budget";
  before: ImpactStorey[];
  after: ImpactStorey[];
  /** The storeys it did not read, present when there is one: nothing is known of them. */
  not_compared?: ImpactStoreys;
}

/** `ImpactReport.coverage`. */
export interface ImpactCoverage {
  /** Every storey each side has, or null for a side that does not resolve. */
  storeys: { before: ImpactStorey[] | null; after: ImpactStorey[] | null };
  /** `changed`, `held`, `unknown` and `lock`. A roof or roof window has its own part. */
  elements: ImpactCoveragePart;
  /** `roofs` and `roof_windows`. */
  roofs: ImpactCoveragePart;
  totals: ImpactCoveragePart;
  /** Unresolved: `broke` still lists the errors, but a missing diagnostic proves nothing. */
  diagnostics: ImpactCoveragePart;
  keeps: ImpactCoveragePart;
  /** It translates the before side's ids, so a storey only the after side has is not read. */
  id_deltas: ImpactCoveragePart;
}

/** What {@link coverageOf} reads of one side; `lowest` is the storey its top-level facts describe. */
interface CoverageSide {
  storeys: ImpactStorey[];
  lowest: ImpactStorey;
}

/** @internal The coverage of a report; a side is null when it does not resolve. */
export function coverageOf(
  a: CoverageSide | null,
  b: CoverageSide | null,
  exhausted: { roofs: boolean; ids: boolean },
): ImpactCoverage {
  const part = (before: ImpactStorey[], after: ImpactStorey[], budget = false): ImpactCoveragePart => {
    if (!a || !b) return { status: "unresolved", before: [], after: [] };
    const read = budget ? { before: [], after: [] } : { before, after };
    const left = {
      before: a.storeys.filter((s) => !read.before.includes(s)),
      after: b.storeys.filter((s) => !read.after.includes(s)),
    };
    return {
      status: budget ? "not_compared" : "compared",
      ...(budget ? { reason: "budget" as const } : {}),
      ...read,
      ...(left.before.length + left.after.length > 0 ? { not_compared: left } : {}),
    };
  };
  const [sa, sb] = [a?.storeys ?? [], b?.storeys ?? []];
  const lowest = (): ImpactCoveragePart => part(a ? [a.lowest] : [], b ? [b.lowest] : []);
  const every = (budget = false): ImpactCoveragePart => part([...sa], [...sb], budget);
  const known = new Set(sa);
  return {
    storeys: { before: a ? [...sa] : null, after: b ? [...sb] : null },
    elements: lowest(),
    roofs: every(exhausted.roofs),
    totals: lowest(),
    diagnostics: every(),
    keeps: every(),
    id_deltas: part(
      [...sa],
      sb.filter((s) => known.has(s)),
      exhausted.ids,
    ),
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
    ["rooms, walls, openings, furniture and all other elements but roofs", c.elements],
    ["floor area totals", c.totals],
    ["roofs and roof windows", c.roofs],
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
        : `none, comparison budget exhausted (NOT ${left})`;
    lines.set(says, [...(lines.get(says) ?? []), name]);
  }
  return [COVERAGE_HEAD, ...[...lines].map(([says, names]) => `  ${says}: ${names.join(", ")}`)];
}
