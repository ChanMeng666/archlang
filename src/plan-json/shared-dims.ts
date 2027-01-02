/**
 * The dimensions one statement draws, as Plan JSON states them (RM9.953).
 *
 * `W_DIM_OVERLAP` never compares two dimensions of one statement, and it and `W_DIM_INSIDE` report a statement
 * once: a `for` loop's chain has one `offset` expression, so no edit could part its members. The document lists
 * what the loop made, and rows written back as a statement each were then reported against each other. Where
 * that changes what those two rules say, `dims[].statement` numbers the rows that share a statement, and
 * {@link dimLines} prints them as one again. Every other document has no such key.
 *
 * Bounds: both rules run twice, and only on a storey where a statement draws two dimensions in one frame; each
 * is linear or reads pairs of hand-written dimensions, as `lint()` does.
 */

import type { RDim, ResolvedPlan } from "../ir.js";
import { buildLintContext } from "../lint/context.js";
import { DEFAULT_RULESET } from "../lint/ruleset.js";
import { dimInside, dimOverlap, reportKey } from "../lint/rules/dims.js";
import type { DimJson } from "./types.js";
import { num, q } from "./source-tokens.js";

/** The statement a dimension was drawn by: its file and span. */
export const dimStatement = (d: RDim): string => `${d._file ?? ""}:${d.span?.start}:${d.span?.end}`;

const memo = new WeakMap<ResolvedPlan, boolean>();

/** Whether the two dimension rules would report this storey otherwise, had each row a statement of its own. */
export function statementsMatter(ir: ResolvedPlan): boolean {
  const known = memo.get(ir);
  if (known !== undefined) return known;
  const drawn = new Map<string, number>();
  let shared = false;
  // Each copy a span of its own, still within its statement's place in the order.
  const alone = ir.elements.map((e) => {
    if (e.kind !== "dim" || !e.span) return e;
    const key = reportKey(e);
    const n = drawn.get(key) ?? 0;
    drawn.set(key, n + 1);
    if (n > 0) shared = true;
    return n === 0 ? e : { ...e, span: { start: e.span.start + n / (n + 1), end: e.span.end } };
  });
  const reports = (plan: ResolvedPlan): string => {
    const ctx = buildLintContext(plan, DEFAULT_RULESET, []);
    return `${dimInside.check(ctx).length} ${dimOverlap.check(ctx).length}`;
  };
  const matter = shared && reports(ir) !== reports({ ...ir, elements: alone });
  memo.set(ir, matter);
  return matter;
}

const DEFAULT_OFFSET = 300;

/** What a row's line is written from: the run as written where the row has one, its offset, its text. */
const cells = (d: DimJson): string[] => {
  const { from, to } = d.measure ?? d;
  return [
    num(from.x),
    num(from.y),
    num(to.x),
    num(to.y),
    num(d.offset ?? DEFAULT_OFFSET),
    ...(d.text === undefined ? [] : [q(d.text)]),
  ];
};
const keyword = (d: DimJson): string => `dim ${d.measure ? `${d.measure.kind} ` : ""}`;

/** One row as its own statement. */
function dimLine(d: DimJson): string {
  const [x1, y1, x2, y2] = cells(d);
  let line = `  ${keyword(d)}(${x1},${y1})->(${x2},${y2})`;
  if (typeof d.offset === "number") line += ` offset ${num(d.offset)}`;
  if (d.text !== undefined) line += ` text ${q(d.text)}`;
  return line;
}

/** Past this many conditions a loop over several statements is printed row by row, as a document without
 *  `statement` is: the source has to compile within the step budget. */
const MAX_CONDITIONS = 100_000;

/**
 * Writes the `dim` rows to `out` as source, in their order. Rows that share a `statement` are one `dim` in a `for` over their
 * numbers, one entry a row. Where the rows of several statements interleave (a loop that draws two), one `for`
 * holds them all and each entry names its statement. `row` is called before each row is written. Linear in the rows, but for the conditions (see above).
 */
export function dimLines(rows: readonly DimJson[], out: string[], row: () => void): void {
  // A row that was edited into another shape than its siblings (a text, a measure) has a line of its own.
  const shape = (d: DimJson): string => `${keyword(d)}${d.text === undefined ? "" : "text"}`;
  const shapes = new Map<number, string>();
  const last = new Map<number, number>();
  const of = rows.map((d, i) => {
    const s = d.statement;
    if (s === undefined) return undefined;
    if (!shapes.has(s)) shapes.set(s, shape(d));
    if (shapes.get(s) !== shape(d)) return undefined;
    last.set(s, i);
    return s;
  });
  const alone = (d: DimJson): void => {
    row();
    out.push(dimLine(d));
  };
  for (let i = 0; i < rows.length; ) {
    // The run of rows that no statement crosses the end of.
    let end = i;
    for (let j = i; j <= end; j++) if (of[j] !== undefined) end = Math.max(end, last.get(of[j]!)!);
    const run = rows.slice(i, end + 1);
    const ids = of.slice(i, end + 1);
    const distinct = [...new Set(ids.map((s, k) => s ?? -1 - k))];
    if (run.length === 1 || distinct.length * run.length > MAX_CONDITIONS) run.forEach(alone);
    else {
      for (const _ of run) row();
      const several = distinct.length > 1;
      const order = new Map(distinct.map((s, n) => [s, n]));
      const entry = (d: DimJson, k: number): string =>
        `    [${[...(several ? [String(order.get(ids[k] ?? -1 - k))] : []), ...cells(d)].join(", ")}]`;
      out.push(`  for d in [\n${run.map(entry).join(",\n")}\n  ] {`);
      const at = several ? 1 : 0;
      const firsts = new Map<number, DimJson>();
      run.forEach((d, k) => {
        const s = ids[k] ?? -1 - k;
        if (!firsts.has(s)) firsts.set(s, d);
      });
      for (const [n, first] of [...firsts.values()].entries()) {
        const c = (k: number): string => `d[${at + k}]`;
        const line = `${keyword(first)}(${c(0)},${c(1)})->(${c(2)},${c(3)}) offset ${c(4)}${first.text === undefined ? "" : ` text "{${c(5)}}"`}`;
        out.push(several ? `    if d[0] == ${n} { ${line} }` : `    ${line}`);
      }
      out.push(`  }`);
    }
    i = end + 1;
  }
}
