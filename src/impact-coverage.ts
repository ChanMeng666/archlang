/**
 * Which storeys each part of an `impact` report compared (card RM9.381). `changed` and `held` are the
 * lowest storey's and `other_storeys` holds the others' (RM9.504), only those something changed on. The
 * report states here which it read instead of leaving a reader to know it: compared and the same (`compared`, the storey listed, no row for it), not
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
  /** `budget`: the comparison exceeded its steps or found a cyclic or too deeply nested plugin value,
   *  or what bound the names of a side was not read whole.
   *  `no_common_storey`: it pairs storeys by their number, and no number is on both sides. */
  reason?: "budget" | "no_common_storey";
  before: ImpactStorey[];
  after: ImpactStorey[];
  /** The storeys it did not read, present when there is one: nothing is known of them. */
  not_compared?: ImpactStoreys;
  /** What it does not read on a storey it compared, as `<element>.<what>`, or `<element>` for all of it:
   *  an edit of only these has no row there. The words are listed in `docs/analysis.md`. */
  not_read?: string[];
}

/** `ImpactReport.coverage`. */
export interface ImpactCoverage {
  /** Every storey each side has, or null for a side that does not resolve. */
  storeys: { before: ImpactStorey[] | null; after: ImpactStorey[] | null };
  /** The report's own `changed`, `held`, `unknown` and `lock`: the lowest storey. A roof or roof window has its own part. */
  elements: ImpactCoveragePart;
  /** `roofs` and `roof_windows`. On a lowest storey with one number on both sides, `changed` shows
   *  most of what these do not read, so `not_read` is longer when a side has another storey. */
  roofs: ImpactCoveragePart;
  totals: ImpactCoveragePart;
  /** Unresolved: no warning is compared or counted. `broke` or `healed` still lists the errors only one
   *  side has, but a missing diagnostic proves nothing. */
  diagnostics: ImpactCoveragePart;
  keeps: ImpactCoveragePart;
  /** It translates ids storey by storey, so a storey only one side has is not compared. A plan without
   *  `level` blocks is the other's lowest storey. */
  id_deltas: ImpactCoveragePart;
  /**
   * `other_storeys` (RM9.504, appended): the storeys whose `changed`, `held`, `unknown` and `totals` it
   * compared, level with level, beside the one `elements` names. `not_compared` lists the storeys neither
   * read, such as one only one side has: beside a plan without `level` blocks, all but the lowest. Present when a side has several storeys. A lock reads none of these.
   */
  other_storeys?: ImpactCoveragePart;
}

/** What the wall comparison leaves out: it reads a standing wall's line, closure and thickness. */
const WALLS_NOT_READ = [
  "category",
  "demolished",
  "height",
  "load_bearing",
  "material",
  "retaining",
  "status",
  "within_tolerance",
].map((k) => `wall.${k}`);
/** A storey's own figures, which are no element's: an edit of one that moves an element shows as that
 *  element's row, and `describe().heights` has the figures themselves (RM2.3). */
const STOREY_NOT_READ = ["height", "clear", "slab"].map((k) => `level.${k}`);
/** What the storeys above the lowest leave to `elements`: a mark of the whole plan, all of it. */
const MARKS_NOT_READ = ["section"];
/** What the roof comparison leaves out (`src/diff-roofs.ts`, "What is compared"), of a roof window
 *  too, where `changed` does not show it either. */
const ROOFS_NOT_READ = ["ceiling", "demolished", "edges", "overhang", "status", "within_tolerance"].map(
  (k) => `roof.${k}`,
);
/** What neither shows on a common lowest storey. */
const LOWEST_ROOFS_NOT_READ = ["roof.demolished_one_side"];

/** What {@link coverageOf} reads of one side; `lowest` is the storey its top-level facts describe, and
 *  `marked` says that the plan has a mark of its own beside the storeys (a `section`). */
interface CoverageSide {
  storeys: ImpactStorey[];
  lowest: ImpactStorey;
  marked?: boolean;
}

/** @internal The coverage of a report; a side is null when it does not resolve. */
export function coverageOf(
  a: CoverageSide | null,
  b: CoverageSide | null,
  exhausted: { roofs: boolean; ids: boolean; elements?: boolean; keeps?: boolean; others?: boolean },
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
  if (elements.status === "compared") elements.not_read = [...WALLS_NOT_READ, ...STOREY_NOT_READ];
  const roofs = every(exhausted.roofs);
  if (roofs.status === "compared") {
    const lowestOnly = !exhausted.elements && sa.length === 1 && sb.length === 1 && a!.lowest === b!.lowest;
    roofs.not_read = [...(lowestOnly ? LOWEST_ROOFS_NOT_READ : ROOFS_NOT_READ)];
  }
  const common = sa.filter((s) => sb.includes(s));
  let others: ImpactCoveragePart | undefined;
  if (sa.length > 1 || sb.length > 1) {
    // `elements` compared the two lowest: one storey with itself, or a plan without levels with the lowest.
    const own = !!a && !!b && !exhausted.elements && (a.lowest === b.lowest || a.lowest === null || b.lowest === null);
    const rest = own ? common.filter((s) => s !== a.lowest) : common;
    others = part([...rest], [...rest], exhausted.others);
    if (own && others.not_compared) {
      const { before, after } = others.not_compared;
      const left = { before: before.filter((s) => s !== a.lowest), after: after.filter((s) => s !== b.lowest) };
      if (left.before.length + left.after.length > 0) others.not_compared = left;
      else delete others.not_compared;
    }
    if (others.status === "compared")
      others.not_read = [...(a?.marked || b?.marked ? MARKS_NOT_READ : []), ...WALLS_NOT_READ, ...STOREY_NOT_READ];
  }
  return {
    storeys: { before: a ? [...sa] : null, after: b ? [...sb] : null },
    elements,
    roofs,
    totals: lowest(),
    diagnostics: every(),
    keeps: every(exhausted.keeps),
    // A plan without levels is the other's lowest storey (RM9.932).
    id_deltas:
      a && b && (a.lowest === null) !== (b.lowest === null) && !exhausted.ids
        ? lowest()
        : part([...common], [...common], exhausted.ids),
    ...(others ? { other_storeys: others } : {}),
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
  const ELEMENTS =
    "rooms, walls (line and thickness of those not demolished), openings, furniture and all other elements but roofs, held";
  // The storeys above, said together with the lowest where that was compared with itself.
  const more = c.other_storeys?.status === "compared" ? c.other_storeys : undefined;
  const same = more && c.elements.status === "compared" && c.elements.before[0] === c.elements.after[0];
  const all: ImpactCoveragePart | undefined = same
    ? {
        ...more,
        before: [...c.elements.before, ...more.before],
        after: [...c.elements.after, ...more.after],
      }
    : undefined;
  const parts: Array<[string, ImpactCoveragePart]> = [
    ...(all
      ? ([
          [`${ELEMENTS}, floor area totals`, all],
          ["locks", c.elements],
        ] as Array<[string, ImpactCoveragePart]>)
      : ([
          [`${ELEMENTS}, locks`, c.elements],
          ["floor area totals", c.totals],
          ...(more ? [["the same but locks, each storey with its own number", more]] : []),
          // Not compared for want of steps: `NOT level 2` above does not say that.
          ...(c.other_storeys?.reason === "budget" ? [["the same on the other storeys", c.other_storeys]] : []),
        ] as Array<[string, ImpactCoveragePart]>)),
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
