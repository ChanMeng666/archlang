/**
 * The dimensions one statement draws, as Plan JSON states them (RM9.953).
 *
 * `W_DIM_OVERLAP` never compares two dimensions of one statement, and it and `W_DIM_INSIDE` report a statement
 * once: a `for` loop's chain has one `offset` expression, so no edit could part its members. The document lists
 * what the loop made, and rows written back as a statement each were then reported against each other. Where
 * that changes what those two rules say, `dims[].statement` numbers the rows that share a statement, and
 * {@link dimLines} prints them as one again. Every other document has no such key.
 *
 * Bounds: both rules run twice, and only on a storey where a statement draws two dimensions in one frame. They
 * read dimensions in pairs, so past {@link MAX_ASKED} dimensions the rows are numbered without asking.
 */

import type { RDim, ResolvedPlan } from "../ir.js";
import {
  dimBuilding,
  dimKey,
  dimSizes,
  insideReports,
  overlapReports,
  reportKey,
  type DimStorey,
} from "../analyze/dim-reports.js";
import { roomBox } from "../analyze/rooms.js";
import { segmentsOfWall } from "../geometry.js";
import { pushAll } from "../many.js";
import type { DimJson } from "./types.js";
import { num, q } from "./source-tokens.js";

const memo = new WeakMap<ResolvedPlan, boolean>();

/** The most dimensions a storey is asked about: eight million pairs for each of the two readings. */
const MAX_ASKED = 4000;

/**
 * The dimensions as the way back would write them a statement each: one file, the bodies of the components
 * first, then the root's rows, each at its own place in the order. Two instances read one body, so their
 * copies of a row share its place, as the two draw one statement.
 */
function writtenAlone(ir: ResolvedPlan): { plan: ResolvedPlan; shared: boolean; count: number } {
  const count = ir.elements.reduce((n, e) => (e.kind === "dim" ? n + 1 : n), 0);
  const drawn = new Map<string, number>();
  const inBody = new Map<string, number>();
  let root = count;
  let shared = false;
  const elements = ir.elements.map((e) => {
    if (e.kind !== "dim" || !e.span) return e;
    const key = reportKey(e);
    const n = drawn.get(key) ?? 0;
    drawn.set(key, n + 1);
    if (n > 0) shared = true;
    let start: number;
    if (e._instance === undefined) start = root++;
    else {
      const row = `${n} ${dimKey(e)}`;
      start = inBody.get(row) ?? inBody.size;
      inBody.set(row, start);
    }
    const { _file, ...rest } = e;
    return { ...rest, span: { start, end: start } };
  });
  return { plan: { ...ir, elements }, shared, count };
}

/** Whether the two dimension rules would report this storey otherwise, had each row a statement of its own. */
function statementsMatter(ir: ResolvedPlan): boolean {
  const known = memo.get(ir);
  if (known !== undefined) return known;
  // How many reports each rule makes, by the judgement `lint()` asks.
  const reports = (plan: ResolvedPlan): string => {
    const dims = plan.elements.filter((e): e is RDim => e.kind === "dim");
    const roomRects = new Map(plan.elements.flatMap((e) => (e.kind === "room" ? [[e.id, roomBox(e)] as const] : [])));
    const storey: DimStorey = { ir: plan, roomRects, wallSegs: plan.walls.flatMap((w) => segmentsOfWall(w)) };
    const inside = insideReports(dims, dimBuilding(storey)).length;
    return `${inside} ${overlapReports(dims, dimSizes(storey)).reports.length}`;
  };
  const alone = writtenAlone(ir);
  const matter = alone.shared && (alone.count > MAX_ASKED || reports(ir) !== reports(alone.plan));
  memo.set(ir, matter);
  return matter;
}

/**
 * The number each statement of `rows` (one frame's own dimensions, in order) goes by in `dims[].statement`, or none where no
 * warning depends on it. A statement that draws one row has a number only among the rows of another, where
 * the two are written as one loop. The numbers follow the source, since `W_DIM_OVERLAP` reports the later.
 */
export function statementNumbers(rows: readonly RDim[], ir: ResolvedPlan): Map<string, number> {
  const last = new Map<string, number>();
  const many = new Set<string>();
  rows.forEach((d, i) => {
    const key = dimKey(d);
    if (last.has(key)) many.add(key);
    last.set(key, i);
  });
  if (many.size === 0 || !statementsMatter(ir)) return new Map();
  const files = new Map<string | undefined, number>();
  const held = new Map<string, RDim>();
  let end = -1;
  rows.forEach((d, i) => {
    if (!files.has(d._file)) files.set(d._file, files.size);
    const key = dimKey(d);
    if (many.has(key)) end = Math.max(end, last.get(key)!);
    if (i <= end && !held.has(key)) held.set(key, d);
  });
  const at = (d: RDim): number[] => [files.get(d._file)!, d.span?.start ?? 0, d.span?.end ?? 0];
  const order = [...held].map(([key, d]) => ({ key, at: at(d) }));
  order.sort((a, b) => a.at[0]! - b.at[0]! || a.at[1]! - b.at[1]! || a.at[2]! - b.at[2]!);
  return new Map(order.map(({ key }, n) => [key, n + 1]));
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
  // The caller leaves `diameter` only on a row whose room it can name (`emit.ts`).
  if (d.diameter !== undefined) return `  dim diameter ${d.diameter}`;
  const [x1, y1, x2, y2] = cells(d);
  let line = `  ${keyword(d)}(${x1},${y1})->(${x2},${y2})`;
  if (typeof d.offset === "number") line += ` offset ${num(d.offset)}`;
  if (d.text !== undefined) line += ` text ${q(d.text)}`;
  return line;
}

/** The conditions the loops of one document may evaluate in all, over every body and each `place` of it. Past
 *  them the rows are printed one by one, as in a document without `statement`: the source has to compile within
 *  the step budget. */
export const MAX_CONDITIONS = 100_000;

/**
 * Writes the `dim` rows to `out` as source, in their order. Rows that share a `statement` are one `dim` in a
 * `for` over their numbers, one entry a row. Where the rows of several statements interleave (a loop that
 * draws two), or a `place` stands among them, one `for` holds them all and each entry names its statement.
 * `before` writes what stands before the next row (a `place`) to the list it is given, and is called once for
 * each row. `left` is what remains of {@link MAX_CONDITIONS}, and `times` how often this frame is placed.
 * Linear in the rows, but for the conditions.
 */
export function dimLines(
  rows: readonly DimJson[],
  out: string[],
  before: (out: string[]) => void,
  left: { conditions: number },
  times: number,
): void {
  // A row that was edited into another shape than its siblings (a text, a measure) has a line of its own.
  const shape = (d: DimJson): string => `${keyword(d)}${d.text === undefined ? "" : "text"}`;
  const shapes = new Map<number, string>();
  const last = new Map<number, number>();
  const of = rows.map((d, i) => {
    const s = d.statement;
    if (s === undefined || d.diameter !== undefined) return undefined;
    if (!shapes.has(s)) shapes.set(s, shape(d));
    if (shapes.get(s) !== shape(d)) return undefined;
    last.set(s, i);
    return s;
  });
  for (let i = 0; i < rows.length; ) {
    // The run of rows that no statement crosses the end of.
    let end = i;
    for (let j = i; j <= end; j++) if (of[j] !== undefined) end = Math.max(end, last.get(of[j]!)!);
    const run = rows.slice(i, end + 1);
    const ids = run.map((_, k) => of[i + k] ?? -1 - k);
    i = end + 1;
    before(out);
    if (run.length === 1) {
      out.push(dimLine(run[0]!));
      continue;
    }
    const placed = run.map((_, k) => {
      const lines: string[] = [];
      if (k > 0) before(lines);
      return lines;
    });
    const firsts = new Map<number, DimJson>();
    run.forEach((d, k) => {
      if (!firsts.has(ids[k]!)) firsts.set(ids[k]!, d);
    });
    // In the order of their numbers, which is the source's; a row the editor added without one leaves the rows' order.
    const order = [...firsts];
    if (order.every(([, d]) => d.statement !== undefined)) order.sort(([, a], [, b]) => a.statement! - b.statement!);
    const places = placed.filter((lines) => lines.length > 0).length;
    const arms = order.length + places;
    const cost = arms > 1 ? arms * (run.length + places) * times : 0;
    if (cost > left.conditions) {
      run.forEach((d, k) => {
        pushAll(out, placed[k]!);
        out.push(dimLine(d));
      });
      continue;
    }
    left.conditions -= cost;
    const number = new Map(order.map(([s], n) => [s, n]));
    const entries: string[] = [];
    const held: string[] = [];
    run.forEach((d, k) => {
      if (placed[k]!.length > 0) {
        entries.push(`    [${order.length + held.length}]`);
        held.push(placed[k]!.map((line) => line.trim()).join("\n      "));
      }
      entries.push(`    [${[...(arms > 1 ? [String(number.get(ids[k]!))] : []), ...cells(d)].join(", ")}]`);
    });
    out.push(`  for d in [\n${entries.join(",\n")}\n  ] {`);
    const at = arms > 1 ? 1 : 0;
    const c = (k: number): string => `d[${at + k}]`;
    order.forEach(([, d], n) => {
      const line = `${keyword(d)}(${c(0)},${c(1)})->(${c(2)},${c(3)}) offset ${c(4)}${d.text === undefined ? "" : ` text "{${c(5)}}"`}`;
      out.push(arms > 1 ? `    if d[0] == ${n} { ${line} }` : `    ${line}`);
    });
    held.forEach((lines, n) => {
      out.push(`    if d[0] == ${order.length + n} {\n      ${lines}\n    }`);
    });
    out.push(`  }`);
  }
}
